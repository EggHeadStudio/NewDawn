import { describe, expect, it } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { livestockEnclosure } from './enclosure';

function fence(x: number, z: number, rotation: 0 | 1, kind: StructuralPiece['kind'] = 'woodFence'): StructuralPiece {
  return { id: `${x},${z}`, x, z, rotation, kind, y: 1, level: 0, open: false };
}

function pen() {
  return [
    ...[-2, 0, 2].flatMap(x => [fence(x, -3, 0), fence(x, 3, 0)]),
    ...[-2, 0, 2].flatMap(z => [fence(-3, z, 1), fence(3, z, 1)]),
  ];
}

describe('livestock enclosure', () => {
  it('finds only connected cells inside grounded fences and a closed gate', () => {
    const pieces = pen();
    pieces[0].kind = 'woodGate';
    expect(livestockEnclosure({ x: 0, z: 0 }, pieces, () => 1, new Set())).toHaveLength(9);
    pieces[0].open = true;
    expect(livestockEnclosure({ x: 0, z: 0 }, pieces, () => 1, new Set())).toBeNull();
  });

  it('rejects gaps, hidden pieces and unreliable ground rather than inventing a pen', () => {
    const pieces = pen();
    expect(livestockEnclosure({ x: 0, z: 0 }, pieces.slice(1), () => 1, new Set())).toBeNull();
    expect(livestockEnclosure({ x: 0, z: 0 }, pieces, () => 1, new Set([pieces[0].id]))).toBeNull();
    expect(livestockEnclosure({ x: 0, z: 0 }, pieces, () => NaN, new Set())).toBeNull();
    expect(livestockEnclosure({ x: 0, z: 0 }, pieces, (x, z) => x === -2 && z === -3 ? 0 : 1, new Set())).toBeNull();
  });
});
