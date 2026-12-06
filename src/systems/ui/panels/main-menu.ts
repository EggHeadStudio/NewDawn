import { renderCharacterPanel } from './character';

export function renderMainMenu(classicFixture: boolean) {
  return `  <div id="menu" class="screen active">
    <div class="menu-vignette"></div>
    <div class="brand"><span>EggHeadStudio</span><h1><img class="brand-logo" src="${import.meta.env.BASE_URL}assets/branding/newdawn-logo.png" width="1024" height="341" alt="NEW DAWN" /></h1></div>
    <div class="menu-card">
      <h2>BEGIN A WORLD</h2>
      <label>World name <input id="worldName" value="Pinehaven"/></label>
      <label>World seed <input id="worldSeed" type="number" value="1847"/></label>
      <label>Character name <input id="playerName" maxlength="24" value="Survivor" autocomplete="off"/></label>
      <label>Introduction <select id="introductionChoice"><option value="guide">Guided introduction</option><option value="free">Free exploration</option></select></label>
      <label>Outfit
        <div id="outfits" class="outfits"><button data-outfit="ember" class="selected">Ember</button><button data-outfit="sage">Sage</button><button data-outfit="azure">Azure</button></div>
      </label>
      <button id="customizeCharacter" class="secondary">CUSTOMIZE CHARACTER</button>
      <button id="newGame" class="primary">${classicFixture ? 'NEW WORLD' : 'NEW EARTH WORLD'}</button>
      <button id="continueGame" class="secondary">CONTINUE</button>
      <button id="exportSave" class="secondary">EXPORT SAVE</button>
      <button id="importSave" class="secondary">IMPORT SAVE</button>
      <button id="menuControls" class="secondary" type="button">CONTROLS GUIDE</button>
      <input id="importSaveFile" class="hidden" type="file" accept=".json,application/json" aria-label="Choose a save file" />
      <button id="installGame" class="secondary hidden">INSTALL GAME</button>
      <p id="iosInstallHint" class="hidden">On iPhone or iPad, use Share → Add to Home Screen for the best full-screen experience.</p>
    </div>
${renderCharacterPanel()}  </div>
`;
}
