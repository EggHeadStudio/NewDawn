import * as THREE from 'three';
import { onboardingObjective } from './onboarding';
import './style.css';
import type { GameContext } from './game/context';
import { createActorState } from './game/actor-state';
import { createConstructionState } from './game/construction-state';
import { installGameDebug } from './game/debug';
import { createFrameLoop } from './game/frame-loop';
import { createSimulationSystem } from './game/simulation';
import { createRoofState } from './game/roof-state';
import { createRenderSettings } from './game/render-settings';
import { createPlayerMotionState } from './game/player-motion';
import { createCameraInputState } from './game/camera-input';
import { createGameSessionState } from './game/session';
import { createConstructionInputState } from './game/construction-input';
import { createVehicleMotionState } from './game/vehicle-motion';
import { createCombatState } from './game/combat-state';
import { createPointerInputState } from './game/pointer-input';
import { GameSystemRegistry } from './game/system';
import { createWorldRuntimeState } from './game/world-state';
import { minimapSystem } from './systems/atlas/minimap';
import { createAtlasLandingProbe } from './systems/atlas/landing-probe';
import { createAtlasTravel } from './systems/atlas/travel';
import { createRoverLanding } from './systems/atlas/rover-landing';
import { createEnemySpawn } from './systems/aliens/spawn';
import { createEnemyRuntime } from './systems/aliens/runtime';
import { makeCarcass } from './systems/wildlife/carcass';
import { createBodyRuntime } from './systems/wildlife/bodies';
import { bodyWorldContact } from './systems/wildlife/body-contact';
import { serviceStationWall } from './service-station-render';
import { createCorpseBudget } from './systems/wildlife/corpse-budget';
import { registerEnemyCorpseHandler } from './systems/aliens/defeat';
import { enemyBodySize } from './systems/aliens/variants';
import { createNightWanderers, createWandererView, WANDERER_SPEC } from './systems/aliens/wanderers';
import { updateAuthoredAlienLOD } from './authored-alien';
import { createWandererContacts } from './systems/aliens/wanderer-contacts';
import { createFollowCamera } from './systems/camera/follow';
import { createCharacterAnimator } from './systems/character/animation';
import { createAuthoredCharacterLoader, createPlayer, taruAppearance } from './systems/character/avatar';
import { createCharacterProfile } from './systems/character/profile';
import { createPlayerPose } from './systems/character/player-pose';
import { createEnemyProjectiles } from './systems/combat/enemy-projectiles';
import { createPlayerStoneProjectiles } from './systems/combat/player-stones';
import { createMeleeRuntime } from './systems/combat/melee';
import { createDoorInteraction } from './systems/construction/doors';
import { gateClearance } from './systems/construction/gate-clearance';
import { refreshPowerLines } from './systems/construction/power-lines';
import { positionRemovalOutline } from './systems/construction/removal-outline';
import { createRemovalPicker, removalTargetKey, visibleInScene, type RemovalTarget as RemovalTargetOf } from './systems/construction/removal-picker';
import { createRemovalSelection } from './systems/construction/removal-selection';
import { createRemovalGesture } from './systems/construction/removal-gesture';
import { createClearMovement } from './systems/input/clear-movement';
import { createBuildPlacement } from './systems/construction/placement';
import { createBuildPreview } from './systems/construction/preview-runtime';
import { createBuildControls } from './systems/construction/build-controls';
import { createConstructionLifecycle } from './systems/construction/lifecycle';
import { installRoofControls, syncRoofControls } from './systems/construction/roof-controls';
import { createBuildAction, type BuildingRecord } from './systems/construction/build-runtime';
import { createBuilding } from './systems/construction/building-factory';
import { createPaintRuntime, type PaintHistoryEntry } from './systems/construction/paint-runtime';
import { createDemolitionRuntime } from './systems/construction/demolition-runtime';
import { createRoofRuntime } from './systems/construction/roof-runtime';
import { roadMesh } from './systems/construction/road-renderer';
import { createBuildingUtilities } from './systems/construction/utilities';
import { createRoadRuntime } from './systems/construction/road-runtime';
import { createEnvironmentRuntime } from './systems/environment/runtime';
import { createViewportRuntime } from './systems/environment/viewport';
import { createFirePresentation, isFireFixture } from './systems/fire/presentation';
import { createKeyboardInput } from './systems/input/keyboard';
import { installCanvasInput } from './systems/input/canvas';
import { installMouseLook } from './systems/input/mouse-look';
import { createToolModes } from './systems/input/tool-modes';
import { createTouchActions, installJoystick } from './systems/input/touch';
import { installUiTouchGuard } from './systems/input/ui-touch-guard';
import { createTraversal } from './systems/input/traversal';
import { createMovementRuntime } from './systems/input/movement-runtime';
import { createInventoryRuntime } from './systems/inventory/runtime';
import { createInventoryState } from './systems/inventory/state';
import { createGatherRuntime } from './systems/interaction/gather';
import { createInteractionHint } from './systems/interaction/hint';
import { runInteract } from './systems/interaction/interact';
import { createPhysicalStoneRuntime } from './systems/interaction/physical-stones';
import { createStationRuntime } from './systems/station/runtime';
import { createSurvivalRuntime } from './systems/survival/runtime';
import { createSurfaceEffects } from './systems/survival/surface-effects';
import { createSurvivalState } from './systems/survival/state';
import { createPlayerDamage } from './systems/survival/player-damage';
import { createTerrainRuntime } from './systems/terrain/runtime';
import { createRoverInteraction } from './systems/vehicle/interaction';
import { createRoverFleet, findParkedRovers } from './systems/vehicle/fleet';
import { createBoatRuntime } from './systems/vehicle/boat-runtime';
import { findCoastalBoats, findRegionalBoats } from './systems/vehicle/boat-motion';
import { SEA_LEVEL } from './systems/terrain/sea-surface';
import { createRoverVisualRuntime, sampleRoverSurface } from './systems/vehicle/visual-runtime';
import { createWildlifePresentation } from './systems/wildlife/presentation';
import { createHorseRiding } from './systems/wildlife/riding';
import { poseHorseRider, restoreHorseRider } from './systems/wildlife/rider-pose';
import { createLivestockBreedingSystem } from './systems/wildlife/breeding-system';
import { createCommunityRuntime } from './systems/settlements/runtime';
import { createWorldLife } from './systems/settlements/world-life';
import type { SettlementSite } from './systems/settlements/world-sites';
import { npcHomeSiteProblem } from './systems/npc/home-sites';
import { createGuestSession } from './systems/ownership/guest-session';
import { createWildlifeSession } from './systems/wildlife/session';
import { createEntityProjection } from './systems/world/entity-projection';
import { createWorldFrameRuntime, projectGeographicPosition, transportProjectedAngle, worldDistance } from './systems/world/frame';
import { dampAngle } from './camera';
import { createWorldReset } from './systems/world/reset';
import { createCollisionCache } from './systems/world/collision-cache';
import { renderGameLayout } from './systems/ui/layout';
import { installAtlasPanel } from './systems/ui/panels/atlas';
import { catalog, installBuildCatalog, type BuildKind } from './systems/ui/panels/build';
import { installCharacterPanel } from './systems/ui/panels/character';
import { installControlsGuide } from './systems/ui/panels/controls-guide';
import { installMainMenu } from './systems/ui/panels/main-menu-controller';
import { installTerrainToolbar } from './systems/ui/panels/terrain-toolbar';
import { installRoadToolbar } from './systems/ui/panels/road-toolbar';
import { installPaintToolbar } from './systems/ui/panels/paint-toolbar';
import { createPackInventoryRefresh, installPackEquipment, installPackSurvival, installPackVisibility } from './systems/ui/panels/pack';
import { installPauseSettings } from './systems/ui/panels/pause';
import { createSessionControls } from './systems/ui/session-controls';
import { createGameplayBlocker } from './systems/ui/gameplay-blocker';
import { installPwaController } from './systems/ui/pwa-controller';
import { installPerformancePanel } from './systems/ui/panels/performance';
import { installResidencePanel } from './systems/ui/panels/residence';
import { installRoofConfirm } from './systems/ui/panels/roof-confirm';
import { installSmelterPanel } from './systems/ui/panels/smelter';
import { installStationPanel } from './systems/ui/panels/station';
import { installStoragePanel } from './systems/ui/panels/storage';
import { installTaruPanel } from './systems/ui/panels/taru';
import { createToolHubController } from './systems/ui/panels/tool-hub-controller';
import { createToastNotifier } from './systems/ui/panels/toast';
import { installWorkerPanel } from './systems/ui/panels/worker';
import { World, biomeAt, safeSpawn } from './world';
import { EARTH_TERRAIN_PROFILE, type EarthTerrain } from './systems/terrain/earth';
import { buildingRadius, isNight, type HandTool } from './gameplay';
import type { SaveData } from './save';
import { openDatabase, readSaveRecord } from './systems/save/database';
import { createDiveSessionRecovery } from './systems/save/dive-recovery';
import { backupLegacySave } from './systems/save/migrations/legacy-backups';
import { createSaveWriteQueue, writePrimarySave } from './systems/save/write-queue';
import { createSaveController } from './systems/save/controller';
import { createLoadController } from './systems/save/load-controller';
import { createWorldRestore } from './systems/save/restore-world';
import { autoSaveSystem } from './systems/save/autosave';
import { captureSaveSnapshot } from './systems/save/snapshot';
import type { NpcState } from './systems/npc/taru';
import { createTaruRuntime } from './systems/npc/taru-runtime';
import { createAutonomousNpcRuntime, type WorkerRuntime } from './systems/npc/runtime';
import { createNpcHomeSession } from './systems/npc/home-session';
import { createPopulationRuntime } from './systems/npc/population';
import { createPopulationState } from './systems/npc/population-state';
import { createWorkerSurface } from './systems/npc/surface';
import { createWorkerDamage } from './systems/npc/damage';
import { isSettlerId, workerDisplayName, type WorkerState } from './systems/npc/workers';
import { Effects, Precipitation } from './effects';
import { updateWildlife } from './wildlife';
import { installLanguageSelection } from './language';
import { disposeCharacter } from './characters';
import { poseAuthoredRightHand, setAuthoredBackpackVisible } from './authored-character';
import { ResidentialMarkers } from './systems/ownership/residential-markers';
import { createResidenceMarkerRuntime } from './systems/ownership/marker-runtime';
import { createResidenceRuntime } from './systems/ownership/runtime';
import { enterImmersiveMode } from './pwa';
import { bearingToProjectedAngle, movePlanetPosition, nearestPlanetPosition, planetBearingDegrees, planetDistanceMeters, planetPositionToGeographic, projectedAngleToBearing } from './planet';
import type { RoadSegment } from './roads';
import type { SurfacePaint } from './paint';
import { paintBuilding } from './building-paint';
import type { AtlasState, GeographicPosition } from './geography';
import { buildingBlocks, rayIsObstructed, structuralPieceBlocks } from './physics';
import { PlanetaryRuntimeFrame } from './runtime-frame';
import { isFloorPiece, type StructuralPiece } from './construction';
import type { RoofRequest } from './roof';
import { ConstructionRenderer } from './construction-render';
import { ConstructionStages } from './construction-animation';
import { buildingRemovalProblem, planBuildingRemoval, planPieceRemoval, planRoadRemoval } from './construction-removal';
import type { ResourceStock } from './storage';
import type { ServiceStation } from './service-station';
import { Sky } from './sky';
import { WaterEffects } from './water-effects';
import { Footprints } from './footprints';
import { getRoverVariant, getRoverVisual } from './rover';
import { ROVER_PROFILES } from './systems/vehicle/rover-variants';
import { createWildlifeCollision } from './wildlife-collision';
import { attachHandTorch, createHandTorch, createStructureFlame, FireSparks } from './systems/fire/renderer';
import { createStructureFire, STRUCTURE_FLAME_LIMIT } from './systems/fire/spread';
import { quenchNearbyFire } from './systems/fire/bucket';
import { createBucketVisual } from './systems/fire/bucket-visual';
import { createBrushFire } from './systems/fire/brush';
import { installBucketPanel } from './systems/ui/panels/bucket';
import { createCharacter, createVehicle } from './assets';

type SelectedWeapon = HandTool;

const app = document.querySelector<HTMLDivElement>('#app')!;
// Only the automated fixture server can expose the coordinate-specific classic scenarios.
const classicFixture = import.meta.env.DEV && import.meta.env.MODE === 'e2e'
  && !new URLSearchParams(location.search).has('earth');
app.innerHTML = renderGameLayout(classicFixture);
const toolHubController = createToolHubController({
  get gameStarted() { return gameSession.gameStarted; },
  get driving() { return vehicleMotion.driving; },
  get buildMode() { return constructionInput.buildMode; },
  get climbing() { return Boolean(playerMotion.climbing) || Boolean(horseRiding.animal); },
  get player() { return actorState.player; },
  get handledStones() { return handledStones; },
  get tools() { return tools; },
  get stones() { return combat.stones; },
  get selectedWeapon() { return combat.selectedWeapon; },
  set selectedWeapon(value) { combat.selectedWeapon = value; },
  get animationActionTime() { return combat.animationActionTime; },
  set animationActionTime(value) { combat.animationActionTime = value; },
  get gatherHintTimer() { return gameSession.interactionHint.timer; },
  set gatherHintTimer(value) { gameSession.interactionHint.timer = value; },
  gameplayBlocked,
  refreshStoneHandling: () => refreshStoneHandling(),
  closeResourceDetails,
  releasePointerLock: () => releasePointerLock(),
  updateGatherHint: dt => updateGatherHint(dt),
  animateCharacter: (character, dt, movement) => animateCharacter(character, dt, movement),
  toast,
  saveGame,
  enterTerrainTool,
  enterPaintTool,
});
const controlsGuide = installControlsGuide(app);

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
const structureFlames = Array.from({ length: STRUCTURE_FLAME_LIMIT }, () => createStructureFlame());
scene.add(...structureFlames);
const initialSeed = 1847;
const renderSettings = createRenderSettings(matchMedia('(pointer: coarse)').matches);
const worldState = createWorldRuntimeState(initialSeed, new World(initialSeed, renderSettings.renderDistance, foliageAlphaCoverage));
const constructionState = createConstructionState();
scene.add(worldState.world.group);
const { updateTerrainFog, onResize } = createViewportRuntime({ scene, camera, renderer, settings: renderSettings,
  earthWorld: () => !!worldState.world.earthTerrain });
updateTerrainFog();

const characterProfile = createCharacterProfile(worldState.seed);
const inventoryState = createInventoryState();
const { resources, mineralInventory, ingots, tools, torch, handledStones } = inventoryState;
const useAuthoredCharacter = createAuthoredCharacterLoader(toast);
const { actorState, vehicle, roverVisual, populationState, population } = (() => {
  const player = createPlayer(characterProfile.appearance);
  useAuthoredCharacter(player, characterProfile.appearance, true);
  const handTorch = createHandTorch();
  attachHandTorch(player, handTorch.group);
  player.position.set(0, worldState.world.heightAt(0, 0), 5);
  scene.add(player);

  const npc = createCharacter(taruAppearance(characterProfile.npcAppearanceSeed), { highBun: true });
  useAuthoredCharacter(npc, taruAppearance(characterProfile.npcAppearanceSeed), false, true);
  npc.position.set(-4, worldState.world.heightAt(-4, 2), 2);
  scene.add(npc);
  const populationState = createPopulationState();
  const population = populationState.population;

  const vehicle = createVehicle();
  vehicle.position.set(8, worldState.world.heightAt(8, 4), 4);
  scene.add(vehicle);
  const roverVisual = getRoverVisual(vehicle);
  if (!roverVisual) throw new Error('Rover visual controller is unavailable');
  return { actorState: createActorState(player, npc, handTorch, vehicle), vehicle, roverVisual, populationState, population };
})();
const runtimeFrame = new PlanetaryRuntimeFrame(actorState.player.position);

