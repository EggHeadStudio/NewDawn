import * as THREE from 'three';
import { defaultAppearance, type CharacterAppearance } from '../../appearance';
import { paintBuilding } from '../../building-paint';
import { floorSurface, type StructuralPiece } from '../../construction';
import { emptyMinerals } from '../../economy';
import type { CombatState } from '../../game/combat-state';
import type { PlayerMotionState } from '../../game/player-motion';
import type { RoofState } from '../../game/roof-state';
import type { GameSessionState } from '../../game/session';
import type { VehicleMotionState } from '../../game/vehicle-motion';
import { buildingRadius, type BuildingKind } from '../../gameplay';
import type { AtlasState, GeographicPosition } from '../../geography';
import type { HandledStones } from '../../handled-stones';
import type { OnboardingState } from '../../onboarding';
import type { SurfacePaint } from '../../paint';
import { planetPositionToGeographic } from '../../planet';
import type { RoadSegment } from '../../roads';
import { toolsFromSave, type SaveData } from '../../save';
import { getRoverVisual } from '../../rover';
import { initialNeeds } from '../../survival';
import type { World } from '../../world';
import { restoreAtlasState } from '../atlas/state';
import type { BuildingRecord } from '../construction/build-runtime';
import type { createPopulationRuntime } from '../npc/population';
import { isWandererId, type WorkerState } from '../npc/workers';
import { vacateDeadOwner } from '../ownership/residence-ownership';
import { projectGeographicPosition } from '../world/frame';
import { restoreRoofSettings } from './migrations/roof';
import { storageSurface } from '../storage/collision';
import { refreshStorageVisual } from '../storage/visual';

type PopulationRuntime = ReturnType<typeof createPopulationRuntime>;

interface RestoreWorldDependencies {
  seed: number;
  outfit: SaveData['outfit'];
  appearance: CharacterAppearance;
  characterName: string;
  npcAppearanceSeed: number;
  seededFounders: boolean;
  backpackEquipped: boolean;
  onboarding: OnboardingState;
  ironPickaxe: boolean;
  playerGeographic: GeographicPosition;
  vehicleGeographic: GeographicPosition;
  npcGeographic: GeographicPosition;
  structureCollisionDirty: boolean;
  readonly scene: Pick<THREE.Scene, 'add'>;
  readonly world: Pick<World, 'updateChunks' | 'restore' | 'restoreDepleted' | 'restoreTreeHarvest' | 'restoreMining' | 'heightAt' | 'setFloorCover' | 'setDepositExclusions'>;
  readonly player: THREE.Group;
  readonly npc: THREE.Group;
  readonly vehicle: THREE.Group;
  readonly resources: SaveData['resources'];
  readonly mineralInventory: NonNullable<SaveData['minerals']>;
  readonly ingots: NonNullable<SaveData['ingots']>;
  readonly npcState: NonNullable<SaveData['npcState']>;
  readonly combat: CombatState;
  readonly needs: NonNullable<SaveData['needs']>;
  readonly rest: { healingCredit: number };
  readonly tools: NonNullable<SaveData['tools']>;
  readonly torch: NonNullable<SaveData['torch']>;
  restoreBucket?(load: SaveData['bucket']): void;
  restoreBrushFires?(fires: SaveData['brushFires'], burntGrass: SaveData['burntGrass']): void;
  readonly handledStones: HandledStones;
  readonly gameSession: Pick<GameSessionState, 'gameMinutes' | 'day' | 'gameSpeed'>;
  readonly buildings: THREE.Group[];
  readonly buildingRecords: BuildingRecord[];
  readonly structures: StructuralPiece[];
  readonly roads: RoadSegment[];
  readonly surfacePaint: SurfacePaint[];
  readonly atlasState: AtlasState;
  readonly roofState: RoofState;
  readonly divingState: NonNullable<SaveData['diving']>;
  readonly playerMotion: PlayerMotionState;
  readonly vehicleMotion: VehicleMotionState;
  readonly waterLevel: number;
  readonly surfaceSwimY: number;
  resetWorld(highlandTerrain?: boolean, earthTerrain?: import('../terrain/earth').EarthTerrain): void;
  setBackpackVisible(visible: boolean): void;
  resetWildlife(animals: NonNullable<SaveData['wildlife']>): void;
  updateHeldStoneVisual(): void;
  setGameSpeedInput(value: number): void;
  createBuilding(kind: BuildingKind): THREE.Group;
  refreshDroppedStoneModels(): void;
  refreshRoads(): void;
  syncRoofControls(): void;
  refreshConstruction(): void;
  setJumpLabel(): void;
  initializeServiceStation(saved?: SaveData['serviceStation']): void;
  initializeAutonomousNpc: PopulationRuntime['initializeAutonomousNpc'];
  initializeSecondSurvivor: PopulationRuntime['initializeSecondSurvivor'];
  initializeAdditionalWorkers: PopulationRuntime['initializeAdditionalWorkers'];
  workerEntries(): Array<{ state: WorkerState }>;
  refreshResidenceMarkers(): void;
  roverSurfaceAt(x: number, z: number, referenceY: number): number;
  updateRoverVisual(dt: number, signedTravel: number, steeringTurn: number, reset?: boolean): void;
  updatePowerLines(): void;
  rebaseWorld(): void;
  onLoad(save: SaveData): void;
  startGame(): void;
  saveGame(notify: boolean): Promise<boolean>;
  updateResources(): void;
  updateObjective(): void;
}

