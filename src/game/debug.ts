import * as THREE from 'three';
import { getRoverVariant } from '../rover';
import type { AlienAmbush, AlienTarget } from '../alien';
import type { ConstructionStages } from '../construction-animation';
import type { Effects } from '../effects';
import type { EnemyAwareness } from '../enemy-awareness';
import type { EnemyKind } from '../enemies';
import type { Footprints } from '../footprints';
import type { SurfacePaint } from '../paint';
import type { RoadSegment } from '../roads';
import type { PlanetaryRuntimeFrame } from '../runtime-frame';
import type { ServiceStation } from '../service-station';
import type { AlienVariant } from '../systems/aliens/variants';
import type { BodyDebugState } from '../systems/wildlife/bodies';
import { cloneAnimalCorpse } from '../systems/wildlife/animal-corpse-state';
import { removalTargetKey, visibleInScene, type RemovalTarget } from '../systems/construction/removal-picker';
import type { BuildingRecord } from '../systems/construction/build-runtime';
import type { createPhysicalStoneRuntime } from '../systems/interaction/physical-stones';
import type { WorkerEntry } from '../systems/npc/population-state';
import { TreeClearance } from '../tree-occlusion';
import type { WaterEffects } from '../water-effects';
import type { GameContext } from './context';

function authoredTriangles(root?: THREE.Object3D) {
  let triangles = 0;
  root?.traverse(object => {
    if (object instanceof THREE.Mesh && visibleInScene(object))
      triangles += (object.geometry.index?.count ?? object.geometry.getAttribute('position')?.count ?? 0) / 3;
  });
  return triangles;
}

export interface DebugDependencies {
  readonly context: GameContext;
  wandererSnapshot?(): unknown;
  boatSnapshot?(): unknown;
  readonly runtimeFrame: PlanetaryRuntimeFrame;
  readonly npc: THREE.Group;
  readonly handTorch: { group: THREE.Group };
  readonly cameraGlobalPosition: THREE.Vector3;
  readonly residenceMarkers: { group: THREE.Group };
  readonly waterEffects: Pick<WaterEffects, 'activeCount'>;
  readonly footprints: Pick<Footprints, 'activeCount'>;
  readonly effects: Pick<Effects, 'activeCount' | 'lastImpact'>;
  readonly serviceStation: ServiceStation | null;
  readonly stationRuntime: { readonly model: THREE.Group | null };
  readonly renderer: {
    readonly info: {
      readonly render: { calls: number; triangles: number };
      readonly memory: { geometries: number; textures: number };
    };
  };
  readonly foliageAlphaCoverage: boolean;
  readonly animalModels: ReadonlyMap<string, THREE.Group>;
  readonly thrownStones: readonly { mesh: THREE.Mesh; motion: { velocity: { y: number } } }[];
  readonly enemyProjectiles: readonly { mesh: THREE.Mesh; remaining: number }[];
  readonly roads: readonly RoadSegment[];
  readonly roadModels: ReadonlyMap<string, THREE.Group>;
  readonly buildingRecords: readonly BuildingRecord[];
  readonly removalTarget: RemovalTarget<BuildingRecord> | null;
  readonly constructionStages: Pick<ConstructionStages, 'snapshot'>;
  readonly surfacePaint: readonly SurfacePaint[];
  readonly powerLines: THREE.Group;
  readonly sun: THREE.DirectionalLight;
  readonly moon: THREE.DirectionalLight;
  readonly canvas: Pick<HTMLCanvasElement, 'getBoundingClientRect'>;
  stoneHandlingSnapshot: ReturnType<typeof createPhysicalStoneRuntime>['stoneHandlingSnapshot'];
  workerEntries(): readonly Pick<WorkerEntry, 'actor' | 'state'>[];
  bodySnapshot?(): readonly BodyDebugState[];
  atlasPosition(): { latitude: number };
  spawnEnemy(kind: EnemyKind, x: number, z: number, variant?: AlienVariant): void;
}

