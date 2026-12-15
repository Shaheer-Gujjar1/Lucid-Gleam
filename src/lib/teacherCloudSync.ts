import { collection, getDocs, query, where } from "firebase/firestore";
import { auth, firestore } from "./firebase";
import { resolveRoleFromEmail } from "./auth";
import { queueableFirestoreDelete, queueableFirestoreSet } from "./offlineSyncQueue";
import type { Class, Institute, Student } from "./db";

function stripUndefined<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (obj !== null && typeof obj === "object" && !(obj instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return obj;
}

function getSignedInTeacherEmail(): string | null {
  const email = auth.currentUser?.email?.trim().toLowerCase();
  if (!email) return null;
  return resolveRoleFromEmail(email) === "teacher" ? email : null;
}

export function pushInstituteToCloud(institute: Institute): void {
  const teacherEmail = getSignedInTeacherEmail();
  if (!teacherEmail) return;
  queueableFirestoreSet(
    "teacherInstitutes",
    institute.id,
    stripUndefined({
      ...institute,
      createdAt: institute.createdAt instanceof Date ? institute.createdAt.getTime() : Date.now(),
      teacherEmail,
    })
  );
}

export function deleteInstituteFromCloud(id: string): void {
  if (!getSignedInTeacherEmail()) return;
  queueableFirestoreDelete("teacherInstitutes", id);
}

export function pushClassToCloud(cls: Class): void {
  const teacherEmail = getSignedInTeacherEmail();
  if (!teacherEmail) return;
  queueableFirestoreSet(
    "teacherClasses",
    cls.id,
    stripUndefined({
      ...cls,
      createdAt: cls.createdAt instanceof Date ? cls.createdAt.getTime() : Date.now(),
      teacherEmail,
    })
  );
}

export function deleteClassFromCloud(id: string): void {
  if (!getSignedInTeacherEmail()) return;
  queueableFirestoreDelete("teacherClasses", id);
}

export function pushStudentToCloud(student: Student): void {
  const teacherEmail = getSignedInTeacherEmail();
  if (!teacherEmail) return;
  const { photo: _omitPhoto, ...rest } = student;
  queueableFirestoreSet(
    "teacherStudents",
    student.id,
    stripUndefined({
      ...rest,
      createdAt: student.createdAt instanceof Date ? student.createdAt.getTime() : Date.now(),
      teacherEmail,
    })
  );
}

export function deleteStudentFromCloud(id: string): void {
  if (!getSignedInTeacherEmail()) return;
  queueableFirestoreDelete("teacherStudents", id);
}

let lastSyncedEmail: string | null = null;
let inFlightSync: Promise<void> | null = null;

export function resetTeacherCloudSyncState(): void {
  lastSyncedEmail = null;
  inFlightSync = null;
}

interface SyncCallbacks {
  getLocalInstitutes: () => Promise<Institute[]>;
  putInstitute: (inst: Institute) => Promise<void>;
  getLocalClasses: () => Promise<Class[]>;
  putClass: (cls: Class) => Promise<void>;
  getLocalStudents: () => Promise<Student[]>;
  putStudent: (student: Student) => Promise<void>;
}

/**
 * Hydrates local IndexedDB with the signed-in teacher's Institutes, Classes,
 * and Enrolled Students from Firestore once per session, and pushes any
 * pre-existing local records that haven't been uploaded yet.
 */
export async function ensureTeacherCloudSynced(callbacks: SyncCallbacks): Promise<void> {
  const teacherEmail = getSignedInTeacherEmail();
  if (!teacherEmail) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if (lastSyncedEmail === teacherEmail) return;
  if (inFlightSync) {
    await inFlightSync;
    return;
  }

  inFlightSync = (async () => {
    try {
      const [instSnap, clsSnap, stuSnap, localInsts, localClasses, localStudents] =
        await Promise.all([
          getDocs(query(collection(firestore, "teacherInstitutes"), where("teacherEmail", "==", teacherEmail))),
          getDocs(query(collection(firestore, "teacherClasses"), where("teacherEmail", "==", teacherEmail))),
          getDocs(query(collection(firestore, "teacherStudents"), where("teacherEmail", "==", teacherEmail))),
          callbacks.getLocalInstitutes(),
          callbacks.getLocalClasses(),
          callbacks.getLocalStudents(),
        ]);

      const remoteInstIds = new Set<string>();
      for (const d of instSnap.docs) {
        const raw = d.data() as Omit<Institute, "createdAt"> & { createdAt?: number };
        remoteInstIds.add(raw.id);
        await callbacks.putInstitute({
          ...raw,
          createdAt: new Date(raw.createdAt ?? Date.now()),
        });
      }
      for (const local of localInsts) {
        if (!remoteInstIds.has(local.id)) {
          pushInstituteToCloud(local);
        }
      }

      const remoteClsIds = new Set<string>();
      for (const d of clsSnap.docs) {
        const raw = d.data() as Omit<Class, "createdAt"> & { createdAt?: number };
        remoteClsIds.add(raw.id);
        await callbacks.putClass({
          ...raw,
          createdAt: new Date(raw.createdAt ?? Date.now()),
        });
      }
      for (const local of localClasses) {
        if (!remoteClsIds.has(local.id)) {
          pushClassToCloud(local);
        }
      }

      const remoteStuIds = new Set<string>();
      for (const d of stuSnap.docs) {
        const raw = d.data() as Omit<Student, "createdAt"> & { createdAt?: number };
        remoteStuIds.add(raw.id);
        await callbacks.putStudent({
          ...raw,
          createdAt: new Date(raw.createdAt ?? Date.now()),
        });
      }
      for (const local of localStudents) {
        if (!remoteStuIds.has(local.id)) {
          pushStudentToCloud(local);
        }
      }

      lastSyncedEmail = teacherEmail;
    } catch {
      // Offline or Firestore error: keep serving from local IndexedDB
    } finally {
      inFlightSync = null;
    }
  })();

  await inFlightSync;
}
