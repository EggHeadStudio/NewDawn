import { Box3, Group, InstancedMesh, Scene } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultAppearance } from '../../appearance';
import { emptyMinerals } from '../../economy';
import { createPlayerMotionState } from '../../game/player-motion';
import { createCombatState } from '../../game/combat-state';
import { createRoofState } from '../../game/roof-state';
import { createGameSessionState } from '../../game/session';
import { createVehicleMotionState } from '../../game/vehicle-motion';
import { geographicToPlanetPosition, planetPositionToGeographic } from '../../planet';
import { isSaveData, type SaveData } from '../../save';
import { emptyStock } from '../../storage';
import { initialNeeds } from '../../survival';
import { World } from '../../world';
import { EXTRA_WORKERS, newAdditionalWorker, newAutonomousNpc, type WorkerState } from '../npc/workers';
import { captureSaveSnapshot, type SaveSnapshotDependencies } from './snapshot';
import { createWorldRestore } from './restore-world';
import type { BuildingRecord } from '../construction/build-runtime';
import { createStorage, disposeStorageVisual } from '../storage/model';
import { STORAGE_LAYOUT } from '../storage/layout';
import type { StructuralPiece } from '../../construction';

const worlds: World[] = [];

function fixture() {
  const world = new World(1847, 1);
  worlds.push(world);
  const player = new Group();
  const vehicle = new Group();
  const npc = new Group();
  player.position.set(0, world.heightAt(0, 0), 0);
  vehicle.position.set(8, world.heightAt(8, 4), 4);
  npc.position.set(-4, world.heightAt(-4, 2), 2);
  const geographic = (actor: Group) =>
    planetPositionToGeographic(actor.position.x, actor.position.z, actor.position.y);
  const workers: Array<{ state: WorkerState }> = [];
  const atlasState: NonNullable<SaveData['atlas']> = {
    explored: [], markers: [], zoom: 1, centerLatitude: 0, centerLongitude: 0, level: 'world',
  };
  const pendingRoofs = new Map<string, NonNullable<SaveData['pendingRoofs']>[number]>();
  const deps: SaveSnapshotDependencies = {
    playerMotion: createPlayerMotionState(), player, vehicle, npc,
    playerGeographic: geographic(player), vehicleGeographic: geographic(vehicle), npcGeographic: geographic(npc),
    seed: 1847, outfit: 'ember', appearance: defaultAppearance(), characterName: 'Survivor',
    npcAppearanceSeed: 55764, wildlife: [], world,
    autonomousNpcState: null, secondSurvivorState: null, workerEntries: () => workers,
    pendingAdditionalWorkers: [], seededFounders: false, divingState: { diving: false, air: 30 },
    resources: { wood: 3, stone: 0, food: 3, water: 3 },
    buildingRecords: [{ kind: 'storage', x: 10, z: 0, y: world.heightAt(10, 0), rotation: 0, contents: emptyStock() }],
    structures: [], autoRoof: true, roofStyle: 'flat', roofAxis: 'auto', pendingRoofs,
    roads: [], surfacePaint: [], atlasState, stones: 0, handledStones: { hand: null, dropped: [] },
    selectedWeapon: 'fists', backpackEquipped: true, onboarding: { mode: 'free', gathered: false, openedPack: false },
    mineralInventory: emptyMinerals(), ingots: { iron: 0, copper: 0, glass: 0 }, ironPickaxe: false,
    npcState: { recruited: false, job: 'idle', carrying: null }, health: 100, needs: initialNeeds(),
    rest: { healingCredit: 0 }, serviceStation: null, tools: [], torch: { crafted: false, equipped: false, lit: false },
    gameMinutes: 360, day: 1, gameSpeed: 2.2,
  };
  return { deps, workers, pendingRoofs };
}

