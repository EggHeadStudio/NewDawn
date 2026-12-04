import { Fog, PerspectiveCamera, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRenderSettings } from '../../game/render-settings';
import { createViewportRuntime } from './viewport';

afterEach(() => vi.unstubAllGlobals());

describe('render viewport integration', () => {
  it('uses live render settings for fog and camera clipping', () => {
    const scene = new Scene();
    scene.fog = new Fog('#fff', 42, 92);
    const camera = new PerspectiveCamera();
    const settings = createRenderSettings(true);
    const renderer = { setPixelRatio: vi.fn(), setSize: vi.fn() };
    const viewport = createViewportRuntime({ scene, camera, renderer, settings });

    viewport.updateTerrainFog();
    expect(scene.fog.far).toBe(36);
    expect(camera.far).toBe(800);
    settings.renderDistance = 3;
    settings.graphicsQuality = 'high';
    viewport.updateTerrainFog();
    expect(scene.fog.far).toBe(84);
    expect(camera.far).toBe(800);
    scene.fog = null;
    settings.renderDistance = 1;
    viewport.updateTerrainFog();
    expect(camera.far).toBe(800);
  });

  it('re-reads quality and pointer type when the viewport changes', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal('devicePixelRatio', 3);
    vi.stubGlobal('innerWidth', 844);
    vi.stubGlobal('innerHeight', 390);
    const camera = new PerspectiveCamera();
    const renderer = { setPixelRatio: vi.fn(), setSize: vi.fn() };
    const settings = createRenderSettings(true);
    const viewport = createViewportRuntime({ scene: new Scene(), camera, renderer, settings });

    viewport.onResize();
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1.25);
    expect(renderer.setSize).toHaveBeenLastCalledWith(844, 390, false);
    expect(camera.aspect).toBe(844 / 390);
    settings.graphicsQuality = 'high';
    vi.stubGlobal('innerWidth', 390);
    vi.stubGlobal('innerHeight', 844);
    viewport.onResize();
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1.5);
    expect(renderer.setSize).toHaveBeenLastCalledWith(390, 844, false);
    expect(camera.aspect).toBe(390 / 844);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    viewport.onResize();
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1.75);
  });
});
