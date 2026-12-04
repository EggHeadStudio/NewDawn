import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { geographicDistanceMeters } from '../../geography';
import { geographicToPlanetPosition, movePlanetPosition, planetPositionToGeographic } from '../../planet';
import { isWildlifeState, updateWildlife, type AnimalState } from '../../wildlife';
import { createAmbientBirdFlocks, MAX_AMBIENT_BIRDS } from './ambient-flocks';
import { advanceCarcasses, carcassStage, makeCarcass } from './carcass';
import { createCarcassVisuals, MAX_CARCASS_SWARMS } from './carcass-visual';
import { scavengerFlyActivity, type WildlifeEnvironment } from './environment';
import { checkedHomeSite, createWildlifeHomes } from './homes';
import { animalBreedingSeconds, animalMaturitySeconds, createWildlifeReproductionRuntime, updateWildlifeReproduction, type WildlifeReproductionHabitat } from './life-cycle';
import { consumeCarcass, scavengingTarget } from './scavenging';

const warm: WildlifeEnvironment = { temperatureC: 22, windMps: 1, season: 'Spring', weather: 'Clear' };
const far = { x: 100, z: 100 };
function animal(species: AnimalState['species'], index = 0, x = 0, z = 0): AnimalState {
  return { id: `${species}-${index}`, species, x, z, homeX: x, homeZ: z, heading: 0,
    health: species === 'rabbit' || species === 'bird' ? 1 : 3, behavior: 'rest',
    decisionTimer: 1, attackTimer: 0, decisions: 0 };
}
const step = (animals: AnimalState[], dt: number, minute = 720, player = far) =>
  updateWildlife(animals, dt, 1847, player, () => 1, () => {}, movePlanetPosition, undefined, undefined, minute);

