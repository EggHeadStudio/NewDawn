import { DirectionalLight, Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PlanetaryRuntimeFrame } from '../runtime-frame';
import { createCharacterProfile } from '../systems/character/profile';
import { createHandTorch } from '../systems/fire/renderer';
import { createInventoryState } from '../systems/inventory/state';
import { createPopulationState } from '../systems/npc/population-state';
import { createSurvivalState } from '../systems/survival/state';
import { World } from '../world';
import { createCameraInputState } from './camera-input';
import { createCombatState } from './combat-state';
import { createConstructionInputState } from './construction-input';
import type { GameContext } from './context';
import { installGameDebug, type DebugDependencies } from './debug';
import { createPlayerMotionState } from './player-motion';
import { createPointerInputState } from './pointer-input';
import { createRenderSettings } from './render-settings';
import { createRoofState } from './roof-state';
import { createGameSessionState } from './session';
import { createVehicleMotionState } from './vehicle-motion';
import { createWorldRuntimeState } from './world-state';
import { createActorState } from './actor-state';
import { createConstructionState } from './construction-state';

describe('development diagnostics', () => {
  it('reads replacement actors, world and shared state after a reset', () => {
    const firstWorld = new World(1847, 1);
    const secondWorld = new World(42, 1);
    try {
      const worldState = createWorldRuntimeState(1847, firstWorld);
      const vehicle = new Group();
      const actorState = createActorState(new Group(), new Group(), createHandTorch(), vehicle);
      const context: GameContext = {
        scene: new Scene(), camera: new PerspectiveCamera(),
        actorState, worldState, constructionState: createConstructionState(),
        get player() { return actorState.player; }, get world() { return worldState.world; },
        motion: createPlayerMotionState(), cameraInput: createCameraInputState({}),
        session: createGameSessionState(), constructionInput: createConstructionInputState(),
        vehicleMotion: createVehicleMotionState(), combat: createCombatState(),
        pointerInput: createPointerInputState(), roof: createRoofState(),
        renderSettings: createRenderSettings(false), population: createPopulationState(),
        inventory: createInventoryState(), survival: createSurvivalState(),
        characterProfile: createCharacterProfile(1847),
        save: { save: async () => true, load: async () => true },
        ui: { root: { querySelector: () => null }, toast() {} },
        events: new EventTarget(),
        entities: { vehicle, driving: false, buildings: [], enemies: [], get wildlife() { return worldState.wildlife; } },
      };
      const spawnEnemy = vi.fn();
      const deps: DebugDependencies = {
        context, runtimeFrame: new PlanetaryRuntimeFrame(actorState.player.position),
        get npc() { return actorState.npc; }, get handTorch() { return actorState.handTorch; },
        cameraGlobalPosition: new Vector3(), residenceMarkers: { group: new Group() },
        waterEffects: { activeCount: 0 }, footprints: { activeCount: 0 },
        effects: { activeCount: 0, lastImpact: null }, serviceStation: null, stationRuntime: { model: null },
        renderer: { info: { render: { calls: 0, triangles: 0 }, memory: { geometries: 0, textures: 0 } } },
        foliageAlphaCoverage: false, animalModels: new Map(), thrownStones: [], enemyProjectiles: [],
        roads: [], roadModels: new Map(), buildingRecords: [], removalTarget: null,
        constructionStages: { snapshot: () => [] }, surfacePaint: [], powerLines: new Group(),
        sun: new DirectionalLight(), moon: new DirectionalLight(),
        canvas: { getBoundingClientRect: () => ({
          x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, toJSON: () => ({}),
        }) },
        stoneHandlingSnapshot: () => ({
          hand: null, dropped: [], heldVisible: false, heldParent: null, targetVisible: false, authoredStone: false,
        }),
        workerEntries: () => [], atlasPosition: () => ({ latitude: 0 }), spawnEnemy,
      };
      const hooks: {
        __newDawnState?: () => {
          player: { x: number };
          npcVisual: { x: number };
          characterVisual: { backpackEquipped: boolean; torch: boolean };
          cameraView: { groundClearance: number };
        };
        __newDawnSpawnEnemy?: (kind: 'alien', x: number, z: number) => void;
      } = {};
      installGameDebug(hooks, deps);
      expect(hooks.__newDawnState!().player.x).toBe(0);

      worldState.world = secondWorld;
      vi.spyOn(secondWorld, 'heightAt').mockReturnValue(42);
      actorState.player = new Group();
      actorState.player.position.x = 7;
      actorState.npc = new Group();
      actorState.npc.position.x = 9;
      actorState.handTorch = createHandTorch();
      actorState.handTorch.group.visible = false;
      context.inventory.backpackEquipped = false;
      expect(hooks.__newDawnState!()).toMatchObject({
        player: { x: 7 }, npcVisual: { x: 9 },
        characterVisual: { backpackEquipped: false, torch: false },
        cameraView: { groundClearance: -42 },
      });
      hooks.__newDawnSpawnEnemy!('alien', 2, 3);
      expect(spawnEnemy).toHaveBeenCalledWith('alien', 2, 3);
    } finally {
      firstWorld.dispose();
      secondWorld.dispose();
    }
  });
});
