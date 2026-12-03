import type { GameSessionState } from '../../game/session';

interface GameplayBlockerDependencies {
  readonly session: Pick<GameSessionState, 'paused' | 'updatePending'>;
  readonly residenceSaveBarrier: Promise<void> | null;
  queryPanel(selector: string): { classList: Pick<DOMTokenList, 'contains'> } | null;
}

const blockingPanels = [
  '#buildPanel', '#craftPanel', '#smelterPanel', '#storagePanel', '#stationPanel',
  '#npcPanel', '#ainoPanel', '#residencePanel', '#updatePanel', '#atlasPanel', '#roofConfirm',
];

export function createGameplayBlocker(deps: GameplayBlockerDependencies) {
  return function gameplayBlocked() {
    return deps.session.paused || deps.session.updatePending || deps.residenceSaveBarrier !== null
      || blockingPanels.some(selector => !(0, deps.queryPanel)(selector)!.classList.contains('hidden'));
  };
}
