import type { MineralInventory } from '../../../economy';
import type { Inventory, Tool } from '../../../gameplay';
import { startSmelting, type Ingots, type SmeltableOre, type SmeltingJob } from '../../../smelting';

export function renderSmelterPanel() {
  return `  <div id="smelterPanel" class="panel hidden"><div class="panel-header"><h2>SMELTER &amp; FURNACE</h2><button id="closeSmelter" class="close" aria-label="Close smelter">×</button></div><p id="smelterStatus"></p><button data-smelt="ironOre" class="secondary">IRON INGOT · 2 IRON ORE + 1 COAL</button><button data-smelt="copperOre" class="secondary">COPPER INGOT · 2 COPPER ORE + 1 COAL</button><button data-smelt="sand" class="secondary">GLASS · 2 SAND + 1 COAL</button><button id="forgePickaxe" class="secondary">IRON PICKAXE · 2 IRON + 2 WOOD</button><p>Close this panel to let production run. The iron pickaxe doubles mineral yield.</p></div>
`;
}

interface SmelterRecord {
  smelting?: SmeltingJob;
}

interface SmelterPanelDependencies {
  minerals: MineralInventory;
  ingots: Ingots;
  resources: Inventory;
  tools: readonly Tool[];
  ironPickaxe(): boolean;
  setIronPickaxe(): void;
  updateResources(): void;
  toast(message: string): void;
  save(): void;
}

export function installSmelterPanel<T extends SmelterRecord>(deps: SmelterPanelDependencies) {
  let active: T | null = null;

  function refresh() {
    const job = active?.smelting;
    document.querySelector('#smelterStatus')!.textContent = job
      ? `Processing ${job.ore}: ${Math.ceil(job.remaining)} seconds remaining.`
      : `Ready. Iron: ${deps.ingots.iron} · Copper: ${deps.ingots.copper} · Glass: ${deps.ingots.glass}`;
  }

  function close() {
    document.querySelector('#smelterPanel')!.classList.add('hidden');
  }

  document.querySelector('#closeSmelter')!.addEventListener('click', close);
  document.querySelectorAll<HTMLButtonElement>('[data-smelt]').forEach(button => button.addEventListener('click', () => {
    if (!active) return;
    if (active.smelting) { deps.toast('Smelter is busy'); return; }
    const job = startSmelting(deps.minerals, active.smelting, button.dataset.smelt as SmeltableOre);
    if (!job) { deps.toast('Need 2 material and 1 coal'); return; }
    active.smelting = job;
    deps.updateResources();
    refresh();
    deps.toast('Smelting started');
    deps.save();
  }));
  document.querySelector('#forgePickaxe')!.addEventListener('click', () => {
    if (deps.ironPickaxe()) { deps.toast('Iron pickaxe already forged'); return; }
    if (!deps.tools.includes('pickaxe')) { deps.toast('Craft a basic pickaxe first'); return; }
    if (deps.ingots.iron < 2 || deps.resources.wood < 2) { deps.toast('Need 2 iron ingots and 2 wood'); return; }
    deps.ingots.iron -= 2;
    deps.resources.wood -= 2;
    deps.setIronPickaxe();
    deps.updateResources();
    refresh();
    deps.toast('Iron pickaxe forged');
    deps.save();
  });

  return {
    select(record: T) { active = record; refresh(); },
    isActive(record: T) { return active === record; },
    clear() { active = null; },
    show() { document.querySelector('#smelterPanel')!.classList.remove('hidden'); },
    close,
  };
}
