import { Bone, Group, Object3D, Quaternion, Vector3 } from 'three';
import type { Ragdoll, RagdollSpec } from './body-ragdoll';
import type { RagdollJoint } from './ragdoll-rotation';
import { createCorpseBoneDriver } from './corpse-bone-driver';

type Attachment = NonNullable<RagdollSpec['attachments']>[number];

export function corpseScenePoint(model: Group, object: Object3D) {
  const point = object.getWorldPosition(new Vector3());
  if (model.parent) model.parent.worldToLocal(point);
  return point.sub(model.position);
}

export function corpseSceneFrame(model: Group, object: Object3D) {
  const frame = object.getWorldQuaternion(new Quaternion());
  if (model.parent) frame.premultiply(model.parent.getWorldQuaternion(new Quaternion()).invert());
  return frame.normalize();
}

/** Terminal skin bones need collision endpoints, not extra source-skeleton bones. */
export function corpseTerminalTips(model: Group, bones: readonly Object3D[], seed: readonly Vector3[],
  links: readonly (readonly [number, number])[]) {
  return bones.flatMap((bone, index) => {
    if (links.some(([a]) => a === index) || /leaf/i.test(bone.name)) return [];
    const incoming = links.find(([, b]) => b === index);
    if (!incoming) return [];
    const point = bone.localToWorld(new Vector3(0, 1, 0));
    if (model.parent) model.parent.worldToLocal(point);
    point.sub(model.position).sub(seed[index]).normalize().multiplyScalar(seed[index].distanceTo(seed[incoming[0]]) * 0.8).add(seed[index]);
    const offset = point.clone().add(model.position);
    if (model.parent) model.parent.localToWorld(offset);
    bone.worldToLocal(offset);
    return [{ bone: index, name: `${bone.name}_tip`, point, offset }];
  });
}

export function sampleCorpseTip(model: Group, bones: readonly Object3D[],
  tip: ReturnType<typeof corpseTerminalTips>[number]) {
  const point = bones[tip.bone].localToWorld(tip.offset.clone());
  if (model.parent) model.parent.worldToLocal(point);
  return point.sub(model.position);
}

/** Separate small trees preserve old primary-body save topology and its budget. */
export function bindCorpseAppendages(model: Group, primary: readonly Object3D[], frames: readonly Quaternion[],
  layers: readonly Object3D[][]) {
  const bindings: Array<{ attachment: Attachment; drivers: ReturnType<typeof createCorpseBoneDriver>[] }> = [];
  for (let parent = 0; parent < primary.length; parent++) {
    const root = primary[parent];
    const roots = root.children.filter((child): child is Bone =>
      child instanceof Bone && /^(?:thumb|index|middle|ring|pinky|finger|digit|tail)/i.test(child.name));
    if (!roots.length) continue;
    const nodes: Object3D[] = [root];
    function collect(bone: Object3D) {
      if (!(bone instanceof Bone) || primary.includes(bone) || nodes.includes(bone)) return;
      nodes.push(bone);
      bone.children.forEach(collect);
    }
    roots.forEach(collect);
    if (nodes.length < 4 || nodes.length > 32 || bindings.length === 4) continue;
    const seed = nodes.map(node => corpseScenePoint(model, node));
    const indices = new Map(nodes.map((node, i) => [node, i]));
    const links: Array<readonly [number, number]> = [];
    for (let i = 1; i < nodes.length; i++) {
      const a = indices.get(nodes[i].parent!);
      if (a === undefined || seed[a].distanceTo(seed[i]) <= 0.001) continue;
      links.push([a, i]);
    }
    if (links.length !== nodes.length - 1) continue;
    const tips = corpseTerminalTips(model, nodes, seed, links);
    if (nodes.length + tips.length > 32) continue;
    tips.forEach((tip, index) => {
      links.push([tip.bone, nodes.length + index]); seed.push(tip.point);
    });
    const tail = roots.every(bone => /^tail/i.test(bone.name));
    const scale = Math.max(0.15, Math.min(3, seed[0].distanceTo(seed[1]) / (tail ? 0.35 : 0.12)));
    const pinned = new Set([0, ...roots.map(bone => indices.get(bone)!)]);
    const rotations = nodes.map(node => corpseSceneFrame(model, node));
    rotations.push(...tips.map(tip => rotations[tip.bone].clone()));
    for (const [a, b] of links.filter(([a], i) => links.findIndex(([from]) => from === a) === i)) {
      const from = new Vector3(0, 1, 0).applyQuaternion(rotations[a]);
      rotations[a].premultiply(new Quaternion().setFromUnitVectors(from, new Vector3().subVectors(seed[b], seed[a]).normalize()));
    }
    const joints: RagdollJoint[] = links.flatMap(([a, b]) => {
      if (a === 0) return [];
      const upstream = indices.get(nodes[a].parent!)!;
      return [{ parent: upstream, bone: a, end: b,
        ...(tail ? { swing: 45 } : pinned.has(a) || /thumb/i.test(nodes[a].name) ? { swing: 85 } : { hinge: [-8, 105] as const }),
        twist: tail ? [-30, 30] as const : [-12, 12] as const }];
    });
    const id = [...nodes.map(node => node.name), ...tips.map(tip => tip.name)].join('|');
    const attachment: Attachment = {
      id, seed,
      specification: { count: seed.length, links, segments: links, bends: [], frames: rotations, joints, damping: tail ? 0.9 : 0.95,
        weights: seed.map((_, i) => pinned.has(i) ? 0 : 1.5),
        radii: seed.map((_, i) => Math.max(0.003, (tail ? 0.025 : i === 0 ? 0.02 : 0.009) * scale)) },
      anchors: [...pinned].map(point => ({ point, parent,
        offset: seed[point].clone().sub(seed[0]).applyQuaternion(frames[parent].clone().invert()) })),
      frameAnchors: [{ point: 0, parent, rotation: frames[parent].clone().invert().multiply(rotations[0]) }],
    };
    const matching = layers.map(layer => nodes.map(node => layer.find(candidate => candidate.name === node.name)
      ?? layer[0].getObjectByName(node.name))).filter((layer): layer is Object3D[] => layer.every(Boolean));
    if (!matching.length) continue;
    bindings.push({ attachment, drivers: matching.map(nodes => createCorpseBoneDriver(model, nodes, links, [], true, tips)) });
  }
  function apply(physics: Ragdoll, origin: Vector3) {
    for (const binding of bindings) {
      const child = physics.attachments.find(child => child.id === binding.attachment.id)?.physics;
      if (!child) continue;
      binding.drivers.forEach(driver => driver.apply(child, origin));
    }
  }
  return { specifications: bindings.map(binding => binding.attachment), apply,
    restore: () => bindings.forEach(binding => binding.drivers.forEach(driver => driver.restore())) };
}
