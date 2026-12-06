import { geographicToPlanetPosition, PLANET_HEIGHT, PLANET_WIDTH } from '../../planet';
import { SEA_LEVEL } from './sea-surface';

export const EARTH_TERRAIN_PROFILE = 'earth-v1';
const EARTH_TERRAIN_ASSET = 'assets/maps/earth-terrain-v1.pack';
const RELIEF_WIDTH = 3600;
const RELIEF_ROWS = 1801;
const COAST_COLUMNS = 1440;
const COAST_ROWS = 720;
const SHORE_LIMIT = 1200;
const METERS_PER_DEGREE = PLANET_WIDTH / 360;
const maskOffset = 8 + RELIEF_WIDTH * RELIEF_ROWS * 2;
const coastOffset = maskOffset + COAST_COLUMNS * COAST_ROWS / 8;
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const wrapColumn = (x: number) => (x + COAST_COLUMNS) % COAST_COLUMNS;

export class EarthTerrain {
  private readonly relief: Int16Array;
  private readonly land: Uint8Array;
  private readonly segments: Int32Array;
  private readonly cells = new Map<number, number[]>();

  constructor(binary: ArrayBuffer) {
    if (binary.byteLength < coastOffset || new DataView(binary).getUint32(0) !== 0x4e444531) {
      throw new Error('Invalid Earth terrain header');
    }
    const count = new DataView(binary).getUint32(4, true);
    if (count < 1 || count > 500000 || binary.byteLength !== coastOffset + count * 16) {
      throw new Error('Invalid Earth terrain size');
    }
    this.relief = new Int16Array(binary, 8, RELIEF_WIDTH * RELIEF_ROWS);
    this.land = new Uint8Array(binary, maskOffset, coastOffset - maskOffset);
    this.segments = new Int32Array(binary, coastOffset);
    const latMargin = SHORE_LIMIT / METERS_PER_DEGREE;
    for (let i = 0; i < this.segments.length; i += 4) {
      if (i > 0) {
        this.segments[i] += this.segments[i - 4];
        this.segments[i + 1] += this.segments[i - 3];
      }
      const ax = this.segments[i] / 100000, ay = this.segments[i + 1] / 100000;
      const bx = ax + this.segments[i + 2] / 100000, by = ay + this.segments[i + 3] / 100000;
      const maxLat = Math.max(Math.abs(ay), Math.abs(by)) + latMargin;
      const lonMargin = latMargin / Math.max(0.01, Math.cos(maxLat * Math.PI / 180));
      const left = Math.floor((Math.min(ax, bx) + 180 - lonMargin) * 4);
      const right = Math.floor((Math.max(ax, bx) + 180 + lonMargin) * 4);
      const bottom = Math.max(0, Math.floor((Math.min(ay, by) + 90 - latMargin) * 4));
      const top = Math.min(COAST_ROWS - 1, Math.floor((Math.max(ay, by) + 90 + latMargin) * 4));
      for (let row = bottom; row <= top; row++) for (let col = left; col <= right; col++) {
        const key = row * COAST_COLUMNS + wrapColumn(col);
        const edges = this.cells.get(key);
        if (edges) edges.push(i);
        else this.cells.set(key, [i]);
      }
    }
    for (let i = 0; i < this.relief.length; i += RELIEF_WIDTH) {
      for (let j = i + 1; j < i + RELIEF_WIDTH; j++) this.relief[j] += this.relief[j - 1];
    }
  }

  spawn(seed: number) {
    const origin = geographicToPlanetPosition(52.07, 4.24);
    for (let dz = -800; dz <= 800; dz += 20) for (let dx = -800; dx <= 800; dx += 20) {
      const x = Math.round(origin.x) + dx, z = Math.round(origin.z) + dz;
      const y = this.height(x, z, seed);
      if (y < 1.4 || y > 8) continue;
      if ([[-12, -12], [-12, 12], [12, -12], [12, 12]].some(([a, b]) =>
        Math.abs(this.height(x + a, z + b, seed) - y) > 1.1)) continue;
      if ([[-70, 0], [70, 0], [0, -70], [0, 70], [-50, 50], [50, -50]].some(([a, b]) =>
        this.height(x + a, z + b, seed) < SEA_LEVEL - 0.75)) return { x, z };
    }
    return null;
  }