function restoreFixture(source: SaveSnapshotDependencies) {
  const world = new World(source.seed, 1);
  worlds.push(world);
  const noop = () => {};
  const deps = {
    ...source, world, player: new Group(), npc: new Group(), vehicle: new Group(), scene: new Scene(),
    structures: [] as StructuralPiece[],
    structureCollisionDirty: false, buildings: [] as Group[], buildingRecords: [] as BuildingRecord[],
    resources: { ...source.resources }, tools: [...source.tools],
    combat: createCombatState(), roofState: createRoofState(), gameSession: createGameSessionState(),
    vehicleMotion: createVehicleMotionState(), playerMotion: createPlayerMotionState(),
    waterLevel: -1000, surfaceSwimY: -1000.2,
    resetWorld: noop, setBackpackVisible: noop, resetWildlife: noop, updateHeldStoneVisual: noop,
    setGameSpeedInput: noop, createBuilding: () => createStorage(), refreshDroppedStoneModels: noop,
    refreshRoads: noop, syncRoofControls: noop, refreshConstruction: noop, setJumpLabel: noop,
    initializeServiceStation: noop, initializeAutonomousNpc: noop, initializeSecondSurvivor: noop,
    initializeAdditionalWorkers: noop, refreshResidenceMarkers: noop,
    roverSurfaceAt: (_x: number, _z: number, y: number) => y,
    updateRoverVisual: noop, updatePowerLines: noop, rebaseWorld: noop, onLoad: noop,
    startGame: noop, saveGame: async () => true, updateResources: noop, updateObjective: noop,
  } satisfies Parameters<typeof createWorldRestore>[0];
  return { deps, restore: createWorldRestore(deps) };
}

afterEach(() => {
  for (const world of worlds.splice(0)) world.dispose();
});

