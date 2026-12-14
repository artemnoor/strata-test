// Turns a seeded plan into meshes: the cut-away chunk and its strata, the carved river and waterfall,
// roads, patchwork fields, bridges, the windmill, the market square, trees, torches, banners and the
// merged town buckets. The cathedral and keep live in landmarks.js, houses and walls in buildings.js.
import * as THREE from "three";
import { Rng } from "./rng.js";
import { glslValue2 } from "../shared/noise.js";
import {
  Kit, createMaterials, makeFrame, mulFrame, framePoint, addBox, addCyl, addCone, addBlob, addDisc,
  addGableRoof, triPrismX, triPrismZ, addRoundTower, ribbonGeometry, shade, pickWeighted, DENSITY, C, addWindow,
  DESTRUCTIBLE_BUCKETS,
} from "./geo.js";
import { WORLD, PLAN_HELPERS } from "./layout.js";
import { createTextures, makeHeraldry } from "./textures.js";
import { buildCathedral, buildKeep } from "./landmarks.js";
import { addHouses, addFortifications } from "./buildings.js";

const TAU = Math.PI * 2;
const { clamp, lerp, smoothstep, localToWorldRect } = PLAN_HELPERS;

// ================================================================================================
// terrain, strata and backdrop chunk
// ================================================================================================
function topColor(plan, x, z, y) {
  const { wallC } = plan;
  const rc = Math.hypot(x - wallC.x, z - wallC.z), th = Math.atan2(z - wallC.z, x - wallC.x);
  const wr = plan.wallR(th);
  const inside = 1 - smoothstep(wr - 0.9, wr + 0.35, rc);
  const grassA = new THREE.Color("#819b52"), grassB = new THREE.Color("#a8a768"), grassC = new THREE.Color("#688447");
  const n = 0.5 + 0.26 * Math.sin(x * 0.53 + 1.1) * Math.cos(z * 0.47 + 0.3) + 0.24 * Math.sin((x + z) * 0.31 + 0.9);
  const nn = clamp(n, 0, 1);
  const col = grassA.clone().lerp(grassB, nn * 0.8);
  col.lerp(grassC, clamp(0.55 - nn, 0, 0.4) * 0.8);
  // earthy patches inside the walls
  const dA = new THREE.Color("#b8a482"), dB = new THREE.Color("#9c8a6d");
  const dn = 0.5 + 0.5 * Math.sin(x * 0.87 + z * 0.43 + 0.7) * Math.sin(z * 0.81 - x * 0.29);
  const earth = dA.clone().lerp(dB, dn);
  col.lerp(earth, inside * 0.7);
  // the keep's rise: rocky grass and a dusty plateau
  const dk = Math.hypot(x - plan.kc.x, z - plan.kc.z);
  const hill = 1 - smoothstep(1.55, 3.1, dk);
  col.lerp(new THREE.Color("#8b8170"), hill * 0.3);
  col.lerp(new THREE.Color("#b4a589"), (1 - smoothstep(1.55, 2.1, dk)) * 0.42);
  // river banks and bed
  const rn = plan.river.nearest(x, z);
  if (rn.dist < rn.half + 1.0) {
    const k = 1 - smoothstep(rn.half + 0.05, rn.half + 0.95, rn.dist);
    col.lerp(new THREE.Color("#6b6050"), k * 0.85);
    if (rn.dist < rn.half) col.lerp(new THREE.Color("#4e4b43"), (1 - rn.dist / rn.half) * 0.5);
  }
  col.multiplyScalar(0.94 + 0.08 * clamp((y + 0.4) / 1.5, 0, 1));
  return col;
}

function buildTerrain(plan, group, textures, kit, ctx) {
  // ---------- top surface: radial grid mapped onto a wobbly superellipse ----------
  const N = 144, K = 44;
  const pos = [], uv = [], col = [];
  const pushTop = (x, z) => {
    const y = plan.heightAt(x, z);
    pos.push(x, y, z); uv.push(x / 3.6, z / 3.6);
    const c = topColor(plan, x, z, y); col.push(c.r, c.g, c.b);
  };
  pushTop(0, 0);
  for (let k = 1; k <= K; k++) {
    const t = k / K;
    for (let i = 0; i < N; i++) {
      const th = (i / N) * TAU, r = plan.footR(th) * t;
      pushTop(Math.cos(th) * r, Math.sin(th) * r);
    }
  }
  const idx = [];
  // rings sweep clockwise seen from above (x right, z toward the viewer), so wind counter-clockwise
  // in 3D for upward normals: centre -> next angle -> this angle
  for (let i = 0; i < N; i++) idx.push(0, 1 + ((i + 1) % N), 1 + i);
  for (let k = 1; k < K; k++) {
    const a0 = 1 + (k - 1) * N, b0 = 1 + k * N;
    for (let i = 0; i < N; i++) {
      const i1 = (i + 1) % N, a = a0 + i, b = a0 + i1, c = b0 + i1, d = b0 + i;
      idx.push(a, c, d, a, b, c);
    }
  }
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  topGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  topGeo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  topGeo.setIndex(idx);
  topGeo.computeVertexNormals();
  const topMat = new THREE.MeshStandardMaterial({ map: textures.ground, vertexColors: true, roughness: 0.98, metalness: 0 });
  const top = new THREE.Mesh(topGeo, topMat);
  top.name = "terrain"; top.receiveShadow = true; top.castShadow = true;
  group.add(top);

  // ---------- cut-away side: layered earth, rock and roots ----------
  const ROWS = 16;
  const rng = new Rng(`${plan.seed}:strata-rocks`);
  const perim = [0];
  for (let i = 1; i <= N; i++) {
    const t0 = (i - 1) / N * TAU, t1 = (i % N) / N * TAU;
    perim.push(perim[i - 1] + Math.hypot(plan.footR(t1) * Math.cos(t1) - plan.footR(t0) * Math.cos(t0), plan.footR(t1) * Math.sin(t1) - plan.footR(t0) * Math.sin(t0)));
  }
  const spos = [], suv = [], scol = [], sidx = [];
  const sidePoint = (th, f, i) => {
    const Rth = plan.footR(th);
    const taper = 1 - 0.07 * Math.pow(f, 1.5) + 0.014 * Math.sin(th * 7 + f * 5.2 + 0.6) * Math.sin(Math.PI * f) + 0.01 * Math.sin(th * 13 + 2.0) * f;
    const r = Rth * taper, x = Math.cos(th) * r, z = Math.sin(th) * r;
    const topY = plan.heightAt(Math.cos(th) * Rth, Math.sin(th) * Rth) - 0.012;
    const edgeY = -WORLD.depth - 0.18 - 0.24 * (0.5 + 0.5 * Math.sin(th * 3 + 0.8)) - 0.06 * Math.sin(th * 8 + 1.4);
    const y = lerp(topY, edgeY, f);
    return { x, y, z, edgeY };
  };
  for (let j = 0; j <= ROWS; j++) {
    const f = j / ROWS;
    for (let i = 0; i < N; i++) {
      const th = (i / N) * TAU, p = sidePoint(th, f, i);
      spos.push(p.x, p.y, p.z);
      suv.push(perim[i] / 7.8 + 0.11, f);
      const bright = (0.92 + 0.07 * Math.sin(th * 11 + f * 2.4) + 0.035 * Math.sin(th * 23 + j * 0.7)) * (1 - 0.24 * Math.pow(f, 1.7));
      scol.push(bright, bright * (0.985 - 0.03 * f), bright * (0.96 - 0.05 * f));
    }
  }
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < N; i++) {
    const i1 = (i + 1) % N, a = j * N + i, b = j * N + i1, c = (j + 1) * N + i1, d = (j + 1) * N + i;
    sidx.push(a, b, c, a, c, d);
  }
  const sideGeo = new THREE.BufferGeometry();
  sideGeo.setAttribute("position", new THREE.Float32BufferAttribute(spos, 3));
  sideGeo.setAttribute("uv", new THREE.Float32BufferAttribute(suv, 2));
  sideGeo.setAttribute("color", new THREE.Float32BufferAttribute(scol, 3));
  sideGeo.setIndex(sidx);
  sideGeo.computeVertexNormals();
  const sideMat = new THREE.MeshStandardMaterial({ map: textures.strata, vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: textures.strata, emissiveIntensity: 0.16 });
  const side = new THREE.Mesh(sideGeo, sideMat);
  side.name = "strata"; side.receiveShadow = true; side.castShadow = true;
  group.add(side);

  // rough underside
  const bpos = [], bidx = [];
  const cB = new THREE.Color("#1d1916");
  bpos.push(0, -WORLD.depth - 0.34, 0);
  for (let i = 0; i < N; i++) {
    const th = (i / N) * TAU, p = sidePoint(th, 1, i);
    bpos.push(p.x * 0.93, p.y + 0.03, p.z * 0.93);
  }
  for (let i = 0; i < N; i++) bidx.push(0, 1 + ((i + 1) % N), 1 + i);
  const botGeo = new THREE.BufferGeometry();
  botGeo.setAttribute("position", new THREE.Float32BufferAttribute(bpos, 3));
  botGeo.setIndex(bidx); botGeo.computeVertexNormals();
  const bottom = new THREE.Mesh(botGeo, new THREE.MeshStandardMaterial({ color: 0x211b17, roughness: 1, side: THREE.DoubleSide }));
  group.add(bottom);

  // embedded boulders poking out of the cut faces
  const stoneCols = ["#8c6b4c", "#6f665d", "#b08a5f", "#5a5552", "#9a7650", "#7d6b5c", "#4e4a4c"];
  for (let k = 0; k < 58; k++) {
    const th = rng.range(0, TAU), f = rng.range(0.2, 0.95), p = sidePoint(th, f, 0);
    const Rth = plan.footR(th), rad = rng.range(0.11, 0.29);
    const nx = Math.cos(th), nz = Math.sin(th);
    const c = C(rng.pick(stoneCols)).clone().multiplyScalar(rng.range(0.85, 1.1));
    addBlob(kit, "painted", rad, 1, p.x + nx * rad * 0.12, p.y, p.z + nz * rad * 0.12, rng.range(0.9, 1.35), rng.range(0.55, 0.85), 0.52, c, { yaw: Math.PI / 2 - th, rz: rng.range(-0.4, 0.4) });
  }
  // root strands hanging from the turf lip
  for (let k = 0; k < 11; k++) {
    const th = rng.range(0, TAU), Rth = plan.footR(th);
    const top = plan.heightAt(Math.cos(th) * Rth, Math.sin(th) * Rth) - 0.02, len = rng.range(0.3, 0.75);
    const yaw = Math.PI / 2 - th;
    addBox(kit, "timber", 0.028, len, 0.028, Math.cos(th) * (Rth + 0.035), top - len / 2 + 0.02, Math.sin(th) * (Rth + 0.035), yaw, new THREE.Color(rng.pick(["#4c3824", "#5b442c", "#3f2e1e"])), { rz: rng.range(-0.25, 0.25) });
  }
  return { top, side };
}

