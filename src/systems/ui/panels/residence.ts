import type { Group } from 'three';
import { floorSurface, type StructuralPiece, type StructureOwner } from '../../../construction';
import type { SaveData } from '../../../save';
import type { NpcState } from '../../npc/taru';
import { workerDisplayName, type WorkerState } from '../../npc/workers';
import { claimResidence, giftResidence, type ResidenceOwnership } from '../../ownership/residence-ownership';
import { indexResidentialShelter, inspectIndexedResidentialShelter } from '../../ownership/residential-shelter';
import { createResidenceTransactions, type ResidencePerson } from '../../ownership/transactions';

export function renderResidencePanel() {
  return `  <div id="residencePanel" class="panel pack-panel hidden" role="dialog" aria-labelledby="residenceTitle">
    <div class="panel-header"><h2 id="residenceTitle">HOME</h2><button id="closeResidence" class="close" aria-label="Close home">×</button></div>
    <p id="residenceStatus"></p><p id="residenceSecurity"></p>
    <button id="claimResidence" class="primary hidden">CLAIM HOME</button>
    <p id="residenceOccupants"></p><div id="residenceGifts"></div>
  </div>
`;
}

interface ResidencePanelDependencies {
  readonly structures: StructuralPiece[];
  readonly player: Group;
  readonly npc: Group;
  readonly npcState: NpcState;
  readonly characterName: string;
  saveBarrier: Promise<void> | null;
  workerEntries(): Array<{ actor: Group; state: WorkerState }>;
  currentResidence(): ResidenceOwnership;
  currentResidenceIndex(): ReturnType<typeof indexResidentialShelter>;
  canOpen(): boolean;
  isProne(): boolean;
  closeToolHub(): void;
  releasePointerLock(): void;
  clearMovement(): void;
  refreshMarkers(): void;
  saveGame(notify: boolean, amendSnapshot?: (snapshot: SaveData) => void): Promise<boolean>;
  toast(message: string): void;
}

export function installResidencePanel(deps: ResidencePanelDependencies) {
  function residencePerson(id: string): ResidencePerson | undefined {
    if (id === 'taru') return {
      recipient: { id: 'taru' as const, trust: deps.npcState.trust }, actor: deps.npc, name: 'Taru',
      setTrust: (value: number) => { deps.npcState.trust = value; },
    };
    const entry = deps.workerEntries().find(candidate => candidate.state.id === id);
    return entry ? {
      recipient: { ...entry.state }, actor: entry.actor, name: workerDisplayName(entry.state),
      setTrust: (value: number) => { entry.state.trust = value; },
    } : undefined;
  }

  function residencePersonPosition(person: ResidencePerson) {
    const position = person.actor.position;
    return person.recipient.id === 'taru'
      ? { x: position.x, y: floorSurface(deps.structures, position.x, position.z, position.y, position.y), z: position.z }
      : position;
  }

  function ownerName(owner: StructureOwner) {
    if (owner === 'player') return deps.characterName;
    if (owner === 'vacant') return 'Vacant';
    return residencePerson(owner)?.name ?? owner;
  }

  function refresh() {
    const found = deps.currentResidence();
    const status = document.querySelector('#residenceStatus')!;
    const security = document.querySelector('#residenceSecurity')!;
    const occupants = document.querySelector('#residenceOccupants')!;
    const claim = document.querySelector<HTMLButtonElement>('#claimResidence')!;
    const gifts = document.querySelector('#residenceGifts')!;
    gifts.replaceChildren();
    claim.classList.add('hidden');
    security.textContent = '';
    occupants.textContent = '';
    if (found.status !== 'complete') {
      status.textContent = found.status === 'conflict' ? 'This home has conflicting owners'
        : found.status === 'unavailable' ? 'Home cannot be checked safely'
          : 'A complete floor, walls and roof are required; door and window frames need inserts';
      return;
    }
    status.textContent = found.owner === null ? 'Owner: Unclaimed' : `Owner: ${ownerName(found.owner)}`;
    security.textContent = found.residence.secure ? 'Shell: Closed' : 'Shell: An exterior door or hatch is open';
    claim.classList.toggle('hidden', found.owner !== null && found.owner !== 'vacant');
    claim.disabled = deps.saveBarrier !== null;
    if (found.owner !== 'player') return;
    const indexed = deps.currentResidenceIndex();
    if (indexed.status !== 'ready') return;
    const floorIds = new Set(found.residence.floorIds);
    const people = ['taru', ...deps.workerEntries().map(entry => entry.state.id)]
      .map(residencePerson).filter((person): person is ResidencePerson => Boolean(person));
    for (const person of people) {
      const room = inspectIndexedResidentialShelter(indexed.index, residencePersonPosition(person));
      if (room.status !== 'complete' || !room.residence.floorIds.some(id => floorIds.has(id))) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.dataset.recipient = person.recipient.id;
      button.textContent = `GIVE HOME TO ${person.name.toUpperCase()}`;
      button.disabled = deps.saveBarrier !== null
        || (person.recipient.health ?? 100) <= 0 || (person.recipient.grudgeSeconds ?? 0) > 0;
      if (button.disabled && !deps.saveBarrier) button.title = 'This survivor cannot accept the home';
      gifts.append(button);
    }
    occupants.textContent = gifts.childElementCount ? 'Give this home to a survivor inside'
      : 'Bring a survivor inside to give them this home';
  }

  function open() {
    if (!deps.canOpen()) return;
    if (deps.isProne()) { deps.toast('Stand up first'); return; }
    deps.closeToolHub();
    deps.releasePointerLock();
    deps.clearMovement();
    refresh();
    document.querySelector('#residencePanel')!.classList.remove('hidden');
    document.querySelector<HTMLButtonElement>('#closeResidence')!.focus();
  }

  document.querySelector('#closeResidence')!.addEventListener('click', () =>
    document.querySelector('#residencePanel')!.classList.add('hidden'));

  const { saveResidenceChange } = createResidenceTransactions({
    get structures() { return deps.structures; },
    get saveBarrier() { return deps.saveBarrier; },
    set saveBarrier(value) { deps.saveBarrier = value; },
    refreshPanel: refresh,
    refreshMarkers: deps.refreshMarkers,
    saveGame: deps.saveGame,
    toast: deps.toast,
  });

  document.querySelector('#claimResidence')!.addEventListener('click', async () => {
    if (deps.saveBarrier) return;
    const proposed = deps.structures.map(piece => ({ ...piece }));
    const result = claimResidence(proposed, deps.player.position);
    if (result.status !== 'claimed') { refresh(); return; }
    if (await saveResidenceChange(proposed)) deps.toast('Home claimed');
  });

  document.querySelector('#residenceGifts')!.addEventListener('click', async event => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-recipient]') : null;
    if (!button || button.disabled || deps.saveBarrier) return;
    const person = residencePerson(button.dataset.recipient ?? '');
    if (!person) { deps.toast('This survivor is no longer available'); return; }
    const proposed = deps.structures.map(piece => ({ ...piece }));
    const result = giftResidence(proposed, deps.player.position, person.recipient, residencePersonPosition(person));
    if (result.status !== 'gifted') { refresh(); deps.toast('This survivor cannot accept the home'); return; }
    if (await saveResidenceChange(proposed, person)) deps.toast('Home given to survivor');
  });

  return { open, refresh, ownerName };
}
