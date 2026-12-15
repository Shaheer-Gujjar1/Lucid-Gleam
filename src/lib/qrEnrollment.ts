import {
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  onSnapshot,
  runTransaction,
} from "firebase/firestore";
import { firestore } from "./firebase";
import { queueableFirestoreSet, queueableFirestoreUpdate } from "./offlineSyncQueue";
import { computeAttendanceStatusFromLectureTime } from "./marksBudget";
import {
  getActiveBlacklistForStudentSubject,
  recordBlacklistLectureAbsence,
} from "./studentNotificationsAndBlacklist";

export const QR_EXPIRY_SECONDS = 40;
const TOKENS_KEY = "markme-qr-tokens";
const REQUESTS_KEY = "markme-join-requests";
const ATT_TOKENS_KEY = "markme-att-qr-tokens";
const ATT_SCANS_KEY = "markme-att-scans";
const QR_CHANNEL_NAME = "markme-qr-sync";

function broadcastQrEvent(payload: {
  type: "token-used" | "requests-updated" | "att-token-used" | "att-scans-updated";
  token?: string;
  usedBy?: string;
}) {
  try {
    const ch = new BroadcastChannel(QR_CHANNEL_NAME);
    ch.postMessage(payload);
    ch.close();
  } catch {
    // Ignore if BroadcastChannel is unsupported
  }
}

export interface QrJoinToken {
  token: string;
  classId: string;
  className: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
  usedBy?: string;
}

export interface JoinRequest {
  id: string;
  classId: string;
  className: string;
  studentName: string;
  studentEmail: string;
  studentPhoto?: string;
  rollNumber?: string;
  status: "pending" | "approved" | "rejected" | "kicked";
  token?: string;
  createdAt: number;
}

function readLocalMap<T>(key: string): Record<string, T> {
  try {
    return JSON.parse(localStorage.getItem(key) || "{}");
  } catch {
    return {};
  }
}

function writeLocalMap<T>(key: string, map: Record<string, T>): void {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

export function createJoinToken(classId: string, className: string): QrJoinToken {
  const now = Date.now();
  const entry: QrJoinToken = {
    token: crypto.randomUUID(),
    classId,
    className,
    createdAt: now,
    expiresAt: now + QR_EXPIRY_SECONDS * 1000,
    used: false,
  };

  const local = readLocalMap<QrJoinToken>(TOKENS_KEY);
  local[entry.token] = entry;
  writeLocalMap(TOKENS_KEY, local);

  // Queueable Firestore write so offline/slow network never stalls and auto-syncs later
  queueableFirestoreSet("qrJoinTokens", entry.token, entry as unknown as Record<string, unknown>);
  return entry;
}

export async function invalidateJoinToken(token: string): Promise<void> {
  const local = readLocalMap<QrJoinToken>(TOKENS_KEY);
  if (local[token]) {
    local[token] = { ...local[token], used: true };
    writeLocalMap(TOKENS_KEY, local);
  }
  queueableFirestoreUpdate("qrJoinTokens", token, { used: true });
}

export function subscribeToJoinToken(
  token: string,
  onUsed: (usedBy?: string) => void
): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== TOKENS_KEY) return;
    const map = readLocalMap<QrJoinToken>(TOKENS_KEY);
    if (map[token]?.used) onUsed(map[token].usedBy);
  };
  window.addEventListener("storage", onStorage);

  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(QR_CHANNEL_NAME);
    ch.onmessage = (e) => {
      if (e.data?.type === "token-used" && e.data?.token === token) {
        onUsed(e.data.usedBy);
      }
    };
  } catch {
    // Ignore
  }

  let unsubFirestore = () => {};
  try {
    unsubFirestore = onSnapshot(
      doc(firestore, "qrJoinTokens", token),
      (snap) => {
        const data = snap.data() as QrJoinToken | undefined;
        if (data?.used) onUsed(data.usedBy);
      },
      () => {
        // Ignore Firestore permission/network errors; localStorage listener remains active
      }
    );
  } catch {
    // Ignore
  }

  return () => {
    window.removeEventListener("storage", onStorage);
    ch?.close();
    unsubFirestore();
  };
}


