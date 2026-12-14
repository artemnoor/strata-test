// Geometry kit: every static part of the town is pushed as a small primitive with vertex colours and
// merged into one mesh per material. A whole city is then ~12 draw calls plus the moving pieces.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const DENSITY = {
  plaster: 0.34, stone: 0.56, roof: 1.6, timber: 1.35, cobble: 1.12, field: 0.42,
};

export const C = (c) => (c instanceof THREE.Color ? c : new THREE.Color(c));
const TAU = Math.PI * 2;

export function shade(color, f) {
  const c = C(color).clone();
  c.multiplyScalar(f);
  return c;
}
export function mixColor(a, b, t) {
  return C(a).clone().lerp(C(b), t);
}

/** Local frame: origin (x, y, z) and a yaw around Y. Local +z is the front of a building. */
export function makeFrame(x = 0, y = 0, z = 0, yaw = 0) {
  const m = new THREE.Matrix4().makeRotationY(yaw);
  m.setPosition(x, y, z);
  return { x, y, z, yaw, m };
}
export function framePoint(frame, x, y, z) {
  return new THREE.Vector3(x, y, z).applyMatrix4(frame.m);
}
export function mulFrame(frame, x, y, z, yaw = 0) {
  const local = new THREE.Matrix4().makeRotationY(yaw);
  local.setPosition(x, y, z);
  return { x: 0, y: 0, z: 0, yaw, m: frame.m.clone().multiply(local) };
}

export class Kit {
  constructor() { this.buckets = new Map(); this.entity = 0; }
  add(bucket, geom, matrix, color) {
    if (geom.index) geom = geom.toNonIndexed();
    if (!geom.attributes.normal) geom.computeVertexNormals();
    if (!geom.attributes.uv) geom.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(geom.attributes.position.count * 2), 2));
    if (color !== undefined && color !== null) {
      const pos = geom.attributes.position, n = pos.count;
      const arr = new Float32Array(n * 3);
      if (typeof color === "function") {
        const c = new THREE.Color();
        for (let i = 0; i < n; i++) { c.copy(color(pos.getX(i), pos.getY(i), pos.getZ(i), i)); arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      } else {
        const c = C(color);
        for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      }
      geom.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    } else if (!geom.attributes.color) {
      geom.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geom.attributes.position.count * 3).fill(1), 3));
    }
    // every merged primitive remembers which destructible entity it belongs to (0 = never destroyed)
    const eid = this.entity | 0;
    geom.setAttribute("aEntity", new THREE.BufferAttribute(new Float32Array(geom.attributes.position.count).fill(eid), 1));
    if (matrix) geom.applyMatrix4(matrix);
    let arr = this.buckets.get(bucket);
    if (!arr) this.buckets.set(bucket, (arr = []));
    arr.push(geom);
  }
  /** Merge every bucket into one mesh with the matching material. */
  build(materials, group) {
    const out = {};
    for (const [name, list] of this.buckets) {
      const mat = materials[name];
      if (!mat) { console.warn("no material for bucket", name); continue; }
      // every bucket must have the same attribute set for mergeGeometries
      for (const g of list) {
        if (!g.attributes.color) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
        if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (!g.attributes.aEntity) g.setAttribute("aEntity", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
        for (const k of Object.keys(g.attributes)) {
          if (k !== "position" && k !== "normal" && k !== "uv" && k !== "color" && k !== "aEntity") g.deleteAttribute(k);
        }
      }
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!merged) { console.warn("merge failed", name); continue; }
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = name;
      const noShadow = name === "glassDay" || name === "glassNight" || name === "flameNight";
      mesh.castShadow = !noShadow; mesh.receiveShadow = !noShadow;
      group.add(mesh); out[name] = mesh;
    }
    return out;
  }
}

function makeMatrix(opts, x, y, z, yaw = 0, rx = 0, rz = 0) {
  const e = new THREE.Euler(rx, yaw, rz, "YXZ");
  const local = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, 1, 1));
  return opts.frame ? opts.frame.m.clone().multiply(local) : local;
}

function scaleBoxUV(g, w, h, d, den) {
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v;
    uv.setXY(i, uv.getX(i) * dims[f][0] * den, uv.getY(i) * dims[f][1] * den);
  }
  uv.needsUpdate = true;
}

