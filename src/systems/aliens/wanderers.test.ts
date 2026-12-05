// Repository intentionally has no @types/node (other asset checks use this too).
// @ts-ignore Node built-in, available in the Vitest runner.
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { NodeIO } from '@gltf-transform/core';
import { describe, expect, it, vi } from 'vitest';
import { transportBearing } from '../../geography';
import { movePlanetPosition, planetDistanceMeters, planetPositionToGeographic, PLANET_WIDTH, PLANET_HEIGHT } from '../../planet';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { StructuralPiece } from '../../construction';
import { strikeStructure } from '../construction/damage';
import {
  createNightWanderers, createWandererFixture, createWandererView, isWandererSnapshot,
  wandererFootCycle, WANDERER_LIMITS, WANDERER_SPEC,
  type WandererContact, type WandererDependencies, type WandererKind,
} from './wanderers';

function fixture() {
  const live = { day: 20, night: true, player: { x: 0, z: 0 } };
  const contacts: WandererContact<string>[] = [];
  const deps: WandererDependencies<string> = {
    seed: 1847, heightAt: vi.fn(() => 2), player: () => live.player, calendar: () => live,
    presentationReady: () => true,
    spawnClear: vi.fn(() => true), contacts: vi.fn(() => contacts),
    canDamage: vi.fn(c => c.target !== 'valuable-storage'),
    damageStructure: vi.fn(), damageBuilding: vi.fn(), onTerrainFailure: vi.fn(),
  };
  return { live, deps, contacts, sim: createNightWanderers(deps) };
}
function restoreAt(f: ReturnType<typeof fixture>, kind: WandererKind = 'tall-tusked', age = 0, x = 0, z = 0) {
  expect(f.sim.restore(createWandererFixture({ seed: f.deps.seed, kind, day: f.live.day,
    position: { x, z }, heading: 0, age }))).toBe(true);
}
function contact(f: ReturnType<typeof fixture>, target: string, kind: 'building' | 'structure' = 'structure') {
  const p = f.sim.debug().poses[0].feet.find(foot => foot.planted)!;
  return { id: target, kind, target, x: p.x, z: p.z, bottom: p.y, top: p.y + 3, radius: 1 };
}

