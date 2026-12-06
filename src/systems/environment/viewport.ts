import { Fog, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { atmosphericFogRange } from '../../environment-lighting';
import type { RenderSettings } from '../../game/render-settings';
import { renderPixelRatio } from '../../render-quality';
import { EARTH_VIEW_DISTANCE } from '../terrain/earth-horizon';

interface ViewportDependencies {
  scene: Scene;
  camera: PerspectiveCamera;
  renderer: Pick<WebGLRenderer, 'setPixelRatio' | 'setSize'>;
  settings: RenderSettings;
  earthWorld?(): boolean;
}

export function createViewportRuntime(deps: ViewportDependencies) {
  function updateTerrainFog() {
    if (!(deps.scene.fog instanceof Fog)) return;
    const fog = atmosphericFogRange(
      deps.settings.fogStart, deps.settings.fogEnd, deps.settings.renderDistance, deps.settings.graphicsQuality, 'Clear', 1, 0,
    );
    deps.scene.fog.near = fog.near;
    deps.scene.fog.far = fog.far;
    deps.camera.far = deps.earthWorld?.() ? EARTH_VIEW_DISTANCE : Math.max(800, deps.settings.renderDistance * 24 + 140);
    deps.camera.updateProjectionMatrix();
  }

  function onResize() {
    deps.renderer.setPixelRatio(renderPixelRatio(deps.settings.graphicsQuality, matchMedia('(pointer: coarse)').matches, devicePixelRatio));
    deps.renderer.setSize(innerWidth, innerHeight, false);
    deps.camera.aspect = innerWidth / innerHeight;
    deps.camera.updateProjectionMatrix();
  }

  return { updateTerrainFog, onResize };
}
