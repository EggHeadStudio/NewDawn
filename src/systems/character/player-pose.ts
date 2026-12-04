import * as THREE from 'three';
import type { CombatState } from '../../game/combat-state';
import type { PlayerMotionState } from '../../game/player-motion';
import { attachHandTorch } from '../fire/renderer';
import type { createCharacterAnimator } from './animation';

interface PlayerPoseDependencies {
  readonly player: THREE.Group;
  readonly handTorch: { group: THREE.Group };
  readonly playerMotion: PlayerMotionState;
  readonly combat: CombatState;
  animateCharacter: ReturnType<typeof createCharacterAnimator>;
  updateHeldStoneVisual(): void;
  updateBucketVisual?(dt: number): void;
}

export function createPlayerPose(deps: PlayerPoseDependencies) {
  return function updatePlayerPose(dt: number, actualMovement: number) {
    const { playerMotion, combat } = deps;
    (0, deps.animateCharacter)(deps.player, dt, actualMovement, playerMotion.playerRunning, combat.animationActionTime > 0 ? combat.animationAction : undefined);
    playerMotion.proneBlend = THREE.MathUtils.damp(playerMotion.proneBlend, playerMotion.prone ? 1 : 0, 10, dt);
    playerMotion.swimmingBlend = THREE.MathUtils.damp(playerMotion.swimmingBlend, playerMotion.swimming ? 1 : 0, 5, dt);
    for (const name of ['player-fallback-visual', 'authored-character']) {
      const visual = deps.player.getObjectByName(name);
      if (visual) {
        visual.rotation.x = Math.max(playerMotion.proneBlend * (Math.PI / 2 - playerMotion.proneSlope), playerMotion.swimmingBlend * Math.PI / 2);
        visual.position.y = Math.max(Math.sin(playerMotion.proneBlend * Math.PI / 2) * 0.16, playerMotion.swimmingBlend * 0.3);
      }
    }
    attachHandTorch(deps.player, deps.handTorch.group);
    (0, deps.updateHeldStoneVisual)();
    deps.updateBucketVisual?.(dt);
  };
}
