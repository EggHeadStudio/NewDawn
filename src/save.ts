import { buildingCosts, isFireFixtureKind, type BuildingKind, type HandTool, type Inventory, type Tool } from './gameplay';
import type { Outfit } from './assets';
import type { NpcState } from './systems/npc/taru';
import { isNavigationAnchor } from './systems/npc/travel-motion';
import { safeSpawn } from './world';
import { EARTH_TERRAIN_PROFILE } from './systems/terrain/earth';
import { isAppearance, type CharacterAppearance } from './appearance';
import { isWildlifeState, type AnimalState } from './wildlife';
import { FLOOR_HEIGHT, MAX_BUILD_LEVEL, MIN_BUILD_LEVEL, isDoor, isEdgePiece, isFloorPiece, isLadder, isStructuralPiece, isWindow, type RoofStyle, type StructuralPiece, type StructureOwner } from './construction';
import { isFurniture } from './systems/construction/furniture';
import { isMineralInventory, type MineralInventory } from './economy';
import { isIngots, isSmeltingJob, type SavedIngots, type SmeltingJob } from './smelting';
import type { RoofAxis, RoofRequest } from './roof';
import { isTorchState, type TorchState } from './systems/fire/torch';
import type { BucketState } from './systems/fire/bucket';
import { BRUSH_BURN_TICKS, BRUSH_FIRE_LIMIT, type SavedBrushFire } from './systems/fire/brush';
import { grassCell, isBurntGrass } from './systems/fire/grass';
import { isSurfacePaint, type SurfacePaint } from './paint';
import type { RoadSegment } from './roads';
import { geographicDistanceMeters, isAtlasState, isGeographicPosition, type AtlasState, type GeographicPosition } from './geography';
import { PLANET_WIDTH, planetPositionToGeographic } from './planet';
import { isOnboardingState, type OnboardingState } from './onboarding';
import { isTreeHarvestRecord, type TreeHarvestRecord } from './tree-harvest';
import { isResourceStock, type ResourceStock } from './storage';
import { isHealingCredit, isNeeds, type Needs } from './survival';
import { isServiceStation, type ServiceStation } from './service-station';
import { isHandledStones, type HandledStones } from './handled-stones';
import { isAdditionalPopulation, isAutonomousNpc, isPendingAdditionalWorkers, isReplacementLineage, isSecondSurvivor, isSettlerId, type AdditionalWorkerId, type AdditionalWorkerState, type AutonomousNpcState, type SecondSurvivorState } from './systems/npc/workers';
import { isDivingState, type DivingState } from './diving';
import { isCommunityState, type CommunityState } from './systems/settlements/community';
import { isWorldLifeState, type WorldLifeState } from './systems/settlements/world-life';
import { isStorageOwnership } from './systems/storage/ownership';
import { isBodyStateList, type BodyState } from './systems/wildlife/bodies';
import { isWandererSnapshot, type ReadonlyWandererSnapshot } from './systems/aliens/wanderers';
import { isParkedRoverList, type ParkedRover } from './systems/vehicle/fleet';
import { isRoverVariant, type RoverVariant } from './systems/vehicle/rover-variants';
import { isBoatDeck, isBoatFleet, type BoatDeck, type BoatRecord } from './systems/vehicle/boat-motion';

