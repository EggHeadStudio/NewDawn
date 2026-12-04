import { addPiece, isFloorPiece, pieceCosts, type StructuralPiece } from '../../construction';
import { floorPlacementProblem } from '../construction/support';
import { movePlanetPosition, planetBearingDegrees, planetDistanceMeters } from '../../planet';
import { NPC_BUILD_SECONDS, NPC_MATERIAL_CAPACITY, type BuilderMaterial, type NpcHomeSite } from './home-state';
import { matchesNpcHomePiece, npcHomePlan, npcHomeSupportPiece, npcHomeWorkPoint } from './home-plan';
import { findNpcHomeSite, npcHomeSiteProblem, type NpcHomeSiteDependencies } from './home-sites';
import type { WorkerState } from './workers';

export interface NpcTaskPoint { x: number; y: number; z: number }
export type NpcShelterDestination = (worker: WorkerState, reason: 'rest' | 'danger') => NpcTaskPoint | null;
export interface NpcHomeBuilderContext {
  position: NpcTaskPoint;
  active: boolean;
  gameMinutes: number;
  danger: boolean;
}
export interface NpcHomeBuilderIntent {
  activity: 'gathering' | 'building' | 'waiting' | 'sheltering';
  destination?: NpcTaskPoint;
  issue?: string;
}
export interface NpcBuilderResourceTarget {
  id: string;
  position: NpcTaskPoint;
  material: BuilderMaterial | 'saw';
  /** Maximum amount removed by one collect operation (space reserved first). */
  amount: number;
}
export interface NpcBuilderResources {
  find(worker: WorkerState, material: BuilderMaterial | 'saw'): NpcBuilderResourceTarget | null;
  /** Synchronous finite-source debit. Zero amount can represent real tree-work progress. */
  collect(worker: WorkerState, target: NpcBuilderResourceTarget): { amount: number; changed: boolean };
}
export interface NpcHomeBuilderDependencies extends NpcHomeSiteDependencies {
  readonly structures: StructuralPiece[];
  readonly resources: NpcBuilderResources;
  /**
   * Required final placement/environment/body check, excluding resource payment,
   * which this module performs. Return a problem if collision data is incomplete.
   * Do not mutate the piece, world or inventory here.
   */
  placementProblem(piece: StructuralPiece, worker: WorkerState): string | null;
  canInteract(worker: WorkerState, from: NpcTaskPoint, target: NpcTaskPoint): boolean;
  /** Called after atomic mutations; refresh construction/ownership and schedule save. */
  changed(worker: WorkerState, kind: 'plan' | 'resources' | 'construction'): void;
  shelterDestination?: NpcShelterDestination;
  invitationTarget?(workerId: string): NpcTaskPoint | null;
  /** Only called at a reached shelter target at night; parent validates hospitality and accrues/saves trust. */
  shelterStay?(worker: WorkerState, position: NpcTaskPoint, seconds: number): void;
  /** Optional ordinary door operation with parent-owned leaf/body clearance checks. */
  openDoor?(worker: WorkerState, door: StructuralPiece): boolean;
}

interface BuilderRuntime {
  cooldown: number; cooldownIntent: NpcHomeBuilderIntent | null;
  search: number; entering: boolean; gatherSeconds: number; target: string | null;
}

export function npcBuilderCargo(worker: WorkerState) {
  return (worker.inventory?.wood ?? 0) + (worker.inventory?.stone ?? 0) + (worker.inventory?.glass ?? 0);
}

