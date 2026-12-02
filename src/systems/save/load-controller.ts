import { isSaveData, type SaveData } from '../../save';

interface LoadControllerDependencies {
  readonly residenceSaveBarrier: Promise<void> | null;
  whenIdle(): Promise<void>;
  read(): Promise<unknown>;
  markLoaded(save: SaveData): void;
  restoreDive(save: SaveData): void;
  backupLegacy(save: SaveData): Promise<void>;
  restoreWorld(save: SaveData): void;
  toast(message: string): void;
  logError(error: unknown): void;
}

export function createLoadController(deps: LoadControllerDependencies) {
  async function loadGame() {
    try {
      if (deps.residenceSaveBarrier) await deps.residenceSaveBarrier;
      await (0, deps.whenIdle)();
      const saved = await (0, deps.read)();
      if (!saved) { (0, deps.toast)('No saved world found'); return false; }
      if (!isSaveData(saved)) { (0, deps.toast)('Save is invalid or from an unsupported version'); return false; }
      (0, deps.markLoaded)(saved);
      (0, deps.restoreDive)(saved);
      if (!saved.axeRequiresCrafting || saved.version < 13) {
        await (0, deps.backupLegacy)(saved);
      }
      (0, deps.restoreWorld)(saved);
      return true;
    } catch (error) {
      (0, deps.logError)(error);
      (0, deps.toast)('Could not load local save');
      return false;
    }
  }

  return { loadGame };
}
