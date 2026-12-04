import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createSmallAlien } from './alien';
import { attachAuthoredAlien, updateAuthoredAlien, updateAuthoredAlienLOD } from './authored-alien';
import { disposeCharacter } from './characters';

describe('authored alien visual', () => {
  it('switches clips and preserves shared assets while disposing clones and late loads', async () => {
    const gltf = await new GLTFLoader().parseAsync(JSON.stringify({ asset: { version: '2.0' }, scenes: [{}], scene: 0 }), '');
    const bone = new THREE.Bone();
    bone.name = 'Bone';
    const source = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    source.add(bone);
    source.bind(new THREE.Skeleton([bone]));
    gltf.scene.add(source);
    gltf.animations = ['idle', 'run', 'attack'].map(name =>
      new THREE.AnimationClip(name, 1, [new THREE.VectorKeyframeTrack('Bone.position', [0, 1], [0, 0, 0, 0.1, 0, 0])]));
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue(gltf);
    const first = createSmallAlien();
    attachAuthoredAlien(first);
    await vi.waitFor(() => expect(first.getObjectByName('authored-alien')).toBeDefined());
    const visual = first.getObjectByName('authored-alien')!;
    const mesh = visual.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
    expect(mesh).toBeDefined();
    const geometryDispose = vi.spyOn(mesh.geometry, 'dispose');
    const skeletonDispose = vi.spyOn(mesh.skeleton, 'dispose');
    expect(updateAuthoredAlien(first, 0.1, true, false)).toBe(true);
    expect(visual.userData.animation).toBe('run');
    const run = (first.userData.authoredAlien.actions as Map<string, THREE.AnimationAction>).get('run')!;
    const before = run.time;
    updateAuthoredAlien(first, 0.1, true, false, { variant: 'small', duration: 0.6, attack: 0, hurt: 0, locomotionScale: 0.25 });
    expect(run.time - before).toBeCloseTo(0.025);
    expect(run.getEffectiveTimeScale()).toBe(0.25);
    updateAuthoredAlien(first, 0.1, true, false, { variant: 'small', duration: 0.6, attack: 0, hurt: 0, locomotionScale: 0.75 });
    expect(run.getEffectiveTimeScale()).toBe(0.75);
    expect(run.time - before).toBeCloseTo(0.1); // continuous, not restarted
    expect(updateAuthoredAlien(first, 0.1, false, true)).toBe(true);
    expect(visual.userData.animation).toBe('attack');
    expect(updateAuthoredAlien(first, 0.1, false, false)).toBe(true);
    expect(visual.userData.animation).toBe('idle');
    updateAuthoredAlienLOD(first, 200, 'low'); // Legacy/no-LOD fixtures are a safe no-op.
    expect(mesh.skeleton.bones).toEqual([visual.getObjectByName('Bone')]);
    expect(load.mock.calls[0][0]).toContain('/assets/aliens/reclaimed-small-lod.glb');

    const late = createSmallAlien();
    attachAuthoredAlien(late);
    disposeCharacter(late);
    await Promise.resolve();
    expect(late.getObjectByName('authored-alien')).toBeUndefined();
    disposeCharacter(first);
    expect(skeletonDispose).toHaveBeenCalledOnce();
    expect(geometryDispose).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledOnce();
    load.mockRestore();
  });
});
