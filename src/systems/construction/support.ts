import { FLOOR_HEIGHT, isBeam, isDoor, isEdgePiece, isFloorPiece, isLadder, isPost, isRoomWall, isWindow, type PieceKind, type StructuralPiece } from '../../construction';
import { furnitureFloor, isFurniture } from './furniture';

type Support = 'yes' | 'no' | 'unavailable';
const HEIGHT_TOLERANCE = 0.05;
const GROUND_TOLERANCE = 0.35;

export function isSupportedEdge(kind: PieceKind) {
  return isEdgePiece(kind) && !isDoor(kind) && !isWindow(kind);
}

function indexPieces(pieces: readonly StructuralPiece[]) {
  const floors = new Map<string, StructuralPiece[]>();
  const walls = new Map<string, StructuralPiece[]>();
  const edges = new Map<string, StructuralPiece[]>();
  const posts = new Map<string, StructuralPiece[]>();
  const beams = new Map<string, StructuralPiece[]>();
  const key = (x: number, z: number) => `${x},${z}`;
  for (const piece of pieces) {
    const index = isFloorPiece(piece.kind) ? floors : isRoomWall(piece.kind) ? walls : isSupportedEdge(piece.kind) ? edges
      : isPost(piece.kind) ? posts : isBeam(piece.kind) ? beams : null;
    if (!index) continue;
    const position = key(piece.x, piece.z);
    const entries = index.get(position) ?? [];
    entries.push(piece);
    index.set(position, entries);
  }
  return { floors, walls, edges, posts, beams, key };
}

function supportIndex({ floors, walls, edges, posts, beams, key }: ReturnType<typeof indexPieces>, heightAt: (x: number, z: number) => number) {
  const directMemo = new Map<StructuralPiece, Support>();
  const floorMemo = new Map<StructuralPiece, Support>();
  const postMemo = new Map<StructuralPiece, Support>();
  const beamMemo = new Map<StructuralPiece, Support>();
  let depth = 0;
  const atHeight = (list: StructuralPiece[] | undefined, y: number) =>
    (list ?? []).filter(piece => Math.abs(piece.y - y) < HEIGHT_TOLERANCE);
  const any = (results: Support[]): Support => results.includes('yes') ? 'yes'
    : results.includes('unavailable') ? 'unavailable' : 'no';
  const both = (a: Support, b: Support): Support => a === 'no' || b === 'no' ? 'no'
    : a === 'unavailable' || b === 'unavailable' ? 'unavailable' : 'yes';

  function grounded(piece: StructuralPiece): Support {
    const height = heightAt(piece.x, piece.z);
    return !Number.isFinite(height) ? 'unavailable'
      : Math.abs(height - piece.y) <= GROUND_TOLERANCE ? 'yes' : 'no';
  }

  function wallSupported(wall: StructuralPiece): Support {
    const ground = grounded(wall);
    if (ground === 'yes') return ground;
    const offsets = wall.rotation === 0 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
    const beneath = offsets.flatMap(([dx, dz]) => atHeight(floors.get(key(wall.x + dx, wall.z + dz)), wall.y));
    return any([ground, ...beneath.map(floorSupported)]);
  }

  function postSupported(post: StructuralPiece): Support {
    const cached = postMemo.get(post);
    if (cached) return cached;
    if (depth >= 32) return 'unavailable';
    depth++;
    try {
      const ground = grounded(post);
      if (ground === 'yes') { postMemo.set(post, ground); return ground; }
      const lower = atHeight(posts.get(key(post.x, post.z)), post.y - FLOOR_HEIGHT);
      const adjacent = [-1, 1].flatMap(dx => [-1, 1].flatMap(dz =>
        atHeight(floors.get(key(post.x + dx, post.z + dz)), post.y)));
      const result = any([ground, ...lower.map(postSupported), ...adjacent.map(floorSupported)]);
      postMemo.set(post, result);
      return result;
    } finally { depth--; }
  }

  function beamSupported(beam: StructuralPiece): Support {
    const cached = beamMemo.get(beam);
    if (cached) return cached;
    const offsets = beam.rotation === 0 ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]];
    const [first, second] = offsets.map(([dx, dz]) =>
      any(atHeight(posts.get(key(beam.x + dx, beam.z + dz)), beam.y).map(postSupported)));
    const result = both(first, second);
    beamMemo.set(beam, result);
    return result;
  }

  function directFloorSupported(floor: StructuralPiece): Support {
    const cached = directMemo.get(floor);
    if (cached) return cached;
    const ground = grounded(floor);
    if (ground === 'yes') { directMemo.set(floor, ground); return ground; }
    const wallY = floor.y - FLOOR_HEIGHT;
    const wallAt = (x: number, z: number, rotation: number) => any([
      ...atHeight(walls.get(key(x, z)), wallY).filter(wall => wall.rotation === rotation).map(wallSupported),
      ...atHeight(beams.get(key(x, z)), wallY).filter(beam => beam.rotation === rotation).map(beamSupported),
    ]);
    const north = wallAt(floor.x, floor.z - 1, 0);
    const south = wallAt(floor.x, floor.z + 1, 0);
    const west = wallAt(floor.x - 1, floor.z, 1);
    const east = wallAt(floor.x + 1, floor.z, 1);
    const result = any([ground, both(north, south), both(west, east)]);
    directMemo.set(floor, result);
    return result;
  }

  function floorSupported(floor: StructuralPiece): Support {
    const cached = floorMemo.get(floor);
    if (cached) return cached;
    if (depth >= 32) return 'unavailable';
    depth++;
    try {
      const direct = directFloorSupported(floor);
      if (direct === 'yes') { floorMemo.set(floor, direct); return direct; }
      const neighbours = [[-2, 0], [2, 0], [0, -2], [0, 2]]
        .flatMap(([dx, dz]) => atHeight(floors.get(key(floor.x + dx, floor.z + dz)), floor.y));
      const result = any([direct, ...neighbours.map(directFloorSupported)]);
      floorMemo.set(floor, result);
      return result;
    } finally {
      depth--;
    }
  }

  return { floorSupported, wallSupported, postSupported, beamSupported, floors, walls, edges, posts, beams, atHeight, key };
}

