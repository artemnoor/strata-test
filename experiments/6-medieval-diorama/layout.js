// Seeded town plan. Everything here is 2D (x, z) plus heights: the river, the keep's hill, the wall
// and gates, the crooked street network grown from gates and lanes, houses packed along frontages
// and infill, the market, outside fields, trees and torch spots. build.js turns the plan into meshes.
import * as THREE from "three";
import { Rng, townName } from "./rng.js";

export const TAU = Math.PI * 2;
export const WORLD = {
  R: 14.2, p: 4.2, depth: 4.9,
  wallC: { x: 0, z: -0.3 }, wallR0: 9.8, wallH: 1.0, wallT: 0.33,
  waterY: -0.2, channel: 0.48,
  plazaA: 2.34, plazaB: 1.94,
};
const { R, p, wallC, wallR0 } = WORLD;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

// ---- footprint of the earth chunk (superellipse with a hand-cut wobble) -----------------------
export function footR(theta) {
  const c = Math.abs(Math.cos(theta)), s = Math.abs(Math.sin(theta));
  const base = R / Math.pow(Math.pow(c, p) + Math.pow(s, p), 1 / p);
  return base * (1 + 0.016 * Math.sin(theta * 3 + 0.7) + 0.01 * Math.sin(theta * 7 + 0.3));
}
export function insideFoot(x, z, margin = 0) {
  const r = Math.hypot(x, z), th = Math.atan2(z, x);
  return r <= footR(th) - margin;
}

// ---- spatial index over line segments --------------------------------------------------------
export class SegGrid {
  constructor(cell = 1.5) { this.cell = cell; this.cells = new Map(); this.segs = []; this._seen = []; this._tok = 0; }
  _key(cx, cz) { return cx + ":" + cz; }
  add(ax, az, bx, bz, data) {
    const id = this.segs.length;
    this.segs.push({ ax, az, bx, bz, data });
    const c = this.cell;
    const x0 = Math.floor(Math.min(ax, bx) / c), x1 = Math.floor(Math.max(ax, bx) / c);
    const z0 = Math.floor(Math.min(az, bz) / c), z1 = Math.floor(Math.max(az, bz) / c);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = this._key(cx, cz);
      let arr = this.cells.get(k); if (!arr) this.cells.set(k, (arr = []));
      arr.push(id);
    }
  }
  /** Nearest segment within ring*cell of (x,z), or null. */
  query(x, z, ring = 1) {
    const c = this.cell, cx0 = Math.floor(x / c), cz0 = Math.floor(z / c);
    const tok = ++this._tok; let best = null;
    for (let cx = cx0 - ring; cx <= cx0 + ring; cx++) for (let cz = cz0 - ring; cz <= cz0 + ring; cz++) {
      const arr = this.cells.get(this._key(cx, cz)); if (!arr) continue;
      for (const id of arr) {
        if (this._seen[id] === tok) continue; this._seen[id] = tok;
        const s = this.segs[id];
        const vx = s.bx - s.ax, vz = s.bz - s.az;
        const l2 = vx * vx + vz * vz || 1e-9;
        let t = ((x - s.ax) * vx + (z - s.az) * vz) / l2; t = clamp(t, 0, 1);
        const px = s.ax + vx * t, pz = s.az + vz * t;
        const dx = x - px, dz = z - pz, d2 = dx * dx + dz * dz;
        if (!best || d2 < best.d2) {
          const l = Math.sqrt(l2);
          best = { d2, dist: Math.sqrt(d2), px, pz, tx: vx / l, tz: vz / l, t, data: s.data };
        }
      }
    }
    return best;
  }
}

export class Path {
  constructor(points, { closed = false, grid = null, data = null } = {}) {
    this.pts = points; this.closed = closed;
    this.cum = [0];
    const n = points.length, segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = points[i], b = points[(i + 1) % n];
      this.cum.push(this.cum[i] + Math.hypot(b.x - a.x, b.z - a.z));
      if (grid) grid.add(a.x, a.z, b.x, b.z, data ?? this);
    }
    this.len = this.cum[segs];
  }
  at(s) {
    if (this.closed) { s = ((s % this.len) + this.len) % this.len; } else s = clamp(s, 0, this.len);
    let lo = 0, hi = this.cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= s) lo = m; else hi = m; }
    const n = this.pts.length, a = this.pts[lo % n], b = this.pts[(lo + 1) % n];
    const segLen = this.cum[lo + 1] - this.cum[lo] || 1;
    const t = (s - this.cum[lo]) / segLen;
    const tx = (b.x - a.x) / segLen, tz = (b.z - a.z) / segLen;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx, tz };
  }
}

function smooth(ctrl, step = 0.32) {
  const curve = new THREE.CatmullRomCurve3(ctrl.map((q) => new THREE.Vector3(q.x, 0, q.z)), false, "centripetal", 0.5);
  const n = Math.max(2, Math.ceil(curve.getLength() / step));
  return curve.getSpacedPoints(n).map((v) => ({ x: v.x, z: v.z }));
}
function linePts(a, b, step = 0.3) {
  const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(len / step));
  const out = [];
  for (let i = 0; i <= n; i++) out.push({ x: lerp(a.x, b.x, i / n), z: lerp(a.z, b.z, i / n) });
  return out;
}
function joinPts(...lists) {
  const out = [];
  for (const list of lists) for (const q of list) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(last.x - q.x, last.z - q.z) > 0.04) out.push(q);
  }
  return out;
}
const v2 = (x, z) => ({ x, z });
const add2 = (a, b) => ({ x: a.x + b.x, z: a.z + b.z });
const sub2 = (a, b) => ({ x: a.x - b.x, z: a.z - b.z });
const mul2 = (a, k) => ({ x: a.x * k, z: a.z * k });
const len2 = (a) => Math.hypot(a.x, a.z);
const norm2 = (a) => { const l = len2(a) || 1; return { x: a.x / l, z: a.z / l }; };
const perp2 = (a) => ({ x: -a.z, z: a.x });
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const lerp2 = (a, b, t) => ({ x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t) });

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, zi = poly[i].z, xj = poly[j].x, zj = poly[j].z;
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}
function distToSeg(x, z, a, b) {
  const vx = b.x - a.x, vz = b.z - a.z, l2 = vx * vx + vz * vz || 1;
  const t = clamp(((x - a.x) * vx + (z - a.z) * vz) / l2, 0, 1);
  return Math.hypot(x - (a.x + vx * t), z - (a.z + vz * t));
}

