# experiments

Six three.js graphics and motion experiments, each in its own folder, all on one shared lab
kit. Plain static files: `index.html`, ES modules, CSS. No build step, no npm, no server-side
code — open `index.html` and it runs. Three.js, lil-gui and Rapier come from a pinned CDN
importmap, every internal path is relative, so the folder is GitHub-Pages-ready as it stands.
Experiment 6, the medieval city diorama, is the Strata FP4 visual challenge and adds two
`@fontsource` CDN stylesheets (Cinzel, Cormorant Garamond) plus its own tilt-shift pass.

Live: **https://artemnoor.github.io/strata-test/experiments/** · the
[gallery](index.html) is the thumbnail row, the [site hub](../index.html) also links the
[five games](../games/index.html).

## The six, as measured

FPS is headless Chromium on SwiftShader (software — the model server on this machine holds the
GPU), so every number below is a **floor**, not what a real GPU does; the pages are written to
hold 60 fps on a desktop GPU, and each has a low/medium/high preset for the rest. "Works" is
what the headless check measured after driving the page — scripted drags, clicks and calls into
the page's own `window.experiment` hook — not what it should do. One command per experiment:

```
node experiments/tools/check.mjs 1-water --label water --wait 8 \
  --drag 0.5,0.6:0.62,0.5 --click 0.4,0.55 --eval "…"

# the cloth: a real mouse drag on the sheet, a shift-drag slice, a scripted sustained pull
node experiments/tools/check.mjs 3-cloth-tearing --label cloth --wait 8 \
  --drag 0.47,0.53:0.36,-0.06:900 --drag 0.4,0.42:0.16,0.22:600:shift \
  --eval "…api.pullScreen(mid, …)…"
```

`bash experiments/tools/sweep.sh` runs all six and prints one line each
(`experiments/tools/summarize.mjs` reads the JSON the checker emits); experiment 6 also has its own
commands below. The rows 1–5 are the last full software sweep, run on the branch after merging
`origin/main` and after the review fixes (it is the run the two tests below are quoted from); row 6
is from its own runs on the same harness (plus `--gpu`). The checker writes
`<experiment>/shots/<label>-start.jpg` and `<label>-after.jpg`; the after-shot is the evidence and is
kept, the before-shot is not. `hero.jpg`, `alt1.jpg`, `alt2.jpg` are the ones the gallery shows.

For experiment 6 the harness gained `--width/--height`, `--seed`/`--query`, `--mobile` and `--gpu`
(omit SwiftShader flags and use the real GPU when there is one). `experiments/tools/diorama-touch.mjs`
drives real CDP touch events on a 390×844 phone page and asserts that drags/pinches do not fire;
`experiments/tools/diorama-siege.mjs` shells the town with real clicks and a real phone tap, checks
queued shots, Repair and tough-landmark HP, and writes timed siege screenshots. The diorama commands
on a GPU box:

```
node experiments/tools/check.mjs experiments/6-medieval-diorama --label hero --gpu \
  --width 1280 --height 800 --wait 6 --query "seed=731942&spin=0" \
  --eval "window.experiment.api.prepare('overview', false)"
node experiments/tools/diorama-touch.mjs experiments/6-medieval-diorama
node experiments/tools/diorama-siege.mjs experiments/6-medieval-diorama
```

