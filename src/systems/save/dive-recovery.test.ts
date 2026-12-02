import { afterEach, describe, expect, it, vi } from 'vitest';
import { diveSaveFingerprint } from '../../diving';
import type { SaveData } from '../../save';
import { createDiveSessionRecovery } from './dive-recovery';

function savedWorld(): SaveData {
  return {
    version: 1, seed: 1847, outfit: 'ember',
    player: { x: 0, y: 1, z: 0 }, npc: { x: 2, z: 2 }, vehicle: { x: 4, z: 4 },
    resources: { wood: 0, stone: 0, food: 3, water: 3 },
    buildings: [], terrain: {}, calendar: { day: 1, minute: 360 },
    diving: { diving: true, air: 28 }, health: 90,
  };
}

afterEach(() => vi.restoreAllMocks());

describe('dive session recovery', () => {
  it('captures live dive vitals and restores them only to the matching save', () => {
    const saved = savedWorld();
    const values = new Map<string, string>();
    const storage = {
      getItem: vi.fn((key: string) => values.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => { values.set(key, value); }),
      removeItem: vi.fn((key: string) => { values.delete(key); }),
    };
    const state = { gameStarted: true, divingState: { diving: true, air: 14 }, health: 70 };
    const recovery = createDiveSessionRecovery({
      get gameStarted() { return state.gameStarted; },
      get divingState() { return state.divingState; },
      get health() { return state.health; },
      storage: () => storage,
      fingerprints: () => [diveSaveFingerprint(saved)],
      toast: vi.fn(),
    });

    recovery.capture();
    expect(JSON.parse(values.get('new-dawn-dive-recovery')!)).toEqual({
      fingerprints: [diveSaveFingerprint(saved)], air: 14, health: 70,
    });
    recovery.restore(saved);
    expect(saved.diving?.air).toBe(14);
    expect(saved.health).toBe(70);
    expect(values.size).toBe(0);

    recovery.capture();
    const otherSave = savedWorld();
    otherSave.calendar.minute++;
    recovery.restore(otherSave);
    expect(otherSave.diving?.air).toBe(28);
    expect(otherSave.health).toBe(90);
    expect(values.size).toBe(0);

    state.gameStarted = false;
    recovery.capture();
    state.gameStarted = true;
    state.divingState.diving = false;
    recovery.capture();
    expect(storage.setItem).toHaveBeenCalledTimes(2);
  });

  it('reports storage failures without interrupting play or hiding restore failures', () => {
    const error = new Error('storage blocked');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const toast = vi.fn();
    const recovery = createDiveSessionRecovery({
      gameStarted: true, divingState: { diving: true, air: 10 }, health: 75,
      storage: () => { throw error; },
      fingerprints: () => [],
      toast,
    });

    recovery.clear();
    recovery.capture();
    recovery.restore(savedWorld());
    expect(log).toHaveBeenNthCalledWith(1, 'Could not clear diving recovery state', error);
    expect(log).toHaveBeenNthCalledWith(2, 'Could not preserve diving state on page exit', error);
    expect(log).toHaveBeenNthCalledWith(3, 'Could not restore diving state after page exit', error);
    expect(toast.mock.calls.map(([message]) => message)).toEqual([
      'Could not clear diving recovery state',
      'Could not restore diving state after page exit',
    ]);
  });
});
