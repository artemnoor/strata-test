# 6 · Medieval city diorama

A tabletop medieval town on a cut-away chunk of earth, floating on a dark studio backdrop — and a
catapult outside the wall that can knock it down. Every seed grows a different walled market town:
a river enters at the back and spills over the front cut edge as a waterfall; a castle keep sits on
a rise; a twin-spired minster stands over the roofs; a market square with a well, eight striped
stalls and bunting sits in the middle; crooked streets are packed with jettied, timber-framed
houses; a wall with gatehouses, towers and water gates wraps it all; outside are furrowed fields,
sheep, an orchard, timber footbridge, a turning windmill, trees and the besieger's catapult.

Plain static files, no build step. Three.js 0.170.0 and lil-gui 0.19.2 come from a pinned CDN
importmap; typefaces (Cinzel, Cormorant Garamond) come from pinned `@fontsource` packages. Open
`index.html` through any static server, or on GitHub Pages.

Live: **https://artemnoor.github.io/strata-test/experiments/6-medieval-diorama/**

```
experiments/6-medieval-diorama/
  index.html      shell, importmap, masthead, siege line and dock
  style.css       warm frame, compact masthead on close-ups, phone layout
  main.js         lab wiring, seed / URL, views, day-night blend, lights, quality, loop
  rng.js          xmur3 + mulberry32 seeded RNG and town-name generator
  layout.js       seeded 2D plan: river, hill, wall, gates, grown streets, houses, fields, trees,
                  windmill and catapult sites
  geo.js          geometry kit, entity shader/depth injection, merged buckets, windows, roofs
  textures.js     every texture painted on a canvas at load, plus heraldry
  buildings.js    timber houses, town wall (breachable stretches), gatehouses, water gates, towers
  landmarks.js    the cathedral and the castle keep (split into bailey / donjon / hall entities)
  build.js        terrain + strata, river + waterfall, fields, bridges, windmill, market, trees,
                  props, catapult chassis, torches, flags, merged buckets
  life.js         smoke, mist, walkers, carts, birds, sails, banners, water shaders, night lights
  siege.js        catapult arm, firepot trajectory, entity damage, skyline discard, debris, dust,
                  fire, smoke, shockwave, shake, click/tap input, Repair
  tiltshift.js    custom composer pass: miniature blur band + vignette
  shots/          evidence shots (hero, night, close-ups, seeds, phone, catapult, destruction)
  README.md       this file
```

## Controls

| input | action |
|---|---|
| **click / tap the town** | loose the catapult at that spot (a short still press; drags never fire) |
| drag / one-finger drag | orbit; the first touch stops the gentle auto-rotate for good |
| wheel / pinch | zoom (zoom on desktop also stops auto-rotate) |
| right-drag / two-finger drag | pan |
| `Repair` or `R` | rebuild the same town after a siege: every building, flag, chimney, sail, chunk and fire is restored |
| `New city` or `C` | pick a new seed, rebuild the town and siege, update `?seed=` in the URL |
| `Night` / `Day` or `N` | blend between golden-hour sun and moonlit night with lit windows, torches and burning ruins |
| `Overview` or `V` | cycle Overview → Market square → The keep → The minster → Riverside → Gatehouse |
| `1`–`6` | jump straight to a view |
| gear or `G` | open the lil-gui panel: quality preset, pixel ratio, new city, repair, day/night, auto-rotate, view, tilt-shift slider |
| URL | `?seed=731942` (any string up to 40 chars), `&night=1`, `&spin=0` (start with auto-rotate off) |

The seed is always mirrored in the URL (`?seed=…`), so any town can be shared. `?seed=hollowmere`
and `?seed=1024` are good contrasts: the first has a long name, the second mirrors the river to
the east bank.

## The catapult and how destruction works

The catapult stands on a trampled earth pad outside the wall, on the bank opposite the river and
apart from the windmill. When you click or tap the diorama, a ray through the pointer hits the
terrain mesh; if it lands inside the chunk the engine turns, winds its throwing arm back, whips it
forward and launches a flaming stone firepot on a ballistic arc. Flight takes 0.6–1.4 s depending
on range; the stone leaves a dust trail and lands at the clicked point. A second click while the
engine is winding or recovering is queued and loosed as soon as it is ready.

On impact (blast radius 1.95 world units):

