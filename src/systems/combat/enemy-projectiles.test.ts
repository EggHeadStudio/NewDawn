import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import { createServiceStation, type ServiceStation } from '../../service-station';
import { createEnemyProjectiles, type EnemyProjectileDependencies } from './enemy-projectiles';
import { enemySightBlocked } from '../../enemy-awareness';

function fixture() {
  const scene = new THREE.Scene();
  const live: {
    world: { heightAt(x: number, z: number): number };
    station: ServiceStation | null;
    target: { x: number; y: number; z: number };
  } = {
    world: { heightAt: () => 0 },
    station: null,
    target: { x: 0, y: 1.3, z: 5 },
  };
  const structures: StructuralPiece[] = [];
  const impacts: string[] = [];
  const damagePlayer = vi.fn();
  const updateRuntimeFrame = vi.fn();
  const deps: EnemyProjectileDependencies = {
    scene,
    runtimeFrame: new PlanetaryRuntimeFrame({ x: 0, z: 0 }),
    get world() { return live.world; },
    get serviceStation() { return live.station; },
    structures,
    buildingRecords: [],
    effects: { burst: (_point, kind) => { impacts.push(kind); } },
    updateRuntimeFrame,
    playerDetectionPoint: () => live.target,
    damagePlayer,
  };
  return { scene, live, structures, impacts, damagePlayer, updateRuntimeFrame,
    projectiles: createEnemyProjectiles(deps) };
}

describe('enemy projectile runtime', () => {
  it.each(['window', 'reinforcedWindow', 'stoneWall', 'metalDoor'] as const)('still stops a real projectile at %s after a vision-only query', kind => {
    const f = fixture();
    const enemy = new THREE.Group();
    enemy.position.x = .2;
    f.live.target = { x: .2, y: 1.3, z: 2 };
    f.structures.push({ id: 'cover', kind, x: 0, y: 0, z: 1, rotation: 0, level: 0, open: false });
    const blocked = enemySightBlocked({ x: .2, y: 1.3, z: 0 }, f.live.target,
      f.structures, [], () => 0, undefined, { purpose: 'vision' });
    expect(blocked).toBe(kind === 'stoneWall' || kind === 'metalDoor');
    f.projectiles.spawnEnemyProjectile(enemy, 8);
    f.projectiles.updateEnemyProjectiles(.4);
    expect(f.damagePlayer).not.toHaveBeenCalled();
    expect(f.projectiles.enemyProjectiles).toHaveLength(0);
    expect(f.impacts).toEqual(['wood']); // Existing generic structural impact presentation.
  });

  it('bounds active projectiles and removes their meshes on world reset', () => {
    const { scene, projectiles, updateRuntimeFrame } = fixture();
    const enemy = new THREE.Group();
    for (let i = 0; i < 13; i++) projectiles.spawnEnemyProjectile(enemy, 8);
    expect(projectiles.enemyProjectiles).toHaveLength(12);
    expect(scene.children).toHaveLength(12);
    expect(updateRuntimeFrame).toHaveBeenCalledTimes(12);
    projectiles.clearEnemyProjectiles();
    expect(projectiles.enemyProjectiles).toHaveLength(0);
    expect(scene.children).toHaveLength(0);
    projectiles.spawnEnemyProjectile(enemy, 8);
    expect(projectiles.enemyProjectiles).toHaveLength(1);
  });

  it('uses the live world for terrain impacts and damages the player only on a clear hit', () => {
    const { live, impacts, damagePlayer, projectiles } = fixture();
    const enemy = new THREE.Group();
    projectiles.spawnEnemyProjectile(enemy, 8);
    live.world = { heightAt: () => 2 };
    projectiles.updateEnemyProjectiles(0.1);
    expect(impacts).toEqual(['soil']);
    expect(damagePlayer).not.toHaveBeenCalled();
    expect(projectiles.enemyProjectiles).toHaveLength(0);

    live.world = { heightAt: () => 0 };
    live.target = { x: 0, y: 1.3, z: 2 };
    projectiles.spawnEnemyProjectile(enemy, 8);
    projectiles.updateEnemyProjectiles(0.3);
    expect(damagePlayer).toHaveBeenCalledOnce();
    expect(damagePlayer).toHaveBeenCalledWith(8, 'A necromancer struck you!');
    expect(impacts).toEqual(['soil', 'damage']);
    expect(projectiles.enemyProjectiles).toHaveLength(0);
  });

  it('stops projectiles at construction and newly loaded station walls', () => {
    const { live, structures, impacts, damagePlayer, projectiles } = fixture();
    const enemy = new THREE.Group();
    structures.push({ id: 'wall', kind: 'wall', x: 0, z: 1, y: 0, level: 0, rotation: 0, open: false });
    projectiles.spawnEnemyProjectile(enemy, 8);
    projectiles.updateEnemyProjectiles(0.4);
    expect(impacts).toEqual(['wood']);
    expect(damagePlayer).not.toHaveBeenCalled();

    structures.length = 0;
    enemy.position.set(-4, 0, 0);
    live.target = { x: 4, y: 1.3, z: 0 };
    projectiles.spawnEnemyProjectile(enemy, 8);
    live.station = createServiceStation({ x: 0, z: 0 });
    projectiles.updateEnemyProjectiles(0.36);
    expect(impacts).toEqual(['wood', 'wood']);
    expect(damagePlayer).not.toHaveBeenCalled();
    expect(projectiles.enemyProjectiles).toHaveLength(0);
  });
});
