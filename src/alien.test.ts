import { describe, expect, it } from 'vitest';
import { advanceAlienAmbush, animateSmallAlien, createSmallAlien, selectAlienCover, selectAlienTarget, type AlienAmbush } from './alien';
import { disposeCharacter } from './characters';

describe('small alien ambush', () => {
  it('chooses the nearest visible human, or a heard player, without tracking unseen workers', () => {
    const player = { seen: true, heard: false, distance: 8 };
    const aino = { id: 'aino' as const, seen: true, distance: 3 };
    const leena = { id: 'leena' as const, seen: true, distance: 2 };
    expect(selectAlienTarget('player', player, [aino, leena])).toBe('leena');
    expect(selectAlienTarget('player', player, [aino, { ...leena, seen: false }])).toBe('aino');
    expect(selectAlienTarget('aino', player, [{ ...aino, distance: 10 }])).toBe('player');
    expect(selectAlienTarget('player', { ...player, seen: false }, [{ ...aino, seen: false, distance: 1 }])).toBe('player');
    expect(selectAlienTarget('aino', { ...player, seen: false }, [])).toBe('aino');
    expect(selectAlienTarget('aino', { ...player, seen: false, heard: true }, [])).toBe('player');
  });

  it('only chooses a usable concealed location and falls back when none exists', () => {
    const origin = { x: 0, z: 0 };
    const player = { x: 0, z: 10 };
    const cover = selectAlienCover(origin, player, point => point.x > 1, point => point.z > 1);
    expect(cover).not.toBeNull();
    expect(cover!.x).toBeGreaterThan(1);
    expect(cover!.z).toBeGreaterThan(1);
    expect(selectAlienCover(origin, player, () => true, () => false)).toBeNull();
    expect(selectAlienCover(origin, player, () => false, () => true)).toBeNull();
  });

  it('approaches cover, waits, then gives up or responds immediately to a threat', () => {
    const ambush: AlienAmbush = { phase: 'seeking', cover: { x: 1, z: 2 }, watch: { x: 0, z: 0 }, remaining: 8 };
    expect(advanceAlienAmbush(ambush, 1, 2, false)).toBe(true);
    expect(ambush.phase).toBe('seeking');
    expect(advanceAlienAmbush(ambush, 1, 0.3, false)).toBe(true);
    expect(ambush).toMatchObject({ phase: 'waiting', remaining: 12 });
    expect(advanceAlienAmbush(ambush, 11, 0, false)).toBe(true);
    expect(advanceAlienAmbush(ambush, 1, 0, false)).toBe(false);
    expect(advanceAlienAmbush({ ...ambush, remaining: 10 }, 0.1, 0, true)).toBe(false);
  });

  it('animates a distinct low-slung four-limbed silhouette', () => {
    const alien = createSmallAlien();
    expect(alien.getObjectByName('alien-head')).toBeDefined();
    const leg = alien.getObjectByName('alien-limb--1-0')!;
    animateSmallAlien(alien, 0.1, 1, false);
    expect(Math.abs(leg.rotation.y)).toBeGreaterThan(0.1);
    animateSmallAlien(alien, 0.2, 0, false);
    expect(leg.rotation.y).toBe(0);
    disposeCharacter(alien);
  });
});
