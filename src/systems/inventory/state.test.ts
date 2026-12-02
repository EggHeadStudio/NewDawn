import { describe, expect, it } from 'vitest';
import { createInventoryState, resetBasicStock, resetEquipment, resetRefinedStock } from './state';

describe('world inventory reset', () => {
  it('resets each phase in place without prematurely clearing later phases', () => {
    const state = createInventoryState();
    const { resources, mineralInventory, ingots, tools, torch, handledStones } = state;
    Object.assign(resources, { wood: 7, stone: 6, food: 2, water: 1 });
    Object.assign(mineralInventory, { clay: 3, ironOre: 2 });
    Object.assign(ingots, { iron: 4, copper: 5, glass: 6 });
    tools.push('axe', 'pickaxe');
    Object.assign(torch, { crafted: true, equipped: true, lit: true });
    state.ironPickaxe = true;
    state.backpackEquipped = false;
    handledStones.hand = 'left';

    resetBasicStock(state);
    expect(state.resources).toBe(resources);
    expect(resources).toEqual({ wood: 0, stone: 0, food: 3, water: 3 });
    expect(mineralInventory.ironOre).toBe(2);
    expect(tools).toEqual(['axe', 'pickaxe']);

    resetRefinedStock(state);
    expect(state.mineralInventory).toBe(mineralInventory);
    expect(state.ingots).toBe(ingots);
    expect(mineralInventory).toEqual({ clay: 0, sand: 0, coal: 0, copperOre: 0, ironOre: 0, limestone: 0 });
    expect(ingots).toEqual({ iron: 0, copper: 0, glass: 0 });
    expect(state.ironPickaxe).toBe(false);
    expect(tools).toEqual(['axe', 'pickaxe']);
    expect(state.backpackEquipped).toBe(false);

    resetEquipment(state);
    expect(state.tools).toBe(tools);
    expect(state.torch).toBe(torch);
    expect(tools).toEqual([]);
    expect(torch).toEqual({ crafted: false, equipped: false, lit: false });
    expect(state.backpackEquipped).toBe(true);
    expect(state.handledStones).toBe(handledStones);
    expect(handledStones.hand).toBe('left');
  });
});
