import type { ConstructionInputState } from '../../../game/construction-input';

export function renderTerrainToolbar() {
  return `  <div id="terrainToolbar" class="tool-toolbar hidden" aria-label="Terrain tools">
    <strong>TERRAIN</strong>
    <div class="tool-actions">
      <button data-terrain="lower" class="selected">DIG</button><button data-terrain="raise">RAISE</button>
      <button data-terrain="flatten">FLATTEN</button><button data-terrain="smooth">SMOOTH</button>
      <button data-terrain="slope">SLOPE</button>
    </div>
    <label>Brush <input id="terrainBrush" type="range" min="1" max="8" step="1" value="3"></label>
    <small id="terrainStatus">Drag or tap ground to edit</small>
    <button id="terrainUndo" class="secondary">UNDO</button><button id="terrainExit" class="secondary">EXIT TOOL</button>
  </div>
`;
}

export function installTerrainToolbar(constructionInput: ConstructionInputState, undoTerrain: () => void) {
  document.querySelectorAll<HTMLButtonElement>('[data-terrain]').forEach(button => button.addEventListener('click', () => {
    constructionInput.terrainOperation = button.dataset.terrain as typeof constructionInput.terrainOperation;
    document.querySelectorAll('[data-terrain]').forEach(candidate => candidate.classList.toggle('selected', candidate === button));
    if (constructionInput.terrainOperation === 'slope') document.querySelector('#terrainStatus')!.textContent = 'Slope smoothing: drag to shape a ramp';
  }));
  document.querySelector('#terrainBrush')!.addEventListener('input', event => {
    constructionInput.terrainBrush = Number((event.target as HTMLInputElement).value);
    document.querySelector('#terrainStatus')!.textContent = `Brush radius ${constructionInput.terrainBrush}`;
  });
  document.querySelector('#terrainUndo')!.addEventListener('click', () => undoTerrain());
}
