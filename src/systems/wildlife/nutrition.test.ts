import { describe, expect, it } from 'vitest';
import { createWildlife, isWildlifeState, updateWildlife, type AnimalState } from '../../wildlife';
import { biomeAt, safeSpawn } from '../../world';
import { makeCarcass } from './carcass';
import { advanceWildlifeHunger, carcassFoodYield, harvestableCarcassFood, mayGraze, remainingCarcassFood } from './nutrition';
import { consumeCarcass, scavengingTarget } from './scavenging';

function animal(species: AnimalState['species'], x = 0, z = 0, index = 0): AnimalState {
  return { id: `${species}-${index}`, species, x, z, homeX: x, homeZ: z, heading: 0,
    health: species === 'horse' ? 5 : 3, behavior: 'rest', decisions: 0, decisionTimer: 60, attackTimer: 0 };
}
const warm = { season: 'Spring' as const, weather: 'Clear' as const, temperatureC: 20, windMps: 1 };
function update(animals: AnimalState[], dt: number, minute = 720, environment = warm) {
  updateWildlife(animals, dt, 1847, { x: 100, z: 100 }, () => 1, () => {}, undefined, undefined,
    undefined, minute, undefined, [], environment);
}
describe('saved appetite and finite ecological food', () => {
  it('lets healthy hungry predators feed and debits the SAME finite food later available to harvesting', () => {
    const wolf = { ...animal('wolf'), hunger: 0.8 };
    const deer = animal('deer', 0, 1);
    makeCarcass(deer);
    expect(remainingCarcassFood(deer)).toBe(3);
    expect(scavengingTarget(wolf, [wolf, deer], 3)).toBe(deer);
    update([wolf, deer], 0.2);
    expect(wolf).toMatchObject({ health: 3, activity: 'feed', behavior: 'rest' });
    expect(wolf.hunger).toBeLessThan(0.8);
    expect(deer.carcassFood).toBeCloseTo(2.95);
    expect(harvestableCarcassFood(deer)).toBe(2);
    const saved: AnimalState[] = JSON.parse(JSON.stringify([wolf, deer]));
    expect(isWildlifeState(saved)).toBe(true);
    expect(remainingCarcassFood(saved[1])).toBeCloseTo(2.95);
    makeCarcass(saved[1]); // duplicate defeat must not replenish predator bites
    expect(saved[1].carcassFood).toBeCloseTo(2.95);
  });
  it('shares scarce remains between consumers without duplication, including after reload', () => {
    const a = { ...animal('wolf'), hunger: 1 }, b = { ...animal('fox', 0, 0, 1), hunger: 1, health: 2 };
    const corpse = { ...animal('deer', 0, 1), health: 0, carcassAge: 0, carcassFood: 0.03 };
    consumeCarcass(a, corpse, 3, 10);
    const saved: AnimalState[] = JSON.parse(JSON.stringify([a, b, corpse]));
    consumeCarcass(saved[1], saved[2], 2, 10);
    expect(remainingCarcassFood(saved[2])).toBe(0);
    expect((1 - a.hunger) + (1 - saved[1].hunger!)).toBeCloseTo(0.03 * 0.35);
    expect(scavengingTarget(saved[1], saved, 2)).toBeUndefined();
    expect(harvestableCarcassFood(saved[2])).toBe(0);
  });
  it('derives old unharvested loot once and never gives bones or rotten remains fresh player food', () => {
    const legacy = { ...animal('deer'), health: 0, carcassAge: 100 };
    expect(remainingCarcassFood(legacy)).toBe(carcassFoodYield('deer'));
    expect(harvestableCarcassFood({ ...legacy, carcassAge: 12 * 3600 })).toBe(0);
    expect(remainingCarcassFood({ ...legacy, carcassAge: 24 * 3600 })).toBe(0);
    expect(isWildlifeState([legacy])).toBe(true);
    for (const fields of [{ hunger: NaN }, { hunger: 1.01 }, { carcassFood: -1 }, { carcassFood: 3.01 }]) {
      expect(isWildlifeState([{ ...legacy, ...fields }])).toBe(false);
    }
    expect(isWildlifeState([{ ...animal('horse'), carcassFood: 1 }])).toBe(false);
  });
  it('grazes in habitat with hysteresis instead of flickering back to herd travel every frame', () => {
    const source = createWildlife(1847, safeSpawn(1847)!).find(subject => subject.species === 'horse')!;
    const horse = { ...source, hunger: 0.351, behavior: 'rest' as const, decisionTimer: 60 };
    const mate = { ...horse, id: 'horse-1', x: horse.x + 5, geographic: undefined, hunger: 0.1 };
    expect(biomeAt(horse.x, horse.z, 1847)).toBe('grass');
    const start = { x: horse.x, z: horse.z };
    for (let frame = 0; frame < 20; frame++) {
      update([horse, mate], 0.1);
      expect(horse.activity).toBe('feed');
    }
    expect(horse.hunger).toBeLessThan(0.3);
    expect({ x: horse.x, z: horse.z }).toEqual(start);
    expect(isWildlifeState([horse, mate])).toBe(true);
    const before = horse.hunger;
    update([horse], 0.1, 0); // normal night rest wins over moderate appetite
    expect(horse.activity).not.toBe('feed');
    expect(horse.hunger).toBeGreaterThan(before);
  });
  it('respects climate, rest, threats and bounded appetite rather than creating inventory or tame trust', () => {
    expect(mayGraze('horse', 'grass', warm)).toBe(true);
    expect(mayGraze('horse', 'grass', { ...warm, weather: 'Storm' })).toBe(false);
    expect(mayGraze('horse', 'snow', { ...warm, temperatureC: -20 })).toBe(false);
    expect(mayGraze('wolf', 'grass', warm)).toBe(false);
    const horse = { ...animal('horse'), hunger: 0.8 };
    update([horse, animal('wolf', 2)], 0.1);
    expect(horse.behavior).toBe('flee');
    expect(horse.activity).not.toBe('feed');
    advanceWildlifeHunger(horse, 1e9);
    expect(horse.hunger).toBeLessThanOrEqual(1);
    expect(horse.horseTrust).toBeUndefined();
    expect(horse.horseOwner).toBeUndefined();
  });
});
