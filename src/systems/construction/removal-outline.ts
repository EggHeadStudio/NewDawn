import * as THREE from 'three';
import { edgeHeight, FLOOR_HEIGHT, isFloorPiece, type StructuralPiece } from '../../construction';
import { buildingRadius, type BuildingKind } from '../../gameplay';
import type { RoadSegment } from '../../roads';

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
    const roofHeight = piece.roofShape ? Math.max(...piece.roofShape.heights) : 0;
    const horizontal = isFloorPiece(piece.kind) || piece.kind === 'roof';
    const width = piece.kind === 'door' ? 1.55 : piece.kind === 'window' ? 1.35 : 2.02;
    const height = isFloorPiece(piece.kind) ? 0.23 : piece.kind === 'roof' ? 0.22 + roofHeight
      : piece.kind === 'stairs' ? FLOOR_HEIGHT : piece.kind === 'window' ? 1.12 : edgeHeight(piece.kind) + 0.05;
    const centerY = isFloorPiece(piece.kind) ? piece.y + 0.1 : piece.kind === 'roof' ? piece.y + FLOOR_HEIGHT + roofHeight / 2
      : piece.kind === 'window' ? piece.y + 1.43 : piece.y + height / 2;
    removalOutline.position.set(piece.x, centerY, piece.z);
    removalOutline.rotation.y = piece.rotation * Math.PI / 2;
    removalOutline.scale.set(width, height, horizontal || piece.kind === 'stairs' ? 2.02 : 0.26);
    if (piece.kind === 'door' && piece.open) {
      const offset = new THREE.Vector3(-0.725, 0, -0.725).applyAxisAngle(new THREE.Vector3(0, 1, 0), removalOutline.rotation.y);
      removalOutline.position.add(offset);
      removalOutline.rotation.y += Math.PI / 2;
    }
  }
  removalOutline.visible = true;
}
