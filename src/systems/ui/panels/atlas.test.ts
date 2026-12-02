import { Group } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GeographicPosition } from '../../../geography';
import { planetPositionToGeographic } from '../../../planet';
import { installAtlasPanel, type AtlasPanelDependencies } from './atlas';

vi.mock('../../atlas/renderer', () => ({
  AtlasRenderer: class {
    clear() {}
    draw() {}
  },
}));

type PanelEvent = {
  type: string;
  target: PanelElement;
  button: number;
  pointerId: number;
  clientX: number;
  clientY: number;
  deltaY: number;
  preventDefault(): void;
};

class PanelElement {
  value = '';
  textContent = '';
  type = '';
  disabled = false;
  dataset: Record<string, string> = {};
  children: PanelElement[] = [];
  classes = new Set<string>();
  classList = {
    add: (name: string) => { this.classes.add(name); },
    remove: (name: string) => { this.classes.delete(name); },
    contains: (name: string) => this.classes.has(name),
  };
  focus = vi.fn();
  setPointerCapture = vi.fn();
  private listeners = new Map<string, Array<(event: PanelEvent) => void>>();
  private descendants = new Map<string, PanelElement>();

  querySelector(selector: string) {
    if (!this.descendants.has(selector)) this.descendants.set(selector, new PanelElement());
    return this.descendants.get(selector)!;
  }
  replaceChildren() { this.children = []; }
  append(child: PanelElement) { this.children.push(child); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 400, height: 200 }; }
  addEventListener(type: string, listener: (event: PanelEvent) => void) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  dispatch(type: string, values: Partial<PanelEvent> = {}) {
    const event: PanelEvent = {
      type, target: this, button: 0, pointerId: 1, clientX: 200, clientY: 100, deltaY: 0,
      preventDefault() {}, ...values,
    };
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

function fixture() {
  const elements = new Map<string, PanelElement>();
  const element = (selector: string) => {
    if (!elements.has(selector)) elements.set(selector, new PanelElement());
    return elements.get(selector)!;
  };
  vi.stubGlobal('document', {
    querySelector: element,
    createElement: () => new PanelElement(),
    documentElement: { lang: 'en' },
  });
  element('#atlasPanel').classList.add('hidden');
  element('#atlasTeleportConfirm').classList.add('hidden');
  const player = new Group();
  player.position.set(100, 4, 200);
  const live: {
    world: { heightAt(x: number, z: number): number };
    player: Group;
    geographic: GeographicPosition;
    gameStarted: boolean;
    blocked: boolean;
    toolMode: string;
  } = {
    world: { heightAt: () => 4 }, player, geographic: planetPositionToGeographic(100, 200, 4),
    gameStarted: true, blocked: false, toolMode: 'normal',
  };
  const saveGame = vi.fn(async (_notify: boolean) => true);
  const toast = vi.fn();
  const travelFromAtlas = vi.fn();
  const deps: AtlasPanelDependencies = {
    state: { explored: [], markers: [], zoom: 1, centerLatitude: 0, centerLongitude: 0, level: 'world' },
    seed: 1847, day: 1,
    get world() { return live.world; },
    get player() { return live.player; },
    get playerGeographic() { return live.geographic; },
    serviceStation: null,
    get gameStarted() { return live.gameStarted; },
    driving: false, climbing: false, buildMode: false,
    get toolMode() { return live.toolMode; },
    gameplayBlocked: () => live.blocked,
    closeResourceDetails: vi.fn(), setToolHub: vi.fn(), releasePointerLock: vi.fn(),
    saveGame, toast, travelFromAtlas,
  };
  return { element, live, deps, saveGame, toast, travelFromAtlas, panel: installAtlasPanel(deps) };
}

afterEach(() => vi.unstubAllGlobals());

describe('Atlas panel controller', () => {
  it('opens only during unblocked gameplay and uses the current player and world', () => {
    const f = fixture();
    f.live.gameStarted = false;
    f.panel.showMap();
    expect(f.element('#atlasPanel').classList.contains('hidden')).toBe(true);
    expect(f.saveGame).not.toHaveBeenCalled();
    f.live.gameStarted = true;
    f.live.blocked = true;
    f.panel.showMap();
    expect(f.saveGame).not.toHaveBeenCalled();
    f.live.blocked = false;
    f.panel.showMap();
    expect(f.element('#atlasPanel').classList.contains('hidden')).toBe(false);
    expect(f.deps.state.explored).toHaveLength(1);
    expect(f.saveGame).toHaveBeenCalledWith(false);

    f.live.player = new Group();
    f.live.player.position.set(7, 0, 9);
    f.live.world = { heightAt: (x, z) => x + z };
    f.live.geographic = planetPositionToGeographic(7, 9);
    expect(f.panel.atlasPosition()).toEqual({ ...f.live.geographic, altitude: 16 });
  });

  it('selects and confirms a destination while preserving tool and pending-travel guards', () => {
    const f = fixture();
    f.panel.showMap();
    const canvas = f.element('#atlasCanvas');
    canvas.dispatch('pointerdown');
    canvas.dispatch('pointerup');
    expect(f.panel.destination).toEqual({ latitude: 0, longitude: 0 });
    expect(f.element('#atlasTeleport').disabled).toBe(false);
    f.live.toolMode = 'paint';
    f.element('#atlasTeleport').dispatch('click');
    expect(f.panel.choice).toBeNull();
    expect(f.toast).toHaveBeenLastCalledWith('Exit the vehicle, ladder or tool before map travel');
    f.live.toolMode = 'normal';
    f.element('#atlasTeleport').dispatch('click');
    expect(f.panel.choice).toBe('selection');
    expect(f.element('#atlasTeleportConfirm').classList.contains('hidden')).toBe(false);
    expect(f.element('#confirmTeleport').focus).toHaveBeenCalledOnce();
    f.element('#confirmTeleport').dispatch('click');
    expect(f.travelFromAtlas).toHaveBeenCalledOnce();
    f.panel.pending = true;
    f.panel.closeAtlas();
    expect(f.element('#atlasPanel').classList.contains('hidden')).toBe(false);
    f.panel.pending = false;
    f.element('#cancelTeleport').dispatch('click');
    expect(f.panel.choice).toBeNull();
    f.panel.closeAtlas();
    expect(f.element('#atlasPanel').classList.contains('hidden')).toBe(true);
  });

  it('saves a named marker at the live position and refuses the marker limit', () => {
    const f = fixture();
    f.element('#atlasMarkerName').value = '  Home  ';
    f.element('#atlasAddMarker').dispatch('click');
    expect(f.deps.state.markers).toHaveLength(1);
    expect(f.deps.state.markers[0]).toMatchObject({
      name: 'Home', latitude: f.live.geographic.latitude, longitude: f.live.geographic.longitude, altitude: 4,
    });
    expect(f.saveGame).toHaveBeenCalledOnce();
    for (let index = 1; index < 100; index++) {
      f.deps.state.markers.push({ ...f.deps.state.markers[0], id: `marker-${index}` });
    }
    f.element('#atlasAddMarker').dispatch('click');
    expect(f.deps.state.markers).toHaveLength(100);
    expect(f.saveGame).toHaveBeenCalledOnce();
    expect(f.toast).toHaveBeenLastCalledWith('Marker limit reached');
  });
});
