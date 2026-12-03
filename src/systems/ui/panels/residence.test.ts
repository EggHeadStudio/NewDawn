import { Group } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../../construction';
import type { SaveData } from '../../../save';
import { newAutonomousNpc } from '../../npc/workers';
import { createResidenceRuntime } from '../../ownership/runtime';
import { installResidencePanel } from './residence';

class PanelElement {
  textContent = '';
  className = '';
  type = '';
  title = '';
  disabled = false;
  dataset: Record<string, string> = {};
  children: PanelElement[] = [];
  classes = new Set<string>();
  classList = {
    add: (name: string) => { this.classes.add(name); },
    remove: (name: string) => { this.classes.delete(name); },
    toggle: (name: string, force: boolean) => { force ? this.classes.add(name) : this.classes.delete(name); },
  };
  focus = vi.fn();
  private listeners = new Map<string, Array<(event: { target: PanelElement }) => void | Promise<void>>>();

  get childElementCount() { return this.children.length; }
  replaceChildren() { this.children = []; }
  append(child: PanelElement) { this.children.push(child); }
  closest(selector: string) {
    if (selector === 'button[data-guest],button[data-cancel-guest]' && (this.dataset.guest || this.dataset.cancelGuest)) return this;
    return selector === 'button[data-recipient]' && this.dataset.recipient ? this : null;
  }
  addEventListener(type: string, listener: (event: { target: PanelElement }) => void | Promise<void>) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  async click(target: PanelElement = this) {
    for (const listener of this.listeners.get('click') ?? []) await listener({ target });
  }
}

