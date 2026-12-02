import type { ConstructionInputState } from '../../../game/construction-input';
import { paintColors, type PaintPreset } from '../../../paint';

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

interface PaintToolbarDependencies {
  input: ConstructionInputState;
  updatePaintSelection(): void;
  setPaintPalette(expanded: boolean): void;
  undoPaint(): void;
}

export function installPaintToolbar(deps: PaintToolbarDependencies) {
  const { input: constructionInput, updatePaintSelection, setPaintPalette, undoPaint } = deps;
  document.querySelectorAll<HTMLButtonElement>('[data-paint]').forEach(button => button.addEventListener('click', () => {
    constructionInput.paintPreset = button.dataset.paint as PaintPreset;
    constructionInput.paintErase = false;
    updatePaintSelection();
    setPaintPalette(false);
    document.querySelector('#paintStatus')!.textContent = `${paintColors[constructionInput.paintPreset].label} selected`;
  }));
  document.querySelector('#paintErase')!.addEventListener('click', () => {
    constructionInput.paintErase = true;
    updatePaintSelection();
    setPaintPalette(false);
    document.querySelector('#paintStatus')!.textContent = 'Original color selected';
  });
  document.querySelector('#paintPalette')!.addEventListener('click', () => {
    setPaintPalette(document.querySelector('#paintToolbar')!.classList.contains('palette-collapsed'));
  });
  document.querySelector('#paintUndo')!.addEventListener('click', () => undoPaint());
}
