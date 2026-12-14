// Houses and the town wall. Everything is appended to the geometry kit in world space / local frames
// so the whole quarter merges into the shared material buckets.
import * as THREE from "three";
import { Rng } from "./rng.js";
import {
  makeFrame, mulFrame, framePoint, addBox, addCyl, addCone, addBlob, addDisc, addWindow,
  addGableRoof, addArchPanel, addRoundTower, addSquareTower, triPrismX, triPrismZ,
  shade, pickWeighted, DENSITY, C,
} from "./geo.js";

const TAU = Math.PI * 2;

const PLASTERS = ["#eadcc1", "#e7d5b1", "#ebdcc7", "#ddc392", "#dab59e", "#c7c8a8", "#c2cac8", "#d6b9a2", "#e4caa1", "#dac4a5", "#e9d2b5", "#cfc3a6"];
const STONES = ["#b5aa95", "#a99e8a", "#bdb29d", "#9f9788", "#b1a38e"];
const TIMBERS = ["#4d3525", "#5b3f2b", "#45301f", "#64452e", "#553a27"];
const SHUTTERS = ["#576b58", "#7a3c34", "#4f6072", "#6b5539", "#5d6a52", "#8a5b3a", "#3f5a5e"];
const ROOFS = [
  { c: "#b45335", w: 4.2 }, { c: "#c2673f", w: 3.2 }, { c: "#9d4531", w: 2.0 }, { c: "#7a4733", w: 1.7 },
  { c: "#56616b", w: 2.1 }, { c: "#4b5965", w: 1.4 }, { c: "#6d5b4d", w: 1.1 }, { c: "#b28552", w: 0.8 }, { c: "#8b4a3c", w: 1.2 },
];
const LIT_COLS = ["#ffce78", "#ffbe66", "#ffd590", "#ffb65e", "#ffc983"];
const SHOP_FABRICS = ["#a73d35", "#d1a04a", "#3f6382", "#5b7d4d", "#7d4a6a", "#b45f3c", "#4f817f", "#c27a44"];

