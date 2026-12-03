import type { DirectionalLight } from 'three';
import { clampCameraDistance, type CameraSettings } from '../../../camera';
import type { Sky } from '../../../sky';
import type { World } from '../../../world';

export function renderPausePanel() {
  return `  <div id="pausePanel" class="panel hidden"><div class="panel-header"><h2>PAUSED</h2><button id="closePause" class="close" type="button" aria-label="Close pause menu">×</button></div>
    <label class="setting">Auto follow <input id="cameraFollow" type="checkbox" checked></label>
    <label class="setting">Camera distance <input id="cameraDistance" type="range" min="5" max="24" step="1" value="12"></label>
    <label class="setting">Rotation speed <input id="cameraSpeed" type="range" min="0.3" max="2" step="0.1" value="1"></label>
    <label class="setting">Smoothing <input id="cameraSmoothing" type="range" min="2" max="12" step="1" value="5"></label>
    <label class="setting">Mouse sensitivity <input id="mouseSensitivity" type="range" min="0.3" max="2" step="0.1" value="1"></label>
    <label class="setting">Invert vertical look <input id="invertMouse" type="checkbox"></label>
    <label class="setting">Legacy right-drag <input id="legacyCamera" type="checkbox"></label>
    <label class="setting">Game speed <input id="gameSpeed" type="range" min="0.5" max="8" step="0.1" value="2.2"></label>
    <label class="setting">Terrain distance <input id="renderDistance" type="range" min="1" max="3" step="1" value="1"></label>
    <label class="setting">Fog start <input id="fogStart" type="range" min="12" max="160" step="2" value="42"></label>
    <label class="setting">Fog end <input id="fogEnd" type="range" min="24" max="220" step="2" value="92"></label>
    <label class="setting">Quality <select id="graphicsQuality"><option value="low">Low</option><option value="medium" selected>Medium</option><option value="high">High</option></select></label>
    <label class="setting">Mobile button size <select id="buttonSize"><option value="normal">Normal</option><option value="large">Large</option></select></label>
    <button id="showPerformance" class="secondary" type="button">SHOW PERFORMANCE MONITOR</button>
    <button id="pauseControls" class="secondary" type="button">CONTROLS GUIDE</button>
    <button id="skipIntroduction" class="secondary">SKIP INTRODUCTION</button><button id="restartIntroduction" class="secondary">RESTART INTRODUCTION</button>
    <p><a href="${import.meta.env.BASE_URL}assets/animals/bay-horse-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Bay Horse: vinish.dev (CC BY 4.0), optimized for NewDawn</a><br><a href="${import.meta.env.BASE_URL}assets/maps/LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Historical map: Natural Earth (public domain)</a></p>
    <p>Game version: ${__APP_VERSION__}<br><a href="${import.meta.env.BASE_URL}assets/environment/sky/moon-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Moon texture: Solar System Scope (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/animals/red-squirrel-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Squirrel model: vinish.dev (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/animals/gray-wolf-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Wolf model: vinish.dev (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/animals/grizzly-bear-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Bear model: vinish.dev (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/environment/trees/vinish-trees-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Palm model: vinish.dev (CC BY 4.0)</a></p><button id="exitFullscreen" class="secondary">EXIT FULLSCREEN</button>
    <button id="resumeGame" class="primary">RESUME</button><button id="saveGame" class="secondary">SAVE WORLD</button><button id="returnMenu" class="secondary">MAIN MENU</button></div>
`;
}

interface PauseSettingsDependencies {
  readonly cameraSettings: CameraSettings;
  readonly world: Pick<World, 'setRenderDistance' | 'setVegetationQuality'>;
  readonly sky: Pick<Sky, 'setQuality'>;
  readonly shadowMap: { enabled: boolean };
  readonly sun: DirectionalLight;
  readonly moon: DirectionalLight;
  mouseSensitivity: number;
  invertMouse: boolean;
  legacyCamera: boolean;
  gameSpeed: number;
  renderDistance: number;
  fogStart: number;
  fogEnd: number;
  graphicsQuality: 'low' | 'medium' | 'high';
  releasePointerLock(): void;
  updateCameraHint(): void;
  updateTerrainFog(): void;
  onResize(): void;
  toast(message: string): void;
}

