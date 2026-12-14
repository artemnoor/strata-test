// Medieval city diorama — entry point. Wires the shared lab kit (renderer, bloom, orbit controls,
// GUI, fps readout) to the seeded town builder, the tilt-shift pass, day/night and the HUD.
import * as THREE from "three";
import { createLab, skyDome } from "../shared/lab.js";
import { TiltShiftPass } from "./tiltshift.js";
import { createTextures } from "./textures.js";
import { Rng, randomSeed, townName } from "./rng.js";
import { generateLayout } from "./layout.js";
import { buildWorld } from "./build.js";
import { createLife } from "./life.js";
import { createEntityState } from "./geo.js";
import { createSiege } from "./siege.js";

const params = new URLSearchParams(location.search);
const coarse = matchMedia("(pointer: coarse)").matches;
const smallScreen = innerWidth < 760 || innerWidth / innerHeight < 0.85;
const DEFAULT_SEED = "731942";
const cleanSeed = (s) => String(s ?? "").trim().slice(0, 40) || DEFAULT_SEED;
let currentSeed = cleanSeed(params.get("seed") || DEFAULT_SEED);
let targetNight = params.get("night") === "1" || params.get("night") === "true";

// ---- shared lab scaffolding --------------------------------------------------------------
const lab = createLab({
  title: "Medieval city diorama",
  camera: { fov: 36, near: 0.3, far: 260, position: [20, 17, 27], target: [0, 0.6, -0.1], minDistance: 6.5, maxDistance: 104, maxPolar: Math.PI * 0.492, minPolar: 0.1 },
  bloom: { strength: 0.18, radius: 0.55, threshold: 0.86, scale: 0.5 },
  exposure: 1.05, background: 0x15110e, shadow: true,
  preset: smallScreen ? "medium" : "high",
  pixelRatio: Math.min(window.devicePixelRatio || 1, smallScreen ? 1.5 : 2),
  hints: [], guiTitle: "Diorama",
});
const { renderer, scene, camera, composer, orbit, clock } = lab;
lab.gui.hide();
const textures = createTextures(renderer);

const tilt = new TiltShiftPass();
composer.passes.splice(composer.passes.length - 1, 0, tilt);
{
  const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
  tilt.setSize(sz.x, sz.y);
}
// ---- studio backdrop + lights ------------------------------------------------------------
const sky = skyDome(scene, {
  top: 0x17120f, horizon: 0x3a2a1e, ground: 0x090707, radius: 150,
  sun: new THREE.Vector3(-0.52, 0.12, -0.85), sunColor: 0xffb066, sunSize: 0.085, glow: 0.75,
});
sky.mesh.renderOrder = -10;

const key = new THREE.DirectionalLight(0xffd3a3, 3.0);
key.castShadow = true;
const shadowSize = renderer.capabilities.maxTextureSize >= 4096 && !smallScreen ? 2048 : 1024;
key.shadow.mapSize.set(shadowSize, shadowSize);
key.shadow.camera.left = -17; key.shadow.camera.right = 17; key.shadow.camera.top = 17; key.shadow.camera.bottom = -17;
key.shadow.camera.near = 2; key.shadow.camera.far = 72;
key.shadow.bias = -0.00045; key.shadow.normalBias = 0.035;
key.target.position.set(0, 0, 0);
scene.add(key, key.target);
const hemi = new THREE.HemisphereLight(0xbdd4eb, 0x6e5942, 0.95);
scene.add(hemi);
const fill = new THREE.DirectionalLight(0x9db9d9, 0.5);
fill.position.set(14, 9, -12);
scene.add(fill);
// low bounce from the viewer's side lifts the cut-away strata and the shaded gables
const rim = new THREE.DirectionalLight(0xcfd8e6, 0.6);
rim.position.set(17, 6, 19);
scene.add(rim);

