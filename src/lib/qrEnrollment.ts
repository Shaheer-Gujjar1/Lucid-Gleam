import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  collection,
  query,
  where,
  onSnapshot,
  runTransaction,
} from "firebase/firestore";
import { firestore } from "./firebase";

export const QR_EXPIRY_SECONDS = 40;
const TOKENS_KEY = "markme-qr-tokens";
const REQUESTS_KEY = "markme-join-requests";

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
  rollNumber?: string;
  status: "pending" | "approved" | "rejected";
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

export async function createJoinToken(classId: string, className: string): Promise<QrJoinToken> {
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

  try {
    await setDoc(doc(firestore, "qrJoinTokens", entry.token), entry);
  } catch {
    // Fallback to localStorage when Firestore is offline/unconfigured
  }
  return entry;
}

export async function invalidateJoinToken(token: string): Promise<void> {
  const local = readLocalMap<QrJoinToken>(TOKENS_KEY);
  if (local[token]) {
    local[token] = { ...local[token], used: true };
    writeLocalMap(TOKENS_KEY, local);
  }
  try {
    await updateDoc(doc(firestore, "qrJoinTokens", token), { used: true });
  } catch {
    // Ignore
  }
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

  let unsubFirestore = () => {};
  try {
    unsubFirestore = onSnapshot(doc(firestore, "qrJoinTokens", token), (snap) => {
      const data = snap.data() as QrJoinToken | undefined;
      if (data?.used) onUsed(data.usedBy);
    });
  } catch {
    // Ignore
  }

  return () => {
    window.removeEventListener("storage", onStorage);
    unsubFirestore();
  };
}

export async function consumeAndSendJoinRequest(params: {
  classId: string;
  token: string;
  studentName: string;
  studentEmail: string;
  rollNumber?: string;
}): Promise<JoinRequest> {
  const { classId, token, studentName, studentEmail, rollNumber } = params;
  const now = Date.now();
  let className = "Class";

  // Try Firestore transaction first for atomic single-use enforcement
  let usedFirestore = false;
  try {
    const tokenRef = doc(firestore, "qrJoinTokens", token);
    const snap = await getDoc(tokenRef);
    if (snap.exists()) {
      usedFirestore = true;
      await runTransaction(firestore, async (tx) => {
        const currentSnap = await tx.get(tokenRef);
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
        tx.update(tokenRef, { used: true, usedBy: studentEmail });
      });
    }
  } catch (err) {
    if (usedFirestore) throw err;
  }

  // Fallback / local sync check
  if (!usedFirestore) {
    const localTokens = readLocalMap<QrJoinToken>(TOKENS_KEY);
    const data = localTokens[token];
    if (!data || data.classId !== classId) {
      throw new Error("Invalid or expired QR code.");
    }
    if (data.used) {
      throw new Error("This QR code has already been used. Ask your teacher for the new QR.");
    }
    if (now > data.expiresAt) {
      throw new Error("This QR code has expired (40s limit). Scan the new QR code.");
    }
    className = data.className;
    localTokens[token] = { ...data, used: true, usedBy: studentEmail };
    writeLocalMap(TOKENS_KEY, localTokens);
  }

  const request: JoinRequest = {
    id: crypto.randomUUID(),
    classId,
    className,
    studentName: studentName.trim(),
    studentEmail: studentEmail.trim().toLowerCase(),
    rollNumber: rollNumber?.trim() || undefined,
    status: "pending",
    createdAt: now,
  };

  const localReqs = readLocalMap<JoinRequest>(REQUESTS_KEY);
  localReqs[request.id] = request;
  writeLocalMap(REQUESTS_KEY, localReqs);

  try {
    await setDoc(doc(firestore, "joinRequests", request.id), request);
  } catch {
    // Ignore if offline
  }

  return request;
}

export function subscribeToClassJoinRequests(
  classId: string,
  callback: (requests: JoinRequest[]) => void
): () => void {
  const emitLocal = () => {
    const all = Object.values(readLocalMap<JoinRequest>(REQUESTS_KEY)).filter(
      (r) => r.classId === classId && r.status === "pending"
    );
    callback(all.sort((a, b) => b.createdAt - a.createdAt));
  };
  emitLocal();

  const onStorage = (e: StorageEvent) => {
    if (e.key === REQUESTS_KEY) emitLocal();
  };
  window.addEventListener("storage", onStorage);

  let unsubFirestore = () => {};
  try {
    const q = query(
      collection(firestore, "joinRequests"),
      where("classId", "==", classId),
      where("status", "==", "pending")
    );
    unsubFirestore = onSnapshot(q, (snapshot) => {
      const remote = snapshot.docs.map((d) => d.data() as JoinRequest);
      callback(remote.sort((a, b) => b.createdAt - a.createdAt));
    });
  } catch {
    // Ignore
  }

  return () => {
    window.removeEventListener("storage", onStorage);
    unsubFirestore();
  };
}

export async function updateJoinRequestStatus(
  requestId: string,
  status: "approved" | "rejected"
): Promise<void> {
  const local = readLocalMap<JoinRequest>(REQUESTS_KEY);
  if (local[requestId]) {
    local[requestId] = { ...local[requestId], status };
    writeLocalMap(REQUESTS_KEY, local);
  }
  try {
    await updateDoc(doc(firestore, "joinRequests", requestId), { status });
  } catch {
    // Ignore
  }
}
