import { describe, expect, it, vi } from 'vitest';
import type { OnboardingState } from '../../../onboarding';
import { createStartNewWorld } from './main-menu-controller';

function fixture(spawn: { x: number; z: number } | null) {
  const calls: string[] = [];
  const deps = {
    seed: 1, characterName: '', npcAppearanceSeed: 0,
    onboarding: { mode: 'guide', gathered: true, openedPack: true } as OnboardingState,
    seededFounders: false,
    safeSpawn: vi.fn(() => spawn),
    clearDiveRecovery: () => calls.push('clear'),
    enterImmersiveMode: () => calls.push('immersive'),
    resetWorld: () => calls.push('reset'),
    initializeServiceStation: () => calls.push('station'),
    initializeAutonomousNpc: () => calls.push('aino'),
    initializeSecondSurvivor: () => calls.push('leena'),
    initializeAdditionalWorkers: () => calls.push('workers'),
    rebaseWorld: () => calls.push('rebase'),
    startGame: () => calls.push('start'),
    toast: vi.fn(),
  };
  return { deps, calls };
}

describe('new world menu', () => {
  it('initializes the selected world and founders in the existing order', () => {
    const { deps, calls } = fixture({ x: 0, z: 0 });
    const start = createStartNewWorld(deps, {
      seed: () => '42', characterName: () => '  Ada  ', introduction: () => 'free',
    });
    start();
    expect(deps.safeSpawn).toHaveBeenCalledWith(42);
    expect(deps.seed).toBe(42);
    expect(deps.characterName).toBe('Ada');
    expect(deps.npcAppearanceSeed).toBe(53959);
    expect(deps.onboarding).toEqual({ mode: 'free', gathered: false, openedPack: false });
    expect(deps.seededFounders).toBe(true);
    expect(calls).toEqual(['clear', 'immersive', 'reset', 'station', 'aino', 'leena', 'workers', 'rebase', 'start']);
  });

  it('rejects a seed without a safe spawn before resetting or reading other fields', () => {
    const { deps, calls } = fixture(null);
    const name = vi.fn(() => 'Ada');
    const start = createStartNewWorld(deps, { seed: () => '', characterName: name, introduction: () => 'guide' });
    start();
    expect(deps.seed).toBe(1847);
    expect(deps.safeSpawn).toHaveBeenCalledWith(1847);
    expect(deps.toast).toHaveBeenCalledWith('No safe spawn found for this seed. Try another.');
    expect(name).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(deps.seededFounders).toBe(false);
  });
});
