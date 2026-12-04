import * as THREE from 'three';
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { describe, expect, it, vi } from 'vitest';
import { bindQuadrupedCorpseRig } from './quadruped-corpse-rig';
import { bindAnimalCorpseRig } from './animal-corpse-rig';
import { createRagdoll, isRagdollSave } from './body-ragdoll';
import { bodyWorldContact } from './body-contact';
import { createAnimalCorpseRuntime } from './animal-corpse-runtime';
import { cloneAnimalCorpse, isAnimalCorpsePhysics } from './animal-corpse-state';
import { geographicToPlanetPosition, planetPositionToGeographic } from '../../planet';
import { isWildlifeState, type AnimalState } from '../../wildlife';
import type { StructuralPiece } from '../../construction';
import { createBodyRuntime } from './bodies';
import { advanceCarcasses, CARCASS_LIFETIME_SECONDS, makeCarcass } from './carcass';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
async function modelFrom(file: string) {
  const document = await io.read(`public/assets/animals/${file}.glb`);
  const joints = new Set(document.getRoot().listSkins().flatMap(skin => skin.listJoints()));
  const model = new THREE.Group(), visual = new THREE.Group();
  visual.name = 'authored-animal'; model.add(visual);
  const copy = (node: Node) => {
    const object = joints.has(node) ? new THREE.Bone() : new THREE.Group();
    object.name = node.getName(); object.position.fromArray(node.getTranslation());
    object.quaternion.fromArray(node.getRotation()); object.scale.fromArray(node.getScale());
    node.listChildren().forEach(child => object.add(copy(child)));
    return object;
  };
  document.getRoot().listScenes()[0].listChildren().forEach(node => visual.add(copy(node)));
  return model;
}

