import {
  collection,
  getDocs,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { auth as firebaseAuth, firestore } from "./firebase";
import { queueableFirestoreSet, queueableFirestoreUpdate } from "./offlineSyncQueue";

const NOTIFS_KEY = "markme_student_notifications";
const BLACKLISTS_KEY = "markme_student_blacklists";
const BEHAVIOUR_SYNC_KEY = "markme_synced_behaviour";
const BEHAVIOUR_VIS_KEY = "markme_behaviour_visibility";
const CHANNEL_NAME = "markme-qr-sync";

export interface StudentNotification {
  id: string;
  classId: string;
  className?: string;
  studentEmail?: string;
  kind: "task" | "warning" | "blacklist" | "kicked" | "approved";
  title: string;
  message: string;
  dueDate?: string;
  createdAt: number;
}

export interface StudentBlacklist {
  id: string;
  classId: string;
  studentId: string;
  studentEmail: string;
  studentName: string;
  subjectId: string;
  subjectName: string;
  totalLectures: number;
  consumedLectureKeys: string[];
  active: boolean;
  reason?: string;
  createdAt: number;
  liftedAt?: number;
}

function readLocalMap<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function writeLocalMap<T>(key: string, map: Record<string, T>): void {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

type SyncBroadcastType =
  | "student-notifs-updated"
  | "student-blacklists-updated"
  | "synced-behaviour-updated"
  | "behaviour-vis-updated";

function broadcastUpdate(type: SyncBroadcastType): void {
  try {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ type });
    ch.close();
  } catch {
    // BroadcastChannel unavailable
  }
}

