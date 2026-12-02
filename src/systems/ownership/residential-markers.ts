import * as THREE from 'three';
import type { StructuralPiece, StructureOwner } from '../../construction';
import { inspectIndexedResidenceOwnership, type ResidenceProperty } from './residence-ownership';
import type { ResidentialIndex, ResidentialPosition } from './residential-shelter';

const MAX_MARKERS = 32;
const MAX_INSPECTIONS = 64;
const MARKER_RANGE = 120;

export function residenceMarkerLocation(index: ResidentialIndex, residence: ResidenceProperty) {
  const contains = (x: number, z: number, y: number) => residence.rooms.some(room =>
    Math.abs(room.elevation - y) < 0.05 && room.cells.some(cell => cell.x === x && cell.z === z));
  const isExterior = (piece: StructuralPiece) => piece.rotation === 0
    ? contains(piece.x, piece.z - 1, piece.y) !== contains(piece.x, piece.z + 1, piece.y)
    : contains(piece.x - 1, piece.z, piece.y) !== contains(piece.x + 1, piece.z, piece.y);
  const entrance = [...new Set(residence.rooms.flatMap(room => room.doorIds))]
    .map(id => index.byId.get(id)).find((piece): piece is StructuralPiece => piece !== undefined && isExterior(piece));
  const boundaries = [...new Set(residence.rooms.flatMap(room => room.boundaryIds))]
    .map(id => index.byId.get(id)).filter((piece): piece is StructuralPiece => Boolean(piece))
    .sort((a, b) => Number(a.kind !== 'wall' && a.kind !== 'stoneWall')
      - Number(b.kind !== 'wall' && b.kind !== 'stoneWall')
      || (entrance ? Math.hypot(a.x - entrance.x, a.z - entrance.z, a.y - entrance.y)
        - Math.hypot(b.x - entrance.x, b.z - entrance.z, b.y - entrance.y) : 0)
      || a.id.localeCompare(b.id));
  for (const wall of boundaries) {
    const positive = wall.rotation === 0
      ? contains(wall.x, wall.z + 1, wall.y) : contains(wall.x + 1, wall.z, wall.y);
    const negative = wall.rotation === 0
      ? contains(wall.x, wall.z - 1, wall.y) : contains(wall.x - 1, wall.z, wall.y);
    if (positive === negative) continue;
    const side = positive ? -1 : 1;
    return wall.rotation === 0
      ? { x: wall.x, y: wall.y + 1.65, z: wall.z + side * 0.13, rotation: side > 0 ? 0 : Math.PI }
      : { x: wall.x + side * 0.13, y: wall.y + 1.65, z: wall.z, rotation: side > 0 ? Math.PI / 2 : -Math.PI / 2 };
  }
  return undefined;
}

export class ResidentialMarkers {
  readonly group = new THREE.Group();
  private readonly geometry = new THREE.PlaneGeometry(1.05, 0.3);

  clear() {
    for (const child of [...this.group.children]) {
      if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial)) continue;
      child.material.map?.dispose();
      child.material.dispose();
      this.group.remove(child);
    }
  }

  refresh(index: ResidentialIndex, player: ResidentialPosition, ownerName: (owner: StructureOwner) => string) {
    this.clear();
    const floors = [...index.byId.values()].filter(piece => piece.owner !== undefined
      && Math.hypot(piece.x - player.x, piece.z - player.z) < MARKER_RANGE)
      .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
    const seen = new Set<string>();
    let inspected = 0;
    for (const floor of floors) {
      if (seen.has(floor.id)) continue;
      if (inspected++ >= MAX_INSPECTIONS || this.group.children.length >= MAX_MARKERS) break;
      const property = inspectIndexedResidenceOwnership(index, { x: floor.x, y: floor.y + 0.18, z: floor.z });
      if (property.status !== 'complete') continue;
      property.residence.floorIds.forEach(id => seen.add(id));
      if (property.owner === null) continue;
      const position = residenceMarkerLocation(index, property.residence);
      if (!position) continue;
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 144;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Cannot create home marker texture');
      context.fillStyle = '#5c402c';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.strokeStyle = '#b49161';
      context.lineWidth = 9;
      context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
      context.fillStyle = '#f2e3be';
      context.font = 'bold 53px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(ownerName(property.owner), canvas.width / 2, canvas.height / 2, canvas.width - 40);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const marker = new THREE.Mesh(this.geometry, new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 }));
      marker.position.set(position.x, position.y, position.z);
      marker.rotation.y = position.rotation;
      marker.name = 'residence-owner-marker';
      this.group.add(marker);
    }
  }
}