export async function consumeAndSendJoinRequest(params: {
  classId: string;
  token: string;
  studentName: string;
  studentEmail: string;
  studentPhoto?: string;
  rollNumber?: string;
}): Promise<JoinRequest> {
  const { classId, token, studentName, studentEmail, studentPhoto, rollNumber } = params;
  const emailLower = studentEmail.trim().toLowerCase();
  const now = Date.now();
  const requestId = `${classId}_${emailLower}`;
  let className = "Class";

  // Prevent already-enrolled or pending students from burning a valid QR code
  const existingLocalReqs = readLocalMap<JoinRequest>(REQUESTS_KEY);
  const localMatch =
    existingLocalReqs[requestId] ??
    Object.values(existingLocalReqs).find(
      (r) => r.classId === classId && r.studentEmail.toLowerCase() === emailLower
    );
  if (localMatch?.status === "approved") {
    throw new Error("You are already enrolled in this class.");
  }
  if (localMatch?.status === "pending") {
    throw new Error("You already have a pending join request for this class.");
  }

  let builtRequest: JoinRequest | null = null;

  // Try Firestore transaction first for atomic single-use + anti-trolling enforcement
  let usedFirestore = false;
  let firestoreDenied = false;
  try {
    const tokenRef = doc(firestore, "qrJoinTokens", token);
    const requestRef = doc(firestore, "joinRequests", requestId);
    const snap = await getDoc(tokenRef);
    if (snap.exists()) {
      usedFirestore = true;
      await runTransaction(firestore, async (tx) => {
        const [currentSnap, existingReqSnap] = await Promise.all([
          tx.get(tokenRef),
          tx.get(requestRef),
        ]);
        if (existingReqSnap.exists()) {
          const existingStatus = (existingReqSnap.data() as JoinRequest).status;
          if (existingStatus === "approved") {
            throw new Error("You are already enrolled in this class.");
          }
          if (existingStatus === "pending") {
            throw new Error("You already have a pending join request for this class.");
          }
        }
        const data = currentSnap.data() as QrJoinToken | undefined;
        if (!data || data.classId !== classId) {
          throw new Error("Invalid QR code for this class.");
        }
        if (data.used) {
          throw new Error("This QR code has already been used. Ask your teacher for the new QR.");
        }
        if (now > data.expiresAt) {
          throw new Error("This QR code has expired (40s limit). Scan the new QR code.");
        }
        className = data.className;
        builtRequest = {
          id: requestId,
          classId,
          className,
          studentName: studentName.trim(),
          studentEmail: emailLower,
          ...(studentPhoto ? { studentPhoto } : {}),
          ...(rollNumber?.trim() ? { rollNumber: rollNumber.trim() } : {}),
          status: "pending",
          token,
          createdAt: now,
        };
        tx.update(tokenRef, { used: true, usedBy: emailLower });
        tx.set(requestRef, builtRequest);
      });
    }
  } catch (err) {
    if (usedFirestore) {
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code?: string }).code)
          : "";
      if (code === "permission-denied") {
        throw new Error(
          "Unable to verify QR code permissions. Please ensure you are signed in with your UOL student account and try again."
        );
      }
      throw err;
    }
    if (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "permission-denied") {
      firestoreDenied = true;
    }
  }

  // Fallback / local sync check (same-browser testing)
  if (!usedFirestore) {
    const localTokens = readLocalMap<QrJoinToken>(TOKENS_KEY);
    const data = localTokens[token];
    if (!data || data.classId !== classId) {
      throw new Error(
        firestoreDenied
          ? "Unable to process request right now. Please try again."
          : "Invalid or expired QR code."
      );
    }
    if (data.used) {
      throw new Error("This QR code has already been used. Ask your teacher for the new QR.");
    }
    if (now > data.expiresAt) {
      throw new Error("This QR code has expired (40s limit). Scan the new QR code.");
    }
    className = data.className;
    localTokens[token] = { ...data, used: true, usedBy: emailLower };
    writeLocalMap(TOKENS_KEY, localTokens);
  }

  const request: JoinRequest = builtRequest ?? {
    id: requestId,
    classId,
    className,
    studentName: studentName.trim(),
    studentEmail: emailLower,
    ...(studentPhoto ? { studentPhoto } : {}),
    ...(rollNumber?.trim() ? { rollNumber: rollNumber.trim() } : {}),
    status: "pending",
    createdAt: now,
  };

  const localReqs = readLocalMap<JoinRequest>(REQUESTS_KEY);
  localReqs[request.id] = request;
  writeLocalMap(REQUESTS_KEY, localReqs);
  broadcastQrEvent({ type: "token-used", token, usedBy: emailLower });
  broadcastQrEvent({ type: "requests-updated" });

  if (!usedFirestore) {
    queueableFirestoreSet("joinRequests", request.id, request as unknown as Record<string, unknown>);
  }

  return request;
}