export function addBox(kit, bucket, w, h, d, x, y, z, yaw, color, opts = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  const den = opts.density ?? DENSITY[bucket] ?? 1;
  scaleBoxUV(g, w, h, d, den * (opts.uvScale ?? 1));
  kit.add(bucket, g, makeMatrix(opts, x, y, z, yaw, opts.rx ?? 0, opts.rz ?? 0), color);
}

export function addCyl(kit, bucket, rTop, rBot, h, seg, x, y, z, color, opts = {}) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, opts.hSeg ?? 1, !!opts.open, opts.thetaStart ?? 0, opts.thetaLength ?? TAU);
  const den = opts.density ?? DENSITY[bucket] ?? 1;
  const uv = g.attributes.uv, rAvg = (rTop + rBot) * 0.5;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * TAU * rAvg * den * (opts.uvScale ?? 1), uv.getY(i) * h * den * (opts.uvScale ?? 1));
  if (opts.scale) g.scale(opts.scale[0], opts.scale[1], opts.scale[2]);
  kit.add(bucket, g, makeMatrix(opts, x, y, z, opts.yaw ?? 0, opts.rx ?? 0, opts.rz ?? 0), color);
}

/** Smooth coloured blob for foliage, sacks, people and rocks. */
export function addBlob(kit, bucket, radius, detail, x, y, z, sx, sy, sz, color, opts = {}) {
  let g = new THREE.IcosahedronGeometry(radius, detail);
  g.scale(sx, sy, sz);
  const pos = g.attributes.position, n = pos.count;
  const arr = new Float32Array(n * 3);
  const lo = C(color).clone().multiplyScalar(opts.shadeLo ?? 0.68);
  const hi = C(opts.light ?? color).clone().multiplyScalar(opts.shadeHi ?? 1.08);
  const tmp = new THREE.Color();
  const yr = radius * sy;
  for (let i = 0; i < n; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) + yr) / (2 * yr), 0, 1);
    tmp.copy(lo).lerp(hi, t);
    arr[i * 3] = tmp.r; arr[i * 3 + 1] = tmp.g; arr[i * 3 + 2] = tmp.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  kit.add(bucket, g, makeMatrix(opts, x, y, z, opts.yaw ?? 0, opts.rx ?? 0, opts.rz ?? 0), null);
}

export function addCone(kit, bucket, r, h, seg, x, y, z, color, opts = {}) {
  const g = new THREE.ConeGeometry(r, h, seg, 1, !!opts.open, opts.thetaStart ?? 0, opts.thetaLength ?? TAU);
  const den = opts.density ?? DENSITY[bucket] ?? 1;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * TAU * r * den, uv.getY(i) * h * den * 1.5);
  kit.add(bucket, g, makeMatrix(opts, x, y, z, opts.yaw ?? 0, opts.rx ?? 0, opts.rz ?? 0), color);
}

