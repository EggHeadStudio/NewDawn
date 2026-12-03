import { isGate, type StructuralPiece } from '../../construction';
import { planetPositionToGeographic } from '../../planet';

type Cell = { x: number; z: number };
const MAX_CELLS = 64;

export function enclosureCell(point: Cell): Cell {
  return { x: Math.round(point.x / 2) * 2, z: Math.round(point.z / 2) * 2 };
}

export function cellKey(cell: Cell) { return `${cell.x},${cell.z}`; }

export function livestockEnclosure(
  position: Cell, pieces: readonly StructuralPiece[], heightAt: (x: number, z: number) => number,
  hidden: ReadonlySet<string>,
): Cell[] | null {
  if (!Number.isFinite(position.x) || !Number.isFinite(position.z)) return null;
  const geographic = planetPositionToGeographic(position.x, position.z);
  // The construction grid is projected; do not infer a physical enclosure at the poles or map seam.
  if (Math.abs(geographic.latitude) > 45 || Math.abs(geographic.longitude) > 179.99) return null;
  const edges = new Set<string>();
  for (const piece of pieces) {
    if (Math.abs(piece.x - position.x) > MAX_CELLS * 2 + 2
      || Math.abs(piece.z - position.z) > MAX_CELLS * 2 + 2) continue;
    if (hidden.has(piece.id) || isGate(piece.kind) && piece.open) continue;
    if (!['woodFence', 'woodFenceLow', 'metalFence', 'metalFenceLow', 'woodGate', 'metalGate'].includes(piece.kind)) continue;
    const horizontal = piece.rotation % 2 === 0;
    const grounded = [-0.95, 0, 0.95].every(offset => {
      const height = heightAt(piece.x + (horizontal ? offset : 0), piece.z + (horizontal ? 0 : offset));
      return Number.isFinite(height) && height > 0.6 && Math.abs(height - piece.y) <= 0.25;
    });
    if (grounded) edges.add(`${piece.x},${piece.z},${piece.rotation % 2}`);
  }
  const first = enclosureCell(position);
  const cells = [first];
  const seen = new Set([cellKey(first)]);
  for (let i = 0; i < cells.length; i++) {
    const { x, z } = cells[i];
    const ground = heightAt(x, z);
    if (!Number.isFinite(ground) || ground <= 0.6) return null;
    for (const next of [
      { x: x + 2, z, edge: `${x + 1},${z},1` },
      { x: x - 2, z, edge: `${x - 1},${z},1` },
      { x, z: z + 2, edge: `${x},${z + 1},0` },
      { x, z: z - 2, edge: `${x},${z - 1},0` },
    ]) {
      const key = cellKey(next);
      if (edges.has(next.edge) || seen.has(key)) continue;
      if (cells.length >= MAX_CELLS) return null;
      seen.add(key);
      cells.push({ x: next.x, z: next.z });
    }
  }
  return cells;
}
