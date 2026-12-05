"""One offline Grizzly Bear derivative, Blender 4.3 + repository's locked Sharp.

From the NewDawn checkout:
  Blender -b --factory-startup --python-exit-code 1 --python /path/to/this.py -- /absolute/scratch

The Blender file is editable, not the runtime serializer: import the exact patched
GLB after packing. Direct accessor patching retains the shipped skin, animations,
UV groom and vertex order instead of round-tripping them through Blender.
"""
from hashlib import sha256
from pathlib import Path
import json
import math
import struct
import subprocess
import sys
import zlib

import bpy
import numpy as np

ROOT = Path.cwd()
OUT = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
assert OUT.is_dir() and ROOT.resolve() not in (OUT, *OUT.parents), "Scratch output only"
SOURCE = ROOT / "public/assets/animals/grizzly-bear.glb"
PIN = "d2f099d2714266d5c62b884c8a1224c3b67bea258fa49eb3d329ab9539a64fce"
raw = SOURCE.read_bytes()
assert sha256(raw).hexdigest() == PIN
json_len = struct.unpack_from("<I", raw, 12)[0]
doc = json.loads(raw[20:20 + json_len])
buffer = bytearray(raw[28 + json_len:])
fur = doc["meshes"][0]["primitives"][0]
assert doc["materials"][fur["material"]]["name"] == "Fur"
assert len(doc["buffers"]) == 1


def attr(name, dtype, width):
    a = doc["accessors"][fur["attributes"][name]]
    view = doc["bufferViews"][a["bufferView"]]
    dtype = np.dtype(dtype)
    return np.ndarray((a["count"], width), dtype, buffer,
                      view.get("byteOffset", 0) + a.get("byteOffset", 0),
                      (view["byteStride"], dtype.itemsize))


