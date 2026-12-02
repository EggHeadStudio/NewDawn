import type * as THREE from 'three';
import { isFloorPiece } from '../../construction';
import type { ConstructionInputState } from '../../game/construction-input';
import { paintColors, type SurfacePaint } from '../../paint';
import type { RemovalTarget } from './removal-picker';

export interface PaintHistoryEntry<T> {
  paints: SurfacePaint[];
  building?: { record: T; model: THREE.Group; color?: string };
}

interface PaintRuntimeDependencies<T extends { paintColor?: string }> {
  readonly input: Pick<ConstructionInputState, 'paintPreset' | 'paintErase'>;
  readonly surfacePaint: SurfacePaint[];
  readonly paintHistory: PaintHistoryEntry<T>[];
  readonly buildingRecords: readonly T[];
  getStatusElement(): Pick<Element, 'textContent'>;
  paintBuilding(model: THREE.Group, color?: string): void;
  refreshConstruction(): void;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function createPaintRuntime<T extends { paintColor?: string }>(deps: PaintRuntimeDependencies<T>) {
  function paintTarget(target: RemovalTarget<T>) {
    if (target.category === 'road') {
      (0, deps.getStatusElement)().textContent = 'Roads cannot be painted';
      return;
    }
    const paints = deps.surfacePaint.map(item => ({ ...item, strokes: item.strokes.map(stroke => ({ ...stroke })) }));
    const building = target.category === 'building'
      ? { record: target.record, model: target.model, color: target.record.paintColor } : undefined;
    deps.paintHistory.push({ paints, building });
    if (deps.paintHistory.length > 20) deps.paintHistory.shift();
    if (target.category === 'piece') {
      const piece = target.piece;
      let paint = deps.surfacePaint.find(item => item.pieceId === piece.id);
      if (!paint) {
        paint = { pieceId: piece.id, surface: isFloorPiece(piece.kind) || piece.kind === 'roof' ? 'floor' : 'front',
          color: paintColors[deps.input.paintPreset].color, strokes: [] };
        deps.surfacePaint.push(paint);
      }
      paint.wholeColor = deps.input.paintErase ? null : paintColors[deps.input.paintPreset].color;
    } else {
      if (deps.input.paintErase) delete target.record.paintColor;
      else target.record.paintColor = paintColors[deps.input.paintPreset].color;
      (0, deps.paintBuilding)(target.model, target.record.paintColor);
    }
    (0, deps.refreshConstruction)();
    (0, deps.getStatusElement)().textContent = deps.input.paintErase ? 'Original color restored' : `Painted ${paintColors[deps.input.paintPreset].label}`;
    void (0, deps.saveGame)(false);
  }

  function undoPaint() {
    const previous = deps.paintHistory.pop();
    if (!previous) { (0, deps.toast)('No paint edit to undo'); return; }
    deps.surfacePaint.splice(0, deps.surfacePaint.length, ...previous.paints);
    if (previous.building && deps.buildingRecords.includes(previous.building.record)) {
      const { record, model, color } = previous.building;
      if (color) record.paintColor = color;
      else delete record.paintColor;
      (0, deps.paintBuilding)(model, color);
    }
    (0, deps.refreshConstruction)();
    void (0, deps.saveGame)(false);
  }

  return { paintTarget, undoPaint };
}
