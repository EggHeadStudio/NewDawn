import * as THREE from 'three';
import { onboardingObjective, type OnboardingState } from './onboarding';
import './style.css';
import { World, biomeAt, safeSpawn, seededNoise } from './world';
import { TreeClearance } from './tree-occlusion';
import { TREE_WORK_REACH } from './tree-harvest';
import { atlasBiomeAtCell, atlasBiomeColors } from './atlas';
import { ATLAS_TILE_SIZE, AtlasDetailCache, atlasPointAt, sampleAtlasTile, visibleAtlasTiles, type AtlasTile } from './atlas-detail';
import { AtlasGesture } from './atlas-gesture';
import { findAtlasLanding, type LandingProbe } from './atlas-landing';
import { cameraPitchView, cameraRelativeMovement, clampCameraDistance, clampCameraPitch, dampAngle, defaultCameraSettings } from './camera';
import { buildingCosts, buildingRadius, canAfford, canEquipTool, placementProblem, craftTool, isNight, spend, type BuildingKind, type HandTool, type Inventory, type Tool } from './gameplay';
import { isSaveData, toolsFromSave, type SaveData } from './save';
import { chooseNpcActivity, type NpcJob, type NpcState } from './npc';
import { EXTRA_WORKERS, MAX_WANDERERS, advanceAutonomousNeeds, advanceReplacementDelay, chooseAutonomousActivity, damageAutonomousNpc, hitAutonomousNpc, isWandererId, newAdditionalWorker, newAutonomousNpc, newSecondSurvivor, newWanderer, pendingFounders, recruitAutonomousNpc, workerDisplayName, workerIdentity, type AdditionalWorkerId, type AdditionalWorkerState, type AutonomousNpcState, type AutonomousOrder, type SecondSurvivorState, type WorkerState } from './autonomous-npc';
import { advanceAir, constrainSwimHeight, diveSaveFingerprint, MAX_AIR_SECONDS, recoverDiveVitals, type DivingState } from './diving';
import { areConnected, updatePower, type PowerNode } from './power';
import { Effects, Precipitation } from './effects';
import { nightThreatFor, seasonForDay, weatherForDay } from './calendar';
import { appearanceFromSeed, appearanceLabels, appearanceOptions, defaultAppearance, type CharacterAppearance } from './appearance';
import { CharacterPreview } from './character-preview';
import { createWildlife, updateWildlife, type AnimalState } from './wildlife';
import { animateAnimal, createAnimal, disposeAnimal, updateBirdFlightHeight } from './animal-assets';
import { installLanguageSelection } from './language';
import { attachAuthoredAnimal, updateAuthoredAnimal } from './authored-animal';
import { disposeCharacter } from './characters';
import { attachAuthoredCharacter, setAuthoredBackpackVisible, updateAuthoredCharacter, visibleCharacterTool } from './authored-character';
import { chooseAmbientEnemyKind, enemyIntent, enemyProfiles, stepEnemyProjectile, type EnemyKind } from './enemies';
import { ALIEN_ATTACK_DURATION, ALIEN_ATTACK_IMPACT_DELAY, advanceAlienAmbush, animateSmallAlien, selectAlienCover, selectAlienTarget, type AlienAmbush, type AlienTarget } from './alien';
import { attachAuthoredAlien, updateAuthoredAlien } from './authored-alien';
import { ShelterIndex } from './shelter';
import { claimResidence, DEFAULT_TRUST, giftResidence, inspectIndexedResidenceOwnership, vacateDeadOwner, type HomeRecipient } from './residence-ownership';
import { indexResidentialShelter, inspectIndexedResidentialShelter } from './residential-shelter';
import { ResidentialMarkers } from './residential-markers';
import { advanceEnemyAwareness, canDetectPlayer, enemySightBlocked, hearingRange, newEnemyAwareness, type EnemyAwareness } from './enemy-awareness';
import { enterImmersiveMode, setupPwa, UPDATE_RESUME_KEY } from './pwa';
import {
  geographicToPlanetPosition, movePlanetPosition, nearestPlanetPosition, planetBearingDegrees, planetCoordinates,
  planetDistanceMeters, planetOffset, planetPositionToGeographic,
} from './planet';
import { connectionLayout, pavingBoundary, pavingBounds, roadCosts, roadSlots, type RoadKind, type RoadSegment } from './roads';
import { paintColors, surfaceColor, type PaintPreset, type SurfacePaint } from './paint';
import { paintBuilding } from './building-paint';
import { availableStoneHand, MAX_DROPPED_STONES, type HandledStones } from './handled-stones';
import { MAX_ATLAS_ZOOM, climateZone, geographicDistanceMeters, hierarchicalTileId, regionIdForCoordinates,
  geographicBearing, moveGeographic, normalizeLongitude, seasonsForLatitude, transportBearing, type AtlasState, type GeographicPosition, type MapMarker } from './geography';
import { rayIsObstructed, resolvePlanetActorMove, structuralPieceBlocks } from './physics';
import { PlanetaryProjectile } from './planetary-projectile';
import { PlanetaryRuntimeFrame } from './runtime-frame';
import { addPiece, boundaryGroundIsSupported, edgeHeight, excavatedPlacementClear, FLOOR_HEIGHT, MAX_BUILD_LEVEL, MIN_BUILD_LEVEL, floorBlocksBody, floorBlocksMove, floorCeiling, floorSurface, hatchBlocksBody, isBoundaryPiece, isEdgePiece, isFloorPiece, isLadder, isRoomWall, pieceBlocks, pieceCosts, pieceIronCost, pieceLocal, replacePiece, replacementProblem, replacementTarget, snapPiece, suggestFloorEdge, workerFloorBlocksMove, type PieceKind, type PieceRotation, type RoofStyle, type StructuralPiece, type StructureOwner } from './construction';
import { LADDER_LANE, LADDER_SPEED, LADDER_TOP_EXIT, ladderPassageProblem, ladderPoint, ladderPointBlocked, type LadderPoint } from './ladder';
import { coverRoofWithClay, reconcileRoof, reshapeRoof, type RoofAxis, type RoofRequest } from './roof';
import { ConstructionRenderer, createPieceGhost } from './construction-render';
import { ConstructionStages, type StageTarget } from './construction-animation';
import { applyRemovalRefund, planBuildingRemoval, planPieceRemoval, planRoadRemoval } from './construction-removal';
import { emptyMinerals, miningToolRequirement, requiresPickaxe, type DepositKind } from './economy';
import { advanceSmelting, startSmelting, type SmeltableOre, type SmeltingJob } from './smelting';
import { PACK_CAPACITY, POCKET_CAPACITY, STORAGE_CAPACITY, canRemoveBackpack, carryingCapacity, depositAll, emptyStock, packStock, stockKeys, stockRoom, stockTotal, takeAll, transferStock, type ResourceStock, type StockKey } from './storage';
import { advanceNeeds, advanceRest, consume, createShorelineCache, distillWater, initialNeeds } from './survival';
import { createServiceStation, findServiceSite, repairStation, STATION_RADIUS, takeStationPart, takeStationSupply, type ServiceStation } from './service-station';
import { createServiceStationModel, disposeServiceStationModel, installStationGrowth, serviceStationWall } from './service-station-render';
import { atmosphericFogRange, environmentLighting, moonlitSceneLighting, shadowSource } from './environment-lighting';
import { celestialState, Sky } from './sky';
import { WaterEffects } from './water-effects';
import { Footprints, footprintSurface } from './footprints';
import { FrameSamples, SustainedBenchmark } from './performance-monitor';
import { renderPixelRatio } from './render-quality';
import {
  canExitRover, commitRoverDrive, getRoverVisual, proposeRoverDrive, roverHitsExistingObjects, roverPathBlocked, roverWheelSamplePoints,
  type RoverFour, type RoverWheel,
} from './rover';
import {
  combineCollisionQueries, createStructureCollisionQuery, createWildlifeCollision,
  type CollisionQuery,
} from './wildlife-collision';
import { craftTorch, nearbyFireLights, togglePostFlame, toggleTorchEquipment, toggleTorchFlame, type TorchState } from './fire';
import { attachHandTorch, createHandTorch, createTorchPost, FireSparks, fireLightIntensity, torchFirePosition, updateFireAnimation } from './fire-render';
import {
  createCharacter, createShelter, createStorage, updateStorageVisual, createLamp, createGenerator,
  createWindTurbine, createVehicle, createEnemy, createBattery, createCable, createSmelter, type Outfit,
} from './assets';

type Resources = Inventory;
type BuildingRecord = PowerNode & { y: number; rotation: number; smelting?: SmeltingJob; id?: string; lit?: boolean; contents?: ResourceStock; paintColor?: string };
type TorchPostRecord = BuildingRecord & { kind: 'torchpost'; id: string; lit: boolean };
function isTorchPost(record: BuildingRecord): record is TorchPostRecord {
  return record.kind === 'torchpost' && typeof record.id === 'string' && typeof record.lit === 'boolean';
}
type BuildKind = BuildingKind | PieceKind;
type SelectedWeapon = HandTool;

const icons = {
  fists: '<path d="M5 11V8a2 2 0 0 1 4 0V6a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v2a2 2 0 0 1 3 2v4c0 3-2 5-5 5h-3c-3 0-5-2-6-4l-2-3a2 2 0 0 1 1-2Z"/><path d="M9 8v4m4-5v5m4-3v3"/>',
  stick: '<path d="m6 20 8-15c1-2 4-2 5 0s-1 4-2 5L9 21Z"/><path d="m7 16 3 2m-4 0 3 2"/>',
  axe: '<path d="m5 21 9-15 2 1L7 22Z"/><path d="M13 8 11 4c3 0 5-1 6-3 0 3 1 5 4 7l-4 3Z"/>',
  saw: '<path d="M3 16 15 4l5 2-1 5L7 21l-4-1Z"/><path d="m8 18 2 1m1-4 2 1m1-4 2 1m1-4 2 1M3 16l4 4"/>',
  stones: '<path d="m4 10 3-5 7-2 6 4 1 7-4 6-8 1-5-4Z"/><path d="m7 5 3 5-6 2m6-2 7 1 3-4m-3 4v9"/>',
  pickaxe: '<path d="M5 21 15 7m-2-2c3-2 6-1 8 2-3-1-5-1-7 1-2-1-4-1-7 0 1-2 3-3 6-3Z"/>',
  torch: '<path d="m9 12 2 9h2l2-9m-6 0h6M12 3c1 3 4 3 4 6a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 2 2 3 1-2 0-3 0-5Z"/>',
  pack: '<rect x="5" y="6" width="14" height="16" rx="3"/><path d="M9 6V4a3 3 0 0 1 6 0v2M5 13h14M9 13v4h6v-4"/>',
  wood: '<path d="m5 8 10-4 4 2v10l-10 4-4-2Z"/><path d="M9 20V10l10-4M5 8l4 2m4 2v5"/>',
  stone: '<path d="m3 14 4-8 8-2 6 7-3 8-10 1Z"/><path d="m7 6 3 6-7 2m7-2 7 1 4-2"/>',
  food: '<path d="M4 13h16c0 5-3 8-8 8s-8-3-8-8Zm3 0c0-4 2-6 5-7 3 1 5 3 5 7M12 6V3"/>',
  water: '<path d="M12 3S6 10 6 15a6 6 0 0 0 12 0c0-5-6-12-6-12Zm-3 13c.3 1.4 1.3 2 2.5 2"/>',
  mineral: '<path d="m4 15 3-8 6-3 7 5 1 7-5 4H8Z"/><path d="m7 7 4 4-3 9m3-9 9-2m-9 2 5 9"/>',
  ingot: '<path d="m6 8 2-4h8l2 4 3 10H3L6 8Zm0 0h12M3 18h18"/>',
  glass: '<path d="M7 3h10l-1 7-4 3-4-3-1-7Zm5 10v7m-4 1h8"/>',
  flame: '<path d="M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 1-5 3-7 0 3 1 4 2 5 2-3 0-5 0-8Z"/>',
} as const;
type IconName = keyof typeof icons;
const icon = (name: IconName) => `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;

function isPieceKind(kind: BuildKind): kind is PieceKind {
  return Object.hasOwn(pieceCosts, kind);
}

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <canvas id="game"></canvas>
  <div id="menu" class="screen active">
    <div class="menu-vignette"></div>
    <div class="brand"><span>EggHeadStudio</span><h1><img class="brand-logo" src="${import.meta.env.BASE_URL}assets/branding/newdawn-logo.png" width="1024" height="341" alt="NEW DAWN" /></h1></div>
    <div class="menu-card">
      <h2>BEGIN A WORLD</h2>
      <label>World name <input id="worldName" value="Pinehaven"/></label>
      <label>World seed <input id="worldSeed" type="number" value="1847"/></label>
      <label>Character name <input id="playerName" maxlength="24" value="Survivor" autocomplete="off"/></label>
      <label>Introduction <select id="introductionChoice"><option value="guide">Guided introduction</option><option value="free">Free exploration</option></select></label>
      <label>Outfit
        <div id="outfits" class="outfits"><button data-outfit="ember" class="selected">Ember</button><button data-outfit="sage">Sage</button><button data-outfit="azure">Azure</button></div>
      </label>
      <button id="customizeCharacter" class="secondary">CUSTOMIZE CHARACTER</button>
      <button id="newGame" class="primary">NEW WORLD</button>
      <button id="continueGame" class="secondary">CONTINUE</button>
      <button id="exportSave" class="secondary">EXPORT SAVE</button>
      <button id="importSave" class="secondary">IMPORT SAVE</button>
      <button id="menuControls" class="secondary" type="button">CONTROLS GUIDE</button>
      <input id="importSaveFile" class="hidden" type="file" accept=".json,application/json" aria-label="Choose a save file" />
      <button id="installGame" class="secondary hidden">INSTALL GAME</button>
      <p id="iosInstallHint" class="hidden">On iPhone or iPad, use Share → Add to Home Screen for the best full-screen experience.</p>
    </div>
    <div id="characterPanel" class="character-panel hidden" role="dialog" aria-modal="true" aria-labelledby="characterTitle">
      <div class="character-card">
        <div class="character-preview-wrap">
          <h2 id="characterTitle">YOUR SURVIVOR</h2>
          <canvas id="characterPreview" aria-label="3D character preview. Drag to rotate."></canvas>
          <div class="preview-controls"><button id="previewLeft" type="button" aria-label="Rotate character left">←</button><span>DRAG TO ROTATE</span><button id="previewRight" type="button" aria-label="Rotate character right">→</button></div>
        </div>
        <div class="character-options"><h3>APPEARANCE</h3><div id="appearanceFields"></div><button id="finishCharacter" class="primary" type="button">DONE</button></div>
      </div>
    </div>
  </div>
  <div id="hud" class="hidden">
    <div class="topbar">
      <div class="vitals"><div id="healthVital" class="vital"><span>♥</span><div><i id="healthBar"></i></div></div><div id="airVital" class="vital air-vital hidden" role="status" aria-label="Breath"><span id="airLabel">Air</span><div><i id="airBar"></i></div><strong id="airSeconds"></strong></div><div class="vital stamina"><span>◆</span><div><i id="staminaBar"></i></div></div><div id="needsHud" class="needs-hud" aria-label="Hunger and thirst"></div></div>
      <div class="time-card"><strong id="timeText">06:00</strong><span id="seasonText">SPRING · DAY 1</span></div>
      <button id="pauseButton" class="icon-button" aria-label="Pause game">Ⅱ</button>
    </div>
    <canvas id="minimap" width="180" height="180" role="button" tabindex="0" aria-label="Open world atlas"></canvas>
    <div id="objective" class="objective"><span id="survivorLabel">FIRST STEPS</span><strong id="objectiveText">Gather wood and stone</strong></div>
    <div id="vehicleIndicator" class="vehicle-indicator hidden" aria-live="off">SPEED 0.0</div>
    <div id="shelterStatus" class="shelter-status hidden" aria-live="polite"></div>
    <div id="restStatus" class="rest-status hidden" role="status"></div>
    <div id="resources" class="resources">
      <button id="resourceToggle" class="resource-toggle" type="button" aria-expanded="false" aria-controls="resourceCounts" aria-label="Show all resource counts">
        <span aria-hidden="true">▣</span><span id="resourceSummary"></span><span class="resource-chevron" aria-hidden="true">⌃</span>
      </button>
      <div id="resourceCounts" class="resource-counts"></div>
      <span id="packHud" class="pack-hud"></span>
    </div>
    <div id="controlsHint">Click or right-click world for mouse look · WASD move · E interact · Space gather · B build</div>
    <div id="joystick"><div id="stick"></div></div>
    <div class="mobile-actions" aria-label="Action pad">
      <button id="exitVehicle" class="hidden pad-exit" type="button" aria-label="Exit vehicle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21H4V3h8v18ZM8 12h.01M14 12h7m-3-3 3 3-3 3"/></svg></button>
      <button id="jumpButton" class="pad-jump" aria-label="Jump"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-6 6 6-6 6 6"/></svg><span>Jump</span></button>
      <button id="actionA" class="pad-a" aria-label="Primary action"><strong>A</strong><span>Gather</span></button>
      <button id="actionB" class="pad-b" aria-label="Interact"><strong>B</strong><span>Interact</span></button>
      <button id="weaponButton" class="pad-weapon" aria-label="Attack with fists"><svg id="weaponIcon" viewBox="0 0 24 24" aria-hidden="true"></svg><span id="weaponLabel">Fists</span><b id="weaponAmmo" class="hidden"></b></button>
    </div>
    <div class="quickbar">
      <button id="toolHubButton" aria-label="Open tools, fists selected" aria-expanded="false" aria-controls="toolHub"><svg id="toolHubIcon" class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"></svg><small>Tools</small></button>
      <button data-tool="build" aria-label="Build structures">▦<small>Build</small></button>
      <button id="terrainTool" class="hidden" aria-label="Terrain editing">Terrain</button>
      <button id="paintTool" class="hidden" aria-label="Paint surfaces">Paint</button>
    </div>
  </div>
  <div id="buildPanel" class="panel hidden" role="dialog" aria-labelledby="buildTitle"><button id="closeBuild" class="close" aria-label="Close build menu">×</button><h2 id="buildTitle">CHOOSE A BUILDING</h2><p>Select a category, then a structure to start placing it.</p><button id="buildBack" class="secondary hidden" type="button">BACK</button><div id="buildCatalog"></div></div>
  <div id="placementToolbar" class="placement-toolbar hidden" aria-label="Building placement">
    <header><strong id="placementName"></strong><button id="cancelBuild" type="button" aria-label="Cancel building placement">×</button></header><span id="placementStatus" role="status"></span><small id="placementCoordinates"></small>
    <div id="floorControls" class="floor-controls hidden"><button id="floorDown" type="button" aria-label="Lower building level">−</button><span id="floorLevel">LEVEL 0</span><button id="floorUp" type="button" aria-label="Raise building level">+</button><button id="autoOrient" class="hidden" type="button">AUTO EDGE</button><label><input id="autoRoof" type="checkbox" checked> Auto roof</label></div>
    <details id="roofControls" class="hidden"><summary>ROOF STYLE</summary><div class="roof-controls"><label>Roof <select id="roofStyle" aria-label="Automatic roof style"><option value="flat">Flat</option><option value="gable" selected>Gable</option><option value="single">Single slope</option></select></label><label>Axis <select id="roofAxis" aria-label="Roof slope axis"><option value="auto">Auto</option><option value="x">East–west</option><option value="z">North–south</option></select></label><button id="applyRoof" type="button">APPLY TO AIMED ROOM</button><small>Reshape complete auto roof: 0 wood, no refund.</small><button id="tileRoof" type="button">TILE AIMED ROOF · 2 CLAY / 1 COAL</button></div></details>
    <div class="placement-buttons"><button id="rotateBuild" type="button">ROTATE <kbd>R</kbd></button><button id="changeBuild" type="button">CHANGE</button><button id="confirmBuild" type="button">PLACE</button></div>
    <small class="placement-hint">Point at ground · Click to place · Right-drag to orbit</small>
  </div>
  <div id="removeToolbar" class="remove-toolbar hidden" aria-label="Removal tool">
    <header><strong>REMOVE MODE</strong><button id="removeExit" type="button" aria-label="Exit removal mode">EXIT</button></header>
    <span id="removeTargetName">Aim at your construction</span>
    <small id="removeStatus" role="status" aria-live="polite">Click or tap to remove · Drag to orbit</small>
  </div>
  <div id="terrainToolbar" class="tool-toolbar hidden" aria-label="Terrain tools">
    <strong>TERRAIN</strong>
    <div class="tool-actions">
      <button data-terrain="lower" class="selected">DIG</button><button data-terrain="raise">RAISE</button>
      <button data-terrain="flatten">FLATTEN</button><button data-terrain="smooth">SMOOTH</button>
      <button data-terrain="slope">SLOPE</button>
    </div>
    <label>Brush <input id="terrainBrush" type="range" min="1" max="8" step="1" value="3"></label>
    <small id="terrainStatus">Drag or tap ground to edit</small>
    <button id="terrainUndo" class="secondary">UNDO</button><button id="terrainExit" class="secondary">EXIT TOOL</button>
  </div>
  <div id="paintToolbar" class="tool-toolbar hidden" aria-label="Building paint">
    <strong>PAINT</strong>
    <button id="paintPalette" class="secondary" type="button" aria-expanded="true">COLORS</button>
    <div class="paint-presets">
      ${Object.entries(paintColors).map(([key, preset]) => `<button data-paint="${key}" style="--paint:${preset.color}" title="${preset.label}" aria-label="${preset.label}"></button>`).join('')}
      <button id="paintErase" title="Restore original color" aria-label="Restore original color">ORIGINAL</button>
    </div>
    <small id="paintStatus">Select a color, then click or tap an object</small>
    <button id="paintUndo" class="secondary">UNDO</button><button id="paintExit" class="secondary">EXIT TOOL</button>
  </div>
  <div id="roadToolbar" class="tool-toolbar hidden" aria-label="Road construction">
    <strong>ROAD</strong>
    <div class="tool-actions"><button data-road="dirt" class="selected">DIRT</button><button data-road="gravel">GRAVEL · 2 STONE</button><button data-road="stone">STONE · 4 STONE</button><button data-road="paving">PAVING · 4 STONE</button></div>
    <small id="roadStatus">Aim at the ground and click or tap to grade and place</small>
    <button id="roadExit" class="secondary">EXIT TOOL</button>
  </div>
  <div id="toolHub" class="tool-hub hidden" role="dialog" aria-label="Tool hub">
    <header><strong>TOOL HUB</strong><button id="closeToolHub" aria-label="Close tool hub">×</button></header>
    <div class="tool-hub-grid">
      <button id="inventoryButton" aria-label="Open pack and crafting">${icon('pack')}<span>Pack</span></button>
      <button data-hub="fists" aria-pressed="false">${icon('fists')}<span>Fists</span></button>
      <button data-hub="stick" aria-pressed="false">${icon('stick')}<span>Stick</span></button>
      <button data-hub="axe" aria-pressed="false">${icon('axe')}<span>Axe</span></button>
      <button data-hub="saw" aria-pressed="false">${icon('saw')}<span>Saw</span></button>
      <button data-hub="pickaxe" aria-pressed="false">${icon('pickaxe')}<span>Pickaxe</span></button>
      <button data-hub="stones" aria-pressed="false">${icon('stones')}<span id="stoneHubCount">Stones 0</span></button>
      <button data-hub="terrain">◇<span>Terrain</span></button>
      <button data-hub="paint">◒<span>Paint</span></button>
      <button id="residenceButton" type="button" aria-label="Inspect home">⌂<span>Home</span></button>
      <button id="toolHubRemove" type="button" aria-label="Toggle removal mode" aria-pressed="false">✕<span>Remove</span></button>
      <button id="stonePick" type="button" aria-label="Pick up nearby stone">⬡<span>Pick stone</span></button>
      <button id="stoneSwap" type="button" aria-label="Switch stone hand">↔<span>Swap hand</span></button>
      <button id="stonePack" type="button" aria-label="Move stone between hand and pack">▣<span>Hand / Pack</span></button>
      <button id="stoneDrop" type="button" aria-label="Drop held stone">↓<span>Drop stone</span></button>
    </div>
    <p id="stoneHandlingStatus" role="status" aria-live="polite"></p>
  </div>
  <div id="atlasPanel" class="atlas-panel hidden" role="dialog" aria-modal="true" aria-labelledby="atlasTitle">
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
  <div id="npcPanel" class="panel hidden"><div class="panel-header"><h2>TARU PAMPULA · SURVIVOR</h2><button id="closeNpc" class="close" aria-label="Close survivor menu">×</button></div><p id="npcStatus">A friendly survivor.</p><p id="npcTrust"></p><p id="npcStationHint"></p><button id="npcRecruit" class="primary">RECRUIT</button><button data-job="wood" class="secondary">GATHER WOOD</button><button data-job="stone" class="secondary">GATHER STONE</button><button data-job="idle" class="secondary">REST</button></div>
  <div id="ainoPanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="ainoTitle"><div class="station-header"><h2 id="ainoTitle">AINO · SURVIVOR</h2><button id="closeAino" class="close" aria-label="Close Aino menu">×</button></div><p id="ainoStatus"></p><p id="workerDetails" class="hidden"></p><button id="ainoRecruit" class="primary">RECRUIT AINO</button><button id="ainoGiveWater" class="secondary">GIVE WATER</button><p id="workerTrust"></p><button data-aino-order="follow" class="secondary">FOLLOW ME</button><button data-aino-order="stay" class="secondary">STAY HERE</button><button data-aino-order="work" class="secondary">WORK INDEPENDENTLY</button><button id="ainoLoot" class="secondary hidden">TAKE AINO'S STONE</button><button id="ainoLootFood" class="secondary hidden">TAKE AINO'S FOOD</button><button id="ainoLootWater" class="secondary hidden">TAKE WATER</button><p id="workerPersonality" class="hidden"></p></div>
  <div id="residencePanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="residenceTitle">
    <div class="panel-header"><h2 id="residenceTitle">HOME</h2><button id="closeResidence" class="close" aria-label="Close home">×</button></div>
    <p id="residenceStatus"></p><p id="residenceSecurity"></p>
    <button id="claimResidence" class="primary hidden">CLAIM HOME</button>
    <p id="residenceOccupants"></p><div id="residenceGifts"></div>
  </div>
  <div id="craftPanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="packTitle">
    <div class="panel-header"><h2 id="packTitle">PACK &amp; CRAFTING</h2>
      <button id="closeCraft" class="close" aria-label="Close pack">×</button></div>
    <p id="packCapacity"></p><progress id="packFill" max="${PACK_CAPACITY}" value="0" aria-label="Pack capacity"></progress>
    <h3>SURVIVAL</h3>
    <p id="needsStatus"></p>
    <div class="pack-grid">
      <button id="eatFood" class="pack-action" aria-label="Eat food">${icon('food')}<strong>Eat</strong></button>
      <button id="drinkWater" class="pack-action" aria-label="Drink water">${icon('water')}<strong>Drink</strong></button>
      <button id="distillWater" class="pack-action" aria-label="Distil water at the shore using one wood">${icon('water')}<strong>Distil</strong><small>1 wood · shore</small></button>
    </div>
    <p>Your starter saw is in Tools. Select it to fell trees and saw trunks; gather the cut wood separately. Craft and select a pickaxe in Tools to mine hard deposits.</p>
    <h3>CRAFT</h3>
    <div class="pack-grid">
      <button data-craft="axe" class="pack-action" aria-label="Craft axe, 3 wood and 2 stone">${icon('axe')}<strong>Axe</strong><small>${icon('wood')} 3 ${icon('stone')} 2</small></button>
      <button data-craft="pickaxe" class="pack-action" aria-label="Craft pickaxe, 2 wood and 3 stone">${icon('pickaxe')}<strong>Pickaxe</strong><small>${icon('wood')} 2 ${icon('stone')} 3</small></button>
      <button id="craftTorch" class="pack-action" aria-label="Craft torch, 2 wood and 1 coal">${icon('torch')}<strong>Torch</strong><small>${icon('wood')} 2 ${icon('mineral')} 1</small></button>
    </div>
    <p id="toolStatus" aria-live="polite"></p>
    <h3>EQUIPMENT</h3>
    <div class="pack-grid">
      <button id="equipBackpack" class="pack-action" aria-label="Wear backpack" aria-pressed="true">${icon('pack')}<strong>Backpack</strong><small>Worn</small></button>
      <button id="equipTorch" class="pack-action" aria-pressed="false">${icon('torch')}<strong>Equip</strong><small>Torch</small></button>
      <button id="igniteTorch" class="pack-action" aria-pressed="false">${icon('flame')}<strong>Ignite</strong><small>Torch</small></button>
    </div>
    <p id="backpackStatus" aria-live="polite"></p>
    <p id="torchStatus" aria-live="polite"></p>
    <h3>RESOURCES</h3><div id="basicInventory" class="pack-grid pack-items"></div>
    <h3>MINERALS &amp; MATERIALS</h3><div id="mineralInventory" class="pack-grid pack-items"></div>
  </div>
  <div id="storagePanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="storageTitle">
    <div class="panel-header"><h2 id="storageTitle">STORAGE</h2>
      <button id="closeStorage" class="close" aria-label="Close storage">×</button></div>
    <p id="storageCapacity"></p><progress id="storageFill" max="${STORAGE_CAPACITY}" value="0" aria-label="Storage capacity"></progress>
    <p id="storagePackCapacity"></p>
    <button id="depositAll" class="secondary">DEPOSIT ALL THAT FITS</button>
    <button id="takeAll" class="secondary">TAKE ALL THAT FITS</button>
    <p>Deposit → storage · Take → Pack · one unit per press</p>
    <div id="storageItems"></div>
  </div>
  <div id="stationPanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="stationTitle">
    <div class="station-header"><h2 id="stationTitle">OLD SERVICE STATION</h2>
      <button id="closeStation" class="close" aria-label="Close service station">×</button></div>
    <p id="stationStatus"></p>
    <button id="stationPart" class="secondary">TAKE REPAIR PART</button>
    <button id="stationFood" class="secondary">TAKE FOOD</button>
    <button id="stationSuppliesWater" class="secondary">TAKE WATER SUPPLY</button>
    <button id="stationRepair" class="secondary">REPAIR WATER POINT · 4 WOOD + 2 STONE</button>
    <button id="stationWater" class="secondary">DRAW WATER</button>
    <details><summary>READ THE CREW'S NOTE</summary><p>The last crew closed the water valve before leaving. The forest returned before they did.</p></details>
  </div>
  <div id="smelterPanel" class="panel hidden"><div class="panel-header"><h2>SMELTER &amp; FURNACE</h2><button id="closeSmelter" class="close" aria-label="Close smelter">×</button></div><p id="smelterStatus"></p><button data-smelt="ironOre" class="secondary">IRON INGOT · 2 IRON ORE + 1 COAL</button><button data-smelt="copperOre" class="secondary">COPPER INGOT · 2 COPPER ORE + 1 COAL</button><button data-smelt="sand" class="secondary">GLASS · 2 SAND + 1 COAL</button><button id="forgePickaxe" class="secondary">IRON PICKAXE · 2 IRON + 2 WOOD</button><p>Close this panel to let production run. The iron pickaxe doubles mineral yield.</p></div>
  <div id="pausePanel" class="panel hidden"><div class="panel-header"><h2>PAUSED</h2><button id="closePause" class="close" type="button" aria-label="Close pause menu">×</button></div>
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
    <p>Game version: ${__APP_VERSION__}<br><a href="${import.meta.env.BASE_URL}assets/environment/sky/moon-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Moon texture: Solar System Scope (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/animals/red-squirrel-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Squirrel model: vinish.dev (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/animals/gray-wolf-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Wolf model: vinish.dev (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/animals/grizzly-bear-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Bear model: vinish.dev (CC BY 4.0)</a><br><a href="${import.meta.env.BASE_URL}assets/environment/trees/vinish-trees-LICENSE.txt" target="_blank" rel="noopener" style="color:inherit">Palm model: vinish.dev (CC BY 4.0)</a></p><button id="exitFullscreen" class="secondary">EXIT FULLSCREEN</button>
    <button id="resumeGame" class="primary">RESUME</button><button id="saveGame" class="secondary">SAVE WORLD</button><button id="returnMenu" class="secondary">MAIN MENU</button></div>
  <div id="controlsGuide" class="controls-guide hidden" role="dialog" aria-modal="true" aria-labelledby="controlsTitle">
    <div class="controls-guide-card">
      <header><h2 id="controlsTitle">CONTROLS GUIDE</h2><button id="closeControls" type="button" aria-label="Close controls guide">×</button></header>
      <h3>Movement and camera</h3>
      <p>WASD or arrows move; hold Shift to run. On touch, move the joystick farther to run; release it to stop.</p>
      <p>Click the world for mouse look. Right-click to show the cursor, then right-click the world to lock it again. In construction or legacy mode, right-drag to orbit. The browser may also release the cursor with Esc. Use the wheel to zoom. On touch, drag the world to look and pinch to zoom.</p>
      <p>On the ground, double-press V or Jump quickly to lie down without jumping; move with WASD, arrows or the joystick to crawl quietly. Press again to stand. One press jumps after a short delay. A double-press in the air lies down after landing.</p>
      <h3>Water</h3>
      <p>Wade into deep water to swim. Double-press V or Jump while swimming to dive. Move forward and aim the camera up or down to change depth. Press V or Jump underwater to surface.</p>
      <p>Air lasts 30 active seconds underwater. When it runs out, health falls; surfacing restores air, not health.</p>
      <p>To heal, stay still in a roofed room you built. Rest consumes 1 food and 1 water from Pack per meal; movement or damage interrupts it.</p>
      <h3>Actions and items</h3>
      <p>Space or A gathers; E or B interacts. Space attacks nearby threats. On touch, use the weapon button to attack.</p>
      <p>Inspect a survivor with E or B to see their health, fullness, hydration and carried supplies. Give water from your Pack for them to carry and drink. Hungry survivors can gather and eat nearby berry bushes. Thirsty survivors can drink water from Storage or station supplies; they use real water. At the shore they can distil water using Storage wood.</p>
      <p>Newly generated survivors have individual names, looks and needs priorities. Existing survivors keep their saved identities.</p>
      <p>Independent survivors following you can step onto low wood or stone floors through open doors. Closed doors block them; routes may still stall.</p>
      <p>Inside a complete home, use Tools → Home to inspect or claim it. You can give your home to a living, non-hostile survivor inside; their trust rises. Open doors and hatches leave a home exposed.</p>
      <p>Storage holds up to 2400 resource units. Its visible supplies reflect its contents; survivors can bring gathered materials when there is room.</p>
      <p>Tools selects equipment and opens Pack, terrain, paint and Remove. Keys 1–4 select fists, saw, axe and pickaxe; C throws a stone.</p>
      <p>F picks up a stone, G swaps hands, H moves it between hand and Pack, J drops it. Touch: use the matching buttons in Tools.</p>
      <h3>Building and travel</h3>
      <p>B or Build opens construction categories, including roads and paving. Choose a category and item; Back returns to the previous level. Aim and click or use Space / A to place; R rotates, [ and ] change level. Use the on-screen controls on touch.</p>
      <p>Place a wood hatch at the upper level above stairs. E or B opens and closes it from nearby.</p>
      <p>Rotate the ladder and hatch with R or Rotate so the hatch opens away from the ladder exit. Place a floor on the exit side. Open the hatch, stand at the ladder and press V or Jump. W/S or the joystick climbs; hold up to step onto the landing, then release before walking. Reload returns to the landing where you started.</p>
      <p>Tools → Remove starts persistent removal. Point at your construction and click or tap; Exit, Escape or touch B leaves removal.</p>
      <p>M or the minimap opens the atlas. E / B enters the rover. Drive with WASD / arrows or joystick; on touch hold A to accelerate and B to brake or reverse. E or the exit button leaves when stopped.</p>
      <p>In the atlas, drag to move and use the wheel, zoom buttons or a two-finger pinch to zoom. Select a point and confirm travel; Return goes back to the previous place. Unsafe or unavailable destinations are refused.</p>
    </div>
  </div>
  <div id="updatePanel" class="update-panel hidden" role="dialog" aria-labelledby="updateTitle"><strong id="updateTitle">New Dawn Update Available</strong><p>Save your world and restart to play the new version.</p><div><button id="applyUpdate" class="primary">UPDATE NOW</button><button id="laterUpdate" class="secondary">LATER</button></div></div>
  <div id="performanceMonitor" class="performance-monitor hidden" role="region" aria-label="Performance monitor">
    <strong>PERFORMANCE MONITOR</strong><pre id="performanceData"></pre>
    <div><button id="startBenchmark" type="button">START 30s TEST</button><button id="copyPerformance" type="button">COPY REPORT</button><button id="hidePerformance" type="button">HIDE</button></div>
  </div>
  <div id="toast" class="toast" role="status" aria-live="polite" aria-atomic="true"></div>
`;

installLanguageSelection(app, message => toast(message));
const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const gl = renderer.getContext();
const foliageAlphaCoverage = gl.getContextAttributes()?.antialias === true && Number(gl.getParameter(gl.SAMPLES)) > 1;

const scene = new THREE.Scene();
const sky = new Sky(scene, renderer);
void sky.loadMoonSurface().catch(error => console.error('Failed to load local Moon surface; retaining the plain disc.', error));
const effects = new Effects(scene);
const waterEffects = new WaterEffects(scene);
const footprints = new Footprints(scene);
const precipitation = new Precipitation(scene);
scene.background = new THREE.Color('#92c7cf');
scene.fog = new THREE.Fog('#92c7cf', 42, 92);
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 160);
camera.position.set(12, 14, 18);

const ambient = new THREE.HemisphereLight('#dff4ff', '#55704a', 2);
scene.add(ambient);
const sun = new THREE.DirectionalLight('#fff1c2', 3);
sun.position.set(-25, 35, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -35;
sun.shadow.camera.right = 35;
sun.shadow.camera.top = 35;
sun.shadow.camera.bottom = -35;
scene.add(sun, sun.target);
const moon = new THREE.DirectionalLight('#8ca8dc', 0);
moon.position.set(18, 30, -20);
moon.shadow.camera.left = -35;
moon.shadow.camera.right = 35;
moon.shadow.camera.top = 35;
moon.shadow.camera.bottom = -35;
scene.add(moon, moon.target);
const postLights = Array.from({ length: 4 }, () => {
  const light = new THREE.PointLight('#ffad57', 0, 9, 2);
  scene.add(light);
  return light;
});
const fireSparks = new FireSparks(scene);
const nightSky = new THREE.Color();
const dayAmbient = new THREE.Color('#dff4ff');
const nightAmbient = new THREE.Color('#91a9d8');
const dayGround = new THREE.Color('#55704a');
const nightGround = new THREE.Color('#46556c');
const twilightSky = new THREE.Color('#bd7865');
const noonSun = new THREE.Color('#fff1c2');
const twilightSun = new THREE.Color('#ffc184');

let seed = 1847;
let renderDistance = matchMedia('(pointer: coarse)').matches ? 1 : 2;
let world = new World(seed, renderDistance, foliageAlphaCoverage);
let graphicsQuality: 'low' | 'medium' | 'high' = 'medium';
let fogStart = 42;
let fogEnd = 92;
scene.add(world.group);
function updateTerrainFog() {
  if (!(scene.fog instanceof THREE.Fog)) return;
  const fog = atmosphericFogRange(fogStart, fogEnd, renderDistance, graphicsQuality, 'Clear', 1, 0);
  scene.fog.near = fog.near;
  scene.fog.far = fog.far;
  camera.far = renderDistance * 24 + 140;
  camera.updateProjectionMatrix();
}
updateTerrainFog();

let outfit: Outfit = 'ember';
let appearance: CharacterAppearance = defaultAppearance(outfit);
let characterName = 'Survivor';
let npcAppearanceSeed = ((seed >>> 0) + 53917) >>> 0;
let characterLoadErrorShown = false;
let backpackLoadErrorShown = false;
let backpackEquipped = true;
function useAuthoredCharacter(character: THREE.Group, look: CharacterAppearance, backpack = false, highBun = false) {
  attachAuthoredCharacter(character, look, error => {
    console.error('Could not load authored character; using procedural fallback', error);
    if (!characterLoadErrorShown) {
      characterLoadErrorShown = true;
      toast('Character assets could not be loaded; using fallback');
    }
  }, { backpack, highBun, onBackpackError: error => {
    console.error('Could not load backpack art', error);
    if (!backpackLoadErrorShown) {
      backpackLoadErrorShown = true;
      toast('Backpack art could not be loaded');
    }
  } });
}
function createPlayer(look: CharacterAppearance) {
  const character = createCharacter(look);
  const fallback = new THREE.Group();
  fallback.name = 'player-fallback-visual';
  fallback.add(...character.children);
  character.add(fallback);
  return character;
}
let player = createPlayer(appearance);
useAuthoredCharacter(player, appearance, true);
let handTorch = createHandTorch();
attachHandTorch(player, handTorch.group);
player.position.set(0, world.heightAt(0, 0), 5);
scene.add(player);

function taruAppearance(seedValue: number): CharacterAppearance {
  return { ...appearanceFromSeed(seedValue), body: 'feminine', hair: 'short', hairColor: 'brown',
    facialHair: 'none', hat: 'none', height: 'medium' };
}
let npc = createCharacter(taruAppearance(npcAppearanceSeed), { highBun: true });
useAuthoredCharacter(npc, taruAppearance(npcAppearanceSeed), false, true);
npc.position.set(-4, world.heightAt(-4, 2), 2);
scene.add(npc);
let autonomousNpcState: AutonomousNpcState | null = null;
let autonomousNpc: THREE.Group | null = null;
let secondSurvivorState: SecondSurvivorState | null = null;
let secondSurvivor: THREE.Group | null = null;
let selectedWorker: WorkerState['id'] = 'aino';
type WorkerRuntime = { workTimer: number; blockedTime: number; attackCooldown: number; grudgeSaveTimer: number;
  corpseSupportTimer: number;
  senseTimer: number; threat: { actor: THREE.Group; lastSeen: THREE.Vector3 } | null;
  scoutTarget: THREE.Vector3 | null; scoutSequence: number };
function newWorkerRuntime(): WorkerRuntime {
  return { workTimer: 0, blockedTime: 0, attackCooldown: 0, grudgeSaveTimer: 0, corpseSupportTimer: 0, senseTimer: 0, threat: null,
    scoutTarget: null, scoutSequence: 0 };
}
let ainoRuntime = newWorkerRuntime();
let secondRuntime = newWorkerRuntime();
const population: Array<{ actor: THREE.Group; state: WorkerState; runtime: WorkerRuntime }> = [];
let pendingAdditionalWorkers: AdditionalWorkerId[] = [];
let seededFounders = false;
let additionalSpawnRetry = 0;
let replacementRetry = 0;
let replacementSaveTimer = 0;

const vehicle = createVehicle();
vehicle.position.set(8, world.heightAt(8, 4), 4);
scene.add(vehicle);
const roverController = getRoverVisual(vehicle);
if (!roverController) throw new Error('Rover visual controller is unavailable');
const roverVisual = roverController;
const roverWheelKeys: RoverWheel[] = ['frontLeft', 'frontRight', 'rearLeft', 'rearRight'];
const roverWheelPoints: RoverFour<{ x: number; z: number }> = {
  frontLeft: { x: 0, z: 0 }, frontRight: { x: 0, z: 0 },
  rearLeft: { x: 0, z: 0 }, rearRight: { x: 0, z: 0 },
};
const roverWheelGround: RoverFour<number> = { frontLeft: 0, frontRight: 0, rearLeft: 0, rearRight: 0 };
let playerGeographic = planetPositionToGeographic(player.position.x, player.position.z, player.position.y);
let vehicleGeographic = planetPositionToGeographic(vehicle.position.x, vehicle.position.z, vehicle.position.y);
let npcGeographic = planetPositionToGeographic(npc.position.x, npc.position.z, npc.position.y);
const runtimeFrame = new PlanetaryRuntimeFrame(player.position);

const resources: Resources = { wood: 0, stone: 0, food: 3, water: 3 };
const needs = initialNeeds();
const rest = { stillSeconds: 0, healingCredit: 0 };
let restMessage = '';
let restSaveTimer = 0;
let restWasHealing = false;
let needsDisplayTimer = 0;
let serviceStation: ServiceStation | null = null;
let stationModel: THREE.Group | null = null;
let onboarding: OnboardingState = { mode: 'guide', gathered: false, openedPack: false };
const mineralInventory = emptyMinerals();
const ingots = { iron: 0, copper: 0, glass: 0 };
let ironPickaxe = false;
let activeSmelter: BuildingRecord | null = null;
let activeStorage: BuildingRecord | null = null;
const tools: Tool[] = [];
const torch: TorchState = { crafted: false, equipped: false, lit: false };
let visiblePostLights: TorchPostRecord[] = [];
let postLightTimer = 0;
let storageVisualTimer = 0;
const buildings: THREE.Group[] = [];
const buildingRecords: BuildingRecord[] = [];
const structures: StructuralPiece[] = [];
const constructionRenderer = new ConstructionRenderer();
scene.add(constructionRenderer.group);
const residenceMarkers = new ResidentialMarkers();
scene.add(residenceMarkers.group);
const constructionStages = new ConstructionStages();
scene.add(constructionStages.group);
const powerLines = new THREE.Group();
scene.add(powerLines);
const enemies: THREE.Group[] = [];
const enemyProjectiles: { mesh: THREE.Mesh; motion: PlanetaryProjectile; remaining: number; damage: number }[] = [];
const thrownStones: { mesh: THREE.Mesh; motion: PlanetaryProjectile; remaining: number }[] = [];
const stoneGeometry = new THREE.IcosahedronGeometry(0.09, 1);
const stoneMaterial = new THREE.MeshStandardMaterial({ color: '#cfd4ca', roughness: 0.9 });
const handledStones: HandledStones = { hand: null, dropped: [] };
const heldStoneGeometry = new THREE.IcosahedronGeometry(0.15, 1);
const stoneVertices = heldStoneGeometry.getAttribute('position');
for (let i = 0; i < stoneVertices.count; i++) {
  const x = stoneVertices.getX(i), y = stoneVertices.getY(i), z = stoneVertices.getZ(i);
  const distortion = 1 + 0.19 * Math.sin(x * 91 + y * 57 + z * 71);
  stoneVertices.setXYZ(i, x * distortion, y * distortion, z * distortion);
}
heldStoneGeometry.computeVertexNormals();
const heldStoneMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(heldStoneGeometry,
  new THREE.MeshStandardMaterial({ color: '#626b63', roughness: 1 }));
heldStoneMesh.name = 'held-stone';
heldStoneMesh.scale.set(1, 0.75, 0.86);
let hasGroundStoneVisual = false;
let droppedStoneOffset = 0.11;
const droppedStoneGroup = new THREE.Group();
scene.add(droppedStoneGroup);
const droppedStoneModels = new Map<string, THREE.Mesh>();
let stoneVisualTimer = 0;
let lastStoneHandlingStatus = '';
const stoneTargetMarker = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 24),
  new THREE.MeshBasicMaterial({ color: '#f5df9b', side: THREE.DoubleSide, depthTest: false }));
stoneTargetMarker.rotation.x = -Math.PI / 2;
stoneTargetMarker.visible = false;
scene.add(stoneTargetMarker);
const stoneRay = new THREE.Raycaster();
const projectileGeometry = new THREE.IcosahedronGeometry(0.13, 1);
const projectileMaterial = new THREE.MeshStandardMaterial({ color: '#cf9bee', emissive: '#854db3', emissiveIntensity: 1.5 });
let wildlife: AnimalState[] = [];
const animalModels = new Map<string, THREE.Group>();
const previousAnimalPositions = new Map<string, GeographicPosition>();
const npcState: NpcState = { recruited: false, job: 'idle', carrying: null };
let health = 100;
let attackCooldown = 0;
let enemyHitCooldown = 0;
let spawnCooldown = 0;
let animationActionTime = 0;
let animationAction: 'chop' | 'mine' | 'build' | 'gather' | 'attack' | 'hurt' | 'saw' = 'chop';
let buildMode = false;
let buildKind: BuildKind = 'shelter';
let buildGhost: THREE.Group | null = null;
let buildRotation = 0;
let manualBuildOrientation = false;
let buildLevel = 0;
let autoRoof = true;
const newGameRoofStyle: RoofStyle = 'gable';
let roofStyle: RoofStyle = newGameRoofStyle;
let roofAxis: RoofAxis = 'auto';
const pendingRoofs = new Map<string, RoofRequest>();
const buildAim = new THREE.Vector2();
const buildTarget = new THREE.Vector3();
const placementRay = new THREE.Raycaster();
let placementFootprint: THREE.Mesh | null = null;
let ghostMaterial: THREE.MeshBasicMaterial | null = null;
let targetOnTerrain = true;
type RemovalTarget =
  | { category: 'piece'; piece: StructuralPiece }
  | { category: 'building'; model: THREE.Group; record: BuildingRecord }
  | { category: 'road'; road: RoadSegment };
let removalTarget: RemovalTarget | null = null;
let playerVerticalVelocity = 0;
let climbing: { ladderId: string; anchor: LadderPoint; laneAlong: number; bottom: number } | null = null;
let grounded = true;
let swimming = false;
const WATER_LEVEL = -0.08;
const SURFACE_SWIM_Y = WATER_LEVEL - 0.18;
const divingState: DivingState = { diving: false, air: MAX_AIR_SECONDS };
let surfacing = false;
let diveStartTime = 0;
let airSaveTimer = 0;
let swimmingBlend = 0;
let playerRunning = false;
let prone = false;
let pronePending = false;
let proneBlend = 0;
let pendingGroundJump: number | null = null;
let crawlBlock: string | null = null;
let proneSlope = 0;
let lastJumpPress = -Infinity;
let waterContact = false;
let rippleTimer = 0;
let selectedWeapon: SelectedWeapon = 'fists';
let stones = 0;
let pendingMelee: { target: THREE.Group | AnimalState; kind: 'enemy' | 'animal' | 'worker'; damage: number; time: number } | null = null;
let lastStoneImpact: { x: number; y: number; z: number; kind: string } | null = null;
if (import.meta.env.DEV) {
  Object.defineProperty(window, '__newDawnState', {
    value: () => ({
      player: { x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.rotation.y },
      vehicle: { x: vehicle.position.x, y: vehicle.position.y, z: vehicle.position.z,
        yaw: vehicle.rotation.y, speed: vehicleSpeed, driving },
      runtimeFrame: { latitude: runtimeFrame.tangent.origin.latitude, longitude: runtimeFrame.tangent.origin.longitude },
      cameraAngle, grounded, prone, pronePending, proneBlend, proneSlope, crawlBlock, stones, selectedWeapon, animationAction, animationActionTime, attackCooldown, lastStoneImpact,
      climbing: climbing ? { ...climbing } : null,
      stoneHandling: {
        hand: handledStones.hand,
        dropped: handledStones.dropped.map(stone => ({ ...stone })),
        heldVisible: heldStoneMesh.visible && Boolean(handledStones.hand),
        heldParent: heldStoneMesh.parent?.name ?? null,
        targetVisible: stoneTargetMarker.visible,
        authoredStone: hasGroundStoneVisual,
      },
      characterVisual: {
        authored: Boolean(player.getObjectByName('authored-character')),
        animation: (player.userData.authoredAvatar as { current?: string } | undefined)?.current ?? null,
        hat: player.getObjectByName('authored-character')?.getObjectByName('appearance-details')?.userData.hat ?? 'none',
        running: playerRunning,
        backpackBone: player.getObjectByName('survivor-backpack')?.parent?.name ?? null,
        backpackVisible: player.getObjectByName('survivor-backpack')?.visible ?? false,
        backpackEquipped,
        heldTools: ['chop', 'mine', 'weapon', 'stick', 'saw'].filter(kind =>
          (player.getObjectByName('authored-character') ?? player).getObjectByName(`tool-${kind}`)?.visible),
        torch: handTorch.group.visible,
      },
      npcVisual: {
        authored: Boolean(npc.getObjectByName('authored-character')),
        bunBone: npc.getObjectByName('authored-character')?.getObjectByName('taru-high-bun')?.parent?.name ?? null,
        x: npc.position.x, z: npc.position.z,
      },
      autonomousNpc: autonomousNpcState ? { ...autonomousNpcState, visible: autonomousNpc?.visible ?? false,
        authored: Boolean(autonomousNpc?.getObjectByName('authored-character')) } : null,
      secondSurvivor: secondSurvivorState ? { ...secondSurvivorState, visible: secondSurvivor?.visible ?? false,
        authored: Boolean(secondSurvivor?.getObjectByName('authored-character')) } : null,
      population: workerEntries().map(({ state, actor }) => ({ ...state, visible: actor.visible })),
      cameraView: { pitch: cameraPitch, y: cameraGlobalPosition.y, directionY: camera.getWorldDirection(new THREE.Vector3()).y,
        distanceToPlayer: cameraGlobalPosition.distanceTo(player.position),
        groundClearance: cameraGlobalPosition.y - world.heightAt(cameraGlobalPosition.x, cameraGlobalPosition.z) },
      homeMarkers: residenceMarkers.group.children.map(marker => ({
        x: marker.position.x, y: marker.position.y, z: marker.position.z, rotation: marker.rotation.y,
      })),
      swimming, diving: { ...divingState, surfacing }, waterContact, waterEffects: waterEffects.activeCount,
      footprints: footprints.activeCount,
      impactEffects: effects.activeCount,
      lastImpactEffect: effects.lastImpact,
      health, needs: { ...needs }, resources: { ...resources }, rest: { ...rest }, serviceStation: serviceStation ? { ...serviceStation } : null,
      stationGrowth: ['fern', 'shrub'].filter(kind => stationModel?.getObjectByName(`station-${kind}`)),
      stationUtilityLoaded: Boolean(stationModel?.getObjectByName('station-utility-box')),
      rendering: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
        foliageAlphaCoverage },
      terrainReady: world.terrainReady,
      snakes: wildlife.filter(animal => animal.species === 'snake').map(animal => {
        const model = animalModels.get(animal.id);
        const body = model?.getObjectByName('snake-body');
        if (!model || !(body instanceof THREE.Mesh)) return { id: animal.id, rendered: false };
        const positions = body.geometry.getAttribute('position');
        const point = new THREE.Vector3();
        let minimumClearance = Infinity;
        for (let i = 0; i < positions.count; i++) {
          point.fromBufferAttribute(positions, i).applyQuaternion(model.quaternion).add(model.position);
          minimumClearance = Math.min(minimumClearance, point.y - world.heightAt(point.x, point.z));
        }
        return { id: animal.id, rendered: true, minimumClearance, bodyTriangles: (body.geometry.index?.count ?? positions.count) / 3,
          wave: positions.getX(100), x: animal.x, z: animal.z };
      }),
      trees: world.group.children.filter(object => object.userData.resource === 'wood').map(object => {
        const point = world.resourceLocation(object);
        return { id: object.userData.resourceId as string, x: point.x, z: point.z,
          family: object.userData.vegetationFamily as string, species: object.userData.treeSpecies as string,
          authored: object.userData.natureAuthored === true, variant: object.userData.natureVariant as string | undefined,
          harvest: world.treeHarvestState(object), falling: world.isTreeFalling(object),
          contacts: world.timberContactSamples(object), bentVertices: object.userData.groundBentVertices ?? 0 };
      }),
      bushes: world.group.children.filter(object => object.userData.resource === 'food').map(object => {
        const point = world.resourceLocation(object);
        return { id: object.userData.resourceId as string, x: point.x, z: point.z,
          authored: object.children.some(child => child.userData.bushFoliage && child.userData.natureGround) };
      }),
      deposits: world.group.children.filter(object => object.userData.depositId).map(object => {
        const point = world.resourceLocation(object);
        return { id: object.userData.depositId as string, x: point.x, z: point.z,
          mineral: object.userData.mineral as string };
      }),
      groundArt: {
        hiddenByFloors: world.hiddenFloorCoverCount,
        stones: world.group.children.filter(object => object.userData.resource === 'stone' && object.userData.natureGround).length,
        deposits: world.group.children.filter(object => object.userData.depositId
          && object.children.some(child => child.userData.depositRock && child.userData.natureGround)).length,
        grass: world.group.children.filter(object => object instanceof THREE.InstancedMesh && object.count > 0
          && object.userData.groundCover === 'grass' && object.userData.natureGround).length,
        ferns: world.group.children.filter(object => object instanceof THREE.InstancedMesh && object.count > 0
          && object.userData.groundCover === 'fern' && object.userData.natureGround).length,
        shrubs: world.group.children.filter(object => object.userData.resource === 'food'
          && object.children.some(child => child.userData.bushFoliage && child.userData.natureGround)).length,
      },
      projectiles: thrownStones.map(({ mesh, motion }) => ({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z, velocityY: motion.velocity.y })),
      enemyProjectiles: enemyProjectiles.map(({ mesh, remaining }) => ({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z, remaining })),
      enemies: enemies.map(enemy => ({ id: enemy.id, kind: enemy.userData.enemyKind as EnemyKind,
        x: enemy.position.x, y: enemy.position.y, z: enemy.position.z,
        health: enemy.userData.health as number, awareness: { ...(enemy.userData.awareness as EnemyAwareness) },
        target: enemy.userData.targetKind as AlienTarget,
        ambush: enemy.userData.ambush as AlienAmbush | null,
        authoredAnimation: enemy.getObjectByName('authored-alien')?.userData.animation ?? null })),
      wildlife: wildlife.map(animal => ({ id: animal.id, species: animal.species, x: animal.x, z: animal.z, health: animal.health,
        heading: animal.heading, visualHeading: animalModels.get(animal.id)?.rotation.y ?? null,
        behavior: animal.behavior, authored: Boolean(animalModels.get(animal.id)?.getObjectByName('authored-animal')),
        animation: animalModels.get(animal.id)?.getObjectByName('authored-animal')?.userData.animation ?? null,
        flightHeight: animal.species === 'bird' ? animalModels.get(animal.id)?.userData.flightHeight ?? 0 : null })),
      roads: roads.map(road => ({ id: road.id, x: road.x, z: road.z,
        modelX: roadModels.get(road.id)?.position.x, modelZ: roadModels.get(road.id)?.position.z })),
      storageVisuals: buildings.flatMap((model, index) => {
        if (buildingRecords[index]?.kind !== 'storage') return [];
        return [{ counts: ['storage-wood', 'storage-stone', 'storage-supplies'].map(name => {
          const item = model.getObjectByName(name);
          return item instanceof THREE.InstancedMesh ? item.count : -1;
        }) }];
      }),
      removal: { active: toolMode === 'remove', target: removalTarget ? removalTargetKey(removalTarget) : null },
      paintTarget: paintAimTarget,
      constructionStages: constructionStages.snapshot(),
      paint: surfacePaint.map(entry => ({ ...entry, strokes: entry.strokes.map(stroke => ({ ...stroke })) })),
      powerLines: powerLines.children.filter((child): child is THREE.Line => child instanceof THREE.Line).map(line => {
        const points = line.geometry.getAttribute('position');
        return { x: line.position.x, y: line.position.y, z: line.position.z,
          first: { x: points.getX(0), y: points.getY(0), z: points.getZ(0) },
          second: { x: points.getX(1), y: points.getY(1), z: points.getZ(1) } };
      }),
      lighting: {
        minute: gameMinutes, day, latitude: atlasPosition().latitude,
        sun: { x: sun.position.x, y: sun.position.y, z: sun.position.z, targetX: sun.target.position.x, targetY: sun.target.position.y, targetZ: sun.target.position.z,
          targetInScene: sun.target.parent === scene, castsShadow: sun.castShadow },
        moon: { x: moon.position.x, y: moon.position.y, z: moon.position.z, targetX: moon.target.position.x, targetY: moon.target.position.y, targetZ: moon.target.position.z,
          targetInScene: moon.target.parent === scene, castsShadow: moon.castShadow },
      },
    }),
  });
  Object.defineProperty(window, '__newDawnProject', {
    value: (position: { x: number; y: number; z: number }) => {
      const point = runtimeFrame.projectedToRender(position).project(camera);
      const rect = canvas.getBoundingClientRect();
      return { x: rect.left + (point.x + 1) * rect.width / 2, y: rect.top + (1 - point.y) * rect.height / 2, depth: point.z };
    },
  });
  Object.defineProperty(window, '__newDawnProtectedRay', {
    value: (x: number, y: number) => {
      const rect = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld();
      ray.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1), camera);
      const station = stationModel && ray.intersectObject(stationModel, true).find(hit => visibleInScene(hit.object));
      const nearby = world.group.children.filter(object => {
        if (!object.userData.resource && !object.userData.depositId) return false;
        const point = runtimeFrame.projectedToRender(world.resourcePosition(object));
        const radius = object.userData.resource === 'wood' ? 18 : 4;
        return ray.ray.distanceSqToPoint(point) <= radius * radius;
      });
      const nature = ray.intersectObjects(nearby, true)
        .find(hit => visibleInScene(hit.object));
      return { station: station?.distance ?? null, nature: nature?.distance ?? null };
    },
  });
  Object.defineProperty(window, '__newDawnSpawnEnemy', {
    value: (kind: EnemyKind, x: number, z: number) => spawnEnemy(kind, x, z),
  });
  Object.defineProperty(window, '__newDawnFoliageClearance', {
    value: () => {
      let active = 0;
      for (const tree of world.group.children) {
        if (tree.userData.resource !== 'wood') continue;
        tree.traverse(object => {
          if (!(object instanceof THREE.Mesh)) return;
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            const clearance: unknown = material.userData.treeClearance;
            if (/leaves|twig/i.test(material.name) && clearance instanceof TreeClearance && clearance.amount.value > 0.1) active++;
          }
        });
      }
      return active;
    },
  });
  Object.defineProperty(window, '__newDawnUseLegacyFoliageFade', {
    value: () => {
      for (const tree of world.group.children) {
        if (tree.userData.resource !== 'wood') continue;
        tree.traverse(object => {
          if (!(object instanceof THREE.Mesh)) return;
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            const clearance: unknown = material.userData.treeClearance;
            if (!/leaves|twig/i.test(material.name) || !(clearance instanceof TreeClearance)) continue;
            clearance.amount.value = 0;
            delete material.userData.treeClearance;
          }
        });
      }
    },
  });
}
type ToolMode = 'normal' | 'terrain' | 'road' | 'paint' | 'remove';
let toolMode: ToolMode = 'normal';
let terrainOperation: 'lower' | 'raise' | 'flatten' | 'smooth' | 'slope' = 'lower';
let terrainBrush = 3;
let terrainTargetHeight = 0;
let terrainHistory: Array<{ key: string; previous: number; next: number }> = [];
const terrainHistoryLimit: Array<Array<{ key: string; previous: number; next: number }>> = [];
let roadKind: RoadKind = 'dirt';
const roads: RoadSegment[] = [];
const roadModels = new Map<string, THREE.Group>();
let hiddenConstructionPieces = new Set<string>();
let hiddenConstructionRoads = new Set<string>();
let constructionRevision = 0;
let residenceIndexRevision = -1;
let residenceIndex: ReturnType<typeof indexResidentialShelter> | null = null;
let residenceSaveBarrier: Promise<void> | null = null;
let residenceMarkerPosition = { x: Infinity, z: Infinity };
let residenceMarkerTimer = 0;
const surfacePaint: SurfacePaint[] = [];
const paintHistory: Array<{ paints: SurfacePaint[]; building?: { record: BuildingRecord; model: THREE.Group; color?: string } }> = [];
let paintPreset: PaintPreset = 'natural';
let paintErase = false;
let paintGesture: { id: number; x: number; y: number; target: string | null; dragged: boolean } | null = null;
let paintAimTarget: string | null = null;

function sameIds(a: ReadonlySet<string>, b: ReadonlySet<string>) {
  return a.size === b.size && [...a].every(id => b.has(id));
}

function refreshConstruction() {
  constructionRevision++;
  hiddenConstructionPieces = constructionStages.hiddenPieceIds();
  constructionRenderer.setHiddenPieceIds(hiddenConstructionPieces);
  refreshDroppedStoneModels(true);
  constructionRenderer.refresh(structures, surfacePaint);
  for (const { actor, state } of workerEntries()) placeWorkerOnSurface(actor, state);
  refreshResidenceMarkers();
}

function syncConstructionStages(dt = 0) {
  constructionStages.update(dt);
  const hidden = constructionStages.hiddenPieceIds();
  if (!sameIds(hiddenConstructionPieces, hidden)) refreshConstruction();
  const hiddenRoads = constructionStages.hiddenRoadIds();
  if (!sameIds(hiddenConstructionRoads, hiddenRoads)) {
    for (const id of new Set([...hiddenConstructionRoads, ...hiddenRoads])) {
      const model = roadModels.get(id);
      if (model) model.visible = !hiddenRoads.has(id);
    }
    hiddenConstructionRoads = hiddenRoads;
  }
}
const atlasState: AtlasState = {
  explored: [],
  markers: [],
  zoom: 1,
  centerLatitude: 0,
  centerLongitude: 0,
  level: 'world',
};
let atlasMeasureStart: MapMarker | null = null;
let driving = false;
let vehicleSpeed = 0;
let roverSteeringYaw = 0;
let accelerateTouch = false;
let brakeTouch = false;
let structureCollisionDirty = true;
let structureCollision = createStructureCollisionQuery(structures, buildingRecords);
let collisionWarningAt = -Infinity;
const wildlifeCollision = createWildlifeCollision({
  animals: () => wildlife,
  player: () => ({
    body: { id: 'player', pose: { position: { x: player.position.x, z: player.position.z, geographic: playerGeographic },
      bottomY: player.position.y }, radius: 0.35, height: 1.8 },
    driving,
  }),
  rover: () => null,
  groundY: (_animal, point) => world.heightAt(point.x, point.z),
  flightHeight: id => animalModels.get(id)?.userData.flightHeight ?? 0,
  obstacles: (query: CollisionQuery) => {
    if (structureCollisionDirty) {
      structureCollision = createStructureCollisionQuery(structures, buildingRecords);
      structureCollisionDirty = false;
    }
    return combineCollisionQueries(query, world.collisionObstacles(query), structureCollision(query));
  },
});

function reportCollisionUnavailable(reason: string) {
  if (performance.now() - collisionWarningAt < 10000) return;
  collisionWarningAt = performance.now();
  console.warn(`Movement stopped: collision data ${reason}`);
  toast('Collision area unavailable; movement stopped');
}

let paused = false;
let updatePending = false;
let pausedBeforeUpdate = false;
let gameStarted = false;
let gameMinutes = 360;
let day = 1;
let gameSpeed = 2.2;
let autoSaveTimer = 0;

const keys = new Set<string>();
// Climb input must be released before it can become ordinary, camera-relative walking.
const ladderHeldKeys = new Set<string>();
const move = new THREE.Vector2();
let cameraAngle = 0.78;
const cameraSettings = { ...defaultCameraSettings };
let cameraPitch = 0.48;
let manualCameraUntil = 0;
let mouseSensitivity = 1;
let invertMouse = false;
let legacyCamera = false;
let pointerLockUnavailable = typeof canvas.requestPointerLock !== 'function';
let lastPointerUnlock = -Infinity;
let movementBasis = cameraAngle;
let previousInput = new THREE.Vector2();
const cameraRay = new THREE.Raycaster();
const renderOrigin = runtimeFrame.renderOrigin;
const cameraGlobalPosition = new THREE.Vector3();
const cameraFocus = new THREE.Vector3();
const cameraAim = new THREE.Vector3();
const cameraDesired = new THREE.Vector3();
let cameraReady = false;
let preview: CharacterPreview | undefined;

const appearanceFields = document.querySelector<HTMLDivElement>('#appearanceFields')!;
for (const key of Object.keys(appearanceOptions) as Array<keyof CharacterAppearance>) {
  const label = document.createElement('label');
  label.textContent = appearanceLabels[key];
  const select = document.createElement('select');
  select.id = `appearance-${key}`;
  for (const value of appearanceOptions[key]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value.charAt(0).toUpperCase() + value.slice(1);
    select.append(option);
  }
  select.value = appearance[key];
  select.addEventListener('change', () => {
    const value = appearanceOptions[key].find(option => option === select.value);
    if (!value) return;
    appearance = { ...appearance, [key]: value };
    outfit = appearance.outfit;
    syncOutfitButtons();
    preview?.setAppearance(appearance);
  });
  label.append(select);
  appearanceFields.append(label);
}
function syncOutfitButtons() {
  document.querySelectorAll<HTMLButtonElement>('#outfits button').forEach(button => button.classList.toggle('selected', button.dataset.outfit === outfit));
  (document.querySelector('#appearance-outfit') as HTMLSelectElement).value = outfit;
}

document.querySelector('#customizeCharacter')!.addEventListener('click', () => {
  document.querySelector('#characterPanel')!.classList.remove('hidden');
  if (!preview) preview = new CharacterPreview(document.querySelector<HTMLCanvasElement>('#characterPreview')!);
  preview.setAppearance(appearance);
});
document.querySelector('#finishCharacter')!.addEventListener('click', () => document.querySelector('#characterPanel')!.classList.add('hidden'));
document.querySelector('#previewLeft')!.addEventListener('click', () => preview?.rotate(-Math.PI / 4));
document.querySelector('#previewRight')!.addEventListener('click', () => preview?.rotate(Math.PI / 4));

function onResize() {
  renderer.setPixelRatio(renderPixelRatio(graphicsQuality, matchMedia('(pointer: coarse)').matches, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', onResize);
onResize();

addEventListener('keydown', event => {
  if (!document.querySelector('#controlsGuide')!.classList.contains('hidden')) {
    if (event.code === 'Escape') { event.preventDefault(); closeControlsGuide(); }
    if (event.code === 'Tab') { event.preventDefault(); document.querySelector<HTMLButtonElement>('#closeControls')!.focus(); }
    return;
  }
  if (event.code === 'Escape' && gameStarted) {
    if (document.pointerLockElement === canvas) {
      event.preventDefault();
      document.exitPointerLock();
      return;
    }
    if (!document.querySelector('#updatePanel')!.classList.contains('hidden')) return;
    if (!document.querySelector('#atlasPanel')!.classList.contains('hidden')) { closeAtlas(); return; }
    if (!document.querySelector('#toolHub')!.classList.contains('hidden')) { setToolHub(false); return; }
    if (!document.querySelector('#pausePanel')!.classList.contains('hidden')) togglePause();
    else if (!document.querySelector('#buildPanel')!.classList.contains('hidden') || buildMode) cancelBuild();
    else if (!document.querySelector('#craftPanel')!.classList.contains('hidden')) document.querySelector('#craftPanel')!.classList.add('hidden');
    else if (!document.querySelector('#smelterPanel')!.classList.contains('hidden')) document.querySelector('#smelterPanel')!.classList.add('hidden');
    else if (!document.querySelector('#storagePanel')!.classList.contains('hidden')) closeStorage();
    else if (!document.querySelector('#stationPanel')!.classList.contains('hidden')) closeStation();
    else if (!document.querySelector('#npcPanel')!.classList.contains('hidden')) document.querySelector('#npcPanel')!.classList.add('hidden');
    else if (!document.querySelector('#ainoPanel')!.classList.contains('hidden')) document.querySelector('#ainoPanel')!.classList.add('hidden');
    else if (!document.querySelector('#residencePanel')!.classList.contains('hidden')) document.querySelector('#residencePanel')!.classList.add('hidden');
    else if (toolMode !== 'normal') exitToolModes();
    else if (performance.now() - lastPointerUnlock > 300) togglePause();
    return;
  }
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement
    || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLElement && event.target.isContentEditable) return;
  if (event.code === 'KeyI' && gameStarted && !document.querySelector('#craftPanel')!.classList.contains('hidden')) {
    document.querySelector('#craftPanel')!.classList.add('hidden');
    return;
  }
  if (!gameStarted || gameplayBlocked()
    || (event.target instanceof HTMLButtonElement && event.target.getClientRects().length > 0
      && ['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code))) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  if (ladderHeldKeys.has(event.code)) return;
  keys.add(event.code);
  if (event.repeat) return;
  const shortcuts: Partial<Record<string, SelectedWeapon>> = { Digit1: 'fists', Digit2: 'saw', Digit3: 'axe', Digit4: 'pickaxe' };
  const shortcut = shortcuts[event.code];
  if (shortcut && !event.ctrlKey && !event.altKey && !event.metaKey) {
    if (!driving && !buildMode && toolMode === 'normal') selectWeapon(shortcut);
    return;
  }
  if (event.code === 'KeyB') toggleBuild();
  if (event.code === 'KeyI') document.querySelector<HTMLButtonElement>('#inventoryButton')!.click();
  if (event.code === 'KeyE') interact();
  if (event.code === 'Space') buildMode ? placeBuilding() : gather();
  if (event.code === 'KeyR' && buildMode) rotateBuild();
  if (event.code === 'BracketLeft' && buildMode && isPieceKind(buildKind)) changeFloor(-1);
  if (event.code === 'BracketRight' && buildMode && isPieceKind(buildKind)) changeFloor(1);
  if (event.code === 'KeyM') showMap();
  if (event.code === 'KeyV') { if (!buildMode && !gameplayBlocked()) startJump(); }
  if (event.code === 'KeyC') throwStone();
  if (event.code === 'KeyF') pickUpStone();
  if (event.code === 'KeyG') swapStoneHand();
  if (event.code === 'KeyH') transferHeldStone();
  if (event.code === 'KeyJ') dropHeldStone();
});
addEventListener('keyup', event => { keys.delete(event.code); ladderHeldKeys.delete(event.code); });

const cameraPointers = new Map<number, { x: number; y: number }>();
const toolPointers = new Set<number>();
const uiTouchPointers = new Set<number>();
let placementTouch: { id: number; x: number; y: number } | null = null;
let removalGesture: { id: number; type: string; x: number; y: number; lastX: number; lastY: number; target: string | null; dragged: boolean } | null = null;
let removalEpoch = 0;
let removalMouseAim: { x: number; y: number } | null = null;
let removalAimTimer = 0;
let rightDragDistance = 0;
let leftClickStart: { x: number; y: number } | null = null;
let gatherHint = 'gather';
let gatherHintTimer = 0;
function manualCamera() {
  manualCameraUntil = performance.now() + 2000;
  previousInput.set(0, 0);
}
function releasePointerLock() {
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}
function requestMouseLook() {
  try {
    const request = canvas.requestPointerLock();
    if (request) void request.catch(error => {
      console.warn('Mouse look could not be activated', error);
      pointerLockUnavailable = true;
      updateCameraHint();
      toast('Mouse look unavailable; use right-drag camera');
    });
  } catch (error) {
    console.warn('Mouse look could not be activated', error);
    pointerLockUnavailable = true;
    updateCameraHint();
    toast('Mouse look unavailable; use right-drag camera');
  }
}
function updateCameraHint(action?: string) {
  const hint = document.querySelector('#controlsHint')!;
  if (climbing) {
    hint.textContent = 'Climbing · W/S or joystick up/down · reload returns to starting landing';
    return;
  }
  if (toolMode === 'remove') {
    hint.textContent = 'REMOVE MODE · Point and click · Right-drag camera · Esc exits';
    return;
  }
  const text = document.pointerLockElement === canvas
    ? 'MOUSE LOOK ACTIVE · Right-click releases cursor · WASD move · E interact · Space gather · B build'
    : legacyCamera || pointerLockUnavailable
      ? 'Right-drag camera · WASD move · E interact · Space gather · B build'
      : 'Click or right-click world for mouse look · WASD move · E interact · Space gather · B build';
  const primary = text.replace('Space gather', `Space ${gatherHint}`);
  hint.textContent = action ? primary.replace('E interact', `E ${action}`) : primary;
}
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas && (!gameStarted || gameplayBlocked() || buildMode || toolMode !== 'normal' || legacyCamera)) {
    releasePointerLock();
  } else if (document.pointerLockElement !== canvas) {
    lastPointerUnlock = performance.now();
    clearMovement();
  }
  updateCameraHint();
});
document.addEventListener('pointerlockerror', () => {
  pointerLockUnavailable = true;
  updateCameraHint();
  toast('Mouse look unavailable; use right-drag camera');
});
document.addEventListener('mousemove', event => {
  if (document.pointerLockElement !== canvas || gameplayBlocked() || buildMode) return;
  cameraAngle -= event.movementX * 0.006 * mouseSensitivity;
  cameraPitch = clampCameraPitch(cameraPitch + event.movementY * 0.004 * mouseSensitivity * (invertMouse ? -1 : 1));
  manualCamera();
});
canvas.addEventListener('contextmenu', event => event.preventDefault());
canvas.addEventListener('pointerdown', event => {
  if (!gameStarted || gameplayBlocked() || pointerOverHud(event.clientX, event.clientY)) return;
  if (toolMode === 'remove') {
    beginRemovalPointer(event);
    return;
  }
  if (toolMode !== 'normal') {
    if (toolMode === 'terrain') {
      applyTerrainAtClient(event.clientX, event.clientY);
      if (event.pointerType !== 'mouse') { toolPointers.add(event.pointerId); canvas.setPointerCapture(event.pointerId); }
    } else if (toolMode === 'road') {
      placeRoadAtClient(event.clientX, event.clientY);
      if (event.pointerType !== 'mouse') { toolPointers.add(event.pointerId); canvas.setPointerCapture(event.pointerId); }
    } else if (toolMode === 'paint') {
      if (event.pointerType === 'mouse' && event.button !== 0) {
        if (event.button === 2) {
          cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
          canvas.setPointerCapture(event.pointerId);
        }
      } else {
        const target = pickRemovalTarget(event.clientX, event.clientY);
        paintGesture = { id: event.pointerId, x: event.clientX, y: event.clientY,
          target: target ? removalTargetKey(target) : null, dragged: false };
        canvas.setPointerCapture(event.pointerId);
      }
    }
    return;
  }
  if (event.pointerType === 'mouse' && !buildMode && !legacyCamera && !pointerLockUnavailable
    && (event.button === 0 || event.button === 2)) {
    if (document.pointerLockElement === canvas) {
      if (event.button === 2) releasePointerLock();
    } else requestMouseLook();
    return;
  }
  if (event.pointerType === 'mouse' && event.button === 0) {
    if (buildGhost) leftClickStart = { x: event.clientX, y: event.clientY };
    return;
  }
  if (event.pointerType === 'mouse' && event.button !== 2) return;
  if (event.pointerType === 'mouse' && !buildMode && !legacyCamera && !pointerLockUnavailable) return;
  if (event.pointerType !== 'mouse' && buildGhost && cameraPointers.size === 0) {
    if (!placementTouch) {
      placementTouch = { id: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
      aimBuilding(event.clientX, event.clientY - 55);
      return;
    }
    cameraPointers.set(placementTouch.id, { x: placementTouch.x, y: placementTouch.y });
    placementTouch = null;
  } else if (event.pointerType !== 'mouse' && event.clientX < innerWidth / 2 && cameraPointers.size === 0) return;
  rightDragDistance = 0;
  cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  canvas.setPointerCapture(event.pointerId);
  manualCamera();
});
canvas.addEventListener('pointermove', event => {
  if (gameplayBlocked()) return;
  if (toolMode === 'remove' && moveRemovalPointer(event)) return;
  if (toolMode === 'paint' && event.pointerType === 'mouse' && !event.buttons) {
    const target = pickRemovalTarget(event.clientX, event.clientY);
    paintAimTarget = target ? removalTargetKey(target) : null;
    document.querySelector('#paintStatus')!.textContent = target
      ? target.category === 'road' ? 'Roads cannot be painted'
        : `Target: ${catalog.find(item => item.kind === (target.category === 'piece' ? target.piece.kind : target.record.kind))?.name ?? 'Construction'}`
      : 'Aim at your construction';
  }
  const toolPointerActive = event.pointerType === 'mouse' ? Boolean(event.buttons & 1) : toolPointers.has(event.pointerId);
  if (toolMode === 'terrain' && toolPointerActive) applyTerrainAtClient(event.clientX, event.clientY);
  if (toolMode === 'road' && toolPointerActive) placeRoadAtClient(event.clientX, event.clientY);
  if (toolMode === 'paint' && paintGesture?.id === event.pointerId && !paintGesture.dragged
    && Math.hypot(event.clientX - paintGesture.x, event.clientY - paintGesture.y) > (event.pointerType === 'mouse' ? 5 : 10)) {
    paintGesture.dragged = true;
    cameraPointers.set(event.pointerId, { x: paintGesture.x, y: paintGesture.y });
  }
  if (placementTouch?.id === event.pointerId) {
    placementTouch.x = event.clientX;
    placementTouch.y = event.clientY;
    aimBuilding(event.clientX, event.clientY - 55);
    return;
  }
  const previous = cameraPointers.get(event.pointerId);
  if (!previous) {
    if (event.pointerType === 'mouse' && buildGhost && !gameplayBlocked()) aimBuilding(event.clientX, event.clientY);
    return;
  }
  const points = [...cameraPointers.values()];
  const before = points.length === 2 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0;
  const dx = event.clientX - previous.x;
  const dy = event.clientY - previous.y;
  rightDragDistance += Math.hypot(dx, dy);
  cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (cameraPointers.size === 2) {
    const updated = [...cameraPointers.values()];
    const after = Math.hypot(updated[0].x - updated[1].x, updated[0].y - updated[1].y);
    cameraSettings.distance = clampCameraDistance(cameraSettings.distance - (after - before) * 0.045);
    (document.querySelector('#cameraDistance') as HTMLInputElement).value = String(cameraSettings.distance);
    if (buildMode) {
      cameraAngle -= dx * 0.003 * cameraSettings.rotationSpeed;
      cameraPitch = clampCameraPitch(cameraPitch + dy * 0.002 * cameraSettings.rotationSpeed);
    }
  } else if (!buildMode || event.pointerType === 'mouse') {
    cameraAngle -= dx * 0.006 * cameraSettings.rotationSpeed;
    cameraPitch = clampCameraPitch(cameraPitch + dy * 0.004 * cameraSettings.rotationSpeed);
  }
  manualCamera();
});
function endCameraPointer(event: PointerEvent) {
  if (toolMode === 'remove') {
    endRemovalPointer(event);
    return;
  }
  if (toolMode === 'paint' && paintGesture?.id === event.pointerId) {
    const gesture = paintGesture;
    paintGesture = null;
    if (event.type === 'pointerup' && !gameplayBlocked() && !gesture.dragged
      && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) <= (event.pointerType === 'mouse' ? 5 : 10)) {
      const target = pickRemovalTarget(event.clientX, event.clientY);
      if (target && removalTargetKey(target) === gesture.target) paintTarget(target);
      else document.querySelector('#paintStatus')!.textContent = 'Aim at your construction';
    }
  }
  toolPointers.delete(event.pointerId);
  if (placementTouch?.id === event.pointerId) placementTouch = null;
  const wasCamera = cameraPointers.delete(event.pointerId);
  if (event.type !== 'pointerup' || gameplayBlocked()) { leftClickStart = null; return; }
  if (wasCamera && event.pointerType === 'mouse' && event.button === 2 && rightDragDistance < 5 && buildMode) cancelBuild();
  if (event.pointerType === 'mouse' && event.button === 0 && leftClickStart && buildGhost
    && Math.hypot(event.clientX - leftClickStart.x, event.clientY - leftClickStart.y) < 5) {
    aimBuilding(event.clientX, event.clientY);
    placeBuilding();
  }
  leftClickStart = null;
}
canvas.addEventListener('pointerup', endCameraPointer);
canvas.addEventListener('pointercancel', endCameraPointer);
canvas.addEventListener('lostpointercapture', endCameraPointer);
canvas.addEventListener('pointerleave', event => {
  if (toolMode === 'remove' && event.pointerType === 'mouse' && !removalGesture && !cameraPointers.has(event.pointerId)) {
    removalMouseAim = null;
    setRemovalTarget(null);
  }
});
canvas.addEventListener('wheel', event => {
  if (!gameStarted || gameplayBlocked()) return;
  event.preventDefault();
  cameraSettings.distance = clampCameraDistance(cameraSettings.distance + event.deltaY * 0.012);
  (document.querySelector('#cameraDistance') as HTMLInputElement).value = String(cameraSettings.distance);
}, { passive: false });

const stickArea = document.querySelector<HTMLDivElement>('#joystick')!;
const stick = document.querySelector<HTMLDivElement>('#stick')!;
let stickPointer: number | null = null;
stickArea.addEventListener('pointerdown', startStick);
stickArea.addEventListener('pointermove', moveStick);
stickArea.addEventListener('pointerup', stopStick);
stickArea.addEventListener('pointercancel', stopStick);
stickArea.addEventListener('lostpointercapture', stopStick);
function startStick(event: PointerEvent) {
  if (gameplayBlocked() || stickPointer !== null) return;
  stickPointer = event.pointerId;
  stickArea.setPointerCapture(event.pointerId);
  moveStick(event);
}
function moveStick(event: PointerEvent) {
  if (gameplayBlocked() || event.pointerId !== stickPointer || !stickArea.hasPointerCapture(event.pointerId)) return;
  const rect = stickArea.getBoundingClientRect();
  const dx = event.clientX - (rect.left + rect.width / 2);
  const dy = event.clientY - (rect.top + rect.height / 2);
  const length = Math.min(38, Math.hypot(dx, dy));
  const angle = Math.atan2(dy, dx);
  const x = Math.cos(angle) * length;
  const y = Math.sin(angle) * length;
  stick.style.transform = `translate(${x}px, ${y}px)`;
  move.set(x / 38, y / 38);
}
function stopStick(event: PointerEvent) {
  if (event.pointerId !== stickPointer) return;
  stickPointer = null;
  move.set(0, 0);
  stick.style.transform = 'translate(0, 0)';
}

const actionA = document.querySelector<HTMLButtonElement>('#actionA')!;
const actionB = document.querySelector<HTMLButtonElement>('#actionB')!;
const actionResetters: Array<() => void> = [];
let suppressTouchClick = false;
document.addEventListener('pointerdown', event => {
  suppressTouchClick = false;
  if (event.pointerType === 'touch' && event.target !== canvas) uiTouchPointers.add(event.pointerId);
  if (toolMode === 'remove' && event.target !== canvas && removalGesture) {
    removalGesture.dragged = true;
    removalEpoch++;
    setRemovalTarget(null);
  }
}, true);
for (const name of ['pointerup', 'pointercancel'] as const) {
  document.addEventListener(name, event => uiTouchPointers.delete(event.pointerId), true);
}
document.addEventListener('click', event => {
  if (event.detail > 0 && suppressTouchClick) {
    suppressTouchClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);
for (const selector of ['#hud', '#placementToolbar']) {
  document.querySelector(selector)!.addEventListener('click', event => {
    if (event instanceof MouseEvent && event.detail > 0 && event.target instanceof Element) event.target.closest('button')?.blur();
  });
}
function setupAction(button: HTMLButtonElement, action: () => void, setDrivingInput?: (pressed: boolean) => void) {
  let touch: { id: number; x: number; y: number } | null = null;
  let touchTap: boolean | null = null;
  let touchActionHandled = false;
  let drivingPointer: number | null = null;
  button.addEventListener('pointerdown', event => {
    if (gameplayBlocked()) return;
    if (touch || drivingPointer !== null) return;
    touchTap = event.pointerType === 'touch' ? false : null;
    if (driving && setDrivingInput) {
      drivingPointer = event.pointerId;
      setDrivingInput(true);
      button.setPointerCapture(event.pointerId);
    } else if (event.pointerType === 'touch') {
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
      button.setPointerCapture(event.pointerId);
    }
  });
  button.addEventListener('pointerup', event => {
    if (drivingPointer === event.pointerId) {
      drivingPointer = null;
      setDrivingInput?.(false);
    }
    if (!touch || touch.id !== event.pointerId) return;
    const rect = button.getBoundingClientRect();
    const tapped = Math.hypot(event.clientX - touch.x, event.clientY - touch.y) < 15
      && event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    touch = null;
    touchTap = tapped;
    suppressTouchClick = true;
    if (tapped && !driving && !gameplayBlocked()) {
      action();
      touchActionHandled = true;
    }
  });
  const cancel = (event: PointerEvent) => {
    if (touch?.id === event.pointerId) { touch = null; touchTap = false; touchActionHandled = false; suppressTouchClick = true; }
    if (drivingPointer === event.pointerId) { drivingPointer = null; setDrivingInput?.(false); }
  };
  button.addEventListener('pointercancel', cancel);
  button.addEventListener('lostpointercapture', event => {
    cancel(event);
  });
  actionResetters.push(() => {
    const pointer = touch?.id ?? drivingPointer;
    if (touch) { touchTap = false; suppressTouchClick = true; }
    touch = null;
    touchActionHandled = false;
    drivingPointer = null;
    setDrivingInput?.(false);
    if (pointer !== null && button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
  });
  button.addEventListener('click', event => {
    if (event.detail === 0) {
      if (!driving && !gameplayBlocked()) action();
      return;
    }
    if (touchTap !== null) {
      const tapped = touchTap;
      touchTap = null;
      const alreadyHandled = touchActionHandled;
      touchActionHandled = false;
      if (!tapped || alreadyHandled) return;
    }
    if (!driving && !gameplayBlocked()) action();
  });
}
setupAction(actionA, () => buildMode ? placeBuilding() : gather(false), pressed => { accelerateTouch = pressed; });
setupAction(actionB, () => buildMode ? cancelBuild() : toolMode === 'remove' ? exitToolModes() : interact(), pressed => { brakeTouch = pressed; });
setupAction(document.querySelector<HTMLButtonElement>('#jumpButton')!, startJump);
setupAction(document.querySelector<HTMLButtonElement>('#weaponButton')!, useWeapon);
function enableMultiTouchClick(button: HTMLButtonElement) {
  let touch: { id: number; x: number; y: number } | null = null;
  button.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    if (touch) return;
    touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener('pointerup', event => {
    if (!touch || event.pointerId !== touch.id) return;
    const rect = button.getBoundingClientRect();
    const tapped = Math.hypot(event.clientX - touch.x, event.clientY - touch.y) < 15
      && event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    touch = null;
    suppressTouchClick = true;
    if (tapped) button.click();
  });
  const cancel = (event: PointerEvent) => {
    if (touch?.id === event.pointerId) { touch = null; suppressTouchClick = true; }
  };
  button.addEventListener('pointercancel', cancel);
  button.addEventListener('lostpointercapture', cancel);
  actionResetters.push(() => {
    const pointer = touch?.id;
    if (touch) suppressTouchClick = true;
    touch = null;
    if (pointer !== undefined && button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
  });
}
document.querySelectorAll<HTMLButtonElement>('button').forEach(button => {
  if (![actionA, actionB, document.querySelector('#jumpButton'), document.querySelector('#weaponButton')].includes(button)) {
    enableMultiTouchClick(button);
  }
});
addEventListener('blur', () => { ladderHeldKeys.clear(); uiTouchPointers.clear(); clearMovement(); });
addEventListener('orientationchange', () => { ladderHeldKeys.clear(); uiTouchPointers.clear(); clearMovement(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { ladderHeldKeys.clear(); uiTouchPointers.clear(); clearMovement(); } });
document.querySelector('#exitVehicle')!.addEventListener('click', interact);
document.querySelector('#minimap')!.addEventListener('click', showMap);
document.querySelector<HTMLCanvasElement>('#minimap')!.addEventListener('keydown', event => {
  if (event.code === 'Enter' || event.code === 'Space') {
    event.preventDefault();
    event.stopPropagation();
    showMap();
  }
});
document.querySelector('[data-tool="build"]')!.addEventListener('click', toggleBuild);
document.querySelector('#rotateBuild')!.addEventListener('click', rotateBuild);
document.querySelector('#floorDown')!.addEventListener('click', () => changeFloor(-1));
document.querySelector('#floorUp')!.addEventListener('click', () => changeFloor(1));
document.querySelector('#removeExit')!.addEventListener('click', exitToolModes);
document.querySelector('#toolHubRemove')!.addEventListener('click', () => {
  if (toolMode === 'remove') exitToolModes();
  else enterRemoveTool();
  setToolHub(false);
});
document.querySelector('#autoOrient')!.addEventListener('click', () => {
  manualBuildOrientation = false;
  updateBuildTarget(buildAim.x, buildAim.y);
  updatePlacement();
});
document.querySelector<HTMLInputElement>('#autoRoof')!.addEventListener('change', event => {
  autoRoof = (event.target as HTMLInputElement).checked;
  if (autoRoof && buildGhost && isPieceKind(buildKind)) {
    const result = reconcileRoofs(selectedPiece());
    refreshConstruction();
    updateResources();
    if (result) toast(result);
  }
  void saveGame(false);
});
document.querySelector<HTMLSelectElement>('#roofStyle')!.addEventListener('change', event => {
  roofStyle = (event.target as HTMLSelectElement).value as RoofStyle;
  void saveGame(false);
});
document.querySelector<HTMLSelectElement>('#roofAxis')!.addEventListener('change', event => {
  roofAxis = (event.target as HTMLSelectElement).value as RoofAxis;
  void saveGame(false);
});
document.querySelector('#applyRoof')!.addEventListener('click', () => {
  if (!buildGhost || gameplayBlocked() || !isPieceKind(buildKind)) return;
  const cell = snapPiece('floor', buildAim.x, buildAim.y, 0);
  const result = reshapeRoof(structures, { y: buildTarget.y, level: buildLevel, style: roofStyle, axis: roofAxis }, cell.x, cell.z);
  if (result.status === 'changed') {
    refreshConstruction();
    toast(result.fallback ? 'Irregular room: using a connected single-slope roof · 0 wood' : 'Roof reshaped · 0 wood');
    void saveGame(false);
  } else {
    toast(result.status === 'upper-conflict' ? 'Upper structure blocks a pitched roof'
      : result.status === 'adjacent-roof' ? 'Adjacent room roof blocks reshaping; remove it first'
      : result.status === 'incomplete' ? 'Room needs a complete automatic roof before reshaping'
        : result.status === 'too-large' ? 'Room too large for roof planning' : 'Aim inside an enclosed room');
  }
});
document.querySelector('#tileRoof')!.addEventListener('click', () => {
  if (!buildGhost || gameplayBlocked() || !isPieceKind(buildKind)) return;
  const cell = snapPiece('floor', buildAim.x, buildAim.y, 0);
  const roof = structures.find(piece => piece.kind === 'roof' && piece.x === cell.x && piece.z === cell.z
    && Math.abs(piece.y - buildTarget.y) < 0.05);
  const result = coverRoofWithClay(roof, mineralInventory);
  if (result === 'covered') {
    refreshConstruction();
    updateResources(false);
    toast('Roof tiled · 2 clay and 1 coal');
    void saveGame(false);
  } else toast(result === 'no-roof' ? 'Aim at an existing roof'
    : result === 'already-covered' ? 'Roof already tiled' : 'Need 2 clay and 1 coal');
});
document.querySelector('#confirmBuild')!.addEventListener('click', placeBuilding);
document.querySelector('#cancelBuild')!.addEventListener('click', cancelBuild);
document.querySelector('#changeBuild')!.addEventListener('click', showBuildCatalog);
document.querySelector('#cameraFollow')!.addEventListener('change', event => { cameraSettings.autoFollow = (event.target as HTMLInputElement).checked; });
document.querySelector('#cameraDistance')!.addEventListener('input', event => { cameraSettings.distance = clampCameraDistance(Number((event.target as HTMLInputElement).value)); });
document.querySelector('#cameraSpeed')!.addEventListener('input', event => { cameraSettings.rotationSpeed = Number((event.target as HTMLInputElement).value); });
document.querySelector('#cameraSmoothing')!.addEventListener('input', event => { cameraSettings.smoothing = Number((event.target as HTMLInputElement).value); });
document.querySelector('#mouseSensitivity')!.addEventListener('input', event => { mouseSensitivity = Number((event.target as HTMLInputElement).value); });
document.querySelector('#invertMouse')!.addEventListener('change', event => { invertMouse = (event.target as HTMLInputElement).checked; });
document.querySelector('#legacyCamera')!.addEventListener('change', event => {
  legacyCamera = (event.target as HTMLInputElement).checked;
  if (legacyCamera) releasePointerLock();
  updateCameraHint();
});
document.querySelector('#gameSpeed')!.addEventListener('input', event => { gameSpeed = Number((event.target as HTMLInputElement).value); });
const renderDistanceInput = document.querySelector<HTMLInputElement>('#renderDistance')!;
renderDistanceInput.value = String(renderDistance);
renderDistanceInput.addEventListener('input', () => {
  renderDistance = Number(renderDistanceInput.value);
  world.setRenderDistance(renderDistance);
  updateTerrainFog();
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
    toast('Could not save mobile button size');
  }
});
try {
  const savedGraphics = JSON.parse(localStorage.getItem('new-dawn-graphics') ?? '{}') as {
    fogStart?: number; fogEnd?: number; quality?: string;
  };
  fogStart = typeof savedGraphics.fogStart === 'number' ? savedGraphics.fogStart : fogStart;
  fogEnd = typeof savedGraphics.fogEnd === 'number' ? savedGraphics.fogEnd : fogEnd;
  graphicsQuality = savedGraphics.quality === 'low' || savedGraphics.quality === 'high' ? savedGraphics.quality : 'medium';
} catch {}
fogStartInput.value = String(fogStart);
fogEndInput.value = String(fogEnd);
graphicsQualityInput.value = graphicsQuality;
world.setVegetationQuality(graphicsQuality);
sky.setQuality(graphicsQuality);
renderer.shadowMap.enabled = graphicsQuality !== 'low';
sun.shadow.mapSize.set(graphicsQuality === 'high' ? 2048 : graphicsQuality === 'medium' ? 1024 : 512, graphicsQuality === 'high' ? 2048 : graphicsQuality === 'medium' ? 1024 : 512);
moon.shadow.mapSize.copy(sun.shadow.mapSize);
onResize();
function persistGraphics() {
  localStorage.setItem('new-dawn-graphics', JSON.stringify({ fogStart, fogEnd, quality: graphicsQuality }));
  updateTerrainFog();
}
fogStartInput.addEventListener('input', () => { fogStart = Number(fogStartInput.value); persistGraphics(); });
fogEndInput.addEventListener('input', () => { fogEnd = Number(fogEndInput.value); persistGraphics(); });
graphicsQualityInput.addEventListener('change', () => {
  graphicsQuality = graphicsQualityInput.value as typeof graphicsQuality;
  world.setVegetationQuality(graphicsQuality);
  sky.setQuality(graphicsQuality);
  renderer.shadowMap.enabled = graphicsQuality !== 'low';
  sun.shadow.mapSize.set(graphicsQuality === 'high' ? 2048 : graphicsQuality === 'medium' ? 1024 : 512, graphicsQuality === 'high' ? 2048 : graphicsQuality === 'medium' ? 1024 : 512);
  moon.shadow.mapSize.copy(sun.shadow.mapSize);
  for (const light of [sun, moon]) {
    light.shadow.map?.dispose();
    light.shadow.map = null;
  }
  onResize();
  persistGraphics();
});

document.querySelectorAll<HTMLButtonElement>('#outfits button').forEach(button => button.addEventListener('click', () => {
  outfit = button.dataset.outfit as Outfit;
  appearance = { ...appearance, outfit };
  syncOutfitButtons();
  preview?.setAppearance(appearance);
}));

document.querySelector('#newGame')!.addEventListener('click', () => {
  seed = Number((document.querySelector('#worldSeed') as HTMLInputElement).value) || 1847;
  if (!safeSpawn(seed)) { toast('No safe spawn found for this seed. Try another.'); return; }
  clearDiveRecovery();
  enterImmersiveMode();
  characterName = (document.querySelector('#playerName') as HTMLInputElement).value.trim() || 'Survivor';
  npcAppearanceSeed = ((seed >>> 0) + 53917) >>> 0;
  onboarding = { mode: (document.querySelector('#introductionChoice') as HTMLSelectElement).value === 'free' ? 'free' : 'guide',
    gathered: false, openedPack: false };
  resetWorld();
  seededFounders = true;
  initializeServiceStation();
  initializeAutonomousNpc();
  initializeSecondSurvivor();
  initializeAdditionalWorkers();
  rebaseWorld();
  startGame();
});
document.querySelector('#continueGame')!.addEventListener('click', () => { enterImmersiveMode(); void loadGame(); });
document.querySelector('#exportSave')!.addEventListener('click', () => { void exportSave(); });
document.querySelector('#importSave')!.addEventListener('click', () => document.querySelector<HTMLInputElement>('#importSaveFile')!.click());
document.querySelector<HTMLInputElement>('#importSaveFile')!.addEventListener('change', event => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) void importSave(file);
});
document.querySelector('#exitFullscreen')!.addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen().catch(error => console.warn('Could not exit fullscreen', error));
});
document.querySelector('#pauseButton')!.addEventListener('click', togglePause);
let controlsGuideOpener: HTMLButtonElement | null = null;
function closeControlsGuide() {
  document.querySelector('#controlsGuide')!.classList.add('hidden');
  controlsGuideOpener?.focus();
  controlsGuideOpener = null;
}
for (const selector of ['#menuControls', '#pauseControls']) {
  document.querySelector<HTMLButtonElement>(selector)!.addEventListener('click', event => {
    controlsGuideOpener = event.currentTarget as HTMLButtonElement;
    document.querySelector('#controlsGuide')!.classList.remove('hidden');
    document.querySelector<HTMLButtonElement>('#closeControls')!.focus();
  });
}
document.querySelector('#closeControls')!.addEventListener('click', closeControlsGuide);
document.querySelector('#closePause')!.addEventListener('click', togglePause);
document.querySelector('#resumeGame')!.addEventListener('click', togglePause);
document.querySelector('#saveGame')!.addEventListener('click', () => saveGame(true));
document.querySelector('#skipIntroduction')!.addEventListener('click', async () => {
  onboarding.mode = 'free';
  updateObjective();
  if (await saveGame(false)) toast('Introduction skipped');
});
document.querySelector('#restartIntroduction')!.addEventListener('click', async () => {
  onboarding = { mode: 'guide', gathered: false, openedPack: false };
  updateObjective();
  if (await saveGame(false)) toast('Introduction restarted');
});
document.querySelector('#returnMenu')!.addEventListener('click', () => location.reload());
document.querySelector('#closeBuild')!.addEventListener('click', cancelBuild);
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
    toast('Route start set at your position');
  } else {
    const position = atlasPosition();
    const distance = geographicDistanceMeters(atlasMeasureStart, position);
    const estimate = distance / 1000 / 35;
    toast(`Approx. route: ${(distance / 1000).toFixed(1)} km · ${estimate.toFixed(1)} h on foot`);
    atlasMeasureStart = null;
  }
});
document.querySelector('#atlasTeleport')!.addEventListener('click', () => confirmAtlasTravel('selection'));
document.querySelector('#atlasReturn')!.addEventListener('click', () => confirmAtlasTravel('return'));
document.querySelector('#cancelTeleport')!.addEventListener('click', () => {
  atlasTravelChoice = null;
  document.querySelector('#atlasTeleportConfirm')!.classList.add('hidden');
});
document.querySelector('#confirmTeleport')!.addEventListener('click', () => { void travelFromAtlas(); });
const atlasCanvas = document.querySelector<HTMLCanvasElement>('#atlasCanvas')!;
const atlasGesture = new AtlasGesture();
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
    atlasState.centerLatitude = THREE.MathUtils.clamp(atlasState.centerLatitude + update.dy / rect.height * 180 / atlasZoom(), -90, 90);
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
document.querySelector('#inventoryButton')!.addEventListener('click', () => {
  if (paused || driving || buildMode || climbing || !document.querySelector('#npcPanel')!.classList.contains('hidden')
    || !document.querySelector('#ainoPanel')!.classList.contains('hidden')
    || !document.querySelector('#storagePanel')!.classList.contains('hidden')
    || !document.querySelector('#stationPanel')!.classList.contains('hidden')
    || !document.querySelector('#smelterPanel')!.classList.contains('hidden')) return;
  closeResourceDetails();
  releasePointerLock();
  setToolHub(false);
  refreshEquipmentPanel();
  document.querySelector('#craftPanel')!.classList.toggle('hidden');
  if (!document.querySelector('#craftPanel')!.classList.contains('hidden') && onboarding.mode === 'guide' && !onboarding.openedPack) {
    onboarding.openedPack = true;
    updateObjective();
    void saveGame(false);
  }
  clearMovement();
});
document.querySelector('#closeCraft')!.addEventListener('click', () => document.querySelector('#craftPanel')!.classList.add('hidden'));
document.querySelector('#terrainTool')!.addEventListener('click', enterTerrainTool);
document.querySelector('#paintTool')!.addEventListener('click', enterPaintTool);
document.querySelector('#terrainExit')!.addEventListener('click', exitToolModes);
document.querySelector('#roadExit')!.addEventListener('click', exitToolModes);
document.querySelector('#paintExit')!.addEventListener('click', exitToolModes);
function setToolHub(open: boolean) {
  document.querySelector('#toolHub')!.classList.toggle('hidden', !open);
  document.querySelector('#hud')!.classList.toggle('tool-hub-open', open);
  document.querySelector('#toolHubButton')!.setAttribute('aria-expanded', String(open));
  refreshStoneHandling();
}
document.querySelector('#toolHubButton')!.addEventListener('click', () => {
  if (!gameStarted || gameplayBlocked() || driving || buildMode || climbing) return;
  const open = document.querySelector('#toolHub')!.classList.contains('hidden');
  closeResourceDetails();
  releasePointerLock();
  setToolHub(open);
});
document.querySelector('#closeToolHub')!.addEventListener('click', () => setToolHub(false));
document.querySelector('#residenceButton')!.addEventListener('click', openResidencePanel);
function equipWeapon(weapon: SelectedWeapon): boolean {
  if (climbing) return false;
  if (handledStones.hand === 'right' && weapon !== 'fists') {
    toast('Move or put away the stone before equipping a tool');
    return false;
  }
  if (!canEquipTool(weapon, tools)) {
    toast(weapon === 'axe' ? 'Craft an axe in Pack first' : 'Craft a pickaxe in Pack first');
    return false;
  }
  selectedWeapon = weapon;
  animationActionTime = 0;
  gatherHintTimer = 0;
  updateWeaponControl();
  updateGatherHint(0);
  animateCharacter(player, 0, 0);
  return true;
}
function selectWeapon(weapon: SelectedWeapon) {
  if (!equipWeapon(weapon)) return;
  setToolHub(false);
  closeResourceDetails();
  toast(`${weapon === 'stones' ? 'Throwing stones' : weapon} selected`);
  void saveGame(false);
}
document.querySelectorAll<HTMLButtonElement>('[data-hub]').forEach(button => button.addEventListener('click', () => {
  const mode = button.dataset.hub!;
  if (mode === 'terrain' || mode === 'paint') setToolHub(false);
  if (mode === 'terrain') enterTerrainTool();
  else if (mode === 'paint') enterPaintTool();
  else selectWeapon(mode as SelectedWeapon);
}));
document.querySelector('#resourceToggle')!.addEventListener('click', event => {
  const toggle = event.currentTarget as HTMLButtonElement;
  const expanded = toggle.getAttribute('aria-expanded') !== 'true';
  document.querySelector('#resources')!.classList.toggle('expanded', expanded);
  toggle.setAttribute('aria-expanded', String(expanded));
});
document.querySelectorAll<HTMLButtonElement>('[data-terrain]').forEach(button => button.addEventListener('click', () => {
  terrainOperation = button.dataset.terrain as typeof terrainOperation;
  document.querySelectorAll('[data-terrain]').forEach(candidate => candidate.classList.toggle('selected', candidate === button));
  if (terrainOperation === 'slope') document.querySelector('#terrainStatus')!.textContent = 'Slope smoothing: drag to shape a ramp';
}));
document.querySelector('#terrainBrush')!.addEventListener('input', event => {
  terrainBrush = Number((event.target as HTMLInputElement).value);
  document.querySelector('#terrainStatus')!.textContent = `Brush radius ${terrainBrush}`;
});
document.querySelector('#terrainUndo')!.addEventListener('click', () => {
  const changes = terrainHistoryLimit.pop();
  if (!changes) { toast('No terrain edit to undo'); return; }
  world.undoTerrain(changes);
  refreshDroppedStoneModels(true);
  toast('Terrain edit undone');
  void saveGame(false);
});
document.querySelectorAll<HTMLButtonElement>('[data-road]').forEach(button => button.addEventListener('click', () => {
  roadKind = button.dataset.road as RoadKind;
  document.querySelectorAll('[data-road]').forEach(candidate => candidate.classList.toggle('selected', candidate === button));
}));
document.querySelectorAll<HTMLButtonElement>('[data-paint]').forEach(button => button.addEventListener('click', () => {
  paintPreset = button.dataset.paint as PaintPreset;
  paintErase = false;
  updatePaintSelection();
  setPaintPalette(false);
  document.querySelector('#paintStatus')!.textContent = `${paintColors[paintPreset].label} selected`;
}));
document.querySelector('#paintErase')!.addEventListener('click', () => {
  paintErase = true;
  updatePaintSelection();
  setPaintPalette(false);
  document.querySelector('#paintStatus')!.textContent = 'Original color selected';
});
document.querySelector('#paintPalette')!.addEventListener('click', () => {
  setPaintPalette(document.querySelector('#paintToolbar')!.classList.contains('palette-collapsed'));
});
document.querySelector('#paintUndo')!.addEventListener('click', () => {
  const previous = paintHistory.pop();
  if (!previous) { toast('No paint edit to undo'); return; }
  surfacePaint.splice(0, surfacePaint.length, ...previous.paints);
  if (previous.building && buildingRecords.includes(previous.building.record)) {
    const { record, model, color } = previous.building;
    if (color) record.paintColor = color;
    else delete record.paintColor;
    paintBuilding(model, color);
  }
  refreshConstruction();
  void saveGame(false);
});
document.querySelectorAll<HTMLButtonElement>('[data-craft]').forEach(button => button.addEventListener('click', () => {
  const tool = button.dataset.craft as Tool;
  if (tools.includes(tool)) { toast('Already crafted'); return; }
  if (handledStones.hand === 'right') { toast('Move or put away the stone before crafting a tool'); return; }
  if (!craftTool(resources, tools, tool)) { toast('Not enough resources'); return; }
  equipWeapon(tool);
  updateResources();
  toast(`${tool} crafted`);
  void saveGame(false);
}));
function refreshEquipmentPanel() {
  const backpack = document.querySelector<HTMLButtonElement>('#equipBackpack')!;
  backpack.setAttribute('aria-pressed', String(backpackEquipped));
  backpack.querySelector('small')!.textContent = backpackEquipped ? 'Worn' : 'Not worn';
  document.querySelector('#backpackStatus')!.textContent =
    `Backpack: ${backpackEquipped ? 'worn' : 'not worn'}. Carrying limit: ${carryingCapacity(backpackEquipped)} resource units. Tools and equipment use no space.`;
  document.querySelector('#torchStatus')!.textContent = !torch.crafted ? 'Torch: not crafted'
    : !torch.equipped ? 'Torch: unequipped' : torch.lit ? 'Torch: equipped and burning' : 'Torch: equipped and extinguished';
  const craft = document.querySelector<HTMLButtonElement>('#craftTorch')!;
  const equip = document.querySelector<HTMLButtonElement>('#equipTorch')!;
  const ignite = document.querySelector<HTMLButtonElement>('#igniteTorch')!;
  craft.disabled = torch.crafted;
  equip.disabled = !torch.crafted;
  ignite.disabled = !torch.equipped;
  equip.querySelector('strong')!.textContent = torch.equipped ? 'Unequip' : 'Equip';
  ignite.querySelector('strong')!.textContent = torch.lit ? 'Extinguish' : 'Ignite';
  equip.setAttribute('aria-pressed', String(torch.equipped));
  ignite.setAttribute('aria-pressed', String(torch.lit));
}
document.querySelector('#equipBackpack')!.addEventListener('click', () => {
  if (backpackEquipped && (!canRemoveBackpack(currentPack()) || packTotal() > POCKET_CAPACITY)) {
    toast(`Cannot remove backpack · Carry ${POCKET_CAPACITY} units or fewer. Deposit resources in Storage.`);
    return;
  }
  backpackEquipped = !backpackEquipped;
  setAuthoredBackpackVisible(player, backpackEquipped);
  updateResources();
  toast(backpackEquipped ? 'Backpack equipped' : 'Backpack unequipped');
  void saveGame(false);
});
document.querySelector('#craftTorch')!.addEventListener('click', () => {
  if (!craftTorch(torch, resources, mineralInventory)) { toast('Need 2 wood and 1 coal'); return; }
  updateResources();
  refreshEquipmentPanel();
  toast('Torch crafted');
  void saveGame(false);
});
document.querySelector('#equipTorch')!.addEventListener('click', () => {
  if (!torch.equipped && handledStones.hand === 'left') { toast('Move or put away the stone before equipping the torch'); return; }
  if (!toggleTorchEquipment(torch)) { toast('Craft a torch first'); return; }
  refreshEquipmentPanel();
  toast(torch.equipped ? 'Torch equipped' : 'Torch unequipped');
  void saveGame(false);
});
document.querySelector('#igniteTorch')!.addEventListener('click', () => {
  if (!toggleTorchFlame(torch)) { toast('Equip a torch first'); return; }
  refreshEquipmentPanel();
  toast(torch.lit ? 'Torch lit' : 'Torch extinguished');
  void saveGame(false);
});
function refreshSmelter() {
  const job = activeSmelter?.smelting;
  document.querySelector('#smelterStatus')!.textContent = job
    ? `Processing ${job.ore}: ${Math.ceil(job.remaining)} seconds remaining.`
    : `Ready. Iron: ${ingots.iron} · Copper: ${ingots.copper} · Glass: ${ingots.glass}`;
}
document.querySelector('#closeSmelter')!.addEventListener('click', () => document.querySelector('#smelterPanel')!.classList.add('hidden'));
document.querySelectorAll<HTMLButtonElement>('[data-smelt]').forEach(button => button.addEventListener('click', () => {
  if (!activeSmelter) return;
  if (activeSmelter.smelting) { toast('Smelter is busy'); return; }
  const job = startSmelting(mineralInventory, activeSmelter.smelting, button.dataset.smelt as SmeltableOre);
  if (!job) { toast('Need 2 material and 1 coal'); return; }
  activeSmelter.smelting = job;
  updateResources();
  refreshSmelter();
  toast('Smelting started');
  void saveGame(false);
}));
document.querySelector('#forgePickaxe')!.addEventListener('click', () => {
  if (ironPickaxe) { toast('Iron pickaxe already forged'); return; }
  if (!tools.includes('pickaxe')) { toast('Craft a basic pickaxe first'); return; }
  if (ingots.iron < 2 || resources.wood < 2) { toast('Need 2 iron ingots and 2 wood'); return; }
  ingots.iron -= 2;
  resources.wood -= 2;
  ironPickaxe = true;
  updateResources();
  refreshSmelter();
  toast('Iron pickaxe forged');
  void saveGame(false);
});
document.querySelector('#npcRecruit')!.addEventListener('click', async () => {
  npcState.recruited = true;
  refreshNpcPanel();
  updateObjective();
  if (await saveGame(false)) toast('Taru joined your settlement');
});
document.querySelectorAll<HTMLButtonElement>('[data-job]').forEach(button => button.addEventListener('click', () => {
  if (!npcState.recruited) { toast('Recruit Taru first'); return; }
  npcState.job = button.dataset.job as NpcJob;
  refreshNpcPanel();
  updateObjective();
}));
document.querySelector('#closeNpc')!.addEventListener('click', () => document.querySelector('#npcPanel')!.classList.add('hidden'));
document.querySelector('#closeAino')!.addEventListener('click', () => document.querySelector('#ainoPanel')!.classList.add('hidden'));

function workerEntries(): Array<{ actor: THREE.Group; state: WorkerState; runtime: WorkerRuntime }> {
  return population;
}

function selectedWorkerEntry() {
  return workerEntries().find(entry => entry.state.id === selectedWorker);
}

function currentResidenceIndex() {
  if (!residenceIndex || residenceIndexRevision !== constructionRevision) {
    residenceIndex = indexResidentialShelter(structures);
    residenceIndexRevision = constructionRevision;
  }
  return residenceIndex;
}

function currentResidence() {
  const indexed = currentResidenceIndex();
  return indexed.status === 'ready'
    ? inspectIndexedResidenceOwnership(indexed.index, player.position) : indexed;
}

interface ResidencePerson {
  recipient: HomeRecipient;
  actor: THREE.Group;
  name: string;
  setTrust: (value: number) => void;
}

function residencePerson(id: string): ResidencePerson | undefined {
  if (id === 'taru') return {
    recipient: { id: 'taru' as const, trust: npcState.trust }, actor: npc, name: 'Taru',
    setTrust: (value: number) => { npcState.trust = value; },
  };
  const entry = workerEntries().find(candidate => candidate.state.id === id);
  return entry ? {
    recipient: { ...entry.state }, actor: entry.actor, name: workerDisplayName(entry.state),
    setTrust: (value: number) => { entry.state.trust = value; },
  } : undefined;
}

function residencePersonPosition(person: ResidencePerson) {
  const position = person.actor.position;
  return person.recipient.id === 'taru'
    ? { x: position.x, y: floorSurface(structures, position.x, position.z, position.y, position.y), z: position.z }
    : position;
}

function residenceOwnerName(owner: StructureOwner) {
  if (owner === 'player') return characterName;
  if (owner === 'vacant') return 'Vacant';
  return residencePerson(owner)?.name ?? owner;
}

function refreshResidenceMarkers() {
  residenceMarkerPosition = { x: player.position.x, z: player.position.z };
  if (!structures.some(piece => piece.owner !== undefined)) { residenceMarkers.clear(); return; }
  const indexed = currentResidenceIndex();
  if (indexed.status !== 'ready') { residenceMarkers.clear(); return; }
  try {
    residenceMarkers.refresh(indexed.index, player.position,
      owner => owner === 'vacant' ? 'VACANT / VAPAA' : residenceOwnerName(owner));
  } catch (error) {
    console.error('Could not render home ownership markers', error);
    toast('Home markers could not be displayed');
  }
}

function propagateNearbyOwnership(
  piece: StructuralPiece, indexed = currentResidenceIndex(), inspectedFloors?: Set<string>,
) {
  if (indexed.status !== 'ready') return false;
  const positions = isEdgePiece(piece.kind)
    ? piece.rotation === 0
      ? [{ x: piece.x, z: piece.z - 1 }, { x: piece.x, z: piece.z + 1 }]
      : [{ x: piece.x - 1, z: piece.z }, { x: piece.x + 1, z: piece.z }]
    : [{ x: piece.x, z: piece.z }];
  const heights = piece.kind === 'hatch' ? [piece.y - FLOOR_HEIGHT, piece.y, piece.y + FLOOR_HEIGHT]
    : isFloorPiece(piece.kind) ? [piece.y - FLOOR_HEIGHT, piece.y] : [piece.y];
  let changed = false;
  let hasOwner: boolean | undefined;
  for (const position of positions) for (const height of heights) {
    const floor = indexed.index.surfaces.get(`${position.x},${position.z}`)?.find(candidate =>
      isFloorPiece(candidate.kind) && Math.abs(candidate.y - height) < 0.05);
    if (floor && inspectedFloors?.has(floor.id)) continue;
    hasOwner ??= structures.some(candidate => candidate.owner !== undefined);
    if (!hasOwner) return false;
    const found = inspectIndexedResidenceOwnership(indexed.index, { ...position, y: height + 0.18 });
    if (found.status !== 'complete') continue;
    for (const id of found.residence.floorIds) {
      inspectedFloors?.add(id);
      const floor = indexed.index.byId.get(id)!;
      if (found.owner !== null && floor.owner !== found.owner) { floor.owner = found.owner; changed = true; }
    }
  }
  return changed;
}

function refreshResidencePanel() {
  const found = currentResidence();
  const status = document.querySelector('#residenceStatus')!;
  const security = document.querySelector('#residenceSecurity')!;
  const occupants = document.querySelector('#residenceOccupants')!;
  const claim = document.querySelector<HTMLButtonElement>('#claimResidence')!;
  const gifts = document.querySelector('#residenceGifts')!;
  gifts.replaceChildren();
  claim.classList.add('hidden');
  security.textContent = '';
  occupants.textContent = '';
  if (found.status !== 'complete') {
    status.textContent = found.status === 'conflict' ? 'This home has conflicting owners'
      : found.status === 'unavailable' ? 'Home cannot be checked safely'
        : 'A complete floor, walls and roof are required; door and window frames need inserts';
    return;
  }
  status.textContent = found.owner === null ? 'Owner: Unclaimed' : `Owner: ${residenceOwnerName(found.owner)}`;
  security.textContent = found.residence.secure ? 'Shell: Closed' : 'Shell: An exterior door or hatch is open';
  claim.classList.toggle('hidden', found.owner !== null && found.owner !== 'vacant');
  claim.disabled = residenceSaveBarrier !== null;
  if (found.owner !== 'player') return;
  const indexed = currentResidenceIndex();
  if (indexed.status !== 'ready') return;
  const floorIds = new Set(found.residence.floorIds);
  const people = ['taru', ...workerEntries().map(entry => entry.state.id)]
    .map(residencePerson).filter((person): person is ResidencePerson => Boolean(person));
  for (const person of people) {
    const room = inspectIndexedResidentialShelter(indexed.index, residencePersonPosition(person));
    if (room.status !== 'complete' || !room.residence.floorIds.some(id => floorIds.has(id))) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.dataset.recipient = person.recipient.id;
    button.textContent = `GIVE HOME TO ${person.name.toUpperCase()}`;
    button.disabled = residenceSaveBarrier !== null
      || (person.recipient.health ?? 100) <= 0 || (person.recipient.grudgeSeconds ?? 0) > 0;
    if (button.disabled && !residenceSaveBarrier) button.title = 'This survivor cannot accept the home';
    gifts.append(button);
  }
  occupants.textContent = gifts.childElementCount ? 'Give this home to a survivor inside'
    : 'Bring a survivor inside to give them this home';
}

function openResidencePanel() {
  if (!gameStarted || gameplayBlocked() || driving || buildMode || climbing || toolMode !== 'normal') return;
  if (prone || proneBlend >= 0.05) { toast('Stand up first'); return; }
  setToolHub(false);
  releasePointerLock();
  clearMovement();
  refreshResidencePanel();
  document.querySelector('#residencePanel')!.classList.remove('hidden');
  document.querySelector<HTMLButtonElement>('#closeResidence')!.focus();
}

document.querySelector('#closeResidence')!.addEventListener('click', () =>
  document.querySelector('#residencePanel')!.classList.add('hidden'));

async function saveResidenceChange(
  proposed: StructuralPiece[], person?: ResidencePerson,
) {
  if (residenceSaveBarrier) return false;
  const livePieces = new Map(structures.map(piece => [piece.id, piece]));
  const changed = proposed.filter(piece => piece.owner !== livePieces.get(piece.id)?.owner);
  if (!changed.length) {
    console.error('Residence change has no affected floors');
    toast('Home could not be changed');
    return false;
  }
  const trust = person?.recipient.trust;
  let release!: () => void;
  residenceSaveBarrier = new Promise<void>(resolve => { release = resolve; });
  try {
    refreshResidencePanel();
    const saved = await saveGame(false, snapshot => {
      const savedPieces = new Map((snapshot.structures ?? []).map(piece => [piece.id, piece]));
      for (const piece of changed) {
        const target = savedPieces.get(piece.id);
        if (!target) throw new Error('Residence floor is missing from save snapshot');
        target.owner = piece.owner;
      }
      if (person && trust !== undefined) {
        const target = person.recipient.id === 'taru' ? snapshot.npcState
          : person.recipient.id === 'aino' ? snapshot.autonomousNpc
            : person.recipient.id === 'leena' ? snapshot.secondSurvivor
              : snapshot.additionalWorkers?.find(worker => worker.id === person.recipient.id);
        if (!target) throw new Error('Residence recipient is missing from save snapshot');
        target.trust = trust;
      }
    });
    if (!saved) return false;
    for (const piece of changed) livePieces.get(piece.id)!.owner = piece.owner;
    if (person && trust !== undefined) person.setTrust(trust);
    refreshResidenceMarkers();
    return true;
  } finally {
    residenceSaveBarrier = null;
    release();
    refreshResidencePanel();
  }
}

document.querySelector('#claimResidence')!.addEventListener('click', async () => {
  if (residenceSaveBarrier) return;
  const proposed = structures.map(piece => ({ ...piece }));
  const result = claimResidence(proposed, player.position);
  if (result.status !== 'claimed') { refreshResidencePanel(); return; }
  if (await saveResidenceChange(proposed)) toast('Home claimed');
});

document.querySelector('#residenceGifts')!.addEventListener('click', async event => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-recipient]') : null;
  if (!button || button.disabled || residenceSaveBarrier) return;
  const person = residencePerson(button.dataset.recipient ?? '');
  if (!person) { toast('This survivor is no longer available'); return; }
  const proposed = structures.map(piece => ({ ...piece }));
  const result = giftResidence(proposed, player.position, person.recipient, residencePersonPosition(person));
  if (result.status !== 'gifted') { refreshResidencePanel(); toast('This survivor cannot accept the home'); return; }
  if (await saveResidenceChange(proposed, person)) toast('Home given to survivor');
});

function nearestWorker() {
  return workerEntries().map(entry => ({ entry, distance: worldDistance(entry.actor.position, player.position) }))
    .filter(candidate => candidate.distance < 3)
    .sort((a, b) => a.distance - b.distance)[0]?.entry;
}

function refreshAinoPanel() {
  const state = selectedWorkerEntry()?.state;
  if (!state) return;
  const name = workerDisplayName(state);
  const messages = {
    resting: `${name} is resting`, waiting: `${name} is waiting`, gathering: `${name} is gathering stone`, scouting: `${name} is exploring`,
    delivering: `${name} is carrying stone to storage`, eating: `${name} is looking for food`,
    drinking: `${name} is looking for water`, following: `${name} is following you`,
  } as const;
  const dead = (state.health ?? 100) <= 0;
  const angry = (state.grudgeSeconds ?? 0) > 0;
  document.querySelector('#ainoTitle')!.textContent = `${name.toUpperCase()} · SURVIVOR`;
  document.querySelector('#closeAino')!.setAttribute('aria-label', `Close ${name} menu`);
  document.querySelector('#ainoRecruit')!.textContent = `RECRUIT ${name.toUpperCase()}`;
  document.querySelector('#ainoLoot')!.textContent = `TAKE ${name.toUpperCase()}'S STONE`;
  document.querySelector('#ainoLootFood')!.textContent = `TAKE ${name.toUpperCase()}'S FOOD`;
  document.querySelector('#ainoStatus')!.textContent = dead ? `${name} has died`
    : angry ? `${name} remembers your attack and refuses to join` : messages[state.activity];
  const details = document.querySelector('#workerDetails')!;
  details.classList.remove('hidden');
  details.textContent = `${name} · ${state.activity} · fullness ${Math.round(state.hunger)} · hydration ${Math.round(state.thirst ?? 100)} · stone ${state.carrying} · food ${state.inventory?.food ?? 0} · water ${state.inventory?.water ?? 0} · health ${Math.round(state.health ?? 100)}`;
  document.querySelector('#workerTrust')!.textContent = `Trust: ${Math.round(state.trust ?? DEFAULT_TRUST)}`;
  const personality = workerIdentity(state)?.personality;
  const description = document.querySelector('#workerPersonality')!;
  description.classList.toggle('hidden', !personality);
  description.textContent = personality === 'prepared' ? 'Prepared: normally seeks food and water below 60'
    : personality === 'patient' ? 'Patient: normally seeks food and water below 50' : '';
  (document.querySelector('#ainoRecruit') as HTMLButtonElement).disabled = dead || angry || state.order !== undefined;
  document.querySelectorAll<HTMLButtonElement>('[data-aino-order]').forEach(button => {
    button.disabled = dead || angry || state.order === undefined;
    button.setAttribute('aria-pressed', String(button.dataset.ainoOrder === state.order));
  });
  document.querySelector('#ainoLoot')!.classList.toggle('hidden', !dead || state.carrying === 0);
  document.querySelector('#ainoLootFood')!.classList.toggle('hidden', !dead || !state.inventory?.food);
  document.querySelector('#ainoLootWater')!.classList.toggle('hidden', !dead || !state.inventory?.water);
  const giveWater = document.querySelector<HTMLButtonElement>('#ainoGiveWater')!;
  giveWater.classList.toggle('hidden', dead);
  giveWater.disabled = angry || resources.water < 1 || (state.inventory?.water ?? 0) >= 2;
}

document.querySelector('#ainoRecruit')!.addEventListener('click', async () => {
  const state = selectedWorkerEntry()?.state;
  if (!state) return;
  const name = workerDisplayName(state);
  if (!recruitAutonomousNpc(state)) {
    toast((state.grudgeSeconds ?? 0) > 0
      ? `${name} remembers your attack and refuses to join` : `${name} is too hungry to join`);
    return;
  }
  refreshAinoPanel();
  if (await saveGame(false)) toast(`${name} joined your settlement`);
});
document.querySelectorAll<HTMLButtonElement>('[data-aino-order]').forEach(button => button.addEventListener('click', async () => {
  const entry = selectedWorkerEntry();
  if (!entry || entry.state.order === undefined || (entry.state.health ?? 100) <= 0
    || (entry.state.grudgeSeconds ?? 0) > 0) return;
  entry.state.order = button.dataset.ainoOrder as AutonomousOrder;
  entry.runtime.blockedTime = 0;
  refreshAinoPanel();
  await saveGame(false);
}));
document.querySelector('#ainoLoot')!.addEventListener('click', async () => {
  const state = selectedWorkerEntry()?.state;
  if (!state || (state.health ?? 100) > 0 || !state.carrying || !packCanCollect(state.carrying)) return;
  resources.stone += state.carrying;
  state.carrying = 0;
  updateResources();
  refreshAinoPanel();
  if (await saveGame(false)) toast(`${workerDisplayName(state)}'s stone recovered`);
});
document.querySelector('#ainoLootFood')!.addEventListener('click', async () => {
  const state = selectedWorkerEntry()?.state;
  const food = state?.inventory?.food ?? 0;
  if (!state || (state.health ?? 100) > 0 || !food || !packCanCollect(food)) return;
  resources.food += food;
  state.inventory!.food = 0;
  updateResources();
  refreshAinoPanel();
  if (await saveGame(false)) toast(`${workerDisplayName(state)}'s food recovered`);
});
document.querySelector('#ainoGiveWater')!.addEventListener('click', async () => {
  const state = selectedWorkerEntry()?.state;
  if (!state || (state.health ?? 100) <= 0 || (state.grudgeSeconds ?? 0) > 0
    || resources.water < 1 || (state.inventory?.water ?? 0) >= 2) return;
  resources.water--;
  state.inventory ??= { food: 0 };
  state.inventory.water = (state.inventory.water ?? 0) + 1;
  updateResources();
  refreshAinoPanel();
  if (await saveGame(false)) toast('Water given to survivor');
});
document.querySelector('#ainoLootWater')!.addEventListener('click', async () => {
  const state = selectedWorkerEntry()?.state;
  const water = state?.inventory?.water ?? 0;
  if (!state || (state.health ?? 100) > 0 || !water || !packCanCollect(water)) return;
  resources.water += water;
  state.inventory!.water = 0;
  updateResources();
  refreshAinoPanel();
  if (await saveGame(false)) toast('Survivor water recovered');
});

function refreshNpcPanel() {
  const cargo = npcState.carrying ? `Carrying ${npcDeliveryAmount()} ${npcState.carrying}. ${deliveryStorageIndex() < 0
    ? 'No Storage has room for my delivery. I will keep it and deliver when space is available.'
    : 'Storage has room for my delivery.'}` : 'Build storage for deliveries.';
  const status = npcState.recruited
    ? `Assigned: ${npcState.job}. ${cargo}`
    : 'A friendly survivor. Recruit Taru to assign a gathering task.';
  const element = document.querySelector('#npcStatus')!;
  if (element.textContent !== status) element.textContent = status;
  document.querySelector('#npcStationHint')!.textContent = !serviceStation ? ''
    : serviceStation.part === 'installed' ? 'The water point is working. Its supply is limited, so we should also gather food and water.'
      : serviceStation.part === 'carried' ? 'You have the repair part. I can gather wood and stone for Storage; take 4 wood and 2 stone to the station.'
        : 'There is an old service station near camp. I can gather wood and stone for Storage; take them to the station with its repair part.';
  (document.querySelector('#npcRecruit') as HTMLButtonElement).disabled = npcState.recruited;
  document.querySelector('#npcTrust')!.textContent = `Trust: ${Math.round(npcState.trust ?? DEFAULT_TRUST)}`;
}

const catalog: Array<{ kind: BuildKind; name: string; cost: Partial<Resources>; icon: string }> = [
  { kind: 'floor', name: 'Wood floor', cost: pieceCosts.floor, icon: '▦' },
  { kind: 'stoneFloor', name: 'Stone floor', cost: pieceCosts.stoneFloor, icon: '▦' },
  { kind: 'wall', name: 'Wood wall', cost: pieceCosts.wall, icon: '▤' },
  { kind: 'stoneWall', name: 'Stone wall', cost: pieceCosts.stoneWall, icon: '▤' },
  { kind: 'halfWall', name: 'Wood half wall', cost: pieceCosts.halfWall, icon: '▤' },
  { kind: 'porchRailing', name: 'Porch railing', cost: pieceCosts.porchRailing, icon: '⊓' },
  { kind: 'woodFenceLow', name: 'Low wood fence', cost: pieceCosts.woodFenceLow, icon: '▥' },
  { kind: 'woodFence', name: 'Tall wood fence', cost: pieceCosts.woodFence, icon: '▥' },
  { kind: 'metalFenceLow', name: 'Low metal fence', cost: pieceCosts.metalFenceLow, icon: '▥' },
  { kind: 'metalFence', name: 'Tall metal fence', cost: pieceCosts.metalFence, icon: '▥' },
  { kind: 'stoneBarrierLow', name: 'Low stone boundary', cost: pieceCosts.stoneBarrierLow, icon: '▤' },
  { kind: 'stoneBarrier', name: 'Tall stone boundary', cost: pieceCosts.stoneBarrier, icon: '▤' },
  { kind: 'doorframe', name: 'Door frame', cost: pieceCosts.doorframe, icon: '⊓' },
  { kind: 'door', name: 'Wood door', cost: pieceCosts.door, icon: '▯' },
  { kind: 'windowframe', name: 'Window frame', cost: pieceCosts.windowframe, icon: '⊞' },
  { kind: 'window', name: 'Glass window', cost: pieceCosts.window, icon: '◫' },
  { kind: 'roof', name: 'Wood roof', cost: pieceCosts.roof, icon: '▱' },
  { kind: 'stairs', name: 'Wood stairs', cost: pieceCosts.stairs, icon: '◢' },
  { kind: 'hatch', name: 'Wood hatch', cost: pieceCosts.hatch, icon: '▣' },
  { kind: 'woodLadder', name: 'Wood ladder', cost: pieceCosts.woodLadder, icon: '♯' },
  { kind: 'metalLadder', name: 'Metal ladder', cost: pieceCosts.metalLadder, icon: '♯' },
  { kind: 'shelter', name: 'Shelter', cost: buildingCosts.shelter, icon: '⌂' },
  { kind: 'storage', name: 'Storage', cost: buildingCosts.storage, icon: '▣' },
  { kind: 'lamp', name: 'Lamp', cost: buildingCosts.lamp, icon: '◉' },
  { kind: 'generator', name: 'Generator', cost: buildingCosts.generator, icon: '⚙' },
  { kind: 'turbine', name: 'Wind Turbine', cost: buildingCosts.turbine, icon: '✣' },
  { kind: 'battery', name: 'Battery', cost: buildingCosts.battery, icon: '▰' },
  { kind: 'cable', name: 'Cable post', cost: buildingCosts.cable, icon: '⌁' },
  { kind: 'smelter', name: 'Smelter', cost: buildingCosts.smelter, icon: '♨' },
  { kind: 'torchpost', name: 'Wooden Torch Post', cost: buildingCosts.torchpost, icon: '♨' },
];
const catalogPaths: Record<BuildKind, string> = {
  floor: 'floors', stoneFloor: 'floors', hatch: 'floors',
  wall: 'walls', stoneWall: 'walls', halfWall: 'walls', porchRailing: 'walls',
  doorframe: 'doors', door: 'doors', windowframe: 'windows', window: 'windows',
  roof: 'roofs', stairs: 'stairs', woodLadder: 'stairs', metalLadder: 'stairs',
  woodFenceLow: 'fences/wood', woodFence: 'fences/wood',
  metalFenceLow: 'fences/metal', metalFence: 'fences/metal',
  stoneBarrierLow: 'fences/stone', stoneBarrier: 'fences/stone',
  lamp: 'lights', torchpost: 'lights', shelter: 'facilities', storage: 'facilities',
  smelter: 'facilities', generator: 'power', turbine: 'power', battery: 'power', cable: 'power',
};
const catalogCategories: Array<{ path: string; label: string }> = [
  { path: 'floors', label: 'Floors' }, { path: 'walls', label: 'Walls' },
  { path: 'windows', label: 'Windows' }, { path: 'doors', label: 'Doors' },
  { path: 'roofs', label: 'Roofs' }, { path: 'stairs', label: 'Stairs and ladders' },
  { path: 'fences', label: 'Fences and boundaries' }, { path: 'fences/wood', label: 'Wood' },
  { path: 'fences/metal', label: 'Metal' }, { path: 'fences/stone', label: 'Stone' },
  { path: 'lights', label: 'Lights' }, { path: 'facilities', label: 'Facilities' },
  { path: 'power', label: 'Power' }, { path: 'roads', label: 'Roads and paving' },
];
const buildCatalog = document.querySelector('#buildCatalog')!;
const buildBack = document.querySelector<HTMLButtonElement>('#buildBack')!;
let catalogPath = '';
function showCatalogPath(path: string, focus = false) {
  catalogPath = path;
  buildBack.classList.toggle('hidden', !path);
  buildCatalog.querySelectorAll<HTMLButtonElement>('[data-build-category]').forEach(button => {
    const category = button.dataset.buildCategory!;
    const parent = category.includes('/') ? category.slice(0, category.lastIndexOf('/')) : '';
    button.classList.toggle('hidden', parent !== path);
  });
  buildCatalog.querySelectorAll<HTMLButtonElement>('[data-menu-path]').forEach(button => {
    button.classList.toggle('hidden', button.dataset.menuPath !== path);
  });
  document.querySelector('#buildPanel')!.scrollTop = 0;
  if (focus) (buildCatalog.querySelector<HTMLButtonElement>('button:not(.hidden)') ?? buildBack).focus();
}
catalogCategories.forEach(category => {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.buildCategory = category.path;
  button.textContent = category.label;
  button.addEventListener('click', () => showCatalogPath(category.path, true));
  buildCatalog.append(button);
});
catalog.forEach(item => {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.building = item.kind;
  button.dataset.menuPath = catalogPaths[item.kind];
  const iron = isPieceKind(item.kind) ? pieceIronCost(item.kind) : 0;
  button.innerHTML = `<span>${item.icon}</span><strong>${item.name}</strong><small>${item.cost.wood ? `${item.cost.wood} wood ` : ''}${item.cost.stone ? `${item.cost.stone} stone ` : ''}${item.kind === 'window' ? '1 glass' : ''}${iron ? `${iron} iron ingots` : ''}</small>`;
  button.addEventListener('click', () => selectBuild(item.kind));
  buildCatalog.append(button);
});
const roadEntry = document.createElement('button');
roadEntry.type = 'button';
roadEntry.dataset.menuPath = 'roads';
roadEntry.dataset.buildRoad = '';
roadEntry.textContent = 'Road and paving tool';
roadEntry.addEventListener('click', () => { cancelBuild(); enterRoadTool(); });
buildCatalog.append(roadEntry);
buildBack.addEventListener('click', () => showCatalogPath(catalogPath.includes('/')
  ? catalogPath.slice(0, catalogPath.lastIndexOf('/')) : '', true));
showCatalogPath('');

function resetWorld() {
  effects.reset();
  footprints.reset();
  constructionStages.clear();
  exitToolModes();
  scene.remove(world.group);
  world.dispose();
  world = new World(seed, renderDistance, foliageAlphaCoverage);
  world.setVegetationQuality(graphicsQuality);
  scene.add(world.group);
  heldStoneMesh.removeFromParent();
  scene.remove(player);
  scene.remove(npc);
  if (autonomousNpc) {
    scene.remove(autonomousNpc);
    disposeCharacter(autonomousNpc);
  }
  autonomousNpc = null;
  autonomousNpcState = null;
  if (secondSurvivor) {
    scene.remove(secondSurvivor);
    disposeCharacter(secondSurvivor);
  }
  secondSurvivor = null;
  secondSurvivorState = null;
  for (const entry of population) {
    if (entry.state.id === 'aino' || entry.state.id === 'leena') continue;
    scene.remove(entry.actor);
    disposeCharacter(entry.actor);
  }
  population.length = 0;
  pendingAdditionalWorkers = [];
  seededFounders = false;
  additionalSpawnRetry = 0;
  replacementRetry = 0;
  replacementSaveTimer = 0;
  ainoRuntime = newWorkerRuntime();
  secondRuntime = newWorkerRuntime();
  disposeCharacter(player);
  disposeCharacter(npc);
  npc = createCharacter(taruAppearance(npcAppearanceSeed), { highBun: true });
  useAuthoredCharacter(npc, taruAppearance(npcAppearanceSeed), false, true);
  scene.add(npc);
  buildings.forEach((building, index) => {
    scene.remove(building);
    if (buildingRecords[index]?.kind !== 'torchpost' && buildingRecords[index]?.kind !== 'storage') return;
    building.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose());
    });
  });
  buildings.length = 0;
  buildingRecords.length = 0;
  visiblePostLights = [];
  postLightTimer = 0;
  storageVisualTimer = 0;
  postLights.forEach(light => { light.intensity = 0; });
  structures.length = 0;
  structureCollisionDirty = true;
  pendingRoofs.clear();
  roads.splice(0, roads.length);
  surfacePaint.splice(0, surfacePaint.length);
  paintHistory.length = 0;
  paintGesture = null;
  atlasState.explored.splice(0, atlasState.explored.length);
  atlasState.markers.splice(0, atlasState.markers.length);
  atlasState.zoom = 1;
  atlasState.centerLatitude = 0;
  atlasState.centerLongitude = 0;
  atlasState.level = 'world';
  delete atlasState.detailZoom;
  delete atlasState.returnPosition;
  refreshRoads();
  refreshConstruction();
  autoRoof = true;
  roofStyle = newGameRoofStyle;
  roofAxis = 'auto';
  (document.querySelector('#autoRoof') as HTMLInputElement).checked = true;
  (document.querySelector('#roofStyle') as HTMLSelectElement).value = roofStyle;
  (document.querySelector('#roofAxis') as HTMLSelectElement).value = roofAxis;
  refreshConstruction();
  updatePowerLines();
  enemies.forEach(enemy => { scene.remove(enemy); disposeCharacter(enemy); });
  enemies.length = 0;
  enemyProjectiles.forEach(projectile => scene.remove(projectile.mesh));
  enemyProjectiles.length = 0;
  thrownStones.forEach(projectile => scene.remove(projectile.mesh));
  thrownStones.length = 0;
  lastStoneImpact = null;
  spawnCooldown = 0;
  enemyHitCooldown = 0;
  attackCooldown = 0;
  pendingMelee = null;
  Object.assign(resources, { wood: 0, stone: 0, food: 3, water: 3 });
  Object.assign(needs, initialNeeds());
  Object.assign(rest, { stillSeconds: 0, healingCredit: 0 });
  restSaveTimer = 0;
  restWasHealing = false;
  restMessage = '';
  document.querySelector('#restStatus')!.classList.add('hidden');
  needsDisplayTimer = 0;
  serviceStation = null;
  if (stationModel) {
    scene.remove(stationModel);
    disposeServiceStationModel(stationModel);
    stationModel = null;
  }
  closeStation();
  Object.assign(mineralInventory, emptyMinerals());
  Object.assign(ingots, { iron: 0, copper: 0, glass: 0 });
  ironPickaxe = false;
  activeSmelter = null;
  closeStorage();
  document.querySelector('#smelterPanel')!.classList.add('hidden');
  closeStorage();
  tools.length = 0;
  Object.assign(torch, { crafted: false, equipped: false, lit: false });
  backpackEquipped = true;
  stones = 0;
  handledStones.hand = null;
  handledStones.dropped.length = 0;
  droppedStoneGroup.clear();
  droppedStoneModels.clear();
  stoneTargetMarker.visible = false;
  selectedWeapon = 'fists';
  Object.assign(npcState, { recruited: false, job: 'idle', carrying: null, carryingAmount: undefined, trust: undefined });
  health = 100;
  const spawn = safeSpawn(seed)!;
  resetWildlife(createWildlife(seed, spawn));
  npc.position.set(spawn.x - 4, world.heightAt(spawn.x - 4, spawn.z - 3), spawn.z - 3);
  npcGeographic = planetPositionToGeographic(npc.position.x, npc.position.z, npc.position.y);
  vehicle.position.set(spawn.x + 8, world.heightAt(spawn.x + 8, spawn.z - 1), spawn.z - 1);
  vehicle.rotation.y = 0;
  vehicleGeographic = planetPositionToGeographic(vehicle.position.x, vehicle.position.z, vehicle.position.y);
  prone = false;
  pronePending = false;
  proneBlend = 0;
  proneSlope = 0;
  lastJumpPress = -Infinity;
  swimming = false;
  grounded = true;
  playerVerticalVelocity = 0;
  climbing = null;
  swimmingBlend = 0;
  Object.assign(divingState, { diving: false, air: MAX_AIR_SECONDS });
  surfacing = false;
  diveStartTime = 0;
  airSaveTimer = 0;
  setJumpLabel();
  player = createPlayer(appearance);
  useAuthoredCharacter(player, appearance, true);
  handTorch = createHandTorch();
  attachHandTorch(player, handTorch.group);
  player.position.set(spawn.x, world.heightAt(spawn.x, spawn.z), spawn.z);
  playerGeographic = planetPositionToGeographic(player.position.x, player.position.z, player.position.y);
  player.rotation.y = Math.PI + cameraAngle;
  scene.add(player);
  cameraReady = false;
  driving = false;
  vehicleSpeed = 0;
  roverSteeringYaw = 0;
  updateRoverVisual(0, 0, 0, true);
  document.querySelector('#hud')!.classList.remove('driving');
  document.querySelector('#vehicleIndicator')!.classList.add('hidden');
  updateResources();
  updateObjective();
  day = 1;
  gameMinutes = 360;
}

function initializeServiceStation(saved?: ServiceStation) {
  if (saved) {
    serviceStation = { ...saved };
  } else {
    const spawn = safeSpawn(seed)!;
    world.setRenderDistance(2);
    world.updateChunks(spawn.x, spawn.z, true);
    const size = world.size;
    const cx = Math.floor(spawn.x / size);
    const cz = Math.floor(spawn.z / size);
    const margin = STATION_RADIUS + 1;
    const nearby = [
      ...buildingRecords.map(record => ({ ...record, radius: buildingRadius(record.kind) })),
      ...structures.map(piece => ({ x: piece.x, z: piece.z, radius: 1.5 })),
      ...roads.map(road => ({ x: road.x, z: road.z, radius: 1.5 })),
      ...[player.position, npc.position, vehicle.position].map(position => ({ x: position.x, z: position.z, radius: 1 })),
    ].map(item => ({ ...nearestPlanetPosition(item.x, item.z, spawn.x, spawn.z), radius: item.radius }))
      .filter(item => Math.hypot(item.x - spawn.x, item.z - spawn.z) < 100 + item.radius);
    const pathBuildings = buildingRecords.map(record => ({ ...record,
      ...nearestPlanetPosition(record.x, record.z, spawn.x, spawn.z) }))
      .filter(record => Math.hypot(record.x - spawn.x, record.z - spawn.z) < 100);
    const pathPieces = structures.map(piece => ({ ...piece,
      ...nearestPlanetPosition(piece.x, piece.z, spawn.x, spawn.z) }))
      .filter(piece => Math.hypot(piece.x - spawn.x, piece.z - spawn.z) < 100);
    const search = (searchRadius: number, maxRadius: number) =>
      findServiceSite(seed, spawn, (x, z) => world.heightAt(x, z), (x, z) =>
        x - margin < (cx - searchRadius) * size || x + margin >= (cx + searchRadius + 1) * size
        || z - margin < (cz - searchRadius) * size || z + margin >= (cz + searchRadius + 1) * size
        || nearby.some(item => Math.hypot(item.x - x, item.z - z) < margin + item.radius)
        || Boolean(world.findNearest(x, z, STATION_RADIUS) || world.findNearestDeposit(x, z, STATION_RADIUS)), maxRadius,
      (x, z, height) => pathBuildings.some(building => Math.hypot(x - building.x, z - building.z)
        < (building.kind === 'shelter' ? 2 : building.kind === 'storage' ? 1.6 : 1))
        || pathPieces.some(piece => pieceBlocks(piece, x, height, z)));
    let site = search(2, 44);
    if (!site) {
      world.setRenderDistance(3);
      world.updateChunks(spawn.x, spawn.z, true);
      site = search(3, 84);
    }
    if (site) serviceStation = createServiceStation(site);
    else {
      console.warn('No unobstructed dry service-station site found for this world');
      toast('No safe service station site found in this world');
    }
    world.setRenderDistance(renderDistance);
    world.updateChunks(player.position.x, player.position.z, true);
  }
  if (!serviceStation) return;
  stationModel = createServiceStationModel();
  scene.add(stationModel);
  projectServiceStation();
}

function projectServiceStation() {
  if (!serviceStation || !stationModel) return;
  const point = nearestPlanetPosition(serviceStation.x, serviceStation.z, player.position.x, player.position.z);
  stationModel.visible = planetDistanceMeters(serviceStation, player.position) < renderDistance * world.size + 18;
  if (!stationModel.visible) return;
  stationModel.position.set(point.x, world.heightAt(point.x, point.z), point.z);
  stationModel.scale.z = planetCoordinates(serviceStation.x, serviceStation.z).reflected
    === planetCoordinates(point.x, point.z).reflected ? 1 : -1;
  for (const kind of ['fern', 'shrub'] as const) {
    if (stationModel.getObjectByName(`station-${kind}`)) continue;
    const visual = world.copyGroundCoverVisual(kind);
    if (visual) installStationGrowth(stationModel, kind, visual,
      (x, z) => world.heightAt(point.x + x, point.z + z * stationModel!.scale.z) - stationModel!.position.y);
  }
  const inside = Math.abs(player.position.x - point.x) < 2.5 && Math.abs(player.position.z - point.z) < 2.7;
  const dx = cameraGlobalPosition.x - player.position.x;
  const dz = (cameraGlobalPosition.z - player.position.z) * stationModel.scale.z;
  const walls = stationModel.userData.stationWalls as Record<string, THREE.MeshStandardMaterial[]>;
  for (const [side, surfaces] of Object.entries(walls)) {
    const fade = inside && (side === 'front' ? dz > Math.abs(dx) * 0.5
      : side === 'back' ? -dz > Math.abs(dx) * 0.5
        : side === 'left' ? -dx > Math.abs(dz) * 0.5 : dx > Math.abs(dz) * 0.5);
    for (const material of surfaces) {
      if (material.transparent === fade) continue;
      material.transparent = fade;
      material.opacity = fade ? 0.22 : 1;
      material.depthWrite = !fade;
      material.needsUpdate = true;
    }
  }
}

function stationDistance(position: { x: number; z: number }) {
  return serviceStation ? planetDistanceMeters(serviceStation, position) : Infinity;
}

function aimFollowCamera(slope: number) {
  cameraAim.copy(cameraFocus);
  cameraAim.y += Math.hypot(cameraGlobalPosition.x - cameraFocus.x, cameraGlobalPosition.z - cameraFocus.z) * slope;
  camera.lookAt(runtimeFrame.projectedToRender(cameraAim));
}

function startGame() {
  preview?.dispose();
  preview = undefined;
  gameStarted = true;
  paused = false;
  const focus = driving ? vehicle.position : player.position;
  cameraFocus.set(focus.x, focus.y + (driving ? 1.9 : 1.8), focus.z);
  const inRoom = !driving && Boolean(constructionRenderer.shelter.roomAt(focus.x, focus.y, focus.z));
  const distance = Math.min(inRoom ? 6 : 24, cameraSettings.distance + (driving ? 2 : 0));
  const pitch = cameraPitchView(cameraPitch);
  const horizontal = distance * Math.cos(pitch.orbit);
  cameraGlobalPosition.set(
    cameraFocus.x + Math.sin(cameraAngle) * horizontal,
    cameraFocus.y + distance * Math.sin(pitch.orbit),
    cameraFocus.z + Math.cos(cameraAngle) * horizontal,
  );
  runtimeFrame.projectedToRender(cameraGlobalPosition, camera.position);
  aimFollowCamera(pitch.aimSlope);
  cameraReady = true;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  document.querySelector('#menu')!.classList.remove('active');
  document.querySelector('#hud')!.classList.remove('hidden');
  document.querySelector('#pausePanel')!.classList.add('hidden');
  document.querySelector('#survivorLabel')!.textContent = characterName;
  updateCameraHint();
  if (!autonomousNpcState) toast('No safe site found for Aino');
  else if (!secondSurvivorState) toast('No safe site found for Leena');
  else if (!serviceStation) toast('No safe service station site found in this world');
  else if (onboarding.mode === 'guide' && !onboarding.gathered) toast('Gather a nearby resource to begin');
}

function togglePause() {
  if (!gameStarted || updatePending) return;
  paused = !paused;
  if (paused) {
    if (workerEntries().some(entry => (entry.state.grudgeSeconds ?? 0) > 0)) void saveGame(false);
    setToolHub(false);
    releasePointerLock();
    document.querySelector('#npcPanel')!.classList.add('hidden');
    document.querySelector('#ainoPanel')!.classList.add('hidden');
    document.querySelector('#residencePanel')!.classList.add('hidden');
    document.querySelector('#craftPanel')!.classList.add('hidden');
    document.querySelector('#smelterPanel')!.classList.add('hidden');
    closeStation();
  }
  clearMovement();
  document.querySelector('#pausePanel')!.classList.toggle('hidden', !paused);
}

function clearMovement() {
  pendingGroundJump = null;
  keys.clear();
  move.set(0, 0);
  if (stickPointer !== null && stickArea.hasPointerCapture(stickPointer)) stickArea.releasePointerCapture(stickPointer);
  stickPointer = null;
  stick.style.transform = 'translate(0, 0)';
  accelerateTouch = false;
  brakeTouch = false;
  const pointers = new Set([...cameraPointers.keys(), ...toolPointers]);
  if (placementTouch) pointers.add(placementTouch.id);
  if (removalGesture) pointers.add(removalGesture.id);
  cameraPointers.clear();
  toolPointers.clear();
  placementTouch = null;
  removalGesture = null;
  removalMouseAim = null;
  removalEpoch++;
  setRemovalTarget(null);
  leftClickStart = null;
  for (const pointer of pointers) if (canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
  actionResetters.forEach(reset => reset());
}

function startJump() {
  if (driving || !gameStarted || gameplayBlocked()) return;
  if (climbing) {
    const ladder = structures.find(piece => piece.id === climbing!.ladderId);
    if (ladder && (Math.abs(player.position.y - climbing.bottom) < 0.03
      || (player.position.y >= ladder.y + FLOOR_HEIGHT + 0.16
        && pieceLocal(ladder, player.position.x, player.position.z).z >= 1))) {
      climbing = null;
      grounded = true;
      setJumpLabel();
      void saveGame(false);
    } else toast('Use up or down to reach a landing');
    return;
  }
  if (!swimming && !prone && grounded && !buildMode && toolMode === 'normal' && tryMountLadder()) return;
  if (swimming) {
    pendingGroundJump = null;
    if (divingState.diving) {
      surfacing = true;
      diveStartTime = 0;
      setJumpLabel();
      return;
    }
    const now = performance.now();
    if (now - lastJumpPress <= 400) {
      divingState.diving = true;
      surfacing = false;
      diveStartTime = 0.7;
      lastJumpPress = -Infinity;
      setJumpLabel();
      void saveGame(false);
    } else lastJumpPress = now;
    return;
  }
  if (prone) {
    pendingGroundJump = null;
    prone = false;
    pronePending = false;
    lastJumpPress = -Infinity;
    setJumpLabel();
    return;
  }
  const now = performance.now();
  if (pendingGroundJump !== null) {
    if (grounded && now <= pendingGroundJump) {
      pendingGroundJump = null;
      lastJumpPress = -Infinity;
      enterProne();
      return;
    }
    commitGroundJump();
  }
  if (!grounded) {
    if (now - lastJumpPress <= 400) {
      lastJumpPress = -Infinity;
      pronePending = true;
    } else lastJumpPress = now;
    return;
  }
  lastJumpPress = now;
  pendingGroundJump = now + 180;
}

function commitGroundJump() {
  pendingGroundJump = null;
  if (!gameStarted || gameplayBlocked() || driving || swimming || climbing || prone || !grounded) return;
  lastJumpPress = performance.now();
  playerVerticalVelocity = 7.2;
  grounded = false;
  animationAction = 'attack';
  animationActionTime = 0.45;
}

function setJumpLabel() {
  const button = document.querySelector<HTMLButtonElement>('#jumpButton')!;
  const label = climbing ? 'Climbing' : swimming && divingState.diving ? 'Surface' : prone ? 'Stand up'
    : grounded && !swimming && !buildMode && toolMode === 'normal' && ladderAtFeet() ? 'Grab ladder' : 'Jump';
  if (button.dataset.jumpState === label) return;
  button.dataset.jumpState = label;
  button.setAttribute('aria-label', label);
  button.querySelector('span')!.textContent = label;
}

function ladderPositionClear(point: LadderPoint, ladder: StructuralPiece) {
  const stationCenter = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, point.x, point.z);
  return !ladderPointBlocked(point, structures, ladder)
    && !buildingRecords.some(building => Math.hypot(point.x - building.x, point.z - building.z) < buildingRadius(building.kind) + 0.3)
    && !Boolean(stationCenter && serviceStationWall(point.x, point.z, stationCenter))
    && world.heightAt(point.x, point.z) <= point.y + 0.08
    && ![npc, ...workerEntries().map(entry => entry.actor)].some(actor =>
      Math.hypot(actor.position.x - point.x, actor.position.z - point.z) < 0.65
      && Math.abs(actor.position.y - point.y) < 1.65);
}

function ladderAtFeet() {
  return structures.filter(piece => {
    if (!isLadder(piece.kind)) return false;
    const local = pieceLocal(piece, player.position.x, player.position.z);
    return Math.abs(local.x) < 0.3 && local.z >= 0.2 && local.z <= 1.3
      && (Math.abs(player.position.y - piece.y - 0.18) < 0.28
        || Math.abs(player.position.y - piece.y - FLOOR_HEIGHT - 0.18) < 0.1);
  })
    .sort((a, b) => Math.abs(a.y - player.position.y) - Math.abs(b.y - player.position.y))[0];
}

function tryMountLadder() {
  const nearby = ladderAtFeet();
  if (!nearby) return false;
  if (handledStones.hand || torch.equipped) { toast('Free your hands before climbing'); return true; }
  const top = player.position.y > nearby.y + 1.2;
  const local = pieceLocal(nearby, player.position.x, player.position.z);
  if ((!top && local.z > 0.55) || (top && local.z < 1)) {
    toast('Stand in front of the ladder'); return true;
  }
  const problem = ladderPassageProblem(nearby, structures);
  if (problem) { toast(problem); return true; }
  const lane = ladderPoint(nearby, LADDER_LANE);
  const bottom = floorSurface(structures, lane.x, lane.z, nearby.y + 0.18, world.heightAt(lane.x, lane.z));
  if (Math.abs(bottom - nearby.y - 0.18) > 0.28 || !ladderPositionClear(player.position, nearby)) {
    toast('Ladder passage is blocked'); return true;
  }
  climbing = { ladderId: nearby.id, anchor: { x: player.position.x, y: player.position.y, z: player.position.z },
    laneAlong: top ? LADDER_LANE : local.z, bottom: top ? bottom : player.position.y };
  setToolHub(false);
  playerVerticalVelocity = 0;
  grounded = false;
  player.rotation.y = nearby.rotation * Math.PI / 2;
  setJumpLabel();
  clearMovement();
  toast('W/S or joystick up/down · reload returns to this landing');
  void saveGame(false);
  return true;
}

function advanceLadder(inputZ: number, dt: number) {
  const state = climbing;
  if (!state) return 0;
  const ladder = structures.find(piece => piece.id === state.ladderId && isLadder(piece.kind));
  if (!ladder) return 0;
  const input = Math.abs(inputZ) > 0.1 ? Math.max(-1, Math.min(1, -inputZ)) : 0;
  if (!input) return 0;
  const top = ladder.y + FLOOR_HEIGHT + 0.18;
  const position = player.position.clone();
  const local = pieceLocal(ladder, position.x, position.z);
  const step = LADDER_SPEED * Math.abs(input) * dt;
  if (position.y >= top - 0.001 && (local.z > state.laneAlong + 0.001 || input > 0)) {
    const along = input > 0 ? Math.min(LADDER_TOP_EXIT, local.z + step) : Math.max(state.laneAlong, local.z - step);
    const next = ladderPoint(ladder, along, local.x);
    position.x = next.x;
    position.z = next.z;
  } else position.y = input > 0 ? Math.min(top, position.y + step) : Math.max(state.bottom, position.y - step);
  const hatchOpen = structures.some(piece => piece.kind === 'hatch' && piece.open && piece.x === ladder.x
    && piece.z === ladder.z && Math.abs(piece.y - ladder.y - FLOOR_HEIGHT) < 0.05);
  const exit = ladderPoint(ladder, 2);
  const landingExists = structures.some(piece => (piece.kind === 'floor' || piece.kind === 'stoneFloor')
    && piece.x === exit.x && piece.z === exit.z && Math.abs(piece.y - ladder.y - FLOOR_HEIGHT) < 0.05);
  if (!hatchOpen || !landingExists || !ladderPositionClear(position, ladder)) return 0;
  player.position.copy(position);
  playerGeographic = planetPositionToGeographic(position.x, position.z, position.y);
  player.rotation.y = ladder.rotation * Math.PI / 2;
  if ((input < 0 && position.y <= state.bottom + 0.001)
    || (input > 0 && position.y >= top - 0.001
      && pieceLocal(ladder, position.x, position.z).z >= LADDER_TOP_EXIT - 0.001)) {
    climbing = null;
    grounded = true;
    for (const key of keys) if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) ladderHeldKeys.add(key);
    clearMovement();
    setJumpLabel();
    void saveGame(false);
  }
  return Math.abs(input);
}

function proneSurface(position: { x: number; y: number; z: number }, bearing: number) {
  const end = movePlanetPosition(position, bearing, 2.1);
  const endGround = world.heightAt(end.x, end.z);
  const endFloor = floorSurface(structures, end.x, end.z, position.y, endGround);
  const slope = (endFloor - position.y) / 2.1;
  if (Math.abs(slope) > 0.45) return undefined;
  for (let distance = 0.3; distance <= 2.1; distance += 0.3) {
    const along = movePlanetPosition(position, bearing, distance);
    for (const side of [-0.3, 0, 0.3]) {
      const point = side === 0 ? along : movePlanetPosition(along, bearing + (side < 0 ? -90 : 90), Math.abs(side));
      const ground = world.heightAt(point.x, point.z);
      const expected = position.y + slope * distance;
      const floor = floorSurface(structures, point.x, point.z, expected, ground);
      const station = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, point.x, point.z);
      if (Math.abs(floor - expected) > 0.15
        || resolvePlanetActorMove(position.x, position.z, point.x, point.z,
          floor, structures, buildingRecords, 0.2).blocked
        || station && serviceStationWall(point.x, point.z, station, 0.2)) return undefined;
    }
  }
  return Math.atan(slope);
}

function enterProne() {
  pronePending = false;
  if (driving || swimming || buildMode || toolMode !== 'normal' || gameplayBlocked()) {
    toast('Exit the current tool first');
    return;
  }
  const slope = proneSurface(player.position, THREE.MathUtils.radToDeg(player.rotation.y));
  if (slope === undefined) {
    toast('Not enough level space to lie down');
    return;
  }
  proneSlope = slope;
  prone = true;
  previousInput.set(0, 0);
  setJumpLabel();
  toast('Prone · press Jump or V to stand');
}

function clearToolPointers() {
  const pointers = [...toolPointers];
  toolPointers.clear();
  for (const pointer of pointers) if (canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
}

function exitToolModes() {
  clearToolPointers();
  const removing = toolMode === 'remove';
  if (toolMode === 'paint') {
    paintGesture = null;
    paintAimTarget = null;
    clearMovement();
  }
  if (removing) {
    clearMovement();
    removalFeedback = null;
  }
  toolMode = 'normal';
  document.querySelector('#terrainToolbar')!.classList.add('hidden');
  document.querySelector('#roadToolbar')!.classList.add('hidden');
  document.querySelector('#paintToolbar')!.classList.add('hidden');
  document.querySelector('#removeToolbar')!.classList.add('hidden');
  document.querySelector('#hud')!.classList.remove('building');
  document.querySelector('#hud')!.classList.remove('removing');
  document.querySelector('#toolHubRemove')!.setAttribute('aria-pressed', 'false');
  if (removing) {
    document.querySelector('#actionB span')!.textContent = 'Interact';
    actionB.setAttribute('aria-label', 'Interact');
    gatherHintTimer = 0;
  }
  updateCameraHint();
}

function enterTerrainTool() {
  if (!gameStarted || driving || climbing) return;
  if (prone || proneBlend >= 0.05) { toast('Stand up first'); return; }
  exitToolModes();
  clearToolPointers();
  closeResourceDetails();
  releasePointerLock();
  toolMode = 'terrain';
  document.querySelector('#roadToolbar')!.classList.add('hidden');
  document.querySelector('#paintToolbar')!.classList.add('hidden');
  document.querySelector('#terrainToolbar')!.classList.remove('hidden');
  toast('Terrain tool active');
}

function enterRoadTool() {
  if (!gameStarted || driving || climbing) return;
  if (prone || proneBlend >= 0.05) { toast('Stand up first'); return; }
  exitToolModes();
  clearToolPointers();
  closeResourceDetails();
  releasePointerLock();
  toolMode = 'road';
  document.querySelector('#terrainToolbar')!.classList.add('hidden');
  document.querySelector('#paintToolbar')!.classList.add('hidden');
  document.querySelector('#roadToolbar')!.classList.remove('hidden');
  toast('Road tool active');
}

function enterPaintTool() {
  if (!gameStarted || driving || climbing) return;
  if (prone || proneBlend >= 0.05) { toast('Stand up first'); return; }
  exitToolModes();
  clearToolPointers();
  closeResourceDetails();
  releasePointerLock();
  toolMode = 'paint';
  document.querySelector('#terrainToolbar')!.classList.add('hidden');
  document.querySelector('#roadToolbar')!.classList.add('hidden');
  document.querySelector('#paintToolbar')!.classList.remove('hidden');
  updatePaintSelection();
  setPaintPalette(true);
  toast('Paint tool active');
}

function updatePaintSelection() {
  document.querySelectorAll<HTMLButtonElement>('[data-paint], #paintErase').forEach(button => {
    const selected = paintErase ? button.id === 'paintErase' : button.dataset.paint === paintPreset;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  document.querySelector('#paintPalette')!.textContent = paintErase ? 'ORIGINAL · COLORS' : `${paintColors[paintPreset].label} · COLORS`;
}

function setPaintPalette(expanded: boolean) {
  const toolbar = document.querySelector<HTMLElement>('#paintToolbar')!;
  toolbar.classList.toggle('palette-collapsed', !expanded);
  toolbar.scrollTop = 0;
  document.querySelector('#paintPalette')!.setAttribute('aria-expanded', String(expanded));
}

function enterRemoveTool() {
  if (!gameStarted || driving || climbing || paused || updatePending) return;
  if (prone || proneBlend >= 0.05) { toast('Stand up first'); return; }
  if (buildMode) cancelBuild();
  else if (gameplayBlocked()) return;
  exitToolModes();
  clearMovement();
  setToolHub(false);
  closeResourceDetails();
  releasePointerLock();
  toolMode = 'remove';
  removalFeedback = null;
  document.querySelector('#hud')!.classList.add('removing');
  document.querySelector('#removeToolbar')!.classList.remove('hidden');
  document.querySelector('#toolHubRemove')!.setAttribute('aria-pressed', 'true');
  document.querySelector('#actionB span')!.textContent = 'Exit';
  actionB.setAttribute('aria-label', 'Exit removal mode');
  setRemovalTarget(null);
  updateCameraHint();
}

function terrainPoint(clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect();
  const pointer = new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
  placementRay.setFromCamera(pointer, camera);
  const hit = world.intersectTerrain(placementRay);
  return hit ? runtimeFrame.renderToProjected(hit) : null;
}

let terrainApplyCooldown = 0;
function applyTerrainAtClient(clientX: number, clientY: number) {
  if (performance.now() - terrainApplyCooldown < 180) return;
  const point = terrainPoint(clientX, clientY);
  if (!point) { document.querySelector('#terrainStatus')!.textContent = 'Point at the terrain'; return; }
  if (structures.some(piece => Math.hypot(piece.x - point.x, piece.z - point.z) < 2.2)
    || buildingRecords.some(record => Math.hypot(record.x - point.x, record.z - point.z) < buildingRadius(record.kind) + 1)
    || roads.some(road => Math.hypot(road.x - point.x, road.z - point.z) < 2)
    || stationDistance(point) < STATION_RADIUS + terrainBrush + 1) {
    document.querySelector('#terrainStatus')!.textContent = 'Protected construction or road';
    return;
  }
  if (terrainOperation === 'flatten') terrainTargetHeight = world.heightAt(point.x, point.z);
  const changes = world.editTerrain(point.x, point.z, terrainBrush, terrainOperation === 'slope' ? 'smooth' : terrainOperation, terrainTargetHeight);
  if (changes.length) {
    refreshDroppedStoneModels(true);
    effects.burst(new THREE.Vector3(point.x, world.heightAt(point.x, point.z), point.z), 'soil');
    terrainHistoryLimit.push(changes);
    if (terrainHistoryLimit.length > 20) terrainHistoryLimit.shift();
    document.querySelector('#terrainStatus')!.textContent = `${terrainOperation.toUpperCase()} · ${changes.length} vertices`;
  } else {
    document.querySelector('#terrainStatus')!.textContent = 'No terrain change at this elevation';
  }
  terrainApplyCooldown = performance.now();
  void saveGame(false);
}

const roadMeshes = new THREE.Group();
scene.add(roadMeshes);
const roadTextures = new Map<RoadKind, THREE.Texture>();

function roadTexture(kind: RoadKind) {
  const cached = roadTextures.get(kind);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = kind === 'paving' ? 256 : 1;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create road texture');
  context.fillStyle = kind === 'paving' ? '#55554f' : '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (kind === 'paving') {
    for (let row = 0; row < 4; row++) for (let column = 0; column < 4; column++) {
      const shade = 126 + (row * 17 + column * 23) % 20;
      context.fillStyle = `rgb(${shade},${shade},${shade - 5})`;
      context.fillRect(column * 64 + 2, row * 64 + 2, 60, 60);
      context.strokeStyle = 'rgba(230,225,205,0.2)';
      context.strokeRect(column * 64 + 3, row * 64 + 3, 58, 58);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  roadTextures.set(kind, texture);
  if (kind !== 'paving') {
    const file = kind === 'dirt' ? 'terrain/park_dirt_diff_1k.jpg'
      : kind === 'gravel' ? 'terrain/rocky_terrain_diff_1k.jpg' : 'construction/station-concrete-color.jpg';
    const path = `${import.meta.env.BASE_URL}assets/environment/${file}`;
    const pending = new THREE.TextureLoader().load(path, loaded => {
      texture.image = loaded.image;
      texture.needsUpdate = true;
      loaded.dispose();
    }, undefined, error => {
      console.error(`Failed to load road texture ${path}`, error);
      pending.dispose();
    });
  }
  return texture;
}

function roadMesh(segment: RoadSegment, slots: ReadonlySet<string>) {
  const group = new THREE.Group();
  segment.rotation = segment.kind === 'paving' ? 0 : connectionLayout(segment.x, segment.z, slots).rotation;
  group.position.set(segment.x, segment.height + 0.035, segment.z);
  group.rotation.y = segment.rotation;
  const bounds = segment.kind === 'paving' ? pavingBounds(segment.x, segment.z, segment.height, structures)
    : { minX: -1, maxX: 1, minZ: -1, maxZ: 1 };
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ), new THREE.MeshStandardMaterial({
    color: '#ffffff', map: roadTexture(segment.kind), roughness: 0.96,
  }));
  surface.rotation.x = -Math.PI / 2;
  surface.position.set((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
  surface.receiveShadow = true;
  surface.name = 'road-surface';
  group.add(surface);
  return group;
}

function refreshRoads() {
  for (const model of roadModels.values()) {
    roadMeshes.remove(model);
    model.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose());
    });
  }
  roadModels.clear();
  const slots = roadSlots(roads);
  for (const segment of roads) {
    const model = roadMesh(segment, slots);
    model.visible = !constructionStages.roadHidden(segment.id);
    roadModels.set(segment.id, model);
    roadMeshes.add(model);
  }
}

function placeRoadAtClient(clientX: number, clientY: number) {
  const point = terrainPoint(clientX, clientY);
  if (!point) { document.querySelector('#roadStatus')!.textContent = 'Point at the terrain'; return; }
  const x = Math.round(point.x / 2) * 2;
  const z = Math.round(point.z / 2) * 2;
  if (roads.some(segment => segment.x === x && segment.z === z)) { document.querySelector('#roadStatus')!.textContent = 'Road already placed here'; return; }
  const touching = roadKind === 'paving' ? pavingBoundary(x, z, structures) : null;
  if ((roadKind === 'paving' ? touching === null : structures.some(piece => Math.hypot(piece.x - x, piece.z - z) < 2))
    || buildingRecords.some(record => Math.hypot(record.x - x, record.z - z) < buildingRadius(record.kind) + 0.5)
    || stationDistance({ x, z }) < STATION_RADIUS + 2) {
    document.querySelector('#roadStatus')!.textContent = 'Keep roads away from buildings';
    return;
  }
  if (roadKind === 'paving') {
    const point = { x, z };
    const obstacles = world.collisionObstacles({ from: point, to: point, radius: Math.SQRT2, limit: 64 });
    if (!obstacles.complete) {
      console.warn(`Paving placement stopped: collision data ${obstacles.reason}`);
      document.querySelector('#roadStatus')!.textContent = 'Paving collision area unavailable';
      return;
    }
    if (obstacles.obstacles.length) {
      document.querySelector('#roadStatus')!.textContent = 'Clear natural obstacles before paving';
      return;
    }
  }
  let targetHeight = world.heightAt(x, z);
  if (touching?.length) {
    targetHeight = touching[0].y;
    const heights = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dz => world.heightAt(x + dx, z + dz)));
    if (touching.some(piece => Math.abs(piece.y - targetHeight) > 0.05)
      || heights.some(height => height <= 0.15 || Math.abs(height - targetHeight) > 0.25)) {
      document.querySelector('#roadStatus')!.textContent = 'Level the ground beside the wall first';
      return;
    }
  }
  const cost = roadCosts[roadKind];
  if (resources.stone < cost.stone) { document.querySelector('#roadStatus')!.textContent = 'Not enough stone'; return; }
  const changes = world.editTerrain(x, z, roadKind === 'paving' ? 1.5 : 1.4, 'flatten', targetHeight);
  if (touching?.length && [-1, 0, 1].some(dx => [-1, 0, 1].some(dz =>
    Math.abs(world.heightAt(x + dx, z + dz) - targetHeight) > 0.01))) {
    world.undoTerrain(changes);
    document.querySelector('#roadStatus')!.textContent = 'Level the ground beside the wall first';
    return;
  }
  if (cost.stone) resources.stone -= cost.stone;
  refreshDroppedStoneModels(true);
  const segment: RoadSegment = { id: `road-${x}-${z}-${roads.length}`, kind: roadKind, x, z, height: world.heightAt(x, z), rotation: 0, width: 2 };
  roads.push(segment);
  world.setFloorCover(structures, roads);
  constructionStages.startRoad(segment, 'build');
  refreshRoads();
  syncConstructionStages();
  updateResources();
  document.querySelector('#roadStatus')!.textContent = `${roadKind} road placed`;
  void saveGame(false);
}

const removalRay = new THREE.Raycaster();
const removalOutline = new THREE.Group();
const removalOutlineBox = new THREE.BoxGeometry(1, 1, 1);
const removalOutlineLines = new THREE.LineSegments(new THREE.EdgesGeometry(removalOutlineBox),
  new THREE.LineBasicMaterial({ color: '#ffe28a', depthTest: false, depthWrite: false }));
const removalOutlineFill = new THREE.Mesh(removalOutlineBox,
  new THREE.MeshBasicMaterial({ color: '#ffd66d', transparent: true, opacity: 0.14, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
removalOutlineLines.renderOrder = 1001;
removalOutlineFill.renderOrder = 1000;
removalOutlineLines.frustumCulled = false;
removalOutlineFill.frustumCulled = false;
removalOutline.add(removalOutlineFill, removalOutlineLines);
removalOutline.visible = false;
scene.add(removalOutline);
let removalFeedback: { key: string | null; message: string; until: number; invalid: boolean } | null = null;
let removalPieceCheck: { piece: StructuralPiece; revision: number; room: number; problem: string | null } | null = null;

function removalTargetKey(target: RemovalTarget) {
  return target.category === 'piece' ? `piece:${target.piece.id}`
    : target.category === 'building' ? `building:${target.model.uuid}` : `road:${target.road.id}`;
}

function removalTargetFromStage(target: StageTarget): RemovalTarget | null {
  if (target.category === 'piece') {
    const piece = structures.find(candidate => candidate.id === target.id);
    return piece ? { category: 'piece', piece } : null;
  }
  if (target.category === 'road') {
    const road = roads.find(candidate => candidate.id === target.id);
    return road ? { category: 'road', road } : null;
  }
  const index = buildings.indexOf(target.model);
  return index < 0 ? null : { category: 'building', model: target.model, record: buildingRecords[index] };
}

function removalPointIsWorld(x: number, y: number) {
  return document.querySelector('#toolHub')!.classList.contains('hidden')
    && !pointerOverHud(x, y) && document.elementFromPoint(x, y) === canvas;
}

function visibleInScene(object: THREE.Object3D) {
  for (let current: THREE.Object3D | null = object; current; current = current.parent) {
    if (!current.visible) return false;
  }
  return true;
}

function pickRemovalTarget(clientX: number, clientY: number): RemovalTarget | null {
  if (!removalPointIsWorld(clientX, clientY)) return null;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const pointer = new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld();
  removalRay.near = 0;
  removalRay.far = Infinity;
  removalRay.setFromCamera(pointer, camera);
  const candidates: Array<{ target: RemovalTarget; distance: number }> = constructionRenderer.raycast(removalRay)
    .map(hit => ({ target: { category: 'piece', piece: hit.piece }, distance: hit.distance }));

  const roots = new Map<THREE.Object3D, RemovalTarget>();
  buildings.forEach((model, index) => {
    if (model.visible) roots.set(model, { category: 'building', model, record: buildingRecords[index] });
  });
  for (const road of roads) {
    const model = roadModels.get(road.id);
    if (model?.visible) roots.set(model, { category: 'road', road });
  }
  for (const hit of removalRay.intersectObjects([...roots.keys()], true)) {
    if (!visibleInScene(hit.object)) continue;
    let root: THREE.Object3D | null = hit.object;
    while (root && !roots.has(root)) root = root.parent;
    const target = root && roots.get(root);
    if (target) candidates.push({ target, distance: hit.distance });
  }
  for (const { frame, target: stageTarget } of constructionStages.buildFrames()) {
    const target = removalTargetFromStage(stageTarget);
    if (!target) continue;
    const hit = removalRay.intersectObject(frame, true).find(intersection => visibleInScene(intersection.object));
    if (hit) candidates.push({ target, distance: hit.distance });
  }
  candidates.sort((a, b) => a.distance - b.distance);
  const closest = candidates[0];
  if (!closest) return null;

  // Only actual player construction is a target. Terrain, nature and the old
  // service station also occlude it, rather than allowing a click through them.
  removalRay.far = Math.max(0, closest.distance - 0.035);
  if (world.intersectTerrain(removalRay)) return null;
  if (stationModel && removalRay.intersectObject(stationModel, true).some(hit => visibleInScene(hit.object))) return null;
  if (removalRay.intersectObjects(constructionStages.removalVisuals(), true).some(hit => visibleInScene(hit.object))) return null;
  const nearRay = world.group.children.filter(object => {
    if (!object.userData.resource && !object.userData.depositId) return false;
    const point = runtimeFrame.projectedToRender(world.resourcePosition(object));
    const radius = object.userData.resource === 'wood' ? 18 : 4;
    const along = point.clone().sub(removalRay.ray.origin).dot(removalRay.ray.direction);
    return along >= -radius && along <= closest.distance + radius
      && removalRay.ray.distanceSqToPoint(point) <= radius * radius;
  });
  if (removalRay.intersectObjects(nearRay, true).some(hit => visibleInScene(hit.object))) return null;
  return closest.target;
}

function removalTargetProblem(target: RemovalTarget) {
  if (target.category === 'piece') {
    const room = packRoom();
    if (removalPieceCheck?.piece === target.piece && removalPieceCheck.revision === constructionRevision
      && removalPieceCheck.room === room) return removalPieceCheck.problem;
    const plan = planPieceRemoval(target.piece.id, structures, room);
    const problem = plan.ok ? null : plan.reason;
    removalPieceCheck = { piece: target.piece, revision: constructionRevision, room, problem };
    return problem;
  }
  const plan = target.category === 'building' ? planBuildingRemoval(target.record, packRoom()) : planRoadRemoval(target.road, packRoom());
  return plan.ok ? null : plan.reason;
}

function showRemovalOutline(target: RemovalTarget) {
  removalOutline.rotation.set(0, 0, 0);
  if (target.category === 'building') {
    const box = new THREE.Box3().setFromObject(target.model);
    if (box.isEmpty()) {
      const radius = buildingRadius(target.record.kind);
      removalOutline.position.set(target.record.x, target.record.y + 1, target.record.z);
      removalOutline.scale.set(radius * 2, 2, radius * 2);
    } else {
      box.getCenter(removalOutline.position).add(renderOrigin);
      box.getSize(removalOutline.scale).addScalar(0.08);
    }
  } else if (target.category === 'road') {
    removalOutline.position.set(target.road.x, target.road.height + 0.07, target.road.z);
    removalOutline.rotation.y = target.road.rotation;
    removalOutline.scale.set(2.05, 0.12, 2.05);
  } else {
    const piece = target.piece;
    const roofHeight = piece.roofShape ? Math.max(...piece.roofShape.heights) : 0;
    const horizontal = isFloorPiece(piece.kind) || piece.kind === 'roof';
    const width = piece.kind === 'door' ? 1.55 : piece.kind === 'window' ? 1.35 : 2.02;
    const height = isFloorPiece(piece.kind) ? 0.23 : piece.kind === 'roof' ? 0.22 + roofHeight
      : piece.kind === 'stairs' ? FLOOR_HEIGHT : piece.kind === 'window' ? 1.12 : edgeHeight(piece.kind) + 0.05;
    const centerY = isFloorPiece(piece.kind) ? piece.y + 0.1 : piece.kind === 'roof' ? piece.y + FLOOR_HEIGHT + roofHeight / 2
      : piece.kind === 'window' ? piece.y + 1.43 : piece.y + height / 2;
    removalOutline.position.set(piece.x, centerY, piece.z);
    removalOutline.rotation.y = piece.rotation * Math.PI / 2;
    removalOutline.scale.set(width, height, horizontal || piece.kind === 'stairs' ? 2.02 : 0.26);
    if (piece.kind === 'door' && piece.open) {
      const offset = new THREE.Vector3(-0.725, 0, -0.725).applyAxisAngle(new THREE.Vector3(0, 1, 0), removalOutline.rotation.y);
      removalOutline.position.add(offset);
      removalOutline.rotation.y += Math.PI / 2;
    }
  }
  removalOutline.visible = true;
}

function setRemovalTarget(target: RemovalTarget | null) {
  const key = target ? removalTargetKey(target) : null;
  if (removalFeedback && (removalFeedback.key !== key || performance.now() >= removalFeedback.until)) removalFeedback = null;
  removalTarget = target;
  const name = target ? target.category === 'road' ? `${target.road.kind[0].toUpperCase()}${target.road.kind.slice(1)} road`
    : target.category === 'piece' && target.piece.roofCover === 'clay' ? 'Clay-tiled roof'
    : catalog.find(item => item.kind === (target.category === 'piece' ? target.piece.kind : target.record.kind))?.name ?? 'Construction'
    : 'Aim at your construction';
  const problem = target ? removalTargetProblem(target) : null;
  const message = removalFeedback?.message ?? (problem || (target ? 'Click or tap to remove' : 'Click or tap to remove · Drag to orbit'));
  const nameElement = document.querySelector('#removeTargetName')!;
  const status = document.querySelector<HTMLElement>('#removeStatus')!;
  if (nameElement.textContent !== name) nameElement.textContent = name;
  if (status.textContent !== message) status.textContent = message;
  status.classList.toggle('invalid', removalFeedback?.invalid ?? Boolean(problem));
  if (!target) { removalOutline.visible = false; return; }
  showRemovalOutline(target);
  const color = problem ? '#ff8b76' : '#ffe28a';
  (removalOutlineLines.material as THREE.LineBasicMaterial).color.set(color);
  (removalOutlineFill.material as THREE.MeshBasicMaterial).color.set(color);
}

function showRemovalFeedback(target: RemovalTarget | null, message: string, invalid: boolean) {
  removalFeedback = { key: target ? removalTargetKey(target) : null, message, invalid, until: performance.now() + 4000 };
  setRemovalTarget(target);
}

function aimRemoval(clientX: number, clientY: number) {
  const target = pickRemovalTarget(clientX, clientY);
  setRemovalTarget(target);
  return target;
}

function beginRemovalPointer(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button === 2) {
    removalEpoch++;
    removalGesture = null;
    setRemovalTarget(null);
    rightDragDistance = 0;
    cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
    manualCamera();
    return;
  }
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (cameraPointers.size || removalGesture || (event.pointerType !== 'mouse' && uiTouchPointers.size)) {
    if (event.pointerType === 'mouse') return;
    if (removalGesture) {
      cameraPointers.set(removalGesture.id, { x: removalGesture.lastX, y: removalGesture.lastY });
      removalGesture = null;
    }
    removalEpoch++;
    setRemovalTarget(null);
    cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
    manualCamera();
    return;
  }
  removalEpoch++;
  if (event.pointerType === 'mouse') removalMouseAim = { x: event.clientX, y: event.clientY };
  const target = aimRemoval(event.clientX, event.clientY);
  removalGesture = { id: event.pointerId, type: event.pointerType, x: event.clientX, y: event.clientY,
    lastX: event.clientX, lastY: event.clientY, target: target ? removalTargetKey(target) : null, dragged: false };
  canvas.setPointerCapture(event.pointerId);
}

/** Returns false when the existing camera-drag handler should process the move. */
function moveRemovalPointer(event: PointerEvent) {
  if (removalGesture?.id === event.pointerId) {
    removalGesture.lastX = event.clientX;
    removalGesture.lastY = event.clientY;
    const distance = Math.hypot(event.clientX - removalGesture.x, event.clientY - removalGesture.y);
    if (distance > (event.pointerType === 'mouse' ? 5 : 10)) {
      if (event.pointerType !== 'mouse') {
        cameraPointers.set(event.pointerId, { x: removalGesture.x, y: removalGesture.y });
        removalGesture = null;
        removalEpoch++;
        setRemovalTarget(null);
        manualCamera();
        return false;
      }
      removalGesture.dragged = true;
      setRemovalTarget(null);
    }
    return true;
  }
  if (cameraPointers.has(event.pointerId)) return false;
  if (event.pointerType === 'mouse' && !event.buttons) {
    removalMouseAim = { x: event.clientX, y: event.clientY };
    aimRemoval(event.clientX, event.clientY);
  }
  return true;
}

function endRemovalPointer(event: PointerEvent) {
  const gesture = removalGesture?.id === event.pointerId ? removalGesture : null;
  if (gesture) removalGesture = null;
  cameraPointers.delete(event.pointerId);
  if (!gesture) return;
  const movement = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
  if (event.type !== 'pointerup' || gameplayBlocked() || gesture.dragged
    || movement > (gesture.type === 'mouse' ? 5 : 10) || !gesture.target
    || !removalPointIsWorld(event.clientX, event.clientY)) {
    removalEpoch++;
    setRemovalTarget(null);
    return;
  }
  const target = aimRemoval(event.clientX, event.clientY);
  if (!target || removalTargetKey(target) !== gesture.target) return;
  const epoch = ++removalEpoch;
  const x = event.clientX, y = event.clientY, key = gesture.target;
  // A touch displays the highlight for a rendered frame before its one-tap action.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (epoch !== removalEpoch || toolMode !== 'remove' || gameplayBlocked() || !removalPointIsWorld(x, y)) return;
    const current = pickRemovalTarget(x, y);
    if (current && removalTargetKey(current) === key) dismantleTarget(current);
  }));
}

function paintTarget(target: RemovalTarget) {
  if (target.category === 'road') {
    document.querySelector('#paintStatus')!.textContent = 'Roads cannot be painted';
    return;
  }
  const paints = surfacePaint.map(item => ({ ...item, strokes: item.strokes.map(stroke => ({ ...stroke })) }));
  const building = target.category === 'building'
    ? { record: target.record, model: target.model, color: target.record.paintColor } : undefined;
  paintHistory.push({ paints, building });
  if (paintHistory.length > 20) paintHistory.shift();
  if (target.category === 'piece') {
    const piece = target.piece;
    let paint = surfacePaint.find(item => item.pieceId === piece.id);
    if (!paint) {
      paint = { pieceId: piece.id, surface: isFloorPiece(piece.kind) || piece.kind === 'roof' ? 'floor' : 'front',
        color: paintColors[paintPreset].color, strokes: [] };
      surfacePaint.push(paint);
    }
    paint.wholeColor = paintErase ? null : paintColors[paintPreset].color;
  } else {
    if (paintErase) delete target.record.paintColor;
    else target.record.paintColor = paintColors[paintPreset].color;
    paintBuilding(target.model, target.record.paintColor);
  }
  refreshConstruction();
  document.querySelector('#paintStatus')!.textContent = paintErase ? 'Original color restored' : `Painted ${paintColors[paintPreset].label}`;
  void saveGame(false);
}

function gameplayBlocked() {
  return paused || updatePending || residenceSaveBarrier !== null || !document.querySelector('#buildPanel')!.classList.contains('hidden')
    || !document.querySelector('#craftPanel')!.classList.contains('hidden')
    || !document.querySelector('#smelterPanel')!.classList.contains('hidden')
    || !document.querySelector('#storagePanel')!.classList.contains('hidden')
    || !document.querySelector('#stationPanel')!.classList.contains('hidden')
    || !document.querySelector('#npcPanel')!.classList.contains('hidden')
    || !document.querySelector('#ainoPanel')!.classList.contains('hidden')
    || !document.querySelector('#residencePanel')!.classList.contains('hidden')
    || !document.querySelector('#updatePanel')!.classList.contains('hidden')
    || !document.querySelector('#atlasPanel')!.classList.contains('hidden');
}

function toggleBuild() {
  if (!gameStarted || driving || gameplayBlocked() || climbing) return;
  if (prone || proneBlend >= 0.05) { toast('Stand up first'); return; }
  if (buildMode) { cancelBuild(); return; }
  if (toolMode !== 'normal') exitToolModes();
  setToolHub(false);
  closeResourceDetails();
  releasePointerLock();
  buildMode = true;
  document.querySelector('#craftPanel')!.classList.add('hidden');
  document.querySelector('#npcPanel')!.classList.add('hidden');
  document.querySelector('#hud')!.classList.add('building');
  document.querySelector('#actionA span')!.textContent = 'Place';
  actionA.setAttribute('aria-label', 'Place building');
  gatherHint = 'gather';
  gatherHintTimer = 0;
  document.querySelector('#actionB span')!.textContent = 'Cancel';
  showBuildCatalog();
}

function showBuildCatalog() {
  if (!buildMode || gameplayBlocked()) return;
  clearMovement();
  showCatalogPath('');
  document.querySelector('#buildPanel')!.classList.remove('hidden');
  document.querySelector('#placementToolbar')!.classList.add('hidden');
  if (buildGhost) buildGhost.visible = false;
}

function cancelBuild() {
  buildMode = false;
  clearMovement();
  placementTouch = null;
  cameraPointers.clear();
  leftClickStart = null;
  document.querySelector('#buildPanel')!.classList.add('hidden');
  document.querySelector('#placementToolbar')!.classList.add('hidden');
  document.querySelector('#hud')!.classList.remove('building');
  document.querySelector('#actionA span')!.textContent = 'Gather';
  actionA.setAttribute('aria-label', 'Primary action');
  gatherHintTimer = 0;
  document.querySelector('#actionB span')!.textContent = 'Interact';
  removeGhost();
}

function rotateBuild() {
  if (gameplayBlocked() || !buildGhost) return;
  buildRotation += Math.PI / 2;
  if (isPieceKind(buildKind) && (isLadder(buildKind) || buildKind === 'hatch')) {
    const direction = Math.round(buildRotation / (Math.PI / 2)) % 4;
    toast((isLadder(buildKind)
      ? ['Ladder exit north', 'Ladder exit east', 'Ladder exit south', 'Ladder exit west']
      : ['Hatch hinge south', 'Hatch hinge west', 'Hatch hinge north', 'Hatch hinge east'])[direction]);
  }
  if (isPieceKind(buildKind) && isEdgePiece(buildKind)) manualBuildOrientation = true;
  if (isPieceKind(buildKind)) updateBuildTarget(buildAim.x, buildAim.y);
}

function changeFloor(delta: number) {
  if (gameplayBlocked() || !buildGhost || !isPieceKind(buildKind)) return;
  buildLevel = THREE.MathUtils.clamp(buildLevel + delta, MIN_BUILD_LEVEL, MAX_BUILD_LEVEL);
  document.querySelector('#floorLevel')!.textContent = `LEVEL ${buildLevel}`;
  updateBuildTarget(buildAim.x, buildAim.y);
}

function updateBuildTarget(x: number, z: number) {
  buildAim.set(x, z);
  if (!isPieceKind(buildKind)) {
    x = Math.round(x);
    z = Math.round(z);
    buildTarget.set(x, world.heightAt(x, z), z);
    return;
  }
  if (isEdgePiece(buildKind) && !manualBuildOrientation) {
    const targetKinds: PieceKind[] = buildKind === 'door' ? ['doorframe'] : buildKind === 'window' ? ['windowframe']
      : (['wall', 'doorframe', 'windowframe'] as PieceKind[]).filter(kind => kind !== buildKind);
    // Include the furthest terrain point that can snap to the frame's two-unit grid slot.
    const targetRadius = buildKind === 'door' || buildKind === 'window' ? Math.SQRT2 + 0.01 : 0.75;
    const existing = structures
      .filter(piece => targetKinds.includes(piece.kind) && piece.level === buildLevel && Math.hypot(piece.x - x, piece.z - z) <= targetRadius)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)
        || a.x - b.x || a.z - b.z || a.rotation - b.rotation)[0];
    const edge = existing ?? suggestFloorEdge(x, z, buildLevel, structures);
    if (edge) {
      buildRotation = edge.rotation * Math.PI / 2;
      buildTarget.set(edge.x, edge.y, edge.z);
      return;
    }
  }
  const rotation = (Math.round(buildRotation / (Math.PI / 2)) % 2) as PieceRotation;
  const snapped = snapPiece(buildKind, x, z, rotation);
  const anchor = structures
    .filter(piece => Math.hypot(piece.x - snapped.x, piece.z - snapped.z) <= 3.1)
    .sort((a, b) => Math.hypot(a.x - snapped.x, a.z - snapped.z) - Math.hypot(b.x - snapped.x, b.z - snapped.z))[0];
  const base = anchor ? anchor.y - anchor.level * FLOOR_HEIGHT : Math.round(world.heightAt(snapped.x, snapped.z) * 4) / 4;
  buildTarget.set(snapped.x, base + buildLevel * FLOOR_HEIGHT, snapped.z);
}

function selectedPiece(): StructuralPiece {
  if (!isPieceKind(buildKind)) throw new Error('No structural piece selected');
  return {
    id: 'preview', kind: buildKind, x: buildTarget.x, z: buildTarget.z, y: buildTarget.y,
    level: buildLevel, rotation: (isEdgePiece(buildKind) ? Math.round(buildRotation / (Math.PI / 2)) % 2
      : buildKind === 'stairs' || buildKind === 'hatch' || isLadder(buildKind) ? Math.round(buildRotation / (Math.PI / 2)) % 4 : 0) as PieceRotation,
    open: false,
  };
}

function newPieceId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('');
}

function dismantlePiece(piece: StructuralPiece) {
  const plan = planPieceRemoval(piece.id, structures, packRoom());
  if (!plan.ok) {
    showRemovalFeedback({ category: 'piece', piece }, plan.reason, true);
    return false;
  }
  propagateNearbyOwnership(piece);
  structures.splice(0, structures.length, ...plan.remaining);
  applyRemovalRefund(plan.refund, resources, ingots, mineralInventory);
  for (const removed of plan.removed) {
    const paint = surfacePaint.find(item => item.pieceId === removed.id);
    constructionStages.startPiece(removed, 'remove', surfaceColor(paint, '') || undefined);
  }
  if (piece.kind === 'roof') {
    const key = roofKey(piece);
    const pending = pendingRoofs.get(key);
    if (pending && !pending.excludedCells?.some(cell => cell.x === piece.x && cell.z === piece.z)) {
      pendingRoofs.set(key, { ...pending, excludedCells: [...(pending.excludedCells ?? []), { x: piece.x, z: piece.z }] });
    }
  }
  structureCollisionDirty = true;
  const removedIds = new Set(plan.removed.map(removed => removed.id));
  surfacePaint.splice(0, surfacePaint.length, ...surfacePaint.filter(paint => !removedIds.has(paint.pieceId)));
  for (let index = 0; index < paintHistory.length; index++) {
    paintHistory[index].paints = paintHistory[index].paints.filter(paint => !removedIds.has(paint.pieceId));
  }
  refreshConstruction();
  if (roads.some(road => road.kind === 'paving')) refreshRoads();
  if (plan.removed.some(removed => isFloorPiece(removed.kind))) world.setFloorCover(structures, roads);
  updateResources(false);
  updateObjective();
  updatePlacement();
  showRemovalFeedback(null, Object.values(plan.refund).some(amount => amount > 0)
    ? 'Removed; materials returned' : 'Removed; no materials returned', false);
  void saveGame(false);
  return true;
}

function dismantleTarget(target: RemovalTarget) {
  if (target.category === 'piece') {
    if (structures.includes(target.piece)) dismantlePiece(target.piece);
    return;
  }
  if (target.category === 'road') {
    const index = roads.indexOf(target.road);
    if (index < 0) return;
    const plan = planRoadRemoval(target.road, packRoom());
    if (!plan.ok) { showRemovalFeedback(target, plan.reason, true); return; }
    const visual = roadMesh({ ...target.road }, roadSlots(roads));
    roads.splice(index, 1);
    world.setFloorCover(structures, roads);
    applyRemovalRefund(plan.refund, resources, ingots, mineralInventory);
    constructionStages.startRoad(target.road, 'remove', visual);
    refreshRoads();
    syncConstructionStages();
    updateResources(false);
    showRemovalFeedback(null, 'Road removed; graded ground remains', false);
    void saveGame(false);
    return;
  }
  const index = buildings.indexOf(target.model);
  if (index < 0 || buildingRecords[index] !== target.record) return;
  const plan = planBuildingRemoval(target.record, packRoom());
  if (!plan.ok) { showRemovalFeedback(target, plan.reason, true); return; }
  if (activeStorage === target.record) closeStorage();
  if (activeSmelter === target.record) activeSmelter = null;
  buildings.splice(index, 1);
  buildingRecords.splice(index, 1);
  visiblePostLights = visiblePostLights.filter(post => post !== target.record);
  postLightTimer = 0;
  target.model.traverse(object => { if (object instanceof THREE.Light) object.visible = false; });
  const fire = target.model.getObjectByName('post-flame');
  if (fire) fire.visible = false;
  constructionStages.startBuilding(target.record.kind, target.model, 'remove');
  structureCollisionDirty = true;
  applyRemovalRefund(plan.refund, resources, ingots, mineralInventory);
  updatePowerLines();
  updateResources(false);
  updateObjective();
  showRemovalFeedback(null, Object.values(plan.refund).some(amount => amount > 0)
    ? 'Removed; materials returned' : 'Removed; no materials returned', false);
  void saveGame(false);
}

function roofKey(request: RoofRequest) {
  return `${request.level}:${request.y.toFixed(4)}`;
}

function reconcileRoofs(changed: RoofRequest) {
  const key = roofKey(changed);
  const request = pendingRoofs.get(key) ?? { y: changed.y, level: changed.level, style: roofStyle, axis: roofAxis };
  const before = structures.slice();
  const result = reconcileRoof(structures, resources, request, autoRoof, newPieceId, mineralInventory);
  const previous = new Set(before);
  const current = new Set(structures);
  for (const piece of before) if (!current.has(piece)) constructionStages.startPiece(piece, 'remove');
  const added = structures.filter(piece => !previous.has(piece));
  for (const piece of added) constructionStages.startPiece(piece, 'build');
  if (added.length && structures.some(piece => piece.owner !== undefined)) {
    const indexed = indexResidentialShelter(structures);
    const inspectedFloors = new Set<string>();
    for (const piece of added) propagateNearbyOwnership(piece, indexed, inspectedFloors);
  }
  if (result.status === 'insufficient' || result.status === 'limit') pendingRoofs.set(key, request);
  else if (result.status !== 'disabled') pendingRoofs.delete(key);
  if (result.status === 'too-large') return 'Room too large for automatic roofing';
  if (result.status === 'limit') return 'Structural piece limit prevents roofing';
  if (result.status === 'insufficient') return `Room enclosed; need ${result.required} wood for its roof`;
  if (result.status === 'built') return result.flatFallback ? `Room roofed · ${result.spent} wood · flat fallback (existing structures)`
    : result.fallback ? `Room roofed · ${result.spent} wood · irregular footprint uses single slope` : `Room roofed · ${result.spent} wood`;
  return null;
}

function retryPendingRoofs() {
  if (!autoRoof || !pendingRoofs.size) return;
  const pendingCount = pendingRoofs.size;
  let changed = false;
  for (const request of [...pendingRoofs.values()]) {
    const before = structures.slice();
    const message = reconcileRoofs(request);
    if (structures.length !== before.length || structures.some((piece, index) => piece !== before[index])) {
      changed = true;
      if (message) toast(message);
    }
  }
  if (changed) {
    refreshConstruction();
    updatePlacement();
  }
  if (changed || pendingRoofs.size !== pendingCount) {
    void saveGame(false);
  }
}

function selectBuild(kind: BuildKind) {
  if (!buildMode) return;
  if (handledStones.hand === 'right') { toast('Move or put away the stone before building'); return; }
  buildKind = kind;
  manualBuildOrientation = false;
  removeGhost();
  buildGhost = isPieceKind(kind) ? createPieceGhost(kind) : createBuilding(kind);
  ghostMaterial = new THREE.MeshBasicMaterial({ color: '#85d6ad', transparent: true, opacity: 0.48, depthWrite: false, toneMapped: false });
  const originalMaterials = new Set<THREE.Material>();
  buildGhost.traverse(object => {
    if (object instanceof THREE.Mesh) {
      (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => originalMaterials.add(material));
      object.material = ghostMaterial!;
      object.castShadow = false;
    }
    if (object instanceof THREE.Light) object.visible = false;
  });
  originalMaterials.forEach(material => material.dispose());
  const radius = isPieceKind(kind) ? 0.95 : buildingRadius(kind);
  placementFootprint = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.88, radius, 48),
    new THREE.MeshBasicMaterial({ color: '#a6ffce', side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.95 }),
  );
  placementFootprint.rotation.x = -Math.PI / 2;
  placementFootprint.position.y = 0.12;
  placementFootprint.renderOrder = 10;
  buildGhost.add(placementFootprint);
  const x = Math.round(player.position.x + Math.sin(player.rotation.y) * 3.5);
  const z = Math.round(player.position.z + Math.cos(player.rotation.y) * 3.5);
  updateBuildTarget(x, z);
  buildGhost.position.copy(buildTarget);
  targetOnTerrain = true;
  scene.add(buildGhost);
  if (document.activeElement instanceof HTMLElement && document.querySelector('#buildPanel')!.contains(document.activeElement)) document.activeElement.blur();
  document.querySelector('#buildPanel')!.classList.add('hidden');
  document.querySelector('#placementToolbar')!.classList.remove('hidden');
  document.querySelector('#floorControls')!.classList.toggle('hidden', !isPieceKind(kind));
  document.querySelector('#roofControls')!.classList.toggle('hidden', !isPieceKind(kind));
  document.querySelector('#autoOrient')!.classList.toggle('hidden', !isPieceKind(kind) || !isEdgePiece(kind));
  document.querySelector('#floorLevel')!.textContent = `LEVEL ${buildLevel}`;
  const item = catalog.find(entry => entry.kind === kind)!;
  const costs = Object.entries(item.cost).map(([resource, amount]) => `${amount} ${resource}`);
  if (kind === 'window') costs.push('1 glass');
  if (isPieceKind(kind) && pieceIronCost(kind)) costs.push(`${pieceIronCost(kind)} iron ingots`);
  document.querySelector('#placementName')!.textContent = `${item.name} · ${costs.join(' / ')}`;
  updatePlacement();
}

function removeGhost() {
  if (buildGhost) {
    scene.remove(buildGhost);
    buildGhost.traverse(object => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    ghostMaterial?.dispose();
    if (placementFootprint?.material instanceof THREE.Material) placementFootprint.material.dispose();
  }
  buildGhost = null;
  ghostMaterial = null;
  placementFootprint = null;
}

function aimBuilding(clientX: number, clientY: number) {
  if (!buildGhost || gameplayBlocked()) return false;
  if (pointerOverHud(clientX, clientY)) {
    targetOnTerrain = false;
    updatePlacement();
    return false;
  }
  const point = terrainPoint(clientX, clientY);
  targetOnTerrain = Boolean(point);
  if (point) {
    updateBuildTarget(point.x, point.z);
  }
  updatePlacement();
  return targetOnTerrain;
}

function pointerOverHud(x: number, y: number) {
  return [...document.querySelectorAll<HTMLElement>('#minimap, #objective, #resources, .vitals, .time-card, #placementToolbar, #removeToolbar, .quickbar, .mobile-actions, #joystick, .tool-hub, .panel, .tool-toolbar')]
    .some(element => {
      if (!element.getClientRects().length) return false;
      const rect = element.getBoundingClientRect();
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    });
}

function placementIssue() {
  if (!targetOnTerrain) return 'Point at the terrain';
  if (isPieceKind(buildKind)) {
    const piece = selectedPiece();
    if (stationDistance(piece) < STATION_RADIUS + 1.5) return 'Too close to the service station';
    if (structures.length >= 10000 && !replacementTarget(piece, structures)) return 'Structural piece limit reached';
    if ((isFloorPiece(piece.kind) || piece.kind === 'stairs') && roads.some(road => road.kind === 'paving'
      && road.x === piece.x && road.z === piece.z && Math.abs(road.height - piece.y) < 0.25)) {
      return 'Remove paving before building here';
    }
    const ground = world.heightAt(piece.x, piece.z);
    if (ground <= 0.15) return 'Choose dry ground';
    if (!excavatedPlacementClear(piece, (x, z) => world.heightAt(x, z))) return 'Clear the ground at this level first';
    if (isLadder(piece.kind)) {
      const lower = structures.some(other => isFloorPiece(other.kind) && other.x === piece.x && other.z === piece.z
        && Math.abs(other.y - piece.y) < 0.05 && !(other.kind === 'hatch' && other.open));
      if (!lower && Math.abs(ground - piece.y) > 0.25) return 'Build a floor under the ladder';
      const problem = ladderPassageProblem(piece, structures, false);
      if (problem) return problem;
    }
    if (isBoundaryPiece(piece.kind) && piece.level === 0) {
      const supportedByFloor = structures.some(other => isFloorPiece(other.kind) && other.level === piece.level
        && Math.abs(other.y - piece.y) < 0.05 && Math.hypot(other.x - piece.x, other.z - piece.z) <= 1.05);
      if (!supportedByFloor) {
        const heights = [-0.9, 0, 0.9].map(offset => world.heightAt(piece.x + (piece.rotation === 0 ? offset : 0),
          piece.z + (piece.rotation === 1 ? offset : 0)));
        if (!boundaryGroundIsSupported(piece, heights)) return 'Level the ground before building the fence';
      }
    }
    if (buildingRecords.some(other => Math.hypot(piece.x - other.x, piece.z - other.z) < buildingRadius(other.kind) + 1)) return 'Too close to another building';
    if ([player, npc, ...workerEntries().map(entry => entry.actor)].some(actor =>
      pieceBlocks(piece, actor.position.x, actor.position.y, actor.position.z)
      || hatchBlocksBody(piece, actor.position.x, actor.position.y, actor.position.z)
      || (actor.position.y < piece.y - 0.05 && floorBlocksBody(piece, actor.position)))) return 'Move away from the character';
    if (Math.hypot(piece.x - vehicle.position.x, piece.z - vehicle.position.z) < 1.5 && Math.abs(piece.y - vehicle.position.y) < 2) return 'Move away from the rover';
    if (world.findNearest(piece.x, piece.z, 1) || world.findNearestDeposit(piece.x, piece.z, 1)) return 'Clear nearby resources';
    const structuralProblem = replacementProblem(piece, structures, resources, ingots);
    if (structuralProblem) return structuralProblem;
    return piece.kind === 'window' && ingots.glass < 1 ? 'Need 1 glass' : null;
  }
  const problem = placementProblem(buildTarget, buildKind, buildTarget.y, buildingRecords, player.position);
  if (problem) return problem;
  const footprint = buildingRadius(buildKind);
  if (stationDistance(buildTarget) < STATION_RADIUS + footprint) return 'Too close to the service station';
  if (structures.some(piece => Math.hypot(piece.x - buildTarget.x, piece.z - buildTarget.z) < footprint + 1)) return 'Too close to another building';
  if (Math.hypot(buildTarget.x - npc.position.x, buildTarget.z - npc.position.z) < footprint + 0.6) return 'Move away from Taru';
  if (workerEntries().some(({ actor }) => planetDistanceMeters(buildTarget, actor.position) < footprint + 0.6)) return 'Move away from the character';
  if (Math.hypot(buildTarget.x - vehicle.position.x, buildTarget.z - vehicle.position.z) < footprint + 1.2) return 'Move away from the rover';
  if (world.findNearest(buildTarget.x, buildTarget.z, footprint + 0.45) || world.findNearestDeposit(buildTarget.x, buildTarget.z, footprint + 0.45)) return 'Clear nearby resources';
  const radius = footprint * 0.7;
  const heights = [[radius, 0], [-radius, 0], [0, radius], [0, -radius]]
    .map(([x, z]) => world.heightAt(buildTarget.x + x, buildTarget.z + z));
  if (Math.max(...heights, buildTarget.y) - Math.min(...heights, buildTarget.y) > 1.5) return 'Ground is too steep';
  if (!canAfford(resources, buildingCosts[buildKind])) return 'Not enough resources';
  return null;
}

function updatePlacement() {
  if (!buildGhost || !ghostMaterial || !placementFootprint) return;
  const problem = placementIssue();
  ghostMaterial.color.set(problem ? '#ed756e' : '#85d6ad');
  (placementFootprint.material as THREE.MeshBasicMaterial).color.set(problem ? '#ff8b82' : '#a6ffce');
  const status = document.querySelector<HTMLElement>('#placementStatus')!;
  const replacement = isPieceKind(buildKind) ? replacementTarget(selectedPiece(), structures) : undefined;
  const message = problem ?? (replacement ? `Replace ${replacement.kind} · cost 2 wood · refund 1 wood` : 'Ready to place');
  if (status.dataset.baseMessage !== message) {
    status.dataset.baseMessage = message;
    status.textContent = message;
  }
  status.classList.toggle('invalid', Boolean(problem));
  const coordinates = document.querySelector('#placementCoordinates')!;
  const grid = `Grid ${buildTarget.x}, ${buildTarget.z}${isPieceKind(buildKind) ? ` · Level ${buildLevel} · Elev ${buildTarget.y.toFixed(2)}` : ''}`;
  if (coordinates.textContent !== grid) coordinates.textContent = grid;
}

function createBuilding(kind: BuildingKind) {
  if (kind === 'storage') return createStorage();
  if (kind === 'lamp') return createLamp();
  if (kind === 'generator') return createGenerator();
  if (kind === 'turbine') return createWindTurbine();
  if (kind === 'battery') return createBattery();
  if (kind === 'cable') return createCable();
  if (kind === 'smelter') return createSmelter();
  if (kind === 'torchpost') return createTorchPost();
  return createShelter();
}

function placeBuilding() {
  if (!buildGhost || gameplayBlocked()) return;
  const item = catalog.find(entry => entry.kind === buildKind)!;
  const problem = placementIssue();
  if (problem) { toast(problem); return; }
  if (isPieceKind(buildKind)) {
    const piece = { ...selectedPiece(), id: newPieceId() };
    const replaced = replacementTarget(piece, structures);
    const replacing = Boolean(replaced);
    const previousResidenceIndex = structures.some(candidate => candidate.owner !== undefined) ? currentResidenceIndex() : null;
    if (!(replacing ? replacePiece(piece, structures, resources) : addPiece(piece, structures, resources, ingots))) { toast('Cannot place this piece'); return; }
    if (previousResidenceIndex) propagateNearbyOwnership(piece, previousResidenceIndex);
    const placed = replacing ? structures.find(candidate => candidate.id === replaced!.id)! : piece;
    constructionStages.startPiece(placed, 'build');
    structureCollisionDirty = true;
    if (piece.kind === 'window') ingots.glass--;
    const roofMessage = isRoomWall(piece.kind) ? reconcileRoofs(piece) : null;
    refreshConstruction();
    if (propagateNearbyOwnership(piece)) refreshResidenceMarkers();
    if (roads.some(road => road.kind === 'paving')) refreshRoads();
    if (isFloorPiece(piece.kind)) world.setFloorCover(structures, roads);
    animationAction = 'build';
    animationActionTime = 0.6;
    effects.burst(buildTarget.clone().add(new THREE.Vector3(0, 0.3, 0)), 'build');
    updateResources();
    updateObjective();
    updatePlacement();
    toast(roofMessage ?? `${item.name} ${replacing ? 'replaced' : 'constructed'}`);
    void saveGame(false);
    return;
  }
  if (!spend(resources, item.cost)) { toast('Not enough resources'); return; }
  const building = createBuilding(buildKind);
  animationAction = 'build';
  animationActionTime = 0.6;
  building.position.copy(buildTarget);
  building.rotation.y = buildRotation;
  scene.add(building);
  buildings.push(building);
  buildingRecords.push({ kind: buildKind, x: building.position.x, z: building.position.z, y: building.position.y, rotation: buildRotation, charge: 0, powered: false,
    ...(buildKind === 'torchpost' ? { id: newPieceId(), lit: false } : {}) });
  constructionStages.startBuilding(buildKind, building, 'build');
  syncConstructionStages();
  structureCollisionDirty = true;
  postLightTimer = 0;
  effects.burst(building.position.clone().add(new THREE.Vector3(0, 0.3, 0)), 'build');
  updatePowerLines();
  updateResources();
  updatePlacement();
  toast(`${item.name} constructed`);
  updateObjective();
  saveGame(false);
}

function updateWeaponControl() {
  document.querySelector('#weaponIcon')!.innerHTML = icons[selectedWeapon];
  document.querySelector('#toolHubIcon')!.innerHTML = icons[selectedWeapon];
  document.querySelector('#toolHubButton')!.setAttribute('aria-label', `Open tools, ${selectedWeapon} selected`);
  document.querySelectorAll<HTMLButtonElement>('[data-hub][aria-pressed]').forEach(button => {
    const selected = button.dataset.hub === selectedWeapon;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  for (const tool of ['axe', 'pickaxe'] as const) {
    const button = document.querySelector<HTMLButtonElement>(`[data-hub="${tool}"]`)!;
    const needsCrafting = !tools.includes(tool);
    const name = tool === 'axe' ? 'Axe' : 'Pickaxe';
    button.classList.toggle('needs-crafting', needsCrafting);
    button.setAttribute('aria-label', needsCrafting ? `${name}, craft in Pack first` : name);
    button.querySelector('span')!.textContent = needsCrafting ? `Craft ${tool}` : name;
  }
  document.querySelector('#weaponLabel')!.textContent = selectedWeapon === 'stones' ? 'Stone'
    : selectedWeapon === 'saw' ? 'Attack' : selectedWeapon[0].toUpperCase() + selectedWeapon.slice(1);
  const ammo = document.querySelector<HTMLElement>('#weaponAmmo')!;
  ammo.textContent = String(stones);
  ammo.classList.toggle('hidden', selectedWeapon !== 'stones');
  document.querySelector('#weaponButton')!.setAttribute('aria-label',
    selectedWeapon === 'stones' ? `Throw stone, ${stones} remaining`
      : selectedWeapon === 'saw' ? 'Attack with saw; use primary action to saw' : `Attack with ${selectedWeapon}`);
  document.querySelector('#stoneHubCount')!.textContent = `Stones ${stones}`;
}

function throwStone() {
  if (!gameStarted || gameplayBlocked() || driving || buildMode || climbing || attackCooldown > 0) return;
  if (prone || proneBlend >= 0.05) { toast('Stand up first'); return; }
  if (handledStones.hand === 'right') { toast('Move or put away the stone before throwing'); return; }
  if (stones < 1) { toast('No stones remaining'); return; }
  updateRuntimeFrame();
  stones--;
  selectedWeapon = 'stones';
  updateWeaponControl();
  attackCooldown = 0.6;
  const stone = new THREE.Mesh(stoneGeometry, stoneMaterial);
  stone.castShadow = true;
  stone.position.copy(player.position).add(new THREE.Vector3(0, 1.25, 0));
  const frame = runtimeFrame.tangent;
  const localPlayer = frame.toLocal(player.position);
  const facingX = Math.sin(player.rotation.y);
  const facingZ = Math.cos(player.rotation.y);
  const localFacing = frame.toLocal({ x: player.position.x + facingX, z: player.position.z + facingZ });
  const forward = new THREE.Vector3(localFacing.x - localPlayer.x, 0, localFacing.z - localPlayer.z);
  // Longitude has no projected eastward extent at the exact pole; use the local bearing there.
  if (forward.lengthSq() < 1e-20) forward.set(facingX, 0, facingZ);
  forward.normalize();
  const target = enemies.find(enemy => {
    const distance = planetDistanceMeters(player.position, enemy.position);
    if (distance > 12 || distance <= 0.1) return false;
    const local = frame.toLocal(enemy.position);
    const offset = new THREE.Vector3(local.x - localPlayer.x, 0, local.z - localPlayer.z);
    return offset.normalize().dot(forward) > 0.75
      && !rayIsObstructed(player.position.x, player.position.y + 1.25, player.position.z,
        enemy.position.x, enemy.position.y + 1, enemy.position.z, structures, buildingRecords);
  });
  let verticalSpeed = 2.4;
  if (target) {
    const local = frame.toLocal(target.position);
    const offset = new THREE.Vector3(local.x - localPlayer.x, 0, local.z - localPlayer.z);
    const time = offset.length() / 11;
    player.rotation.y = Math.atan2(target.position.x - player.position.x, target.position.z - player.position.z);
    forward.copy(offset.normalize());
    verticalSpeed = (target.position.y + 1 - stone.position.y) / time + 4.9 * time;
  }
  const velocity = forward.multiplyScalar(11).add(new THREE.Vector3(0, verticalSpeed, 0));
  thrownStones.push({ mesh: stone, motion: new PlanetaryProjectile(stone.position, velocity, frame), remaining: 3 });
  scene.add(stone);
  animationAction = 'attack';
  animationActionTime = 0.45;
  toast('Stone thrown');
}

function useWeapon() {
  if (selectedWeapon === 'stones') throwStone();
  else meleeAttack();
}

function meleeAttack() {
  if (!gameStarted || gameplayBlocked() || driving || buildMode || climbing) return;
  if (prone || proneBlend >= 0.05) { toast('Stand up first'); return; }
  if (attackCooldown > 0) return;
  const enemy = enemies.find(item => worldDistance(item.position, player.position) < 2.8);
  if (enemy) {
    const toEnemy = enemy.position.clone().sub(player.position).setY(0);
    if (toEnemy.lengthSq() === 0) return;
    const heading = Math.atan2(toEnemy.x, toEnemy.z);
    player.rotation.y = heading;
    if (rayIsObstructed(player.position.x, player.position.y + 1, player.position.z,
      enemy.position.x, enemy.position.y + 1, enemy.position.z, structures, buildingRecords)) {
      toast('Attack blocked');
      return;
    }
    attackCooldown = 0.6;
    animationAction = 'attack';
    animationActionTime = 0.5;
    pendingMelee = { target: enemy, kind: 'enemy', damage: selectedWeapon === 'axe' ? 2 : selectedWeapon === 'stick' ? 1 : 1, time: 0.28 };
    return;
  }
  const hostile = hostileWorkerInReach();
  if (hostile) {
    const target = hostile.actor;
    if (rayIsObstructed(player.position.x, player.position.y + 1, player.position.z,
      target.position.x, target.position.y + 1, target.position.z, structures, buildingRecords)) {
      toast('Attack blocked');
      return;
    }
    player.rotation.y = Math.atan2(target.position.x - player.position.x, target.position.z - player.position.z);
    attackCooldown = 0.6;
    animationAction = 'attack';
    animationActionTime = 0.5;
    pendingMelee = { target, kind: 'worker', damage: 1, time: 0.28 };
    return;
  }
  const animal = wildlife.find(item => geographicDistanceMeters(
    item.geographic ?? planetPositionToGeographic(item.x, item.z), playerGeographic) < 2);
  if (animal) {
    if (rayIsObstructed(player.position.x, player.position.y + 1, player.position.z,
      animal.x, world.heightAt(animal.x, animal.z) + 1, animal.z, structures, buildingRecords)) {
      toast('Attack blocked');
      return;
    }
    attackCooldown = 0.6;
    player.rotation.y = Math.atan2(animal.x - player.position.x, animal.z - player.position.z);
    animationAction = 'attack';
    animationActionTime = 0.5;
    pendingMelee = { target: animal, kind: 'animal', damage: selectedWeapon === 'axe' ? 2 : selectedWeapon === 'stick' ? 1 : 1, time: 0.28 };
    return;
  }
  attackCooldown = 0.6;
  animationAction = 'attack';
  animationActionTime = 0.5;
}

function hostileWorkerInReach() {
  return workerEntries().find(({ actor, state }) => (state.health ?? 100) > 0
    && (state.grudgeSeconds ?? 0) > 0 && worldDistance(actor.position, player.position) < 2.8);
}

function nearestGatherTarget() {
  const deposit = world.findNearestDeposit(player.position.x, player.position.z, 3.2);
  const natural = world.findNearest(player.position.x, player.position.z, 3.2);
  if (deposit && (!natural || planetDistanceMeters(world.resourceLocation(deposit), player.position)
    < world.resourceDistance(natural, player.position.x, player.position.z))) {
    return { kind: 'deposit' as const, object: deposit };
  }
  return natural ? { kind: 'resource' as const, object: natural } : null;
}

const depositNames: Record<DepositKind, string> = {
  stone: 'stone', clay: 'clay', sand: 'sand', coal: 'coal',
  copperOre: 'copper ore', ironOre: 'iron ore', limestone: 'limestone',
};

function updateGatherHint(dt: number) {
  gatherHintTimer -= dt;
  if (gatherHintTimer > 0) return;
  gatherHintTimer = 0.25;
  const target = nearestGatherTarget();
  let label = 'Gather';
  let accessible = 'Primary action';
  gatherHint = 'gather';
  if (target?.kind === 'deposit') {
    const mineral = target.object.userData.mineral as DepositKind;
    const name = depositNames[mineral];
    const requirement = miningToolRequirement(mineral, tools.includes('pickaxe'), selectedWeapon === 'pickaxe');
    const verb = requiresPickaxe(mineral) ? 'mine' : 'gather';
    label = requirement === 'equip' ? 'Equip pickaxe' : name[0].toUpperCase() + name.slice(1);
    accessible = `${verb[0].toUpperCase()}${verb.slice(1)} ${name}${requirement === 'craft' ? ', pickaxe required' : requirement === 'equip' ? ', select pickaxe in Tools' : ''}`;
    gatherHint = requirement === 'craft' ? `${name} (pickaxe required)`
      : requirement === 'equip' ? `${name} (select pickaxe in Tools)` : `${verb} ${name}`;
  } else if (target?.object.userData.resource === 'wood') {
    const tree = target.object;
    const harvest = world.treeHarvestState(tree);
    const name = harvest?.phase === 'logs' ? 'cut wood' : harvest?.phase === 'fallen' ? 'trunk' : 'tree';
    if (harvest?.phase !== 'logs' && selectedWeapon !== 'saw') {
      label = 'Saw needed';
      accessible = `Saw ${name}, saw required`;
      gatherHint = `saw ${name} (saw required)`;
    } else if (world.resourceDistance(tree, player.position.x, player.position.z) >= TREE_WORK_REACH) {
      label = 'Get closer';
      accessible = `Move closer to ${name}`;
      gatherHint = `move closer to ${name}`;
    } else if (world.isTreeFalling(tree)) {
      label = 'Wait';
      accessible = 'Wait for tree to fall';
      gatherHint = 'wait for tree to fall';
    } else if (harvest?.phase === 'logs') {
      label = 'Collect';
      accessible = `Collect cut wood, ${harvest.remaining} remaining`;
      gatherHint = `collect wood (${harvest.remaining} left)`;
    } else {
      label = harvest?.phase === 'fallen' ? 'Saw trunk' : 'Saw tree';
      accessible = `Saw ${name}`;
      gatherHint = `saw ${name}`;
    }
  }
  if (enemies.some(item => worldDistance(item.position, player.position) < 2.8)
    || wildlife.some(item => geographicDistanceMeters(item.geographic ?? planetPositionToGeographic(item.x, item.z), playerGeographic) < 2)) {
    gatherHint = 'attack';
  }
  const actionLabel = actionA.querySelector('span')!;
  if (actionLabel.textContent !== label) actionLabel.textContent = label;
  if (actionA.getAttribute('aria-label') !== accessible) actionA.setAttribute('aria-label', accessible);
}

function gather(includeCombat = true) {
  if (!gameStarted || gameplayBlocked() || driving || buildMode || climbing) return;
  if (prone || proneBlend >= 0.05) { toast('Stand up first'); return; }
  if (includeCombat && (enemies.some(item => worldDistance(item.position, player.position) < 2.8)
    || hostileWorkerInReach()
    || wildlife.some(item => geographicDistanceMeters(item.geographic ?? planetPositionToGeographic(item.x, item.z), playerGeographic) < 2))) {
    meleeAttack();
    return;
  }
  const target = nearestGatherTarget();
  if (target?.kind === 'deposit') {
    if (attackCooldown > 0) return;
    const requirement = miningToolRequirement(target.object.userData.mineral as DepositKind, tools.includes('pickaxe'), selectedWeapon === 'pickaxe');
    if (requirement) {
      toast(requirement === 'craft' ? 'Craft a pickaxe to mine this deposit' : 'Select the pickaxe in Tools to mine this deposit');
      return;
    }
    const amount = ironPickaxe ? 2 : 1;
    if (!packCanCollect(amount)) return;
    const result = world.mineDeposit(target.object, selectedWeapon === 'pickaxe' && tools.includes('pickaxe'));
    if (!result) return;
    if (result.needsPickaxe) { toast('Craft a pickaxe to mine this deposit'); return; }
    attackCooldown = 0.6;
    animationAction = selectedWeapon === 'pickaxe' ? 'mine' : 'gather';
    animationActionTime = 0.6;
    effects.burst(result.position.clone().add(new THREE.Vector3(0, 0.6, 0)), 'stone');
    onboarding.gathered = true;
    if (result.mineral === 'stone') resources.stone += amount;
    else mineralInventory[result.mineral] += amount;
    toast(`+${amount} ${result.mineral} · ${result.progress}/3`);
    updateResources();
    updateObjective();
    void saveGame(false);
    return;
  }
  const natural = target?.object;
  if (natural?.userData.resource === 'wood') {
    if (attackCooldown > 0) return;
    const harvest = world.treeHarvestState(natural);
    if (harvest?.phase === 'logs' && !packCanCollect(Math.min(3, harvest.remaining))) return;
    const result = world.workTree(natural, selectedWeapon === 'saw', player.position);
    if (!result) return;
    if (result.kind === 'needs-saw') { toast('Select the starter saw in Tools to cut trees'); return; }
    if (result.kind === 'out-of-reach') { toast('Move closer to the tree or logs'); return; }
    if (result.kind === 'falling') { toast('Wait for the tree to fall'); return; }
    if (result.kind === 'limit') { toast('Collect some cut wood before starting another tree'); return; }
    const target = nearestPlanetPosition(result.position.x, result.position.z, player.position.x, player.position.z);
    if (Math.hypot(target.x - player.position.x, target.z - player.position.z) > 0.01) {
      player.rotation.y = Math.atan2(target.x - player.position.x, target.z - player.position.z);
    }
    attackCooldown = 0.75;
    animationAction = result.kind === 'collected' ? 'gather' : 'saw';
    animationActionTime = 0.75;
    if (result.kind !== 'collected') player.userData.sawTarget = result.position.clone();
    if (result.kind !== 'collected') effects.burst(result.position, 'wood');
    if (result.kind === 'felling') toast(`Sawing tree · ${result.progress}/3`);
    else if (result.kind === 'felled') toast('Tree falling · saw the trunk when it lands');
    else if (result.kind === 'sawing') toast(`Sawing trunk · ${result.progress}/2`);
    else if (result.kind === 'cut') toast(`Trunk cut · collect ${result.total} wood`);
    else {
      resources.wood += result.amount;
      onboarding.gathered = true;
      toast(`+${result.amount} wood · ${result.remaining} left`);
    }
    updateResources();
    updateObjective();
    void saveGame(false);
    return;
  }
  if (natural) {
    const amount = natural.userData.resource === 'stone' && tools.includes('pickaxe') ? 4 : 2;
    if (!packCanCollect(amount * (natural.userData.resource === 'stone' ? 2 : 1))) return;
  }
  const found = world.gatherNearest(player.position.x, player.position.z, 3.2);
  if (!found) { toast('Move closer to a tree, rock, or berry bush'); return; }
  animationAction = found.resource === 'stone' && selectedWeapon === 'pickaxe' ? 'mine' : 'gather';
  animationActionTime = 0.6;
  const amount = found.resource === 'wood' ? (tools.includes('axe') ? 5 : 3)
    : found.resource === 'stone' && tools.includes('pickaxe') ? 4 : 2;
  effects.burst(found.position.clone().add(new THREE.Vector3(0, found.resource === 'food' ? 0.45 : 0.6, 0)), found.resource);
  onboarding.gathered = true;
  resources[found.resource] += amount;
  if (found.resource === 'stone') stones += amount;
  toast(`+${amount} ${found.resource}`);
  updateResources();
  updateObjective();
  void saveGame(false);
}

function stoneActionAvailable() {
  return gameStarted && !gameplayBlocked() && !driving && !buildMode && !climbing && toolMode === 'normal';
}

function nearestPhysicalStone() {
  const dropped = handledStones.dropped
    .map(stone => ({ stone, distance: Math.hypot(planetDistanceMeters(stone, player.position), stone.y - player.position.y) }))
    .filter(candidate => candidate.distance < 3.2)
    .sort((a, b) => a.distance - b.distance)[0];
  const natural = world.findNearest(player.position.x, player.position.z, 3.2, 'stone');
  const naturalDistance = natural ? Math.hypot(world.resourceDistance(natural, player.position.x, player.position.z),
    natural.position.y - player.position.y) : Infinity;
  return dropped && dropped.distance <= naturalDistance
    ? { kind: 'dropped' as const, stone: dropped.stone }
    : natural && naturalDistance < 3.2 ? { kind: 'natural' as const, object: natural } : null;
}

function refreshStoneHandling() {
  const status = document.querySelector('#stoneHandlingStatus')!;
  const hubOpen = !document.querySelector('#toolHub')!.classList.contains('hidden');
  const candidate = handledStones.hand || !hubOpen ? null : nearestPhysicalStone();
  const message = handledStones.hand
    ? `Stone in ${handledStones.hand} hand · G swap · H pack · J drop`
    : candidate ? 'Stone within reach · F pick up · H take from Pack'
      : 'No stone within reach · H take from Pack';
  if (message !== lastStoneHandlingStatus) { lastStoneHandlingStatus = message; status.textContent = message; }
  stoneTargetMarker.visible = Boolean(candidate && gameStarted && !driving && !buildMode
    && toolMode === 'normal' && hubOpen);
  if (candidate && stoneTargetMarker.visible) {
    const position = candidate.kind === 'natural' ? world.resourceLocation(candidate.object) : candidate.stone;
    const point = nearestPlanetPosition(position.x, position.z, player.position.x, player.position.z);
    const height = candidate.kind === 'dropped' ? candidate.stone.y : world.heightAt(point.x, point.z);
    stoneTargetMarker.position.set(point.x, height + 0.08, point.z);
  }
}

function updateHeldStoneVisual() {
  if (!handledStones.hand || driving) {
    heldStoneMesh.visible = false;
    return;
  }
  const authored = player.getObjectByName('authored-character');
  const bone = handledStones.hand === 'right' ? 'hand_r' : 'hand_l';
  const fallback = handledStones.hand === 'right' ? 'elbowR' : 'elbowL';
  const hand = authored?.getObjectByName(bone) ?? player.getObjectByName(fallback);
  if (!hand) { heldStoneMesh.visible = false; return; }
  if (heldStoneMesh.parent !== hand) hand.add(heldStoneMesh);
  heldStoneMesh.position.set(0, authored ? 0 : -0.25, authored ? 0 : 0.06);
  heldStoneMesh.visible = true;
}

function installPhysicalStoneVisual() {
  if (hasGroundStoneVisual) return;
  const visual = world.copyGroundStoneVisual();
  if (!visual) return;
  visual.geometry.center();
  visual.geometry.scale(0.3, 0.3, 0.3);
  visual.geometry.computeBoundingBox();
  droppedStoneOffset = -(visual.geometry.boundingBox?.min.y ?? -0.15) * heldStoneMesh.scale.y;
  const previousGeometry = heldStoneMesh.geometry;
  const previousMaterial = heldStoneMesh.material;
  heldStoneMesh.geometry = visual.geometry;
  heldStoneMesh.material = visual.material;
  for (const model of droppedStoneModels.values()) {
    model.geometry = visual.geometry;
    model.material = visual.material;
  }
  previousGeometry.dispose();
  previousMaterial.dispose();
  hasGroundStoneVisual = true;
}

function refreshDroppedStoneModels(resample = false) {
  if (!handledStones.dropped.length && !droppedStoneModels.size) return;
  const ids = new Set(handledStones.dropped.map(stone => stone.id));
  for (const [id, model] of droppedStoneModels) {
    if (!ids.has(id)) { droppedStoneGroup.remove(model); droppedStoneModels.delete(id); }
  }
  for (const stone of handledStones.dropped) {
    let model = droppedStoneModels.get(stone.id);
    if (!model) {
      model = new THREE.Mesh(heldStoneMesh.geometry, heldStoneMesh.material);
      model.name = 'dropped-stone';
      model.scale.copy(heldStoneMesh.scale);
      droppedStoneModels.set(stone.id, model);
      droppedStoneGroup.add(model);
      resample = true;
    }
    const point = nearestPlanetPosition(stone.x, stone.z, player.position.x, player.position.z);
    model.visible = planetDistanceMeters(stone, player.position) < 120;
    if (model.visible) {
      if (resample) stone.y = floorSurface(structures, point.x, point.z, stone.y, world.heightAt(point.x, point.z));
      model.position.set(point.x, stone.y + droppedStoneOffset, point.z);
    }
  }
}

function physicalStoneHand() {
  if (handledStones.hand) { toast('Put away or drop the held stone first'); return null; }
  const hand = availableStoneHand(selectedWeapon !== 'fists', torch.equipped);
  if (!hand) toast('Both hands are occupied; put away a tool or torch');
  return hand;
}

function pickUpStone() {
  if (!stoneActionAvailable()) return;
  const hand = physicalStoneHand();
  if (!hand) return;
  const candidate = nearestPhysicalStone();
  if (!candidate) { toast('Move closer to a stone'); return; }
  if (candidate.kind === 'dropped') {
    handledStones.dropped.splice(handledStones.dropped.indexOf(candidate.stone), 1);
    refreshDroppedStoneModels();
  } else {
    const amount = tools.includes('pickaxe') ? 4 : 2;
    if (!packCanCollect(amount * 2 - 1)) return;
    const found = world.gatherNearest(player.position.x, player.position.z, 3.2, 'stone');
    if (!found) { toast('The stone is no longer available'); return; }
    resources.stone += amount - 1;
    stones += amount;
    onboarding.gathered = true;
    updateObjective();
  }
  handledStones.hand = hand;
  updateHeldStoneVisual();
  updateResources();
  refreshStoneHandling();
  toast(`Stone picked up in ${hand} hand`);
  void saveGame(false);
}

function swapStoneHand() {
  if (!stoneActionAvailable()) return;
  if (!handledStones.hand) { toast('Pick up a stone first'); return; }
  const next = handledStones.hand === 'right' ? 'left' : 'right';
  if (next === 'left' ? torch.equipped : selectedWeapon !== 'fists') {
    toast(next === 'left' ? 'Left hand holds the torch' : 'Right hand holds a tool');
    return;
  }
  handledStones.hand = next;
  updateHeldStoneVisual();
  refreshStoneHandling();
  toast(`Stone moved to ${next} hand`);
  void saveGame(false);
}

function transferHeldStone() {
  if (!stoneActionAvailable()) return;
  if (handledStones.hand) {
    if (!packCanCollect(1)) return;
    resources.stone += 1;
    handledStones.hand = null;
    toast('Stone placed in Pack');
  } else {
    const hand = physicalStoneHand();
    if (!hand) return;
    if (resources.stone < 1) { toast('No stone in Pack'); return; }
    resources.stone -= 1;
    handledStones.hand = hand;
    toast(`Stone taken from Pack into ${hand} hand`);
  }
  updateHeldStoneVisual();
  updateResources();
  refreshStoneHandling();
  void saveGame(false);
}

function dropHeldStone() {
  if (!stoneActionAvailable()) return;
  if (!handledStones.hand) { toast('Pick up a stone first'); return; }
  if (handledStones.dropped.length >= MAX_DROPPED_STONES) { toast('Too many dropped stones; pick some up first'); return; }
  const point = movePlanetPosition(player.position, THREE.MathUtils.radToDeg(player.rotation.y), 0.8);
  const canonical = planetCoordinates(point.x, point.z);
  const height = floorSurface(structures, point.x, point.z, player.position.y, world.heightAt(point.x, point.z));
  handledStones.dropped.push({ id: newPieceId(), x: canonical.x, y: height, z: canonical.z });
  handledStones.hand = null;
  refreshDroppedStoneModels();
  updateHeldStoneVisual();
  refreshStoneHandling();
  toast('Stone dropped');
  void saveGame(false);
}

document.querySelector('#stonePick')!.addEventListener('click', pickUpStone);
document.querySelector('#stoneSwap')!.addEventListener('click', swapStoneHand);
document.querySelector('#stonePack')!.addEventListener('click', transferHeldStone);
document.querySelector('#stoneDrop')!.addEventListener('click', dropHeldStone);

function updateObjective() {
  const objective = onboardingObjective(onboarding, resources.wood,
    structures.some(piece => isFloorPiece(piece.kind)), npcState.recruited);
  if (onboarding.mode === 'guide' && objective === null) onboarding.mode = 'complete';
  document.querySelector('#objective')!.classList.toggle('hidden', objective === null);
  if (objective !== null) document.querySelector('#objectiveText')!.textContent = objective;
}

function nearestPost() {
  return buildingRecords.filter(isTorchPost)
    .map(record => ({ record, distance: planetDistanceMeters(record, player.position) }))
    .filter(candidate => candidate.distance < 2.5)
    .sort((a, b) => a.distance - b.distance)[0];
}

function interact() {
  if (!gameStarted || gameplayBlocked() || buildMode || climbing) return;
  if (prone || proneBlend >= 0.05) { toast('Stand up first'); return; }
  if (driving) {
    if (!canExitRover(vehicleSpeed)) {
      toast('⛔ Stop the rover before exiting');
      return;
    }
    clearMovement();
    playerGeographic = moveGeographic(vehicleGeographic, 90, 2);
    const exitPosition = projectGeographicPosition(playerGeographic, vehicle.position);
    player.position.set(exitPosition.x, world.heightAt(exitPosition.x, exitPosition.z), exitPosition.z);
    playerGeographic.altitude = player.position.y;
    scene.add(player);
    driving = false;
    vehicleSpeed = 0;
    document.querySelector('#hud')!.classList.remove('driving');
    document.querySelector('#vehicleIndicator')!.classList.add('hidden');
    document.querySelector('#exitVehicle')!.classList.add('hidden');
    document.querySelector('#actionA span')!.textContent = 'Gather';
    actionA.setAttribute('aria-label', 'Primary action');
    gatherHintTimer = 0;
    document.querySelector('#actionB span')!.textContent = 'Interact';
    actionB.setAttribute('aria-label', 'Interact');
    toast('Exited vehicle');
    return;
  }
  const door = structures.filter(piece => (piece.kind === 'door' && Math.abs(piece.y - player.position.y) < 2)
    || (piece.kind === 'hatch' && Math.abs(piece.y - player.position.y) < 2.7))
    .map(piece => ({ piece, distance: planetDistanceMeters(piece, player.position) }))
    .filter(candidate => candidate.distance < 2.5)
    .sort((a, b) => a.distance - b.distance)[0];
  const smelter = buildingRecords.filter(record => record.kind === 'smelter')
    .map(record => ({ record, distance: planetDistanceMeters(record, player.position) }))
    .filter(candidate => candidate.distance < 3.2).sort((a, b) => a.distance - b.distance)[0];
  const storage = buildingRecords.filter(record => record.kind === 'storage')
    .map(record => ({ record, distance: planetDistanceMeters(record, player.position) }))
    .filter(candidate => candidate.distance < 3.2).sort((a, b) => a.distance - b.distance)[0];
  const post = nearestPost();
  const stationRange = stationDistance(player.position);
  const worker = nearestWorker();
  if (stationRange < 2.5 && stationRange <= Math.min(worldDistance(vehicle.position, player.position),
    worldDistance(npc.position, player.position), smelter?.distance ?? Infinity, post?.distance ?? Infinity,
    storage?.distance ?? Infinity, door?.distance ?? Infinity)) {
    releasePointerLock();
    clearMovement();
    refreshStation();
    document.querySelector('#stationPanel')!.classList.remove('hidden');
    document.querySelector<HTMLButtonElement>('#closeStation')!.focus();
    return;
  }
  if (door && door.distance <= Math.min(worldDistance(vehicle.position, player.position), worldDistance(npc.position, player.position), smelter?.distance ?? Infinity, post?.distance ?? Infinity, storage?.distance ?? Infinity)) {
    if (door.piece.kind === 'hatch') {
      if ([player, npc, ...workerEntries().map(entry => entry.actor)].some(actor => door.piece.open
        ? hatchBlocksBody({ ...door.piece, open: false }, actor.position.x, actor.position.y, actor.position.z)
        : pieceBlocks({ ...door.piece, open: true }, actor.position.x, actor.position.y, actor.position.z))) {
        toast('Step clear of the hatch first');
        return;
      }
      door.piece.open = !door.piece.open;
      structureCollisionDirty = true;
      refreshConstruction();
      toast(door.piece.open ? 'Hatch opened' : 'Hatch closed');
      void saveGame(false);
      return;
    }
    if (door.piece.open && pieceBlocks({ ...door.piece, open: false }, player.position.x, player.position.y, player.position.z)) {
      toast('Step out of the doorway first');
      return;
    }
    if (door.piece.open && [npc, ...workerEntries().filter(entry => (entry.state.health ?? 100) > 0).map(entry => entry.actor)]
      .some(actor => pieceBlocks({ ...door.piece, open: false }, actor.position.x, actor.position.y, actor.position.z))) {
      toast('Someone is in the doorway');
      return;
    }
    door.piece.open = !door.piece.open;
    structureCollisionDirty = true;
    toast(door.piece.open ? 'Door opened' : 'Door closed');
    void saveGame(false);
    return;
  }
  if (post && post.distance <= Math.min(worldDistance(vehicle.position, player.position), worldDistance(npc.position, player.position), smelter?.distance ?? Infinity, storage?.distance ?? Infinity)) {
    if (!togglePostFlame(post.record, torch)) { toast('Equip and ignite your torch first'); return; }
    postLightTimer = 0;
    toast(post.record.lit ? 'Torch post lit' : 'Torch post extinguished');
    void saveGame(false);
    return;
  }
  if (storage && storage.distance <= Math.min(worldDistance(vehicle.position, player.position), worldDistance(npc.position, player.position), smelter?.distance ?? Infinity)) {
    releasePointerLock();
    clearMovement();
    activeStorage = storage.record;
    activeStorage.contents ??= emptyStock();
    document.querySelector('#storagePanel')!.classList.remove('hidden');
    refreshStorage();
    document.querySelector<HTMLButtonElement>('#closeStorage')!.focus();
  } else if (smelter && smelter.distance <= Math.min(worldDistance(vehicle.position, player.position), worldDistance(npc.position, player.position))) {
    releasePointerLock();
    activeSmelter = smelter.record;
    refreshSmelter();
    clearMovement();
    document.querySelector('#smelterPanel')!.classList.remove('hidden');
  } else if (worldDistance(vehicle.position, player.position) < 3.2) {
    pronePending = false;
    lastJumpPress = -Infinity;
    playerGeographic = { ...vehicleGeographic };
    scene.remove(player);
    driving = true;
    vehicleSpeed = 0;
    document.querySelector('#hud')!.classList.add('driving');
    document.querySelector('#vehicleIndicator')!.classList.remove('hidden');
    document.querySelector('#exitVehicle')!.classList.remove('hidden');
    document.querySelector('#actionA span')!.textContent = 'Drive';
    actionA.setAttribute('aria-label', 'Accelerate');
    gatherHint = 'gather';
    gatherHintTimer = 0;
    document.querySelector('#actionB span')!.textContent = 'Brake';
    actionB.setAttribute('aria-label', 'Brake or reverse');
    toast('Driving rover');
  } else if (worldDistance(npc.position, player.position) < 3) {
    releasePointerLock();
    refreshNpcPanel();
    clearMovement();
    document.querySelector('#npcPanel')!.classList.remove('hidden');
  } else if (worker) {
    releasePointerLock();
    clearMovement();
    selectedWorker = worker.state.id;
    refreshAinoPanel();
    document.querySelector('#ainoPanel')!.classList.remove('hidden');
    document.querySelector<HTMLButtonElement>('#closeAino')!.focus();
  } else if (currentResidence()?.status === 'complete') {
    openResidencePanel();
  } else {
    if (stationRange < STATION_RADIUS + 1) { toast('The service station ground is protected'); return; }
    world.dig(player.position.x, player.position.z);
    animationAction = 'mine';
    animationActionTime = 0.6;
    effects.burst(player.position, 'soil');
    toast('Excavated terrain');
  }
}

function updateResources(retryRoof = true) {
  if (retryRoof) retryPendingRoofs();
  updateWeaponControl();
  document.querySelector('#resourceCounts')!.innerHTML =
    `<div><b>🌲</b><span>${resources.wood}</span></div><div><b>◆</b><span>${resources.stone}</span></div><div><b>◒</b><span>${resources.food}</span></div><div><b>💧</b><span>${resources.water}</span></div>`;
  document.querySelector('#resourceSummary')!.textContent = `🌲 ${resources.wood} · ◆ ${resources.stone}`;
  const total = packTotal();
  const capacity = carryingCapacity(backpackEquipped);
  document.querySelector('#packCapacity')!.textContent = `Pack ${total}/${capacity} units${total > capacity ? ` · Over capacity: deposit resources${backpackEquipped ? '' : ' or equip backpack'} to collect more` : ''}`;
  const fill = document.querySelector<HTMLProgressElement>('#packFill')!;
  fill.max = capacity;
  fill.value = total;
  document.querySelector('#packHud')!.textContent = `${total}/${capacity}`;
  document.querySelector('#packHud')!.setAttribute('aria-label', `Pack ${total} of ${capacity} resource units`);
  (document.querySelector('#healthBar') as HTMLElement).style.width = `${health}%`;
  const item = (name: string, count: number, image: IconName) =>
    `<div class="pack-item">${icon(image)}<span>${name} <b>${count}</b></span></div>`;
  document.querySelector('#basicInventory')!.innerHTML =
    item('wood', resources.wood, 'wood') + item('stone', resources.stone, 'stone')
    + item('food', resources.food, 'food') + item('water', resources.water, 'water') + item('throwing stones', stones, 'stones')
    + (serviceStation?.part === 'carried' ? item('repair part', 1, 'mineral') : '');
  document.querySelector('#mineralInventory')!.innerHTML =
    item('clay', mineralInventory.clay, 'mineral') + item('sand', mineralInventory.sand, 'mineral')
    + item('coal', mineralInventory.coal, 'mineral') + item('copper ore', mineralInventory.copperOre, 'mineral')
    + item('iron ore', mineralInventory.ironOre, 'mineral') + item('limestone', mineralInventory.limestone, 'mineral')
    + item('iron ingots', ingots.iron, 'ingot') + item('copper ingots', ingots.copper, 'ingot')
    + item('glass', ingots.glass, 'glass') + (ironPickaxe ? item('iron pickaxe', 1, 'pickaxe') : '');
  document.querySelector('#toolStatus')!.textContent = `Tools: saw${tools.length ? `, ${tools.join(', ')}` : ''}`;
  document.querySelectorAll<HTMLButtonElement>('[data-craft]').forEach(button => {
    button.disabled = tools.includes(button.dataset.craft as Tool);
  });
  refreshEquipmentPanel();
  updateNeedsUi();
  if (activeStorage) refreshStorage();
}

function currentPack(): ResourceStock {
  return packStock(resources, mineralInventory, ingots, stones);
}

function stationPartLoad(): number {
  return serviceStation?.part === 'carried' ? 1 : 0;
}

function packTotal(): number {
  return stockTotal(currentPack()) + stationPartLoad();
}

function packRoom(): number {
  return stockRoom(currentPack(), carryingCapacity(backpackEquipped) - stationPartLoad());
}

function packCanCollect(amount: number): boolean {
  if (packRoom() >= amount) return true;
  toast(`Pack full · Need ${amount} free units. Deposit resources in Storage${backpackEquipped ? '.' : ' or equip backpack.'}`);
  return false;
}

function applyPack(stock: ResourceStock) {
  for (const key of ['wood', 'stone', 'food', 'water'] as const) resources[key] = stock[key];
  for (const key of ['clay', 'sand', 'coal', 'copperOre', 'ironOre', 'limestone'] as const) mineralInventory[key] = stock[key];
  for (const key of ['iron', 'copper', 'glass'] as const) ingots[key] = stock[key];
  stones = stock.throwingStones;
}

function closeStorage() {
  activeStorage = null;
  document.querySelector('#storagePanel')!.classList.add('hidden');
}

const stockLabels: Record<StockKey, string> = {
  wood: 'Wood', stone: 'Stone', food: 'Food', water: 'Water', clay: 'Clay', sand: 'Sand',
  coal: 'Coal', copperOre: 'Copper ore', ironOre: 'Iron ore', limestone: 'Limestone',
  iron: 'Iron ingots', copper: 'Copper ingots', glass: 'Glass', throwingStones: 'Throwing stones',
};

function refreshStorageVisual(building: THREE.Group, contents?: ResourceStock) {
  const signature = contents ? stockKeys.map(key => contents[key]).join(',') : '';
  if (building.userData.stockSignature === signature) return;
  updateStorageVisual(building, contents);
  building.userData.stockSignature = signature;
}

function refreshStorage() {
  if (!activeStorage) return;
  const contents = activeStorage.contents ??= emptyStock();
  const model = buildings[buildingRecords.indexOf(activeStorage)];
  if (!model) {
    console.error('Storage model missing for the active building');
    closeStorage();
    toast('Storage is unavailable');
    return;
  }
  refreshStorageVisual(model, contents);
  const pack = currentPack();
  const stored = stockTotal(contents);
  document.querySelector('#storageCapacity')!.textContent = `Storage ${stored}/${STORAGE_CAPACITY} units`;
  document.querySelector<HTMLProgressElement>('#storageFill')!.value = stored;
  const capacity = carryingCapacity(backpackEquipped);
  document.querySelector('#storagePackCapacity')!.textContent = `Pack ${stockTotal(pack) + stationPartLoad()}/${capacity} units`;
  const grid = document.querySelector('#storageItems')!;
  if (!grid.children.length) {
    grid.innerHTML = stockKeys.map(key => {
      const image: IconName = key === 'wood' || key === 'stone' || key === 'food' || key === 'water' ? key
        : key === 'throwingStones' ? 'stones' : key === 'iron' || key === 'copper' || key === 'glass' ? 'ingot' : 'mineral';
      return `<div class="storage-row" data-stock="${key}"><div>${icon(image)}<span>${stockLabels[key]}<small data-count></small></span></div>
        <button data-deposit="${key}" aria-label="Deposit one ${stockLabels[key]}">↓</button>
        <button data-take="${key}" aria-label="Take one ${stockLabels[key]}">↑</button></div>`;
    }).join('');
  }
  for (const key of stockKeys) {
    const row = grid.querySelector(`[data-stock="${key}"]`)!;
    row.querySelector('[data-count]')!.textContent = `Pack ${pack[key]} · Stored ${contents[key]}`;
    row.querySelector<HTMLButtonElement>('[data-deposit]')!.disabled = pack[key] <= 0 || stockRoom(contents, STORAGE_CAPACITY) < Math.min(1, pack[key]);
    row.querySelector<HTMLButtonElement>('[data-take]')!.disabled = contents[key] <= 0 || stockRoom(pack, capacity - stationPartLoad()) < Math.min(1, contents[key]);
  }
  document.querySelector<HTMLButtonElement>('#depositAll')!.disabled = stockTotal(pack) === 0 || stockRoom(contents, STORAGE_CAPACITY) === 0;
  document.querySelector<HTMLButtonElement>('#takeAll')!.disabled = stockTotal(contents) === 0 || stockRoom(pack, capacity - stationPartLoad()) === 0;
}

function transferStorage(key?: StockKey, take = false) {
  if (!activeStorage || !buildingRecords.includes(activeStorage)
    || planetDistanceMeters(activeStorage, player.position) >= 3.2) {
    closeStorage();
    toast('Move closer to Storage');
    return;
  }
  const contents = activeStorage.contents ??= emptyStock();
  const pack = currentPack();
  const capacity = carryingCapacity(backpackEquipped) - stationPartLoad();
  const amount = key === undefined ? take ? takeAll(contents, pack, capacity) : depositAll(pack, contents)
    : take ? transferStock(contents, pack, key, 1, capacity)
    : transferStock(pack, contents, key, 1, STORAGE_CAPACITY);
  if (amount === 0) { toast(take ? 'Pack full or no stored resources' : 'Storage full or nothing to deposit'); return; }
  applyPack(pack);
  updateResources();
  toast(`${take ? 'Taken' : 'Deposited'} ${amount}${key ? ` ${stockLabels[key]}` : ' resource units'}`);
  void saveGame(false);
}

document.querySelector('#closeStorage')!.addEventListener('click', closeStorage);
document.querySelector('#depositAll')!.addEventListener('click', () => transferStorage());
document.querySelector('#takeAll')!.addEventListener('click', () => transferStorage(undefined, true));
document.querySelector('#storageItems')!.addEventListener('click', event => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button') : null;
  const key = button?.dataset.deposit ?? button?.dataset.take;
  if (key && stockKeys.some(candidate => candidate === key)) transferStorage(key as StockKey, button?.dataset.take !== undefined);
});

function updateNeedsUi() {
  const hunger = Math.ceil(needs.hunger);
  const thirst = Math.ceil(needs.thirst);
  const status = `Fullness ${hunger}% · Hydration ${thirst}%`;
  document.querySelector('#needsHud')!.textContent = `◒ ${hunger}% · 💧 ${thirst}%`;
  document.querySelector('#needsHud')!.setAttribute('aria-label', status);
  document.querySelector('#needsStatus')!.textContent = status;
}

for (const [selector, kind] of [['#eatFood', 'food'], ['#drinkWater', 'water']] as const) {
  document.querySelector(selector)!.addEventListener('click', () => {
    if (!consume(needs, resources, kind)) {
      toast(resources[kind] <= 0 ? (kind === 'food' ? 'No food in Pack' : 'No water in Pack')
        : (kind === 'food' ? 'Not hungry' : 'Not thirsty'));
      return;
    }
    updateResources();
    toast(kind === 'food' ? 'Food eaten' : 'Water drunk');
    void saveGame(false);
  });
}
function nearWaterAt({ x, z }: { x: number; z: number }) {
  return [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]
    .some(([dx, dz]) => world.heightAt(x + dx, z + dz) <= 0);
}
const storageNearWater = createShorelineCache<BuildingRecord>(nearWaterAt);
document.querySelector('#distillWater')!.addEventListener('click', () => {
  const nearWater = nearWaterAt(player.position);
  if (!distillWater(resources, nearWater)) {
    toast(nearWater ? 'Need 1 wood to distil water' : 'Move close to water to distil');
    return;
  }
  updateResources();
  toast('Distilled 1 water using 1 wood');
  void saveGame(false);
});

function closeStation() {
  document.querySelector('#stationPanel')!.classList.add('hidden');
}

function refreshStation() {
  if (!serviceStation) return;
  const station = serviceStation;
  const repair = station.part === 'installed' ? 'Water point repaired' : station.part === 'carried'
    ? 'Repair part carried · bring 4 wood and 2 stone' : 'Find the repair part · bring 4 wood and 2 stone';
  document.querySelector('#stationStatus')!.textContent =
    `${repair}. Food ${station.food} · Water supply ${station.suppliesWater} · Pump water ${station.water}`;
  document.querySelector<HTMLButtonElement>('#stationPart')!.disabled = station.part !== 'available';
  document.querySelector<HTMLButtonElement>('#stationFood')!.disabled = station.food === 0;
  document.querySelector<HTMLButtonElement>('#stationSuppliesWater')!.disabled = station.suppliesWater === 0;
  document.querySelector<HTMLButtonElement>('#stationRepair')!.disabled = station.part === 'installed';
  document.querySelector<HTMLButtonElement>('#stationWater')!.disabled = station.part !== 'installed' || station.water === 0;
}

document.querySelector('#closeStation')!.addEventListener('click', closeStation);
document.querySelector('#stationPart')!.addEventListener('click', () => {
  if (!serviceStation) return;
  const result = takeStationPart(serviceStation, packRoom());
  if (result !== 'taken') { toast(result === 'full' ? 'Pack full · The repair part stays here' : 'Repair part already taken'); return; }
  updateResources();
  refreshStation();
  toast('Repair part taken');
  void saveGame(false);
});
for (const [selector, kind] of [['#stationFood', 'food'], ['#stationSuppliesWater', 'suppliesWater'], ['#stationWater', 'water']] as const) {
  document.querySelector(selector)!.addEventListener('click', () => {
    if (!serviceStation) return;
    const result = takeStationSupply(serviceStation, resources, kind, packRoom());
    if (result !== 'taken') {
      toast(result === 'full' ? 'Pack full · Supplies stay here' : result === 'broken' ? 'Repair the water point first' : 'No supplies left');
      return;
    }
    updateResources();
    refreshStation();
    toast(kind === 'food' ? 'Food taken' : 'Water taken');
    void saveGame(false);
  });
}
document.querySelector('#stationRepair')!.addEventListener('click', () => {
  if (!serviceStation) return;
  const result = repairStation(serviceStation, resources);
  if (result !== 'repaired') {
    toast(result === 'part' ? 'Find the repair part first' : result === 'materials' ? 'Need 4 wood and 2 stone' : 'Water point already repaired');
    return;
  }
  updateResources();
  refreshStation();
  toast('Water point repaired');
  void saveGame(false);
});

function closeResourceDetails() {
  document.querySelector('#resources')!.classList.remove('expanded');
  document.querySelector('#resourceToggle')!.setAttribute('aria-expanded', 'false');
}

const panelNotification = document.createElement('div');
panelNotification.id = 'panelNotification';
panelNotification.className = 'panel-notification';
panelNotification.setAttribute('role', 'status');
panelNotification.setAttribute('aria-live', 'polite');
panelNotification.setAttribute('aria-atomic', 'true');
let lastUiAction: Element | null = null;
document.addEventListener('click', event => {
  lastUiAction = event.target instanceof Element ? event.target.closest('button') : null;
}, true);
let notificationHost: HTMLElement | null = null;
const notificationObserver = new MutationObserver(() => {
  if (panelNotification.closest('.hidden') || (notificationHost && getComputedStyle(notificationHost).display === 'none')) {
    panelNotification.remove();
    notificationObserver.disconnect();
    notificationHost = null;
  }
});
let toastTimer: ReturnType<typeof setTimeout> | undefined;

function toast(message: string) {
  const element = document.querySelector('#toast')!;
  element.textContent = message;
  element.classList.add('visible');
  const surfaces = [
    '.update-panel:not(.hidden)',
    '.atlas-panel:not(.hidden) .atlas-controls',
    '.tool-hub:not(.hidden)',
    '.performance-monitor:not(.hidden)',
    '.character-panel:not(.hidden) .character-options',
    '.screen.active .menu-card',
    '.panel:not(.hidden)',
    '.placement-toolbar:not(.hidden)',
    '.tool-toolbar:not(.hidden)',
  ];
  const activeSurface = surfaces.map(selector => document.querySelector<HTMLElement>(selector))
    .find(surface => surface && getComputedStyle(surface).display !== 'none');
  notificationObserver.disconnect();
  if (activeSurface) {
    panelNotification.textContent = '';
    const action = lastUiAction?.closest('.pack-grid, .build-actions, .tool-hub-grid, .floor-controls, .roof-controls, .placement-buttons, .tool-actions, .paint-presets, .performance-monitor > div, .update-panel > div') ?? lastUiAction;
    const hubHeader = activeSurface.matches('.tool-hub') ? activeSurface.querySelector('header') : null;
    if (hubHeader) hubHeader.insertBefore(panelNotification, hubHeader.querySelector('button'));
    else if (action && activeSurface.contains(action)) action.insertAdjacentElement('afterend', panelNotification);
    else activeSurface.prepend(panelNotification);
    panelNotification.textContent = message;
    panelNotification.scrollIntoView({ block: 'nearest' });
    notificationHost = activeSurface.closest<HTMLElement>('.atlas-panel, .character-panel, .screen') ?? activeSurface;
    notificationObserver.observe(notificationHost, { attributes: true, attributeFilter: ['class'] });
  } else {
    panelNotification.remove();
    notificationHost = null;
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    element.classList.remove('visible');
    panelNotification.remove();
    notificationObserver.disconnect();
    notificationHost = null;
  }, Math.max(1800, Math.min(6000, message.length * 80)));
}

function showMap() {
  if (!gameStarted || gameplayBlocked()) return;
  closeResourceDetails();
  setToolHub(false);
  releasePointerLock();
  atlasDetailCache.clear();
  atlasGesture.reset();
  atlasDestination = null;
  updateAtlasDestination();
  (document.querySelector('#atlasLevel') as HTMLSelectElement).value = atlasState.level;
  refreshAtlasMarkers();
  const tile = hierarchicalTileId(playerGeographic.latitude, playerGeographic.longitude, 4);
  if (!atlasState.explored.includes(tile)) atlasState.explored.push(tile);
  document.querySelector('#atlasPanel')!.classList.remove('hidden');
  drawAtlas();
  void saveGame(false);
}

function atlasPosition() {
  return { ...playerGeographic, altitude: world.heightAt(player.position.x, player.position.z) };
}

const atlasRaster = document.createElement('canvas');
atlasRaster.width = 360;
atlasRaster.height = 180;
let atlasRasterSeed: number | undefined;
const atlasDetailCache = new AtlasDetailCache();
const atlasTileImages = new WeakMap<AtlasTile, { canvas: HTMLCanvasElement; completed: number }>();
let atlasFrame: number | null = null;
let atlasDestination: { latitude: number; longitude: number } | null = null;
let atlasTravelPending = false;
let atlasTravelChoice: 'selection' | 'return' | null = null;

function atlasZoom() {
  return atlasState.detailZoom ?? atlasState.zoom;
}

function setAtlasZoom(value: number) {
  const zoom = THREE.MathUtils.clamp(value, 1, MAX_ATLAS_ZOOM);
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
  atlasState.centerLatitude = THREE.MathUtils.clamp(anchor.latitude - (0.5 - (toY - rect.top) / rect.height) * 180 / atlasZoom(), -90, 90);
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
  if (driving || climbing || buildMode || toolMode !== 'normal') {
    toast('Exit the vehicle, ladder or tool before map travel');
    return;
  }
  atlasTravelChoice = choice;
  document.querySelector('#atlasTeleportConfirm')!.classList.remove('hidden');
  document.querySelector<HTMLElement>('#confirmTeleport')!.focus();
}

function atlasLandingProbe(destination: GeographicPosition, returning: boolean) {
  const nearbyPieces = structures.filter(piece =>
    geographicDistanceMeters(destination, planetPositionToGeographic(piece.x, piece.z)) <= 15);
  return (position: GeographicPosition): LandingProbe => {
    const raw = geographicToPlanetPosition(position.latitude, position.longitude);
    const point = nearestPlanetPosition(raw.x, raw.z, player.position.x, player.position.z);
    const ground = world.heightAt(point.x, point.z);
    if (!Number.isFinite(ground)) return { status: 'unavailable' };
    const projectedPieces = nearbyPieces.map(piece => {
      const projected = nearestPlanetPosition(piece.x, piece.z, point.x, point.z);
      let rotation = piece.rotation;
      if (planetCoordinates(piece.x, piece.z).reflected !== planetCoordinates(projected.x, projected.z).reflected
        && (piece.kind === 'stairs' || piece.kind === 'hatch' || isLadder(piece.kind))) {
        if (rotation === 0) rotation = 2;
        else if (rotation === 2) rotation = 0;
      }
      return { ...piece, ...projected, rotation };
    });
    const referenceY = returning ? destination.altitude : ground;
    const support = floorSurface(projectedPieces, point.x, point.z, referenceY, ground);
    const elevatedReturn = returning && support > ground + 0.1 && Math.abs(support - destination.altitude) < 0.35;
    const water = !elevatedReturn && ground < WATER_LEVEL - 1.2;
    const altitude = water ? SURFACE_SWIM_Y : support;
    const body = { x: point.x, y: altitude, z: point.z };
    if (!water && !elevatedReturn) {
      for (const bearing of [0, 90, 180, 270]) {
        const neighbor = moveGeographic(position, bearing, 0.45);
        const projected = geographicToPlanetPosition(neighbor.latitude, neighbor.longitude);
        const nearby = nearestPlanetPosition(projected.x, projected.z, point.x, point.z);
        const height = world.heightAt(nearby.x, nearby.z);
        if (!Number.isFinite(height)) return { status: 'unavailable' };
        if (Math.abs(height - ground) > 0.8) return { status: 'blocked' };
      }
    }
    if (projectedPieces.some(piece => pieceBlocks(piece, point.x, altitude, point.z, 0.35)
      || hatchBlocksBody(piece, point.x, altitude, point.z, 1.8)
      || floorBlocksBody(piece, body, 1.8)
      || ((isFloorPiece(piece.kind) || piece.kind === 'roof')
        && !(piece.kind === 'hatch' && piece.open)
        && Math.abs(point.x - piece.x) < 1.3 && Math.abs(point.z - piece.z) < 1.3
        && (piece.kind === 'roof' ? piece.y + FLOOR_HEIGHT : piece.y) > altitude + 0.02
        && (piece.kind === 'roof' ? piece.y + FLOOR_HEIGHT : piece.y) < altitude + 1.8))) {
      return { status: 'blocked' };
    }
    if (serviceStation && planetDistanceMeters(serviceStation, point) < STATION_RADIUS + 0.6) return { status: 'blocked' };
    if (planetDistanceMeters(vehicle.position, point) < 2.6 && Math.abs(vehicle.position.y - altitude) < 2.5) {
      return { status: 'blocked' };
    }
    if ((planetDistanceMeters(npc.position, point) < 0.8 && Math.abs(npc.position.y - altitude) < 1.8)
      || workerEntries().some(({ actor, state }) => (state.health ?? 100) > 0
        && planetDistanceMeters(actor.position, point) < 0.8 && Math.abs(actor.position.y - altitude) < 1.8)) {
      return { status: 'blocked' };
    }
    const pose = { position: { ...point, geographic: position }, bottomY: altitude };
    const collision = wildlifeCollision.moveBody({
      body: { id: 'player', pose, radius: 0.35, height: 1.8 },
      to: pose, dt: 0,
    });
    if (collision.status === 'incomplete') return { status: 'unavailable' };
    if (collision.status !== 'clear') return { status: 'blocked' };
    return { status: 'clear', surface: { altitude, water } };
  };
}

async function travelFromAtlas() {
  if (atlasTravelPending || !atlasTravelChoice) return;
  if (driving || climbing || buildMode || toolMode !== 'normal') {
    toast('Exit the vehicle, ladder or tool before map travel');
    return;
  }
  const destination = atlasTravelChoice === 'return' ? atlasState.returnPosition
    : atlasDestination && {
      ...atlasDestination, altitude: 0, planetId: 'new-dawn-earth' as const,
      regionId: regionIdForCoordinates(atlasDestination.latitude, atlasDestination.longitude),
    };
  if (!destination) return;
  const previous = {
    position: player.position.clone(),
    geographic: { ...playerGeographic },
    returnPosition: atlasState.returnPosition && { ...atlasState.returnPosition },
    swimming, grounded, verticalVelocity: playerVerticalVelocity, diving: { ...divingState },
    surfacing, diveStartTime, prone, pronePending, proneBlend, pendingGroundJump,
  };
  const disabled = new Map<HTMLInputElement | HTMLSelectElement | HTMLButtonElement, boolean>();
  const controls = document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
    '#atlasPanel button, #atlasPanel input, #atlasPanel select');
  atlasTravelPending = true;
  for (const control of controls) { disabled.set(control, control.disabled); control.disabled = true; }
  document.querySelector('#atlasPanel')!.setAttribute('aria-busy', 'true');
  let saved = false;
  const restore = () => {
    player.position.copy(previous.position);
    playerGeographic = previous.geographic;
    atlasState.returnPosition = previous.returnPosition;
    swimming = previous.swimming;
    grounded = previous.grounded;
    playerVerticalVelocity = previous.verticalVelocity;
    Object.assign(divingState, previous.diving);
    surfacing = previous.surfacing;
    diveStartTime = previous.diveStartTime;
    prone = previous.prone;
    pronePending = previous.pronePending;
    proneBlend = previous.proneBlend;
    pendingGroundJump = previous.pendingGroundJump;
    world.updateChunks(previous.position.x, previous.position.z, true);
    setJumpLabel();
  };
  try {
    const landing = findAtlasLanding(destination, atlasLandingProbe(destination, atlasTravelChoice === 'return'));
    if (landing.status !== 'clear') {
      toast(landing.status === 'unavailable' ? 'Map travel unavailable: collision data could not be verified'
        : 'No safe landing found near the selected point');
      return;
    }
    const raw = geographicToPlanetPosition(landing.position.latitude, landing.position.longitude);
    const point = nearestPlanetPosition(raw.x, raw.z, previous.position.x, previous.position.z);
    world.updateChunks(point.x, point.z, true);
    player.position.set(point.x, landing.position.altitude, point.z);
    playerGeographic = { ...landing.position };
    atlasState.returnPosition = planetPositionToGeographic(previous.position.x, previous.position.z, previous.position.y);
    swimming = landing.water;
    grounded = !landing.water;
    playerVerticalVelocity = 0;
    Object.assign(divingState, { diving: false, air: MAX_AIR_SECONDS });
    surfacing = false;
    diveStartTime = 0;
    prone = false;
    pronePending = false;
    proneBlend = 0;
    pendingGroundJump = null;
    clearMovement();
    setJumpLabel();
    if (!await saveGame(false)) { restore(); return; }
    saved = true;
    updateRuntimeFrame();
    rebaseWorld();
    projectWorldEntities();
    cameraReady = false;
    atlasTravelChoice = null;
    document.querySelector('#atlasTeleportConfirm')!.classList.add('hidden');
    document.querySelector('#atlasPanel')!.classList.add('hidden');
    toast('Map travel complete');
  } catch (error) {
    console.error('Could not complete map travel', error);
    if (!saved) {
      restore();
      toast('Map travel failed; the previous location was retained');
    } else {
      toast('Map travel was saved; reload to restore the destination');
    }
  } finally {
    atlasTravelPending = false;
    for (const [control, wasDisabled] of disabled) control.disabled = wasDisabled;
    document.querySelector('#atlasPanel')!.removeAttribute('aria-busy');
    updateAtlasDestination();
  }
}

function atlasImage() {
  if (atlasRasterSeed === seed) return atlasRaster;
  const context = atlasRaster.getContext('2d')!;
  const image = context.createImageData(atlasRaster.width, atlasRaster.height);
  for (let latitude = -90; latitude < 90; latitude++) {
    for (let longitude = -180; longitude < 180; longitude++) {
      const color = Number.parseInt(atlasBiomeColors[atlasBiomeAtCell(latitude, longitude, seed)].slice(1), 16);
      const index = ((89 - latitude) * atlasRaster.width + longitude + 180) * 4;
      image.data[index] = color >> 16;
      image.data[index + 1] = (color >> 8) & 255;
      image.data[index + 2] = color & 255;
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  atlasRasterSeed = seed;
  return atlasRaster;
}

function drawAtlas() {
  if (atlasFrame === null) atlasFrame = requestAnimationFrame(renderAtlas);
}

function renderAtlas() {
  atlasFrame = null;
  if (document.querySelector('#atlasPanel')!.classList.contains('hidden')) return;
  const canvas = document.querySelector<HTMLCanvasElement>('#atlasCanvas')!;
  const ctx = canvas.getContext('2d')!;
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  const ocean = ctx.createLinearGradient(0, 0, 0, height);
  ocean.addColorStop(0, '#91aaa0');
  ocean.addColorStop(1, '#557f7a');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, width, height);

  const zoom = atlasZoom();
  const viewWidth = 360 / zoom;
  const viewHeight = 180 / zoom;
  const project = (latitude: number, longitude: number) => ({
    x: ((((longitude - atlasState.centerLongitude + 180) % 360 + 360) % 360 - 180) / viewWidth + 0.5) * width,
    y: ((atlasState.centerLatitude + viewHeight / 2 - latitude) / viewHeight) * height,
  });

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const west = atlasState.centerLongitude - viewWidth / 2;
  const east = atlasState.centerLongitude + viewWidth / 2;
  const north = Math.min(90, atlasState.centerLatitude + viewHeight / 2);
  const south = Math.max(-90, atlasState.centerLatitude - viewHeight / 2);
  for (const shift of [-360, 0, 360]) {
    const left = Math.max(west, -180 + shift);
    const right = Math.min(east, 180 + shift);
    if (left >= right || south >= north) continue;
    ctx.drawImage(atlasImage(), left + 180 - shift, 90 - north, right - left, north - south,
      (left - west) / viewWidth * width, (atlasState.centerLatitude + viewHeight / 2 - north) / viewHeight * height,
      (right - left) / viewWidth * width, (north - south) / viewHeight * height);
  }

  let budget = 512;
  let incomplete = false;
  try {
    for (const placement of visibleAtlasTiles(atlasState.centerLatitude, atlasState.centerLongitude, zoom)) {
      const tile = atlasDetailCache.get(placement.level, placement.x, placement.y, seed);
      if (tile.completed < ATLAS_TILE_SIZE ** 2) {
        if (budget > 0) budget -= sampleAtlasTile(tile, seed, budget, (x, z) => world.heightAt(x, z));
        if (tile.completed < ATLAS_TILE_SIZE ** 2) incomplete = true;
      }
      if (!tile.completed) continue;
      let image = atlasTileImages.get(tile);
      if (!image) {
        const tileCanvas = document.createElement('canvas');
        tileCanvas.width = tileCanvas.height = ATLAS_TILE_SIZE;
        image = { canvas: tileCanvas, completed: 0 };
        atlasTileImages.set(tile, image);
      }
      if (image.completed !== tile.completed) {
        const tileContext = image.canvas.getContext('2d')!;
        const pixels = tileContext.createImageData(ATLAS_TILE_SIZE, ATLAS_TILE_SIZE);
        pixels.data.set(tile.pixels);
        tileContext.putImageData(pixels, 0, 0);
        image.completed = tile.completed;
      }
      ctx.drawImage(image.canvas, placement.left * width, placement.top * height,
        placement.width * width + 0.5, placement.height * height + 0.5);
    }
  } catch (error) {
    console.error('Could not sample atlas terrain', error);
    toast('Map terrain is unavailable');
    incomplete = false;
  }
  canvas.setAttribute('aria-busy', String(incomplete));
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.strokeStyle = '#4e5f54';
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 30) {
    const a = project(-90, lon);
    const b = project(90, lon);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = project(lat, 0).y;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  const position = atlasPosition();
  const player = project(position.latitude, position.longitude);
  ctx.fillStyle = '#f1cf70';
  ctx.strokeStyle = '#263b36';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(player.x, player.y - 11);
  ctx.lineTo(player.x - 7, player.y + 8);
  ctx.lineTo(player.x + 7, player.y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#263b36';
  ctx.font = '700 11px Georgia';
  for (const marker of visibleAtlasMarkers()) {
    const point = project(marker.latitude, marker.longitude);
    if (point.x < 0 || point.x > width || point.y < 0 || point.y > height) continue;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = marker.kind === 'settlement' ? '#b95e48' : '#263b36';
    ctx.fill();
    ctx.fillStyle = '#263b36';
    ctx.fillText(marker.name, point.x + 9, point.y + 3);
  }

  if (atlasDestination) {
    const point = project(atlasDestination.latitude, atlasDestination.longitude);
    if (point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height) {
      ctx.strokeStyle = '#b93b2e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 9, 0, Math.PI * 2);
      ctx.moveTo(point.x - 14, point.y);
      ctx.lineTo(point.x + 14, point.y);
      ctx.moveTo(point.x, point.y - 14);
      ctx.lineTo(point.x, point.y + 14);
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#263b36';
  ctx.font = '700 12px monospace';
  ctx.fillText(`${position.latitude.toFixed(3)}°, ${position.longitude.toFixed(3)}°`, 12, height - 14);
  const levelSeason = seasonsForLatitude(position.latitude, day);
  ctx.fillText(`${climateZone(position.latitude, position.altitude, 800, 0.5, seed)} · ${levelSeason.toUpperCase()}`, 12, height - 34);

  document.querySelector('#atlasZoom')!.textContent = `${zoom < 10 ? Math.round(zoom * 10) / 10 : Math.round(zoom)}×`;
  document.querySelector('#atlasCoordinates')!.innerHTML =
    `LAT ${position.latitude.toFixed(4)}°<br>LON ${position.longitude.toFixed(4)}°<br>REGION ${regionIdForCoordinates(position.latitude, position.longitude)}`;
  if (incomplete) drawAtlas();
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
  if (!serviceStation?.discovered) return atlasState.markers;
  const position = planetPositionToGeographic(serviceStation.x, serviceStation.z);
  const name = document.documentElement.lang === 'fi' ? 'Vanha huoltopiste' : 'Old service station';
  return [...atlasState.markers, { id: 'service-station', name, ...position, kind: 'landmark' }];
}

function closeAtlas() {
  if (atlasTravelPending) return;
  atlasGesture.reset();
  atlasTravelChoice = null;
  document.querySelector('#atlasTeleportConfirm')!.classList.add('hidden');
  document.querySelector('#atlasPanel')!.classList.add('hidden');
  void saveGame(false);
}

function addAtlasMarker() {
  const position = atlasPosition();
  const nameInput = document.querySelector<HTMLInputElement>('#atlasMarkerName')!;
  const name = nameInput.value.trim() || 'Camp';
  if (atlasState.markers.length >= 100) { toast('Marker limit reached'); return; }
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
  void saveGame(false);
  toast('Map marker added');
}

let last = performance.now();
let airClockActive = false;
let accumulator = 0;
const simulationStep = 1 / 30;
const frameSamples = new FrameSamples();
const performanceMonitor = document.querySelector<HTMLElement>('#performanceMonitor')!;
const performanceData = document.querySelector<HTMLElement>('#performanceData')!;
let performanceUpdate = 0;
let benchmark: SustainedBenchmark | null = null;
let benchmarkReport = '30-second test not started.';
let benchmarkContext = '';
function cancelBenchmark(reason: string) {
  if (!benchmark) return;
  benchmark = null;
  benchmarkReport = `30-second test cancelled: ${reason}. Start again during uninterrupted gameplay.`;
}
document.querySelector('#showPerformance')!.addEventListener('click', () => {
  frameSamples.reset();
  performanceUpdate = 0;
  performanceData.textContent = 'Resume gameplay to collect frame timings.';
  performanceMonitor.classList.remove('hidden');
});
document.querySelector('#hidePerformance')!.addEventListener('click', () => {
  cancelBenchmark('monitor hidden');
  performanceMonitor.classList.add('hidden');
  frameSamples.reset();
});
document.querySelector('#startBenchmark')!.addEventListener('click', () => {
  if (!gameStarted || gameplayBlocked() || document.hidden) {
    toast('Resume gameplay before starting the test');
    return;
  }
  benchmark = new SustainedBenchmark();
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  benchmarkContext = `Quality ${graphicsQuality}, render ${size.x} x ${size.y}, pixel ratio ${renderer.getPixelRatio().toFixed(2)}`;
  benchmarkReport = '30-second test starting; keep playing without pausing.';
  performanceUpdate = 0;
});
document.addEventListener('visibilitychange', () => {
  airClockActive = false;
  last = performance.now();
  if (document.hidden) cancelBenchmark('page hidden');
});
window.addEventListener('resize', () => cancelBenchmark('viewport changed'));
function updateDivingAir(seconds: number) {
  const underwater = !driving && divingState.diving && player.position.y < WATER_LEVEL - 0.35;
  const damage = advanceAir(divingState, underwater, seconds);
  if (damage > 0) {
    rest.stillSeconds = 0;
    health = Math.max(0, health - damage);
    if (health === 0) rescuePlayer();
    else (document.querySelector('#healthBar') as HTMLElement).style.width = `${health}%`;
  }
  document.querySelector('#healthVital')!.classList.toggle('hidden', underwater);
  const airVital = document.querySelector<HTMLElement>('#airVital')!;
  airVital.classList.toggle('hidden', !underwater);
  airVital.classList.toggle('critical', underwater && divingState.air <= 5);
  document.querySelector<HTMLElement>('#airBar')!.style.width = `${divingState.air / MAX_AIR_SECONDS * 100}%`;
  document.querySelector('#airSeconds')!.textContent = `${Math.ceil(divingState.air)}s`;
  if (underwater && seconds > 0) {
    airSaveTimer += seconds;
    if (airSaveTimer >= 5) { airSaveTimer = 0; void saveGame(false); }
  } else airSaveTimer = 0;
}
document.querySelector('#copyPerformance')!.addEventListener('click', () => {
  if (!navigator.clipboard) { toast('Clipboard unavailable; select the report text'); return; }
  void navigator.clipboard.writeText(performanceData.textContent ?? '').then(
    () => toast('Performance report copied'),
    error => { console.error('Could not copy performance report', error); toast('Copy failed; select the report text'); },
  );
});
function animate(now: number) {
  requestAnimationFrame(animate);
  const elapsedSeconds = Math.max(0, (now - last) / 1000);
  const dt = Math.min(0.05, elapsedSeconds);
  last = now;
  if (preview && !document.querySelector('#characterPanel')!.classList.contains('hidden')) preview.render(now);
  if (!gameStarted || gameplayBlocked() || document.hidden) {
    airClockActive = false;
    accumulator = 0;
    frameSamples.reset();
    cancelBenchmark('gameplay interrupted');
    renderer.render(scene, camera);
    return;
  }
  updateDivingAir(airClockActive ? elapsedSeconds : 0);
  airClockActive = true;
  if (!performanceMonitor.classList.contains('hidden')) frameSamples.record(now);
  if (benchmark) {
    const state = benchmark.record(now);
    if (state === 'overflow') cancelBenchmark('sample capacity exceeded');
    else if (state === 'complete') {
      const timing = benchmark.summary();
      if (timing) {
        benchmarkReport = `30-second test complete (${(benchmark.elapsedMs / 1000).toFixed(1)} s, ${timing.count} frames)\n`
          + `FPS avg ${timing.averageFps.toFixed(1)}  median ${timing.medianFps.toFixed(1)}\n`
          + `Frame avg ${timing.meanMs.toFixed(1)} ms  p95 ${timing.p95Ms.toFixed(1)} ms  spikes >50 ms ${timing.spikes}\n`
          + benchmarkContext;
      } else {
        benchmarkReport = '30-second test failed: no valid frame samples.';
      }
      benchmark = null;
      performanceUpdate = 0;
    }
  }
  accumulator += dt;
  while (accumulator >= simulationStep) {
    updateGame(simulationStep);
    accumulator -= simulationStep;
  }
  renderer.render(scene, camera);
  if (!performanceMonitor.classList.contains('hidden') && now - performanceUpdate >= 1000) {
    performanceUpdate = now;
    const timing = frameSamples.summary();
    const vegetation = world.vegetationStats();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    performanceData.textContent = [
      benchmark ? `30-second test running: ${(benchmark.elapsedMs / 1000).toFixed(1)} s; keep playing.` : benchmarkReport,
      timing ? `FPS ${timing.fps.toFixed(1)}  avg ${timing.averageFps.toFixed(1)}  median ${timing.medianFps.toFixed(1)}`
        : 'Collecting frame timings...',
      timing ? `Frame avg ${timing.meanMs.toFixed(1)} ms  p95 ${timing.p95Ms.toFixed(1)} ms (${timing.count} frames)` : '',
      'Live scene snapshot:',
      `Calls ${renderer.info.render.calls}  triangles ${renderer.info.render.triangles}`,
      `Geometries ${renderer.info.memory.geometries}  textures ${renderer.info.memory.textures}`,
      `Chunks ${world.loadedChunkCount}  cover instances ${vegetation.cover}`,
      `Authored trees near ${vegetation.near}  mid ${vegetation.mid}`,
      `Render ${size.x} x ${size.y}  pixel ratio ${renderer.getPixelRatio().toFixed(2)}`,
      `Quality ${graphicsQuality}  terrain atlases ${world.terrainReady ? 'ready' : 'loading or fallback'}`,
      'Frame timings are browser observations, not GPU timings.',
    ].filter(Boolean).join('\n');
  }
}
requestAnimationFrame(animate);

function rescuePlayer() {
  climbing = null;
  prone = false;
  pronePending = false;
  swimming = false;
  swimmingBlend = 0;
  Object.assign(divingState, { diving: false, air: MAX_AIR_SECONDS });
  surfacing = false;
  lastJumpPress = -Infinity;
  setJumpLabel();
  if (driving) {
    driving = false;
    vehicleSpeed = 0;
    scene.add(player);
    document.querySelector('#hud')!.classList.remove('driving');
    document.querySelector('#vehicleIndicator')!.classList.add('hidden');
    document.querySelector('#exitVehicle')!.classList.add('hidden');
    document.querySelector('#actionA span')!.textContent = 'Gather';
    actionA.setAttribute('aria-label', 'Primary action');
    document.querySelector('#actionB span')!.textContent = 'Interact';
    actionB.setAttribute('aria-label', 'Interact');
    clearMovement();
  }
  const spawn = safeSpawn(seed);
  if (spawn) {
    player.position.set(spawn.x, world.heightAt(spawn.x, spawn.z), spawn.z);
    playerGeographic = planetPositionToGeographic(spawn.x, spawn.z, player.position.y);
  }
  health = 100;
  needs.hunger = Math.max(needs.hunger, 25);
  needs.thirst = Math.max(needs.thirst, 25);
  toast('You were rescued and returned to camp');
  updateResources();
  void saveGame(false);
}

function damagePlayer(damage: number, message: string) {
  if (enemyHitCooldown > 0) return;
  rest.stillSeconds = 0;
  enemyHitCooldown = 1.5;
  health = Math.max(0, health - damage);
  animationAction = 'hurt';
  animationActionTime = 0.45;
  if (health === 0) {
    rescuePlayer();
  } else toast(message);
  updateResources();
}

function spawnEnemyProjectile(enemy: THREE.Group, damage: number) {
  if (enemyProjectiles.length >= 12) return;
  updateRuntimeFrame();
  const mesh = new THREE.Mesh(projectileGeometry, projectileMaterial);
  mesh.position.copy(enemy.position).add(new THREE.Vector3(0, 1.3, 0));
  const origin = runtimeFrame.tangent.toLocal(enemy.position);
  const point = playerDetectionPoint();
  const target = runtimeFrame.tangent.toLocal(point);
  const velocity = new THREE.Vector3(target.x - origin.x, point.y - mesh.position.y, target.z - origin.z)
    .normalize().multiplyScalar(5);
  enemyProjectiles.push({ mesh, motion: new PlanetaryProjectile(mesh.position, velocity, runtimeFrame.tangent, 0), remaining: 3, damage });
  scene.add(mesh);
}

function alienNaturalSiteClear(point: { x: number; z: number }) {
  const result = world.collisionObstacles({ from: point, to: point, radius: 0.35, limit: 64 });
  if (!result.complete) {
    reportCollisionUnavailable(result.reason);
    return false;
  }
  return result.obstacles.length === 0;
}

function spawnEnemy(kind: EnemyKind, x: number, z: number) {
  const enemy = createEnemy(kind);
  if (kind === 'raider') useAuthoredCharacter(enemy, { ...defaultAppearance('sage'), hair: 'shaved', clothing: 'fur', hat: 'hood' });
  if (kind === 'alien') attachAuthoredAlien(enemy);
  enemy.position.set(x, world.heightAt(x, z), z);
  enemy.userData.health = enemyProfiles[kind].health;
  enemy.userData.attackTimer = 0;
  enemy.userData.attackAnimation = 0;
  enemy.userData.hurtAnimation = 0;
  enemy.userData.awareness = newEnemyAwareness();
  enemy.userData.senseTimer = 0;
  enemy.userData.ambush = null;
  enemy.userData.targetKind = 'player';
  enemy.userData.attackTarget = 'player';
  if (kind === 'alien') {
    const shelter = new ShelterIndex();
    shelter.refresh(structures);
    const point = playerDetectionPoint();
    const origin = { x, y: enemy.position.y + 0.75, z };
    const cover = selectAlienCover(origin, player.position, candidate => {
      const y = world.heightAt(candidate.x, candidate.z);
      if (y <= 0.2 || Math.abs(y - enemy.position.y) > 1 || shelter.roomAt(candidate.x, y, candidate.z)
        || shelter.coverAt(candidate.x, y + 0.5, candidate.z)) return false;
      if (buildingRecords.some(building => planetDistanceMeters(candidate, building) < 3)) return false;
      const station = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, candidate.x, candidate.z);
      if (station && planetDistanceMeters(candidate, station) < 8) return false;
      if (!alienNaturalSiteClear(candidate)) return false;
      if (resolvePlanetActorMove(candidate.x, candidate.z, candidate.x, candidate.z, y, structures, buildingRecords).blocked) return false;
      return !enemySightBlocked(origin, { ...candidate, y: y + 0.75 }, structures, buildingRecords, (px, pz) => world.heightAt(px, pz));
    }, candidate => enemySightBlocked({ ...candidate, y: world.heightAt(candidate.x, candidate.z) + 0.75 },
      point, structures, buildingRecords, (px, pz) => world.heightAt(px, pz)));
    if (cover) enemy.userData.ambush = {
      phase: 'seeking', cover, watch: { x: player.position.x, z: player.position.z }, remaining: 8,
    } satisfies AlienAmbush;
  }
  enemy.rotation.y = THREE.MathUtils.degToRad(planetBearingDegrees(enemy.position, player.position));
  enemies.push(enemy);
  scene.add(enemy);
}

function hurtWorker(entry: { state: WorkerState; runtime: WorkerRuntime }) {
  if (!hitAutonomousNpc(entry.state)) return;
  if (vacateDeadOwner(structures, entry.state)) refreshConstruction();
  entry.runtime.blockedTime = 0;
  entry.runtime.attackCooldown = 0;
  entry.runtime.grudgeSaveTimer = 0;
  const name = workerDisplayName(entry.state);
  toast((entry.state.health ?? 0) === 0 ? `${name} has died` : `${name} remembers your attack`);
  void saveGame(false);
}

function hurtWorkerByAlien(entry: { state: WorkerState; runtime: WorkerRuntime }, damage: number) {
  if (!damageAutonomousNpc(entry.state, damage)) return;
  if (vacateDeadOwner(structures, entry.state)) refreshConstruction();
  entry.runtime.blockedTime = 0;
  const name = workerDisplayName(entry.state);
  toast((entry.state.health ?? 0) === 0 ? `${name} has died` : `An alien attacked ${name}`);
  void saveGame(false);
}

function updateThrownStones(dt: number) {
  for (let i = thrownStones.length - 1; i >= 0; i--) {
    const projectile = thrownStones[i];
    const previous = projectile.mesh.position.clone();
    const position = projectile.motion.step(dt);
    projectile.mesh.position.set(position.x, position.y, position.z);
    projectile.remaining -= dt;
    const ground = world.heightAt(projectile.mesh.position.x, projectile.mesh.position.z);
    const direction = projectile.mesh.position.clone().sub(previous);
    stoneRay.set(runtimeFrame.projectedToRender(previous), direction.clone().normalize());
    stoneRay.far = direction.length();
    const naturalObjects = world.group.children.filter(object => {
      if (!object.userData.resource && !object.userData.depositId) return false;
      const position = world.resourceLocation(object);
      return (position.x - previous.x) ** 2 + (object.position.y - previous.y) ** 2 + (position.z - previous.z) ** 2 < 16;
    });
    const terrainHit = projectile.mesh.position.y < ground;
    const structureHit = rayIsObstructed(previous.x, previous.y, previous.z, projectile.mesh.position.x,
      projectile.mesh.position.y, projectile.mesh.position.z, structures, buildingRecords);
    const naturalIntersection = stoneRay.intersectObjects(naturalObjects, true)[0];
    const naturalHit = Boolean(naturalIntersection);
    const obstructed = terrainHit || structureHit || naturalHit;
    let hitEnemy: THREE.Group | undefined;
    let hitWorker: ReturnType<typeof workerEntries>[number] | undefined;
    if (!obstructed) {
      const segment = new THREE.Line3(previous, projectile.mesh.position);
      let first = Infinity;
      const workers = workerEntries().filter(entry => (entry.state.health ?? 100) > 0 && entry.actor.visible);
      const candidates = [...enemies, ...workers.map(entry => entry.actor)];
      for (const candidate of candidates) {
        const worker = workers.find(entry => entry.actor === candidate);
        const center = candidate.position.clone().add(new THREE.Vector3(0, 1, 0));
        const horizontalLength = direction.x ** 2 + direction.z ** 2;
        const t = worker && horizontalLength > 0
          ? THREE.MathUtils.clamp(((center.x - previous.x) * direction.x + (center.z - previous.z) * direction.z) / horizontalLength, 0, 1)
          : segment.closestPointToPointParameter(center, true);
        const point = segment.at(t, new THREE.Vector3());
        const hit = worker
          ? Math.hypot(point.x - center.x, point.z - center.z) < 0.45
            && point.y >= candidate.position.y + 0.1 && point.y <= candidate.position.y + 1.8
          : point.distanceToSquared(center) < 0.65 ** 2;
        if (!hit || t >= first) continue;
        first = t;
        hitWorker = worker;
        hitEnemy = worker ? undefined : candidate;
      }
    }
    if (obstructed || hitEnemy || hitWorker || projectile.remaining <= 0) {
      if (import.meta.env.DEV) {
        const { x, y, z } = projectile.mesh.position;
        lastStoneImpact = { x, y, z, kind: terrainHit ? 'terrain' : structureHit ? 'structure' : naturalHit ? 'natural' : hitEnemy || hitWorker ? 'enemy' : 'expired' };
      }
      if (hitEnemy) {
        hitEnemy.userData.health = (hitEnemy.userData.health as number) - 2;
        hitEnemy.userData.hurtAnimation = 0.35;
        if (hitEnemy.userData.health <= 0) {
          scene.remove(hitEnemy);
          disposeCharacter(hitEnemy);
          enemies.splice(enemies.indexOf(hitEnemy), 1);
        }
        toast('Stone hit!');
      }
      if (hitWorker) hurtWorker(hitWorker);
      if (hitEnemy || hitWorker) effects.burst(projectile.mesh.position, 'damage');
      else if (terrainHit) effects.burst(new THREE.Vector3(projectile.mesh.position.x, ground, projectile.mesh.position.z), 'soil');
      else if (structureHit) effects.burst(projectile.mesh.position, 'wood');
      else if (naturalIntersection) {
        let target: THREE.Object3D | null = naturalIntersection.object;
        while (target && !target.userData.resource && !target.userData.depositId) target = target.parent;
        const kind = target?.userData.resource === 'wood' ? 'wood' : target?.userData.resource === 'food' ? 'food' : 'stone';
        effects.burst(runtimeFrame.renderToProjected(naturalIntersection.point), kind);
      }
      scene.remove(projectile.mesh);
      thrownStones.splice(i, 1);
    }
  }
}

function updateEnemyProjectiles(dt: number) {
  if (!enemyProjectiles.length) return;
  const playerTarget = playerDetectionPoint();
  for (let i = enemyProjectiles.length - 1; i >= 0; i--) {
    const projectile = enemyProjectiles[i];
    const point = projectile.mesh.position;
    const previous = point.clone();
    let impact: 'soil' | 'wood' | null = null;
    const result = stepEnemyProjectile(point, projectile.motion, projectile.remaining, dt,
      new THREE.Vector3(playerTarget.x, playerTarget.y, playerTarget.z), position => {
        if (position.y < world.heightAt(position.x, position.z)) { impact = 'soil'; return true; }
        const station = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, position.x, position.z);
        if (station && planetDistanceMeters(station, position) < 5
          && position.y >= world.heightAt(station.x, station.z)
          && position.y <= world.heightAt(station.x, station.z) + 2.6
          && serviceStationWall(position.x, position.z, station, 0.06)) { impact = 'wood'; return true; }
        if (rayIsObstructed(previous.x, previous.y, previous.z,
          position.x, position.y, position.z, structures, buildingRecords)) { impact = 'wood'; return true; }
        return false;
      });
    projectile.remaining = result.remaining;
    if (result.finished) {
      if (result.hit) damagePlayer(projectile.damage, 'A necromancer struck you!');
      if (result.hit) effects.burst(point, 'damage');
      else if (impact) effects.burst(point, impact);
      scene.remove(projectile.mesh);
      enemyProjectiles.splice(i, 1);
    }
  }
}

function projectWorldEntities() {
  projectServiceStation();
  const project = (object: THREE.Object3D, preserveY = false) => {
    const point = nearestPlanetPosition(object.position.x, object.position.z, player.position.x, player.position.z);
    const changed = point.x !== object.position.x || point.z !== object.position.z;
    if (changed) {
      if (planetCoordinates(object.position.x, object.position.z).reflected !== planetCoordinates(point.x, point.z).reflected) {
        object.rotation.y = Math.PI - object.rotation.y;
      }
      object.position.set(point.x, preserveY ? object.position.y : world.heightAt(point.x, point.z), point.z);
    }
    return changed;
  };
  project(npc);
  for (const { actor, state } of workerEntries()) {
    project(actor, true);
    state.x = actor.position.x;
    state.y = actor.position.y;
    state.z = actor.position.z;
  }
  if (!driving) project(vehicle);
  let powerLinesChanged = false;
  buildings.forEach((building, index) => {
    if (!project(building)) return;
    buildingRecords[index].x = building.position.x;
    buildingRecords[index].z = building.position.z;
    buildingRecords[index].y = building.position.y;
    buildingRecords[index].rotation = building.rotation.y;
    powerLinesChanged = true;
  });
  if (powerLinesChanged) updatePowerLines();
  let structuresChanged = false;
  for (const piece of structures) {
    const point = nearestPlanetPosition(piece.x, piece.z, player.position.x, player.position.z);
    if (piece.x !== point.x || piece.z !== point.z) {
      if (planetCoordinates(piece.x, piece.z).reflected !== planetCoordinates(point.x, point.z).reflected) {
        if (piece.kind === 'stairs' || piece.kind === 'hatch' || isLadder(piece.kind)) {
          if (piece.rotation === 0) piece.rotation = 2;
          else if (piece.rotation === 2) piece.rotation = 0;
        }
        if (piece.roofShape?.axis === 1) {
          const [left, middle, right] = piece.roofShape.heights;
          piece.roofShape = { ...piece.roofShape, heights: [right, middle, left] };
        }
      }
      piece.x = point.x;
      piece.z = point.z;
      structuresChanged = true;
    }
  }
  if (structuresChanged) {
    refreshConstruction();
  }
  if (powerLinesChanged || structuresChanged) structureCollisionDirty = true;
  let roadsChanged = false;
  for (const road of roads) {
    const point = nearestPlanetPosition(road.x, road.z, player.position.x, player.position.z);
    if (road.x === point.x && road.z === point.z) continue;
    road.x = point.x;
    road.z = point.z;
    roadsChanged = true;
  }
  if (roadsChanged) {
    const slots = roadSlots(roads);
    for (const road of roads) {
      const model = roadModels.get(road.id);
      if (!model) throw new Error(`Missing road model: ${road.id}`);
      road.rotation = connectionLayout(road.x, road.z, slots).rotation;
      model.position.set(road.x, road.height + 0.035, road.z);
      model.rotation.y = road.rotation;
    }
  }
}

function roverSurfaceAt(x: number, z: number, referenceY: number) {
  let surface = floorSurface(structures, x, z, referenceY, world.heightAt(x, z));
  for (const road of roads) {
    const height = road.height + 0.035;
    if (Math.abs(x - road.x) <= 1 && Math.abs(z - road.z) <= 1
      && height <= referenceY + 0.55 && height > surface) surface = height;
  }
  return surface;
}

function updateRoverVisual(dt: number, signedTravel: number, steeringTurn: number, reset = false) {
  const pose = { x: vehicle.position.x, y: vehicle.position.y, z: vehicle.position.z, yaw: vehicle.rotation.y };
  roverWheelSamplePoints(pose, roverWheelPoints);
  for (const key of roverWheelKeys) {
    const point = roverWheelPoints[key];
    roverWheelGround[key] = roverSurfaceAt(point.x, point.z, pose.y);
  }
  if (reset) roverVisual.reset(pose, roverWheelGround);
  else roverVisual.update({
    pose, wheelGroundY: roverWheelGround, steeringYawRad: roverSteeringYaw,
    steeringTurnRad: steeringTurn, signedProjectedTravel: signedTravel, speedMps: vehicleSpeed, dt,
  });
}

function projectGeographicPosition(position: GeographicPosition, reference: THREE.Vector3) {
  const projected = geographicToPlanetPosition(position.latitude, position.longitude);
  return nearestPlanetPosition(projected.x, projected.z, reference.x, reference.z);
}

function worldDistance(a: THREE.Vector3, b: THREE.Vector3) {
  return Math.hypot(planetDistanceMeters(a, b), a.y - b.y);
}

function playerDetectionPoint() {
  const center = prone ? movePlanetPosition(player.position, THREE.MathUtils.radToDeg(player.rotation.y), 1, playerGeographic) : player.position;
  return { x: center.x, y: player.position.y + (prone ? 0.3 + Math.tan(proneSlope) : 1.2), z: center.z };
}

function transportCameraAngle(angle: number, start: GeographicPosition, destination: GeographicPosition) {
  const bearing = transportBearing(start, destination, THREE.MathUtils.radToDeg(angle));
  return THREE.MathUtils.degToRad(bearing);
}

function transportCharacterYaw(yaw: number, start: GeographicPosition, destination: GeographicPosition) {
  const bearing = transportBearing(start, destination, THREE.MathUtils.radToDeg(yaw));
  return THREE.MathUtils.degToRad(bearing);
}

function updateRuntimeFrame() {
  if (geographicDistanceMeters(runtimeFrame.tangent.origin, playerGeographic) < 24) return;
  const next = runtimeFrame.relocate(player.position);
  for (const projectile of thrownStones) {
    if (planetDistanceMeters(projectile.mesh.position, player.position) < 1000) projectile.motion.rebase(next);
  }
  for (const projectile of enemyProjectiles) {
    if (planetDistanceMeters(projectile.mesh.position, player.position) < 1000) projectile.motion.rebase(next);
  }
}

function rebaseWorld() {
  runtimeFrame.updateRenderOrigin(player.position);
  scene.position.set(-renderOrigin.x, 0, -renderOrigin.z);
}

function updateGame(dt: number) {
  if (pendingGroundJump !== null && performance.now() >= pendingGroundJump) commitGroundJump();
  updateRuntimeFrame();
  const deprivation = advanceNeeds(needs, dt);
  if (deprivation > 0) {
    rest.stillSeconds = 0;
    health = Math.max(0, health - deprivation);
    if (health === 0) rescuePlayer();
    else (document.querySelector('#healthBar') as HTMLElement).style.width = `${health}%`;
  }
  needsDisplayTimer -= dt;
  if (needsDisplayTimer <= 0) { updateNeedsUi(); needsDisplayTimer = 1; }
  const wind = Math.max(0, 0.7 + 0.9 * Math.sin(gameMinutes / 1440 * Math.PI * 2));
  effects.update(dt, player.position, wind, graphicsQuality);
  waterEffects.update(dt);
  if (pendingMelee) {
    pendingMelee.time -= dt;
    if (pendingMelee.time <= 0) {
      const pending = pendingMelee;
      pendingMelee = null;
      if (pending.kind === 'enemy') {
        const enemy = pending.target as THREE.Group;
        if (enemies.includes(enemy)) {
          const blocked = rayIsObstructed(player.position.x, player.position.y + 1, player.position.z,
            enemy.position.x, enemy.position.y + 1, enemy.position.z, structures, buildingRecords);
          if (!blocked && worldDistance(enemy.position, player.position) <= 2.8) {
            enemy.userData.health = (enemy.userData.health as number) - pending.damage;
            enemy.userData.hurtAnimation = 0.35;
            effects.burst(enemy.position.clone().add(new THREE.Vector3(0, 1, 0)), 'damage');
            if (enemy.userData.health <= 0) {
              scene.remove(enemy);
              disposeCharacter(enemy);
              enemies.splice(enemies.indexOf(enemy), 1);
              toast(`${enemy.userData.enemyKind as string} defeated`);
            } else toast('Hit!');
          }
        }
      } else if (pending.kind === 'worker') {
        const entry = workerEntries().find(item => item.actor === pending.target);
        const actor = entry?.actor;
        if (entry && actor && (entry.state.health ?? 100) > 0 && (entry.state.grudgeSeconds ?? 0) > 0
          && worldDistance(actor.position, player.position) < 2.8
          && !rayIsObstructed(player.position.x, player.position.y + 1, player.position.z,
            actor.position.x, actor.position.y + 1, actor.position.z, structures, buildingRecords)) {
          effects.burst(actor.position.clone().add(new THREE.Vector3(0, 1, 0)), 'damage');
          hurtWorker(entry);
        }
      } else {
        const animal = pending.target as AnimalState;
        if (wildlife.includes(animal)) {
          const blocked = rayIsObstructed(player.position.x, player.position.y + 1, player.position.z,
            animal.x, world.heightAt(animal.x, animal.z) + 1, animal.z, structures, buildingRecords);
          if (!blocked && geographicDistanceMeters(
            animal.geographic ?? planetPositionToGeographic(animal.x, animal.z), playerGeographic) <= 2.2) {
            animal.health -= pending.damage;
            effects.burst(new THREE.Vector3(animal.x, world.heightAt(animal.x, animal.z) + 0.6, animal.z), 'damage');
            if (animal.health <= 0) {
              wildlife.splice(wildlife.indexOf(animal), 1);
              removeAnimal(animal.id);
              if (animal.species !== 'wolf') {
                resources.food += animal.species === 'deer' ? 3 : 1;
                updateResources();
              }
              toast(animal.species === 'wolf' ? 'Wolf driven off' : 'Food collected');
            } else toast(`${animal.species} hit`);
          }
        }
      }
    }
  }
  for (const building of buildingRecords) {
    if (building.smelting && advanceSmelting(building.smelting, ingots, dt)) {
      delete building.smelting;
      updateResources();
      toast('Smelting complete');
      void saveGame(false);
    }
  }
  attackCooldown = Math.max(0, attackCooldown - dt);
  enemyHitCooldown = Math.max(0, enemyHitCooldown - dt);
  spawnCooldown = Math.max(0, spawnCooldown - dt);
  animationActionTime = Math.max(0, animationActionTime - dt);
  gameMinutes += dt * gameSpeed;
  if (gameMinutes >= 1440) { gameMinutes -= 1440; day++; }
  const hour = Math.floor(gameMinutes / 60);
  const minute = Math.floor(gameMinutes % 60);
  document.querySelector('#timeText')!.textContent = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const mapPosition = atlasPosition();
  const season = Math.abs(mapPosition.latitude) >= 23.5 ? seasonsForLatitude(mapPosition.latitude, day) : seasonForDay(day);
  const weatherBase = weatherForDay(day, seed);
  const positionHeight = world.heightAt(player.position.x, player.position.z);
  const climate = climateZone(mapPosition.latitude, positionHeight, 800, 0.5, seed);
  const weather = climate === 'hot-desert' || climate === 'savanna' || climate === 'steppe'
    ? (weatherBase === 'Rain' || weatherBase === 'Storm' || weatherBase === 'Snow' ? 'Clear' : weatherBase)
    : climate === 'polar-ice' || climate === 'tundra'
      ? (weatherBase === 'Rain' || weatherBase === 'Storm' ? 'Snow' : weatherBase)
      : weatherBase;
  document.querySelector('#seasonText')!.textContent = `${season.toUpperCase()} · DAY ${day} · ${weather.toUpperCase()}`;
  world.setSeason(season);
  precipitation.update(weather, driving ? vehicle.position : player.position, dt, constructionRenderer.shelter, wind);
  const shelterPosition = driving ? vehicle.position : player.position;
  const shelter = constructionRenderer.shelter.status(shelterPosition.x, shelterPosition.y, shelterPosition.z);
  const shelterStatus = document.querySelector<HTMLElement>('#shelterStatus')!;
  shelterStatus.classList.toggle('hidden', shelter === 'outside');
  if (shelterStatus.textContent !== shelter.toUpperCase()) shelterStatus.textContent = shelter.toUpperCase();
  const celestial = celestialState(gameMinutes, day, mapPosition.latitude);
  const lighting = environmentLighting(gameMinutes, weather, celestial.sun.y);
  const moonlit = moonlitSceneLighting(lighting, celestial.illumination, celestial.moon.y);
  if (scene.fog instanceof THREE.Fog) {
    const fog = atmosphericFogRange(fogStart, fogEnd, renderDistance, graphicsQuality, weather, lighting.daylight, positionHeight);
    scene.fog.near = THREE.MathUtils.damp(scene.fog.near, fog.near, 1.5, dt);
    scene.fog.far = THREE.MathUtils.damp(scene.fog.far, fog.far, 1.5, dt);
  }
  ambient.intensity = THREE.MathUtils.damp(ambient.intensity, moonlit.hemisphere, 5, dt);
  sun.intensity = THREE.MathUtils.damp(sun.intensity, lighting.sunlight, 5, dt);
  moon.intensity = THREE.MathUtils.damp(moon.intensity, moonlit.moonlight, 5, dt);
  const casting = shadowSource(celestial.sun.y, lighting.sunlight, celestial.moon.y, moonlit.moonlight);
  sun.castShadow = casting === 'sun';
  moon.castShadow = casting === 'moon';
  ambient.color.lerpColors(nightAmbient, dayAmbient, lighting.daylight);
  ambient.groundColor.lerpColors(nightGround, dayGround, lighting.daylight);
  sun.color.lerpColors(noonSun, twilightSun, lighting.twilight);
  nightSky.setHSL(0.60 - 0.07 * lighting.daylight, 0.38, lighting.skyBrightness);
  nightSky.lerp(twilightSky, lighting.twilight * 0.35);
  if (scene.background instanceof THREE.Color) scene.background.lerp(nightSky, 1 - Math.exp(-5 * dt));
  if (scene.fog instanceof THREE.Fog && scene.background instanceof THREE.Color) scene.fog.color.copy(scene.background);

  let actualMovement = 0;
  let roverTravel = 0;
  let roverTurn = 0;
  let inputX = gameplayBlocked() ? 0 : move.x;
  let inputZ = gameplayBlocked() ? 0 : move.y;
  if (!gameplayBlocked()) {
    if (keys.has('KeyA') || keys.has('ArrowLeft')) inputX -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) inputX += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) inputZ -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) inputZ += 1;
  }
  const length = Math.hypot(inputX, inputZ);
  playerRunning = !gameplayBlocked() && (keys.has('ShiftLeft') || keys.has('ShiftRight')
    || stickPointer !== null && move.length() >= 0.85);
  if (prone) playerRunning = false;
  const speed = swimming ? 2.4 : prone ? 0.9 : playerRunning ? 6.5 : 4;
  if (climbing) {
    actualMovement = advanceLadder(inputZ, dt);
    previousInput.set(0, 0);
  } else if (driving) {
    const throttle = !gameplayBlocked() && brakeTouch ? -1 : !gameplayBlocked() && accelerateTouch ? 1 : -inputZ;
    const proposal = proposeRoverDrive({ speedMps: vehicleSpeed, steerYawRad: roverSteeringYaw },
      { throttle, steer: inputX }, dt);
    const proposedYaw = vehicle.rotation.y + proposal.turnRad;
    const dx = Math.cos(proposedYaw);
    const dz = -Math.sin(proposedYaw);
    const headingBearing = Math.atan2(dx, dz) * 180 / Math.PI;
    let transportedHeading = headingBearing;
    const travelBearing = headingBearing + (proposal.signedMeters < 0 ? 180 : 0);
    const oldVehicleGeographic = vehicleGeographic;
    const nextPosition = runtimeFrame.move(vehicle.position, oldVehicleGeographic, travelBearing, Math.abs(proposal.signedMeters));
    const nextGeographic = nextPosition.geographic;
    const nextX = nextPosition.x;
    const nextZ = nextPosition.z;
    const nextY = roverSurfaceAt(nextX, nextZ, vehicle.position.y);
    transportedHeading = transportBearing(oldVehicleGeographic, nextGeographic, headingBearing);
    const stationCenter = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, vehicle.position.x, vehicle.position.z);
    const blocked = roverPathBlocked(vehicle.position, nextPosition, (x, z) => world.heightAt(x, z) <= -0.5
      || Boolean(stationCenter && serviceStationWall(x, z, stationCenter, 1)))
      || roverHitsExistingObjects(vehicle.position, nextPosition, vehicle.position.y, buildingRecords, structures);
    if (!blocked) {
      roverTravel = Math.hypot(nextX - vehicle.position.x, nextZ - vehicle.position.z) * Math.sign(proposal.signedMeters);
      roverTurn = proposal.turnRad;
      vehicle.position.x = nextX;
      vehicle.position.z = nextZ;
      vehicle.position.y = nextY;
      vehicleGeographic = { ...nextGeographic, altitude: vehicle.position.y };
      vehicle.rotation.y = THREE.MathUtils.degToRad(transportedHeading) - Math.PI / 2;
      cameraAngle = transportCameraAngle(cameraAngle, oldVehicleGeographic, nextGeographic);
      movementBasis = transportCameraAngle(movementBasis, oldVehicleGeographic, nextGeographic);
    }
    const committed = commitRoverDrive(proposal, blocked);
    vehicleSpeed = committed.speedMps;
    roverSteeringYaw = committed.steerYawRad;
    document.querySelector('#vehicleIndicator')!.textContent = `SPEED ${Math.abs(vehicleSpeed).toFixed(1)}`;
    if (cameraSettings.autoFollow && Math.abs(vehicleSpeed) > 0.15 && performance.now() > manualCameraUntil) {
      cameraAngle = dampAngle(cameraAngle, THREE.MathUtils.degToRad(transportedHeading) + Math.PI, 2.2, dt);
    }
    previousInput.set(0, 0);
  } else if (prone && proneBlend > 0.95 && length > 0.08) {
    inputX /= Math.max(1, length);
    inputZ /= Math.max(1, length);
    const inputDirection = new THREE.Vector2(inputX, inputZ).normalize();
    if (document.pointerLockElement === canvas || previousInput.lengthSq() === 0 || previousInput.distanceTo(inputDirection) > 0.35) {
      movementBasis = cameraAngle;
      previousInput.copy(inputDirection);
    }
    const direction = cameraRelativeMovement(inputX, inputZ, movementBasis);
    const bearing = Math.atan2(direction.x, direction.y) * 180 / Math.PI;
    const next = runtimeFrame.move(player.position, playerGeographic, bearing, speed * Math.min(1, length) * dt);
    const nextY = floorSurface(structures, next.x, next.z, player.position.y, world.heightAt(next.x, next.z));
    const backward = Math.cos(THREE.MathUtils.degToRad(bearing) - player.rotation.y) < -0.5;
    const yaw = backward ? player.rotation.y : dampAngle(player.rotation.y, THREE.MathUtils.degToRad(bearing), 10, dt);
    const oldCenter = movePlanetPosition(player.position, THREE.MathUtils.radToDeg(player.rotation.y), 1);
    const newCenter = movePlanetPosition(next, THREE.MathUtils.radToDeg(yaw), 1);
    const slope = proneSurface({ x: next.x, y: nextY, z: next.z }, THREE.MathUtils.radToDeg(yaw));
    crawlBlock = slope === undefined ? 'surface' : null;
    if (slope !== undefined) {
      const result = wildlifeCollision.moveBody({
        body: { id: 'player', pose: { position: oldCenter, bottomY: player.position.y,
          bearingDegrees: THREE.MathUtils.radToDeg(player.rotation.y) }, radius: 0.3, height: 0.5,
          capsule: { halfLength: 0.75 } },
        to: { position: newCenter, bottomY: nextY, bearingDegrees: THREE.MathUtils.radToDeg(yaw) }, dt,
      });
      if (result.status === 'incomplete') reportCollisionUnavailable(result.reason ?? 'unavailable');
      const clear = result.status === 'clear' || (result.status === 'separating'
        && planetDistanceMeters(result.pose.position, newCenter) < 0.001
        && Math.abs(THREE.MathUtils.degToRad(result.pose.bearingDegrees ?? 0) - yaw) < 0.001);
      if (!clear) crawlBlock = `${result.status}:${result.blocker ?? result.reason ?? ''}`;
      if (clear) {
        const oldGeographic = playerGeographic;
        player.position.set(next.x, nextY, next.z);
        playerGeographic = { ...next.geographic, altitude: nextY };
        player.rotation.y = yaw;
        proneSlope = slope;
        cameraAngle = transportCameraAngle(cameraAngle, oldGeographic, next.geographic);
        movementBasis = transportCameraAngle(movementBasis, oldGeographic, next.geographic);
        actualMovement = length;
      }
    }
  } else if (!prone && proneBlend < 0.05 && length > 0.08) {
    inputX /= Math.max(1, length);
    inputZ /= Math.max(1, length);
    const inputDirection = new THREE.Vector2(inputX, inputZ).normalize();
    if (document.pointerLockElement === canvas || previousInput.lengthSq() === 0 || previousInput.distanceTo(inputDirection) > 0.35) {
      movementBasis = cameraAngle;
      previousInput.copy(inputDirection);
    }
    const direction = cameraRelativeMovement(inputX, inputZ, movementBasis);
    const dx = direction.x;
    const dz = direction.y;
    const target = player;
    const moveBearing = Math.atan2(dx, dz) * 180 / Math.PI;
    const nextPosition = runtimeFrame.move(target.position, playerGeographic, moveBearing, speed * Math.min(1, length) * dt);
    const nextX = nextPosition.x;
    const nextZ = nextPosition.z;
    const stationCenter = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, nextX, nextZ);
    const nextSupport = grounded ? floorSurface(structures, nextX, nextZ, target.position.y, world.heightAt(nextX, nextZ)) : target.position.y;
    const collides = buildingRecords.some(b => Math.hypot(nextX - b.x, nextZ - b.z) < (b.kind === 'shelter' ? 2 : b.kind === 'storage' ? 1.6 : 1))
      || structures.some(piece => pieceBlocks(piece, nextX, target.position.y, nextZ))
      || structures.some(piece => hatchBlocksBody(piece, nextX, nextSupport, nextZ))
      || (!swimming && floorBlocksMove(structures, target.position, { x: nextX, y: nextSupport, z: nextZ }, grounded))
      || (swimming && structures.some(piece => (isFloorPiece(piece.kind) || piece.kind === 'stairs')
        && !(piece.kind === 'hatch' && piece.open)
        && Math.abs(nextX - piece.x) < 1.3 && Math.abs(nextZ - piece.z) < 1.3
        && target.position.y + 0.3 > piece.y && target.position.y - 0.3 < piece.y + 0.18))
      || Boolean(stationCenter && serviceStationWall(nextX, nextZ, stationCenter));
    if (!collides && (!divingState.diving || world.heightAt(nextX, nextZ) < target.position.y + 0.3)) {
      const nextY = nextSupport;
      const result = wildlifeCollision.moveBody({
        body: wildlifeCollision.playerBody(), to: { position: nextPosition, bottomY: nextY }, dt,
        // Retain legacy player/world collision until projected polar resource density is resolved.
        includeStatic: false,
        canOccupy: point => (!divingState.diving || world.heightAt(point.x, point.z) < target.position.y + 0.3)
          && (swimming || !floorBlocksMove(structures, target.position, {
            x: point.x, z: point.z,
            y: grounded ? floorSurface(structures, point.x, point.z, target.position.y, world.heightAt(point.x, point.z)) : target.position.y,
          }, grounded)),
      });
      if (result.status === 'incomplete') reportCollisionUnavailable(result.reason ?? 'unavailable');
      if (result.status !== 'incomplete' && result.travelledM > 1e-5) {
        const position = result.pose.position;
        const oldGeographic = playerGeographic;
        const resolvedGeographic = position.geographic ?? planetPositionToGeographic(position.x, position.z);
        const resolvedBearing = result.status === 'slid' ? geographicBearing(oldGeographic, resolvedGeographic) : moveBearing;
        const transportedMoveBearing = transportBearing(oldGeographic, resolvedGeographic, resolvedBearing);
        target.position.x = position.x;
        target.position.z = position.z;
        cameraAngle = transportCameraAngle(cameraAngle, oldGeographic, resolvedGeographic);
        movementBasis = transportCameraAngle(movementBasis, oldGeographic, resolvedGeographic);
        target.rotation.y = dampAngle(transportCharacterYaw(target.rotation.y, oldGeographic, resolvedGeographic),
          THREE.MathUtils.degToRad(transportedMoveBearing), 10, dt);
        playerGeographic = { ...resolvedGeographic, altitude: world.heightAt(position.x, position.z) };
        actualMovement = length;
        if (!buildMode && document.pointerLockElement !== canvas && cameraSettings.autoFollow && performance.now() > manualCameraUntil) {
          cameraAngle = dampAngle(cameraAngle, THREE.MathUtils.degToRad(transportedMoveBearing) + Math.PI, 2.2, dt);
        }
      }
    }
    if (grounded) target.position.y = floorSurface(structures, target.position.x, target.position.z, target.position.y, world.heightAt(target.position.x, target.position.z));
  } else previousInput.set(0, 0);

  if (!driving && !climbing) {
    const ground = world.heightAt(player.position.x, player.position.z);
    const support = floorSurface(structures, player.position.x, player.position.z, player.position.y, ground);
    const wasSwimming = swimming;
    swimming = ground < WATER_LEVEL - 1.2 && player.position.y <= WATER_LEVEL + 0.45
      && !(support > WATER_LEVEL - 1.2 && player.position.y >= support - 0.02);
    if (swimming !== wasSwimming) setJumpLabel();
    if (swimming) {
      pronePending = false;
      prone = false;
      const barriers = structures.filter(piece => (isFloorPiece(piece.kind) || piece.kind === 'roof')
        && !(piece.kind === 'hatch' && piece.open)
        && Math.abs(piece.x - player.position.x) < 1.3 && Math.abs(piece.z - player.position.z) < 1.3)
        .map(piece => {
          const height = piece.kind === 'roof' ? piece.y + FLOOR_HEIGHT : piece.y;
          return { bottom: height, top: height + 0.18 };
        });
      let nextY = THREE.MathUtils.damp(player.position.y, SURFACE_SWIM_Y, 4, dt);
      if (divingState.diving) {
        diveStartTime = Math.max(0, diveStartTime - dt);
        const vertical = surfacing ? 1 : diveStartTime > 0 ? -1
          : -Math.sin(cameraPitch) * Math.max(0, -inputZ);
        nextY = player.position.y + vertical * 1.6 * dt;
      }
      player.position.y = constrainSwimHeight(player.position.y, nextY, ground, SURFACE_SWIM_Y, barriers);
      if (divingState.diving && surfacing && player.position.y >= SURFACE_SWIM_Y - 0.01) {
        divingState.diving = false;
        surfacing = false;
        setJumpLabel();
        void saveGame(false);
      }
      playerVerticalVelocity = 0;
      grounded = false;
    } else {
      if (divingState.diving) {
        divingState.diving = false;
        surfacing = false;
        setJumpLabel();
      }
      playerVerticalVelocity -= 16 * dt;
      let nextY = player.position.y + playerVerticalVelocity * dt;
      const ceiling = floorCeiling(structures, player.position.x, player.position.z, player.position.y, nextY);
      if (ceiling !== undefined) {
        nextY = ceiling;
        playerVerticalVelocity = 0;
      }
      const walkedGround = floorSurface(structures, player.position.x, player.position.z, nextY, ground);
      if (nextY <= walkedGround) {
        player.position.y = walkedGround;
        playerVerticalVelocity = 0;
        grounded = true;
        if (pronePending) enterProne();
      } else {
        player.position.y = nextY;
        grounded = false;
      }
    }
  }

  if (driving) {
    player.position.copy(vehicle.position).add(new THREE.Vector3(0, 1, 0));
    playerGeographic = { ...vehicleGeographic };
  }
  const waterFloor = floorSurface(structures, player.position.x, player.position.z, player.position.y,
    world.heightAt(player.position.x, player.position.z));
  const touchingWater = !driving && player.position.y <= 0.65 && player.position.y > WATER_LEVEL - 1
    && waterFloor < WATER_LEVEL;
  footprints.update(dt, player.position, !driving && grounded && !touchingWater && !gameplayBlocked(), (x, z) => {
    const height = world.heightAt(x, z);
    if (floorSurface(structures, x, z, player.position.y, height) > height + 0.05) return undefined;
    return footprintSurface(biomeAt(x, z, seed), season, weather, height);
  }, (x, z) => world.heightAt(x, z));
  rippleTimer = Math.max(0, rippleTimer - dt);
  if (touchingWater && !waterContact) {
    waterEffects.emit(player.position.x, player.position.z, true);
    rippleTimer = 0.55;
  } else if (touchingWater && actualMovement > 0.08 && rippleTimer === 0) {
    waterEffects.emit(player.position.x, player.position.z, false);
    rippleTimer = 0.55;
  }
  waterContact = touchingWater;
  updateRuntimeFrame();
  const lightingFocus = driving ? vehicle.position : player.position;
  sun.position.copy(lightingFocus).addScaledVector(celestial.sun, 50);
  sun.target.position.copy(lightingFocus);
  moon.position.copy(lightingFocus).addScaledVector(celestial.moon, 50);
  moon.target.position.copy(lightingFocus);
  rebaseWorld();
  world.updateChunks(player.position.x, player.position.z);
  projectWorldEntities();
  stoneVisualTimer -= dt;
  if (stoneVisualTimer <= 0) {
    stoneVisualTimer = 0.25;
    installPhysicalStoneVisual();
    refreshDroppedStoneModels();
    refreshStoneHandling();
  }
  if (serviceStation && !serviceStation.discovered && stationDistance(player.position) < 9) {
    serviceStation.discovered = true;
    toast('Old service station discovered');
    void saveGame(false);
  }
  updateRoverVisual(dt, roverTravel, roverTurn);
  constructionRenderer.update(dt, player.position, cameraGlobalPosition, renderOrigin);
  residenceMarkerTimer -= dt;
  if (residenceMarkerTimer <= 0) {
    residenceMarkerTimer = 2;
    if (Math.hypot(player.position.x - residenceMarkerPosition.x, player.position.z - residenceMarkerPosition.z) >= 16) {
      refreshResidenceMarkers();
    }
  }

  const elapsed = performance.now();
  updateNpc(dt);
  if (pendingAdditionalWorkers.length && (additionalSpawnRetry -= dt) <= 0) {
    additionalSpawnRetry = 15;
    if (spawnPendingAdditionalWorkers()) void saveGame(false);
  }
  for (const { actor, state, runtime } of workerEntries()) updateAutonomousNpc(dt, lighting.daylight, actor, state, runtime);
  updateWorkerReplacements(dt);
  storageVisualTimer -= dt;
  if (storageVisualTimer <= 0) {
    storageVisualTimer = 0.5;
    buildings.forEach((building, index) => {
      const record = buildingRecords[index];
      if (record.kind !== 'storage') return;
      refreshStorageVisual(building, record.contents);
    });
  }
  updateWildlife(wildlife, dt, seed, {
    x: player.position.x, z: player.position.z, geographic: playerGeographic,
  }, (x, z) => world.heightAt(x, z), (damage, predator) => {
    if (!driving) damagePlayer(damage, `A ${predator} attacked!`);
  }, (position, bearing, distance, geographic) => runtimeFrame.move(position,
    geographic ?? planetPositionToGeographic(position.x, position.z), bearing, distance), wildlifeCollision);
  updateAnimalModels(elapsed, dt);

  buildings.forEach(building => {
    if (building.userData.building === 'turbine') {
      const blades = building.userData.blades as THREE.Group;
      if (blades) blades.rotation.z += dt * 0.9;
    }
  });
  world.animate(elapsed, wind, dt);
  const lampWasPowered = buildingRecords.some(b => b.kind === 'lamp' && b.powered);
  updatePower(buildingRecords, wind, dt);
  if (lampWasPowered !== buildingRecords.some(b => b.kind === 'lamp' && b.powered)) updateObjective();
  buildings.forEach((building, index) => {
    if (buildingRecords[index]?.kind === 'lamp') {
      const light = building.userData.light as THREE.PointLight;
      light.intensity = buildingRecords[index].powered ? 8 : 0;
    }
    if (buildingRecords[index]?.kind === 'smelter') {
      const embers = building.userData.embers as THREE.Mesh;
      embers.visible = Boolean(buildingRecords[index].smelting);
    }
  });

  for (let index = enemies.length - 1; index >= 0; index--) {
    const enemy = enemies[index];
    if (enemy.userData.enemyKind !== 'alien' || planetDistanceMeters(enemy.position, player.position) <= 80) continue;
    scene.remove(enemy);
    disposeCharacter(enemy);
    enemies.splice(index, 1);
  }
  const nightThreat = nightThreatFor(day, gameMinutes, seed);
  if (isNight(gameMinutes) && enemies.length < nightThreat.maxActive && spawnCooldown === 0) {
    const roll = seededNoise(day, elapsed * 0.001, seed);
    const isAlien = !enemies.some(enemy => enemy.userData.enemyKind === 'alien');
    const shelter = new ShelterIndex();
    shelter.refresh(structures);
    for (let attempt = 0; attempt < 7; attempt++) {
      const offset = ((roll + attempt / 7) % 1 - 0.5) * 100;
      const angle = THREE.MathUtils.radToDeg(player.rotation.y) + 180 + offset;
      const spawn = movePlanetPosition(player.position, angle, isAlien ? 16 : 12, playerGeographic);
      const { x, z } = spawn;
      const spawnY = world.heightAt(x, z);
      const station = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, x, z);
      if (spawnY <= 0.2 || buildingRecords.some(b => planetDistanceMeters(spawn, b) <= 4)
        || shelter.roomAt(x, spawnY, z) || shelter.coverAt(x, spawnY + 0.5, z)
        || resolvePlanetActorMove(x, z, x, z, spawnY, structures, buildingRecords).blocked
        || !alienNaturalSiteClear(spawn)
        || (station && planetDistanceMeters(spawn, station) < 8)) continue;
      const kind = isAlien ? 'alien' : chooseAmbientEnemyKind(day, seededNoise(x, z, seed + day));
      spawnEnemy(kind, x, z);
      break;
    }
    spawnCooldown = nightThreat.interval;
  }
  const playerLit = torch.equipped && torch.lit || buildingRecords.some(building =>
    (building.kind === 'torchpost' && building.lit || building.kind === 'lamp' && building.powered)
    && planetDistanceMeters(building, player.position) < 6);
  const working = animationActionTime > 0 && ['chop', 'mine', 'saw', 'build', 'attack'].includes(animationAction);
  const playerNoiseRange = hearingRange(actualMovement, playerRunning, working, prone);
  const hasEnemySight = (enemy: THREE.Group, to = playerDetectionPoint()) => {
    const from = { x: enemy.position.x, y: enemy.position.y + (enemy.userData.enemyKind === 'alien' ? 0.75 : 1.45), z: enemy.position.z };
    const station = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, enemy.position.x, enemy.position.z);
    const stationY = station ? world.heightAt(station.x, station.z) : 0;
    return !enemySightBlocked(from, to, structures, buildingRecords, (x, z) => world.heightAt(x, z),
      (x, y, z) => Boolean(station && y >= stationY && y <= stationY + 2.6 && serviceStationWall(x, z, station)));
  };
  enemies.forEach(enemy => {
    const kind = enemy.userData.enemyKind as EnemyKind;
    const profile = enemyProfiles[kind];
    enemy.userData.attackTimer = Math.max(0, (enemy.userData.attackTimer as number) - dt);
    const previousAttackAnimation = enemy.userData.attackAnimation as number;
    enemy.userData.attackAnimation = Math.max(0, previousAttackAnimation - dt);
    enemy.userData.hurtAnimation = Math.max(0, (enemy.userData.hurtAnimation as number) - dt);
    const enemyDistance = worldDistance(enemy.position, player.position);
    const workers = workerEntries().filter(entry => entry.actor.visible && (entry.state.health ?? 100) > 0);
    const pointFor = (entry: typeof workers[number]) =>
      ({ x: entry.actor.position.x, y: entry.actor.position.y + 0.9, z: entry.actor.position.z });
    if (kind === 'alien' && previousAttackAnimation > ALIEN_ATTACK_DURATION - ALIEN_ATTACK_IMPACT_DELAY
      && enemy.userData.attackAnimation <= ALIEN_ATTACK_DURATION - ALIEN_ATTACK_IMPACT_DELAY) {
      const attacked = workers.find(entry => entry.state.id === enemy.userData.attackTarget);
      if (attacked && worldDistance(enemy.position, attacked.actor.position) <= profile.reach
        && hasEnemySight(enemy, pointFor(attacked))) hurtWorkerByAlien(attacked, profile.damage);
      else if (enemy.userData.attackTarget === 'player' && enemyDistance <= profile.reach && hasEnemySight(enemy)) {
        damagePlayer(profile.damage, `${kind} hit you!`);
      }
    }
    const awareness = enemy.userData.awareness as EnemyAwareness;
    let observation: { seen: boolean; heard: boolean; position: { x: number; z: number } } | null = null;
    enemy.userData.senseTimer = (enemy.userData.senseTimer as number) - dt;
    if (enemy.userData.senseTimer <= 0) {
      enemy.userData.senseTimer = 0.2;
      const bearing = THREE.MathUtils.degToRad(planetBearingDegrees(enemy.position, player.position));
      const seen = canDetectPlayer(enemyDistance, bearing - enemy.rotation.y, lighting.daylight, playerLit, prone)
        && hasEnemySight(enemy);
      const ambush = enemy.userData.ambush as AlienAmbush | null;
      const playerSeen = seen && (!ambush || enemyDistance < 5);
      const heard = enemyDistance <= playerNoiseRange;
      const observedWorkers = workers.map(entry => {
        const distance = worldDistance(enemy.position, entry.actor.position);
        const seen = kind === 'alien' && (!ambush || distance < 5)
          && canDetectPlayer(distance, THREE.MathUtils.degToRad(planetBearingDegrees(enemy.position, entry.actor.position))
            - enemy.rotation.y, lighting.daylight, false, false) && hasEnemySight(enemy, pointFor(entry));
        return { ...entry, id: entry.state.id, distance, seen };
      });
      const target = kind === 'alien' ? selectAlienTarget(enemy.userData.targetKind as AlienTarget,
        { seen: playerSeen, heard, distance: enemyDistance }, observedWorkers) : 'player';
      enemy.userData.targetKind = target;
      const observed = observedWorkers.find(entry => entry.id === target);
      observation = target === 'player' ? { seen: playerSeen, heard, position: player.position }
        : { seen: observed?.seen ?? false, heard: false, position: observed?.actor.position ?? enemy.position };
    }
    let ambush = enemy.userData.ambush as AlienAmbush | null;
    if (ambush && !advanceAlienAmbush(ambush, dt, planetDistanceMeters(enemy.position, ambush.cover),
      Boolean(observation?.seen || observation?.heard))) {
      enemy.userData.ambush = ambush = null;
    }
    const distanceToTarget = awareness.target ? planetDistanceMeters(enemy.position, awareness.target) : Infinity;
    advanceEnemyAwareness(awareness, dt, observation, distanceToTarget);
    const visible = awareness.mode === 'chasing';
    const destination = ambush ? ambush.cover : awareness.mode === 'searching' && awareness.target
      ? movePlanetPosition(awareness.target, Math.floor((8 - awareness.remaining) / 2) * 90, 2)
      : awareness.target;
    const bearing = destination ? planetBearingDegrees(enemy.position, destination) : 0;
    const distance = destination ? planetDistanceMeters(enemy.position, destination) : Infinity;
    const intent = ambush ? { movement: ambush.phase === 'seeking' && distance > 0.55 ? 1 : 0, attack: false }
      : visible ? (distance >= 18 ? { movement: 1, attack: false } : enemyIntent(kind, distance, enemy.userData.attackTimer === 0))
      : { movement: awareness.mode === 'investigating' || awareness.mode === 'searching' ? (distance > 0.75 ? 1 : 0) : 0, attack: false };
    let walking = 0;
    if (destination) {
      const travelBearing = bearing + (intent.movement < 0 ? 180 : 0);
      const next = runtimeFrame.move(enemy.position, planetPositionToGeographic(enemy.position.x, enemy.position.z, enemy.position.y),
        travelBearing, dt * profile.speed * Math.abs(intent.movement));
      const station = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, next.x, next.z);
      const nextGround = world.heightAt(next.x, next.z);
      if (kind === 'alien' && intent.movement !== 0) {
        const body = { id: `enemy:${enemy.id}`, pose: { position: { x: enemy.position.x, z: enemy.position.z },
          bottomY: enemy.position.y }, radius: 0.35, height: 1.0 };
        const result = wildlifeCollision.moveBody({ body, to: { position: next, bottomY: nextGround }, dt, detour: true,
          canOccupy: point => {
            const ground = world.heightAt(point.x, point.z);
            const stationAtPoint = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, point.x, point.z);
            return ground > -0.5 && Math.abs(ground - enemy.position.y) < 0.2
              && !(stationAtPoint && serviceStationWall(point.x, point.z, stationAtPoint, 0.35));
          } });
        if (result.status === 'incomplete') reportCollisionUnavailable(result.reason ?? 'unavailable');
        if (result.travelledM > 0.001) {
          enemy.position.x = result.pose.position.x;
          enemy.position.z = result.pose.position.z;
          walking = Math.abs(intent.movement);
        }
      } else if (kind !== 'alien') {
        const resolved = resolvePlanetActorMove(enemy.position.x, enemy.position.z, next.x, next.z,
          enemy.position.y, structures, buildingRecords, 0.35);
        if (!resolved.blocked && nextGround > -0.5 && !(station && serviceStationWall(next.x, next.z, station, 0.35))) {
          enemy.position.x = resolved.x;
          enemy.position.z = resolved.z;
          walking = Math.abs(intent.movement);
        }
      }
      enemy.position.y = world.heightAt(enemy.position.x, enemy.position.z);
      const facing = ambush?.phase === 'waiting' ? planetBearingDegrees(enemy.position, ambush.watch) : bearing;
      enemy.rotation.y = dampAngle(enemy.rotation.y, THREE.MathUtils.degToRad(facing), 8, dt);
      const target = kind === 'alien' ? enemy.userData.targetKind as AlienTarget : 'player';
      const targetedWorker = workers.find(entry => entry.state.id === target);
      const targetPosition = target === 'player' ? player.position : targetedWorker?.actor.position ?? null;
      const targetDistance = targetPosition ? worldDistance(enemy.position, targetPosition) : Infinity;
      const targetPoint = target === 'player' ? playerDetectionPoint() : targetedWorker ? pointFor(targetedWorker) : null;
      if (intent.attack && targetPosition && targetPoint && targetDistance <= profile.reach && canDetectPlayer(targetDistance,
        THREE.MathUtils.degToRad(planetBearingDegrees(enemy.position, targetPosition)) - enemy.rotation.y,
        lighting.daylight, target === 'player' && playerLit, target === 'player' && prone) && hasEnemySight(enemy, targetPoint)) {
        enemy.userData.attackTimer = profile.cooldown;
        enemy.userData.attackAnimation = ALIEN_ATTACK_DURATION;
        enemy.userData.attackTarget = target;
        if (profile.ranged) spawnEnemyProjectile(enemy, profile.damage);
        else if (kind !== 'alien') damagePlayer(profile.damage, `${kind} hit you!`);
      }
    }
    const hurt = enemy.userData.hurtAnimation as number;
    const attack = enemy.userData.attackAnimation as number;
    if (kind === 'alien') {
      if (!updateAuthoredAlien(enemy, dt, walking > 0, attack > 0)) animateSmallAlien(enemy, elapsed * 0.001, walking, attack > 0);
    }
    else animateCharacter(enemy, dt, walking, kind === 'nightcreature', hurt > 0 ? 'hurt' : attack > 0 ? 'attack' : undefined, false, hurt || attack);
  });
  updateThrownStones(dt);
  updateEnemyProjectiles(dt);

  if (buildGhost) {
    const blend = 1 - Math.exp(-14 * dt);
    buildGhost.position.x = THREE.MathUtils.lerp(buildGhost.position.x, buildTarget.x, blend);
    buildGhost.position.z = THREE.MathUtils.lerp(buildGhost.position.z, buildTarget.z, blend);
    buildGhost.position.y = isPieceKind(buildKind)
      ? THREE.MathUtils.lerp(buildGhost.position.y, buildTarget.y, blend)
      : world.heightAt(buildGhost.position.x, buildGhost.position.z);
    buildGhost.rotation.y = buildRotation;
    updatePlacement();
  }

  const focus = driving ? vehicle.position : player.position;
  const look = new THREE.Vector3(focus.x, focus.y + (driving ? 1.9 : swimming ? 0.3 : prone ? 0.7 : 1.8), focus.z);
  const resetCameraPosition = !cameraReady;
  if (!cameraReady) { cameraFocus.copy(look); cameraReady = true; }
  cameraFocus.lerp(look, 1 - Math.exp(-cameraSettings.smoothing * dt));
  const inRoom = !driving && Boolean(constructionRenderer.shelter.roomAt(player.position.x, player.position.y, player.position.z));
  const distance = Math.min(divingState.diving ? 3.5 : swimming ? 7 : inRoom ? 6 : 24, cameraSettings.distance + (driving ? 2 : 0));
  const pitch = cameraPitchView(cameraPitch);
  const horizontal = distance * Math.cos(pitch.orbit);
  cameraDesired.set(
    cameraFocus.x + Math.sin(cameraAngle) * horizontal,
    cameraFocus.y + distance * Math.sin(pitch.orbit),
    cameraFocus.z + Math.cos(cameraAngle) * horizontal,
  );
  const rayDirection = cameraDesired.clone().sub(cameraFocus);
  const rayLength = rayDirection.length();
  rayDirection.normalize();
  cameraRay.set(runtimeFrame.projectedToRender(cameraFocus), rayDirection);
  cameraRay.far = rayLength;
  const buildingHit = cameraRay.intersectObjects(buildings, true)[0];
  if (buildingHit && buildingHit.distance > 0.3) cameraDesired.copy(cameraFocus).addScaledVector(rayDirection, Math.max(0.5, buildingHit.distance - 0.35));
  const unobstructedDistance = cameraDesired.distanceTo(cameraFocus);
  cameraRay.far = unobstructedDistance;
  for (let distanceAlongRay = 0.75; distanceAlongRay < unobstructedDistance; distanceAlongRay += 0.5) {
    const sample = cameraFocus.clone().addScaledVector(rayDirection, distanceAlongRay);
    if (sample.y < world.heightAt(sample.x, sample.z) + 0.35) {
      cameraDesired.copy(cameraFocus).addScaledVector(rayDirection, Math.max(0.5, distanceAlongRay - 0.5));
      break;
    }
  }
  const underwaterCamera = divingState.diving && player.position.y < WATER_LEVEL - 0.5;
  if (underwaterCamera) {
    cameraDesired.y = Math.min(cameraDesired.y, WATER_LEVEL - 0.15);
    for (let attempt = 0; attempt < 8 && world.heightAt(cameraDesired.x, cameraDesired.z) + 0.3 > WATER_LEVEL - 0.15; attempt++) {
      cameraDesired.x = THREE.MathUtils.lerp(cameraDesired.x, cameraFocus.x, 0.5);
      cameraDesired.z = THREE.MathUtils.lerp(cameraDesired.z, cameraFocus.z, 0.5);
    }
  }
  const cameraGround = world.heightAt(cameraDesired.x, cameraDesired.z) + (underwaterCamera ? 0.3 : 0.7);
  cameraDesired.y = Math.max(cameraDesired.y, cameraGround);
  if (resetCameraPosition) cameraGlobalPosition.copy(cameraDesired);
  else cameraGlobalPosition.lerp(cameraDesired, 1 - Math.exp(-cameraSettings.smoothing * dt));
  cameraGlobalPosition.y = Math.max(cameraGlobalPosition.y, world.heightAt(cameraGlobalPosition.x, cameraGlobalPosition.z) + (underwaterCamera ? 0.3 : 0.5));
  runtimeFrame.projectedToRender(cameraGlobalPosition, camera.position);
  aimFollowCamera(pitch.aimSlope);
  if (cameraGlobalPosition.y < WATER_LEVEL && scene.fog instanceof THREE.Fog) {
    scene.fog.color.set('#315e68');
    scene.fog.near = 2;
    scene.fog.far = Math.min(scene.fog.far, 28);
  }
  if (scene.background instanceof THREE.Color) {
    sky.update(cameraGlobalPosition, celestial, lighting.daylight, lighting.twilight, scene.background, weather, wind, dt);
  }
  world.updateTreeOcclusion(cameraGlobalPosition, focus, dt);

  animateCharacter(player, dt, actualMovement, playerRunning, animationActionTime > 0 ? animationAction : undefined);
  proneBlend = THREE.MathUtils.damp(proneBlend, prone ? 1 : 0, 10, dt);
  swimmingBlend = THREE.MathUtils.damp(swimmingBlend, swimming ? 1 : 0, 5, dt);
  for (const name of ['player-fallback-visual', 'authored-character']) {
    const visual = player.getObjectByName(name);
    if (visual) {
      visual.rotation.x = Math.max(proneBlend * (Math.PI / 2 - proneSlope), swimmingBlend * Math.PI / 2);
      visual.position.y = Math.max(Math.sin(proneBlend * Math.PI / 2) * 0.16, swimmingBlend * 0.3);
    }
  }
  attachHandTorch(player, handTorch.group);
  updateHeldStoneVisual();
  handTorch.group.visible = torch.equipped && !driving;
  handTorch.fire.visible = torch.lit;
  const fireTime = elapsed / 1000;
  updateFireAnimation(fireTime, wind);
  handTorch.light.intensity = torch.lit && !driving ? fireLightIntensity(fireTime) : 0;
  postLightTimer -= dt;
  if (postLightTimer <= 0) {
    const posts = buildingRecords.filter(isTorchPost);
    visiblePostLights = nearbyFireLights(posts, player.position.x, player.position.z, postLights.length, 18);
    buildings.forEach((building, index) => {
      const record = buildingRecords[index];
      if (!isTorchPost(record)) return;
      const visible = planetDistanceMeters(record, player.position) < renderDistance * 24 + 12;
      building.visible = visible;
      const fire = building.getObjectByName('post-flame');
      if (fire) fire.visible = visible && record.lit;
    });
    postLightTimer = 0.5;
  }
  const sparks: THREE.Vector3[] = [];
  if (torch.lit && torch.equipped && !driving) sparks.push(torchFirePosition(handTorch.fire, renderOrigin));
  postLights.forEach((light, index) => {
    const post = visiblePostLights[index];
    if (!post || !post.lit) { light.intensity = 0; return; }
    light.position.set(post.x, post.y + 1.95, post.z);
    light.intensity = fireLightIntensity(fireTime, index * 2);
    sparks.push(light.position);
  });
  fireSparks.update(sparks, fireTime, wind);
  syncConstructionStages(dt);
  if (toolMode === 'remove' && removalMouseAim && !removalGesture && cameraPointers.size === 0) {
    removalAimTimer -= dt;
    if (removalAimTimer <= 0) {
      aimRemoval(removalMouseAim.x, removalMouseAim.y);
      removalAimTimer = 0.2;
    }
  }
  if (!driving && !buildMode && toolMode !== 'remove') {
    setJumpLabel();
    updateGatherHint(dt);
    const post = nearestPost();
    const nearestDoor = structures.filter(piece => (piece.kind === 'door' && Math.abs(piece.y - player.position.y) < 2)
      || (piece.kind === 'hatch' && Math.abs(piece.y - player.position.y) < 2.7))
      .map(piece => ({ piece, distance: planetDistanceMeters(piece, player.position) }))
      .sort((a, b) => a.distance - b.distance)[0];
    const closestDoor = nearestDoor?.distance ?? Infinity;
    const closestSmelter = buildingRecords.filter(record => record.kind === 'smelter')
      .reduce((distance, record) => Math.min(distance, planetDistanceMeters(record, player.position)), Infinity);
    const closestStorage = buildingRecords.filter(record => record.kind === 'storage')
      .reduce((distance, record) => Math.min(distance, planetDistanceMeters(record, player.position)), Infinity);
    const closestStation = stationDistance(player.position);
    const otherDistance = Math.min(closestDoor, closestSmelter, closestStation, worldDistance(vehicle.position, player.position), worldDistance(npc.position, player.position));
    const nearby = post && post.distance < Math.min(otherDistance, closestStorage);
    const storageNearby = closestStorage < 3.2 && closestStorage < Math.min(otherDistance, post?.distance ?? Infinity);
    const stationNearby = closestStation < 2.5 && closestStation < Math.min(closestDoor, closestSmelter, closestStorage,
      post?.distance ?? Infinity, worldDistance(vehicle.position, player.position), worldDistance(npc.position, player.position));
    const hatchNearby = nearestDoor?.piece.kind === 'hatch' && closestDoor < 2.5
      && closestDoor < Math.min(closestSmelter, closestStorage, closestStation, post?.distance ?? Infinity,
        worldDistance(vehicle.position, player.position), worldDistance(npc.position, player.position));
    const workerNearby = nearestWorker();
    const workerHint = workerNearby && worldDistance(npc.position, player.position) >= 3 && worldDistance(vehicle.position, player.position) >= 3.2
      && closestDoor >= 2.5 && closestSmelter >= 3.2 && closestStorage >= 3.2 && closestStation >= 2.5 && !post;
    const hint = climbing ? 'Climbing' : nearby ? (post.record.lit ? 'Extinguish torch' : 'Light torch') : storageNearby ? 'Storage'
      : stationNearby ? 'Service station' : hatchNearby ? (nearestDoor.piece.open ? 'Close hatch' : 'Open hatch') : workerHint ? workerDisplayName(workerNearby.state) : 'Interact';
    document.querySelector('#actionB span')!.textContent = hint;
    updateCameraHint(climbing || nearby || storageNearby || stationNearby || hatchNearby || workerHint ? hint : undefined);
  }
  const restingInShelter = !driving && !swimming && grounded && !buildMode && toolMode === 'normal'
    && length <= 0.08 && actualMovement === 0 && animationActionTime <= 0 && enemyHitCooldown === 0
    && constructionRenderer.shelter.status(player.position.x, player.position.y, player.position.z) === 'sheltered';
  const previousHealth = health;
  const recovery = advanceRest(rest, needs, resources, health, dt, restingInShelter);
  health = recovery.health;
  if (recovery.consumed) {
    updateResources();
    updateNeedsUi();
    void saveGame(false);
  } else if (health !== previousHealth) {
    (document.querySelector('#healthBar') as HTMLElement).style.width = `${health}%`;
  }
  const resting = recovery.status === 'healing' && health > previousHealth;
  if (resting) restSaveTimer += dt;
  if (restSaveTimer >= 5 || restWasHealing && !resting) {
    restSaveTimer = 0;
    void saveGame(false);
  }
  restWasHealing = resting;
  const nextRestMessage = recovery.status === 'settling' ? 'Resting: 1 food and 1 water per meal'
    : recovery.status === 'supplies' ? 'Rest needs 1 food and 1 water in Pack'
      : recovery.status === 'nourishment' ? 'Eat and drink before resting'
      : recovery.status === 'healing' ? 'Resting: healing' : '';
  if (nextRestMessage !== restMessage) {
    restMessage = nextRestMessage;
    const indicator = document.querySelector<HTMLElement>('#restStatus')!;
    indicator.textContent = restMessage;
    indicator.classList.toggle('hidden', !restMessage);
  }
  drawMinimap();
  autoSaveTimer += dt;
  if (autoSaveTimer > 60) { autoSaveTimer = 0; saveGame(false); }
}

function removeAnimal(id: string) {
  const model = animalModels.get(id);
  if (!model) return;
  scene.remove(model);
  disposeAnimal(model);
  animalModels.delete(id);
  previousAnimalPositions.delete(id);
}

function resetWildlife(states: AnimalState[]) {
  for (const id of [...animalModels.keys()]) removeAnimal(id);
  wildlife = states.map(animal => ({ ...animal }));
  for (const animal of wildlife) {
    const model = createAnimal(animal.species, Number(animal.id.split('-')[1]));
    attachAuthoredAnimal(model, animal.species, Number(animal.id.split('-')[1]));
    model.rotation.y = animal.heading;
    animalModels.set(animal.id, model);
    scene.add(model);
  }
  updateAnimalModels(performance.now(), 0);
}

function updateAnimalModels(time: number, dt: number) {
  const live = new Set(wildlife.map(animal => animal.id));
  for (const id of animalModels.keys()) if (!live.has(id)) removeAnimal(id);
  for (const animal of wildlife) {
    const model = animalModels.get(animal.id);
    if (!model) continue;
    const flying = animal.species === 'bird' && animal.behavior === 'fly';
    let flightHeight = 0;
    if (animal.species === 'bird') {
      const previous = typeof model.userData.flightHeight === 'number' ? model.userData.flightHeight : flying ? 2.5 : 0;
      flightHeight = updateBirdFlightHeight(previous, flying, dt);
      model.userData.flightHeight = flightHeight;
    }
    const flightMotion = animal.species === 'bird' && (flying || flightHeight > 0.2);
    const bob = Math.sin(time * 0.002) * 0.3 * Math.min(1, flightHeight / 2.5);
    model.position.set(animal.x, world.heightAt(animal.x, animal.z) + flightHeight + bob, animal.z);
    model.rotation.y = dampAngle(model.rotation.y, animal.heading, 8, dt);
    let authored = false;
    if (model.userData.authoredAnimal) {
      const current = animal.geographic ?? planetPositionToGeographic(animal.x, animal.z);
      const previous = previousAnimalPositions.get(animal.id);
      const speed = previous && dt > 0 ? geographicDistanceMeters(previous, current) / dt : 0;
      previousAnimalPositions.set(animal.id, current);
      authored = updateAuthoredAnimal(model, dt, speed, flightMotion ? 'fly' : animal.behavior,
        geographicDistanceMeters(playerGeographic, current) < 50);
    }
    if (!authored) animateAnimal(model, animal.species, animal.species === 'bird' ? flightMotion : animal.behavior !== 'rest', time,
      animal.species === 'snake' ? (x, z) => world.heightAt(x, z) : undefined);
  }
}

function updatePowerLines() {
  for (const child of [...powerLines.children]) {
    powerLines.remove(child);
    if (child instanceof THREE.Line) {
      child.geometry.dispose();
      if (child.material instanceof THREE.Material) child.material.dispose();
    }
  }
  for (let i = 0; i < buildingRecords.length; i++) {
    for (let j = i + 1; j < buildingRecords.length; j++) {
      const a = buildingRecords[i];
      const b = buildingRecords[j];
      if (!areConnected(a, b)) continue;
      const neighbor = nearestPlanetPosition(b.x, b.z, a.x, a.z);
      const geometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(), new THREE.Vector3(neighbor.x - a.x, b.y - a.y, neighbor.z - a.z),
      ]);
      const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: '#e9c271' }));
      line.position.set(a.x, a.y + 0.95, a.z);
      powerLines.add(line);
    }
  }
}

function npcDeliveryAmount(): number {
  return npcState.carryingAmount ?? (npcState.carrying === 'wood' ? 3 : 2);
}

function deliveryStorageIndex(): number {
  return buildingRecords.findIndex(b => b.kind === 'storage'
    && (npcState.carrying === null || stockRoom(b.contents ?? emptyStock(), STORAGE_CAPACITY) >= npcDeliveryAmount()));
}

function updateNpc(dt: number) {
  npc.userData.workTimer = Math.max(0, ((npc.userData.workTimer as number | undefined) ?? 0) - dt);
  const storageIndex = deliveryStorageIndex();
  const storage = buildings[storageIndex];
  const threat = enemies.find(enemy => worldDistance(enemy.position, npc.position) < 6);
  const activity = chooseNpcActivity(npcState, Boolean(storage), Boolean(threat));
  let destination: THREE.Vector3 | undefined;
  if (activity === 'gathering' && npcState.job !== 'idle') {
    const target = world.findNearest(npc.position.x, npc.position.z, 40, npcState.job);
    if (target) {
      destination = world.resourcePosition(target);
      if (geographicDistanceMeters(npcGeographic,
        planetPositionToGeographic(destination.x, destination.z)) < 1.3) {
        destination = undefined;
        if (npc.userData.workTimer === 0) {
          if (npcState.job === 'wood') {
            const result = world.workTree(target, true, npc.position);
            if (result && result.kind !== 'falling' && result.kind !== 'needs-saw'
              && result.kind !== 'out-of-reach' && result.kind !== 'limit') {
              npc.userData.workTimer = 0.75;
              const target = nearestPlanetPosition(result.position.x, result.position.z, npc.position.x, npc.position.z);
              if (Math.hypot(target.x - npc.position.x, target.z - npc.position.z) > 0.01) {
                npc.rotation.y = Math.atan2(target.x - npc.position.x, target.z - npc.position.z);
              }
              if (result.kind !== 'collected') npc.userData.sawTarget = result.position.clone();
              if (result.kind === 'collected') {
                npcState.carrying = 'wood';
                npcState.carryingAmount = result.amount;
              }
              void saveGame(false);
            }
          } else {
            const found = world.gatherNearest(npc.position.x, npc.position.z, 1.4, 'stone');
            if (found) {
              npcState.carrying = 'stone';
              npcState.carryingAmount = 2;
              npc.userData.workTimer = 0.6;
              void saveGame(false);
            }
          }
        }
      }
    }
  } else if (activity === 'delivering' && storage) {
    destination = storage.position;
    if (geographicDistanceMeters(npcGeographic,
      planetPositionToGeographic(storage.position.x, storage.position.z)) < 2) {
      if (npcState.carrying) {
        const contents = buildingRecords[storageIndex].contents ??= emptyStock();
        contents[npcState.carrying] += npcDeliveryAmount();
      }
      npcState.carrying = null;
      npcState.carryingAmount = undefined;
      destination = undefined;
      updateResources();
      updateObjective();
      void saveGame(false);
    }
  } else if (activity === 'taking cover' && threat) {
    const away = npc.position.clone().sub(threat.position).setY(0).normalize();
    destination = npc.position.clone().addScaledVector(away, 3);
  }
  const cargo = npc.getObjectByName('cargo');
  if (npcState.carrying && !cargo) {
    const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.4, 0.35), new THREE.MeshStandardMaterial({ color: '#b69662' }));
    parcel.position.set(0, 1.05, 0.48);
    parcel.name = 'cargo';
    npc.add(parcel);
  } else if (!npcState.carrying && cargo) { npc.remove(cargo); disposeCharacter(cargo); }
  if (destination) {
    const destinationPosition = { x: destination.x, z: destination.z };
    const destinationGeographic = planetPositionToGeographic(destinationPosition.x, destinationPosition.z);
    const bearing = THREE.MathUtils.radToDeg(geographicBearing(npcGeographic, destinationGeographic));
    const remaining = geographicDistanceMeters(npcGeographic, destinationGeographic);
    const next = runtimeFrame.move(npc.position, npcGeographic, bearing, Math.min(remaining, 1.6 * dt));
    const blocker = buildingRecords.find(b => geographicDistanceMeters(next.geographic,
      planetPositionToGeographic(b.x, b.z)) < 1.65
      && geographicDistanceMeters(destinationGeographic, planetPositionToGeographic(b.x, b.z)) > 2);
    if (blocker) {
      const offset = planetOffset(blocker, npc.position);
      const tangentBearing = Math.atan2(-offset.z, offset.x) * 180 / Math.PI;
      const tangentStep = runtimeFrame.move(npc.position, npcGeographic, tangentBearing, dt * 1.6);
      npc.position.x = tangentStep.x;
      npc.position.z = tangentStep.z;
      npcGeographic = planetPositionToGeographic(npc.position.x, npc.position.z, npc.position.y);
    } else if (!structures.some(piece => pieceBlocks(piece, next.x, npc.position.y, next.z))) {
      npc.position.x = next.x;
      npc.position.z = next.z;
      npcGeographic = next.geographic;
    }
    npc.rotation.y = dampAngle(npc.rotation.y, THREE.MathUtils.degToRad(bearing), 8, dt);
  }
  npc.position.y = world.heightAt(npc.position.x, npc.position.z);
  npcGeographic = { ...npcGeographic, altitude: npc.position.y };
  animateCharacter(npc, dt, destination ? 1 : 0, false, npc.userData.workTimer > 0
    ? (npcState.job === 'stone' ? 'mine' : npcState.carrying ? 'gather' : 'saw') : undefined,
  Boolean(npcState.carrying) && npc.userData.workTimer === 0, npc.userData.workTimer as number);
}

function findSurvivorSpawn(reserved: readonly { x: number; z: number }[] = []) {
  for (let radius = 4; radius <= 30; radius += 2) {
    for (let angle = 0; angle < 360; angle += 30) {
      const point = movePlanetPosition(player.position, angle, radius, playerGeographic);
      const ground = world.heightAt(point.x, point.z);
      if (ground <= 0.6 || Math.abs(world.heightAt(point.x + 0.8, point.z) - ground) > 0.5
        || Math.abs(world.heightAt(point.x, point.z + 0.8) - ground) > 0.5
        || planetDistanceMeters(point, npc.position) < 2 || planetDistanceMeters(point, vehicle.position) < 3
        || workerEntries().some(({ actor }) => planetDistanceMeters(point, actor.position) < 2)
        || reserved.some(person => planetDistanceMeters(point, person) < 2)
        || stationDistance(point) < STATION_RADIUS + 1
        || structures.some(piece => planetDistanceMeters(point, piece) < 2)
        || resolvePlanetActorMove(point.x, point.z, point.x, point.z, ground, structures, buildingRecords).blocked) continue;
      const obstacles = world.collisionObstacles({ from: point, to: point, radius: 0.45, limit: 64 });
      if (!obstacles.complete || obstacles.obstacles.length) continue;
      if (wildlife.some(animal => animal.health > 0 && planetDistanceMeters(point, animal) < 2)
        || enemies.some(enemy => planetDistanceMeters(point, enemy.position) < 2)) continue;
      return point;
    }
  }
  return null;
}

function workerSurface(x: number, z: number, fromY: number, ground = world.heightAt(x, z)) {
  return floorSurface(structures, x, z, fromY, ground, 0.35);
}

function placeWorkerOnSurface(actor: THREE.Group, state: WorkerState) {
  const ground = world.heightAt(state.x, state.z);
  state.y = workerSurface(state.x, state.z, state.y ?? ground, ground);
  actor.position.set(state.x, state.y, state.z);
}

function initializeAutonomousNpc(saved?: AutonomousNpcState, reserved: readonly { x: number; z: number }[] = []) {
  const point = saved ? null : findSurvivorSpawn(reserved);
  const state = saved ? { ...saved } : point ? newAutonomousNpc(seed, point.x, point.z) : null;
  if (!state) {
    console.warn('No safe initial site for Aino near the player');
    toast('No safe site found for Aino');
    return;
  }
  autonomousNpcState = state;
  const look = { ...appearanceFromSeed(state.appearanceSeed), body: 'masculine', clothing: 'jacket',
    hair: 'short', hat: 'cap', facialHair: 'none', outfit: 'azure' } satisfies CharacterAppearance;
  autonomousNpc = createCharacter(look);
  useAuthoredCharacter(autonomousNpc, look);
  placeWorkerOnSurface(autonomousNpc, state);
  scene.add(autonomousNpc);
  population.push({ actor: autonomousNpc, state, runtime: ainoRuntime });
}

function initializeSecondSurvivor(saved?: SecondSurvivorState, reserved: readonly { x: number; z: number }[] = []) {
  const point = saved ? null : findSurvivorSpawn(reserved);
  const state = saved ? { ...saved } : point ? newSecondSurvivor(seed, point.x, point.z) : null;
  if (!state) {
    console.warn('No safe initial site for Leena near the player');
    toast('No safe site found for Leena');
    return;
  }
  secondSurvivorState = state;
  const look = { ...appearanceFromSeed(state.appearanceSeed), body: 'feminine', clothing: 'shirt',
    hair: 'long', hairColor: 'red', hat: 'none', facialHair: 'none', outfit: 'ember' } satisfies CharacterAppearance;
  secondSurvivor = createCharacter(look);
  useAuthoredCharacter(secondSurvivor, look);
  placeWorkerOnSurface(secondSurvivor, state);
  scene.add(secondSurvivor);
  population.push({ actor: secondSurvivor, state, runtime: secondRuntime });
}

function initializeAdditionalWorkers(saved?: AdditionalWorkerState[], pending?: AdditionalWorkerId[], expanded = false) {
  if (saved) {
    for (const state of saved) installAdditionalWorker({ ...state });
  }
  pendingAdditionalWorkers = pendingFounders(saved, pending, expanded);
  spawnPendingAdditionalWorkers();
  additionalSpawnRetry = 15;
  if (pendingAdditionalWorkers.length) {
    console.warn('No safe initial site for additional workers:', pendingAdditionalWorkers.join(', '));
    toast('Some survivors are waiting for a safe site');
  }
}

function spawnPendingAdditionalWorkers() {
  let spawned = false;
  for (const definition of EXTRA_WORKERS) {
    if (!pendingAdditionalWorkers.includes(definition.id)) continue;
    const point = findSurvivorSpawn();
    // Every pending founder uses the same search; retry once, not once per unsited person.
    if (!point) break;
    installAdditionalWorker(newAdditionalWorker(seed, definition, point.x, point.z, seededFounders));
    pendingAdditionalWorkers = pendingAdditionalWorkers.filter(id => id !== definition.id);
    spawned = true;
  }
  return spawned;
}

function installAdditionalWorker(state: AdditionalWorkerState) {
  const seeded = appearanceFromSeed(state.appearanceSeed);
  const look = workerIdentity(state)?.appearance ?? (state.id !== 'sini' && state.id !== 'kaisa'
    ? (isWandererId(state.id) || seeded.body === 'masculine' ? seeded : { ...seeded, facialHair: 'none' as const })
    : { ...appearanceFromSeed(state.appearanceSeed), body: 'feminine' as const,
      facialHair: 'none' as const, clothing: state.id === 'sini' ? 'jacket' as const : 'shirt' as const,
      outfit: state.id === 'sini' ? 'sage' as const : 'ember' as const });
  const actor = createCharacter(look);
  useAuthoredCharacter(actor, look);
  placeWorkerOnSurface(actor, state);
  scene.add(actor);
  population.push({ actor, state, runtime: newWorkerRuntime() });
}

function updateWorkerReplacements(dt: number) {
  const ready: WorkerState[] = [];
  let countdownChanged = false;
  let reachedReady = false;
  for (const { state } of workerEntries()) {
    if ((state.health ?? 100) > 0 || state.replacement?.successor) continue;
    const previous = state.replacement?.remaining;
    if (advanceReplacementDelay(state, dt)) {
      ready.push(state);
      if (previous !== 0) reachedReady = true;
    } else if (previous !== state.replacement?.remaining) countdownChanged = true;
  }
  if (!countdownChanged) {
    replacementSaveTimer = 0;
  } else replacementSaveTimer += dt;
  if (reachedReady || replacementSaveTimer >= 5) {
    replacementSaveTimer = 0;
    void saveGame(false);
  }
  replacementRetry = Math.max(0, replacementRetry - dt);
  if (!ready.length || replacementRetry > 0) return;
  replacementRetry = 15;
  const highest = Math.max(0, ...workerEntries().map(({ state }) =>
    isWandererId(state.id) ? Number(state.id.slice(9)) : 0));
  if (highest >= MAX_WANDERERS) {
    console.warn('Wanderer population limit reached; deceased survivors remain in the world');
    return;
  }
  const point = findSurvivorSpawn();
  if (!point) {
    console.warn('No safe site found for a replacement wanderer; arrival will be retried');
    return;
  }
  const parent = ready[0];
  const successor = newWanderer(seed, highest + 1, parent.id, point.x, point.z);
  parent.replacement!.successor = successor.id;
  installAdditionalWorker(successor);
  void saveGame(false);
}

function useWorkerStorage(state: WorkerState, runtime: WorkerRuntime, storage: BuildingRecord, position: THREE.Vector3) {
  const contents = storage.contents ??= emptyStock();
  if (state.activity === 'delivering' && state.carrying && stockRoom(contents, STORAGE_CAPACITY) >= state.carrying) {
    contents.stone += state.carrying;
    state.carrying = 0;
    void saveGame(false);
  } else if (state.activity === 'eating' && contents.food >= 1 && runtime.workTimer === 0) {
    contents.food -= 1;
    state.hunger = Math.min(100, state.hunger + 30);
    runtime.workTimer = 1;
    void saveGame(false);
  } else if (state.activity === 'drinking' && runtime.workTimer === 0
    && (contents.water >= 1 || distillWater(contents, nearWaterAt(position)))) {
    contents.water -= 1;
    state.thirst = Math.min(100, (state.thirst ?? 100) + 30);
    runtime.workTimer = 1;
    void saveGame(false);
  }
}

function useWorkerStationWater(state: WorkerState, runtime: WorkerRuntime, station: ServiceStation) {
  if (runtime.workTimer !== 0) return false;
  if (station.suppliesWater > 0) station.suppliesWater--;
  else if (station.part === 'installed' && station.water > 0) station.water--;
  else return false;
  state.thirst = Math.min(100, (state.thirst ?? 100) + 30);
  runtime.workTimer = 1;
  void saveGame(false);
  return true;
}

function useWorkerOwnFood(state: WorkerState, runtime: WorkerRuntime) {
  if (!state.inventory?.food || runtime.workTimer !== 0) return false;
  state.inventory.food--;
  state.hunger = Math.min(100, state.hunger + 30);
  runtime.workTimer = 1;
  void saveGame(false);
  return true;
}

function useWorkerOwnWater(state: WorkerState, runtime: WorkerRuntime) {
  if (!state.inventory?.water || runtime.workTimer !== 0) return false;
  state.inventory.water--;
  state.thirst = Math.min(100, (state.thirst ?? 100) + 30);
  runtime.workTimer = 1;
  void saveGame(false);
  return true;
}

function updateAutonomousNpc(dt: number, daylight: number, actor: THREE.Group, state: WorkerState, runtime: WorkerRuntime) {
  const active = planetDistanceMeters(actor.position, player.position) < 60;
  actor.visible = active;
  advanceAutonomousNeeds(state, dt);
  if ((state.health ?? 100) > 0 && (state.grudgeSeconds ?? 0) > 0) {
    state.grudgeSeconds = Math.max(0, state.grudgeSeconds! - dt);
    runtime.grudgeSaveTimer += dt;
    if (state.grudgeSeconds === 0 || runtime.grudgeSaveTimer >= 5) {
      runtime.grudgeSaveTimer = 0;
      void saveGame(false);
    }
  }
  if (active) {
    const cargo = actor.getObjectByName('cargo');
    if (state.carrying && !cargo) {
      const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.28, 0.3), new THREE.MeshStandardMaterial({ color: '#777d77' }));
      parcel.position.set(0, 1.05, 0.45);
      parcel.name = 'cargo';
      actor.add(parcel);
    } else if (!state.carrying && cargo) { actor.remove(cargo); disposeCharacter(cargo); }
  }
  if ((state.health ?? 100) <= 0) {
    if (!active) return;
    actor.rotation.order = 'YXZ';
    actor.rotation.x = -Math.PI / 2;
    runtime.corpseSupportTimer = Math.max(0, runtime.corpseSupportTimer - dt);
    if (runtime.corpseSupportTimer > 0) return;
    runtime.corpseSupportTimer = 0.5;
    const dx = Math.sin(actor.rotation.y), dz = Math.cos(actor.rotation.y);
    actor.position.y = Math.max(...[0, 0.6, 1.2, 1.8].map(distance => {
      const x = actor.position.x + dx * distance, z = actor.position.z + dz * distance;
      return floorSurface(structures, x, z, actor.position.y, world.heightAt(x, z));
    })) + 0.1;
    state.y = actor.position.y;
    return;
  }
  runtime.workTimer = Math.max(0, runtime.workTimer - dt);
  runtime.attackCooldown = Math.max(0, runtime.attackCooldown - dt);
  if (!active && (state.grudgeSeconds ?? 0) > 0) {
    state.activity = 'waiting';
    return;
  }
  if (!active && !(state.inventory?.food && state.hunger < 60) && !(state.inventory?.water && (state.thirst ?? 100) < 60)
    && !buildingRecords.some(record => record.kind === 'storage'
    && planetDistanceMeters(actor.position, record) < 2.5)
    && !(serviceStation && planetDistanceMeters(actor.position, serviceStation) < 2.5)) return;
  const storages = buildingRecords.filter(record => record.kind === 'storage');
  const closest = (items: BuildingRecord[]) => items.sort((a, b) =>
    planetDistanceMeters(a, actor.position) - planetDistanceMeters(b, actor.position))[0];
  const cargoStorage = closest(storages.filter(record => stockRoom(record.contents ?? emptyStock(), STORAGE_CAPACITY) >= 2));
  const foodStorage = closest(storages.filter(record => (record.contents?.food ?? 0) >= 1));
  const waterStorages = storages.filter(record => (record.contents?.water ?? 0) >= 1
    || ((state.thirst ?? 100) < 60 && (record.contents?.wood ?? 0) >= 1 && storageNearWater(record, performance.now())));
  let waterStorage = closest([...waterStorages]);
  const wildFood = active && state.hunger < 60 && !(state.inventory?.food)
    ? world.findNearest(actor.position.x, actor.position.z, 40, 'food') : undefined;
  const useWildFood = Boolean(wildFood && (!foodStorage
    || planetDistanceMeters(actor.position, world.resourcePosition(wildFood)) < planetDistanceMeters(actor.position, foodStorage)));
  const stationWater = serviceStation && (serviceStation.suppliesWater > 0
    || (serviceStation.part === 'installed' && serviceStation.water > 0)) ? serviceStation : null;
  let useStationWater = Boolean(stationWater && (!waterStorage
    || planetDistanceMeters(actor.position, stationWater) < planetDistanceMeters(actor.position, waterStorage)));
  state.activity = chooseAutonomousActivity(state, gameMinutes, Boolean(cargoStorage),
    Boolean(state.inventory?.food || foodStorage || wildFood), storages.length > 0,
    Boolean(state.inventory?.water || waterStorage || stationWater));
  let destination: THREE.Vector3 | undefined;
  const visible = (target: { x: number; y: number; z: number }, excluded?: BuildingRecord) => {
    const station = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, actor.position.x, actor.position.z);
    const stationY = station ? world.heightAt(station.x, station.z) : 0;
    return !enemySightBlocked({ x: actor.position.x, y: actor.position.y + 0.9, z: actor.position.z },
      { x: target.x, y: target.y + 0.9, z: target.z }, structures, buildingRecords.filter(record => record !== excluded),
      (x, z) => world.heightAt(x, z),
      (x, y, z) => Boolean(station && y >= stationY && y <= stationY + 2.6 && serviceStationWall(x, z, station)));
  };
  if (state.activity === 'drinking' && !state.inventory?.water) {
    const preferred = useStationWater ? stationWater : waterStorage;
    const nearbyAlternatives = waterStorages.filter(record => record !== preferred
      && planetDistanceMeters(actor.position, record) < 2.5);
    const alternateStation = !useStationWater && stationWater
      && planetDistanceMeters(actor.position, stationWater) < 2.5 ? stationWater : null;
    if (preferred && planetDistanceMeters(actor.position, preferred) < 2.5
      && (nearbyAlternatives.length || alternateStation)) {
      let onShore: boolean | undefined;
      const usableStorage = (record: BuildingRecord) => ((record.contents?.water ?? 0) >= 1
        || (onShore ??= nearWaterAt(actor.position))) && visible(record, record);
      const stationTarget = (station: ServiceStation) =>
        ({ x: station.x, y: world.heightAt(station.x, station.z), z: station.z });
      const preferredUsable = useStationWater && stationWater
        ? visible(stationTarget(stationWater))
        : waterStorage && usableStorage(waterStorage);
      if (!preferredUsable) {
        const alternative = closest(nearbyAlternatives.filter(usableStorage));
        const stationUsable = alternateStation && visible(stationTarget(alternateStation));
        if (alternative || stationUsable) {
          useStationWater = Boolean(alternateStation && stationUsable && (!alternative
            || planetDistanceMeters(actor.position, alternateStation) < planetDistanceMeters(actor.position, alternative)));
          waterStorage = alternative;
        }
      }
    }
  }
  const storage = state.activity === 'delivering' ? cargoStorage : state.activity === 'eating' && !useWildFood ? foodStorage
    : state.activity === 'drinking' && !useStationWater ? waterStorage : undefined;
  const angry = (state.grudgeSeconds ?? 0) > 0;
  if (!active) {
    if (state.activity === 'eating' && (state.inventory?.food ?? 0) > 0) {
      useWorkerOwnFood(state, runtime);
    } else if (state.activity === 'drinking' && (state.inventory?.water ?? 0) > 0) {
      useWorkerOwnWater(state, runtime);
    } else if (state.activity === 'drinking' && useStationWater && stationWater
      && planetDistanceMeters(actor.position, stationWater) < 2.5) {
      const target = { x: stationWater.x, y: world.heightAt(stationWater.x, stationWater.z), z: stationWater.z };
      if (visible(target)) useWorkerStationWater(state, runtime, stationWater);
    } else if (storage && planetDistanceMeters(actor.position, storage) < 2.5 && visible(storage, storage)) {
      useWorkerStorage(state, runtime, storage, actor.position);
    }
    return;
  }
  runtime.senseTimer -= dt;
  if (runtime.senseTimer <= 0) {
    runtime.senseTimer = 0.2;
    const alien = enemies.filter(enemy => enemy.userData.enemyKind === 'alien'
      && worldDistance(actor.position, enemy.position) < 8
      && canDetectPlayer(worldDistance(actor.position, enemy.position),
        THREE.MathUtils.degToRad(planetBearingDegrees(actor.position, enemy.position)) - actor.rotation.y,
        daylight, false, false) && visible(enemy.position))
      .sort((a, b) => worldDistance(actor.position, a.position) - worldDistance(actor.position, b.position))[0];
    runtime.threat = alien ? { actor: alien, lastSeen: alien.position.clone() } : null;
  }
  if (runtime.threat && !enemies.includes(runtime.threat.actor)) runtime.threat = null;
  if (runtime.threat) {
    state.activity = 'waiting';
    const { actor: alien, lastSeen } = runtime.threat;
    const distance = worldDistance(actor.position, lastSeen);
    if (distance > 1.4) destination = lastSeen;
    else if (runtime.attackCooldown === 0 && worldDistance(actor.position, alien.position) <= 1.4 && visible(alien.position)) {
      actor.rotation.y = THREE.MathUtils.degToRad(planetBearingDegrees(actor.position, alien.position));
      runtime.attackCooldown = 2;
      alien.userData.health = (alien.userData.health as number) - 1;
      alien.userData.hurtAnimation = 0.35;
      effects.burst(alien.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 'damage');
      if (alien.userData.health <= 0) {
        scene.remove(alien);
        disposeCharacter(alien);
        enemies.splice(enemies.indexOf(alien), 1);
        runtime.threat = null;
      }
    }
  } else if (angry) {
    state.activity = 'waiting';
    const distance = planetDistanceMeters(actor.position, player.position);
    if (!driving && distance < 8 && visible(player.position)) {
      if (distance > 1.5) destination = player.position;
      else if (runtime.attackCooldown === 0) {
        actor.rotation.y = THREE.MathUtils.degToRad(planetBearingDegrees(actor.position, player.position));
        runtime.attackCooldown = 2;
        const fixedFemale = !workerIdentity(state)
          && (state.id === 'aino' || state.id === 'leena' || state.id === 'sini' || state.id === 'kaisa');
        damagePlayer(8, `${workerDisplayName(state)} is defending ${fixedFemale ? 'herself' : 'themself'}`);
        void saveGame(false);
      }
    }
  } else if (state.activity === 'drinking' && (state.inventory?.water ?? 0) > 0) {
    useWorkerOwnWater(state, runtime);
  } else if (state.activity === 'drinking' && useStationWater && stationWater) {
    destination = new THREE.Vector3(stationWater.x, world.heightAt(stationWater.x, stationWater.z), stationWater.z);
    if (planetDistanceMeters(actor.position, stationWater) < 2.5 && visible(destination) && runtime.workTimer === 0) {
      useWorkerStationWater(state, runtime, stationWater);
      destination = undefined;
    }
  } else if (state.activity === 'eating' && (state.inventory?.food ?? 0) > 0) {
    useWorkerOwnFood(state, runtime);
  } else if (storage) {
    destination = new THREE.Vector3(storage.x, storage.y, storage.z);
    if (planetDistanceMeters(actor.position, storage) < 2.5 && visible(destination, storage)
      && (state.activity !== 'drinking' || (storage.contents?.water ?? 0) >= 1 || nearWaterAt(actor.position))) {
      useWorkerStorage(state, runtime, storage, actor.position);
      destination = undefined;
    }
  } else if (state.activity === 'eating' && wildFood && useWildFood) {
    destination = world.resourcePosition(wildFood);
    if (planetDistanceMeters(actor.position, destination) < 1.35 && visible(destination) && runtime.workTimer === 0) {
      const found = world.gatherNearest(actor.position.x, actor.position.z, 1.4, 'food');
      if (found) {
        state.inventory ??= { food: 0 };
        state.inventory.food = 1;
        state.hunger = Math.min(100, state.hunger + 30);
        runtime.workTimer = 1;
        destination = undefined;
        void saveGame(false);
      }
    }
  } else if (state.activity === 'following' && planetDistanceMeters(actor.position, player.position) > 2.2) {
    destination = player.position;
  } else if (state.activity === 'gathering') {
    const target = world.findNearest(actor.position.x, actor.position.z, 40, 'stone');
    if (target) {
      destination = world.resourcePosition(target);
      if (planetDistanceMeters(actor.position, destination) < 1.35 && visible(destination) && runtime.workTimer === 0) {
        const found = world.gatherNearest(actor.position.x, actor.position.z, 1.4, 'stone');
        if (found) {
          state.carrying = 2;
          runtime.workTimer = 1;
          destination = undefined;
          void saveGame(false);
        }
      }
    } else state.activity = storages.length === 0 ? 'scouting' : 'waiting';
  }
  if (!destination && state.activity === 'scouting' && !runtime.threat && !angry) {
    if (!runtime.scoutTarget || planetDistanceMeters(actor.position, runtime.scoutTarget) < 0.6) {
      const bearing = seededNoise(state.appearanceSeed, runtime.scoutSequence++, seed) * 360;
      const point = planetDistanceMeters(actor.position, player.position) > 20
        ? player.position : movePlanetPosition(actor.position, bearing, 5);
      runtime.scoutTarget = new THREE.Vector3(point.x, world.heightAt(point.x, point.z), point.z);
    }
    destination = runtime.scoutTarget;
  } else if (state.activity !== 'scouting') {
    runtime.scoutTarget = null;
  }
  let movement = 0;
  if (destination && runtime.blockedTime < 2) {
    const bearing = planetBearingDegrees(actor.position, destination);
    const geographic = planetPositionToGeographic(actor.position.x, actor.position.z, actor.position.y);
    const next = runtimeFrame.move(actor.position, geographic, bearing, Math.min(1.4 * dt, planetDistanceMeters(actor.position, destination)));
    const body = { id: state.id, pose: { position: { x: actor.position.x, z: actor.position.z, geographic }, bottomY: actor.position.y },
      radius: 0.35, height: 1.8 };
    const result = wildlifeCollision.moveBody({ body, to: { position: next, bottomY: workerSurface(next.x, next.z, actor.position.y) },
      dt, detour: true, canOccupy: point => {
        const ground = world.heightAt(point.x, point.z);
        const surface = workerSurface(point.x, point.z, actor.position.y, ground);
        const station = serviceStation && nearestPlanetPosition(serviceStation.x, serviceStation.z, point.x, point.z);
        return ground > 0.1 && Math.abs(surface - actor.position.y) < 0.5
          && planetDistanceMeters(point, vehicle.position) > 2
          && !workerFloorBlocksMove(structures, actor.position, { x: point.x, y: surface, z: point.z })
          && !(station && serviceStationWall(point.x, point.z, station, 0.35));
      } });
    if (result.status === 'incomplete') reportCollisionUnavailable(result.reason ?? 'unavailable');
    if (result.travelledM > 0.001) {
      actor.position.x = result.pose.position.x;
      actor.position.z = result.pose.position.z;
      actor.position.y = workerSurface(actor.position.x, actor.position.z, actor.position.y);
      state.x = actor.position.x;
      state.y = actor.position.y;
      state.z = actor.position.z;
      actor.rotation.y = dampAngle(actor.rotation.y, THREE.MathUtils.degToRad(bearing), 8, dt);
      runtime.blockedTime = 0;
      movement = 1;
    } else runtime.blockedTime += dt;
  } else if (destination) {
    state.activity = 'waiting';
    runtime.blockedTime += dt;
    if (runtime.blockedTime >= 7) {
      runtime.blockedTime = 0;
      runtime.scoutTarget = null;
    }
  } else runtime.blockedTime = 0;
  animateCharacter(actor, dt, movement, false, runtime.attackCooldown > 1.55 ? 'attack' : undefined,
    Boolean(state.carrying), runtime.attackCooldown - 1.55);
}

function animateCharacter(character: THREE.Group, dt: number, movement: number, running = false, action?: typeof animationAction, carrying = false, actionTime = animationActionTime) {
  const attackTool = character === player ? selectedWeapon === 'axe' ? 'chop' : selectedWeapon === 'stick' ? 'stick'
    : selectedWeapon === 'saw' ? 'saw' : selectedWeapon === 'pickaxe' ? 'mine' : null : character.userData.enemy ? 'weapon' : null;
  const sawTarget: unknown = character.userData.sawTarget;
  if (updateAuthoredCharacter(character, dt, movement, running, action, carrying, attackTool,
    sawTarget instanceof THREE.Vector3 ? sawTarget : undefined, character === player && prone,
    character === player ? proneBlend : 0, character === player && swimming, character === player && Boolean(climbing))) return;
  const time = performance.now() * (running ? 0.011 : 0.007);
  const legL = character.getObjectByName('legL');
  const legR = character.getObjectByName('legR');
  const armL = character.getObjectByName('armL');
  const armR = character.getObjectByName('armR');
  const torso = character.getObjectByName('torso');
  const kneeL = character.getObjectByName('kneeL');
  const kneeR = character.getObjectByName('kneeR');
  const elbowL = character.getObjectByName('elbowL');
  const elbowR = character.getObjectByName('elbowR');
  if (character === player && climbing) {
    const stroke = Math.sin(character.position.y / 0.3 * Math.PI);
    if (armL && armR) { armL.rotation.set(-2.2 + stroke * 0.35, 0, -0.15); armR.rotation.set(-2.2 - stroke * 0.35, 0, 0.15); }
    if (elbowL && elbowR) elbowL.rotation.x = elbowR.rotation.x = -0.45;
    if (legL && legR) { legL.rotation.x = 0.3 + stroke * 0.35; legR.rotation.x = 0.3 - stroke * 0.35; }
    if (kneeL && kneeR) { kneeL.rotation.x = 0.5 - stroke * 0.25; kneeR.rotation.x = 0.5 + stroke * 0.25; }
    return;
  }
  if (character === player && swimming) {
    const stroke = (1 + Math.sin(performance.now() * (movement > 0.1 ? 0.004 : 0.0015))) * 0.5;
    if (armL && armR) {
      armL.rotation.set(-2.5 + stroke * 0.8, 0, -stroke * 0.6);
      armR.rotation.set(-2.5 + stroke * 0.8, 0, stroke * 0.6);
    }
    if (elbowL && elbowR) elbowL.rotation.x = elbowR.rotation.x = -stroke * 0.5;
    if (legL && legR) {
      legL.rotation.set(stroke * 0.25, 0, -stroke * 0.3);
      legR.rotation.set(stroke * 0.25, 0, stroke * 0.3);
    }
    if (kneeL && kneeR) kneeL.rotation.x = kneeR.rotation.x = stroke * 0.6;
    return;
  }
  const moving = movement > 0.1;
  const swing = moving ? Math.sin(time) * (running ? 0.75 : 0.48) : 0;
  const blend = 1 - Math.exp(-12 * dt);
  if (legL && legR) {
    legL.rotation.x = THREE.MathUtils.lerp(legL.rotation.x, swing, blend);
    legR.rotation.x = THREE.MathUtils.lerp(legR.rotation.x, -swing, blend);
  }
  if (kneeL && kneeR) {
    kneeL.rotation.x = THREE.MathUtils.lerp(kneeL.rotation.x, Math.max(0, -swing) * 0.8, blend);
    kneeR.rotation.x = THREE.MathUtils.lerp(kneeR.rotation.x, Math.max(0, swing) * 0.8, blend);
  }
  if (armL && armR) {
    const actionSwing = action === 'hurt' ? -0.5 : action === 'saw'
      ? -1.05 + Math.sin((0.75 - actionTime) * 15) * 0.3
      : action ? -1.5 * Math.sin((1 - actionTime / 0.6) * Math.PI) : swing * 0.65;
    const enemyPose = character.userData.enemyKind === 'undead' || character.userData.enemyKind === 'nightcreature' ? -0.55 : 0;
    armL.rotation.x = THREE.MathUtils.lerp(armL.rotation.x, carrying ? -1.1 : enemyPose - swing * 0.65, blend);
    armR.rotation.x = THREE.MathUtils.lerp(armR.rotation.x, carrying ? -1.1 : actionSwing, blend);
  }
  if (elbowL && elbowR) {
    elbowL.rotation.x = THREE.MathUtils.lerp(elbowL.rotation.x, carrying ? -0.5 : -0.15, blend);
    elbowR.rotation.x = THREE.MathUtils.lerp(elbowR.rotation.x, carrying ? -0.5 : action ? -0.4 : -0.15, blend);
  }
  if (!character.userData.enemy) {
    for (const kind of ['chop', 'mine', 'weapon', 'stick', 'saw'] as const) {
      const tool = character.getObjectByName(`tool-${kind}`);
      if (tool) tool.visible = kind === visibleCharacterTool(action, attackTool);
    }
  }
  if (torso) torso.scale.y = 1 + Math.sin(performance.now() * 0.002) * 0.012;
}

function drawMinimap() {
  const map = document.querySelector<HTMLCanvasElement>('#minimap')!;
  const ctx = map.getContext('2d')!;
  const scale = 1.7;
  ctx.clearRect(0, 0, map.width, map.height);
  ctx.fillStyle = '#78a96a';
  ctx.fillRect(0, 0, map.width, map.height);
  for (let y = -45; y < 45; y += 4) {
    for (let x = -45; x < 45; x += 4) {
      const wx = player.position.x + x;
      const wz = player.position.z - y;
      const h = world.heightAt(wx, wz);
      ctx.fillStyle = h < 0 ? '#4e9daa' : h > 4.4 ? '#7d8580' : '#72a85d';
      ctx.fillRect(map.width / 2 + x * scale - 3, map.height / 2 + y * scale - 3, 7, 7);
    }
  }
  ctx.fillStyle = '#f4ce68';
  ctx.beginPath();
  ctx.arc(map.width / 2, map.height / 2, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f3f5e8';
  ctx.save();
  ctx.translate(map.width / 2, map.height / 2);
  const heading = driving ? vehicle.rotation.y + Math.PI / 2 : player.rotation.y;
  ctx.rotate(heading);
  ctx.beginPath();
  ctx.moveTo(0, -15);
  ctx.lineTo(-5, -4);
  ctx.lineTo(5, -4);
  ctx.closePath();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#263d35';
  ctx.stroke();
  ctx.fill();
  ctx.restore();
  buildings.forEach(building => {
    ctx.fillStyle = '#bf6c45';
    ctx.fillRect(map.width / 2 + (building.position.x - player.position.x) * scale, map.height / 2 - (building.position.z - player.position.z) * scale, 5, 5);
  });
  enemies.forEach(enemy => {
    ctx.fillStyle = '#b84d55';
    ctx.fillRect(map.width / 2 + (enemy.position.x - player.position.x) * scale, map.height / 2 - (enemy.position.z - player.position.z) * scale, 4, 4);
  });
  wildlife.forEach(animal => {
    ctx.fillStyle = animal.species === 'wolf' ? '#9a5962' : '#f2e4a5';
    ctx.fillRect(map.width / 2 + (animal.x - player.position.x) * scale, map.height / 2 - (animal.z - player.position.z) * scale, 3, 3);
  });
  ctx.font = 'bold 12px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#263d35';
  ctx.strokeText('N', map.width / 2, 20);
  ctx.fillStyle = '#f3f5e8';
  ctx.fillText('N', map.width / 2, 20);
  ctx.strokeStyle = '#dfeada';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(map.width / 2, map.height / 2, 82, 0, Math.PI * 2);
  ctx.stroke();
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('new-dawn', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('saves');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readSaveRecord(key: string) {
  const db = await openDatabase();
  try {
    const request = db.transaction('saves', 'readonly').objectStore('saves').get(key);
    return await new Promise<unknown>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

async function exportSave() {
  try {
    const saved = await readSaveRecord('primary');
    if (!saved) { toast('No saved world found'); return; }
    if (!isSaveData(saved)) { toast('Save is invalid or from an unsupported version'); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(saved, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'new-dawn-save.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Save exported');
  } catch (error) {
    console.error('Could not export world', error);
    toast('Could not export world. Check browser storage.');
  }
}

async function importSave(file: File) {
  try {
    if (file.size > 5 * 1024 * 1024) { toast('Save file is too large'); return; }
    const saved: unknown = JSON.parse(await file.text());
    if (!isSaveData(saved)) { toast('Save is invalid or from an unsupported version'); return; }
    const existing = await readSaveRecord('primary');
    if (existing && !window.confirm('Replace the current saved world? A backup will be kept in this browser.')) return;
    const db = await openDatabase();
    try {
      const tx = db.transaction('saves', 'readwrite');
      const store = tx.objectStore('saves');
      if (existing) store.put(existing, 'pre-import-backup');
      store.put(saved, 'primary');
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Import transaction aborted'));
      });
    } finally {
      db.close();
    }
    clearDiveRecovery();
    toast('Save imported. Select Continue.');
  } catch (error) {
    console.error('Could not import world', error);
    toast('Could not import world. Check the file and browser storage.');
  }
}

let saveQueue: Promise<void> = Promise.resolve();
let lastSavedDiveFingerprint: string | null = null;
const pendingDiveFingerprints = new Set<string>();
const DIVE_RECOVERY_KEY = 'new-dawn-dive-recovery';

function clearDiveRecovery() {
  try { sessionStorage.removeItem(DIVE_RECOVERY_KEY); }
  catch (error) {
    console.error('Could not clear diving recovery state', error);
    toast('Could not clear diving recovery state');
  }
}

window.addEventListener('pagehide', () => {
  if (!gameStarted || !divingState.diving) return;
  const fingerprints = [...pendingDiveFingerprints];
  if (lastSavedDiveFingerprint) fingerprints.push(lastSavedDiveFingerprint);
  try {
    sessionStorage.setItem(DIVE_RECOVERY_KEY, JSON.stringify({ fingerprints, air: divingState.air, health }));
  } catch (error) {
    console.error('Could not preserve diving state on page exit', error);
  }
});

async function saveGame(notify: boolean, amendSnapshot?: (snapshot: SaveData) => void) {
  if (!gameStarted) return false;
  try {
    if (residenceSaveBarrier && !amendSnapshot) await residenceSaveBarrier;
    if (!gameStarted) return false;
    // A save made on a ladder recovers to the actual grounded mount point.
    const savedPlayer = climbing?.anchor ?? player.position;
    const savedGeographic = climbing ? planetPositionToGeographic(savedPlayer.x, savedPlayer.z, savedPlayer.y) : playerGeographic;
    const snapshot: SaveData = structuredClone({
      version: 13,
      seed,
      outfit,
      appearance: { ...appearance },
      playerName: characterName,
      npcAppearanceSeed,
      wildlife: wildlife.map(animal => ({ ...animal })),
      player: { x: savedPlayer.x, y: savedPlayer.y, z: savedPlayer.z },
      planetPositions: {
        player: { ...savedGeographic, altitude: savedPlayer.y },
        vehicle: { ...vehicleGeographic, altitude: world.heightAt(vehicle.position.x, vehicle.position.z) },
        npc: { ...npcGeographic, altitude: world.heightAt(npc.position.x, npc.position.z) },
      },
      npc: { x: npc.position.x, z: npc.position.z },
      ...(autonomousNpcState ? { autonomousNpc: { ...autonomousNpcState } } : {}),
      ...(secondSurvivorState ? { secondSurvivor: { ...secondSurvivorState } } : {}),
      additionalWorkers: workerEntries().map(entry => entry.state)
        .filter((state): state is AdditionalWorkerState => state.id !== 'aino' && state.id !== 'leena')
        .map(state => ({ ...state })),
      pendingAdditionalWorkers: [...pendingAdditionalWorkers],
      expandedPopulation: true,
      ...(seededFounders ? { seededFounders: true as const } : {}),
      diving: { ...divingState },
      resources,
      buildings: buildingRecords,
      structures,
      autoRoof,
      ...(roofStyle !== 'flat' ? { roofStyle } : {}),
      ...(roofAxis !== 'auto' ? { roofAxis } : {}),
      ...(pendingRoofs.size ? { pendingRoofs: [...pendingRoofs.values()] } : {}),
      terrain: world.snapshot(),
      roads: roads.map(road => ({ ...road })),
      paint: surfacePaint.map(paint => ({ ...paint, strokes: paint.strokes.map(stroke => ({ ...stroke })) })),
      atlas: {
        explored: [...atlasState.explored],
        markers: atlasState.markers.map(marker => ({ ...marker })),
        zoom: atlasState.zoom,
        centerLatitude: atlasState.centerLatitude,
        centerLongitude: atlasState.centerLongitude,
        level: atlasState.level,
        ...(atlasState.detailZoom === undefined ? {} : { detailZoom: atlasState.detailZoom }),
        ...(atlasState.returnPosition === undefined ? {} : { returnPosition: { ...atlasState.returnPosition } }),
      },
      stones,
      handledStones,
      selectedWeapon,
      axeRequiresCrafting: true,
      backpackEquipped,
      onboarding: { ...onboarding },
      depleted: world.depletedSnapshot(),
      treeHarvest: world.treeHarvestSnapshot(),
      minerals: { ...mineralInventory },
      mining: world.miningSnapshot(),
      ingots: { ...ingots },
      ironPickaxe,
      npcState: { ...npcState },
      health,
      needs: { ...needs },
      healingCredit: rest.healingCredit,
      ...(serviceStation ? { serviceStation: { ...serviceStation } } : {}),
      tools: [...tools],
      ...(torch.crafted ? { torch: { ...torch } } : {}),
      calendar: { minute: gameMinutes, day, speed: gameSpeed },
      vehicle: { x: vehicle.position.x, z: vehicle.position.z, yaw: vehicle.rotation.y },
    });
    amendSnapshot?.(snapshot);
    if (!isSaveData(snapshot)) throw new Error('Invalid world state; the previous save was retained');
    const fingerprint = diveSaveFingerprint(snapshot);
    pendingDiveFingerprints.add(fingerprint);
    const pending = saveQueue.then(async () => {
      const db = await openDatabase();
      try {
        const tx = db.transaction('saves', 'readwrite');
        tx.objectStore('saves').put(snapshot, 'primary');
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error ?? new Error('Save transaction aborted'));
        });
      } finally {
        db.close();
      }
    });
    saveQueue = pending.then(() => undefined, () => undefined);
    try {
      await pending;
      lastSavedDiveFingerprint = fingerprint;
    } finally {
      pendingDiveFingerprints.delete(fingerprint);
    }
    if (notify) toast(climbing ? 'World saved · reload returns to the ladder landing' : 'World saved');
    return true;
  } catch (error) {
    console.error('Could not save world', error);
    toast('Could not save world. Check browser storage and console.');
    return false;
  }
}

async function loadGame() {
  try {
    if (residenceSaveBarrier) await residenceSaveBarrier;
    await saveQueue;
    const saved = await readSaveRecord('primary');
    if (!saved) { toast('No saved world found'); return false; }
    if (!isSaveData(saved)) { toast('Save is invalid or from an unsupported version'); return false; }
    lastSavedDiveFingerprint = diveSaveFingerprint(saved);
    try {
      const recovery = sessionStorage.getItem(DIVE_RECOVERY_KEY);
      if (recovery) recoverDiveVitals(saved, JSON.parse(recovery) as unknown);
      sessionStorage.removeItem(DIVE_RECOVERY_KEY);
    } catch (error) {
      console.error('Could not restore diving state after page exit', error);
      toast('Could not restore diving state after page exit');
    }
      if (!saved.axeRequiresCrafting) {
        const backupDb = await openDatabase();
        try {
          const backupTx = backupDb.transaction('saves', 'readwrite');
          const store = backupTx.objectStore('saves');
          const existing = store.get('pre-equipment-backup');
          existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-equipment-backup'); };
          await new Promise<void>((resolve, reject) => {
            backupTx.oncomplete = () => resolve();
            backupTx.onerror = () => reject(backupTx.error);
            backupTx.onabort = () => reject(backupTx.error ?? new Error('Equipment backup transaction aborted'));
          });
        } finally {
          backupDb.close();
        }
      }
      if (saved.version < 6) {
        const backupDb = await openDatabase();
        const backupTx = backupDb.transaction('saves', 'readwrite');
        const store = backupTx.objectStore('saves');
        const existing = store.get('pre-planet-backup');
        existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-planet-backup'); };
        await new Promise<void>((resolve, reject) => {
          backupTx.oncomplete = () => resolve();
          backupTx.onerror = () => reject(backupTx.error);
          backupTx.onabort = () => reject(backupTx.error ?? new Error('Legacy backup transaction aborted'));
        });
        backupDb.close();
      }
      if (saved.version < 7) {
        const backupDb = await openDatabase();
        const backupTx = backupDb.transaction('saves', 'readwrite');
        const store = backupTx.objectStore('saves');
        const existing = store.get('pre-construction-backup');
        existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-construction-backup'); };
        await new Promise<void>((resolve, reject) => {
          backupTx.oncomplete = () => resolve();
          backupTx.onerror = () => reject(backupTx.error);
          backupTx.onabort = () => reject(backupTx.error ?? new Error('Construction backup transaction aborted'));
        });
        backupDb.close();
      }
      if (saved.version < 8) {
        const backupDb = await openDatabase();
        const backupTx = backupDb.transaction('saves', 'readwrite');
        const store = backupTx.objectStore('saves');
        const existing = store.get('pre-economy-backup');
        existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-economy-backup'); };
        await new Promise<void>((resolve, reject) => {
          backupTx.oncomplete = () => resolve();
          backupTx.onerror = () => reject(backupTx.error);
          backupTx.onabort = () => reject(backupTx.error ?? new Error('Economy backup transaction aborted'));
        });
        backupDb.close();
      }
      if (saved.version < 9) {
        const backupDb = await openDatabase();
        const backupTx = backupDb.transaction('saves', 'readwrite');
        const store = backupTx.objectStore('saves');
        const existing = store.get('pre-glass-backup');
        existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-glass-backup'); };
        await new Promise<void>((resolve, reject) => {
          backupTx.oncomplete = () => resolve();
          backupTx.onerror = () => reject(backupTx.error);
          backupTx.onabort = () => reject(backupTx.error ?? new Error('Glass backup transaction aborted'));
        });
        backupDb.close();
      }
      if (saved.version < 10) {
        const backupDb = await openDatabase();
        const backupTx = backupDb.transaction('saves', 'readwrite');
        const store = backupTx.objectStore('saves');
        const existing = store.get('pre-engineering-backup');
        existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-engineering-backup'); };
        await new Promise<void>((resolve, reject) => {
          backupTx.oncomplete = () => resolve();
          backupTx.onerror = () => reject(backupTx.error);
          backupTx.onabort = () => reject(backupTx.error ?? new Error('Engineering backup transaction aborted'));
        });
        backupDb.close();
      }
      if (saved.version < 11) {
        const backupDb = await openDatabase();
        const backupTx = backupDb.transaction('saves', 'readwrite');
        const store = backupTx.objectStore('saves');
        const existing = store.get('pre-planet-engine-backup');
        existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-planet-engine-backup'); };
        await new Promise<void>((resolve, reject) => {
          backupTx.oncomplete = () => resolve();
          backupTx.onerror = () => reject(backupTx.error);
          backupTx.onabort = () => reject(backupTx.error ?? new Error('Planet engine backup transaction aborted'));
        });
        backupDb.close();
      }
      if (saved.version < 12) {
        const backupDb = await openDatabase();
        const backupTx = backupDb.transaction('saves', 'readwrite');
        const store = backupTx.objectStore('saves');
        const existing = store.get('pre-geographic-movement-backup');
        existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-geographic-movement-backup'); };
        await new Promise<void>((resolve, reject) => {
          backupTx.oncomplete = () => resolve();
          backupTx.onerror = () => reject(backupTx.error);
          backupTx.onabort = () => reject(backupTx.error ?? new Error('Geographic movement backup transaction aborted'));
        });
        backupDb.close();
      }
      if (saved.version < 13) {
        const backupDb = await openDatabase();
        const backupTx = backupDb.transaction('saves', 'readwrite');
        const store = backupTx.objectStore('saves');
        const existing = store.get('pre-timber-backup');
        existing.onsuccess = () => { if (!existing.result) store.put(saved, 'pre-timber-backup'); };
        await new Promise<void>((resolve, reject) => {
          backupTx.oncomplete = () => resolve();
          backupTx.onerror = () => reject(backupTx.error);
          backupTx.onabort = () => reject(backupTx.error ?? new Error('Timber backup transaction aborted'));
        });
        backupDb.close();
      }
      const save = saved;
      seed = save.seed;
      outfit = save.outfit;
      appearance = save.appearance ?? defaultAppearance(save.outfit);
      characterName = save.playerName ?? 'Survivor';
      npcAppearanceSeed = save.npcAppearanceSeed ?? (((seed >>> 0) + 53917) >>> 0);
      resetWorld();
      seededFounders = save.seededFounders === true || (save.additionalWorkers?.some(worker =>
        !isWandererId(worker.id) && worker.generatedIdentity !== undefined) ?? false);
      backpackEquipped = save.backpackEquipped ?? true;
      setAuthoredBackpackVisible(player, backpackEquipped);
      onboarding = save.onboarding ? { ...save.onboarding } : { mode: 'free', gathered: false, openedPack: false };
      if (save.wildlife) resetWildlife(save.wildlife);
      Object.assign(resources, save.resources);
      Object.assign(mineralInventory, save.version >= 8 ? save.minerals : emptyMinerals());
      Object.assign(ingots, { iron: save.version >= 8 ? save.ingots?.iron ?? 0 : 0,
        copper: save.version >= 8 ? save.ingots?.copper ?? 0 : 0, glass: save.version >= 9 ? save.ingots?.glass ?? 0 : 0 });
      ironPickaxe = save.version >= 8 && Boolean(save.ironPickaxe);
      if (save.npcState) Object.assign(npcState, save.npcState);
      if (npcState.carrying && npcState.carryingAmount === undefined) {
        npcState.carryingAmount = npcState.carrying === 'wood' ? 3 : 2;
      }
      health = save.health ?? 100;
      Object.assign(needs, save.needs ?? initialNeeds());
      rest.healingCredit = save.healingCredit ?? 0;
      tools.push(...toolsFromSave(save));
      Object.assign(torch, save.torch ?? { crafted: false, equipped: false, lit: false });
      stones = save.stones ?? 0;
      selectedWeapon = save.selectedWeapon ?? 'fists';
      if (save.handledStones) {
        handledStones.hand = save.handledStones.hand;
        handledStones.dropped.push(...save.handledStones.dropped.map(stone => ({ ...stone })));
      }
      playerGeographic = save.version >= 12 && save.planetPositions
        ? { ...save.planetPositions.player }
        : planetPositionToGeographic(save.player.x, save.player.z, save.player.y ?? 0);
      const savedPlayerPosition = projectGeographicPosition(playerGeographic, new THREE.Vector3(save.player.x, 0, save.player.z));
      vehicleGeographic = save.version >= 12 && save.planetPositions
        ? { ...save.planetPositions.vehicle }
        : planetPositionToGeographic(save.vehicle.x, save.vehicle.z);
      const savedVehiclePosition = projectGeographicPosition(vehicleGeographic, new THREE.Vector3(save.vehicle.x, 0, save.vehicle.z));
      npcGeographic = save.version >= 12 && save.planetPositions?.npc
        ? { ...save.planetPositions.npc }
        : planetPositionToGeographic(save.npc.x, save.npc.z);
      const savedNpcPosition = projectGeographicPosition(npcGeographic, new THREE.Vector3(save.npc.x, 0, save.npc.z));
      world.updateChunks(savedPlayerPosition.x, savedPlayerPosition.z, true);
      world.restore(save.terrain);
      world.restoreDepleted(save.depleted ?? []);
      world.restoreTreeHarvest(save.version >= 13 ? save.treeHarvest ?? {} : {});
      world.restoreMining(save.version >= 8 ? (save.mining ?? {}) : {});
      player.position.set(savedPlayerPosition.x, world.heightAt(savedPlayerPosition.x, savedPlayerPosition.z), savedPlayerPosition.z);
      updateHeldStoneVisual();
      npc.position.set(savedNpcPosition.x, world.heightAt(savedNpcPosition.x, savedNpcPosition.z), savedNpcPosition.z);
      vehicle.position.set(savedVehiclePosition.x, world.heightAt(savedVehiclePosition.x, savedVehiclePosition.z), savedVehiclePosition.z);
      vehicle.rotation.y = THREE.MathUtils.euclideanModulo((save.vehicle.yaw ?? 0) + Math.PI, Math.PI * 2) - Math.PI;
      gameMinutes = save.calendar.minute;
      day = save.calendar.day;
      gameSpeed = save.calendar.speed ?? 2.2;
      (document.querySelector('#gameSpeed') as HTMLInputElement).value = String(gameSpeed);
      save.buildings.forEach(record => {
        const building = createBuilding(record.kind);
        if (record.paintColor) paintBuilding(building, record.paintColor);
        building.position.set(record.x, world.heightAt(record.x, record.z), record.z);
        building.rotation.y = record.rotation;
        scene.add(building);
        buildings.push(building);
        buildingRecords.push({ ...record, charge: record.charge ?? 0, powered: false });
      });
      structures.push(...(save.structures ?? []).map(piece => ({ ...piece })));
      refreshDroppedStoneModels();
      structureCollisionDirty = true;
      roads.splice(0, roads.length, ...(save.roads ?? []).map(road => ({ ...road })));
      world.setFloorCover(structures, roads);
      surfacePaint.splice(0, surfacePaint.length, ...(save.paint ?? []).map(paint => ({ ...paint, strokes: paint.strokes.map(stroke => ({ ...stroke })) })));
      if (save.atlas) {
        atlasState.explored.splice(0, atlasState.explored.length, ...save.atlas.explored);
        atlasState.markers.splice(0, atlasState.markers.length, ...save.atlas.markers.map(marker => ({ ...marker })));
        atlasState.zoom = save.atlas.zoom;
        atlasState.centerLatitude = Number.isFinite(save.atlas.centerLatitude)
          ? THREE.MathUtils.clamp(save.atlas.centerLatitude, -90, 90) : 0;
        atlasState.centerLongitude = Number.isFinite(save.atlas.centerLongitude)
          ? THREE.MathUtils.euclideanModulo(save.atlas.centerLongitude + 180, 360) - 180 : 0;
        atlasState.level = save.atlas.level;
        atlasState.detailZoom = save.atlas.detailZoom;
        atlasState.returnPosition = save.atlas.returnPosition ? { ...save.atlas.returnPosition } : undefined;
      }
      refreshRoads();
      world.setDepositExclusions([
        ...buildingRecords.map(record => ({ x: record.x, z: record.z, radius: buildingRadius(record.kind) + 0.45 })),
        ...structures.map(piece => ({ x: piece.x, z: piece.z, radius: 1 })),
      ]);
      autoRoof = save.autoRoof ?? true;
      roofStyle = save.roofStyle ?? 'flat'; // Older saves omit the flat selection.
      roofAxis = save.roofAxis ?? 'auto';
      for (const request of save.pendingRoofs ?? []) pendingRoofs.set(roofKey(request), { ...request });
      (document.querySelector('#autoRoof') as HTMLInputElement).checked = autoRoof;
      (document.querySelector('#roofStyle') as HTMLSelectElement).value = roofStyle;
      (document.querySelector('#roofAxis') as HTMLSelectElement).value = roofAxis;
      refreshConstruction();
      if (save.player.y !== undefined) {
        const ground = world.heightAt(player.position.x, player.position.z);
        const support = floorSurface(structures, player.position.x, player.position.z, save.player.y, ground);
        const restoringDive = save.diving?.diving && ground < WATER_LEVEL - 1.2 && save.player.y <= SURFACE_SWIM_Y;
        const restoringSwim = !save.diving?.diving && ground < WATER_LEVEL - 1.2
          && save.player.y >= SURFACE_SWIM_Y - 0.5 && save.player.y <= WATER_LEVEL + 0.45
          && !(support > WATER_LEVEL - 1.2 && save.player.y >= support - 0.02);
        player.position.y = restoringDive ? Math.max(ground + 0.3, save.player.y) : restoringSwim ? SURFACE_SWIM_Y : support;
        if (restoringDive || restoringSwim) {
          if (restoringDive) Object.assign(divingState, save.diving);
          swimming = true;
          grounded = false;
          setJumpLabel();
        }
      }
      initializeServiceStation(save.serviceStation);
      initializeAutonomousNpc(save.autonomousNpc, [
        ...(save.additionalWorkers ?? []), ...(save.secondSurvivor ? [save.secondSurvivor] : []),
      ]);
      initializeSecondSurvivor(save.secondSurvivor, save.additionalWorkers);
      initializeAdditionalWorkers(save.additionalWorkers, save.pendingAdditionalWorkers, save.expandedPopulation);
      let vacated = false;
      for (const { state } of workerEntries()) vacated = vacateDeadOwner(structures, state) || vacated;
      refreshResidenceMarkers();
      vehicle.position.y = roverSurfaceAt(vehicle.position.x, vehicle.position.z, vehicle.position.y);
      vehicleGeographic.altitude = vehicle.position.y;
      roverSteeringYaw = 0;
      updateRoverVisual(0, 0, 0, true);
      updatePowerLines();
      rebaseWorld();
      startGame();
      if (vacated) void saveGame(false);
      updateResources();
      updateObjective();
      return true;
  } catch (error) {
    console.error('Could not load world', error);
    toast('Could not load local save');
    return false;
  }
}

setupPwa({
  hasActiveGame: () => gameStarted,
  prepareUpdate: async () => {
    if (!gameStarted) return true;
    releasePointerLock();
    pausedBeforeUpdate = paused;
    updatePending = true;
    paused = true;
    keys.clear();
    move.set(0, 0);
    return saveGame(false);
  },
  cancelUpdate: () => {
    if (updatePending) paused = pausedBeforeUpdate;
    updatePending = false;
  },
  notify: toast,
});
try {
  if (sessionStorage.getItem(UPDATE_RESUME_KEY) === '1') {
    void loadGame().then(loaded => {
      if (!loaded) { toast('Could not restore the world after updating. Try Continue.'); return; }
      try { sessionStorage.removeItem(UPDATE_RESUME_KEY); }
      catch (error) { console.warn('Could not clear update resume marker', error); }
    });
  }
} catch (error) {
  console.warn('Could not access update resume marker', error);
  toast('Automatic update recovery is unavailable. Use Continue to load your save.');
}
