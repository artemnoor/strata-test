# 6 · Medieval city diorama

A tabletop medieval town on a cut-away chunk of earth, floating on a dark studio backdrop. Every
seed grows a different walled market town: a river enters at the back and spills over the front cut
edge as a waterfall; a castle keep sits on a rise; a twin-spired minster stands over the roofs; a
market square with a well, eight striped stalls and bunting sits in the middle; crooked streets are
packed with jettied, timber-framed houses; a wall with gatehouses, towers and water gates wraps it
all; outside are furrowed fields, sheep, an orchard, timber footbridge, a turning windmill and
trees.

Plain static files, no build step. Three.js 0.170.0 and lil-gui 0.19.2 come from a pinned CDN
importmap; typefaces (Cinzel, Cormorant Garamond) come from pinned `@fontsource` packages. Open
`index.html` through any static server, or on GitHub Pages.

Live: **https://artemnoor.github.io/strata-test/experiments/6-medieval-diorama/**

```
experiments/6-medieval-diorama/
  index.html      shell, importmap, masthead and dock
  style.css       warm frame, compact masthead on close-ups, phone layout
  main.js         lab wiring, seed / URL, views, day-night blend, lights, quality, loop
  rng.js          xmur3 + mulberry32 seeded RNG and town-name generator
  layout.js       seeded 2D plan: river, hill, wall, gates, grown streets, houses, fields, trees
  geo.js          geometry kit: primitives, roofs, gable/arch panels, ribbons, windows, merge
  textures.js     every texture painted on a canvas at load, plus heraldry
  buildings.js    60-75 timber houses, town wall, gatehouses, water gates, towers
  landmarks.js    the cathedral and the castle keep on its rise
  build.js        terrain + strata, river + waterfall, fields, bridges, windmill, market, trees,
                  props, torches, flags, and the final merged buckets
  life.js         smoke, mist, walkers, carts, birds, sails, banners, water shaders, night lights
  tiltshift.js    custom composer pass: miniature blur band + vignette
  shots/          evidence shots (hero, night, close-ups, other seeds, phone)
  README.md       this file
```

## Controls

| input | action |
|---|---|
| drag / one-finger drag | orbit; the first touch stops the gentle auto-rotate for good |
| wheel / pinch | zoom (zoom on desktop also stops auto-rotate) |
| right-drag / two-finger drag | pan |
| `New city` or `C` | pick a new seed, rebuild the town, update `?seed=` in the URL |
| `Night` / `Day` or `N` | blend between golden-hour sun and moonlit night with lit windows and torches |
| `Overview` or `V` | cycle Overview → Market square → The keep → The minster → Riverside → Gatehouse |
| `1`–`6` | jump straight to a view |
| gear or `G` | open the lil-gui panel: quality preset, pixel ratio, new city, day/night, auto-rotate, view, tilt-shift slider |
| URL | `?seed=731942` (any string up to 40 chars) and `&night=1` |

The seed is always mirrored in the URL (`?seed=…`), so any town can be shared. `?seed=hollowmere`
and `?seed=1024` are good contrasts: the first has a long name and 22 fields, the second mirrors the
river to the east bank.

## What is procedural

Everything except the UI is generated from the seed; there are no model or image assets. Textures
(plaster, ashlar, roof tiles, cobbles, timber, ground, furrows, the earth strata, heraldry) are
painted onto 2D canvases once at load.

1. **Plan (`layout.js`).** The plan picks the river bank and its meander, the keep's rise height and
   position, the minster and market sites, an irregular wall ring and four jittered gates. The river
   is a z-marched curve clipped to a wobbly superellipse footprint. A spatial segment grid answers
   "nearest road / river" queries for everything that follows.
2. **Grown streets.** The market ring is seeded first. Each gate sends a crooked road to the ring
   (the river-side gate crosses a stone arch bridge); the cathedral forecourt and the keep's ramp
   connect off the ring; lanes follow the inside of the wall and break where they meet the keep,
   minster, river or market; six branch lanes grow from the main roads with a wandering heading and
   stop when they hit something or another lane. Every road is a 5-control-point centripetal
   Catmull-Rom polyline, so blocks are irregular, never a grid.
