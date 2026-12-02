import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createPopulationState, resetPopulationState } from './population-state';
import { newWorkerRuntime } from './runtime';
import { EXTRA_WORKERS, newAdditionalWorker, newAutonomousNpc, newSecondSurvivor } from './workers';

describe('population state reset', () => {
  it('disposes each actor, keeps the shared list and selection, and resets retry state', () => {
    const state = createPopulationState();
    const scene = new THREE.Scene();
    const actors = Array.from({ length: 3 }, () => {
      const actor = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
      actor.add(mesh);
      scene.add(actor);
      return { actor, geometryDispose: vi.spyOn(mesh.geometry, 'dispose'), materialDispose: vi.spyOn(mesh.material, 'dispose') };
    });
    const aino = newAutonomousNpc(1847, 0, 0);
    const leena = newSecondSurvivor(1847, 1, 0);
    const sini = newAdditionalWorker(1847, EXTRA_WORKERS[0], 2, 0);
    state.autonomousNpc = actors[0].actor;
    state.autonomousNpcState = aino;
    state.secondSurvivor = actors[1].actor;
    state.secondSurvivorState = leena;
    state.population.push(
      { actor: actors[0].actor, state: aino, runtime: state.ainoRuntime },
      { actor: actors[1].actor, state: leena, runtime: state.secondRuntime },
      { actor: actors[2].actor, state: sini, runtime: newWorkerRuntime() },
    );
    state.selectedWorker = 'sini';
    state.pendingAdditionalWorkers = ['kaisa'];
    state.seededFounders = true;
    state.additionalSpawnRetry = 4;
    state.replacementRetry = 5;
    state.replacementSaveTimer = 3;
    const population = state.population;
    const oldAinoRuntime = state.ainoRuntime;
    const oldSecondRuntime = state.secondRuntime;

    resetPopulationState(state, scene);

    expect(state.population).toBe(population);
    expect(population).toHaveLength(0);
    expect(scene.children).toHaveLength(0);
    for (const actor of actors) {
      expect(actor.geometryDispose).toHaveBeenCalledOnce();
      expect(actor.materialDispose).toHaveBeenCalledOnce();
    }
    expect(state.autonomousNpc).toBeNull();
    expect(state.autonomousNpcState).toBeNull();
    expect(state.secondSurvivor).toBeNull();
    expect(state.secondSurvivorState).toBeNull();
    expect(state.selectedWorker).toBe('sini');
    expect(state.pendingAdditionalWorkers).toEqual([]);
    expect(state.seededFounders).toBe(false);
    expect([state.additionalSpawnRetry, state.replacementRetry, state.replacementSaveTimer]).toEqual([0, 0, 0]);
    expect(state.ainoRuntime).not.toBe(oldAinoRuntime);
    expect(state.secondRuntime).not.toBe(oldSecondRuntime);
  });
});