// ---- orientation helpers --------------------------------------------------------------------
function rectAxes(yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // local +X maps to (c, -s), local +Z maps to (s, c)
  return [{ x: c, z: -s }, { x: s, z: c }];
}
function localToWorldRect(x, z, yaw, lx, lz) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
}
function houseSamples(x, z, yaw, w, d, shrink = 0) {
  const hw = w / 2 - shrink, hd = d / 2 - shrink;
  return [[0, 0], [-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd], [0, hd], [0, -hd], [-hw, 0], [hw, 0]]
    .map(([lx, lz]) => localToWorldRect(x, z, yaw, lx, lz));
}
function rectsOverlap(a, b, margin = 0.07) {
  const ax = a.axes, bx = b.axes, dx = b.x - a.x, dz = b.z - a.z;
  for (const axis of [ax[0], ax[1], bx[0], bx[1]]) {
    const dist = Math.abs(dx * axis.x + dz * axis.z);
    const ra = a.hw * Math.abs(ax[0].x * axis.x + ax[0].z * axis.z) + a.hd * Math.abs(ax[1].x * axis.x + ax[1].z * axis.z);
    const rb = b.hw * Math.abs(bx[0].x * axis.x + bx[0].z * axis.z) + b.hd * Math.abs(bx[1].x * axis.x + bx[1].z * axis.z);
    if (dist > ra + rb + margin) return false;
  }
  return true;
}
function pointInRect(x, z, r, margin = 0) {
  const dx = x - r.x, dz = z - r.z;
  const lx = dx * r.axes[0].x + dz * r.axes[0].z;
  const lz = dx * r.axes[1].x + dz * r.axes[1].z;
  return Math.abs(lx) <= r.hw + margin && Math.abs(lz) <= r.hd + margin;
}

