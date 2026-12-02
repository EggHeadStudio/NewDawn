import type * as THREE from 'three';
import { disposeCharacter } from '../../characters';
import { newWorkerRuntime, type WorkerRuntime } from './runtime';
import type {
  AdditionalWorkerId, AutonomousNpcState, SecondSurvivorState, WorkerState,
} from './workers';

export type WorkerEntry = { actor: THREE.Group; state: WorkerState; runtime: WorkerRuntime };

export interface PopulationState {
  population: WorkerEntry[];
  autonomousNpcState: AutonomousNpcState | null;
  autonomousNpc: THREE.Group | null;
  secondSurvivorState: SecondSurvivorState | null;
  secondSurvivor: THREE.Group | null;
  selectedWorker: WorkerState['id'];
  ainoRuntime: WorkerRuntime;
  secondRuntime: WorkerRuntime;
  pendingAdditionalWorkers: AdditionalWorkerId[];
  seededFounders: boolean;
  additionalSpawnRetry: number;
  replacementRetry: number;
  replacementSaveTimer: number;
}

export function createPopulationState(): PopulationState {
  return {
    autonomousNpcState: null, autonomousNpc: null, secondSurvivorState: null, secondSurvivor: null,
    selectedWorker: 'aino', ainoRuntime: newWorkerRuntime(), secondRuntime: newWorkerRuntime(),
    population: [], pendingAdditionalWorkers: [], seededFounders: false,
    additionalSpawnRetry: 0, replacementRetry: 0, replacementSaveTimer: 0,
  };
}

export function resetPopulationState(state: PopulationState, scene: Pick<THREE.Scene, 'remove'>) {
  if (state.autonomousNpc) {
    scene.remove(state.autonomousNpc);
    disposeCharacter(state.autonomousNpc);
  }
  state.autonomousNpc = null;
  state.autonomousNpcState = null;
  if (state.secondSurvivor) {
    scene.remove(state.secondSurvivor);
    disposeCharacter(state.secondSurvivor);
  }
  state.secondSurvivor = null;
  state.secondSurvivorState = null;
  for (const entry of state.population) {
    if (entry.state.id === 'aino' || entry.state.id === 'leena') continue;
    scene.remove(entry.actor);
    disposeCharacter(entry.actor);
  }
  state.population.length = 0;
  state.pendingAdditionalWorkers = [];
  state.seededFounders = false;
  state.additionalSpawnRetry = 0;
  state.replacementRetry = 0;
  state.replacementSaveTimer = 0;
  state.ainoRuntime = newWorkerRuntime();
  state.secondRuntime = newWorkerRuntime();
}
