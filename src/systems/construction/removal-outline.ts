import * as THREE from 'three';
import { edgeHeight, FLOOR_HEIGHT, isBeam, isDoor, isFloorPiece, isGate, isPost, isSwingingEdge, isWindow, pieceOffset, type StructuralPiece } from '../../construction';
import { buildingRadius, type BuildingKind } from '../../gameplay';
import type { RoadSegment } from '../../roads';
import { isFurniture } from './furniture';

type OutlineTarget =
  | { category: 'piece'; piece: StructuralPiece }
  | { category: 'building'; model: THREE.Group; record: { kind: BuildingKind; x: number; y: number; z: number } }
  | { category: 'road'; road: RoadSegment };

export function positionRemovalOutline(removalOutline: THREE.Group, target: OutlineTarget, renderOrigin: THREE.Vector3) {
  removalOutline.rotation.set(0, 0, 0);
  if (target.category === 'building') {
    const box = new THREE.Box3().setFromObject(target.model);
    if (box.isEmpty()) {
      const radius = buildingRadius(target.record.kind);
      removalOutline.position.set(target.record.x, target.record.y + 1, target.record.z);
      removalOutline.scale.set(radius * 2, 2, radius * 2);
    } else {
      box.getCenter(removalOutline.position).add(renderOrigin);
      box.getSize(removalOutline.scale).addScalar(0.08);
    }
  } else if (target.category === 'road') {
    removalOutline.position.set(target.road.x, target.road.height + 0.07, target.road.z);
    removalOutline.rotation.y = target.road.rotation;
    removalOutline.scale.set(2.05, 0.12, 2.05);
  } else {
    const piece = target.piece;
    if (piece.kind === 'wallLight' || piece.kind === 'ceilingLight') {
      const wall = piece.kind === 'wallLight';
      const offset = pieceOffset(piece.rotation, 0, wall ? 0.18 : 0);
      removalOutline.position.set(piece.x + offset.x, piece.y + (wall ? 1.83 : FLOOR_HEIGHT - 0.15), piece.z + offset.z);
      removalOutline.rotation.y = piece.rotation * Math.PI / 2;
      removalOutline.scale.set(wall ? 0.3 : 0.36, wall ? 0.36 : 0.22, wall ? 0.26 : 0.36);
      removalOutline.visible = true;
      return;
    }
    if (isFurniture(piece.kind)) {
      const table = piece.kind === 'woodTable';
      removalOutline.position.set(piece.x, piece.y + (table ? 0.58 : 0.45), piece.z);
      removalOutline.rotation.y = piece.rotation * Math.PI / 2;
      removalOutline.scale.set(table ? 1.58 : 1.48, table ? 0.84 : 0.58, table ? 0.98 : 0.53);
      removalOutline.visible = true;
      return;
    }
    const roofHeight = piece.roofShape ? Math.max(...piece.roofShape.heights) : 0;
    const horizontal = isFloorPiece(piece.kind) || piece.kind === 'roof';
    const width = isPost(piece.kind) ? 0.32 : isDoor(piece.kind) ? 1.55 : isWindow(piece.kind) ? 1.35 : 2.02;
    const height = isFloorPiece(piece.kind) ? 0.23 : piece.kind === 'roof' ? 0.22 + roofHeight
      : isBeam(piece.kind) ? 0.32 : isPost(piece.kind) ? FLOOR_HEIGHT + 0.08
        : piece.kind === 'stairs' ? FLOOR_HEIGHT : isWindow(piece.kind) ? 1.12 : edgeHeight(piece.kind) + 0.05;
    const centerY = isFloorPiece(piece.kind) ? piece.y + 0.1 : piece.kind === 'roof' ? piece.y + FLOOR_HEIGHT + roofHeight / 2
      : isBeam(piece.kind) ? piece.y + FLOOR_HEIGHT - 0.12
        : isPost(piece.kind) ? piece.y + FLOOR_HEIGHT / 2
          : isWindow(piece.kind) ? piece.y + 1.43 : piece.y + height / 2;
    removalOutline.position.set(piece.x, centerY, piece.z);
    removalOutline.rotation.y = piece.rotation * Math.PI / 2;
    removalOutline.scale.set(width, height, horizontal || piece.kind === 'stairs' ? 2.02
      : isPost(piece.kind) || isBeam(piece.kind) ? 0.32 : 0.26);
    if (isSwingingEdge(piece.kind) && piece.open) {
      const hinge = isGate(piece.kind) ? 0.98 : 0.725;
      const offset = new THREE.Vector3(-hinge, 0, -hinge).applyAxisAngle(new THREE.Vector3(0, 1, 0), removalOutline.rotation.y);
      removalOutline.position.add(offset);
      removalOutline.rotation.y += Math.PI / 2;
    }
  }
  removalOutline.visible = true;
}
