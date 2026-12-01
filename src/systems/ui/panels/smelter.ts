export function renderSmelterPanel() {
  return `  <div id="smelterPanel" class="panel hidden"><div class="panel-header"><h2>SMELTER &amp; FURNACE</h2><button id="closeSmelter" class="close" aria-label="Close smelter">×</button></div><p id="smelterStatus"></p><button data-smelt="ironOre" class="secondary">IRON INGOT · 2 IRON ORE + 1 COAL</button><button data-smelt="copperOre" class="secondary">COPPER INGOT · 2 COPPER ORE + 1 COAL</button><button data-smelt="sand" class="secondary">GLASS · 2 SAND + 1 COAL</button><button id="forgePickaxe" class="secondary">IRON PICKAXE · 2 IRON + 2 WOOD</button><p>Close this panel to let production run. The iron pickaxe doubles mineral yield.</p></div>
`;
}
