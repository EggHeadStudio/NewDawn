import type { RoofState } from '../../../game/roof-state';
import type { SaveData } from '../../../save';
import { roofKey } from '../../construction/roof-runtime';

export function restoreRoofSettings(state: RoofState, save: Pick<SaveData, 'autoRoof' | 'roofStyle' | 'roofAxis' | 'pendingRoofs'>) {
  state.autoRoof = save.autoRoof ?? true;
  state.roofStyle = save.roofStyle ?? 'flat';
  state.roofAxis = save.roofAxis ?? 'auto';
  for (const request of save.pendingRoofs ?? []) state.pendingRoofs.set(roofKey(request), { ...request });
}
