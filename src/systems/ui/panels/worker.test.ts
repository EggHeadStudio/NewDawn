import { afterEach, describe, expect, it, vi } from 'vitest';
import { newAutonomousNpc, newSecondSurvivor, type WorkerState } from '../../npc/workers';
import { installWorkerPanel } from './worker';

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
  vi.stubGlobal('document', {
    querySelector: element,
    querySelectorAll(selector: string) {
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
  const resources = { wood: 0, stone: 0, food: 0, water: 2 };
  const saveGame = vi.fn(async () => true);
  const panel = installWorkerPanel({
    selectedWorkerEntry: () => selected,
    resources,
    packCanCollect: () => canCollect,
    updateResources() {},
    saveGame,
    toast() {},
  });
  return {
    aino, leena, resources, saveGame, panel, element, orders,
    select: (entry: typeof aino) => { selected = entry; },
    setCanCollect: (value: boolean) => { canCollect = value; },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('worker panel', () => {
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