const col = (h) => new THREE.Color(h);
const DN = {
  exposure: [1.16, 1.22],
  keyColor: [col("#ffd2a0"), col("#a9c1ff")], keyInt: [3.7, 1.45],
  keyPos: [new THREE.Vector3(-14, 24, 17), new THREE.Vector3(11, 23, 16)],
  hemiSky: [col("#c4daf0"), col("#31477a")], hemiGround: [col("#8b7357"), col("#141622")], hemiInt: [1.25, 0.9],
  fillColor: [col("#a6c1e0"), col("#5d7cba")], fillInt: [0.6, 0.42],
  rimColor: [col("#d6dcea"), col("#8798c4")], rimInt: [0.72, 0.5],
  skyTop: [col("#1b1512"), col("#04070f")], skyHorizon: [col("#4a3524"), col("#101a2e")], skyGround: [col("#0b0908"), col("#030407")],
  glowColor: [col("#ffb36b"), col("#d9e4ff")], glowDir: [new THREE.Vector3(-0.52, 0.12, -0.85).normalize(), new THREE.Vector3(-0.45, 0.3, -0.84).normalize()],
  glowSize: [0.085, 0.07], glowAmt: [0.85, 1.1],
  bloomStrength: [0.16, 0.56], bloomThreshold: [0.88, 0.74], bloomRadius: [0.5, 0.58],
  bg: [col("#191410"), col("#05070e")],
};

// ---- city state --------------------------------------------------------------------------
let plan = null, world = null, life = null, siege = null, entityState = null, cityToken = 0;
let nightMix = targetNight ? 1 : 0;
let autoRotating = params.get("spin") !== "0";
let viewName = "overview";
let camTween = null;
let tiltUser = 1.0;
let quality = lab.q.quality;
const VIEWS = ["overview", "market", "keep", "cathedral", "bridge", "gate"];
const VIEW_LABEL = { overview: "Overview", market: "Market square", keep: "The keep", cathedral: "The minster", bridge: "Riverside", gate: "Gatehouse" };

const $ = (id) => document.getElementById(id);
const nameEl = $("town-name"), tagEl = $("town-tag"), seedVal = $("seed-val"), factsEl = $("seed-facts");
const curtain = $("curtain"), curtainTitle = $("curtain-title");
const btnNight = $("btn-night"), nightIco = $("night-ico"), nightLbl = $("night-lbl");
const viewLbl = $("view-lbl"), btnSettings = $("btn-settings"), hintline = $("hintline");
const btnRepair = $("btn-repair"), siegeLine = $("siege-line"), siegeText = $("siege-text");

// ---- tilt-shift + quality ----------------------------------------------------------------
function updateTilt() {
  const qk = quality === "low" ? 0 : quality === "medium" ? 0.65 : 1;
  const viewK = viewName === "overview" ? 1 : 0.42;
  const amt = 7.4 * tiltUser * qk * viewK;
  tilt.uniforms.uAmount.value = amt;
  tilt.uniforms.uVignette.value = 0.34 * (quality === "low" ? 0.55 : 1);
  tilt.enabled = amt > 0.02;
}
function applyQuality(name) {
  quality = name;
  const wantShadow = name !== "low";
  if (key.castShadow !== wantShadow) {
    key.castShadow = wantShadow;
    scene.traverse((o) => {
      if (o.isMesh && o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.needsUpdate = true;
      }
    });
  }
  updateTilt();
}
lab.onQuality((name) => applyQuality(name));
applyQuality(quality);

