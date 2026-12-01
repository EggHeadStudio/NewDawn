import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { disposeCharacter } from '../../characters';
import { floorSurface, type StructuralPiece } from '../../construction';
import { Effects } from '../../effects';
import { enemySightBlocked } from '../../enemy-awareness';
import { movePlanetPosition, planetDistanceMeters } from '../../planet';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import { createServiceStation, type ServiceStation } from '../../service-station';
import { emptyStock, PACK_CAPACITY, STORAGE_CAPACITY, transferStock, type ResourceStock } from '../../storage';
import { combineCollisionQueries, createStructureCollisionQuery, createWildlifeCollision } from '../../wildlife-collision';
import { seededNoise, World } from '../../world';
import { createAutonomousNpcRuntime, newWorkerRuntime, type AutonomousNpcRuntimeDependencies, type WorkerRuntime } from './runtime';
import { newAutonomousNpc, newSecondSurvivor, type WorkerState } from './workers';

type Point = { x: number; z: number };
type Storage = Point & { kind: 'storage'; y: number; contents: ResourceStock };
type Entry = { actor: THREE.Group; state: WorkerState; runtime: WorkerRuntime };
type SaveRequest = {
  notify: boolean;
  workers: WorkerState[];
  stock: ResourceStock[];
  station: ServiceStation | null;
  depleted: string[];
};

function nearWater(world: World, point: Point) {
  return [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]
    .some(([dx, dz]) => world.heightAt(point.x + dx, point.z + dz) <= 0);
}

function clearSight(world: World, from: Point, to: Point, targetY = world.heightAt(to.x, to.z)) {
  return !enemySightBlocked(
    { ...from, y: world.heightAt(from.x, from.z) + 0.9 },
    { ...to, y: targetY + 0.9 }, [], [], (x, z) => world.heightAt(x, z));
}

function clearBody(world: World, point: Point) {
  const result = world.collisionObstacles({ from: point, to: point, radius: 0.35, limit: 64 });
  return result.complete && result.obstacles.length === 0;
}

function storageSite(world: World, shore: boolean) {
  for (let x = -36; x <= 36; x += 2) for (let z = -36; z <= 36; z += 2) {
    const storage = { x, z };
    const first = { x, z: z + 2.2 };
    const second = { x: x + 0.8, z: z + 2.2 };
    const height = world.heightAt(x, z);
    if (height <= 0.2 || [first, second].some(point => {
      const y = world.heightAt(point.x, point.z);
      return y <= 0.2 || Math.abs(y - height) > 0.5 || !clearBody(world, point)
        || !clearSight(world, point, storage) || nearWater(world, point) !== shore;
    }) || nearWater(world, storage) !== shore) continue;
    return { storage, first, second };
  }
  throw new Error(`No suitable ${shore ? 'shore' : 'dry'} storage site in the real world`);
}

function berrySite(world: World) {
  const food = world.group.children.filter(object => object.userData.resource === 'food');
  for (const berry of food) {
    const target = world.resourcePosition(berry);
    const first = { x: target.x - 1.15, z: target.z };
    const second = { x: target.x + 1.15, z: target.z };
    if ([first, second].some(point => world.heightAt(point.x, point.z) <= 0.1
      || !clearBody(world, point) || !clearSight(world, point, target, target.y)
      || world.findNearest(point.x, point.z, 1.35, 'food') !== berry)) continue;
    if (world.findNearest(second.x, second.z, 1.5, 'stone')
      || food.some(other => other !== berry && planetDistanceMeters(world.resourceLocation(other), second) < 1.4)) continue;
    return { berry, first, second };
  }
  throw new Error('No suitable finite berry node in the real world');
}

