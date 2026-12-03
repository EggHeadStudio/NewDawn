import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BuildingPosition, Position } from '../../gameplay';
import { World } from '../../world';
import { PLANET_HEIGHT, PLANET_WIDTH, planetCoordinates } from '../../planet';
import { createTerrainRuntime, type TerrainOperation, type TerrainRuntimeDependencies } from './runtime';

type TerrainChange = ReturnType<World['editTerrain']>[number];

function fakeWorld(events: string[]) {
  const control: { height: number; heightAfterEdit: number | null; changes: TerrainChange[] } = {
    height: 8, heightAfterEdit: null, changes: [{ key: '12,-7', previous: 0, next: 0.28 }],
  };
  const world = {
    heightAt: vi.fn<World['heightAt']>(() => control.height),
    editTerrain: vi.fn<World['editTerrain']>(() => {
      events.push('edit');
      if (control.heightAfterEdit !== null) control.height = control.heightAfterEdit;
      return control.changes;
    }),
    undoTerrain: vi.fn<World['undoTerrain']>(() => { events.push('undo'); }),
  };
  return { world, control };
}

interface LiveState {
  world: ReturnType<typeof fakeWorld>['world'];
  operation: TerrainOperation;
  brush: number;
  structures: Position[];
  buildingRecords: BuildingPosition[];
  roads: Position[];
  point: Position | null;
  stationDistance: number;
  now: number;
}

function fixture() {
  const events: string[] = [];
  const original = fakeWorld(events);
  const live: LiveState = {
    world: original.world, operation: 'lower', brush: 3, structures: [], buildingRecords: [], roads: [],
    point: new Vector3(12, 99, -7), stationDistance: Infinity, now: 1000,
  };
  vi.spyOn(performance, 'now').mockImplementation(() => live.now);
  const status: { textContent: string | null } = { textContent: '' };
  const effects = { burst: vi.fn((_point: Vector3, _kind: string) => { events.push('burst'); }) };
  const deps = {
    get world() { return live.world; },
    get terrainOperation() { return live.operation; },
    get terrainBrush() { return live.brush; },
    structures: live.structures,
    buildingRecords: live.buildingRecords,
    roads: live.roads,
    effects,
    terrainStatus: status,
    terrainPoint: vi.fn((_x: number, _y: number) => live.point),
    stationDistance: vi.fn((_point: Position) => live.stationDistance),
    refreshDroppedStoneModels: vi.fn((_resample: boolean) => { events.push('refresh'); }),
    toast: vi.fn((_message: string) => { events.push('toast'); }),
    saveGame: vi.fn((_notify: boolean) => { events.push('save'); return Promise.resolve(true); }),
  } satisfies TerrainRuntimeDependencies;
  return { events, original, live, status, effects, deps, runtime: createTerrainRuntime(deps) };
}

afterEach(() => vi.restoreAllMocks());

const protectionCases = [
  {
    name: 'structural pieces and the full brush', inside: 3 + Math.SQRT2 - 0.001, boundary: 3 + Math.SQRT2,
    setDistance: (live: LiveState, distance: number) => { live.structures.splice(0, 1, { x: distance, z: 0 }); },
  },
  {
    name: 'building radius plus one', inside: 1.699, boundary: 1.7,
    setDistance: (live: LiveState, distance: number) => {
      live.buildingRecords.splice(0, 1, { x: distance, z: 0, kind: 'battery' });
    },
  },
  {
    name: 'roads', inside: 1.999, boundary: 2,
    setDistance: (live: LiveState, distance: number) => { live.roads.splice(0, 1, { x: distance, z: 0 }); },
  },
  {
    name: 'station plus brush radius', inside: 7.499, boundary: 7.5,
    setDistance: (live: LiveState, distance: number) => { live.stationDistance = distance; },
  },
];

