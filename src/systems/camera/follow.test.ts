import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultCameraSettings } from '../../camera';
import { PlanetaryRuntimeFrame } from '../../runtime-frame';
import { createFollowCamera } from './follow';

function fixture() {
  const camera = new PerspectiveCamera();
  const cameraGlobalPosition = new Vector3();
  const player = new Group();
  const vehicle = new Group();
  const world = { heightAt: vi.fn((_x: number, _z: number) => 0) };
  const live = {
    player, world, driving: false, swimming: false, prone: false,
    angle: 0, pitch: 0.48, ready: false, room: false,
  };
  const divingState = { diving: false, air: 30 };
  const runtimeFrame = new PlanetaryRuntimeFrame(player.position);
  const buildings: Object3D[] = [];
  const controller = createFollowCamera({
    camera, cameraGlobalPosition, cameraSettings: { ...defaultCameraSettings },
    runtimeFrame, vehicle, buildings, divingState, waterLevel: -0.08,
    shelter: { roomAt: () => live.room ? { y: 0, cells: new Set<string>() } : undefined },
    get world() { return live.world; },
    get player() { return live.player; },
    get driving() { return live.driving; },
    get swimming() { return live.swimming; },
    get prone() { return live.prone; },
    get cameraAngle() { return live.angle; },
    get cameraPitch() { return live.pitch; },
    get cameraReady() { return live.ready; },
    set cameraReady(value) { live.ready = value; },
  });
  return { camera, cameraGlobalPosition, runtimeFrame, buildings, divingState, live, controller };
}

describe('follow camera', () => {
  it('initializes outdoors and resets to a replacement player inside a room', () => {
    const f = fixture();
    f.controller.start();
    expect(f.live.ready).toBe(true);
    expect(f.cameraGlobalPosition.distanceTo(new Vector3(0, 1.8, 0))).toBeCloseTo(12);

    f.live.room = true;
    f.live.ready = false;
    f.live.player = new Group();
    f.live.player.position.set(1030, 0, 2050);
    f.runtimeFrame.updateRenderOrigin(f.live.player.position);
    const focus = f.controller.update(0.1);
    expect(focus).toBe(f.live.player.position);
    expect(f.cameraGlobalPosition.distanceTo(new Vector3(1030, 1.8, 2050))).toBeCloseTo(6);
    expect(f.camera.position.x).toBeCloseTo(f.cameraGlobalPosition.x - 1024);
    expect(f.camera.position.z).toBeCloseTo(f.cameraGlobalPosition.z - 2048);
  });

  it('shortens the camera for an obstruction and stays below the surface while diving', () => {
    const f = fixture();
    const obstacle = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial());
    obstacle.position.set(0, 1.8 + 4 * Math.sin(f.live.pitch), 4 * Math.cos(f.live.pitch));
    obstacle.updateMatrixWorld(true);
    f.buildings.push(obstacle);
    f.controller.update(0.1);
    expect(f.cameraGlobalPosition.distanceTo(new Vector3(0, 1.8, 0))).toBeLessThan(4);

    f.buildings.length = 0;
    f.live.world = { heightAt: vi.fn(() => -5) };
    f.live.player.position.y = -2;
    f.live.swimming = true;
    f.live.ready = false;
    f.divingState.diving = true;
    f.controller.update(0.1);
    expect(f.cameraGlobalPosition.y).toBeLessThan(-0.08);
    expect(f.cameraGlobalPosition.y).toBeGreaterThanOrEqual(-4.7);
    expect(f.camera.position.y).toBe(f.cameraGlobalPosition.y);
    obstacle.geometry.dispose();
    obstacle.material.dispose();
  });
});
