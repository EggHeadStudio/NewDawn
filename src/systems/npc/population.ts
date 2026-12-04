import * as THREE from 'three';
import { appearanceFromSeed, type CharacterAppearance } from '../../appearance';
import { createCharacter } from '../../assets';
import type { StructuralPiece } from '../../construction';
import type { GeographicPosition } from '../../geography';
import { resolvePlanetActorMove, type SolidBuilding } from '../../physics';
import { movePlanetPosition, planetDistanceMeters } from '../../planet';
import { STATION_RADIUS } from '../../service-station';
import type { AnimalState } from '../../wildlife';
import type { World } from '../../world';
import { newWorkerRuntime } from './runtime';
import type { PopulationState, WorkerEntry } from './population-state';
import {
  EXTRA_WORKERS, MAX_WANDERERS, advanceReplacementDelay, isWandererId, isSettlerId, newAdditionalWorker,
  newAutonomousNpc, newSecondSurvivor, newWanderer, pendingFounders, workerIdentity,
  type AdditionalWorkerId, type AdditionalWorkerState, type AutonomousNpcState,
  type SecondSurvivorState, type WorkerState,
} from './workers';

export interface PopulationDependencies {
  readonly scene: THREE.Scene;
  readonly world: Pick<World, 'heightAt' | 'collisionObstacles'>;
  readonly player: THREE.Group;
  readonly playerGeographic: GeographicPosition;
  readonly npc: THREE.Group;
  readonly vehicle: THREE.Group;
  readonly seed: number;
  readonly structures: readonly StructuralPiece[];
  readonly buildingRecords: readonly SolidBuilding[];
  readonly wildlife: AnimalState[];
  readonly enemies: THREE.Group[];
  readonly state: PopulationState;
  workerEntries(): WorkerEntry[];
  stationDistance(position: { x: number; z: number }): number;
  useAuthoredCharacter(character: THREE.Group, look: CharacterAppearance): void;
  placeWorkerOnSurface(actor: THREE.Group, state: WorkerState): void;
  saveGame(notify: boolean): Promise<boolean>;
  toast(message: string): void;
}

