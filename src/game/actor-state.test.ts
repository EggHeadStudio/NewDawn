import { Group } from 'three';
import { describe, expect, it } from 'vitest';
import { planetPositionToGeographic } from '../planet';
import { createHandTorch } from '../systems/fire/renderer';
import { createActorState } from './actor-state';

describe('actor state initialization', () => {
  it('derives each actor position from its own original coordinates and height', () => {
    const player = new Group();
    const npc = new Group();
    const vehicle = new Group();
    player.position.set(12, 4, 17);
    npc.position.set(-5, 6, 8);
    vehicle.position.set(31, 2, -7);

    const state = createActorState(player, npc, createHandTorch(), vehicle);

    expect(state.playerGeographic).toEqual(planetPositionToGeographic(12, 17, 4));
    expect(state.vehicleGeographic).toEqual(planetPositionToGeographic(31, -7, 2));
    expect(state.npcGeographic).toEqual(planetPositionToGeographic(-5, 8, 6));
  });
});
