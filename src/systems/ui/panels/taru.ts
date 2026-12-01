export function renderTaruPanel() {
  return `  <div id="npcPanel" class="panel hidden"><div class="panel-header"><h2>TARU PAMPULA · SURVIVOR</h2><button id="closeNpc" class="close" aria-label="Close survivor menu">×</button></div><p id="npcStatus">A friendly survivor.</p><p id="npcTrust"></p><p id="npcStationHint"></p><button id="npcRecruit" class="primary">RECRUIT</button><button data-job="wood" class="secondary">GATHER WOOD</button><button data-job="stone" class="secondary">GATHER STONE</button><button data-job="idle" class="secondary">REST</button></div>
`;
}
