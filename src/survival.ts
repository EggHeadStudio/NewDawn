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

export const REST_HEALING_PER_MEAL = 20;
const REST_DELAY = 5;
const REST_HEALING_PER_SECOND = 0.5;

export interface RestState {
  stillSeconds: number;
  healingCredit: number;
}

export function isHealingCredit(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
    && value >= 0 && value <= REST_HEALING_PER_MEAL;
}

export function advanceRest(
  state: RestState, needs: Needs, inventory: Inventory, health: number, seconds: number, eligible: boolean,
): { health: number; status: 'none' | 'settling' | 'supplies' | 'nourishment' | 'healing'; consumed: boolean } {
  if (!eligible || health >= 100 || health <= 0) {
    state.stillSeconds = 0;
    return { health, status: 'none', consumed: false };
  }
  if (!Number.isFinite(seconds) || seconds <= 0) return { health, status: 'settling', consumed: false };
  const before = state.stillSeconds;
  state.stillSeconds = Math.min(REST_DELAY, before + seconds);
  if (state.stillSeconds < REST_DELAY) return { health, status: 'settling', consumed: false };
  let consumed = false;
  if (state.healingCredit <= 0) {
    if (inventory.food < 1 || inventory.water < 1) return { health, status: 'supplies', consumed };
    inventory.food -= 1;
    inventory.water -= 1;
    needs.hunger = Math.min(100, needs.hunger + 30);
    needs.thirst = Math.min(100, needs.thirst + 30);
    state.healingCredit = REST_HEALING_PER_MEAL;
    consumed = true;
  }
  if (needs.hunger <= 0 || needs.thirst <= 0) return { health, status: 'nourishment', consumed };
  const activeSeconds = Math.max(0, seconds - Math.max(0, REST_DELAY - before));
  const healed = Math.min(100 - health, state.healingCredit, REST_HEALING_PER_SECOND * activeSeconds);
  state.healingCredit = Math.max(0, state.healingCredit - healed);
  return { health: health + healed, status: 'healing', consumed };
}

export function distillWater(inventory: Inventory, nearWater: boolean): boolean {
  if (!nearWater || inventory.wood < 1) return false;
  inventory.wood -= 1;
  inventory.water += 1;
  return true;
}

export function createShorelineCache<T extends object>(sample: (site: T) => boolean) {
  const entries = new WeakMap<T, { near: boolean; expires: number }>();
  return (site: T, now: number) => {
    const cached = entries.get(site);
    if (cached && cached.expires > now) return cached.near;
    const near = sample(site);
    entries.set(site, { near, expires: now + 2000 });
    return near;
  };
}
