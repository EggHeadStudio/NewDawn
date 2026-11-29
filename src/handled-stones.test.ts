import { describe, expect, it } from 'vitest';
import { availableStoneHand, isHandledStones, MAX_DROPPED_STONES } from './handled-stones';
import { PLANET_WIDTH } from './planet';

describe('physical stone state', () => {
  it('chooses a free hand without replacing an equipped item', () => {
    expect(availableStoneHand(false, false)).toBe('right');
    expect(availableStoneHand(true, false)).toBe('left');
    expect(availableStoneHand(false, true)).toBe('right');
    expect(availableStoneHand(true, true)).toBeNull();
  });

  it('validates bounded, unique, finite persistent drops and either hand', () => {
    const state = { hand: 'left', dropped: [{ id: 'one', x: -3, y: 1, z: 8 }] };
    expect(isHandledStones(JSON.parse(JSON.stringify(state)))).toBe(true);
    expect(isHandledStones({ ...state, hand: null })).toBe(true);
    expect(isHandledStones({ ...state, hand: 'both' })).toBe(false);
    expect(isHandledStones({ ...state, dropped: [...state.dropped, state.dropped[0]] })).toBe(false);
    expect(isHandledStones({ ...state, dropped: [{ id: 'bad', x: Infinity, y: 1, z: 0 }] })).toBe(false);
    expect(isHandledStones({ ...state, dropped: [{ id: 'bad', x: PLANET_WIDTH * 3, y: 1, z: 0 }] })).toBe(false);
    expect(isHandledStones({ ...state, dropped: Array.from({ length: MAX_DROPPED_STONES + 1 }, (_, i) => ({ id: `${i}`, x: 0, y: 1, z: 0 })) })).toBe(false);
  });
});
