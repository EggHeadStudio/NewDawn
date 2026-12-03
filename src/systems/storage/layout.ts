/** Existing 1.75 m placement radius is unchanged. The shed has an open doorway. */
export const STORAGE_LAYOUT = {
  halfWidth: 1.2, halfDepth: 1.05, wallThickness: 0.12,
  wallHeight: 2.35, doorHalfWidth: 0.68, doorHeight: 2.12,
  roofHalfWidth: 1.3, roofHalfDepth: 1.15, roofThickness: 0.16,
} as const;

export interface StorageSolid {
  name: string;
  role: 'wall' | 'header' | 'shelf' | 'roof';
  x: number; y: number; z: number;
  width: number; height: number; depth: number;
}

const l = STORAGE_LAYOUT;
const jambWidth = l.halfWidth - l.doorHalfWidth;
/** One source of truth for visible surfaces, body collision and picking rays. */
export const STORAGE_SOLIDS: readonly StorageSolid[] = [
  { name: 'back', role: 'wall', x: 0, y: l.wallHeight / 2, z: -l.halfDepth,
    width: 2 * l.halfWidth, height: l.wallHeight, depth: l.wallThickness },
  ...[-1, 1].map(side => ({
    name: side < 0 ? 'left' : 'right', role: 'wall' as const, x: side * (l.halfWidth - l.wallThickness / 2),
    y: l.wallHeight / 2, z: 0, width: l.wallThickness, height: l.wallHeight, depth: 2 * l.halfDepth,
  })),
  ...[-1, 1].map(side => ({
    name: side < 0 ? 'door-left' : 'door-right', role: 'wall' as const,
    x: side * (l.doorHalfWidth + jambWidth / 2), y: l.doorHeight / 2, z: l.halfDepth,
    width: jambWidth, height: l.doorHeight, depth: l.wallThickness,
  })),
  { name: 'door-header', role: 'header', x: 0, y: (l.doorHeight + l.wallHeight) / 2, z: l.halfDepth,
    width: 2 * l.halfWidth, height: l.wallHeight - l.doorHeight, depth: l.wallThickness },
  { name: 'roof', role: 'roof', x: 0, y: l.wallHeight + l.roofThickness / 2, z: 0,
    width: 2 * l.roofHalfWidth, height: l.roofThickness, depth: 2 * l.roofHalfDepth },
  ...[-1, 1].map(side => ({
    name: side < 0 ? 'shelf-left' : 'shelf-right', role: 'shelf' as const,
    x: side * 0.92, y: 0.975, z: -0.05, width: 0.36, height: 1.85, depth: 1.7,
  })),
];

/** Rays use the actual shelf boards/posts, not their body-sized envelope. */
export const STORAGE_RENDER_SOLIDS: readonly StorageSolid[] = STORAGE_SOLIDS.flatMap(solid =>
  solid.role !== 'shelf' ? [solid] : [
    ...[0.12, 0.67, 1.22, 1.82].map(y => ({
      ...solid, name: `${solid.name}-${y}`, y, height: 0.08,
    })),
    ...[-0.86, 0.76].map(z => ({
      ...solid, name: `${solid.name}-post-${z}`, z, width: 0.08, depth: 0.08,
    })),
  ]);

export function storageStockSlot(slot: number) {
  const side = slot < 9 ? -1 : 1;
  const index = slot % 9;
  return { x: side * 0.92, y: 0.34 + index % 3 * 0.55, z: -0.65 + Math.floor(index / 3) * 0.65 };
}
