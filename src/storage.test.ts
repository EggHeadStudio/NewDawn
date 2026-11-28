import { describe, expect, it } from 'vitest';
import { emptyMinerals } from './economy';
import { PACK_CAPACITY, STORAGE_CAPACITY, depositAll, emptyStock, packStock, stockKeys, stockRoom, stockTotal, transferStock } from './storage';

describe('pack and storage resources', () => {
  it('counts basic resources, all minerals, manufactured materials and separate throwing ammunition', () => {
    const pack = packStock({ wood: 10, stone: 4, food: 3, water: 2 },
      { ...emptyMinerals(), coal: 5, clay: 2 }, { iron: 2, copper: 1, glass: 1 }, 4);
    expect(stockTotal(pack)).toBe(34);
  });

  it('limits withdrawals to pack space and deposits to storage space without losing the rest', () => {
    const pack = { ...emptyStock(), wood: PACK_CAPACITY - 1 };
    const storage = { ...emptyStock(), coal: 5 };
    expect(transferStock(storage, pack, 'coal', 5, PACK_CAPACITY)).toBe(1);
    expect(pack.coal).toBe(1);
    expect(storage.coal).toBe(4);
    expect(transferStock(storage, pack, 'coal', 1, PACK_CAPACITY)).toBe(0);
    const nearlyFull = { ...emptyStock(), wood: STORAGE_CAPACITY - 2 };
    expect(depositAll(pack, nearlyFull)).toBe(2);
    expect(stockTotal(pack) + stockTotal(storage) + stockTotal(nearlyFull)).toBe(PACK_CAPACITY - 1 + 5 + STORAGE_CAPACITY - 2);
  });

  it('preserves every resource through bulk deposit, JSON reload and withdrawal', () => {
    const pack = emptyStock();
    stockKeys.forEach((key, i) => { pack[key] = i + 1; });
    const expected = { ...pack };
    let storage = emptyStock();
    expect(depositAll(pack, storage)).toBe(stockTotal(expected));
    expect(stockTotal(pack)).toBe(0);
    storage = JSON.parse(JSON.stringify(storage));
    for (const key of stockKeys) transferStock(storage, pack, key, storage[key], PACK_CAPACITY);
    expect(pack).toEqual(expected);
    expect(stockTotal(storage)).toBe(0);
  });

  it('allows legacy overflow to be deposited without clamping, and never withdraws into an overfull pack', () => {
    const pack = { ...emptyStock(), wood: 500, food: 3.5 };
    const storage = { ...emptyStock(), stone: 1 };
    expect(stockRoom(pack, PACK_CAPACITY)).toBe(0);
    expect(transferStock(storage, pack, 'stone', 1, PACK_CAPACITY)).toBe(0);
    expect(depositAll(pack, storage)).toBe(503.5);
    expect(storage).toMatchObject({ wood: 500, food: 3.5, stone: 1 });
    expect(pack.wood).toBe(0);
  });
});
