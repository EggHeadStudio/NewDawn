import * as THREE from 'three';
import { updatePower, type PowerNode } from '../../power';
import { advanceSmelting, type Ingots, type SmeltingJob } from '../../smelting';
import type { ResourceStock } from '../../storage';
import { refreshStorageVisual } from '../storage/visual';

type UtilityBuilding = PowerNode & { smelting?: SmeltingJob; contents?: ResourceStock };

interface UtilityDependencies {
  readonly buildings: readonly THREE.Group[];
  readonly buildingRecords: UtilityBuilding[];
  readonly ingots: Ingots;
  updateResources(): void;
  updateObjective(): void;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function createBuildingUtilities(deps: UtilityDependencies) {
  let storageVisualTimer = 0;

  return {
    reset() {
      storageVisualTimer = 0;
    },
    updateSmelting(dt: number) {
      for (const building of deps.buildingRecords) {
        if (building.smelting && advanceSmelting(building.smelting, deps.ingots, dt)) {
          delete building.smelting;
          deps.updateResources();
          deps.toast('Smelting complete');
          void deps.saveGame(false);
        }
      }
    },
    updateStorageVisuals(dt: number) {
      storageVisualTimer -= dt;
      if (storageVisualTimer <= 0) {
        storageVisualTimer = 0.5;
        deps.buildings.forEach((building, index) => {
          const record = deps.buildingRecords[index];
          if (record.kind !== 'storage') return;
          refreshStorageVisual(building, record.contents);
        });
      }
    },
    rotateTurbines(dt: number) {
      deps.buildings.forEach(building => {
        if (building.userData.building === 'turbine') {
          const blades = building.userData.blades as THREE.Group;
          if (blades) blades.rotation.z += dt * 0.9;
        }
      });
    },
    updatePower(wind: number, dt: number) {
      const lampWasPowered = deps.buildingRecords.some(b => b.kind === 'lamp' && b.powered);
      updatePower(deps.buildingRecords, wind, dt);
      if (lampWasPowered !== deps.buildingRecords.some(b => b.kind === 'lamp' && b.powered)) deps.updateObjective();
      deps.buildings.forEach((building, index) => {
        if (deps.buildingRecords[index]?.kind === 'lamp') {
          const light = building.userData.light as THREE.PointLight;
          light.intensity = deps.buildingRecords[index].powered ? 8 : 0;
        }
        if (deps.buildingRecords[index]?.kind === 'smelter') {
          const embers = building.userData.embers as THREE.Mesh;
          embers.visible = Boolean(deps.buildingRecords[index].smelting);
        }
      });
    },
  };
}
