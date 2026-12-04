import type { OnboardingState } from '../../../onboarding';
import { exportSave, importSave } from '../../save/import-export';

interface NewWorldDependencies {
  seed: number;
  characterName: string;
  npcAppearanceSeed: number;
  onboarding: OnboardingState;
  seededFounders: boolean;
  safeSpawn(seed: number): { x: number; z: number } | null;
  clearDiveRecovery(): void;
  enterImmersiveMode(): void;
  resetWorld(highlandTerrain?: boolean): void;
  initializeServiceStation(): void;
  initializeAutonomousNpc(): void;
  initializeSecondSurvivor(): void;
  initializeAdditionalWorkers(): void;
  rebaseWorld(): void;
  startGame(): void;
  toast(message: string): void;
}

interface NewWorldInputs {
  seed(): string;
  characterName(): string;
  introduction(): string;
}

export function createStartNewWorld(deps: NewWorldDependencies, inputs: NewWorldInputs) {
  return function startNewWorld() {
    deps.seed = Number((0, inputs.seed)()) || 1847;
    if (!(0, deps.safeSpawn)(deps.seed)) { (0, deps.toast)('No safe spawn found for this seed. Try another.'); return; }
    (0, deps.clearDiveRecovery)();
    (0, deps.enterImmersiveMode)();
    deps.characterName = (0, inputs.characterName)().trim() || 'Survivor';
    deps.npcAppearanceSeed = ((deps.seed >>> 0) + 53917) >>> 0;
    deps.onboarding = { mode: (0, inputs.introduction)() === 'free' ? 'free' : 'guide',
      gathered: false, openedPack: false };
    (0, deps.resetWorld)(true);
    deps.seededFounders = true;
    (0, deps.initializeServiceStation)();
    (0, deps.initializeAutonomousNpc)();
    (0, deps.initializeSecondSurvivor)();
    (0, deps.initializeAdditionalWorkers)();
    (0, deps.rebaseWorld)();
    (0, deps.startGame)();
  };
}

interface MainMenuDependencies extends NewWorldDependencies {
  loadGame(): Promise<boolean>;
}

export function installMainMenu(deps: MainMenuDependencies) {
  const startNewWorld = createStartNewWorld(deps, {
    seed: () => (document.querySelector('#worldSeed') as HTMLInputElement).value,
    characterName: () => (document.querySelector('#playerName') as HTMLInputElement).value,
    introduction: () => (document.querySelector('#introductionChoice') as HTMLSelectElement).value,
  });
  document.querySelector('#newGame')!.addEventListener('click', startNewWorld);
  document.querySelector('#continueGame')!.addEventListener('click', () => { (0, deps.enterImmersiveMode)(); void (0, deps.loadGame)(); });
  document.querySelector('#exportSave')!.addEventListener('click', () => { void exportSave(deps.toast); });
  document.querySelector('#importSave')!.addEventListener('click', () => document.querySelector<HTMLInputElement>('#importSaveFile')!.click());
  document.querySelector<HTMLInputElement>('#importSaveFile')!.addEventListener('change', event => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void importSave(file, deps.toast, deps.clearDiveRecovery);
  });
  document.querySelector('#exitFullscreen')!.addEventListener('click', () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(error => console.warn('Could not exit fullscreen', error));
  });
}
