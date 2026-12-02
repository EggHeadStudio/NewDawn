import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createCombatState } from '../../game/combat-state';
import { createPlayerMotionState } from '../../game/player-motion';
import type { createCharacterAnimator } from './animation';
import { createPlayerPose } from './player-pose';

function actor() {
  const player = new THREE.Group();
  const fallback = new THREE.Group();
  fallback.name = 'player-fallback-visual';
  const authored = new THREE.Group();
  authored.name = 'authored-character';
  const hand = new THREE.Group();
  hand.name = 'hand_l';
  authored.add(hand);
  player.add(fallback, authored);
  return { player, fallback, authored, hand };
}

function fixture() {
  const first = actor();
  const live = { player: first.player, handTorch: { group: new THREE.Group() } };
  const playerMotion = createPlayerMotionState();
  const combat = createCombatState();
  const beforeBlend: number[] = [];
  const animateCharacter = vi.fn((..._args: Parameters<ReturnType<typeof createCharacterAnimator>>) => {
    beforeBlend.push(playerMotion.proneBlend);
  });
  const torchParents: Array<THREE.Object3D | null> = [];
  const updateHeldStoneVisual = vi.fn(() => { torchParents.push(live.handTorch.group.parent); });
  const update = createPlayerPose({
    get player() { return live.player; }, get handTorch() { return live.handTorch; },
    playerMotion, combat, animateCharacter, updateHeldStoneVisual,
  });
  return { first, live, playerMotion, combat, beforeBlend, animateCharacter, torchParents, update };
}

describe('player pose', () => {
  it('animates before blending prone posture and attaches equipment afterward', () => {
    const f = fixture();
    f.playerMotion.prone = true;
    f.playerMotion.proneSlope = 0.1;
    f.playerMotion.playerRunning = true;
    f.combat.animationAction = 'saw';
    f.combat.animationActionTime = 0.5;

    f.update(0.1, 0.7);

    const blend = 1 - Math.exp(-1);
    expect(f.animateCharacter).toHaveBeenCalledExactlyOnceWith(f.first.player, 0.1, 0.7, true, 'saw');
    expect(f.beforeBlend).toEqual([0]);
    for (const visual of [f.first.fallback, f.first.authored]) {
      expect(visual.rotation.x).toBeCloseTo(blend * (Math.PI / 2 - 0.1));
      expect(visual.position.y).toBeCloseTo(Math.sin(blend * Math.PI / 2) * 0.16);
    }
    expect(f.torchParents).toEqual([f.first.hand]);
  });

  it('uses the replacement player and torch when blending swimming posture', () => {
    const f = fixture();
    const next = actor();
    f.live.player = next.player;
    f.live.handTorch = { group: new THREE.Group() };
    f.playerMotion.swimming = true;

    f.update(0.2, 0);

    const blend = 1 - Math.exp(-1);
    expect(f.animateCharacter).toHaveBeenCalledExactlyOnceWith(next.player, 0.2, 0, false, undefined);
    expect(next.authored.rotation.x).toBeCloseTo(blend * Math.PI / 2);
    expect(next.fallback.position.y).toBeCloseTo(blend * 0.3);
    expect(f.torchParents).toEqual([next.hand]);
    expect(f.first.authored.rotation.x).toBe(0);
  });
});
