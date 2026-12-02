import { describe, expect, it, vi } from 'vitest';
import { createCombatState } from '../../game/combat-state';
import type { ServiceStation } from '../../service-station';
import { emptyStock } from '../../storage';
import { createInventoryRuntime } from './runtime';
import { createInventoryState } from './state';

function fixture() {
  const inventory = createInventoryState();
  const combat = createCombatState();
  const calls: string[] = [];
  const mark = (name: string) => () => { calls.push(name); };
  const toast = vi.fn();
  let serviceStation: Pick<ServiceStation, 'part'> | null = null;
  const runtime = createInventoryRuntime({
    inventory, combat,
    get serviceStation() { return serviceStation; },
    retryPendingRoofs: mark('roof'), updateWeaponControl: mark('weapon'),
    refreshPackInventory: mark('pack'), refreshEquipmentPanel: mark('equipment'),
    updateNeedsUi: mark('needs'), storagePanel: { refresh: mark('storage') }, toast,
  });
  return {
    inventory, combat, calls, toast, runtime,
    setStation(station: Pick<ServiceStation, 'part'> | null) { serviceStation = station; },
  };
}

describe('inventory runtime', () => {
  it('counts current equipment, stones and the carried station part against capacity', () => {
    const f = fixture();
    f.inventory.resources.wood = 112;
    f.combat.stones = 1;
    expect(f.runtime.packTotal()).toBe(119);
    expect(f.runtime.packRoom()).toBe(1);
    expect(f.runtime.packCanCollect(1)).toBe(true);

    f.setStation({ part: 'carried' });
    expect(f.runtime.packTotal()).toBe(120);
    expect(f.runtime.packRoom()).toBe(0);
    expect(f.runtime.packCanCollect(1)).toBe(false);
    expect(f.toast).toHaveBeenLastCalledWith('Pack full · Need 1 free units. Deposit resources in Storage.');

    f.inventory.backpackEquipped = false;
    f.setStation({ part: 'installed' });
    expect(f.runtime.stationPartLoad()).toBe(0);
    expect(f.runtime.packRoom()).toBe(0);
    expect(f.runtime.packCanCollect(1)).toBe(false);
    expect(f.toast).toHaveBeenLastCalledWith('Pack full · Need 1 free units. Deposit resources in Storage or equip backpack.');
  });

  it('applies a transferred stock in place, including the combat stone count', () => {
    const f = fixture();
    const { resources, mineralInventory, ingots } = f.inventory;
    const stock = emptyStock();
    Object.assign(stock, { wood: 12, food: 2, clay: 3, ironOre: 4, copper: 5, throwingStones: 6 });
    f.runtime.applyPack(stock);
    expect(f.inventory.resources).toBe(resources);
    expect(f.inventory.mineralInventory).toBe(mineralInventory);
    expect(f.inventory.ingots).toBe(ingots);
    expect(f.runtime.currentPack()).toEqual(stock);
    expect(f.combat.stones).toBe(6);
  });

  it('refreshes resource consumers in order and can skip roof retries', () => {
    const f = fixture();
    f.runtime.updateResources();
    expect(f.calls).toEqual(['roof', 'weapon', 'pack', 'equipment', 'needs', 'storage']);
    f.calls.length = 0;
    f.runtime.updateResources(false);
    expect(f.calls).toEqual(['weapon', 'pack', 'equipment', 'needs', 'storage']);
  });
});
