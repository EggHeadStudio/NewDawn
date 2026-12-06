import { isSaveData } from '../../save';
import { openDatabase, readSaveRecord } from './database';
import { CLASSIC_SAVE_MESSAGE } from './load-controller';

type Notify = (message: string) => void;

export async function exportSave(toast: Notify) {
  try {
    const saved = await readSaveRecord('primary');
    if (!saved) { toast('No saved world found'); return; }
    if (!isSaveData(saved)) { toast('Save is invalid or from an unsupported version'); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(saved, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'new-dawn-save.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Save exported');
  } catch (error) {
    console.error('Could not export world', error);
    toast('Could not export world. Check browser storage.');
  }
}

export async function importSave(file: File, toast: Notify, clearDiveRecovery: () => void, classicFixture = false) {
  try {
    if (file.size > 5 * 1024 * 1024) { toast('Save file is too large'); return; }
    const saved: unknown = JSON.parse(await file.text());
    if (!isSaveData(saved)) { toast('Save is invalid or from an unsupported version'); return; }
    if (!classicFixture && !saved.terrainProfile) { toast(CLASSIC_SAVE_MESSAGE); return; }
    const existing = await readSaveRecord('primary');
    if (existing && !window.confirm('Replace the current saved world? A backup will be kept in this browser.')) return;
    const db = await openDatabase();
    try {
      const tx = db.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      if (existing) store.put(existing, 'pre-import-backup');
      store.put(saved, 'primary');
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Import transaction aborted'));
      });
    } finally {
      db.close();
    }
    clearDiveRecovery();
    toast('Save imported. Select Continue.');
  } catch (error) {
    console.error('Could not import world', error);
    toast('Could not import world. Check the file and browser storage.');
  }
}
