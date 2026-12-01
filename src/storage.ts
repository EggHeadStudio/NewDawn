import type { Inventory } from './gameplay';
import type { MineralInventory } from './economy';
import type { Ingots } from './smelting';

export const PACK_CAPACITY = 120;
export const POCKET_CAPACITY = 40;
export const STORAGE_CAPACITY = 2400;
export const stockKeys = [
  'wood', 'stone', 'food', 'water', 'clay', 'sand', 'coal', 'copperOre',
  'ironOre', 'limestone', 'iron', 'copper', 'glass', 'throwingStones',
] as const;
export type StockKey = typeof stockKeys[number];
export type ResourceStock = Record<StockKey, number>;

export function emptyStock(): ResourceStock {
  return {
    wood: 0, stone: 0, food: 0, water: 0, clay: 0, sand: 0, coal: 0,
    copperOre: 0, ironOre: 0, limestone: 0, iron: 0, copper: 0, glass: 0, throwingStones: 0,
  };
}

export function packStock(resources: Inventory, minerals: MineralInventory, ingots: Ingots, stones: number): ResourceStock {
  return { ...resources, ...minerals, ...ingots, throwingStones: stones };
}

export function stockTotal(stock: ResourceStock): number {
  return stockKeys.reduce((total, key) => total + stock[key], 0);
}

export function stockRoom(stock: ResourceStock, capacity: number): number {
  return Math.max(0, capacity - stockTotal(stock));
}

export function carryingCapacity(backpackEquipped: boolean): number {
  return backpackEquipped ? PACK_CAPACITY : POCKET_CAPACITY;
}

export function canRemoveBackpack(stock: ResourceStock): boolean {
  return stockTotal(stock) <= POCKET_CAPACITY;
}

export function transferStock(source: ResourceStock, destination: ResourceStock, key: StockKey, requested: number, capacity: number): number {
  if (!Number.isFinite(requested) || requested <= 0) return 0;
  const available = Math.min(source[key], requested, stockRoom(destination, capacity));
  const amount = ['wood', 'stone', 'food', 'water'].includes(key) ? available : Math.floor(available);
  source[key] -= amount;
  destination[key] += amount;
  return amount;
}

export function depositAll(source: ResourceStock, destination: ResourceStock): number {
  return takeAll(source, destination, STORAGE_CAPACITY);
}

export function takeAll(source: ResourceStock, destination: ResourceStock, capacity: number): number {
  return stockKeys.reduce((amount, key) => amount + transferStock(source, destination, key, source[key], capacity), 0);
}

export function isResourceStock(value: unknown): value is ResourceStock {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const stock = value as Record<string, unknown>;
  return Object.keys(stock).length === stockKeys.length && stockKeys.every(key =>
    typeof stock[key] === 'number' && Number.isFinite(stock[key]) && stock[key] >= 0
    && (['wood', 'stone', 'food', 'water'].includes(key) || Number.isSafeInteger(stock[key])));
}
