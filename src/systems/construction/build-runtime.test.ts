import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { createConstructionInputState } from '../../game/construction-input';
import type { RoadSegment } from '../../roads';
import { indexResidentialShelter } from '../ownership/residential-shelter';
import { createBuildAction, type BuildingRecord } from './build-runtime';

function fixture() {
  const scene = new THREE.Scene();
  const input = createConstructionInputState();
  input.buildMode = true;
  input.buildKind = 'floor';
  const buildTarget = new THREE.Vector3(10, 2, 12);
  const structures: StructuralPiece[] = [];
  const roads: RoadSegment[] = [];
  const buildings: THREE.Group[] = [];
  const buildingRecords: BuildingRecord[] = [];
  const resources = { wood: 20, stone: 20, food: 0, water: 0 };
  const ingots = { iron: 10, glass: 2 };
  const events: string[] = [];
  const log = (event: string) => () => { events.push(event); };
  let ghost: THREE.Group | null = new THREE.Group();
  let problem: string | null = null;
  let selected: StructuralPiece = { id: '', kind: 'floor', x: 10, y: 2, z: 12, level: 0, rotation: 0, open: false };
  const setFloorCover = vi.fn(log('floor'));
  let world = { setFloorCover };
  const toast = vi.fn((message: string) => { events.push(`toast:${message}`); });
  const saveGame = vi.fn(async () => { events.push('save'); return true; });
  const propagate = vi.fn((_piece: StructuralPiece, _index?: ReturnType<typeof indexResidentialShelter>) => { events.push('owner'); return false; });
  const startPiece = vi.fn((_piece: StructuralPiece, _direction: 'build' | 'remove') => { events.push('stage-piece'); });
  const startBuilding = vi.fn((_kind: string, _building: THREE.Group, _direction: 'build' | 'remove') => { events.push('stage-building'); });
  const action = createBuildAction({
    scene, input, buildTarget, structures, roads, buildings, buildingRecords, resources, ingots,
    get ghost() { return ghost; },
    get world() { return world; },
    constructionStages: { startPiece, startBuilding },
    effects: { burst: log('effects') },
    gameplayBlocked: () => false,
    placementIssue: () => problem,
    selectedPiece: () => selected,
    newPieceId: () => 'new-id',
    currentResidenceIndex: () => { events.push('index'); return indexResidentialShelter(structures); },
    propagateNearbyOwnership: propagate,
    markStructureCollisionDirty: log('collision'),
    reconcileRoofs: () => { events.push('roof'); return null; },
    refreshConstruction: log('construction'),
    refreshResidenceMarkers: log('markers'),
    refreshRoads: log('roads'),
    animateBuild: log('animate'),
    updateResources: log('resources'),
    updateObjective: log('objective'),
    updatePlacement: log('placement'),
    createBuilding: () => { events.push('create'); return new THREE.Group(); },
    syncConstructionStages: log('sync'),
    invalidateFirePresentation: log('fire'),
    updatePowerLines: log('power'),
    toast, saveGame,
  });
  return {
    action, input, structures, roads, buildings, buildingRecords, resources, ingots, scene, events, toast, saveGame, propagate, startPiece, startBuilding, setFloorCover,
    setGhost: (value: THREE.Group | null) => { ghost = value; },
    setProblem: (value: string | null) => { problem = value; },
    setWorld: (next: typeof world) => { world = next; },
    select: (piece: StructuralPiece) => { selected = piece; input.buildKind = piece.kind; },
  };
}

