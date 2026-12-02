import { Color, Fog, type DirectionalLight, type Vector3 } from 'three';
import type { ConstructionRenderer } from '../construction-render';
import type { Effects } from '../effects';
import type { GeographicPosition } from '../geography';
import { planetPositionToGeographic } from '../planet';
import type { PlanetaryRuntimeFrame } from '../runtime-frame';
import type { ServiceStation } from '../service-station';
import type { ShelterIndex } from '../shelter';
import type { Sky } from '../sky';
import type { createEnemyRuntime } from '../systems/aliens/runtime';
import type { createFollowCamera } from '../systems/camera/follow';
import type { createPlayerPose } from '../systems/character/player-pose';
import type { createBuildPreview } from '../systems/construction/preview-runtime';
import type { createBuildingUtilities } from '../systems/construction/utilities';
import type { createEnvironmentRuntime } from '../systems/environment/runtime';
import type { createFirePresentation } from '../systems/fire/presentation';
import type { createMovementRuntime } from '../systems/input/movement-runtime';
import type { createInteractionHint } from '../systems/interaction/hint';
import type { WorkerEntry } from '../systems/npc/population-state';
import type { createAutonomousNpcRuntime } from '../systems/npc/runtime';
import type { createResidenceMarkerRuntime } from '../systems/ownership/marker-runtime';
import type { createSurvivalRuntime } from '../systems/survival/runtime';
import type { createSurfaceEffects } from '../systems/survival/surface-effects';
import type { WaterEffects } from '../water-effects';
import type { AnimalState, updateWildlife } from '../wildlife';
import type { WildlifeCollision } from '../wildlife-collision';
import type { GameSystem } from './system';

export interface SimulationDependencies {
  readonly seed: number;
  readonly wildlife: AnimalState[];
  readonly playerGeographic: GeographicPosition;
  readonly serviceStation: ServiceStation | null;
  readonly cameraGlobalPosition: Vector3;
  readonly renderOrigin: Vector3;
  readonly waterLevel: number;
  readonly sun: DirectionalLight;
  readonly moon: DirectionalLight;
  readonly effects: Pick<Effects, 'update'>;
  readonly waterEffects: Pick<WaterEffects, 'update'>;
  readonly survival: Pick<ReturnType<typeof createSurvivalRuntime>, 'updateNeeds' | 'updateRest'>;
  readonly utilities: Pick<ReturnType<typeof createBuildingUtilities>, 'updateSmelting' | 'updateStorageVisuals' | 'rotateTurbines' | 'updatePower'>;
  readonly construction: Pick<ConstructionRenderer, 'update'> & { shelter: Pick<ShelterIndex, 'status'> };
  readonly markers: Pick<ReturnType<typeof createResidenceMarkerRuntime>, 'update'>;
  readonly runtimeFrame: Pick<PlanetaryRuntimeFrame, 'move'>;
  readonly wildlifeCollision: WildlifeCollision;
  readonly preview: Pick<ReturnType<typeof createBuildPreview>, 'update'>;
  readonly camera: Pick<ReturnType<typeof createFollowCamera>, 'update'>;
  readonly sky: Pick<Sky, 'update'>;
  readonly fire: Pick<ReturnType<typeof createFirePresentation>, 'update'>;
  readonly updateEnvironment: ReturnType<typeof createEnvironmentRuntime>;
  readonly updateMovement: ReturnType<typeof createMovementRuntime>;
  readonly updateSurfaceEffects: ReturnType<typeof createSurfaceEffects>;
  readonly updateEnemies: ReturnType<typeof createEnemyRuntime>['updateEnemies'];
  readonly updatePlayerPose: ReturnType<typeof createPlayerPose>;
  readonly updateInteractionHint: ReturnType<typeof createInteractionHint>;
  now(): number;
  commitGroundJump(): void;
  updateRuntimeFrame(): void;
  rebaseWorld(): void;
  projectWorldEntities(): void;
  updatePhysicalStones(dt: number): void;
  stationDistance(position: { x: number; z: number }): number;
  updateRoverVisual(dt: number, travel: number, turn: number): void;
  updateNpc(dt: number): void;
  spawnPendingAdditionalWorkers(): boolean;
  workerEntries(): WorkerEntry[];
  updateAutonomousNpc: ReturnType<typeof createAutonomousNpcRuntime>['updateAutonomousNpc'];
  updateWorkerReplacements(dt: number): void;
  updateWildlife: typeof updateWildlife;
  damagePlayer(damage: number, message: string): void;
  updateAnimalModels(elapsed: number, dt: number): void;
  updateMelee(dt: number): void;
  updateThrownStones(dt: number): void;
  updateEnemyProjectiles(dt: number): void;
  syncConstructionStages(dt: number): void;
  aimRemoval(x: number, y: number): void;
}