function placementProblem(
  piece: StructuralPiece, heightAt: (x: number, z: number) => number, lookup: () => ReturnType<typeof indexPieces>,
): string | null {
  const ground = heightAt(piece.x, piece.z);
  if (!isBeam(piece.kind) && Number.isFinite(ground) && Math.abs(ground - piece.y) <= GROUND_TOLERANCE) return null;
  const index = supportIndex(lookup(), heightAt);
  const support = isFloorPiece(piece.kind) ? index.floorSupported(piece) : isPost(piece.kind) ? index.postSupported(piece)
    : isBeam(piece.kind) ? index.beamSupported(piece) : index.wallSupported(piece);
  return support === 'unavailable' ? 'Cannot verify structural support'
    : support === 'no' ? isBeam(piece.kind) ? 'Build supported posts at both ends of the beam'
      : isPost(piece.kind) ? 'Build a supported floor or post below this post'
      : isFloorPiece(piece.kind) ? 'Build supports before placing this floor'
      : isRoomWall(piece.kind) ? 'Build a supported floor before placing this wall'
        : 'Build a supported floor before placing this edge' : null;
}

export function floorPlacementProblem(
  floor: StructuralPiece, pieces: readonly StructuralPiece[], heightAt: (x: number, z: number) => number,
): string | null {
  return placementProblem(floor, heightAt, () => indexPieces(pieces));
}

export function createPlacementSupportChecker() {
  let cached: { pieces: readonly StructuralPiece[]; length: number; revision: number; lookup: ReturnType<typeof indexPieces> } | undefined;
  return (piece: StructuralPiece, pieces: readonly StructuralPiece[], revision: number, heightAt: (x: number, z: number) => number) =>
    placementProblem(piece, heightAt, () => {
      if (!cached || cached.pieces !== pieces || cached.length !== pieces.length || cached.revision !== revision) {
        cached = { pieces, length: pieces.length, revision, lookup: indexPieces(pieces) };
      }
      return cached.lookup;
    });
}

