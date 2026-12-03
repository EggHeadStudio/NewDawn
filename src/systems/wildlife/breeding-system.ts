import type { ConstructionStages } from '../../construction-animation';
import type { GameSystem } from '../../game/system';
import type { WildlifeCollision } from '../../wildlife-collision';
import { updateLivestockBreeding } from './breeding';

export function createLivestockBreedingSystem(
  stages: Pick<ConstructionStages, 'hiddenPieceIds'>, collision: WildlifeCollision, reportUnavailable: (reason: string) => void,
): GameSystem {
  let elapsed = 0;
  return {
    id: 'livestock-breeding',
    init() { elapsed = 0; },
    onLoad() { elapsed = 0; },
    update(context, dt) {
      elapsed += dt;
      if (elapsed < 2) return;
      const step = elapsed;
      elapsed = 0;
      if (updateLivestockBreeding(context.worldState.wildlife, context.constructionState.structures,
        stages.hiddenPieceIds(), (x, z) => context.world.heightAt(x, z), collision,
        context.entities.vehicle.position, reportUnavailable, step)) {
        void context.save.save(false);
      }
    },
  };
}
