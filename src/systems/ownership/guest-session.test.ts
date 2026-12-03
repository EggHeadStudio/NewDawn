import { Group } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { createStructureCollisionQuery, createWildlifeCollision } from '../../wildlife-collision';
import { newAutonomousNpc } from '../npc/workers';
import { createGuestSession } from './guest-session';
import { inviteShelterGuest } from './guest-stays';

function fixture() {
  const piece = (id: string, kind: StructuralPiece['kind'], x: number, z: number, rotation: 0 | 1 = 0): StructuralPiece =>
    ({ id, kind, x, z, y: 2, level: 0, rotation, open: false, ...(kind === 'floor' ? { owner: 'player' as const } : {}) });
  const structures = [piece('floor', 'floor', 0, 0), piece('roof', 'roof', 0, 0),
    piece('frame', 'doorframe', 0, 1), piece('door', 'door', 0, 1),
    piece('left', 'wall', -1, 0, 1), piece('right', 'wall', 1, 0, 1), piece('back', 'wall', 0, -1)];
  const worker = newAutonomousNpc(1847, 0, 4);
  const actor = new Group();
  actor.position.set(0, 2.18, 4);
  expect(inviteShelterGuest(structures, { x: 0, y: 2.18, z: 0 }, worker).status).toBe('invited');
  const enemy = new Group();
  enemy.position.set(0, 2.18, 3);
  let unavailable = false;
  const collision = createWildlifeCollision({
    animals: () => [],
    actors: () => [{ id: 'worker:aino', radius: 0.35, height: 1.8, pose: { position: actor.position, bottomY: actor.position.y } }],
    player: () => ({ driving: false, body: { id: 'player', radius: 0.35, height: 1.8,
      pose: { position: { x: 30, z: 30 }, bottomY: 2.18 } } }),
    rover: () => null, groundY: () => 2,
    obstacles: query => unavailable ? { complete: false, reason: 'unavailable' } : createStructureCollisionQuery(structures, [])(query),
  });
  const report = vi.fn();
  const session = createGuestSession({
    structures, revision: 1, enemies: [enemy], wildlife: [], collision,
    workers: () => [{ state: worker, actor }], surface: () => 2.18,
    save: vi.fn(), toast: vi.fn(), reportCollisionUnavailable: report,
  });
  return { session, enemy, report, setUnavailable: () => { unavailable = true; } };
}
describe('shelter session integration', () => {
  it('accepts a closed refuge behind a real collision wall but refuses an enemy inside', () => {
    const { session, enemy } = fixture();
    expect(session.destinationFor('aino')).toMatchObject({ x: 0, y: 2.18, z: 0 });
    enemy.position.set(0, 2.18, 0.6);
    expect(session.destinationFor('aino')).toBeUndefined();
  });
  it('reports incomplete clearance and never promises the unverified shelter', () => {
    const { session, report, setUnavailable } = fixture();
    setUnavailable();
    expect(session.safeDestinationFor('aino')).toBeUndefined();
    expect(report).toHaveBeenCalledWith('unavailable');
  });
});
