import { biomeAt, seededNoise, terrainHeight } from './world';
import { geographicBearing, geographicDistanceMeters, type GeographicPosition } from './geography';
import { movePlanetPosition, planetDistanceMeters, planetPositionToGeographic, PLANET_WIDTH } from './planet';
import type { CollisionBody, WildlifeCollision } from './wildlife-collision';
import { playerStartlesWildlife, type PlayerWildlifeMotion } from './systems/wildlife/startle';
import { wildlifeRestPeriod } from './systems/wildlife/activity-clock';
import { advanceCarcasses, CARCASS_LIFETIME_SECONDS, makeCarcass } from './systems/wildlife/carcass';
import { herdLeader, isHerdSpecies } from './systems/wildlife/herding';
import { consumeCarcass, scavengingTarget } from './systems/wildlife/scavenging';
import { LIVESTOCK_BREEDING_SECONDS, LIVESTOCK_MATURITY_SECONDS, MAX_WILDLIFE } from './systems/wildlife/breeding';

export type Species = 'deer' | 'rabbit' | 'wolf' | 'bird' | 'bear' | 'snake' | 'squirrel' | 'reindeer' | 'moose' | 'cow' | 'sheep' | 'fox';
export type AnimalBehavior = 'wander' | 'rest' | 'flee' | 'chase' | 'fly';
type PredatorSpecies = Extract<Species, 'wolf' | 'fox' | 'bear'>;
export interface AnimalState {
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
  juvenileAge?: number;
  breedingProgress?: number;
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
];
const maxHealth: Record<Species, number> = {
  deer: 3, rabbit: 1, wolf: 3, bird: 1, bear: 6, snake: 1,
  squirrel: 1, reindeer: 3, moose: 5, cow: 4, sheep: 3, fox: 2,
};
const speeds: Record<Species, number> = {
  deer: 2.4, rabbit: 3, wolf: 2.8, bird: 2.5, bear: 1.8,
  snake: 1.2, squirrel: 3.4, reindeer: 2.7, moose: 2.1,
  cow: 1.1, sheep: 1.2, fox: 3.1,
};

function inHabitat(species: Species, biome: ReturnType<typeof biomeAt>) {
  if (species === 'wolf' || species === 'fox') return biome === 'forest' || biome === 'grass' || biome === 'rock';
  if (species === 'bear') return biome === 'forest' || biome === 'rock';
  if (species === 'snake') return biome === 'grass' || biome === 'desert' || biome === 'beach';
  if (species === 'squirrel') return biome === 'forest';
  if (species === 'reindeer' || species === 'moose') return biome === 'forest' || biome === 'snow';
  if (species === 'cow' || species === 'sheep') return biome === 'grass';
  if (species === 'deer') return biome === 'forest' || biome === 'grass';
  return biome === 'forest' || biome === 'grass' || (species === 'bird' && biome === 'beach');
}

