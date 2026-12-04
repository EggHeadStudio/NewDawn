import { Vector3 } from 'three';

// Projected, model-parent coordinates, matching the ACTIVE terrain/structure frame.
// No planetary tangent-render switch is made by this local solver.
export const RAGDOLL_POINTS = 16;
export const MAX_ACTIVE_RAGDOLLS = 4;
export const MAX_VISIBLE_BODIES = 12;
export type RagdollSave = { points: number[]; lengths: number[]; sleeping: boolean };
export type BodyContact = (from: Vector3, to: Vector3, radius: number) => void;
export interface RagdollSpec {
  count: number;
  links: readonly (readonly [number, number])[];
  bends: readonly (readonly [number, number, number, number?])[];
  segments: readonly (readonly [number, number])[];
  radii: readonly number[];
  weights: readonly number[];
}
// pelvis, chest, neck, head, shoulder/elbow/wrist L/R, hip/knee/ankle L/R
const torso = [0, 1, 2, 4, 7, 10, 13];
export const ragdollLinks: readonly (readonly [number, number])[] = [
  ...torso.flatMap((a, i) => torso.slice(i + 1).map(b => [a, b] as const)),
  [2, 3], [4, 5], [5, 6], [7, 8], [8, 9], [10, 11], [11, 12], [13, 14], [14, 15],
];
const bends = [[4, 5, 6], [7, 8, 9], [10, 11, 12], [13, 14, 15]] as const;
const segments = [[0, 1], [2, 3], [4, 5], [5, 6], [7, 8], [8, 9],
  [10, 11], [11, 12], [13, 14], [14, 15]] as const;
const weights = [0.2, 0.15, 0.4, 0.5, 0.6, 1, 1.5, 0.6, 1, 1.5, 0.4, 0.7, 1, 0.4, 0.7, 1];

export function isRagdollSave(value: unknown): value is RagdollSave {
  return isConfiguredRagdollSave(value, RAGDOLL_POINTS, ragdollLinks.length);
}
export function isConfiguredRagdollSave(value: unknown, count: number, links: number): value is RagdollSave {
  const v = value as RagdollSave | null;
  return !!v && typeof v === 'object' && typeof v.sleeping === 'boolean'
    && count >= 4 && count <= 32 && links >= count - 1 && links <= 128
    && Array.isArray(v.points) && v.points.length === count * 3
    && v.points.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 64)
    && Array.isArray(v.lengths) && v.lengths.length === links
    && v.lengths.every(n => typeof n === 'number' && Number.isFinite(n) && n > 0.001 && n < 12);
}

/** Articulated position-based dynamics: mass-weighted rigid torso distances,
 * independent limb links and limited ball/socket bends, not a root-body fall.
 * The default human rig has terminal hands/feet; configured quadrupeds retain
 * their extra cannon/pastern joints. No finger or axial twist solver.
 */
