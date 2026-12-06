import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial } from 'three';
import { EARTH_RADIUS_METERS } from '../../geography';
import { PLANET_HEIGHT, planetCoordinates } from '../../planet';
import type { EarthTerrain } from './earth';
import { SEA_LEVEL } from './sea-surface';

const distances = [48, 96, 192, 384, 768, 1500, 3000, 6000, 10000, 16000, 25000];
const slices = 96;
export const EARTH_VIEW_DISTANCE = 32000;

export class EarthHorizon {
  private readonly vertex = new Float32Array(distances.length * slices * 3);
  private readonly colors = new Float32Array(this.vertex.length);
  private readonly altitude = new Float32Array(distances.length * slices);
  private readonly geometry = new BufferGeometry();
  private readonly material = new MeshBasicMaterial({ fog: false, side: DoubleSide, vertexColors: true });
  readonly mesh = new Mesh(this.geometry, this.material);
  private readonly ground = new Color('#697d79');
  private readonly snow = new Color('#bacccc');
  private readonly tint = new Color();
  private x = Infinity;
  private z = Infinity;

  constructor(private readonly earth: EarthTerrain, private readonly seed: number) {
    this.geometry.setAttribute('position', new BufferAttribute(this.vertex, 3));
    this.geometry.setAttribute('color', new BufferAttribute(this.colors, 3));
    const indices: number[] = [];
    for (let row = 0; row < distances.length - 1; row++) for (let i = 0; i < slices; i++) {
      const a = row * slices + i, b = row * slices + (i + 1) % slices;
      indices.push(a, b, a + slices, b, b + slices, a + slices);
    }
    this.geometry.setIndex(indices);
    this.mesh.name = 'earth-terrain-horizon';
  }

  update(x: number, z: number, water: boolean, haze: Color, daylight: number, storm: boolean) {
    this.mesh.visible = !water;
    if (water) return;
    if (Math.hypot(x - this.x, z - this.z) >= 16) {
      this.x = x; this.z = z;
      this.mesh.position.set(x, 0, z);
      const eastScale = Math.cos(planetCoordinates(x, z).z / PLANET_HEIGHT * Math.PI);
      for (const [row, distance] of distances.entries()) for (let i = 0; i < slices; i++) {
        const rad = i * Math.PI * 2 / slices;
        const dx = Math.cos(rad) * distance, dz = Math.sin(rad) * distance;
        const point = planetCoordinates(x + dx, z + dz);
        const height = this.earth.height(point.x, point.z, this.seed);
        const index = row * slices + i;
        this.altitude[index] = height;
        const effectiveDistance = Math.hypot(dx * eastScale, dz);
        this.vertex.set([dx, Math.max(SEA_LEVEL - 1, height) - effectiveDistance ** 2 / (2 * EARTH_RADIUS_METERS)
          - (row === 0 ? 0.7 : 0.15), dz], index * 3);
      }
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.computeBoundingSphere();
    }
    for (const [row, distance] of distances.entries()) for (let i = 0; i < slices; i++) {
      const index = row * slices + i;
      const height = this.altitude[index];
      const exposure = distanceHaze[row] * (storm ? 0.25 : 1) * (0.1 + daylight * 0.9);
      const material = height > 3200 ? this.snow : this.ground;
      this.tint.copy(haze).lerp(material, exposure * (height < SEA_LEVEL ? 0.2 : 1));
      this.tint.toArray(this.colors, index * 3);
    }
    this.geometry.attributes.color.needsUpdate = true;
  }
}

const distanceHaze = distances.map(distance => 0.65 * Math.exp(-distance / 15500));