function fixture(owned = false, guestStaysEnabled = false) {
  const elements = new Map<string, PanelElement>();
  const element = (selector: string) => {
    if (!elements.has(selector)) elements.set(selector, new PanelElement());
    return elements.get(selector)!;
  };
  vi.stubGlobal('Element', PanelElement);
  vi.stubGlobal('document', { querySelector: element, createElement: () => new PanelElement() });
  const piece = (id: string, kind: StructuralPiece['kind'], x: number, z: number, rotation: 0 | 1 = 0): StructuralPiece =>
    ({ id, kind, x, z, y: 2, level: 0, rotation, open: false });
  const structures = [
    { ...piece('floor', 'floor', 0, 0), ...(owned ? { owner: 'player' as const } : {}) },
    piece('roof', 'roof', 0, 0), piece('north', 'wall', 0, -1), piece('south', 'wall', 0, 1),
    piece('west', 'wall', -1, 0, 1), piece('east', 'wall', 1, 0, 1),
  ];
  const player = new Group();
  player.position.set(0, 2.18, 0);
  const npc = new Group();
  npc.position.set(10, 2.18, 0);
  const worker = { actor: new Group(), state: newAutonomousNpc(1847, 0, 0) };
  worker.actor.position.copy(player.position);
  const npcState = { recruited: false, job: 'idle' as const, carrying: null };
  const residence = createResidenceRuntime({ structures, revision: 0, playerPosition: player.position });
  let saveBarrier: Promise<void> | null = null;
  let saveSucceeds = true;
  let saved: SaveData = {
    version: 7, seed: 1847, outfit: 'ember', player: { x: 0, y: 2.18, z: 0 },
    npc: { x: 10, z: 0 }, vehicle: { x: 8, z: 4 }, structures: structuredClone(structures),
    resources: { wood: 0, stone: 0, food: 0, water: 0 }, buildings: [], terrain: {},
    calendar: { minute: 360, day: 1 }, npcState: { ...npcState }, autonomousNpc: { ...worker.state },
  };
  const saveGame = vi.fn(async (_notify: boolean, amend?: (snapshot: SaveData) => void) => {
    const next = structuredClone(saved);
    amend?.(next);
    if (!saveSucceeds) return false;
    saved = next;
    return true;
  });
  const refreshMarkers = vi.fn();
  const toast = vi.fn();
  const panel = installResidencePanel({
    structures, player, npc, npcState, characterName: 'Survivor', guestStaysEnabled,
    get saveBarrier() { return saveBarrier; },
    set saveBarrier(value) { saveBarrier = value; },
    workerEntries: () => [worker],
    currentResidence: residence.currentResidence,
    currentResidenceIndex: residence.currentResidenceIndex,
    canOpen: () => true,
    isProne: () => false,
    closeToolHub() {},
    releasePointerLock() {},
    clearMovement() {},
    refreshMarkers, saveGame, toast,
  });
  return {
    element, structures, worker, panel, refreshMarkers, saveGame, toast,
    saved: () => saved,
    barrier: () => saveBarrier,
    setSaveSucceeds: (value: boolean) => { saveSucceeds = value; },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('residence panel', () => {
  it('claims and gifts a home through saved transactions before changing live ownership and trust', async () => {
    const f = fixture();
    f.panel.open();
    expect(f.element('#residenceStatus').textContent).toBe('Owner: Unclaimed');
    expect(f.element('#closeResidence').focus).toHaveBeenCalledOnce();

    await f.element('#claimResidence').click();
    expect(f.structures[0].owner).toBe('player');
    expect(f.saved().structures?.[0].owner).toBe('player');
    const gift = f.element('#residenceGifts').children.find(button => button.dataset.recipient === 'aino');
    expect(gift).toBeDefined();
    await f.element('#residenceGifts').click(gift);
    expect(f.structures[0].owner).toBe('aino');
    expect(f.worker.state.trust).toBe(70);
    expect(f.saved().structures?.[0].owner).toBe('aino');
    expect(f.saved().autonomousNpc?.trust).toBe(70);
    expect(f.refreshMarkers).toHaveBeenCalledTimes(2);
    expect(f.barrier()).toBeNull();
  });

  it('does not apply an unsuccessful gift and uses the survivor’s current position and health', async () => {
    const f = fixture(true);
    f.worker.actor.position.x = 10;
    f.panel.refresh();
    expect(f.element('#residenceGifts').children).toHaveLength(0);
    f.worker.actor.position.x = 0;
    f.worker.state.health = 0;
    f.panel.refresh();
    expect(f.element('#residenceGifts').children[0].disabled).toBe(true);

    f.worker.state.health = 100;
    f.panel.refresh();
    const gift = f.element('#residenceGifts').children[0];
    f.setSaveSucceeds(false);
    await f.element('#residenceGifts').click(gift);
    expect(f.structures[0].owner).toBe('player');
    expect(f.worker.state.trust).toBeUndefined();
    expect(f.saved().structures?.[0].owner).toBe('player');
    expect(f.refreshMarkers).not.toHaveBeenCalled();
    expect(f.toast).not.toHaveBeenCalledWith('Home given to survivor');
    expect(f.barrier()).toBeNull();
  });

  it('only offers invitations when runtime integration is enabled, and never publishes an unsaved invitation', async () => {
    const disabled = fixture(true);
    disabled.panel.refresh();
    expect(disabled.element('#residenceGuests').children).toHaveLength(0);
    const f = fixture(true, true);
    f.worker.actor.position.x = 10; // Non-followers do not have to be inside to receive an invitation.
    f.panel.refresh();
    const invite = f.element('#residenceGuests').children[0];
    expect(invite.dataset.guest).toBe('aino');
    f.setSaveSucceeds(false);
    await f.element('#residenceGuests').click(invite);
    expect(f.structures[0].shelterGuest).toBeUndefined();
    expect(f.saved().structures?.[0].shelterGuest).toBeUndefined();
    expect(f.toast).not.toHaveBeenCalledWith('Shelter invitation saved');
    f.setSaveSucceeds(true);
    await f.element('#residenceGuests').click(invite);
    expect(f.structures[0].shelterGuest).toEqual({ workerId: 'aino', shelteredSeconds: 0 });
    expect(f.saved().structures?.[0].shelterGuest).toEqual(f.structures[0].shelterGuest);
    expect(f.worker.state.trust).toBeUndefined();
    const cancel = f.element('#residenceGuests').children[0];
    expect(cancel.dataset.cancelGuest).toBe('floor');
    f.setSaveSucceeds(false);
    await f.element('#residenceGuests').click(cancel);
    expect(f.structures[0].shelterGuest).toBeDefined();
    f.setSaveSucceeds(true);
    await f.element('#residenceGuests').click(cancel);
    expect(f.structures[0].shelterGuest).toBeUndefined();
    expect(f.saved().structures?.[0].shelterGuest).toBeUndefined();
    expect(f.barrier()).toBeNull();
  });

  it('saves invitation removal in the same transaction as a home gift', async () => {
    const f = fixture(true, true);
    f.panel.refresh();
    await f.element('#residenceGuests').click(f.element('#residenceGuests').children[0]);
    const gift = f.element('#residenceGifts').children[0];
    await f.element('#residenceGifts').click(gift);
    expect(f.saved().structures?.[0]).toMatchObject({ owner: 'aino' });
    expect(f.saved().structures?.[0].shelterGuest).toBeUndefined();
    expect(f.structures[0].shelterGuest).toBeUndefined();
  });
});
