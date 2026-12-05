import * as THREE from 'three';
import { NodeIO, type Node } from '@gltf-transform/core';
import { describe, expect, it, vi } from 'vitest';
import { bindBodyRig } from './body-rig';
import { bodyWorldContact } from './body-contact';
import { cloneRagdollSave, createRagdoll, isRagdollSave, MAX_ACTIVE_RAGDOLLS, MAX_VISIBLE_BODIES, ragdollLinks,
  upgradeHumanoidPose } from './body-ragdoll';
import { createRagdollRotations } from './ragdoll-rotation';
import { createBodyRuntime, isBodyStateList, type BodyState } from './bodies';
import type { StructuralPiece } from '../../construction';
import { newAutonomousNpc, type WorkerState } from '../npc/workers';
import { CARCASS_BONES_SECONDS, CARCASS_LIFETIME_SECONDS } from './carcass';
import { geographicToPlanetPosition, PLANET_WIDTH } from '../../planet';
import { createCarcassVisuals } from './carcass-visual';
import { placeShoulderedBody, poseLimpBody, releaseLimpBody } from './body-motion';

// Use the checked-in authored landmark transforms, not an invented anatomy.
const io = new NodeIO();
async function assetRig(file = 'characters/quaternius/UAL1_Standard.glb', layers = 1) {
  const document = await io.read(`public/assets/${file}`);
  const root = new THREE.Group(), visual = new THREE.Group();
  visual.name = file.startsWith('aliens/') ? 'authored-alien' : 'authored-character';
  root.add(visual);
  const copy = (node: Node): THREE.Bone => {
    const bone = new THREE.Bone();
    // Match the REAL GLTFLoader path, not just glTF's raw authored names.
    bone.name = THREE.PropertyBinding.sanitizeNodeName(node.getName());
    bone.userData.name = node.getName(); bone.position.fromArray(node.getTranslation());
    bone.quaternion.fromArray(node.getRotation()); bone.scale.fromArray(node.getScale());
    node.listChildren().forEach(child => bone.add(copy(child)));
    return bone;
  };
  for (let i = 0; i < layers; i++) {
    const layer = visual.name === 'authored-character' ? new THREE.Group() : visual;
    if (layer !== visual) visual.add(layer);
    document.getRoot().listScenes()[0].listChildren().forEach(node => layer.add(copy(node)));
  }
  return root;
}
const contact = (origin = new THREE.Vector3()) => bodyWorldContact(origin, [], [], () => 0, () => true);
function settle(physics: ReturnType<typeof createRagdoll>, collide = contact()) {
  for (let i = 0; i < 250; i++) physics.step(1 / 30, collide);
}
function fixture() {
  const scene = new THREE.Scene(), player = new THREE.Group();
  scene.add(player);
  const workers: Array<{ actor: THREE.Group; state: WorkerState }> = [];
  const dependencies = { scene, player, structures: [] as StructuralPiece[], buildings: [], animals: [],
    workerEntries: () => workers, heightAt: () => 0, siteClear: () => true,
    packRoom: () => 10, addFood: vi.fn(), handsAvailable: () => true, toast: vi.fn(), changed: vi.fn() };
  return { ...dependencies, dependencies, workers, runtime: createBodyRuntime(dependencies) };
}

