import {
  collection,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { firestore } from "./firebase";
import {
  queueableFirestoreDelete,
  queueableFirestoreSet,
} from "./offlineSyncQueue";
import type { Grade, Task } from "./db";

const TASKS_KEY = "markme_synced_tasks";
const GRADES_KEY = "markme_synced_grades";
const CLASSES_KEY = "markme_synced_classes";
const CHANNEL_NAME = "markme-qr-sync";

export interface SyncedTask {
  id: string;
  classId: string;
  title: string;
  type: Task["type"];
  customTypeLabel?: string;
  description?: string;
  maxScore: number;
  dueDate?: string;
  includeInMarksSheet: boolean;
  createdAt: number;
}

export interface SyncedGrade {
  id: string;
  classId: string;
  taskId: string;
  studentId: string;
  studentEmail: string;
  studentName: string;
  score: number;
  feedback?: string;
  gradedAt: number;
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

type SyncType = "synced-tasks-updated" | "synced-grades-updated" | "synced-classes-updated";

function broadcastSync(type: SyncType): void {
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
  broadcastType: SyncType;
  collectionName: "syncedTasks" | "syncedGrades" | "syncedClasses";
  constraints: ReturnType<typeof where>[];
  filterLocal: (item: T) => boolean;
  callback: (items: T[]) => void;
}): () => void {
  const { storageKey, broadcastType, collectionName, constraints, filterLocal, callback } = params;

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
    callback(Array.from(merged.values()));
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

export function syncTaskToStudents(task: Task): void {
  const entry: SyncedTask = {
    id: task.id,
    classId: task.classId,
    title: task.title,
    type: task.type,
    ...(task.customTypeLabel ? { customTypeLabel: task.customTypeLabel } : {}),
    ...(task.description ? { description: task.description } : {}),
    maxScore: task.maxScore,
    ...(task.dueDate ? { dueDate: new Date(task.dueDate).toISOString() } : {}),
    includeInMarksSheet: task.includeInMarksSheet,
    createdAt: new Date(task.createdAt).getTime(),
  };

  const local = readLocalMap<SyncedTask>(TASKS_KEY);
  local[entry.id] = entry;
  writeLocalMap(TASKS_KEY, local);
  broadcastSync("synced-tasks-updated");

  queueableFirestoreSet("syncedTasks", entry.id, entry as unknown as Record<string, unknown>);
}

export function removeSyncedTask(taskId: string): void {
  const local = readLocalMap<SyncedTask>(TASKS_KEY);
  if (local[taskId]) {
    delete local[taskId];
    writeLocalMap(TASKS_KEY, local);
    broadcastSync("synced-tasks-updated");
  }
  queueableFirestoreDelete("syncedTasks", taskId);
}

export function subscribeToClassSyncedTasks(
  classId: string,
  callback: (tasks: Task[]) => void
): () => void {
  return subscribeToSyncedCollection<SyncedTask>({
    storageKey: TASKS_KEY,
    broadcastType: "synced-tasks-updated",
    collectionName: "syncedTasks",
    constraints: [where("classId", "==", classId)],
    filterLocal: (t) => t.classId === classId,
    callback: (items) =>
      callback(
        items.map((t) => ({
          ...t,
          dueDate: t.dueDate ? new Date(t.dueDate) : undefined,
          createdAt: new Date(t.createdAt),
        }))
      ),
  });
}

export function subscribeToAllSyncedTasks(
  classIds: string[],
  callback: (tasks: Task[]) => void
): () => void {
  const set = new Set(classIds);
  return subscribeToSyncedCollection<SyncedTask>({
    storageKey: TASKS_KEY,
    broadcastType: "synced-tasks-updated",
    collectionName: "syncedTasks",
    constraints: [],
    filterLocal: (t) => set.has(t.classId),
    callback: (items) =>
      callback(
        items.map((t) => ({
          ...t,
          dueDate: t.dueDate ? new Date(t.dueDate) : undefined,
          createdAt: new Date(t.createdAt),
        }))
      ),
  });
}

export function syncGradeToStudent(params: {
  classId: string;
  taskId: string;
  studentId: string;
  studentEmail?: string;
  studentName: string;
  grade: Grade;
}): void {
  const emailLower = (params.studentEmail || params.studentName).trim().toLowerCase();
  const id = `${params.taskId}_${emailLower}`;
  const entry: SyncedGrade = {
    id,
    classId: params.classId,
    taskId: params.taskId,
    studentId: params.studentId,
    studentEmail: emailLower,
    studentName: params.studentName.trim(),
    score: params.grade.score,
    ...(params.grade.feedback ? { feedback: params.grade.feedback } : {}),
    gradedAt: new Date(params.grade.gradedAt).getTime(),
  };

  const local = readLocalMap<SyncedGrade>(GRADES_KEY);
  local[id] = entry;
  writeLocalMap(GRADES_KEY, local);
  broadcastSync("synced-grades-updated");

  queueableFirestoreSet("syncedGrades", id, entry as unknown as Record<string, unknown>);
}

export function removeSyncedGrade(taskId: string, studentEmail?: string, studentName?: string): void {
  const emailLower = (studentEmail || studentName || "").trim().toLowerCase();
  if (!emailLower) return;
  const id = `${taskId}_${emailLower}`;
  const local = readLocalMap<SyncedGrade>(GRADES_KEY);
  if (local[id]) {
    delete local[id];
    writeLocalMap(GRADES_KEY, local);
    broadcastSync("synced-grades-updated");
  }
  queueableFirestoreDelete("syncedGrades", id);
}

export function subscribeToStudentClassGrades(
  classId: string,
  studentEmail: string,
  callback: (grades: Grade[]) => void
): () => void {
  const emailLower = studentEmail.trim().toLowerCase();
  return subscribeToSyncedCollection<SyncedGrade>({
    storageKey: GRADES_KEY,
    broadcastType: "synced-grades-updated",
    collectionName: "syncedGrades",
    constraints: [where("classId", "==", classId), where("studentEmail", "==", emailLower)],
    filterLocal: (g) => g.classId === classId && g.studentEmail.toLowerCase() === emailLower,
    callback: (items) =>
      callback(
        items.map((g) => ({
          id: g.id,
          studentId: g.studentId,
          taskId: g.taskId,
          score: g.score,
          feedback: g.feedback,
          gradedAt: new Date(g.gradedAt),
        }))
      ),
  });
}

export function subscribeToStudentAllGrades(
  studentEmail: string,
  callback: (grades: SyncedGrade[]) => void
): () => void {
  const emailLower = studentEmail.trim().toLowerCase();
  return subscribeToSyncedCollection<SyncedGrade>({
    storageKey: GRADES_KEY,
    broadcastType: "synced-grades-updated",
    collectionName: "syncedGrades",
    constraints: [where("studentEmail", "==", emailLower)],
    filterLocal: (g) => g.studentEmail.toLowerCase() === emailLower,
    callback,
  });
}

export interface SyncedClassMeta {
  id: string;
  name: string;
  program?: string;
  semester?: string;
  section?: string;
  subject?: string;
  teacherName?: string;
  updatedAt: number;
}

export function syncClassMeta(cls: {
  id: string;
  name: string;
  program?: string;
  semester?: string;
  section?: string;
  subject?: string;
  teacherName?: string;
}): void {
  const entry: SyncedClassMeta = {
    id: cls.id,
    name: cls.name.trim(),
    ...(cls.program ? { program: cls.program } : {}),
    ...(cls.semester ? { semester: cls.semester } : {}),
    ...(cls.section ? { section: cls.section } : {}),
    ...(cls.subject ? { subject: cls.subject } : {}),
    ...(cls.teacherName ? { teacherName: cls.teacherName } : {}),
    updatedAt: Date.now(),
  };
  const local = readLocalMap<SyncedClassMeta>(CLASSES_KEY);
  local[entry.id] = entry;
  writeLocalMap(CLASSES_KEY, local);
  broadcastSync("synced-classes-updated");
  queueableFirestoreSet("syncedClasses", entry.id, entry as unknown as Record<string, unknown>);
}

export function subscribeToSyncedClasses(
  classIds: string[],
  callback: (classes: SyncedClassMeta[]) => void
): () => void {
  const set = new Set(classIds);
  return subscribeToSyncedCollection<SyncedClassMeta>({
    storageKey: CLASSES_KEY,
    broadcastType: "synced-classes-updated",
    collectionName: "syncedClasses",
    constraints: [],
    filterLocal: (c) => set.has(c.id),
    callback,
  });
}
