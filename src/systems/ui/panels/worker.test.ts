import { afterEach, describe, expect, it, vi } from 'vitest';
import { newAutonomousNpc, newSecondSurvivor, type WorkerState } from '../../npc/workers';
import { installWorkerPanel } from './worker';
import { transferNpcBuilderSupply } from '../../npc/builder-transfer';

class PanelElement {
  textContent = '';
  disabled = false;
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  classes = new Set<string>();
  classList = {
    add: (name: string) => { this.classes.add(name); },
    remove: (name: string) => { this.classes.delete(name); },
    toggle: (name: string, force: boolean) => { force ? this.classes.add(name) : this.classes.delete(name); },
  };
  private listeners = new Map<string, Array<() => void | Promise<void>>>();

  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  addEventListener(type: string, listener: () => void | Promise<void>) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  async click() {
    for (const listener of this.listeners.get('click') ?? []) await listener();
  }
}

function fixture() {
  const elements = new Map<string, PanelElement>();
  const element = (selector: string) => {
    if (!elements.has(selector)) elements.set(selector, new PanelElement());
    return elements.get(selector)!;
  };
  const orders = ['follow', 'stay', 'work'].map(order => {
    const button = new PanelElement();
    button.dataset.ainoOrder = order;
    return button;
  });
  const supplies = ['wood', 'stone', 'glass', 'saw'].map(material => {
    const button = new PanelElement();
    button.dataset.workerSupply = material;
    return button;
  });
  const jobs = ['stone', 'water'].map(job => {
    const button = new PanelElement();
    button.dataset.workerJob = job;
    return button;
  });
  vi.stubGlobal('document', {
    documentElement: { lang: 'en' },
    querySelector: element,
    querySelectorAll(selector: string) {
      if (selector === '[data-worker-supply]') return supplies;
      if (selector === '[data-worker-job]') return jobs;
      if (selector !== '[data-aino-order]') throw new Error(`Unexpected selector ${selector}`);
      return orders;
    },
  });
  const aino: { state: WorkerState; runtime: { blockedTime: number } } = {
    state: newAutonomousNpc(1, 0, 0), runtime: { blockedTime: 3 },
  };
  const leena: { state: WorkerState; runtime: { blockedTime: number } } = {
    state: newSecondSurvivor(1, 0, 0), runtime: { blockedTime: 5 },
  };
  let selected = aino;
  let canCollect = true;
  let canFollow = true;
  const resources = { wood: 0, stone: 0, food: 0, water: 2 };
  const ingots = { iron: 3, glass: 2 };
  const saveGame = vi.fn(async () => true);
  const toast = vi.fn();
  const panel = installWorkerPanel({
    selectedWorkerEntry: () => selected,
    resources,
    packCanCollect: () => canCollect,
    canFollow: () => canFollow,
    transferSupply: (id, material) => {
      expect(id).toBe(selected.state.id);
      return transferNpcBuilderSupply({ resources, ingots }, selected.state, material);
    },
    updateResources() {},
    saveGame,
    toast,
  });
  return {
    aino, leena, resources, ingots, saveGame, panel, element, orders, supplies, jobs, toast,
    select: (entry: typeof aino) => { selected = entry; },
    setCanCollect: (value: boolean) => { canCollect = value; },
    setCanFollow: (value: boolean) => { canFollow = value; },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('worker panel', () => {
  it('assigns real water work, pauses without deleting cargo and capacity-checks its return', async () => {
    const f = fixture();
    f.aino.state.order = 'work';
    await f.jobs[1].click();
    expect(f.aino.state.production?.role).toBe('water-carrier');
    f.aino.state.production!.cargo.wood = 3;
    f.aino.state.production!.cargo.water = 2;
    await f.jobs[0].click();
    expect(f.aino.state.production?.paused).toBe(true);
    f.setCanCollect(false);
    await f.element('#workerRecoverJobStock').click();
    expect(f.aino.state.production!.cargo.wood).toBe(3);
    f.setCanCollect(true);
    await f.element('#workerRecoverJobStock').click();
    expect(f.resources).toMatchObject({ wood: 3, water: 4 });
    expect(f.aino.state.production!.cargo.wood + f.aino.state.production!.cargo.water).toBe(0);
    expect(f.saveGame).toHaveBeenCalledTimes(3);
  });
  it('hands finite materials and a paid saw to the current worker without exceeding their pack', async () => {
    const f = fixture();
    f.resources.wood = 2;
    f.resources.stone = 3;
    await f.supplies[0].click();
    f.select(f.leena);
    await f.supplies[0].click();
    expect(f.aino.state.inventory?.wood).toBe(1);
    expect(f.leena.state.inventory?.wood).toBe(1);
    expect(f.resources.wood).toBe(0);
    await f.supplies[0].click();
    expect(f.toast).toHaveBeenLastCalledWith('Not enough materials in Pack');
    await f.supplies[2].click();
    await f.supplies[2].click();
    for (let i = 0; i < 3; i++) await f.supplies[1].click();
    expect(f.leena.state.inventory).toMatchObject({ wood: 1, glass: 2, stone: 3 });
    await f.supplies[1].click();
    expect(f.toast).toHaveBeenLastCalledWith('Survivor building pack is full (6 units)');
    f.resources.wood = 2;
    await f.supplies[3].click();
    expect(f.leena.state.equipment?.saw).toBe(true);
    expect(f.aino.state.equipment?.saw).not.toBe(true);
    expect(f.resources.wood).toBe(0);
    expect(f.ingots.iron).toBe(1);
    await f.supplies[3].click();
    expect(f.toast).toHaveBeenLastCalledWith('Survivor already has a saw');
    expect(f.ingots.iron).toBe(1);
  });

  it('keeps Stay and its save unchanged when settlement rules refuse a new follower', async () => {
    const f = fixture();
    await f.element('#ainoRecruit').click();
    f.setCanFollow(false);
    const saves = f.saveGame.mock.calls.length;
    await f.orders[0].click();
    expect(f.aino.state.order).toBe('stay');
    expect(f.saveGame.mock.calls).toHaveLength(saves);
  });

  it('uses the currently selected worker for recruitment and orders', async () => {
    const { aino, leena, element, orders, panel, saveGame, select } = fixture();
    select(leena);
    panel.refresh();
    expect(element('#ainoTitle').textContent).toBe('LEENA · SURVIVOR');
    await element('#ainoRecruit').click();
    expect(leena.state.order).toBe('stay');
    expect(aino.state.order).toBeUndefined();
    await orders[0].click();
    expect(leena.state.order).toBe('follow');
    expect(leena.runtime.blockedTime).toBe(0);
    select(aino);
    panel.refresh();
    expect(element('#ainoTitle').textContent).toBe('AINO · SURVIVOR');
    expect(saveGame).toHaveBeenCalledTimes(2);
  });

  it('transfers bounded water and respects Pack capacity when recovering a corpse', async () => {
    const { aino, element, panel, resources, saveGame, setCanCollect } = fixture();
    await element('#ainoGiveWater').click();
    await element('#ainoGiveWater').click();
    await element('#ainoGiveWater').click();
    expect(aino.state.inventory).toEqual({ food: 0, water: 2 });
    expect(resources.water).toBe(0);
    aino.state.health = 0;
    aino.state.carrying = 2;
    aino.state.inventory!.food = 1;
    panel.refresh();
    expect(element('#ainoGiveWater').classes.has('hidden')).toBe(true);
    setCanCollect(false);
    await element('#ainoLoot').click();
    await element('#ainoLootFood').click();
    await element('#ainoLootWater').click();
    expect(aino.state.carrying).toBe(2);
    expect(aino.state.inventory).toEqual({ food: 1, water: 2 });
    setCanCollect(true);
    await element('#ainoLoot').click();
    await element('#ainoLootFood').click();
    await element('#ainoLootWater').click();
    expect(resources).toEqual({ wood: 0, stone: 2, food: 1, water: 2 });
    expect(aino.state.carrying).toBe(0);
    expect(aino.state.inventory).toEqual({ food: 0, water: 0 });
    expect(saveGame).toHaveBeenCalledTimes(5);
  });
});
