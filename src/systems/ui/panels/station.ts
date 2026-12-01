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