describe('save snapshot', () => {
  it('deep-copies animal corpse pose arrays instead of sharing the running simulation state', () => {
    const f = fixture();
    // A v1 quadruped topology: 22 landmarks, three torso joints/four sockets,
    // hence 21 tree links plus 15 independent rigid-torso distances.
    const rig = ['hips', 'spine', 'chest', 'neck1', 'neck2', 'head',
      ...['front', 'hind'].flatMap(end => ['l', 'r'].flatMap(side =>
        ['upper', 'lower', 'cannon', 'hoof'].map(part => `${end}_${part}_${side}`)))].join('|');
    f.deps.wildlife = [{ id: 'cow-0', species: 'cow', x: 0, z: 0, homeX: 0, homeZ: 0, heading: 0,
      health: 0, carcassAge: 0, carcassFood: 1, behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0,
      corpsePhysics: { version: 1, y: 3, rig, pose: { points: Array(66).fill(0.1), lengths: Array(36).fill(0.2), sleeping: true } } }];
    const saved = captureSaveSnapshot(f.deps);
    expect(isSaveData(saved)).toBe(true);
    const original = f.deps.wildlife[0].corpsePhysics!, copied = saved.wildlife![0].corpsePhysics!;
    expect(copied).not.toBe(original);
    expect(copied.pose.points).not.toBe(original.pose.points);
    expect(copied.pose.lengths).not.toBe(original.pose.lengths);
    original.pose.points[0] = 9; original.pose.lengths[0] = 1; original.y = 5;
    expect(copied.pose.points[0]).toBe(0.1);
    expect(copied.pose.lengths[0]).toBe(0.2);
    expect(copied.y).toBe(3);
  });
  it('preserves Taru on an upper landing and restores an interrupted climb to its supported anchor with the same cargo', () => {
    const f = fixture();
    const { x, z } = f.deps.npc.position;
    const y = Math.ceil(f.deps.world.heightAt(x, z)) + 2.4;
    f.deps.structures.push({ id: 'taru-upper', kind: 'floor', x, y, z, rotation: 0, level: 1, open: false, owner: 'taru' });
    f.deps.npc.position.y = y + 0.18;
    f.deps.npcGeographic = planetPositionToGeographic(x, z, y + 0.18);
    Object.assign(f.deps.npcState, { recruited: true, job: 'stone', carrying: 'stone', carryingAmount: 2 });
    const upper = JSON.parse(JSON.stringify(captureSaveSnapshot(f.deps))) as SaveData;
    expect(isSaveData(upper)).toBe(true);
    expect(upper.npc.y).toBeCloseTo(y + 0.18);
    const target = restoreFixture(f.deps);
    try {
      target.restore(upper);
      expect(target.deps.npc.position.y).toBeCloseTo(y + 0.18);
      expect(target.deps.npcState).toMatchObject({ carrying: 'stone', carryingAmount: 2, job: 'stone' });
    } finally { target.deps.buildings.forEach(disposeStorageVisual); }
    f.deps.npcState.navigationAnchor = { x, y: y + 0.18, z };
    f.deps.npc.position.set(x, y - 1.1, z - 1.5);
    const climbing = JSON.parse(JSON.stringify(captureSaveSnapshot(f.deps))) as SaveData;
    expect(isSaveData(climbing)).toBe(true);
    expect(climbing.npc).toEqual({ x, y: y + 0.18, z });
    const resumed = restoreFixture(f.deps);
    try {
      resumed.restore(climbing);
      expect(resumed.deps.npc.position.toArray()).toEqual([x, y + 0.18, z]);
      expect(resumed.deps.npcState.navigationAnchor).toBeUndefined();
      expect(resumed.deps.npcState).toMatchObject({ carrying: 'stone', carryingAmount: 2, job: 'stone' });
      expect(isSaveData({ ...climbing, npc: { ...climbing.npc, y: NaN } })).toBe(false);
      expect(isSaveData({ ...climbing, npcState: { ...climbing.npcState, navigationAnchor: { x, y: NaN, z } } })).toBe(false);
    } finally { resumed.deps.buildings.forEach(disposeStorageVisual); }
  });
  it('saves an active rider at the checked exit and deep-copies paid horse ownership', () => {
    const f = fixture();
    f.deps.savedPlayerPosition = { x: 2.1, y: f.deps.world.heightAt(2.1, 0), z: 0 };
    f.deps.player.position.y += 0.65;
    f.deps.wildlife = [{ id: 'horse-0', species: 'horse', x: 0, z: 0, homeX: 0, homeZ: 0,
      heading: 0, health: 5, behavior: 'rest', decisionTimer: 4, attackTimer: 0, decisions: 0,
      horseTrust: 1, horseOwner: 'local-player', horseFeedCooldown: 7 }];
    const saved = captureSaveSnapshot(f.deps);
    expect(saved.player).toEqual(f.deps.savedPlayerPosition);
    expect(saved.planetPositions!.player.latitude).toBeCloseTo(planetPositionToGeographic(2.1, 0).latitude);
    expect(isSaveData(saved)).toBe(true);
    f.deps.wildlife[0].horseFeedCooldown = 0;
    expect(saved.wildlife![0]).toMatchObject({ horseOwner: 'local-player', horseTrust: 1, horseFeedCooldown: 7 });
    expect(saved).not.toHaveProperty('mounted');
  });
  it.each([[0, 0], [60, 179], [-60, 179], [85, 179], [-85, 179], [90, 179], [-90, 179], [0, 180]])(
    'restores owned Storage, visible stock and rooftop contact at latitude %s longitude %s', (latitude, longitude) => {
      const f = fixture();
      const center = geographicToPlanetPosition(latitude, longitude);
      const store = f.deps.buildingRecords[0];
      Object.assign(store, center, { y: 12.345, rotation: 0.37, owner: 'player' });
      store.contents!.wood = 1200;
      const roofY = store.y + STORAGE_LAYOUT.wallHeight + STORAGE_LAYOUT.roofThickness;
      f.deps.player.position.set(store.x, roofY, store.z);
      f.deps.playerGeographic = planetPositionToGeographic(store.x, store.z, roofY);
      const saved = JSON.parse(JSON.stringify(captureSaveSnapshot(f.deps))) as SaveData;
      expect(isSaveData(saved)).toBe(true);
      const target = restoreFixture(f.deps);
      try {
        target.restore(saved);
        const model = target.deps.buildings[0];
        const restored = target.deps.buildingRecords[0];
        expect(model.position.toArray()).toEqual([store.x, 12.345, store.z]);
        expect(model.rotation.y).toBe(0.37);
        expect(restored).toMatchObject({ owner: 'player', y: 12.345, contents: { wood: 1200 } });
        expect(restored.contents).not.toBe(saved.buildings[0].contents);
        expect(target.deps.player.position.y).toBeCloseTo(roofY);
        expect(new Box3().setFromObject(model).max.y).toBeCloseTo(roofY);
        const count = model.children.reduce((sum, mesh) => sum + (mesh instanceof InstancedMesh ? mesh.count : 0), 0);
        expect(count).toBe(9);
        const recaptured = captureSaveSnapshot(target.deps);
        expect(isSaveData(recaptured)).toBe(true);
        expect(recaptured.buildings[0]).toMatchObject(saved.buildings[0]);
        expect(recaptured.player.y).toBeCloseTo(roofY);
        restored.contents!.wood = 0;
        expect(saved.buildings[0].contents!.wood).toBe(1200);
      } finally {
        target.deps.buildings.forEach(disposeStorageVisual);
      }
    });

  it('restores reinforced Storage and stock above legacy capacity without duplicating paid goods', () => {
    const f = fixture();
    Object.assign(f.deps.buildingRecords[0], { owner: 'player', storageShelves: 2 });
    f.deps.buildingRecords[0].contents!.stone = 4700;
    const paid = JSON.parse(JSON.stringify(captureSaveSnapshot(f.deps))) as SaveData;
    expect(isSaveData(paid)).toBe(true);
    const target = restoreFixture(f.deps);
    try {
      target.restore(paid);
      const restored = captureSaveSnapshot(target.deps);
      expect(restored.buildings[0]).toMatchObject({ owner: 'player', storageShelves: 2, contents: { stone: 4700 } });
      expect(restored.resources).toEqual(paid.resources);
      expect(restored.ingots).toEqual(paid.ingots);
      expect(restored.buildings[0].contents).not.toBe(paid.buildings[0].contents);
      expect(isSaveData({ ...paid, buildings: [{ ...paid.buildings[0], storageShelves: 3 }] })).toBe(false);
    } finally { target.deps.buildings.forEach(disposeStorageVisual); }
  });

  it('restores v12 Storage without inventing ownership or stock', () => {
    const f = fixture();
    const saved = captureSaveSnapshot(f.deps);
    saved.version = 12;
    delete saved.buildings[0].contents;
    expect(isSaveData(saved)).toBe(true);
    const target = restoreFixture(f.deps);
    try {
      target.restore(saved);
      const restored = captureSaveSnapshot(target.deps);
      expect(isSaveData(restored)).toBe(true);
      expect(restored.buildings[0].owner).toBeUndefined();
      expect(restored.buildings[0].contents).toBeUndefined();
      const count = target.deps.buildings[0].children.reduce((sum, mesh) => sum + (mesh instanceof InstancedMesh ? mesh.count : 0), 0);
      expect(count).toBe(0);
      expect(restored.resources).toEqual(saved.resources);
    } finally {
      target.deps.buildings.forEach(disposeStorageVisual);
    }
  });

  it('round-trips optional Storage owner, exact elevation, rotation and stock without aliasing live state', () => {
    const f = fixture();
    const store = f.deps.buildingRecords[0];
    store.owner = 'player'; store.y = 12.345; store.rotation = 0.37; store.contents!.iron = 5;
    const saved = JSON.parse(JSON.stringify(captureSaveSnapshot(f.deps))) as SaveData;
    expect(isSaveData(saved)).toBe(true);
    expect(saved.buildings[0]).toMatchObject({ owner: 'player', y: 12.345, rotation: 0.37, contents: { iron: 5 } });
    store.owner = 'aino'; store.y = 7; store.contents!.iron = 0;
    expect(saved.buildings[0]).toMatchObject({ owner: 'player', y: 12.345, contents: { iron: 5 } });
    const legacy = { ...saved, version: 12, buildings: saved.buildings.map(({ owner: _owner, ...record }) => record) };
    expect(isSaveData(legacy)).toBe(true);
    for (const owner of [null, 'missing-worker', 'wanderer-63', 3]) {
      expect(isSaveData({ ...saved, buildings: [{ ...saved.buildings[0], owner }] })).toBe(false);
    }
    expect(isSaveData({ ...saved, buildings: [{ ...saved.buildings[0], kind: 'lamp', contents: undefined }] })).toBe(false);
  });
  it('creates a validated detached snapshot with only additional workers in the population list', () => {
    const f = fixture();
    const aino = newAutonomousNpc(1847, 1, 1);
    const sini = newAdditionalWorker(1847, EXTRA_WORKERS[0], 2, 2);
    f.deps.autonomousNpcState = aino;
    f.deps.bodies = [{ id: 'body:1', kind: 'human', x: 0, y: 1, z: 0, yaw: 0, age: 900, carried: true }];
    f.workers.push({ state: aino }, { state: sini });
    const snapshot = captureSaveSnapshot(f.deps);
    expect(isSaveData(snapshot)).toBe(true);
    expect(snapshot.bodies?.[0].carried).toBe(true);
    f.deps.bodies[0].age = 1000;
    expect(snapshot.bodies?.[0].age).toBe(900);
    expect(snapshot.additionalWorkers?.map(worker => worker.id)).toEqual(['sini']);
    f.deps.resources.wood = 7;
    f.deps.buildingRecords[0].contents!.wood = 9;
    sini.hunger = 30;
    expect(snapshot.resources.wood).toBe(3);
    expect(snapshot.buildings[0].contents?.wood).toBe(0);
    expect(snapshot.additionalWorkers?.[0].hunger).toBe(100);
    expect(snapshot.roofStyle).toBeUndefined();
    expect(snapshot.torch).toBeUndefined();
  });

  it('saves the ladder landing and retains optional roof and Atlas return data', () => {
    const f = fixture();
    const anchor = { x: 2, y: 4, z: 6 };
    f.deps.playerMotion.climbing = { ladderId: 'ladder', anchor, laneAlong: 0, bottom: 4 };
    f.deps.roofStyle = 'gable';
    f.deps.roofAxis = 'x';
    f.pendingRoofs.set('roof', { y: 4.4, level: 1, excludedCells: [{ x: 0, z: 2 }] });
    f.deps.atlasState.returnPosition = planetPositionToGeographic(10, 12, 4);
    const snapshot = captureSaveSnapshot(f.deps);
    expect(isSaveData(snapshot)).toBe(true);
    expect(snapshot.player).toEqual(anchor);
    expect(snapshot.planetPositions?.player).toEqual(planetPositionToGeographic(anchor.x, anchor.z, anchor.y));
    expect(snapshot.roofStyle).toBe('gable');
    expect(snapshot.roofAxis).toBe('x');
    expect(snapshot.pendingRoofs?.[0].excludedCells).toEqual([{ x: 0, z: 2 }]);
    expect(snapshot.atlas?.returnPosition).toEqual(f.deps.atlasState.returnPosition);
    f.pendingRoofs.get('roof')!.excludedCells![0].x = 4;
    expect(snapshot.pendingRoofs?.[0].excludedCells?.[0].x).toBe(0);
  });
});
