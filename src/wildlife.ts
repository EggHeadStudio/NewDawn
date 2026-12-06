import { biomeAt, seededNoise, terrainHeight } from './world';
import { geographicBearing, geographicDistanceMeters, type GeographicPosition } from './geography';
import { movePlanetPosition, planetDistanceMeters, planetPositionToGeographic, PLANET_WIDTH } from './planet';
import type { CollisionBody, WildlifeCollision } from './wildlife-collision';
import { playerStartlesWildlife, type PlayerWildlifeMotion } from './systems/wildlife/startle';
import { wildlifeRestPeriod } from './systems/wildlife/activity-clock';
import { advanceCarcasses, CARCASS_LIFETIME_SECONDS, makeCarcass } from './systems/wildlife/carcass';
import { groupMembers, groupMovement, isHerdSpecies, seasonalForageTarget } from './systems/wildlife/herding';
import type { WildlifeEnvironment } from './systems/wildlife/environment';
import { consumeCarcass, scavengingTarget } from './systems/wildlife/scavenging';
import { MAX_WILDLIFE } from './systems/wildlife/breeding';
import { animalBreedingSeconds, animalMaturitySeconds, supportsAnimalGrowth } from './systems/wildlife/life-cycle';
import { validHorseTraining, type HorseTraining } from './systems/wildlife/riding';
import { advanceWildlifeHunger, graze, mayGraze, validWildlifeNutrition, wildlifeNeedsFood, type WildlifeNutrition } from './systems/wildlife/nutrition';
import { isAnimalCorpsePhysics, supportsAnimalCorpse, type AnimalCorpsePhysics } from './systems/wildlife/animal-corpse-state';

export type Species = 'deer' | 'rabbit' | 'wolf' | 'bird' | 'bear' | 'snake' | 'squirrel' | 'reindeer' | 'moose' | 'cow' | 'sheep' | 'fox' | 'horse';
export type AnimalBehavior = 'wander' | 'rest' | 'flee' | 'chase' | 'fly';
type PredatorSpecies = Extract<Species, 'wolf' | 'fox' | 'bear'>;
export interface AnimalState extends HorseTraining, WildlifeNutrition {
  id: string;
  species: Species;
  x: number;
  z: number;
  geographic?: GeographicPosition;
  homeX: number;
  homeZ: number;
  heading: number;
  health: number;
  carcassAge?: number;
  corpsePhysics?: AnimalCorpsePhysics;
  juvenileAge?: number;
  breedingProgress?: number;
  /** Optional, checked additions: old records remain valid. */
  activity?: 'home' | 'sleep' | 'feed';
  sex?: 'female' | 'male';
  birthSerial?: number;
  behavior: AnimalBehavior;
  decisionTimer: number;
  attackTimer: number;
  decisions: number;
}
type ActorPosition = { x: number; z: number; geographic?: GeographicPosition };

export function isPredator(species: Species): species is PredatorSpecies {
  return species === 'wolf' || species === 'fox' || species === 'bear';
}

export interface WildlifePerson {
  body: CollisionBody;
  alive(): boolean;
  hit(damage: number, predator: AnimalState): void;
}

function geographicPosition(position: ActorPosition) {
  return position.geographic ?? planetPositionToGeographic(position.x, position.z);
}

function distanceBetween(a: ActorPosition, b: ActorPosition) {
  return geographicDistanceMeters(geographicPosition(a), geographicPosition(b));
}

function bearingBetween(a: ActorPosition, b: ActorPosition) {
  return geographicBearing(geographicPosition(a), geographicPosition(b));
}

