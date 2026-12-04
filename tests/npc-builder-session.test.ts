import { afterEach, describe, expect, it, vi } from 'vitest';
import { Group, Scene, Vector3 } from 'three';
import { disposeCharacter } from '../src/characters';
import { floorSurface, pieceBlocks, type StructuralPiece } from '../src/construction';
import { planetDistanceMeters } from '../src/planet';
import { PlanetaryRuntimeFrame } from '../src/runtime-frame';
import type { RoadSegment } from '../src/roads';
import { createStructureCollisionQuery, createWildlifeCollision } from '../src/wildlife-collision';
import type { World } from '../src/world';
import { emptyStock } from '../src/storage';
import { createShelterGuestRuntime, inviteShelterGuest } from '../src/systems/ownership/guest-stays';
import { transferNpcBuilderSupply } from '../src/systems/npc/builder-transfer';
import { createNpcHomeSession, type NpcHomeSessionDependencies } from '../src/systems/npc/home-session';
import { npcHomePlan } from '../src/systems/npc/home-plan';
import { createAutonomousNpcRuntime, newWorkerRuntime } from '../src/systems/npc/runtime';
import { newAutonomousNpc } from '../src/systems/npc/workers';
import { newNpcProduction } from '../src/systems/npc/production';
import { stockTotal } from '../src/storage';
import { npcHomeStorage } from '../src/systems/npc/home-storage';
import { inspectResidenceOwnership } from '../src/systems/ownership/residence-ownership';

const actors: Group[] = [];
afterEach(() => {
  for (const actor of actors) disposeCharacter(actor);
  actors.length = 0;
});