export function createWorldRestore(deps: RestoreWorldDependencies) {
  return function restoreWorld(save: SaveData, earthTerrain?: import('../terrain/earth').EarthTerrain) {
    deps.seed = save.seed;
    deps.outfit = save.outfit;
    deps.appearance = save.appearance ?? defaultAppearance(save.outfit);
    deps.characterName = save.playerName ?? 'Survivor';
    deps.npcAppearanceSeed = save.npcAppearanceSeed ?? (((deps.seed >>> 0) + 53917) >>> 0);
    if (earthTerrain) (0, deps.resetWorld)(false, earthTerrain);
    else (0, deps.resetWorld)(save.highlandTerrain === true);
    deps.seededFounders = save.seededFounders === true || (save.additionalWorkers?.some(worker =>
      !isWandererId(worker.id) && worker.generatedIdentity !== undefined) ?? false);
    deps.backpackEquipped = save.backpackEquipped ?? true;
    (0, deps.setBackpackVisible)(deps.backpackEquipped);
    deps.onboarding = save.onboarding ? { ...save.onboarding } : { mode: 'free', gathered: false, openedPack: false };
    if (save.wildlife) (0, deps.resetWildlife)(save.wildlife);
    Object.assign(deps.resources, save.resources);
    Object.assign(deps.mineralInventory, save.version >= 8 ? save.minerals : emptyMinerals());
    Object.assign(deps.ingots, { iron: save.version >= 8 ? save.ingots?.iron ?? 0 : 0,
      copper: save.version >= 8 ? save.ingots?.copper ?? 0 : 0, glass: save.version >= 9 ? save.ingots?.glass ?? 0 : 0 });
    deps.ironPickaxe = save.version >= 8 && Boolean(save.ironPickaxe);
    delete deps.npcState.navigationAnchor;
    if (save.npcState) Object.assign(deps.npcState, save.npcState);
    if (deps.npcState.carrying && deps.npcState.carryingAmount === undefined) {
      deps.npcState.carryingAmount = deps.npcState.carrying === 'wood' ? 3 : 2;
    }
    deps.combat.health = save.health ?? 100;
    Object.assign(deps.needs, save.needs ?? initialNeeds());
    deps.rest.healingCredit = save.healingCredit ?? 0;
    deps.tools.push(...toolsFromSave(save));
    Object.assign(deps.torch, save.torch ?? { crafted: false, equipped: false, lit: false });
    deps.restoreBucket?.(save.bucket);
    deps.combat.stones = save.stones ?? 0;
    deps.combat.selectedWeapon = save.selectedWeapon ?? 'fists';
    if (save.handledStones) {
      deps.handledStones.hand = save.handledStones.hand;
      deps.handledStones.dropped.push(...save.handledStones.dropped.map(stone => ({ ...stone })));
    }
    deps.playerGeographic = save.version >= 12 && save.planetPositions
      ? { ...save.planetPositions.player }
      : planetPositionToGeographic(save.player.x, save.player.z, save.player.y ?? 0);
    const savedPlayerPosition = projectGeographicPosition(deps.playerGeographic, new THREE.Vector3(save.player.x, 0, save.player.z));
    deps.vehicleGeographic = save.version >= 12 && save.planetPositions
      ? { ...save.planetPositions.vehicle }
      : planetPositionToGeographic(save.vehicle.x, save.vehicle.z);
    const savedVehiclePosition = projectGeographicPosition(deps.vehicleGeographic, new THREE.Vector3(save.vehicle.x, 0, save.vehicle.z));
    deps.npcGeographic = save.version >= 12 && save.planetPositions?.npc
      ? { ...save.planetPositions.npc }
      : planetPositionToGeographic(save.npc.x, save.npc.z);
    const savedNpcPosition = projectGeographicPosition(deps.npcGeographic, new THREE.Vector3(save.npc.x, 0, save.npc.z));
    deps.world.updateChunks(savedPlayerPosition.x, savedPlayerPosition.z, true);
    deps.world.restore(save.terrain);
    deps.world.restoreDepleted(save.depleted ?? []);
    deps.restoreBrushFires?.(save.brushFires, save.burntGrass);
    deps.world.restoreTreeHarvest(save.version >= 13 ? save.treeHarvest ?? {} : {});
    deps.world.restoreMining(save.version >= 8 ? (save.mining ?? {}) : {});
    deps.player.position.set(savedPlayerPosition.x, deps.world.heightAt(savedPlayerPosition.x, savedPlayerPosition.z), savedPlayerPosition.z);
    (0, deps.updateHeldStoneVisual)();
    deps.npc.position.set(savedNpcPosition.x, deps.world.heightAt(savedNpcPosition.x, savedNpcPosition.z), savedNpcPosition.z);
    deps.vehicle.position.set(savedVehiclePosition.x, deps.world.heightAt(savedVehiclePosition.x, savedVehiclePosition.z), savedVehiclePosition.z);
    deps.vehicle.rotation.y = THREE.MathUtils.euclideanModulo((save.vehicle.yaw ?? 0) + Math.PI, Math.PI * 2) - Math.PI;
    getRoverVisual(deps.vehicle)?.setVariant(save.vehicle.variant ?? 'rover');
    deps.gameSession.gameMinutes = save.calendar.minute;
    deps.gameSession.day = save.calendar.day;
    deps.gameSession.gameSpeed = save.calendar.speed ?? 2.2;
    (0, deps.setGameSpeedInput)(deps.gameSession.gameSpeed);
    save.buildings.forEach(record => {
      const building = (0, deps.createBuilding)(record.kind);
      if (record.paintColor || record.damage) paintBuilding(building, record.paintColor, record.damage);
      building.position.set(record.x, record.kind === 'storage' ? record.y : deps.world.heightAt(record.x, record.z), record.z);
      building.rotation.y = record.rotation;
      if (record.kind === 'storage') refreshStorageVisual(building, record.contents);
      deps.scene.add(building);
      deps.buildings.push(building);
      deps.buildingRecords.push({ ...record, charge: record.charge ?? 0, powered: false,
        ...(record.kind === 'storage' && record.contents ? { contents: { ...record.contents } } : {}) });
    });
    deps.structures.push(...(save.structures ?? []).map(piece => ({ ...piece })));
    deps.npc.position.y = floorSurface(deps.structures, deps.npc.position.x, deps.npc.position.z,
      save.npcState?.navigationAnchor?.y ?? save.npc.y ?? deps.npc.position.y,
      deps.world.heightAt(deps.npc.position.x, deps.npc.position.z), 0.35);
    delete deps.npcState.navigationAnchor;
    deps.npcGeographic = { ...deps.npcGeographic, altitude: deps.npc.position.y };
    (0, deps.refreshDroppedStoneModels)();
    deps.structureCollisionDirty = true;
    deps.roads.splice(0, deps.roads.length, ...(save.roads ?? []).map(road => ({ ...road })));
    deps.world.setFloorCover(deps.structures, deps.roads);
    deps.surfacePaint.splice(0, deps.surfacePaint.length, ...(save.paint ?? []).map(paint => ({ ...paint, strokes: paint.strokes.map(stroke => ({ ...stroke })) })));
    restoreAtlasState(deps.atlasState, save.atlas);
    (0, deps.refreshRoads)();
    deps.world.setDepositExclusions([
      ...deps.buildingRecords.map(record => ({ x: record.x, z: record.z, radius: buildingRadius(record.kind) + 0.45 })),
      ...deps.structures.map(piece => ({ x: piece.x, z: piece.z, radius: 1 })),
    ]);
    restoreRoofSettings(deps.roofState, save);
    (0, deps.syncRoofControls)();
    (0, deps.refreshConstruction)();
    if (save.player.y !== undefined) {
      const ground = deps.world.heightAt(deps.player.position.x, deps.player.position.z);
      let support = floorSurface(deps.structures, deps.player.position.x, deps.player.position.z, save.player.y, ground);
      for (const building of deps.buildingRecords) {
        if (building.kind === 'storage') support = storageSurface(building, deps.player.position.x, deps.player.position.z, save.player.y, support);
      }
      const restoringDive = save.diving?.diving && ground < deps.waterLevel - 1.2 && save.player.y <= deps.surfaceSwimY;
      const restoringSwim = !save.diving?.diving && ground < deps.waterLevel - 1.2
        && save.player.y >= deps.surfaceSwimY - 0.5 && save.player.y <= deps.waterLevel + 0.45
        && !(support > deps.waterLevel - 1.2 && save.player.y >= support - 0.02);
      deps.player.position.y = restoringDive ? Math.max(ground + 0.3, save.player.y) : restoringSwim ? deps.surfaceSwimY : support;
      if (restoringDive || restoringSwim) {
        if (restoringDive) Object.assign(deps.divingState, save.diving);
        deps.playerMotion.swimming = true;
        deps.playerMotion.grounded = false;
        (0, deps.setJumpLabel)();
      }
    }
    (0, deps.initializeServiceStation)(save.serviceStation);
    (0, deps.initializeAutonomousNpc)(save.autonomousNpc, [
      ...(save.additionalWorkers ?? []), ...(save.secondSurvivor ? [save.secondSurvivor] : []),
    ]);
    (0, deps.initializeSecondSurvivor)(save.secondSurvivor, save.additionalWorkers);
    (0, deps.initializeAdditionalWorkers)(save.additionalWorkers, save.pendingAdditionalWorkers, save.expandedPopulation);
    let vacated = false;
    for (const { state } of (0, deps.workerEntries)()) vacated = vacateDeadOwner(deps.structures, state) || vacated;
    (0, deps.refreshResidenceMarkers)();
    deps.vehicle.position.y = (0, deps.roverSurfaceAt)(deps.vehicle.position.x, deps.vehicle.position.z, deps.vehicle.position.y);
    deps.vehicleGeographic.altitude = deps.vehicle.position.y;
    deps.vehicleMotion.roverSteeringYaw = 0;
    (0, deps.updateRoverVisual)(0, 0, 0, true);
    (0, deps.updatePowerLines)();
    (0, deps.rebaseWorld)();
    (0, deps.onLoad)(save);
    (0, deps.startGame)();
    if (vacated) void (0, deps.saveGame)(false);
    (0, deps.updateResources)();
    (0, deps.updateObjective)();
  };
}
