import { Group } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HandTool, Tool } from '../../../gameplay';
import type { StoneHand } from '../../../handled-stones';
import { icons } from '../icons';
import { createToolHubController, type ToolHubDependencies } from './tool-hub-controller';

class FakeElement {
  dataset: Record<string, string> = {};
  textContent: string | null = '';
  innerHTML = '';
  attributes = new Map<string, string>();
  classes = new Set<string>();
  private children = new Map<string, FakeElement>();
  private listeners = new Map<string, Array<() => void>>();

  classList = {
    contains: (name: string) => this.classes.has(name),
    toggle: (name: string, force?: boolean) => {
      const active = force ?? !this.classes.has(name);
      if (active) this.classes.add(name);
      else this.classes.delete(name);
      return active;
    },
  };

  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  querySelector(selector: string) {
    if (!this.children.has(selector)) this.children.set(selector, new FakeElement());
    return this.children.get(selector)!;
  }
  addEventListener(type: string, listener: () => void) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  click() { for (const listener of this.listeners.get('click') ?? []) listener(); }
}

function fixture() {
  const elements = new Map<string, FakeElement>();
  const element = (selector: string) => {
    if (!elements.has(selector)) elements.set(selector, new FakeElement());
    return elements.get(selector)!;
  };
  const buttons = new Map<string, FakeElement>();
  for (const name of ['fists', 'stick', 'axe', 'saw', 'pickaxe', 'stones', 'terrain', 'paint']) {
    const button = new FakeElement();
    button.dataset.hub = name;
    if (name !== 'terrain' && name !== 'paint') button.setAttribute('aria-pressed', 'false');
    buttons.set(name, button);
  }
  vi.stubGlobal('document', {
    querySelector(selector: string) {
      const hub = /^\[data-hub="([^"]+)"\]$/.exec(selector);
      return hub ? buttons.get(hub[1]) : element(selector);
    },
    querySelectorAll(selector: string) {
      if (selector === '[data-hub]') return [...buttons.values()];
      if (selector === '[data-hub][aria-pressed]') {
        return [...buttons.values()].filter(button => button.getAttribute('aria-pressed') !== null);
      }
      throw new Error(`Unexpected selector ${selector}`);
    },
  });
  element('#toolHub').classes.add('hidden');

  const state: {
    gameStarted: boolean; blocked: boolean; driving: boolean; buildMode: boolean; climbing: boolean;
    player: Group; handledStones: { hand: StoneHand | null }; tools: Tool[];
    stones: number; selectedWeapon: HandTool; animationActionTime: number; gatherHintTimer: number;
  } = {
    gameStarted: true, blocked: false, driving: false, buildMode: false, climbing: false,
    player: new Group(), handledStones: { hand: null }, tools: [], stones: 0,
    selectedWeapon: 'fists', animationActionTime: 3, gatherHintTimer: 4,
  };
  const trace: string[] = [];
  const deps: ToolHubDependencies = {
    get gameStarted() { return state.gameStarted; },
    get driving() { return state.driving; },
    get buildMode() { return state.buildMode; },
    get climbing() { return state.climbing; },
    get player() { return state.player; },
    get handledStones() { return state.handledStones; },
    get tools() { return state.tools; },
    get stones() { return state.stones; },
    get selectedWeapon() { return state.selectedWeapon; },
    set selectedWeapon(value) { state.selectedWeapon = value; },
    get animationActionTime() { return state.animationActionTime; },
    set animationActionTime(value) { state.animationActionTime = value; },
    get gatherHintTimer() { return state.gatherHintTimer; },
    set gatherHintTimer(value) { state.gatherHintTimer = value; },
    gameplayBlocked: () => state.blocked,
    refreshStoneHandling: () => trace.push(`stone:${element('#toolHub').classList.contains('hidden') ? 'closed' : 'open'}`),
    closeResourceDetails: () => trace.push('close-resource'),
    releasePointerLock: () => trace.push('release-pointer'),
    updateGatherHint: dt => trace.push(`gather:${dt}:${state.gatherHintTimer}:${state.selectedWeapon}`),
    animateCharacter: (character, dt, movement) => trace.push(`animate:${character.name}:${dt}:${movement}:${state.animationActionTime}`),
    toast: message => trace.push(`toast:${message}`),
    saveGame: async notify => { trace.push(`save:${notify}:${state.selectedWeapon}`); return true; },
    enterTerrainTool: () => trace.push('terrain'),
    enterPaintTool: () => trace.push('paint'),
  };
  return { element, buttons, state, trace, controller: createToolHubController(deps) };
}

