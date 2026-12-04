import { describe, expect, it, vi } from 'vitest';
import { geographicDistanceMeters } from '../../geography';
import { geographicToPlanetPosition, planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { isWildlifeState, updateWildlife, type AnimalState } from '../../wildlife';
import { createWildlifeCollision, type CollisionObstacle } from '../../wildlife-collision';
import { createHorseRiding, HORSE_FEED_INTERVAL, HORSE_OWNER } from './riding';

function fixture(latitude = 0, longitude = 0) {
  const origin = geographicToPlanetPosition(latitude, longitude);
  const horse: AnimalState = { ...origin, id: 'horse-0', species: 'horse', homeX: origin.x, homeZ: origin.z,
    heading: 0, health: 5, behavior: 'rest', decisions: 0, decisionTimer: 60, attackTimer: 0 };
  let animals = [horse], obstacles: CollisionObstacle[] = [], complete = true, food = 4, ready = true, allowed = true;
  const player = { x: origin.x + 2.1, y: 1, z: origin.z };
  const changed = vi.fn(), toast = vi.fn();
  const collision = createWildlifeCollision({
    animals: () => animals, player: () => ({ body: {
      id: 'player', pose: { position: player, bottomY: player.y }, radius: 0.35, height: 1.8,
    }, driving: Boolean(riding?.animal) }),
    rover: () => null, groundY: () => 1,
    obstacles: () => complete ? { complete: true, obstacles } : { complete: false, reason: 'unavailable' },
  });
  const riding = createHorseRiding({
    animals: () => animals, player: () => player, heightAt: () => 1, collision,
    ready: () => ready, canStart: () => allowed,
    payFood: () => { if (!food) return false; food--; return true; },
    placePlayer: point => { Object.assign(player, point); }, changed, toast,
  });
  function tick(dt = HORSE_FEED_INTERVAL) {
    updateWildlife(animals, dt, 1847, player, () => 1, () => {}, undefined, collision, undefined, 720,
      undefined, [], undefined, 1, riding.animal?.id);
  }
  return { horse, player, riding, collision, tick, changed, toast,
    get food() { return food; }, set food(n: number) { food = n; },
    set ready(n: boolean) { ready = n; }, set allowed(n: boolean) { allowed = n; },
    set complete(n: boolean) { complete = n; }, set obstacles(n: CollisionObstacle[]) { obstacles = n; },
    replaceAnimals(n: AnimalState[]) { animals = n; },
  };
}
describe('conserved horse taming and riding vertical slice', () => {
  it('pays exactly four food, persists finite trust/cooldown/ownership and cannot spam-feed', () => {
    const f = fixture();
    expect(f.riding.interact()).toBe(true);
    expect(f.food).toBe(3);
    expect(f.horse.horseTrust).toBe(0.25);
    for (let i = 0; i < 10; i++) f.riding.interact();
    expect(f.food).toBe(3);
    expect(f.horse.horseTrust).toBe(0.25);
    for (let i = 0; i < 3; i++) { f.tick(); f.riding.interact(); }
    expect(f.food).toBe(0);
    expect(f.horse.horseOwner).toBe(HORSE_OWNER);
    const saved: unknown = JSON.parse(JSON.stringify([f.horse]));
    expect(isWildlifeState(saved)).toBe(true);
    expect(f.changed).toHaveBeenCalledTimes(4);
    f.replaceAnimals(saved as AnimalState[]);
    expect(f.riding.interact()).toBe(true);
    expect(f.riding.animal?.id).toBe('horse-0');
    expect(f.food).toBe(0);
  });
  it('refuses free food, unreachable feeding, missing assets and juveniles', () => {
    const f = fixture();
    f.food = 0; f.riding.interact(); expect(f.horse.horseTrust).toBeUndefined();
    f.food = 4; f.complete = false; f.riding.interact(); expect(f.food).toBe(4);
    f.complete = true; f.riding.interact(); f.ready = false;
    expect(f.riding.mount()).toBe(true); expect(f.riding.animal).toBeUndefined();
    f.ready = true; f.horse.juvenileAge = 0;
    expect(f.riding.interact()).toBe(false); expect(f.riding.mount()).toBe(false);
  });
  it.each([
    { horseTrust: -1 }, { horseTrust: NaN }, { horseTrust: 1.1 }, { horseTrust: 0.25, horseOwner: HORSE_OWNER },
    { horseTrust: 1, horseOwner: 'someone-else' }, { horseTrust: 0, horseFeedCooldown: 9 },
  ])('rejects malformed optional training state %j without breaking legacy records', fields => {
    const f = fixture();
    expect(isWildlifeState([f.horse])).toBe(true);
    expect(isWildlifeState([{ ...f.horse, ...fields }])).toBe(false);
    expect(isWildlifeState([{ ...f.horse, species: 'deer', id: 'deer-0', health: 3, horseTrust: 1 }])).toBe(false);
  });
  it('uses the real collision solver for mounting, movement, overhead clearance and safe stopped exits', () => {
    const f = fixture();
    f.horse.horseTrust = 1; f.horse.horseOwner = HORSE_OWNER;
    expect(f.riding.mount()).toBe(true);
    expect(f.riding.animal).toBe(f.horse);
    expect(f.riding.savedPlayer()).toBeDefined();
    for (let i = 0; i < 60; i++) { f.riding.update(0.1, 0, -1); f.tick(0.1); }
    expect(f.horse.z).toBeGreaterThan(15);
    expect(f.riding.speed).toBe(5);
    const savedPosition = f.riding.savedPlayer()!;
    expect(planetDistanceMeters(savedPosition, f.horse)).toBeCloseTo(2.1, 3);
    expect(f.riding.dismount()).toBe(true);
    expect(f.riding.animal).toBeDefined(); // moving exit refused
    for (let i = 0; i < 20; i++) f.riding.update(0.1, 0, 1);
    const before = { ...f.horse };
    f.obstacles = [{ id: 'wall', type: 'segment', a: { x: -4, z: f.horse.z + 2 }, b: { x: 4, z: f.horse.z + 2 },
      radius: 0.1, bottomY: 1, topY: 5 }];
    for (let i = 0; i < 40; i++) f.riding.update(0.1, 0, -1);
    expect(f.horse.z - before.z).toBeLessThan(0.6);
    for (let i = 0; i < 20; i++) f.riding.update(0.1, 0, 1);
    f.riding.dismount();
    expect(f.riding.animal).toBeUndefined();
    expect(f.player.y).toBe(1);
    expect(planetDistanceMeters(f.player, f.horse)).toBeCloseTo(2.1, 3);
    f.obstacles = [{ id: 'roof', type: 'segment', a: { x: -3, z: f.horse.z }, b: { x: 3, z: f.horse.z },
      radius: 0.1, bottomY: 3.5, topY: 4 }];
    f.riding.mount();
    expect(f.riding.animal).toBeUndefined();
  });
  it('does not move into unavailable collision and does not teleport out through blocked exits', () => {
    const f = fixture();
    f.horse.horseTrust = 1; f.horse.horseOwner = HORSE_OWNER;
    f.riding.mount(); f.complete = false;
    for (let i = 0; i < 40; i++) f.riding.update(0.1, 0, -1);
    expect(f.horse.z).toBe(0);
    f.riding.dismount();
    expect(f.riding.animal).toBe(f.horse);
    f.complete = true; f.riding.dismount();
    expect(f.riding.animal).toBeUndefined();
  });
  it('wild mounts resist/buck, calming and counter-steering retain balance; failed riders exit safely', () => {
    const unattended = fixture(), calmed = fixture();
    for (const f of [unattended, calmed]) { f.riding.interact(); f.riding.mount(); }
    for (let i = 0; i < 39; i++) {
      unattended.riding.update(0.1, 0, 0);
      calmed.riding.calm(); calmed.riding.update(0.1, -Math.sin((i + 1) * 0.1 * 2.4), 0);
    }
    unattended.riding.update(0.1, 0, 0);
    expect(calmed.riding.balance).toBeGreaterThan(unattended.riding.balance);
    for (let i = 0; i < 100; i++) unattended.riding.update(0.1, 1, 0);
    expect(unattended.riding.animal).toBeUndefined();
    expect(calmed.riding.animal).toBeDefined();
    expect(unattended.horse.horseTrust).toBe(0.25); // riding never invents paid trust
  });
  it('never restores a transient ride onto a replaced save record', () => {
    const f = fixture();
    f.riding.interact(); f.riding.mount();
    f.replaceAnimals(JSON.parse(JSON.stringify([f.horse])));
    expect(f.riding.animal).toBeUndefined();
    expect(f.riding.savedPlayer()).toBeUndefined();
  });
  it('feeds an owned hungry horse with real food while hunger limits its riding speed', () => {
    const f = fixture();
    f.horse.horseTrust = 1; f.horse.horseOwner = HORSE_OWNER; f.horse.hunger = 1;
    f.riding.mount();
    for (let frame = 0; frame < 40; frame++) f.riding.update(0.1, 0, -1);
    expect(f.riding.speed).toBe(1.5);
    for (let frame = 0; frame < 20; frame++) f.riding.update(0.1, 0, 0);
    f.riding.dismount();
    expect(f.riding.feedingHint()).toBe('Feed horse · 1 food');
    expect(f.riding.feedOwned()).toBe(true);
    expect(f.food).toBe(3);
    expect(f.horse.hunger).toBeCloseTo(0.65);
    expect(f.horse.horseTrust).toBe(1);
    expect(f.riding.feedOwned()).toBe(true);
    expect(f.food).toBe(3); // same persisted eating cooldown, not a second payment
  });
  it('actually triggers the partial-tame rear, suppresses it with calming, and keeps ownership paid', () => {
    const wild = fixture(), calm = fixture(), owned = fixture();
    for (const f of [wild, calm]) { f.riding.interact(); f.riding.mount(); }
    owned.horse.horseTrust = 1; owned.horse.horseOwner = HORSE_OWNER; owned.riding.mount();
    for (let frame = 0; frame < 42; frame++) {
      wild.riding.update(0.1, 0, 0);
      calm.riding.calm(); calm.riding.update(0.1, 0, 0);
      owned.riding.update(0.1, 0, 0);
    }
    expect(wild.riding.animal).toBeDefined();
    expect(wild.riding.rear).toBe(true);
    expect(calm.riding.rear).toBe(false);
    expect(owned.riding.rear).toBe(false);
    expect(calm.riding.balance).toBeGreaterThan(wild.riding.balance);
    expect(wild.food).toBe(3);
    expect(calm.food).toBe(3);
    expect(calm.horse.horseTrust).toBe(0.25);
    expect(calm.horse.horseOwner).toBeUndefined();
  });
  it('refuses real occupied dismount sites and riding under a roof that only clears the horse', () => {
    const f = fixture();
    f.horse.horseTrust = 1; f.horse.horseOwner = HORSE_OWNER;
    f.riding.mount();
    f.obstacles = [
      { id: 'east', x: 2.1, z: 0 }, { id: 'west', x: -2.1, z: 0 },
      { id: 'southeast', x: 1.485, z: -1.485 }, { id: 'southwest', x: -1.485, z: -1.485 },
    ].map(point => ({ id: point.id, type: 'circle', position: point, radius: 0.7, bottomY: 1, topY: 4 }));
    const before = { ...f.player };
    f.riding.dismount();
    expect(f.riding.animal).toBe(f.horse);
    expect(f.player).toEqual(before);
    f.obstacles = [{ id: 'low-roof', type: 'segment', a: { x: -5, z: 3 }, b: { x: 5, z: 3 },
      radius: 0.1, bottomY: 3.5, topY: 4 }];
    for (let frame = 0; frame < 60; frame++) f.riding.update(0.1, 0, -1);
    expect(f.horse.z).toBeLessThan(1.6);
    expect(f.riding.animal).toBe(f.horse);
    expect(f.riding.speed).toBe(0);
    expect(planetDistanceMeters(f.riding.savedPlayer()!, f.horse)).toBeCloseTo(2.1, 3);
    f.obstacles = [];
    f.riding.dismount();
    expect(f.riding.animal).toBeUndefined();
  });
  it.each([[70, 179.99999], [-70, -179.99999], [89.99, 45]])('preserves canonical metre-scale riding at %s/%s', (latitude, longitude) => {
    const f = fixture(latitude, longitude);
    // At high latitudes projected +2.1 is not 2.1 physical metres; use a checked exit.
    const side = f.collision.animalBody(f.horse);
    expect(side.capsule?.halfLength).toBe(0.98);
    const position = geographicToPlanetPosition(latitude, longitude);
    Object.assign(f.player, position); f.player.x += 2.1 / Math.cos(latitude * Math.PI / 180);
    f.horse.horseTrust = 1; f.horse.horseOwner = HORSE_OWNER;
    f.riding.mount();
    expect(f.riding.animal).toBeDefined();
    const before = planetPositionToGeographic(f.horse.x, f.horse.z);
    for (let i = 0; i < 30; i++) f.riding.update(0.1, 0, -1);
    expect(geographicDistanceMeters(before, f.horse.geographic!)).toBeGreaterThan(5);
    expect(isWildlifeState([f.horse])).toBe(true);
  });
});
