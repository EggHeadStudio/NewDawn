import { describe, expect, it } from 'vitest';
import { defaultAppearance } from '../../../appearance';
import { emptyMinerals } from '../../../economy';
import { planetPositionToGeographic } from '../../../planet';
import { isSaveData, type SaveData } from '../../../save';
import { backupLegacySave } from './legacy-backups';

const equipmentKey = 'pre-equipment-backup';
const legacyKeys = [
  'pre-planet-backup',
  'pre-construction-backup',
  'pre-economy-backup',
  'pre-glass-backup',
  'pre-engineering-backup',
  'pre-planet-engine-backup',
  'pre-geographic-movement-backup',
  'pre-timber-backup',
] as const;
const allKeys = [equipmentKey, ...legacyKeys];

function savedWorld(version: SaveData['version'], axeRequiresCrafting: boolean): SaveData {
  const player = { x: 0, y: 1, z: 5 };
  const vehicle = { x: 8, z: 4 };
  const saved: SaveData = {
    version, seed: 1847, outfit: 'ember', appearance: defaultAppearance(),
    playerName: 'Survivor', npcAppearanceSeed: 53917, wildlife: [],
    player, npc: { x: -4, z: 2 }, vehicle,
    resources: { wood: 3, stone: 2, food: 3, water: 3 },
    buildings: [{ kind: 'storage', x: 4, z: 4, y: 1, rotation: 0 }],
    terrain: { '0,0': -0.35 }, calendar: { minute: 360, day: 1 },
  };
  if (version >= 7) saved.structures = [];
  if (version >= 8) {
    saved.minerals = emptyMinerals();
    saved.mining = {};
    saved.ingots = { iron: 4, copper: 2, ...(version >= 9 ? { glass: 0 } : {}) };
    saved.ironPickaxe = false;
  }
  if (version >= 12) {
    saved.planetPositions = {
      player: planetPositionToGeographic(player.x, player.z, player.y),
      vehicle: planetPositionToGeographic(vehicle.x, vehicle.z),
    };
  }
  if (version >= 13) saved.treeHarvest = {};
  if (axeRequiresCrafting) saved.axeRequiresCrafting = true;
  return saved;
}

type Failure = {
  index: number;
  event: 'error' | 'abort';
  error: DOMException | null;
  duringGet?: boolean;
  alsoAbort?: boolean;
};

type StorageOptions = {
  initial?: Iterable<readonly [string, unknown]>;
  manualCompletion?: boolean;
  failure?: Failure;
  openFailure?: { index: number; error: Error };
  transactionFailure?: { index: number; error: Error };
};

// Only the IndexedDB operations used by these transactions are modeled. Writes
// become visible on completion, while an error or abort discards the queued put.
function storage(options: StorageOptions = {}) {
  const records = new Map<string, unknown>(options.initial);
  const reads: string[] = [];
  const writes: string[] = [];
  const closed: number[] = [];
  const transactionCalls: Array<[string, IDBTransactionMode]> = [];
  const objectStores: string[] = [];
  const transactions: Array<{ complete(): void }> = [];
  let opened = 0;

  async function openDatabase(): Promise<IDBDatabase> {
    const index = opened++;
    if (options.openFailure?.index === index) throw options.openFailure.error;
    return {
      transaction(name: string, mode: IDBTransactionMode) {
        transactionCalls.push([name, mode]);
        if (options.transactionFailure?.index === index) throw options.transactionFailure.error;
        let pending: { key: string; value: SaveData } | undefined;
        let finished = false;
        const tx = {
          error: null as DOMException | null,
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onabort: null as (() => void) | null,
          complete() {
            if (finished) throw new Error('Transaction already finished');
            finished = true;
            if (pending) records.set(pending.key, pending.value);
            tx.oncomplete?.();
          },
          objectStore(storeName: string) {
            objectStores.push(storeName);
            return {
              get(key: string) {
                reads.push(key);
                const request = { result: undefined as unknown, onsuccess: null as (() => void) | null };
                queueMicrotask(() => {
                  const failure = options.failure?.index === index ? options.failure : undefined;
                  const fail = (fault: Failure) => {
                    finished = true;
                    tx.error = fault.error;
                    if (fault.event === 'error') {
                      tx.onerror?.();
                      if (fault.alsoAbort) tx.onabort?.();
                    } else {
                      tx.onabort?.();
                    }
                  };
                  if (failure?.duringGet) { fail(failure); return; }
                  request.result = records.get(key);
                  request.onsuccess?.();
                  if (failure) fail(failure);
                  else if (!options.manualCompletion) tx.complete();
                });
                return request;
              },
              put(value: SaveData, key: string) {
                writes.push(key);
                pending = { key, value: structuredClone(value) };
              },
            };
          },
        };
        transactions.push(tx);
        return tx;
      },
      close() { closed.push(index); },
    } as unknown as IDBDatabase;
  }

  return {
    openDatabase, records, reads, writes, closed, transactionCalls, objectStores, transactions,
    get opened() { return opened; },
  };
}