| # | experiment | works? (headless, software renderer) | fps (sw) idle / after input | one line | controls |
|---|---|---|---|---|---|
| 1 | [Water](1-water/index.html) | 0 errors; splats 0→54 from drag + click, 7 floating bodies bobbing, sim 256², reflection RT 384² | 13.6 / 13.6 | GPU height-field waves with planar mirror reflection, screen-space refraction, Fresnel, depth tint, foam, caustics and floaters that kick the water back | click / drag = ripples · `Space` stone · `R` rain · `Q` preset |
| 2 | [Voxel demolition](2-voxel-demolition/index.html) | 0 errors; 842 blocks, 2 shells fired, 120 shattered, 700 displaced, 707 awake, 598 chips, 644 dust, last impact 31 m/s | 19.6 / 19.2 | 842 Rapier rigid-body voxels in one instanced mesh; shells shatter blocks into chips, dust, flash and camera shake | click = charge & fire · `1-4` structure · `R` rebuild |
| 3 | [Cloth & tearing](3-cloth-tearing/index.html) | 0 errors; 2145 particles, 12402 constraints, **974 snapped** — real mouse drags on the sheet, a shift-drag slice and a scripted sustained pull — quads 1831 of 2052 | 30.4 / 30.4 | Verlet mass–spring weave with gusting wind aerodynamics; constraints keep a strain memory, so **grabbing a patch and pulling rags the sheet**, and cut edges stop being drawn | drag = grab & pull · shift-drag/`C` cut · `Space` gust · `R` re-weave |
| 4 | [GPU flocking](4-gpu-flocking/index.html) | 0 errors; 4096 boids, hawk on chase, mean speed 9.25, trails on; 16 384 boids measured at 8.8 fps | 18.0 / 17.6 | Boids live in position/velocity float textures; a pseudo-random tap set is the neighbourhood, one instanced draw reads the textures in the vertex shader | pointer = hawk · click = scatter · `H` hawk mode · `T` trails |
| 5 | [Volumetric fire](5-volumetric-fire/index.html) | 0 errors; click-stoke lifts effective intensity 1→1.93, light 250, gust 0.64, 60 march steps at 42% resolution | 6.4 / 6.8 | A raymarched fBm teardrop flame and a smoke plume lit by the fire itself, in a custom reduced-resolution composer pass, with embers, wind shear and a flickering point light | click = stoke · `Space` gust · `D` douse |
| 6 | [Medieval city diorama](6-medieval-diorama/index.html) | 0 errors; seed 731942 → **68 houses, 16 fields, 90 trees, 1 stone bridge, 1 timber footbridge, 2 water gates, 11 towers, 6 banners, 23 torches, 13 smoke emitters, 8 night lights, 122 destructible entities** (68 houses, 25 wall stretches, 7 towers, 4 gatehouses, 2 water gates, minster, 3 keep parts, windmill, 8 stalls, well, bunting, banner pole); 180 686 tris / 109 calls; catapult check: click fires & razes 9, drag does not fire, double-click queues 2 shots → 16 ruined, Repair restores 122/122, minster 3 HP survives one direct hit (1 HP) and falls to the second, phone tap fires; touch orbit + pinch pass with 0 shots; 120-seed sweep: 58–75 houses, 0 exceptions | 2.0 / 2.0 (SwiftShader) · **144.8 / 144.4** (RTX 5060 Ti, 1280×800) · phone 390×844 @1.5×: 144.4 / 144.4 (GPU), 2.4 / 1.2 (SW) | A seeded walled town on a cut-away earth chunk: grown crooked streets, 60–75 merged timber-framed houses, keep on its rise, twin-spired minster, open market with eight striped stalls and a well, windmill, river with waterfall, fields, sheep, trees, smoke, walkers, carts, birds, banners, day/night with lit windows and torches, tilt-shift — **and a catapult outside the wall: click/tap the town to loose a firepot; buildings inside the blast are discarded from the merged meshes by entity id, burst into debris, rubble, dust, fire, smoke and scorch; Repair or `R` rebuilds it all** | click/tap town = fire catapult · drag = orbit · wheel/pinch = zoom · `R` repair · `N` night · `C` new city · `V` view · `G` settings · `1-6` views |

Software FPS is the whole-page rate the harness measures, so it also carries the cost of the
screenshot machinery. The in-page readout (bottom right) is what the page itself counts.

## How they look and how they move (1–6)