// ---- houses ----------------------------------------------------------------------------------
export function addHouses(plan, kit, ctx) {
  for (const h of plan.houses) {
    const rng = new Rng(`${plan.seed}:house:${h.id}`);
    const baseY = plan.heightAt(h.x, h.z);
    const f = makeFrame(h.x, baseY, h.z, h.yaw);
    const nearMarket = Math.hypot(h.x - plan.mc.x, h.z - plan.mc.z) < 4.6;
    const storeys = rng.chance(nearMarket ? 0.48 : 0.36) ? 3 : rng.chance(0.08) ? 1 : 2;

    const plasterCol = C(rng.pick(PLASTERS)).clone().offsetHSL(rng.range(-0.012, 0.012), rng.range(-0.05, 0.04), rng.range(-0.035, 0.03));
    const plinthCol = C(rng.pick(STONES)).clone().offsetHSL(0, rng.range(-0.03, 0.03), rng.range(-0.04, 0.03));
    const timberCol = C(rng.pick(TIMBERS)).clone().offsetHSL(0, rng.range(-0.04, 0.04), rng.range(-0.03, 0.03));
    const shutterCol = C(rng.pick(SHUTTERS)).clone().offsetHSL(0, rng.range(-0.05, 0.05), rng.range(-0.04, 0.04));
    const roofDef = pickWeighted(rng, ROOFS);
    const roofCol = C(roofDef.c).clone().offsetHSL(rng.range(-0.012, 0.012), rng.range(-0.05, 0.05), rng.range(-0.045, 0.035));
    const roofAxis = rng.chance(0.57) ? "z" : "x";
    const pitch = rng.range(1.28, 1.74);
    const overhang = rng.range(0.065, 0.1);
    const framed = rng.chance(0.86);
    const jetty = storeys > 1 && rng.chance(0.76);
    const stoneGround = rng.chance(0.36);
    const upperPlaster = rng.chance(0.24) ? plasterCol.clone().offsetHSL(0, rng.range(-0.05, 0.04), rng.range(-0.06, 0.04)) : plasterCol;
    const eid = ctx.addEntity("house", {
      x: h.x, z: h.z, y: baseY, r: Math.max(h.w, h.d) * 0.56, h: 2.05, hp: 1, label: "house",
      colors: [plasterCol, upperPlaster, plinthCol, roofCol, timberCol, shutterCol],
    });
    kit.entity = eid;

    // stone plinth reaching well into the ground so nothing floats on the slope
    addBox(kit, "stone", h.w + 0.09, 0.48, h.d + 0.09, 0, -0.17, 0, 0, plinthCol, { frame: f, uvScale: 0.72 });

    let curY = 0.055, shift = 0, width = h.w, depth = h.d, zc = 0, frontZ = h.d / 2;
    let groundFrontZ = frontZ, groundW = width;
    const litBase = rng.range(1.7, 2.35);

    for (let i = 0; i < storeys; i++) {
      const fh = i === 0 ? (storeys === 1 ? 0.43 : 0.4 + rng.range(-0.01, 0.018)) : rng.range(0.31, 0.352);
      if (i > 0) {
        const j = jetty ? rng.range(0.055, 0.082) : 0.012;
        shift += j; width += jetty ? 0.072 : 0.018; depth += j;
      }
      zc = shift / 2; frontZ = depth / 2 + shift;
      const isStone = i === 0 && stoneGround;
      const wallCol = isStone ? plinthCol.clone().offsetHSL(0, 0, rng.range(0.0, 0.07)) : (i === 0 ? plasterCol : upperPlaster);
      // wall box
      addBox(kit, isStone ? "stone" : "plaster", width, fh, depth, 0, curY + fh / 2, zc, 0, wallCol, { frame: f, uvScale: isStone ? 0.72 : 1 });

      // jetty beams at the floor line above the previous storey
      if (i > 0) {
        addBox(kit, "timber", width + 0.03, 0.06, 0.07, 0, curY + 0.005, frontZ + 0.002, 0, timberCol, { frame: f });
        const nj = Math.max(3, Math.round(width / 0.28));
        for (let k = 0; k < nj; k++) {
          const jx = -width / 2 + (k + 0.5) * (width / nj);
          addBox(kit, "timber", 0.05, 0.062, 0.11, jx, curY - 0.028, frontZ - 0.036, 0, timberCol, { frame: f });
        }
      }
      const frameHere = framed && (!isStone || i > 0);
      // panels & openings
      const panels = Math.max(2, Math.round(width / 0.33));
      const pw = width / panels;
      const slotX = (k) => -width / 2 + (k + 0.5) * pw;
      const doorSlot = i === 0 ? rng.int(0, panels - 1) : -1;
      const winSlots = [];
      for (let k = 0; k < panels; k++) {
        if (k === doorSlot) continue;
        if (i === 0) { if (panels <= 2 || rng.chance(0.74)) winSlots.push(k); }
        else if (rng.chance(0.83)) winSlots.push(k);
      }
      if (i > 0 && winSlots.length === 0) winSlots.push(Math.floor(panels / 2));

      // timber frame on the street facade
      if (frameHere) {
        const railY0 = curY + 0.036, railY1 = curY + fh - 0.032;
        addBox(kit, "timber", width + 0.015, 0.052, 0.042, 0, railY0, frontZ + 0.007, 0, timberCol, { frame: f });
        addBox(kit, "timber", width + 0.015, 0.05, 0.042, 0, railY1, frontZ + 0.007, 0, timberCol, { frame: f });
        for (let k = 0; k <= panels; k++) {
          if (k === 0 || k === panels) addBox(kit, "timber", 0.052, fh, 0.055, -width / 2 + k * pw + (k === 0 ? 0.02 : -0.02), curY + fh / 2, frontZ + 0.009, 0, timberCol, { frame: f });
          else addBox(kit, "timber", 0.042, fh - 0.06, 0.042, -width / 2 + k * pw, curY + fh / 2, frontZ + 0.007, 0, timberCol, { frame: f });
        }
        const innerH = fh - 0.13;
        for (let k = 0; k < panels; k++) {
          const hasOpening = winSlots.includes(k) || k === doorSlot;
          const brace = !hasOpening && ((k + i * 2 + h.id) % 3 === 0 || (i > 0 && panels <= 3 && (k + h.id) % 2 === 0));
          if (brace) {
            const sgn = (k + i + h.id) % 2 ? 1 : -1;
            const L = Math.hypot(pw - 0.07, innerH);
            addBox(kit, "timber", L - 0.03, 0.042, 0.038, slotX(k), curY + 0.036 + 0.026 + innerH / 2 + 0.04, frontZ + 0.007, 0, timberCol, { frame: f, rz: sgn * Math.atan2(innerH, pw - 0.07) });
          } else if (hasOpening && i > 0 && fh > 0.3) {
            // short braces beneath windows
            const sgn = (k + h.id) % 2 ? 1 : -1;
            const bh = fh * 0.2, bl = Math.hypot(pw - 0.08, bh);
            addBox(kit, "timber", bl, 0.036, 0.036, slotX(k), curY + 0.09, frontZ + 0.007, 0, timberCol, { frame: f, rz: sgn * Math.atan2(bh, pw - 0.08) });
          }
        }
        // side wall bands and one diagonal each for upper storeys
        for (const s of [-1, 1]) {
          addBox(kit, "timber", 0.045, 0.05, depth + 0.01, s * (width / 2 + 0.006), railY1, zc, 0, timberCol, { frame: f });
          if (i > 0) {
            const zspan = depth * 0.72, L = Math.hypot(zspan, innerH);
            const rx = (s > 0 ? 1 : -1) * (h.id % 2 ? 1 : -1) * Math.atan2(zspan, innerH);
            addBox(kit, "timber", 0.036, L - 0.03, 0.038, s * (width / 2 + 0.008), curY + fh / 2, zc, 0, timberCol, { frame: f, rx });
          }
        }
      } else if (isStone) {
        // stone ground floor: only a timber sill and corner quoins
        addBox(kit, "timber", width + 0.02, 0.05, 0.05, 0, curY + fh - 0.028, frontZ + 0.008, 0, timberCol, { frame: f });
        for (const s of [-1, 1]) {
          addBox(kit, "stone", 0.1, 0.12, 0.06, s * (width / 2 - 0.04), curY + 0.07, frontZ + 0.005, 0, plinthCol.clone().offsetHSL(0, 0, 0.06), { frame: f, uvScale: 0.72 });
        }
      }

      // door (ground floor)
      if (i === 0) {
        const dx = slotX(doorSlot);
        const dw = Math.min(0.205, pw * 0.6), dh = Math.min(0.37, fh * 0.86);
        const df = mulFrame(f, dx, curY, frontZ, 0);
        addBox(kit, "timber", dw + 0.07, dh + 0.06, 0.045, 0, dh / 2 + 0.01, 0.008, 0, timberCol, { frame: df });
        addBox(kit, "timber", dw, dh, 0.035, 0, dh / 2, 0.022, 0, timberCol.clone().multiplyScalar(0.82), { frame: df });
        addBox(kit, "painted", 0.022, dh * 0.5, 0.02, 0, dh / 2, 0.045, 0, 0x2d2924, { frame: df });
        addBlob(kit, "painted", 0.022, 0, dw * 0.28, dh * 0.48, 0.05, 1, 1, 1, 0xb8964c, { frame: df });
        addBox(kit, "stone", dw + 0.16, 0.06, 0.16, 0, 0.03, 0.1, 0, plinthCol, { frame: df, uvScale: 0.75 });
        if (nearMarket && rng.chance(0.28)) {
          addBox(kit, "timber", 0.32, 0.04, 0.05, 0, dh + 0.075, 0.03, 0, timberCol, { frame: df });
          addCyl(kit, "painted", 0.03, 0.035, 0.08, 6, dw * 0.36, dh + 0.03, 0.11, 0x3a3128, { frame: df });
        }
      }

      // facade windows
      for (const k of winSlots) {
        const ww = Math.min(0.166, pw * 0.5);
        const wh = i === 0 ? Math.min(0.235, fh * 0.5) : Math.min(0.23, fh * 0.62);
        const wy = i === 0 ? curY + fh * 0.6 : curY + fh * 0.57;
        const wf = mulFrame(f, slotX(k), wy, frontZ, 0);
        const lit = rng.chance(i === 0 ? 0.48 : 0.67);
        addWindow(kit, wf, ww, wh, rng, {
          lit, timber: timberCol, shutters: rng.chance(i === 0 ? 0.28 : 0.62), shutterColor: shutterCol,
          flowerbox: i > 0 && rng.chance(0.2), glow: litBase + rng.range(-0.15, 0.25),
          glassNight: C(rng.pick(LIT_COLS)),
        });
      }
      // a side window or two for corner views
      for (const s of [-1, 1]) {
        if (!rng.chance(i === 0 ? 0.36 : 0.5)) continue;
        const zoff = zc + rng.range(-0.14, 0.18) * depth;
        const wf = mulFrame(f, s * (width / 2), curY + fh * 0.57, zoff, s * Math.PI / 2);
        const lit = rng.chance(0.55);
        addWindow(kit, wf, 0.1, Math.min(0.2, fh * 0.52), rng, { lit, timber: timberCol, shutters: false, glow: litBase, glassNight: C(rng.pick(LIT_COLS)) });
      }

      if (i === 0) { groundFrontZ = frontZ; groundW = width; }
      curY += fh;
    }

    // ---- roof ----
    const topY = curY, topW = width, topD = depth, topZc = zc, topFrontZ = frontZ;
    const halfSpan = roofAxis === "z" ? topW / 2 : topD / 2;
    const roofH = halfSpan * pitch;
    addGableRoof(kit, f, topW, topD, topY, roofH, roofAxis, overhang, roofCol, shade(roofCol, 0.78));

    // gables
    if (roofAxis === "z") {
      kit.add("plaster", triPrismZ(topW, roofH, 0.06), f.m.clone().multiply(new THREE.Matrix4().makeTranslation(0, topY, topFrontZ - 0.032)), upperPlaster);
      kit.add("plaster", triPrismZ(topW, roofH, 0.06), f.m.clone().multiply(new THREE.Matrix4().makeTranslation(0, topY, topZc - topD / 2 + 0.032)), upperPlaster);
      const gf = mulFrame(f, 0, topY, topFrontZ + 0.001, 0);
      gableDecor(kit, gf, topW, roofH, timberCol, framed);
      addWindow(kit, mulFrame(f, 0, topY + roofH * 0.42, topFrontZ + 0.004, 0), Math.min(0.125, topW * 0.19), roofH * 0.27, rng, {
        lit: rng.chance(0.55), timber: timberCol, shutters: false, sill: false, glow: litBase, glassNight: C(rng.pick(LIT_COLS)),
      });
    } else {
      for (const s of [-1, 1]) {
        kit.add("plaster", triPrismX(topD, roofH, 0.06), f.m.clone().multiply(new THREE.Matrix4().makeTranslation(s * (topW / 2 - 0.032), topY, topZc)), upperPlaster);
        const gf = mulFrame(f, s * (topW / 2 + 0.001), topY, topZc, s * Math.PI / 2);
        gableDecor(kit, gf, topD, roofH, timberCol, framed, s);
      }
    }

    // dormers on eaves-front roofs
    if (roofAxis === "x" && storeys >= 2) {
      const wantDormer = rng.chance(0.5);
      if (wantDormer) {
        const nD = storeys >= 3 && topW > 1.02 && rng.chance(0.5) ? 2 : 1;
        const span = topD / 2 + overhang;
        for (let di = 0; di < nD; di++) {
          const xd = nD === 1 ? rng.range(-topW * 0.16, topW * 0.16) : (di === 0 ? -topW * 0.22 : topW * 0.22);
          const k = 0.42, yD = topY + roofH * k, zS = span * (1 - k);
          const dw = 0.25, dd = 0.3;
          addBox(kit, "plaster", dw, 0.2, dd, xd, yD + 0.03, zS - 0.02, 0, upperPlaster, { frame: f });
          kit.add("plaster", triPrismZ(dw, 0.13, 0.05), f.m.clone().multiply(new THREE.Matrix4().makeTranslation(xd, yD + 0.13, zS - 0.02 + dd / 2 - 0.025)), upperPlaster);
          const df = mulFrame(f, xd, yD + 0.13, zS - 0.02, 0);
          addGableRoof(kit, df, dw, dd, 0, 0.13, "z", 0.035, roofCol, shade(roofCol, 0.78));
          addWindow(kit, mulFrame(f, xd, yD + 0.13 + 0.06, zS - 0.02 + dd / 2 + 0.002, 0), 0.095, 0.105, rng, {
            lit: rng.chance(0.5), timber: timberCol, shutters: false, sill: false, mullion: false, glow: litBase, glassNight: C(rng.pick(LIT_COLS)),
          });
        }
      }
    }

    // chimneys
    const nCh = rng.chance(0.28) ? 2 : 1;
    for (let ci = 0; ci < nCh; ci++) {
      let cx, cz;
      if (roofAxis === "z") { cx = rng.range(-0.035, 0.035); cz = (nCh === 2 && ci === 0 ? -1 : 1) * rng.range(topD * 0.12, topD * 0.3); }
      else { cz = rng.range(-0.035, 0.035); cx = (nCh === 2 && ci === 0 ? -1 : 1) * rng.range(topW * 0.12, topW * 0.3); }
      const topCh = topY + roofH + rng.range(0.2, 0.35);
      const botCh = topY + roofH * 0.5;
      const chH = topCh - botCh;
      const chCol = C(rng.pick(["#a47a61", "#aa9c86", "#d3bfa2", "#8f7665", "#9a6e58"])).clone().offsetHSL(0, rng.range(-0.04, 0.04), rng.range(-0.04, 0.04));
      addBox(kit, "stone", 0.155, chH, 0.155, cx, botCh + chH / 2, cz, 0, chCol, { frame: f, uvScale: 0.8 });
      addBox(kit, "stone", 0.2, 0.045, 0.2, cx, topCh + 0.02, cz, 0, shade(chCol, 0.86), { frame: f, uvScale: 0.8 });
      addCyl(kit, "painted", 0.045, 0.058, 0.11, 6, cx, topCh + 0.09, cz, 0x7a5a47, { frame: f });
      if (ctx.smoke.length < 13 && rng.chance(0.42)) {
        ctx.smoke.push({ pos: framePoint(f, cx, topCh + 0.17, cz), scale: rng.range(0.72, 1.02), entity: eid });
      }
    }

    // tavern sign on a bracket near the market
    if ((nearMarket && rng.chance(0.3)) || rng.chance(0.07)) {
      const s = rng.sign();
      const sx = s * (groundW / 2 - Math.min(0.2, groundW * 0.2));
      const pal = ctx.heraldry.palettes[h.id % ctx.heraldry.palettes.length];
      const signCol = C(rng.pick(["#3b2b1f", "#2f3d36", "#4a2a26", "#31424f"]));
      addBox(kit, "timber", 0.03, 0.03, 0.28, sx, 0.6, groundFrontZ + 0.15, 0, timberCol, { frame: f });
      addBox(kit, "painted", 0.03, 0.17, 0.23, sx, 0.49, groundFrontZ + 0.25, 0, signCol, { frame: f });
      for (const ss of [-1, 1]) {
        addBlob(kit, "painted", 0.048, 0, sx + ss * 0.022, 0.5, groundFrontZ + 0.25, 0.55, 1, 1, C(pal.m), { frame: f });
        addBox(kit, "painted", 0.02, 0.085, 0.085, sx + ss * 0.024, 0.5, groundFrontZ + 0.25, 0, C(pal.p), { frame: f });
      }
      addBox(kit, "painted", 0.02, 0.07, 0.02, sx, 0.575, groundFrontZ + 0.25, 0, 0x2a2622, { frame: f });
    }
    kit.entity = 0;
  }
}