const survivalState = createSurvivalState();
const { needs, rest, diving: divingState } = survivalState;
const gameSession = createGameSessionState();
const { workerSurface, placeWorkerOnSurface } = createWorkerSurface({
  get world() { return worldState.world; },
  structures: constructionState.structures,
});
const workerDamage = createWorkerDamage({ structures: constructionState.structures, refreshConstruction, toast, saveGame });
const constructionRenderer = new ConstructionRenderer();
scene.add(constructionRenderer.group);
const residenceMarkers = new ResidentialMarkers();
scene.add(residenceMarkers.group);
const constructionStages = new ConstructionStages();
scene.add(constructionStages.group);
const powerLines = new THREE.Group();
scene.add(powerLines);
const enemies: THREE.Group[] = [];
const {
  refreshStoneHandling, updateHeldStoneVisual, refreshDroppedStoneModels,
  pickUpStone, swapStoneHand, transferHeldStone, dropHeldStone, updatePhysicalStones,
  stoneHandlingSnapshot, detachHeldStone, clearDroppedStoneModels,
} = createPhysicalStoneRuntime({
  scene,
  get world() { return worldState.world; },
  get player() { return actorState.player; },
  structures: constructionState.structures,
  handledStones,
  resources,
  tools,
  torch,
  get onboarding() { return gameSession.onboarding; },
  get selectedWeapon() { return combat.selectedWeapon; },
  get gameStarted() { return gameSession.gameStarted; },
  get driving() { return vehicleMotion.driving; },
  get buildMode() { return constructionInput.buildMode; },
  get climbing() { return Boolean(playerMotion.climbing) || Boolean(horseRiding.animal); },
  get toolMode() { return constructionInput.toolMode; },
  get stones() { return combat.stones; },
  set stones(value) { combat.stones = value; },
  gameplayBlocked,
  newPieceId,
  packCanCollect,
  updateResources,
  updateObjective,
  saveGame,
  toast,
});
const { enemyProjectiles, spawnEnemyProjectile, updateEnemyProjectiles, clearEnemyProjectiles } = createEnemyProjectiles({
  scene,
  runtimeFrame,
  get world() { return worldState.world; },
  get serviceStation() { return worldState.serviceStation; },
  structures: constructionState.structures,
  buildingRecords: constructionState.buildingRecords,
  effects,
  updateRuntimeFrame,
  playerDetectionPoint,
  damagePlayer,
});
const wildlifeSession = createWildlifeSession({
  scene,
  world: () => worldState.world,
  animals: () => worldState.wildlife,
  collision: () => wildlifeCollision,
  toProjected: position => runtimeFrame.renderToProjected(position),
  renderOrigin: () => renderOrigin,
  player: () => actorState.player.position,
  seed: () => worldState.seed,
  save: () => { void saveGame(false); },
  reportCollisionUnavailable,
});
const corpseBudget = createCorpseBudget();
const creatureViewPosition = new THREE.Vector3();
function creatureArtView(point: { x: number; y: number; z: number }) {
  creatureViewPosition.set(point.x, point.y, point.z);
  return { distance: worldDistance(creatureViewPosition, runtimeFrame.renderToProjected(camera.position)),
    quality: renderSettings.graphicsQuality };
}
function updateAlienArtView(model: THREE.Group) {
  if (!model.visible || !model.userData.authoredAlien) return;
  const view = creatureArtView(model.position);
  updateAuthoredAlienLOD(model, view.distance, view.quality);
}
const { animalModels, resetWildlife, updateAnimalModels } = createWildlifePresentation({
  scene,
  corpseBudget,
  corpseContacts: origin => bodyWorldContact(origin, constructionState.structures, constructionState.buildingRecords,
    (x, z) => worldState.world.heightAt(x, z),
    corpseSiteClear,
    [
      { ...actorState.player.position, radius: 0.35, height: 1.8 },
      ...workerEntries().filter(entry => (entry.state.health ?? 100) > 0)
        .map(entry => ({ ...entry.actor.position, radius: 0.35, height: 1.8 })),
    ]),
  get world() { return worldState.world; },
  get playerGeographic() { return actorState.playerGeographic; },
  get wildlife() { return worldState.wildlife; },
  set wildlife(value) { worldState.wildlife = value; },
  get environment() { return wildlifeSession.environment; },
  homeSite: wildlifeSession.homeSite,
  artView: animal => creatureArtView({ x: animal.x, z: animal.z,
    y: animalModels.get(animal.id)?.position.y ?? animal.corpsePhysics?.y ?? worldState.world.heightAt(animal.x, animal.z) }),
  riding: () => horseRiding.animal ? { id: horseRiding.animal.id, rear: horseRiding.rear } : undefined,
});
const npcState: NpcState = { recruited: false, job: 'idle', carrying: null };
const combat = createCombatState();
const constructionInput = createConstructionInputState();
const roofState = createRoofState();
const requestRoofConfirmation = installRoofConfirm(() => {
  clearMovement();
  if (document.pointerLockElement) document.exitPointerLock();
});
const roofRuntime = createRoofRuntime({
  structures: constructionState.structures, resources, mineralInventory, pendingRoofs: roofState.pendingRoofs, constructionStages,
  get autoRoof() { return roofState.autoRoof; },
  get roofStyle() { return roofState.roofStyle; },
  get roofAxis() { return roofState.roofAxis; },
  newPieceId,
  propagateNearbyOwnership: (piece, indexed, inspectedFloors) => propagateNearbyOwnership(piece, indexed, inspectedFloors),
  refreshConstruction, updatePlacement, updateResources, requestConfirmation: requestRoofConfirmation, toast, saveGame,
});
const buildAim = new THREE.Vector2();
const buildTarget = new THREE.Vector3();
const placementRay = new THREE.Raycaster();
type RemovalTarget = RemovalTargetOf<BuildingRecord>;
const playerMotion = createPlayerMotionState();
const WATER_LEVEL = SEA_LEVEL;
const SURFACE_SWIM_Y = WATER_LEVEL - 0.18;
const animateCharacter = createCharacterAnimator({
  get player() { return actorState.player; },
  get selectedWeapon() { return combat.selectedWeapon; },
  get prone() { return playerMotion.prone; },
  get proneBlend() { return playerMotion.proneBlend; },
  get swimming() { return playerMotion.swimming; },
  get climbing() { return Boolean(playerMotion.climbing) || boatRuntime.mode === 'boarding' || Boolean(horseRiding.animal); },
  get carryingBody() { return bodyRuntime.carrying; },
  get animationActionTime() { return combat.animationActionTime; },
});
const { npcDeliveryAmount, deliveryStorageIndex, updateNpc } = createTaruRuntime({
  get navigationRevision() { return constructionLifecycle.revision; },
  get world() { return worldState.world; },
  get npc() { return actorState.npc; },
  npcState,
  get npcGeographic() { return actorState.npcGeographic; },
  set npcGeographic(value) { actorState.npcGeographic = value; },
  buildings: constructionState.buildings,
  buildingRecords: constructionState.buildingRecords,
  structures: constructionState.structures,
  get serviceStation() { return worldState.serviceStation; },
  enemies,
  runtimeFrame,
  get wildlifeCollision() { return wildlifeCollision; },
  reportCollisionUnavailable,
  worldDistance,
  updateResources,
  updateObjective,
  saveGame,
  animateCharacter,
});
const { meleeAttack, updateMelee, clearMelee } = createMeleeRuntime({
  get carryingBody() { return bodyRuntime.carrying; },
  scene,
  get player() { return actorState.player; },
  get playerGeographic() { return actorState.playerGeographic; },
  get world() { return worldState.world; },
  structures: constructionState.structures,
  buildingRecords: constructionState.buildingRecords,
  enemies,
  get wildlife() { return worldState.wildlife; },
  resources,
  effects,
  get gameStarted() { return gameSession.gameStarted; },
  get driving() { return vehicleMotion.driving; },
  get buildMode() { return constructionInput.buildMode; },
  get climbing() { return Boolean(playerMotion.climbing) || Boolean(horseRiding.animal); },
  get prone() { return playerMotion.prone; },
  get proneBlend() { return playerMotion.proneBlend; },
  get selectedWeapon() { return combat.selectedWeapon; },
  get attackCooldown() { return combat.attackCooldown; },
  set attackCooldown(value) { combat.attackCooldown = value; },
  get animationAction() { return combat.animationAction; },
  set animationAction(value) { combat.animationAction = value; },
  get animationActionTime() { return combat.animationActionTime; },
  set animationActionTime(value) { combat.animationActionTime = value; },
  gameplayBlocked,
  hostileWorkerInReach,
  workerEntries,
  worldDistance,
  hurtWorker,
  aimedStructure: aimedMeleeStructure,
  damageStructure: (piece, point) => {
    const result = demolitionRuntime.damagePiece(piece, 28);
    if (result.status === 'blocked') toast('Cannot verify structural support');
    else if (result.status === 'damaged' || result.status === 'destroyed') {
      effects.burst(point, 'damage');
      toast(result.status === 'destroyed' ? 'Structure destroyed' : `Structure damaged: ${result.damage}%`);
    }
  },
  aimedBuilding: aimedMeleeBuilding,
  damageBuilding: (model, point) => {
    const result = demolitionRuntime.damageBuilding(model, 28);
    if (result.status === 'blocked') toast(result.reason);
    else if (result.status === 'damaged' || result.status === 'destroyed') {
      effects.burst(point, 'damage');
      toast(result.status === 'destroyed' ? 'Building destroyed' : `Building damaged: ${result.damage}%`);
    }
  },
  updateResources,
  toast,
});
function aimedMeleeStructure() {
  const { position, rotation } = actorState.player;
  const origin = runtimeFrame.projectedToRender(position);
  origin.y += 1;
  const ray = new THREE.Raycaster(origin, new THREE.Vector3(Math.sin(rotation.y), 0, Math.cos(rotation.y)), 0, 2.2);
  const hit = constructionRenderer.raycast(ray)[0];
  if (!hit) return undefined;
  const ground = worldState.world.intersectTerrain(ray);
  if (ground && ground.distanceTo(origin) < hit.distance) return undefined;
  const point = runtimeFrame.renderToProjected(hit.point);
  if (rayIsObstructed(position.x, origin.y, position.z, point.x, point.y, point.z, [], constructionState.buildingRecords)) return undefined;
  return { piece: hit.piece, point };
}
function aimedMeleeBuilding() {
  const { position, rotation } = actorState.player;
  const origin = runtimeFrame.projectedToRender(position);
  const direction = new THREE.Vector3(Math.sin(rotation.y), 0, Math.cos(rotation.y));
  const near = constructionState.buildings.filter(model => model.visible && model.position.distanceToSquared(position) < 36);
  for (const height of [1, 0.28]) {
    const ray = new THREE.Raycaster(origin.clone().add(new THREE.Vector3(0, height, 0)), direction, 0, 2.2);
    const hit = ray.intersectObjects(near, true).find(candidate => visibleInScene(candidate.object));
    if (!hit || constructionRenderer.raycast(ray).some(piece => piece.distance < hit.distance)) continue;
    const ground = worldState.world.intersectTerrain(ray);
    if (ground && ground.distanceTo(ray.ray.origin) < hit.distance) continue;
    let node: THREE.Object3D | null = hit.object;
    while (node) {
      if (node instanceof THREE.Group && near.includes(node)) return { model: node, point: runtimeFrame.renderToProjected(hit.point) };
      node = node.parent;
    }
  }
  return undefined;
}
const { thrownStones, throwStone, updateThrownStones, clearThrownStones } = createPlayerStoneProjectiles({
  get carryingBody() { return bodyRuntime.carrying; },
  scene,
  get player() { return actorState.player; },
  get world() { return worldState.world; },
  runtimeFrame,
  structures: constructionState.structures,
  buildingRecords: constructionState.buildingRecords,
  enemies,
  effects,
  handledStones,
  get gameStarted() { return gameSession.gameStarted; },
  get driving() { return vehicleMotion.driving; },
  get buildMode() { return constructionInput.buildMode; },
  get climbing() { return Boolean(playerMotion.climbing) || Boolean(horseRiding.animal); },
  get prone() { return playerMotion.prone; },
  get proneBlend() { return playerMotion.proneBlend; },
  get stones() { return combat.stones; },
  set stones(value) { combat.stones = value; },
  get selectedWeapon() { return combat.selectedWeapon; },
  set selectedWeapon(value) { combat.selectedWeapon = value; },
  get attackCooldown() { return combat.attackCooldown; },
  set attackCooldown(value) { combat.attackCooldown = value; },
  get animationAction() { return combat.animationAction; },
  set animationAction(value) { combat.animationAction = value; },
  get animationActionTime() { return combat.animationActionTime; },
  set animationActionTime(value) { combat.animationActionTime = value; },
  get lastStoneImpact() { return combat.lastStoneImpact; },
  set lastStoneImpact(value) { combat.lastStoneImpact = value; },
  gameplayBlocked,
  updateRuntimeFrame,
  updateWeaponControl,
  workerEntries,
  hurtWorker,
  toast,
});
const buildPlacement = createBuildPlacement({
  constructionInput, buildAim, buildTarget, structures: constructionState.structures, roads: constructionState.roads, buildingRecords: constructionState.buildingRecords, vehicle, resources, ingots,
  parkedRovers: () => roverFleet.nearby(),
  get constructionRevision() { return constructionLifecycle.revision; },
  get world() { return worldState.world; },
  get player() { return actorState.player; },
  get npc() { return actorState.npc; },
  stationDistance, workerEntries,
});
const buildPreview = createBuildPreview({
  scene, input: constructionInput, buildTarget, structures: constructionState.structures, handledStones,
  get player() { return actorState.player; },
  get world() { return worldState.world; },
  gameplayBlocked, createBuilding, updateBuildTarget, selectedPiece, placementIssue, pointerOverHud, terrainPoint, toast,
});
const roadModels = new Map<string, THREE.Group>();
const paintRuntime = createPaintRuntime({
  input: constructionInput, surfacePaint: constructionState.surfacePaint, paintHistory: constructionState.paintHistory, buildingRecords: constructionState.buildingRecords,
  getStatusElement: () => document.querySelector('#paintStatus')!,
  paintBuilding, refreshConstruction, toast, saveGame,
});
const pointerInput = createPointerInputState();

const constructionLifecycle = createConstructionLifecycle({
  invalidateCollision: () => { collisionCache.dirty = true; },
  constructionStages, constructionRenderer, structures: constructionState.structures, surfacePaint: constructionState.surfacePaint, roadModels,
  refreshDroppedStoneModels, workerEntries, placeWorkerOnSurface, refreshResidenceMarkers,
});
function refreshConstruction() { constructionLifecycle.refreshConstruction(); }
function syncConstructionStages(dt = 0) { constructionLifecycle.syncConstructionStages(dt); }
const atlasState: AtlasState = {
  explored: [],
  markers: [],
  zoom: 1,
  centerLatitude: 0,
  centerLongitude: 0,
  level: 'world',
};
const vehicleMotion = createVehicleMotionState();
function hostileBody(enemy: THREE.Group) {
  const { radius, height } = enemyBodySize(enemy.userData.enemyKind, enemy.userData.alienVariant);
  return { position: enemy.position, radius, height };
}
function nightWandererBodies() {
  return nightWanderers.update(0).filter(pose => wandererView.isLoaded(pose.state.kind))
    .flatMap(pose => pose.feet.filter(foot => foot.planted).map(foot => ({
      id: `${pose.state.id}:${foot.name}`,
      pose: { position: { x: foot.x, z: foot.z }, bottomY: foot.y },
      radius: WANDERER_SPEC[pose.state.kind].footRadius, height: 8,
    })));
}
const collisionCache = createCollisionCache({
  structures: constructionState.structures, buildings: constructionState.buildingRecords, world: () => worldState.world,
  now: () => performance.now(), warn: message => console.warn(message), toast,
});
const wildlifeCollision = createWildlifeCollision({
  animals: () => worldState.wildlife,
  actors: () => [
    { id: 'worker:taru', pose: { position: actorState.npc.position, bottomY: actorState.npc.position.y }, radius: 0.35, height: 1.8 },
    ...workerEntries().filter(({ state }) => (state.health ?? 100) > 0).map(({ state, actor }) => ({
      id: `worker:${state.id}`, pose: { position: actor.position, bottomY: actor.position.y }, radius: 0.35, height: 1.8,
    })),
    ...enemies.filter(enemy => (enemy.userData.health as number) > 0).map(enemy => ({
      id: `enemy:${enemy.id}`, pose: { position: enemy.position, bottomY: enemy.position.y },
      ...hostileBody(enemy),
    })),
    ...nightWandererBodies(),
  ],
  player: () => ({
    body: { id: 'player', pose: { position: { x: actorState.player.position.x, z: actorState.player.position.z, geographic: actorState.playerGeographic },
      bottomY: actorState.player.position.y }, radius: 0.35, height: 1.8 },
    driving: vehicleMotion.driving || Boolean(horseRiding.animal),
  }),
  rover: () => null,
  groundY: (_animal, point) => worldState.world.heightAt(point.x, point.z),
  flightHeight: id => animalModels.get(id)?.userData.flightHeight ?? 0,
  obstacles: query => collisionCache.obstacles(query),
});

