import { PlanetTangentFrame, planetDistanceMeters } from '../../planet';

export type NavigationPoint = { x: number; z: number; y?: number; linkId?: string };
type Point = NavigationPoint;
export interface NpcNavigationLink {
  id: string;
  points: Array<Point & { y: number }>;
  /** Revalidate current support, access, hatch and full swept passage. */
  usable(): boolean;
  valid?(): boolean;
  /** Side-effect free planning may admit a closed, authorized passage. */
  prepare?(): boolean;
  finish?(): boolean;
  clearStep?(from: Point & { y: number }, to: Point & { y: number }, recovering?: boolean): boolean;
}
export const navigationDistance = (a: Point, b: Point) => Math.hypot(planetDistanceMeters(a, b), (a.y ?? 0) - (b.y ?? 0));

export interface NpcRouteSearch {
  /** No partial path is advertised as a route. Pending work resumes next tick. */
  status: 'pending' | 'found' | 'unreachable' | 'budget-exhausted';
  path: Point[];
  readonly visited: number;
  advance(expansions?: number): void;
}

/**
 * Incremental, regional A*. Every edge is swept with the caller's full body/
 * terrain query; diagonals cannot cut corners. Coordinates use a pole-safe
 * tangent frame. The bounded search graph belongs to one transient actor task.
 * Vertical movement is possible only through explicit, validated links.
 */
export function createNpcRouteSearch(from: Point, destination: Point,
  clear: (from: Point, to: Point) => boolean,
  options: { arrivalDistance?: number; spacing?: number; radius?: number; maxNodes?: number;
    canFinish?(point: Point): boolean; surface?(point: Point, fromY: number): number;
    links?: readonly NpcNavigationLink[] } = {}): NpcRouteSearch {
  const spacing = options.spacing ?? 0.8;
  const radius = options.radius ?? 48;
  const maxNodes = options.maxNodes ?? 1536;
  const arrival = options.arrivalDistance ?? 0.35;
  if (![spacing, radius, maxNodes, arrival, from.x, from.z, destination.x, destination.z].every(Number.isFinite)
    || spacing <= 0 || radius < spacing || !Number.isInteger(maxNodes) || maxNodes < 1 || arrival < 0) throw new RangeError('Invalid NPC search bounds');
  const frame = new PlanetTangentFrame(from);
  type Node = { x: number; z: number; point: Point; g: number; f: number; parent?: Node; via?: Point[]; closed: boolean };
  const nodes = new Map<string, Node>();
  // Full passages may contain dozens of capsule sweeps. Check once per bounded
  // search; actual transit still revalidates access and each short moving step.
  const linkUsability = new Map<string, boolean>();
  const open: Node[] = [];
  let finalVisited = 0;
  const key = (x: number, z: number, y?: number) => `${x},${z},${y === undefined ? '' : Math.round(y * 100)}`;
  const heuristic = (point: Point) => Math.max(0, navigationDistance(point, destination) - arrival);
  const start: Node = { x: 0, z: 0, point: { ...from }, g: 0, f: heuristic(from), closed: false };
  nodes.set(key(0, 0, from.y), start);
  open.push(start);
  const search: NpcRouteSearch = {
    status: planetDistanceMeters(from, destination) > radius + arrival ? 'budget-exhausted' : 'pending',
    path: [],
    get visited() { return finalVisited || nodes.size; },
    advance(expansions = 12) {
      for (let count = 0; count < Math.min(48, Math.max(0, Math.floor(expansions))) && search.status === 'pending'; count++) {
        if (!open.length) { finish('unreachable'); break; }
        let best = 0;
        for (let i = 1; i < open.length; i++) if (open[i].f < open[best].f) best = i;
        const current = open.splice(best, 1)[0];
        current.closed = true;
        const remaining = navigationDistance(current.point, destination);
        // Connect to the actual goal (not just the nearest grid node).
        const sameLevel = Math.abs((current.point.y ?? 0) - (destination.y ?? 0)) < 0.35;
        const arrived = sameLevel && remaining <= arrival && (options.canFinish?.(current.point) ?? true);
        if (arrived || (sameLevel && remaining <= spacing * 1.5 && clear(current.point, destination) && (options.canFinish?.(destination) ?? true))) {
          const path: Point[] = arrived ? [] : [{ ...destination }];
          for (let node: Node | undefined = current; node?.parent; node = node.parent) path.unshift(...(node.via ?? [node.point]));
          search.path = path;
          finish('found');
          break;
        }
        for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
          const x = current.x + dx, z = current.z + dz;
          if (Math.hypot(x, z) * spacing > radius) continue;
          const point: Point = frame.toPlanet({ x: x * spacing, z: z * spacing });
          if (current.point.y !== undefined) point.y = options.surface?.(point, current.point.y) ?? current.point.y;
          if (!Number.isFinite(point.y ?? 0) || Math.abs((point.y ?? 0) - (current.point.y ?? 0)) > 0.5) continue;
          const id = key(x, z, point.y);
          let next = nodes.get(id);
          if (!next) {
            if (nodes.size >= maxNodes) { finish('budget-exhausted'); return; }
            next = { x, z, point, g: Infinity, f: Infinity, closed: false };
            nodes.set(id, next);
          }
          const g = current.g + navigationDistance(current.point, next.point);
          if (next.closed || g >= next.g || !clear(current.point, next.point)) continue;
          next.g = g;
          next.f = g + heuristic(next.point);
          next.parent = current;
          if (!open.includes(next)) open.push(next);
        }
        for (const link of options.links ?? []) {
          const entry = link.points[0], exit = link.points.at(-1)!;
          if (navigationDistance(current.point, entry) > spacing * 1.5
            || planetDistanceMeters(from, exit) > radius || !clear(current.point, entry)
            || (link.valid && !link.valid())) continue;
          if (!linkUsability.has(link.id)) linkUsability.set(link.id, link.usable());
          if (!linkUsability.get(link.id)) continue;
          const id = `link:${link.id}`;
          let next = nodes.get(id);
          if (!next) {
            if (nodes.size >= maxNodes) { finish('budget-exhausted'); return; }
            const local = frame.toLocal(exit);
            next = { x: Math.round(local.x / spacing), z: Math.round(local.z / spacing), point: exit, g: Infinity, f: Infinity, closed: false };
            nodes.set(id, next);
          }
          const g = current.g + navigationDistance(current.point, entry)
            + link.points.slice(1).reduce((sum, point, i) => sum + navigationDistance(link.points[i], point), 0);
          if (next.closed || g >= next.g) continue;
          next.g = g; next.f = g + heuristic(exit); next.parent = current;
          next.via = [{ ...entry }, ...link.points.slice(1).map(point => ({ ...point, linkId: link.id }))];
          if (!open.includes(next)) open.push(next);
        }
      }
    },
  };
  function finish(status: NpcRouteSearch['status']) {
    search.status = status;
    finalVisited = nodes.size;
    // Found routes keep only plain waypoints, not a per-actor explored graph.
    nodes.clear(); linkUsability.clear(); open.length = 0;
  }
  return search;
}
