import { describe, expect, it } from 'vitest';
import type { AnimalState } from '../../wildlife';
import { consumeCarcass, scavengingTarget } from './scavenging';

function animal(species: AnimalState['species'], x: number, health: number, carcassAge?: number): AnimalState {
  return { id: `${species}-0`, species, x, z: 0, homeX: x, homeZ: 0, heading: 0, health,
    ...(carcassAge === undefined ? {} : { carcassAge }), behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0 };
}

describe('bounded scavenging', () => {
  it('only selects nearby edible remains for an injured predator', () => {
    const wolf = animal('wolf', 0, 1);
    const far = animal('deer', 12, 0, 10);
    const near = animal('sheep', 3, 0, 10);
    expect(scavengingTarget(wolf, [wolf, far, near], 3)).toBe(near);
    expect(scavengingTarget({ ...wolf, health: 3 }, [near], 3)).toBeUndefined();
    expect(scavengingTarget(wolf, [animal('fox', 1, 0, 10), animal('deer', 2, 1)], 3)).toBeUndefined();
  });

  it('consumes finite remains in proportion to healing and cannot reuse an exhausted carcass', () => {
    const wolf = animal('wolf', 0, 1);
    const remains = animal('deer', 1, 0, 897);
    consumeCarcass(wolf, remains, 3, 100);
    expect(wolf.health).toBeCloseTo(1.05);
    expect(remains.carcassAge).toBe(900);
    consumeCarcass(wolf, remains, 3, 100);
    consumeCarcass(wolf, remains, 3, NaN);
    expect(wolf.health).toBeCloseTo(1.05);
  });
});
