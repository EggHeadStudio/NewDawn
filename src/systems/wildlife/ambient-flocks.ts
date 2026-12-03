import * as THREE from 'three';
import { movePlanetPosition } from '../../planet';
import type { WildlifeEnvironment } from './environment';

export const MAX_AMBIENT_BIRDS = 36;
export interface AmbientFlockFrame {
  focus: { x: number; z: number; y?: number };
  gameMinutes: number;
  day: number;
  seed: number;
  environment: WildlifeEnvironment;
}

/** Distant silhouette LOD only: no loot, collision, interactive animal IDs or save records. */
export function createAmbientBirdFlocks(scene: THREE.Scene) {
  const material = new THREE.MeshBasicMaterial({ color: '#383d3c', side: THREE.DoubleSide });
  const bodyGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([
    -0.09, 0, -0.38, 0.09, 0, -0.38, 0, 0.06, 0.8, // slender body/long crane-like neck
    -0.09, 0, -0.38, 0.09, 0, -0.38, 0, -0.05, 0.35,
  ], 3));
  const wingGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0.13, 0.92, 0, -0.1, 0.58, 0, -0.34,
    0, 0, 0.13, 0.58, 0, -0.34, 0, 0, -0.23,
  ], 3));
  const body = new THREE.InstancedMesh(bodyGeometry, material, MAX_AMBIENT_BIRDS);
  const left = new THREE.InstancedMesh(wingGeometry, material, MAX_AMBIENT_BIRDS);
  const right = new THREE.InstancedMesh(wingGeometry, material, MAX_AMBIENT_BIRDS);
  const meshes = [body, left, right];
  const dummy = new THREE.Object3D();
  for (const mesh of meshes) {
    mesh.name = 'ambient-bird-flock';
    mesh.frustumCulled = false; // tiny fixed instance budget; focus-relative bounds change each frame
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.visible = false;
    scene.add(mesh);
  }
  let seconds = 0;
  let disposed = false;
  function update(frame: AmbientFlockFrame, dt: number) {
    if (disposed || !Number.isFinite(dt) || dt < 0) return;
    const valid = [frame.focus.x, frame.focus.z, frame.focus.y ?? 0, frame.gameMinutes, frame.day, frame.seed].every(Number.isFinite);
    const visible = valid && frame.gameMinutes % 1440 >= 300 && frame.gameMinutes % 1440 < 1260
      && frame.environment.weather !== 'Storm' && frame.environment.windMps < 16;
    meshes.forEach(mesh => { mesh.visible = visible; });
    if (!visible) return;
    seconds += Math.min(dt, 1);
    const migrating = frame.environment.season === 'Spring' || frame.environment.season === 'Autumn';
    for (let i = 0; i < MAX_AMBIENT_BIRDS; i++) {
      const flock = Math.floor(i / 12), rank = i % 12;
      const cycle = seconds * 0.025 + flock * 2.1 + frame.seed * 0.001;
      const heading = migrating ? (frame.environment.season === 'Spring' ? 0 : Math.PI) + 0.3 : cycle + Math.PI / 2;
      const side = rank % 2 ? -1 : 1, row = Math.ceil(rank / 2);
      const across = migrating ? side * row * 2 : Math.sin(rank * 2.4) * 7;
      const behind = migrating ? -row * 2 : Math.cos(rank * 2.4) * 7;
      let anchor: ReturnType<typeof movePlanetPosition>;
      if (migrating) {
        const along = ((seconds * 7 + frame.seed * 3 + flock * 139) % 700 + 700) % 700 - 350;
        const route = movePlanetPosition(frame.focus, heading * 180 / Math.PI + (along < 0 ? 180 : 0), Math.abs(along));
        anchor = movePlanetPosition(route, heading * 180 / Math.PI + 90, (flock - 1) * 65);
      } else {
        anchor = movePlanetPosition(frame.focus, cycle * 180 / Math.PI, 160 + flock * 55);
      }
      const localX = across * Math.cos(heading) + behind * Math.sin(heading);
      const localZ = -across * Math.sin(heading) + behind * Math.cos(heading);
      const point = movePlanetPosition(anchor, Math.atan2(localX, localZ) * 180 / Math.PI, Math.hypot(localX, localZ));
      dummy.position.set(point.x, (frame.focus.y ?? 0) + 40 + flock * 14 + Math.sin(seconds + i) * 0.2, point.z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, heading, 0);
      dummy.updateMatrix();
      body.setMatrixAt(i, dummy.matrix);
      const flap = Math.sin(seconds * 5 + i * 0.8) * 0.4;
      dummy.rotation.z = flap;
      dummy.updateMatrix();
      right.setMatrixAt(i, dummy.matrix);
      dummy.scale.x = -1;
      dummy.rotation.z = -flap;
      dummy.updateMatrix();
      left.setMatrixAt(i, dummy.matrix);
    }
    meshes.forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; });
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    meshes.forEach(mesh => { scene.remove(mesh); mesh.dispose(); });
    bodyGeometry.dispose();
    wingGeometry.dispose();
    material.dispose();
  }
  return { update, dispose, meshes };
}