function gableDecor(kit, gf, span, roofH, timberCol, framed, seedFlip = 0) {
  if (!framed) return;
  const half = span / 2;
  addBox(kit, "timber", 0.052, Math.max(0.08, roofH - 0.07), 0.046, 0, (roofH - 0.07) / 2 + 0.02, 0.028, 0, timberCol, { frame: gf });
  addBox(kit, "timber", half * 0.96, 0.05, 0.042, 0, roofH * 0.4, 0.028, 0, timberCol, { frame: gf });
  const L = Math.hypot(half, roofH), ang = Math.atan2(roofH, half);
  addBox(kit, "timber", L * 0.94, 0.052, 0.046, -half / 2, roofH / 2, 0.03, 0, timberCol, { frame: gf, rz: ang });
  addBox(kit, "timber", L * 0.94, 0.052, 0.046, half / 2, roofH / 2, 0.03, 0, timberCol, { frame: gf, rz: -ang });
  for (const s of [-1, 1]) {
    const x0 = s * half * 0.58, x1 = s * half * 0.24;
    const dx = x1 - x0, dy = roofH * 0.4 - 0.04, ll = Math.hypot(dx, dy);
    addBox(kit, "timber", ll, 0.04, 0.04, (x0 + x1) / 2, 0.04 + dy / 2, 0.028, 0, timberCol, { frame: gf, rz: Math.atan2(dy, dx) });
  }
}