export function subscribeToClassJoinRequests(
  classId: string,
  callback: (requests: JoinRequest[]) => void
): () => void {
  const getLocalPending = () =>
    Object.values(readLocalMap<JoinRequest>(REQUESTS_KEY)).filter(
      (r) => r.classId === classId && r.status === "pending"
    );

  const emitMerged = (remote: JoinRequest[] = []) => {
    const mergedMap = new Map<string, JoinRequest>();
    getLocalPending().forEach((r) => mergedMap.set(r.id, r));
    remote.forEach((r) => {
      if (r.status === "pending") mergedMap.set(r.id, r);
    });
    callback(Array.from(mergedMap.values()).sort((a, b) => b.createdAt - a.createdAt));
  };
  emitMerged();

  const onStorage = (e: StorageEvent) => {
    if (e.key === REQUESTS_KEY) emitMerged();
  };
  window.addEventListener("storage", onStorage);

  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(QR_CHANNEL_NAME);
    ch.onmessage = (e) => {
      if (e.data?.type === "requests-updated") emitMerged();
    };
  } catch {
    // Ignore
  }

  let unsubFirestore = () => {};
  try {
    const q = query(
      collection(firestore, "joinRequests"),
      where("classId", "==", classId),
      where("status", "==", "pending")
    );
    unsubFirestore = onSnapshot(
      q,
      (snapshot) => {
        const remote = snapshot.docs.map((d) => d.data() as JoinRequest);
        emitMerged(remote);
      },
      () => {
        // Ignore Firestore permission/network errors; localStorage listener remains active
      }
    );
  } catch {
    // Ignore
  }

  return () => {
    window.removeEventListener("storage", onStorage);
    ch?.close();
    unsubFirestore();
  };
}


export async function updateJoinRequestStatus(
  requestId: string,
  status: "approved" | "rejected" | "kicked"
): Promise<void> {
  const local = readLocalMap<JoinRequest>(REQUESTS_KEY);
  if (local[requestId]) {
    local[requestId] = { ...local[requestId], status };
    writeLocalMap(REQUESTS_KEY, local);
    broadcastQrEvent({ type: "requests-updated" });
  }
  queueableFirestoreUpdate("joinRequests", requestId, { status });
}