/** Active-local only. No teleportation, time catch-up, free material, or property adoption. */
export function createNpcHomeBuilder(deps: NpcHomeBuilderDependencies) {
  const runtimes = new WeakMap<WorkerState, BuilderRuntime>();
  // Probe the near face, not through the existing door/window frame at the endpoint.
  const interactionFace = (from: NpcTaskPoint, target: NpcTaskPoint): NpcTaskPoint => ({
    ...movePlanetPosition(target, planetBearingDegrees(target, from), Math.min(0.25, planetDistanceMeters(from, target))),
    y: target.y,
  });

  function shelter(worker: WorkerState, position: NpcTaskPoint, runtime: BuilderRuntime, elapsed: number): NpcHomeBuilderIntent | null {
    const guest = deps.invitationTarget?.(worker.id) ?? deps.shelterDestination?.(worker, 'rest');
    if (guest) {
      if (planetDistanceMeters(position, guest) < 0.6 && Math.abs(position.y - guest.y) < 0.5) deps.shelterStay?.(worker, position, elapsed);
      return { activity: 'sheltering', destination: guest };
    }
    const home = worker.homeBuild;
    if (!home) return null;
    const plan = npcHomePlan(worker.id, home.site, home.version);
    // A real roof and every enclosing frame must still exist; persisted stage alone is not shelter.
    if (!plan.filter(piece => piece.kind !== 'window').every(piece => deps.structures.some(actual => matchesNpcHomePiece(actual, piece)))) return null;
    const entry = { ...home.site, z: home.site.z + 2.2 };
    if (planetDistanceMeters(position, home.site) < 0.6) runtime.entering = true;
    if (planetDistanceMeters(position, entry) < 0.45) runtime.entering = true;
    const door = deps.structures.find(piece => piece.id === plan.find(piece => piece.kind === 'door' && piece.z > home.site.z)?.id);
    // Never open a closed door through a wall or remotely.
    if (!door?.open) {
      runtime.entering = false;
      if (door && planetDistanceMeters(position, entry) < 0.5
        && Math.abs(position.y - home.site.y) < 0.5 && deps.canInteract(worker, position, interactionFace(position, door))
        && deps.openDoor?.(worker, door) && door.open) {
        deps.changed(worker, 'construction');
        runtime.entering = true;
        return { activity: 'sheltering', destination: home.site };
      }
      return { activity: 'sheltering', destination: entry, issue: 'Entrance is closed' };
    }
    if (runtime.entering && planetDistanceMeters(position, home.site) < 0.6
      && Math.abs(position.y - home.site.y) < 0.5) deps.shelterStay?.(worker, position, elapsed);
    return { activity: 'sheltering', destination: runtime.entering ? home.site : entry };
  }

  function update(worker: WorkerState, dt: number, context: NpcHomeBuilderContext): NpcHomeBuilderIntent | null {
    if (!Number.isFinite(dt) || dt < 0) throw new RangeError('NPC elapsed time must be finite and nonnegative');
    let runtime = runtimes.get(worker);
    if (!runtime) {
      runtime = { cooldown: 0, cooldownIntent: null, search: 0, entering: false, gatherSeconds: 0, target: null };
      runtimes.set(worker, runtime);
    }
    // Existing needs, player orders and threat handling keep priority. Plans/cargo survive interruption.
    if (!context.active || dt === 0 || context.danger || (worker.health ?? 100) <= 0
      || (worker.grudgeSeconds ?? 0) > 0 || worker.order === 'follow' || worker.order === 'stay'
      || worker.hunger < 60 || (worker.thirst ?? 100) < 60
      || (worker.carrying > 0 && npcBuilderCargo(worker) === 0)) {
      runtime.gatherSeconds = 0;
      runtime.entering = false;
      return null;
    }
    const elapsed = Math.min(dt, 1);
    runtime.cooldown = Math.max(0, runtime.cooldown - elapsed);
    if (context.gameMinutes < 360 || context.gameMinutes >= 1320) return shelter(worker, context.position, runtime, elapsed);
    runtime.entering = false;
    // A throttled housing query is not a job. Only the short cooldown after
    // actual finite collection owns the task; blocked projects yield to work.
    if (runtime.cooldown > 0) return runtime.cooldownIntent;
    const defer = (seconds = 5): null => {
      runtime.cooldown = seconds;
      runtime.cooldownIntent = null;
      runtime.gatherSeconds = 0;
      runtime.target = null;
      return null;
    };
    let startEligible: boolean | undefined;
    const canStart = () => startEligible ??= Boolean(npcBuilderCargo(worker) || worker.equipment?.saw
      || deps.resources.find(worker, 'wood') || deps.resources.find(worker, 'saw'));
    if (!worker.homeBuild) {
      // Respect any existing assigned home; never claim or replace somebody else's floor.
      if (deps.structures.some(piece => isFloorPiece(piece.kind) && piece.owner === worker.id)) return null;
      // Loose stone alone belongs to the ordinary gather/carry/deliver loop.
      // A paid handover, owned saw or usable finite timber/tool source makes
      // home construction eligible without granting equipment or materials.
      if (!canStart()) return defer();
      const site = findNpcHomeSite(worker, deps, runtime.search++);
      if (!site) return defer(15);
      if (deps.canSettle && !deps.canSettle(worker.id, site)) return defer(15);
      worker.homeBuild = { version: 2, site, stage: 0, workSeconds: 0 };
      deps.changed(worker, 'plan');
    }
    const home = worker.homeBuild;
    const plan = npcHomePlan(worker.id, home.site, home.version);
    const existing = new Map(deps.structures.map(piece => [piece.id, piece]));
    if (plan.some(piece => existing.has(piece.id) && !matchesNpcHomePiece(existing.get(piece.id)!, piece))) {
      return defer();
    }
    // Demolished pieces are rebuilt at full cost; no stage can mint a missing paid piece.
    const missing = plan.findIndex(piece => !existing.has(piece.id));
    const stage = missing < 0 ? plan.length : missing;
    if (stage !== home.stage) {
      home.stage = stage;
      home.workSeconds = 0;
      deps.changed(worker, 'plan');
    }
    if (stage === plan.length) return defer();
    // Old saves may contain an automatically reserved but never funded site.
    // Keep that reservation, but do not divert ordinary stone into its pack.
    if (stage === 0 && !plan.some(piece => existing.has(piece.id)) && !canStart()) return defer();
    if (!existing.has(plan[0].id) && deps.canSettle && !deps.canSettle(worker.id, home.site)) {
      return defer();
    }
    const problem = npcHomeSiteProblem(home.site, worker, deps, new Set(plan.filter(piece => existing.has(piece.id)).map(piece => piece.id)));
    if (problem) return defer();
    const piece = plan[stage];
    const cost = pieceCosts[piece.kind];
    const inventory = worker.inventory;
    const required = (['stone', 'wood', 'glass'] as const).find(material =>
      (inventory?.[material] ?? 0) < (material === 'glass' ? (piece.kind === 'window' ? 1 : 0) : (cost[material] ?? 0)));
    if (required) {
      let target = deps.resources.find(worker, required);
      if (!target && required === 'wood' && !worker.equipment?.saw) target = deps.resources.find(worker, 'saw');
      if (!target) return defer();
      if (!Number.isInteger(target.amount) || target.amount < 1 || target.amount > NPC_MATERIAL_CAPACITY
        || (target.material !== required && !(required === 'wood' && target.material === 'saw'))
        || (target.material === 'saw' && target.amount !== 1)) return defer();
      if (target.material !== 'saw' && npcBuilderCargo(worker) + target.amount > NPC_MATERIAL_CAPACITY) return defer();
      const destination = target.position;
      if (runtime.target !== target.id) { runtime.target = target.id; runtime.gatherSeconds = 0; }
      if (planetDistanceMeters(context.position, destination) > 1.3 || Math.abs(context.position.y - destination.y) > 1.6
        || !deps.canInteract(worker, context.position, destination)) {
        runtime.gatherSeconds = 0;
        return { activity: 'gathering', destination };
      }
      runtime.gatherSeconds += elapsed;
      if (runtime.gatherSeconds >= 1) {
        runtime.gatherSeconds = 0;
        const result = deps.resources.collect(worker, target);
        if (!Number.isInteger(result.amount) || result.amount < 0 || result.amount > target.amount) {
          throw new RangeError('NPC resource adapter violated finite transfer contract');
        }
        if (result.amount > 0) {
          if (target.material === 'saw') (worker.equipment ??= {}).saw = true;
          else {
            worker.inventory ??= { food: 0 };
            worker.inventory[target.material] = (worker.inventory[target.material] ?? 0) + result.amount;
          }
        }
        if (result.changed || result.amount > 0) deps.changed(worker, 'resources');
        runtime.cooldown = 0.5;
        runtime.cooldownIntent = { activity: 'gathering' };
      }
      return { activity: 'gathering' };
    }
    runtime.target = null;
    runtime.gatherSeconds = 0;
    // Glaze from outside its own wall, not diagonally through the narrow entrance.
    const workPoint = npcHomeWorkPoint(piece, home.site, home.version);
    if (planetDistanceMeters(context.position, workPoint) > 0.4) return { activity: 'building', destination: workPoint };
    if (Math.abs(context.position.y - home.site.y) > 0.5
      || !deps.canInteract(worker, context.position, interactionFace(context.position, piece))) return defer();
    const placementProblem = deps.structures.length >= 10000 ? 'Structural piece limit reached'
      : floorPlacementProblem(npcHomeSupportPiece(piece), deps.structures, deps.heightAt)
        ?? deps.placementProblem(piece, worker);
    if (placementProblem) return defer();
    home.workSeconds = Math.min(NPC_BUILD_SECONDS, home.workSeconds + elapsed);
    if (home.workSeconds < NPC_BUILD_SECONDS) return { activity: 'building' };
    const payment = { wood: inventory?.wood ?? 0, stone: inventory?.stone ?? 0, food: 0, water: 0 };
    // addPiece performs the same slot/frame/resource validation and payment as ordinary construction.
    if (!addPiece(piece, deps.structures, payment)) return defer();
    worker.inventory ??= { food: 0 };
    worker.inventory.wood = payment.wood;
    worker.inventory.stone = payment.stone;
    if (piece.kind === 'window') worker.inventory.glass = (worker.inventory.glass ?? 0) - 1;
    home.stage = stage + 1;
    home.workSeconds = 0;
    deps.changed(worker, 'construction');
    return { activity: 'building' };
  }

  return { update };
}