/** Triangular prism for a gable wall: ridge along local X (gables at ±X), base at y=0. */
export function triPrismX(spanZ, ridgeH, thickX, den = DENSITY.plaster) {
  const s = spanZ / 2, t = thickX / 2, r = ridgeH;
  const A = [-t, 0, -s], B = [-t, 0, s], Cc = [-t, r, 0];
  const D = [t, 0, -s], E = [t, 0, s], F = [t, r, 0];
  const tris = [
    [D, F, E], [A, B, Cc],             // caps
    [B, E, F], [B, F, Cc],             // +z slope
    [D, A, Cc], [D, Cc, F],            // -z slope
  ];
  const pos = [], uv = [];
  const slope = Math.hypot(s, r);
  for (const tri of tris) {
    for (const p of tri) {
      pos.push(p[0], p[1], p[2]);
      // simple planar UVs: horizontal world coord by face orientation
      if (Math.abs(p[0]) === t && tri[0][0] === tri[1][0] && tri[1][0] === tri[2][0]) uv.push((p[2] + s) * den, p[1] * den);
      else uv.push((p[0] + t) * den, (p[2] + s) * 0.7 * den + p[1] * (s / slope) * den);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/** Gable prism whose gable faces point along local ±Z. */
export function triPrismZ(spanX, ridgeH, thickZ, den = DENSITY.plaster) {
  const g = triPrismX(spanX, ridgeH, thickZ, den);
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2));
  return g;
}

/**
 * Two roof slopes + ridge cap. Returns the ridge height above eaveY.
 * axis 'x': ridge runs along local X (eaves face front/back); 'z': ridge runs along local Z (gable faces street).
 */
export function addGableRoof(kit, frame, w, d, eaveY, ridgeH, axis, overhang, color, ridgeColor = null) {
  const L = 0.06; // roof skin thickness
  if (axis === "x") {
    const half = d / 2 + overhang, rl = Math.hypot(half, ridgeH), a = Math.atan2(ridgeH, half);
    const len = w + 2 * overhang;
    addBox(kit, "roof", len, L, rl, 0, eaveY + ridgeH / 2, half / 2, 0, color, { frame, rx: a, density: DENSITY.roof });
    addBox(kit, "roof", len, L, rl, 0, eaveY + ridgeH / 2, -half / 2, 0, color, { frame, rx: -a, density: DENSITY.roof });
    addBox(kit, "roof", len + 0.04, 0.075, 0.1, 0, eaveY + ridgeH + 0.015, 0, 0, ridgeColor ?? shade(color, 0.78), { frame, density: DENSITY.roof });
  } else {
    const half = w / 2 + overhang, rl = Math.hypot(half, ridgeH), a = Math.atan2(ridgeH, half);
    const len = d + 2 * overhang;
    addBox(kit, "roof", rl, L, len, half / 2, eaveY + ridgeH / 2, 0, 0, color, { frame, rz: -a, density: DENSITY.roof });
    addBox(kit, "roof", rl, L, len, -half / 2, eaveY + ridgeH / 2, 0, 0, color, { frame, rz: a, density: DENSITY.roof });
    addBox(kit, "roof", 0.1, 0.075, len + 0.04, 0, eaveY + ridgeH + 0.015, 0, 0, ridgeColor ?? shade(color, 0.78), { frame, density: DENSITY.roof });
  }
  return ridgeH;
}

/** A wall panel with an arched opening cut through it. Shape lies in local XY, extruded along Z. */
export function archPanelGeometry(w, h, thick, openW, openH, archH, den = DENSITY.stone) {
  // The wall rectangle starts a little below y=0 and the arched opening starts just inside
  // that: a hole whose edge lies on the outer contour makes the triangulator produce NaNs.
  const BASE = -0.35;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, BASE); shape.lineTo(w / 2, BASE); shape.lineTo(w / 2, h); shape.lineTo(-w / 2, h); shape.closePath();
  const ow = Math.min(openW, w - 0.04), spring = Math.max(0.02, openH - archH), r = Math.min(ow / 2, archH);
  const hole = new THREE.Path();
  hole.moveTo(-r, BASE + 0.04);
  hole.lineTo(-r, spring);
  hole.absarc(0, spring, r, Math.PI, 0, true);
  hole.lineTo(r, BASE + 0.04);
  hole.closePath();
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, -thick / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * den, uv.getY(i) * den);
  return g;
}
export function addArchPanel(kit, bucket, w, h, thick, openW, openH, archH, x, y, z, yaw, color, opts = {}) {
  const g = archPanelGeometry(w, h, thick, openW, openH, archH, opts.density ?? DENSITY[bucket] ?? 0.56);
  kit.add(bucket, g, makeMatrix(opts, x, y, z, yaw), color);
}

