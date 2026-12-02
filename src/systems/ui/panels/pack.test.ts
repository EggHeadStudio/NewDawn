import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyMinerals } from '../../../economy';
import type { Tool } from '../../../gameplay';
import type { StoneHand } from '../../../handled-stones';
import type { OnboardingState } from '../../../onboarding';
import { packStock, stockTotal } from '../../../storage';
import { createPackInventoryRefresh, installPackEquipment, installPackSurvival, installPackVisibility } from './pack';

class PanelElement {
  textContent = '';
  innerHTML = '';
  disabled = false;
  max = 0;
  value = 0;
  style = { width: '' };
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  classes = new Set<string>();
  classList = {
    add: (name: string) => { this.classes.add(name); },
    contains: (name: string) => this.classes.has(name),
    toggle: (name: string) => {
      if (this.classes.has(name)) { this.classes.delete(name); return false; }
      this.classes.add(name);
      return true;
    },
  };
  private children = new Map<string, PanelElement>();
  private listeners = new Map<string, Array<() => void>>();

  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  querySelector(selector: string) {
    if (!this.children.has(selector)) this.children.set(selector, new PanelElement());
    return this.children.get(selector)!;
  }
  addEventListener(type: string, listener: () => void) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  click() {
    for (const listener of this.listeners.get('click') ?? []) listener();
  }
}

