import type { Inventory } from '../../../gameplay';
import { DEFAULT_TRUST } from '../../ownership/residence-ownership';
import type { WorkerRuntime } from '../../npc/runtime';
import { recruitAutonomousNpc, workerDisplayName, workerIdentity, type AutonomousOrder, type WorkerState } from '../../npc/workers';
import type { BuilderMaterial } from '../../npc/home-state';
import { npcHomeStages } from '../../npc/home-state';
import type { NpcSupplyTransferResult } from '../../npc/builder-transfer';
import { newNpcProduction, NPC_JOB_CAPACITY } from '../../npc/production';
import { stockTotal } from '../../../storage';

export function renderWorkerPanel() {
  return `  <div id="ainoPanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="ainoTitle">
    <div class="station-header"><h2 id="ainoTitle">AINO · SURVIVOR</h2><button id="closeAino" class="close" aria-label="Close Aino menu">×</button></div>
    <p id="ainoStatus"></p><p id="workerDetails" class="hidden"></p>
    <button id="ainoRecruit" class="primary">RECRUIT AINO</button><button id="ainoGiveWater" class="secondary">GIVE WATER</button>
    <p id="workerTrust"></p>
    <button data-aino-order="follow" class="secondary">FOLLOW ME</button><button data-aino-order="stay" class="secondary">STAY HERE</button>
    <button data-aino-order="work" class="secondary">WORK INDEPENDENTLY</button>
    <div id="workerProfession">
      <button data-worker-job="stone" class="secondary">GATHER / BUILD</button>
      <button data-worker-job="water" class="secondary">WATER CARRIER · 1 WOOD → 1 WATER</button>
      <p id="workerJobStock" data-no-translate></p>
      <button id="workerRecoverJobStock" class="secondary">RETURN WORK SUPPLIES</button>
    </div>
    <div id="workerSupplies" class="hidden">
      <p id="workerBuilding" data-no-translate></p>
      <button data-worker-supply="wood" class="secondary">GIVE 1 WOOD</button>
      <button data-worker-supply="stone" class="secondary">GIVE 1 STONE</button>
      <button data-worker-supply="glass" class="secondary">GIVE 1 GLASS</button>
      <button data-worker-supply="saw" class="secondary">MAKE SAW · 2 WOOD + 2 IRON</button>
    </div>
    <button id="ainoLoot" class="secondary hidden">TAKE AINO'S STONE</button>
    <button id="ainoLootFood" class="secondary hidden">TAKE AINO'S FOOD</button>
    <button id="ainoLootWater" class="secondary hidden">TAKE WATER</button>
    <button id="workerCarryBody" class="secondary hidden">CARRY BODY</button><p id="workerPersonality" class="hidden"></p></div>
`;
}

interface WorkerPanelDependencies {
  selectedWorkerEntry(): { state: WorkerState; runtime: Pick<WorkerRuntime, 'blockedTime'> } | undefined;
  resources: Inventory;
  packCanCollect(amount: number): boolean;
  canFollow?(id: string): boolean;
  carryBody?(id: WorkerState['id']): boolean;
  transferSupply?(id: string, material: BuilderMaterial | 'saw'): NpcSupplyTransferResult;
  updateResources(): void;
  saveGame(notify: boolean): Promise<boolean>;
  toast(message: string): void;
}

