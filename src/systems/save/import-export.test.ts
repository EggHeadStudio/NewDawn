import { afterEach, describe, expect, it, vi } from 'vitest';
import { importSave } from './import-export';

function legacySave(wood: number) {
  return {
    version: 1, seed: 1847, outfit: 'ember',
    player: { x: 0, z: 5 }, npc: { x: -4, z: 2 }, vehicle: { x: 8, z: 4 },
    resources: { wood, stone: 2, food: 3, water: 3 },
    buildings: [], terrain: { '0,0': -0.35 }, calendar: { minute: 360, day: 1 },
  };
}

function saveFile(value: unknown) {
  return new File([JSON.stringify(value)], 'world.json', { type: 'application/json' });
}

function fakeStorage(existing: unknown, abortError?: Error) {
  const writes: [unknown, string][] = [];
  const events: string[] = [];
  const read = {
    result: existing, error: null,
    onsuccess: null as (() => void) | null, onerror: null as (() => void) | null,
  };
  const store = {
    get: vi.fn(() => {
      queueMicrotask(() => read.onsuccess?.());
      return read;
    }),
    put: vi.fn((value: unknown, key: string) => {
      writes.push([value, key]);
      if (key === 'primary') queueMicrotask(() => {
        events.push(abortError ? 'aborted' : 'committed');
        if (abortError) write.onabort?.();
        else write.oncomplete?.();
      });
    }),
  };
  const write = {
    objectStore: vi.fn(() => store), error: abortError ?? null,
    oncomplete: null as (() => void) | null, onabort: null as (() => void) | null,
    onerror: null as (() => void) | null,
  };
  const db = {
    transaction: vi.fn((_name: string, mode: string) =>
      mode === 'readonly' ? { objectStore: () => store } : write),
    close: vi.fn(),
  };
  const indexedDB = {
    open: vi.fn(() => {
      const request = {
        result: db, error: null, onsuccess: null as (() => void) | null,
        onerror: null as (() => void) | null, onupgradeneeded: null as (() => void) | null,
      };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    }),
  };
  vi.stubGlobal('indexedDB', indexedDB);
  return { indexedDB, db, writes, events };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('save import', () => {
  it('rejects classic saves before opening the public Earth save slot', async () => {
    const storage = fakeStorage(undefined);
    const toast = vi.fn();
    const clear = vi.fn();
    await importSave(saveFile(legacySave(3)), toast, clear);
    expect(toast).toHaveBeenCalledWith('Classic saves are not supported. Start a new Earth world.');
    expect(storage.indexedDB.open).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it('rejects invalid data before accessing stored worlds', async () => {
    const storage = fakeStorage(legacySave(3));
    const toast = vi.fn();
    const clear = vi.fn();

    await importSave(saveFile({}), toast, clear);

    expect(toast).toHaveBeenCalledWith('Save is invalid or from an unsupported version');
    expect(storage.indexedDB.open).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it('leaves the existing world untouched when replacement is declined', async () => {
    const storage = fakeStorage(legacySave(3));
    const confirm = vi.fn(() => false);
    vi.stubGlobal('window', { confirm });
    const clear = vi.fn();

    await importSave(saveFile(legacySave(23)), vi.fn(), clear, true);

    expect(confirm).toHaveBeenCalledOnce();
    expect(storage.writes).toEqual([]);
    expect(storage.db.close).toHaveBeenCalledOnce();
    expect(clear).not.toHaveBeenCalled();
  });

  it('backs up and replaces a legacy world in one transaction before clearing recovery', async () => {
    const original = legacySave(3);
    const replacement = legacySave(23);
    const storage = fakeStorage(original);
    vi.stubGlobal('window', { confirm: () => true });
    const toast = vi.fn();
    const clear = vi.fn(() => storage.events.push('cleared'));

    await importSave(saveFile(replacement), toast, clear, true);

    expect(storage.db.transaction).toHaveBeenCalledWith('saves', 'readwrite');
    expect(storage.writes).toEqual([[original, 'pre-import-backup'], [replacement, 'primary']]);
    expect(storage.events).toEqual(['committed', 'cleared']);
    expect(storage.db.close).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledWith('Save imported. Select Continue.');
  });

  it('imports into an empty slot without prompting or creating a backup', async () => {
    const replacement = legacySave(23);
    const storage = fakeStorage(undefined);
    const confirm = vi.fn();
    vi.stubGlobal('window', { confirm });
    const clear = vi.fn();

    await importSave(saveFile(replacement), vi.fn(), clear, true);

    expect(confirm).not.toHaveBeenCalled();
    expect(storage.writes).toEqual([[replacement, 'primary']]);
    expect(clear).toHaveBeenCalledOnce();
  });

  it('reports an aborted import and retains recovery state', async () => {
    const error = new Error('transaction aborted');
    const storage = fakeStorage(legacySave(3), error);
    vi.stubGlobal('window', { confirm: () => true });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const toast = vi.fn();
    const clear = vi.fn();

    await importSave(saveFile(legacySave(23)), toast, clear, true);

    expect(storage.events).toEqual(['aborted']);
    expect(storage.db.close).toHaveBeenCalledTimes(2);
    expect(clear).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledWith('Could not import world', error);
    expect(toast).toHaveBeenCalledWith('Could not import world. Check the file and browser storage.');
  });
});
