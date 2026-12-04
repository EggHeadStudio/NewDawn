import { FLOOR_HEIGHT, type StructuralPiece } from '../../construction';
import type { WorkerId } from './workers';
import type { NpcHomeSite } from './home-state';
import { planetCoordinates } from '../../planet';

/** One enterable 2m room; frame, door, roof and glass are separate paid stages. */
export function npcHomePlan(owner: WorkerId, site: NpcHomeSite, version: 1 | 2 = 1): StructuralPiece[] {
  // Generated worldwide homes keep their source identity across seam reprojection.
  const identitySite = owner.startsWith('settler-') ? planetCoordinates(site.x, site.z) : site;
  const definitions = version === 2 ? [
    { kind: 'stoneFloor', dx: 0, dz: 0, rotation: 0 },
    { kind: 'stoneFloor', dx: 2, dz: 0, rotation: 0 },
    { kind: 'doorframe', dx: 1, dz: 0, rotation: 1 },
    { kind: 'door', dx: 1, dz: 0, rotation: 1 },
    { kind: 'wall', dx: 0, dz: -1, rotation: 0 },
    { kind: 'wall', dx: 2, dz: -1, rotation: 0 },
    { kind: 'wall', dx: -1, dz: 0, rotation: 1 },
    { kind: 'windowframe', dx: 3, dz: 0, rotation: 1 },
    { kind: 'doorframe', dx: 0, dz: 1, rotation: 0 },
    { kind: 'doorframe', dx: 2, dz: 1, rotation: 0 },
    { kind: 'door', dx: 0, dz: 1, rotation: 0 },
    { kind: 'roof', dx: 0, dz: 0, rotation: 0 },
    { kind: 'roof', dx: 2, dz: 0, rotation: 0 },
    // Close the service entrance only after its roof was worked through it.
    { kind: 'door', dx: 2, dz: 1, rotation: 0 },
    { kind: 'window', dx: 3, dz: 0, rotation: 1 },
  ] as const : [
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
    id: `npc-home${version === 2 ? '-v2' : ''}:${owner}:${identitySite.x}:${identitySite.z}:${stage}`,
    kind: definition.kind, x: site.x + definition.dx, z: site.z + definition.dz,
    y: site.y, level: 0, rotation: definition.rotation,
    // Leave the entrance traversable; ordinary door controls can close it later.
    open: definition.kind === 'door' && (version === 1 || (definition.dx === 0 && definition.dz > 0)),
    ...(definition.kind === 'stoneFloor' ? { owner } : {}),
  }));
}

/** Work from a reachable exterior face, never through an already enclosed room. */
export function npcHomeWorkPoint(piece: StructuralPiece, site: NpcHomeSite, version: 1 | 2): NpcHomeSite {
  if (version === 1) return piece.kind === 'window'
    ? { ...site, x: site.x + 2.2 } : { ...site, z: site.z + 2.2 };
  if (piece.x === site.x + 1 && piece.z === site.z) return { ...site };
  if (piece.x < site.x) return { x: site.x - 2.2, y: site.y, z: site.z };
  if (piece.x > site.x + 2) return { x: site.x + 4.2, y: site.y, z: site.z };
  if (piece.z < site.z) return { x: piece.x, y: site.y, z: site.z - 2.2 };
  return { x: piece.x, y: site.y, z: site.z + 2.2 };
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
