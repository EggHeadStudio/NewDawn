import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { attachAuthoredAlien } from '../../authored-alien';
import { disposeCharacter } from '../../characters';
import { enemyProfiles } from '../../enemies';
import { planetBearingDegrees } from '../../planet';
import type { CollisionQueryResult } from '../../wildlife-collision';
import { createEnemySpawn, type EnemySpawnDependencies } from './spawn';

vi.mock(import('../../authored-alien'), async importOriginal => ({
  ...await importOriginal(),
  attachAuthoredAlien: vi.fn(),
}));

const actors: THREE.Group[] = [];

function fixture() {
  let result: CollisionQueryResult = { complete: true, obstacles: [] };
  let world: EnemySpawnDependencies['world'] = { heightAt: () => 2, collisionObstacles: () => result };
  const live: EnemySpawnDependencies = {
    scene: new THREE.Scene(),
    get world() { return world; },
    player: new THREE.Group(),
    structures: [],
    buildingRecords: [],
    serviceStation: null,
    enemies: actors,
    useAuthoredCharacter: vi.fn(),
    playerDetectionPoint: () => ({ x: 0, y: 1.8, z: 0 }),
    reportCollisionUnavailable: vi.fn(),
  };
  return {
    live,
    setResult: (value: CollisionQueryResult) => { result = value; },
    setWorld: (value: EnemySpawnDependencies['world']) => { world = value; },
    ...createEnemySpawn(live),
  };
}

afterEach(() => {
  for (const actor of actors.splice(0)) disposeCharacter(actor);
  vi.clearAllMocks();
});

describe('enemy spawn runtime', () => {
  it('refuses incomplete or obstructed natural sites and reports unavailable collision data', () => {
    const f = fixture();
    expect(f.alienNaturalSiteClear({ x: 3, z: 4 })).toBe(true);
    f.setResult({ complete: false, reason: 'overflow' });
    expect(f.alienNaturalSiteClear({ x: 3, z: 4 })).toBe(false);
    expect(f.live.reportCollisionUnavailable).toHaveBeenCalledWith('overflow');
    f.setResult({ complete: true, obstacles: [{
      type: 'circle', id: 'tree', position: { x: 3, z: 4 }, radius: 1, bottomY: 0, topY: 3,
    }] });
    expect(f.alienNaturalSiteClear({ x: 3, z: 4 })).toBe(false);
    expect(f.live.reportCollisionUnavailable).toHaveBeenCalledOnce();
  });

  it('spawns initialized enemies in the current world and scene', () => {
    const f = fixture();
    f.setWorld({ heightAt: () => 7, collisionObstacles: () => ({ complete: true, obstacles: [] }) });
    f.spawnEnemy('raider', 6, 8);
    const raider = f.live.enemies[0];
    expect(raider.position.toArray()).toEqual([6, 7, 8]);
    expect(raider.userData.health).toBe(enemyProfiles.raider.health);
    expect(raider.userData.awareness.mode).toBe('calm');
    expect(raider.rotation.y).toBeCloseTo(THREE.MathUtils.degToRad(planetBearingDegrees(raider.position, f.live.player.position)));
    expect(f.live.scene.children).toContain(raider);
    expect(f.live.useAuthoredCharacter).toHaveBeenCalledWith(raider, expect.objectContaining({ hat: 'hood' }));

    f.spawnEnemy('alien', 12, 0);
    const alien = f.live.enemies[1];
    expect(alien.position.y).toBe(7);
    expect(alien.userData.attackTarget).toBe('player');
    expect(attachAuthoredAlien).toHaveBeenCalledWith(alien);
    expect(f.live.scene.children).toContain(alien);
  });
});
