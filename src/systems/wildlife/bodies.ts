import * as THREE from 'three';
import { createCharacter, disposeCharacter } from '../../characters';
import { createEnemy } from '../../enemies';
import { attachAuthoredAlien } from '../../authored-alien';
import { floorSurface, type StructuralPiece } from '../../construction';
import { buildingBlocks, rayIsObstructed, structuralPieceBlocks, type SolidBuilding } from '../../physics';
import { movePlanetPosition, nearestPlanetPosition, planetDistanceMeters, PLANET_WIDTH } from '../../planet';
import type { AnimalState } from '../../wildlife';
import type { WorkerState } from '../npc/workers';
import { isWorkerId, workerDisplayName } from '../npc/workers';
import { alienVariants } from '../aliens/variants';
import { createCarcassVisuals } from './carcass-visual';
import { carcassStage, CARCASS_FRESH_SECONDS, CARCASS_LIFETIME_SECONDS, type CarcassStage } from './carcass';
import type { WildlifeEnvironment } from './environment';
import type { WildlifeCollision } from '../../wildlife-collision';
import { advanceBodyDrop, placeShoulderedBody, poseLimpBody, releaseLimpBody, type BodyDrop } from './body-motion';

export interface BodyState {
  id: string;
  kind: 'human' | 'alien';
  variant?: 'small' | 'stalker' | 'giant';
  workerId?: WorkerState['id'];
  x: number; y: number; z: number; yaw: number;
  age: number;
  carried?: true;
}
export const MAX_BODIES = 160;
export interface BodyDebugState extends BodyState {
  transitioning: boolean;
  falling: boolean;
  pose: { x: number; y: number; z: number; pitch: number; yaw: number; roll: number } | null;
  visible: boolean;
  stage: CarcassStage;
  flies: boolean;
}

/** Stationary, fail-closed query includes living actors and animals, not just nature. */
export function bodyDropSiteClear(collision: Pick<WildlifeCollision, 'moveBody'>,
  point: { x: number; y: number; z: number }, radius: number, height: number,
  vehicle: { x: number; y: number; z: number }) {
  if (point.y < vehicle.y + 1.6 && point.y + height > vehicle.y
    && planetDistanceMeters(point, vehicle) < radius + 2) return false;
  const pose = { position: { x: point.x, z: point.z }, bottomY: point.y };
  return collision.moveBody({ body: { id: 'corpse-drop', pose, radius, height }, to: pose, dt: 0 }).status === 'clear';
}

export function isBodyStateList(value: unknown): value is BodyState[] {
  if (!Array.isArray(value) || value.length > MAX_BODIES) return false;
  const ids = new Set<string>();
  let carried = 0;
  return value.every(body => {
    if (!body || typeof body !== 'object' || typeof body.id !== 'string' || body.id.length > 100
      || ids.has(body.id) || !['human', 'alien'].includes(body.kind)
      || !['x', 'y', 'z', 'yaw', 'age'].every(key => typeof body[key] === 'number' && Number.isFinite(body[key]))
      || Math.abs(body.x) > PLANET_WIDTH * 2 || Math.abs(body.z) > PLANET_WIDTH * 2 || Math.abs(body.y) > 10000
      || body.age < 0 || body.age > CARCASS_LIFETIME_SECONDS
      || (body.workerId === undefined && !/^body:[1-9]\d{0,8}$/.test(body.id))
      || (body.variant !== undefined && !['small', 'stalker', 'giant'].includes(body.variant))
      || (body.workerId !== undefined && (!isWorkerId(body.workerId) || body.id !== `worker:${body.workerId}` || body.kind !== 'human'))
      || (body.carried !== undefined && body.carried !== true)
      || (body.carried && (++carried > 1 || body.age >= CARCASS_LIFETIME_SECONDS))) return false;
    ids.add(body.id);
    return true;
  });
}

