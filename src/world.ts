import * as THREE from 'three';
import type { Weather } from './calendar';
import {
  CHUNK_SIZE, PLANET_HEIGHT, PLANET_WIDTH, geographicToPlanetPosition, nearestPlanetPosition, planetCoordinates,
  planetDistanceMeters, planetHeight, planetOffset, planetPositionToGeographic, PlanetTangentFrame,
} from './planet';
import { depositKinds, requiresPickaxe, type DepositKind } from './economy';
import { TreeClearance, obstructingTreeMeshes } from './tree-occlusion';
import { climateZone, EARTH_RADIUS_METERS, geographicDistanceMeters } from './geography';
import { createTerrainMaterial, TerrainTextures } from './terrain-material';
import { NatureAssets, type NatureTreeVariant } from './nature-assets';
import { GroundNatureAssets, type GroundAssetKind } from './ground-nature-assets';
import { CactusAssets } from './systems/vegetation/cactus';
import { tropicalGeometry } from './systems/vegetation/tropical';
import { aridShrub } from './systems/vegetation/arid-shrub';
import { palmFanGeometry } from './systems/vegetation/palm';
import { acaciaGeometry } from './systems/vegetation/acacia';
import { editedTerrainAt } from './systems/vegetation/terrain-cover';
import { createCoastalWaterMaterial, seaWeatherEnergy } from './systems/terrain/coastal-water';
import { COASTAL_REPEAT_METERS, SEA_LEVEL, seaDisplacement } from './systems/terrain/sea-surface';
import type { VegetationFirePoint } from './systems/fire/brush';
import { BURNT_GRASS_LIMIT, grassCell, grassId } from './systems/fire/grass';
import { highlandCentres, highlandSnowCoverage, highlandUplift, HIGHLAND_SNOW_LINE } from './systems/terrain/highlands';
import { earthSnowLine, type EarthTerrain } from './systems/terrain/earth';
import { EarthHorizon } from './systems/terrain/earth-horizon';
import { computeFullCoverBounds, coverCount, treeDetail, type TreeDetail, type VegetationQuality } from './vegetation-lod';
import { isFloorPiece, type StructuralPiece } from './construction';
import type { RoadSegment } from './roads';
import { MAX_ACTIVE_TREES, TREE_WORK_REACH, treeYield, type TreeHarvestRecord, type TreeHarvestState } from './tree-harvest';
import { timberGroundPose } from './timber-ground';
import {
  collisionObstacleNearQuery, MAX_COLLISION_OBSTACLES, validCollisionQuery,
  type CollisionObstacle, type CollisionQuery, type CollisionQueryResult,
} from './wildlife-collision';

/** Share of non-adult firs and spruces drawn as full young whorled firs rather than sparse saplings. */
const YOUNG_FIR_SHARE = 0.5;

export type Biome = 'ocean' | 'beach' | 'grass' | 'forest' | 'rock' | 'desert' | 'snow';
export type VegetationFamily = 'none' | 'deciduous' | 'conifer' | 'cactus';
export type TreeSpecies = 'pine' | 'spruce' | 'fir' | 'birch' | 'oak' | 'maple' | 'palm' | 'acacia' | 'tropical';
type Season = 'Spring' | 'Summer' | 'Autumn' | 'Winter';

/** Deterministic tree age; maturity also contributes to timber yield. */
export function treeAgeClass(species: TreeSpecies, seedX: number, seedZ: number, seed: number): 'mature' | 'young' | 'default' {
  const firLike = species === 'fir' || species === 'spruce';
  if ((species === 'oak' && seededNoise(seedX, seedZ, seed + 791) < 0.12)
    || (species === 'pine' && seededNoise(seedX, seedZ, seed + 792) < 0.16)
    || (firLike && seededNoise(seedX, seedZ, seed + 793) < 0.32)
    || (species === 'birch' && seededNoise(seedX, seedZ, seed + 795) < 0.32)) return 'mature';
  return firLike && seededNoise(seedX, seedZ, seed + 794) < YOUNG_FIR_SHARE ? 'young' : 'default';
}
type Resource = 'wood' | 'stone' | 'food';
type TreeWorkResult =
  | { kind: 'needs-saw' }
  | { kind: 'out-of-reach' }
  | { kind: 'falling' }
  | { kind: 'limit' }
  | { kind: 'felling'; progress: number; position: THREE.Vector3 }
  | { kind: 'sawing'; progress: number; position: THREE.Vector3 }
  | { kind: 'felled'; total: number; position: THREE.Vector3 }
  | { kind: 'cut'; total: number; position: THREE.Vector3 }
  | { kind: 'collected'; amount: number; remaining: number; position: THREE.Vector3 };
type Chunk = { x: number; z: number; objects: THREE.Object3D[]; terrain: THREE.Mesh; water: THREE.Mesh;
  terrainCoordinates: Float32Array; coverCoordinates: Map<THREE.InstancedMesh, Float32Array>;
  hiddenCover: Map<THREE.InstancedMesh, Map<number, number[]>>; baseColors: Float32Array };
type NaturePlacement = {
  id: string; x: number; z: number; y: number; seedX: number; seedZ: number;
  kind: 'wood' | 'stone' | 'cactus' | 'food';
  family: VegetationFamily; legacy: boolean;
};
type CachedCollisionObstacle = { obstacle: CollisionObstacle; x: number; z: number; reach: number };
const MAX_COLLISION_CHUNKS = 128;
const MAX_CACHED_COLLISION_CHUNKS = 128;
// Longest generated felled trunk: 9 m nominal height * .65 * 1.4 scale, plus its radius.
const MAX_COLLISION_RESOURCE_REACH = 9;

export function seededNoise(x: number, z: number, seed: number) {
  const n = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function islandHeight(x: number, z: number, seed: number) {
  const island = 1 - Math.min(1, Math.sqrt(x * x + z * z) / 38);
  const broad = Math.sin(x * 0.055 + seed) * 1.2 + Math.cos(z * 0.047 + seed * 0.7) * 1.1;
  const detail = (seededNoise(Math.floor(x / 3), Math.floor(z / 3), seed) - 0.5) * 1.2;
  return Math.max(-2.5, island * 3.5 + broad + detail);
}

export function terrainHeight(x: number, z: number, seed: number) {
  return canonicalTerrainHeight(planetCoordinates(x, z), seed);
}

function canonicalTerrainHeight(point: { x: number; z: number }, seed: number) {
  const distance = Math.max(Math.abs(point.x), Math.abs(point.z));
  if (distance <= 48) return islandHeight(point.x, point.z, seed);
  const outside = planetHeight(point.x, point.z, seed);
  if (distance >= 72) return outside;
  const blend = (distance - 48) / 24;
  return THREE.MathUtils.lerp(islandHeight(point.x, point.z, seed), outside, blend * blend * (3 - 2 * blend));
}

function desertCoordinates(point: { x: number; z: number }, seed: number): boolean {
  if (Math.max(Math.abs(point.x), Math.abs(point.z)) <= 72
    || Math.abs(point.z) >= PLANET_HEIGHT * 0.22) return false;
  const dry = Math.sin(point.x * Math.PI * 4 / PLANET_WIDTH + seed * 0.02) * Math.cos(point.z * Math.PI / PLANET_HEIGHT);
  return dry > 0.58;
}

export function isDesertRegion(x: number, z: number, seed: number): boolean {
  return desertCoordinates(planetCoordinates(x, z), seed);
}

export function biomeAt(x: number, z: number, seed: number): Biome {
  const point = planetCoordinates(x, z);
  const h = terrainHeight(x, z, seed);
  if (h < -0.15) return 'ocean';
  if (h < 0.45) return 'beach';
  if (Math.max(Math.abs(point.x), Math.abs(point.z)) > 72) {
    if (Math.abs(point.z) > PLANET_HEIGHT * 0.36 || h > 7) return 'snow';
    if (desertCoordinates(point, seed)) return 'desert';
  }
  const n = seededNoise(Math.floor(point.x / 5), Math.floor(point.z / 5), seed);
  if (h > 4.4) return 'rock';
  return n > 0.48 ? 'forest' : 'grass';
}

export function vegetationFamilyAt(x: number, z: number, seed: number): VegetationFamily {
  return vegetationFamilyForBiome(biomeAt(x, z, seed), x, z);
}

function vegetationFamilyForBiome(biome: Biome, x: number, z: number): VegetationFamily {
  if (biome === 'desert') return 'cactus';
  if (biome === 'snow') return 'conifer';
  if (biome === 'forest') return Math.abs(planetCoordinates(x, z).z / PLANET_HEIGHT * 180) >= 45 ? 'conifer' : 'deciduous';
  return 'none';
}

export function treeSpeciesAt(x: number, z: number, seed: number, family: 'deciduous' | 'conifer'): TreeSpecies {
  const point = planetCoordinates(x, z);
  const latitude = Math.abs(point.z / PLANET_HEIGHT * 180);
  const variation = seededNoise(point.x, point.z, seed + 311);
  if (family === 'conifer') return variation < 0.5 ? 'pine' : variation < 0.75 ? 'spruce' : 'fir';
  if (latitude < 23.5 && Math.max(Math.abs(point.x), Math.abs(point.z)) > 72) {
    return variation < 0.3 ? 'palm' : variation < 0.55 ? 'acacia' : 'tropical';
  }
  return variation < 0.3 ? 'birch' : variation < 0.65 ? 'oak' : 'maple';
}

export function terrainPalette(biome: Biome, climate: ReturnType<typeof climateZone>) {
  if (biome === 'ocean') return '#287b86';
  if (biome === 'beach') return '#d8c58a';
  if (biome === 'desert' || climate === 'hot-desert' || climate === 'cold-desert') return '#c9ad72';
  if (biome === 'rock') return '#77847b';
  if (biome === 'snow' || climate === 'polar-ice') return '#d7e5df';
  if (climate === 'tundra') return '#9da98b';
  if (climate === 'alpine') return '#718084';
  if (climate === 'tropical-rainforest') return '#356c48';
  if (climate === 'boreal') return '#58745b';
  return biome === 'forest' ? '#4d7d51' : '#70a65a';
}

export function safeSpawn(seed: number) {
  for (let radius = 0; radius <= 30; radius += 2) {
    for (let z = -radius; z <= radius; z += 2) {
      for (let x = -radius; x <= radius; x += 2) {
        if (Math.max(Math.abs(x), Math.abs(z)) !== radius) continue;
        const height = terrainHeight(x, z, seed);
        if (height > 0.8 && Math.abs(terrainHeight(x + 1, z, seed) - height) < 1
          && Math.abs(terrainHeight(x, z + 1, seed) - height) < 1) return { x, z };
      }
    }
  }
  return null;
}

function disposeObject(object: THREE.Object3D) {
  object.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    if (!child.userData.natureSharedGeometry) child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    if (!child.userData.natureSharedMaterial) materials.forEach(material => material.dispose());
    child.customDepthMaterial?.dispose();
  });
}

function wildflowerGeometry() {
  const vertices: number[] = [];
  const colors: number[] = [];
  const petal = new THREE.Color('#eee9d5');
  const center = new THREE.Color('#c4a44b');
  const stem = new THREE.Color('#647a43');
  const leaf = new THREE.Color('#6d814b');
  const triangle = (a: number[], b: number[], c: number[], color: THREE.Color) => {
    for (const point of [a, b, c]) {
      vertices.push(...point);
      colors.push(color.r, color.g, color.b);
    }
  };
  for (const [cx, cz, height, size] of [[0, 0, 0.13, 1], [0.055, 0.025, 0.06, 0.8], [-0.045, -0.035, 0.035, 0.72]]) {
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI * 2 / 8;
      const radial = (r: number, t: number, y: number) =>
        [cx + (Math.cos(angle) * r - Math.sin(angle) * t) * size, y,
          cz + (Math.sin(angle) * r + Math.cos(angle) * t) * size];
      const base = radial(0.008, 0, height);
      const left = radial(0.027, 0.009, height + 0.002);
      const right = radial(0.027, -0.009, height + 0.002);
      const tip = radial(0.038, 0, height - 0.002);
      triangle(base, left, tip, petal);
      triangle(base, tip, right, petal);
      triangle([cx, height + 0.004, cz], radial(0.009, 0, height + 0.003),
        radial(0.009 * Math.cos(Math.PI / 4), 0.009 * Math.sin(Math.PI / 4), height + 0.003), center);
    }
    triangle([-0.008, -0.13, 0], [0.008, -0.13, 0], [cx, height, cz], stem);
    triangle([0, -0.13, -0.008], [0, -0.13, 0.008], [cx, height, cz], stem);
  }
  triangle([0, -0.04, 0], [0.06, -0.02, 0], [0, 0.02, 0], leaf);
  triangle([0, -0.06, 0], [0, -0.03, -0.06], [0, 0.015, 0], leaf);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function coordinateKey(x: number, z: number) {
  const point = planetCoordinates(x, z);
  return `${Math.round(point.x)},${Math.round(point.z)}`;
}

