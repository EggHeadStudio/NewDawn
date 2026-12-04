import * as THREE from 'three';
import { edgeHeight, FLOOR_HEIGHT, isDoor, isFloorPiece, isWindow, type StructuralPiece } from './construction';
import { createRemovedPieceVisual } from './construction-render';
import type { BuildingKind } from './gameplay';
import type { RoadSegment } from './roads';
import { disposeStorageVisual } from './systems/storage/model';
import { STORAGE_LAYOUT } from './systems/storage/layout';

export type ConstructionDirection = 'build' | 'remove';
export type ConstructionPhase = 'frame' | 'finished' | 'done';
export const CONSTRUCTION_STAGE_DURATION = 1.2;
const transitionTime = 0.6;
const maxStages = 48;

export function constructionPhase(direction: ConstructionDirection, elapsed: number): ConstructionPhase {
  if (elapsed >= CONSTRUCTION_STAGE_DURATION) return 'done';
  return (elapsed < transitionTime) === (direction === 'build') ? 'frame' : 'finished';
}

export type StageTarget =
  | { category: 'piece'; id: string }
  | { category: 'building'; model: THREE.Group }
  | { category: 'road'; id: string };

type Stage = {
  key: string;
  kind: string;
  direction: ConstructionDirection;
  elapsed: number;
  frame: THREE.Group;
  full?: THREE.Group;
  disposeFull: boolean;
  target: StageTarget;
  anchor: () => { x: number; y: number; z: number; rotation: number };
};

function disposeVisual(group: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
}

/**
 * Transient render-only stages. The caller commits collision, cost/refund and
 * saves before starting them. Loaded objects are never implicitly animated.
 */
export class ConstructionStages {
  readonly group = new THREE.Group();
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly timber = new THREE.MeshStandardMaterial({ color: '#b78c5c', roughness: 0.9 });
  private readonly metal = new THREE.MeshStandardMaterial({ color: '#9aa39a', roughness: 0.85 });
  private readonly roadBase = new THREE.MeshStandardMaterial({ color: '#9d8b72', roughness: 1 });
  private readonly stages = new Map<string, Stage>();

  private beam(group: THREE.Group, x: number, y: number, z: number, sx: number, sy: number, sz: number,
    material = this.timber) {
    const mesh = new THREE.Mesh(this.box, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    group.add(mesh);
    return mesh;
  }

  private between(group: THREE.Group, a: THREE.Vector3, b: THREE.Vector3, thickness = 0.11, material = this.timber) {
    const vector = b.clone().sub(a);
    const mesh = this.beam(group, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2,
      thickness, vector.length(), thickness, material);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vector.normalize());
  }

  private floorFrame(group: THREE.Group, y: number) {
    for (const z of [-0.9, 0.9]) this.beam(group, 0, y, z, 1.95, 0.12, 0.12);
    for (const x of [-0.9, -0.3, 0.3, 0.9]) this.beam(group, x, y, 0, 0.12, 0.12, 1.8);
  }

