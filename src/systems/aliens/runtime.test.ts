import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { newEnemyAwareness } from '../../enemy-awareness';
import { enemyProfiles } from '../../enemies';
import { planetPositionToGeographic } from '../../planet';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { ServiceStation } from '../../service-station';
import { createWildlifeCollision, type CollisionMoveRequest, type CollisionMoveResult } from '../../wildlife-collision';
import { newWorkerRuntime } from '../npc/runtime';
import { newAutonomousNpc } from '../npc/workers';
import { createEnemyRuntime, type EnemyRuntimeDependencies } from './runtime';

function fixture() {
  const player = new THREE.Group();
  player.position.set(20, 2, 20);
  const workers: ReturnType<EnemyRuntimeDependencies['workerEntries']> = [];
  const live = {
    scene: new THREE.Scene(),
    world: { heightAt: (_x: number, _z: number) => 2 },
    player,
    playerGeographic: planetPositionToGeographic(player.position.x, player.position.z, player.position.y),
    structures: [] as StructuralPiece[],
    buildingRecords: [],
    serviceStation: null as ServiceStation | null,
    enemies: [] as THREE.Group[],
    torch: { equipped: false, lit: false },
    day: 1,
    gameMinutes: 720,
    seed: 1847,
    prone: false,
    animationAction: 'gather' as const,
    animationActionTime: 0,
    runtimeFrame: new PlanetaryRuntimeFrame(player.position),
    wildlifeCollision: {
      moveBody: vi.fn((query: CollisionMoveRequest): CollisionMoveResult => ({
        pose: query.to, travelledM: 0, status: 'clear' as const,
      })),
    },
    spawnCooldown: 0,
    alienNaturalSiteClear: vi.fn(() => true),
    spawnEnemy: vi.fn(),
    playerDetectionPoint: () => ({ x: player.position.x, y: player.position.y + 1.2, z: player.position.z }),
    workerEntries: () => workers,
    worldDistance: (a: THREE.Vector3, b: THREE.Vector3) => a.distanceTo(b),
    hurtWorkerByAlien: vi.fn(),
    damagePlayer: vi.fn(),
    spawnEnemyProjectile: vi.fn(),
    reportCollisionUnavailable: vi.fn(),
    animateCharacter: vi.fn(),
  } satisfies EnemyRuntimeDependencies;
  return { live, workers, ...createEnemyRuntime(live) };
}

function alienAt(x: number, z: number, attackTarget = 'player') {
  const alien = new THREE.Group();
  alien.position.set(x, 2, z);
  Object.assign(alien.userData, {
    enemyKind: 'alien', attackTimer: 1, attackAnimation: 0.6, hurtAnimation: 0,
    awareness: newEnemyAwareness(), senseTimer: 5, ambush: null, targetKind: attackTarget, attackTarget,
  });
  return alien;
}