// ================================================================================================
// river & waterfall
// ================================================================================================
const WATER_FRAG = /* glsl */`
uniform float uTime;
uniform vec3 uDeep, uShallow, uFoam, uGlint;
varying vec2 vUv;
${glslValue2}
void main(){
  float t = uTime;
  float n1 = fbm2(vec2(vUv.x * 2.4 + 1.7, vUv.y * 1.3 - t * 0.11));
  float n2 = fbm2(vec2(vUv.x * 4.6 - 0.6, vUv.y * 2.5 - t * 0.24));
  float edge = 1.0 - smoothstep(0.0, 0.26, min(vUv.x, 1.0 - vUv.x));
  vec3 col = mix(uDeep, uShallow, smoothstep(0.32, 0.74, n1 * 0.68 + n2 * 0.32));
  col = mix(col, uDeep * 0.72, smoothstep(0.74, 1.0, vUv.x) * 0.3);
  // long streaks that run with the current and a few bright flecks
  float flow = fbm2(vec2(vUv.x * 8.0 + 0.9, vUv.y * 3.1 - t * 0.4));
  float rip = vnoise(vec2(vUv.x * 26.0 + 3.0, vUv.y * 12.0 - t * 0.85));
  float glint = pow(max(0.0, n2 * 0.85 + 0.18), 5.0);
  float streak = smoothstep(0.58, 0.8, n2 + (n1 - 0.5) * 0.3);
  col = mix(col, uFoam, smoothstep(0.55, 0.8, flow * 0.72 + rip * 0.28) * 0.24);
  col += uGlint * (glint * 0.85 + streak * 0.18 + pow(max(0.0, rip - 0.62), 2.0) * 1.1);
  col = mix(col, uFoam, smoothstep(0.68, 0.98, edge + (n1 - 0.5) * 0.55) * 0.46);
  gl_FragColor = vec4(col, 0.92);
}`;

const FALL_FRAG = /* glsl */`
uniform float uTime;
uniform vec3 uColA, uColB, uFoam;
varying vec2 vUv;
${glslValue2}
void main(){
  float n1 = fbm2(vec2(vUv.x * 6.0 + 1.3, vUv.y * 1.1 - uTime * 0.9));
  float n2 = fbm2(vec2(vUv.x * 17.0 + 4.0, vUv.y * 2.3 - uTime * 1.8));
  float streak = smoothstep(0.36, 0.72, n1 * 0.56 + n2 * 0.44);
  vec3 col = mix(uColA, uColB, streak);
  col = mix(col, uFoam, smoothstep(0.58, 0.9, n2 * 0.72 + n1 * 0.28) * 0.62);
  col = mix(col, uFoam, (1.0 - streak) * 0.07);
  float alpha = mix(0.94, 0.58, smoothstep(0.0, 1.0, vUv.y));
  gl_FragColor = vec4(col, alpha);
}`;

const VERT_UV = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

function buildWater(plan, group, ctx) {
  const pts = plan.river.pts, n = pts.length;
  const widthAt = (t) => { const i = clamp(Math.round(t * (n - 1)), 0, n - 1); return 2 * plan.river.halfAt(pts[i].x, pts[i].z) + 0.32; };
  const geo = ribbonGeometry(pts, 1, () => WORLD.waterY, { lift: 0, widthFn: (t) => widthAt(t), uvDensity: 0.3, uAcross: 1 });
  // ribbonGeometry's uAcross is constant; overwrite U with 0..1 across for the shader
  const uvA = geo.attributes.uv, posA = geo.attributes.position;
  // recompute side U from distance to the centre line: use the first of each triangle pair (A) vs the other side (B)
  // simpler: ribbonGeometry emits a,b,c,a,c,d per quad with a=side -1, b=side +1, c=+1, d=-1
  for (let q = 0; q < posA.count; q += 6) {
    const order = [0, 1, 1, 0, 1, 0];
    for (let k = 0; k < 6; k++) uvA.setX(q + k, order[k]);
  }
  uvA.needsUpdate = true;
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color("#24545d") }, uShallow: { value: new THREE.Color("#78a999") },
      uFoam: { value: new THREE.Color("#eef0e4") }, uGlint: { value: new THREE.Color("#ffe6b7") },
    },
    vertexShader: VERT_UV, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false,
  });
  const water = new THREE.Mesh(geo, waterMat);
  water.name = "river"; water.renderOrder = 2;
  group.add(water);

  // waterfall spilling over the front cut edge
  const p0 = pts[n - 1], p1 = pts[n - 2];
  let tx = p0.x - p1.x, tz = p0.z - p1.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
  const nx = -tz, nz = tx;
  const exitHalf = plan.river.halfAt(p0.x - tx * 0.5, p0.z - tz * 0.5);
  const ROWS = 14, fpos = [], fuv = [], fidx = [];
  const totalDrop = WORLD.waterY + WORLD.depth + 0.55;
  for (let j = 0; j <= ROWS; j++) {
    let g, y, out, w, cx, cz;
    if (j === 0) { g = 0; y = WORLD.waterY - 0.004; out = -0.24; w = 2 * exitHalf + 0.26; }
    else {
      g = (j - 1) / (ROWS - 1);
      const gg = Math.pow(g, 1.15);
      y = WORLD.waterY - 0.004 - totalDrop * gg;
      out = 0.02 + 0.3 * Math.sin(g * Math.PI * 0.5) + 0.05 * g;
      w = (2 * exitHalf + 0.26) * (1 + 0.18 * g);
    }
    cx = p0.x + tx * out; cz = p0.z + tz * out;
    // the top row fans across the river mouth behind the edge
    if (j === 0) { cx = p0.x - tx * 0.22; cz = p0.z - tz * 0.22; }
    const lx = cx - nx * w / 2, lz = cz - nz * w / 2, rx = cx + nx * w / 2, rz = cz + nz * w / 2;
    fpos.push(lx, y, lz, rx, y, rz);
    fuv.push(0, g, 1, g);
    if (j < ROWS) {
      const a = j * 2, b = a + 1, c = a + 2, d = a + 3;
      fidx.push(a, b, c, b, d, c);
    }
  }
  const fgeo = new THREE.BufferGeometry();
  fgeo.setAttribute("position", new THREE.Float32BufferAttribute(fpos, 3));
  fgeo.setAttribute("uv", new THREE.Float32BufferAttribute(fuv, 2));
  fgeo.setIndex(fidx); fgeo.computeVertexNormals();
  const fallMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColA: { value: new THREE.Color("#5d8f8d") }, uColB: { value: new THREE.Color("#b7d2c8") }, uFoam: { value: new THREE.Color("#f2f3ea") } },
    vertexShader: VERT_UV, fragmentShader: FALL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const fall = new THREE.Mesh(fgeo, fallMat);
  fall.name = "waterfall"; fall.renderOrder = 3;
  group.add(fall);
  const fallBottom = new THREE.Vector3(p0.x + tx * 0.36, WORLD.waterY - totalDrop + 0.15, p0.z + tz * 0.36);
  ctx.waterfallBottom = fallBottom;
  return {
    water, fall, waterMat, fallMat, waterfallBottom: fallBottom,
    palettes: {
      waterDay: { deep: new THREE.Color("#24545d"), shallow: new THREE.Color("#78a999"), foam: new THREE.Color("#eef0e4"), glint: new THREE.Color("#ffe6b7") },
      waterNight: { deep: new THREE.Color("#08172c"), shallow: new THREE.Color("#214468"), foam: new THREE.Color("#9fb6c8"), glint: new THREE.Color("#bcd6ff") },
      fallDay: { a: new THREE.Color("#3b6f78"), b: new THREE.Color("#a6c9c1"), foam: new THREE.Color("#f1f2ea") },
      fallNight: { a: new THREE.Color("#12263e"), b: new THREE.Color("#4a6c8e"), foam: new THREE.Color("#b8cadb") },
    },
  };
}

// ================================================================================================
// roads, fields, hedges
// ================================================================================================
function addRoads(plan, kit) {
  const rng = new Rng(`${plan.seed}:road-col`);
  const base = { main: new THREE.Color("#bfb19b"), lane: new THREE.Color("#a99c88"), ramp: new THREE.Color("#b6a68e"), ring: new THREE.Color("#c6b69c"), dirt: new THREE.Color("#b8a17c") };
  for (const road of plan.roads) {
    const dirt = road.kind === "dirt";
    const col = base[road.kind].clone().offsetHSL(rng.range(-0.01, 0.01), rng.range(-0.03, 0.03), rng.range(-0.03, 0.03));
    const g = ribbonGeometry(road.pts, road.width, plan.heightAt, {
      lift: dirt ? 0.03 : 0.036, uvDensity: dirt ? 0.55 : 0.82, closed: !!road.closed, colorFn: () => col,
    });
    kit.add(dirt ? "dirt" : "cobble", g, null, null);
  }
}

