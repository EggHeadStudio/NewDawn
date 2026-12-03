import { Vector3, type Group } from 'three';
import type { StructuralPiece } from '../../construction';
import { vacateDeadOwner } from '../ownership/residence-ownership';
import type { WorkerRuntime } from './runtime';
import type { AnimalState } from '../../wildlife';
import { damageAutonomousNpc, hitAutonomousNpc, workerDisplayName, type WorkerState } from './workers';

type WorkerEntry = { state: WorkerState; runtime: WorkerRuntime };

interface WorkerDamageDependencies {
  readonly structures: StructuralPiece[];
  refreshConstruction(): void;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function createWorkerDamage(deps: WorkerDamageDependencies) {
  function hurtWorker(entry: WorkerEntry) {
    if (!hitAutonomousNpc(entry.state)) return;
    if (vacateDeadOwner(deps.structures, entry.state)) (0, deps.refreshConstruction)();
    entry.runtime.blockedTime = 0;
    entry.runtime.attackCooldown = 0;
    entry.runtime.grudgeSaveTimer = 0;
    const name = workerDisplayName(entry.state);
    (0, deps.toast)((entry.state.health ?? 0) === 0 ? `${name} has died` : `${name} remembers your attack`);
    void (0, deps.saveGame)(false);
  }

  function hurtWorkerByAlien(entry: WorkerEntry, damage: number, attacker: Group) {
    if (!damageAutonomousNpc(entry.state, damage)) return;
    if (vacateDeadOwner(deps.structures, entry.state)) (0, deps.refreshConstruction)();
    entry.runtime.blockedTime = 0;
    if ((entry.state.health ?? 0) > 0) {
      entry.runtime.threat = { actor: attacker, lastSeen: attacker.position.clone() };
      entry.runtime.threatMemory = 3;
    }
    const name = workerDisplayName(entry.state);
    (0, deps.toast)((entry.state.health ?? 0) === 0 ? `${name} has died` : `An alien attacked ${name}`);
    void (0, deps.saveGame)(false);
  }

  function hurtWorkerByPredator(entry: WorkerEntry, damage: number, predator: AnimalState) {
    if (!damageAutonomousNpc(entry.state, damage)) return;
    if (vacateDeadOwner(deps.structures, entry.state)) (0, deps.refreshConstruction)();
    entry.runtime.blockedTime = 0;
    if ((entry.state.health ?? 0) > 0) {
      entry.runtime.predatorThreat = { animal: predator,
        lastSeen: new Vector3(predator.x, entry.state.y ?? 0, predator.z) };
      entry.runtime.predatorMemory = 3;
    }
    const name = workerDisplayName(entry.state);
    (0, deps.toast)((entry.state.health ?? 0) === 0 ? `${name} has died` : `A predator attacked ${name}`);
    void (0, deps.saveGame)(false);
  }

  return { hurtWorker, hurtWorkerByAlien, hurtWorkerByPredator };
}
