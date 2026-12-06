import { Group, Scene, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServiceStation, type ServiceStation } from '../../service-station';
import { safeSpawn } from '../../world';
import { createStationRuntime } from './runtime';

function makeWorld(height: number) {
  return {
    size: 24 as const,
    spawnPoint: () => safeSpawn(1847),
    setRenderDistance: vi.fn((_radius: number) => {}),
    updateChunks: vi.fn((_x: number, _z: number, _immediate?: boolean) => {}),
    heightAt: vi.fn((_x: number, _z: number) => height),
    findNearest: vi.fn((_x: number, _z: number, _range: number): Object3D | undefined => undefined),
    findNearestDeposit: vi.fn((_x: number, _z: number, _range: number): Object3D | undefined => undefined),
    copyGroundCoverVisual: vi.fn((_kind: 'fern' | 'shrub') => null),
  };
}

function fixture() {
  const scene = new Scene();
  const player = new Group();
  const npc = new Group();
  const vehicle = new Group();
  const cameraGlobalPosition = new Vector3();
  const live: { world: ReturnType<typeof makeWorld>; player: Group; npc: Group; station: ServiceStation | null } = {
    world: makeWorld(3), player, npc, station: null,
  };
  const toast = vi.fn();
  const runtime = createStationRuntime({
    scene,
    get world() { return live.world; },
    seed: 1847,
    renderDistance: 1,
    get player() { return live.player; },
    get npc() { return live.npc; },
    vehicle, cameraGlobalPosition,
    buildingRecords: [], structures: [], roads: [],
    get serviceStation() { return live.station; },
    set serviceStation(value) { live.station = value; },
    toast,
  });
  return { scene, live, cameraGlobalPosition, toast, runtime };
}

afterEach(() => vi.restoreAllMocks());

describe('service station runtime', () => {
  it('restores a saved station, projects against live state and disposes it on reset', () => {
    const f = fixture();
    const saved = { ...createServiceStation({ x: 12, z: 14 }), discovered: true, part: 'carried' as const };
    f.live.player.position.set(12, 0, 14);
    f.cameraGlobalPosition.set(12, 3, 20);
    f.runtime.initializeServiceStation(saved);
    const model = f.runtime.model!;
    expect(f.live.station).toEqual(saved);
    expect(f.live.station).not.toBe(saved);
    expect(model.parent).toBe(f.scene);
    expect(model.position.toArray()).toEqual([12, 3, 14]);
    const walls = model.userData.stationWalls as Record<string, MeshStandardMaterial[]>;
    expect(walls.front[0].opacity).toBe(0.22);
    expect(walls.front[0].depthWrite).toBe(false);
    expect(f.runtime.stationDistance({ x: 12, z: 14 })).toBeCloseTo(0);

    f.live.world = makeWorld(7);
    f.live.player = new Group();
    f.live.player.position.set(12, 0, 14);
    f.runtime.projectServiceStation();
    expect(model.position.y).toBe(7);
    f.live.player.position.set(200, 0, 200);
    f.runtime.projectServiceStation();
    expect(model.visible).toBe(false);

    f.runtime.reset();
    expect(f.live.station).toBeNull();
    expect(f.runtime.model).toBeNull();
    expect(model.parent).toBeNull();
    expect(model.userData.stationDisposed).toBe(true);
    expect(f.runtime.stationDistance({ x: 0, z: 0 })).toBe(Infinity);
  });

  it('retries a blocked nearby search and restores the current streaming radius', () => {
    const f = fixture();
    const world = f.live.world;
    let radius = 1;
    world.setRenderDistance.mockImplementation(value => { radius = value; });
    world.findNearest.mockImplementation(() => radius === 2 ? new Group() : undefined);
    f.runtime.initializeServiceStation();
    expect(f.live.station).not.toBeNull();
    expect(world.setRenderDistance.mock.calls.map(([value]) => value)).toEqual([2, 3, 1]);
    expect(world.updateChunks).toHaveBeenLastCalledWith(0, 0, true);
    expect(f.runtime.model?.parent).toBe(f.scene);
    expect(f.toast).not.toHaveBeenCalled();
    f.runtime.reset();
  });

  it('reports an unavailable site and restores streaming without creating a model', () => {
    const f = fixture();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    f.live.world = makeWorld(-1);
    f.runtime.initializeServiceStation();
    expect(f.live.station).toBeNull();
    expect(f.runtime.model).toBeNull();
    expect(f.live.world.setRenderDistance.mock.calls.map(([value]) => value)).toEqual([2, 3, 1]);
    expect(f.toast).toHaveBeenCalledWith('No safe service station site found in this world');
    expect(warning).toHaveBeenCalledOnce();
  });
});