function reportCollisionUnavailable(reason: string) {
  collisionCache.reportUnavailable(reason);
}

const gameplayBlocker = createGameplayBlocker({
  session: gameSession,
  get residenceSaveBarrier() { return gameSession.residenceSaveBarrier; },
  queryPanel: selector => document.querySelector(selector),
});

const keys = new Set<string>();
// Climb input must be released before it can become ordinary, camera-relative walking.
const ladderHeldKeys = new Set<string>();
const move = new THREE.Vector2();
const cameraInput = createCameraInputState(canvas);
const { startJump: startGroundJump, commitGroundJump, setJumpLabel: setGroundJumpLabel, advanceLadder, proneSurface, enterProne } = createTraversal({
  get player() { return actorState.player; },
  get npc() { return actorState.npc; },
  get world() { return worldState.world; },
  structures: constructionState.structures, buildingRecords: constructionState.buildingRecords, handledStones, torch, divingState, previousInput: cameraInput.previousInput, keys, ladderHeldKeys,
  get serviceStation() { return worldState.serviceStation; },
  get gameStarted() { return gameSession.gameStarted; },
  get driving() { return vehicleMotion.driving; },
  get swimming() { return playerMotion.swimming; },
  get buildMode() { return constructionInput.buildMode; },
  get toolMode() { return constructionInput.toolMode; },
  get climbing() { return playerMotion.climbing; },
  set climbing(value) { playerMotion.climbing = value; },
  get grounded() { return playerMotion.grounded; },
  set grounded(value) { playerMotion.grounded = value; },
  get prone() { return playerMotion.prone; },
  set prone(value) { playerMotion.prone = value; },
  get pronePending() { return playerMotion.pronePending; },
  set pronePending(value) { playerMotion.pronePending = value; },
  get proneSlope() { return playerMotion.proneSlope; },
  set proneSlope(value) { playerMotion.proneSlope = value; },
  get pendingGroundJump() { return playerMotion.pendingGroundJump; },
  set pendingGroundJump(value) { playerMotion.pendingGroundJump = value; },
  get lastJumpPress() { return playerMotion.lastJumpPress; },
  set lastJumpPress(value) { playerMotion.lastJumpPress = value; },
  get surfacing() { return playerMotion.surfacing; },
  set surfacing(value) { playerMotion.surfacing = value; },
  get diveStartTime() { return playerMotion.diveStartTime; },
  set diveStartTime(value) { playerMotion.diveStartTime = value; },
  get playerVerticalVelocity() { return playerMotion.playerVerticalVelocity; },
  set playerVerticalVelocity(value) { playerMotion.playerVerticalVelocity = value; },
  get playerGeographic() { return actorState.playerGeographic; },
  set playerGeographic(value) { actorState.playerGeographic = value; },
  get animationAction() { return combat.animationAction; },
  set animationAction(value) { combat.animationAction = value; },
  get animationActionTime() { return combat.animationActionTime; },
  set animationActionTime(value) { combat.animationActionTime = value; },
  workerEntries, gameplayBlocked, setToolHub, clearMovement, toast, saveGame,
});
const renderOrigin = runtimeFrame.renderOrigin;
const firePresentation = createFirePresentation({
  buildings: constructionState.buildings, buildingRecords: constructionState.buildingRecords, postLights, fireSparks, torch, renderOrigin,
  structures: constructionState.structures, structureFlames, brushFlames: () => brushFire.flames(),
  get player() { return actorState.player; },
  get handTorch() { return actorState.handTorch; },
  get driving() { return vehicleMotion.driving; },
  get renderDistance() { return renderSettings.renderDistance; },
});
const structureFire = createStructureFire({
  structures: constructionState.structures, buildings: constructionState.buildingRecords,
  playerPosition: () => actorState.player.position,
  heightAt: (x, z) => worldState.world.heightAt(x, z),
  damage: (piece, force) => demolitionRuntime.damagePiece(piece, force),
  unableToBurn: () => { toast('Fire stopped: structural support could not be verified'); void saveGame(false); },
});
const brushFire = createBrushFire({
  structures: constructionState.structures, buildings: constructionState.buildingRecords,
  playerPosition: () => actorState.player.position,
  heightAt: (x, z) => worldState.world.heightAt(x, z),
  findFuel: (point, ignored, range, kind) => worldState.world.findFlammableVegetation(point, ignored, range, kind),
  loadedBrush: id => worldState.world.loadedVegetationFirePoint(id),
  depleted: id => worldState.world.vegetationFireUnavailable(id),
  consume: id => { worldState.world.burnVegetation(id); },
  save: () => { void saveGame(false); },
});
const buildingUtilities = createBuildingUtilities({
  buildings: constructionState.buildings, buildingRecords: constructionState.buildingRecords, ingots, updateResources, updateObjective, toast, saveGame,
});
const cameraGlobalPosition = new THREE.Vector3();
const characterPanel = installCharacterPanel({
  get appearance() { return characterProfile.appearance; },
  set appearance(value) { characterProfile.appearance = value; },
  get outfit() { return characterProfile.outfit; },
  set outfit(value) { characterProfile.outfit = value; },
});

addEventListener('resize', onResize);
onResize();

const keyboardInput = createKeyboardInput({
  controlsGuide, canvas, keys, ladderHeldKeys,
  get gameStarted() { return gameSession.gameStarted; },
  get driving() { return vehicleMotion.driving; },
  get buildMode() { return constructionInput.buildMode; },
  get buildKind() { return constructionInput.buildKind; },
  get toolMode() { return constructionInput.toolMode; },
  get lastPointerUnlock() { return cameraInput.lastPointerUnlock; },
  gameplayBlocked, togglePause, closeAtlas, setToolHub, cancelBuild,
  closeSmelter: () => smelterPanel.close(),
  closeStorage, closeStation: () => stationPanel.close(),
  exitToolModes, selectWeapon, toggleBuild, interact, placeBuilding,
  gather: () => { if (!horseRiding.calm() && !horseRiding.feedOwned() && !boatRuntime.mode) gather(); },
  rotateBuild, changeFloor, showMap, startJump, throwStone,
  pickUpStone, swapStoneHand, transferHeldStone, dropHeldStone,
});
addEventListener('keydown', keyboardInput.keydown);
addEventListener('keyup', keyboardInput.keyup);

const { manualCamera, releasePointerLock, requestMouseLook, updateCameraHint } = installMouseLook({
  canvas, previousInput: cameraInput.previousInput, playerMotion,
  get gameStarted() { return gameSession.gameStarted; },
  get buildMode() { return constructionInput.buildMode; },
  get toolMode() { return constructionInput.toolMode; },
  get legacyCamera() { return cameraInput.legacyCamera; },
  get mouseSensitivity() { return cameraInput.mouseSensitivity; },
  get invertMouse() { return cameraInput.invertMouse; },
  get gatherHint() { return gameSession.interactionHint.text; },
  get pointerLockUnavailable() { return cameraInput.pointerLockUnavailable; },
  set pointerLockUnavailable(value) { cameraInput.pointerLockUnavailable = value; },
  get lastPointerUnlock() { return cameraInput.lastPointerUnlock; },
  set lastPointerUnlock(value) { cameraInput.lastPointerUnlock = value; },
  get manualCameraUntil() { return cameraInput.manualCameraUntil; },
  set manualCameraUntil(value) { cameraInput.manualCameraUntil = value; },
  get cameraAngle() { return cameraInput.cameraAngle; },
  set cameraAngle(value) { cameraInput.cameraAngle = value; },
  get cameraPitch() { return cameraInput.cameraPitch; },
  set cameraPitch(value) { cameraInput.cameraPitch = value; },
  gameplayBlocked, clearMovement, toast,
});
installCanvasInput<BuildingRecord>({
  canvas, gameSession, constructionInput, pointerInput, cameraInput, buildPreview, catalog,
  gameplayBlocked, pointerOverHud, beginRemovalPointer, moveRemovalPointer, endRemovalPointer,
  applyTerrainAtClient: (x, y) => applyTerrainAtClient(x, y),
  placeRoadAtClient: (x, y) => placeRoadAtClient(x, y),
  pickRemovalTarget: (x, y) => pickRemovalTarget(x, y),
  paintTarget, setRemovalTarget, releasePointerLock, requestMouseLook, manualCamera,
  aimBuilding, placeBuilding, cancelBuild,
});

const stickArea = document.querySelector<HTMLDivElement>('#joystick')!;
const stick = document.querySelector<HTMLDivElement>('#stick')!;
const joystick = installJoystick(stickArea, stick, move, gameplayBlocked);

const actionA = document.querySelector<HTMLButtonElement>('#actionA')!;
const actionB = document.querySelector<HTMLButtonElement>('#actionB')!;
const jumpButton = document.querySelector<HTMLButtonElement>('#jumpButton')!;
function startJump() {
  if (!gameSession.gameStarted || gameplayBlocked()) return;
  if (horseRiding.animal) { horseRiding.dismount(); return; }
  if (canInteractWithBoat() && !boatRuntime.mode && horseRiding.mount()) return;
  if (boatRuntime.mode) { boatRuntime.disembark(); return; }
  if (boatRuntime.hint() === 'Board boat' && canInteractWithBoat()) {
    interact();
    return;
  }
  startGroundJump();
}
function setJumpLabel(nearShoreBoat = false) {
  if (horseRiding.animal) {
    jumpButton.dataset.jumpState = 'horse';
    jumpButton.setAttribute('aria-label', 'Dismount horse');
    jumpButton.querySelector('span')!.textContent = 'Dismount';
    return;
  }
  if (!boatRuntime.mode && !nearShoreBoat) { setGroundJumpLabel(); return; }
  const label = nearShoreBoat ? 'Jump aboard' : boatRuntime.mode === 'deck' ? 'Jump overboard'
    : boatRuntime.mode === 'helm' ? 'Release helm first' : boatRuntime.mode === 'leaving' ? 'Leaving boat' : 'Boarding';
  if (jumpButton.dataset.jumpState === label) return;
  jumpButton.dataset.jumpState = label;
  jumpButton.setAttribute('aria-label', label);
  jumpButton.querySelector('span')!.textContent = label;
}
const suppressUiTouchClick = installUiTouchGuard({
  canvas, pointerInput, constructionInput, clearRemovalTarget: () => setRemovalTarget(null),
});
for (const selector of ['#hud', '#placementToolbar']) {
  document.querySelector(selector)!.addEventListener('click', event => {
    if (event instanceof MouseEvent && event.detail > 0 && event.target instanceof Element) event.target.closest('button')?.blur();
  });
}
const touchActions = createTouchActions({
  gameplayBlocked,
  driving: () => vehicleMotion.driving,
  suppressClick: suppressUiTouchClick,
});
touchActions.setupAction(actionA, () => {
  if (horseRiding.calm() || horseRiding.feedOwned()) return;
  if (boatRuntime.mode === 'deck') startJump();
  else if (!boatRuntime.mode) constructionInput.buildMode ? placeBuilding() : gather(false);
}, pressed => { vehicleMotion.accelerateTouch = pressed; }, () => vehicleMotion.driving || boatRuntime.mode === 'helm');
touchActions.setupAction(actionB, () => constructionInput.buildMode ? cancelBuild() : constructionInput.toolMode === 'remove' ? exitToolModes() : interact(), pressed => { vehicleMotion.brakeTouch = pressed; });
touchActions.setupAction(document.querySelector<HTMLButtonElement>('#jumpButton')!, startJump);
touchActions.setupAction(document.querySelector<HTMLButtonElement>('#weaponButton')!, useWeapon);
document.querySelectorAll<HTMLButtonElement>('button').forEach(button => {
  if (![actionA, actionB, document.querySelector('#jumpButton'), document.querySelector('#weaponButton')].includes(button)) {
    touchActions.enableMultiTouchClick(button);
  }
});
addEventListener('blur', () => { ladderHeldKeys.clear(); pointerInput.uiTouchPointers.clear(); clearMovement(); });
addEventListener('orientationchange', () => { ladderHeldKeys.clear(); pointerInput.uiTouchPointers.clear(); clearMovement(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { ladderHeldKeys.clear(); pointerInput.uiTouchPointers.clear(); clearMovement(); } });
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
  if (constructionInput.toolMode === 'remove') exitToolModes();
  else enterRemoveTool();
  setToolHub(false);
});
installRoofControls({
  input: constructionInput, buildPreview, buildAim, buildTarget, structures: constructionState.structures, mineralInventory,
  get autoRoof() { return roofState.autoRoof; },
  set autoRoof(value) { roofState.autoRoof = value; },
  get roofStyle() { return roofState.roofStyle; },
  set roofStyle(value) { roofState.roofStyle = value; },
  get roofAxis() { return roofState.roofAxis; },
  set roofAxis(value) { roofState.roofAxis = value; },
  gameplayBlocked, updateBuildTarget, updatePlacement, selectedPiece, reconcileRoofs,
  refreshConstruction, updateResources, toast, saveGame,
});
document.querySelector('#confirmBuild')!.addEventListener('click', placeBuilding);
document.querySelector('#cancelBuild')!.addEventListener('click', cancelBuild);
document.querySelector('#changeBuild')!.addEventListener('click', showBuildCatalog);
installPauseSettings({
  cameraSettings: cameraInput.cameraSettings, sky, shadowMap: renderer.shadowMap, sun, moon,
  get world() { return worldState.world; },
  get mouseSensitivity() { return cameraInput.mouseSensitivity; },
  set mouseSensitivity(value) { cameraInput.mouseSensitivity = value; },
  get invertMouse() { return cameraInput.invertMouse; },
  set invertMouse(value) { cameraInput.invertMouse = value; },
  get legacyCamera() { return cameraInput.legacyCamera; },
  set legacyCamera(value) { cameraInput.legacyCamera = value; },
  get gameSpeed() { return gameSession.gameSpeed; },
  set gameSpeed(value) { gameSession.gameSpeed = value; },
  get renderDistance() { return renderSettings.renderDistance; },
  set renderDistance(value) { renderSettings.renderDistance = value; },
  get fogStart() { return renderSettings.fogStart; },
  set fogStart(value) { renderSettings.fogStart = value; },
  get fogEnd() { return renderSettings.fogEnd; },
  set fogEnd(value) { renderSettings.fogEnd = value; },
  get graphicsQuality() { return renderSettings.graphicsQuality; },
  set graphicsQuality(value) { renderSettings.graphicsQuality = value; },
  releasePointerLock, updateCameraHint, updateTerrainFog, onResize, toast,
});

characterPanel.installOutfitButtons();

