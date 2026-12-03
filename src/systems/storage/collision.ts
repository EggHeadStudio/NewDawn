import { nearestPlanetPosition } from '../../planet';
import { STORAGE_RENDER_SOLIDS, STORAGE_SOLIDS } from './layout';

export interface StoragePose { x: number; z: number; y: number; rotation?: number }

/** Match THREE's Y rotation in the active projected building frame. */
export function storageWorldPoint(pose: StoragePose, x: number, z: number) {
  const angle = pose.rotation ?? 0, c = Math.cos(angle), s = Math.sin(angle);
  return { x: pose.x + x * c + z * s, z: pose.z - x * s + z * c };
}

export function storageLocalPoint(pose: StoragePose, x: number, z: number) {
  const center = nearestPlanetPosition(pose.x, pose.z, x, z);
  const dx = x - center.x, dz = z - center.z;
  const angle = pose.rotation ?? 0, c = Math.cos(angle), s = Math.sin(angle);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

export function storageBodyBlocks(pose: StoragePose, x: number, z: number, radius: number, y = pose.y, height = 1.65) {
  const point = storageLocalPoint(pose, x, z);
  return STORAGE_SOLIDS.some(solid => {
    if (y + height <= pose.y + solid.y - solid.height / 2 || y >= pose.y + solid.y + solid.height / 2) return false;
    const dx = Math.max(0, Math.abs(point.x - solid.x) - solid.width / 2);
    const dz = Math.max(0, Math.abs(point.z - solid.z) - solid.depth / 2);
    return dx * dx + dz * dz <= radius * radius;
  });
}

function boxHit(from: number[], to: number[], min: number[], max: number[]) {
  let start = 0, end = 1;
  for (let axis = 0; axis < 3; axis++) {
    const delta = to[axis] - from[axis];
    if (Math.abs(delta) < 1e-10) {
      if (from[axis] < min[axis] || from[axis] > max[axis]) return false;
    } else {
      const a = (min[axis] - from[axis]) / delta, b = (max[axis] - from[axis]) / delta;
      start = Math.max(start, Math.min(a, b));
      end = Math.min(end, Math.max(a, b));
      if (start > end) return false;
    }
  }
  return true;
}

export function storageRayBlocked(pose: StoragePose, from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) {
  const a = storageLocalPoint(pose, from.x, from.z), b = storageLocalPoint(pose, to.x, to.z);
  return STORAGE_RENDER_SOLIDS.some(solid => boxHit(
    [a.x, from.y - pose.y, a.z], [b.x, to.y - pose.y, b.z],
    [solid.x - solid.width / 2, solid.y - solid.height / 2, solid.z - solid.depth / 2],
    [solid.x + solid.width / 2, solid.y + solid.height / 2, solid.z + solid.depth / 2],
  ));
}

export function storageCeiling(pose: StoragePose, x: number, z: number, fromY: number, toY: number, height = 1.65) {
  if (toY <= fromY) return;
  const point = storageLocalPoint(pose, x, z);
  let ceiling: number | undefined;
  for (const solid of STORAGE_RENDER_SOLIDS) {
    const bottom = pose.y + solid.y - solid.height / 2;
    if (fromY + height > bottom + 1e-6 || toY + height < bottom) continue;
    const dx = Math.max(0, Math.abs(point.x - solid.x) - solid.width / 2);
    const dz = Math.max(0, Math.abs(point.z - solid.z) - solid.depth / 2);
    if (dx * dx + dz * dz > 0.3 ** 2) continue;
    ceiling = Math.min(ceiling ?? Infinity, bottom - height);
  }
  return ceiling;
}

/** Bare ground inside; the actual roof top is a landing surface when approached from above. */
export function storageSurface(pose: StoragePose, x: number, z: number, fromY: number, ground: number) {
  const point = storageLocalPoint(pose, x, z);
  const roof = STORAGE_SOLIDS.find(solid => solid.role === 'roof')!;
  const top = pose.y + roof.y + roof.height / 2;
  return fromY >= top - 0.05 && Math.abs(point.x - roof.x) <= roof.width / 2
    && Math.abs(point.z - roof.z) <= roof.depth / 2 ? Math.max(top, ground) : ground;
}