  height(x: number, z: number, seed: number) {
    const lon = x / PLANET_WIDTH * 360;
    const lat = z / PLANET_HEIGHT * 180;
    const col = Math.floor((lon + 180) * 4);
    const row = clamp(Math.floor((lat + 90) * 4), 0, COAST_ROWS - 1);
    const cell = row * COAST_COLUMNS + wrapColumn(col);
    let land = (this.land[cell >> 3] & (1 << (cell & 7))) !== 0;
    const cosine = Math.cos(lat * Math.PI / 180);
    const scaleX = Math.max(0.01, cosine);
    let shoreSq = SHORE_LIMIT ** 2;
    const edges = this.cells.get(cell);
    if (edges) {
      const px = (col + 0.5) / 4 - 180 - lon, py = (row + 0.5) / 4 - 90 - lat;
      for (const i of edges) {
        let ax = this.segments[i] / 100000 - lon;
        if (ax < -180) ax += 360;
        else if (ax > 180) ax -= 360;
        const ay = this.segments[i + 1] / 100000 - lat;
        const dx = this.segments[i + 2] / 100000, dy = this.segments[i + 3] / 100000;
        // Toggle the cell-center land bit at each coast crossing to the sample.
        const da = px * ay - py * ax, db = px * (ay + dy) - py * (ax + dx);
        if ((da > 0) !== (db > 0)) {
          const t = da / (da - db);
          const at = ((ax + t * dx) * px + (ay + t * dy) * py) / (px * px + py * py);
          if (at >= 0 && at < 1) land = !land;
        }
        const u = dx * scaleX, v = ax * scaleX;
        const t = clamp(-(v * u + ay * dy) / (u * u + dy * dy), 0, 1);
        shoreSq = Math.min(shoreSq, ((v + u * t) ** 2 + (ay + dy * t) ** 2) * METERS_PER_DEGREE ** 2);
      }
    }
    const gx = (lon + 180) * 10, gy = clamp((lat + 90) * 10, 0, RELIEF_ROWS - 1);
    const ix = Math.floor(gx) % RELIEF_WIDTH, next = (ix + 1) % RELIEF_WIDTH;
    const iy = Math.min(RELIEF_ROWS - 2, Math.floor(gy));
    const a = this.relief[iy * RELIEF_WIDTH + ix], b = this.relief[iy * RELIEF_WIDTH + next];
    const c = this.relief[(iy + 1) * RELIEF_WIDTH + ix], d = this.relief[(iy + 1) * RELIEF_WIDTH + next];
    const relief = mix(mix(a, b, gx % 1), mix(c, d, gx % 1), gy - iy);
    // Periodic geographic detail; the exact shore sign comes from vectors, not the coarse elevation grid.
    const detail = cosine * Math.sin(x * (36000 * Math.PI * 2 / PLANET_WIDTH) + seed * 0.01)
      * Math.cos(z * 0.005 - seed * 0.013);
    const rough = cosine * Math.sin(x * (480000 * Math.PI * 2 / PLANET_WIDTH) + z * 0.023)
      * Math.cos(z * 0.037 + seed * 0.021);
    const shore = Math.sqrt(shoreSq);
    const inland = smooth(shore / SHORE_LIMIT);
    if (!land) return SEA_LEVEL - mix(shore * (0.04 + 0.02 * detail),
      Math.max(12, -relief + detail * 9 + rough * 2), inland);
    const grade = mix(0.10 + 0.075 * detail + 0.035 * rough, 0.63 + 0.18 * detail,
      smooth(clamp((relief - 90) / 180, 0, 1)));
    const coastal = Math.min(shore * grade, Math.max(2.2, relief) + rough * 0.5);
    const ground = Math.max(2.2, relief + detail * 2.2 + rough * 0.85);
    return SEA_LEVEL + mix(coastal, ground, inland);
  }
}

export function earthSnowLine(latitude: number) {
  return Math.max(300, 4800 - Math.abs(latitude) * 56);
}

let pending: Promise<EarthTerrain> | undefined;
export function loadEarthTerrain(): Promise<EarthTerrain> {
  return pending ??= (async () => {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}${EARTH_TERRAIN_ASSET}`);
      if (!response.ok || !response.body) throw new Error(`Earth terrain request failed: ${response.status}`);
      const decompressed = response.body.pipeThrough(new DecompressionStream('gzip'));
      return new EarthTerrain(await new Response(decompressed).arrayBuffer());
    } catch (error) {
      pending = undefined;
      throw error;
    }
  })();
}
