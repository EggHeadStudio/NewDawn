import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HandTool, Tool } from '../../gameplay';
import type { HandledStones } from '../../handled-stones';
import { World } from '../../world';
import { createPhysicalStoneRuntime, type PhysicalStoneDependencies } from './physical-stones';

const worlds: World[] = [];

function fixture() {
  const world = new World(1847, 1);
  worlds.push(world);
  const natural = world.group.children.find(object => object.userData.resource === 'stone');
  if (!natural) throw new Error('No starter stone found');
  const location = world.resourceLocation(natural);
  const player = new THREE.Group();
  player.position.set(location.x, world.heightAt(location.x, location.z), location.z);
  for (const name of ['elbowR', 'elbowL']) {
    const hand = new THREE.Group();
    hand.name = name;
    player.add(hand);
  }
  const status = { textContent: '' };
  const hub = { classList: { contains: () => false } };
  vi.stubGlobal('document', { querySelector: (selector: string) => selector === '#toolHub' ? hub : status });
  const torch: { equipped: boolean } = { equipped: false };
  const deps = {
    scene: new THREE.Scene(),
    world,
    player,
    structures: [],
    handledStones: { hand: null, dropped: [] } as HandledStones,
    resources: { wood: 0, stone: 0, food: 0, water: 0 },
    tools: [] as Tool[],
    torch,
    onboarding: { mode: 'guide' as const, gathered: false, openedPack: false },
    selectedWeapon: 'fists' as HandTool,
    gameStarted: true,
    driving: false,
    buildMode: false,
    climbing: false,
    toolMode: 'normal',
    stones: 0,
    gameplayBlocked: () => false,
    newPieceId: () => 'dropped-stone-1',
    packCanCollect: vi.fn(() => true),
    updateResources: vi.fn(),
    updateObjective: vi.fn(),
    saveGame: vi.fn(async () => true),
    toast: vi.fn(),
  } satisfies PhysicalStoneDependencies;
  return { deps, ...createPhysicalStoneRuntime(deps) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  for (const world of worlds.splice(0)) world.dispose();
});

describe('physical stone runtime', () => {
  it('conserves a natural stone through hands, pack, drop and pickup', () => {
    const f = fixture();
    f.pickUpStone();
    expect(f.deps.handledStones.hand).toBe('right');
    expect(f.deps.resources.stone).toBe(1);
    expect(f.deps.stones).toBe(2);
    expect(f.stoneHandlingSnapshot()).toMatchObject({ heldVisible: true, heldParent: 'elbowR' });

    f.swapStoneHand();
    expect(f.stoneHandlingSnapshot()).toMatchObject({ hand: 'left', heldParent: 'elbowL' });
    f.transferHeldStone();
    expect(f.deps.handledStones.hand).toBeNull();
    expect(f.deps.resources.stone).toBe(2);
    f.transferHeldStone();
    expect(f.deps.handledStones.hand).toBe('right');
    expect(f.deps.resources.stone).toBe(1);

    f.dropHeldStone();
    const dropped = f.deps.handledStones.dropped[0];
    expect(dropped.id).toBe('dropped-stone-1');
    expect(f.deps.handledStones.hand).toBeNull();
    f.deps.player.position.set(dropped.x, dropped.y, dropped.z);
    f.pickUpStone();
    expect(f.deps.handledStones.dropped).toHaveLength(0);
    expect(f.deps.handledStones.hand).toBe('right');
    expect(f.deps.resources.stone).toBe(1);
    expect(f.deps.stones).toBe(2);
    expect(f.deps.saveGame).toHaveBeenCalledTimes(6);
  });

  it('does not deplete a natural stone with occupied hands or a full pack', () => {
    const f = fixture();
    f.deps.selectedWeapon = 'saw';
    f.deps.torch.equipped = true;
    f.pickUpStone();
    expect(f.deps.toast).toHaveBeenLastCalledWith('Both hands are occupied; put away a tool or torch');
    expect(f.deps.resources.stone).toBe(0);

    f.deps.selectedWeapon = 'fists';
    f.deps.packCanCollect.mockReturnValue(false);
    f.pickUpStone();
    expect(f.deps.handledStones.hand).toBeNull();
    expect(f.deps.world.findNearest(f.deps.player.position.x, f.deps.player.position.z, 3.2, 'stone')).toBeDefined();
    expect(f.deps.saveGame).not.toHaveBeenCalled();
  });
});
