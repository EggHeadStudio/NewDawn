import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import { createWildlifeCollision } from '../../wildlife-collision';
import { World } from '../../world';
import { createTaruRuntime, type TaruRuntimeDependencies } from './taru-runtime';

function fixture(serviceStation: { x: number; z: number } | null = null) {
  const world = new World(1847, 1);
  vi.spyOn(world, 'heightAt').mockReturnValue(5);
  const npc = new THREE.Group();
  npc.position.set(0, 5, 0);
  const player = new THREE.Group();
  player.position.set(0, 5, 0);
  const collision = createWildlifeCollision({
    animals: () => [],
    actors: () => [{ id: 'worker:taru', pose: { position: npc.position, bottomY: npc.position.y }, radius: 0.35, height: 1.8 }],
    player: () => ({ body: { id: 'player', pose: { position: player.position, bottomY: player.position.y }, radius: 0.35, height: 1.8 }, driving: false }),
    rover: () => null,
    groundY: () => 5,
    obstacles: () => ({ complete: true, obstacles: [] }),
  });
  const deps: TaruRuntimeDependencies = {
    world, npc, npcState: { recruited: true, job: 'idle', carrying: null },
    npcGeographic: planetPositionToGeographic(0, 0, 5),
    buildings: [], buildingRecords: [], structures: [], serviceStation, enemies: [],
    runtimeFrame: new PlanetaryRuntimeFrame({ x: 0, z: 0 }),
    wildlifeCollision: collision,
    reportCollisionUnavailable: vi.fn(),
    worldDistance: () => Infinity,
    updateResources: vi.fn(), updateObjective: vi.fn(), saveGame: vi.fn(async () => true),
    animateCharacter: vi.fn(),
  };
  return { world, npc, player, deps, runtime: createTaruRuntime(deps) };
}

describe('idle Taru collision recovery', () => {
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