export function supportRemovalProblem(
  removed: StructuralPiece, before: readonly StructuralPiece[], after: readonly StructuralPiece[],
  heightAt: (x: number, z: number) => number,
): string | null {
  if (!isRoomWall(removed.kind) && !isFloorPiece(removed.kind)
    && !isPost(removed.kind) && !isBeam(removed.kind)) return null;
  if (isFloorPiece(removed.kind)) {
    if (after.some(piece => isFurniture(piece.kind) && piece.x === removed.x && piece.z === removed.z
      && Math.abs(piece.y - removed.y) < HEIGHT_TOLERANCE
      && furnitureFloor(piece, before) === removed && !furnitureFloor(piece, after))) {
      return 'Remove furniture before its supporting floor';
    }
    const ascents = after.filter(piece => (isLadder(piece.kind) || piece.kind === 'stairs') && piece.x === removed.x && piece.z === removed.z
      && Math.abs(piece.y - removed.y) < HEIGHT_TOLERANCE);
    if (ascents.length) {
      const ground = heightAt(removed.x, removed.z);
      if (!Number.isFinite(ground)) return 'Cannot verify structural support';
      if (Math.abs(ground - removed.y) > 0.25
        && !after.some(piece => isFloorPiece(piece.kind) && piece.x === removed.x && piece.z === removed.z
          && Math.abs(piece.y - removed.y) < HEIGHT_TOLERANCE && !(piece.kind === 'hatch' && piece.open))) {
        return isLadder(ascents[0].kind) ? 'Remove the ladder before its supporting floor'
          : 'Remove the stairs before their supporting floor';
      }
    }
  }
  const previous = supportIndex(indexPieces(before), heightAt);
  const next = supportIndex(indexPieces(after), heightAt);
  const remaining = new Set(after);
  const queue = [removed];
  const visited = new Set(queue);
  const add = (pieces: StructuralPiece[]) => {
    for (const piece of pieces) {
      if (!visited.has(piece)) { visited.add(piece); queue.push(piece); }
    }
  };
  // Follow every possible upward or lateral dependency; never inspect unrelated terrain.
  for (let i = 0; i < queue.length; i++) {
    const piece = queue[i];
    if (isFloorPiece(piece.kind)) {
      for (const [dx, dz] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
        add(previous.atHeight(previous.floors.get(previous.key(piece.x + dx, piece.z + dz)), piece.y));
      }
      for (const [dx, dz, rotation] of [[0, -1, 0], [0, 1, 0], [-1, 0, 1], [1, 0, 1]]) {
        add(previous.atHeight(previous.walls.get(previous.key(piece.x + dx, piece.z + dz)), piece.y)
          .filter(wall => wall.rotation === rotation));
        add(previous.atHeight(previous.edges.get(previous.key(piece.x + dx, piece.z + dz)), piece.y)
          .filter(edge => edge.rotation === rotation));
      }
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
        add(previous.atHeight(previous.posts.get(previous.key(piece.x + dx, piece.z + dz)), piece.y));
      }
    } else if (isPost(piece.kind)) {
      add(previous.atHeight(previous.posts.get(previous.key(piece.x, piece.z)), piece.y + FLOOR_HEIGHT));
      for (const [dx, dz, rotation] of [[-1, 0, 0], [1, 0, 0], [0, -1, 1], [0, 1, 1]]) {
        add(previous.atHeight(previous.beams.get(previous.key(piece.x + dx, piece.z + dz)), piece.y)
          .filter(beam => beam.rotation === rotation));
      }
    } else if (isRoomWall(piece.kind) || isBeam(piece.kind)) {
      const offsets = piece.rotation === 0 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
      for (const [dx, dz] of offsets) {
        add(previous.atHeight(previous.floors.get(previous.key(piece.x + dx, piece.z + dz)), piece.y + FLOOR_HEIGHT));
      }
    }
  }
  const dependents = [...queue.filter(piece => isFloorPiece(piece.kind)), ...queue.filter(piece => !isFloorPiece(piece.kind))];
  for (const piece of dependents) {
    if (!remaining.has(piece)) continue;
    const isFloor = isFloorPiece(piece.kind);
    const check = (index: typeof previous) => isFloor ? index.floorSupported(piece)
      : isPost(piece.kind) ? index.postSupported(piece)
        : isBeam(piece.kind) ? index.beamSupported(piece) : index.wallSupported(piece);
    const wasSupported = check(previous);
    if (wasSupported === 'unavailable') return 'Cannot verify structural support';
    if (wasSupported === 'no') continue;
    const isSupported = check(next);
    if (isSupported === 'unavailable') return 'Cannot verify structural support';
    if (isSupported === 'no') return isFloor ? 'Remove supported floors before this piece'
      : isPost(piece.kind) ? 'Remove supported posts before this piece'
        : isBeam(piece.kind) ? 'Remove supported beams before this piece'
          : isRoomWall(piece.kind) ? 'Remove supported walls before this piece' : 'Remove supported edges before this piece';
  }
  return null;
}
