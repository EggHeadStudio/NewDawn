import * as THREE from 'three';
import { updateAuthoredCharacter, visibleCharacterTool } from '../../authored-character';
import type { HandTool } from '../../gameplay';

export type CharacterAction = 'chop' | 'mine' | 'build' | 'gather' | 'attack' | 'hurt' | 'saw';

export interface CharacterAnimationDependencies {
  readonly player: THREE.Group;
  readonly selectedWeapon: HandTool;
  readonly prone: boolean;
  readonly proneBlend: number;
  readonly swimming: boolean;
  readonly climbing: boolean;
  readonly carryingBody?: boolean;
  readonly animationActionTime: number;
}

export function createCharacterAnimator(deps: CharacterAnimationDependencies) {
  return function animateCharacter(character: THREE.Group, dt: number, movement: number, running = false,
    action?: CharacterAction, carrying = false, actionTime = deps.animationActionTime) {
    const shoulderCarry = character === deps.player && Boolean(deps.carryingBody);
    if (shoulderCarry && action !== 'hurt') action = undefined;
    const attackTool = character === deps.player ? deps.selectedWeapon === 'axe' ? 'chop' : deps.selectedWeapon === 'stick' ? 'stick'
      : deps.selectedWeapon === 'saw' ? 'saw' : deps.selectedWeapon === 'pickaxe' ? 'mine' : null : character.userData.enemy ? 'weapon' : null;
    const sawTarget: unknown = character.userData.sawTarget;
    if (updateAuthoredCharacter(character, dt, movement, running, action, carrying, attackTool,
      sawTarget instanceof THREE.Vector3 ? sawTarget : undefined, character === deps.player && deps.prone,
      character === deps.player ? deps.proneBlend : 0, character === deps.player && deps.swimming, character === deps.player && Boolean(deps.climbing),
      shoulderCarry)) return;
    const time = performance.now() * (running ? 0.011 : 0.007);
    const legL = character.getObjectByName('legL');
    const legR = character.getObjectByName('legR');
    const armL = character.getObjectByName('armL');
    const armR = character.getObjectByName('armR');
    const torso = character.getObjectByName('torso');
    const kneeL = character.getObjectByName('kneeL');
    const kneeR = character.getObjectByName('kneeR');
    const elbowL = character.getObjectByName('elbowL');
    const elbowR = character.getObjectByName('elbowR');
    if (character === deps.player && deps.climbing) {
      const stroke = Math.sin(character.position.y / 0.3 * Math.PI);
      if (armL && armR) { armL.rotation.set(-2.2 + stroke * 0.35, 0, -0.15); armR.rotation.set(-2.2 - stroke * 0.35, 0, 0.15); }
      if (elbowL && elbowR) elbowL.rotation.x = elbowR.rotation.x = -0.45;
      if (legL && legR) { legL.rotation.x = 0.3 + stroke * 0.35; legR.rotation.x = 0.3 - stroke * 0.35; }
      if (kneeL && kneeR) { kneeL.rotation.x = 0.5 - stroke * 0.25; kneeR.rotation.x = 0.5 + stroke * 0.25; }
      return;
    }
    if (character === deps.player && deps.swimming) {
      const stroke = (1 + Math.sin(performance.now() * (movement > 0.1 ? 0.004 : 0.0015))) * 0.5;
      if (armL && armR) {
        armL.rotation.set(-2.5 + stroke * 0.8, 0, -stroke * 0.6);
        armR.rotation.set(-2.5 + stroke * 0.8, 0, stroke * 0.6);
      }
      if (elbowL && elbowR) elbowL.rotation.x = elbowR.rotation.x = -stroke * 0.5;
      if (legL && legR) {
        legL.rotation.set(stroke * 0.25, 0, -stroke * 0.3);
        legR.rotation.set(stroke * 0.25, 0, stroke * 0.3);
      }
      if (kneeL && kneeR) kneeL.rotation.x = kneeR.rotation.x = stroke * 0.6;
      return;
    }
    const moving = movement > 0.1;
    const swing = moving ? Math.sin(time) * (running ? 0.75 : 0.48) : 0;
    const blend = 1 - Math.exp(-12 * dt);
    if (legL && legR) {
      legL.rotation.x = THREE.MathUtils.lerp(legL.rotation.x, swing, blend);
      legR.rotation.x = THREE.MathUtils.lerp(legR.rotation.x, -swing, blend);
    }
    if (kneeL && kneeR) {
      kneeL.rotation.x = THREE.MathUtils.lerp(kneeL.rotation.x, Math.max(0, -swing) * 0.8, blend);
      kneeR.rotation.x = THREE.MathUtils.lerp(kneeR.rotation.x, Math.max(0, swing) * 0.8, blend);
    }
    if (armL && armR) {
      const actionSwing = action === 'hurt' ? -0.5 : action === 'saw'
        ? -1.05 + Math.sin((0.75 - actionTime) * 15) * 0.3
        : action ? -1.5 * Math.sin((1 - actionTime / 0.6) * Math.PI) : swing * 0.65;
      const enemyPose = character.userData.enemyKind === 'undead' || character.userData.enemyKind === 'nightcreature' ? -0.55 : 0;
      armL.rotation.x = THREE.MathUtils.lerp(armL.rotation.x, carrying ? -1.1 : enemyPose - swing * 0.65, blend);
      armR.rotation.x = THREE.MathUtils.lerp(armR.rotation.x, shoulderCarry ? -2.35 : carrying ? -1.1 : actionSwing, blend);
    }
    if (elbowL && elbowR) {
      elbowL.rotation.x = THREE.MathUtils.lerp(elbowL.rotation.x, carrying ? -0.5 : -0.15, blend);
      elbowR.rotation.x = THREE.MathUtils.lerp(elbowR.rotation.x, shoulderCarry ? -0.43 : carrying ? -0.5 : action ? -0.4 : -0.15, blend);
    }
    if (!character.userData.enemy) {
      for (const kind of ['chop', 'mine', 'weapon', 'stick', 'saw'] as const) {
        const tool = character.getObjectByName(`tool-${kind}`);
        if (tool) tool.visible = kind === visibleCharacterTool(action, attackTool);
      }
    }
    if (torso) torso.scale.y = 1 + Math.sin(performance.now() * 0.002) * 0.012;
  };
}
