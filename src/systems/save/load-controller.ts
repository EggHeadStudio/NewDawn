import { isSaveData, type SaveData } from '../../save';
import { loadEarthTerrain, type EarthTerrain } from '../terrain/earth';

interface LoadControllerDependencies {
  readonly residenceSaveBarrier: Promise<void> | null;
  whenIdle(): Promise<void>;
  read(): Promise<unknown>;
  markLoaded(save: SaveData): void;
  restoreDive(save: SaveData): void;
  backupLegacy(save: SaveData): Promise<void>;
  restoreWorld(save: SaveData, earthTerrain?: EarthTerrain): void;
  toast(message: string): void;
  logError(error: unknown): void;
}

export const CLASSIC_SAVE_MESSAGE = 'Classic saves are not supported. Start a new Earth world.';

export function createLoadController(deps: LoadControllerDependencies, classicFixture = false) {
  async function loadGame() {
    try {
      if (deps.residenceSaveBarrier) await deps.residenceSaveBarrier;
      await (0, deps.whenIdle)();
      const saved = await (0, deps.read)();
      if (!saved) { (0, deps.toast)('No saved world found'); return false; }
      if (!isSaveData(saved)) { (0, deps.toast)('Save is invalid or from an unsupported version'); return false; }
      if (!classicFixture && !saved.terrainProfile) { (0, deps.toast)(CLASSIC_SAVE_MESSAGE); return false; }
      const earthTerrain = saved.terrainProfile ? await loadEarthTerrain() : undefined;
      if (earthTerrain && !earthTerrain.spawn(saved.seed)) throw new Error('Saved Earth world has no valid spawn');
      (0, deps.markLoaded)(saved);
      (0, deps.restoreDive)(saved);
      if (!saved.axeRequiresCrafting || saved.version < 13) {
        await (0, deps.backupLegacy)(saved);
      }
      if (earthTerrain) (0, deps.restoreWorld)(saved, earthTerrain);
      else (0, deps.restoreWorld)(saved);
      return true;
    } catch (error) {
      (0, deps.logError)(error);
      (0, deps.toast)('Could not load local save');
      return false;
    }
  }

  return { loadGame };
}
