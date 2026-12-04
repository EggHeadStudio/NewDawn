import { pieceCosts, type StructuralPiece } from '../../construction';
import type { MapMarker } from '../../geography';
import { movePlanetPosition, PLANET_WIDTH, planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { inWildlifeHabitat, isWildlifeSpecies, isWildlifeState, wildlifeMaxHealth, type AnimalState, type Species } from '../../wildlife';
import { biomeAt, seededNoise } from '../../world';
import { npcHomePlan } from '../npc/home-plan';
import type { AdditionalWorkerState } from '../npc/workers';
import { atlasSettlementSites, lifeRegion, nearbyLifeRegions, settlementSite, SETTLEMENT_CELL_METERS,
  type LifePoint, type LifeRegion, type SettlementSite } from './world-sites';

export const MAX_LIFE_ENCOUNTERS = 256;
export const MAX_WORLD_SETTLEMENTS = 16;
const WILDLIFE_CELL_METERS = 192;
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
  canOccupy: (animal: AnimalState) => boolean = () => true) {
  const animals: AnimalState[] = [];
  const species: Species[] = ['deer', 'rabbit', 'bird', 'reindeer', 'snake', 'fox', 'squirrel', 'sheep'];
  for (let slot = 0; slot < 3; slot++) {
    for (let attempt = 0; attempt < 16; attempt++) {
      const point = movePlanetPosition(region.anchor, seededNoise(region.index + slot, attempt, seed) * 360, 12 + attempt * 4);
      const height = heightAt(point.x, point.z);
      const biome = biomeAt(point.x, point.z, seed);
      // Spend the bounded spatial search on species that can actually live here.
      // Cycling unsuitable species used almost every snow-region attempt before
      // collision was even checked, leaving only two reindeer probes per slot.
      const kind = Array.from({ length: species.length }, (_, i) =>
        species[(region.index + slot + attempt + i) % species.length]).find(s => inWildlifeHabitat(s, biome));
      if (!kind || !Number.isFinite(height) || height <= 0.6
        || animals.some(a => planetDistanceMeters(a, point) < 3)) continue;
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
    const region = wildlifeQueue[0];
    if (region && animals.length <= 37) {
      wildlifeQueue.shift();
      const id = `wildlife:${region.key}`;
      if (!active.has(id)) {
        let encounter = encounterAt(id);
        if (!encounter && state.encounters.length < MAX_LIFE_ENCOUNTERS) {
          encounter = { id, animals: regionalWildlife(deps.seed(), region, deps.heightAt, a =>
            planetDistanceMeters(a, player) > 6 && deps.canOccupy(a)) };
          state.encounters.push(encounter); changed = true;
        } else if (!encounter) limit();
        if (encounter) {
          const restored = structuredClone(encounter.animals).filter(a => !animals.some(b => b.id === a.id));
          if (animals.length + restored.length <= 40) {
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
        const site = settlementSite(deps.seed(), candidate, deps.heightAt);
        if (site && planetDistanceMeters(site, player) < 100) {
          if (state.settlements.length >= MAX_WORLD_SETTLEMENTS) limit();
          else {
            const macro = abstractSettlement(deps.seed(), site, deps.day());
            if (deps.siteClear(site, macro.worker, macro.pieces) && deps.install(macro.worker, macro.pieces)) {
              state.settlements.push(site); changed = true;
            }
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
      atlas ??= atlasSettlementSites(deps.seed(), deps.heightAt);
      const nearby = nearbyLifeRegions(deps.player(), SETTLEMENT_CELL_METERS)
        .flatMap(r => { const s = settlementSite(deps.seed(), r, deps.heightAt); return s ? [s] : []; });
      return [...new Map([...atlas, ...nearby, ...state.settlements].map(site => [site.id, site])).values()].map(site => {
        const live = state.settlements.some(s => s.id === site.id);
        return { id: site.id, name: `Hamlet ${site.index} (${live ? 'encountered' : `${abstractSettlement(deps.seed(), site, deps.day()).stage}/8 built`})`,
          ...planetPositionToGeographic(site.x, site.z, site.y), kind: 'settlement' };
      });
    },
  };
}
