import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createAnimal, disposeAnimal } from '../../animal-assets';
import { geographicDistanceMeters } from '../../geography';
import { movePlanetPosition, planetPositionToGeographic } from '../../planet';
import { createWildlife, inHabitat, isWildlifeState, updateWildlife, wildlifeMovementSpeed, type AnimalState } from '../../wildlife';
import { createWildlifeCollision, type CollisionBody, type CollisionObstacle } from '../../wildlife-collision';
import { biomeAt, safeSpawn } from '../../world';
import { createCowCoatMaterial, cowCoatFragmentShader } from './cow-coat';
import { animalMaturitySeconds, updateWildlifeReproduction } from './life-cycle';
import { updateQuadrupedTerrainPose } from './terrain-posture';

function horse(index = 0, x = 0, z = 0): AnimalState {
  return { id: `horse-${index}`, species: 'horse', x, z, homeX: x, homeZ: z, health: 5, heading: 0,
    behavior: 'wander', decisionTimer: 10, attackTimer: 0, decisions: 0 };
}
const person: CollisionBody = { id: 'player', pose: { position: { x: 30, z: 30 }, bottomY: 1 }, radius: 0.3, height: 1.8 };

describe('horse in normal bounded wildlife', () => {
  it('spawns two stable horses in grass habitat and does not invalidate horse-free older saves', () => {
    const animals = createWildlife(1847, safeSpawn(1847)!);
    const horses = animals.filter(subject => subject.species === 'horse');
    expect(horses.map(subject => subject.id)).toEqual(['horse-0', 'horse-1']);
    expect(horses.every(subject => subject.health === 5 && inHabitat('horse', biomeAt(subject.x, subject.z, 1847)))).toBe(true);
    expect(isWildlifeState(animals)).toBe(true);
    const legacy = animals.filter(subject => subject.species !== 'horse');
    const restored: unknown = JSON.parse(JSON.stringify(legacy));
    expect(isWildlifeState(restored)).toBe(true);
    expect(horses).toEqual(createWildlife(1847, safeSpawn(1847)!).filter(subject => subject.species === 'horse'));
    for (const biome of ['ocean', 'snow', 'desert', 'beach', 'rock', 'forest'] as const) expect(inHabitat('horse', biome)).toBe(false);
    expect(animals.length).toBeLessThanOrEqual(40);
  });

  it('walks at a real walk speed, flees into gallop, sleeps at home and leaves a stable carcass', () => {
    const subject = horse();
    const animals = [subject];
    updateWildlife(animals, 0.2, 1847, { x: 30, z: 30 }, () => 1, () => {}, undefined, undefined, undefined, 720);
    expect(subject.z).toBeCloseTo(0.3, 3);
    expect(wildlifeMovementSpeed('horse', 'wander')).toBe(1.5);
    expect(wildlifeMovementSpeed('horse', 'wander', true)).toBe(3.5);
    expect(wildlifeMovementSpeed('horse', 'flee')).toBe(7);
    const before = planetPositionToGeographic(subject.x, subject.z);
    updateWildlife(animals, 0.2, 1847, { x: 0, z: 3 }, () => 1, () => { throw new Error('horse must not attack'); });
    expect(subject.behavior).toBe('flee');
    expect(geographicDistanceMeters(before, subject.geographic!)).toBeCloseTo(1.4, 3);
    // Let the actual escape expire and the horse walk home; do not teleport an
    // alarmed horse into an immediate sleep pose.
    for (let tick = 0; tick < 200 && subject.activity !== 'sleep'; tick++) {
      updateWildlife(animals, 0.1, 1847, { x: 30, z: 30 }, () => 1, () => {}, undefined, undefined, undefined, 0);
    }
    expect(subject.activity).toBe('sleep');
    expect(Math.hypot(subject.x - subject.homeX, subject.z - subject.homeZ)).toBeLessThan(0.71);
    subject.health = 0; subject.carcassAge = 20; delete subject.activity;
    expect(isWildlifeState(JSON.parse(JSON.stringify(animals)))).toBe(true);
    expect(isWildlifeState([{ ...subject, health: 6, carcassAge: undefined }])).toBe(false);
  });

  it('uses the licensed horse scale and an explicitly labelled recognizable loading fallback', () => {
    const model = createAnimal('horse', 0);
    const dimensions = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    expect(model.userData.wildlifeArtFallback).toBe(true);
    expect(model.scale.toArray()).toEqual([1, 1, 1]);
    expect(dimensions.y).toBeGreaterThan(2);
    expect(dimensions.y).toBeLessThan(2.5);
    expect(dimensions.z).toBeGreaterThan(2.3);
    expect(model.getObjectByName('horse-fallback-mane')).toBeDefined();
    expect(model.getObjectByName('horse-leg-1-front')).toBeDefined();
    disposeAnimal(model);
  });

  it('checks horse growth bounds and produces at most one healthy young without taming or riding state', () => {
    const mother = { ...horse(), breedingProgress: 1799 };
    const father = horse(1, 3);
    const animals = [mother, father];
    expect(updateWildlifeReproduction(animals, 1, {
      environment: { season: 'Spring', weather: 'Clear', windMps: 1, temperatureC: 20 },
      heightAt: () => 1, canOccupy: () => true, suitableHabitat: species => inHabitat(species, 'grass'),
    })).toBe(true);
    expect(animals).toHaveLength(3);
    expect(animals[2]).toMatchObject({ species: 'horse', health: 5, juvenileAge: 0 });
    expect(isWildlifeState(animals)).toBe(true);
    expect(isWildlifeState([{ ...horse(), juvenileAge: animalMaturitySeconds('horse') }])).toBe(false);
    expect(Object.keys(animals[2])).not.toContain('owner');
    expect(Object.keys(animals[2])).not.toContain('tamed');
  });
});

