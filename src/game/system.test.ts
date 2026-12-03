import { describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera, Scene } from 'three';
import type { SaveData } from '../save';
import { World } from '../world';
import type { GameContext } from './context';
import { createPlayerMotionState } from './player-motion';
import { createCameraInputState } from './camera-input';
import { createGameSessionState } from './session';
import { createConstructionInputState } from './construction-input';
import { createVehicleMotionState } from './vehicle-motion';
import { createCombatState } from './combat-state';
import { createPointerInputState } from './pointer-input';
import { createRoofState } from './roof-state';
import { createRenderSettings } from './render-settings';
import { createPopulationState } from '../systems/npc/population-state';
import { createInventoryState } from '../systems/inventory/state';
import { createSurvivalState } from '../systems/survival/state';
import { createCharacterProfile } from '../systems/character/profile';
import { autoSaveSystem } from '../systems/save/autosave';
import { createHandTorch } from '../systems/fire/renderer';
import { GameSystemRegistry, type GameSystem } from './system';
import { createWorldRuntimeState } from './world-state';
import { createActorState } from './actor-state';
import { createConstructionState } from './construction-state';

function fixture() {
  const world = new World(1847);
  const worldState = createWorldRuntimeState(1847, world);
  const vehicle = new Group();
  const actorState = createActorState(new Group(), new Group(), createHandTorch(), vehicle);
  const context: GameContext = {
    scene: new Scene(),
    camera: new PerspectiveCamera(),
    get player() { return actorState.player; },
    motion: createPlayerMotionState(),
    cameraInput: createCameraInputState({}),
    session: createGameSessionState(),
    constructionInput: createConstructionInputState(),
    vehicleMotion: createVehicleMotionState(),
    combat: createCombatState(),
    pointerInput: createPointerInputState(),
    roof: createRoofState(),
    renderSettings: createRenderSettings(false),
    population: createPopulationState(),
    inventory: createInventoryState(),
    survival: createSurvivalState(),
    characterProfile: createCharacterProfile(1847),
    actorState,
    worldState,
    constructionState: createConstructionState(),
    get world() { return worldState.world; },
    save: { save: async () => true, load: async () => true },
    ui: { root: { querySelector: () => null }, toast() {} },
    events: new EventTarget(),
    entities: { vehicle, driving: false, buildings: [], enemies: [], get wildlife() { return worldState.wildlife; } },
  };
  const snapshot: SaveData = {
    version: 1, seed: 1847, outfit: 'ember',
    player: { x: 0, z: 5 }, npc: { x: -4, z: 2 }, vehicle: { x: 8, z: 4 },
    resources: { wood: 3, stone: 2, food: 3, water: 3 },
    buildings: [], terrain: {}, calendar: { minute: 360, day: 1 },
  };
  return { context, snapshot, world };
}

