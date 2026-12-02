import { diveSaveFingerprint } from '../../diving';
import type { SaveData } from '../../save';

export async function writePrimarySave(snapshot: SaveData, openDatabase: () => Promise<IDBDatabase>) {
  const db = await openDatabase();
  try {
    const tx = db.transaction('saves', 'readwrite');
    tx.objectStore('saves').put(snapshot, 'primary');
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Save transaction aborted'));
    });
  } finally {
    db.close();
  }
}

export function createSaveWriteQueue(write: (snapshot: SaveData) => Promise<void>) {
  let queue: Promise<void> = Promise.resolve();
  let lastSavedDiveFingerprint: string | null = null;
  const pendingDiveFingerprints = new Set<string>();

  return {
    async write(snapshot: SaveData) {
      const fingerprint = diveSaveFingerprint(snapshot);
      pendingDiveFingerprints.add(fingerprint);
      const pending = queue.then(() => write(snapshot));
      queue = pending.then(() => undefined, () => undefined);
      try {
        await pending;
        lastSavedDiveFingerprint = fingerprint;
      } finally {
        pendingDiveFingerprints.delete(fingerprint);
      }
    },
    whenIdle() {
      return queue;
    },
    markLoaded(snapshot: SaveData) {
      lastSavedDiveFingerprint = diveSaveFingerprint(snapshot);
    },
    diveRecoveryFingerprints() {
      const fingerprints = [...pendingDiveFingerprints];
      if (lastSavedDiveFingerprint) fingerprints.push(lastSavedDiveFingerprint);
      return fingerprints;
    },
  };
}
