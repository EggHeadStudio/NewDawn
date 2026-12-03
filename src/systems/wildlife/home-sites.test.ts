import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import type { AnimalState } from '../../wildlife';
import { createWildlifeHomeSites } from './home-sites';

function bird(): AnimalState {
  return { id: 'bird-0', species: 'bird', x: 2, z: 2, homeX: 0, homeZ: 0, heading: 0,
    health: 1, behavior: 'wander', decisionTimer: 1, attackTimer: 0, decisions: 0 };
}
function fixture(wood = true) {
  const scene = new Scene(), tree = new Group();
  tree.position.y = 2;
  const material = new MeshStandardMaterial();
  material.name = wood ? 'oak-bark' : 'oak-leaves';
  const branch = new Mesh(new CylinderGeometry(0.18, 0.18, 3, 8), material);
  branch.rotation.z = Math.PI / 2;
  branch.position.set(0.8, 3, 0);
  tree.add(branch);
  scene.add(tree);
  const world = { findNearest: () => tree.parent ? tree : undefined, heightAt: () => 2, treeHarvestState: () => null };
  const resolver = createWildlifeHomeSites({ world: () => world, toProjected: position => position.clone(), now: () => 0 });
  return { tree, resolver };
}
describe('physical wildlife nest sites', () => {
  it('anchors and caches a nest on an actual upward-facing branch surface', () => {
    const { resolver } = fixture();
    const animal = bird();
    const site = resolver.resolve(animal);
    expect(site).toMatchObject({ kind: 'nest' });
    expect(site!.y).toBeGreaterThan(5);
    expect(site!.y).toBeLessThan(5.3);
    expect(animal.homeX).toBeCloseTo(site!.x);
    expect(animal.homeZ).toBeCloseTo(site!.z);
    expect(resolver.resolve(animal)).toBe(site);
  });
  it('never invents a ground/foliage nest or retains a site after its tree disappears', () => {
    expect(fixture(false).resolver.resolve(bird())).toBeUndefined();
    const { resolver, tree } = fixture();
    const animal = bird();
    expect(resolver.resolve(animal)).toBeDefined();
    tree.removeFromParent();
    expect(resolver.resolve(animal)).toBeUndefined();
  });
});
