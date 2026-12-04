import * as THREE from 'three';
import { cloneRagdollSave, type Ragdoll, type RagdollSave, type RagdollSpec } from './body-ragdoll';
import { bindCorpseAppendages, corpseSceneFrame } from './corpse-appendages';
import { createCorpseBoneDriver } from './corpse-bone-driver';
import type { RagdollJoint } from './ragdoll-rotation';

/** Preserve authored shoulders, neck, cannon/pastern and hoof/paw chains.
 * Sampling is read-only. apply/restore are owned by the bounded corpse runtime. */
export function bindQuadrupedCorpseRig(model: THREE.Group) {
  const visual = model.getObjectByName('authored-animal');
  if (!visual) return undefined;
  const names = new Map<string, THREE.Bone>();
  let ambiguous = false;
  visual.traverse(object => {
    if (!(object instanceof THREE.Bone)) return;
    const name = object.name.toLowerCase();
    if (names.has(name)) ambiguous = true;
    names.set(name, object);
  });
  if (ambiguous) return undefined;
  const hips = names.get('hips'), chest = names.get('chest'), head = names.get('head');
  const feet = ['front', 'hind'].flatMap(end => ['l', 'r'].map(side =>
    names.get(`${end}_hoof_${side}`) ?? names.get(`${end}_paw_${side}`)));
  if (!hips || !chest || !head || feet.some(foot => !foot)) return undefined;

  function path(from: THREE.Bone, to: THREE.Bone) {
    const chain: THREE.Bone[] = [];
    let node: THREE.Object3D | null = to;
    while (node && node !== from && chain.length < 12) {
      if (!(node instanceof THREE.Bone)) return undefined;
      chain.push(node); node = node.parent;
    }
    return node === from ? [from, ...chain.reverse()] : undefined;
  }
  const torso = path(hips, chest), neck = path(chest, head);
  const legs = feet.map((foot, i) => path(i < 2 ? chest : hips, foot!));
  // Four physical landmarks AFTER the torso socket are the minimum: upper,
  // lower, cannon/pastern, hoof/paw. Keep authored shoulders when present too.
  if (!torso || !neck || legs.some(chain => !chain || chain.length < 5)) return undefined;
  const bones = [...new Set([torso, neck, ...legs as THREE.Bone[][]].flat())];
  if (bones.length > 32) return undefined;
  const indices = new Map(bones.map((bone, i) => [bone, i]));
  const chainIndices = (chain: THREE.Bone[]) => chain.map(bone => indices.get(bone)!);
  function sample(origin: THREE.Vector3 = model.position) {
    model.updateWorldMatrix(true, true);
    return bones.map(bone => {
      const position = bone.getWorldPosition(new THREE.Vector3());
      if (model.parent) model.parent.worldToLocal(position);
      return position.sub(origin);
    });
  }
  const seed = sample();
  const links = bones.flatMap((bone, b) => {
    const a = indices.get(bone.parent as THREE.Bone);
    return a === undefined ? [] : [{ a, b, length: seed[a].distanceTo(seed[b]) }];
  });
  if (links.length !== bones.length - 1 || links.some(link => !Number.isFinite(link.length) || link.length < 1e-4)) return undefined;
  const chains = { torso: chainIndices(torso), neck: chainIndices(neck),
    frontLeft: chainIndices(legs[0]!), frontRight: chainIndices(legs[1]!),
    hindLeft: chainIndices(legs[2]!), hindRight: chainIndices(legs[3]!) };
  const rest = new Map<THREE.Bone, { position: THREE.Vector3; rotation: THREE.Quaternion }>();
  const culling = new Map<THREE.SkinnedMesh, boolean>();
  visual.traverse(object => {
    if (object instanceof THREE.Bone) rest.set(object, { position: object.position.clone(), rotation: object.quaternion.clone() });
    if (object instanceof THREE.SkinnedMesh) culling.set(object, object.frustumCulled);
  });
  const segments = links.map(({ a, b }) => [a, b] as const);
  const frames = bones.map(bone => corpseSceneFrame(model, bone));
  for (const [a, b] of segments.filter(([a], i) => segments.findIndex(([from]) => from === a) === i)) {
    frames[a].premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0).applyQuaternion(frames[a]),
      new THREE.Vector3().subVectors(seed[b], seed[a]).normalize()));
  }
  const references = [[0, chains.hindLeft[1], chains.hindRight[1]],
    [chains.torso.at(-1)!, chains.frontLeft[1], chains.frontRight[1]]] as const;
  const driver = createCorpseBoneDriver(model, bones, segments, references);
  const appendages = bindCorpseAppendages(model, bones, frames, [bones]);
  function apply(physics: Ragdoll, origin: THREE.Vector3) {
    for (const mesh of culling.keys()) mesh.frustumCulled = false;
    driver.apply(physics, origin);
    appendages.apply(physics, origin);
  }
  function legacyConstraints() {
    const rigid = [...new Set([...chains.torso, ...[chains.frontLeft, chains.frontRight, chains.hindLeft, chains.hindRight].map(c => c[1])])];
    const constraints: [number, number][] = links.map(({ a, b }) => [a, b]);
    for (let i = 0; i < rigid.length; i++) for (const b of rigid.slice(i + 1)) {
      const a = rigid[i];
      if (!constraints.some(([x, y]) => x === a && y === b || x === b && y === a)
        && seed[a].distanceTo(seed[b]) > 0.001) constraints.push([a, b]);
    }
    return constraints;
  }
  const constraints: Array<readonly [number, number]> = [...segments,
    [chains.frontLeft[1], chains.frontRight[1]], [chains.hindLeft[1], chains.hindRight[1]]];
  function upgradePose(saved: RagdollSave): RagdollSave {
    if (saved.profile === 'quadruped-v2') return saved;
    const old = legacyConstraints();
    return { ...cloneRagdollSave(saved), profile: 'quadruped-v2',
      lengths: constraints.map(([a, b]) => saved.lengths[old.findIndex(([i, j]) => i === a && j === b || i === b && j === a)]) };
  }
  function specification(): RagdollSpec {
    const width = seed[chains.frontLeft[1]].distanceTo(seed[chains.frontRight[1]]);
    const radius = THREE.MathUtils.clamp(width * 0.55, 0.025, 0.5);
    const radii = bones.map(() => Math.max(0.012, radius * 0.3));
    const weights = bones.map(() => 1.2);
    for (const i of chains.torso) { radii[i] = radius; weights[i] = 0.2; }
    for (const i of chains.neck.slice(1)) { radii[i] = Math.max(0.012, radius * 0.45); weights[i] = 0.6; }
    radii[chains.neck.at(-1)!] = radius * 0.8;
    const bends: [number, number, number, number][] = [];
    for (const chain of [chains.neck, chains.frontLeft, chains.frontRight, chains.hindLeft, chains.hindRight]) {
      for (let i = 1; i < chain.length - 1; i++) bends.push([chain[i - 1], chain[i], chain[i + 1], chain === chains.neck ? 110 : 160]);
    }
    const joints: RagdollJoint[] = segments.flatMap(([a, b]) => {
      const parent = indices.get(bones[a].parent as THREE.Bone);
      if (parent === undefined) return [];
      const limb = /lower|cannon|pastern/i.test(bones[a].name);
      return [{ parent, bone: a, end: b, ...(limb ? { hinge: [-15, 150] as const } : { swing: /spine|chest/i.test(bones[a].name) ? 35 : 85 }),
        twist: limb ? [-15, 15] as const : [-35, 35] as const }];
    });
    return { count: bones.length, profile: 'quadruped-v2', links: constraints, segments, bends, radii, weights,
      joints, frames, frameReferences: references, attachments: appendages.specifications };
  }
  return {
    bones: bones as readonly THREE.Bone[], links,
    chains, sample, specification, apply, upgradePose,
    signature: bones.map(bone => bone.name.toLowerCase()).join('|'),
    restore() {
      driver.restore(); appendages.restore();
      for (const [bone, pose] of rest) { bone.position.copy(pose.position); bone.quaternion.copy(pose.rotation); }
      for (const [mesh, culled] of culling) mesh.frustumCulled = culled;
    },
  };
}
export type QuadrupedCorpseRig = NonNullable<ReturnType<typeof bindQuadrupedCorpseRig>>;
