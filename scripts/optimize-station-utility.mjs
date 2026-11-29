import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { dedup, prune } from '@gltf-transform/functions';
import sharp from 'sharp';
import { resolve } from 'node:path';

const [source, output] = process.argv.slice(2);
if (!source || !output) throw new Error('Usage: node scripts/optimize-station-utility.mjs source-directory output.glb');
const files = {
  'utility_box_01_1k.gltf': 'a9154d210827ea508c59cb5917ca1d0f',
  'utility_box_01.bin': '5fa84789b367c3f04786e3ba92333c50',
  'textures/utility_box_01_diff_1k.jpg': '3e76f9da5032c98ed48e1b3e4cad2511',
  'textures/utility_box_01_nor_gl_1k.jpg': '688a6e1925ad7bbcd562cb714165330e',
  'textures/utility_box_01_arm_1k.jpg': 'f2b9e218e14b40108b5b84344c3d26ec',
};
for (const [file, expected] of Object.entries(files)) {
  const hash = createHash('md5').update(await readFile(resolve(source, file))).digest('hex');
  if (hash !== expected) throw new Error(`Unexpected source checksum: ${file}`);
}
const io = new NodeIO();
const document = await io.read(resolve(source, 'utility_box_01_1k.gltf'));
for (const texture of document.getRoot().listTextures()) {
  const image = texture.getImage();
  if (!image) throw new Error(`Missing texture: ${texture.getName()}`);
  texture.setImage(await sharp(image).resize(512, 512).jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer());
  texture.setMimeType('image/jpeg');
}
await document.transform(prune(), dedup());
await io.write(output, document);