interface BodyDependencies {
  scene: THREE.Scene;
  readonly player: THREE.Group;
  readonly structures: readonly StructuralPiece[];
  readonly buildings: readonly SolidBuilding[];
  readonly animals: AnimalState[];
  readonly environment?: WildlifeEnvironment;
  workerEntries(): Array<{ actor: THREE.Group; state: WorkerState }>;
  openWorkerLoot?(id: WorkerState['id']): void;
  heightAt(x: number, z: number): number;
  /** Includes station/natural collision and fails closed on unavailable terrain. */
  siteClear(x: number, y: number, z: number): boolean;
  dropClear?(point: { x: number; y: number; z: number }, radius: number, height: number): boolean;
  packRoom(): number;
  addFood(amount: number): void;
  handsAvailable(): boolean;
  prepareHands?(): void;
  toast(message: string): void;
  changed(): void;
}

/** Finite bodies; dead worker records remain authoritative for inventory/identity.
 * Expired worker entries are tombstones, preventing corpse resurrection on reload. */
export function createBodyRuntime(deps: BodyDependencies) {
  const bodies: BodyState[] = [];
  const models = new Map<string, THREE.Group>();
  const owned = new Set<string>();
  const transitioning = new Set<string>();
  const drops = new Map<string, BodyDrop>();
  let lift = 1;
  const visuals = createCarcassVisuals(deps.scene);
  let serial = 0;

  function registerWorkers() {
    for (const { actor, state } of deps.workerEntries()) {
      if ((state.health ?? 100) > 0) continue;
      const id = `worker:${state.id}`;
      if (!bodies.some(body => body.id === id) && bodies.length < MAX_BODIES) {
        bodies.push({ id, kind: 'human', workerId: state.id, x: actor.position.x, y: actor.position.y,
          z: actor.position.z, yaw: actor.rotation.y, age: 0 });
      }
      models.set(id, actor);
    }
  }
  function acceptEnemy(actor: THREE.Group, pending = false) {
    const existing = bodies.find(body => models.get(body.id) === actor);
    if (existing) {
      if (!pending) { transitioning.delete(existing.id); owned.add(existing.id); }
      return true;
    }
    if (bodies.filter(body => !body.workerId).length >= MAX_BODIES - 72) {
      // Keep worker tombstones and the carried body; recycle the oldest distant
      // enemy body before accepting another, never fall back to duplicated loot.
      const oldest = bodies.filter(body => !body.workerId && !body.carried).sort((a, b) => b.age - a.age)[0];
      if (!oldest) return false;
      release(oldest); bodies.splice(bodies.indexOf(oldest), 1);
    }
    const id = `body:${++serial}`;
    const variant = actor.userData.alienVariant === 'giant' ? 'giant' : actor.userData.alienVariant === 'stalker' ? 'stalker' : 'small';
    bodies.push({ id, kind: actor.userData.enemyKind === 'alien' ? 'alien' : 'human', variant,
      x: actor.position.x, y: actor.position.y, z: actor.position.z, yaw: actor.rotation.y, age: 0 });
    models.set(id, actor);
    if (pending) transitioning.add(id);
    else owned.add(id);
    deps.changed();
    return true;
  }
  function release(body: BodyState) {
    drops.delete(body.id);
    visuals.remove(body.id);
    const actor = models.get(body.id);
    if (actor) releaseLimpBody(actor);
    if (actor && owned.has(body.id)) { actor.removeFromParent(); disposeCharacter(actor); }
    else if (actor) actor.visible = false;
    models.delete(body.id); owned.delete(body.id); transitioning.delete(body.id);
  }
  function support(x: number, z: number, y: number) {
    return floorSurface(deps.structures, x, z, y, deps.heightAt(x, z));
  }
  function accessible(point: { x: number; y: number; z: number }) {
    const player = deps.player.position;
    return Math.abs(point.y - player.y) < 2 && !rayIsObstructed(player.x, player.y + 0.65, player.z,
      point.x, point.y + 0.25, point.z, deps.structures, deps.buildings);
  }
  function lootWorker(body: BodyState | undefined) {
    if (!deps.openWorkerLoot || !body?.workerId) return undefined;
    const state = deps.workerEntries().find(entry => entry.state.id === body.workerId)?.state;
    return state && (state.carrying || state.inventory?.food || state.inventory?.water) ? state : undefined;
  }
  function target() {
    registerWorkers();
    const candidates = [
      ...bodies.filter(body => !transitioning.has(body.id) && !drops.has(body.id) && !body.carried && body.age < CARCASS_LIFETIME_SECONDS).map(body => ({ body, animal: undefined as AnimalState | undefined,
        point: { x: body.x, y: body.y, z: body.z } })),
      ...deps.animals.filter(animal => animal.health === 0 && (animal.carcassAge ?? Infinity) < CARCASS_FRESH_SECONDS)
        .map(animal => ({ body: undefined, animal, point: { x: animal.x, y: deps.heightAt(animal.x, animal.z), z: animal.z } })),
    ];
    return candidates.map(candidate => ({ ...candidate, worker: lootWorker(candidate.body),
      distance: planetDistanceMeters(candidate.point, deps.player.position) }))
      .filter(candidate => candidate.distance < (candidate.worker ? 3 : 2.5) && accessible(candidate.point))
      .sort((a, b) => a.distance - b.distance)[0];
  }
  function hint() {
    if (bodies.some(body => body.carried)) return 'Drop body';
    const nearest = target();
    return nearest?.worker ? workerDisplayName(nearest.worker)
      : nearest ? nearest.animal ? 'Harvest carcass' : 'Carry body' : undefined;
  }
  function carry(body: BodyState) {
    if (!deps.handsAvailable()) { deps.toast('Empty your hands first'); return false; }
    deps.prepareHands?.();
    body.carried = true;
    lift = 0;
    sync(0);
    deps.toast('Carrying body — interact again to drop'); deps.changed(); return true;
  }
  function carryWorker(id: WorkerState['id']) {
    const body = bodies.find(entry => entry.workerId === id && !entry.carried && !drops.has(entry.id) && entry.age < CARCASS_LIFETIME_SECONDS);
    if (!body || bodies.some(entry => entry.carried) || planetDistanceMeters(body, deps.player.position) >= 3 || !accessible(body)) {
      deps.toast('Move closer to the survivor');
      return false;
    }
    return carry(body);
  }
  function interact() {
    const carried = bodies.find(body => body.carried);
    if (carried) {
      const player = deps.player.position;
      const bearing = deps.player.rotation.y * 180 / Math.PI;
      const extent = carried.variant === 'giant' ? 1.7 : 0.85;
      for (const offset of [0, 45, -45, 90, -90, 180]) {
        const point = movePlanetPosition(player, bearing + offset, Math.max(1.6, extent + 0.8));
        const y = support(point.x, point.z, player.y);
        const footprint = [point, ...[0, 90, 180, 270].map(angle => movePlanetPosition(point, angle, extent))];
        if (!Number.isFinite(y) || Math.abs(y - player.y) > 0.65
          || planetDistanceMeters(point, player) < extent + 0.45
          || deps.dropClear?.({ ...point, y }, extent, carried.variant === 'giant' ? 1.2 : 0.5) === false
          || footprint.some(sample =>
          Math.abs(support(sample.x, sample.z, y) - y) > 0.45
          || !deps.siteClear(sample.x, y, sample.z) || !accessible({ ...sample, y })
          || deps.structures.some(piece => structuralPieceBlocks(piece, sample.x, y, sample.z, 0.35))
          || deps.buildings.some(building => buildingBlocks(building, sample.x, sample.z, 0.35, y, 0.5)))) continue;
        const model = models.get(carried.id);
        const height = THREE.MathUtils.clamp((model?.position.y ?? player.y + 1.4) - y, 0.35, 2.4);
        drops.set(carried.id, { height, velocity: -0.5, pitch: model?.rotation.x ?? 1.82, roll: model?.rotation.z ?? 0 });
        Object.assign(carried, { x: point.x, y, z: point.z, yaw: deps.player.rotation.y });
        delete carried.carried;
        sync(0);
        deps.toast('Body dropped'); deps.changed(); return true;
      }
      deps.toast('No safe place to drop the body'); return true;
    }
    const nearest = target();
    if (!nearest) return false;
    if (nearest.animal) {
      const animal = nearest.animal;
      const yieldFood = animal.species === 'deer' ? 3 : 1;
      if (deps.packRoom() < yieldFood) { deps.toast('Pack is full'); return true; }
      const index = deps.animals.indexOf(animal);
      if (index < 0) return true;
      deps.animals.splice(index, 1);
      deps.addFood(yieldFood);
      deps.toast(`Harvested ${yieldFood} food`); deps.changed(); return true;
    }
    if (nearest.worker) deps.openWorkerLoot?.(nearest.worker.id);
    else if (nearest.body) carry(nearest.body);
    return true;
  }
  function sync(gameSeconds: number, dt = 0) {
    registerWorkers();
    lift = Math.min(1, lift + Math.max(0, dt) / 0.32);
    for (let index = bodies.length - 1; index >= 0; index--) {
      const body = bodies[index];
      body.age = Math.min(CARCASS_LIFETIME_SECONDS, body.age + Math.max(0, gameSeconds));
      if (transitioning.has(body.id)) continue;
      if (body.age >= CARCASS_LIFETIME_SECONDS) {
        delete body.carried;
        release(body);
        if (!body.workerId) bodies.splice(index, 1);
        continue;
      }
      const projected = nearestPlanetPosition(body.x, body.z, deps.player.position.x, deps.player.position.z);
      body.x = projected.x; body.z = projected.z;
      if (body.carried) { body.x = deps.player.position.x; body.y = deps.player.position.y + 0.9; body.z = deps.player.position.z; }
      else body.y = support(body.x, body.z, body.y) + (body.workerId ? 0.1 : 0);
      let model = models.get(body.id);
      if (!model) {
        if (body.workerId) continue;
        model = body.kind === 'alien' ? createEnemy('alien') : createCharacter('sage');
        if (body.kind === 'alien') attachAuthoredAlien(model, body.variant ?? 'small', alienVariants[body.variant ?? 'small']);
        models.set(body.id, model); owned.add(body.id); deps.scene.add(model);
      }
      const drop = drops.get(body.id);
      if (drop && !advanceBodyDrop(drop, dt)) drops.delete(body.id);
      const falling = drop !== undefined && drop.height > 0;
      const suspended = body.carried === true || falling;
      model.visible = body.carried === true || planetDistanceMeters(body, deps.player.position) < 60;
      model.rotation.set(falling ? drop.pitch : 0, body.yaw, falling ? drop.roll : 0, 'YXZ');
      model.position.set(body.x, body.y, body.z);
      if (body.carried) {
        const size = body.kind === 'alien' ? alienVariants[body.variant ?? 'small'].height / 1.8 : 1;
        placeShoulderedBody(model, deps.player, THREE.MathUtils.smoothstep(lift, 0, 1), size);
        body.y = model.position.y;
      } else if (falling) model.position.y += drop.height;
      if (suspended && model.visible) poseLimpBody(model);
      else releaseLimpBody(model);
      if (model.visible) visuals.update(body.id, model, body.age, model.position.y, true, performance.now(), deps.environment, suspended);
      const worker = body.workerId && deps.workerEntries().find(entry => entry.state.id === body.workerId);
      if (worker) Object.assign(worker.state, { x: body.x, y: body.y, z: body.z });
    }
  }
  function reset() {
    for (const body of bodies) release(body);
    bodies.length = 0; serial = 0; lift = 1;
  }
  function restore(saved: BodyState[] = []) {
    reset();
    bodies.push(...saved.map(body => ({ ...body })));
    serial = Math.max(0, ...bodies.map(body => Number(body.id.replace('body:', '')) || 0));
    sync(0);
  }
  return { acceptEnemy, carryWorker, interact, hint, sync, reset, restore,
    snapshot: () => { registerWorkers(); return bodies.map(body => ({ ...body })); },
    inspect: (): BodyDebugState[] => bodies.map(body => {
      const model = models.get(body.id);
      return { ...body, transitioning: transitioning.has(body.id), falling: drops.has(body.id),
        pose: model ? { x: model.position.x, y: model.position.y, z: model.position.z,
          pitch: model.rotation.x, yaw: model.rotation.y, roll: model.rotation.z } : null,
        visible: model?.visible ?? false, stage: carcassStage(body.age),
        flies: deps.scene.children.some(child => child.name === 'carcass-flies' && child.userData.carcassId === body.id && child.visible) };
    }),
    get carrying() { return bodies.some(body => body.carried); } };
}