afterEach(() => vi.unstubAllGlobals());

describe('Tool Hub controller', () => {
  it('can be constructed before its live dependencies and DOM are initialized', () => {
    const deps = new Proxy({} as ToolHubDependencies, {
      get() { throw new Error('dependency read during construction'); },
    });
    vi.stubGlobal('document', {
      querySelector() { throw new Error('DOM read during construction'); },
    });
    expect(() => createToolHubController(deps)).not.toThrow();
  });

  it('keeps toggle guards and opening/closing side-effect order', () => {
    const f = fixture();
    f.controller.installToggleListeners();
    const button = f.element('#toolHubButton');
    f.state.gameStarted = false;
    button.click();
    f.state.gameStarted = true;
    for (const guard of ['blocked', 'driving', 'buildMode', 'climbing'] as const) {
      f.state[guard] = true;
      button.click();
      f.state[guard] = false;
    }
    expect(f.trace).toEqual([]);
    button.click();
    expect(f.trace).toEqual(['close-resource', 'release-pointer', 'stone:open']);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    f.trace.length = 0;
    f.state.blocked = true;
    f.element('#closeToolHub').click();
    expect(f.trace).toEqual(['stone:closed']);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('retains failed equip guards and saves only after a successful selection', () => {
    const f = fixture();
    f.controller.installSelectionListeners();
    f.controller.setToolHub(true);
    f.trace.length = 0;
    f.state.climbing = true;
    f.buttons.get('axe')!.click();
    expect(f.trace).toEqual([]);
    f.state.climbing = false;
    f.state.handledStones.hand = 'right';
    f.buttons.get('axe')!.click();
    expect(f.trace).toEqual(['toast:Move or put away the stone before equipping a tool']);
    f.state.handledStones = { hand: null };
    f.buttons.get('axe')!.click();
    expect(f.trace.at(-1)).toBe('toast:Craft an axe in Pack first');
    expect(f.state.selectedWeapon).toBe('fists');
    expect(f.element('#toolHub').classList.contains('hidden')).toBe(false);
    expect(f.trace.some(event => event.startsWith('save:'))).toBe(false);

    f.state.tools = ['axe'];
    f.state.player = new Group();
    f.state.player.name = 'replacement';
    f.state.stones = 7;
    f.trace.length = 0;
    f.buttons.get('axe')!.click();
    expect(f.trace).toEqual([
      'gather:0:0:axe', 'animate:replacement:0:0:0', 'stone:closed',
      'close-resource', 'toast:axe selected', 'save:false:axe',
    ]);
    expect(f.buttons.get('axe')!.getAttribute('aria-pressed')).toBe('true');
    expect(f.element('#weaponIcon').innerHTML).toBe(icons.axe);
    expect(f.element('#weaponButton').getAttribute('aria-label')).toBe('Attack with axe');
    expect(f.element('#stoneHubCount').textContent).toBe('Stones 7');
  });

  it('refreshes labels and counts from replacement save state without saving', () => {
    const f = fixture();
    f.controller.updateWeaponControl();
    expect(f.buttons.get('axe')!.getAttribute('aria-label')).toBe('Axe, craft in Pack first');
    f.state.tools = ['axe', 'pickaxe'];
    f.state.selectedWeapon = 'stones';
    f.state.stones = 6;
    f.controller.updateWeaponControl();
    expect(f.buttons.get('axe')!.getAttribute('aria-label')).toBe('Axe');
    expect(f.buttons.get('stones')!.getAttribute('aria-pressed')).toBe('true');
    expect(f.element('#weaponLabel').textContent).toBe('Stone');
    expect(f.element('#weaponAmmo').textContent).toBe('6');
    expect(f.element('#weaponAmmo').classList.contains('hidden')).toBe(false);
    expect(f.element('#weaponButton').getAttribute('aria-label')).toBe('Throw stone, 6 remaining');
    expect(f.trace).toEqual([]);
  });

  it('closes before terrain and paint dispatch without selecting or saving', () => {
    const f = fixture();
    f.controller.installSelectionListeners();
    for (const mode of ['terrain', 'paint']) {
      f.controller.setToolHub(true);
      f.trace.length = 0;
      f.buttons.get(mode)!.click();
      expect(f.trace).toEqual(['stone:closed', mode]);
      expect(f.state.selectedWeapon).toBe('fists');
    }
  });
});
