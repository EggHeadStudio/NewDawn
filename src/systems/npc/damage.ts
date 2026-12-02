import type { StructuralPiece } from '../../construction';
import { vacateDeadOwner } from '../ownership/residence-ownership';
import type { WorkerRuntime } from './runtime';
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

  function hurtWorkerByAlien(entry: WorkerEntry, damage: number) {
    if (!damageAutonomousNpc(entry.state, damage)) return;
    if (vacateDeadOwner(deps.structures, entry.state)) (0, deps.refreshConstruction)();
    entry.runtime.blockedTime = 0;
    const name = workerDisplayName(entry.state);
    (0, deps.toast)((entry.state.health ?? 0) === 0 ? `${name} has died` : `An alien attacked ${name}`);
    void (0, deps.saveGame)(false);
  }

  return { hurtWorker, hurtWorkerByAlien };
}