export async function revokeStudentEnrollment(params: {
  classId: string;
  className: string;
  studentName: string;
  studentEmail?: string;
}): Promise<void> {
  const emailLower = params.studentEmail?.trim().toLowerCase();
  if (!emailLower) return;

  const local = readLocalMap<JoinRequest>(REQUESTS_KEY);
  let foundLocal = false;
  for (const [id, req] of Object.entries(local)) {
    if (req.classId === params.classId && req.studentEmail.toLowerCase() === emailLower) {
      local[id] = { ...req, status: "kicked" };
      foundLocal = true;
    }
  }

  let foundRemote = false;
  try {
    const q = query(
      collection(firestore, "joinRequests"),
      where("classId", "==", params.classId),
      where("studentEmail", "==", emailLower)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      foundRemote = true;
      local[d.id] = { ...(d.data() as JoinRequest), status: "kicked" };
      queueableFirestoreUpdate("joinRequests", d.id, { status: "kicked" });
    }
  } catch {
    // Fallback to offline queue below
  }

  if (!foundLocal && !foundRemote) {
    const kickedId = `kicked-${params.classId}-${emailLower}`;
    const entry: JoinRequest = {
      id: kickedId,
      classId: params.classId,
      className: params.className,
      studentName: params.studentName,
      studentEmail: emailLower,
      status: "kicked",
      createdAt: Date.now(),
    };
    local[kickedId] = entry;
    queueableFirestoreSet("joinRequests", kickedId, entry as unknown as Record<string, unknown>);
  }

  writeLocalMap(REQUESTS_KEY, local);
  broadcastQrEvent({ type: "requests-updated" });
}

export function subscribeToStudentJoinRequests(
  studentEmail: string,
  callback: (requests: JoinRequest[]) => void
): () => void {
  const normalized = studentEmail.trim().toLowerCase();
  const emitLocal = () => {
    const all = Object.values(readLocalMap<JoinRequest>(REQUESTS_KEY)).filter(
      (r) => r.studentEmail === normalized
    );
    callback(all.sort((a, b) => b.createdAt - a.createdAt));
  };
  emitLocal();

  const onStorage = (e: StorageEvent) => {
    if (e.key === REQUESTS_KEY) emitLocal();
  };
  window.addEventListener("storage", onStorage);

  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(QR_CHANNEL_NAME);
    ch.onmessage = (e) => {
      if (e.data?.type === "requests-updated") emitLocal();
    };
  } catch {
    // Ignore
  }

  let unsubFirestore = () => {};
  try {
    const q = query(
      collection(firestore, "joinRequests"),
      where("studentEmail", "==", normalized)
    );
    unsubFirestore = onSnapshot(
      q,
      (snapshot) => {
        const remote = snapshot.docs.map((d) => d.data() as JoinRequest);
        callback(remote.sort((a, b) => b.createdAt - a.createdAt));
      },
      () => {
        // Ignore Firestore permission/network errors
      }
    );
  } catch {
    // Ignore
  }

  return () => {
    window.removeEventListener("storage", onStorage);
    ch?.close();
    unsubFirestore();
  };
}

// ========== ATTENDANCE QR SYSTEM ==========

export interface AttendanceQrToken {
  token: string;
  classId: string;
  className: string;
  date: string;
  lectureNumber: number;
  subjectId?: string;
  subjectName?: string;
  lectureTime?: string;
  lateThresholdPercent?: number;
  createdAt: number;
  expiresAt: number;
  used: boolean;
  usedBy?: string;
}

export interface AttendanceScan {
  id: string;
  classId: string;
  date: string;
  lectureNumber: number;
  subjectId?: string;
  subjectName?: string;
  lectureTime?: string;
  status?: "present" | "late";
  studentName: string;
  studentEmail: string;
  token?: string;
  createdAt: number;
}

export function createAttendanceQrToken(params: {
  classId: string;
  className: string;
  date: string;
  lectureNumber: number;
  subjectId?: string;
  subjectName?: string;
  lectureTime?: string;
  lateThresholdPercent?: number;
}): AttendanceQrToken {
  const now = Date.now();
  const entry: AttendanceQrToken = {
    token: crypto.randomUUID(),
    classId: params.classId,
    className: params.className,
    date: params.date,
    lectureNumber: params.lectureNumber,
    ...(params.subjectId ? { subjectId: params.subjectId } : {}),
    ...(params.subjectName ? { subjectName: params.subjectName } : {}),
    ...(params.lectureTime ? { lectureTime: params.lectureTime } : {}),
    ...(typeof params.lateThresholdPercent === "number"
      ? { lateThresholdPercent: params.lateThresholdPercent }
      : {}),
    createdAt: now,
    expiresAt: now + QR_EXPIRY_SECONDS * 1000,
    used: false,
  };

  const local = readLocalMap<AttendanceQrToken>(ATT_TOKENS_KEY);
  local[entry.token] = entry;
  writeLocalMap(ATT_TOKENS_KEY, local);

  queueableFirestoreSet("qrAttendanceTokens", entry.token, entry as unknown as Record<string, unknown>);
  return entry;
}

