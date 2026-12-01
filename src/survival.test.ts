import { describe, expect, it } from 'vitest';
import { advanceNeeds, advanceRest, consume, createShorelineCache, distillWater, initialNeeds, isHealingCredit, isNeeds } from './survival';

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

  it('shares shoreline samples per site and refreshes after terrain changes', () => {
    const shore = { near: true };
    const inland = { near: false };
    let samples = 0;
    const cached = createShorelineCache((site: typeof shore) => { samples++; return site.near; });
    expect(cached(shore, 0)).toBe(true);
    expect(cached(inland, 0)).toBe(false);
    shore.near = false;
    inland.near = true;
    expect(cached(shore, 1999)).toBe(true);
    expect(cached(inland, 1999)).toBe(false);
    expect(samples).toBe(2);
    expect(cached(shore, 2000)).toBe(false);
    expect(cached(inland, 2000)).toBe(true);
    expect(samples).toBe(4);
  });

  it('rests in a safe shelter, paying for bounded gradual recovery without duplicating supplies', () => {
    const needs = { hunger: 35, thirst: 40 };
    const stock = { wood: 0, stone: 0, food: 1, water: 1 };
    const rest = { stillSeconds: 0, healingCredit: 0 };
    expect(advanceRest(rest, needs, stock, 60, 4, true).status).toBe('settling');
    expect(stock.food).toBe(1);
    const first = advanceRest(rest, needs, stock, 60, 2, true);
    expect(first).toEqual({ health: 60.5, status: 'healing', consumed: true });
    expect(stock).toEqual({ wood: 0, stone: 0, food: 0, water: 0 });
    expect(needs).toEqual({ hunger: 65, thirst: 70 });
    expect(rest.healingCredit).toBe(19.5);
    const interrupted = advanceRest(rest, needs, stock, first.health, 1, false);
    expect(interrupted.health).toBe(first.health);
    expect(rest.stillSeconds).toBe(0);
    const resumed = advanceRest(rest, needs, stock, first.health, 50, true);
    expect(resumed.health).toBe(80);
    expect(rest.healingCredit).toBe(0);
    expect(advanceRest(rest, needs, stock, resumed.health, 1, true).status).toBe('supplies');
  });

  it('does not consume incomplete meals, heal without time or exceed full health', () => {
    const needs = initialNeeds();
    const stock = { wood: 0, stone: 0, food: 1, water: 0 };
    const rest = { stillSeconds: 0, healingCredit: 0 };
    expect(advanceRest(rest, needs, stock, 70, 10, true).status).toBe('supplies');
    expect(stock.food).toBe(1);
    stock.water = 1;
    expect(advanceRest(rest, needs, stock, 70, 0, true).health).toBe(70);
    const result = advanceRest(rest, needs, stock, 99.5, 10, true);
    expect(result.health).toBe(100);
    expect(rest.healingCredit).toBe(19.5);
    expect(isHealingCredit(rest.healingCredit)).toBe(true);
    expect(isHealingCredit(Infinity)).toBe(false);
    expect(isHealingCredit(20.1)).toBe(false);
    expect(isHealingCredit(-1)).toBe(false);
  });

  it('does not use a paid meal credit while starved or dehydrated', () => {
    const needs = { hunger: 0, thirst: 70 };
    const stock = { wood: 0, stone: 0, food: 1, water: 1 };
    const rest = { stillSeconds: 5, healingCredit: 10 };
    expect(advanceRest(rest, needs, stock, 50, 5, true)).toEqual({
      health: 50, status: 'nourishment', consumed: false,
    });
    expect(rest.healingCredit).toBe(10);
    expect(stock).toEqual({ wood: 0, stone: 0, food: 1, water: 1 });
    expect(consume(needs, stock, 'food')).toBe(true);
    expect(advanceRest(rest, needs, stock, 50, 2, true).health).toBe(51);
  });
});
