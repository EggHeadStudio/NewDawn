import type { Vector2 } from 'three';
import type { GameSessionState } from '../../game/session';
import { setupPwa, UPDATE_RESUME_KEY } from '../../pwa';

interface PwaControllerDependencies {
  readonly session: GameSessionState;
  readonly keys: Set<string>;
  readonly move: Pick<Vector2, 'set'>;
  releasePointerLock(): void;
  saveGame(notify: boolean): Promise<boolean>;
  loadGame(): Promise<boolean>;
  toast(message: string): void;
}

export function installPwaController(deps: PwaControllerDependencies) {
  setupPwa({
    hasActiveGame: () => deps.session.gameStarted,
    prepareUpdate: async () => {
      if (!deps.session.gameStarted) return true;
      (0, deps.releasePointerLock)();
      deps.session.pausedBeforeUpdate = deps.session.paused;
      deps.session.updatePending = true;
      deps.session.paused = true;
      deps.keys.clear();
      deps.move.set(0, 0);
      return (0, deps.saveGame)(false);
    },
    cancelUpdate: () => {
      if (deps.session.updatePending) deps.session.paused = deps.session.pausedBeforeUpdate;
      deps.session.updatePending = false;
    },
    notify: deps.toast,
  });
  try {
    if (sessionStorage.getItem(UPDATE_RESUME_KEY) === '1') {
      void (0, deps.loadGame)().then(loaded => {
        if (!loaded) { (0, deps.toast)('Could not restore the world after updating. Try Continue.'); return; }
        try { sessionStorage.removeItem(UPDATE_RESUME_KEY); }
        catch (error) { console.warn('Could not clear update resume marker', error); }
      });
    }
  } catch (error) {
    console.warn('Could not access update resume marker', error);
    (0, deps.toast)('Automatic update recovery is unavailable. Use Continue to load your save.');
  }
}
