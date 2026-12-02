import type { CombatState } from '../../game/combat-state';
import type { ServiceStation } from '../../service-station';
import { carryingCapacity, packStock, stockRoom, stockTotal, type ResourceStock } from '../../storage';
import type { InventoryState } from './state';

interface InventoryRuntimeDependencies {
  inventory: InventoryState;
  combat: Pick<CombatState, 'stones'>;
  readonly serviceStation: Pick<ServiceStation, 'part'> | null;
  retryPendingRoofs(): void;
  updateWeaponControl(): void;
  refreshPackInventory(): void;
  refreshEquipmentPanel(): void;
  updateNeedsUi(): void;
  readonly storagePanel: { refresh(): void };
  toast(message: string): void;
}

export function createInventoryRuntime(deps: InventoryRuntimeDependencies) {
  const { resources, mineralInventory, ingots } = deps.inventory;

  function updateResources(retryRoof = true) {
    if (retryRoof) (0, deps.retryPendingRoofs)();
    (0, deps.updateWeaponControl)();
    (0, deps.refreshPackInventory)();
    (0, deps.refreshEquipmentPanel)();
    (0, deps.updateNeedsUi)();
    deps.storagePanel.refresh();
  }

  function currentPack(): ResourceStock {
    return packStock(resources, mineralInventory, ingots, deps.combat.stones);
  }

  function stationPartLoad(): number {
    return deps.serviceStation?.part === 'carried' ? 1 : 0;
  }

  function packTotal(): number {
    return stockTotal(currentPack()) + stationPartLoad();
  }

  function packRoom(): number {
    return stockRoom(currentPack(), carryingCapacity(deps.inventory.backpackEquipped) - stationPartLoad());
  }

  function packCanCollect(amount: number): boolean {
    if (packRoom() >= amount) return true;
    (0, deps.toast)(`Pack full · Need ${amount} free units. Deposit resources in Storage${deps.inventory.backpackEquipped ? '.' : ' or equip backpack.'}`);
    return false;
  }

  function applyPack(stock: ResourceStock) {
    for (const key of ['wood', 'stone', 'food', 'water'] as const) resources[key] = stock[key];
    for (const key of ['clay', 'sand', 'coal', 'copperOre', 'ironOre', 'limestone'] as const) mineralInventory[key] = stock[key];
    for (const key of ['iron', 'copper', 'glass'] as const) ingots[key] = stock[key];
    deps.combat.stones = stock.throwingStones;
  }

  return { updateResources, currentPack, stationPartLoad, packTotal, packRoom, packCanCollect, applyPack };
}
