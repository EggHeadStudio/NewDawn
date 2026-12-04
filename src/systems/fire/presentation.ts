import * as THREE from 'three';
import { isFireFixtureKind } from '../../gameplay';
import { FLOOR_HEIGHT, pieceOffset, type StructuralPiece } from '../../construction';
import { planetDistanceMeters } from '../../planet';
import { nearbyFireLights, type TorchState } from './torch';
import { fireLightIntensity, scaleStructureFlame, torchFirePosition, updateFireAnimation, type FireSparks, type createHandTorch } from './renderer';
import { structureFirePoint } from './spread';
import type { VegetationFirePoint } from './brush';

interface FireBuilding {
  kind: string;
  x: number;
  y: number;
  z: number;
  id?: string;
  lit?: boolean;
}

type FireFixture<T extends FireBuilding> = T & { kind: 'torchpost' | 'campfire'; id: string; lit: boolean };

export function isFireFixture<T extends FireBuilding>(record: T): record is FireFixture<T> {
  return isFireFixtureKind(record.kind) && typeof record.id === 'string' && typeof record.lit === 'boolean';
}

interface FirePresentationDependencies<T extends FireBuilding> {
  readonly buildings: readonly THREE.Group[];
  readonly buildingRecords: readonly T[];
  readonly postLights: readonly THREE.PointLight[];
  readonly structures?: readonly StructuralPiece[];
  readonly structureFlames?: readonly THREE.Group[];
  brushFlames?(): readonly VegetationFirePoint[];
  readonly fireSparks: Pick<FireSparks, 'update'>;
  readonly torch: TorchState;
  readonly player: THREE.Group;
  readonly handTorch: ReturnType<typeof createHandTorch>;
  readonly driving: boolean;
  readonly renderDistance: number;
  readonly renderOrigin: THREE.Vector3;
}

export function createFirePresentation<T extends FireBuilding>(deps: FirePresentationDependencies<T>) {
  let visiblePostLights: Array<FireFixture<T> | { kind: 'enclosed'; id: string; lit: true; x: number; y: number; z: number }> = [];
  let postLightTimer = 0;

  return {
    reset() {
      visiblePostLights = [];
      postLightTimer = 0;
      deps.postLights.forEach(light => { light.intensity = 0; });
      deps.structureFlames?.forEach(flame => { flame.visible = false; });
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
        const posts = deps.buildingRecords.filter(isFireFixture);
        if (deps.structureFlames && deps.structures) {
          const nearby = [...(deps.brushFlames?.() ?? []).filter(point => planetDistanceMeters(point, player.position) < 18),
            ...deps.structures.filter(piece => piece.burning && Math.abs(player.position.y - piece.y) < 9
              && planetDistanceMeters(piece, player.position) < 24).map(structureFirePoint)];
          deps.structureFlames.forEach((flame, index) => {
            const point = nearby[index];
            flame.visible = Boolean(point);
            if (point) {
              const tree = 'fuel' in point && point.fuel === 'tree';
              flame.position.set(point.x, point.y + (tree ? 0.3 : 0), point.z);
              scaleStructureFlame(flame, tree);
              if ('fuel' in point && point.fuel === 'grass') flame.scale.set(2.4, 1.1, 2.4);
            }
          });
        }
        const enclosed = (deps.structures ?? []).flatMap(piece => {
          if (piece.kind !== 'wallLight' && piece.kind !== 'ceilingLight') return [];
          const wall = piece.kind === 'wallLight';
          if (Math.abs(player.position.y - piece.y) > 5) return [];
          const offset = pieceOffset(piece.rotation, 0, wall ? 0.48 : 0);
          return [{ kind: 'enclosed' as const, id: piece.id, lit: true as const, x: piece.x + offset.x,
            y: piece.y + (wall ? 1.83 : FLOOR_HEIGHT - 0.27), z: piece.z + offset.z }];
        });
        visiblePostLights = nearbyFireLights([...posts, ...enclosed], player.position.x, player.position.z, deps.postLights.length, 18);
        deps.buildings.forEach((building, index) => {
          const record = deps.buildingRecords[index];
          if (!isFireFixture(record)) return;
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
        if (post.kind === 'enclosed') {
          light.position.set(post.x, post.y, post.z);
          light.intensity = 22;
          return;
        }
        light.position.set(post.x, post.y + (post.kind === 'campfire' ? 0.53 : 1.95), post.z);
        light.intensity = fireLightIntensity(fireTime, index * 2) * (post.kind === 'campfire' ? 1.5 : 1);
        sparks.push(light.position);
      });
      deps.fireSparks.update(sparks, fireTime, wind);
    },
  };
}