function subscribeToSyncedCollection<T extends { id: string }>(params: {
  storageKey: string;
  broadcastType: SyncBroadcastType;
  collectionName:
    | "studentNotifications"
    | "studentBlacklists"
    | "syncedBehaviour"
    | "behaviourVisibility";
  constraints: ReturnType<typeof where>[];
  filterLocal: (item: T) => boolean;
  sortItems: (items: T[]) => T[];
  callback: (items: T[]) => void;
}): () => void {
  const {
    storageKey,
    broadcastType,
    collectionName,
    constraints,
    filterLocal,
    sortItems,
    callback,
  } = params;

  let latestRemote: T[] = [];

  const emitMerged = (remote?: T[]) => {
    if (remote !== undefined) {
      latestRemote = remote;
    }
    const merged = new Map<string, T>();
    Object.values(readLocalMap<T>(storageKey))
      .filter(filterLocal)
      .forEach((item) => merged.set(item.id, item));
    latestRemote.filter(filterLocal).forEach((item) => merged.set(item.id, item));
    callback(sortItems(Array.from(merged.values())));
  };

  emitMerged();

  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey) emitMerged();
  };
  window.addEventListener("storage", onStorage);

  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(CHANNEL_NAME);
    ch.onmessage = (e) => {
      if (e.data?.type === broadcastType) emitMerged();
    };
  } catch {
    // Ignore
  }

  let unsubFirestore = () => {};
  try {
    const q = constraints.length
      ? query(collection(firestore, collectionName), ...constraints)
      : query(collection(firestore, collectionName));
    unsubFirestore = onSnapshot(
      q,
      (snapshot) => {
        const remote = snapshot.docs.map((d) => d.data() as T);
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

// ========== STUDENT NOTIFICATIONS ==========

export function publishStudentNotification(params: {
  classId: string;
  className?: string;
  studentEmail?: string;
  kind: StudentNotification["kind"];
  title: string;
  message: string;
  dueDate?: string;
}): StudentNotification {
  const entry: StudentNotification = {
    id: crypto.randomUUID(),
    classId: params.classId,
    ...(params.className ? { className: params.className } : {}),
    ...(params.studentEmail ? { studentEmail: params.studentEmail.trim().toLowerCase() } : {}),
    kind: params.kind,
    title: params.title.trim(),
    message: params.message.trim(),
    ...(params.dueDate ? { dueDate: params.dueDate } : {}),
    createdAt: Date.now(),
    ...(firebaseAuth.currentUser?.isAnonymous ? { demoTeacher: true } : {}),
  };

  const local = readLocalMap<StudentNotification>(NOTIFS_KEY);
  local[entry.id] = entry;
  writeLocalMap(NOTIFS_KEY, local);
  broadcastUpdate("student-notifs-updated");

  queueableFirestoreSet("studentNotifications", entry.id, entry as unknown as Record<string, unknown>);
  return entry;
}

export function subscribeToStudentNotifications(
  studentEmail: string,
  enrolledClassIds: string[],
  callback: (notifications: StudentNotification[]) => void
): () => void {
  const emailLower = studentEmail.trim().toLowerCase();
  const classSet = new Set(enrolledClassIds);

  return subscribeToSyncedCollection<StudentNotification>({
    storageKey: NOTIFS_KEY,
    broadcastType: "student-notifs-updated",
    collectionName: "studentNotifications",
    constraints: [],
    filterLocal: (n) =>
      n.studentEmail
        ? n.studentEmail.toLowerCase() === emailLower
        : classSet.has(n.classId),
    sortItems: (items) => items.sort((a, b) => b.createdAt - a.createdAt),
    callback,
  });
}

// ========== STUDENT SUBJECT BLACKLIST ==========

export function createStudentBlacklist(params: {
  classId: string;
  className?: string;
  studentId: string;
  studentEmail: string;
  studentName: string;
  subjectId: string;
  subjectName: string;
  totalLectures: number;
  reason?: string;
}): StudentBlacklist {
  const clampedLectures = Math.max(1, Math.min(4, Math.round(params.totalLectures)));
  const entry: StudentBlacklist = {
    id: crypto.randomUUID(),
    classId: params.classId,
    studentId: params.studentId,
    studentEmail: params.studentEmail.trim().toLowerCase(),
    studentName: params.studentName.trim(),
    subjectId: params.subjectId || "__general__",
    subjectName: params.subjectName || "General Lecture",
    totalLectures: clampedLectures,
    consumedLectureKeys: [],
    active: true,
    ...(params.reason?.trim() ? { reason: params.reason.trim() } : {}),
    createdAt: Date.now(),
  };

  const local = readLocalMap<StudentBlacklist>(BLACKLISTS_KEY);
  local[entry.id] = entry;
  writeLocalMap(BLACKLISTS_KEY, local);
  broadcastUpdate("student-blacklists-updated");

  queueableFirestoreSet("studentBlacklists", entry.id, entry as unknown as Record<string, unknown>);

  if (entry.studentEmail) {
    publishStudentNotification({
      classId: params.classId,
      className: params.className,
      studentEmail: entry.studentEmail,
      kind: "blacklist",
      title: `Blacklisted: ${entry.subjectName}`,
      message: `Banned for next ${clampedLectures} lecture(s). Attendance will be marked Absent (-2 behaviour pts/lecture).${entry.reason ? ` Reason: ${entry.reason}` : ""}`,
    });
  }

  return entry;
}

export function liftStudentBlacklist(blacklistId: string, className?: string): void {
  const local = readLocalMap<StudentBlacklist>(BLACKLISTS_KEY);
  const existing = local[blacklistId];
  const liftedAt = Date.now();

  if (existing) {
    local[blacklistId] = { ...existing, active: false, liftedAt };
    writeLocalMap(BLACKLISTS_KEY, local);
    broadcastUpdate("student-blacklists-updated");

    if (existing.studentEmail) {
      publishStudentNotification({
        classId: existing.classId,
        className,
        studentEmail: existing.studentEmail,
        kind: "warning",
        title: `Blacklist Lifted: ${existing.subjectName}`,
        message: `Your teacher has allowed you back for upcoming ${existing.subjectName} lectures. Previous recorded absences remain unchanged.`,
      });
    }
  }

  queueableFirestoreUpdate("studentBlacklists", blacklistId, {
    active: false,
    liftedAt,
  });
}

export function recordBlacklistLectureAbsence(blacklistId: string, lectureKey: string): void {
  const local = readLocalMap<StudentBlacklist>(BLACKLISTS_KEY);
  const existing = local[blacklistId];
  if (!existing) return;

  if (existing.consumedLectureKeys.includes(lectureKey)) return;
  const nextKeys = [...existing.consumedLectureKeys, lectureKey];
  const stillActive = existing.active && nextKeys.length < existing.totalLectures;

  local[blacklistId] = {
    ...existing,
    consumedLectureKeys: nextKeys,
    active: stillActive,
  };
  writeLocalMap(BLACKLISTS_KEY, local);
  broadcastUpdate("student-blacklists-updated");

  queueableFirestoreUpdate("studentBlacklists", blacklistId, {
    consumedLectureKeys: nextKeys,
    active: stillActive,
  });
}

export async function getActiveBlacklistForStudentSubject(
  classId: string,
  studentEmail: string,
  subjectId?: string
): Promise<StudentBlacklist | null> {
  const emailLower = studentEmail.trim().toLowerCase();
  const targetSubject = subjectId || "__general__";

  const matches = (b: StudentBlacklist) =>
    b.classId === classId &&
    b.studentEmail.toLowerCase() === emailLower &&
    b.active &&
    b.consumedLectureKeys.length < b.totalLectures &&
    (b.subjectId === targetSubject || b.subjectId === "__general__");

  const localMatch = Object.values(readLocalMap<StudentBlacklist>(BLACKLISTS_KEY)).find(matches);
  if (localMatch) return localMatch;

  try {
    const q = query(
      collection(firestore, "studentBlacklists"),
      where("classId", "==", classId),
      where("studentEmail", "==", emailLower),
      where("active", "==", true)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data() as StudentBlacklist;
      if (matches(data)) {
        const local = readLocalMap<StudentBlacklist>(BLACKLISTS_KEY);
        local[data.id] = data;
        writeLocalMap(BLACKLISTS_KEY, local);
        return data;
      }
    }
  } catch {
    // Ignore Firestore errors
  }

  return null;
}

export function subscribeToClassBlacklists(
  classId: string,
  callback: (blacklists: StudentBlacklist[]) => void
): () => void {
  return subscribeToSyncedCollection<StudentBlacklist>({
    storageKey: BLACKLISTS_KEY,
    broadcastType: "student-blacklists-updated",
    collectionName: "studentBlacklists",
    constraints: [where("classId", "==", classId)],
    filterLocal: (b) => b.classId === classId,
    sortItems: (items) => items.sort((a, b) => b.createdAt - a.createdAt),
    callback,
  });
}

export function subscribeToStudentBlacklists(
  studentEmail: string,
  callback: (blacklists: StudentBlacklist[]) => void
): () => void {
  const emailLower = studentEmail.trim().toLowerCase();
  return subscribeToSyncedCollection<StudentBlacklist>({
    storageKey: BLACKLISTS_KEY,
    broadcastType: "student-blacklists-updated",
    collectionName: "studentBlacklists",
    constraints: [where("studentEmail", "==", emailLower)],
    filterLocal: (b) => b.studentEmail.toLowerCase() === emailLower,
    sortItems: (items) => items.sort((a, b) => b.createdAt - a.createdAt),
    callback,
  });
}

// ========== BEHAVIOUR HISTORY LOG & VISIBILITY ==========

export interface SyncedBehaviourEntry {
  id: string;
  classId: string;
  studentEmail: string;
  date: string;
  lectureNumber: number;
  subjectName?: string;
  rating: string;
  delta: number;
  comments?: string;
  updatedAt: number;
}

interface BehaviourVisibilityDoc {
  id: string;
  visible: boolean;
}

export function syncBehaviourEntry(params: Omit<SyncedBehaviourEntry, "id" | "updatedAt">): void {
  const emailLower = params.studentEmail.trim().toLowerCase();
  if (!emailLower) return;
  const id = `${params.classId}_${params.date}_${params.lectureNumber}_${emailLower}`;
  const entry: SyncedBehaviourEntry = {
    ...params,
    id,
    studentEmail: emailLower,
    updatedAt: Date.now(),
  };
  const local = readLocalMap<SyncedBehaviourEntry>(BEHAVIOUR_SYNC_KEY);
  local[id] = entry;
  writeLocalMap(BEHAVIOUR_SYNC_KEY, local);
  broadcastUpdate("synced-behaviour-updated");
  queueableFirestoreSet("syncedBehaviour", id, entry as unknown as Record<string, unknown>);
}

export function subscribeToStudentBehaviourEntries(
  classId: string,
  studentEmail: string,
  callback: (entries: SyncedBehaviourEntry[]) => void
): () => void {
  const emailLower = studentEmail.trim().toLowerCase();
  return subscribeToSyncedCollection<SyncedBehaviourEntry>({
    storageKey: BEHAVIOUR_SYNC_KEY,
    broadcastType: "synced-behaviour-updated",
    collectionName: "syncedBehaviour",
    constraints: [where("classId", "==", classId), where("studentEmail", "==", emailLower)],
    filterLocal: (e) => e.classId === classId && e.studentEmail.toLowerCase() === emailLower,
    sortItems: (items) => items.sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt),
    callback,
  });
}

export function setBehaviourHistoryVisible(classId: string, visible: boolean): void {
  const docEntry: BehaviourVisibilityDoc = { id: classId, visible };
  const local = readLocalMap<BehaviourVisibilityDoc>(BEHAVIOUR_VIS_KEY);
  local[classId] = docEntry;
  writeLocalMap(BEHAVIOUR_VIS_KEY, local);
  broadcastUpdate("behaviour-vis-updated");
  queueableFirestoreSet("behaviourVisibility", classId, docEntry as unknown as Record<string, unknown>);
}

export function subscribeToBehaviourHistoryVisibility(
  classId: string,
  callback: (visible: boolean) => void
): () => void {
  return subscribeToSyncedCollection<BehaviourVisibilityDoc>({
    storageKey: BEHAVIOUR_VIS_KEY,
    broadcastType: "behaviour-vis-updated",
    collectionName: "behaviourVisibility",
    constraints: [where("id", "==", classId)],
    filterLocal: (d) => d.id === classId,
    sortItems: (items) => items,
    callback: (items) => callback(items[0]?.visible ?? true),
  });
}