describe('active quadruped corpse anatomy and articulation', () => {
  it('preserves a supported saved cow with a fresh upright source, but wakes if its support is absent', async () => {
    const model = await modelFrom('dairy-cow-lod'); model.position.y = 3; model.rotation.z = 0.3;
    const rig = bindQuadrupedCorpseRig(model)!, physics = createRagdoll(rig.sample(), undefined, rig.specification());
    const contact = bodyWorldContact(model.position, [], [], () => 0, () => true);
    for (let frame = 0; frame < 300; frame++) physics.step(1 / 30, contact);
    expect(physics.sleeping).toBe(true);
    const saved = physics.snapshot(), fresh = await modelFrom('dairy-cow-lod'); fresh.position.y = 3;
    const rebound = bindQuadrupedCorpseRig(fresh)!;
    const restored = createRagdoll(rebound.sample(), saved, rebound.specification());
    restored.revalidate(contact);
    expect(restored.sleeping).toBe(true);
    for (let frame = 0; frame < 300; frame++) restored.step(1 / 30, contact);
    expect(restored.sleeping).toBe(true);
    expect(Math.max(...restored.points.map((point, i) => point.distanceTo(physics.points[i])))).toBeLessThan(0.18);
    restored.revalidate(() => {});
    expect(restored.sleeping).toBe(false);
  });

  it.each([['bird', 'hooded-crow-lod'], ['snake', 'reed-snake-lod']] as const)(
    'physically settles and restores the actual %s chain without forcing a quadruped topology', async (species, file) => {
      const model = await modelFrom(file); model.position.y = 2; model.rotation.z = 0.35;
      const rig = bindAnimalCorpseRig(model, species)!;
      expect(rig).toBeDefined();
      expect(rig.version).toBe(2);
      const original = rig.sample(), spec = rig.specification(), physics = createRagdoll(original, undefined, spec);
      const collide = bodyWorldContact(model.position, [], [], () => 0, () => true);
      for (let frame = 0; frame < 300; frame++) physics.step(1 / 30, collide);
      expect(physics.sleeping).toBe(true);
      physics.points.forEach((point, i) => expect(point.y + 2 - physics.radii[i]).toBeGreaterThan(-0.035));
      const saved = { version: 2 as const, topology: species, y: 2, rig: rig.signature, pose: physics.snapshot() };
      expect(isAnimalCorpsePhysics(saved)).toBe(true);
      expect(isRagdollSave(saved.pose)).toBe(false);
      expect(isAnimalCorpsePhysics({ ...saved, topology: species === 'bird' ? 'snake' : 'bird' })).toBe(false);
      rig.apply(physics, model.position);
      rig.sample().forEach((point, i) => expect(point.distanceTo(physics.points[i])).toBeLessThan(1e-5));
      const restored = createRagdoll(rig.sample(), saved.pose, spec);
      expect(restored.snapshot()).toEqual(saved.pose);
      const animal: AnimalState = { id: `${species}-0`, species, x: 0, z: 0, homeX: 0, homeZ: 0, heading: 0,
        health: 0, carcassAge: 0, behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0, corpsePhysics: saved };
      expect(isWildlifeState([animal])).toBe(true);
      rig.restore();
      rig.sample().forEach((point, i) => expect(point.distanceTo(original[i])).toBeLessThan(1e-5));
    });

  it('migrates the exact old rigid-torso quadruped constraints without moving an existing corpse or losing its food', async () => {
    const model = await modelFrom('bay-horse'); model.position.y = 2;
    const rig = bindQuadrupedCorpseRig(model)!, points = rig.sample();
    const rigid = [...new Set([...rig.chains.torso,
      ...[rig.chains.frontLeft, rig.chains.frontRight, rig.chains.hindLeft, rig.chains.hindRight].map(chain => chain[1])])];
    const links: Array<readonly [number, number]> = rig.links.map(({ a, b }) => [a, b]);
    rigid.forEach((a, i) => rigid.slice(i + 1).forEach(b => {
      if (!links.some(([x, y]) => x === a && y === b || x === b && y === a)) links.push([a, b]);
    }));
    const old = { version: 1 as const, y: 2, rig: rig.signature,
      pose: { points: points.flatMap(point => point.toArray()), lengths: links.map(([a, b]) => points[a].distanceTo(points[b])), sleeping: true } };
    expect(isAnimalCorpsePhysics(old)).toBe(true);
    const animal: AnimalState = { id: 'horse-0', species: 'horse', x: 0, z: 0, homeX: 0, homeZ: 0, heading: 0,
      health: 0, carcassAge: 0, behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0, corpsePhysics: old, carcassFood: 0.5 };
    const runtime = createAnimalCorpseRuntime({ contacts: origin => bodyWorldContact(origin, [], [], () => 0, () => true) });
    runtime.prepare([animal], planetPositionToGeographic(0, 0)); runtime.update(animal, model, 0);
    expect(animal.corpsePhysics!.pose.profile).toBe('quadruped-v2');
    expect(animal.corpsePhysics!.pose.points).toEqual(old.pose.points);
    expect(animal.carcassFood).toBe(0.5);
    expect(isWildlifeState([animal])).toBe(true);
    runtime.dispose();
  });

  it.each(['dairy-cow', 'bay-horse', 'gray-wolf', 'red-fox', 'roe-deer', 'grizzly-bear', 'sheep', 'moose', 'reindeer', 'red-squirrel'])(
    'preserves the actual %s neck and all four multi-segment limbs without mutating its pose', async file => {
      const model = await modelFrom(file);
      const pose = () => {
        const values: unknown[] = [];
        model.traverse(object => values.push([object.uuid, object.parent?.uuid, object.name,
          object.position.toArray(), object.quaternion.toArray(), object.scale.toArray(), object.visible, object.frustumCulled]));
        return values;
      };
      const before = pose();
      const binding = bindQuadrupedCorpseRig(model)!;
      expect(binding).toBeDefined();
      expect(binding.bones.length).toBeGreaterThan(16);
      expect(binding.bones.length).toBeLessThanOrEqual(32);
      expect(binding.links).toHaveLength(binding.bones.length - 1);
      const { frontLeft, frontRight, hindLeft, hindRight, neck } = binding.chains;
      expect(neck.length).toBeGreaterThanOrEqual(4);
      for (const chain of [frontLeft, frontRight, hindLeft, hindRight]) {
        expect(chain.length).toBeGreaterThanOrEqual(5);
        const names = chain.map(i => binding.bones[i].name.toLowerCase());
        expect(names.some(name => /cannon|pastern/.test(name))).toBe(true);
        expect(names.at(-1)).toMatch(/hoof|paw/);
        for (let i = 1; i < chain.length; i++) expect(binding.bones[chain[i]].parent).toBe(binding.bones[chain[i - 1]]);
      }
      expect(binding.links.every(link => link.length > 0 && Number.isFinite(link.length))).toBe(true);
      expect(pose()).toEqual(before); // Matrix-cache refresh is allowed; actual pose/ownership mutations are not.
      // This guard is important: rig availability is NOT permission to reuse
      // human mass, radii, joint limits, or persisted 48-coordinate corpse data.
      expect(() => createRagdoll(binding.sample())).toThrow('Incomplete corpse rig');
    });

  it('samples in the active model-parent frame across scene rebasing and growth scale', async () => {
    const scene = new THREE.Scene(), model = await modelFrom('bay-horse');
    scene.position.set(-80, -5, 40);
    scene.add(model); model.position.set(82, 8, -39); model.rotation.y = 0.7;
    const binding = bindQuadrupedCorpseRig(model)!;
    const original = binding.sample();
    scene.position.set(10, -20, 100);
    binding.sample().forEach((p, i) => expect(p.distanceTo(original[i])).toBeLessThan(1e-6));
    model.scale.setScalar(0.5);
    binding.sample().forEach((p, i) => expect(p.distanceTo(original[i].clone().multiplyScalar(0.5))).toBeLessThan(1e-6));
  });

  it.each(['hooded-crow'])('rejects %s instead of pretending it has the quadruped hoof/paw topology', async file => {
    expect(bindQuadrupedCorpseRig(await modelFrom(file))).toBeUndefined();
  });

  it('rejects procedural/unloaded and ambiguous rigs without adding synthetic bones', async () => {
    expect(bindQuadrupedCorpseRig(new THREE.Group())).toBeUndefined();
    const model = await modelFrom('dairy-cow');
    const duplicate = new THREE.Bone(); duplicate.name = 'hips';
    model.getObjectByName('authored-animal')!.add(duplicate);
    expect(bindQuadrupedCorpseRig(model)).toBeUndefined();
  });

  it.each(['dairy-cow', 'bay-horse', 'gray-wolf', 'red-fox', 'roe-deer', 'grizzly-bear', 'sheep', 'moose', 'reindeer', 'red-squirrel', 'mountain-hare'])(
    'settles a real %s articulated skeleton, retaining cannon/pastern/neck constraints', async file => {
      const model = await modelFrom(file); model.position.y = 3; model.rotation.z = 0.3;
      const binding = bindQuadrupedCorpseRig(model)!;
      expect(binding).toBeDefined();
      const seed = binding.sample(), spec = binding.specification();
      const physics = createRagdoll(seed, undefined, spec);
      const contact = bodyWorldContact(model.position, [], [], () => 0, () => true);
      for (let frame = 0; frame < 280; frame++) physics.step(1 / 30, contact);
      expect(physics.sleeping).toBe(true);
      const saved = { version: 1 as const, y: 3, rig: binding.signature, pose: physics.snapshot() };
      expect(isAnimalCorpsePhysics(saved)).toBe(true);
      expect(isRagdollSave(saved.pose)).toBe(false); // Never accepted as human topology.
      for (const [i, p] of physics.points.entries()) expect(p.y + 3 - physics.radii[i]).toBeGreaterThan(-0.035);
      for (const attachment of physics.attachments) attachment.physics.points.forEach((point, i) =>
        expect(point.y + 3 - attachment.physics.radii[i]).toBeGreaterThan(-0.035));
      for (const [i, [a, b]] of spec.links.entries()) {
        expect(Math.abs(physics.points[a].distanceTo(physics.points[b]) - saved.pose.lengths[i])).toBeLessThan(0.12);
      }
      const terminal = binding.chains.frontLeft.at(-1)!;
      expect(physics.points[terminal].clone().sub(physics.points[0]).distanceTo(seed[terminal].clone().sub(seed[0]))).toBeGreaterThan(0.015);
      binding.apply(physics, model.position);
      binding.sample().forEach((p, i) => expect(p.distanceTo(physics.points[i])).toBeLessThan(1e-5));
    });

  it.each(['floor', 'stairs', 'wall'] as const)('uses actual %s contacts and wakes after support removal', async surface => {
    const model = await modelFrom('dairy-cow'); model.position.y = 3.5; model.rotation.z = 0.35;
    const animal: AnimalState = { id: 'cow-0', species: 'cow', x: 0, z: 0, homeX: 0, homeZ: 0, heading: 0,
      health: 0, carcassAge: 0, behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0 };
    const floors: StructuralPiece[] = [-4, -2, 0, 2, 4].flatMap(x => [-4, -2, 0, 2, 4].map(z => ({
      id: `floor:${x}:${z}`, kind: 'floor', x, z, y: 2, level: 1, rotation: 0, owner: 'player', open: false,
    })));
    let pieces = [...floors];
    if (surface === 'stairs') pieces.push({ id: 'stairs', kind: 'stairs', x: 0, z: 0, y: 2.18, level: 1, rotation: 0, owner: 'player', open: false });
    if (surface === 'wall') pieces.push({ id: 'wall', kind: 'wall', x: -0.55, z: 0, y: 2.18, level: 1, rotation: 1, owner: 'player', open: false });
    const radii = bindQuadrupedCorpseRig(model)!.specification().radii;
    let touched = false, maxPenetration = 0, frames = 0;
    const bounds = surface === 'floor'
      ? [{ min: [-0.98, 2, -0.98], max: [0.98, 2.18, 0.98] }]
      : surface === 'wall' ? [{ min: [-0.63, 2.18, -1], max: [-0.47, 4.48, 1] }]
        : Array.from({ length: 8 }, (_, i) => ({ min: [-0.9, 2.18, -1 + i * 0.25], max: [0.9, 2.18 + (i + 1) * 0.3, -0.75 + i * 0.25] }));
    const runtime = createAnimalCorpseRuntime({ contacts: origin => bodyWorldContact(origin, pieces, [], () => 0, () => true) });
    const tick = () => {
      runtime.prepare([animal], planetPositionToGeographic(0, 0));
      expect(runtime.update(animal, model, 1 / 30)).toBe(true);
      runtime.pose(animal.id);
      if (++frames > 8 && pieces.length) {
        const saved = animal.corpsePhysics!;
        for (let i = 0; i < radii.length; i++) {
          const point = [animal.x + saved.pose.points[i * 3], saved.y + saved.pose.points[i * 3 + 1], animal.z + saved.pose.points[i * 3 + 2]];
          for (const box of bounds) {
            const separation = Math.hypot(...point.map((n, axis) => Math.max(box.min[axis] - n, 0, n - box.max[axis]))) - radii[i];
            touched ||= Math.abs(separation) < 0.05;
            maxPenetration = Math.max(maxPenetration, -separation);
          }
        }
      }
    };
    for (let i = 0; i < 280; i++) tick();
    expect(animal.corpsePhysics!.pose.sleeping).toBe(true);
    expect(touched).toBe(true);
    expect(maxPenetration).toBeLessThan(0.06);
    const binding = bindQuadrupedCorpseRig(model)!;
    const points = binding.sample();
    expect(Math.min(...points.map(p => p.y + model.position.y))).toBeGreaterThan(2.15);
    const before = model.position.y;
    pieces = []; // Actual supporting structure disappears; no artificial wake call.
    for (let i = 0; i < 350; i++) tick();
    expect(animal.corpsePhysics!.pose.sleeping).toBe(true);
    expect(model.position.y).toBeLessThan(before - 1);
    expect(animal.id).toBe('cow-0');
    expect(animal.carcassAge).toBe(0);
    runtime.dispose();
  });

  it('lets an initially upright dead cow buckle under gravity instead of freezing a standing pose', async () => {
    const model = await modelFrom('dairy-cow'); model.position.y = 2;
    const rig = bindQuadrupedCorpseRig(model)!, physics = createRagdoll(rig.sample(), undefined, rig.specification());
    const contact = bodyWorldContact(model.position, [], [], () => 0, () => true);
    for (let frame = 0; frame < 300; frame++) physics.step(1 / 30, contact);
    expect(physics.sleeping).toBe(true);
    expect(physics.points[0].y + model.position.y).toBeLessThan(0.65);
  });

  it('retains the same elevated carcass and remaining food through Continue, full Pack and exactly one harvest', async () => {
    const scene = new THREE.Scene(), model = await modelFrom('roe-deer'); scene.add(model);
    model.position.y = 4;
    let animals: AnimalState[] = [{ id: 'deer-7', species: 'deer', x: 0, z: 0, homeX: 0, homeZ: 0, heading: 0,
      health: 0, carcassAge: 0, carcassFood: 2.4, behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0 }];
    const floor: StructuralPiece = { id: 'owned-floor', kind: 'floor', x: 0, y: 2, z: 0, rotation: 0, level: 1, open: false, owner: 'player' };
    const contacts = (origin: THREE.Vector3) => bodyWorldContact(origin, [floor], [], () => 0, () => true);
    let physics = createAnimalCorpseRuntime({ contacts });
    const tick = (dt = 1 / 30) => { physics.prepare(animals, planetPositionToGeographic(0, 0)); physics.update(animals[0], model, dt); physics.pose(animals[0].id); };
    for (let frame = 0; frame < 300; frame++) tick();
    expect(animals[0].corpsePhysics!.pose.sleeping).toBe(true);
    const saved = JSON.parse(JSON.stringify(animals)) as AnimalState[];
    expect(isWildlifeState(saved)).toBe(true);
    physics.dispose();
    animals = saved.map(a => ({ ...a, corpsePhysics: cloneAnimalCorpse(a.corpsePhysics!) }));
    physics = createAnimalCorpseRuntime({ contacts });
    model.position.set(animals[0].x, animals[0].corpsePhysics!.y, animals[0].z); tick(0);
    const player = new THREE.Group(); player.position.set(animals[0].x, 2.18, animals[0].z);
    scene.add(player);
    let room = 0;
    const addFood = vi.fn(), toast = vi.fn();
    const handling = createBodyRuntime({ scene, player, structures: [floor], buildings: [],
      get animals() { return animals; }, workerEntries: () => [], heightAt: () => 0, siteClear: () => true,
      handsAvailable: () => true, packRoom: () => room, addFood, toast, changed: () => {} });
    expect(handling.hint()).toBeUndefined(); // Restored support must be revalidated first.
    for (let frame = 0; frame < 280; frame++) tick();
    player.position.x = animals[0].x; player.position.z = animals[0].z;
    expect(handling.hint()).toBe('Harvest carcass'); // Uses physical altitude, not terrain two metres below.
    expect(handling.interact()).toBe(true);
    expect(toast).toHaveBeenLastCalledWith('Pack is full');
    expect(addFood).not.toHaveBeenCalled(); expect(animals).toHaveLength(1);
    const pose = animals[0].corpsePhysics;
    makeCarcass(animals[0]);
    expect(animals[0].corpsePhysics).toBe(pose);
    expect(animals[0].carcassFood).toBe(2.4);
    room = 2; expect(handling.interact()).toBe(true);
    expect(addFood).toHaveBeenCalledExactlyOnceWith(2);
    expect(animals).toHaveLength(0);
    expect(handling.interact()).toBe(false);
    physics.remove('deer-7'); expect(physics.pose('deer-7')).toBe(false);
    expect(saved[0]).toMatchObject({ id: 'deer-7', carcassFood: 2.4, carcassAge: 0 });
    animals.push({ ...saved[0], carcassAge: CARCASS_LIFETIME_SECONDS - 1 });
    advanceCarcasses(animals, 1);
    expect(animals).toHaveLength(0);
    physics.dispose(); handling.reset();
  });

  it.each([[0, 0], [60, 179], [-60, 179], [85, 179], [-85, 179], [90, 179], [-90, 179], [0, 180]])(
    'preserves a scaled corpse pose and ownership through Continue at latitude %s longitude %s', async (latitude, longitude) => {
      const center = geographicToPlanetPosition(latitude, longitude);
      const scene = new THREE.Scene(), model = await modelFrom('bay-horse');
      scene.position.set(-center.x, -5, -center.z); scene.add(model);
      model.position.set(center.x, 3, center.z); model.scale.set(0.6, 0.72, 0.54); model.rotation.y = 0.7;
      const animal: AnimalState = { id: 'horse-0', species: 'horse', ...center, homeX: center.x, homeZ: center.z, heading: 0.7,
        health: 0, carcassAge: 17, carcassFood: 0.8, horseOwner: 'local-player', horseTrust: 1,
        behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0 };
      const make = () => createAnimalCorpseRuntime({ contacts: origin => bodyWorldContact(origin, [], [], () => 0, () => true) });
      const runtime = make();
      runtime.prepare([animal], planetPositionToGeographic(center.x, center.z));
      runtime.update(animal, model, 1 / 30); runtime.pose(animal.id);
      const saved = JSON.parse(JSON.stringify(animal)) as AnimalState;
      expect(isWildlifeState([saved])).toBe(true);
      expect(isAnimalCorpsePhysics(saved.corpsePhysics)).toBe(true);
      runtime.dispose();
      const reloaded = { ...saved, corpsePhysics: cloneAnimalCorpse(saved.corpsePhysics!) };
      const restored = make();
      model.position.set(reloaded.x, reloaded.corpsePhysics.y, reloaded.z);
      restored.prepare([reloaded], planetPositionToGeographic(reloaded.x, reloaded.z));
      restored.update(reloaded, model, 0); restored.pose(reloaded.id);
      expect(reloaded.corpsePhysics.pose.points).toEqual(saved.corpsePhysics!.pose.points);
      expect(reloaded.corpsePhysics.pose.points).not.toBe(saved.corpsePhysics!.pose.points);
      expect(reloaded).toMatchObject({ id: saved.id, health: 0, carcassAge: 17, carcassFood: 0.8, horseOwner: 'local-player' });
      const rig = bindQuadrupedCorpseRig(model)!;
      const points = rig.sample();
      points.forEach((p, i) => expect(p.distanceTo(new THREE.Vector3().fromArray(reloaded.corpsePhysics.pose.points, i * 3))).toBeLessThan(1e-5));
      scene.position.add(new THREE.Vector3(100, 8, -200));
      restored.pose(reloaded.id);
      rig.sample().forEach((p, i) => expect(p.distanceTo(points[i])).toBeLessThan(1e-5));
      restored.dispose();
    });

  it('rejects corrupt, living and unsupported-species saved physics while retaining legacy carcasses', async () => {
    const model = await modelFrom('sheep'), rig = bindQuadrupedCorpseRig(model)!;
    const pose = createRagdoll(rig.sample(), undefined, rig.specification()).snapshot();
    const state: AnimalState = { id: 'sheep-0', species: 'sheep', x: 0, z: 0, homeX: 0, homeZ: 0, heading: 0,
      health: 0, carcassAge: 0, behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0 };
    expect(isWildlifeState([state])).toBe(true);
    state.corpsePhysics = { version: 1, rig: rig.signature, pose, y: 0 };
    expect(isWildlifeState([state])).toBe(true);
    expect(isWildlifeState([{ ...state, health: 1, carcassAge: undefined }])).toBe(false);
    expect(isWildlifeState([{ ...state, id: 'bird-0', species: 'bird' }])).toBe(false);
    expect(isWildlifeState([{ ...state, id: 'snake-0', species: 'snake' }])).toBe(false);
    const invalid = cloneAnimalCorpse(state.corpsePhysics); invalid.pose.points[0] = NaN;
    expect(isAnimalCorpsePhysics(invalid)).toBe(false);
    invalid.pose.points[0] = 0; invalid.pose.lengths.pop();
    expect(isAnimalCorpsePhysics(invalid)).toBe(false);
    // Generic shape validation is deliberately followed by exact asset-topology
    // validation at binding; malformed constraints can never reach the solver.
    expect(() => createRagdoll(rig.sample(), invalid.pose, rig.specification())).toThrow('Invalid corpse constraints');
  });
});