export interface SaveData {
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
  seed: number;
  highlandTerrain?: true;
  terrainProfile?: typeof EARTH_TERRAIN_PROFILE;
  outfit: Outfit;
  appearance?: CharacterAppearance;
  playerName?: string;
  npcAppearanceSeed?: number;
  wildlife?: AnimalState[];
  bodies?: BodyState[];
  nightWanderers?: ReadonlyWandererSnapshot;
  player: { x: number; z: number; y?: number };
  npc: { x: number; z: number; y?: number };
  resources: Inventory;
  buildings: Array<{ kind: BuildingKind; x: number; z: number; y: number; rotation: number; charge?: number; smelting?: SmeltingJob; id?: string; lit?: boolean; contents?: ResourceStock; paintColor?: string; damage?: number; owner?: StructureOwner; storageShelves?: 1 | 2 }>;
  torch?: TorchState;
  bucket?: Exclude<BucketState['load'], 'none'>;
  structures?: StructuralPiece[];
  autoRoof?: boolean;
  pendingRoofs?: RoofRequest[];
  roofStyle?: RoofStyle;
  roofAxis?: RoofAxis;
  terrain: Record<string, number>;
  roads?: RoadSegment[];
  paint?: SurfacePaint[];
  atlas?: AtlasState;
  communities?: CommunityState;
  worldLife?: WorldLifeState;
  stones?: number;
  handledStones?: HandledStones;
  selectedWeapon?: HandTool;
  axeRequiresCrafting?: true;
  backpackEquipped?: boolean;
  onboarding?: OnboardingState;
  depleted?: string[];
  brushFires?: SavedBrushFire[];
  burntGrass?: string[];
  treeHarvest?: TreeHarvestRecord;
  minerals?: MineralInventory;
  mining?: Record<string, number>;
  ingots?: SavedIngots;
  ironPickaxe?: boolean;
  npcState?: NpcState;
  autonomousNpc?: AutonomousNpcState;
  secondSurvivor?: SecondSurvivorState;
  additionalWorkers?: AdditionalWorkerState[];
  pendingAdditionalWorkers?: AdditionalWorkerId[];
  expandedPopulation?: true;
  seededFounders?: true;
  diving?: DivingState;
  health?: number;
  needs?: Needs;
  healingCredit?: number;
  serviceStation?: ServiceStation;
  tools?: Tool[];
  calendar: { minute: number; day: number; speed?: number };
  vehicle: { x: number; z: number; yaw?: number; variant?: RoverVariant };
  parkedRovers?: ParkedRover[];
  outboardBoats?: BoatRecord[];
  boatDeck?: BoatDeck;
  planetPositions?: { player: GeographicPosition; vehicle: GeographicPosition; npc?: GeographicPosition };
}

