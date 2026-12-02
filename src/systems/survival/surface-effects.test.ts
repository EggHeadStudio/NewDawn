import { Group } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import type { Footprints } from '../../footprints';
import { createPlayerMotionState } from '../../game/player-motion';
import { createVehicleMotionState } from '../../game/vehicle-motion';
import { safeSpawn } from '../../world';
import { createSurfaceEffects } from './surface-effects';

function fixture() {
  const live = { player: new Group(), world: { heightAt: (_x: number, _z: number) => -1 }, seed: 1847, blocked: false };
  const playerMotion = createPlayerMotionState();
  const vehicleMotion = createVehicleMotionState();
  const structures: StructuralPiece[] = [];
  const footprintCalls: Parameters<Footprints['update']>[] = [];
  const footprints = {
    update: vi.fn((...args: Parameters<Footprints['update']>) => { footprintCalls.push(args); }),
  };
  const waterEffects = { emit: vi.fn() };
  const update = createSurfaceEffects({
    get player() { return live.player; }, get world() { return live.world; }, get seed() { return live.seed; },
    playerMotion, vehicleMotion, structures, footprints, waterEffects, waterLevel: -0.08,
    gameplayBlocked: () => live.blocked,
  });
  return { live, playerMotion, vehicleMotion, structures, footprintCalls, waterEffects, update };
}

describe('surface effects', () => {
  it('emits one entry splash and timed movement ripples, including after player replacement', () => {
    const f = fixture();
    f.update(0.1, 0, 'Summer', 'Clear');
    expect(f.waterEffects.emit).toHaveBeenCalledExactlyOnceWith(0, 0, true);
    expect(f.footprintCalls.at(-1)?.[2]).toBe(false);
    expect(f.playerMotion.waterContact).toBe(true);

    f.update(0.2, 1, 'Summer', 'Clear');
    expect(f.waterEffects.emit).toHaveBeenCalledOnce();
    f.update(0.36, 1, 'Summer', 'Clear');
    expect(f.waterEffects.emit).toHaveBeenLastCalledWith(0, 0, false);
    expect(f.waterEffects.emit).toHaveBeenCalledTimes(2);

    f.live.player.position.y = 2;
    f.update(0.1, 0, 'Summer', 'Clear');
    expect(f.playerMotion.waterContact).toBe(false);
    f.live.player = new Group();
    f.live.player.position.set(6, 0, 9);
    f.update(0.1, 0, 'Summer', 'Clear');
    expect(f.waterEffects.emit).toHaveBeenLastCalledWith(6, 9, true);
    expect(f.waterEffects.emit).toHaveBeenCalledTimes(3);
  });

  it('suppresses footprints on floors, while driving, or when gameplay is blocked', () => {
    const f = fixture();
    const spawn = safeSpawn(f.live.seed);
    expect(spawn).not.toBeNull();
    if (!spawn) throw new Error('Expected a safe fixture spawn');
    f.live.world = { heightAt: () => 1 };
    f.live.player.position.set(spawn.x, 1.18, spawn.z);
    f.structures.push({ id: 'floor', kind: 'floor', x: spawn.x, z: spawn.z, y: 1, level: 0, rotation: 0, open: false });

    f.update(0.1, 1, 'Summer', 'Rain');
    const floorSample = f.footprintCalls.at(-1);
    expect(floorSample?.[2]).toBe(true);
    expect(floorSample?.[3](spawn.x, spawn.z)).toBeUndefined();
    f.structures.length = 0;
    f.update(0.1, 1, 'Summer', 'Rain');
    expect(f.footprintCalls.at(-1)?.[3](spawn.x, spawn.z)).toBeDefined();
    expect(f.footprintCalls.at(-1)?.[4](spawn.x, spawn.z)).toBe(1);

    f.live.blocked = true;
    f.update(0.1, 1, 'Summer', 'Rain');
    expect(f.footprintCalls.at(-1)?.[2]).toBe(false);
    f.live.blocked = false;
    f.vehicleMotion.driving = true;
    f.update(0.1, 1, 'Summer', 'Rain');
    expect(f.footprintCalls.at(-1)?.[2]).toBe(false);
  });
});