function addFields(plan, kit, ctx) {
  const rng = new Rng(`${plan.seed}:field-vis`);
  for (const f of plan.fields) {
    const g = f.grid, rows = g.length, cols = g[0].length;
    const pasture = f.crop === "pasture" || f.crop === "orchard";
    const bucket = pasture ? "pasture" : "field";
    const dens = pasture ? 0.5 : 1 / 1.25;
    // cumulative arc length of each grid row
    const arc = g.map((row) => {
      const a = [0];
      for (let c = 1; c < cols; c++) a.push(a[c - 1] + Math.hypot(row[c].x - row[c - 1].x, row[c].z - row[c - 1].z));
      return a;
    });
    const pos = [], uv = [], col = [], nrm = [];
    const rSpan = f.r1 - f.r0;
    const uvAt = (r, c) => {
      const x = g[r][c].x, z = g[r][c].z;
      if (pasture) return [x * dens + f.id * 0.83, z * dens + f.id * 0.57];
      const u = (r / (rows - 1)) * rSpan * dens * (f.reversed ? -1 : 1) + f.id * 0.41;
      return [u, arc[r][c] * dens + f.id * 0.29];
    };
    const colAt = (r, c) => {
      const v = 0.92 + 0.11 * (0.5 + 0.5 * Math.sin(c * 1.7 + r * 2.3 + f.id * 1.3)) + 0.045 * Math.sin(c * 4.1 - r * 3.3);
      return f.color.clone().multiplyScalar(v);
    };
    const pushV = (r, c) => {
      const p = g[r][c]; pos.push(p.x, plan.heightAt(p.x, p.z) + 0.052, p.z);
      const t = uvAt(r, c); uv.push(t[0], t[1]);
      const cc = colAt(r, c); col.push(cc.r, cc.g, cc.b);
      nrm.push(0, 1, 0);
    };
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      pushV(r, c); pushV(r, c + 1); pushV(r + 1, c + 1);
      pushV(r, c); pushV(r + 1, c + 1); pushV(r + 1, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    kit.add(bucket, geo, null, null);

    // hedgerow / drystone wall on the outer edge and one radial side
    if (f.hedge) {
      const wallCol = new THREE.Color("#b3a68d");
      const edges = [[[rows - 1, 0], [rows - 1, cols - 1]]];
      const sideCol = f.id % 2 === 0 ? 0 : cols - 1;
      edges.push([[0, sideCol], [rows - 1, sideCol]]);
      for (const e of edges) {
        const a = g[e[0][0]][e[0][1]], b = g[e[1][0]][e[1][1]];
        const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.round(len / 0.32));
        const yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t);
          const y0 = plan.heightAt(x, z);
          addBox(kit, "stone", (len / n) * 0.94, 0.11, 0.11, x, y0 + 0.085, z, yaw, shade(wallCol, rng.range(0.86, 1.08)), { uvScale: 0.7 });
          if (k % 2 === 0 && rng.chance(0.55)) {
            const c = C(rng.pick(["#5c7344", "#6b814a", "#4f693e"])).clone();
            addBlob(kit, "foliage", rng.range(0.11, 0.18), 1, x, y0 + 0.17, z, rng.range(0.9, 1.3), rng.range(0.6, 0.9), rng.range(0.9, 1.3), c, {});
          }
        }
      }
    }
  }
}

// ================================================================================================
// bridges
// ================================================================================================
function addBridges(plan, kit, ctx) {
  const rng = new Rng(`${plan.seed}:bridges`);
  for (const b of plan.bridges) {
    const bankY = (plan.heightAt(b.start.x, b.start.z) + plan.heightAt(b.end.x, b.end.z)) * 0.5;
    const f = makeFrame(b.center.x, bankY, b.center.z, Math.atan2(b.dir.x, b.dir.z));
    const L = 2 * b.halfLen, W = b.width, stone = new THREE.Color("#bfb29b"), light = new THREE.Color("#d2c6b0"), dark = new THREE.Color("#938875");
    // deck slab + cobbled skin (top at y = 0.16)
    addBox(kit, "stone", W + 0.16, 0.13, L, 0, 0.095, 0, 0, stone, { frame: f });
    addBox(kit, "cobble", W - 0.02, 0.026, L - 0.12, 0, 0.165, 0, 0, new THREE.Color("#c4b69f"), { frame: f, uvScale: 0.9 });
    // end ramps down to the road
    const rampAng = Math.atan2(0.105, 0.42);
    for (const s of [-1, 1]) {
      addBox(kit, "cobble", W - 0.02, 0.07, 0.54, 0, 0.055, s * (b.halfLen + 0.16), 0, new THREE.Color("#bfb19a"), { frame: f, rx: s > 0 ? rampAng : -rampAng, uvScale: 0.9 });
      // abutments
      addBox(kit, "stone", W + 0.18, 1.05, 0.42, 0, -0.43, s * (b.halfLen - 0.26), 0, dark, { frame: f });
      // corner piers
      for (const sx of [-1, 1]) {
        const px = sx * (W / 2 + 0.11), pz = s * (b.halfLen - 0.08);
        addBox(kit, "stone", 0.2, 0.5, 0.2, px, 0.19, pz, 0, light, { frame: f });
        addBox(kit, "stone", 0.25, 0.07, 0.25, px, 0.47, pz, 0, shade(light, 0.93), { frame: f });
        addBlob(kit, "stone", 0.075, 0, px, 0.55, pz, 1, 1, 1, light, { frame: f });
      }
    }
    // parapets with coping and merlons
    for (const sx of [-1, 1]) {
      const px = sx * (W / 2 + 0.085);
      addBox(kit, "stone", 0.11, 0.22, L - 0.18, px, 0.255, 0, 0, stone, { frame: f });
      addBox(kit, "stone", 0.15, 0.045, L - 0.14, px, 0.385, 0, 0, light, { frame: f });
      const nm = 4;
      for (let k = 0; k < nm; k++) addBox(kit, "stone", 0.13, 0.085, 0.3, px, 0.44, lerp(-b.halfLen + 0.45, b.halfLen - 0.45, k / (nm - 1)), 0, light, { frame: f });
    }
    // segmental stone arch under the deck
    const A = b.halfLen - 0.44, springY = -0.3, rise = 0.27, segs = 10;
    const archPt = (th) => ({ z: -A * Math.cos(th), y: springY + rise * Math.sin(th) });
    for (let k = 0; k < segs; k++) {
      const pA = archPt((k / segs) * Math.PI), pB = archPt(((k + 1) / segs) * Math.PI);
      const mz = (pA.z + pB.z) / 2, my = (pA.y + pB.y) / 2, dz = pB.z - pA.z, dy = pB.y - pA.y;
      addBox(kit, "stone", W + 0.14, 0.16, Math.hypot(dz, dy) + 0.02, 0, my, mz, 0, k % 2 ? stone : light, { frame: f, rx: -Math.atan2(dy, dz) });
    }
    // keystone and impost band
    addBox(kit, "stone", W + 0.2, 0.24, 0.17, 0, springY + rise + 0.04, 0, 0, light, { frame: f });
  }

  // little timber footbridge out in the fields
  if (plan.outerBridge) {
    const b = plan.outerBridge;
    const s0 = { x: b.center.x - b.dir.x * b.halfLen, z: b.center.z - b.dir.z * b.halfLen };
    const s1 = { x: b.center.x + b.dir.x * b.halfLen, z: b.center.z + b.dir.z * b.halfLen };
    const bankY = (plan.heightAt(s0.x, s0.z) + plan.heightAt(s1.x, s1.z)) * 0.5;
    const f = makeFrame(b.center.x, bankY, b.center.z, Math.atan2(b.dir.x, b.dir.z));
    const W = b.width + 0.12, L = 2 * b.halfLen;
    const oak = new THREE.Color("#8b6a49"), oakD = new THREE.Color("#6f5338");
    const nP = Math.ceil(L / 0.17);
    for (let k = 0; k < nP; k++) {
      const z = -L / 2 + (k + 0.5) * (L / nP);
      addBox(kit, "timber", W + rng.range(-0.04, 0.06), 0.05, (L / nP) * 0.86, 0, 0.075, z, 0, shade(oak, rng.range(0.86, 1.1)), { frame: f, density: 1.5 });
    }
    for (const sx of [-1, 1]) {
      addBox(kit, "timber", 0.075, 0.1, L + 0.1, sx * (W * 0.26), 0.015, 0, 0, oakD, { frame: f });
      for (const z of [-L / 2 + 0.15, 0, L / 2 - 0.15]) addCyl(kit, "timber", 0.032, 0.04, 0.5, 6, sx * (W / 2 - 0.03), 0.22, z, oakD, { frame: f, density: 1.5 });
      addBox(kit, "timber", 0.05, 0.055, L + 0.06, sx * (W / 2 - 0.03), 0.45, 0, 0, oak, { frame: f });
    }
  }
}

