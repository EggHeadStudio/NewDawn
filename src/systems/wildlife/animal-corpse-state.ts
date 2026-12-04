import { isConfiguredRagdollSave, type RagdollSave } from './body-ragdoll';

export interface AnimalCorpsePhysics {
  version: 1;
  /** Model-parent/projected altitude of the physical anchor; x/z remain AnimalState's. */
  y: number;
  /** Ordered bone names, protecting persisted constraints against an incompatible rig. */
  rig: string;
  pose: RagdollSave;
}
export function supportsQuadrupedCorpse(species: string) {
  return ['cow', 'sheep', 'horse', 'deer', 'wolf', 'bear', 'fox', 'reindeer', 'moose', 'rabbit', 'squirrel'].includes(species);
}
export function isAnimalCorpsePhysics(value: unknown): value is AnimalCorpsePhysics {
  const v = value as AnimalCorpsePhysics | undefined;
  if (!v || typeof v !== 'object' || v.version !== 1 || !Number.isFinite(v.y) || Math.abs(v.y) > 10000
    || typeof v.rig !== 'string' || v.rig.length > 1400 || !/^[a-z0-9_|]+$/.test(v.rig)) return false;
  const names = v.rig.split('|'), count = names.length, chest = names.indexOf('chest');
  // v1 is the authored torso chain plus four rigid leg sockets. Its complete
  // torso graph replaces the corresponding tree edges, so the exact number of
  // constraints can be checked before loading any GLB.
  const core = chest + 5, links = count - 1 + (core - 1) * (core - 2) / 2;
  return count >= 20 && count <= 32 && names[0] === 'hips' && chest >= 1 && chest <= 4
    && new Set(names).size === count && isConfiguredRagdollSave(v.pose, count, links);
}
export function cloneAnimalCorpse(value: AnimalCorpsePhysics): AnimalCorpsePhysics {
  return { ...value, pose: { ...value.pose, points: value.pose.points.slice(), lengths: value.pose.lengths.slice() } };
}
