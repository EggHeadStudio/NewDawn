import type { Group, Scene, Vector3 } from 'three';
import { moveGeographic, type GeographicPosition } from '../../geography';
import { canExitRover, getRoverVariant } from '../../rover';
import type { World } from '../../world';
import { ROVER_PROFILES } from './rover-variants';

interface RoverInteractionDependencies {
  readonly scene: Scene;
  readonly player: Group;
  readonly vehicle: Group;
  readonly world: Pick<World, 'heightAt'>;
  readonly vehicleGeographic: GeographicPosition;
  readonly actionA: Pick<HTMLElement, 'setAttribute'>;
  readonly actionB: Pick<HTMLElement, 'setAttribute'>;
  playerGeographic: GeographicPosition;
  driving: boolean;
  vehicleSpeed: number;
  pronePending: boolean;
  lastJumpPress: number;
  gatherHint: string;
  gatherHintTimer: number;
  clearMovement(): void;
  projectGeographicPosition(position: GeographicPosition, reference: Vector3): { x: number; z: number };
  toast(message: string): void;
}

export function createRoverInteraction(deps: RoverInteractionDependencies) {
  const name = () => ROVER_PROFILES[getRoverVariant(deps.vehicle)].name;
  return {
    exit() {
      if (!canExitRover(deps.vehicleSpeed)) {
        deps.toast(`⛔ Stop the ${name()} before exiting`);
        return;
      }
      deps.clearMovement();
      deps.playerGeographic = moveGeographic(deps.vehicleGeographic, 90, 2);
      const exitPosition = deps.projectGeographicPosition(deps.playerGeographic, deps.vehicle.position);
      deps.player.position.set(exitPosition.x, deps.world.heightAt(exitPosition.x, exitPosition.z), exitPosition.z);
      deps.playerGeographic.altitude = deps.player.position.y;
      deps.scene.add(deps.player);
      deps.driving = false;
      deps.vehicleSpeed = 0;
      document.querySelector('#hud')!.classList.remove('driving');
      document.querySelector('#vehicleIndicator')!.classList.add('hidden');
      document.querySelector('#exitVehicle')!.classList.add('hidden');
      document.querySelector('#actionA span')!.textContent = 'Gather';
      deps.actionA.setAttribute('aria-label', 'Primary action');
      deps.gatherHintTimer = 0;
      document.querySelector('#actionB span')!.textContent = 'Interact';
      deps.actionB.setAttribute('aria-label', 'Interact');
      deps.toast('Exited vehicle');
    },
    enter() {
      deps.pronePending = false;
      deps.lastJumpPress = -Infinity;
      deps.playerGeographic = { ...deps.vehicleGeographic };
      deps.scene.remove(deps.player);
      deps.driving = true;
      deps.vehicleSpeed = 0;
      document.querySelector('#hud')!.classList.add('driving');
      document.querySelector('#vehicleIndicator')!.classList.remove('hidden');
      document.querySelector('#exitVehicle')!.classList.remove('hidden');
      document.querySelector('#actionA span')!.textContent = 'Drive';
      deps.actionA.setAttribute('aria-label', 'Accelerate');
      deps.gatherHint = 'gather';
      deps.gatherHintTimer = 0;
      document.querySelector('#actionB span')!.textContent = 'Brake';
      deps.actionB.setAttribute('aria-label', 'Brake or reverse');
      deps.toast(`Driving ${name()}`);
    },
  };
}
