import { Color, DirectionalLight, Fog, Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { environmentLighting } from '../environment-lighting';
import { planetPositionToGeographic } from '../planet';
import { PlanetaryRuntimeFrame } from '../runtime-frame';
import { createServiceStation } from '../service-station';
import { celestialState } from '../sky';
import { createCharacterProfile } from '../systems/character/profile';
import { createHandTorch } from '../systems/fire/renderer';
import { createInventoryState } from '../systems/inventory/state';
import { createPopulationState } from '../systems/npc/population-state';
import { newWorkerRuntime } from '../systems/npc/runtime';
import { newAutonomousNpc } from '../systems/npc/workers';
import { autoSaveSystem } from '../systems/save/autosave';
import { createSurvivalState } from '../systems/survival/state';
import type { updateWildlife } from '../wildlife';
import { createWildlifeCollision } from '../wildlife-collision';
import { World } from '../world';
import { createCameraInputState } from './camera-input';
import { createCombatState } from './combat-state';
import { createConstructionInputState } from './construction-input';
import type { GameContext } from './context';
import { createPlayerMotionState } from './player-motion';
import { createPointerInputState } from './pointer-input';
import { createRenderSettings } from './render-settings';
import { createRoofState } from './roof-state';
import { createGameSessionState } from './session';
import { createSimulationSystem, type SimulationDependencies } from './simulation';
import { GameSystemRegistry } from './system';
import { createVehicleMotionState } from './vehicle-motion';
import { createWorldRuntimeState } from './world-state';
import { createActorState } from './actor-state';
import { createConstructionState } from './construction-state';

function fixture() {
  const calls: string[] = [];
  const mark = (name: string) => () => { calls.push(name); };
  const world = new World(1847);
  vi.spyOn(world, 'updateChunks').mockImplementation(mark('chunks'));
  vi.spyOn(world, 'animate').mockImplementation(mark('animate'));
  vi.spyOn(world, 'updateTreeOcclusion').mockImplementation(mark('occlusion'));
  const worldState = createWorldRuntimeState(1847, world);
  const station = createServiceStation({ x: 2, z: 2 });
  worldState.serviceStation = station;
  const vehicle = new Group();
  const actorState = createActorState(new Group(), new Group(), createHandTorch(), vehicle);
  const live = { actorState, worldState };
  const scene = new Scene();
  scene.background = new Color('#92c7cf');
  scene.fog = new Fog('#92c7cf', 42, 92);
  const save = vi.fn(async (_notify: boolean) => { calls.push('save'); return true; });
  const toast = vi.fn((_message: string) => { calls.push('toast'); });
  const context: GameContext = {
    scene, camera: new PerspectiveCamera(),
    actorState, constructionState: createConstructionState(),
    get player() { return live.actorState.player; },
    worldState, get world() { return live.worldState.world; },
    motion: createPlayerMotionState(), cameraInput: createCameraInputState({}), session: createGameSessionState(),
    constructionInput: createConstructionInputState(), vehicleMotion: createVehicleMotionState(),
    combat: createCombatState(), pointerInput: createPointerInputState(), roof: createRoofState(),
    renderSettings: createRenderSettings(false), population: createPopulationState(), inventory: createInventoryState(),
    survival: createSurvivalState(), characterProfile: createCharacterProfile(1847),
    save: { save, load: async () => true }, ui: { root: { querySelector: () => null }, toast },
    events: new EventTarget(),
    entities: { vehicle, driving: false, buildings: [], enemies: [], get wildlife() { return live.worldState.wildlife; } },
  };
  const worker = { actor: new Group(), state: newAutonomousNpc(1847, 0, 0), runtime: newWorkerRuntime() };
  const celestial = celestialState(360, 1, 0);
  const lighting = environmentLighting(360, 'Clear', celestial.sun.y);
  const environment = { season: 'Spring' as const, weather: 'Clear' as const, celestial, lighting, cloudless: false };
  const updateMovement = vi.fn(() => {
    calls.push('movement');
    return { actualMovement: 0, roverTravel: 2, roverTurn: 0.1, length: 0 };
  });
  const updateWildlifeSpy = vi.fn((..._args: Parameters<typeof updateWildlife>) => { calls.push('wildlife'); });
  const updateRest = vi.fn((_dt: number, _resting: boolean) => { calls.push('rest'); });
  const damagePlayer = vi.fn((_damage: number, _message: string) => { calls.push('damage'); });
  const effects = { update: vi.fn((_dt: number, _focus?: Vector3, _wind?: number, _quality?: 'low' | 'medium' | 'high') => { calls.push('effects'); }),
    burst: vi.fn() };
  const cameraGlobalPosition = new Vector3(0, -1, 0);
  const runtimeFrame = new PlanetaryRuntimeFrame(live.actorState.player.position);
  const wildlifeCollision = createWildlifeCollision({
    animals: () => live.worldState.wildlife,
    player: () => ({ body: { id: 'player', pose: { position: live.actorState.player.position, bottomY: 0 }, radius: 0.3, height: 1.8 }, driving: false }),
    rover: () => null, groundY: () => 0, obstacles: () => ({ complete: true, obstacles: [] }),
  });
  const deps: SimulationDependencies = {
    cameraGlobalPosition, renderOrigin: new Vector3(), waterLevel: 0,
    sun: new DirectionalLight(), moon: new DirectionalLight(), effects,
    waterEffects: { update: mark('water') },
    survival: { updateNeeds: mark('needs'), updateRest },
    utilities: {
      updateSmelting: mark('smelting'), updateStorageVisuals: mark('storage'),
      rotateTurbines: mark('turbines'), updatePower: mark('power'),
    },
    construction: {
      update: mark('construction'),
      shelter: { status: () => { calls.push('shelter'); return 'sheltered'; } },
    },
    markers: { update: mark('markers') }, runtimeFrame, wildlifeCollision,
    preview: { update: mark('preview') },
    camera: { update: () => { calls.push('camera'); return live.actorState.player.position; } },
    sky: { update: mark('sky') }, fire: { update: mark('fire') },
    updateEnvironment: () => { calls.push('environment'); return environment; },
    updateMovement, updateSurfaceEffects: mark('surface'),
    updateEnemies: mark('enemies'), updatePlayerPose: mark('pose'), updateInteractionHint: mark('hint'),
    now: () => 1001, commitGroundJump: mark('jump'), updateRuntimeFrame: mark('frame'),
    rebaseWorld: mark('rebase'), projectWorldEntities: mark('project'), updatePhysicalStones: mark('stones'),
    stationDistance: () => { calls.push('distance'); return 5; },
    updateRoverVisual: mark('rover'), updateNpc: mark('npc'),
    spawnPendingAdditionalWorkers: () => { calls.push('spawn'); return true; },
    workerEntries: () => { calls.push('entries'); return [worker]; },
    updateAutonomousNpc: mark('worker'), updateWorkerReplacements: mark('replacements'),
    updateWildlife: updateWildlifeSpy, hurtWorkerByPredator: vi.fn(), damagePlayer, updateAnimalModels: mark('animals'),
    updateMelee: mark('melee'), updateThrownStones: mark('thrown'),
    updateEnemyProjectiles: mark('projectiles'), syncConstructionStages: mark('stages'), aimRemoval: mark('aim'),
  };
  return { calls, context, deps, live, world, station, save, toast, worker, environment, updateMovement,
    updateWildlifeSpy, updateRest, damagePlayer, effects, runtimeFrame };
}

describe('fixed-step simulation', () => {
  it('preserves update, discovery, retry, minimap and autosave ordering', () => {
    const f = fixture();
    try {
      f.context.motion.pendingGroundJump = 1000;
      f.context.session.gameMinutes = 1439.95;
      f.context.session.gameSpeed = 1;
      f.context.session.autoSaveTimer = 59.95;
      f.context.combat.animationActionTime = 0.05;
      f.context.combat.enemyHitCooldown = 0.05;
      f.context.population.pendingAdditionalWorkers = ['sini'];
      f.context.constructionInput.toolMode = 'remove';
      f.context.pointerInput.removalMouseAim = { x: 10, y: 20 };
      const registry = new GameSystemRegistry(f.context);
      registry.register(createSimulationSystem(f.deps));
      registry.register({ id: 'minimap', init() {}, update: () => { f.calls.push('minimap'); } });
      registry.register(autoSaveSystem);
      registry.init();

      registry.update(0.1);

      expect(f.calls).toEqual([
        'jump', 'frame', 'needs', 'effects', 'water', 'melee', 'smelting',
        'environment', 'movement', 'surface', 'frame', 'rebase', 'chunks', 'project', 'stones',
        'distance', 'toast', 'save', 'rover', 'construction', 'markers', 'npc', 'spawn', 'save',
        'entries', 'worker', 'replacements', 'storage', 'entries', 'wildlife', 'animals', 'turbines', 'animate', 'power',
        'enemies', 'thrown', 'projectiles', 'preview', 'camera', 'sky', 'occlusion', 'pose', 'fire',
        'stages', 'aim', 'hint', 'rest', 'minimap', 'save',
      ]);
      expect(f.context.session.gameMinutes).toBeCloseTo(0.05);
      expect(f.context.session.day).toBe(2);
      expect(f.context.population.additionalSpawnRetry).toBe(15);
      expect(f.station.discovered).toBe(true);
      expect(f.save).toHaveBeenCalledTimes(3);
      expect(f.save).toHaveBeenCalledWith(false);
      expect(f.context.pointerInput.removalAimTimer).toBe(0.2);
      expect(f.updateRest).toHaveBeenCalledWith(0.1, false);
      const fog = f.context.scene.fog;
      if (!(fog instanceof Fog)) throw new Error('Expected scene fog');
      expect([fog.color.getHexString(), fog.near, fog.far]).toEqual(['315e68', 2, 28]);
    } finally {
      f.world.dispose();
    }
  });

  it('does not read late-initialized runtime dependencies during registration', () => {
    const f = fixture();
    try {
      let ready = false;
      const updateEnvironment = f.deps.updateEnvironment;
      Object.defineProperty(f.deps, 'updateEnvironment', {
        get: () => {
          if (!ready) throw new Error('Environment is not initialized');
          return updateEnvironment;
        },
      });
      const registry = new GameSystemRegistry(f.context);
      registry.register(createSimulationSystem(f.deps));
      registry.init();
      ready = true;
      expect(() => registry.update(0.1)).not.toThrow();
    } finally {
      f.world.dispose();
    }
  });

  it('discovers a station replaced in shared world state', () => {
    const f = fixture();
    try {
      f.station.discovered = true;
      const replacement = createServiceStation({ x: 3, z: 3 });
      f.context.worldState.serviceStation = replacement;

      createSimulationSystem(f.deps).update(f.context, 0.1);

      expect(replacement.discovered).toBe(true);
      expect(f.toast).toHaveBeenCalledWith('Old service station discovered');
      expect(f.save).toHaveBeenCalledWith(false);
    } finally {
      f.world.dispose();
    }
  });

  it('uses the replacement world and player and retains resting and predator rules', () => {
    const f = fixture();
    const nextWorld = new World(77);
    try {
      const chunks = vi.spyOn(nextWorld, 'updateChunks').mockImplementation(() => {});
      vi.spyOn(nextWorld, 'animate').mockImplementation(() => {});
      vi.spyOn(nextWorld, 'updateTreeOcclusion').mockImplementation(() => {});
      const heightAt = vi.spyOn(nextWorld, 'heightAt').mockReturnValue(3);
      f.live.worldState.world = nextWorld;
      f.live.actorState.player = new Group();
      f.live.actorState.player.position.set(12, 4, 17);
      f.live.worldState.seed = 77;
      f.live.worldState.wildlife = [];
      f.live.actorState.playerGeographic = planetPositionToGeographic(12, 17, 4);
      f.station.discovered = true;
      const system = createSimulationSystem(f.deps);

      system.update(f.context, 0.1);

      expect(f.effects.update).toHaveBeenCalledWith(0.1, f.live.actorState.player.position, expect.any(Number), f.context.renderSettings.graphicsQuality);
      expect(chunks).toHaveBeenCalledWith(12, 17);
      expect(f.updateRest).toHaveBeenCalledWith(0.1, true);
      const wildlifeCall = f.updateWildlifeSpy.mock.calls[0];
      expect(wildlifeCall[0]).toBe(f.live.worldState.wildlife);
      expect(wildlifeCall[2]).toBe(77);
      expect(wildlifeCall[3]).toEqual({ x: 12, z: 17, geographic: f.live.actorState.playerGeographic });
      expect(wildlifeCall[4](9, 8)).toBe(3);
      expect(wildlifeCall[9]).toBe(f.context.session.gameMinutes);
      expect(heightAt).toHaveBeenCalledWith(9, 8);
      const prey = { id: 'rabbit-0', species: 'rabbit' as const, x: 13, z: 17, homeX: 13, homeZ: 17,
        heading: 0, health: 1, behavior: 'wander' as const, decisionTimer: 1, attackTimer: 0, decisions: 0 };
      wildlifeCall[10]!(prey);
      expect(f.effects.burst).toHaveBeenCalledWith(new Vector3(13, 3.6, 17), 'blood');
      wildlifeCall[10]!({ ...prey, x: 1000 });
      heightAt.mockReturnValue(NaN);
      wildlifeCall[10]!(prey);
      expect(f.effects.burst).toHaveBeenCalledOnce();
      wildlifeCall[5](4, 'wolf');
      expect(f.damagePlayer).toHaveBeenCalledExactlyOnceWith(4, 'A wolf attacked!');
      f.context.vehicleMotion.driving = true;
      wildlifeCall[5](4, 'wolf');
      expect(f.damagePlayer).toHaveBeenCalledTimes(1);
    } finally {
      nextWorld.dispose();
      f.world.dispose();
    }
  });
});
