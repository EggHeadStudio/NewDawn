import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import type { RoofAxis, RoofRequest } from '../../roof';
import { createRoofRuntime, roofKey } from './roof-runtime';

function wall(id: string, x: number, z: number, rotation: 0 | 1): StructuralPiece {
  return { id, kind: 'wall', x, z, y: 2, level: 0, rotation, open: false };
}

function fixture() {
  const structures = [wall('north', 0, -1, 0), wall('south', 0, 1, 0),
    wall('west', -1, 0, 1), wall('east', 1, 0, 1)];
  const resources = { wood: 1, stone: 0, food: 0, water: 0 };
  const state = {
    autoRoof: true, roofStyle: 'single' as const, roofAxis: 'z' as RoofAxis,
    pendingRoofs: new Map<string, RoofRequest>(),
  };
  const calls: string[] = [];
  const propagate = vi.fn((piece: StructuralPiece) => { calls.push(`ownership:${piece.id}`); return true; });
  const roof = createRoofRuntime({
    structures, resources, mineralInventory: { clay: 0 }, pendingRoofs: state.pendingRoofs,
    constructionStages: { startPiece(piece, direction) { calls.push(`${direction}:${piece.id}`); } },
    get autoRoof() { return state.autoRoof; },
    get roofStyle() { return state.roofStyle; },
    get roofAxis() { return state.roofAxis; },
    newPieceId: () => 'roof',
    propagateNearbyOwnership: propagate,
    refreshConstruction: () => { calls.push('refresh'); },
    updatePlacement: () => { calls.push('placement'); },
    toast: message => { calls.push(`toast:${message}`); },
    saveGame: async notify => { calls.push(`save:${notify}`); return true; },
  });
  return { structures, resources, state, calls, propagate, roof };
}

describe('automatic roof runtime', () => {
  it('retains the saved style while waiting, then pays and propagates before refreshing and saving', () => {
    const f = fixture();
    f.structures[0].owner = 'player';
    const request = { y: 2, level: 0 };
    expect(f.roof.reconcileRoofs(request)).toBe('Room enclosed; need 2 wood for its roof');
    expect(f.state.pendingRoofs.get(roofKey(request))).toMatchObject({ style: 'single', axis: 'z' });
    expect(f.resources.wood).toBe(1);
    f.state.roofAxis = 'x';
    f.resources.wood = 2;
    f.roof.retryPendingRoofs();
    const roof = f.structures.find(piece => piece.id === 'roof')!;
    expect(roof.roofShape).toMatchObject({ style: 'single', axis: 1 });
    expect(f.resources.wood).toBe(0);
    expect(f.state.pendingRoofs.size).toBe(0);
    expect(f.propagate).toHaveBeenCalledOnce();
    expect(f.calls).toEqual(['build:roof', 'ownership:roof', 'toast:Room roofed · 2 wood', 'refresh', 'placement', 'save:false']);
    f.roof.retryPendingRoofs();
    expect(f.calls).toHaveLength(6);
  });

  it('keeps pending requests untouched while automatic roofing is disabled', () => {
    const f = fixture();
    const request: RoofRequest = { y: 2, level: 0, style: 'flat' };
    f.state.pendingRoofs.set(roofKey(request), request);
    f.state.autoRoof = false;
    f.resources.wood = 2;
    f.roof.retryPendingRoofs();
    expect(f.state.pendingRoofs.get(roofKey(request))).toBe(request);
    expect(f.resources.wood).toBe(2);
    expect(f.calls).toEqual([]);
  });
});
