import { describe, expect, it } from 'vitest';
import { connectionLayout, pavingBoundary, pavingBounds, roadCosts, roadSlots, type RoadSegment } from './roads';
import type { StructuralPiece } from './construction';
import { isSurfacePaint, paintColors, surfaceColor } from './paint';

describe('roads and paint', () => {
  it('connects straight, corner and junction road layouts', () => {
    const road = (x: number, z: number): RoadSegment => ({ id: `${x}-${z}`, kind: 'dirt', x, z, height: 0, rotation: 0, width: 2 });
    expect(connectionLayout(0, 0, roadSlots([road(-2, 0), road(2, 0)])).shape).toBe('straight');
    expect(connectionLayout(0, 0, roadSlots([road(0, -2), road(2, 0)])).shape).toBe('corner');
    expect(connectionLayout(0, 0, roadSlots([road(-2, 0), road(2, 0), road(0, -2)])).shape).toBe('junction');
  });

  it('has distinct road costs and bounded validated paint strokes', () => {
    expect(roadCosts.dirt.stone).toBe(0);
    expect(roadCosts.gravel.stone).toBe(2);
    expect(roadCosts.stone.stone).toBe(4);
    expect(isSurfacePaint({
      pieceId: 'wall-1', surface: 'front', color: paintColors.red.color,
      strokes: [{ x: 0.25, y: 0.6, color: paintColors.red.color, size: 0.1 }],
    })).toBe(true);
    expect(isSurfacePaint({
      pieceId: 'wall-1', surface: 'front', color: 'red',
      strokes: [],
    })).toBe(false);
  });

  it('keeps paving outside walls, refuses occupied cells and clips against matching edges', () => {
    const wall: StructuralPiece = { id: 'wall', kind: 'wall', x: -1, z: 0, y: 2, level: 0, rotation: 1, open: false };
    const floor: StructuralPiece = { ...wall, id: 'floor', kind: 'floor', x: -2, rotation: 0 };
    expect(pavingBoundary(0, 0, [wall, floor])).toEqual([wall]);
    expect(pavingBoundary(-2, 0, [wall, floor])).toBeNull();
    expect(pavingBounds(0, 0, 2, [wall])).toEqual({ minX: -0.92, maxX: 1, minZ: -1, maxZ: 1 });
    expect(pavingBounds(0, 0, 4.4, [wall])).toEqual({ minX: -1, maxX: 1, minZ: -1, maxZ: 1 });
    expect(pavingBounds(0, 0, 2, [{ ...wall, kind: 'woodGate' }]).minX).toBe(-0.85);
    expect(pavingBounds(0, 0, 2, [{ ...wall, kind: 'metalGate' }]).minX).toBe(-0.9);
  });

  it('preserves legacy strokes while validating whole-object color and restoration', () => {
    const legacy = { pieceId: 'wall', surface: 'front' as const, color: '#a94f43',
      strokes: [{ x: 0.5, y: 0.5, color: '#a94f43', size: 0.2 }] };
    expect(surfaceColor(legacy, '#abcdef')).toBe('#a94f43');
    expect(surfaceColor({ ...legacy, wholeColor: '#557d91' }, '#abcdef')).toBe('#557d91');
    expect(surfaceColor({ ...legacy, wholeColor: null }, '#abcdef')).toBe('#abcdef');
    expect(isSurfacePaint({ ...legacy, wholeColor: null })).toBe(true);
    expect(isSurfacePaint({ ...legacy, wholeColor: '#557d91' })).toBe(true);
    expect(isSurfacePaint({ ...legacy, wholeColor: 'blue' })).toBe(false);
    expect(legacy.strokes).toHaveLength(1);
  });
});