describe('construction placement transaction', () => {
  it('creates player-owned Storage only after paying its unchanged real cost', () => {
    const f = fixture();
    f.input.buildKind = 'storage';
    f.input.buildRotation = 0.37;
    f.action.placeBuilding();
    expect(f.resources.wood).toBe(14);
    expect(f.buildingRecords).toMatchObject([{ kind: 'storage', owner: 'player', x: 10, y: 2, z: 12, rotation: 0.37 }]);
    expect(f.buildings[0].position.toArray()).toEqual([10, 2, 12]);
    expect(f.saveGame).toHaveBeenCalledOnce();
    expect(f.startBuilding).toHaveBeenCalledWith('storage', f.buildings[0], 'build');
    const poor = fixture();
    poor.input.buildKind = 'storage'; poor.resources.wood = 5;
    poor.action.placeBuilding();
    expect(poor.buildingRecords).toHaveLength(0);
    expect(poor.resources.wood).toBe(5);
    expect(poor.saveGame).not.toHaveBeenCalled();
    poor.resources.wood = 20;
    poor.setProblem('Choose dry ground');
    poor.action.placeBuilding();
    expect(poor.buildingRecords).toHaveLength(0);
    expect(poor.resources.wood).toBe(20);
    expect(poor.saveGame).not.toHaveBeenCalled();
  });
  it('does not spend, save or modify the world for a missing ghost or invalid placement', () => {
    const f = fixture();
    f.setGhost(null);
    f.action.placeBuilding();
    expect(f.events).toEqual([]);
    f.setGhost(new THREE.Group());
    f.setProblem('Choose dry ground');
    f.action.placeBuilding();
    expect(f.toast).toHaveBeenCalledWith('Choose dry ground');
    expect(f.resources.wood).toBe(20);
    expect(f.structures).toHaveLength(0);
    expect(f.saveGame).not.toHaveBeenCalled();
  });

  it('pays for a floor and preserves construction, floor-cover and save ordering', () => {
    const f = fixture();
    f.action.placeBuilding();
    expect(f.resources.wood).toBe(18);
    expect(f.structures).toMatchObject([{ id: 'new-id', kind: 'floor' }]);
    expect(f.startPiece).toHaveBeenCalledWith(f.structures[0], 'build');
    expect(f.setFloorCover).toHaveBeenCalledWith(f.structures, f.roads);
    expect(f.events).toEqual(['stage-piece', 'collision', 'roof', 'construction', 'owner', 'floor', 'animate', 'effects', 'resources', 'objective', 'placement', 'toast:Wood floor constructed', 'save']);
  });

  it('retains a replaced wall ID and updates ownership before and after the replacement', () => {
    const f = fixture();
    const original: StructuralPiece = { id: 'wall', kind: 'wall', x: 10, y: 2, z: 12, level: 0, rotation: 0, open: false, owner: 'player' };
    f.structures.push(original);
    f.select({ ...original, id: '', kind: 'doorframe' });
    f.action.placeBuilding();
    expect(f.structures).toMatchObject([{ id: 'wall', kind: 'doorframe' }]);
    expect(f.resources.wood).toBe(19);
    expect(f.startPiece).toHaveBeenCalledWith(f.structures[0], 'build');
    expect(f.propagate).toHaveBeenCalledTimes(2);
    expect(f.events).toEqual(['index', 'owner', 'stage-piece', 'collision', 'roof', 'construction', 'owner', 'animate', 'effects', 'resources', 'objective', 'placement', 'toast:Door frame replaced', 'save']);
  });

  it('updates floor cover on the current world after a reset', () => {
    const f = fixture();
    const nextWorld = { setFloorCover: vi.fn(() => {}) };
    f.setWorld(nextWorld);
    f.action.placeBuilding();
    expect(nextWorld.setFloorCover).toHaveBeenCalledWith(f.structures, f.roads);
    expect(f.setFloorCover).not.toHaveBeenCalled();
  });

  it('spends glass only when a window is actually installed', () => {
    const f = fixture();
    const frame: StructuralPiece = { id: 'frame', kind: 'windowframe', x: 10, y: 2, z: 12, level: 0, rotation: 0, open: false };
    f.structures.push(frame);
    f.select({ ...frame, id: '', kind: 'window' });
    f.resources.wood = 0;
    f.action.placeBuilding();
    expect(f.ingots.glass).toBe(2);
    expect(f.structures).toHaveLength(1);
    expect(f.toast).toHaveBeenCalledWith('Cannot place this piece');
    f.resources.wood = 2;
    f.action.placeBuilding();
    expect(f.ingots.glass).toBe(1);
    expect(f.structures).toHaveLength(2);
  });

  it('charges iron and glass only after reinforced glazing is installed', () => {
    const f = fixture();
    const frame: StructuralPiece = { id: 'frame', kind: 'windowframe', x: 10, y: 2, z: 12, level: 0, rotation: 0, open: false };
    f.structures.push(frame);
    f.select({ ...frame, id: '', kind: 'reinforcedWindow' });
    f.ingots.iron = 1;
    f.action.placeBuilding();
    expect(f.ingots).toEqual({ iron: 1, glass: 2 });
    expect(f.structures).toHaveLength(1);
    f.ingots.iron = 2;
    f.action.placeBuilding();
    expect(f.ingots).toEqual({ iron: 0, glass: 1 });
    expect(f.structures).toHaveLength(2);
  });

  it('creates a paid torch post with its persistent identity and original update order', () => {
    const f = fixture();
    f.input.buildKind = 'torchpost';
    f.input.buildRotation = Math.PI / 2;
    f.action.placeBuilding();
    expect(f.resources.wood).toBe(17);
    expect(f.buildings[0].parent).toBe(f.scene);
    expect(f.buildingRecords).toEqual([{ kind: 'torchpost', x: 10, y: 2, z: 12, rotation: Math.PI / 2, charge: 0, powered: false, id: 'new-id', lit: false }]);
    expect(f.startBuilding).toHaveBeenCalledWith('torchpost', f.buildings[0], 'build');
    expect(f.events).toEqual(['create', 'animate', 'stage-building', 'sync', 'collision', 'fire', 'effects', 'power', 'resources', 'placement', 'toast:Wooden Torch Post constructed', 'objective', 'save']);
  });
});
