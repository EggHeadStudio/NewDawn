import type { Inventory } from './gameplay';

export interface Needs {
  hunger: number;
  thirst: number;
}

export function initialNeeds(): Needs {
  return { hunger: 100, thirst: 100 };
}

export function isNeeds(value: unknown): value is Needs {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const needs = value as Record<string, unknown>;
  return ['hunger', 'thirst'].every(key => typeof needs[key] === 'number'
    && Number.isFinite(needs[key]) && (needs[key] as number) >= 0 && (needs[key] as number) <= 100);
}

export function advanceNeeds(needs: Needs, seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  const deprived = Math.max(0, seconds - needs.hunger * 9, seconds - needs.thirst * 6);
  needs.hunger = Math.max(0, needs.hunger - seconds / 9);
  needs.thirst = Math.max(0, needs.thirst - seconds / 6);
  return deprived * 0.05;
}

export function consume(needs: Needs, inventory: Inventory, kind: 'food' | 'water'): boolean {
  const key = kind === 'food' ? 'hunger' : 'thirst';
  if (needs[key] >= 100 || inventory[kind] <= 0) return false;
  const amount = Math.min(1, inventory[kind]);
  inventory[kind] -= amount;
  needs[key] = Math.min(100, needs[key] + 30 * amount);
  return true;
}

export function distillWater(inventory: Inventory, nearWater: boolean): boolean {
  if (!nearWater || inventory.wood < 1) return false;
  inventory.wood -= 1;
  inventory.water += 1;
  return true;
}
