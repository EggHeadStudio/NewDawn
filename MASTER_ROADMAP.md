# New Dawn master roadmap

This is the durable vision, not a claim that the features exist. See [IMPLEMENTATION_TRACKER.md](IMPLEMENTATION_TRACKER.md), [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) and [TEST_REPORT.md](TEST_REPORT.md) for current evidence and limitations.

At the start of every development batch, read these four documents, identify the highest-priority unfinished dependencies and continue from the existing code. At the end, update the tracker, completed and partial work, blockers, executed tests and next milestone. Preserve unfinished requirements and save compatibility.

Prompt #14 prioritizes completing the ownership release, then incrementally separating the game runtime and adding test tiers before Prompt #13. File-length goals are guidance, and systems need not all use one event bus. The ownership and test-tier checkpoint was published as `63aad0f17cd8f8c0e6970d1704e894dc1ae65b19`; its [Pages workflow](https://github.com/EggHeadStudio/NewDawn/actions/runs/46753876872) succeeded. The ownership full regression was interrupted; its separate continuation passed 478/481 cases, followed by focused corrections, reruns and a passing 32-case smoke. Runtime extraction remains open; see the test report.

The first runtime-extraction checkpoint was published as `3b595124f3b869189d18957a5640070a972729e7`; its [Pages workflow](https://github.com/EggHeadStudio/NewDawn/actions/runs/46759557740) succeeded. It moves legacy backup transactions, UI markup and the controls-guide controller, the minimap and Atlas renderer into modules. A live shared context and a tested lifecycle registry are in use; `main.ts` is 7,478 lines, down from 8,072 at the start of Prompt #14. Most state, gameplay and panel controllers are still in the entry point, so modularity and the final full gate remain unfinished.

Commit `91fe404` extracts the notification and Storage controllers, touch input and road rendering, and organizes the existing NPC and fire modules by system. Its [Pages workflow](https://github.com/EggHeadStudio/NewDawn/actions/runs/46764132549) succeeded. `main.ts` was 7,175 lines at that checkpoint. These are behavior-preserving moves; the remaining runtime extraction and final full gate are still open.

Commit `399107f7305c69ca8acdfe18eeb14c56b6f7a689` extracts autonomous-worker updates, station and smelter controllers, IndexedDB access, and save import/export. Its [Pages workflow](https://github.com/EggHeadStudio/NewDawn/actions/runs/46770615416) succeeded. `main.ts` was 6,746 lines. TypeScript, 640 units, the production build, 29 affected serial Chrome journeys and a 32/32 pre-push smoke passed. An earlier smoke failed 31/32 on portrait smelter touch scrolling; five instrumented portrait repetitions and all three original mobile layouts subsequently passed without explaining the failure.

The local continuation extracts wildlife presentation, enemy projectiles and power-line rendering. `main.ts` is 6,642 lines; TypeScript, 647 units, the build, 14 affected serial Chrome journeys and a 32/32 pre-push smoke pass. The final full regression remains open. Most runtime state and systems still need extraction before the final Prompt #14 gate.

The Prompt #12 ownership continuation recognizes bounded complete residential shells and lets the player claim or gift connected homes to an eligible person inside, with saved trust and vacancy on registered-worker death. Newly completed roofed extensions propagate an unambiguous owner, and Taru can be recognized on a reachable raised floor; existing unowned floors cannot safely infer a lost owner. Nearby homes show an owner plaque; shell closure is not yet a guarantee of protection. This is a partial checkpoint, not completion of ownership or shelter: invitations, overnight behavior and trust, reciprocal recruitment, Taru's general lifecycle and routefinding, and owned/enterable Storage remain open. Removing the last owned floor removes the ownership anchor. See the tracker and test report for actual evidence and release state.

The Prompt #12 Storage and floor-entry continuation was published as `69d6c4fedae87c4cb8fd3c6ee2ef9b739a214986`; its [Pages workflow](https://github.com/EggHeadStudio/NewDawn/actions/runs/46711758151) succeeded. It expands existing Storage to 2,400 units and displays its actual contents in a bounded shed model. Independent workers can also follow onto low floors through open doors, preserving their supported elevation across saves; a dead worker's body and cargo remain supported and recoverable after reload. This is a partial navigation and Storage checkpoint, not ownership, shelter invitations or the complete shed requirement; blocked routes, stairs/hatches and Taru's separate movement remain open. See the tracker and test report for actual verification, including the 569/576 full run and later focused passes.

The Prompt #11 A water continuation selects the nearer usable Storage or station water source and can fall back to another source already in range when the preferred one is obstructed. It lets players give workers a bounded saved personal water supply for nearby or distant drinking and exposes worker health and water in the FI/EN inspection panel. At a shore-accessible Storage workers can distil and immediately drink using real stored wood; distant workers must already be in range. Commit `c7eef0b` passed 535 units, build and 548 serial Chrome cases and its Pages deployment succeeded. General navigation, independent wood gathering and water collection away from Storage, deprivation consequences and complete NPC survival remain open.

Prompt #12 authorizes mobile UI and detailed Atlas/temporary safe travel first, then international NPC identities, ownership and the shed, structural support and expanded construction, fire, NPC builders and real settlement borders, aliens and ecology, and character variation. These are additions to—not completion of—the unfinished Prompt #9–11 requirements. Track actual implementation and device limitations in the tracker and test report.

The first Prompt #12 continuation was published as `155758d4f384062b9148a6aef870328929283780`, with its Pages deployment verified. It improves mobile panel bounds, touch scrolling and persistent close controls; adds progressive seed-based Atlas tiles, gestures and confirmed collision-checked travel with a saved return; and gives newly generated additional workers international names, varied existing appearances and two needs-priority profiles. After the frozen full regression exposed blocked mobile construction aiming, the placement toolbar was moved and the failed and related journeys passed in focused serial runs. The full run itself was 559/570, not a clean 570/570, and did not cover the final CSS. The Atlas still looks coarse; historical places and borders and simulated settlement layers remain unfinished. These are partial changes, not completion of Prompt #12. See the tracker and test report for acceptance and release status.

The published population continuation adds delayed, saved replacement wanderers for dead registered workers, retaining their bodies and cargo. Nearby hungry workers can also gather finite berries, eat them and retain a bounded personal food supply. This is a partial lifecycle and inventory, not full NPC population or a completed milestone; the safe-site search can fail and the 62-successor lifetime cap is a real limitation. See the test report for actual evidence.

The same published continuation expands the shared registry to ten named founders when safe sites are available. Six new identities migrate once into existing saves without restoring deliberately absent older additions, and blocked placements remain pending. Distant work, complete survival needs, personalities, equipment, long-term performance and physical-device acceptance remain open. The four-worker paragraph below describes the earlier published baseline.

Its frozen browser attempt was 528/539, followed by passing failed and related focused cases after test-only corrections. The full run itself did not pass; see the test report.

The partial population continuation was published as `390babbe3ebdf5de02a04f306d6dfa58f2e6cf0f`; Pages succeeded. Distant work, complete survival, equipment and personalities remain unfinished.

Prompt #11 A has a **small published population continuation**, not the requested full population: Aino, Leena and up to two naturally placed additional workers (Sini and Kaisa) share a bounded runtime registry and existing worker mechanics. Their distinct identities and state survive saves, including legacy migration. New unsited additions are saved as pending and retried, and living distant workers' grudges advance; other distant activity still pauses. Active workers can consume actual Storage or finite station water and persist hydration; they cannot collect or distil water themselves and dehydration has no health consequence. No distant work simulation, 8–12 active people, complete needs, personalities or equipment is implemented. Safe placement is not guaranteed, and legacy partial/empty additional lists are not refilled. See the tracker, architecture and test report for scope and actual evidence.

The partial Prompt #11 checkpoint was published as `903955e0c0b0df4eedc06593da6e554e884e1e95` and Pages deployment succeeded. Its full release attempt passed 507/509 serial browser cases. After test-only corrections, the two affected journeys and related layouts passed, and a separate probe exercised real touch-camera recovery from an inaccessible build target. The full run itself remains 507/509, and worker-blocked construction remains an open navigation limitation.

A follow-up permits workers already overlapping a floor, hatch or stair footprint to escape without entering deeper and advances living distant workers' hunger and hydration at the same active-time rates as nearby workers. Stationary distant workers already within reach and clear sight can use finite Storage or station supplies and deliver carried stone. Controlled saved-overlap, distant conservation/reload and wall checks pass; the full release attempt passed 514/518, and the affected cases and related layouts passed after test-only corrections. Deployment is checked separately; general navigation, remote gathering/movement and the cause of the natural-house obstruction remain open.

That follow-up was published as `0e76daaef14c6b94294fb222bbd99802e7f30c20` and its Pages workflow succeeded; the full run itself remains 514/518.

Prompt #11 now has a local two-worker interaction slice: Aino and Leena share recruitment/orders, player attack and grudge, permanent death, capacity-guarded cargo recovery and the small-alien encounter while retaining their separate save identities. This does not generalize population or relationships. Fixture-assisted desktop and touch-emulated checks passed; physical devices, natural encounters and a release gate remain open. Earlier descriptions of Leena as unrecruitable or invulnerable below are historical.

Prompt #5's scoped FI/EN, grounded timber and snake passed its final 310-unit/build/329-case serial Chrome gate. The creator subsequently authorized Prompt #6: the optional living-area survival loop, modern character customization, construction/removal stages and a faster rover. Its final gate passes 431 units, the production build and 356 serial Chrome cases; bounded station placement, physical-device review and broader art/planetary acceptance remain open. Broader localization, A3.2, wildlife ecology and planetary collision remain unfinished; choose the next milestone only with authorization.

Prompt #7 has a partially implemented checkpoint: wider station search, whole-object paint and an initial conserved hand/Pack/world stone loop. CC0 foliage, a damaged roof, utility cabinet, denim and fabric, plus an original sink, tap and outfit details, improve the station and clothing, but the station geometry and realistic characters remain incomplete. The next work within this authorized milestone is an animation-compatible, commercially usable realistic character solution and more believable station art, without discarding existing customization, equipment or saves. See the tracker and test report before continuing; do not treat the wider phases as complete.

Prompt #8 adds bounded enemy sight, hearing and last-known-position search, graded touch sprint and a stationary prone hiding prototype, plus headwear and rover suspension fitting changes. Navigation around obstacles, complete headwear/art acceptance and physical-device validation remain open. The optional alien ambush, faction combat and deterministic variation of night threat are not implemented. Prompt #7's realistic characters and station art remain unfinished; do not treat either prompt or the wider vision as complete. See the tracker and test report for the current gate.

Prompt #9 authorizes a partial independent-NPC, swimming/diving, controls, shadow and demolition slice alongside unfinished phases 1–3. Its partial checkpoint passed 463 units, build and 400 serial Chrome cases, but is not a finished milestone: cloud shadows tied to the visible clouds and the reported tree-shadow drift remain unresolved, as do comprehensive collision, device and visual acceptance. See the tracker and test report for the actual verification and release state.

Prompt #10's partial gameplay checkpoint adds stone floor and wall, wooden half wall and porch railing, and a naturally spawning small-alien ambush prototype with real sensing and attacks. An original skinned Blender creature replaces the crude procedural visual when loaded; its foot contact and attack animation remain approximate and it is not claimed as final grounded-realism art. The frozen-source unit, build and serial browser gates pass. Release and Pages deployment are checked separately; final creature art, the larger aliens, caves, construction expansion, living people, grudges, persistent death and shelter healing remain open. Prompt #9's open requirements remain open.

The authorized additional-survivor slice locally adds Leena beside Aino with separate saved state and work timers, finite stone delivery, real food and bounded nearby movement. Controlled desktop and touch-emulated journeys exercise contested resources and reload; the earlier singleton investigation did not establish a hard blocker. This is two fixed independent workers, not general population, relationships, hostile factions or completion of Prompt #10. Leena cannot be recruited or participate in combat; wider pathfinding, physical-device and general regression acceptance remain open. The preceding construction and Aino continuation was published as `802cb19`; Leena is not included in that release. See the tracker and test report.

Prompt #11 is authorized after the Leena release decision. Leena remains unpublished because the full and targeted ladder regression checks have unresolved failures; the next work can proceed locally, but release needs a safe combined gate. Its requirements include natural NPC activity and a general population; NPC construction, ownership, trust and settlements; alien entry and threats; herds, predation, carcasses and breeding; gates, furniture and expanded storage; support physics, fire and lights; mouse and movement controls, horses, cow improvements and character customization. Prompt #10 and #9's existing gaps remain open.

The local first continuation allows Aino and Leena to collect finite stone and explore when no Storage exists; a hungry worker blocked from delivering can eat stored food without losing cargo. It adds normal-play right-click pointer-lock toggling and distinguishes a rapid grounded double-press (prone without jumping) from a single jump with a 180 ms delay. Prone movement now has a slow procedural crawl, backwards movement without forced rotation, reduced hearing and conservative collision checks; its visual quality and wider collision acceptance remain incomplete. The construction catalog now groups existing pieces, including fence material subcategories, and exposes roads and paving through Build while demolition remains in Tools. FI/EN guidance reflects the controls and menu. Neither this menu nor the general NPC system or later Prompt #11 parts are fully accepted. A small repeated two-worker experiment passed, but does not establish full-suite stability; keep release gates serial until that is proven. The unresolved ladder gate still prevents publication.

The combined continuation described below passed **516 units**, build and **457 serial Chrome cases**; historical "local" or pending-gate descriptions below predate that combined gate. Its bounded features remain partial and deployment must be checked separately. Do not treat the wider milestone as complete.

The local continuation adds limited healing by resting in a player-built, roofed enclosed room using real food and water, and deterministic bounded quieter/busier nights. Test raiders and necromancers no longer spawn ambiently; their independent human replacements are not yet implemented. It is not yet a full Prompt #10 release; the solid prefab shelter is not an enterable healing location. The wider requirements above remain open.

The same unpublished continuation adds simple half/full-height wooden fences, solid sheet-metal fences and stone boundaries with actual costs, collisions, paint, removal refunds and saves. Ground placement conservatively requires a level site or adjacent floor; terrain-following boundaries, other construction heights and broader art acceptance remain open.

The local continuation also adds paid, saved paving beside compatible walls and textured existing roads. Ground-level restrictions, visible quality, broader construction heights and final release/device validation remain open.

Aino can locally refuse recruitment when hungry, then accept persisted follow, stay and independent-work orders while retaining cargo. Her bounded movement can wait at obstacles and pauses outside the active radius. This is one survivor rather than the requested persistent population, relationships, grudges or deaths; the continuation has not passed the final gate or been published.

A local roof-cover slice adds paid red corrugated clay tiles to existing roof cells, with saved appearance and demolition refunds. The instant clay-and-coal conversion is not a kiln or a finished material production system; broader construction, art and release acceptance remain open.

The local continuation also adds a saved, manually operated wooden floor hatch and tests stair traversal through it. A closed hatch supports and obstructs the player; an open hatch leaves a passage and its raised lid has a bounded collider. An existing roof cell must be removed before placing a hatch at its height. Wood and stone floor slabs now also block player ascent and side entry, while retaining adjacent stair landings. General roof ceilings, underground construction and release acceptance remain open.

Wood and metal ladders now have a local, bounded one-level hatch traversal with four selectable orientations, real costs, refunds, saved construction and landing recovery after reload. The hatch lid rotates consistently with its collision and obstruction. Clearance conservatively guards roofs and floors along the ladder route, but this is not general roof collision. Multi-level ladders, approximate procedural limb contact, physical devices, larger structures and full regression remain open.

The local continuation also lets Aino remember a player's stone attack, refuse recruitment and retaliate with obstruction-aware melee. Her health and death persist and her carried stone can be recovered; her body is a basic static pose. Other individuals' grudges and deaths, varying personalities and a distinct replacement wanderer remain unimplemented.

The unpublished small alien and Aino can now detect and damage each other with obstruction and range checks. Alien damage preserves Aino's player-specific grudge, order and cargo, and her death persists. This is not the requested hostile-human faction system or a population of independent survivors; alien persistence, wider encounters and final art remain open.

Structural-piece levels are locally expanded to -3 through 8, with negative placement rejected where the sampled footprint intersects the edited heightfield. This remains a limited anchored slice: the terrain cannot form tunnels and standalone structures and roads cannot yet use those levels. Deep excavation, usable underground spaces, general construction elevations and final validation remain open.

## 1. Planet and exploration

Create a massive procedural Earth-like world with streamed chunks, continents, oceans, islands, mountains, forests, deserts, tundra, polar regions, rivers, lakes and caves. Support longitude wrapping, proper polar traversal, climate zones and northern/southern hemispheres, distant terrain LOD, persistent terrain modifications, efficient loading, seamless exploration, map discovery and navigation.

## 2. Time and environment

Model dawn, day, dusk and night; four seasons; rain, storms, snow and wind; atmospheric lighting and seasonal vegetation. Add temperature, weather effects on survival and activities, and water and natural environmental simulation.

## 3. Characters and visuals

Deliver grounded realistic human characters rather than Playmobil-like figures, using authored rigged GLB/GLTF, smooth animation and mobile optimization. Support masculine and feminine variation, faces, bodies, skin tones, hairstyles, beards and accessories; modern and post-apocalyptic default outfits, profession-specific, industrial and optional historical clothing; real equipment and armor; customization and persistent identity. NPCs and enemies require comparable visual quality.

## 4. Enemies and combat

Include raiders, undead, necromancers, armored fighters, night creatures, elites and bosses; distinct melee/ranged combat behavior, weapons and equipment progression, factions, hostile settlements, animations and effects.

## 5. Wildlife and ecology

Support deer, rabbits, wolves, birds, bears, snakes, squirrels, reindeer, moose, cows, sheep and foxes, with biome-dependent spawning, predator/prey interactions, herds, breeding, taming, livestock, migration and chunk-based simulation.

## 6. Modular construction

Provide block-by-block foundations, floors, walls, corners, doorframes and operating doors, windows and glass, multiple levels, stairs and platforms. Support wood, stone, brick, metal and advanced materials, durability and repair, automatic and varied roof styles, indoor/nearby roof transparency, weather shelter, demolition and refunds, blueprints, interior furniture/equipment, chunk persistence and eventual NPC/automated construction.

## 7. Resource economy

Gather wood, stone, clay, sand, coal, limestone, copper and iron ores and advanced minerals. Add mining tools, lumber production, kilns, furnaces/smelters, metalworking, glassmaking, recipes, manufacturing equipment, production facilities, storage and transportation.

## 8. Chemistry and research

Provide chemistry research stations, interactive material experiments, discoverable recipes, useful compounds, coatings, improved construction materials, battery/electrical materials, advanced alloys and research-driven technology. Energetic materials must use fictional abstract ingredients rather than real hazardous synthesis instructions.

## 9. Civilization progression

Progress through primitive survival, woodworking, stoneworking, farming, metal discovery, mechanical technology, wind and water power, industrial manufacturing, combustion, electricity, automated production, modern civilization and advanced engineering. Unlocks must affect real gameplay.

## 10. NPC civilization

Support multiple recruitable NPCs with unique persistent appearances, skills and personalities; gathering, mining, farming, construction, processing, storage and deliveries; work/rest schedules, housing and food needs, settlement management, NPC construction and automated villages/cities, trade, roads, logistics and inter-civilization relations.

### Autonomous society and politics

- Independent settlements have stable identities, suitable geographic sites, residents, homes, shared resources, buildings, security, production, growth and persistent history. Near residents use visible jobs and movement; distant communities advance through bounded, deterministic coarse simulation without duplicating people or resources on streaming or reload.
- Individuals have persistent identities, appearance, personality, skills, needs, routines, goals, relationships, occupation, property, inventory and wealth. Personality influences actual decisions. Lumberjacks, farmers, miners, merchants, builders and guards perform real tasks, production and deliveries rather than decorative animations.
- Households and communities own finite goods and currency. Barter and money transfer real value, prices respond in bounded ways to supply, demand, season, capacity and access, and offscreen inter-settlement trade conserves stocks and wealth.
- Local reputation distinguishes fame, trust, respect, influence and hostility per settlement. Contextual actions and bounded histories explain changes; membership and citizenship confer explicit rights and responsibilities.
- Territory follows sites, property, infrastructure, influence and competing claims; expansion and disputes must not overwrite player property. Governance may be tribal, council-based, elected or monarchical as appropriate, with credible laws and settlement-specific authority.
- Periodic elections have eligible candidates and voters whose seeded decisions reflect trust, relationships, security, economy, performance and personality. A legitimately elected player can exercise real administrative powers. Regional and kingdom progression requires legitimate formation, succession and ownership, not wealth alone.
- Bilateral diplomacy records causes, agreements, trade, alliances, grievances and leadership. Disputes, raids and war have consequences for resources, trade, safety, territory and civilians; peace, reparations and treaties must change simulation state. Supernatural enemies remain distinct from human factions.
- The world must develop independently of the player. Persistent bounded events explain meaningful economic, political and military changes rather than relying on random decorative NPC spawns.

## 11. Transportation

Develop craftable handcarts, rafts, rowboats, motorboats, cargo boats, cars, trucks, tractors, trailers, aircraft, seaplanes and helicopters. Include manufactured components and engines, fuel production/storage/consumption/refueling, repairs, cargo, ownership, NPC operation, roads, ports and airports. Survival vehicles should follow technology progression rather than spawning freely.

## 12. Engineering

Build mechanical gears and shafts, wind and water power, electricity, batteries, power networks, electrical machinery, water networks, production automation and later industrial systems.

## 13. Multiplayer

After the simulation is ready, support a future authoritative backend using Cloudflare Workers, Durable Objects and WebSockets, authentication, shared persistent worlds, collaborative construction, NPC/wildlife synchronization, security/anti-cheat and efficient state updates. Do not implement multiplayer before the simulation boundary is ready.

## 14. UI, audio and PWA

Provide excellent mouse/keyboard and touch controls, contextual A/B actions, practical gamepad support, responsive menus, inventory/crafting, character creator, technology/research UI, full map, sound effects, ambience and potentially original music. Persist settings, support Finnish and English, installation, supported fullscreen, offline operation, safe GitHub Pages updates, IndexedDB save preservation and mobile performance.

## Current priority

New games select a gable automatic roof while legacy saves without a selection keep flat roofs. After the latest roof fixes, a player-built, paid two-cell house has been exercised on desktop and in both touch-emulated orientations, with a production offline continuation of the actual desktop save. Single-sided rendering avoids overlapping faded faces, and separate opaque/faded passes prevent transparent walls from covering solid roof tiles. Interior framing can still cover the player, and adding an upper floor requires removing the affected pitched tile. Art, physical-device and current-source full-regression acceptance remain open.

Existing tropical palm resources now use a locally bundled, attributed fan-palm visual when available, with demand loading, a procedural fallback and preserved saved harvest quantities. An original acacia/palm pair was too expensive in the sampled scene and a simplified acacia looked too sparse; neither acacia candidate was retained. The evaluated tropical location was reached by a saved-position fixture, not an ordinary long-distance journey. This is a partial regional-art checkpoint: tropical broadleaf/acacia, forest composition, the other tree families and real-device/visual acceptance remain open.

The creator has authorized a playable weekend-development slice outside unfinished A3.2, followed by focused animal and rover work. Tools/Pack, the fully visible coarse Atlas, a persistent saw/timber chain, textured wooden construction, transient terrain footprints, eleven animated animals, selective mature birches and improved torch flames have functional checkpoints. Rain and storms also use wind-tilted, fading streaks instead of square particles, with the existing shelter mask. Do not treat the wider vision or A3.2 acceptance as complete. Indoor framing, saw pose, weather art and physical devices remain open. After correcting two failures from the preceding **307/309** run, the current source passed **309/309** serial Chrome cases. See the tracker and test report for actual progress.

The local minimap now matches the Atlas's north-up orientation and shows the player's or rover's facing. A natural seed-1847 walk reaches the existing mature pine near x=83.8, z=-5.5 without inserting a tree; its crown and neighboring vegetation remain visually unsatisfactory and obscure ordinary camera views. Wildlife models now ease their facing changes without changing simulation or saves. These are narrow checkpoints, not acceptance of planetary navigation, forest art or complete animal animation.

New games now obtain the axe by crafting it from real wood and stone; the free starter saw makes that route reachable. Older saves retain their formerly free axe and receive an equipment backup before migration. Tools guidance keeps Pack visible in compact landscape, including keyboard and touch paths. This is a focused equipment checkpoint, not a complete inventory or accessibility acceptance.

The primary action now identifies a nearby mineral deposit using the same selection as gathering and indicates when a pickaxe is required. A desktop player journey gathered timber and stone, crafted a pickaxe, mined coal, crafted and lit a torch, then continued that actual save offline. Touch-emulated deposit hints were checked in both orientations; the whole inventory, accessibility and fire systems remain partial.

The same action now guides saw selection, working distance, falling, trunk cutting and log collection in actual desktop and touch-emulated timber journeys. Its state follows the existing harvest rules and saves; saw animation, forest art and physical-device acceptance remain incomplete.

Crafting, save, Atlas and menu feedback now appears in the active interface rather than disappearing behind mobile panels or covering the center of desktop gameplay. The save-error path and previous-save recovery have desktop and touch-emulated coverage; actual screen-reader and physical-device checks remain open. A wolf/bear threat-clip trial was rejected because it did not read as a convincing attack.

Terrain-multiplied footprints are clearer in sampled sand and wet-soil gameplay while retaining the bounded pool and snow trails. They remain simplified; varied lighting, GPU and physical-device acceptance are still open.

Torch and post sparks now have softly rounded, lifetime-fading silhouettes within the existing 20-point pool. This is a narrow fire-art improvement; smoke, fuel/weather behavior, wider atmosphere and device acceptance remain open.

A bounded soft-point smoke plume and a stronger parameter variant were rejected after actual-game comparisons showed barely visible, separated dots. No smoke trial remains in the runtime; a convincing, affordable solution is still required.

An optional depth-of-field study was rejected: the initial offscreen pass altered distant fog/water colors and its fog-reconstruction refinement introduced bands. The trial was removed; optional depth of field remains unimplemented rather than visually accepted.

The player and appearance preview now show a locally bundled CC0 hiking pack, and selected hand tools remain visible between actions. The player's starter backpack can be toggled in Pack and persists across saves; it is cosmetic, not a capacity upgrade or general wearable inventory. Modern clothing and complete character acceptance remain open. Continue the approved wildlife and atmosphere work; retain the open forest, equipment and device requirements.

Locally bundled CC0 sheep, mountain-hare, dairy-cow, hooded-crow, red fox, roe deer and bull moose, plus credited CC BY red squirrel and gray wolf, now animate independently with procedural fallbacks; existing animal behavior and saved identities remain authoritative. Birds ease visually into and out of flight. Natural encounters and fixture-assisted mobile/offline checks pass, but the hare and deer have only summer coats, the moose has no cow or calf variant, small animals can be obscured, neither predator has an attack animation, and other animal art, wider terrain/animation acceptance, chunk-aware ecology and physical-device profiling remain open. A modern-jacket retarget was rejected for torn geometry and clipping.

Prey responds to nearby living foxes and bears as well as wolves, and player-attack notifications name the correct predator. A locally bundled credited grizzly replaces the bear fallback when available. Bounded animal/world and animal/player collision, overlap recovery and attack obstruction are active, and pursuing predators stop outside combined body radii. This is not complete collision, an attack animation or broader ecology: some prey oscillation and terrain contact remain open. Focused units and desktop/touch-emulated gameplay/reload checks pass; art, GPU and physical-device gates remain open.

The rover has a new procedural vehicle model, steering, rolling wheels, terrain-responsive tilt and optional persisted yaw. The attempted new rover collision with trees, animals and the player was disabled because projected high-latitude resource density trapped vehicles; legacy building/structure and water blocking remains. Complete vehicle collision, planetary integration, fuel, cargo and repair are still required.

A locally bundled CC0 reindeer now supplies independently animated idle, grazing, walking and trotting for the existing animal, with its procedural fallback and saved identity retained. Desktop/touch-emulated encounters, version-12 migration and offline Continue pass. The model has one adult appearance and no distance LOD; snake art, broader ecology and device/art acceptance remain open.

A textured garter-snake study with synthetic skeletal motion was rejected after it was barely distinguishable at ordinary gameplay distance; the existing procedural snake remains. Source rights and actual comparisons are documented, without treating the candidate as finished animal art.

A starter mixed-forest trial worsened the sampled view with a bare trunk and sparse crown and was rejected. The unchanged authored pine was subsequently found through an ordinary seed-1847 walk in the existing forest; the sparse crown, obstructed normal view, suitable pine art and wider regional placement remain open.

Rotating the cached cloud noise domain and octaves was also tested in a desktop gameplay comparison; the cloud pattern remained visibly rectangular. The scratch-only trial was rejected and no source was changed.

The second bounded indoor-camera approach, projected silhouette overlap, revealed the player but faded too much of the player-built house. It was rejected; the prior camera remains unchanged and interior framing is still open. See the test report.

Scratch-only cloud sampling and frequency-filter studies did not remove the unnatural pattern without other visible defects; they were rejected and cinematic sky remains open. See the test report.

Direct and smoothed forest-cell texture-blend studies were not retained: the former made visible square patches, while the latter had little meaningful impact on sparse ground cover. Biome-linked materials and ecological undergrowth remain open; see the test report.

Small procedural flower clusters replace conspicuous solid white polyhedrons in sampled gameplay; placement, winter hiding and floor masking remain unchanged. The retained change has targeted save/offline checks and matched desktop/touch-emulated comparisons, but it does not solve sparse forest-floor composition or the mature-pine and indoor-camera goals. Two mineral appearance studies were rejected or left unintegrated; see the test report. A3.2 and its art, current-source full regression and physical-device gates remain open.

Snow particles use soft circular silhouettes instead of square point sprites, with the existing particle pool and shelter mask; the later rain checkpoint is described above. Matched desktop and touch-emulated gameplay and targeted checks are documented in the test report. These are narrow weather-art improvements, not complete snowfall, weather or A3.2 acceptance.

The sky now matches the unlit fog horizon under tone mapping, reducing a conspicuous streamed-water boundary in the sampled moonless scene without hiding the water. Actual day/night and touch-emulated portrait comparisons and focused sky/camera checks pass, but distant terrain, broader sky art and physical-device acceptance remain open; see the test report for GPU timing uncertainty.

A normally built two-cell house has now been traversed, orbited, saved, reloaded and exited on desktop and touch-emulated portrait/landscape, but doorway beams still obscure the player. A denser camera-ray trial was rejected. Decorative cover under ground-level floors is now reversibly suppressed; this does not complete the forest-floor or interior-camera goals. The current targeted unit, build, construction and offline checks pass; the full current-source regression, art review and physical-device gates remain open.

A further completed A3.2 checkpoint replaces the plain Moon surface with an 11,458-byte locally bundled, credited CC BY 4.0 map. Actual desktop/portrait sky views show maria/crater detail; 179 units/build, 12 targeted serial Chrome cases and two matched retained-source gameplay/timing fixtures pass, including offline art/attribution, both phase directions and disposal/failure. A final nine-case sky rerun additionally confirms Low releases only the cloud cache, retaining lunar detail. Four 30-second samples stayed refresh-limited at 60 FPS; this is not GPU/device acceptance. The 122-test full gate below predates this texture/credit change. Mature-pine/forest-floor and wider art/device gates remain open.

A later original curved-leaf undergrowth study also failed visual acceptance: four serial desktop/portrait fixtures loaded a 29 kB/448-triangle shoot clump, but normal gameplay still showed sparse marks rather than convincing forest-floor coverage. It remains scratch-only; do not repeat it as an accepted solution. Retained cloud source still has the complete 122-test gate below. Continue meaningful locally feasible A3.2 art work, not a future major milestone.

The 2026-11-27 Mac takeover verified the unit/build baseline and captured a new boreal scene and an emulated-browser timing sample. A trial enlargement of the existing pine's small foliage clusters was visually insufficient and was not retained in the runtime. The interrupted trial test was subsequently removed and the 170-test unit suite and build passed again. 005D-A3.2 remains open.

A subsequent source evaluation led to a selectively placed mature fir with on-demand, offline-cached art and guarded worker upgrades. A foliage-occlusion bounds optimization improved repeated touch-emulated boreal quality-tier traversal samples, but its crown remains sparse; denser fir trials and a flat projected-card crown did not pass review. The moon's phase now faces the projected sun direction; stronger directional and phase-sensitive ambient moonlight improve the sampled full-moon scene, but moonless scenes remain dark. Moving-camera behavior, profiling beyond this scene, wider sky review and physical-device performance still require broader acceptance. A3.2 remains open.

The sparse fir has now been superseded by an offline-authored whorled skeleton with small CC0 needle sprays, reducing the asset to 3,177,252 bytes and 43,452 triangles. Matched gameplay/crown images show a substantially fuller fir. A later composition comparison retained a 32% adult subset of fir resources instead of 8%; a 64% trial added unnecessary cost in the sampled view. Local authored-wood/foliage clearance improves sampled player visibility. Focused persistence/offline and quality traversal checks pass. This does not accept the whole forest: mature pine, ecological age/density composition, undergrowth, wider moving-camera/sky review and physical devices still need work. Continue these locally feasible A3.2 tasks while device acceptance remains open. Spruce now shares the same 32% mature selection, and half of the remaining spruce/fir resources reuse the same cached prototype as a 0.6-scale young fir (visual-only, deterministic `treeAgeClass()`; sapling fallback until cached).

Authored wood now shares localized foliage-style camera clearance: sampled day/night touch views no longer have branches across the character, without whole-tree transparency. Wider camera review, unchanged shadows and a transient first Low-quality traversal stall remain limitations. Continue undergrowth and forest composition rather than advancing to a new major milestone.

Authored foliage now also casts wind-aware cutout sunlight shadows, improving canopy grounding without new downloads; Low retains its shadows-off policy. This checkpoint passes 178 units/build and 20 targeted serial Chrome tests, plus matched quality samples; the prior full 109-test regression predates it. Additional forked-pine shapes, two external licensed pines and low-shrub ground cover were not visually accepted and were not integrated. Mature-pine/forest-floor art and broader camera/sky/device gates remain unfinished; keep working within A3.2.

Moonless nights now receive a weather-attenuated artistic starlight floor (new-moon player area about 4x brighter in the initial clear scene, bright full-moon nights unchanged), and spruce/fir stands now use mature, young and sapling age classes from the cached whorled fir, adding fuller boreal crowns at equal draw calls. A later increase to the Cloudy/Rain/Storm floor makes sampled moonless terrain more legible without adding assets or draw calls, but remains very dark and needs broader visual and physical-display review.

The follow camera can now look into high crowns and near the zenith without orbiting below terrain; normal follow framing and save data are unchanged. This exposed and repaired pole-stretched stars using angular cube-face candidates. Current 179 units/build and 17 serial Chrome camera/sky/construction checks pass; matched old/new sky-view timing samples remained refresh-limited near 60 FPS. This is a functional/visual checkpoint, not cinematic sky, complete camera or physical-device acceptance. Clouds/weather, mature-pine/forest-floor art and the full current-source regression remain open.

Dense storm-cloud cores now obscure celestial discs instead of retaining the fixed 18% sky leak; Clear/Cloudy opacity and original shapes are unchanged. Five sky regressions and two actual-game storm comparisons pass after this repair. A separate density/gradient-shading cloud trial was visually rejected and was not integrated. Convincing cloud form, broader weather, mature forests and undergrowth remain required within A3.2.

The preceding camera/star/storm source passed **179 units, production build and the complete 120/120 serial Chrome regression** (27 files, 19.1 minutes), including production offline/cache and save journeys. A subsequent Medium/High cloud checkpoint caches a finite-layer approximation in a bounded 1.5 MiB color cube; Low retains the old path. Current units/build, targeted and matched gameplay checks, and the complete **122/122 serial Chrome regression** (27 files, 19.3 minutes) pass on unchanged frozen source. GPU-query means improved in the sampled scenes, but Storm p95 increased; physical-device and broader art acceptance remain open. Larger/lifted fir age profiles were also evaluated and rejected, leaving the 9 m runtime asset unchanged. Continue A3.2; do not begin a future milestone or recommend publication from functional passes alone.

The approved Batch 005D-A3.2 continues Grounded Realism and supersedes the earlier stylized visual target. Six authored tree prototypes include experimental selectively placed mature broadleaf, pine and fir visuals; corrected plant alpha, a shrub, six PBR terrain families, preliminary vegetation LOD and material impacts are integrated. Local foliage sightline and selective upper-floor clearance, weather/daylight/altitude-sensitive haze, multisampled alpha-to-coverage and a stronger Low-quality vegetation reduction are also implemented but have not completed device/art acceptance. Current mature-pine captures still show sparse crowns, and ceiling edges can still obscure the player. A bounded sustained benchmark and initial starfield are available, but convincing mature forests, ground vegetation, cinematic quality, sky and indoor-camera visual acceptance, quality-tier profiling and release validation remain incomplete. Continue locally feasible A3.2 work alongside the explicitly authorized weekend slice; do not treat A3.2 as complete. See the status and test report for evidence. The following planetary work remains mandatory and must not be represented as complete:

Batch 005C-P3 is in progress. Player, rover and nearby actors step in a relocating local tangent frame; distant actors retain great-circle movement. Canonical positions persist for player/rover and optionally Mira/animals. Terrain and construction have staged tangent geometry paths, but they are not enabled in gameplay; player/rover collision, line-of-sight and rendering still use projected x/z. Complete and test a shared local-tangent entity/render transform across terrain, structures and collision before bounded hierarchical terrain LOD. The Atlas samples generated biomes, and streamed vegetation has initial latitude-aware forest families and desert cactus; do not claim planet acceptance. Preserve the unfinished mining-to-manufacturing and research loop, authored-character limitations, and all documented art requirements.

### Batch 005C-P2C mobile HUD acceptance

- Keep the minimap in a sensible corner and move resource counts into a compact, optionally expandable group that does not sit beneath the map or block the gameplay center. Keep the joystick at bottom left and A/B at bottom right; keep secondary actions in the Tool Hub.
- Use responsive safe-area positioning, translucent readable panels, touch-sized controls and non-obstructive notifications. Expanded Build, Terrain, Road, Paint, Inventory and Atlas interfaces must fit, scroll where needed and retain reachable close/exit controls.
- Verify actual running-game layouts and critical bounding-box intersections, horizontal overflow, scrolling, closing and simultaneous joystick/action touch in Playwright at 360×800, 390×844, 430×932, 844×390, 932×430 and 1024×768. Save before/after gameplay and expanded-panel screenshots under `art-review/batch-005c-p2c/mobile-ui/`.
- Browser emulation is not physical-device acceptance; report the distinction and retain device testing as an open limitation.

## Batch 004C permanent requirements

- Wildlife: implement twelve distinct species groups, authored or original procedural models, species-specific movement, biome habitats, herd/predator behavior, chunk-aware bounded populations and persistent important state.
- Terrain engineering: provide brush, flatten, raise/lower, smooth and slope operations, construction/road/deposit protection, fill accounting, undo and chunk-persistent edits.
- Roads: provide dirt, gravel, stone and future advanced road materials, automatic segments/intersections, grading and rover/NPC navigation compatibility.
- Building customization: provide per-surface color and material presets, normalized freehand strokes, eraser and undo/redo, bounded paint storage and stable piece-ID persistence.
- Graphics/UI: provide persisted fog and draw-distance controls, device-sensitive quality presets, professional tool modes and responsive safe-area layouts.

## Batch 005A permanent requirements

- Planet engine: use a 6,371-km-radius Earth model with 40,030-km equatorial scale for canonical geographic calculations, local floating origins and one-meter world positions.
- World streaming: support hierarchical coarse/medium/high-detail tiles, bounded caches, worker generation, seamless LOD stitching and canonical tile-persistent modifications.
- Geography/climate: add deterministic continents and oceans, latitudinal/elevation climate zones, hemispheric seasons, geographic weather compatibility and biome-dependent terrain vegetation.
- Atlas: provide World/Continent/Region/Local scales, pan/zoom, explored fog of war, markers, route estimates and future real settlement/political overlays.
- Ecology: bind wildlife habitats to climate and biome, with marine/freshwater and future civilization ecosystems.