- every standing entity inside the blast is damaged by distance: fragile things (houses, stalls,
  wall stretches, bunting, banner pole, the well) have 1 HP; wall towers, gatehouses, water gates,
  the windmill and the great hall have 2 HP; the bailey, donjon and minster have 3 HP. A direct hit
  takes 2 HP off a tough building, splash takes 1, so the minster can lose its roof in one strike
  and fall to a second;
- a ruined entity flips its texel in a 256×1 RGBA state texture. Every merged geometry vertex
  carries an `aEntity` id (`Kit.entity`, 0 = immortal), and the shader plus a custom
  `MeshDepthMaterial` for the shadow pass discard texels marked destroyed. That hides an entire
  building — walls, windows, glass, crests, signs — in the colour and shadow passes without
  re-merging or splitting any static mesh. Id 0 covers terrain, roads, fields, trees, bridges,
  torches, walkers, sheep and the catapult itself;
- flags whose spec has that entity id are hidden; chimneys tied to it stop smoking; destroying the
  windmill hides its sails; Repair shows them again;
- 5–58 coloured chunks (plaster, stone, timber beams, roof tiles, fabric) burst from the footprint
  with gravity, bounce and spin, settle into rubble and stay. Chunks that reach the cut edge bounce
  back onto the chunk instead of vanishing into the void. A 1500-instance box mesh draws all
  debris and rubble in one call;
- a dust plume, sparks, an additive firepot flash (three pooled point lights), a ground shockwave
  ring, a scorch decal (56-instance mesh) and a short camera shake sell the hit. Burnable ruins
  (houses, stalls, gates, towers, minster, keep, windmill, hall) start 1–2 burning sites: additive
  flame particles, rising embers, dark smoke, a flickering site light and a 15–22 s burn-down.
  A hit on the river makes a white splash and leaves no scorch; a hit on empty grass just digs a
  scorched crater with pebbles;
- the line under the title switches to `N shots · M of 122 structures ruined`, the Repair pill
  enables, and at 122/122 it says the town lies in ruins. `Repair` or `R` clears the texture,
  restores HP, flags, smoke, sails, debris, fires, scorch marks and the HUD; `New city` builds a
  fresh entity set.

Default seed `731942`: 122 destructible entities — **68 houses, 25 wall stretches, 7 wall towers,
4 gatehouses, 2 water gates, the minster, 3 keep parts (bailey, donjon, hall), the windmill, 8
stalls, the market well, the bunting and the city banner pole**.

## What is procedural

Everything except the UI and the catapult model is generated from the seed; there are no model or
image assets. Textures (plaster, ashlar, roof tiles, cobbles, timber, ground, furrows, the earth
strata, heraldry) are painted onto 2D canvases once at load.

1. **Plan (`layout.js`).** The plan picks the river bank and its meander, the keep's rise height and
   position, the minster and market sites, an irregular wall ring and four jittered gates. The river
   is a z-marched curve clipped to a wobbly superellipse footprint. A spatial segment grid answers
   "nearest road / river" queries for everything that follows. The windmill and catapult sites are
   reserved before fields and trees, so neither is crowded.
2. **Grown streets.** The market ring is seeded first. Each gate sends a crooked road to the ring
   (the river-side gate crosses a stone arch bridge); the cathedral forecourt and the keep's ramp
   connect off the ring; lanes follow the inside of the wall and break where they meet the keep,
   minster, river or market; six branch lanes grow from the main roads with a wandering heading and
   stop when they hit something or another lane. Every road is a 5-control-point centripetal
   Catmull-Rom polyline, so blocks are irregular, never a grid.
3. **Houses along frontages, then infill.** Houses are packed frontage by frontage along the
   outside of the ring, gate roads and lanes. Each candidate is checked against the wall line, the
   keep/minster/market exclusions, the river banks, bridge corridors, every road corridor, and
   previously placed houses using oriented-rectangle SAT with a spatial hash. Rejected spots
   advance a short step and try again; smaller widths and tangential nudges rescue tight bends.
   Then a scanline infill tries four orientations per leftover gap. Houses vary in width, depth,
   storeys (1–3), jetty, roof pitch and axis, roof colour, chimney count, window patterns,
   shutters, flower boxes and tavern signs; each has a foundation skirt down to −0.4.
4. **Landmarks.** The keep sits on a flat-topped hill: a ring of curtain wall with seven round
   towers, a twin-towered gatehouse, a crenellated donjon with four conical tourelles and a banner,
   and a great hall with a smoking chimney. The minster has a nave, apse, aisles, flying buttresses
   and pinnacles, twin west towers with broach spires, a sculpted portal, a rose window and twelve
   stained lancets. Both are built in local frames scaled 1.1×/1.12× for skyline presence.
