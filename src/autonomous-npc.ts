import { PLANET_WIDTH } from './planet';

export type AutonomousActivity = 'resting' | 'waiting' | 'gathering' | 'delivering' | 'eating' | 'drinking' | 'following' | 'scouting';
export type AutonomousOrder = 'follow' | 'stay' | 'work';

export interface AutonomousNpcState {
  id: 'aino';
  name: 'Aino';
  appearanceSeed: number;
  x: number;
  z: number;
  hunger: number;
  thirst?: number;
  carrying: 0 | 2;
  activity: AutonomousActivity;
  order?: AutonomousOrder;
  health?: number;
  grudgeSeconds?: number;
}

// This fixed second identity is deliberately not a general population registry.
export interface SecondSurvivorState extends Omit<AutonomousNpcState, 'id' | 'name'> {
  id: 'leena';
  name: 'Leena';
}
export const EXTRA_WORKERS = [
  { id: 'sini', name: 'Sini', seedOffset: 271913 },
  { id: 'kaisa', name: 'Kaisa', seedOffset: 391237 },
] as const;
export type AdditionalWorkerId = typeof EXTRA_WORKERS[number]['id'];
export interface AdditionalWorkerState extends Omit<AutonomousNpcState, 'id' | 'name'> {
  id: AdditionalWorkerId;
  name: typeof EXTRA_WORKERS[number]['name'];
}
export type WorkerState = AutonomousNpcState | SecondSurvivorState | AdditionalWorkerState;

export function newAdditionalWorker(seed: number, definition: typeof EXTRA_WORKERS[number], x: number, z: number): AdditionalWorkerState {
  return { id: definition.id, name: definition.name, appearanceSeed: ((seed >>> 0) + definition.seedOffset) >>> 0,
    x, z, hunger: 100, carrying: 0, activity: 'resting' };
}

export function isAdditionalPopulation(value: unknown): value is AdditionalWorkerState[] {
  if (!Array.isArray(value) || value.length > EXTRA_WORKERS.length) return false;
  const ids = new Set<string>();
  return value.every(worker => {
    const definition = EXTRA_WORKERS.find(item => item.id === worker?.id);
    if (!definition || ids.has(definition.id) || !isWorker(worker, definition.id, definition.name)) return false;
    ids.add(definition.id);
    return true;
  });
}

export function isPendingAdditionalWorkers(value: unknown, existing: readonly AdditionalWorkerState[]): value is AdditionalWorkerId[] {
  if (!Array.isArray(value) || value.length > EXTRA_WORKERS.length) return false;
  const ids = new Set<string>();
  return value.every(id => {
    if (typeof id !== 'string' || !EXTRA_WORKERS.some(worker => worker.id === id)
      || ids.has(id) || existing.some(worker => worker.id === id)) return false;
    ids.add(id);
    return true;
  });
}

export const AINO_GRUDGE_SECONDS = 120;
export const AINO_HIT_DAMAGE = 25;

export function advanceAutonomousNeeds(state: WorkerState, dt: number) {
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError('NPC elapsed time must be finite and nonnegative');
  if ((state.health ?? 100) <= 0) return;
  state.hunger = Math.max(0, state.hunger - dt / 90);
  state.thirst = Math.max(0, (state.thirst ?? 100) - dt / 60);
}

export function newAutonomousNpc(seed: number, x: number, z: number): AutonomousNpcState {
  return { id: 'aino', name: 'Aino', appearanceSeed: ((seed >>> 0) + 76123) >>> 0,
    x, z, hunger: 100, carrying: 0, activity: 'resting' };
}

export function newSecondSurvivor(seed: number, x: number, z: number): SecondSurvivorState {
  return { id: 'leena', name: 'Leena', appearanceSeed: ((seed >>> 0) + 189731) >>> 0,
    x, z, hunger: 100, carrying: 0, activity: 'resting' };
}

