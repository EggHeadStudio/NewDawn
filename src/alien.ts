import * as THREE from 'three';
import { movePlanetPosition, planetDistanceMeters } from './planet';
import type { WorkerId } from './systems/npc/workers';

type Point = { x: number; z: number };
export type AlienAmbush = { phase: 'seeking' | 'waiting'; cover: Point; watch: Point; remaining: number };
export type AlienTarget = 'player' | WorkerId | `animal:${string}`;
export const ALIEN_ATTACK_DURATION = 0.6;
export const ALIEN_ATTACK_IMPACT_DELAY = 0.12;

export function selectAlienTarget(current: AlienTarget,
  player: { seen: boolean; heard: boolean; distance: number },
  workers: readonly { id: Exclude<AlienTarget, 'player'>; seen: boolean; distance: number }[]): AlienTarget {
  const nearest = workers.filter(worker => worker.seen).reduce<(typeof workers)[number] | undefined>(
    (best, worker) => !best || worker.distance < best.distance ? worker : best, undefined);
  if (nearest && (!player.seen || nearest.distance < player.distance)) return nearest.id;
  if (player.seen || player.heard) return 'player';
  return current;
}

export function selectAlienCover(origin: Point, player: Point, usable: (point: Point) => boolean,
  concealed: (point: Point) => boolean): Point | null {
  for (const distance of [0, 2, 4, 6]) for (let bearing = 0; bearing < (distance ? 360 : 1); bearing += 45) {
    const point = distance ? movePlanetPosition(origin, bearing, distance) : origin;
    if (planetDistanceMeters(point, player) >= 3 && usable(point) && concealed(point)) return { x: point.x, z: point.z };
  }
  return null;
}

export function advanceAlienAmbush(state: AlienAmbush, dt: number, distanceToCover: number, threatened: boolean) {
  if (threatened) return false;
  state.remaining -= dt;
  if (state.remaining <= 0) return false;
  if (state.phase === 'seeking' && distanceToCover < 0.6) {
    state.phase = 'waiting';
    state.remaining = 12;
  }
  return true;
}

function ellipsoid(parent: THREE.Object3D, material: THREE.Material, position: [number, number, number],
  scale: [number, number, number], name?: string) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), material);
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

export function createSmallAlien() {
  const root = new THREE.Group();
  root.userData.enemy = true;
  root.userData.enemyKind = 'alien';
  const hide = new THREE.MeshStandardMaterial({ color: '#474d40', roughness: 0.9 });
  const bone = new THREE.MeshStandardMaterial({ color: '#aaa496', roughness: 0.85 });
  const eye = new THREE.MeshStandardMaterial({ color: '#171f1b', roughness: 0.3 });
  const body = ellipsoid(root, hide, [0, 0.82, -0.08], [0.26, 0.22, 0.59], 'alien-body');
  body.rotation.x = -0.08;
  const head = ellipsoid(root, hide, [0, 0.84, 0.57], [0.25, 0.16, 0.32], 'alien-head');
  head.rotation.x = 0.18;
  for (let rib = 0; rib < 4; rib++) {
    const ridge = ellipsoid(root, bone, [0, 1.015 - rib * 0.015, 0.16 - rib * 0.15], [0.18 - rib * 0.02, 0.025, 0.035]);
    ridge.rotation.x = -0.15;
  }
  for (const side of [-1, 1]) {
    const socket = ellipsoid(root, eye, [side * 0.15, 0.88, 0.79], [0.065, 0.04, 0.065]);
    socket.rotation.y = side * 0.45;
    for (let pair = 0; pair < 2; pair++) {
      const joint = new THREE.Group();
      joint.name = `alien-limb-${side}-${pair}`;
      joint.position.set(side * 0.2, 0.78, pair === 0 ? 0.26 : -0.42);
      root.add(joint);
      const upper = ellipsoid(joint, hide, [side * 0.2, -0.08, 0], [0.23, 0.065, 0.07]);
      upper.rotation.z = side * -0.38;
      const knee = new THREE.Group();
      knee.name = `alien-knee-${side}-${pair}`;
      knee.position.set(side * 0.39, -0.15, 0);
      joint.add(knee);
      ellipsoid(knee, hide, [0, 0, 0], [0.08, 0.075, 0.08]);
      const lower = ellipsoid(knee, hide, [side * 0.06, -0.22, 0.04], [0.055, 0.25, 0.055]);
      lower.rotation.z = side * 0.25;
      for (let digit = -1; digit <= 1; digit++) {
        const claw = ellipsoid(knee, bone, [side * (0.12 + digit * 0.045), -0.46, 0.16],
          [0.018, 0.025, 0.13]);
        claw.rotation.y = side * digit * 0.24;
      }
    }
    const jaw = ellipsoid(root, bone, [side * 0.14, 0.7, 0.79], [0.06, 0.04, 0.22]);
    jaw.rotation.y = side * -0.45;
  }
  for (let index = 0; index < 5; index++) {
    const spine = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 5), bone);
    spine.position.set(0, 1.01, 0.2 - index * 0.18);
    spine.rotation.x = -0.45;
    spine.castShadow = true;
    root.add(spine);
  }
  return root;
}

export function animateSmallAlien(root: THREE.Group, time: number, movement: number, attacking: boolean) {
  for (const side of [-1, 1]) for (let pair = 0; pair < 2; pair++) {
    const limb = root.getObjectByName(`alien-limb-${side}-${pair}`);
    if (!limb) continue;
    const phase = time * 11 + (side * (pair === 0 ? 1 : -1) < 0 ? Math.PI : 0);
    limb.rotation.y = movement > 0.05 ? Math.sin(phase) * 0.38 : 0;
    limb.rotation.z = side * (movement > 0.05 ? Math.max(0, Math.sin(phase)) * 0.2 : 0);
    const knee = root.getObjectByName(`alien-knee-${side}-${pair}`);
    if (knee) knee.rotation.x = movement > 0.05 ? Math.max(0, Math.sin(phase)) * 0.55 : 0;
  }
  const head = root.getObjectByName('alien-head');
  if (head) head.rotation.x = 0.18 + (attacking ? -0.2 : Math.sin(time * 2.3) * 0.04);
}
