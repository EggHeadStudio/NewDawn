import { canAfford, spend, type Inventory } from './gameplay';

export interface ServiceStation {
  x: number;
  z: number;
  discovered: boolean;
  part: 'available' | 'carried' | 'installed';
  food: number;
  suppliesWater: number;
  water: number;
}

export const STATION_RADIUS = 3.5;
export const STATION_WATER = 8;
export const STATION_REPAIR_COST = { wood: 4, stone: 2 } as const;

export function findServiceSite(seed: number, spawn: { x: number; z: number },
  heightAt: (x: number, z: number) => number, blocked: (x: number, z: number) => boolean, maxRadius = 44,
  pathBlocked: (x: number, z: number, height: number) => boolean = () => false,
  coordinateLimit = 100) {
  const angleOffset = ((Math.sin(seed * 0.017) + 1) / 2) * Math.PI * 2;
  let reachable: Set<string> | undefined;
  const canReachEntrance = (x: number, z: number) => {
    if (!reachable) {
      reachable = new Set<string>();
      const step = 2;
      const limit = Math.ceil((maxRadius + 6) / step);
      const queue: Array<{ x: number; z: number; height: number }> = [{ x: 0, z: 0, height: heightAt(spawn.x, spawn.z) }];
      reachable.add('0,0');
      for (let i = 0; i < queue.length; i++) {
        const current = queue[i];
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = current.x + dx, nz = current.z + dz;
          const key = `${nx},${nz}`;
          if (Math.abs(nx) > limit || Math.abs(nz) > limit || reachable.has(key)) continue;
          const x = spawn.x + nx * step, z = spawn.z + nz * step;
          const height = heightAt(x, z);
          const middleX = spawn.x + (current.x + nx) * step / 2;
          const middleZ = spawn.z + (current.z + nz) * step / 2;
          const middleHeight = heightAt(middleX, middleZ);
          if (!Number.isFinite(height) || !Number.isFinite(middleHeight) || height <= 0.2 || middleHeight <= 0.2
            || Math.abs(middleHeight - current.height) > 0.7 || Math.abs(height - middleHeight) > 0.7
            || pathBlocked(middleX, middleZ, middleHeight) || pathBlocked(x, z, height)) continue;
          reachable.add(key);
          queue.push({ x: nx, z: nz, height });
        }
      }
    }
    const height = heightAt(x, z + 4);
    return !pathBlocked(x, z + 4, height)
      && reachable.has(`${Math.round((x - spawn.x) / 2)},${Math.round((z + 4 - spawn.z) / 2)}`);
  };
  for (const maximumSlope of [0.8, 1.35]) {
    for (const radius of [22, 26, 30, 34, 38, 18, 14, 24, 28, 32, 36, 40, 42, 44, 20, 16, 12, 46, 50, 54, 58, 62, 66, 68, 70, 72, 74, 76, 78, 80, 82, 84]) {
      if (radius > maxRadius) continue;
      for (let index = 0; index < 64; index++) {
        const angle = angleOffset + index * Math.PI * 2 / 64;
        const x = Math.round(spawn.x + Math.cos(angle) * radius);
        const z = Math.round(spawn.z + Math.sin(angle) * radius);
        if (Math.abs(x) > coordinateLimit || Math.abs(z) > coordinateLimit) continue;
        const offsets = [-2.4, -1.2, 0, 1.2, 2.4];
        const samples = offsets.flatMap(dx => offsets.map(dz => heightAt(x + dx, z + dz)));
        if (samples.some(height => !Number.isFinite(height))
          || Math.min(...samples) <= 0.45 || Math.max(...samples) - Math.min(...samples) > maximumSlope) continue;
        const entrance = heightAt(x, z + 4);
        if (!Number.isFinite(entrance) || entrance <= 0.45 || Math.abs(entrance - samples[14]) > 1) continue;
        if (!blocked(x, z) && canReachEntrance(x, z)) return { x, z };
      }
    }
  }
  return undefined;
}

export function createServiceStation(site: { x: number; z: number }): ServiceStation {
  return { ...site, discovered: false, part: 'available', food: 2, suppliesWater: 2, water: STATION_WATER };
}

export function isServiceStation(value: unknown, coordinateLimit = 100): value is ServiceStation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const state = value as Record<string, unknown>;
  const count = (key: string, max: number) => typeof state[key] === 'number'
    && Number.isInteger(state[key]) && (state[key] as number) >= 0 && (state[key] as number) <= max;
  return typeof state.x === 'number' && Number.isFinite(state.x) && Math.abs(state.x) <= coordinateLimit
    && typeof state.z === 'number' && Number.isFinite(state.z) && Math.abs(state.z) <= coordinateLimit
    && typeof state.discovered === 'boolean'
    && (state.part === 'available' || state.part === 'carried' || state.part === 'installed')
    && count('food', 2) && count('suppliesWater', 2) && count('water', STATION_WATER)
    && (state.part === 'installed' || state.water === STATION_WATER);
}

export function takeStationPart(station: ServiceStation, room: number): 'taken' | 'full' | 'empty' {
  if (station.part !== 'available') return 'empty';
  if (room < 1) return 'full';
  station.part = 'carried';
  return 'taken';
}

export function takeStationSupply(station: ServiceStation, inventory: Inventory, kind: 'food' | 'suppliesWater' | 'water',
  room: number): 'taken' | 'full' | 'empty' | 'broken' {
  if (kind === 'water' && station.part !== 'installed') return 'broken';
  if (station[kind] < 1) return 'empty';
  if (room < 1) return 'full';
  station[kind]--;
  inventory[kind === 'food' ? 'food' : 'water']++;
  return 'taken';
}

export function repairStation(station: ServiceStation, inventory: Inventory): 'repaired' | 'part' | 'materials' | 'done' {
  if (station.part === 'installed') return 'done';
  if (station.part !== 'carried') return 'part';
  if (!canAfford(inventory, STATION_REPAIR_COST)) return 'materials';
  spend(inventory, STATION_REPAIR_COST);
  station.part = 'installed';
  return 'repaired';
}