function fixture() {
  const worlds = [new World(1847, 1)];
  const live: {
    world: World; player: THREE.Group; seed: number; gameMinutes: number;
    driving: boolean; station: ServiceStation | null;
  } = {
    world: worlds[0], player: new THREE.Group(), seed: 1847, gameMinutes: 720, driving: false, station: null,
  };
  const vehicle = new THREE.Group();
  vehicle.position.set(1000, 0, 1000);
  const scene = new THREE.Scene();
  const effects = new Effects(scene);
  const runtimeFrame = new PlanetaryRuntimeFrame({ x: 0, z: 0 });
  const buildings: Storage[] = [];
  const structures: StructuralPiece[] = [];
  const enemies: THREE.Group[] = [];
  const entries: Entry[] = [];
  const createdActors: THREE.Group[] = [];
  const saves: SaveRequest[] = [];
  const samples: Point[] = [];
  const warnings: string[] = [];
  const collision = createWildlifeCollision({
    animals: () => [],
    player: () => ({
      body: { id: 'player', pose: { position: live.player.position, bottomY: live.player.position.y }, radius: 0.35, height: 1.8 },
      driving: live.driving,
    }),
    rover: () => null,
    groundY: (_animal, point) => live.world.heightAt(point.x, point.z),
    obstacles: query => combineCollisionQueries(query, live.world.collisionObstacles(query),
      createStructureCollisionQuery(structures, buildings)(query)),
  });
  const deps: AutonomousNpcRuntimeDependencies = {
    get world() { return live.world; },
    get player() { return live.player; },
    vehicle,
    get seed() { return live.seed; },
    get gameMinutes() { return live.gameMinutes; },
    get driving() { return live.driving; },
    get serviceStation() { return live.station; },
    buildingRecords: buildings,
    structures,
    enemies,
    scene,
    effects,
    runtimeFrame,
    wildlifeCollision: collision,
    nearWaterAt(point) {
      samples.push(point);
      return nearWater(live.world, point);
    },
    worldDistance(a, b) { return Math.hypot(planetDistanceMeters(a, b), a.y - b.y); },
    workerSurface(x, z, fromY, ground = live.world.heightAt(x, z)) {
      return floorSurface(structures, x, z, fromY, ground, 0.35);
    },
    reportCollisionUnavailable(reason) { warnings.push(reason); },
    damagePlayer() { throw new Error('Unexpected player attack in transaction test'); },
    saveGame(notify) {
      saves.push(structuredClone({
        notify, workers: entries.map(entry => entry.state), stock: buildings.map(building => building.contents),
        station: live.station, depleted: live.world.depletedSnapshot(),
      }));
      // Observe save requests without claiming that the browser save succeeded.
      return Promise.resolve(false);
    },
    animateCharacter() {},
  };
  const { updateAutonomousNpc } = createAutonomousNpcRuntime(deps);
  function addWorker(id: 'aino' | 'leena', point: Point) {
    const state = id === 'aino' ? newAutonomousNpc(live.seed, point.x, point.z)
      : newSecondSurvivor(live.seed, point.x, point.z);
    state.y = live.world.heightAt(point.x, point.z);
    const actor = new THREE.Group();
    actor.position.set(point.x, state.y, point.z);
    scene.add(actor);
    createdActors.push(actor);
    const entry = { actor, state, runtime: newWorkerRuntime() };
    entries.push(entry);
    return entry;
  }
  function addStorage(point: Point, contents = emptyStock()) {
    const storage: Storage = { kind: 'storage', ...point, y: live.world.heightAt(point.x, point.z), contents };
    buildings.push(storage);
    return storage;
  }
  function update(entry: Entry, dt = 0) {
    updateAutonomousNpc(dt, 1, entry.actor, entry.state, entry.runtime);
  }
  return {
    live, scene, buildings, structures, entries, saves, samples, warnings, addWorker, addStorage, update,
    replaceWorld(seed: number) {
      const world = new World(seed, 1);
      worlds.push(world);
      live.world = world;
      live.seed = seed;
      return world;
    },
    dispose() {
      for (const actor of createdActors) disposeCharacter(actor);
      effects.dispose();
      for (const world of worlds) world.dispose();
    },
  };
}

const fixtures: ReturnType<typeof fixture>[] = [];
function game() {
  const result = fixture();
  fixtures.push(result);
  return result;
}

afterEach(() => {
  for (const fixture of fixtures) fixture.dispose();
  fixtures.length = 0;
  vi.restoreAllMocks();
});