/** A round crenellated tower with a projecting parapet ring. Returns top y. */
export function addRoundTower(kit, frame, x, z, baseY, r, h, color, opts = {}) {
  const seg = opts.seg ?? 12;
  const yaw = opts.yaw ?? 0;
  const f = { m: frame.m.clone().multiply(new THREE.Matrix4().makeTranslation(x, baseY, z)), frame: frame.m.clone().multiply(new THREE.Matrix4().makeTranslation(x, baseY, z)) };
  // simpler: compute a sub-frame at (x, baseY, z)
  const sf = { m: frame.m.clone().multiply(new THREE.Matrix4().makeTranslation(x, baseY, z)), x: 0, y: 0, z: 0, yaw: 0 };
  const plinthH = 0.28;
  addCyl(kit, "stone", r * 1.07, r * 1.13, plinthH + 0.5, seg, 0, plinthH / 2 - 0.25, 0, shade(color, 0.92), { frame: sf });
  addCyl(kit, "stone", r, r * 1.02, h - plinthH, seg, 0, plinthH + (h - plinthH) / 2, 0, color, { frame: sf });
  // corbelled parapet
  const pr = r * 1.14;
  addCyl(kit, "stone", pr, r * 0.98, 0.14, seg, 0, h - 0.16, 0, shade(color, 1.06), { frame: sf });
  addCyl(kit, "stone", opts.open ? pr - 0.04 : 0.001, pr - 0.04, 0.03, seg, 0, h - 0.07, 0, shade(color, 0.85), { frame: sf, open: true });
  const merlons = opts.merlons ?? 10;
  for (let i = 0; i < merlons; i++) {
    const a = (i / merlons) * TAU + yaw;
    const mw = (TAU * pr / merlons) * 0.55;
    addBox(kit, "stone", mw, 0.19, 0.11, Math.cos(a) * (pr - 0.045), h - 0.03, Math.sin(a) * (pr - 0.045), -a + Math.PI / 2, shade(color, 1.04), { frame: sf });
  }
  if (opts.roof) {
    const capH = opts.roofH ?? r * 1.9;
    addCyl(kit, "roof", 0.03, pr * 0.98, 0.08, seg, 0, h + 0.02, 0, shade(opts.roof, 0.8), { frame: sf });
    addCone(kit, "roof", pr * 0.96, capH, seg, 0, h + 0.05 + capH / 2, 0, opts.roof, { frame: sf, thetaStart: yaw });
    addCyl(kit, "painted", 0.015, 0.02, 0.3, 5, 0, h + 0.05 + capH + 0.1, 0, opts.finial ?? 0xcaa24a, { frame: sf, density: 1 });
  }
  return h + (opts.roof ? (opts.roofH ?? r * 1.9) + 0.2 : 0.2);
}

/** Square crenellated tower. */
export function addSquareTower(kit, frame, x, z, baseY, w, h, color, opts = {}) {
  const sf = { m: frame.m.clone().multiply(new THREE.Matrix4().makeTranslation(x, baseY, z)), x: 0, y: 0, z: 0, yaw: 0 };
  const yaw = opts.yaw ?? 0;
  addBox(kit, "stone", w * 1.1, 0.45, w * 1.1, 0, -0.02, 0, yaw, shade(color, 0.9), { frame: sf });
  addBox(kit, "stone", w, h, w, 0, h / 2, 0, yaw, color, { frame: sf });
  addBox(kit, "stone", w * 1.12, 0.16, w * 1.12, 0, h - 0.14, 0, yaw, shade(color, 1.05), { frame: sf });
  const pr = w * 1.12, mw = w * 0.2, md = 0.1;
  const half = pr / 2 - md / 2;
  for (const s of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      addBox(kit, "stone", mw, 0.2, md, i * pr * 0.34, h + 0.04, s * half, yaw, shade(color, 1.03), { frame: sf, yaw });
      addBox(kit, "stone", md, 0.2, mw, s * half, h + 0.04, i * pr * 0.34, yaw, shade(color, 1.03), { frame: sf, yaw });
    }
  }
  if (opts.roof) {
    const rh = opts.roofH ?? w * 1.25;
    addCone(kit, "roof", pr * 0.74, rh, 4, 0, h + 0.02 + rh / 2, 0, opts.roof, { frame: sf, yaw: yaw + Math.PI / 4 });
    addCyl(kit, "painted", 0.015, 0.02, 0.24, 5, 0, h + rh + 0.14, 0, opts.finial ?? 0xcaa24a, { frame: sf });
  }
  return h + (opts.roof ? (opts.roofH ?? w * 1.25) + 0.25 : 0.25);
}

