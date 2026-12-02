import type { Group } from 'three';
import { canEquipTool, type HandTool, type Tool } from '../../../gameplay';
import type { HandledStones } from '../../../handled-stones';
import { icons } from '../icons';

export interface ToolHubDependencies {
  readonly gameStarted: boolean;
  readonly driving: boolean;
  readonly buildMode: boolean;
  readonly climbing: boolean;
  readonly player: Group;
  readonly handledStones: Pick<HandledStones, 'hand'>;
  readonly tools: readonly Tool[];
  readonly stones: number;
  selectedWeapon: HandTool;
  animationActionTime: number;
  gatherHintTimer: number;
  gameplayBlocked(): boolean;
  refreshStoneHandling(): void;
  closeResourceDetails(): void;
  releasePointerLock(): void;
  updateGatherHint(dt: number): void;
  animateCharacter(character: Group, dt: number, movement: number): void;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
  enterTerrainTool(): void;
  enterPaintTool(): void;
}

/**
 * Construction intentionally reads neither dependencies nor the DOM. Dependencies
 * that can change on reset must be supplied as live getters/setters or callbacks.
 * The two listener-installation points are separate to preserve intervening
 * registrations in main.ts.
 */
export function createToolHubController(deps: ToolHubDependencies) {
  function setToolHub(open: boolean) {
    document.querySelector('#toolHub')!.classList.toggle('hidden', !open);
    document.querySelector('#hud')!.classList.toggle('tool-hub-open', open);
    document.querySelector('#toolHubButton')!.setAttribute('aria-expanded', String(open));
    deps.refreshStoneHandling();
  }

  function updateWeaponControl() {
    document.querySelector('#weaponIcon')!.innerHTML = icons[deps.selectedWeapon];
    document.querySelector('#toolHubIcon')!.innerHTML = icons[deps.selectedWeapon];
    document.querySelector('#toolHubButton')!.setAttribute('aria-label', `Open tools, ${deps.selectedWeapon} selected`);
    document.querySelectorAll<HTMLButtonElement>('[data-hub][aria-pressed]').forEach(button => {
      const selected = button.dataset.hub === deps.selectedWeapon;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    for (const tool of ['axe', 'pickaxe'] as const) {
      const button = document.querySelector<HTMLButtonElement>(`[data-hub="${tool}"]`)!;
      const needsCrafting = !deps.tools.includes(tool);
      const name = tool === 'axe' ? 'Axe' : 'Pickaxe';
      button.classList.toggle('needs-crafting', needsCrafting);
      button.setAttribute('aria-label', needsCrafting ? `${name}, craft in Pack first` : name);
      button.querySelector('span')!.textContent = needsCrafting ? `Craft ${tool}` : name;
    }
    document.querySelector('#weaponLabel')!.textContent = deps.selectedWeapon === 'stones' ? 'Stone'
      : deps.selectedWeapon === 'saw' ? 'Attack' : deps.selectedWeapon[0].toUpperCase() + deps.selectedWeapon.slice(1);
    const ammo = document.querySelector<HTMLElement>('#weaponAmmo')!;
    ammo.textContent = String(deps.stones);
    ammo.classList.toggle('hidden', deps.selectedWeapon !== 'stones');
    document.querySelector('#weaponButton')!.setAttribute('aria-label',
      deps.selectedWeapon === 'stones' ? `Throw stone, ${deps.stones} remaining`
        : deps.selectedWeapon === 'saw' ? 'Attack with saw; use primary action to saw' : `Attack with ${deps.selectedWeapon}`);
    document.querySelector('#stoneHubCount')!.textContent = `Stones ${deps.stones}`;
  }

  function equipWeapon(weapon: HandTool): boolean {
    if (deps.climbing) return false;
    if (deps.handledStones.hand === 'right' && weapon !== 'fists') {
      deps.toast('Move or put away the stone before equipping a tool');
      return false;
    }
    if (!canEquipTool(weapon, deps.tools)) {
      deps.toast(weapon === 'axe' ? 'Craft an axe in Pack first' : 'Craft a pickaxe in Pack first');
      return false;
    }
    deps.selectedWeapon = weapon;
    deps.animationActionTime = 0;
    deps.gatherHintTimer = 0;
    updateWeaponControl();
    deps.updateGatherHint(0);
    deps.animateCharacter(deps.player, 0, 0);
    return true;
  }

  function selectWeapon(weapon: HandTool) {
    if (!equipWeapon(weapon)) return;
    setToolHub(false);
    deps.closeResourceDetails();
    deps.toast(`${weapon === 'stones' ? 'Throwing stones' : weapon} selected`);
    void deps.saveGame(false);
  }

  function installToggleListeners() {
    document.querySelector('#toolHubButton')!.addEventListener('click', () => {
      if (!deps.gameStarted || deps.gameplayBlocked() || deps.driving || deps.buildMode || deps.climbing) return;
      const open = document.querySelector('#toolHub')!.classList.contains('hidden');
      deps.closeResourceDetails();
      deps.releasePointerLock();
      setToolHub(open);
    });
    document.querySelector('#closeToolHub')!.addEventListener('click', () => setToolHub(false));
  }

  function installSelectionListeners() {
    document.querySelectorAll<HTMLButtonElement>('[data-hub]').forEach(button => button.addEventListener('click', () => {
      const mode = button.dataset.hub!;
      if (mode === 'terrain' || mode === 'paint') setToolHub(false);
      if (mode === 'terrain') deps.enterTerrainTool();
      else if (mode === 'paint') deps.enterPaintTool();
      else selectWeapon(mode as HandTool);
    }));
  }

  return { setToolHub, equipWeapon, selectWeapon, updateWeaponControl, installToggleListeners, installSelectionListeners };
}
