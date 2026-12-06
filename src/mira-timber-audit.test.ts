// Node is available to Vitest, but this project does not install its type declarations.
// @ts-ignore
import { readFileSync } from 'node:fs';
// @ts-ignore
import { createContext, Script } from 'node:vm';
import * as THREE from 'three';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { defaultAppearance } from './appearance';
import { isWandererId, newAutonomousNpc } from './systems/npc/workers';
import { createTaruRuntime } from './systems/npc/taru-runtime';
import { dampAngle } from './camera';
import { floorSurface, pieceBlocks, type StructuralPiece } from './construction';
import { emptyMinerals } from './economy';
import { buildingRadius } from './gameplay';
import { createPlayerMotionState } from './game/player-motion';
import { createCombatState } from './game/combat-state';
import { geographicBearing, geographicDistanceMeters, type GeographicPosition } from './geography';
import { chooseNpcActivity } from './systems/npc/taru';
import {
  geographicToPlanetPosition, nearestPlanetPosition, planetDistanceMeters, planetOffset,
  planetPositionToGeographic,
} from './planet';
import { PlanetaryRuntimeFrame } from './runtime-frame';
import { isSaveData, toolsFromSave, type SaveData } from './save';
import { backupLegacySave } from './systems/save/migrations/legacy-backups';
import { createDiveSessionRecovery } from './systems/save/dive-recovery';
import { createSaveWriteQueue, writePrimarySave } from './systems/save/write-queue';
import { captureSaveSnapshot } from './systems/save/snapshot';
import { createSaveController } from './systems/save/controller';
import { createLoadController } from './systems/save/load-controller';
import { createWorldRestore } from './systems/save/restore-world';
import { vacateDeadOwner } from './systems/ownership/residence-ownership';
import { createResidenceTransactions } from './systems/ownership/transactions';
import { createGatherRuntime } from './systems/interaction/gather';
import { createInventoryRuntime } from './systems/inventory/runtime';
import { createWorkerSurface } from './systems/npc/surface';
import { createConstructionLifecycle } from './systems/construction/lifecycle';
import { syncRoofControls } from './systems/construction/roof-controls';
import { restoreAtlasState } from './systems/atlas/state';
import { createRoofState } from './game/roof-state';
import { restoreRoofSettings } from './systems/save/migrations/roof';
import { projectGeographicPosition, worldDistance } from './systems/world/frame';
import { sampleRoverSurface } from './systems/vehicle/visual-runtime';
import { treeYield } from './tree-harvest';
import { World } from './world';
import type { ServiceStation } from './service-station';
import type { AnimalState } from './wildlife';
import { PACK_CAPACITY, STORAGE_CAPACITY, emptyStock, stockRoom } from './storage';
import { initialNeeds } from './survival';
import { createStorage, disposeStorageVisual } from './systems/storage/model';