describe('horse profile through the actual shared collision solver', () => {
  function fixture(obstacles: readonly CollisionObstacle[] = []) {
    const subject = horse();
    const animals = [subject];
    const collision = createWildlifeCollision({
      animals: () => animals, player: () => ({ body: person, driving: false }), rover: () => null,
      groundY: () => 1, obstacles: () => ({ complete: true, obstacles }),
    });
    return { subject, animals, collision };
  }
  it('uses a long narrow real-scale body, stops at walls and includes the head/tail in dynamic queries', () => {
    const f = fixture([{ id: 'wall', type: 'segment', a: { x: -3, z: 2 }, b: { x: 3, z: 2 }, radius: 0.05, bottomY: 1, topY: 4 }]);
    const body = f.collision.animalBody(f.subject);
    expect(body.radius).toBe(0.42);
    expect(body.height).toBe(2.3);
    expect(body.capsule?.halfLength).toBe(0.98);
    expect(body.pose.bearingDegrees).toBe(0);
    const to = f.collision.animalBody(f.subject, { x: 0, z: 3 }).pose;
    const result = f.collision.moveBody({ body, to, dt: 1 });
    expect(result.pose.position.z).toBeLessThan(0.6);
    const open = fixture();
    const approaching: CollisionBody = { ...person, pose: { position: { x: 0, z: 3 }, bottomY: 1 } };
    const approach = open.collision.moveBody({ body: approaching, to: { position: { x: 0, z: 0 }, bottomY: 1 }, dt: 1 });
    expect(approach.pose.position.z).toBeGreaterThan(1.6);
  });
  it('fits a two-metre opening lengthwise but refuses unavailable collision data', () => {
    const f = fixture([-1, 1].map(side => ({ id: `post-${side}`, type: 'circle', position: { x: side * 1.1, z: 0 },
      radius: 0.1, bottomY: 1, topY: 4 })));
    f.subject.z = -3; f.subject.homeZ = -3;
    const body = f.collision.animalBody(f.subject);
    const to = f.collision.animalBody(f.subject, { x: 0, z: 3 }).pose;
    expect(f.collision.moveBody({ body, to, dt: 1 }).pose.position.z).toBeCloseTo(3);
    const unavailable = createWildlifeCollision({
      animals: () => f.animals, player: () => ({ body: person, driving: false }), rover: () => null,
      groundY: () => 1, obstacles: () => ({ complete: false, reason: 'unavailable' }),
    });
    expect(unavailable.moveBody({ body, to, dt: 1 }).status).toBe('incomplete');
  });
  it('reserves the horse turn sweep rather than rotating its long body through a wall', () => {
    const f = fixture([-1, 1].map(side => ({ id: `side-${side}`, type: 'segment',
      a: { x: side * 0.8, z: -4 }, b: { x: side * 0.8, z: 4 }, radius: 0.05, bottomY: 1, topY: 4 })));
    updateWildlife(f.animals, 0.1, 1847, { x: -3, z: 0 }, () => 1, () => {},
      movePlanetPosition, f.collision, undefined, 720);
    expect(f.subject.behavior).toBe('flee');
    expect(Math.abs(f.subject.heading)).toBeLessThan(0.01);
    expect(f.subject.x).toBeLessThan(0.2);
    expect(isWildlifeState(f.animals)).toBe(true);
  });
});

describe('normal cow/horse visual posture and cow coat', () => {
  it.each(['cow', 'horse', 'wolf', 'moose', 'rabbit'] as const)('conforms the %s silhouette to a bounded real support plane without moving canonical x/z', species => {
    const model = new THREE.Group();
    model.position.set(0, 3, 0);
    const ground = (x: number, z: number) => 3 + x * 0.1 + z * 0.2;
    expect(updateQuadrupedTerrainPose(model, species, ground, 2)).toBe(true);
    expect(model.rotation.x).toBeCloseTo(-Math.atan(0.2), 3);
    expect(model.rotation.z).toBeCloseTo(Math.atan(0.1), 3);
    expect(model.position.x).toBe(0);
    expect(model.position.z).toBe(0);
    expect(Math.abs(model.position.y - 3)).toBeLessThan(0.02);
    const before = model.position.toArray();
    expect(updateQuadrupedTerrainPose(model, species, () => NaN, 1)).toBe(false);
    expect(model.position.toArray()).toEqual(before);
    updateQuadrupedTerrainPose(model, species, ground, 2, false);
    expect(Math.abs(model.rotation.x)).toBeLessThan(0.001);
  });
  it('preserves atlas maps and source material while remapping overly glossy coat roughness once', () => {
    const original = new THREE.MeshStandardMaterial({ roughness: 1 });
    original.map = new THREE.Texture();
    original.normalMap = new THREE.Texture();
    original.roughnessMap = new THREE.Texture();
    const material = createCowCoatMaterial(original);
    expect(material).not.toBe(original);
    expect(material).toBeInstanceOf(THREE.MeshStandardMaterial);
    if (!(material instanceof THREE.MeshStandardMaterial)) throw new Error('Wrong material');
    expect(material.map).toBe(original.map);
    expect(material.roughnessMap).toBe(original.roughnessMap);
    expect(material.normalMap).toBe(original.normalMap);
    expect(material.customProgramCacheKey()).toBe('newdawn-cow-short-coat-v1');
    expect(original.name).not.toContain('newdawn');
    expect(cowCoatFragmentShader('#include <roughnessmap_fragment>')).toContain('mix(0.20, 1.0, roughnessFactor)');
    material.dispose(); original.map.dispose(); original.normalMap.dispose(); original.roughnessMap.dispose(); original.dispose();
  });
});
