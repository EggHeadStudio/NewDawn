import { STORAGE_CAPACITY } from '../../../storage';

export function renderStoragePanel() {
  return `  <div id="storagePanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="storageTitle">
    <div class="panel-header"><h2 id="storageTitle">STORAGE</h2>
      <button id="closeStorage" class="close" aria-label="Close storage">×</button></div>
    <p id="storageCapacity"></p><progress id="storageFill" max="${STORAGE_CAPACITY}" value="0" aria-label="Storage capacity"></progress>
    <p id="storagePackCapacity"></p>
    <button id="depositAll" class="secondary">DEPOSIT ALL THAT FITS</button>
    <button id="takeAll" class="secondary">TAKE ALL THAT FITS</button>
    <p>Deposit → storage · Take → Pack · one unit per press</p>
    <div id="storageItems"></div>
  </div>
`;
}
