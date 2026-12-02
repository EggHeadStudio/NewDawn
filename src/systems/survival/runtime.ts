import type { Group } from 'three';
import { advanceAir, MAX_AIR_SECONDS, type DivingState } from '../../diving';
import type { Inventory } from '../../gameplay';
import { advanceNeeds, advanceRest, type Needs, type RestState } from '../../survival';

interface SurvivalDependencies {
  readonly player: Group;
  readonly driving: boolean;
  readonly waterLevel: number;
  readonly divingState: DivingState;
  readonly needs: Needs;
  readonly rest: RestState;
  readonly resources: Inventory;
  health: number;
  updateNeedsUi(): void;
  updateResources(): void;
  rescuePlayer(): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function createSurvivalRuntime(deps: SurvivalDependencies) {
  let restMessage = '';
  let restSaveTimer = 0;
  let restWasHealing = false;
  let needsDisplayTimer = 0;
  let airSaveTimer = 0;

  return {
    resetRest() {
      restSaveTimer = 0;
      restWasHealing = false;
      restMessage = '';
      document.querySelector('#restStatus')!.classList.add('hidden');
      needsDisplayTimer = 0;
    },
    resetAir() {
      airSaveTimer = 0;
    },
    updateNeeds(dt: number) {
      const deprivation = advanceNeeds(deps.needs, dt);
      if (deprivation > 0) {
        deps.rest.stillSeconds = 0;
        deps.health = Math.max(0, deps.health - deprivation);
        if (deps.health === 0) deps.rescuePlayer();
        else (document.querySelector('#healthBar') as HTMLElement).style.width = `${deps.health}%`;
      }
      needsDisplayTimer -= dt;
      if (needsDisplayTimer <= 0) { deps.updateNeedsUi(); needsDisplayTimer = 1; }
    },
    updateAir(seconds: number) {
      const underwater = !deps.driving && deps.divingState.diving && deps.player.position.y < deps.waterLevel - 0.35;
      const damage = advanceAir(deps.divingState, underwater, seconds);
      if (damage > 0) {
        deps.rest.stillSeconds = 0;
        deps.health = Math.max(0, deps.health - damage);
        if (deps.health === 0) deps.rescuePlayer();
        else (document.querySelector('#healthBar') as HTMLElement).style.width = `${deps.health}%`;
      }
      document.querySelector('#healthVital')!.classList.toggle('hidden', underwater);
      const airVital = document.querySelector<HTMLElement>('#airVital')!;
      airVital.classList.toggle('hidden', !underwater);
      airVital.classList.toggle('critical', underwater && deps.divingState.air <= 5);
      document.querySelector<HTMLElement>('#airBar')!.style.width = `${deps.divingState.air / MAX_AIR_SECONDS * 100}%`;
      document.querySelector('#airSeconds')!.textContent = `${Math.ceil(deps.divingState.air)}s`;
      if (underwater && seconds > 0) {
        airSaveTimer += seconds;
        if (airSaveTimer >= 5) { airSaveTimer = 0; void deps.saveGame(false); }
      } else airSaveTimer = 0;
    },
    updateRest(dt: number, restingInShelter: boolean) {
      const previousHealth = deps.health;
      const recovery = advanceRest(deps.rest, deps.needs, deps.resources, deps.health, dt, restingInShelter);
      deps.health = recovery.health;
      if (recovery.consumed) {
        deps.updateResources();
        deps.updateNeedsUi();
        void deps.saveGame(false);
      } else if (deps.health !== previousHealth) {
        (document.querySelector('#healthBar') as HTMLElement).style.width = `${deps.health}%`;
      }
      const resting = recovery.status === 'healing' && deps.health > previousHealth;
      if (resting) restSaveTimer += dt;
      if (restSaveTimer >= 5 || restWasHealing && !resting) {
        restSaveTimer = 0;
        void deps.saveGame(false);
      }
      restWasHealing = resting;
      const nextRestMessage = recovery.status === 'settling' ? 'Resting: 1 food and 1 water per meal'
        : recovery.status === 'supplies' ? 'Rest needs 1 food and 1 water in Pack'
          : recovery.status === 'nourishment' ? 'Eat and drink before resting'
            : recovery.status === 'healing' ? 'Resting: healing' : '';
      if (nextRestMessage !== restMessage) {
        restMessage = nextRestMessage;
        const indicator = document.querySelector<HTMLElement>('#restStatus')!;
        indicator.textContent = restMessage;
        indicator.classList.toggle('hidden', !restMessage);
      }
    },
  };
}