describe('home-directed sleep and group movement', () => {
  it('bounds an old fleeing save with a long inherited decision timer without changing its identity or home', () => {
    const subject: AnimalState = { ...animal('deer'), behavior: 'flee', decisionTimer: 60 };
    const update = () => updateWildlife([subject], 0.1, 1847, far, () => 1, () => {},
      movePlanetPosition, undefined, undefined, 720, undefined, [], warm);
    update();
    expect(subject).toMatchObject({ id: 'deer-0', behavior: 'flee', decisionTimer: 2, homeX: 0, homeZ: 0 });
    for (let tick = 0; tick < 21; tick++) update();
    expect(subject.behavior).toBe('wander');
    expect(isWildlifeState([subject])).toBe(true);
  });

  it.each(['cow', 'sheep', 'deer', 'reindeer', 'horse'] as const)('continues a bounded %s escape beyond sensing range before resuming seasonal herd movement', species => {
    const subject = { ...animal(species), decisionTimer: 60 };
    const follower = animal(species, 1, 2, 0);
    const animals = [subject, follower];
    const update = (player: { x: number; z: number }) => updateWildlife(animals, 0.1, 1847, player, () => 1, () => {},
      movePlanetPosition, undefined, undefined, 720, undefined, [], warm);
    update({ x: 0, z: 3 });
    expect(subject).toMatchObject({ behavior: 'flee', decisionTimer: 2 });
    const before = subject.z;
    const safePlayer = { x: 0, z: subject.z + 12 };
    for (let tick = 0; tick < 10; tick++) {
      update(safePlayer);
      expect(subject.behavior).toBe('flee');
      expect(subject.activity).toBeUndefined();
      expect(subject.z).toBeLessThan(before);
    }
    // The existing checked timer survives save/reload; no transient actor ID or
    // new persistence schema is required for the short escape continuation.
    const restored: unknown = JSON.parse(JSON.stringify(animals));
    expect(isWildlifeState(restored)).toBe(true);
    if (!isWildlifeState(restored)) throw new Error('Invalid fleeing save');
    updateWildlife(restored, 0.1, 1847, safePlayer, () => 1, () => {},
      movePlanetPosition, undefined, undefined, 720, undefined, [], warm);
    expect(restored[0].behavior).toBe('flee');
    for (let tick = 0; tick < 11; tick++) update(far);
    expect(subject.behavior).toBe('wander');
    expect([subject.homeX, subject.homeZ]).toEqual([0, 0]);
    expect(isWildlifeState(animals)).toBe(true);
  });

  it('finishes a short nighttime escape before returning home to sleep instead of grazing in danger', () => {
    const subject = animal('deer');
    const update = (dt: number, player = far) => updateWildlife([subject], dt, 1847, player, () => 1, () => {},
      movePlanetPosition, undefined, undefined, 0, undefined, [], warm);
    update(0.1, { x: 0, z: 3 });
    const before = subject.z;
    update(1);
    expect(subject.behavior).toBe('flee');
    expect(subject.z).toBeLessThan(before);
    expect(subject.activity).toBeUndefined();
    update(1.1);
    expect(subject).toMatchObject({ behavior: 'wander', activity: 'home' });
  });

  it.each(['cow', 'sheep', 'deer', 'horse'] as const)('preserves timed daytime %s rest with live weather while retaining active seasonal steering and threat overrides', species => {
    const subject = { ...animal(species), decisionTimer: 10 };
    const update = (player = far) => updateWildlife([subject], 0.5, 1847, player, () => 1, () => {},
      movePlanetPosition, undefined, undefined, 720, undefined, [], warm);
    for (let tick = 0; tick < 6; tick++) update();
    expect(subject).toMatchObject({ behavior: 'rest', decisionTimer: 7, decisions: 0, x: 0, z: 0 });
    expect(subject.activity).toBeUndefined(); // ordinary daytime rest/graze, not sleeping
    subject.behavior = 'wander';
    update();
    expect(subject.behavior).toBe('wander');
    expect(subject.x).toBeGreaterThan(0);
    expect(subject.z).toBeGreaterThan(0); // spring waypoint is northeast of home
    subject.behavior = 'rest';
    subject.decisionTimer = 10;
    update({ x: subject.x, z: subject.z + 2 });
    expect(subject.behavior).toBe('flee');
    expect(isWildlifeState([subject])).toBe(true);
  });

  it('walks home before sleeping and immediately wakes to danger', () => {
    const sheep = animal('sheep', 0, 0, 6);
    sheep.homeZ = 0;
    step([sheep], 1, 0);
    expect(sheep.activity).toBe('home');
    expect(sheep.behavior).toBe('wander');
    expect(sheep.z).toBeLessThan(6);
    for (let i = 0; i < 30; i++) step([sheep], 1, 0);
    expect(sheep.activity).toBe('sleep');
    expect(sheep.z).toBeLessThan(0.71);
    step([sheep], 0.1, 0, { x: 0, z: sheep.z + 1 });
    expect(sheep.activity).toBeUndefined();
    expect(sheep.behavior).toBe('flee');
    expect(isWildlifeState([sheep])).toBe(true);
  });

  it('uses snapshot-based separated herd slots independent of array order', () => {
    const group = [animal('sheep', 0), animal('sheep', 1, 0, 9), animal('sheep', 2, 0, 12)];
    const reverse = group.map(subject => ({ ...subject })).reverse();
    step(group, 1);
    step(reverse, 1);
    expect(group).toEqual(reverse.reverse());
    expect(group[1].x).not.toBe(group[2].x);
    expect(group[1].z).toBeLessThan(9);
  });

  it('propagates direct predator alarms to the nearby herd without persisting an endless panic', () => {
    const group = [animal('sheep', 0), animal('sheep', 1, 0, 8), animal('wolf', 0, 0, -3)];
    step(group, 0.1);
    expect(group[1].behavior).toBe('flee');
    group.pop();
    group[1].decisionTimer = 0;
    step(group, 0.1);
    expect(group[1].behavior).not.toBe('flee');
  });

  it('moves nearby interactive birds as a flock and never drifts canonical homes at the seam', () => {
    const start = geographicToPlanetPosition(65, 179.99999);
    const lead = { ...animal('bird', 0), ...start, homeX: start.x, homeZ: start.z };
    const location = movePlanetPosition(start, 180, 9);
    const follower = { ...animal('bird', 1), ...location, homeX: location.x, homeZ: location.z };
    const home = [follower.homeX, follower.homeZ];
    updateWildlife([lead, follower], 1, 1847, { x: 0, z: 0 }, () => 1, () => {}, movePlanetPosition, undefined, undefined, 720);
    expect(follower.behavior).toBe('fly');
    expect([follower.homeX, follower.homeZ]).toEqual(home);
    expect(isWildlifeState([lead, follower])).toBe(true);
  });
});

