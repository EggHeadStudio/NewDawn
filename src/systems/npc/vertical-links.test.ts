import { describe, expect, it, vi } from 'vitest';
import { Group, Scene } from 'three';
import { FLOOR_HEIGHT, floorSurface, type StructuralPiece } from '../../construction';
import { planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import { createStructureCollisionQuery, createWildlifeCollision } from '../../wildlife-collision';
import type { World } from '../../world';
import { createNpcRouteSearch, navigationDistance } from './navigation';
import { createNpcVerticalLinks, type NpcTravelPoint } from './vertical-links';
import { createAutonomousNpcRuntime, newWorkerRuntime } from './runtime';
import { createWorkerSurface } from './surface';
import { isAutonomousNpc, newAutonomousNpc } from './workers';
import { createTaruRuntime, type TaruRuntimeDependencies } from './taru-runtime';
import type { BuildingRecord } from '../construction/build-runtime';
import { emptyStock } from '../../storage';
import { createNpcHomeSession } from './home-session';
import type { NpcPassageOperations } from './passages';

function fixture(kind: 'stairs' | 'ladder') {
  const y = 3, top = y + FLOOR_HEIGHT;
  const p = (id: string, kind: StructuralPiece['kind'], x: number, z: number, elevation = y, rotation: 0 | 1 = 0): StructuralPiece =>
    ({ id, kind, x, z, y: elevation, rotation, level: elevation === y ? 0 : 1, open: kind === 'hatch',
      ...(['floor', 'hatch'].includes(kind) ? { owner: 'aino' as const } : {}) });
  const pieces = [p('base', 'floor', 0, 0), p('ascent', kind === 'ladder' ? 'woodLadder' : kind, 0, 0), p('landing', 'floor', 0, 2, top),
    p('support-left', 'wall', -1, 2, y, 1), p('support-right', 'wall', 1, 2, y, 1)];
  if (kind === 'ladder') pieces.push(p('hatch', 'hatch', 0, 0, top),
    p('shaft-left', 'wall', -1, 0, y, 1), p('shaft-right', 'wall', 1, 0, y, 1));
  const actor = new Group(), player = new Group(), vehicle = new Group();
  actor.position.set(0, y, -2);
  player.position.set(0, top + 0.18, 2);
  vehicle.position.set(100, 3, 100);
  let revision = 0, unavailable = false, actorId = 'worker:aino';
  const buildings: Group[] = [], buildingRecords: BuildingRecord[] = [];
  const collision = createWildlifeCollision({
    animals: () => [], actors: () => [{ id: actorId, pose: { position: actor.position, bottomY: actor.position.y }, radius: 0.35, height: 1.8 }],
    player: () => ({ body: { id: 'player', pose: { position: player.position, bottomY: player.position.y }, radius: 0.35, height: 1.8 }, driving: false }),
    rover: () => null, groundY: () => y,
    obstacles: query => unavailable ? { complete: false, reason: 'unavailable' } : createStructureCollisionQuery(pieces, buildingRecords)(query),
  });
  const clear = (from: NpcTravelPoint, to: NpcTravelPoint) => collision.moveBody({
    body: { id: actorId, pose: { position: from, bottomY: from.y }, radius: 0.35, height: 1.8 },
    to: { position: to, bottomY: to.y }, dt: 0,
  }).status === 'clear';
  const vertical = createNpcVerticalLinks({ structures: () => pieces, revision: () => revision, ground: () => y, clear });
  const state = newAutonomousNpc(19, actor.position.x, actor.position.z);
  Object.assign(state, { y, order: 'follow', hunger: 100, thirst: 100 });
  const world = { heightAt: () => y, findNearest: () => undefined, collisionObstacles: () => ({ complete: true, obstacles: [] }) } as unknown as World;
  const support = createWorkerSurface({ world, structures: pieces });
  const save = vi.fn(async () => true);
  let passages: NpcPassageOperations | undefined;
  const runtime = createAutonomousNpcRuntime({
    world, player, vehicle, seed: 19, gameMinutes: 720, driving: false, serviceStation: null, buildingRecords: [], structures: pieces,
    enemies: [], wildlife: [], scene: new Scene(), effects: { burst: vi.fn() }, runtimeFrame: new PlanetaryRuntimeFrame({ x: 0, z: 0 }),
    wildlifeCollision: collision, get navigationRevision() { return revision; }, nearWaterAt: () => false,
    get passages() { return passages; },
    worldDistance: (a, b) => planetDistanceMeters(a, b), workerSurface: support.workerSurface,
    reportCollisionUnavailable: vi.fn(), damagePlayer: vi.fn(), saveGame: save, animateCharacter: vi.fn(),
  });
  const workerRuntime = newWorkerRuntime();
  return { y, top, pieces, actor, player, state, vertical, clear, support, save, workerRuntime,
    continueFromAnchor() {
      const saved = structuredClone(state);
      expect(isAutonomousNpc(saved)).toBe(true);
      support.placeWorkerOnSurface(actor, saved);
      Object.assign(state, saved);
      delete state.navigationAnchor;
      delete workerRuntime.route; delete workerRuntime.transit;
      Object.assign(workerRuntime, newWorkerRuntime());
    },
    enablePassages() {
      const session = createNpcHomeSession({
        world: () => world, structures: () => pieces, buildingRecords: () => buildingRecords, roads: () => [],
        workers: () => [state], actors: () => [{ id: 'worker:aino', workerId: 'aino', position: actor.position, radius: 0.35, height: 1.8 }],
        player: () => ({ id: 'player', position: player.position, radius: 0.35, height: 1.8 }),
        vehicle: () => null, station: () => null, animals: () => [], collision: () => collision,
        constructionRevision: () => revision, playerStock: () => ({ resources: { wood: 0, stone: 0, food: 0, water: 0 }, ingots: { iron: 0, glass: 0 } }),
        refreshConstruction: () => { revision++; support.placeWorkerOnSurface(actor, state); }, saveGame: save,
      });
      passages = session.passages;
      return passages;
    },
    tick: () => runtime.updateAutonomousNpc(0.1, 1, actor, state, workerRuntime),
    taru() {
      actorId = 'worker:taru'; player.position.set(20, y, 20);
      for (const floor of pieces) if (floor.owner) floor.owner = 'taru';
      for (const x of [-2, 0, 2]) for (const z of [2, 4]) if (x || z !== 2) {
        pieces.push({ ...p(`platform:${x}:${z}`, 'floor', x, z, top), owner: 'taru' });
      }
      const store: BuildingRecord = { kind: 'storage', x: 0, y: top + 0.18, z: 3.4,
        rotation: Math.PI, owner: 'taru', charge: 0, powered: false, contents: emptyStock() };
      buildingRecords.push(store);
      const model = new Group(); model.position.set(store.x, store.y, store.z); buildings.push(model);
      const deps: TaruRuntimeDependencies = {
        world, npc: actor, npcState: { recruited: true, job: 'stone', carrying: 'stone', carryingAmount: 2 },
        npcGeographic: planetPositionToGeographic(actor.position.x, actor.position.z, actor.position.y), buildings, buildingRecords, structures: pieces,
        serviceStation: null, enemies: [], runtimeFrame: new PlanetaryRuntimeFrame({ x: 0, z: 0 }), wildlifeCollision: collision,
        get navigationRevision() { return revision; }, reportCollisionUnavailable: vi.fn(), worldDistance: () => Infinity,
        updateResources: vi.fn(), updateObjective: vi.fn(), saveGame: save, animateCharacter: vi.fn(),
      };
      const taru = createTaruRuntime(deps);
      return { deps, store, tick: () => taru.updateNpc(0.1) };
    },
    changed() { revision++; }, unavailable() { unavailable = true; } };
}

describe('explicit supported NPC vertical links', () => {
  it.each(['stairs', 'ladder'] as const)('combines an operated closed door with %s and a closed hatch in one bounded route', kind => {
    const f = fixture(kind);
    f.actor.position.z = -5;
    f.state.z = -5;
    const door: StructuralPiece = { id: 'mixed-door', kind: 'door', x: 0, y: f.y, z: -3, rotation: 0, level: 0, open: false };
    f.pieces.push(door, { ...door, id: 'mixed-frame', kind: 'doorframe' });
    for (const x of [-10, -8, -6, -4, -2, 2, 4, 6, 8, 10]) f.pieces.push({ ...door, id: `wall:${x}`, kind: 'wall', x });
    const hatch = f.pieces.find(p => p.kind === 'hatch');
    if (hatch) hatch.open = false;
    f.enablePassages();
    let sawDoor = false, sawAscent = false, continued = false, maxStep = 0, maxTransitStep = 0;
    for (let i = 0; i < 2400 && (f.actor.position.y < f.top + 0.17 || f.workerRuntime.transit); i++) {
      const before = f.actor.position.clone();
      f.tick();
      maxStep = Math.max(maxStep, navigationDistance(before, f.actor.position));
      if (f.workerRuntime.transit) maxTransitStep = Math.max(maxTransitStep, navigationDistance(before, f.actor.position));
      sawDoor ||= f.workerRuntime.transit?.link.id.startsWith('door:') ?? false;
      if (f.workerRuntime.transit?.link.id === 'ascent:up') {
        sawAscent = true;
        const saved = structuredClone(f.state);
        expect(isAutonomousNpc(saved)).toBe(true);
        const restored = new Group();
        f.support.placeWorkerOnSurface(restored, saved);
        expect(navigationDistance(restored.position, f.state.navigationAnchor!)).toBeLessThan(0.2);
        if (!continued && f.actor.position.y > f.y + 0.6) {
          f.continueFromAnchor();
          continued = true;
        }
      }
    }
    expect({ sawDoor, sawAscent }, JSON.stringify({ position: f.actor.position, route: f.workerRuntime.route?.search.status,
      point: f.workerRuntime.route?.path[0], transit: f.workerRuntime.transit?.link.id })).toEqual({ sawDoor: true, sawAscent: true });
    expect(maxStep, 'ordinary movement may step onto the existing 18 cm floor slab').toBeLessThan(0.25);
    expect(maxTransitStep, 'passage motion is rate-limited to 1.15 m/s').toBeLessThan(0.15);
    expect(continued).toBe(true);
    expect(f.actor.position.y).toBeCloseTo(f.top + 0.18);
    expect(door.open).toBe(false);
    if (hatch) expect(hatch.open).toBe(false);
    expect(f.state.navigationAnchor).toBeUndefined();
  });

  it('keeps a private door and a body-blocked swing closed, then uses the released authorized passage', () => {
    const f = fixture('stairs');
    f.actor.position.z = -5;
    const door: StructuralPiece = { id: 'permission-door', kind: 'door', x: 0, y: f.y, z: -3, rotation: 0, level: 0, open: false };
    f.pieces.push(door, { ...door, id: 'permission-frame', kind: 'doorframe' });
    const privateFloor: StructuralPiece = { ...door, id: 'permission-floor', kind: 'floor', z: -4, owner: 'leena' };
    f.pieces.push(privateFloor);
    const operations = f.enablePassages();
    expect(operations.allowed(f.state, door)).toBe(false);
    expect(operations.operate(f.state, door, true)).toBe(false);
    privateFloor.owner = 'aino';
    f.actor.position.set(0, f.y, -4.9);
    f.player.position.set(-0.65, f.y, -4);
    expect(operations.allowed(f.state, door)).toBe(true);
    expect(operations.operate(f.state, door, true)).toBe(false);
    expect(door.open).toBe(false);
    f.player.position.set(20, f.y, 20);
    expect(operations.operate(f.state, door, true)).toBe(true);
    expect(door.open).toBe(true);
  });

  it('physically retreats along the traversed shaft when landing permission is revoked', () => {
    const f = fixture('ladder');
    f.enablePassages();
    for (let i = 0; i < 1200 && f.actor.position.y < 3.8; i++) f.tick();
    expect(f.workerRuntime.transit).toBeDefined();
    f.pieces.find(piece => piece.id === 'landing')!.owner = 'leena';
    f.changed();
    let maxStep = 0;
    for (let i = 0; i < 200 && f.workerRuntime.transit; i++) {
      const before = f.actor.position.clone(); f.tick();
      maxStep = Math.max(maxStep, navigationDistance(before, f.actor.position));
    }
    expect(maxStep).toBeLessThan(0.15);
    expect(f.workerRuntime.transit).toBeUndefined();
    expect(f.state.navigationAnchor).toBeUndefined();
    expect(f.actor.position.y).toBeLessThan(3.3);
  });

  it('reoperates a newly closed lid through live clearance instead of hanging in the shaft', () => {
    const f = fixture('ladder');
    f.enablePassages();
    for (let i = 0; i < 1200 && f.actor.position.y < 3.8; i++) f.tick();
    expect(f.workerRuntime.transit).toBeDefined();
    const hatch = f.pieces.find(piece => piece.kind === 'hatch')!;
    hatch.open = false; f.changed();
    for (let i = 0; i < 300 && (f.actor.position.y < f.top + 0.17 || f.workerRuntime.transit); i++) f.tick();
    expect(f.actor.position.y).toBeCloseTo(f.top + 0.18);
    expect(f.workerRuntime.transit).toBeUndefined();
    expect(f.state.navigationAnchor).toBeUndefined();
    expect(hatch.open).toBe(false);
  });

  it('recloses a newly operated hatch when a live body blocks the landing', () => {
    const f = fixture('ladder'), operations = f.enablePassages();
    const hatch = f.pieces.find(piece => piece.kind === 'hatch')!;
    hatch.open = false;
    f.actor.position.set(0, f.y + 0.18, 0.35);
    f.player.position.set(0, f.top + 0.18, 1.1);
    const vertical = createNpcVerticalLinks({ structures: () => f.pieces, revision: () => 0, ground: () => f.y, clear: f.clear,
      passage: { allowed: piece => operations.allowed(f.state, piece), operate: (piece, open) => operations.operate(f.state, piece, open) } });
    const link = vertical.links('aino', f.actor.position)[0];
    expect(link.usable()).toBe(true);
    expect(link.prepare!()).toBe(false);
    expect(hatch.open).toBe(false);
    expect(f.state.navigationPassage).toBeUndefined();
  });
  it('lets Taru deliver conserved cargo up actual stairs to an open, collision-aware Storage aisle', () => {
    const f = fixture('stairs'), taru = f.taru();
    for (let i = 0; i < 10; i++) taru.tick();
    expect(taru.store.contents!.stone).toBe(0);
    expect(taru.deps.npcState.carryingAmount).toBe(2);
    let climbed = false;
    for (let i = 0; i < 1600 && taru.deps.npcState.carrying; i++) {
      taru.tick();
      if (taru.deps.npcState.navigationAnchor) climbed = true;
    }
    expect(climbed).toBe(true);
    expect(f.actor.position.y, JSON.stringify({ position: f.actor.position, state: taru.deps.npcState,
      valid: f.vertical.links('taru', f.actor.position).map(link => [link.id, link.valid?.(), link.usable()]),
      clear: f.clear(f.actor.position, { x: 0, y: f.top + 0.18, z: 1.1 }) })).toBeCloseTo(f.top + 0.18);
    expect(taru.store.contents!.stone).toBe(2);
    expect(taru.deps.npcState.carrying).toBeNull();
    expect(taru.deps.npcState.navigationAnchor).toBeUndefined();
    for (let i = 0; i < 20; i++) taru.tick();
    expect(taru.store.contents!.stone).toBe(2);
  });
  it.each(['stairs', 'ladder'] as const)('plans and physically traverses %s up and down without teleportation', kind => {
    const f = fixture(kind);
    expect(f.vertical.links('aino', f.actor.position).filter(link => link.usable())).toHaveLength(2);
    let sawAnchor = false;
    for (let i = 0; i < 1600 && f.actor.position.y < f.top + 0.17; i++) {
      const before = f.actor.position.clone();
      f.tick();
      if (f.state.navigationAnchor) {
        sawAnchor = true;
        expect(navigationDistance(before, f.actor.position)).toBeLessThan(0.15);
        const saved = structuredClone(f.state);
        expect(isAutonomousNpc(saved)).toBe(true);
        const restoredActor = new Group();
        f.support.placeWorkerOnSurface(restoredActor, saved);
        expect(navigationDistance(restoredActor.position, f.state.navigationAnchor)).toBeLessThan(0.2);
        expect(saved.navigationAnchor).toBeUndefined();
      }
    }
    expect(sawAnchor, JSON.stringify(f.state)).toBe(true);
    for (let i = 0; i < 100 && f.workerRuntime.transit; i++) f.tick();
    expect(f.actor.position.y).toBeCloseTo(f.top + 0.18, 3);
    expect(f.state.navigationAnchor).toBeUndefined();
    f.player.position.set(0, f.y, -3);
    for (let i = 0; i < 1800 && f.actor.position.y > f.y + 0.3; i++) f.tick();
    for (let i = 0; i < 100 && f.workerRuntime.transit; i++) f.tick();
    expect(f.actor.position.y, JSON.stringify({ position: f.actor.position, state: f.state,
      route: f.workerRuntime.route?.search.status, waypoint: f.workerRuntime.route?.path[0] })).toBeLessThan(f.y + 0.3);
    expect(f.actor.position.z).toBeLessThan(0.5);
    expect(f.state.order).toBe('follow');
    expect(f.save).toHaveBeenCalled();
  });

  it('refuses closed hatches, private property, unsupported or occupied landings and unknown collision', () => {
    const f = fixture('ladder');
    const usable = () => f.vertical.links('aino', f.actor.position).some(link => link.usable());
    const hatch = f.pieces.find(piece => piece.kind === 'hatch')!;
    hatch.open = false; expect(usable()).toBe(false);
    hatch.open = true; f.changed(); expect(usable()).toBe(true);
    const landing = f.pieces.find(piece => piece.id === 'landing')!;
    landing.owner = 'leena'; expect(usable()).toBe(false);
    landing.owner = 'aino';
    const supports = f.pieces.filter(piece => piece.kind === 'wall');
    for (const support of supports) f.pieces.splice(f.pieces.indexOf(support), 1);
    f.changed(); expect(usable()).toBe(false);
    f.pieces.push(...supports); f.changed();
    f.player.position.set(0, f.top + 0.18, 1.1); expect(usable()).toBe(false);
    f.player.position.set(20, 3, 20); expect(usable()).toBe(true);
    expect(f.vertical.links('aino', f.actor.position, false)).toEqual([]);
    f.unavailable(); expect(usable()).toBe(false);
  });

  it('holds a blocked mid-climb position and its safe reload anchor instead of crossing a closed lid', () => {
    const f = fixture('ladder');
    for (let i = 0; i < 1200 && (!f.workerRuntime.transit || f.actor.position.y < 3.8); i++) f.tick();
    expect(f.workerRuntime.transit).toBeDefined();
    const before = f.actor.position.clone(), anchor = structuredClone(f.state.navigationAnchor);
    f.pieces.find(piece => piece.kind === 'hatch')!.open = false; f.changed();
    for (let i = 0; i < 40; i++) f.tick();
    expect(f.actor.position.toArray()).toEqual(before.toArray());
    expect(f.state.navigationAnchor).toEqual(anchor);
  });

  it('does not report a horizontal projection as an upstairs route when no usable link exists', () => {
    const f = fixture('stairs');
    const start = { x: 0, y: 3.18, z: 0 }, goal = { x: 0, y: f.top + 0.18, z: 0 };
    const search = createNpcRouteSearch(start, goal, () => true, {
      maxNodes: 32, surface: point => floorSurface(f.pieces, point.x, point.z, 3.18, 3, 0.35),
    });
    for (let i = 0; i < 100 && search.status === 'pending'; i++) search.advance();
    expect(search.status).not.toBe('found');
    expect(search.path).toEqual([]);
  });
});
