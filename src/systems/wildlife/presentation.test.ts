import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { attachAuthoredAnimal, updateAuthoredAnimal } from '../../authored-animal';
import { geographicToPlanetPosition, movePlanetPosition, planetPositionToGeographic } from '../../planet';
import type { AnimalState } from '../../wildlife';
import { createWildlifePresentation, type WildlifePresentationDependencies } from './presentation';
import { animalCorpseReady } from './corpse-readiness';

vi.mock('../../authored-animal', () => ({
  attachAuthoredAnimal: vi.fn((root: THREE.Group, species: string) => {
    if (species === 'bird') root.userData.authoredAnimal = {};
  }),
  updateAuthoredAnimal: vi.fn(() => false),
  disposeAuthoredAnimal: vi.fn(),
  updateAuthoredAnimalPose: vi.fn(),
  updateAuthoredSnakeTerrain: vi.fn(),
}));

function animal(species: 'snake' | 'bird' | 'sheep', index: number, behavior: AnimalState['behavior'] = 'rest'): AnimalState {
  return { id: `${species}-${index}`, species, x: 0, z: 0, homeX: 0, homeZ: 0,
    heading: 0, health: 1, behavior, decisionTimer: 1, attackTimer: 0, decisions: 0 };
}

function fixture() {
  const scene = new THREE.Scene();
  const live = {
    world: { heightAt: (_x: number, _z: number) => 3 },
    playerGeographic: planetPositionToGeographic(0, 0),
    wildlife: [] as AnimalState[],
    environment: { temperatureC: 22, windMps: 1, weather: 'Clear' as const, season: 'Summer' as const },
  };
  const deps: WildlifePresentationDependencies = {
    scene,
    get world() { return live.world; },
    get playerGeographic() { return live.playerGeographic; },
    get wildlife() { return live.wildlife; },
    set wildlife(value) { live.wildlife = value; },
    get environment() { return live.environment; },
  };
  return { scene, live, presentation: createWildlifePresentation(deps) };
}

beforeEach(() => vi.clearAllMocks());