export function createSimulationSystem(deps: SimulationDependencies): GameSystem {
  return {
    id: 'simulation',
    init() {},
    update(context, dt) {
      const { motion: playerMotion, session: gameSession, renderSettings, combat, vehicleMotion,
        constructionInput, pointerInput, population: populationState } = context;
      if (playerMotion.pendingGroundJump !== null && (0, deps.now)() >= playerMotion.pendingGroundJump) (0, deps.commitGroundJump)();
      (0, deps.updateRuntimeFrame)();
      deps.survival.updateNeeds(dt);
      const wind = Math.max(0, 0.7 + 0.9 * Math.sin(gameSession.gameMinutes / 1440 * Math.PI * 2));
      deps.effects.update(dt, context.player.position, wind, renderSettings.graphicsQuality);
      deps.waterEffects.update(dt);
      (0, deps.updateMelee)(dt);
      deps.utilities.updateSmelting(dt);
      combat.attackCooldown = Math.max(0, combat.attackCooldown - dt);
      combat.enemyHitCooldown = Math.max(0, combat.enemyHitCooldown - dt);
      combat.spawnCooldown = Math.max(0, combat.spawnCooldown - dt);
      combat.animationActionTime = Math.max(0, combat.animationActionTime - dt);
      gameSession.gameMinutes += dt * gameSession.gameSpeed;
      if (gameSession.gameMinutes >= 1440) { gameSession.gameMinutes -= 1440; gameSession.day++; }
      const { season, weather, celestial, lighting } = (0, deps.updateEnvironment)(dt, wind);

      const { actualMovement, roverTravel, roverTurn, length } = (0, deps.updateMovement)(dt);
      (0, deps.updateSurfaceEffects)(dt, actualMovement, season, weather);
      (0, deps.updateRuntimeFrame)();
      const lightingFocus = vehicleMotion.driving ? context.entities.vehicle.position : context.player.position;
      deps.sun.position.copy(lightingFocus).addScaledVector(celestial.sun, 50);
      deps.sun.target.position.copy(lightingFocus);
      deps.moon.position.copy(lightingFocus).addScaledVector(celestial.moon, 50);
      deps.moon.target.position.copy(lightingFocus);
      (0, deps.rebaseWorld)();
      context.world.updateChunks(context.player.position.x, context.player.position.z);
      (0, deps.projectWorldEntities)();
      (0, deps.updatePhysicalStones)(dt);
      if (deps.serviceStation && !deps.serviceStation.discovered && (0, deps.stationDistance)(context.player.position) < 9) {
        deps.serviceStation.discovered = true;
        (0, context.ui.toast)('Old service station discovered');
        void (0, context.save.save)(false);
      }
      (0, deps.updateRoverVisual)(dt, roverTravel, roverTurn);
      deps.construction.update(dt, context.player.position, deps.cameraGlobalPosition, deps.renderOrigin);
      deps.markers.update(dt);

      const elapsed = (0, deps.now)();
      (0, deps.updateNpc)(dt);
      if (populationState.pendingAdditionalWorkers.length && (populationState.additionalSpawnRetry -= dt) <= 0) {
        populationState.additionalSpawnRetry = 15;
        if ((0, deps.spawnPendingAdditionalWorkers)()) void (0, context.save.save)(false);
      }
      for (const { actor, state, runtime } of (0, deps.workerEntries)()) (0, deps.updateAutonomousNpc)(dt, lighting.daylight, actor, state, runtime);
      (0, deps.updateWorkerReplacements)(dt);
      deps.utilities.updateStorageVisuals(dt);
      (0, deps.updateWildlife)(deps.wildlife, dt, deps.seed, {
        x: context.player.position.x, z: context.player.position.z, geographic: deps.playerGeographic,
      }, (x, z) => context.world.heightAt(x, z), (damage, predator) => {
        if (!vehicleMotion.driving) (0, deps.damagePlayer)(damage, `A ${predator} attacked!`);
      }, (position, bearing, distance, geographic) => deps.runtimeFrame.move(position,
        geographic ?? planetPositionToGeographic(position.x, position.z), bearing, distance), deps.wildlifeCollision);
      (0, deps.updateAnimalModels)(elapsed, dt);

      deps.utilities.rotateTurbines(dt);
      context.world.animate(elapsed, wind, dt);
      deps.utilities.updatePower(wind, dt);

      (0, deps.updateEnemies)(dt, elapsed, lighting, actualMovement, playerMotion.playerRunning);
      (0, deps.updateThrownStones)(dt);
      (0, deps.updateEnemyProjectiles)(dt);

      deps.preview.update(dt);

      const focus = deps.camera.update(dt);
      if (deps.cameraGlobalPosition.y < deps.waterLevel && context.scene.fog instanceof Fog) {
        context.scene.fog.color.set('#315e68');
        context.scene.fog.near = 2;
        context.scene.fog.far = Math.min(context.scene.fog.far, 28);
      }
      if (context.scene.background instanceof Color) {
        deps.sky.update(deps.cameraGlobalPosition, celestial, lighting.daylight, lighting.twilight, context.scene.background, weather, wind, dt);
      }
      context.world.updateTreeOcclusion(deps.cameraGlobalPosition, focus, dt);

      (0, deps.updatePlayerPose)(dt, actualMovement);
      deps.fire.update(dt, elapsed, wind);
      (0, deps.syncConstructionStages)(dt);
      if (constructionInput.toolMode === 'remove' && pointerInput.removalMouseAim && !pointerInput.removalGesture && pointerInput.cameraPointers.size === 0) {
        pointerInput.removalAimTimer -= dt;
        if (pointerInput.removalAimTimer <= 0) {
          (0, deps.aimRemoval)(pointerInput.removalMouseAim.x, pointerInput.removalMouseAim.y);
          pointerInput.removalAimTimer = 0.2;
        }
      }
      (0, deps.updateInteractionHint)(dt);
      const restingInShelter = !vehicleMotion.driving && !playerMotion.swimming && playerMotion.grounded && !constructionInput.buildMode && constructionInput.toolMode === 'normal'
        && length <= 0.08 && actualMovement === 0 && combat.animationActionTime <= 0 && combat.enemyHitCooldown === 0
        && deps.construction.shelter.status(context.player.position.x, context.player.position.y, context.player.position.z) === 'sheltered';
      deps.survival.updateRest(dt, restingInShelter);
    },
  };
}
