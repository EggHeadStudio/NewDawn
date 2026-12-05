import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { disposeCharacter } from '../../characters';
import { floorSurface, pieceBlocks, type StructuralPiece } from '../../construction';
import { Effects } from '../../effects';
import { enemySightBlocked } from '../../enemy-awareness';
import { movePlanetPosition, planetDistanceMeters } from '../../planet';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import { createServiceStation, type ServiceStation } from '../../service-station';
import { emptyStock, PACK_CAPACITY, STORAGE_CAPACITY, transferStock, type ResourceStock } from '../../storage';
import { combineCollisionQueries, createStructureCollisionQuery, createWildlifeCollision } from '../../wildlife-collision';
import type { AnimalState } from '../../wildlife';
import { seededNoise, World } from '../../world';
import { createWorkerDamage } from './damage';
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

function fixture(highlandTerrain = false) {
  const worlds = [new World(1847, 1, false, highlandTerrain)];
  const live: {
    world: World; player: THREE.Group; seed: number; gameMinutes: number;
    driving: boolean; station: ServiceStation | null; revision: number;
  } = {
    world: worlds[0], player: new THREE.Group(), seed: 1847, gameMinutes: 720, driving: false, station: null, revision: 0,
  };
  const vehicle = new THREE.Group();
  vehicle.position.set(1000, 0, 1000);
  const scene = new THREE.Scene();
  const effects = new Effects(scene);
  const runtimeFrame = new PlanetaryRuntimeFrame({ x: 0, z: 0 });
  const buildings: Storage[] = [];
  const structures: StructuralPiece[] = [];
  const enemies: THREE.Group[] = [];
  const wildlife: AnimalState[] = [];
  const entries: Entry[] = [];
  const createdActors: THREE.Group[] = [];
  const saves: SaveRequest[] = [];
  const samples: Point[] = [];
  const warnings: string[] = [];
  const collision = createWildlifeCollision({
    animals: () => wildlife,
    actors: () => entries.filter(({ state }) => (state.health ?? 100) > 0).map(({ state, actor }) => ({
      id: `worker:${state.id}`, pose: { position: actor.position, bottomY: actor.position.y }, radius: 0.35, height: 1.8,
    })),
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
    get navigationRevision() { return live.revision; },
    get driving() { return live.driving; },
    get serviceStation() { return live.station; },
    buildingRecords: buildings,
    structures,
    enemies,
    wildlife,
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
    live, scene, buildings, structures, enemies, wildlife, entries, saves, samples, warnings, addWorker, addStorage, update,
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
  it('regrounds a stationary worker after actual terrain edits and undo without selecting an overhead floor', () => {
    const f = fixture();
    const point = { x: 0, z: 0 }, worker = f.addWorker('aino', point);
    worker.state.order = 'stay';
    const initial = worker.actor.position.y;
    f.live.player.position.set(0, initial, -4);
    f.structures.push({ ...point, id: 'overhead', kind: 'floor', y: initial + 2.4, level: 1, rotation: 0, open: false });
    const changes = f.live.world.editTerrain(0, 0, 2, 'flatten', initial + 0.9);
    f.update(worker, 1 / 30);
    expect(worker.actor.position.toArray()).toEqual([0, f.live.world.heightAt(0, 0), 0]);
    expect(worker.state.y).toBeCloseTo(initial + 0.9);
    f.live.world.undoTerrain(changes);
    f.update(worker, 1 / 30);
    expect(worker.actor.position.y).toBeCloseTo(initial);
    expect(worker.state.y).toBeCloseTo(initial);
    worker.actor.position.y = worker.state.y = initial + 2.58;
    f.update(worker, 1 / 30);
    expect(worker.state.y).toBeCloseTo(initial + 2.58);
  });

  it('leaves a dead worker transform and visibility to the remains runtime', () => {
    const f = fixture(), worker = f.addWorker('aino', { x: 0, z: 0 });
    worker.state.health = 0;
    worker.actor.position.y += 2;
    worker.actor.rotation.set(0.64, -0.42, 0.17);
    worker.actor.visible = false;
    const position = worker.actor.position.clone(), rotation = worker.actor.quaternion.clone();
    f.update(worker, 1 / 30);
    expect(worker.actor.position.equals(position)).toBe(true);
    expect(worker.actor.quaternion.equals(rotation)).toBe(true);
    expect(worker.actor.visible).toBe(false);
  });

  it.each(['alien', 'raider'] as const)('lets an injured worker flee a detected %s, remembers it briefly, and resumes the order', kind => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      const obstacles = vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(0, 2, -10);
      const worker = f.addWorker('aino', { x: 0, z: 0 });
      Object.assign(worker.state, { health: 20, order: 'stay' });
      worker.runtime.blockedTime = 6;
      const alien = new THREE.Group();
      alien.position.set(0, 2, 3);
      alien.userData.enemyKind = kind;
      alien.userData.health = 3;
      f.enemies.push(alien);
      f.update(worker, 0.2);
      expect(worker.state.activity).toBe('fleeing');
      expect(worker.state.z).toBeLessThan(0);
      const firstZ = worker.state.z;
      f.update(worker, 0.3);
      expect(worker.state.activity).toBe('fleeing');
      expect(worker.state.z).toBeLessThan(firstZ);
      const stoppedZ = worker.state.z;
      obstacles.mockReturnValue({ complete: false, reason: 'unavailable' });
      f.update(worker, 0.3);
      expect(worker.state.z).toBe(stoppedZ);
      expect(f.warnings).toContain('unavailable');
      f.enemies.splice(0, 1);
      obstacles.mockReturnValue({ complete: true, obstacles: [] });
      f.update(worker, 0.3);
      expect(worker.state.activity).toBe('resting');
      expect(worker.state.order).toBe('stay');
    } finally { f.dispose(); }
  });

  it('abandons a blocked navigation timeout immediately when fleeing', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(0, 2, -10);
      const worker = f.addWorker('aino', { x: 0, z: 0 });
      Object.assign(worker.state, { health: 20, order: 'stay' });
      worker.runtime.navigationActivity = 'following';
      worker.runtime.blockedTime = 3;
      const enemy = new THREE.Group();
      enemy.position.set(0, 2, 3);
      Object.assign(enemy.userData, { enemyKind: 'alien', health: 3 });
      f.enemies.push(enemy);
      f.update(worker, 0.2);
      expect(worker.state.activity).toBe('fleeing');
      expect(worker.state.z).toBeLessThan(0);
    } finally { f.dispose(); }
  });

  it('lets an injured worker flee around a short wall without crossing it', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(0, 2, 10);
      const worker = f.addWorker('aino', { x: 0, z: 0 });
      Object.assign(worker.state, { health: 20, order: 'stay' });
      const enemy = new THREE.Group();
      enemy.position.set(0, 2, 3);
      Object.assign(enemy.userData, { enemyKind: 'alien', health: 3 });
      f.enemies.push(enemy);
      f.structures.push({ id: 'wall', kind: 'wall', x: 0, y: 2, z: -2, level: 0, rotation: 0, open: false });
      const positions: Point[] = [];
      for (let i = 0; i < 80; i++) {
        f.update(worker, 0.1);
        positions.push({ x: worker.state.x, z: worker.state.z });
      }
      expect(positions.some(point => point.z < -2.5), JSON.stringify({ position: worker.actor.position,
        route: worker.runtime.route?.search.status, visited: worker.runtime.route?.search.visited,
        goal: worker.runtime.navigationGoal, retry: worker.runtime.navigationRetry })).toBe(true);
      expect(positions.every(point => !pieceBlocks(f.structures[0], point.x, 2, point.z, 0.35))).toBe(true);
      expect(worker.state.order).toBe('stay');
    } finally { f.dispose(); }
  });

  it.each([1 / 60, 1 / 30, 0.1])('retreats around the coastal wall on actual terrain with %s-second steps', dt => {
    const f = fixture(true);
    try {
      const x = -14, z = 4;
      f.live.world.updateChunks(x, z, true);
      f.live.world.restoreDepleted(f.live.world.group.children.map(object => object.userData.resourceId)
        .filter((id): id is string => typeof id === 'string'));
      f.live.player.position.set(x, f.live.world.heightAt(x, z + 9), z + 9);
      const worker = f.addWorker('aino', { x, z });
      Object.assign(worker.state, { health: 20, order: 'stay' });
      const enemy = new THREE.Group();
      enemy.position.set(x, f.live.world.heightAt(x, z + 3), z + 3);
      Object.assign(enemy.userData, { enemyKind: 'alien', health: 3 });
      f.enemies.push(enemy);
      f.structures.push({ id: 'wall', kind: 'wall', x, y: f.live.world.heightAt(x, z), z: z - 1,
        level: 0, rotation: 0, open: false });
      for (let time = 0; time < 8; time += dt) f.update(worker, dt);
      expect(worker.state.z, JSON.stringify({ position: worker.actor.position, activity: worker.state.activity,
        route: worker.runtime.route?.search.status, visited: worker.runtime.route?.search.visited,
        goal: worker.runtime.navigationGoal, retry: worker.runtime.navigationRetry,
        ground: [-5, -2, 0].map(dz => ({ dz, y: f.live.world.heightAt(x, z + dz) })) })).toBeLessThan(z - 1.4);
    } finally { f.dispose(); }
  });

  it('lets a scouting worker detour around a short wall', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      vi.spyOn(f.live.world, 'findNearest').mockReturnValue(undefined);
      f.live.player.position.set(0, 2, 10);
      const worker = f.addWorker('aino', { x: 0, z: 0 });
      worker.runtime.scoutTarget = new THREE.Vector3(0, 2, -5);
      f.structures.push({ id: 'wall', kind: 'wall', x: 0, y: 2, z: -2, level: 0, rotation: 0, open: false });
      const positions: Point[] = [];
      for (let i = 0; i < 100; i++) {
        f.update(worker, 0.1);
        positions.push({ x: worker.state.x, z: worker.state.z });
      }
      expect(positions.some(point => point.z < -2.5)).toBe(true);
      expect(positions.every(point => !pieceBlocks(f.structures[0], point.x, 2, point.z, 0.35))).toBe(true);
    } finally { f.dispose(); }
  });

  it('lets a healthy survivor defend against a visible raider at close range', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(0, 2, -10);
      const worker = f.addWorker('aino', { x: 0, z: 0 });
      worker.state.order = 'stay';
      const enemy = new THREE.Group();
      enemy.position.set(0, 2, 1.2);
      enemy.userData.enemyKind = 'raider';
      enemy.userData.health = 3;
      f.enemies.push(enemy);
      f.update(worker, 0.1);
      expect(enemy.userData.health).toBe(2);
      expect(worker.state.order).toBe('stay');
    } finally { f.dispose(); }
  });

  it('lets a worker defend against a charging predator and resumes after its death', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(0, 2, -10);
      const worker = f.addWorker('aino', { x: 0, z: 0 });
      worker.state.order = 'stay';
      const wolf: AnimalState = { id: 'wolf-0', species: 'wolf', x: 0, z: 1.2, homeX: 0, homeZ: 1.2,
        heading: 0, health: 1, behavior: 'chase', decisionTimer: 1, attackTimer: 0, decisions: 0 };
      f.wildlife.push(wolf);
      f.update(worker, 0.1);
      expect(wolf).toMatchObject({ health: 0, carcassAge: 0 });
      expect(worker.state.order).toBe('stay');
      f.update(worker, 0.1);
      expect(worker.state.activity).toBe('resting');
      expect(f.saves).toHaveLength(1);
    } finally { f.dispose(); }
  });

  it('lets an injured worker flee a remembered predator behind them', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(0, 2, 10);
      const worker = f.addWorker('aino', { x: 0, z: 0 });
      Object.assign(worker.state, { health: 30, order: 'stay' });
      const wolf: AnimalState = { id: 'wolf-0', species: 'wolf', x: 0, z: -3, homeX: 0, homeZ: -3,
        heading: 0, health: 3, behavior: 'chase', decisionTimer: 1, attackTimer: 0, decisions: 0 };
      f.wildlife.push(wolf);
      const damage = createWorkerDamage({
        structures: f.structures, refreshConstruction: () => {}, toast: () => {}, saveGame: async () => true,
      });
      damage.hurtWorkerByPredator(worker, 8, wolf);
      f.update(worker, 0.1);
      expect(worker.state.activity).toBe('fleeing');
      expect(worker.state.z).toBeGreaterThan(0);
      expect(worker.state.order).toBe('stay');
    } finally { f.dispose(); }
  });

  it('does not attack a resting predator or hit one through a collision obstacle', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      const obstacles = vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(0, 2, -10);
      const worker = f.addWorker('aino', { x: 0, z: 0 });
      worker.state.order = 'stay';
      const wolf: AnimalState = { id: 'wolf-0', species: 'wolf', x: 0, z: 1.2, homeX: 0, homeZ: 1.2,
        heading: 0, health: 3, behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0 };
      f.wildlife.push(wolf);
      f.update(worker, 0.1);
      expect(wolf.health).toBe(3);
      wolf.behavior = 'chase';
      obstacles.mockReturnValue({ complete: true, obstacles: [
        { type: 'segment', id: 'wall', a: { x: -2, z: 0.6 }, b: { x: 2, z: 0.6 }, radius: 0.1, bottomY: 2, topY: 4 },
      ] });
      f.update(worker, 0.2);
      expect(wolf.health).toBe(3);
    } finally { f.dispose(); }
  });


  it('chooses the nearest visible threat regardless of enemy order', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(0, 2, -10);
      const worker = f.addWorker('aino', { x: 0, z: 0 });
      worker.state.health = 20;
      const far = new THREE.Group();
      far.position.set(0, 2, 6);
      const near = new THREE.Group();
      near.position.set(0, 2, 3);
      f.enemies.push(far, near);
      f.update(worker, 0.1);
      expect(worker.runtime.threat?.actor).toBe(near);
    } finally { f.dispose(); }
  });

  it('reacts to a remembered attacker behind the survivor', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(0, 2, 10);
      const worker = f.addWorker('aino', { x: 0, z: 0 });
      worker.state.health = 30;
      worker.state.order = 'stay';
      const attacker = new THREE.Group();
      attacker.position.set(0, 2, -3);
      f.enemies.push(attacker);
      const damage = createWorkerDamage({
        structures: f.structures, refreshConstruction: () => {}, toast: () => {}, saveGame: async () => true,
      });
      damage.hurtWorkerByAlien(worker, 10, attacker);
      f.update(worker, 0.1);
      expect(worker.state.activity).toBe('fleeing');
      expect(worker.state.z).toBeGreaterThan(0);
      expect(worker.state.order).toBe('stay');
    } finally { f.dispose(); }
  });

  it('separates stationary overlapping workers without changing their orders', () => {
    const g = game();
    const site = storageSite(g.live.world, false);
    g.live.player.position.set(site.first.x + 10, g.live.world.heightAt(site.first.x + 10, site.first.z), site.first.z);
    const aino = g.addWorker('aino', site.first);
    const leena = g.addWorker('leena', site.first);
    aino.state.order = 'stay';
    leena.state.order = 'stay';
    for (let i = 0; i < 30; i++) { g.update(aino, 0.1); g.update(leena, 0.1); }
    expect(planetDistanceMeters(aino.actor.position, leena.actor.position)).toBeGreaterThanOrEqual(0.7);
    expect(aino.state.order).toBe('stay');
    expect(leena.state.order).toBe('stay');
    expect(aino.state.x).toBe(aino.actor.position.x);
    expect(leena.state.x).toBe(leena.actor.position.x);
    expect(g.warnings).toEqual([]);
  });

  it('follows around a short wall without crossing it or losing the order', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(0, 2, -3);
      const worker = f.addWorker('aino', { x: 0, z: 3 });
      worker.state.order = 'follow';
      f.structures.push({ id: 'wall', kind: 'wall', x: 0, z: 0, y: 2, level: 0, rotation: 0, open: false });
      for (let i = 0; i < 220; i++) {
        f.update(worker, 0.1);
        expect(Math.abs(worker.actor.position.x) < 1.35 && Math.abs(worker.actor.position.z) < 0.4).toBe(false);
        if (planetDistanceMeters(worker.actor.position, f.live.player.position) < 2.3) break;
      }
      expect(planetDistanceMeters(worker.actor.position, f.live.player.position)).toBeLessThan(2.3);
      expect(worker.state.order).toBe('follow');
      expect(f.warnings).toEqual([]);
    } finally { f.dispose(); }
  });

  it('backs off after an unavailable detour instead of probing every frame', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: false, reason: 'unavailable' });
      f.live.player.position.set(0, 2, -3);
      const worker = f.addWorker('aino', { x: 0, z: 3 });
      worker.state.order = 'follow';
      for (let i = -5; i <= 5; i++) {
        f.structures.push({ id: `wall-${i}`, kind: 'wall', x: i * 2, z: 0, y: 2, level: 0, rotation: 0, open: false });
      }
      for (let i = 0; i < 80 && worker.runtime.navigationRetry === 0; i++) f.update(worker, 0.1);
      expect(worker.runtime.navigationRetry).toBeGreaterThan(2.9);
      for (let i = 0; i < 10; i++) f.update(worker, 0.1);
      expect(worker.runtime.navigationRetry).toBeGreaterThan(1.9);
      expect(worker.runtime.navigationRetry).toBeLessThan(2.1);
      expect(worker.state.order).toBe('follow');
    } finally { f.dispose(); }
  });

  it('moves an actual follower through a multi-turn barrier route beyond two-leg detours', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(8, 2, 0);
      const worker = f.addWorker('aino', { x: 0, z: 0 });
      worker.state.order = 'follow';
      for (const [x, zs] of [[2, [-5, -3, -1, 1]], [4, [-1, 1, 3, 5]], [6, [-5, -3, -1, 1]]] as const) {
        for (const z of zs) f.structures.push({ id: `maze-${x}-${z}`, kind: 'wall', x, z, y: 2, rotation: 1, level: 0, open: false });
      }
      for (const z of [-4, 4]) for (const x of [-1, 1, 3, 5, 7, 9]) {
        f.structures.push({ id: `bound-${x}-${z}`, kind: 'wall', x, z, y: 2, rotation: 0, level: 0, open: false });
      }
      for (const x of [-2, 10]) for (const z of [-3, -1, 1, 3]) {
        f.structures.push({ id: `side-${x}-${z}`, kind: 'wall', x, z, y: 2, rotation: 1, level: 0, open: false });
      }
      let usedPlanner = false;
      for (let i = 0; i < 1600 && planetDistanceMeters(worker.actor.position, f.live.player.position) > 2.3; i++) {
        f.update(worker, 0.1);
        usedPlanner ||= worker.runtime.route?.search.status === 'found';
        expect(f.structures.some(piece => pieceBlocks(piece, worker.state.x, 2, worker.state.z, 0.349))).toBe(false);
      }
      expect(usedPlanner).toBe(true);
      expect(planetDistanceMeters(worker.actor.position, f.live.player.position)).toBeLessThan(2.3);
      expect(worker.state.order).toBe('follow');
      expect(f.warnings).toEqual([]);
    } finally { f.dispose(); }
  });

  it('discards cached probes on the shared construction revision and on task changes', () => {
    const f = fixture();
    try {
      vi.spyOn(f.live.world, 'heightAt').mockReturnValue(2);
      vi.spyOn(f.live.world, 'collisionObstacles').mockReturnValue({ complete: true, obstacles: [] });
      f.live.player.position.set(0, 2, -4);
      const worker = f.addWorker('aino', { x: 0, z: 3 });
      worker.state.order = 'follow';
      for (let i = -5; i <= 5; i++) f.structures.push({ id: `wall-${i}`, kind: 'wall', x: i * 2, z: 0, y: 2, rotation: 0, level: 0, open: false });
      for (let i = 0; i < 100 && !worker.runtime.route; i++) f.update(worker, 0.1);
      const search = worker.runtime.route!.search;
      expect(search).toBeDefined();
      f.live.revision++;
      f.update(worker, 0.1);
      expect(worker.runtime.route?.search).not.toBe(search);
      worker.state.order = 'stay';
      f.update(worker, 0.1);
      expect(worker.runtime.route).toBeUndefined();
    } finally { f.dispose(); }
  });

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

  it('delivers real counted cargo above legacy capacity only into reinforced Storage', () => {
    const g = game();
    const site = storageSite(g.live.world, false);
    g.live.player.position.set(site.storage.x + 120, 0, site.storage.z + 120);
    const storage = g.addStorage(site.storage, { ...emptyStock(), stone: STORAGE_CAPACITY });
    const worker = g.addWorker('aino', site.first);
    Object.assign(worker.state, { order: 'work', carrying: 2, hunger: 100, thirst: 100 });
    g.update(worker);
    expect(worker.state.carrying).toBe(2);
    expect(storage.contents.stone).toBe(2400);
    Object.assign(storage, { storageShelves: 1 });
    g.update(worker);
    expect(worker.state.carrying).toBe(0);
    expect(storage.contents.stone).toBe(2402);
    g.update(worker);
    expect(storage.contents.stone).toBe(2402);
    expect(g.saves).toHaveLength(1);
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
