import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createServiceStation, findServiceSite, isServiceStation, repairStation, takeStationPart, takeStationSupply } from './service-station';
import { createServiceStationModel, disposeServiceStationModel, installStationGrowth, serviceStationWall } from './service-station-render';
import { safeSpawn, World } from './world';

describe('service station', () => {
  it('finds an unobstructed site in the default procedural world', () => {
    for (const radius of [1, 2]) {
      const world = new World(1847, radius);
      const spawn = safeSpawn(1847)!;
      world.setRenderDistance(2);
      world.updateChunks(spawn.x, spawn.z, true);
      const size = world.size;
      const cx = Math.floor(spawn.x / size);
      const cz = Math.floor(spawn.z / size);
      const margin = 4.5;
      const site = findServiceSite(1847, spawn, (x, z) => world.heightAt(x, z), (x, z) =>
        x - margin < (cx - 2) * size || x + margin >= (cx + 3) * size
        || z - margin < (cz - 2) * size || z + margin >= (cz + 3) * size
        || Boolean(world.findNearest(x, z, 3.5) || world.findNearestDeposit(x, z, 3.5)));
      world.dispose();
      expect(site, `render distance ${radius}`).toBeDefined();
    }
  });

  it.each([...Array(20).keys(), 42, 123, 999, 2025, 9999, 65535])('finds a site in procedural seed %i', seed => {
    const spawn = safeSpawn(seed);
    expect(spawn).not.toBeNull();
    const world = new World(seed, 2);
    world.updateChunks(spawn!.x, spawn!.z, true);
    const size = world.size;
    const cx = Math.floor(spawn!.x / size);
    const cz = Math.floor(spawn!.z / size);
    const search = (radius: number, maximum: number) =>
      findServiceSite(seed, spawn!, (x, z) => world.heightAt(x, z), (x, z) =>
        x - 4.5 < (cx - radius) * size || x + 4.5 >= (cx + radius + 1) * size
        || z - 4.5 < (cz - radius) * size || z + 4.5 >= (cz + radius + 1) * size
        || Boolean(world.findNearest(x, z, 3.5) || world.findNearestDeposit(x, z, 3.5)), maximum);
    let site = search(2, 44);
    if (!site) {
      world.setRenderDistance(3);
      world.updateChunks(spawn!.x, spawn!.z, true);
      site = search(3, 66);
    }
    world.dispose();
    expect(site).toBeDefined();
  });
  it('chooses a stable dry unoccupied site', () => {
    const terrain = (x: number) => x < 0 ? -1 : 2;
    const blocked = (x: number, z: number) => Math.hypot(x - 15, z) < 10;
    const site = findServiceSite(1847, { x: 0, z: 0 }, terrain, blocked);
    expect(site).toBeDefined();
    expect(site!.x).toBeGreaterThan(2.4);
    expect(blocked(site!.x, site!.z)).toBe(false);
    expect(findServiceSite(1847, { x: 0, z: 0 }, terrain, blocked)).toEqual(site);
    expect(findServiceSite(1847, { x: 0, z: 0 }, () => -1, () => false)).toBeUndefined();
  });

  it('searches farther when the nearer area is occupied without exceeding save bounds', () => {
    const spawn = { x: 0, z: 0 };
    const blocked = (x: number, z: number) => Math.hypot(x, z) < 67;
    expect(findServiceSite(1847, spawn, () => 2, blocked, 66)).toBeUndefined();
    const site = findServiceSite(1847, spawn, () => 2, blocked, 84);
    expect(site).toBeDefined();
    expect(Math.hypot(site!.x, site!.z)).toBeGreaterThanOrEqual(67);
    expect(isServiceStation(createServiceStation(site!))).toBe(true);
    expect(findServiceSite(1847, spawn, () => 2, blocked, 84)).toEqual(site);
  });

  it('rejects dry sites isolated from spawn by water or a cliff', () => {
    const spawn = { x: 0, z: 0 };
    const blocked = (x: number, z: number) => Math.hypot(x, z) < 18;
    for (const barrier of [-1, 10]) {
      const terrain = (x: number, z: number) => {
        const radius = Math.hypot(x, z);
        return radius >= 8 && radius <= 14 ? barrier : 2;
      };
      expect(findServiceSite(1847, spawn, terrain, blocked, 44)).toBeUndefined();
    }
  });

  it('rejects water between the original footprint sample points', () => {
    const terrain = (x: number) => {
      const fraction = Math.abs(x - Math.round(x));
      return fraction > 0.19 && fraction < 0.21 ? -1 : 2;
    };
    expect(findServiceSite(1847, { x: 0, z: 0 }, terrain, () => false, 44)).toBeUndefined();
  });

  it('rejects terrain routes enclosed by saved obstacles', () => {
    const blockedSite = (x: number, z: number) => Math.hypot(x, z) < 18;
    const enclosed = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) >= 8
      && Math.max(Math.abs(x), Math.abs(z)) <= 10;
    expect(findServiceSite(1847, { x: 0, z: 0 }, () => 2, blockedSite, 44, enclosed)).toBeUndefined();
  });

  it('conserves a unique part and finite supplies through full-pack attempts and repair', () => {
    const station = createServiceStation({ x: 12, z: 10 });
    const stock = { wood: 4, stone: 2, food: 0, water: 0 };
    expect(takeStationPart(station, 0)).toBe('full');
    expect(takeStationSupply(station, stock, 'food', 0)).toBe('full');
    expect(station.food).toBe(2);
    expect(takeStationSupply(station, stock, 'water', 10)).toBe('broken');
    expect(takeStationPart(station, 1)).toBe('taken');
    expect(takeStationPart(station, 1)).toBe('empty');
    const reloaded = JSON.parse(JSON.stringify(station));
    expect(isServiceStation(reloaded)).toBe(true);
    expect(repairStation(reloaded, { ...stock, wood: 3 })).toBe('materials');
    expect(repairStation(reloaded, stock)).toBe('repaired');
    expect(stock).toEqual({ wood: 0, stone: 0, food: 0, water: 0 });
    expect(repairStation(reloaded, stock)).toBe('done');
    for (let i = 0; i < 8; i++) expect(takeStationSupply(reloaded, stock, 'water', 1)).toBe('taken');
    expect(takeStationSupply(reloaded, stock, 'water', 1)).toBe('empty');
    expect(stock.water).toBe(8);
    expect(isServiceStation(JSON.parse(JSON.stringify(reloaded)))).toBe(true);
    expect(isServiceStation({ ...reloaded, part: 'carried' })).toBe(false);
  });

  it('leaves the front doorway open while blocking the intact walls', () => {
    const center = { x: 10, z: 15 };
    expect(serviceStationWall(10, 17.35, center)).toBe(false);
    expect(serviceStationWall(11.6, 17.35, center)).toBe(true);
    expect(serviceStationWall(12.2, 15, center)).toBe(true);
    expect(serviceStationWall(10, 12.65, center)).toBe(true);
    expect(serviceStationWall(11.0, 15, center, 1)).toBe(true);
    expect(serviceStationWall(10, 17.35, center, 1)).toBe(true);
  });

  it('batches the station geometry by material for bounded rendering', () => {
    const model = createServiceStationModel();
    expect(model.children.length).toBeLessThanOrEqual(13);
    expect(model.userData.stationWalls.front).toHaveLength(2);
    const foliage = model.children.find(object => object instanceof THREE.Mesh
      && object.material instanceof THREE.MeshStandardMaterial
      && object.material.color.equals(new THREE.Color('#536f43')));
    if (!(foliage instanceof THREE.Mesh)) throw new Error('Station foliage batch is missing');
    expect(foliage.geometry.getAttribute('position').count).toBeLessThanOrEqual(800);
    disposeServiceStationModel(model);
  });

  it.each([false, true])('disposes the loaded cabinet even when the station is disposed first: %s', disposedFirst => {
    const callbacks: Array<(gltf: GLTF) => void> = [];
    vi.stubGlobal('document', {});
    const textureLoader = vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture());
    const modelLoader = vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation((_url, onLoad) => {
      if (onLoad) callbacks.push(onLoad);
    });
    try {
      const model = createServiceStationModel();
      expect(callbacks).toHaveLength(1);
      const texture = new THREE.Texture();
      const material = new THREE.MeshStandardMaterial({ map: texture });
      const geometry = new THREE.BoxGeometry();
      const disposeTexture = vi.spyOn(texture, 'dispose');
      const disposeMaterial = vi.spyOn(material, 'dispose');
      const disposeGeometry = vi.spyOn(geometry, 'dispose');
      const scene = new THREE.Group();
      scene.add(new THREE.Mesh(geometry, material));
      if (disposedFirst) disposeServiceStationModel(model);
      callbacks[0]({ scene } as GLTF);
      expect(Boolean(model.getObjectByName('station-utility-box'))).toBe(!disposedFirst);
      if (!disposedFirst) disposeServiceStationModel(model);
      expect(disposeTexture).toHaveBeenCalledOnce();
      expect(disposeMaterial).toHaveBeenCalledOnce();
      expect(disposeGeometry).toHaveBeenCalledOnce();
    } finally {
      textureLoader.mockRestore();
      modelLoader.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('grounds local foliage around the building without obstructing its doorway', () => {
    const model = createServiceStationModel();
    const terrain = (x: number, z: number) => 0.1 * x + 0.05 * z;
    for (const kind of ['fern', 'shrub'] as const) {
      installStationGrowth(model, kind, {
        geometry: new THREE.PlaneGeometry(0.5, 0.5),
        material: new THREE.MeshStandardMaterial(),
      }, terrain);
      const mesh = model.getObjectByName(`station-${kind}`) as THREE.InstancedMesh;
      const matrix = new THREE.Matrix4();
      const position = new THREE.Vector3();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        position.setFromMatrixPosition(matrix);
        expect(position.y).toBeCloseTo(terrain(position.x, position.z));
        expect(position.z < 1.5 || Math.abs(position.x) > 1.5).toBe(true);
      }
    }
    disposeServiceStationModel(model);
  });
});
