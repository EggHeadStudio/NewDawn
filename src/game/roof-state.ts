import type { RoofStyle } from '../construction';
import type { RoofAxis, RoofRequest } from '../roof';

export const NEW_GAME_ROOF_STYLE: RoofStyle = 'gable';

export interface RoofState {
  autoRoof: boolean;
  roofStyle: RoofStyle;
  roofAxis: RoofAxis;
  pendingRoofs: Map<string, RoofRequest>;
}

export function createRoofState(): RoofState {
  return {
    autoRoof: false,
    roofStyle: NEW_GAME_ROOF_STYLE,
    roofAxis: 'auto',
    pendingRoofs: new Map(),
  };
}

export function resetRoofSettings(state: RoofState) {
  state.autoRoof = false;
  state.roofStyle = NEW_GAME_ROOF_STYLE;
  state.roofAxis = 'auto';
}
