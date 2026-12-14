// Small life for the diorama: chimney smoke, waterfall mist, walkers and carts on the street graph,
// circling birds, turning windmill sails, waving banners, water shaders, fireflies and the night's
// warm point lights.
import * as THREE from "three";
import { Rng } from "./rng.js";
import {
  Kit, makeFrame, mulFrame, addBox, addCyl, addCone, addBlob, C,
} from "./geo.js";

const TAU = Math.PI * 2;

// ---- soft point sprites (smoke, mist) ---------------------------------------------------------
const PUFF_VERT = /* glsl */`
attribute float aSize;
attribute float aAlpha;
uniform float uPix;
varying float vAlpha;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uPix / max(0.2, -mv.z), 1.0, 220.0);
  gl_Position = projectionMatrix * mv;
  vAlpha = aAlpha;
}`;
const PUFF_FRAG = /* glsl */`
uniform vec3 uColor;
varying float vAlpha;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  float a = smoothstep(0.5, 0.08, d);
  a *= 0.72 + 0.28 * sin(q.x * 11.0 + q.y * 7.0);
  if (a * vAlpha < 0.004) discard;
  gl_FragColor = vec4(uColor, a * vAlpha);
}`;

function makePuffSystem(group, count, color) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), size = new Float32Array(count), alpha = new Float32Array(count);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color.clone() }, uPix: { value: 800 } },
    vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG, transparent: true, depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false; pts.renderOrder = 5;
  group.add(pts);
  return { pts, geo, mat, pos, size, alpha };
}

function makeGlowTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,236,190,0.9)");
  g.addColorStop(0.6, "rgba(255,200,110,0.25)"); g.addColorStop(1, "rgba(255,190,90,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---- walkers and carts -----------------------------------------------------------------------
const TUNICS = ["#8e3f33", "#3e5f7a", "#5c7a4b", "#b0803e", "#7b4f6a", "#a85a36", "#4a7a76", "#c9b48a", "#6b5a48", "#9c4a52"];
const LEGS = ["#3d3027", "#4b3a2d", "#2f2a26", "#574538"];
const SKINS = ["#d9ad8a", "#c79573", "#e3bea0", "#b98768", "#d0a17f"];
const HATS = ["#4d3b2b", "#7a3a30", "#3f5060", "#5f6845", "#8a6b45", "#6b4d63"];

function makeWalker(rng, personMat) {
  const kit = new Kit();
  const tunic = C(rng.pick(TUNICS)).offsetHSL(0, rng.range(-0.04, 0.04), rng.range(-0.03, 0.03));
  const legs = C(rng.pick(LEGS)), skin = C(rng.pick(SKINS)), hat = C(rng.pick(HATS));
  // legs
  addBox(kit, "p", 0.05, 0.125, 0.055, -0.042, 0.063, 0, 0, legs);
  addBox(kit, "p", 0.05, 0.125, 0.055, 0.042, 0.063, 0.01, 0, legs);
  // body: a little robe
  addCyl(kit, "p", 0.078, 0.108, 0.215, 7, 0, 0.215, 0, tunic);
  addCyl(kit, "p", 0.103, 0.108, 0.03, 8, 0, 0.205, 0, tunic.clone().multiplyScalar(0.6));
  addBlob(kit, "p", 0.088, 1, 0, 0.325, 0, 1.0, 0.72, 0.86, tunic);
  // arms
  for (const s of [-1, 1]) addBox(kit, "p", 0.042, 0.145, 0.05, s * 0.105, 0.26, 0.01, 0, s * -0.16, tunic.clone().multiplyScalar(0.92), { rz: s * 0.2 });
  // head and hat / hood
  addBlob(kit, "p", 0.07, 1, 0, 0.4, 0.006, 0.98, 1.0, 0.95, skin);
  if (rng.chance(0.3)) {
    addCone(kit, "p", 0.088, 0.16, 7, 0, 0.47, 0, hat);
  } else {
    addCyl(kit, "p", 0.092, 0.11, 0.02, 8, 0, 0.447, 0, hat);
    addBlob(kit, "p", 0.075, 1, 0, 0.48, 0, 1.0, 0.62, 1.0, hat);
  }
  if (rng.chance(0.36)) addBlob(kit, "p", 0.055, 1, 0.125, 0.235, 0.055, 1.0, 0.85, 1.0, C(rng.pick(["#b58a4f", "#8f6a3e", "#c9a45f"])));
  const holder = new THREE.Group();
  kit.build({ p: personMat }, holder);
  return holder.children[0];
}

function makeCart(rng, personMat, cargoType) {
  const kit = new Kit();
  const wood = C(rng.pick(["#75553a", "#85613f", "#64482f"])), dark = new THREE.Color("#3b2d22");
  const horse = C(rng.pick(["#7b4b2f", "#8d7d6e", "#4b372a", "#b3aa9a", "#5d4636", "#6f5140"])).clone();
  const horseDark = horse.clone().multiplyScalar(0.55);
  const brass = new THREE.Color("#c7a04b"), cloth = C(rng.pick(["#8e3f33", "#3e5f7a", "#b0803e", "#5c7a4b"]));
  // cart bed
  addBox(kit, "p", 0.33, 0.06, 0.44, 0, 0.255, -0.1, 0, wood);
  for (const s of [-1, 1]) {
    addBox(kit, "p", 0.035, 0.11, 0.44, s * 0.165, 0.33, -0.1, 0, wood.clone().offsetHSL(0, 0, 0.04));
    addBox(kit, "p", 0.03, 0.03, 0.38, s * 0.115, 0.29, 0.24, 0, dark);
  }
  addBox(kit, "p", 0.33, 0.1, 0.035, 0, 0.32, 0.115, 0, wood);
  addBox(kit, "p", 0.33, 0.11, 0.035, 0, 0.33, -0.315, 0, wood);
  // wheels (axis along X)
  for (const s of [-1, 1]) {
    addCyl(kit, "p", 0.12, 0.12, 0.04, 12, s * 0.2, 0.12, -0.1, dark, { rz: Math.PI / 2 });
    addCyl(kit, "p", 0.075, 0.075, 0.052, 10, s * 0.2, 0.12, -0.1, wood, { rz: Math.PI / 2 });
    addCyl(kit, "p", 0.035, 0.035, 0.065, 8, s * 0.2, 0.12, -0.1, brass, { rz: Math.PI / 2 });
  }
  // cargo
  if (cargoType === 0) {
    for (let k = 0; k < 4; k++) addBlob(kit, "p", 0.115, 1, (k - 1.5) * 0.07, 0.36 + Math.sin(k * 1.7) * 0.03, -0.12 + Math.sin(k * 2.1) * 0.11, 1.05, 0.85, 1.05, new THREE.Color(k % 2 ? "#dab35c" : "#cfa44e"));
  } else if (cargoType === 1) {
    for (const [bx, bz] of [[-0.065, -0.18], [0.075, -0.15], [0, -0.02]]) addCyl(kit, "p", 0.075, 0.085, 0.22, 8, bx, 0.39, bz, new THREE.Color("#7f5c3d"));
  } else {
    for (const [bx, bz, s] of [[-0.06, -0.16, 1], [0.075, -0.14, 0.9], [0, -0.01, 1.05]]) addBlob(kit, "p", 0.095, 1, bx, 0.36, bz, 1.0, 1.1, 0.95, new THREE.Color("#c8b083"));
  }
  // horse, facing +Z
  const hz = 0.5;
  addBlob(kit, "p", 0.135, 1, 0, 0.42, hz, 0.82, 0.86, 1.5, horse);
  addBlob(kit, "p", 0.085, 1, 0, 0.58, hz + 0.17, 0.8, 1.55, 0.85, horse);
  addBlob(kit, "p", 0.085, 1, 0, 0.69, hz + 0.25, 0.76, 0.78, 1.25, horse);
  addBlob(kit, "p", 0.06, 1, 0, 0.665, hz + 0.33, 0.72, 0.7, 0.95, horse.clone().multiplyScalar(0.86));
  for (const s of [-1, 1]) addCone(kit, "p", 0.03, 0.07, 5, s * 0.05, 0.76, hz + 0.2, horseDark, {});
  for (const s of [-1, 1]) for (const zz of [hz - 0.12, hz + 0.12]) addBox(kit, "p", 0.042, 0.28, 0.048, s * 0.072, 0.14, zz, 0, horseDark);
  addBox(kit, "p", 0.045, 0.3, 0.045, 0, 0.57, hz + 0.1, 0, horseDark, { rx: 0.35 });
  addBlob(kit, "p", 0.035, 1, 0, 0.4, hz - 0.25, 0.8, 1.5, 0.8, horseDark);
  // harness and saddle blanket
  addBox(kit, "p", 0.285, 0.045, 0.06, 0, 0.535, hz + 0.11, 0, cloth, { rx: 0.35 });
  addBox(kit, "p", 0.29, 0.04, 0.15, 0, 0.52, hz - 0.02, 0, cloth);
  // a little driver walking beside or sitting at the front
  addCyl(kit, "p", 0.07, 0.1, 0.2, 7, 0, 0.39, -0.03, C(rng.pick(TUNICS)));
  addBlob(kit, "p", 0.065, 1, 0, 0.56, -0.03, 1, 1, 0.95, C(rng.pick(SKINS)));
  addCyl(kit, "p", 0.085, 0.105, 0.02, 8, 0, 0.61, -0.03, C(rng.pick(HATS)));
  addBlob(kit, "p", 0.07, 1, 0, 0.64, -0.03, 1, 0.6, 1, C(rng.pick(HATS)));
  const holder = new THREE.Group();
  kit.build({ p: personMat }, holder);
  return holder.children[0];
}

// ---- life system -----------------------------------------------------------------------------
export function createLife({ plan, world, scene, pixelHeight = 600, pixelRatio = 1, fov = 36 }) {
  const group = world.group;
  const rng = new Rng(`${plan.seed}:life`);
  const disposables = [];

  // ---------- smoke ----------
  const PER = 6, emitters = world.smoke;
  const smokeCount = Math.max(1, emitters.length * PER);
  const smokeColorDay = new THREE.Color("#d8d0c4"), smokeColorNight = new THREE.Color("#3e4654");
  const smokeSys = makePuffSystem(group, smokeCount, smokeColorDay);
  const smokeParts = [];
  for (let i = 0; i < emitters.length; i++) for (let k = 0; k < PER; k++) {
    smokeParts.push({ e: emitters[i], age: rng.range(0, 4.2), life: rng.range(3.0, 4.8), ox: rng.range(-0.05, 0.05), oz: rng.range(-0.05, 0.05), ph: rng.range(0, TAU), wob: rng.range(0.5, 1.2) });
  }
  // ---------- waterfall mist ----------
  const MIST = 26;
  const mistSys = makePuffSystem(group, MIST, new THREE.Color("#e8eee9"));
  const mistParts = [];
  const fb = world.waterfallBottom;
  for (let i = 0; i < MIST; i++) mistParts.push({ age: rng.range(0, 2.0), life: rng.range(1.3, 2.3), ox: rng.range(-0.8, 0.8), oz: rng.range(-0.8, 0.8), up: rng.range(0.06, 0.4), drift: rng.range(0, 0.35), ph: rng.range(0, TAU) });

  // ---------- banners, water, sails ----------
  // (updated from uTime uniforms)

  // ---------- birds ----------
  const BIRDS = 15;
  const wingGeo = new THREE.BufferGeometry();
  // forward +Z, wing extends +X with a swept-back tip
  wingGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.14, 0.46, 0.045, -0.02, 0.08, 0, -0.1], 3));
  wingGeo.computeVertexNormals();
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x1f1a17, side: THREE.DoubleSide });
  const wingR = new THREE.InstancedMesh(wingGeo, birdMat, BIRDS), wingL = new THREE.InstancedMesh(wingGeo, birdMat, BIRDS);
  wingR.frustumCulled = false; wingL.frustumCulled = false;
  group.add(wingR, wingL);
  const flocks = [
    { cx: 0.6, cz: 0.4, cy: 6.9, rx: 4.8, rz: 3.6, speed: 0.27 },
    { cx: -2.2, cz: -1.8, cy: 8.1, rx: 3.6, rz: 3.0, speed: -0.22 },
    { cx: 1.8, cz: 2.2, cy: 9.0, rx: 5.8, rz: 4.2, speed: 0.18 },
  ];
  const birds = [];
  for (let i = 0; i < BIRDS; i++) {
    const fl = flocks[i % flocks.length];
    birds.push({ fl, th0: rng.range(0, TAU), r: rng.range(0.72, 1.06), h: rng.range(-0.7, 0.7), flap: rng.range(8.5, 12.5), ph: rng.range(0, TAU), s: rng.range(0.95, 1.3) });
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  const _mR = new THREE.Matrix4();

  // ---------- walkers & carts ----------
  const personMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
  disposables.push(personMat);
  const routes = [];
  for (const r of plan.roads) if (r.kind === "main") routes.push({ path: r.path, closed: false, width: r.width, kind: "main", margin: 0.38 });
  routes.push({ path: plan.ringRoad.path, closed: true, width: plan.ringRoad.width, kind: "ring" });
  {
    const pts = [];
    for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; pts.push({ x: plan.mc.x + Math.cos(a) * 0.93, z: plan.mc.z + Math.sin(a) * 0.7 }); }
    const path = new (plan.ringRoad.path.constructor)(pts, { closed: true });
    routes.push({ path, closed: true, width: 0.85, kind: "plaza" });
  }
  const cathRoad = plan.roads.find((r) => r.id === "cath");
  if (cathRoad) routes.push({ path: cathRoad.path, closed: false, width: cathRoad.width, kind: "lane", margin: 0.3 });
  const rampRoad = plan.roads.find((r) => r.kind === "ramp");
  if (rampRoad) routes.push({ path: rampRoad.path, closed: false, width: rampRoad.width, kind: "ramp", margin: 0.25 });

  function bridgeLift(x, z) {
    for (const b of plan.bridges) {
      const dx = x - b.center.x, dz = z - b.center.z;
      const al = dx * b.dir.x + dz * b.dir.z, pe = dx * b.perp.x + dz * b.perp.z;
      if (Math.abs(al) < b.halfLen + 0.02 && Math.abs(pe) < b.width / 2 + 0.06) return 0.108;
    }
    return 0;
  }
  const walkers = [];
  const mainRoutes = routes.filter((r) => r.kind === "main");
  const pickRoute = (kind) => routes.filter((r) => r.kind === kind);
  const specs = [];
  for (let k = 0; k < 2; k++) for (const r of mainRoutes) specs.push({ route: r });
  for (let k = 0; k < 4; k++) specs.push({ route: pickRoute("ring")[0] });
  for (let k = 0; k < 5; k++) specs.push({ route: pickRoute("plaza")[0] });
  if (pickRoute("lane").length) for (let k = 0; k < 2; k++) specs.push({ route: pickRoute("lane")[0] });
  if (pickRoute("ramp").length) for (let k = 0; k < 2; k++) specs.push({ route: pickRoute("ramp")[0] });
  specs.forEach((sp, i) => {
    const wrng = new Rng(`${plan.seed}:walker:${i}`);
    const mesh = makeWalker(wrng, personMat);
    mesh.scale.setScalar(wrng.range(0.88, 1.02));
    const r = sp.route, L = r.path.len;
    const margin = r.margin ?? 0.32;
    walkers.push({
      mesh, route: r, s: r.closed ? wrng.range(0, L) : wrng.range(margin, L - margin), dir: wrng.sign(),
      speed: wrng.range(0.22, 0.4) * (r.kind === "ring" || r.kind === "plaza" ? 0.85 : 1), phase: wrng.range(0, TAU), margin,
    });
    group.add(mesh);
  });

  const carts = [];
  {
    const crng = new Rng(`${plan.seed}:carts`);
    const count = Math.min(3, mainRoutes.length); // carts on the gate roads
    for (let i = 0; i < count; i++) {
      const mesh = makeCart(crng, personMat, i % 3);
      const r = mainRoutes[i], L = r.path.len;
      const cart = { mesh, route: r, s: crng.range(0.9, Math.max(1.0, L - 0.9)), dir: i % 2 ? -1 : 1, speed: crng.range(0.26, 0.34), phase: crng.range(0, TAU) };
      carts.push(cart);
      group.add(mesh);
    }
  }

  // ---------- fireflies / drifting dust ----------
  const dustGeo = new THREE.BufferGeometry();
  const dn = 90, dpos = new Float32Array(dn * 3);
  const drng = new Rng(`${plan.seed}:fireflies`);
  for (let i = 0; i < dn; i++) {
    const a = drng.range(0, TAU), r = drng.range(1.5, 13.5);
    dpos[i * 3] = Math.cos(a) * r; dpos[i * 3 + 1] = drng.range(0.35, 3.2); dpos[i * 3 + 2] = Math.sin(a) * r;
  }
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dpos, 3));
  const dustMat = new THREE.PointsMaterial({ map: makeGlowTexture(), color: 0xffd48a, size: 0.13, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false; dust.renderOrder = 6;
  group.add(dust); disposables.push(dustMat, dustMat.map);

  // ---------- warm night lights at selected torches ----------
  const byKind = {};
  for (const t of world.torches) (byKind[t.kind] ||= []).push(t);
  const wanted = [];
  if (byKind.market) { wanted.push([byKind.market[0], 2.7, 4.4], [byKind.market[2], 2.7, 4.4]); }
  if (byKind.gate) { wanted.push([byKind.gate[0], 4.4, 4.8], [byKind.gate[byKind.gate.length - 2] || byKind.gate[0], 4.2, 4.5]); }
  if (byKind.keep) wanted.push([byKind.keep[0], 5.2, 5.0]);
  if (byKind.cath) wanted.push([byKind.cath[0], 4.8, 5.0]);
  if (byKind.bridge) wanted.push([byKind.bridge[0], 3.8, 4.2]);
  if (byKind.mill) wanted.push([byKind.mill[0], 3.8, 4.0]);
  const lights = [];
  wanted.slice(0, 8).forEach(([t, intensity, dist], i) => {
    const l = new THREE.PointLight(0xff9a4e, 0, dist, 1.8);
    l.position.set(t.x, t.y + 0.28, t.z);
    group.add(l);
    lights.push({ light: l, target: intensity, phase: i * 1.7 + 0.3, dist });
  });

  // ---------- pixel scale for point sprites ----------
  let pixHeight = pixelHeight * pixelRatio;
  const updatePix = () => {
    const uPix = (pixHeight * 0.5) / Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
    smokeSys.mat.uniforms.uPix.value = uPix; mistSys.mat.uniforms.uPix.value = uPix;
  };
  updatePix();

  let nightMix = 0;

  function update(dt, t) {
    const w = world;
    // shaders
    w.water.waterMat.uniforms.uTime.value = t;
    w.water.fallMat.uniforms.uTime.value = t;
    for (const f of w.flags) f.mat.uniforms.uTime.value = t;
    w.sails.children[0].rotation.z = -t * 0.55;
    // sails in shadow.
    w.sails.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

    // smoke
    for (let i = 0; i < smokeParts.length; i++) {
      const p = smokeParts[i];
      if (p.e.dead) { smokeSys.alpha[i] = 0; smokeSys.size[i] = 0.0001; continue; }
      p.age += dt;
      if (p.age > p.life) { p.age = p.age % p.life; p.ph += 1.3; p.ox = rng.range(-0.045, 0.045); p.oz = rng.range(-0.045, 0.045); p.life = rng.range(3.0, 4.8); }
      const f = p.age / p.life, e = p.e, sc = e.scale ?? 1;
      const wx = w.wind.x, wz = w.wind.z;
      const rise = Math.pow(f, 0.72) * 1.65 * sc;
      const drift = (0.12 + f * 1.75) * sc;
      smokeSys.pos[i * 3] = e.pos.x + p.ox + wx * drift + Math.sin(t * 0.8 + p.ph) * 0.16 * f * p.wob;
      smokeSys.pos[i * 3 + 1] = e.pos.y + 0.04 + rise;
      smokeSys.pos[i * 3 + 2] = e.pos.z + p.oz + wz * drift + Math.cos(t * 0.7 + p.ph) * 0.14 * f * p.wob;
      const sz = (0.075 + f * 0.46) * sc * (1 + 0.15 * Math.sin(p.ph * 3));
      smokeSys.size[i] = sz;
      const fadeIn = Math.min(1, f / 0.1), fadeOut = Math.pow(1 - f, 1.35);
      smokeSys.alpha[i] = fadeIn * fadeOut * 0.46 * (1 - 0.25 * nightMix);
    }
    smokeSys.geo.attributes.position.needsUpdate = true;
    smokeSys.geo.attributes.aSize.needsUpdate = true;
    smokeSys.geo.attributes.aAlpha.needsUpdate = true;
    smokeSys.mat.uniforms.uColor.value.copy(smokeColorDay).lerp(smokeColorNight, nightMix);

    // waterfall mist
    for (let i = 0; i < mistParts.length; i++) {
      const p = mistParts[i]; p.age += dt;
      if (p.age > p.life) { p.age = p.age % p.life; p.ox = rng.range(-0.7, 0.7); p.oz = rng.range(-0.7, 0.7); p.up = rng.range(0.06, 0.4); }
      const f = p.age / p.life, cx = fb.x + p.ox * 0.35, cz = fb.z + p.oz * 0.35;
      mistSys.pos[i * 3] = cx + w.wind.x * f * 0.5 + p.ox * 0.35 * (1 + f) + Math.sin(t * 1.1 + p.ph) * 0.1 * f;
      mistSys.pos[i * 3 + 1] = fb.y - 0.15 + p.up * f - 0.12 * f * f;
      mistSys.pos[i * 3 + 2] = cz + w.wind.z * f * 0.5 + p.oz * 0.35 * (1 + f) + Math.cos(t * 0.9 + p.ph) * 0.1 * f;
      mistSys.size[i] = (0.16 + f * 0.5);
      mistSys.alpha[i] = Math.min(1, f / 0.12) * Math.pow(1 - f, 1.5) * 0.42;
    }
    mistSys.geo.attributes.position.needsUpdate = true;
    mistSys.geo.attributes.aSize.needsUpdate = true;
    mistSys.geo.attributes.aAlpha.needsUpdate = true;
    mistSys.mat.uniforms.uColor.value.setRGB(0.86, 0.9, 0.92).lerp(new THREE.Color("#7f95ad"), nightMix);

    // birds
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i], fl = b.fl;
      const a = b.th0 + t * fl.speed;
      const rx = fl.rx * b.r, rz = fl.rz * b.r;
      const x = fl.cx + Math.cos(a) * rx, z = fl.cz + Math.sin(a) * rz;
      const y = fl.cy + b.h + Math.sin(t * 0.6 + b.ph) * 0.45;
      // tangent for increasing a (if speed negative, direction follows sign of speed)
      const sgn = Math.sign(fl.speed) || 1;
      const dx = -Math.sin(a) * rx * sgn, dz = Math.cos(a) * rz * sgn;
      const yaw = Math.atan2(dx, dz);
      const bank = 0.18 * sgn;
      const flap = Math.sin(t * b.flap + b.ph) * 0.62 + 0.08;
      _p.set(x, y, z); _e.set(0, yaw, bank, "YXZ"); _q.setFromEuler(_e);
      _s.set(b.s, b.s, b.s);
      _m.compose(_p, _q, _s);
      _mR.makeRotationZ(flap); _mR.scale(_s); _mR.premultiply(new THREE.Matrix4().compose(_p, _q, new THREE.Vector3(1, 1, 1)));
      wingR.setMatrixAt(i, _mR);
      _mR.makeRotationZ(-flap); _mR.scale(new THREE.Vector3(-b.s, b.s, b.s)); _mR.premultiply(new THREE.Matrix4().compose(_p, _q, new THREE.Vector3(1, 1, 1)));
      wingL.setMatrixAt(i, _mR);
    }
    wingR.instanceMatrix.needsUpdate = true; wingL.instanceMatrix.needsUpdate = true;

    // walkers
    for (const wk of walkers) {
      const L = wk.route.path.len, r = wk.route;
      if (r.closed) {
        wk.s = (wk.s + wk.speed * dt) % L;
      } else {
        wk.s += wk.dir * wk.speed * dt;
        if (wk.s > L - wk.margin) { wk.s = L - wk.margin; wk.dir = -1; }
        if (wk.s < wk.margin) { wk.s = wk.margin; wk.dir = 1; }
      }
      const p = r.path.at(wk.s);
      const tx = p.tx * (r.closed ? 1 : wk.dir), tz = p.tz * (r.closed ? 1 : wk.dir);
      const bob = Math.abs(Math.sin(t * wk.speed * 15 + wk.phase)) * 0.018;
      const y = plan.heightAt(p.x, p.z) + 0.052 + bridgeLift(p.x, p.z) + bob;
      wk.mesh.position.set(p.x, y, p.z);
      wk.mesh.rotation.y = Math.atan2(tx, tz);
      wk.mesh.rotation.z = Math.sin(t * wk.speed * 7 + wk.phase) * 0.035;
    }
    // carts
    for (const c of carts) {
      const L = c.route.path.len, m = 0.95;
      c.s += c.dir * c.speed * dt;
      if (c.s > L - m) { c.s = L - m; c.dir = -1; }
      if (c.s < m) { c.s = m; c.dir = 1; }
      const p = c.route.path.at(c.s), tx = p.tx * c.dir, tz = p.tz * c.dir;
      const y = plan.heightAt(p.x, p.z) + 0.05 + bridgeLift(p.x, p.z) + Math.sin(t * 5.5 + c.phase) * 0.008;
      c.mesh.position.set(p.x, y, p.z);
      c.mesh.rotation.y = Math.atan2(tx, tz);
      c.mesh.rotation.z = Math.sin(t * 4.2 + c.phase) * 0.02;
    }

    // dust / fireflies
    dustMat.opacity = nightMix * 0.9;
    dust.rotation.y = t * 0.018;
    dust.position.y = Math.sin(t * 0.35) * 0.12;

    // torches
    for (const l of lights) {
      const flick = 0.9 + 0.07 * Math.sin(t * 11 + l.phase) + 0.05 * Math.sin(t * 23.7 + l.phase * 2.1);
      l.light.intensity = l.target * nightMix * flick;
    }
  }

  return {
    update, updatePix,
    setNightMix(m) { nightMix = m; },
    lights, walkers, carts, birds,
    resize(height, ratio) { pixHeight = height * ratio; updatePix(); },
    dispose() { for (const d of disposables) d.dispose?.(); },
  };
}