describe('bounded night mountain wanderers', () => {
  it.each(['tall-tusked', 'broad-backed'] as const)('%s crushing contact damages and ultimately breaks every structural material', kind => {
    const f = fixture();
    restoreAt(f, kind);
    f.sim.update(.1);
    const hit = contact(f, 'template');
    let pieces: StructuralPiece[] = (['wall', 'stoneWall', 'metalDoor'] as const).map(kind => ({
      id: kind, kind, x: hit.x, y: hit.bottom, z: hit.z, level: 0, rotation: 0, open: false,
    }));
    f.contacts.push(...pieces.map(piece => ({ ...hit, id: piece.id, target: piece.id })));
    vi.mocked(f.deps.damageStructure).mockImplementation((id, force) => {
      const piece = pieces.find(piece => piece.id === id);
      if (piece) strikeStructure(pieces, piece, force, () => hit.bottom);
    });
    for (let i = 0; i < 20; i++) f.sim.update(.1);
    expect(pieces.map(piece => [piece.kind, piece.damage])).toEqual([['stoneWall', 40], ['metalDoor', 30]]);
    // Reload both existing optional damage values and wanderer cadence. No
    // special material bypass, new save field, salvage or combat hook needed.
    pieces = JSON.parse(JSON.stringify(pieces)) as StructuralPiece[];
    expect(f.sim.restore(f.sim.snapshot())).toBe(true);
    for (let i = 0; i < 60; i++) f.sim.update(.1);
    expect(pieces).toEqual([]);
    expect(f.deps.damageStructure).toHaveBeenCalledWith('metalDoor', 120);
  });

  it('is optional/legacy safe, spawns only at night, max two distinct original silhouettes', () => {
    const f = fixture();
    expect(f.sim.restore(undefined)).toBe(true);
    f.live.night = false;
    expect(f.sim.update(100)).toEqual([]);
    expect(f.deps.spawnClear).not.toHaveBeenCalled();
    f.live.night = true;
    const poses = f.sim.update(.1);
    expect(poses.map(p => p.state.kind).sort()).toEqual(['broad-backed', 'tall-tusked']);
    expect(f.sim.snapshot().creatures).toHaveLength(2);
    for (const p of poses) {
      expect(planetDistanceMeters(p.state, f.live.player)).toBeGreaterThan(400);
      expect(p.state.id).toBe(`night-wanderer-${p.state.kind}`);
    }
    for (let i = 0; i < 50; i++) f.sim.update(.5);
    expect(f.sim.snapshot().creatures).toHaveLength(2);
    expect(vi.mocked(f.deps.spawnClear).mock.calls.length).toBeLessThanOrEqual(24);
  });

  it('bounds spawn terrain failures once per day, accepts late old-world calendars without historical catch-up', () => {
    const f = fixture();
    f.live.day = 900_000;
    f.deps.heightAt = vi.fn(() => { throw new Error('unloaded'); });
    f.sim.update(.1);
    expect(f.sim.snapshot().creatures).toHaveLength(0);
    const count = vi.mocked(f.deps.heightAt).mock.calls.length;
    for (let i = 0; i < 20; i++) f.sim.update(.1);
    expect(vi.mocked(f.deps.heightAt).mock.calls.length).toBe(count);
    expect(count).toBe(24);
    expect(f.deps.onTerrainFailure).toHaveBeenCalledTimes(2);
    f.live.day++;
    f.sim.update(.1);
    expect(vi.mocked(f.deps.heightAt).mock.calls.length).toBe(48);
  });

  it.each([undefined, NaN, Infinity, -3, 0])('refuses unavailable/water terrain %s without spawning', bad => {
    const f = fixture();
    f.deps.heightAt = () => bad;
    expect(f.sim.update(.1)).toEqual([]);
    expect(f.deps.damageStructure).not.toHaveBeenCalled();
  });

  it('refuses NPC/reservation overlap and unavailable body queries', () => {
    const f = fixture();
    f.deps.spawnClear = vi.fn(() => false);
    expect(f.sim.update(.1)).toEqual([]);
    expect(f.deps.spawnClear).toHaveBeenCalledTimes(24);
    f.live.day++;
    f.deps.spawnClear = () => { throw new Error('bodies unavailable'); };
    expect(() => f.sim.update(.1)).not.toThrow();
    expect(f.sim.snapshot().creatures).toHaveLength(0);
  });

  it('uses identical seeded paths across frame subdivision, snapshots and reload', () => {
    const a = fixture(), b = fixture();
    for (let i = 0; i < 50; i++) a.sim.update(.1);
    for (let i = 0; i < 10; i++) b.sim.update(.5);
    expect(a.sim.snapshot()).toEqual(b.sim.snapshot());
    const c = fixture();
    expect(c.sim.restore(JSON.parse(JSON.stringify(a.sim.snapshot())))).toBe(true);
    a.sim.update(.1); c.sim.update(.1);
    expect(c.sim.snapshot()).toEqual(a.sim.snapshot());
  });

  it('does not stalk a moving player, attack, teleport or change heading based on people', () => {
    const a = fixture(), b = fixture();
    restoreAt(a); restoreAt(b);
    a.live.player = { x: -300, z: 200 };
    b.live.player = { x: 500, z: -100 };
    for (let i = 0; i < 100; i++) { a.sim.update(.5); b.sim.update(.5); }
    expect(a.sim.snapshot()).toEqual(b.sim.snapshot());
    expect(planetDistanceMeters(a.sim.snapshot().creatures[0], { x: 0, z: 0 })).toBeGreaterThan(60);
    expect('damagePlayer' in a.deps).toBe(false);
  });

  it('freezes identities and all simulation/damage by day and beyond near range; no unload catch-up', () => {
    const f = fixture();
    restoreAt(f);
    f.sim.update(.1);
    const saved = f.sim.snapshot();
    f.live.night = false;
    expect(f.sim.update(.5)).toEqual([]);
    expect(f.sim.snapshot()).toEqual(saved);
    f.live.night = true;
    f.live.player = { x: 3000, z: 0 };
    expect(f.sim.update(.5)).toEqual([]);
    expect(f.sim.snapshot()).toEqual(saved);
    f.live.player = { x: 0, z: 0 };
    f.sim.update(3600);
    expect(f.sim.snapshot().creatures[0].age - saved.creatures[0].age).toBeCloseTo(.5);
  });

  it('bounds frame time and rejects invalid dt without spawning or damage', () => {
    const f = fixture();
    for (const dt of [-1, 0, NaN, Infinity]) expect(f.sim.update(dt)).toEqual([]);
    expect(f.sim.snapshot().creatures).toHaveLength(0);
    f.sim.update(1e9);
    expect(f.sim.snapshot().creatures[0].age).toBeCloseTo(.5);
    expect(f.deps.damageBuilding).not.toHaveBeenCalled();
  });

  it('waits stationary without damage while authored art is pending/failed, then resumes when loaded', () => {
    const f = fixture();
    restoreAt(f);
    f.deps.presentationReady = () => false;
    for (let i = 0; i < 10; i++) expect(f.sim.update(.5)[0].moving).toBe(false);
    expect(f.sim.snapshot().creatures[0].age).toBe(0);
    expect(f.deps.contacts).not.toHaveBeenCalled();
    f.deps.presentationReady = () => { throw new Error('unavailable'); };
    expect(() => f.sim.update(.1)).not.toThrow();
    f.deps.presentationReady = () => true;
    expect(f.sim.update(.1)[0].moving).toBe(true);
    expect(f.sim.snapshot().creatures[0].age).toBeCloseTo(.1);
  });

  it('suspends movement/presentation/damage on terrain loss and resumes without replacing IDs', () => {
    const f = fixture();
    restoreAt(f);
    f.sim.update(.1);
    const old = f.sim.snapshot().creatures[0];
    f.deps.heightAt = () => undefined;
    for (let i = 0; i < 200; i++) expect(f.sim.update(.5)).toEqual([]);
    expect(f.deps.onTerrainFailure).toHaveBeenCalled();
    expect(f.sim.snapshot().creatures[0].age).toBe(old.age);
    expect(f.deps.damageBuilding).not.toHaveBeenCalled();
    f.deps.heightAt = () => 2;
    expect(f.sim.update(.1)[0].state.id).toBe(old.id);
  });

  it('refuses cliffs and checks pad footprints, not only body-center terrain', () => {
    const f = fixture();
    f.deps.heightAt = (x, z) => x > 10 && z > 10 ? 60 : 2;
    restoreAt(f);
    expect(f.sim.update(.1)).toEqual([]);
    expect(f.sim.snapshot().creatures[0].age).toBe(0);
  });

  it.each(['tall-tusked', 'broad-backed'] as const)('presents %s feet grounded with terrain-derived body pitch', kind => {
    const f = fixture();
    restoreAt(f, kind, 3);
    f.deps.heightAt = (x, z) => 10 + x * .02 + z * .035;
    const pose = f.sim.update(.1)[0];
    expect(pose).toBeDefined();
    expect(pose.pitch).toBeLessThan(0);
    expect(pose.roll).toBeGreaterThan(0);
    for (const foot of pose.feet.filter(p => p.planted)) expect(foot.y).toBeCloseTo(f.deps.heightAt(foot.x, foot.z)!);
    expect(WANDERER_SPEC[kind].height).toBeGreaterThan(90);
  });

  it('routes foot/weight contact through existing damage callbacks only; never crushes protected stock', () => {
    const f = fixture();
    restoreAt(f);
    f.sim.update(.1);
    f.contacts.push(contact(f, 'wall'), contact(f, 'hut', 'building'), contact(f, 'valuable-storage', 'building'));
    for (let i = 0; i < 20; i++) f.sim.update(.1);
    expect(f.deps.damageStructure).toHaveBeenCalledWith('wall', 120);
    expect(f.deps.damageBuilding).toHaveBeenCalledWith('hut', 120);
    expect(f.deps.damageBuilding).not.toHaveBeenCalledWith('valuable-storage', expect.anything());
    expect(f.contacts[0]).not.toHaveProperty('damage');
    expect(f.deps.contacts).toHaveBeenCalledWith(expect.anything(), expect.any(Number), 32);
  });

  it('ignores low walls beneath the elevated belly, airborne feet, duplicates, distant and malformed candidates', () => {
    const f = fixture();
    restoreAt(f);
    f.sim.update(.1);
    const s = f.sim.snapshot().creatures[0];
    f.contacts.push({ ...contact(f, 'under-belly'), x: s.x, z: s.z },
      { ...contact(f, 'far'), x: 1000, z: 1000 },
      { ...contact(f, 'nan'), radius: NaN },
      { ...contact(f, 'wall'), id: 'one' }, { ...contact(f, 'wall'), id: 'one' });
    for (let i = 0; i < 20; i++) f.sim.update(.1);
    expect(f.deps.damageStructure).toHaveBeenCalledExactlyOnceWith('wall', 120);
  });

  it('limits maliciously oversized query output to 32 targets per creature/2s', () => {
    const f = fixture();
    restoreAt(f);
    f.sim.update(.1);
    f.contacts.push(...Array.from({ length: 100 }, (_, i) => contact(f, `wall-${i}`)));
    for (let i = 0; i < 20; i++) f.sim.update(.1);
    expect(f.deps.damageStructure).toHaveBeenCalledTimes(32);
    for (let i = 0; i < 10; i++) f.sim.update(.1);
    expect(f.deps.damageStructure).toHaveBeenCalledTimes(32);
  });

  it('only damages a tall structure at actual elevated body contact, not a swinging pad', () => {
    const f = fixture();
    restoreAt(f, 'tall-tusked', 21.5);
    const pose = f.sim.update(.1)[0], swing = pose.feet.find(foot => foot.name === 'FL')!;
    expect(swing.planted).toBe(false);
    f.contacts.push({ id: 'swing', kind: 'structure', target: 'swing', x: swing.x, z: swing.z,
      bottom: 2, top: 3, radius: 1 }, { id: 'tower', kind: 'building', target: 'tower',
      x: pose.state.x, z: pose.state.z, bottom: 2, top: 90, radius: 1 });
    restoreAt(f, 'tall-tusked', 21.5);
    f.sim.update(.1);
    expect(f.deps.damageStructure).not.toHaveBeenCalled();
    expect(f.deps.damageBuilding).toHaveBeenCalledExactlyOnceWith('tower', 70);
  });

  it.each([
    { x: PLANET_WIDTH / 2 - .1, z: 0 },
    { x: 100, z: PLANET_HEIGHT / 2 - .1 },
    { x: -100, z: -PLANET_HEIGHT / 2 + .1 },
  ])('preserves canonical metre movement and save validation across seam/pole %o', position => {
    const f = fixture();
    restoreAt(f, 'broad-backed', 0, position.x, position.z);
    f.live.player = position;
    for (let i = 0; i < 10; i++) f.sim.update(.1);
    const saved = f.sim.snapshot();
    expect(isWandererSnapshot(saved)).toBe(true);
    expect(planetDistanceMeters(position, saved.creatures[0])).toBeCloseTo(.9, 2);
    expect(saved.creatures[0].geographic).toMatchObject(planetPositionToGeographic(saved.creatures[0].x, saved.creatures[0].z, f.sim.debug().poses[0].y));
  });

  it('rejects corrupt persistence atomically, mismatched seeds, duplicate IDs and invalid geo', () => {
    const f = fixture();
    restoreAt(f);
    const saved = f.sim.snapshot();
    const invalid = [
      null, {}, { ...saved, version: 2 }, { ...saved, seed: 55 },
      { ...saved, remainder: Infinity }, { ...saved, creatures: [...saved.creatures, ...saved.creatures] },
      { ...saved, creatures: [{ ...saved.creatures[0], age: NaN }] },
      { ...saved, creatures: [{ ...saved.creatures[0], geographic: planetPositionToGeographic(200, 200) }] },
      { ...saved, creatures: [{ ...saved.creatures[0], heading: -1 }] },
      { ...saved, creatures: [{ ...saved.creatures[0], damageIn: 100 }] },
    ];
    for (const bad of invalid) { expect(f.sim.restore(bad)).toBe(false); expect(f.sim.snapshot()).toEqual(saved); }
    expect(Object.isFrozen(saved)).toBe(true);
    expect(Object.isFrozen(saved.creatures[0].geographic)).toBe(true);
    expect(() => { (saved.creatures as unknown[]).push({}); }).toThrow();
    f.sim.reset();
    expect(f.sim.snapshot().creatures).toEqual([]);
  });

  it('offers only a validated narrow fixture builder and frozen debug', () => {
    expect(() => createWandererFixture({ seed: 1, position: { x: 0, z: NaN }, heading: 0, kind: 'tall-tusked' })).toThrow();
    expect(() => createWandererFixture({ seed: 1, position: { x: 0, z: 0 }, heading: 0, age: -1, kind: 'tall-tusked' })).toThrow();
    const f = fixture();
    restoreAt(f);
    f.sim.update(.1);
    expect(f.sim.debug().poses[0].moving).toBe(true);
    expect(Object.isFrozen(f.sim.debug().poses[0].feet[0])).toBe(true);
  });

  it('uses a continuous closed heavy gait and at least three planted feet', () => {
    for (let age = 0; age < 24; age += .07) {
      const feet = [0, .25, .5, .75].map(phase => wandererFootCycle(age, phase, 1.4));
      expect(feet.filter(f => f.planted).length).toBeGreaterThanOrEqual(3);
      expect(feet.every(f => f.lift >= 0 && f.lift <= 5)).toBe(true);
    }
    expect(wandererFootCycle(0, 0, 1.4)).toEqual(wandererFootCycle(24, 0, 1.4));
  });
});