export class World {
  readonly group = new THREE.Group();
  readonly seed: number;
  private terrainMod = new Map<string, number>();
  private depleted = new Set<string>();
  private mining = new Map<string, number>();
  private treeHarvest = new Map<string, TreeHarvestState>();
  private fallingTrees = new Map<string, number>();
  private depositExclusions: Array<{ x: number; z: number; radius: number }> = [];
  private chunks = new Map<string, Chunk>();
  private readonly collisionChunks = new Map<string, CachedCollisionObstacle[]>();
  private readonly resourceCoordinates = new WeakMap<THREE.Object3D, { x: number; z: number }>();
  private tangentFrame: PlanetTangentFrame | null = null;
  private fadedTreeMeshes = new Map<THREE.Mesh, number>();
  private season: Season = 'Spring';
  private readonly waterTime = { value: 0 };
  private readonly waterWind = { value: 0 };
  private readonly waterStorm = { value: 0 };
  private readonly cactusAssets = new CactusAssets();
  private readonly terrainTextures = typeof document === 'undefined' ? null : new TerrainTextures();
  private readonly natureAssets: NatureAssets | null;
  private readonly groundAssets: GroundNatureAssets | null;
  private radius: number;
  private vegetationQuality: VegetationQuality = 'medium';
  private coverFloorBuckets = new Map<string, Array<Pick<StructuralPiece, 'x' | 'z' | 'y'>>>();
  private burntGrass = new Set<string>();
  private burntGrassChunks = new Set<string>();
  private treeFocus = { x: 0, z: 0 };
  private lastTreeDetailFocus: { x: number; z: number } | null = null;
  readonly size = CHUNK_SIZE;
  readonly step = 1;

  private readonly mountains: ReturnType<typeof highlandCentres> | undefined;
  private readonly earthSpawn: { x: number; z: number } | null;
  private readonly earthHorizon: EarthHorizon | undefined;

  constructor(seed: number, renderDistance = 1, alphaCoverage = false, readonly highlandTerrain = false,
    readonly earthTerrain?: EarthTerrain) {
    this.seed = seed;
    this.earthSpawn = earthTerrain?.spawn(seed) ?? null;
    if (earthTerrain && !this.earthSpawn) throw new Error('No safe coastal Earth spawn found');
    this.mountains = highlandTerrain && !earthTerrain ? highlandCentres(seed) : undefined;
    this.earthHorizon = earthTerrain && new EarthHorizon(earthTerrain, seed);
    if (this.earthHorizon) this.group.add(this.earthHorizon.mesh);
    this.radius = Math.max(1, Math.min(3, Math.floor(renderDistance)));
    this.natureAssets = typeof document === 'undefined' ? null : new NatureAssets(family => {
      for (const chunk of this.chunks.values()) {
        for (const object of chunk.objects) {
          if (object.userData.resource === 'wood' && object.userData.vegetationFamily === family) {
            this.installTreeVisual(object);
            this.applyTreeHarvest(object);
          }
        }
        this.colorChunk(chunk);
      }
      this.updateTreeDetail(true);
    }, alphaCoverage);
    this.groundAssets = this.natureAssets ? new GroundNatureAssets(this.natureAssets.wind, kind => {
      for (const chunk of this.chunks.values()) {
        chunk.objects.forEach(object => this.installGroundVisual(object, kind));
        this.colorChunk(chunk);
      }
    }, alphaCoverage) : null;
    this.updateChunks(this.earthSpawn?.x ?? 0, this.earthSpawn?.z ?? 0, true);
  }

  setRenderDistance(radius: number) {
    this.radius = Math.max(1, Math.min(3, Math.floor(radius)));
  }

  setVegetationQuality(quality: VegetationQuality) {
    this.vegetationQuality = quality;
    this.updateTreeDetail(true);
  }

  get loadedChunkCount() { return this.chunks.size; }
  get terrainReady() { return this.terrainTextures?.ready ?? false; }

  get hiddenFloorCoverCount() {
    let count = 0;
    for (const chunk of this.chunks.values()) {
      for (const hidden of chunk.hiddenCover.values()) count += hidden.size;
    }
    return count;
  }

  vegetationStats() {
    let near = 0;
    let mid = 0;
    let cover = 0;
    for (const chunk of this.chunks.values()) {
      for (const object of chunk.objects) {
        if (object.userData.natureAuthored) {
          if (object.userData.natureDetail === 'mid') mid++;
          else near++;
        }
        if (object instanceof THREE.InstancedMesh && chunk.coverCoordinates.has(object)) cover += object.count;
      }
    }
    return { near, mid, cover };
  }

  rebase(dx: number, dz: number) {
    this.collisionChunks.clear();
    const shifted = new Map<string, Chunk>();
    for (const chunk of this.chunks.values()) {
      chunk.x += dx / CHUNK_SIZE;
      chunk.z += dz / CHUNK_SIZE;
      chunk.terrain.userData.chunk = `${chunk.x},${chunk.z}`;
      chunk.objects.forEach(object => {
        const coordinates = this.resourceCoordinates.get(object);
        if (coordinates) { coordinates.x += dx; coordinates.z += dz; }
        if (!this.tangentFrame) { object.position.x += dx; object.position.z += dz; }
      });
      if (this.tangentFrame) this.projectChunk(chunk);
      shifted.set(`${chunk.x},${chunk.z}`, chunk);
    }
    this.chunks = shifted;
  }

