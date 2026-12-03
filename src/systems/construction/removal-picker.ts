import * as THREE from 'three';
import type { ConstructionStages, StageTarget } from '../../construction-animation';
import type { ConstructionRenderer } from '../../construction-render';
import type { StructuralPiece } from '../../construction';
import type { RoadSegment } from '../../roads';
import type { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { World } from '../../world';

export type RemovalTarget<T> =
  | { category: 'piece'; piece: StructuralPiece }
  | { category: 'building'; model: THREE.Group; record: T }
  | { category: 'road'; road: RoadSegment };

export function removalTargetKey<T>(target: RemovalTarget<T>) {
  return target.category === 'piece' ? `piece:${target.piece.id}`
    : target.category === 'building' ? `building:${target.model.uuid}` : `road:${target.road.id}`;
}

export function visibleInScene(object: THREE.Object3D) {
  for (let current: THREE.Object3D | null = object; current; current = current.parent) {
    if (!current.visible) return false;
  }
  return true;
}

export interface RemovalPickerDependencies<T> {
  readonly canvas: Pick<HTMLCanvasElement, 'getBoundingClientRect'>;
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly world: Pick<World, 'group' | 'resourcePosition'> & {
    intersectTerrain(ray: THREE.Raycaster): THREE.Vector3 | undefined;
  };
  readonly runtimeFrame: Pick<PlanetaryRuntimeFrame, 'projectedToRender'>;
  readonly structures: readonly StructuralPiece[];
  readonly buildings: readonly THREE.Group[];
  readonly buildingRecords: readonly T[];
  readonly roads: readonly RoadSegment[];
  readonly roadModels: ReadonlyMap<string, THREE.Group>;
  readonly constructionRenderer: Pick<ConstructionRenderer, 'raycast'>;
  readonly constructionStages: Pick<ConstructionStages, 'buildFrames' | 'removalVisuals'>;
  readonly stationModel: THREE.Group | null;
  removalPointIsWorld(x: number, y: number): boolean;
}

export function createRemovalPicker<T>(deps: RemovalPickerDependencies<T>) {
  const removalRay = new THREE.Raycaster();

  function removalTargetFromStage(target: StageTarget): RemovalTarget<T> | null {
    if (target.category === 'piece') {
      const piece = deps.structures.find(candidate => candidate.id === target.id);
      return piece ? { category: 'piece', piece } : null;
    }
    if (target.category === 'road') {
      const road = deps.roads.find(candidate => candidate.id === target.id);
      return road ? { category: 'road', road } : null;
    }
    const index = deps.buildings.indexOf(target.model);
    return index < 0 ? null : { category: 'building', model: target.model, record: deps.buildingRecords[index] };
  }

  function pickRemovalTarget(clientX: number, clientY: number): RemovalTarget<T> | null {
    if (!(0, deps.removalPointIsWorld)(clientX, clientY)) return null;
    const rect = deps.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const pointer = new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
    deps.scene.updateMatrixWorld(true);
    deps.camera.updateMatrixWorld();
    removalRay.near = 0;
    removalRay.far = Infinity;
    removalRay.setFromCamera(pointer, deps.camera);
    const candidates: Array<{ target: RemovalTarget<T>; distance: number; cameraFaded?: boolean }> = deps.constructionRenderer.raycast(removalRay)
      .map(hit => ({ target: { category: 'piece', piece: hit.piece }, distance: hit.distance, cameraFaded: hit.cameraFaded }));

    const roots = new Map<THREE.Object3D, RemovalTarget<T>>();
    deps.buildings.forEach((model, index) => {
      if (model.visible) roots.set(model, { category: 'building', model, record: deps.buildingRecords[index] });
    });
    for (const road of deps.roads) {
      const model = deps.roadModels.get(road.id);
      if (model?.visible) roots.set(model, { category: 'road', road });
    }
    for (const hit of removalRay.intersectObjects([...roots.keys()], true)) {
      if (!visibleInScene(hit.object)) continue;
      let root: THREE.Object3D | null = hit.object;
      while (root && !roots.has(root)) root = root.parent;
      const target = root && roots.get(root);
      if (target) candidates.push({ target, distance: hit.distance });
    }
    for (const { frame, target: stageTarget } of deps.constructionStages.buildFrames()) {
      const target = removalTargetFromStage(stageTarget);
      if (!target) continue;
      const hit = removalRay.intersectObject(frame, true).find(intersection => visibleInScene(intersection.object));
      if (hit) candidates.push({ target, distance: hit.distance });
    }
    candidates.sort((a, b) => Number(Boolean(a.cameraFaded)) - Number(Boolean(b.cameraFaded)) || a.distance - b.distance);
    const closest = candidates[0];
    if (!closest) return null;

    // Only actual player construction is a target. Terrain, nature and the old
    // service station also occlude it, rather than allowing a click through them.
    removalRay.far = Math.max(0, closest.distance - 0.035);
    if (deps.world.intersectTerrain(removalRay)) return null;
    const stationModel = deps.stationModel;
    if (stationModel && removalRay.intersectObject(stationModel, true).some(hit => visibleInScene(hit.object))) return null;
    if (removalRay.intersectObjects(deps.constructionStages.removalVisuals(), true).some(hit => visibleInScene(hit.object))) return null;
    const nearRay = deps.world.group.children.filter(object => {
      if (!object.userData.resource && !object.userData.depositId) return false;
      const point = deps.runtimeFrame.projectedToRender(deps.world.resourcePosition(object));
      const radius = object.userData.resource === 'wood' ? 18 : 4;
      const along = point.clone().sub(removalRay.ray.origin).dot(removalRay.ray.direction);
      return along >= -radius && along <= closest.distance + radius
        && removalRay.ray.distanceSqToPoint(point) <= radius * radius;
    });
    if (removalRay.intersectObjects(nearRay, true).some(hit => visibleInScene(hit.object))) return null;
    return closest.target;
  }

  return pickRemovalTarget;
}
