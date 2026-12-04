import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { CharacterAppearance } from '../../appearance';
import type { StructuralPiece } from '../../construction';
import { createCameraInputState } from '../../game/camera-input';
import { createCombatState } from '../../game/combat-state';
import { createPlayerMotionState } from '../../game/player-motion';
import { createPointerInputState } from '../../game/pointer-input';
import { createRenderSettings } from '../../game/render-settings';
import { createRoofState } from '../../game/roof-state';
import { createGameSessionState } from '../../game/session';
import { createVehicleMotionState } from '../../game/vehicle-motion';
import type { AtlasState } from '../../geography';
import type { SurfacePaint } from '../../paint';
import { planetPositionToGeographic } from '../../planet';
import type { RoadSegment } from '../../roads';
import type { VegetationQuality } from '../../vegetation-lod';
import { safeSpawn } from '../../world';
import { createCharacterProfile } from '../character/profile';
import type { BuildingRecord } from '../construction/build-runtime';
import type { PaintHistoryEntry } from '../construction/paint-runtime';
import { createHandTorch } from '../fire/renderer';
import { createInventoryState } from '../inventory/state';
import { createPopulationState } from '../npc/population-state';
import type { NpcState } from '../npc/taru';
import { createSurvivalState } from '../survival/state';
import { createWorldReset } from './reset';
import { createStorage, updateStorageVisual } from '../storage/model';
import { emptyStock } from '../../storage';

function fixture() {
  const calls: string[] = [];
  const mark = (name: string) => () => { calls.push(name); };
  const createWorld = () => ({
    group: new THREE.Group(),
    dispose: vi.fn(mark('dispose-world')),
    heightAt: (_x: number, _z: number) => 7,
    setVegetationQuality: vi.fn((_quality: VegetationQuality) => { calls.push('quality'); }),
  });
  const oldWorld = createWorld();
  const scene = new THREE.Scene();
  const player = new THREE.Group();
  const npc = new THREE.Group();
  const vehicle = new THREE.Group();
  const storage = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshBasicMaterial();
  const disposeGeometry = vi.spyOn(geometry, 'dispose');
  const disposeMaterial = vi.spyOn(material, 'dispose');
  storage.add(new THREE.Mesh(geometry, material));
  scene.add(oldWorld.group, player, npc, vehicle, storage);
  const initialPosition = planetPositionToGeographic(0, 0, 0);
  const inventoryState = createInventoryState();
  const survivalState = createSurvivalState();
  const populationState = createPopulationState();
  const playerMotion = createPlayerMotionState();
  const vehicleMotion = createVehicleMotionState();
  const combat = createCombatState();
  const roofState = createRoofState();
  const atlasState: AtlasState = {
    explored: ['old'], markers: [], zoom: 2, centerLatitude: 3, centerLongitude: 4, level: 'region',
    returnPosition: initialPosition,
  };
  const structures: StructuralPiece[] = [
    { id: 'old-floor', kind: 'floor', x: 0, z: 0, y: 0, level: 0, rotation: 0, open: false },
  ];
  const roads: RoadSegment[] = [{ id: 'old-road', kind: 'dirt', x: 0, z: 0, height: 0, rotation: 0, width: 2 }];
  const surfacePaint: SurfacePaint[] = [];
  const paintHistory: PaintHistoryEntry<BuildingRecord>[] = [];
  const buildingRecords: BuildingRecord[] = [{ kind: 'storage', x: 0, y: 0, z: 0, rotation: 0, charge: 0, powered: false }];
  const npcState: NpcState = { recruited: true, job: 'wood', carrying: 'wood', carryingAmount: 2, trust: 50 };
  const deps = {
    scene, seed: 1847, renderSettings: createRenderSettings(false), foliageAlphaCoverage: true,
    world: oldWorld, player, npc, vehicle, handTorch: createHandTorch(),
    playerGeographic: initialPosition, npcGeographic: initialPosition, vehicleGeographic: initialPosition,
    structureCollisionDirty: false, cameraReady: true,
    characterProfile: createCharacterProfile(1847), populationState, inventoryState, survivalState,
    playerMotion, cameraInput: createCameraInputState({}), vehicleMotion, combat,
    pointerInput: createPointerInputState(), gameSession: createGameSessionState(), npcState, atlasState, roofState,
    buildings: [storage], buildingRecords,
    structures, roads, surfacePaint, paintHistory, enemies: [new THREE.Group()],
    effects: { reset: mark('effects') }, footprints: { reset: mark('footprints') },
    constructionStages: { clear: mark('stages') },
    createWorld: vi.fn((_seed: number, _distance: number, _coverage: boolean) => {
      calls.push('create-world');
      return createWorld();
    }),
    useAuthoredCharacter: vi.fn((_character: THREE.Group, _look: CharacterAppearance, backpack = false) => {
      calls.push(backpack ? 'player-avatar' : 'npc-avatar');
    }),
    exitToolModes: mark('exit-tools'), detachHeldStone: mark('detach-stone'),
    resetFirePresentation: mark('fire'), resetBuildingUtilities: mark('utilities'),
    refreshRoads: mark('roads'), refreshConstruction: mark('construction'), syncRoofControls: mark('roof-controls'),
    updatePowerLines: mark('power'), clearEnemyProjectiles: mark('enemy-projectiles'),
    clearThrownStones: mark('thrown-stones'), clearMelee: mark('melee'), resetRest: mark('rest'),
    resetStation: mark('station'), closeStation: mark('close-station'), clearSmelter: mark('clear-smelter'),
    closeStorage: mark('close-storage'), closeSmelter: mark('close-smelter'),
    clearDroppedStoneModels: mark('dropped-stones'), resetWildlife: vi.fn(mark('wildlife')),
    resetAir: mark('air'), setJumpLabel: mark('jump'), updateRoverVisual: vi.fn(mark('rover')),
    resetDrivingHud: mark('hud'), updateResources: mark('resources'), updateObjective: mark('objective'),
  };
  return { calls, deps, oldWorld, player, npc, storage, disposeGeometry, disposeMaterial, reset: createWorldReset(deps) };
}

