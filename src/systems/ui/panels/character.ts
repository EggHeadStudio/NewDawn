import type { Outfit } from '../../../assets';
import { appearanceLabels, appearanceOptions, type CharacterAppearance } from '../../../appearance';
import { CharacterPreview } from '../../../character-preview';

export function renderCharacterPanel() {
  return `    <div id="characterPanel" class="character-panel hidden" role="dialog" aria-modal="true" aria-labelledby="characterTitle">
      <div class="character-card">
        <div class="character-preview-wrap">
          <h2 id="characterTitle">YOUR SURVIVOR</h2>
          <canvas id="characterPreview" aria-label="3D character preview. Drag to rotate."></canvas>
          <div class="preview-controls"><button id="previewLeft" type="button" aria-label="Rotate character left">←</button><span>DRAG TO ROTATE</span><button id="previewRight" type="button" aria-label="Rotate character right">→</button></div>
        </div>
        <div class="character-options"><h3>APPEARANCE</h3><div id="appearanceFields"></div><button id="finishCharacter" class="primary" type="button">DONE</button></div>
      </div>
    </div>
`;
}

interface CharacterPanelDependencies {
  appearance: CharacterAppearance;
  outfit: Outfit;
}

export function installCharacterPanel(deps: CharacterPanelDependencies) {
  let preview: CharacterPreview | undefined;
  const appearanceFields = document.querySelector<HTMLDivElement>('#appearanceFields')!;
  for (const key of Object.keys(appearanceOptions) as Array<keyof CharacterAppearance>) {
    const label = document.createElement('label');
    label.textContent = appearanceLabels[key];
    const select = document.createElement('select');
    select.id = `appearance-${key}`;
    for (const value of appearanceOptions[key]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value.charAt(0).toUpperCase() + value.slice(1);
      select.append(option);
    }
    select.value = deps.appearance[key];
    select.addEventListener('change', () => {
      const value = appearanceOptions[key].find(option => option === select.value);
      if (!value) return;
      deps.appearance = { ...deps.appearance, [key]: value };
      deps.outfit = deps.appearance.outfit;
      syncOutfitButtons();
      preview?.setAppearance(deps.appearance);
    });
    label.append(select);
    appearanceFields.append(label);
  }
  function syncOutfitButtons() {
    document.querySelectorAll<HTMLButtonElement>('#outfits button').forEach(button => button.classList.toggle('selected', button.dataset.outfit === deps.outfit));
    (document.querySelector('#appearance-outfit') as HTMLSelectElement).value = deps.outfit;
  }

  document.querySelector('#customizeCharacter')!.addEventListener('click', () => {
    document.querySelector('#characterPanel')!.classList.remove('hidden');
    if (!preview) preview = new CharacterPreview(document.querySelector<HTMLCanvasElement>('#characterPreview')!);
    preview.setAppearance(deps.appearance);
  });
  document.querySelector('#finishCharacter')!.addEventListener('click', () => document.querySelector('#characterPanel')!.classList.add('hidden'));
  document.querySelector('#previewLeft')!.addEventListener('click', () => preview?.rotate(-Math.PI / 4));
  document.querySelector('#previewRight')!.addEventListener('click', () => preview?.rotate(Math.PI / 4));

  return {
    installOutfitButtons() {
      document.querySelectorAll<HTMLButtonElement>('#outfits button').forEach(button => button.addEventListener('click', () => {
        deps.outfit = button.dataset.outfit as Outfit;
        deps.appearance = { ...deps.appearance, outfit: deps.outfit };
        syncOutfitButtons();
        preview?.setAppearance(deps.appearance);
      }));
    },
    render(now: number) {
      if (preview && !document.querySelector('#characterPanel')!.classList.contains('hidden')) preview.render(now);
    },
    dispose() {
      preview?.dispose();
      preview = undefined;
    },
  };
}
