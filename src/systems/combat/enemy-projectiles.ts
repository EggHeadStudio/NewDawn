import * as THREE from 'three';
import type { StructuralPiece } from '../../construction';
import type { Effects } from '../../effects';
import { stepEnemyProjectile } from '../../enemies';
import { rayIsObstructed, type SolidBuilding } from '../../physics';
import { nearestPlanetPosition, planetDistanceMeters } from '../../planet';
import { PlanetaryProjectile } from '../../planetary-projectile';
import type { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { ServiceStation } from '../../service-station';
import { serviceStationWall } from '../../service-station-render';
import type { World } from '../../world';

export interface EnemyProjectileDependencies {
  readonly scene: THREE.Scene;
  readonly runtimeFrame: Pick<PlanetaryRuntimeFrame, 'tangent'>;
  readonly world: Pick<World, 'heightAt'>;
  readonly serviceStation: ServiceStation | null;
  readonly structures: readonly StructuralPiece[];
  readonly buildingRecords: readonly SolidBuilding[];
  readonly effects: Pick<Effects, 'burst'>;
  updateRuntimeFrame(): void;
  playerDetectionPoint(): { x: number; y: number; z: number };
  damagePlayer(damage: number, message: string): void;
}

export function createEnemyProjectiles(deps: EnemyProjectileDependencies) {
  const enemyProjectiles: { mesh: THREE.Mesh; motion: PlanetaryProjectile; remaining: number; damage: number }[] = [];
  const projectileGeometry = new THREE.IcosahedronGeometry(0.13, 1);
  const projectileMaterial = new THREE.MeshStandardMaterial({ color: '#cf9bee', emissive: '#854db3', emissiveIntensity: 1.5 });

  function spawnEnemyProjectile(enemy: THREE.Group, damage: number) {
    if (enemyProjectiles.length >= 12) return;
    deps.updateRuntimeFrame();
    const mesh = new THREE.Mesh(projectileGeometry, projectileMaterial);
    mesh.position.copy(enemy.position).add(new THREE.Vector3(0, 1.3, 0));
    const origin = deps.runtimeFrame.tangent.toLocal(enemy.position);
    const point = deps.playerDetectionPoint();
    const target = deps.runtimeFrame.tangent.toLocal(point);
    const velocity = new THREE.Vector3(target.x - origin.x, point.y - mesh.position.y, target.z - origin.z)
      .normalize().multiplyScalar(5);
    enemyProjectiles.push({ mesh, motion: new PlanetaryProjectile(mesh.position, velocity, deps.runtimeFrame.tangent, 0), remaining: 3, damage });
    deps.scene.add(mesh);
  }

  function updateEnemyProjectiles(dt: number) {
    if (!enemyProjectiles.length) return;
    const playerTarget = deps.playerDetectionPoint();
    for (let i = enemyProjectiles.length - 1; i >= 0; i--) {
      const projectile = enemyProjectiles[i];
      const point = projectile.mesh.position;
      const previous = point.clone();
      let impact: 'soil' | 'wood' | null = null;
      const result = stepEnemyProjectile(point, projectile.motion, projectile.remaining, dt,
        new THREE.Vector3(playerTarget.x, playerTarget.y, playerTarget.z), position => {
          if (position.y < deps.world.heightAt(position.x, position.z)) { impact = 'soil'; return true; }
          const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, position.x, position.z);
          if (station && planetDistanceMeters(station, position) < 5
            && position.y >= deps.world.heightAt(station.x, station.z)
            && position.y <= deps.world.heightAt(station.x, station.z) + 2.6
            && serviceStationWall(position.x, position.z, station, 0.06)) { impact = 'wood'; return true; }
          if (rayIsObstructed(previous.x, previous.y, previous.z,
            position.x, position.y, position.z, deps.structures, deps.buildingRecords)) { impact = 'wood'; return true; }
          return false;
        });
      projectile.remaining = result.remaining;
      if (result.finished) {
        if (result.hit) deps.damagePlayer(projectile.damage, 'A necromancer struck you!');
        if (result.hit) deps.effects.burst(point, 'damage');
        else if (impact) deps.effects.burst(point, impact);
        deps.scene.remove(projectile.mesh);
        enemyProjectiles.splice(i, 1);
      }
    }
  }

  function clearEnemyProjectiles() {
    enemyProjectiles.forEach(projectile => deps.scene.remove(projectile.mesh));
    enemyProjectiles.length = 0;
  }

  return { enemyProjectiles, spawnEnemyProjectile, updateEnemyProjectiles, clearEnemyProjectiles };
}