export function installWorkerPanel(deps: WorkerPanelDependencies) {
  document.querySelector('#closeAino')!.addEventListener('click', () => document.querySelector('#ainoPanel')!.classList.add('hidden'));

  function refresh() {
    const state = deps.selectedWorkerEntry()?.state;
    if (!state) return;
    const name = workerDisplayName(state);
    const messages = {
      resting: `${name} is resting`, waiting: `${name} is waiting`, gathering: `${name} is gathering stone`, scouting: `${name} is exploring`,
      delivering: `${name} is carrying stone to storage`, eating: `${name} is looking for food`,
      drinking: `${name} is looking for water`, following: `${name} is following you`, fleeing: `${name} is fleeing`,
      building: `${name} is building a home`,
      sheltering: `${name} is seeking shelter`,
    } as const;
    const dead = (state.health ?? 100) <= 0;
    const angry = (state.grudgeSeconds ?? 0) > 0;
    document.querySelector('#ainoTitle')!.textContent = `${name.toUpperCase()} · SURVIVOR`;
    document.querySelector('#closeAino')!.setAttribute('aria-label', `Close ${name} menu`);
    document.querySelector('#ainoRecruit')!.textContent = `RECRUIT ${name.toUpperCase()}`;
    document.querySelector('#ainoLoot')!.textContent = `TAKE ${name.toUpperCase()}'S STONE`;
    document.querySelector('#ainoLootFood')!.textContent = `TAKE ${name.toUpperCase()}'S FOOD`;
    document.querySelector('#ainoStatus')!.textContent = dead ? `${name} has died`
      : angry ? `${name} remembers your attack and refuses to join` : messages[state.activity];
    const details = document.querySelector('#workerDetails')!;
    details.classList.remove('hidden');
    details.textContent = `${name} · ${state.activity} · fullness ${Math.round(state.hunger)} · hydration ${Math.round(state.thirst ?? 100)} · stone ${state.carrying} · food ${state.inventory?.food ?? 0} · water ${state.inventory?.water ?? 0} · health ${Math.round(state.health ?? 100)}`;
    document.querySelector('#workerTrust')!.textContent = `Trust: ${Math.round(state.trust ?? DEFAULT_TRUST)}`;
    const personality = workerIdentity(state)?.personality;
    const description = document.querySelector('#workerPersonality')!;
    description.classList.toggle('hidden', !personality);
    description.textContent = personality === 'prepared' ? 'Prepared: normally seeks food and water below 60'
      : personality === 'patient' ? 'Patient: normally seeks food and water below 50' : '';
    (document.querySelector('#ainoRecruit') as HTMLButtonElement).disabled = dead || angry || state.order !== undefined;
    document.querySelectorAll<HTMLButtonElement>('[data-aino-order]').forEach(button => {
      button.disabled = dead || angry || state.order === undefined;
      button.setAttribute('aria-pressed', String(button.dataset.ainoOrder === state.order));
    });
    document.querySelectorAll<HTMLButtonElement>('[data-worker-job]').forEach(button => {
      button.disabled = dead || angry || state.order === undefined;
      button.setAttribute('aria-pressed', String(button.dataset.workerJob === (state.production && !state.production.paused ? 'water' : 'stone')));
    });
    const cargo = state.production?.cargo;
    document.querySelector('#workerJobStock')!.textContent = cargo
      ? `Work pack ${stockTotal(cargo)}/${NPC_JOB_CAPACITY} · wood ${cargo.wood} · water ${cargo.water} · ${state.production?.paused ? 'paused' : 'owned Storage → dry shore → home Storage; return work supplies before night shelter'}`
      : 'Gather stone / build with counted supplies';
    const recover = document.querySelector<HTMLButtonElement>('#workerRecoverJobStock')!;
    recover.classList.toggle('hidden', !cargo || !stockTotal(cargo));
    recover.disabled = angry || !cargo || !deps.packCanCollect(cargo.wood + cargo.water);
    document.querySelector('#ainoLoot')!.classList.toggle('hidden', !dead || state.carrying === 0);
    document.querySelector('#ainoLootFood')!.classList.toggle('hidden', !dead || !state.inventory?.food);
    document.querySelector('#ainoLootWater')!.classList.toggle('hidden', !dead || !state.inventory?.water);
    document.querySelector('#workerCarryBody')!.classList.toggle('hidden', !dead || !deps.carryBody);
    const giveWater = document.querySelector<HTMLButtonElement>('#ainoGiveWater')!;
    giveWater.classList.toggle('hidden', dead);
    giveWater.disabled = angry || deps.resources.water < 1 || (state.inventory?.water ?? 0) >= 2;
    document.querySelector('#workerSupplies')!.classList.toggle('hidden', dead || !deps.transferSupply);
    const finnish = document.documentElement.lang === 'fi';
    const home = state.homeBuild;
    const homeLabel = home?.version === 2 ? (finnish ? 'Kaksihuoneinen koti' : 'Two-room home') : (finnish ? 'Koti' : 'Home');
    document.querySelector('#workerBuilding')!.textContent = finnish
      ? `${homeLabel} ${home?.stage ?? 0}/${npcHomeStages(home?.version ?? 2)} · puu ${state.inventory?.wood ?? 0} · kivi ${state.inventory?.stone ?? 0} · lasi ${state.inventory?.glass ?? 0} · saha ${state.equipment?.saw ? 'kyllä' : 'ei'}`
      : `${homeLabel} ${home?.stage ?? 0}/${npcHomeStages(home?.version ?? 2)} · wood ${state.inventory?.wood ?? 0} · stone ${state.inventory?.stone ?? 0} · glass ${state.inventory?.glass ?? 0} · saw ${state.equipment?.saw ? 'yes' : 'no'}`;
    document.querySelectorAll<HTMLButtonElement>('[data-worker-supply]').forEach(button => {
      button.disabled = dead || angry || (button.dataset.workerSupply === 'saw' && Boolean(state.equipment?.saw));
    });
  }

  document.querySelectorAll<HTMLButtonElement>('[data-worker-job]').forEach(button => button.addEventListener('click', async () => {
    const entry = deps.selectedWorkerEntry();
    if (!entry || entry.state.order === undefined || (entry.state.health ?? 100) <= 0 || (entry.state.grudgeSeconds ?? 0) > 0) return;
    if (button.dataset.workerJob === 'water') {
      entry.state.production ??= newNpcProduction();
      entry.state.production.paused = false;
    } else if (entry.state.production) entry.state.production.paused = true;
    entry.runtime.blockedTime = 0;
    refresh();
    await deps.saveGame(false);
  }));
  document.querySelector('#workerRecoverJobStock')!.addEventListener('click', async () => {
    const state = deps.selectedWorkerEntry()?.state, cargo = state?.production?.cargo;
    if (!state || !cargo || (state.grudgeSeconds ?? 0) > 0 || !deps.packCanCollect(cargo.wood + cargo.water)) return;
    deps.resources.wood += cargo.wood; deps.resources.water += cargo.water;
    cargo.wood = 0; cargo.water = 0;
    state.production!.workSeconds = 0;
    deps.updateResources(); refresh();
    await deps.saveGame(false);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-worker-supply]').forEach(button => button.addEventListener('click', async () => {
    const state = deps.selectedWorkerEntry()?.state;
    if (!state || !deps.transferSupply) return;
    const material = button.dataset.workerSupply;
    if (material !== 'wood' && material !== 'stone' && material !== 'glass' && material !== 'saw') throw new Error('Unknown building supply');
    const result = deps.transferSupply(state.id, material);
    if (!result.ok) {
      const errors = {
        'invalid-amount': 'Invalid supply amount', 'worker-unavailable': 'Survivor cannot receive supplies now',
        'already-equipped': 'Survivor already has a saw', 'pack-full': 'Survivor building pack is full (6 units)',
        'insufficient-stock': 'Not enough materials in Pack', 'out-of-reach': 'Move closer to the survivor',
        blocked: 'A wall or obstacle blocks the handover',
      };
      deps.toast(errors[result.reason]);
      return;
    }
    refresh();
    if (await deps.saveGame(false)) deps.toast('Building supply given to survivor');
  }));
  document.querySelector('#ainoRecruit')!.addEventListener('click', async () => {
    const state = deps.selectedWorkerEntry()?.state;
    if (!state) return;
    const name = workerDisplayName(state);
    if (!recruitAutonomousNpc(state)) {
      deps.toast((state.grudgeSeconds ?? 0) > 0
        ? `${name} remembers your attack and refuses to join` : `${name} is too hungry to join`);
      return;
    }
    refresh();
    if (await deps.saveGame(false)) deps.toast(`${name} joined your settlement`);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-aino-order]').forEach(button => button.addEventListener('click', async () => {
    const entry = deps.selectedWorkerEntry();
    if (!entry || entry.state.order === undefined || (entry.state.health ?? 100) <= 0
      || (entry.state.grudgeSeconds ?? 0) > 0) return;
    const order = button.dataset.ainoOrder as AutonomousOrder;
    if (order === 'follow' && deps.canFollow && !deps.canFollow(entry.state.id)) {
      deps.toast('Settlement follower limit reached. Propose a new limit in the Atlas.'); return;
    }
    entry.state.order = order;
    entry.runtime.blockedTime = 0;
    refresh();
    await deps.saveGame(false);
  }));
  document.querySelector('#workerCarryBody')!.addEventListener('click', () => {
    const state = deps.selectedWorkerEntry()?.state;
    if (state && (state.health ?? 100) <= 0 && deps.carryBody?.(state.id)) {
      document.querySelector('#ainoPanel')!.classList.add('hidden');
    }
  });
  document.querySelector('#ainoLoot')!.addEventListener('click', async () => {
    const state = deps.selectedWorkerEntry()?.state;
    if (!state || (state.health ?? 100) > 0 || !state.carrying || !deps.packCanCollect(state.carrying)) return;
    deps.resources.stone += state.carrying;
    state.carrying = 0;
    deps.updateResources();
    refresh();
    if (await deps.saveGame(false)) deps.toast(`${workerDisplayName(state)}'s stone recovered`);
  });
  document.querySelector('#ainoLootFood')!.addEventListener('click', async () => {
    const state = deps.selectedWorkerEntry()?.state;
    const food = state?.inventory?.food ?? 0;
    if (!state || (state.health ?? 100) > 0 || !food || !deps.packCanCollect(food)) return;
    deps.resources.food += food;
    state.inventory!.food = 0;
    deps.updateResources();
    refresh();
    if (await deps.saveGame(false)) deps.toast(`${workerDisplayName(state)}'s food recovered`);
  });
  document.querySelector('#ainoGiveWater')!.addEventListener('click', async () => {
    const state = deps.selectedWorkerEntry()?.state;
    if (!state || (state.health ?? 100) <= 0 || (state.grudgeSeconds ?? 0) > 0
      || deps.resources.water < 1 || (state.inventory?.water ?? 0) >= 2) return;
    deps.resources.water--;
    state.inventory ??= { food: 0 };
    state.inventory.water = (state.inventory.water ?? 0) + 1;
    deps.updateResources();
    refresh();
    if (await deps.saveGame(false)) deps.toast('Water given to survivor');
  });
  document.querySelector('#ainoLootWater')!.addEventListener('click', async () => {
    const state = deps.selectedWorkerEntry()?.state;
    const water = state?.inventory?.water ?? 0;
    if (!state || (state.health ?? 100) > 0 || !water || !deps.packCanCollect(water)) return;
    deps.resources.water += water;
    state.inventory!.water = 0;
    deps.updateResources();
    refresh();
    if (await deps.saveGame(false)) deps.toast('Survivor water recovered');
  });

  return { refresh };
}
