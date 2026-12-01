import { PACK_CAPACITY } from '../../../storage';
import { icon } from '../icons';

export function renderPackPanel() {
  return `  <div id="craftPanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="packTitle">
    <div class="panel-header"><h2 id="packTitle">PACK &amp; CRAFTING</h2>
      <button id="closeCraft" class="close" aria-label="Close pack">×</button></div>
    <p id="packCapacity"></p><progress id="packFill" max="${PACK_CAPACITY}" value="0" aria-label="Pack capacity"></progress>
    <h3>SURVIVAL</h3>
    <p id="needsStatus"></p>
    <div class="pack-grid">
      <button id="eatFood" class="pack-action" aria-label="Eat food">${icon('food')}<strong>Eat</strong></button>
      <button id="drinkWater" class="pack-action" aria-label="Drink water">${icon('water')}<strong>Drink</strong></button>
      <button id="distillWater" class="pack-action" aria-label="Distil water at the shore using one wood">${icon('water')}<strong>Distil</strong><small>1 wood · shore</small></button>
    </div>
    <p>Your starter saw is in Tools. Select it to fell trees and saw trunks; gather the cut wood separately. Craft and select a pickaxe in Tools to mine hard deposits.</p>
    <h3>CRAFT</h3>
    <div class="pack-grid">
      <button data-craft="axe" class="pack-action" aria-label="Craft axe, 3 wood and 2 stone">${icon('axe')}<strong>Axe</strong><small>${icon('wood')} 3 ${icon('stone')} 2</small></button>
      <button data-craft="pickaxe" class="pack-action" aria-label="Craft pickaxe, 2 wood and 3 stone">${icon('pickaxe')}<strong>Pickaxe</strong><small>${icon('wood')} 2 ${icon('stone')} 3</small></button>
      <button id="craftTorch" class="pack-action" aria-label="Craft torch, 2 wood and 1 coal">${icon('torch')}<strong>Torch</strong><small>${icon('wood')} 2 ${icon('mineral')} 1</small></button>
    </div>
    <p id="toolStatus" aria-live="polite"></p>
    <h3>EQUIPMENT</h3>
    <div class="pack-grid">
      <button id="equipBackpack" class="pack-action" aria-label="Wear backpack" aria-pressed="true">${icon('pack')}<strong>Backpack</strong><small>Worn</small></button>
      <button id="equipTorch" class="pack-action" aria-pressed="false">${icon('torch')}<strong>Equip</strong><small>Torch</small></button>
      <button id="igniteTorch" class="pack-action" aria-pressed="false">${icon('flame')}<strong>Ignite</strong><small>Torch</small></button>
    </div>
    <p id="backpackStatus" aria-live="polite"></p>
    <p id="torchStatus" aria-live="polite"></p>
    <h3>RESOURCES</h3><div id="basicInventory" class="pack-grid pack-items"></div>
    <h3>MINERALS &amp; MATERIALS</h3><div id="mineralInventory" class="pack-grid pack-items"></div>
  </div>
`;
}
