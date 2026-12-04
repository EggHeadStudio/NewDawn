import type { Group } from 'three';
import type { StructureOwner } from '../../../construction';
import { planetDistanceMeters } from '../../../planet';
import {
  STORAGE_CAPACITY, carryingCapacity, emptyStock, stockKeys, stockRoom, stockTotal,
  takeAll, transferStock, type ResourceStock, type StockKey,
} from '../../../storage';
import { refreshStorageVisual } from '../../storage/visual';
import { reinforceStorage, storageCapacity, storageShelfCost } from '../../storage/stock-use';
import { icon, type IconName } from '../icons';

export function renderStoragePanel() {
  return `  <div id="storagePanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="storageTitle">
    <div class="panel-header"><h2 id="storageTitle">STORAGE</h2>
      <button id="closeStorage" class="close" aria-label="Close storage">×</button></div>
    <p><span id="storageOwner"></span> · <span>Shared supplies</span></p>
    <p id="storageCapacity"></p><progress id="storageFill" max="${STORAGE_CAPACITY}" value="0" aria-label="Storage capacity"></progress>
    <p id="storagePackCapacity"></p>
    <button id="reinforceStorage" class="secondary"></button>
    <button id="depositAll" class="secondary">DEPOSIT ALL THAT FITS</button>
    <button id="takeAll" class="secondary">TAKE ALL THAT FITS</button>
    <p>Deposit → storage · Take → Pack · one unit per press</p>
    <div id="storageItems"></div>
  </div>
`;
}

interface StorageRecord {
  x: number;
  z: number;
  contents?: ResourceStock;
  owner?: StructureOwner;
  storageShelves?: 1 | 2;
}

interface StoragePanelDependencies<T extends StorageRecord> {
  buildings: readonly Group[];
  buildingRecords: readonly T[];
  playerPosition(): { x: number; z: number };
  backpackEquipped(): boolean;
  currentPack(): ResourceStock;
  stationPartLoad(): number;
  ownerName?(owner: StructureOwner): string;
  applyPack(stock: ResourceStock): void;
  updateResources(): void;
  toast(message: string): void;
  save(): void;
}

const stockLabels: Record<StockKey, string> = {
  wood: 'Wood', stone: 'Stone', food: 'Food', water: 'Water', clay: 'Clay', sand: 'Sand',
  coal: 'Coal', copperOre: 'Copper ore', ironOre: 'Iron ore', limestone: 'Limestone',
  iron: 'Iron ingots', copper: 'Copper ingots', glass: 'Glass', throwingStones: 'Throwing stones',
};

