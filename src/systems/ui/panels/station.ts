import type { Inventory } from '../../../gameplay';
import { repairStation, takeStationPart, takeStationSupply, type ServiceStation } from '../../../service-station';

export function renderStationPanel() {
  return `  <div id="stationPanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="stationTitle">
    <div class="station-header"><h2 id="stationTitle">OLD SERVICE STATION</h2>
      <button id="closeStation" class="close" aria-label="Close service station">×</button></div>
    <p id="stationStatus"></p>
    <button id="stationPart" class="secondary">TAKE REPAIR PART</button>
    <button id="stationFood" class="secondary">TAKE FOOD</button>
    <button id="stationSuppliesWater" class="secondary">TAKE WATER SUPPLY</button>
    <button id="stationRepair" class="secondary">REPAIR WATER POINT · 4 WOOD + 2 STONE</button>
    <button id="stationWater" class="secondary">DRAW WATER</button>
    <details><summary>READ THE CREW'S NOTE</summary><p>The last crew closed the water valve before leaving. The forest returned before they did.</p></details>
  </div>
`;
}

interface StationPanelDependencies {
  station(): ServiceStation | null;
  resources: Inventory;
  packRoom(): number;
  updateResources(): void;
  toast(message: string): void;
  save(): void;
}

export function installStationPanel(deps: StationPanelDependencies) {
  function close() {
    document.querySelector('#stationPanel')!.classList.add('hidden');
  }

  function refresh() {
    const station = deps.station();
    if (!station) return;
    const repair = station.part === 'installed' ? 'Water point repaired' : station.part === 'carried'
      ? 'Repair part carried · bring 4 wood and 2 stone' : 'Find the repair part · bring 4 wood and 2 stone';
    document.querySelector('#stationStatus')!.textContent =
      `${repair}. Food ${station.food} · Water supply ${station.suppliesWater} · Pump water ${station.water}`;
    document.querySelector<HTMLButtonElement>('#stationPart')!.disabled = station.part !== 'available';
    document.querySelector<HTMLButtonElement>('#stationFood')!.disabled = station.food === 0;
    document.querySelector<HTMLButtonElement>('#stationSuppliesWater')!.disabled = station.suppliesWater === 0;
    document.querySelector<HTMLButtonElement>('#stationRepair')!.disabled = station.part === 'installed';
    document.querySelector<HTMLButtonElement>('#stationWater')!.disabled = station.part !== 'installed' || station.water === 0;
  }

  document.querySelector('#closeStation')!.addEventListener('click', close);
  document.querySelector('#stationPart')!.addEventListener('click', () => {
    const station = deps.station();
    if (!station) return;
    const result = takeStationPart(station, deps.packRoom());
    if (result !== 'taken') { deps.toast(result === 'full' ? 'Pack full · The repair part stays here' : 'Repair part already taken'); return; }
    deps.updateResources();
    refresh();
    deps.toast('Repair part taken');
    deps.save();
  });
  for (const [selector, kind] of [['#stationFood', 'food'], ['#stationSuppliesWater', 'suppliesWater'], ['#stationWater', 'water']] as const) {
    document.querySelector(selector)!.addEventListener('click', () => {
      const station = deps.station();
      if (!station) return;
      const result = takeStationSupply(station, deps.resources, kind, deps.packRoom());
      if (result !== 'taken') {
        deps.toast(result === 'full' ? 'Pack full · Supplies stay here' : result === 'broken' ? 'Repair the water point first' : 'No supplies left');
        return;
      }
      deps.updateResources();
      refresh();
      deps.toast(kind === 'food' ? 'Food taken' : 'Water taken');
      deps.save();
    });
  }
  document.querySelector('#stationRepair')!.addEventListener('click', () => {
    const station = deps.station();
    if (!station) return;
    const result = repairStation(station, deps.resources);
    if (result !== 'repaired') {
      deps.toast(result === 'part' ? 'Find the repair part first' : result === 'materials' ? 'Need 4 wood and 2 stone' : 'Water point already repaired');
      return;
    }
    deps.updateResources();
    refresh();
    deps.toast('Water point repaired');
    deps.save();
  });

  return {
    close,
    open() {
      refresh();
      document.querySelector('#stationPanel')!.classList.remove('hidden');
      document.querySelector<HTMLButtonElement>('#closeStation')!.focus();
    },
  };
}