export function invalidateAttendanceQrToken(token: string): void {
  const local = readLocalMap<AttendanceQrToken>(ATT_TOKENS_KEY);
  if (local[token]) {
    local[token] = { ...local[token], used: true };
    writeLocalMap(ATT_TOKENS_KEY, local);
  }
  queueableFirestoreUpdate("qrAttendanceTokens", token, { used: true });
}

export function subscribeToAttendanceQrToken(
  token: string,
  onUsed: (usedBy?: string) => void
): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== ATT_TOKENS_KEY) return;
    const map = readLocalMap<AttendanceQrToken>(ATT_TOKENS_KEY);
    if (map[token]?.used) onUsed(map[token].usedBy);
  };
  window.addEventListener("storage", onStorage);

  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(QR_CHANNEL_NAME);
    ch.onmessage = (e) => {
      if (e.data?.type === "att-token-used" && e.data?.token === token) {
        onUsed(e.data.usedBy);
      }
    };
  } catch {
    // Ignore
  }

  let unsubFirestore = () => {};
  try {
    unsubFirestore = onSnapshot(
      doc(firestore, "qrAttendanceTokens", token),
      (snap) => {
        const data = snap.data() as AttendanceQrToken | undefined;
        if (data?.used) onUsed(data.usedBy);
      },
      () => {}
    );
  } catch {
    // Ignore
  }

  return () => {
    window.removeEventListener("storage", onStorage);
    ch?.close();
    unsubFirestore();
  };
}

