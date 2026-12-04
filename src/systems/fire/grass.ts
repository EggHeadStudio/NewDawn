import { PLANET_HEIGHT, PLANET_WIDTH, planetCoordinates } from '../../planet';

export const BURNT_GRASS_LIMIT = 2048;
const PATCH_SIZE = 2;

export function grassId(x: number, z: number) {
  const point = planetCoordinates(x, z);
  return `grass:${Math.floor(point.x / PATCH_SIZE)},${Math.floor(point.z / PATCH_SIZE)}`;
}

export function grassCell(id: unknown) {
  if (typeof id !== 'string') return undefined;
  const parts = /^grass:(-?\d{1,8}),(-?\d{1,8})$/.exec(id);
  if (!parts) return undefined;
  const x = Number(parts[1]) * PATCH_SIZE, z = Number(parts[2]) * PATCH_SIZE;
  if (`grass:${x / PATCH_SIZE},${z / PATCH_SIZE}` !== id
    || x < -PLANET_WIDTH / 2 || x >= PLANET_WIDTH / 2 || z < -PLANET_HEIGHT / 2 || z > PLANET_HEIGHT / 2) return undefined;
  return { x: x + 1, z: Math.min(z + 1, PLANET_HEIGHT / 2) };
}

export function isBurntGrass(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= BURNT_GRASS_LIMIT
    && new Set(value).size === value.length && value.every(id => grassCell(id) !== undefined);
}
