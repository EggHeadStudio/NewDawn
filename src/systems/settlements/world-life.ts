import { pieceCosts, type StructuralPiece } from '../../construction';
import type { MapMarker } from '../../geography';
import { movePlanetPosition, PLANET_HEIGHT, PLANET_WIDTH, planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { inWildlifeHabitat, isWildlifeSpecies, isWildlifeState, wildlifeMaxHealth, type AnimalState, type Species } from '../../wildlife';
import { biomeAt, seededNoise, type Biome } from '../../world';
import { npcHomePlan } from '../npc/home-plan';
import type { AdditionalWorkerState } from '../npc/workers';
import { MAX_WILDLIFE } from '../wildlife/breeding';
import { atlasSettlementSites, lifeRegion, nearbyLifeRegions, settlementSite, SETTLEMENT_CELL_METERS,
  type LifePoint, type LifeRegion, type SettlementSite } from './world-sites';

export const MAX_LIFE_ENCOUNTERS = 256;
export const MAX_WORLD_SETTLEMENTS = 16;
const WILDLIFE_CELL_METERS = 192;
const WILDLIFE_COHORT = 5;
const POLAR_COHORT = 3;
const REGIONAL_SPECIES: Record<Biome, readonly Species[]> = {
  grass: ['rabbit', 'deer', 'bird', 'sheep', 'horse', 'cow', 'snake'],
  forest: ['deer', 'squirrel', 'rabbit', 'bird', 'moose', 'fox'],
  rock: ['fox', 'fox', 'wolf'],
  desert: ['snake'],
  snow: ['reindeer'],
  beach: ['bird', 'snake'],
  ocean: [],
};
const REGIONAL_PREDATORS: Partial<Record<Biome, readonly Species[]>> = {
  forest: ['wolf', 'bear'],
  grass: ['wolf', 'fox'],
  rock: ['bear', 'wolf'],
};
interface Encounter { id: string; animals: AnimalState[] }
export interface WorldLifeState {
  encounters: Encounter[];
  settlements: SettlementSite[];
  /** Existing breeding serials remain unique even when their earlier cohorts are dormant/extinct. */
  birthSerials?: Partial<Record<Species, number>>;
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function isWorldLifeState(value: unknown): value is WorldLifeState {
  if (!object(value) || !Array.isArray(value.encounters) || value.encounters.length > MAX_LIFE_ENCOUNTERS
    || !Array.isArray(value.settlements) || value.settlements.length > MAX_WORLD_SETTLEMENTS) return false;
  if (value.birthSerials !== undefined && (!object(value.birthSerials)
    || !Object.entries(value.birthSerials).every(([species, n]) => isWildlifeSpecies(species)
      && typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1_000_000))) return false;
  const ids = new Set<string>(), animalIds = new Set<string>();
  return value.encounters.every(e => {
    if (!object(e) || typeof e.id !== 'string' || !/^wildlife:\d+:\d+$/.test(e.id) || ids.has(e.id)
      || e.id.length > 64 || !isWildlifeState(e.animals)) return false;
    ids.add(e.id);
    return e.animals.every(a => { if (animalIds.has(a.id)) return false; animalIds.add(a.id); return true; });
  }) && value.settlements.every(s => {
    if (!object(s) || typeof s.id !== 'string' || ids.has(s.id)
      || ![s.x, s.z, s.y, s.index].every(n => typeof n === 'number' && Number.isFinite(n))) return false;
    const region = lifeRegion(s as unknown as LifePoint, SETTLEMENT_CELL_METERS);
    if (s.id !== `settlement:${region.key}` || s.index !== region.index || Number(s.y) <= 0.6 || Number(s.y) > 9990
      || Math.abs(Number(s.x)) > PLANET_WIDTH / 2 || Math.abs(Number(s.z)) > PLANET_WIDTH / 4
      || Number(s.x) % 2 !== 0 || Number(s.z) % 2 !== 0) return false;
    ids.add(s.id);
    return true;
  });
}
/** Finite founding supplies pay a monotonically completed plan, not an unloaded economy tick. */
export function abstractSettlement(seed: number, site: SettlementSite, day: number) {
  const id = `settler-${site.index}` as const;
  const plan = npcHomePlan(id, site);
  const initialStage = 5 + Math.floor(seededNoise(site.index, 93, seed) * 4);
  const stage = Math.min(plan.length, initialStage + Math.floor(Math.max(0, day - 1) / 2));
  const remainingWood = plan.slice(stage).reduce((sum, p) => sum + (pieceCosts[p.kind].wood ?? 0), 0);
  const worker: AdditionalWorkerState = { id, name: `Resident ${site.index}`, appearanceSeed: (site.index ^ seed) >>> 0,
    x: site.x, z: site.z + 3, y: site.y, hunger: 100, thirst: 100, carrying: 0, activity: 'resting',
    inventory: { food: 2, water: 2, wood: remainingWood, glass: stage < 8 ? 1 : 0 }, equipment: { saw: true },
    homeBuild: { version: 1, site: { x: site.x, y: site.y, z: site.z }, stage, workSeconds: 0 } };
  return { worker, pieces: plan.slice(0, stage), stage, remainingWood };
}
export function regionalWildlife(seed: number, region: LifeRegion, heightAt: (x: number, z: number) => number,
  canOccupy: (animal: AnimalState) => boolean = () => true,
  { available = WILDLIFE_COHORT, approach, habitatAt = (x, z) => biomeAt(x, z, seed) }:
  { available?: number; approach?: LifePoint; habitatAt?: (x: number, z: number) => ReturnType<typeof biomeAt> } = {}) {
  const animals: AnimalState[] = [];
  const predator = seededNoise(region.index, 913, seed) < 0.26;
  const polar = Math.abs(region.anchor.z) >= PLANET_HEIGHT * 0.36;
  const cohort = polar ? POLAR_COHORT : WILDLIFE_COHORT;
  const local = !polar && approach && lifeRegion(approach, WILDLIFE_CELL_METERS).key === region.key ? approach : undefined;
  for (let slot = 0; slot < cohort && animals.length < available; slot++) {
    for (let attempt = 0; attempt < 16; attempt++) {
      const bearing = seededNoise(region.index + slot, attempt, seed) * 360;
      const focus = local && attempt % 2 === 0;
      const point = focus ? movePlanetPosition(local, bearing, 25 + attempt * 2)
        : movePlanetPosition(region.anchor, bearing, 12 + attempt * 4);
      if (focus && lifeRegion(point, WILDLIFE_CELL_METERS).key !== region.key) continue;
      const height = heightAt(point.x, point.z);
      if (!Number.isFinite(height) || height <= 0.6
        || animals.some(a => planetDistanceMeters(a, point) < 3)) continue;
      const biome = habitatAt(point.x, point.z);
      const pool = (slot === WILDLIFE_COHORT - 1 && predator ? REGIONAL_PREDATORS[biome] : undefined)
        ?? REGIONAL_SPECIES[biome];
      const kind = pool[Math.floor(seededNoise(region.index + slot, attempt + 1201, seed) * pool.length)];
      if (!kind || !inWildlifeHabitat(kind, biome)) continue;
      const animal: AnimalState = { id: `${kind}-${region.index % 10000}-site-${region.key}:${slot}`, species: kind,
        x: point.x, z: point.z, homeX: point.x, homeZ: point.z,
        geographic: planetPositionToGeographic(point.x, point.z, height),
        health: wildlifeMaxHealth(kind), heading: slot, behavior: 'wander', decisionTimer: 1, attackTimer: 0, decisions: 0 };
      // Obstruction is a failed candidate, not an exhausted regional population.
      if (!canOccupy(animal)) continue;
      animals.push(animal);
      break;
    }
  }
  return animals;
}
interface Dependencies {
  seed(): number;
  day(): number;
  player(): LifePoint;
  animals(): AnimalState[];
  heightAt(x: number, z: number): number;
  habitatAt?(x: number, z: number): ReturnType<typeof biomeAt>;
  siteTerrainClear?(site: SettlementSite): boolean;
  canOccupy(animal: AnimalState): boolean;
  /** Full live reservation query, before any founding resources or pieces are transferred. */
  siteClear(site: SettlementSite, worker: AdditionalWorkerState, pieces: StructuralPiece[]): boolean;
  install(worker: AdditionalWorkerState, pieces: StructuralPiece[]): boolean;
  changed(): void;
  full(): void;
}
export function createWorldLife(deps: Dependencies) {
  let state: WorldLifeState = { encounters: [], settlements: [] };
  let active = new Map<string, Set<string>>();
  let wildlifeQueue: LifeRegion[] = [], settlementQueue: LifeRegion[] = [];
  let scanned: LifePoint | undefined;
  let elapsed = 0, warned = false;
  let atlas: SettlementSite[] | undefined;
  const encounterAt = (id: string) => state.encounters.find(e => e.id === id);
  const siteAt = (region: LifeRegion) => settlementSite(deps.seed(), region, deps.heightAt, deps.habitatAt, deps.siteTerrainClear);
  function rememberBirths() {
    for (const animal of deps.animals()) {
      if (animal.birthSerial === undefined) continue;
      state.birthSerials ??= {};
      state.birthSerials[animal.species] = Math.max(state.birthSerials[animal.species] ?? 0, animal.birthSerial);
    }
  }
  function adoptYoung() {
    const assigned = new Set([...active.values()].flatMap(ids => [...ids]));
    for (const animal of deps.animals()) {
      if (assigned.has(animal.id) || animal.juvenileAge === undefined) continue;
      const family = [...active].find(([, ids]) => deps.animals().some(parent => ids.has(parent.id)
        && parent.species === animal.species && (parent.homeX === animal.homeX && parent.homeZ === animal.homeZ
          || animal.juvenileAge === 0 && (animal.species === 'sheep' || animal.species === 'cow')
            && planetDistanceMeters(parent, animal) < 6)));
      if (family) { family[1].add(animal.id); assigned.add(animal.id); }
    }
  }
  function sync() {
    rememberBirths();
    adoptYoung();
    for (const [id, ids] of active) encounterAt(id)!.animals = deps.animals().filter(a => ids.has(a.id)).map(a => structuredClone(a));
  }
  function limit() { if (!warned) { warned = true; deps.full(); } }
  function update(dt: number) {
    elapsed += dt;
    if (elapsed < 1) return;
    elapsed = 0;
    const player = deps.player(), animals = deps.animals();
    rememberBirths();
    adoptYoung();
    let changed = false;
    // Tombstones (including an empty encounter) remain; never refill on revisit.
    for (const [id, ids] of active) {
      const live = animals.filter(a => ids.has(a.id));
      if (live.some(a => a.horseOwner || (a.horseTrust ?? 0) > 0 || planetDistanceMeters(a, player) < 300)) continue;
      encounterAt(id)!.animals = structuredClone(live);
      for (let i = animals.length - 1; i >= 0; i--) if (ids.has(animals[i].id)) animals.splice(i, 1);
      active.delete(id);
      changed = true;
    }
    if (!scanned || planetDistanceMeters(player, scanned) > 64) {
      scanned = { ...player };
      wildlifeQueue = nearbyLifeRegions(player, WILDLIFE_CELL_METERS);
      settlementQueue = nearbyLifeRegions(player, SETTLEMENT_CELL_METERS);
    }
    const region = animals.length < MAX_WILDLIFE ? wildlifeQueue.shift() : undefined;
    if (region) {
      const id = `wildlife:${region.key}`;
      if (!active.has(id)) {
        let encounter = encounterAt(id);
        if (!encounter) {
          if (state.encounters.length >= MAX_LIFE_ENCOUNTERS) limit();
          else {
            const candidates = regionalWildlife(deps.seed(), region, deps.heightAt, a =>
              planetDistanceMeters(a, player) > (a.species === 'bear' || a.species === 'wolf' ? 24 : 9) && deps.canOccupy(a),
            { available: MAX_WILDLIFE - animals.length, approach: player, habitatAt: deps.habitatAt });
            // Unusable ocean/obstructed cells are not extinct populations.
            if (candidates.length) {
              encounter = { id, animals: candidates };
              state.encounters.push(encounter);
              changed = true;
            }
          }
        }
        if (encounter) {
          const restored = structuredClone(encounter.animals).filter(a => !animals.some(b => b.id === a.id));
          if (animals.length + restored.length <= MAX_WILDLIFE) {
            for (const animal of restored) {
              const serial = state.birthSerials?.[animal.species];
              if (serial !== undefined) animal.birthSerial = Math.max(animal.birthSerial ?? 0, serial);
            }
            animals.push(...restored);
            active.set(id, new Set(restored.map(a => a.id)));
          }
        }
      }
    }
    const candidate = settlementQueue.shift();
    if (candidate) {
      const id = `settlement:${candidate.key}`;
      if (!state.settlements.some(s => s.id === id)) {
        const site = atlas?.find(s => s.id === id) ?? siteAt(candidate);
        if (site && planetDistanceMeters(site, player) < 100) {
          if (state.settlements.length >= MAX_WORLD_SETTLEMENTS) limit();
          else {
            const macro = abstractSettlement(deps.seed(), site, deps.day());
            if (deps.siteClear(site, macro.worker, macro.pieces) && deps.install(macro.worker, macro.pieces)) {
              state.settlements.push(site); changed = true;
            } else if (deps.siteTerrainClear) settlementQueue.push(candidate);
          }
        }
      }
    }
    if (changed) deps.changed();
  }
  return {
    update,
    snapshot() { sync(); return structuredClone(state); },
    restore(saved?: WorldLifeState) {
      state = structuredClone(saved ?? { encounters: [], settlements: [] });
      // The ordinary wildlife save contains the active subset; do not install it twice.
      active = new Map();
      for (const e of state.encounters) {
        const ids = new Set(e.animals.map(a => a.id).filter(id => deps.animals().some(a => a.id === id)));
        if (ids.size) active.set(e.id, ids);
      }
      scanned = undefined; wildlifeQueue = []; settlementQueue = []; elapsed = 0; warned = false; atlas = undefined;
    },
    markers(): MapMarker[] {
      atlas ??= atlasSettlementSites(deps.seed(), deps.heightAt, deps.habitatAt, deps.siteTerrainClear);
      const nearby = nearbyLifeRegions(deps.player(), SETTLEMENT_CELL_METERS)
        .flatMap(r => { const s = siteAt(r); return s ? [s] : []; });
      return [...new Map([...nearby, ...atlas, ...state.settlements].map(site => [site.id, site])).values()].map(site => {
        const live = state.settlements.some(s => s.id === site.id);
        return { id: site.id, name: `Hamlet ${site.index} (${live ? 'encountered' : `${abstractSettlement(deps.seed(), site, deps.day()).stage}/8 built`})`,
          ...planetPositionToGeographic(site.x, site.z, site.y), kind: 'settlement' };
      });
    },
  };
}