describe('wildlife presentation', () => {
  it('faces a distant animal along its actual projected course rather than its geographic bearing', () => {
    const { presentation } = fixture();
    const point = geographicToPlanetPosition(-44.67192, -167.02780);
    const heading = 0.78;
    const state = { ...animal('sheep', 0), ...point, heading };
    const next = movePlanetPosition(state, heading * 180 / Math.PI, 1);
    presentation.resetWildlife([state]);
    const yaw = presentation.animalModels.get(state.id)!.rotation.y;
    const dx = next.x - point.x, dz = next.z - point.z;
    expect(Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.hypot(dx, dz)).toBeLessThan(0.00002);
    presentation.dispose();
  });

  it('actively drives an authored quadruped, deep-copies Continue and disposes streamed-out corpse art', () => {
    const attach = (root: THREE.Group) => {
      const visual = new THREE.Group(); visual.name = 'authored-animal'; root.add(visual);
      root.userData.authoredAnimal = {};
      const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
        const node = new THREE.Bone(); node.name = name; node.position.set(x, y, z); parent.add(node); return node;
      };
      const hips = bone('Hips', visual, 0, 1.1, -0.4), spine = bone('Spine', hips, 0, 0.1, 0.4);
      const chest = bone('Chest', spine, 0, 0.1, 0.4), neck1 = bone('Neck1', chest, 0, 0.2, 0.2);
      const neck2 = bone('Neck2', neck1, 0, 0.15, 0.15); bone('Head', neck2, 0, 0.1, 0.15);
      for (const end of ['Front', 'Hind']) for (const [side, sign] of [['L', -1], ['R', 1]] as const) {
        const upper = bone(`${end}_Upper_${side}`, end === 'Front' ? chest : hips, sign * 0.2, -0.1, 0);
        const lower = bone(`${end}_Lower_${side}`, upper, 0, -0.4, 0);
        const cannon = bone(`${end}_Cannon_${side}`, lower, 0, -0.35, 0.03);
        bone(`${end}_Hoof_${side}`, cannon, 0, -0.25, 0.04);
      }
    };
    vi.mocked(attachAuthoredAnimal).mockImplementationOnce(attach);
    const { live, scene, presentation } = fixture();
    presentation.resetWildlife([{ ...animal('sheep', 0), health: 0, carcassAge: 0, carcassFood: 1 }]);
    const model = presentation.animalModels.get('sheep-0')!;
    expect(model.userData.corpsePhysics).toBe('articulated');
    for (let frame = 0; frame < 300; frame++) presentation.updateAnimalModels(frame * 1000 / 30, 1 / 30);
    expect(live.wildlife[0].corpsePhysics!.pose.sleeping).toBe(true);
    expect(animalCorpseReady(live.wildlife[0])).toBe(true);
    expect(live.wildlife[0].corpsePhysics!.pose.points).toHaveLength(66);
    expect(model.rotation.z).toBe(0); // Actual limbs move, not the canned root roll.
    expect(updateAuthoredAnimal).not.toHaveBeenCalled();
    const saved = JSON.parse(JSON.stringify(live.wildlife)) as AnimalState[];
    saved[0].corpsePhysics!.y += 2.4; // Elevated saved anchor, not terrain level.
    vi.mocked(attachAuthoredAnimal).mockImplementationOnce(() => {});
    presentation.resetWildlife(saved);
    expect(live.wildlife[0].corpsePhysics!.pose.sleeping).toBe(true); // Saved pose is preserved.
    expect(animalCorpseReady(live.wildlife[0])).toBe(false); // But NOT harvest readiness.
    const restored = presentation.animalModels.get('sheep-0')!;
    expect(restored).not.toBe(model);
    expect(scene.children).not.toContain(model);
    for (let frame = 0; frame < 10; frame++) presentation.updateAnimalModels(15000 + frame * 33, 1 / 30);
    expect(restored.position.y).toBe(saved[0].corpsePhysics!.y);
    expect(restored.rotation.z).toBe(0);
    expect(restored.userData.corpsePhysics).toBe('awaiting-authored-animal');
    expect(animalCorpseReady(live.wildlife[0])).toBe(false);
    attach(restored); // Delayed real loader handover.
    presentation.updateAnimalModels(16000, 0);
    expect(restored.position.y).toBe(saved[0].corpsePhysics!.y);
    expect(restored.userData.corpsePhysics).toBe('articulated');
    expect(animalCorpseReady(live.wildlife[0])).toBe(false); // Support has yet to settle.
    expect(live.wildlife[0].corpsePhysics!.pose.points).toEqual(saved[0].corpsePhysics!.pose.points);
    saved[0].corpsePhysics!.pose.points[0] += 10;
    expect(live.wildlife[0].corpsePhysics!.pose.points).not.toEqual(saved[0].corpsePhysics!.pose.points);
    live.wildlife[0].carcassAge = 24 * 3600;
    presentation.updateAnimalModels(20000, 1 / 30);
    expect(restored.getObjectByName('carcass-bones-proxy')?.visible).toBe(true);
    live.playerGeographic = planetPositionToGeographic(200, 0);
    presentation.updateAnimalModels(21000, 1 / 30);
    expect(presentation.animalModels.size).toBe(0);
    expect(scene.children).not.toContain(restored);
    expect(live.wildlife).toHaveLength(1);
    expect(live.wildlife[0]).toMatchObject({ id: 'sheep-0', carcassFood: 1 });
    expect(live.wildlife[0].corpsePhysics).toBeDefined();
    expect(animalCorpseReady(live.wildlife[0])).toBe(false);
    presentation.dispose();
  });
  it('copies loaded state and disposes old models when a different save is restored', () => {
    const { scene, live, presentation } = fixture();
    const saved = [animal('snake', 0)];
    presentation.resetWildlife(saved);
    const first = presentation.animalModels.get('snake-0')!;
    const mesh = first.getObjectByName('snake-body');
    expect(mesh).toBeInstanceOf(THREE.Mesh);
    const dispose = vi.spyOn((mesh as THREE.Mesh).geometry, 'dispose');
    expect(live.wildlife).not.toBe(saved);
    expect(live.wildlife[0]).not.toBe(saved[0]);
    expect(first.position.y).toBe(3);
    expect(scene.children).toContain(first);

    presentation.resetWildlife([animal('snake', 1)]);
    expect(dispose).toHaveBeenCalledOnce();
    expect(scene.children).not.toContain(first);
    expect([...presentation.animalModels.keys()]).toEqual(['snake-1']);
    expect(live.wildlife.map(item => item.id)).toEqual(['snake-1']);
  });

  it('uses the current world and removes visuals for animals no longer in live state', () => {
    const { scene, live, presentation } = fixture();
    presentation.resetWildlife([animal('snake', 0)]);
    const model = presentation.animalModels.get('snake-0')!;
    live.world = { heightAt: () => 9 };
    live.wildlife[0].x = 4;
    presentation.updateAnimalModels(0, 0.1);
    expect(model.position.toArray()).toEqual([4, 9, 0]);

    live.wildlife = [];
    presentation.updateAnimalModels(0, 0.1);
    expect(presentation.animalModels.size).toBe(0);
    expect(scene.children).not.toContain(model);
  });

  it('creates newborn visuals dynamically and scales them relative to the species model', () => {
    const { live, presentation } = fixture();
    presentation.resetWildlife([]);
    live.wildlife.push({ ...animal('sheep', 0), health: 3, juvenileAge: 0 });
    presentation.updateAnimalModels(0, 0.1);
    const model = presentation.animalModels.get('sheep-0')!;
    expect(model.scale.x).toBeCloseTo(0.75 * 0.6);
    live.wildlife[0].juvenileAge = 300;
    presentation.updateAnimalModels(1, 0.1);
    expect(model.scale.x).toBeCloseTo(0.75 * 0.8);
    delete live.wildlife[0].juvenileAge;
    presentation.updateAnimalModels(2, 0.1);
    expect(model.scale.x).toBeCloseTo(0.75);
  });

  it('keeps bird flight, speed and animation distance tied to the current state and player', () => {
    const { live, presentation } = fixture();
    presentation.resetWildlife([animal('bird', 0, 'fly')]);
    const model = presentation.animalModels.get('bird-0')!;
    expect(model.userData.flightHeight).toBeCloseTo(2.5);

    live.wildlife[0].x = 2;
    presentation.updateAnimalModels(0, 0.5);
    expect(vi.mocked(updateAuthoredAnimal)).toHaveBeenLastCalledWith(model, 0.5, expect.closeTo(4, 1), 'fly', true, undefined, undefined);
    live.playerGeographic = planetPositionToGeographic(200, 0);
    live.wildlife[0].behavior = 'rest';
    presentation.updateAnimalModels(0, 1);
    expect(model.userData.flightHeight).toBeGreaterThan(0.2);
    expect(model.userData.flightHeight).toBeLessThan(2.5);
    expect(vi.mocked(updateAuthoredAnimal)).toHaveBeenLastCalledWith(model, 1, 0, 'fly', false, undefined, undefined);
    presentation.updateAnimalModels(0, 5);
    expect(vi.mocked(updateAuthoredAnimal)).toHaveBeenLastCalledWith(model, 5, 0, 'rest', false, undefined, undefined);
  });

  it('collapses a restored carcass, shows nearby flies, decays and removes its visual', () => {
    const { scene, live, presentation } = fixture();
    presentation.resetWildlife([{ ...animal('bird', 0), health: 0, carcassAge: 12 * 3600 }]);
    const model = presentation.animalModels.get('bird-0')!;
    expect(model.rotation.z).toBeCloseTo(-Math.PI / 2);
    expect(scene.getObjectByName('carcass-flies')?.visible).toBe(true);
    expect(updateAuthoredAnimal).not.toHaveBeenCalled();
    const initialScale = model.scale.x;
    live.wildlife[0].carcassAge = 24 * 3600;
    presentation.updateAnimalModels(1000, 0.1);
    expect(model.scale.x).toBeLessThan(initialScale);
    live.playerGeographic = planetPositionToGeographic(200, 0);
    presentation.updateAnimalModels(2000, 0.1);
    expect(scene.getObjectByName('carcass-flies')?.visible ?? false).toBe(false);
    live.wildlife = [];
    presentation.updateAnimalModels(3000, 0.1);
    expect(presentation.animalModels.size).toBe(0);
    expect(scene.getObjectByName('carcass-flies')).toBeUndefined();
  });
});
