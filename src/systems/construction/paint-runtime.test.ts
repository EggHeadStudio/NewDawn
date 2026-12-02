import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { createConstructionInputState } from '../../game/construction-input';
import { paintColors, type SurfacePaint } from '../../paint';
import type { RoadSegment } from '../../roads';
import { createPaintRuntime, type PaintHistoryEntry } from './paint-runtime';

type Building = { paintColor?: string };

function fixture() {
  const input = createConstructionInputState();
  input.paintPreset = 'blue';
  const surfacePaint: SurfacePaint[] = [];
  const paintHistory: PaintHistoryEntry<Building>[] = [];
  const buildingRecords: Building[] = [];
  const status = { textContent: '' };
  const calls: string[] = [];
  const runtime = createPaintRuntime<Building>({
    input, surfacePaint, paintHistory, buildingRecords,
    getStatusElement: () => status,
    paintBuilding: (_model, color) => { calls.push(`paint:${color}`); },
    refreshConstruction: () => { calls.push('refresh'); },
    toast: message => { calls.push(`toast:${message}`); },
    saveGame: async notify => { calls.push(`save:${notify}`); return true; },
  });
  return { input, surfacePaint, paintHistory, buildingRecords, status, calls, runtime };
}

describe('construction paint runtime', () => {
  it('paints a piece and restores a detached snapshot of its previous strokes', () => {
    const f = fixture();
    const piece: StructuralPiece = { id: 'wall', kind: 'wall', x: 0, y: 1, z: 0, level: 0, rotation: 0, open: false };
    const prior: SurfacePaint = { pieceId: piece.id, surface: 'front', color: '#123456',
      strokes: [{ x: 0.3, y: 0.4, size: 0.1, color: '#654321' }] };
    f.surfacePaint.push(prior);
    f.runtime.paintTarget({ category: 'piece', piece });
    expect(f.surfacePaint[0].wholeColor).toBe(paintColors.blue.color);
    expect(f.status.textContent).toBe('Painted Blue paint');
    prior.strokes[0].x = 0.9;
    f.runtime.undoPaint();
    expect(f.surfacePaint).toEqual([{ pieceId: 'wall', surface: 'front', color: '#123456',
      strokes: [{ x: 0.3, y: 0.4, size: 0.1, color: '#654321' }] }]);
    expect(f.calls).toEqual(['refresh', 'save:false', 'refresh', 'save:false']);
  });

  it('restores a building color only while the same record remains in the world', () => {
    const f = fixture();
    const record: Building = { paintColor: '#123456' };
    const model = new THREE.Group();
    f.buildingRecords.push(record);
    f.runtime.paintTarget({ category: 'building', record, model });
    expect(record.paintColor).toBe(paintColors.blue.color);
    f.runtime.undoPaint();
    expect(record.paintColor).toBe('#123456');
    expect(f.calls).toEqual([`paint:${paintColors.blue.color}`, 'refresh', 'save:false',
      'paint:#123456', 'refresh', 'save:false']);
    f.runtime.paintTarget({ category: 'building', record, model });
    f.buildingRecords.splice(0, 1);
    f.runtime.undoPaint();
    expect(record.paintColor).toBe(paintColors.blue.color);
    expect(f.calls.filter(call => call === 'paint:#123456')).toHaveLength(1);
  });

  it('rejects road paint and leaves history and saves untouched', () => {
    const f = fixture();
    const road: RoadSegment = { id: 'road', kind: 'paving', x: 0, z: 0, height: 1, rotation: 0, width: 2 };
    f.runtime.paintTarget({ category: 'road', road });
    expect(f.status.textContent).toBe('Roads cannot be painted');
    expect(f.paintHistory).toEqual([]);
    expect(f.calls).toEqual([]);
    f.runtime.undoPaint();
    expect(f.calls).toEqual(['toast:No paint edit to undo']);
  });
});
