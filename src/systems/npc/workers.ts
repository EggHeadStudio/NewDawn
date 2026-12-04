import { PLANET_WIDTH } from '../../planet';
import { generatedWorkerIdentity, isGeneratedWorkerIdentity, type GeneratedWorkerIdentity } from './identity';
import { isBuilderInventory, isNpcHomeBuildState, type NpcHomeBuildState } from './home-state';
import { isNavigationAnchor } from './travel-motion';
import type { NpcTravelPoint } from './vertical-links';
import { isNpcProductionState, type NpcProductionState } from './production';

export type AutonomousActivity = 'resting' | 'waiting' | 'gathering' | 'delivering' | 'eating' | 'drinking' | 'following' | 'scouting' | 'fleeing' | 'building' | 'sheltering';
export type AutonomousOrder = 'follow' | 'stay' | 'work';
export type WandererId = `wanderer-${number}`;
export type SettlerId = `settler-${number}`;
export function isSettlerId(value: unknown): value is SettlerId {
  return typeof value === 'string' && /^settler-(0|[1-9]\d*)$/.test(value)
    && Number.isSafeInteger(Number(value.slice(8))) && Number(value.slice(8)) < 6_000_000_000;
}
export interface ReplacementState {
  remaining: number;
  successor?: WandererId;
}

export interface WorkerInventory {
  food: number;
  water?: number;
  wood?: number;
  stone?: number;
  glass?: number;
}

export const MAX_WANDERERS = 62;
export const REPLACEMENT_DELAY = 90;
export const FOLLOW_TRUST = 70;

export interface AutonomousNpcState {
  id: 'aino';
  name: 'Aino';
  appearanceSeed: number;
  x: number;
  y?: number;
  z: number;
  hunger: number;
  thirst?: number;
  carrying: 0 | 2;
  activity: AutonomousActivity;
  order?: AutonomousOrder;
  health?: number;
  grudgeSeconds?: number;
  trust?: number;
  replacement?: ReplacementState;
  inventory?: WorkerInventory;
  homeBuild?: NpcHomeBuildState;
  equipment?: { saw?: boolean };
  /** Interrupted climbs reload at the last verified landing, never mid-air. */
  navigationAnchor?: NpcTravelPoint;
  /** Identifies a passage opened by this worker so Continue can secure it. */
  navigationPassage?: { id: string };
  production?: NpcProductionState;
}

// This fixed second identity is deliberately not a general population registry.
export interface SecondSurvivorState extends Omit<AutonomousNpcState, 'id' | 'name'> {
  id: 'leena';
  name: 'Leena';
}
export const EXTRA_WORKERS = [
  { id: 'sini', name: 'Sini', seedOffset: 271913 },
  { id: 'kaisa', name: 'Kaisa', seedOffset: 391237 },
  { id: 'elias', name: 'Elias', seedOffset: 481314 },
  { id: 'maija', name: 'Maija', seedOffset: 573247 },
  { id: 'onni', name: 'Onni', seedOffset: 681294 },
  { id: 'helmi', name: 'Helmi', seedOffset: 791119 },
  { id: 'ville', name: 'Ville', seedOffset: 899322 },
  { id: 'aava', name: 'Aava', seedOffset: 997237 },
] as const;
export type AdditionalWorkerId = typeof EXTRA_WORKERS[number]['id'] | WandererId | SettlerId;
export type FoundingWorkerId = typeof EXTRA_WORKERS[number]['id'];
export type WorkerId = 'aino' | 'leena' | AdditionalWorkerId;
export interface AdditionalWorkerState extends Omit<AutonomousNpcState, 'id' | 'name'> {
  id: AdditionalWorkerId;
  name: string;
  generatedIdentity?: GeneratedWorkerIdentity;
  replacementOf?: WorkerId;
}
export type WorkerState = AutonomousNpcState | SecondSurvivorState | AdditionalWorkerState;

export function workerIdentity(state: WorkerState): GeneratedWorkerIdentity | undefined {
  return 'generatedIdentity' in state ? state.generatedIdentity : undefined;
}

export function workerDisplayName(state: WorkerState): string {
  return workerIdentity(state)?.displayName ?? state.name;
}

// Existing partial lists are intentional: only the six new founders are added on migration.
export function pendingFounders(saved?: readonly AdditionalWorkerState[], pending: readonly AdditionalWorkerId[] = [],
  expanded = false): FoundingWorkerId[] {
  const waiting = new Set(pending);
  if (!saved) for (const definition of EXTRA_WORKERS) waiting.add(definition.id);
  else if (!expanded) for (const definition of EXTRA_WORKERS.slice(2)) waiting.add(definition.id);
  return EXTRA_WORKERS.filter(definition => waiting.has(definition.id)
    && !saved?.some(worker => worker.id === definition.id)).map(definition => definition.id);
}

