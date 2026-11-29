import * as THREE from 'three';
import { planetCoordinates, PlanetTangentFrame } from './planet';

export function timberGroundPose(origin: { x: number; z: number }, direction: number, length: number, radius: number,
  heightAt: (x: number, z: number) => number) {
  const frame = new PlanetTangentFrame(origin);
  const dx = Math.cos(direction), dz = Math.sin(direction);
  const sample = (along: number, across = 0) => {
    const p = frame.toPlanet({ x: dx * along - dz * across, z: dz * along + dx * across });
    return heightAt(p.x, p.z);
  };
  const start = sample(0);
  let horizontal = length, slope = 0;
  for (let i = 0; i < 3; i++) {
    slope = (sample(horizontal) - start) / horizontal;
    horizontal = length / Math.sqrt(1 + slope * slope);
  }
  let y = start + radius;
  for (let i = 0; i <= 12; i++) {
    const along = horizontal * i / 12;
    y = Math.max(y, sample(along) + radius - slope * along,
      sample(along, radius) + radius - slope * along, sample(along, -radius) + radius - slope * along);
  }
  const reflected = planetCoordinates(origin.x, origin.z).reflected ? -1 : 1;
  const axis = new THREE.Vector3(dx, slope, dz * reflected).normalize();
  return { y, horizontal, axis, quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis) };
}