export async function consumeAttendanceQr(params: {
  classId: string;
  token: string;
  studentName: string;
  studentEmail: string;
}): Promise<AttendanceScan> {
  const { classId, token, studentName, studentEmail } = params;
  const emailLower = studentEmail.trim().toLowerCase();
  const now = Date.now();
  let meta: Pick<
    AttendanceQrToken,
    "date" | "lectureNumber" | "subjectId" | "subjectName" | "lectureTime" | "lateThresholdPercent"
  > = {
    date: new Date().toISOString().split("T")[0],
    lectureNumber: 1,
  };
  let builtScan: AttendanceScan | null = null;

  const hasLocalDuplicateScan = (date: string, lectureNumber: number) => {
    const scanId = `${classId}_${date}_${lectureNumber}_${emailLower}`;
    const localScans = readLocalMap<AttendanceScan>(ATT_SCANS_KEY);
    return Boolean(
      localScans[scanId] ||
        Object.values(localScans).some(
          (s) =>
            s.classId === classId &&
            s.date === date &&
            s.lectureNumber === lectureNumber &&
            s.studentEmail.toLowerCase() === emailLower
        )
    );
  };

  let usedFirestore = false;
  let firestoreDenied = false;
  try {
    const tokenRef = doc(firestore, "qrAttendanceTokens", token);
    const snap = await getDoc(tokenRef);
    if (snap.exists()) {
      const preData = snap.data() as AttendanceQrToken | undefined;
      if (preData && preData.classId === classId) {
        if (hasLocalDuplicateScan(preData.date, preData.lectureNumber)) {
          throw new Error("You have already marked attendance for this lecture.");
        }
        const activeBan = await getActiveBlacklistForStudentSubject(
          classId,
          emailLower,
          preData.subjectId
        );
        if (activeBan) {
          recordBlacklistLectureAbsence(
            activeBan.id,
            `${preData.date}_${preData.lectureNumber}`
          );
          throw new Error(
            `You are blacklisted from ${activeBan.subjectName} for this lecture. Marked Absent (-2 behaviour pts).`
          );
        }
      }
      usedFirestore = true;
      await runTransaction(firestore, async (tx) => {
        const currentSnap = await tx.get(tokenRef);
        const data = currentSnap.data() as AttendanceQrToken | undefined;
        if (!data || data.classId !== classId) {
          throw new Error("Invalid attendance QR code for this class.");
        }
        const scanId = `${classId}_${data.date}_${data.lectureNumber}_${emailLower}`;
        const scanRef = doc(firestore, "attendanceScans", scanId);
        const existingScanSnap = await tx.get(scanRef);
        if (existingScanSnap.exists()) {
          throw new Error("You have already marked attendance for this lecture.");
        }
        if (data.used) {
          throw new Error("This QR code has already been used. Scan the new QR code.");
        }
        if (now > data.expiresAt) {
          throw new Error("This QR code has expired (40s limit). Scan the new QR code.");
        }
        meta = {
          date: data.date,
          lectureNumber: data.lectureNumber,
          subjectId: data.subjectId,
          subjectName: data.subjectName,
          lectureTime: data.lectureTime,
          lateThresholdPercent: data.lateThresholdPercent,
        };
        const attendanceStatus = computeAttendanceStatusFromLectureTime(
          meta.date,
          meta.lectureTime,
          now,
          meta.lateThresholdPercent
        );
        builtScan = {
          id: scanId,
          classId,
          date: meta.date,
          lectureNumber: meta.lectureNumber,
          ...(meta.subjectId ? { subjectId: meta.subjectId } : {}),
          ...(meta.subjectName ? { subjectName: meta.subjectName } : {}),
          ...(meta.lectureTime ? { lectureTime: meta.lectureTime } : {}),
          status: attendanceStatus,
          studentName: studentName.trim(),
          studentEmail: emailLower,
          token,
          createdAt: now,
        };
        tx.update(tokenRef, { used: true, usedBy: emailLower });
        tx.set(scanRef, builtScan);
      });
    }
  } catch (err) {
    if (usedFirestore) {
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code?: string }).code)
          : "";
      if (code === "permission-denied") {
        throw new Error(
          "Unable to verify attendance QR permissions. Please ensure you are signed in with your UOL student account and try again."
        );
      }
      throw err;
    }
    if (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "permission-denied") {
      firestoreDenied = true;
    }
  }

  if (!usedFirestore) {
    const localTokens = readLocalMap<AttendanceQrToken>(ATT_TOKENS_KEY);
    const data = localTokens[token];
    if (!data || data.classId !== classId) {
      throw new Error(
        firestoreDenied
          ? "Unable to process attendance right now. Please try again."
          : "Invalid or expired attendance QR code."
      );
    }
    if (hasLocalDuplicateScan(data.date, data.lectureNumber)) {
      throw new Error("You have already marked attendance for this lecture.");
    }
    if (data.used) {
      throw new Error("This QR code has already been used. Scan the new QR code.");
    }
    if (now > data.expiresAt) {
      throw new Error("This QR code has expired (40s limit). Scan the new QR code.");
    }
    const activeBan = await getActiveBlacklistForStudentSubject(
      classId,
      emailLower,
      data.subjectId
    );
    if (activeBan) {
      recordBlacklistLectureAbsence(activeBan.id, `${data.date}_${data.lectureNumber}`);
      throw new Error(
        `You are blacklisted from ${activeBan.subjectName} for this lecture. Marked Absent (-2 behaviour pts).`
      );
    }
    meta = {
      date: data.date,
      lectureNumber: data.lectureNumber,
      subjectId: data.subjectId,
      subjectName: data.subjectName,
      lectureTime: data.lectureTime,
      lateThresholdPercent: data.lateThresholdPercent,
    };
    localTokens[token] = { ...data, used: true, usedBy: emailLower };
    writeLocalMap(ATT_TOKENS_KEY, localTokens);
  }

  const scan: AttendanceScan = builtScan ?? {
    id: `${classId}_${meta.date}_${meta.lectureNumber}_${emailLower}`,
    classId,
    date: meta.date,
    lectureNumber: meta.lectureNumber,
    ...(meta.subjectId ? { subjectId: meta.subjectId } : {}),
    ...(meta.subjectName ? { subjectName: meta.subjectName } : {}),
    ...(meta.lectureTime ? { lectureTime: meta.lectureTime } : {}),
    status: computeAttendanceStatusFromLectureTime(
      meta.date,
      meta.lectureTime,
      now,
      meta.lateThresholdPercent
    ),
    studentName: studentName.trim(),
    studentEmail: emailLower,
    token,
    createdAt: now,
  };

  const localScans = readLocalMap<AttendanceScan>(ATT_SCANS_KEY);
  localScans[scan.id] = scan;
  writeLocalMap(ATT_SCANS_KEY, localScans);
  broadcastQrEvent({ type: "att-token-used", token, usedBy: emailLower });
  broadcastQrEvent({ type: "att-scans-updated" });

  if (!usedFirestore) {
    queueableFirestoreSet("attendanceScans", scan.id, scan as unknown as Record<string, unknown>);
  }
  return scan;
}

