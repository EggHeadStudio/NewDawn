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
  let revision = 0;
  const placement = createBuildPlacement({
    constructionInput, buildAim, buildTarget, structures, roads, buildingRecords, resources, ingots, vehicle,
    get constructionRevision() { return revision; },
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
    refreshStructures: () => { revision++; },
  };
}

describe('build placement coordination', () => {
  it('uses the same support check for manual roof previews as structural execution', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'roof';
    expect(f.placement.placementIssue()).toBe('Build supported walls or beams before placing this roof');
    f.structures.push(
      { id: 'north', kind: 'wall', x: 10, y: 2, z: 9, level: 0, rotation: 0, open: false },
      { id: 'south', kind: 'wall', x: 10, y: 2, z: 11, level: 0, rotation: 0, open: false },
    );
    expect(f.placement.placementIssue()).toBeNull();
    expect(f.resources.wood).toBe(30);
  });
  it.each(['woodTable', 'woodBench'] as const)('requires a founded floor for %s and permits quarter-turn rotation', kind => {
    const f = fixture();
    f.constructionInput.buildKind = kind;
    f.constructionInput.buildRotation = Math.PI * 1.5;
    expect(f.placement.selectedPiece().rotation).toBe(3);
    expect(f.placement.placementIssue()).toBe('Build a floor under the furniture');
    f.structures.push({ id: 'floor', kind: 'floor', x: 10, y: 2, z: 10, level: 0, rotation: 0, open: false });
    expect(f.placement.placementIssue()).toBeNull();
    f.structures[0].y = 4.4;
    f.buildTarget.y = 4.4;
    f.constructionInput.buildLevel = 1;
    f.refreshStructures();
    expect(f.placement.placementIssue()).toBe('Build supports before placing this floor');
  });

  it('snaps an insert to the matching frame and keeps its level and orientation', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'door';
    f.structures.push({ id: 'frame', kind: 'doorframe', x: 10, y: 4.4, z: 11, level: 1, rotation: 1, open: false });
    f.constructionInput.buildLevel = 1;
    f.placement.updateBuildTarget(10.3, 11.3);
    expect(f.buildAim.toArray()).toEqual([10.3, 11.3]);
    expect(f.placement.selectedPiece()).toMatchObject({ kind: 'door', x: 10, y: 4.4, z: 11, level: 1, rotation: 1 });
  });

  it('snaps the metal door to the existing door frame', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'metalDoor';
    f.structures.push({ id: 'frame', kind: 'doorframe', x: 10, y: 2, z: 11, level: 0, rotation: 1, open: false });
    f.placement.updateBuildTarget(10.3, 11.3);
    expect(f.placement.selectedPiece()).toMatchObject({ kind: 'metalDoor', x: 10, y: 2, z: 11, rotation: 1 });
    expect(f.placement.placementIssue()).toBeNull();
  });

  it('snaps reinforced glazing to its frame and requires glass', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'reinforcedWindow';
    f.structures.push({ id: 'frame', kind: 'windowframe', x: 10, y: 2, z: 11, level: 0, rotation: 1, open: false });
    f.placement.updateBuildTarget(10.3, 11.3);
    expect(f.placement.selectedPiece()).toMatchObject({ kind: 'reinforcedWindow', x: 10, y: 2, z: 11, rotation: 1 });
    expect(f.placement.placementIssue()).toBeNull();
    f.ingots.glass = 0;
    expect(f.placement.placementIssue()).toBe('Need 1 glass');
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

  it('rejects a floating floor and accepts it after building founded opposite supports', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'floor';
    f.constructionInput.buildLevel = 1;
    f.buildTarget.set(10, 4.4, 10);
    expect(f.placement.placementIssue()).toBe('Build supports before placing this floor');
    f.structures.push(
      { id: 'north', kind: 'wall', x: 10, y: 2, z: 9, level: 0, rotation: 0, open: false },
      { id: 'south', kind: 'wall', x: 10, y: 2, z: 11, level: 0, rotation: 0, open: false },
    );
    expect(f.placement.placementIssue()).toBeNull();
    f.structures[0] = { ...f.structures[0], z: 7 };
    f.refreshStructures();
    expect(f.placement.placementIssue()).toBe('Build supports before placing this floor');
    f.structures[0] = { ...f.structures[0], z: 9 };
    f.refreshStructures();
    f.setWorld({ heightAt: () => NaN, findNearest: () => undefined, findNearestDeposit: () => undefined });
    expect(f.placement.placementIssue()).toBe('Cannot verify structural support');
  });

  it('requires elevated walls to stand on a supported floor but permits legacy wall replacement', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'wall';
    f.constructionInput.buildLevel = 1;
    f.buildTarget.set(10, 4.4, 9);
    expect(f.placement.placementIssue()).toBe('Build a supported floor before placing this wall');
    f.structures.push(
      { id: 'north', kind: 'wall', x: 10, y: 2, z: 9, level: 0, rotation: 0, open: false },
      { id: 'south', kind: 'wall', x: 10, y: 2, z: 11, level: 0, rotation: 0, open: false },
      { id: 'floor', kind: 'floor', x: 10, y: 4.4, z: 10, level: 1, rotation: 0, open: false },
    );
    expect(f.placement.placementIssue()).toBeNull();
    f.structures.push({ id: 'legacy', kind: 'wall', x: 10, y: 4.4, z: 9, level: 1, rotation: 0, open: false });
    f.structures.splice(0, 3);
    f.constructionInput.buildKind = 'doorframe';
    expect(f.placement.placementIssue()).toBeNull();
  });

  it('checks elevated fence and railing previews against floor support', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'porchRailing';
    f.constructionInput.buildLevel = 1;
    f.buildTarget.set(10, 4.4, 9);
    expect(f.placement.placementIssue()).toBe('Build a supported floor before placing this edge');
    f.structures.push(
      { id: 'north', kind: 'wall', x: 10, y: 2, z: 9, level: 0, rotation: 0, open: false },
      { id: 'south', kind: 'wall', x: 10, y: 2, z: 11, level: 0, rotation: 0, open: false },
      { id: 'floor', kind: 'floor', x: 10, y: 4.4, z: 10, level: 1, rotation: 0, open: false },
    );
    expect(f.placement.placementIssue()).toBeNull();
    f.constructionInput.buildKind = 'woodFence';
    expect(f.placement.placementIssue()).toBeNull();
  });

  it('snaps and validates corner posts and rotated beams without spending on previews', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'woodPost';
    f.placement.updateBuildTarget(10.9, 10.9);
    expect(f.placement.selectedPiece()).toMatchObject({ kind: 'woodPost', x: 11, z: 11, rotation: 0 });
    expect(f.placement.placementIssue()).toBeNull();
    f.constructionInput.buildKind = 'woodBeam';
    f.constructionInput.buildRotation = Math.PI / 2;
    f.placement.updateBuildTarget(11, 10);
    expect(f.placement.selectedPiece()).toMatchObject({ kind: 'woodBeam', x: 11, z: 10, rotation: 1 });
    expect(f.placement.placementIssue()).toBe('Build supported posts at both ends of the beam');
    f.structures.push(
      { id: 'a', kind: 'woodPost', x: 11, z: 9, y: 2, level: 0, rotation: 0, open: false },
      { id: 'b', kind: 'woodPost', x: 11, z: 11, y: 2, level: 0, rotation: 0, open: false },
    );
    expect(f.placement.placementIssue()).toBeNull();
    expect(f.resources.wood).toBe(30);
  });

  it('requires stairs to stand on ground or a supported floor', () => {
    const f = fixture();
    f.constructionInput.buildKind = 'stairs';
    expect(f.placement.placementIssue()).toBeNull();
    f.constructionInput.buildLevel = 1;
    f.buildTarget.set(10, 4.4, 10);
    expect(f.placement.placementIssue()).toBe('Build a floor under the stairs');
    f.structures.push({ id: 'legacy', kind: 'floor', x: 10, y: 4.4, z: 10, level: 1, rotation: 0, open: false });
    expect(f.placement.placementIssue()).toBe('Build supports before placing this floor');
    f.structures.push(
      { id: 'north', kind: 'wall', x: 10, y: 2, z: 9, level: 0, rotation: 0, open: false },
      { id: 'south', kind: 'wall', x: 10, y: 2, z: 11, level: 0, rotation: 0, open: false },
    );
    expect(f.placement.placementIssue()).toBeNull();
    f.setWorld({ heightAt: () => NaN, findNearest: () => undefined, findNearestDeposit: () => undefined });
    expect(f.placement.placementIssue()).toBe('Cannot verify structural support');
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