function fixture(home = false) {
  const scene = new Scene();
  const actor = new Group();
  const player = new Group();
  const parkedVehicle = new Group();
  parkedVehicle.position.set(100, 3, 100);
  actors.push(actor, player, parkedVehicle);
  actor.position.set(0, 3, 5);
  player.position.set(-20, 3, 0);
  const state = newAutonomousNpc(19, actor.position.x, actor.position.z);
  state.y = 3;
  const structures: StructuralPiece[] = home ? npcHomePlan('leena', { x: 0, y: 3, z: 0 }) : [];
  if (home) {
    structures[0].owner = 'player';
    structures.find(piece => piece.kind === 'door')!.open = false;
    expect(inviteShelterGuest(structures, { x: 0, y: 3.18, z: 0 }, state).status).toBe('invited');
  }
  const roads: RoadSegment[] = [];
  const buildings: Array<ReturnType<NpcHomeSessionDependencies['buildingRecords']>[number]> = [];
  const world = {
    heightAt: vi.fn(() => 3), findNearest: vi.fn(() => undefined),
    resourcePosition: vi.fn(() => new Vector3()), resourceDistance: vi.fn(() => 0),
    treeHarvestState: vi.fn(() => undefined), workTree: vi.fn(() => undefined), gatherNearest: vi.fn(() => undefined),
    collisionObstacles: vi.fn(() => ({ complete: true, obstacles: [] })),
  } as unknown as World;
  let liveWorld = world;
  let revision = 0;
  let vehicle: ReturnType<NpcHomeSessionDependencies['vehicle']> = null;
  let station: ReturnType<NpcHomeSessionDependencies['station']> = null;
  const otherBodies: ReturnType<NpcHomeSessionDependencies['actors']>[number][] = [];
  const workerBody = () => ({ id: 'worker:aino', workerId: 'aino', position: actor.position, radius: 0.35, height: 1.8 });
  const playerBody = () => ({ id: 'player', position: player.position, radius: 0.35, height: 1.8 });
  const collision = createWildlifeCollision({
    animals: () => [], actors: () => [workerBody(), ...otherBodies].map(body => ({
      id: body.id, pose: { position: body.position, bottomY: body.position.y }, radius: body.radius, height: body.height,
    })),
    player: () => ({ body: { id: 'player', pose: { position: player.position, bottomY: player.position.y }, radius: 0.35, height: 1.8 }, driving: false }),
    rover: () => null, groundY: () => 3,
    obstacles: query => createStructureCollisionQuery(structures, buildings)(query),
  });
  const playerStock = { resources: { wood: 30, stone: 30, food: 1, water: 1 }, ingots: { iron: 10, glass: 5 }, tools: [] as ('axe' | 'pickaxe' | 'saw')[] };
  const doorStates: boolean[] = [];
  const save = vi.fn(async () => true);
  const deps: NpcHomeSessionDependencies = {
    world: () => liveWorld, structures: () => structures, buildingRecords: () => buildings, roads: () => roads,
    workers: () => [state], actors: () => [workerBody(), ...otherBodies], player: playerBody, vehicle: () => vehicle,
    station: () => station, animals: () => [], collision: () => collision, constructionRevision: () => revision,
    playerStock: () => playerStock, saveGame: save,
    refreshConstruction: () => {
      revision++;
      const door = structures.find(piece => piece.kind === 'door');
      if (door) doorStates.push(door.open);
    },
  };
  const guests = createShelterGuestRuntime({
    structures, get revision() { return revision; },
    visitor: id => id === state.id ? { person: state, position: actor.position, safe: true } : undefined,
    canOccupy: () => true,
  });
  deps.invitationTarget = id => guests.destinationFor(id) ?? null;
  deps.safeShelterTarget = id => guests.safeDestinationFor(id) ?? null;
  const session = createNpcHomeSession(deps);
  const clock = { minute: home ? 30 : 720 };
  let nearWater = (_point: { x: number; z: number }) => false;
  const runtime = createAutonomousNpcRuntime({
    get world() { return liveWorld; }, player, vehicle: parkedVehicle, seed: 19, get gameMinutes() { return clock.minute; }, driving: false,
    serviceStation: null, buildingRecords: buildings, structures, enemies: [], wildlife: [], scene,
    effects: { burst: vi.fn() }, runtimeFrame: new PlanetaryRuntimeFrame({ x: 0, z: 0 }), wildlifeCollision: collision,
    homeBuilder: session.homeBuilder, shelterDestination: session.shelterDestination, nearWaterAt: point => nearWater(point),
    passages: session.passages,
    goalWaypoint: session.goalWaypoint, get navigationRevision() { return revision; },
    worldDistance: (a, b) => planetDistanceMeters(a, b),
    workerSurface: (x, z, y) => floorSurface(structures, x, z, y, 3, 0.35),
    reportCollisionUnavailable: vi.fn(), damagePlayer: vi.fn(), saveGame: save, animateCharacter: vi.fn(),
  });
  const workerRuntime = newWorkerRuntime();
  const path: Vector3[] = [];
  function tick() {
    runtime.updateAutonomousNpc(0.1, 1, actor, state, workerRuntime);
    guests.update(0.1, { day: 1, minute: clock.minute });
    path.push(actor.position.clone());
  }
  return {
    actor, player, state, structures, buildings, roads, world, playerStock, session, deps, guests, save, doorStates, otherBodies, tick, path, clock,
    replaceWorld(next: World) { liveWorld = next; },
    nearWater(sample: typeof nearWater) { nearWater = sample; },
    continueGame() {
      const saved = structuredClone({ worker: state, structures, buildings });
      for (const key of Object.keys(state)) delete (state as unknown as Record<string, unknown>)[key];
      Object.assign(state, saved.worker);
      actor.position.set(state.x, state.y ?? 3, state.z);
      structures.splice(0, structures.length, ...saved.structures);
      buildings.splice(0, buildings.length, ...saved.buildings);
      session.reset();
      deps.refreshConstruction();
      delete workerRuntime.route; delete workerRuntime.transit;
      Object.assign(workerRuntime, newWorkerRuntime());
      return saved;
    },
    vehicle(value: typeof vehicle) { vehicle = value; }, station(value: typeof station) { station = value; },
  };
}

