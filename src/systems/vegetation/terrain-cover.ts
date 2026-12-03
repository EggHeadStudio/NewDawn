import { planetCoordinates } from '../../planet';

export function editedTerrainAt(x: number, z: number, changedVertex: (x: number, z: number) => boolean) {
  const x0 = Math.floor(x), z0 = Math.floor(z);
  const dx = x - x0, dz = z - z0;
  const reflected = planetCoordinates(x0, z0 + 0.5).reflected;
  if (reflected) {
    return dx <= dz
      ? (1 - dz > 1e-8 && changedVertex(x0, z0))
        || (dz - dx > 1e-8 && changedVertex(x0, z0 + 1))
        || (dx > 1e-8 && changedVertex(x0 + 1, z0 + 1))
      : (1 - dx > 1e-8 && changedVertex(x0, z0))
        || (dx - dz > 1e-8 && changedVertex(x0 + 1, z0))
        || (dz > 1e-8 && changedVertex(x0 + 1, z0 + 1));
  }
  return dx + dz <= 1
    ? (1 - dx - dz > 1e-8 && changedVertex(x0, z0))
      || (dx > 1e-8 && changedVertex(x0 + 1, z0))
      || (dz > 1e-8 && changedVertex(x0, z0 + 1))
    : (dx + dz - 1 > 1e-8 && changedVertex(x0 + 1, z0 + 1))
      || (1 - dx > 1e-8 && changedVertex(x0, z0 + 1))
      || (1 - dz > 1e-8 && changedVertex(x0 + 1, z0));
}
