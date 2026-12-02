import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { HandTool } from '../../gameplay';
import type { StoneHand } from '../../handled-stones';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { CharacterAction } from '../character/animation';
import { newWorkerRuntime } from '../npc/runtime';
import { newAutonomousNpc, type WorkerState } from '../npc/workers';
import { createPlayerStoneProjectiles, type PlayerStoneDependencies } from './player-stones';

function fixture() {
  const scene = new THREE.Scene();
  const player = new THREE.Group();
  const workers: Array<{ actor: THREE.Group; state: WorkerState; runtime: ReturnType<typeof newWorkerRuntime> }> = [];
  const live = {
    scene,
    player,
    world: {
      group: new THREE.Group(),
      heightAt: (_x: number, _z: number) => -100,
      resourceLocation: (object: THREE.Object3D) => object.position,
    },
    runtimeFrame: new PlanetaryRuntimeFrame(player.position),
    structures: [],
    buildingRecords: [],
    enemies: [],
    effects: { burst: vi.fn() },
    handledStones: { hand: null as StoneHand | null },
    gameStarted: true,
    driving: false,
    buildMode: false,
    climbing: false,
    prone: false,
    proneBlend: 0,
    stones: 2,
    selectedWeapon: 'fists' as HandTool,
    attackCooldown: 0,
    animationAction: 'gather' as CharacterAction,
    animationActionTime: 0,
    lastStoneImpact: null as { x: number; y: number; z: number; kind: string } | null,
    gameplayBlocked: () => false,
    updateRuntimeFrame: vi.fn(),
    updateWeaponControl: vi.fn(),
    workerEntries: () => workers,
    hurtWorker: vi.fn(),
    toast: vi.fn(),
  } satisfies PlayerStoneDependencies;
  return { live, workers, ...createPlayerStoneProjectiles(live) };
}

describe('player stone projectiles', () => {
  it('uses the live player and preserves the held-stone guard and reset', () => {
    const { live, thrownStones, throwStone, clearThrownStones } = fixture();
    live.handledStones.hand = 'right';
    throwStone();
    expect(live.stones).toBe(2);
    expect(thrownStones).toHaveLength(0);
    expect(live.toast).toHaveBeenCalledWith('Move or put away the stone before throwing');

    live.handledStones.hand = null;
    live.player = new THREE.Group();
    live.player.position.set(1, 2, 3);
    throwStone();
    expect(live.stones).toBe(1);
    expect(live.selectedWeapon).toBe('stones');
    expect(live.attackCooldown).toBe(0.6);
    expect(live.animationAction).toBe('attack');
    expect(thrownStones[0].mesh.position.toArray()).toEqual([1, 3.25, 3]);
    expect(live.scene.children).toContain(thrownStones[0].mesh);
    clearThrownStones();
    expect(thrownStones).toHaveLength(0);
    expect(live.scene.children).toHaveLength(0);
  });

  it('dispatches worker hits without losing the live worker entry', () => {
    const { live, workers, thrownStones, throwStone, updateThrownStones } = fixture();
    const worker = { actor: new THREE.Group(), state: newAutonomousNpc(1, 0, 1), runtime: newWorkerRuntime() };
    worker.actor.position.z = 1;
    workers.push(worker);
    throwStone();
    updateThrownStones(0.1);
    expect(live.hurtWorker).toHaveBeenCalledWith(worker);
    expect(live.effects.burst).toHaveBeenCalledWith(expect.any(THREE.Vector3), 'damage');
    expect(thrownStones).toHaveLength(0);
  });

  it('uses the current world for terrain impacts', () => {
    const { live, thrownStones, throwStone, updateThrownStones } = fixture();
    throwStone();
    live.world = { ...live.world, heightAt: () => 5 };
    updateThrownStones(0.1);
    expect(live.lastStoneImpact?.kind).toBe('terrain');
    expect(live.effects.burst).toHaveBeenCalledWith(expect.any(THREE.Vector3), 'soil');
    expect(thrownStones).toHaveLength(0);
  });
});