export function installStoragePanel<T extends StorageRecord>(deps: StoragePanelDependencies<T>) {
  let active: T | null = null;

  function close() {
    active = null;
    document.querySelector('#storagePanel')!.classList.add('hidden');
  }

  function refresh() {
    if (!active) return;
    const contents = active.contents ??= emptyStock();
    const model = deps.buildings[deps.buildingRecords.indexOf(active)];
    if (!model) {
      console.error('Storage model missing for the active building');
      close();
      deps.toast('Storage is unavailable');
      return;
    }
    refreshStorageVisual(model, contents);
    document.querySelector('#storageOwner')!.textContent = `Owner: ${active.owner
      ? deps.ownerName?.(active.owner) ?? (active.owner === 'player' ? 'Player' : active.owner) : 'Unclaimed'}`;
    const pack = deps.currentPack();
    const stored = stockTotal(contents);
    const storageLimit = storageCapacity(active);
    document.querySelector('#storageCapacity')!.textContent = `Storage ${stored}/${storageLimit} units`;
    const fill = document.querySelector<HTMLProgressElement>('#storageFill')!;
    fill.max = storageLimit;
    fill.value = stored;
    const cost = storageShelfCost(active);
    const reinforce = document.querySelector<HTMLButtonElement>('#reinforceStorage')!;
    reinforce.textContent = cost ? `REINFORCE SHELVES · ${cost.wood} wood + ${cost.iron} iron · +1200 capacity` : 'SHELVES FULLY REINFORCED';
    reinforce.disabled = !cost || (active.owner !== undefined && active.owner !== 'player') || pack.wood < cost.wood || pack.iron < cost.iron;
    const capacity = carryingCapacity(deps.backpackEquipped());
    document.querySelector('#storagePackCapacity')!.textContent = `Pack ${stockTotal(pack) + deps.stationPartLoad()}/${capacity} units`;
    const grid = document.querySelector('#storageItems')!;
    if (!grid.children.length) {
      grid.innerHTML = stockKeys.map(key => {
        const image: IconName = key === 'wood' || key === 'stone' || key === 'food' || key === 'water' ? key
          : key === 'throwingStones' ? 'stones' : key === 'iron' || key === 'copper' || key === 'glass' ? 'ingot' : 'mineral';
        return `<div class="storage-row" data-stock="${key}"><div>${icon(image)}<span>${stockLabels[key]}<small data-count></small></span></div>
          <button data-deposit="${key}" aria-label="Deposit one ${stockLabels[key]}">↓</button>
          <button data-take="${key}" aria-label="Take one ${stockLabels[key]}">↑</button></div>`;
      }).join('');
    }
    for (const key of stockKeys) {
      const row = grid.querySelector(`[data-stock="${key}"]`)!;
      row.querySelector('[data-count]')!.textContent = `Pack ${pack[key]} · Stored ${contents[key]}`;
      row.querySelector<HTMLButtonElement>('[data-deposit]')!.disabled = pack[key] <= 0 || stockRoom(contents, storageLimit) < Math.min(1, pack[key]);
      row.querySelector<HTMLButtonElement>('[data-take]')!.disabled = contents[key] <= 0 || stockRoom(pack, capacity - deps.stationPartLoad()) < Math.min(1, contents[key]);
    }
    document.querySelector<HTMLButtonElement>('#depositAll')!.disabled = stockTotal(pack) === 0 || stockRoom(contents, storageLimit) === 0;
    document.querySelector<HTMLButtonElement>('#takeAll')!.disabled = stockTotal(contents) === 0 || stockRoom(pack, capacity - deps.stationPartLoad()) === 0;
  }

  function transfer(key?: StockKey, take = false) {
    if (!active || !deps.buildingRecords.includes(active)
      || planetDistanceMeters(active, deps.playerPosition()) >= 3.2) {
      close();
      deps.toast('Move closer to Storage');
      return;
    }
    const contents = active.contents ??= emptyStock();
    const pack = deps.currentPack();
    const capacity = carryingCapacity(deps.backpackEquipped()) - deps.stationPartLoad();
    const amount = key === undefined ? take ? takeAll(contents, pack, capacity) : takeAll(pack, contents, storageCapacity(active))
      : take ? transferStock(contents, pack, key, 1, capacity)
      : transferStock(pack, contents, key, 1, storageCapacity(active));
    if (amount === 0) { deps.toast(take ? 'Pack full or no stored resources' : 'Storage full or nothing to deposit'); return; }
    deps.applyPack(pack);
    deps.updateResources();
    deps.toast(`${take ? 'Taken' : 'Deposited'} ${amount}${key ? ` ${stockLabels[key]}` : ' resource units'}`);
    deps.save();
  }

  document.querySelector('#closeStorage')!.addEventListener('click', close);
  document.querySelector('#depositAll')!.addEventListener('click', () => transfer());
  document.querySelector('#takeAll')!.addEventListener('click', () => transfer(undefined, true));
  document.querySelector('#reinforceStorage')!.addEventListener('click', () => {
    if (!active || !deps.buildingRecords.includes(active) || planetDistanceMeters(active, deps.playerPosition()) >= 3.2) {
      close();
      deps.toast('Move closer to Storage');
      return;
    }
    const pack = deps.currentPack();
    if (!reinforceStorage(active, pack)) { deps.toast('Shelves need paid materials and your own or unclaimed Storage'); return; }
    deps.applyPack(pack);
    deps.updateResources();
    refresh();
    deps.toast(`Shelves reinforced · ${storageCapacity(active)} capacity`);
    deps.save();
  });
  document.querySelector('#storageItems')!.addEventListener('click', event => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button') : null;
    const key = button?.dataset.deposit ?? button?.dataset.take;
    if (key && stockKeys.some(candidate => candidate === key)) transfer(key as StockKey, button?.dataset.take !== undefined);
  });

  return {
    open(record: T) {
      active = record;
      active.contents ??= emptyStock();
      document.querySelector('#storagePanel')!.classList.remove('hidden');
      refresh();
      document.querySelector<HTMLButtonElement>('#closeStorage')!.focus();
    },
    isActive(record: T) { return active === record; },
    close,
    refresh,
  };
}
