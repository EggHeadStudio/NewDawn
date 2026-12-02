import { emptyMinerals, type MineralInventory } from '../../economy';
import type { Inventory, Tool } from '../../gameplay';
import type { HandledStones } from '../../handled-stones';
import type { TorchState } from '../fire/torch';

export interface InventoryState {
  readonly resources: Inventory;
  readonly mineralInventory: MineralInventory;
  readonly ingots: { iron: number; copper: number; glass: number };
  readonly tools: Tool[];
  readonly torch: TorchState;
  readonly handledStones: HandledStones;
  ironPickaxe: boolean;
  backpackEquipped: boolean;
}

export function createInventoryState(): InventoryState {
  return {
    resources: { wood: 0, stone: 0, food: 3, water: 3 },
    mineralInventory: emptyMinerals(),
    ingots: { iron: 0, copper: 0, glass: 0 },
    tools: [],
    torch: { crafted: false, equipped: false, lit: false },
    handledStones: { hand: null, dropped: [] },
    ironPickaxe: false,
    backpackEquipped: true,
  };
}

export function resetBasicStock(state: InventoryState) {
  Object.assign(state.resources, { wood: 0, stone: 0, food: 3, water: 3 });
}

export function resetRefinedStock(state: InventoryState) {
  Object.assign(state.mineralInventory, emptyMinerals());
  Object.assign(state.ingots, { iron: 0, copper: 0, glass: 0 });
  state.ironPickaxe = false;
}

export function resetEquipment(state: InventoryState) {
  state.tools.length = 0;
  Object.assign(state.torch, { crafted: false, equipped: false, lit: false });
  state.backpackEquipped = true;
}
