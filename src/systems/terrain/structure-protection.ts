import type { Position } from '../../gameplay';
import { planetCoordinates } from '../../planet';

export function terrainVertexKey(x: number, z: number) {
  const point = planetCoordinates(x, z);
  return `${Math.round(point.x)},${Math.round(point.z)}`;
}

export function terrainTouchesStructures(changed: ReadonlySet<string>, structures: readonly Position[]) {
  return structures.some(piece => {
    const x = Math.floor(piece.x), z = Math.floor(piece.z);
    return [[x, z], [x + 1, z], [x, z + 1], [x + 1, z + 1]]
      .some(([vx, vz]) => changed.has(terrainVertexKey(vx, vz)));
  });
}

export function terrainBrushTouchesStructures(point: Position, radius: number, structures: readonly Position[]) {
  if (!structures.length) return false;
  const changed = new Set<string>();
  const range = Math.max(1, Math.ceil(radius));
  const x = Math.floor(point.x), z = Math.floor(point.z);
  for (let dz = -range; dz <= range; dz++) {
    for (let dx = -range; dx <= range; dx++) {
      if (Math.hypot(dx, dz) <= radius) changed.add(terrainVertexKey(x + dx, z + dz));
    }
  }
  return terrainTouchesStructures(changed, structures);
}