describe('NPC home live session adapter', () => {
  it('produces into home Storage, returns remaining counted supplies before shelter and drinks its real home stock', () => {
    const f = fixture();
    f.state.order = 'work';
    f.state.production = newNpcProduction();
    f.nearWater(point => point.z > 8);
    f.structures.push(...npcHomePlan('aino', { x: 12, y: 3, z: 0 }));
    f.structures.find(piece => piece.kind === 'door')!.open = false;
    const store: (typeof f.buildings)[number] = { kind: 'storage', x: 0, y: 3, z: 0, rotation: 0, owner: 'aino',
      contents: { ...emptyStock(), wood: 3 } };
    const home: (typeof f.buildings)[number] = { kind: 'storage', x: 16, y: 3, z: 0, rotation: 0, owner: 'aino',
      contents: emptyStock() };
    f.buildings.push(store, home);
    const total = () => f.buildings.reduce((n, s) => n + stockTotal(s.contents!), 0) + stockTotal(f.state.production!.cargo);
    let shoreReached = false;
    for (let i = 0; i < 2000 && home.contents!.water < 1; i++) {
      f.tick(); shoreReached ||= f.actor.position.z > 8;
      expect(total()).toBe(3);
    }
    expect(shoreReached).toBe(true);
    expect(home.contents!.water, JSON.stringify({ state: f.state, position: f.actor.position })).toBe(1);
    expect(store.contents!.water).toBe(0);
    expect(f.state.production.cargo.wood).toBe(2);
    expect(planetDistanceMeters(f.actor.position, home)).toBeLessThan(1.35);
    f.continueGame();
    f.clock.minute = 30;
    // Being beside the home is not delivery: wait for actual enclosed shelter.
    for (let i = 0; i < 2000 && (Math.abs(f.actor.position.x - 12) > 0.75
      || Math.abs(f.actor.position.z) > 0.75 || f.structures.find(p => p.kind === 'door')!.open); i++) f.tick();
    expect(f.actor.position.x).toBeGreaterThan(11.5);
    expect(f.structures.find(piece => piece.kind === 'door')!.open).toBe(false);
    expect(f.state.activity).toBe('sheltering');
    expect(f.buildings[1].contents).toMatchObject({ wood: 2, water: 1 });
    expect(stockTotal(f.state.production!.cargo)).toBe(0);
    expect(total()).toBe(3);
    f.state.thirst = 55;
    for (let i = 0; i < 2000 && f.buildings[1].contents!.water > 0; i++) f.tick();
    expect(f.buildings[1].contents!.water, JSON.stringify({ state: f.state, position: f.actor.position })).toBe(0);
    expect(f.state.thirst).toBeGreaterThan(80);
    expect(f.buildings[1].contents!.wood).toBe(2);
    expect(total()).toBe(2); // One real unit was consumed for hydration.
  });

  it('retains home-bound cargo across a private/occupied passage and Continue, then physically stocks the authorized home', () => {
    const f = fixture();
    f.state.order = 'work';
    f.state.production = newNpcProduction();
    Object.assign(f.state.production.cargo, { water: 1, wood: 2 });
    f.actor.position.set(4, 3, 0);
    Object.assign(f.state, { x: 4, y: 3, z: 0 });
    f.clock.minute = 30;
    f.structures.push(...npcHomePlan('aino', { x: 8, y: 3, z: 0 }));
    f.structures.find(p => p.kind === 'door')!.open = false;
    const barrier: StructuralPiece = { id: 'supply-door', kind: 'door', x: 5, y: 3, z: 0, rotation: 1, level: 0, open: false };
    f.structures.push(barrier, { ...barrier, id: 'supply-frame', kind: 'doorframe' });
    f.structures.push({ ...barrier, id: 'supply-before', kind: 'floor', x: 4, rotation: 0, owner: 'aino' },
      { ...barrier, id: 'supply-after', kind: 'floor', x: 6, rotation: 0, owner: 'leena' });
    for (let z = -20; z <= 20; z += 2) if (z) f.structures.push({ ...barrier, id: `supply-wall:${z}`, kind: 'wall', z });
    f.buildings.push({ kind: 'storage', x: 12, y: 3, z: 0, rotation: 0, owner: 'aino', contents: emptyStock() });
    expect(npcHomeStorage(f.state, f.structures, f.buildings),
      JSON.stringify(inspectResidenceOwnership(f.structures, { x: 8, y: 3.18, z: 0 }))).toBe(f.buildings[0]);
    const total = () => stockTotal(f.buildings[0].contents!) + stockTotal(f.state.production!.cargo);
    for (let i = 0; i < 200; i++) { f.tick(); expect(total()).toBe(3); }
    expect(f.buildings[0].contents!.water).toBe(0);
    expect(barrier.open).toBe(false);
    expect(f.actor.position.x).toBeLessThan(5);
    const saved = f.continueGame();
    expect(saved.worker.production?.cargo).toMatchObject({ wood: 2, water: 1 });
    const door = f.structures.find(p => p.id === 'supply-door')!;
    f.structures.find(p => p.id === 'supply-after')!.owner = 'aino';
    f.player.position.set(4.2, 3.18, 0.65);
    for (let i = 0; i < 200; i++) { f.tick(); expect(total()).toBe(3); }
    expect(door.open).toBe(false);
    expect(stockTotal(f.buildings[0].contents!)).toBe(0);
    f.player.position.set(-20, 3, 0);
    // Revoking the destination also prevents a deferred transfer after reload.
    f.buildings[0].owner = 'player';
    f.continueGame();
    for (let i = 0; i < 100; i++) f.tick();
    expect(stockTotal(f.buildings[0].contents!)).toBe(0);
    expect(total()).toBe(3);
    f.buildings[0].owner = 'aino';
    for (let i = 0; i < 2200 && stockTotal(f.buildings[0].contents!) < 3; i++) {
      f.tick(); expect(total()).toBe(3);
    }
    expect(f.buildings[0].contents, JSON.stringify({ state: f.state, position: f.actor.position })).toMatchObject({ wood: 2, water: 1 });
    expect(planetDistanceMeters(f.actor.position, f.buildings[0])).toBeLessThan(1.35);
    expect(stockTotal(f.state.production!.cargo)).toBe(0);
    expect(f.path.every(point => f.structures.filter(piece => piece.kind === 'wall').every(piece =>
      !pieceBlocks(piece, point.x, point.y, point.z, 0.349)))).toBe(true);
    expect(f.structures.find(p => p.id === 'supply-door')!.open).toBe(false);
  });
  it('withdraws actual owned Storage building stock only through physical access and stops when ownership changes', () => {
    const f = fixture();
    f.state.homeBuild = { version: 2, site: { x: 0, y: 3, z: 0 }, stage: 0, workSeconds: 0 };
    const store: (typeof f.buildings)[number] = { kind: 'storage', x: 0, y: 3, z: 7, rotation: 0, owner: 'aino',
      contents: { ...emptyStock(), stone: 16, wood: 40, glass: 2 } };
    f.buildings.push(store);
    for (let i = 0; i < 1600 && store.contents!.stone === 16; i++) f.tick();
    expect(store.contents!.stone, JSON.stringify({ position: f.actor.position, state: f.state })).toBe(13);
    expect(f.state.inventory?.stone).toBe(3);
    expect(planetDistanceMeters(f.actor.position, store)).toBeLessThan(1.35);
    store.owner = 'player';
    const before = structuredClone(store.contents);
    for (let i = 0; i < 250; i++) f.tick();
    expect(store.contents).toEqual(before);
    expect(f.state.inventory?.stone).toBe(3);
    expect(f.state.homeBuild.stage).toBe(0);
    expect(f.save).toHaveBeenCalled();
  });

  it('routes an ordinary owned-room goal through a real door, recloses it and resumes after reset', () => {
    const f = fixture();
    f.structures.push(...npcHomePlan('aino', { x: 0, y: 3, z: 0 }, 2));
    for (const piece of f.structures) if (piece.kind === 'door') piece.open = false;
    f.actor.position.set(0, 3.18, 0);
    Object.assign(f.state, { x: 0, y: 3.18, z: 0 });
    const job = vi.spyOn(f.session.homeBuilder, 'update').mockReturnValue({ activity: 'building', destination: { x: 2, y: 3.18, z: 0 } });
    const internal = () => f.structures.find(piece => piece.kind === 'door' && piece.x === 1)!;
    for (let i = 0; i < 400 && (f.actor.position.x < 1.8 || internal().open); i++) f.tick();
    expect(f.actor.position.x, JSON.stringify({ position: f.actor.position, doors: f.doorStates,
      waypoint: f.session.goalWaypoint(f.state, { x: 2, y: 3.18, z: 0 }) })).toBeGreaterThan(1.8);
    expect(internal().open).toBe(false);
    expect(f.doorStates).toEqual([true, false]);
    expect(f.path.every(point => f.structures.filter(piece => piece.kind === 'wall').every(piece =>
      !pieceBlocks(piece, point.x, point.y, point.z, 0.35)))).toBe(true);

    f.structures.splice(0, f.structures.length, ...structuredClone(f.structures));
    f.session.reset();
    f.deps.refreshConstruction();
    job.mockReturnValue({ activity: 'building', destination: { x: 0, y: 3.18, z: 0 } });
    for (let i = 0; i < 400 && (f.actor.position.x > 0.2 || internal().open); i++) f.tick();
    expect(f.actor.position.x).toBeLessThan(0.2);
    expect(internal().open).toBe(false);
  });

  it('does not turn a proposed ordinary job goal into permission to enter another owner’s rooms', () => {
    const f = fixture();
    f.structures.push(...npcHomePlan('leena', { x: 0, y: 3, z: 0 }, 2));
    for (const piece of f.structures) if (piece.kind === 'door') piece.open = false;
    f.actor.position.set(0, 3.18, 0);
    vi.spyOn(f.session.homeBuilder, 'update').mockReturnValue({ activity: 'building', destination: { x: 2, y: 3.18, z: 0 } });
    for (let i = 0; i < 250; i++) f.tick();
    expect(f.doorStates).toEqual([]);
    expect(f.actor.position.x).toBeLessThan(1);
    expect(f.structures.filter(piece => piece.kind === 'door').every(piece => !piece.open)).toBe(true);
  });

  it('physically builds two owned rooms from a finite pack source with support and body collision enabled', () => {
    const f = fixture();
    f.state.homeBuild = { version: 2, site: { x: 0, y: 3, z: 0 }, stage: 0, workSeconds: 0 };
    const supply = { id: 'paid-home-pack', owner: 'aino' as const, x: 0, y: 3, z: 7,
      stock: { wood: 40, stone: 16, glass: 2 } };
    f.deps.supplies = () => [supply];
    for (let i = 0; i < 12000 && f.state.homeBuild.stage < 15; i++) f.tick();
    expect(f.state.homeBuild.stage, JSON.stringify({ state: f.state, position: f.actor.position })).toBe(15);
    expect(f.structures).toHaveLength(15);
    expect(f.structures.filter(piece => piece.owner === 'aino')).toHaveLength(2);
    expect(f.structures.filter(piece => piece.kind === 'door')).toHaveLength(3);
    expect(f.structures.filter(piece => piece.kind === 'roof')).toHaveLength(2);
    // The full path was moved by the real shared collision query, not assigned.
    for (let i = 1; i < f.path.length; i++) expect(planetDistanceMeters(f.path[i - 1], f.path[i])).toBeLessThan(0.15);
    expect(supply.stock.wood).toBeLessThan(40);
    expect(supply.stock.stone + (f.state.inventory?.stone ?? 0)).toBe(8);
    expect(supply.stock.glass + (f.state.inventory?.glass ?? 0)).toBe(1);
    expect(f.save).toHaveBeenCalled();
    f.clock.minute = 30;
    for (let i = 0; i < 1200 && f.structures.some(piece => piece.kind === 'door' && piece.open); i++) f.tick();
    expect(f.structures.filter(piece => piece.kind === 'door').every(piece => !piece.open)).toBe(true);
    expect(f.actor.position.z).toBeLessThan(0.7);
  });

  it('finishes every paid stage from normal player resource transfers through the executable adapter', () => {
    const f = fixture();
    f.state.homeBuild = { version: 1, site: { x: 0, y: 3, z: 0 }, stage: 0, workSeconds: 0 };
    const give = (material: 'wood' | 'stone' | 'glass', amount: number) => {
      f.player.position.set(f.actor.position.x, 3, f.actor.position.z + 1);
      expect(f.session.transferSupply('aino', material, amount).ok).toBe(true);
      f.player.position.set(-20, 3, 0);
    };
    const until = (stage: number) => {
      for (let i = 0; i < 1200 && f.state.homeBuild!.stage < stage; i++) f.tick();
      expect(f.state.homeBuild!.stage).toBe(stage);
    };
    give('stone', 4);
    until(1);
    give('wood', 6);
    until(4);
    give('wood', 6);
    until(7);
    give('wood', 1);
    give('glass', 1);
    until(8);
    expect(f.structures).toHaveLength(8);
    expect(f.structures[0].owner).toBe('aino');
    expect(f.playerStock.resources.wood).toBe(17);
    expect(f.playerStock.resources.stone).toBe(26);
    expect(f.playerStock.ingots.glass).toBe(4);
    f.clock.minute = 30;
    for (let i = 0; i < 500 && f.structures.find(piece => piece.kind === 'door')!.open; i++) f.tick();
    expect(f.structures.find(piece => piece.kind === 'door')!.open).toBe(false);
    expect(planetDistanceMeters(f.actor.position, { x: 0, z: 0 })).toBeLessThan(0.8);
  });

  it('routes a non-follower through an authorized closed door, safely closes inside, then earns real overnight trust', () => {
    const f = fixture(true);
    expect(f.state.order).toBeUndefined();
    const door = f.structures.find(piece => piece.kind === 'door')!;
    for (let i = 0; i < 2500 && (f.structures[0].shelterGuest?.shelteredSeconds ?? 0) < 120; i++) f.tick();
    expect(f.doorStates).toEqual([true, false]);
    expect(door.open).toBe(false);
    expect(f.state.activity, JSON.stringify({ state: f.state, actor: f.actor.position, floor: f.structures[0] })).toBe('sheltering');
    expect(f.structures[0].shelterGuest?.welcomed).toBeUndefined();
    f.clock.minute = 360;
    for (let i = 0; i < 20 && !f.structures[0].shelterGuest?.welcomed; i++) f.tick();
    expect(f.structures[0].shelterGuest?.welcomed).toBe(true);
    expect(f.state.trust).toBe(70);
    expect(planetDistanceMeters(f.actor.position, { x: 0, z: 0 })).toBeLessThan(0.4);
    for (let i = 1; i < f.path.length; i++) expect(planetDistanceMeters(f.path[i - 1], f.path[i])).toBeLessThan(0.15);
    // During passage only the authorized door changes; no wall is removed or traversed.
    expect(f.structures.filter(piece => piece.kind === 'wall')).toHaveLength(2);
    expect(f.path.every(point => f.structures.filter(piece => piece.kind === 'wall')
      .every(piece => !pieceBlocks(piece, point.x, point.y, point.z, 0.35)))).toBe(true);
    for (let i = 0; i < 500 && (f.actor.position.z < 2.55 || door.open); i++) f.tick();
    expect(f.actor.position.z).toBeGreaterThan(2.5);
    expect(door.open).toBe(false);
    expect(f.state.trust).toBe(70);
  });

  it('refuses private homes without a real invitation, even if a callback proposes the center', () => {
    const f = fixture(true);
    delete f.structures[0].shelterGuest;
    f.deps.invitationTarget = () => ({ x: 0, y: 3.18, z: 0 });
    f.deps.safeShelterTarget = () => ({ x: 0, y: 3.18, z: 0 });
    for (let i = 0; i < 40; i++) f.tick();
    expect(f.doorStates).toEqual([]);
    expect(f.actor.position.z).toBeGreaterThan(2);
  });

  it('leaves a closed invited home at dawn, secures the door and resumes normal work without crossing walls', () => {
    const f = fixture(true);
    f.actor.position.set(0, 3.18, 0);
    f.clock.minute = 720;
    f.state.hunger = 100;
    f.state.thirst = 100;
    const door = f.structures.find(piece => piece.kind === 'door')!;
    for (let i = 0; i < 500 && (f.actor.position.z < 2.55 || door.open || f.doorStates.length < 2); i++) f.tick();
    expect(f.actor.position.z).toBeGreaterThan(2.5);
    expect(f.doorStates).toEqual([true, false]);
    expect(door.open).toBe(false);
    expect(f.state.order).toBeUndefined();
    expect(f.path.some(point => Math.abs(point.x) < 0.2 && Math.abs(point.z - 1) < 0.2)).toBe(true);
    expect(f.path.every(point => f.structures.filter(piece => piece.kind === 'wall')
      .every(piece => !pieceBlocks(piece, point.x, point.y, point.z, 0.35)))).toBe(true);
  });

  it('resumes saved invitation transit after reset even though the temporarily open home is not secure', () => {
    const f = fixture(true);
    for (let i = 0; i < 200 && !f.structures.find(piece => piece.kind === 'door')!.open; i++) f.tick();
    expect(f.structures.find(piece => piece.kind === 'door')!.open).toBe(true);
    expect(f.guests.destinationFor('aino')).toBeUndefined();
    const saved = structuredClone({ worker: f.state, pieces: f.structures });
    f.structures.splice(0, f.structures.length, ...saved.pieces);
    Object.assign(f.state, saved.worker);
    f.session.reset();
    f.guests.reset();
    for (let i = 0; i < 500 && f.structures.find(piece => piece.kind === 'door')!.open; i++) f.tick();
    expect(f.structures.find(piece => piece.kind === 'door')!.open).toBe(false);
    expect(f.doorStates).toEqual([true, false]);
    expect(planetDistanceMeters(f.actor.position, { x: 0, z: 0 })).toBeLessThan(0.8);
  });

  it('lets an invited follower leave safely after reset without opening through a bystander', () => {
    const f = fixture(true);
    f.actor.position.set(0, 3.18, 0);
    f.state.order = 'follow';
    const door = f.structures.find(piece => piece.kind === 'door')!;
    f.otherBodies.push({ id: 'bystander', position: { x: -0.5, y: 3, z: 0.5 }, radius: 0.35, height: 1.8 });
    for (let i = 0; i < 30; i++) f.tick();
    expect(door.open).toBe(false);
    f.otherBodies.length = 0;
    for (let i = 0; i < 200 && f.actor.position.z < 1.3; i++) f.tick();
    expect(door.open).toBe(true);
    expect(f.actor.position.z).toBeGreaterThan(1.3);
    f.session.reset();
    for (let i = 0; i < 500 && door.open; i++) f.tick();
    expect(door.open).toBe(false);
    expect(f.state.order).toBe('follow');
    expect(f.actor.position.z).toBeGreaterThan(2.5);
  });

  it('refuses to open a guest door when another body occupies the actual swept sector', () => {
    const f = fixture(true);
    f.otherBodies.push({ id: 'bystander', position: { x: -0.5, y: 3, z: 0.5 }, radius: 0.35, height: 1.8 });
    for (let i = 0; i < 100; i++) f.tick();
    expect(f.doorStates).toEqual([]);
    expect(f.structures.find(piece => piece.kind === 'door')!.open).toBe(false);
    f.otherBodies.length = 0;
    for (let i = 0; i < 400 && f.doorStates.length < 2; i++) f.tick();
    expect(f.doorStates).toEqual([true, false]);
  });

  it('uses the replacement World immediately and fails closed on incomplete queries', () => {
    const f = fixture();
    const point = { x: 30, y: 3, z: 30 };
    expect(f.session.siteClear(point, f.state)).toBe(true);
    const next = { ...f.world, collisionObstacles: vi.fn(() => ({ complete: false, reason: 'unavailable' })) } as unknown as World;
    f.replaceWorld(next);
    expect(f.session.siteClear(point, f.state)).toBe(false);
    expect(next.collisionObstacles).toHaveBeenCalled();
    f.session.reset();
    expect(f.session.siteClear(point, f.state)).toBe(false);
  });

  it('protects roads, station, vehicles, buildings and living actors at candidate sites', () => {
    const f = fixture();
    const point = { x: 30, y: 3, z: 30 };
    f.roads.push({ id: 'road', kind: 'dirt', x: 30, z: 30, height: 3, width: 2, rotation: 0 });
    expect(f.session.siteClear(point, f.state)).toBe(false);
    f.roads.length = 0;
    f.vehicle({ position: point });
    expect(f.session.siteClear(point, f.state)).toBe(false);
    f.vehicle(null);
    f.otherBodies.push({ id: 'other', position: point, radius: 0.35, height: 1.8 });
    expect(f.session.siteClear(point, f.state)).toBe(false);
    f.otherBodies.length = 0;
    f.deps.buildingRecords = () => [{ kind: 'storage', ...point }];
    expect(f.session.siteClear(point, f.state)).toBe(false);
  });

  it('transfers finite player material/tool stocks only to a reachable selected worker', () => {
    const f = fixture();
    expect(f.session.transferSupply('aino', 'wood', 2)).toEqual({ ok: false, reason: 'out-of-reach' });
    f.player.position.set(0, 3, 6);
    f.state.inventory = { food: 1, water: 1, wood: 1 };
    expect(f.session.transferSupply('aino', 'wood', 2).ok).toBe(true);
    expect(f.playerStock.resources.wood).toBe(28);
    expect(f.state.inventory).toEqual({ food: 1, water: 1, wood: 3 });
    expect(f.session.transferSupply('aino', 'glass', 1).ok).toBe(true);
    expect(f.playerStock.ingots.glass).toBe(4);
    expect(f.session.transferSupply('aino', 'saw')).toEqual({ ok: true, amount: 1, fabricated: true });
    expect(f.playerStock.resources.wood).toBe(26);
    expect(f.playerStock.ingots.iron).toBe(8);
    expect(f.state.equipment?.saw).toBe(true);
    expect(f.session.transferSupply('aino', 'saw')).toEqual({ ok: false, reason: 'already-equipped' });
    expect(f.save).toHaveBeenCalledTimes(3);
  });
});

