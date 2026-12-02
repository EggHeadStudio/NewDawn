import { DEFAULT_TRUST } from '../../ownership/residence-ownership';
import type { ServiceStation } from '../../../service-station';
import type { NpcJob, NpcState } from '../../npc/taru';

export function renderTaruPanel() {
  return `  <div id="npcPanel" class="panel hidden"><div class="panel-header"><h2>TARU PAMPULA · SURVIVOR</h2><button id="closeNpc" class="close" aria-label="Close survivor menu">×</button></div><p id="npcStatus">A friendly survivor.</p><p id="npcTrust"></p><p id="npcStationHint"></p><button id="npcRecruit" class="primary">RECRUIT</button><button data-job="wood" class="secondary">GATHER WOOD</button><button data-job="stone" class="secondary">GATHER STONE</button><button data-job="idle" class="secondary">REST</button></div>
`;
}

interface TaruPanelDependencies {
  readonly npcState: NpcState;
  readonly serviceStation: ServiceStation | null;
  npcDeliveryAmount(): number;
  deliveryStorageIndex(): number;
  updateObjective(): void;
  saveGame(notify: boolean): Promise<boolean>;
  toast(message: string): void;
}

export function installTaruPanel(deps: TaruPanelDependencies) {
  function refresh() {
    const cargo = deps.npcState.carrying ? `Carrying ${deps.npcDeliveryAmount()} ${deps.npcState.carrying}. ${deps.deliveryStorageIndex() < 0
      ? 'No Storage has room for my delivery. I will keep it and deliver when space is available.'
      : 'Storage has room for my delivery.'}` : 'Build storage for deliveries.';
    const status = deps.npcState.recruited
      ? `Assigned: ${deps.npcState.job}. ${cargo}`
      : 'A friendly survivor. Recruit Taru to assign a gathering task.';
    const element = document.querySelector('#npcStatus')!;
    if (element.textContent !== status) element.textContent = status;
    document.querySelector('#npcStationHint')!.textContent = !deps.serviceStation ? ''
      : deps.serviceStation.part === 'installed' ? 'The water point is working. Its supply is limited, so we should also gather food and water.'
        : deps.serviceStation.part === 'carried' ? 'You have the repair part. I can gather wood and stone for Storage; take 4 wood and 2 stone to the station.'
          : 'There is an old service station near camp. I can gather wood and stone for Storage; take them to the station with its repair part.';
    (document.querySelector('#npcRecruit') as HTMLButtonElement).disabled = deps.npcState.recruited;
    document.querySelector('#npcTrust')!.textContent = `Trust: ${Math.round(deps.npcState.trust ?? DEFAULT_TRUST)}`;
  }

  document.querySelector('#npcRecruit')!.addEventListener('click', async () => {
    deps.npcState.recruited = true;
    refresh();
    deps.updateObjective();
    if (await deps.saveGame(false)) deps.toast('Taru joined your settlement');
  });
  document.querySelectorAll<HTMLButtonElement>('[data-job]').forEach(button => button.addEventListener('click', () => {
    if (!deps.npcState.recruited) { deps.toast('Recruit Taru first'); return; }
    deps.npcState.job = button.dataset.job as NpcJob;
    refresh();
    deps.updateObjective();
  }));
  document.querySelector('#closeNpc')!.addEventListener('click', () => document.querySelector('#npcPanel')!.classList.add('hidden'));

  return { refresh };
}
