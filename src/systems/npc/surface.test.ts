import { Group } from 'three';
import { describe, expect, it } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { createWorkerSurface } from './surface';
import { newAutonomousNpc } from './workers';

describe('worker surface', () => {
  it('uses the current world and preserves a survivor on a raised floor', () => {
    const structures: StructuralPiece[] = [
      { id: 'floor', kind: 'floor', x: 0, y: 2, z: 0, level: 0, rotation: 0, open: false },
    ];
    let world = { heightAt: (_x: number, _z: number) => 0 };
    const surface = createWorkerSurface({ get world() { return world; }, structures });
    const state = newAutonomousNpc(1847, 0, 0);
    state.y = 2.18;
    const actor = new Group();
    surface.placeWorkerOnSurface(actor, state);
    expect(actor.position.y).toBeCloseTo(2.18);
    expect(state.y).toBeCloseTo(2.18);

    world = { heightAt: (_x: number, _z: number) => 4 };
    state.x = 10;
    delete state.y;
    surface.placeWorkerOnSurface(actor, state);
    expect(actor.position.toArray()).toEqual([10, 4, 0]);
    expect(state.y).toBe(4);
  });
});
