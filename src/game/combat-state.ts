import type { HandTool } from '../gameplay';
import type { CharacterAction } from '../systems/character/animation';

export interface CombatState {
  health: number;
  attackCooldown: number;
  enemyHitCooldown: number;
  spawnCooldown: number;
  animationActionTime: number;
  animationAction: CharacterAction;
  selectedWeapon: HandTool;
  stones: number;
  lastStoneImpact: { x: number; y: number; z: number; kind: string } | null;
}

export function createCombatState(): CombatState {
  return {
    health: 100,
    attackCooldown: 0,
    enemyHitCooldown: 0,
    spawnCooldown: 0,
    animationActionTime: 0,
    animationAction: 'chop',
    selectedWeapon: 'fists',
    stones: 0,
    lastStoneImpact: null,
  };
}
