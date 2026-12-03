import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

// Original is retained locally; no network, runtime decoders or paid tools required.
const input = 'art-source/wildlife-request/bay-horse-original.glb';
const output = 'public/assets/animals/bay-horse.glb';
const original = await readFile(input);
if (createHash('sha256').update(original).digest('hex') !== '85615b21bd84c26502be1f3350a0e5026d114851a7b16065bb37be489651b54f') {
  throw new Error('Unrecognized Bay Horse source');
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const document = await io.read(input);
await document.transform(simplify({ simplifier: MeshoptSimplifier, ratio: 0.14, error: 0.005 }));
for (const animation of document.getRoot().listAnimations()) animation.setName(animation.getName().toLowerCase());
for (const texture of document.getRoot().listTextures()) {
  const image = texture.getImage();
  if (!image) throw new Error('Horse texture has no embedded image');
  const converted = sharp(image).resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true });
  if ((await sharp(image).metadata()).hasAlpha) {
    texture.setImage(await converted.png().toBuffer()).setMimeType('image/png');
  } else {
    texture.setImage(await converted.jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toBuffer()).setMimeType('image/jpeg');
  }
}
await io.write(output, document);
console.log(`${output}: ${createHash('sha256').update(await readFile(output)).digest('hex')}`);