describe('NPC builder supply conservation', () => {
  it('debits an explicitly counted saw and never silently replaces it with a free enum selection', () => {
    const worker = newAutonomousNpc(1, 0, 0);
    const source = { resources: { wood: 0, stone: 0, food: 0, water: 0 }, ingots: { iron: 0, glass: 0 }, tools: ['saw' as const] };
    expect(transferNpcBuilderSupply(source, worker, 'saw')).toEqual({ ok: true, amount: 1, fabricated: false });
    expect(source.tools).toEqual([]);
    expect(transferNpcBuilderSupply(source, newAutonomousNpc(2, 0, 0), 'saw')).toEqual({ ok: false, reason: 'insufficient-stock' });
  });

  it('rejects invalid quantities, insufficient stock and full packs without changing either side', () => {
    const worker = newAutonomousNpc(1, 0, 0);
    worker.inventory = { food: 1, wood: 6 };
    const source = { resources: { wood: 1, stone: 1, food: 0, water: 0 }, ingots: { iron: 0, glass: 0 } };
    const before = JSON.stringify([source, worker]);
    expect(transferNpcBuilderSupply(source, worker, 'wood', -1).ok).toBe(false);
    expect(transferNpcBuilderSupply(source, worker, 'glass').ok).toBe(false);
    expect(transferNpcBuilderSupply(source, worker, 'stone').ok).toBe(false);
    expect(transferNpcBuilderSupply(source, worker, 'saw').ok).toBe(false);
    expect(JSON.stringify([source, worker])).toBe(before);
  });
});
