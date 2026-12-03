import { FLOOR_HEIGHT, type StructuralPiece } from '../../construction';
import type { WorkerId } from './workers';
import type { NpcHomeSite } from './home-state';

/** One enterable 2m room; frame, door, roof and glass are separate paid stages. */
export function npcHomePlan(owner: WorkerId, site: NpcHomeSite): StructuralPiece[] {
  const definitions = [
    { kind: 'stoneFloor', dx: 0, dz: 0, rotation: 0 },
    { kind: 'wall', dx: 0, dz: -1, rotation: 0 },
    { kind: 'wall', dx: -1, dz: 0, rotation: 1 },
    { kind: 'windowframe', dx: 1, dz: 0, rotation: 1 },
    { kind: 'doorframe', dx: 0, dz: 1, rotation: 0 },
    { kind: 'door', dx: 0, dz: 1, rotation: 0 },
    { kind: 'roof', dx: 0, dz: 0, rotation: 0 },
    { kind: 'window', dx: 1, dz: 0, rotation: 1 },
  ] as const;
  return definitions.map((definition, stage) => ({
    id: `npc-home:${owner}:${site.x}:${site.z}:${stage}`,
    kind: definition.kind, x: site.x + definition.dx, z: site.z + definition.dz,
    y: site.y, level: 0, rotation: definition.rotation,
    // Leave the entrance traversable; ordinary door controls can close it later.
    open: definition.kind === 'door',
    ...(stage === 0 ? { owner } : {}),
  }));
}

export function matchesNpcHomePiece(actual: StructuralPiece, expected: StructuralPiece) {
  return actual.id === expected.id && actual.kind === expected.kind
    && actual.x === expected.x && actual.y === expected.y && actual.z === expected.z
    && actual.level === expected.level && actual.rotation === expected.rotation
    && actual.owner === expected.owner;
}

/** Roof's walkable surface uses exactly the existing upper-floor support model. */
export function npcHomeSupportPiece(piece: StructuralPiece): StructuralPiece {
  return piece.kind === 'roof' ? { ...piece, kind: 'floor', y: piece.y + FLOOR_HEIGHT, level: 1 } : piece;
}
