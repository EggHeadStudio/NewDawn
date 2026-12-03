# Wildlife request — local asset evidence (not final visual acceptance)

## Bay Horse

- Author/publisher: **vinish.dev**.
- Verified source page: <https://vinish.dev/free-3d-models/horses>.
- Original download: <https://vinish-models.pages.dev/horses/bay-horse.glb>.
- License: **CC BY 4.0**, <https://creativecommons.org/licenses/by/4.0/>.
- The source page expressly permits commercial use, modification and sharing with attribution. Original `asset.copyright` and `asset.extras` independently identify the same author/license. Verified 2026-12-03.
- Original retained here as `bay-horse-original.glb`: **4,588,476 bytes**, SHA-256 `85615b21bd84c26502be1f3350a0e5026d114851a7b16065bb37be489651b54f`.
- Local runtime candidate: `public/assets/animals/bay-horse.glb`: **1,360,436 bytes**, SHA-256 `48a4031c3719d69ccd00c07c905cfd395113e9b06c29b2f207f53720ddfbca0b`.
- Rebuild: `node scripts/prepare-request-horse.mjs`. It checks the original hash, simplifies to **14,986 triangles**, lowercases the six animation names and JPEG-encodes non-alpha maps at at most 512 pixels. Two consecutive rebuilds reproduced the bundled hash with the current lockfile.
- **32 joints**, one skinned mesh with **eight primitives/material draws**; `idle`, `walk`, `trot`, `gallop`, `graze`, `rear`. Nine local embedded JPEG maps: four 512², five 256². Estimated mipmapped RGBA8 texture storage is **7 MiB**, before driver/skeleton overhead; this is not measured VRAM.
- Source describes 1.63 m at the withers, +Y up, +Z forward, metre scale. Structural tests load the real bundled geometry through Three.js and verify human-relative overall bounds and genuine hoof-joint motion. `scripts/audit-request-quadrupeds.mjs` measures median backwards hoof speed during low stance: about **1.20 m/s walk, 3.12 trot, 9.0–9.5 gallop**. Runtime playback uses 1.20 / 3.12 / 9.1 calibration; physical-device and terrain foot-contact acceptance remain open.
- Local license/credit: `public/assets/animals/bay-horse-LICENSE.txt`. Attribution is linked in the in-game credits; model and license are included in the offline shell. Parent browser verification is recorded separately in `TEST_REPORT.md`.
- `horse` now participates in ordinary wildlife simulation and presentation: two deterministic habitat-checked grassland spawns in new worlds, 5 health, walking/herding/fleeing/rest, checked save fields, bounded reproduction/growth, carcasses/scavenging, and a narrow 2.8 m-long capsule collision profile. Normal presentation loads this licensed asset and keeps an explicitly labelled metre-scale fallback on failure. Existing horse-free saves remain unchanged rather than refilling population on load.
- `createAuthoredHorse` in `src/authored-animal.ts` remains an optional standalone entry point to the same asset. **Ownership, taming, bucking and riding are not implemented or claimed.**
- Integration subsequently inspected normal-distance standing/galloping gameplay and checked actual displacement, desktop/touch-emulated reload and production offline use. The full-run failure and corrected verification boundaries are recorded in `TEST_REPORT.md`; no final anatomy/gait/physical-device claim is made. There is no horse distance LOD, authored death or recumbent-sleep clip.

## Existing cow source verification

- Author/publisher: **tevy.dev**.
- Source: <https://tevy.dev/models/dairy-cow>.
- Pinned download: <https://tevy.dev/models/dairy-cow/v2/lod1.glb>.
- License: **CC0 1.0**, <https://creativecommons.org/publicdomain/zero/1.0/>.
- Original retained here as `dairy-cow-v2-original.glb`: **712,912 bytes**, SHA-256 `4dd5e3d6770f7c262fbe775a8c0a9e83112d9978d2349f82938fba1de58dc8db`.
- This hash is **already** the cow source pinned by `scripts/convert-wildlife.mjs`. Downloading it again did not deliver a new cow shape. No replacement is represented as new anatomy.
- Publisher specifies in-place walk **1.1 m/s**, trot **2.6 m/s**. The runtime previously switched to trot at 1 m/s; the new species-specific switch retains walk at 1.1 m/s and plays each clip at its nominal rate. Simulation flee speed now reaches the actual cow trot rate.
- The source clips and dimensions have structural unit coverage, not normal-camera visual acceptance. Natural foot contact, shape acceptance, juvenile anatomy, and physical-device profiling remain open.
- Runtime presentation now conforms cow/horse body posture to their actual four-hoof support plane, rather than always standing upright on a single centre height. Pitch/roll and vertical adjustment are bounded; this does not provide full foot IK or new mesh topology. Canonical positions are not shifted.
- The source cow roughness atlas has mean green roughness approximately **112/255 = 0.44**. One cached cow material preserves the original colour/normal/roughness maps and remaps roughness to `0.20 + 0.80*r` for a restrained satin coat while retaining moist low-roughness areas. No new texture upload or material per animal is required. Parent gameplay screenshots must judge this change; it is not final art acceptance.