describe('staged remains and local insect climate', () => {
  it('uses distinct stages and conserves identity and consumed nutrition across reload', () => {
    expect([0, 12 * 3600 - 1, 12 * 3600, 24 * 3600 - 1, 24 * 3600, 48 * 3600 - 1, 48 * 3600].map(carcassStage))
      .toEqual(['fresh', 'fresh', 'decaying', 'decaying', 'bones', 'bones', 'cleanup']);
    const deer = animal('deer');
    makeCarcass(deer);
    const remains = [deer];
    advanceCarcasses(remains, 180);
    const wolf = { ...animal('wolf'), health: 1 };
    consumeCarcass(wolf, deer, 3, 10);
    const age = deer.carcassAge!;
    makeCarcass(deer);
    expect(deer.carcassAge).toBe(age);
    const restored: unknown = JSON.parse(JSON.stringify(remains));
    expect(isWildlifeState(restored)).toBe(true);
    if (!isWildlifeState(restored)) throw new Error('Invalid save');
    expect(restored[0].id).toBe('deer-0');
    expect(restored[0].carcassAge).toBe(age);
    advanceCarcasses(restored, 48 * 3600 - age);
    expect(restored).toEqual([]);
    expect(scavengingTarget(wolf, [{ ...deer, carcassAge: 24 * 3600 }], 3)).toBeUndefined();
  });

  it.each([
    undefined, { ...warm, temperatureC: -5 }, { ...warm, season: 'Winter' as const },
    { ...warm, weather: 'Storm' as const }, { ...warm, weather: 'Snow' as const },
    { ...warm, windMps: 12 }, { ...warm, insectIntensity: 0 }, { ...warm, temperatureC: NaN },
  ])('suppresses insects for unavailable, cold, severe or reduced-intensity conditions %#', environment => {
    expect(scavengerFlyActivity(environment)).toBe(0);
  });

  it('bounds flies globally and keeps bone proxies for the whole second day, disposing every instance', () => {
    const scene = new THREE.Scene();
    const visuals = createCarcassVisuals(scene);
    const models: THREE.Group[] = [];
    for (let i = 0; i < 40; i++) {
      const model = new THREE.Group();
      model.add(new THREE.Object3D());
      models.push(model);
      visuals.update(String(i), model, 12 * 3600 - 1, 1, true, 0, warm);
      expect(scene.getObjectByName('carcass-flies')?.visible ?? false).toBe(i > 0);
      visuals.update(String(i), model, 12 * 3600, 1, true, 0, warm);
    }
    expect(scene.children.filter(child => child.name === 'carcass-flies')).toHaveLength(MAX_CARCASS_SWARMS);
    const flesh = models[0].children[0];
    visuals.update('0', models[0], 24 * 3600, 1, true, 0, warm);
    expect(flesh.visible).toBe(false);
    expect(models[0].getObjectByName('carcass-bones-proxy')?.visible).toBe(true);
    expect(models[0].userData.carcassStage).toBe('bones');
    visuals.update('0', models[0], 48 * 3600 - 1, 1, true, 0, warm);
    expect(models[0].getObjectByName('carcass-bones-proxy')?.visible).toBe(true);
    expect(scene.getObjectByName('carcass-soil')?.visible).toBe(false);
    visuals.dispose();
    expect(scene.children).toEqual([]);
    expect(models[0].getObjectByName('carcass-bones-proxy')).toBeUndefined();
  });
});

