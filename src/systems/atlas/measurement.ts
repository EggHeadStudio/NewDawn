import { geographicDistanceMeters } from '../../geography';

export type AtlasRoutePoint = { latitude: number; longitude: number };
export const MAX_ATLAS_ROUTE_POINTS = 64;

export function measureAtlasRoute(points: readonly AtlasRoutePoint[]) {
  const segments = points.slice(1).map((point, index) => geographicDistanceMeters(points[index], point));
  return { segments, total: segments.reduce((sum, distance) => sum + distance, 0) };
}

export function formatAtlasDistance(meters: number) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(2)} km`;
}