// ---- town wall, towers, gatehouses, water gates ----------------------------------------------
export function addFortifications(plan, kit, ctx) {
  const rng = new Rng(`${plan.seed}:fort`);
  const wallCol = new THREE.Color("#b5a992");
  const light = new THREE.Color("#c8bca6");
  const WALL_T = 0.33, WALL_H = 1.0;
  const gates = plan.gates;

  // curtain wall: skip arcs where gatehouses and water gates stand.
  // Consecutive segments are grouped into ~16 breachable stretches, each its own entity.
  const wallGroups = new Map();
  const N = 104;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU, am = (a0 + a1) / 2;
    let skip = false;
    for (const g of gates) {
      let d = Math.abs(am - g.angle) % TAU; if (d > Math.PI) d = TAU - d;
      if (d < (0.86 + 0.14) / plan.wallR(am)) { skip = true; break; }
    }
    if (skip) continue;
    const pm = plan.wallPoint(am);
    const rn = plan.river.nearest(pm.x, pm.z);
    if (rn.dist < rn.half + 0.3) continue;
    const p0 = plan.wallPoint(a0), p1 = plan.wallPoint(a1);
    const mx = (p0.x + p1.x) / 2, mz = (p0.z + p1.z) / 2, dx = p1.x - p0.x, dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz), yaw = Math.atan2(-dz, dx);
    const baseY = plan.heightAt(mx, mz);
    const col = wallCol.clone().multiplyScalar(0.94 + 0.07 * Math.abs(Math.sin(i * 2.3)));
    const gi = Math.floor(i / 4);
    let wg = wallGroups.get(gi);
    if (!wg) {
      const id = ctx.addEntity("wall", { x: mx, z: mz, y: baseY, r: 0.95, h: 1.1, hp: 1, label: "wall", colors: [col, light, wallCol] });
      wg = { id, n: 0 }; wallGroups.set(gi, wg);
    }
    kit.entity = wg.id;
    const we = ctx.entities[wg.id];
    wg.n++; we.x += (mx - we.x) / wg.n; we.z += (mz - we.z) / wg.n;
    addBox(kit, "stone", len + 0.035, WALL_H + 0.34, WALL_T, mx, baseY + (WALL_H - 0.34) / 2, mz, yaw, col, {});
    // wall walk
    addBox(kit, "stone", len, 0.035, 0.17, mx, baseY + WALL_H + 0.018, mz, yaw, light, {});
    // outer crenellation: two merlons per segment on the outward face
    const nx = Math.cos(am), nz = Math.sin(am), tx = dx / len, tz = dz / len;
    for (const k of [-0.24, 0.24]) {
      addBox(kit, "stone", len * 0.24, 0.17, 0.115, mx + tx * len * k + nx * (WALL_T / 2 - 0.04), baseY + WALL_H + 0.1, mz + tz * len * k + nz * (WALL_T / 2 - 0.04), yaw, light, {});
    }
    // low inner parapet
    addBox(kit, "stone", len, 0.09, 0.07, mx - nx * (WALL_T / 2 - 0.03), baseY + WALL_H + 0.06, mz - nz * (WALL_T / 2 - 0.03), yaw, light, {});
  }
  kit.entity = 0;

  // wall towers
  const wf = makeFrame(0, 0, 0, 0);
  for (const t of plan.towers) {
    kit.entity = ctx.addEntity("tower", {
      x: t.x, z: t.z, y: t.y, r: t.r * 1.45, h: t.h + 0.4, hp: 2, label: "tower",
      colors: [wallCol, light, new THREE.Color(t.roofColor), 0x8e8374, 0xb6aa94],
    });
    if (t.style === "round") {
      addRoundTower(kit, wf, t.x, t.z, t.y - 0.12, t.r, t.h, 0xb6aa94, { roof: t.roof, roofH: t.roofH, roofColor: t.roofColor, merlons: 10, seg: 12 });
    } else {
      addSquareTower(kit, wf, t.x, t.z, t.y - 0.12, t.r * 1.62, t.h, 0xb9ad97, { roof: t.roof, roofH: t.roofH, roofColor: t.roofColor });
    }
    // arrow slits on the outward face
    const yawF = Math.atan2(-Math.sin(t.angle), Math.cos(t.angle)) + Math.PI / 2;
    const faceD = t.style === "round" ? t.r * 0.99 : t.r * 0.82;
    for (const yy of [0.62, 1.02]) {
      const px = t.x + Math.cos(t.angle) * faceD, pz = t.z + Math.sin(t.angle) * faceD;
      const sf = mulFrame(wf, px, t.y + yy, pz, yawF);
      addSlit(kit, sf, rng.chance(0.55));
    }
  }
  kit.entity = 0;

  // gatehouses
  for (const g of gates) {
    const base = plan.heightAt(g.x, g.z);
    const sf = makeFrame(g.x, base, g.z, g.yaw);
    const ow = g.openW, towerR = 0.42, towerX = ow / 2 + 0.33;
    const isRoofed = g.id === "front" || g.id === "back";
    const roofCol = g.id === "front" ? 0xa14b35 : 0x55616b;
    const panelTop = 1.16;
    const gPal = ctx.heraldry.palettes[g.grand ? 0 : 1];
    const eG = ctx.addEntity("gate", {
      x: g.x, z: g.z, y: base, r: 1.12, h: 2.15, hp: 2, label: "gatehouse",
      colors: ["#c0b49e", light, roofCol, gPal.p, gPal.m, "#b9ad97"],
    });
    kit.entity = eG;
    // arch panel spanning the passage
    addArchPanel(kit, "stone", ow + 0.62, panelTop + 0.2, 0.56, ow, 0.86, 0.5, 0, -0.2, 0, 0, 0xc0b49e, { frame: sf });
    addBox(kit, "stone", ow + 0.66, 0.09, 0.64, 0, panelTop + 0.02, 0, 0, light, { frame: sf });
    addBox(kit, "stone", ow + 0.5, 0.035, 0.24, 0, panelTop + 0.085, 0, 0, shade(wallCol, 0.9), { frame: sf });
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) {
        addBox(kit, "stone", 0.15, 0.19, 0.11, k * (ow / 2 - 0.02), panelTop + 0.19, s * 0.255, 0, light, { frame: sf });
      }
    }
    // flanking drum towers
    for (const s of [-1, 1]) {
      addRoundTower(kit, sf, s * towerX, 0.04, -0.2, towerR, 1.78, 0xb9ad97, {
        roof: isRoofed, roofH: 0.92, roofColor: roofCol, merlons: 10, seg: 12, finial: 0xcaa24a, yaw: s * 0.2,
      });
      // slit windows facing outward
      const aa = s * 0.32;
      const sl = mulFrame(sf, s * towerX + Math.sin(aa) * (towerR * 0.99), 0.85, 0.04 + Math.cos(aa) * (towerR * 0.99), aa);
      addSlit(kit, sl, rng.chance(0.65));
    }
    // arch voussoirs on the outer face
    const spring = 0.86 - 0.5, rv = ow / 2;
    for (let k = 0; k <= 6; k++) {
      const a = Math.PI * (k / 6);
      addBox(kit, "stone", 0.125, 0.165, 0.12, Math.cos(a) * (rv + 0.035), -0.2 + spring + Math.sin(a) * (rv + 0.035), 0.28, 0, k % 2 ? light : shade(light, 0.95), { frame: sf, rz: a - Math.PI / 2 });
    }
    // heraldic shield above the arch, outside and inside
    const pal = ctx.heraldry.palettes[g.grand ? 0 : 1];
    for (const sz of [0.3, -0.3]) {
      addBlob(kit, "painted", 0.155, 1, 0, 0.95, sz, 1.05, 1.05, 0.35, C(pal.p), { frame: sf });
      addBox(kit, "painted", 0.2, 0.045, 0.025, 0, 0.95, sz + Math.sign(sz) * 0.046, 0, C(pal.m), { frame: sf });
      addBox(kit, "painted", 0.045, 0.2, 0.025, 0, 0.95, sz + Math.sign(sz) * 0.046, 0, C(pal.m), { frame: sf });
    }
    // cobbled apron through the gateway and a little outside
    addDisc(kit, "cobble", 1.28, 1.38, 0, -0.01, 0.1, new THREE.Color("#b3a58f"), { frame: sf, density: DENSITY.cobble, seg: 30 });
    // oak gate leaves swung open against the tunnel walls
    for (const s of [-1, 1]) {
      addBox(kit, "timber", 0.07, 0.64, 0.34, s * (ow / 2 - 0.045), base * 0 + 0.16, 0.17, 0, new THREE.Color("#4a3322"), { frame: sf, density: 1.2 });
    }
    // a flagpole and banner on roofed gatehouses
    if (isRoofed) {
      const topY = -0.2 + 1.78 + 0.92;
      const s = -1;
      addCyl(kit, "painted", 0.016, 0.026, 0.72, 5, s * towerX, topY + 0.28, 0.04, 0x8b7b65, { frame: sf });
      addBlob(kit, "painted", 0.04, 0, s * towerX, topY + 0.66, 0.04, 1, 1, 1, 0xcaa24a, { frame: sf });
      ctx.flags.push({ pos: framePoint(sf, s * towerX, topY + 0.62, 0.04), w: 0.56, h: 0.33, heraldry: g.id === "front" ? 0 : 1, phase: rng.range(0, 6), entity: eG });
    }
  }
  kit.entity = 0;

  // water gates where the river slips under the wall
  for (const wg of plan.waterGates) {
    const yaw = Math.atan2(wg.dir.x, wg.dir.z);
    const sf = makeFrame(wg.x, -0.34, wg.z, yaw);
    const wPal = ctx.heraldry.palettes[1];
    kit.entity = ctx.addEntity("watergate", {
      x: wg.x, z: wg.z, y: 0, r: 1.2, h: 2.2, hp: 2, label: "water gate",
      colors: ["#bbb099", light, 0x55616b, 0xb8ac96, wPal.p, wPal.m],
    });
    const ow = 2 * wg.halfW + 0.16, archH = ow / 2, openH = archH + 0.02, h = 1.36;
    const panelW = 2 * (wg.halfW + 0.86);
    addArchPanel(kit, "stone", panelW, h, 0.46, ow, openH, archH, 0, 0, 0, 0, 0xbbb099, { frame: sf });
    addBox(kit, "stone", panelW + 0.04, 0.09, 0.54, 0, h + 0.03, 0, 0, light, { frame: sf });
    addBox(kit, "stone", panelW - 0.7, 0.035, 0.2, 0, h + 0.09, 0, 0, shade(wallCol, 0.9), { frame: sf });
    const nM = 5;
    for (let k = 0; k < nM; k++) {
      const mx = -panelW / 2 + 0.55 + k * ((panelW - 1.1) / (nM - 1));
      for (const sz of [-0.2, 0.2]) addBox(kit, "stone", 0.28, 0.18, 0.11, mx, h + 0.19, sz, 0, light, { frame: sf });
    }
    // water-gate towers on the banks
    for (const s of [-1, 1]) {
      addRoundTower(kit, sf, s * (wg.halfW + 0.52), 0, 0, 0.36, 1.72, 0xb8ac96, {
        roof: wg.roof, roofH: 0.62, roofColor: 0x55616b, merlons: 9, seg: 11, finial: 0xcaa24a,
      });
      const sl = mulFrame(sf, s * (wg.halfW + 0.52) + s * Math.sin(0.5) * 0.35, 0.95, Math.cos(0.5) * 0.35, s * 0.5);
      addSlit(kit, sl, true);
    }
    // stone cutwater piers either side of the arch
    for (const s of [-1, 1]) {
      addBox(kit, "stone", 0.22, 0.62, 0.6, s * (wg.halfW + 0.06), -0.1, 0, 0, light, { frame: sf });
    }
    // a lit brazier niche over the arch
    addBlob(kit, "painted", 0.1, 1, 0, 1.14, 0.26, 1, 1.1, 0.4, C(ctx.heraldry.palettes[1].p), { frame: sf });
  }
  kit.entity = 0;
}

function addSlit(kit, sf, lit) {
  addBox(kit, "timber", 0.075, 0.22, 0.025, 0, 0, 0.006, 0, 0x2a241f, { frame: sf });
  addBox(kit, "glassDay", 0.038, 0.165, 0.02, 0, 0, 0.02, 0, new THREE.Color("#202b33"), { frame: sf });
  if (lit) addBox(kit, "glassNight", 0.038, 0.165, 0.02, 0, 0, 0.02, 0, new THREE.Color("#ffc166").multiplyScalar(2.0), { frame: sf });
}
