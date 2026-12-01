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
