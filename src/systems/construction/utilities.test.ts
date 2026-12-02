import { Group, Mesh, PointLight } from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PowerNode } from '../../power';
import type { SmeltingJob } from '../../smelting';
import { emptyStock, type ResourceStock } from '../../storage';
import { refreshStorageVisual } from '../storage/visual';
import { createBuildingUtilities } from './utilities';

vi.mock('../storage/visual', () => ({ refreshStorageVisual: vi.fn() }));

type Building = PowerNode & { smelting?: SmeltingJob; contents?: ResourceStock };

function node(kind: Building['kind'], x = 0): Building {
  return { kind, x, z: 0, charge: 0, powered: false };
}

function fixture(buildingRecords: Building[], buildings = buildingRecords.map(() => new Group())) {
  const deps = {
    buildings, buildingRecords, ingots: { iron: 0, copper: 0, glass: 0 },
    updateResources: vi.fn(), updateObjective: vi.fn(), toast: vi.fn(),
    saveGame: vi.fn().mockResolvedValue(true),
  };
  return { deps, utilities: createBuildingUtilities(deps) };
}

beforeEach(() => vi.clearAllMocks());

describe('building utilities', () => {
  it('completes smelting once and performs resource, notification and save effects in order', () => {
    const first = node('smelter');
    const second = node('smelter');
    first.smelting = { ore: 'ironOre', remaining: 0.1 };
    second.smelting = { ore: 'sand', remaining: 0.3 };
    const { deps, utilities } = fixture([first, second]);
    const effects: string[] = [];
    deps.updateResources.mockImplementation(() => effects.push(`resources:${deps.ingots.iron}:${first.smelting}`));
    deps.toast.mockImplementation(message => effects.push(message));
    deps.saveGame.mockImplementation(async notify => { effects.push(`save:${notify}`); return true; });

    utilities.updateSmelting(0.2);
    expect(deps.ingots).toEqual({ iron: 1, copper: 0, glass: 0 });
    expect(first.smelting).toBeUndefined();
    expect(second.smelting?.remaining).toBeCloseTo(0.1);
    expect(effects).toEqual(['resources:1:undefined', 'Smelting complete', 'save:false']);
    utilities.updateSmelting(0.2);
    expect(deps.ingots).toEqual({ iron: 1, copper: 0, glass: 1 });
    expect(deps.saveGame).toHaveBeenCalledTimes(2);
  });

  it('refreshes only storage at the original cadence and immediately after reset', () => {
    const storage = node('storage');
    storage.contents = emptyStock();
    const { deps, utilities } = fixture([storage, node('lamp')]);
    utilities.updateStorageVisuals(0.1);
    expect(refreshStorageVisual).toHaveBeenCalledExactlyOnceWith(deps.buildings[0], storage.contents);
    utilities.updateStorageVisuals(0.2);
    expect(refreshStorageVisual).toHaveBeenCalledTimes(1);
    utilities.reset();
    utilities.updateStorageVisuals(0.1);
    expect(refreshStorageVisual).toHaveBeenCalledTimes(2);
  });

  it('updates turbine motion, power transitions and smelter embers', () => {
    const turbine = node('turbine', 0);
    const generator = node('generator', 1);
    const lamp = node('lamp', 2);
    const smelter = node('smelter', 3);
    smelter.smelting = { ore: 'ironOre', remaining: 1 };
    const { deps, utilities } = fixture([turbine, generator, lamp, smelter]);
    const blades = new Group();
    const light = new PointLight();
    const embers = new Mesh();
    deps.buildings[0].userData = { building: 'turbine', blades };
    deps.buildings[2].userData.light = light;
    deps.buildings[3].userData.embers = embers;

    utilities.rotateTurbines(0.5);
    utilities.updatePower(1, 0.5);
    expect(blades.rotation.z).toBeCloseTo(0.45);
    expect(lamp.powered).toBe(true);
    expect(light.intensity).toBe(8);
    expect(embers.visible).toBe(true);
    expect(deps.updateObjective).toHaveBeenCalledTimes(1);
    delete smelter.smelting;
    utilities.updatePower(0, 0.5);
    expect(lamp.powered).toBe(false);
    expect(light.intensity).toBe(0);
    expect(embers.visible).toBe(false);
    expect(deps.updateObjective).toHaveBeenCalledTimes(2);
  });
});
