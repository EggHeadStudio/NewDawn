import { describe, expect, it } from 'vitest';
import { advanceAir, constrainSwimHeight, diveSaveFingerprint, DROWNING_DAMAGE_PER_SECOND, isDivingState, MAX_AIR_SECONDS, recoverDiveVitals } from './diving';

describe('active diving breath', () => {
  it('uses exactly 30 active seconds across uneven frame lengths and damages only afterwards', () => {
    const state = { diving: true, air: MAX_AIR_SECONDS };
    for (const duration of [0.03, 3.2, 0.77, 12, 14]) expect(advanceAir(state, true, duration)).toBeCloseTo(0);
    expect(state.air).toBeCloseTo(0);
    expect(advanceAir(state, true, 2.5)).toBeCloseTo(2.5 * DROWNING_DAMAGE_PER_SECOND);
    expect(advanceAir(state, false, 1)).toBe(0);
    expect(state.air).toBe(MAX_AIR_SECONDS);
  });

  it('preserves a partial breath through serialization and rejects corrupt values', () => {
    const state = { diving: true, air: 8.5 };
    const loaded: unknown = JSON.parse(JSON.stringify(state));
    expect(isDivingState(loaded)).toBe(true);
    expect(isDivingState({ ...state, air: 31 })).toBe(false);
    expect(isDivingState({ ...state, air: NaN })).toBe(false);
  });

  it('recovers breath and damage only for the matching saved dive', () => {
    const saved = { seed: 1, player: { x: 2, y: -2, z: 3 }, calendar: { day: 1, minute: 720 },
      health: 90, diving: { diving: true, air: 20 } };
    const recovery = { fingerprints: [diveSaveFingerprint(saved)], air: 16, health: 85 };
    const other = structuredClone(saved);
    other.seed++;
    expect(recoverDiveVitals(other, recovery)).toBe(false);
    expect(recoverDiveVitals(saved, { ...recovery, air: -1 })).toBe(false);
    expect(recoverDiveVitals(saved, recovery)).toBe(true);
    expect(saved.diving.air).toBe(16);
    expect(saved.health).toBe(85);
    expect(recoverDiveVitals({ ...other, diving: { diving: false, air: 30 } }, recovery)).toBe(false);
  });

  it('keeps divers above the seabed and stops vertical movement at floors from either side', () => {
    const floor = [{ bottom: -1, top: -0.82 }];
    expect(constrainSwimHeight(-2, 0, -4, -0.26, floor)).toBeCloseTo(-1.3);
    expect(constrainSwimHeight(-0.4, -3, -4, -0.26, floor)).toBeCloseTo(-0.52);
    expect(constrainSwimHeight(-3, -5, -4, -0.26, [])).toBeCloseTo(-3.7);
  });
});
