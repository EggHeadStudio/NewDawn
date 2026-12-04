import { MeshPhysicalMaterial, Vector2 } from 'three';

type ScalarUniform = { value: number };

export const COASTAL_REPEAT_METERS = 384;
const spatialFrequency = (cycles: number) => (cycles * 2 * Math.PI / COASTAL_REPEAT_METERS).toFixed(10);

export function createCoastalWaterMaterial(origin: Vector2, time: ScalarUniform, wind: ScalarUniform) {
  const water = new MeshPhysicalMaterial({
    color: '#4e9daa', transparent: true, opacity: 0.76, roughness: 0.24, metalness: 0.05, depthWrite: false,
  });
  water.onBeforeCompile = shader => {
    shader.uniforms.waterTime = time;
    shader.uniforms.waterWind = wind;
    shader.uniforms.waterOrigin = { value: origin };
    const shared = `
      uniform float waterTime;
      uniform float waterWind;
      varying vec2 waterCoordinate;
      varying float shoreDepth;
      vec2 coastalPhase(vec2 p) {
        return vec2(dot(p, vec2(0.392699082, 0.261799388)) - waterTime,
                    dot(p, vec2(-0.261799388, 0.392699082)) - waterTime * 0.65);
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
        vec2 phase = coastalPhase(waterCoordinate);
        float swell = sin(phase.x) + 0.4 * sin(phase.y);
        transformed.z += swell * (0.012 + waterWind * 0.035) * smoothstep(0.02, 0.75, shoreDepth);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${shared}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 phase = coastalPhase(waterCoordinate);
        float sea = sin(phase.x) + 0.4 * sin(phase.y);
        float energy = clamp(waterWind * 0.625, 0.0, 1.0);
        float crossSwell = sin(dot(waterCoordinate, vec2(${spatialFrequency(7)}, ${spatialFrequency(-11)})) + waterTime * 0.35);
        float gust = sin(dot(waterCoordinate, vec2(${spatialFrequency(3)}, ${spatialFrequency(5)})) - waterTime * 0.15);
        float chop = sin(phase.x * 2.0 + phase.y);
        float streaks = sin(phase.y * 3.0 + phase.x + crossSwell * 1.7);
        float whitecaps = smoothstep(1.15, 1.48, sea + chop * 0.12 + gust * 0.22 + crossSwell * 0.17) * smoothstep(0.35, 0.9, energy);
        float ribbons = smoothstep(-0.45, 0.55, streaks + gust * 0.55);
        whitecaps *= smoothstep(0.5, 1.6, shoreDepth) * mix(0.22, 1.0, ribbons);
        float breakPhase = shoreDepth * 6.0 + waterTime * 2.0 + 0.5 * sin(phase.y) + 0.52 * crossSwell;
        float breakers = smoothstep(0.63 - energy * 0.26, 0.98, sin(breakPhase));
        float shallows = smoothstep(0.015, 0.13, shoreDepth) * (1.0 - smoothstep(0.35, 1.12, shoreDepth));
        float foam = clamp(whitecaps * 0.53 + breakers * shallows * (0.26 + energy * 0.46) * mix(0.57, 1.0, ribbons), 0.0, 1.0);
        diffuseColor.rgb *= 0.91 + sea * 0.105;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.87, 0.83), foam);
        diffuseColor.a = mix(diffuseColor.a, 0.95, foam) * smoothstep(0.0, 0.24, shoreDepth);`);
  };
  return water;
}
