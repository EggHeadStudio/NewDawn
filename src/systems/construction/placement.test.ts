import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { createConstructionInputState } from '../../game/construction-input';
import type { BuildingPosition } from '../../gameplay';
import type { RoadSegment } from '../../roads';
import { createBuildPlacement } from './placement';

function actor(x = 100, y = 2, z = 100) {
  const result = new THREE.Group();
  result.position.set(x, y, z);
  return result;
}

function fixture() {
  const constructionInput = createConstructionInputState();
  const buildAim = new THREE.Vector2();
  const buildTarget = new THREE.Vector3(10, 2, 10);
  const structures: StructuralPiece[] = [];
  const roads: RoadSegment[] = [];
  const buildingRecords: BuildingPosition[] = [];
  const resources = { wood: 30, stone: 30, food: 0, water: 0 };
  const ingots = { iron: 10, glass: 2 };
  const vehicle = actor();
  let player = actor();
  let npc = actor();
  let world = { heightAt: () => 2, findNearest: () => undefined, findNearestDeposit: () => undefined };
  let workers: Array<{ actor: THREE.Group }> = [];
  const placement = createBuildPlacement({
    constructionInput, buildAim, buildTarget, structures, roads, buildingRecords, resources, ingots, vehicle,
    get player() { return player; },
    get npc() { return npc; },
    get world() { return world; },
    stationDistance: () => Infinity,
    workerEntries: () => workers,
  });
  return {
    constructionInput, buildAim, buildTarget, structures, roads, resources, ingots, placement,
    setPlayer: (value: THREE.Group) => { player = value; },
    setNpc: (value: THREE.Group) => { npc = value; },
    setWorld: (value: typeof world) => { world = value; },
    setWorkers: (value: typeof workers) => { workers = value; },
  };
}

describe('build placement coordination', () => {
  it('snaps an insert to the matching frame and keeps its level and orientation', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'door';
    f.structures.push({ id: 'frame', kind: 'doorframe', x: 10, y: 4.4, z: 11, level: 1, rotation: 1, open: false });
    f.constructionInput.buildLevel = 1;
    f.placement.updateBuildTarget(10.3, 11.3);
    expect(f.buildAim.toArray()).toEqual([10.3, 11.3]);
    expect(f.placement.selectedPiece()).toMatchObject({ kind: 'door', x: 10, y: 4.4, z: 11, level: 1, rotation: 1 });
  });

  it('honors paving, live terrain and a replaced player when validating a floor', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'floor';
    expect(f.placement.placementIssue()).toBeNull();
    f.roads.push({ id: 'road', kind: 'paving', x: 10, z: 10, height: 2, rotation: 0, width: 2 });
    expect(f.placement.placementIssue()).toBe('Remove paving before building here');
    f.roads.length = 0;
    f.setWorld({ heightAt: () => 0, findNearest: () => undefined, findNearestDeposit: () => undefined });
    expect(f.placement.placementIssue()).toBe('Choose dry ground');
    f.setWorld({ heightAt: () => 2, findNearest: () => undefined, findNearestDeposit: () => undefined });
    f.setPlayer(actor(10, 1, 10));
    expect(f.placement.placementIssue()).toBe('Move away from the character');
  });

  it('uses the current workers and real inventory for a building preview', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'storage';
    expect(f.placement.placementIssue()).toBeNull();
    f.setWorkers([{ actor: actor(10, 2, 10) }]);
    expect(f.placement.placementIssue()).toBe('Move away from the character');
    f.setWorkers([]);
    f.resources.wood = 0;
    expect(f.placement.placementIssue()).toBe('Not enough resources');
  });
});