// ---- day / night blending ----------------------------------------------------------------
function applyTime(mix) {
  const k = THREE.MathUtils.smoothstep(mix, 0, 1);
  lab.renderer.toneMappingExposure = THREE.MathUtils.lerp(DN.exposure[0], DN.exposure[1], k);
  key.color.lerpColors(DN.keyColor[0], DN.keyColor[1], k);
  key.intensity = THREE.MathUtils.lerp(DN.keyInt[0], DN.keyInt[1], k);
  key.position.lerpVectors(DN.keyPos[0], DN.keyPos[1], k);
  hemi.color.lerpColors(DN.hemiSky[0], DN.hemiSky[1], k);
  hemi.groundColor.lerpColors(DN.hemiGround[0], DN.hemiGround[1], k);
  hemi.intensity = THREE.MathUtils.lerp(DN.hemiInt[0], DN.hemiInt[1], k);
  fill.color.lerpColors(DN.fillColor[0], DN.fillColor[1], k);
  fill.intensity = THREE.MathUtils.lerp(DN.fillInt[0], DN.fillInt[1], k);
  rim.color.lerpColors(DN.rimColor[0], DN.rimColor[1], k);
  rim.intensity = THREE.MathUtils.lerp(DN.rimInt[0], DN.rimInt[1], k);
  sky.uniforms.uTop.value.lerpColors(DN.skyTop[0], DN.skyTop[1], k);
  sky.uniforms.uHorizon.value.lerpColors(DN.skyHorizon[0], DN.skyHorizon[1], k);
  sky.uniforms.uGround.value.lerpColors(DN.skyGround[0], DN.skyGround[1], k);
  sky.uniforms.uSunColor.value.lerpColors(DN.glowColor[0], DN.glowColor[1], k);
  sky.uniforms.uSun.value.lerpVectors(DN.glowDir[0], DN.glowDir[1], k).normalize();
  sky.uniforms.uSunSize.value = THREE.MathUtils.lerp(DN.glowSize[0], DN.glowSize[1], k);
  sky.uniforms.uGlow.value = THREE.MathUtils.lerp(DN.glowAmt[0], DN.glowAmt[1], k);
  scene.background.copy(DN.bg[0]).lerp(DN.bg[1], k);
  if (lab.bloomPass) {
    lab.bloomPass.strength = THREE.MathUtils.lerp(DN.bloomStrength[0], DN.bloomStrength[1], k);
    lab.bloomPass.threshold = THREE.MathUtils.lerp(DN.bloomThreshold[0], DN.bloomThreshold[1], k);
    lab.bloomPass.radius = THREE.MathUtils.lerp(DN.bloomRadius[0], DN.bloomRadius[1], k);
  }
  if (world) {
    const w = world.water, p = w.palettes;
    w.waterMat.uniforms.uDeep.value.lerpColors(p.waterDay.deep, p.waterNight.deep, k);
    w.waterMat.uniforms.uShallow.value.lerpColors(p.waterDay.shallow, p.waterNight.shallow, k);
    w.waterMat.uniforms.uFoam.value.lerpColors(p.waterDay.foam, p.waterNight.foam, k);
    w.waterMat.uniforms.uGlint.value.lerpColors(p.waterDay.glint, p.waterNight.glint, k);
    w.fallMat.uniforms.uColA.value.lerpColors(p.fallDay.a, p.fallNight.a, k);
    w.fallMat.uniforms.uColB.value.lerpColors(p.fallDay.b, p.fallNight.b, k);
    w.fallMat.uniforms.uFoam.value.lerpColors(p.fallDay.foam, p.fallNight.foam, k);
    // windows and flames only exist when they can glow; their material colour scales them in/out
    const lit = THREE.MathUtils.smoothstep(k, 0.08, 0.62);
    if (world.meshes.glassNight) { world.meshes.glassNight.visible = lit > 0.01; world.meshes.glassNight.material.color.setScalar(lit); }
    if (world.meshes.flameNight) { world.meshes.flameNight.visible = lit > 0.01; world.meshes.flameNight.material.color.setScalar(lit); }
  }
  if (life) life.setNightMix(k);
}
function setNight(v, instant = false) {
  targetNight = !!v;
  if (instant) { nightMix = targetNight ? 1 : 0; applyTime(nightMix); }
  updateNightUI();
  syncURL();
  return targetNight;
}

