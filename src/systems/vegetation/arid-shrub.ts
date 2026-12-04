import * as THREE from 'three';

export function aridShrub(variation: number, frosted = false) {
  const positions: number[] = [];
  const colors: number[] = [];
  const wood = new THREE.Color(frosted ? '#574b45' : '#7b623d');
  const olive = new THREE.Color(frosted ? '#71847d' : '#667852');
  const tips = new THREE.Color(frosted ? '#b7c8c0' : '#9a9b5b');
  const fruit = new THREE.Color(frosted ? '#853e37' : '#b75c48');
  const triangle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color) => {
    positions.push(...a.toArray(), ...b.toArray(), ...c.toArray());
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  };
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4 + variation * Math.PI * 2;
    const direction = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const across = new THREE.Vector3(-direction.z, 0, direction.x);
    const base = direction.clone().multiplyScalar(0.06);
    const tip = direction.clone().multiplyScalar(0.24 + 0.19 * Math.abs(Math.sin(i * 3.21 + variation)));
    tip.y = 0.42 + 0.21 * Math.abs(Math.cos(i * 1.65 + variation));
    triangle(base.clone().addScaledVector(across, 0.028), base.clone().addScaledVector(across, -0.028), tip, wood);
    triangle(base.clone().addScaledVector(direction, -0.022), base.clone().addScaledVector(direction, 0.022), tip, wood);
    for (let leaf = 0; leaf < 8; leaf++) {
      const joint = base.clone().lerp(tip, 0.33 + leaf * 0.09);
      const point = joint.clone().addScaledVector(across, (leaf % 2 ? 1 : -1) * (0.13 - leaf * 0.006))
        .addScaledVector(direction, 0.08);
      point.y += 0.028;
      const ridge = joint.clone().lerp(point, 0.48);
      ridge.y += 0.018;
      const width = 0.031 - leaf * 0.001;
      const color = leaf > 4 ? tips : olive;
      triangle(joint, ridge.clone().addScaledVector(direction, width), point, color);
      triangle(joint, point, ridge.clone().addScaledVector(direction, -width), color);
    }
    if (i % 2 === 0) {
      const berry = base.clone().lerp(tip, 0.84).addScaledVector(across, 0.042);
      const high = berry.clone().add(new THREE.Vector3(0, 0.047, 0));
      const low = berry.clone().add(new THREE.Vector3(0, -0.029, 0));
      const ring = [direction, across, direction.clone().negate(), across.clone().negate()]
        .map(side => berry.clone().addScaledVector(side, 0.037));
      ring.forEach((point, index) => {
        const next = ring[(index + 1) % ring.length];
        triangle(high, point, next, fruit);
        triangle(low, next, point, fruit);
      });
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.userData.bushFoliage = true;
  return mesh;
}
