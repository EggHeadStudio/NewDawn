import { MathUtils, type Object3D } from 'three';
import { atlasPointAt } from '../../atlas/detail';
import { AtlasGesture } from '../../atlas/gesture';
import {
  MAX_ATLAS_ZOOM, geographicDistanceMeters, hierarchicalTileId, normalizeLongitude,
  type AtlasState, type GeographicPosition, type MapMarker,
} from '../../../geography';
import { planetPositionToGeographic } from '../../../planet';
import type { ServiceStation } from '../../../service-station';
import type { World } from '../../../world';
import { AtlasRenderer } from '../../atlas/renderer';

export function renderAtlasPanel() {
  return `  <div id="atlasPanel" class="atlas-panel hidden" role="dialog" aria-modal="true" aria-labelledby="atlasTitle">
    <header><div><span>EXPEDITION RECORD</span><h2 id="atlasTitle">WORLD ATLAS</h2></div><button id="closeAtlas" class="close" aria-label="Close world atlas">×</button></header>
    <div class="atlas-layout">
      <aside class="atlas-controls">
        <label>Scale <select id="atlasLevel"><option value="world">World</option><option value="continent">Continent</option><option value="region">Region</option><option value="local">Local</option></select></label>
        <div class="atlas-buttons"><button id="atlasZoomOut" aria-label="Zoom out">−</button><span id="atlasZoom">4×</span><button id="atlasZoomIn" aria-label="Zoom in">+</button></div>
        <p id="atlasDestination"><span>Select a destination on the map.</span> <output></output></p>
        <button id="atlasTeleport" class="secondary" disabled>TRAVEL TO SELECTION</button>
        <button id="atlasReturn" class="secondary" disabled>RETURN TO PREVIOUS PLACE</button>
        <div id="atlasTeleportConfirm" class="hidden" role="group" aria-label="Confirm map travel">
          <p>Travel to this location?</p>
          <button id="confirmTeleport" class="secondary">CONFIRM TRAVEL</button>
          <button id="cancelTeleport" class="secondary">CANCEL</button>
        </div>
        <p class="atlas-layers">Old World layer: historical places and borders are not yet mapped or explorable. New World settlements and borders appear only when simulated.</p>
        <label>Marker name <input id="atlasMarkerName" maxlength="32" value="Camp"></label>
        <button id="atlasAddMarker" class="secondary">ADD MARKER</button>
        <button id="atlasMeasure" class="secondary">MEASURE ROUTE</button>
        <div id="atlasCoordinates" class="atlas-coordinates"></div>
        <div id="atlasMarkerList" class="atlas-marker-list" data-no-translate></div>
      </aside>
      <canvas id="atlasCanvas" width="920" height="620" aria-label="Interactive world atlas"></canvas>
    </div>
  </div>
`;
}

export interface AtlasPanelDependencies {
  readonly state: AtlasState;
  readonly seed: number;
  readonly world: Pick<World, 'heightAt'>;
  readonly day: number;
  readonly player: Pick<Object3D, 'position'>;
  readonly playerGeographic: GeographicPosition;
  readonly serviceStation: Pick<ServiceStation, 'x' | 'z' | 'discovered'> | null;
  readonly gameStarted: boolean;
  readonly driving: boolean;
  readonly climbing: boolean;
  readonly buildMode: boolean;
  readonly toolMode: string;
  gameplayBlocked(): boolean;
  closeResourceDetails(): void;
  setToolHub(open: boolean): void;
  releasePointerLock(): void;
  saveGame(notify: boolean): Promise<boolean>;
  toast(message: string): void;
  travelFromAtlas(): void;
}