const speciesCounts: Array<[Species, number]> = [
  ['deer', 3], ['rabbit', 4], ['wolf', 2], ['bird', 3],
  ['bear', 1], ['snake', 2], ['squirrel', 3], ['reindeer', 2],
  ['moose', 1], ['cow', 2], ['sheep', 3], ['fox', 2],
  ['horse', 2],
];
const maxHealth: Record<Species, number> = {
  deer: 3, rabbit: 1, wolf: 3, bird: 1, bear: 6, snake: 1,
  squirrel: 1, reindeer: 3, moose: 5, cow: 4, sheep: 3, fox: 2, horse: 5,
};
const speeds: Record<Species, number> = {
  deer: 2.4, rabbit: 3, wolf: 2.8, bird: 2.5, bear: 1.8,
  snake: 1.2, squirrel: 3.4, reindeer: 2.7, moose: 2.1,
  cow: 2.6, sheep: 1.2, fox: 3.1, horse: 7,
};
const FLEE_CLEARANCE_SECONDS = 2;

export function inWildlifeHabitat(species: Species, biome: ReturnType<typeof biomeAt>) {
  if (species === 'wolf' || species === 'fox') return biome === 'forest' || biome === 'grass' || biome === 'rock';
  if (species === 'bear') return biome === 'forest' || biome === 'rock';
  if (species === 'snake') return biome === 'grass' || biome === 'desert' || biome === 'beach';
  if (species === 'squirrel') return biome === 'forest';
  if (species === 'reindeer' || species === 'moose') return biome === 'forest' || biome === 'snow';
  if (species === 'cow' || species === 'sheep' || species === 'horse') return biome === 'grass';
  if (species === 'deer') return biome === 'forest' || biome === 'grass';
  return biome === 'forest' || biome === 'grass' || (species === 'bird' && biome === 'beach');
}
/** Compatibility name for session/reproduction callers. */
export const inHabitat = inWildlifeHabitat;

export function wildlifeMaxHealth(species: Species) { return maxHealth[species]; }

export function wildlifeMovementSpeed(species: Species, behavior: AnimalBehavior, followingGroup = false) {
  if (behavior === 'rest') return 0;
  if (species === 'horse') return behavior === 'wander' ? followingGroup ? 3.5 : 1.5 : 7;
  return speeds[species] * (followingGroup ? 0.65 : behavior === 'wander' ? 0.35 : 1);
}

export function createWildlife(seed: number, spawn: { x: number; z: number },
  heightAt = (x: number, z: number) => terrainHeight(x, z, seed),
  habitatAt = (x: number, z: number) => biomeAt(x, z, seed)): AnimalState[] {
  const animals: AnimalState[] = [];
  for (const [species, count] of speciesCounts) {
    for (let index = 0; index < count; index++) {
      const leader = isHerdSpecies(species) || species === 'bird' ? animals.find(animal => animal.species === species) : undefined;
      for (let attempt = 0; attempt < 160; attempt++) {
        const n = index * 173 + attempt;
        const speciesOffset = speciesCounts.findIndex(entry => entry[0] === species) * 311;
        const angle = seededNoise(n + speciesOffset, 40, seed) * Math.PI * 2;
        const distance = 4 + seededNoise(n + speciesOffset, 50, seed) * 5;
        const grouped = leader && attempt < 128;
        const point = grouped ? movePlanetPosition(leader, angle * 180 / Math.PI, distance)
          : movePlanetPosition(spawn, angle * 180 / Math.PI, 6 + seededNoise(n + speciesOffset, 10, seed) * 50);
        const { x, z } = point;
        const height = heightAt(x, z);
        if (height < 0.6 || !inWildlifeHabitat(species, habitatAt(x, z))) continue;
        if (planetDistanceMeters({ x, z }, spawn) < (species === 'wolf' ? 14 : 6)) continue;
        if ((grouped || species === 'horse') && animals.some(animal =>
          planetDistanceMeters({ x, z }, animal) < (species === 'horse' ? 2.8 : 1.5))) continue;
        animals.push({
          id: `${species}-${index}`, species, x, z, geographic: planetPositionToGeographic(x, z, height),
          homeX: x, homeZ: z,
          heading: seededNoise(n, 30, seed) * Math.PI * 2,
          health: maxHealth[species], behavior: 'wander', decisionTimer: 1, attackTimer: 0, decisions: 0,
        });
        break;
      }
    }
  }
  return animals;
}

