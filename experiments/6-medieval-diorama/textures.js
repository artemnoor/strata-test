// Every surface in the diorama is painted onto a canvas at load: ashlar blocks, roof tiles, cobbles,
// plaster, timber, furrows, the cut-away strata of the earth chunk and the town's heraldry.
// Textures are neutral where vertex colours tint them, and coloured only for the strata and flags.
import * as THREE from "three";
import { Rng } from "./rng.js";

const TAU = Math.PI * 2;

function canvas2d(w, h = w) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")];
}

function makeLattice(cells, seed) {
  const a = new Float32Array(cells * cells);
  let s = seed >>> 0;
  for (let i = 0; i < a.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    a[i] = s / 4294967296;
  }
  return a;
}
function sampleLattice(a, cells, u, v) {
  // u, v in tile units
  const x = u * cells, y = v * cells;
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % cells) + cells) % cells, x1 = (x0 + 1) % cells;
  const y0 = ((yi % cells) + cells) % cells, y1 = (y0 + 1) % cells;
  const a00 = a[y0 * cells + x0], a10 = a[y0 * cells + x1];
  const a01 = a[y1 * cells + x0], a11 = a[y1 * cells + x1];
  return (a00 * (1 - sx) + a10 * sx) * (1 - sy) + (a01 * (1 - sx) + a11 * sx) * sy;
}
/** Tileable fbm sampled with u, v in [0, 1). */
function fbmFn(seed, baseCells = 4, octaves = 4) {
  const layers = [];
  let s = seed >>> 0, cells = baseCells;
  for (let i = 0; i < octaves; i++) {
    layers.push({ a: makeLattice(cells, s), cells, amp: 0.5 ** i });
    cells *= 2; s = (Math.imul(s, 747796405) + 2891336453) >>> 0;
  }
  const norm = layers.reduce((n, l) => n + l.amp, 0);
  return (u, v) => {
    let out = 0;
    for (const l of layers) out += l.amp * sampleLattice(l.a, l.cells, u, v);
    return out / norm;
  };
}

function pixelPass(ctx, w, h, fn) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  let k = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) {
    const out = fn(d[k], d[k + 1], d[k + 2], x / w, y / h, x, y);
    d[k] = Math.max(0, Math.min(255, out[0]));
    d[k + 1] = Math.max(0, Math.min(255, out[1]));
    d[k + 2] = Math.max(0, Math.min(255, out[2]));
    d[k + 3] = 255; // keep the canvas opaque: zero alpha premultiplies the pixels to black
  }
  ctx.putImageData(img, 0, 0);
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function clamped(ctx, x, w, size, draw) {
  draw(x);
  if (x < w) draw(x + size);
  if (x + w > size) draw(x - size);
}

// ---- plaster ---------------------------------------------------------------------------------
function plasterTexture(aniso) {
  const S = 256;
  const [c, ctx] = canvas2d(S);
  const n1 = fbmFn(111, 4, 4), n2 = fbmFn(222, 16, 3), n3 = fbmFn(333, 48, 2);
  ctx.fillStyle = "#e9e3d6"; ctx.fillRect(0, 0, S, S);
  pixelPass(ctx, S, S, (r, g, b, u, v) => {
    const a = n1(u, v), bb = n2(u, v), cc = n3(u, v);
    const f = 0.82 + a * 0.24 + (bb - 0.5) * 0.08 + (cc - 0.5) * 0.05;
    // rare warmer, darker patches where the limewash has weathered
    const patch = Math.max(0, a - 0.62) * 0.55;
    return [230 * f * (1 - patch * 0.1), 222 * f * (1 - patch * 0.17), 206 * f * (1 - patch * 0.3)];
  });
  const rng = new Rng("plaster-streaks");
  ctx.lineCap = "round";
  for (let i = 0; i < 22; i++) {
    const x = rng.range(0, S), y = rng.range(0, S * 0.6), len = rng.range(20, 90);
    const grd = ctx.createLinearGradient(0, y, 0, y + len);
    grd.addColorStop(0, "rgba(92,80,62,0.10)"); grd.addColorStop(1, "rgba(92,80,62,0)");
    ctx.strokeStyle = grd; ctx.lineWidth = rng.range(1, 4);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rng.range(-3, 3), y + len); ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    let x = rng.range(0, S), y = rng.range(0, S);
    ctx.strokeStyle = "rgba(74,62,48,0.22)"; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 7; k++) { x += rng.range(-9, 9); y += rng.range(4, 12); ctx.lineTo(x, y); }
    ctx.stroke();
  }
  return c;
}

