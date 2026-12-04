import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateAuthoredCharacter } from '../../authored-character';
import type { HandTool } from '../../gameplay';
import { createCharacterAnimator } from './animation';

vi.mock('../../authored-character', async importOriginal => ({
  ...await importOriginal<typeof import('../../authored-character')>(),
  updateAuthoredCharacter: vi.fn(() => false),
}));

function actor() {
  const root = new THREE.Group();
  for (const name of ['legL', 'legR', 'armL', 'armR', 'torso', 'kneeL', 'kneeR', 'elbowL', 'elbowR',
    'tool-chop', 'tool-mine', 'tool-weapon', 'tool-stick', 'tool-saw']) {
    const part = new THREE.Group();
    part.name = name;
    root.add(part);
  }
  return root;
}

function fixture() {
  const live = {
    player: actor(), selectedWeapon: 'saw' as HandTool, prone: false, proneBlend: 0,
    swimming: false, climbing: false, animationActionTime: 0.25,
  };
  return { live, animate: createCharacterAnimator(live) };
}

beforeEach(() => vi.mocked(updateAuthoredCharacter).mockReset().mockReturnValue(false));

describe('character animation', () => {
  it('uses the current player, equipment and movement state for authored characters', () => {
    const { live, animate } = fixture();
    const first = live.player;
    const target = new THREE.Vector3(1, 2, 3);
    first.userData.sawTarget = target;
    live.prone = true;
    live.proneBlend = 0.6;
    live.swimming = true;
    live.climbing = true;
    vi.mocked(updateAuthoredCharacter).mockReturnValue(true);

    animate(first, 0.1, 1, true, 'saw');
    expect(updateAuthoredCharacter).toHaveBeenLastCalledWith(first, 0.1, 1, true, 'saw', false, 'saw', target,
      true, 0.6, true, true, false);

    live.player = actor();
    live.selectedWeapon = 'pickaxe';
    animate(first, 0.2, 0);
    expect(updateAuthoredCharacter).toHaveBeenLastCalledWith(first, 0.2, 0, false, undefined, false, null, target,
      false, 0, false, false, false);
    animate(live.player, 0.2, 0);
    expect(updateAuthoredCharacter).toHaveBeenLastCalledWith(live.player, 0.2, 0, false, undefined, false, 'mine', undefined,
      true, 0.6, true, true, false);
  });

  it('retains the procedural climbing and swimming poses only for the player', () => {
    const { live, animate } = fixture();
    const armL = live.player.getObjectByName('armL')!;
    const armR = live.player.getObjectByName('armR')!;
    const legR = live.player.getObjectByName('legR')!;
    live.player.position.y = 0.15;
    live.climbing = true;
    live.swimming = true;
    animate(live.player, 0.1, 1);
    expect(armL.rotation.x).toBeCloseTo(-1.85);
    expect(armR.rotation.x).toBeCloseTo(-2.55);
    expect(legR.rotation.x).toBeCloseTo(-0.05);

    live.climbing = false;
    animate(live.player, 0.1, 1);
    expect(armL.rotation.x).toBeCloseTo(armR.rotation.x);
    expect(armL.rotation.x).toBeGreaterThanOrEqual(-2.5);
    expect(armL.rotation.x).toBeLessThanOrEqual(-1.7);

    const other = actor();
    animate(other, 1, 0);
    expect(other.getObjectByName('armL')!.rotation.x).toBeCloseTo(0);
  });

  it('preserves fallback action timing, carried poses and visible equipment', () => {
    const { live, animate } = fixture();
    const armR = live.player.getObjectByName('armR')!;
    const blend = 1 - Math.exp(-12);
    live.selectedWeapon = 'stick';
    animate(live.player, 1, 0, false, 'saw');
    expect(armR.rotation.x).toBeCloseTo((-1.05 + Math.sin((0.75 - 0.25) * 15) * 0.3) * blend);
    expect(live.player.getObjectByName('tool-saw')!.visible).toBe(true);
    expect(live.player.getObjectByName('tool-stick')!.visible).toBe(false);

    armR.rotation.x = 0;
    live.animationActionTime = 0.5;
    animate(live.player, 1, 0, false, 'saw');
    expect(armR.rotation.x).toBeCloseTo((-1.05 + Math.sin((0.75 - 0.5) * 15) * 0.3) * blend);
    animate(live.player, 1, 0, false, undefined, true);
    expect(live.player.getObjectByName('armL')!.rotation.x).toBeCloseTo(-1.1);
    expect(live.player.getObjectByName('tool-saw')!.visible).toBe(false);
    expect(live.player.getObjectByName('tool-stick')!.visible).toBe(true);
  });

  it('leaves fallback limbs alone when authored animation handled the frame', () => {
    const { live, animate } = fixture();
    const arm = live.player.getObjectByName('armL')!;
    arm.rotation.x = 0.7;
    vi.mocked(updateAuthoredCharacter).mockReturnValue(true);
    animate(live.player, 1, 1, true, 'attack');
    expect(arm.rotation.x).toBe(0.7);
  });
});
