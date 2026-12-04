import * as THREE from 'three';
import { dampAngle } from '../../camera';
import { disposeCharacter } from '../../characters';
import { pieceBlocks, type StructuralPiece } from '../../construction';
import { geographicBearing, geographicDistanceMeters, type GeographicPosition } from '../../geography';
import { nearestPlanetPosition, planetOffset, planetPositionToGeographic } from '../../planet';
import type { PlanetaryRuntimeFrame } from '../../runtime-frame';
import { serviceStationWall } from '../../service-station-render';
import { emptyStock, stockRoom, STORAGE_CAPACITY, type ResourceStock } from '../../storage';
import type { World } from '../../world';
import type { WildlifeCollision } from '../../wildlife-collision';
import { chooseNpcActivity, type NpcState } from './taru';

type TaruBuilding = { kind: string; x: number; z: number; contents?: ResourceStock };

export interface TaruRuntimeDependencies {
  readonly world: World;
  readonly npc: THREE.Group;
  readonly npcState: NpcState;
  npcGeographic: GeographicPosition;
  readonly buildings: readonly THREE.Group[];
  readonly buildingRecords: readonly TaruBuilding[];
  readonly structures: readonly StructuralPiece[];
  readonly serviceStation: { x: number; z: number } | null;
  readonly enemies: readonly THREE.Group[];
  readonly runtimeFrame: Pick<PlanetaryRuntimeFrame, 'move'>;
  readonly wildlifeCollision: Pick<WildlifeCollision, 'moveBody'>;
  reportCollisionUnavailable(reason: string): void;
  worldDistance(a: THREE.Vector3, b: THREE.Vector3): number;
  updateResources(): void;
  updateObjective(): void;
  saveGame(notify: boolean): Promise<boolean>;
  animateCharacter(character: THREE.Group, dt: number, movement: number, running: boolean,
    action: 'mine' | 'gather' | 'saw' | undefined, carrying: boolean, actionTime: number): void;
}

