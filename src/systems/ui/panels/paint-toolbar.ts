import { paintColors } from '../../../paint';

export function renderPaintToolbar() {
  return `  <div id="paintToolbar" class="tool-toolbar hidden" aria-label="Building paint">
    <strong>PAINT</strong>
    <button id="paintPalette" class="secondary" type="button" aria-expanded="true">COLORS</button>
    <div class="paint-presets">
      ${Object.entries(paintColors).map(([key, preset]) => `<button data-paint="${key}" style="--paint:${preset.color}" title="${preset.label}" aria-label="${preset.label}"></button>`).join('')}
      <button id="paintErase" title="Restore original color" aria-label="Restore original color">ORIGINAL</button>
    </div>
    <small id="paintStatus">Select a color, then click or tap an object</small>
    <button id="paintUndo" class="secondary">UNDO</button><button id="paintExit" class="secondary">EXIT TOOL</button>
  </div>
`;
}