3. **Houses along frontages, then infill.** Houses are packed frontage by frontage along both sides
   of the ring (outside only — the square stays open), gate roads and lanes. Each candidate is
   checked against the wall line, the keep/minster/market exclusions, the river banks, bridge
   corridors, every road corridor, and previously placed houses using oriented-rectangle SAT with a
   spatial hash. Rejected spots advance a short step and try again; smaller widths and tangential
   nudges rescue tight bends. Then a scanline infill tries four orientations per leftover gap.
   Houses vary in width, depth, storeys (1–3), jetty, roof pitch and axis (gable or eaves to the
   street), roof colour/material, chimney count, window patterns, shutters, flower boxes, door
   slits and tavern signs. Every house gets a foundation skirt down to −0.4 so none can float on
   the hill or the bank.
4. **Landmarks.** The keep sits on a flat-topped hill: a ring of curtain wall with seven round
   towers, a twin-towered gatehouse, a crenellated donjon with four conical tourelles and a banner,
   and a great hall with a smoking chimney. The minster has a nave, apse, aisles, flying buttresses
   and pinnacles, twin west towers with broach spires, a sculpted portal, a rose window and twelve
   stained lancets. Both are built in local frames scaled 1.1×/1.12× for skyline presence.
5. **Outside.** Field cells are cut into angular sectors around the footprint, split into radial rows
   and columns, and rejected if they touch the river, an outer road, the windmill, a gatehouse or the
   footprint edge. Each accepted cell gets a crop (wheat, barley, pasture, ploughed, orchard), furrow
   UVs, an optional drystone-and-bush hedge, haystacks, sheep or an orchard grid. Two angular sectors
   at the back are reserved for forest clumps. Poplars follow the banks, oaks and pines fill gaps, and
   garden trees and pines sneak into pockets inside the wall. A timber footbridge crosses the river
   in the fields; the windmill turns on the opposite front corner from the river.
6. **The chunk.** A 144×44 polar top mesh (`heightAt = base + keep hill − river channel`) carries
   vertex-coloured grass, earth, dusty plateau, mud banks and the carved river bed. A 144×16 side
   strip carries horizontally seamless strata (root mat, loam, iron clay, sand, red clay, rubble,
   bedded grey rock, slate) with 58 embedded boulders and 11 dangling roots. The river ribbon uses a
   shader with current streaks; a 14-row waterfall strip spills over the front cut edge, with soft
   mist sprites at its foot.

## Render budget and life

Static architecture, strata boulders, terrain props and trees are merged into one mesh per material
by `Kit` (`plaster`, `stone`, `roof`, `timber`, `cobble`, `dirt`, `field`, `pasture`, `foliage`,
`painted`, plus two night-only basic buckets `glassNight` and `flameNight`), so a whole town of
~7,000 source primitives is about 20 draw calls before animation and the shadow pass.

The default seed `731942` ("Frostfell"): **68 houses, 19 fields, 98 trees, 1 stone bridge, 1 timber
footbridge, 2 water gates, 7 wall towers + 4 gatehouses = 11 towers, 6 waving banners, 23 torches,
13 smoking chimneys, 8 night point lights, 191,394 triangles** and **105 draw calls** across the
shadow map, bloom, tilt-shift, flags, water, sky and all 21 walkers, 3 carts, 15 birds, sails, smoke
and dust (measured from `renderer.info` with autoReset off).

Small life: 13 chimney smoke emitters rebuilt from the actual chimney tops, drifting mist at the
waterfall foot, 21 walkers on the gate roads, ring, plaza promenade, minster lane and keep ramp,
3 horse-drawn carts (hay, barrels, sacks), a flock of 15 flapping birds circling above the roofs,
the windmill's four sails turning, vertex-shader banners, fireflies at night, flickering flame
sprites and 8 warm point lights at selected cressets.

Day/night blends in one `applyTime(mix)` function: exposure, key/fill/rim/hemisphere lights, studio
sky dome colours and glow, bloom strength/threshold/radius, water and waterfall palettes, and the
windows/flames which scale in through their material colour. Night-only buckets and geometry stay
invisible by day.

Tilt-shift is a custom `Pass` between bloom and `OutputPass`: 12 golden-angle taps, radius growing
with distance from a focus band that tracks the orbit target, plus vignette. Close-up views use 42%
of the overview blur so the market and minster stay readable; the Lens folder exposes a 0–1.5
multiplier and the low preset disables it with shadows.

## Visual verification log

Every change below was made after opening the saved headless screenshots. WIP shots are not kept;
the kept evidence is in `shots/`.