  private pieceFrame(piece: StructuralPiece) {
    const group = new THREE.Group();
    if (isFloorPiece(piece.kind)) {
      this.floorFrame(group, 0.1);
    } else if (piece.kind === 'roof') {
      if (!piece.roofShape) this.floorFrame(group, FLOOR_HEIGHT);
      else {
        const { axis, heights } = piece.roofShape;
        const point = (cross: number, along: number, height: number) => axis === 0
          ? new THREE.Vector3(cross, FLOOR_HEIGHT + height, along)
          : new THREE.Vector3(along, FLOOR_HEIGHT + height, cross);
        for (const along of [-0.9, 0, 0.9]) for (let index = 0; index < 2; index++) {
          this.between(group, point(index - 1, along, heights[index]), point(index, along, heights[index + 1]));
        }
        for (let index = 0; index < 3; index++) {
          this.between(group, point(index - 1, -0.95, heights[index]), point(index - 1, 0.95, heights[index]));
        }
      }
    } else if (piece.kind === 'stairs') {
      for (const x of [-0.83, 0.83]) {
        this.between(group, new THREE.Vector3(x, 0.08, -0.95), new THREE.Vector3(x, FLOOR_HEIGHT, 0.95), 0.14);
      }
      for (let index = 0; index < 5; index++) {
        this.beam(group, 0, 0.12 + index * 0.55, -0.85 + index * 0.43, 1.7, 0.11, 0.18);
      }
    } else {
      const width = isDoor(piece.kind) ? 1.45 : isWindow(piece.kind) ? 1.24 : 1.9;
      const bottom = isWindow(piece.kind) ? 0.92 : 0.08;
      const top = isWindow(piece.kind) ? 1.94 : isDoor(piece.kind) ? 2.04 : edgeHeight(piece.kind) - 0.05;
      for (const x of [-width / 2, width / 2]) this.beam(group, x, (top + bottom) / 2, 0, 0.12, top - bottom, 0.16);
      for (const y of [bottom, top]) this.beam(group, 0, y, 0, width, 0.12, 0.16);
      if (piece.kind === 'wall') {
        for (const x of [-0.48, 0, 0.48]) this.beam(group, x, 1.15, 0, 0.1, 2.2, 0.13);
      } else if (isWindow(piece.kind) || piece.kind === 'windowframe') {
        this.beam(group, 0, 1.43, 0, 0.08, isWindow(piece.kind) ? 1 : 1.05, 0.12);
        this.beam(group, 0, 0.87, 0, width, 0.1, 0.14);
      } else if (isDoor(piece.kind)) {
        this.beam(group, 0, 1, 0, width, 0.1, 0.12);
      }
    }
    return group;
  }

  private buildingFrame(kind: BuildingKind) {
    const dimensions: Record<BuildingKind, [number, number, number]> = {
      shelter: [3.1, 2.25, 3.1], storage: [2 * STORAGE_LAYOUT.halfWidth, STORAGE_LAYOUT.wallHeight, 2 * STORAGE_LAYOUT.halfDepth], lamp: [0.42, 2.4, 0.42],
      generator: [1.8, 1.25, 1.2], turbine: [0.7, 3.8, 0.7], battery: [1.05, 1.1, 0.8],
      cable: [0.38, 0.85, 0.38], smelter: [1.7, 1.75, 1.7], torchpost: [0.3, 1.7, 0.3], campfire: [1, 0.23, 1],
    };
    const [width, height, depth] = dimensions[kind];
    const group = new THREE.Group();
    const material = kind === 'storage' || kind === 'shelter' || kind === 'torchpost' ? this.timber : this.metal;
    const thickness = Math.min(0.13, width / 3, depth / 3);
    for (const x of [-width / 2, width / 2]) for (const z of [-depth / 2, depth / 2]) {
      this.beam(group, x, height / 2, z, thickness, height, thickness, material);
    }
    for (const y of [0.08, height]) {
      for (const z of [-depth / 2, depth / 2]) this.beam(group, 0, y, z, width, thickness, thickness, material);
      for (const x of [-width / 2, width / 2]) this.beam(group, x, y, 0, thickness, thickness, depth, material);
    }
    if (kind === 'shelter') {
      for (const x of [-width / 2, width / 2]) {
        this.between(group, new THREE.Vector3(x, height, -depth / 2), new THREE.Vector3(x, height + 0.7, 0));
        this.between(group, new THREE.Vector3(x, height + 0.7, 0), new THREE.Vector3(x, height, depth / 2));
      }
    }
    return group;
  }

  private roadFrame() {
    const group = new THREE.Group();
    this.beam(group, 0, 0.025, 0, 1.9, 0.05, 1.9, this.roadBase);
    for (const x of [-0.9, 0, 0.9]) this.beam(group, x, 0.07, 0, 0.1, 0.08, 1.9, this.timber);
    for (const z of [-0.9, 0.9]) this.beam(group, 0, 0.07, z, 1.9, 0.08, 0.1, this.timber);
    return group;
  }

  private add(stage: Stage) {
    this.cancel(stage.key);
    while (this.stages.size >= maxStages) this.cancel(this.stages.keys().next().value!);
    this.stages.set(stage.key, stage);
    this.group.add(stage.frame);
    if (stage.disposeFull && stage.full) this.group.add(stage.full);
    this.updateStage(stage);
  }

