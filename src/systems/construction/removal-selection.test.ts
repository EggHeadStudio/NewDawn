import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { planBuildingRemoval, planPieceRemoval, planRoadRemoval, type RemovableBuilding } from '../../construction-removal';
import type { RoadSegment } from '../../roads';
import { emptyStock } from '../../storage';
import { positionRemovalOutline } from './removal-outline';
import { removalTargetKey, type RemovalTarget } from './removal-picker';
import { createRemovalSelection } from './removal-selection';

type Building = RemovableBuilding & { x: number; y: number; z: number };
type Target = RemovalTarget<Building>;

function fixture() {
  const frame: StructuralPiece = { id: 'frame', kind: 'doorframe', x: 0, y: 0, z: 0, level: 0, rotation: 0, open: false };
  const door: StructuralPiece = { ...frame, id: 'door', kind: 'door' };
  const structures = [frame, door];
  const state = { room: 12, ground: 0, revision: 1, time: 0, picked: null as Target | null, invalid: false };
  const name = { textContent: '' };
  const status = { textContent: '', classList: { toggle: (_token: string, force?: boolean) => (state.invalid = Boolean(force)) } };
  const outline = new THREE.Group();
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial());
  const fill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  const piecePlan = vi.fn((id: string, pieces: readonly StructuralPiece[], room: number) =>
    planPieceRemoval(id, pieces, room, () => state.ground));
  const pick = vi.fn(() => state.picked);
  const selection = createRemovalSelection<Building>({
    structures, catalog: [{ kind: 'doorframe', name: 'Door frame' }, { kind: 'storage', name: 'Storage' }],
    removalOutline: outline, removalOutlineLines: lines, removalOutlineFill: fill,
    renderOrigin: new THREE.Vector3(),
    get constructionRevision() { return state.revision; },
    removalTargetKey, packRoom: () => state.room, planPieceRemoval: piecePlan, planBuildingRemoval, planRoadRemoval,
    pickRemovalTarget: pick, positionRemovalOutline, getNameElement: () => name, getStatusElement: () => status,
    now: () => state.time,
  });
  return { frame, door, structures, state, name, status, outline, lines, fill, piecePlan, pick, selection };
}

describe('removal selection', () => {
  it('shows the same support refusal as demolition before a wall is removed', () => {
    const f = fixture();
    f.state.ground = 1;
    const north: StructuralPiece = { id: 'north', kind: 'wall', x: 0, y: 1, z: -1, level: 0, rotation: 0, open: false };
    const south: StructuralPiece = { ...north, id: 'south', z: 1 };
    const upper: StructuralPiece = { ...north, id: 'upper', kind: 'floor', y: 3.4, z: 0, level: 1 };
    f.structures.splice(0, f.structures.length, north, south, upper);
    f.selection.setRemovalTarget({ category: 'piece', piece: north });
    expect(f.status.textContent).toBe('Remove supported floors before this piece');
    expect(f.state.invalid).toBe(true);
  });

  it('caches a piece decision until the structure revision, Pack room or object changes', () => {
    const f = fixture();
    const target: Target = { category: 'piece', piece: f.frame };
    f.selection.setRemovalTarget(target);
    f.selection.setRemovalTarget(target);
    expect(f.piecePlan).toHaveBeenCalledTimes(1);
    expect(f.status.textContent).toBe('Remove the door before its frame');
    expect(f.state.invalid).toBe(true);
    expect(f.lines.material.color.getHexString()).toBe('ff8b76');
    f.structures.pop();
    f.state.revision++;
    f.selection.setRemovalTarget(target);
    expect(f.piecePlan).toHaveBeenCalledTimes(2);
    expect(f.status.textContent).toBe('Click or tap to remove');
    expect(f.state.invalid).toBe(false);
    f.state.room = 0;
    f.selection.setRemovalTarget(target);
    expect(f.piecePlan).toHaveBeenCalledTimes(3);
    expect(f.status.textContent).toBe('Free space in Pack for returned materials');
    f.selection.setRemovalTarget({ category: 'piece', piece: { ...f.frame } });
    expect(f.piecePlan).toHaveBeenCalledTimes(4);
  });

  it('expires keyed feedback while retaining the selected target and piece cache', () => {
    const f = fixture();
    f.structures.pop();
    const target: Target = { category: 'piece', piece: f.frame };
    f.selection.showRemovalFeedback(target, 'Temporary feedback', true);
    expect(f.selection.selectedTarget).toBe(target);
    expect(f.status.textContent).toBe('Temporary feedback');
    expect(f.state.invalid).toBe(true);
    expect(f.lines.material.color.getHexString()).toBe('ffe28a');
    f.state.time = 3999;
    f.selection.setRemovalTarget(target);
    expect(f.status.textContent).toBe('Temporary feedback');
    f.state.time = 4000;
    f.selection.setRemovalTarget(target);
    expect(f.status.textContent).toBe('Click or tap to remove');
    expect(f.state.invalid).toBe(false);
    expect(f.piecePlan).toHaveBeenCalledTimes(1);
    f.selection.setRemovalTarget(null);
    expect(f.outline.visible).toBe(false);
    expect(f.selection.selectedTarget).toBeNull();
  });

  it('rechecks Storage and paid roads and aims through the current picker', () => {
    const f = fixture();
    const contents = emptyStock();
    contents.wood = 1;
    const record: Building = { kind: 'storage', x: 1, y: 0, z: 3, contents };
    const building: Target = { category: 'building', model: new THREE.Group(), record };
    f.state.picked = building;
    expect(f.selection.aimRemoval(14, 29)).toBe(building);
    expect(f.pick).toHaveBeenCalledWith(14, 29);
    expect(f.status.textContent).toBe('Empty Storage before removing it');
    contents.wood = 0;
    f.selection.setRemovalTarget(building);
    expect(f.status.textContent).toBe('Click or tap to remove');
    const road: RoadSegment = { id: 'road', kind: 'paving', x: 2, z: 4, height: 0, rotation: 0, width: 2 };
    f.state.room = 1;
    f.selection.setRemovalTarget({ category: 'road', road });
    expect(f.status.textContent).toBe('Free space in Pack for returned materials');
    f.state.room = 2;
    f.selection.setRemovalTarget({ category: 'road', road });
    expect(f.status.textContent).toBe('Click or tap to remove');
    expect(f.name.textContent).toBe('Paving road');
  });
});