installMainMenu({
  get seed() { return worldState.seed; }, set seed(value) { worldState.seed = value; },
  get characterName() { return characterProfile.characterName; }, set characterName(value) { characterProfile.characterName = value; },
  get npcAppearanceSeed() { return characterProfile.npcAppearanceSeed; }, set npcAppearanceSeed(value) { characterProfile.npcAppearanceSeed = value; },
  get onboarding() { return gameSession.onboarding; }, set onboarding(value) { gameSession.onboarding = value; },
  get seededFounders() { return populationState.seededFounders; }, set seededFounders(value) { populationState.seededFounders = value; },
  safeSpawn, clearDiveRecovery, enterImmersiveMode, resetWorld, initializeServiceStation,
  initializeAutonomousNpc: () => initializeAutonomousNpc(),
  initializeSecondSurvivor: () => initializeSecondSurvivor(),
  initializeAdditionalWorkers: () => initializeAdditionalWorkers(),
  rebaseWorld, startGame, loadGame, toast,
}, classicFixture);
document.querySelector('#pauseButton')!.addEventListener('click', togglePause);
document.querySelector('#closePause')!.addEventListener('click', togglePause);
document.querySelector('#resumeGame')!.addEventListener('click', togglePause);
document.querySelector('#saveGame')!.addEventListener('click', () => saveGame(true));
document.querySelector('#skipIntroduction')!.addEventListener('click', async () => {
  gameSession.onboarding.mode = 'free';
  updateObjective();
  if (await saveGame(false)) toast('Introduction skipped');
});
document.querySelector('#restartIntroduction')!.addEventListener('click', async () => {
  gameSession.onboarding = { mode: 'guide', gathered: false, openedPack: false };
  updateObjective();
  if (await saveGame(false)) toast('Introduction restarted');
});
document.querySelector('#returnMenu')!.addEventListener('click', () => location.reload());
document.querySelector('#closeBuild')!.addEventListener('click', cancelBuild);
installPackVisibility({
  session: gameSession,
  vehicleMotion: { get driving() { return vehicleMotion.driving || Boolean(horseRiding.animal); } },
  constructionInput, playerMotion,
  get onboarding() { return gameSession.onboarding; },
  closeResourceDetails, releasePointerLock, setToolHub,
  refreshEquipmentPanel: () => { refreshEquipmentPanel(); refreshBucketPanel(); },
  updateObjective, saveGame, clearMovement,
});
document.querySelector('#terrainTool')!.addEventListener('click', enterTerrainTool);
document.querySelector('#paintTool')!.addEventListener('click', enterPaintTool);
document.querySelector('#terrainExit')!.addEventListener('click', exitToolModes);
document.querySelector('#roadExit')!.addEventListener('click', exitToolModes);
document.querySelector('#paintExit')!.addEventListener('click', exitToolModes);
function setToolHub(open: boolean) {
  toolHubController.setToolHub(open);
}
toolHubController.installToggleListeners();
document.querySelector('#residenceButton')!.addEventListener('click', openResidencePanel);
function equipWeapon(weapon: SelectedWeapon): boolean {
  return toolHubController.equipWeapon(weapon);
}
function selectWeapon(weapon: SelectedWeapon) {
  toolHubController.selectWeapon(weapon);
}
toolHubController.installSelectionListeners();
document.querySelector('#resourceToggle')!.addEventListener('click', event => {
  const toggle = event.currentTarget as HTMLButtonElement;
  const expanded = toggle.getAttribute('aria-expanded') !== 'true';
  document.querySelector('#resources')!.classList.toggle('expanded', expanded);
  toggle.setAttribute('aria-expanded', String(expanded));
});
installTerrainToolbar(constructionInput, () => undoTerrain());
installRoadToolbar(constructionInput);
installPaintToolbar({
  input: constructionInput, updatePaintSelection, setPaintPalette, undoPaint: () => paintRuntime.undoPaint(),
});
const { refresh: refreshEquipmentPanel } = installPackEquipment({
  resources,
  minerals: mineralInventory,
  tools,
  torch,
  handledStones,
  get backpackEquipped() { return inventoryState.backpackEquipped; },
  set backpackEquipped(value) { inventoryState.backpackEquipped = value; },
  currentPack,
  packTotal,
  setBackpackVisible: equipped => setAuthoredBackpackVisible(actorState.player, equipped),
  equipWeapon,
  updateResources,
  toast,
  save: () => { void saveGame(false); },
});
const refreshPackInventory = createPackInventoryRefresh({
  resources,
  minerals: mineralInventory,
  ingots,
  tools,
  get stones() { return combat.stones; },
  get ironPickaxe() { return inventoryState.ironPickaxe; },
  get backpackEquipped() { return inventoryState.backpackEquipped; },
  get health() { return combat.health; },
  get carryingStationPart() { return worldState.serviceStation?.part === 'carried'; },
  packTotal,
});
const smelterPanel = installSmelterPanel<BuildingRecord>({
  minerals: mineralInventory,
  ingots,
  resources,
  tools,
  ironPickaxe: () => inventoryState.ironPickaxe,
  setIronPickaxe: () => { inventoryState.ironPickaxe = true; },
  updateResources,
  toast,
  save: () => { void saveGame(false); },
});
const { refresh: refreshNpcPanel } = installTaruPanel({
  npcState,
  get serviceStation() { return worldState.serviceStation; },
  npcDeliveryAmount,
  deliveryStorageIndex,
  updateObjective,
  saveGame,
  toast,
});
const communityRuntime = createCommunityRuntime({
  structures: () => constructionState.structures,
  people: () => [...workerEntries().map(entry => entry.state), { id: 'taru', trust: npcState.trust }],
  player: () => actorState.player.position,
  day: () => gameSession.day,
  save: () => { void saveGame(false); },
  toast,
});
const { refresh: refreshAinoPanel } = installWorkerPanel({
  selectedWorkerEntry,
  resources,
  packCanCollect,
  canFollow: id => communityRuntime.canFollow(id),
  carryBody: id => bodyRuntime.carryWorker(id),
  transferSupply: (id, material) => npcHomeSession.transferSupply(id, material),
  updateResources,
  saveGame,
  toast,
});

function workerEntries(): Array<{ actor: THREE.Group; state: WorkerState; runtime: WorkerRuntime }> {
  return population;
}

function selectedWorkerEntry() {
  return workerEntries().find(entry => entry.state.id === populationState.selectedWorker);
}

const {
  initializeAutonomousNpc, initializeSecondSurvivor, initializeAdditionalWorkers,
  spawnPendingAdditionalWorkers, updateWorkerReplacements, installAdditionalWorker,
} = createPopulationRuntime({
  scene,
  get world() { return worldState.world; },
  get player() { return actorState.player; },
  get playerGeographic() { return actorState.playerGeographic; },
  get npc() { return actorState.npc; },
  vehicle,
  get seed() { return worldState.seed; },
  structures: constructionState.structures,
  buildingRecords: constructionState.buildingRecords,
  get wildlife() { return worldState.wildlife; },
  enemies,
  state: populationState,
  workerEntries,
  stationDistance,
  useAuthoredCharacter,
  placeWorkerOnSurface,
  saveGame,
  toast,
});

const { currentResidenceIndex, currentResidence, propagateNearbyOwnership } = createResidenceRuntime({
  structures: constructionState.structures,
  get revision() { return constructionLifecycle.revision; },
  get playerPosition() { return actorState.player.position; },
});

const shelterGuests = createGuestSession({
  structures: constructionState.structures,
  get revision() { return constructionLifecycle.revision; },
  enemies,
  get wildlife() { return worldState.wildlife; },
  collision: wildlifeCollision,
  workers: workerEntries,
  surface: workerSurface,
  save: () => { void saveGame(false); },
  toast,
  reportCollisionUnavailable,
});
const npcHomeSession = createNpcHomeSession({
  world: () => worldState.world, structures: () => constructionState.structures,
  buildingRecords: () => constructionState.buildingRecords, roads: () => constructionState.roads,
  workers: () => workerEntries().map(entry => entry.state),
  actors: () => [
    { id: 'worker:taru', position: actorState.npc.position, radius: 0.35, height: 1.8 },
    ...workerEntries().map(({ actor, state }) => ({ id: `worker:${state.id}`, workerId: state.id,
      position: actor.position, radius: 0.35, height: 1.8, health: state.health })),
    ...enemies.filter(enemy => !enemy.userData.dead).map(enemy =>
      ({ id: `enemy:${enemy.uuid}`, ...hostileBody(enemy), health: Number(enemy.userData.health ?? 100) })),
  ],
  player: () => ({ id: 'player', position: actorState.player.position, radius: 0.35, height: 1.8, health: combat.health }),
  vehicle: () => ({ position: vehicle.position, radius: 2, height: 1.6 }),
  station: () => worldState.serviceStation,
  animals: () => worldState.wildlife, collision: () => wildlifeCollision,
  constructionRevision: () => constructionLifecycle.revision,
  playerStock: () => ({ resources, ingots, tools }),
  refreshConstruction, refreshInventory: updateResources, saveGame,
  canSettle: (id, point) => communityRuntime.canSettle(id, point),
  invitationTarget: id => shelterGuests.destinationFor(id) ?? null,
  safeShelterTarget: id => shelterGuests.safeDestinationFor(id) ?? null,
});
const worldLife = createWorldLife({
  seed: () => worldState.seed, day: () => gameSession.day, player: () => actorState.player.position,
  animals: () => worldState.wildlife, heightAt: (x, z) => worldState.world.heightAt(x, z),
  habitatAt: (x, z) => worldState.world.earthTerrain ? worldState.world.biomeAt(x, z) : biomeAt(x, z, worldState.seed),
  get siteTerrainClear() {
    if (!worldState.world.earthTerrain) return undefined;
    return (site: SettlementSite) => {
      const result = worldState.world.collisionObstacles({ from: site, to: site, radius: 3, limit: 64 });
      return result.complete && result.obstacles.length === 0;
    };
  },
  canOccupy(animal) {
    const body = wildlifeCollision.animalBody(animal);
    return wildlifeCollision.moveBody({ body, to: body.pose, dt: 1 / 30 }).status === 'clear';
  },
  siteClear: (site, worker) => !npcHomeSiteProblem(site, worker, {
    structures: constructionState.structures, workers: () => workerEntries().map(e => e.state),
    heightAt: (x, z) => worldState.world.heightAt(x, z), siteClear: npcHomeSession.siteClear,
  }),
  install(worker, pieces) {
    if (workerEntries().some(e => e.state.id === worker.id)) return false;
    if (workerEntries().length + populationState.pendingAdditionalWorkers.length >= 72
      || constructionState.structures.length + pieces.length > 10000) return false;
    constructionState.structures.push(...pieces);
    installAdditionalWorker(worker);
    refreshConstruction();
    return true;
  },
  changed: () => { void saveGame(false); },
  full: () => toast('World-life discovery limit reached. Existing encounters are preserved.'),
});
const { ownerName: residenceOwnerName, open: openResidence } = installResidencePanel({
  guestStaysEnabled: true,
  canSettle: (id, point) => communityRuntime.canSettle(id, point),
  structures: constructionState.structures,
  get player() { return actorState.player; },
  get npc() { return actorState.npc; },
  npcState,
  get characterName() { return characterProfile.characterName; },
  get saveBarrier() { return gameSession.residenceSaveBarrier; },
  set saveBarrier(value) { gameSession.residenceSaveBarrier = value; },
  workerEntries,
  currentResidence,
  currentResidenceIndex,
  canOpen: () => gameSession.gameStarted && !gameplayBlocked() && !vehicleMotion.driving && !constructionInput.buildMode && !playerMotion.climbing && constructionInput.toolMode === 'normal',
  isProne: () => playerMotion.prone || playerMotion.proneBlend >= 0.05,
  closeToolHub: () => setToolHub(false),
  releasePointerLock,
  clearMovement,
  refreshMarkers: refreshResidenceMarkers,
  saveGame,
  toast,
});

function openResidencePanel() {
  openResidence();
}

const residenceMarkerRuntime = createResidenceMarkerRuntime({
  structures: constructionState.structures, markers: residenceMarkers,
  get playerPosition() { return actorState.player.position; },
  currentResidenceIndex, ownerName: residenceOwnerName, toast,
});
function refreshResidenceMarkers() { residenceMarkerRuntime.refresh(); }

function nearestWorker() {
  return workerEntries().filter(({ state }) => (state.health ?? 100) > 0)
    .map(entry => ({ entry, distance: worldDistance(entry.actor.position, actorState.player.position) }))
    .filter(candidate => candidate.distance < 3)
    .sort((a, b) => a.distance - b.distance)[0]?.entry;
}

const showCatalogPath = installBuildCatalog({ selectBuild, cancelBuild, enterRoadTool });

const resetWorldRuntime = createWorldReset({
  scene, renderSettings, foliageAlphaCoverage, characterProfile, populationState, inventoryState, survivalState,
  playerMotion, cameraInput, vehicleMotion, combat, pointerInput, gameSession, npcState, atlasState, roofState,
  buildings: constructionState.buildings, buildingRecords: constructionState.buildingRecords, structures: constructionState.structures, roads: constructionState.roads, surfacePaint: constructionState.surfacePaint, paintHistory: constructionState.paintHistory, enemies, effects, footprints,
  constructionStages, vehicle,
  get seed() { return worldState.seed; },
  get world() { return worldState.world; }, set world(value) { worldState.world = value; },
  get player() { return actorState.player; }, set player(value) { actorState.player = value; },
  get npc() { return actorState.npc; }, set npc(value) { actorState.npc = value; },
  get handTorch() { return actorState.handTorch; }, set handTorch(value) { actorState.handTorch = value; },
  get playerGeographic() { return actorState.playerGeographic; }, set playerGeographic(value) { actorState.playerGeographic = value; },
  get vehicleGeographic() { return actorState.vehicleGeographic; }, set vehicleGeographic(value) { actorState.vehicleGeographic = value; },
  get npcGeographic() { return actorState.npcGeographic; }, set npcGeographic(value) { actorState.npcGeographic = value; },
  get structureCollisionDirty() { return collisionCache.dirty; }, set structureCollisionDirty(value) { collisionCache.dirty = value; },
  get cameraReady() { return cameraInput.cameraReady; }, set cameraReady(value) { cameraInput.cameraReady = value; },
  createWorld: (worldSeed, distance, coverage, highlands, earth) => new World(worldSeed, distance, coverage, highlands, earth),
  useAuthoredCharacter, exitToolModes, detachHeldStone,
  resetFirePresentation: () => { firePresentation.reset(); structureFire.reset(); brushFire.reset(); }, resetBuildingUtilities: () => buildingUtilities.reset(),
  refreshRoads: () => refreshRoads(), refreshConstruction, syncRoofControls: () => syncRoofControls(roofState),
  updatePowerLines, clearEnemyProjectiles, clearThrownStones, clearMelee,
  resetRest: () => survivalRuntime.resetRest(), resetStation: () => stationRuntime.reset(),
  closeStation: () => stationPanel.close(), clearSmelter: () => smelterPanel.clear(), closeStorage,
  closeSmelter: () => smelterPanel.close(), clearDroppedStoneModels, resetWildlife,
  resetAir: () => survivalRuntime.resetAir(), setJumpLabel, updateRoverVisual,
  resetDrivingHud: () => {
    document.querySelector('#hud')!.classList.remove('driving');
    document.querySelector('#vehicleIndicator')!.classList.add('hidden');
  },
  updateResources, updateObjective,
});
function resetWorld(highlands?: boolean, earth?: EarthTerrain) {
  horseRiding.reset();
  boatRuntime.reset();
  roverFleet.reset();
  bodyRuntime.reset();
  nightWanderers.reset();
  wandererView.update([]);
  communityRuntime.reset(); shelterGuests.reset(); wildlifeSession.reset(); npcHomeSession.reset(); resetWorldRuntime(highlands, earth);
  updateTerrainFog();
  worldLife.restore();
}

const stationRuntime = createStationRuntime({
  scene,
  get world() { return worldState.world; },
  get seed() { return worldState.seed; },
  get renderDistance() { return renderSettings.renderDistance; },
  get player() { return actorState.player; },
  get npc() { return actorState.npc; },
  vehicle, buildingRecords: constructionState.buildingRecords, structures: constructionState.structures, roads: constructionState.roads, cameraGlobalPosition,
  get serviceStation() { return worldState.serviceStation; },
  set serviceStation(value) { worldState.serviceStation = value; },
  toast,
});

function initializeServiceStation(saved?: ServiceStation) { stationRuntime.initializeServiceStation(saved); }
function projectServiceStation() { stationRuntime.projectServiceStation(); }
function stationDistance(position: { x: number; z: number }) { return stationRuntime.stationDistance(position); }
function corpseSiteClear(x: number, y: number, z: number, radius: number) {
  const point = { x, z }, station = worldState.serviceStation;
  if (station) {
    const center = nearestPlanetPosition(station.x, station.z, x, z);
    if (serviceStationWall(x, z, center, radius)) {
      const base = worldState.world.heightAt(center.x, center.z);
      if (y + radius > base && y - radius < base + 2.6) return false;
    }
  }
  const result = worldState.world.collisionObstacles({ from: point, to: point, radius, limit: 64 });
  if (!result.complete) { reportCollisionUnavailable(result.reason); return false; }
  return result.obstacles.every(obstacle => y + radius <= obstacle.bottomY || y - radius >= obstacle.topY);
}

const followCamera = createFollowCamera({
  camera, cameraGlobalPosition, cameraSettings: cameraInput.cameraSettings, runtimeFrame,
  shelter: constructionRenderer.shelter,
  get world() { return worldState.world; },
  get player() { return actorState.player; },
  vehicle, buildings: constructionState.buildings,
  get driving() { return vehicleMotion.driving; },
  get swimming() { return playerMotion.swimming; },
  get prone() { return playerMotion.prone; },
  divingState,
  get cameraAngle() { return cameraInput.cameraAngle; },
  get cameraPitch() { return cameraInput.cameraPitch; },
  get cameraReady() { return cameraInput.cameraReady; },
  set cameraReady(value) { cameraInput.cameraReady = value; },
  waterLevel: WATER_LEVEL,
});