export function createRagdoll(seed: readonly Vector3[], saved?: RagdollSave, specification?: RagdollSpec) {
  const points = seed.map((p, i) => saved ? new Vector3().fromArray(saved.points, i * 3) : p.clone());
  if (points.length !== (specification?.count ?? RAGDOLL_POINTS) || points.length > 32) throw new Error('Incomplete corpse rig');
  const links = specification?.links ?? ragdollLinks;
  const angular = specification?.bends ?? bends;
  const capsules = specification?.segments ?? segments;
  const mass = specification?.weights ?? weights;
  const previous = points.map(p => p.clone());
  const lengths = saved?.lengths.slice() ?? links.map(([a, b]) => points[a].distanceTo(points[b]));
  if (saved && !isConfiguredRagdollSave(saved, points.length, links.length)) throw new Error('Invalid corpse constraints');
  const delta = new Vector3(), mid = new Vector3(), before = new Vector3(), correction = new Vector3();
  const scale = Math.max(0.35, Math.min(3, points[0].distanceTo(points[2]) / 0.65));
  const radii = specification ? [...specification.radii] : [0.17, 0.2, 0.09, 0.16, 0.1, 0.075, 0.09, 0.1, 0.075, 0.09, 0.12, 0.1, 0.13, 0.12, 0.1, 0.13].map(r => r * scale);
  if (links.length > 128 || mass.length !== points.length || radii.length !== points.length
    || radii.some(r => !Number.isFinite(r) || r <= 0 || r > 2)
    || mass.some(w => !Number.isFinite(w) || w <= 0)) throw new Error('Invalid corpse specification');
  const selfContacts = points.flatMap((p, a) => points.slice(a + 1).flatMap((q, offset) => {
    const b = a + offset + 1;
    if (links.some(([i, j]) => i === a && j === b || i === b && j === a)) return [];
    // Adjacent landmarks may overlap in the authored anatomy. Do not inflate
    // an alien's narrow neck or a character's shoulder on physics handover.
    return [{ a, b, min: Math.min(radii[a] + radii[b], seed[a].distanceTo(seed[b]) * 0.85) }];
  }));
  let sleeping = saved?.sleeping ?? false, quiet = 0, elapsed = 0, accumulator = 0;
  const h = 1 / 120;
  const restLength = (a: number, b: number) => lengths[links.findIndex(([i, j]) => i === a && j === b || i === b && j === a)];
  const bendLimits = angular.map(([a, b, c, flex = 150]) => {
    const x = restLength(a, b), y = restLength(b, c);
    // Bounded flexion; extension stops at straight (180 degrees).
    return { a, c, min: Math.sqrt(x * x + y * y - 2 * x * y * Math.cos(Math.PI - flex * Math.PI / 180)), max: x + y };
  });
  function distance(a: number, b: number, min: number, max = min) {
    delta.subVectors(points[b], points[a]);
    const length = delta.length();
    if (length < 1e-8) return;
    const error = length - Math.max(min, Math.min(max, length));
    delta.multiplyScalar(error / length / (mass[a] + mass[b]));
    points[a].addScaledVector(delta, mass[a]);
    points[b].addScaledVector(delta, -mass[b]);
  }
  function wake() {
    sleeping = false; quiet = 0; elapsed = 0;
    previous.forEach((p, i) => p.copy(points[i]));
  }
  function hasSupport(contact: BodyContact) {
    const supportedAt = (p: Vector3, radius: number) => {
      before.copy(p); before.y -= 0.004;
      const requestedY = before.y;
      contact(p, before, radius);
      return before.y > requestedY + 0.001;
    };
    if (points.some((p, i) => supportedAt(p, radii[i]))) return true;
    // A limb can rest across a narrow beam without either endpoint touching it.
    for (const [a, b] of capsules) {
      const radius = Math.min(radii[a], radii[b]);
      const samples = Math.max(2, Math.min(8, Math.ceil(points[a].distanceTo(points[b]) / radius)));
      for (let sample = 1; sample < samples; sample++) {
        mid.lerpVectors(points[a], points[b], sample / samples);
        if (supportedAt(mid, radius)) return true;
      }
    }
    return false;
  }
  function step(dt: number, contact: BodyContact) {
    if (sleeping) return false;
    accumulator = Math.min(1 / 30, accumulator + Math.max(0, dt));
    let stepped = false;
    while (accumulator + 1e-9 >= h) {
      stepped = true; accumulator -= h; elapsed += h;
      let speed = 0;
      for (let i = 0; i < points.length; i++) {
        delta.subVectors(points[i], previous[i]).multiplyScalar(0.985).clampLength(0, 8 * h);
        previous[i].copy(points[i]);
        points[i].add(delta); points[i].y -= 9.81 * h * h;
      }
      for (let iteration = 0; iteration < 6; iteration++) {
        links.forEach(([a, b], i) => distance(a, b, lengths[i]));
        bendLimits.forEach(({ a, c, min, max }) => distance(a, c, min, max));
        selfContacts.forEach(({ a, b, min }) => distance(a, b, min, Infinity));
        for (let i = 0; i < points.length; i++) {
          before.copy(points[i]);
          contact(previous[i], points[i], radii[i]);
          correction.subVectors(points[i], before);
          const correctionLength = correction.length();
          if (correctionLength > 1e-6) {
            // Kill normal impact velocity, not gravity along a vertical wall.
            // Strong ground friction, light side friction; both remain inelastic.
            correction.multiplyScalar(1 / correctionLength);
            delta.subVectors(points[i], previous[i]);
            delta.addScaledVector(correction, -delta.dot(correction));
            previous[i].copy(points[i]).addScaledVector(delta, correction.y > 0.5 ? -0.35 : -0.98);
          }
        }
      }
      // Segment interiors collide too; limbs cannot simply straddle a thin wall.
      for (const [a, b] of capsules) {
        const radius = Math.min(radii[a], radii[b]);
        const samples = Math.max(2, Math.min(8, Math.ceil(points[a].distanceTo(points[b]) / radius)));
        for (let sample = 1; sample < samples; sample++) {
          mid.lerpVectors(points[a], points[b], sample / samples);
          before.lerpVectors(previous[a], previous[b], sample / samples);
          correction.copy(mid);
          contact(before, mid, radius);
          correction.subVectors(mid, correction);
          points[a].add(correction); points[b].add(correction);
        }
      }
      for (let i = 0; i < points.length; i++) speed = Math.max(speed, points[i].distanceTo(previous[i]) / h);
      quiet = speed < 0.12 ? quiet + h : 0;
      // Quiet motion alone is not support (e.g. side contact/drag). Probe only
      // when sleep is a candidate, including segment interiors, within fixed caps.
      if ((quiet > 0.75 || elapsed >= 8) && hasSupport(contact)) { sleeping = true; break; }
    }
    return stepped;
  }
  return { points, radii, step, wake,
    shiftOrigin(offset: Vector3) {
      points.forEach(p => p.sub(offset)); previous.forEach(p => p.sub(offset));
    },
    get sleeping() { return sleeping; },
    snapshot: (): RagdollSave => ({ points: points.flatMap(p => p.toArray()), lengths: lengths.slice(), sleeping }),
  };
}
export type Ragdoll = ReturnType<typeof createRagdoll>;