export function newAdditionalWorker(seed: number, definition: typeof EXTRA_WORKERS[number], x: number, z: number,
  generated = false): AdditionalWorkerState {
  const state: AdditionalWorkerState = { id: definition.id, name: definition.name, appearanceSeed: ((seed >>> 0) + definition.seedOffset) >>> 0,
    x, z, hunger: 100, carrying: 0, activity: 'resting' };
  if (generated) state.generatedIdentity = generatedWorkerIdentity(seed, state.appearanceSeed,
    EXTRA_WORKERS.findIndex(worker => worker.id === definition.id));
  return state;
}

export function newWanderer(seed: number, index: number, replacementOf: WorkerId, x: number, z: number):
  AdditionalWorkerState & { id: WandererId; replacementOf: WorkerId } {
  if (!Number.isInteger(index) || index < 1 || index > MAX_WANDERERS) throw new RangeError('Invalid wanderer index');
  const appearanceSeed = ((seed >>> 0) + Math.imul(index, 2654435761)) >>> 0;
  return { id: `wanderer-${index}`, name: `Wanderer ${index}`, appearanceSeed,
    generatedIdentity: generatedWorkerIdentity(seed, appearanceSeed, EXTRA_WORKERS.length + index - 1),
    replacementOf, x, z, hunger: 100, thirst: 100, carrying: 0, activity: 'resting' };
}

export function isWandererId(value: unknown): value is WandererId {
  if (typeof value !== 'string' || !/^wanderer-[1-9]\d*$/.test(value)) return false;
  return Number(value.slice(9)) <= MAX_WANDERERS;
}

export function isWorkerId(value: unknown): value is WorkerId {
  return value === 'aino' || value === 'leena' || isWandererId(value) || isSettlerId(value)
    || EXTRA_WORKERS.some(worker => worker.id === value);
}

export function advanceReplacementDelay(state: WorkerState, dt: number) {
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError('NPC elapsed time must be finite and nonnegative');
  if ((state.health ?? 100) > 0) return false;
  state.replacement ??= { remaining: REPLACEMENT_DELAY };
  if (state.replacement.successor) return false;
  state.replacement.remaining = Math.max(0, state.replacement.remaining - dt);
  return state.replacement.remaining === 0;
}

export function isAdditionalPopulation(value: unknown): value is AdditionalWorkerState[] {
  if (!Array.isArray(value) || value.length > EXTRA_WORKERS.length + MAX_WANDERERS) return false;
  const ids = new Set<string>();
  return value.every(worker => {
    if (isSettlerId(worker?.id)) {
      if (ids.has(worker.id) || !isWorker(worker, worker.id, `Resident ${worker.id.slice(8)}`)
        || worker.replacementOf !== undefined || worker.replacement !== undefined
        || worker.generatedIdentity !== undefined && !isGeneratedWorkerIdentity(worker.generatedIdentity)) return false;
      ids.add(worker.id);
      return true;
    }
    const definition = EXTRA_WORKERS.find(item => item.id === worker?.id);
    const index = isWandererId(worker?.id) ? Number(worker.id.slice(9)) : null;
    const id = definition?.id ?? (index === null ? null : `wanderer-${index}`);
    const name = definition?.name ?? (index === null ? null : `Wanderer ${index}`);
    if (!id || !name || ids.has(id) || !isWorker(worker, id, name)
      || (worker.generatedIdentity !== undefined && !isGeneratedWorkerIdentity(worker.generatedIdentity))) return false;
    if (definition ? worker.replacementOf !== undefined
      : !(worker.replacementOf === 'aino' || worker.replacementOf === 'leena'
        || EXTRA_WORKERS.some(item => item.id === worker.replacementOf) || isWandererId(worker.replacementOf))) return false;
    ids.add(id);
    return true;
  });
}

export function isReplacementLineage(aino: AutonomousNpcState | undefined, leena: SecondSurvivorState | undefined,
  additions: readonly AdditionalWorkerState[]) {
  const people: WorkerState[] = [...(aino ? [aino] : []), ...(leena ? [leena] : []), ...additions];
  return people.every(person => {
    if (person.replacement?.successor) {
      const successor = additions.find(worker => worker.id === person.replacement?.successor);
      if (!successor || successor.replacementOf !== person.id) return false;
    }
    if ('replacementOf' in person && person.replacementOf) {
      const parent = people.find(worker => worker.id === person.replacementOf);
      if (!parent || parent.replacement?.successor !== person.id) return false;
      if (isWandererId(parent.id) && isWandererId(person.id)
        && Number(parent.id.slice(9)) >= Number(person.id.slice(9))) return false;
    }
    return true;
  });
}