// ---- stone ashlar ----------------------------------------------------------------------------
function stoneTexture(aniso) {
  const S = 256;
  const [c, ctx] = canvas2d(S);
  const rng = new Rng("ashlar");
  ctx.fillStyle = "#5f584e"; ctx.fillRect(0, 0, S, S);
  const rows = 6, rh = S / rows;
  for (let r = 0; r < rows; r++) {
    const widths = []; let sum = 0;
    while (sum < S - 30) { const w = rng.range(58, 104); widths.push(w); sum += w; }
    const scale = S / sum; const ws = widths.map((w) => w * scale);
    let x = r % 2 ? rng.range(0, ws[0]) : 0;
    const y = r * rh;
    for (const w0 of ws) {
      const w = w0;
      const tone = rng.range(0.8, 1.03), warm = rng.range(-6, 8);
      const col = [200 * tone + warm, 190 * tone + warm * 0.4, 172 * tone - warm * 0.5];
      clamped(ctx, x, w, S, (xx) => {
        ctx.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
        roundRect(ctx, xx + 2, y + 2, w - 4, rh - 4, 3); ctx.fill();
        // sunlit top lip and shaded underside
        ctx.fillStyle = "rgba(255,246,226,0.16)"; ctx.fillRect(xx + 4, y + 2.5, w - 8, 2.2);
        ctx.fillStyle = "rgba(40,32,24,0.22)"; ctx.fillRect(xx + 3, y + rh - 5, w - 6, 3);
        if (rng.chance(0.28)) {
          ctx.strokeStyle = "rgba(50,42,34,0.3)"; ctx.lineWidth = 0.8;
          ctx.beginPath(); let cx = xx + rng.range(12, w - 12), cy = y + rng.range(8, rh - 14);
          ctx.moveTo(cx, cy);
          for (let k = 0; k < 4; k++) { cx += rng.range(-8, 8); cy += rng.range(3, 8); ctx.lineTo(cx, cy); }
          ctx.stroke();
        }
      });
      x += w;
    }
  }
  const n1 = fbmFn(1717, 8, 3), n2 = fbmFn(9191, 40, 2);
  pixelPass(ctx, S, S, (r, g, b, u, v) => {
    const f = 0.86 + n1(u, v) * 0.2 + (n2(u, v) - 0.5) * 0.09;
    const grime = Math.max(0, v - 0.55) * 0.15;
    return [r * f * (1 - grime), g * f * (1 - grime), b * f * (1 - grime * 0.7)];
  });
  return c;
}

// ---- roof tiles ------------------------------------------------------------------------------
function roofTexture(aniso) {
  const S = 256;
  const [c, ctx] = canvas2d(S);
  const rng = new Rng("roof-tiles");
  ctx.fillStyle = "#4c4036"; ctx.fillRect(0, 0, S, S);
  const rows = 9, rh = S / rows, tw = 19;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    const off = (r % 2) * tw * 0.5;
    for (let k = -1; k < S / tw + 1; k++) {
      const x = k * tw + off;
      const tone = rng.range(0.74, 1.03), warm = rng.range(-5, 9);
      const col = [212 * tone + warm, 199 * tone + warm * 0.35, 181 * tone - warm * 0.4];
      clamped(ctx, x, tw, S, (xx) => {
        ctx.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
        // a plain tile: slightly wider at the tail, soft rounded lip
        ctx.beginPath();
        ctx.moveTo(xx + 0.8, y + 1); ctx.lineTo(xx + tw - 0.8, y + 1);
        ctx.lineTo(xx + tw - 1.5, y + rh - 5);
        ctx.quadraticCurveTo(xx + tw - 1, y + rh - 1, xx + tw * 0.5, y + rh - 0.7);
        ctx.quadraticCurveTo(xx + 1, y + rh - 1, xx + 1.5, y + rh - 5);
        ctx.closePath(); ctx.fill();
        // moulded top highlight + cast shadow from next course
        ctx.fillStyle = "rgba(255,248,230,0.2)"; ctx.fillRect(xx + 2, y + 1.6, tw - 4, 2);
        ctx.fillStyle = "rgba(30,22,18,0.28)"; ctx.fillRect(xx + 1, y + rh - 4.4, tw - 2, 3);
        ctx.fillStyle = "rgba(30,22,18,0.22)"; ctx.fillRect(xx + 0.3, y + 2, 1.6, rh - 6);
      });
    }
  }
  const n1 = fbmFn(4242, 8, 3), n2 = fbmFn(3131, 32, 2);
  pixelPass(ctx, S, S, (r, g, b, u, v) => {
    const f = 0.86 + n1(u, v) * 0.2 + (n2(u, v) - 0.5) * 0.1;
    // lichen / soot gathers toward the lower edge of each course
    const lip = (v * rows) % 1;
    const moss = Math.max(0, n1(u + 0.37, v + 0.11) - 0.58) * 0.5 * Math.max(0, lip - 0.55);
    return [r * f * (1 - moss * 0.2), g * f * (1 - moss * 0.05), b * f * (1 - moss * 0.35)];
  });
  return c;
}

