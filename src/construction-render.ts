import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DOOR_HALF_WIDTH, FLOOR_HEIGHT, GATE_HALF_WIDTH, isEdgePiece, isFloorPiece, isGate, isSwingingEdge, type PieceKind, type StructuralPiece } from './construction';
import { ShelterIndex } from './shelter';
import { occludingPieces, type OcclusionBatch } from './construction-occlusion';
import { surfaceColor, type SurfacePaint } from './paint';
import { CHUNK_SIZE, planetPositionToGeographic, PlanetTangentFrame } from './planet';
import { geographicDistanceMeters, transportBearing } from './geography';

type Part = { offset: [number, number, number]; size: [number, number, number]; color: string; opacity?: number };
// Match the shader's float32 cutoff so neither pass drops a boundary value.
const opaqueThreshold = Math.fround(0.999);
const woodFenceParts = (height: number): Part[] => [
  { offset: [0, height / 2, 0], size: [1.96, height, 0.12], color: '#866343' },
  ...[0.18, height - 0.18].map(y => ({
    offset: [0, y, 0.1] as [number, number, number], size: [1.96, 0.11, 0.1] as [number, number, number], color: '#74553a',
  })),
];
const metalFenceParts = (height: number): Part[] => [
  { offset: [0, height / 2, 0], size: [1.96, height, 0.08], color: '#747e7d' },
  ...[-0.88, 0, 0.88].map(x => ({
    offset: [x, height / 2, 0.06] as [number, number, number],
    size: [0.08, height, 0.08] as [number, number, number], color: '#545e5d',
  })),
];
const stoneBarrierParts = (rows: number): Part[] => Array.from({ length: rows }, (_, row) => ({
  offset: [0, 0.2875 + row * 0.575, 0],
  size: [1.96, 0.56, 0.3], color: '#99958c',
}));
const ladderParts = (metal: boolean): Part[] => [
  ...[-0.34, 0.34].map(x => ({
    offset: [x, 1.29, 0.78] as [number, number, number],
    size: [0.09, 2.58, 0.10] as [number, number, number], color: metal ? '#707d7d' : '#795538',
  })),
  ...Array.from({ length: 8 }, (_, i) => ({
    offset: [0, 0.24 + i * 0.30, 0.78] as [number, number, number],
    size: [0.70, 0.065, 0.09] as [number, number, number], color: metal ? '#9aabaa' : '#a1764b',
  })),
];
const parts: Record<PieceKind, Part[]> = {
  floor: [{ offset: [0, 0.09, 0], size: [1.96, 0.18, 1.96], color: '#91663e' }],
  stoneFloor: [-0.49, 0.49].flatMap(x => [-0.49, 0.49].map(z => ({
    offset: [x, 0.09, z] as [number, number, number], size: [0.96, 0.18, 0.96] as [number, number, number], color: '#aaa59a',
  }))),
  wall: [{ offset: [0, 1.15, 0], size: [1.96, 2.3, 0.16], color: '#a6784d' }],
  stoneWall: Array.from({ length: 4 }, (_, row) => ({
    offset: [0, 0.285 + row * 0.575, 0] as [number, number, number],
    size: [1.96, 0.56, 0.2] as [number, number, number], color: '#aaa59a',
  })),
  halfWall: [{ offset: [0, 0.575, 0], size: [1.96, 1.15, 0.16], color: '#a6784d' }],
  porchRailing: [
    { offset: [0, 1.05, 0], size: [1.96, 0.15, 0.18], color: '#91663e' },
    { offset: [0, 0.18, 0], size: [1.96, 0.12, 0.14], color: '#91663e' },
    ...[-0.88, -0.44, 0, 0.44, 0.88].map(x => ({
      offset: [x, 0.59, 0] as [number, number, number], size: [0.1, 0.9, 0.1] as [number, number, number], color: '#91663e',
    })),
  ],
  woodFenceLow: woodFenceParts(1.15),
  woodFence: woodFenceParts(2.3),
  metalFenceLow: metalFenceParts(1.15),
  metalFence: metalFenceParts(2.3),
  woodGate: woodFenceParts(1.15),
  metalGate: metalFenceParts(1.15),
  stoneBarrierLow: stoneBarrierParts(2),
  stoneBarrier: stoneBarrierParts(4),
  doorframe: [
    { offset: [-0.88, 1.15, 0], size: [0.24, 2.3, 0.2], color: '#725039' },
    { offset: [0.88, 1.15, 0], size: [0.24, 2.3, 0.2], color: '#725039' },
    { offset: [0, 2.18, 0], size: [1.6, 0.24, 0.2], color: '#725039' },
  ],
  door: [{ offset: [0, 1.02, 0], size: [1.45, 2.04, 0.13], color: '#64412a' }],
  metalDoor: [
    { offset: [0, 1.02, 0], size: [1.45, 2.04, 0.12], color: '#7b8681' },
    ...[0.35, 1.68].map(y => ({
      offset: [0, y, 0.075] as [number, number, number],
      size: [1.3, 0.07, 0.04] as [number, number, number], color: '#4f5c59',
    })),
    { offset: [0.55, 1.0, 0.1], size: [0.09, 0.18, 0.07], color: '#c4b686' },
  ],
  windowframe: [
    { offset: [-0.82, 1.15, 0], size: [0.32, 2.3, 0.18], color: '#a6784d' },
    { offset: [0.82, 1.15, 0], size: [0.32, 2.3, 0.18], color: '#a6784d' },
    { offset: [0, 0.42, 0], size: [1.32, 0.84, 0.18], color: '#a6784d' },
    { offset: [0, 2.06, 0], size: [1.32, 0.48, 0.18], color: '#a6784d' },
    { offset: [0, 0.87, 0], size: [1.34, 0.10, 0.24], color: '#725039' },
  ],
  window: [{ offset: [0, 1.43, 0], size: [1.24, 1.02, 0.06], color: '#99d6dc', opacity: 0.38 }],
  reinforcedWindow: [
    { offset: [0, 1.43, 0], size: [1.24, 1.02, 0.06], color: '#99d6dc', opacity: 0.38 },
    ...[-0.4, 0, 0.4].map(x => ({
      offset: [x, 1.43, 0.055] as [number, number, number],
      size: [0.06, 1.02, 0.07] as [number, number, number], color: '#697571',
    })),
    { offset: [0, 1.43, 0.055], size: [1.24, 0.06, 0.07], color: '#697571' },
  ],
  roof: [{ offset: [0, FLOOR_HEIGHT, 0], size: [1.96, 0.16, 1.96], color: '#704c38' }],
  hatch: [{ offset: [0, 0.09, 0], size: [1.96, 0.18, 1.96], color: '#77553a' }],
  woodLadder: ladderParts(false),
  metalLadder: ladderParts(true),
  woodPost: [{ offset: [0, 1.2, 0], size: [0.24, 2.4, 0.24], color: '#795538' }],
  woodBeam: [{ offset: [0, 2.28, 0], size: [2, 0.24, 0.24], color: '#795538' }],
  metalPost: [{ offset: [0, 1.2, 0], size: [0.24, 2.4, 0.24], color: '#78817e' }],
  metalBeam: [{ offset: [0, 2.28, 0], size: [2, 0.24, 0.24], color: '#78817e' }],
  woodTable: [
    { offset: [0, 0.91, 0], size: [1.5, 0.12, 0.9], color: '#91663e' },
    ...[-0.62, 0.62].flatMap(x => [-0.32, 0.32].map(z => ({
      offset: [x, 0.55, z] as [number, number, number],
      size: [0.12, 0.72, 0.12] as [number, number, number], color: '#725039',
    }))),
  ],
  woodBench: [
    { offset: [0, 0.66, 0], size: [1.4, 0.12, 0.45], color: '#91663e' },
    ...[-0.56, 0.56].map(x => ({
      offset: [x, 0.4, 0] as [number, number, number],
      size: [0.14, 0.44, 0.35] as [number, number, number], color: '#725039',
    })),
  ],
  wallLight: [
    { offset: [0, 1.83, 0.13], size: [0.26, 0.32, 0.1], color: '#484842' },
    { offset: [0, 1.84, 0.23], size: [0.18, 0.24, 0.12], color: '#ffcb82' },
  ],
  ceilingLight: [
    { offset: [0, FLOOR_HEIGHT - 0.11, 0], size: [0.32, 0.08, 0.32], color: '#484842' },
    { offset: [0, FLOOR_HEIGHT - 0.19, 0], size: [0.25, 0.1, 0.25], color: '#ffcb82' },
  ],
  stairs: Array.from({ length: 8 }, (_, index) => {
    const height = (index + 1) * FLOOR_HEIGHT / 8;
    return { offset: [0, height / 2, -0.875 + index * 0.25], size: [1.8, height, 0.25], color: '#91663e' } as Part;
  }),
};