const sessionControls = createSessionControls({
  session: gameSession, characterPanel, followCamera, smelterPanel,
  get stationPanel() { return stationPanel; },
  get characterName() { return characterProfile.characterName; },
  get autonomousNpcState() { return populationState.autonomousNpcState; },
  get secondSurvivorState() { return populationState.secondSurvivorState; },
  get serviceStation() { return worldState.serviceStation; },
  get onboarding() { return gameSession.onboarding; },
  workerEntries, saveGame, setToolHub, releasePointerLock, clearMovement, updateCameraHint, toast,
});
function startGame() { sessionControls.startGame(); }
function togglePause() { sessionControls.togglePause(); }

const clearMovementInput = createClearMovement({
  playerMotion, keys, move, joystick, vehicleMotion, pointerInput, setRemovalTarget, canvas, touchActions,
});
function clearMovement() { clearMovementInput(); }

const toolModes = createToolModes({
  input: constructionInput, session: gameSession, playerMotion, vehicleMotion, canvas, toolPointers: pointerInput.toolPointers, actionB,
  get gatherHintTimer() { return gameSession.interactionHint.timer; },
  set gatherHintTimer(value) { gameSession.interactionHint.timer = value; },
  clearPaintGesture: () => { pointerInput.paintGesture = null; pointerInput.paintAimTarget = null; },
  clearMovement, clearRemovalFeedback, updateCameraHint, closeResourceDetails, releasePointerLock,
  cancelBuild, gameplayBlocked, setToolHub, clearRemovalTarget: () => setRemovalTarget(null), toast,
});
function exitToolModes() { toolModes.exitToolModes(); }
function enterTerrainTool() { if (!boatRuntime.mode && !horseRiding.animal) toolModes.enterTerrainTool(); }
function enterRoadTool() { if (!boatRuntime.mode && !horseRiding.animal) toolModes.enterRoadTool(); }
function enterPaintTool() { if (!boatRuntime.mode && !horseRiding.animal) toolModes.enterPaintTool(); }
function updatePaintSelection() { toolModes.updatePaintSelection(); }
function setPaintPalette(expanded: boolean) { toolModes.setPaintPalette(expanded); }
function enterRemoveTool() { if (!boatRuntime.mode && !horseRiding.animal) toolModes.enterRemoveTool(); }

function terrainPoint(clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect();
  const pointer = new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
  placementRay.setFromCamera(pointer, camera);
  const hit = worldState.world.intersectTerrain(placementRay);
  return hit ? runtimeFrame.renderToProjected(hit) : null;
}

const { applyTerrainAtClient, undoTerrain } = createTerrainRuntime({
  structures: constructionState.structures, buildingRecords: constructionState.buildingRecords, roads: constructionState.roads, effects,
  get world() { return worldState.world; },
  get terrainOperation() { return constructionInput.terrainOperation; },
  get terrainBrush() { return constructionInput.terrainBrush; },
  get terrainStatus() { return document.querySelector('#terrainStatus')!; },
  terrainPoint, stationDistance, refreshDroppedStoneModels, toast, saveGame,
});

const roadMeshes = new THREE.Group();
scene.add(roadMeshes);
const { refreshRoads, placeRoadAtClient } = createRoadRuntime({
  roadMeshes, roadModels, roads: constructionState.roads, structures: constructionState.structures, buildingRecords: constructionState.buildingRecords, constructionStages, resources,
  get world() { return worldState.world; },
  get roadKind() { return constructionInput.roadKind; },
  terrainPoint, stationDistance, refreshDroppedStoneModels, syncConstructionStages, updateResources, saveGame,
});

const pickRemovalTarget = createRemovalPicker<BuildingRecord>({
  canvas, scene, camera, runtimeFrame, structures: constructionState.structures, buildings: constructionState.buildings, buildingRecords: constructionState.buildingRecords, roads: constructionState.roads, roadModels,
  constructionRenderer, constructionStages, removalPointIsWorld,
  get world() { return worldState.world; },
  get stationModel() { return stationRuntime.model; },
});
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
const removalSelection = createRemovalSelection<BuildingRecord>({
  structures: constructionState.structures, catalog, removalOutline, removalOutlineLines, removalOutlineFill,
  get constructionRevision() { return constructionLifecycle.revision; },
  get renderOrigin() { return renderOrigin; },
  removalTargetKey, packRoom,
  planPieceRemoval: (id, pieces, room) => planPieceRemoval(id, pieces, room, (x, z) => worldState.world.heightAt(x, z)),
  planBuildingRemoval, planRoadRemoval,
  pickRemovalTarget, positionRemovalOutline,
  getNameElement: () => document.querySelector('#removeTargetName')!,
  getStatusElement: () => document.querySelector<HTMLElement>('#removeStatus')!,
  now: () => performance.now(),
});

function removalPointIsWorld(x: number, y: number) {
  return document.querySelector('#toolHub')!.classList.contains('hidden')
    && !pointerOverHud(x, y) && document.elementFromPoint(x, y) === canvas;
}

function setRemovalTarget(target: RemovalTarget | null) {
  removalSelection.setRemovalTarget(target);
}

function showRemovalFeedback(target: RemovalTarget | null, message: string, invalid: boolean) {
  removalSelection.showRemovalFeedback(target, message, invalid);
}

function aimRemoval(clientX: number, clientY: number) {
  return removalSelection.aimRemoval(clientX, clientY);
}

function clearRemovalFeedback() {
  removalSelection.clearRemovalFeedback();
}

const removalGesture = createRemovalGesture<BuildingRecord>({
  canvas, pointerInput, constructionInput, setRemovalTarget, aimRemoval, pickRemovalTarget,
  dismantleTarget, manualCamera, gameplayBlocked, removalPointIsWorld,
});
function beginRemovalPointer(event: PointerEvent) { removalGesture.beginRemovalPointer(event); }
function moveRemovalPointer(event: PointerEvent) { return removalGesture.moveRemovalPointer(event); }
function endRemovalPointer(event: PointerEvent) { removalGesture.endRemovalPointer(event); }

function paintTarget(target: RemovalTarget) {
  paintRuntime.paintTarget(target);
}

function gameplayBlocked() {
  return gameplayBlocker();
}

const buildControls = createBuildControls({
  input: constructionInput, session: gameSession, playerMotion, vehicleMotion, pointerInput,
  buildPreview, buildAim, actionA,
  get gatherHint() { return gameSession.interactionHint.text; },
  set gatherHint(value) { gameSession.interactionHint.text = value; },
  get gatherHintTimer() { return gameSession.interactionHint.timer; },
  set gatherHintTimer(value) { gameSession.interactionHint.timer = value; },
  gameplayBlocked, exitToolModes, setToolHub, closeResourceDetails, releasePointerLock, clearMovement,
  showCatalogPath, removeGhost, updateBuildTarget, toast,
});
function toggleBuild() { if (!boatRuntime.mode && !horseRiding.animal) buildControls.toggleBuild(); }
function showBuildCatalog() { if (!horseRiding.animal) buildControls.showBuildCatalog(); }
function cancelBuild() { buildControls.cancelBuild(); }
function rotateBuild() { buildControls.rotateBuild(); }
function changeFloor(delta: number) { buildControls.changeFloor(delta); }

function updateBuildTarget(x: number, z: number) {
  buildPlacement.updateBuildTarget(x, z);
}

function selectedPiece(): StructuralPiece {
  return buildPlacement.selectedPiece();
}

function newPieceId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('');
}

const demolitionRuntime = createDemolitionRuntime<BuildingRecord>({
  structures: constructionState.structures, roads: constructionState.roads, buildings: constructionState.buildings, buildingRecords: constructionState.buildingRecords, resources, ingots, mineralInventory,
  surfacePaint: constructionState.surfacePaint, paintHistory: constructionState.paintHistory, pendingRoofs: roofState.pendingRoofs, constructionStages,
  get world() { return worldState.world; },
  packRoom, createRoadVisual: roadMesh, propagateNearbyOwnership, showRemovalFeedback,
  markStructureCollisionDirty: () => { collisionCache.dirty = true; },
  refreshConstruction, refreshRoads, syncConstructionStages, updateResources, updateObjective, updatePlacement, updatePowerLines,
  isStorageActive: record => storagePanel.isActive(record),
  closeStorage,
  isSmelterActive: record => smelterPanel.isActive(record),
  clearSmelter: () => smelterPanel.clear(),
  forgetFire: record => firePresentation.forget(record),
  saveGame,
});

function dismantleTarget(target: RemovalTarget) {
  demolitionRuntime.dismantleTarget(target);
}

function reconcileRoofs(changed: RoofRequest) {
  return roofRuntime.reconcileRoofs(changed);
}

function retryPendingRoofs() {
  roofRuntime.retryPendingRoofs();
}

function selectBuild(kind: BuildKind) {
  buildPreview.selectBuild(kind);
}

function removeGhost() {
  buildPreview.removeGhost();
}

function aimBuilding(clientX: number, clientY: number) {
  return buildPreview.aimBuilding(clientX, clientY);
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
  return buildPlacement.placementIssue();
}

function updatePlacement() {
  buildPreview.updatePlacement();
}

const buildAction = createBuildAction({
  scene, input: constructionInput, buildTarget, structures: constructionState.structures, roads: constructionState.roads, buildings: constructionState.buildings, buildingRecords: constructionState.buildingRecords, resources, ingots,
  constructionStages, effects,
  get ghost() { return buildPreview.ghost; },
  get world() { return worldState.world; },
  gameplayBlocked, placementIssue, selectedPiece, newPieceId, currentResidenceIndex, propagateNearbyOwnership,
  markStructureCollisionDirty: () => { collisionCache.dirty = true; },
  reconcileRoofs, refreshConstruction, refreshResidenceMarkers, refreshRoads,
  animateBuild: () => { combat.animationAction = 'build'; combat.animationActionTime = 0.6; },
  updateResources, updateObjective, updatePlacement, createBuilding, syncConstructionStages,
  invalidateFirePresentation: () => firePresentation.invalidate(),
  updatePowerLines, toast, saveGame,
});

function placeBuilding() { if (!horseRiding.animal) buildAction.placeBuilding(); }

function updateWeaponControl() {
  toolHubController.updateWeaponControl();
}

function useWeapon() {
  if (horseRiding.calm()) return;
  if (boatRuntime.mode) return;
  if (combat.selectedWeapon === 'stones') throwStone();
  else meleeAttack();
}

function hostileWorkerInReach() {
  return workerEntries().find(({ actor, state }) => (state.health ?? 100) > 0
    && (state.grudgeSeconds ?? 0) > 0 && worldDistance(actor.position, actorState.player.position) < 2.8);
}

const { updateGatherHint, gather } = createGatherRuntime({
  get carryingBody() { return bodyRuntime.carrying; },
  get world() { return worldState.world; },
  get player() { return actorState.player; },
  get playerGeographic() { return actorState.playerGeographic; },
  enemies,
  get wildlife() { return worldState.wildlife; },
  tools,
  get selectedWeapon() { return combat.selectedWeapon; },
  resources,
  mineralInventory,
  get ironPickaxe() { return inventoryState.ironPickaxe; },
  get onboarding() { return gameSession.onboarding; },
  effects,
  actionA,
  get gameStarted() { return gameSession.gameStarted; },
  get driving() { return vehicleMotion.driving; },
  get buildMode() { return constructionInput.buildMode; },
  get climbing() { return Boolean(playerMotion.climbing); },
  get prone() { return playerMotion.prone; },
  get proneBlend() { return playerMotion.proneBlend; },
  get gatherHintTimer() { return gameSession.interactionHint.timer; },
  set gatherHintTimer(value) { gameSession.interactionHint.timer = value; },
  get gatherHint() { return gameSession.interactionHint.text; },
  set gatherHint(value) { gameSession.interactionHint.text = value; },
  get attackCooldown() { return combat.attackCooldown; },
  set attackCooldown(value) { combat.attackCooldown = value; },
  get animationAction() { return combat.animationAction; },
  set animationAction(value) { combat.animationAction = value; },
  get animationActionTime() { return combat.animationActionTime; },
  set animationActionTime(value) { combat.animationActionTime = value; },
  get stones() { return combat.stones; },
  set stones(value) { combat.stones = value; },
  gameplayBlocked,
  hostileWorkerInReach,
  worldDistance,
  meleeAttack,
  axeConstructionInReach: () => Boolean(aimedMeleeStructure() || aimedMeleeBuilding()),
  packCanCollect,
  updateResources,
  updateObjective,
  saveGame,
  toast,
});

document.querySelector('#stonePick')!.addEventListener('click', pickUpStone);
document.querySelector('#stoneSwap')!.addEventListener('click', swapStoneHand);
document.querySelector('#stonePack')!.addEventListener('click', transferHeldStone);
document.querySelector('#stoneDrop')!.addEventListener('click', dropHeldStone);

function updateObjective() {
  const objective = onboardingObjective(gameSession.onboarding, resources.wood,
    constructionState.structures.some(piece => isFloorPiece(piece.kind)), npcState.recruited);
  if (gameSession.onboarding.mode === 'guide' && objective === null) gameSession.onboarding.mode = 'complete';
  document.querySelector('#objective')!.classList.toggle('hidden', objective === null);
  if (objective !== null) document.querySelector('#objectiveText')!.textContent = objective;
}

function nearestPost() {
  return constructionState.buildingRecords.filter(isFireFixture)
    .map(record => ({ record, distance: planetDistanceMeters(record, actorState.player.position) }))
    .filter(candidate => candidate.distance < 2.5)
    .sort((a, b) => a.distance - b.distance)[0];
}

const interactWithDoor = createDoorInteraction({
  get player() { return actorState.player; },
  get npc() { return actorState.npc; },
  get structureCollisionDirty() { return collisionCache.dirty; },
  set structureCollisionDirty(value) { collisionCache.dirty = value; },
  gateClearance(piece) {
    return gateClearance(piece, [
      { position: actorState.player.position, radius: 0.35, height: 1.8 },
      { position: actorState.npc.position, radius: 0.35, height: 1.8 },
      ...workerEntries().filter(entry => (entry.state.health ?? 100) > 0)
        .map(entry => ({ position: entry.actor.position, radius: 0.35, height: 1.8 })),
      ...enemies.filter(enemy => (enemy.userData.health as number) > 0).map(hostileBody),
      { position: vehicle.position, radius: 1.5, height: 2.5 },
      ...roverFleet.nearby().map(position => ({ position, radius: 1.5, height: 2.5 })),
    ], worldState.wildlife, wildlifeCollision);
  },
  doorClearance(piece) {
    return gateClearance(piece, [
      { position: actorState.player.position, radius: 0.35, height: 1.8 },
      { position: actorState.npc.position, radius: 0.35, height: 1.8 },
      ...workerEntries().filter(entry => (entry.state.health ?? 100) > 0)
        .map(entry => ({ position: entry.actor.position, radius: 0.35, height: 1.8 })),
      ...enemies.filter(enemy => (enemy.userData.health as number) > 0).map(hostileBody),
      { position: vehicle.position, radius: 1.5, height: 2.5 },
      ...roverFleet.nearby().map(position => ({ position, radius: 1.5, height: 2.5 })),
    ], worldState.wildlife, wildlifeCollision);
  },
  workerEntries, refreshConstruction, saveGame, toast,
});

const roverFleet = createRoverFleet({
  scene, rover: vehicle,
  get player() { return actorState.player; },
  initialSpots() {
    const spawn = worldState.world.spawnPoint();
    if (!spawn) throw new Error('Cannot place reserve rovers without a world spawn');
    return findParkedRovers(worldState.seed, spawn, worldState.world);
  },
  discoverSpots: (regionSeed, anchor) => findParkedRovers(worldState.seed ^ regionSeed, anchor, worldState.world).slice(0, 4),
  blocked: pose => constructionState.structures.some(piece => planetDistanceMeters(piece, pose) < 5
    && [0.6, 1.8].some(height => structuralPieceBlocks(piece, pose.x, pose.y + height, pose.z, 2.2)))
    || constructionState.buildingRecords.some(building => pose.y < building.y + 2.4 && pose.y + 2 > building.y
      && buildingBlocks(building, pose.x, pose.z, 2.2, pose.y + 0.6)),
  toast,
  surfaceAt: roverSurfaceAt,
  activate({ x, y, z, yaw, variant }) {
    roverVisual.setVariant(variant ?? 'rover');
    vehicle.position.set(x, y, z);
    vehicle.rotation.y = yaw;
    actorState.vehicleGeographic = planetPositionToGeographic(x, z, y);
    vehicleMotion.roverSteeringYaw = 0;
    updateRoverVisual(0, 0, 0, true);
  },
});