export function installPauseSettings(deps: PauseSettingsDependencies) {
  document.querySelector('#cameraFollow')!.addEventListener('change', event => { deps.cameraSettings.autoFollow = (event.target as HTMLInputElement).checked; });
  document.querySelector('#cameraDistance')!.addEventListener('input', event => { deps.cameraSettings.distance = clampCameraDistance(Number((event.target as HTMLInputElement).value)); });
  document.querySelector('#cameraSpeed')!.addEventListener('input', event => { deps.cameraSettings.rotationSpeed = Number((event.target as HTMLInputElement).value); });
  document.querySelector('#cameraSmoothing')!.addEventListener('input', event => { deps.cameraSettings.smoothing = Number((event.target as HTMLInputElement).value); });
  document.querySelector('#mouseSensitivity')!.addEventListener('input', event => { deps.mouseSensitivity = Number((event.target as HTMLInputElement).value); });
  document.querySelector('#invertMouse')!.addEventListener('change', event => { deps.invertMouse = (event.target as HTMLInputElement).checked; });
  document.querySelector('#legacyCamera')!.addEventListener('change', event => {
    deps.legacyCamera = (event.target as HTMLInputElement).checked;
    if (deps.legacyCamera) deps.releasePointerLock();
    deps.updateCameraHint();
  });
  document.querySelector('#gameSpeed')!.addEventListener('input', event => { deps.gameSpeed = Number((event.target as HTMLInputElement).value); });
  const renderDistanceInput = document.querySelector<HTMLInputElement>('#renderDistance')!;
  renderDistanceInput.value = String(deps.renderDistance);
  renderDistanceInput.addEventListener('input', () => {
    deps.renderDistance = Number(renderDistanceInput.value);
    deps.world.setRenderDistance(deps.renderDistance);
    deps.updateTerrainFog();
  });
  const fogStartInput = document.querySelector<HTMLInputElement>('#fogStart')!;
  const fogEndInput = document.querySelector<HTMLInputElement>('#fogEnd')!;
  const graphicsQualityInput = document.querySelector<HTMLSelectElement>('#graphicsQuality')!;
  const buttonSizeInput = document.querySelector<HTMLSelectElement>('#buttonSize')!;
  try {
    buttonSizeInput.value = localStorage.getItem('new-dawn-button-size') === 'large' ? 'large' : 'normal';
  } catch (error) {
    console.warn('Could not read mobile button size', error);
  }
  document.body.classList.toggle('large-controls', buttonSizeInput.value === 'large');
  buttonSizeInput.addEventListener('change', () => {
    document.body.classList.toggle('large-controls', buttonSizeInput.value === 'large');
    try {
      localStorage.setItem('new-dawn-button-size', buttonSizeInput.value);
    } catch (error) {
      console.error('Could not save mobile button size', error);
      deps.toast('Could not save mobile button size');
    }
  });
  try {
    const savedGraphics = JSON.parse(localStorage.getItem('new-dawn-graphics') ?? '{}') as {
      fogStart?: number; fogEnd?: number; quality?: string;
    };
    deps.fogStart = typeof savedGraphics.fogStart === 'number' ? savedGraphics.fogStart : deps.fogStart;
    deps.fogEnd = typeof savedGraphics.fogEnd === 'number' ? savedGraphics.fogEnd : deps.fogEnd;
    deps.graphicsQuality = savedGraphics.quality === 'low' || savedGraphics.quality === 'high' ? savedGraphics.quality : 'medium';
  } catch (error) {
    console.warn('Could not read graphics settings', error);
  }
  fogStartInput.value = String(deps.fogStart);
  fogEndInput.value = String(deps.fogEnd);
  graphicsQualityInput.value = deps.graphicsQuality;
  deps.world.setVegetationQuality(deps.graphicsQuality);
  deps.sky.setQuality(deps.graphicsQuality);
  deps.shadowMap.enabled = deps.graphicsQuality !== 'low';
  deps.sun.shadow.mapSize.set(deps.graphicsQuality === 'high' ? 2048 : deps.graphicsQuality === 'medium' ? 1024 : 512, deps.graphicsQuality === 'high' ? 2048 : deps.graphicsQuality === 'medium' ? 1024 : 512);
  deps.moon.shadow.mapSize.copy(deps.sun.shadow.mapSize);
  deps.onResize();
  function persistGraphics() {
    localStorage.setItem('new-dawn-graphics', JSON.stringify({ fogStart: deps.fogStart, fogEnd: deps.fogEnd, quality: deps.graphicsQuality }));
    deps.updateTerrainFog();
  }
  fogStartInput.addEventListener('input', () => { deps.fogStart = Number(fogStartInput.value); persistGraphics(); });
  fogEndInput.addEventListener('input', () => { deps.fogEnd = Number(fogEndInput.value); persistGraphics(); });
  graphicsQualityInput.addEventListener('change', () => {
    deps.graphicsQuality = graphicsQualityInput.value as typeof deps.graphicsQuality;
    deps.world.setVegetationQuality(deps.graphicsQuality);
    deps.sky.setQuality(deps.graphicsQuality);
    deps.shadowMap.enabled = deps.graphicsQuality !== 'low';
    deps.sun.shadow.mapSize.set(deps.graphicsQuality === 'high' ? 2048 : deps.graphicsQuality === 'medium' ? 1024 : 512, deps.graphicsQuality === 'high' ? 2048 : deps.graphicsQuality === 'medium' ? 1024 : 512);
    deps.moon.shadow.mapSize.copy(deps.sun.shadow.mapSize);
    for (const light of [deps.sun, deps.moon]) {
      light.shadow.map?.dispose();
      light.shadow.map = null;
    }
    deps.onResize();
    persistGraphics();
  });
}
