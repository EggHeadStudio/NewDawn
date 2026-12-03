import * as THREE from 'three';

const roughnessChunk = '#include <roughnessmap_fragment>';
export function cowCoatFragmentShader(fragmentShader: string) {
  return fragmentShader.replace(roughnessChunk, `${roughnessChunk}
// Source atlas mean roughness is ~0.44; retain variation and moist muzzle detail
// while giving the short coat a restrained satin, rather than oily, response.
roughnessFactor = mix(0.20, 1.0, roughnessFactor);`);
}

/** One cached prototype material, with all source PBR maps preserved/shared. */
export function createCowCoatMaterial(source: THREE.Material) {
  if (!(source instanceof THREE.MeshStandardMaterial)) return source;
  const material = source.clone();
  material.name = `${source.name}-newdawn-short-coat`;
  material.onBeforeCompile = shader => { shader.fragmentShader = cowCoatFragmentShader(shader.fragmentShader); };
  material.customProgramCacheKey = () => 'newdawn-cow-short-coat-v1';
  return material;
}
