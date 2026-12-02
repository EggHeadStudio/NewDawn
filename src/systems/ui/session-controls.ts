import type { GameSessionState } from '../../game/session';
import type { OnboardingState } from '../../onboarding';
import type { WorkerState } from '../npc/workers';

interface SessionControlDependencies {
  readonly session: GameSessionState;
  readonly characterPanel: { dispose(): void };
  readonly followCamera: { start(): void };
  readonly characterName: string;
  readonly autonomousNpcState: object | null;
  readonly secondSurvivorState: object | null;
  readonly serviceStation: object | null;
  readonly onboarding: Pick<OnboardingState, 'mode' | 'gathered'>;
  readonly smelterPanel: { close(): void };
  readonly stationPanel: { close(): void };
  workerEntries(): Array<{ state: Pick<WorkerState, 'grudgeSeconds'> }>;
  saveGame(notify: boolean): Promise<boolean>;
  setToolHub(open: boolean): void;
  releasePointerLock(): void;
  clearMovement(): void;
  updateCameraHint(): void;
  toast(message: string): void;
}

export function createSessionControls(deps: SessionControlDependencies) {
  function startGame() {
    deps.characterPanel.dispose();
    deps.session.gameStarted = true;
    deps.session.paused = false;
    deps.followCamera.start();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    document.querySelector('#menu')!.classList.remove('active');
    document.querySelector('#hud')!.classList.remove('hidden');
    document.querySelector('#pausePanel')!.classList.add('hidden');
    document.querySelector('#survivorLabel')!.textContent = deps.characterName;
    (0, deps.updateCameraHint)();
    if (!deps.autonomousNpcState) (0, deps.toast)('No safe site found for Aino');
    else if (!deps.secondSurvivorState) (0, deps.toast)('No safe site found for Leena');
    else if (!deps.serviceStation) (0, deps.toast)('No safe service station site found in this world');
    else if (deps.onboarding.mode === 'guide' && !deps.onboarding.gathered) (0, deps.toast)('Gather a nearby resource to begin');
  }

  function togglePause() {
    if (!deps.session.gameStarted || deps.session.updatePending) return;
    deps.session.paused = !deps.session.paused;
    if (deps.session.paused) {
      if ((0, deps.workerEntries)().some(entry => (entry.state.grudgeSeconds ?? 0) > 0)) void (0, deps.saveGame)(false);
      (0, deps.setToolHub)(false);
      (0, deps.releasePointerLock)();
      document.querySelector('#npcPanel')!.classList.add('hidden');
      document.querySelector('#ainoPanel')!.classList.add('hidden');
      document.querySelector('#residencePanel')!.classList.add('hidden');
      document.querySelector('#craftPanel')!.classList.add('hidden');
      deps.smelterPanel.close();
      deps.stationPanel.close();
    }
    (0, deps.clearMovement)();
    document.querySelector('#pausePanel')!.classList.toggle('hidden', !deps.session.paused);
  }

  return { startGame, togglePause };
}
