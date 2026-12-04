import * as THREE from 'three';
import {
  advanceAlienAmbush, animateSmallAlien,
  selectAlienTarget, type AlienAmbush, type AlienTarget,
} from '../../alien';
import { updateAuthoredAlien } from '../../authored-alien';
import { dampAngle } from '../../camera';
import { nightThreatFor } from '../../calendar';
import type { StructuralPiece } from '../../construction';
import { enemyIntent, enemyProfiles, type EnemyKind } from '../../enemies';
import { advanceEnemyAwareness, canDetectPlayer, enemySightBlocked, hearingRange, type EnemyAwareness } from '../../enemy-awareness';
import { isFireFixtureKind, isNight } from '../../gameplay';
import type { GeographicPosition } from '../../geography';
import { resolvePlanetActorMove, type SolidBuilding } from '../../physics';
import { movePlanetPosition, nearestPlanetPosition, planetBearingDegrees, planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import type { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { ServiceStation } from '../../service-station';
import { serviceStationWall } from '../../service-station-render';
import { ShelterIndex } from '../../shelter';
import type { WildlifeCollision } from '../../wildlife-collision';
import type { AnimalState } from '../../wildlife';
import { seededNoise, type World } from '../../world';
import type { CharacterAction } from '../character/animation';
import type { TorchState } from '../fire/torch';
import type { WorkerRuntime } from '../npc/runtime';
import type { WorkerState } from '../npc/workers';
import { alienHuntsSpecies, alienVariant, alienVariants, breachTarget, chooseAlienVariant, enemyBodySize, type AlienVariant, type BreachBlocker } from './variants';
import { ALIEN_DEATH_TIME, completeEnemyDefeat, removeEnemy } from './defeat';

type WorkerEntry = { actor: THREE.Group; state: WorkerState; runtime: WorkerRuntime };
type EnemyBuilding = SolidBuilding & { lit?: boolean; powered?: boolean };
type BreachAttack = { blocker: BreachBlocker; destination: { x: number; z: number } };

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
  alienNaturalSiteClear(point: { x: number; z: number }, radius?: number): boolean;
  spawnEnemy(kind: EnemyKind, x: number, z: number, variant?: AlienVariant): void;
  damageStructure(piece: StructuralPiece, force: number): void;
  damageBuilding(building: SolidBuilding, force: number): void;
  playerDetectionPoint(): { x: number; y: number; z: number };
  workerEntries(): WorkerEntry[];
  animals(): readonly AnimalState[];
  hurtAnimal(animal: AnimalState, damage: number, attacker: THREE.Group): void;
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
      if (enemy.userData.dead) {
        const remaining = Math.max(0, (enemy.userData.deathTime as number) - dt);
        enemy.userData.deathTime = remaining;
        const variant = alienVariant(enemy.userData.alienVariant);
        const deathProgress = 1 - remaining / ALIEN_DEATH_TIME;
        if (updateAuthoredAlien(enemy, dt, false, false,
          { variant, duration: alienVariants[variant].duration, attack: 0, hurt: 0, deathProgress })) {
          enemy.rotation.z = 0;
          if (remaining <= 0) enemy.userData.carcassGroundedPose = true;
        }
        else enemy.rotation.z = deathProgress * Math.PI / 2;
        if (remaining <= 0) completeEnemyDefeat(deps.scene, deps.enemies, enemy);
      } else if (enemy.userData.enemyKind === 'alien' && planetDistanceMeters(enemy.position, deps.player.position) > 80) {
        removeEnemy(deps.scene, deps.enemies, enemy);
      }
    }
    const nightThreat = nightThreatFor(deps.day, deps.gameMinutes, deps.seed);
    if (isNight(deps.gameMinutes) && !deps.enemies.some(enemy => !enemy.userData.dead) && deps.spawnCooldown === 0) {
      const roll = seededNoise(deps.day, elapsed * 0.001, deps.seed);
      const variant = chooseAlienVariant(deps.day, roll);
      const radius = alienVariants[variant].radius;
      const shelter = new ShelterIndex();
      shelter.refresh(deps.structures);
      for (let attempt = 0; attempt < 7; attempt++) {
        const offset = ((roll + attempt / 7) % 1 - 0.5) * 100;
        const angle = THREE.MathUtils.radToDeg(deps.player.rotation.y) + 180 + offset;
        const spawn = movePlanetPosition(deps.player.position, angle, 16, deps.playerGeographic);
        const { x, z } = spawn;
        const spawnY = deps.world.heightAt(x, z);
        const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, x, z);
        if (spawnY <= 0.2 || deps.buildingRecords.some(b => planetDistanceMeters(spawn, b) <= 4)
          || shelter.roomAt(x, spawnY, z) || shelter.coverAt(x, spawnY + 0.5, z)
          || resolvePlanetActorMove(x, z, x, z, spawnY, deps.structures, deps.buildingRecords, radius).blocked
          || !deps.alienNaturalSiteClear(spawn, radius)
          || (station && planetDistanceMeters(spawn, station) < 8)) continue;
        if (variant === 'small') deps.spawnEnemy('alien', x, z);
        else deps.spawnEnemy('alien', x, z, variant);
        break;
      }
      deps.spawnCooldown = nightThreat.interval;
    }
    const playerLit = deps.torch.equipped && deps.torch.lit || deps.buildingRecords.some(building =>
      (isFireFixtureKind(building.kind ?? '') && building.lit || building.kind === 'lamp' && building.powered)
      && planetDistanceMeters(building, deps.player.position) < 6);
    const working = deps.animationActionTime > 0 && ['chop', 'mine', 'saw', 'build', 'attack'].includes(deps.animationAction);
    const playerNoiseRange = hearingRange(actualMovement, playerRunning, working, deps.prone);
    const animals = deps.animals();
    const animalAt = (target: AlienTarget) => target.startsWith('animal:')
      ? animals.find(animal => animal.health > 0 && animal.id === target.slice(7)) : undefined;
    const animalPoint = (animal: AnimalState) => ({ x: animal.x, y: deps.world.heightAt(animal.x, animal.z) + 0.6, z: animal.z });
    const hasEnemySight = (enemy: THREE.Group, to = deps.playerDetectionPoint()) => {
      const from = { x: enemy.position.x, y: enemy.position.y + (enemy.userData.enemyKind === 'alien'
        ? alienVariants[alienVariant(enemy.userData.alienVariant)].height * 0.75 : 1.45), z: enemy.position.z };
      const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, enemy.position.x, enemy.position.z);
      const stationY = station ? deps.world.heightAt(station.x, station.z) : 0;
      return !enemySightBlocked(from, to, deps.structures, deps.buildingRecords, (x, z) => deps.world.heightAt(x, z),
        (x, y, z) => Boolean(station && y >= stationY && y <= stationY + 2.6 && serviceStationWall(x, z, station)));
    };
    const breachAt = (enemy: THREE.Group, target: { x: number; z: number }, reach: number) => {
      const breach = breachTarget(enemy.position, target, reach, deps.structures, deps.buildingRecords);
      if (!breach) return undefined;
      const origin = { x: enemy.position.x, y: enemy.position.y + 1, z: enemy.position.z };
      const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, origin.x, origin.z);
      const stationY = station ? deps.world.heightAt(station.x, station.z) : 0;
      const blocker = breach.blocker;
      if (enemySightBlocked(origin, breach.contact, 'level' in blocker ? deps.structures.filter(piece => piece !== blocker) : deps.structures,
        'level' in blocker ? deps.buildingRecords : deps.buildingRecords.filter(building => building !== blocker), (x, z) => deps.world.heightAt(x, z),
        (x, y, z) => Boolean(station && y >= stationY && y <= stationY + 2.6 && serviceStationWall(x, z, station)))) return undefined;
      return breach;
    };
    deps.enemies.forEach(enemy => {
      if (enemy.userData.dead) return;
      const kind = enemy.userData.enemyKind as EnemyKind;
      const variant = alienVariant(enemy.userData.alienVariant);
      const alien = alienVariants[variant];
      const profile = kind === 'alien' ? alien : enemyProfiles[kind];
      const breachForce = kind === 'alien' ? alien.breachForce
        : kind === 'raider' || kind === 'undead' || kind === 'armored' ? 18 : 0;
      const strikeTime = kind === 'alien' ? alien.impact : 0.3;
      const { radius, height } = enemyBodySize(kind, variant);
      enemy.userData.attackTimer = Math.max(0, (enemy.userData.attackTimer as number) - dt);
      const previousAttackAnimation = enemy.userData.attackAnimation as number;
      enemy.userData.attackAnimation = Math.max(0, previousAttackAnimation - dt);
      enemy.userData.hurtAnimation = Math.max(0, (enemy.userData.hurtAnimation as number) - dt);
      const enemyDistance = deps.worldDistance(enemy.position, deps.player.position);
      const workers = deps.workerEntries().filter(entry => entry.actor.visible && (entry.state.health ?? 100) > 0);
      const pointFor = (entry: typeof workers[number]) =>
        ({ x: entry.actor.position.x, y: entry.actor.position.y + 0.9, z: entry.actor.position.z });
      const activeBreach = enemy.userData.breach as BreachAttack | undefined;
      if ((kind === 'alien' || activeBreach) && previousAttackAnimation > alien.duration - strikeTime
        && enemy.userData.attackAnimation <= alien.duration - strikeTime) {
        const attacked = workers.find(entry => entry.state.id === enemy.userData.attackTarget);
        const prey = animalAt((enemy.userData.attackTarget as AlienTarget | undefined) ?? 'player');
        if (activeBreach) {
          enemy.userData.breach = undefined;
          const blocker = activeBreach.blocker;
          if (breachAt(enemy, activeBreach.destination, profile.reach)?.blocker === blocker) {
            if ('level' in blocker) deps.damageStructure(blocker, breachForce);
            else deps.damageBuilding(blocker, breachForce);
          }
        } else if (attacked && deps.worldDistance(enemy.position, attacked.actor.position) <= profile.reach
          && hasEnemySight(enemy, pointFor(attacked))) deps.hurtWorkerByAlien(attacked, profile.damage, enemy);
        else if (prey) {
          const point = animalPoint(prey);
          if (planetDistanceMeters(enemy.position, point) <= profile.reach
            && Math.abs(point.y - enemy.position.y) <= 1.8 && hasEnemySight(enemy, point)) {
            deps.hurtAnimal(prey, profile.damage, enemy);
          }
        }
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
        let target = kind === 'alien' ? selectAlienTarget(enemy.userData.targetKind as AlienTarget,
          { seen: playerSeen, heard, distance: enemyDistance }, observedWorkers) : 'player';
        let prey: AnimalState | undefined;
        if (kind === 'alien' && variant !== 'small' && !playerSeen && !heard && !observedWorkers.some(worker => worker.seen)
          && (awareness.mode === 'calm' || target.startsWith('animal:'))) {
          let closest = 12;
          for (const animal of animals) {
            if (animal.health <= 0 || !alienHuntsSpecies(variant, animal.species)) continue;
            const distance = planetDistanceMeters(enemy.position, animal);
            if (distance >= closest || !canDetectPlayer(distance,
              THREE.MathUtils.degToRad(planetBearingDegrees(enemy.position, animal)) - enemy.rotation.y,
              lighting.daylight, false, false) || !hasEnemySight(enemy, animalPoint(animal))) continue;
            prey = animal;
            closest = distance;
          }
          if (prey) target = `animal:${prey.id}`;
        }
        enemy.userData.targetKind = target;
        const observed = observedWorkers.find(entry => entry.id === target);
        observation = target === 'player' ? { seen: playerSeen, heard, position: deps.player.position }
          : { seen: Boolean(prey || observed?.seen), heard: false, position: prey ?? observed?.actor.position ?? enemy.position };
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
      const stalking = kind === 'alien' && variant === 'stalker' && (ambush?.phase === 'seeking'
        || (visible && distance > 3.2 && animalAt(enemy.userData.targetKind as AlienTarget)?.behavior === 'rest'));
      const breach = breachForce && (awareness.mode === 'investigating' || visible) && awareness.target
        ? breachAt(enemy, awareness.target, profile.reach) : undefined;
      const intent = breach || (activeBreach && enemy.userData.attackAnimation > 0)
        || (kind === 'alien' && variant !== 'small' && enemy.userData.attackAnimation > 0) ? { movement: 0, attack: false }
        : ambush ? { movement: ambush.phase === 'seeking' && distance > 0.55 ? stalking ? 0.75 : 1 : 0, attack: false }
        : visible && kind === 'alien' && variant !== 'small'
          ? { movement: distance > profile.reach * 0.8 ? stalking ? 0.55 : 1 : 0,
            attack: enemy.userData.attackTimer === 0 && distance <= profile.reach }
        : visible ? (distance >= 18 ? { movement: 1, attack: false } : enemyIntent(kind, distance, enemy.userData.attackTimer === 0))
        : { movement: awareness.mode === 'investigating' || awareness.mode === 'searching' ? (distance > 0.75 ? 1 : 0) : 0, attack: false };
      let walking = 0;
      if (intent.movement === 0 && dt > 0) {
        const ground = deps.world.heightAt(enemy.position.x, enemy.position.z);
        if (!Number.isFinite(ground)) deps.reportCollisionUnavailable('unavailable');
        else {
          const result = deps.wildlifeCollision.moveBody({
            body: { id: `enemy:${enemy.id}`, pose: { position: enemy.position, bottomY: enemy.position.y },
              radius, height },
            to: { position: enemy.position, bottomY: enemy.position.y }, dt, recoveryDistance: dt * profile.speed,
            canOccupy: point => {
              const nextGround = deps.world.heightAt(point.x, point.z);
              const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
              return Number.isFinite(nextGround) && Math.abs(nextGround - ground) < 0.2
                && (ground <= -0.5 ? nextGround >= ground - 1e-5 : nextGround > -0.5)
                && !(station && serviceStationWall(point.x, point.z, station, radius));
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
            bottomY: enemy.position.y }, radius, height };
          const result = deps.wildlifeCollision.moveBody({ body, to: { position: next, bottomY: nextGround }, dt, detour: true,
            canOccupy: point => {
              const ground = deps.world.heightAt(point.x, point.z);
              const stationAtPoint = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
              return ground > -0.5 && Math.abs(ground - enemy.position.y) < 0.2
                && !(stationAtPoint && serviceStationWall(point.x, point.z, stationAtPoint, radius));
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
        const facing = breach ? planetBearingDegrees(enemy.position, breach.contact)
          : ambush?.phase === 'waiting' ? planetBearingDegrees(enemy.position, ambush.watch) : bearing;
        enemy.rotation.y = dampAngle(enemy.rotation.y, THREE.MathUtils.degToRad(facing), 8, dt);
        const target = kind === 'alien' ? enemy.userData.targetKind as AlienTarget : 'player';
        const targetedWorker = workers.find(entry => entry.state.id === target);
        const prey = animalAt(target);
        const targetPosition = target === 'player' ? deps.player.position : targetedWorker?.actor.position ?? prey;
        const targetDistance = target === 'player' ? deps.worldDistance(enemy.position, deps.player.position)
          : targetedWorker ? deps.worldDistance(enemy.position, targetedWorker.actor.position)
            : prey ? planetDistanceMeters(enemy.position, prey) : Infinity;
        const targetPoint = target === 'player' ? deps.playerDetectionPoint() : targetedWorker ? pointFor(targetedWorker) : prey ? animalPoint(prey) : null;
        if (breach && awareness.target && enemy.userData.attackTimer === 0) {
          enemy.userData.attackTimer = profile.cooldown;
          enemy.userData.attackAnimation = alien.duration;
          enemy.userData.breach = { blocker: breach.blocker, destination: { ...awareness.target } };
        } else if (intent.attack && targetPosition && targetPoint && targetDistance <= profile.reach && canDetectPlayer(targetDistance,
          THREE.MathUtils.degToRad(planetBearingDegrees(enemy.position, targetPosition)) - enemy.rotation.y,
          lighting.daylight, target === 'player' && playerLit, target === 'player' && deps.prone) && hasEnemySight(enemy, targetPoint)) {
          enemy.userData.attackTimer = profile.cooldown;
          enemy.userData.attackAnimation = alien.duration;
          enemy.userData.attackTarget = target;
          if (profile.ranged) deps.spawnEnemyProjectile(enemy, profile.damage);
          else if (kind !== 'alien') deps.damagePlayer(profile.damage, `${kind} hit you!`);
        }
      }
      const hurt = enemy.userData.hurtAnimation as number;
      const attack = enemy.userData.attackAnimation as number;
      if (kind === 'alien') {
        if (!updateAuthoredAlien(enemy, dt, walking > 0, attack > 0, {
          variant, duration: alien.duration, attack, hurt, stalking, concealed: variant === 'stalker' && ambush?.phase === 'waiting',
        })) {
          animateSmallAlien(enemy, elapsed * 0.001, walking, attack > 0);
        }
      }
      else deps.animateCharacter(enemy, dt, walking, kind === 'nightcreature', hurt > 0 ? 'hurt' : attack > 0 ? 'attack' : undefined, false, hurt || attack);
    });
  }

  return { updateEnemies };
}
