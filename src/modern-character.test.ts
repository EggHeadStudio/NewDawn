import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { defaultAppearance } from './appearance';
import { dressModernCharacter, type OwnedCharacterAssets } from './modern-character';
import { createCharacter, disposeCharacter } from './characters';

function dressedArm(clothing: 'shirt' | 'jacket') {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0.55, 1.4, 0, 0.56, 1.4, 0, 0.55, 1.41, 0,
    0.85, 1.4, 0, 0.86, 1.4, 0, 0.85, 1.41, 0,
  ], 3));
  geometry.setIndex([0, 1, 2, 3, 4, 5]);
  const material = new THREE.MeshStandardMaterial();
  const arm = new THREE.SkinnedMesh(geometry, material);
  arm.name = 'Male_Peasant_Arms';
  const model = new THREE.Group();
  model.add(arm);
  const owned: OwnedCharacterAssets = { geometries: new Set(), materials: new Set() };
  dressModernCharacter(model, { ...defaultAppearance(), clothing }, owned);
  return { arm, owned, geometry, material };
}

describe('modern clothing', () => {
  it('keeps fallback helmet straps beside the face on both body shapes', () => {
    for (const body of ['feminine', 'masculine'] as const) {
      const character = createCharacter({ ...defaultAppearance(), body, hat: 'helmet' });
      expect(character.getObjectByName('helmet-strap-left')?.position.x).toBeLessThan(-0.1);
      expect(character.getObjectByName('helmet-strap-right')?.position.x).toBeGreaterThan(0.1);
      disposeCharacter(character);
    }
  });

  it('covers the forearms with the jacket but leaves work-shirt sleeves short', () => {
    const shirt = dressedArm('shirt');
    const jacket = dressedArm('jacket');
    expect(shirt.arm.geometry.groups.map(group => group.count)).toEqual([0, 6]);
    expect(jacket.arm.geometry.groups.map(group => group.count)).toEqual([3, 3]);
    for (const { owned, geometry, material } of [shirt, jacket]) {
      owned.geometries.forEach(geometry => geometry.dispose());
      owned.materials.forEach(material => material.dispose());
      geometry.dispose();
      material.dispose();
    }
  });

  it('keeps shoes distinct from the trouser-covered lower legs without changing shared geometry', () => {
    const source = new THREE.BufferGeometry();
    source.setAttribute('position', new THREE.Float32BufferAttribute([
      0.1, 0.05, 0, 0.12, 0.05, 0, 0.1, 0.06, 0,
      0.1, 0.3, 0, 0.12, 0.3, 0, 0.1, 0.31, 0,
    ], 3));
    source.setIndex([0, 1, 2, 3, 4, 5]);
    const material = new THREE.MeshStandardMaterial();
    const feet = new THREE.SkinnedMesh(source, material);
    feet.name = 'Male_Peasant_Feet';
    const model = new THREE.Group();
    model.add(feet);
    const owned: OwnedCharacterAssets = { geometries: new Set(), materials: new Set() };
    dressModernCharacter(model, defaultAppearance(), owned);
    expect(feet.geometry).not.toBe(source);
    expect(source.groups).toEqual([]);
    expect(feet.geometry.groups.map(group => group.count)).toEqual([3, 3]);
    expect(Array.isArray(feet.material) && feet.material[0] !== feet.material[1]).toBe(true);
    owned.geometries.forEach(geometry => geometry.dispose());
    owned.materials.forEach(surface => surface.dispose());
    source.dispose();
    material.dispose();
  });

  it('creates a weighted tailored torso without changing the shared source mesh', () => {
    const source = new THREE.BufferGeometry();
    source.setAttribute('position', new THREE.Float32BufferAttribute([
      -0.15, 1.05, 0.1, 0.15, 1.05, 0.1, 0, 1.5, 0.1,
    ], 3));
    source.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], 4));
    source.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    source.setIndex([0, 1, 2]);
    const material = new THREE.MeshStandardMaterial();
    const body = new THREE.SkinnedMesh(source, material);
    body.name = 'Male_Peasant_Body';
    const model = new THREE.Group();
    model.add(body);
    const owned: OwnedCharacterAssets = { geometries: new Set(), materials: new Set() };
    dressModernCharacter(model, defaultAppearance(), owned);
    expect(body.geometry).not.toBe(source);
    expect(source.getAttribute('position').count).toBe(3);
    const weights = body.geometry.getAttribute('skinWeight');
    for (let index = 0; index < weights.count; index++) {
      expect(weights.getX(index) + weights.getY(index) + weights.getZ(index) + weights.getW(index)).toBeCloseTo(1);
    }
    owned.geometries.forEach(geometry => geometry.dispose());
    owned.materials.forEach(surface => surface.dispose());
    source.dispose();
    material.dispose();
  });
});
