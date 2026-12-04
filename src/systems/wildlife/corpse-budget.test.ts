import { describe, expect, it } from 'vitest';
import { createCorpseBudget } from './corpse-budget';

describe('shared fixed-step corpse budget', () => {
  it('admits at most four mixed human/animal simulations and twelve presentations without mid-step reassignment', () => {
    const budget = createCorpseBudget(), humans = Symbol(), animals = Symbol();
    const candidates = Array.from({ length: 10 }, (_, i) => ({ key: `human:${i}`, distance: i, awake: true }));
    const quads = Array.from({ length: 10 }, (_, i) => ({ key: `animal:${i}`, distance: i + 0.5, awake: true }));
    budget.submit(humans, candidates); budget.submit(animals, quads);
    const served = new Set<string>();
    for (let frame = 0; frame < 4; frame++) {
      budget.beginStep();
      const all = [...candidates, ...quads];
      expect(all.filter(c => budget.visible(c.key))).toHaveLength(12);
      const active = all.filter(c => budget.active(c.key));
      expect(active).toHaveLength(4); active.forEach(c => served.add(c.key));
      budget.submit(humans, [...candidates].reverse());
      expect(all.filter(c => budget.active(c.key))).toEqual(active);
      expect(all.filter(c => budget.check(c.key))).toHaveLength(4);
    }
    expect(served.size).toBe(12);
    budget.forget(humans); budget.beginStep();
    expect(candidates.some(c => budget.visible(c.key))).toBe(false);
    budget.reset(); budget.beginStep();
    expect(quads.some(c => budget.visible(c.key))).toBe(false);
  });
  it('prioritizes the carried identity and excludes distant or invalid candidates', () => {
    const budget = createCorpseBudget();
    budget.submit(Symbol(), [{ key: 'carry', distance: 80, awake: true, carried: true },
      { key: 'distant', distance: 80, awake: true }, { key: 'invalid', distance: NaN, awake: true }]);
    budget.beginStep();
    expect(budget.visible('carry')).toBe(true);
    expect(budget.active('carry')).toBe(false);
    expect(budget.visible('distant')).toBe(false);
    expect(budget.visible('invalid')).toBe(false);
  });
});
