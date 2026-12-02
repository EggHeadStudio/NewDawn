import { Group, Scene, type Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GeographicPosition } from '../../geography';
import { planetPositionToGeographic } from '../../planet';
import { createRoverInteraction } from './interaction';

function fixture() {
  const nodes = new Map<string, { classList: { add: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> }; textContent: string }>();
  for (const selector of ['#hud', '#vehicleIndicator', '#exitVehicle', '#actionA span', '#actionB span']) {
    nodes.set(selector, { classList: { add: vi.fn(), remove: vi.fn() }, textContent: '' });
  }
  vi.stubGlobal('document', { querySelector: (selector: string) => nodes.get(selector) ?? null });
  const scene = new Scene();
  const player = new Group();
  const vehicle = new Group();
  scene.add(player);
  const deps = {
    scene, player, vehicle,
    world: { heightAt: vi.fn(() => 4) },
    vehicleGeographic: planetPositionToGeographic(2, 3, 1),
    playerGeographic: planetPositionToGeographic(0, 0, 1),
    actionA: { setAttribute: vi.fn() },
    actionB: { setAttribute: vi.fn() },
    driving: false, vehicleSpeed: 3, pronePending: true, lastJumpPress: 50,
    gatherHint: 'attack', gatherHintTimer: 2,
    clearMovement: vi.fn(),
    projectGeographicPosition: vi.fn((_position: GeographicPosition, _reference: Vector3) => ({ x: 7, z: -3 })),
    toast: vi.fn(),
  };
  return { deps, nodes, interaction: createRoverInteraction(deps) };
}

afterEach(() => vi.unstubAllGlobals());

describe('rover interaction', () => {
  it('enters using the current player and resets the driving controls', () => {
    const f = fixture();
    const replacement = new Group();
    f.deps.scene.add(replacement);
    f.deps.player = replacement;
    f.interaction.enter();

    expect(f.deps.scene.children).not.toContain(replacement);
    expect(f.deps.driving).toBe(true);
    expect(f.deps.vehicleSpeed).toBe(0);
    expect(f.deps.pronePending).toBe(false);
    expect(f.deps.lastJumpPress).toBe(-Infinity);
    expect(f.deps.playerGeographic).toEqual(f.deps.vehicleGeographic);
    expect(f.deps.playerGeographic).not.toBe(f.deps.vehicleGeographic);
    expect(f.nodes.get('#actionA span')?.textContent).toBe('Drive');
    expect(f.deps.actionB.setAttribute).toHaveBeenCalledWith('aria-label', 'Brake or reverse');
    expect(f.deps.gatherHintTimer).toBe(0);
  });

  it('refuses moving exits and places the player on the current terrain after stopping', () => {
    const f = fixture();
    f.interaction.enter();
    f.deps.vehicleSpeed = 2;
    f.interaction.exit();
    expect(f.deps.driving).toBe(true);
    expect(f.deps.clearMovement).not.toHaveBeenCalled();
    expect(f.deps.toast).toHaveBeenLastCalledWith('⛔ Stop the rover before exiting');

    f.deps.vehicleSpeed = 0;
    f.interaction.exit();
    expect(f.deps.clearMovement).toHaveBeenCalledOnce();
    expect(f.deps.player.position.toArray()).toEqual([7, 4, -3]);
    expect(f.deps.playerGeographic.altitude).toBe(4);
    expect(f.deps.scene.children).toContain(f.deps.player);
    expect(f.deps.driving).toBe(false);
    expect(f.nodes.get('#actionA span')?.textContent).toBe('Gather');
    expect(f.deps.actionB.setAttribute).toHaveBeenLastCalledWith('aria-label', 'Interact');
    expect(f.deps.toast).toHaveBeenLastCalledWith('Exited vehicle');
  });
});