export function isPendingAdditionalWorkers(value: unknown, existing: readonly AdditionalWorkerState[]): value is AdditionalWorkerId[] {
  if (!Array.isArray(value) || value.length > EXTRA_WORKERS.length) return false;
  const ids = new Set<string>();
  return value.every(id => {
    if (typeof id !== 'string' || !EXTRA_WORKERS.some(worker => worker.id === id)
      || ids.has(id) || existing.some(worker => worker.id === id)) return false;
    ids.add(id);
    return true;
  });
}

export const AINO_GRUDGE_SECONDS = 120;
export const AINO_HIT_DAMAGE = 25;

export function advanceAutonomousNeeds(state: WorkerState, dt: number) {
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError('NPC elapsed time must be finite and nonnegative');
  if ((state.health ?? 100) <= 0) return;
  state.hunger = Math.max(0, state.hunger - dt / 90);
  state.thirst = Math.max(0, (state.thirst ?? 100) - dt / 60);
}

export function newAutonomousNpc(seed: number, x: number, z: number): AutonomousNpcState {
  return { id: 'aino', name: 'Aino', appearanceSeed: ((seed >>> 0) + 76123) >>> 0,
    x, z, hunger: 100, carrying: 0, activity: 'resting' };
}

export function newSecondSurvivor(seed: number, x: number, z: number): SecondSurvivorState {
  return { id: 'leena', name: 'Leena', appearanceSeed: ((seed >>> 0) + 189731) >>> 0,
    x, z, hunger: 100, carrying: 0, activity: 'resting' };
}

function isWorker(value: unknown, id: string, name: string): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const npc = value as Record<string, unknown>;
  return npc.id === id && npc.name === name
    && typeof npc.appearanceSeed === 'number' && Number.isInteger(npc.appearanceSeed)
    && npc.appearanceSeed >= 0 && npc.appearanceSeed <= 0xffffffff
    && typeof npc.x === 'number' && Number.isFinite(npc.x) && Math.abs(npc.x) <= PLANET_WIDTH * 2
    && (npc.y === undefined || (typeof npc.y === 'number' && Number.isFinite(npc.y) && Math.abs(npc.y) <= 10000))
    && typeof npc.z === 'number' && Number.isFinite(npc.z) && Math.abs(npc.z) <= PLANET_WIDTH * 2
    && typeof npc.hunger === 'number' && Number.isFinite(npc.hunger) && npc.hunger >= 0 && npc.hunger <= 100
    && (npc.carrying === 0 || npc.carrying === 2)
    && (npc.thirst === undefined || (typeof npc.thirst === 'number' && Number.isFinite(npc.thirst) && npc.thirst >= 0 && npc.thirst <= 100))
    && (npc.inventory === undefined || (typeof npc.inventory === 'object' && npc.inventory !== null
      && !Array.isArray(npc.inventory) && Number.isInteger((npc.inventory as WorkerInventory).food)
      && (npc.inventory as WorkerInventory).food >= 0 && (npc.inventory as WorkerInventory).food <= 2
      && ((npc.inventory as WorkerInventory).water === undefined
        || (Number.isInteger((npc.inventory as WorkerInventory).water)
          && (npc.inventory as WorkerInventory).water! >= 0 && (npc.inventory as WorkerInventory).water! <= 2))
      && isBuilderInventory(npc.inventory as WorkerInventory)))
    && (npc.homeBuild === undefined || isNpcHomeBuildState(npc.homeBuild))
    && (npc.production === undefined || isNpcProductionState(npc.production))
    && (npc.navigationAnchor === undefined || isNavigationAnchor(npc.navigationAnchor))
    && (npc.navigationPassage === undefined || (!!npc.navigationPassage && typeof npc.navigationPassage === 'object'
      && !Array.isArray(npc.navigationPassage) && typeof (npc.navigationPassage as { id?: unknown }).id === 'string'
      && (npc.navigationPassage as { id: string }).id.length > 0 && (npc.navigationPassage as { id: string }).id.length <= 256))
    && (npc.equipment === undefined || (typeof npc.equipment === 'object' && npc.equipment !== null
      && !Array.isArray(npc.equipment) && ((npc.equipment as { saw?: unknown }).saw === undefined
        || typeof (npc.equipment as { saw?: unknown }).saw === 'boolean')))
    && ['resting', 'waiting', 'gathering', 'delivering', 'eating', 'drinking', 'following', 'scouting', 'fleeing', 'building', 'sheltering'].includes(String(npc.activity))
    && (npc.order === undefined || npc.order === 'follow' || npc.order === 'stay' || npc.order === 'work')
    && (npc.health === undefined || (typeof npc.health === 'number' && Number.isFinite(npc.health) && npc.health >= 0 && npc.health <= 100))
    && (npc.grudgeSeconds === undefined || (typeof npc.grudgeSeconds === 'number' && Number.isFinite(npc.grudgeSeconds)
      && npc.grudgeSeconds >= 0 && npc.grudgeSeconds <= AINO_GRUDGE_SECONDS))
    && (npc.trust === undefined || (typeof npc.trust === 'number' && Number.isFinite(npc.trust)
      && npc.trust >= 0 && npc.trust <= 100))
    && (npc.replacement === undefined || (npc.health === 0 && typeof npc.replacement === 'object'
      && npc.replacement !== null && !Array.isArray(npc.replacement)
      && typeof (npc.replacement as ReplacementState).remaining === 'number'
      && Number.isFinite((npc.replacement as ReplacementState).remaining)
      && (npc.replacement as ReplacementState).remaining >= 0 && (npc.replacement as ReplacementState).remaining <= REPLACEMENT_DELAY
      && ((npc.replacement as ReplacementState).successor === undefined
        || (isWandererId((npc.replacement as ReplacementState).successor) && (npc.replacement as ReplacementState).remaining === 0))));
}

