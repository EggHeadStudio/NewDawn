import { describe, expect, it } from 'vitest';
import { PLANET_WIDTH } from '../../planet';
import { createWandererContacts } from './wanderer-contacts';
import type { WandererContact } from './wanderers';

describe('wanderer construction contacts', () => {
  it('finds nearby contacts across a coordinate seam and rebuilds after demolition', () => {
    let revision = 0;
    let entries: WandererContact<string>[] = [{ kind: 'structure', id: 'wall', target: 'wall',
      x: PLANET_WIDTH / 2 - 2, z: 0, bottom: 1, top: 4, radius: 1.5 }];
    const query = createWandererContacts({ revision: () => revision, contacts: () => entries });
    const point = { x: -PLANET_WIDTH / 2 + 2, z: 0 };
    expect(query(point, 10, 32).map(contact => contact.id)).toEqual(['wall']);
    entries = [];
    revision++;
    expect(query(point, 10, 32)).toEqual([]);
  });

  it('ignores distant construction and bounds each contact batch', () => {
    const entries: WandererContact<string>[] = Array.from({ length: 60 }, (_, index) => ({
      kind: 'structure', id: `wall-${index}`, target: 'wall', x: index, z: 0, bottom: 1, top: 4, radius: 1.5,
    }));
    const query = createWandererContacts({ revision: () => 0, contacts: () => entries });
    expect(query({ x: 0, z: 0 }, 100, 32)).toHaveLength(32);
    expect(query({ x: 2000, z: 0 }, 100, 32)).toEqual([]);
  });
});
