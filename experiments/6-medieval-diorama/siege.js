// Siege engine: a click/tap on the town looses a firepot from the catapult standing outside the
// wall. On impact buildings inside the blast lose hit points; a ruined entity is discarded from the
// merged town meshes by its entity id (shader + depth material), while debris, rubble, dust, fire,
// smoke, scorch marks, shockwaves, a flash and camera shake sell the hit. Repair restores it all.
import * as THREE from "three";
import { Rng } from "./rng.js";
import { WORLD } from "./layout.js";
import { Kit, makeFrame, addBox, addCyl, C } from "./geo.js";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
function lerpAngle(a, b, t) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + d * clamp(t, 0, 1); }

const MAX_DEBRIS = 1500;
const MAX_SCORCH = 56;
const MAX_SITES = 22;

// ---- point sprites: dust, smoke, fire, sparks ------------------------------------------------
const P_VERT = /* glsl */`
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
uniform float uPix;
varying float vAlpha;
varying vec3 vColor;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uPix / max(0.2, -mv.z), 1.0, 280.0);
  gl_Position = projectionMatrix * mv;
  vAlpha = aAlpha; vColor = aColor;
}`;
const P_FRAG = /* glsl */`
varying float vAlpha;
varying vec3 vColor;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  float a = smoothstep(0.5, 0.06, d);
  if (vAlpha <= 0.003) discard;
  gl_FragColor = vec4(vColor, a * vAlpha);
}`;

class SpriteField {
  constructor(group, capacity, additive) {
    this.cap = capacity; this.items = [];
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(capacity * 3); this.size = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity); this.col = new Float32Array(capacity * 3);
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uPix: { value: 800 } }, vertexShader: P_VERT, fragmentShader: P_FRAG,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = 7;
    group.add(this.points);
  }
  spawn(p) {
    if (this.items.length >= this.cap) this.items.shift();
    p.age = 0; p.drag ??= 1.2; p.grav ??= 0; p.wind ??= 0; p.fadeIn ??= 0.08; p.pow ??= 1.3; p.grow ??= 0.6;
    this.items.push(p);
  }
  update(dt, wind) {
    const it = this.items; let n = 0;
    for (let i = 0; i < it.length; i++) {
      const p = it[i]; p.age += dt; if (p.age >= p.life) continue;
      p.vy += p.grav * dt;
      const dr = Math.exp(-p.drag * dt); p.vx *= dr; p.vz *= dr;
      p.x += (p.vx + wind.x * p.wind) * dt; p.y += p.vy * dt; p.z += (p.vz + wind.z * p.wind) * dt;
      if (p.y < p.floor) { p.y = p.floor; p.vy = Math.abs(p.vy) * 0.15; }
      it[n] = p;
      const f = p.age / p.life;
      this.pos[n * 3] = p.x; this.pos[n * 3 + 1] = p.y; this.pos[n * 3 + 2] = p.z;
      this.size[n] = lerp(p.s0, p.s1, Math.pow(f, p.grow));
      this.alpha[n] = p.a0 * Math.min(1, f / p.fadeIn) * Math.pow(1 - f, p.pow);
      this.col[n * 3] = p.c[0]; this.col[n * 3 + 1] = p.c[1]; this.col[n * 3 + 2] = p.c[2];
      n++;
    }
    it.length = n;
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true; this.geo.attributes.aColor.needsUpdate = true;
  }
  clear() { this.items.length = 0; this.geo.setDrawRange(0, 0); }
}

