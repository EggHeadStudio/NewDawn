import type { Group } from 'three';
import type { PlayerMotionState } from '../../game/player-motion';
import { planetPositionToGeographic } from '../../planet';
import { getRoverVariant } from '../../rover';
import type { SaveData } from '../../save';
import type { AdditionalWorkerState, WorkerState } from '../npc/workers';
import type { World } from '../../world';
import { cloneAnimalCorpse } from '../wildlife/animal-corpse-state';

export interface SaveSnapshotDependencies {
  playerMotion: Pick<PlayerMotionState, 'climbing'>;
  player: Group;
  /** Active mounts resume safely on foot at a checked, nearby exit. */
  savedPlayerPosition?: { x: number; y: number; z: number };
  vehicle: Group;
  npc: Group;
  playerGeographic: NonNullable<SaveData['planetPositions']>['player'];
  vehicleGeographic: NonNullable<SaveData['planetPositions']>['vehicle'];
  npcGeographic: NonNullable<NonNullable<SaveData['planetPositions']>['npc']>;
  seed: number;
  highlandTerrain?: boolean;
  terrainProfile?: SaveData['terrainProfile'];
  outfit: SaveData['outfit'];
  appearance: NonNullable<SaveData['appearance']>;
  characterName: string;
  npcAppearanceSeed: number;
  wildlife: NonNullable<SaveData['wildlife']>;
  bodies?: SaveData['bodies'];
  world: Pick<World, 'heightAt' | 'snapshot' | 'depletedSnapshot' | 'treeHarvestSnapshot' | 'miningSnapshot'>;
  autonomousNpcState: NonNullable<SaveData['autonomousNpc']> | null;
  secondSurvivorState: NonNullable<SaveData['secondSurvivor']> | null;
  workerEntries(): Array<{ state: WorkerState }>;
  pendingAdditionalWorkers: NonNullable<SaveData['pendingAdditionalWorkers']>;
  seededFounders: boolean;
  divingState: NonNullable<SaveData['diving']>;
  resources: SaveData['resources'];
  buildingRecords: SaveData['buildings'];
  structures: NonNullable<SaveData['structures']>;
  autoRoof: boolean;
  roofStyle: NonNullable<SaveData['roofStyle']>;
  roofAxis: NonNullable<SaveData['roofAxis']>;
  pendingRoofs: ReadonlyMap<string, NonNullable<SaveData['pendingRoofs']>[number]>;
  roads: NonNullable<SaveData['roads']>;
  surfacePaint: NonNullable<SaveData['paint']>;
  atlasState: NonNullable<SaveData['atlas']>;
  stones: number;
  handledStones: NonNullable<SaveData['handledStones']>;
  selectedWeapon: NonNullable<SaveData['selectedWeapon']>;
  backpackEquipped: boolean;
  onboarding: NonNullable<SaveData['onboarding']>;
  mineralInventory: NonNullable<SaveData['minerals']>;
  ingots: NonNullable<SaveData['ingots']>;
  ironPickaxe: boolean;
  npcState: NonNullable<SaveData['npcState']>;
  health: number;
  needs: NonNullable<SaveData['needs']>;
  rest: { healingCredit: number };
  serviceStation: NonNullable<SaveData['serviceStation']> | null;
  tools: NonNullable<SaveData['tools']>;
  torch: NonNullable<SaveData['torch']>;
  bucket?: SaveData['bucket'];
  brushFires?: SaveData['brushFires'];
  burntGrass?: SaveData['burntGrass'];
  gameMinutes: number;
  day: number;
  gameSpeed: number;
}