  updateChunks(x: number, z: number, immediate = false) {
    this.treeFocus = { x, z };
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    for (const [key, chunk] of this.chunks) {
      if (Math.abs(chunk.x - cx) <= this.radius && Math.abs(chunk.z - cz) <= this.radius) continue;
      chunk.objects.forEach(object => { this.group.remove(object); this.forgetFadedMeshes(object); disposeObject(object); });
      this.chunks.delete(key);
      this.collisionChunks.delete(key);
    }
    const missing: Array<{ x: number; z: number; distance: number }> = [];
    for (let dz = -this.radius; dz <= this.radius; dz++) {
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        if (!this.chunks.has(`${cx + dx},${cz + dz}`)) missing.push({ x: cx + dx, z: cz + dz, distance: dx * dx + dz * dz });
      }
    }
    missing.sort((a, b) => a.distance - b.distance);
    for (const candidate of immediate ? missing : missing.slice(0, 1)) this.createChunk(candidate.x, candidate.z);
    this.updateTreeDetail(missing.length > 0);
  }

  private updateTreeDetail(force: boolean) {
    if (!this.natureAssets) return;
    if (!force && this.lastTreeDetailFocus && planetDistanceMeters(this.treeFocus, this.lastTreeDetailFocus) < 1) return;
    this.lastTreeDetailFocus = { ...this.treeFocus };
    for (const chunk of this.chunks.values()) for (const object of chunk.objects) {
      if (object.userData.natureAuthored) {
        if (this.treeHarvest.get(object.userData.resourceId as string)?.phase === 'fallen') continue;
        const current: TreeDetail = object.userData.natureDetail === 'mid' ? 'mid' : 'near';
        const detail = treeDetail(planetDistanceMeters(this.resourceLocation(object), this.treeFocus), current, this.vegetationQuality);
        if (detail !== current) this.natureAssets.setDetail(object, detail);
        object.userData.natureDetail = detail;
      } else if (object instanceof THREE.InstancedMesh
        && (object.userData.groundCover === 'grass' || object.userData.groundCover === 'fern')) {
        const coordinates = chunk.coverCoordinates.get(object);
        if (!coordinates) throw new Error('Missing ground-cover ownership coordinates');
        const current: TreeDetail = object.userData.coverDetail === 'mid' ? 'mid' : 'near';
        const center = { x: chunk.x * CHUNK_SIZE + CHUNK_SIZE / 2, z: chunk.z * CHUNK_SIZE + CHUNK_SIZE / 2 };
        const detail = treeDetail(planetDistanceMeters(center, this.treeFocus), current, this.vegetationQuality);
        object.count = coverCount(coordinates.length / 2, detail, this.vegetationQuality);
        object.userData.coverDetail = detail;
      }
    }
  }

  setSeason(season: Season) {
    if (season === this.season) return;
    this.season = season;
    for (const chunk of this.chunks.values()) this.colorChunk(chunk);
  }

  private colorChunk(chunk: Chunk) {
    const terrain = chunk.terrain.material as THREE.MeshStandardMaterial;
    const autumn = this.season === 'Autumn' ? new THREE.Color('#f2d1a6') : null;
    terrain.color.set(!this.highlandTerrain && autumn ? autumn : '#ffffff');
    const geometry = chunk.terrain.geometry;
    const colors = geometry.attributes.color;
    const positions = geometry.attributes.position;
    const blends = geometry.attributes.terrainBlend;
    const scorch = geometry.attributes.terrainScorch;
    const snow = new THREE.Color('#d7e5df');
    const scorched = this.burntGrassChunks.has(this.grassChunkKey(chunk.x * CHUNK_SIZE + CHUNK_SIZE / 2, chunk.z * CHUNK_SIZE + CHUNK_SIZE / 2));
    const ash = scorched ? new THREE.Color('#302822') : undefined;
    for (let i = 0; i < colors.count; i++) {
      const base = new THREE.Color().setRGB(chunk.baseColors[i * 3], chunk.baseColors[i * 3 + 1], chunk.baseColors[i * 3 + 2]);
      if (this.mountains && positions.getY(i) >= HIGHLAND_SNOW_LINE) base.set('#e5edf0');
      else if (autumn && this.highlandTerrain) base.multiply(autumn);
      if (this.season === 'Winter' && positions.getY(i) > 0.45) base.lerp(snow, 0.75);
      const x = chunk.x * CHUNK_SIZE + CHUNK_SIZE / 2 + chunk.terrainCoordinates[i * 2];
      const z = chunk.z * CHUNK_SIZE + CHUNK_SIZE / 2 + chunk.terrainCoordinates[i * 2 + 1];
      const burnt = ash && this.burntGrass.has(grassId(x, z));
      if (burnt) base.lerp(ash, 0.72);
      scorch.setX(i, burnt ? 1 : 0);
      colors.setXYZ(i, base.r, base.g, base.b);
      const biome = this.surfaceBiome(x, z);
      blends.setY(i, biome === 'desert' ? 1 : THREE.MathUtils.clamp((0.7 - positions.getY(i)) / 0.7, 0, 1));
      blends.setZ(i, this.season === 'Winter' && positions.getY(i) > 0.45 ? 1
        : this.mountains && positions.getY(i) >= HIGHLAND_SNOW_LINE - 5
          ? highlandSnowCoverage(x, z, positions.getY(i)) : biome === 'snow' ? 1 : 0);
      blends.setW(i, biome === 'rock' ? 1 : 0);
    }
    colors.needsUpdate = true;
    blends.needsUpdate = true;
    scorch.needsUpdate = true;
    for (const object of chunk.objects) {
      if (object instanceof THREE.InstancedMesh && object.userData.groundCover) {
        const material = object.material as THREE.MeshStandardMaterial;
        const flower = object.userData.groundCover === 'flower';
        material.color.set(object.userData.natureGround
          ? this.season === 'Winter' ? '#c1d5ca' : this.season === 'Autumn' ? '#d2c3a2' : '#ffffff'
          : this.season === 'Winter' ? '#c1d5ca' : this.season === 'Autumn' ? '#b7a16b' : flower ? '#ecd9a4' : '#7aa85d');
        object.visible = !(flower && this.season === 'Winter');
      }
      if (object.userData.resource !== 'wood') continue;
      object.traverse(child => {
        if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial) || typeof child.userData.foliageTier !== 'number') return;
        const base = child.userData.foliageBase;
        if (typeof base !== 'string') return;
        child.material.color.set(base);
        const species = object.userData.treeSpecies;
        if (this.season === 'Autumn' && ['birch', 'oak', 'maple'].includes(species)) {
          child.material.color.lerp(new THREE.Color('#b57a3e'), 0.7);
        } else if (this.season === 'Winter') {
          child.material.color.lerp(new THREE.Color('#b4c9bd'), 0.48);
        }
      });
    }
  }

  private createChunk(cx: number, cz: number) {
    this.collisionChunks.delete(`${cx},${cz}`);
    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;
    const geometry = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE);
    geometry.rotateX(-Math.PI / 2);
    if (planetCoordinates(x0, z0 + CHUNK_SIZE / 2).reflected) {
      const indices = geometry.getIndex()!;
      for (let z = 0; z < CHUNK_SIZE; z++) {
        for (let x = 0; x < CHUNK_SIZE; x++) {
          const a = z * (CHUNK_SIZE + 1) + x;
          const b = a + 1;
          const c = a + CHUNK_SIZE + 1;
          const d = c + 1;
          const offset = (z * CHUNK_SIZE + x) * 6;
          indices.setX(offset, a);
          indices.setX(offset + 1, c);
          indices.setX(offset + 2, d);
          indices.setX(offset + 3, a);
          indices.setX(offset + 4, d);
          indices.setX(offset + 5, b);
        }
      }
    }
    const pos = geometry.attributes.position;
    const terrainCoordinates = new Float32Array(pos.count * 2);
    const colors: number[] = [];
    const blends: number[] = [];
    const color = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      terrainCoordinates[i * 2] = pos.getX(i);
      terrainCoordinates[i * 2 + 1] = pos.getZ(i);
      const x = pos.getX(i) + x0 + CHUNK_SIZE / 2;
      const z = pos.getZ(i) + z0 + CHUNK_SIZE / 2;
      pos.setY(i, this.vertexHeight(x, z));
      const biome = this.surfaceBiome(x, z);
      const geographic = planetCoordinates(x, z);
      const latitude = geographic.z / PLANET_HEIGHT * 180;
      const climate = climateZone(latitude, this.earthTerrain ? pos.getY(i)
        : (this.highlandTerrain ? Math.min(7, pos.getY(i)) : pos.getY(i)) * 100, 800,
        0.5 + seededNoise(geographic.x, geographic.z, this.seed) * 0.35, this.seed);
      color.set(terrainPalette(biome, climate));
      const variation = Math.sin(geographic.x * 0.31 + this.seed) * Math.cos(geographic.z * 0.27 - this.seed);
      color.multiplyScalar(0.94 + variation * 0.06);
      colors.push(color.r, color.g, color.b);
      const forest = 0.45 + 0.3 * Math.sin(geographic.x * 0.09 + this.seed)
        * Math.cos(geographic.z * 0.11 - this.seed);
      const sand = biome === 'desert' ? 1 : THREE.MathUtils.clamp((0.7 - pos.getY(i)) / 0.7, 0, 1);
      const snow = this.mountains && pos.getY(i) >= HIGHLAND_SNOW_LINE - 5
        ? highlandSnowCoverage(x, z, pos.getY(i)) : biome === 'snow' ? 1 : 0;
      blends.push(forest, sand, snow, biome === 'rock' ? 1 : 0);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('terrainBlend', new THREE.Float32BufferAttribute(blends, 4));
    geometry.setAttribute('terrainScorch', new THREE.Float32BufferAttribute(new Float32Array(pos.count), 1));
    geometry.computeVertexNormals();
    const center = planetCoordinates(x0 + CHUNK_SIZE / 2, z0 + CHUNK_SIZE / 2);
    const terrainOrigin = new THREE.Vector2(center.x % 48, center.z % 48);
    const terrainMaterial = this.terrainTextures
      ? createTerrainMaterial(this.terrainTextures, terrainOrigin, center.reflected)
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    if (!this.terrainTextures) terrainMaterial.onBeforeCompile = shader => {
      shader.uniforms.terrainOrigin = { value: terrainOrigin };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec2 terrainOrigin;\nvarying vec2 terrainCoordinate;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nterrainCoordinate = position.xz + terrainOrigin;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 terrainCoordinate;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float detail = sin(terrainCoordinate.x * 2.094395) * sin(terrainCoordinate.y * 1.570796);
          detail += sin((terrainCoordinate.x + terrainCoordinate.y) * 4.188790) * 0.35;
          diffuseColor.rgb *= 0.96 + detail * 0.045;`);
    };
    const terrain = new THREE.Mesh(geometry, terrainMaterial);
    terrain.position.set(x0 + CHUNK_SIZE / 2, 0, z0 + CHUNK_SIZE / 2);
    terrain.userData.chunk = `${cx},${cz}`;
    terrain.receiveShadow = true;
    const waterMaterial = createCoastalWaterMaterial(new THREE.Vector2((x0 + CHUNK_SIZE / 2) % COASTAL_REPEAT_METERS,
      (z0 + CHUNK_SIZE / 2) % COASTAL_REPEAT_METERS), this.waterTime, this.waterWind, this.waterStorm);
    const waterGeometry = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE);
    waterGeometry.setIndex(geometry.getIndex()!.clone());
    const waterDepth = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) waterDepth[i] = SEA_LEVEL - pos.getY(i);
    waterGeometry.setAttribute('waterDepth', new THREE.BufferAttribute(waterDepth, 1));
    waterGeometry.setAttribute('waterOffset', new THREE.BufferAttribute(terrainCoordinates, 2));
    const water = new THREE.Mesh(waterGeometry, waterMaterial);
    water.rotation.x = -Math.PI / 2;
    water.position.set(x0 + CHUNK_SIZE / 2, SEA_LEVEL, z0 + CHUNK_SIZE / 2);
    water.name = 'water';
    water.receiveShadow = true;
    const chunk: Chunk = { x: cx, z: cz, objects: [terrain, water], terrain, water, terrainCoordinates,
      coverCoordinates: new Map(), hiddenCover: new Map(), baseColors: new Float32Array(colors) };
    this.chunks.set(`${cx},${cz}`, chunk);
    this.addNature(chunk);
    this.addDeposits(chunk);
    this.addGroundCover(chunk);
    this.updateFloorCover(chunk);
    if (this.tangentFrame) this.projectChunk(chunk);
    chunk.objects.forEach(object => this.group.add(object));
    this.colorChunk(chunk);
  }

  setTangentFrame(frame: PlanetTangentFrame | null) {
    this.tangentFrame = frame;
    for (const chunk of this.chunks.values()) this.projectChunk(chunk);
  }

  private projectChunk(chunk: Chunk) {
    const x0 = chunk.x * CHUNK_SIZE;
    const z0 = chunk.z * CHUNK_SIZE;
    const project = (x: number, z: number) => this.tangentFrame?.toLocal({ x, z }) ?? { x, z };
    const center = project(x0 + CHUNK_SIZE / 2, z0 + CHUNK_SIZE / 2);
    chunk.terrain.position.set(center.x, 0, center.z);
    const geometry = chunk.terrain.geometry;
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const point = project(x0 + CHUNK_SIZE / 2 + chunk.terrainCoordinates[i * 2],
        z0 + CHUNK_SIZE / 2 + chunk.terrainCoordinates[i * 2 + 1]);
      positions.setX(i, point.x - center.x);
      positions.setZ(i, point.z - center.z);
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    chunk.water.position.x = center.x;
    chunk.water.position.z = center.z;
    const waterPositions = chunk.water.geometry.getAttribute('position');
    for (let i = 0; i < waterPositions.count; i++) {
      const x = x0 + CHUNK_SIZE / 2 + chunk.terrainCoordinates[i * 2];
      const z = z0 + CHUNK_SIZE / 2 + chunk.terrainCoordinates[i * 2 + 1];
      const point = project(x, z);
      waterPositions.setX(i, point.x - center.x);
      waterPositions.setY(i, center.z - point.z);
    }
    waterPositions.needsUpdate = true;
    chunk.water.geometry.computeBoundingBox();
    chunk.water.geometry.computeBoundingSphere();

    const matrix = new THREE.Matrix4();
    for (const object of chunk.objects) {
      const coordinates = this.resourceCoordinates.get(object);
      if (coordinates) {
        const point = project(coordinates.x, coordinates.z);
        object.position.x = point.x;
        object.position.z = point.z;
      } else if (object instanceof THREE.InstancedMesh && chunk.coverCoordinates.has(object)) {
        const origin = project(x0, z0);
        object.position.x = origin.x;
        object.position.z = origin.z;
        const cover = chunk.coverCoordinates.get(object)!;
        for (let i = 0; i < cover.length / 2; i++) {
          const point = project(x0 + cover[i * 2], z0 + cover[i * 2 + 1]);
          object.getMatrixAt(i, matrix);
          matrix.elements[12] = point.x - origin.x;
          matrix.elements[14] = point.z - origin.z;
          object.setMatrixAt(i, matrix);
        }
        object.instanceMatrix.needsUpdate = true;
        computeFullCoverBounds(object);
      }
    }
  }

  private addDeposits(chunk: Chunk) {
    const colors: Record<DepositKind, string> = {
      stone: '#a8aaa0',
      clay: '#ad735d', sand: '#d8bd79', coal: '#383d3b',
      copperOre: '#b67a4d', ironOre: '#9b5b4b', limestone: '#c4c1a8',
    };
    for (let z = chunk.z * CHUNK_SIZE + 6; z < (chunk.z + 1) * CHUNK_SIZE; z += 12) {
      for (let x = chunk.x * CHUNK_SIZE + 6; x < (chunk.x + 1) * CHUNK_SIZE; x += 12) {
        const point = planetCoordinates(x, z);
        const id = coordinateKey(x, z);
        if ((this.mining.get(id) ?? 0) >= 3 || this.depositBlocked(x, z)
          || (this.earthTerrain ? this.baseHeight(x, z) : terrainHeight(x, z, this.seed)) <= 0.45) continue;
        const mineral = depositKinds[Math.floor(seededNoise(point.x, point.z, this.seed + 937) * depositKinds.length)];
        const deposit = new THREE.Group();
        deposit.position.set(x, this.heightAt(x, z), z);
        deposit.userData.depositId = id;
        deposit.userData.mineral = mineral;
        this.resourceCoordinates.set(deposit, { x, z });
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0),
          new THREE.MeshStandardMaterial({ color: '#727b74', roughness: 1 }));
        rock.position.y = 0.38;
        rock.scale.set(1.15, 0.7, 0.85);
        rock.castShadow = true;
        rock.userData.depositRock = true;
        deposit.add(rock);
        const vein = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0),
          new THREE.MeshStandardMaterial({ color: colors[mineral], roughness: 0.85 }));
        vein.position.set(0.12, 0.66, 0.06);
        vein.scale.set(1, 0.55, 0.7);
        deposit.add(vein);
        chunk.objects.push(deposit);
        this.installGroundVisual(deposit, 'stone');
      }
    }
  }

  private depositBlocked(x: number, z: number) {
    return this.depositExclusions.some(exclusion => {
      const position = nearestPlanetPosition(exclusion.x, exclusion.z, x, z);
      return Math.hypot(position.x - x, position.z - z) < exclusion.radius;
    });
  }

  setDepositExclusions(exclusions: Array<{ x: number; z: number; radius: number }>) {
    this.collisionChunks.clear();
    this.depositExclusions = exclusions.map(exclusion => ({ ...exclusion }));
    for (const object of [...this.group.children]) {
      if (object.userData.depositId) {
        const position = this.resourceLocation(object);
        if (this.depositBlocked(position.x, position.z)) this.removeResource(object);
      }
    }
  }

  /** Shared with offscreen collision generation; keep placement and save IDs identical. */
  private naturePlacement(x: number, z: number, legacy: boolean): NaturePlacement | undefined {
    const point = planetCoordinates(x, z);
    const id = coordinateKey(x, z);
    if (this.depleted.has(id)) return undefined;
    const harvest = this.treeHarvest.get(id);
    const px = x + seededNoise(point.x, point.z, this.seed) - 0.5;
    const pz = z + (seededNoise(point.z, point.x, this.seed + 3) - 0.5) * (point.reflected ? -1 : 1);
    const surface = this.heightAt(px, pz);
    const h = this.earthTerrain ? this.baseHeight(px, pz)
      : legacy ? terrainHeight(px, pz, this.seed) : surface;
    const biome = this.surfaceBiome(px, pz);
    const family = this.earthTerrain ? biome === 'snow' && h >= earthSnowLine(point.z / PLANET_HEIGHT * 180)
      ? 'none' : vegetationFamilyForBiome(biome, px, pz)
      : this.highlandTerrain && (biome === 'rock' || this.baseHeight(px, pz) >= HIGHLAND_SNOW_LINE)
      ? 'none' : vegetationFamilyAt(px, pz, this.seed);
    const canGrowTree = (family === 'deciduous' || family === 'conifer')
      && seededNoise(point.x, point.z, this.seed + 8) > (family === 'conifer' ? 0.52 : 0.42);
    if (harvest && !canGrowTree) throw new Error(`Tree harvest does not match resource ${id}`);
    const kind = (h > 0.35 || harvest) && canGrowTree ? 'wood'
      : h > 0.45 && family === 'cactus' && seededNoise(point.x, point.z, this.seed + 8) > 0.91 ? 'cactus'
        : h > 0.1 && biome !== 'ocean' && seededNoise(point.x + 4, point.z + 9, this.seed) > 0.76 ? 'stone'
          : h > 0.45 && seededNoise(point.x + 12, point.z - 7, this.seed) > 0.8 ? 'food' : undefined;
    return kind ? { id, x: px, z: pz, y: surface, seedX: point.x, seedZ: point.z, kind, family, legacy } : undefined;
  }

  private forEachNaturePosition(cx: number, cz: number, visit: (x: number, z: number, legacy: boolean) => void) {
    const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
    for (let z = z0; z < z0 + CHUNK_SIZE; z++) {
      for (let x = x0; x < x0 + CHUNK_SIZE; x++) {
        const point = planetCoordinates(x, z);
        const legacy = Math.abs(point.x) <= 43 && Math.abs(point.z) <= 43;
        if (legacy && ((point.x + 43) % 3 === 0) && ((point.z + 43) % 3 === 0)) visit(x, z, true);
        else if (Math.max(Math.abs(point.x), Math.abs(point.z)) > 48 && x % 3 === 0 && z % 3 === 0) visit(x, z, false);
      }
    }
  }

  private addNature(chunk: Chunk, restoreHarvest = false) {
    let restored = false;
    const createAt = (x: number, z: number, legacy: boolean) => {
      const id = coordinateKey(x, z);
      if (this.depleted.has(id)) return;
      const harvest = this.treeHarvest.get(id);
      if (restoreHarvest && !harvest) return;
      const existing = restoreHarvest ? chunk.objects.find(object => object.userData.resourceId === id) : undefined;
      if (existing?.userData.resource === 'wood') {
        this.applyTreeHarvest(existing);
        return;
      }
      const placement = this.naturePlacement(x, z, legacy);
      if (!placement) return;
      const { x: px, z: pz, y: surface, family, seedX, seedZ } = placement;
      let object: THREE.Object3D | undefined;
      if (placement.kind === 'wood' && (family === 'deciduous' || family === 'conifer')) {
        const treePoint = planetCoordinates(px, pz);
        object = this.tree(px, surface, pz, treePoint.x, treePoint.z, family);
      } else if (placement.kind === 'cactus') {
        object = this.cactus(px, surface, pz, seedX, seedZ);
      } else if (placement.kind === 'stone') {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.25 + seededNoise(seedX, seedZ, this.seed) * 0.45, 0),
          new THREE.MeshStandardMaterial({ color: '#7c8580', roughness: 1 }));
        rock.position.set(px, surface + 0.12, pz);
        rock.castShadow = true;
        rock.userData.resource = 'stone';
        object = rock;
      } else if (placement.kind === 'food') {
        const bush = new THREE.Group();
        bush.position.set(px, surface, pz);
        const frosted = this.mountains && surface >= HIGHLAND_SNOW_LINE;
        if (family === 'cactus' || frosted) {
          bush.userData.aridShrub = family === 'cactus';
          bush.userData.frostedShrub = frosted;
          bush.add(aridShrub(seededNoise(seedX, seedZ, this.seed + 27), frosted));
        } else {
          const foliage = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), new THREE.MeshStandardMaterial({ color: '#487a4a', roughness: 1 }));
          foliage.userData.bushFoliage = true;
          foliage.position.y = 0.4;
          foliage.scale.set(1, 0.7, 0.85);
          bush.add(foliage);
          const berries = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), new THREE.MeshStandardMaterial({ color: '#cd6863' }));
          berries.userData.bushBerries = true;
          berries.position.set(0.25, 0.63, 0.24);
          bush.add(berries);
        }
        bush.userData.resource = 'food';
        object = bush;
      }
      if (object) {
        if (existing) this.removeResource(existing);
        object.userData.resourceId = id;
        object.userData.legacy = legacy;
        this.resourceCoordinates.set(object, { x: px, z: pz });
        if (object.userData.resource === 'wood') this.applyTreeHarvest(object);
        chunk.objects.push(object);
        this.installGroundVisual(object, 'stone');
        this.installGroundVisual(object, 'fern');
        this.installGroundVisual(object, 'shrub');
        if (restoreHarvest) {
          this.group.add(object);
          restored = true;
        }
      }
    };
    this.forEachNaturePosition(chunk.x, chunk.z, createAt);
    if (restored) {
      if (this.tangentFrame) this.projectChunk(chunk);
      this.colorChunk(chunk);
    }
  }

  private addGroundCover(chunk: Chunk) {
    const grass: THREE.Matrix4[] = [];
    const flowers: THREE.Matrix4[] = [];
    const ferns: THREE.Matrix4[] = [];
    const transform = new THREE.Object3D();
    const x0 = chunk.x * CHUNK_SIZE;
    const z0 = chunk.z * CHUNK_SIZE;
    for (let z = chunk.z * CHUNK_SIZE; z < (chunk.z + 1) * CHUNK_SIZE; z++) {
      for (let x = chunk.x * CHUNK_SIZE; x < (chunk.x + 1) * CHUNK_SIZE; x++) {
        const point = planetCoordinates(x, z);
        const n = seededNoise(point.x, point.z, this.seed + 82);
        const px = x + n - 0.5;
        const pz = z + (seededNoise(point.z, point.x, this.seed + 71) - 0.5) * (point.reflected ? -1 : 1);
        const y = this.heightAt(px, pz);
        const biome = this.surfaceBiome(px, pz);
        if (y < 0.5 || (this.earthTerrain ? biome === 'snow' : y >= HIGHLAND_SNOW_LINE)
          || biome === 'rock' || biome === 'ocean' || biome === 'desert') continue;
        const meadow = 0.5 + 0.5 * Math.sin(point.x * 0.19 + this.seed) * Math.cos(point.z * 0.21 - this.seed);
        const cutoff = biome === 'grass' ? 0.5 - 0.22 * meadow : biome === 'forest' ? 0.58 - 0.12 * meadow : 0.58;
        if (n < cutoff) continue;
        transform.position.set(px - x0, y + 0.13, pz - z0);
        const rotation = seededNoise(point.x, point.z, this.seed + 199);
        transform.rotation.set(0, rotation * Math.PI * 2, (n - 0.5) * 0.25);
        const scale = 0.7 + n * 0.7;
        transform.scale.set(scale, n <= 0.92 ? 0.62 + rotation * 0.78 : scale, scale);
        transform.updateMatrix();
        (n > 0.97 ? flowers : biome === 'forest' && n > 0.92 ? ferns : grass).push(transform.matrix.clone());
      }

    }
    const addCover = (matrices: THREE.Matrix4[], geometry: THREE.BufferGeometry, color: string, kind: 'grass' | 'flower' | 'fern') => {
      if (kind !== 'flower') {
        const ranked = matrices.map(matrix => {
          const point = planetCoordinates(matrix.elements[12] + x0, matrix.elements[14] + z0);
          return { matrix, rank: seededNoise(point.x, point.z, this.seed + 197) };
        });
        ranked.sort((a, b) => a.rank - b.rank);
        matrices.splice(0, matrices.length, ...ranked.map(item => item.matrix));
      }
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 1 }), matrices.length);
      if (kind === 'flower') {
        mesh.material.vertexColors = true;
        mesh.material.side = THREE.DoubleSide;
      }
      mesh.position.set(x0, 0, z0);
      mesh.userData.groundCover = kind;
      const coordinates = new Float32Array(matrices.length * 2);
      matrices.forEach((matrix, index) => {
        coordinates[index * 2] = matrix.elements[12];
        coordinates[index * 2 + 1] = matrix.elements[14];
      });
      chunk.coverCoordinates.set(mesh, coordinates);
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      chunk.objects.push(mesh);
      if (kind !== 'flower') this.installGroundVisual(mesh, kind);
    };
    addCover(grass, new THREE.ConeGeometry(0.11, 0.35, 3), '#7aa85d', 'grass');
    addCover(flowers, wildflowerGeometry(), '#ffffff', 'flower');
    addCover(ferns, new THREE.ConeGeometry(0.11, 0.35, 3), '#7aa85d', 'fern');
  }

  setFloorCover(pieces: readonly StructuralPiece[], roads: readonly RoadSegment[] = []) {
    this.coverFloorBuckets.clear();
    const bucket = (x: number, z: number) => {
      const wrap = (value: number, period: number) => ((value % period) + period) % period;
      return `${wrap(Math.floor(x / CHUNK_SIZE), PLANET_WIDTH / CHUNK_SIZE)},${wrap(Math.floor(z / CHUNK_SIZE), PLANET_HEIGHT * 2 / CHUNK_SIZE)}`;
    };
    const surfaces = [...pieces.filter(piece => isFloorPiece(piece.kind)),
      ...roads.map(road => ({ x: road.x, z: road.z, y: road.height }))];
    for (const piece of surfaces) {
      const canonical = planetCoordinates(piece.x, piece.z);
      for (const point of [canonical, { x: canonical.x - PLANET_WIDTH / 2, z: PLANET_HEIGHT - canonical.z }]) {
        const key = bucket(point.x, point.z);
        const floors = this.coverFloorBuckets.get(key) ?? [];
        floors.push({ x: point.x, z: point.z, y: piece.y });
        this.coverFloorBuckets.set(key, floors);
      }
    }
    for (const chunk of this.chunks.values()) this.updateFloorCover(chunk);
  }

  private updateFloorCover(chunk: Chunk) {
    const x0 = chunk.x * CHUNK_SIZE, z0 = chunk.z * CHUNK_SIZE;
    const wrap = (value: number, period: number) => ((value % period) + period) % period;
    const floors = new Map<string, Array<Pick<StructuralPiece, 'x' | 'z' | 'y'>>>();
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const key = `${wrap(chunk.x + dx, PLANET_WIDTH / CHUNK_SIZE)},${wrap(chunk.z + dz, PLANET_HEIGHT * 2 / CHUNK_SIZE)}`;
      for (const floor of this.coverFloorBuckets.get(key) ?? []) {
        const x = floor.x + Math.round((x0 + CHUNK_SIZE / 2 - floor.x) / PLANET_WIDTH) * PLANET_WIDTH;
        const z = floor.z + Math.round((z0 + CHUNK_SIZE / 2 - floor.z) / (PLANET_HEIGHT * 2)) * PLANET_HEIGHT * 2;
        if (x < x0 - 1 || x > x0 + CHUNK_SIZE + 1 || z < z0 - 1 || z > z0 + CHUNK_SIZE + 1) continue;
        const slot = `${x},${z}`;
        const list = floors.get(slot) ?? [];
        list.push({ x, z, y: floor.y });
        floors.set(slot, list);
      }
    }
    const matrix = new THREE.Matrix4();
    const basis = [0, 1, 2, 4, 5, 6, 8, 9, 10];
    const changedVertex = (x: number, z: number) => Math.abs(this.terrainMod.get(coordinateKey(x, z)) ?? 0) > 1e-8;
    const burned = this.burntGrassChunks.has(this.grassChunkKey(x0 + CHUNK_SIZE / 2, z0 + CHUNK_SIZE / 2));
    for (const [mesh, coordinates] of chunk.coverCoordinates) {
      let hidden = chunk.hiddenCover.get(mesh);
      const editedGrass = mesh.userData.groundCover === 'grass' && this.terrainMod.size > 0;
      const burntGrass = burned && mesh.userData.groundCover === 'grass';
      if (!hidden && !floors.size && !editedGrass && !burntGrass) continue;
      if (!hidden) { hidden = new Map(); chunk.hiddenCover.set(mesh, hidden); }
      let changed = false;
      for (let i = 0; i < coordinates.length / 2; i++) {
        const x = x0 + coordinates[i * 2], z = z0 + coordinates[i * 2 + 1];
        mesh.getMatrixAt(i, matrix);
        const ground = matrix.elements[13] - 0.13;
        const centerX = Math.round(x / 2) * 2, centerZ = Math.round(z / 2) * 2;
        const xs = Math.abs(x - centerX) === 1 ? [centerX, centerX - 2] : [centerX];
        const zs = Math.abs(z - centerZ) === 1 ? [centerZ, centerZ - 2] : [centerZ];
        const covered = burntGrass && this.burntGrass.has(grassId(x, z))
          || editedGrass && editedTerrainAt(x, z, changedVertex)
          || xs.some(fx => zs.some(fz => (floors.get(`${fx},${fz}`) ?? []).some(floor =>
            Math.abs(floor.x - x) <= 1 && Math.abs(floor.z - z) <= 1
            && ground <= floor.y + 0.18 && ground >= floor.y - 0.85)));
        const old = hidden.get(i);
        if (covered === Boolean(old)) continue;
        if (covered) {
          hidden.set(i, basis.map(index => matrix.elements[index]));
          for (const index of basis) matrix.elements[index] *= 0.00001;
        } else {
          basis.forEach((index, element) => { matrix.elements[index] = old![element]; });
          hidden.delete(i);
        }
        mesh.setMatrixAt(i, matrix);
        changed = true;
      }
      if (changed) {
        mesh.instanceMatrix.needsUpdate = true;
        computeFullCoverBounds(mesh);
      }
      if (!hidden.size) chunk.hiddenCover.delete(mesh);
    }
  }

  private installGroundVisual(object: THREE.Object3D, kind: GroundAssetKind) {
    if (!this.groundAssets) return;
    if (kind === 'stone' && (object.userData.resource === 'stone' || object.userData.depositId)) {
      const location = this.resourceLocation(object);
      const point = planetCoordinates(location.x, location.z);
      const variation = seededNoise(point.x, point.z, this.seed + 659);
      if (object instanceof THREE.Mesh) this.groundAssets.installStone(object, variation);
      else {
        const rock = object.children.find((child): child is THREE.Mesh =>
          child instanceof THREE.Mesh && child.userData.depositRock);
        if (rock) this.groundAssets.installStone(rock, variation, true);
      }

    } else if (object instanceof THREE.InstancedMesh && object.userData.groundCover === kind
      && (kind === 'grass' || kind === 'fern')) {
      this.groundAssets.installCover(object, kind);
    } else if (kind === 'shrub' && object.userData.resource === 'food') {
      if (!object.userData.aridShrub && !object.userData.frostedShrub && this.groundAssets.installBush(object)) {
        const placeholder = object.children.find(child => child.userData.bushBerries);
        if (placeholder) { object.remove(placeholder); disposeObject(placeholder); }
      }
    }
  }

  copyGroundStoneVisual() {
    return this.groundAssets?.copyVisual('stone') ?? null;
  }

  copyGroundCoverVisual(kind: 'fern' | 'shrub') {
    return this.groundAssets?.copyVisual(kind) ?? null;
  }

  private treeColliders(id: string, x: number, z: number, ground: number, size: number,
    height: number, mature: boolean): CachedCollisionObstacle[] {
    const state = this.treeHarvest.get(id);
    const radius = (mature ? 0.38 : 0.26) * size;
    const point = { x, z };
    const standing: CollisionObstacle = { type: 'circle', id: `tree:${id}`,
      position: point, radius, bottomY: ground - 0.15, topY: ground + height * size };
    if (!state || state.phase === 'standing') return [{ obstacle: standing, x, z, reach: radius }];
    const fullLength = height * 0.65 * size;
    const pose = timberGroundPose(point, state.direction, fullLength, size * 0.2, (x, z) => this.heightAt(x, z));
    const fraction = state.phase === 'logs' ? Math.ceil(state.remaining / 3) / Math.ceil(state.total / 3) : 1;
    const length = fullLength * fraction;
    const endpoint = new PlanetTangentFrame(point).toPlanet({
      x: Math.cos(state.direction) * pose.horizontal * fraction, z: Math.sin(state.direction) * pose.horizontal * fraction,
    });
    const falling = this.fallingTrees.has(id);
    const fallen: CollisionObstacle = { type: 'segment', id: `tree:${id}${falling ? ':falling-trunk' : ''}`,
      a: point, b: endpoint, radius,
      bottomY: Math.min(ground, this.heightAt(endpoint.x, endpoint.z)) - 0.3 * size,
      // During the short felling animation use a conservative swept volume,
      // not a persistent rigid body or a trunk that can be walked through.
      topY: falling ? ground + height * size : pose.y + Math.max(0, pose.axis.y * length) + radius };
    const result: CachedCollisionObstacle[] = [{ obstacle: fallen, x, z, reach: length + radius }];
    if (falling) result.push({ obstacle: standing, x, z, reach: radius });
    return result;
  }

  private simpleResourceCollider(id: string, x: number, z: number, ground: number,
    kind: 'stone' | 'cactus' | 'deposit', seedX = x, seedZ = z): CachedCollisionObstacle | undefined {
    const size = kind === 'stone' ? 0.25 + seededNoise(seedX, seedZ, this.seed) * 0.45
      : kind === 'cactus' ? 0.75 + seededNoise(seedX, seedZ, this.seed) * 0.5 : 1;
    // Small collectible stones are trampleable rather than invisible barriers.
    if (kind === 'stone' && size < 0.45) return undefined;
    const radius = kind === 'stone' ? size : kind === 'cactus' ? size * 0.5 : 0.75;
    const top = kind === 'stone' ? size + 0.12 : kind === 'cactus' ? 1.45 * size : 0.9;
    const obstacle: CollisionObstacle = { type: 'circle', id: `${kind === 'deposit' ? 'deposit' : 'resource'}:${id}`,
      position: { x, z }, radius, bottomY: ground - 0.12, topY: ground + top };
    return { obstacle, x, z, reach: radius };
  }

  private collisionChunk(cx: number, cz: number): CachedCollisionObstacle[] {
    const key = `${cx},${cz}`;
    const cached = this.collisionChunks.get(key);
    if (cached) {
      this.collisionChunks.delete(key);
      this.collisionChunks.set(key, cached);
      return cached;
    }
    const result: CachedCollisionObstacle[] = [];
    const chunk = this.chunks.get(key);
    if (chunk) {
      // Loaded resources are authoritative after terrain edits and exclusions:
      // edits reposition objects without necessarily regenerating their type.
      for (const object of chunk.objects) {
        const id: unknown = object.userData.resourceId;
        const deposit: unknown = object.userData.depositId;
        if (typeof id !== 'string' && typeof deposit !== 'string') continue;
        const location = this.resourceLocation(object);
        const ground = object.userData.harvestLogs ? object.position.y - object.scale.x * 0.2
          : object.userData.resource === 'stone' ? object.position.y - 0.12 : object.position.y;
        if (typeof id === 'string' && object.userData.resource === 'wood') {
          result.push(...this.treeColliders(id, location.x, location.z, ground, object.scale.x,
            this.treeHeight(object), Boolean(object.userData.natureMature)));
        } else if (typeof deposit === 'string') {
          const item = this.simpleResourceCollider(deposit, location.x, location.z, ground, 'deposit');
          if (item) result.push(item);
        } else if (typeof id === 'string'
          && (object.userData.resource === 'stone' || object.userData.vegetationFamily === 'cactus')) {
          const [seedX, seedZ] = id.split(',').map(Number);
          const item = this.simpleResourceCollider(id, location.x, location.z, ground,
            object.userData.resource === 'stone' ? 'stone' : 'cactus', seedX, seedZ);
          if (item) result.push(item);
        }
      }
    } else {
      // Reconstruct just compact collision descriptors, never meshes or a new
      // population. This is bounded and uses the same generation as addNature.
      this.forEachNaturePosition(cx, cz, (x, z, legacy) => {
        const placement = this.naturePlacement(x, z, legacy);
        if (!placement) return;
        const { id, x: px, z: pz, y, kind, family, seedX, seedZ } = placement;
        if (kind === 'wood' && (family === 'deciduous' || family === 'conifer')) {
          const point = planetCoordinates(px, pz);
          const species = treeSpeciesAt(point.x, point.z, this.seed, family);
          const age = treeAgeClass(species, point.x, point.z, this.seed);
          const height = species === 'palm' ? 7 : age === 'mature' ? family === 'conifer' ? 9 : 7
            : age === 'young' ? 5.4 : species === 'pine' ? 5 : 4;
          const size = 0.75 + seededNoise(point.x, point.z, this.seed) * 0.65;
          result.push(...this.treeColliders(id, px, pz, y, size, height, age === 'mature'));
        } else if (kind === 'stone' || kind === 'cactus') {
          const item = this.simpleResourceCollider(id, px, pz, y, kind, seedX, seedZ);
          if (item) result.push(item);
        }
      });
      for (let z = cz * CHUNK_SIZE + 6; z < (cz + 1) * CHUNK_SIZE; z += 12) {
        for (let x = cx * CHUNK_SIZE + 6; x < (cx + 1) * CHUNK_SIZE; x += 12) {
          const id = coordinateKey(x, z);
          if ((this.mining.get(id) ?? 0) >= 3 || this.depositBlocked(x, z)
            || (this.earthTerrain ? this.baseHeight(x, z) : terrainHeight(x, z, this.seed)) <= 0.45) continue;
          const item = this.simpleResourceCollider(id, x, z, this.heightAt(x, z), 'deposit');
          if (item) result.push(item);
        }
      }
    }
    this.collisionChunks.set(key, result);
    if (this.collisionChunks.size > MAX_CACHED_COLLISION_CHUNKS) {
      const oldest = this.collisionChunks.keys().next().value;
      if (oldest !== undefined) this.collisionChunks.delete(oldest);
    }
    return result;
  }

  /**
   * Resource colliders for a bounded swept query, including adjacent unloaded
   * chunks. A very large/polar query fails closed rather than silently dropping
   * candidates. This does not claim that projected terrain is polar-ready.
   */
  collisionObstacles(query: CollisionQuery): CollisionQueryResult {
    if (!validCollisionQuery(query)) return { complete: false, reason: 'unavailable' };
    const origin = query.from.geographic ?? planetPositionToGeographic(query.from.x, query.from.z);
    const destination = query.to.geographic ?? planetPositionToGeographic(query.to.x, query.to.z);
    const travel = geographicDistanceMeters(origin, destination);
    const span = travel + query.radius + MAX_COLLISION_RESOURCE_REACH + 0.05;
    const farLatitude = Math.abs(origin.latitude) + span / EARTH_RADIUS_METERS * 180 / Math.PI;
    if (farLatitude >= 90) return { complete: false, reason: 'overflow' };
    const xScale = PLANET_WIDTH / (2 * Math.PI * EARTH_RADIUS_METERS) / Math.cos(farLatitude * Math.PI / 180);
    const zScale = PLANET_HEIGHT / (Math.PI * EARTH_RADIUS_METERS);
    const canonical = geographicToPlanetPosition(origin.latitude, origin.longitude);
    const center = nearestPlanetPosition(canonical.x, canonical.z, query.from.x, query.from.z);
    const minX = Math.floor((center.x - span * xScale * 1.001) / CHUNK_SIZE);
    const maxX = Math.floor((center.x + span * xScale * 1.001) / CHUNK_SIZE);
    const minZ = Math.floor((center.z - span * zScale * 1.001) / CHUNK_SIZE);
    const maxZ = Math.floor((center.z + span * zScale * 1.001) / CHUNK_SIZE);
    if ((maxX - minX + 1) * (maxZ - minZ + 1) > MAX_COLLISION_CHUNKS) return { complete: false, reason: 'overflow' };
    const found = new Map<string, CollisionObstacle>();
    try {
      for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) {
        for (const entry of this.collisionChunk(x, z)) {
          const reach = travel + query.radius + entry.reach + 0.05;
          if (Math.abs(entry.x - center.x) > reach * xScale * 1.001
            || Math.abs(entry.z - center.z) > reach * zScale * 1.001) continue;
          if (!collisionObstacleNearQuery(query, entry.obstacle)) continue;
          found.set(entry.obstacle.id, entry.obstacle);
          if (found.size > Math.min(query.limit, MAX_COLLISION_OBSTACLES)) return { complete: false, reason: 'overflow' };
        }
      }
    } catch {
      // Corrupt or inconsistent saved resource state is not safe to walk through.
      return { complete: false, reason: 'unavailable' };
    }
    return { complete: true, obstacles: [...found.values()].sort((a, b) => a.id.localeCompare(b.id)) };
  }

  findNearest(x: number, z: number, range: number, resource?: Resource) {
    let nearest: THREE.Object3D | undefined;
    let distance = range;
    for (const object of this.group.children) {
      if (!object.userData.resource || (resource && object.userData.resource !== resource)) continue;
      const d = this.resourceDistance(object, x, z);
      if (d < distance) { distance = d; nearest = object; }
    }
    return nearest;
  }

  private grassChunkKey(x: number, z: number) {
    const point = planetCoordinates(x, z);
    return `${Math.floor(point.x / CHUNK_SIZE)},${Math.floor(point.z / CHUNK_SIZE)}`;
  }

  private grassFireNear(point: { x: number; y: number; z: number }, range: number, allowed: (id: string) => boolean) {
    let nearest: VegetationFirePoint | undefined;
    let distance = range;
    const cx = Math.floor(point.x / CHUNK_SIZE), cz = Math.floor(point.z / CHUNK_SIZE);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const chunk = this.chunks.get(`${cx + dx},${cz + dz}`);
      if (!chunk) continue;
      for (const [mesh, coordinates] of chunk.coverCoordinates) {
        if (mesh.userData.groundCover !== 'grass') continue;
        const hidden = chunk.hiddenCover.get(mesh);
        for (let i = 0; i < coordinates.length / 2; i++) {
          if (hidden?.has(i)) continue;
          const x = chunk.x * CHUNK_SIZE + coordinates[2 * i], z = chunk.z * CHUNK_SIZE + coordinates[2 * i + 1];
          if (Math.abs(z - point.z) >= distance * 1.01) continue;
          const horizontal = planetDistanceMeters({ x, z }, point);
          if (horizontal >= distance) continue;
          const id = grassId(x, z);
          if (!allowed(id) || this.burntGrass.has(id)) continue;
          const ground = this.heightAt(x, z);
          if (ground <= 0.5 || ground >= HIGHLAND_SNOW_LINE) continue;
          const y = ground + 0.13;
          const d = Math.hypot(horizontal, point.y - y);
          if (d >= distance) continue;
          nearest = { x, y, z, id, fuel: 'grass' };
          distance = d;
        }
      }
    }
    return nearest;
  }

  private markGrassChunks(cell: { x: number; z: number }, chunks: Set<string>) {
    for (const dx of [-2, 0, 2]) for (const dz of [-2, 0, 2]) chunks.add(this.grassChunkKey(cell.x + dx, cell.z + dz));
  }

  private refreshGrassChunks(affected: ReadonlySet<string>) {
    for (const chunk of this.chunks.values()) {
      if (!affected.has(this.grassChunkKey((chunk.x + 0.5) * CHUNK_SIZE, (chunk.z + 0.5) * CHUNK_SIZE))) continue;
      this.updateFloorCover(chunk);
      this.colorChunk(chunk);
    }
  }

  burntGrassSnapshot() { return [...this.burntGrass]; }

  restoreBurntGrass(ids: readonly string[]) {
    const old = this.burntGrassChunks;
    this.burntGrass = new Set(ids);
    this.burntGrassChunks = new Set();
    for (const id of ids) {
      const cell = grassCell(id);
      if (cell) this.markGrassChunks(cell, this.burntGrassChunks);
    }
    this.refreshGrassChunks(new Set([...old, ...this.burntGrassChunks]));
  }

  findFlammableVegetation(point: { x: number; y: number; z: number }, ignored: ReadonlySet<string>, range = 1.65, kind: 'food' | 'wood' | 'grass' = 'food') {
    if (kind === 'grass') {
      if (this.burntGrass.size >= BURNT_GRASS_LIMIT || this.season === 'Winter') return undefined;
      return this.grassFireNear(point, range, id => !ignored.has(id));
    }
    let nearest: VegetationFirePoint | undefined;
    let distance = range;
    for (const object of this.group.children) {
      const id: unknown = object.userData.resourceId;
      if (object.userData.resource !== kind || typeof id !== 'string' || ignored.has(id) || this.vegetationFireUnavailable(id)) continue;
      const location = this.resourceLocation(object);
      const horizontal = planetDistanceMeters(point, location);
      if (horizontal >= distance) continue;
      const y = this.heightAt(location.x, location.z) + (kind === 'wood' ? 0.8 : 0.4);
      const candidate = Math.hypot(horizontal, point.y - y);
      if (candidate < distance) {
        distance = candidate;
        nearest = { id, ...location, y, ...(kind === 'wood' ? { fuel: 'tree' } : {}) };
      }
    }
    return nearest;
  }

  vegetationFireUnavailable(id: string) {
    return grassCell(id) ? this.burntGrass.has(id) || this.burntGrass.size >= BURNT_GRASS_LIMIT
      : this.depleted.has(id) || this.treeHarvest.has(id);
  }

  loadedVegetationFirePoint(id: string): VegetationFirePoint | undefined {
    const cell = grassCell(id);
    if (cell) {
      const point = nearestPlanetPosition(cell.x, cell.z, this.treeFocus.x, this.treeFocus.z);
      if (planetDistanceMeters(point, this.treeFocus) >= 21) return undefined;
      return this.grassFireNear({ ...point, y: this.heightAt(point.x, point.z) + 0.13 }, 3.2, candidate => candidate === id);
    }
    const object = this.group.children.find(item => item.userData.resourceId === id
      && (item.userData.resource === 'food' || item.userData.resource === 'wood'));
    if (!object) return undefined;
    const location = this.resourceLocation(object);
    const tree = object.userData.resource === 'wood';
    return { id, ...location, y: this.heightAt(location.x, location.z) + (tree ? 0.8 : 0.4), ...(tree ? { fuel: 'tree' } : {}) };
  }

  burnVegetation(id: string) {
    if (this.vegetationFireUnavailable(id)) return false;
    const cell = grassCell(id);
    if (cell) {
      if (!this.loadedVegetationFirePoint(id)) return false;
      this.burntGrass.add(id);
      const changedChunks = new Set<string>();
      this.markGrassChunks(cell, changedChunks);
      for (const key of changedChunks) this.burntGrassChunks.add(key);
      this.refreshGrassChunks(changedChunks);
      return true;
    }
    const copies = this.group.children.filter(object => object.userData.resourceId === id
      && (object.userData.resource === 'food' || object.userData.resource === 'wood'));
    if (!copies.length) return false;
    this.depleted.add(id);
    for (const copy of copies) this.removeResource(copy);
    return true;
  }

  findNearestDeposit(x: number, z: number, range: number) {
    let nearest: THREE.Object3D | undefined;
    let distance = range;
    for (const object of this.group.children) {
      if (!object.userData.depositId) continue;
      const d = planetDistanceMeters(this.resourceLocation(object), { x, z });
      if (d < distance) { distance = d; nearest = object; }
    }
    return nearest;
  }

  resourceLocation(object: THREE.Object3D): Readonly<{ x: number; z: number }> {
    const position = this.resourceCoordinates.get(object);
    if (!position) throw new Error('Missing resource ownership coordinates');
    return position;
  }

  resourcePosition(object: THREE.Object3D) {
    const position = this.resourceLocation(object);
    return new THREE.Vector3(position.x, object.position.y, position.z);
  }

  resourceDistance(object: THREE.Object3D, x: number, z: number) {
    const location = this.resourceLocation(object);
    const state = this.treeHarvest.get(object.userData.resourceId as string);
    if (!state || state.phase === 'standing') return planetDistanceMeters(location, { x, z });
    const offset = planetOffset(location, { x, z });
    const dx = Math.cos(state.direction);
    const dz = Math.sin(state.direction);
    const along = THREE.MathUtils.clamp(offset.x * dx + offset.z * dz, 0,
      this.visibleTrunkLength(object, state));
    return Math.hypot(offset.x - dx * along, offset.z - dz * along);
  }

  private treeWorkPosition(tree: THREE.Object3D, state: TreeHarvestState | undefined, actor: { x: number; z: number }) {
    const location = this.resourceLocation(tree);
    if (!state || state.phase === 'standing') {
      return new THREE.Vector3(location.x, tree.position.y + tree.scale.x * 0.55, location.z);
    }
    const offset = planetOffset(location, actor);
    const dx = Math.cos(state.direction);
    const dz = Math.sin(state.direction);
    const along = THREE.MathUtils.clamp(offset.x * dx + offset.z * dz, 0,
      this.visibleTrunkLength(tree, state));
    const point = new PlanetTangentFrame(location).toPlanet({ x: dx * along, z: dz * along });
    const nearby = nearestPlanetPosition(point.x, point.z, actor.x, actor.z);
    let axis = new THREE.Vector3(0, 1, 0).applyQuaternion(tree.quaternion);
    let y = state.phase === 'fallen' ? tree.position.y + axis.y * along / Math.hypot(axis.x, axis.z) : tree.position.y;
    const logs = tree.getObjectByName('cut-logs')?.children[0];
    if (state.phase === 'logs' && logs instanceof THREE.InstancedMesh) {
      const spacing = Number(tree.userData.groundTrunkLength) / Math.ceil(state.total / 3);
      const index = Math.min(logs.count - 1, Math.floor(along / spacing));
      const matrix = new THREE.Matrix4();
      logs.getMatrixAt(index, matrix);
      const center = new THREE.Vector3().setFromMatrixPosition(matrix).multiplyScalar(tree.scale.x);
      axis = new THREE.Vector3(0, 1, 0).transformDirection(matrix);
      const reflected = planetCoordinates(location.x, location.z).reflected ? -1 : 1;
      const centerAlong = center.x * dx + center.z * dz * reflected;
      y = tree.position.y + center.y + axis.y * (along - centerAlong) / Math.hypot(axis.x, axis.z);
    }
    return new THREE.Vector3(nearby.x, y, nearby.z);
  }

  treeHarvestSnapshot(): TreeHarvestRecord {
    return Object.fromEntries([...this.treeHarvest].map(([id, state]) => [id, { ...state }]));
  }

  treeHarvestState(tree: THREE.Object3D) {
    const state = this.treeHarvest.get(tree.userData.resourceId as string);
    return state ? { ...state } : null;
  }

  timberContactSamples(tree: THREE.Object3D) {
    const state = this.treeHarvest.get(tree.userData.resourceId as string);
    if (!state || state.phase === 'standing') return [];
    const origin = this.resourceLocation(tree), frame = new PlanetTangentFrame(origin);
    const reflected = planetCoordinates(origin.x, origin.z).reflected ? -1 : 1;
    const radius = tree.scale.x * 0.2;
    const samples: Array<{ x: number; z: number; bottom: number; ground: number }> = [];
    const sample = (point: THREE.Vector3) => {
      point.multiply(tree.scale).applyQuaternion(tree.quaternion);
      const position = frame.toPlanet({ x: point.x, z: point.z * reflected });
      samples.push({ ...position, bottom: tree.position.y + point.y - radius, ground: this.heightAt(position.x, position.z) });
    };
    const logs = tree.getObjectByName('cut-logs')?.children[0];
    if (state.phase === 'logs' && logs instanceof THREE.InstancedMesh) {
      const length = Math.max(0.25, this.treeTrunkLength(tree) / Math.ceil(state.total / 3) - 0.07);
      const matrix = new THREE.Matrix4();
      for (let i = 0; i < logs.count; i++) {
        logs.getMatrixAt(i, matrix);
        for (const t of [-0.5, 0, 0.5]) sample(new THREE.Vector3(0, length * t, 0).applyMatrix4(matrix));
      }
    } else {
      for (let i = 0; i <= 12; i++) sample(new THREE.Vector3(0, this.treeTrunkLength(tree) * i / 12, 0));
    }
    return samples;
  }

  isTreeFalling(tree: THREE.Object3D) {
    return this.fallingTrees.has(tree.userData.resourceId as string);
  }

  restoreTreeHarvest(progress: TreeHarvestRecord) {
    this.collisionChunks.clear();
    this.treeHarvest = new Map(Object.entries(progress).map(([id, state]) => [id, { ...state }]));
    this.fallingTrees.clear();
    if (this.treeHarvest.size) for (const chunk of this.chunks.values()) this.addNature(chunk, true);
  }

  workTree(tree: THREE.Object3D, hasSaw: boolean, actor: { x: number; z: number }): TreeWorkResult | undefined {
    if (tree.parent !== this.group || tree.userData.resource !== 'wood'
      || typeof tree.userData.resourceId !== 'string') return undefined;
    const distance = this.resourceDistance(tree, actor.x, actor.z);
    if (distance >= 3.2) return undefined;
    const id = tree.userData.resourceId as string;
    const state = this.treeHarvest.get(id);
    if (!state && this.treeHarvest.size >= MAX_ACTIVE_TREES) return { kind: 'limit' };
    if ((!state || state.phase !== 'logs') && !hasSaw) return { kind: 'needs-saw' };
    if (distance >= TREE_WORK_REACH) return { kind: 'out-of-reach' };
    if (this.fallingTrees.has(id)) return { kind: 'falling' };
    this.collisionChunks.clear();
    const position = this.treeWorkPosition(tree, state, actor);
    let result: TreeWorkResult;
    if (!state || state.phase === 'standing') {
      const progress = (state?.progress ?? 0) + 1;
      if (progress < 3) {
        this.treeHarvest.set(id, { phase: 'standing', progress: progress as 1 | 2 });
        result = { kind: 'felling', progress, position };
      } else {
        const offset = planetOffset(actor, this.resourceLocation(tree));
        const yaw = tree.userData.treeBaseYaw as number;
        const direction = Math.hypot(offset.x, offset.z) > 0.01
          ? Math.atan2(offset.z, offset.x) : Math.atan2(Math.sin(yaw), Math.cos(yaw));
        const total = treeYield(this.treeHeight(tree), tree.scale.x);
        this.treeHarvest.set(id, { phase: 'fallen', progress: 0, total, direction });
        this.fallingTrees.set(id, 0);
        result = { kind: 'felled', total, position };
      }
    } else if (state.phase === 'fallen') {
      if (state.progress === 0) {
        this.treeHarvest.set(id, { ...state, progress: 1 });
        result = { kind: 'sawing', progress: 1, position };
      } else {
        this.treeHarvest.set(id, { phase: 'logs', total: state.total, remaining: state.total, direction: state.direction });
        result = { kind: 'cut', total: state.total, position };
      }
    } else {
      const amount = Math.min(3, state.remaining);
      const remaining = state.remaining - amount;
      if (remaining > 0) this.treeHarvest.set(id, { ...state, remaining });
      else {
        this.treeHarvest.delete(id);
        this.depleted.add(id);
      }
      result = { kind: 'collected', amount, remaining, position };
    }
    for (const copy of [...this.group.children]) {
      if (copy.userData.resourceId !== id) continue;
      if (this.depleted.has(id)) this.removeResource(copy);
      else this.applyTreeHarvest(copy);
    }
    return result;
  }

  mineDeposit(deposit: THREE.Object3D, hasPickaxe: boolean) {
    if (deposit.parent !== this.group || typeof deposit.userData.depositId !== 'string'
      || !depositKinds.includes(deposit.userData.mineral as DepositKind)) return undefined;
    const mineral = deposit.userData.mineral as DepositKind;
    if (requiresPickaxe(mineral) && !hasPickaxe) return { mineral, needsPickaxe: true as const };
    this.collisionChunks.clear();
    const id = deposit.userData.depositId as string;
    const progress = (this.mining.get(id) ?? 0) + 1;
    this.mining.set(id, progress);
    const position = this.resourcePosition(deposit);
    if (progress === 3) this.removeResource(deposit);
    return { mineral, needsPickaxe: false as const, progress, position };
  }

  miningSnapshot() { return Object.fromEntries(this.mining); }

  restoreMining(progress: Record<string, number>) {
    this.collisionChunks.clear();
    this.mining = new Map(Object.entries(progress));
    for (const object of [...this.group.children]) {
      if (object.userData.depositId && (this.mining.get(object.userData.depositId as string) ?? 0) >= 3) this.removeResource(object);
    }
  }

  gatherNearest(x: number, z: number, range: number, resource?: Resource) {
    const nearest = this.findNearest(x, z, range, resource);
    if (!nearest) return undefined;
    const kind = nearest.userData.resource as Resource;
    if (kind === 'wood' && this.treeHarvest.has(nearest.userData.resourceId as string)) return undefined;
    this.collisionChunks.clear();
    const position = this.resourcePosition(nearest);
    const id = nearest.userData.resourceId as string;
    this.depleted.add(id);
    for (const copy of [...this.group.children]) if (copy.userData.resourceId === id) this.removeResource(copy);
    return { resource: kind, position };
  }

  private removeResource(object: THREE.Object3D) {
    this.collisionChunks.clear();
    this.group.remove(object);
    this.forgetFadedMeshes(object);
    for (const chunk of this.chunks.values()) {
      const index = chunk.objects.indexOf(object);
      if (index >= 0) { chunk.objects.splice(index, 1); break; }
    }
    disposeObject(object);
  }

  depletedSnapshot() { return [...this.depleted]; }

  restoreDepleted(ids: string[]) {
    this.collisionChunks.clear();
    this.depleted = new Set(ids);
    for (const object of [...this.group.children]) {
      if (object.userData.resourceId && this.depleted.has(object.userData.resourceId as string)) this.removeResource(object);
    }
  }

  dispose() {
    this.group.children.forEach(disposeObject);
    this.group.clear();
    this.chunks.clear();
    this.collisionChunks.clear();
    this.fadedTreeMeshes.clear();
    this.fallingTrees.clear();
    this.terrainTextures?.dispose();
    this.groundAssets?.dispose();
    this.natureAssets?.dispose();
    this.cactusAssets.dispose();
  }

  intersectTerrain(ray: THREE.Raycaster) {
    return ray.intersectObjects([...this.chunks.values()].map(chunk => chunk.terrain))[0]?.point;
  }

  private forgetFadedMeshes(root: THREE.Object3D) {
    root.traverse(object => {
      if (object instanceof THREE.Mesh) this.fadedTreeMeshes.delete(object);
    });
  }

  updateTreeOcclusion(camera: THREE.Vector3, player: THREE.Vector3, dt: number) {
    const obstructing = obstructingTreeMeshes(this.group, camera, player);
    const worldCamera = this.group.localToWorld(camera.clone());
    const worldTarget = this.group.localToWorld(player.clone().add(new THREE.Vector3(0, 1.05, 0)));
    for (const mesh of obstructing) {
      if (!this.fadedTreeMeshes.has(mesh)) this.fadedTreeMeshes.set(mesh, 1);
    }
    for (const [mesh, opacity] of this.fadedTreeMeshes) {
      const target = obstructing.has(mesh) ? 0.18 : 1;
      const next = THREE.MathUtils.damp(opacity, target, 12, dt);
      const restored = target === 1 && next > 0.995;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!(material instanceof THREE.MeshStandardMaterial)) continue;
        const clearance: unknown = material.userData.treeClearance;
        if (clearance instanceof TreeClearance) {
          clearance.camera.value.copy(worldCamera);
          clearance.target.value.copy(worldTarget);
          clearance.amount.value = restored ? 0 : (1 - next) / 0.82;
          continue;
        }
        if (typeof material.userData.natureOpacity !== 'number') {
          material.userData.natureOpacity = material.opacity;
          material.userData.natureTransparent = material.transparent;
          material.userData.natureDepthWrite = material.depthWrite;
        }
        const transparent = !restored || material.userData.natureTransparent === true;
        const depthWrite = restored ? material.userData.natureDepthWrite !== false : false;
        if (material.transparent !== transparent || material.depthWrite !== depthWrite) {
          material.transparent = transparent;
          material.depthWrite = depthWrite;
          material.needsUpdate = true;
        }
        material.opacity = material.userData.natureOpacity * (restored ? 1 : next);
      }
      if (restored) this.fadedTreeMeshes.delete(mesh);
      else this.fadedTreeMeshes.set(mesh, next);
    }
  }

  private tree(x: number, y: number, z: number, seedX: number, seedZ: number, family: 'deciduous' | 'conifer') {
    const root = new THREE.Group();
    root.position.set(x, y, z);
    root.scale.setScalar(0.75 + seededNoise(seedX, seedZ, this.seed) * 0.65);
    root.userData.vegetationFamily = family;
    const species = treeSpeciesAt(seedX, seedZ, this.seed, family);
    root.userData.treeSpecies = species;
    const age = treeAgeClass(species, seedX, seedZ, this.seed);
    root.userData.natureMature = age === 'mature';
    root.userData.natureYoung = age === 'young';
    root.rotation.y = seededNoise(seedX, seedZ, this.seed + 481) * Math.PI * 2;
    root.userData.treeBaseYaw = root.rotation.y;
    const height = species === 'palm' ? 5.9 : species === 'birch' ? 2.5
      : species === 'pine' ? 2.35 : species === 'acacia' ? 2.1 : 1.8;
    const trunkGeometry = new THREE.CylinderGeometry(species === 'birch' ? 0.11 : 0.16, 0.26, height, 7);
    const variation = root.rotation.y / (2 * Math.PI);
    const branching = species === 'acacia' ? acaciaGeometry(height, variation, trunkGeometry)
      : species === 'tropical' ? tropicalGeometry(height, variation, trunkGeometry) : undefined;
    const trunk = new THREE.Mesh(branching?.branches ?? trunkGeometry,
      new THREE.MeshStandardMaterial({ color: species === 'birch' ? '#d2c9b0' : '#806044', roughness: 1 }));
    if (!branching) trunk.position.y = height / 2;
    trunk.castShadow = true;
    root.add(trunk);
    const foliage = (geometry: THREE.BufferGeometry, color: string, tier: number) => {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
      mesh.userData.foliageTier = tier;
      mesh.userData.foliageBase = color;
      mesh.castShadow = true;
      root.add(mesh);
      return mesh;
    };
    if (species === 'pine' || species === 'spruce' || species === 'fir') {
      const pine = species === 'pine';
      for (let i = 0; i < 3; i++) {
        const crown = foliage(new THREE.ConeGeometry((pine ? 0.65 : 0.95) - i * 0.13, pine ? 1.4 : 1.25, 7),
          ['#315a4b', '#396b54', '#46785b'][i], i);
        crown.position.y = (pine ? 1.5 : 1.0) + i * (pine ? 0.65 : 0.48);
      }
    } else if (species === 'palm') {
      palmFanGeometry(height, variation).forEach((geometry, i) => {
        foliage(geometry, ['#527846', '#678d4c', '#76954f'][i], i).material.side = THREE.DoubleSide;
      });
    } else if (branching) {
      const palette = species === 'acacia' ? ['#526c3c', '#6d8248', '#4b663c'] : ['#397253', '#518558', '#326648'];
      branching.crowns.forEach((geometry, i) => {
        foliage(geometry, palette[i], i).material.side = THREE.DoubleSide;
      });
    } else {
      const colors = species === 'birch' ? ['#7b9d65', '#8bab70', '#6d955f']
        : species === 'maple' ? ['#497c49', '#649052', '#52854c'] : ['#47774b', '#588655', '#3d7049'];
      for (let i = 0; i < 3; i++) {
        const crown = foliage(new THREE.IcosahedronGeometry(species === 'oak' ? 0.85 : 0.7, species === 'maple' ? 0 : 1), colors[i], i);
        crown.position.set((i - 1) * (species === 'birch' ? 0.25 : 0.55),
          height + (i === 1 ? 0.5 : 0), i === 1 ? -0.15 : 0.12);
        if (species === 'birch') crown.scale.set(0.75, 1.35, 0.75);
      }
    }
    root.userData.resource = 'wood';
    this.installTreeVisual(root);
    return root;
  }

  private installTreeVisual(root: THREE.Object3D) {
    if (root.userData.harvestLogs) return;
    const family: unknown = root.userData.vegetationFamily;
    if (family !== 'deciduous' && family !== 'conifer') return;
    if (family === 'deciduous' && !['birch', 'oak', 'maple', 'palm'].includes(root.userData.treeSpecies)) return;
    const desired: NatureTreeVariant = root.userData.treeSpecies === 'palm' ? 'palm' : root.userData.natureMature
      ? root.userData.treeSpecies === 'pine' ? 'mature-pine'
        : root.userData.treeSpecies === 'birch' ? 'mature-birch'
        : root.userData.treeSpecies === 'fir' || root.userData.treeSpecies === 'spruce' ? 'mature-fir' : 'mature'
      : root.userData.treeSpecies === 'pine' ? 'pine' : root.userData.natureYoung ? 'young-fir' : 'default';
    if (root.userData.natureVariant === desired) return;
    let variant = desired;
    let visual = this.natureAssets?.create(family, root.rotation.y, desired);
    if (!visual && (desired === 'mature' || desired === 'mature-birch' || desired === 'mature-pine' || desired === 'mature-fir' || desired === 'young-fir')
      && !root.userData.natureAuthored) {
      variant = desired === 'mature-pine' ? 'pine' : 'default';
      visual = this.natureAssets?.create(family, root.rotation.y, variant);
    }
    if (!visual) return;
    this.forgetFadedMeshes(root);
    for (const child of [...root.children]) {
      root.remove(child);
      disposeObject(child);
    }
    const state = this.treeHarvest.get(root.userData.resourceId as string);
    if (!state || state.phase === 'standing') root.rotation.z = 0;
    root.add(visual);
    root.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(root);
    const size = bounds.getSize(new THREE.Vector3());
    root.userData.treeOcclusionRadius = Math.max(2.5, Math.hypot(size.x, size.z) * 0.5);
    root.userData.natureAuthored = true;
    root.userData.natureVariant = variant;
  }

  private treeHeight(tree: THREE.Object3D) {
    if (tree.userData.treeSpecies === 'palm') return 7;
    if (tree.userData.natureMature) return tree.userData.vegetationFamily === 'conifer' ? 9 : 7;
    if (tree.userData.natureYoung) return 5.4;
    return tree.userData.treeSpecies === 'pine' ? 5 : 4;
  }

  private treeTrunkLength(tree: THREE.Object3D) {
    return this.treeHeight(tree) * 0.65;
  }

  private visibleTrunkLength(tree: THREE.Object3D, state: TreeHarvestState) {
    const full = tree.userData.groundTrunkLength ?? this.treeTrunkLength(tree) * tree.scale.x;
    return state.phase === 'logs' ? full * Math.ceil(state.remaining / 3) / Math.ceil(state.total / 3) : full;
  }

  private applyTreeHarvest(tree: THREE.Object3D) {
    const id = tree.userData.resourceId as string;
    const state = this.treeHarvest.get(id);
    if (!state || state.phase === 'standing') return;
    if (state.phase === 'logs') { this.installLogs(tree, state); return; }
    if (tree.userData.natureDetail === 'mid') {
      this.natureAssets?.setDetail(tree, 'near');
      tree.userData.natureDetail = 'near';
    }
    const pose = timberGroundPose(this.resourceLocation(tree), state.direction,
      this.treeTrunkLength(tree) * tree.scale.x, tree.scale.x * 0.2, (x, z) => this.heightAt(x, z));
    const progress = this.fallingTrees.get(id);
    const fraction = progress === undefined ? 1 : THREE.MathUtils.smoothstep(progress / 1.6, 0, 1);
    const tilt = new THREE.Quaternion().slerp(pose.quaternion, fraction);
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), tree.userData.treeBaseYaw as number);
    tree.quaternion.copy(tilt.multiply(yaw));
    tree.position.y = THREE.MathUtils.lerp(this.heightAt(this.resourceLocation(tree).x, this.resourceLocation(tree).z), pose.y, fraction);
    tree.userData.groundTrunkLength = pose.horizontal;
    if (fraction === 1) this.flexGroundBranches(tree);
  }

  private flexGroundBranches(tree: THREE.Object3D) {
    const origin = this.resourceLocation(tree), frame = new PlanetTangentFrame(origin);
    const reflected = planetCoordinates(origin.x, origin.z).reflected ? -1 : 1;
    tree.updateWorldMatrix(true, true);
    const inverseRoot = tree.matrixWorld.clone().invert();
    const pose = new THREE.Matrix4().compose(new THREE.Vector3(), tree.quaternion, tree.scale);
    const heights = new Map<string, number>();
    let bent = 0;
    tree.traverse(child => {
      if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) return;
      const positions = child.geometry.getAttribute('position');
      if (!positions) return;
      const original: Float32Array | undefined = child.userData.timberOriginalPositions;
      const matrix = pose.clone().multiply(inverseRoot.clone().multiply(child.matrixWorld));
      const inverse = matrix.clone().invert();
      const point = new THREE.Vector3();
      let changed = false;
      for (let i = 0; i < positions.count; i++) {
        if (original) point.fromArray(original, i * 3);
        else point.fromBufferAttribute(positions, i);
        point.applyMatrix4(matrix);
        const key = `${Math.round(point.x * 10)},${Math.round(point.z * 10)}`;
        let floor = heights.get(key);
        if (floor === undefined) {
          const p = frame.toPlanet({ x: point.x, z: point.z * reflected });
          floor = this.heightAt(p.x, p.z) + 0.025 - tree.position.y;
          heights.set(key, floor);
        }
        if (point.y < floor) {
          if (!changed && !original) {
            const originalPositions = new Float32Array(positions.count * 3);
            for (let vertex = 0; vertex < positions.count; vertex++) {
              originalPositions[vertex * 3] = positions.getX(vertex);
              originalPositions[vertex * 3 + 1] = positions.getY(vertex);
              originalPositions[vertex * 3 + 2] = positions.getZ(vertex);
            }
            child.userData.timberOriginalPositions = originalPositions;
            child.geometry = child.geometry.clone();
            child.userData.natureSharedGeometry = false;
          }
          point.y = floor;
          changed = true;
          bent++;
        }
        if (changed || original) {
          point.applyMatrix4(inverse);
          child.geometry.getAttribute('position').setXYZ(i, point.x, point.y, point.z);
        }
      }
      if (changed || original) {
        child.geometry.getAttribute('position').needsUpdate = true;
        child.geometry.computeVertexNormals();
        child.geometry.computeBoundingSphere();
      }
    });
    tree.userData.groundBentVertices = bent;
  }

  private installLogs(tree: THREE.Object3D, state: Extract<TreeHarvestState, { phase: 'logs' }>) {
    const visible = Math.ceil(state.remaining / 3);
    if (!tree.userData.harvestLogs) {
      let source: THREE.MeshStandardMaterial | undefined;
      tree.traverse(child => {
        if (!(child instanceof THREE.Mesh)) return;
        const material = Array.isArray(child.material) ? child.material[0] : child.material;
        if (material instanceof THREE.MeshStandardMaterial
          && (!source || /bark|trunk/i.test(material.name))) source = material;
      });
      const bark = source?.clone() ?? new THREE.MeshStandardMaterial({ color: '#76563c', roughness: 1 });
      const end = new THREE.MeshStandardMaterial({ color: '#bd9c70', roughness: 1 });
      const logGroup = new THREE.Group();
      logGroup.name = 'cut-logs';
      const length = this.treeTrunkLength(tree) / Math.ceil(state.total / 3);
      const geometry = new THREE.CylinderGeometry(0.16, 0.2, Math.max(0.25, length - 0.07), 10);
      const [side, top, bottom] = geometry.groups;
      geometry.clearGroups();
      geometry.addGroup(side.start, side.count, 0);
      geometry.addGroup(top.start, top.count + bottom.count, 1);
      const logs = new THREE.InstancedMesh(geometry, [bark, end], Math.ceil(state.total / 3));
      logs.castShadow = true;
      logs.receiveShadow = true;
      logs.computeBoundingSphere();
      logGroup.add(logs);
      this.forgetFadedMeshes(tree);
      for (const child of [...tree.children]) {
        tree.remove(child);
        disposeObject(child);
      }
      tree.add(logGroup);
      tree.userData.natureAuthored = false;
      tree.userData.harvestLogs = -1;
      tree.position.y = this.heightAt(this.resourceLocation(tree).x, this.resourceLocation(tree).z) + tree.scale.x * 0.2;
    }
    const logs = tree.getObjectByName('cut-logs')?.children[0];
    if (logs instanceof THREE.InstancedMesh) {
      tree.quaternion.identity();
      const origin = this.resourceLocation(tree), frame = new PlanetTangentFrame(origin);
      const radius = tree.scale.x * 0.2;
      const full = timberGroundPose(origin, state.direction, this.treeTrunkLength(tree) * tree.scale.x,
        radius, (x, z) => this.heightAt(x, z));
      const count = Math.ceil(state.total / 3), length = this.treeTrunkLength(tree) * tree.scale.x / count;
      const reflected = planetCoordinates(origin.x, origin.z).reflected ? -1 : 1;
      const dx = Math.cos(state.direction), dz = Math.sin(state.direction);
      tree.userData.groundTrunkLength = full.horizontal;
      const matrix = new THREE.Matrix4(), position = new THREE.Vector3();
      for (let i = 0; i < count; i++) {
        const along = full.horizontal * i / count;
        const start = frame.toPlanet({ x: dx * along, z: dz * along });
        const pose = timberGroundPose(start, state.direction, Math.max(0.25 * tree.scale.x, length - 0.07 * tree.scale.x),
          radius, (x, z) => this.heightAt(x, z));
        position.set(dx * (along + pose.horizontal / 2) / tree.scale.x,
          (pose.y + pose.axis.y * (length - 0.07 * tree.scale.x) / 2 - tree.position.y) / tree.scale.x,
          dz * reflected * (along + pose.horizontal / 2) / tree.scale.x);
        matrix.compose(position, pose.quaternion, new THREE.Vector3(1, 1, 1));
        logs.setMatrixAt(i, matrix);
      }
      logs.count = visible;
      logs.instanceMatrix.needsUpdate = true;
      logs.computeBoundingSphere();
    }
    tree.userData.harvestLogs = visible;
  }

  private cactus(x: number, y: number, z: number, seedX: number, seedZ: number) {
    const plant = new THREE.Group();
    plant.position.set(x, y, z);
    plant.scale.setScalar(0.75 + seededNoise(seedX, seedZ, this.seed) * 0.5);
    plant.rotation.y = seededNoise(seedX, seedZ, this.seed + 23) * Math.PI * 2;
    plant.userData.vegetationFamily = 'cactus';
    plant.add(this.cactusAssets.create(Math.floor(seededNoise(seedX, seedZ, this.seed + 17) * 3)));
    return plant;
  }

  waveAt(x: number, z: number) {
    return SEA_LEVEL + seaDisplacement(x, z, SEA_LEVEL - this.heightAt(x, z),
      this.waterTime.value, this.waterWind.value, this.waterStorm.value);
  }

  animate(time: number, wind: number, dt: number, weather: Weather = 'Clear') {
    this.waterWind.value = Math.max(0, Math.min(1.6, wind));
    this.waterStorm.value = THREE.MathUtils.damp(this.waterStorm.value, seaWeatherEnergy(weather), 0.9, dt);
    this.waterTime.value = (this.waterTime.value + dt * (0.65 + this.waterWind.value * 0.82)) % (Math.PI * 40);
    if (this.natureAssets) {
      this.natureAssets.wind.time.value = time * 0.001;
      this.natureAssets.wind.wind.value = this.waterWind.value;
    }
    const settled = new Set<string>();
    for (const [id, elapsed] of this.fallingTrees) {
      if (elapsed + dt >= 1.6) { this.fallingTrees.delete(id); settled.add(id); }
      else this.fallingTrees.set(id, elapsed + dt);
    }
    if (settled.size) this.collisionChunks.clear();
    for (const object of this.group.children) {
      if (object.userData.resource !== 'wood') continue;
      const id = object.userData.resourceId as string;
      const state = this.treeHarvest.get(id);
      if (this.fallingTrees.has(id) || settled.has(id)) {
        this.applyTreeHarvest(object);
      } else if ((!state || state.phase === 'standing') && !object.userData.natureAuthored) {
        object.rotation.z = Math.sin(time * 0.0012 + object.position.x * 0.2 + object.position.z * 0.1) * Math.min(0.025, wind * 0.015);
      }
    }
  }

  private baseHeight(x: number, z: number) {
    const point = planetCoordinates(x, z);
    if (this.earthTerrain) return this.earthTerrain.height(point.x, point.z, this.seed);
    const base = canonicalTerrainHeight(point, this.seed);
    if (!this.mountains) return base;
    return base + highlandUplift(point.x, point.z, this.mountains);
  }

  private surfaceBiome(x: number, z: number): Biome {
    if (this.earthTerrain) {
      const point = planetCoordinates(x, z);
      return this.atlasBiome(x, z, this.earthTerrain.height(point.x, point.z, this.seed));
    }
    if (this.mountains) {
      const point = planetCoordinates(x, z);
      const uplift = highlandUplift(point.x, point.z, this.mountains);
      if (uplift > 0) {
        const base = canonicalTerrainHeight(point, this.seed);
        const height = base + uplift + (this.terrainMod.get(coordinateKey(x, z)) ?? 0);
        if (height >= HIGHLAND_SNOW_LINE) return 'snow';
        if (height >= 8) return 'rock';
        if (height > 0.45 && base < 0.45) {
          return desertCoordinates(point, this.seed) ? 'desert' : 'grass';
        }
      }
    }
    return biomeAt(x, z, this.seed);
  }

  spawnPoint() { return this.earthSpawn ?? safeSpawn(this.seed); }

  biomeAt(x: number, z: number) { return this.surfaceBiome(x, z); }

  updateEarthHorizon(x: number, z: number, underwater: boolean, haze: THREE.Color, daylight: number, storm: boolean) {
    this.earthHorizon?.update(x, z, underwater, haze, daylight, storm);
  }

  atlasBiome(x: number, z: number, height: number): Biome {
    if (!this.earthTerrain) return this.surfaceBiome(x, z);
    if (height < SEA_LEVEL) return 'ocean';
    if (height < 0.45) return 'beach';
    const point = planetCoordinates(x, z);
    const latitude = Math.abs(point.z / PLANET_HEIGHT * 180);
    if (height >= earthSnowLine(latitude) || latitude > 72 || point.z < -PLANET_HEIGHT * 0.33) return 'snow';
    if (height >= earthSnowLine(latitude) * 0.67) return 'rock';
    if (desertCoordinates(point, this.seed)) return 'desert';
    return seededNoise(Math.floor(point.x / 5), Math.floor(point.z / 5), this.seed) > 0.48 ? 'forest' : 'grass';
  }

  private vertexHeight(x: number, z: number) {
    return this.baseHeight(x, z) + (this.terrainMod.get(coordinateKey(x, z)) ?? 0);
  }

  heightAt(x: number, z: number) {
    const x0 = Math.floor(x);
    const z0 = Math.floor(z);
    const dx = x - x0;
    const dz = z - z0;
    const a = this.vertexHeight(x0, z0);
    const b = this.vertexHeight(x0 + 1, z0);
    const c = this.vertexHeight(x0, z0 + 1);
    const d = this.vertexHeight(x0 + 1, z0 + 1);
    if (planetCoordinates(x0, z0 + 0.5).reflected) {
      return dx <= dz
        ? a + (c - a) * dz + (d - c) * dx
        : a + (b - a) * dx + (d - b) * dz;
    }
    // Match PlaneGeometry's (x + 1, z) to (x, z + 1) diagonal.
    return dx + dz <= 1
      ? a + (b - a) * dx + (c - a) * dz
      : d + (c - d) * (1 - dx) + (b - d) * (1 - dz);
  }

  dig(x: number, z: number) {
    const key = coordinateKey(Math.round(x), Math.round(z));
    const current = this.terrainMod.get(key) ?? 0;
    this.terrainMod.set(key, Math.max(-1.8, current - 0.35));
    this.refreshTerrain();
  }

  editTerrain(x: number, z: number, radius: number, operation: 'lower' | 'raise' | 'flatten' | 'smooth', targetHeight?: number) {
    const modifications: Array<{ key: string; previous: number; next: number }> = [];
    const px = Math.floor(x);
    const pz = Math.floor(z);
    const baseRadius = Math.max(1, Math.ceil(radius));
    for (let dz = -baseRadius; dz <= baseRadius; dz++) {
      for (let dx = -baseRadius; dx <= baseRadius; dx++) {
        if (Math.hypot(dx, dz) > radius) continue;
        const gx = px + dx;
        const gz = pz + dz;
        const key = coordinateKey(gx, gz);
        const previous = this.terrainMod.get(key) ?? 0;
        let next = previous;
        const edge = Math.max(0, 1 - Math.hypot(dx, dz) / (radius + 0.01));
        const original = this.baseHeight(gx, gz);
        if (operation === 'lower') next = previous - 0.28 * edge;
        if (operation === 'raise') next = previous + 0.28 * edge;
        if (operation === 'flatten' && targetHeight !== undefined) next = targetHeight - original;
        if (operation === 'smooth') {
          const average = [
            this.vertexHeight(gx - 1, gz),
            this.vertexHeight(gx + 1, gz),
            this.vertexHeight(gx, gz - 1),
            this.vertexHeight(gx, gz + 1),
            this.vertexHeight(gx, gz),
          ].reduce((sum, height) => sum + height, 0) / 5;
          next = previous + (average - original - previous) * 0.35 * edge;
        }
        next = THREE.MathUtils.clamp(next, -1.8, 8);
        if (Math.abs(next - previous) > 0.001) modifications.push({ key, previous, next });
      }
    }
    for (const change of modifications) this.terrainMod.set(change.key, change.next);
    this.refreshTerrain();
    return modifications.map(change => ({ key: change.key, previous: change.previous, next: change.next }));
  }

  undoTerrain(changes: Array<{ key: string; previous: number; next: number }>) {
    for (const change of changes) this.terrainMod.set(change.key, change.previous);
    this.refreshTerrain();
  }

  private refreshTerrain() {
    this.collisionChunks.clear();
    const matrix = new THREE.Matrix4();
    for (const chunk of this.chunks.values()) {
      const geometry = chunk.terrain.geometry;
      const pos = geometry.attributes.position;
      const waterDepth = chunk.water.geometry.getAttribute('waterDepth');
      for (let i = 0; i < pos.count; i++) {
        const x = chunk.x * CHUNK_SIZE + CHUNK_SIZE / 2 + chunk.terrainCoordinates[i * 2];
        const z = chunk.z * CHUNK_SIZE + CHUNK_SIZE / 2 + chunk.terrainCoordinates[i * 2 + 1];
        pos.setY(i, this.vertexHeight(x, z));
        waterDepth.setX(i, -0.08 - pos.getY(i));
      }
      pos.needsUpdate = true;
      waterDepth.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      this.colorChunk(chunk);
      for (const object of chunk.objects) {
        if (object.userData.resource || object.userData.depositId) {
          const position = this.resourceLocation(object);
          object.position.y = this.heightAt(position.x, position.z)
            + (object.userData.resource === 'stone' ? 0.12 : object.userData.harvestLogs ? object.scale.x * 0.2 : 0);
          if (object.userData.resource === 'wood') this.applyTreeHarvest(object);
        } else if (object instanceof THREE.InstancedMesh && object.userData.groundCover) {
          const coordinates = chunk.coverCoordinates.get(object);
          if (!coordinates) throw new Error('Missing ground-cover ownership coordinates');
          for (let i = 0; i < coordinates.length / 2; i++) {
            object.getMatrixAt(i, matrix);
            const x = chunk.x * CHUNK_SIZE + coordinates[i * 2];
            const z = chunk.z * CHUNK_SIZE + coordinates[i * 2 + 1];
            matrix.elements[13] = this.heightAt(x, z) + 0.13;
            object.setMatrixAt(i, matrix);
          }
          object.instanceMatrix.needsUpdate = true;
          computeFullCoverBounds(object);
        }
      }
      this.updateFloorCover(chunk);
    }
  }

  snapshot() { return Object.fromEntries(this.terrainMod); }

  restore(modifications: Record<string, number>) {
    this.terrainMod = new Map(Object.entries(modifications));
    this.refreshTerrain();
  }
}
