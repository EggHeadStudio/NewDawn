import type { Scene, Vector3 } from 'three';
import type { Season, Weather } from '../../calendar';
import type { GameSystem } from '../../game/system';
import { planetDistanceMeters } from '../../planet';
import { inHabitat, type AnimalState } from '../../wildlife';
import type { WildlifeCollision } from '../../wildlife-collision';
import { biomeAt, type World } from '../../world';
import { createAmbientBirdFlocks } from './ambient-flocks';
import type { WildlifeEnvironment } from './environment';
import { createWildlifeHomeSites } from './home-sites';
import { createWildlifeReproductionRuntime } from './life-cycle';

interface WildlifeSessionDependencies {
  scene: Scene;
  world(): World;
  animals(): AnimalState[];
  collision(): WildlifeCollision;
  toProjected(position: Vector3): { x: number; y: number; z: number };
  renderOrigin(): { x: number; z: number };
  player(): { x: number; z: number };
  seed(): number;
  save(): void;
  reportCollisionUnavailable(reason: string): void;
}
/** Local climate estimate, not a physical thermometer or a global temperature simulation. */
export function wildlifeConditions(weather: Weather, season: Season, wind: number, latitude: number, height: number): WildlifeEnvironment {
  if (![wind, latitude, height].every(Number.isFinite)) throw new RangeError('Wildlife climate requires finite local conditions');
  const seasonal = season === 'Winter' ? -12 : season === 'Summer' ? 6 : -4;
  const temperatureC = 30 - Math.abs(latitude) * 0.55 + seasonal - Math.max(0, height) * 0.0065
    - (weather === 'Rain' || weather === 'Storm' ? 3 : 0);
  return { weather, season, windMps: Math.max(0, wind) * 4, temperatureC };
}
export function createWildlifeSession(deps: WildlifeSessionDependencies) {
  let environment: WildlifeEnvironment = { weather: 'Clear', season: 'Winter', windMps: 0, temperatureC: 0 };
  const homes = createWildlifeHomeSites({ world: deps.world, toProjected: deps.toProjected });
  const flocks = createAmbientBirdFlocks(deps.scene);
  const reproduction = createWildlifeReproductionRuntime({
    animals: deps.animals,
    habitat: () => ({
      environment,
      heightAt: (x, z) => deps.world().heightAt(x, z),
      suitableHabitat: (species, x, z) => inHabitat(species, deps.world().earthTerrain
        ? deps.world().biomeAt(x, z) : biomeAt(x, z, deps.seed())),
      hasNest: animal => Boolean(homes.resolve(animal)),
      canOccupy(child) {
        if (planetDistanceMeters(child, deps.player()) > 80) return false;
        const collision = deps.collision();
        const body = collision.animalBody(child);
        const result = collision.moveBody({ body, to: body.pose, dt: 1 / 60 });
        if (result.status === 'incomplete') deps.reportCollisionUnavailable(result.reason ?? 'unavailable');
        return result.status === 'clear';
      },
    }),
    onBirth: deps.save,
  });
  function reset() {
    homes.reset();
    reproduction.reset();
    flocks.meshes.forEach(mesh => { mesh.visible = false; });
  }
  const system: GameSystem = {
    id: 'wildlife-ecology',
    init() {},
    update(ctx, dt) {
      if (!ctx.session.gameStarted) return;
      reproduction.update(dt);
      flocks.update({ focus: ctx.player.position, gameMinutes: ctx.session.gameMinutes,
        day: ctx.session.day, seed: deps.seed(), environment }, dt);
      const origin = deps.renderOrigin();
      flocks.meshes.forEach(mesh => mesh.position.set(-origin.x, 0, -origin.z));
    },
    onLoad() { reset(); },
    dispose() { flocks.dispose(); homes.reset(); },
  };
  return {
    system, reset,
    homeSite: homes.resolve,
    get environment() { return environment; },
    updateEnvironment(weather: Weather, season: Season, wind: number, latitude: number, height: number) {
      environment = wildlifeConditions(weather, season, wind, latitude, height);
      return environment;
    },
  };
}
