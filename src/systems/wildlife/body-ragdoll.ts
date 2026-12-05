import { Quaternion, Vector3 } from 'three';
import { createRagdollRotations, type RagdollJoint } from './ragdoll-rotation';

// Projected, model-parent coordinates, matching the ACTIVE terrain/structure frame.
// No planetary tangent-render switch is made by this local solver.
export const RAGDOLL_POINTS = 16;
export const MAX_ACTIVE_RAGDOLLS = 4;
export const MAX_VISIBLE_BODIES = 12;
export type RagdollSave = {
  points: number[];
  lengths: number[];
  sleeping: boolean;
  rotations?: number[];
  restRotations?: number[];
  restSpans?: number[];
  profile?: 'humanoid-v2' | 'alien-v2' | 'quadruped-v2';
  attachments?: Array<{ id: string; pose: RagdollSave }>;
};
export type BodyContact = (from: Vector3, to: Vector3, radius: number) => void;
export interface RagdollSpec {
  count: number;
  links: readonly (readonly [number, number])[];
  bends: readonly (readonly [number, number, number, number?])[];
  segments: readonly (readonly [number, number])[];
  radii: readonly number[];
  weights: readonly number[];
  joints?: readonly RagdollJoint[];
  frames?: readonly Quaternion[];
  frameReferences?: readonly (readonly [number, number, number])[];
  profile?: 'humanoid-v2' | 'alien-v2' | 'quadruped-v2';
  damping?: number;
  attachments?: readonly {
    id: string;
    seed: readonly Vector3[];
    specification: RagdollSpec;
    anchors: readonly { point: number; parent: number; offset: Vector3 }[];
    frameAnchors?: readonly { point: number; parent: number; rotation: Quaternion }[];
  }[];
}
export interface Ragdoll {
  points: Vector3[];
  radii: number[];
  rotations: Quaternion[];
  angularVelocities: Vector3[];
  restRotations: Quaternion[];
  attachments: Array<NonNullable<RagdollSpec['attachments']>[number] & { physics: Ragdoll }>;
  twist(index: number): number;
  step(dt: number, contact: BodyContact): boolean;
  wake(): void;
  revalidate(contact: BodyContact): void;
  setAnchor(index: number, target: Vector3): boolean;
  setFrameAnchor(index: number, target: Quaternion): void;
  anchorHeight(contact: BodyContact): number;
  shiftOrigin(offset: Vector3): void;
  readonly sleeping: boolean;
  snapshot(): RagdollSave;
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
const humanoidLinks: readonly (readonly [number, number])[] = [
  [0, 10], [0, 13], [10, 13], [0, 1],
  [1, 2], [1, 4], [1, 7], [2, 4], [2, 7], [4, 7],
  [2, 3], [4, 5], [5, 6], [7, 8], [8, 9], [10, 11], [11, 12], [13, 14], [14, 15],
];
const humanRadii = [0.17, 0.2, 0.09, 0.16, 0.1, 0.075, 0.09, 0.1, 0.075, 0.09, 0.12, 0.1, 0.13, 0.12, 0.1, 0.13];

export function humanoidRagdollSpec(seed: readonly Vector3[], frames: readonly Quaternion[], rigidTorso = false): RagdollSpec {
  const scale = Math.max(0.35, Math.min(3, seed[0].distanceTo(seed[2]) / 0.65));
  const joints: RagdollJoint[] = [
    { parent: 0, bone: 1, end: 2, swing: 35, twist: [-35, 35] },
    { parent: 1, bone: 2, end: 3, swing: 55, twist: [-65, 65] },
    { parent: 2, bone: 3, swing: 35, twist: [-35, 35] },
  ];
  for (const [upper, lower, terminal, parent] of [[4, 5, 6, 1], [7, 8, 9, 1], [10, 11, 12, 0], [13, 14, 15, 0]]) {
    const arm = upper < 10;
    joints.push({ parent, bone: upper, end: lower, swing: arm ? 125 : 105, twist: arm ? [-85, 85] : [-60, 60] },
      { parent: upper, bone: lower, end: terminal, hinge: [-8, arm ? 150 : 145], twist: arm ? [-12, 12] : [-8, 8] },
      { parent: lower, bone: terminal, swing: arm ? 65 : 50, twist: arm ? [-70, 70] : [-25, 25] });
  }
  return { count: 16, profile: rigidTorso ? 'alien-v2' : 'humanoid-v2', links: rigidTorso ? ragdollLinks : humanoidLinks,
    bends, segments: [...segments, [1, 2]], weights, frames, joints,
    frameReferences: [[0, 10, 13], [1, 4, 7]], radii: humanRadii.map(r => r * scale) };
}

export function cloneRagdollSave(pose: RagdollSave): RagdollSave {
  return { ...pose, points: pose.points.slice(), lengths: pose.lengths.slice(),
    ...(pose.rotations ? { rotations: pose.rotations.slice() } : {}),
    ...(pose.restRotations ? { restRotations: pose.restRotations.slice() } : {}),
    ...(pose.restSpans ? { restSpans: pose.restSpans.slice() } : {}),
    ...(pose.attachments ? { attachments: pose.attachments.map(({ id, pose }) => ({ id, pose: cloneRagdollSave(pose) })) } : {}) };
}

export function upgradeHumanoidPose(saved: RagdollSave, rigidTorso = false): RagdollSave {
  const profile = rigidTorso ? 'alien-v2' : 'humanoid-v2';
  if (saved.profile === profile) return saved;
  const old = saved.profile === 'humanoid-v2' ? humanoidLinks : ragdollLinks;
  const target = rigidTorso ? ragdollLinks : humanoidLinks;
  return { ...cloneRagdollSave(saved), profile,
    lengths: target.map(([a, b]) => {
      const index = old.findIndex(([i, j]) => i === a && j === b || i === b && j === a);
      return index >= 0 ? saved.lengths[index] : new Vector3().fromArray(saved.points, a * 3).distanceTo(new Vector3().fromArray(saved.points, b * 3));
    }) };
}

export function isRagdollSave(value: unknown): value is RagdollSave {
  const pose = value as RagdollSave | null;
  return isConfiguredRagdollSave(value, RAGDOLL_POINTS, pose?.profile === 'humanoid-v2' ? humanoidLinks.length : ragdollLinks.length);
}
export function isConfiguredRagdollSave(value: unknown, count: number, links: number, depth = 0): value is RagdollSave {
  const v = value as RagdollSave | null;
  return !!v && typeof v === 'object' && typeof v.sleeping === 'boolean'
    && count >= 4 && count <= 32 && links >= count - 1 && links <= 128
    && (v.profile === undefined || v.profile === 'humanoid-v2' && count === 16 && links === humanoidLinks.length
      || v.profile === 'alien-v2' && count === 16 && links === ragdollLinks.length
      || v.profile === 'quadruped-v2' && count >= 20 && links === count + 1)
    && Array.isArray(v.points) && v.points.length === count * 3
    && v.points.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 64)
    && Array.isArray(v.lengths) && v.lengths.length === links
    && v.lengths.every(n => typeof n === 'number' && Number.isFinite(n) && n > 0.001 && n < 12)
    && [v.rotations, v.restRotations].every(rotations => rotations === undefined || Array.isArray(rotations) && rotations.length === count * 4
      && rotations.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1.001)
      && Array.from({ length: count }, (_, i) => Math.hypot(...rotations.slice(i * 4, i * 4 + 4)))
        .every(length => Math.abs(length - 1) < 0.001))
    && (v.restSpans === undefined || Array.isArray(v.restSpans) && v.restSpans.length <= count * 3 && v.restSpans.length % 3 === 0
      && v.restSpans.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1.001)
      && Array.from({ length: v.restSpans.length / 3 }, (_, i) => Math.hypot(...v.restSpans!.slice(i * 3, i * 3 + 3)))
        .every(length => Math.abs(length - 1) < 0.001))
    && (v.attachments === undefined || depth === 0 && Array.isArray(v.attachments) && v.attachments.length <= 4
      && new Set(v.attachments.map(attachment => attachment?.id)).size === v.attachments.length
      && v.attachments.every(attachment => !!attachment && typeof attachment.id === 'string'
        && /^[a-zA-Z0-9_|.:-]{1,1400}$/.test(attachment.id) && !!attachment.pose && Array.isArray(attachment.pose.points)
        && Array.isArray(attachment.pose.lengths) && attachment.pose.profile === undefined
        && isConfiguredRagdollSave(attachment.pose, attachment.pose.points.length / 3, attachment.pose.lengths.length, depth + 1)));
}

