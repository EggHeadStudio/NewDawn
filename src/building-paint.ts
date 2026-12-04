import * as THREE from 'three';

const originalColors = new WeakMap<THREE.MeshStandardMaterial, THREE.Color>();
const damageTint = new WeakMap<THREE.Group, number>();

export function paintBuilding(root: THREE.Group, color?: string, damage?: number) {
  if (damage !== undefined) damageTint.set(root, damage);
  const brightness = 1 - (damageTint.get(root) ?? 0) * 0.006;
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh) || object.userData.storageContents) return;
    for (let parent: THREE.Object3D | null = object; parent && parent !== root; parent = parent.parent) {
      if (parent.name === 'post-flame' || parent === root.userData.embers) return;
    }
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      let original = originalColors.get(material);
      if (!original) {
        original = material.color.clone();
        originalColors.set(material, original);
      }
      if (color) material.color.set(color);
      else material.color.copy(original);
      material.color.multiplyScalar(brightness);
    }
  });
}
