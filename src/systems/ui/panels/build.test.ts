import { afterEach, describe, expect, it, vi } from 'vitest';
import { installBuildCatalog } from './build';

class Element {
  type = '';
  textContent = '';
  innerHTML = '';
  scrollTop = 0;
  dataset: Record<string, string> = {};
  children: Element[] = [];
  private classes = new Set<string>();
  private listeners = new Map<string, Array<() => void>>();
  classList = {
    contains: (name: string) => this.classes.has(name),
    toggle: (name: string, force: boolean) => {
      if (force) this.classes.add(name);
      else this.classes.delete(name);
    },
  };
  focus = vi.fn();
  append(child: Element) { this.children.push(child); }
  querySelectorAll(selector: string) {
    if (selector === '[data-build-category]') return this.children.filter(child => child.dataset.buildCategory !== undefined);
    if (selector === '[data-menu-path]') return this.children.filter(child => child.dataset.menuPath !== undefined);
    throw new Error(`Unexpected selector ${selector}`);
  }
  querySelector(selector: string) {
    if (selector !== 'button:not(.hidden)') throw new Error(`Unexpected selector ${selector}`);
    return this.children.find(child => !child.classList.contains('hidden')) ?? null;
  }
  addEventListener(type: string, listener: () => void) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  dispatch(type: string) { for (const listener of this.listeners.get(type) ?? []) listener(); }
}

function fixture() {
  const elements = new Map(['#buildCatalog', '#buildBack', '#buildPanel'].map(selector => [selector, new Element()]));
  vi.stubGlobal('document', {
    querySelector: (selector: string) => {
      const element = elements.get(selector);
      if (!element) throw new Error(`Missing ${selector}`);
      return element;
    },
    createElement: () => new Element(),
  });
  const selectBuild = vi.fn();
  const cancelBuild = vi.fn();
  const enterRoadTool = vi.fn();
  const showCatalogPath = installBuildCatalog({ selectBuild, cancelBuild, enterRoadTool });
  const list = elements.get('#buildCatalog')!;
  const button = (key: string, value: string) => {
    const result = list.children.find(child => child.dataset[key] === value);
    if (!result) throw new Error(`Missing button ${key}=${value}`);
    return result;
  };
  return { button, elements, selectBuild, cancelBuild, enterRoadTool, showCatalogPath };
}

afterEach(() => vi.unstubAllGlobals());

describe('build catalog controller', () => {
  it('navigates nested categories, restores focus and selects the requested item', () => {
    const f = fixture();
    const back = f.elements.get('#buildBack')!;
    const panel = f.elements.get('#buildPanel')!;
    const fences = f.button('buildCategory', 'fences');
    const wood = f.button('buildCategory', 'fences/wood');
    const lowFence = f.button('building', 'woodFenceLow');
    const metalFence = f.button('building', 'metalFence');
    expect(fences.classList.contains('hidden')).toBe(false);
    expect(wood.classList.contains('hidden')).toBe(true);
    expect(lowFence.classList.contains('hidden')).toBe(true);
    panel.scrollTop = 30;
    fences.dispatch('click');
    expect(panel.scrollTop).toBe(0);
    expect(wood.classList.contains('hidden')).toBe(false);
    expect(wood.focus).toHaveBeenCalledOnce();
    wood.dispatch('click');
    expect(lowFence.classList.contains('hidden')).toBe(false);
    expect(metalFence.classList.contains('hidden')).toBe(true);
    lowFence.dispatch('click');
    expect(f.selectBuild).toHaveBeenCalledWith('woodFenceLow');
    back.dispatch('click');
    expect(wood.classList.contains('hidden')).toBe(false);
    back.dispatch('click');
    expect(back.classList.contains('hidden')).toBe(true);
    f.showCatalogPath('floors');
    expect(f.button('building', 'floor').classList.contains('hidden')).toBe(false);
  });

  it('shows special material costs and exits construction before opening the road tool', () => {
    const f = fixture();
    expect(f.button('building', 'window').innerHTML).toContain('1 glass');
    expect(f.button('building', 'reinforcedWindow').innerHTML).toContain('1 glass 2 iron ingots');
    expect(f.button('building', 'metalFence').innerHTML).toContain('4 iron ingots');
    f.button('buildCategory', 'roads').dispatch('click');
    const road = f.button('buildRoad', '');
    expect(road.classList.contains('hidden')).toBe(false);
    road.dispatch('click');
    expect(f.cancelBuild).toHaveBeenCalledOnce();
    expect(f.enterRoadTool).toHaveBeenCalledOnce();
    expect(f.cancelBuild.mock.invocationCallOrder[0]).toBeLessThan(f.enterRoadTool.mock.invocationCallOrder[0]);
  });
});