// ---- camera views ------------------------------------------------------------------------
const _v = new THREE.Vector3();
function ovPos(target, az, el, dist, out) {
  return out.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(az) * Math.cos(el) * dist);
}
function poseFor(name) {
  const aspect = camera.aspect;
  const portrait = aspect < 0.85;
  const t = new THREE.Vector3();
  if (!plan || name === "overview") {
    const fov = portrait ? 46 : 36;
    const az = portrait ? 0.3 : 0.62, el = portrait ? 0.69 : 0.44;
    let dist;
    if (portrait) {
      t.set(0, 0.2, -0.1);
      const tanH = Math.tan(THREE.MathUtils.degToRad(fov / 2));
      dist = THREE.MathUtils.clamp(12.45 / (tanH * aspect), 42, 96);
    } else {
      t.set(0, -2.55, 0.05);
      dist = THREE.MathUtils.clamp(44.0 * Math.max(1, 1.5 / aspect), 38, 66);
    }
    return { pos: ovPos(t, az, el, dist, new THREE.Vector3()), target: t, fov };
  }
  const fov = portrait ? 42 : 34;
  const gy = plan.heightAt(plan.mc.x, plan.mc.z);
  if (name === "market") {
    // look down over the roofs into the square
    t.set(plan.mc.x, gy + 0.1, plan.mc.z);
    ovPos(t, 0.62, 0.82, portrait ? 10.4 : 8.8, _v);
    return { pos: _v.clone(), target: t, fov };
  }
  if (name === "keep") {
    t.set(plan.kc.x, plan.keepH + 1.85, plan.kc.z);
    const a = plan.keepYaw + 0.55;
    ovPos(t, a, 0.33, portrait ? 11.8 : 10.2, _v);
    return { pos: _v.clone(), target: t, fov };
  }
  if (name === "cathedral") {
    t.set(plan.cc.x, plan.heightAt(plan.cc.x, plan.cc.z) + 2.05, plan.cc.z);
    const a = plan.cathYaw + 0.5;
    ovPos(t, a, 0.28, portrait ? 14.0 : 12.2, _v);
    return { pos: _v.clone(), target: t, fov };
  }
  if (name === "bridge") {
    // riverside: the open water just downstream of the timber footbridge, looking back at the
    // waterfall lip, the outer fields and the water gate in the wall
    const rp = plan.river.pts, n = rp.length;
    const q = rp[Math.max(2, n - 18)];
    t.set(q.x, -0.05, q.z);
    _v.set(q.x + (portrait ? 4.8 : 4.3), portrait ? 4.3 : 3.5, q.z + (portrait ? 5.6 : 5.0));
    return { pos: _v.clone(), target: t, fov: portrait ? 44 : 38 };
  }
  if (name === "gate") {
    const g = plan.gates.find((q) => q.id === "front") || plan.gates[0];
    const gy2 = plan.heightAt(g.x, g.z);
    t.set(g.x + g.dir.x * 0.1, gy2 + 0.72, g.z + g.dir.z * 0.1);
    const a = Math.atan2(g.dir.x, g.dir.z) + 0.32;
    _v.set(t.x + Math.sin(a) * 7.2, t.y + 2.5, t.z + Math.cos(a) * 7.2);
    return { pos: _v.clone(), target: t, fov };
  }
  // fallback
  return poseFor("overview");
}
function applyPose(pose) {
  camera.fov = pose.fov; camera.updateProjectionMatrix();
  camera.position.copy(pose.pos);
  orbit.target.copy(pose.target);
  orbit.update();
  if (siege) siege.resize(innerHeight, renderer.getPixelRatio(), camera.fov);
}
function setView(name, { instant = true, byUser = false } = {}) {
  if (!VIEWS.includes(name)) name = "overview";
  viewName = name;
  const pose = poseFor(name);
  if (instant) {
    camTween = null;
    applyPose(pose);
  } else {
    camTween = {
      t: 0, dur: 1.35, fromPos: camera.position.clone(), fromTarget: orbit.target.clone(),
      toPos: pose.pos, toTarget: pose.target, fromFov: camera.fov, toFov: pose.fov,
    };
  }
  if (viewLbl) viewLbl.textContent = VIEW_LABEL[name] || name;
  document.body.classList.toggle("compact", name !== "overview");
  updateTilt();
  if (guiState) guiState.view = name;
  if (guiCtrl) guiCtrl.updateDisplay?.();
  return name;
}

// ---- auto-rotate -------------------------------------------------------------------------
function setAutoRotate(v, resume = false) {
  autoRotating = !!v;
  if (!autoRotating) camTween = camTween; // tween may finish; no orbit spin while false
  if (autoRotating) orbit.autoRotate = !camTween;
  else orbit.autoRotate = false;
  if (guiState) guiState.autoRotate = autoRotating;
  if (guiCtrl) guiCtrl.updateDisplay?.();
}
orbit.autoRotate = autoRotating;
orbit.autoRotateSpeed = 0.42;
orbit.addEventListener("start", () => {
  camTween = null;
  if (autoRotating) {
    autoRotating = false; orbit.autoRotate = false;
    if (guiState) guiState.autoRotate = false;
    if (guiCtrl) guiCtrl.updateDisplay?.();
  }
});

