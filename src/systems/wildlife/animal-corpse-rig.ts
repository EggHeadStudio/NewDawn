import { Bone, Group, MathUtils, Quaternion, SkinnedMesh, Vector3 } from 'three';
import { bindQuadrupedCorpseRig, type QuadrupedCorpseRig } from './quadruped-corpse-rig';
import { cloneRagdollSave, type RagdollSave, type RagdollSpec } from './body-ragdoll';
import { corpseSceneFrame, corpseScenePoint, corpseTerminalTips, sampleCorpseTip } from './corpse-appendages';
import { createCorpseBoneDriver } from './corpse-bone-driver';
import type { RagdollJoint } from './ragdoll-rotation';

export type AnimalCorpseRig = Pick<QuadrupedCorpseRig, 'sample' | 'specification' | 'apply' | 'restore' | 'signature' | 'upgradePose'> & {
  version: 1 | 2;
  topology?: 'bird' | 'snake';
};

export function bindAnimalCorpseRig(model: Group, species: string): AnimalCorpseRig | undefined {
  if (species !== 'bird' && species !== 'snake') {
    const rig = bindQuadrupedCorpseRig(model);
    return rig ? { ...rig, version: 1 } : undefined;
  }
  const visual = model.getObjectByName('authored-animal');
  if (!visual) return undefined;
  const bones: Bone[] = [], names = new Set<string>();
  let ambiguous = false;
  visual.traverse(object => {
    if (!(object instanceof Bone) || species === 'snake' && !/^snake_\d{2}$/i.test(object.name)) return;
    const name = object.name.toLowerCase();
    if (names.has(name)) ambiguous = true;
    names.add(name); bones.push(object);
  });
  if (ambiguous || bones.length < 4 || bones.length > 32) return undefined;
  const index = new Map(bones.map((bone, i) => [bone, i]));
  const byName = (name: string) => bones.findIndex(bone => bone.name.toLowerCase() === name);
  if (species === 'bird' && (bones.length !== 21 || byName('hips') !== 0 || byName('chest') !== 1)) return undefined;
  if (species === 'snake' && bones.some((bone, i) => bone.name.toLowerCase() !== `snake_${String(i).padStart(2, '0')}`)) return undefined;
  const links: Array<readonly [number, number]> = [];
  for (let b = 1; b < bones.length; b++) {
    const a = index.get(bones[b].parent as Bone);
    if (a === undefined || a >= b) return undefined;
    links.push([a, b]);
  }
  const sourceSeed = bones.map(bone => corpseScenePoint(model, bone));
  const tips = corpseTerminalTips(model, bones, sourceSeed, links);
  if (bones.length + tips.length > 32) return undefined;
  const segments = [...links, ...tips.map((tip, i) => [tip.bone, bones.length + i] as const)];
  const sample = (origin = model.position) => {
    model.updateWorldMatrix(true, true);
    return [...bones.map(bone => corpseScenePoint(model, bone)), ...tips.map(tip => sampleCorpseTip(model, bones, tip))]
      .map(point => point.add(model.position).sub(origin));
  };
  const seed = sample();
  if (links.some(([a, b]) => seed[a].distanceTo(seed[b]) <= 0.001)) return undefined;
  const constraints = segments.slice();
  const references: Array<readonly [number, number, number]> = [];
  if (species === 'bird') {
    for (const [root, left, right] of [['hips', 'thigh_l', 'thigh_r'], ['chest', 'upperwing_l', 'upperwing_r']]) {
      const indices = [byName(root), byName(left), byName(right)];
      if (indices.some(i => i < 0)) return undefined;
      constraints.push([indices[1], indices[2]]);
      references.push([indices[0], indices[1], indices[2]]);
    }
  }
  const frames = bones.map(bone => corpseSceneFrame(model, bone));
  frames.push(...tips.map(tip => frames[tip.bone].clone()));
  for (const [a, b] of segments.filter(([a], i) => segments.findIndex(([from]) => from === a) === i)) {
    frames[a].premultiply(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0).applyQuaternion(frames[a]),
      new Vector3().subVectors(seed[b], seed[a]).normalize()));
  }
  const joints: RagdollJoint[] = segments.flatMap(([a, b]) => {
    const parent = index.get(bones[a].parent as Bone);
    if (parent === undefined) return [];
    const hinge = species === 'bird' && /forewing|shin|tarsus/i.test(bones[a].name);
    return [{ parent, bone: a, end: b,
      ...(hinge ? { hinge: [-12, 150] as const } : { swing: species === 'snake' ? 45 : 85 }),
      twist: species === 'snake' ? [-25, 25] as const : [-35, 35] as const }];
  });
  const length = seed.reduce((total, point, i) => i ? total + point.distanceTo(seed[i - 1]) : 0, 0);
  const radius = species === 'snake' ? MathUtils.clamp(length / seed.length * 0.3, 0.008, 0.06)
    : seed[byName('upperwing_l')].distanceTo(seed[byName('upperwing_r')]) * 0.7;
  const specification = (): RagdollSpec => ({
    count: seed.length, links: constraints, segments, bends: [], joints, frames, frameReferences: references,
    radii: seed.map((_, i) => {
      if (i >= bones.length) return species === 'snake' ? radius * 0.5 : 0.007;
      const name = bones[i].name;
      return species === 'snake' ? radius : /hips|chest/.test(name) ? radius : /head/.test(name) ? 0.025 : /wing|hand/.test(name) ? 0.009 : 0.007;
    }),
    weights: seed.map((_, i) => i < bones.length && /hips|chest/.test(bones[i].name) ? 0.25 : 1.2),
    damping: 0.95,
  });
  const rest = bones.map(bone => ({ position: bone.position.clone(), rotation: bone.quaternion.clone() }));
  const culling = new Map<SkinnedMesh, boolean>();
  visual.traverse(object => { if (object instanceof SkinnedMesh) culling.set(object, object.frustumCulled); });
  const driver = createCorpseBoneDriver(model, bones, segments, references, false, tips);
  return {
    version: 2, topology: species,
    signature: [...bones.map(bone => bone.name), ...tips.map(tip => tip.name)].join('|').toLowerCase(), sample, specification,
    upgradePose: (pose: RagdollSave) => cloneRagdollSave(pose),
    apply(physics, origin) { culling.forEach((_, mesh) => { mesh.frustumCulled = false; }); driver.apply(physics, origin); },
    restore() {
      driver.restore();
      bones.forEach((bone, i) => { bone.position.copy(rest[i].position); bone.quaternion.copy(rest[i].rotation); });
      culling.forEach((value, mesh) => { mesh.frustumCulled = value; });
    },
  };
}
