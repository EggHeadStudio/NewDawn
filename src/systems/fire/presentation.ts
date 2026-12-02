import * as THREE from 'three';
import { planetDistanceMeters } from '../../planet';
import { nearbyFireLights, type TorchState } from './torch';
import { fireLightIntensity, torchFirePosition, updateFireAnimation, type FireSparks, type createHandTorch } from './renderer';

interface FireBuilding {
  kind: string;
  x: number;
  y: number;
  z: number;
  id?: string;
  lit?: boolean;
}

type TorchPost<T extends FireBuilding> = T & { kind: 'torchpost'; id: string; lit: boolean };

export function isTorchPost<T extends FireBuilding>(record: T): record is TorchPost<T> {
  return record.kind === 'torchpost' && typeof record.id === 'string' && typeof record.lit === 'boolean';
}

interface FirePresentationDependencies<T extends FireBuilding> {
  readonly buildings: readonly THREE.Group[];
  readonly buildingRecords: readonly T[];
  readonly postLights: readonly THREE.PointLight[];
  readonly fireSparks: Pick<FireSparks, 'update'>;
  readonly torch: TorchState;
  readonly player: THREE.Group;
  readonly handTorch: ReturnType<typeof createHandTorch>;
  readonly driving: boolean;
  readonly renderDistance: number;
  readonly renderOrigin: THREE.Vector3;
}

export function createFirePresentation<T extends FireBuilding>(deps: FirePresentationDependencies<T>) {
  let visiblePostLights: TorchPost<T>[] = [];
  let postLightTimer = 0;

  return {
    reset() {
      visiblePostLights = [];
      postLightTimer = 0;
      deps.postLights.forEach(light => { light.intensity = 0; });
    },
    invalidate() {
      postLightTimer = 0;
    },
    forget(record: T) {
      visiblePostLights = visiblePostLights.filter(post => post !== record);
      postLightTimer = 0;
    },
    update(dt: number, elapsed: number, wind: number) {
      const { handTorch, player, torch } = deps;
      handTorch.group.visible = torch.equipped && !deps.driving;
      handTorch.fire.visible = torch.lit;
      const fireTime = elapsed / 1000;
      updateFireAnimation(fireTime, wind);
      handTorch.light.intensity = torch.lit && !deps.driving ? fireLightIntensity(fireTime) : 0;
      postLightTimer -= dt;
      if (postLightTimer <= 0) {
        const posts = deps.buildingRecords.filter(isTorchPost);
        visiblePostLights = nearbyFireLights(posts, player.position.x, player.position.z, deps.postLights.length, 18);
        deps.buildings.forEach((building, index) => {
          const record = deps.buildingRecords[index];
          if (!isTorchPost(record)) return;
          const visible = planetDistanceMeters(record, player.position) < deps.renderDistance * 24 + 12;
          building.visible = visible;
          const fire = building.getObjectByName('post-flame');
          if (fire) fire.visible = visible && record.lit;
        });
        postLightTimer = 0.5;
      }
      const sparks: THREE.Vector3[] = [];
      if (torch.lit && torch.equipped && !deps.driving) sparks.push(torchFirePosition(handTorch.fire, deps.renderOrigin));
      deps.postLights.forEach((light, index) => {
        const post = visiblePostLights[index];
        if (!post || !post.lit) { light.intensity = 0; return; }
        light.position.set(post.x, post.y + 1.95, post.z);
        light.intensity = fireLightIntensity(fireTime, index * 2);
        sparks.push(light.position);
      });
      deps.fireSparks.update(sparks, fireTime, wind);
    },
  };
}
