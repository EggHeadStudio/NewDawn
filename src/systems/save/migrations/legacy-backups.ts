import type { SaveData } from '../../../save';

export async function backupLegacySave(saved: SaveData, openDatabase: () => Promise<IDBDatabase>) {
  if (!saved.axeRequiresCrafting) {
    const backupDb = await openDatabase();
    try {
      const backupTx = backupDb.transaction('saves', 'readwrite');
      const store = backupTx.objectStore('saves');
      const existing = store.get('pre-equipment-backup');
      existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-equipment-backup'); };
      await new Promise<void>((resolve, reject) => {
        backupTx.oncomplete = () => resolve();
        backupTx.onerror = () => reject(backupTx.error);
        backupTx.onabort = () => reject(backupTx.error ?? new Error('Equipment backup transaction aborted'));
      });
    } finally {
      backupDb.close();
    }
  }
  if (saved.version < 6) {
    const backupDb = await openDatabase();
    const backupTx = backupDb.transaction('saves', 'readwrite');
    const store = backupTx.objectStore('saves');
    const existing = store.get('pre-planet-backup');
    existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-planet-backup'); };
    await new Promise<void>((resolve, reject) => {
      backupTx.oncomplete = () => resolve();
      backupTx.onerror = () => reject(backupTx.error);
      backupTx.onabort = () => reject(backupTx.error ?? new Error('Legacy backup transaction aborted'));
    });
    backupDb.close();
  }
  if (saved.version < 7) {
    const backupDb = await openDatabase();
    const backupTx = backupDb.transaction('saves', 'readwrite');
    const store = backupTx.objectStore('saves');
    const existing = store.get('pre-construction-backup');
    existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-construction-backup'); };
    await new Promise<void>((resolve, reject) => {
      backupTx.oncomplete = () => resolve();
      backupTx.onerror = () => reject(backupTx.error);
      backupTx.onabort = () => reject(backupTx.error ?? new Error('Construction backup transaction aborted'));
    });
    backupDb.close();
  }
  if (saved.version < 8) {
    const backupDb = await openDatabase();
    const backupTx = backupDb.transaction('saves', 'readwrite');
    const store = backupTx.objectStore('saves');
    const existing = store.get('pre-economy-backup');
    existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-economy-backup'); };
    await new Promise<void>((resolve, reject) => {
      backupTx.oncomplete = () => resolve();
      backupTx.onerror = () => reject(backupTx.error);
      backupTx.onabort = () => reject(backupTx.error ?? new Error('Economy backup transaction aborted'));
    });
    backupDb.close();
  }
  if (saved.version < 9) {
    const backupDb = await openDatabase();
    const backupTx = backupDb.transaction('saves', 'readwrite');
    const store = backupTx.objectStore('saves');
    const existing = store.get('pre-glass-backup');
    existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-glass-backup'); };
    await new Promise<void>((resolve, reject) => {
      backupTx.oncomplete = () => resolve();
      backupTx.onerror = () => reject(backupTx.error);
      backupTx.onabort = () => reject(backupTx.error ?? new Error('Glass backup transaction aborted'));
    });
    backupDb.close();
  }
  if (saved.version < 10) {
    const backupDb = await openDatabase();
    const backupTx = backupDb.transaction('saves', 'readwrite');
    const store = backupTx.objectStore('saves');
    const existing = store.get('pre-engineering-backup');
    existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-engineering-backup'); };
    await new Promise<void>((resolve, reject) => {
      backupTx.oncomplete = () => resolve();
      backupTx.onerror = () => reject(backupTx.error);
      backupTx.onabort = () => reject(backupTx.error ?? new Error('Engineering backup transaction aborted'));
    });
    backupDb.close();
  }
  if (saved.version < 11) {
    const backupDb = await openDatabase();
    const backupTx = backupDb.transaction('saves', 'readwrite');
    const store = backupTx.objectStore('saves');
    const existing = store.get('pre-planet-engine-backup');
    existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-planet-engine-backup'); };
    await new Promise<void>((resolve, reject) => {
      backupTx.oncomplete = () => resolve();
      backupTx.onerror = () => reject(backupTx.error);
      backupTx.onabort = () => reject(backupTx.error ?? new Error('Planet engine backup transaction aborted'));
    });
    backupDb.close();
  }
  if (saved.version < 12) {
    const backupDb = await openDatabase();
    const backupTx = backupDb.transaction('saves', 'readwrite');
    const store = backupTx.objectStore('saves');
    const existing = store.get('pre-geographic-movement-backup');
    existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-geographic-movement-backup'); };
    await new Promise<void>((resolve, reject) => {
      backupTx.oncomplete = () => resolve();
      backupTx.onerror = () => reject(backupTx.error);
      backupTx.onabort = () => reject(backupTx.error ?? new Error('Geographic movement backup transaction aborted'));
    });
    backupDb.close();
  }
  if (saved.version < 13) {
    const backupDb = await openDatabase();
    const backupTx = backupDb.transaction('saves', 'readwrite');
    const store = backupTx.objectStore('saves');
    const existing = store.get('pre-timber-backup');
    existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-timber-backup'); };
    await new Promise<void>((resolve, reject) => {
      backupTx.oncomplete = () => resolve();
      backupTx.onerror = () => reject(backupTx.error);
      backupTx.onabort = () => reject(backupTx.error ?? new Error('Timber backup transaction aborted'));
    });
    backupDb.close();
  }
}
