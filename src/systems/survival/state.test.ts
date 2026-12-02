import { describe, expect, it } from 'vitest';
import { createSurvivalState, resetSurvivalNeeds } from './state';

describe('world survival reset', () => {
  it('resets needs and rest in place without resetting the later dive phase', () => {
    const state = createSurvivalState();
    const { needs, rest, diving } = state;
    Object.assign(needs, { hunger: 14, thirst: 8 });
    Object.assign(rest, { stillSeconds: 5, healingCredit: 12 });
    Object.assign(diving, { diving: true, air: 3 });

    resetSurvivalNeeds(state);

    expect(state.needs).toBe(needs);
    expect(state.rest).toBe(rest);
    expect(state.diving).toBe(diving);
    expect(needs).toEqual({ hunger: 100, thirst: 100 });
    expect(rest).toEqual({ stillSeconds: 0, healingCredit: 0 });
    expect(diving).toEqual({ diving: true, air: 3 });
  });
});
