import { describe, expect, it } from 'vitest';
import type { BuildingKind } from '../../gameplay';
import { createBuilding } from './building-factory';

describe('building factory', () => {
  it.each<BuildingKind>(['shelter', 'storage', 'lamp', 'generator', 'turbine', 'battery', 'cable', 'smelter'])(
    'creates the %s model with its gameplay identity', kind => {
      const building = createBuilding(kind);
      expect(building.userData.building).toBe(kind);
      expect(building.children.length).toBeGreaterThan(0);
    },
  );

  it('creates a torch post with its initially unlit flame', () => {
    const flame = createBuilding('torchpost').getObjectByName('post-flame');
    expect(flame).toBeDefined();
    expect(flame?.visible).toBe(false);
  });
});
