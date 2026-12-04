import { planetCoordinates, planetDistanceMeters, PLANET_WIDTH } from '../../planet';
import { SEA_LEVEL } from '../terrain/sea-surface';

type Point = { x: number; z: number };
export type BoatRecord = Point & { yaw: number; shore: Point };
export type BoatDeck = { slot: number; side: number; along: number };
export const BOAT_LIMIT = 4;
export const DECK_Y = 0.24;
export const DECK_SIDE = 0.59;
export const DECK_STERN = -1.65;
export const DECK_BOW = 1.18;
export const HELM_ALONG = -1.36;
export const SHORE_ENTRIES = [[-2.24, -0.75], [-2.24, 0.6], [2.24, -0.75], [2.24, 0.6], [0, 3.03], [0, -3.1]] as const;

const bounded = (value: unknown, limit: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
function planetPoint(value: unknown): value is Point {
  return !!value && typeof value === 'object' && 'x' in value && 'z' in value
    && bounded(value.x, PLANET_WIDTH) && bounded(value.z, PLANET_WIDTH);
}
export function isBoatFleet(value: unknown): value is BoatRecord[] {
  return Array.isArray(value) && value.length <= BOAT_LIMIT && value.every((record: unknown) =>
    planetPoint(record) && 'yaw' in record && bounded(record.yaw, Math.PI * 2)
    && 'shore' in record && planetPoint(record.shore));
}
export function isBoatDeck(value: unknown, fleet: readonly BoatRecord[]): value is BoatDeck {
  if (!value || typeof value !== 'object') return false;
  const { slot, side, along } = value as Partial<BoatDeck>;
  return typeof slot === 'number' && Number.isInteger(slot) && slot >= 0 && slot < fleet.length
    && bounded(side, DECK_SIDE) && bounded(along, -DECK_STERN) && along <= DECK_BOW;
}

export function hullPoint(pos: Point, yaw: number, side: number, along: number) {
  return {
    x: pos.x + Math.cos(yaw) * side + Math.sin(yaw) * along,
    z: pos.z - Math.sin(yaw) * side + Math.cos(yaw) * along,
  };
}

export function hullFits(pos: Point, yaw: number, ground: (x: number, z: number) => number,
  blocked?: (x: number, z: number) => boolean) {
  const samples = [[0, 0], [0, 1.95], [-0.62, 0.75], [0.62, 0.75], [-0.69, -1.54], [0.69, -1.54]];
  return samples.every(([side, along]) => {
    const point = hullPoint(pos, yaw, side, along);
    return ground(point.x, point.z) < SEA_LEVEL - 0.33 && !blocked?.(point.x, point.z);
  });
}

export function findCoastalBoats(seed: number, spawn: Point, ground: (x: number, z: number) => number) {
  const result: BoatRecord[] = [];
  for (let ray = 0; ray < 32 && result.length < BOAT_LIMIT; ray++) {
    const yaw = ((seed % 360 + ray * 137.507764) % 360) * Math.PI / 180;
    for (let radius = 18; radius < 680; radius += 6) {
      const water = hullPoint(spawn, yaw, 0, radius);
      if (ground(water.x, water.z) > SEA_LEVEL - 1.4) continue;
      const land = [5, 10, 15, 20, 25, 30].map(back => hullPoint(spawn, yaw, 0, radius - back))
        .find(point => ground(point.x, point.z) >= SEA_LEVEL + 0.05);
      if (!land) continue;
      const shore = planetCoordinates(land.x, land.z);
      const offshore = result.length % 2 === 1;
      const heading = yaw - (offshore ? Math.PI : Math.PI / 2);
      const before = result.length;
      for (let offset = offshore ? -5 : -24; offset <= (offshore ? 48 : 5); offset++) {
        const candidate = hullPoint(water, yaw, 0, offset);
        if (offshore && (planetDistanceMeters(candidate, shore) < 22 || ground(candidate.x, candidate.z) > SEA_LEVEL - 1.65)) continue;
        if (result.some(boat => planetDistanceMeters(boat, candidate) < 16)
          || !hullFits(candidate, heading, ground)) continue;
        const landing = offshore ? shore : SHORE_ENTRIES.map(([side, along]) => hullPoint(candidate, heading, side, along))
          .find(point => {
            const height = ground(point.x, point.z);
            return height >= SEA_LEVEL + 0.025 && height <= SEA_LEVEL + 0.75;
          });
        if (!landing) continue;
        const pos = planetCoordinates(candidate.x, candidate.z);
        const canonicalYaw = pos.reflected ? Math.PI - heading : heading;
        const dock = planetCoordinates(landing.x, landing.z);
        result.push({ x: pos.x, z: pos.z, yaw: Math.atan2(Math.sin(canonicalYaw), Math.cos(canonicalYaw)), shore: { x: dock.x, z: dock.z } });
        break;
      }
      if (result.length > before) break;
    }
  }
  return result;
}

export function hullWavePose(point: Point, yaw: number, wave: (x: number, z: number) => number) {
  const height = (side: number, along: number) => {
    const { x, z } = hullPoint(point, yaw, side, along);
    return wave(x, z);
  };
  const bow = height(0, 1.55), stern = height(0, -1.55);
  const starboard = height(0.65, 0), port = height(-0.65, 0);
  return {
    y: (bow + stern + starboard + port + 2 * height(0, 0)) / 6,
    pitch: -Math.atan2(bow - stern, 3.1),
    roll: Math.atan2(starboard - port, 1.3),
  };
}
