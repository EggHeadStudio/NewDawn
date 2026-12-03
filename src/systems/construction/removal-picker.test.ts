import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import type { StageTarget } from '../../construction-animation';
import type { ConstructionRenderer } from '../../construction-render';
import type { RoadSegment } from '../../roads';
import { createRemovalPicker, removalTargetKey, type RemovalPickerDependencies } from './removal-picker';

function boxAt(z: number) {
  const group = new THREE.Group();
  group.position.z = z;
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
  return group;
}

function fixture() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  scene.add(camera);
  const building = boxAt(5);
  scene.add(building);
  const natural = new THREE.Group();
  scene.add(natural);
  const piece: StructuralPiece = { id: 'wall', kind: 'wall', x: 0, y: 0, z: 0, level: 0, rotation: 0, open: false };
  const staged: StructuralPiece = { ...piece, id: 'staged' };
  const stageFrame = boxAt(8);
  scene.add(stageFrame);
  const state = {
    allowed: true, width: 200, terrain: false, station: null as THREE.Group | null,
    stages: [] as Array<{ frame: THREE.Group; target: StageTarget }>,
    removalVisuals: [] as THREE.Group[],
    roads: [] as RoadSegment[], roadModels: new Map<string, THREE.Group>(),
  };
  const raycast = vi.fn<ConstructionRenderer['raycast']>(() => [{ piece, distance: 8, point: new THREE.Vector3() }]);
  const terrainRay = vi.fn(() => state.terrain ? new THREE.Vector3() : undefined);
  const deps: RemovalPickerDependencies<{ id: string }> = {
    canvas: { getBoundingClientRect() {
      return { x: 0, y: 0, left: 0, top: 0, right: state.width, bottom: 200, width: state.width, height: 200, toJSON: () => ({}) };
    } },
    scene, camera,
    world: {
      group: natural,
      intersectTerrain: terrainRay,
      resourcePosition: object => object.position.clone(),
    },
    runtimeFrame: { projectedToRender: (position, target = new THREE.Vector3()) => target.set(position.x, position.y, position.z) },
    structures: [piece, staged],
    buildings: [building],
    buildingRecords: [{ id: 'shed' }],
    roads: state.roads,
    roadModels: state.roadModels,
    constructionRenderer: { raycast },
    constructionStages: {
      buildFrames: () => state.stages,
      removalVisuals: () => state.removalVisuals,
    },
    get stationModel() { return state.station; },
    removalPointIsWorld: () => state.allowed,
  };
  return { scene, building, natural, piece, staged, stageFrame, state, raycast, terrainRay, pick: createRemovalPicker(deps) };
}

describe('construction removal and paint picking', () => {
  it('refuses non-world input or a zero-sized canvas before raycasting', () => {
    const f = fixture();
    f.state.allowed = false;
    expect(f.pick(100, 100)).toBeNull();
    f.state.allowed = true;
    f.state.width = 0;
    expect(f.pick(100, 100)).toBeNull();
    expect(f.raycast).not.toHaveBeenCalled();
  });

  it('selects the nearest visible construction, including a real build-stage frame', () => {
    const f = fixture();
    const building = f.pick(100, 100);
    expect(building?.category).toBe('building');
    expect(building && removalTargetKey(building)).toBe(`building:${f.building.uuid}`);

    f.building.visible = false;
    expect(f.pick(100, 100)).toEqual({ category: 'piece', piece: f.piece });
    f.state.stages = [{ frame: f.stageFrame, target: { category: 'piece', id: f.staged.id } }];
    expect(f.pick(100, 100)).toEqual({ category: 'piece', piece: f.staged });
    f.state.stages = [{ frame: f.stageFrame, target: { category: 'piece', id: 'missing' } }];
    expect(f.pick(100, 100)).toEqual({ category: 'piece', piece: f.piece });
  });

  it('prefers a visible target behind camera-faded construction but can still target the faded piece alone', () => {
    const f = fixture();
    f.building.visible = false;
    const floor = { ...f.piece, id: 'floor', kind: 'floor' as const };
    f.raycast.mockReturnValue([
      { piece: f.piece, distance: 4, point: new THREE.Vector3(), cameraFaded: true },
      { piece: floor, distance: 8, point: new THREE.Vector3(), cameraFaded: false },
    ]);
    expect(f.pick(100, 100)).toEqual({ category: 'piece', piece: floor });
    f.raycast.mockReturnValue([{ piece: f.piece, distance: 4, point: new THREE.Vector3(), cameraFaded: true }]);
    expect(f.pick(100, 100)).toEqual({ category: 'piece', piece: f.piece });
  });

  it('does not target construction through terrain, station or visible nature', () => {
    const f = fixture();
    f.state.terrain = true;
    expect(f.pick(100, 100)).toBeNull();
    expect(f.terrainRay.mock.calls).toHaveLength(1);
    f.state.terrain = false;

    const station = boxAt(8);
    f.scene.add(station);
    f.state.station = station;
    expect(f.pick(100, 100)).toBeNull();
    station.visible = false;
    expect(f.pick(100, 100)?.category).toBe('building');

    f.state.station = null;
    const resource = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    resource.position.z = 8;
    resource.userData.resource = 'stone';
    f.natural.add(resource);
    expect(f.pick(100, 100)).toBeNull();
    f.natural.visible = false;
    expect(f.pick(100, 100)?.category).toBe('building');

    const removed = boxAt(8);
    f.scene.add(removed);
    f.state.removalVisuals = [removed];
    expect(f.pick(100, 100)).toBeNull();
  });

  it('resolves road and building stage targets against the current records', () => {
    const f = fixture();
    const road: RoadSegment = { id: 'road', kind: 'paving', x: 0, z: 0, height: 0, rotation: 0, width: 2 };
    const model = boxAt(7);
    f.scene.add(model);
    f.state.roads.push(road);
    f.state.roadModels.set(road.id, model);
    expect(f.pick(100, 100)).toEqual({ category: 'road', road });

    model.visible = false;
    f.state.stages = [{ frame: f.stageFrame, target: { category: 'road', id: road.id } }];
    expect(f.pick(100, 100)).toEqual({ category: 'road', road });
    f.state.stages = [{ frame: f.stageFrame, target: { category: 'building', model: f.building } }];
    expect(f.pick(100, 100)).toEqual({ category: 'building', model: f.building, record: { id: 'shed' } });
    f.state.stages = [{ frame: f.stageFrame, target: { category: 'road', id: 'missing' } }];
    expect(f.pick(100, 100)?.category).toBe('building');
  });
});
