import * as THREE from 'three';
import { selectAlienCover, type AlienAmbush } from '../../alien';
import { defaultAppearance, type CharacterAppearance } from '../../appearance';
import { attachAuthoredAlien } from '../../authored-alien';
import type { StructuralPiece } from '../../construction';
import { createEnemy, enemyProfiles, type EnemyKind } from '../../enemies';
import { enemySightBlocked, newEnemyAwareness } from '../../enemy-awareness';
import { resolvePlanetActorMove, type SolidBuilding } from '../../physics';
import { nearestPlanetPosition, planetBearingDegrees, planetDistanceMeters } from '../../planet';
import type { ServiceStation } from '../../service-station';
import { ShelterIndex } from '../../shelter';
import type { World } from '../../world';

export interface EnemySpawnDependencies {
  readonly scene: THREE.Scene;
  readonly world: Pick<World, 'heightAt' | 'collisionObstacles'>;
  readonly player: THREE.Group;
  readonly structures: readonly StructuralPiece[];
  readonly buildingRecords: readonly SolidBuilding[];
  readonly serviceStation: ServiceStation | null;
  readonly enemies: THREE.Group[];
  useAuthoredCharacter(character: THREE.Group, look: CharacterAppearance): void;
  playerDetectionPoint(): { x: number; y: number; z: number };
  reportCollisionUnavailable(reason: string): void;
}

export function createEnemySpawn(deps: EnemySpawnDependencies) {
  function alienNaturalSiteClear(point: { x: number; z: number }) {
    const result = deps.world.collisionObstacles({ from: point, to: point, radius: 0.35, limit: 64 });
    if (!result.complete) {
      deps.reportCollisionUnavailable(result.reason);
      return false;
    }
    return result.obstacles.length === 0;
  }

  function spawnEnemy(kind: EnemyKind, x: number, z: number) {
    const enemy = createEnemy(kind);
    if (kind === 'raider') deps.useAuthoredCharacter(enemy, { ...defaultAppearance('sage'), hair: 'shaved', clothing: 'fur', hat: 'hood' });
    if (kind === 'alien') attachAuthoredAlien(enemy);
    enemy.position.set(x, deps.world.heightAt(x, z), z);
    enemy.userData.health = enemyProfiles[kind].health;
    enemy.userData.attackTimer = 0;
    enemy.userData.attackAnimation = 0;
    enemy.userData.hurtAnimation = 0;
    enemy.userData.awareness = newEnemyAwareness();
    enemy.userData.senseTimer = 0;
    enemy.userData.ambush = null;
    enemy.userData.targetKind = 'player';
    enemy.userData.attackTarget = 'player';
    if (kind === 'alien') {
      const shelter = new ShelterIndex();
      shelter.refresh(deps.structures);
      const point = deps.playerDetectionPoint();
      const origin = { x, y: enemy.position.y + 0.75, z };
      const cover = selectAlienCover(origin, deps.player.position, candidate => {
        const y = deps.world.heightAt(candidate.x, candidate.z);
        if (y <= 0.2 || Math.abs(y - enemy.position.y) > 1 || shelter.roomAt(candidate.x, y, candidate.z)
          || shelter.coverAt(candidate.x, y + 0.5, candidate.z)) return false;
        if (deps.buildingRecords.some(building => planetDistanceMeters(candidate, building) < 3)) return false;
        const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, candidate.x, candidate.z);
        if (station && planetDistanceMeters(candidate, station) < 8) return false;
        if (!alienNaturalSiteClear(candidate)) return false;
        if (resolvePlanetActorMove(candidate.x, candidate.z, candidate.x, candidate.z, y, deps.structures, deps.buildingRecords).blocked) return false;
        return !enemySightBlocked(origin, { ...candidate, y: y + 0.75 }, deps.structures, deps.buildingRecords,
          (px, pz) => deps.world.heightAt(px, pz));
      }, candidate => enemySightBlocked({ ...candidate, y: deps.world.heightAt(candidate.x, candidate.z) + 0.75 },
        point, deps.structures, deps.buildingRecords, (px, pz) => deps.world.heightAt(px, pz)));
      if (cover) enemy.userData.ambush = {
        phase: 'seeking', cover, watch: { x: deps.player.position.x, z: deps.player.position.z }, remaining: 8,
      } satisfies AlienAmbush;
    }
    enemy.rotation.y = THREE.MathUtils.degToRad(planetBearingDegrees(enemy.position, deps.player.position));
    deps.enemies.push(enemy);
    deps.scene.add(enemy);
  }

  return { alienNaturalSiteClear, spawnEnemy };
}
