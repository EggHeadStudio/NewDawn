import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyMinerals } from '../../economy';
import type { HandTool, Tool } from '../../gameplay';
import { planetPositionToGeographic } from '../../planet';
import { World } from '../../world';
import type { AnimalState } from '../../wildlife';
import type { CharacterAction } from '../character/animation';
import { createGatherRuntime, type GatherDependencies } from './gather';

const worlds: World[] = [];

function fixture() {
  const world = new World(1847, 1);
  worlds.push(world);
  const deposit = world.group.children.find(object =>
    object.userData.depositId && object.userData.mineral === 'ironOre');
  if (!deposit) throw new Error('No starter iron deposit found');
  const location = world.resourceLocation(deposit);
  const player = new THREE.Group();
  player.position.set(location.x, world.heightAt(location.x, location.z), location.z);
  const label = { textContent: '' };
  let accessible: string | null = null;
  const deps = {
    world,
    player,
    playerGeographic: planetPositionToGeographic(location.x, location.z),
    enemies: [] as THREE.Group[],
    wildlife: [] as AnimalState[],
    tools: [] as Tool[],
    selectedWeapon: 'fists' as HandTool,
    resources: { wood: 0, stone: 0, food: 0, water: 0 },
    mineralInventory: emptyMinerals(),
    ironPickaxe: false,
    onboarding: { mode: 'guide' as const, gathered: false, openedPack: false },
    effects: { burst: vi.fn() },
    actionA: {
      querySelector: (_selector: 'span') => label,
      getAttribute: (_name: string) => accessible,
      setAttribute: (_name: string, value: string) => { accessible = value; },
    },
    gameStarted: true,
    driving: false,
    buildMode: false,
    climbing: false,
    prone: false,
    proneBlend: 0,
    gatherHintTimer: 0,
    gatherHint: 'gather',
    attackCooldown: 0,
    animationAction: 'chop' as CharacterAction,
    animationActionTime: 0,
    stones: 0,
    gameplayBlocked: () => false,
    hostileWorkerInReach: () => undefined,
    worldDistance: (a: THREE.Vector3, b: THREE.Vector3) => a.distanceTo(b),
    meleeAttack: vi.fn(),
    axeConstructionInReach: () => false,
    packCanCollect: vi.fn(() => true),
    updateResources: vi.fn(),
    updateObjective: vi.fn(),
    saveGame: vi.fn(async () => true),
    toast: vi.fn(),
  } satisfies GatherDependencies;
  return {
    deps, deposit, label, accessible: () => accessible,
    ...createGatherRuntime(deps),
  };
}

afterEach(() => {
  for (const world of worlds.splice(0)) world.dispose();
});

describe('gather runtime', () => {
  it('lets the player gather beside a carcass while living wildlife retains combat priority', () => {
    const f = fixture();
    const { x, z } = f.deps.player.position;
    const animal: AnimalState = {
      id: 'deer-0', species: 'deer', x, z, homeX: x, homeZ: z, heading: 0,
      health: 0, carcassAge: 1, behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0,
    };
    f.deps.wildlife.push(animal);
    f.deps.tools.push('pickaxe');
    f.deps.selectedWeapon = 'pickaxe';
    f.updateGatherHint(0);
    expect(f.accessible()).toBe('Mine iron ore');
    f.gather();
    expect(f.deps.meleeAttack).not.toHaveBeenCalled();
    expect(f.deps.mineralInventory.ironOre).toBe(1);
    animal.health = 3;
    delete animal.carcassAge;
    f.deps.attackCooldown = 0;
    f.gather();
    expect(f.deps.meleeAttack).toHaveBeenCalledOnce();
  });

  it('updates tool hints and only mines after the pickaxe is crafted and selected', () => {
    const f = fixture();
    const id = f.deposit.userData.depositId as string;
    f.updateGatherHint(0);
    expect(f.accessible()).toBe('Mine iron ore, pickaxe required');
    f.gather();
    expect(f.deps.toast).toHaveBeenLastCalledWith('Craft a pickaxe to mine this deposit');
    expect(f.deps.world.miningSnapshot()[id]).toBeUndefined();

    f.deps.tools.push('pickaxe');
    f.updateGatherHint(0.3);
    expect(f.accessible()).toBe('Mine iron ore, select pickaxe in Tools');
    f.gather();
    expect(f.deps.toast).toHaveBeenLastCalledWith('Select the pickaxe in Tools to mine this deposit');
    expect(f.deps.world.miningSnapshot()[id]).toBeUndefined();

    f.deps.selectedWeapon = 'pickaxe';
    f.updateGatherHint(0.3);
    expect(f.accessible()).toBe('Mine iron ore');
    f.gather();
    expect(f.deps.world.miningSnapshot()[id]).toBe(1);
    expect(f.deps.mineralInventory.ironOre).toBe(1);
    expect(f.deps.attackCooldown).toBe(0.6);
    expect(f.deps.animationAction).toBe('mine');
    expect(f.deps.onboarding.gathered).toBe(true);
    expect(f.deps.saveGame).toHaveBeenCalledWith(false);
  });

  it('preserves combat priority while the touch gather action can mine independently', () => {
    const f = fixture();
    f.deps.tools.push('pickaxe');
    f.deps.selectedWeapon = 'pickaxe';
    const enemy = new THREE.Group();
    enemy.position.copy(f.deps.player.position).add(new THREE.Vector3(0, 0, 1));
    f.deps.enemies.push(enemy);
    f.gather();
    expect(f.deps.meleeAttack).toHaveBeenCalledOnce();
    expect(f.deps.mineralInventory.ironOre).toBe(0);

    f.gather(false);
    expect(f.deps.meleeAttack).toHaveBeenCalledOnce();
    expect(f.deps.mineralInventory.ironOre).toBe(1);
  });
});
