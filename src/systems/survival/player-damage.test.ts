import { Group, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCombatState } from '../../game/combat-state';
import { createPlayerMotionState } from '../../game/player-motion';
import { createVehicleMotionState } from '../../game/vehicle-motion';
import { planetPositionToGeographic } from '../../planet';
import { createPlayerDamage } from './player-damage';

function fixture() {
  const elements = new Map<string, {
    textContent: string;
    classList: { add: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
  }>();
  const element = (selector: string) => {
    if (!elements.has(selector)) elements.set(selector, {
      textContent: '', classList: { add: vi.fn(), remove: vi.fn() },
    });
    return elements.get(selector)!;
  };
  vi.stubGlobal('document', { querySelector: element });

  const scene = new Scene();
  let player = new Group();
  let world = { heightAt: (_x: number, _z: number) => 3 };
  let spawn: { x: number; z: number } | null = { x: 4, z: 6 };
  let playerGeographic = planetPositionToGeographic(0, 0, 0);
  const playerMotion = createPlayerMotionState();
  const vehicleMotion = createVehicleMotionState();
  const combat = createCombatState();
  const divingState = { diving: false, air: 30 };
  const needs = { hunger: 100, thirst: 100 };
  const rest = { stillSeconds: 0, healingCredit: 0 };
  const actionA = { setAttribute: vi.fn() };
  const actionB = { setAttribute: vi.fn() };
  const events: string[] = [];
  const damage = createPlayerDamage({
    scene, playerMotion, vehicleMotion, combat, divingState, needs, rest, actionA, actionB,
    get player() { return player; },
    get world() { return world; },
    seed: 1847,
    get playerGeographic() { return playerGeographic; },
    set playerGeographic(value) { playerGeographic = value; },
    safeSpawn: () => { events.push('spawn'); return spawn; },
    setJumpLabel: () => { events.push('jump'); },
    clearMovement: () => { events.push('clear'); },
    toast: message => { events.push(`toast:${message}`); },
    updateResources: () => { events.push('resources'); },
    saveGame: async notify => { events.push(`save:${notify}`); return true; },
  });
  return {
    scene, damage, playerMotion, vehicleMotion, combat, divingState, needs, rest, actionA, actionB, events, element,
    get player() { return player; },
    get playerGeographic() { return playerGeographic; },
    setPlayer: (value: Group) => { player = value; },
    setWorld: (height: number) => { world = { heightAt: () => height }; },
    setSpawn: (value: typeof spawn) => { spawn = value; },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('player damage and rescue', () => {
  it('interrupts rest and ignores further attacks during the existing hit cooldown', () => {
    const f = fixture();
    f.combat.health = 70;
    f.rest.stillSeconds = 4;
    f.damage.damagePlayer(20, 'Attacked');
    f.damage.damagePlayer(100, 'Ignored');
    expect(f.combat).toMatchObject({ health: 50, enemyHitCooldown: 1.5, animationAction: 'hurt', animationActionTime: 0.45 });
    expect(f.rest.stillSeconds).toBe(0);
    expect(f.events).toEqual(['toast:Attacked', 'resources']);
  });

  it('rescues a defeated driver, restores movement and saves after the original UI updates', () => {
    const f = fixture();
    const vehicle = new Group();
    vehicle.add(f.player);
    f.vehicleMotion.driving = true;
    f.vehicleMotion.vehicleSpeed = 8;
    f.playerMotion.climbing = { ladderId: 'ladder', anchor: { x: 0, y: 0, z: 0 }, laneAlong: 0, bottom: 0 };
    Object.assign(f.playerMotion, { prone: true, pronePending: true, swimming: true, swimmingBlend: 0.6, surfacing: true, lastJumpPress: 4 });
    Object.assign(f.divingState, { diving: true, air: 3 });
    Object.assign(f.needs, { hunger: 4, thirst: 40 });
    f.combat.health = 10;

    f.damage.damagePlayer(15, 'Attacked');

    expect(f.player.parent).toBe(f.scene);
    expect(f.player.position.toArray()).toEqual([4, 3, 6]);
    expect(f.playerGeographic).toEqual(planetPositionToGeographic(4, 6, 3));
    expect(f.playerMotion).toMatchObject({ climbing: null, prone: false, pronePending: false, swimming: false, swimmingBlend: 0, surfacing: false, lastJumpPress: -Infinity });
    expect(f.vehicleMotion).toMatchObject({ driving: false, vehicleSpeed: 0 });
    expect(f.divingState).toEqual({ diving: false, air: 30 });
    expect(f.needs).toEqual({ hunger: 25, thirst: 40 });
    expect(f.combat.health).toBe(100);
    expect(f.element('#hud').classList.remove).toHaveBeenCalledWith('driving');
    expect(f.element('#vehicleIndicator').classList.add).toHaveBeenCalledWith('hidden');
    expect(f.element('#exitVehicle').classList.add).toHaveBeenCalledWith('hidden');
    expect(f.element('#actionA span').textContent).toBe('Gather');
    expect(f.actionA.setAttribute).toHaveBeenCalledWith('aria-label', 'Primary action');
    expect(f.element('#actionB span').textContent).toBe('Interact');
    expect(f.actionB.setAttribute).toHaveBeenCalledWith('aria-label', 'Interact');
    expect(f.events).toEqual(['jump', 'clear', 'spawn', 'toast:You were rescued and returned to camp', 'resources', 'save:false', 'resources']);
  });

  it('uses the resettable player and world and retains position when no safe spawn exists', () => {
    const f = fixture();
    const nextPlayer = new Group();
    nextPlayer.position.set(7, 8, 9);
    f.setPlayer(nextPlayer);
    f.setWorld(12);
    f.damage.rescuePlayer();
    expect(nextPlayer.position.toArray()).toEqual([4, 12, 6]);
    const previousPosition = f.playerGeographic;
    f.setSpawn(null);
    f.damage.rescuePlayer();
    expect(nextPlayer.position.toArray()).toEqual([4, 12, 6]);
    expect(f.playerGeographic).toBe(previousPosition);
  });
});
