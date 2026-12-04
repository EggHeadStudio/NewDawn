/** Local-only contact sheet from actual-GLB Blender views; no uploads. */
import sharp from 'sharp';
import { resolve } from 'node:path';

const directory = process.argv[2];
if (!directory?.startsWith('/')) throw new Error('Supply absolute artifact directory');
const names = process.argv.slice(3);
if (!names.length) throw new Error('Supply actual rendered asset stems');
const width = 512, height = 544, composite = [];
for (const [row, name] of names.entries()) {
  for (const lod of [0, 1, 2]) {
    composite.push({ input: await sharp(resolve(directory, `${name}-LOD${lod}.png`)).png().toBuffer(),
      top: row*height+32, left: lod*width });
    const text = `${name} / LOD${lod}`;
    composite.push({ input: Buffer.from(`<svg width="512" height="32"><rect width="512" height="32" fill="#202820"/><text x="12" y="23" fill="white" font-size="17">${text}</text></svg>`),
      top: row*height, left: lod*width });
  }
}
await sharp({ create: { width: width*3, height: height*names.length, channels: 3, background: '#202820' } })
  .composite(composite).png().toFile(resolve(directory, 'rig-lod-contact-sheet.png'));
console.log(resolve(directory, 'rig-lod-contact-sheet.png'));
