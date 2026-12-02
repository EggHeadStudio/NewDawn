import { Group } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { planetPositionToGeographic } from '../../planet';
import type { CollisionMoveRequest, CollisionMoveResult } from '../../wildlife-collision';
import { createAtlasLandingProbe, type AtlasLandingDependencies } from './landing-probe';

function fixture() {
  const destination = planetPositionToGeographic(20000, 30000, 2.18);
  const player = new Group();
  player.position.set(20000, 1, 30000);
  const vehicle = new Group();
  vehicle.position.set(21000, 1, 31000);
  const npc = new Group();
  npc.position.set(22000, 1, 32000);
  const structures: StructuralPiece[] = [];
  const workers: { actor: Group; state: { health?: number } }[] = [];
  const live: {
    world: { heightAt(x: number, z: number): number };
    player: Group;
    npc: Group;
    station: { x: number; z: number } | null;
  } = { world: { heightAt: () => 1 }, player, npc, station: null };
  const moveBody = vi.fn((request: CollisionMoveRequest): CollisionMoveResult => ({
    pose: request.to, travelledM: 0, status: 'clear',
  }));
  const deps: AtlasLandingDependencies = {
    get world() { return live.world; },
    get player() { return live.player; },
    get npc() { return live.npc; },
    get serviceStation() { return live.station; },
    vehicle, structures, wildlifeCollision: { moveBody }, waterLevel: -0.08, surfaceSwimY: -0.26,
    workerEntries: () => workers,
  };
  return { destination, live, vehicle, structures, workers, moveBody, probe: createAtlasLandingProbe(deps) };
}

describe('Atlas landing probe', () => {
  it('uses the live world for land and water surface checks', () => {
    const f = fixture();
    const probe = f.probe(f.destination, false);
    expect(probe(f.destination)).toEqual({ status: 'clear', surface: { altitude: 1, water: false } });
    f.live.world = { heightAt: () => -4 };
    expect(probe(f.destination)).toEqual({ status: 'clear', surface: { altitude: -0.26, water: true } });
    expect(f.moveBody).toHaveBeenLastCalledWith(expect.objectContaining({
      body: expect.objectContaining({ radius: 0.35, height: 1.8 }),
      dt: 0,
    }));
  });

  it('returns to a supported raised floor instead of the water below it', () => {
    const f = fixture();
    f.live.world = { heightAt: () => -4 };
    f.structures.push({ id: 'upper-floor', kind: 'floor', x: 20000, z: 30000, y: 2, level: 1, rotation: 0, open: false });
    expect(f.probe(f.destination, true)(f.destination))
      .toEqual({ status: 'clear', surface: { altitude: 2.18, water: false } });
    expect(f.probe(f.destination, false)(f.destination))
      .toEqual({ status: 'clear', surface: { altitude: -0.26, water: true } });
  });

  it('rejects structures, live people and the current station at the landing', () => {
    const f = fixture();
    f.structures.push({ id: 'wall', kind: 'wall', x: 20000, z: 30000, y: 0, level: 0, rotation: 0, open: false });
    expect(f.probe(f.destination, false)(f.destination)).toEqual({ status: 'blocked' });
    f.structures.length = 0;
    f.live.station = { x: 20000, z: 30000 };
    expect(f.probe(f.destination, false)(f.destination)).toEqual({ status: 'blocked' });
    f.live.station = null;
    const actor = new Group();
    actor.position.set(20000, 1, 30000);
    f.workers.push({ actor, state: { health: 100 } });
    expect(f.probe(f.destination, false)(f.destination)).toEqual({ status: 'blocked' });
    f.workers[0].state.health = 0;
    expect(f.probe(f.destination, false)(f.destination).status).toBe('clear');
  });

  it('fails closed when terrain or collision data cannot be verified', () => {
    const f = fixture();
    const probe = f.probe(f.destination, false);
    f.live.world = { heightAt: () => Number.NaN };
    expect(probe(f.destination)).toEqual({ status: 'unavailable' });
    f.live.world = { heightAt: () => 1 };
    f.moveBody.mockImplementationOnce(request => ({ pose: request.to, travelledM: 0, status: 'incomplete' }));
    expect(probe(f.destination)).toEqual({ status: 'unavailable' });
    f.moveBody.mockImplementationOnce(request => ({ pose: request.to, travelledM: 0, status: 'blocked' }));
    expect(probe(f.destination)).toEqual({ status: 'blocked' });
  });
});
