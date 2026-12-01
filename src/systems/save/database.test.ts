import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase, readSaveRecord } from './database';

function fakeDatabase(options: { value?: unknown; readError?: Error; openError?: Error; transactionError?: Error; upgrade?: boolean } = {}) {
  const read = {
    result: options.value, error: options.readError,
    onsuccess: null as (() => void) | null, onerror: null as (() => void) | null,
  };
  const get = vi.fn(() => {
    queueMicrotask(() => options.readError ? read.onerror?.() : read.onsuccess?.());
    return read;
  });
  const objectStore = vi.fn(() => ({ get }));
  const database = {
    createObjectStore: vi.fn(),
    transaction: vi.fn(() => {
      if (options.transactionError) throw options.transactionError;
      return { objectStore };
    }),
    close: vi.fn(),
  };
  const open = {
    result: database, error: options.openError,
    onupgradeneeded: null as (() => void) | null,
    onsuccess: null as (() => void) | null, onerror: null as (() => void) | null,
  };
  const indexedDB = {
    open: vi.fn(() => {
      queueMicrotask(() => {
        if (options.openError) { open.onerror?.(); return; }
        if (options.upgrade) open.onupgradeneeded?.();
        open.onsuccess?.();
      });
      return open;
    }),
  };
  vi.stubGlobal('indexedDB', indexedDB);
  return { indexedDB, database, objectStore, get };
}

afterEach(() => vi.unstubAllGlobals());

describe('save database', () => {
  it('creates the save store on upgrade and reads a record without changing it', async () => {
    const saved = { version: 1, resources: { wood: 4 } };
    const db = fakeDatabase({ value: saved, upgrade: true });

    await expect(readSaveRecord('primary')).resolves.toBe(saved);
    expect(db.indexedDB.open).toHaveBeenCalledWith('new-dawn', 1);
    expect(db.database.createObjectStore).toHaveBeenCalledWith('saves');
    expect(db.database.transaction).toHaveBeenCalledWith('saves', 'readonly');
    expect(db.objectStore).toHaveBeenCalledWith('saves');
    expect(db.get).toHaveBeenCalledWith('primary');
    expect(db.database.close).toHaveBeenCalledOnce();
    expect(saved).toEqual({ version: 1, resources: { wood: 4 } });
  });

  it('closes the database and propagates a read error', async () => {
    const error = new Error('read failed');
    const db = fakeDatabase({ readError: error });

    await expect(readSaveRecord('primary')).rejects.toBe(error);
    expect(db.database.close).toHaveBeenCalledOnce();
  });

  it('closes the database if opening a read transaction fails', async () => {
    const error = new Error('transaction failed');
    const db = fakeDatabase({ transactionError: error });

    await expect(readSaveRecord('primary')).rejects.toBe(error);
    expect(db.database.close).toHaveBeenCalledOnce();
  });

  it('propagates an open failure instead of returning a database', async () => {
    const error = new Error('open failed');
    const db = fakeDatabase({ openError: error });

    await expect(openDatabase()).rejects.toBe(error);
    expect(db.database.close).not.toHaveBeenCalled();
  });
});
