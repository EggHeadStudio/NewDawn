import { describe, expect, it, vi } from 'vitest';
import { createPlayerMotionState } from '../../game/player-motion';
import type { SaveData } from '../../save';
import { createSaveController } from './controller';

function savedWorld(): SaveData {
  return {
    version: 1, seed: 1847, outfit: 'ember',
    player: { x: 0, y: 1, z: 0 }, npc: { x: 2, z: 2 }, vehicle: { x: 4, z: 4 },
    resources: { wood: 0, stone: 0, food: 3, water: 3 },
    buildings: [], terrain: {}, calendar: { day: 1, minute: 360 },
  };
}

function fixture() {
  const session = { gameStarted: true };
  const playerMotion = createPlayerMotionState();
  const state: { barrier: Promise<void> | null } = { barrier: null };
  const snapshot = savedWorld();
  const captureSnapshot = vi.fn(() => snapshot);
  const onSave = vi.fn();
  const write = vi.fn(async (_snapshot: SaveData) => {});
  const toast = vi.fn();
  const logError = vi.fn();
  const controller = createSaveController({
    session, playerMotion, get residenceSaveBarrier() { return state.barrier; },
    captureSnapshot, onSave, write, toast, logError,
  });
  return { session, playerMotion, state, snapshot, captureSnapshot, onSave, write, toast, logError, controller };
}

describe('save controller', () => {
  it('runs system hooks and amendments before writing the validated snapshot', async () => {
    const f = fixture();
    const calls: string[] = [];
    f.onSave.mockImplementation(snapshot => { calls.push('system'); snapshot.resources.wood = 1; });
    f.write.mockImplementation(async snapshot => { calls.push('write'); expect(snapshot.resources.wood).toBe(2); });
    f.playerMotion.climbing = { ladderId: 'ladder', anchor: { x: 0, y: 0, z: 0 }, laneAlong: 0, bottom: 0 };

    expect(await f.controller.saveGame(true, snapshot => {
      calls.push('amend');
      expect(snapshot.resources.wood).toBe(1);
      snapshot.resources.wood = 2;
    })).toBe(true);
    expect(calls).toEqual(['system', 'amend', 'write']);
    expect(f.write).toHaveBeenCalledExactlyOnceWith(f.snapshot);
    expect(f.toast).toHaveBeenCalledWith('World saved · reload returns to the ladder landing');
  });

  it('waits for ordinary saves and rechecks the session, while amended saves bypass the barrier', async () => {
    const f = fixture();
    let release = () => {};
    f.state.barrier = new Promise<void>(resolve => { release = resolve; });
    const pending = f.controller.saveGame(false);
    expect(f.captureSnapshot).not.toHaveBeenCalled();
    expect(await f.controller.saveGame(false, () => {})).toBe(true);
    f.session.gameStarted = false;
    release();
    expect(await pending).toBe(false);
    expect(f.captureSnapshot).toHaveBeenCalledOnce();
    expect(await f.controller.saveGame(false)).toBe(false);
  });

  it('retains the previous save and reports validation or write failures', async () => {
    const f = fixture();
    expect(await f.controller.saveGame(false, snapshot => { snapshot.resources.wood = -1; })).toBe(false);
    expect(f.write).not.toHaveBeenCalled();
    expect(f.logError).toHaveBeenCalledWith(expect.objectContaining({ message: 'Invalid world state; the previous save was retained' }));
    expect(f.toast).toHaveBeenCalledWith('Could not save world. Check browser storage and console.');

    f.snapshot.resources.wood = 0;
    const error = new Error('storage failed');
    f.write.mockRejectedValueOnce(error);
    expect(await f.controller.saveGame(true)).toBe(false);
    expect(f.logError).toHaveBeenLastCalledWith(error);
    expect(f.toast).toHaveBeenCalledTimes(2);
  });
});
