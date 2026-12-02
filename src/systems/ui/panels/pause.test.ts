import { DirectionalLight, WebGLRenderTarget } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultCameraSettings } from '../../../camera';
import { installPauseSettings } from './pause';

class SettingElement {
  value = '';
  checked = false;
  private listeners = new Map<string, Array<(event: { target: SettingElement }) => void>>();

  addEventListener(type: string, listener: (event: { target: SettingElement }) => void) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  dispatch(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener({ target: this });
  }
}

function fixture(saved: Record<string, string> = {}) {
  const elements = new Map<string, SettingElement>();
  const element = (selector: string) => {
    if (!elements.has(selector)) elements.set(selector, new SettingElement());
    return elements.get(selector)!;
  };
  const body = { classList: { toggle: vi.fn() } };
  const storage = new Map(Object.entries(saved));
  vi.stubGlobal('document', { querySelector: element, body });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
  });
  const world = { setRenderDistance: vi.fn(), setVegetationQuality: vi.fn() };
  const deps = {
    cameraSettings: { ...defaultCameraSettings },
    world, sky: { setQuality: vi.fn() }, shadowMap: { enabled: true },
    sun: new DirectionalLight(), moon: new DirectionalLight(),
    mouseSensitivity: 1, invertMouse: false, legacyCamera: false, gameSpeed: 2.2,
    renderDistance: 1, fogStart: 42, fogEnd: 92, graphicsQuality: 'medium' as 'low' | 'medium' | 'high',
    releasePointerLock: vi.fn(), updateCameraHint: vi.fn(), updateTerrainFog: vi.fn(),
    onResize: vi.fn(), toast: vi.fn(),
  };
  installPauseSettings(deps);
  return { deps, element, body, storage };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('pause settings', () => {
  it('restores saved graphics and mobile controls, then persists changes', () => {
    const f = fixture({
      'new-dawn-button-size': 'large',
      'new-dawn-graphics': JSON.stringify({ fogStart: 30, fogEnd: 100, quality: 'high' }),
    });
    expect(f.element('#buttonSize').value).toBe('large');
    expect(f.body.classList.toggle).toHaveBeenCalledWith('large-controls', true);
    expect(f.deps.graphicsQuality).toBe('high');
    expect(f.deps.sun.shadow.mapSize.toArray()).toEqual([2048, 2048]);
    expect(f.deps.world.setVegetationQuality).toHaveBeenCalledWith('high');
    const oldShadow = new WebGLRenderTarget(1, 1);
    const dispose = vi.spyOn(oldShadow, 'dispose');
    f.deps.sun.shadow.map = oldShadow;
    f.element('#graphicsQuality').value = 'low';
    f.element('#graphicsQuality').dispatch('change');
    expect(f.deps.graphicsQuality).toBe('low');
    expect(f.deps.shadowMap.enabled).toBe(false);
    expect(dispose).toHaveBeenCalledOnce();
    expect(f.deps.sun.shadow.map).toBeNull();
    expect(JSON.parse(f.storage.get('new-dawn-graphics')!)).toEqual({ fogStart: 30, fogEnd: 100, quality: 'low' });
    f.element('#buttonSize').value = 'normal';
    f.element('#buttonSize').dispatch('change');
    expect(f.storage.get('new-dawn-button-size')).toBe('normal');
  });

  it('updates live world and camera controls', () => {
    const f = fixture();
    const replacement = { setRenderDistance: vi.fn(), setVegetationQuality: vi.fn() };
    f.deps.world = replacement;
    f.element('#renderDistance').value = '3';
    f.element('#renderDistance').dispatch('input');
    expect(replacement.setRenderDistance).toHaveBeenCalledWith(3);
    expect(f.deps.updateTerrainFog).toHaveBeenCalledOnce();
    f.element('#cameraDistance').value = '30';
    f.element('#cameraDistance').dispatch('input');
    expect(f.deps.cameraSettings.distance).toBe(24);
    f.element('#legacyCamera').checked = true;
    f.element('#legacyCamera').dispatch('change');
    expect(f.deps.legacyCamera).toBe(true);
    expect(f.deps.releasePointerLock).toHaveBeenCalledOnce();
    expect(f.deps.updateCameraHint).toHaveBeenCalledOnce();
  });

  it('reports unreadable saved graphics while keeping the existing defaults', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = fixture({ 'new-dawn-graphics': '{' });
    expect(warn).toHaveBeenCalledWith('Could not read graphics settings', expect.any(SyntaxError));
    expect(f.deps.graphicsQuality).toBe('medium');
    expect(f.deps.fogStart).toBe(42);
  });

  it('reports a failure to persist the mobile button size', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const f = fixture();
    vi.stubGlobal('localStorage', { setItem: () => { throw new Error('storage unavailable'); } });
    f.element('#buttonSize').value = 'large';
    f.element('#buttonSize').dispatch('change');
    expect(error).toHaveBeenCalledWith('Could not save mobile button size', expect.any(Error));
    expect(f.deps.toast).toHaveBeenCalledWith('Could not save mobile button size');
  });
});
