import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { StructuralPiece } from '../../construction';
import type { RemovableBuilding } from '../../construction-removal';
import { buildingCosts } from '../../gameplay';
import type { SurfacePaint } from '../../paint';
import type { RoadSegment } from '../../roads';
import type { RoofRequest } from '../../roof';
import { emptyStock } from '../../storage';
import { createDemolitionRuntime } from './demolition-runtime';
import type { PaintHistoryEntry } from './paint-runtime';
import { roofKey } from './roof-runtime';

type Building = RemovableBuilding & { x: number; y: number; z: number; paintColor?: string };

function fixture() {
  const structures: StructuralPiece[] = [];
  const roads: RoadSegment[] = [];
  const buildings: THREE.Group[] = [];
  const buildingRecords: Building[] = [];
  const resources = { wood: 0, stone: 0, food: 0, water: 0 };
  const ingots = { glass: 0, iron: 0 };
  const mineralInventory = { clay: 0 };
  const surfacePaint: SurfacePaint[] = [];
  const paintHistory: PaintHistoryEntry<Building>[] = [];
  const pendingRoofs = new Map<string, RoofRequest>();
  const state = { room: 20, ground: 0, storage: null as Building | null, smelter: null as Building | null };
  const calls: string[] = [];
  const runtime = createDemolitionRuntime<Building>({
    structures, roads, buildings, buildingRecords, resources, ingots, mineralInventory,
    surfacePaint, paintHistory, pendingRoofs,
    constructionStages: {
      startPiece(piece, direction, color) { calls.push(`${direction}:${piece.id}:${color}`); },
      startRoad(road, direction) { calls.push(`${direction}:${road.id}`); },
      startBuilding(kind, _model, direction) { calls.push(`${direction}:${kind}`); },
    },
    world: { heightAt: () => state.ground, setFloorCover(_pieces, remainingRoads) {
      if (!remainingRoads) throw new Error('Expected current road state');
      calls.push(`cover:${remainingRoads.length}`);
    } },
    packRoom: () => state.room,
    createRoadVisual: road => { calls.push(`visual:${road.id}`); return new THREE.Group(); },
    propagateNearbyOwnership: piece => { calls.push(`ownership:${structures.includes(piece)}`); return false; },
    showRemovalFeedback: (_target, message, invalid) => { calls.push(`feedback:${invalid}:${message}`); },
    markStructureCollisionDirty: () => { calls.push('dirty'); },
    refreshConstruction: () => { calls.push('construction'); },
    refreshRoads: () => { calls.push('roads'); },
    syncConstructionStages: () => { calls.push('stages'); },
    updateResources: retry => { calls.push(`resources:${retry}`); },
    updateObjective: () => { calls.push('objective'); },
    updatePlacement: () => { calls.push('placement'); },
    updatePowerLines: () => { calls.push('power'); },
    isStorageActive: record => state.storage === record,
    closeStorage: () => { calls.push('close-storage'); },
    isSmelterActive: record => state.smelter === record,
    clearSmelter: () => { calls.push('clear-smelter'); },
    forgetFire: () => { calls.push('forget-fire'); },
    saveGame: async notify => { calls.push(`save:${notify}`); return true; },
  });
  return { structures, roads, buildings, buildingRecords, resources, ingots, mineralInventory,
    surfacePaint, paintHistory, pendingRoofs, state, calls, runtime };
}

