import { describe, expect, it } from 'vitest';
import { PLANET_HEIGHT } from '../../planet';
import { editedTerrainAt } from './terrain-cover';

describe('terrain grass masking', () => {
  it('uses only vertices with nonzero weight in the visible terrain triangle', () => {
    const changed = (x: number, z: number) => x === 1 && z === 1;
    expect(editedTerrainAt(0.2, 0.2, changed)).toBe(false);
    expect(editedTerrainAt(0.8, 0.8, changed)).toBe(true);
    expect(editedTerrainAt(1, 0, changed)).toBe(false);
  });

  it('follows the reflected triangle orientation beyond a pole', () => {
    const z = PLANET_HEIGHT / 2 + 5;
    const changed = (x: number, vertexZ: number) => x === 1 && vertexZ === z + 1;
    expect(editedTerrainAt(0.2, z + 0.8, changed)).toBe(true);
    expect(editedTerrainAt(0, z + 0.8, changed)).toBe(false);
  });
});