export function createWildlife(seed: number, spawn: { x: number; z: number }): AnimalState[] {
  const animals: AnimalState[] = [];
  for (const [species, count] of speciesCounts) {
    for (let index = 0; index < count; index++) {
      const leader = isHerdSpecies(species) ? animals.find(animal => animal.species === species) : undefined;
      for (let attempt = 0; attempt < 160; attempt++) {
        const n = index * 173 + attempt;
        const speciesOffset = speciesCounts.findIndex(entry => entry[0] === species) * 311;
        const angle = seededNoise(n + speciesOffset, 40, seed) * Math.PI * 2;
        const distance = 4 + seededNoise(n + speciesOffset, 50, seed) * 5;
        const grouped = leader && attempt < 128;
        const x = Math.round(grouped ? leader.x + Math.sin(angle) * distance : (seededNoise(n + speciesOffset, 10, seed) - 0.5) * 80);
        const z = Math.round(grouped ? leader.z + Math.cos(angle) * distance : (seededNoise(n + speciesOffset, 20, seed) - 0.5) * 80);
        if (terrainHeight(x, z, seed) < 0.6 || !inHabitat(species, biomeAt(x, z, seed))) continue;
        if (planetDistanceMeters({ x, z }, spawn) < (species === 'wolf' ? 14 : 6)) continue;
        if (grouped && animals.some(animal => planetDistanceMeters({ x, z }, animal) < 1.5)) continue;
        animals.push({
          id: `${species}-${index}`, species, x, z, geographic: planetPositionToGeographic(x, z, terrainHeight(x, z, seed)),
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
    if (typeof item !== 'object' || item === null) return false;
    const animal = item as Record<string, unknown>;
    if (typeof animal.species !== 'string' || !speciesCounts.some(([species]) => species === animal.species)
      || typeof animal.id !== 'string' || !new RegExp(`^${animal.species}-[0-9]+$`).test(animal.id) || ids.has(animal.id)
      || typeof animal.behavior !== 'string' || !['wander', 'rest', 'flee', 'chase', 'fly'].includes(animal.behavior)) return false;
    ids.add(animal.id);
    if (!['x', 'z', 'homeX', 'homeZ', 'heading', 'health', 'decisionTimer', 'attackTimer', 'decisions'].every(key => typeof animal[key] === 'number' && Number.isFinite(animal[key]))) return false;
    if ((animal.juvenileAge !== undefined || animal.breedingProgress !== undefined)
      && animal.species !== 'cow' && animal.species !== 'sheep') return false;
    if (animal.juvenileAge !== undefined
      && (typeof animal.juvenileAge !== 'number' || !Number.isFinite(animal.juvenileAge) || animal.juvenileAge < 0 || animal.juvenileAge >= LIVESTOCK_MATURITY_SECONDS)) return false;
    if (animal.breedingProgress !== undefined
      && (typeof animal.breedingProgress !== 'number' || !Number.isFinite(animal.breedingProgress) || animal.breedingProgress < 0 || animal.breedingProgress > LIVESTOCK_BREEDING_SECONDS)) return false;
    const projectedPosition = { x: animal.x as number, z: animal.z as number };
    if (animal.geographic !== undefined) {
      const position = animal.geographic as Partial<GeographicPosition>;
      if (typeof position !== 'object' || position === null || position.planetId !== 'new-dawn-earth'
        || typeof position.latitude !== 'number' || !Number.isFinite(position.latitude) || position.latitude < -90 || position.latitude > 90
        || typeof position.longitude !== 'number' || !Number.isFinite(position.longitude) || position.longitude < -180 || position.longitude >= 180
        || typeof position.altitude !== 'number' || !Number.isFinite(position.altitude) || Math.abs(position.altitude) > 10000
        || typeof position.regionId !== 'string' || position.regionId.length === 0 || position.regionId.length > 64
        || geographicDistanceMeters(position as GeographicPosition, planetPositionToGeographic(projectedPosition.x, projectedPosition.z)) >= 1) return false;
    }
    return Math.abs(animal.x as number) <= PLANET_WIDTH * 2 && Math.abs(animal.z as number) <= PLANET_WIDTH * 2
      && Math.abs(animal.homeX as number) <= PLANET_WIDTH * 2 && Math.abs(animal.homeZ as number) <= PLANET_WIDTH * 2
      && ((animal.health as number) > 0 && (animal.health as number) <= maxHealth[animal.species as Species]
        && animal.carcassAge === undefined
        || animal.health === 0 && typeof animal.carcassAge === 'number' && Number.isFinite(animal.carcassAge)
        && animal.carcassAge >= 0 && animal.carcassAge < CARCASS_LIFETIME_SECONDS)
      && (animal.decisionTimer as number) >= 0 && (animal.attackTimer as number) >= 0
      && Number.isSafeInteger(animal.decisions) && (animal.decisions as number) >= 0;
  });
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
) {
  for (const animal of animals) {
    if (animal.health <= 0) continue;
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
          ? scavengingTarget(animal, animals, maxHealth[animal.species]) : undefined;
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
            consumeCarcass(animal, carcass, maxHealth[animal.species], dt);
          }
        } else if (!restPeriod && distanceBetween(animal, { x: animal.homeX, z: animal.homeZ }) > 12) {
          target = { x: animal.homeX, z: animal.homeZ };
          if (animal.behavior === 'rest') animal.behavior = 'wander';
        }
      }
    } else {
      const threat = animals.find(other => isPredator(other.species) && other.health > 0 && distanceBetween(other, animal) < 5);
      const startled = playerStartlesWildlife(playerDistance, playerMotion);
      if (startled || threat) {
        target = startled ? player : threat;
        flee = true;
        animal.behavior = animal.species === 'bird' ? 'fly' : 'flee';
      } else if (!restPeriod) {
        const leader = herdLeader(animal, animals);
        if (leader) {
          target = leader;
          herding = true;
          movementLimit = Math.max(0, distanceBetween(animal, leader) - 4);
          animal.behavior = 'wander';
        }
      }
    }
    if (!target && restPeriod) {
      animal.behavior = 'rest';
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
    const speed = speeds[animal.species] * (herding ? 0.65 : animal.behavior === 'wander' ? 0.35 : 1);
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
          body: collision.animalBody(animal),
          to: collision.animalBody(animal, next).pose,
          dt,
          recoveryDistance: speed * dt,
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
          if (result.travelledM > 1e-5 && result.status !== 'clear') {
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
  advanceCarcasses(animals, dt);
}