// ================================================================================================
// windmill (the sails are a separate animated group)
// ================================================================================================
function addWindmill(plan, kit, ctx) {
  const wm = plan.windmill;
  const rng = new Rng(`${plan.seed}:mill-vis`);
  const f = makeFrame(wm.x, plan.heightAt(wm.x, wm.z), wm.z, wm.yaw);
  const cream = new THREE.Color("#e5d9c1"), stone = new THREE.Color("#b9ad97"), dark = new THREE.Color("#54463a"), oak = new THREE.Color("#5b3f2b");
  const roofCol = new THREE.Color(rng.pick(["#56616b", "#8f4635", "#4c5864"]));
  const eMill = ctx.addEntity("windmill", {
    x: wm.x, z: wm.z, y: plan.heightAt(wm.x, wm.z), r: 0.66, h: 2.7, hp: 2, label: "the windmill",
    colors: [cream, stone, roofCol, oak, "#e9dfc8"],
  });
  kit.entity = eMill;
  // battered round tower
  addCyl(kit, "stone", 0.45, 0.5, 0.6, 12, 0, -0.1, 0, stone, { frame: f });
  addCyl(kit, "plaster", 0.3, 0.46, 1.5, 12, 0, 0.9, 0, cream, { frame: f });
  addCyl(kit, "timber", 0.48, 0.48, 0.065, 12, 0, 0.95, 0, oak, { frame: f });
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU;
    addBox(kit, "timber", 0.035, 0.24, 0.035, Math.sin(a) * 0.45, 1.1, Math.cos(a) * 0.45, 0, shade(oak, rng.range(0.9, 1.15)), { frame: f });
  }
  addCyl(kit, "timber", 0.47, 0.47, 0.04, 12, 0, 1.22, 0, oak, { frame: f });
  addCyl(kit, "roof", 0.36, 0.39, 0.12, 12, 0, 1.69, 0, shade(roofCol, 0.8), { frame: f });
  addCone(kit, "roof", 0.38, 0.52, 12, 0, 2.0, 0, roofCol, { frame: f });
  addBlob(kit, "painted", 0.055, 0, 0, 2.29, 0, 1, 1.2, 1, 0xc9a049, { frame: f });
  // door, window, sacks
  addBox(kit, "timber", 0.24, 0.42, 0.05, 0, 0.26, 0.455, 0, oak, { frame: f });
  addBox(kit, "stone", 0.3, 0.08, 0.14, 0, 0.015, 0.52, 0, stone, { frame: f });
  addWindow(kit, mulFrame(f, 0, 1.0, 0.37, 0), 0.13, 0.2, rng, { lit: true, timber: oak, shutters: false, glow: 2.1 });
  addWindow(kit, mulFrame(f, 0.37, 0.72, 0.06, Math.PI / 2), 0.12, 0.2, rng, { lit: true, timber: oak, shutters: false, glow: 2.0 });
  addWindow(kit, mulFrame(f, -0.37, 0.72, 0.06, -Math.PI / 2), 0.12, 0.2, rng, { lit: rng.chance(0.6), timber: oak, shutters: false, glow: 2.0 });
  // millstone, sacks and a hay bale by the door
  addCyl(kit, "stone", 0.2, 0.2, 0.08, 14, 0.62, 0.05, 0.42, stone, { frame: f, rx: 0.25 });
  for (const [sx, sz, s] of [[-0.42, 0.52, 1], [-0.56, 0.4, 0.8], [0.48, 0.18, 0.9]]) {
    addBlob(kit, "painted", 0.14 * s, 1, sx, 0.11 * s, sz, 1, 1.15, 0.9, new THREE.Color("#cdb588"), { frame: f, shadeLo: 0.72, shadeHi: 1.05 });
  }
  // small fence beside the mill
  for (let k = 0; k < 5; k++) {
    const a = 0.75 + k * 0.18;
    addCyl(kit, "timber", 0.028, 0.034, 0.34, 5, Math.sin(a) * 1.05, 0.17, Math.cos(a) * 1.05, oak, { frame: f });
    if (k < 4) {
      const a2 = a + 0.18, x = (Math.sin(a) + Math.sin(a2)) * 0.525, z = (Math.cos(a) + Math.cos(a2)) * 0.525;
      addBox(kit, "timber", 0.035, 0.035, 1.05 * 0.18 + 0.02, x, 0.24, z, Math.atan2(Math.cos(a2) - Math.cos(a), Math.sin(a2) - Math.sin(a)), oak, { frame: f });
    }
  }
  // flag pole and pennant on the cap
  addCyl(kit, "painted", 0.012, 0.018, 0.62, 5, 0, 2.3 + 0.3, 0, 0x8a7a63, { frame: f });
  ctx.flags.push({ pos: framePoint(f, 0, 2.88, 0), w: 0.4, h: 0.24, heraldry: 2, phase: rng.range(0, 6), entity: eMill });
  ctx.windmill = { x: wm.x, y: plan.heightAt(wm.x, wm.z), z: wm.z, yaw: wm.yaw, hub: framePoint(f, 0, 1.78, 0.4), entity: eMill };
  kit.entity = 0;
}

function buildSails(windmill, sailMat) {
  const kit = new Kit();
  const F = makeFrame(0, 0, 0, 0);
  const oak = new THREE.Color("#5a3f2b"), cloth = new THREE.Color("#e9dfc8"), clothEdge = new THREE.Color("#b5523a");
  // hub
  addCyl(kit, "sail", 0.085, 0.085, 0.14, 10, 0, 0, 4, oak, { rx: Math.PI / 2, density: 1 });
  addBlob(kit, "sail", 0.075, 1, 0, 0, 14, 1, 1, 1, 0x3d2c20, {});
  for (let k = 0; k < 4; k++) {
    const g = mulFrame(F, 0, 0, 0, 0);
    g.m.multiply(new THREE.Matrix4().makeRotationZ((k / 4) * TAU + 0.35));
    // stock arm
    addBox(kit, "sail", 0.075, 1.24, 0.065, 0, 0.62, 0, 0, oak, { frame: g, density: 1.2 });
    // lattice frame and canvas
    const side = k % 2 === 0 ? 1 : -1;
    addBox(kit, "sail", 0.035, 1.04, 0.04, side * 0.27, 0.68, 0.01, 0, oak, { frame: g, density: 1.2 });
    for (const yy of [0.18, 0.38, 0.58, 0.78, 0.98, 1.16]) addBox(kit, "sail", 0.28, 0.035, 0.04, side * 0.14, yy, 0.01, 0, oak, { frame: g, density: 1.2 });
    addBox(kit, "sail", 0.24, 0.95, 0.02, side * 0.145, 0.67, 0.035, 0, cloth, { frame: g, density: 1 });
    addBox(kit, "sail", 0.05, 0.95, 0.026, side * 0.245, 0.67, 0.038, 0, clothEdge, { frame: g, density: 1 });
    addBox(kit, "sail", 0.22, 0.055, 0.026, side * 0.145, 1.145, 0.038, 0, clothEdge, { frame: g, density: 1 });
  }
  const holder = new THREE.Group();
  const meshes = kit.build({ sail: sailMat }, holder);
  const pivot = new THREE.Group();
  pivot.add(holder);
  pivot.position.copy(windmill.hub);
  pivot.rotation.y = windmill.yaw;
  return pivot;
}

