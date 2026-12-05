import * as THREE from 'three';
import { cameraRelativeMovement, dampAngle, type CameraSettings } from '../../camera';
import { FLOOR_HEIGHT, floorBlocksMove, floorCeiling, floorSurface, hatchBlocksBody, isFloorPiece,
  pieceBlocks, type StructuralPiece } from '../../construction';
import { constrainSwimHeight, type DivingState } from '../../diving';
import type { BuildingPosition } from '../../gameplay';
import { geographicBearing, transportBearing, type GeographicPosition } from '../../geography';
import { bearingToProjectedAngle, movePlanetPosition, nearestPlanetPosition, planetDistanceMeters, planetPositionToGeographic, projectedAngleToBearing } from '../../planet';
import { commitRoverDrive, getRoverVariant, proposeRoverDrive, roverHitsExistingObjects, roverPathBlocked } from '../../rover';
import type { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { ServiceStation } from '../../service-station';
import { serviceStationWall } from '../../service-station-render';
import type { WildlifeCollision } from '../../wildlife-collision';
import type { World } from '../../world';
import type { PlayerMotionState } from '../../game/player-motion';
import { buildingBlocks } from '../../physics';
import { storageCeiling, storageSurface } from '../storage/collision';

export interface MovementRuntimeDependencies {
  readonly player: THREE.Group;
  readonly playerMotion: PlayerMotionState;
  readonly vehicle: THREE.Group;
  readonly world: Pick<World, 'heightAt'>;
  readonly runtimeFrame: PlanetaryRuntimeFrame;
  readonly buildingRecords: readonly (BuildingPosition & { y?: number; rotation?: number })[];
  readonly structures: readonly StructuralPiece[];
  readonly serviceStation: ServiceStation | null;
  readonly divingState: DivingState;
  readonly wildlifeCollision: Pick<WildlifeCollision, 'moveBody' | 'playerBody'>;
  readonly keys: Set<string>;
  readonly move: THREE.Vector2;
  readonly previousInput: THREE.Vector2;
  readonly joystick: { readonly active: boolean };
  readonly canvas: HTMLCanvasElement;
  readonly cameraSettings: Pick<CameraSettings, 'autoFollow'>;
  readonly cameraPitch: number;
  readonly manualCameraUntil: number;
  readonly driving: boolean;
  readonly buildMode: boolean;
  readonly accelerateTouch: boolean;
  readonly brakeTouch: boolean;
  readonly WATER_LEVEL: number;
  readonly SURFACE_SWIM_Y: number;
  playerGeographic: GeographicPosition;
  vehicleGeographic: GeographicPosition;
  cameraAngle: number;
  movementBasis: number;
  vehicleSpeed: number;
  roverSteeringYaw: number;
  gameplayBlocked(): boolean;
  advanceLadder(inputZ: number, dt: number): number;
  proneSurface(position: { x: number; y: number; z: number }, bearing: number): number | undefined;
  enterProne(): void;
  roverSurfaceAt(x: number, z: number, referenceY: number): number;
  updateBoatRider?(dt: number, inputX: number, inputZ: number): number | undefined;
  parkedRoverBlocks?(x: number, y: number, z: number): boolean;
  transportCameraAngle(angle: number, start: GeographicPosition, destination: GeographicPosition): number;
  transportCharacterYaw(yaw: number, start: GeographicPosition, destination: GeographicPosition): number;
  reportCollisionUnavailable(reason: string): void;
  setJumpLabel(): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function createMovementRuntime(deps: MovementRuntimeDependencies) {
  let roverSlipYaw = 0;
  function storageSupportAt(x: number, z: number, fromY: number, ground: number) {
    let surface = ground;
    for (const building of deps.buildingRecords) {
      if (building.kind === 'storage' && building.y !== undefined) surface = storageSurface({ ...building, y: building.y }, x, z, fromY, surface);
    }
    return surface;
  }
  function surfaceAt(x: number, z: number, fromY: number, ground: number) {
    return storageSupportAt(x, z, fromY, floorSurface(deps.structures, x, z, fromY, ground));
  }
  return function updateMovement(dt: number) {
    if (!deps.driving || Math.abs(deps.vehicleSpeed) < 0.05) roverSlipYaw = 0;
    let actualMovement = 0;
    let roverTravel = 0;
    let roverTurn = 0;
    let inputX = deps.gameplayBlocked() ? 0 : deps.move.x;
    let inputZ = deps.gameplayBlocked() ? 0 : deps.move.y;
    if (!deps.gameplayBlocked()) {
      if (deps.keys.has('KeyA') || deps.keys.has('ArrowLeft')) inputX -= 1;
      if (deps.keys.has('KeyD') || deps.keys.has('ArrowRight')) inputX += 1;
      if (deps.keys.has('KeyW') || deps.keys.has('ArrowUp')) inputZ -= 1;
      if (deps.keys.has('KeyS') || deps.keys.has('ArrowDown')) inputZ += 1;
    }
    const length = Math.hypot(inputX, inputZ);
    const boatMovement = deps.updateBoatRider?.(dt, inputX, inputZ);
    if (boatMovement !== undefined) {
      deps.playerMotion.playerRunning = false;
      deps.previousInput.set(0, 0);
      return { actualMovement: boatMovement, roverTravel, roverTurn, length };
    }
    deps.playerMotion.playerRunning = !deps.gameplayBlocked() && (deps.keys.has('ShiftLeft') || deps.keys.has('ShiftRight')
      || deps.joystick.active && deps.move.length() >= 0.85);
    if (deps.playerMotion.prone) deps.playerMotion.playerRunning = false;
    const speed = deps.playerMotion.swimming ? 2.4 : deps.playerMotion.prone ? 0.9 : deps.playerMotion.playerRunning ? 6.5 : 4;
    if (deps.playerMotion.climbing) {
      actualMovement = deps.advanceLadder(inputZ, dt);
      deps.previousInput.set(0, 0);
    } else if (deps.driving) {
      const throttle = !deps.gameplayBlocked() && deps.brakeTouch ? -1 : !deps.gameplayBlocked() && deps.accelerateTouch ? 1 : -inputZ;
      const proposal = proposeRoverDrive({ speedMps: deps.vehicleSpeed, steerYawRad: deps.roverSteeringYaw, slipYawRad: roverSlipYaw },
        { throttle, steer: inputX }, dt, getRoverVariant(deps.vehicle));
      const proposedYaw = deps.vehicle.rotation.y + proposal.turnRad;
      const dx = Math.cos(proposedYaw);
      const dz = -Math.sin(proposedYaw);
      const headingAngle = Math.atan2(dx, dz);
      const headingBearing = projectedAngleToBearing(deps.vehicle.position, headingAngle);
      let transportedHeading = headingAngle;
      const travelBearing = projectedAngleToBearing(deps.vehicle.position, headingAngle + proposal.slipYawRad)
        + (proposal.signedMeters < 0 ? 180 : 0);
      const oldVehicleGeographic = deps.vehicleGeographic;
      const nextPosition = deps.runtimeFrame.move(deps.vehicle.position, oldVehicleGeographic, travelBearing, Math.abs(proposal.signedMeters));
      const nextGeographic = nextPosition.geographic;
      const nextX = nextPosition.x;
      const nextZ = nextPosition.z;
      const nextY = deps.roverSurfaceAt(nextX, nextZ, deps.vehicle.position.y);
      transportedHeading = bearingToProjectedAngle(nextPosition, transportBearing(oldVehicleGeographic, nextGeographic, headingBearing));
      const stationCenter = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, deps.vehicle.position.x, deps.vehicle.position.z);
      const blocked = roverPathBlocked(deps.vehicle.position, nextPosition, (x, z) => deps.world.heightAt(x, z) <= -0.5
        || Boolean(stationCenter && serviceStationWall(x, z, stationCenter, 1))
        || deps.parkedRoverBlocks?.(x, nextY, z) === true)
        || roverHitsExistingObjects(deps.vehicle.position, nextPosition, deps.vehicle.position.y, deps.buildingRecords, deps.structures);
      if (!blocked) {
        roverTravel = planetDistanceMeters(deps.vehicle.position, nextPosition) * Math.sign(proposal.signedMeters);
        roverTurn = proposal.turnRad;
        deps.vehicle.position.x = nextX;
        deps.vehicle.position.z = nextZ;
        deps.vehicle.position.y = nextY;
        deps.vehicleGeographic = { ...nextGeographic, altitude: deps.vehicle.position.y };
        deps.vehicle.rotation.y = transportedHeading - Math.PI / 2;
        deps.cameraAngle = deps.transportCameraAngle(deps.cameraAngle, oldVehicleGeographic, nextGeographic);
        deps.movementBasis = deps.transportCameraAngle(deps.movementBasis, oldVehicleGeographic, nextGeographic);
      }
      const committed = commitRoverDrive(proposal, blocked);
      deps.vehicleSpeed = committed.speedMps;
      deps.roverSteeringYaw = committed.steerYawRad;
      roverSlipYaw = committed.slipYawRad ?? 0;
      document.querySelector('#vehicleIndicator')!.textContent = `SPEED ${Math.abs(deps.vehicleSpeed).toFixed(1)}`;
      if (deps.cameraSettings.autoFollow && Math.abs(deps.vehicleSpeed) > 0.15 && performance.now() > deps.manualCameraUntil) {
        deps.cameraAngle = dampAngle(deps.cameraAngle, transportedHeading + Math.PI, 2.2, dt);
      }
      deps.previousInput.set(0, 0);
    } else if (deps.playerMotion.prone && deps.playerMotion.proneBlend > 0.95 && length > 0.08) {
      inputX /= Math.max(1, length);
      inputZ /= Math.max(1, length);
      const inputDirection = new THREE.Vector2(inputX, inputZ).normalize();
      if (document.pointerLockElement === deps.canvas || deps.previousInput.lengthSq() === 0 || deps.previousInput.distanceTo(inputDirection) > 0.35) {
        deps.movementBasis = deps.cameraAngle;
        deps.previousInput.copy(inputDirection);
      }
      const direction = cameraRelativeMovement(inputX, inputZ, deps.movementBasis);
      const angle = Math.atan2(direction.x, direction.y);
      const bearing = projectedAngleToBearing(deps.player.position, angle);
      const next = deps.runtimeFrame.move(deps.player.position, deps.playerGeographic, bearing, speed * Math.min(1, length) * dt);
      const nextY = surfaceAt(next.x, next.z, deps.player.position.y, deps.world.heightAt(next.x, next.z));
      const backward = Math.cos(angle - deps.player.rotation.y) < -0.5;
      const yaw = backward ? deps.player.rotation.y : dampAngle(deps.player.rotation.y, angle, 10, dt);
      const oldBearing = projectedAngleToBearing(deps.player.position, deps.player.rotation.y);
      const nextBearing = projectedAngleToBearing(next, yaw);
      const oldCenter = movePlanetPosition(deps.player.position, oldBearing, 1);
      const newCenter = movePlanetPosition(next, nextBearing, 1);
      const slope = deps.proneSurface({ x: next.x, y: nextY, z: next.z }, THREE.MathUtils.radToDeg(yaw));
      deps.playerMotion.crawlBlock = slope === undefined ? 'surface' : null;
      if (slope !== undefined) {
        const result = deps.wildlifeCollision.moveBody({
          body: { id: 'player', pose: { position: oldCenter, bottomY: deps.player.position.y,
            bearingDegrees: oldBearing }, radius: 0.3, height: 0.5,
            capsule: { halfLength: 0.75 } },
          to: { position: newCenter, bottomY: nextY, bearingDegrees: nextBearing }, dt,
        });
        if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
        const clear = result.status === 'clear' || (result.status === 'separating'
          && planetDistanceMeters(result.pose.position, newCenter) < 0.001
          && Math.abs(THREE.MathUtils.degToRad((result.pose.bearingDegrees ?? 0) - nextBearing)) < 0.001);
        if (!clear) deps.playerMotion.crawlBlock = `${result.status}:${result.blocker ?? result.reason ?? ''}`;
        if (clear) {
          const oldGeographic = deps.playerGeographic;
          deps.player.position.set(next.x, nextY, next.z);
          deps.playerGeographic = { ...next.geographic, altitude: nextY };
          deps.player.rotation.y = yaw;
          deps.playerMotion.proneSlope = slope;
          deps.cameraAngle = deps.transportCameraAngle(deps.cameraAngle, oldGeographic, next.geographic);
          deps.movementBasis = deps.transportCameraAngle(deps.movementBasis, oldGeographic, next.geographic);
          actualMovement = length;
        }
      }
    } else if (!deps.playerMotion.prone && deps.playerMotion.proneBlend < 0.05 && length > 0.08) {
      inputX /= Math.max(1, length);
      inputZ /= Math.max(1, length);
      const inputDirection = new THREE.Vector2(inputX, inputZ).normalize();
      if (document.pointerLockElement === deps.canvas || deps.previousInput.lengthSq() === 0 || deps.previousInput.distanceTo(inputDirection) > 0.35) {
        deps.movementBasis = deps.cameraAngle;
        deps.previousInput.copy(inputDirection);
      }
      const direction = cameraRelativeMovement(inputX, inputZ, deps.movementBasis);
      const dx = direction.x;
      const dz = direction.y;
      const target = deps.player;
      const moveBearing = projectedAngleToBearing(target.position, Math.atan2(dx, dz));
      const nextPosition = deps.runtimeFrame.move(target.position, deps.playerGeographic, moveBearing, speed * Math.min(1, length) * dt);
      const nextX = nextPosition.x;
      const nextZ = nextPosition.z;
      const stationCenter = deps.serviceStation && nearestPlanetPosition(deps.serviceStation.x, deps.serviceStation.z, nextX, nextZ);
      const nextSupport = deps.playerMotion.grounded ? surfaceAt(nextX, nextZ, target.position.y, deps.world.heightAt(nextX, nextZ)) : target.position.y;
      const collides = deps.buildingRecords.some(b => b.kind === 'storage'
        ? buildingBlocks({ ...b, y: b.y ?? deps.world.heightAt(b.x, b.z) }, nextX, nextZ, 0.35, nextSupport)
        : Math.hypot(nextX - b.x, nextZ - b.z) < (b.kind === 'shelter' ? 2 : 1))
        || deps.structures.some(piece => pieceBlocks(piece, nextX, target.position.y, nextZ))
        || deps.structures.some(piece => hatchBlocksBody(piece, nextX, nextSupport, nextZ))
        || (!deps.playerMotion.swimming && floorBlocksMove(deps.structures, target.position, { x: nextX, y: nextSupport, z: nextZ }, deps.playerMotion.grounded))
        || (deps.playerMotion.swimming && deps.structures.some(piece => (isFloorPiece(piece.kind) || piece.kind === 'stairs')
          && !(piece.kind === 'hatch' && piece.open)
          && Math.abs(nextX - piece.x) < 1.3 && Math.abs(nextZ - piece.z) < 1.3
          && target.position.y + 0.3 > piece.y && target.position.y - 0.3 < piece.y + 0.18))
        || Boolean(stationCenter && serviceStationWall(nextX, nextZ, stationCenter));
      if (!collides && (!deps.divingState.diving || deps.world.heightAt(nextX, nextZ) < target.position.y + 0.3)) {
        const nextY = nextSupport;
        const result = deps.wildlifeCollision.moveBody({
          body: deps.wildlifeCollision.playerBody(), to: { position: nextPosition, bottomY: nextY }, dt,
          // Retain legacy player/world collision until projected polar resource density is resolved.
          includeStatic: false,
          canOccupy: point => (!deps.divingState.diving || deps.world.heightAt(point.x, point.z) < target.position.y + 0.3)
            && (deps.playerMotion.swimming || !floorBlocksMove(deps.structures, target.position, {
              x: point.x, z: point.z,
              y: deps.playerMotion.grounded ? surfaceAt(point.x, point.z, target.position.y, deps.world.heightAt(point.x, point.z)) : target.position.y,
            }, deps.playerMotion.grounded)),
        });
        if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
        if (result.status !== 'incomplete' && result.travelledM > 1e-5) {
          const position = result.pose.position;
          const oldGeographic = deps.playerGeographic;
          const resolvedGeographic = position.geographic ?? planetPositionToGeographic(position.x, position.z);
          const resolvedBearing = result.status === 'slid' ? geographicBearing(oldGeographic, resolvedGeographic) : moveBearing;
          const transportedMoveAngle = bearingToProjectedAngle(position, transportBearing(oldGeographic, resolvedGeographic, resolvedBearing));
          target.position.x = position.x;
          target.position.z = position.z;
          deps.cameraAngle = deps.transportCameraAngle(deps.cameraAngle, oldGeographic, resolvedGeographic);
          deps.movementBasis = deps.transportCameraAngle(deps.movementBasis, oldGeographic, resolvedGeographic);
          target.rotation.y = dampAngle(deps.transportCharacterYaw(target.rotation.y, oldGeographic, resolvedGeographic),
            transportedMoveAngle, 10, dt);
          deps.playerGeographic = { ...resolvedGeographic, altitude: deps.world.heightAt(position.x, position.z) };
          actualMovement = length;
          if (!deps.buildMode && document.pointerLockElement !== deps.canvas && deps.cameraSettings.autoFollow && performance.now() > deps.manualCameraUntil) {
            deps.cameraAngle = dampAngle(deps.cameraAngle, transportedMoveAngle + Math.PI, 2.2, dt);
          }
        }
      }
      if (deps.playerMotion.grounded) target.position.y = surfaceAt(target.position.x, target.position.z, target.position.y, deps.world.heightAt(target.position.x, target.position.z));
    } else deps.previousInput.set(0, 0);

    if (!deps.driving && !deps.playerMotion.climbing) {
      const ground = deps.world.heightAt(deps.player.position.x, deps.player.position.z);
      const support = surfaceAt(deps.player.position.x, deps.player.position.z, deps.player.position.y, ground);
      const wasSwimming = deps.playerMotion.swimming;
      deps.playerMotion.swimming = ground < deps.WATER_LEVEL - 1.2 && deps.player.position.y <= deps.WATER_LEVEL + 0.45
        && !(support > deps.WATER_LEVEL - 1.2 && deps.player.position.y >= support - 0.02);
      if (deps.playerMotion.swimming !== wasSwimming) deps.setJumpLabel();
      if (deps.playerMotion.swimming) {
        deps.playerMotion.pronePending = false;
        deps.playerMotion.prone = false;
        const barriers = deps.structures.filter(piece => (isFloorPiece(piece.kind) || piece.kind === 'roof')
          && !(piece.kind === 'hatch' && piece.open)
          && Math.abs(piece.x - deps.player.position.x) < 1.3 && Math.abs(piece.z - deps.player.position.z) < 1.3)
          .map(piece => {
            const height = piece.kind === 'roof' ? piece.y + FLOOR_HEIGHT : piece.y;
            return { bottom: height, top: height + 0.18 };
          });
        let nextY = THREE.MathUtils.damp(deps.player.position.y, deps.SURFACE_SWIM_Y, 4, dt);
        if (deps.divingState.diving) {
          deps.playerMotion.diveStartTime = Math.max(0, deps.playerMotion.diveStartTime - dt);
          const vertical = deps.playerMotion.surfacing ? 1 : deps.playerMotion.diveStartTime > 0 ? -1
            : -Math.sin(deps.cameraPitch) * Math.max(0, -inputZ);
          nextY = deps.player.position.y + vertical * 1.6 * dt;
        }
        deps.player.position.y = constrainSwimHeight(deps.player.position.y, nextY, ground, deps.SURFACE_SWIM_Y, barriers);
        if (deps.divingState.diving && deps.playerMotion.surfacing && deps.player.position.y >= deps.SURFACE_SWIM_Y - 0.01) {
          deps.divingState.diving = false;
          deps.playerMotion.surfacing = false;
          deps.setJumpLabel();
          void deps.saveGame(false);
        }
        deps.playerMotion.playerVerticalVelocity = 0;
        deps.playerMotion.grounded = false;
      } else {
        if (deps.divingState.diving) {
          deps.divingState.diving = false;
          deps.playerMotion.surfacing = false;
          deps.setJumpLabel();
        }
        deps.playerMotion.playerVerticalVelocity -= 16 * dt;
        let nextY = deps.player.position.y + deps.playerMotion.playerVerticalVelocity * dt;
        let ceiling = floorCeiling(deps.structures, deps.player.position.x, deps.player.position.z, deps.player.position.y, nextY);
        for (const building of deps.buildingRecords) {
          if (building.kind !== 'storage' || building.y === undefined) continue;
          const hit = storageCeiling({ ...building, y: building.y }, deps.player.position.x, deps.player.position.z, deps.player.position.y, nextY);
          if (hit !== undefined) ceiling = Math.min(ceiling ?? Infinity, hit);
        }
        if (ceiling !== undefined) {
          nextY = ceiling;
          deps.playerMotion.playerVerticalVelocity = 0;
        }
        const walkedGround = storageSupportAt(deps.player.position.x, deps.player.position.z, deps.player.position.y,
          floorSurface(deps.structures, deps.player.position.x, deps.player.position.z, nextY, ground));
        if (nextY <= walkedGround) {
          deps.player.position.y = walkedGround;
          deps.playerMotion.playerVerticalVelocity = 0;
          deps.playerMotion.grounded = true;
          if (deps.playerMotion.pronePending) deps.enterProne();
        } else {
          deps.player.position.y = nextY;
          deps.playerMotion.grounded = false;
        }
      }
    }

    if (deps.driving) {
      deps.player.position.copy(deps.vehicle.position).add(new THREE.Vector3(0, 1, 0));
      deps.playerGeographic = { ...deps.vehicleGeographic };
    }
    return { actualMovement, roverTravel, roverTurn, length };
  };
}