// ---- cobbles ---------------------------------------------------------------------------------
function cobbleTexture(aniso) {
  const S = 256;
  const [c, ctx] = canvas2d(S);
  const rng = new Rng("cobbles");
  ctx.fillStyle = "#564e44"; ctx.fillRect(0, 0, S, S);
  const rows = 7, rh = S / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    let x = rng.range(0, 20);
    while (x < S - 8) {
      const w = rng.range(20, 38), h = rh * rng.range(0.72, 0.9);
      const tone = rng.range(0.76, 1.02), warm = rng.range(-7, 7);
      const col = [204 * tone + warm, 194 * tone + warm * 0.4, 176 * tone - warm * 0.4];
      clamped(ctx, x, w, S, (xx) => {
        ctx.fillStyle = `rgb(${(col[0] * 0.72) | 0},${(col[1] * 0.72) | 0},${(col[2] * 0.72) | 0})`;
        ctx.beginPath(); ctx.ellipse(xx + w / 2, y + rh * 0.56, w / 2, h / 2 + 1.4, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
        ctx.beginPath(); ctx.ellipse(xx + w / 2, y + rh * 0.48, w / 2 - 2, h / 2 - 1.5, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "rgba(255,248,232,0.18)";
        ctx.beginPath(); ctx.ellipse(xx + w / 2 - w * 0.14, y + rh * 0.38, w * 0.22, h * 0.16, -0.2, 0, TAU); ctx.fill();
      });
      x += w * rng.range(0.9, 1.02);
    }
  }
  const n1 = fbmFn(612, 8, 3), n2 = fbmFn(613, 40, 2);
  pixelPass(ctx, S, S, (r, g, b, u, v) => {
    const f = 0.84 + n1(u, v) * 0.24 + (n2(u, v) - 0.5) * 0.1;
    const dirt = Math.max(0, n1(u + 0.4, v + 0.2) - 0.6) * 0.35;
    return [r * f * (1 - dirt * 0.1), g * f * (1 - dirt * 0.17), b * f * (1 - dirt * 0.3)];
  });
  return c;
}

// ---- timber ----------------------------------------------------------------------------------
function woodTexture() {
  const S = 256;
  const [c, ctx] = canvas2d(S);
  const rng = new Rng("oak");
  ctx.fillStyle = "#8e7252"; ctx.fillRect(0, 0, S, S);
  const planks = 6, pw = S / planks;
  for (let p = 0; p < planks; p++) {
    const x = p * pw, tone = rng.range(0.84, 1.08);
    ctx.fillStyle = `rgb(${(196 * tone) | 0},${(166 * tone) | 0},${(124 * tone) | 0})`;
    ctx.fillRect(x + 1.5, 0, pw - 3, S);
    ctx.fillStyle = "rgba(40,24,12,0.45)"; ctx.fillRect(x, 0, 2, S);
    ctx.fillStyle = "rgba(255,228,180,0.14)"; ctx.fillRect(x + 2, 0, 1.4, S);
    for (let k = 0; k < 26; k++) {
      const gx = x + rng.range(5, pw - 5);
      ctx.strokeStyle = rng.chance(0.55) ? "rgba(70,42,20,0.2)" : "rgba(255,222,172,0.14)";
      ctx.lineWidth = rng.range(0.5, 1.6);
      ctx.beginPath();
      const y0 = rng.range(-30, S), len = rng.range(40, 180), ph = rng.range(0, TAU), amp = rng.range(0.5, 2.2);
      for (let t = 0; t <= 12; t++) {
        const yy = y0 + (len * t) / 12, xx = gx + Math.sin(ph + t * 0.5) * amp;
        if (t === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    if (rng.chance(0.6)) {
      const kx = x + rng.range(8, pw - 8), ky = rng.range(20, S - 20);
      const g = ctx.createRadialGradient(kx, ky, 1, kx, ky, 7);
      g.addColorStop(0, "rgba(50,28,12,0.75)"); g.addColorStop(1, "rgba(50,28,12,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(kx, ky, 5, 8, 0, 0, TAU); ctx.fill();
    }
  }
  const n = fbmFn(881, 16, 2);
  pixelPass(ctx, S, S, (r, g, b, u, v) => {
    const f = 0.9 + n(u, v) * 0.16;
    return [r * f, g * f, b * f];
  });
  return c;
}

// ---- ground and furrows ----------------------------------------------------------------------
function groundTexture() {
  const S = 256;
  const [c, ctx] = canvas2d(S);
  const n1 = fbmFn(1201, 6, 4), n2 = fbmFn(1202, 24, 3), n3 = fbmFn(1203, 64, 2);
  pixelPass(ctx, S, S, (r, g, b, u, v) => {
    const a = n1(u, v), bb = n2(u, v), cc = n3(u, v);
    const f = 0.86 + a * 0.24 + (bb - 0.5) * 0.13 + (cc - 0.5) * 0.09;
    return [236 * f, 232 * f, 214 * f];
  });
  return c;
}

function furrowTexture() {
  const S = 256;
  const [c, ctx] = canvas2d(S);
  const n1 = fbmFn(1401, 8, 3), n2 = fbmFn(1402, 48, 2), n3 = fbmFn(1403, 3, 2);
  pixelPass(ctx, S, S, (r, g, b, u, v) => {
    const warp = (n1(u, v) - 0.5) * 0.12;
    const ridge = 0.5 + 0.5 * Math.cos((u + warp) * TAU * 10);
    const f = 0.7 + ridge * 0.32 + (n2(u, v) - 0.5) * 0.15 + (n3(u, v) - 0.5) * 0.08;
    const tip = ridge > 0.82 ? 0.07 : 0;
    return [(236 * f + tip * 80), (230 * f + tip * 90), (210 * f + tip * 40)];
  });
  return c;
}

// ---- the cut-away earth chunk ---------------------------------------------------------------
function strataTexture() {
  const S = 512;
  const [c, ctx] = canvas2d(S, S);
  const rng = new Rng("strata-v3");
  const layers = [
    [0.000, [64, 46, 31]],   // turf root mat
    [0.036, [108, 70, 42]],  // dark loam
    [0.115, [196, 114, 62]], // iron-rich clay
    [0.265, [226, 172, 104]],// sand
    [0.405, [172, 92, 56]],  // red clay
    [0.535, [152, 138, 122]],// broken rock / rubble
    [0.705, [124, 116, 108]],// grey bedded rock
    [0.845, [86, 84, 92]],   // slate
    [1.001, [56, 54, 64]],
  ];
  const boundary = [0, 0.05, 0.14, 0.30, 0.435, 0.565, 0.745, 0.875, 1.05];
  const n1 = fbmFn(2101, 4, 4), n2 = fbmFn(2102, 16, 3), n3 = fbmFn(2103, 64, 2);
  pixelPass(ctx, S, S, (r, g, b, u, v, x, y) => {
    // wavy, horizontally seamless strata (integer frequencies in u)
    const wav = Math.sin(u * TAU * 2 + 0.4) * 0.028 + Math.sin(u * TAU * 5 + 1.3) * 0.014 + Math.sin(u * TAU * 9 + v * 9) * 0.006;
    let li = 0;
    for (let i = 1; i < boundary.length; i++) if (v > boundary[i] + wav * (i < 3 ? 1.3 : 0.8)) li = i;
    const col0 = layers[li][1], col1 = layers[Math.min(layers.length - 1, li + 1)][1];
    const top = boundary[li] + wav, bot = boundary[li + 1] + wav;
    const edge = Math.min((v - top) / Math.max(0.001, bot - top), (bot - v) / Math.max(0.001, bot - top));
    const mix = li > 0 && edge < 0.1 ? 0.45 : 0;
    const a = n1(u, v), bb = n2(u, v), cc = n3(u, v);
    const bed = li >= 5 ? Math.sin(v * TAU * 26 + a * 5) * 0.06 + Math.sin(v * TAU * 11 + u * 18) * 0.04 : 0;
    const f = 0.84 + (a - 0.5) * 0.34 + (bb - 0.5) * 0.22 + (cc - 0.5) * 0.12 + bed;
    const cr = (col0[0] * (1 - mix) + col1[0] * mix);
    const cg = (col0[1] * (1 - mix) + col1[1] * mix);
    const cb = (col0[2] * (1 - mix) + col1[2] * mix);
    // topsoil flecks
    const fleck = li <= 1 && cc > 0.74 ? 0.35 : 0;
    return [cr * f + fleck * 70, cg * f + fleck * 40, cb * f + fleck * 10];
  });
  // embedded pebbles and stones, wrapped across the horizontal seam
  const pebble = (x, y, rx, ry, rot, col) => {
    for (const dx of [-S, 0, S]) {
      const xx = x + dx;
      if (xx < -30 || xx > S + 30) continue;
      ctx.fillStyle = "rgba(20,14,10,0.35)";
      ctx.beginPath(); ctx.ellipse(xx + 2, y + 2.5, rx + 1, ry + 1.2, rot, 0, TAU); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(xx, y, rx, ry, rot, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(255,240,214,0.2)";
      ctx.beginPath(); ctx.ellipse(xx - rx * 0.25, y - ry * 0.3, rx * 0.5, ry * 0.35, rot, 0, TAU); ctx.fill();
    }
  };
  for (let i = 0; i < 46; i++) {
    const y = rng.range(S * 0.3, S * 0.97), x = rng.range(0, S);
    const rx = rng.range(4, 17), ry = rng.range(2.5, 8);
    const g = rng.int(96, 150);
    pebble(x, y, rx, ry, rng.range(-0.5, 0.5), `rgb(${g + rng.range(-10, 14) | 0},${g - 5},${g - 14})`);
  }
  // roots reaching down from the turf
  for (let i = 0; i < 16; i++) {
    let x = rng.range(0, S), y = rng.range(0, S * 0.05);
    ctx.strokeStyle = "rgba(38,26,16,0.62)"; ctx.lineWidth = rng.range(0.8, 2.2); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x, y);
    const segs = rng.int(3, 7), drift = rng.range(-4, 4);
    for (let k = 0; k < segs; k++) { x += drift + rng.range(-5, 5); y += rng.range(7, 16); ctx.lineTo(x, y); }
    ctx.stroke();
  }
  // hairline cracks through the rock
  for (let i = 0; i < 9; i++) {
    let x = rng.range(0, S), y = rng.range(S * 0.4, S * 0.82);
    ctx.strokeStyle = "rgba(16,14,14,0.5)"; ctx.lineWidth = rng.range(0.7, 1.5);
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += rng.range(-10, 12); y += rng.range(5, 15); ctx.lineTo(x, y); }
    ctx.stroke();
  }
  return c;
}

// ---- heraldry --------------------------------------------------------------------------------
const HERALDRY = [
  { p: "#8f2f2b", m: "#e2b453" }, // crimson & gold
  { p: "#274866", m: "#e7d6ab" }, // azure & parchment
  { p: "#2f5a42", m: "#d9b052" }, // forest & gold
  { p: "#5b2c4f", m: "#e3c47c" }, // plum & gold
  { p: "#7a3b1f", m: "#ecdcb8" }, // umber & bone
  { p: "#1f3c4a", m: "#d58a45" }, // deep teal & copper
  { p: "#a3442e", m: "#f0dfbe" }, // vermilion & cream
];
function drawFlag(design, pal, rng) {
  const S = 128;
  const [c, ctx] = canvas2d(S);
  const { p, m } = pal;
  ctx.fillStyle = p; ctx.fillRect(0, 0, S, S);
  ctx.lineJoin = "miter";
  if (design === "cross") {
    ctx.fillStyle = m; ctx.fillRect(0, S * 0.41, S, S * 0.18); ctx.fillRect(S * 0.41, 0, S * 0.18, S);
    ctx.fillStyle = p; ctx.fillRect(S * 0.47, S * 0.45, S * 0.06, S * 0.1); ctx.fillRect(S * 0.45, S * 0.47, S * 0.1, S * 0.06);
    ctx.fillStyle = m; [[0.16, 0.16], [0.84, 0.16], [0.16, 0.84], [0.84, 0.84]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(S * x, S * y, 7, 0, TAU); ctx.fill(); });
  } else if (design === "chevron") {
    ctx.fillStyle = m; ctx.beginPath(); ctx.moveTo(0, S * 0.72); ctx.lineTo(S * 0.5, S * 0.28); ctx.lineTo(S, S * 0.72); ctx.lineTo(S, S * 0.94); ctx.lineTo(S * 0.5, S * 0.5); ctx.lineTo(0, S * 0.94); ctx.closePath(); ctx.fill();
    ctx.fillStyle = m; [0.22, 0.5, 0.78].forEach((x) => { ctx.beginPath(); ctx.arc(S * x, S * 0.17, 6, 0, TAU); ctx.fill(); });
  } else if (design === "paly") {
    for (let i = 0; i < 6; i++) if (i % 2 === 0) { ctx.fillStyle = m; ctx.fillRect(S * i / 6, 0, S / 6, S); }
    ctx.fillStyle = p; ctx.fillRect(0, 0, S * 0.34, S * 0.32); ctx.fillStyle = m; ctx.fillRect(S * 0.08, S * 0.08, S * 0.18, S * 0.16);
  } else if (design === "bend") {
    ctx.fillStyle = m; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(S * 0.34, 0); ctx.lineTo(S, S * 0.66); ctx.lineTo(S, S); ctx.lineTo(S * 0.66, S); ctx.lineTo(0, S * 0.34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = p; [[0.78, 0.2], [0.22, 0.8]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(S * x, S * y, 8, 0, TAU); ctx.fill(); });
  } else if (design === "tower") {
    ctx.fillStyle = m;
    ctx.fillRect(S * 0.35, S * 0.38, S * 0.3, S * 0.48);
    [0.32, 0.48, 0.64].forEach((x) => ctx.fillRect(S * x, S * 0.29, S * 0.11, S * 0.12));
    ctx.fillRect(S * 0.28, S * 0.44, S * 0.44, S * 0.06);
    ctx.fillStyle = p; ctx.beginPath(); ctx.moveTo(S * 0.5, S * 0.86); ctx.lineTo(S * 0.5, S * 0.66); ctx.arc(S * 0.5, S * 0.66, S * 0.07, Math.PI, 0, false); ctx.lineTo(S * 0.57, S * 0.86); ctx.closePath(); ctx.fill();
  } else {
    // barry with a canton
    for (let i = 0; i < 5; i++) if (i % 2 === 0) { ctx.fillStyle = m; ctx.fillRect(0, S * i / 5, S, S / 10 + 2); }
    ctx.fillStyle = p; ctx.fillRect(0, 0, S * 0.42, S * 0.42);
    ctx.fillStyle = m; ctx.beginPath(); ctx.arc(S * 0.21, S * 0.21, S * 0.11, 0, TAU); ctx.fill();
  }
  // swallow-tail notch
  ctx.fillStyle = "rgba(0,0,0,0)";
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath(); ctx.moveTo(S, 0); ctx.lineTo(S - 24, S * 0.5); ctx.lineTo(S, S); ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  // woven cloth shading
  const grd = ctx.createLinearGradient(0, 0, 0, S);
  grd.addColorStop(0, "rgba(255,246,226,0.15)"); grd.addColorStop(0.45, "rgba(0,0,0,0)"); grd.addColorStop(1, "rgba(0,0,0,0.25)");
  ctx.fillStyle = grd; ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = "rgba(0,0,0,0.14)"; ctx.lineWidth = 2; ctx.strokeRect(1, 1, S - 2, S - 2);
  return c;
}

export function createTextures(renderer) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = (canvas, { wrap = true, srgb = true } = {}) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso;
    t.needsUpdate = true;
    return t;
  };
  const strata = tex(strataTexture(), { wrap: false });
  strata.wrapS = THREE.RepeatWrapping;
  return {
    plaster: tex(plasterTexture()),
    stone: tex(stoneTexture()),
    roof: tex(roofTexture()),
    cobble: tex(cobbleTexture()),
    wood: tex(woodTexture()),
    ground: tex(groundTexture()),
    furrow: tex(furrowTexture()),
    strata,
    flagCanvas: (design, pal) => drawFlag(design, pal, null),
  };
}

/** A town's three banners: distinct designs from a seeded pair of tinctures. */
export function makeHeraldry(rng, textures) {
  const pal = rng.pick(HERALDRY);
  const pal2 = rng.pick(HERALDRY.filter((p) => p.p !== pal.p));
  const designs = rng.shuffle(["cross", "chevron", "paly", "bend", "tower", "barry"]).slice(0, 3);
  const texturesOut = designs.map((d, i) => {
    const canvas = textures.flagCanvas(d, i === 1 ? pal2 : pal, rng);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 4; t.needsUpdate = true;
    return { design: d, pal: i === 1 ? pal2 : pal, texture: t };
  });
  return { palettes: [pal, pal2], flags: texturesOut };
}
