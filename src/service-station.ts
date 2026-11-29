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
  heightAt: (x: number, z: number) => number, blocked: (x: number, z: number) => boolean, maxRadius = 44) {
  const angleOffset = ((Math.sin(seed * 0.017) + 1) / 2) * Math.PI * 2;
  for (const maximumSlope of [0.8, 1.35]) {
    for (const radius of [22, 26, 30, 34, 38, 18, 14, 24, 28, 32, 36, 40, 42, 44, 20, 16, 12, 46, 50, 54, 58, 62, 66]) {
      if (radius > maxRadius) continue;
      for (let index = 0; index < 64; index++) {
        const angle = angleOffset + index * Math.PI * 2 / 64;
        const x = Math.round(spawn.x + Math.cos(angle) * radius);
        const z = Math.round(spawn.z + Math.sin(angle) * radius);
        const samples = [-2.4, 0, 2.4].flatMap(dx => [-2.4, 0, 2.4].map(dz => heightAt(x + dx, z + dz)));
        if (Math.min(...samples) <= 0.45 || Math.max(...samples) - Math.min(...samples) > maximumSlope) continue;
        if (!blocked(x, z)) return { x, z };
      }
    }
  }
  return undefined;
}

export function createServiceStation(site: { x: number; z: number }): ServiceStation {
  return { ...site, discovered: false, part: 'available', food: 2, suppliesWater: 2, water: STATION_WATER };
}

export function isServiceStation(value: unknown): value is ServiceStation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const state = value as Record<string, unknown>;
  const count = (key: string, max: number) => typeof state[key] === 'number'
    && Number.isInteger(state[key]) && (state[key] as number) >= 0 && (state[key] as number) <= max;
  return typeof state.x === 'number' && Number.isFinite(state.x) && Math.abs(state.x) <= 100
    && typeof state.z === 'number' && Number.isFinite(state.z) && Math.abs(state.z) <= 100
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