const versionCases: Array<{ version: SaveData['version']; expected: readonly string[] }> = [
  { version: 1, expected: legacyKeys },
  { version: 2, expected: legacyKeys },
  { version: 3, expected: legacyKeys },
  { version: 4, expected: legacyKeys },
  { version: 5, expected: legacyKeys },
  { version: 6, expected: legacyKeys.slice(1) },
  { version: 7, expected: legacyKeys.slice(2) },
  { version: 8, expected: legacyKeys.slice(3) },
  { version: 9, expected: legacyKeys.slice(4) },
  { version: 10, expected: legacyKeys.slice(5) },
  { version: 11, expected: legacyKeys.slice(6) },
  { version: 12, expected: legacyKeys.slice(7) },
  { version: 13, expected: [] },
];

const abortCases = [
  { key: equipmentKey, message: 'Equipment backup transaction aborted' },
  { key: 'pre-planet-backup', message: 'Legacy backup transaction aborted' },
  { key: 'pre-construction-backup', message: 'Construction backup transaction aborted' },
  { key: 'pre-economy-backup', message: 'Economy backup transaction aborted' },
  { key: 'pre-glass-backup', message: 'Glass backup transaction aborted' },
  { key: 'pre-engineering-backup', message: 'Engineering backup transaction aborted' },
  { key: 'pre-planet-engine-backup', message: 'Planet engine backup transaction aborted' },
  { key: 'pre-geographic-movement-backup', message: 'Geographic movement backup transaction aborted' },
  { key: 'pre-timber-backup', message: 'Timber backup transaction aborted' },
].map((item, index) => ({ ...item, index }));

async function flushMicrotasks() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

