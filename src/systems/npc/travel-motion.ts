import { navigationDistance, type NpcNavigationLink } from './navigation';
import type { NpcTravelPoint } from './vertical-links';
import { PLANET_WIDTH } from '../../planet';

export interface NpcTransit { link: NpcNavigationLink; points: NpcTravelPoint[] }

/** Rate-limited motion along the actual ramp/shaft; blocked steps never commit. */
export function advanceNpcTransit(transit: NpcTransit, position: NpcTravelPoint, dt: number,
  move: (from: NpcTravelPoint, to: NpcTravelPoint, link: NpcNavigationLink) => boolean) {
  let distance = Math.min(0.1, Math.max(0, dt)) * 1.15;
  let moved = false;
  while (transit.points.length && distance > 1e-6) {
    const goal = transit.points[0], remaining = navigationDistance(position, goal);
    if (remaining < 1e-5) { transit.points.shift(); continue; }
    const step = Math.min(remaining, distance), t = step / remaining;
    const next = { x: position.x + (goal.x - position.x) * t, y: position.y + (goal.y - position.y) * t,
      z: position.z + (goal.z - position.z) * t };
    if (!move(position, next, transit.link)) break;
    Object.assign(position, next); moved = true; distance -= step;
    if (step >= remaining - 1e-6) transit.points.shift();
  }
  return { moved, finished: transit.points.length === 0 };
}

export function isNavigationAnchor(value: unknown): value is NpcTravelPoint {
  if (!value || typeof value !== 'object') return false;
  const p = value as NpcTravelPoint;
  return [p.x, p.y, p.z].every(Number.isFinite) && Math.abs(p.x) <= PLANET_WIDTH * 2
    && Math.abs(p.z) <= PLANET_WIDTH * 2 && p.y > -10000 && p.y < 10000;
}