export function createSiege({ plan, world, camera, renderer, entityState, onStats = () => {} }) {
  const group = world.group;
  const rng = new Rng(`${plan.seed}:siege`);
  const el = renderer.domElement;
  const entities = world.entities;
  const stateData = entityState.data, stateTex = entityState.texture;
  const flags = world.flags || [];
  const smokeEmitters = world.smoke || [];
  const wind = world.wind || { x: 0.3, z: 0.1 };
  const stats = { shots: 0, destroyed: 0, total: entities.length - 1 };
  const HOME_X = plan.catapult.x, HOME_Z = plan.catapult.z;

  const groundAt = (x, z) => Math.max(plan.heightAt(x, z), WORLD.waterY + 0.025);
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const emitStats = () => onStats({ ...stats, ready: !cat || (cat.phase === "idle" && cat.cooldown <= 0) });
  function computeInitialStats() {
    let n = 0; for (let i = 1; i < entities.length; i++) if (entities[i]) n++;
    stats.total = n;
  }
  computeInitialStats();

  // ============================================================================================
  // catapult throwing arm + firepot projectile
  // ============================================================================================
  const cat = { ...world.catapult, yawCur: world.catapult.yawHome, yawTarget: world.catapult.yawHome, arm: world.catapult.restAngle, phase: "idle", phaseT: 0, phaseDur: 0, cooldown: 0, idleT: 0, target: null, queue: null };
  let armYawGroup, armMesh;
  {
    const k = new Kit();
    const wood = C("#5e432e"), dark = C("#382a20"), iron = C("#2a2724"), rope = C("#c3ae86"), steel = C("#8c8a86");
    addBox(k, "p", 0.105, 1.72, 0.115, 0, 0.68, 0, 0, wood);
    addBox(k, "p", 0.27, 0.3, 0.29, 0, -0.26, 0, 0, dark);            // counterweight box
    addBox(k, "p", 0.31, 0.045, 0.33, 0, -0.09, 0, 0, iron);
    addBox(k, "p", 0.31, 0.045, 0.33, 0, -0.43, 0, 0, iron);
    addBox(k, "p", 0.125, 0.075, 0.135, 0, 0.22, 0, 0, iron);
    addBox(k, "p", 0.125, 0.075, 0.135, 0, 0.78, 0, 0, iron);
    addBox(k, "p", 0.125, 0.075, 0.135, 0, 1.24, 0, 0, iron);
    addBox(k, "p", 0.31, 0.075, 0.29, 0, 1.49, 0.045, 0, dark);        // cup floor
    for (const s of [-1, 1]) {
      addBox(k, "p", 0.055, 0.16, 0.28, s * 0.13, 1.58, 0.045, 0, wood);
      addBox(k, "p", 0.26, 0.16, 0.055, 0, 1.58, 0.045 - s * 0.125, 0, wood);
    }
    addBox(k, "p", 0.3, 0.045, 0.055, 0, 1.66, 0.165, 0, iron);
    // a loose rope wrapped around the beam
    addCyl(k, "p", 0.02, 0.02, 0.42, 5, 0.09, 1.05, 0.02, rope, { rz: 0.3 });
    addCyl(k, "p", 0.02, 0.02, 0.34, 5, -0.09, 0.74, -0.02, rope, { rz: -0.3 });
    const holder = new THREE.Group();
    k.build({ p: world.materials.painted }, holder);
    armMesh = holder.children[0];
    armMesh.castShadow = true;
    armYawGroup = new THREE.Group();
    armYawGroup.position.set(cat.x, cat.y + cat.pivotY, cat.z);
    armYawGroup.rotation.y = cat.yawCur;
    armYawGroup.scale.setScalar(cat.scale ?? 1);
    armYawGroup.add(armMesh);
    group.add(armYawGroup);
  }

  const projectile = new THREE.Group();
  {
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 1), new THREE.MeshStandardMaterial({ color: 0x4b4641, roughness: 0.95 }));
    ball.scale.set(1.0, 0.94, 1.05); ball.castShadow = true;
    const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff8a2a").multiplyScalar(1.9) });
    const fireBand = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.032, 6, 16), glowMat);
    fireBand.rotation.set(1.1, 0.5, 0.2);
    const fireBand2 = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.028, 6, 16), glowMat);
    fireBand2.rotation.set(0.4, 1.95, 0.8);
    projectile.add(ball, fireBand, fireBand2);
    projectile.visible = false;
    group.add(projectile);
  }
  const projectiles = [];
  let trailAcc = 0;

  function cupWorld(yaw, angle) {
    const ly = Math.cos(angle) * cat.armLen, lz = Math.sin(angle) * cat.armLen;
    return new THREE.Vector3(cat.x + Math.sin(yaw) * lz, cat.y + cat.pivotY + ly, cat.z + Math.cos(yaw) * lz);
  }

  // ============================================================================================
  // debris chunks, scorch decals, shockwaves, lights, particles
  // ============================================================================================
  const debrisGeo = new THREE.BoxGeometry(1, 1, 1);
  const debrisMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  const debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS);
  debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  debrisMesh.frustumCulled = false; debrisMesh.castShadow = true; debrisMesh.receiveShadow = true;
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < MAX_DEBRIS; i++) debrisMesh.setColorAt(i, white);
  debrisMesh.count = 0;
  group.add(debrisMesh);
  const chunks = [];
  const _dummy = new THREE.Object3D(), _col = new THREE.Color();

  function addChunk(e, x0, z0, ix, iz, direct, palette) {
    const ang = rng.range(0, TAU), rad = Math.sqrt(rng.next()) * Math.max(0.2, e.r * 0.72);
    const px = clamp(e.x + Math.cos(ang) * rad, x0 - 40, x0 + 40), pz = clamp(e.z + Math.sin(ang) * rad, iz - 40, iz + 40);
    const gy = groundAt(px, pz);
    const beam = rng.chance(0.24);
    const sx = beam ? rng.range(0.08, 0.13) : rng.range(0.13, 0.32);
    const sy = beam ? rng.range(0.3, 0.62) : rng.range(0.08, 0.19);
    const sz = beam ? rng.range(0.08, 0.13) : rng.range(0.12, 0.3);
    const py = gy + rng.range(0.25, Math.max(0.55, e.h * 0.82));
    let dx = px - ix, dz = pz - iz; const dl = Math.hypot(dx, dz) || 1;
    if (dl < 0.05) { dx = Math.cos(ang); dz = Math.sin(ang); }
    const kick = rng.range(1.0, 3.2) * (direct ? 1.2 : 0.9) + (dl < 0.4 ? 2.4 : 0);
    const colHex = palette[Math.floor(rng.next() * palette.length)] || "#b7a58c";
    chunks.push({
      x: px, y: py, z: pz, vx: (dx / dl) * kick + rng.range(-1.3, 1.3), vy: rng.range(2.0, 5.4) * (direct ? 1.1 : 0.9), vz: (dz / dl) * kick + rng.range(-1.3, 1.3),
      rx: rng.range(0, TAU), ry: rng.range(0, TAU), rz: rng.range(0, TAU), wx: rng.range(-6, 6), wy: rng.range(-6, 6), wz: rng.range(-6, 6),
      sx, sy, sz, r: Math.max(sx, sy, sz) * 0.46, settled: false, color: _col.copy(colHex instanceof THREE.Color ? colHex : C(colHex)).clone(),
    });
  }
  function updateChunks(dt) {
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (!c.settled) {
        c.vy -= 10.5 * dt;
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
        c.rx += c.wx * dt; c.ry += c.wy * dt; c.rz += c.wz * dt;
        // keep rubble on the chunk: a piece that reaches the cut edge bounces back in
        if (!plan.insideFoot(c.x, c.z, 0.15)) {
          const th = Math.atan2(c.z, c.x), rr = Math.hypot(c.x, c.z) || 0.001, maxR = plan.footR(th) * 0.95;
          const nx = c.x / rr, nz = c.z / rr;
          c.x = nx * maxR; c.z = nz * maxR;
          const vn = c.vx * nx + c.vz * nz;
          if (vn > 0) { c.vx -= 1.45 * vn * nx; c.vz -= 1.45 * vn * nz; }
        }
        const gy = groundAt(c.x, c.z) + c.r + 0.02;
        if (c.y < gy) {
          c.y = gy;
          if (c.vy < -1.25) { c.vy = -c.vy * 0.3; c.vx *= 0.55; c.vz *= 0.55; c.wx *= 0.55; c.wy *= 0.55; c.wz *= 0.55; }
          else { c.vy = 0; c.vx = 0; c.vz = 0; c.wx = 0; c.wy = 0; c.wz = 0; c.settled = true; c.y = gy - 0.015; }
        }
      }
    }
    while (chunks.length > MAX_DEBRIS) chunks.shift();
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      _dummy.position.set(c.x, c.y, c.z);
      _dummy.rotation.set(c.rx, c.ry, c.rz);
      _dummy.scale.set(c.sx, c.sy, c.sz);
      _dummy.updateMatrix();
      debrisMesh.setMatrixAt(i, _dummy.matrix);
      debrisMesh.setColorAt(i, c.color);
    }
    debrisMesh.count = chunks.length;
    if (debrisMesh.instanceMatrix) debrisMesh.instanceMatrix.needsUpdate = true;
    if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
  }

  const scorchGeo = new THREE.CircleGeometry(1, 20); scorchGeo.rotateX(-Math.PI / 2);
  const scorchMat = new THREE.MeshBasicMaterial({ color: 0x15100c, transparent: true, opacity: 0.46, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const scorchMesh = new THREE.InstancedMesh(scorchGeo, scorchMat, MAX_SCORCH);
  scorchMesh.count = 0; scorchMesh.frustumCulled = false; scorchMesh.renderOrder = 1;
  group.add(scorchMesh);
  let scorchCount = 0;
  function addScorch(x, z, radius) {
    if (scorchCount >= MAX_SCORCH) return;
    const y = groundAt(x, z) + 0.085;
    _dummy.position.set(x, y, z); _dummy.rotation.set(0, rng.range(0, TAU), 0);
    _dummy.scale.set(radius, 1, radius * rng.range(0.82, 1.05));
    _dummy.updateMatrix();
    scorchMesh.setMatrixAt(scorchCount++, _dummy.matrix);
    scorchMesh.count = scorchCount;
    scorchMesh.instanceMatrix.needsUpdate = true;
  }

  const rings = [];
  for (let i = 0; i < 3; i++) {
    const geo = new THREE.RingGeometry(0.55, 0.7, 36); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd192, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(geo, mat); mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 6;
    group.add(mesh); rings.push({ mesh, mat, t: 0, dur: 0.5, radius: 1, active: false });
  }
  function addRing(x, y, z, radius, dur = 0.5) {
    const r = rings.find((q) => !q.active) || rings[0];
    r.active = true; r.t = 0; r.dur = dur; r.radius = radius;
    r.mesh.position.set(x, y, z); r.mesh.visible = true; r.mesh.scale.setScalar(0.3); r.mat.opacity = 0.65;
  }

  const flashes = [];
  for (let i = 0; i < 3; i++) {
    const l = new THREE.PointLight(0xffa050, 0, 11, 1.7); group.add(l);
    flashes.push({ light: l, t: 1, dur: 0.45, peak: 0 });
  }
  function addFlash(x, y, z, peak) {
    const f = flashes.find((q) => q.t >= 1) || flashes[0];
    f.t = 0; f.peak = peak; f.light.position.set(x, y + 0.55, z); f.light.intensity = peak;
  }
  const siteLights = [];
  for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xff7d32, 0, 6.5, 1.8); group.add(l); siteLights.push(l); }

  const dust = new SpriteField(group, 420, false);
  const fire = new SpriteField(group, 280, true);
  const sites = []; // burning ruins

  function spawnDustBurst(x, y, z, count, spread, palette, size = 1) {
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, TAU), rr = Math.sqrt(rng.next()) * spread;
      const c = palette[Math.floor(rng.next() * palette.length)];
      dust.spawn({
        x: x + Math.cos(a) * rr, y: y + rng.range(0.05, 0.55) * size, z: z + Math.sin(a) * rr,
        vx: Math.cos(a) * rng.range(0.25, 1.7) + rng.range(-0.3, 0.3), vy: rng.range(0.35, 1.75),
        vz: Math.sin(a) * rng.range(0.25, 1.7) + rng.range(-0.3, 0.3),
        life: rng.range(1.2, 2.8), s0: rng.range(0.18, 0.34) * size, s1: rng.range(0.65, 1.35) * size, a0: rng.range(0.22, 0.44),
        c, drag: rng.range(0.8, 1.5), grav: 0.08, wind: 0.7, grow: 0.65, pow: 1.35, fadeIn: 0.1, floor: y - 0.1,
      });
    }
  }
  function spawnEmbers(x, y, z, count, power = 1) {
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, TAU), sp = rng.range(0.5, 3.2) * power;
      const hot = rng.next();
      fire.spawn({
        x: x + rng.range(-0.2, 0.2), y: y + rng.range(0.05, 0.5), z: z + rng.range(-0.2, 0.2),
        vx: Math.cos(a) * sp, vy: rng.range(0.8, 3.4) * power, vz: Math.sin(a) * sp,
        life: rng.range(0.35, 0.95), s0: rng.range(0.06, 0.13), s1: rng.range(0.03, 0.07), a0: 0.95,
        c: hot > 0.5 ? [2.4, 0.85, 0.16] : [1.7, 0.4, 0.06], drag: 0.5, grav: -4.5, wind: 0.3, grow: 0.8, pow: 1.1, fadeIn: 0.02,
      });
    }
  }
  function addSite(x, z, scale = 1, life = 16) {
    let px = x + rng.range(-0.22, 0.22) * scale, pz = z + rng.range(-0.22, 0.22) * scale;
    const site = { x: px, z: pz, y: groundAt(px, pz), age: 0, life: life * rng.range(0.85, 1.2), scale, accSmoke: rng.range(0, 0.4), accFire: rng.range(0, 0.15), flick: rng.range(0, TAU) };
    sites.push(site);
    if (sites.length > MAX_SITES) sites.shift();
  }

  function updateEffects(dt, t) {
    updateChunks(dt);
    // burning ruins
    for (let i = sites.length - 1; i >= 0; i--) {
      const s = sites[i]; s.age += dt;
      if (s.age >= s.life) { sites.splice(i, 1); continue; }
      const k = 1 - s.age / s.life;
      s.accSmoke += dt * (2.5 + 2.2 * s.scale) * (0.4 + 0.6 * k);
      while (s.accSmoke >= 1) {
        s.accSmoke -= 1;
        const dark = rng.range(0.1, 0.18) + 0.04 * (1 - k);
        dust.spawn({
          x: s.x + rng.range(-0.16, 0.16) * s.scale, y: s.y + rng.range(0.1, 0.35), z: s.z + rng.range(-0.16, 0.16) * s.scale,
          vx: rng.range(-0.14, 0.14), vy: rng.range(0.75, 1.4) * (0.7 + 0.3 * s.scale), vz: rng.range(-0.14, 0.14),
          life: rng.range(2.8, 4.6) * (0.8 + 0.2 * k), s0: rng.range(0.2, 0.32) * s.scale, s1: rng.range(0.9, 1.6) * s.scale, a0: 0.46 * (0.45 + 0.55 * k),
          c: [dark, dark * 0.94, dark * 0.9], drag: 0.25, grav: 0.12, wind: 1.25, grow: 0.7, pow: 1.35, fadeIn: 0.1,
        });
      }
      if (k > 0.12) {
        s.accFire += dt * (7.5 + 5.5 * s.scale) * k;
        while (s.accFire >= 1) {
          s.accFire -= 1;
          const a = rng.range(0, TAU), rr = Math.sqrt(rng.next()) * 0.26 * s.scale;
          const hot = rng.next();
          fire.spawn({
            x: s.x + Math.cos(a) * rr, y: s.y + rng.range(0.05, 0.2), z: s.z + Math.sin(a) * rr,
            vx: rng.range(-0.22, 0.22), vy: rng.range(0.7, 1.6), vz: rng.range(-0.22, 0.22),
            life: rng.range(0.32, 0.68), s0: rng.range(0.18, 0.34) * s.scale, s1: rng.range(0.07, 0.16) * s.scale, a0: 0.85,
            c: hot > 0.62 ? [2.5, 0.9, 0.18] : hot > 0.25 ? [1.85, 0.42, 0.06] : [1.05, 0.2, 0.03],
            drag: 0.6, grav: 0.9, wind: 0.35, grow: 0.8, pow: 1.05, fadeIn: 0.05,
          });
        }
        if (rng.chance(dt * 3.5 * s.scale)) spawnEmbers(s.x, s.y + 0.25, s.z, 1, 0.7);
      }
    }
    dust.update(dt, wind); fire.update(dt, wind);
    // shockwave rings
    for (const r of rings) {
      if (!r.active) continue;
      r.t += dt / r.dur;
      if (r.t >= 1) { r.active = false; r.mesh.visible = false; continue; }
      const e = easeOut(r.t);
      r.mesh.scale.setScalar(0.35 + e * r.radius);
      r.mat.opacity = 0.62 * (1 - r.t) * (1 - r.t);
    }
    // flashes
    for (const f of flashes) {
      if (f.t >= 1) { f.light.intensity = 0; continue; }
      f.t = Math.min(1, f.t + dt / f.dur);
      f.light.intensity = f.peak * Math.pow(1 - f.t, 2.2);
    }
    // two site lights follow the youngest burning ruins
    const lit = sites.slice().sort((a, b) => a.age - b.age).slice(0, 2);
    for (let i = 0; i < siteLights.length; i++) {
      const s = lit[i], l = siteLights[i];
      if (!s) { l.intensity = 0; continue; }
      const k = 1 - s.age / s.life;
      l.position.set(s.x, s.y + 0.55, s.z);
      l.intensity = (2.4 + 2.6 * s.scale) * k * (0.82 + 0.18 * Math.sin(t * 15 + s.flick + i));
    }
    // projectile dust trail
    if (projectiles.length) {
      trailAcc += dt;
      if (trailAcc > 0.055) {
        trailAcc = 0;
        for (const p of projectiles) {
          const pp = p.pos || p.start;
          dust.spawn({
            x: pp.x + rng.range(-0.05, 0.05), y: pp.y, z: pp.z + rng.range(-0.05, 0.05), vx: rng.range(-0.1, 0.1), vy: rng.range(0.05, 0.25), vz: rng.range(-0.1, 0.1),
            life: rng.range(0.5, 0.95), s0: 0.12, s1: 0.42, a0: 0.3, c: [0.42, 0.38, 0.34], drag: 1.0, grav: 0.05, wind: 0.4, grow: 0.6, pow: 1.4, fadeIn: 0.1,
          });
        }
      }
    }
  }

  // ============================================================================================
  // damage & destruction
  // ============================================================================================
  const DUST_COLS = [[0.58, 0.5, 0.41], [0.52, 0.45, 0.37], [0.63, 0.56, 0.47], [0.45, 0.4, 0.34]];
  const STONE_DUST = [[0.6, 0.57, 0.52], [0.52, 0.49, 0.44], [0.48, 0.45, 0.4]];
  function hideEntityBits(e) {
    for (const f of flags) if (f.spec?.entity === e.id) f.mesh.visible = false;
    for (const s of smokeEmitters) if (s.entity === e.id) s.dead = true;
    if (e.kind === "windmill") world.sails.visible = false;
  }
  function spawnCollapseDebris(e, ix, iz, n) {
    const base = groundAt(e.x, e.z);
    for (let k = 0; k < n; k++) addChunk(e, ix, iz, ix, iz, true, e.colors.length ? e.colors : ["#b7a58c"]);
    // plume of dust from inside the footprint
    const stoneLike = e.kind === "wall" || e.kind === "tower" || e.kind === "gate" || e.kind === "watergate" || e.kind === "castle" || e.kind === "minster";
    const pal = stoneLike ? STONE_DUST : DUST_COLS;
    spawnDustBurst(e.x, base, e.z, Math.round(Math.min(34, 10 + e.r * 9)), Math.max(0.35, e.r * 0.95), pal, Math.min(1.7, 0.85 + e.h * 0.16));
    addScorch(e.x, e.z, clamp(e.r * 1.0, 0.5, 1.8));
  }
  function destroyEntity(e, ix, iz, direct = true) {
    if (!e.alive) return;
    e.alive = false; e.hp = 0;
    stateData[e.id * 4] = 255; stateData[e.id * 4 + 3] = 255; stateTex.needsUpdate = true;
    stats.destroyed++;
    hideEntityBits(e);
    const counts = { house: 15, wall: 9, tower: 22, gate: 20, watergate: 17, stall: 9, well: 10, pole: 5, windmill: 18, minster: 58, castle: 30, donjon: 34, hall: 22, bunting: 10 };
    const n = counts[e.kind] ?? 14;
    spawnCollapseDebris(e, ix, iz, n);
    const base = groundAt(e.x, e.z);
    const burnable = !["wall", "watergate", "well", "pole"].includes(e.kind);
    const big = ["minster", "castle", "donjon", "gate", "tower", "windmill"].includes(e.kind);
    if (burnable) {
      const sitesN = big ? 2 : 1;
      for (let k = 0; k < sitesN; k++) addSite(e.x + rng.range(-0.3, 0.3) * e.r, e.z + rng.range(-0.3, 0.3) * e.r, clamp(0.7 + e.r * 0.55, 0.75, 1.7), big ? 22 : 15);
      spawnEmbers(e.x, base + 0.3, e.z, big ? 26 : 14, 1.15);
    }
    addFlash(e.x, base + 0.25, e.z, big ? 20 : 11);
    addRing(e.x, base + 0.14, e.z, clamp(e.r * 2.2 + 0.7, 1.5, 4.6), big ? 0.62 : 0.46);
    shake = Math.max(shake, big ? 0.5 : 0.26);
    if (big) spawnDustBurst(e.x, base + 0.4, e.z, 14, e.r * 1.15, STONE_DUST, 1.5);
    emitStats();
  }
  function damageEntity(e, ix, iz, dmg) {
    e.hp -= dmg;
    if (e.hp <= 0) { destroyEntity(e, ix, iz, true); return; }
    // surviving a glancing hit: a few pieces shake loose and dust rises
    const base = groundAt(e.x, e.z);
    for (let k = 0; k < 5; k++) addChunk(e, ix, iz, ix, iz, false, e.colors.length ? e.colors : ["#b7a58c"]);
    spawnDustBurst(e.x, base + 0.2, e.z, 7, e.r * 0.8, DUST_COLS, 0.95);
  }
  function impact(x, z) {
    const gy = groundAt(x, z);
    const R = 1.95;
    const wet = plan.heightAt(x, z) < WORLD.waterY - 0.02; // landed in the river: splash, no scorch
    addFlash(x, gy, z, 12);
    addRing(x, gy + 0.13, z, 2.5, 0.42);
    if (!wet) addScorch(x, z, rng.range(0.58, 0.78));
    spawnDustBurst(x, gy, z, wet ? 24 : 16, 0.85, wet ? [[0.72, 0.8, 0.84], [0.82, 0.88, 0.9], [0.6, 0.7, 0.76]] : DUST_COLS, 1.1);
    spawnEmbers(x, gy + 0.15, z, 18, 1.1);
    // ground rubble pebbles
    for (let k = 0; k < 7; k++) {
      const a = rng.range(0, TAU), sp = rng.range(1.2, 3.6);
      chunks.push({
        x: x + Math.cos(a) * 0.2, y: gy + 0.25, z: z + Math.sin(a) * 0.2, vx: Math.cos(a) * sp, vy: rng.range(2.0, 4.4), vz: Math.sin(a) * sp,
        rx: rng.range(0, TAU), ry: rng.range(0, TAU), rz: rng.range(0, TAU), wx: rng.range(-5, 5), wy: rng.range(-5, 5), wz: rng.range(-5, 5),
        sx: rng.range(0.1, 0.2), sy: rng.range(0.08, 0.16), sz: rng.range(0.1, 0.2), r: 0.1, settled: false, color: new THREE.Color(rng.pick(["#847c70", "#6f685e", "#9a8e7b", "#5e574f"])),
      });
    }
    let hitCount = 0, bigHit = false;
    const hits = [];
    for (let i = 1; i < entities.length; i++) {
      const e = entities[i]; if (!e || !e.alive) continue;
      const d = Math.hypot(e.x - x, e.z - z) - e.r * 0.45;
      if (d < R) hits.push({ e, d });
    }
    hits.sort((a, b) => a.d - b.d);
    for (const { e, d } of hits) {
      if (!e.alive) continue;
      const dmg = (e.maxHp ?? e.hp) > 1 && d < R * 0.55 ? 2 : 1;
      const wasAlive = e.alive;
      damageEntity(e, x, z, dmg);
      hitCount++;
      if (wasAlive && !e.alive && ["minster", "castle", "donjon", "gate", "tower", "windmill", "hall"].includes(e.kind)) bigHit = true;
    }
    shake = Math.max(shake, bigHit ? 0.65 : 0.34);
    emitStats();
    return { hitCount, bigHit };
  }

  // ============================================================================================
  // firing, update loop, pointer input, repair
  // ============================================================================================
  let shake = 0;
  const _shakeOut = new THREE.Vector3();
  function startShot(x, z) {
    cat.target = { x, z };
    cat.yawTarget = Math.atan2(x - cat.x, z - cat.z);
    cat.phase = "wind"; cat.phaseT = 0; cat.phaseDur = 0.26; cat.idleT = 0;
    stats.shots++;
    emitStats();
    // a puff of dust behind the wheels as the engine tenses
    const gy = groundAt(cat.x, cat.z);
    for (let k = 0; k < 5; k++) dust.spawn({
      x: cat.x + rng.range(-0.6, 0.6), y: gy + 0.1, z: cat.z + rng.range(-0.6, 0.6), vx: rng.range(-0.4, 0.4), vy: rng.range(0.25, 0.7), vz: rng.range(-0.4, 0.4),
      life: rng.range(0.8, 1.6), s0: 0.14, s1: 0.55, a0: 0.32, c: [0.52, 0.45, 0.36], drag: 1.4, grav: 0.1, wind: 0.4, fadeIn: 0.1,
    });
  }
  function fireAt(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (!plan.insideFoot(x, z, 0.15)) return false;
    if (Math.hypot(x - cat.x, z - cat.z) < 3.0) return false;
    if (cat.phase === "idle" && cat.cooldown <= 0) startShot(x, z);
    else cat.queue = { x, z };
    return true;
  }
  function launch() {
    const start = cupWorld(cat.yawCur, cat.releaseAngle);
    const tx = cat.target.x, tz = cat.target.z;
    const ty = groundAt(tx, tz) + 0.14;
    const target = new THREE.Vector3(tx, ty, tz);
    const dist = Math.hypot(tx - start.x, tz - start.z);
    const dur = clamp(dist / 12.2, 0.62, 1.38);
    const height = 2.0 + dist * 0.21;
    projectiles.push({ start, target, t: 0, dur, height, spinX: rng.range(4, 8), spinZ: rng.range(2, 5), pos: start.clone() });
    // dust and sparks at the release point
    for (let k = 0; k < 6; k++) dust.spawn({
      x: start.x + rng.range(-0.15, 0.15), y: start.y, z: start.z + rng.range(-0.15, 0.15), vx: rng.range(-0.6, 0.6), vy: rng.range(-0.2, 0.6), vz: rng.range(-0.6, 0.6),
      life: rng.range(0.5, 0.95), s0: 0.16, s1: 0.6, a0: 0.4, c: DUST_COLS[k % DUST_COLS.length], drag: 1.6, grav: 0.05, wind: 0.4, fadeIn: 0.08,
    });
    spawnEmbers(start.x, start.y, start.z, 8, 0.8);
  }
  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.t += dt / p.dur;
      const tt = clamp(p.t, 0, 1);
      const x = lerp(p.start.x, p.target.x, tt), z = lerp(p.start.z, p.target.z, tt);
      const y = lerp(p.start.y, p.target.y, tt) + p.height * 4 * tt * (1 - tt);
      p.pos.set(x, y, z);
      projectile.position.set(x, y, z);
      projectile.rotation.x += p.spinX * dt; projectile.rotation.z += p.spinZ * dt;
      projectile.visible = true;
      if (p.t >= 1) {
        projectiles.splice(i, 1);
        if (!projectiles.length) projectile.visible = false;
        impact(p.target.x, p.target.z);
      }
    }
  }
  function updateCatapult(dt) {
    if (cat.cooldown > 0) cat.cooldown = Math.max(0, cat.cooldown - dt);
    if (cat.phase === "wind") {
      cat.phaseT += dt;
      const e = smooth(cat.phaseT / cat.phaseDur);
      cat.arm = lerp(cat.restAngle, cat.windAngle, e);
      cat.yawCur = lerpAngle(cat.yawCur, cat.yawTarget, Math.min(1, dt * 15));
      if (cat.phaseT >= cat.phaseDur) { cat.phase = "swing"; cat.phaseT = 0; cat.phaseDur = 0.15; }
    } else if (cat.phase === "swing") {
      cat.phaseT += dt;
      const e = clamp(cat.phaseT / cat.phaseDur, 0, 1);
      cat.arm = lerp(cat.windAngle, cat.releaseAngle, e * e);
      cat.yawCur = lerpAngle(cat.yawCur, cat.yawTarget, Math.min(1, dt * 15));
      if (cat.phaseT >= cat.phaseDur) { cat.arm = cat.releaseAngle; launch(); cat.phase = "recover"; cat.phaseT = 0; cat.phaseDur = 0.72; }
    } else if (cat.phase === "recover") {
      cat.phaseT += dt;
      const e = smooth(cat.phaseT / cat.phaseDur);
      cat.arm = lerp(cat.releaseAngle, cat.restAngle, e);
      cat.yawCur = lerpAngle(cat.yawCur, cat.yawTarget, Math.min(1, dt * 7));
      if (cat.phaseT >= cat.phaseDur) { cat.phase = "idle"; cat.arm = cat.restAngle; cat.cooldown = 0.2; cat.idleT = 0; emitStats(); }
    } else {
      cat.idleT += dt;
      if (cat.idleT > 5.5) cat.yawTarget = cat.yawHome;
      cat.yawCur = lerpAngle(cat.yawCur, cat.yawTarget, Math.min(1, dt * 1.1));
      if (cat.queue && cat.cooldown <= 0) { const q = cat.queue; cat.queue = null; startShot(q.x, q.z); }
    }
    armYawGroup.rotation.y = cat.yawCur;
    armMesh.rotation.x = cat.arm;
  }
  function update(dt, t) {
    updateCatapult(dt);
    updateProjectiles(dt);
    updateEffects(dt, t);
    if (shake > 0) shake = Math.max(0, shake - dt * 1.35);
  }
  function getShakeOffset(out) {
    if (shake <= 0.001) return out.set(0, 0, 0);
    const s = shake * shake * 0.32;
    return out.set((Math.random() * 2 - 1) * s, (Math.random() * 2 - 1) * s * 0.75, (Math.random() * 2 - 1) * s);
  }
  function repair() {
    for (let i = 1; i < entities.length; i++) { const e = entities[i]; if (!e) continue; e.alive = true; e.hp = e.maxHp ?? 1; }
    stateData.fill(0); stateTex.needsUpdate = true;
    for (const f of flags) f.mesh.visible = true;
    for (const s of smokeEmitters) s.dead = false;
    world.sails.visible = true;
    chunks.length = 0; debrisMesh.count = 0;
    scorchCount = 0; scorchMesh.count = 0;
    dust.clear(); fire.clear(); sites.length = 0; projectiles.length = 0; projectile.visible = false;
    for (const r of rings) { r.active = false; r.mesh.visible = false; r.mat.opacity = 0; }
    for (const f of flashes) { f.t = 1; f.light.intensity = 0; }
    for (const l of siteLights) l.intensity = 0;
    stats.shots = 0; stats.destroyed = 0;
    cat.phase = "idle"; cat.phaseT = 0; cat.cooldown = 0; cat.idleT = 0; cat.queue = null; cat.target = null; cat.arm = cat.restAngle;
    cat.yawCur = cat.yawCur; cat.yawTarget = cat.yawHome;
    shake = 0;
    emitStats();
  }

  // ============================================================================================
  // pointer input: a short, still click / single tap fires; drags and pinches belong to the camera
  // ============================================================================================
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function groundPointFromClient(clientX, clientY) {
    const rect = el.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObject(world.terrain.top, false);
    if (!hits.length) return null;
    return { x: hits[0].point.x, z: hits[0].point.z };
  }
  let down = null, multi = false;
  const activePointers = new Set();
  function onDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    activePointers.add(e.pointerId);
    if (activePointers.size > 1) { multi = true; if (down) down.moved = 999; return; }
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
  }
  function onMove(e) {
    if (!down || e.pointerId !== down.id) return;
    const d = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (d > down.moved) down.moved = d;
  }
  function finish(e, cancelled) {
    activePointers.delete(e.pointerId);
    if (!down || e.pointerId !== down.id) { if (activePointers.size === 0) multi = false; return; }
    const dt = performance.now() - down.t, moved = down.moved;
    const isClick = !cancelled && !multi && activePointers.size === 0 && moved < 7 && dt < 650;
    const wasMulti = multi;
    down = null;
    if (activePointers.size === 0) multi = false;
    if (isClick && !wasMulti) {
      const p = groundPointFromClient(e.clientX, e.clientY);
      if (p) fireAt(p.x, p.z);
    }
  }
  const onUp = (e) => finish(e, false), onCancel = (e) => finish(e, true);
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
  el.addEventListener("pointercancel", onCancel);

  function resize(height, ratio, fov = 36) {
    const uPix = (height * ratio * 0.5) / Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
    dust.mat.uniforms.uPix.value = uPix; fire.mat.uniforms.uPix.value = uPix;
  }
  resize(renderer.domElement.clientHeight || 600, renderer.getPixelRatio(), camera.fov);

  function dispose() {
    el.removeEventListener("pointerdown", onDown);
    el.removeEventListener("pointermove", onMove);
    el.removeEventListener("pointerup", onUp);
    el.removeEventListener("pointercancel", onCancel);
  }

  emitStats();
  return {
    update, resize, dispose, fireAt, repair, getShakeOffset,
    fireAtScreen(fx, fy) {
      const rect = el.getBoundingClientRect();
      const p = groundPointFromClient(rect.left + fx * rect.width, rect.top + fy * rect.height);
      if (!p) return false;
      return fireAt(p.x, p.z);
    },
    getState: () => ({ ...stats, ready: cat.phase === "idle" && cat.cooldown <= 0, phase: cat.phase, chunks: chunks.length, sites: sites.length, projectiles: projectiles.length }),
    entityInfo: () => entities.map((e) => e ? ({ id: e.id, kind: e.kind, x: +e.x.toFixed(2), z: +e.z.toFixed(2), hp: e.hp, alive: e.alive, r: e.r, label: e.label }) : null),
    debugImpact: (x, z) => impact(x, z),
    worldPointAt: (fx, fy) => { const r = el.getBoundingClientRect(); return groundPointFromClient(r.left + fx * r.width, r.top + fy * r.height); },
  };
}