describe('bounded life cycle', () => {
  function fixture(species: 'deer' | 'bird' = 'deer') {
    const mother = { ...animal(species), breedingProgress: animalBreedingSeconds(species) - 1 };
    const father = animal(species, 1, 3);
    const animals = [mother, father];
    const habitat: WildlifeReproductionHabitat = {
      environment: warm, heightAt: () => 1, suitableHabitat: () => true, canOccupy: () => true,
    };
    return { animals, mother, father, habitat };
  }
  it('requires opposite calm adults, collision and habitat checks, then creates one valid growing juvenile', () => {
    const f = fixture();
    f.habitat.canOccupy = () => false;
    expect(updateWildlifeReproduction(f.animals, 1, f.habitat)).toBe(false);
    expect(f.animals).toHaveLength(2);
    f.habitat.canOccupy = () => true;
    f.habitat.heightAt = () => NaN;
    expect(updateWildlifeReproduction(f.animals, 1, f.habitat)).toBe(false);
    f.habitat.heightAt = () => 1;
    expect(updateWildlifeReproduction(f.animals, 1, f.habitat)).toBe(true);
    expect(f.animals).toHaveLength(3);
    const child = f.animals[2];
    expect(child).toMatchObject({ id: 'deer-2', juvenileAge: 0, homeX: f.mother.homeX, homeZ: f.mother.homeZ });
    expect(geographicDistanceMeters(child.geographic!, planetPositionToGeographic(f.mother.x, f.mother.z))).toBeCloseTo(2.5);
    expect(isWildlifeState(f.animals)).toBe(true);
    f.habitat.environment = { ...warm, season: 'Winter' };
    for (let i = 0; i < animalMaturitySeconds('deer') / 30; i++) updateWildlifeReproduction(f.animals, 30, f.habitat);
    expect(child.juvenileAge).toBeUndefined();
    expect(f.animals).toHaveLength(3);
  });
  it('does not breed in winter, during threats, with same sex or without an actual bird nest', () => {
    const f = fixture();
    f.father.sex = 'female';
    expect(updateWildlifeReproduction(f.animals, 1, f.habitat)).toBe(false);
    f.father.sex = 'male';
    f.father.behavior = 'flee';
    expect(updateWildlifeReproduction(f.animals, 1, f.habitat)).toBe(false);
    f.father.behavior = 'rest';
    f.habitat.environment = { ...warm, season: 'Winter' };
    expect(updateWildlifeReproduction(f.animals, 1, f.habitat)).toBe(false);
    const birds = fixture('bird');
    expect(updateWildlifeReproduction(birds.animals, 1, birds.habitat)).toBe(false);
    birds.habitat.hasNest = () => true;
    expect(updateWildlifeReproduction(birds.animals, 1, birds.habitat)).toBe(true);
  });
  it('does not reuse cleaned-up IDs, exceed caps or fast-forward unlimited generations', () => {
    const f = fixture();
    expect(updateWildlifeReproduction(f.animals, 1, f.habitat)).toBe(true);
    f.animals.pop();
    f.mother.breedingProgress = animalBreedingSeconds('deer');
    expect(updateWildlifeReproduction(f.animals, 1000000, f.habitat)).toBe(true);
    expect(f.animals[2].id).toBe('deer-3');
    for (let i = 4; i < 41; i++) f.animals.push({ ...animal('rabbit', i), health: 0, carcassAge: 100 });
    expect(updateWildlifeReproduction(f.animals, 1000000, f.habitat)).toBe(false);
    expect(f.animals).toHaveLength(40);
  });
  it('coarsens reproduction work, saves only actual births and resets transient backlog on load', () => {
    const f = fixture();
    const onBirth = vi.fn(), habitat = vi.fn(() => f.habitat);
    const runtime = createWildlifeReproductionRuntime({ animals: () => f.animals, habitat, onBirth });
    expect(runtime.update(1)).toBe(false);
    expect(habitat).not.toHaveBeenCalled();
    runtime.reset();
    expect(runtime.update(1)).toBe(false);
    expect(runtime.update(1)).toBe(true);
    expect(onBirth).toHaveBeenCalledOnce();
    expect(f.animals).toHaveLength(3);
    expect(runtime.update(NaN)).toBe(false);
  });
});

