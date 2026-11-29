import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { pieceBlocks, type PieceKind, type StructuralPiece } from './construction';
import { CONSTRUCTION_STAGE_DURATION, constructionPhase, ConstructionStages } from './construction-animation';
import { ConstructionRenderer, createRemovedPieceVisual } from './construction-render';
import { type BuildingKind } from './gameplay';
import { type RoadSegment } from './roads';

function piece(id: string, kind: PieceKind = 'wall', x = 0, z = 1): StructuralPiece {
  return { id, kind, x, z, y: 0, level: 0, rotation: 0, open: false };
}

function model(x = 0) {
  const group = new THREE.Group();
  group.position.set(x, 2, 1);
  group.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  return group;
}

describe('transient construction stages', () => {
  it('builds frame then finish, and dismantles finish then frame', () => {
    expect([0, 0.59, 0.6, 1.19, CONSTRUCTION_STAGE_DURATION].map(t => constructionPhase('build', t)))
      .toEqual(['frame', 'frame', 'finished', 'finished', 'done']);
    expect([0, 0.59, 0.6, 1.19, CONSTRUCTION_STAGE_DURATION].map(t => constructionPhase('remove', t)))
      .toEqual(['finished', 'finished', 'frame', 'frame', 'done']);
  });

  it.each(['floor', 'wall', 'doorframe', 'door', 'windowframe', 'window', 'roof', 'stairs'] as PieceKind[])(
    'shows a bounded 3D frame for a new %s while retaining authoritative collision', kind => {
      const target = piece('target', kind);
      const stages = new ConstructionStages();
      stages.startPiece(target, 'build');
      expect(stages.snapshot()[0]).toMatchObject({ kind, direction: 'build', phase: 'frame' });
      expect(stages.hiddenPieceIds()).toEqual(new Set(['target']));
      expect(stages.buildFrames()).toHaveLength(1);
      expect(stages.buildFrames()[0].frame.children.length).toBeGreaterThan(1);
      if (kind === 'wall') expect(pieceBlocks(target, 0, 0, 1)).toBe(true);
      stages.update(0.61);
      expect(stages.snapshot()[0].phase).toBe('finished');
      expect(stages.hiddenPieceIds().size).toBe(0);
      expect(stages.buildFrames()).toHaveLength(0);
      stages.update(0.59);
      expect(stages.snapshot()).toEqual([]);
      expect(target).toEqual(piece('target', kind));
    });

  it('renders pitched roof rafters and an open door in their actual shapes', () => {
    const roof: StructuralPiece = { ...piece('pitched', 'roof', 0, 0), automatic: true,
      roofShape: { style: 'gable', axis: 1, heights: [0, 0.9, 0] } };
    const stages = new ConstructionStages();
    stages.startPiece(roof, 'build');
    const rafters = stages.buildFrames()[0].frame;
    expect(rafters.children.length).toBeGreaterThanOrEqual(9);
    expect(new THREE.Box3().setFromObject(rafters).max.y).toBeGreaterThan(3);
    const roofVisual = createRemovedPieceVisual(roof);
    expect(roofVisual.children[0]).toBeInstanceOf(THREE.Mesh);
    expect((roofVisual.children[0] as THREE.Mesh).geometry.getAttribute('position').count).toBeGreaterThan(24);
    const openDoor = createRemovedPieceVisual({ ...piece('door', 'door'), open: true });
    expect(openDoor.children[0].position.x).toBeCloseTo(-0.725);
    expect(openDoor.children[0].position.z).toBeCloseTo(-0.725);
    expect(openDoor.children[0].rotation.y).toBeCloseTo(Math.PI / 2);
    const window = createRemovedPieceVisual(piece('window', 'window'));
    const material = (window.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
    expect(material.transparent).toBe(true);
    expect(material.opacity).toBeCloseTo(0.38);
  });

  it('keeps a painted piece colored during its finished removal stage', () => {
    const stages = new ConstructionStages();
    stages.startPiece(piece('painted'), 'remove', '#2769ac');
    const full = stages.removalVisuals()[0];
    const material = (full.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
    expect(material.color.getHexString()).toBe('2769ac');
    stages.update(0.61);
    expect(stages.snapshot()[0].phase).toBe('frame');
    stages.clear();
  });

  it.each(['shelter', 'storage', 'lamp', 'generator', 'turbine', 'battery', 'cable', 'smelter', 'torchpost'] as BuildingKind[])(
    'uses a 3D scaffold for %s without replacing its authoritative model', kind => {
      const scene = new THREE.Scene();
      const full = model(6);
      scene.add(full);
      const stages = new ConstructionStages();
      scene.add(stages.group);
      stages.startBuilding(kind, full, 'build');
      expect(full.parent).toBe(scene);
      expect(full.visible).toBe(false);
      const frame = stages.buildFrames()[0].frame;
      expect(frame.children.length).toBeGreaterThan(4);
      expect(frame.position).toEqual(full.position);
      stages.update(0.61);
      expect(full.visible).toBe(true);
      expect(frame.visible).toBe(false);
      stages.update(0.59);
      expect(full.parent).toBe(scene);
      expect(full.visible).toBe(true);
    });

  it('reverses an in-progress build, releases its model and disposes it only after removal', () => {
    const scene = new THREE.Scene();
    const full = model();
    const mesh = full.children[0] as THREE.Mesh;
    let geometryDisposals = 0;
    mesh.geometry.addEventListener('dispose', () => { geometryDisposals++; });
    scene.add(full);
    const stages = new ConstructionStages();
    scene.add(stages.group);
    stages.startBuilding('storage', full, 'build');
    stages.startBuilding('storage', full, 'remove');
    expect(stages.snapshot()).toMatchObject([{ direction: 'remove', phase: 'finished' }]);
    expect(full.parent).toBe(stages.group);
    expect(full.visible).toBe(true);
    expect(stages.removalVisuals()).toContain(full);
    stages.update(0.61);
    expect(stages.snapshot()[0].phase).toBe('frame');
    expect(full.visible).toBe(false);
    expect(stages.removalVisuals()).not.toContain(full);
    expect(stages.removalVisuals()).toHaveLength(1);
    expect(geometryDisposals).toBe(0);
    stages.update(0.59);
    expect(stages.snapshot()).toEqual([]);
    expect(full.parent).toBeNull();
    expect(geometryDisposals).toBe(1);
  });

  it('stages road construction and removal without changing its surface record', () => {
    const road: RoadSegment = { id: 'r', kind: 'gravel', x: 2, z: 0, height: 1, rotation: 0, width: 2 };
    const before = structuredClone(road);
    const stages = new ConstructionStages();
    stages.startRoad(road, 'build');
    expect(stages.roadHidden(road.id)).toBe(true);
    expect(stages.hiddenRoadIds()).toEqual(new Set(['r']));
    stages.update(0.61);
    expect(stages.roadHidden(road.id)).toBe(false);
    const visual = model(road.x);
    stages.startRoad(road, 'remove', visual);
    expect(stages.snapshot()[0]).toMatchObject({ direction: 'remove', phase: 'finished' });
    expect(visual.position).toEqual(new THREE.Vector3(2, 1.035, 0));
    stages.update(0.61);
    expect(stages.snapshot()[0].phase).toBe('frame');
    stages.update(0.59);
    expect(stages.snapshot()).toEqual([]);
    expect(road).toEqual(before);
  });

  it('caps concurrent scaffolds, restores evicted builds and never animates old loaded objects', () => {
    const stages = new ConstructionStages();
    const first = model();
    stages.startBuilding('storage', first, 'build');
    for (let index = 0; index < 48; index++) stages.startPiece(piece(`piece-${index}`), 'build');
    expect(stages.snapshot()).toHaveLength(48);
    expect(first.visible).toBe(true);
    expect(stages.hiddenPieceIds().size).toBe(48);
    stages.clear();
    expect(stages.snapshot()).toEqual([]);
    expect(stages.group.children).toHaveLength(0);
    const reloaded = new ConstructionStages();
    expect(reloaded.snapshot()).toEqual([]);
    expect(reloaded.hiddenPieceIds().size).toBe(0);
  });
});

describe('construction instance targeting', () => {
  it('maps actual instanced hits to the intended piece and respects range and staged hiding', () => {
    const first = piece('first', 'wall', 0, 1);
    const second = piece('second', 'wall', 2, 1);
    const renderer = new ConstructionRenderer();
    renderer.refresh([first, second]);
    const ray = new THREE.Raycaster(new THREE.Vector3(2, 1, 5), new THREE.Vector3(0, 0, -1), 0, 10);
    expect(renderer.raycast(ray).map(hit => hit.piece.id)).toContain('second');
    expect(renderer.raycast(ray).map(hit => hit.piece.id)).not.toContain('first');
    ray.far = 2;
    expect(renderer.raycast(ray)).toEqual([]);
    ray.far = 10;
    renderer.setHiddenPieceIds(new Set(['second']));
    renderer.refresh([first, second]);
    expect(renderer.raycast(ray)).toEqual([]);
    expect(pieceBlocks(second, 2, 0, 1)).toBe(true);
    renderer.setHiddenPieceIds(new Set());
    renderer.refresh([first, second]);
    expect(renderer.raycast(ray)[0]?.piece.id).toBe('second');
  });

  it('maps a pitched roof hit even while its appearance is faded', () => {
    const roof: StructuralPiece = { ...piece('roof', 'roof', 0, 0), automatic: true,
      roofShape: { style: 'gable', axis: 0, heights: [0, 0.9, 0] } };
    const renderer = new ConstructionRenderer();
    renderer.refresh([roof]);
    const ray = new THREE.Raycaster(new THREE.Vector3(0.3, 5, 0), new THREE.Vector3(0, -1, 0), 0, 10);
    expect(renderer.raycast(ray)[0]?.piece.id).toBe('roof');
    renderer.setHiddenPieceIds(new Set(['roof']));
    renderer.refresh([roof]);
    expect(renderer.raycast(ray)).toEqual([]);
    expect(renderer.shelter.coverAt(0, 1, 0)).toBe(true);
  });
});
