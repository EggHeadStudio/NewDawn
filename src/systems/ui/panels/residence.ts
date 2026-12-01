export function renderResidencePanel() {
  return `  <div id="residencePanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="residenceTitle">
    <div class="panel-header"><h2 id="residenceTitle">HOME</h2><button id="closeResidence" class="close" aria-label="Close home">×</button></div>
    <p id="residenceStatus"></p><p id="residenceSecurity"></p>
    <button id="claimResidence" class="primary hidden">CLAIM HOME</button>
    <p id="residenceOccupants"></p><div id="residenceGifts"></div>
  </div>
`;
}
