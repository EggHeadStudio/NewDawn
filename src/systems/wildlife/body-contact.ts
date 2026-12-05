import { Vector3 } from 'three';
import { doorOpenLeaf, DOOR_HALF_WIDTH, edgeHeight, FLOOR_HEIGHT, gateOpenLeaf, isBeam, isDoor,
  isEdgePiece, isFloorPiece, isGate, isLadder, isPost, type StructuralPiece } from '../../construction';
import { buildingBlocks, type SolidBuilding } from '../../physics';
import type { BodyContact } from './body-ragdoll';

type Box = { min: Vector3; max: Vector3 };
export type BodyCollider = { x: number; y: number; z: number; radius: number; height: number };
/** Snapshot only the local static obstacles; no planet-wide scan per joint/iteration.
 * Uses the existing projected structural frame, with sphere-sized vertical extents
 * (the ordinary actor collision helper assumes a 1.45 m tall body).
 */
export function bodyWorldContact(origin: Vector3, structures: readonly StructuralPiece[], buildings: readonly SolidBuilding[],
  heightAt: (x: number, z: number) => number, siteClear: (x: number, y: number, z: number, radius: number) => boolean,
  actors: readonly BodyCollider[] = []): BodyContact {
  const boxes: Box[] = [];
  const roofs: StructuralPiece[] = [];
  const nearbyBuildings = buildings.filter(b => Math.hypot(b.x - origin.x, b.z - origin.z) < 16 + (b.radius ?? 3));
  const storages = nearbyBuildings.filter(b => b.kind === 'storage' && b.radius === undefined);
  const nearbyActors = actors.filter(a => Math.hypot(a.x - origin.x, a.z - origin.z) < 16);
  function box(x: number, y: number, z: number, hx: number, height: number, hz: number) {
    boxes.push({ min: new Vector3(x - hx - origin.x, y - origin.y, z - hz - origin.z),
      max: new Vector3(x + hx - origin.x, y + height - origin.y, z + hz - origin.z) });
  }
  // Finite conservative proxies; do not reuse the generic actor helper's
  // infinitely tall footprint for a body falling from above a building.
  const buildingBounds: Record<string, [number, number, number]> = {
    shelter: [1.8, 3, 1.8], lamp: [0.24, 2.69, 0.24], generator: [0.9, 1.2, 0.75],
    smelter: [1.05, 2.38, 1.05], battery: [0.525, 1.24, 0.4], cable: [0.4, 1.03, 0.4],
    turbine: [0.22, 4.1, 0.45], torchpost: [0.19, 1.78, 0.19], campfire: [0.65, 0.35, 0.65],
  };
  for (const building of nearbyBuildings) {
    if (storages.includes(building)) continue;
    const [hx, height, hz] = buildingBounds[building.kind] ?? [building.radius ?? 1.35, 3, building.radius ?? 1.35];
    box(building.x, building.y, building.z, hx, height, hz);
  }
  for (const original of structures) {
    if (Math.hypot(original.x - origin.x, original.z - origin.z) > 16) continue;
    const p = original.open && isGate(original.kind) ? gateOpenLeaf(original)
      : original.open && isDoor(original.kind) ? doorOpenLeaf(original) : original;
    const alongX = p.rotation % 2 === 0;
    if (p.kind === 'roof') {
      if (p.roofShape || p.roofCover) roofs.push(p);
      else box(p.x, p.y + FLOOR_HEIGHT - 0.08, p.z, 0.98, 0.16, 0.98);
    } else if (p.kind === 'stairs') {
      for (let i = 0; i < 8; i++) {
        const along = -0.875 + i * 0.25, height = (i + 1) * FLOOR_HEIGHT / 8;
        const sign = p.rotation < 2 ? 1 : -1;
        box(p.x + (alongX ? 0 : along * sign), p.y, p.z + (alongX ? along * sign : 0),
          alongX ? 0.9 : 0.125, height, alongX ? 0.125 : 0.9);
      }
    } else if (isFloorPiece(p.kind)) {
      if (p.kind === 'hatch' && p.open) box(p.x, p.y, p.z - 0.98, 0.98, 1.96, 0.09);
      else box(p.x, p.y, p.z, 0.98, 0.18, 0.98);
    } else if (isPost(p.kind) || isBeam(p.kind)) {
      const post = isPost(p.kind);
      box(p.x, p.y + (post ? 0 : FLOOR_HEIGHT - 0.24), p.z,
        post || !alongX ? 0.12 : 1, post ? FLOOR_HEIGHT : 0.24, post || alongX ? 0.12 : 1);
    } else if (isEdgePiece(p.kind) && !isLadder(p.kind)) {
      const half = isDoor(p.kind) ? DOOR_HALF_WIDTH : 1;
      const thickness = isDoor(p.kind) ? 0.065 : p.kind === 'stoneWall' ? 0.1 : 0.08;
      if (p.kind === 'doorframe') {
        for (const side of [-1, 1]) box(p.x + (alongX ? side * 0.88 : 0), p.y,
          p.z + (alongX ? 0 : side * 0.88), alongX ? 0.12 : 0.1, edgeHeight(p.kind), alongX ? 0.1 : 0.12);
        box(p.x, p.y + 2.06, p.z, alongX ? 0.8 : 0.1, 0.24, alongX ? 0.1 : 0.8);
      } else box(p.x, p.y, p.z, alongX ? half : thickness, edgeHeight(p.kind), alongX ? thickness : half);
    }
  }
  const min = new Vector3(), max = new Vector3(), change = new Vector3(), normal = new Vector3();
  function inside(p: Vector3) { return p.x > min.x && p.x < max.x && p.y > min.y && p.y < max.y && p.z > min.z && p.z < max.z; }
  function hitBox(from: Vector3, to: Vector3, bounds: Box, radius: number) {
    min.copy(bounds.min).addScalar(-radius); max.copy(bounds.max).addScalar(radius);
    // Expanded-box sweep, including substep motion and constraint corrections.
    change.subVectors(to, from);
    let enter = 0, exit = 1, normalAxis: 'x' | 'y' | 'z' = 'x', normal = 0;
    for (const axis of ['x', 'y', 'z'] as const) {
      if (Math.abs(change[axis]) < 1e-10) { if (from[axis] <= min[axis] || from[axis] >= max[axis]) return; }
      else {
        const a = (min[axis] - from[axis]) / change[axis], b = (max[axis] - from[axis]) / change[axis];
        const near = Math.min(a, b);
        if (near >= enter) { enter = near; normalAxis = axis; normal = change[axis] > 0 ? -1 : 1; }
        exit = Math.min(exit, Math.max(a, b));
        if (enter > exit) return;
      }
    }
    if (!inside(from) && enter >= 0 && enter <= 1 && normal) {
      // Stop only normal motion. Truncating the whole sweep also truncates
      // gravity/tangential travel, gluing a constrained torso to a vertical wall.
      to[normalAxis] = (normal < 0 ? min[normalAxis] : max[normalAxis]) + normal * 1e-5;
    } else if (inside(to)) {
      let depth = Infinity, chosen: 'x' | 'y' | 'z' = 'y', edge = 0;
      for (const axis of ['x', 'y', 'z'] as const) for (const bound of [min[axis], max[axis]]) {
        const d = Math.abs(to[axis] - bound);
        if (d < depth) { depth = d; chosen = axis; edge = bound; }
      }
      to[chosen] = edge;
    }
  }
  function resolveStatic(from: Vector3, to: Vector3, radius: number) {
    for (const bounds of boxes) hitBox(from, to, bounds, radius);
    for (const roof of roofs) {
      const x = origin.x + to.x - roof.x, z = origin.z + to.z - roof.z;
      if (Math.abs(x) > 1 + radius || Math.abs(z) > 1 + radius) continue;
      const { axis, heights } = roof.roofShape ?? { axis: 0, heights: [0, 0, 0] };
      const cross = axis === 0 ? x : z, index = cross < 0 ? 0 : 1;
      const slope = heights[index + 1] - heights[index];
      const height = heights[index] + slope * (cross - (index - 1));
      const base = roof.y + FLOOR_HEIGHT + height + (roof.roofCover === 'clay' ? 0.05 : 0) - origin.y;
      normal.set(axis === 0 ? -slope : 0, 1, axis === 1 ? -slope : 0).normalize();
      const distance = (to.y - base) * normal.y;
      const previous = distance + change.subVectors(from, to).dot(normal);
      const thickness = 0.12 * normal.y;
      if (previous >= -thickness / 2 && distance < radius) to.addScaledVector(normal, radius - distance);
      else if (previous < -thickness / 2 && distance > -thickness - radius) to.addScaledVector(normal, -thickness - radius - distance);
    }
  }
  return (from, to, radius) => {
    const desiredY = to.y;
    let ground = heightAt(origin.x + to.x, origin.z + to.z);
    if (!Number.isFinite(ground)) { to.copy(from); return; }
    to.y = Math.max(to.y, ground + radius - origin.y);
    resolveStatic(from, to, radius);
    // A horizontal obstacle need not arrest falling when the old column is clear.
    if (!siteClear(origin.x + to.x, origin.y + to.y, origin.z + to.z, radius)) {
      ground = heightAt(origin.x + from.x, origin.z + from.z);
      if (!Number.isFinite(ground)) { to.copy(from); return; }
      to.set(from.x, Math.max(desiredY, ground + radius - origin.y), from.z);
      resolveStatic(from, to, radius);
      if (!siteClear(origin.x + to.x, origin.y + to.y, origin.z + to.z, radius)) to.copy(from);
    }
    if (storages.some(b => buildingBlocks(b, origin.x + to.x, origin.z + to.z, radius,
      origin.y + to.y - radius, radius * 2))) {
      to.x = from.x; to.z = from.z;
      // Vertical building sweeps fail closed too (not a ghost fall through a roof).
      if (storages.some(b => buildingBlocks(b, origin.x + to.x, origin.z + to.z, radius,
        origin.y + to.y - radius, radius * 2))) to.y = from.y;
    }
    // Kinematic living capsules transfer contact to the corpse, never its loot.
    let displaced = false;
    for (const actor of nearbyActors) {
      const x = actor.x - origin.x, z = actor.z - origin.z;
      const y = Math.max(actor.y + actor.radius - origin.y,
        Math.min(actor.y + actor.height - actor.radius - origin.y, to.y));
      change.set(to.x - x, to.y - y, to.z - z);
      const length = change.length(), separation = radius + actor.radius;
      if (length < separation) {
        displaced = true;
        if (length < 1e-8) change.set(1, 0, 0); else change.multiplyScalar(1 / length);
        to.set(x, y, z).addScaledVector(change, separation);
      }
    }
    // A capsule at floor height can push a sphere diagonally DOWN. World
    // constraints must win that last projection, including elevated floors and
    // pitched roofs; clamping against bare terrain alone lets the skin tunnel.
    if (displaced) resolveStatic(from, to, radius);
    to.y = Math.max(to.y, ground + radius - origin.y);
  };
}