| # | what I saw in the screenshot | what I fixed |
|---|---|---|
| 1 | First frame: ground, outer fields, dirt roads, shrine side and waterfall mist area were pure black; the magenta debug test showed terrain geometry was alive but textures black | Two bugs: polar top mesh wound clockwise for +Y normals (culled), and `pixelPass` left canvas alpha at 0, so 2D canvases premultiplied RGB to black. Wound the grid upward and set every pixel's alpha to 255; strata regained its ochre/sand/rock bands immediately |
| 2 | Only 34 houses, mostly the ring | Ring-frontage houses were failing against an oversized market exclusion and against zig-zag 4-point roads whose corners cut odd shapes. Moved to 5-point sine-shaped roads, used an ellipse exclusion matching the ring's inner edge, retried small widths with tangential nudges, added a 4-orientation infill pass, then restricted ring frontage to the outside. Default grew to 68 houses; a 120-seed sweep ranged 58–75 |
| 3 | Console errors: `computeBoundingSphere(): radius is NaN` (twice) | Stack-traced to three sources: an arch-panel hole sharing the outer rectangle's bottom edge (degenerate earcut triangulation), `fx1 - fx0` where `fx0/fx1` were arrow functions in the minster flyers, and orchard trees passed to the tree builder without a `scale` field. All fixed; final runs report `errors: []` |
| 4 | Market close-up was a wall of roofs; a second attempt showed a tiled house roof inside the square | First raised the market camera to look down over the eaves. Then noticed inner-side ring houses were consuming plaza paving — removed them and restored the ellipse exclusion. Market now shows all eight stalls, the well, bunting and walkers |
| 5 | Minster spires were cropped at the top of the frame and the title overlapped the keep in close-ups | Scaled the keep 1.12× and minster 1.10×, raised their camera targets and distances, and folded the masthead to a small title on close-up views. Close-up view blur was softened to 42% |
| 6 | The "river bridge" view was blocked by a water-gate tower and roofs whichever side I stood in the narrow river corridor | Replaced that view with **Riverside**: the open water just downstream of the timber footbridge, looking back at the waterfall lip, sheep pasture, ploughed field and water-gate arch. Renamed the label |
| 7 | Night market had a blown-out white/orange hotspot; overview was slightly hazy | Lowered market light targets 8.2→2.7, raised fixtures, lowered bloom strength 0.76→0.56, raised its threshold to 0.74, darkened the night horizon. Night overview keeps detail in the roofs while windows, torches, minster glass and the windmill still glow |
| 8 | Phone (390×844): eyebrow text collided with the back button, and the diorama sat small under a large empty sky | Hid the eyebrow on small screens, bounded masthead width, went to a steeper portrait camera (elevation 0.69 rad) and tighter fit, and kept the dock below the model. Verified real CDP touch orbit stops auto-rotate and two-finger pinch changes zoom |
| 9 | Close-ups showed cobbles as oversized pillows; long names like "Fernthorpe by-the-Weir" broke awkwardly; fields were large flat patches | Raised cobble UV density 0.8→1.12 (plus per-map UV scaling), added `.long` title sizing, grazing sheep and more ploughed fields, and a denser river shader with current streaks and bright flecks |
| 10 | Final pass at 1280×800 and phone, day and night | Viewed every kept shot after the numbers: hero, night, market, market-night, keep, minster, riverside, gate, three other seeds, phone day and night. All frames have the diorama clear of the dock, readable title and zero console errors |

What still reads as stylised rather than photoreal: trees are low-poly blob clusters, the waterfall
is a translucent ribbon with streaks rather than a particle fluid, and every house is assembled from
boxes and triangular prisms with tile/plaster textures — the crafted miniature look is deliberate,
but it is a toy town, not a simulation of one.

## Checks, numbers, verdict

Run from the repository root. `check.mjs` now accepts `--width/--height`, `--seed` or `--query`,
`--mobile`, `--gpu` (skip SwiftShader) and colours the captured frame; the defaults are unchanged.

