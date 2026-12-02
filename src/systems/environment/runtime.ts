import * as THREE from 'three';
import { seasonForDay, weatherForDay } from '../../calendar';
import type { Precipitation } from '../../effects';
import { atmosphericFogRange, environmentLighting, moonlitSceneLighting, shadowSource } from '../../environment-lighting';
import { climateZone, seasonsForLatitude } from '../../geography';
import type { ShelterIndex } from '../../shelter';
import { celestialState } from '../../sky';
import type { World } from '../../world';

interface EnvironmentDependencies {
  scene: THREE.Scene;
  ambient: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  moon: THREE.DirectionalLight;
  precipitation: Pick<Precipitation, 'update'>;
  shelter: ShelterIndex;
  readonly world: Pick<World, 'heightAt' | 'setSeason'>;
  readonly player: THREE.Object3D;
  vehicle: THREE.Object3D;
  readonly driving: boolean;
  readonly gameMinutes: number;
  readonly day: number;
  readonly seed: number;
  readonly renderDistance: number;
  readonly graphicsQuality: 'low' | 'medium' | 'high';
  readonly fogStart: number;
  readonly fogEnd: number;
  atlasPosition(): { latitude: number };
}

export function createEnvironmentRuntime(deps: EnvironmentDependencies) {
  const nightSky = new THREE.Color();
  const dayAmbient = new THREE.Color('#dff4ff');
  const nightAmbient = new THREE.Color('#91a9d8');
  const dayGround = new THREE.Color('#55704a');
  const nightGround = new THREE.Color('#46556c');
  const twilightSky = new THREE.Color('#bd7865');
  const noonSun = new THREE.Color('#fff1c2');
  const twilightSun = new THREE.Color('#ffc184');

  return function updateEnvironment(dt: number, wind: number) {
    const hour = Math.floor(deps.gameMinutes / 60);
    const minute = Math.floor(deps.gameMinutes % 60);
    document.querySelector('#timeText')!.textContent = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    const mapPosition = deps.atlasPosition();
    const season = Math.abs(mapPosition.latitude) >= 23.5 ? seasonsForLatitude(mapPosition.latitude, deps.day) : seasonForDay(deps.day);
    const weatherBase = weatherForDay(deps.day, deps.seed);
    const positionHeight = deps.world.heightAt(deps.player.position.x, deps.player.position.z);
    const climate = climateZone(mapPosition.latitude, positionHeight, 800, 0.5, deps.seed);
    const weather = climate === 'hot-desert' || climate === 'savanna' || climate === 'steppe'
      ? (weatherBase === 'Rain' || weatherBase === 'Storm' || weatherBase === 'Snow' ? 'Clear' : weatherBase)
      : climate === 'polar-ice' || climate === 'tundra'
        ? (weatherBase === 'Rain' || weatherBase === 'Storm' ? 'Snow' : weatherBase)
        : weatherBase;
    document.querySelector('#seasonText')!.textContent = `${season.toUpperCase()} · DAY ${deps.day} · ${weather.toUpperCase()}`;
    deps.world.setSeason(season);
    deps.precipitation.update(weather, deps.driving ? deps.vehicle.position : deps.player.position, dt, deps.shelter, wind);
    const shelterPosition = deps.driving ? deps.vehicle.position : deps.player.position;
    const shelter = deps.shelter.status(shelterPosition.x, shelterPosition.y, shelterPosition.z);
    const shelterStatus = document.querySelector<HTMLElement>('#shelterStatus')!;
    shelterStatus.classList.toggle('hidden', shelter === 'outside');
    if (shelterStatus.textContent !== shelter.toUpperCase()) shelterStatus.textContent = shelter.toUpperCase();
    const celestial = celestialState(deps.gameMinutes, deps.day, mapPosition.latitude);
    const lighting = environmentLighting(deps.gameMinutes, weather, celestial.sun.y);
    const moonlit = moonlitSceneLighting(lighting, celestial.illumination, celestial.moon.y);
    if (deps.scene.fog instanceof THREE.Fog) {
      const fog = atmosphericFogRange(deps.fogStart, deps.fogEnd, deps.renderDistance, deps.graphicsQuality, weather, lighting.daylight, positionHeight);
      deps.scene.fog.near = THREE.MathUtils.damp(deps.scene.fog.near, fog.near, 1.5, dt);
      deps.scene.fog.far = THREE.MathUtils.damp(deps.scene.fog.far, fog.far, 1.5, dt);
    }
    deps.ambient.intensity = THREE.MathUtils.damp(deps.ambient.intensity, moonlit.hemisphere, 5, dt);
    deps.sun.intensity = THREE.MathUtils.damp(deps.sun.intensity, lighting.sunlight, 5, dt);
    deps.moon.intensity = THREE.MathUtils.damp(deps.moon.intensity, moonlit.moonlight, 5, dt);
    const casting = shadowSource(celestial.sun.y, lighting.sunlight, celestial.moon.y, moonlit.moonlight);
    deps.sun.castShadow = casting === 'sun';
    deps.moon.castShadow = casting === 'moon';
    deps.ambient.color.lerpColors(nightAmbient, dayAmbient, lighting.daylight);
    deps.ambient.groundColor.lerpColors(nightGround, dayGround, lighting.daylight);
    deps.sun.color.lerpColors(noonSun, twilightSun, lighting.twilight);
    nightSky.setHSL(0.60 - 0.07 * lighting.daylight, 0.38, lighting.skyBrightness);
    nightSky.lerp(twilightSky, lighting.twilight * 0.35);
    if (deps.scene.background instanceof THREE.Color) deps.scene.background.lerp(nightSky, 1 - Math.exp(-5 * dt));
    if (deps.scene.fog instanceof THREE.Fog && deps.scene.background instanceof THREE.Color) deps.scene.fog.color.copy(deps.scene.background);
    return { season, weather, celestial, lighting };
  };
}
