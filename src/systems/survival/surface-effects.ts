import type { Object3D } from 'three';
import type { Season, Weather } from '../../calendar';
import { floorSurface, type StructuralPiece } from '../../construction';
import { footprintSurface, type Footprints } from '../../footprints';
import type { PlayerMotionState } from '../../game/player-motion';
import type { VehicleMotionState } from '../../game/vehicle-motion';
import type { WaterEffects } from '../../water-effects';
import { biomeAt, type World } from '../../world';
import { HIGHLAND_SNOW_LINE } from '../terrain/highlands';

interface SurfaceEffectsDependencies {
  readonly player: Object3D;
  readonly world: Pick<World, 'heightAt'> & Partial<Pick<World, 'earthTerrain' | 'biomeAt'>>;
  readonly seed: number;
  readonly structures: readonly StructuralPiece[];
  readonly playerMotion: PlayerMotionState;
  readonly vehicleMotion: VehicleMotionState;
  readonly footprints: Pick<Footprints, 'update'>;
  readonly waterEffects: Pick<WaterEffects, 'emit'>;
  readonly waterLevel: number;
  onBoat?(): boolean;
  gameplayBlocked(): boolean;
}

export function createSurfaceEffects(deps: SurfaceEffectsDependencies) {
  return function updateSurfaceEffects(dt: number, actualMovement: number, season: Season, weather: Weather) {
    const { playerMotion, vehicleMotion, structures, footprints, waterEffects, waterLevel } = deps;
    const waterFloor = floorSurface(structures, deps.player.position.x, deps.player.position.z, deps.player.position.y,
      deps.world.heightAt(deps.player.position.x, deps.player.position.z));
    const onBoat = deps.onBoat?.() ?? false;
    const touchingWater = !onBoat && !vehicleMotion.driving && deps.player.position.y <= 0.65 && deps.player.position.y > waterLevel - 1
      && waterFloor < waterLevel;
    footprints.update(dt, deps.player.position, !onBoat && !vehicleMotion.driving && playerMotion.grounded && !touchingWater && !(0, deps.gameplayBlocked)(), (x, z) => {
      const height = deps.world.heightAt(x, z);
      if (floorSurface(structures, x, z, deps.player.position.y, height) > height + 0.05) return undefined;
      const biome = deps.world.earthTerrain && deps.world.biomeAt ? deps.world.biomeAt(x, z)
        : height >= HIGHLAND_SNOW_LINE ? 'snow' : biomeAt(x, z, deps.seed);
      return footprintSurface(biome, season, weather, height);
    }, (x, z) => deps.world.heightAt(x, z));
    playerMotion.rippleTimer = Math.max(0, playerMotion.rippleTimer - dt);
    if (touchingWater && !playerMotion.waterContact) {
      waterEffects.emit(deps.player.position.x, deps.player.position.z, true);
      playerMotion.rippleTimer = 0.55;
    } else if (touchingWater && actualMovement > 0.08 && playerMotion.rippleTimer === 0) {
      waterEffects.emit(deps.player.position.x, deps.player.position.z, false);
      playerMotion.rippleTimer = 0.55;
    }
    playerMotion.waterContact = touchingWater;
  };
}
