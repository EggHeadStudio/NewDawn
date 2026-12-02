import type { Group } from 'three';
import type { GeographicPosition } from '../geography';
import { planetPositionToGeographic } from '../planet';
import type { createHandTorch } from '../systems/fire/renderer';

export interface ActorState {
  player: Group;
  npc: Group;
  handTorch: ReturnType<typeof createHandTorch>;
  playerGeographic: GeographicPosition;
  vehicleGeographic: GeographicPosition;
  npcGeographic: GeographicPosition;
}

export function createActorState(
  player: Group,
  npc: Group,
  handTorch: ActorState['handTorch'],
  vehicle: Group,
): ActorState {
  const geographic = ({ position }: Group) => planetPositionToGeographic(position.x, position.z, position.y);
  return {
    player, npc, handTorch,
    playerGeographic: geographic(player),
    vehicleGeographic: geographic(vehicle),
    npcGeographic: geographic(npc),
  };
}
