import { DOOR_HALF_WIDTH, edgeHeight, GATE_HALF_WIDTH, isDoor, pieceLocal, type StructuralPiece } from '../../construction';
import { PlanetTangentFrame, planetDistanceMeters } from '../../planet';
import type { AnimalState } from '../../wildlife';
import type { WildlifeCollision } from '../../wildlife-collision';

type Actor = { position: { x: number; y: number; z: number }; radius: number; height: number };

export function gateClearance(
  gate: StructuralPiece, actors: readonly Actor[], animals: readonly AnimalState[],
  collision: Pick<WildlifeCollision, 'animalBody'>,
): 'blocked' | 'unavailable' | null {
  const frame = new PlanetTangentFrame(gate);
  const localGate = { ...gate, x: 0, z: 0 };
  const hinge = isDoor(gate.kind) ? DOOR_HALF_WIDTH : GATE_HALF_WIDTH;
  const intersects = (actor: Actor) => {
    if (![actor.position.x, actor.position.y, actor.position.z, actor.radius, actor.height].every(Number.isFinite)) return 'unavailable';
    if (planetDistanceMeters(gate, actor.position) > 4 + actor.radius) return null;
    if (actor.position.y >= gate.y + edgeHeight(gate.kind) || actor.position.y + actor.height <= gate.y) return null;
    const point = frame.toLocal(actor.position);
    const local = pieceLocal(localGate, point.x, point.z);
    const x = local.x + hinge;
    return x >= -actor.radius && local.z <= actor.radius
      && Math.hypot(x, local.z) <= 2 * hinge + actor.radius ? 'blocked' : null;
  };
  for (const actor of actors) {
    const result = intersects(actor);
    if (result) return result;
  }
  for (const animal of animals) {
    if (animal.health <= 0 || planetDistanceMeters(gate, animal) > 4) continue;
    const body = collision.animalBody(animal);
    const result = intersects({ position: { ...body.pose.position, y: body.pose.bottomY }, radius: body.radius, height: body.height });
    if (result) return result;
  }
  return null;
}