const activeRoverInteraction = createRoverInteraction({
  scene, vehicle, actionA, actionB,
  get player() { return actorState.player; },
  get world() { return worldState.world; },
  get vehicleGeographic() { return actorState.vehicleGeographic; },
  get playerGeographic() { return actorState.playerGeographic; },
  set playerGeographic(value) { actorState.playerGeographic = value; },
  get driving() { return vehicleMotion.driving; },
  set driving(value) { vehicleMotion.driving = value; },
  get vehicleSpeed() { return vehicleMotion.vehicleSpeed; },
  set vehicleSpeed(value) { vehicleMotion.vehicleSpeed = value; },
  get pronePending() { return playerMotion.pronePending; },
  set pronePending(value) { playerMotion.pronePending = value; },
  get lastJumpPress() { return playerMotion.lastJumpPress; },
  set lastJumpPress(value) { playerMotion.lastJumpPress = value; },
  get gatherHint() { return gameSession.interactionHint.text; },
  set gatherHint(value) { gameSession.interactionHint.text = value; },
  get gatherHintTimer() { return gameSession.interactionHint.timer; },
  set gatherHintTimer(value) { gameSession.interactionHint.timer = value; },
  clearMovement, projectGeographicPosition, toast,
});
const roverInteraction = {
  exit: activeRoverInteraction.exit,
  enter() {
    if (roverFleet.equipNearest()) void saveGame(false);
    activeRoverInteraction.enter();
  },
};

const boatRuntime = createBoatRuntime({
  scene,
  get player() { return actorState.player; },
  get cameraAngle() { return cameraInput.cameraAngle; },
  get swimming() { return playerMotion.swimming; },
  get diving() { return divingState.diving; },
  initialBoats() {
    const spawn = worldState.world.spawnPoint();
    if (!spawn) throw new Error('Cannot place boats without a coast search origin');
    return findCoastalBoats(worldState.seed, spawn, (x, z) => worldState.world.heightAt(x, z));
  },
  discoverBoats: (regionSeed, anchor) =>
    findRegionalBoats(worldState.seed ^ regionSeed, anchor, (x, z) => worldState.world.heightAt(x, z)),
  ground: (x, z) => worldState.world.heightAt(x, z),
  wave: (x, z) => worldState.world.waveAt(x, z),
  blocked(x, y, z) {
    return constructionState.structures.some(piece => planetDistanceMeters(piece, { x, z }) < 3
      && structuralPieceBlocks(piece, x, y, z, 0.26))
      || constructionState.buildingRecords.some(building => y < building.y + 2.4 && y > building.y - 1.4
        && buildingBlocks(building, x, z, 0.24, y));
  },
  placePlayer(position, yaw, aboard, swimming = false) {
    const player = actorState.player;
    player.position.set(position.x, position.y, position.z);
    player.rotation.y = yaw;
    const geographic = planetPositionToGeographic(position.x, position.z, position.y);
    cameraInput.cameraAngle = transportProjectedAngle(cameraInput.cameraAngle, actorState.playerGeographic, geographic, player.position);
    actorState.playerGeographic = geographic;
    playerMotion.playerVerticalVelocity = 0;
    playerMotion.pendingGroundJump = null;
    playerMotion.lastJumpPress = -Infinity;
    playerMotion.swimming = swimming;
    if (aboard) playerMotion.swimmingBlend = 0;
    playerMotion.grounded = aboard && (boatRuntime.mode === 'deck' || boatRuntime.mode === 'helm');
    playerMotion.pronePending = false;
  },
  changed() { clearMovement(); setJumpLabel(); void saveGame(false); },
  wake: (x, z) => waterEffects.emit(x, z, false),
  followHeading(yaw, dt) {
    if (cameraInput.cameraSettings.autoFollow && performance.now() > cameraInput.manualCameraUntil) {
      cameraInput.cameraAngle = dampAngle(cameraInput.cameraAngle, yaw + Math.PI, 2.2, dt);
    }
  },
  toast,
});

const bodyRuntime = createBodyRuntime({
  scene,
  corpseBudget,
  get player() { return actorState.player; },
  get structures() { return constructionState.structures; },
  get buildings() { return constructionState.buildingRecords; },
  get animals() { return worldState.wildlife; },
  get environment() { return wildlifeSession.environment; },
  workerEntries, heightAt: (x, z) => worldState.world.heightAt(x, z),
  openWorkerLoot: id => {
    releasePointerLock();
    clearMovement();
    populationState.selectedWorker = id;
    refreshAinoPanel();
    document.querySelector('#ainoPanel')!.classList.remove('hidden');
    document.querySelector<HTMLButtonElement>('#closeAino')!.focus();
  },
  siteClear: corpseSiteClear,
  packRoom, addFood: amount => { resources.food += amount; updateResources(); },
  handsAvailable: () => !handledStones.hand && !torch.equipped && inventoryState.bucket.load === 'none'
    && worldState.serviceStation?.part !== 'carried',
  prepareHands: () => { combat.selectedWeapon = 'fists'; updateWeaponControl(); },
  toast, changed: () => { void saveGame(false); },
});
registerEnemyCorpseHandler(scene, (actor, phase) => bodyRuntime.acceptEnemy(actor, phase === 'pending'));

const horseRiding = createHorseRiding({
  animals: () => worldState.wildlife,
  player: () => ({ ...actorState.player.position, geographic: actorState.playerGeographic }),
  heightAt: (x, z) => worldState.world.heightAt(x, z),
  collision: wildlifeCollision,
  ready: animal => Boolean(animalModels.get(animal.id)?.getObjectByName('authored-animal')
    && actorState.player.getObjectByName('authored-character')),
  canStart: () => canInteractWithBoat() && !boatRuntime.mode && !playerMotion.swimming && playerMotion.grounded
    && !handledStones.hand && !torch.equipped && inventoryState.bucket.load === 'none'
    && worldState.serviceStation?.part !== 'carried',
  payFood: () => {
    if (resources.food < 1) return false;
    resources.food--; updateResources(); return true;
  },
  placePlayer: (point, heading, mounted) => {
    actorState.player.position.set(point.x, point.y, point.z);
    actorState.player.rotation.set(0, bearingToProjectedAngle(point, THREE.MathUtils.radToDeg(heading)), 0);
    actorState.playerGeographic = { ...(point.geographic ?? planetPositionToGeographic(point.x, point.z)), altitude: point.y };
    playerMotion.playerVerticalVelocity = 0;
    playerMotion.grounded = !mounted;
    playerMotion.pendingGroundJump = null;
    playerMotion.playerRunning = false;
  },
  toast, changed: () => { void saveGame(false); },
});

const wandererView = createWandererView(scene, {
  project(point, altitude) {
    const projected = nearestPlanetPosition(point.x, point.z, actorState.player.position.x, actorState.player.position.z);
    return new THREE.Vector3(projected.x, altitude, projected.z);
  },
  yaw: (_point, heading) => heading,
}, { artView: pose => creatureArtView({ x: pose.state.x, y: pose.y, z: pose.state.z }),
  onLoadError: (kind, error) => {
  console.error(`Could not load night wanderer ${kind}`, error);
  toast('Night wanderer model unavailable');
} });
const wandererContacts = createWandererContacts<StructuralPiece, BuildingRecord>({
  revision: () => constructionLifecycle.revision,
  contacts: () => [
    ...constructionState.structures.map(piece => ({ kind: 'structure' as const, id: `piece:${piece.id}`, target: piece,
      x: piece.x, z: piece.z, bottom: piece.y - 0.15, top: piece.y + 3, radius: 1.5 })),
    ...constructionState.buildingRecords.map((record, index) => ({ kind: 'building' as const, id: `building:${index}`, target: record,
      x: record.x, z: record.z, bottom: record.y, top: record.y + 3.5, radius: buildingRadius(record.kind) })),
  ],
});
const nightWanderers = createNightWanderers<StructuralPiece, BuildingRecord>({
  get seed() { return worldState.seed; },
  heightAt: (x, z) => worldState.world.heightAt(x, z),
  player: () => actorState.player.position,
  calendar: () => ({ day: gameSession.day, night: isNight(gameSession.gameMinutes) }),
  presentationReady: kind => wandererView.isLoaded(kind),
  spawnClear: (point, radius) => [
    actorState.player.position, actorState.npc.position, vehicle.position,
    ...workerEntries().filter(entry => (entry.state.health ?? 100) > 0).map(entry => entry.actor.position),
    ...worldState.wildlife.filter(animal => animal.health > 0),
    ...enemies.filter(enemy => !enemy.userData.dead).map(enemy => enemy.position),
  ].every(actor => planetDistanceMeters(point, actor) > radius + 3)
    && (!worldState.serviceStation || planetDistanceMeters(point, worldState.serviceStation) > radius + 10),
  contacts: wandererContacts,
  canDamage: contact => contact.kind === 'structure' || !buildingRemovalProblem(contact.target),
  damageStructure: (piece, force) => { demolitionRuntime.damagePiece(piece, force); },
  damageBuilding: (record, force) => {
    const model = constructionState.buildings[constructionState.buildingRecords.indexOf(record)];
    if (model) demolitionRuntime.damageBuilding(model, force);
  },
  onTerrainFailure: (id, reason) => console.warn(`Night wanderer ${id} refused unavailable ${reason} terrain`),
});

function canInteractWithBoat() {
  return gameSession.gameStarted && !gameplayBlocked() && constructionInput.toolMode === 'normal'
    && !constructionInput.buildMode && !vehicleMotion.driving && !bodyRuntime.carrying
    && !playerMotion.prone && playerMotion.proneBlend < 0.05 && !playerMotion.climbing && !horseRiding.animal;
}

function interact() {
  if (horseRiding.interact()) { clearMovement(); setJumpLabel(); return; }
  if (canInteractWithBoat() && boatRuntime.interact()) {
    clearMovement();
    setJumpLabel();
    return;
  }
  runInteract({
    get gameStarted() { return gameSession.gameStarted; },
    get gameplayBlocked() { return gameplayBlocked; },
    interactWithBody: bodyRuntime.interact,
    get carryingBody() { return bodyRuntime.carrying; },
    get buildMode() { return constructionInput.buildMode; },
    get playerMotion() { return playerMotion; },
    get driving() { return vehicleMotion.driving; },
    get roverInteraction() { return roverInteraction; },
    get structures() { return constructionState.structures; },
    get buildingRecords() { return constructionState.buildingRecords; },
    get player() { return actorState.player; },
    get npc() { return actorState.npc; },
    get vehicle() { return roverFleet.nearest().rover; },
    get nearestPost() { return nearestPost; },
    get stationDistance() { return stationDistance; },
    get nearestWorker() { return nearestWorker; },
    get worldDistance() { return worldDistance; },
    get releasePointerLock() { return releasePointerLock; },
    get clearMovement() { return clearMovement; },
    get stationPanel() { return stationPanel; },
    get interactWithDoor() { return interactWithDoor; },
    get torch() { return torch; },
    get firePresentation() { return firePresentation; },
    get toast() { return toast; },
    get saveGame() { return saveGame; },
    get storagePanel() { return storagePanel; },
    get smelterPanel() { return smelterPanel; },
    get refreshNpcPanel() { return refreshNpcPanel; },
    get selectedWorker() { return populationState.selectedWorker; },
    set selectedWorker(value) { populationState.selectedWorker = value; },
    get refreshAinoPanel() { return refreshAinoPanel; },
    get currentResidence() { return currentResidence; },
    get openResidencePanel() { return openResidencePanel; },
    get world() { return worldState.world; },
    get animationAction() { return combat.animationAction; },
    set animationAction(value) { combat.animationAction = value; },
    get animationActionTime() { return combat.animationActionTime; },
    set animationActionTime(value) { combat.animationActionTime = value; },
    get effects() { return effects; },
  });
}

const inventoryRuntime = createInventoryRuntime({
  inventory: inventoryState, combat,
  get serviceStation() { return worldState.serviceStation; },
  retryPendingRoofs, updateWeaponControl, refreshPackInventory, refreshEquipmentPanel,
  get updateNeedsUi() { return updateNeedsUi; },
  get storagePanel() { return storagePanel; },
  toast,
});
function updateResources(retryRoof = true) { inventoryRuntime.updateResources(retryRoof); }
function currentPack(): ResourceStock { return inventoryRuntime.currentPack(); }
function stationPartLoad(): number { return inventoryRuntime.stationPartLoad(); }
function packTotal(): number { return inventoryRuntime.packTotal(); }
function packRoom(): number { return inventoryRuntime.packRoom(); }
function packCanCollect(amount: number): boolean { return inventoryRuntime.packCanCollect(amount); }
function applyPack(stock: ResourceStock) { inventoryRuntime.applyPack(stock); }

const storagePanel = installStoragePanel({
  ownerName: residenceOwnerName,
  buildings: constructionState.buildings,
  buildingRecords: constructionState.buildingRecords,
  playerPosition: () => actorState.player.position,
  backpackEquipped: () => inventoryState.backpackEquipped,
  currentPack,
  stationPartLoad,
  applyPack,
  updateResources,
  toast,
  save: () => { void saveGame(false); },
});

function closeStorage() {
  storagePanel.close();
}

const { refresh: updateNeedsUi } = installPackSurvival({
  needs,
  resources,
  nearWater: () => nearWaterAt(actorState.player.position),
  updateResources,
  toast,
  save: () => { void saveGame(false); },
});
const bucketVisual = createBucketVisual();
const refreshBucketPanel = installBucketPanel({
  state: inventoryState.bucket, resources, toast, updateResources,
  nearWater: () => {
    const { x, y, z } = actorState.player.position;
    return y < 1.5 && nearWaterAt({ x, z });
  },
  quench() {
    const { x, y, z } = actorState.player.position;
    const quenched = quenchNearbyFire(inventoryState.bucket, { x, y: y + 0.9, z },
      constructionState.structures, constructionState.buildingRecords, (px, pz) => worldState.world.heightAt(px, pz), brushFire);
    if (quenched) {
      firePresentation.invalidate();
      bucketVisual.pour(actorState.player);
    }
    return quenched;
  },
  save: () => { void saveGame(false); },
});
const survivalRuntime = createSurvivalRuntime({
  get player() { return actorState.player; },
  get driving() { return vehicleMotion.driving; },
  waterLevel: WATER_LEVEL, divingState, needs, rest, resources,
  get health() { return combat.health; },
  set health(value) { combat.health = value; },
  updateNeedsUi, updateResources, rescuePlayer, saveGame,
});
function nearWaterAt({ x, z }: { x: number; z: number }) {
  return [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]
    .some(([dx, dz]) => worldState.world.heightAt(x + dx, z + dz) <= 0);
}
const { updateAutonomousNpc } = createAutonomousNpcRuntime({
  homeBuilder: npcHomeSession.homeBuilder,
  passages: npcHomeSession.passages,
  shelterDestination: npcHomeSession.shelterDestination,
  goalWaypoint: npcHomeSession.goalWaypoint,
  get navigationRevision() { return constructionLifecycle.revision; },
  get world() { return worldState.world; },
  get player() { return actorState.player; },
  vehicle,
  get seed() { return worldState.seed; },
  get gameMinutes() { return gameSession.gameMinutes; },
  get driving() { return vehicleMotion.driving; },
  get serviceStation() { return worldState.serviceStation; },
  buildingRecords: constructionState.buildingRecords,
  structures: constructionState.structures,
  enemies,
  get wildlife() { return worldState.wildlife; },
  scene,
  effects,
  runtimeFrame,
  wildlifeCollision,
  nearWaterAt,
  worldDistance,
  workerSurface,
  reportCollisionUnavailable,
  damagePlayer,
  saveGame,
  animateCharacter,
});
const stationPanel = installStationPanel({
  station: () => worldState.serviceStation,
  resources,
  packRoom,
  updateResources,
  toast,
  save: () => { void saveGame(false); },
});