/** Flat ribbon following a polyline on the XZ plane. Points: [{x,z}], yFn(x,z) gives ground height. */
export function ribbonGeometry(points, width, yFn, {
  lift = 0.04, uvDensity = 0.8, closed = false, widthFn = null, colorFn = null, uAcross = null, taper = 0, doubleSided = false,
} = {}) {
  const pts = points.slice();
  const n = pts.length;
  const pos = [], uvs = [], cols = [];
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const total = cum[n - 1] || 1;
  const vert = (i, side) => {
    const p0 = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], p1 = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let tx = p1.x - p0.x, tz = p1.z - p0.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const nx = -tz, nz = tx;
    const w = (widthFn ? widthFn(cum[i] / total, i) : width) * 0.5;
    const x = pts[i].x + nx * w * side, z = pts[i].z + nz * w * side;
    return { x, y: yFn(x, z) + lift, z, v: cum[i] * uvDensity, u: side < 0 ? 0 : (uAcross ?? width * uvDensity) };
  };
  const pushVert = (v) => {
    pos.push(v.x, v.y, v.z); uvs.push(v.u, v.v);
    const c = colorFn ? colorFn(v.x, v.z) : null;
    if (c) cols.push(c.r, c.g, c.b); else cols.push(1, 1, 1);
  };
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = vert(i, -1), b = vert(i, 1), c = vert((i + 1) % n, 1), d = vert((i + 1) % n, -1);
    // winding so the face normal points up (+Y)
    pushVert(a); pushVert(b); pushVert(c);
    pushVert(a); pushVert(c); pushVert(d);
    if (doubleSided) { pushVert(a); pushVert(c); pushVert(b); pushVert(a); pushVert(d); pushVert(c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

export function pickWeighted(rng, items) {
  let total = 0; for (const it of items) total += it.w ?? 1;
  let r = rng.next() * total;
  for (const it of items) { r -= it.w ?? 1; if (r <= 0) return it; }
  return items[items.length - 1];
}

/** Flat disc (ellipse when rx!=rz) lying on the ground, textured by world size. */
export function addDisc(kit, bucket, rx, rz, x, y, z, color, opts = {}) {
  const g = new THREE.CircleGeometry(1, opts.seg ?? 44);
  g.rotateX(-Math.PI / 2);
  g.scale(rx, 1, rz);
  const den = opts.density ?? DENSITY[bucket] ?? 1;
  const uv = g.attributes.uv, s = 2 * ((rx + rz) / 2) * den * (opts.uvScale ?? 1);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * s, uv.getY(i) * s);
  kit.add(bucket, g, makeMatrix(opts, x, y, z, opts.yaw ?? 0, opts.rx ?? 0, opts.rz ?? 0), color);
}

/** Window anchored at the wall surface in a sub-frame (local +Z pointing out of the wall). */
export function addWindow(kit, wf, ww, wh, rng, opts = {}) {
  const timber = opts.timber ?? 0x4a3222;
  const dayC = opts.glassDay ?? new THREE.Color("#26333c").multiplyScalar(rng.range(0.78, 1.12));
  addBox(kit, "timber", ww + 0.05, wh + 0.05, 0.03, 0, 0, 0.006, 0, opts.frameColor ?? timber, { frame: wf, density: 1.2 });
  addBox(kit, "glassDay", ww, wh, 0.014, 0, 0, 0.026, 0, dayC, { frame: wf });
  if (opts.lit) {
    const nightC = (opts.glassNight ?? new THREE.Color("#ffce78")).clone().multiplyScalar(opts.glow ?? rng.range(1.7, 2.4));
    addBox(kit, "glassNight", ww, wh, 0.014, 0, 0, 0.026, 0, nightC, { frame: wf });
  }
  if (opts.mullion !== false) {
    addBox(kit, "timber", Math.max(0.014, ww * 0.09), wh, 0.02, 0, 0, 0.036, 0, timber, { frame: wf, density: 1.2 });
    addBox(kit, "timber", ww, Math.max(0.014, wh * 0.075), 0.02, 0, 0, 0.036, 0, timber, { frame: wf, density: 1.2 });
  }
  if (opts.sill !== false) addBox(kit, "timber", ww + 0.11, 0.03, 0.07, 0, -wh / 2 - 0.036, 0.03, 0, opts.sillColor ?? timber, { frame: wf, density: 1.2 });
  if (opts.shutters) {
    const sw = ww * 0.4, col = opts.shutterColor ?? 0x566a55;
    for (const s of [-1, 1]) addBox(kit, "timber", sw, wh + 0.025, 0.026, s * (ww / 2 + sw / 2 + 0.018), 0, 0.024, 0, col, { frame: wf, density: 1.2 });
  }
  if (opts.flowerbox) {
    addBox(kit, "timber", ww + 0.06, 0.05, 0.065, 0, -wh / 2 - 0.07, 0.05, 0, 0x4c3a28, { frame: wf, density: 1.2 });
    const cols = [0x6f8a48, 0x7f964f, opts.flower ?? 0xc9514a];
    for (let k = 0; k < 3; k++) {
      const c = new THREE.Color(cols[k === 1 ? 0 : rng.chance(0.5) ? 0 : 2 % cols.length]);
      addBlob(kit, "foliage", 0.036, 0, (k - 1) * (ww * 0.34), -wh / 2 - 0.03, 0.06 + rng.range(-0.01, 0.015), 1, 0.85, 1, c, { frame: wf, shadeLo: 0.8, shadeHi: 1.1 });
    }
  }
}

// ---- destructible-entity shader hook ---------------------------------------------------------
// Merged geometry carries an aEntity attribute. A 256x1 data texture holds 0 (alive) or 1
// (destroyed) per entity; the injected discard hides a whole building in the colour pass and in
// the custom depth material used by the shadow map. Nothing has to be re-merged to raze a town.
export const ENTITY_TEXTURE_SIZE = 256;
const ENTITY_V_HEAD = `attribute float aEntity;\nvarying float vEntity;`;
const ENTITY_F_HEAD = `uniform sampler2D uDestroyed;\nvarying float vEntity;`;
const ENTITY_DISCARD = `if (vEntity > 0.5 && texture2D(uDestroyed, vec2((vEntity + 0.5) / ${ENTITY_TEXTURE_SIZE}.0, 0.5)).r > 0.5) discard;`;
function injectEntityShaders(shader, shared, depthOnly = false) {
  shader.uniforms.uDestroyed = shared.uDestroyed;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${ENTITY_V_HEAD}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\nvEntity = aEntity;`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${ENTITY_F_HEAD}`)
    .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\n${ENTITY_DISCARD}`);
}
export function injectEntityDiscard(material, shared) {
  if (!shared?.uDestroyed) return material;
  material.onBeforeCompile = (shader) => injectEntityShaders(shader, shared, false);
  material.customProgramCacheKey = () => "diorama-entity-discard-v1";
  material.needsUpdate = true;
  return material;
}
export function createEntityState() {
  // RGBA bytes, one texel per entity; the red channel is 255 when destroyed (alpha is kept 255 too
  // so no driver can premultiply the texel away)
  const data = new Uint8Array(ENTITY_TEXTURE_SIZE * 4); // 0 = standing
  const texture = new THREE.DataTexture(data, ENTITY_TEXTURE_SIZE, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  const shared = { data, texture, uDestroyed: { value: texture } };
  shared.depthMat = makeEntityDepthMaterial(shared);
  return shared;
}
export function makeEntityDepthMaterial(shared) {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.onBeforeCompile = (shader) => injectEntityShaders(shader, shared, true);
  mat.customProgramCacheKey = () => "diorama-entity-depth-v1";
  return mat;
}

export function createMaterials(tex, destruction = null) {
  const std = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.92, metalness: 0, ...extra });
  const out = {
    plaster: std(tex.plaster, { roughness: 0.97 }),
    stone: std(tex.stone, { roughness: 0.94 }),
    roof: std(tex.roof, { roughness: 0.86 }),
    timber: std(tex.wood, { roughness: 0.9 }),
    cobble: std(tex.cobble, { roughness: 0.95 }),
    field: std(tex.furrow, { roughness: 1.0 }),
    foliage: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }),
    painted: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 }),
    glassDay: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glassNight: new THREE.MeshBasicMaterial({ vertexColors: true }),
    flameNight: new THREE.MeshBasicMaterial({ vertexColors: true }),
  };
  if (destruction) {
    for (const k of ["plaster", "stone", "roof", "timber", "painted", "glassDay", "glassNight"]) injectEntityDiscard(out[k], destruction);
  }
  return out;
}
export const DESTRUCTIBLE_BUCKETS = ["plaster", "stone", "roof", "timber", "painted", "glassDay", "glassNight"];