// ---- main generator -------------------------------------------------------------------------
export function generateLayout(seed) {
  const planRng = new Rng(`${seed}:plan`);
  const name = townName(new Rng(`${seed}:name`));

  const side = planRng.sign();
  const keepH = 1.08 + planRng.range(-0.08, 0.12);
  const kc = v2(-side * (3.65 + planRng.range(-0.22, 0.22)), -5.15 + planRng.range(-0.22, 0.18));
  const cc = v2(side * (2.22 + planRng.range(-0.22, 0.26)), -2.95 + planRng.range(-0.22, 0.2));
  const mc = v2(-side * (0.78 + planRng.range(-0.22, 0.22)), 1.18 + planRng.range(-0.25, 0.25));
  const keepYaw = Math.atan2(mc.x - kc.x, mc.z - kc.z);
  const cathYaw = Math.atan2(mc.x - cc.x, mc.z - cc.z);
  const keepOut = v2(kc.x + Math.sin(keepYaw) * 1.6, kc.z + Math.cos(keepYaw) * 1.6);

  // irregular ring of walls
  const wp1 = planRng.range(0, TAU), wp2 = planRng.range(0, TAU);
  const wallR = (th) => wallR0 + 0.22 * Math.sin(3 * th + wp1) + 0.11 * Math.sin(5 * th + wp2);
  const wallPoint = (th, extra = 0) => { const r = wallR(th) + extra; return v2(wallC.x + Math.cos(th) * r, wallC.z + Math.sin(th) * r); };

  const gateJ = () => planRng.range(-0.085, 0.085);
  const gates = [
    { id: "front", angle: Math.PI / 2 + gateJ(), openW: 1.04, grand: true },
    { id: "right", angle: gateJ(), openW: 1.0, river: true },
    { id: "left", angle: Math.PI + gateJ(), openW: 1.0 },
    { id: "back", angle: -Math.PI / 2 + gateJ(), openW: 0.98 },
  ].map((g) => {
    const pos = wallPoint(g.angle), d = v2(Math.cos(g.angle), Math.sin(g.angle));
    return { ...g, x: pos.x, z: pos.z, dir: d, tangent: v2(-d.z, d.x), yaw: Math.atan2(d.x, d.z) };
  });

  // ---- river ---------------------------------------------------------------------------------
  const rivOff = planRng.range(-0.3, 0.3), rph1 = planRng.range(0, TAU), rph2 = planRng.range(0, TAU);
  const riverX = (z) => side * (
    6.3 + rivOff + 0.52 * Math.sin(z * 0.3 + rph1) + 0.3 * Math.sin(z * 0.63 + rph2)
    - (z > 7 ? (z - 7) * 0.12 : 0) + (z < -8 ? -(-z - 8) * 0.11 : 0)
  );
  const riverPts = [];
  for (let z = -16.4; z <= 16.4; z += 0.15) {
    const x = riverX(z);
    if (insideFoot(x, z, 0.004)) riverPts.push(v2(x, z));
  }
  // push the two river ends exactly to the cut edge of the chunk
  for (const end of [riverPts[0], riverPts[riverPts.length - 1]]) {
    const th = Math.atan2(end.z, end.x), rr = footR(th) + 0.03;
    end.x = Math.cos(th) * rr; end.z = Math.sin(th) * rr;
  }
  const riverGrid = new SegGrid(1.5);
  const riverPath = new Path(riverPts, { grid: riverGrid });
  const river = {
    side, pts: riverPts, path: riverPath, grid: riverGrid,
    halfAt(x, z) { const rc = Math.hypot(x - wallC.x, z - wallC.z); return 1.05 + 0.25 * clamp((rc - 8.7) / 2.6, 0, 1); },
    nearest(x, z) {
      const n = riverGrid.query(x, z, 2);
      if (!n) return { dist: 99, px: x, pz: z, tx: 0, tz: 1, half: 1.3 };
      return { dist: n.dist, px: n.px, pz: n.pz, tx: n.tx, tz: n.tz, half: this.halfAt(n.px, n.pz) };
    },
  };

  // ---- terrain -------------------------------------------------------------------------------
  function baseHeight(x, z) {
    const rc = Math.hypot(x - wallC.x, z - wallC.z), th = Math.atan2(z - wallC.z, x - wallC.x);
    const out = smoothstep(wallR(th) + 0.3, wallR(th) + 2.9, rc);
    let h = (0.05 * Math.sin(x * 0.31 + 1.2) * Math.sin(z * 0.27 + 0.4) + 0.03 * Math.sin((x + z) * 0.42 + 2.1)) * (0.28 + 0.72 * out);
    h += out * 0.065 * Math.sin(x * 0.47 + 0.6) * Math.cos(z * 0.39 + 1.1);
    const dk = Math.hypot(x - kc.x, z - kc.z);
    h += keepH * (1 - smoothstep(1.88, 3.06, dk));
    return h;
  }
  function channel(x, z) {
    const rc = Math.hypot(x - wallC.x, z - wallC.z);
    if (rc > 11.8 && Math.abs(x) > 9.5) { /* still inside grid range; quick reject only far corner */ }
    const n = river.nearest(x, z);
    const f = 1 - smoothstep(n.half - 0.22, n.half + 0.58, n.dist);
    return WORLD.channel * f;
  }
  function heightAt(x, z) { return baseHeight(x, z) - channel(x, z); }

  // ---- streets -------------------------------------------------------------------------------
  const rngRoads = new Rng(`${seed}:roads`);
  const rngLanes = new Rng(`${seed}:lanes`);
  const roads = [];
  const roadGrid = new SegGrid(1.5);
  let roadId = 0;
  function addRoad(pts, kind, width, extra = {}) {
    const road = { id: roadId++, kind, width, pts, ...extra };
    road.path = new Path(pts, { closed: !!extra.closed, grid: roadGrid, data: road });
    road.marginStart = extra.marginStart ?? 0.35;
    roads.push(road);
    return road;
  }

  const rEllipse = (angle) => (WORLD.plazaA * WORLD.plazaB) / Math.hypot(WORLD.plazaB * Math.cos(angle), WORLD.plazaA * Math.sin(angle));
  function ringPoint(dir) {
    const d = norm2(dir), a = Math.atan2(d.z, d.x), r = rEllipse(a);
    return v2(mc.x + d.x * r, mc.z + d.z * r);
  }
  function ringDir(point) { return norm2(sub2(point, mc)); }

  // plaza ring lane
  const ringPts = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU, r = rEllipse(a);
    ringPts.push(v2(mc.x + Math.cos(a) * r, mc.z + Math.sin(a) * r));
  }
  const ringRoad = addRoad(ringPts, "ring", 0.7, { closed: true, marginStart: 0.25 });

  function scoreCurve(pts, allowRiver = false) {
    let score = 0;
    for (let i = 2; i < pts.length - 2; i++) {
      const q = pts[i];
      const dk = dist2(q, kc); if (dk < 3.12) score += 40 * (3.12 - dk);
      const dc = dist2(q, cc); if (dc < 2.0) score += 40 * (2.0 - dc);
      const rc = Math.hypot(q.x - wallC.x, q.z - wallC.z), th = Math.atan2(q.z - wallC.z, q.x - wallC.x);
      if (rc > wallR(th) - 0.85) score += 40 * (rc - (wallR(th) - 0.85));
      if (!allowRiver) {
        const rn = river.nearest(q.x, q.z);
        if (rn.dist < rn.half + 0.68) score += 40 * (rn.half + 0.68 - rn.dist);
      }
    }
    return score;
  }
  function gateCurve(a, b, extra = {}) {
    const ab = sub2(b, a), l = len2(ab) || 1, perp = perp2({ x: ab.x / l, z: ab.z / l });
    const bends = [0.2, -0.2, 0.45, -0.45, 0.72, -0.72, 0.98, -0.98];
    let best = null;
    for (const bend of bends) {
      // a five-point sine-shaped drift keeps streets crooked without tight, house-blocking kinks
      const j1 = rngRoads.range(-0.06, 0.06), j2 = rngRoads.range(-0.06, 0.06), j3 = rngRoads.range(-0.06, 0.06);
      const c1 = add2(lerp2(a, b, 0.25), mul2(perp, bend * 0.62 + j1));
      const c2 = add2(lerp2(a, b, 0.5), mul2(perp, bend * 1.0 + j2));
      const c3 = add2(lerp2(a, b, 0.75), mul2(perp, bend * 0.62 + j3));
      const pts = smooth([a, c1, c2, c3, b], 0.3);
      const sc = scoreCurve(pts);
      if (!best || sc < best.sc) best = { pts, sc, bend };
    }
    return best.pts;
  }

  const bridges = [];
  let riverGate = null;
  for (const g of gates) {
    const A = v2(g.x - g.dir.x * 0.56, g.z - g.dir.z * 0.56);
    const hub = ringPoint(sub2(A, mc));
    if (g.river) {
      // this gate lies across the river from the market: march straight at the hub and bridge the crossing
      let cross = null;
      for (let u = 0.16; u <= 0.86; u += 0.03) {
        const q = lerp2(A, hub, u), rn = river.nearest(q.x, q.z);
        if (!cross || rn.dist < cross.dist) cross = { dist: rn.dist, px: rn.px, pz: rn.pz, tx: rn.tx, tz: rn.tz };
      }
      const C = v2(cross.px, cross.pz);
      let n = norm2(perp2(v2(cross.tx, cross.tz)));
      if ((hub.x - C.x) * n.x + (hub.z - C.z) * n.z < 0) n = mul2(n, -1);
      const hw = river.halfAt(C.x, C.z), halfLen = hw + 0.95, bw = 0.92;
      const bStart = sub2(C, mul2(n, halfLen)), bEnd = add2(C, mul2(n, halfLen));
      const ab = sub2(bStart, A), perpA = perp2(norm2(ab));
      const pre = smooth([A, add2(lerp2(A, bStart, 0.5), mul2(perpA, rngRoads.range(-0.16, 0.16))), bStart], 0.3);
      const ab2 = sub2(hub, bEnd), perpB = perp2(norm2(ab2));
      const post = smooth([bEnd, add2(lerp2(bEnd, hub, 0.5), mul2(perpB, rngRoads.range(-0.18, 0.18))), hub], 0.3);
      const mid = linePts(bStart, bEnd, 0.28);
      const pts = joinPts(pre, mid, post);
      addRoad(pts, "main", bw, { gate: g.id, marginStart: 0.95, bridge: true });
      const bridge = { center: C, dir: n, perp: perp2(n), start: bStart, end: bEnd, halfLen, width: bw, halfW: hw, gate: g.id };
      bridges.push(bridge); riverGate = { gate: g, bridge };
    } else {
      const pts = gateCurve(A, hub);
      addRoad(pts, "main", 0.9, { gate: g.id, marginStart: 0.95 });
    }
  }

  // market ring -> cathedral forecourt
  const cathFrontDir = v2(Math.sin(cathYaw), Math.cos(cathYaw));
  const cathTarget = add2(cc, mul2(cathFrontDir, 2.22));
  {
    const a = ringPoint(sub2(cathTarget, mc));
    const ab = sub2(cathTarget, a), perp = perp2(norm2(ab));
    const bend = rngRoads.range(-0.35, 0.35);
    const pts = smooth([a, add2(lerp2(a, cathTarget, 0.5), mul2(perp, bend)), cathTarget], 0.3);
    addRoad(pts, "lane", 0.76, { id: "cath", marginStart: 0.4 });
  }
  // market ring -> keep ramp, climbing the hill from the town side
  const keepFrontDir = v2(Math.sin(keepYaw), Math.cos(keepYaw));
  const rampGate = add2(kc, mul2(keepFrontDir, 1.86));
  const rampFoot = add2(kc, mul2(keepFrontDir, 3.2));
  {
    const a = ringPoint(sub2(rampFoot, mc));
    const ab = sub2(rampFoot, a), perp = perp2(norm2(ab));
    const pts = smooth([a, add2(lerp2(a, rampFoot, 0.52), mul2(perp, rngRoads.range(-0.3, 0.3))), rampFoot, add2(lerp2(rampFoot, rampGate, 0.5), mul2(perp, 0.08)), rampGate], 0.28);
    // trim the ramp at the walkable entry to the drawbridge
    addRoad(pts, "ramp", 0.6, { marginStart: 0.3 });
  }

  // lanes hugging the inside of the wall, in arcs between gates
  const gateSorted = gates.slice().sort((a, b) => a.angle - b.angle);
  for (let gi = 0; gi < gateSorted.length; gi++) {
    const a0 = gateSorted[gi].angle, a1 = gateSorted[(gi + 1) % gateSorted.length].angle + (gi === gateSorted.length - 1 ? TAU : 0);
    let run = [];
    const flush = () => {
      if (run.length >= 4) {
        const pts = run.slice();
        if (Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) > 0.9) {
          addRoad(pts, "lane", 0.6, { marginStart: 0.3 });
        }
      }
      run = [];
    };
    for (let th = a0 + 0.18; th <= a1 - 0.18; th += 0.046) {
      const r = wallR(th) - 1.62, q = v2(wallC.x + Math.cos(th) * r, wallC.z + Math.sin(th) * r);
      const rn = river.nearest(q.x, q.z);
      const ok = dist2(q, kc) > 3.16 && dist2(q, cc) > 2.3 && dist2(q, mc) > 2.6 && rn.dist > rn.half + 1.02;
      if (ok) run.push(q); else flush();
    }
    flush();
  }

  // grown branch lanes
  const branchRng = new Rng(`${seed}:branches`);
  let branches = 0;
  for (let attempt = 0; attempt < 44 && branches < 6; attempt++) {
    const pool = roads.filter((r) => (r.kind === "main" || (r.kind === "lane" && r.branch)) && !r.closed);
    const src = branchRng.pick(pool.length ? pool : roads.filter((r) => r.kind === "ring"));
    const s = branchRng.range(0.18, 0.82) * src.path.len;
    const p = src.path.at(s);
    const t = v2(p.tx, p.tz), nrm = perp2(t);
    const sgn = branchRng.sign();
    let dir = norm2(add2(mul2(nrm, sgn), mul2(t, branchRng.range(-0.55, 0.55))));
    const start = add2(v2(p.x, p.z), mul2(dir, src.width / 2 + 0.04));
    const pts = [start];
    let cur = start, ok = true, travelled = 0, connected = false;
    for (let step = 0; step < 24; step++) {
      const turn = branchRng.range(-0.14, 0.14);
      const c = Math.cos(turn), sn = Math.sin(turn);
      dir = norm2(v2(dir.x * c - dir.z * sn, dir.x * sn + dir.z * c));
      const nxt = add2(cur, mul2(dir, 0.36));
      travelled += 0.36;
      const rc = Math.hypot(nxt.x - wallC.x, nxt.z - wallC.z), ang = Math.atan2(nxt.z - wallC.z, nxt.x - wallC.x);
      const rn = river.nearest(nxt.x, nxt.z);
      let bad = rc > wallR(ang) - 1.1 || dist2(nxt, kc) < 3.18 || dist2(nxt, cc) < 2.34 || dist2(nxt, mc) < 2.62 || rn.dist < rn.half + 0.98;
      if (bad) { ok = travelled > 1.05; break; }
      const nr = roadGrid.query(nxt.x, nxt.z, 1);
      if (nr && travelled > 0.9 && nr.dist < 0.62) {
        // only connect if it is not our source or a parallel neighbour; overlapping roads look wrong
        if (nr.data !== src && nr.dist < 0.42) { pts.push(nxt); connected = true; break; }
        if (nr.data === src) { bad = true; break; }
      }
      cur = nxt; pts.push(nxt);
      // jitter one last point so curves bend
      if (step % 4 === 3) pts[pts.length - 1] = add2(cur, mul2(perp2(dir), branchRng.range(-0.08, 0.08)));
    }
    const end = pts[pts.length - 1];
    const length = len2(sub2(end, start));
    if (ok && length > 1.15) {
      addRoad(pts, "lane", 0.56, { marginStart: 0.22, branch: true });
      branches++;
    }
  }

  // outer dirt roads from every gate to the edge of the chunk
  const dirtRng = new Rng(`${seed}:dirt`);
  const outerRoads = [];
  for (const g of gates) {
    const start = add2(v2(g.x, g.z), mul2(g.dir, 0.62));
    const baseAng = Math.atan2(start.z, start.x) + dirtRng.range(-0.1, 0.1);
    const edge = mul2(v2(Math.cos(baseAng), Math.sin(baseAng)), footR(baseAng) - 0.14);
    const ab = sub2(edge, start), perp = perp2(norm2(ab));
    const bend = dirtRng.range(-0.55, 0.55) + 0.3;
    const mid = add2(lerp2(start, edge, 0.52), mul2(perp, bend));
    const pts = smooth([start, mid, edge], 0.34);
    const road = addRoad(pts, "dirt", 0.5, { gateOut: g.id, marginStart: 0.1 });
    outerRoads.push(road);
  }

  // a little timber footbridge out in the fields, where the river runs outside the wall
  let outerBridge = null;
  {
    const cands = river.pts.map((q, i) => ({ q, i })).filter(({ q }) => q.z > 6.8 && q.z < 10.5 && Math.hypot(q.x - wallC.x, q.z - wallC.z) > wallR0 + 1.5 && insideFoot(q.x, q.z, 0.9));
    if (cands.length) {
      const pick = cands[Math.floor(cands.length * 0.5)];
      const idx = Math.min(river.pts.length - 2, Math.max(1, pick.i));
      const a = river.pts[idx - 1], b = river.pts[idx + 1], t = norm2(sub2(b, a)), nrm = perp2(t);
      const hw = river.halfAt(pick.q.x, pick.q.z), hl = hw + 0.62;
      outerBridge = { center: pick.q, dir: nrm, halfLen: hl, width: 0.5, halfW: hw };
      // dirt paths at both ends so the bridge does not lead nowhere
      const e1 = add2(pick.q, mul2(nrm, hl + 0.05)), e2 = sub2(pick.q, mul2(nrm, hl + 0.05));
      for (const [e, sgn] of [[e1, 1], [e2, -1]]) {
        const far = add2(e, mul2(nrm, sgn * 1.6));
        if (insideFoot(far.x, far.z, 0.45)) addRoad(smooth([e, add2(lerp2(e, far, 0.5), mul2(t, dirtRng.range(-0.15, 0.15))), far], 0.32), "dirt", 0.36, { marginStart: 0.1, small: true });
      }
    }
  }

  // ---- windmill site -------------------------------------------------------------------------
  const millRng = new Rng(`${seed}:mill`);
  const millAng = (side > 0 ? Math.PI - 0.5 : 0.5) + millRng.range(-0.1, 0.1);
  const millDir = v2(Math.cos(millAng), Math.sin(millAng));
  const millR = footR(millAng) - 2.55;
  const windmill = {
    x: millDir.x * millR, z: millDir.z * millR,
    yaw: Math.atan2(-millDir.x, -millDir.z) + millRng.range(-0.3, 0.3),
    scale: 1.0,
  };
  windmill.y = heightAt(windmill.x, windmill.z);

  // ---- the besieger's catapult: outside the wall on the bank opposite the river, clear of the mill
  const catAng = (side > 0 ? Math.PI - 1.05 : 1.05) + millRng.range(-0.07, 0.07);
  const catR = footR(catAng) - 2.62;
  const catapult = { x: Math.cos(catAng) * catR, z: Math.sin(catAng) * catR };
  catapult.y = heightAt(catapult.x, catapult.z);
  catapult.homeYaw = Math.atan2(wallC.x - catapult.x, wallC.z - catapult.z);

  // ---- houses --------------------------------------------------------------------------------
  const rngHouses = new Rng(`${seed}:houses`);
  const rngInfill = new Rng(`${seed}:infill`);
  const houses = [];
  const houseGrid = new SegGrid(1.6); // reused as buckets only (we do not use segment queries)
  const hCells = new Map();
  function hAdd(h) {
    h.r = { x: h.x, z: h.z, yaw: h.yaw, hw: h.w / 2, hd: h.d / 2, axes: rectAxes(h.yaw) };
    houses.push(h);
    const cs = houseSamples(h.x, h.z, h.yaw, h.w, h.d, 0);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const q of cs) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
    const c = 1.5;
    for (let cx = Math.floor((x0 - 0.2) / c); cx <= Math.floor((x1 + 0.2) / c); cx++)
      for (let cz = Math.floor((z0 - 0.2) / c); cz <= Math.floor((z1 + 0.2) / c); cz++) {
        const k = cx + ":" + cz; let arr = hCells.get(k); if (!arr) hCells.set(k, (arr = [])); arr.push(h.r);
      }
  }
  function houseOverlaps(r, margin = 0.075) {
    const c = 1.5, cs = houseSamples(r.x, r.z, r.yaw, r.hw * 2, r.hd * 2, 0);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const q of cs) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
    const seen = new Set();
    for (let cx = Math.floor((x0 - 0.3) / c); cx <= Math.floor((x1 + 0.3) / c); cx++)
      for (let cz = Math.floor((z0 - 0.3) / c); cz <= Math.floor((z1 + 0.3) / c); cz++) {
        const arr = hCells.get(cx + ":" + cz); if (!arr) continue;
        for (const o of arr) { if (seen.has(o)) continue; seen.add(o); if (rectsOverlap(r, o, margin)) return true; }
      }
    return false;
  }
  const dbg = { fail: { wall: 0, zone: 0, river: 0, road: 0, bridge: 0, house: 0 }, attempts: 0, frontage: 0, infill: 0, roads: {} };
  function canPlaceHouse(x, z, yaw, w, d) {
    dbg.attempts++;
    const pts = houseSamples(x, z, yaw, w, d, 0.01);
    for (const q of pts) {
      const rc = Math.hypot(q.x - wallC.x, q.z - wallC.z), ang = Math.atan2(q.z - wallC.z, q.x - wallC.x);
      if (rc > wallR(ang) - 0.72) { dbg.fail.wall++; return false; }
      const mdx = q.x - mc.x, mdz = q.z - mc.z;
      if (dist2(q, kc) < 2.95 || dist2(q, cc) < 2.2 || (mdx * mdx) / (1.88 * 1.88) + (mdz * mdz) / (1.5 * 1.5) < 1) { dbg.fail.zone++; return false; }
      const rn = river.nearest(q.x, q.z);
      if (rn.dist < rn.half + 0.42) { dbg.fail.river++; return false; }
      const rd = roadGrid.query(q.x, q.z, 1);
      if (rd && rd.dist < rd.data.width / 2 - 0.02) { dbg.fail.road++; return false; }
      for (const b of bridges) {
        const dx = q.x - b.center.x, dz = q.z - b.center.z;
        const al = dx * b.dir.x + dz * b.dir.z, pe = dx * b.perp.x + dz * b.perp.z;
        if (Math.abs(al) < b.halfLen + 0.36 && Math.abs(pe) < b.width / 2 + 0.28) { dbg.fail.bridge++; return false; }
      }
    }
    const r = { x, z, yaw, hw: w / 2, hd: d / 2, axes: rectAxes(yaw) };
    if (houseOverlaps(r)) { dbg.fail.house++; return false; }
    return true;
  }

  let houseId = 0;
  const roadsForFrontage = roads.filter((r) => ["ring", "main", "lane"].includes(r.kind)).sort((a, b) => {
    const pri = { ring: 0, main: 1, lane: 2 }; return pri[a.kind] - pri[b.kind];
  });
  dbg.frontageRoads = [];
  for (const road of roadsForFrontage) {
    if (houses.length >= 124) break;
    const roadDbg = { kind: road.kind, gate: road.gate || road.id || "", len: +road.path.len.toFixed(2), before: houses.length, tries: 0, fails: { wall: 0, zone: 0, river: 0, road: 0, bridge: 0, house: 0 } };
    const failSnap = { ...dbg.fail };
    for (const sideSign of [-1, 1]) {
      // houses face the plaza ring from the outside only: the square itself stays open
      if (road.kind === "ring" && sideSign > 0) continue;
      let s = road.marginStart + rngHouses.range(0, 0.25);
      const endLimit = road.path.len - (road.closed ? 0.15 : 0.42);
      let guard = 0;
      while (s < endLimit && guard++ < 100 && houses.length < 140) {
        roadDbg.tries++;
        if (rngHouses.chance(road.kind === "lane" ? 0.14 : 0.07)) { s += rngHouses.range(0.35, 0.7); continue; }
        const p0 = road.path.at(s);
        let w = rngHouses.range(0.7, 1.16) * (road.kind === "lane" ? 0.92 : 1.02);
        let d = rngHouses.range(0.66, 0.88);
        const tryPlace = (sideSgn) => {
          const p = p0;
          const nrm = mul2(perp2(v2(p.tx, p.tz)), sideSgn);
          const yaw = Math.atan2(-nrm.x, -nrm.z);
          const place = (ww, dd, dt) => {
            const pp = add2(v2(p.x, p.z), mul2(v2(p.tx, p.tz), dt));
            const c = add2(pp, mul2(nrm, road.width / 2 + dd / 2 + 0.05));
            if (!canPlaceHouse(c.x, c.z, yaw, ww, dd)) return null;
            return { x: c.x, z: c.z, yaw, w: ww, d: dd };
          };
          let placed = place(w, d, 0);
          if (!placed) {
            const sw = w * 0.82, sd = d * 0.86;
            placed = place(sw, sd, 0) || place(sw, sd, 0.13) || place(sw, sd, -0.13);
          }
          return placed;
        };
        const placed = tryPlace(sideSign);
        if (placed) {
          hAdd({ id: houseId++, ...placed, by: "frontage" });
          dbg.frontage++;
          s += placed.w + rngHouses.range(0.06, 0.14);
        } else s += 0.28;
      }
    }
    roadDbg.placed = houses.length - roadDbg.before;
    for (const k of Object.keys(dbg.fail)) roadDbg.fails[k] = dbg.fail[k] - failSnap[k];
    dbg.frontageRoads.push(roadDbg);
  }
  // infill: small houses tucked behind the street frontages, turned to face the nearest lane
  {
    const step = 0.5;
    for (let gx = -10.4; gx <= 10.4; gx += step) for (let gz = -10.9; gz <= 9.2; gz += step) {
      if (houses.length >= 146) break;
      if (rngInfill.chance(0.24)) continue;
      const x = gx + rngInfill.range(-0.24, 0.24), z = gz + rngInfill.range(-0.24, 0.24);
      const nr = roadGrid.query(x, z, 3);
      let baseYaw;
      if (nr && nr.dist < 4.2) baseYaw = Math.atan2(nr.px - x, nr.pz - z) + rngInfill.range(-0.2, 0.2);
      else baseYaw = rngInfill.range(0, TAU);
      const tries = [baseYaw, baseYaw + Math.PI / 2, baseYaw - Math.PI / 2, baseYaw + Math.PI];
      const w = rngInfill.range(0.66, 1.02), d = rngInfill.range(0.64, 0.86);
      let done = false;
      for (const yaw of tries) {
        if (canPlaceHouse(x, z, yaw, w, d)) {
          hAdd({ id: houseId++, x, z, yaw, w, d, by: "infill" });
          dbg.infill++; done = true; break;
        }
      }
      if (done) continue;
      const yaw = baseYaw + rngInfill.range(-0.3, 0.3);
      if (canPlaceHouse(x, z, yaw, w * 0.8, d * 0.82)) {
        hAdd({ id: houseId++, x, z, yaw, w: w * 0.8, d: d * 0.82, by: "infill" });
        dbg.infill++;
      }
    }
  }
  dbg.roads = roads.map((r) => ({ kind: r.kind, len: +r.path.len.toFixed(1), n: houses.filter((h) => h.by === "frontage").length }));

  // ---- fields outside the wall -----------------------------------------------------------------
  const rngFields = new Rng(`${seed}:fields`);
  const fields = [];
  const wallOuterR = (phi) => {
    const dx = Math.cos(phi), dz = Math.sin(phi);
    let lo = 5, hi = 13;
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2, wx = dx * m - wallC.x, wz = dz * m - wallC.z;
      if (Math.hypot(wx, wz) < wallR(Math.atan2(wz, wx))) lo = m; else hi = m;
    }
    return lo;
  };
  const forestZones = [
    { ang: -Math.PI / 2 + rngFields.range(0.58, 0.82), width: 0.4 },
    { ang: -Math.PI / 2 - rngFields.range(0.58, 0.82), width: 0.4 },
  ];
  const inForestZone = (phi) => forestZones.some((fz) => Math.abs(angDiff(phi, fz.ang)) < fz.width * 0.62);
  const outerBridgeBad = (x, z, pad = 0.4) => outerBridge && Math.abs((x - outerBridge.center.x) * outerBridge.dir.x + (z - outerBridge.center.z) * outerBridge.dir.z) < outerBridge.halfLen + pad && Math.abs((x - outerBridge.center.x) * (-outerBridge.dir.z) + (z - outerBridge.center.z) * outerBridge.dir.x) < outerBridge.width / 2 + pad + 0.15;
  const cropTypes = [
    { id: "wheat", color: new THREE.Color("#e7c369"), weight: 0.26, rows: 0 },
    { id: "barley", color: new THREE.Color("#e9d78d"), weight: 0.16, rows: 0 },
    { id: "pasture", color: new THREE.Color("#96b262"), weight: 0.19, rows: 0 },
    { id: "plowed", color: new THREE.Color("#a37c5b"), weight: 0.21, rows: 0 },
    { id: "orchard", color: new THREE.Color("#9eb365"), weight: 0.18, rows: 0 },
  ];
  function fieldCellOk(pts, cellInfo) {
    for (const q of pts) {
      if (!insideFoot(q.x, q.z, 0.42)) return false;
      const phi = Math.atan2(q.z, q.x);
      if (Math.hypot(q.x, q.z) < wallOuterR(phi) + 0.78) return false;
      const rn = river.nearest(q.x, q.z);
      if (rn.dist < rn.half + 0.74) return false;
      const rd = roadGrid.query(q.x, q.z, 1);
      if (rd && rd.dist < rd.data.width / 2 + 0.46) return false;
      if (dist2(q, windmill) < 1.0) return false;
      if (dist2(q, catapult) < 1.65) return false;
      if (outerBridgeBad(q.x, q.z, 0.45)) return false;
    }
    // gatehouses project a little beyond the wall line
    for (const g of gates) if (Math.hypot(cellInfo.cx - g.x, cellInfo.cz - g.z) < 1.9) return false;
    return true;
  }
  let fieldId = 0;
  const sectorEdges = [];
  {
    let a = rngFields.range(0, 0.25);
    while (a < TAU - 0.25) {
      const width = Math.min(rngFields.range(0.32, 0.58), TAU - 0.25 - a);
      if (width > 0.25) sectorEdges.push([a, a + width]);
      a += width + rngFields.range(0.0, 0.05);
    }
  }
  for (const [a0, a1] of sectorEdges) {
    const phiMid = (a0 + a1) / 2;
    if (inForestZone(phiMid)) continue;
    const safeR1 = (th) => footR(th) - 0.52;
    let rOut = Math.min(safeR1(a0), safeR1(a1), safeR1(phiMid)) - 0.08;
    let rIn = wallOuterR(phiMid) + 0.92;
    // wall is not a perfect circle, so pull the inner radius out until the corners clear it
    for (let k = 0; k < 6; k++) {
      let ok = true;
      for (const ph of [a0, lerp(a0, a1, 0.33), lerp(a0, a1, 0.66), a1]) if (rIn < wallOuterR(ph) + 0.84) ok = false;
      if (ok) break; rIn += 0.12;
    }
    if (rOut - rIn < 1.15) continue;
    const rows = rOut - rIn > 2.65 ? 2 : 1;
    const rSplit = rows === 2 ? lerp(rIn, rOut, rngFields.range(0.42, 0.58)) : rOut;
    for (let row = 0; row < rows; row++) {
      const rr0 = row === 0 ? rIn : rSplit, rr1 = row === 0 ? rSplit : rOut;
      if (rr1 - rr0 < 0.7) continue;
      const rMid = (rr0 + rr1) / 2, arc = (a1 - a0) * rMid;
      const cols = arc > 3.3 ? 2 : 1;
      const splitFrac = cols === 2 ? rngFields.range(0.4, 0.6) : 1;
      const aSplit = lerp(a0, a1, splitFrac);
      for (let colIdx = 0; colIdx < cols; colIdx++) {
        const b0 = colIdx === 0 ? a0 : aSplit, b1 = colIdx === 0 ? aSplit : a1;
        const na = 4, nr = 2;
        const grid = [];
        const rj0 = rngFields.range(-0.1, 0.1), rj1 = rngFields.range(-0.1, 0.1), aj0 = rngFields.range(-0.015, 0.015), aj1 = rngFields.range(-0.015, 0.015);
        for (let ri = 0; ri <= nr; ri++) {
          const rowPts = [];
          for (let ci = 0; ci <= na; ci++) {
            const fu = ci / na, fv = ri / nr;
            const edgeA = ci === 0 || ci === na, edgeR = ri === 0 || ri === nr;
            let ang = lerp(b0, b1, fu) + (edgeA ? 0 : aj0 * (ci < na / 2 ? 1 : -1) * Math.sin(fv * Math.PI));
            let rad = lerp(rr0, rr1, fv) + (edgeR ? 0 : (ri < nr / 2 ? rj0 : rj1) * Math.sin(fu * Math.PI));
            if (ci === 0) ang = Math.min(ang, b0); if (ci === na) ang = Math.max(ang, b1);
            rowPts.push(v2(Math.cos(ang) * rad, Math.sin(ang) * rad));
          }
          grid.push(rowPts);
        }
        const cell = { a0: b0, a1: b1, r0: rr0, r1: rr1, rMid, phiMid: (b0 + b1) / 2 };
        const allPts = grid.flat();
        allPts.push(v2(Math.cos(cell.phiMid) * rMid, Math.sin(cell.phiMid) * rMid));
        if (!fieldCellOk(allPts, { cx: Math.cos(cell.phiMid) * rMid, cz: Math.sin(cell.phiMid) * rMid })) continue;
        // crop choice by weighted lottery
        let pick = rngFields.next(), acc = 0, crop = cropTypes[0];
        for (const ct of cropTypes) { acc += ct.weight; if (pick <= acc) { crop = ct; break; } }
        // keep orchards to the roomier outer row
        if (crop.id === "orchard" && (rMid - rIn) < 1.4) crop = cropTypes[0];
        const cellCol = crop.color.clone();
        cellCol.offsetHSL(rngFields.range(-0.025, 0.025), rngFields.range(-0.08, 0.08), rngFields.range(-0.05, 0.05));
        const poly = [];
        for (let ci = 0; ci <= na; ci++) poly.push(grid[nr][ci]);
        for (let ri = nr - 1; ri >= 0; ri--) poly.push(grid[ri][na]);
        for (let ci = na - 1; ci >= 0; ci--) poly.push(grid[0][ci]);
        for (let ri = 1; ri < nr; ri++) poly.push(grid[ri][0]);
        const f = { id: fieldId++, crop: crop.id, color: cellCol, grid, poly, a0: b0, a1: b1, r0: rr0, r1: rr1, rMid, reversed: rngFields.chance(0.5), hedge: rngFields.chance(0.55) };
        fields.push(f);
      }
    }
  }
  function pointInField(x, z, margin = 0.25) {
    for (const f of fields) {
      if (pointInPoly(x, z, f.poly)) return true;
      for (let i = 0; i < f.poly.length; i++) if (distToSeg(x, z, f.poly[i], f.poly[(i + 1) % f.poly.length]) < margin) return true;
    }
    return false;
  }
  // bilinear position inside a field's mesh grid
  function fieldPoint(f, u, v) {
    const g = f.grid, rows = g.length, cols = g[0].length;
    const fr = clamp(v, 0, 1) * (rows - 1), fc = clamp(u, 0, 1) * (cols - 1);
    const r0 = Math.floor(fr), c0 = Math.floor(fc), r1 = Math.min(rows - 1, r0 + 1), c1 = Math.min(cols - 1, c0 + 1);
    const tr = fr - r0, tc = fc - c0;
    const a = g[r0][c0], b = g[r0][c1], c = g[r1][c0], d = g[r1][c1];
    return v2(lerp(lerp(a.x, b.x, tc), lerp(c.x, d.x, tc), tr), lerp(lerp(a.z, b.z, tc), lerp(c.z, d.z, tc), tr));
  }
  const haystacks = [], orchardTrees = [];
  for (const f of fields) {
    if (f.crop === "wheat" || f.crop === "barley") {
      const n = f.crop === "wheat" ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const p = fieldPoint(f, rngFields.range(0.18, 0.82), rngFields.range(0.25, 0.78));
        if (insideFoot(p.x, p.z, 0.7) && !pointInField(p.x, p.z, 0.05)) continue;
        haystacks.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), s: rngFields.range(0.65, 1.05), rot: rngFields.range(0, TAU) });
      }
    } else if (f.crop === "orchard") {
      const cols = Math.max(2, Math.floor((f.a1 - f.a0) * f.rMid / 0.85)), rows = Math.max(2, Math.floor((f.r1 - f.r0) / 0.8));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const p = fieldPoint(f, (c + 0.5) / cols + rngFields.range(-0.05, 0.05), (r + 0.5) / rows + rngFields.range(-0.05, 0.05));
        orchardTrees.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z), s: rngFields.range(0.5, 0.72), tone: rngFields.next(), rot: rngFields.range(0, TAU) });
      }
    }
  }

  // ---- wall towers & water gates ---------------------------------------------------------------
  const rngTowers = new Rng(`${seed}:towers`);
  const towers = [];
  for (let i = 0; i < 8; i++) {
    const th = Math.PI / 8 + i * (Math.PI / 4) + rngTowers.range(-0.06, 0.06);
    if (gates.some((g) => Math.abs(angDiff(th, g.angle)) < 0.25)) continue;
    const pos = wallPoint(th);
    const rn = river.nearest(pos.x, pos.z);
    if (rn.dist < rn.half + 0.72) continue;
    const r = rngTowers.range(0.45, 0.56);
    towers.push({
      angle: th, x: pos.x, z: pos.z, y: heightAt(pos.x, pos.z), r,
      h: rngTowers.range(1.62, 2.02), style: i % 2 === 0 ? "round" : "square",
      roof: rngTowers.chance(0.42), roofH: rngTowers.range(0.55, 0.95),
      roofColor: side > 0 ? 0x5a6068 : 0xa94e35,
    });
  }
  // where the river slips through the wall: two water gates with a battlemented arch
  const waterGates = [];
  for (let i = 1; i < riverPts.length; i++) {
    const a = riverPts[i - 1], b = riverPts[i];
    const fa = Math.hypot(a.x - wallC.x, a.z - wallC.z) - wallR(Math.atan2(a.z - wallC.z, a.x - wallC.x));
    const fb = Math.hypot(b.x - wallC.x, b.z - wallC.z) - wallR(Math.atan2(b.z - wallC.z, b.x - wallC.x));
    if (fa * fb < 0 && Math.abs(fa) < 0.5) {
      const t = fa / (fa - fb), q = lerp2(a, b, t);
      const ang = Math.atan2(q.z - wallC.z, q.x - wallC.x);
      const dir = v2(Math.cos(ang), Math.sin(ang)), tan = perp2(dir);
      waterGates.push({ x: q.x, z: q.z, angle: ang, dir, tan, yaw: Math.atan2(tan.x, tan.z), halfW: river.halfAt(q.x, q.z), y: heightAt(q.x, q.z), roof: waterGates.length % 2 === 0 });
    }
  }

  // ---- trees and green pockets -----------------------------------------------------------------
  const rngTrees = new Rng(`${seed}:trees`);
  const trees = []; // {x,z,y,type,scale,tone,rot,inside}
  const treeSpots = [];
  function treeFree(x, z, minDist = 0.42) { for (const t of treeSpots) if (Math.hypot(t.x - x, t.z - z) < minDist) return false; return true; }
  function addTree(x, z, type, scale, minDist = 0.42, inside = false) {
    const tone = rngTrees.next(), rot = rngTrees.range(0, TAU);
    trees.push({ x, z, y: heightAt(x, z), type, scale, tone, rot, inside });
    treeSpots.push({ x, z });
  }
  function outsideTreeOk(x, z, { skipField = false, padRoad = 0.45 } = {}) {
    if (!insideFoot(x, z, 0.95)) return false;
    const phi = Math.atan2(z, x);
    if (Math.hypot(x, z) < wallOuterR(phi) + 1.0) return false;
    const rn = river.nearest(x, z); if (rn.dist < rn.half + 0.72) return false;
    const rd = roadGrid.query(x, z, 1); if (rd && rd.dist < rd.data.width / 2 + padRoad) return false;
    if (dist2({ x, z }, windmill) < 1.05) return false;
    if (dist2({ x, z }, catapult) < 1.85) return false;
    if (outerBridgeBad(x, z, 0.55)) return false;
    if (!skipField && pointInField(x, z, 0.3)) return false;
    return true;
  }
  // poplars along the river banks
  for (let i = 6; i < riverPts.length - 6; i += 11) {
    const q = riverPts[i], rn = river.nearest(q.x, q.z);
    if (Math.hypot(q.x - wallC.x, q.z - wallC.z) < wallR0 + 1.2) continue;
    for (const sgn of [-1, 1]) {
      if (rngTrees.chance(0.3)) continue;
      const n = mul2(perp2(v2(rn.tx, rn.tz)), sgn);
      const x = q.x + n.x * (rn.half + 0.86 + rngTrees.range(0, 0.22)), z = q.z + n.z * (rn.half + 0.86 + rngTrees.range(0, 0.22));
      if (outsideTreeOk(x, z) && treeFree(x, z, 0.6)) addTree(x, z, "poplar", rngTrees.range(0.82, 1.12), 0.5);
    }
  }
  // forest clumps in the two reserved back sectors
  for (const fz of forestZones) {
    for (let k = 0; k < 30; k++) {
      const ang = fz.ang + rngTrees.range(-fz.width / 2, fz.width / 2);
      const r = rngTrees.range(wallOuterR(ang) + 1.15, footR(ang) - 1.05);
      const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
      if (!outsideTreeOk(x, z, { skipField: true }) || !treeFree(x, z, 0.48)) continue;
      addTree(x, z, rngTrees.chance(0.52) ? "pine" : "oak", rngTrees.range(0.8, 1.28), 0.45);
    }
  }
  // scattered field-edge trees, hedgerow oaks and the odd pine
  for (let k = 0; k < 260 && trees.length < 150; k++) {
    const ang = rngTrees.range(0, TAU), r = rngTrees.range(9.8, 16.4);
    const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
    if (!outsideTreeOk(x, z) || !treeFree(x, z, 0.55)) continue;
    const type = rngTrees.chance(0.14) ? "pine" : rngTrees.chance(0.16) ? "bush" : "oak";
    addTree(x, z, type, type === "bush" ? rngTrees.range(0.6, 0.9) : rngTrees.range(0.72, 1.08), 0.5);
  }
  // inside the wall: small garden trees in leftover pockets, pines on the keep's hill
  const gardenSpots = [];
  {
    let guard = 0;
    for (let gx = -9.5; gx <= 9.5 && gardenSpots.length < 16; gx += 0.62) for (let gz = -10; gz <= 8.6 && gardenSpots.length < 16; gz += 0.62) {
      if (rngTrees.chance(0.74)) continue;
      const x = gx + rngTrees.range(-0.24, 0.24), z = gz + rngTrees.range(-0.24, 0.24);
      const rc = Math.hypot(x - wallC.x, z - wallC.z), ang = Math.atan2(z - wallC.z, x - wallC.x);
      if (rc > wallR(ang) - 1.2) continue;
      const dk = dist2({ x, z }, kc);
      if (dk < 1.95 || dk > 3.1) { if (dk < 3.1) continue; }
      if (dist2({ x, z }, cc) < 2.38 || dist2({ x, z }, mc) < 2.6) continue;
      const rn = river.nearest(x, z); if (rn.dist < rn.half + 0.6) continue;
      const rd = roadGrid.query(x, z, 1); if (rd && rd.dist < rd.data.width / 2 + 0.38) continue;
      let bad = false;
      for (const h of houses) if (pointInRect(x, z, h.r, 0.28)) { bad = true; break; }
      if (bad) continue;
      if (gardenSpots.some((g) => Math.hypot(g.x - x, g.z - z) < 0.9)) continue;
      const type = rngTrees.chance(0.45) ? "bush" : rngTrees.chance(0.45) ? "fruit" : "oak";
      const spot = { x, z, type, scale: type === "oak" ? rngTrees.range(0.62, 0.84) : rngTrees.range(0.58, 0.82), tone: rngTrees.next(), rot: rngTrees.range(0, TAU), y: heightAt(x, z), inside: true, garden: true };
      gardenSpots.push(spot); trees.push(spot); treeSpots.push({ x, z });
    }
    // a few pines and boulders on the keep's slope
    for (let k = 0; k < 14; k++) {
      const a = rngTrees.range(0, TAU), r = rngTrees.range(2.12, 2.86);
      const x = kc.x + Math.cos(a) * r, z = kc.z + Math.sin(a) * r;
      if (dist2({ x, z }, cc) < 2.35) continue;
      const rd = roadGrid.query(x, z, 1); if (rd && rd.dist < rd.data.width / 2 + 0.35) continue;
      const rn = river.nearest(x, z); if (rn.dist < rn.half + 0.8) continue;
      if (!treeFree(x, z, 0.7)) continue;
      addTree(x, z, rngTrees.chance(0.62) ? "pine" : "bush", rngTrees.range(0.62, 0.9), 0.6, true);
    }
  }

  // ---- torches and lantern posts -----------------------------------------------------------------
  const torches = [];
  for (const g of gates) {
    for (const sgn of [-1, 1]) {
      const p = add2(add2(v2(g.x, g.z), mul2(g.dir, 0.3)), mul2(g.tangent, sgn * (g.openW / 2 + 0.27)));
      torches.push({ x: p.x, z: p.z, kind: "gate", gate: g.id, h: 0.72, side: sgn, dir: g.dir, tangent: g.tangent });
    }
  }
  for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
    torches.push({ x: mc.x + Math.cos(a) * 1.7, z: mc.z + Math.sin(a) * 1.34, kind: "market", post: true, h: 0 });
  }
  for (const b of bridges) {
    for (const sgn of [-1, 1]) {
      const base = sgn < 0 ? b.start : b.end, q = add2(base, mul2(b.perp, 0.34));
      torches.push({ x: q.x, z: q.z, kind: "bridge", post: true, h: 0.12 });
    }
  }
  const keepTorch = (lx, lz) => { const p = localToWorldRect(kc.x, kc.z, keepYaw, lx, lz); return p; };
  for (const sgn of [-1, 1]) { const p = keepTorch(sgn * 0.42, 1.74); torches.push({ x: p.x, z: p.z, kind: "keep", h: 0.7, y0: keepH }); }
  const cathTorch = (lx, lz) => localToWorldRect(cc.x, cc.z, cathYaw, lx, lz);
  for (const sgn of [-1, 1]) { const p = cathTorch(sgn * 0.78, 1.32); torches.push({ x: p.x, z: p.z, kind: "cath", h: 0.62, y0: heightAt(cc.x, cc.z) }); }
  { const p = localToWorldRect(windmill.x, windmill.z, windmill.yaw, 0.36, 0.44); torches.push({ x: p.x, z: p.z, kind: "mill", post: true, h: 0 }); }
  for (const wg of waterGates) {
    for (const sgn of [-1, 1]) {
      const p = add2(v2(wg.x, wg.z), mul2(wg.tan, sgn * (wg.halfW + 0.36)));
      torches.push({ x: p.x, z: p.z, kind: "water", h: 0.68 });
    }
  }

  // ---- chimney / life origins are decided in build, plan returns plain lists ---------------------
  return {
    seed, name, side, keepH, hillH: keepH,
    kc, cc, mc, keepYaw, cathYaw, keepOut, gates, wallC, wallR, wallPoint, wallOuterR, wp1, wp2,
    river, riverGate, bridges, outerBridge, windmill, catapult, forestZones,
    debug: dbg, roads, outerRoads, ringRoad, gateSorted, bridgesAll: bridges, waterGates, towers,
    houses, fields, haystacks, orchardTrees, trees, gardenSpots,
    torches, heightAt, baseHeight, smoothstep, footR, insideFoot,
  };
}

export const PLAN_HELPERS = { pointInPoly, distToSeg, localToWorldRect, rectAxes, clamp, lerp, smoothstep, lerp2, add2, sub2, mul2, norm2, perp2, dist2, angDiff };