function closeResourceDetails() {
  document.querySelector('#resources')!.classList.remove('expanded');
  document.querySelector('#resourceToggle')!.setAttribute('aria-expanded', 'false');
}

const notify = createToastNotifier();
function toast(message: string) {
  notify(message);
}

const atlasPanel = installAtlasPanel({
  communities: communityRuntime,
  worldLifeMarkers: () => worldLife.markers(),
  state: atlasState,
  get seed() { return worldState.seed; },
  get world() { return worldState.world; },
  get day() { return gameSession.day; },
  get player() { return actorState.player; },
  get playerGeographic() { return actorState.playerGeographic; },
  get serviceStation() { return worldState.serviceStation; },
  get gameStarted() { return gameSession.gameStarted; },
  get driving() { return vehicleMotion.driving; },
  get climbing() { return Boolean(playerMotion.climbing); },
  get buildMode() { return constructionInput.buildMode; },
  get toolMode() { return constructionInput.toolMode; },
  gameplayBlocked,
  closeResourceDetails,
  setToolHub,
  releasePointerLock,
  saveGame,
  toast,
  travelFromAtlas: () => {
    if (boatRuntime.mode) toast('Leave the boat before map travel');
    else void travelFromAtlas();
  },
});

function showMap() { atlasPanel.showMap(); }
function closeAtlas() { atlasPanel.closeAtlas(); }
function atlasPosition() { return atlasPanel.atlasPosition(); }

const atlasLandingProbe = createAtlasLandingProbe({
  get world() { return worldState.world; },
  get player() { return actorState.player; },
  structures: constructionState.structures,
  get serviceStation() { return worldState.serviceStation; },
  vehicle,
  get npc() { return actorState.npc; },
  wildlifeCollision,
  waterLevel: WATER_LEVEL,
  surfaceSwimY: SURFACE_SWIM_Y,
  workerEntries,
});

const roverLanding = createRoverLanding({
  get world() { return worldState.world; },
  structures: constructionState.structures,
  get serviceStation() { return worldState.serviceStation; },
  get npc() { return actorState.npc; },
  wildlifeCollision, workerEntries,
});

const travelFromAtlas = createAtlasTravel({
  state: atlasState,
  get player() { return actorState.player; },
  vehicle,
  get world() { return worldState.world; },
  get destination() { return atlasPanel.destination; },
  get driving() { return vehicleMotion.driving; },
  get climbing() { return Boolean(playerMotion.climbing); },
  get buildMode() { return constructionInput.buildMode; },
  get toolMode() { return constructionInput.toolMode; },
  divingState,
  get panel() { return document.querySelector<HTMLElement>('#atlasPanel')!; },
  get confirmation() { return document.querySelector<HTMLElement>('#atlasTeleportConfirm')!; },
  get pending() { return atlasPanel.pending; },
  set pending(value) { atlasPanel.pending = value; },
  get choice() { return atlasPanel.choice; },
  set choice(value) { atlasPanel.choice = value; },
  get playerGeographic() { return actorState.playerGeographic; },
  set playerGeographic(value) { actorState.playerGeographic = value; },
  get vehicleGeographic() { return actorState.vehicleGeographic; },
  set vehicleGeographic(value) { actorState.vehicleGeographic = value; },
  get vehicleSpeed() { return vehicleMotion.vehicleSpeed; },
  set vehicleSpeed(value) { vehicleMotion.vehicleSpeed = value; },
  get roverSteeringYaw() { return vehicleMotion.roverSteeringYaw; },
  set roverSteeringYaw(value) { vehicleMotion.roverSteeringYaw = value; },
  get swimming() { return playerMotion.swimming; },
  set swimming(value) { playerMotion.swimming = value; },
  get grounded() { return playerMotion.grounded; },
  set grounded(value) { playerMotion.grounded = value; },
  get playerVerticalVelocity() { return playerMotion.playerVerticalVelocity; },
  set playerVerticalVelocity(value) { playerMotion.playerVerticalVelocity = value; },
  get surfacing() { return playerMotion.surfacing; },
  set surfacing(value) { playerMotion.surfacing = value; },
  get diveStartTime() { return playerMotion.diveStartTime; },
  set diveStartTime(value) { playerMotion.diveStartTime = value; },
  get prone() { return playerMotion.prone; },
  set prone(value) { playerMotion.prone = value; },
  get pronePending() { return playerMotion.pronePending; },
  set pronePending(value) { playerMotion.pronePending = value; },
  get proneBlend() { return playerMotion.proneBlend; },
  set proneBlend(value) { playerMotion.proneBlend = value; },
  get pendingGroundJump() { return playerMotion.pendingGroundJump; },
  set pendingGroundJump(value) { playerMotion.pendingGroundJump = value; },
  get cameraReady() { return cameraInput.cameraReady; },
  set cameraReady(value) { cameraInput.cameraReady = value; },
  controls: () => document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
    '#atlasPanel button, #atlasPanel input, #atlasPanel select'),
  landingProbe: atlasLandingProbe,
  roverLanding,
  resetRoverVisual: () => updateRoverVisual(0, 0, 0, true),
  toast,
  saveGame,
  clearMovement,
  setJumpLabel,
  updateRuntimeFrame,
  rebaseWorld,
  projectWorldEntities,
  updateAtlasDestination: atlasPanel.updateAtlasDestination,
});

const frameLoop = createFrameLoop({
  get gameStarted() { return gameSession.gameStarted; },
  now: () => performance.now(), requestFrame: callback => { requestAnimationFrame(callback); },
  gameplayBlocked, isHidden: () => document.hidden,
  renderCharacter: now => characterPanel.render(now),
  interruptPerformance: () => performancePanel.interrupt(),
  updateAir: elapsedSeconds => survivalRuntime.updateAir(elapsedSeconds),
  recordPerformance: now => performancePanel.record(now),
  updateGame, renderScene: () => {
    enemies.forEach(updateAlienArtView);
    bodyRuntime.forEachModel(updateAlienArtView);
    renderer.render(scene, camera);
  },
  renderPerformance: now => performancePanel.render(now),
});
const performancePanel = installPerformancePanel({
  renderer,
  get world() { return worldState.world; },
  get gameStarted() { return gameSession.gameStarted; },
  get graphicsQuality() { return renderSettings.graphicsQuality; },
  gameplayBlocked,
  resetFrameClock: frameLoop.resetFrameClock,
  toast,
});
const gameContext: GameContext = {
  scene,
  camera,
  get player() { return actorState.player; },
  motion: playerMotion,
  cameraInput,
  session: gameSession,
  constructionInput,
  vehicleMotion,
  combat,
  pointerInput,
  roof: roofState,
  renderSettings,
  population: populationState,
  inventory: inventoryState,
  survival: survivalState,
  characterProfile,
  actorState,
  worldState,
  constructionState,
  get world() { return worldState.world; },
  save: { save: saveGame, load: loadGame },
  ui: { root: app, toast },
  events: new EventTarget(),
  entities: {
    vehicle,
    get driving() { return vehicleMotion.driving; },
    buildings: constructionState.buildings,
    enemies,
    get wildlife() { return worldState.wildlife; },
  },
};
const gameSystems = new GameSystemRegistry(gameContext);
gameSystems.register(roverFleet.system);
gameSystems.register(boatRuntime.system);
gameSystems.register({
  id: 'corpse-budget', init() {},
  update() { corpseBudget.beginStep(); },
  onLoad() { corpseBudget.reset(); },
});
gameSystems.register(createSimulationSystem({
  cameraGlobalPosition, renderOrigin, waterLevel: WATER_LEVEL, sun, moon, effects, waterEffects,
  survival: survivalRuntime, utilities: buildingUtilities, construction: constructionRenderer,
  markers: residenceMarkerRuntime, runtimeFrame, wildlifeCollision, preview: buildPreview,
  camera: followCamera, sky, fire: {
    update(dt, elapsed, wind) {
      structureFire.update(dt);
      brushFire.update(dt);
      firePresentation.update(dt, elapsed, wind);
    },
  },
  get updateEnvironment() { return updateEnvironment; },
  updateWildlifeEnvironment: (weather, season, wind) => wildlifeSession.updateEnvironment(weather, season, wind,
    actorState.playerGeographic.latitude, worldState.world.heightAt(actorState.player.position.x, actorState.player.position.z)),
  get updateMovement() { return updateMovement; },
  get updateSurfaceEffects() { return updateSurfaceEffects; },
  get updateEnemies() { return updateEnemies; },
  get updatePlayerPose() { return updatePlayerPose; },
  get updateInteractionHint() { return updateInteractionHint; },
  now: () => performance.now(), commitGroundJump, updateRuntimeFrame, rebaseWorld,
  projectWorldEntities, updatePhysicalStones, stationDistance, updateRoverVisual,
  updateNpc, spawnPendingAdditionalWorkers, workerEntries,
  updateAutonomousNpc(dt, daylight, actor, state, runtime) {
    if (isSettlerId(state.id) && planetDistanceMeters(actor.position, actorState.player.position) >= 80) {
      actor.visible = false;
      return;
    }
    if (isSettlerId(state.id) && state.homeBuild) {
      Object.assign(state.homeBuild.site, nearestPlanetPosition(state.homeBuild.site.x, state.homeBuild.site.z,
        actor.position.x, actor.position.z));
    }
    updateAutonomousNpc(dt, daylight, actor, state, runtime);
  },
  updateWorkerReplacements,
  updateWildlife: (...args) => {
    args[14] = horseRiding.animal?.id;
    if (worldState.world.earthTerrain) args[15] = (x, z) => worldState.world.biomeAt(x, z);
    updateWildlife(...args);
  },
  hurtWorkerByPredator: workerDamage.hurtWorkerByPredator, damagePlayer, updateAnimalModels, updateMelee,
  updateThrownStones, updateEnemyProjectiles, syncConstructionStages, aimRemoval,
}));
gameSystems.register(createLivestockBreedingSystem(constructionStages, wildlifeCollision, reportCollisionUnavailable));
gameSystems.register({
  id: 'bodies',
  init() {},
  update(_context, dt) {
    bodyRuntime.sync(dt * gameSession.gameSpeed * 60, dt);
  },
  onLoad(_context, save) { bodyRuntime.restore(save.bodies); },
});
gameSystems.register({
  id: 'night-wanderers',
  init() {},
  update(_context, dt) { wandererView.update(nightWanderers.update(dt)); },
  onSave(_context, save) { save.nightWanderers = nightWanderers.snapshot(); },
  onLoad(_context, save) {
    if (!nightWanderers.restore(save.nightWanderers)) throw new Error('Invalid night wanderer save state');
    wandererView.update([]);
  },
});
gameSystems.register(shelterGuests.system);
gameSystems.register(wildlifeSession.system);
gameSystems.register({
  id: 'world-life', init() {},
  update(ctx, dt) { if (ctx.session.gameStarted) worldLife.update(dt); },
  onSave(_ctx, save) { save.worldLife = worldLife.snapshot(); },
  onLoad(_ctx, save) { worldLife.restore(save.worldLife); },
});
gameSystems.register(communityRuntime.system);
gameSystems.register(minimapSystem);
gameSystems.register(autoSaveSystem);
gameSystems.init();
requestAnimationFrame(frameLoop.animate);

const playerDamage = createPlayerDamage({
  scene, playerMotion, vehicleMotion, combat, divingState, needs, rest, actionA, actionB,
  get player() { return actorState.player; },
  get world() { return worldState.world; },
  get seed() { return worldState.seed; },
  get playerGeographic() { return actorState.playerGeographic; },
  set playerGeographic(value) { actorState.playerGeographic = value; },
  safeSpawn: () => worldState.world.spawnPoint(),
  setJumpLabel, clearMovement, toast, updateResources, saveGame, releaseBoat: boatRuntime.release,
});
function rescuePlayer() { playerDamage.rescuePlayer(); }
function damagePlayer(damage: number, message: string) { playerDamage.damagePlayer(damage, message); }

const { alienNaturalSiteClear, spawnEnemy } = createEnemySpawn({
  scene,
  get world() { return worldState.world; },
  get player() { return actorState.player; },
  structures: constructionState.structures,
  buildingRecords: constructionState.buildingRecords,
  get serviceStation() { return worldState.serviceStation; },
  enemies,
  useAuthoredCharacter,
  playerDetectionPoint,
  reportCollisionUnavailable,
});
const { updateEnemies } = createEnemyRuntime({
  scene,
  get world() { return worldState.world; },
  get player() { return actorState.player; },
  get playerGeographic() { return actorState.playerGeographic; },
  structures: constructionState.structures,
  buildingRecords: constructionState.buildingRecords,
  get serviceStation() { return worldState.serviceStation; },
  enemies,
  torch,
  get day() { return gameSession.day; },
  get gameMinutes() { return gameSession.gameMinutes; },
  get seed() { return worldState.seed; },
  get prone() { return playerMotion.prone; },
  get animationAction() { return combat.animationAction; },
  get animationActionTime() { return combat.animationActionTime; },
  runtimeFrame,
  wildlifeCollision,
  get spawnCooldown() { return combat.spawnCooldown; },
  set spawnCooldown(value) { combat.spawnCooldown = value; },
  alienNaturalSiteClear,
  spawnEnemy,
  playerDetectionPoint,
  workerEntries,
  worldDistance,
  hurtWorkerByAlien,
  animals: () => worldState.wildlife,
  hurtAnimal: (animal, damage, attacker) => {
    animal.health = Math.max(0, animal.health - damage);
    if (animal.health === 0) makeCarcass(animal);
    else {
      delete animal.activity;
      animal.behavior = 'flee';
      animal.heading = THREE.MathUtils.degToRad(planetBearingDegrees(animal, attacker.position)) + Math.PI;
      animal.decisionTimer = 2;
    }
    void saveGame(false);
  },
  damageStructure: (piece, force) => {
    const result = demolitionRuntime.damagePiece(piece, force);
    if (result.status === 'damaged' || result.status === 'destroyed') {
      effects.burst(new THREE.Vector3(piece.x, piece.y + 1, piece.z), 'damage');
    }
  },
  damageBuilding: (building, force) => {
    const model = constructionState.buildings[constructionState.buildingRecords.findIndex(record => record === building)];
    if (!model) return;
    const result = demolitionRuntime.damageBuilding(model, force);
    if (result.status === 'damaged' || result.status === 'destroyed') {
      effects.burst(new THREE.Vector3(building.x, building.y + 1, building.z), 'damage');
    }
  },
  damagePlayer,
  spawnEnemyProjectile,
  reportCollisionUnavailable,
  animateCharacter,
});

function hurtWorker(entry: { state: WorkerState; runtime: WorkerRuntime }) {
  workerDamage.hurtWorker(entry);
}

function hurtWorkerByAlien(entry: { state: WorkerState; runtime: WorkerRuntime }, damage: number, attacker: THREE.Group) {
  workerDamage.hurtWorkerByAlien(entry, damage, attacker);
}

const worldEntityProjection = createEntityProjection({
  get player() { return actorState.player; },
  get npc() { return actorState.npc; },
  get world() { return worldState.world; },
  get driving() { return vehicleMotion.driving; },
  vehicle, buildings: constructionState.buildings, buildingRecords: constructionState.buildingRecords, structures: constructionState.structures, roads: constructionState.roads, roadModels,
  workerEntries, projectServiceStation, updatePowerLines, refreshConstruction,
  markStructureCollisionDirty: () => { collisionCache.dirty = true; },
});

function projectWorldEntities() { worldEntityProjection(); }

function roverSurfaceAt(x: number, z: number, referenceY: number) {
  return sampleRoverSurface(worldState.world, constructionState.structures, constructionState.roads, x, z, referenceY);
}

const roverVisualRuntime = createRoverVisualRuntime({ vehicle, visual: roverVisual, motion: vehicleMotion, roverSurfaceAt });
function updateRoverVisual(dt: number, signedTravel: number, steeringTurn: number, reset = false) {
  roverVisualRuntime(dt, signedTravel, steeringTurn, reset);
}

function playerDetectionPoint() {
  const center = playerMotion.prone ? movePlanetPosition(actorState.player.position,
    projectedAngleToBearing(actorState.player.position, actorState.player.rotation.y), 1, actorState.playerGeographic) : actorState.player.position;
  return { x: center.x, y: actorState.player.position.y + (playerMotion.prone ? 0.3 + Math.tan(playerMotion.proneSlope) : 1.2), z: center.z };
}