// ---- UI ----------------------------------------------------------------------------------
let guiState = null, guiCtrl = null;
const TAG_ADJ = ["walled", "river", "market", "stone", "lantern-lit", "crooked", "old", "busy", "quiet", "timbered"];
const TAG_NOUN = ["market town", "borough", "burgh", "harbour town", "county town", "free town"];
function refreshHeader() {
  if (!plan || !world) return;
  const rng = new Rng(`${plan.seed}:tag`);
  nameEl.textContent = plan.name;
  nameEl.classList.toggle("long", plan.name.length > 15);
  seedVal.textContent = plan.seed;
  const bank = plan.side > 0 ? "east" : "west";
  tagEl.textContent = `A ${rng.pick(TAG_ADJ)} ${rng.pick(TAG_NOUN)} on the ${bank} bank, cut clean from the earth.`;
  factsEl.textContent = `${world.stats.houses} houses · ${world.stats.trees} trees · ${plan.towers.length + 4} towers`;
  document.title = `${plan.name} — medieval city diorama (seed ${plan.seed})`;
}
function updateSiegeUI(stats) {
  if (!stats || !siegeText) return;
  if (siegeLine) {
    siegeLine.classList.toggle("ruined", stats.destroyed > 0);
    siegeLine.classList.toggle("hot", stats.destroyed === 0 && stats.shots > 0);
  }
  if (stats.total > 0 && stats.destroyed >= stats.total) siegeText.textContent = "The town lies in ruins — press R or Repair to rebuild it";
  else if (stats.shots === 0) siegeText.textContent = "Catapult ready — click the town to fire";
  else siegeText.textContent = `${stats.shots} shot${stats.shots === 1 ? "" : "s"} · ${stats.destroyed} of ${stats.total} structures ruined`;
  if (btnRepair) btnRepair.disabled = stats.destroyed === 0;
}
function repairCity() {
  if (!siege) return false;
  siege.repair();
  updateSiegeUI(siege.getState());
  return true;
}
function updateNightUI() {
  if (!btnNight) return;
  btnNight.classList.toggle("is-night", targetNight);
  btnNight.setAttribute("aria-pressed", String(targetNight));
  nightIco.textContent = targetNight ? "☀" : "☾";
  nightLbl.textContent = targetNight ? "Day" : "Night";
  btnNight.title = targetNight ? "Switch to day (N)" : "Switch to night (N)";
}
function syncURL() {
  const q = new URLSearchParams();
  q.set("seed", currentSeed);
  if (targetNight && Math.abs(nightMix - 1) < 0.05) q.set("night", "1");
  try { history.replaceState(null, "", `${location.pathname}?${q.toString()}${location.hash}`); } catch { /* file:// */ }
}
function showCurtain(title) {
  document.body.classList.remove("ready");
  if (curtainTitle) curtainTitle.textContent = title;
  if (curtain) curtain.setAttribute("aria-hidden", "false");
}
function hideCurtain() {
  document.body.classList.add("ready");
  if (curtain) curtain.setAttribute("aria-hidden", "true");
}

$("btn-new")?.addEventListener("click", () => newCity());
btnNight?.addEventListener("click", () => setNight(!targetNight));
$("btn-view")?.addEventListener("click", () => {
  const i = VIEWS.indexOf(viewName);
  setView(VIEWS[(i + 1) % VIEWS.length], { instant: false, byUser: true });
});
btnRepair?.addEventListener("click", () => repairCity());
btnSettings?.addEventListener("click", () => {
  const open = !btnSettings.getAttribute("aria-expanded") || btnSettings.getAttribute("aria-expanded") === "false" ? true : false;
  if (open) { lab.gui.show(); btnSettings.setAttribute("aria-expanded", "true"); }
  else { lab.gui.hide(); btnSettings.setAttribute("aria-expanded", "false"); }
});
window.addEventListener("keydown", (e) => {
  if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if (k === "n") { setNight(!targetNight); e.preventDefault(); }
  else if (k === "c") { newCity(); e.preventDefault(); }
  else if (k === "v") { const i = VIEWS.indexOf(viewName); setView(VIEWS[(i + 1) % VIEWS.length], { instant: false, byUser: true }); e.preventDefault(); }
  else if (k === "g") { btnSettings?.click(); e.preventDefault(); }
  else if (k === "r") { repairCity(); e.preventDefault(); }
  else if (k >= "1" && k <= "6") { setView(VIEWS[+k - 1], { instant: false, byUser: true }); e.preventDefault(); }
});

