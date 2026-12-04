import {
  createBattery, createCable, createGenerator, createLamp, createShelter, createSmelter,
  createStorage, createWindTurbine,
} from '../../assets';
import type { BuildingKind } from '../../gameplay';
import { createCampfire, createTorchPost } from '../fire/renderer';

export function createBuilding(kind: BuildingKind) {
  if (kind === 'storage') return createStorage();
  if (kind === 'lamp') return createLamp();
  if (kind === 'generator') return createGenerator();
  if (kind === 'turbine') return createWindTurbine();
  if (kind === 'battery') return createBattery();
  if (kind === 'cable') return createCable();
  if (kind === 'smelter') return createSmelter();
  if (kind === 'torchpost') return createTorchPost();
  if (kind === 'campfire') return createCampfire();
  return createShelter();
}
