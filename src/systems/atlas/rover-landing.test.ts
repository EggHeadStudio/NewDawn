import { Group } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { geographicDistanceMeters } from '../../geography';
import { planetPositionToGeographic } from '../../planet';
import type { CollisionMoveRequest, CollisionMoveResult } from '../../wildlife-collision';
import { createRoverLanding } from './rover-landing';

function fixture() {
  const destination = planetPositionToGeographic(20000, 30000, 1);
  const npc = new Group();
  npc.position.set(22000, 1, 32000);
  const world = { heightAt: vi.fn(() => 1) };
  const moveBody = vi.fn((request: CollisionMoveRequest): CollisionMoveResult =>
    ({ pose: request.to, travelledM: 0, status: 'clear' }));
  const deps = { world, structures: [], serviceStation: null, npc, wildlifeCollision: { moveBody }, workerEntries: () => [] };
  return { destination, npc, world, moveBody, find: createRoverLanding(deps) };
}

describe('Atlas rover landing', () => {
  it('selects a nearby dry site with a rover-sized collision query', () => {
    const f = fixture();
    const result = f.find(f.destination, { x: 20000, z: 30000 });
    expect(result.status).toBe('clear');
    if (result.status !== 'clear') return;
    expect(geographicDistanceMeters(f.destination, result.position)).toBeCloseTo(4, 3);
    expect(f.moveBody).toHaveBeenCalledWith(expect.objectContaining({
      body: expect.objectContaining({ id: 'rover', radius: expect.any(Number), height: 2.5 }), dt: 0,
    }));
    expect(f.moveBody.mock.calls[0][0].body.radius).toBeGreaterThanOrEqual(2.35);
  });

  it('rejects water, steep ground and collision obstacles', () => {
    const f = fixture();
    f.world.heightAt.mockReturnValue(-3);
    expect(f.find(f.destination, { x: 20000, z: 30000 }).status).toBe('blocked');
    let sample = 0;
    f.world.heightAt.mockImplementation(() => ++sample % 2 ? 1 : 3);
    expect(f.find(f.destination, { x: 20000, z: 30000 }).status).toBe('blocked');
    f.world.heightAt.mockReturnValue(1);
    f.moveBody.mockImplementation(request => ({ pose: request.to, travelledM: 0, status: 'blocked' }));
    expect(f.find(f.destination, { x: 20000, z: 30000 }).status).toBe('blocked');
  });

  it('skips nearby living people when selecting the site', () => {
    const f = fixture();
    const first = f.find(f.destination, { x: 20000, z: 30000 });
    expect(first.status).toBe('clear');
    if (first.status !== 'clear') return;
    f.npc.position.set(first.x, 1, first.z);
    const second = f.find(f.destination, { x: 20000, z: 30000 });
    expect(second.status).toBe('clear');
    if (second.status !== 'clear') return;
    expect(geographicDistanceMeters(first.position, second.position)).toBeGreaterThan(2.5);
  });

  it('fails closed on unavailable terrain or collision data', () => {
    const f = fixture();
    f.world.heightAt.mockReturnValue(Number.NaN);
    expect(f.find(f.destination, { x: 20000, z: 30000 }).status).toBe('unavailable');
    f.world.heightAt.mockReturnValue(1);
    f.moveBody.mockImplementation(request => ({ pose: request.to, travelledM: 0, status: 'incomplete' }));
    expect(f.find(f.destination, { x: 20000, z: 30000 }).status).toBe('unavailable');
  });
});