// ---- building / rebuilding ---------------------------------------------------------------
function disposeCity() {
  if (siege) { siege.dispose?.(); siege = null; }
  if (life) { life.dispose?.(); life = null; }
  if (world) {
    scene.remove(world.group);
    world.group.traverse((o) => {
      if (o.isMesh || o.isPoints || o.isLine) {
        o.geometry?.dispose?.();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) m.dispose?.();
      }
    });
    for (const f of world.heraldry?.flags || []) f.texture?.dispose?.();
    world = null; plan = null;
  }
  if (entityState) {
    entityState.texture?.dispose?.();
    entityState.depthMat?.dispose?.();
    entityState = null;
  }
}

async function createCity(seed, { resetView = true } = {}) {
  const token = ++cityToken;
  seed = cleanSeed(seed);
  showCurtain("Raising the town");
  // let the curtain paint before the synchronous generation pass
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (token !== cityToken) return;
  disposeCity();
  currentSeed = seed;
  plan = generateLayout(seed);
  entityState = createEntityState();
  world = buildWorld(plan, textures, entityState);
  scene.add(world.group);
  if (curtainTitle) curtainTitle.textContent = plan.name;
  life = createLife({ plan, world, scene, pixelHeight: innerHeight, pixelRatio: renderer.getPixelRatio(), fov: camera.fov });
  life.setNightMix(nightMix);
  siege = createSiege({ plan, world, camera, renderer, entityState, onStats: updateSiegeUI });
  refreshHeader();
  if (resetView) setView("overview", { instant: true });
  applyTime(nightMix);
  syncURL();
  updateNightUI();
  // fade the curtain on the next frame so the first city frame is already drawn behind it
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (token === cityToken) hideCurtain();
}

async function newCity() {
  let s = randomSeed();
  for (let i = 0; i < 4 && s === currentSeed; i++) s = randomSeed();
  await createCity(s, { resetView: true });
  return currentSeed;
}

// ---- GUI controls ------------------------------------------------------------------------
{
  const fTown = lab.gui.addFolder("Town");
  fTown.add({ newCity: () => newCity() }, "newCity").name("New city  (C)");
  fTown.add({ repair: () => repairCity() }, "repair").name("Repair town  (R)");
  fTown.add({ night: () => setNight(!targetNight) }, "night").name("Day / night  (N)");
  guiState = { autoRotate: autoRotating, view: viewName };
  guiCtrl = fTown.add(guiState, "autoRotate").name("Auto-rotate").onChange((v) => { autoRotating = v; orbit.autoRotate = v && !camTween; });
  fTown.add(guiState, "view", VIEWS).name("View").onChange((v) => setView(v, { instant: false, byUser: true }));
  const fLens = lab.gui.addFolder("Lens");
  fLens.add({ tilt: tiltUser }, "tilt", 0, 1.5, 0.05).name("tilt-shift").onChange((v) => { tiltUser = v; updateTilt(); });
}

// ---- resize ------------------------------------------------------------------------------
window.addEventListener("resize", () => {
  if (life) life.resize(innerHeight, renderer.getPixelRatio());
  if (siege) siege.resize(innerHeight, renderer.getPixelRatio(), camera.fov);
  const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
  tilt.setSize(sz.x, sz.y);
});

