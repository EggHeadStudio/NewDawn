import { movePlanetPosition, planetBearingDegrees, planetCoordinates, planetDistanceMeters, PLANET_WIDTH } from '../../planet';
import { SEA_LEVEL } from '../terrain/sea-surface';
import { validVehicleSite, VEHICLE_SAVE_LIMIT } from './discovery';
import { MathUtils } from 'three';
import { advanceSideslip } from './handling';

type Point = { x: number; z: number };
export type BoatRecord = Point & { yaw: number; shore: Point; site?: string; capsized?: boolean };
export type BoatMotion = { speed: number; yawRate: number; slipYaw: number; bank: number; bankVelocity: number; capsized: boolean };
export function createBoatMotion(capsized = false): BoatMotion {
  return { speed: 0, yawRate: 0, slipYaw: 0, bank: capsized ? Math.PI : 0, bankVelocity: 0, capsized };
}

export function advanceBoatMotion(state: BoatMotion, input: {
  throttle: number; steer: number; powered: boolean; pitch: number; waveRoll: number; driftSpeed: number;
}, dt: number): BoatMotion & { turn: number } {
  const throttle = MathUtils.clamp(input.throttle, -1, 1);
  const powered = input.powered && !state.capsized;
  const resistance = MathUtils.clamp(1 + input.pitch * Math.sign(throttle) * 1.4, 0.72, 1.08);
  const targetSpeed = powered ? throttle * (throttle < 0 ? 2.2 : 8) * resistance
    : input.driftSpeed * (state.capsized ? 0.35 : 1);
  const speed = MathUtils.damp(state.speed, targetSpeed, powered ? throttle === 0 ? 1.65 : 0.85 : 0.32, dt);
  // Both hull and rider face +Z: Three.js right turns therefore have negative yaw.
  const targetYaw = powered ? -MathUtils.clamp(input.steer, -1, 1)
    * Math.min(1.05, Math.abs(speed) * 0.34) * Math.sign(speed) : 0;
  const yawRate = MathUtils.damp(state.yawRate, targetYaw, 4.5, dt);
  const turn = yawRate * dt;
  const slipYaw = advanceSideslip(state.slipYaw, turn, speed, 1.45, dt);
  if (state.capsized) {
    const bankVelocity = state.bankVelocity
      + ((Math.sign(state.bank || 1) * Math.PI - state.bank) * 9 - state.bankVelocity * 6) * dt;
    return { speed, yawRate: 0, slipYaw: 0, bank: state.bank + bankVelocity * dt,
      bankVelocity, capsized: true, turn: 0 };
  }
  const targetBank = powered ? -yawRate * speed * 0.07 : 0;
  const bankVelocity = state.bankVelocity + ((targetBank - state.bank) * 14 - state.bankVelocity * 1.4) * dt;
  const bank = state.bank + bankVelocity * dt;
  const capsized = Math.abs(bank + input.waveRoll) > 1.32 && Math.abs(speed) > 4;
  return capsized
    ? { speed: speed * 0.25, yawRate: 0, slipYaw: 0, bank, bankVelocity, capsized, turn: 0 }
    : { speed, yawRate, slipYaw, bank, bankVelocity, capsized, turn };
}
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
  const sites = new Set<string>();
  return Array.isArray(value) && value.length <= VEHICLE_SAVE_LIMIT && value.every((record: unknown) => {
    if (!planetPoint(record) || !('yaw' in record) || !bounded(record.yaw, Math.PI * 2)
      || !('shore' in record) || !planetPoint(record.shore)) return false;
    if ('capsized' in record && record.capsized !== undefined && typeof record.capsized !== 'boolean') return false;
    if (!('site' in record) || record.site === undefined) return true;
    if (!validVehicleSite(record.site) || sites.has(record.site)) return false;
    sites.add(record.site);
    return true;
  });
}
export function isBoatDeck(value: unknown, fleet: readonly BoatRecord[]): value is BoatDeck {
  if (!value || typeof value !== 'object') return false;
  const { slot, side, along } = value as Partial<BoatDeck>;
  return typeof slot === 'number' && Number.isInteger(slot) && slot >= 0 && slot < fleet.length
    && !fleet[slot].capsized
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

export function findRegionalBoats(seed: number, anchor: Point, ground: (x: number, z: number) => number): BoatRecord[] {
  const initialBearing = (seed >>> 0) % 360;
  const candidates = [
    { bearing: initialBearing, distance: 60 + (seed >>> 8) % 100 },
    ...Array.from({ length: 8 }, (_, i) => ({ bearing: (initialBearing + i * 45) % 360, distance: 275 })),
  ];
  for (const { bearing, distance: offset } of candidates) {
    const position = movePlanetPosition(anchor, bearing, offset);
    if (!hullFits(position, bearing * Math.PI / 180, ground)) continue;
    const boat = findBoatShore(position, bearing, ground);
    if (boat) return [boat];
    // A compatible ocean without a reachable shore is not a new spawning site.
    return [];
  }
  return [];
}

function findBoatShore(position: Point, bearing: number, ground: (x: number, z: number) => number): BoatRecord | undefined {
  // Continental height gradients can put a usable shore kilometres from navigable water.
  for (let distance = 128; distance <= PLANET_WIDTH * 0.48; distance *= 2) {
    for (let direction = 0; direction < 12; direction++) {
      const heading = (bearing + direction * 30) % 360;
      const land = movePlanetPosition(position, heading, distance);
      if (ground(land.x, land.z) < SEA_LEVEL + 0.05) continue;
      let wet = 0, dry = distance;
      for (let step = 0; step < 20; step++) {
        const mid = (wet + dry) / 2;
        const point = movePlanetPosition(position, heading, mid);
        if (ground(point.x, point.z) >= SEA_LEVEL + 0.05) dry = mid;
        else wet = mid;
      }
      const shore = movePlanetPosition(position, heading, dry);
      const canonical = planetCoordinates(position.x, position.z);
      const dock = planetCoordinates(shore.x, shore.z);
      const headingYaw = planetBearingDegrees(position, shore) * Math.PI / 180;
      if (!hullFits(position, headingYaw, ground)) continue;
      return { x: canonical.x, z: canonical.z, yaw: Math.atan2(Math.sin(headingYaw), Math.cos(headingYaw)),
        shore: { x: dock.x, z: dock.z } };
    }
  }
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
