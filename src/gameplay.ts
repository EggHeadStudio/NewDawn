export type Resource = 'wood' | 'stone' | 'food' | 'water';
export type Inventory = Record<Resource, number>;
export type BuildingKind = 'shelter' | 'storage' | 'lamp' | 'generator' | 'turbine' | 'battery' | 'cable' | 'smelter' | 'torchpost' | 'campfire';
export const isFireFixtureKind = (kind: string): kind is 'torchpost' | 'campfire' => kind === 'torchpost' || kind === 'campfire';
export const CAMPFIRE_RADIUS = 0.55;
export const CAMPFIRE_HEIGHT = 0.25;
export type Cost = Partial<Inventory>;
export type Tool = 'axe' | 'pickaxe';
export type HandTool = 'fists' | 'stick' | 'axe' | 'stones' | 'saw' | 'pickaxe';

export function canEquipTool(tool: HandTool, tools: readonly Tool[]): boolean {
  return tool !== 'axe' && tool !== 'pickaxe' || tools.includes(tool);
}

export const toolCosts: Record<Tool, Cost> = {
  axe: { wood: 3, stone: 2 },
  pickaxe: { wood: 2, stone: 3 },
};

export function craftTool(inventory: Inventory, tools: Tool[], tool: Tool) {
  if (tools.includes(tool) || !spend(inventory, toolCosts[tool])) return false;
  tools.push(tool);
  return true;
}

export const buildingCosts: Record<BuildingKind, Cost> = {
  shelter: { wood: 8, stone: 4 },
  storage: { wood: 6 },
  lamp: { stone: 2, wood: 2 },
  generator: { wood: 4, stone: 6 },
  turbine: { wood: 10, stone: 3 },
  battery: { wood: 3, stone: 4 },
  cable: { wood: 1, stone: 1 },
  smelter: { wood: 6, stone: 8 },
  torchpost: { wood: 3 },
  campfire: { wood: 3, stone: 4 },
};

export function canAfford(inventory: Inventory, cost: Cost) {
  return (Object.keys(cost) as Resource[]).every(resource => inventory[resource] >= (cost[resource] ?? 0));
}

export function spend(inventory: Inventory, cost: Cost) {
  if (!canAfford(inventory, cost)) return false;
  for (const resource of Object.keys(cost) as Resource[]) inventory[resource] -= cost[resource] ?? 0;
  return true;
}

export interface Position { x: number; z: number }
export interface BuildingPosition extends Position { kind: BuildingKind }

export function buildingRadius(kind: BuildingKind) {
  return kind === 'shelter' ? 2.55 : kind === 'storage' ? 1.75
    : kind === 'campfire' ? CAMPFIRE_RADIUS
    : kind === 'lamp' || kind === 'cable' || kind === 'torchpost' ? 0.4 : kind === 'battery' ? 0.7 : kind === 'generator' || kind === 'smelter' ? 1.1 : 0.9;
}

export function placementProblem(position: Position, kind: BuildingKind, height: number, buildings: BuildingPosition[], player: Position) {
  const radius = buildingRadius(kind);
  if (height <= 0.15) return 'Choose dry ground';
  if (Math.hypot(position.x - player.x, position.z - player.z) <= radius + 0.5) return 'Move away from the player';
  if (buildings.some(other => Math.hypot(position.x - other.x, position.z - other.z) < radius + buildingRadius(other.kind) + 0.25)) return 'Too close to another building';
  return null;
}

export function canPlace(position: Position, kind: BuildingKind, height: number, buildings: BuildingPosition[], player: Position) {
  return placementProblem(position, kind, height, buildings, player) === null;
}

export function isNight(minutes: number) {
  return minutes < 360 || minutes >= 1200;
}

export function daylightAt(minutes: number) {
  return Math.max(0.08, Math.sin((minutes - 360) / 720 * Math.PI));
}