export function toolsFromSave(save: Pick<SaveData, 'tools' | 'axeRequiresCrafting'>): Tool[] {
  const restored = [...(save.tools ?? [])];
  if (!save.axeRequiresCrafting && !restored.includes('axe')) restored.push('axe');
  return restored;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
function isPosition(value: unknown, limit: number): value is Record<string, unknown> & { x: number; z: number } {
  return isObject(value) && isNumber(value.x) && isNumber(value.z)
    && Math.abs(value.x) <= limit && Math.abs(value.z) <= limit;
}

function matchesProjectedPosition(value: GeographicPosition, position: unknown) {
  if (!isPosition(position, PLANET_WIDTH * 2)) return false;
  return geographicDistanceMeters(value, planetPositionToGeographic(position.x, position.z)) < 1;
}

export function isSaveData(value: unknown): value is SaveData {
  if (isObject(value) && value.worldLife !== undefined && !isWorldLifeState(value.worldLife)) return false;
  if (value && typeof value === 'object' && 'nightWanderers' in value && value.nightWanderers !== undefined
    && (!isWandererSnapshot(value.nightWanderers) || !('seed' in value) || value.nightWanderers.seed !== value.seed)) return false;
  if (typeof value === 'object' && value !== null && 'bodies' in value
    && (value as SaveData).bodies !== undefined && !isBodyStateList((value as SaveData).bodies)) return false;
  if (!isObject(value) || (value.version !== 1 && value.version !== 2 && value.version !== 3 && value.version !== 4 && value.version !== 5 && value.version !== 6 && value.version !== 7 && value.version !== 8 && value.version !== 9 && value.version !== 10 && value.version !== 11 && value.version !== 12 && value.version !== 13)
    || !isNumber(value.seed) || (value.terrainProfile === undefined && !safeSpawn(value.seed))
    || !['ember', 'sage', 'azure'].includes(String(value.outfit))
    || (value.highlandTerrain !== undefined && value.highlandTerrain !== true)
    || (value.terrainProfile !== undefined && (value.version !== 13 || value.terrainProfile !== EARTH_TERRAIN_PROFILE))
    || !isPosition(value.player, value.version >= 6 ? PLANET_WIDTH * 2 : 48)
    || !isPosition(value.npc, value.version >= 6 ? PLANET_WIDTH * 2 : 48)
    || (value.npc.y !== undefined && (!isNumber(value.npc.y) || Math.abs(value.npc.y) > 10000))
    || !isPosition(value.vehicle, value.version >= 6 ? PLANET_WIDTH * 2 : 48)
    || !isObject(value.resources) || !isObject(value.terrain) || !isObject(value.calendar)
    || !Array.isArray(value.buildings)) return false;
  if (value.vehicle.yaw !== undefined && !isNumber(value.vehicle.yaw)) return false;
  if (value.vehicle.variant !== undefined && !isRoverVariant(value.vehicle.variant)) return false;
  if (value.parkedRovers !== undefined && !isParkedRoverList(value.parkedRovers)) return false;
  const fleet = value.outboardBoats;
  if (fleet !== undefined && !isBoatFleet(fleet)) return false;
  if (value.boatDeck !== undefined && !isBoatDeck(value.boatDeck, fleet ?? [])) return false;
  if (value.planetPositions !== undefined) {
    const positions = value.planetPositions;
    if (!isObject(positions) || !isGeographicPosition(positions.player) || !isGeographicPosition(positions.vehicle)
      || (positions.npc !== undefined && (!isGeographicPosition(positions.npc)
        || (value.version >= 12 && !matchesProjectedPosition(positions.npc as GeographicPosition, value.npc))))
      || (value.version >= 12 && (!matchesProjectedPosition(positions.player, value.player)
        || !matchesProjectedPosition(positions.vehicle, value.vehicle)))) return false;
  } else if (value.version >= 12) return false;
  if (!['wood', 'stone', 'food', 'water'].every(k => isNumber(value.resources && (value.resources as Record<string, unknown>)[k]) && ((value.resources as Record<string, number>)[k] >= 0))) return false;
  if (!isNumber(value.calendar.minute) || value.calendar.minute < 0 || value.calendar.minute >= 1440
    || !isNumber(value.calendar.day) || value.calendar.day < 1
    || (value.calendar.speed !== undefined && (!isNumber(value.calendar.speed) || value.calendar.speed < 0.5 || value.calendar.speed > 8))) return false;
  const version = value.version;
  if (!Object.entries(value.terrain).every(([key, n]) => /^-?\d+,-?\d+$/.test(key) && isNumber(n)
    && n >= -1.8 && n <= (version >= 10 ? 8 : 0))) return false;
  const coordinateLimit = value.version >= 6 ? PLANET_WIDTH * 2 : 48;
  if (!value.buildings.every(b => isObject(b) && typeof b.kind === 'string'
    && Object.hasOwn(buildingCosts, b.kind) && isPosition(b, coordinateLimit) && isNumber(b.y) && isNumber(b.rotation)
    && (b.charge === undefined || (isNumber(b.charge) && b.charge >= 0 && b.charge <= 20))
    && (b.paintColor === undefined || (typeof b.paintColor === 'string' && /^#[0-9a-f]{6}$/i.test(b.paintColor)))
    && (b.damage === undefined || (isNumber(b.damage) && Number.isInteger(b.damage) && b.damage > 0 && b.damage < 100))
    && (b.contents === undefined || (b.kind === 'storage' && isResourceStock(b.contents)))
    && isStorageOwnership(b)
    && (version >= 8 || b.kind !== 'smelter')
    && (!isFireFixtureKind(b.kind) || (version >= 9
      && typeof b.id === 'string' && b.id.length > 0 && b.id.length <= 128 && typeof b.lit === 'boolean'))
    && (b.smelting === undefined || (version >= 8 && b.kind === 'smelter' && isSmeltingJob(b.smelting)
      && (version >= 9 || b.smelting.ore !== 'sand'))))) return false;
  const postIds = value.buildings.flatMap(b => isObject(b) && typeof b.kind === 'string' && isFireFixtureKind(b.kind) ? [b.id] : []);
  if (new Set(postIds).size !== postIds.length) return false;
  if (value.torch !== undefined && (value.version < 9 || !isTorchState(value.torch))) return false;
  if (value.bucket !== undefined && value.bucket !== 'empty' && value.bucket !== 'water') return false;
  if (value.version >= 7) {
    if (!isObject(value.player) || !isNumber(value.player.y) || Math.abs(value.player.y) > 10000
      || !Array.isArray(value.structures) || value.structures.length > 10000
      || !value.structures.every(isStructuralPiece) || (value.autoRoof !== undefined && typeof value.autoRoof !== 'boolean')) return false;
    const ids = new Set<string>();
    const slots = new Set<string>();
    const frames = new Set<string>();
    const windowFrames = new Set<string>();
    const horizontalSurfaces = new Set<string>();
    const doors: string[] = [];
    const windows: string[] = [];
    for (const piece of value.structures as StructuralPiece[]) {
      if (value.version < 13 && (piece.level < 0 || piece.level > 3)) return false;
      if (value.version < 9 && (piece.kind === 'windowframe' || isWindow(piece.kind))) return false;
      if (value.version < 9 && piece.roofShape !== undefined) return false;
      if (ids.has(piece.id)) return false;
      ids.add(piece.id);
      const location = `${piece.x},${piece.z},${piece.y.toFixed(4)},${piece.rotation}`;
      const category = isDoor(piece.kind) ? 'door' : isWindow(piece.kind) ? 'window' : isEdgePiece(piece.kind) ? 'edge'
        : isFloorPiece(piece.kind) ? 'floor' : isLadder(piece.kind) || piece.kind === 'stairs' ? 'ascent'
          : isFurniture(piece.kind) ? 'furniture' : piece.kind;
      const slot = `${piece.x},${piece.z},${piece.y.toFixed(4)},${category},${category === 'edge' || category === 'door' || category === 'window' ? piece.rotation : 0}`;
      if (slots.has(slot)) return false;
      if ((category === 'furniture' || category === 'ascent')
        && slots.has(`${piece.x},${piece.z},${piece.y.toFixed(4)},${category === 'furniture' ? 'ascent' : 'furniture'},0`)) return false;
      slots.add(slot);
      if (piece.kind === 'doorframe') frames.add(location);
      if (piece.kind === 'windowframe') windowFrames.add(location);
      if (isDoor(piece.kind)) doors.push(location);
      if (isWindow(piece.kind)) windows.push(location);
      if (isFloorPiece(piece.kind) || piece.kind === 'roof') {
        const height = piece.kind === 'roof' ? piece.y + FLOOR_HEIGHT : piece.y;
        const surface = `${piece.x},${piece.z},${height.toFixed(4)}`;
        if (horizontalSurfaces.has(surface)) return false;
        horizontalSurfaces.add(surface);
      }
    }
    if (doors.some(location => !frames.has(location)) || windows.some(location => !windowFrames.has(location))) return false;
  } else if (value.structures !== undefined) return false;
  if (value.pendingRoofs !== undefined) {
    if (value.version < 9 || !Array.isArray(value.pendingRoofs) || value.pendingRoofs.length > 10000
      || !value.pendingRoofs.every(request => isObject(request) && isNumber(request.y) && Math.abs(request.y) <= 10000
        && isNumber(request.level) && Number.isInteger(request.level)
        && request.level >= (version >= 13 ? MIN_BUILD_LEVEL : 0) && request.level <= (version >= 13 ? MAX_BUILD_LEVEL : 3)
        && (request.style === undefined || ['flat', 'gable', 'single'].includes(String(request.style)))
        && (request.axis === undefined || ['auto', 'x', 'z'].includes(String(request.axis)))
        && (request.excludedCells === undefined || (Array.isArray(request.excludedCells)
          && request.excludedCells.length <= 10000 && request.excludedCells.every(cell => isPosition(cell, PLANET_WIDTH * 2)
            && Number.isInteger(cell.x) && cell.x % 2 === 0 && Number.isInteger(cell.z) && cell.z % 2 === 0))))) return false;
    const keys = value.pendingRoofs.map(request => `${request.level}:${request.y.toFixed(4)}`);
    if (new Set(keys).size !== keys.length) return false;
  }
  if ((value.roofStyle !== undefined && (value.version < 9 || !['flat', 'gable', 'single'].includes(String(value.roofStyle))))
    || (value.roofAxis !== undefined && (value.version < 9 || !['auto', 'x', 'z'].includes(String(value.roofAxis))))) return false;
  if (value.roads !== undefined) {
    if (value.version >= 10 && (!Array.isArray(value.roads) || value.roads.length > 10000)) return false;
    if (value.version >= 10) {
    const ids = new Set<string>();
    for (const road of value.roads as unknown[]) {
      if (!isObject(road) || typeof road.id !== 'string' || road.id.length > 128 || ids.has(String(road.id))
        || !['dirt', 'gravel', 'stone', 'paving'].includes(String(road.kind))
        || !isNumber(road.x) || !isNumber(road.z) || !isNumber(road.height) || !isNumber(road.rotation)
        || !isNumber(road.width) || road.width < 1 || road.width > 4) return false;
      ids.add(String(road.id));
    }
    }
  }
  if (value.paint !== undefined) {
    if (value.version >= 10 && (!Array.isArray(value.paint) || value.paint.length > 10000
      || !value.paint.every(isSurfacePaint))) return false;
  }
  if (value.communities !== undefined && !isCommunityState(value.communities)) return false;
  if (value.atlas !== undefined) {
    if (value.version >= 11 && !isAtlasState(value.atlas)) return false;
  }
  if (value.stones !== undefined && (!isNumber(value.stones) || !Number.isInteger(value.stones) || value.stones < 0 || value.stones > 100000)) return false;
  if (value.handledStones !== undefined && !isHandledStones(value.handledStones)) return false;
  if (isHandledStones(value.handledStones)
    && ((value.handledStones.hand === 'right' && value.selectedWeapon !== undefined && value.selectedWeapon !== 'fists')
      || (value.handledStones.hand === 'left' && isTorchState(value.torch) && value.torch.equipped))) return false;
  if (value.selectedWeapon !== undefined && !['fists', 'stick', 'axe', 'stones', ...(version >= 13 ? ['saw', 'pickaxe'] : [])].includes(String(value.selectedWeapon))) return false;
  if (value.backpackEquipped !== undefined && typeof value.backpackEquipped !== 'boolean') return false;
  if (value.onboarding !== undefined && !isOnboardingState(value.onboarding)) return false;
  if (value.version >= 8 && (!isMineralInventory(value.minerals) || !isIngots(value.ingots, value.version >= 9)
    || typeof value.ironPickaxe !== 'boolean'
    || (value.ironPickaxe && (!Array.isArray(value.tools) || !value.tools.includes('pickaxe')))
    || !isObject(value.mining)
    || Object.keys(value.mining).length > 100000
    || !Object.entries(value.mining).every(([key, n]) => /^-?\d+,-?\d+$/.test(key)
      && typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 3))) return false;
  if (value.depleted !== undefined && (!Array.isArray(value.depleted) || !value.depleted.every(id => typeof id === 'string' && /^-?\d+,-?\d+$/.test(id)))) return false;
  if (value.burntGrass !== undefined && !isBurntGrass(value.burntGrass)) return false;
  if (value.brushFires !== undefined) {
    if (!Array.isArray(value.brushFires) || value.brushFires.length > BRUSH_FIRE_LIMIT) return false;
    const ids = new Set<string>();
    for (const fire of value.brushFires) {
      if (!isObject(fire) || typeof fire.id !== 'string' || (!/^-?\d+,-?\d+$/.test(fire.id) && !grassCell(fire.id)) || ids.has(fire.id)
        || (Array.isArray(value.depleted) && value.depleted.includes(fire.id))
        || (Array.isArray(value.burntGrass) && value.burntGrass.includes(fire.id))
        || typeof fire.ticks !== 'number' || !Number.isInteger(fire.ticks) || fire.ticks < 1 || fire.ticks > BRUSH_BURN_TICKS
        || (fire.spreadSpent !== undefined && fire.spreadSpent !== true)) return false;
      ids.add(fire.id);
    }
  }
  if (version >= 13 && (!isTreeHarvestRecord(value.treeHarvest)
    || (Array.isArray(value.depleted) && value.depleted.some(id => Object.hasOwn(value.treeHarvest as object, id))))) return false;
  if (value.version >= 3 && (value.appearance === undefined || value.playerName === undefined || value.npcAppearanceSeed === undefined)) return false;
  if (value.version >= 4 && value.wildlife === undefined) return false;
  if (value.wildlife !== undefined && !isWildlifeState(value.wildlife)) return false;
  if (value.appearance !== undefined && !isAppearance(value.appearance)) return false;
  if (value.playerName !== undefined && (typeof value.playerName !== 'string' || value.playerName.trim().length === 0 || value.playerName.length > 24)) return false;
  if (value.npcAppearanceSeed !== undefined && (!isNumber(value.npcAppearanceSeed) || !Number.isInteger(value.npcAppearanceSeed) || value.npcAppearanceSeed < 0 || value.npcAppearanceSeed > 0xffffffff)) return false;
  if (value.health !== undefined && (!isNumber(value.health) || value.health < 0 || value.health > 100)) return false;
  if (value.needs !== undefined && !isNeeds(value.needs)) return false;
  if (value.healingCredit !== undefined && !isHealingCredit(value.healingCredit)) return false;
  if (value.serviceStation !== undefined && !isServiceStation(value.serviceStation,
    value.terrainProfile === EARTH_TERRAIN_PROFILE ? PLANET_WIDTH / 2 : undefined)) return false;
  if (value.autonomousNpc !== undefined && !isAutonomousNpc(value.autonomousNpc)) return false;
  if (value.secondSurvivor !== undefined && !isSecondSurvivor(value.secondSurvivor)) return false;
  if (value.additionalWorkers !== undefined && !isAdditionalPopulation(value.additionalWorkers)) return false;
  const settlers = (value.additionalWorkers ?? []).filter(worker => isSettlerId(worker.id));
  if (settlers.length && !value.worldLife) return false;
  if (value.worldLife) {
    const life = value.worldLife as WorldLifeState;
    if (life.settlements.some(site => !settlers.some(worker => worker.id === `settler-${site.index}`))
      || settlers.some(worker => !life.settlements.some(site => worker.id === `settler-${site.index}`))) return false;
    if (Array.isArray(value.wildlife) && value.wildlife.some((animal: AnimalState) =>
      animal.id.includes('-site-') && !life.encounters.some(e => e.animals.some(a => a.id === animal.id)))) return false;
  }
  if (value.pendingAdditionalWorkers !== undefined && (!isAdditionalPopulation(value.additionalWorkers)
    || !isPendingAdditionalWorkers(value.pendingAdditionalWorkers, value.additionalWorkers))) return false;
  if (value.expandedPopulation !== undefined && (value.expandedPopulation !== true
    || !isAdditionalPopulation(value.additionalWorkers)
    || !isPendingAdditionalWorkers(value.pendingAdditionalWorkers, value.additionalWorkers))) return false;
  if (value.seededFounders !== undefined && value.seededFounders !== true) return false;
  if (!isReplacementLineage(value.autonomousNpc, value.secondSurvivor, value.additionalWorkers ?? [])) return false;
  if (value.diving !== undefined && !isDivingState(value.diving)) return false;
  if (value.tools !== undefined && (!Array.isArray(value.tools) || !value.tools.every(tool => tool === 'axe' || tool === 'pickaxe'))) return false;
  if (value.axeRequiresCrafting !== undefined && value.axeRequiresCrafting !== true) return false;
  if (value.axeRequiresCrafting === true && value.selectedWeapon === 'axe'
    && (!Array.isArray(value.tools) || !value.tools.includes('axe'))) return false;
  if (value.selectedWeapon === 'pickaxe'
    && (!Array.isArray(value.tools) || !value.tools.includes('pickaxe'))) return false;
  if (value.npcState !== undefined) {
    if (!isObject(value.npcState) || typeof value.npcState.recruited !== 'boolean'
      || (value.npcState.navigationAnchor !== undefined && !isNavigationAnchor(value.npcState.navigationAnchor))
      || !['idle', 'wood', 'stone'].includes(String(value.npcState.job))
      || ![null, 'wood', 'stone'].includes(value.npcState.carrying as string | null)
      || (value.npcState.trust !== undefined && (!isNumber(value.npcState.trust)
        || value.npcState.trust < 0 || value.npcState.trust > 100))
      || (value.npcState.carryingAmount !== undefined && (!isNumber(value.npcState.carryingAmount)
        || !Number.isInteger(value.npcState.carryingAmount) || value.npcState.carryingAmount < 1
        || value.npcState.carryingAmount > 3 || value.npcState.carrying === null))
      || (version >= 13 && value.npcState.carrying !== null && value.npcState.carryingAmount === undefined)) return false;
  }
  return true;
}
