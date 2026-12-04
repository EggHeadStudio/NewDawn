import type { MineralInventory } from '../../../economy';
import type { ConstructionInputState } from '../../../game/construction-input';
import type { PlayerMotionState } from '../../../game/player-motion';
import type { GameSessionState } from '../../../game/session';
import type { VehicleMotionState } from '../../../game/vehicle-motion';
import { craftTool, type Inventory, type Tool } from '../../../gameplay';
import type { HandledStones } from '../../../handled-stones';
import type { OnboardingState } from '../../../onboarding';
import type { Ingots } from '../../../smelting';
import { canRemoveBackpack, carryingCapacity, PACK_CAPACITY, POCKET_CAPACITY, type ResourceStock } from '../../../storage';
import { consume, distillWater, type Needs } from '../../../survival';
import { craftTorch, toggleTorchEquipment, toggleTorchFlame, type TorchState } from '../../fire/torch';
import { icon, type IconName } from '../icons';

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
    <h3>FIRE BUCKET</h3>
    <div class="pack-grid">
      <button id="craftBucket" class="pack-action" aria-label="Craft bucket, 3 wood">${icon('water')}<strong>Craft bucket</strong><small>3 wood</small></button>
      <button id="fillBucket" class="pack-action" aria-label="Fill bucket at the shore">${icon('water')}<strong>Fill bucket</strong><small>At the shore</small></button>
      <button id="pourBucket" class="pack-action" aria-label="Pour bucket on nearby fire">${icon('water')}<strong>Pour water</strong><small>On nearest fire</small></button>
    </div>
    <p id="bucketStatus" aria-live="polite"></p>
    <h3>RESOURCES</h3><div id="basicInventory" class="pack-grid pack-items"></div>
    <h3>MINERALS &amp; MATERIALS</h3><div id="mineralInventory" class="pack-grid pack-items"></div>
  </div>
