import { Group } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { createDoorInteraction } from './doors';

function fixture() {
  const player = new Group();
  const npc = new Group();
  const worker = new Group();
  player.position.set(5, 2, 5);
  npc.position.set(5, 2, 5);
  worker.position.set(5, 2, 5);
  const workerState = { health: 100 };
  const deps = {
    player, npc, structureCollisionDirty: false,
    workerEntries: () => [{ actor: worker, state: workerState }],
    gateClearance: vi.fn<(_piece: StructuralPiece) => 'blocked' | 'unavailable' | null>(() => null),
    doorClearance: vi.fn<(_piece: StructuralPiece) => 'blocked' | 'unavailable' | null>(() => null),
    refreshConstruction: vi.fn(),
    saveGame: vi.fn().mockResolvedValue(true),
    toast: vi.fn(),
  };
  return { player, npc, worker, workerState, deps, interact: createDoorInteraction(deps) };
}

describe('door and hatch interaction', () => {
  it('refuses a gate swing that is occupied or unverifiable, and saves clear changes', () => {
    const f = fixture();
    const gate: StructuralPiece = { id: 'gate', kind: 'woodGate', x: 0, z: 1, y: 2, level: 0, rotation: 0, open: false };
    f.deps.gateClearance.mockReturnValueOnce('blocked').mockReturnValueOnce('unavailable').mockReturnValue(null);
    f.interact(gate);
    expect(gate.open).toBe(false);
    expect(f.deps.toast).toHaveBeenLastCalledWith('Keep the gate swing clear');
    f.interact(gate);
    expect(gate.open).toBe(false);
    expect(f.deps.toast).toHaveBeenLastCalledWith('Cannot verify gate clearance');
    expect(f.deps.saveGame).not.toHaveBeenCalled();
    f.interact(gate);
    expect(gate.open).toBe(true);
    expect(f.deps.structureCollisionDirty).toBe(true);
    expect(f.deps.saveGame).toHaveBeenCalledOnce();
    f.interact(gate);
    expect(gate.open).toBe(false);
    expect(f.deps.saveGame).toHaveBeenCalledTimes(2);
  });

  it('refuses to close a door on the player or a living worker, then saves a clear closure', () => {
    const f = fixture();
    const door: StructuralPiece = { id: 'door', kind: 'door', x: 0, z: 1, y: 2, level: 0, rotation: 0, open: true };
    f.player.position.set(0, 2, 1);
    f.interact(door);
    expect(door.open).toBe(true);
    expect(f.deps.toast).toHaveBeenLastCalledWith('Step out of the doorway first');

    f.player.position.set(5, 2, 5);
    f.worker.position.set(0, 2, 1);
    f.interact(door);
    expect(door.open).toBe(true);
    expect(f.deps.toast).toHaveBeenLastCalledWith('Someone is in the doorway');
    expect(f.deps.saveGame).not.toHaveBeenCalled();

    f.workerState.health = 0;
    f.interact(door);
    expect(door.open).toBe(false);
    expect(f.deps.structureCollisionDirty).toBe(true);
    expect(f.deps.saveGame).toHaveBeenCalledWith(false);
    expect(f.deps.toast).toHaveBeenLastCalledWith('Door closed');
  });

  it('refuses to close a metal door when an animal or enemy blocks it or clearance is unknown', () => {
    const f = fixture();
    const door: StructuralPiece = { id: 'door', kind: 'metalDoor', x: 0, z: 1, y: 2, level: 0, rotation: 0, open: true };
    f.deps.doorClearance.mockReturnValueOnce('blocked').mockReturnValueOnce('unavailable').mockReturnValue(null);
    f.interact(door);
    expect(door.open).toBe(true);
    expect(f.deps.toast).toHaveBeenLastCalledWith('Keep the door swing clear');
    f.interact(door);
    expect(door.open).toBe(true);
    expect(f.deps.toast).toHaveBeenLastCalledWith('Cannot verify door clearance');
    expect(f.deps.saveGame).not.toHaveBeenCalled();
    f.interact(door);
    expect(door.open).toBe(false);
    expect(f.deps.saveGame).toHaveBeenCalledOnce();
  });

  it('checks both hatch closure and its open sweep before rebuilding and saving', () => {
    const f = fixture();
    const hatch: StructuralPiece = { id: 'hatch', kind: 'hatch', x: 0, z: 0, y: 4.58, level: 1, rotation: 0, open: true };
    f.player.position.set(0, 3.2, 0);
    f.interact(hatch);
    expect(hatch.open).toBe(true);
    expect(f.deps.toast).toHaveBeenLastCalledWith('Step clear of the hatch first');

    f.player.position.set(5, 2, 5);
    f.interact(hatch);
    expect(hatch.open).toBe(false);
    expect(f.deps.refreshConstruction).toHaveBeenCalledOnce();
    expect(f.deps.saveGame).toHaveBeenCalledOnce();

    f.player.position.set(0, 4.58, -0.98);
    f.interact(hatch);
    expect(hatch.open).toBe(false);
    expect(f.deps.toast).toHaveBeenLastCalledWith('Step clear of the hatch first');
    expect(f.deps.saveGame).toHaveBeenCalledOnce();
  });
});
