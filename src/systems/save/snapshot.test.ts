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