export function installGameDebug(target: object, deps: DebugDependencies) {
  Object.defineProperty(target, '__newDawnState', {
    value: () => {
      const {
        scene, camera, player, world, motion: playerMotion, cameraInput, vehicleMotion, combat,
        constructionInput, pointerInput, population: populationState, inventory: inventoryState,
        session: gameSession, survival: { needs, rest, diving: divingState },
        entities: { vehicle, buildings, enemies, wildlife },
      } = deps.context;
      const { resources } = inventoryState;
      const {
        runtimeFrame, npc, handTorch, cameraGlobalPosition, residenceMarkers, waterEffects, footprints,
        effects, serviceStation, stationRuntime, renderer, foliageAlphaCoverage, animalModels, thrownStones,
        enemyProjectiles, roads, roadModels, buildingRecords, removalTarget, constructionStages, surfacePaint,
        powerLines, sun, moon, stoneHandlingSnapshot, workerEntries, atlasPosition,
      } = deps;
      return {
        bodies: deps.bodySnapshot?.() ?? [],
        boats: deps.boatSnapshot?.(),
        nightWanderers: deps.wandererSnapshot?.(),
        player: { x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.rotation.y },
        vehicle: { x: vehicle.position.x, y: vehicle.position.y, z: vehicle.position.z,
          yaw: vehicle.rotation.y, speed: vehicleMotion.vehicleSpeed, driving: vehicleMotion.driving, variant: getRoverVariant(vehicle) },
        runtimeFrame: { latitude: runtimeFrame.tangent.origin.latitude, longitude: runtimeFrame.tangent.origin.longitude },
        cameraAngle: cameraInput.cameraAngle, grounded: playerMotion.grounded, prone: playerMotion.prone, pronePending: playerMotion.pronePending, proneBlend: playerMotion.proneBlend, proneSlope: playerMotion.proneSlope, crawlBlock: playerMotion.crawlBlock, stones: combat.stones, selectedWeapon: combat.selectedWeapon, animationAction: combat.animationAction, animationActionTime: combat.animationActionTime, attackCooldown: combat.attackCooldown, lastStoneImpact: combat.lastStoneImpact,
        climbing: playerMotion.climbing ? { ...playerMotion.climbing } : null,
        stoneHandling: stoneHandlingSnapshot(),
        characterVisual: {
          authored: Boolean(player.getObjectByName('authored-character')),
          animation: (player.userData.authoredAvatar as { current?: string } | undefined)?.current ?? null,
          hat: player.getObjectByName('authored-character')?.getObjectByName('appearance-details')?.userData.hat ?? 'none',
          running: playerMotion.playerRunning,
          backpackBone: player.getObjectByName('survivor-backpack')?.parent?.name ?? null,
          backpackVisible: player.getObjectByName('survivor-backpack')?.visible ?? false,
          backpackEquipped: inventoryState.backpackEquipped,
          heldTools: ['chop', 'mine', 'weapon', 'stick', 'saw'].filter(kind =>
            (player.getObjectByName('authored-character') ?? player).getObjectByName(`tool-${kind}`)?.visible),
          torch: handTorch.group.visible,
          bucket: player.getObjectByName('carried-water-bucket')?.visible ?? false,
        },
        npcVisual: {
          authored: Boolean(npc.getObjectByName('authored-character')),
          bunBone: npc.getObjectByName('authored-character')?.getObjectByName('taru-high-bun')?.parent?.name ?? null,
          x: npc.position.x, z: npc.position.z,
        },
        autonomousNpc: populationState.autonomousNpcState ? { ...populationState.autonomousNpcState, visible: populationState.autonomousNpc?.visible ?? false,
          authored: Boolean(populationState.autonomousNpc?.getObjectByName('authored-character')) } : null,
        secondSurvivor: populationState.secondSurvivorState ? { ...populationState.secondSurvivorState, visible: populationState.secondSurvivor?.visible ?? false,
          authored: Boolean(populationState.secondSurvivor?.getObjectByName('authored-character')) } : null,
        population: workerEntries().map(({ state, actor }) => ({ ...state, visible: actor.visible })),
        cameraView: { pitch: cameraInput.cameraPitch, y: cameraGlobalPosition.y, directionY: camera.getWorldDirection(new THREE.Vector3()).y,
          distanceToPlayer: cameraGlobalPosition.distanceTo(player.position),
          groundClearance: cameraGlobalPosition.y - world.heightAt(cameraGlobalPosition.x, cameraGlobalPosition.z) },
        homeMarkers: residenceMarkers.group.children.map(marker => ({
          x: marker.position.x, y: marker.position.y, z: marker.position.z, rotation: marker.rotation.y,
        })),
        shelterGuests: deps.context.constructionState.structures.flatMap(piece =>
          piece.shelterGuest ? [{ floorId: piece.id, ...piece.shelterGuest }] : []),
        swimming: playerMotion.swimming, diving: { ...divingState, surfacing: playerMotion.surfacing }, waterContact: playerMotion.waterContact, waterEffects: waterEffects.activeCount,
        footprints: footprints.activeCount,
        impactEffects: effects.activeCount,
        lastImpactEffect: effects.lastImpact,
        health: combat.health, needs: { ...needs }, resources: { ...resources }, rest: { ...rest }, serviceStation: serviceStation ? { ...serviceStation } : null,
        stationGrowth: ['fern', 'shrub'].filter(kind => stationRuntime.model?.getObjectByName(`station-${kind}`)),
        stationUtilityLoaded: Boolean(stationRuntime.model?.getObjectByName('station-utility-box')),
        rendering: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
          foliageAlphaCoverage },
        terrainReady: world.terrainReady,
        snakes: wildlife.filter(animal => animal.species === 'snake').map(animal => {
          const model = animalModels.get(animal.id);
          let body = model?.getObjectByName('snake-body');
          const authored = model?.getObjectByName('authored-animal');
          if (authored) {
            body = undefined;
            authored.traverse(object => {
              if (object instanceof THREE.SkinnedMesh && visibleInScene(object)
                && (!(body instanceof THREE.Mesh) || object.geometry.getAttribute('position').count > body.geometry.getAttribute('position').count))
                body = object;
            });
          }
          if (!model || !(body instanceof THREE.Mesh)) return { id: animal.id, rendered: false };
          const positions = body.geometry.getAttribute('position');
          const point = new THREE.Vector3();
          let minimumClearance = Infinity, wave = 0;
          model.updateWorldMatrix(true, true);
          for (let i = 0; i < positions.count; i++) {
            point.fromBufferAttribute(positions, i);
            if (body instanceof THREE.SkinnedMesh) body.applyBoneTransform(i, point);
            if (i === 100) wave = point.x;
            body.localToWorld(point);
            if (model.parent) model.parent.worldToLocal(point);
            minimumClearance = Math.min(minimumClearance, point.y - world.heightAt(point.x, point.z));
          }
          return { id: animal.id, rendered: true, authored: !!authored, minimumClearance, bodyTriangles: (body.geometry.index?.count ?? positions.count) / 3,
            wave, x: animal.x, z: animal.z };
        }),
        trees: world.group.children.filter(object => object.userData.resource === 'wood').map(object => {
          const point = world.resourceLocation(object);
          return { id: object.userData.resourceId as string, x: point.x, z: point.z,
            family: object.userData.vegetationFamily as string, species: object.userData.treeSpecies as string,
            authored: object.userData.natureAuthored === true, variant: object.userData.natureVariant as string | undefined,
            harvest: world.treeHarvestState(object), falling: world.isTreeFalling(object),
            contacts: world.timberContactSamples(object), bentVertices: object.userData.groundBentVertices ?? 0 };
        }),
        bushes: world.group.children.filter(object => object.userData.resource === 'food').map(object => {
          const point = world.resourceLocation(object);
          return { id: object.userData.resourceId as string, x: point.x, z: point.z,
            arid: object.userData.aridShrub === true,
            authored: object.children.some(child => child.userData.bushFoliage && child.userData.natureGround) };
        }),
        cacti: world.group.children.filter(object => object.userData.vegetationFamily === 'cactus')
          .map(object => world.resourceLocation(object)),
        deposits: world.group.children.filter(object => object.userData.depositId).map(object => {
          const point = world.resourceLocation(object);
          return { id: object.userData.depositId as string, x: point.x, z: point.z,
            mineral: object.userData.mineral as string };
        }),
        groundArt: {
          hiddenByFloors: world.hiddenFloorCoverCount,
          stones: world.group.children.filter(object => object.userData.resource === 'stone' && object.userData.natureGround).length,
          deposits: world.group.children.filter(object => object.userData.depositId
            && object.children.some(child => child.userData.depositRock && child.userData.natureGround)).length,
          grass: world.group.children.filter(object => object instanceof THREE.InstancedMesh && object.count > 0
            && object.userData.groundCover === 'grass' && object.userData.natureGround).length,
          ferns: world.group.children.filter(object => object instanceof THREE.InstancedMesh && object.count > 0
            && object.userData.groundCover === 'fern' && object.userData.natureGround).length,
          shrubs: world.group.children.filter(object => object.userData.resource === 'food'
            && object.children.some(child => child.userData.bushFoliage && child.userData.natureGround)).length,
        },
        projectiles: thrownStones.map(({ mesh, motion }) => ({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z, velocityY: motion.velocity.y })),
        enemyProjectiles: enemyProjectiles.map(({ mesh, remaining }) => ({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z, remaining })),
        enemies: enemies.map(enemy => ({ id: enemy.id, kind: enemy.userData.enemyKind as EnemyKind,
          variant: enemy.userData.alienVariant as AlienVariant | undefined,
          x: enemy.position.x, y: enemy.position.y, z: enemy.position.z,
          health: enemy.userData.health as number, awareness: { ...(enemy.userData.awareness as EnemyAwareness) },
          target: enemy.userData.targetKind as AlienTarget,
          ambush: enemy.userData.ambush as AlienAmbush | null,
          authoredAnimation: enemy.getObjectByName('authored-alien')?.userData.animation ?? null,
          breachWindup: enemy.userData.breach ? { damage: enemy.userData.breach.blocker.damage ?? null } : null })),
        wildlife: wildlife.map(animal => ({ id: animal.id, species: animal.species, x: animal.x, z: animal.z, health: animal.health,
          corpsePhysics: animal.corpsePhysics ? cloneAnimalCorpse(animal.corpsePhysics) : null,
          corpseStatus: animalModels.get(animal.id)?.userData.corpsePhysics ?? null,
          heading: animal.heading, visualHeading: animalModels.get(animal.id)?.rotation.y ?? null,
          behavior: animal.behavior, carcassAge: animal.carcassAge ?? null,
          activity: animal.activity ?? null, juvenileAge: animal.juvenileAge ?? null,
          carcassStage: animalModels.get(animal.id)?.userData.carcassStage ?? null,
          carcassRoll: animalModels.get(animal.id)?.rotation.z ?? null,
          authored: Boolean(animalModels.get(animal.id)?.getObjectByName('authored-animal')),
          lod: animalModels.get(animal.id)?.getObjectByName('authored-animal')?.userData.creatureLOD ?? null,
          authoredTriangles: authoredTriangles(animalModels.get(animal.id)?.getObjectByName('authored-animal')),
          animation: animalModels.get(animal.id)?.getObjectByName('authored-animal')?.userData.animation ?? null,
          flightHeight: animal.species === 'bird' ? animalModels.get(animal.id)?.userData.flightHeight ?? 0 : null })),
        roads: roads.map(road => ({ id: road.id, x: road.x, z: road.z,
          modelX: roadModels.get(road.id)?.position.x, modelZ: roadModels.get(road.id)?.position.z })),
        storageVisuals: buildings.flatMap((model, index) => {
          if (buildingRecords[index]?.kind !== 'storage') return [];
          return [{ counts: ['storage-wood', 'storage-stone', 'storage-supplies'].map(name => {
            const item = model.getObjectByName(name);
            return item instanceof THREE.InstancedMesh ? item.count : -1;
          }) }];
        }),
        removal: { active: constructionInput.toolMode === 'remove', target: removalTarget ? removalTargetKey(removalTarget) : null },
        paintTarget: pointerInput.paintAimTarget,
        constructionStages: constructionStages.snapshot(),
        paint: surfacePaint.map(entry => ({ ...entry, strokes: entry.strokes.map(stroke => ({ ...stroke })) })),
        powerLines: powerLines.children.filter((child): child is THREE.Line => child instanceof THREE.Line).map(line => {
          const points = line.geometry.getAttribute('position');
          return { x: line.position.x, y: line.position.y, z: line.position.z,
            first: { x: points.getX(0), y: points.getY(0), z: points.getZ(0) },
            second: { x: points.getX(1), y: points.getY(1), z: points.getZ(1) } };
        }),
        lighting: {
          minute: gameSession.gameMinutes, day: gameSession.day, latitude: atlasPosition().latitude,
          sun: { x: sun.position.x, y: sun.position.y, z: sun.position.z, targetX: sun.target.position.x, targetY: sun.target.position.y, targetZ: sun.target.position.z,
            targetInScene: sun.target.parent === scene, castsShadow: sun.castShadow },
          moon: { x: moon.position.x, y: moon.position.y, z: moon.position.z, targetX: moon.target.position.x, targetY: moon.target.position.y, targetZ: moon.target.position.z,
            targetInScene: moon.target.parent === scene, castsShadow: moon.castShadow },
        },
      };
    },
  });
  Object.defineProperty(target, '__newDawnProject', {
    value: (position: { x: number; y: number; z: number }) => {
      const point = deps.runtimeFrame.projectedToRender(position).project(deps.context.camera);
      const rect = deps.canvas.getBoundingClientRect();
      return { x: rect.left + (point.x + 1) * rect.width / 2, y: rect.top + (1 - point.y) * rect.height / 2, depth: point.z };
    },
  });
  Object.defineProperty(target, '__newDawnAnimalFooting', {
    value: (id: string) => {
      const model = deps.animalModels.get(id), visual = model?.getObjectByName('authored-animal');
      if (!model || !visual) return null;
      const vertex = new THREE.Vector3();
      let clearance = Infinity;
      model.updateMatrixWorld(true);
      visual.traverse(object => {
        if (!(object instanceof THREE.SkinnedMesh) || !visibleInScene(object)) return;
        const positions = object.geometry.getAttribute('position');
        for (let index = 0; index < positions.count; index++) {
          object.localToWorld(object.getVertexPosition(index, vertex));
          if (model.parent) model.parent.worldToLocal(vertex);
          clearance = Math.min(clearance, vertex.y - deps.context.world.heightAt(vertex.x, vertex.z));
        }
      });
      return { clearance, pitch: model.rotation.x, roll: model.rotation.z };
    },
  });
  Object.defineProperty(target, '__newDawnProtectedRay', {
    value: (x: number, y: number) => {
      const { scene, camera, world } = deps.context;
      const { canvas, runtimeFrame, stationRuntime } = deps;
      const rect = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld();
      ray.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1), camera);
      const stationModel = stationRuntime.model;
      const station = stationModel && ray.intersectObject(stationModel, true).find(hit => visibleInScene(hit.object));
      const nearby = world.group.children.filter(object => {
        if (!object.userData.resource && !object.userData.depositId) return false;
        const point = runtimeFrame.projectedToRender(world.resourcePosition(object));
        const radius = object.userData.resource === 'wood' ? 18 : 4;
        return ray.ray.distanceSqToPoint(point) <= radius * radius;
      });
      const nature = ray.intersectObjects(nearby, true)
        .find(hit => visibleInScene(hit.object));
      return { station: station?.distance ?? null, nature: nature?.distance ?? null };
    },
  });
  Object.defineProperty(target, '__newDawnSpawnEnemy', {
    value: (kind: EnemyKind, x: number, z: number, variant?: AlienVariant) => variant
      ? (0, deps.spawnEnemy)(kind, x, z, variant) : (0, deps.spawnEnemy)(kind, x, z),
  });
  Object.defineProperty(target, '__newDawnFoliageClearance', {
    value: () => {
      const { world } = deps.context;
      let active = 0;
      for (const tree of world.group.children) {
        if (tree.userData.resource !== 'wood') continue;
        tree.traverse(object => {
          if (!(object instanceof THREE.Mesh)) return;
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            const clearance: unknown = material.userData.treeClearance;
            if (/leaves|twig/i.test(material.name) && clearance instanceof TreeClearance && clearance.amount.value > 0.1) active++;
          }
        });
      }
      return active;
    },
  });
  Object.defineProperty(target, '__newDawnUseLegacyFoliageFade', {
    value: () => {
      const { world } = deps.context;
      for (const tree of world.group.children) {
        if (tree.userData.resource !== 'wood') continue;
        tree.traverse(object => {
          if (!(object instanceof THREE.Mesh)) return;
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            const clearance: unknown = material.userData.treeClearance;
            if (!/leaves|twig/i.test(material.name) || !(clearance instanceof TreeClearance)) continue;
            clearance.amount.value = 0;
            delete material.userData.treeClearance;
          }
        });
      }
    },
  });
}
