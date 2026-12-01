# EggHeadStudio: New Dawn

A work-in-progress 3D survival and settlement game. The streamed world uses Earth-scale projected meter coordinates, periodic longitude, reflected polar coordinates, and a scene-root render origin. Player and rover movement steps through a relocating local tangent frame and retains canonical geographic save positions. Terrain, rendering and most collision still use a flat projected frame, so full spherical-world behavior is incomplete. See [development status](DEVELOPMENT_STATUS.md) for limitations.

The long-term vision and unfinished dependencies are recorded in the [master roadmap](MASTER_ROADMAP.md) and [implementation tracker](IMPLEMENTATION_TRACKER.md).

The player, Mira and raiders use bundled skinned character assets; other enemies and the emergency fallback remain procedural. The asset and customization upgrade is incomplete. See [asset catalog](ASSET_CATALOG.md) and [development status](DEVELOPMENT_STATUS.md).

## Local development

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the URL printed by Vite. Node.js 20.19+ or 22.12+ is required. On systems where `npm` works directly, `npm` can replace `npm.cmd`.

### Play

- Choose a character name and use **Customize character** to change appearance and rotate the preview before starting. Clothing and armor options are starting cosmetics, not craftable or equippable items. Authored models approximate some selections; caps, beanies, helmets, facial shape and modern clothes do not yet have matching assets.
- Choose a guided introduction or free exploration before starting. The compact guide follows gathering, Pack, a modular floor and Mira; pause to skip or restart it. Progress is saved, and older saves without guide state continue in free exploration.
- **Walk:** WASD or arrows; hold Shift to run. Movement is camera-relative.
- **Camera:** click the world to activate desktop mouse-look; Escape releases the cursor. Menus release it automatically, and another world click resumes it. The pause menu provides mouse sensitivity, vertical inversion, an optional legacy right-drag mode, auto-follow, distance, rotation-speed, smoothing and terrain-distance controls. Mouse wheel zooms; terrain and buildings can shorten the camera, enclosed rooms bring it closer, and trees and structural pieces blocking the character can fade. Right-drag is the fallback if pointer lock is unavailable.
- **Gather or fight:** Space near trees, rocks, berries, or enemies on desktop. Mobile A gathers; the separate weapon button attacks. Open **Tools**, then **Pack**, to craft an axe or pickaxe; successful crafting immediately equips it. Tools shows the selected hand tool. Desktop shortcuts **1-4** select fists, saw, axe and pickaxe; uncrafted tools cannot be selected, and shortcuts do not run in text fields. Selection persists across saves, independently of the torch.
- **Mine and smelt:** Colored-veined deposits contain stone, clay, sand, coal, copper ore, iron ore or limestone. Use Space or A nearby; each deposit yields material over three hits and stays depleted after reloading. A crafted **and selected** pickaxe is required for stone, coal, ores and limestone; the hint distinguishes crafting from selecting it in Tools. Clay and sand can be collected by hand. Pack shows the materials. Build a **Smelter** (6 wood, 8 stone), approach it and press E or B. Two iron or copper ore plus one coal make one ingot; two sand plus one coal make one glass. Each job takes eight seconds of active simulation; close the panel to let it run. At the smelter, spend two iron ingots and two wood to upgrade an existing pickaxe, doubling deposit yields. Copper ingots, clay and limestone currently have no further recipes.
- **Fire light:** Craft a torch in Pack for two wood and one coal, equip it, then ignite or extinguish it there. Unequipping extinguishes it; it has no fuel timer. A wooden torch post costs three wood. Approach an unlit post with the handheld torch equipped and burning and use E or B to light it; use E or B again to extinguish it. The torch and post states are saved. Only four nearby posts provide dynamic light at once, and distant posts are hidden; post light does not use electricity.
- **Interact:** E near Mira or the rover; elsewhere, E digs. Recruit Mira, build storage, then assign wood or stone gathering.
- **Terrain:** the `◇ Terrain` quick control opens Dig, Raise, Flatten, Smooth and Slope editing with a brush radius. Existing structures and roads are protected. Recent edits can be undone.
- **Roads:** the `╬ Road` quick control places automatically connected dirt, gravel or stone road segments. Gravel costs 2 stone and stone roads cost 4 stone.
- **Atlas:** press M or tap the `◎ Atlas` quick control to open the illustrated world map. Pan and zoom in World/Continent/Region/Local scales, reveal explored regions, add named markers and estimate straight-line route time. Player coordinates and the atlas share the Earth-scale projection; terrain still streams only in bounded nearby 24-meter chunks, without regional LOD.
- **Movement and combat:** press V or use the mobile Jump control to jump. C throws a stone if throwable stones are available. Collect loose rocks to add throwable stones, then choose fists, stick, axe or stones in the Tool Hub. The mobile weapon button shows the selected weapon and stone ammunition. Throws consume one throwable stone and travel as ballistic projectiles in local meters; walls, buildings, natural objects and terrain can stop them. The scene and collision are still projected, so this is not complete planetary-frame integration. The throwable-stone count is separate from the construction-resource counter. Walls and closed structures also obstruct melee attacks.
- **Paint:** the `◒ Paint` quick control targets walls, floors, doors and roofs; it provides starter wood, paint and stone presets, erasing, surface strokes and undo.
- **Graphics:** Pause provides persistent fog start/end, terrain distance and Low/Medium/High quality presets. On touch devices these presets cap internal rendering pixel ratio at 1, 1.25 and 1.5 respectively; interface layout stays at CSS resolution. Settings are stored locally and do not reset the world. Open **Show performance monitor**, resume, then use **Start 30s test** while playing to capture a bounded frame-time distribution. Pausing, hiding the page or changing viewport cancels the test. For a useful comparison, repeat the same route at each quality after assets load. **Copy report** copies local text if the browser permits; nothing is uploaded. Renderer and loaded-chunk counts are snapshots, not GPU timings or physical-device performance certification.
- **Environment:** The procedural sky moves with the calendar and latitude; cloud cover follows weather and the moon changes phase. An initial procedural starfield and faint galactic band fade with daylight and moonlight and are dimmed by clouds; their visual and weather acceptance is incomplete. Streamed ground blends local grass, forest-floor, dirt, sand, rock and snow textures. Five authored tree prototypes include experimental selectively placed adult broadleaf and pine visuals; textured rocks, grass, ferns and shrubs appear alongside fallbacks. Adult crowns remain sparse and mature forest quality and biome coverage are incomplete. Terrain haze responds to weather/daylight, multisampled contexts enable alpha-to-coverage on foliage, localized leaf sightline clearance improves player visibility, and Low reduces the near-detail radius. These changes have no physical-device performance certification. Ocean shading and player water-entry effects animate, nights can be very dark, and wildlife/vehicle water effects are not yet implemented.
- **Build:** B or Build opens the catalog. Choosing a structure closes it and shows a snapped ghost with its cost and placement status. On desktop, aim at terrain with the mouse, left-click or press Space to place, R to rotate, and Escape or a right-click to cancel; right-drag orbits the camera. On touch, drag on the world to aim above your finger, use A to place and B to cancel, and use the edge toolbar to rotate or change buildings. Two-finger gestures orbit and zoom. Green means the position and resources are valid; red explains why placement is blocked.
- **Modular pieces:** the catalog includes wooden floors, walls, door and window frames, doors, glass windows, stairs and flat roofs alongside the existing prefab buildings. Pieces snap to a two-unit grid; use the level buttons (or `[` and `]` on desktop) for levels 0–3. Walls and frames suggest nearby exposed floor edges; Rotate overrides the suggestion and **Auto edge** restores it. Aim a different wall/frame type at an existing edge to replace it, crediting half the old wood cost. A window requires a matching window frame, one wood and one manufactured glass. Remove the pane before removing or replacing its frame; glass is not refunded. Rotate stairs to lead from a lower level to an adjacent upper floor. Install a door in a matching frame, then use E or mobile B nearby to open or close it. To remove a piece, select the same kind, orientation and level, aim at its slot and press **Remove**; half its wood is returned. Remove a door before its frame.
- **Auto roof:** open **Roof style** in the structural placement toolbar to choose flat, gable or single-slope and an automatic or manual slope axis. Closing a modest enclosed wall/frame perimeter buys its missing roof tiles for two wood each. A gable on an irregular footprint falls back to one connected single slope; incompatible existing roofs or upper structures can force flat sections. The game reports a fallback. To change a complete automatic roof, aim inside its room and select **Apply to aimed room**; reshaping uses the existing materials, costs no wood and gives no refund. Manual roofs and partial rooms are not reshaped. An adjacent room roof or upper structure can prevent pitching. Unpaid requests retain their chosen settings and retry on resource changes; disabling Auto roof pauses retries. Toggle it off and on to retry missing tiles on the aimed elevation, paying for replacements. Breaking the perimeter removes automatic tiles with half-wood refunds, while manual roofs remain. Remove pitched roofs before building above them.
- **Shelter:** enclosed rooms and roofs/upper floors are indexed when construction changes. The HUD distinguishes sheltered rooms, open rooms and overhead cover; roof tiles in the occupied room fade when the camera is above them. Rain and snow particles are hidden locally below overhead cover while exterior weather continues. Frames count as enclosure even with an open door or unglazed window: this is visual overhead protection, not thermal insulation or a survival-stat effect. Large or widely separated wall networks can exceed the existing room-detection limit; construction is not chunk-streamed.
- **Rover:** E enters/exits; W/S accelerate or brake/reverse, A/D steer.
- **Power:** place a turbine within four units of a generator; connect generator, battery, cable posts, and lamps by placing neighboring devices within four units. Gold lines indicate connections. Wind varies, lamps consume power, and batteries store surplus.
- **Touch:** the lower-left joystick moves. The lower-right action pad has Jump above, A (gather/place) on the left, B (interact/cancel) on the right, and the selected weapon below. Movement and actions can be held together; right-side world drag rotates the camera and pinch zooms. The Tool Hub can be opened or closed while moving; its header stays accessible while scrolling. Tap the minimap for local coordinates. Use the Tool Hub, Build and Pack buttons for menus. In the rover, hold A to accelerate, B to brake/reverse, and Exit to leave.
- Pause to save. Saves are stored in the browser's IndexedDB; Continue restores the last save. Autosave runs approximately once per minute, and mining and smelting changes also trigger saves. The main menu can export a JSON save or import a validated save after confirmation. Version 1–11 saves and prefab buildings remain readable; version 11 adds atlas exploration and marker state, and older worlds receive browser-local engineering/planet-engine backups. Export a copy externally because browser storage can be cleared.
- Travel beyond the original island on land. Oceans still block walking and the rover; boats are not implemented. The minimap shows normalized local planetary coordinates.
- Deer and rabbits flee and can be hunted for food; wolves may attack the player or prey. Birds fly and rest.
- Different enemy types appear at night as days pass; necromancers attack at range. Their progression is based on days, not civilization eras, and active enemies are not saved.