describe('game system registry', () => {
  it('autosaves only after the active timer exceeds one minute', () => {
    const { context, world } = fixture();
    try {
      const notifications: boolean[] = [];
      context.save.save = async notify => { notifications.push(notify); return true; };
      context.session.autoSaveTimer = 59.5;

      autoSaveSystem.update(context, 0.5);
      expect(context.session.autoSaveTimer).toBe(60);
      expect(notifications).toEqual([]);
      autoSaveSystem.update(context, 0.1);
      expect(context.session.autoSaveTimer).toBe(0);
      expect(notifications).toEqual([false]);
    } finally {
      world.dispose();
    }
  });

  it('shares current player motion between systems in update order', () => {
    const { context, world } = fixture();
    try {
      const observed: boolean[] = [];
      const registry = new GameSystemRegistry(context);
      registry.register({
        id: 'movement', init() {},
        update(ctx) { ctx.motion.prone = !ctx.motion.prone; },
      });
      registry.register({
        id: 'animation', init() {},
        update(ctx) { observed.push(ctx.motion.prone); },
      });
      registry.init();
      registry.update(0.05);
      registry.update(0.05);
      expect(observed).toEqual([true, false]);
    } finally {
      world.dispose();
    }
  });

  it('shares camera input state between systems', () => {
    const { context, world } = fixture();
    try {
      const observed: number[] = [];
      const registry = new GameSystemRegistry(context);
      registry.register({
        id: 'camera', init() {},
        update(ctx) { ctx.cameraInput.cameraAngle += 0.1; },
      });
      registry.register({
        id: 'movement', init() {},
        update(ctx) { observed.push(ctx.cameraInput.cameraAngle); },
      });
      const original = context.cameraInput.cameraAngle;
      registry.init();
      registry.update(0.05);
      expect(observed).toEqual([original + 0.1]);
    } finally {
      world.dispose();
    }
  });

  it('shares the active session clock between systems', () => {
    const { context, world } = fixture();
    try {
      const observed: number[] = [];
      const registry = new GameSystemRegistry(context);
      registry.register({
        id: 'clock', init() {},
        update(ctx, dt) { ctx.session.gameMinutes += dt * ctx.session.gameSpeed; },
      });
      registry.register({
        id: 'observer', init() {},
        update(ctx) { observed.push(ctx.session.gameMinutes); },
      });
      const initial = context.session.gameMinutes;
      registry.init();
      registry.update(0.5);
      expect(observed).toEqual([initial + 0.5 * context.session.gameSpeed]);
    } finally {
      world.dispose();
    }
  });

  it('shares construction input between systems', () => {
    const { context, world } = fixture();
    try {
      const observed: string[] = [];
      const registry = new GameSystemRegistry(context);
      registry.register({
        id: 'selection', init() {},
        update(ctx) { ctx.constructionInput.toolMode = 'paint'; ctx.constructionInput.paintErase = true; },
      });

      registry.register({
        id: 'observer', init() {},
        update(ctx) { observed.push(`${ctx.constructionInput.toolMode}:${ctx.constructionInput.paintErase}`); },
      });
      registry.init();
      registry.update(0.5);
      expect(observed).toEqual(['paint:true']);
    } finally {
      world.dispose();
    }
  });

  it('shares roof settings and pending requests between systems', () => {
    const { context, world } = fixture();
    try {
      const observed: string[] = [];
      const registry = new GameSystemRegistry(context);
      registry.register({
        id: 'planner', init() {},
        update(ctx) {
          ctx.roof.roofStyle = 'single';
          ctx.roof.pendingRoofs.set('room', { y: 2, level: 0 });
        },
      });
      registry.register({
        id: 'observer', init() {},
        update(ctx) { observed.push(`${ctx.roof.roofStyle}:${ctx.roof.pendingRoofs.get('room')?.y}`); },
      });
      registry.init();
      registry.update(0.05);
      expect(observed).toEqual(['single:2']);
    } finally {
      world.dispose();
    }
  });

  it('shares vehicle motion between systems', () => {
    const { context, world } = fixture();
    try {
      const observed: number[] = [];
      const registry = new GameSystemRegistry(context);
      registry.register({
        id: 'vehicle', init() {},
        update(ctx) { ctx.vehicleMotion.driving = true; ctx.vehicleMotion.vehicleSpeed = 4; },
      });
      registry.register({
        id: 'observer', init() {},
        update(ctx) { if (ctx.vehicleMotion.driving) observed.push(ctx.vehicleMotion.vehicleSpeed); },
      });
      registry.init();
      registry.update(0.5);
      expect(observed).toEqual([4]);
    } finally {
      world.dispose();
    }
  });

  it('runs lifecycle hooks in registration order and disposes in reverse', () => {
    const { context, snapshot, world } = fixture();
    try {
      const calls: string[] = [];
      const system = (id: string): GameSystem => ({
        id,
        init: ctx => { expect(ctx).toBe(context); calls.push(`${id}:init`); },
        update: (ctx, dt) => { expect(ctx).toBe(context); calls.push(`${id}:update:${dt}`); },
        onSave: (ctx, save) => { expect(ctx).toBe(context); expect(save).toBe(snapshot); calls.push(`${id}:save`); },
        onLoad: (ctx, save) => { expect(ctx).toBe(context); expect(save).toBe(snapshot); calls.push(`${id}:load`); },
        dispose: ctx => { expect(ctx).toBe(context); calls.push(`${id}:dispose`); },
      });
      const registry = new GameSystemRegistry(context);
      registry.register(system('first'));
      registry.register(system('second'));
      registry.init();
      registry.update(0.05);
      registry.onSave(snapshot);
      registry.onLoad(snapshot);
      registry.dispose();
      expect(calls).toEqual([
        'first:init', 'second:init', 'first:update:0.05', 'second:update:0.05',
        'first:save', 'second:save', 'first:load', 'second:load', 'second:dispose', 'first:dispose',
      ]);
    } finally {
      world.dispose();
    }
  });

  it('rejects duplicate systems and lifecycle calls in the wrong state', () => {
    const { context, world } = fixture();
    try {
      const registry = new GameSystemRegistry(context);
      const system: GameSystem = { id: 'map', init() {}, update() {} };
      expect(() => registry.update(1)).toThrow('Game systems are not running');
      registry.register(system);
      expect(() => registry.register(system)).toThrow('Duplicate system: map');
      registry.init();
      expect(() => registry.init()).toThrow('Cannot initialize systems twice');
      expect(() => registry.register({ ...system, id: 'other' })).toThrow('Cannot register systems after initialization');
      registry.dispose();
      expect(() => registry.update(1)).toThrow('Game systems are not running');
    } finally {
      world.dispose();
    }
  });
});
