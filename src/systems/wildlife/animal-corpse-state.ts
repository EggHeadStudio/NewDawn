import { cloneRagdollSave, isConfiguredRagdollSave, type RagdollSave } from './body-ragdoll';

export interface AnimalCorpsePhysics {
  version: 1 | 2;
  topology?: 'bird' | 'snake';
  /** Model-parent/projected altitude of the physical anchor; x/z remain AnimalState's. */
  y: number;
  /** Ordered bone names, protecting persisted constraints against an incompatible rig. */
  rig: string;
  pose: RagdollSave;
}
export function supportsQuadrupedCorpse(species: string) {
  return ['cow', 'sheep', 'horse', 'deer', 'wolf', 'bear', 'fox', 'reindeer', 'moose', 'rabbit', 'squirrel'].includes(species);
}
export function supportsAnimalCorpse(species: string) {
  return supportsQuadrupedCorpse(species) || species === 'bird' || species === 'snake';
}
export function isAnimalCorpsePhysics(value: unknown): value is AnimalCorpsePhysics {
  const v = value as AnimalCorpsePhysics | undefined;
  if (!v || typeof v !== 'object' || v.version !== 1 && v.version !== 2 || !Number.isFinite(v.y) || Math.abs(v.y) > 10000
    || typeof v.rig !== 'string' || v.rig.length > 1400 || !/^[a-z0-9_|]+$/.test(v.rig)) return false;
  const names = v.rig.split('|'), count = names.length, chest = names.indexOf('chest');
  if (v.version === 2) {
    const source = names.filter(name => !name.endsWith('_tip'));
    const tips = names.slice(source.length);
    const topology = v.topology === 'bird' && source.length === 21 && names[0] === 'hips' && chest === 1
      || v.topology === 'snake' && source.length >= 12 && source.length <= 20
        && source.every((name, i) => name === `snake_${String(i).padStart(2, '0')}`);
    return topology && new Set(names).size === count && v.pose?.profile === undefined
      && tips.every(name => name.endsWith('_tip') && source.includes(name.slice(0, -4)))
      && isConfiguredRagdollSave(v.pose, count, count - 1 + (v.topology === 'bird' ? 2 : 0));
  }
  if (v.topology !== undefined) return false;
  // v1 is the authored torso chain plus four rigid leg sockets. Its complete
  // torso graph replaces the corresponding tree edges, so the exact number of
  // constraints can be checked before loading any GLB.
  const core = chest + 5;
  const links = v.pose?.profile === 'quadruped-v2' ? count + 1 : count - 1 + (core - 1) * (core - 2) / 2;
  return count >= 20 && count <= 32 && names[0] === 'hips' && chest >= 1 && chest <= 4
    && new Set(names).size === count && isConfiguredRagdollSave(v.pose, count, links);
}
export function cloneAnimalCorpse(value: AnimalCorpsePhysics): AnimalCorpsePhysics {
  return { ...value, pose: cloneRagdollSave(value.pose) };
}
