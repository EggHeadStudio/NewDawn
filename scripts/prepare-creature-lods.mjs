/**
 * Offline, index-only LOD preparation. No downloads, vertex resampling, rig
 * retargeting or animation edits. Usage: node scripts/prepare-creature-lods.mjs
 *
 * LOD nodes are storage containers, NOT additional actors. Runtime extracts
 * their index buffers and swaps geometry on the original live SkinnedMesh.
 * Attributes/materials/skin are shared in glTF, so digit weights are identical.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const manifestPath = resolve(ROOT, 'art-source/creature-release/lod-sources.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const report = [];
for (const spec of manifest) {
  const input = resolve(ROOT, spec.input), output = resolve(ROOT, spec.output);
  if (input === output || /prompt10/.test(output)) throw new Error('Protected or destructive output');
  const bytes = await readFile(input);
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== spec.sha256) throw new Error(`Unreviewed source: ${spec.input} ${hash}`);
  const doc = await io.read(input), root = doc.getRoot();
  const counts = [0, 0, 0];
  const draws = root.listNodes().filter(n => n.getMesh()).reduce((n, node) => n + node.getMesh().listPrimitives().length, 0);
  for (const [id, node] of root.listNodes().filter(n => n.getMesh()).entries()) {
    const mesh = node.getMesh(), skin = node.getSkin();
    if (node.getWeights()?.length) throw new Error('Morph-target LOD requires a dedicated preparation path');
    node.setExtras({ ...node.getExtras(), newdawnLodBase: id });
    for (const prim of mesh.listPrimitives()) counts[0] += prim.getIndices().getCount() / 3;
    for (const [level, ratio, error] of [[1, .45, .012], [2, .16, .035]]) {
      const lod = doc.createMesh(`${mesh.getName()}_LOD${level}`);
      for (const prim of mesh.listPrimitives()) {
        if (prim.listTargets().length || prim.getMode() !== 4) throw new Error('Only indexed triangle skins are supported');
        const positions = prim.getAttribute('POSITION');
        // Quantized wildlife stays quantized in the file. Only the offline
        // simplifier needs decoded positions; never alter retained vertices.
        const decoded = new Float32Array(positions.getCount() * 3);
        const point = [0, 0, 0];
        for (let i = 0; i < positions.getCount(); i++) {
          positions.getElement(i, point);
          decoded.set(point, i * 3);
        }
        const original = prim.getIndices();
        const indices = new Uint32Array(original.getArray());
        // Position-only collapse can bridge elbow/neck weight gradients and
        // cause tearing once animated. Preserve normals + actual per-joint
        // influence fields, not just a static bind-pose silhouette.
        const normals = prim.getAttribute('NORMAL');
        const joints = prim.getAttribute('JOINTS_0'), weights = prim.getAttribute('WEIGHTS_0');
        const jointCount = skin?.listJoints().length ?? 0;
        const jointChannels = Math.min(29, jointCount);
        const stride = (normals ? 3 : 0)+jointChannels;
        const attributes = new Float32Array(positions.getCount()*Math.max(1, stride));
        const locked = new Uint8Array(positions.getCount());
        const normal = [], js = [], ws = [];
        for (let vertex = 0; vertex < positions.getCount(); vertex++) {
          const offset = vertex*stride;
          if (normals) {
            normals.getElement(vertex, normal);
            attributes.set(normal, offset);
          }
          if (joints && weights) {
            joints.getElement(vertex, js); weights.getElement(vertex, ws);
            for (let k = 0; k < js.length; k++) {
              if (js[k] < jointChannels) attributes[offset+(normals ? 3 : 0)+js[k]] += ws[k];
              else if (ws[k] > .01) locked[vertex] = 1; // Never discard unrepresented tail/toe influences.
            }
          }
        }
        const importance = [...(normals ? [.05, .05, .05] : []), ...Array(jointChannels).fill(.2)];
        const [reduced, measuredError] = stride ? MeshoptSimplifier.simplifyWithAttributes(indices, decoded, 3,
          attributes, stride, importance, locked, Math.max(3, Math.floor(indices.length*ratio/3)*3), error)
          : MeshoptSimplifier.simplify(indices, decoded, 3, Math.max(3, Math.floor(indices.length*ratio/3)*3), error);
        const copy = prim.clone(); // Attributes, skin weights and materials remain shared.
        const array = positions.getCount() < 65536 ? new Uint16Array(reduced) : reduced;
        copy.setIndices(doc.createAccessor().setType('SCALAR').setArray(array).setBuffer(original.getBuffer()));
        copy.setExtras({ ...copy.getExtras(), newdawnLodError: measuredError });
        lod.addPrimitive(copy);
        counts[level] += reduced.length / 3;
      }
      const storage = doc.createNode(`${node.getName()}__ND_LOD${level}`).setMesh(lod)
        .setExtras({ newdawnLodStorage: level, newdawnLodBase: id });
      if (skin) storage.setSkin(skin); // SAME Skin and joint nodes, never cloned bones.
      node.addChild(storage);
    }
  }
  if (counts[1] >= counts[0] * .9 || counts[2] >= counts[1] * .9) throw new Error(`Ineffective LOD: ${spec.input}`);
  root.setExtras({ ...root.getExtras(), newdawnCreatureLOD: 1, sourceSHA256: hash });
  await mkdir(dirname(output), { recursive: true });
  await io.write(output, doc);
  const result = await readFile(output);
  report.push({ input: spec.input, output: spec.output, sourceBytes: bytes.length, bytes: result.length,
    triangles: counts, draws, joints: root.listSkins().map(s => s.listJoints().length),
    clips: root.listAnimations().map(a => a.getName()),
    sha256: createHash('sha256').update(result).digest('hex') });
}
await writeFile(resolve(ROOT, 'art-source/creature-release/lod-report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
