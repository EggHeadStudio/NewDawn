import { Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildingBlocks, rayIsObstructed, resolveActorMove, resolvePlanetActorMove } from '../../physics';
import { geographicToPlanetPosition, PLANET_WIDTH } from '../../planet';
import { createStructureCollisionQuery, createWildlifeCollision, type CollisionBody } from '../../wildlife-collision';
import { storageLocalPoint, storageWorldPoint } from './collision';
import { createStorage, disposeStorageVisual, updateStorageVisual } from './model';
import { emptyStock, STORAGE_CAPACITY } from '../../storage';

const storage = { kind: 'storage', x: 0, y: 2, z: 0, rotation: 0 };
const body = (x: number, z: number): CollisionBody => ({
  id: 'player', pose: { position: { x, z }, bottomY: 2 }, radius: 0.35, height: 1.8,
});

describe('Storage uses its real shell in existing building collision paths', () => {
  it('preserves explicit-radius solid overrides across body, geographic, ray and swept queries', () => {
    const custom = { kind: 'storage', x: 0, y: 0, z: 0.5, radius: 0.2 };
    const shed = { kind: 'storage', x: 0, y: 0, z: 0.5 };
    expect(buildingBlocks(custom, 0, 0.5, 0.01, 0)).toBe(true);
    expect(buildingBlocks(shed, 0, 0.5, 0.01, 0)).toBe(false);
    expect(buildingBlocks(custom, 1.14, 0.5, 0.01, 0)).toBe(false);
    expect(buildingBlocks(shed, 1.14, 0.5, 0.01, 0)).toBe(true);
    expect(resolveActorMove(0, 3, 0, 0.5, 0, [], [custom], 0.01).blocked).toBe(true);
    expect(resolvePlanetActorMove(0, 3, 0, 0.5, 0, [], [custom], 0.01).blocked).toBe(true);
    expect(resolvePlanetActorMove(0, 3, 1.14, 0.5, 0, [], [custom], 0.01).blocked).toBe(false);
    expect(rayIsObstructed(0, 1, 0, 0, 1, 1, [], [custom])).toBe(true);
    expect(rayIsObstructed(0, 1, 0, 0, 1, 1, [], [shed])).toBe(false);
    expect(createStructureCollisionQuery([], [custom])({
      from: { x: 0, z: 0 }, to: { x: 0, z: 1 }, radius: 0.35, limit: 10,
    })).toEqual({ complete: true, obstacles: [{
      type: 'circle', id: 'building:0', position: { x: 0, z: 0.5 }, radius: 0.2, bottomY: 0, topY: 3,
    }] });
  });
  it.each([0, Math.PI / 2, Math.PI, Math.PI * 1.5, 0.37])('walks through the doorway but not walls or shelving at yaw %s', rotation => {
    const store = { ...storage, rotation };
    const at = (x: number, z: number) => storageWorldPoint(store, x, z);
    for (let z = 2; z >= -0.5; z -= 0.1) {
      const from = at(0, z + 0.1), to = at(0, z);
      expect(resolveActorMove(from.x, from.z, to.x, to.z, 2, [], [store]).blocked).toBe(false);
      expect(resolvePlanetActorMove(from.x, from.z, to.x, to.z, 2, [], [store]).blocked).toBe(false);
    }
    for (const [x, z] of [[0, -1.05], [1.14, 0], [-1.14, 0], [0.92, 0], [-0.92, 0], [1, 1.05]]) {
      const point = at(x, z);
      expect(buildingBlocks(store, point.x, point.z, 0.35, 2)).toBe(true);
    }
    const door = at(0, 1.05);
    expect(buildingBlocks(store, door.x, door.z, 0.35, 2.6)).toBe(true); // Head hits actual header.
    expect(buildingBlocks(store, door.x, door.z, 0.35, 5)).toBe(false);
    expect(storageLocalPoint(store, door.x, door.z).z).toBeCloseTo(1.05);
  });

  it.each([0, Math.PI / 2, 0.37])('agrees with visible mesh rays at yaw %s, including a full stock load', rotation => {
    const store = { ...storage, rotation };
    const root = createStorage();
    root.position.set(store.x, store.y, store.z); root.rotation.y = rotation;
    updateStorageVisual(root, { ...emptyStock(), wood: STORAGE_CAPACITY });
    root.updateMatrixWorld(true);
    const tests = [
      { from: [0, 1, 3], to: [0, 1, 0], blocked: false }, // Real aperture and empty aisle.
      { from: [0, 1, 0], to: [0, 1, -3], blocked: true },
      { from: [0, 1, 0], to: [3, 1, 0], blocked: true },
      { from: [0, 1, 0], to: [0, 4, 0], blocked: true },
      { from: [0, 2.25, 3], to: [0, 2.25, 0], blocked: true },
    ];
    for (const test of tests) {
      const from = new Vector3(...test.from as [number, number, number]).applyMatrix4(root.matrixWorld);
      const to = new Vector3(...test.to as [number, number, number]).applyMatrix4(root.matrixWorld);
      const ray = new Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to));
      expect(ray.intersectObject(root, true).length > 0).toBe(test.blocked);
      expect(rayIsObstructed(from.x, from.y, from.z, to.x, to.y, to.z, [], [store])).toBe(test.blocked);
    }
    disposeStorageVisual(root);
  });

  it('includes the doorway, walls and shelves in the bounded swept collision index used by active bodies', () => {
    const system = createWildlifeCollision({
      animals: () => [], player: () => ({ body: body(100, 100), driving: false }), rover: () => null,
      groundY: () => 2, obstacles: createStructureCollisionQuery([], [storage]),
    });

    const entering = system.moveBody({ body: body(0, 2.5), to: { position: { x: 0, z: 0 }, bottomY: 2 }, dt: 1 });
    expect(entering.status).toBe('clear');
    const back = system.moveBody({ body: body(0, 0), to: { position: { x: 0, z: -2 }, bottomY: 2 }, dt: 1 });
    expect(back.blocker).toBe('building:0:back');
    const shelf = system.moveBody({ body: body(0, 0), to: { position: { x: 0.92, z: 0 }, bottomY: 2 }, dt: 1 });
    expect(shelf.blocker).toBe('building:0:shelf-right');
  });

  it('does not make the empty space between shelf boards an invisible ray obstacle', () => {
    const root = createStorage();
    root.position.y = storage.y; root.updateMatrixWorld(true);
    for (const [height, blocked] of [[0.9, false], [0.67, true]] as const) {
      const from = new Vector3(0, storage.y + height, 0), to = new Vector3(1.02, storage.y + height, 0);
      const ray = new Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to));
      expect(ray.intersectObject(root, true).length > 0).toBe(blocked);
      expect(rayIsObstructed(from.x, from.y, from.z, to.x, to.y, to.z, [], [storage])).toBe(blocked);
    }
    disposeStorageVisual(root);
  });

  it.each([0, 60, -60, 85, -85, 90, -90])('retains the active projected mesh doorway and walls at latitude %s', latitude => {
    const center = geographicToPlanetPosition(latitude, 179);
    for (const rotation of [0, Math.PI / 2]) {
      const store = { ...storage, ...center, rotation };
      const doorway = storageWorldPoint(store, 0, 1.05), wall = storageWorldPoint(store, 1.14, 0);
      expect(buildingBlocks(store, doorway.x, doorway.z, 0.35, 2)).toBe(false);
      expect(buildingBlocks(store, wall.x, wall.z, 0.35, 2)).toBe(true);
      expect(resolvePlanetActorMove(store.x, store.z, doorway.x, doorway.z, 2, [], [store]).blocked).toBe(false);
      expect(resolvePlanetActorMove(store.x, store.z, wall.x, wall.z, 2, [], [store]).blocked).toBe(true);
    }
  });

  it('keeps the same aperture across longitude-seam copies and defaults old rotations to zero', () => {
    const store = { ...storage, x: PLANET_WIDTH / 2 - 0.1 };
    expect(buildingBlocks(store, store.x - PLANET_WIDTH, 1.05, 0.35, 2)).toBe(false);
    expect(buildingBlocks(store, store.x - PLANET_WIDTH, -1.05, 0.35, 2)).toBe(true);
    expect(buildingBlocks({ kind: 'storage', x: 0, y: 2, z: 0 }, 0, 1.05, 0.35, 2)).toBe(false);
  });
});