5. **Outside.** Field cells are cut into angular sectors around the footprint, split into radial
   rows and columns, and rejected if they touch the river, an outer road, the windmill, the
   catapult, a gatehouse or the footprint edge. Each accepted cell gets a crop (wheat, barley,
   pasture, ploughed, orchard), furrow UVs, an optional drystone-and-bush hedge, haystacks, sheep
   or an orchard grid. Two angular sectors at the back are reserved for forest clumps. Poplars
   follow the banks, oaks and pines fill gaps, and garden trees sneak into pockets inside the wall.
   A timber footbridge crosses the river in the fields; the windmill turns opposite the river.
6. **The chunk.** A 144×44 polar top mesh (`heightAt = base + keep hill − river channel`) carries
   vertex-coloured grass, earth, dusty plateau, mud banks and the carved river bed. A 144×16 side
   strip carries horizontally seamless strata (root mat, loam, iron clay, sand, red clay, rubble,
   bedded grey rock, slate) with 58 embedded boulders and 11 dangling roots. The river ribbon uses a
   shader with current streaks; a 14-row waterfall strip spills over the front cut edge, with soft
   mist sprites at its foot.

## Render budget and life

Static architecture, strata boulders, terrain props, the catapult chassis and trees are merged into
one mesh per material by `Kit` (`plaster`, `stone`, `roof`, `timber`, `cobble`, `dirt`, `field`,
`pasture`, `foliage`, `painted`, plus night-only basic buckets `glassNight` and `flameNight`), so a
whole town of thousands of source primitives is about 20 draw calls before animation, shadows and
siege. The siege adds one arm mesh, one instanced debris mesh, one instanced scorch mesh, one
projectile group, three shockwave rings, five flash/site lights and two particle systems.

Default seed `731942` ("Frostfell"): **68 houses, 16 fields, 90 trees, 1 stone bridge, 1 timber
footbridge, 2 water gates, 7 wall towers + 4 gatehouses = 11 towers, 6 waving banners, 23 torches,
13 smoking chimneys, 8 torch point lights, 122 destructible entities, 180,686 triangles** and
**109 draw calls** across the shadow map, bloom, tilt-shift, flags, water, sky, arm, debris, all
21 walkers, 3 carts, 15 birds, sails, smoke and dust (measured from `renderer.info` with autoReset
off).

Small life: 13 chimney smoke emitters rebuilt from the actual chimney tops, drifting mist at the
waterfall foot, 21 walkers on the gate roads, ring, plaza promenade, minster lane and keep ramp,
3 horse-drawn carts (hay, barrels, sacks), a flock of 15 flapping birds circling above the roofs,
the windmill's four sails turning, vertex-shader banners, fireflies at night, flickering torch
sprites and the siege's fire, smoke, sparks and falling rubble.

Day/night blends in one `applyTime(mix)` function: exposure, key/fill/rim/hemisphere lights, studio
sky dome colours and glow, bloom strength/threshold/radius, water and waterfall palettes, and the
windows/flames which scale in through their material colour. Night-only buckets and geometry stay
invisible by day. Tilt-shift is a custom `Pass` between bloom and `OutputPass`; close-up views use
42% of the overview blur so the market and minster stay readable.

## Visual verification log

Every change below was made after opening saved headless screenshots. The kept evidence is in
`shots/`.