describe('world reset', () => {
  it('releases real Storage stock instance buffers and batched assets on reset', () => {
    const f = fixture();
    const storage = createStorage();
    updateStorageVisual(storage, { ...emptyStock(), wood: 200 });
    f.deps.scene.remove(f.storage);
    f.deps.scene.add(storage);
    f.deps.buildings[0] = storage;
    f.deps.buildingRecords[0].owner = 'player';
    const buffers = storage.children.filter((child): child is THREE.InstancedMesh => child instanceof THREE.InstancedMesh)
      .map(mesh => vi.spyOn(mesh, 'dispose'));
    const geometries = storage.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh)
      .map(mesh => vi.spyOn(mesh.geometry, 'dispose'));
    f.reset();
    expect(buffers).toHaveLength(3);
    expect(buffers.every(spy => spy.mock.calls.length === 1)).toBe(true);
    expect(geometries.every(spy => spy.mock.calls.length === 1)).toBe(true);
    expect(storage.children).toHaveLength(0);
    expect(storage.parent).toBeNull();
    expect(f.deps.buildingRecords).toHaveLength(0);
  });
  it('replaces world and actors while preserving reset order and shared state identities', () => {
    const f = fixture();
    const { deps } = f;
    const { resources, handledStones } = deps.inventoryState;
    const explored = deps.atlasState.explored;
    deps.inventoryState.resources.wood = 50;
    deps.inventoryState.tools.push('axe');
    deps.survivalState.needs.hunger = 1;
    deps.survivalState.diving.diving = true;
    deps.playerMotion.prone = true;
    deps.vehicleMotion.driving = true;
    deps.vehicleMotion.vehicleSpeed = 4;
    deps.combat.health = 12;
    deps.gameSession.day = 8;
    deps.gameSession.gameMinutes = 900;
    deps.gameSession.autoSaveTimer = 15;

    f.reset();

    expect(deps.world).not.toBe(f.oldWorld);
    expect(f.oldWorld.dispose).toHaveBeenCalledOnce();
    expect(deps.createWorld).toHaveBeenCalledExactlyOnceWith(1847, 2, true, false);
    expect(deps.world.setVegetationQuality).toHaveBeenCalledExactlyOnceWith('medium');
    expect(deps.player).not.toBe(f.player);
    expect(deps.npc).not.toBe(f.npc);
    expect(deps.scene.children).toContain(deps.world.group);
    expect(deps.scene.children).toContain(deps.player);
    expect(deps.scene.children).not.toContain(f.storage);
    expect(f.disposeGeometry).toHaveBeenCalledOnce();
    expect(f.disposeMaterial).toHaveBeenCalledOnce();
    expect(deps.buildings).toEqual([]);
    expect(deps.buildingRecords).toEqual([]);
    expect(deps.structures).toEqual([]);
    expect(deps.roads).toEqual([]);
    expect(deps.inventoryState.resources).toBe(resources);
    expect(deps.inventoryState.handledStones).toBe(handledStones);
    expect(resources).toEqual({ wood: 0, stone: 0, food: 3, water: 3 });
    expect(deps.inventoryState.tools).toEqual([]);
    expect(deps.survivalState.diving.diving).toBe(false);
    expect(deps.playerMotion.prone).toBe(false);
    expect(deps.vehicleMotion.driving).toBe(false);
    expect(deps.vehicleMotion.vehicleSpeed).toBe(0);
    expect(deps.combat.health).toBe(100);
    expect(deps.npcState).toMatchObject({ recruited: false, job: 'idle', carrying: null, trust: undefined });
    expect(deps.atlasState.explored).toBe(explored);
    expect(explored).toEqual([]);
    expect(deps.atlasState.returnPosition).toBeUndefined();
    expect(deps.structureCollisionDirty).toBe(true);
    expect(deps.cameraReady).toBe(false);
    expect(deps.gameSession).toMatchObject({ day: 1, gameMinutes: 360, autoSaveTimer: 15 });
    const spawn = safeSpawn(1847);
    expect(spawn).not.toBeNull();
    if (!spawn) throw new Error('Expected a safe fixture spawn');
    expect(deps.player.position.toArray()).toEqual([spawn.x, 7, spawn.z]);
    expect(deps.playerGeographic).toEqual(planetPositionToGeographic(spawn.x, spawn.z, 7));
    expect(f.calls).toEqual([
      'effects', 'footprints', 'stages', 'exit-tools', 'dispose-world', 'create-world', 'quality',
      'detach-stone', 'npc-avatar', 'fire', 'utilities', 'roads', 'construction', 'roof-controls',
      'construction', 'power', 'enemy-projectiles', 'thrown-stones', 'melee', 'rest', 'station',
      'close-station', 'clear-smelter', 'close-storage', 'close-smelter', 'close-storage', 'dropped-stones',
      'wildlife', 'air', 'jump', 'player-avatar', 'rover', 'hud', 'resources', 'objective',
    ]);
  });

  it('reads the current seed and replaces the current world and player on later resets', () => {
    const f = fixture();
    f.reset();
    const firstWorld = f.deps.world;
    const firstPlayer = f.deps.player;
    f.deps.seed = 1901;
    f.reset();
    expect(firstWorld.dispose).toHaveBeenCalledOnce();
    expect(f.deps.world).not.toBe(firstWorld);
    expect(f.deps.player).not.toBe(firstPlayer);
    expect(f.deps.createWorld).toHaveBeenLastCalledWith(1901, 2, true, false);
  });
});
