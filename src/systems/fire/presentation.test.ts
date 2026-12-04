import { Group, PointLight, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createHandTorch, fireLightIntensity } from './renderer';
import { createFirePresentation } from './presentation';
import type { StructuralPiece } from '../../construction';

function fixture() {
  const player = new Group();
  const handTorch = createHandTorch();
  player.add(handTorch.group);
  const torch = { crafted: true, equipped: true, lit: true };
  const near = { kind: 'torchpost', id: 'near', x: 2, y: 1, z: 0, lit: true };
  const far = { kind: 'torchpost', id: 'far', x: 80, y: 1, z: 0, lit: true };
  const buildingRecords = [near, far];
  const buildings = buildingRecords.map(() => {
    const building = new Group();
    const fire = new Group();
    fire.name = 'post-flame';
    building.add(fire);
    return building;
  });
  const postLights = [new PointLight(), new PointLight()];
  const fireSparks = { update: vi.fn() };
  const deps = {
    player, handTorch, torch, buildings, buildingRecords, postLights, fireSparks,
    driving: false, renderDistance: 1, renderOrigin: new Vector3(),
  };
  return { deps, near, far, presentation: createFirePresentation(deps) };
}

describe('fire presentation', () => {
  it('uses a taller flame on a standing tree without retaining it when the pool slot is reused', () => {
    const { deps } = fixture();
    const group = new Group();
    const shrub = { id: '2,0', x: 2, y: 1.4, z: 0 };
    const tree = { id: '1,0', x: 1, y: 1.8, z: 0, fuel: 'tree' as const };
    const flames = [tree, shrub];
    const fire = createFirePresentation({ ...deps, structures: [], structureFlames: [group], brushFlames: () => flames });
    fire.update(0.1, 2000, 0);
    const treeHeight = group.scale.y;
    expect(group.position.y).toBeGreaterThan(tree.y);
    flames.shift();
    fire.update(0.6, 2600, 0);
    expect(group.position.toArray()).toEqual([shrub.x, shrub.y, shrub.z]);
    expect(group.scale.y).toBeLessThan(treeHeight);
  });

  it('uses the bounded light pool for mounted fixtures without emitting sparks', () => {
    const { deps } = fixture();
    deps.torch.lit = false;
    const structures: StructuralPiece[] = [
      { kind: 'wallLight', id: 'mounted', x: 0, y: 1, z: 1, level: 0, rotation: 2, open: false },
      { kind: 'ceilingLight', id: 'upstairs', x: 0, y: 8, z: 0, level: 3, rotation: 0, open: false },
    ];
    const fire = createFirePresentation({ ...deps, structures });
    fire.update(0.1, 2000, 0);
    expect(deps.postLights[0].position.toArray()).toEqual([0, 2.83, 0.52]);
    expect(deps.postLights[0].intensity).toBeGreaterThan(0);
    expect(deps.fireSparks.update).toHaveBeenLastCalledWith([deps.postLights[1].position], 2, 0);
    structures.shift();
    fire.update(1, 3000, 0);
    expect(deps.postLights[1].intensity).toBe(0);
  });

  it('updates torch and nearby post lighting while culling distant posts', () => {
    const { deps, presentation } = fixture();
    presentation.update(0.1, 2000, 0.7);
    expect(deps.handTorch.group.visible).toBe(true);
    expect(deps.handTorch.fire.visible).toBe(true);
    expect(deps.handTorch.light.intensity).toBe(fireLightIntensity(2));
    expect(deps.buildings[0].visible).toBe(true);
    expect(deps.buildings[0].getObjectByName('post-flame')!.visible).toBe(true);
    expect(deps.buildings[1].visible).toBe(false);
    expect(deps.postLights[0].position.toArray()).toEqual([2, 2.95, 0]);
    expect(deps.postLights[0].intensity).toBe(fireLightIntensity(2));
    expect(deps.postLights[1].intensity).toBe(0);
    expect(deps.fireSparks.update).toHaveBeenLastCalledWith([
      expect.any(Vector3), deps.postLights[0].position,
    ], 2, 0.7);
  });

  it('honors invalidation, removal and reset without retaining old lights', () => {
    const { deps, near, presentation } = fixture();
    presentation.update(0.1, 1000, 0);
    near.lit = false;
    presentation.invalidate();
    presentation.update(0.1, 1100, 0);
    expect(deps.buildings[0].getObjectByName('post-flame')!.visible).toBe(false);
    expect(deps.postLights[0].intensity).toBe(0);

    near.lit = true;
    presentation.invalidate();
    presentation.update(0.1, 1200, 0);
    deps.buildingRecords.shift();
    deps.buildings.shift();
    presentation.forget(near);
    presentation.update(0.1, 1300, 0);
    expect(deps.postLights[0].intensity).toBe(0);

    deps.driving = true;
    presentation.reset();
    presentation.update(0.1, 1400, 0);
    expect(deps.handTorch.group.visible).toBe(false);
    expect(deps.handTorch.light.intensity).toBe(0);
    expect(deps.fireSparks.update).toHaveBeenLastCalledWith([], 1.4, 0);
  });

  it('uses the replacement player and hand torch after a world reset', () => {
    const { deps } = fixture();
    let player = deps.player;
    let handTorch = deps.handTorch;
    const presentation = createFirePresentation({
      ...deps,
      get player() { return player; },
      get handTorch() { return handTorch; },
    });
    presentation.update(0.1, 1000, 0);
    player = new Group();
    player.position.x = 80;
    handTorch = createHandTorch();
    player.add(handTorch.group);
    presentation.reset();
    presentation.update(0.1, 1100, 0);
    expect(deps.postLights[0].position.toArray()).toEqual([80, 2.95, 0]);
    expect(handTorch.group.visible).toBe(true);
    expect(handTorch.light.intensity).toBe(fireLightIntensity(1.1));
    expect(deps.buildings[0].visible).toBe(false);
    expect(deps.buildings[1].visible).toBe(true);
  });
});