export function createPopulationRuntime(deps: PopulationDependencies) {
  function findSurvivorSpawn(reserved: readonly { x: number; z: number }[] = []) {
    for (let radius = 4; radius <= 30; radius += 2) {
      for (let angle = 0; angle < 360; angle += 30) {
        const point = movePlanetPosition(deps.player.position, angle, radius, deps.playerGeographic);
        const ground = deps.world.heightAt(point.x, point.z);
        const heights = [ground, deps.world.heightAt(point.x + 0.8, point.z), deps.world.heightAt(point.x, point.z + 0.8)];
        if (heights.some(height => !Number.isFinite(height)) || ground <= 0.6
          || Math.abs(heights[1] - ground) > 0.5 || Math.abs(heights[2] - ground) > 0.5
          || planetDistanceMeters(point, deps.npc.position) < 2 || planetDistanceMeters(point, deps.vehicle.position) < 3
          || deps.workerEntries().some(({ actor }) => planetDistanceMeters(point, actor.position) < 2)
          || reserved.some(person => planetDistanceMeters(point, person) < 2)
          || deps.stationDistance(point) < STATION_RADIUS + 1
          || deps.structures.some(piece => planetDistanceMeters(point, piece) < 2)
          || resolvePlanetActorMove(point.x, point.z, point.x, point.z, ground, deps.structures, deps.buildingRecords).blocked) continue;
        const obstacles = deps.world.collisionObstacles({ from: point, to: point, radius: 0.45, limit: 64 });
        if (!obstacles.complete || obstacles.obstacles.length) continue;
        if (deps.wildlife.some(animal => animal.health > 0 && planetDistanceMeters(point, animal) < 2)
          || deps.enemies.some(enemy => planetDistanceMeters(point, enemy.position) < 2)) continue;
        return point;
      }
    }
    return null;
  }

  function initializeAutonomousNpc(saved?: AutonomousNpcState, reserved: readonly { x: number; z: number }[] = []) {
    const point = saved ? null : findSurvivorSpawn(reserved);
    const state = saved ? { ...saved } : point ? newAutonomousNpc(deps.seed, point.x, point.z) : null;
    if (!state) {
      console.warn('No safe initial site for Aino near the player');
      deps.toast('No safe site found for Aino');
      return;
    }
    deps.state.autonomousNpcState = state;
    const look = { ...appearanceFromSeed(state.appearanceSeed), body: 'masculine', clothing: 'jacket',
      hair: 'short', hat: 'cap', facialHair: 'none', outfit: 'azure' } satisfies CharacterAppearance;
    deps.state.autonomousNpc = createCharacter(look);
    deps.useAuthoredCharacter(deps.state.autonomousNpc, look);
    deps.placeWorkerOnSurface(deps.state.autonomousNpc, state);
    deps.scene.add(deps.state.autonomousNpc);
    deps.state.population.push({ actor: deps.state.autonomousNpc, state, runtime: deps.state.ainoRuntime });
  }

  function initializeSecondSurvivor(saved?: SecondSurvivorState, reserved: readonly { x: number; z: number }[] = []) {
    const point = saved ? null : findSurvivorSpawn(reserved);
    const state = saved ? { ...saved } : point ? newSecondSurvivor(deps.seed, point.x, point.z) : null;
    if (!state) {
      console.warn('No safe initial site for Leena near the player');
      deps.toast('No safe site found for Leena');
      return;
    }
    deps.state.secondSurvivorState = state;
    const look = { ...appearanceFromSeed(state.appearanceSeed), body: 'feminine', clothing: 'shirt',
      hair: 'long', hairColor: 'red', hat: 'none', facialHair: 'none', outfit: 'ember' } satisfies CharacterAppearance;
    deps.state.secondSurvivor = createCharacter(look);
    deps.useAuthoredCharacter(deps.state.secondSurvivor, look);
    deps.placeWorkerOnSurface(deps.state.secondSurvivor, state);
    deps.scene.add(deps.state.secondSurvivor);
    deps.state.population.push({ actor: deps.state.secondSurvivor, state, runtime: deps.state.secondRuntime });
  }

  function initializeAdditionalWorkers(saved?: AdditionalWorkerState[], pending?: AdditionalWorkerId[], expanded = false) {
    if (saved) {
      for (const state of saved) installAdditionalWorker({ ...state });
    }
    deps.state.pendingAdditionalWorkers = pendingFounders(saved, pending, expanded);
    spawnPendingAdditionalWorkers();
    deps.state.additionalSpawnRetry = 15;
    if (deps.state.pendingAdditionalWorkers.length) {
      console.warn('No safe initial site for additional workers:', deps.state.pendingAdditionalWorkers.join(', '));
      deps.toast('Some survivors are waiting for a safe site');
    }
  }

  function spawnPendingAdditionalWorkers() {
    let spawned = false;
    for (const definition of EXTRA_WORKERS) {
      if (!deps.state.pendingAdditionalWorkers.includes(definition.id)) continue;
      const point = findSurvivorSpawn();
      // Every pending founder uses the same search; retry once, not once per unsited person.
      if (!point) break;
      installAdditionalWorker(newAdditionalWorker(deps.seed, definition, point.x, point.z, deps.state.seededFounders));
      deps.state.pendingAdditionalWorkers = deps.state.pendingAdditionalWorkers.filter(id => id !== definition.id);
      spawned = true;
    }
    return spawned;
  }

  function installAdditionalWorker(state: AdditionalWorkerState) {
    const seeded = appearanceFromSeed(state.appearanceSeed);
    const look = workerIdentity(state)?.appearance ?? (state.id !== 'sini' && state.id !== 'kaisa'
      ? (isWandererId(state.id) || seeded.body === 'masculine' ? seeded : { ...seeded, facialHair: 'none' as const })
      : { ...appearanceFromSeed(state.appearanceSeed), body: 'feminine' as const,
        facialHair: 'none' as const, clothing: state.id === 'sini' ? 'jacket' as const : 'shirt' as const,
        outfit: state.id === 'sini' ? 'sage' as const : 'ember' as const });
    const actor = createCharacter(look);
    deps.useAuthoredCharacter(actor, look);
    deps.placeWorkerOnSurface(actor, state);
    deps.scene.add(actor);
    deps.state.population.push({ actor, state, runtime: newWorkerRuntime() });
  }

  function updateWorkerReplacements(dt: number) {
    const ready: WorkerState[] = [];
    let countdownChanged = false;
    let reachedReady = false;
    for (const { state } of deps.workerEntries()) {
      if (isSettlerId(state.id)) continue;
      if ((state.health ?? 100) > 0 || state.replacement?.successor) continue;
      const previous = state.replacement?.remaining;
      if (advanceReplacementDelay(state, dt)) {
        ready.push(state);
        if (previous !== 0) reachedReady = true;
      } else if (previous !== state.replacement?.remaining) countdownChanged = true;
    }
    if (!countdownChanged) {
      deps.state.replacementSaveTimer = 0;
    } else deps.state.replacementSaveTimer += dt;
    if (reachedReady || deps.state.replacementSaveTimer >= 5) {
      deps.state.replacementSaveTimer = 0;
      void deps.saveGame(false);
    }
    deps.state.replacementRetry = Math.max(0, deps.state.replacementRetry - dt);
    if (!ready.length || deps.state.replacementRetry > 0) return;
    deps.state.replacementRetry = 15;
    const highest = Math.max(0, ...deps.workerEntries().map(({ state }) =>
      isWandererId(state.id) ? Number(state.id.slice(9)) : 0));
    if (highest >= MAX_WANDERERS || deps.workerEntries().filter(e => e.state.id !== 'aino' && e.state.id !== 'leena').length
      + deps.state.pendingAdditionalWorkers.length >= EXTRA_WORKERS.length + MAX_WANDERERS) {
      console.warn('Wanderer population limit reached; deceased survivors remain in the world');
      return;
    }
    const point = findSurvivorSpawn();
    if (!point) {
      console.warn('No safe site found for a replacement wanderer; arrival will be retried');
      return;
    }
    const parent = ready[0];
    const successor = newWanderer(deps.seed, highest + 1, parent.id, point.x, point.z);
    parent.replacement!.successor = successor.id;
    installAdditionalWorker(successor);
    void deps.saveGame(false);
  }

  return {
    initializeAutonomousNpc, initializeSecondSurvivor, initializeAdditionalWorkers,
    spawnPendingAdditionalWorkers, updateWorkerReplacements, installAdditionalWorker,
  };
}