// Exercise the actual, non-exported runtime functions without importing main.ts,
// which creates the browser renderer. Only browser IO, rendering and UI are stubbed.
const mainSource = readFileSync(new URL('./main.ts', import.meta.url), 'utf8');
const mainFile = ts.createSourceFile('main.ts', mainSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const runtimeNames = ['roverSurfaceAt', 'refreshConstruction', 'workerEntries', 'hostileWorkerInReach', 'captureCurrentSnapshot', 'saveGame', 'loadGame'];
const runtimeSource = runtimeNames.map(name => {
  const declaration = mainFile.statements.find(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === name);
  if (!declaration) throw new Error(`Missing production function ${name}`);
  return declaration.getText(mainFile);
}).join('\n');
const runtimeScript = new Script(ts.transpileModule(runtimeSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText);

function expectedYield(tree: THREE.Object3D) {
  const height = tree.userData.natureMature ? (tree.userData.vegetationFamily === 'conifer' ? 9 : 7)
    : tree.userData.natureYoung ? 5.4 : tree.userData.treeSpecies === 'pine' ? 5 : 4;
  return treeYield(height, tree.scale.x);
}

function selectTree(world: World, requiredRemainder?: 1 | 2) {
  const tree = world.group.children.find(object => {
    if (object.userData.resource !== 'wood') return false;
    const total = expectedYield(object);
    if (total < 7 || total % 3 === 0 || (requiredRemainder && total % 3 !== requiredRemainder)) return false;
    const location = world.resourceLocation(object);
    const player = { x: location.x - 0.7, z: location.z };
    const mira = { x: location.x + 0.7, z: location.z };
    return world.findNearest(player.x, player.z, 3.2) === object
      && world.findNearest(mira.x, mira.z, 40, 'wood') === object
      && !world.findNearestDeposit(player.x, player.z, 1);
  });
  if (!tree) throw new Error('No suitable deterministic tree in fixture');
  return tree;
}

function fixture(requiredRemainder?: 1 | 2) {
  const world = new World(1847, 1);
  const roofState = createRoofState();
  roofState.roofStyle = 'flat';
  const tree = selectTree(world, requiredRemainder);
  const location = { ...world.resourceLocation(tree) };
  const records = new Map<string, SaveData>();
  const primaryWrites: SaveData[] = [];
  const errors: string[] = [];
  const toastMessages: string[] = [];
  let releaseOpen: (() => void) | undefined;
  let openGate: Promise<void> | undefined;
  let failNextOpen = false;
  let abortNextTransaction = false;

  // An in-memory IndexedDB-shaped transaction; saves are committed asynchronously
  // and a delayed open can hold the production save queue.
  async function openDatabase() {
    if (openGate) await openGate;
    if (failNextOpen) { failNextOpen = false; throw new Error('Simulated storage failure'); }
    return {
      transaction() {
        const abort = abortNextTransaction;
        abortNextTransaction = false;
        let pending = 0;
        let aborted = false;
        const tx: any = {
          oncomplete: undefined,
          onerror: undefined,
          onabort: undefined,
          objectStore() {
            return {
              put(value: SaveData, key: string) {
                const copy = structuredClone(value);
                schedule(() => {
                  if (abort) { aborted = true; tx.onabort?.(); return; }
                  records.set(key, copy);
                  if (key === 'primary') primaryWrites.push(copy);
                });
              },
              get(key: string) {
                const request: any = { result: undefined, onsuccess: undefined };
                schedule(() => {
                  if (abort) { aborted = true; tx.onabort?.(); return; }
                  request.result = records.get(key);
                  request.onsuccess?.();
                });
                return request;
              },
            };
          },
        };
        function schedule(action: () => void) {
          pending++;
          queueMicrotask(() => {
            action();
            pending--;
            queueMicrotask(() => { if (pending === 0 && !aborted) tx.oncomplete?.(); });
          });
        }
        return tx;
      },
      close() {},
    };
  }

  const player = new THREE.Group();
  const playerMotion = createPlayerMotionState();
  const combat = createCombatState();
  combat.selectedWeapon = 'saw';
  const npc = new THREE.Group();
  const vehicle = new THREE.Group();
  const storage = createStorage();
  player.position.set(location.x - 0.7, world.heightAt(location.x - 0.7, location.z), location.z);
  npc.position.set(location.x + 0.7, world.heightAt(location.x + 0.7, location.z), location.z);
  vehicle.position.set(location.x + 30, world.heightAt(location.x + 30, location.z), location.z);
  storage.position.set(location.x + 8, world.heightAt(location.x + 8, location.z), location.z);
  storage.userData.building = 'storage';
  const geo = (object: THREE.Object3D) =>
    planetPositionToGeographic(object.position.x, object.position.z, object.position.y);
  const ctx: any = createContext({
    THREE, structuredClone, Promise, Math, world, player, npc, vehicle, playerMotion, combat,
    playerGeographic: geo(player), npcGeographic: geo(npc), vehicleGeographic: geo(vehicle),
    runtimeFrame: new PlanetaryRuntimeFrame(player.position),
    seed: 1847, outfit: 'ember', appearance: defaultAppearance(), characterName: 'Survivor',
    npcAppearanceSeed: 55764, wildlife: [], enemies: [],
    resources: { wood: 0, stone: 0, food: 3, water: 3 },
    mineralInventory: emptyMinerals(), ingots: { iron: 0, copper: 0, glass: 0 },
    ironPickaxe: false, tools: [], torch: { crafted: false, equipped: false, lit: false }, bucket: { load: 'none' },
    buildings: [storage],
    buildingRecords: [{ kind: 'storage', x: storage.position.x, z: storage.position.z, y: storage.position.y, rotation: 0 }],
    structures: [], roads: [], surfacePaint: [], roofState,
    atlasState: { explored: [], markers: [], zoom: 1, centerLatitude: 0, centerLongitude: 0, level: 'world' },
    npcState: { recruited: true, job: 'wood', carrying: null, carryingAmount: undefined }, autonomousNpcState: null, autonomousNpc: null, secondSurvivorState: null, secondSurvivor: null, population: [], pendingAdditionalWorkers: [], seededFounders: false,
    divingState: { diving: false, air: 30 }, WATER_LEVEL: -0.08, SURFACE_SWIM_Y: -0.26,
    needs: initialNeeds(), rest: { stillSeconds: 0, healingCredit: 0 }, serviceStation: null, backpackEquipped: true,
    handledStones: { hand: null, dropped: [] },
    onboarding: { mode: 'free', gathered: false, openedPack: false },
    gameStarted: true, driving: false, vehicleSpeed: 0, accelerateTouch: false, brakeTouch: false, buildMode: false,
    gatherHintTimer: 0, gatherHint: 'gather',
    structureCollisionDirty: false, roverSteeringYaw: 0,
    gameMinutes: 360, day: 1, gameSpeed: 2.2,
    saveQueue: null, residenceSaveBarrier: null,
    diveRecovery: null, sessionStorage: { getItem: () => null, removeItem: () => {} },
    openDatabase, backupLegacySave, captureSaveSnapshot, brushFire: { snapshot: () => [] }, bodyRuntime: { snapshot: () => [] },
    horseRiding: { savedPlayer: () => undefined },
    gameSystems: { onSave() {}, onLoad() {} },
    readSaveRecord: async (key: string) => records.get(key),
    isSaveData, toolsFromSave, isWandererId, vacateDeadOwner, defaultAppearance, emptyMinerals, buildingRadius, floorSurface, pieceBlocks,
    restoreAtlasState, restoreRoofSettings,
    syncRoofControls: () => syncRoofControls(ctx.roofState, ctx.document),
    PACK_CAPACITY, STORAGE_CAPACITY, emptyStock, stockRoom, initialNeeds,
    geographicBearing, geographicDistanceMeters, geographicToPlanetPosition, nearestPlanetPosition, projectGeographicPosition, worldDistance, sampleRoverSurface,
    planetDistanceMeters, planetOffset, planetPositionToGeographic, chooseNpcActivity, dampAngle,
    gameplayBlocked: () => false,
    effects: { burst() {} },
    setAuthoredBackpackVisible: (character: THREE.Group, visible: boolean) => {
      character.userData.backpackVisible = visible;
    },
    animateCharacter() {}, disposeCharacter() {}, updateResources() {}, updateObjective() {}, setJumpLabel() {},
    refreshRoads() {}, refreshPaintMarkers() {}, updatePowerLines() {}, rebaseWorld() {}, updateRoverVisual() {},
    refreshDroppedStoneModels() {}, updateHeldStoneVisual() {}, refreshResidenceMarkers() {}, refreshResidencePanel() {},
    initializeServiceStation(saved: unknown) { ctx.serviceStation = saved ? structuredClone(saved) : null; },
    initializeAutonomousNpc() {},
    initializeSecondSurvivor() {},
    initializeAdditionalWorkers() {},
    constructionStages: { hiddenPieceIds: () => new Set() },
    constructionRenderer: { setHiddenPieceIds() {}, refresh() {} },
    scene: { add() {} },
    document: { querySelector: () => ({ value: '', checked: false }) },
    toast: (message: string) => toastMessages.push(message),
    console: { error: (...args: unknown[]) => errors.push(args.map(String).join(' ')) },
  });
  ctx.worldState = {
    get seed() { return ctx.seed; },
    set seed(value: number) { ctx.seed = value; },
    get world() { return ctx.world; },
    set world(value: World) { ctx.world = value; },
    get serviceStation() { return ctx.serviceStation; },
    set serviceStation(value: ServiceStation | null) { ctx.serviceStation = value; },
    get wildlife() { return ctx.wildlife; },
    set wildlife(value: AnimalState[]) { ctx.wildlife = value; },
  };
  ctx.actorState = {
    get player() { return ctx.player; },
    set player(value: THREE.Group) { ctx.player = value; },
    get npc() { return ctx.npc; },
    set npc(value: THREE.Group) { ctx.npc = value; },
    get playerGeographic() { return ctx.playerGeographic; },
    set playerGeographic(value: GeographicPosition) { ctx.playerGeographic = value; },
    get vehicleGeographic() { return ctx.vehicleGeographic; },
    set vehicleGeographic(value: GeographicPosition) { ctx.vehicleGeographic = value; },
    get npcGeographic() { return ctx.npcGeographic; },
    set npcGeographic(value: GeographicPosition) { ctx.npcGeographic = value; },
  };
  ctx.constructionState = {
    buildings: ctx.buildings,
    buildingRecords: ctx.buildingRecords,
    structures: ctx.structures,
    roads: ctx.roads,
    surfacePaint: ctx.surfacePaint,
    paintHistory: ctx.paintHistory,
  };
  ctx.populationState = {
    get autonomousNpcState() { return ctx.autonomousNpcState; },
    get secondSurvivorState() { return ctx.secondSurvivorState; },
    get pendingAdditionalWorkers() { return ctx.pendingAdditionalWorkers; },
    get seededFounders() { return ctx.seededFounders; },
  };
  ctx.inventoryState = {
    resources: ctx.resources, mineralInventory: ctx.mineralInventory, ingots: ctx.ingots,
    tools: ctx.tools, torch: ctx.torch, bucket: ctx.bucket, handledStones: ctx.handledStones,
    get backpackEquipped() { return ctx.backpackEquipped; },
    set backpackEquipped(value: boolean) { ctx.backpackEquipped = value; },
    get ironPickaxe() { return ctx.ironPickaxe; },
    set ironPickaxe(value: boolean) { ctx.ironPickaxe = value; },
  };
  const inventoryRuntime = createInventoryRuntime({
    inventory: ctx.inventoryState, combat: ctx.combat,
    get serviceStation() { return ctx.serviceStation; },
    retryPendingRoofs() {}, updateWeaponControl() {}, refreshPackInventory() {},
    refreshEquipmentPanel() {}, updateNeedsUi() {}, storagePanel: { refresh() {} },
    toast: message => ctx.toast(message),
  });
  Object.assign(ctx, {
    currentPack: inventoryRuntime.currentPack, stationPartLoad: inventoryRuntime.stationPartLoad,
    packTotal: inventoryRuntime.packTotal, packRoom: inventoryRuntime.packRoom, packCanCollect: inventoryRuntime.packCanCollect,
  });
  ctx.characterProfile = {
    get outfit() { return ctx.outfit; },
    get appearance() { return ctx.appearance; },
    get characterName() { return ctx.characterName; },
    get npcAppearanceSeed() { return ctx.npcAppearanceSeed; },
  };
  ctx.gameSession = {
    get onboarding() { return ctx.onboarding; },
    set onboarding(value) { ctx.onboarding = value; },
    get gameStarted() { return ctx.gameStarted; },
    set gameStarted(value: boolean) { ctx.gameStarted = value; },
    get gameMinutes() { return ctx.gameMinutes; },
    set gameMinutes(value: number) { ctx.gameMinutes = value; },
    get day() { return ctx.day; },
    set day(value: number) { ctx.day = value; },
    get gameSpeed() { return ctx.gameSpeed; },
    set gameSpeed(value: number) { ctx.gameSpeed = value; },
  };
  ctx.vehicleMotion = {
    get driving() { return ctx.driving; },
    set driving(value: boolean) { ctx.driving = value; },
    get vehicleSpeed() { return ctx.vehicleSpeed; },
    set vehicleSpeed(value: number) { ctx.vehicleSpeed = value; },
    get roverSteeringYaw() { return ctx.roverSteeringYaw; },
    set roverSteeringYaw(value: number) { ctx.roverSteeringYaw = value; },
    get accelerateTouch() { return ctx.accelerateTouch; },
    set accelerateTouch(value: boolean) { ctx.accelerateTouch = value; },
    get brakeTouch() { return ctx.brakeTouch; },
    set brakeTouch(value: boolean) { ctx.brakeTouch = value; },
  };
  ctx.createBuilding = (kind: string) => {
    // Restore now populates real stock instance batches immediately; an empty
    // Group is not a valid Storage model. Keep the production visual contract.
    if (kind === 'storage') return createStorage();
    const building = new THREE.Group();
    building.userData.building = kind;
    return building;
  };
  ctx.resetWildlife = (animals: unknown[]) => { ctx.wildlife = animals; };
  ctx.resetWorld = () => {
    ctx.buildings.forEach((building: THREE.Group) => {
      if (building.userData.building === 'storage') disposeStorageVisual(building);
    });
    ctx.world.dispose();
    ctx.world = new World(ctx.seed, 1);
    ctx.player = new THREE.Group();
    ctx.npc = new THREE.Group();
    ctx.vehicle = new THREE.Group();
    ctx.buildings.length = 0;
    ctx.buildingRecords.length = 0;
    ctx.structures.length = 0;
    ctx.roads.length = 0;
    ctx.surfacePaint.length = 0;
    ctx.roofState.pendingRoofs.clear();
    ctx.seededFounders = false;
    ctx.tools.length = 0;
    ctx.handledStones.hand = null;
    ctx.handledStones.dropped.length = 0;
    ctx.backpackEquipped = true;
    Object.assign(ctx.needs, initialNeeds());
    Object.assign(ctx.rest, { stillSeconds: 0, healingCredit: 0 });
    ctx.serviceStation = null;
    Object.assign(ctx.resources, { wood: 0, stone: 0, food: 3, water: 3 });
    Object.assign(ctx.npcState, { recruited: false, job: 'idle', carrying: null, carryingAmount: undefined });
    ctx.gameStarted = false;
  };
  ctx.startGame = () => {
    ctx.gameStarted = true;
    ctx.runtimeFrame = new PlanetaryRuntimeFrame(ctx.player.position);
  };
  ctx.saveQueue = createSaveWriteQueue(snapshot => writePrimarySave(snapshot, ctx.openDatabase));
  ctx.diveRecovery = createDiveSessionRecovery({
    get gameStarted() { return ctx.gameStarted; },
    get divingState() { return ctx.divingState; },
    get health() { return ctx.combat.health; },
    storage: () => ctx.sessionStorage,
    fingerprints: () => ctx.saveQueue.diveRecoveryFingerprints(),
    toast: message => ctx.toast(message),
  });
  runtimeScript.runInContext(ctx);
  ctx.saveController = createSaveController({
    session: ctx.gameSession, playerMotion: ctx.playerMotion,
    get residenceSaveBarrier() { return ctx.residenceSaveBarrier; },
    captureSnapshot: () => ctx.captureCurrentSnapshot(),
    onSave: snapshot => ctx.gameSystems.onSave(snapshot),
    write: snapshot => ctx.saveQueue.write(snapshot),
    toast: message => ctx.toast(message),
    logError: error => ctx.console.error('Could not save world', error),
  });
  ctx.waterLevel = ctx.WATER_LEVEL;
  ctx.surfaceSwimY = ctx.SURFACE_SWIM_Y;
  ctx.setBackpackVisible = (visible: boolean) => ctx.setAuthoredBackpackVisible(ctx.player, visible);
  ctx.setGameSpeedInput = (value: number) => { ctx.document.querySelector('#gameSpeed').value = String(value); };
  ctx.onLoad = (save: SaveData) => ctx.gameSystems.onLoad(save);
  ctx.restoreSavedWorld = createWorldRestore(ctx);
  ctx.loadController = createLoadController({
    get residenceSaveBarrier() { return ctx.residenceSaveBarrier; },
    whenIdle: () => ctx.saveQueue.whenIdle(),
    read: () => ctx.readSaveRecord('primary'),
    markLoaded: save => ctx.saveQueue.markLoaded(save),
    restoreDive: save => ctx.diveRecovery.restore(save),
    backupLegacy: save => backupLegacySave(save, ctx.openDatabase),
    restoreWorld: save => ctx.restoreSavedWorld(save),
    toast: message => ctx.toast(message),
    logError: error => ctx.console.error('Could not load world', error),
  }, true);
  Object.assign(ctx, createWorkerSurface({
    get world() { return ctx.world; },
    get structures() { return ctx.structures; },
  }));
  ctx.constructionLifecycle = createConstructionLifecycle({
    invalidateCollision: () => { ctx.structureCollisionDirty = true; },
    constructionStages: ctx.constructionStages,
    constructionRenderer: ctx.constructionRenderer,
    structures: ctx.structures,
    surfacePaint: ctx.surfacePaint,
    roadModels: new Map(),
    refreshDroppedStoneModels: force => ctx.refreshDroppedStoneModels(force),
    workerEntries: () => ctx.workerEntries(),
    placeWorkerOnSurface: (actor, state) => ctx.placeWorkerOnSurface(actor, state),
    refreshResidenceMarkers: () => ctx.refreshResidenceMarkers(),
  });
  Object.assign(ctx, createGatherRuntime({
    get world() { return ctx.world; },
    get player() { return ctx.player; },
    get playerGeographic() { return ctx.playerGeographic; },
    get enemies() { return ctx.enemies; },
    get wildlife() { return ctx.wildlife; },
    get tools() { return ctx.tools; },
    get selectedWeapon() { return ctx.combat.selectedWeapon; },
    get resources() { return ctx.resources; },
    get mineralInventory() { return ctx.mineralInventory; },
    get ironPickaxe() { return ctx.ironPickaxe; },
    get onboarding() { return ctx.onboarding; },
    get effects() { return ctx.effects; },
    actionA: { querySelector: () => ({ textContent: '' }), getAttribute: () => null, setAttribute() {} },
    get gameStarted() { return ctx.gameStarted; },
    get driving() { return ctx.driving; },
    get buildMode() { return ctx.buildMode; },
    get climbing() { return Boolean(ctx.playerMotion.climbing); },
    get prone() { return ctx.playerMotion.prone; },
    get proneBlend() { return ctx.playerMotion.proneBlend; },
    get gatherHintTimer() { return ctx.gatherHintTimer; },
    set gatherHintTimer(value) { ctx.gatherHintTimer = value; },
    get gatherHint() { return ctx.gatherHint; },
    set gatherHint(value) { ctx.gatherHint = value; },
    get attackCooldown() { return ctx.combat.attackCooldown; },
    set attackCooldown(value) { ctx.combat.attackCooldown = value; },
    get animationAction() { return ctx.combat.animationAction; },
    set animationAction(value) { ctx.combat.animationAction = value; },
    get animationActionTime() { return ctx.combat.animationActionTime; },
    set animationActionTime(value) { ctx.combat.animationActionTime = value; },
    get stones() { return ctx.combat.stones; },
    set stones(value) { ctx.combat.stones = value; },
    gameplayBlocked: () => ctx.gameplayBlocked(),
    hostileWorkerInReach: () => ctx.hostileWorkerInReach(),
    worldDistance: (a, b) => ctx.worldDistance(a, b),
    meleeAttack: () => ctx.meleeAttack(),
    axeConstructionInReach: () => false,
    packCanCollect: amount => ctx.packCanCollect(amount),
    updateResources: () => ctx.updateResources(),
    updateObjective: () => ctx.updateObjective(),
    saveGame: notify => ctx.saveGame(notify),
    toast: message => ctx.toast(message),
  }));
  Object.assign(ctx, createResidenceTransactions({
    get structures() { return ctx.structures; },
    get saveBarrier() { return ctx.residenceSaveBarrier; },
    set saveBarrier(value) { ctx.residenceSaveBarrier = value; },
    refreshPanel: () => ctx.refreshResidencePanel(),
    refreshMarkers: () => ctx.refreshResidenceMarkers(),
    saveGame: (notify, amendSnapshot) => ctx.saveGame(notify, amendSnapshot),
    toast: message => ctx.toast(message),
  }));
  Object.assign(ctx, createTaruRuntime({
    get world() { return ctx.world; },
    get npc() { return ctx.npc; },
    get npcState() { return ctx.npcState; },
    get npcGeographic() { return ctx.npcGeographic; },
    set npcGeographic(value) { ctx.npcGeographic = value; },
    get buildings() { return ctx.buildings; },
    get buildingRecords() { return ctx.buildingRecords; },
    get structures() { return ctx.structures; },
    get serviceStation() { return ctx.serviceStation; },
    get enemies() { return ctx.enemies; },
    get runtimeFrame() { return ctx.runtimeFrame; },
    wildlifeCollision: { moveBody: request => ({ pose: request.to,
      travelledM: Math.hypot(request.to.position.x - request.body.pose.position.x, request.to.position.z - request.body.pose.position.z),
      status: 'clear' }) },
    reportCollisionUnavailable: reason => { throw new Error(reason); },
    worldDistance: (a, b) => ctx.worldDistance(a, b),
    updateResources: () => ctx.updateResources(),
    updateObjective: () => ctx.updateObjective(),
    saveGame: notify => ctx.saveGame(notify),
    animateCharacter: (...args) => ctx.animateCharacter(...args),
  }));

  return {
    ctx, tree, location, records, primaryWrites, errors, toastMessages,
    holdSaves() { openGate = new Promise<void>(resolve => { releaseOpen = resolve; }); },
    releaseSaves() { releaseOpen?.(); openGate = undefined; },
    failNextSave() { failNextOpen = true; },
    abortNextSave() { abortNextTransaction = true; },
    abortNextBackup() { abortNextTransaction = true; },
    dispose() {
      ctx.buildings.forEach((building: THREE.Group) => {
        if (building.userData.building === 'storage') disposeStorageVisual(building);
      });
      ctx.world.dispose();
    },
  };
}

function playerWork(ctx: any) {
  // Represents waiting for the real 0.75-second input cooldown, without running a renderer.
  ctx.combat.attackCooldown = 0;
  ctx.gather();
}

function movePlayer(ctx: any, x: number, z: number) {
  ctx.player.position.set(x, ctx.world.heightAt(x, z), z);
  ctx.playerGeographic = planetPositionToGeographic(x, z, ctx.player.position.y);
  ctx.runtimeFrame = new PlanetaryRuntimeFrame(ctx.player.position);
  ctx.world.updateChunks(x, z, true);
}

function deliver(ctx: any) {
  for (let i = 0; i < 500 && ctx.npcState.carrying; i++) ctx.updateNpc(1 / 30);
  expect(ctx.npcState.carrying).toBeNull();
}

describe('Mira timber conservation audit', () => {
  it('restores into the reset world before persisting a deceased owner vacancy', async () => {
    const f = fixture();
    const { ctx } = f;
    try {
      const owner = newAutonomousNpc(1847, 0, 0);
      owner.health = 0;
      ctx.autonomousNpcState = owner;
      ctx.population.push({ state: owner, actor: new THREE.Group(), runtime: {} });
      ctx.structures.push({ id: 'owned-floor', kind: 'floor', x: 0, z: 0, y: 2, level: 0, rotation: 0, open: false, owner: 'aino' });
      expect(await ctx.saveGame(false)).toBe(true);

      const previousWorld = ctx.world;
      const previousPlayer = ctx.player;
      const reset = ctx.resetWorld;
      const start = ctx.startGame;
      const events: string[] = [];
      ctx.resetWorld = () => { events.push('reset'); reset(); ctx.population.length = 0; };
      ctx.initializeAutonomousNpc = (saved: typeof owner) => {
        events.push('people');
        ctx.autonomousNpcState = structuredClone(saved);
        ctx.population.push({ state: ctx.autonomousNpcState, actor: new THREE.Group(), runtime: {} });
      };
      ctx.rebaseWorld = () => { events.push('rebase'); };
      ctx.gameSystems.onLoad = () => {
        events.push('onLoad');
        expect(ctx.world).not.toBe(previousWorld);
        expect(ctx.player).not.toBe(previousPlayer);
        expect(ctx.structures[0].owner).toBe('vacant');
      };
      ctx.startGame = () => { events.push('start'); start(); };

      expect(await ctx.loadGame()).toBe(true);
      await ctx.saveQueue.whenIdle();
      expect(events).toEqual(['reset', 'people', 'rebase', 'onLoad', 'start']);
      expect(f.primaryWrites.at(-1)?.structures?.[0].owner).toBe('vacant');
      expect(isSaveData(f.primaryWrites.at(-1))).toBe(true);
      expect(f.errors).toEqual([]);
    } finally { f.dispose(); }
  });

  it('resettles a stationary worker when their supporting floor is removed', () => {
    const f = fixture();
    const { ctx, location } = f;
    try {
      const ground = ctx.world.heightAt(location.x, location.z);
      const state = { id: 'aino', x: location.x, y: ground + 2.18, z: location.z };
      const actor = new THREE.Group();
      actor.position.set(state.x, state.y, state.z);
      ctx.population.push({ actor, state });
      ctx.structures.push({ id: 'raised-floor', kind: 'floor', x: state.x, y: ground + 2, z: state.z, level: 1, rotation: 0 });
      ctx.refreshConstruction();
      expect(actor.position.y).toBeCloseTo(ground + 2.18);
      ctx.structures.splice(0, 1);
      ctx.refreshConstruction();
      expect(actor.position.y).toBeCloseTo(ground);
      expect(state.y).toBeCloseTo(ground);
    } finally { f.dispose(); }
  });

  describe('residential save transactions', () => {
    function prepare(f: ReturnType<typeof fixture>) {
      const { ctx } = f;
      const aino = newAutonomousNpc(1847, 0, 0);
      ctx.autonomousNpcState = aino;
      ctx.population.push({ state: aino, actor: new THREE.Group(), runtime: {} });
      const floor: StructuralPiece = { id: 'home-floor', kind: 'floor', x: 0, z: 0, y: 2, level: 0, rotation: 0, open: false };
      ctx.structures.push(floor);
      const person = {
        recipient: { ...aino, trust: 70 }, actor: ctx.population[0].actor, name: 'Aino',
        setTrust: (value: number) => { aino.trust = value; },
      };
      return { floor, aino, person, proposed: [{ ...floor, owner: 'aino' }] };
    }

    it('does not expose a failed gift or persist it through a later save', async () => {
      const f = fixture();
      try {
        const { floor, aino, person, proposed } = prepare(f);
        expect(await f.ctx.saveGame(false)).toBe(true);
        f.failNextSave();
        expect(await f.ctx.saveResidenceChange(proposed, person)).toBe(false);
        expect(floor).not.toHaveProperty('owner');
        expect(aino.trust).toBeUndefined();
        expect(f.errors.some(message => message.includes('Simulated storage failure'))).toBe(true);
        expect(await f.ctx.saveGame(false)).toBe(true);
        expect(f.records.get('primary')?.structures?.[0].owner).toBeUndefined();
        expect(f.records.get('primary')?.autonomousNpc?.trust).toBeUndefined();
      } finally { f.dispose(); }
    });

    it('queues concurrent saves until a successful gift has been applied to live state', async () => {
      const f = fixture();
      try {
        const { floor, aino, person, proposed } = prepare(f);
        f.holdSaves();
        const change = f.ctx.saveResidenceChange(proposed, person);
        const concurrent = f.ctx.saveGame(false);
        await Promise.resolve();
        expect(floor).not.toHaveProperty('owner');
        expect(aino.trust).toBeUndefined();
        expect(f.primaryWrites).toHaveLength(0);
        f.releaseSaves();
        expect(await change).toBe(true);
        expect(await concurrent).toBe(true);
        expect(floor.owner).toBe('aino');
        expect(aino.trust).toBe(70);
        expect(f.primaryWrites).toHaveLength(2);
        for (const snapshot of f.primaryWrites) {
          expect(snapshot.structures?.[0].owner).toBe('aino');
          expect(snapshot.autonomousNpc?.trust).toBe(70);
          expect(isSaveData(snapshot)).toBe(true);
        }
      } finally { f.releaseSaves(); f.dispose(); }
    });

    it('lets a concurrent save retain the old owner and trust when the gift write fails', async () => {
      const f = fixture();
      try {
        const { floor, aino, person, proposed } = prepare(f);
        f.holdSaves();
        f.failNextSave();
        const change = f.ctx.saveResidenceChange(proposed, person);
        const concurrent = f.ctx.saveGame(false);
        await Promise.resolve();
        expect(f.primaryWrites).toHaveLength(0);
        f.releaseSaves();
        expect(await change).toBe(false);
        expect(await concurrent).toBe(true);
        expect(floor.owner).toBeUndefined();
        expect(aino.trust).toBeUndefined();
        expect(f.primaryWrites).toHaveLength(1);
        expect(f.primaryWrites[0].structures?.[0].owner).toBeUndefined();
        expect(f.primaryWrites[0].autonomousNpc?.trust).toBeUndefined();
        expect(isSaveData(f.primaryWrites[0])).toBe(true);
      } finally { f.releaseSaves(); f.dispose(); }
    });
  });

  it('blocks full-pack log and loose-stone collection before depleting the world', async () => {
    const f = fixture();
    const { ctx, tree } = f;
    try {
      ctx.npcState.job = 'idle';
      for (let i = 0; i < 3; i++) playerWork(ctx);
      ctx.world.animate(0, 0, 1.6);
      playerWork(ctx);
      playerWork(ctx);
      const logs = structuredClone(ctx.world.treeHarvestState(tree));
      ctx.resources.wood = PACK_CAPACITY - 6;
      playerWork(ctx);
      expect(ctx.world.treeHarvestState(tree)).toEqual(logs);
      expect(ctx.resources.wood).toBe(PACK_CAPACITY - 6);
      expect(f.toastMessages.at(-1)).toContain('Pack full');
      ctx.resources.wood -= 3;
      playerWork(ctx);
      expect(ctx.world.treeHarvestState(tree).remaining).toBe(logs.remaining - 3);

      const stone = ctx.world.group.children.find((object: THREE.Object3D) => object.userData.resource === 'stone');
      expect(stone).toBeDefined();
      const location = ctx.world.resourceLocation(stone);
      movePlayer(ctx, location.x, location.z);
      ctx.tools.push('pickaxe');
      ctx.combat.selectedWeapon = 'pickaxe';
      const depleted = ctx.world.depletedSnapshot();
      ctx.resources.wood = PACK_CAPACITY - 6 - 7;
      playerWork(ctx);
      expect(ctx.world.depletedSnapshot()).toEqual(depleted);
      expect(ctx.resources.stone).toBe(0);
      expect(ctx.combat.stones).toBe(0);
      ctx.resources.wood--;
      playerWork(ctx);
      expect(ctx.resources.stone).toBe(4);
      expect(ctx.combat.stones).toBe(4);
      expect(stockRoom(ctx.currentPack(), PACK_CAPACITY)).toBe(0);
      await ctx.saveQueue.whenIdle();
      expect(f.errors).toEqual([]);
    } finally { f.dispose(); }
  });

  it('keeps Taru carrying when Storage is full, then deposits the exact bundle after reload', async () => {
    const f = fixture();
    const { ctx } = f;
    try {
      const storage = ctx.buildingRecords[0];
      storage.contents = { ...emptyStock(), wood: STORAGE_CAPACITY };
      ctx.npcState.carrying = 'wood';
      ctx.npcState.carryingAmount = 3;
      ctx.updateNpc(1);
      expect(ctx.npcState).toMatchObject({ carrying: 'wood', carryingAmount: 3 });
      expect(storage.contents.wood).toBe(STORAGE_CAPACITY);
      expect(await ctx.saveGame(false)).toBe(true);
      expect(await ctx.loadGame()).toBe(true);
      expect(ctx.npcState.carryingAmount).toBe(3);
      ctx.buildingRecords[0].contents.wood -= 3;
      deliver(ctx);
      expect(ctx.buildingRecords[0].contents.wood).toBe(STORAGE_CAPACITY);
      expect(ctx.resources.wood).toBe(0);
      expect(await ctx.saveGame(false)).toBe(true);
      expect(await ctx.loadGame()).toBe(true);
      expect(ctx.buildingRecords[0].contents.wood).toBe(STORAGE_CAPACITY);
      expect(ctx.npcState.carrying).toBeNull();
      expect(f.errors).toEqual([]);
    } finally { f.dispose(); }
  });
  it('interleaves Mira and the player, streams a partial tree, and reloads while carrying', async () => {
    const f = fixture();
    const { ctx, location, tree } = f;
    const id = tree.userData.resourceId as string;
    try {
      f.holdSaves();
      ctx.updateNpc(1 / 30);
      expect(ctx.world.treeHarvestState(tree)).toEqual({ phase: 'standing', progress: 1 });
      const miraPosition = ctx.npc.position.clone();
      movePlayer(ctx, location.x + 150, location.z + 150);
      expect(ctx.world.workTree(tree, true, location)).toBeUndefined();
      ctx.updateNpc(0.8);
      expect(ctx.world.treeHarvestSnapshot()[id]).toEqual({ phase: 'standing', progress: 1 });
      expect(ctx.npc.position.x).toBeCloseTo(miraPosition.x);
      expect(ctx.npc.position.z).toBeCloseTo(miraPosition.z);
      expect(ctx.npcState.carrying).toBeNull();
      ctx.npcState.job = 'idle';
      movePlayer(ctx, location.x - 0.7, location.z);
      let restoredTree = ctx.world.group.children.find((object: THREE.Object3D) => object.userData.resourceId === id);
      expect(restoredTree).toBeDefined();
      expect(ctx.world.treeHarvestState(restoredTree)).toEqual({ phase: 'standing', progress: 1 });

      playerWork(ctx);
      playerWork(ctx);
      const fallen = ctx.world.treeHarvestState(restoredTree);
      expect(fallen.phase).toBe('fallen');
      const total = fallen.total as number;
      expect(total).toBe(expectedYield(restoredTree));
      ctx.world.animate(0, 0, 1.6);
      playerWork(ctx);
      expect(ctx.world.treeHarvestState(restoredTree)).toMatchObject({ phase: 'fallen', progress: 1, total });
      movePlayer(ctx, location.x + 150, location.z + 150);
      movePlayer(ctx, location.x - 0.7, location.z);
      restoredTree = ctx.world.group.children.find((object: THREE.Object3D) => object.userData.resourceId === id);
      expect(ctx.world.treeHarvestState(restoredTree)).toMatchObject({ phase: 'fallen', progress: 1, total });
      playerWork(ctx);
      const remainder = total % 3;
      while (ctx.world.treeHarvestState(restoredTree).remaining > remainder + 3) playerWork(ctx);
      expect(ctx.resources.wood + ctx.world.treeHarvestState(restoredTree).remaining).toBe(total);

      ctx.npcState.job = 'wood';
      ctx.updateNpc(0.8);
      expect(ctx.npcState).toMatchObject({ carrying: 'wood', carryingAmount: 3 });
      expect(ctx.world.treeHarvestState(restoredTree)).toMatchObject({ phase: 'logs', remaining: remainder });
      expect(ctx.resources.wood + ctx.npcState.carryingAmount + remainder).toBe(total);

      movePlayer(ctx, location.x + 150, location.z + 150);
      ctx.backpackEquipped = false;
      const saving = ctx.saveGame(false);
      await Promise.resolve();
      expect(f.primaryWrites).toHaveLength(0);
      f.releaseSaves();
      expect(await saving).toBe(true);
      const saved = f.records.get('primary')!;
      expect(isSaveData(saved)).toBe(true);
      expect(saved.backpackEquipped).toBe(false);
      expect(saved.npcState).toMatchObject({ carrying: 'wood', carryingAmount: 3 });
      expect(saved.treeHarvest?.[id]).toMatchObject({ phase: 'logs', total, remaining: remainder });
      expect(f.primaryWrites[0].treeHarvest?.[id]).toEqual({ phase: 'standing', progress: 1 });
      for (const snapshot of f.primaryWrites) {
        expect(isSaveData(snapshot)).toBe(true);
        const state = snapshot.treeHarvest?.[id];
        if (state?.phase !== 'logs') continue;
        const carried = snapshot.npcState?.carrying === 'wood' ? snapshot.npcState.carryingAmount ?? 0 : 0;
        expect(snapshot.resources.wood + carried + state.remaining).toBe(total);
      }
      expect(await ctx.loadGame()).toBe(true);
      expect(ctx.backpackEquipped).toBe(false);
      expect(ctx.player.userData.backpackVisible).toBe(false);
      expect(ctx.npcState).toMatchObject({ carrying: 'wood', carryingAmount: 3 });
      expect(ctx.world.treeHarvestSnapshot()[id]).toMatchObject({ phase: 'logs', remaining: remainder });

      movePlayer(ctx, location.x - 0.7, location.z);
      playerWork(ctx);
      expect(ctx.world.depletedSnapshot()).toContain(id);
      expect(ctx.resources.wood + ctx.npcState.carryingAmount).toBe(total);
      deliver(ctx);
      expect(ctx.buildingRecords[0].contents.wood).toBe(3);
      expect(ctx.resources.wood + ctx.buildingRecords[0].contents.wood).toBe(total);
      await ctx.saveQueue.whenIdle();
      expect(isSaveData(f.records.get('primary'))).toBe(true);
      expect(await ctx.loadGame()).toBe(true);
      expect(ctx.resources.wood + ctx.buildingRecords[0].contents.wood).toBe(total);
      expect(ctx.npcState.carrying).toBeNull();
      movePlayer(ctx, location.x - 0.7, location.z);
      expect(ctx.world.group.children.some((object: THREE.Object3D) => object.userData.resourceId === id)).toBe(false);
      expect(f.errors).toEqual([]);
    } finally {
      f.releaseSaves();
      f.dispose();
    }
  });

  it.each([1, 2] as const)('delivers the exact final %i-unit bundle after reloading', async expectedRemainder => {
    const f = fixture(expectedRemainder);
    const { ctx, location, tree } = f;
    const id = tree.userData.resourceId as string;
    try {
      ctx.npcState.job = 'idle';
      for (let i = 0; i < 3; i++) playerWork(ctx);
      const total = ctx.world.treeHarvestState(tree).total as number;
      ctx.world.animate(0, 0, 1.6);
      playerWork(ctx);
      playerWork(ctx);
      while (ctx.world.treeHarvestState(tree).remaining > 3) playerWork(ctx);
      const remaining = ctx.world.treeHarvestState(tree).remaining as number;
      expect(remaining).toBe(total % 3);
      expect(remaining).toBe(expectedRemainder);

      ctx.npcState.job = 'wood';
      ctx.updateNpc(1 / 30);
      expect(ctx.npcState).toMatchObject({ carrying: 'wood', carryingAmount: remaining });
      expect(ctx.world.depletedSnapshot()).toContain(id);
      expect(ctx.resources.wood + remaining).toBe(total);
      expect(await ctx.saveGame(false)).toBe(true);
      expect(await ctx.loadGame()).toBe(true);
      expect(ctx.npcState).toMatchObject({ carrying: 'wood', carryingAmount: remaining });
      deliver(ctx);
      expect(ctx.buildingRecords[0].contents.wood).toBe(remaining);
      expect(ctx.resources.wood + ctx.buildingRecords[0].contents.wood).toBe(total);
      expect(await ctx.saveGame(false)).toBe(true);
      expect(await ctx.loadGame()).toBe(true);
      expect(ctx.resources.wood + ctx.buildingRecords[0].contents.wood).toBe(total);
      expect(ctx.npcState.carrying).toBeNull();
      movePlayer(ctx, location.x + 150, location.z);
      movePlayer(ctx, location.x - 0.7, location.z);
      expect(ctx.world.group.children.some((object: THREE.Object3D) => object.userData.resourceId === id)).toBe(false);
      expect(f.errors).toEqual([]);
    } finally {
      f.dispose();
    }
  });

  it('migrates a legacy carried bundle without restoring its depleted tree', async () => {
    const f = fixture();
    const { ctx, location, tree } = f;
    const id = tree.userData.resourceId as string;
    try {
      // The old gather path removed the whole tree and assigned a fixed three-unit load.
      expect(ctx.world.gatherNearest(location.x, location.z, 0.1, 'wood')).toMatchObject({ resource: 'wood' });
      ctx.npcState.carrying = 'wood';
      ctx.npcState.carryingAmount = 3;
      ctx.resources.wood = 2;
      expect(await ctx.saveGame(false)).toBe(true);
      const legacy: any = structuredClone(f.records.get('primary'));
      legacy.version = 12;
      legacy.selectedWeapon = 'fists';
      delete legacy.treeHarvest;
      delete legacy.npcState.carryingAmount;
      delete legacy.backpackEquipped;
      delete legacy.axeRequiresCrafting;
      expect(isSaveData(legacy)).toBe(true);
      f.records.set('primary', legacy);

      expect(await ctx.loadGame()).toBe(true);
      expect(ctx.backpackEquipped).toBe(true);
      expect(ctx.player.userData.backpackVisible).toBe(true);
      expect(f.records.get('pre-timber-backup')).toEqual(legacy);
      expect(f.records.get('pre-equipment-backup')).toEqual(legacy);
      expect(ctx.npcState).toMatchObject({ carrying: 'wood', carryingAmount: 3 });
      expect(ctx.world.depletedSnapshot()).toContain(id);
      deliver(ctx);
      expect(ctx.resources.wood).toBe(2);
      expect(ctx.buildingRecords[0].contents.wood).toBe(3);
      expect(await ctx.saveGame(false)).toBe(true);
      const migrated = f.records.get('primary')!;
      expect(migrated.version).toBe(13);
      expect(isSaveData(migrated)).toBe(true);
      expect(await ctx.loadGame()).toBe(true);
      expect(ctx.resources.wood).toBe(2);
      expect(ctx.buildingRecords[0].contents.wood).toBe(3);
      expect(ctx.npcState.carrying).toBeNull();
      expect(ctx.world.depletedSnapshot()).toContain(id);
      expect(f.errors).toEqual([]);
    } finally {
      f.dispose();
    }
  });

  it('continues loading a current save before queued microtasks when no backup is needed', async () => {
    const f = fixture();
    const { ctx } = f;
    try {
      expect(await ctx.saveGame(false)).toBe(true);
      const previousWorld = ctx.world;
      let worldAfterRecovery: World | undefined;
      ctx.sessionStorage.removeItem = () => queueMicrotask(() => { worldAfterRecovery = ctx.world; });

      expect(await ctx.loadGame()).toBe(true);

      expect(ctx.world).not.toBe(previousWorld);
      expect(worldAfterRecovery).toBe(ctx.world);
      expect([...f.records.keys()]).toEqual(['primary']);
      expect(f.errors).toEqual([]);
    } finally {
      f.dispose();
    }
  });

  it.each([
    { name: 'equipment open', legacyAxe: true, fault: 'open', message: 'Simulated storage failure' },
    { name: 'equipment abort', legacyAxe: true, fault: 'abort', message: 'Equipment backup transaction aborted' },
    { name: 'timber open', legacyAxe: false, fault: 'open', message: 'Simulated storage failure' },
    { name: 'timber abort', legacyAxe: false, fault: 'abort', message: 'Timber backup transaction aborted' },
  ])('leaves the world and primary save untouched on $name failure', async ({ legacyAxe, fault, message }) => {
    const f = fixture();
    const { ctx } = f;
    try {
      expect(await ctx.saveGame(false)).toBe(true);
      const legacy = structuredClone(f.records.get('primary'))!;
      legacy.version = 12;
      legacy.selectedWeapon = 'fists';
      delete legacy.treeHarvest;
      if (legacyAxe) delete legacy.axeRequiresCrafting;
      expect(isSaveData(legacy)).toBe(true);
      f.records.set('primary', legacy);
      const previousWorld = ctx.world;
      const previousPlayer = ctx.player;
      const previousResources = structuredClone(ctx.resources);
      const previousWrites = f.primaryWrites.length;

      if (fault === 'open') f.failNextSave();
      else f.abortNextBackup();
      expect(await ctx.loadGame()).toBe(false);

      expect(ctx.world).toBe(previousWorld);
      expect(ctx.player).toBe(previousPlayer);
      expect(ctx.resources).toEqual(previousResources);
      expect(ctx.gameStarted).toBe(true);
      expect(f.records.get('primary')).toEqual(legacy);
      expect([...f.records.keys()]).toEqual(['primary']);
      expect(f.primaryWrites).toHaveLength(previousWrites);
      expect(f.errors).toEqual([expect.stringContaining(`Could not load world Error: ${message}`)]);
      expect(f.toastMessages).toEqual(['Could not load local save']);
    } finally {
      f.dispose();
    }
  });

  it('does not overwrite a valid save when the current harvest state is invalid', async () => {
    const f = fixture();
    const { ctx, tree, location } = f;
    const id = tree.userData.resourceId as string;
    try {
      expect(await ctx.saveGame(false)).toBe(true);
      const previous = structuredClone(f.records.get('primary'));
      expect(ctx.world.workTree(tree, true, location)).toMatchObject({ kind: 'felling' });
      ctx.world.restoreDepleted([id]);
      expect(await ctx.saveGame(false)).toBe(false);
      expect(f.records.get('primary')).toEqual(previous);
      expect(f.errors).toContainEqual(expect.stringContaining('Invalid world state'));
      expect(f.toastMessages).toContain('Could not save world. Check browser storage and console.');
      expect(await ctx.loadGame()).toBe(true);
    } finally {
      f.dispose();
    }
  });

  it('retains the previous save when a primary transaction aborts and allows a later save', async () => {
    const f = fixture();
    const { ctx } = f;
    try {
      expect(await ctx.saveGame(false)).toBe(true);
      const previous = structuredClone(f.records.get('primary'))!;
      ctx.resources.wood++;
      f.abortNextSave();
      expect(await ctx.saveGame(false)).toBe(false);
      expect(f.records.get('primary')).toEqual(previous);
      expect(f.errors).toContainEqual(expect.stringContaining('Save transaction aborted'));
      expect(f.toastMessages).toContain('Could not save world. Check browser storage and console.');
      expect(await ctx.saveGame(false)).toBe(true);
      expect(f.records.get('primary')?.resources.wood).toBe(previous.resources.wood + 1);
    } finally {
      f.dispose();
    }
  });

  it('retains accessible timber and a valid save when edited terrain streams out and back', async () => {
    const f = fixture();
    const { ctx } = f;
    try {
      ctx.npcState.job = 'idle';
      movePlayer(ctx, -999_996, 4_500_000);
      const tree = ctx.world.group.children.find((object: THREE.Object3D) =>
        object.userData.resourceId === '-999996,4500000');
      expect(tree).toBeDefined();
      expect(tree!.userData.resource).toBe('wood');
      expect(tree!.userData.legacy).toBe(false);
      const id = tree!.userData.resourceId as string;
      const location = { ...ctx.world.resourceLocation(tree!) };
      ctx.npc.position.set(location.x, ctx.world.heightAt(location.x, location.z), location.z);
      ctx.npcGeographic = planetPositionToGeographic(location.x, location.z, ctx.npc.position.y);
      ctx.npcState.job = 'wood';
      ctx.updateNpc(1 / 30);
      expect(ctx.world.treeHarvestState(tree)).toEqual({ phase: 'standing', progress: 1 });
      ctx.updateNpc(0.75);
      ctx.updateNpc(0.75);
      const total = ctx.world.treeHarvestState(tree).total as number;
      ctx.world.animate(0, 0, 1.6);
      ctx.updateNpc(0.75);
      ctx.updateNpc(0.75);
      ctx.updateNpc(0.75);
      const remainder = ctx.world.treeHarvestState(tree).remaining as number;
      expect(ctx.npcState).toMatchObject({ carrying: 'wood', carryingAmount: 3 });
      expect(remainder).toBe(total - 3);
      expect(remainder).toBeGreaterThan(0);
      ctx.npcState.job = 'idle';
      for (let i = 0; i < 10 && ctx.world.heightAt(location.x, location.z) > 0.35; i++) {
        ctx.world.editTerrain(location.x, location.z, 3, 'lower');
      }
      const height = ctx.world.heightAt(location.x, location.z);
      expect(height).toBeGreaterThan(0.1);
      expect(height).toBeLessThanOrEqual(0.35);
      movePlayer(ctx, location.x + 150, location.z + 150);
      movePlayer(ctx, location.x, location.z);
      const replacement = ctx.world.group.children.find((object: THREE.Object3D) => object.userData.resourceId === id);
      expect(await ctx.saveGame(false)).toBe(true);
      expect(isSaveData(f.records.get('primary'))).toBe(true);
      playerWork(ctx);
      expect(await ctx.saveGame(false)).toBe(true);
      const saved = f.records.get('primary')!;
      const valid = isSaveData(saved);
      const loaded = await ctx.loadGame();
      expect({
        regenerated: replacement?.userData.resource,
        playerWood: saved.resources.wood,
        playerStone: saved.resources.stone,
        carried: saved.npcState?.carryingAmount,
        remaining: saved.treeHarvest?.[id]?.phase === 'logs' ? saved.treeHarvest[id].remaining : 0,
        depleted: saved.depleted?.includes(id),
        valid,
        loaded,
      }).toEqual({
        regenerated: 'wood',
        playerWood: Math.min(3, remainder),
        playerStone: 0,
        carried: 3,
        remaining: Math.max(0, remainder - 3),
        depleted: remainder <= 3,
        valid: true,
        loaded: true,
      });
    } finally {
      f.dispose();
    }
  });
});