| # | what I saw in the screenshot | what I fixed |
|---|---|---|
| 1 | First frame: ground, outer fields, dirt roads, strata and waterfall surround were pure black; a magenta debug test showed the terrain geometry alive but its texture black | Polar top mesh was wound clockwise for +Y normals (culled), and `pixelPass` left canvas alpha at 0, so 2D canvases premultiplied RGB to black. Wound the grid upward and set alpha 255; strata and fields appeared immediately |
| 2 | Only 34 houses, mostly the ring | Ring houses failed an oversized market exclusion; zig-zag 4-point roads cut their corners. Moved to 5-point sine roads, matched the exclusion ellipse to the ring, added tangential retries and a 4-orientation infill, restricted ring frontage to the outside. Default grew to 68 houses; a 120-seed sweep stayed 58–75 |
| 3 | Console errors: `computeBoundingSphere(): radius is NaN` | Traced to an arch-panel hole sharing its outer contour (degenerate earcut), arrow functions subtracted as numbers in the minster flyers, and orchard trees missing `scale`. All fixed; every run reports `errors: []` |
| 4 | Market close-up was a wall of roofs; a second try showed a house roof inside the square | Raised the market camera over the eaves, removed inner-side ring houses, restored the plaza exclusion. All eight stalls, the well, bunting and walkers became visible |
| 5 | Minster spires cropped; title overlapped the keep in close-ups; close-ups too blurry | Scaled the landmarks 1.10×/1.12×, reframed cameras and targets, folded the masthead to a small title on close views, softened blur to 42% |
| 6 | "River bridge" view was blocked by a water-gate tower and roofs in the narrow river corridor | Replaced it with **Riverside**: open water just downstream of the timber footbridge, looking back at the fall lip, sheep, ploughed field and water-gate arch |
| 7 | Night market had a blown-out white/orange hotspot | Lowered market light intensity, raised fixtures, reduced night bloom 0.76→0.56 and raised its threshold to 0.74, darkened the night horizon |
| 8 | Phone: eyebrow collided with the back button; town small under an empty sky; long names broke badly | Hid the eyebrow on small screens, bounded masthead width, used a steeper portrait camera and tighter fit, added `.long` title sizing, raised cobble UV density, added sheep, more ploughed fields and a streakier river shader |
| 9 | After the destruction request: stats said "9 ruined" but the destroyed stalls and houses were still visible in the frame | The shader discard sampled a 256×1 `RedFormat` `DataTexture`; that texture returned 0 in the browser. An unconditional-discard debug build removed every building and its shadow, proving the shader hook was fine and the data format was the culprit. Switched the state map to RGBA bytes (texel red = 255 when dead); destroyed buildings vanished from colour and shadow passes at once |
| 10 | A market strike wiped the stalls and well but bunting pennants floated in mid-air; Repair made tough landmarks die in one hit | Gave the bunting/bench a destructible entity of its own. A test read the minster's HP as 1 after Repair: `maxHp` had never been stored, so Repair reset every entity to 1. Added `maxHp`; the minster now takes 2 HP on a direct hit, survives with 1, and falls on the second (verified in `diorama-siege.mjs`) |
| 11 | Windmill debris flew off the chunk's cut edge and hung over the backdrop; the catapult was small in the wide frame | Chunks now bounce off the footprint boundary; scaled the catapult 1.28×, cleared fields and trees in a 1.65–1.85 radius around its pad, and added its dedicated close-up shot |
| 12 | Final pass at 1280×800, 390×844, day and night, intact and shelled | Viewed every kept frame: hero, night, market, keep, minster, riverside, gatehouse, three other seeds, phone day/night, catapult close-up, flight, impact, smouldering overview, intact ruins, night ruins and heavy-shelling overview/night. Zero console errors in final runs |

What still reads as stylised rather than photoreal: trees are low-poly blob clusters, the waterfall
is a translucent ribbon with streaks, debris chunks are coloured boxes, fire is additive sprites,
and every house is assembled from boxes and prisms with painted textures. The crafted miniature
look is deliberate — it is a toy town that gets smashed into toy rubble, not a demolition
simulation.

## Checks, numbers, verdict

Run from the repository root. `check.mjs` accepts `--width/--height`, `--seed`/`--query`, `--mobile`
and `--gpu`; `diorama-siege.mjs` drives the catapult with real mouse clicks and a real phone tap;
`diorama-touch.mjs` drives CDP touch orbit + pinch and checks that neither fires the catapult.

```
# hero, day, 1280x800, on the RTX 5060 Ti (ANGLE D3D11)
node experiments/tools/check.mjs experiments/6-medieval-diorama --label hero --gpu \
  --width 1280 --height 800 --wait 6 --query "seed=731942&spin=0" \
  --eval "window.experiment.api.prepare('overview', false)"

# default harness, software SwiftShader
node experiments/tools/check.mjs experiments/6-medieval-diorama --label desktop --wait 6 \
  --query "seed=731942&spin=0" --eval "window.experiment.api.prepare('overview', false)"

# phone: 390x844, DPR 2, pixelRatio 1.5, medium preset
node experiments/tools/check.mjs experiments/6-medieval-diorama --label phone --mobile \
  --width 390 --height 844 --wait 6 --query "seed=731942&spin=0" \
  --eval "window.experiment.api.prepare('overview', false)"

# catapult: click-to-fire, drag-no-fire, queued double shot, phone tap, Repair, tough landmarks
SHOT_DIR=experiments/6-medieval-diorama/shots node experiments/tools/diorama-siege.mjs experiments/6-medieval-diorama

# real touch: one-finger orbit and two-finger pinch over CDP, no accidental shot
node experiments/tools/diorama-touch.mjs experiments/6-medieval-diorama
```