function subscribeToAttendanceScanQuery(
  filterLocal: (scan: AttendanceScan) => boolean,
  constraints: ReturnType<typeof where>[],
  callback: (scans: AttendanceScan[]) => void
): () => void {
  const getLocal = () =>
    Object.values(readLocalMap<AttendanceScan>(ATT_SCANS_KEY)).filter(filterLocal);

  const emitMerged = (remote: AttendanceScan[] = []) => {
    const merged = new Map<string, AttendanceScan>();
    getLocal().forEach((s) => merged.set(s.id, s));
    remote.forEach((s) => merged.set(s.id, s));
    callback(Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt));
  };
  emitMerged();

  const onStorage = (e: StorageEvent) => {
    if (e.key === ATT_SCANS_KEY) emitMerged();
  };
  window.addEventListener("storage", onStorage);

  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(QR_CHANNEL_NAME);
    ch.onmessage = (e) => {
      if (e.data?.type === "att-scans-updated") emitMerged();
    };
  } catch {
    // Ignore
  }

  let unsubFirestore = () => {};
  try {
    const q = query(collection(firestore, "attendanceScans"), ...constraints);
    unsubFirestore = onSnapshot(
      q,
      (snapshot) => {
        const remote = snapshot.docs.map((d) => d.data() as AttendanceScan);
        emitMerged(remote);
      },
      () => {}
    );
  } catch {
    // Ignore
  }

  return () => {
    window.removeEventListener("storage", onStorage);
    ch?.close();
    unsubFirestore();
  };
}

export function subscribeToAttendanceScans(
  classId: string,
  date: string,
  lectureNumber: number,
  callback: (scans: AttendanceScan[]) => void
): () => void {
  return subscribeToAttendanceScanQuery(
    (s) => s.classId === classId && s.date === date && s.lectureNumber === lectureNumber,
    [
      where("classId", "==", classId),
      where("date", "==", date),
      where("lectureNumber", "==", lectureNumber),
    ],
    callback
  );
}

/**
 * Subscribe to all QR attendance scans for a specific student inside a class.
 */
export function subscribeToStudentAttendanceScans(
  classId: string,
  studentEmail: string,
  callback: (scans: AttendanceScan[]) => void
): () => void {
  const normalizedEmail = studentEmail.trim().toLowerCase();
  return subscribeToAttendanceScanQuery(
    (s) => s.classId === classId && s.studentEmail.toLowerCase() === normalizedEmail,
    [where("classId", "==", classId), where("studentEmail", "==", normalizedEmail)],
    callback
  );
}
