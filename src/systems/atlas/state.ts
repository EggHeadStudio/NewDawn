import { MathUtils } from 'three';
import type { AtlasState } from '../../geography';

export function resetAtlasState(state: AtlasState) {
  state.explored.splice(0, state.explored.length);
  state.markers.splice(0, state.markers.length);
  state.zoom = 1;
  state.centerLatitude = 0;
  state.centerLongitude = 0;
  state.level = 'world';
  delete state.detailZoom;
  delete state.returnPosition;
}

export function restoreAtlasState(state: AtlasState, saved: AtlasState | undefined) {
  if (!saved) return;
  state.explored.splice(0, state.explored.length, ...saved.explored);
  state.markers.splice(0, state.markers.length, ...saved.markers.map(marker => ({ ...marker })));
  state.zoom = saved.zoom;
  state.centerLatitude = Number.isFinite(saved.centerLatitude)
    ? MathUtils.clamp(saved.centerLatitude, -90, 90) : 0;
  state.centerLongitude = Number.isFinite(saved.centerLongitude)
    ? MathUtils.euclideanModulo(saved.centerLongitude + 180, 360) - 180 : 0;
  state.level = saved.level;
  state.detailZoom = saved.detailZoom;
  state.returnPosition = saved.returnPosition ? { ...saved.returnPosition } : undefined;
}
