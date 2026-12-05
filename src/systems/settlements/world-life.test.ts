import { describe, expect, it, vi } from 'vitest';
import { pieceCosts, type StructuralPiece } from '../../construction';
import { geographicToPlanetPosition, movePlanetPosition, nearestPlanetPosition, PLANET_WIDTH, planetDistanceMeters,
  planetPositionToGeographic } from '../../planet';
import { createWildlife, inHabitat, isWildlifeState, type AnimalState } from '../../wildlife';
import { biomeAt, terrainHeight, World } from '../../world';
import { isSaveData } from '../../save';
import { npcHomePlan } from '../npc/home-plan';
import { createNpcHomeSession } from '../npc/home-session';
import { isAdditionalPopulation, isWorkerId, type AdditionalWorkerState } from '../npc/workers';
import { nextBirthIndex } from '../wildlife/life-cycle';
import { abstractSettlement, createWorldLife, isWorldLifeState, MAX_LIFE_ENCOUNTERS, MAX_WORLD_SETTLEMENTS,
  regionalWildlife, type WorldLifeState } from './world-life';
import { atlasSettlementSites, lifeRegion, nearbyLifeRegions, settlementSite, SETTLEMENT_CELL_METERS, type LifePoint } from './world-sites';

const seed = 1847;
const heightAt = (x: number, z: number) => terrainHeight(x, z, seed);
const sites = atlasSettlementSites(seed, heightAt);
function fixture(initial: LifePoint = sites[0], saved?: WorldLifeState, living: AnimalState[] = []) {
  let point = { ...initial };
  const animals = structuredClone(living);
  const workers: AdditionalWorkerState[] = [];
  const pieces: StructuralPiece[] = [];
  let clear = true, day = 1;
  const changed = vi.fn(), full = vi.fn(), canOccupy = vi.fn(() => true);
  const runtime = createWorldLife({
    seed: () => seed, day: () => day, player: () => point, animals: () => animals, heightAt,
    canOccupy, siteClear: () => clear,
    install(worker, built) { workers.push(worker); pieces.push(...built); return true; }, changed, full,
  });
  runtime.restore(saved);
  return { runtime, animals, workers, pieces, changed, full, canOccupy,
    move(to: LifePoint) { point = { ...to }; },
    setClear(value: boolean) { clear = value; }, setDay(value: number) { day = value; },
    tick(n = 12) { for (let i = 0; i < n; i++) runtime.update(1); } };
}
describe('worldwide life sites and ownership', () => {
  it('has real deterministic pre-existing atlas sites across distant landmasses without allocating people', () => {
    expect(sites.length).toBeGreaterThan(10);
    expect(sites).toEqual(atlasSettlementSites(seed, heightAt));
    expect(new Set(sites.map(s => Math.floor((planetPositionToGeographic(s.x, s.z).longitude + 180) / 60))).size).toBeGreaterThanOrEqual(4);
    const f = fixture();
    const markers = f.runtime.markers();
    expect(markers.length).toBeGreaterThan(10);
    expect(f.workers).toHaveLength(0);
    expect(f.runtime.snapshot()).toEqual({ encounters: [], settlements: [] });
    expect(new Set(markers.map(m => m.id)).size).toBe(markers.length);
    for (const site of sites) {
      expect(heightAt(site.x, site.z)).toBeGreaterThan(0.6);
      expect(['grass', 'forest']).toContain(biomeAt(site.x, site.z, seed));
      expect(settlementSite(seed, lifeRegion(site, SETTLEMENT_CELL_METERS), heightAt)).toEqual(site);
    }
  });
  it.each([0, 60, -60, 85, -85, 90, -90])('keeps bounded, habitat-checked geodesic wildlife candidates at latitude %s', latitude => {
    let encounters = 0;
    for (const longitude of [-180, -120, -60, 0, 60, 120, 179.9999]) {
      const point = geographicToPlanetPosition(latitude, longitude);
      const region = lifeRegion(point, 192);
      const animals = regionalWildlife(seed, region, heightAt);
      expect(animals).toEqual(regionalWildlife(seed, region, heightAt));
      expect(isWildlifeState(animals)).toBe(true);
      expect(animals.length).toBeLessThanOrEqual(5);
      for (const animal of animals) {
        encounters++;
        expect(planetDistanceMeters(animal, point)).toBeLessThan(400);
        expect(heightAt(animal.x, animal.z)).toBeGreaterThan(0.6);
        expect(inHabitat(animal.species, biomeAt(animal.x, animal.z, seed))).toBe(true);
        expect(nextBirthIndex(animals, animal.species)).toBeLessThan(1_000_000);
      }
    }
    // Frozen poles/ocean may correctly have no current suitable land species.
    if (Math.abs(latitude) <= 60) expect(encounters).toBeGreaterThan(0);
  });
  it('fills temperate sites with more than three animals and reserves desert for snakes', () => {
    const species = new Set<string>();
    let desertAnimals = 0;
    for (const latitude of [-48, -12, 0, 12, 48]) {
      for (let longitude = -180; longitude < 180; longitude += 12) {
        const region = lifeRegion(geographicToPlanetPosition(latitude, longitude), 192);
        for (const animal of regionalWildlife(seed, region, heightAt)) {
          species.add(animal.species);
          if (biomeAt(animal.x, animal.z, seed) !== 'desert') continue;
          desertAnimals++;
          expect(animal.species).toBe('snake');
        }
      }
    }
    expect(desertAnimals).toBeGreaterThan(0);
    for (const kind of ['horse', 'cow', 'moose', 'wolf', 'bear']) expect(species).toContain(kind);
    const region = lifeRegion(sites[0], 192);
    const cohort = regionalWildlife(seed, region, heightAt);
    expect(cohort).toHaveLength(5);
    expect(regionalWildlife(seed, region, heightAt, () => true, { available: 2 })).toEqual(cohort.slice(0, 2));
  });
  it('retries obstructed candidates inside the bounded spatial search instead of discarding the cohort afterward', () => {
    const region = lifeRegion(sites[0], 192);
    const search = () => {
      let probes = 0;
      const animals = regionalWildlife(seed, region, heightAt, () => ++probes > 3);
      return { animals, probes };
    };
    const result = search();
    expect(result.probes).toBeGreaterThan(3);
    expect(result.probes).toBeLessThanOrEqual(80);
    expect(result.animals.length).toBeGreaterThan(3);
    expect(result).toEqual(search());
    expect(isWildlifeState(result.animals)).toBe(true);
    expect(regionalWildlife(seed, region, heightAt, () => false)).toEqual([]);
  });
  it.each([85, -85])('finds genuinely collision-clear snow fauna and a dry player approach at latitude %s', latitude => {
    const world = new World(seed, 1, false, true);
    let verified = false;
    try {
      for (const longitude of [179.99999, -180, -120, -60, 0, 60, 120]) {
        const region = lifeRegion(geographicToPlanetPosition(latitude, longitude), 192);
        let probes = 0;
        const animals = regionalWildlife(seed, region, (x, z) => world.heightAt(x, z), animal => {
          probes++;
          const query = world.collisionObstacles({ from: animal, to: animal, radius: 1, limit: 64 });
          return query.complete && query.obstacles.length === 0;
        });
        expect(probes).toBeLessThanOrEqual(48);
        expect(isWildlifeState(animals)).toBe(true);
        for (const animal of animals) {
          expect(animal.species).toBe('reindeer');
          expect(world.heightAt(animal.x, animal.z)).toBeGreaterThan(0.6);
          expect(inHabitat(animal.species, biomeAt(animal.x, animal.z, seed))).toBe(true);
          const clearance = world.collisionObstacles({ from: animal, to: animal, radius: 1, limit: 64 });
          expect(clearance.complete && clearance.obstacles.length === 0).toBe(true);
          const approach = Array.from({ length: 8 }, (_, i) => movePlanetPosition(animal, i * 45, 12)).find(point => {
            const query = world.collisionObstacles({ from: point, to: point, radius: 0.4, limit: 64 });
            return world.heightAt(point.x, point.z) > 0.6 && query.complete && query.obstacles.length === 0;
          });
          if (!approach) continue;
          expect(Math.abs(planetPositionToGeographic(animal.x, animal.z).latitude - latitude)).toBeLessThan(0.01);
          const living: AnimalState[] = [];
          const runtime = createWorldLife({
            seed: () => seed, day: () => 1, player: () => approach, animals: () => living,
            heightAt: (x, z) => world.heightAt(x, z), canOccupy(a) {
              const query = world.collisionObstacles({ from: a, to: a, radius: 1, limit: 64 });
              return query.complete && query.obstacles.length === 0;
            }, siteClear: () => false, install: () => false, changed() {}, full() {},
          });
          for (let tick = 0; tick < 9; tick++) runtime.update(1);
          expect(living.some(a => a.id.includes(`-site-${region.key}:`) && planetDistanceMeters(a, approach) < 300)).toBe(true);
          verified = true;
          break;
        }
        if (verified) break;
      }
      expect(verified).toBe(true);
      const pole = geographicToPlanetPosition(latitude > 0 ? 90 : -90, 179.9999);
      expect(world.collisionObstacles({ from: pole, to: pole, radius: 1, limit: 64 }))
        .toEqual({ complete: false, reason: 'overflow' });
    } finally { world.dispose(); }
  });
  it('canonicalizes longitude aliases, reflected poles and pole longitudes to the same source cells', () => {
    for (const latitude of [0, 60, -60, 85, -85, 90, -90]) {
      const p = geographicToPlanetPosition(latitude, 179.9999);
      expect(lifeRegion(p, 192)).toEqual(lifeRegion({ ...p, x: p.x + PLANET_WIDTH }, 192));
      expect(nearbyLifeRegions(p, 192).length).toBeLessThanOrEqual(9);
      if (Math.abs(latitude) === 90) expect(lifeRegion(p, 192))
        .toEqual(lifeRegion(geographicToPlanetPosition(latitude, -50), 192));
    }
    const p = geographicToPlanetPosition(85, 20);
    expect(lifeRegion(p, 192)).toEqual(lifeRegion({ x: p.x - PLANET_WIDTH / 2, z: PLANET_WIDTH / 2 - p.z }, 192));
  });
  it('uses the supplied spawn, not projected zero, for new-world wildlife', () => {
    const site = sites.find(s => planetDistanceMeters(s, { x: 0, z: 0 }) > 1_000_000)!;
    const animals = createWildlife(seed, site);
    expect(animals.length).toBeGreaterThan(0);
    expect(isWildlifeState(animals)).toBe(true);
    for (const animal of animals) expect(planetDistanceMeters(animal, site)).toBeLessThan(100);
  });
  it('conserves a finite founding construction endowment during bounded distant progress', () => {
    const site = sites[0], first = abstractSettlement(seed, site, 1);
    const total = npcHomePlan(first.worker.id, site).reduce((sum, p) => sum + (pieceCosts[p.kind].wood ?? 0), 0);
    let previous = 0;
    for (const day of [1, 2, 3, 10, 1_000_000]) {
      const macro = abstractSettlement(seed, site, day);
      expect(macro.stage).toBeGreaterThanOrEqual(previous);
      expect(macro.stage).toBeLessThanOrEqual(8);
      expect(macro.remainingWood + macro.pieces.reduce((sum, p) => sum + (pieceCosts[p.kind].wood ?? 0), 0)).toBe(total);
      expect((macro.worker.inventory!.glass ?? 0) + macro.pieces.filter(p => p.kind === 'window').length).toBe(1);
      expect(isAdditionalPopulation([macro.worker])).toBe(true);
      expect(isWorkerId(macro.worker.id)).toBe(true);
      expect(macro.worker.inventory!.wood).toBeLessThanOrEqual(6);
      previous = macro.stage;
    }
  });
  it('materializes a paid prefix once, leaves demolition intact and keeps source identity on revisit/Continue', () => {
    const site = sites[0], f = fixture(movePlanetPosition(site, 180, 20));
    f.tick();
    expect(f.workers.some(w => w.id === `settler-${site.index}`)).toBe(true);
    const initialPieces = structuredClone(f.pieces);
    expect(initialPieces.some(p => p.owner === `settler-${site.index}`)).toBe(true);
    f.pieces.length = 0; // A demolition must never be refilled by macro progress.
    f.move(sites.find(s => planetDistanceMeters(s, site) > 1_000_000)!); f.tick();
    f.move(movePlanetPosition(site, 180, 20)); f.setDay(1000); f.tick();
    expect(f.workers.filter(w => w.id === `settler-${site.index}`)).toHaveLength(1);
    expect(f.pieces.some(p => initialPieces.some(original => original.id === p.id))).toBe(false);
    const snapshot = JSON.parse(JSON.stringify(f.runtime.snapshot())) as WorldLifeState;
    expect(isWorldLifeState(snapshot)).toBe(true);
    const continued = fixture(movePlanetPosition(site, 180, 20), snapshot, f.animals);
    continued.tick();
    expect(continued.workers).toHaveLength(0); // Ordinary additionalWorkers owns already encountered people.
    expect(new Set(continued.animals.map(a => a.id)).size).toBe(continued.animals.length);
  });
  it('never restores extinct encounter members or duplicates an active save subset', () => {
    const f = fixture(sites[0]); f.tick();
    expect(f.animals.length).toBeGreaterThan(0);
    const animal = f.animals[0], id = animal.id;
    animal.health = Math.max(1, animal.health - 1); animal.decisions = 19;
    const saved = f.runtime.snapshot();
    const continued = fixture(sites[0], saved, f.animals);
    continued.tick();
    expect(continued.animals.filter(a => a.id === id)).toHaveLength(1);
    expect(continued.animals.find(a => a.id === id)!.decisions).toBe(19);
    continued.animals.splice(continued.animals.findIndex(a => a.id === id), 1); // Expired/harvested.
    continued.move(sites.find(s => planetDistanceMeters(s, sites[0]) > 1_000_000)!); continued.tick();
    continued.move(sites[0]); continued.tick();
    expect(continued.animals.some(a => a.id === id)).toBe(false);
  });
  it('does not spend persistent encounter slots when no candidate can occupy a cell', () => {
    const f = fixture(sites[0]);
    f.canOccupy.mockReturnValue(false);
    f.tick();
    expect(f.canOccupy).toHaveBeenCalled();
    expect(f.runtime.snapshot().encounters).toEqual([]);
    f.canOccupy.mockReturnValue(true);
    f.move(movePlanetPosition(sites[0], 180, 90)); f.tick();
    expect(f.runtime.snapshot().encounters.some(e => e.animals.length > 3)).toBe(true);
  });
  it('streams distant animals out, keeps offspring with their source and does no dormant catch-up', () => {
    const f = fixture(sites[0]); f.tick();
    const mother = f.animals[0];
    const child = { ...structuredClone(mother), id: `${mother.species}-999999`, juvenileAge: 0 };
    f.animals.push(child);
    const before = f.runtime.snapshot();
    expect(before.encounters.some(e => e.animals.some(a => a.id === child.id))).toBe(true);
    f.move(sites.find(s => planetDistanceMeters(s, sites[0]) > 1_000_000)!); f.tick();
    expect(f.animals.some(a => a.id === mother.id)).toBe(false);
    const dormant = f.runtime.snapshot().encounters.find(e => e.animals.some(a => a.id === mother.id))!;
    f.tick(100);
    expect(f.runtime.snapshot().encounters.find(e => e.id === dormant.id)).toEqual(dormant);
  });
  it('carries the existing breeding high-water mark to newly approached cohorts without changing reproduction mechanics', () => {
    const f = fixture(sites[0]); f.tick();
    for (const animal of f.animals) animal.birthSerial = 800_000;
    const saved = f.runtime.snapshot();
    expect(saved.birthSerials).toBeDefined();
    const remote = sites.find(s => planetDistanceMeters(s, sites[0]) > 1_000_000)!;
    f.move(remote); f.tick();
    for (const animal of f.animals) {
      if (saved.birthSerials?.[animal.species] !== undefined) {
        expect(nextBirthIndex(f.animals, animal.species)).toBeGreaterThan(800_000);
      }
    }
    expect(isWorldLifeState(f.runtime.snapshot())).toBe(true);
    expect(isWorldLifeState({ ...saved, birthSerials: { deer: 1_000_001 } })).toBe(false);
  });
  it('fails closed on unavailable collision, protects existing land use and debits nothing on refusal', () => {
    const site = sites[0], f = fixture(site);
    f.setClear(false); f.canOccupy.mockReturnValue(false); f.tick();
    expect(f.workers).toHaveLength(0); expect(f.pieces).toHaveLength(0); expect(f.animals).toHaveLength(0);
    expect(f.runtime.snapshot().settlements).toHaveLength(0);
    expect(settlementSite(seed, lifeRegion(site, SETTLEMENT_CELL_METERS), () => NaN)).toBeNull();
  });
  it('keeps visited-population and wildlife saves bounded, warning once without dropping old identities', () => {
    const f = fixture();
    for (const site of sites.slice(0, MAX_WORLD_SETTLEMENTS + 5)) {
      f.move(movePlanetPosition(site, 180, 20)); f.tick();
      expect(f.animals.length).toBeLessThanOrEqual(40);
    }
    expect(f.runtime.snapshot().settlements).toHaveLength(MAX_WORLD_SETTLEMENTS);
    expect(f.workers).toHaveLength(MAX_WORLD_SETTLEMENTS);
    expect(f.full).toHaveBeenCalledTimes(1);
    const saved = f.runtime.snapshot();
    saved.encounters = Array.from({ length: MAX_LIFE_ENCOUNTERS }, (_, i) => ({ id: `wildlife:${i}:0`, animals: [] }));
    expect(isWorldLifeState(saved)).toBe(true);
    const saturated = fixture(sites[0], saved);
    saturated.tick();
    expect(saturated.runtime.snapshot().encounters).toEqual(saved.encounters);
    expect(saturated.full).toHaveBeenCalledTimes(1);
    expect(isWorldLifeState({ ...saved, encounters: [...saved.encounters, { id: 'wildlife:999:0', animals: [] }] })).toBe(false);
  });
  it('preserves generated home plan IDs and owners across seam reprojection', () => {
    const site = sites[0], macro = abstractSettlement(seed, site, 1);
    const shifted = { ...site, x: site.x + PLANET_WIDTH };
    const a = npcHomePlan(macro.worker.id, site), b = npcHomePlan(macro.worker.id, shifted);
    expect(b.map(p => p.id)).toEqual(a.map(p => p.id));
    expect(b.map(p => p.owner)).toEqual(a.map(p => p.owner));
    for (let i = 0; i < a.length; i++) {
      expect(nearestPlanetPosition(b[i].x, b[i].z, a[i].x, a[i].z)).toEqual({ x: a[i].x, z: a[i].z });
    }
  });
  it('lets a remote builder inspect placement with antipodal residents, while retaining nearby body blocking', () => {
    const world = new World(seed, 1, false);
    const site = sites.find(s => {
      const query = world.collisionObstacles({ from: s, to: s, radius: 3, limit: 64 });
      return query.complete && query.obstacles.length === 0;
    })!;
    expect(site).toBeDefined();
    const macro = abstractSettlement(seed, site, 1);
    const geo = planetPositionToGeographic(site.x, site.z);
    let other = { ...geographicToPlanetPosition(-geo.latitude, geo.longitude + 180), y: site.y };
    const collision = { moveBody: vi.fn(), animalBody: vi.fn() };
    const session = createNpcHomeSession({
      world: () => world, structures: () => [], buildingRecords: () => [], roads: () => [], workers: () => [macro.worker],
      actors: () => [{ id: 'far-resident', position: other, radius: 0.35, height: 1.8 }],
      player: () => ({ id: 'player', position: { ...movePlanetPosition(site, 180, 20), y: site.y }, radius: 0.35, height: 1.8 }),
      animals: () => [], vehicle: () => null, station: () => null, collision: () => collision,
      constructionRevision: () => 0, playerStock: () => ({ resources: { wood: 0, stone: 0, food: 0, water: 0 }, ingots: { iron: 0, glass: 0 }, tools: [] }),
      refreshConstruction() {}, saveGame: async () => true,
    });
    try {
      expect(session.placementProblem(npcHomePlan(macro.worker.id, site)[0], macro.worker)).toBeNull();
      const wall = npcHomePlan(macro.worker.id, site)[1];
      other = { x: wall.x, y: wall.y, z: wall.z };
      expect(session.placementProblem(wall, macro.worker)).toBe('Living body intersects placement');
    } finally { world.dispose(); }
  });
  it('keeps optional world-life state compatible with old saves and rejects corrupt duplicate sources', () => {
    const legacy = { version: 1, seed, outfit: 'ember', player: { x: 0, z: 5 }, npc: { x: -4, z: 2 },
      vehicle: { x: 8, z: 4 }, resources: { wood: 3, stone: 2, food: 3, water: 3 }, buildings: [],
      terrain: {}, calendar: { minute: 360, day: 1 } };
    expect(isSaveData(legacy)).toBe(true);
    const f = fixture(); f.tick();
    const saved = { ...legacy, worldLife: f.runtime.snapshot(), additionalWorkers: f.workers, wildlife: f.animals };
    expect(isSaveData(JSON.parse(JSON.stringify(saved)))).toBe(true);
    expect(isSaveData({ ...saved, additionalWorkers: [] })).toBe(false);
    expect(isSaveData({ ...saved, worldLife: undefined })).toBe(false);
    expect(isWorldLifeState({ encounters: [], settlements: [sites[0], sites[0]] })).toBe(false);
    expect(isWorldLifeState({ encounters: [], settlements: [{ ...sites[0], x: Infinity }] })).toBe(false);
    expect(isSaveData({ ...legacy, worldLife: { encounters: null, settlements: [] } })).toBe(false);
  });
});
