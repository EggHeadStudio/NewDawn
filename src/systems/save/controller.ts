import type { PlayerMotionState } from '../../game/player-motion';
import type { GameSessionState } from '../../game/session';
import { isSaveData, type SaveData } from '../../save';

interface SaveControllerDependencies {
  session: Pick<GameSessionState, 'gameStarted'>;
  playerMotion: Pick<PlayerMotionState, 'climbing'>;
  readonly residenceSaveBarrier: Promise<void> | null;
  captureSnapshot(): SaveData;
  onSave(snapshot: SaveData): void;
  write(snapshot: SaveData): Promise<void>;
  toast(message: string): void;
  logError(error: unknown): void;
}

export function createSaveController(deps: SaveControllerDependencies) {
  async function saveGame(notify: boolean, amendSnapshot?: (snapshot: SaveData) => void) {
    if (!deps.session.gameStarted) return false;
    try {
      if (deps.residenceSaveBarrier && !amendSnapshot) await deps.residenceSaveBarrier;
      if (!deps.session.gameStarted) return false;
      const snapshot = (0, deps.captureSnapshot)();
      (0, deps.onSave)(snapshot);
      amendSnapshot?.(snapshot);
      if (!isSaveData(snapshot)) throw new Error('Invalid world state; the previous save was retained');
      await (0, deps.write)(snapshot);
      if (notify) (0, deps.toast)(deps.playerMotion.climbing ? 'World saved · reload returns to the ladder landing' : 'World saved');
      return true;
    } catch (error) {
      (0, deps.logError)(error);
      (0, deps.toast)('Could not save world. Check browser storage and console.');
      return false;
    }
  }

  return { saveGame };
}