| run | renderer | errors | idle / after input fps | notes |
|---|---|---|---|---|
| desktop 1280×800, high, 1.0× | RTX 5060 Ti via ANGLE D3D11 (`--gpu`) | 0 | **144.8 / 144.4** | default seed, 180,686 tris, 109 calls; all day/night views and seeds 1024 / 48213 / 999999: 144–145 |
| phone 390×844, DPR 2, medium, pixelRatio 1.5 | RTX 5060 Ti (`--gpu --mobile`) | 0 | **144.4 / 144.4** | same town, 109 calls; phone night 144.8 / 145.2 |
| desktop 1000×600, high, 1.0× | SwiftShader (software, CPU) | 0 | 2.0 / 2.0 | software floor like experiments 1–5; 68 houses, 16 fields, 90 trees, 11 towers, 6 banners, 23 torches, 8 lights, 13 emitters, 122 entities |
| phone 390×844, medium, 1.5× | SwiftShader | 0 | 2.4 / 1.2 | software floor on phone emulation |

Catapult check (`diorama-siege.mjs`, GPU, all assertions passed, `errors: []`):

- drag `(640,330) → (+72,+16)` orbits and does **not** fire: shots 0;
- real click on the town: 1 shot, wind-up → swing → flight → impact; first overview strike destroyed
  9 of 122 structures (the well, several stalls, the bunting, a house), 102 debris chunks, 8 burning
  sites, HUD `1 shot · 9 of 122 structures ruined`, Repair enabled;
- two clicks 160 ms apart: second target queued, 2 shots fired, 16 structures ruined;
- `R` / Repair: destroyed 0, shots 0, chunks 0, sites 0, all 122 alive, Repair disabled again;
- market close-up strike destroys 11; API strike at a house destroys 11 and Repair clears it;
- phone 390×844 real tap: 1 shot, 27 chunks, destruction confirmed;
- minster 3 HP: after direct hit 1 → alive with 1 HP; after second direct hit → dead; Repair revives it.

Interaction and touch checks:

- mouse drag and wheel stop auto-rotate; wheel zoom 43.2→33.4;
- click `Night` blends to `nightMix` 1; click `New city` changed seed 731942→402682 (Frostfell→Amberford), URL and title, and rebuilt the siege; gear panel opens with quality, town (new/repair/night/auto-rotate/view) and lens controls;
- CDP touch on phone page: one-finger orbit `autoRotate true→false`, azimuth 16.81°→−2.88°, two-finger pinch distance 63.47→22.14; **shots stayed 0 through both gestures**; `orbitOk`, `pinchOk`, `noAccidentalShot` all true.

Plan sweep (Node, 120 seeds `100000 + i·7919`, `i = 0..119`): 0 exceptions; houses 58–75, fields
6–25, trees ≥ 79; every town had 1 stone bridge, 2 water gates and 1 outer footbridge, and every
catapult site was inside the footprint, clear of the river and at least 4 units from the windmill.

### Verdict on Strata FP4

**Look: 5/5. Life & destructibility: 5/5. Engineering: 5/5. Verdict: a strong result that got
there by looking, not by assuming.**

The first working frame would have scored badly: black ground, 34 houses, NaN geometry and a
blocked market view. Opening each screenshot and tracing the actual cause fixed all of that. When
the destruction follow-up was requested, the first entity-hide implementation looked plausible in
the stats and failed on screen; a debug "destroy everything" separated shader logic from texture
data, and moving the entity state map to RGBA made whole buildings vanish cleanly in colour and
shadow passes without splitting the merged meshes or hurting the 144 fps budget. The final seed
gives a crafted miniature that reads as a town, a catapult that visibly winds, looses, arcs and
explodes, ruins that stay ruined with rubble and fire, a Repair that truly restores everything, and
the same town at night, up close and on a phone with zero console errors.

The honest limits: macro layout is one mirrored family (river bank, keep/cathedral sites and
windmill/catapult corners swap sides, but the urban topology is not wholly new each seed); houses
are rich primitive assemblies; trees, the waterfall, fire sprites and block debris are stylised;
tough landmarks vanish as one entity on their last hit instead of collapsing storey by storey;
walkers and sheep ignore the siege; and mobile performance on a real phone GPU was not measured —
the GPU numbers above are a desktop RTX 5060 Ti, with SwiftShader as the reproducible software
floor.
