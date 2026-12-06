import { geographicToPlanetPosition, movePlanetPosition, PLANET_HEIGHT, PLANET_WIDTH, planetCoordinates } from '../../planet';
import { biomeAt, seededNoise } from '../../world';

export type LifePoint = { x: number; z: number };
export interface LifeRegion { key: string; index: number; anchor: LifePoint }
/** Latitude-adjusted cells, including one-column polar caps. No planet-sized arrays. */
export function lifeRegion(point: LifePoint, meters: number): LifeRegion {
  const rows = Math.ceil(PLANET_HEIGHT / meters);
  const p = planetCoordinates(point.x, point.z);
  const row = Math.min(rows - 1, Math.floor((p.z / PLANET_HEIGHT + 0.5) * rows));
  const z = ((row + 0.5) / rows - 0.5) * PLANET_HEIGHT;
  const columns = row === 0 || row === rows - 1 ? 1
    : Math.max(1, Math.round(2 * rows * Math.cos(z / PLANET_HEIGHT * Math.PI)));
  const column = Math.min(columns - 1, Math.floor((p.x / PLANET_WIDTH + 0.5) * columns));
  return { key: `${row}:${column}`, index: row * rows * 2 + column,
    anchor: { x: ((column + 0.5) / columns - 0.5) * PLANET_WIDTH, z } };
}
export function nearbyLifeRegions(point: LifePoint, meters: number) {
  return [...new Map([point, ...Array.from({ length: 8 }, (_, i) =>
    movePlanetPosition(point, i * 45, meters))].map(p => {
    const region = lifeRegion(p, meters);
    return [region.key, region] as const;
  })).values()];
}
export const SETTLEMENT_CELL_METERS = 384;
export interface SettlementSite extends LifePoint { id: string; index: number; y: number }
export function settlementSite(seed: number, region: LifeRegion, heightAt: (x: number, z: number) => number,
  habitatAt = (x: number, z: number) => biomeAt(x, z, seed),
  terrainClear?: (site: SettlementSite) => boolean): SettlementSite | null {
  // Sparse hamlets; snow/ice, desert and ocean are not silently populated with farmers.
  if (seededNoise(region.index, 71, seed) < 0.7) return null;
  for (let attempt = 0; attempt < 12; attempt++) {
    const point = movePlanetPosition(region.anchor, seededNoise(region.index, attempt, seed) * 360, attempt * 8);
    const x = Math.round(point.x / 2) * 2, z = Math.round(point.z / 2) * 2;
    if (lifeRegion({ x, z }, SETTLEMENT_CELL_METERS).key !== region.key) continue;
    const biome = habitatAt(x, z);
    if (biome !== 'grass' && biome !== 'forest') continue;
    const y = Math.round(heightAt(x, z) * 4) / 4;
    if (!Number.isFinite(y) || y <= 0.6) continue;
    const offsets = terrainClear ? [-2.25, -1.25, 0, 1.25, 2.25] : [-2.25, 0, 2.25];
    if (offsets.some(dx => offsets.some(dz => {
      const height = heightAt(x + dx, z + dz);
      return !Number.isFinite(height) || height <= 0.6 || Math.abs(height - y) > 0.2;
    }))) continue;
    const site = { id: `settlement:${region.key}`, index: region.index, x, z, y };
    if (!terrainClear || terrainClear(site)) return site;
  }
  return null;
}
/** Representative, real sites visible immediately at world scale; local cells use the same generator. */
export function atlasSettlementSites(seed: number, heightAt: (x: number, z: number) => number,
  habitatAt?: (x: number, z: number) => ReturnType<typeof biomeAt>, terrainClear?: (site: SettlementSite) => boolean) {
  const sites: SettlementSite[] = [];
  for (let latitude = -60; latitude <= 60; latitude += 15) for (let longitude = -180; longitude < 180; longitude += 15) {
    const point = geographicToPlanetPosition(latitude, longitude);
    // A continent's coarse Atlas sample can land offshore, in a desert or on a steep ridge.
    const candidates = terrainClear ? [point, ...Array.from({ length: 8 }, (_, i) =>
      movePlanetPosition(point, i * 45, 300_000))] : [point];
    for (const candidate of candidates) {
      if (terrainClear && heightAt(candidate.x, candidate.z) < -10) continue;
      const site = settlementSite(seed, lifeRegion(candidate, SETTLEMENT_CELL_METERS), heightAt, habitatAt, terrainClear);
      if (site) { sites.push(site); break; }
    }
  }
  return sites;
}