export function ragdollContactSignature(physics: Ragdoll, contact: BodyContact): number[] {
  const probe = new Vector3();
  return [...physics.points.flatMap((point, i) => {
    probe.copy(point); probe.y -= 0.04; contact(point, probe, physics.radii[i]);
    return probe.sub(point).toArray();
  }), ...physics.attachments.flatMap(attachment => ragdollContactSignature(attachment.physics, contact))];
}

/** Articulated position-based dynamics: mass-weighted rigid torso distances,
 * independent limb links and limited ball/socket bends, not a root-body fall.
 * The default human rig has terminal hands/feet; configured quadrupeds retain
 * their extra cannon/pastern joints. Optional authored angular frames constrain
 * swing, axial twist and hinge flexion independently of link-length limits.
 */
export function createRagdoll(seed: readonly Vector3[], saved?: RagdollSave, specification?: RagdollSpec): Ragdoll {
  const points = seed.map((p, i) => saved ? new Vector3().fromArray(saved.points, i * 3) : p.clone());
  if (points.length !== (specification?.count ?? RAGDOLL_POINTS) || points.length > 32) throw new Error('Incomplete corpse rig');
  const links = specification?.links ?? ragdollLinks;
  const angular = specification?.bends ?? bends;
  const capsules = specification?.segments ?? segments;
  const mass = specification?.weights ?? weights;
  const previous = points.map(p => p.clone());
  const angularFriction = points.map(() => 1);
  const lengths = saved?.lengths.slice() ?? links.map(([a, b]) => points[a].distanceTo(points[b]));
  if (saved && !isConfiguredRagdollSave(saved, points.length, links.length)) throw new Error('Invalid corpse constraints');
  const delta = new Vector3(), mid = new Vector3(), before = new Vector3(), correction = new Vector3();
  const endpoint = new Vector3(), contactNormal = new Vector3();
  const scale = Math.max(0.35, Math.min(3, points[0].distanceTo(points[2]) / 0.65));
  const radii = specification ? [...specification.radii] : [0.17, 0.2, 0.09, 0.16, 0.1, 0.075, 0.09, 0.1, 0.075, 0.09, 0.12, 0.1, 0.13, 0.12, 0.1, 0.13].map(r => r * scale);
  if (links.length > 128 || mass.length !== points.length || radii.length !== points.length
    || radii.some(r => !Number.isFinite(r) || r <= 0 || r > 2)
    || mass.some(w => !Number.isFinite(w) || w < 0) || mass.every(w => w === 0)
    || [...links, ...capsules].some(([a, b]) => !Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= points.length || b >= points.length || a === b)
    || specification?.frames && specification.frames.length !== points.length
    || (specification?.attachments?.length ?? 0) > 4
    || specification?.damping !== undefined && (!Number.isFinite(specification.damping) || specification.damping <= 0 || specification.damping > 1)) throw new Error('Invalid corpse specification');
  const anchors = points.map(p => p.clone());
  // Attached low-mass chains can rest sooner once their driven anchors stop.
  // They wake with the parent or any changed anchor, not on a separate budget.
  const quietDuration = mass.some(w => w === 0) ? 0.35 : 0.75;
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
  const rotations = createRagdollRotations(points, mass, capsules, specification?.joints ?? [], specification?.frames,
    saved?.rotations, specification?.frameReferences, specification?.damping, {
      points: seed, rotations: saved?.restRotations, spans: saved?.restSpans,
      lengths: capsules.map(([a, b]) => restLength(a, b)),
    });
  const attachments = (specification?.attachments ?? []).map(attachment => {
    if (attachment.specification.attachments?.length) throw new Error('Nested corpse attachments are not supported');
    const stored = saved?.attachments?.find(entry => entry.id === attachment.id)?.pose;
    const compatible = stored && isConfiguredRagdollSave(stored, attachment.seed.length, attachment.specification.links.length);
    return { ...attachment, physics: createRagdoll(attachment.seed, compatible ? stored : undefined, attachment.specification) };
  });
  function distance(a: number, b: number, min: number, max = min) {
    delta.subVectors(points[b], points[a]);
    const length = delta.length();
    if (length < 1e-8) return;
    const error = length - Math.max(min, Math.min(max, length));
    if (mass[a] + mass[b] === 0) return;
    delta.multiplyScalar(error / length / (mass[a] + mass[b]));
    points[a].addScaledVector(delta, mass[a]);
    points[b].addScaledVector(delta, -mass[b]);
  }
  function wake() {
    sleeping = false; quiet = 0; elapsed = 0;
    previous.forEach((p, i) => p.copy(points[i]));
    rotations.wake();
    attachments.forEach(attachment => attachment.physics.wake());
  }
  function hasSupport(contact: BodyContact) {
    if (mass.some(w => w === 0)) return true;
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
  function dampContact(i: number, normal: Vector3) {
    const friction = normal.y > 0.5 ? 0.35 : 0.98;
    angularFriction[i] = Math.min(angularFriction[i], friction);
    for (const [a, b] of capsules) if (b === i) angularFriction[a] = Math.min(angularFriction[a], friction);
    delta.subVectors(points[i], previous[i]);
    delta.addScaledVector(normal, -delta.dot(normal));
    previous[i].copy(points[i]).addScaledVector(delta, -friction);
  }
  function step(dt: number, contact: BodyContact) {
    if (sleeping && attachments.every(attachment => attachment.physics.sleeping)) return false;
    accumulator = Math.min(1 / 30, accumulator + Math.max(0, dt));
    let stepped = false;
    while (accumulator + 1e-9 >= h) {
      stepped = true; accumulator -= h; elapsed += h;
      let speed = 0;
      if (!sleeping) {
      angularFriction.fill(1);
      rotations.integrate(h);
      for (let i = 0; i < points.length; i++) {
        if (mass[i] === 0) { points[i].copy(anchors[i]); previous[i].copy(anchors[i]); continue; }
        if (sleeping) continue;
        delta.subVectors(points[i], previous[i]).multiplyScalar(specification?.damping ?? 0.985).clampLength(0, 8 * h);
        previous[i].copy(points[i]);
        points[i].add(delta); points[i].y -= 9.81 * h * h;
      }
      for (let iteration = 0; iteration < (specification?.joints?.length ? 10 : 6); iteration++) {
        rotations.solve();
        links.forEach(([a, b], i) => distance(a, b, lengths[i]));
        bendLimits.forEach(({ a, c, min, max }) => distance(a, c, min, max));
        selfContacts.forEach(({ a, b, min }) => distance(a, b, min, Infinity));
        for (let i = 0; i < points.length; i++) {
          if (mass[i] === 0 || sleeping) continue;
          before.copy(points[i]);
          contact(previous[i], points[i], radii[i]);
          correction.subVectors(points[i], before);
          const correctionLength = correction.length();
          if (correctionLength > 1e-6) {
            // Kill normal impact velocity, not gravity along a vertical wall.
            // Strong ground friction, light side friction; both remain inelastic.
            dampContact(i, correction.multiplyScalar(1 / correctionLength));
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
          if (correction.lengthSq() <= 1e-12) continue;
          contactNormal.copy(correction).normalize();
          for (const i of [a, b]) {
            if (mass[i] === 0) continue;
            endpoint.copy(points[i]);
            points[i].add(correction);
            contact(endpoint, points[i], radii[i]);
            // Depenetration is not displacement from velocity. Carry the
            // actual endpoint correction into its Verlet history too.
            previous[i].add(delta.subVectors(points[i], endpoint));
            dampContact(i, contactNormal);
          }
        }
      }
      rotations.finish(h);
      rotations.velocities.forEach((velocity, i) => velocity.multiplyScalar(angularFriction[i]));
      }
      for (const attachment of attachments) {
        let moved = false;
        for (const { point, parent, offset } of attachment.anchors) {
          mid.copy(offset).applyQuaternion(rotations.rotations[parent]).add(points[parent]);
          moved = attachment.physics.setAnchor(point, mid) || moved;
        }
        for (const { point, parent, rotation } of attachment.frameAnchors ?? []) {
          attachment.physics.setFrameAnchor(point, rotations.rotations[parent].clone().multiply(rotation));
        }
        if (moved && attachment.physics.sleeping) attachment.physics.wake();
        attachment.physics.step(h, contact);
      }
      if (!sleeping) {
        for (let i = 0; i < points.length; i++) speed = Math.max(speed,
          points[i].distanceTo(previous[i]) / h, rotations.velocities[i].length() * radii[i]);
        quiet = speed < 0.12 ? quiet + h : 0;
      }
      // Quiet motion alone is not support (e.g. side contact/drag). Probe only
      // when sleep is a candidate, including segment interiors, within fixed caps.
      if ((quiet > quietDuration || elapsed >= 8) && hasSupport(contact)) {
        rotations.velocities.forEach(velocity => velocity.set(0, 0, 0));
        sleeping = true;
        if (attachments.every(attachment => attachment.physics.sleeping)) break;
      }
    }
    return stepped;
  }
  return { points, radii, rotations: rotations.rotations, angularVelocities: rotations.velocities,
    restRotations: rotations.rest, twist: rotations.twist, attachments, step, wake,
    revalidate(contact: BodyContact) {
      if (!sleeping) return;
      const penetrating = points.some((point, i) => {
        before.copy(point); contact(point, before, radii[i]);
        return before.distanceToSquared(point) > 0.04 ** 2;
      });
      if (penetrating || !hasSupport(contact)) wake();
    },
    setAnchor(index: number, target: Vector3) {
      if (mass[index] !== 0 || !anchors[index]) throw new Error('Corpse anchor is not kinematic');
      const moved = anchors[index].distanceToSquared(target) > 1e-10;
      anchors[index].copy(target); points[index].copy(target); previous[index].copy(target);
      return moved;
    },
    setFrameAnchor(index: number, target: Quaternion) {
      if (mass[index] !== 0) throw new Error('Corpse orientation anchor is not kinematic');
      rotations.setAnchor(index, target);
    },
    anchorHeight(contact: BodyContact) {
      let supported = Infinity;
      points.forEach((point, i) => {
        before.copy(point); before.y -= 0.004;
        const requested = before.y;
        contact(point, before, radii[i]);
        if (before.y > requested + 0.001) supported = Math.min(supported, point.y - radii[i]);
      });
      return Number.isFinite(supported) ? supported : Math.min(...points.map((point, i) => point.y - radii[i]));
    },
    shiftOrigin(offset: Vector3) {
      points.forEach(p => p.sub(offset)); previous.forEach(p => p.sub(offset));
      anchors.forEach(p => p.sub(offset));
      attachments.forEach(attachment => attachment.physics.shiftOrigin(offset));
    },
    get sleeping() { return sleeping && attachments.every(attachment => attachment.physics.sleeping); },
    snapshot: (): RagdollSave => ({ points: points.flatMap(p => p.toArray()), lengths: lengths.slice(),
      sleeping: sleeping && attachments.every(attachment => attachment.physics.sleeping),
      rotations: rotations.rotations.flatMap(q => q.toArray()), ...(specification?.profile ? { profile: specification.profile } : {}),
      restRotations: rotations.rest.flatMap(q => q.toArray()), restSpans: rotations.spans.flatMap(span => span.toArray()),
      ...(attachments.length ? { attachments: attachments.map(attachment => ({ id: attachment.id, pose: attachment.physics.snapshot() })) } : {}) }),
  };
}