// ================================================================================================
// market square: well, stalls, bunting, city pole
// ================================================================================================
function addMarket(plan, kit, ctx) {
  const rng = new Rng(`${plan.seed}:market`);
  const mc = plan.mc, gy = plan.heightAt(mc.x, mc.z);
  // plaza paving: stone curb ring under a warmer cobble disc
  addDisc(kit, "stone", 2.18, 1.8, mc.x, gy + 0.028, mc.z, new THREE.Color("#9e927e"), { density: DENSITY.cobble, seg: 46 });
  addDisc(kit, "cobble", 2.02, 1.64, mc.x, gy + 0.046, mc.z, new THREE.Color("#cbbba1"), { density: DENSITY.cobble, seg: 46 });
  // decorative inner ring of radial cobbles
  const ringCol = new THREE.Color("#b3a288");
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * TAU;
    addBox(kit, "cobble", 0.2, 0.035, 0.1, mc.x + Math.cos(a) * 1.06, gy + 0.058, mc.z + Math.sin(a) * 0.86, -a, ringCol, { uvScale: 0.9 });
  }

  // town well with a little shingled roof
  const wf = makeFrame(mc.x, gy + 0.055, mc.z, 0.35);
  const stoneL = new THREE.Color("#cfc3ad"), stoneD = new THREE.Color("#9c907d"), oak = new THREE.Color("#5b3f2b");
  const eWell = ctx.addEntity("well", {
    x: mc.x, z: mc.z, y: gy, r: 0.46, h: 1.15, hp: 1, label: "the market well",
    colors: [stoneL, stoneD, oak, 0x9e4a35, "#1f4952", "#c9a049"],
  });
  kit.entity = eWell;
  addCyl(kit, "stone", 0.36, 0.39, 0.25, 12, 0, 0.125, 0, stoneL, { frame: wf });
  addCyl(kit, "painted", 0.27, 0.27, 0.035, 12, 0, 0.255, 0, new THREE.Color("#1f4952"), { frame: wf });
  addCyl(kit, "stone", 0.31, 0.31, 0.045, 12, 0, 0.272, 0, stoneD, { frame: wf, open: true });
  for (const s of [-1, 1]) {
    addBox(kit, "timber", 0.055, 0.78, 0.055, s * 0.32, 0.39, 0, 0, oak, { frame: wf });
    addBox(kit, "stone", 0.12, 0.12, 0.12, s * 0.32, 0.02, 0, 0, stoneL, { frame: wf });
  }
  addBox(kit, "timber", 0.74, 0.055, 0.06, 0, 0.72, 0, 0, oak, { frame: wf });
  addCyl(kit, "timber", 0.045, 0.045, 0.2, 7, 0, 0.64, 0, oak, { frame: wf, rz: Math.PI / 2 });
  addBox(kit, "timber", 0.02, 0.2, 0.02, 0, 0.55, 0.035, 0, 0x3a3129, { frame: wf });
  addCyl(kit, "timber", 0.07, 0.06, 0.12, 8, 0, 0.43, 0.035, oak, { frame: wf });
  addGableRoof(kit, wf, 0.8, 0.48, 0.78, 0.22, "x", 0.05, new THREE.Color("#9e4a35"), new THREE.Color("#743526"));
  addBlob(kit, "painted", 0.04, 0, 0, 1.02, 0, 1, 1, 1, 0xc9a049, { frame: wf });
  kit.entity = 0;

  // stalls in a ring, facing the well
  const fabricCols = ["#a73d35", "#d1a04a", "#3f6382", "#5b7d4d", "#7d4a6a", "#b45f3c", "#4f817f", "#c27a44"];
  const stallAngles = [-2.28, -1.5, -0.72, 0.04, 0.8, 1.54, 2.26, 2.98];
  const prodCols = ["#7f9a45", "#c1483a", "#d9a23f", "#e2c790", "#6e8f5e", "#a85a3a", "#d4b25a", "#8a3f5c", "#e8d9bb"];
  stallAngles.forEach((a, idx) => {
    const rx = 1.42, rz = 1.05;
    const x = mc.x + Math.cos(a) * rx, z = mc.z + Math.sin(a) * rz;
    const yaw = Math.atan2(mc.x - x, mc.z - z);
    const baseY = gy + 0.052 + (rng.chance(0.5) ? 0.03 : 0.0);
    const sf = makeFrame(x, baseY, z, yaw + rng.range(-0.08, 0.08));
    const fab = new THREE.Color(fabricCols[(idx + Math.floor(rng.range(0, 3))) % fabricCols.length]);
    const cream = new THREE.Color("#eee0c4");
    const w = 0.64, d = 0.38;
    kit.entity = ctx.addEntity("stall", {
      x, z, y: baseY, r: 0.46, h: 0.95, hp: 1, label: "market stall",
      colors: [fab, cream, "#7a5a3c", oak, "#a73d35", "#d1a04a", "#3f6382"],
    });
    // trestle table
    addBox(kit, "timber", w, 0.06, d * 0.72, 0, 0.3, 0.02, 0, new THREE.Color("#7a5a3c"), { frame: sf, density: 1.3 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(kit, "timber", 0.038, 0.34, 0.038, sx * (w / 2 - 0.04), 0.17, 0.02 + sz * (d * 0.72 / 2 - 0.035), 0, oak, { frame: sf });
    addBox(kit, "painted", w * 0.94, 0.2, 0.025, 0, 0.18, d * 0.36 + 0.01, 0, fab.clone().multiplyScalar(0.85), { frame: sf });
    // posts
    for (const sx of [-1, 1]) {
      addCyl(kit, "timber", 0.028, 0.032, 0.62, 6, sx * (w / 2 - 0.02), 0.31, d * 0.3, oak, { frame: sf });
      addCyl(kit, "timber", 0.026, 0.03, 0.8, 6, sx * (w / 2 - 0.02), 0.4, -d * 0.3, oak, { frame: sf });
    }
    // striped pitched awning (ridge along X)
    const eaveY = 0.6, ridgeH = 0.18, half = d * 0.5 + 0.09, rl = Math.hypot(half, ridgeH), ang = Math.atan2(ridgeH, half);
    const nStripe = 5, sw = (w + 0.2) / nStripe;
    for (let k = 0; k < nStripe; k++) {
      const col = k % 2 === 0 ? fab : cream;
      const sx = -(w + 0.2) / 2 + (k + 0.5) * sw;
      addBox(kit, "painted", sw + 0.004, 0.026, rl + 0.05, sx, eaveY + ridgeH / 2, half / 2, 0, col, { frame: sf, rx: ang });
      addBox(kit, "painted", sw + 0.004, 0.026, rl + 0.05, sx, eaveY + ridgeH / 2, -half / 2, 0, col, { frame: sf, rx: -ang });
      // scalloped valance at the front eave
      addBox(kit, "painted", sw * 0.92, 0.1, 0.018, sx, eaveY - 0.045, half + 0.01, 0, col.clone().multiplyScalar(0.92), { frame: sf });
    }
    addBox(kit, "timber", w + 0.16, 0.035, 0.045, 0, eaveY + ridgeH + 0.015, 0, 0, oak, { frame: sf });
    // goods: mounds, loaves, cloth rolls, tiny barrels
    const nG = rng.int(5, 8);
    for (let g = 0; g < nG; g++) {
      const gx = -w / 2 + 0.08 + (g + 0.5) * ((w - 0.16) / nG) + rng.range(-0.02, 0.02);
      const gz = 0.02 + rng.range(-0.06, 0.07);
      const col = C(prodCols[(idx * 3 + g * 2 + Math.floor(rng.range(0, 3))) % prodCols.length]);
      const rad = rng.range(0.045, 0.068);
      addBlob(kit, "painted", rad, 1, gx, 0.355 + rad * 0.25, gz, 1.0, 0.75, 0.9, col, { frame: sf, shadeLo: 0.75, shadeHi: 1.08 });
    }
    for (let b = 0; b < 2; b++) {
      const bx = (b === 0 ? -1 : 1) * (w / 2 + 0.09 + rng.range(0, 0.05)), bz = rng.range(-0.1, 0.16);
      addCyl(kit, "timber", 0.075, 0.085, 0.21, 8, bx, 0.105, bz, new THREE.Color("#7d5b3d"), { frame: sf, density: 1.4 });
      addCyl(kit, "painted", 0.078, 0.08, 0.025, 8, bx, 0.14, bz, 0x3c3a38, { frame: sf });
    }
    if (idx % 3 === 1) {
      // crate of apples
      addBox(kit, "timber", 0.2, 0.11, 0.15, w / 2 + 0.03, 0.11, d * 0.32, 0.2, new THREE.Color("#8b6947"), { frame: sf, density: 1.4 });
      for (let k = 0; k < 4; k++) addBlob(kit, "painted", 0.04, 0, w / 2 + 0.03 + (k - 1.5) * 0.045, 0.175, d * 0.32, 1, 0.9, 1, new THREE.Color(k % 2 ? "#c44c3a" : "#d48a3c"), { frame: sf });
    }
    kit.entity = 0;
  });

  // bunting strung between four lantern posts around the square
  const flagCols = ["#a73d35", "#d1a04a", "#3f6382", "#5b7d4d", "#eee0c4", "#7d4a6a"];
  const eBunting = ctx.addEntity("bunting", {
    x: mc.x, z: mc.z, y: gy + 0.05, r: 1.5, h: 1.1, hp: 1, label: "market bunting",
    colors: flagCols.map((c) => new THREE.Color(c)).concat([new THREE.Color("#3a2e24")]),
  });
  kit.entity = eBunting;
  const postPts = [];
  for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) postPts.push({ x: mc.x + Math.cos(a) * 1.74, z: mc.z + Math.sin(a) * 1.36 });
  for (let e = 0; e < 4; e++) {
    const a = postPts[e], b = postPts[(e + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.floor(len / 0.16);
    const yTop = gy + 1.62, sag = 0.24;
    let prev = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t), y = yTop - sag * 4 * t * (1 - t);
      if (prev) addBox(kit, "painted", 0.015, 0.015, Math.hypot(x - prev.x, z - prev.z) + 0.015, (x + prev.x) / 2, (y + prev.y) / 2, (z + prev.z) / 2, Math.atan2(x - prev.x, z - prev.z), 0x3a2e24, {});
      prev = { x, z, y };
      if (k > 0 && k < n) addBlob(kit, "painted", 0.055, 0, x, y - 0.065, z, 1.0, 1.25, 0.45, new THREE.Color(flagCols[(k + e * 2) % flagCols.length]), { yaw: Math.atan2(b.x - a.x, b.z - a.z) });
    }
  }

  kit.entity = 0;
  // tall city banner pole tucked between stalls
  const pa = 0.43, px = mc.x + Math.cos(pa) * 1.82, pz = mc.z + Math.sin(pa) * 1.44;
  const py = plan.heightAt(px, pz) + 0.05;
  const ePole = ctx.addEntity("pole", {
    x: px, z: pz, y: py, r: 0.3, h: 1.95, hp: 1, label: "the city banner",
    colors: ["#6b5038", "#c9a049", "#8f2f2b", "#e2b453"],
  });
  kit.entity = ePole;
  addCyl(kit, "timber", 0.03, 0.042, 1.86, 7, px, py + 0.93, pz, new THREE.Color("#6b5038"), { density: 1.3 });
  addBlob(kit, "painted", 0.065, 0, px, py + 1.92, pz, 1, 1, 1, 0xc9a049, {});
  ctx.flags.push({ pos: new THREE.Vector3(px, py + 1.82, pz), w: 0.74, h: 0.44, heraldry: 2, phase: 1.7, main: true, entity: ePole });
  // town stocks / a bench by the well belong to the square's dressing
  kit.entity = eBunting;
  addBox(kit, "timber", 0.52, 0.045, 0.16, mc.x - 0.15, gy + 0.36, mc.z - 1.22, 0.3, oak, {});
  for (const sx of [-1, 1]) addBox(kit, "stone", 0.12, 0.3, 0.14, mc.x - 0.15 + sx * 0.18, gy + 0.2, mc.z - 1.22, 0.3, stoneL, {});
  kit.entity = 0;
}

