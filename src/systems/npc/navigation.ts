import { movePlanetPosition, planetBearingDegrees, planetDistanceMeters } from '../../planet';

type Point = { x: number; z: number };

/** Find a short, fully probed two-leg detour without changing the world. */
export function findLocalDetour(from: Point, destination: Point, clear: (from: Point, to: Point) => boolean, arrivalDistance = 2.2): Point | null {
  const bearing = planetBearingDegrees(from, destination);
  let best: Point | null = null;
  let bestLength = Infinity;
  for (const distance of [1.5, 2.5, 3.5]) for (const angle of [-90, 90, -60, 60]) {
    const waypoint = movePlanetPosition(from, bearing + angle, distance);
    if (!clear(from, waypoint)) continue;
    const remaining = planetDistanceMeters(waypoint, destination);
    const nextDistance = Math.min(3.75, Math.max(0, remaining - arrivalDistance));
    if (nextDistance < 0.2) continue;
    const next = movePlanetPosition(waypoint, planetBearingDegrees(waypoint, destination), nextDistance);
    if (!clear(waypoint, next)) continue;
    const length = distance + remaining;
    if (length < bestLength) { best = waypoint; bestLength = length; }
  }
  return best;
}
