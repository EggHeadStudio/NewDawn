import * as THREE from 'three';
import { nearestPlanetPosition } from '../../planet';
import { areConnected, type PowerNode } from '../../power';

export function refreshPowerLines(group: THREE.Group, buildings: readonly (PowerNode & { y: number })[]) {
  for (const child of [...group.children]) {
    group.remove(child);
    if (child instanceof THREE.Line) {
      child.geometry.dispose();
      if (child.material instanceof THREE.Material) child.material.dispose();
    }
  }
  for (let i = 0; i < buildings.length; i++) {
    for (let j = i + 1; j < buildings.length; j++) {
      const a = buildings[i];
      const b = buildings[j];
      if (!areConnected(a, b)) continue;
      const neighbor = nearestPlanetPosition(b.x, b.z, a.x, a.z);
      const geometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(), new THREE.Vector3(neighbor.x - a.x, b.y - a.y, neighbor.z - a.z),
      ]);
      const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: '#e9c271' }));
      line.position.set(a.x, a.y + 0.95, a.z);
      group.add(line);
    }
  }
}