// ================================================================================================
// trees
// ================================================================================================
export function addTreeToKit(kit, plan, t, rng, small = false) {
  const s = t.scale, y = t.y, th = t.tone ?? rng.next(), rot = t.rot ?? 0;
  const bark = C(rng.pick(["#6a4b34", "#5e422e", "#75543a", "#523a2a"])).clone();
  if (t.type === "pine") {
    addCyl(kit, "foliage", 0.045 * s, 0.07 * s, 0.38 * s, 6, t.x, y + 0.19 * s, t.z, bark, {});
    const cols = ["#3a513d", "#415a44", "#354b3a", "#476046"];
    const base = C(cols[Math.floor(th * cols.length) % cols.length]);
    const tiers = [[0.48, 0.55, 0.48], [0.37, 0.5, 0.78], [0.25, 0.42, 1.05]];
    for (const [r, h, yy] of tiers) addCone(kit, "foliage", r * s, h * s, 7, t.x, y + yy * s, t.z, base.clone().offsetHSL(0, 0, 0.03 * (yy - 0.5)), { yaw: rot });
  } else if (t.type === "poplar") {
    addCyl(kit, "foliage", 0.045 * s, 0.065 * s, 0.5 * s, 6, t.x, y + 0.25 * s, t.z, bark, {});
    const base = new THREE.Color("#73894d").offsetHSL(0.015 * (th - 0.5), 0.02 * (th - 0.5), 0.04 * (th - 0.5));
    addBlob(kit, "foliage", 0.4 * s, 1, t.x, y + 1.05 * s, t.z, 0.8, 1.85, 0.8, base, { light: base.clone().offsetHSL(0.02, 0.04, 0.08), yaw: rot });
    addBlob(kit, "foliage", 0.26 * s, 1, t.x + 0.08 * s, y + 0.72 * s, t.z - 0.04 * s, 0.85, 1.1, 0.85, base, { yaw: rot + 1 });
  } else if (t.type === "bush") {
    const base = C(rng.pick(["#5f7945", "#6c844a", "#536c3e", "#7a8a4c"])).clone().offsetHSL(0.01 * (th - 0.5), 0, 0.04 * (th - 0.5));
    addBlob(kit, "foliage", 0.3 * s, 1, t.x, y + 0.2 * s, t.z, 1.05, 0.75, 1.0, base, { yaw: rot });
    addBlob(kit, "foliage", 0.21 * s, 1, t.x + 0.2 * s, y + 0.16 * s, t.z + 0.08 * s, 1, 0.8, 0.95, base.clone().offsetHSL(0.01, 0, 0.03), { yaw: rot + 1 });
  } else {
    // oak / fruit
    const fruit = t.type === "fruit";
    const trunkH = (fruit ? 0.32 : 0.5) * s;
    addCyl(kit, "foliage", 0.05 * s, (fruit ? 0.06 : 0.09) * s, trunkH + 0.2 * s, 6, t.x, y + (trunkH + 0.2 * s) / 2 - 0.02, t.z, bark, {});
    let base;
    if (fruit) base = new THREE.Color("#728a52").offsetHSL(0.015 * (th - 0.5), 0.03 * (th - 0.5), 0.04 * (th - 0.5));
    else {
      const pal = th > 0.9 ? ["#a5753f", "#b18147"] : ["#5c7040", "#697c45", "#50673b", "#727642", "#7b7a44"];
      base = C(rng.pick(pal)).clone().offsetHSL(0.012 * (th - 0.5), 0.03 * (th - 0.5), 0.04 * (th - 0.5));
    }
    const light = base.clone().offsetHSL(0.015, 0.03, fruit ? 0.045 : 0.055);
    const cy = y + (fruit ? 0.62 : 0.86) * s;
    const R = (fruit ? 0.3 : 0.44) * s;
    addBlob(kit, "foliage", R, 1, t.x, cy, t.z, 1.05, 0.86, 1.0, base, { light, yaw: rot });
    addBlob(kit, "foliage", R * 0.7, 1, t.x + R * 0.58, cy - R * 0.22, t.z + R * 0.22, 1, 0.85, 1, base.clone().offsetHSL(0.01, 0, 0.025), { light, yaw: rot + 1 });
    addBlob(kit, "foliage", R * 0.66, 1, t.x - R * 0.55, cy - R * 0.12, t.z - R * 0.15, 1, 0.86, 1, base.clone().offsetHSL(-0.01, 0, -0.02), { light, yaw: rot + 2 });
    addBlob(kit, "foliage", R * 0.6, 1, t.x + R * 0.08, cy + R * 0.42, t.z - R * 0.3, 0.95, 0.85, 1, base.clone().offsetHSL(0.015, 0.02, 0.04), { light, yaw: rot + 3 });
    if (fruit) {
      const fcols = th > 0.5 ? ["#c8493a", "#d85a3e"] : ["#d99a3c", "#e0ad4a"];
      for (let k = 0; k < 5; k++) {
        const a = rot + k * 1.3, rr = R * (0.55 + 0.28 * Math.sin(k * 2.1 + th * 9));
        addBlob(kit, "painted", 0.035 * s, 0, t.x + Math.cos(a) * rr, cy + Math.sin(a * 1.7) * R * 0.42, t.z + Math.sin(a) * rr, 1, 1, 1, fCol(fcols[k % 2]), {});
      }
    } else if (th > 0.93) {
      // a few autumn leaves catch the sun
      for (let k = 0; k < 4; k++) {
        const a = rot + k * 1.6, rr = R * 0.72;
        addBlob(kit, "foliage", 0.085 * s, 0, t.x + Math.cos(a) * rr, cy + 0.08 * s + Math.sin(k * 2.3) * R * 0.4, t.z + Math.sin(a) * rr, 1, 0.9, 1, fCol(k % 2 ? "#c58b42" : "#b86f35"), {});
      }
    }
  }
}
const fCol = (c) => new THREE.Color(c);

function addTrees(plan, kit, ctx) {
  const rng = new Rng(`${plan.seed}:tree-vis`);
  for (const t of plan.trees) addTreeToKit(kit, plan, t, rng);
  for (const o of plan.orchardTrees) addTreeToKit(kit, plan, { x: o.x, z: o.z, y: o.y, scale: o.s, tone: o.tone, rot: o.rot, type: "fruit" }, rng, true);
}

