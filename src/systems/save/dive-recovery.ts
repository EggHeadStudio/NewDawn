import { recoverDiveVitals, type DivingState } from '../../diving';
import type { SaveData } from '../../save';

const DIVE_RECOVERY_KEY = 'new-dawn-dive-recovery';

interface DiveRecoveryDependencies {
  readonly gameStarted: boolean;
  readonly divingState: DivingState;
  readonly health: number;
  storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  fingerprints(): string[];
  toast(message: string): void;
}

export function createDiveSessionRecovery(deps: DiveRecoveryDependencies) {
  return {
    clear() {
      try { deps.storage().removeItem(DIVE_RECOVERY_KEY); }
      catch (error) {
        console.error('Could not clear diving recovery state', error);
        deps.toast('Could not clear diving recovery state');
      }
    },
    capture() {
      if (!deps.gameStarted || !deps.divingState.diving) return;
      const fingerprints = deps.fingerprints();
      try {
        deps.storage().setItem(DIVE_RECOVERY_KEY, JSON.stringify({
          fingerprints, air: deps.divingState.air, health: deps.health,
        }));
      } catch (error) {
        console.error('Could not preserve diving state on page exit', error);
      }
    },
    restore(saved: SaveData) {
      try {
        const recovery = deps.storage().getItem(DIVE_RECOVERY_KEY);
        if (recovery) recoverDiveVitals(saved, JSON.parse(recovery) as unknown);
        deps.storage().removeItem(DIVE_RECOVERY_KEY);
      } catch (error) {
        console.error('Could not restore diving state after page exit', error);
        deps.toast('Could not restore diving state after page exit');
      }
    },
  };
}