describe('home and sky factories', () => {
  it('requires a real nearby nest site, bounds nests and removes them on unload', () => {
    const bird = animal('bird');
    const scene = new THREE.Scene();
    expect(checkedHomeSite(bird)).toBeUndefined();
    expect(checkedHomeSite(bird, () => ({ x: 4, z: 0, y: 7, kind: 'nest' }))).toBeUndefined();
    const homes = createWildlifeHomes(scene, subject => ({ x: subject.homeX, z: subject.homeZ, y: 7, kind: 'nest' }));
    homes.update([bird], planetPositionToGeographic(0, 0));
    expect(homes.nests.get(bird.id)?.position.y).toBe(7);
    expect(homes.nests.get(bird.id)?.count).toBe(24);
    homes.update([], planetPositionToGeographic(0, 0));
    expect(scene.children).toEqual([]);
    homes.dispose();
  });
  it('uses three bounded instanced draws for V-flocks, suppresses storms/night and disposes resources', () => {
    const scene = new THREE.Scene();
    const flocks = createAmbientBirdFlocks(scene);
    const frame = { focus: { x: 0, y: 4, z: 0 }, gameMinutes: 720, day: 1, seed: 1847, environment: warm };
    flocks.update(frame, 0);
    expect(flocks.meshes).toHaveLength(3);
    expect(flocks.meshes.every(mesh => mesh.visible && mesh.count === MAX_AMBIENT_BIRDS && !mesh.castShadow)).toBe(true);
    const matrix = new THREE.Matrix4(), first = new THREE.Vector3(), follower = new THREE.Vector3();
    flocks.meshes[0].getMatrixAt(0, matrix); first.setFromMatrixPosition(matrix);
    flocks.meshes[0].getMatrixAt(1, matrix); follower.setFromMatrixPosition(matrix);
    expect(first.y).toBeGreaterThan(40);
    expect(first.distanceTo(follower)).toBeGreaterThan(2);
    flocks.update({ ...frame, environment: { ...warm, weather: 'Storm' } }, 1);
    expect(flocks.meshes.every(mesh => !mesh.visible)).toBe(true);
    flocks.update({ ...frame, gameMinutes: 0 }, 1);
    expect(flocks.meshes.every(mesh => !mesh.visible)).toBe(true);
    const dispose = vi.spyOn(flocks.meshes[0].geometry, 'dispose');
    flocks.dispose();
    flocks.dispose();
    expect(dispose).toHaveBeenCalledOnce();
    expect(scene.children).toEqual([]);
  });
});

it('validates every optional lifecycle field without accepting coercions or breaking old saves', () => {
  const old = animal('deer');
  expect(isWildlifeState([old])).toBe(true);
  for (const fields of [{ sex: 1 }, { birthSerial: NaN }, { birthSerial: -1 }, { birthSerial: 1_000_001 },
    { activity: {} }, { activity: 'ride' }, { juvenileAge: -1 }, { breedingProgress: 1801 }]) {
    expect(isWildlifeState([{ ...old, ...fields }])).toBe(false);
  }
  expect(isWildlifeState([{ ...old, sex: 'female', birthSerial: 5, activity: 'sleep', juvenileAge: 360 }])).toBe(true);
});
