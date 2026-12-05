import { movePlanetPosition, PLANET_HEIGHT, PLANET_WIDTH, planetCoordinates, planetDistanceMeters } from '../../planet';

type Point = { x: number; z: number };
export const VEHICLE_SAVE_LIMIT = 1024;
const REGION_METERS = 768;
const ROWS = Math.round(PLANET_HEIGHT / REGION_METERS);
export const validVehicleSite = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === 'string' && /^\d+:\d+:\d+$/.test(value) && value.length < 48;

export function vehicleRegion(position: Point) {
  const point = planetCoordinates(position.x, position.z);
  const row = Math.min(ROWS - 1, Math.floor((point.z / PLANET_HEIGHT + 0.5) * ROWS));
  const z = ((row + 0.5) / ROWS - 0.5) * PLANET_HEIGHT;
  const columns = Math.max(1, Math.round(2 * ROWS * Math.cos(z / PLANET_HEIGHT * Math.PI)));
  const column = Math.min(columns - 1, Math.floor((point.x / PLANET_WIDTH + 0.5) * columns));
  return {
    key: `${row}:${column}`,
    anchor: { x: ((column + 0.5) / columns - 0.5) * PLANET_WIDTH, z },
    seed: (Math.imul(row, 73856093) ^ Math.imul(column, 19349663)) >>> 0,
  };
}

export function createVehicleDiscovery() {
  let current = '';
  let scanned: Point | undefined;
  let pending: ReturnType<typeof vehicleRegion>[] = [];
  return {
    reset() { current = ''; scanned = undefined; pending = []; },
    next(position: Point) {
      const region = vehicleRegion(position);
      if (region.key !== current || !scanned || planetDistanceMeters(scanned, position) > 64) {
        current = region.key;
        scanned = { x: position.x, z: position.z };
        const nearby = [region, ...Array.from({ length: 8 }, (_, i) =>
          vehicleRegion(movePlanetPosition(position, i * 45, REGION_METERS * 1.1)))];
        pending = [...new Map(nearby.map(value => [value.key, value])).values()];
      }
      return pending.shift();
    },
  };
}
