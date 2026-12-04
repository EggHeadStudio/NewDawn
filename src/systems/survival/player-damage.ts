import type { Group, Scene } from 'three';
import { MAX_AIR_SECONDS, type DivingState } from '../../diving';
import type { CombatState } from '../../game/combat-state';
import type { PlayerMotionState } from '../../game/player-motion';
import type { VehicleMotionState } from '../../game/vehicle-motion';
import type { GeographicPosition } from '../../geography';
import { planetPositionToGeographic } from '../../planet';
import type { Needs, RestState } from '../../survival';
import type { World } from '../../world';

interface PlayerDamageDependencies {
  readonly scene: Pick<Scene, 'add'>;
  readonly player: Group;
  readonly world: Pick<World, 'heightAt'>;
  readonly seed: number;
  readonly playerMotion: PlayerMotionState;
  readonly vehicleMotion: VehicleMotionState;
  readonly combat: CombatState;
  readonly divingState: DivingState;
  readonly needs: Needs;
  readonly rest: RestState;
  readonly actionA: Pick<HTMLElement, 'setAttribute'>;
  readonly actionB: Pick<HTMLElement, 'setAttribute'>;
  playerGeographic: GeographicPosition;
  safeSpawn(seed: number): { x: number; z: number } | null;
  setJumpLabel(): void;
  clearMovement(): void;
  toast(message: string): void;
  updateResources(): void;
  saveGame(notify: boolean): Promise<boolean>;
  releaseBoat?(): void;
}

export function createPlayerDamage(deps: PlayerDamageDependencies) {
  function rescuePlayer() {
    deps.releaseBoat?.();
    deps.playerMotion.climbing = null;
    deps.playerMotion.prone = false;
    deps.playerMotion.pronePending = false;
    deps.playerMotion.swimming = false;
    deps.playerMotion.swimmingBlend = 0;
    Object.assign(deps.divingState, { diving: false, air: MAX_AIR_SECONDS });
    deps.playerMotion.surfacing = false;
    deps.playerMotion.lastJumpPress = -Infinity;
    (0, deps.setJumpLabel)();
    if (deps.vehicleMotion.driving) {
      deps.vehicleMotion.driving = false;
      deps.vehicleMotion.vehicleSpeed = 0;
      deps.scene.add(deps.player);
      document.querySelector('#hud')!.classList.remove('driving');
      document.querySelector('#vehicleIndicator')!.classList.add('hidden');
      document.querySelector('#exitVehicle')!.classList.add('hidden');
      document.querySelector('#actionA span')!.textContent = 'Gather';
      deps.actionA.setAttribute('aria-label', 'Primary action');
      document.querySelector('#actionB span')!.textContent = 'Interact';
      deps.actionB.setAttribute('aria-label', 'Interact');
      (0, deps.clearMovement)();
    }
    const spawn = (0, deps.safeSpawn)(deps.seed);
    if (spawn) {
      deps.player.position.set(spawn.x, deps.world.heightAt(spawn.x, spawn.z), spawn.z);
      deps.playerGeographic = planetPositionToGeographic(spawn.x, spawn.z, deps.player.position.y);
    }
    deps.combat.health = 100;
    deps.needs.hunger = Math.max(deps.needs.hunger, 25);
    deps.needs.thirst = Math.max(deps.needs.thirst, 25);
    (0, deps.toast)('You were rescued and returned to camp');
    (0, deps.updateResources)();
    void (0, deps.saveGame)(false);
  }

  function damagePlayer(damage: number, message: string) {
    if (deps.combat.enemyHitCooldown > 0) return;
    deps.rest.stillSeconds = 0;
    deps.combat.enemyHitCooldown = 1.5;
    deps.combat.health = Math.max(0, deps.combat.health - damage);
    deps.combat.animationAction = 'hurt';
    deps.combat.animationActionTime = 0.45;
    if (deps.combat.health === 0) {
      rescuePlayer();
    } else (0, deps.toast)(message);
    (0, deps.updateResources)();
  }

  return { rescuePlayer, damagePlayer };
}