describe('enemy update runtime', () => {
  it('uses the live world for safe night spawning and observes the spawn cooldown', () => {
    const f = fixture();
    f.live.gameMinutes = 1320;
    f.updateEnemies(0.1, 0, { daylight: 0 }, 0, false);
    expect(f.live.spawnEnemy).toHaveBeenCalledOnce();
    expect(f.live.spawnEnemy).toHaveBeenCalledWith('alien', expect.any(Number), expect.any(Number));
    expect(f.live.spawnCooldown).toBeGreaterThan(0);
    f.updateEnemies(0.1, 0, { daylight: 0 }, 0, false);
    expect(f.live.spawnEnemy).toHaveBeenCalledOnce();

    f.live.spawnCooldown = 0;
    f.live.world = { heightAt: () => 0 };
    f.updateEnemies(0.1, 0, { daylight: 0 }, 0, false);
    expect(f.live.spawnEnemy).toHaveBeenCalledOnce();
  });

  it('applies an alien impact once and only with a clear path to its worker target', () => {
    const f = fixture();
    const worker = { actor: new THREE.Group(), state: newAutonomousNpc(1847, 0, 0), runtime: newWorkerRuntime() };
    worker.actor.position.set(0, 2, 0);
    f.workers.push(worker);
    const alien = alienAt(0, 1, worker.state.id);
    f.live.enemies.push(alien);
    f.live.structures.push({ id: 'wall', kind: 'wall', x: 0, y: 2, z: 0.5, level: 0, rotation: 0, open: false });
    f.updateEnemies(0.13, 0, { daylight: 1 }, 0, false);
    expect(f.live.hurtWorkerByAlien).not.toHaveBeenCalled();

    f.live.structures.length = 0;
    alien.userData.attackAnimation = 0.6;
    f.updateEnemies(0.13, 0, { daylight: 1 }, 0, false);
    expect(f.live.hurtWorkerByAlien).toHaveBeenCalledWith(worker, enemyProfiles.alien.damage, alien);
    f.updateEnemies(0.13, 0, { daylight: 1 }, 0, false);
    expect(f.live.hurtWorkerByAlien).toHaveBeenCalledOnce();
    expect(f.live.damagePlayer).not.toHaveBeenCalled();
  });

  it('uses dynamic body collision for non-alien enemies before applying their movement', () => {
    const f = fixture();
    const raider = alienAt(15, 20);
    raider.userData.enemyKind = 'raider';
    raider.userData.awareness = { mode: 'chasing', target: { x: 20, z: 20 }, remaining: 10 };
    f.live.enemies.push(raider);
    f.updateEnemies(0.1, 0, { daylight: 1 }, 0, false);
    expect(f.live.wildlifeCollision.moveBody).toHaveBeenCalledWith(expect.objectContaining({
      body: expect.objectContaining({ id: `enemy:${raider.id}`, height: 1.8 }), includeStatic: false,
    }));
    expect(raider.position.x).toBe(15);
  });

  it.each(['alien', 'raider'] as const)('separates an idle overlapping %s from the player', kind => {
    const f = fixture();
    const enemy = alienAt(20, 20);
    enemy.userData.enemyKind = kind;
    enemy.userData.attackAnimation = 0;
    f.live.enemies.push(enemy);
    const collision = createWildlifeCollision({
      animals: () => [],
      actors: () => [{ id: `enemy:${enemy.id}`, pose: { position: enemy.position, bottomY: enemy.position.y },
        radius: 0.35, height: kind === 'alien' ? 1 : 1.8 }],
      player: () => ({ body: { id: 'player', pose: { position: f.live.player.position, bottomY: f.live.player.position.y },
        radius: 0.35, height: 1.8 }, driving: false }),
      rover: () => null, groundY: () => 2, obstacles: () => ({ complete: true, obstacles: [] }),
    });
    f.live.wildlifeCollision.moveBody.mockImplementation(request => collision.moveBody(request));
    for (let i = 0; i < 30; i++) f.updateEnemies(0.1, 0, { daylight: 1 }, 0, false);
    expect(enemy.position.distanceTo(f.live.player.position)).toBeGreaterThanOrEqual(0.7);
    const position = enemy.position.clone();
    f.updateEnemies(0.1, 0, { daylight: 1 }, 0, false);
    expect(enemy.position.distanceTo(position)).toBeLessThan(0.00001);
  });

  it('refuses idle recovery onto unavailable terrain', () => {
    const f = fixture();
    const enemy = alienAt(20, 20);
    enemy.userData.attackAnimation = 0;
    f.live.enemies.push(enemy);
    f.live.world.heightAt = (x, z) => x === 20 && z === 20 ? 2 : NaN;
    const collision = createWildlifeCollision({
      animals: () => [], actors: () => [],
      player: () => ({ body: { id: 'player', pose: { position: f.live.player.position, bottomY: f.live.player.position.y },
        radius: 0.35, height: 1.8 }, driving: false }),
      rover: () => null, groundY: () => 2, obstacles: () => ({ complete: true, obstacles: [] }),
    });
    f.live.wildlifeCollision.moveBody.mockImplementation(request => collision.moveBody(request));
    f.updateEnemies(0.5, 0, { daylight: 1 }, 0, false);
    expect(enemy.position.distanceTo(f.live.player.position)).toBe(0);
  });

  it('removes a distant alien from both the scene and the enemy collection', () => {
    const f = fixture();
    const alien = alienAt(150, 0);
    f.live.enemies.push(alien);
    f.live.scene.add(alien);
    f.updateEnemies(0.1, 0, { daylight: 1 }, 0, false);
    expect(f.live.enemies).not.toContain(alien);
    expect(f.live.scene.children).not.toContain(alien);
  });
});
