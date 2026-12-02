import { describe, expect, it, vi } from 'vitest';
import { diveSaveFingerprint } from '../../diving';
import type { SaveData } from '../../save';
import { createSaveWriteQueue } from './write-queue';

function savedWorld(minute: number): SaveData {
  return {
    version: 1, seed: 1847, outfit: 'ember',
    player: { x: 0, y: 1, z: 0 }, npc: { x: 2, z: 2 }, vehicle: { x: 4, z: 4 },
    resources: { wood: 0, stone: 0, food: 3, water: 3 },
    buildings: [], terrain: {}, calendar: { day: 1, minute },
    diving: { diving: true, air: 20 }, health: 80,
  };
}

describe('serialized primary saves', () => {
  it('retains pending dive recovery fingerprints and writes snapshots in order', async () => {
    const previous = savedWorld(0);
    const first = savedWorld(1);
    const second = savedWorld(2);
    let release = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    const writes: number[] = [];
    const write = vi.fn(async (snapshot: SaveData) => {
      writes.push(snapshot.calendar.minute);
      if (snapshot === first) await gate;
    });
    const queue = createSaveWriteQueue(write);
    queue.markLoaded(previous);
    const firstSave = queue.write(first);
    const secondSave = queue.write(second);
    let idle = false;
    const waiting = queue.whenIdle().then(() => { idle = true; });

    await Promise.resolve();
    expect(writes).toEqual([1]);
    expect(idle).toBe(false);
    expect(queue.diveRecoveryFingerprints()).toEqual([
      diveSaveFingerprint(first), diveSaveFingerprint(second), diveSaveFingerprint(previous),
    ]);

    release();
    await Promise.all([firstSave, secondSave, waiting]);
    expect(writes).toEqual([1, 2]);
    expect(queue.diveRecoveryFingerprints()).toEqual([diveSaveFingerprint(second)]);
    expect(idle).toBe(true);
  });

  it('propagates a failed write and continues with the next queued snapshot', async () => {
    const previous = savedWorld(0);
    const failed = savedWorld(1);
    const next = savedWorld(2);
    const error = new Error('storage failed');
    const write = vi.fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(undefined);
    const queue = createSaveWriteQueue(write);
    queue.markLoaded(previous);
    const outcomes = await Promise.allSettled([queue.write(failed), queue.write(next)]);

    expect(outcomes).toEqual([{ status: 'rejected', reason: error }, { status: 'fulfilled', value: undefined }]);
    expect(write.mock.calls.map(([snapshot]) => snapshot)).toEqual([failed, next]);
    expect(queue.diveRecoveryFingerprints()).toEqual([diveSaveFingerprint(next)]);
    await expect(queue.whenIdle()).resolves.toBeUndefined();
  });
});
