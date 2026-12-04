import { enemySightBlocked } from '../../enemy-awareness';
import type { StructuralPiece } from '../../construction';
import type { SolidBuilding } from '../../physics';
import { planetDistanceMeters } from '../../planet';
import { structureFirePoint } from './spread';

type Point = { x: number; y: number; z: number };
export type VegetationFirePoint = Point & { id: string; fuel?: 'tree' | 'grass' };
type Brush = VegetationFirePoint;
type Fixture = SolidBuilding & { lit?: boolean };
export const BRUSH_FIRE_LIMIT = 2;
export const BRUSH_RELAY_RANGE = 3.5;
export type SavedBrushFire = { id: string; ticks: number; spreadSpent?: true };

export const BRUSH_BURN_TICKS = 3;

export function createBrushFire(deps: {
  structures: readonly StructuralPiece[];
  buildings: readonly Fixture[];
  playerPosition(): Point;
  heightAt(x: number, z: number): number;
  findFuel(source: Point, ignored: ReadonlySet<string>, range?: number, kind?: 'food' | 'wood' | 'grass'): Brush | undefined;
  loadedBrush(id: string): Brush | undefined;
  depleted(id: string): boolean;
  consume(id: string): void;
  save(): void;
}) {
  const active = new Map<string, Omit<SavedBrushFire, 'id'> & { brush?: Brush }>();
  let untilTick = 3;
  const isLocal = (point: Point, player: Point) => Math.abs(point.y - player.y) < 6 && planetDistanceMeters(point, player) < 18;
  return {
    reset() { active.clear(); untilTick = 3; },
    flames() {
      const player = deps.playerPosition();
      return Array.from(active.values()).flatMap(({ brush }) => brush && isLocal(brush, player) && !deps.depleted(brush.id) ? [brush] : []);
    },
    snapshot(): SavedBrushFire[] {
      return [...active].filter(([id]) => !deps.depleted(id)).map(([id, { ticks, spreadSpent }]) =>
        spreadSpent ? { id, ticks, spreadSpent } : { id, ticks });
    },
    restore(saved: readonly SavedBrushFire[]) {
      active.clear();
      untilTick = 3;
      for (const { id, ...fire } of saved) {
        if (!deps.depleted(id)) active.set(id, { ...fire, brush: deps.loadedBrush(id) });
      }
    },
    quench(id: string) { return active.delete(id); },
    update(dt: number) {
      untilTick -= dt;
      if (untilTick > 0) return;
      untilTick = 3;
      const player = deps.playerPosition();
      const local = (point: Point) => isLocal(point, player);
      let changed = false;
      for (const [id, fire] of active) {
        if (deps.depleted(id)) { active.delete(id); continue; }
        const brush = deps.loadedBrush(id);
        fire.brush = brush && local(brush) ? brush : undefined;
        if (!fire.brush || --fire.ticks > 0) continue;
        active.delete(id);
        deps.consume(id);
        changed = true;
      }
      const sources = [...deps.structures.filter(piece => piece.burning && local(piece)).slice(0, 4)
        .map(piece => ({ point: structureFirePoint(piece), piece, fixture: undefined })),
      ...deps.buildings.filter(fixture => fixture.kind === 'campfire' && fixture.lit && local(fixture)).slice(0, 4)
        .map(fixture => ({ point: { x: fixture.x, y: fixture.y + 0.5, z: fixture.z }, piece: undefined, fixture }))];
      if (active.size < BRUSH_FIRE_LIMIT) {
        const ignored = new Set(active.keys());
        const reachableFuel = (point: Point, piece?: StructuralPiece, fixture?: Fixture, range?: number, kind?: 'wood' | 'grass') => {
          const brush = deps.findFuel(point, ignored, range, kind);
          if (brush && local(brush) && !enemySightBlocked(point, brush, deps.structures.filter(other => other !== piece),
            deps.buildings.filter(other => other !== fixture), deps.heightAt)) return brush;
        };
        let ignited = false;
        for (const { point, piece, fixture } of sources) {
          const brush = reachableFuel(point, piece, fixture);
          if (!brush) continue;
          active.set(brush.id, { brush, ticks: BRUSH_BURN_TICKS });
          ignited = changed = true;
          break;
        }
        if (!ignited) for (const fire of active.values()) {
          if (fire.spreadSpent || !fire.brush) continue;
          const brush = reachableFuel(fire.brush, undefined, undefined, BRUSH_RELAY_RANGE,
            fire.brush.fuel === 'grass' ? 'grass' : undefined);
          if (!brush) continue;
          fire.spreadSpent = true;
          active.set(brush.id, { brush, ticks: BRUSH_BURN_TICKS, spreadSpent: true });
          changed = true;
          ignited = true;
          break;
        }
        if (!ignited) for (const { point, piece, fixture } of sources) {
          const tree = reachableFuel(point, piece, fixture, undefined, 'wood');
          if (!tree) continue;
          active.set(tree.id, { brush: tree, ticks: BRUSH_BURN_TICKS, spreadSpent: true });
          ignited = changed = true;
          break;
        }
        if (!ignited) for (const { point, piece, fixture } of sources) {
          const grass = reachableFuel(point, piece, fixture, undefined, 'grass');
          if (!grass) continue;
          active.set(grass.id, { brush: grass, ticks: BRUSH_BURN_TICKS });
          changed = true;
          break;
        }
      }
      if (changed) deps.save();
    },
  };
}
