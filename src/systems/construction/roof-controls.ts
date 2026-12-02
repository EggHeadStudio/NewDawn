import type { Group, Vector2, Vector3 } from 'three';
import { snapPiece, type RoofStyle, type StructuralPiece } from '../../construction';
import type { ConstructionInputState } from '../../game/construction-input';
import type { RoofState } from '../../game/roof-state';
import { coverRoofWithClay, reshapeRoof, type RoofAxis, type RoofRequest } from '../../roof';
import { isPieceKind } from '../ui/panels/build';

interface RoofControlDependencies {
  readonly input: ConstructionInputState;
  readonly buildPreview: { readonly ghost: Group | null };
  readonly buildAim: Vector2;
  readonly buildTarget: Vector3;
  readonly structures: StructuralPiece[];
  readonly mineralInventory: { clay: number; coal: number };
  autoRoof: boolean;
  roofStyle: RoofStyle;
  roofAxis: RoofAxis;
  gameplayBlocked(): boolean;
  updateBuildTarget(x: number, z: number): void;
  updatePlacement(): void;
  selectedPiece(): StructuralPiece;
  reconcileRoofs(request: RoofRequest): string | null;
  refreshConstruction(): void;
  updateResources(retryRoof?: boolean): void;
  toast(message: string): void;
  saveGame(notify: boolean): Promise<boolean>;
}

export function syncRoofControls(state: RoofState, root: Pick<Document, 'querySelector'> = document) {
  (root.querySelector('#autoRoof') as HTMLInputElement).checked = state.autoRoof;
  (root.querySelector('#roofStyle') as HTMLSelectElement).value = state.roofStyle;
  (root.querySelector('#roofAxis') as HTMLSelectElement).value = state.roofAxis;
}

export function installRoofControls(deps: RoofControlDependencies) {
  const {
    input: constructionInput, buildPreview, buildAim, buildTarget, structures, mineralInventory,
    gameplayBlocked, updateBuildTarget, updatePlacement, selectedPiece, reconcileRoofs,
    refreshConstruction, updateResources, toast, saveGame,
  } = deps;
  document.querySelector('#autoOrient')!.addEventListener('click', () => {
    constructionInput.manualBuildOrientation = false;
    updateBuildTarget(buildAim.x, buildAim.y);
    updatePlacement();
  });
  document.querySelector<HTMLInputElement>('#autoRoof')!.addEventListener('change', event => {
    deps.autoRoof = (event.target as HTMLInputElement).checked;
    if (deps.autoRoof && buildPreview.ghost && isPieceKind(constructionInput.buildKind)) {
      const result = reconcileRoofs(selectedPiece());
      refreshConstruction();
      updateResources();
      if (result) toast(result);
    }
    void saveGame(false);
  });
  document.querySelector<HTMLSelectElement>('#roofStyle')!.addEventListener('change', event => {
    deps.roofStyle = (event.target as HTMLSelectElement).value as RoofStyle;
    void saveGame(false);
  });
  document.querySelector<HTMLSelectElement>('#roofAxis')!.addEventListener('change', event => {
    deps.roofAxis = (event.target as HTMLSelectElement).value as RoofAxis;
    void saveGame(false);
  });
  document.querySelector('#applyRoof')!.addEventListener('click', () => {
    if (!buildPreview.ghost || gameplayBlocked() || !isPieceKind(constructionInput.buildKind)) return;
    const cell = snapPiece('floor', buildAim.x, buildAim.y, 0);
    const result = reshapeRoof(structures, { y: buildTarget.y, level: constructionInput.buildLevel, style: deps.roofStyle, axis: deps.roofAxis }, cell.x, cell.z);
    if (result.status === 'changed') {
      refreshConstruction();
      toast(result.fallback ? 'Irregular room: using a connected single-slope roof · 0 wood' : 'Roof reshaped · 0 wood');
      void saveGame(false);
    } else {
      toast(result.status === 'upper-conflict' ? 'Upper structure blocks a pitched roof'
        : result.status === 'adjacent-roof' ? 'Adjacent room roof blocks reshaping; remove it first'
        : result.status === 'incomplete' ? 'Room needs a complete automatic roof before reshaping'
          : result.status === 'too-large' ? 'Room too large for roof planning' : 'Aim inside an enclosed room');
    }
  });
  document.querySelector('#tileRoof')!.addEventListener('click', () => {
    if (!buildPreview.ghost || gameplayBlocked() || !isPieceKind(constructionInput.buildKind)) return;
    const cell = snapPiece('floor', buildAim.x, buildAim.y, 0);
    const roof = structures.find(piece => piece.kind === 'roof' && piece.x === cell.x && piece.z === cell.z
      && Math.abs(piece.y - buildTarget.y) < 0.05);
    const result = coverRoofWithClay(roof, mineralInventory);
    if (result === 'covered') {
      refreshConstruction();
      updateResources(false);
      toast('Roof tiled · 2 clay and 1 coal');
      void saveGame(false);
    } else toast(result === 'no-roof' ? 'Aim at an existing roof'
      : result === 'already-covered' ? 'Roof already tiled' : 'Need 2 clay and 1 coal');
  });
}
