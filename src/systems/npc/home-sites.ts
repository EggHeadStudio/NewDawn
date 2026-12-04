import { movePlanetPosition, planetDistanceMeters } from '../../planet';
import type { StructuralPiece } from '../../construction';
import type { WorkerState } from './workers';
import { isNpcHomeBuildState, type NpcHomeSite } from './home-state';

export interface NpcHomeSiteDependencies {
  readonly structures: readonly StructuralPiece[];
  workers(): readonly WorkerState[];
  heightAt(x: number, z: number): number;
  /**
   * Required fail-closed world query over the 3m reservation (including entrance).
   * Exclude roads, station radius, buildings, resources, vehicles and living bodies.
   * Ignore only this worker and its exact, already-built plan pieces.
   */
  siteClear(site: NpcHomeSite, worker: WorkerState): boolean;
  canSettle?(workerId: string, point: { x: number; z: number }): boolean;
}

export function npcHomeSiteProblem(site: NpcHomeSite, worker: WorkerState,
  deps: NpcHomeSiteDependencies, ownPieceIds: ReadonlySet<string> = new Set()): string | null {
  const expanded = worker.homeBuild?.version !== 1;
  for (const dx of (expanded ? [-2.25, -1.25, 0, 1.25, 2.25, 3.25, 4.25] : [-2.25, -1.25, 0, 1.25, 2.25])) for (const dz of [-2.25, -1.25, 0, 1.25, 2.25]) {
    const height = deps.heightAt(site.x + dx, site.z + dz);
    if (!Number.isFinite(height) || height <= 0.6 || Math.abs(height - site.y) > 0.2) return 'Unsuitable terrain';
  }
  if (deps.structures.some(piece => !ownPieceIds.has(piece.id) && planetDistanceMeters(piece, site) < (expanded ? 6 : 4))) {
    return 'Existing property is protected';
  }
  if (deps.workers().some(other => other !== worker && other.id !== worker.id && other.homeBuild
    && ((other.health ?? 100) > 0 || other.homeBuild.stage > 0)
    && planetDistanceMeters(other.homeBuild.site, site) < (expanded || other.homeBuild.version === 2 ? 10 : 6))) return 'Site reserved';
  return deps.siteClear(site, worker) ? null : 'Site obstructed or unavailable';
}

/** Fixed budget, deterministic staggered search; caller throttles retries. */
export function findNpcHomeSite(worker: WorkerState, deps: NpcHomeSiteDependencies, sequence = 0): NpcHomeSite | null {
  for (let attempt = 0; attempt < 24; attempt++) {
    const index = (sequence * 24 + attempt) % 72;
    const point = movePlanetPosition(worker, (worker.appearanceSeed % 360) + (index % 24) * 15, 8 + Math.floor(index / 24) * 6);
    const site = { x: Math.round(point.x / 2) * 2, z: Math.round(point.z / 2) * 2, y: 0 };
    site.y = Math.round(deps.heightAt(site.x, site.z) * 4) / 4;
    if (isNpcHomeBuildState({ version: 1, site, stage: 0, workSeconds: 0 })
      && !npcHomeSiteProblem(site, worker, deps)
      && (!deps.canSettle || deps.canSettle(worker.id, site))) return site;
  }
  return null;
}
