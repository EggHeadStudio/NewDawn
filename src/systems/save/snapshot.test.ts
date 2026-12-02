import { Group } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultAppearance } from '../../appearance';
import { emptyMinerals } from '../../economy';
import { createPlayerMotionState } from '../../game/player-motion';
import { planetPositionToGeographic } from '../../planet';
import { isSaveData, type SaveData } from '../../save';
import { emptyStock } from '../../storage';
import { initialNeeds } from '../../survival';
import { World } from '../../world';
import { EXTRA_WORKERS, newAdditionalWorker, newAutonomousNpc, type WorkerState } from '../npc/workers';
import { captureSaveSnapshot, type SaveSnapshotDependencies } from './snapshot';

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

afterEach(() => {
  for (const world of worlds.splice(0)) world.dispose();
});

describe('save snapshot', () => {
  it('creates a validated detached snapshot with only additional workers in the population list', () => {
    const f = fixture();
    const aino = newAutonomousNpc(1847, 1, 1);
    const sini = newAdditionalWorker(1847, EXTRA_WORKERS[0], 2, 2);
    f.deps.autonomousNpcState = aino;
    f.workers.push({ state: aino }, { state: sini });
    const snapshot = captureSaveSnapshot(f.deps);
    expect(isSaveData(snapshot)).toBe(true);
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