const worldFrameRuntime = createWorldFrameRuntime({
  runtimeFrame, renderOrigin, scene, thrownStones, enemyProjectiles,
  get player() { return actorState.player; },
  get playerGeographic() { return actorState.playerGeographic; },
});
function updateRuntimeFrame() { worldFrameRuntime.updateRuntimeFrame(); }
function rebaseWorld() { worldFrameRuntime.rebaseWorld(); }

const updateEnvironment = createEnvironmentRuntime({
  scene, ambient, sun, moon, precipitation,
  shelter: constructionRenderer.shelter,
  get world() { return worldState.world; },
  get player() { return actorState.player; },
  vehicle,
  get driving() { return vehicleMotion.driving; },
  get gameMinutes() { return gameSession.gameMinutes; },
  get day() { return gameSession.day; },
  get seed() { return worldState.seed; },
  get renderDistance() { return renderSettings.renderDistance; },
  get graphicsQuality() { return renderSettings.graphicsQuality; },
  get fogStart() { return renderSettings.fogStart; },
  get fogEnd() { return renderSettings.fogEnd; },
  atlasPosition,
});

const updateMovement = createMovementRuntime({
  playerMotion, vehicle, runtimeFrame, buildingRecords: constructionState.buildingRecords, structures: constructionState.structures, divingState, wildlifeCollision,
  keys, move, previousInput: cameraInput.previousInput, joystick, canvas, cameraSettings: cameraInput.cameraSettings, WATER_LEVEL, SURFACE_SWIM_Y,
  get player() { return actorState.player; },
  get world() { return worldState.world; },
  get serviceStation() { return worldState.serviceStation; },
  get cameraPitch() { return cameraInput.cameraPitch; },
  get manualCameraUntil() { return cameraInput.manualCameraUntil; },
  get driving() { return vehicleMotion.driving; },
  get buildMode() { return constructionInput.buildMode; },
  get accelerateTouch() { return vehicleMotion.accelerateTouch; },
  get brakeTouch() { return vehicleMotion.brakeTouch; },
  get playerGeographic() { return actorState.playerGeographic; },
  set playerGeographic(value) { actorState.playerGeographic = value; },
  get vehicleGeographic() { return actorState.vehicleGeographic; },
  set vehicleGeographic(value) { actorState.vehicleGeographic = value; },
  get cameraAngle() { return cameraInput.cameraAngle; },
  set cameraAngle(value) { cameraInput.cameraAngle = value; },
  get movementBasis() { return cameraInput.movementBasis; },
  set movementBasis(value) { cameraInput.movementBasis = value; },
  get vehicleSpeed() { return vehicleMotion.vehicleSpeed; },
  set vehicleSpeed(value) { vehicleMotion.vehicleSpeed = value; },
  get roverSteeringYaw() { return vehicleMotion.roverSteeringYaw; },
  set roverSteeringYaw(value) { vehicleMotion.roverSteeringYaw = value; },
  gameplayBlocked, advanceLadder, proneSurface, enterProne, roverSurfaceAt,
  updateBoatRider: (dt, x, z) => horseRiding.update(dt, x, z) ?? boatRuntime.updateRider(dt, x,
    boatRuntime.mode === 'helm' && vehicleMotion.accelerateTouch && !gameplayBlocked() ? -1 : z),
  parkedRoverBlocks: (x, y, z) => roverFleet.nearby().some(point =>
    Math.abs(point.y - y) < 1.6 && planetDistanceMeters(point, { x, z }) < 2.5),
  transportCameraAngle: (angle, start, destination) => transportProjectedAngle(angle, start, destination, actorState.player.position),
  transportCharacterYaw: (angle, start, destination) => transportProjectedAngle(angle, start, destination, actorState.player.position),
  reportCollisionUnavailable, setJumpLabel, saveGame,
});

const updateGroundInteractionHint = createInteractionHint({
  get carryingBody() { return bodyRuntime.carrying; },
  bodyHint: bodyRuntime.hint,
  get driving() { return vehicleMotion.driving; },
  get buildMode() { return constructionInput.buildMode; },
  get toolMode() { return constructionInput.toolMode; },
  playerMotion, structures: constructionState.structures, buildingRecords: constructionState.buildingRecords,
  get vehicle() { return roverFleet.nearest().rover; },
  get parkedRoverNear() { return roverFleet.nearest().index !== undefined || roverVisual.variant !== 'rover'; },
  get roverName() { return ROVER_PROFILES[getRoverVariant(roverFleet.nearest().rover)].name; },
  get player() { return actorState.player; },
  get npc() { return actorState.npc; },
  nearestPost, stationDistance, nearestWorker, worldDistance, setJumpLabel, updateGatherHint, updateCameraHint,
});
function updateInteractionHint(dt: number) {
  const horseHint = horseRiding.hint();
  if (horseHint) {
    setJumpLabel();
    const feedingHint = horseRiding.feedingHint();
    actionA.querySelector('span')!.textContent = horseRiding.animal ? 'Calm' : feedingHint ? 'Feed · 1 food' : 'Gather';
    actionA.setAttribute('aria-label', horseRiding.animal ? 'Calm horse' : feedingHint ?? 'Gather');
    actionB.querySelector('span')!.textContent = horseRiding.animal ? 'Dismount'
      : horseHint.startsWith('Horse eating') ? 'Eating…' : horseHint.startsWith('Feed') ? 'Feed · 1 food' : 'Ride horse';
    actionB.setAttribute('aria-label', horseHint);
    updateCameraHint(horseRiding.animal ? `${horseHint} · Space / A: calm · S: stop`
      : feedingHint ? `${horseHint} · Space / A: feed 1 food` : `${horseHint} · V / Jump: mount after feeding`);
    return;
  }
  if (actionB.getAttribute('aria-label') !== 'Interact') actionB.setAttribute('aria-label', 'Interact');
  const hint = !vehicleMotion.driving && !bodyRuntime.carrying && !constructionInput.buildMode
    && constructionInput.toolMode === 'normal' && !playerMotion.climbing && !playerMotion.prone ? boatRuntime.hint() : undefined;
  if (!hint) { updateGroundInteractionHint(dt); return; }
  setJumpLabel(hint === 'Board boat');
  if (!boatRuntime.mode) updateGatherHint(dt);
  else {
    const label = boatRuntime.mode === 'helm' ? 'Throttle' : boatRuntime.mode === 'deck' ? 'Jump overboard' : 'Wait';
    actionA.querySelector('span')!.textContent = label;
    actionA.setAttribute('aria-label', label);
  }
  actionB.querySelector('span')!.textContent = hint;
  updateCameraHint(boatRuntime.mode === 'helm' ? 'Release helm - steer and throttle with movement' : hint);
}

const updateSurfaceEffects = createSurfaceEffects({
  get player() { return actorState.player; }, get world() { return worldState.world; }, get seed() { return worldState.seed; },
  structures: constructionState.structures, playerMotion, vehicleMotion, footprints, waterEffects, waterLevel: WATER_LEVEL, gameplayBlocked,
  onBoat: () => Boolean(boatRuntime.mode),
});

const updateCharacterPose = createPlayerPose({
  get player() { return actorState.player; }, get handTorch() { return actorState.handTorch; },
  playerMotion, combat, animateCharacter, updateHeldStoneVisual,
  updateBucketVisual: dt => bucketVisual.update(actorState.player, inventoryState.bucket.load,
    !inventoryState.torch.equipped && !vehicleMotion.driving && !playerMotion.swimming && !playerMotion.prone
    && !playerMotion.climbing, dt),
});
function updatePlayerPose(dt: number, movement: number) {
  restoreHorseRider(actorState.player);
  updateCharacterPose(dt, horseRiding.animal ? 0 : movement);
  if (horseRiding.animal) {
    const model = animalModels.get(horseRiding.animal.id);
    if (model) poseHorseRider(actorState.player, model, horseRiding.mountingOrigin
      ? { remaining: horseRiding.mounting, origin: horseRiding.mountingOrigin } : undefined);
  }
  const grip = boatRuntime.helmGrip();
  if (grip) poseAuthoredRightHand(actorState.player, grip);
}

function updateGame(dt: number) {
  gameSystems.update(dt);
}

function updatePowerLines() {
  refreshPowerLines(powerLines, constructionState.buildingRecords);
}

const saveQueue = createSaveWriteQueue(snapshot => writePrimarySave(snapshot, openDatabase));
const diveRecovery = createDiveSessionRecovery({
  get gameStarted() { return gameSession.gameStarted; },
  get divingState() { return divingState; },
  get health() { return combat.health; },
  storage: () => sessionStorage,
  fingerprints: () => saveQueue.diveRecoveryFingerprints(),
  toast,
});

function clearDiveRecovery() { diveRecovery.clear(); }
window.addEventListener('pagehide', diveRecovery.capture);

function captureCurrentSnapshot() {
  return captureSaveSnapshot({
    playerMotion, player: actorState.player, savedPlayerPosition: horseRiding.savedPlayer(),
    vehicle, npc: actorState.npc, playerGeographic: actorState.playerGeographic, vehicleGeographic: actorState.vehicleGeographic, npcGeographic: actorState.npcGeographic,
    seed: worldState.seed, highlandTerrain: worldState.world.highlandTerrain,
    terrainProfile: worldState.world.earthTerrain ? EARTH_TERRAIN_PROFILE : undefined,
    outfit: characterProfile.outfit, appearance: characterProfile.appearance,
    characterName: characterProfile.characterName, npcAppearanceSeed: characterProfile.npcAppearanceSeed, wildlife: worldState.wildlife, world: worldState.world,
    autonomousNpcState: populationState.autonomousNpcState, secondSurvivorState: populationState.secondSurvivorState,
    workerEntries, pendingAdditionalWorkers: populationState.pendingAdditionalWorkers, seededFounders: populationState.seededFounders,
    divingState, resources, buildingRecords: constructionState.buildingRecords, structures: constructionState.structures,
    autoRoof: roofState.autoRoof, roofStyle: roofState.roofStyle, roofAxis: roofState.roofAxis, pendingRoofs: roofState.pendingRoofs,
    roads: constructionState.roads, surfacePaint: constructionState.surfacePaint, atlasState, stones: combat.stones, handledStones, selectedWeapon: combat.selectedWeapon,
    backpackEquipped: inventoryState.backpackEquipped, onboarding: gameSession.onboarding,
    mineralInventory, ingots, ironPickaxe: inventoryState.ironPickaxe, npcState, health: combat.health, needs, rest, serviceStation: worldState.serviceStation, tools, torch,
    bucket: inventoryState.bucket.load === 'none' ? undefined : inventoryState.bucket.load,
    brushFires: brushFire.snapshot(),
    burntGrass: worldState.world.burntGrassSnapshot(),
    bodies: bodyRuntime.snapshot(),
    gameMinutes: gameSession.gameMinutes, day: gameSession.day, gameSpeed: gameSession.gameSpeed,
  });
}

const saveController = createSaveController({
  session: gameSession, playerMotion,
  get residenceSaveBarrier() { return gameSession.residenceSaveBarrier; },
  captureSnapshot: captureCurrentSnapshot,
  onSave: snapshot => gameSystems.onSave(snapshot),
  write: snapshot => saveQueue.write(snapshot),
  toast, logError: error => console.error('Could not save world', error),
});

function saveGame(notify: boolean, amendSnapshot?: (snapshot: SaveData) => void) {
  return saveController.saveGame(notify, amendSnapshot);
}

const restoreSavedWorld = createWorldRestore({
  get seed() { return worldState.seed; }, set seed(value) { worldState.seed = value; },
  get outfit() { return characterProfile.outfit; }, set outfit(value) { characterProfile.outfit = value; },
  get appearance() { return characterProfile.appearance; }, set appearance(value) { characterProfile.appearance = value; },
  get characterName() { return characterProfile.characterName; }, set characterName(value) { characterProfile.characterName = value; },
  get npcAppearanceSeed() { return characterProfile.npcAppearanceSeed; }, set npcAppearanceSeed(value) { characterProfile.npcAppearanceSeed = value; },
  get seededFounders() { return populationState.seededFounders; }, set seededFounders(value) { populationState.seededFounders = value; },
  get backpackEquipped() { return inventoryState.backpackEquipped; }, set backpackEquipped(value) { inventoryState.backpackEquipped = value; },
  get onboarding() { return gameSession.onboarding; }, set onboarding(value) { gameSession.onboarding = value; },
  get ironPickaxe() { return inventoryState.ironPickaxe; }, set ironPickaxe(value) { inventoryState.ironPickaxe = value; },
  get playerGeographic() { return actorState.playerGeographic; }, set playerGeographic(value) { actorState.playerGeographic = value; },
  get vehicleGeographic() { return actorState.vehicleGeographic; }, set vehicleGeographic(value) { actorState.vehicleGeographic = value; },
  get npcGeographic() { return actorState.npcGeographic; }, set npcGeographic(value) { actorState.npcGeographic = value; },
  get structureCollisionDirty() { return collisionCache.dirty; }, set structureCollisionDirty(value) { collisionCache.dirty = value; },
  scene, get world() { return worldState.world; }, get player() { return actorState.player; }, get npc() { return actorState.npc; }, vehicle,
  resources, mineralInventory, ingots, npcState, combat, needs, rest, tools, torch, handledStones,
  restoreBucket: load => { inventoryState.bucket.load = load ?? 'none'; refreshBucketPanel(); },
  restoreBrushFires: (fires, burntGrass) => {
    worldState.world.restoreBurntGrass(burntGrass ?? []);
    brushFire.restore(fires ?? []);
  },
  gameSession, buildings: constructionState.buildings, buildingRecords: constructionState.buildingRecords, structures: constructionState.structures, roads: constructionState.roads, surfacePaint: constructionState.surfacePaint, atlasState, roofState, divingState,
  playerMotion, vehicleMotion, waterLevel: WATER_LEVEL, surfaceSwimY: SURFACE_SWIM_Y,
  resetWorld, setBackpackVisible: visible => setAuthoredBackpackVisible(actorState.player, visible), resetWildlife,
  updateHeldStoneVisual, setGameSpeedInput: value => { (document.querySelector('#gameSpeed') as HTMLInputElement).value = String(value); },
  createBuilding, refreshDroppedStoneModels, refreshRoads, syncRoofControls: () => syncRoofControls(roofState),
  refreshConstruction, setJumpLabel, initializeServiceStation, initializeAutonomousNpc, initializeSecondSurvivor,
  initializeAdditionalWorkers, workerEntries, refreshResidenceMarkers, roverSurfaceAt, updateRoverVisual,
  updatePowerLines, rebaseWorld, onLoad: save => gameSystems.onLoad(save), startGame, saveGame, updateResources, updateObjective,
});

const loadController = createLoadController({
  get residenceSaveBarrier() { return gameSession.residenceSaveBarrier; },
  whenIdle: () => saveQueue.whenIdle(),
  read: () => readSaveRecord('primary'),
  markLoaded: save => saveQueue.markLoaded(save),
  restoreDive: save => diveRecovery.restore(save),
  backupLegacy: save => backupLegacySave(save, openDatabase),
  restoreWorld: restoreSavedWorld,
  toast, logError: error => console.error('Could not load world', error),
}, classicFixture);

function loadGame() { return loadController.loadGame(); }

if (import.meta.env.DEV) {
  installGameDebug(window, {
    context: gameContext, runtimeFrame, cameraGlobalPosition, residenceMarkers, waterEffects, footprints, effects,
    stationRuntime, renderer, foliageAlphaCoverage, animalModels, thrownStones, enemyProjectiles, roads: constructionState.roads, roadModels,
    buildingRecords: constructionState.buildingRecords, constructionStages, surfacePaint: constructionState.surfacePaint, powerLines, sun, moon, canvas,
    get npc() { return actorState.npc; }, get handTorch() { return actorState.handTorch; },
    get serviceStation() { return worldState.serviceStation; }, get removalTarget() { return removalSelection.selectedTarget; },
    stoneHandlingSnapshot, workerEntries, atlasPosition, spawnEnemy,
    bodySnapshot: bodyRuntime.inspect,
    boatSnapshot: boatRuntime.debug,
    wandererSnapshot: () => ({ ...nightWanderers.debug(), visuals: wandererView.debug() }),
  });
}

installPwaController({ session: gameSession, keys, move, releasePointerLock, saveGame, loadGame, toast });
