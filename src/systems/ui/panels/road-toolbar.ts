import type { ConstructionInputState } from '../../../game/construction-input';
import type { RoadKind } from '../../../roads';

export function renderRoadToolbar() {
  return `  <div id="roadToolbar" class="tool-toolbar hidden" aria-label="Road construction">
    <strong>ROAD</strong>
    <div class="tool-actions"><button data-road="dirt" class="selected">DIRT</button><button data-road="gravel">GRAVEL · 2 STONE</button><button data-road="stone">STONE · 4 STONE</button><button data-road="paving">PAVING · 4 STONE</button></div>
    <small id="roadStatus">Aim at the ground and click or tap to grade and place</small>
    <button id="roadExit" class="secondary">EXIT TOOL</button>
  </div>
`;
}

export function installRoadToolbar(constructionInput: ConstructionInputState) {
  document.querySelectorAll<HTMLButtonElement>('[data-road]').forEach(button => button.addEventListener('click', () => {
    constructionInput.roadKind = button.dataset.road as RoadKind;
    document.querySelectorAll('[data-road]').forEach(candidate => candidate.classList.toggle('selected', candidate === button));
  }));
}
