import { renderMainMenu } from './panels/main-menu';
import { renderHud } from './panels/hud';
import { renderBuildPanel } from './panels/build';
import { renderPlacementToolbar } from './panels/placement-toolbar';
import { renderRemovalToolbar } from './panels/removal-toolbar';
import { renderTerrainToolbar } from './panels/terrain-toolbar';
import { renderPaintToolbar } from './panels/paint-toolbar';
import { renderRoadToolbar } from './panels/road-toolbar';
import { renderToolHub } from './panels/tool-hub';
import { renderAtlasPanel } from './panels/atlas';
import { renderTaruPanel } from './panels/taru';
import { renderWorkerPanel } from './panels/worker';
import { renderResidencePanel } from './panels/residence';
import { renderPackPanel } from './panels/pack';
import { renderStoragePanel } from './panels/storage';
import { renderStationPanel } from './panels/station';
import { renderSmelterPanel } from './panels/smelter';
import { renderPausePanel } from './panels/pause';
import { renderControlsGuide } from './panels/controls-guide';
import { renderUpdatePanel } from './panels/update';
import { renderPerformancePanel } from './panels/performance';
import { renderToast } from './panels/toast';
import { renderRoofConfirm } from './panels/roof-confirm';

export function renderGameLayout(classicFixture = false) {
  return `
  <canvas id="game"></canvas>
` + renderMainMenu(classicFixture) + renderHud() + renderBuildPanel()
    + renderPlacementToolbar() + renderRemovalToolbar() + renderTerrainToolbar()
    + renderPaintToolbar() + renderRoadToolbar() + renderToolHub()
    + renderAtlasPanel() + renderTaruPanel() + renderWorkerPanel()
    + renderResidencePanel() + renderPackPanel() + renderStoragePanel()
    + renderStationPanel() + renderSmelterPanel() + renderPausePanel()
    + renderControlsGuide() + renderUpdatePanel() + renderPerformancePanel()
    + renderRoofConfirm() + renderToast();
}
