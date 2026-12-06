import type { OnboardingState } from '../../../onboarding';
import { exportSave, importSave } from '../../save/import-export';
import { loadEarthTerrain, type EarthTerrain } from '../../terrain/earth';
import { translate } from '../../../language';

interface NewWorldDependencies {
  seed: number;
  characterName: string;
  npcAppearanceSeed: number;
  onboarding: OnboardingState;
  seededFounders: boolean;
  safeSpawn(seed: number): { x: number; z: number } | null;
  clearDiveRecovery(): void;
  enterImmersiveMode(): void;
  resetWorld(highlandTerrain?: boolean, earthTerrain?: EarthTerrain): void;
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
  return function startNewWorld(earthTerrain?: EarthTerrain) {
    deps.seed = Number((0, inputs.seed)()) || 1847;
    const spawn = earthTerrain ? earthTerrain.spawn(deps.seed) : (0, deps.safeSpawn)(deps.seed);
    if (!spawn) { (0, deps.toast)('No safe spawn found for this seed. Try another.'); return; }
    (0, deps.clearDiveRecovery)();
    if (!earthTerrain) (0, deps.enterImmersiveMode)();
    deps.characterName = (0, inputs.characterName)().trim() || 'Survivor';
    deps.npcAppearanceSeed = ((deps.seed >>> 0) + 53917) >>> 0;
    deps.onboarding = { mode: (0, inputs.introduction)() === 'free' ? 'free' : 'guide',
      gathered: false, openedPack: false };
    if (earthTerrain) (0, deps.resetWorld)(false, earthTerrain);
    else (0, deps.resetWorld)(true);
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

export function installMainMenu(deps: MainMenuDependencies, classicFixture: boolean) {
  const startNewWorld = createStartNewWorld(deps, {
    seed: () => (document.querySelector('#worldSeed') as HTMLInputElement).value,
    characterName: () => (document.querySelector('#playerName') as HTMLInputElement).value,
    introduction: () => (document.querySelector('#introductionChoice') as HTMLSelectElement).value,
  });
  const newWorld = document.querySelector<HTMLButtonElement>('#newGame')!;
  const resume = document.querySelector<HTMLButtonElement>('#continueGame')!;
  newWorld.addEventListener('click', async () => {
    if (classicFixture) { startNewWorld(); return; }
    (0, deps.enterImmersiveMode)();
    newWorld.disabled = resume.disabled = true;
    newWorld.textContent = translate('LOADING EARTH…', document.documentElement.lang === 'fi' ? 'fi' : 'en');
    try {
      startNewWorld(await loadEarthTerrain());
    } catch (error) {
      console.error('Could not start Earth world', error);
      (0, deps.toast)('Could not load Earth terrain. Try again when connected.');
    } finally {
      newWorld.textContent = translate('NEW EARTH WORLD', document.documentElement.lang === 'fi' ? 'fi' : 'en');
      newWorld.disabled = resume.disabled = false;
    }
  });
  document.querySelector('#continueGame')!.addEventListener('click', () => { (0, deps.enterImmersiveMode)(); void (0, deps.loadGame)(); });
  document.querySelector('#exportSave')!.addEventListener('click', () => { void exportSave(deps.toast); });
  document.querySelector('#importSave')!.addEventListener('click', () => document.querySelector<HTMLInputElement>('#importSaveFile')!.click());
  document.querySelector<HTMLInputElement>('#importSaveFile')!.addEventListener('change', event => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void importSave(file, deps.toast, deps.clearDiveRecovery, classicFixture);
  });
  document.querySelector('#exitFullscreen')!.addEventListener('click', () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(error => console.warn('Could not exit fullscreen', error));
  });
}
