import { afterEach, describe, expect, it, vi } from 'vitest';
import { Group, Scene, Vector3 } from 'three';
import { disposeCharacter } from '../src/characters';
import { floorSurface, pieceBlocks, type StructuralPiece } from '../src/construction';
import { enemySightBlocked } from '../src/enemy-awareness';
import { planetDistanceMeters } from '../src/planet';
import { PlanetaryRuntimeFrame } from '../src/runtime-frame';
import { createStructureCollisionQuery, createWildlifeCollision } from '../src/wildlife-collision';
import type { World } from '../src/world';
import { createNpcBuilderResources, type NpcBuilderSupply } from '../src/systems/npc/builder-resources';
import { createNpcHomeBuilder } from '../src/systems/npc/home-builder';
import { createAutonomousNpcRuntime, newWorkerRuntime } from '../src/systems/npc/runtime';
import {
  EXTRA_WORKERS, isAutonomousNpc, newAdditionalWorker, newAutonomousNpc, newSecondSurvivor, newWanderer, type WorkerState,
} from '../src/systems/npc/workers';

const actors: Group[] = [];
afterEach(() => {
  for (const actor of actors) disposeCharacter(actor);
  actors.length = 0;
});

function fixture() {
  const scene = new Scene();
  const actor = new Group();
  const player = new Group();
  const vehicle = new Group();
  actors.push(actor, player, vehicle);
  actor.position.set(0, 3, 5);
  player.position.set(-20, 3, 0);
  vehicle.position.set(100, 3, 100);
  const state = newAutonomousNpc(19, actor.position.x, actor.position.z);
  state.y = 3;
  state.homeBuild = { version: 1, site: { x: 0, y: 3, z: 0 }, stage: 0, workSeconds: 0 };
  const structures: StructuralPiece[] = [];
  const supplies: NpcBuilderSupply[] = [
    { id: 'public-finite-stock', owner: 'public', x: 0, y: 3, z: 5, stock: { wood: 30, stone: 12, glass: 2 } },
  ];
  // Flat-terrain unit fixture; actual structure and living-body collision/movement are not mocked.
  const world = {
    heightAt: () => 3,
    findNearest: () => undefined,
    resourcePosition: () => new Vector3(),
    resourceDistance: () => 0,
    treeHarvestState: () => undefined,
    workTree: () => undefined,
    gatherNearest: () => undefined,
  } as unknown as World;
  const body = () => ({ id: `worker:${state.id}`, pose: { position: actor.position, bottomY: actor.position.y }, radius: 0.35, height: 1.8 });
  const collision = createWildlifeCollision({
    animals: () => [], actors: () => [body()],
    player: () => ({ body: { id: 'player', pose: { position: player.position, bottomY: 3 }, radius: 0.35, height: 1.8 }, driving: false }),
    rover: () => null, groundY: () => 3, obstacles: createStructureCollisionQuery(structures, []),
  });
  const snapshots: { worker: WorkerState; structures: StructuralPiece[]; supplies: NpcBuilderSupply[] }[] = [];
  const save = () => {
    snapshots.push(structuredClone({ worker: state, structures, supplies }));
    return Promise.resolve(true);
  };
  let blockedBy: unknown = null;
  const builder = createNpcHomeBuilder({
    structures, resources: createNpcBuilderResources(world, () => supplies), workers: () => [state],
    heightAt: world.heightAt, siteClear: () => true,
    placementProblem: piece => pieceBlocks(piece, actor.position.x, actor.position.y, actor.position.z, 0.35) ? 'Body in placement' : null,
    canInteract: (_worker, from, to) => {
      const blocking = structures.filter(piece => enemySightBlocked({ ...from, y: from.y + 0.9 },
        { ...to, y: to.y + 0.9 }, [piece], [], world.heightAt));
      blockedBy = blocking.length ? { from, to, blocking } : null;
      return blocking.length === 0;
    },
    changed: () => { void save(); },
  });
  const runtime = newWorkerRuntime();
  const live = { gameMinutes: 720 };
  const animate = vi.fn();
  const enemies: Group[] = [];
  const warnings: string[] = [];
  const npc = createAutonomousNpcRuntime({
    world, player, vehicle, seed: 19, get gameMinutes() { return live.gameMinutes; }, driving: false,
    serviceStation: null, buildingRecords: [], structures, enemies, wildlife: [], scene,
    effects: { burst: vi.fn() }, runtimeFrame: new PlanetaryRuntimeFrame({ x: 0, z: 0 }), wildlifeCollision: collision,
    homeBuilder: builder, nearWaterAt: () => false,
    worldDistance: (a, b) => planetDistanceMeters(a, b),
    workerSurface: (x, z, y) => floorSurface(structures, x, z, y, 3, 0.35),
    reportCollisionUnavailable: reason => warnings.push(reason), damagePlayer: vi.fn(),
    saveGame: save, animateCharacter: animate,
  });
  const path: Vector3[] = [];
  function tick() {
    npc.updateAutonomousNpc(0.1, 1, actor, state, runtime);
    path.push(actor.position.clone());
  }
  function until(predicate: () => boolean, limit = 4000) {
    for (let i = 0; i < limit && !predicate(); i++) tick();
    expect(predicate(), JSON.stringify({ state, position: actor.position, runtime, supplies, blockedBy })).toBe(true);
  }
  return { actor, state, structures, supplies, snapshots, live, animate, path, tick, until, enemies, warnings, world };
}

