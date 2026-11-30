import { PLANET_WIDTH } from './planet';

export type AutonomousActivity = 'resting' | 'waiting' | 'gathering' | 'delivering' | 'eating';

export interface AutonomousNpcState {
  id: 'aino';
  name: 'Aino';
  appearanceSeed: number;
  x: number;
  z: number;
  hunger: number;
  carrying: 0 | 2;
  activity: AutonomousActivity;
}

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
    && ['resting', 'waiting', 'gathering', 'delivering', 'eating'].includes(String(npc.activity));
}

export function chooseAutonomousActivity(state: AutonomousNpcState, minute: number,
  hasCargoStorage: boolean, hasFood: boolean, hasStorage: boolean): AutonomousActivity {
  if (state.carrying) return hasCargoStorage ? 'delivering' : 'waiting';
  if (state.hunger < 60 && hasFood) return 'eating';
  if (minute < 360 || minute >= 1320) return 'resting';
  if (state.hunger < 20 || !hasStorage) return 'waiting';
  return 'gathering';
}
