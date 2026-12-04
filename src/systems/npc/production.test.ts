import { describe, expect, it, vi } from 'vitest';
import { emptyStock, stockTotal } from '../../storage';
import { createNpcProduction, isNpcProductionState, newNpcProduction, NPC_JOB_CAPACITY } from './production';
import { isAutonomousNpc, newAutonomousNpc } from './workers';
import { reinforceStorage } from '../storage/stock-use';
import type { NpcProductionStore } from './production';

function fixture() {
  const worker = newAutonomousNpc(19, 0, 0);
  worker.production = newNpcProduction();
  const store = { kind: 'storage', x: 0, y: 3, z: 0, owner: 'aino' as string, contents: { ...emptyStock(), wood: 9 } };
  const changed = vi.fn();
  let blocked = false, near = true;
  const production = createNpcProduction({
    stores: () => [store as typeof store & { owner: 'aino' }],
    nearWater: () => near, surface: () => 3,
    reached: (_worker, from, to) => !blocked && Math.hypot(from.x - to.x, from.z - to.z) < 0.65,
    changed,
  });
  const position = { x: 0, y: 3, z: 0 };
  return { worker, store, position, changed, tick: () => production.update(worker, position, 0.1),
    block: (value: boolean) => { blocked = value; }, water: (value: boolean) => { near = value; } };
}
describe('finite shoreline production and saved work inventory', () => {
  it('uses the first physically reached dry bank rather than pursuing a coarse sample across water', () => {
    const worker = newAutonomousNpc(19, 0, 0);
    worker.production = newNpcProduction();
    worker.production.cargo.wood = 1;
    const production = createNpcProduction({ stores: () => [], nearWater: p => p.z >= 7, surface: () => 3,
      reached: (_worker, from, to) => Math.hypot(from.x - to.x, from.z - to.z) < 0.65, changed: vi.fn() });
    const distant = production.update(worker, { x: 0, y: 3, z: 0 }, 0.1);
    expect(distant?.destination?.z).toBeCloseTo(12);
    for (let i = 0; i < 30; i++) production.update(worker, { x: 0, y: 3, z: 7.1 }, 0.1);
    expect(worker.production.cargo).toMatchObject({ wood: 0, water: 1 });
    expect(stockTotal(worker.production.cargo)).toBe(1);
  });

  it('delivers all counted job stock only to the live, reached home store, with paid shelving and Continue', () => {
    const worker = newAutonomousNpc(19, 0, 0);
    worker.production = newNpcProduction();
    Object.assign(worker.production.cargo, { wood: 2, water: 1, iron: 2 });
    const source: NpcProductionStore = { kind: 'storage', x: 0, y: 3, z: 0, owner: 'aino', contents: emptyStock() };
    const home: NpcProductionStore = { kind: 'storage', x: 12, y: 3, z: 0, owner: 'aino',
      contents: { ...emptyStock(), stone: 2400 } };
    let blocked = true;
    const changed = vi.fn(), position = { x: 12, y: 3, z: 0 };
    const make = () => createNpcProduction({ stores: () => [source, home], homeStore: () => home,
      nearWater: () => false, surface: () => 3, reached: () => !blocked, changed });
    let production = make();
    expect(production.deliverHome(worker, position)).toBeNull();
    expect(stockTotal(worker.production.cargo)).toBe(5);
    const payment = { ...emptyStock(), wood: 12, iron: 4 };
    home.owner = 'player';
    expect(reinforceStorage(home, payment)).toBe(true);
    expect(payment).toMatchObject({ wood: 0, iron: 0 });
    expect(production.deliverHome(worker, position)).toBeNull();
    home.owner = 'aino';
    expect(production.deliverHome(worker, position)?.destination).toBeDefined();
    expect(home.contents).toMatchObject({ wood: 0, water: 0, iron: 0 });
    const saved = structuredClone(worker);
    expect(isAutonomousNpc(saved)).toBe(true);
    worker.production = structuredClone(saved.production);
    production = make(); // Discard all transient production caches on Continue.
    blocked = false;
    expect(production.deliverHome(worker, { x: 8, y: 3, z: 0 })?.destination).toBeDefined();
    expect(stockTotal(worker.production!.cargo)).toBe(5);
    production.deliverHome(worker, position);
    expect(home.contents).toMatchObject({ wood: 2, water: 1, iron: 2, stone: 2400 });
    expect(stockTotal(worker.production!.cargo)).toBe(0);
    expect(stockTotal(source.contents!)).toBe(0);
    expect(changed).toHaveBeenCalledOnce();
    expect(production.deliverHome(worker, position)).toBeNull();
    expect(stockTotal(home.contents!)).toBe(2405);
  });

  it('reserves daytime output for home and does not create fractional job stacks in a nearly full store', () => {
    const worker = newAutonomousNpc(19, 0, 0);
    worker.production = newNpcProduction();
    Object.assign(worker.production.cargo, { wood: 2, water: 1 });
    const source: NpcProductionStore = { kind: 'storage', x: 0, y: 3, z: 0, owner: 'aino', contents: emptyStock() };
    const home: NpcProductionStore = { ...source, x: 12, contents: { ...emptyStock(), stone: 2398, wood: 0.5 } };
    const production = createNpcProduction({ stores: () => [source, home], homeStore: () => home,
      nearWater: () => false, surface: () => 3, reached: () => true, changed: vi.fn() });
    expect(production.update(worker, { x: 0, y: 3, z: 0 }, 0.1)?.destination?.x).toBeCloseTo(12);
    expect(source.contents!.water).toBe(0);
    production.deliverHome(worker, { x: 12, y: 3, z: 0 });
    expect(worker.production.cargo).toMatchObject({ wood: 1, water: 1 });
    expect(home.contents).toMatchObject({ wood: 1.5, water: 0 });
    expect(isNpcProductionState(worker.production)).toBe(true);
    expect(production.deliverHome(worker, { x: 12, y: 3, z: 0 })).toBeNull();
    home.owner = 'player';
    expect(production.update(worker, { x: 0, y: 3, z: 0 }, 0.1)?.activity).toBe('waiting');
    expect(source.contents!.water).toBe(0);
    expect(stockTotal(home.contents!) + stockTotal(worker.production.cargo)).toBe(2401.5);
  });

  it('only withdraws/reaches/produces/delivers real goods, and survives Continue without duplicating paid inputs', () => {
    const f = fixture();
    f.block(true);
    for (let i = 0; i < 50; i++) f.tick();
    expect(f.store.contents.wood).toBe(9);
    f.block(false); f.tick();
    expect(f.store.contents.wood).toBe(6);
    expect(f.worker.production!.cargo.wood).toBe(3);
    f.water(false);
    for (let i = 0; i < 50; i++) f.tick();
    expect(f.worker.production!.cargo.water).toBe(0);
    f.water(true);
    for (let i = 0; i < 15; i++) f.tick();
    const saved = structuredClone(f.worker);
    expect(isAutonomousNpc(saved)).toBe(true);
    f.worker.production = structuredClone(saved.production);
    for (let i = 0; i < 200; i++) f.tick();
    const cargo = f.worker.production!.cargo;
    expect(f.store.contents.water).toBeGreaterThan(0);
    expect(stockTotal(f.store.contents) + stockTotal(cargo)).toBe(9);
    expect(f.store.contents.wood + cargo.wood + f.store.contents.water + cargo.water).toBe(9);
    expect(f.changed).toHaveBeenCalled();
  });
  it('respects aggregate capacity, full output stores and revoked stock ownership', () => {
    const f = fixture(), cargo = f.worker.production!.cargo;
    cargo.iron = NPC_JOB_CAPACITY - 1;
    f.tick();
    expect(cargo.wood).toBe(1);
    expect(f.store.contents.wood).toBe(8);
    expect(stockTotal(cargo)).toBe(NPC_JOB_CAPACITY);
    for (let i = 0; i < 30; i++) f.tick();
    f.store.contents.stone = 2392;
    const before = structuredClone(cargo);
    for (let i = 0; i < 50; i++) f.tick();
    expect(cargo).toEqual(before);
    f.store.contents.stone = 0;
    f.store.owner = 'player';
    for (let i = 0; i < 50; i++) f.tick();
    expect(cargo).toEqual(before);
    expect(f.store.contents.water).toBe(0);
    expect(isNpcProductionState(f.worker.production)).toBe(true);
    cargo.coal = 1;
    expect(isNpcProductionState(f.worker.production)).toBe(false);
  });
});
