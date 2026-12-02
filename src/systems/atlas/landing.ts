import { isGeographicPosition, moveGeographic, type GeographicPosition } from '../../geography';

type Surface = { altitude: number; water: boolean };
export type LandingProbe = { status: 'clear'; surface: Surface } | { status: 'blocked' } | { status: 'unavailable' };
export type LandingResult =
  | { status: 'clear'; position: GeographicPosition; water: boolean }
  | { status: 'blocked' | 'unavailable' };

export function findAtlasLanding(destination: GeographicPosition, probe: (position: GeographicPosition) => LandingProbe): LandingResult {
  if (!isGeographicPosition(destination)) return { status: 'unavailable' };
  for (const radius of [0, 1, 2, 4, 6, 8]) {
    const directions = radius === 0 ? 1 : Math.max(8, Math.ceil(2 * Math.PI * radius));
    for (let direction = 0; direction < directions; direction++) {
      const position = radius === 0 ? { ...destination } : moveGeographic(destination, direction * 360 / directions, radius);
      const result = probe(position);
      if (result.status === 'unavailable') return result;
      if (result.status === 'clear') {
        if (!Number.isFinite(result.surface.altitude)) return { status: 'unavailable' };
        return { status: 'clear', position: { ...position, altitude: result.surface.altitude }, water: result.surface.water };
      }
    }
  }
  return { status: 'blocked' };
}