export function captureSaveSnapshot(deps: SaveSnapshotDependencies): SaveData {
  const {
    playerMotion, player, vehicle, npc, playerGeographic, vehicleGeographic, npcGeographic,
    seed, outfit, appearance, characterName, npcAppearanceSeed, wildlife, world,
    autonomousNpcState, secondSurvivorState, workerEntries, pendingAdditionalWorkers, seededFounders,
    divingState, resources, buildingRecords, structures, autoRoof, roofStyle, roofAxis, pendingRoofs,
    roads, surfacePaint, atlasState, stones, handledStones, selectedWeapon, backpackEquipped, onboarding,
    mineralInventory, ingots, ironPickaxe, npcState, health, needs, rest, serviceStation, tools, torch, bucket, brushFires, burntGrass,
    gameMinutes, day, gameSpeed,
  } = deps;
  const savedPlayer = deps.savedPlayerPosition ?? playerMotion.climbing?.anchor ?? player.position;
  const savedNpc = npcState.navigationAnchor ?? npc.position;
  const savedNpcGeographic = npcState.navigationAnchor ? planetPositionToGeographic(savedNpc.x, savedNpc.z, savedNpc.y) : npcGeographic;
  const savedGeographic = deps.savedPlayerPosition || playerMotion.climbing ? planetPositionToGeographic(savedPlayer.x, savedPlayer.z, savedPlayer.y) : playerGeographic;
  const variant = getRoverVariant(vehicle);
  return structuredClone({
    version: 13,
    ...(deps.highlandTerrain ? { highlandTerrain: true as const } : {}),
    ...(deps.terrainProfile ? { terrainProfile: deps.terrainProfile } : {}),
    seed,
    outfit,
    appearance: { ...appearance },
    playerName: characterName,
    npcAppearanceSeed,
    wildlife: wildlife.map(animal => ({ ...animal,
      ...(animal.corpsePhysics ? { corpsePhysics: cloneAnimalCorpse(animal.corpsePhysics) } : {}) })),
    ...(deps.bodies?.length ? { bodies: deps.bodies } : {}),
    player: { x: savedPlayer.x, y: savedPlayer.y, z: savedPlayer.z },
    planetPositions: {
      player: { ...savedGeographic, altitude: savedPlayer.y },
      vehicle: { ...vehicleGeographic, altitude: world.heightAt(vehicle.position.x, vehicle.position.z) },
      npc: { ...savedNpcGeographic, altitude: savedNpc.y },
    },
    npc: { x: savedNpc.x, y: savedNpc.y, z: savedNpc.z },
    ...(autonomousNpcState ? { autonomousNpc: { ...autonomousNpcState } } : {}),
    ...(secondSurvivorState ? { secondSurvivor: { ...secondSurvivorState } } : {}),
    additionalWorkers: workerEntries().map(entry => entry.state)
      .filter((state): state is AdditionalWorkerState => state.id !== 'aino' && state.id !== 'leena')
      .map(state => ({ ...state })),
    pendingAdditionalWorkers: [...pendingAdditionalWorkers],
    expandedPopulation: true,
    ...(seededFounders ? { seededFounders: true as const } : {}),
    diving: { ...divingState },
    resources,
    buildings: buildingRecords.map(record => ({ ...record })),
    structures,
    autoRoof,
    ...(roofStyle !== 'flat' ? { roofStyle } : {}),
    ...(roofAxis !== 'auto' ? { roofAxis } : {}),
    ...(pendingRoofs.size ? { pendingRoofs: [...pendingRoofs.values()] } : {}),
    terrain: world.snapshot(),
    roads: roads.map(road => ({ ...road })),
    paint: surfacePaint.map(paint => ({ ...paint, strokes: paint.strokes.map(stroke => ({ ...stroke })) })),
    atlas: {
      explored: [...atlasState.explored],
      markers: atlasState.markers.map(marker => ({ ...marker })),
      zoom: atlasState.zoom,
      centerLatitude: atlasState.centerLatitude,
      centerLongitude: atlasState.centerLongitude,
      level: atlasState.level,
      ...(atlasState.detailZoom === undefined ? {} : { detailZoom: atlasState.detailZoom }),
      ...(atlasState.returnPosition === undefined ? {} : { returnPosition: { ...atlasState.returnPosition } }),
    },
    stones,
    handledStones,
    selectedWeapon,
    axeRequiresCrafting: true,
    backpackEquipped,
    onboarding: { ...onboarding },
    depleted: world.depletedSnapshot(),
    treeHarvest: world.treeHarvestSnapshot(),
    minerals: { ...mineralInventory },
    mining: world.miningSnapshot(),
    ingots: { ...ingots },
    ironPickaxe,
    npcState: { ...npcState },
    health,
    needs: { ...needs },
    healingCredit: rest.healingCredit,
    ...(serviceStation ? { serviceStation: { ...serviceStation } } : {}),
    tools: [...tools],
    ...(torch.crafted ? { torch: { ...torch } } : {}),
    ...(bucket ? { bucket } : {}),
    ...(brushFires?.length ? { brushFires } : {}),
    ...(burntGrass?.length ? { burntGrass } : {}),
    calendar: { minute: gameMinutes, day, speed: gameSpeed },
    vehicle: { x: vehicle.position.x, z: vehicle.position.z, yaw: vehicle.rotation.y,
      ...(variant === 'rover' ? {} : { variant }) },
  });
}
