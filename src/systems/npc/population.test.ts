import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { disposeCharacter } from '../../characters';
import { planetPositionToGeographic } from '../../planet';
import type { CollisionQueryResult } from '../../wildlife-collision';
import { createPopulationRuntime, type PopulationDependencies } from './population';
import { createPopulationState } from './population-state';
import { EXTRA_WORKERS, newAdditionalWorker, newAutonomousNpc, newSecondSurvivor } from './workers';

const actors: THREE.Group[] = [];

function fixture() {
  let clear = false;
  const player = new THREE.Group();
  const npc = new THREE.Group();
  const vehicle = new THREE.Group();
  npc.position.set(-100, 0, -100);
  vehicle.position.set(100, 0, 100);
  const state = createPopulationState();
  const saveGame = vi.fn(async () => true);
  const toast = vi.fn();
  const deps: PopulationDependencies = {
    scene: new THREE.Scene(),
    world: {
      heightAt: () => 2,
      collisionObstacles: (): CollisionQueryResult => clear
        ? { complete: true, obstacles: [] } : { complete: false, reason: 'unavailable' },
    },
    player,
    playerGeographic: planetPositionToGeographic(0, 0),
    npc,
    vehicle,
    seed: 1847,
    structures: [],
    buildingRecords: [],
    wildlife: [],
    enemies: [],
    state,
    workerEntries: () => state.population,
    stationDistance: () => Infinity,
    useAuthoredCharacter: actor => { actors.push(actor); },
    placeWorkerOnSurface: (actor, state) => {
      state.y = 2;
      actor.position.set(state.x, state.y, state.z);
    },
    saveGame,
    toast,
  };
  return { deps, saveGame, toast, setClear: (value: boolean) => { clear = value; }, ...createPopulationRuntime(deps) };
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const actor of actors.splice(0)) disposeCharacter(actor);
});

describe('survivor population runtime', () => {
  it('does not spawn a survivor where terrain or nearby slope is unavailable', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let samples = 0;
    for (const heightAt of [() => NaN, () => ++samples % 3 === 0 ? NaN : 2]) {
      const f = fixture();
      f.setClear(true);
      f.deps.world.heightAt = heightAt;
      f.initializeAutonomousNpc();
      expect(f.deps.state.population).toHaveLength(0);
      expect(f.toast).toHaveBeenCalledWith('No safe site found for Aino');
    }
  });

  it('retains a saved founder and retries unsited legacy founders when collision data becomes safe', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = fixture();
    const saved = newAdditionalWorker(1847, EXTRA_WORKERS[0], -10, -10);
    f.initializeAdditionalWorkers([saved]);
    expect(f.deps.state.population.map(entry => entry.state.name)).toEqual(['Sini']);
    expect(f.deps.state.pendingAdditionalWorkers).toEqual(EXTRA_WORKERS.slice(2).map(worker => worker.id));
    expect(f.toast).toHaveBeenCalledWith('Some survivors are waiting for a safe site');
    expect(f.deps.state.additionalSpawnRetry).toBe(15);

    f.setClear(true);
    expect(f.spawnPendingAdditionalWorkers()).toBe(true);
    expect(f.deps.state.pendingAdditionalWorkers).toEqual([]);
    expect(f.deps.state.population.map(entry => entry.state.id)).toEqual([
      'sini', ...EXTRA_WORKERS.slice(2).map(worker => worker.id),
    ]);
    expect(f.deps.state.population[0].state.name).toBe('Sini');
    expect(f.spawnPendingAdditionalWorkers()).toBe(false);
  });

  it('keeps both deceased survivors and assigns distinct replacement lineages', () => {
    const f = fixture();
    f.setClear(true);
    const aino = newAutonomousNpc(1847, 0, 0);
    const leena = newSecondSurvivor(1847, 10, 0);
    aino.health = 0;
    leena.health = 0;
    aino.replacement = { remaining: 0 };
    leena.replacement = { remaining: 0 };
    f.initializeAutonomousNpc(aino);
    f.initializeSecondSurvivor(leena);

    f.updateWorkerReplacements(0);
    expect(f.deps.state.autonomousNpcState?.replacement?.successor).toBe('wanderer-1');
    expect(f.deps.state.secondSurvivorState?.replacement?.successor).toBeUndefined();
    f.updateWorkerReplacements(14);
    expect(f.deps.state.population).toHaveLength(3);
    f.updateWorkerReplacements(1);
    expect(f.deps.state.secondSurvivorState?.replacement?.successor).toBe('wanderer-2');
    expect(f.deps.state.population.map(entry => entry.state.id)).toEqual(['aino', 'leena', 'wanderer-1', 'wanderer-2']);
    expect(f.deps.state.population.slice(2).map(entry => 'replacementOf' in entry.state && entry.state.replacementOf))
      .toEqual(['aino', 'leena']);
    expect(f.saveGame).toHaveBeenCalledTimes(2);
  });
});
