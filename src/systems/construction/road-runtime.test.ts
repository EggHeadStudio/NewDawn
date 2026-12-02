import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import type { BuildingKind } from '../../gameplay';
import type { RoadKind, RoadSegment } from '../../roads';
import type { World } from '../../world';
import { createRoadRuntime } from './road-runtime';

vi.mock('./road-renderer', async () => {
  const { Group } = await import('three');
  return { roadMesh: vi.fn(() => new Group()) };
});

function fixture() {
  const events: string[] = [];
  const changes = [{ key: '2,0', previous: 1, next: 2 }];
  const makeWorld = () => ({
    heightAt: vi.fn<World['heightAt']>(() => 2),
    collisionObstacles: vi.fn<World['collisionObstacles']>(() => ({ complete: true, obstacles: [] })),
    editTerrain: vi.fn<World['editTerrain']>(() => { events.push('edit'); return changes; }),
    undoTerrain: vi.fn<World['undoTerrain']>(),
    setFloorCover: vi.fn<World['setFloorCover']>(() => { events.push('cover'); }),
  });
  const state: {
    world: ReturnType<typeof makeWorld>;
    roadKind: RoadKind;
    point: { x: number; z: number } | null;
  } = { world: makeWorld(), roadKind: 'paving', point: { x: 2.2, z: 0.1 } };
  const status = { textContent: '' };
  vi.stubGlobal('document', {
    querySelector(selector: string) {
      if (selector !== '#roadStatus') throw new Error(`Unexpected selector ${selector}`);
      return status;
    },
  });
  const roads: RoadSegment[] = [];
  const structures: StructuralPiece[] = [];
  const buildingRecords: Array<{ x: number; z: number; kind: BuildingKind }> = [];
  const roadMeshes = new THREE.Group();
  const roadModels = new Map<string, THREE.Group>();
  const resources = { stone: 10 };
  const constructionStages = {
    roadHidden: vi.fn((_id: string) => true),
    startRoad: vi.fn((_road: RoadSegment, _direction: 'build' | 'remove', _removedVisual?: THREE.Group) => {
      events.push('stage');
    }),
  };
  const refreshDroppedStoneModels = vi.fn((_force: boolean) => { events.push('stones'); });
  const syncConstructionStages = vi.fn(() => { events.push('sync'); });
  const updateResources = vi.fn(() => { events.push('resources'); });
  const saveGame = vi.fn((_notify: boolean) => { events.push('save'); return Promise.resolve(true); });
  const runtime = createRoadRuntime({
    roadMeshes, roadModels, roads, structures, buildingRecords, constructionStages, resources,
    get world() { return state.world; },
    get roadKind() { return state.roadKind; },
    terrainPoint: () => state.point,
    stationDistance: () => Infinity,
    refreshDroppedStoneModels, syncConstructionStages, updateResources, saveGame,
  });
  return {
    state, status, roads, structures, buildingRecords, roadMeshes, roadModels, resources,
    constructionStages, refreshDroppedStoneModels, syncConstructionStages, updateResources,
    saveGame, runtime, events, changes, makeWorld,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('road runtime', () => {
  it('refuses incomplete collision data and insufficient materials without changing terrain', () => {
    const f = fixture();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    f.state.world.collisionObstacles.mockReturnValue({ complete: false, reason: 'overflow' });
    f.runtime.placeRoadAtClient(50, 20);
    expect(f.status.textContent).toBe('Paving collision area unavailable');
    expect(warning).toHaveBeenCalledWith('Paving placement stopped: collision data overflow');
    expect(f.state.world.editTerrain).not.toHaveBeenCalled();
    expect(f.roads).toHaveLength(0);
    expect(f.saveGame).not.toHaveBeenCalled();

    f.state.world.collisionObstacles.mockReturnValue({ complete: true, obstacles: [] });
    f.resources.stone = 3;
    f.runtime.placeRoadAtClient(50, 20);
    expect(f.status.textContent).toBe('Not enough stone');
    expect(f.state.world.editTerrain).not.toHaveBeenCalled();
    expect(f.resources.stone).toBe(3);
    expect(f.saveGame).not.toHaveBeenCalled();
  });

  it('rolls back grading without charging or saving when paving beside a wall cannot be leveled', () => {
    const f = fixture();
    f.structures.push({ id: 'wall', kind: 'wall', x: 2, z: 1, y: 2, level: 0, rotation: 0, open: false });
    let flattened = false;
    f.state.world.editTerrain.mockImplementation(() => { flattened = true; return f.changes; });
    f.state.world.heightAt.mockImplementation((x, z) => flattened && x === 1 && z === -1 ? 2.2 : 2);
    f.runtime.placeRoadAtClient(50, 20);
    expect(f.state.world.undoTerrain).toHaveBeenCalledWith(f.changes);
    expect(f.status.textContent).toBe('Level the ground beside the wall first');
    expect(f.resources.stone).toBe(10);
    expect(f.roads).toHaveLength(0);
    expect(f.state.world.setFloorCover).not.toHaveBeenCalled();
    expect(f.saveGame).not.toHaveBeenCalled();
  });

  it('charges, stages and saves real paving while disposing replaced road models', () => {
    const f = fixture();
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshBasicMaterial();
    const disposeGeometry = vi.spyOn(geometry, 'dispose');
    const disposeMaterial = vi.spyOn(material, 'dispose');
    const old = new THREE.Group().add(new THREE.Mesh(geometry, material));
    f.roadModels.set('old', old);
    f.roadMeshes.add(old);
    f.runtime.placeRoadAtClient(50, 20);
    expect(f.resources.stone).toBe(6);
    expect(f.roads).toEqual([{ id: 'road-2-0-0', kind: 'paving', x: 2, z: 0, height: 2, rotation: 0, width: 2 }]);
    expect(f.state.world.setFloorCover).toHaveBeenCalledWith(f.structures, f.roads);
    expect(f.constructionStages.startRoad).toHaveBeenCalledWith(f.roads[0], 'build');
    expect(disposeGeometry).toHaveBeenCalledOnce();
    expect(disposeMaterial).toHaveBeenCalledOnce();
    expect(old.parent).toBeNull();
    expect(f.roadModels.get(f.roads[0].id)?.visible).toBe(false);
    expect(f.events).toEqual(['edit', 'stones', 'cover', 'stage', 'sync', 'resources', 'save']);
    expect(f.status.textContent).toBe('paving road placed');
    expect(f.saveGame).toHaveBeenCalledWith(false);
  });

  it('uses the current world and road selection after reset', () => {
    const f = fixture();
    const oldWorld = f.state.world;
    f.state.world = f.makeWorld();
    f.state.roadKind = 'dirt';
    f.runtime.placeRoadAtClient(50, 20);
    expect(oldWorld.editTerrain).not.toHaveBeenCalled();
    expect(f.state.world.editTerrain).toHaveBeenCalledWith(2, 0, 1.4, 'flatten', 2);
    expect(f.state.world.collisionObstacles).not.toHaveBeenCalled();
    expect(f.resources.stone).toBe(10);
    expect(f.roads[0].kind).toBe('dirt');
  });
});