def smooth(a, b, value):
    t = np.clip((value - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(value, center, span):
    return np.maximum(0, 1 - ((value - center) / span) ** 2) ** 2


def reshape(points):
    """Broaden and raise the load-bearing shoulder, blending into the ruff."""
    x, y, z = points.T
    top = smooth(.82, 1.133, y)
    span = np.where(z < .25, .265, .203)
    ridge = (np.exp(-((z - .25) / span)**2) * smooth(-.32, -.18, z) * (1 - smooth(.58, .69, z)))
    # Short asymmetrical breaks in the guard-hair outline, not a row of spikes.
    crest = (.004 * np.sin(z * 48.0 + x * 15.0)
             + .0025 * np.sin(z * 88.0 - x * 38.0))
    raise_by = ridge * top * np.exp(-((x + .008) / .39) ** 2) * (.124 + crest)
    # Side volume tapers to zero above the knees and ahead of the ears.
    shoulder = bump(z, .31, .455) * smooth(.61, .86, y) * (1 - .36 * top)
    ruff = bump(z, .53, .235) * bump(y, .87, .22) * smooth(.615, .745, y)
    widen = x * (.178 * shoulder + .155 * ruff)
    # A little volume on the lower throat, without moving the jaw or mouth.
    throat = -.031 * bump(z, .53, .25) * bump(y, .729, .124)
    return points + np.column_stack((widen, raise_by + throat, np.zeros_like(z)))


def keep_normals(points, original, transformed):
    # Inverse transpose of the continuous sculpt. Exact original normals outside
    # the edited form; smooth authored normals (including UV seams) everywhere.
    step = np.eye(3) * 1e-4
    jac = np.stack([(reshape(points + h) - reshape(points - h)) / 2e-4 for h in step], axis=-1)
    n = np.linalg.solve(jac.transpose(0, 2, 1), original[..., None])[..., 0]
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    changed = np.any(points != transformed, axis=1)
    return np.where(changed[:, None], n, original)


def paint(points, color):
    """Pigment zones follow the anatomy rather than the repeating groom UV."""
    x, y, z = points.T
    coat = smooth(.40, .68, y) * (1 - smooth(.61, .79, z))
    mantle = bump(z, .12, .72) * smooth(.77, 1.12, y)
    # Cool upper layers, warmer dark underfur. Don't recolor limb cuffs/face.
    tint = color[:, :3] * (1 - coat[:, None] * np.array([.16, .12, .05]))
    tint += (coat * mantle)[:, None] * np.array([.006, .011, .012])
    # Irregular, swept, larger clusters retain contrast after the groom tile mips.
    side = np.sqrt(x * x + .0006)
    across = y + .38 * z + .62 * side + .029 * np.sin(z * 6.2 + x * 5.1)
    along = z - .23 * y + .08 * np.sin(x * 4.8 + z * 3.3)
    band = (np.sin(across * 67 + np.sin(along * 19) * 1.5)
            + .56 * np.sin(across * 103 - along * 23 + x * 15)
            + .46 * np.sin(across * 33 + along * 37 - x * 9))
    interlock = .72 + .28 * np.sin(along * 33 + np.sin(across * 54))
    shade = np.maximum(0, -.49 - band) * interlock * coat
    tip = np.maximum(0, band - .37) * coat * (.42 + .52 * mantle)
    tint *= 1 - shade[:, None] * .103
    tint = tint * (1 + (tip * .20)[:, None]) + tip[:, None] * np.array([.023, .018, .013])
    return np.column_stack((np.clip(tint, 0, 1), color[:, 3]))


N = 512


def png(path, array):
    pix = np.uint8(np.rint(np.clip(array, 0, 1) * 255))
    channels = pix.shape[-1]
    shape = struct.pack(">IIBBBBB", N, N, 8, {1: 0, 3: 2}[channels], 0, 0, 0)
    data = b"".join(b"\0" + r.tobytes() for r in pix)

    def chunk(tag, binary):
        return struct.pack(">I", len(binary)) + tag + binary + struct.pack(">I", zlib.crc32(tag + binary))

    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", shape)
                     + chunk(b"IDAT", zlib.compress(data, 7)) + chunk(b"IEND", b""))


def groom_tiles(source_color, source_normal):
    """Paint wrapping fibre locks along the existing artist-combed V axis."""
    rng = np.random.default_rng(621744)
    relief = np.zeros((N, N), dtype=np.float64)
    pigment = np.zeros_like(relief)

    def strand(x, y, length, width, lean, curvature, strength, dye):
        max_x = int(math.ceil(width + abs(lean) + abs(curvature) + 2))
        xi = np.arange(math.floor(x) - max_x, math.floor(x) + max_x + 1)[None, :]
        yi = np.arange(math.floor(y) - 1, math.ceil(y + length) + 1)[:, None]
        t = np.clip((yi - y) / length, 0, 1)
        midline = x + lean * t + curvature * np.sin(t * np.pi)
        half = width * (.09 + .91 * (1 - t) ** .65)
        cross = np.maximum(0, 1 - ((xi - midline) / half)**2) ** 2
        mask = cross * smooth(0, .18, t) * (1 - smooth(.76, 1, t))
        relief[yi % N, xi % N] += strength * mask
        # Brighter, desaturated terminal fibres; darker at their roots.
        pigment[yi % N, xi % N] += dye * mask * (.22 + .78 * smooth(.13, .79, t))

    for _ in range(117):
        x, y = rng.uniform(0, N, 2)
        length, width = rng.uniform(55, 159), rng.uniform(6, 20)
        lean, turn = rng.uniform(-15, 15), rng.uniform(-6, 6)
        strand(x, y, length, width, lean, turn, rng.uniform(.20, .57), rng.uniform(-.16, .12))
        # Group fraying thinner guard hairs rather than a uniform rib mesh.
        for i in range(rng.integers(4, 9)):
            strand(x + rng.uniform(-.66, .66) * width, y + rng.uniform(-.12, .24) * length,
                   length * rng.uniform(.54, 1.07), rng.uniform(.7, 2.65),
                   lean * rng.uniform(.82, 1.16), turn + rng.uniform(-2, 2),
                   rng.uniform(.08, .24), rng.uniform(-.07, .16))
    for _ in range(1500):
        x, y = rng.uniform(0, N, 2)
        strand(x, y, rng.uniform(11, 58), rng.uniform(.48, 1.5),
               rng.uniform(-4, 4), rng.uniform(-1.6, 1.6), rng.uniform(.025, .09), rng.uniform(-.035, .07))
    dye = np.tanh(pigment * 2.0)
    tint = np.stack((.826 + .154 * dye, .829 + .169 * dye, .822 + .176 * dye), axis=-1)
    # Preserve the licensed tile's small directional fibres. Broad taper locks
    # sit over, rather than wash out, the original fine growth pattern.
    color = tint + .77 * (source_color - source_color.mean(axis=(0, 1)))
    dx = (np.roll(relief, -1, axis=1) - np.roll(relief, 1, axis=1)) * .98
    dy = (np.roll(relief, -1, axis=0) - np.roll(relief, 1, axis=0)) * .98
    source_xy = source_normal[:, :, :2] * 2 - 1
    normal = np.stack((-dx + .72 * source_xy[:, :, 0],
                       -dy + .72 * source_xy[:, :, 1], np.ones_like(dx)), axis=-1)
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    return color, .5 + .5 * normal


positions = attr("POSITION", "<f4", 3)
normals = attr("NORMAL", "<f4", 3)
colors = attr("COLOR_0", "<u2", 4)
old = positions.astype(np.float64)
new = reshape(old)
normals[:] = keep_normals(old, normals.astype(np.float64), new)
colors[:] = np.rint(paint(old, colors.astype(np.float64) / 65535.0) * 65535)
positions[:] = new
assert np.array_equal(positions[old[:, 1] < .40], old[old[:, 1] < .40])
pa = doc["accessors"][fur["attributes"]["POSITION"]]
pa["min"], pa["max"] = positions.min(axis=0).tolist(), positions.max(axis=0).tolist()

material = doc["materials"][fur["material"]]
def image_view(index):
    return doc["images"][doc["textures"][index]["source"]]["bufferView"]


def source_pixels(index):
    view = doc["bufferViews"][image_view(index)]
    start = view.get("byteOffset", 0)
    encoded = bytes(buffer[start:start + view["byteLength"]])
    decoded = subprocess.run(["node", "--input-type=module", "-e", """
        import sharp from 'sharp';
        const chunks = [];
        for await (const chunk of process.stdin) chunks.push(chunk);
        const image = await sharp(Buffer.concat(chunks)).removeAlpha().toColourspace('srgb')
           .raw().toBuffer({resolveWithObject:true});
        if (image.info.width !== 512 || image.info.height !== 512 || image.info.channels !== 3)
           throw new Error('Unexpected source tile');
        process.stdout.write(image.data);
    """], input=encoded, stdout=subprocess.PIPE, cwd=ROOT, check=True).stdout
    return np.frombuffer(decoded, dtype=np.uint8).reshape(N, N, 3).astype(np.float64) / 255


base_index = material["pbrMetallicRoughness"]["baseColorTexture"]["index"]
normal_index = material["normalTexture"]["index"]
color, normal = groom_tiles(source_pixels(base_index), source_pixels(normal_index))
png(OUT / "guard-color.png", color)
png(OUT / "guard-normal.png", normal)
subprocess.run(["node", "--input-type=module", "-e", """
    import sharp from 'sharp';
    import {join} from 'node:path';
    const out = process.argv[1];
    for(const [name,q,sub] of [['guard-color',83,'4:2:0'], ['guard-normal',78,'4:4:4']]) {
      await sharp(join(out,name+'.png')).jpeg({quality:q,chromaSubsampling:sub,mozjpeg:true})
        .toFile(join(out,name+'.jpg'));
    }
""", str(OUT)], cwd=ROOT, check=True)

material["pbrMetallicRoughness"]["roughnessFactor"] = .9
material["normalTexture"]["scale"] = 1.0
updates = {
    image_view(base_index): (OUT / "guard-color.jpg").read_bytes(),
    image_view(normal_index): (OUT / "guard-normal.jpg").read_bytes(),
}
assert len(updates) == 2
new_bin = bytearray()
for index, view in enumerate(doc["bufferViews"]):
    offset = view.get("byteOffset", 0)
    data = updates.get(index, buffer[offset:offset + view["byteLength"]])
    new_bin += b"\0" * (-len(new_bin) % 4)
    view["byteOffset"], view["byteLength"] = len(new_bin), len(data)
    new_bin.extend(data)
new_bin += b"\0" * (-len(new_bin) % 4)
doc["buffers"][0]["byteLength"] = len(new_bin)
doc["asset"]["extras"]["newDawnDerivative"] = (
    "NewDawn shoulder/ruff form, vertex pigments and directional groom overlay on original fine fibres; "
    "derived from Grizzly Bear by vinish.dev under CC BY 4.0, no endorsement."
)
header = json.dumps(doc, separators=(",", ":")).encode()
header += b" " * (-len(header) % 4)
target = OUT / "grizzly-mantle.glb"
target.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(new_bin), len(header), b"JSON")
                   + header + struct.pack("<I4s", len(new_bin), b"BIN\0") + new_bin)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(target))
bpy.context.scene.unit_settings.system = "METRIC"
note = bpy.data.texts.new("NewDawn grizzly mantle provenance")
note.write(doc["asset"]["extras"]["newDawnDerivative"] + "\nSource: https://vinish.dev/free-3d-models/bears\n"
           + "License: https://creativecommons.org/licenses/by/4.0/\n"
           + "Build pinned source with author_grizzly_mantle.py. This blend is an editable review source, "
           + "not the exact skin/clip serializer. Textures packed.\n")
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "grizzly-mantle.blend"))
print("Baked tile JPEG bytes", [len(x) for x in updates.values()])
print("Unchanged support vertices", int((old[:, 1] < .40).sum()), "maximum sculpt delta metres",
      np.linalg.norm(new - old, axis=1).max(), "candidate bytes", target.stat().st_size)
print("SHA-256", sha256(target.read_bytes()).hexdigest())