export function isAutonomousNpc(value: unknown): value is AutonomousNpcState {
  return isWorker(value, 'aino', 'Aino');
}

export function isSecondSurvivor(value: unknown): value is SecondSurvivorState {
  return isWorker(value, 'leena', 'Leena');
}

export interface NpcAdmissionHooks {
  canFollow?(workerId: string): boolean;
}

export function recruitAutonomousNpc(state: WorkerState, admission: NpcAdmissionHooks = {}) {
  if ((state.health ?? 100) <= 0 || (state.grudgeSeconds ?? 0) > 0) return false;
  if (state.order !== undefined) return true;
  if (admission.canFollow && !admission.canFollow(state.id)) return false;
  if (state.hunger < 30 && (state.trust ?? 0) < FOLLOW_TRUST) return false;
  state.order = 'stay';
  return true;
}

/** Admission only gates a new follow order; a changed policy never cancels an existing one. */
export function followAutonomousNpc(state: WorkerState, admission: NpcAdmissionHooks = {}) {
  if ((state.health ?? 100) <= 0 || (state.grudgeSeconds ?? 0) > 0) return false;
  if (state.order === 'follow') return true;
  if (admission.canFollow && !admission.canFollow(state.id)) return false;
  if (state.order === undefined && !recruitAutonomousNpc(state)) return false;
  state.order = 'follow';
  return true;
}

export function hitAutonomousNpc(state: WorkerState) {
  if ((state.health ?? 100) <= 0) return false;
  state.health = Math.max(0, (state.health ?? 100) - AINO_HIT_DAMAGE);
  state.grudgeSeconds = AINO_GRUDGE_SECONDS;
  state.activity = 'waiting';
  delete state.order;
  return true;
}

export function damageAutonomousNpc(state: WorkerState, damage: number) {
  if (!Number.isFinite(damage) || damage <= 0) throw new RangeError('NPC damage must be positive and finite');
  if ((state.health ?? 100) <= 0) return false;
  state.health = Math.max(0, (state.health ?? 100) - damage);
  state.activity = 'waiting';
  return true;
}

export function chooseAutonomousActivity(state: WorkerState, minute: number,
  hasCargoStorage: boolean, hasFood: boolean, hasStorage: boolean, hasWater = false): AutonomousActivity {
  const threshold = workerIdentity(state)?.personality === 'patient' ? 50 : 60;
  const thirsty = (state.thirst ?? 100) < threshold && hasWater;
  const hungry = state.hunger < threshold && hasFood;
  const drinkFirst = thirsty && (!hungry || (state.thirst ?? 100) <= state.hunger);
  if (state.order === 'follow' || state.order === 'stay') {
    if (drinkFirst) return 'drinking';
    if (hungry) return 'eating';
    if (thirsty) return 'drinking';
    if (state.hunger < 20) return 'waiting';
    return state.order === 'follow' ? 'following' : 'resting';
  }
  if (state.carrying) {
    if (hasCargoStorage) return 'delivering';
    if (drinkFirst) return 'drinking';
    if (hungry) return 'eating';
    if (thirsty) return 'drinking';
    return !hasStorage && minute >= 360 && minute < 1320 && state.hunger >= 20 ? 'scouting' : 'waiting';
  }
  if (drinkFirst) return 'drinking';
  if (hungry) return 'eating';
  if (thirsty) return 'drinking';
  if (minute < 360 || minute >= 1320) return 'resting';
  if (state.hunger < 20 || (hasStorage && !hasCargoStorage)) return 'waiting';
  return 'gathering';
}
