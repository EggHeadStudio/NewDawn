import { icon } from '../icons';

export function renderToolHub() {
  return `  <div id="toolHub" class="tool-hub hidden" role="dialog" aria-label="Tool hub">
    <header><strong>TOOL HUB</strong><button id="closeToolHub" aria-label="Close tool hub">×</button></header>
    <div class="tool-hub-grid">
      <button id="inventoryButton" aria-label="Open pack and crafting">${icon('pack')}<span>Pack</span></button>
      <button data-hub="fists" aria-pressed="false">${icon('fists')}<span>Fists</span></button>
      <button data-hub="stick" aria-pressed="false">${icon('stick')}<span>Stick</span></button>
      <button data-hub="axe" aria-pressed="false">${icon('axe')}<span>Axe</span></button>
      <button data-hub="saw" aria-pressed="false">${icon('saw')}<span>Saw</span></button>
      <button data-hub="pickaxe" aria-pressed="false">${icon('pickaxe')}<span>Pickaxe</span></button>
      <button data-hub="stones" aria-pressed="false">${icon('stones')}<span id="stoneHubCount">Stones 0</span></button>
      <button data-hub="terrain">◇<span>Terrain</span></button>
      <button data-hub="paint">◒<span>Paint</span></button>
      <button id="residenceButton" type="button" aria-label="Inspect home">⌂<span>Home</span></button>
      <button id="toolHubRemove" type="button" aria-label="Toggle removal mode" aria-pressed="false">✕<span>Remove</span></button>
      <button id="stonePick" type="button" aria-label="Pick up nearby stone">⬡<span>Pick stone</span></button>
      <button id="stoneSwap" type="button" aria-label="Switch stone hand">↔<span>Swap hand</span></button>
      <button id="stonePack" type="button" aria-label="Move stone between hand and pack">▣<span>Hand / Pack</span></button>
      <button id="stoneDrop" type="button" aria-label="Drop held stone">↓<span>Drop stone</span></button>
    </div>
    <p id="stoneHandlingStatus" role="status" aria-live="polite"></p>
  </div>
`;
}