describe('NPC builder through real NPC movement/structure collision', () => {
  it.each(['aino', 'leena', 'additional', 'wanderer'] as const)('leaves real ordinary finite stone carrying intact for an unequipped %s', identity => {
    const f = fixture();
    const worker = identity === 'leena' ? newSecondSurvivor(19, 0, 5)
      : identity === 'additional' ? newAdditionalWorker(19, EXTRA_WORKERS[0], 0, 5)
        : identity === 'wanderer' ? newWanderer(19, 1, 'aino', 0, 5) : newAutonomousNpc(19, 0, 5);
    Object.assign(f.state, worker);
    delete f.state.homeBuild;
    f.supplies.length = 0;
    const stone = new Group();
    actors.push(stone);
    stone.position.set(0, 3, 5);
    let remaining = 1;
    vi.spyOn(f.world, 'findNearest').mockImplementation((_x, _z, _range, resource) => resource === 'stone' && remaining ? stone : undefined);
    vi.spyOn(f.world, 'resourcePosition').mockImplementation(object => object.position.clone());
    const gather = vi.spyOn(f.world, 'gatherNearest').mockImplementation((_x, _z, _range, resource) => {
      if (resource !== 'stone' || remaining === 0) return undefined;
      remaining--;
      return { resource: 'stone', position: stone.position.clone() };
    });
    f.tick();
    expect(f.state.carrying).toBe(2);
    expect(remaining).toBe(0);
    expect(gather).toHaveBeenCalledOnce();
    expect(f.state.inventory).toBeUndefined();
    expect(f.state.homeBuild).toBeUndefined();
    expect(f.snapshots.at(-1)?.worker.carrying).toBe(2);
    for (let i = 0; i < 20; i++) f.tick();
    expect(f.state.carrying).toBe(2);
    expect(gather).toHaveBeenCalledOnce();
  });

  it('keeps replacement-wanderer scouting and collision-backed movement active throughout housing retries', () => {
    const f = fixture();
    Object.assign(f.state, newWanderer(19, 1, 'aino', 0, 5));
    delete f.state.homeBuild;
    f.supplies.length = 0;
    const start = f.actor.position.clone();
    for (let i = 0; i < 80; i++) f.tick();
    expect(planetDistanceMeters(start, f.actor.position)).toBeGreaterThan(0.3);
    expect(f.state.activity).toBe('scouting');
    expect(f.state.homeBuild).toBeUndefined();
    expect(f.state.inventory).toBeUndefined();
    expect(f.warnings).toEqual([]);
  });

  it('lets an unfunded saved plan fall back to ordinary finite stone collection', () => {
    const f = fixture();
    f.supplies.length = 0;
    const plan = structuredClone(f.state.homeBuild);
    const stone = new Group();
    actors.push(stone);
    stone.position.copy(f.actor.position);
    let available = true;
    vi.spyOn(f.world, 'findNearest').mockImplementation((_x, _z, _range, resource) => resource === 'stone' && available ? stone : undefined);
    vi.spyOn(f.world, 'resourcePosition').mockImplementation(object => object.position.clone());
    vi.spyOn(f.world, 'gatherNearest').mockImplementation(() => {
      available = false;
      return { resource: 'stone', position: stone.position.clone() };
    });
    f.tick();
    expect(f.state.carrying).toBe(2);
    expect(f.state.homeBuild).toEqual(plan);
    expect(f.state.inventory).toBeUndefined();
    expect(f.structures).toEqual([]);
  });

  it('walks actual finite material trips, completes the room, then enters through its real doorway', () => {
    const f = fixture();
    f.until(() => f.state.homeBuild?.stage === 8);
    expect(f.structures).toHaveLength(8);
    expect(f.warnings).toEqual([]);
    expect(f.snapshots.every(snapshot => isAutonomousNpc(snapshot.worker))).toBe(true);
    expect(f.supplies[0].stock.glass).toBe(1);
    expect(f.path.some(point => point.z > 4.5)).toBe(true);
    expect(f.path.some(point => Math.abs(point.z - 2.2) < 0.45)).toBe(true);
    expect(f.animate.mock.calls.some(call => call[5] === true)).toBe(true);
    for (let i = 1; i < f.path.length; i++) expect(planetDistanceMeters(f.path[i - 1], f.path[i])).toBeLessThan(0.15);
    f.live.gameMinutes = 30;
    f.until(() => planetDistanceMeters(f.actor.position, { x: 0, z: 0 }) < 0.35, 300);
    expect(f.state.activity).toBe('sheltering');
    expect(f.structures.some(piece => pieceBlocks(piece, f.actor.position.x, f.actor.position.y, f.actor.position.z, 0.35))).toBe(false);
  });

  it('keeps bounded danger handling ahead of construction and resumes the same paid plan', () => {
    const f = fixture();
    f.until(() => f.structures.length === 1);
    const plan = structuredClone(f.state.homeBuild);
    f.state.health = 20;
    const enemy = new Group();
    actors.push(enemy);
    enemy.position.set(f.actor.position.x, 3, f.actor.position.z + 3);
    enemy.userData.health = 3;
    f.enemies.push(enemy);
    const stock = JSON.stringify(f.supplies);
    for (let i = 0; i < 10; i++) f.tick();
    expect(f.state.activity).toBe('fleeing');
    expect(f.state.homeBuild).toEqual(plan);
    expect(JSON.stringify(f.supplies)).toBe(stock);
    f.enemies.length = 0;
    f.state.health = 100;
    f.until(() => f.state.homeBuild?.stage === 8);
    expect(f.structures[0].owner).toBe('aino');
  });
});
