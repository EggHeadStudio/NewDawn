import { describe, expect, it } from 'vitest';
import { World } from '../src/world';
import { createNpcBuilderResources } from '../src/systems/npc/builder-resources';
import { newAutonomousNpc } from '../src/systems/npc/workers';

describe('NPC builder finite real-world resource adapter', () => {
  it('uses the real saw/fall/cut/log pipeline and conserves timber through reload', () => {
    const world = new World(1847, 1);
    const restored = new World(1847, 1);
    try {
      const tree = world.group.children.find(object => object.userData.resource === 'wood')!;
      const id = tree.userData.resourceId as string;
      const location = world.resourceLocation(tree);
      const worker = newAutonomousNpc(1847, location.x, location.z);
      const port = createNpcBuilderResources(world);
      expect(port.find(worker, 'wood')).toBeNull();
      worker.equipment = { saw: true };
      for (let i = 0; i < 3; i++) {
        const target = port.find(worker, 'wood')!;
        expect(target.id).toContain(id);
        expect(port.collect(worker, target)).toEqual({ amount: 0, changed: true });
      }
      expect(world.treeHarvestState(tree)?.phase).toBe('fallen');
      expect(port.collect(worker, port.find(worker, 'wood')!)).toEqual({ amount: 0, changed: false });
      world.animate(0, 0, 1.6);
      for (let i = 0; i < 2; i++) expect(port.collect(worker, port.find(worker, 'wood')!)).toEqual({ amount: 0, changed: true });
      const logs = world.treeHarvestState(tree);
      if (logs?.phase !== 'logs') throw new Error('NPC did not produce actual finite logs');
      const total = logs.total;
      const first = port.collect(worker, port.find(worker, 'wood')!);
      expect(first.amount).toBe(3);
      restored.restoreTreeHarvest(world.treeHarvestSnapshot());
      restored.restoreDepleted(world.depletedSnapshot());
      const reloadPort = createNpcBuilderResources(restored);
      let collected = first.amount;
      for (let i = 0; i < 10 && !restored.depletedSnapshot().includes(id); i++) {
        const target = reloadPort.find(worker, 'wood')!;
        expect(target.id).toContain(id);
        collected += reloadPort.collect(worker, target).amount;
      }
      expect(collected).toBe(total);
      expect(restored.depletedSnapshot()).toContain(id);
      expect(restored.group.children.some(object => object.userData.resourceId === id)).toBe(false);
    } finally {
      world.dispose();
      restored.dispose();
    }
  });

  it('debits a real stone node once rather than granting repeated batches', () => {
    const world = new World(1847, 1);
    try {
      const stone = world.group.children.find(object => object.userData.resource === 'stone')!;
      const id = stone.userData.resourceId as string;
      const location = world.resourceLocation(stone);
      const worker = newAutonomousNpc(1847, location.x, location.z);
      const port = createNpcBuilderResources(world);
      const target = port.find(worker, 'stone')!;
      expect(port.collect(worker, target)).toEqual({ amount: 2, changed: true });
      expect(world.depletedSnapshot()).toContain(id);
      expect(world.group.children.some(object => object.userData.resourceId === id)).toBe(false);
      const nearby = world.findNearest(worker.x, worker.z, 1.4, 'stone');
      if (!nearby) expect(port.collect(worker, target)).toEqual({ amount: 0, changed: false });
    } finally {
      world.dispose();
    }
  });
});
