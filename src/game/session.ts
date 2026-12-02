import type { OnboardingState } from '../onboarding';

export interface GameSessionState {
  paused: boolean;
  updatePending: boolean;
  pausedBeforeUpdate: boolean;
  gameStarted: boolean;
  gameMinutes: number;
  day: number;
  gameSpeed: number;
  autoSaveTimer: number;
  onboarding: OnboardingState;
  residenceSaveBarrier: Promise<void> | null;
  readonly interactionHint: { text: string; timer: number };
}

export function createGameSessionState(): GameSessionState {
  return {
    paused: false,
    updatePending: false,
    pausedBeforeUpdate: false,
    gameStarted: false,
    gameMinutes: 360,
    day: 1,
    gameSpeed: 2.2,
    autoSaveTimer: 0,
    onboarding: { mode: 'guide', gathered: false, openedPack: false },
    residenceSaveBarrier: null,
    interactionHint: { text: 'gather', timer: 0 },
  };
}
