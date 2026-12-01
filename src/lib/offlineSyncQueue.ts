import { deleteDoc, doc, setDoc, updateDoc } from "firebase/firestore";
import { openDB } from "idb";
import { toast } from "sonner";
import { firestore } from "./firebase";

const SYNC_DB_NAME = "markme-offline-sync";
const SYNC_STORE = "outbox";

interface OutboxItem {
  id: string;
  op: "set" | "update" | "delete";
  collectionName: string;
  docId: string;
  data?: Record<string, unknown>;
  createdAt: number;
}

async function getSyncDB() {
  return openDB(SYNC_DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(SYNC_STORE)) {
        db.createObjectStore(SYNC_STORE, { keyPath: "id" });
      }
    },
  });
}

async function enqueueOutbox(item: OutboxItem): Promise<void> {
  try {
    const db = await getSyncDB();
    await db.put(SYNC_STORE, item);
  } catch {
    // Ignore IndexedDB quota/private-mode errors
  }
}

function isPermissionDenied(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "permission-denied"
  );
}

async function executeMutation(item: OutboxItem): Promise<void> {
  const ref = doc(firestore, item.collectionName, item.docId);
  if (item.op === "set") {
    await setDoc(ref, item.data ?? {});
  } else if (item.op === "update") {
    await updateDoc(ref, item.data ?? {});
  } else {
    await deleteDoc(ref);
  }
}

async function runOrQueue(item: OutboxItem): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await enqueueOutbox(item);
    return;
  }
  try {
    await executeMutation(item);
  } catch (err) {
    if (!isPermissionDenied(err)) {
      await enqueueOutbox(item);
    }
  }
}

export function queueableFirestoreSet(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): void {
  void runOrQueue({
    id: `${collectionName}:${docId}`,
    op: "set",
    collectionName,
    docId,
    data,
    createdAt: Date.now(),
  });
}

export function queueableFirestoreUpdate(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): void {
  void runOrQueue({
    id: `${collectionName}:${docId}:${Date.now()}`,
    op: "update",
    collectionName,
    docId,
    data,
    createdAt: Date.now(),
  });
}

export function queueableFirestoreDelete(collectionName: string, docId: string): void {
  void runOrQueue({
    id: `${collectionName}:${docId}`,
    op: "delete",
    collectionName,
    docId,
    createdAt: Date.now(),
  });
}

let flushing = false;

/**
 * Flushes all queued offline Firestore writes in chronological order.
 * Returns the number of synced mutations.
 */
export async function flushSyncQueue(notifyOnSync = false): Promise<number> {
  if (flushing) return 0;
  if (typeof navigator !== "undefined" && !navigator.onLine) return 0;

  flushing = true;
  let syncedCount = 0;
  try {
    const db = await getSyncDB();
    const items = (await db.getAll(SYNC_STORE)) as OutboxItem[];
    items.sort((a, b) => a.createdAt - b.createdAt);

    for (const item of items) {
      try {
        await executeMutation(item);
        await db.delete(SYNC_STORE, item.id);
        syncedCount++;
      } catch (err) {
        if (isPermissionDenied(err)) {
          await db.delete(SYNC_STORE, item.id);
        } else {
          // Stop on first network failure and retry when online
          break;
        }
      }
    }

    if (notifyOnSync && syncedCount > 0) {
      toast.success(`Back online — synced ${syncedCount} pending change${syncedCount === 1 ? "" : "s"}`);
    }
  } catch {
    // Ignore IndexedDB errors
  } finally {
    flushing = false;
  }
  return syncedCount;
}

let listenerStarted = false;

export function startOfflineSyncListener(): () => void {
  if (listenerStarted) return () => {};
  listenerStarted = true;

  const onOnline = () => {
    void flushSyncQueue(true);
  };
  window.addEventListener("online", onOnline);

  // Initial flush on startup + periodic retry while online
  void flushSyncQueue(false);
  const interval = setInterval(() => {
    if (typeof navigator === "undefined" || navigator.onLine) {
      void flushSyncQueue(false);
    }
  }, 30000);

  return () => {
    listenerStarted = false;
    window.removeEventListener("online", onOnline);
    clearInterval(interval);
  };
}
