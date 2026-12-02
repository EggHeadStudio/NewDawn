import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { createConstructionInputState } from '../../game/construction-input';
import type { HandledStones } from '../../handled-stones';
import { createBuildPreview } from './preview-runtime';

class Element {
  textContent = '';
  dataset: Record<string, string> = {};
  classes = new Set<string>();
  classList = {
    add: (name: string) => this.classes.add(name),
    remove: (name: string) => this.classes.delete(name),
    toggle: (name: string, value: boolean) => value ? this.classes.add(name) : this.classes.delete(name),
  };
  contains() { return false; }
}

function fixture() {
  const elements = new Map<string, Element>();
  vi.stubGlobal('HTMLElement', Element);
  vi.stubGlobal('document', {
    activeElement: null,
    querySelector(selector: string) {
      if (!elements.has(selector)) elements.set(selector, new Element());
      return elements.get(selector);
    },
  });
  const input = createConstructionInputState();
  input.buildMode = true;
  const scene = new THREE.Scene();
  const buildAim = new THREE.Vector2();
  const buildTarget = new THREE.Vector3();
  const structures: StructuralPiece[] = [];
  const handledStones: HandledStones = { hand: null, dropped: [] };
  let player = new THREE.Group();
  let world = { heightAt: () => 2 };
  let point: THREE.Vector3 | null = new THREE.Vector3(8, 2, 9);
  let hud = false;
  let problem: string | null = null;
  const toast = vi.fn();
  const preview = createBuildPreview({
    scene, input, buildTarget, structures, handledStones,
    get player() { return player; },
    get world() { return world; },
    gameplayBlocked: () => false,
    createBuilding: () => {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
      return group;
    },
    updateBuildTarget: (x, z) => { buildAim.set(x, z); buildTarget.set(x, 2, z); },
    selectedPiece: () => ({ id: 'preview', kind: 'floor', x: buildTarget.x, y: buildTarget.y, z: buildTarget.z, level: 0, rotation: 0, open: false }),
    placementIssue: () => problem,
    pointerOverHud: () => hud,
    terrainPoint: () => point,
    toast,
  });
  return {
    preview, input, scene, buildTarget, handledStones, elements, toast,
    setPlayer: (next: THREE.Group) => { player = next; },
    setWorld: (height: number) => { world = { heightAt: () => height }; },
    setPoint: (next: THREE.Vector3 | null) => { point = next; },
    setHud: (value: boolean) => { hud = value; },
    setProblem: (value: string | null) => { problem = value; },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('construction preview', () => {
  it('refuses a right-hand stone and otherwise creates and disposes its own ghost', () => {
    const f = fixture();
    f.handledStones.hand = 'right';
    f.preview.selectBuild('floor');
    expect(f.preview.ghost).toBeNull();
    expect(f.toast).toHaveBeenCalledWith('Move or put away the stone before building');
    f.handledStones.hand = null;
    f.preview.selectBuild('floor');
    const ghost = f.preview.ghost!;
    const mesh = ghost.children.find(child => child instanceof THREE.Mesh) as THREE.Mesh;
    const disposeGeometry = vi.spyOn(mesh.geometry, 'dispose');
    const disposeMaterial = vi.spyOn(mesh.material as THREE.Material, 'dispose');
    expect(ghost.parent).toBe(f.scene);
    expect(f.elements.get('#placementStatus')?.textContent).toBe('Ready to place');
    f.preview.selectBuild('storage');
    expect(ghost.parent).toBeNull();
    expect(disposeGeometry).toHaveBeenCalledOnce();
    expect(disposeMaterial).toHaveBeenCalledOnce();
    expect(f.preview.ghost?.parent).toBe(f.scene);
    f.preview.removeGhost();
    expect(f.preview.ghost).toBeNull();
  });

  it('rejects HUD and missing-terrain aims, then updates the selected terrain target and feedback', () => {
    const f = fixture();
    f.preview.selectBuild('floor');
    f.setHud(true);
    expect(f.preview.aimBuilding(1, 2)).toBe(false);
    expect(f.input.targetOnTerrain).toBe(false);
    f.setHud(false);
    f.setPoint(null);
    expect(f.preview.aimBuilding(1, 2)).toBe(false);
    f.setPoint(new THREE.Vector3(8, 2, 9));
    f.setProblem('Choose dry ground');
    expect(f.preview.aimBuilding(1, 2)).toBe(true);
    expect(f.buildTarget.toArray()).toEqual([8, 2, 9]);
    expect(f.elements.get('#placementStatus')?.textContent).toBe('Choose dry ground');
    expect(f.elements.get('#placementStatus')?.classes.has('invalid')).toBe(true);
  });

  it('uses the resettable player and world for later selections and animated placement', () => {
    const f = fixture();
    const replacement = new THREE.Group();
    replacement.position.set(20, 1, 30);
    f.setPlayer(replacement);
    f.preview.selectBuild('storage');
    expect(f.buildTarget.x).toBe(20);
    expect(f.buildTarget.z).toBe(34);
    f.setWorld(7);
    f.preview.update(0.1);
    expect(f.preview.ghost?.position.y).toBe(7);
  });
});