export function installAtlasPanel(deps: AtlasPanelDependencies) {
  const atlasState = deps.state;
  const atlasCanvas = document.querySelector<HTMLCanvasElement>('#atlasCanvas')!;
  const atlasGesture = new AtlasGesture();
  let atlasMeasureStart: MapMarker | null = null;
  let atlasDestination: { latitude: number; longitude: number } | null = null;
  let atlasTravelPending = false;
  let atlasTravelChoice: 'selection' | 'return' | null = null;
  const atlasRenderer = new AtlasRenderer({
    state: atlasState,
    get seed() { return deps.seed; },
    get world() { return deps.world; },
    get day() { return deps.day; },
    get destination() { return atlasDestination; },
    atlasZoom,
    atlasPosition,
    visibleAtlasMarkers,
    toast: deps.toast,
  });

  function showMap() {
    if (!deps.gameStarted || deps.gameplayBlocked()) return;
    deps.closeResourceDetails();
    deps.setToolHub(false);
    deps.releasePointerLock();
    atlasRenderer.clear();
    atlasGesture.reset();
    atlasDestination = null;
    updateAtlasDestination();
    (document.querySelector('#atlasLevel') as HTMLSelectElement).value = atlasState.level;
    refreshAtlasMarkers();
    const tile = hierarchicalTileId(deps.playerGeographic.latitude, deps.playerGeographic.longitude, 4);
    if (!atlasState.explored.includes(tile)) atlasState.explored.push(tile);
    document.querySelector('#atlasPanel')!.classList.remove('hidden');
    drawAtlas();
    void deps.saveGame(false);
  }

  function atlasPosition() {
    return { ...deps.playerGeographic, altitude: deps.world.heightAt(deps.player.position.x, deps.player.position.z) };
  }

  function atlasZoom() {
    return atlasState.detailZoom ?? atlasState.zoom;
  }

  function setAtlasZoom(value: number) {
    const zoom = MathUtils.clamp(value, 1, MAX_ATLAS_ZOOM);
    atlasState.detailZoom = zoom;
    atlasState.zoom = Math.min(12, zoom);
  }

  function zoomAtlasAt(scale: number, fromX: number, fromY: number, toX: number, toY: number) {
    if (!Number.isFinite(scale) || scale <= 0) return;
    const rect = atlasCanvas.getBoundingClientRect();
    const anchor = atlasPointAt(atlasState.centerLatitude, atlasState.centerLongitude, atlasZoom(),
      (fromX - rect.left) / rect.width, (fromY - rect.top) / rect.height);
    setAtlasZoom(atlasZoom() * scale);
    if (!anchor) return;
    atlasState.centerLongitude = normalizeLongitude(anchor.longitude - ((toX - rect.left) / rect.width - 0.5) * 360 / atlasZoom());
    atlasState.centerLatitude = MathUtils.clamp(anchor.latitude - (0.5 - (toY - rect.top) / rect.height) * 180 / atlasZoom(), -90, 90);
  }

  function updateAtlasDestination() {
    const container = document.querySelector<HTMLElement>('#atlasDestination')!;
    const output = container.querySelector('output')!;
    if (atlasDestination) {
      container.dataset.latitude = String(atlasDestination.latitude);
      container.dataset.longitude = String(atlasDestination.longitude);
      output.textContent = `${atlasDestination.latitude.toFixed(5)}°, ${atlasDestination.longitude.toFixed(5)}°`;
    } else {
      delete container.dataset.latitude;
      delete container.dataset.longitude;
      output.textContent = '';
    }
    (document.querySelector('#atlasTeleport') as HTMLButtonElement).disabled = !atlasDestination || atlasTravelPending;
    (document.querySelector('#atlasReturn') as HTMLButtonElement).disabled = !atlasState.returnPosition || atlasTravelPending;
  }

  function confirmAtlasTravel(choice: 'selection' | 'return') {
    if (atlasTravelPending || (choice === 'selection' ? !atlasDestination : !atlasState.returnPosition)) return;
    if (deps.driving || deps.climbing || deps.buildMode || deps.toolMode !== 'normal') {
      deps.toast('Exit the vehicle, ladder or tool before map travel');
      return;
    }
    atlasTravelChoice = choice;
    document.querySelector('#atlasTeleportConfirm')!.classList.remove('hidden');
    document.querySelector<HTMLElement>('#confirmTeleport')!.focus();
  }

  function drawAtlas() {
    atlasRenderer.draw();
  }

  function refreshAtlasMarkers() {
    const list = document.querySelector('#atlasMarkerList')!;
    list.replaceChildren();
    for (const marker of visibleAtlasMarkers()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${marker.name} · ${marker.latitude.toFixed(2)}, ${marker.longitude.toFixed(2)}`;
      button.addEventListener('click', () => {
        atlasState.centerLatitude = marker.latitude;
        atlasState.centerLongitude = marker.longitude;
        drawAtlas();
      });
      list.append(button);
    }
  }

  function visibleAtlasMarkers(): MapMarker[] {
    if (!deps.serviceStation?.discovered) return atlasState.markers;
    const position = planetPositionToGeographic(deps.serviceStation.x, deps.serviceStation.z);
    const name = document.documentElement.lang === 'fi' ? 'Vanha huoltopiste' : 'Old service station';
    return [...atlasState.markers, { id: 'service-station', name, ...position, kind: 'landmark' }];
  }

  function closeAtlas() {
    if (atlasTravelPending) return;
    atlasGesture.reset();
    atlasTravelChoice = null;
    document.querySelector('#atlasTeleportConfirm')!.classList.add('hidden');
    document.querySelector('#atlasPanel')!.classList.add('hidden');
    void deps.saveGame(false);
  }

  function addAtlasMarker() {
    const position = atlasPosition();
    const nameInput = document.querySelector<HTMLInputElement>('#atlasMarkerName')!;
    const name = nameInput.value.trim() || 'Camp';
    if (atlasState.markers.length >= 100) { deps.toast('Marker limit reached'); return; }
    const marker: MapMarker = {
      id: `marker-${Date.now()}-${atlasState.markers.length}`,
      name: name.slice(0, 32),
      latitude: position.latitude,
      longitude: position.longitude,
      altitude: position.altitude,
      kind: 'landmark',
    };
    atlasState.markers.push(marker);
    refreshAtlasMarkers();
    drawAtlas();
    void deps.saveGame(false);
    deps.toast('Map marker added');
  }

  document.querySelector('#closeAtlas')!.addEventListener('click', closeAtlas);
  document.querySelector('#atlasAddMarker')!.addEventListener('click', addAtlasMarker);
  document.querySelector('#atlasZoomIn')!.addEventListener('click', () => {
    setAtlasZoom(atlasZoom() * 2);
    drawAtlas();
  });
  document.querySelector('#atlasZoomOut')!.addEventListener('click', () => {
    setAtlasZoom(atlasZoom() / 2);
    drawAtlas();
  });
  document.querySelector('#atlasLevel')!.addEventListener('change', event => {
    atlasState.level = (event.target as HTMLSelectElement).value as AtlasState['level'];
    setAtlasZoom(atlasState.level === 'world' ? 1 : atlasState.level === 'continent' ? 16 : atlasState.level === 'region' ? 1024 : MAX_ATLAS_ZOOM);
    (document.querySelector('#atlasLevel') as HTMLSelectElement).value = atlasState.level;
    drawAtlas();
  });
  document.querySelector('#atlasMeasure')!.addEventListener('click', () => {
    if (!atlasMeasureStart) {
      const position = atlasPosition();
      atlasMeasureStart = { id: 'measure-start', name: 'Start', ...position, kind: 'landmark' };
      deps.toast('Route start set at your position');
    } else {
      const position = atlasPosition();
      const distance = geographicDistanceMeters(atlasMeasureStart, position);
      const estimate = distance / 1000 / 35;
      deps.toast(`Approx. route: ${(distance / 1000).toFixed(1)} km · ${estimate.toFixed(1)} h on foot`);
      atlasMeasureStart = null;
    }
  });
  document.querySelector('#atlasTeleport')!.addEventListener('click', () => confirmAtlasTravel('selection'));
  document.querySelector('#atlasReturn')!.addEventListener('click', () => confirmAtlasTravel('return'));
  document.querySelector('#cancelTeleport')!.addEventListener('click', () => {
    atlasTravelChoice = null;
    document.querySelector('#atlasTeleportConfirm')!.classList.add('hidden');
  });
  document.querySelector('#confirmTeleport')!.addEventListener('click', () => { deps.travelFromAtlas(); });
  atlasCanvas.addEventListener('pointerdown', event => {
    if (atlasTravelPending || event.button !== 0) return;
    atlasGesture.start(event.pointerId, event.clientX, event.clientY);
    atlasCanvas.setPointerCapture(event.pointerId);
  });
  atlasCanvas.addEventListener('pointermove', event => {
    if (atlasTravelPending) return;
    const update = atlasGesture.move(event.pointerId, event.clientX, event.clientY);
    if (!update) return;
    const rect = atlasCanvas.getBoundingClientRect();
    if (update.kind === 'pan') {
      atlasState.centerLongitude = normalizeLongitude(atlasState.centerLongitude - update.dx / rect.width * 360 / atlasZoom());
      atlasState.centerLatitude = MathUtils.clamp(atlasState.centerLatitude + update.dy / rect.height * 180 / atlasZoom(), -90, 90);
    } else if (update.kind === 'pinch') {
      zoomAtlasAt(update.scale, update.from.x, update.from.y, update.to.x, update.to.y);
    }
    drawAtlas();
  });
  function endAtlasPointer(event: PointerEvent) {
    const update = atlasGesture.end(event.pointerId, event.type !== 'pointerup');
    if (update?.kind !== 'select' || atlasTravelPending) return;
    const rect = atlasCanvas.getBoundingClientRect();
    atlasDestination = atlasPointAt(atlasState.centerLatitude, atlasState.centerLongitude, atlasZoom(),
      (update.point.x - rect.left) / rect.width, (update.point.y - rect.top) / rect.height);
    updateAtlasDestination();
    drawAtlas();
  }
  atlasCanvas.addEventListener('pointerup', endAtlasPointer);
  atlasCanvas.addEventListener('pointercancel', endAtlasPointer);
  atlasCanvas.addEventListener('wheel', event => {
    event.preventDefault();
    if (atlasTravelPending) return;
    zoomAtlasAt(event.deltaY < 0 ? 2 : 0.5, event.clientX, event.clientY, event.clientX, event.clientY);
    drawAtlas();
  }, { passive: false });

  return {
    showMap, closeAtlas, atlasPosition, updateAtlasDestination,
    get destination() { return atlasDestination; },
    get pending() { return atlasTravelPending; },
    set pending(value: boolean) { atlasTravelPending = value; },
    get choice() { return atlasTravelChoice; },
    set choice(value: 'selection' | 'return' | null) { atlasTravelChoice = value; },
  };
}