describe('articulated corpse physics', () => {
  it('does not launch a settled-velocity limb when an interior contact moves both endpoints', () => {
    const physics = createRagdoll([new THREE.Vector3(-0.5, 3, 0), new THREE.Vector3(0.5, 3, 0),
      new THREE.Vector3(2, 3, 0)], undefined,
    { count: 3, links: [[0, 1]], segments: [[0, 1]], bends: [], radii: [0.1, 0.1, 0.1], weights: [1, 1, 0] });
    let obstacle = true;
    const collide = (_from: THREE.Vector3, to: THREE.Vector3) => {
      if (obstacle && Math.abs(to.x) < 0.05 && to.z < 0.15) to.z = 0.15;
    };
    physics.step(1 / 120, collide);
    expect(physics.points.slice(0, 2).map(point => point.z)).toEqual([0.15, 0.15]);
    obstacle = false;
    physics.step(1 / 30, collide);
    for (const point of physics.points.slice(0, 2)) expect(point.z).toBeCloseTo(0.15, 6);
  });

  it('limits independent axial spin and rejects sideways hinge flexion, rather than only limiting endpoint distance', () => {
    const points = [0, 1, 2, 3].map(y => new THREE.Vector3(0, y, 0));
    const rotations = createRagdollRotations(points, [0, 0, 1, 1], [[0, 1], [1, 2], [2, 3]],
      [{ parent: 0, bone: 1, end: 2, hinge: [-5, 80], twist: [-10, 10] }],
      points.map(() => new THREE.Quaternion()));
    rotations.velocities[1].set(0, 12, 0);
    for (let frame = 0; frame < 60; frame++) {
      rotations.integrate(1 / 120); rotations.solve(); rotations.finish(1 / 120);
      expect(Math.abs(rotations.twist(1))).toBeLessThanOrEqual(THREE.MathUtils.degToRad(10) + 1e-6);
    }
    expect(Math.abs(rotations.twist(1))).toBeGreaterThan(0.01);
    points[2].set(1, 1, 0);
    rotations.solve();
    expect(points[2].x).toBeCloseTo(0, 6);
    expect(points[2].distanceTo(points[1])).toBeCloseTo(1, 6);
    expect(points[2].y).toBeGreaterThan(1.9);
  });

  it.each([false, true])('physically articulates both real five-finger hands and migrates legacy torso constraints (shoulder drop: %s)', async dropped => {
    const model = await assetRig(undefined, 2);
    if (dropped) { model.position.y = 2; model.rotation.set(1.82, 0.18, 0.09); model.scale.set(0.9, 1.13, 0.85); }
    const rig = bindBodyRig(model)!;
    const legacy = createRagdoll(rig.seed).snapshot();
    const upgraded = upgradeHumanoidPose(legacy);
    const physics = createRagdoll(rig.seed, upgraded, rig.specification());
    expect(physics.points).toHaveLength(16);
    expect(physics.attachments).toHaveLength(2);
    for (const attachment of physics.attachments) {
      expect(attachment.physics.points).toHaveLength(21);
      expect(attachment.id).toMatch(/thumb_04_leaf/);
    }
    const initial = physics.attachments[0].physics.points.map(p => p.clone());
    for (let frame = 0; frame < 280; frame++) physics.step(1 / 30, contact(model.position));
    expect(physics.sleeping).toBe(true);
    expect(physics.attachments[0].physics.points.some((p, i) => p.distanceTo(initial[i]) > 0.01)).toBe(true);
    for (const attachment of physics.attachments) attachment.physics.points.forEach((point, i) =>
      expect(point.y + model.position.y - attachment.physics.radii[i]).toBeGreaterThan(-0.025));
    rig.apply(physics, model.position);
    const pose = physics.snapshot(), copy = cloneRagdollSave(pose);
    expect(isRagdollSave(pose)).toBe(true);
    copy.attachments![0].pose.rotations![0] = 50;
    expect(isRagdollSave(copy)).toBe(false);
    expect(isRagdollSave(pose)).toBe(true);
    expect(isRagdollSave({ ...pose, rotations: pose.rotations!.map(() => 0) })).toBe(false);
    const referenceCopy = cloneRagdollSave(pose);
    referenceCopy.restRotations!.fill(0);
    referenceCopy.restSpans!.fill(0);
    expect(isRagdollSave(referenceCopy)).toBe(false);
    expect(isRagdollSave(pose)).toBe(true);
    expect(pose.points).toHaveLength(legacy.points.length);
  });

  it.each(['small', 'stalker', 'giant'])('physically bends every weighted terminal digit on the %s release rig', async variant => {
    const model = await assetRig(`aliens/reclaimed-${variant}-lod.glb`);
    model.position.y = 2; model.rotation.z = 0.7;
    const rig = bindBodyRig(model)!, physics = createRagdoll(rig.seed, undefined, rig.specification());
    expect(physics.attachments).toHaveLength(2);
    for (const attachment of physics.attachments) expect(attachment.physics.points).toHaveLength(10);
    settle(physics, contact(model.position));
    expect(physics.sleeping).toBe(true);
    expect(isRagdollSave(physics.snapshot())).toBe(true);
    rig.apply(physics, model.position);
    for (const attachment of physics.attachments) {
      const { points, radii } = attachment.physics;
      points.forEach((point, i) => expect(point.y + 2 - radii[i]).toBeGreaterThan(-0.025));
      const names = attachment.id.split('|');
      names.forEach((name, i) => {
        if (!name.endsWith('_tip')) return;
        const base = names.indexOf(name.slice(0, -4)), bone = model.getObjectByName(names[base])!;
        const direction = bone.localToWorld(new THREE.Vector3(0, 1, 0)).sub(bone.getWorldPosition(new THREE.Vector3())).normalize();
        expect(direction.dot(points[i].clone().sub(points[base]).normalize())).toBeGreaterThan(0.999);
      });
    }
  });

  it.each(['prompt10-alien-refined-v3.glb', 'breach-stalker.glb', 'breach-giant.glb'])(
    'binds and physically settles the existing %s anatomy with bounded joint lengths', async file => {
      const model = await assetRig(`aliens/${file}`);
      expect(model.getObjectByName('upper_arm.L')).toBeUndefined();
      expect(model.getObjectByName('upper_armL')).toBeDefined();
      const rig = bindBodyRig(model)!;
      expect(rig).toBeDefined();
      const origin = new THREE.Vector3(0, 3, 0), physics = createRagdoll(rig.seed);
      const initial = physics.snapshot();
      physics.step(1 / 30, contact(origin));
      expect(physics.points[3].y).toBeLessThan(initial.points[10]);
      settle(physics, contact(origin));
      expect(physics.sleeping).toBe(true);
      expect(isRagdollSave(physics.snapshot())).toBe(true);
      for (let i = 0; i < physics.points.length; i++) expect(physics.points[i].y + 3).toBeGreaterThanOrEqual(physics.radii[i] - 0.025);
      ragdollLinks.forEach(([a, b], i) => expect(Math.abs(physics.points[a].distanceTo(physics.points[b]) - initial.lengths[i])).toBeLessThan(0.09));
      // The limbs evolve independently; this is not a translated/rotated root.
      expect(physics.points[6].distanceTo(physics.points[12])).not.toBeCloseTo(rig.seed[6].distanceTo(rig.seed[12]), 2);
    });

  it('still binds original unsanitized names on legacy/in-memory alien rigs', async () => {
    const model = await assetRig('aliens/prompt10-alien-refined-v3.glb');
    model.traverse(object => { if (typeof object.userData.name === 'string') object.name = object.userData.name; });
    expect(model.getObjectByName('upper_arm.L')).toBeDefined();
    expect(bindBodyRig(model)?.seed).toHaveLength(16);
  });

  it('uses the same loader-safe alien joint aliases for shoulder limp and restores the original pose', async () => {
    const model = await assetRig('aliens/prompt10-alien-refined-v3.glb');
    model.rotation.set(1.82, 0.18, 0.09);
    const arm = model.getObjectByName('upper_armL')!, before = arm.quaternion.clone();
    poseLimpBody(model);
    expect(arm.quaternion.angleTo(before)).toBeGreaterThan(0.01);
    releaseLimpBody(model);
    expect(arm.quaternion.angleTo(before)).toBeLessThan(1e-6);
  });

  it('does not advertise worker loot during authored loading or before first physical initialization', async () => {
    const f = fixture(), openWorkerLoot = vi.fn();
    const runtime = createBodyRuntime({ ...f.dependencies, openWorkerLoot });
    const actor = new THREE.Group(); actor.position.z = 1;
    actor.userData.authoredAvatar = {};
    const state = { ...newAutonomousNpc(1847, 0, 1), health: 0, inventory: { food: 1, water: 2 } };
    f.scene.add(actor); f.workers.push({ actor, state });
    runtime.sync(0);
    expect(runtime.hint()).toBeUndefined();
    expect(runtime.interact()).toBe(false);
    expect(runtime.carryWorker(state.id)).toBe(false);
    actor.add((await assetRig()).getObjectByName('authored-character')!);
    // The loader has completed, but sync has not created physics yet.
    expect(runtime.hint()).toBeUndefined();
    expect(runtime.interact()).toBe(false);
    for (let frame = 0; frame < 280; frame++) runtime.sync(0, 1 / 30);
    expect(runtime.inspect()[0]).toMatchObject({ authored: true, articulated: true, ragdoll: { sleeping: true } });
    expect(runtime.hint()).toBe('Aino');
    expect(runtime.interact()).toBe(true);
    expect(openWorkerLoot).toHaveBeenCalledExactlyOnceWith(state.id);
    expect(state.inventory).toEqual({ food: 1, water: 2 });
  });

  it.each(['prompt10-alien-refined-v3.glb', 'breach-stalker.glb', 'breach-giant.glb'])(
    'releases the loader-sanitized %s from the actual shoulder into saved articulation', async file => {
      const f = fixture(), model = await assetRig(`aliens/${file}`);
      model.position.z = 1; model.userData.enemyKind = 'alien';
      model.userData.alienVariant = file.includes('stalker') ? 'stalker' : file.includes('giant') ? 'giant' : 'small';
      f.scene.add(model); f.runtime.acceptEnemy(model);
      for (let frame = 0; frame < 280; frame++) f.runtime.sync(0, 1 / 30);
      expect(f.runtime.interact(), JSON.stringify(f.runtime.inspect())).toBe(true);
      expect(f.runtime.carrying).toBe(true);
      f.runtime.sync(0, 0.32);
      const before = bindBodyRig(model)!.seed.map(p => p.add(model.position));
      expect(f.runtime.interact()).toBe(true);
      const dropped = f.runtime.inspect()[0];
      expect(dropped.carried).toBeUndefined();
      expect(dropped).toMatchObject({ authored: true, articulated: true, falling: true });
      expect(dropped.ragdoll!.points).toHaveLength(48);
      before.forEach((point, i) => expect(new THREE.Vector3().fromArray(dropped.ragdoll!.points, i * 3)
        .add(new THREE.Vector3(dropped.x, dropped.y, dropped.z)).distanceTo(point)).toBeLessThan(1e-5));
      expect(isBodyStateList(f.runtime.snapshot())).toBe(true);
    });

  it('drives BOTH human outfit skeletons in a translated scene and restores their transforms', async () => {
    const scene = new THREE.Scene(), model = await assetRig(undefined, 2);
    scene.position.set(-80, -5, 40);
    scene.add(model); model.position.set(82, 8, -39); model.rotation.y = 0.7;
    const rig = bindBodyRig(model)!, physics = createRagdoll(rig.seed);
    const before = model.getObjectByName('lowerarm_l')!.getWorldPosition(new THREE.Vector3());
    settle(physics, contact(model.position));
    rig.apply(physics, model.position);
    const hands: THREE.Object3D[] = [];
    model.traverse(bone => { if (bone.name === 'hand_l') hands.push(bone); });
    expect(hands).toHaveLength(2);
    const desired = scene.localToWorld(physics.points[6].clone().add(model.position));
    hands.forEach(hand => expect(hand.getWorldPosition(new THREE.Vector3()).distanceTo(desired)).toBeLessThan(0.08));
    rig.restore();
    expect(model.getObjectByName('lowerarm_l')!.getWorldPosition(new THREE.Vector3()).distanceTo(before)).toBeLessThan(1e-5);
  });

  it.each([0.9, 1.1])('keeps hand and foot contacts exact with non-uniform height customization %s', async height => {
    const scene = new THREE.Scene(), model = await assetRig();
    scene.add(model); model.position.y = 3; model.scale.y = height;
    const rig = bindBodyRig(model)!, physics = createRagdoll(rig.seed);
    settle(physics, contact(model.position));
    rig.apply(physics, model.position);
    for (const [name, point] of [['hand_l', 6], ['hand_r', 9], ['foot_l', 12], ['foot_r', 15]] as const) {
      const actual = model.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
      const expected = physics.points[point].clone().add(model.position);
      expect(actual.distanceTo(expected)).toBeLessThan(1e-5);
    }
  });

  it('sweeps thin walls and raised floors with sphere-sized vertical extents; unavailable terrain fails closed', () => {
    const pieces: StructuralPiece[] = [
      { id: 'wall', kind: 'wall', x: 0, y: 0, z: 0, rotation: 0, level: 0, open: false },
      { id: 'floor', kind: 'floor', x: 4, y: 2, z: 0, rotation: 0, level: 1, open: false },
    ];
    const collide = bodyWorldContact(new THREE.Vector3(), pieces, [], () => 0, () => true);
    const from = new THREE.Vector3(0, 1, -1), to = new THREE.Vector3(0, 1, 1);
    collide(from, to, 0.1);
    expect(to.z).toBeLessThanOrEqual(-0.18);
    const falling = new THREE.Vector3(4, 1, 0);
    collide(new THREE.Vector3(4, 3, 0), falling, 0.1);
    expect(falling.y).toBeGreaterThanOrEqual(2.28);
    const unknown = bodyWorldContact(new THREE.Vector3(), [], [], () => NaN, () => true);
    unknown(from, falling, 0.1);
    expect(falling.toArray()).toEqual(from.toArray());
  });

  it('keeps sleeping work at zero and wakes explicitly without retaining stale velocity or origin drift', async () => {
    const physics = createRagdoll(bindBodyRig(await assetRig())!.seed);
    settle(physics);
    const query = vi.fn(contact()), saved = physics.snapshot();
    expect(physics.step(100, query)).toBe(false);
    expect(query).not.toHaveBeenCalled();
    expect(physics.snapshot()).toEqual(saved);
    const shift = new THREE.Vector3(2, 1, -3);
    physics.shiftOrigin(shift);
    expect(physics.points[0].x).toBeCloseTo(saved.points[0] - 2);
    physics.wake();
    expect(physics.step(1 / 30, query)).toBe(true);
    expect(query).toHaveBeenCalled();
    const after = physics.snapshot();
    expect(isRagdollSave(after)).toBe(true);
    const restored = createRagdoll(physics.points, after);
    expect(restored.snapshot()).toEqual(after);
  });

  it('preserves downward and along-wall travel while stopping inward swept motion', () => {
    const wall: StructuralPiece = { id: 'slide-wall', kind: 'wall', x: 1, y: 0.18, z: 0,
      rotation: 1, level: 1, open: false };
    const collide = bodyWorldContact(new THREE.Vector3(), [wall], [], () => -3, () => true);
    const from = new THREE.Vector3(0.71999, 1.5, 0), to = new THREE.Vector3(0.8, 1.4, 0.1);
    collide(from, to, 0.2);
    expect(to.x).toBeLessThanOrEqual(0.72);
    expect(to.y).toBeCloseTo(1.4, 8);
    expect(to.z).toBeCloseTo(0.1, 8);
    const floor: StructuralPiece = { ...wall, id: 'slide-floor', kind: 'floor', x: 0, y: 0 };
    const landing = new THREE.Vector3(0.4, 0.1, 0.3);
    bodyWorldContact(new THREE.Vector3(), [floor], [], () => -3, () => true)(
      new THREE.Vector3(0, 0.5, 0), landing, 0.1);
    expect(landing.y).toBeGreaterThanOrEqual(0.28);
    expect(landing.x).toBeCloseTo(0.4);
    expect(landing.z).toBeCloseTo(0.3);
  });

  it('lets a limb keep falling when its horizontal movement meets a natural obstacle', () => {
    const contact = bodyWorldContact(new THREE.Vector3(), [], [], x => x > 0.3 ? 2 : 0,
      (x, _y, _z, radius) => x + radius <= 0.5);
    const from = new THREE.Vector3(0, 2, 0), to = new THREE.Vector3(0.48, 1.7, 0);
    contact(from, to, 0.1);
    expect(to.toArray()).toEqual([0, 1.7, 0]);
  });

  it('does not equate quiet contact-damped motion with verified load-bearing support', async () => {
    const physics = createRagdoll(bindBodyRig(await assetRig())!.seed);
    // Reproduce slow side-response drag without a surface below: a deliberate
    // downward support probe must remain unobstructed, unlike a floor contact.
    const drag = (from: THREE.Vector3, to: THREE.Vector3) => {
      const fall = from.y - to.y;
      if (fall > 0 && fall < 0.002) to.y = from.y - 0.000001;
    };
    for (let i = 0; i < 260; i++) physics.step(1 / 30, drag);
    expect(physics.sleeping).toBe(false);
  });

  it.each(['characters/quaternius/UAL1_Standard.glb', 'aliens/prompt10-alien-refined-v3.glb'])(
    'slides the actual shouldered %s down the wall after the living carrier walks clear', async file => {
      const scene = new THREE.Scene(), player = await assetRig(), model = await assetRig(file);
      player.userData.authoredAvatar = { sawRig: { upper: player.getObjectByName('upperarm_r') } };
      scene.add(player, model);
      player.position.set(-0.45, 0.18, 0);
      placeShoulderedBody(model, player, 1, file.startsWith('aliens/') ? 1 / 1.8 : 1);
      poseLimpBody(model);
      const origin = model.position.clone(), physics = createRagdoll(bindBodyRig(model)!.seed);
      const pieces: StructuralPiece[] = [-2, 0, 2].flatMap(x => [-2, 0, 2].map(z => ({
        id: `${x}:${z}`, kind: 'floor', x, y: 0, z, level: 1, rotation: 0, open: false,
      })));
      pieces.push({ id: 'wall', kind: 'wall', x: -1, y: 0.18, z: 0, level: 1, rotation: 1, open: false });
      let touchedWall = false, maxPenetration = 0;
      for (let frame = 0; frame < 300; frame++) {
        if (frame === 3) player.position.set(2, 0.18, 0);
        physics.step(1 / 30, bodyWorldContact(origin, pieces, [], () => -3, () => true,
          [{ ...player.position, radius: 0.35, height: 1.8 }]));
        if (frame >= 8) for (let i = 0; i < 16; i++) {
          const p = physics.points[i].clone().add(origin), r = physics.radii[i];
          const separation = Math.hypot(Math.max(-1.08 - p.x, 0, p.x + 0.92),
            Math.max(0.18 - p.y, 0, p.y - 2.48), Math.max(-0.98 - p.z, 0, p.z - 0.98)) - r;
          if (Math.abs(separation) < 0.07) touchedWall = true;
          maxPenetration = Math.max(maxPenetration, -separation, 0.18 - (p.y - r));
        }
        if (physics.sleeping) break;
      }
      expect(touchedWall).toBe(true);
      expect(physics.sleeping).toBe(true);
      expect(Math.min(...physics.points.map((p, i) => Math.abs(p.y + origin.y - physics.radii[i] - 0.18))))
        .toBeLessThan(0.07);
      expect(maxPenetration).toBeLessThan(0.08);
    });

  it.each(['characters/quaternius/UAL1_Standard.glb', 'aliens/prompt10-alien-refined-v3.glb'])(
    'releases %s across the first stair riser and platform, not beside the flight', async file => {
      const scene = new THREE.Scene(), player = await assetRig(), model = await assetRig(file);
      player.userData.authoredAvatar = { sawRig: { upper: player.getObjectByName('upperarm_r') } };
      scene.add(player, model);
      const alien = file.startsWith('aliens/');
      player.position.set(alien ? 0 : 0.75, alien ? 0.18 : 0.42, alien ? -1.1 : -0.95);
      const start = player.position.clone(), clear = new THREE.Vector3(start.x + 2, 0.18, start.z);
      placeShoulderedBody(model, player, 1, file.startsWith('aliens/') ? 1 / 1.8 : 1);
      poseLimpBody(model);
      const origin = model.position.clone(), physics = createRagdoll(bindBodyRig(model)!.seed);
      const pieces: StructuralPiece[] = [-2, 0, 2].flatMap(x => [-2, 0, 2].map(z => ({
        id: `${x}:${z}`, kind: 'floor', x, y: 0, z, level: 1, rotation: 0, open: false,
      })));
      pieces.push({ id: 'stairs', kind: 'stairs', x: 0, y: 0.18, z: 0, level: 1, rotation: 0, open: false });
      let stairs = false, floor = false, maxPenetration = 0;
      for (let frame = 0; frame < 300; frame++) {
        player.position.lerpVectors(start, clear, Math.min(1, Math.max(0, (frame - 3) / 30)));
        physics.step(1 / 30, bodyWorldContact(origin, pieces, [], () => -3, () => true,
          [{ ...player.position, radius: 0.35, height: 1.8 }]));
        if (frame >= 8) for (let i = 0; i < 16; i++) {
          const p = physics.points[i].clone().add(origin), r = physics.radii[i];
          if (Math.abs(p.y - r - 0.18) < 0.07) floor = true;
          maxPenetration = Math.max(maxPenetration, 0.18 - (p.y - r));
          for (let step = 0; step < 8; step++) {
            const separation = Math.hypot(Math.max(-0.9 - p.x, 0, p.x - 0.9),
              Math.max(0.18 - p.y, 0, p.y - (0.18 + (step + 1) * 0.3)),
              Math.max(-1 + step * 0.25 - p.z, 0, p.z - (-0.75 + step * 0.25))) - r;
            if (Math.abs(separation) < 0.07) stairs = true;
            maxPenetration = Math.max(maxPenetration, -separation);
          }
        }
        if (physics.sleeping) break;
      }
      expect(stairs).toBe(true);
      expect(floor).toBe(true);
      expect(physics.sleeping).toBe(true);
      expect(maxPenetration).toBeLessThan(0.08);
    });

  it('bounds time debt after a suspended tab, and rejects malformed persisted constraints', async () => {
    const seed = bindBodyRig(await assetRig())!.seed;
    const a = createRagdoll(seed), b = createRagdoll(seed);
    a.step(60, contact()); b.step(1 / 30, contact());
    expect(a.snapshot()).toEqual(b.snapshot());
    const saved = a.snapshot();
    expect(isRagdollSave({ ...saved, points: [NaN] })).toBe(false);
    expect(isRagdollSave({ ...saved, lengths: saved.lengths.map(() => -1) })).toBe(false);
    expect(isRagdollSave({ ...saved, points: saved.points.map(() => 65) })).toBe(false);
    expect(bindBodyRig(new THREE.Group())).toBeUndefined();
  });

  it('does not use the contact-settling timeout to freeze a long free fall in the air', async () => {
    const physics = createRagdoll(bindBodyRig(await assetRig())!.seed);
    const collide = contact(new THREE.Vector3(0, 100, 0));
    for (let i = 0; i < 250; i++) physics.step(1 / 30, collide);
    expect(physics.sleeping).toBe(false);
    const y = physics.points[0].y;
    physics.step(1 / 30, collide);
    expect(physics.points[0].y).toBeLessThan(y);
  });

  it('transfers a human off the shoulder with identical physical landmarks, identity and loot; pose round-trips', async () => {
    const f = fixture(), actor = await assetRig(undefined, 2);
    actor.position.z = 1; f.scene.add(actor);
    const state = { ...newAutonomousNpc(1847, 0, 1), health: 0, inventory: { food: 1, water: 2 } };
    f.workers.push({ actor, state });
    f.runtime.sync(0);
    for (let i = 0; i < 260; i++) f.runtime.sync(0, 1 / 30);
    expect(f.runtime.carryWorker(state.id)).toBe(true);
    f.runtime.sync(0, 0.32);
    const before = bindBodyRig(actor)!.seed.map(p => p.add(actor.position));
    expect(f.runtime.interact()).toBe(true);
    const view = f.runtime.inspect()[0], physical = view.ragdoll!;
    expect(physical).toBeDefined();
    for (let i = 0; i < before.length; i++) {
      const p = new THREE.Vector3().fromArray(physical.points, i * 3).add(new THREE.Vector3(view.x, view.y, view.z));
      expect(p.distanceTo(before[i])).toBeLessThan(1e-5);
    }
    expect(f.runtime.hint()).toBeUndefined(); // Cannot recarry an airborne articulation.
    for (let i = 0; i < 260; i++) f.runtime.sync(0, 1 / 30);
    const saved = JSON.parse(JSON.stringify(f.runtime.snapshot())) as BodyState[];
    expect(saved).toHaveLength(1);
    expect(isBodyStateList(saved)).toBe(true);
    expect(state.inventory).toEqual({ food: 1, water: 2 });
    f.runtime.restore(saved);
    expect(f.runtime.snapshot()[0].ragdoll!.points).toEqual(saved[0].ragdoll!.points);
    saved[0].ragdoll!.points[0] = 50;
    expect(f.runtime.snapshot()[0].ragdoll!.points[0]).not.toBe(50);
    f.runtime.sync(CARCASS_LIFETIME_SECONDS);
    expect(actor.visible).toBe(false);
    expect(f.runtime.snapshot()).toHaveLength(1); // Worker tombstone, not respawn/duplicate.
    expect(state.inventory).toEqual({ food: 1, water: 2 });
  });

  it('limits visible bodies and concurrent physics, and frees owned presentations on distance/reset', async () => {
    const f = fixture();
    for (let i = 0; i < MAX_VISIBLE_BODIES + 3; i++) {
      const model = await assetRig('aliens/prompt10-alien-refined-v3.glb');
      model.userData.enemyKind = 'alien'; model.position.set(5 + i, 3, 0);
      f.scene.add(model); f.runtime.acceptEnemy(model);
    }
    f.runtime.sync(0);
    const before = f.runtime.snapshot();
    f.runtime.sync(0, 1 / 30);
    const after = f.runtime.snapshot();
    expect(f.runtime.inspect().filter(b => b.visible)).toHaveLength(MAX_VISIBLE_BODIES);
    const moved = after.filter((b, i) => b.ragdoll && JSON.stringify(b.ragdoll.points) !== JSON.stringify(before[i].ragdoll?.points));
    expect(moved).toHaveLength(MAX_ACTIVE_RAGDOLLS);
    f.player.position.x = 1000;
    f.runtime.sync(0, 1 / 30);
    expect(f.scene.children).toEqual([f.player]);
    f.runtime.reset();
    expect(f.runtime.snapshot()).toEqual([]);
  });

  it('wakes after supporting floor removal, remains asleep on an unchanged floor, and retains ownership', async () => {
    const f = fixture(), model = await assetRig('aliens/prompt10-alien-refined-v3.glb');
    const floor: StructuralPiece = { id: 'owned-floor', kind: 'floor', x: 5, y: 2, z: 0, rotation: 0,
      open: false, level: 1, owner: 'player' };
    f.structures.push(floor); model.position.set(5, 3, 0); model.userData.enemyKind = 'alien';
    f.scene.add(model); f.runtime.acceptEnemy(model); f.runtime.sync(0);
    for (let i = 0; i < 270; i++) f.runtime.sync(0, 1 / 30);
    const resting = f.runtime.snapshot()[0];
    expect(resting.ragdoll!.sleeping).toBe(true);
    expect(resting.y, JSON.stringify(resting)).toBeGreaterThan(2);
    for (let i = 0; i < 30; i++) f.runtime.sync(0, 1 / 30);
    expect(f.runtime.snapshot()[0]).toEqual(resting);
    expect(f.structures[0]).toEqual(floor);
    f.structures.length = 0;
    for (let i = 0; i < 18; i++) f.runtime.sync(0, 1 / 30);
    expect(f.runtime.snapshot()[0].ragdoll!.sleeping).toBe(false);
    for (let i = 0; i < 270; i++) f.runtime.sync(0, 1 / 30);
    expect(f.runtime.snapshot()[0].y).toBeCloseTo(0, 2);
  });

  it.each([0, 60, -60, 85, -85, 90, -90])('keeps projected contact coherent at latitude %s without enabling staged tangent geometry', async latitude => {
    const origin = geographicToPlanetPosition(latitude, 179.999);
    const model = await assetRig('aliens/breach-stalker.glb');
    const physics = createRagdoll(bindBodyRig(model)!.seed);
    const structures: StructuralPiece[] = [{ id: 'polar-wall', kind: 'wall', x: origin.x, z: origin.z + 0.6,
      y: 0, level: 0, open: false, rotation: 0, owner: 'player' }];
    const before = JSON.stringify(structures);
    settle(physics, bodyWorldContact(new THREE.Vector3(origin.x, 0, origin.z), structures, [], () => 0, () => true));
    expect(physics.sleeping).toBe(true);
    expect(isRagdollSave(physics.snapshot())).toBe(true);
    expect(physics.points.every(p => p.z < 0.6)).toBe(true);
    expect(JSON.stringify(structures)).toBe(before);
  });

  it('reprojects seam copies without altering persisted joint offsets and accepts old body records', async () => {
    const f = fixture(), actor = await assetRig();
    const position = geographicToPlanetPosition(0, 179.999);
    f.player.position.set(position.x, 0, position.z); actor.position.set(position.x, 0, position.z + 1);
    f.scene.add(actor); actor.userData.enemyKind = 'human'; f.runtime.acceptEnemy(actor);
    f.runtime.sync(0);
    const before = f.runtime.snapshot()[0];
    f.player.position.x -= PLANET_WIDTH;
    f.runtime.sync(0);
    const after = f.runtime.snapshot()[0];
    expect(after.ragdoll!.points).toEqual(before.ragdoll!.points);
    expect(after.x - before.x).toBeCloseTo(-PLANET_WIDTH, 4);
    const { ragdoll: _, ...legacy } = before;
    expect(isBodyStateList([legacy])).toBe(true);
    expect(isBodyStateList([{ ...before, carried: true }])).toBe(false);
    expect(isBodyStateList([{ ...before, ragdoll: { ...before.ragdoll, points: [Infinity] } }])).toBe(false);
  });

  it('uses the rendered roof elevation, stair steps, and kinematic player capsule', () => {
    const base: StructuralPiece = { id: 'roof', kind: 'roof', x: 0, z: 0, y: 0, level: 0, open: false, rotation: 0 };
    const collide = bodyWorldContact(new THREE.Vector3(), [base], [], () => 0, () => true);
    const p = new THREE.Vector3(0, 1, 0);
    collide(new THREE.Vector3(0, 3, 0), p, 0.1);
    expect(p.y).toBeCloseTo(2.58, 3);
    const steps = bodyWorldContact(new THREE.Vector3(), [{ ...base, kind: 'stairs' }], [], () => 0, () => true);
    p.set(0, 0.2, 0.5);
    steps(new THREE.Vector3(0, 3, 0.5), p, 0.1);
    expect(p.y).toBeCloseTo(2.2, 3);
    const person = bodyWorldContact(new THREE.Vector3(), [], [], () => 0, () => true,
      [{ x: 0, y: 0, z: 0, radius: 0.35, height: 1.8 }]);
    p.set(0.1, 1, 0);
    person(p.clone(), p, 0.1);
    expect(p.x).toBeCloseTo(0.45);
  });

  it('does not let a living capsule push a corpse sphere through a raised floor', () => {
    const floor: StructuralPiece = { id: 'raised-floor', kind: 'floor', x: 0, y: 2, z: 0,
      level: 1, rotation: 0, open: false };
    const collide = bodyWorldContact(new THREE.Vector3(), [floor], [], () => 0, () => true,
      [{ x: 0, y: 2.18, z: 0, radius: 0.35, height: 1.8 }]);
    const from = new THREE.Vector3(0.1, 2.28, 0), to = from.clone();
    collide(from, to, 0.1);
    expect(to.y).toBeGreaterThanOrEqual(2.28 - 1e-5);
  });

  it('updates decayed skeleton instances with the physical joints, and restores skin culling ownership', async () => {
    const scene = new THREE.Scene(), model = await assetRig('aliens/breach-stalker.glb');
    scene.add(model); model.position.y = 3;
    const bones: THREE.Bone[] = [];
    model.traverse(bone => { if (bone instanceof THREE.Bone) bones.push(bone); });
    const skin = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    model.getObjectByName('authored-alien')!.add(skin); skin.bind(new THREE.Skeleton(bones));
    const rig = bindBodyRig(model)!, physics = createRagdoll(rig.seed);
    expect(skin.frustumCulled).toBe(false);
    const visuals = createCarcassVisuals(scene);
    visuals.update('body:1', model, CARCASS_BONES_SECONDS, 3, true, 0, undefined, true);
    const proxy = model.getObjectByName('carcass-bones-proxy') as THREE.InstancedMesh;
    const before = Array.from(proxy.instanceMatrix.array);
    settle(physics, contact(model.position));
    rig.apply(physics, model.position);
    visuals.poseSkeleton('body:1', model);
    expect(Array.from(proxy.instanceMatrix.array)).not.toEqual(before);
    expect(proxy.visible).toBe(true);
    rig.restore();
    expect(skin.frustumCulled).toBe(true);
    visuals.dispose();
    expect(model.getObjectByName('carcass-bones-proxy')).toBeUndefined();
    skin.skeleton.dispose(); skin.geometry.dispose(); (skin.material as THREE.Material).dispose();
  });
});
