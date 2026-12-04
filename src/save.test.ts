import { describe, expect, it } from 'vitest';
import { isSaveData, toolsFromSave } from './save';
import { defaultAppearance } from './appearance';
import { emptyMinerals } from './economy';
import { PLANET_WIDTH, planetPositionToGeographic } from './planet';
import { emptyStock, PACK_CAPACITY, STORAGE_CAPACITY } from './storage';
import { EXTRA_WORKERS, newAdditionalWorker, newAutonomousNpc, newSecondSurvivor, newWanderer } from './systems/npc/workers';
import { createWandererFixture } from './systems/aliens/wanderers';

function oldSave() {
  return {
    version: 1, seed: 1847, outfit: 'ember',
    player: { x: 0, z: 5 }, npc: { x: -4, z: 2 }, vehicle: { x: 8, z: 4 },
    resources: { wood: 3, stone: 2, food: 3, water: 3 },
    buildings: [{ kind: 'storage', x: 4, z: 4, y: 1, rotation: 0 }],
    terrain: { '0,0': -0.35 }, calendar: { minute: 360, day: 1 },
  };
}

describe('saved worlds', () => {
  it('restores a rider only on an existing, bounded boat deck', () => {
    const boat = { x: 87, z: -65, yaw: Math.PI / 2, shore: { x: 108, z: -55 } };
    const deck = { slot: 0, side: 0.39, along: -1.3 };
    const save = { ...oldSave(), outboardBoats: [boat], boatDeck: deck };
    expect(isSaveData(JSON.parse(JSON.stringify(save)))).toBe(true);
    expect(isSaveData({ ...save, outboardBoats: [] })).toBe(false);
    expect(isSaveData({ ...save, boatDeck: { ...deck, side: 1.4 } })).toBe(false);
    expect(isSaveData({ ...save, boatDeck: { ...deck, along: -3 } })).toBe(false);
    expect(isSaveData({ ...save, outboardBoats: [{ ...boat, shore: { x: Infinity, z: 0 } }] })).toBe(false);
  });

  it('accepts a bounded spare rover fleet without changing legacy saves', () => {
    const rover = { x: 97, y: 1.8, z: -13, yaw: Math.PI / 2 };
    expect(isSaveData(oldSave())).toBe(true);
    expect(isSaveData({ ...oldSave(), parkedRovers: [rover] })).toBe(true);
    expect(isSaveData({ ...oldSave(), parkedRovers: [rover, { ...rover, x: rover.x + PLANET_WIDTH }] })).toBe(false);
    expect(isSaveData({ ...oldSave(), parkedRovers: [{ ...rover, y: Infinity }] })).toBe(false);
    expect(isSaveData({ ...oldSave(), parkedRovers: Array.from({ length: 1025 }, (_, z) => ({ ...rover, z })) })).toBe(false);
  });

  it('distinguishes an active grass fire from previously burnt ground', () => {
    const active = { id: 'grass:2,-1', ticks: 2 };
    const burnt = 'grass:1,-1';
    const save = { ...oldSave(), brushFires: [active], burntGrass: [burnt] };
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData({ ...save, burntGrass: [burnt, active.id] })).toBe(false);
    expect(isSaveData({ ...save, burntGrass: [burnt, burnt] })).toBe(false);
    expect(isSaveData({ ...save, burntGrass: ['grass:99999999,0'] })).toBe(false);
    expect(isSaveData({ ...save, burntGrass: ['2,-1'] })).toBe(false);
  });

  it('round-trips optional night wanderers but rejects corrupt or cross-world state', () => {
    const nightWanderers = createWandererFixture({ seed: 1847, kind: 'tall-tusked', position: { x: 4, z: 5 }, heading: 0 });
    expect(isSaveData(JSON.parse(JSON.stringify({ ...oldSave(), nightWanderers })))).toBe(true);
    expect(isSaveData({ ...oldSave(), nightWanderers: { ...nightWanderers, seed: 123 } })).toBe(false);
    expect(isSaveData({ ...oldSave(), nightWanderers: { ...nightWanderers, creatures: [null] } })).toBe(false);
  });
  it('round-trips optional finite bodies and rejects duplicated carry state without changing old saves', () => {
    const body = { id: 'body:1', kind: 'alien', age: 500, x: 0, y: 0, z: 1, yaw: 0, carried: true };
    expect(isSaveData(oldSave())).toBe(true);
    expect(isSaveData(JSON.parse(JSON.stringify({ ...oldSave(), bodies: [body] })))).toBe(true);
    expect(isSaveData({ ...oldSave(), bodies: [body, { ...body, id: 'body:2' }] })).toBe(false);
    expect(isSaveData({ ...oldSave(), bodies: [{ ...body, age: Infinity }] })).toBe(false);
  });
  it('preserves bounded community governance without changing legacy saves', () => {
    const policy = { anchor: 'home-floor', residentLimit: 12, followerLimit: 3, radius: 50,
      proposal: { rule: 'radius', value: 60, day: 2, electorate: ['player', 'aino'], yes: ['player'], no: [] } };
    expect(isSaveData(oldSave())).toBe(true);
    expect(isSaveData(JSON.parse(JSON.stringify({ ...oldSave(), communities: { policies: [policy] } })))).toBe(true);
    expect(isSaveData({ ...oldSave(), communities: { policies: [{ ...policy, followerLimit: -1 }] } })).toBe(false);
    expect(isSaveData({ ...oldSave(), communities: { policies: [policy, policy] } })).toBe(false);
  });
  it('accepts a saved survivor who was fleeing without changing legacy saves', () => {
    const save = oldSave();
    expect(isSaveData(save)).toBe(true);
    const worker = { ...newAutonomousNpc(save.seed, 2, 3), health: 20, activity: 'fleeing' };
    expect(isSaveData(JSON.parse(JSON.stringify({ ...save, autonomousNpc: worker })))).toBe(true);
  });

  it('round-trips a replacement without losing the dead person or allowing duplicate lineage', () => {
    const parent = { ...newAutonomousNpc(1847, 2, 3), health: 0, carrying: 2 as const,
      replacement: { remaining: 0, successor: 'wanderer-1' as const } };
    const successor = newWanderer(1847, 1, 'aino', 4, 5);
    const save = { ...oldSave(), autonomousNpc: parent, additionalWorkers: [successor] };
    expect(isSaveData(JSON.parse(JSON.stringify(save)))).toBe(true);
    expect(isSaveData({ ...save, additionalWorkers: [] })).toBe(false);
    expect(isSaveData({ ...save, additionalWorkers: [{ ...successor, replacementOf: 'leena' }] })).toBe(false);
    expect(isSaveData({ ...save, additionalWorkers: [successor, successor] })).toBe(false);
    expect(isSaveData({ ...save, autonomousNpc: { ...parent, health: 100 } })).toBe(false);
    expect(isSaveData({ ...save, additionalWorkers: [{ ...successor, inventory: { food: 1 } }] })).toBe(true);
    expect(isSaveData({ ...save, additionalWorkers: [{ ...successor, inventory: { food: -1 } }] })).toBe(false);
    expect(isSaveData(JSON.parse(JSON.stringify({ ...save,
      additionalWorkers: [{ ...successor, inventory: { food: 1, water: 2 } }] })))).toBe(true);
    expect(isSaveData({ ...save, additionalWorkers: [{ ...successor, inventory: { food: 1, water: 3 } }] })).toBe(false);
  });
  it('accepts legacy saves and bounded additional people without duplicate IDs', () => {
    const save = oldSave();
    const worker = newAdditionalWorker(save.seed, EXTRA_WORKERS[0], 4, 5);
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData(JSON.parse(JSON.stringify({ ...save, additionalWorkers: [worker] })))).toBe(true);
    expect(isSaveData({ ...save, additionalWorkers: [worker, worker] })).toBe(false);
    expect(isSaveData({ ...save, additionalWorkers: [{ ...worker, health: -1 }] })).toBe(false);
    expect(isSaveData({ ...save, additionalWorkers: [worker], pendingAdditionalWorkers: ['kaisa'] })).toBe(true);
    expect(isSaveData({ ...save, additionalWorkers: [worker], pendingAdditionalWorkers: ['sini'] })).toBe(false);
    expect(isSaveData({ ...save, additionalWorkers: [], pendingAdditionalWorkers: ['kaisa', 'kaisa'] })).toBe(false);
    expect(isSaveData({ ...save, pendingAdditionalWorkers: ['kaisa'] })).toBe(false);
    expect(isSaveData({ ...save, additionalWorkers: [], pendingAdditionalWorkers: ['unknown'] })).toBe(false);
  });
  it('round-trips the scaled founders and their pending migration without losing lineages', () => {
    const base = oldSave();
    const people = EXTRA_WORKERS.map((definition, index) => newAdditionalWorker(base.seed, definition, index, 3));
    const dead = { ...people[2], health: 0, carrying: 2 as const,
      replacement: { remaining: 0, successor: 'wanderer-1' as const } };
    const successor = newWanderer(base.seed, 1, dead.id, 9, 9);
    const save = { ...base, additionalWorkers: [people[0], dead, successor],
      pendingAdditionalWorkers: ['kaisa', 'aava'], expandedPopulation: true };
    expect(isSaveData(JSON.parse(JSON.stringify(save)))).toBe(true);
    expect(isSaveData({ ...save, additionalWorkers: [...save.additionalWorkers, successor] })).toBe(false);
    expect(isSaveData({ ...save, pendingAdditionalWorkers: ['elias'] })).toBe(false);
    expect(isSaveData({ ...save, pendingAdditionalWorkers: ['aava', 'aava'] })).toBe(false);
    expect(isSaveData({ ...save, expandedPopulation: false })).toBe(false);
    expect(isSaveData({ ...save, pendingAdditionalWorkers: undefined })).toBe(false);
    expect(isSaveData({ ...save, additionalWorkers: [people[0], successor] })).toBe(false);
  });
  it('round-trips bounded lower and higher structure levels and pending roofs', () => {
    const base = { ...oldSave(), version: 13, appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 0, y: 1, z: 5 }, treeHarvest: {}, depleted: [],
      minerals: emptyMinerals(), mining: {}, ingots: { iron: 0, copper: 0, glass: 0 }, ironPickaxe: false,
      planetPositions: { player: planetPositionToGeographic(0, 5), vehicle: planetPositionToGeographic(8, 4) } };
    const floor = { id: 'floor', kind: 'floor', x: 0, z: 0, y: 1, level: -3, rotation: 0, open: false };
    const roof = { y: 1, level: 8 };
    expect(isSaveData(JSON.parse(JSON.stringify({ ...base, structures: [floor], pendingRoofs: [roof] })))).toBe(true);
    expect(isSaveData({ ...base, structures: [{ ...floor, level: -4 }] })).toBe(false);
    expect(isSaveData({ ...base, structures: [{ ...floor, level: 9 }] })).toBe(false);
    expect(isSaveData({ ...base, pendingRoofs: [{ ...roof, level: -4 }] })).toBe(false);
    expect(isSaveData({ ...base, pendingRoofs: [{ ...roof, level: 9 }] })).toBe(false);
  });

  it('accepts all four hatch and ladder orientations while preserving legacy rotation zero', () => {
    const base = { ...oldSave(), version: 7, appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 0, y: 1, z: 0 } };
    for (const rotation of [0, 1, 2, 3]) {
      const piece = { id: 'ladder', kind: 'woodLadder', x: 0, z: 0, y: 1, level: 0, rotation, open: false };
      const hatch = { ...piece, id: 'hatch', kind: 'hatch', y: 3.4, level: 1, open: true };
      expect(isSaveData(JSON.parse(JSON.stringify({ ...base, structures: [piece, hatch] })))).toBe(true);
      expect(isSaveData({ ...base, structures: [piece, { ...piece, id: 'other', kind: 'metalLadder', rotation: (rotation + 1) % 4 }] })).toBe(false);
    }
  });
  it('preserves paid healing credit and rejects invalid credit without breaking old saves', () => {
    const save = oldSave();
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData(JSON.parse(JSON.stringify({ ...save, healingCredit: 12.5 })))).toBe(true);
    expect(isSaveData({ ...save, healingCredit: -1 })).toBe(false);
    expect(isSaveData({ ...save, healingCredit: 21 })).toBe(false);
    expect(isSaveData({ ...save, healingCredit: NaN })).toBe(false);
  });
  it('accepts absent legacy survivor state and rejects corrupt independent survivor cargo', () => {
    const save = oldSave();
    const npc = newAutonomousNpc(save.seed, 3, 5);
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData(JSON.parse(JSON.stringify({ ...save, autonomousNpc: npc })))).toBe(true);
    expect(isSaveData({ ...save, autonomousNpc: { ...npc, carrying: 5 } })).toBe(false);
  });
  it('round-trips both fixed identities without accepting a duplicate or corrupt second worker', () => {
    const save = oldSave();
    const aino = { ...newAutonomousNpc(save.seed, 3, 5), carrying: 2 as const, order: 'work' as const };
    const leena = { ...newSecondSurvivor(save.seed, 4, 5), carrying: 2 as const, hunger: 37 };
    const restored = JSON.parse(JSON.stringify({ ...save, autonomousNpc: aino, secondSurvivor: leena }));
    expect(isSaveData(restored)).toBe(true);
    expect(restored).toMatchObject({ autonomousNpc: aino, secondSurvivor: leena });
    const combatSave = JSON.parse(JSON.stringify({ ...save, autonomousNpc: aino,
      secondSurvivor: { ...leena, health: 0, grudgeSeconds: 100, activity: 'waiting' } }));
    expect(isSaveData(combatSave)).toBe(true);
    expect(combatSave.secondSurvivor).toMatchObject({ id: 'leena', appearanceSeed: leena.appearanceSeed, health: 0, carrying: 2 });
    expect(isSaveData({ ...save, secondSurvivor: { ...leena, order: 'follow', activity: 'following', health: 75 } })).toBe(true);
    expect(isSaveData({ ...save, autonomousNpc: aino, secondSurvivor: aino })).toBe(false);
    expect(isSaveData({ ...save, autonomousNpc: leena, secondSurvivor: leena })).toBe(false);
    expect(isSaveData({ ...save, secondSurvivor: { ...leena, carrying: 4 } })).toBe(false);
    expect(isSaveData(save)).toBe(true);
  });
  it('retains physical stones without allowing an occupied hand or duplicate drops', () => {
    const save = { ...oldSave(), handledStones: { hand: 'right', dropped: [{ id: 'one', x: 2, y: 1, z: 3 }] } };
    expect(isSaveData(JSON.parse(JSON.stringify(save)))).toBe(true);
    expect(isSaveData({ ...save, selectedWeapon: 'saw' })).toBe(false);
    const withTorch = { ...save, version: 9, appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 0, y: 1, z: 5 }, structures: [],
      minerals: emptyMinerals(), mining: {}, ingots: { iron: 0, copper: 0, glass: 0 }, ironPickaxe: false,
      torch: { crafted: true, equipped: true, lit: false } };
    expect(isSaveData({ ...withTorch, handledStones: { hand: null, dropped: [] } })).toBe(true);
    expect(isSaveData({ ...withTorch, handledStones: { hand: 'left', dropped: [] } })).toBe(false);
    expect(isSaveData({ ...save, handledStones: { hand: null, dropped: [save.handledStones.dropped[0], save.handledStones.dropped[0]] } })).toBe(false);
  });
  it('validates a saved building color while accepting old unpainted buildings', () => {
    const save = oldSave();
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData({ ...save, buildings: [{ ...save.buildings[0], paintColor: '#557d91' }] })).toBe(true);
    expect(isSaveData({ ...save, buildings: [{ ...save.buildings[0], paintColor: 'blue' }] })).toBe(false);
  });
  it('preserves independent storage contents and over-capacity legacy packs without truncation', () => {
    const save = oldSave();
    save.resources.wood = PACK_CAPACITY + 200;
    const contents = { ...emptyStock(), wood: STORAGE_CAPACITY, food: 0.5 };
    const stored = { ...save, buildings: [
      { ...save.buildings[0], contents },
      { ...save.buildings[0], x: 12, contents: { ...emptyStock(), coal: 4 } },
    ] };
    const reloaded = JSON.parse(JSON.stringify(stored));
    expect(isSaveData(reloaded)).toBe(true);
    expect(reloaded).toEqual(stored);
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData({ ...save, buildings: [{ ...save.buildings[0], contents: { ...contents, wood: -1 } }] })).toBe(false);
    expect(isSaveData({ ...save, buildings: [{ ...save.buildings[0], contents: { wood: 1 } }] })).toBe(false);
    expect(isSaveData({ ...save, buildings: [{ ...save.buildings[0], kind: 'shelter', contents }] })).toBe(false);
  });
  it('retains legacy pocket overflow and the worn choice without deleting resources on reload', () => {
    const save = { ...oldSave(), backpackEquipped: false, resources: { wood: 200, stone: 2, food: 3.5, water: 3 } };
    const reloaded = JSON.parse(JSON.stringify(save));
    expect(isSaveData(reloaded)).toBe(true);
    expect(reloaded).toEqual(save);
    expect(isSaveData({ ...save, backpackEquipped: true })).toBe(true);
  });
  it('accepts legacy saves and current state', () => {
    expect(isSaveData(oldSave())).toBe(true);
    expect(isSaveData({ ...oldSave(), version: 2, depleted: ['0,3'], health: 80, tools: ['axe'], npcState: { recruited: true, job: 'wood', carrying: 'wood' } })).toBe(true);
    const identity = { appearance: defaultAppearance(), playerName: 'Survivor', npcAppearanceSeed: 53917 };
    expect(isSaveData({ ...oldSave(), ...identity, version: 3 })).toBe(true);
    expect(isSaveData({ ...oldSave(), ...identity, version: 4, wildlife: [] })).toBe(true);
    expect(isSaveData({ ...oldSave(), ...identity, version: 5, wildlife: [] })).toBe(true);
    expect(isSaveData({ ...oldSave(), ...identity, version: 6, wildlife: [], player: { x: 500, z: -200 } })).toBe(true);
  });
  it('accepts an optional finite rover heading without invalidating old saves', () => {
    const save = oldSave();
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData({ ...save, vehicle: { ...save.vehicle, yaw: -1.2 } })).toBe(true);
    expect(isSaveData({ ...save, vehicle: { ...save.vehicle, yaw: Infinity } })).toBe(false);
    expect(isSaveData({ ...save, vehicle: { ...save.vehicle, yaw: null } })).toBe(false);
  });
  it('rejects malformed, unsafe, and unsupported saves', () => {
    expect(isSaveData({ ...oldSave(), version: 8 })).toBe(false);
    expect(isSaveData({ ...oldSave(), version: 3 })).toBe(false);
    expect(isSaveData({ ...oldSave(), resources: { wood: -2 } })).toBe(false);
    expect(isSaveData({ ...oldSave(), buildings: [{ kind: 'invalid' }] })).toBe(false);
    expect(isSaveData({ ...oldSave(), depleted: [1] })).toBe(false);
    expect(isSaveData({ ...oldSave(), onboarding: { mode: 'free', gathered: false, openedPack: false } })).toBe(true);
    expect(isSaveData({ ...oldSave(), onboarding: { mode: 'guide', gathered: true } })).toBe(false);
  });
  it('validates version 7 structures and preserves legacy prefab buildings', () => {
    const frame = { id: 'frame', kind: 'doorframe', x: 24, z: 1, y: 2, level: 0, rotation: 0, open: false };
    const door = { ...frame, id: 'door', kind: 'door', open: true };
    const save = { ...oldSave(), version: 7, appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 24, y: 2, z: 0 }, structures: [frame, door] };
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData({ ...save, structures: [door] })).toBe(false);
    expect(isSaveData({ ...save, structures: [frame, frame] })).toBe(false);
    expect(isSaveData({ ...save, structures: [{ ...frame, x: 23 }] })).toBe(false);
    expect(isSaveData({ ...save, structures: [{ ...frame, y: NaN }] })).toBe(false);
    const metalDoor = { ...door, id: 'metal', kind: 'metalDoor' };
    expect(isSaveData({ ...save, structures: [frame, metalDoor] })).toBe(true);
    expect(isSaveData({ ...save, structures: [metalDoor] })).toBe(false);
    expect(isSaveData({ ...save, structures: [frame, door, metalDoor] })).toBe(false);
  });
  it('persists new structural kinds without permitting overlapping floor or edge variants', () => {
    const base = { ...oldSave(), version: 7, appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 0, y: 2, z: 0 } };
    const floor = { id: 'floor', kind: 'stoneFloor', x: 0, z: 0, y: 2, level: 0, rotation: 0, open: false };
    const wall = { ...floor, id: 'wall', kind: 'stoneWall', z: 1 };
    const half = { ...wall, id: 'half', kind: 'halfWall', x: 2 };
    const railing = { ...wall, id: 'railing', kind: 'porchRailing', x: 4 };
    const fences = ['woodFenceLow', 'woodFence', 'metalFenceLow', 'metalFence', 'stoneBarrierLow', 'stoneBarrier']
      .map((kind, index) => ({ ...wall, id: kind, kind, x: 6 + index * 2 }));
    const save = { ...base, structures: [floor, wall, half, railing, ...fences] };
    expect(isSaveData(JSON.parse(JSON.stringify(save)))).toBe(true);
    expect(isSaveData({ ...save, structures: [...save.structures, { ...floor, id: 'wood', kind: 'floor' }] })).toBe(false);
    expect(isSaveData({ ...save, structures: [...save.structures, { ...half, id: 'clash', kind: 'wall' }] })).toBe(false);
  });
  it('preserves rotated furniture and rejects furniture sharing a cell with other furniture or stairs', () => {
    const base = { ...oldSave(), version: 7, appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 0, y: 2, z: 0 } };
    const floor = { id: 'floor', kind: 'floor', x: 0, z: 0, y: 2, level: 0, rotation: 0, open: false };
    const table = { ...floor, id: 'table', kind: 'woodTable', rotation: 3 };
    const bench = { ...floor, id: 'bench', kind: 'woodBench' };
    const stairs = { ...floor, id: 'stairs', kind: 'stairs' };
    expect(isSaveData(JSON.parse(JSON.stringify({ ...base, structures: [floor, table] })))).toBe(true);
    expect(isSaveData({ ...base, structures: [floor, table, bench] })).toBe(false);
    expect(isSaveData({ ...base, structures: [floor, stairs, table] })).toBe(false);
    expect(isSaveData({ ...base, structures: [floor, table, stairs] })).toBe(false);
  });
  it('validates version 8 mining state without changing legacy saves', () => {
    const save = { ...oldSave(), version: 8, appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 0, y: 1, z: 5 }, structures: [],
      minerals: { ...emptyMinerals(), ironOre: 2 }, mining: { '6,6': 2 }, ingots: { iron: 0, copper: 0 }, ironPickaxe: false };
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData({ ...save, minerals: { ...save.minerals, ironOre: -1 } })).toBe(false);
    expect(isSaveData({ ...save, minerals: { ...save.minerals, coal: 0.5 } })).toBe(false);
    expect(isSaveData({ ...save, mining: { '6,6': 4 } })).toBe(false);
    expect(isSaveData({ ...save, mining: { bad: 1 } })).toBe(false);
    expect(isSaveData({ ...save, mining: undefined })).toBe(false);
    expect(isSaveData({ ...save, ironPickaxe: true })).toBe(false);
    expect(isSaveData({ ...save, ironPickaxe: true, tools: ['pickaxe'] })).toBe(true);
    expect(isSaveData({ ...save, buildings: [{ kind: 'smelter', x: 4, z: 4, y: 1, rotation: 0,
      smelting: { ore: 'ironOre', remaining: 3 } }] })).toBe(true);
    expect(isSaveData({ ...save, buildings: [{ kind: 'smelter', x: 4, z: 4, y: 1, rotation: 0,
      smelting: { ore: 'ironOre', remaining: -1 } }] })).toBe(false);
  });
  it('validates version 9 glass, furnace jobs and window attachment without weakening version 8', () => {
    const frame = { id: 'frame', kind: 'windowframe', x: 0, z: 1, y: 2, level: 0, rotation: 0, open: false };
    const window = { ...frame, id: 'window', kind: 'window' };
    const save = { ...oldSave(), version: 9, appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 0, y: 2, z: 0 }, structures: [frame, window],
      minerals: emptyMinerals(), mining: {}, ingots: { iron: 0, copper: 0, glass: 1 }, ironPickaxe: false };
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData({ ...save, version: 8 })).toBe(false);
    expect(isSaveData({ ...save, structures: [window] })).toBe(false);
    expect(isSaveData({ ...save, structures: [frame, window, { ...window, id: 'duplicate' }] })).toBe(false);
    const reinforced = { ...window, id: 'reinforced', kind: 'reinforcedWindow' };
    expect(isSaveData(JSON.parse(JSON.stringify({ ...save, structures: [frame, reinforced] })))).toBe(true);
    expect(isSaveData({ ...save, structures: [reinforced] })).toBe(false);
    expect(isSaveData({ ...save, structures: [frame, window, reinforced] })).toBe(false);
    expect(isSaveData({ ...save, ingots: { iron: 0, copper: 0 } })).toBe(false);
    expect(isSaveData({ ...save, ingots: { iron: 0, copper: 0, glass: -1 } })).toBe(false);
    expect(isSaveData({ ...save, pendingRoofs: [{ y: 2, level: 0 }] })).toBe(true);
    expect(isSaveData({ ...save, pendingRoofs: [{ y: NaN, level: 0 }] })).toBe(false);
    expect(isSaveData({ ...save, pendingRoofs: [{ y: 2, level: 4 }] })).toBe(false);
    expect(isSaveData({ ...save, pendingRoofs: [{ y: 2, level: 0 }, { y: 2, level: 0 }] })).toBe(false);
    expect(isSaveData(JSON.parse(JSON.stringify({ ...save,
      pendingRoofs: [{ y: 2, level: 0, excludedCells: [{ x: 0, z: -2 }] }] })))).toBe(true);
    expect(isSaveData({ ...save, pendingRoofs: [{ y: 2, level: 0, excludedCells: [{ x: 1, z: 0 }] }] })).toBe(false);
    expect(isSaveData({ ...save, pendingRoofs: [{ y: 2, level: 0, excludedCells: [{ x: 0, z: NaN }] }] })).toBe(false);
    const roof = { id: 'roof', kind: 'roof', x: 0, z: 0, y: 2, level: 0, rotation: 0, open: false, automatic: true,
      roofShape: { style: 'gable', axis: 0, heights: [0, 0.9, 0] } };
    const withRoof = { ...save, structures: [frame, window, roof], roofStyle: 'gable', roofAxis: 'x',
      pendingRoofs: [{ y: 4.4, level: 1, style: 'single', axis: 'z' }] };
    expect(isSaveData(JSON.parse(JSON.stringify(withRoof)))).toBe(true);
    expect(isSaveData(JSON.parse(JSON.stringify({ ...withRoof, structures: [frame, window, { ...roof, roofCover: 'clay' }] })))).toBe(true);
    expect(isSaveData({ ...withRoof, structures: [frame, window, { ...roof, roofCover: 'plastic' }] })).toBe(false);
    expect(isSaveData({ ...withRoof, structures: [{ ...frame, roofCover: 'clay' }] })).toBe(false);
    expect(isSaveData({ ...withRoof, roofStyle: 'hip' })).toBe(false);
    expect(isSaveData({ ...withRoof, pendingRoofs: [{ y: 4.4, level: 1, style: 'hip' }] })).toBe(false);
    expect(isSaveData({ ...withRoof, structures: [frame, window, { ...roof, automatic: false }] })).toBe(false);
    expect(isSaveData({ ...withRoof, structures: [frame, window, { ...roof, roofShape: { ...roof.roofShape, heights: [0, 99, 0] } }] })).toBe(false);
    const furnace = { kind: 'smelter', x: 4, z: 4, y: 1, rotation: 0, smelting: { ore: 'sand', remaining: 3 } };
    expect(isSaveData({ ...save, buildings: [furnace] })).toBe(true);
    expect(isSaveData({ ...save, version: 8, structures: [], buildings: [furnace] })).toBe(false);
  });
  it('validates version 10/11 roads, paint and atlas state', () => {
    const save = { ...oldSave(), version: 11, appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 0, y: 2, z: 0 }, structures: [],
      minerals: emptyMinerals(), mining: {}, ingots: { iron: 0, copper: 0, glass: 0 }, ironPickaxe: false,
      roads: [{ id: 'road-0-0', kind: 'dirt', x: 0, z: 0, height: 1, rotation: 0, width: 2 }],
      paint: [{ pieceId: 'wall-1', surface: 'front', color: '#a94f43',
        strokes: [{ x: 0.5, y: 0.5, color: '#a94f43', size: 0.1 }] }],
      atlas: { explored: ['4/8/8'], markers: [], zoom: 4, centerLatitude: 0, centerLongitude: 0, level: 'world' } };
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData({ ...save, roads: [{ ...save.roads[0], kind: 'paving' }] })).toBe(true);
    expect(isSaveData({ ...save, atlas: { ...save.atlas, zoom: 99 } })).toBe(false);
    expect(isSaveData({ ...save, roads: [{ ...save.roads[0], kind: 'unknown' }] })).toBe(false);
    expect(isSaveData({ ...save, stones: 12, selectedWeapon: 'stones' })).toBe(true);
    expect(isSaveData({ ...save, stones: -1 })).toBe(false);
    expect(isSaveData({ ...save, player: { x: PLANET_WIDTH / 2 - 4, y: 1, z: 180 },
      npc: { x: -PLANET_WIDTH / 2 + 5, z: 180 }, vehicle: { x: 0, z: 0 },
      buildings: [{ kind: 'storage', x: -PLANET_WIDTH / 2 + 5, z: 180, y: 1, rotation: 0 }] })).toBe(true);
    expect(isSaveData({ ...save, player: { x: PLANET_WIDTH * 3, y: 1, z: 0 } })).toBe(false);
    const seamWall = { id: 'seam-wall', kind: 'wall', x: PLANET_WIDTH / 2, z: 1, y: 2, level: 0, rotation: 0, open: false };
    expect(isSaveData({ ...save, structures: [seamWall], terrain: { '0,0': 0.28 } })).toBe(true);
    expect(isSaveData({ ...save, structures: [{ ...seamWall, x: PLANET_WIDTH * 2 + 2 }] })).toBe(false);
    expect(isSaveData({ ...save, terrain: { '0,0': 8.01 } })).toBe(false);
  });
  it('requires valid canonical player and vehicle positions in version 12 saves', () => {
    const save = { ...oldSave(), version: 12, appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 0, y: 1, z: 5 }, structures: [],
      minerals: emptyMinerals(), mining: {}, ingots: { iron: 0, copper: 0, glass: 0 }, ironPickaxe: false,
      roads: [], paint: [], atlas: { explored: [], markers: [], zoom: 4, centerLatitude: 0,
        centerLongitude: 0, level: 'world' },
      planetPositions: {
        player: planetPositionToGeographic(0, 5),
        vehicle: planetPositionToGeographic(8, 4),
      } };
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData({ ...save, planetPositions: undefined })).toBe(false);
    expect(isSaveData({ ...save, planetPositions: { ...save.planetPositions,
      player: { ...save.planetPositions.player, latitude: 91 } } })).toBe(false);
    expect(isSaveData({ ...save, planetPositions: { ...save.planetPositions,
      vehicle: { ...save.planetPositions.vehicle, longitude: 180 } } })).toBe(false);
    expect(isSaveData({ ...save, planetPositions: { ...save.planetPositions,
      player: planetPositionToGeographic(PLANET_WIDTH / 4, 5) } })).toBe(false);
    const withNpc = { ...save, planetPositions: { ...save.planetPositions,
      npc: planetPositionToGeographic(-4, 2) } };
    expect(isSaveData(withNpc)).toBe(true);
    expect(isSaveData({ ...withNpc, planetPositions: { ...withNpc.planetPositions,
      npc: planetPositionToGeographic(PLANET_WIDTH / 4, 2) } })).toBe(false);
  });

  it('validates version 13 timber progress and carried quantities without accepting a downgraded saw', () => {
    const save = { ...oldSave(), version: 13, appearance: defaultAppearance(), playerName: 'Survivor',
      npcAppearanceSeed: 53917, wildlife: [], player: { x: 0, y: 1, z: 5 }, structures: [],
      minerals: emptyMinerals(), mining: {}, ingots: { iron: 0, copper: 0, glass: 0 }, ironPickaxe: false,
      planetPositions: { player: planetPositionToGeographic(0, 5), vehicle: planetPositionToGeographic(8, 4) },
      selectedWeapon: 'saw', depleted: ['0,3'],
      treeHarvest: { '3,3': { phase: 'standing', progress: 2 },
        '6,3': { phase: 'fallen', progress: 1, total: 12, direction: 0.5 },
        '9,3': { phase: 'logs', remaining: 5, total: 12, direction: -0.5 } },
      npcState: { recruited: true, job: 'wood', carrying: 'wood', carryingAmount: 2 } };
    expect(isSaveData(save)).toBe(true);
    expect(isSaveData({ ...save, selectedWeapon: 'pickaxe', tools: ['pickaxe'] })).toBe(true);
    expect(isSaveData({ ...save, selectedWeapon: 'pickaxe', tools: [] })).toBe(false);
    expect(isSaveData({ ...save, version: 12, selectedWeapon: 'pickaxe', tools: ['pickaxe'] })).toBe(false);
    expect(isSaveData({ ...save, version: 12 })).toBe(false);
    expect(isSaveData({ ...save, version: 14 })).toBe(false);
    expect(isSaveData({ ...save, treeHarvest: undefined })).toBe(false);
    expect(isSaveData({ ...save, depleted: ['9,3'] })).toBe(false);
    expect(isSaveData({ ...save, treeHarvest: { '3,3': { phase: 'standing', progress: 3 } } })).toBe(false);
    expect(isSaveData({ ...save, treeHarvest: { '6,3': { phase: 'fallen', progress: 1, total: 12, direction: NaN } } })).toBe(false);
    expect(isSaveData({ ...save, treeHarvest: { '9,3': { phase: 'logs', remaining: 13, total: 12, direction: 0 } } })).toBe(false);
    expect(isSaveData({ ...save, npcState: { ...save.npcState, carryingAmount: undefined } })).toBe(false);
    expect(isSaveData({ ...save, npcState: { ...save.npcState, carryingAmount: 4 } })).toBe(false);
  });

  it('accepts missing or boolean backpack equipment state and rejects malformed values', () => {
    const legacy = oldSave();
    expect(isSaveData(legacy)).toBe(true);
    expect(isSaveData({ ...legacy, backpackEquipped: true })).toBe(true);
    expect(isSaveData({ ...legacy, backpackEquipped: false })).toBe(true);
    expect(isSaveData({ ...legacy, backpackEquipped: 'false' })).toBe(false);
    expect(isSaveData({ ...legacy, backpackEquipped: null })).toBe(false);
  });

  it('preserves the previously free axe for legacy saves without duplicating crafted tools', () => {
    const legacy = { tools: ['pickaxe'] as const };
    expect(toolsFromSave({})).toEqual(['axe']);
    expect(toolsFromSave({ tools: [...legacy.tools] })).toEqual(['pickaxe', 'axe']);
    expect(toolsFromSave({ tools: ['axe', 'pickaxe'] })).toEqual(['axe', 'pickaxe']);
    expect(toolsFromSave({ axeRequiresCrafting: true, tools: ['pickaxe'] })).toEqual(['pickaxe']);
    expect(legacy.tools).toEqual(['pickaxe']);
  });

  it('validates the crafted-axe rule and rejects selecting an unowned axe in new saves', () => {
    const legacy = oldSave();
    expect(isSaveData({ ...legacy, selectedWeapon: 'axe' })).toBe(true);
    expect(isSaveData({ ...legacy, axeRequiresCrafting: true, selectedWeapon: 'fists' })).toBe(true);
    expect(isSaveData({ ...legacy, axeRequiresCrafting: true, selectedWeapon: 'axe' })).toBe(false);
    expect(isSaveData({ ...legacy, axeRequiresCrafting: true, selectedWeapon: 'axe', tools: ['axe'] })).toBe(true);
    expect(isSaveData({ ...legacy, axeRequiresCrafting: false })).toBe(false);
  });
});