// ---- expose for the headless checks ------------------------------------------------------
function state() {
  return {
    seed: currentSeed, name: plan?.name, night: targetNight, nightMix: +nightMix.toFixed(2), autoRotate: autoRotating,
    view: viewName, quality, pixelRatio: renderer.getPixelRatio(), fps: lab.fps.value,
    houses: world?.stats.houses, fields: world?.stats.fields, trees: world?.stats.trees, bridges: plan?.bridges.length,
    towers: plan ? plan.towers.length + 4 : 0, flags: world?.flags.length, torches: plan?.torches.length,
    pointLights: life?.lights.length, emitters: world?.smoke.length,
    triangles: world?.stats.triangles, calls: renderer.info.render.calls,
    destructible: world?.stats.entities ?? 0, destroyed: siege?.getState().destroyed ?? 0, shots: siege?.getState().shots ?? 0,
    siege: siege?.getState() ?? null,
  };
}
const api = {
  setSeed: async (seed) => { await createCity(seed, { resetView: true }); return state(); },
  newCity: async () => { await newCity(); return state(); },
  setNight: (v, instant = true) => { setNight(!!v, instant); return state(); },
  toggleNight: () => { setNight(!targetNight, true); return state(); },
  setAutoRotate: (v) => { setAutoRotate(!!v); return autoRotating; },
  setView: (name, instant = true, byUser = true) => { setView(name, { instant, byUser }); return state(); },
  prepare: (view = "overview", night = null, seed = null) => {
    if (seed != null) { currentSeed = cleanSeed(seed); }
    if (night != null) { targetNight = !!night; nightMix = targetNight ? 1 : 0; }
    autoRotating = false; orbit.autoRotate = false; if (guiState) guiState.autoRotate = false;
    if (night != null) updateNightUI();
    setView(view, { instant: true });
    applyTime(nightMix);
    syncURL();
    if (hintline) hintline.classList.add("fade");
    return state();
  },
  views: VIEWS,
  setTilt: (v) => { tiltUser = +v; updateTilt(); return tiltUser; },
  fireAt: (x, z) => (siege ? siege.fireAt(+x, +z) : false),
  fireAtScreen: (fx, fy) => (siege ? siege.fireAtScreen(+fx, +fy) : false),
  repair: () => { repairCity(); return state(); },
  siegeState: () => (siege ? siege.getState() : null),
  siegeEntities: () => (siege ? siege.entityInfo() : []),
  worldPointAt: (fx, fy) => (siege ? siege.worldPointAt(+fx, +fy) : null),
  planInfo: () => plan ? {
    debug: plan.debug, roads: plan.roads.map((r) => ({ kind: r.kind, width: r.width, len: +r.path.len.toFixed(2), pts: r.pts.length, bridge: !!r.bridge, gate: r.gate || null, id: r.id })),
    houses: plan.houses.map((h) => ({ x: +h.x.toFixed(2), z: +h.z.toFixed(2), by: h.by, w: +h.w.toFixed(2) })),
    fields: plan.fields.map((f) => ({ crop: f.crop, a0: +f.a0.toFixed(2), a1: +f.a1.toFixed(2), r0: +f.r0.toFixed(2), r1: +f.r1.toFixed(2) })),
    keep: plan.kc, cath: plan.cc, market: plan.mc, side: plan.side,
  } : null,
};
lab.expose({ state, api });
// keep the const object alive for minifiers
void state; void api;

// ---- main loop ---------------------------------------------------------------------------
const _focus = new THREE.Vector3(), _shake = new THREE.Vector3();
renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  renderer.info.reset();
  const dt = lab.step();
  const t = clock.elapsedTime;
  // ease day/night
  const target = targetNight ? 1 : 0;
  if (Math.abs(nightMix - target) > 0.0005) {
    nightMix += (target - nightMix) * Math.min(1, dt * 2.5);
    if (Math.abs(nightMix - target) < 0.001) nightMix = target;
    applyTime(nightMix);
    if (nightMix === target) syncURL();
  }
  // camera tween
  if (camTween) {
    camTween.t += dt / camTween.dur;
    const e = camTween.t >= 1 ? 1 : 1 - Math.pow(1 - camTween.t, 3);
    camera.position.lerpVectors(camTween.fromPos, camTween.toPos, e);
    orbit.target.lerpVectors(camTween.fromTarget, camTween.toTarget, e);
    camera.fov = THREE.MathUtils.lerp(camTween.fromFov, camTween.toFov, e);
    camera.updateProjectionMatrix();
    if (camTween.t >= 1) camTween = null;
  }
  orbit.autoRotate = autoRotating && !camTween;
  orbit.update(dt);
  if (life) life.update(dt, t);
  if (siege) siege.update(dt, t);
  // keep the tilt-shift focus on the orbit target's screen height
  if (tilt.enabled) {
    _focus.copy(orbit.target).project(camera);
    tilt.uniforms.uFocus.value += (THREE.MathUtils.clamp(0.5 + _focus.y * 0.45, 0.28, 0.72) - tilt.uniforms.uFocus.value) * 0.08;
  }
  // camera shake is applied only for the render, then removed so orbit controls stay clean
  if (siege) { siege.getShakeOffset(_shake); camera.position.add(_shake); }
  lab.render();
  if (siege) camera.position.sub(_shake);
  lab.tickFps(dt);
});

// ---- go ----------------------------------------------------------------------------------
if (hintline) setTimeout(() => hintline.classList.add("fade"), 11000);
createCity(currentSeed, { resetView: true }).catch((err) => {
  console.error(err);
  if (curtainTitle) curtainTitle.textContent = "The town could not be raised — see console";
});
