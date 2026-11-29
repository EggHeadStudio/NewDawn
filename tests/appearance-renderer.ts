import * as THREE from 'three';
import { appearanceOptions, defaultAppearance, type CharacterAppearance } from '../src/appearance';
import { attachAuthoredCharacter, updateAuthoredCharacter } from '../src/authored-character';
import { createCharacter, disposeCharacter } from '../src/characters';

export async function compareAppearanceChoices() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(240, 320, false);
  renderer.setClearColor('#b9c9c4');
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#e9f4f2', '#47604c', 2));
  const light = new THREE.DirectionalLight('#fff0ce', 2.4);
  light.position.set(3, 5, 4);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(35, 240 / 320, 0.1, 30);
  camera.position.set(0, 1.2, 4);
  camera.lookAt(0, 1, 0);
  const gl = renderer.getContext();

  async function render(look: CharacterAppearance) {
    const root = createCharacter(look);
    let failure: unknown;
    attachAuthoredCharacter(root, look, error => { failure = error; });
    const deadline = performance.now() + 30000;
    while (!root.getObjectByName('authored-character')) {
      if (failure) throw failure;
      if (performance.now() > deadline) throw new Error('Timed out loading appearance');
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    scene.add(root);
    updateAuthoredCharacter(root, 0.25, 0, false, undefined, false);
    const images: Uint8Array[] = [];
    for (const angle of [0, Math.PI]) {
      root.rotation.y = angle;
      renderer.render(scene, camera);
      const pixels = new Uint8Array(240 * 320 * 4);
      gl.readPixels(0, 0, 240, 320, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      images.push(pixels);
    }
    scene.remove(root);
    disposeCharacter(root);
    return images;
  }

  const result: Array<{ body: string; field: string; left: string; right: string; changedPixels: number }> = [];
  const fields: Array<keyof CharacterAppearance> = [
    'face', 'skin', 'hair', 'hairColor', 'facialHair', 'hat', 'clothing', 'outfit', 'height',
  ];
  try {
    for (const body of appearanceOptions.body) {
      for (const field of fields) {
        const values = appearanceOptions[field] as readonly string[];
        const images = await Promise.all(values.map(value => render({ ...defaultAppearance(), body, [field]: value })));
        for (let left = 0; left < values.length; left++) for (let right = left + 1; right < values.length; right++) {
          let changedPixels = 0;
          for (let side = 0; side < 2; side++) {
            for (let index = 0; index < images[left][side].length; index += 4) {
              const difference = Math.abs(images[left][side][index] - images[right][side][index])
                + Math.abs(images[left][side][index + 1] - images[right][side][index + 1])
                + Math.abs(images[left][side][index + 2] - images[right][side][index + 2]);
              if (difference > 24) changedPixels++;
            }
          }
          result.push({ body, field, left: values[left], right: values[right], changedPixels });
        }
      }
    }
    const masculine = await render(defaultAppearance());
    const feminine = await render({ ...defaultAppearance(), body: 'feminine' });
    let changedPixels = 0;
    for (let index = 0; index < masculine[0].length; index += 4) {
      if (Math.abs(masculine[0][index] - feminine[0][index])
        + Math.abs(masculine[0][index + 1] - feminine[0][index + 1])
        + Math.abs(masculine[0][index + 2] - feminine[0][index + 2]) > 24) changedPixels++;
    }
    result.push({ body: 'both', field: 'body', left: 'masculine', right: 'feminine', changedPixels });
    await render({ ...defaultAppearance(), hair: 'curly', facialHair: 'moustache', hat: 'beanie' });
    await render({ ...defaultAppearance(), body: 'feminine', hair: 'braided', facialHair: 'braided', hat: 'helmet' });
    return result;
  } finally {
    renderer.dispose();
  }
}
