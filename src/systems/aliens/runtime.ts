import * as THREE from 'three';
import {
  ALIEN_ATTACK_DURATION, ALIEN_ATTACK_IMPACT_DELAY, advanceAlienAmbush, animateSmallAlien,
  selectAlienTarget, type AlienAmbush, type AlienTarget,
} from '../../alien';
import { updateAuthoredAlien } from '../../authored-alien';
import { dampAngle } from '../../camera';
import { nightThreatFor } from '../../calendar';
import { disposeCharacter } from '../../characters';
import type { StructuralPiece } from '../../construction';
import { chooseAmbientEnemyKind, enemyIntent, enemyProfiles, type EnemyKind } from '../../enemies';
import { advanceEnemyAwareness, canDetectPlayer, enemySightBlocked, hearingRange, type EnemyAwareness } from '../../enemy-awareness';
import { isNight } from '../../gameplay';
import type { GeographicPosition } from '../../geography';
import { resolvePlanetActorMove, type SolidBuilding } from '../../physics';
import { movePlanetPosition, nearestPlanetPosition, planetBearingDegrees, planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import type { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { ServiceStation } from '../../service-station';
import { serviceStationWall } from '../../service-station-render';
import { ShelterIndex } from '../../shelter';
import type { WildlifeCollision } from '../../wildlife-collision';
import { seededNoise, type World } from '../../world';
import type { CharacterAction } from '../character/animation';
import type { TorchState } from '../fire/torch';
import type { WorkerRuntime } from '../npc/runtime';
import type { WorkerState } from '../npc/workers';

type WorkerEntry = { actor: THREE.Group; state: WorkerState; runtime: WorkerRuntime };
type EnemyBuilding = SolidBuilding & { lit?: boolean; powered?: boolean };

export interface EnemyRuntimeDependencies {
  readonly scene: THREE.Scene;
  readonly world: Pick<World, 'heightAt'>;
  readonly player: THREE.Group;
  readonly playerGeographic: GeographicPosition;
  readonly structures: readonly StructuralPiece[];
  readonly buildingRecords: readonly EnemyBuilding[];
  readonly serviceStation: ServiceStation | null;
  readonly enemies: THREE.Group[];
  readonly torch: Pick<TorchState, 'equipped' | 'lit'>;
  readonly day: number;
  readonly gameMinutes: number;
  readonly seed: number;
  readonly prone: boolean;
  readonly animationAction: CharacterAction;
  readonly animationActionTime: number;
  readonly runtimeFrame: Pick<PlanetaryRuntimeFrame, 'move'>;
  readonly wildlifeCollision: Pick<WildlifeCollision, 'moveBody'>;
  spawnCooldown: number;
  alienNaturalSiteClear(point: { x: number; z: number }): boolean;
  spawnEnemy(kind: EnemyKind, x: number, z: number): void;
  playerDetectionPoint(): { x: number; y: number; z: number };
  workerEntries(): WorkerEntry[];
  worldDistance(a: THREE.Vector3, b: THREE.Vector3): number;
  hurtWorkerByAlien(entry: WorkerEntry, damage: number, attacker: THREE.Group): void;
  damagePlayer(damage: number, message: string): void;
  spawnEnemyProjectile(enemy: THREE.Group, damage: number): void;
  reportCollisionUnavailable(reason: string): void;
  animateCharacter(character: THREE.Group, dt: number, movement: number, running?: boolean,
    action?: CharacterAction, carrying?: boolean, actionTime?: number): void;
}

export function createEnemyRuntime(deps: EnemyRuntimeDependencies) {
  function updateEnemies(dt: number, elapsed: number, lighting: { daylight: number }, actualMovement: number, playerRunning: boolean) {
    for (let index = deps.enemies.length - 1; index >= 0; index--) {
      const enemy = deps.enemies[index];
      if (enemy.userData.enemyKind !== 'alien' || planetDistanceMeters(enemy.position, deps.player.position) <= 80) continue;
      deps.scene.remove(enemy);
      disposeCharacter(enemy);
      deps.enemies.splice(index, 1);
    }
    const nightThreat = nightThreatFor(deps.day, deps.gameMinutes, deps.seed);
    if (isNight(deps.gameMinutes) && deps.enemies.length < nightThreat.maxActive && deps.spawnCooldown === 0) {
      const roll = seededNoise(deps.day, elapsed * 0.001, deps.seed);
      const isAlien = !deps.enemies.some(enemy => enemy.userData.enemyKind === 'alien');
      const shelter = new ShelterIndex();
      shelter.refresh(deps.structures);
      for (let attempt = 0; attempt < 7; attempt++) {
        const offset = ((roll + attempt / 7) % 1 - 0.5) * 100;
        const angle = THREE.MathUtils.radToDeg(deps.player.rotation.y) + 180 + offset;
        const spawn = movePlanetPosition(deps.player.position, angle, isAlien ? 16 : 12, deps.playerGeographic);
        const { x, z } = spawn;
        const spawnY = deps.world.heightAt(x, z);
        const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, x, z);
        if (spawnY <= 0.2 || deps.buildingRecords.some(b => planetDistanceMeters(spawn, b) <= 4)
          || shelter.roomAt(x, spawnY, z) || shelter.coverAt(x, spawnY + 0.5, z)
          || resolvePlanetActorMove(x, z, x, z, spawnY, deps.structures, deps.buildingRecords).blocked
          || !deps.alienNaturalSiteClear(spawn)
          || (station && planetDistanceMeters(spawn, station) < 8)) continue;
        const kind = isAlien ? 'alien' : chooseAmbientEnemyKind(deps.day, seededNoise(x, z, deps.seed + deps.day));
        deps.spawnEnemy(kind, x, z);
        break;
      }
      deps.spawnCooldown = nightThreat.interval;
    }
    const playerLit = deps.torch.equipped && deps.torch.lit || deps.buildingRecords.some(building =>
      (building.kind === 'torchpost' && building.lit || building.kind === 'lamp' && building.powered)
      && planetDistanceMeters(building, deps.player.position) < 6);
    const working = deps.animationActionTime > 0 && ['chop', 'mine', 'saw', 'build', 'attack'].includes(deps.animationAction);
    const playerNoiseRange = hearingRange(actualMovement, playerRunning, working, deps.prone);
    const hasEnemySight = (enemy: THREE.Group, to = deps.playerDetectionPoint()) => {
      const from = { x: enemy.position.x, y: enemy.position.y + (enemy.userData.enemyKind === 'alien' ? 0.75 : 1.45), z: enemy.position.z };
      const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, enemy.position.x, enemy.position.z);
      const stationY = station ? deps.world.heightAt(station.x, station.z) : 0;
      return !enemySightBlocked(from, to, deps.structures, deps.buildingRecords, (x, z) => deps.world.heightAt(x, z),
        (x, y, z) => Boolean(station && y >= stationY && y <= stationY + 2.6 && serviceStationWall(x, z, station)));
    };
    deps.enemies.forEach(enemy => {
      const kind = enemy.userData.enemyKind as EnemyKind;
      const profile = enemyProfiles[kind];
      enemy.userData.attackTimer = Math.max(0, (enemy.userData.attackTimer as number) - dt);
      const previousAttackAnimation = enemy.userData.attackAnimation as number;
      enemy.userData.attackAnimation = Math.max(0, previousAttackAnimation - dt);
      enemy.userData.hurtAnimation = Math.max(0, (enemy.userData.hurtAnimation as number) - dt);
      const enemyDistance = deps.worldDistance(enemy.position, deps.player.position);
      const workers = deps.workerEntries().filter(entry => entry.actor.visible && (entry.state.health ?? 100) > 0);
      const pointFor = (entry: typeof workers[number]) =>
        ({ x: entry.actor.position.x, y: entry.actor.position.y + 0.9, z: entry.actor.position.z });
      if (kind === 'alien' && previousAttackAnimation > ALIEN_ATTACK_DURATION - ALIEN_ATTACK_IMPACT_DELAY
        && enemy.userData.attackAnimation <= ALIEN_ATTACK_DURATION - ALIEN_ATTACK_IMPACT_DELAY) {
        const attacked = workers.find(entry => entry.state.id === enemy.userData.attackTarget);
        if (attacked && deps.worldDistance(enemy.position, attacked.actor.position) <= profile.reach
          && hasEnemySight(enemy, pointFor(attacked))) deps.hurtWorkerByAlien(attacked, profile.damage, enemy);
        else if (enemy.userData.attackTarget === 'player' && enemyDistance <= profile.reach && hasEnemySight(enemy)) {
          deps.damagePlayer(profile.damage, `${kind} hit you!`);
        }
      }
      const awareness = enemy.userData.awareness as EnemyAwareness;
      let observation: { seen: boolean; heard: boolean; position: { x: number; z: number } } | null = null;
      enemy.userData.senseTimer = (enemy.userData.senseTimer as number) - dt;
      if (enemy.userData.senseTimer <= 0) {
        enemy.userData.senseTimer = 0.2;
        const bearing = THREE.MathUtils.degToRad(planetBearingDegrees(enemy.position, deps.player.position));
        const seen = canDetectPlayer(enemyDistance, bearing - enemy.rotation.y, lighting.daylight, playerLit, deps.prone)
          && hasEnemySight(enemy);
        const ambush = enemy.userData.ambush as AlienAmbush | null;
        const playerSeen = seen && (!ambush || enemyDistance < 5);
        const heard = enemyDistance <= playerNoiseRange;
        const observedWorkers = workers.map(entry => {
          const distance = deps.worldDistance(enemy.position, entry.actor.position);
          const seen = kind === 'alien' && (!ambush || distance < 5)
            && canDetectPlayer(distance, THREE.MathUtils.degToRad(planetBearingDegrees(enemy.position, entry.actor.position))
              - enemy.rotation.y, lighting.daylight, false, false) && hasEnemySight(enemy, pointFor(entry));
          return { ...entry, id: entry.state.id, distance, seen };
        });
        const target = kind === 'alien' ? selectAlienTarget(enemy.userData.targetKind as AlienTarget,
          { seen: playerSeen, heard, distance: enemyDistance }, observedWorkers) : 'player';
        enemy.userData.targetKind = target;
        const observed = observedWorkers.find(entry => entry.id === target);
        observation = target === 'player' ? { seen: playerSeen, heard, position: deps.player.position }
          : { seen: observed?.seen ?? false, heard: false, position: observed?.actor.position ?? enemy.position };
      }
      let ambush = enemy.userData.ambush as AlienAmbush | null;
      if (ambush && !advanceAlienAmbush(ambush, dt, planetDistanceMeters(enemy.position, ambush.cover),
        Boolean(observation?.seen || observation?.heard))) {
        enemy.userData.ambush = ambush = null;
      }
      const distanceToTarget = awareness.target ? planetDistanceMeters(enemy.position, awareness.target) : Infinity;
      advanceEnemyAwareness(awareness, dt, observation, distanceToTarget);
      const visible = awareness.mode === 'chasing';
      const destination = ambush ? ambush.cover : awareness.mode === 'searching' && awareness.target
        ? movePlanetPosition(awareness.target, Math.floor((8 - awareness.remaining) / 2) * 90, 2)
        : awareness.target;
      const bearing = destination ? planetBearingDegrees(enemy.position, destination) : 0;
      const distance = destination ? planetDistanceMeters(enemy.position, destination) : Infinity;
      const intent = ambush ? { movement: ambush.phase === 'seeking' && distance > 0.55 ? 1 : 0, attack: false }
        : visible ? (distance >= 18 ? { movement: 1, attack: false } : enemyIntent(kind, distance, enemy.userData.attackTimer === 0))
        : { movement: awareness.mode === 'investigating' || awareness.mode === 'searching' ? (distance > 0.75 ? 1 : 0) : 0, attack: false };
      let walking = 0;
      if (intent.movement === 0 && dt > 0) {
        const ground = deps.world.heightAt(enemy.position.x, enemy.position.z);
        if (!Number.isFinite(ground)) deps.reportCollisionUnavailable('unavailable');
        else {
          const result = deps.wildlifeCollision.moveBody({
            body: { id: `enemy:${enemy.id}`, pose: { position: enemy.position, bottomY: enemy.position.y },
              radius: 0.35, height: kind === 'alien' ? 1 : 1.8 },
            to: { position: enemy.position, bottomY: enemy.position.y }, dt, recoveryDistance: dt * profile.speed,
            canOccupy: point => {
              const nextGround = deps.world.heightAt(point.x, point.z);
              const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
              return Number.isFinite(nextGround) && Math.abs(nextGround - ground) < 0.2
                && (ground <= -0.5 ? nextGround >= ground - 1e-5 : nextGround > -0.5)
                && !(station && serviceStationWall(point.x, point.z, station, 0.35));
            },
          });
          if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
          if (result.travelledM > 0.001) {
            enemy.position.x = result.pose.position.x;
            enemy.position.z = result.pose.position.z;
            enemy.position.y = deps.world.heightAt(enemy.position.x, enemy.position.z);
            walking = 1;
          }
        }
      }
      if (destination) {
        const travelBearing = bearing + (intent.movement < 0 ? 180 : 0);
        const next = deps.runtimeFrame.move(enemy.position, planetPositionToGeographic(enemy.position.x, enemy.position.z, enemy.position.y),
          travelBearing, dt * profile.speed * Math.abs(intent.movement));
        const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, next.x, next.z);
        const nextGround = deps.world.heightAt(next.x, next.z);
        if (kind === 'alien' && intent.movement !== 0) {
          const body = { id: `enemy:${enemy.id}`, pose: { position: { x: enemy.position.x, z: enemy.position.z },
            bottomY: enemy.position.y }, radius: 0.35, height: 1.0 };
          const result = deps.wildlifeCollision.moveBody({ body, to: { position: next, bottomY: nextGround }, dt, detour: true,
            canOccupy: point => {
              const ground = deps.world.heightAt(point.x, point.z);
              const stationAtPoint = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
              return ground > -0.5 && Math.abs(ground - enemy.position.y) < 0.2
                && !(stationAtPoint && serviceStationWall(point.x, point.z, stationAtPoint, 0.35));
            } });
          if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
          if (result.travelledM > 0.001) {
            enemy.position.x = result.pose.position.x;
            enemy.position.z = result.pose.position.z;
            walking = Math.abs(intent.movement);
          }
        } else if (kind !== 'alien' && intent.movement !== 0) {
          const resolved = resolvePlanetActorMove(enemy.position.x, enemy.position.z, next.x, next.z,
            enemy.position.y, deps.structures, deps.buildingRecords, 0.35);
          if (!resolved.blocked && nextGround > -0.5 && !(station && serviceStationWall(next.x, next.z, station, 0.35))) {
            const result = deps.wildlifeCollision.moveBody({
              body: { id: `enemy:${enemy.id}`, pose: { position: enemy.position, bottomY: enemy.position.y }, radius: 0.35, height: 1.8 },
              to: { position: { x: resolved.x, z: resolved.z }, bottomY: nextGround }, dt,
              includeStatic: false, recoveryDistance: dt * profile.speed,
              canOccupy: point => {
                const stationAtPoint = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
                return deps.world.heightAt(point.x, point.z) > -0.5
                  && !resolvePlanetActorMove(enemy.position.x, enemy.position.z, point.x, point.z,
                    enemy.position.y, deps.structures, deps.buildingRecords, 0.35).blocked
                  && !(stationAtPoint && serviceStationWall(point.x, point.z, stationAtPoint, 0.35));
              },
            });
            if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
            if (result.travelledM > 0.001) {
              enemy.position.x = result.pose.position.x;
              enemy.position.z = result.pose.position.z;
              walking = Math.abs(intent.movement);
            }
          }
        }
        enemy.position.y = deps.world.heightAt(enemy.position.x, enemy.position.z);
        const facing = ambush?.phase === 'waiting' ? planetBearingDegrees(enemy.position, ambush.watch) : bearing;
        enemy.rotation.y = dampAngle(enemy.rotation.y, THREE.MathUtils.degToRad(facing), 8, dt);
        const target = kind === 'alien' ? enemy.userData.targetKind as AlienTarget : 'player';
        const targetedWorker = workers.find(entry => entry.state.id === target);
        const targetPosition = target === 'player' ? deps.player.position : targetedWorker?.actor.position ?? null;
        const targetDistance = targetPosition ? deps.worldDistance(enemy.position, targetPosition) : Infinity;
        const targetPoint = target === 'player' ? deps.playerDetectionPoint() : targetedWorker ? pointFor(targetedWorker) : null;
        if (intent.attack && targetPosition && targetPoint && targetDistance <= profile.reach && canDetectPlayer(targetDistance,
          THREE.MathUtils.degToRad(planetBearingDegrees(enemy.position, targetPosition)) - enemy.rotation.y,
          lighting.daylight, target === 'player' && playerLit, target === 'player' && deps.prone) && hasEnemySight(enemy, targetPoint)) {
          enemy.userData.attackTimer = profile.cooldown;
          enemy.userData.attackAnimation = ALIEN_ATTACK_DURATION;
          enemy.userData.attackTarget = target;
          if (profile.ranged) deps.spawnEnemyProjectile(enemy, profile.damage);
          else if (kind !== 'alien') deps.damagePlayer(profile.damage, `${kind} hit you!`);
        }
      }
      const hurt = enemy.userData.hurtAnimation as number;
      const attack = enemy.userData.attackAnimation as number;
      if (kind === 'alien') {
        if (!updateAuthoredAlien(enemy, dt, walking > 0, attack > 0)) animateSmallAlien(enemy, elapsed * 0.001, walking, attack > 0);
      }
      else deps.animateCharacter(enemy, dt, walking, kind === 'nightcreature', hurt > 0 ? 'hurt' : attack > 0 ? 'attack' : undefined, false, hurt || attack);
    });
  }

  return { updateEnemies };
}
