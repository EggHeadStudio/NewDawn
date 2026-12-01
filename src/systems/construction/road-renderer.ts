import * as THREE from 'three';
import type { StructuralPiece } from '../../construction';
import { connectionLayout, pavingBounds, type RoadKind, type RoadSegment } from '../../roads';

const roadTextures = new Map<RoadKind, THREE.Texture>();

function roadTexture(kind: RoadKind) {
  const cached = roadTextures.get(kind);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = kind === 'paving' ? 256 : 1;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create road texture');
  context.fillStyle = kind === 'paving' ? '#55554f' : '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (kind === 'paving') {
    for (let row = 0; row < 4; row++) for (let column = 0; column < 4; column++) {
      const shade = 126 + (row * 17 + column * 23) % 20;
      context.fillStyle = `rgb(${shade},${shade},${shade - 5})`;
      context.fillRect(column * 64 + 2, row * 64 + 2, 60, 60);
      context.strokeStyle = 'rgba(230,225,205,0.2)';
      context.strokeRect(column * 64 + 3, row * 64 + 3, 58, 58);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  roadTextures.set(kind, texture);
  if (kind !== 'paving') {
    const file = kind === 'dirt' ? 'terrain/park_dirt_diff_1k.jpg'
      : kind === 'gravel' ? 'terrain/rocky_terrain_diff_1k.jpg' : 'construction/station-concrete-color.jpg';
    const path = `${import.meta.env.BASE_URL}assets/environment/${file}`;
    const pending = new THREE.TextureLoader().load(path, loaded => {
      texture.image = loaded.image;
      texture.needsUpdate = true;
      loaded.dispose();
    }, undefined, error => {
      console.error(`Failed to load road texture ${path}`, error);
      pending.dispose();
    });
  }
  return texture;
}

export function roadMesh(segment: RoadSegment, slots: ReadonlySet<string>, structures: readonly StructuralPiece[]) {
  const group = new THREE.Group();
  segment.rotation = segment.kind === 'paving' ? 0 : connectionLayout(segment.x, segment.z, slots).rotation;
  group.position.set(segment.x, segment.height + 0.035, segment.z);
  group.rotation.y = segment.rotation;
  const bounds = segment.kind === 'paving' ? pavingBounds(segment.x, segment.z, segment.height, structures)
    : { minX: -1, maxX: 1, minZ: -1, maxZ: 1 };
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ), new THREE.MeshStandardMaterial({
    color: '#ffffff', map: roadTexture(segment.kind), roughness: 0.96,
  }));
  surface.rotation.x = -Math.PI / 2;
  surface.position.set((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
  surface.receiveShadow = true;
  surface.name = 'road-surface';
  group.add(surface);
  return group;
}
