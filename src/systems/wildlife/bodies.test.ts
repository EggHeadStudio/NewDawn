import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { AnimalState } from '../../wildlife';
import { newAutonomousNpc, type WorkerState } from '../npc/workers';
import { defeatEnemy, registerEnemyCorpseHandler } from '../aliens/defeat';
import { bodyDropSiteClear, createBodyRuntime, isBodyStateList, MAX_BODIES, type BodyState } from './bodies';
import { createWildlifeCollision, type CollisionBody } from '../../wildlife-collision';
import { planetDistanceMeters } from '../../planet';
import { advanceBodyDrop, placeShoulderedBody } from './body-motion';
import { advanceCarcasses, CARCASS_FRESH_SECONDS, CARCASS_BONES_SECONDS, CARCASS_LIFETIME_SECONDS, carcassStage } from './carcass';

function fixture() {
  const workers: Array<{ actor: THREE.Group; state: WorkerState }> = [];
  const live = {
    scene: new THREE.Scene(), player: new THREE.Group(),
    structures: [], buildings: [], animals: [] as AnimalState[],
    workerEntries: () => workers,
    heightAt: () => 0, siteClear: vi.fn(() => true),
    packRoom: vi.fn(() => 10), addFood: vi.fn(), handsAvailable: vi.fn(() => true),
    toast: vi.fn(), changed: vi.fn(),
  };
  const runtime = createBodyRuntime(live);
  return { live, workers, runtime };
}
function enemy() {
  const actor = new THREE.Group();
  actor.position.z = 1;
  actor.userData.enemyKind = 'alien';
  return actor;
}
function carcass(): AnimalState {
  return { id: 'deer-1', species: 'deer', x: 0, z: 1, homeX: 0, homeZ: 1, heading: 0,
    health: 0, carcassAge: 0, behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0 };
}

