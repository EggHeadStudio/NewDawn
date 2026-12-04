import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import { createStructureCollisionQuery, createWildlifeCollision } from '../../wildlife-collision';
import { pieceBlocks, type StructuralPiece } from '../../construction';
import { emptyStock } from '../../storage';
import { World } from '../../world';
import { createTaruRuntime, type TaruRuntimeDependencies } from './taru-runtime';

function fixture(serviceStation: { x: number; z: number } | null = null) {
  const world = new World(1847, 1);
  vi.spyOn(world, 'heightAt').mockReturnValue(5);
  const npc = new THREE.Group();
  npc.position.set(0, 5, 0);
  const player = new THREE.Group();
  player.position.set(0, 5, 0);
  const structures: StructuralPiece[] = [];
  const buildings: THREE.Group[] = [];
  const buildingRecords: Array<TaruRuntimeDependencies['buildingRecords'][number] & { y: number }> = [];
  let revision = 0;
  const collision = createWildlifeCollision({
    animals: () => [],
    actors: () => [{ id: 'worker:taru', pose: { position: npc.position, bottomY: npc.position.y }, radius: 0.35, height: 1.8 }],
    player: () => ({ body: { id: 'player', pose: { position: player.position, bottomY: player.position.y }, radius: 0.35, height: 1.8 }, driving: false }),
    rover: () => null,
    groundY: () => 5,
    obstacles: query => createStructureCollisionQuery(structures, buildingRecords)(query),
  });
  const deps: TaruRuntimeDependencies = {
    world, npc, npcState: { recruited: true, job: 'idle', carrying: null },
    npcGeographic: planetPositionToGeographic(0, 0, 5),
    buildings, buildingRecords, structures, serviceStation, enemies: [],
    get navigationRevision() { return revision; },
    runtimeFrame: new PlanetaryRuntimeFrame({ x: 0, z: 0 }),
    wildlifeCollision: collision,
    reportCollisionUnavailable: vi.fn(),
    worldDistance: () => Infinity,
    updateResources: vi.fn(), updateObjective: vi.fn(), saveGame: vi.fn(async () => true),
    animateCharacter: vi.fn(),
  };
  return { world, npc, player, deps, structures, changed() { revision++; }, runtime: createTaruRuntime(deps),
    addStorage() {
      const model = new THREE.Group(); model.position.set(20, 5, 0); buildings.push(model);
      buildingRecords.push({ kind: 'storage', x: 20, y: 5, z: 0, rotation: 0, contents: emptyStock() });
    } };
}

describe('idle Taru collision recovery', () => {
  it('uses the shared planner through a forced multi-turn resource route with no wall penetration or phantom gathering', () => {
    const f = fixture();
    f.addStorage();
    f.player.position.set(100, 5, 100);
    f.deps.npcState.job = 'stone';
    const resource = new THREE.Mesh(); resource.position.set(8, 5, 0);
    let remaining = 1;
    vi.spyOn(f.world, 'findNearest').mockImplementation(() => remaining ? resource : undefined);
    vi.spyOn(f.world, 'resourcePosition').mockImplementation(object => object.position.clone());
    const gather = vi.spyOn(f.world, 'gatherNearest').mockImplementation(() => {
      expect(planetDistanceMeters(f.npc.position, resource.position)).toBeLessThan(1.4);
      remaining--;
      return { resource: 'stone', position: resource.position.clone() };
    });
    for (const [x, zs] of [[2, [-5, -3, -1, 1]], [4, [-1, 1, 3, 5]], [6, [-5, -3, -1, 1]]] as const) {
      for (const z of zs) f.structures.push({ id: `maze-${x}-${z}`, kind: 'wall', x, z, y: 5, rotation: 1, level: 0, open: false });
    }
    for (const z of [-4, 4]) for (const x of [-1, 1, 3, 5, 7, 9]) {
      f.structures.push({ id: `bound-${x}-${z}`, kind: 'wall', x, z, y: 5, rotation: 0, level: 0, open: false });
    }
    for (const x of [-2, 10]) for (const z of [-3, -1, 1, 3]) {
      f.structures.push({ id: `side-${x}-${z}`, kind: 'wall', x, z, y: 5, rotation: 1, level: 0, open: false });
    }
    for (let i = 0; i < 1800 && !f.deps.npcState.carrying; i++) {
      f.runtime.updateNpc(0.1);
      expect(f.structures.some(piece => pieceBlocks(piece, f.npc.position.x, 5, f.npc.position.z, 0.349))).toBe(false);
    }
    expect(remaining).toBe(0);
    expect(gather).toHaveBeenCalledTimes(1);
    expect(f.deps.npcState).toMatchObject({ carrying: 'stone', carryingAmount: 2 });
  });

  it('does not work through a nearby closed wall, and uses current geometry after a construction revision', () => {
    const f = fixture();
    f.addStorage();
    f.player.position.set(100, 5, 100);
    f.deps.npcState.job = 'stone';
    const resource = new THREE.Mesh(); resource.position.set(1, 5, 0);
    vi.spyOn(f.world, 'findNearest').mockReturnValue(resource);
    vi.spyOn(f.world, 'resourcePosition').mockReturnValue(resource.position);
    const gather = vi.spyOn(f.world, 'gatherNearest').mockReturnValue({ resource: 'stone', position: resource.position });
    f.structures.push({ id: 'wall', kind: 'wall', x: 0.5, z: 0, y: 5, rotation: 1, level: 0, open: false });
    for (let i = 0; i < 8; i++) f.runtime.updateNpc(0.1);
    expect(gather).not.toHaveBeenCalled();
    expect(f.deps.npcState.carrying).toBeNull();
    f.structures.length = 0; f.changed();
    f.runtime.updateNpc(0.1);
    expect(gather).toHaveBeenCalledTimes(1);
    expect(f.deps.npcState.carryingAmount).toBe(2);
  });
  it('separates from an overlapping player without moving once clear', () => {
    const f = fixture();
    for (let i = 0; i < 30; i++) f.runtime.updateNpc(0.1);
    expect(planetDistanceMeters(f.npc.position, f.player.position)).toBeGreaterThanOrEqual(0.7);
    const position = f.npc.position.clone();
    f.runtime.updateNpc(0.1);
    expect(planetDistanceMeters(f.npc.position, position)).toBeLessThan(0.00001);
  });

  it.each([0, NaN])('does not recover into water or unknown terrain (%s)', height => {
    const f = fixture();
    vi.spyOn(f.world, 'heightAt').mockImplementation((x, z) => x === 0 && z === 0 ? 5 : height);
    f.runtime.updateNpc(0.5);
    expect(planetDistanceMeters(f.npc.position, f.player.position)).toBeLessThan(0.00001);
  });

  it('does not recover into the service-station walls', () => {
    const f = fixture({ x: 2.2, z: 0 });
    const move = vi.spyOn(f.deps.wildlifeCollision, 'moveBody');
    f.runtime.updateNpc(0.1);
    const canOccupy = move.mock.calls[0][0].canOccupy!;
    expect(canOccupy({ x: 0, z: 0 })).toBe(false);
    expect(canOccupy({ x: -2, z: 0 })).toBe(true);
  });
});