// ================================================================================================
// small rural and town props: haystacks, scarecrow, hill boulders, waterfall mist anchor
// ================================================================================================
function addProps(plan, kit, ctx) {
  const rng = new Rng(`${plan.seed}:props`);
  // haystacks
  for (const h of plan.haystacks) {
    const gold = new THREE.Color("#d6b05a"), goldL = new THREE.Color("#e6c675");
    addCyl(kit, "painted", 0.13 * h.s, 0.19 * h.s, 0.26 * h.s, 9, h.x, h.y + 0.15 * h.s, h.z, gold, { yaw: h.rot });
    addCone(kit, "painted", 0.2 * h.s, 0.24 * h.s, 9, h.x, h.y + 0.4 * h.s, h.z, goldL, { yaw: h.rot });
    addBlob(kit, "painted", 0.035 * h.s, 0, h.x, h.y + 0.53 * h.s, h.z, 1, 1.3, 1, gold, {});
  }
  // sheep grazing in the pastures
  const fieldPoint = (f, u, v) => {
    const g = f.grid, rows = g.length, cols = g[0].length;
    const fr = clamp(v, 0, 1) * (rows - 1), fc = clamp(u, 0, 1) * (cols - 1);
    const r0 = Math.floor(fr), c0 = Math.floor(fc), r1 = Math.min(rows - 1, r0 + 1), c1 = Math.min(cols - 1, c0 + 1);
    const tr = fr - r0, tc = fc - c0;
    const a = g[r0][c0], b = g[r0][c1], c = g[r1][c0], d = g[r1][c1];
    return { x: lerp(lerp(a.x, b.x, tc), lerp(c.x, d.x, tc), tr), z: lerp(lerp(a.z, b.z, tc), lerp(c.z, d.z, tc), tr) };
  };
  for (const f of plan.fields) {
    if (f.crop !== "pasture") continue;
    const n = rng.int(3, 5);
    for (let k = 0; k < n; k++) {
      const p = fieldPoint(f, rng.range(0.16, 0.84), rng.range(0.24, 0.76));
      const y = plan.heightAt(p.x, p.z) + 0.052, yaw = rng.range(0, TAU), s = rng.range(0.85, 1.1);
      const body = C(rng.pick(["#ece4d3", "#e2d8c2", "#f0e9da", "#cfc2a9"])).clone();
      const sf = makeFrame(p.x, y, p.z, yaw);
      addBlob(kit, "painted", 0.105 * s, 1, 0, 0.12 * s, 0, 1.3, 0.86, 0.86, body, { frame: sf, shadeLo: 0.78, shadeHi: 1.04 });
      addBlob(kit, "painted", 0.055 * s, 1, 0.15 * s, 0.15 * s, 0, 0.95, 1.0, 0.9, new THREE.Color("#3f352c"), { frame: sf });
      addBlob(kit, "painted", 0.035 * s, 0, 0.2 * s, 0.105 * s, 0, 1.0, 0.9, 0.9, new THREE.Color("#2f2a25"), { frame: sf });
      for (const [lx, lz] of [[-0.07, -0.04], [0.07, -0.04], [-0.07, 0.045], [0.07, 0.045]]) addBox(kit, "painted", 0.022 * s, 0.085 * s, 0.024 * s, lx * s, 0.04 * s, lz * s, 0, new THREE.Color("#3c332b"), { frame: sf });
    }
  }
  // a scarecrow in one of the corn fields
  const corn = plan.fields.filter((f) => f.crop === "wheat" || f.crop === "barley");
  if (corn.length) {
    const f = rng.pick(corn), g = f.grid, rows = g.length, cols = g[0].length;
    const r0 = Math.floor(rows / 2), c0 = Math.floor(cols / 2);
    const x = (g[r0][c0].x + g[r0 + 1][c0 + 1].x) / 2, z = (g[r0][c0].z + g[r0 + 1][c0 + 1].z) / 2, y = plan.heightAt(x, z) + 0.05;
    const yaw = rng.range(0, TAU), sf = makeFrame(x, y, z, yaw);
    addCyl(kit, "timber", 0.025, 0.03, 0.74, 5, 0, 0.37, 0, new THREE.Color("#5e4630"), { frame: sf });
    addBox(kit, "timber", 0.62, 0.04, 0.04, 0, 0.52, 0, 0, new THREE.Color("#5e4630"), { frame: sf });
    addBlob(kit, "painted", 0.15, 1, 0, 0.5, 0, 1.1, 1.15, 0.7, new THREE.Color(rng.pick(["#8e5c3c", "#6c5a3d", "#7a4a3a"])), { frame: sf });
    addBlob(kit, "painted", 0.085, 1, 0, 0.73, 0, 1, 1, 1, new THREE.Color("#d8c09a"), { frame: sf });
    addCone(kit, "painted", 0.15, 0.12, 8, 0, 0.84, 0, new THREE.Color("#5c4a35"), { frame: sf });
    addBlob(kit, "painted", 0.03, 0, -0.12, 0.53, 0.06, 1, 1, 1, new THREE.Color("#d9b25c"), { frame: sf });
  }
  // boulders scattered round the keep's rise and the river
  const keepPts = [];
  for (let k = 0; k < 18; k++) {
    const a = rng.range(0, TAU), rr = rng.range(1.9, 2.95);
    const x = plan.kc.x + Math.cos(a) * rr, z = plan.kc.z + Math.sin(a) * rr;
    let bad = false;
    for (const r of plan.roads) {
      if (r.kind === "ramp") { for (let i = 0; i < r.pts.length; i += 2) { const q = r.pts[i]; if (Math.hypot(q.x - x, q.z - z) < 0.55) { bad = true; break; } } }
      if (bad) break;
    }
    if (bad || plan.river.nearest(x, z).dist < plan.river.half + 1.0) continue;
    const s = rng.range(0.11, 0.26);
    const c = C(rng.pick(["#7d7568", "#6f685f", "#877c6b", "#68625c"])).clone().multiplyScalar(rng.range(0.86, 1.04));
    addBlob(kit, "painted", s, 1, x, plan.heightAt(x, z) + s * 0.2, z, rng.range(1.0, 1.5), rng.range(0.65, 0.95), rng.range(0.85, 1.25), c, { yaw: rng.range(0, TAU) });
    keepPts.push({ x, z });
  }
  // river stones and reeds outside the wall
  const river = plan.river;
  for (let i = 8; i < river.pts.length - 8; i += 9) {
    const q = river.pts[i];
    const rc = Math.hypot(q.x - plan.wallC.x, q.z - plan.wallC.z);
    if (rc < plan.wallR(Math.atan2(q.z - plan.wallC.z, q.x - plan.wallC.x)) + 1.1) continue;
    const rn = river.nearest(q.x, q.z), nrm = { x: -rn.tz, z: rn.tx };
    for (const sgn of [-1, 1]) {
      if (rng.chance(0.35)) continue;
      const off = rn.half + rng.range(0.12, 0.38);
      const x = q.x + nrm.x * sgn * off, z = q.z + nrm.z * sgn * off;
      if (!plan.insideFoot(x, z, 0.8)) continue;
      // reeds
      for (let k = 0; k < 5; k++) {
        const rx = x + rng.range(-0.14, 0.14), rz = z + rng.range(-0.14, 0.14), h = rng.range(0.26, 0.48), y = plan.heightAt(rx, rz);
        addCyl(kit, "foliage", 0.008, 0.015, h, 4, rx, y + h / 2, rz, new THREE.Color(rng.pick(["#6f8a4e", "#7e9553", "#5c7a45"])), { rz: rng.range(-0.15, 0.15) });
        if (k < 2) addCyl(kit, "painted", 0.028, 0.028, 0.095, 5, rx + 0.01, y + h + 0.025, rz, new THREE.Color("#5a3d28"), {});
      }
      if (rng.chance(0.6)) {
        const sr = rng.range(0.1, 0.2);
        addBlob(kit, "painted", sr, 1, x + rng.range(-0.2, 0.2), plan.heightAt(x, z) + sr * 0.25, z + rng.range(-0.2, 0.2), 1.2, 0.7, 1, new THREE.Color("#8b8275"), {});
      }
    }
  }
  // a few stepping stones / rocks in the river inside the walls
  for (let k = 0; k < 6; k++) {
    const idx = Math.floor(rng.range(10, river.pts.length - 10)), q = river.pts[idx], rn = river.nearest(q.x, q.z);
    const off = rng.range(-0.55, 0.55) * rn.half, nrm = { x: -rn.tz, z: rn.tx };
    const x = q.x + nrm.x * off, z = q.z + nrm.z * off, s = rng.range(0.1, 0.24);
    addBlob(kit, "painted", s, 1, x, WORLD.waterY + s * 0.35, z, 1.3, 0.65, 1.0, new THREE.Color("#7f7b72"), { yaw: rng.range(0, TAU) });
  }
  // barrels & crates beside the gates' outer aprons
  for (const g of plan.gates) {
    if (rng.chance(0.35)) continue;
    const sf = makeFrame(g.x, plan.heightAt(g.x, g.z), g.z, g.yaw);
    const sgn = rng.sign(), px = sgn * (g.openW / 2 + 0.96), pz = rng.range(0.3, 0.52);
    addCyl(kit, "timber", 0.09, 0.1, 0.26, 8, px, 0.14, pz, new THREE.Color("#7c5a3d"), { frame: sf, density: 1.4 });
    if (rng.chance(0.6)) addCyl(kit, "timber", 0.08, 0.09, 0.22, 8, px + 0.19, 0.12, pz + 0.05, new THREE.Color("#6f5239"), { frame: sf, density: 1.4 });
  }
  ctx.keepRocks = keepPts;
}

// ================================================================================================
// torches, iron cressets, flames (flames share the night-only flame bucket)
// ================================================================================================
function addTorches(plan, kit, ctx) {
  const rng = new Rng(`${plan.seed}:torches`);
  const iron = new THREE.Color("#2f2a26");
  const flameHot = new THREE.Color("#ff9a2e").multiplyScalar(3.4);
  const flameCore = new THREE.Color("#ffd36a").multiplyScalar(4.2);
  for (const t of plan.torches) {
    const ground = t.y0 ?? plan.heightAt(t.x, t.z);
    const baseY = ground + (t.kind === "bridge" ? 0.11 : 0.01);
    const isPost = !!t.post;
    const h = isPost ? 0.8 : 0.62 + (t.h - 0.7) * 0.2;
    const postCol = isPost ? new THREE.Color("#5c4632") : iron;
    addCyl(kit, "painted", isPost ? 0.028 : 0.018, isPost ? 0.036 : 0.026, h, 6, t.x, baseY + h / 2, t.z, postCol, {});
    // iron basket / cup
    addCyl(kit, "painted", 0.065, 0.038, 0.085, 7, t.x, baseY + h + 0.03, t.z, iron, {});
    addCyl(kit, "painted", 0.085, 0.07, 0.03, 7, t.x, baseY + h + 0.005, t.z, iron, {});
    const fy = baseY + h + 0.13;
    addBlob(kit, "flameNight", 0.072, 1, t.x, fy, t.z, 0.95, 1.45, 0.95, flameHot, { shadeLo: 0.7, shadeHi: 1.12 });
    addBlob(kit, "flameNight", 0.04, 1, t.x, fy - 0.02, t.z, 0.95, 1.5, 0.95, flameCore, { shadeLo: 0.9, shadeHi: 1.1 });
    ctx.torches.push({ x: t.x, y: fy, z: t.z, kind: t.kind, ground: ground + h + 0.1 });
    if (rng.chance(0.7)) {
      // little glow ember above the flame
      addBlob(kit, "flameNight", 0.022, 0, t.x + rng.range(-0.04, 0.04), fy + rng.range(0.14, 0.2), t.z + rng.range(-0.04, 0.04), 1, 1, 1, flameCore, {});
    }
  }
}

