import { ALIEN_ATTACK_DURATION, ALIEN_ATTACK_IMPACT_DELAY } from '../../alien';
import { isEdgePiece, type StructuralPiece } from '../../construction';
import { enemyProfiles } from '../../enemies';
import { rayIsObstructed, type SolidBuilding } from '../../physics';
import { PlanetTangentFrame, planetDistanceMeters } from '../../planet';
import type { AnimalState } from '../../wildlife';
import { buildingMaterial, structuralMaterial } from '../construction/damage';

export type AlienVariant = 'small' | 'stalker' | 'giant';

export const alienVariants = {
  small: { ...enemyProfiles.alien, radius: 0.35, height: 1, duration: ALIEN_ATTACK_DURATION, impact: ALIEN_ATTACK_IMPACT_DELAY, breachForce: 0 },
  stalker: { health: 7, speed: 2.15, damage: 15, reach: 1.65, cooldown: 2, ranged: false,
    radius: 0.48, height: 1.65, duration: 0.85, impact: 0.44, breachForce: 34 },
  giant: { health: 18, speed: 1.55, damage: 25, reach: 2.6, cooldown: 3.3, ranged: false,
    radius: 0.82, height: 3.3, duration: 1.35, impact: 0.8, breachForce: 66 },
};

export function chooseAlienVariant(day: number, roll: number): AlienVariant {
  return day >= 12 && roll < 0.045 ? 'giant' : day >= 4 && roll < 0.37 ? 'stalker' : 'small';
}

export function alienVariant(value: unknown): AlienVariant {
  return value === 'stalker' || value === 'giant' ? value : 'small';
}

export function alienHuntsSpecies(variant: AlienVariant, species: AnimalState['species']) {
  if (variant === 'giant') return species === 'cow' || species === 'horse' || species === 'moose'
    || species === 'reindeer' || species === 'deer' || species === 'sheep';
  return variant === 'stalker' && species !== 'bird' && species !== 'snake';
}

const humanoidBody = { radius: 0.35, height: 1.8 };

export function enemyBodySize(kind: unknown, variant: unknown): Readonly<{ radius: number; height: number }> {
  return kind === 'alien' ? alienVariants[alienVariant(variant)] : humanoidBody;
}

type Point = { x: number; y: number; z: number };
export type BreachBlocker = StructuralPiece | SolidBuilding;

/** Both combat hunters (including the 3.3m "giant") can breach wood only.
 * Passive mountain wanderer weight/contact is a separate damage path. */
export function ordinaryAlienCanBreach(blocker: BreachBlocker) {
  return ('level' in blocker ? structuralMaterial(blocker) : buildingMaterial(blocker)) === 'wood';
}

export function breachTarget(
  from: Point, destination: { x: number; z: number }, reach: number, pieces: readonly StructuralPiece[],
  buildings: readonly SolidBuilding[],
): { blocker: BreachBlocker; contact: Point } | undefined {
  const frame = new PlanetTangentFrame(from);
  const end = frame.toLocal(destination);
  const length = Math.hypot(end.x, end.z);
  if (length < 0.01) return undefined;
  const y = from.y + 1;
  let best = Math.min(1, reach / length);
  let blocker: BreachBlocker | undefined;
  for (const piece of pieces) {
    if (!isEdgePiece(piece.kind) || piece.open || planetDistanceMeters(from, piece) > reach + 1.1) continue;
    const local = { ...piece, ...frame.toLocal(piece) };
    const delta = piece.rotation === 0 ? end.z : end.x;
    if (Math.abs(delta) < 1e-6) continue;
    const t = (piece.rotation === 0 ? local.z : local.x) / delta;
    if (t <= 0 || t >= best || !rayIsObstructed(0, y, 0, end.x, y, end.z, [local], [])) continue;
    best = t;
    blocker = piece;
  }
  for (const building of buildings) {
    if (planetDistanceMeters(from, building) > reach + Math.max(2.4, building.radius ?? 0)) continue;
    const local = { ...building, ...frame.toLocal(building) };
    const hits = (t: number) => rayIsObstructed(0, y, 0, end.x * t, y, end.z * t, [], [local]);
    if (!hits(best)) continue;
    // Narrow the ray prefix to the first solid surface, not the building centre.
    let low = 0, high = best;
    while ((high - low) * length > 0.01) {
      const mid = (low + high) / 2;
      if (hits(mid)) high = mid;
      else low = mid;
    }
    if (blocker && high >= best) continue;
    best = high;
    blocker = building;
  }
  return blocker && { blocker, contact: { ...frame.toPlanet({ x: end.x * best, z: end.z * best }), y } };
}
