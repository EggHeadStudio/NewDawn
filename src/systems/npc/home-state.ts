import { PLANET_WIDTH } from '../../planet';

export const NPC_MATERIAL_CAPACITY = 6;
export const NPC_HOME_STAGES = 8;
export const NPC_TWO_ROOM_STAGES = 15;
export const npcHomeStages = (version: 1 | 2 = 1) => version === 2 ? NPC_TWO_ROOM_STAGES : NPC_HOME_STAGES;
export const NPC_BUILD_SECONDS = 3;
export type BuilderMaterial = 'wood' | 'stone' | 'glass';
export interface NpcHomeSite { x: number; y: number; z: number }
export interface NpcHomeBuildState {
  version: 1 | 2;
  site: NpcHomeSite;
  /** Paid, completed prefix of the plan; always reconciled against actual pieces. */
  stage: number;
  workSeconds: number;
}

export function isNpcHomeBuildState(value: unknown): value is NpcHomeBuildState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const state = value as NpcHomeBuildState;
  const site = state.site;
  const stages = npcHomeStages(state.version);
  return (state.version === 1 || state.version === 2) && !!site && typeof site === 'object' && !Array.isArray(site)
    && Number.isInteger(site.x) && site.x % 2 === 0 && Math.abs(site.x) <= PLANET_WIDTH * 2 - 4
    && Number.isInteger(site.z) && site.z % 2 === 0 && Math.abs(site.z) <= PLANET_WIDTH * 2 - 4
    && Number.isFinite(site.y) && site.y > 0.6 && site.y <= 9990
    && Number.isInteger(state.stage) && state.stage >= 0 && state.stage <= stages
    && Number.isFinite(state.workSeconds) && state.workSeconds >= 0 && state.workSeconds <= NPC_BUILD_SECONDS
    && (state.stage < stages || state.workSeconds === 0);
}

export function isBuilderInventory(value: { wood?: unknown; stone?: unknown; glass?: unknown }) {
  const amounts = [value.wood, value.stone, value.glass];
  return amounts.every(amount => amount === undefined
    || (typeof amount === 'number' && Number.isInteger(amount) && amount >= 0 && amount <= NPC_MATERIAL_CAPACITY))
    && amounts.reduce<number>((sum, amount) => sum + (typeof amount === 'number' ? amount : 0), 0) <= NPC_MATERIAL_CAPACITY;
}