describe('demolition runtime', () => {
  it('refuses to remove a wall supporting an upper floor without spending or saving', () => {
    const f = fixture();
    f.state.ground = 1;
    const north: StructuralPiece = { id: 'north', kind: 'wall', x: 0, y: 1, z: -1, level: 0, rotation: 0, open: false };
    const south: StructuralPiece = { ...north, id: 'south', z: 1 };
    const upper: StructuralPiece = { ...north, id: 'upper', kind: 'floor', y: 3.4, z: 0, level: 1 };
    f.structures.push(north, south, upper);
    f.runtime.dismantleTarget({ category: 'piece', piece: north });
    expect(f.structures).toEqual([north, south, upper]);
    expect(f.resources.wood).toBe(0);
    expect(f.calls).toEqual(['feedback:true:Remove supported floors before this piece']);
  });

  it('refuses a frame with its door without mutating or saving', () => {
    const f = fixture();
    const frame: StructuralPiece = { id: 'frame', kind: 'doorframe', x: 0, y: 1, z: 0, level: 0, rotation: 0, open: false };
    const door: StructuralPiece = { ...frame, id: 'door', kind: 'door' };
    f.structures.push(frame, door);
    f.runtime.dismantleTarget({ category: 'piece', piece: frame });
    expect(f.structures).toEqual([frame, door]);
    expect(f.resources.wood).toBe(0);
    expect(f.calls).toEqual(['feedback:true:Remove the door before its frame']);
  });

  it('removes a roof, cleans paint history and excludes it from a pending automatic roof', () => {
    const f = fixture();
    const roof: StructuralPiece = { id: 'roof', kind: 'roof', x: 2, y: 1, z: 4, level: 0, rotation: 0, open: false };
    const paint: SurfacePaint = { pieceId: roof.id, surface: 'floor', color: '#123456', strokes: [] };
    const other: SurfacePaint = { pieceId: 'other', surface: 'front', color: '#654321', strokes: [] };
    f.structures.push(roof);
    f.surfacePaint.push(paint, other);
    f.paintHistory.push({ paints: [paint, other] });
    f.pendingRoofs.set(roofKey(roof), { y: roof.y, level: roof.level, style: 'flat' });
    f.roads.push({ id: 'paving', kind: 'paving', x: 20, z: 20, height: 1, rotation: 0, width: 2 });
    f.runtime.dismantleTarget({ category: 'piece', piece: roof });
    expect(f.structures).toEqual([]);
    expect(f.resources.wood).toBe(1);
    expect(f.surfacePaint).toEqual([other]);
    expect(f.paintHistory[0].paints).toEqual([other]);
    expect(f.pendingRoofs.get(roofKey(roof))?.excludedCells).toEqual([{ x: 2, z: 4 }]);
    expect(f.calls).toEqual(['ownership:true', 'remove:roof:#123456', 'dirty', 'construction', 'roads',
      'resources:false', 'objective', 'placement', 'feedback:false:Removed; materials returned', 'save:false']);
  });

  it('protects occupied Storage and closes it before removal once emptied', () => {
    const f = fixture();
    const contents = emptyStock();
    contents.wood = 1;
    const record: Building = { kind: 'storage', x: 0, y: 1, z: 0, contents };
    const model = new THREE.Group();
    const light = new THREE.PointLight();
    const flame = new THREE.Group();
    flame.name = 'post-flame';
    model.add(light, flame);
    f.buildings.push(model);
    f.buildingRecords.push(record);
    f.state.storage = record;
    const target = { category: 'building' as const, model, record };
    f.runtime.dismantleTarget(target);
    expect(f.buildingRecords).toEqual([record]);
    expect(f.calls).toEqual(['feedback:true:Empty Storage before removing it']);
    f.calls.length = 0;
    contents.wood = 0;
    f.runtime.dismantleTarget(target);
    expect(f.buildingRecords).toEqual([]);
    expect(f.buildings).toEqual([]);
    expect(f.resources.wood).toBe(Math.floor((buildingCosts.storage.wood ?? 0) / 2));
    expect(light.visible).toBe(false);
    expect(flame.visible).toBe(false);
    expect(f.calls).toEqual(['close-storage', 'forget-fire', 'remove:storage', 'dirty', 'power',
      'resources:false', 'objective', 'feedback:false:Removed; materials returned', 'save:false']);
  });

  it('requires Pack room for a paid road refund and leaves graded terrain intact', () => {
    const f = fixture();
    const road: RoadSegment = { id: 'road', kind: 'paving', x: 0, z: 0, height: 1, rotation: 0, width: 2 };
    f.roads.push(road);
    f.state.room = 1;
    f.runtime.dismantleTarget({ category: 'road', road });
    expect(f.roads).toEqual([road]);
    expect(f.calls).toEqual(['feedback:true:Free space in Pack for returned materials']);
    f.calls.length = 0;
    f.state.room = 2;
    f.runtime.dismantleTarget({ category: 'road', road });
    expect(f.roads).toEqual([]);
    expect(f.resources.stone).toBe(2);
    expect(f.calls).toEqual(['visual:road', 'cover:0', 'remove:road', 'roads', 'stages',
      'resources:false', 'feedback:false:Road removed; graded ground remains', 'save:false']);
  });
});
