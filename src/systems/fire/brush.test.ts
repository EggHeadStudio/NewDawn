import { expect, it, vi } from 'vitest';
import { createBrushFire } from './brush';
import { quenchNearbyFire, type BucketState } from './bucket';

it('lights nearby brush from a campfire, lets water save it, and consumes unquenched brush', () => {
  const campfire = { kind: 'campfire', x: 0, y: 1, z: 0, lit: true };
  const bush = { id: '1,0', x: 1, y: 1.4, z: 0 };
  const consume = vi.fn();
  const heightAt = () => 1;
  const playerPosition = () => ({ x: 2, y: 1.8, z: 0 });
  const runtime = createBrushFire({ structures: [], buildings: [campfire], playerPosition, heightAt,
    findFuel: (_point, ignored) => !ignored.has(bush.id) ? bush : undefined, loadedBrush: () => bush,
    depleted: () => false, consume, save: vi.fn() });
  runtime.update(3);
  expect(runtime.flames()).toEqual([bush]);
  const bucket: BucketState = { load: 'water' };
  expect(quenchNearbyFire(bucket, playerPosition(), [], [campfire], heightAt, runtime)).toBe(true);
  expect(bucket.load).toBe('empty');
  expect(runtime.flames()).toEqual([]);
  expect(campfire.lit).toBe(true);
  expect(consume).not.toHaveBeenCalled();

  runtime.update(3);
  campfire.lit = false;
  runtime.update(3);
  runtime.update(3);
  expect(consume).not.toHaveBeenCalled();
  runtime.update(3);
  expect(consume).toHaveBeenCalledExactlyOnceWith(bush.id);
  expect(runtime.flames()).toEqual([]);
});

it('retains the remaining burn time when a saved shrub is unloaded', () => {
  const bush = { id: '1,0', x: 1, y: 1.4, z: 0 };
  let loaded = false;
  const consume = vi.fn();
  const runtime = createBrushFire({
    structures: [], buildings: [], playerPosition: () => ({ x: 0, y: 1, z: 0 }),
    heightAt: () => 1, findFuel: () => undefined, loadedBrush: () => loaded ? bush : undefined,
    depleted: () => false, consume, save: vi.fn(),
  });
  runtime.restore([{ id: bush.id, ticks: 2 }]);
  runtime.update(30);
  expect(runtime.snapshot()).toEqual([{ id: bush.id, ticks: 2 }]);
  expect(runtime.flames()).toEqual([]);
  loaded = true;
  runtime.update(3);
  expect(runtime.flames()).toEqual([bush]);
  expect(runtime.snapshot()).toEqual([{ id: bush.id, ticks: 1 }]);
  runtime.update(3);
  expect(consume).toHaveBeenCalledExactlyOnceWith(bush.id);
  expect(runtime.snapshot()).toEqual([]);
});

it('allows one shrub-to-shrub ignition even after the source goes out, but never chains further after a reload', () => {
  const campfire = { kind: 'campfire', x: 0, y: 1, z: 0, lit: true };
  const shrubs = [1, 2, 3].map(x => ({ id: `${x},0`, x, y: 1.4, z: 0 }));
  const depleted = new Set<string>();
  const runtime = createBrushFire({
    structures: [], buildings: [campfire], playerPosition: () => ({ x: 1, y: 1, z: 0 }),
    heightAt: () => 1,
    findFuel: (point, ignored) => shrubs.find(shrub =>
      Math.abs(point.x - shrub.x) <= 1 && !ignored.has(shrub.id) && !depleted.has(shrub.id)),
    loadedBrush: id => shrubs.find(shrub => shrub.id === id),
    depleted: id => depleted.has(id), consume: id => { depleted.add(id); }, save: vi.fn(),
  });
  runtime.update(3);
  expect(runtime.flames()).toEqual([shrubs[0]]);
  campfire.lit = false;
  runtime.update(3);
  expect(runtime.flames()).toEqual(shrubs.slice(0, 2));
  const saved = runtime.snapshot();
  runtime.reset();
  runtime.restore(saved);
  for (let tick = 0; tick < 4; tick++) runtime.update(3);
  expect([...depleted]).toEqual(['1,0', '2,0']);
});

it('allows a grass fire to spread once and quenches the active patch without consuming it', () => {
  const fire = { kind: 'campfire', x: -1, y: 1, z: 0, lit: true };
  const grass = [0, 2, 4].map(x => ({ id: `grass:${x / 2},0`, x, z: 0, y: 1.13, fuel: 'grass' as const }));
  const consumed = new Set<string>();
  const playerPosition = () => ({ x: 2, y: 1, z: 1 });
  const runtime = createBrushFire({
    structures: [], buildings: [fire], playerPosition, heightAt: () => 1,
    findFuel: (point, ignored, range = 1.65, kind) => kind === 'grass' ? grass.find(target =>
      Math.abs(target.x - point.x) < range && !ignored.has(target.id) && !consumed.has(target.id)) : undefined,
    loadedBrush: id => grass.find(target => target.id === id), depleted: id => consumed.has(id),
    consume: id => { consumed.add(id); }, save: vi.fn(),
  });
  runtime.update(3);
  expect(runtime.flames()).toEqual([grass[0]]);
  fire.lit = false;
  runtime.update(3);
  expect(runtime.flames()).toEqual(grass.slice(0, 2));
  const bucket: BucketState = { load: 'water' };
  expect(quenchNearbyFire(bucket, playerPosition(), [], [fire], () => 1, runtime)).toBe(true);
  expect(runtime.flames()).toEqual([grass[0]]);
  for (let tick = 0; tick < 4; tick++) runtime.update(3);
  expect([...consumed]).toEqual([grass[0].id]);
});
