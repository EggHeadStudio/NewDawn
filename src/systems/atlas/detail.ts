import { atlasBiomeColors } from './biomes';
import { MAX_ATLAS_ZOOM, normalizeLongitude } from '../../geography';
import { geographicToPlanetPosition } from '../../planet';
import { biomeAt, terrainHeight, type Biome } from '../../world';
import { HIGHLAND_SNOW_LINE } from '../terrain/highlands';

export const ATLAS_TILE_SIZE = 32;
export const MAX_ATLAS_DETAIL_TILES = 384;
export { MAX_ATLAS_ZOOM } from '../../geography';

export interface AtlasTile {
  level: number;
  x: number;
  y: number;
  pixels: Uint8ClampedArray;
  completed: number;
}

export interface AtlasTilePlacement {
  level: number;
  x: number;
  y: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

const colors = new Map<Biome, readonly [number, number, number]>();
function biomeColor(biome: Biome) {
  let channels = colors.get(biome);
  if (!channels) {
    const color = Number.parseInt(atlasBiomeColors[biome].slice(1), 16);
    channels = [color >> 16, (color >> 8) & 255, color & 255];
    colors.set(biome, channels);
  }
  return channels;
}

function classicAtlasBiome(x: number, z: number, seed: number, height: number): Biome {
  if (height < -0.15) return 'ocean';
  if (height < 0.45) return 'beach';
  if (height >= HIGHLAND_SNOW_LINE) return 'snow';
  const biome = biomeAt(x, z, seed);
  return biome === 'ocean' || biome === 'beach' ? 'grass' : biome;
}

export function atlasDetailLevel(zoom: number) {
  return Math.max(4, Math.min(21, Math.floor(Math.log2(Math.max(1, zoom))) + 4));
}

export function atlasPointAt(centerLatitude: number, centerLongitude: number, zoom: number, x: number, y: number) {
  if (![centerLatitude, centerLongitude, zoom, x, y].every(Number.isFinite)
    || centerLatitude < -90 || centerLatitude > 90 || zoom < 1 || zoom > MAX_ATLAS_ZOOM
    || x < 0 || x > 1 || y < 0 || y > 1) return null;
  const latitude = centerLatitude + (0.5 - y) * 180 / zoom;
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return null;
  const longitude = normalizeLongitude(centerLongitude + (x - 0.5) * 360 / zoom);
  return Number.isFinite(longitude) ? { latitude, longitude } : null;
}

export function visibleAtlasTiles(centerLatitude: number, centerLongitude: number, zoom: number): AtlasTilePlacement[] {
  if (![centerLatitude, centerLongitude, zoom].every(Number.isFinite)
    || centerLatitude < -90 || centerLatitude > 90 || zoom < 1 || zoom > MAX_ATLAS_ZOOM) return [];
  const level = atlasDetailLevel(zoom);
  const count = 2 ** level;
  const centerX = (normalizeLongitude(centerLongitude) + 180) / 360 * count;
  const centerY = (90 - centerLatitude) / 180 * count;
  const halfSpan = count / (2 * zoom);
  const startX = Math.floor(centerX - halfSpan);
  const endX = Math.ceil(centerX + halfSpan) - 1;
  const startY = Math.max(0, Math.floor(centerY - halfSpan));
  const endY = Math.min(count - 1, Math.ceil(centerY + halfSpan) - 1);
  const tileSize = zoom / count;
  const placements: AtlasTilePlacement[] = [];
  for (let y = startY; y <= endY; y++) {
    for (let unwrappedX = startX; unwrappedX <= endX; unwrappedX++) {
      placements.push({
        level, x: ((unwrappedX % count) + count) % count, y,
        left: (unwrappedX - (centerX - halfSpan)) * tileSize,
        top: (y - (centerY - halfSpan)) * tileSize,
        width: tileSize, height: tileSize,
      });
    }
  }
  return placements.sort((a, b) =>
    Math.hypot(a.left + a.width / 2 - 0.5, a.top + a.height / 2 - 0.5)
      - Math.hypot(b.left + b.width / 2 - 0.5, b.top + b.height / 2 - 0.5));
}

export function atlasTileSamplePosition(tile: Pick<AtlasTile, 'level' | 'x' | 'y'>, sample: number) {
  const count = 2 ** tile.level;
  const px = sample % ATLAS_TILE_SIZE;
  const py = Math.floor(sample / ATLAS_TILE_SIZE);
  return {
    latitude: 90 - (tile.y + (py + 0.5) / ATLAS_TILE_SIZE) / count * 180,
    longitude: -180 + (tile.x + (px + 0.5) / ATLAS_TILE_SIZE) / count * 360,
  };
}

export function sampleAtlasTile(tile: AtlasTile, seed: number, budget: number,
  heightAt: (x: number, z: number) => number = (x, z) => terrainHeight(x, z, seed),
  profileBiome?: (x: number, z: number, height: number) => Biome) {
  if (!Number.isFinite(budget) || budget < 0 || !Number.isFinite(seed)) throw new RangeError('Invalid atlas sample request');
  const end = Math.min(ATLAS_TILE_SIZE ** 2, tile.completed + Math.max(0, Math.floor(budget)));
  const start = tile.completed;
  for (; tile.completed < end; tile.completed++) {
    const point = atlasTileSamplePosition(tile, tile.completed);
    const position = geographicToPlanetPosition(point.latitude, point.longitude);
    const ground = heightAt(position.x, position.z);
    if (!Number.isFinite(ground)) throw new RangeError('Atlas terrain sample is unavailable');
    const biome = profileBiome ? profileBiome(position.x, position.z, ground)
      : classicAtlasBiome(position.x, position.z, seed, ground);
    const color = biomeColor(biome);
    const shade = profileBiome ? atlasReliefShade(ground) : Math.max(-12, Math.min(12, ground * 1.2));
    const offset = tile.completed * 4;
    tile.pixels[offset] = Math.round(color[0] + shade);
    tile.pixels[offset + 1] = Math.round(color[1] + shade);
    tile.pixels[offset + 2] = Math.round(color[2] + shade);
    tile.pixels[offset + 3] = 255;
  }
  return tile.completed - start;
}

export function atlasReliefShade(height: number) {
  return Math.round(Math.max(-30, Math.min(25, height / (height < 0 ? 280 : 220))));
}

export class AtlasDetailCache {
  private seed: number | undefined;
  private tiles = new Map<string, AtlasTile>();

  get size() { return this.tiles.size; }

  clear() { this.tiles.clear(); this.seed = undefined; }

  get(level: number, x: number, y: number, seed: number) {
    if (!Number.isInteger(level) || level < 0 || level > 21 || !Number.isInteger(x)
      || !Number.isInteger(y) || x < 0 || y < 0 || x >= 2 ** level || y >= 2 ** level
      || !Number.isFinite(seed)) throw new RangeError('Invalid atlas tile');
    if (this.seed !== seed) { this.tiles.clear(); this.seed = seed; }
    const key = `${level}/${x}/${y}`;
    let tile = this.tiles.get(key);
    if (tile) this.tiles.delete(key);
    else tile = { level, x, y, pixels: new Uint8ClampedArray(ATLAS_TILE_SIZE ** 2 * 4), completed: 0 };
    this.tiles.set(key, tile);
    if (this.tiles.size > MAX_ATLAS_DETAIL_TILES) {
      const oldest = this.tiles.keys().next().value;
      if (oldest !== undefined) this.tiles.delete(oldest);
    }
    return tile;
  }
}