export function isWildlifeState(value: unknown): value is AnimalState[] {
  if (!Array.isArray(value) || value.length > MAX_WILDLIFE) return false;
  const ids = new Set<string>();
  return value.every(item => {
    if (!record(item)) return false;
    if (!validHorseTraining(item)) return false;
    if (!validWildlifeNutrition(item)) return false;
    if (item.corpsePhysics !== undefined && (item.health !== 0 || !supportsAnimalCorpse(String(item.species))
      || !isAnimalCorpsePhysics(item.corpsePhysics)
      || (item.species === 'bird' || item.species === 'snake'
        ? item.corpsePhysics.version !== 2 || item.corpsePhysics.topology !== item.species
        : item.corpsePhysics.version !== 1))) return false;
    const { species, id, behavior, x, z, homeX, homeZ, heading, health, decisionTimer, attackTimer, decisions,
      juvenileAge, breedingProgress, carcassAge, activity, sex, birthSerial } = item;
    if (!isWildlifeSpecies(species) || typeof id !== 'string' || !new RegExp(`^${species}-[0-9]+(?:-site-[0-9]+:[0-9]+:[0-4])?$`).test(id)
      || !Number.isSafeInteger(Number(id.split('-')[1])) || ids.has(id)
      || typeof behavior !== 'string' || !['wander', 'rest', 'flee', 'chase', 'fly'].includes(behavior)) return false;
    ids.add(id);
    if (activity !== undefined && (typeof activity !== 'string' || !['home', 'sleep', 'feed'].includes(activity))) return false;
    if (sex !== undefined && sex !== 'female' && sex !== 'male') return false;
    if (birthSerial !== undefined && (!finite(birthSerial) || !Number.isSafeInteger(birthSerial)
      || birthSerial < 0 || birthSerial > 1_000_000)) return false;
    if (!finite(x) || !finite(z) || !finite(homeX) || !finite(homeZ) || !finite(heading)
      || !finite(health) || !finite(decisionTimer) || !finite(attackTimer) || !finite(decisions)) return false;
    if ((juvenileAge !== undefined || breedingProgress !== undefined) && !supportsAnimalGrowth(species)) return false;
    if (juvenileAge !== undefined && (!finite(juvenileAge) || juvenileAge < 0 || juvenileAge >= animalMaturitySeconds(species))) return false;
    if (breedingProgress !== undefined && (!finite(breedingProgress) || breedingProgress < 0 || breedingProgress > animalBreedingSeconds(species))) return false;
    if (item.geographic !== undefined) {
      if (!record(item.geographic)) return false;
      const { planetId, latitude, longitude, altitude, regionId } = item.geographic;
      if (planetId !== 'new-dawn-earth' || !finite(latitude) || latitude < -90 || latitude > 90
        || !finite(longitude) || longitude < -180 || longitude >= 180 || !finite(altitude) || Math.abs(altitude) > 10000
        || typeof regionId !== 'string' || regionId.length === 0 || regionId.length > 64) return false;
      const geographic: GeographicPosition = { planetId, latitude, longitude, altitude, regionId };
      if (geographicDistanceMeters(geographic, planetPositionToGeographic(x, z)) >= 1) return false;
    }
    return Math.abs(x) <= PLANET_WIDTH * 2 && Math.abs(z) <= PLANET_WIDTH * 2
      && Math.abs(homeX) <= PLANET_WIDTH * 2 && Math.abs(homeZ) <= PLANET_WIDTH * 2
      && (health > 0 && health <= maxHealth[species] && carcassAge === undefined
        || health === 0 && finite(carcassAge) && carcassAge >= 0 && carcassAge < CARCASS_LIFETIME_SECONDS)
      && decisionTimer >= 0 && attackTimer >= 0 && Number.isSafeInteger(decisions) && decisions >= 0;
  });
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
export function isWildlifeSpecies(value: unknown): value is Species {
  return typeof value === 'string' && speciesCounts.some(([species]) => species === value);
}

export function updateWildlife(
  animals: AnimalState[], dt: number, seed: number, player: ActorPosition,
  heightAt: (x: number, z: number) => number,
  damagePlayer: (damage: number, predator: PredatorSpecies) => void,
  move: typeof movePlanetPosition = movePlanetPosition,
  collision?: WildlifeCollision,
  playerMotion?: PlayerWildlifeMotion,
  gameMinutes?: number,
  onPreyHit?: (prey: AnimalState) => void,
  people: readonly WildlifePerson[] = [],
  environment?: WildlifeEnvironment,
  carcassTimeScale = 1,
  controlledAnimalId?: string,
  habitatAt = (x: number, z: number) => biomeAt(x, z, seed),
) {
  if (!Number.isFinite(dt) || dt < 0) return;
  const snapshot = animals.map(animal => ({ ...animal }));
  for (const animal of animals) {
    if (animal.health <= 0) continue;
    advanceWildlifeHunger(animal, dt);
    if (animal.species === 'horse' && animal.horseFeedCooldown !== undefined) {
      animal.horseFeedCooldown = Math.max(0, animal.horseFeedCooldown - dt);
    }
    if (animal.id === controlledAnimalId) continue;
    const previousHeading = animal.heading;
    const wasFeeding = animal.activity === 'feed';
    delete animal.activity;
    animal.geographic ??= planetPositionToGeographic(animal.x, animal.z);
    animal.attackTimer = Math.max(0, animal.attackTimer - dt);
    animal.decisionTimer = Math.max(0, animal.decisionTimer - dt);
    const playerDistance = distanceBetween(player, animal);
    let target: ActorPosition | undefined;
    let flee = false;
    let herding = false;
    let movementLimit = Infinity;
    const restPeriod = wildlifeRestPeriod(animal, gameMinutes, seed);
    if (isPredator(animal.species)) {
      const prey = animals.filter(other => other.health > 0 && (
        animal.species === 'bear' ? ['deer', 'rabbit', 'sheep', 'squirrel'].includes(other.species)
          : ['deer', 'rabbit', 'sheep', 'squirrel'].includes(other.species)))
        .sort((a, b) => distanceBetween(animal, a) - distanceBetween(animal, b))[0];
      const preyDistance = prey ? distanceBetween(animal, prey) : Infinity;
      const person = people.filter(candidate => candidate.alive()
        && distanceBetween(animal, candidate.body.pose.position) < 7)
        .sort((a, b) => distanceBetween(animal, a.body.pose.position) - distanceBetween(animal, b.body.pose.position))[0];
      const personDistance = person ? distanceBetween(animal, person.body.pose.position) : Infinity;
      if (playerDistance < 7) target = player;
      else if (person && (personDistance <= preyDistance || preyDistance >= 9)) target = person.body.pose.position;
      else if (prey && preyDistance < 9 && distanceBetween(animal, { x: animal.homeX, z: animal.homeZ }) < 18) target = prey;
      if (target) {
        animal.behavior = 'chase';
        const distance = distanceBetween(animal, target);
        const attackReach = animal.species === 'bear' ? 1.5 : 1.1;
        let separation = animal.species === 'bear' ? 1.3 : 0.9;
        let attackAllowed = animal.attackTimer === 0 && distance < attackReach;
        if (collision) {
          const attackerBody = collision.animalBody(animal);
          const targetBody = target === player ? collision.playerBody()
            : person && target === person.body.pose.position ? person.body : collision.animalBody(prey!);
          separation = Math.max(separation, attackerBody.radius + targetBody.radius + 0.01);
          attackAllowed = animal.attackTimer === 0 && collision.canAttack(attackerBody, targetBody, attackReach).allowed;
        }
        movementLimit = Math.max(0, distance - separation);
        if (attackAllowed) {
          if (target === player) damagePlayer(8, animal.species);
          else if (person && target === person.body.pose.position) person.hit(8, animal);
          else if (prey) {
            prey.health -= 1;
            onPreyHit?.(prey);
            if (prey.health <= 0) makeCarcass(prey);
          }
          animal.attackTimer = 2;
        }
      } else {
        const carcass = distanceBetween(animal, { x: animal.homeX, z: animal.homeZ }) < 18
          ? scavengingTarget(animal, animals, maxHealth[animal.species], wasFeeding) : undefined;
        if (carcass) {
          target = carcass;
          animal.behavior = 'chase';
          const distance = distanceBetween(animal, carcass);
          const reach = animal.species === 'bear' ? 1.5 : 1.1;
          const canFeed = collision
            ? collision.canAttack(collision.animalBody(animal), collision.animalBody(carcass), reach).allowed
            : distance < reach;
          movementLimit = Math.max(0, distance - (animal.species === 'bear' ? 1.3 : 0.9));
          if (canFeed) {
            animal.behavior = 'rest';
            animal.activity = 'feed';
            consumeCarcass(animal, carcass, maxHealth[animal.species], dt);
          }
        } else if (!restPeriod && distanceBetween(animal, { x: animal.homeX, z: animal.homeZ }) > 12) {
          target = { x: animal.homeX, z: animal.homeZ };
          if (animal.behavior === 'rest') animal.behavior = 'wander';
        }
      }
    } else {
      const members = groupMembers(animal, snapshot);
      const threat = snapshot.find(other => isPredator(other.species) && other.health > 0
        && (distanceBetween(other, animal) < 5 || members.some(member => distanceBetween(other, member) < 5)));
      const familiarHorse = animal.species === 'horse' && (animal.horseTrust ?? 0) > 0;
      const startled = !familiarHorse && (playerStartlesWildlife(playerDistance, playerMotion)
        || members.some(member => playerStartlesWildlife(distanceBetween(player, member), playerMotion)));
      if (startled || threat) {
        target = startled ? player : threat;
        flee = true;
        animal.behavior = animal.species === 'bird' ? 'fly' : 'flee';
        // Existing checked/saved timer also bounds a brief escape after losing
        // contact. Do not retain an arbitrary old rest timer (possibly 60 s).
        animal.decisionTimer = FLEE_CLEARANCE_SECONDS;
      } else if (animal.behavior === 'flee' && animal.decisionTimer > 0) {
        // Legacy fleeing saves may still carry an unrelated long rest timer.
        animal.decisionTimer = Math.min(animal.decisionTimer, FLEE_CLEARANCE_SECONDS);
        // Continue along the accepted escape bearing before resuming cohesion,
        // seasonal feeding or home-directed sleep. No stale threat references.
        target = movePlanetPosition(animal, animal.heading * 180 / Math.PI, 1, animal.geographic);
      } else if ((!restPeriod || (animal.hunger ?? 0) >= 0.8) && (wildlifeNeedsFood(animal) || wasFeeding && (animal.hunger ?? 0) > 0.05)
        && mayGraze(animal.species, habitatAt(animal.x, animal.z), environment)
        && heightAt(animal.x, animal.z) > 0.1) {
        graze(animal, dt);
        // Threat and close-group alarm handling above always takes priority.
        // Remain in the herd's current habitat rather than teleporting to food.
      } else if (!restPeriod && !(animal.species === 'horse' && (animal.horseFeedCooldown ?? 0) > 0)) {
        const groupTarget = groupMovement(animal, snapshot) ?? seasonalForageTarget(animal, snapshot, environment);
        if (groupTarget) {
          target = groupTarget;
          herding = true;
          movementLimit = Math.max(0, distanceBetween(animal, groupTarget) - 0.5);
          animal.behavior = animal.species === 'bird' ? 'fly' : 'wander';
        }
      }
    }
    if (!target && animal.activity === 'feed') {
      // Keep the accepted graze while still allowing zero-step collision
      // recovery below; do not let the generic rest clock overwrite feeding.
    } else if (!target && animal.species === 'horse' && (animal.horseFeedCooldown ?? 0) > 0) {
      animal.behavior = 'rest'; animal.activity = 'feed';
    } else if (!target && restPeriod) {
      const home = { x: animal.homeX, z: animal.homeZ };
      const distance = distanceBetween(animal, home);
      if (distance > 0.7) {
        target = home;
        animal.behavior = 'wander';
        animal.activity = 'home';
        movementLimit = Math.max(0, distance - 0.5);
      } else {
        animal.behavior = 'rest';
        animal.activity = 'sleep';
      }
      animal.decisionTimer = 0;
    } else if (!target && animal.decisionTimer === 0) {
      animal.decisions++;
      const n = seededNoise(animal.decisions, animal.homeX + animal.homeZ, seed);
      animal.heading = n * Math.PI * 2;
      animal.behavior = n < 0.25 ? 'rest' : animal.species === 'bird' ? 'fly' : 'wander';
      animal.decisionTimer = 2 + n * 4;
    }
    if (target) {
      animal.heading = bearingBetween(animal, target) * Math.PI / 180 + (flee ? Math.PI : 0);
    }
    const speed = wildlifeMovementSpeed(animal.species, animal.behavior, herding);
    const step = animal.behavior === 'rest' ? 0 : Math.min(speed * dt, movementLimit);
    // A resting or already-at-reach animal can still separate from an old
    // save overlap. No overlap means no movement and no changed behavior.
    if (step > 0 || (collision && dt > 0)) {
      const next = step > 0 ? move(animal, animal.heading * 180 / Math.PI, step, animal.geographic)
        : { x: animal.x, z: animal.z, geographic: animal.geographic };
      if (collision) {
        const home = { x: animal.homeX, z: animal.homeZ };
        const previousHomeDistance = distanceBetween(animal, home);
        const previousGround = heightAt(animal.x, animal.z);
        const result = collision.moveBody({
          body: collision.animalBody(animal.species === 'horse' ? { ...animal, heading: previousHeading } : animal),
          to: collision.animalBody(animal, next).pose,
          dt,
          recoveryDistance: Math.max(speed, 0.4) * dt,
          detour: step > 0,
          canOccupy: point => {
            const homeDistance = distanceBetween(point, home);
            const ground = heightAt(point.x, point.z);
            // Legacy saves may already be outside the home radius or on wet
            // ground; permit non-worsening steps back toward a legal habitat.
            return (previousHomeDistance > 46 ? homeDistance <= previousHomeDistance + 1e-5 : homeDistance <= 46)
              && (previousGround <= 0.1 ? ground >= previousGround - 1e-5 : ground > 0.1);
          },
        });
        if (result.status !== 'incomplete') {
          const position = result.pose.position;
          if (animal.species === 'horse' && result.pose.bearingDegrees !== undefined) {
            animal.heading = result.pose.bearingDegrees * Math.PI / 180;
          } else if (result.travelledM > 1e-5 && result.status !== 'clear') {
            animal.heading = bearingBetween(animal, position) * Math.PI / 180;
          } else if (step > 0 && (result.status === 'blocked' || result.status === 'unresolved') && !target) {
            animal.heading += Math.PI * 0.6;
          }
          animal.x = position.x;
          animal.z = position.z;
          animal.geographic = { ...geographicPosition(position), altitude: heightAt(position.x, position.z) };
        }
      } else if (distanceBetween(next, { x: animal.homeX, z: animal.homeZ }) > 46) {
        animal.heading += Math.PI * 0.6;
      } else if (heightAt(next.x, next.z) > 0.1) {
        animal.x = next.x;
        animal.z = next.z;
        animal.geographic = { ...next.geographic, altitude: heightAt(next.x, next.z) };
      } else animal.heading += Math.PI * 0.6;
    }
  }
  advanceCarcasses(animals, dt * carcassTimeScale);
}