Self-assessed, from the kept shots (`hero.jpg`, `alt1.jpg`, `alt2.jpg` in each folder) at the
medium preset (experiment 6's shots are 1280×800 at the high preset, except the phone shots).
3 = does the job, 4 = would show someone, 5 = the reason to open the page.

| # | experiment | visuals | motion | why that number |
|---|---|---|---|---|
| 1 | water | **4** | **4** | the planar reflection, caustics and foam carry it; the sky band is a gradient, not a sky. wave fronts spread, reflect off the basin walls and the crates ride them and kick ripples back |
| 2 | voxel demolition | **4** | **5** | masonry in flat colours under a hard key light, saved by dust, chips and flash. 842 real rigid bodies topple, tumble and pile, and a hard hit collapses the wall where it is hit |
| 3 | cloth & tearing | **4** | **4** | a woven sheet that catches a low sun, flutters, rags and frays. the verlet flutter and a tear that runs along the weave read as cloth; at high stiffness it behaves as a board |
| 4 | GPU flocking | **4** | **4** | 4096 darts with heading colour, fog and an afterimage trail. the flock turns as a body, splits around the spheres and reforms behind the hawk — but the neighbourhood is sampled, so the flocking is approximate |
| 5 | volumetric fire | **5** | **3** | the flame lights itself, the plume takes the glow, bloom at dusk carries it — the best-looking page here. it flickers, rises, shears and curls in the wind, yet the flame body is a shaped teardrop: it looks alive rather than being alive |
| 6 | medieval city diorama | **5** | **5** | a crafted tabletop miniature: warm key light and shadow, tilt-shift blur, ochre/sand/rock cutaway, plaster and timber against terracotta and slate, readable from every view — and now interactive: a real catapult winds, looses a glowing firepot on an arc, and blows holes in streets, market, walls, windmill, keep and minster with coloured debris, rubble, scorch, dust, sparks, fire and smoke, followed by a Repair that restores everything. night ruins with burning embers under lit windows are the best frame on the shelf. close up, trees, waterfall, fire sprites and box rubble still show the toy |

## 6 · Medieval city diorama — the look pass, the catapult, the numbers, the verdict

Full log, file map and commands: [6-medieval-diorama/README.md](6-medieval-diorama/README.md). The
short version, in the order the screenshots forced it:

| seen in the saved frame | fixed |
|---|---|
| first render: all ground, fields, dirt roads, strata and the waterfall surround were black | polar terrain top was wound downward (culled), and canvas pixel passes left alpha at 0 so 2D canvases premultiplied the colour to black — reversed the winding, set alpha 255. Ochre/sand/rock strata and green fields appeared at once |
| only 34 houses, almost all on the market ring | zig-zag 4-point gate roads and an oversized market exclusion were rejecting frontage; moved to 5-point sine curves, matched the exclusion ellipse to the ring, added tangential retries and a 4-orientation infill pass, kept ring houses outside the square. 68 houses on the default; 58–75 across 120 seeds |
| `computeBoundingSphere(): radius is NaN` console errors | an arch-hole touching its outer contour in earcut, an arrow function subtracted as a number in the minster flyers, and orchard trees missing a `scale`; all three fixed, final runs have `errors: []` |
| market close-up was blocked by roofs, then showed a house roof inside the square | raised the camera over the eaves, then removed inner-side ring houses and restored the plaza exclusion; all eight stalls, the well, bunting and walkers are visible |
| minster spires cropped; title overlapping the keep in close-ups; close-ups too blurry | scaled the landmarks 1.10×/1.12×, re-aimed their cameras, folded the masthead to a small title on close views, dropped close-view blur to 42% |
| "river bridge" view was blocked by the water-gate tower and roofs at every angle inside the narrow river corridor | replaced it with **Riverside**: open water just below the timber footbridge, looking back at the fall lip, sheep, ploughed field and water-gate arch |
| night market had a blown-out orange/white hotspot | market lights 8.2→2.7, fixtures raised, night bloom 0.76→0.56 and threshold 0.74; warm pools and lit windows keep detail |
| phone: eyebrow collided with the back button, town small under empty sky; cobbles like pillows; long names broke badly | hid the eyebrow on ≤760 px, tightened and steepened the portrait camera, raised cobble UV density 0.8→1.12, added `.long` title sizing, sheep, more ploughed fields and a streakier river shader |
| catapult follow-up: stats said "9 ruined" but the destroyed stalls/houses were still visible | entity discard sampled a 256×1 `RedFormat` data texture that returned 0; unconditional discard proved the shader hook and shadow-depth hook worked, so the state map switched to RGBA bytes (red = 255 when dead). Destroyed buildings then vanished from colour and shadow passes without splitting the merged meshes |
| market strike left bunting pennants floating; Repair made the minster die in one hit | bunting/bench became their own entity; `maxHp` had not been stored so Repair reset every HP to 1 — added `maxHp`, now 3-HP minster survives a direct hit at 1 HP and falls to the second (covered by `diorama-siege.mjs`). Windmill debris now bounces off the cut edge back onto the chunk; the catapult was scaled 1.28× with a clear pad |

| run | renderer | errors | idle / after input fps |
|---|---|---|---|
| desktop 1280×800, high | RTX 5060 Ti via ANGLE D3D11 (`--gpu`) | 0 | **144.8 / 144.4** (every day/night view and seeds 1024 / 48213 / 999999: 144–145) |
| phone 390×844, DPR 2, medium, pixelRatio 1.5 | RTX 5060 Ti (`--gpu --mobile`) | 0 | **144.4 / 144.4** (phone night 144.8 / 145.2) |
| desktop 1000×600, high | SwiftShader (software floor, as 1–5) | 0 | 2.0 / 2.0 |
| phone 390×844, medium | SwiftShader | 0 | 2.4 / 1.2 |

Catapult check (`diorama-siege.mjs`, real mouse clicks + phone tap, all assertions pass, 0 errors):
drag orbits without firing (0 shots); a click fires 1 shot and ruins 9 of 122 structures with 102
debris chunks and 8 burning sites; two clicks 160 ms apart queue and fire 2 shots, 16 ruined;
Repair (`R`) returns destroyed 0, shots 0, chunks 0, sites 0, 122/122 alive and disables Repair;
a market close-up strike ruins 11; a phone tap fires 1 shot with 27 chunks; the 3-HP minster is
alive at 1 HP after one direct hit and dead after two, then Repair revives it.

Real mouse drag and wheel stop auto-rotate and change the camera (43.2→33.4 on wheel); the Night
button flips state and finishes at `nightMix` 1; New city went 731942 → 402682 (Frostfell →
Amberford), updated `?seed=` and the title; the gear panel opens with all controls. Touch over CDP
on a phone page: one finger `autoRotate true→false`, azimuth 16.81°→−2.88°; two-finger pinch
distance 63.47→22.14; **shots stayed 0 during both gestures**; zero errors. 120-seed plan sweep:
0 exceptions, 58–75 houses, 6–25 fields, ≥79 trees, always 1 stone bridge, 2 water gates and 1
outer footbridge, every catapult site inside the chunk, clear of the river and ≥4 units from the
windmill.

**Verdict on Strata FP4 — look 5/5, life & destructibility 5/5, engineering 5/5: a strong finish,
earned by looking.** The first working frame would have scored poorly; opening screenshots and
tracing causes (canvas alpha, polar winding, plan exclusion geometry, camera lines of sight) turned
it into a warm, layered miniature. The later destruction request repeated the lesson: the first
entity-hide build looked right in the stats and wrong on screen — a debug unconditional discard
isolated the texture-format bug, and an RGBA state map made whole buildings vanish cleanly in
colour and shadow passes without giving up merged geometry or the 145 fps budget. The final page
gives a crafted miniature that becomes a playable siege: visible catapult, flight, impact, lasting
ruins with rubble and fire, true Repair, night ruins, phone tap firing, and zero console errors.
Honest limits: the macro plan is one mirrored family rather than wholly new topologies; houses are
boxes-and-prisms assemblies; trees, waterfall, fire sprites and box rubble are stylised; tough
landmarks vanish as one entity on their last hit rather than collapsing storey by storey; walkers
and sheep ignore the siege; and real-phone GPU numbers were not measured (the GPU figures are a
desktop RTX 5060 Ti, with SwiftShader as the reproducible software floor).

## The shared kit — `shared/`

| file | what it gives every page |
|---|---|
| `shared/lab.js` | renderer, ACES tonemap, `EffectComposer` + bloom, perspective camera, orbit controls, fps readout, HUD rows, hint card, lil-gui panel, low/medium/high quality presets, pointer helper (ndc, drag deltas, raycast), and `lab.expose({state, api})` which publishes `window.experiment` for the headless check |
| `shared/lab.css` | full-bleed canvas, title, HUD, fps, hint, back link, compact dark lil-gui theme |
| `shared/noise.js` | GLSL chunks: 3D simplex, fBm, curl, 2D value noise — the waves, the flame, the smoke and the terrain all cut from the same cloth |

Every page exposes `window.experiment.state()` (the numbers on screen) and an `api` the harness
drives: `dropStone`, `fireAt`, `shatterAt`, `grabScreen`/`cutScreen`/`dragTo`, `setHawkMode`/
`scatter`/`setCount`, `stoke`/`gust`/`douse`; experiment 6 adds `setSeed`, `newCity`, `setNight`,
`toggleNight`, `setAutoRotate`, `setView`, `prepare(view, night, seed)`, `setTilt`, `planInfo`,
`fireAt(x, z)`, `fireAtScreen(fx, fy)`, `repair()`, `siegeState()`, `siegeEntities()` and
`worldPointAt(fx, fy)`.
That hook is what turns "the page loaded" into "the mechanic moved". Experiment 6 also uses
`shared/lab.js`, `shared/lab.css` and the 2D noise chunk in `shared/noise.js` (water, waterfall,
strata, smoke); its tilt-shift pass lives in its own folder because only it needs a lens.

### Testing the mechanic, not the page load

Two checks exist because a review found a mechanic that only *looked* implemented. Both drive
**real mouse events**, the way a person does, and both exit non-zero.

```
node experiments/tools/clothtest.mjs      # 6 real-mouse yanks on the flag and on a curtain
node experiments/tools/qualitytest.mjs    # typing in the shared pixel-ratio box, on the cloth
```

`clothtest.mjs` grabs the middle of the sheet with `mouse.down`, moves in steps, **holds the
pull**, releases, and requires `torn` to rise — and runs a control: the same sheet, untouched, in
the same wind, must not tear. Last run, from a clean sheet each time:

```
flag     right 276 torn · down-left 134 · up 48         curtain  right 272 · down-left 352 · up 48
control (no interaction): torn 0 → 0
```

`qualitytest.mjs` tears the sheet, types a new pixel ratio into the shared panel and presses
Enter, and requires the tears to survive: typing a render-size number must change the render
size and nothing else. It then picks a preset from the dropdown and requires the page handler to
run (that part is the point of the preset).

## What got hard as the complexity rose

1. **GPGPU is a shader-string API.** `GPUComputationRenderer.addVariable` takes a fragment
   shader *string*, not a material; passing a material produced a validator error pointing at a
   `[` on a line that did not exist (exp 4). The kit also defines `resolution` for you — reading
   a `uResolution` of your own invents is the second way to lose an afternoon.
2. **Premultiplied volume, premultiplied blend.** The raymarch (exp 5) accumulates
   light-and-coverage, so the volume mesh must blend `ONE, ONE_MINUS_SRC_ALPHA`; with the default
   blend the alpha is applied twice and the fire is a faint smear over a campfire-sized core.
3. **A march is a per-pixel loop.** 16 m of box at 44 steps is 0.36 m per step, and a 4 m flame
   is 11 samples: blocky. The fix is a tight volume box (13 m), 60 steps and a 42% render target —
   quality is bought in the right order, and the preset has to be *applied at startup*, not only
   when the user presses it.
4. **Tearing needs memory** (exp 3). A stretch threshold snaps on transients and never snaps on a
   slow pull, because the solver relaxes the sheet every frame. Constraints accumulate strain only
   while over-stretched and decay it otherwise; and constraints attached to pins are reinforced,
   so a yank tears the body, not the anchor line.
5. **Pinning every top particle** in `top` mode: pinning one in three let the sheet peel off the
   rail and the "tear" was a fake row of holes at the hem.
6. **Waves need a stable discretisation.** The naive explicit height-field update explodes in a
   hundred frames; the leapfrog/stable variant used in exp 1 (with `h` and `dh/dt` as the two
   texture channels) runs indefinitely, and a coarse CPU copy of the same grid is what the
   floaters bob on, so bodies and water agree without the CPU touching the 256² field.
7. **A physics engine is a WASM dependency with an API that moves.** Rapier's sphere collider is
   `ColliderDesc.ball(r)`, not `.sphere(r)` (exp 2). CCD on the shells is what stops a 46 m/s
   projectile tunnelling through a 0.4 m block.
8. **Headless software rendering is the only renderer available here** (the model server holds
   both GPUs), so every heavy page needed a quality preset from the start, and the check reports
   a floor: 6 fps for a full-screen raymarch on SwiftShader is a *good* result.
9. **Tearing is measured at the end of the step, not inside the solver** (exp 3, found in review).
   The strain pass ran on the last solver iteration, and the grab spring is applied *after* the
   loop — so the stretch a pull creates was never seen, and a yank on the default settings never
   tore anything. The pass now runs once, after the hem is re-pinned and the grab has pulled. The
   grab also pinches a **patch** of cloth (`grip`, a disc of particles, each dragged at its own
   offset from the picked point) rather than one mathematical point: a point makes a needle, a
   patch loads a disc of the weave and rags it. Adjacent threads take the load a broken one was
   carrying — a small capped kick, because an uncapped one unzips the whole sheet in a single step.
10. **Per-particle arrays indexed by position offset** (exp 3, same review): `pinned[a]` and
    `dead[a]` with `a = particle * 3` read the pin flag of a *different* particle, so an arbitrary
    third of the sheet was treated as pinned. The fix is to keep the particle index next to the
    offset. It only shows up as a sheet that pulls oddly — which is exactly how it hid.
11. **A folder-level `change` listener catches every control in the folder** (`shared/lab.js`,
    same review): the quality folder listened for `change` to detect a preset pick, so committing
    the pixel-ratio number box re-ran the whole preset — and on the cloth the preset sews a new
    sheet, wiping every tear. The listener belongs on the preset `select` (`preset.domElement`),
    and the panel opens on the preset a page really starts on (`createLab({ preset: "medium" })`,
    `lab.setQuality(...)`).
12. **The harness is a tool, not a script.** `check.mjs` serves the folder over http (module
   imports and WASM need a real origin), samples fps before and after the interaction, takes
   before/after screenshots, fails on console, page and **network** errors, and reads
   `window.experiment.state()` so the evidence is numeric, not a screenshot to squint at.
13. **Canvas alpha premultiplies your pixels to black** (exp 6). Filling a canvas through
   `putImageData` but leaving alpha 0 looks fine in the data and uploads as a black texture: the 2D
   canvas stores premultiplied colour. Ground, furrows and strata were all black while stone and
   plaster (which `fillRect` first) were fine. Alpha must be 255.
14. **Winding flips with the coordinate convention** (exp 6). The polar top grid swept clockwise
   seen from above, so its +Y-facing triangles were back-face culled; the first render showed roads
   and houses floating on darkness. A magenta debug material proved the mesh existed, and the index
   order was the whole bug.
15. **A town is a constraint problem, not a placement loop** (exp 6). Houses failed in droves
   because tight 4-point road bends cut their front corners and because the market exclusion was
   larger than the ring lane's inner edge. Sine-shaped 5-point streets, matching exclusions,
   outside-only ring frontage, tangential retries and a multi-orientation infill took the default
   from 34 to 68 houses without relaxing a single overlap check. 120 seeds stayed in 58–75.
16. **Look at close-ups, then move the camera, not just the model** (exp 6). The market and river
   views were unusable behind roofs and a water-gate tower; the roof-blocked view was solved by
   looking down over the eaves (and removing plaza-intruding houses), the river view by replacing
   it with open water below the timber footbridge. One 3D earcut bug (a hole sharing the outer
   contour) and one false "NaN" hunt came straight from the console errors.
17. **You can make merged static geometry destructible without splitting it** (exp 6 follow-up).
   Every merged vertex carries an `aEntity` id; a 256×1 state texture holds 0/255 per building; an
   `onBeforeCompile` fragment discard plus a custom `MeshDepthMaterial` remove a building from
   colour and shadow passes while roads, trees, terrain and props stay merged. Two traps: a
   `RedFormat`/`Uint8` data texture sampled back as zero in this browser (RGBA bytes worked), and
   Repair needs `maxHp` stored separately or every tough building silently resets to 1 HP. Both
   were caught on screen or by the dedicated siege test, not by the numbers.

## Layout

```
experiments/
  index.html          the gallery
  README.md           this file
  shared/             lab.js, lab.css, noise.js
  1-water/            index.html main.js sim.js water.js floaters.js shots/
  2-voxel-demolition/ index.html main.js voxel.js bits.js shots/
  3-cloth-tearing/    index.html main.js cloth.js shots/
  4-gpu-flocking/     index.html main.js flock.js boids.js shots/
  5-volumetric-fire/  index.html main.js volume.js shots/
  6-medieval-diorama/ index.html style.css main.js rng.js layout.js geo.js textures.js
                      buildings.js landmarks.js build.js life.js siege.js tiltshift.js README.md shots/
  tools/              check.mjs (one page; --width/--height/--seed/--query/--mobile/--gpu),
                      sweep.sh (1–6), summarize.mjs, syntax.mjs, links.mjs (every local href/src
                      resolves), clothtest.mjs (grab-and-tear), qualitytest.mjs (the shared panel),
                      diorama-touch.mjs (CDP touch orbit + pinch, no accidental shot),
                      diorama-siege.mjs (real clicks/tap on the catapult, Repair, HP, timed shots)
```

`tools/` is not published (the Pages workflow ships `experiments/` minus `tools/`).

## Pinned dependencies

```
three@0.170.0                     build/three.module.js, examples/jsm/
lil-gui@0.19.2                    dist/lil-gui.esm.js
@dimforge/rapier3d-compat@0.14.0   rapier.es.js      (exp 2)
@fontsource/cinzel@5.1.0          index.css         (exp 6, via jsDelivr)
@fontsource/cormorant-garamond@5.1.0 index.css      (exp 6, via jsDelivr)
@fontsource/press-start-2p@5.3.0  index.css         (gallery pages)
```

Pinned by full URL in each page's importmap, so a page cannot silently start using a new three.