  startPiece(piece: StructuralPiece, direction: ConstructionDirection, paintColor?: string) {
    const key = `piece:${piece.id}`;
    const frame = this.pieceFrame(piece);
    const full = direction === 'remove' ? createRemovedPieceVisual(piece, paintColor) : undefined;
    this.add({
      key, kind: piece.kind, direction, elapsed: 0, frame, full, disposeFull: Boolean(full),
      target: { category: 'piece', id: piece.id },
      anchor: () => ({ x: piece.x, y: piece.y, z: piece.z, rotation: piece.rotation * Math.PI / 2 }),
    });
  }

  startBuilding(kind: BuildingKind, model: THREE.Group, direction: ConstructionDirection) {
    this.add({
      key: `building:${model.uuid}`, kind, direction, elapsed: 0, frame: this.buildingFrame(kind),
      full: model, disposeFull: direction === 'remove', target: { category: 'building', model },
      anchor: () => ({ x: model.position.x, y: model.position.y, z: model.position.z, rotation: model.rotation.y }),
    });
  }

  startRoad(road: RoadSegment, direction: ConstructionDirection, removedVisual?: THREE.Group) {
    this.add({
      key: `road:${road.id}`, kind: `${road.kind} road`, direction, elapsed: 0, frame: this.roadFrame(),
      full: removedVisual, disposeFull: Boolean(removedVisual), target: { category: 'road', id: road.id },
      anchor: () => ({ x: road.x, y: road.height + 0.035, z: road.z, rotation: road.rotation }),
    });
  }

  private updateStage(stage: Stage) {
    const phase = constructionPhase(stage.direction, stage.elapsed);
    const position = stage.anchor();
    stage.frame.position.set(position.x, position.y, position.z);
    stage.frame.rotation.y = position.rotation;
    stage.frame.visible = phase === 'frame';
    if (stage.full) {
      if (stage.disposeFull && stage.target.category !== 'building') {
        stage.full.position.set(position.x, position.y, position.z);
        stage.full.rotation.y = position.rotation;
      }
      stage.full.visible = phase === 'finished';
    }
  }

  update(dt: number) {
    for (const stage of [...this.stages.values()]) {
      stage.elapsed += Math.max(0, dt);
      if (constructionPhase(stage.direction, stage.elapsed) === 'done') this.cancel(stage.key);
      else this.updateStage(stage);
    }
  }

  cancel(key: string) {
    const stage = this.stages.get(key);
    if (!stage) return;
    this.stages.delete(key);
    this.group.remove(stage.frame);
    if (stage.full) {
      if (stage.disposeFull) {
        stage.full.removeFromParent();
        if (stage.target.category === 'building' && stage.kind === 'storage') disposeStorageVisual(stage.full);
        else disposeVisual(stage.full);
      } else stage.full.visible = true;
    }
  }

  clear() {
    for (const key of [...this.stages.keys()]) this.cancel(key);
  }

  hiddenPieceIds() {
    return new Set([...this.stages.values()].filter(stage => stage.direction === 'build'
      && stage.target.category === 'piece' && constructionPhase(stage.direction, stage.elapsed) === 'frame')
      .map(stage => (stage.target as { category: 'piece'; id: string }).id));
  }

  roadHidden(id: string) {
    const stage = this.stages.get(`road:${id}`);
    return Boolean(stage && stage.direction === 'build' && constructionPhase(stage.direction, stage.elapsed) === 'frame');
  }

  hiddenRoadIds() {
    return new Set([...this.stages.values()].filter(stage => stage.direction === 'build'
      && stage.target.category === 'road' && constructionPhase(stage.direction, stage.elapsed) === 'frame')
      .map(stage => (stage.target as { category: 'road'; id: string }).id));
  }

  buildFrames() {
    return [...this.stages.values()].filter(stage => stage.direction === 'build'
      && constructionPhase(stage.direction, stage.elapsed) === 'frame')
      .map(stage => ({ frame: stage.frame, target: stage.target }));
  }

  removalVisuals() {
    return [...this.stages.values()].filter(stage => stage.direction === 'remove')
      .flatMap(stage => [stage.frame, ...(stage.full ? [stage.full] : [])].filter(object => object.visible));
  }

  snapshot() {
    return [...this.stages.values()].map(stage => ({
      key: stage.key, kind: stage.kind, direction: stage.direction,
      phase: constructionPhase(stage.direction, stage.elapsed), elapsed: stage.elapsed,
    }));
  }
}
