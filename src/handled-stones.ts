import { PLANET_WIDTH } from './planet';

export type StoneHand = 'left' | 'right';
export interface DroppedStone { id: string; x: number; y: number; z: number }
export interface HandledStones { hand: StoneHand | null; dropped: DroppedStone[] }

export const MAX_DROPPED_STONES = 256;

export function isHandledStones(value: unknown): value is HandledStones {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const state = value as Record<string, unknown>;
  if ((state.hand !== null && state.hand !== 'left' && state.hand !== 'right')
    || !Array.isArray(state.dropped) || state.dropped.length > MAX_DROPPED_STONES) return false;
  const ids = new Set<string>();
  return state.dropped.every((entry: unknown) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const stone = entry as Record<string, unknown>;
    if (typeof stone.id !== 'string' || !stone.id || stone.id.length > 128 || ids.has(stone.id)
      || typeof stone.x !== 'number' || !Number.isFinite(stone.x) || Math.abs(stone.x) > PLANET_WIDTH * 2
      || typeof stone.y !== 'number' || !Number.isFinite(stone.y) || Math.abs(stone.y) > 10000
      || typeof stone.z !== 'number' || !Number.isFinite(stone.z) || Math.abs(stone.z) > PLANET_WIDTH * 2) return false;
    ids.add(stone.id);
    return true;
  });
}

export function availableStoneHand(rightBusy: boolean, leftBusy: boolean): StoneHand | null {
  if (!rightBusy) return 'right';
  return leftBusy ? null : 'left';
}