export function createPieceGhost(kind: PieceKind) {
  const group = new THREE.Group();
  for (const part of parts[kind]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...part.size), new THREE.MeshStandardMaterial({ color: part.color }));
    mesh.position.set(...part.offset);
    group.add(mesh);
  }
  return group;
}

/** A short-lived finished image used only while a removed piece is dismantled. */
export function createRemovedPieceVisual(piece: StructuralPiece, paintColor?: string) {
  if (!piece.roofShape && !piece.roofCover) {
    const visual = createPieceGhost(piece.kind);
    for (const [index, part] of parts[piece.kind].entries()) {
      const mesh = visual.children[index] as THREE.Mesh;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (paintColor) material.color.set(paintColor);
      if (part.opacity !== undefined) {
        material.transparent = true;
        material.opacity = part.opacity;
        material.depthWrite = false;
      }
    }
    if (isSwingingEdge(piece.kind) && piece.open) {
      const hinge = isGate(piece.kind) ? GATE_HALF_WIDTH : DOOR_HALF_WIDTH;
      for (const child of visual.children) {
        child.position.x += hinge;
        child.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
        child.position.x -= hinge;
        child.rotation.y = Math.PI / 2;
      }
    }
    if (piece.kind === 'hatch' && piece.open) {
      const hatch = visual.children[0];
      hatch.position.set(0, 0.98, -0.98);
      hatch.rotation.x = Math.PI / 2;
    }
    return visual;
  }
  const visual = new THREE.Group();
  const mesh = new THREE.Mesh(pitchedGeometry(piece, [true, true, true, true]),
    new THREE.MeshStandardMaterial({ color: paintColor ?? (piece.roofCover === 'clay' ? '#a84d34' : '#704c38'), roughness: 0.88 }));
  mesh.position.y = FLOOR_HEIGHT;
  visual.add(mesh);
  return visual;
}

