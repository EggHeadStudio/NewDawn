import type { Group, Scene } from 'three';
import { disposeCharacter } from '../../characters';
import { alienVariant } from './variants';

export const ALIEN_DEATH_TIME = 1.15;
type CorpsePhase = 'pending' | 'complete';
const corpseHandlers = new WeakMap<Scene, (enemy: Group, phase: CorpsePhase) => boolean>();

/** Transfer ownership out of combat before the runtime can dispose the body. */
export function registerEnemyCorpseHandler(scene: Scene, handler: (enemy: Group, phase: CorpsePhase) => boolean) {
  corpseHandlers.set(scene, handler);
}

export function removeEnemy(scene: Scene, enemies: Group[], enemy: Group) {
  const index = enemies.indexOf(enemy);
  if (index < 0) return;
  enemies.splice(index, 1);
  scene.remove(enemy);
  disposeCharacter(enemy);
}

export function completeEnemyDefeat(scene: Scene, enemies: Group[], enemy: Group) {
  if (enemy.userData.corpseTransferred) return;
  if (corpseHandlers.get(scene)?.(enemy, 'complete')) {
    enemy.userData.corpseTransferred = true;
    enemy.userData.dead = true;
    const index = enemies.indexOf(enemy);
    if (index >= 0) enemies.splice(index, 1);
    return;
  }
  removeEnemy(scene, enemies, enemy);
}

export function defeatEnemy(scene: Scene, enemies: Group[], enemy: Group) {
  if (enemy.userData.corpseTransferred || enemy.userData.dead) return;
  if (enemy.userData.enemyKind === 'alien' && alienVariant(enemy.userData.alienVariant) !== 'small') {
    enemy.userData.dead = true;
    enemy.userData.deathTime = ALIEN_DEATH_TIME;
    // Reserve a save record, but animation/render ownership stays with combat.
    corpseHandlers.get(scene)?.(enemy, 'pending');
  } else completeEnemyDefeat(scene, enemies, enemy);
}
