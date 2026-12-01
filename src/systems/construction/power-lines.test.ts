import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PLANET_WIDTH } from '../../planet';
import type { PowerNode } from '../../power';
import { refreshPowerLines } from './power-lines';

describe('power line rendering', () => {
  it('connects nearby nodes across the planetary seam and disposes replaced lines', () => {
    const group = new THREE.Group();
    const nodes: Array<PowerNode & { y: number }> = [
      { kind: 'generator', x: PLANET_WIDTH / 2 - 1, z: 0, y: 2, charge: 0, powered: false },
      { kind: 'lamp', x: -PLANET_WIDTH / 2 + 1, z: 0, y: 3, charge: 0, powered: false },
      { kind: 'storage', x: PLANET_WIDTH / 2 - 1, z: 0, y: 2, charge: 0, powered: false },
    ];
    refreshPowerLines(group, nodes);
    expect(group.children).toHaveLength(1);
    const line = group.children[0];
    expect(line).toBeInstanceOf(THREE.Line);
    if (!(line instanceof THREE.Line) || !(line.material instanceof THREE.Material)) throw new Error('Expected one power line');
    expect(line.position.toArray()).toEqual([nodes[0].x, 2.95, 0]);
    expect(Array.from(line.geometry.getAttribute('position').array)).toEqual([0, 0, 0, 2, 1, 0]);
    const disposeGeometry = vi.spyOn(line.geometry, 'dispose');
    const disposeMaterial = vi.spyOn(line.material, 'dispose');

    refreshPowerLines(group, []);
    expect(group.children).toHaveLength(0);
    expect(disposeGeometry).toHaveBeenCalledOnce();
    expect(disposeMaterial).toHaveBeenCalledOnce();
  });
});