describe('legacy save backups', () => {
  it.each(versionCases)('uses the exact version $version backup boundaries and order', async ({ version, expected }) => {
    const saved = savedWorld(version, true);
    expect(isSaveData(saved)).toBe(true);
    const snapshot = structuredClone(saved);
    const db = storage();

    await backupLegacySave(saved, db.openDatabase);

    expect(db.reads).toEqual(expected);
    expect(db.writes).toEqual(expected);
    expect([...db.records.entries()]).toEqual(expected.map(key => [key, snapshot]));
    expect(db.opened).toBe(expected.length);
    expect(db.transactionCalls).toEqual(expected.map(() => ['saves', 'readwrite']));
    expect(db.objectStores).toEqual(expected.map(() => 'saves'));
    expect(db.closed).toEqual(expected.map((_, index) => index));
    expect(saved).toEqual(snapshot);
  });

  it.each([
    { version: 5 as const, expected: allKeys },
    { version: 8 as const, expected: [equipmentKey, ...legacyKeys.slice(3)] },
    { version: 12 as const, expected: [equipmentKey, 'pre-timber-backup'] },
    { version: 13 as const, expected: [equipmentKey] },
  ])('backs up a version $version save without the axe-crafting marker first', async ({ version, expected }) => {
    const saved = savedWorld(version, false);
    expect(isSaveData(saved)).toBe(true);
    const db = storage();

    await backupLegacySave(saved, db.openDatabase);

    expect(db.reads).toEqual(expected);
    expect(db.writes).toEqual(expected);
    expect([...db.records.entries()]).toEqual(expected.map(key => [key, saved]));
  });

  it('retains every existing truthy backup without writing over it', async () => {
    const existing = allKeys.map((key, index) => [key, { prior: index, untouched: true }] as const);
    const db = storage({ initial: existing });
    const saved = savedWorld(5, false);

    await backupLegacySave(saved, db.openDatabase);

    expect(db.reads).toEqual(allKeys);
    expect(db.writes).toEqual([]);
    for (const [key, value] of existing) expect(db.records.get(key)).toBe(value);
    expect(db.closed).toEqual(allKeys.map((_, index) => index));
  });

  it('retains existing backups while creating missing ones and leaving the primary untouched', async () => {
    const primary = savedWorld(5, false);
    const oldEquipment = { original: 'equipment' };
    const oldGlass = { original: 'glass' };
    const db = storage({ initial: [
      ['primary', primary], [equipmentKey, oldEquipment], ['pre-glass-backup', oldGlass],
    ] });

    await backupLegacySave(primary, db.openDatabase);

    expect(db.records.get('primary')).toBe(primary);
    expect(db.records.get(equipmentKey)).toBe(oldEquipment);
    expect(db.records.get('pre-glass-backup')).toBe(oldGlass);
    expect(db.reads).toEqual(allKeys);
    expect(db.writes).toEqual(allKeys.filter(key => key !== equipmentKey && key !== 'pre-glass-backup'));
    for (const key of db.writes) expect(db.records.get(key)).toEqual(primary);
  });

  it.each([
    { label: 'null', value: null },
    { label: 'false', value: false },
    { label: 'zero', value: 0 },
    { label: 'empty string', value: '' },
  ])('preserves the original truthiness check for a $label backup value', async ({ value }) => {
    const saved = savedWorld(13, false);
    const db = storage({ initial: [[equipmentKey, value]] });

    await backupLegacySave(saved, db.openDatabase);

    expect(db.writes).toEqual([equipmentKey]);
    expect(db.records.get(equipmentKey)).toEqual(saved);
  });

  it('waits for each transaction to complete before opening the next or resolving', async () => {
    const saved = savedWorld(5, false);
    const db = storage({ manualCompletion: true });
    let resolved = false;
    const operation = backupLegacySave(saved, db.openDatabase).then(() => { resolved = true; });
    await flushMicrotasks();

    for (let index = 0; index < allKeys.length; index++) {
      expect(db.reads).toEqual(allKeys.slice(0, index + 1));
      expect(db.opened).toBe(index + 1);
      expect([...db.records.keys()]).toEqual(allKeys.slice(0, index));
      expect(db.closed).toEqual(allKeys.slice(0, index).map((_, previous) => previous));
      expect(resolved).toBe(false);
      db.transactions[index].complete();
      await flushMicrotasks();
    }

    await operation;
    expect(resolved).toBe(true);
    expect([...db.records.keys()]).toEqual(allKeys);
    expect(db.closed).toEqual(allKeys.map((_, index) => index));
  });

  it.each(abortCases)('propagates a storage error for $key and stops subsequent backups', async ({ index }) => {
    const error = new DOMException('Storage denied', 'QuotaExceededError');
    const db = storage({ failure: { index, event: 'error', error } });

    await expect(backupLegacySave(savedWorld(5, false), db.openDatabase)).rejects.toBe(error);

    expect(db.reads).toEqual(allKeys.slice(0, index + 1));
    expect([...db.records.keys()]).toEqual(allKeys.slice(0, index));
    expect(db.closed).toEqual(index === 0 ? [0] : allKeys.slice(0, index).map((_, previous) => previous));
  });

  it.each(abortCases)('reports the original abort fallback for $key', async ({ index, message }) => {
    const db = storage({ failure: { index, event: 'abort', error: null } });

    await expect(backupLegacySave(savedWorld(5, false), db.openDatabase)).rejects.toThrow(message);

    expect(db.reads).toEqual(allKeys.slice(0, index + 1));
    expect([...db.records.keys()]).toEqual(allKeys.slice(0, index));
    expect(db.closed).toEqual(index === 0 ? [0] : allKeys.slice(0, index).map((_, previous) => previous));
  });

  it.each([0, 4])('propagates the transaction error on abort at index %i', async index => {
    const error = new DOMException('Transaction aborted', 'AbortError');
    const db = storage({ failure: { index, event: 'abort', error } });

    await expect(backupLegacySave(savedWorld(5, false), db.openDatabase)).rejects.toBe(error);
    expect([...db.records.keys()]).toEqual(allKeys.slice(0, index));
  });

  it('propagates a null error before a subsequent abort rather than replacing it', async () => {
    const db = storage({ failure: { index: 0, event: 'error', error: null, alsoAbort: true } });

    await expect(backupLegacySave(savedWorld(5, false), db.openDatabase)).rejects.toBeNull();
    expect(db.reads).toEqual([equipmentKey]);
    expect(db.records.size).toBe(0);
    expect(db.closed).toEqual([0]);
  });

  it('propagates a failed read without issuing its put or opening a later transaction', async () => {
    const error = new DOMException('Read denied', 'UnknownError');
    const db = storage({ failure: { index: 4, event: 'error', error, duringGet: true } });

    await expect(backupLegacySave(savedWorld(5, false), db.openDatabase)).rejects.toBe(error);
    expect(db.reads).toEqual(allKeys.slice(0, 5));
    expect(db.writes).toEqual(allKeys.slice(0, 4));
    expect([...db.records.keys()]).toEqual(allKeys.slice(0, 4));
  });

  it.each([0, 4])('propagates an open failure at index %i without starting later backups', async index => {
    const error = new Error('Could not open database');
    const db = storage({ openFailure: { index, error } });

    await expect(backupLegacySave(savedWorld(5, false), db.openDatabase)).rejects.toBe(error);
    expect(db.opened).toBe(index + 1);
    expect(db.reads).toEqual(allKeys.slice(0, index));
    expect([...db.records.keys()]).toEqual(allKeys.slice(0, index));
    expect(db.closed).toEqual(allKeys.slice(0, index).map((_, previous) => previous));
  });

  it.each([0, 4])('preserves cleanup on a synchronous transaction failure at index %i', async index => {
    const error = new Error('Could not start transaction');
    const db = storage({ transactionFailure: { index, error } });

    await expect(backupLegacySave(savedWorld(5, false), db.openDatabase)).rejects.toBe(error);
    expect(db.reads).toEqual(allKeys.slice(0, index));
    expect([...db.records.keys()]).toEqual(allKeys.slice(0, index));
    expect(db.closed).toEqual(index === 0 ? [0] : allKeys.slice(0, index).map((_, previous) => previous));
  });
});