function fixture() {
  const elements = new Map<string, PanelElement>();
  const element = (selector: string) => {
    if (!elements.has(selector)) elements.set(selector, new PanelElement());
    return elements.get(selector)!;
  };
  const axe = new PanelElement();
  axe.dataset.craft = 'axe';
  const pickaxe = new PanelElement();
  pickaxe.dataset.craft = 'pickaxe';
  vi.stubGlobal('document', {
    querySelector: element,
    querySelectorAll(selector: string) {
      if (selector !== '[data-craft]') throw new Error(`Unexpected selector ${selector}`);
      return [axe, pickaxe];
    },
  });
  const resources = { wood: 0, stone: 0, food: 0, water: 0 };
  const minerals = emptyMinerals();
  const ingots = { iron: 0, copper: 0, glass: 0 };
  const tools: Tool[] = [];
  const torch = { crafted: false, equipped: false, lit: false };
  const handledStones = { hand: null as StoneHand | null };
  const needs = { hunger: 50, thirst: 50 };
  let backpackEquipped = true;
  let extraLoad = 0;
  let nearWater = false;
  let stones = 0;
  let health = 100;
  let ironPickaxe = false;
  const save = vi.fn();
  const toast = vi.fn();
  const setBackpackVisible = vi.fn();
  const equipWeapon = vi.fn(() => true);
  const currentPack = () => packStock(resources, minerals, ingots, stones);
  const packTotal = () => stockTotal(currentPack()) + extraLoad;
  const panel = installPackEquipment({
    resources, minerals, tools, torch, handledStones,
    get backpackEquipped() { return backpackEquipped; },
    set backpackEquipped(value) { backpackEquipped = value; },
    currentPack, packTotal,
    setBackpackVisible, equipWeapon, toast, save,
    updateResources() {},
  });
  const survival = installPackSurvival({
    needs, resources, nearWater: () => nearWater, toast, save,
    updateResources() {},
  });
  const refreshInventory = createPackInventoryRefresh({
    resources, minerals, ingots, tools, packTotal,
    get backpackEquipped() { return backpackEquipped; },
    get stones() { return stones; },
    get health() { return health; },
    get ironPickaxe() { return ironPickaxe; },
    get carryingStationPart() { return extraLoad > 0; },
  });
  return {
    resources, minerals, ingots, tools, torch, handledStones, needs, panel, survival, refreshInventory,
    element, axe, save, toast, setBackpackVisible, equipWeapon,
    backpackEquipped: () => backpackEquipped,
    setExtraLoad: (value: number) => { extraLoad = value; },
    setNearWater: (value: boolean) => { nearWater = value; },
    setBackpack: (value: boolean) => { backpackEquipped = value; },
    setStones: (value: number) => { stones = value; },
    setHealth: (value: number) => { health = value; },
    setIronPickaxe: (value: boolean) => { ironPickaxe = value; },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('Pack equipment controller', () => {
  it('opens the Pack only when allowed and saves the guided step once per live onboarding state', () => {
    const f = fixture();
    for (const selector of ['#npcPanel', '#ainoPanel', '#storagePanel', '#stationPanel', '#smelterPanel', '#craftPanel']) {
      f.element(selector).classList.add('hidden');
    }
    const session = { paused: false };
    let onboarding: OnboardingState = { mode: 'guide', gathered: false, openedPack: false };
    const saveGame = vi.fn(async () => true);
    const clearMovement = vi.fn();
    const updateObjective = vi.fn();
    installPackVisibility({
      session, vehicleMotion: { driving: false }, constructionInput: { buildMode: false }, playerMotion: { climbing: null },
      get onboarding() { return onboarding; },
      closeResourceDetails() {}, releasePointerLock() {}, setToolHub() {}, refreshEquipmentPanel() {},
      updateObjective, saveGame, clearMovement,
    });

    f.element('#inventoryButton').click();
    expect(f.element('#craftPanel').classList.contains('hidden')).toBe(false);
    expect(onboarding.openedPack).toBe(true);
    expect(saveGame).toHaveBeenCalledOnce();
    expect(saveGame).toHaveBeenCalledWith(false);
    f.element('#closeCraft').click();
    session.paused = true;
    f.element('#inventoryButton').click();
    expect(f.element('#craftPanel').classList.contains('hidden')).toBe(true);
    expect(clearMovement).toHaveBeenCalledOnce();
    session.paused = false;
    onboarding = { mode: 'guide', gathered: false, openedPack: false };
    f.element('#inventoryButton').click();
    expect(onboarding.openedPack).toBe(true);
    expect(saveGame).toHaveBeenCalledTimes(2);
    expect(updateObjective).toHaveBeenCalledTimes(2);
  });

  it('keeps the backpack on when the carried repair part exceeds pocket capacity', () => {
    const f = fixture();
    f.resources.wood = 40;
    f.setExtraLoad(1);
    f.element('#equipBackpack').click();
    expect(f.backpackEquipped()).toBe(true);
    expect(f.save).not.toHaveBeenCalled();
    expect(f.setBackpackVisible).not.toHaveBeenCalled();
    expect(f.toast).toHaveBeenCalledWith(expect.stringContaining('Cannot remove backpack'));

    f.setExtraLoad(0);
    f.element('#equipBackpack').click();
    f.panel.refresh();
    expect(f.backpackEquipped()).toBe(false);
    expect(f.setBackpackVisible).toHaveBeenCalledWith(false);
    expect(f.element('#equipBackpack').attributes.get('aria-pressed')).toBe('false');
    expect(f.save).toHaveBeenCalledTimes(1);
  });

  it('preserves stone-hand guards and actual tool and torch transactions', () => {
    const f = fixture();
    f.resources.wood = 8;
    f.resources.stone = 4;
    f.minerals.coal = 1;
    f.handledStones.hand = 'right';
    f.axe.click();
    expect(f.tools).toEqual([]);
    expect(f.resources.wood).toBe(8);

    f.element('#craftTorch').click();
    expect(f.torch).toEqual({ crafted: true, equipped: false, lit: false });
    expect(f.resources.wood).toBe(6);
    expect(f.minerals.coal).toBe(0);
    f.handledStones.hand = 'left';
    f.element('#equipTorch').click();
    expect(f.torch.equipped).toBe(false);
    f.handledStones.hand = null;
    f.element('#equipTorch').click();
    f.element('#igniteTorch').click();
    expect(f.torch).toEqual({ crafted: true, equipped: true, lit: true });
    f.element('#equipTorch').click();
    expect(f.torch).toEqual({ crafted: true, equipped: false, lit: false });

    f.axe.click();
    expect(f.tools).toEqual(['axe']);
    expect(f.resources).toMatchObject({ wood: 3, stone: 2 });
    expect(f.equipWeapon).toHaveBeenCalledWith('axe');
    expect(f.save).toHaveBeenCalledTimes(5);
  });

  it('uses the current shoreline and real Pack resources for survival actions', () => {
    const f = fixture();
    f.resources.wood = 1;
    f.element('#distillWater').click();
    expect(f.resources).toMatchObject({ wood: 1, water: 0 });
    expect(f.toast).toHaveBeenCalledWith('Move close to water to distil');
    expect(f.save).not.toHaveBeenCalled();

    f.setNearWater(true);
    f.element('#distillWater').click();
    expect(f.resources).toMatchObject({ wood: 0, water: 1 });
    f.element('#distillWater').click();
    expect(f.toast).toHaveBeenCalledWith('Need 1 wood to distil water');
    f.element('#drinkWater').click();
    expect(f.resources.water).toBe(0);
    expect(f.needs.thirst).toBe(80);
    f.element('#eatFood').click();
    expect(f.toast).toHaveBeenCalledWith('No food in Pack');
    f.resources.food = 1;
    f.element('#eatFood').click();
    f.survival.refresh();
    expect(f.resources.food).toBe(0);
    expect(f.needs.hunger).toBe(80);
    expect(f.element('#needsStatus').textContent).toBe('Fullness 80% · Hydration 80%');
    expect(f.save).toHaveBeenCalledTimes(3);
  });

  it('refreshes inventory and capacity from current resources and equipment', () => {
    const f = fixture();
    f.resources.wood = 40;
    f.minerals.coal = 1;
    f.setStones(2);
    f.setExtraLoad(1);
    f.setHealth(75);
    f.refreshInventory();
    expect(f.element('#packHud').textContent).toBe('44/120');
    expect(f.element('#packHud').attributes.get('aria-label')).toBe('Pack 44 of 120 resource units');
    expect(f.element('#basicInventory').innerHTML).toContain('repair part');
    expect(f.element('#healthBar').style.width).toBe('75%');

    f.setBackpack(false);
    f.setIronPickaxe(true);
    f.tools.push('axe');
    f.refreshInventory();
    expect(f.element('#packCapacity').textContent).toContain('Over capacity: deposit resources or equip backpack');
    expect(f.element('#packFill').max).toBe(40);
    expect(f.element('#packHud').textContent).toBe('44/40');
    expect(f.element('#mineralInventory').innerHTML).toContain('iron pickaxe');
    expect(f.axe.disabled).toBe(true);
  });
});
