import { MeshPhysicalMaterial, Vector2 } from 'three';
import type { Weather } from '../../calendar';
import { COASTAL_REPEAT_METERS, COAST_WAVE, OFFSHORE_DEPTH, OCEAN_SWELL } from './sea-surface';

type ScalarUniform = { value: number };

const spatialFrequency = (cycles: number) => (cycles * 2 * Math.PI / COASTAL_REPEAT_METERS).toFixed(10);
const [a, b] = COAST_WAVE.map(value => value.toFixed(10));
const [u, v, s, t] = OCEAN_SWELL.map(value => value.toFixed(10));

export function seaWeatherEnergy(weather: Weather) {
  return weather === 'Storm' ? 1 : weather === 'Rain' ? 0.68 : weather === 'Cloudy' || weather === 'Snow' ? 0.12 : 0;
}

export function createCoastalWaterMaterial(origin: Vector2, time: ScalarUniform, wind: ScalarUniform, storm: ScalarUniform) {
  const water = new MeshPhysicalMaterial({
    color: '#4e9daa', transparent: true, opacity: 0.76, roughness: 0.19, metalness: 0.02, depthWrite: false,
  });
  water.onBeforeCompile = shader => {
    shader.uniforms.waterTime = time;
    shader.uniforms.waterWind = wind;
    shader.uniforms.waterStorm = storm;
    shader.uniforms.waterOrigin = { value: origin };
    const shared = `
      uniform float waterTime;
      uniform float waterWind;
      uniform float waterStorm;
      varying vec2 waterCoordinate;
      varying float shoreDepth;
      vec2 coastalPhase(vec2 p) {
        return vec2(dot(p, vec2(${a}, ${b})) - waterTime,
                    dot(p, vec2(-${b}, ${a})) - waterTime * 0.65);
      }
      vec2 oceanPhase(vec2 p) {
        return vec2(dot(p, vec2(${u}, ${v})) - waterTime * 0.7,
                    dot(p, vec2(${s}, ${t})) - waterTime * 0.95);
      }
      float offshoreEnergy(float depth) {
        return smoothstep(${OFFSHORE_DEPTH[0]}, ${OFFSHORE_DEPTH[1]}, depth) * waterStorm;
      }
      float surfaceHeight(vec2 p, float depth) {
        vec2 coast = coastalPhase(p);
        vec2 ocean = oceanPhase(p);
        float ripple = sin(coast.x) + 0.4 * sin(coast.y);
        float swell = sin(ocean.x) + 0.42 * sin(ocean.y);
        return (ripple * (0.008 + waterWind * (0.005 + 0.02 * waterStorm))
          + swell * (0.018 + 0.66 * offshoreEnergy(depth))) * smoothstep(0.02, 0.95, depth);
      }`;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec2 waterOrigin;
        attribute vec2 waterOffset;
        attribute float waterDepth;
        ${shared}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        waterCoordinate = waterOffset + waterOrigin;
        shoreDepth = waterDepth;
        transformed.z += surfaceHeight(waterCoordinate, shoreDepth);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${shared}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 phase = coastalPhase(waterCoordinate);
        float sea = sin(phase.x) + 0.4 * sin(phase.y);
        float energy = offshoreEnergy(shoreDepth);
        vec2 ocean = oceanPhase(waterCoordinate);
        float crossSwell = sin(dot(waterCoordinate, vec2(${spatialFrequency(7)}, ${spatialFrequency(-11)})) + waterTime * 0.35);
        float gust = sin(dot(waterCoordinate, vec2(${spatialFrequency(3)}, ${spatialFrequency(5)})) - waterTime * 0.15);
        float chop = sin(phase.x * 2.0 + phase.y);
        float streaks = sin(phase.y * 3.0 + phase.x + crossSwell * 1.7);
        float pores = sin(phase.x * 17.0 - phase.y * 11.0) * sin(phase.y * 14.0 + gust * 2.0);
        float lace = smoothstep(-0.45, 0.42, streaks + gust * 0.55 + pores * 0.36);
        float crest = sin(ocean.x) + 0.38 * sin(ocean.y) + chop * 0.13 + gust * 0.09;
        float whitecaps = smoothstep(0.93, 1.31, crest) * energy * mix(0.15, 1.0, lace);
        float breakPhase = shoreDepth * 6.0 + waterTime * 2.0 + 0.6 * sin(phase.y) + 0.62 * crossSwell;
        float breakers = smoothstep(0.52 - waterStorm * 0.25, 0.98, sin(breakPhase + pores * 0.25));
        float shallows = smoothstep(0.015, 0.1, shoreDepth) * (1.0 - smoothstep(0.42, 1.22, shoreDepth));
        float foam = clamp(whitecaps * 0.88 + breakers * shallows * (0.27 + waterStorm * 0.60) * mix(0.18, 1.0, lace), 0.0, 1.0);
        float deep = smoothstep(0.25, 6.5, shoreDepth);
        vec3 up = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));
        float grazing = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), up)), 0.0, 1.0), 4.0);
        vec3 pigment = mix(vec3(0.095, 0.36, 0.38), vec3(0.014, 0.10, 0.15), deep);
        pigment = mix(pigment * (0.93 + sea * 0.065), vec3(0.24, 0.35, 0.41), grazing * 0.65);
        diffuseColor.rgb = mix(pigment, vec3(0.84, 0.92, 0.92), foam);
        diffuseColor.a = mix(mix(0.48, 0.93, max(deep, grazing)), 0.98, foam) * smoothstep(0.0, 0.15, shoreDepth);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 ripplePhase = coastalPhase(waterCoordinate);
        float rippleBump = (sin(7.0 * ripplePhase.x + 4.0 * ripplePhase.y) +
          0.45 * sin(9.0 * ripplePhase.y - 3.0 * ripplePhase.x)) *
          (0.005 + waterStorm * 0.009) * smoothstep(0.02, 0.7, shoreDepth);
        vec3 surface = -vViewPosition + normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0)) * rippleBump;
        vec3 waveNormal = normalize(cross(dFdx(surface), dFdy(surface)));
        normal = dot(normal, waveNormal) < 0.0 ? -waveNormal : waveNormal;`);
  };
  return water;
}
