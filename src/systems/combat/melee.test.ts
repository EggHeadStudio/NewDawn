import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import type { HandTool } from '../../gameplay';
import type { SolidBuilding } from '../../physics';
import { planetPositionToGeographic } from '../../planet';
import type { AnimalState } from '../../wildlife';
import type { CharacterAction } from '../character/animation';
import { newWorkerRuntime, type WorkerRuntime } from '../npc/runtime';
import { newAutonomousNpc, type WorkerState } from '../npc/workers';
import { createMeleeRuntime, type MeleeDependencies } from './melee';

function fixture() {
  const workers: Array<{ actor: THREE.Group; state: WorkerState; runtime: WorkerRuntime }> = [];
  const live = {
    scene: new THREE.Scene(),
    player: new THREE.Group(),
    playerGeographic: planetPositionToGeographic(0, 0),
    world: { heightAt: (_x: number, _z: number) => 0 },
    structures: [] as StructuralPiece[],
    buildingRecords: [] as SolidBuilding[],
    enemies: [] as THREE.Group[],
    wildlife: [] as AnimalState[],
    resources: { wood: 0, stone: 0, food: 0, water: 0 },
    effects: { burst: vi.fn() },
    gameStarted: true,
    driving: false,
    buildMode: false,
    climbing: false,
    prone: false,
    proneBlend: 0,
    selectedWeapon: 'fists' as HandTool,
    attackCooldown: 0,
    animationAction: 'gather' as CharacterAction,
    animationActionTime: 0,
    gameplayBlocked: () => false,
    hostileWorkerInReach: () => workers.find(entry => (entry.state.health ?? 100) > 0 && (entry.state.grudgeSeconds ?? 0) > 0),
    workerEntries: () => workers,
    worldDistance: (a: THREE.Vector3, b: THREE.Vector3) => a.distanceTo(b),
    hurtWorker: vi.fn(),
    updateResources: vi.fn(),
    toast: vi.fn(),
  } satisfies MeleeDependencies;
  return { live, workers, ...createMeleeRuntime(live) };
}

describe('player melee runtime', () => {
  it('rechecks obstruction at impact and clears pending attacks on reset', () => {
    const f = fixture();
    const enemy = new THREE.Group();
    enemy.position.z = 1;
    enemy.userData.health = 2;
    enemy.userData.enemyKind = 'alien';
    f.live.enemies.push(enemy);
    f.live.scene.add(enemy);
    f.live.selectedWeapon = 'axe';
    f.meleeAttack();
    f.updateMelee(0.1);
    expect(enemy.userData.health).toBe(2);
    f.live.buildingRecords.push({ kind: 'storage', x: 0, y: 0, z: 0.5, radius: 0.2 });
    f.updateMelee(0.2);
    expect(enemy.userData.health).toBe(2);

    f.live.buildingRecords.length = 0;
    f.live.attackCooldown = 0;
    f.meleeAttack();
    f.clearMelee();
    f.updateMelee(1);
    expect(enemy.userData.health).toBe(2);
    f.live.attackCooldown = 0;
    f.meleeAttack();
    f.updateMelee(0.3);
    expect(f.live.enemies).toHaveLength(0);
    expect(f.live.scene.children).not.toContain(enemy);
    expect(f.live.toast).toHaveBeenCalledWith('alien defeated');
  });

  it('hits a worker only if the current entry is still hostile and in reach', () => {
    const f = fixture();
    const worker = { actor: new THREE.Group(), state: newAutonomousNpc(1847, 0, 1), runtime: newWorkerRuntime() };
    worker.actor.position.z = 1;
    worker.state.grudgeSeconds = 10;
    f.workers.push(worker);
    f.meleeAttack();
    worker.state.grudgeSeconds = 0;
    f.updateMelee(0.3);
    expect(f.live.hurtWorker).not.toHaveBeenCalled();

    f.live.attackCooldown = 0;
    worker.state.grudgeSeconds = 10;
    f.meleeAttack();
    f.updateMelee(0.3);
    expect(f.live.hurtWorker).toHaveBeenCalledOnce();
    expect(f.live.hurtWorker).toHaveBeenCalledWith(worker);
  });

  it('uses the live wildlife collection and grants real food after a lethal hit', () => {
    const f = fixture();
    const deer: AnimalState = {
      id: 'deer-1', species: 'deer', x: 0, z: 1, homeX: 0, homeZ: 1,
      heading: 0, health: 2, behavior: 'wander', decisionTimer: 1, attackTimer: 0, decisions: 0,
    };
    f.live.wildlife = [deer];
    f.live.selectedWeapon = 'axe';
    f.meleeAttack();
    f.updateMelee(0.3);
    expect(f.live.wildlife).toEqual([expect.objectContaining({ id: 'deer-1', health: 0, carcassAge: 0 })]);
    expect(f.live.resources.food).toBe(3);
    expect(f.live.effects.burst).toHaveBeenCalledWith(expect.any(THREE.Vector3), 'blood');
    expect(f.live.updateResources).toHaveBeenCalledOnce();
    f.live.attackCooldown = 0;
    f.meleeAttack();
    f.updateMelee(0.3);
    expect(f.live.resources.food).toBe(3);
    expect(f.live.updateResources).toHaveBeenCalledOnce();
  });
});
