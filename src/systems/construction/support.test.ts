import { describe, expect, it } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { floorPlacementProblem, supportRemovalProblem } from './support';

const piece = (id: string, kind: StructuralPiece['kind'], x: number, y: number, z: number,
  rotation: StructuralPiece['rotation'] = 0): StructuralPiece =>
  ({ id, kind, x, y, z, rotation, level: Math.round((y - 1) / 2.4), open: false });
const ground = () => 1;

describe('structural support during placement', () => {
  it('supports roof panels on founded opposite walls/beams and allows only one panel of overhang', () => {
    const roof = piece('roof', 'roof', 0, 1, 0);
    const north = piece('north', 'wall', 0, 1, -1), south = piece('south', 'wall', 0, 1, 1);
    expect(floorPlacementProblem(roof, [], ground)).toBe('Build supported walls or beams before placing this roof');
    expect(floorPlacementProblem(roof, [north, south], ground)).toBeNull();
    expect(floorPlacementProblem(piece('near', 'roof', 2, 1, 0), [roof, north, south], ground)).toBeNull();
    expect(floorPlacementProblem(piece('far', 'roof', 4, 1, 0),
      [roof, north, south, piece('near', 'roof', 2, 1, 0)], ground)).not.toBeNull();
    expect(floorPlacementProblem(roof, [north, south], () => NaN)).toBe('Cannot verify structural support');
    const posts = [piece('a', 'woodPost', -1, 1, -1), piece('b', 'metalPost', 1, 1, -1),
      piece('c', 'metalPost', -1, 1, 1), piece('d', 'woodPost', 1, 1, 1)];
    expect(floorPlacementProblem(roof, [...posts, { ...north, kind: 'woodBeam' }, { ...south, kind: 'metalBeam' }], ground)).toBeNull();
  });
  it('prevents removing a floor beneath furniture', () => {
    const floor = piece('floor', 'floor', 0, 1, 0);
    const table = piece('table', 'woodTable', 0, 1, 0);
    expect(supportRemovalProblem(floor, [floor, table], [table], ground)).toBe('Remove furniture before its supporting floor');
    expect(supportRemovalProblem(floor, [floor, table], [], ground)).toBeNull();
  });

  it('keeps mounted lights attached to their backing and drops them when the backing breaks', () => {
    const wall = { ...piece('wall', 'wall', 0, 1, 1), rotation: 0 as const };
    const light = { ...wall, id: 'mounted', kind: 'wallLight' as const, rotation: 2 as const };
    const before = [wall, light];
    expect(supportRemovalProblem(wall, before, [light], ground)).toBe('Remove the light before its mounting surface');
    const collapsed: StructuralPiece[] = [];
    expect(supportRemovalProblem(wall, before, [light], ground, dependent => collapsed.push(dependent))).toBeNull();
    expect(collapsed).toEqual([light]);
  });

  it('requires ground or founded opposing walls, and permits only one cell of overhang', () => {
    const upper = piece('upper', 'floor', 0, 3.4, 0);
    const walls = [piece('north', 'wall', 0, 1, -1), piece('south', 'doorframe', 0, 1, 1)];
    expect(floorPlacementProblem(upper, [], ground)).toBe('Build supports before placing this floor');
    expect(floorPlacementProblem(upper, walls, ground)).toBeNull();
    expect(floorPlacementProblem(piece('near', 'floor', 2, 3.4, 0), [...walls, upper], ground)).toBeNull();
    expect(floorPlacementProblem(piece('far', 'floor', 4, 3.4, 0), [...walls, upper,
      piece('near', 'floor', 2, 3.4, 0)], ground)).toBe('Build supports before placing this floor');
    expect(floorPlacementProblem(piece('ground', 'floor', 0, 1, 0), [], ground)).toBeNull();
    expect(floorPlacementProblem(upper, walls, () => NaN)).toBe('Cannot verify structural support');
  });

  it('requires founded posts at both ends of each beam and opposite beams under the floor', () => {
    const posts = [
      piece('nw', 'woodPost', -1, 1, -1), piece('ne', 'woodPost', 1, 1, -1),
      piece('sw', 'woodPost', -1, 1, 1), piece('se', 'woodPost', 1, 1, 1),
    ];
    const north = piece('north', 'woodBeam', 0, 1, -1);
    const south = piece('south', 'woodBeam', 0, 1, 1);
    const floor = piece('upper', 'floor', 0, 3.4, 0);
    expect(floorPlacementProblem(north, posts.slice(0, 1), ground)).toBe('Build supported posts at both ends of the beam');
    expect(floorPlacementProblem(north, posts, ground)).toBeNull();
    expect(floorPlacementProblem(floor, [...posts, north], ground)).toBe('Build supports before placing this floor');
    expect(floorPlacementProblem(floor, [...posts, north, south], ground)).toBeNull();
    expect(floorPlacementProblem(north, posts, () => NaN)).toBe('Cannot verify structural support');
  });

  it('supports upper posts on founded floors or posts, not on unrelated or floating pieces', () => {
    const post = piece('upper-post', 'woodPost', 1, 3.4, 1);
    const below = piece('lower-post', 'woodPost', 1, 1, 1);
    const floor = piece('floor', 'floor', 0, 3.4, 0);
    const walls = [piece('north', 'wall', 0, 1, -1), piece('south', 'wall', 0, 1, 1)];
    expect(floorPlacementProblem(post, [], ground)).toBe('Build a supported floor or post below this post');
    expect(floorPlacementProblem(post, [below], ground)).toBeNull();
    expect(floorPlacementProblem(post, [floor], ground)).toBe('Build a supported floor or post below this post');
    expect(floorPlacementProblem(post, [floor, ...walls], ground)).toBeNull();
  });

  it.each(['halfWall', 'porchRailing', 'woodFence', 'metalFenceLow', 'stoneBarrier'] as const)(
    'requires a grounded or supported floor beneath an elevated %s', kind => {
      const edge = piece('edge', kind, 0, 3.4, -1);
      const floor = piece('floor', 'floor', 0, 3.4, 0);
      const supports = [piece('north', 'wall', 0, 1, -1), piece('south', 'wall', 0, 1, 1)];
      expect(floorPlacementProblem(edge, [], ground)).toBe('Build a supported floor before placing this edge');
      expect(floorPlacementProblem(edge, [floor], ground)).toBe('Build a supported floor before placing this edge');
      expect(floorPlacementProblem(edge, [floor, ...supports], ground)).toBeNull();
      expect(floorPlacementProblem(edge, [], () => NaN)).toBe('Cannot verify structural support');
      expect(floorPlacementProblem(piece('ground', kind, 0, 1, -1), [], ground)).toBeNull();
    });

  it('accepts rotated opposite beams and mixed independent wall support', () => {
    const posts = [
      piece('nw', 'woodPost', -1, 1, -1), piece('ne', 'woodPost', 1, 1, -1),
      piece('sw', 'woodPost', -1, 1, 1), piece('se', 'woodPost', 1, 1, 1),
    ];
    const west = piece('west', 'woodBeam', -1, 1, 0, 1);
    const east = piece('east', 'woodBeam', 1, 1, 0, 1);
    const floor = piece('upper', 'floor', 0, 3.4, 0);
    const wall = piece('east-wall', 'wall', 1, 1, 0, 1);
    expect(floorPlacementProblem(west, posts, ground)).toBeNull();
    expect(floorPlacementProblem(floor, [...posts, west, east], ground)).toBeNull();
    expect(floorPlacementProblem(floor, [...posts, west, wall], ground)).toBeNull();
    const pieces = [...posts, west, east, wall, floor];
    expect(supportRemovalProblem(east, pieces, pieces.filter(value => value !== east), ground)).toBeNull();
  });

  it('supports mixed metal and wood posts and beams and protects their dependencies', () => {
    const posts = [
      piece('nw', 'metalPost', -1, 1, -1), piece('ne', 'woodPost', 1, 1, -1),
      piece('sw', 'woodPost', -1, 1, 1), piece('se', 'metalPost', 1, 1, 1),
    ];
    const north = piece('north', 'metalBeam', 0, 1, -1);
    const south = piece('south', 'woodBeam', 0, 1, 1);
    const floor = piece('upper', 'floor', 0, 3.4, 0);
    const pieces = [...posts, north, south, floor];
    expect(floorPlacementProblem(north, posts, ground)).toBeNull();
    expect(floorPlacementProblem(floor, pieces, ground)).toBeNull();
    expect(supportRemovalProblem(posts[0], pieces, pieces.filter(value => value !== posts[0]), ground))
      .toBe('Remove supported floors before this piece');
    expect(supportRemovalProblem(north, pieces, pieces.filter(value => value !== north), ground))
      .toBe('Remove supported floors before this piece');
  });
});