describe('autonomous worker runtime transactions', () => {
  it('updates workers sequentially against one finite unit of storage water', () => {
    const g = game();
    const site = storageSite(g.live.world, false);
    g.live.player.position.set(site.storage.x + 120, 0, site.storage.z + 120);
    const storage = g.addStorage(site.storage, { ...emptyStock(), water: 1 });
    const aino = g.addWorker('aino', site.first);
    const leena = g.addWorker('leena', site.second);
    for (const entry of [aino, leena]) {
      Object.assign(entry.state, { order: 'stay', carrying: 2, hunger: 100, thirst: 10 });
    }
    for (const entry of [aino, leena]) g.update(entry);

    expect(storage.contents.water).toBe(0);
    expect(aino.state).toMatchObject({ thirst: 40, carrying: 2 });
    expect(leena.state).toMatchObject({ thirst: 10, carrying: 2 });
    expect(aino.actor.visible).toBe(false);
    expect(leena.actor.visible).toBe(false);
    expect(g.saves).toHaveLength(1);
    expect(g.saves[0]).toMatchObject({ notify: false, stock: [{ water: 0 }],
      workers: [{ thirst: 40, carrying: 2 }, { thirst: 10, carrying: 2 }] });
  });

  it('respects a wall and full storage before eating or delivering actual cargo', () => {
    const g = game();
    const site = storageSite(g.live.world, false);
    g.live.player.position.set(site.storage.x + 120, 0, site.storage.z + 120);
    const storage = g.addStorage(site.storage, { ...emptyStock(), stone: STORAGE_CAPACITY - 1, food: 1 });
    const worker = g.addWorker('aino', site.first);
    Object.assign(worker.state, { order: 'work', carrying: 2, hunger: 10, thirst: 100 });
    g.structures.push({ id: 'wall', kind: 'wall', x: site.storage.x, z: site.storage.z + 1,
      y: g.live.world.heightAt(site.storage.x, site.storage.z + 1), level: 0, rotation: 0, open: false });

    g.update(worker);
    expect(storage.contents).toMatchObject({ stone: STORAGE_CAPACITY - 1, food: 1 });
    expect(worker.state).toMatchObject({ carrying: 2, hunger: 10 });
    expect(g.saves).toHaveLength(0);

    g.structures.length = 0;
    g.update(worker);
    expect(storage.contents).toMatchObject({ stone: STORAGE_CAPACITY - 1, food: 0 });
    expect(worker.state).toMatchObject({ carrying: 2, hunger: 40 });
    expect(worker.runtime.workTimer).toBe(1);
    g.update(worker);
    expect(worker.state.carrying).toBe(2);
    expect(g.saves).toHaveLength(1);

    const pack = emptyStock();
    expect(transferStock(storage.contents, pack, 'stone', 1, PACK_CAPACITY)).toBe(1);
    g.update(worker);
    expect(storage.contents.stone).toBe(STORAGE_CAPACITY);
    expect(pack.stone).toBe(1);
    expect(worker.state.carrying).toBe(0);
    expect(g.saves).toHaveLength(2);
    expect(g.saves.map(save => save.notify)).toEqual([false, false]);
    expect(g.saves[0]).toMatchObject({ stock: [{ stone: STORAGE_CAPACITY - 1, food: 0 }],
      workers: [{ carrying: 2, hunger: 40 }] });
    expect(g.saves[1]).toMatchObject({ stock: [{ stone: STORAGE_CAPACITY, food: 0 }],
      workers: [{ carrying: 0, hunger: 40 }] });
  });

  it('consumes personal food and water only once each, respecting the shared work timer', () => {
    const g = game();
    const site = storageSite(g.live.world, false);
    g.live.player.position.set(site.storage.x + 120, 0, site.storage.z + 120);
    const worker = g.addWorker('aino', site.first);
    Object.assign(worker.state, {
      order: 'stay', carrying: 2, hunger: 10, thirst: 20, inventory: { food: 1, water: 1 },
    });

    g.update(worker);
    expect(worker.state).toMatchObject({ carrying: 2, hunger: 40, thirst: 20, inventory: { food: 0, water: 1 } });
    expect(worker.runtime.workTimer).toBe(1);
    g.update(worker, 0.5);
    expect(worker.state.inventory).toEqual({ food: 0, water: 1 });
    expect(g.saves).toHaveLength(1);
    g.update(worker, 0.5);
    expect(worker.state.inventory).toEqual({ food: 0, water: 0 });
    expect(worker.state.carrying).toBe(2);
    expect(worker.state.hunger).toBeCloseTo(40 - 1 / 90);
    expect(worker.state.thirst).toBeCloseTo(50 - 1 / 60);
    g.update(worker);
    expect(g.saves).toHaveLength(2);
    expect(g.saves.map(save => save.notify)).toEqual([false, false]);
    expect(g.saves[0].workers[0].inventory).toEqual({ food: 0, water: 1 });
    expect(g.saves[1].workers[0].inventory).toEqual({ food: 0, water: 0 });
  });

  it('shares shoreline classification but checks the edited shore and stock live before distilling', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const g = game();
    const site = storageSite(g.live.world, true);
    g.live.player.position.set(site.storage.x + 120, 0, site.storage.z + 120);
    const storage = g.addStorage(site.storage, { ...emptyStock(), wood: 1 });
    const aino = g.addWorker('aino', site.first);
    const leena = g.addWorker('leena', site.second);
    for (const entry of [aino, leena]) {
      Object.assign(entry.state, { order: 'stay', carrying: 2, hunger: 100, thirst: 10 });
      entry.runtime.workTimer = 5;
      g.update(entry);
    }
    expect(g.samples.filter(sample => sample === storage)).toHaveLength(1);
    expect(storage.contents).toMatchObject({ wood: 1, water: 0 });

    const pack = emptyStock();
    expect(transferStock(storage.contents, pack, 'wood', 1, PACK_CAPACITY)).toBe(1);
    aino.runtime.workTimer = 0;
    clock.mockReturnValue(1500);
    g.update(aino);
    expect(aino.state.activity).toBe('resting');
    expect(aino.state.thirst).toBe(10);
    expect(storage.contents).toMatchObject({ wood: 0, water: 0 });
    expect(g.saves).toHaveLength(0);
    expect(transferStock(pack, storage.contents, 'wood', 1, STORAGE_CAPACITY)).toBe(1);

    const edits = g.live.world.editTerrain(site.storage.x, site.storage.z + 1, 6, 'flatten', 1.5);
    storage.y = g.live.world.heightAt(storage.x, storage.z);
    aino.actor.position.y = g.live.world.heightAt(aino.actor.position.x, aino.actor.position.z);
    expect(nearWater(g.live.world, storage)).toBe(false);
    expect(nearWater(g.live.world, aino.actor.position)).toBe(false);
    aino.runtime.workTimer = 0;
    clock.mockReturnValue(2999);
    g.update(aino);
    expect(aino.state.activity).toBe('drinking');
    expect(aino.state.thirst).toBe(10);
    expect(storage.contents).toMatchObject({ wood: 1, water: 0 });
    expect(g.samples.filter(sample => sample === storage)).toHaveLength(1);
    expect(g.samples.filter(sample => sample === aino.actor.position)).toHaveLength(1);
    expect(g.saves).toHaveLength(0);

    clock.mockReturnValue(3000);
    g.update(aino);
    expect(aino.state.activity).toBe('resting');
    expect(g.samples.filter(sample => sample === storage)).toHaveLength(2);
    g.live.world.undoTerrain(edits);
    storage.y = g.live.world.heightAt(storage.x, storage.z);
    aino.actor.position.y = g.live.world.heightAt(aino.actor.position.x, aino.actor.position.z);
    expect(nearWater(g.live.world, aino.actor.position)).toBe(true);
    clock.mockReturnValue(4999);
    g.update(aino);
    expect(storage.contents).toMatchObject({ wood: 1, water: 0 });
    clock.mockReturnValue(5000);
    g.update(aino);
    expect(g.samples.filter(sample => sample === storage)).toHaveLength(3);
    expect(storage.contents).toMatchObject({ wood: 0, water: 0 });
    expect(aino.state).toMatchObject({ thirst: 40, carrying: 2 });
    expect(g.saves).toHaveLength(1);
    expect(g.saves[0]).toMatchObject({ notify: false, stock: [{ wood: 0, water: 0 }],
      workers: [{ id: 'aino', thirst: 40, carrying: 2 }, { id: 'leena', thirst: 10, carrying: 2 }] });
  });

  it('depletes a real berry node once when two nearby workers compete', () => {
    const g = game();
    const site = berrySite(g.live.world);
    const id: unknown = site.berry.userData.resourceId;
    if (typeof id !== 'string') throw new Error('Berry has no resource identity');
    g.live.player.position.set(site.first.x + 5, g.live.world.heightAt(site.first.x + 5, site.first.z), site.first.z);
    const aino = g.addWorker('aino', site.first);
    const leena = g.addWorker('leena', site.second);
    Object.assign(aino.state, { hunger: 10, thirst: 100 });
    Object.assign(leena.state, { hunger: 10, thirst: 100 });

    g.update(aino);
    expect(g.live.world.depletedSnapshot()).toContain(id);
    expect(aino.state).toMatchObject({ hunger: 40, inventory: { food: 1 } });
    expect(g.live.world.findNearest(site.second.x, site.second.z, 1.35, 'food')).toBeUndefined();
    g.update(leena, 1 / 30);
    expect(leena.state.inventory).toBeUndefined();
    expect(leena.state.hunger).toBeLessThan(10);
    expect(g.saves).toHaveLength(1);
    expect(g.saves[0]).toMatchObject({ notify: false,
      workers: [{ id: 'aino', hunger: 40, inventory: { food: 1 } }, { id: 'leena', hunger: 10 }] });
    expect(g.saves[0].workers[1].inventory).toBeUndefined();
    expect(g.saves[0].depleted).toContain(id);
    expect(g.warnings).toEqual([]);
  });

  it('uses the replacement world, player, station and seed through live dependencies', () => {
    const g = game();
    const oldWorld = g.live.world;
    const firstSite = storageSite(oldWorld, false);
    g.live.player.position.set(firstSite.storage.x + 120, 0, firstSite.storage.z + 120);
    const oldStation = createServiceStation(firstSite.storage);
    Object.assign(oldStation, { part: 'installed', suppliesWater: 1, water: 1 });
    g.live.station = oldStation;
    const first = g.addWorker('aino', firstSite.first);
    Object.assign(first.state, { order: 'stay', carrying: 2, hunger: 100, thirst: 10 });
    g.update(first);
    expect(first.actor.visible).toBe(false);
    expect(oldStation).toMatchObject({ suppliesWater: 0, water: 1 });
    expect(first.state.thirst).toBe(40);

    const nextWorld = g.replaceWorld(731);
    const nextSite = storageSite(nextWorld, false);
    const nextPlayer = new THREE.Group();
    nextPlayer.position.set(nextSite.first.x + 5, nextWorld.heightAt(nextSite.first.x + 5, nextSite.first.z), nextSite.first.z);
    g.live.player = nextPlayer;
    const nextStation = createServiceStation(nextSite.storage);
    Object.assign(nextStation, { part: 'installed', suppliesWater: 0, water: 1 });
    g.live.station = nextStation;
    g.entries.length = 0;
    const next = g.addWorker('leena', nextSite.first);
    Object.assign(next.state, { order: 'stay', carrying: 2, hunger: 100, thirst: 10 });
    const oldHeight = vi.spyOn(oldWorld, 'heightAt');
    const nextHeight = vi.spyOn(nextWorld, 'heightAt');
    g.update(next);
    expect(next.actor.visible).toBe(true);
    expect(nextStation.water).toBe(0);
    expect(oldStation.water).toBe(1);
    expect(next.state).toMatchObject({ thirst: 40, carrying: 2 });
    expect(nextHeight).toHaveBeenCalled();
    expect(oldHeight).not.toHaveBeenCalled();
    expect(g.saves).toHaveLength(2);
    expect(g.saves[1]).toMatchObject({ notify: false, station: { suppliesWater: 0, water: 0 },
      workers: [{ id: 'leena', thirst: 40 }] });

    g.live.station = null;
    delete next.state.order;
    next.state.thirst = 100;
    const before = next.actor.position.clone();
    const bearing = seededNoise(next.state.appearanceSeed, 0, g.live.seed) * 360;
    expect(bearing).not.toBeCloseTo(seededNoise(next.state.appearanceSeed, 0, 1847) * 360);
    const expected = movePlanetPosition(before, bearing, 5);
    g.update(next, 1 / 30);
    expect(next.state.activity).toBe('scouting');
    expect(next.runtime.scoutTarget?.x).toBeCloseTo(expected.x, 6);
    expect(next.runtime.scoutTarget?.z).toBeCloseTo(expected.z, 6);
    expect(g.warnings).toEqual([]);
  });
});