export function createTaruRuntime(deps: TaruRuntimeDependencies) {
  function npcDeliveryAmount(): number {
    return deps.npcState.carryingAmount ?? (deps.npcState.carrying === 'wood' ? 3 : 2);
  }

  function deliveryStorageIndex(): number {
    return deps.buildingRecords.findIndex(b => b.kind === 'storage'
      && (deps.npcState.carrying === null || stockRoom(b.contents ?? emptyStock(), STORAGE_CAPACITY) >= npcDeliveryAmount()));
  }

  function updateNpc(dt: number) {
    const npc = deps.npc;
    const npcState = deps.npcState;
    npc.userData.workTimer = Math.max(0, ((npc.userData.workTimer as number | undefined) ?? 0) - dt);
    const storageIndex = deliveryStorageIndex();
    const storage = deps.buildings[storageIndex];
    const threat = deps.enemies.find(enemy => !enemy.userData.dead && deps.worldDistance(enemy.position, npc.position) < 6);
    const activity = chooseNpcActivity(npcState, Boolean(storage), Boolean(threat));
    let destination: THREE.Vector3 | undefined;
    if (activity === 'gathering' && npcState.job !== 'idle') {
      const target = deps.world.findNearest(npc.position.x, npc.position.z, 40, npcState.job);
      if (target) {
        destination = deps.world.resourcePosition(target);
        if (geographicDistanceMeters(deps.npcGeographic,
          planetPositionToGeographic(destination.x, destination.z)) < 1.3) {
          destination = undefined;
          if (npc.userData.workTimer === 0) {
            if (npcState.job === 'wood') {
              const result = deps.world.workTree(target, true, npc.position);
              if (result && result.kind !== 'falling' && result.kind !== 'needs-saw'
                && result.kind !== 'out-of-reach' && result.kind !== 'limit') {
                npc.userData.workTimer = 0.75;
                const target = nearestPlanetPosition(result.position.x, result.position.z, npc.position.x, npc.position.z);
                if (Math.hypot(target.x - npc.position.x, target.z - npc.position.z) > 0.01) {
                  npc.rotation.y = Math.atan2(target.x - npc.position.x, target.z - npc.position.z);
                }
                if (result.kind !== 'collected') npc.userData.sawTarget = result.position.clone();
                if (result.kind === 'collected') {
                  npcState.carrying = 'wood';
                  npcState.carryingAmount = result.amount;
                }
                void deps.saveGame(false);
              }
            } else {
              const found = deps.world.gatherNearest(npc.position.x, npc.position.z, 1.4, 'stone');
              if (found) {
                npcState.carrying = 'stone';
                npcState.carryingAmount = 2;
                npc.userData.workTimer = 0.6;
                void deps.saveGame(false);
              }
            }
          }
        }
      }
    } else if (activity === 'delivering' && storage) {
      destination = storage.position;
      if (geographicDistanceMeters(deps.npcGeographic,
        planetPositionToGeographic(storage.position.x, storage.position.z)) < 2) {
        if (npcState.carrying) {
          const contents = deps.buildingRecords[storageIndex].contents ??= emptyStock();
          contents[npcState.carrying] += npcDeliveryAmount();
        }
        npcState.carrying = null;
        npcState.carryingAmount = undefined;
        destination = undefined;
        deps.updateResources();
        deps.updateObjective();
        void deps.saveGame(false);
      }
    } else if (activity === 'taking cover' && threat) {
      const away = npc.position.clone().sub(threat.position).setY(0).normalize();
      destination = npc.position.clone().addScaledVector(away, 3);
    }
    const cargo = npc.getObjectByName('cargo');
    if (npcState.carrying && !cargo) {
      const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.4, 0.35), new THREE.MeshStandardMaterial({ color: '#b69662' }));
      parcel.position.set(0, 1.05, 0.48);
      parcel.name = 'cargo';
      npc.add(parcel);
    } else if (!npcState.carrying && cargo) { npc.remove(cargo); disposeCharacter(cargo); }
    let recovering = false;
    if (destination) {
      const destinationPosition = { x: destination.x, z: destination.z };
      const destinationGeographic = planetPositionToGeographic(destinationPosition.x, destinationPosition.z);
      const bearing = THREE.MathUtils.radToDeg(geographicBearing(deps.npcGeographic, destinationGeographic));
      const remaining = geographicDistanceMeters(deps.npcGeographic, destinationGeographic);
      const next = deps.runtimeFrame.move(npc.position, deps.npcGeographic, bearing, Math.min(remaining, 1.6 * dt));
      const blocker = deps.buildingRecords.find(b => geographicDistanceMeters(next.geographic,
        planetPositionToGeographic(b.x, b.z)) < 1.65
        && geographicDistanceMeters(destinationGeographic, planetPositionToGeographic(b.x, b.z)) > 2);
      let candidate = next;
      if (blocker) {
        const offset = planetOffset(blocker, npc.position);
        const tangentBearing = Math.atan2(-offset.z, offset.x) * 180 / Math.PI;
        candidate = deps.runtimeFrame.move(npc.position, deps.npcGeographic, tangentBearing, dt * 1.6);
      }
      if (blocker || !deps.structures.some(piece => pieceBlocks(piece, candidate.x, npc.position.y, candidate.z))) {
        const result = deps.wildlifeCollision.moveBody({
          body: { id: 'worker:taru', pose: { position: { x: npc.position.x, z: npc.position.z, geographic: deps.npcGeographic },
            bottomY: npc.position.y }, radius: 0.35, height: 1.8 },
          to: { position: candidate, bottomY: npc.position.y }, dt, includeStatic: false, recoveryDistance: dt * 1.6,
        });
        if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
        if (result.travelledM > 0.00001) {
          npc.position.x = result.pose.position.x;
          npc.position.z = result.pose.position.z;
          deps.npcGeographic = result.pose.position.geographic ?? planetPositionToGeographic(npc.position.x, npc.position.z, npc.position.y);
        }
      }
      npc.rotation.y = dampAngle(npc.rotation.y, THREE.MathUtils.degToRad(bearing), 8, dt);
    } else if (dt > 0) {
      const currentGround = deps.world.heightAt(npc.position.x, npc.position.z);
      if (!Number.isFinite(currentGround)) deps.reportCollisionUnavailable('unavailable');
      else {
        const result = deps.wildlifeCollision.moveBody({
          body: { id: 'worker:taru', pose: { position: { x: npc.position.x, z: npc.position.z, geographic: deps.npcGeographic },
            bottomY: npc.position.y }, radius: 0.35, height: 1.8 },
          to: { position: { x: npc.position.x, z: npc.position.z, geographic: deps.npcGeographic }, bottomY: npc.position.y },
          dt, recoveryDistance: dt * 1.6,
          canOccupy: point => {
            const ground = deps.world.heightAt(point.x, point.z);
            const station = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, point.x, point.z);
            return Number.isFinite(ground) && Math.abs(ground - currentGround) < 0.5
              && (currentGround <= 0.1 ? ground >= currentGround - 1e-5 : ground > 0.1)
              && !(station && serviceStationWall(point.x, point.z, station, 0.35));
          },
        });
        if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
        if (result.travelledM > 0.00001) {
          npc.position.x = result.pose.position.x;
          npc.position.z = result.pose.position.z;
          deps.npcGeographic = result.pose.position.geographic ?? planetPositionToGeographic(npc.position.x, npc.position.z, npc.position.y);
          recovering = true;
        }
      }
    }
    npc.position.y = deps.world.heightAt(npc.position.x, npc.position.z);
    deps.npcGeographic = { ...deps.npcGeographic, altitude: npc.position.y };
    deps.animateCharacter(npc, dt, destination || recovering ? 1 : 0, false, npc.userData.workTimer > 0
      ? (npcState.job === 'stone' ? 'mine' : npcState.carrying ? 'gather' : 'saw') : undefined,
    Boolean(npcState.carrying) && npc.userData.workTimer === 0, npc.userData.workTimer as number);
  }

  return { npcDeliveryAmount, deliveryStorageIndex, updateNpc };
}