describe('structural support during removal', () => {
  it('guards previously supported manual roof panels but preserves unsupported legacy panels', () => {
    const roof = piece('roof', 'roof', 0, 1, 0);
    const near = piece('near', 'roof', 2, 1, 0);
    const north = piece('north', 'wall', 0, 1, -1), south = piece('south', 'wall', 0, 1, 1);
    const pieces = [roof, near, north, south];
    expect(supportRemovalProblem(north, pieces, pieces.filter(value => value !== north), ground))
      .toBe('Remove supported roofs before this piece');
    expect(supportRemovalProblem(roof, pieces, pieces.filter(value => value !== roof), ground))
      .toBe('Remove supported roofs before this piece');
    expect(supportRemovalProblem(north, [roof, north], [roof], ground)).toBeNull();
    expect(supportRemovalProblem(near, pieces, pieces.filter(value => value !== near), ground)).toBeNull();
    expect(supportRemovalProblem(north, pieces, pieces.filter(value => value !== north), () => NaN))
      .toBe('Cannot verify structural support');
  });

  it.each([0, 1, 2, 3] as const)('protects a ladder hatch and landing in rotation %s but not incomplete legacy ladders', rotation => {
    const ladder = piece('ladder', 'woodLadder', 0, 1, 0, rotation);
    const hatch = piece('hatch', 'hatch', 0, 3.4, 0);
    const coordinates = [[0, 2], [2, 0], [0, -2], [-2, 0]][rotation];
    const landing = piece('landing', 'floor', coordinates[0], 3.4, coordinates[1]);
    const pieces = [ladder, hatch, landing];
    for (const removed of [hatch, landing]) {
      expect(supportRemovalProblem(removed, pieces, pieces.filter(value => value !== removed), ground))
        .toBe('Remove the ladder before its hatch or landing');
    }
    expect(supportRemovalProblem(hatch, [ladder, hatch], [ladder], ground)).toBeNull();
    expect(supportRemovalProblem(landing, [ladder, landing], [ladder], ground)).toBeNull();
  });
  it('protects posts, beams and upper floors through their support chain', () => {
    const posts = [
      piece('nw', 'woodPost', -1, 1, -1), piece('ne', 'woodPost', 1, 1, -1),
      piece('sw', 'woodPost', -1, 1, 1), piece('se', 'woodPost', 1, 1, 1),
    ];
    const north = piece('north', 'woodBeam', 0, 1, -1);
    const south = piece('south', 'woodBeam', 0, 1, 1);
    const upper = piece('upper', 'floor', 0, 3.4, 0);
    const pieces = [...posts, north, south, upper];
    expect(supportRemovalProblem(posts[0], pieces, pieces.filter(value => value !== posts[0]), ground))
      .toBe('Remove supported floors before this piece');
    expect(supportRemovalProblem(north, pieces, pieces.filter(value => value !== north), ground))
      .toBe('Remove supported floors before this piece');
    const withoutFloor = pieces.filter(value => value !== upper);
    expect(supportRemovalProblem(posts[0], withoutFloor, withoutFloor.filter(value => value !== posts[0]), ground))
      .toBe('Remove supported beams before this piece');
    expect(supportRemovalProblem(north, withoutFloor, withoutFloor.filter(value => value !== north), ground)).toBeNull();
  });

  it('protects stacked posts and posts supported by a floor', () => {
    const lower = piece('lower', 'woodPost', 1, 1, 1);
    const upper = piece('upper', 'woodPost', 1, 3.4, 1);
    expect(supportRemovalProblem(lower, [lower, upper], [upper], ground)).toBe('Remove supported posts before this piece');
    const floor = piece('floor', 'floor', 0, 3.4, 0);
    const walls = [piece('north', 'wall', 0, 1, -1), piece('south', 'wall', 0, 1, 1)];
    const pieces = [...walls, floor, upper];
    expect(supportRemovalProblem(floor, pieces, pieces.filter(value => value !== floor), ground))
      .toBe('Remove supported posts before this piece');
  });

  it('prevents removing one of two grounded walls supporting an upper floor and its one-cell overhang', () => {
    const north = piece('north', 'wall', 0, 1, -1);
    const south = piece('south', 'doorframe', 0, 1, 1);
    const upper = piece('upper', 'floor', 0, 3.4, 0);
    const overhang = piece('overhang', 'floor', 2, 3.4, 0);
    const pieces = [north, south, upper, overhang];
    expect(supportRemovalProblem(north, pieces, pieces.filter(value => value !== north), ground))
      .toBe('Remove supported floors before this piece');
    expect(supportRemovalProblem(overhang, pieces, pieces.filter(value => value !== overhang), ground)).toBeNull();
  });

  it('allows removal if an independent opposite pair remains', () => {
    const north = piece('north', 'wall', 0, 1, -1);
    const pieces = [north, piece('south', 'wall', 0, 1, 1), piece('west', 'stoneWall', -1, 1, 0, 1),
      piece('east', 'windowframe', 1, 1, 0, 1), piece('upper', 'floor', 0, 3.4, 0)];
    expect(supportRemovalProblem(north, pieces, pieces.filter(value => value !== north), ground)).toBeNull();
  });

  it('protects supported higher storeys and does not newly prohibit unrelated legacy floating floors', () => {
    const north = piece('north', 'wall', 0, 1, -1);
    const south = piece('south', 'wall', 0, 1, 1);
    const upper = piece('upper', 'floor', 0, 3.4, 0);
    const higherNorth = piece('higher-north', 'wall', 0, 3.4, -1);
    const higherSouth = piece('higher-south', 'wall', 0, 3.4, 1);
    const higher = piece('higher', 'floor', 0, 5.8, 0);
    const pieces = [north, south, upper, higherNorth, higherSouth, higher];
    expect(supportRemovalProblem(upper, pieces, pieces.filter(value => value !== upper), ground))
      .toBe('Remove supported floors before this piece');
    const floating = piece('legacy', 'floor', 10, 5.8, 0);
    expect(supportRemovalProblem(north, [north, floating], [floating], ground)).toBeNull();
  });

  it('prevents removing the only support of a raised wall, but leaves unrelated legacy walls alone', () => {
    const north = piece('north', 'wall', 0, 1, -1);
    const south = piece('south', 'wall', 0, 1, 1);
    const floor = piece('upper', 'floor', 0, 3.4, 0);
    const wall = piece('wall', 'windowframe', 0, 3.4, -1);
    const legacy = piece('legacy', 'wall', 20, 3.4, 19);
    const pieces = [north, south, floor, wall, legacy];
    expect(supportRemovalProblem(floor, pieces, pieces.filter(value => value !== floor), ground))
      .toBe('Remove supported walls before this piece');
    expect(supportRemovalProblem(wall, pieces, pieces.filter(value => value !== wall), ground)).toBeNull();
  });

  it('protects elevated edges and ignores unsupported legacy edges', () => {
    const walls = [piece('north', 'wall', 0, 1, -1), piece('south', 'wall', 0, 1, 1)];
    const floor = piece('floor', 'floor', 0, 3.4, 0);
    const railing = piece('railing', 'porchRailing', 1, 3.4, 0, 1);
    const legacy = piece('legacy', 'halfWall', 20, 3.4, 19);
    const pieces = [...walls, floor, railing, legacy];
    expect(supportRemovalProblem(floor, pieces, pieces.filter(value => value !== floor), ground))
      .toBe('Remove supported edges before this piece');
    expect(supportRemovalProblem(railing, pieces, pieces.filter(value => value !== railing), ground)).toBeNull();
    expect(supportRemovalProblem(floor, [floor, legacy], [legacy], ground)).toBeNull();
  });

  it('fails closed if the terrain needed to check support is unavailable', () => {
    const north = piece('north', 'wall', 0, 1, -1);
    const upper = piece('upper', 'floor', 0, 3.4, 0);
    expect(supportRemovalProblem(north, [north, upper], [upper], () => NaN))
      .toBe('Cannot verify structural support');
  });

  it.each(['woodLadder', 'metalLadder'] as const)('protects the floor under an elevated %s', kind => {
    const floor = piece('floor', 'floor', 0, 3.4, 0);
    const ladder = piece('ladder', kind, 0, 3.4, 0);
    expect(supportRemovalProblem(floor, [floor, ladder], [ladder], ground))
      .toBe('Remove the ladder before its supporting floor');
    expect(supportRemovalProblem(floor, [floor, ladder], [ladder], () => NaN))
      .toBe('Cannot verify structural support');
    expect(supportRemovalProblem(floor, [floor, ladder], [ladder], () => 3.4)).toBeNull();
    expect(supportRemovalProblem(floor, [floor, ladder], [], ground)).toBeNull();
  });

  it('protects the floor under elevated stairs but not stairs founded on ground', () => {
    const floor = piece('floor', 'floor', 0, 3.4, 0);
    const stairs = piece('stairs', 'stairs', 0, 3.4, 0);
    expect(supportRemovalProblem(floor, [floor, stairs], [stairs], ground))
      .toBe('Remove the stairs before their supporting floor');
    expect(supportRemovalProblem(floor, [floor, stairs], [stairs], () => NaN))
      .toBe('Cannot verify structural support');
    expect(supportRemovalProblem(floor, [floor, stairs], [stairs], () => 3.4)).toBeNull();
  });

  it('does not sample unrelated structures or block removal because their terrain is unavailable', () => {
    const north = piece('north', 'wall', 0, 1, -1);
    const pieces = [north, piece('south', 'wall', 0, 1, 1), piece('west', 'wall', -1, 1, 0, 1),
      piece('east', 'wall', 1, 1, 0, 1), piece('upper', 'floor', 0, 3.4, 0),
      ...Array.from({ length: 5000 }, (_, i) => piece(`distant-${i}`, 'floor', 10000 + i * 2, 1, 0))];
    let samples = 0;
    const heightAt = (x: number) => { samples++; return x >= 10000 ? NaN : 1; };
    expect(supportRemovalProblem(north, pieces, pieces.filter(value => value !== north), heightAt)).toBeNull();
    expect(samples).toBeLessThan(50);
  });
});
