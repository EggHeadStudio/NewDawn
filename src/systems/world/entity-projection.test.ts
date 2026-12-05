import { Group } from 'three';
import { describe, expect, it } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { PLANET_HEIGHT, PLANET_WIDTH } from '../../planet';
import type { RoadSegment } from '../../roads';
import { createEntityProjection } from './entity-projection';

function fixture() {
  const live = { player: new Group(), npc: new Group(), world: { heightAt: (_x: number, _z: number) => 3 }, driving: false };
  const vehicle = new Group();
  const workers: Array<{ actor: Group; state: { x: number; y?: number; z: number; health?: number } }> = [];
  const buildings: Group[] = [];
  const buildingRecords: Array<{ x: number; y: number; z: number; rotation: number }> = [];
  const structures: StructuralPiece[] = [];
  const roads: RoadSegment[] = [];
  const roadModels = new Map<string, Group>();
  const calls: string[] = [];
  const project = createEntityProjection({
    get player() { return live.player; },
    get npc() { return live.npc; },
    get world() { return live.world; },
    get driving() { return live.driving; },
    vehicle, buildings, buildingRecords, structures, roads, roadModels,
    workerEntries: () => workers,
    projectServiceStation: () => { calls.push('station'); },
    updatePowerLines: () => { calls.push('power'); },
    refreshConstruction: () => { calls.push('construction'); },
    markStructureCollisionDirty: () => { calls.push('collision'); },
  });
  return { live, vehicle, workers, buildings, buildingRecords, structures, roads, roadModels, calls, project };
}

describe('world entity projection', () => {
  it('preserves worker elevation and does not project the rover while driving', () => {
    const f = fixture();
    f.live.player.position.set(PLANET_WIDTH / 2 + 5, 0, 0);
    f.live.npc.position.copy(f.live.player.position);
    f.live.driving = true;
    f.vehicle.position.set(-PLANET_WIDTH / 2 + 5, 2, 0);
    const actor = new Group();
    actor.position.set(-PLANET_WIDTH / 2 + 5, 7, 0);
    const state = { x: actor.position.x, y: actor.position.y, z: actor.position.z };
    f.workers.push({ actor, state });
    f.project();
    expect(actor.position.x).toBe(f.live.player.position.x);
    expect(state).toEqual({ x: f.live.player.position.x, y: 7, z: 0 });
    expect(f.vehicle.position.x).toBe(-PLANET_WIDTH / 2 + 5);
    expect(f.calls).toEqual(['station']);

    f.live.driving = false;
    f.live.world = { heightAt: () => 11 };
    f.project();
    expect(f.vehicle.position.toArray()).toEqual([f.live.player.position.x, 11, 0]);
  });

  it('reflects actors and structures across a pole and updates dependent visuals in order', () => {
    const f = fixture();
    const z = PLANET_HEIGHT / 2 - 5;
    f.live.player.position.set(0, 0, PLANET_HEIGHT / 2 + 5);
    f.live.npc.position.set(-PLANET_WIDTH / 2, 1, z);
    f.live.npc.rotation.y = 0.2;
    const building = new Group();
    building.position.set(-PLANET_WIDTH / 2, 2, z);
    building.rotation.y = 0.3;
    f.buildings.push(building);
    f.buildingRecords.push({ x: building.position.x, y: 2, z, rotation: 0.3 });
    f.structures.push(
      { id: 'stairs', kind: 'stairs', x: -PLANET_WIDTH / 2, y: 0, z, level: 0, rotation: 0, open: false },
      { id: 'roof', kind: 'roof', x: -PLANET_WIDTH / 2, y: 3, z, level: 0, rotation: 1, open: false,
        roofShape: { style: 'single', axis: 1, heights: [1, 2, 3] } },
    );
    const road: RoadSegment = { id: 'road', kind: 'stone', x: -PLANET_WIDTH / 2, z, height: 4, rotation: 0, width: 2 };
    f.roads.push(road);
    const roadModel = new Group();
    f.roadModels.set(road.id, roadModel);

    f.project();
    expect(f.live.npc.position.toArray()).toEqual([0, 3, PLANET_HEIGHT / 2 + 5]);
    expect(f.live.npc.rotation.y).toBeCloseTo(Math.PI - 0.2);
    expect(f.buildingRecords[0]).toEqual({ x: 0, y: 3, z: PLANET_HEIGHT / 2 + 5, rotation: Math.PI - 0.3 });
    expect(f.structures[0].rotation).toBe(2);
    expect(f.structures[1].roofShape?.heights).toEqual([3, 2, 1]);
    expect(roadModel.position.toArray()).toEqual([0, 4.035, PLANET_HEIGHT / 2 + 5]);
    expect(roadModel.rotation.y).toBe(road.rotation);
    expect(f.calls).toEqual(['station', 'power', 'construction', 'collision']);
  });

  it('does not reproject a dead worker ahead of its carried or articulated body', () => {
    const f = fixture(), actor = new Group();
    const x = -PLANET_WIDTH / 2 + 5;
    f.live.player.position.x = x + PLANET_WIDTH;
    actor.position.set(x, 7, 0);
    const state = { x, y: 7, z: 0, health: 0 };
    f.workers.push({ actor, state });
    f.project();
    expect(actor.position.toArray()).toEqual([x, 7, 0]);
    expect(state.x).toBe(x);
  });

  it('reports a missing road model when a road must be reprojected', () => {
    const f = fixture();
    f.live.player.position.x = PLANET_WIDTH / 2 + 5;
    f.roads.push({ id: 'missing', kind: 'dirt', x: -PLANET_WIDTH / 2 + 5, z: 0, height: 0, rotation: 0, width: 2 });
    expect(f.project).toThrow('Missing road model: missing');
  });
});
