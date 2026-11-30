import { PLANET_WIDTH } from './planet';

export type AutonomousActivity = 'resting' | 'waiting' | 'gathering' | 'delivering' | 'eating' | 'following';
export type AutonomousOrder = 'follow' | 'stay' | 'work';

export interface AutonomousNpcState {
  id: 'aino';
  name: 'Aino';
  appearanceSeed: number;
  x: number;
  z: number;
  hunger: number;
  carrying: 0 | 2;
  activity: AutonomousActivity;
  order?: AutonomousOrder;
  health?: number;
  grudgeSeconds?: number;
}

export const AINO_GRUDGE_SECONDS = 120;
export const AINO_HIT_DAMAGE = 25;

export function newAutonomousNpc(seed: number, x: number, z: number): AutonomousNpcState {
  return { id: 'aino', name: 'Aino', appearanceSeed: ((seed >>> 0) + 76123) >>> 0,
    x, z, hunger: 100, carrying: 0, activity: 'resting' };
}

export function isAutonomousNpc(value: unknown): value is AutonomousNpcState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const npc = value as Record<string, unknown>;
  return npc.id === 'aino' && npc.name === 'Aino'
    && typeof npc.appearanceSeed === 'number' && Number.isInteger(npc.appearanceSeed)
    && npc.appearanceSeed >= 0 && npc.appearanceSeed <= 0xffffffff
    && typeof npc.x === 'number' && Number.isFinite(npc.x) && Math.abs(npc.x) <= PLANET_WIDTH * 2
    && typeof npc.z === 'number' && Number.isFinite(npc.z) && Math.abs(npc.z) <= PLANET_WIDTH * 2
    && typeof npc.hunger === 'number' && Number.isFinite(npc.hunger) && npc.hunger >= 0 && npc.hunger <= 100
    && (npc.carrying === 0 || npc.carrying === 2)
    && ['resting', 'waiting', 'gathering', 'delivering', 'eating', 'following'].includes(String(npc.activity))
    && (npc.order === undefined || npc.order === 'follow' || npc.order === 'stay' || npc.order === 'work')
    && (npc.health === undefined || (typeof npc.health === 'number' && Number.isFinite(npc.health) && npc.health >= 0 && npc.health <= 100))
    && (npc.grudgeSeconds === undefined || (typeof npc.grudgeSeconds === 'number' && Number.isFinite(npc.grudgeSeconds)
      && npc.grudgeSeconds >= 0 && npc.grudgeSeconds <= AINO_GRUDGE_SECONDS));
}

export function recruitAutonomousNpc(state: AutonomousNpcState) {
  if ((state.health ?? 100) <= 0 || (state.grudgeSeconds ?? 0) > 0) return false;
  if (state.order !== undefined) return true;
  if (state.hunger < 30) return false;
  state.order = 'stay';
  return true;
}

export function hitAutonomousNpc(state: AutonomousNpcState) {
  if ((state.health ?? 100) <= 0) return false;
  state.health = Math.max(0, (state.health ?? 100) - AINO_HIT_DAMAGE);
  state.grudgeSeconds = AINO_GRUDGE_SECONDS;
  state.activity = 'waiting';
  delete state.order;
  return true;
}

export function damageAutonomousNpc(state: AutonomousNpcState, damage: number) {
  if (!Number.isFinite(damage) || damage <= 0) throw new RangeError('NPC damage must be positive and finite');
  if ((state.health ?? 100) <= 0) return false;
  state.health = Math.max(0, (state.health ?? 100) - damage);
  state.activity = 'waiting';
  return true;
}

export function chooseAutonomousActivity(state: AutonomousNpcState, minute: number,
  hasCargoStorage: boolean, hasFood: boolean, hasStorage: boolean): AutonomousActivity {
  if (state.order === 'follow' || state.order === 'stay') {
    if (state.hunger < 60 && hasFood) return 'eating';
    if (state.hunger < 20) return 'waiting';
    return state.order === 'follow' ? 'following' : 'resting';
  }
  if (state.carrying) return hasCargoStorage ? 'delivering' : 'waiting';
  if (state.hunger < 60 && hasFood) return 'eating';
  if (minute < 360 || minute >= 1320) return 'resting';
  if (state.hunger < 20 || !hasStorage) return 'waiting';
  return 'gathering';
}
