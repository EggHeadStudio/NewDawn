import { describe, expect, it, vi } from 'vitest';
import { defaultAppearance } from '../../appearance';
import { emptyMinerals } from '../../economy';
import { planetPositionToGeographic } from '../../planet';
import type { SaveData } from '../../save';
import { createLoadController } from './load-controller';

function savedWorld(): SaveData {
  return {
    version: 1, seed: 1847, outfit: 'ember',
    player: { x: 0, y: 1, z: 0 }, npc: { x: 2, z: 2 }, vehicle: { x: 4, z: 4 },
    resources: { wood: 0, stone: 0, food: 3, water: 3 },
    buildings: [], terrain: {}, calendar: { day: 1, minute: 360 },
  };
}

function fixture(classicFixture = true) {
  const state: { barrier: Promise<void> | null } = { barrier: null };
  const whenIdle = vi.fn(async () => {});
  const read = vi.fn(async (): Promise<unknown> => savedWorld());
  const markLoaded = vi.fn();
  const restoreDive = vi.fn();
  const backupLegacy = vi.fn(async (_save: SaveData) => {});
  const restoreWorld = vi.fn();
  const toast = vi.fn();
  const logError = vi.fn();
  const controller = createLoadController({
    get residenceSaveBarrier() { return state.barrier; },
    whenIdle, read, markLoaded, restoreDive, backupLegacy, restoreWorld, toast, logError,
  }, classicFixture);
  return { state, whenIdle, read, markLoaded, restoreDive, backupLegacy, restoreWorld, toast, logError, controller };
}

describe('load controller', () => {
  it('does not apply a classic save to the Earth release', async () => {
    const f = fixture(false);
    expect(await f.controller.loadGame()).toBe(false);
    expect(f.toast).toHaveBeenCalledWith('Classic saves are not supported. Start a new Earth world.');
    expect(f.markLoaded).not.toHaveBeenCalled();
    expect(f.restoreWorld).not.toHaveBeenCalled();
  });

  it('waits for writes, restores dive recovery, and backs up an old save before applying it', async () => {
    const f = fixture();
    const calls: string[] = [];
    let release = () => {};
    f.state.barrier = new Promise<void>(resolve => { release = resolve; });
    f.whenIdle.mockImplementation(async () => { calls.push('idle'); });
    f.read.mockImplementation(async () => { calls.push('read'); return savedWorld(); });
    f.markLoaded.mockImplementation(() => { calls.push('mark'); });
    f.restoreDive.mockImplementation(save => { calls.push('dive'); save.health = 75; });
    f.backupLegacy.mockImplementation(async save => { calls.push('backup'); expect(save.health).toBe(75); });
    f.restoreWorld.mockImplementation(save => { calls.push('restore'); expect(save.health).toBe(75); });

    const pending = f.controller.loadGame();
    expect(f.whenIdle).not.toHaveBeenCalled();
    release();
    expect(await pending).toBe(true);
    expect(calls).toEqual(['idle', 'read', 'mark', 'dive', 'backup', 'restore']);
  });

  it('loads current saves without a legacy backup', async () => {
    const f = fixture();
    const save: SaveData = {
      ...savedWorld(), version: 13, appearance: defaultAppearance(), playerName: 'Survivor', npcAppearanceSeed: 55764,
      wildlife: [], structures: [], minerals: emptyMinerals(), ingots: { iron: 0, copper: 0, glass: 0 },
      ironPickaxe: false, mining: {}, treeHarvest: {}, axeRequiresCrafting: true,
      planetPositions: {
        player: planetPositionToGeographic(0, 0, 1),
        vehicle: planetPositionToGeographic(4, 4),
      },
    };
    f.read.mockResolvedValueOnce(save);
    expect(await f.controller.loadGame()).toBe(true);
    expect(f.backupLegacy).not.toHaveBeenCalled();
    expect(f.restoreWorld).toHaveBeenCalledExactlyOnceWith(save);
  });

  it('reports absent, invalid, or failed saves without applying them', async () => {
    const f = fixture();
    f.read.mockResolvedValueOnce(undefined).mockResolvedValueOnce({ version: 999 });
    expect(await f.controller.loadGame()).toBe(false);
    expect(await f.controller.loadGame()).toBe(false);
    expect(f.toast.mock.calls.map(([message]) => message)).toEqual([
      'No saved world found', 'Save is invalid or from an unsupported version',
    ]);
    expect(f.restoreWorld).not.toHaveBeenCalled();
    const error = new Error('backup failed');
    f.backupLegacy.mockRejectedValueOnce(error);
    expect(await f.controller.loadGame()).toBe(false);
    expect(f.logError).toHaveBeenCalledWith(error);
    expect(f.toast).toHaveBeenLastCalledWith('Could not load local save');
    expect(f.restoreWorld).not.toHaveBeenCalled();
  });
});
