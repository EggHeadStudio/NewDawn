import { describe, expect, it } from 'vitest';
import { advanceEnemyAwareness, canDetectPlayer, enemySightBlocked, hearingRange, newEnemyAwareness } from './enemy-awareness';
import type { StructuralPiece } from './construction';
import { geographicToPlanetPosition, movePlanetPosition } from './planet';

describe('enemy senses and search', () => {
  it('uses direction, daylight, a light source, posture and distinct sound ranges', () => {
    expect(canDetectPlayer(10, Math.PI, 1, false, false)).toBe(false);
    expect(canDetectPlayer(1, Math.PI, 0, false, true)).toBe(true);
    expect(canDetectPlayer(15, 0, 0, false, false)).toBe(false);
    expect(canDetectPlayer(15, 0, 0, true, false)).toBe(true);
    expect(canDetectPlayer(10, 0, 1, false, true)).toBe(false);
    expect(hearingRange(0.5, false, false)).toBeLessThan(hearingRange(1, true, false));
    expect(hearingRange(1, true, false, true)).toBeLessThan(hearingRange(1, false, false));
    expect(hearingRange(1, true, false)).toBeLessThan(hearingRange(0, false, true));
    expect(hearingRange(0, false, false)).toBe(0);
  });

  it('investigates sound, chases only on sight, remembers the last sighting and eventually gives up', () => {
    const state = newEnemyAwareness();
    const heard = { seen: false, heard: true, position: { x: 4, z: 0 } };
    advanceEnemyAwareness(state, 0.1, heard, Infinity);
    expect(state.mode).toBe('suspicious');
    advanceEnemyAwareness(state, 0.6, null, 4);
    expect(state.mode).toBe('investigating');
    advanceEnemyAwareness(state, 0.2, { ...heard, seen: true, position: { x: 5, z: 0 } }, 4);
    expect(state).toMatchObject({ mode: 'chasing', target: { x: 5, z: 0 } });
    advanceEnemyAwareness(state, 0.2, { ...heard, heard: false, position: { x: 9, z: 0 } }, 4);
    expect(state).toMatchObject({ mode: 'investigating', target: { x: 5, z: 0 } });
    advanceEnemyAwareness(state, 0.2, null, 0.5);
    expect(state.mode).toBe('searching');
    advanceEnemyAwareness(state, 8, null, 0.5);
    expect(state).toEqual({ mode: 'calm', target: null, remaining: 0 });
  });

  it('blocks sight through walls, floors, buildings and terrain, including at high latitude', () => {
    const flat = () => 0;
    const wall = { id: 'wall', kind: 'wall', x: 0, z: 2, y: 0, level: 0, rotation: 0, open: false } as StructuralPiece;
    const start = { x: 0, y: 1.4, z: 0 };
    const end = { x: 0, y: 1.2, z: 4 };
    expect(enemySightBlocked(start, end, [wall], [], flat)).toBe(true);
    expect(enemySightBlocked(start, end, [], [{ kind: 'storage', x: 0, y: 0, z: 2 }], flat)).toBe(true);
    expect(enemySightBlocked(start, end, [], [], (_x, z) => z > 1 && z < 3 ? 2 : 0)).toBe(true);
    expect(enemySightBlocked(start, end, [], [], flat, (_x, _y, z) => z > 1 && z < 3)).toBe(true);
    expect(enemySightBlocked(start, end, [], [], flat)).toBe(false);
    const floor = { ...wall, kind: 'floor', y: 1, z: 2 } as StructuralPiece;
    expect(enemySightBlocked({ ...start, y: 2 }, { ...end, y: 0.5 }, [floor], [], flat)).toBe(true);
    const high = geographicToPlanetPosition(60, 179.99999);
    const next = movePlanetPosition(high, 90, 4);
    const middle = movePlanetPosition(high, 90, 2);
    expect(enemySightBlocked({ ...high, y: 1 }, { ...next, y: 1 }, [],
      [{ kind: 'storage', ...middle, y: 0 }], flat)).toBe(true);
  });

  it('opts into glazing vision across a rotated frame at high latitude without changing physical cover', () => {
    const center = geographicToPlanetPosition(65, 179.99999);
    const from = movePlanetPosition(center, 270, 2);
    const to = movePlanetPosition(center, 90, 2);
    const frame: StructuralPiece = { id: 'frame', kind: 'windowframe', ...center,
      y: 0, rotation: 1, level: 0, open: false };
    const pane: StructuralPiece = { ...frame, id: 'pane', kind: 'window' };
    const a = { ...from, y: 1.3 }, b = { ...to, y: 1.3 };
    expect(enemySightBlocked(a, b, [frame, pane], [], () => -1, undefined, { purpose: 'vision' })).toBe(false);
    expect(enemySightBlocked(a, b, [frame, pane], [], () => -1)).toBe(true);
    expect(enemySightBlocked(a, b, [frame, pane], [], () => 2, undefined, { purpose: 'vision' })).toBe(true);
  });

  it('blocks vision through the new stone wall and below a half wall, but not above it', () => {
    const wall: StructuralPiece = { id: 'stone', kind: 'stoneWall', x: 0, z: 2, y: 0, level: 0, rotation: 0, open: false };
    const flat = () => -1;
    expect(enemySightBlocked({ x: 0, y: 1.4, z: 0 }, { x: 0, y: 1.4, z: 4 }, [wall], [], flat)).toBe(true);
    const half: StructuralPiece = { ...wall, kind: 'halfWall' };
    expect(enemySightBlocked({ x: 0, y: 0.6, z: 0 }, { x: 0, y: 0.6, z: 4 }, [half], [], flat)).toBe(true);
    expect(enemySightBlocked({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 4 }, [half], [], flat)).toBe(false);
  });

  it('blocks crossings of flat and pitched roofs without treating them as vertical walls', () => {
    const flat = () => -10;
    const roof = { id: 'roof', kind: 'roof', x: 0, z: 0, y: 0, level: 0, rotation: 0, open: false } as StructuralPiece;
    const above = { x: 0.3, y: 4, z: 0.3 };
    const below = { x: 0.3, y: 1.5, z: 0.3 };
    expect(enemySightBlocked(above, below, [roof], [], flat)).toBe(true);
    expect(enemySightBlocked({ x: -2, y: 1, z: 0 }, { x: 2, y: 1, z: 0 }, [roof], [], flat)).toBe(false);
    const pitched: StructuralPiece = { ...roof, automatic: true,
      roofShape: { style: 'gable', axis: 0, heights: [0, 0.9, 0] } };
    expect(enemySightBlocked(above, below, [pitched], [], flat)).toBe(true);
    expect(enemySightBlocked({ x: -2, y: 3, z: 0 }, { x: 2, y: 3, z: 0 }, [pitched], [], flat)).toBe(true);
    expect(enemySightBlocked({ x: -2, y: 4, z: 0 }, { x: 2, y: 4, z: 0 }, [pitched], [], flat)).toBe(false);
  });
});
