import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateAuthoredAnimal } from '../../authored-animal';
import { planetPositionToGeographic } from '../../planet';
import type { AnimalState } from '../../wildlife';
import { createWildlifePresentation, type WildlifePresentationDependencies } from './presentation';

vi.mock('../../authored-animal', () => ({
  attachAuthoredAnimal: vi.fn((root: THREE.Group, species: string) => {
    if (species === 'bird') root.userData.authoredAnimal = {};
  }),
  updateAuthoredAnimal: vi.fn(() => false),
  disposeAuthoredAnimal: vi.fn(),
  updateAuthoredAnimalPose: vi.fn(),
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
    expect(vi.mocked(updateAuthoredAnimal)).toHaveBeenLastCalledWith(model, 0.5, expect.closeTo(4, 1), 'fly', true);
    live.playerGeographic = planetPositionToGeographic(200, 0);
    live.wildlife[0].behavior = 'rest';
    presentation.updateAnimalModels(0, 1);
    expect(model.userData.flightHeight).toBeGreaterThan(0.2);
    expect(model.userData.flightHeight).toBeLessThan(2.5);
    expect(vi.mocked(updateAuthoredAnimal)).toHaveBeenLastCalledWith(model, 1, 0, 'fly', false);
    presentation.updateAnimalModels(0, 5);
    expect(vi.mocked(updateAuthoredAnimal)).toHaveBeenLastCalledWith(model, 5, 0, 'rest', false);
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