function isWorker(value: unknown, id: string, name: string): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const npc = value as Record<string, unknown>;
  return npc.id === id && npc.name === name
    && typeof npc.appearanceSeed === 'number' && Number.isInteger(npc.appearanceSeed)
    && npc.appearanceSeed >= 0 && npc.appearanceSeed <= 0xffffffff
    && typeof npc.x === 'number' && Number.isFinite(npc.x) && Math.abs(npc.x) <= PLANET_WIDTH * 2
    && typeof npc.z === 'number' && Number.isFinite(npc.z) && Math.abs(npc.z) <= PLANET_WIDTH * 2
    && typeof npc.hunger === 'number' && Number.isFinite(npc.hunger) && npc.hunger >= 0 && npc.hunger <= 100
    && (npc.carrying === 0 || npc.carrying === 2)
    && (npc.thirst === undefined || (typeof npc.thirst === 'number' && Number.isFinite(npc.thirst) && npc.thirst >= 0 && npc.thirst <= 100))
    && ['resting', 'waiting', 'gathering', 'delivering', 'eating', 'drinking', 'following', 'scouting'].includes(String(npc.activity))
    && (npc.order === undefined || npc.order === 'follow' || npc.order === 'stay' || npc.order === 'work')
    && (npc.health === undefined || (typeof npc.health === 'number' && Number.isFinite(npc.health) && npc.health >= 0 && npc.health <= 100))
    && (npc.grudgeSeconds === undefined || (typeof npc.grudgeSeconds === 'number' && Number.isFinite(npc.grudgeSeconds)
      && npc.grudgeSeconds >= 0 && npc.grudgeSeconds <= AINO_GRUDGE_SECONDS));
}

export function isAutonomousNpc(value: unknown): value is AutonomousNpcState {
  return isWorker(value, 'aino', 'Aino');
}

export function isSecondSurvivor(value: unknown): value is SecondSurvivorState {
  return isWorker(value, 'leena', 'Leena');
}

export function recruitAutonomousNpc(state: WorkerState) {
  if ((state.health ?? 100) <= 0 || (state.grudgeSeconds ?? 0) > 0) return false;
  if (state.order !== undefined) return true;
  if (state.hunger < 30) return false;
  state.order = 'stay';
  return true;
}

export function hitAutonomousNpc(state: WorkerState) {
  if ((state.health ?? 100) <= 0) return false;
  state.health = Math.max(0, (state.health ?? 100) - AINO_HIT_DAMAGE);
  state.grudgeSeconds = AINO_GRUDGE_SECONDS;
  state.activity = 'waiting';
  delete state.order;
  return true;
}

export function damageAutonomousNpc(state: WorkerState, damage: number) {
  if (!Number.isFinite(damage) || damage <= 0) throw new RangeError('NPC damage must be positive and finite');
  if ((state.health ?? 100) <= 0) return false;
  state.health = Math.max(0, (state.health ?? 100) - damage);
  state.activity = 'waiting';
  return true;
}

export function chooseAutonomousActivity(state: WorkerState, minute: number,
  hasCargoStorage: boolean, hasFood: boolean, hasStorage: boolean, hasWater = false): AutonomousActivity {
  const thirsty = (state.thirst ?? 100) < 60 && hasWater;
  const hungry = state.hunger < 60 && hasFood;
  const drinkFirst = thirsty && (!hungry || (state.thirst ?? 100) <= state.hunger);
  if (state.order === 'follow' || state.order === 'stay') {
    if (drinkFirst) return 'drinking';
    if (state.hunger < 60 && hasFood) return 'eating';
    if (thirsty) return 'drinking';
    if (state.hunger < 20) return 'waiting';
    return state.order === 'follow' ? 'following' : 'resting';
  }
  if (state.carrying) {
    if (hasCargoStorage) return 'delivering';
    if (drinkFirst) return 'drinking';
    if (state.hunger < 60 && hasFood) return 'eating';
    if (thirsty) return 'drinking';
    return !hasStorage && minute >= 360 && minute < 1320 && state.hunger >= 20 ? 'scouting' : 'waiting';
  }
  if (drinkFirst) return 'drinking';
  if (state.hunger < 60 && hasFood) return 'eating';
  if (thirsty) return 'drinking';
  if (minute < 360 || minute >= 1320) return 'resting';
  if (state.hunger < 20 || (hasStorage && !hasCargoStorage)) return 'waiting';
  return 'gathering';
}
