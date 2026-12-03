import type { Group } from 'three';
import type { StructuralPiece } from '../../construction';
import type { GameSystem } from '../../game/system';
import { planetDistanceMeters } from '../../planet';
import type { AnimalState } from '../../wildlife';
import type { CollisionBody, WildlifeCollision } from '../../wildlife-collision';
import type { WorkerState } from '../npc/workers';
import { createShelterGuestRuntime } from './guest-stays';

interface GuestSessionDependencies {
  readonly structures: StructuralPiece[];
  readonly revision: number;
  readonly enemies: readonly Group[];
  readonly wildlife: readonly AnimalState[];
  readonly collision: WildlifeCollision;
  workers(): readonly { state: WorkerState; actor: Group }[];
  surface(x: number, z: number, y: number): number;
  save(): void;
  toast(message: string): void;
  reportCollisionUnavailable(reason: string): void;
}
export function createGuestSession(deps: GuestSessionDependencies) {
  function body(id: string, position: { x: number; y: number; z: number }): CollisionBody {
    return { id, pose: { position, bottomY: position.y }, radius: 0.35, height: 1.8 };
  }
  function safeFrom(attacker: CollisionBody, target: CollisionBody) {
    const result = deps.collision.canAttack(attacker, target, 8);
    if (result.reason === 'unavailable' || result.reason === 'overflow') {
      deps.reportCollisionUnavailable(result.reason); return false;
    }
    return !result.allowed;
  }
  function safe(position: { x: number; y: number; z: number }, id: string) {
    const target = body(`worker:${id}`, position);
    for (const enemy of deps.enemies) {
      if (!enemy.visible || enemy.userData.dead || (typeof enemy.userData.health === 'number' && enemy.userData.health <= 0)
        || planetDistanceMeters(enemy.position, position) > 8) continue;
      if (!safeFrom(body(`enemy:${enemy.uuid}`, enemy.position), target)) return false;
    }
    for (const animal of deps.wildlife) {
      if (animal.health <= 0 || !['wolf', 'bear'].includes(animal.species) || planetDistanceMeters(animal, position) > 8) continue;
      if (!safeFrom(deps.collision.animalBody(animal), target)) return false;
    }
    return true;
  }
  const runtime = createShelterGuestRuntime({
    structures: deps.structures,
    get revision() { return deps.revision; },
    visitor(id) {
      const entry = deps.workers().find(entry => entry.state.id === id);
      if (!entry || !entry.actor.visible) return;
      return { person: entry.state, position: entry.actor.position, safe: safe(entry.actor.position, id) };
    },
    canOccupy(id, position) {
      const surface = deps.surface(position.x, position.z, position.y);
      if (!Number.isFinite(surface) || Math.abs(surface - position.y) > 0.3 || !safe(position, id)) return false;
      const occupant = body(`worker:${id}`, position);
      const result = deps.collision.moveBody({ body: occupant, to: occupant.pose, dt: 1 / 60 });
      if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
      return result.status === 'clear';
    },
  });
  const system: GameSystem = {
    id: 'shelter-guests',
    init() {},
    update(ctx, dt) {
      if (!ctx.session.gameStarted) return;
      const result = runtime.update(dt, { day: ctx.session.day, minute: ctx.session.gameMinutes });
      if (result.welcomed.length) {
        deps.toast('A safe overnight stay earned guest trust.');
        deps.save();
      }
    },
    onLoad() { runtime.reset(); },
  };
  return { ...runtime, system };
}