`;
}

interface PackVisibilityDependencies {
  session: Pick<GameSessionState, 'paused'>;
  vehicleMotion: Pick<VehicleMotionState, 'driving'>;
  constructionInput: Pick<ConstructionInputState, 'buildMode'>;
  playerMotion: Pick<PlayerMotionState, 'climbing'>;
  readonly onboarding: OnboardingState;
  closeResourceDetails(): void;
  releasePointerLock(): void;
  setToolHub(open: boolean): void;
  refreshEquipmentPanel(): void;
  updateObjective(): void;
  saveGame(notify: boolean): Promise<boolean>;
  clearMovement(): void;
}

export function installPackVisibility(deps: PackVisibilityDependencies) {
  document.querySelector('#inventoryButton')!.addEventListener('click', () => {
    if (deps.session.paused || deps.vehicleMotion.driving || deps.constructionInput.buildMode || deps.playerMotion.climbing
      || !document.querySelector('#npcPanel')!.classList.contains('hidden')
      || !document.querySelector('#ainoPanel')!.classList.contains('hidden')
      || !document.querySelector('#storagePanel')!.classList.contains('hidden')
      || !document.querySelector('#stationPanel')!.classList.contains('hidden')
      || !document.querySelector('#smelterPanel')!.classList.contains('hidden')) return;
    (0, deps.closeResourceDetails)();
    (0, deps.releasePointerLock)();
    (0, deps.setToolHub)(false);
    (0, deps.refreshEquipmentPanel)();
    document.querySelector('#craftPanel')!.classList.toggle('hidden');
    if (!document.querySelector('#craftPanel')!.classList.contains('hidden') && deps.onboarding.mode === 'guide' && !deps.onboarding.openedPack) {
      deps.onboarding.openedPack = true;
      (0, deps.updateObjective)();
      void (0, deps.saveGame)(false);
    }
    (0, deps.clearMovement)();
  });
  document.querySelector('#closeCraft')!.addEventListener('click', () => document.querySelector('#craftPanel')!.classList.add('hidden'));
}

interface PackEquipmentDependencies {
  resources: Inventory;
  minerals: MineralInventory;
  tools: Tool[];
  torch: TorchState;
  handledStones: Pick<HandledStones, 'hand'>;
  backpackEquipped: boolean;
  currentPack(): ResourceStock;
  packTotal(): number;
  setBackpackVisible(equipped: boolean): void;
  equipWeapon(tool: Tool): boolean;
  updateResources(): void;
  toast(message: string): void;
  save(): void;
}

export function installPackEquipment(deps: PackEquipmentDependencies) {
  document.querySelectorAll<HTMLButtonElement>('[data-craft]').forEach(button => button.addEventListener('click', () => {
    const tool = button.dataset.craft as Tool;
    if (deps.tools.includes(tool)) { deps.toast('Already crafted'); return; }
    if (deps.handledStones.hand === 'right') { deps.toast('Move or put away the stone before crafting a tool'); return; }
    if (!craftTool(deps.resources, deps.tools, tool)) { deps.toast('Not enough resources'); return; }
    deps.equipWeapon(tool);
    deps.updateResources();
    deps.toast(`${tool} crafted`);
    deps.save();
  }));

  function refresh() {
    const backpack = document.querySelector<HTMLButtonElement>('#equipBackpack')!;
    backpack.setAttribute('aria-pressed', String(deps.backpackEquipped));
    backpack.querySelector('small')!.textContent = deps.backpackEquipped ? 'Worn' : 'Not worn';
    document.querySelector('#backpackStatus')!.textContent =
      `Backpack: ${deps.backpackEquipped ? 'worn' : 'not worn'}. Carrying limit: ${carryingCapacity(deps.backpackEquipped)} resource units. Tools and equipment use no space.`;
    document.querySelector('#torchStatus')!.textContent = !deps.torch.crafted ? 'Torch: not crafted'
      : !deps.torch.equipped ? 'Torch: unequipped' : deps.torch.lit ? 'Torch: equipped and burning' : 'Torch: equipped and extinguished';
    const craft = document.querySelector<HTMLButtonElement>('#craftTorch')!;
    const equip = document.querySelector<HTMLButtonElement>('#equipTorch')!;
    const ignite = document.querySelector<HTMLButtonElement>('#igniteTorch')!;
    craft.disabled = deps.torch.crafted;
    equip.disabled = !deps.torch.crafted;
    ignite.disabled = !deps.torch.equipped;
    equip.querySelector('strong')!.textContent = deps.torch.equipped ? 'Unequip' : 'Equip';
    ignite.querySelector('strong')!.textContent = deps.torch.lit ? 'Extinguish' : 'Ignite';
    equip.setAttribute('aria-pressed', String(deps.torch.equipped));
    ignite.setAttribute('aria-pressed', String(deps.torch.lit));
  }

  document.querySelector('#equipBackpack')!.addEventListener('click', () => {
    if (deps.backpackEquipped && (!canRemoveBackpack(deps.currentPack()) || deps.packTotal() > POCKET_CAPACITY)) {
      deps.toast(`Cannot remove backpack · Carry ${POCKET_CAPACITY} units or fewer. Deposit resources in Storage.`);
      return;
    }
    deps.backpackEquipped = !deps.backpackEquipped;
    deps.setBackpackVisible(deps.backpackEquipped);
    deps.updateResources();
    deps.toast(deps.backpackEquipped ? 'Backpack equipped' : 'Backpack unequipped');
    deps.save();
  });
  document.querySelector('#craftTorch')!.addEventListener('click', () => {
    if (!craftTorch(deps.torch, deps.resources, deps.minerals)) { deps.toast('Need 2 wood and 1 coal'); return; }
    deps.updateResources();
    refresh();
    deps.toast('Torch crafted');
    deps.save();
  });
  document.querySelector('#equipTorch')!.addEventListener('click', () => {
    if (!deps.torch.equipped && deps.handledStones.hand === 'left') { deps.toast('Move or put away the stone before equipping the torch'); return; }
    if (!toggleTorchEquipment(deps.torch)) { deps.toast('Craft a torch first'); return; }
    refresh();
    deps.toast(deps.torch.equipped ? 'Torch equipped' : 'Torch unequipped');
    deps.save();
  });
  document.querySelector('#igniteTorch')!.addEventListener('click', () => {
    if (!toggleTorchFlame(deps.torch)) { deps.toast('Equip a torch first'); return; }
    refresh();
    deps.toast(deps.torch.lit ? 'Torch lit' : 'Torch extinguished');
    deps.save();
  });

  return { refresh };
}

interface PackSurvivalDependencies {
  needs: Needs;
  resources: Inventory;
  nearWater(): boolean;
  updateResources(): void;
  toast(message: string): void;
  save(): void;
}

export function installPackSurvival(deps: PackSurvivalDependencies) {
  function refresh() {
    const hunger = Math.ceil(deps.needs.hunger);
    const thirst = Math.ceil(deps.needs.thirst);
    const status = `Fullness ${hunger}% · Hydration ${thirst}%`;
    document.querySelector('#needsHud')!.textContent = `◒ ${hunger}% · 💧 ${thirst}%`;
    document.querySelector('#needsHud')!.setAttribute('aria-label', status);
    document.querySelector('#needsStatus')!.textContent = status;
  }

  for (const [selector, kind] of [['#eatFood', 'food'], ['#drinkWater', 'water']] as const) {
    document.querySelector(selector)!.addEventListener('click', () => {
      if (!consume(deps.needs, deps.resources, kind)) {
        deps.toast(deps.resources[kind] <= 0 ? (kind === 'food' ? 'No food in Pack' : 'No water in Pack')
          : (kind === 'food' ? 'Not hungry' : 'Not thirsty'));
        return;
      }
      deps.updateResources();
      deps.toast(kind === 'food' ? 'Food eaten' : 'Water drunk');
      deps.save();
    });
  }
  document.querySelector('#distillWater')!.addEventListener('click', () => {
    const nearWater = deps.nearWater();
    if (!distillWater(deps.resources, nearWater)) {
      deps.toast(nearWater ? 'Need 1 wood to distil water' : 'Move close to water to distil');
      return;
    }
    deps.updateResources();
    deps.toast('Distilled 1 water using 1 wood');
    deps.save();
  });

  return { refresh };
}

interface PackInventoryDependencies {
  resources: Inventory;
  minerals: MineralInventory;
  ingots: Ingots;
  tools: Tool[];
  readonly stones: number;
  readonly ironPickaxe: boolean;
  readonly backpackEquipped: boolean;
  readonly health: number;
  readonly carryingStationPart: boolean;
  packTotal(): number;
}

export function createPackInventoryRefresh(deps: PackInventoryDependencies) {
  return () => {
    document.querySelector('#resourceCounts')!.innerHTML =
      `<div><b>🌲</b><span>${deps.resources.wood}</span></div><div><b>◆</b><span>${deps.resources.stone}</span></div><div><b>◒</b><span>${deps.resources.food}</span></div><div><b>💧</b><span>${deps.resources.water}</span></div>`;
    document.querySelector('#resourceSummary')!.textContent = `🌲 ${deps.resources.wood} · ◆ ${deps.resources.stone}`;
    const total = deps.packTotal();
    const capacity = carryingCapacity(deps.backpackEquipped);
    document.querySelector('#packCapacity')!.textContent = `Pack ${total}/${capacity} units${total > capacity ? ` · Over capacity: deposit resources${deps.backpackEquipped ? '' : ' or equip backpack'} to collect more` : ''}`;
    const fill = document.querySelector<HTMLProgressElement>('#packFill')!;
    fill.max = capacity;
    fill.value = total;
    document.querySelector('#packHud')!.textContent = `${total}/${capacity}`;
    document.querySelector('#packHud')!.setAttribute('aria-label', `Pack ${total} of ${capacity} resource units`);
    (document.querySelector('#healthBar') as HTMLElement).style.width = `${deps.health}%`;
    const item = (name: string, count: number, image: IconName) =>
      `<div class="pack-item">${icon(image)}<span>${name} <b>${count}</b></span></div>`;
    document.querySelector('#basicInventory')!.innerHTML =
      item('wood', deps.resources.wood, 'wood') + item('stone', deps.resources.stone, 'stone')
      + item('food', deps.resources.food, 'food') + item('water', deps.resources.water, 'water') + item('throwing stones', deps.stones, 'stones')
      + (deps.carryingStationPart ? item('repair part', 1, 'mineral') : '');
    document.querySelector('#mineralInventory')!.innerHTML =
      item('clay', deps.minerals.clay, 'mineral') + item('sand', deps.minerals.sand, 'mineral')
      + item('coal', deps.minerals.coal, 'mineral') + item('copper ore', deps.minerals.copperOre, 'mineral')
      + item('iron ore', deps.minerals.ironOre, 'mineral') + item('limestone', deps.minerals.limestone, 'mineral')
      + item('iron ingots', deps.ingots.iron, 'ingot') + item('copper ingots', deps.ingots.copper, 'ingot')
      + item('glass', deps.ingots.glass, 'glass') + (deps.ironPickaxe ? item('iron pickaxe', 1, 'pickaxe') : '');
    document.querySelector('#toolStatus')!.textContent = `Tools: saw${deps.tools.length ? `, ${deps.tools.join(', ')}` : ''}`;
    document.querySelectorAll<HTMLButtonElement>('[data-craft]').forEach(button => {
      button.disabled = deps.tools.includes(button.dataset.craft as Tool);
    });
  };
}