describe('finite corpse gameplay', () => {
  it('puts the torso on the animated shoulder in a rebased scene, not at the player origin', () => {
    const scene = new THREE.Scene();
    scene.position.set(-80, -5, 40);
    const player = new THREE.Group(), corpse = new THREE.Group(), arm = new THREE.Group();
    scene.add(player, corpse);
    player.position.set(82, 8, -39);
    player.rotation.y = Math.PI / 2;
    player.add(arm);
    arm.name = 'armR';
    arm.position.set(0.3, 1.5, 0.1);
    placeShoulderedBody(corpse, player, 1, 1);
    const chest = corpse.localToWorld(new THREE.Vector3(0, 1.02, 0));
    const shoulder = arm.getWorldPosition(new THREE.Vector3());
    expect(chest.distanceTo(shoulder)).toBeCloseTo(0.1, 5);
    arm.position.y += 0.15;
    placeShoulderedBody(corpse, player, 1, 1);
    expect(corpse.localToWorld(new THREE.Vector3(0, 1.02, 0)).y - chest.y).toBeCloseTo(0.15, 5);
  });

  it('accelerates a dropped body and stops it at contact without tunnelling', () => {
    const body = { height: 1.5, velocity: -0.5, pitch: 1.82, roll: 0 };
    expect(advanceBodyDrop(body, 0.1)).toBe(true);
    expect(body.height).toBeCloseTo(1.40095);
    expect(body.velocity).toBeCloseTo(-1.481);
    for (let frame = 0; frame < 60 && advanceBodyDrop(body, 1 / 60); frame++) { /* wait for contact */ }
    expect(body.height).toBe(0);
    expect(body.velocity).toBe(0);
  });
  it('uses exact half-day, day and two-day boundaries and game-speed-scaled seconds', () => {
    expect([0, CARCASS_FRESH_SECONDS - 1, CARCASS_FRESH_SECONDS, CARCASS_BONES_SECONDS - 1,
      CARCASS_BONES_SECONDS, CARCASS_LIFETIME_SECONDS - 1, CARCASS_LIFETIME_SECONDS].map(carcassStage))
      .toEqual(['fresh', 'fresh', 'decaying', 'decaying', 'bones', 'bones', 'cleanup']);
    const animals = [carcass()];
    advanceCarcasses(animals, 60 * 720);
    expect(carcassStage(animals[0].carcassAge!)).toBe('decaying');
    advanceCarcasses(animals, 60 * 720);
    expect(carcassStage(animals[0].carcassAge!)).toBe('bones');
    advanceCarcasses(animals, 60 * 1440);
    expect(animals).toEqual([]);
  });

  it('harvests real food once, preserves full carcasses when the Pack is full and refuses rotten food', () => {
    const { live, runtime } = fixture();
    live.animals.push(carcass());
    live.packRoom.mockReturnValue(2);
    expect(runtime.interact()).toBe(true);
    expect(live.animals).toHaveLength(1);
    expect(live.addFood).not.toHaveBeenCalled();
    live.packRoom.mockReturnValue(3);
    expect(runtime.hint()).toBe('Harvest carcass');
    expect(runtime.interact()).toBe(true);
    expect(live.addFood).toHaveBeenCalledExactlyOnceWith(3);
    expect(live.animals).toEqual([]);
    expect(runtime.interact()).toBe(false);
    live.animals.push({ ...carcass(), carcassAge: CARCASS_FRESH_SECONDS });
    expect(runtime.interact()).toBe(false);
    expect(live.addFood).toHaveBeenCalledTimes(1);
  });
  it('harvests only the whole food left by scavengers and never refills an exhausted carcass', () => {
    const { live, runtime } = fixture();
    live.animals.push({ ...carcass(), carcassFood: 2.4 });
    live.packRoom.mockReturnValue(2);
    expect(runtime.interact()).toBe(true);
    expect(live.addFood).toHaveBeenCalledExactlyOnceWith(2);
    live.animals.push({ ...carcass(), carcassFood: 0 });
    expect(runtime.hint()).toBeUndefined();
    expect(runtime.interact()).toBe(false);
    expect(live.addFood).toHaveBeenCalledTimes(1);
  });

  it('transfers defeats out of combat exactly once and persists carrying through reload', () => {
    const { live, runtime } = fixture();
    registerEnemyCorpseHandler(live.scene, (actor, phase) => runtime.acceptEnemy(actor, phase === 'pending'));
    const actor = enemy();
    live.scene.add(actor);
    const enemies = [actor];
    defeatEnemy(live.scene, enemies, actor);
    defeatEnemy(live.scene, enemies, actor);
    expect(live.changed).toHaveBeenCalledOnce();
    expect(enemies).toEqual([]);
    expect(runtime.snapshot()).toHaveLength(1);
    expect(runtime.interact()).toBe(true);
    expect(runtime.carrying).toBe(true);
    runtime.sync(500);
    const saved = JSON.parse(JSON.stringify(runtime.snapshot()));
    expect(isBodyStateList(saved)).toBe(true);
    const restored = fixture();
    restored.runtime.restore(saved);
    expect(restored.runtime.carrying).toBe(true);
    expect(restored.runtime.snapshot()[0].age).toBe(500);
    restored.live.siteClear.mockReturnValue(false);
    expect(restored.runtime.interact()).toBe(true);
    expect(restored.runtime.carrying).toBe(true);
    restored.live.siteClear.mockReturnValue(true);
    expect(restored.runtime.interact()).toBe(true);
    expect(restored.runtime.carrying).toBe(false);
    expect(restored.runtime.snapshot()).toHaveLength(1);
    expect(restored.runtime.snapshot()[0].y).toBe(0);
    restored.runtime.sync(CARCASS_LIFETIME_SECONDS);
    expect(restored.runtime.snapshot()).toEqual([]);
    expect(restored.live.scene.children).toEqual([]);
  });

  it('keeps worker inventory and identity while carrying and prevents resurrection after expiry/reload', () => {
    const { runtime, workers } = fixture();
    const state = { ...newAutonomousNpc(1847, 0, 1), health: 0, inventory: { food: 1, water: 2 } };
    const actor = new THREE.Group();
    actor.position.z = 1;
    workers.push({ actor, state });
    runtime.sync(60);
    expect(runtime.hint()).toBe('Carry body');
    runtime.interact();
    expect(state.inventory).toEqual({ food: 1, water: 2 });
    runtime.sync(CARCASS_LIFETIME_SECONDS);
    expect(actor.visible).toBe(false);
    expect(runtime.carrying).toBe(false);
    const saved = JSON.parse(JSON.stringify(runtime.snapshot()));
    runtime.restore(saved);
    runtime.sync(10);
    expect(actor.visible).toBe(false);
    expect(runtime.hint()).toBeUndefined();
    expect(runtime.snapshot()).toHaveLength(1);
    expect(state.inventory).toEqual({ food: 1, water: 2 });
  });

  it('requires empty hands and rejects interactions across floors', () => {
    const { live, runtime } = fixture();
    runtime.acceptEnemy(enemy());
    live.handsAvailable.mockReturnValue(false);
    runtime.interact();
    expect(runtime.carrying).toBe(false);
    live.handsAvailable.mockReturnValue(true);
    live.player.position.y = 5;
    expect(runtime.interact()).toBe(false);
    expect(runtime.carrying).toBe(false);
  });

  it('reserves exactly one non-interactable saved body during collapse without overriding its pose', () => {
    const { live, runtime } = fixture();
    registerEnemyCorpseHandler(live.scene, (actor, phase) => runtime.acceptEnemy(actor, phase === 'pending'));
    const actor = enemy();
    actor.userData.alienVariant = 'giant';
    const enemies = [actor];
    defeatEnemy(live.scene, enemies, actor);
    defeatEnemy(live.scene, enemies, actor);
    actor.rotation.z = 0.3;
    runtime.sync(50);
    expect(enemies).toEqual([actor]);
    expect(actor.rotation.z).toBe(0.3);
    expect(runtime.hint()).toBeUndefined();
    expect(runtime.inspect()[0].transitioning).toBe(true);
    const saved = JSON.parse(JSON.stringify(runtime.snapshot()));
    expect(saved).toHaveLength(1);
    const restored = fixture();
    restored.runtime.restore(saved);
    expect(restored.runtime.inspect()[0]).toMatchObject({ transitioning: false, age: 50, stage: 'fresh' });
    expect(restored.runtime.snapshot()).toHaveLength(1);
    runtime.acceptEnemy(actor, false);
    expect(runtime.snapshot()).toHaveLength(1);
    expect(runtime.inspect()[0].transitioning).toBe(false);
  });

  it('releases at the shoulder without teleporting and retains a giant when landing clearance fails', () => {
    const f = fixture();
    const actor = enemy();
    actor.userData.alienVariant = 'giant';
    f.runtime.acceptEnemy(actor);
    f.runtime.interact();
    const shoulderPose = f.runtime.inspect()[0].pose!;
    f.runtime.interact();
    const body = f.runtime.snapshot()[0];
    expect(body.carried).toBeUndefined();
    expect(body.x).toBeCloseTo(shoulderPose.x, 6);
    expect(body.z).toBeCloseTo(shoulderPose.z, 6);

    const base = fixture();
    const dropClear = vi.fn(() => false);
    const runtime = createBodyRuntime({ ...base.live, dropClear });
    runtime.acceptEnemy(enemy());
    runtime.interact();
    runtime.interact();
    expect(dropClear).toHaveBeenCalled();
    expect(runtime.carrying).toBe(true);
  });

  it('uses real collision clearance against the player, living NPCs, wildlife and vehicle', () => {
    const point = { x: 5, y: 0, z: 5 };
    const far = { x: 50, y: 0, z: 50 };
    const actors: CollisionBody[] = [];
    const animals: AnimalState[] = [];
    let player: CollisionBody = { id: 'player', pose: { position: far, bottomY: 0 }, radius: 0.35, height: 1.8 };
    const collision = createWildlifeCollision({
      animals: () => animals, actors: () => actors, player: () => ({ body: player, driving: false }),
      rover: () => null, groundY: () => 0, obstacles: () => ({ complete: true, obstacles: [] }),
    });
    const clear = () => bodyDropSiteClear(collision, point, 0.85, 0.5, far);
    expect(clear()).toBe(true);
    actors.push({ id: 'worker:aino', pose: { position: point, bottomY: 0 }, radius: 0.35, height: 1.8 });
    expect(clear()).toBe(false);
    actors.length = 0;
    animals.push({ ...carcass(), x: point.x, z: point.z, health: 3, carcassAge: undefined });
    expect(clear()).toBe(false);
    animals.length = 0;
    player = { ...player, pose: { position: point, bottomY: 0 } };
    expect(clear()).toBe(false);
    player = { ...player, pose: { position: far, bottomY: 0 } };
    expect(bodyDropSiteClear(collision, point, 0.85, 0.5, point)).toBe(false);
    expect(bodyDropSiteClear(collision, { ...point, y: 4 }, 0.85, 0.5, point)).toBe(true);
  });

  it('bounds enemy remains without deleting the carried body', () => {
    const { runtime } = fixture();
    runtime.acceptEnemy(enemy());
    runtime.interact();
    const id = runtime.snapshot()[0].id;
    for (let i = 0; i < MAX_BODIES * 2; i++) runtime.acceptEnemy(enemy());
    expect(runtime.snapshot().length).toBeLessThanOrEqual(MAX_BODIES - 72);
    expect(runtime.snapshot().find(body => body.id === id)?.carried).toBe(true);
  });

  it('validates unique finite bounded state and rejects multiple carried bodies', () => {
    const valid: BodyState = { id: 'body:1', kind: 'alien', age: 0, x: 0, y: 0, z: 0, yaw: 0, carried: true };
    expect(isBodyStateList([valid])).toBe(true);
    expect(isBodyStateList([valid, valid])).toBe(false);
    expect(isBodyStateList([valid, { ...valid, id: 'body:2' }])).toBe(false);
    expect(isBodyStateList([{ ...valid, age: -1 }])).toBe(false);
    expect(isBodyStateList([{ ...valid, x: NaN }])).toBe(false);
    expect(isBodyStateList([{ ...valid, age: CARCASS_LIFETIME_SECONDS }])).toBe(false);
    expect(isBodyStateList([{ ...valid, workerId: 'aino' }])).toBe(false);
  });

  it('exposes detached read-only diagnostics for saved age, visible pose, stage and flies', () => {
    const f = fixture();
    const runtime = createBodyRuntime({ ...f.live,
      environment: { temperatureC: 22, windMps: 1, season: 'Spring', weather: 'Clear' } });
    runtime.restore([{ id: 'body:1', kind: 'human', x: 0, y: 0, z: 1, yaw: 0, age: CARCASS_FRESH_SECONDS }]);
    const view = runtime.inspect()[0];
    expect(view).toMatchObject({ stage: 'decaying', flies: true, visible: true, transitioning: false, pose: { x: 0, z: 1 } });
    view.age = 0;
    view.pose!.x = 90;
    expect(runtime.inspect()[0].age).toBe(CARCASS_FRESH_SECONDS);
    expect(runtime.inspect()[0].pose!.x).toBe(0);
  });
});
