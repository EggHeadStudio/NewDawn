import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultAppearance } from '../../../appearance';
import type { Outfit } from '../../../assets';
import { installCharacterPanel } from './character';

const preview = vi.hoisted(() => ({
  setAppearance: vi.fn(), rotate: vi.fn(), render: vi.fn(), dispose: vi.fn(),
}));
const previewConstructor = vi.hoisted(() => vi.fn(function () { return preview; }));
vi.mock('../../../character-preview', () => ({ CharacterPreview: previewConstructor }));

class Element {
  id = '';
  value = '';
  textContent = '';
  dataset: Record<string, string> = {};
  children: Element[] = [];
  private classes = new Set<string>();
  private listeners = new Map<string, Array<() => void>>();
  classList = {
    add: (name: string) => { this.classes.add(name); },
    remove: (name: string) => { this.classes.delete(name); },
    contains: (name: string) => this.classes.has(name),
    toggle: (name: string, force: boolean) => { if (force) this.classes.add(name); else this.classes.delete(name); },
  };
  append(child: Element) { this.children.push(child); }
  addEventListener(type: string, listener: () => void) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  dispatch(type: string) { for (const listener of this.listeners.get(type) ?? []) listener(); }
}

function fixture() {
  const elements = new Map<string, Element>();
  for (const selector of ['#appearanceFields', '#characterPanel', '#characterPreview',
    '#customizeCharacter', '#finishCharacter', '#previewLeft', '#previewRight']) elements.set(selector, new Element());
  elements.get('#characterPanel')!.classList.add('hidden');
  const outfits = ['ember', 'azure'].map(outfit => {
    const button = new Element();
    button.dataset.outfit = outfit;
    return button;
  });
  const find = (element: Element, id: string): Element | undefined =>
    element.id === id ? element : element.children.map(child => find(child, id)).find(Boolean);
  const element = (selector: string) => {
    const found = elements.get(selector) ?? find(elements.get('#appearanceFields')!, selector.slice(1));
    if (!found) throw new Error(`Missing ${selector}`);
    return found;
  };
  vi.stubGlobal('document', {
    querySelector: element,
    querySelectorAll: (selector: string) => {
      if (selector !== '#outfits button') throw new Error(`Unexpected selector ${selector}`);
      return outfits;
    },
    createElement: () => new Element(),
  });
  const deps = { appearance: defaultAppearance('ember'), outfit: 'ember' as Outfit };
  const panel = installCharacterPanel(deps);
  panel.installOutfitButtons();
  return { deps, element, outfits, panel };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('character panel controller', () => {
  it('updates the live appearance and outfit, and renders only an open preview', () => {
    const f = fixture();
    f.element('#customizeCharacter').dispatch('click');
    expect(previewConstructor).toHaveBeenCalledOnce();
    expect(preview.setAppearance).toHaveBeenCalledWith(f.deps.appearance);
    f.deps.appearance = { ...f.deps.appearance, body: 'feminine' };
    f.element('#appearance-hair').value = 'braided';
    f.element('#appearance-hair').dispatch('change');
    expect(f.deps.appearance).toMatchObject({ body: 'feminine', hair: 'braided' });
    expect(preview.setAppearance).toHaveBeenLastCalledWith(f.deps.appearance);
    f.outfits[1].dispatch('click');
    expect(f.deps.appearance.outfit).toBe('azure');
    expect(f.element('#appearance-outfit').value).toBe('azure');
    expect(f.outfits[1].classList.contains('selected')).toBe(true);
    f.element('#previewLeft').dispatch('click');
    expect(preview.rotate).toHaveBeenCalledWith(-Math.PI / 4);
    f.panel.render(100);
    expect(preview.render).toHaveBeenCalledOnce();
    f.element('#finishCharacter').dispatch('click');
    f.panel.render(200);
    expect(preview.render).toHaveBeenCalledOnce();
    f.panel.dispose();
    expect(preview.dispose).toHaveBeenCalledOnce();
    f.element('#customizeCharacter').dispatch('click');
    expect(previewConstructor).toHaveBeenCalledTimes(2);
  });

  it('ignores a value outside the available appearance options', () => {
    const f = fixture();
    const before = f.deps.appearance;
    f.element('#appearance-hair').value = 'not-a-hairstyle';
    f.element('#appearance-hair').dispatch('change');
    expect(f.deps.appearance).toBe(before);
  });
});
