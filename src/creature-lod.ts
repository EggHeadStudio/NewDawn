import * as THREE from 'three';

export type CreatureLODLevel = 0 | 1 | 2;
export type CreatureLODThresholds = readonly [number, number];
type Entry = { mesh: THREE.Mesh; geometry: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry]; castShadow?: boolean };
type State = { entries: Entry[]; level: CreatureLODLevel; thresholds: CreatureLODThresholds };
const states = new WeakMap<THREE.Object3D, State>();

/** Metres, not render-origin coordinates. Low quality moves the transition,
 * never replaces the nearby anatomical model with a procedural fallback. */
export const CREATURE_LOD = Object.freeze({
  wildlife: [22, 55] as const,
  small: [12, 28] as const,
  stalker: [22, 52] as const,
  giant: [45, 110] as const,
  'tall-tusked': [340, 800] as const,
  'broad-backed': [280, 680] as const,
});

export function creatureLODLevel(distance: number, thresholds: CreatureLODThresholds,
  previous: CreatureLODLevel = 0, quality: 'low' | 'medium' | 'high' = 'high'): CreatureLODLevel {
  if (!Number.isFinite(distance) || distance < 0) return previous;
  const scale = quality === 'low' ? .75 : quality === 'medium' ? .9 : 1;
  const [near, far] = thresholds.map(n => n * scale);
  // 12% hysteresis in both directions; teleports can cross both boundaries.
  if (distance > far * (previous === 2 ? .88 : 1.12)) return 2;
  if (distance > near * (previous >= 1 ? .88 : 1.12)) return 1;
  return 0;
}

function meshes(root: THREE.Object3D) {
  const result: THREE.Mesh[] = [];
  root.traverse(o => { if (o instanceof THREE.Mesh) result.push(o); });
  return result;
}

/** Extract storage nodes after SkeletonUtils.clone. The original mesh, all
 * materials, and the ONE live bone graph remain in place for corpse binding,
 * animation overlays, equipment, and IK at every LOD. No per-frame allocations.
 * Return false for a legacy/fallback asset without LOD metadata. */
export function installCreatureLOD(root: THREE.Object3D, thresholds: CreatureLODThresholds) {
  if (states.has(root)) return true;
  const storage: THREE.Object3D[] = [];
  root.traverse(o => { if (o.userData.newdawnLodStorage) storage.push(o); });
  if (!storage.length) return false;
  const entries: Entry[] = [];
  const bases: THREE.Object3D[] = [];
  root.traverse(o => {
    if (typeof o.userData.newdawnLodBase === 'number' && !o.userData.newdawnLodStorage) bases.push(o);
  });
  // Validate the entire pack before mutating a scene. Grouped glTF primitives
  // retain order; no name-based bone lookup or duplicate rig is needed.
  for (const base of bases) {
    const levels = [1, 2].map(level => storage.find(o =>
      o.parent === base && o.userData.newdawnLodStorage === level));
    if (levels.some(o => !o)) throw new Error('Incomplete creature LOD pack');
    const source = meshes(base).filter(m => !levels.some(o => {
      let p: THREE.Object3D | null = m;
      while (p) { if (p === o) return true; p = p.parent; }
      return false;
    }));
    const reduced = levels.map(o => meshes(o!));
    if (reduced.some(list => list.length !== source.length)) throw new Error('Creature LOD primitive mismatch');
    source.forEach((mesh, i) => {
      const geometry = [mesh.geometry, reduced[0][i].geometry, reduced[1][i].geometry] as Entry['geometry'];
      for (let level = 1; level < 3; level++) {
        if (!geometry[level].index || geometry[level].index!.count > geometry[0].index!.count) {
          throw new Error('Creature LOD must reduce indexed geometry');
        }
        for (const name of ['position', 'skinIndex', 'skinWeight']) {
          const a = geometry[0].getAttribute(name), b = geometry[level].getAttribute(name);
          if (a && (!b || a.count !== b.count)) throw new Error('Creature LOD changed vertex/skin contract');
        }
      }
      entries.push({ mesh, geometry });
    });
  }
  if (!entries.length) throw new Error('Creature LOD pack has no base meshes');
  // Low storage meshes may reference duplicated Skeleton objects from cloning.
  // They are not rendered and must never survive under authored-animal.
  const liveSkeletons = new Set(entries.flatMap(e => e.mesh instanceof THREE.SkinnedMesh ? [e.mesh.skeleton] : []));
  const detachedSkeletons = new Set<THREE.Skeleton>();
  for (const node of storage) {
    node.traverse(o => {
      if (o instanceof THREE.Bone) throw new Error('LOD storage must not contain a bone hierarchy');
      if (o instanceof THREE.SkinnedMesh && !liveSkeletons.has(o.skeleton)) detachedSkeletons.add(o.skeleton);
    });
    node.removeFromParent();
  }
  detachedSkeletons.forEach(s => s.dispose());
  states.set(root, { entries, level: 0, thresholds });
  root.userData.creatureLOD = 0;
  return true;
}

export function updateCreatureLOD(root: THREE.Object3D, distance: number, quality: 'low' | 'medium' | 'high' = 'high') {
  const state = states.get(root);
  if (!state) return;
  const level = creatureLODLevel(distance, state.thresholds, state.level, quality);
  if (level !== state.level) {
    for (const entry of state.entries) {
      entry.castShadow ??= entry.mesh.castShadow; // After the owner configures its loaded mesh.
      entry.mesh.geometry = entry.geometry[level];
      entry.mesh.castShadow = entry.castShadow && level < 2;
    }
    state.level = level;
    root.userData.creatureLOD = level;
  }
}

/** Geometry/materials are prototype-owned for cloned actors. Independently
 * owned wanderers can supply a collector before disposing their whole asset. */
export function creatureLODGeometries(root: THREE.Object3D) {
  return [...new Set(states.get(root)?.entries.flatMap(e => e.geometry) ?? [])];
}

export function releaseCreatureLOD(root: THREE.Object3D) {
  const state = states.get(root);
  if (state) for (const entry of state.entries) {
    entry.mesh.geometry = entry.geometry[0];
    if (entry.castShadow !== undefined) entry.mesh.castShadow = entry.castShadow;
  }
  states.delete(root);
  delete root.userData.creatureLOD;
}