describe('original offline Blender assets and projected renderer', () => {
  it.each(['tall-tusked', 'broad-backed'] as const)('has editable %s source, bounded actual meshes, rig and a long heavy gait', async kind => {
    const bytes = await readFile(`public/assets/aliens/wanderer-${kind}.glb`);
    const doc = await new NodeIO().readBinary(new Uint8Array(bytes));
    const root = doc.getRoot(), skins = root.listSkins();
    expect(bytes.byteLength).toBeLessThan(2_000_000);
    expect(root.listTextures()).toHaveLength(0);
    expect(root.listAnimations().map(a => a.getName())).toEqual(['wander']);
    const inputs = root.listAnimations()[0].listSamplers().map(s => s.getInput()!);
    expect(Math.max(...inputs.map(i => Number(i.getMax([])[0])))).toBeCloseTo(24, 4);
    expect(Math.min(...inputs.map(i => Number(i.getMin([])[0])))).toBe(0);
    expect(root.listMaterials().length).toBeLessThanOrEqual(3);
    expect(skins).toHaveLength(1);
    expect(skins[0].listJoints().length).toBeGreaterThanOrEqual(19);
    const names = skins[0].listJoints().map(j => j.getName());
    for (const foot of ['FL', 'FR', 'RL', 'RR']) {
      for (const part of ['upper', 'lower', 'pad']) expect(names).toContain(`${part}_${foot}`);
    }
    const triangles = root.listMeshes().flatMap(m => m.listPrimitives()).reduce((sum, p) => sum + p.getIndices()!.getCount() / 3, 0);
    expect(triangles).toBeLessThan(22_000);
    expect(triangles).toBeGreaterThan(6_000);
    const blend = await readFile(`art-source/night-wanderer-${kind}.blend`);
    expect(blend.subarray(0, 7).toString()).toBe('BLENDER');
    expect(blend.byteLength).toBeGreaterThan(100_000);
  });

  it('loads actual authored GLB and grounds its rig under a translated/rotated group, then origin-relocates without state mutation', async () => {
    const bytes = await readFile('public/assets/aliens/wanderer-tall-tusked.glb');
    const parse = () => new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '');
    const spy = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(parse);
    const f = fixture();
    const position = { x: PLANET_WIDTH / 2 - 100, z: 20000 };
    f.live.player = position;
    restoreAt(f, 'tall-tusked', 0, position.x, position.z);
    const frame = new PlanetaryRuntimeFrame(position);
    const group = new THREE.Group();
    group.position.set(-1024, 0, 2048);
    group.rotation.y = .3;
    const projection = {
      project(p: { x: number; z: number }, y: number) {
        const q = frame.tangent.toLocal(p);
        return new THREE.Vector3(q.x, y, q.z);
      },
      yaw(p: { x: number; z: number }, heading: number) {
        return transportBearing(planetPositionToGeographic(p.x, p.z), frame.tangent.origin, heading * 180 / Math.PI) * Math.PI / 180;
      },
    };
    const view = createWandererView(group, projection);
    try {
      const poses = f.sim.update(.1);
      const before = f.sim.snapshot();
      view.update(poses);
      await vi.waitFor(() => expect(view.debug()[0].authoredModelLoaded).toBe(true));
      view.update(poses);
      expect(view.debug()[0]).toMatchObject({ authoredModelLoaded: true, failed: false, visible: true, moving: true });
      for (const foot of poses[0].feet) {
        const actual = view.root.getObjectByName(`pad_${foot.name}`)!.getWorldPosition(new THREE.Vector3());
        const target = group.localToWorld(projection.project(foot, foot.y));
        expect(actual.distanceTo(target)).toBeLessThan(.25);
      }
      frame.relocate(movePlanetPosition(position, 90, 200));
      group.position.x -= 1024;
      view.update(poses);
      const visual = view.root.children[0];
      expect(visual.position.distanceTo(projection.project(poses[0].state, poses[0].y))).toBeLessThan(.001);
      expect(f.sim.snapshot()).toEqual(before);
      view.update([]);
      expect(view.debug()[0].visible).toBe(false);
      view.dispose();
      expect(group.children).toHaveLength(0);
    } finally { view.dispose(); spy.mockRestore(); }
  });

  it('fails invisible/offline safely, avoids per-frame request storms, retries explicitly and disposes pending loads', async () => {
    const spy = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockRejectedValue(new Error('offline missing'));
    const f = fixture();
    restoreAt(f);
    const poses = f.sim.update(.1), group = new THREE.Group(), onLoadError = vi.fn();
    const view = createWandererView(group, { project: (p, y) => new THREE.Vector3(p.x, y, p.z), yaw: (_, h) => h }, { onLoadError });
    try {
      view.update(poses);
      await vi.waitFor(() => expect(onLoadError).toHaveBeenCalledOnce());
      for (let i = 0; i < 20; i++) view.update(poses);
      expect(spy).toHaveBeenCalledOnce();
      expect(view.debug()[0]).toMatchObject({ authoredModelLoaded: false, visible: false, failed: true });
      view.retry();
      await vi.waitFor(() => expect(onLoadError).toHaveBeenCalledTimes(2));
      view.dispose(); view.retry(); view.update(poses);
      expect(spy).toHaveBeenCalledTimes(2);
      expect(group.children).toHaveLength(0);
    } finally { view.dispose(); spy.mockRestore(); }
  });

  it('disposes a real asset that finishes loading after view teardown', async () => {
    const bytes = await readFile('public/assets/aliens/wanderer-broad-backed.glb');
    const asset = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '');
    const meshes: THREE.Mesh[] = [];
    asset.scene.traverse(o => { if (o instanceof THREE.Mesh) meshes.push(o); });
    const dispose = vi.spyOn(meshes[0].geometry, 'dispose');
    const texture = new THREE.Texture();
    const disposeTexture = vi.spyOn(texture, 'dispose');
    const material = new THREE.MeshStandardMaterial({ map: texture, normalMap: texture });
    meshes[0].material = material;
    let finish!: (value: typeof asset) => void;
    const spy = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const f = fixture();
    restoreAt(f, 'broad-backed');
    const group = new THREE.Group(), view = createWandererView(group, {
      project: (p, y) => new THREE.Vector3(p.x, y, p.z), yaw: (_, h) => h,
    });
    try {
      view.update(f.sim.update(.1));
      view.dispose();
      finish(asset);
      await vi.waitFor(() => expect(dispose).toHaveBeenCalledOnce());
      expect(disposeTexture).toHaveBeenCalledOnce();
      expect(group.children).toHaveLength(0);
      expect(view.debug().every(d => !d.authoredModelLoaded)).toBe(true);
    } finally { view.dispose(); spy.mockRestore(); dispose.mockRestore(); }
  });
});