describe('terrain tool runtime', () => {
  it('does not edit, save, or consume cooldown when pointing away from terrain', () => {
    const f = fixture();
    f.live.point = null;
    f.runtime.applyTerrainAtClient(45, 67);
    expect(f.status.textContent).toBe('Point at the terrain');
    expect(f.original.world.editTerrain).not.toHaveBeenCalled();
    expect(f.deps.saveGame).not.toHaveBeenCalled();
    f.live.point = { x: 12, z: -7 };
    f.runtime.applyTerrainAtClient(45, 67);
    expect(f.original.world.editTerrain).toHaveBeenCalledOnce();
    expect(f.deps.saveGame).toHaveBeenCalledExactlyOnceWith(false);
  });

  it.each(protectionCases)('protects $name strictly inside its existing boundary', ({ inside, boundary, setDistance }) => {
    const f = fixture();
    f.live.point = { x: 0, z: 0 };
    setDistance(f.live, inside);
    f.runtime.applyTerrainAtClient(10, 20);
    expect(f.status.textContent).toBe('Protected construction or road');
    expect(f.original.world.editTerrain).not.toHaveBeenCalled();
    expect(f.deps.saveGame).not.toHaveBeenCalled();
    setDistance(f.live, boundary);
    f.runtime.applyTerrainAtClient(10, 20);
    expect(f.original.world.editTerrain).toHaveBeenCalledExactlyOnceWith(0, 0, 3, 'lower', 0);
    expect(f.deps.saveGame).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('samples flatten before editing, applies the cooldown and uses smooth for slope', () => {
    const f = fixture();
    f.live.operation = 'flatten';
    f.original.control.height = 11;
    f.original.control.heightAfterEdit = 12;
    f.runtime.applyTerrainAtClient(45, 67);
    expect(f.original.world.editTerrain).toHaveBeenNthCalledWith(1, 12, -7, 3, 'flatten', 11);
    expect(f.effects.burst).toHaveBeenNthCalledWith(1, new Vector3(12, 12, -7), 'soil');
    expect(f.events).toEqual(['edit', 'refresh', 'burst', 'save']);
    expect(f.status.textContent).toBe('FLATTEN · 1 vertices');

    f.live.operation = 'slope';
    f.live.brush = 5;
    f.live.now = 1179;
    f.runtime.applyTerrainAtClient(45, 67);
    expect(f.original.world.editTerrain).toHaveBeenCalledOnce();
    f.live.now = 1180;
    f.runtime.applyTerrainAtClient(45, 67);
    expect(f.original.world.editTerrain).toHaveBeenNthCalledWith(2, 12, -7, 5, 'smooth', 11);
    expect(f.status.textContent).toBe('SLOPE · 1 vertices');
    expect(f.deps.saveGame).toHaveBeenCalledTimes(2);
  });

  it('saves a no-op but does not add it to undo history', () => {
    const f = fixture();
    f.original.control.changes = [];
    f.runtime.applyTerrainAtClient(1, 2);
    expect(f.status.textContent).toBe('No terrain change at this elevation');
    expect(f.effects.burst).not.toHaveBeenCalled();
    expect(f.deps.saveGame).toHaveBeenCalledExactlyOnceWith(false);
    f.runtime.undoTerrain();
    expect(f.deps.toast).toHaveBeenLastCalledWith('No terrain edit to undo');
    expect(f.original.world.undoTerrain).not.toHaveBeenCalled();
    f.live.now = 1179;
    f.runtime.applyTerrainAtClient(1, 2);
    expect(f.original.world.editTerrain).toHaveBeenCalledOnce();
  });

  it('keeps terrain history intact if a later structure depends on an edited vertex', () => {
    const f = fixture();
    f.runtime.applyTerrainAtClient(1, 2);
    f.live.structures.push({ x: 12, z: -7 });
    f.runtime.undoTerrain();
    expect(f.deps.toast).toHaveBeenLastCalledWith('Cannot undo terrain under construction');
    expect(f.original.world.undoTerrain).not.toHaveBeenCalled();
    expect(f.deps.saveGame).toHaveBeenCalledTimes(1);
    f.live.structures.length = 0;
    f.runtime.undoTerrain();
    expect(f.original.world.undoTerrain).toHaveBeenCalledExactlyOnceWith(f.original.control.changes);
    expect(f.deps.saveGame).toHaveBeenCalledTimes(2);
  });

  it.each([
    { name: 'longitude seam', point: { x: PLANET_WIDTH / 2 - 1, z: 0 }, structure: { x: -PLANET_WIDTH / 2 + 1, z: 0 } },
    { name: 'reflected north pole', point: { x: 0, z: PLANET_HEIGHT / 2 + 1 }, structure: { x: -PLANET_WIDTH / 2, z: PLANET_HEIGHT / 2 - 1 } },
    { name: 'reflected south pole', point: { x: 0, z: -PLANET_HEIGHT / 2 - 1 }, structure: { x: -PLANET_WIDTH / 2, z: -PLANET_HEIGHT / 2 + 1 } },
  ])('protects edits and undo across the $name', ({ point, structure }) => {
    const f = fixture();
    f.live.point = point;
    f.live.structures.push(structure);
    f.runtime.applyTerrainAtClient(1, 2);
    expect(f.status.textContent).toBe('Protected construction or road');
    expect(f.original.world.editTerrain).not.toHaveBeenCalled();

    f.live.structures.length = 0;
    const vertex = planetCoordinates(Math.floor(structure.x), Math.floor(structure.z));
    f.original.control.changes = [{ key: `${vertex.x},${vertex.z}`, previous: 0, next: 1 }];
    f.runtime.applyTerrainAtClient(1, 2);
    f.live.structures.push(structure);
    f.runtime.undoTerrain();
    expect(f.deps.toast).toHaveBeenLastCalledWith('Cannot undo terrain under construction');
    expect(f.original.world.undoTerrain).not.toHaveBeenCalled();
  });

  it('retains the newest 20 edits and uses the replacement world for undo', () => {
    const f = fixture();
    for (let i = 0; i < 21; i++) {
      f.original.control.changes = [{ key: `edit-${i}`, previous: i, next: i + 1 }];
      f.live.now = 180 * (i + 1);
      f.runtime.applyTerrainAtClient(1, 2);
    }
    const replacement = fakeWorld(f.events);
    f.live.world = replacement.world;
    for (let i = 0; i < 21; i++) f.runtime.undoTerrain();
    expect(f.original.world.undoTerrain).not.toHaveBeenCalled();
    expect(replacement.world.undoTerrain.mock.calls.map(([changes]) => changes[0].key))
      .toEqual(Array.from({ length: 20 }, (_, i) => `edit-${20 - i}`));
    expect(f.deps.toast).toHaveBeenLastCalledWith('No terrain edit to undo');
    expect(f.deps.saveGame).toHaveBeenCalledTimes(41);
  });

  it('keeps cooldown and flatten target when the world changes', () => {
    const f = fixture();
    f.live.operation = 'flatten';
    f.original.control.height = 18;
    f.runtime.applyTerrainAtClient(1, 2);
    const replacement = fakeWorld(f.events);
    f.live.world = replacement.world;
    f.live.operation = 'slope';
    f.live.now = 1179;
    f.runtime.applyTerrainAtClient(1, 2);
    expect(replacement.world.editTerrain).not.toHaveBeenCalled();
    f.live.now = 1180;
    f.runtime.applyTerrainAtClient(1, 2);
    expect(replacement.world.editTerrain).toHaveBeenCalledExactlyOnceWith(12, -7, 3, 'smooth', 18);
  });

  it('edits, restores and undoes terrain in a real World', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    const world = new World(1847, 1);
    const restored = new World(1847, 1);
    try {
      const snapshots: Array<Record<string, number>> = [];
      const runtime = createTerrainRuntime({
        world, terrainOperation: 'raise', terrainBrush: 3, structures: [], buildingRecords: [], roads: [],
        terrainStatus: { textContent: '' },
        terrainPoint: () => ({ x: 0, z: 0 }), stationDistance: () => Infinity,
        effects: { burst() {} }, refreshDroppedStoneModels() {}, toast() {},
        saveGame: async () => { snapshots.push(world.snapshot()); return true; },
      });
      const before = world.heightAt(0, 0);
      runtime.applyTerrainAtClient(4, 5);
      const raised = world.heightAt(0, 0);
      expect(raised).toBeGreaterThan(before);
      restored.restore(snapshots[0]);
      expect(restored.heightAt(0, 0)).toBeCloseTo(raised);
      runtime.undoTerrain();
      expect(world.heightAt(0, 0)).toBeCloseTo(before);
      restored.restore(snapshots[1]);
      expect(restored.heightAt(0, 0)).toBeCloseTo(before);
    } finally {
      world.dispose();
      restored.dispose();
    }
  });
});
