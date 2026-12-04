import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

export function palmFanGeometry(height: number, variation: number) {
  return Array.from({ length: 3 }, (_, tier) => {
    const positions: number[] = [];
    const triangle = (a: Vector3, b: Vector3, c: Vector3) => positions.push(...a.toArray(), ...b.toArray(), ...c.toArray());
    for (let fan = 0; fan < 3; fan++) {
      const bearing = (fan + tier / 3) * Math.PI * 2 / 3 + variation * 0.6;
      const outward = new Vector3(Math.cos(bearing), 0, Math.sin(bearing));
      const across = new Vector3(-outward.z, 0, outward.x);
      const stem = new Vector3(0, height - 0.08 + tier * 0.05, 0);
      const hub = stem.clone().addScaledVector(outward, 0.49 - tier * 0.045);
      hub.y += tier * 0.16 - 0.06;
      triangle(stem.clone().addScaledVector(across, 0.045), stem.clone().addScaledVector(across, -0.045), hub);
      for (let segment = -4; segment <= 4; segment++) {
        const angle = segment * 0.24;
        const lobe = outward.clone().multiplyScalar(Math.cos(angle)).addScaledVector(across, Math.sin(angle));
        const cross = new Vector3(-lobe.z, 0, lobe.x);
        const length = (0.91 + 0.09 * Math.cos(segment * 0.62 + fan)) * (1 - tier * 0.09);
        const fold = hub.clone().addScaledVector(lobe, length * 0.62);
        fold.y += 0.14 + tier * 0.05;
        const tip = hub.clone().addScaledVector(lobe, length);
        tip.y += (tier - 0.75) * 0.24 - Math.abs(segment) * 0.023;
        const left = fold.clone().addScaledVector(cross, 0.103).add(new Vector3(0, -0.055, 0));
        const right = fold.clone().addScaledVector(cross, -0.103).add(new Vector3(0, -0.055, 0));
        triangle(hub, left, fold);
        triangle(left, tip, fold);
        triangle(hub, fold, right);
        triangle(right, fold, tip);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
  });
}
