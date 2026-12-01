import type { Group } from 'three';
import { updateStorageVisual } from '../../assets';
import { stockKeys, type ResourceStock } from '../../storage';

export function refreshStorageVisual(building: Group, contents?: ResourceStock) {
  const signature = contents ? stockKeys.map(key => contents[key]).join(',') : '';
  if (building.userData.stockSignature === signature) return;
  updateStorageVisual(building, contents);
  building.userData.stockSignature = signature;
}
