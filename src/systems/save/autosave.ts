import type { GameSystem } from '../../game/system';

export const autoSaveSystem: GameSystem = {
  id: 'autosave',
  init() {},
  update(context, dt) {
    context.session.autoSaveTimer += dt;
    if (context.session.autoSaveTimer > 60) {
      context.session.autoSaveTimer = 0;
      (0, context.save.save)(false);
    }
  },
};