```
# hero, day, 1280x800, on the RTX 5060 Ti (ANGLE D3D11)
node experiments/tools/check.mjs experiments/6-medieval-diorama --label hero --gpu \
  --width 1280 --height 800 --wait 6 --seed 731942 \
  --eval "window.experiment.api.prepare('overview', false)"

# default harness, software SwiftShader
node experiments/tools/check.mjs experiments/6-medieval-diorama --label desktop --wait 6 \
  --seed 731942 --eval "window.experiment.api.prepare('overview', false)"

# phone: 390x844, DPR 2, pixelRatio 1.5, medium preset
node experiments/tools/check.mjs experiments/6-medieval-diorama --label phone --mobile \
  --width 390 --height 844 --wait 6 --seed 731942 \
  --eval "window.experiment.api.prepare('overview', false)"

# real touch: one-finger orbit and two-finger pinch over CDP
node experiments/tools/diorama-touch.mjs experiments/6-medieval-diorama
```

| run | renderer | errors | idle / after input fps | notes |
|---|---|---|---|---|
| desktop 1280×800, high, 1.0× | RTX 5060 Ti via ANGLE D3D11 (`--gpu`) | 0 | **144.8 / 144.8** | default seed, 191,394 tris, 105 calls; night 131–145, seeds 1024 / 48213 / 999999: 134–144 |
| phone 390×844, DPR 2, medium, pixelRatio 1.5 | RTX 5060 Ti (`--gpu --mobile`) | 0 | **141.6 / 142.4** | same town, 105 calls; night phone 142.4 |
| desktop 1000×600, high, 1.0× | SwiftShader (software, CPU) | 0 | 2.4 / 2.8 | software floor like experiments 1–5; 68 houses, 19 fields, 98 trees, 11 towers, 6 banners, 23 torches, 8 lights, 13 emitters |
| phone 390×844, medium, 1.5× | SwiftShader | 0 | 2.4 / 1.6 | software floor on phone emulation |

Interaction checks (`check.mjs`):

- real mouse drag `0.5,0.55 → +0.18,+0.04` stops auto-rotate: `autoRotate` true → false, camera moves.
- wheel `deltaY:-500` zooms: distance 43.20 → 33.43 and stops auto-rotate.
- click `Night`: `night` false → true; transition completes to `nightMix` 1 (≈1.2 s at 60 fps, mix 0.82 at the tail of the software run because SwiftShader runs at 2 fps and the sim caps `dt` at 1/20 s).
- click `New city`: seed 731942 → 402682, name Frostfell → Amberford, URL `?seed=402682`, title updates, 67 houses, 0 errors.
- gear click: panel opens at 250×283 with quality, town, auto-rotate, view and tilt-shift controls.

Touch check (`diorama-touch.mjs`, CDP `Input.dispatchTouchEvent` on a 390×844 phone page):
`before { autoRotate: true, azimuth: 16.54°, distance: 63.47 }` → one-finger drag →
`afterOrbit { autoRotate: false, azimuth: -4.20°, distance: 63.47 }` → two-finger pinch out →
`afterPinch { distance: 22.14 }`, `orbitOk: true`, `pinchOk: true`, `errors: []`.

Plan sweep (Node, 120 seeds `100000 + i·7919` for `i = 0..119`): 0 exceptions; houses 58–75,
fields 9–25, trees 79–124, every town had exactly 1 stone bridge, 2 water gates and 1 timber
footbridge outside the wall. Five seeds were opened and eyeballed in the browser and all rendered
without errors.

### Verdict on Strata FP4

**Look: 5/5. Motion/life: 4/5. Engineering: 5/5. Verdict: a strong result, earned in the look
pass rather than on the first build.**

The first working frame would have scored badly: black ground, 34 houses, NaN geometry and a
blocked market view. Looking at each screenshot and tracing the actual cause changed the outcome —
the two canvas/winding bugs alone flipped the diorama from a dark blob to a green, furrowed,
stratified chunk; fixing the plan's exclusion geometry roughly doubled the town without loosening
a single overlap check. The final seed produces a crafted, readable miniature from every tested
angle and at both day and night, with distinct towns across seeds, deterministic URL seeds, 145 fps
on the GPU, 0 errors, real touch orbit/pinch and a software-renderer floor in line with the rest of
the shelf.

The honest limits: macro layout always puts the river on one bank, the keep at the back opposite
it and the minster between (seeds vary the mirror, roads, houses, fields, heraldry and windmill
site, not the whole urban topology); houses are visually rich but assembled from primitives;
trees and waterfall are the least convincing surfaces up close; the phone portrait overview
trades sky for width. Motion is ambient (smoke, birds, carts, banners, wind, water) rather than a
mechanic the user can poke — the interaction is orbit, zoom, seeds, views and day/night.