### Install and update

The production build includes an offline shell. Supported browsers may offer **Install Game**; on iOS use Safari's Share menu and **Add to Home Screen**. Availability varies by browser. Fullscreen is attempted after a play action and can be exited from pause settings; unsupported browsers remain in their normal viewport.

The menu uses the creator-supplied NEWDAWN logo. Browser favicons, the iOS home-screen image and separate standard/maskable PWA icons use the matching ND artwork and are available offline. An already installed app's icon may require reopening or reinstalling the shortcut, depending on the browser and operating system.

An available update prompts **Update Now** or **Later**. Updating saves an active game before switching versions and restores it after reload; a failed save cancels the update. Keep browser storage enabled. Installation and device behavior have not been verified on physical phones.

## Validation

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run preview
```

Browser acceptance tests use Playwright. Install its Chromium browser once with `npx.cmd playwright install chromium`, or set `$env:PLAYWRIGHT_BROWSER_CHANNEL='msedge'` to use an installed Microsoft Edge. The tests use isolated browser contexts and a local Vite server.

```powershell
npm.cmd run test:unit
npm.cmd run test:smoke
npm.cmd run test:system -- npc  # also accepts @npc, @fire, etc.
npm.cmd run test:full           # unit and all browser tests
```

Optional screenshot artifacts are disabled by default. When explicitly needed, set `$env:NEWDAWN_CAPTURE_SCREENSHOTS='1'`; saved images go to `test-results/`. Pixel-based assertions still capture images in memory without saving them.

## GitHub Pages

Vite uses the production base path `/NewDawn/`. The included `.github/workflows/deploy.yml` installs dependencies, builds the game, and deploys `dist` on every push to `main`.

In repository Settings > Pages, choose **GitHub Actions** as the source. The workflow runs on pushes to `main`; no push or external deployment is performed automatically by local development.