function pitchedGeometry(piece: StructuralPiece, sides: boolean[]) {
  const { axis, heights } = piece.roofShape ?? { axis: 0 as const, heights: [0, 0, 0] as [number, number, number] };
  const positions: number[] = [];
  const uvs: number[] = [];
  const vertex = (cross: number, along: number, height: number) =>
    axis === 0 ? [cross, height, along] : [along, height, cross];
  const quad = (a: number[], b: number[], c: number[], d: number[], projection: 'roof' | 'cross' | 'along') => {
    // Swapping the horizontal axes reflects the geometry, so its winding must reverse.
    for (const point of axis === 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) {
      const cross = axis === 0 ? point[0] : point[2];
      const along = axis === 0 ? point[2] : point[0];
      positions.push(...point);
      if (projection === 'roof') uvs.push((along + 1) / 2, (cross + 1) / 2);
      else uvs.push(((projection === 'cross' ? cross : along) + 1) / 2, (point[1] + 0.12) / 2);
    }
  };
  for (let i = 0; i < 2; i++) {
    const left = i - 1, right = i;
    const a = vertex(left, -1, heights[i]), b = vertex(right, -1, heights[i + 1]);
    const c = vertex(right, 1, heights[i + 1]), d = vertex(left, 1, heights[i]);
    if (piece.roofCover === 'clay') {
      for (let x = 0; x < 4; x++) for (let z = 0; z < 16; z++) {
        const x0 = left + x / 4, x1 = left + (x + 1) / 4;
        const z0 = -1 + z / 8, z1 = -1 + (z + 1) / 8;
        const height = (cross: number, along: number) => heights[i] + (heights[i + 1] - heights[i]) * (cross - left)
          + 0.025 + 0.055 * (1 + Math.cos(Math.PI * 8 * (along + 1))) / 2;
        quad(vertex(x0, z0, height(x0, z0)), vertex(x0, z1, height(x0, z1)),
          vertex(x1, z1, height(x1, z1)), vertex(x1, z0, height(x1, z0)), 'roof');
      }
    } else quad(a, d, c, b, 'roof');
    const underside = (point: number[]) => [point[0], point[1] - 0.12, point[2]];
    quad(underside(a), underside(b), underside(c), underside(d), 'roof');
    if (sides[0]) quad(vertex(left, -1, -0.12), a, b, vertex(right, -1, -0.12), 'cross');
    if (sides[1]) quad(vertex(right, 1, -0.12), c, d, vertex(left, 1, -0.12), 'cross');
  }
  if (sides[2]) quad(vertex(-1, -1, -0.12), vertex(-1, 1, -0.12), vertex(-1, 1, heights[0]), vertex(-1, -1, heights[0]), 'along');
  if (sides[3]) quad(vertex(1, 1, -0.12), vertex(1, -1, -0.12), vertex(1, -1, heights[2]), vertex(1, 1, heights[2]), 'along');
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

function framedWallGeometry() {
  const panel = new THREE.BoxGeometry(1, 1, 1);
  const pieces = [panel];
  for (const [x, y, width, height] of [
    [-0.475, 0, 0.05, 1], [0.475, 0, 0.05, 1],
    [0, -0.475, 0.9, 0.05], [0, 0.475, 0.9, 0.05],
  ]) {
    const trim = new THREE.BoxGeometry(width, height, 1.15);
    trim.translate(x, y, 0);
    const uv = trim.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.12 + uv.getY(i) * 0.7, 0.15 + uv.getX(i) * 0.045);
    pieces.push(trim);
  }
  pieces.forEach((geometry, index) => {
    const shade = index ? 0.67 : 1;
    const colors = new Float32Array(geometry.getAttribute('position').count * 3).fill(shade);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  });
  const merged = mergeGeometries(pieces);
  pieces.forEach(geometry => geometry.dispose());
  if (!merged) throw new Error('Unable to build framed wall geometry');
  return merged;
}

function constructionTexture(name: string, fallback: string, color = false, surface = 'weathered-wood') {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create construction fallback texture');
  context.fillStyle = fallback;
  context.fillRect(0, 0, 1, 1);
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  const path = `${import.meta.env.BASE_URL}assets/environment/construction/${surface}-${name}.jpg`;
  const pending = new THREE.TextureLoader().load(path, loaded => {
    texture.dispose();
    texture.image = loaded.image;
    texture.needsUpdate = true;
    loaded.dispose();
  }, undefined, error => {
    console.error(`Failed to load construction texture ${path}`, error);
    pending.dispose();
  });
  return texture;
}

function clayTileTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create clay tile texture');
  for (let row = 0; row < 8; row++) for (let column = 0; column < 8; column++) {
    const shade = 196 + ((row * 37 + column * 23) % 35);
    context.fillStyle = `rgb(${shade},${shade},${shade})`;
    context.fillRect(column * 32, row * 32, 32, 32);
    context.fillStyle = 'rgba(32,27,24,0.28)';
    context.fillRect(column * 32, row * 32, 32, 2);
    context.fillStyle = 'rgba(40,34,29,0.15)';
    context.fillRect(column * 32, row * 32, 2, 32);
    for (let dot = 0; dot < 8; dot++) {
      const x = column * 32 + (dot * 13 + row * 11) % 30;
      const y = row * 32 + (dot * 19 + column * 7) % 30;
      context.fillStyle = dot % 2 ? 'rgba(45,34,27,0.1)' : 'rgba(255,255,255,0.08)';
      context.fillRect(x, y, 2, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class ConstructionRenderer {
  readonly group = new THREE.Group();
  readonly shelter = new ShelterIndex();
  private readonly geometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly wallGeometry = framedWallGeometry();
  private woodTextures: { color: THREE.Texture; normal: THREE.Texture } | null = null;
  private stoneTextures: { color: THREE.Texture; normal: THREE.Texture } | null = null;
  private clayTexture: THREE.Texture | null = null;
  private roofGeometries: THREE.BufferGeometry[] = [];
  private roofBatches: Array<{ geometry: THREE.BufferGeometry; pieces: StructuralPiece[]; opaque: THREE.InstancedMesh; faded: THREE.InstancedMesh }> = [];
  private occlusionBatches: OcclusionBatch[] = [];
  private fadedFloorBatches: OcclusionBatch[] = [];
  private occlusionGeometries: THREE.BufferGeometry[] = [];
  private occlusionOpacity = new Map<string, number>();
  private occludedPieces = new Set<string>();
  private occlusionTimer = 0;
  private readonly roofMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88 });
  private readonly fadedRoofMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, transparent: true, depthWrite: false });
  private readonly clayRoofMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
  private readonly fadedClayRoofMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, transparent: true, depthWrite: false });
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  private meshes: THREE.InstancedMesh[] = [];
  private doors: Array<{ piece: StructuralPiece; mesh: THREE.InstancedMesh; index: number; part: Part }> = [];
  private angles = new Map<string, number>();
  private roofOpacity = new Map<string, number>();
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly occlusionPlayer = new THREE.Vector3();
  private readonly occlusionCamera = new THREE.Vector3();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private tangentFrame: PlanetTangentFrame | null = null;
  private pieces: readonly StructuralPiece[] = [];
  private paints: readonly SurfacePaint[] = [];
  private hiddenPieces = new Set<string>();
  private readonly rayPieces = new Map<THREE.InstancedMesh, readonly StructuralPiece[]>();

  constructor() {
    this.addOpacityShader(this.roofMaterial, 'opaque');
    this.addOpacityShader(this.fadedRoofMaterial, 'faded');
    this.addOpacityShader(this.clayRoofMaterial, 'opaque');
    this.addOpacityShader(this.fadedClayRoofMaterial, 'faded');
  }

  setTangentFrame(frame: PlanetTangentFrame | null) {
    this.tangentFrame = frame;
    this.refresh(this.pieces, this.paints);
  }

  /** Hidden only from rendering; shelter and authoritative collision keep all pieces. */
  setHiddenPieceIds(ids: ReadonlySet<string>) {
    this.hiddenPieces = new Set(ids);
  }

  raycast(ray: THREE.Raycaster): Array<{ piece: StructuralPiece; distance: number; point: THREE.Vector3; cameraFaded?: boolean }> {
    this.group.updateWorldMatrix(true, true);
    const meshes = this.meshes.filter(mesh => mesh.visible && this.rayPieces.has(mesh));
    return ray.intersectObjects(meshes, false).flatMap(hit => {
      if (!(hit.object instanceof THREE.InstancedMesh) || hit.instanceId === undefined) return [];
      const piece = this.rayPieces.get(hit.object)?.[hit.instanceId];
      const opacity = piece && (piece.kind === 'roof' ? this.roofOpacity.get(piece.id) : this.occlusionOpacity.get(piece.id));
      return piece ? [{ piece, distance: hit.distance, point: hit.point, cameraFaded: opacity !== undefined && opacity < 0.35 }] : [];
    });
  }

  private positionInFrame(x: number, z: number) {
    return this.tangentFrame?.toLocal({ x, z }) ?? { x, z };
  }

  private rotationInFrame(piece: StructuralPiece) {
    const rotation = piece.rotation * Math.PI / 2;
    if (!this.tangentFrame) return rotation;
    const geographic = planetPositionToGeographic(piece.x, piece.z);
    return THREE.MathUtils.degToRad(transportBearing(geographic, this.tangentFrame.origin, piece.rotation * 90 + 90) - 90);
  }

  private addOpacityShader(material: THREE.MeshStandardMaterial, mode: 'transparent' | 'opaque' | 'faded' = 'transparent') {
    material.customProgramCacheKey = () => `construction-${mode}`;
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float instanceOpacity;\nvarying float roofOpacity;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nroofOpacity = instanceOpacity;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float roofOpacity;')
        .replace('#include <color_fragment>', mode === 'opaque'
          ? '#include <color_fragment>\nif (roofOpacity < 0.999) discard;'
          : mode === 'faded'
            ? '#include <color_fragment>\nif (roofOpacity >= 0.999) discard;\ndiffuseColor.a *= roofOpacity;'
            : '#include <color_fragment>\ndiffuseColor.a *= roofOpacity;');
    };
  }

  refresh(pieces: readonly StructuralPiece[], paints: readonly SurfacePaint[] = []) {
    this.pieces = pieces;
    this.paints = paints;
    this.shelter.refresh(pieces);
    const visiblePieces = pieces.filter(piece => !this.hiddenPieces.has(piece.id) && (!this.tangentFrame
      || geographicDistanceMeters(this.tangentFrame.origin, planetPositionToGeographic(piece.x, piece.z)) < 1000));
    if (!this.woodTextures && typeof document !== 'undefined'
        && visiblePieces.some(piece => ['floor', 'hatch', 'wall', 'halfWall', 'porchRailing', 'woodFenceLow', 'woodFence', 'woodGate', 'door', 'roof', 'woodPost', 'woodBeam'].includes(piece.kind))) {
      this.woodTextures = {
        color: constructionTexture('color', '#ffffff', true),
        normal: constructionTexture('normal', '#8080ff'),
      };
      for (const material of [this.roofMaterial, this.fadedRoofMaterial]) {
        material.map = this.woodTextures.color;
        material.normalMap = this.woodTextures.normal;
        material.normalScale.set(0.55, 0.55);
        material.needsUpdate = true;
      }
    }
    if (!this.stoneTextures && typeof document !== 'undefined'
        && visiblePieces.some(piece => ['stoneFloor', 'stoneWall', 'stoneBarrierLow', 'stoneBarrier'].includes(piece.kind))) {
      this.stoneTextures = {
        color: constructionTexture('color', '#ffffff', true, 'station-concrete'),
        normal: constructionTexture('normal', '#8080ff', false, 'station-concrete'),
      };
    }
    if (!this.clayTexture && typeof document !== 'undefined' && visiblePieces.some(piece => piece.roofCover === 'clay')) {
      this.clayTexture = clayTileTexture();
      for (const material of [this.clayRoofMaterial, this.fadedClayRoofMaterial]) {
        material.map = this.clayTexture;
        material.needsUpdate = true;
      }
    }
    for (const mesh of this.meshes) { this.group.remove(mesh); mesh.dispose(); }
    this.roofGeometries.forEach(geometry => geometry.dispose());
    this.occlusionGeometries.forEach(geometry => geometry.dispose());
    this.roofGeometries = [];
    this.occlusionGeometries = [];
    this.roofBatches = [];
    this.occlusionBatches = [];
    this.fadedFloorBatches = [];
    this.occlusionTimer = 0;
    this.meshes = [];
    this.doors = [];
    this.rayPieces.clear();
    const activeDoors = new Set(pieces.filter(piece => isSwingingEdge(piece.kind)).map(piece => piece.id));
    for (const id of this.angles.keys()) if (!activeDoors.has(id)) this.angles.delete(id);
    const activeRoofs = new Set(pieces.filter(piece => piece.kind === 'roof').map(piece => piece.id));
    for (const id of this.roofOpacity.keys()) if (!activeRoofs.has(id)) this.roofOpacity.delete(id);
    const activeOccluders = new Set(pieces.filter(piece => isFloorPiece(piece.kind) || isEdgePiece(piece.kind)).map(piece => piece.id));
    for (const id of this.occlusionOpacity.keys()) if (!activeOccluders.has(id)) this.occlusionOpacity.delete(id);
    for (const kind of Object.keys(parts) as PieceKind[]) {
      const selected = visiblePieces.filter(piece => piece.kind === kind && (kind !== 'roof' || (!piece.roofShape && !piece.roofCover)));
      if (!selected.length) continue;
      for (const part of parts[kind]) {
        const occluder = isFloorPiece(kind) || isEdgePiece(kind);
        const paintedGroups = new Map<string, { color: string; x: number; z: number; pieces: StructuralPiece[] }>();
        for (const piece of selected) {
          const paint = paints.find(item => item.pieceId === piece.id);
          const color = surfaceColor(paint, part.color);
          const x = Math.floor(piece.x / CHUNK_SIZE) * CHUNK_SIZE;
          const z = Math.floor(piece.z / CHUNK_SIZE) * CHUNK_SIZE;
          const key = `${color}:${x}:${z}`;
          const group = paintedGroups.get(key) ?? { color, x, z, pieces: [] };
          group.pieces.push(piece);
          paintedGroups.set(key, group);
        }
        for (const group of paintedGroups.values()) {
        const stone = ['stoneFloor', 'stoneWall', 'stoneBarrierLow', 'stoneBarrier'].includes(kind);
        const metal = kind === 'metalFenceLow' || kind === 'metalFence' || kind === 'metalGate' || kind === 'metalDoor' || kind === 'reinforcedWindow' || kind === 'metalLadder'
          || kind === 'metalPost' || kind === 'metalBeam';
        const textured = isFloorPiece(kind) || stone || ['wall', 'halfWall', 'porchRailing', 'woodFenceLow', 'woodFence', 'woodGate', 'door', 'woodPost', 'woodBeam'].includes(kind);
        const framed = kind === 'wall' || kind === 'halfWall';
        const texture = stone ? this.stoneTextures : this.woodTextures;
        const materialKey = `${group.color}:${part.opacity ?? 1}:${occluder}:${isFloorPiece(kind)}:${textured}:${framed}:${stone}:${metal}`;
        let material = this.materials.get(materialKey);
        if (!material) {
          const floor = isFloorPiece(kind);
          material = new THREE.MeshStandardMaterial({ color: group.color, roughness: part.opacity ? 0.2 : 0.88, metalness: metal ? 0.55 : 0,
            map: textured ? texture?.color ?? null : null, normalMap: textured ? texture?.normal ?? null : null,
            normalScale: new THREE.Vector2(0.55, 0.55), vertexColors: framed,
            transparent: (occluder && !floor) || part.opacity !== undefined, opacity: part.opacity ?? 1,
            depthWrite: floor || (!occluder && part.opacity === undefined) });
          if (occluder) this.addOpacityShader(material, floor ? 'opaque' : 'transparent');
          this.materials.set(materialKey, material);
        }
        const sourceGeometry = framed ? this.wallGeometry : this.geometry;
        let geometry: THREE.BufferGeometry = sourceGeometry;
        if (kind === 'roof') {
          geometry = this.geometry.clone();
          geometry.setAttribute('instanceOpacity', new THREE.InstancedBufferAttribute(new Float32Array(group.pieces.map(piece => this.roofOpacity.get(piece.id) ?? 1)), 1));
          this.roofGeometries.push(geometry);
          material = this.roofMaterial;
        } else if (occluder) {
          geometry = sourceGeometry.clone();
          geometry.setAttribute('instanceOpacity', new THREE.InstancedBufferAttribute(new Float32Array(group.pieces.map(piece => this.occlusionOpacity.get(piece.id) ?? 1)), 1));
          this.occlusionGeometries.push(geometry);
        }
        const mesh = new THREE.InstancedMesh(geometry, material, group.pieces.length);
        const origin = this.positionInFrame(group.x, group.z);
        mesh.position.set(origin.x, 0, origin.z);
        mesh.userData.constructionKind = kind;
        mesh.castShadow = kind !== 'roof';
        mesh.receiveShadow = true;
        group.pieces.forEach((piece, index) => {
          if (isSwingingEdge(kind)) {
            if (!this.angles.has(piece.id)) this.angles.set(piece.id, piece.open ? Math.PI / 2 : 0);
            this.doors.push({ piece, mesh, index, part });
          }
          this.setMatrix(mesh, index, piece, part, this.angles.get(piece.id) ?? 0);
          if (kind === 'roof' || piece.damage) {
            mesh.setColorAt(index, new THREE.Color(kind === 'roof' ? group.color : '#ffffff').multiplyScalar(1 - (piece.damage ?? 0) * 0.007));
          }
        });
        if (mesh.instanceColor && kind !== 'roof') group.pieces.forEach((piece, index) => {
          if (!piece.damage) mesh.setColorAt(index, new THREE.Color('#ffffff'));
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        this.group.add(mesh);
        this.meshes.push(mesh);
        this.rayPieces.set(mesh, group.pieces);
        if (kind === 'roof') this.addRoofBatch(mesh, group.pieces);
        if (occluder) this.occlusionBatches.push({ mesh, pieces: group.pieces });
        if (isFloorPiece(kind)) {
          const fadeKey = `${group.color}:floor-faded:${stone}`;
          let fadedMaterial = this.materials.get(fadeKey);
          if (!fadedMaterial) {
            fadedMaterial = new THREE.MeshStandardMaterial({ color: group.color, roughness: 0.88,
              map: texture?.color ?? null, normalMap: texture?.normal ?? null, normalScale: new THREE.Vector2(0.55, 0.55),
              transparent: true, depthWrite: false });
            this.addOpacityShader(fadedMaterial, 'faded');
            this.materials.set(fadeKey, fadedMaterial);
          }
          const faded = new THREE.InstancedMesh(geometry, fadedMaterial, group.pieces.length);
          faded.position.copy(mesh.position);
          faded.instanceMatrix.copy(mesh.instanceMatrix);
          faded.instanceColor = mesh.instanceColor;
          faded.instanceMatrix.needsUpdate = true;
          faded.receiveShadow = true;
          faded.visible = group.pieces.some(piece => (this.occlusionOpacity.get(piece.id) ?? 1) < 0.999);
          this.group.add(faded);
          this.meshes.push(faded);
          this.rayPieces.set(faded, group.pieces);
          this.fadedFloorBatches.push({ mesh: faded, pieces: group.pieces });
        }
        }
      }
    }
    const pitched = visiblePieces.filter(piece => piece.kind === 'roof' && (piece.roofShape || piece.roofCover));
    const roofSlots = new Map(pieces.filter(piece => piece.kind === 'roof').map(piece => [`${piece.x},${piece.z},${piece.y.toFixed(2)}`, piece]));
    const heightAt = (piece: StructuralPiece, x: number, z: number) => {
      if (!piece.roofShape) return 0;
      const { axis, heights } = piece.roofShape;
      const offset = axis === 0 ? x - piece.x : z - piece.z;
      return offset < 0 ? heights[0] + (heights[1] - heights[0]) * (offset + 1)
        : heights[1] + (heights[2] - heights[1]) * offset;
    };
    const batches = new Map<string, { piece: StructuralPiece; sides: boolean[]; x: number; z: number; pieces: StructuralPiece[] }>();
    for (const piece of pitched) {
      const alongX = piece.roofShape?.axis === 1;
      const neighbors = alongX ? [[-2, 0], [2, 0], [0, -2], [0, 2]] : [[0, -2], [0, 2], [-2, 0], [2, 0]];
      const sides = neighbors.map(([dx, dz]) => {
        const neighbor = roofSlots.get(`${piece.x + dx},${piece.z + dz},${piece.y.toFixed(2)}`);
        if (!neighbor) return true;
        return [-1, 0, 1].some(offset => {
          const x = piece.x + dx / 2 + (dz ? offset : 0);
          const z = piece.z + dz / 2 + (dx ? offset : 0);
          return Math.abs(heightAt(piece, x, z) - heightAt(neighbor, x, z)) > 0.0001;
        });
      });
      const x = Math.floor(piece.x / CHUNK_SIZE) * CHUNK_SIZE;
      const z = Math.floor(piece.z / CHUNK_SIZE) * CHUNK_SIZE;
      const key = `${JSON.stringify(piece.roofShape)}:${piece.roofCover ?? 'wood'}:${sides.join(',')}:${x}:${z}`;
      const batch = batches.get(key) ?? { piece, sides, x, z, pieces: [] };
      batch.pieces.push(piece);
      batches.set(key, batch);
    }
    for (const batch of batches.values()) {
      const geometry = pitchedGeometry(batch.piece, batch.sides);
      geometry.setAttribute('instanceOpacity', new THREE.InstancedBufferAttribute(new Float32Array(batch.pieces.map(piece => this.roofOpacity.get(piece.id) ?? 1)), 1));
      const clay = batch.piece.roofCover === 'clay';
      const mesh = new THREE.InstancedMesh(geometry, clay ? this.clayRoofMaterial : this.roofMaterial, batch.pieces.length);
      const origin = this.positionInFrame(batch.x, batch.z);
      mesh.position.set(origin.x, 0, origin.z);
      mesh.userData.constructionKind = 'roof';
      batch.pieces.forEach((piece, index) => {
        const point = this.positionInFrame(piece.x, piece.z);
        this.position.set(point.x - origin.x, piece.y + FLOOR_HEIGHT, point.z - origin.z);
        this.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.rotationInFrame({ ...piece, rotation: 0 }));
        this.matrix.compose(this.position, this.quaternion, new THREE.Vector3(1, 1, 1));
        mesh.setMatrixAt(index, this.matrix);
        mesh.setColorAt(index, new THREE.Color(surfaceColor(paints.find(paint => paint.pieceId === piece.id), clay ? '#a84d34' : '#704c38'))
          .multiplyScalar(1 - (piece.damage ?? 0) * 0.007));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.meshes.push(mesh);
      this.rayPieces.set(mesh, batch.pieces);
      this.roofGeometries.push(geometry);
      this.addRoofBatch(mesh, batch.pieces, clay ? this.fadedClayRoofMaterial : this.fadedRoofMaterial);
    }
  }

  private addRoofBatch(mesh: THREE.InstancedMesh, pieces: StructuralPiece[], material = this.fadedRoofMaterial) {
    const faded = new THREE.InstancedMesh(mesh.geometry, material, pieces.length);
    faded.position.copy(mesh.position);
    faded.quaternion.copy(mesh.quaternion);
    faded.scale.copy(mesh.scale);
    faded.instanceMatrix.copy(mesh.instanceMatrix);
    faded.instanceMatrix.needsUpdate = true;
    faded.instanceColor = mesh.instanceColor;
    faded.receiveShadow = true;
    const opacity = mesh.geometry.getAttribute('instanceOpacity');
    mesh.visible = pieces.some((_, index) => opacity.getX(index) >= opaqueThreshold);
    faded.visible = pieces.some((_, index) => opacity.getX(index) < opaqueThreshold);
    this.group.add(faded);
    this.meshes.push(faded);
    this.rayPieces.set(faded, pieces);
    this.roofBatches.push({ geometry: mesh.geometry, pieces, opaque: mesh, faded });
  }

  update(dt: number, player: THREE.Vector3, camera?: THREE.Vector3, renderOrigin?: THREE.Vector3) {
    const changedDoors = new Set<THREE.InstancedMesh>();
    const nextAngles = new Map<string, number>();
    for (const { piece, mesh, index, part } of this.doors) {
      if (!nextAngles.has(piece.id)) {
        const current = this.angles.get(piece.id) ?? 0;
        const target = piece.open ? Math.PI / 2 : 0;
        if (Math.abs(current - target) < 0.001) continue;
        const next = target;
        this.angles.set(piece.id, next);
        nextAngles.set(piece.id, next);
      }
      this.setMatrix(mesh, index, piece, part, nextAngles.get(piece.id)!);
      mesh.instanceMatrix.needsUpdate = true;
      changedDoors.add(mesh);
    }
    for (const mesh of changedDoors) mesh.computeBoundingSphere();
    this.occlusionTimer -= dt;
    if (camera && this.occlusionTimer <= 0) {
      this.group.updateMatrixWorld(true);
      this.occlusionPlayer.copy(player);
      this.occlusionCamera.copy(camera);
      if (this.tangentFrame) {
        const playerPoint = this.positionInFrame(player.x, player.z);
        const cameraPoint = this.positionInFrame(camera.x, camera.z);
        this.occlusionPlayer.set(playerPoint.x, player.y, playerPoint.z);
        this.occlusionCamera.set(cameraPoint.x, camera.y, cameraPoint.z);
      } else if (renderOrigin) {
        this.occlusionPlayer.sub(renderOrigin);
        this.occlusionCamera.sub(renderOrigin);
      }
      this.occludedPieces = occludingPieces(this.occlusionBatches, this.occlusionCamera, this.occlusionPlayer);
      this.occlusionTimer = 0.1;
    }
    const nextOpacity = new Map<string, number>();
    for (const batch of this.occlusionBatches) {
      const opacity = batch.mesh.geometry.getAttribute('instanceOpacity');
      batch.pieces.forEach((piece, index) => {
        let next = nextOpacity.get(piece.id);
        if (next === undefined) {
          next = THREE.MathUtils.damp(this.occlusionOpacity.get(piece.id) ?? 1, this.occludedPieces.has(piece.id) ? 0.16 : 1, 8, dt);
          nextOpacity.set(piece.id, next);
          this.occlusionOpacity.set(piece.id, next);
        }
        opacity.setX(index, next);
      });
      opacity.needsUpdate = true;
    }
    for (const batch of this.fadedFloorBatches) {
      batch.mesh.visible = batch.pieces.some(piece => (this.occlusionOpacity.get(piece.id) ?? 1) < 0.999);
    }
    const room = this.shelter.roomAt(player.x, player.y, player.z);
    for (const batch of this.roofBatches) {
      const opacity = batch.geometry.getAttribute('instanceOpacity');
      let opaque = false;
      let faded = false;
      batch.pieces.forEach((piece, index) => {
        const target = room && Math.abs(piece.y - room.y) < 0.05 && room.cells.has(`${piece.x},${piece.z}`)
          && (!camera || camera.y > piece.y + FLOOR_HEIGHT) ? 0.2 : 1;
        const next = THREE.MathUtils.damp(this.roofOpacity.get(piece.id) ?? 1, target, 4, dt);
        this.roofOpacity.set(piece.id, next);
        opacity.setX(index, next);
        const stored = opacity.getX(index);
        opaque ||= stored >= opaqueThreshold;
        faded ||= stored < opaqueThreshold;
      });
      opacity.needsUpdate = true;
      batch.opaque.visible = opaque;
      batch.faded.visible = faded;
    }
  }

  private setMatrix(mesh: THREE.InstancedMesh, index: number, piece: StructuralPiece, part: Part, doorAngle: number) {
    const rotation = this.rotationInFrame(piece);
    const offset = new THREE.Vector3(...part.offset);
    if (piece.kind === 'hatch' && piece.open) offset.set(0, 0.98, -0.98);
    if (isSwingingEdge(piece.kind)) {
      const hinge = isGate(piece.kind) ? GATE_HALF_WIDTH : DOOR_HALF_WIDTH;
      offset.x += hinge;
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), doorAngle);
      offset.x -= hinge;
    }
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), rotation);
    const point = this.positionInFrame(piece.x, piece.z);
    this.position.set(point.x - mesh.position.x + offset.x, piece.y + offset.y, point.z - mesh.position.z + offset.z);
    this.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation + doorAngle);
    if (piece.kind === 'hatch' && piece.open) this.scale.set(part.size[0], part.size[2], part.size[1]);
    else this.scale.set(...part.size);
    this.matrix.compose(this.position, this.quaternion, this.scale);
    mesh.setMatrixAt(index, this.matrix);
  }
}
