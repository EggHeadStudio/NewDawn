import { describe, expect, it } from 'vitest';
import { advanceNeeds, consume, distillWater, initialNeeds, isNeeds } from './survival';

describe('survival needs', () => {
  it('decreases only for supplied gameplay time and damages gradually after depletion', () => {
    const needs = initialNeeds();
    expect(advanceNeeds(needs, 0)).toBe(0);
    expect(advanceNeeds(needs, 600)).toBe(0);
    expect(needs.thirst).toBe(0);
    expect(needs.hunger).toBeCloseTo(100 / 3);
    expect(advanceNeeds(needs, 20)).toBeCloseTo(1);
    expect(needs.thirst).toBe(0);
    expect(isNeeds(JSON.parse(JSON.stringify(needs)))).toBe(true);
    expect(isNeeds({ ...needs, thirst: -1 })).toBe(false);
  });

  it('consumes real stock without wasting full or fractional supplies and distils at water', () => {
    const needs = { hunger: 50, thirst: 100 };
    const stock = { wood: 1, stone: 0, food: 0.5, water: 0 };
    expect(consume(needs, stock, 'water')).toBe(false);
    expect(consume(needs, stock, 'food')).toBe(true);
    expect(needs.hunger).toBe(65);
    expect(stock.food).toBe(0);
    expect(distillWater(stock, false)).toBe(false);
    expect(distillWater(stock, true)).toBe(true);
    expect(stock).toEqual({ wood: 0, stone: 0, food: 0, water: 1 });
    expect(consume(needs, stock, 'water')).toBe(false);
    expect(stock.water).toBe(1);
  });
});