// ================================================================================================
// the besieger's catapult (static chassis and ammo go into the merged buckets; the throwing arm is
// a separate animated mesh built by siege.js)
// ================================================================================================
function addCatapult(plan, kit, ctx) {
  kit.entity = 0;
  const cat = plan.catapult;
  const CAT_SCALE = 1.28;
  const f = makeFrame(cat.x, cat.y, cat.z, cat.homeYaw);
  f.m.multiply(new THREE.Matrix4().makeScale(CAT_SCALE, CAT_SCALE, CAT_SCALE));
  const oak = new THREE.Color("#6b4c33"), oakD = new THREE.Color("#4f3826"), iron = new THREE.Color("#2f2b28");
  // trampled earth pad under the engine, with a few paving stones
  addDisc(kit, "dirt", 1.3, 1.3, 0, 0.045, 0, new THREE.Color("#b49b79"), { frame: f, density: 0.58, seg: 26 });
  const prng = new Rng(`${plan.seed}:catapult-pad`);
  for (let k = 0; k < 9; k++) {
    const a = prng.range(0, TAU), rr = prng.range(0.75, 1.2);
    addBox(kit, "cobble", prng.range(0.16, 0.28), 0.035, prng.range(0.12, 0.2), Math.cos(a) * rr, 0.062, Math.sin(a) * rr, prng.range(0, TAU), new THREE.Color("#a99c88"), { uvScale: 0.9 });
  }
  // chassis beams
  for (const sx of [-1, 1]) addBox(kit, "timber", 0.14, 0.14, 2.0, sx * 0.42, 0.36, 0.02, 0, oak, { frame: f });
  for (const zz of [-0.66, 0.0, 0.66]) addBox(kit, "timber", 1.02, 0.12, 0.15, 0, 0.35, zz, 0, oakD, { frame: f });
  // four wheels on two axles
  for (const zz of [-0.52, 0.52]) {
    addCyl(kit, "timber", 0.055, 0.055, 1.2, 7, 0, 0.24, zz, oakD, { frame: f, rz: Math.PI / 2 });
    for (const sx of [-1, 1]) {
      addCyl(kit, "timber", 0.24, 0.24, 0.12, 12, sx * 0.53, 0.24, zz, oakD, { frame: f, rz: Math.PI / 2, density: 1.1 });
      addCyl(kit, "painted", 0.25, 0.25, 0.03, 12, sx * 0.59, 0.24, zz, iron, { frame: f, rz: Math.PI / 2 });
      addCyl(kit, "painted", 0.075, 0.075, 0.15, 8, sx * 0.57, 0.24, zz, iron, { frame: f, rz: Math.PI / 2 });
    }
  }
  // A-frame uprights meeting at the pivot
  for (const sx of [-1, 1]) {
    addBox(kit, "timber", 0.1, 1.06, 0.1, sx * 0.35, 0.74, 0.15, 0, oak, { frame: f, rx: -0.34 });
    addBox(kit, "timber", 0.1, 1.06, 0.1, sx * 0.35, 0.74, -0.15, 0, oak, { frame: f, rx: 0.34 });
    // little diagonal knee braces
    addBox(kit, "timber", 0.07, 0.56, 0.07, sx * 0.37, 0.62, 0.42, 0, oakD, { frame: f, rx: 0.78 });
  }
  // pivot axle, front stop beam and rear winch
  addCyl(kit, "painted", 0.06, 0.06, 0.92, 8, 0, 1.07, 0, iron, { frame: f, rz: Math.PI / 2 });
  addBox(kit, "timber", 0.92, 0.1, 0.12, 0, 0.78, 0.47, 0, oakD, { frame: f });
  addBox(kit, "painted", 0.42, 0.12, 0.16, 0, 0.86, 0.47, 0, new THREE.Color("#8b7c5e"), { frame: f });
  addCyl(kit, "timber", 0.09, 0.09, 0.58, 9, 0, 0.58, -0.76, oak, { frame: f, rz: Math.PI / 2 });
  for (const sx of [-1, 1]) {
    addBox(kit, "timber", 0.07, 0.7, 0.08, sx * 0.3, 0.68, -0.77, 0, oakD, { frame: f, rz: sx * 0.18 });
    addBox(kit, "painted", 0.045, 0.045, 0.3, sx * 0.34, 0.58, -0.78, 0, iron, { frame: f });
  }
  addBox(kit, "timber", 0.05, 0.22, 0.05, 0.38, 0.72, -0.92, 0, oakD, { frame: f });
  // a pile of stone shot, a barrel and a bucket beside the engine
  for (const [bx, bz, br] of [[0.86, 0.34, 0.16], [1.03, 0.52, 0.15], [0.82, 0.62, 0.16], [1.18, 0.24, 0.14]]) {
    addBlob(kit, "painted", br, 1, bx, 0.2, bz, 1, 0.95, 1, new THREE.Color("#8b8378"), { frame: f, shadeLo: 0.72, shadeHi: 1.05 });
  }
  addCyl(kit, "timber", 0.11, 0.125, 0.3, 9, -0.9, 0.19, 0.42, oak, { frame: f, density: 1.3 });
  addCyl(kit, "timber", 0.085, 0.07, 0.16, 8, -0.82, 0.11, -0.45, oakD, { frame: f });
  // small pennant on a stake so the engine reads from afar
  addCyl(kit, "timber", 0.022, 0.03, 1.05, 5, -0.72, 0.54, -0.45, oakD, { frame: f });
  addBox(kit, "painted", 0.34, 0.17, 0.02, -0.55, 1.0, -0.45, 0, C(ctx.heraldry.palettes[0].p), { frame: f });
  addBox(kit, "painted", 0.34, 0.045, 0.024, -0.55, 1.0, -0.45, 0, C(ctx.heraldry.palettes[0].m), { frame: f });

  ctx.catapult = {
    x: cat.x, y: cat.y, z: cat.z, yawHome: cat.homeYaw, pivotY: 1.07 * CAT_SCALE, armLen: 1.5 * CAT_SCALE, scale: CAT_SCALE,
    restAngle: -0.92, windAngle: -1.28, releaseAngle: 0.82,
  };
}

// ================================================================================================
// heraldic banners (vertex-shader cloth)
// ================================================================================================
const FLAG_VERT = /* glsl */`
uniform float uTime, uPhase, uLen;
varying vec2 vUv;
varying float vShade;
void main(){
  vUv = uv;
  vec3 p = position;
  float k = clamp(p.x / uLen, 0.0, 1.0);
  float w1 = sin(k * 6.0 - uTime * 4.6 + uPhase);
  float w2 = sin(k * 11.5 - uTime * 7.4 + uPhase * 1.7);
  p.z += (w1 * 0.085 + w2 * 0.028) * (0.12 + k) * uLen;
  p.y += (-0.16 * k * k * uLen) + cos(k * 5.0 - uTime * 4.0 + uPhase) * 0.022 * k;
  vShade = 0.8 + 0.2 * cos(k * 6.0 - uTime * 4.6 + uPhase);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const FLAG_FRAG = /* glsl */`
uniform sampler2D uMap;
varying vec2 vUv;
varying float vShade;
void main(){
  vec4 c = texture2D(uMap, vUv);
  if (c.a < 0.45) discard;
  gl_FragColor = vec4(c.rgb * vShade, c.a);
}`;

function makeFlags(group, heraldry, specs, rng) {
  const windAng = rng.range(-0.25, 0.45);
  const wind = { x: Math.cos(windAng), z: Math.sin(windAng) };
  // local +X of a mesh rotated by yaw points along (cos yaw, -sin yaw)
  const windYaw = Math.atan2(-wind.z, wind.x);
  const flags = [];
  for (const spec of specs) {
    const w = spec.w, h = spec.h;
    const geo = new THREE.PlaneGeometry(w, h, 12, 4);
    geo.translate(w / 2, 0, 0);
    const tex = heraldry.flags[Math.abs(spec.heraldry) % heraldry.flags.length].texture;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPhase: { value: spec.phase ?? rng.range(0, 6) }, uLen: { value: w }, uMap: { value: tex } },
      vertexShader: FLAG_VERT, fragmentShader: FLAG_FRAG, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(spec.pos);
    mesh.rotation.y = windYaw + (spec.windOff ?? 0) + rng.range(-0.06, 0.06);
    mesh.renderOrder = 4;
    group.add(mesh);
    flags.push({ mesh, mat, spec });
  }
  return { flags, wind, windYaw };
}

// ================================================================================================
// assemble
// ================================================================================================
export function buildWorld(plan, textures, entityState = null) {
  const seed = plan.seed;
  const group = new THREE.Group();
  group.name = "Hollowmere";
  const kit = new Kit();
  const materials = createMaterials(textures, entityState);
  materials.dirt = new THREE.MeshStandardMaterial({ map: textures.ground, vertexColors: true, roughness: 1, metalness: 0 });
  materials.pasture = new THREE.MeshStandardMaterial({ map: textures.ground, vertexColors: true, roughness: 1, metalness: 0 });

  const heraldry = makeHeraldry(new Rng(`${seed}:heraldry`), textures);
  let nextEntityId = 1;
  const ctx = {
    smoke: [], flags: [], heraldry, torches: [], keepRocks: [],
    entities: [null],
    /** Register one destructible building / wall stretch; id 0 is reserved for immortal geometry. */
    addEntity(kind, props = {}) {
      const id = nextEntityId++;
      if (id >= 256) throw new Error("diorama: more destructible entities than the 256-slot state texture");
      const colors = (props.colors || []).map((c) => (c instanceof THREE.Color ? c.clone() : new THREE.Color(c)));
      const hp = props.hp ?? 1;
      const e = {
        alive: true, ...props, id, kind, hp, maxHp: hp, label: props.label ?? kind,
        r: props.r ?? 0.6, x: props.x ?? 0, z: props.z ?? 0, y: props.y ?? 0, h: props.h ?? 1.6, colors,
      };
      ctx.entities[id] = e;
      return id;
    },
  };

  const terrain = buildTerrain(plan, group, textures, kit, ctx);
  addRoads(plan, kit);
  addFields(plan, kit, ctx);
  addBridges(plan, kit, ctx);
  addWindmill(plan, kit, ctx);
  addMarket(plan, kit, ctx);
  buildCathedral(plan, kit, ctx);
  buildKeep(plan, kit, ctx);
  addHouses(plan, kit, ctx);
  addFortifications(plan, kit, ctx);
  addTrees(plan, kit, ctx);
  addProps(plan, kit, ctx);
  addCatapult(plan, kit, ctx);
  addTorches(plan, kit, ctx);
  kit.entity = 0;
  const water = buildWater(plan, group, ctx);

  const sailMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, side: THREE.DoubleSide });
  const sails = buildSails(ctx.windmill, sailMat);
  group.add(sails);

  const meshes = kit.build(materials, group);
  if (entityState) {
    for (const b of DESTRUCTIBLE_BUCKETS) if (meshes[b]) meshes[b].customDepthMaterial = entityState.depthMat;
  }
  const flagSet = makeFlags(group, heraldry, ctx.flags, new Rng(`${seed}:wind`));
  if (meshes.glassNight) meshes.glassNight.visible = false;
  if (meshes.flameNight) meshes.flameNight.visible = false;

  let tris = 0;
  group.traverse((o) => {
    if (o.isMesh && o.geometry) {
      const g = o.geometry, count = g.index ? g.index.count : g.attributes.position?.count ?? 0;
      tris += count / 3;
    }
  });

  return {
    group, meshes, materials, heraldry, terrain, water, sails, flags: flagSet.flags, wind: flagSet.wind,
    smoke: ctx.smoke, torches: ctx.torches, waterfallBottom: ctx.waterfallBottom,
    entities: ctx.entities, catapult: ctx.catapult,
    stats: {
      triangles: Math.round(tris), houses: plan.houses.length, fields: plan.fields.length,
      trees: plan.trees.length + plan.orchardTrees.length, entities: ctx.entities.length - 1,
    },
  };
}
