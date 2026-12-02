import { MAX_AIR_SECONDS, type DivingState } from '../../diving';
import { initialNeeds, type Needs, type RestState } from '../../survival';

export interface SurvivalState {
  readonly needs: Needs;
  readonly rest: RestState;
  readonly diving: DivingState;
}

export function createSurvivalState(): SurvivalState {
  return {
    needs: initialNeeds(),
    rest: { stillSeconds: 0, healingCredit: 0 },
    diving: { diving: false, air: MAX_AIR_SECONDS },
  };
}

export function resetSurvivalNeeds(state: SurvivalState) {
  Object.assign(state.needs, initialNeeds());
  Object.assign(state.rest, { stillSeconds: 0, healingCredit: 0 });
}
