import * as THREE from 'three';
import { cameraPitchView, type CameraSettings } from '../../camera';
import type { DivingState } from '../../diving';
import type { PlanetaryRuntimeFrame } from '../../runtime-frame';
import type { ShelterIndex } from '../../shelter';
import type { World } from '../../world';

interface FollowCameraDependencies {
  camera: THREE.PerspectiveCamera;
  cameraGlobalPosition: THREE.Vector3;
  cameraSettings: CameraSettings;
  runtimeFrame: Pick<PlanetaryRuntimeFrame, 'projectedToRender'>;
  shelter: Pick<ShelterIndex, 'roomAt'>;
  readonly world: Pick<World, 'heightAt'>;
  readonly player: THREE.Object3D;
  vehicle: THREE.Object3D;
  buildings: THREE.Object3D[];
  readonly driving: boolean;
  readonly swimming: boolean;
  readonly prone: boolean;
  readonly divingState: DivingState;
  readonly cameraAngle: number;
  readonly cameraPitch: number;
  cameraReady: boolean;
  waterLevel: number;
}

export function createFollowCamera(deps: FollowCameraDependencies) {
  const cameraRay = new THREE.Raycaster();
  const cameraFocus = new THREE.Vector3();
  const cameraAim = new THREE.Vector3();
  const cameraDesired = new THREE.Vector3();

  function aimFollowCamera(slope: number) {
    cameraAim.copy(cameraFocus);
    cameraAim.y += Math.hypot(deps.cameraGlobalPosition.x - cameraFocus.x, deps.cameraGlobalPosition.z - cameraFocus.z) * slope;
    deps.camera.lookAt(deps.runtimeFrame.projectedToRender(cameraAim));
  }

  function start() {
    const focus = deps.driving ? deps.vehicle.position : deps.player.position;
    cameraFocus.set(focus.x, focus.y + (deps.driving ? 1.9 : 1.8), focus.z);
    const inRoom = !deps.driving && Boolean(deps.shelter.roomAt(focus.x, focus.y, focus.z));
    const distance = Math.min(inRoom ? 6 : 24, deps.cameraSettings.distance + (deps.driving ? 2 : 0));
    const pitch = cameraPitchView(deps.cameraPitch);
    const horizontal = distance * Math.cos(pitch.orbit);
    deps.cameraGlobalPosition.set(
      cameraFocus.x + Math.sin(deps.cameraAngle) * horizontal,
      cameraFocus.y + distance * Math.sin(pitch.orbit),
      cameraFocus.z + Math.cos(deps.cameraAngle) * horizontal,
    );
    deps.runtimeFrame.projectedToRender(deps.cameraGlobalPosition, deps.camera.position);
    aimFollowCamera(pitch.aimSlope);
    deps.cameraReady = true;
  }

  function update(dt: number) {
    const focus = deps.driving ? deps.vehicle.position : deps.player.position;
    const look = new THREE.Vector3(focus.x, focus.y + (deps.driving ? 1.9 : deps.swimming ? 0.3 : deps.prone ? 0.7 : 1.8), focus.z);
    const resetCameraPosition = !deps.cameraReady;
    if (!deps.cameraReady) { cameraFocus.copy(look); deps.cameraReady = true; }
    cameraFocus.lerp(look, 1 - Math.exp(-deps.cameraSettings.smoothing * dt));
    const inRoom = !deps.driving && Boolean(deps.shelter.roomAt(deps.player.position.x, deps.player.position.y, deps.player.position.z));
    const distance = Math.min(deps.divingState.diving ? 3.5 : deps.swimming ? 7 : inRoom ? 6 : 24, deps.cameraSettings.distance + (deps.driving ? 2 : 0));
    const pitch = cameraPitchView(deps.cameraPitch);
    const horizontal = distance * Math.cos(pitch.orbit);
    cameraDesired.set(
      cameraFocus.x + Math.sin(deps.cameraAngle) * horizontal,
      cameraFocus.y + distance * Math.sin(pitch.orbit),
      cameraFocus.z + Math.cos(deps.cameraAngle) * horizontal,
    );
    const rayDirection = cameraDesired.clone().sub(cameraFocus);
    const rayLength = rayDirection.length();
    rayDirection.normalize();
    cameraRay.set(deps.runtimeFrame.projectedToRender(cameraFocus), rayDirection);
    cameraRay.far = rayLength;
    const buildingHit = cameraRay.intersectObjects(deps.buildings, true)[0];
    if (buildingHit && buildingHit.distance > 0.3) cameraDesired.copy(cameraFocus).addScaledVector(rayDirection, Math.max(0.5, buildingHit.distance - 0.35));
    const unobstructedDistance = cameraDesired.distanceTo(cameraFocus);
    cameraRay.far = unobstructedDistance;
    for (let distanceAlongRay = 0.75; distanceAlongRay < unobstructedDistance; distanceAlongRay += 0.5) {
      const sample = cameraFocus.clone().addScaledVector(rayDirection, distanceAlongRay);
      if (sample.y < deps.world.heightAt(sample.x, sample.z) + 0.35) {
        cameraDesired.copy(cameraFocus).addScaledVector(rayDirection, Math.max(0.5, distanceAlongRay - 0.5));
        break;
      }
    }
    const underwaterCamera = deps.divingState.diving && deps.player.position.y < deps.waterLevel - 0.5;
    if (underwaterCamera) {
      cameraDesired.y = Math.min(cameraDesired.y, deps.waterLevel - 0.15);
      for (let attempt = 0; attempt < 8 && deps.world.heightAt(cameraDesired.x, cameraDesired.z) + 0.3 > deps.waterLevel - 0.15; attempt++) {
        cameraDesired.x = THREE.MathUtils.lerp(cameraDesired.x, cameraFocus.x, 0.5);
        cameraDesired.z = THREE.MathUtils.lerp(cameraDesired.z, cameraFocus.z, 0.5);
      }
    }
    const cameraGround = deps.world.heightAt(cameraDesired.x, cameraDesired.z) + (underwaterCamera ? 0.3 : 0.7);
    cameraDesired.y = Math.max(cameraDesired.y, cameraGround);
    if (resetCameraPosition) deps.cameraGlobalPosition.copy(cameraDesired);
    else deps.cameraGlobalPosition.lerp(cameraDesired, 1 - Math.exp(-deps.cameraSettings.smoothing * dt));
    deps.cameraGlobalPosition.y = Math.max(deps.cameraGlobalPosition.y, deps.world.heightAt(deps.cameraGlobalPosition.x, deps.cameraGlobalPosition.z) + (underwaterCamera ? 0.3 : 0.5));
    deps.runtimeFrame.projectedToRender(deps.cameraGlobalPosition, deps.camera.position);
    aimFollowCamera(pitch.aimSlope);
    return focus;
  }

  return { start, update };
}
