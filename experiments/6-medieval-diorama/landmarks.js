// The two landmarks that give the skyline its silhouette: the cathedral and the castle keep.
// Both are modelled in local frames (origin on the ground, local +Z toward the market).
import * as THREE from "three";
import { Rng } from "./rng.js";
import {
  makeFrame, mulFrame, framePoint, addBox, addCyl, addCone, addBlob, addArchPanel,
  addGableRoof, triPrismX, triPrismZ, addDisc, addWindow, shade, pickWeighted, DENSITY,
} from "./geo.js";

const TAU = Math.PI * 2;

// ---- cathedral -------------------------------------------------------------------------------
export function buildCathedral(plan, kit, ctx) {
  const rng = new Rng(`${plan.seed}:cathedral`);
  const base = plan.heightAt(plan.cc.x, plan.cc.z);
  const f = makeFrame(plan.cc.x, base, plan.cc.z, plan.cathYaw);
  f.m.multiply(new THREE.Matrix4().makeScale(1.1, 1.1, 1.1));
  const stone = new THREE.Color("#c9bda6");
  const stoneLight = new THREE.Color("#d9ceb8");
  const stoneDark = new THREE.Color("#a99d88");
  const slate = new THREE.Color("#53616f");
  const slateDark = new THREE.Color("#3d4955");
  const oak = new THREE.Color("#4d3525");
  const gold = new THREE.Color("#c9a049");
  const eid = ctx.addEntity("minster", {
    x: plan.cc.x, z: plan.cc.z, y: base, r: 1.55, h: 4.5, hp: 3, label: "the minster",
    colors: [stone, stoneLight, stoneDark, slate, slateDark, oak, gold, "#28384a"],
  });
  const prevEntity = kit.entity; kit.entity = eid;

  const W = 1.16, H = 1.42, L = 2.5, zc = -0.30, zBack = -1.55, zFront = 0.95;
  // plinth and nave
  addBox(kit, "stone", W + 0.22, 0.62, 2.82, 0, -0.19, zc, 0, stoneDark, { frame: f });
  addBox(kit, "stone", W, H, L, 0, H / 2, zc, 0, stone, { frame: f });
  // clasping pilasters at nave corners
  for (const sx of [-1, 1]) for (const sz of [zFront - 0.05, zBack + 0.05]) {
    addBox(kit, "stone", 0.13, H, 0.16, sx * (W / 2 - 0.01), H / 2, sz, 0, stoneLight, { frame: f });
  }
  // apse: half-round east end
  addCyl(kit, "stone", 0.56, 0.58, H * 0.84, 10, 0, H * 0.42 - 0.02, zBack - 0.22, stone, { frame: f });
  addCyl(kit, "stone", 0.66, 0.6, 0.1, 10, 0, H * 0.84 + 0.0, zBack - 0.22, stoneDark, { frame: f });
  addCone(kit, "roof", 0.7, 0.62, 10, 0, H * 0.84 + 0.08 + 0.31, zBack - 0.22, slate, { frame: f });
  // apse lancets
  for (const a of [-0.68, 0, 0.68]) {
    const px = Math.sin(a) * 0.535, pz = zBack - 0.22 + Math.cos(a) * 0.535;
    const wf = mulFrame(f, px, 0.52, pz, a);
    stainedWindow(kit, wf, 0.11, 0.38, 0, Math.abs(a) > 0.3 ? 2 : 0);
  }
  // steep slate roof
  addGableRoof(kit, f, W, L, H, 0.94, "z", 0.075, slate, slateDark);
  // a line of ridge cresting
  for (let k = 0; k < 5; k++) addCyl(kit, "painted", 0.022, 0.03, 0.1, 5, 0, H + 0.97, -1.35 + k * 0.5, gold, { frame: f });

  // side aisles, lean-to roofs, flying buttresses and pinnacles
  for (const s of [-1, 1]) {
    const ax = s * (W / 2 + 0.17);
    addBox(kit, "stone", 0.34, 0.84, 2.2, ax, 0.42 - 0.02, zc - 0.05, 0, shade(stone, 0.97), { frame: f });
    addBox(kit, "stone", 0.4, 0.6, 2.32, ax, -0.28, zc - 0.05, 0, stoneDark, { frame: f });
    const slope = 0.11, half = 0.36 + 0.08, len = Math.hypot(half, 0.28), ang = Math.atan2(0.28, half);
    addBox(kit, "roof", len, 0.055, 2.3, s * (W / 2 + 0.26), 1.02, zc - 0.05, 0, slate, { frame: f, rz: s * -ang, density: DENSITY.roof });
    // clerestory lancets
    for (const zz of [-1.2, -0.62, -0.05, 0.52]) {
      const wf = mulFrame(f, s * (W / 2 + 0.006), 1.16, zz, s * Math.PI / 2);
      stainedWindow(kit, wf, 0.11, 0.29, 0, Math.round(rng.next() * 2), true);
    }
    // aisle lancets
    for (const zz of [-1.25, -0.66, -0.07, 0.5]) {
      const wf = mulFrame(f, s * (W / 2 + 0.346), 0.45, zz, s * Math.PI / 2);
      stainedWindow(kit, wf, 0.12, 0.42, 0, Math.round(rng.next() * 2));
    }
    // buttress piers with flyers and pinnacles
    for (const zz of [-1.46, -0.86, -0.26, 0.34]) {
      const px = s * (W / 2 + 0.52);
      addBox(kit, "stone", 0.17, 0.95, 0.2, px, 0.4, zz, 0, stoneLight, { frame: f });
      addBox(kit, "stone", 0.21, 0.2, 0.24, px, 0.0, zz, 0, stoneDark, { frame: f });
      const fx0 = s * (W / 2 + 0.5), fx1 = s * (W / 2 + 0.02);
      const dx = fx1 - fx0, dy = 0.42, fl = Math.hypot(dx, dy);
      addBox(kit, "stone", fl, 0.075, 0.14, (fx0 + fx1) / 2, 1.02, zz, 0, shade(stone, 1.03), { frame: f, rz: Math.atan2(dy, dx) });
      addCone(kit, "stone", 0.11, 0.34, 4, px, 1.0 + 0.17, zz, stoneLight, { frame: f, yaw: Math.PI / 4 });
    }
  }

  // twin west towers
  const towerX = 0.6, towerZ = 1.36, towerW = 0.58, towerD = 0.64, towerH = 2.56;
  for (const s of [-1, 1]) {
    const x = s * towerX;
    addBox(kit, "stone", towerW + 0.12, 0.7, towerD + 0.12, x, -0.22, towerZ, 0, stoneDark, { frame: f });
    addBox(kit, "stone", towerW, towerH, towerD, x, towerH / 2, towerZ, 0, shade(stone, 1.01), { frame: f });
    // corner buttresses
    for (const bx of [-1, 1]) for (const bz of [-1, 1]) {
      addBox(kit, "stone", 0.115, 2.25, 0.115, x + bx * (towerW / 2 - 0.01), 1.1, towerZ + bz * (towerD / 2 - 0.01), 0, stoneLight, { frame: f });
    }
    // string courses and cornice
    for (const yy of [1.26, 1.9]) addBox(kit, "stone", towerW + 0.09, 0.06, towerD + 0.09, x, yy, towerZ, 0, stoneLight, { frame: f });
    addBox(kit, "stone", towerW + 0.12, 0.16, towerD + 0.12, x, towerH - 0.06, towerZ, 0, stoneLight, { frame: f });
    // battlement merlons
    for (const bz of [-1, 1]) for (let k = -1; k <= 1; k++) addBox(kit, "stone", 0.13, 0.17, 0.1, x + k * 0.2, towerH + 0.09, towerZ + bz * (towerD / 2 + 0.005), 0, stoneLight, { frame: f });
    for (const bx of [-1, 1]) for (let k = -1; k <= 1; k++) addBox(kit, "stone", 0.1, 0.17, 0.13, x + bx * (towerW / 2 + 0.005), towerH + 0.09, towerZ + k * 0.21, 0, stoneLight, { frame: f });
    // corner pinnacles
    for (const bx of [-1, 1]) for (const bz of [-1, 1]) addCone(kit, "stone", 0.075, 0.34, 4, x + bx * (towerW / 2 - 0.02), towerH + 0.17, towerZ + bz * (towerD / 2 - 0.02), stoneLight, { frame: f, yaw: Math.PI / 4 });
    // broach spire
    addCyl(kit, "roof", 0.2, 0.36, 0.22, 8, x, towerH + 0.11, towerZ, shade(slate, 0.82), { frame: f, thetaStart: s * 0.3 });
    addCone(kit, "roof", 0.37, 1.32, 8, x, towerH + 0.22 + 0.66, towerZ, shade(slate, rng.range(0.96, 1.06)), { frame: f, thetaStart: Math.PI / 8 });
    addCyl(kit, "painted", 0.014, 0.022, 0.34, 5, x, towerH + 0.22 + 1.32 + 0.15, towerZ, gold, { frame: f });
    addBlob(kit, "painted", 0.045, 0, x, towerH + 0.22 + 1.32 + 0.1, towerZ, 1, 1, 1, gold, { frame: f });
    // belfry lancet pairs and slit windows
    const bf = mulFrame(f, x, 2.1, towerZ + towerD / 2 + 0.004, 0);
    for (const bx of [-0.13, 0.13]) stainedWindow(kit, mulFrame(bf, bx, 0, 0, 0), 0.13, 0.44, 0, 0, true);
    const tf = mulFrame(f, x, 1.42, towerZ + towerD / 2 + 0.004, 0);
    stainedWindow(kit, tf, 0.1, 0.34, 0, 1);
    // small lit slit facing the square
    const sf = mulFrame(f, x + s * (towerW / 2 + 0.004), 1.55, towerZ, s * Math.PI / 2);
    stainedWindow(kit, sf, 0.09, 0.3, 0, 2);
  }

  // west front between the towers
  const zFace = 1.09;
  addArchPanel(kit, "stone", 1.72, 2.04, 0.28, 0.46, 1.0, 0.24, 0, 0, zFace, 0, stone, { frame: f });
  addBox(kit, "stone", 1.72, 0.62, 0.52, 0, -0.27, zFace, 0, stoneDark, { frame: f });
  // gable above the portal with crockets and a cross
  kit.add("stone", triPrismZ(1.7, 0.68, 0.26, DENSITY.stone), f.m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 2.04, zFace)), stone);
  addBox(kit, "stone", 1.84, 0.08, 0.34, 0, 2.06, zFace, 0, stoneLight, { frame: f });
  addBox(kit, "painted", 0.035, 0.34, 0.035, 0, 2.04 + 0.68 + 0.14, zFace + 0.06, 0, gold, { frame: f });
  addBox(kit, "painted", 0.18, 0.035, 0.035, 0, 2.04 + 0.68 + 0.17, zFace + 0.06, 0, gold, { frame: f });
  addBlob(kit, "painted", 0.05, 0, 0, 2.04 + 0.68, zFace + 0.06, 1, 1, 1, gold, { frame: f });
  for (const s of [-1, 1]) {
    addCone(kit, "stone", 0.08, 0.32, 4, s * 0.86, 2.18, zFace, stoneLight, { frame: f, yaw: Math.PI / 4 });
    // portal jamb columns
    addCyl(kit, "stone", 0.048, 0.055, 0.82, 7, s * 0.31, 0.41, zFace + 0.23, stoneLight, { frame: f });
    addCone(kit, "stone", 0.07, 0.2, 4, s * 0.31, 0.92, zFace + 0.23, stoneLight, { frame: f, yaw: Math.PI / 4 });
  }
  // arched door surround (voussoirs and a little gablet)
  for (let k = 0; k <= 6; k++) {
    const a = Math.PI * (k / 6), rr = 0.28;
    addBox(kit, "stone", 0.13, 0.15, 0.12, Math.cos(a) * rr, 0.76 + Math.sin(a) * rr, zFace + 0.2, 0, k % 2 ? stoneLight : shade(stone, 1.04), { frame: f, rz: a - Math.PI / 2 });
  }
  // oak doors
  addBox(kit, "timber", 0.42, 0.8, 0.08, 0, 0.4, zFace + 0.07, 0, oak, { frame: f, density: 1.1 });
  addBox(kit, "painted", 0.025, 0.7, 0.02, 0, 0.4, zFace + 0.12, 0, 0x2b2622, { frame: f });
  for (const s of [-1, 1]) addBlob(kit, "painted", 0.035, 0, s * 0.1, 0.42, zFace + 0.125, 1, 1, 1, 0xc9a049, { frame: f });
  // steps down to the square
  addBox(kit, "stone", 1.08, 0.09, 0.34, 0, 0.045, zFace + 0.33, 0, stoneLight, { frame: f });
  addBox(kit, "stone", 1.26, 0.09, 0.38, 0, -0.015, zFace + 0.56, 0, stoneLight, { frame: f });
  // rose window
  const roseY = 1.6, roseZ = zFace + 0.16;
  addCyl(kit, "stone", 0.3, 0.3, 0.07, 18, 0, roseY, roseZ - 0.015, stoneLight, { frame: f, rx: Math.PI / 2 });
  addCyl(kit, "glassDay", 0.225, 0.225, 0.035, 18, 0, roseY, roseZ + 0.02, new THREE.Color("#26303b"), { frame: f, rx: Math.PI / 2 });
  addCyl(kit, "glassNight", 0.225, 0.225, 0.035, 18, 0, roseY, roseZ + 0.02, new THREE.Color("#ffc466").multiplyScalar(2.0), { frame: f, rx: Math.PI / 2 });
  // tracery spokes + outer ring
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    addBox(kit, "stone", 0.036, 0.2, 0.035, Math.cos(a) * 0.11, roseY + Math.sin(a) * 0.11, roseZ + 0.045, 0, stoneLight, { frame: f, rz: a + Math.PI / 2 });
  }
  addCyl(kit, "stone", 0.07, 0.07, 0.045, 8, 0, roseY, roseZ + 0.045, stoneLight, { frame: f, rx: Math.PI / 2 });
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU;
    addBox(kit, "stone", 0.06, 0.065, 0.1, Math.cos(a) * 0.31, roseY + Math.sin(a) * 0.31, roseZ, 0, stoneLight, { frame: f, rz: a + Math.PI / 2 });
  }
  // cobbled forecourt apron
  addDisc(kit, "cobble", 0.95, 0.72, 0, 0.035, zFace + 0.95, new THREE.Color("#c1b39d"), { frame: f, density: DENSITY.cobble, seg: 26 });

  kit.entity = prevEntity;
  return { frame: f, entity: eid };
}

/** Tall stained-glass window: dark blue-grey by day, glowing tincture by night. */
function stainedWindow(kit, wf, ww, wh, variant = 0, kind = 0, small = false) {
  const stone = new THREE.Color("#d3c7b1");
  const dayCol = new THREE.Color(["#24313f", "#22343a", "#2b2c40"][kind % 3]).multiplyScalar(small ? 0.9 : 1);
  const nightCols = ["#ffcb63", "#ff7d5e", "#6f9cff", "#66e0a8"];
  const nightCol = new THREE.Color(nightCols[(variant + kind) % nightCols.length]).multiplyScalar(kind === 1 ? 1.45 : 2.0);
  addBox(kit, "stone", ww + 0.07, wh + 0.06, 0.035, 0, 0, 0.005, 0, stone, { frame: wf, density: DENSITY.stone });
  addBox(kit, "glassDay", ww, wh, 0.016, 0, 0, 0.026, 0, dayCol, { frame: wf });
  addBox(kit, "glassNight", ww, wh, 0.016, 0, 0, 0.026, 0, nightCol, { frame: wf });
  addBox(kit, "stone", 0.022, wh, 0.022, 0, 0, 0.036, 0, stone, { frame: wf });
  addBox(kit, "stone", ww + 0.1, 0.035, 0.06, 0, -wh / 2 - 0.04, 0.03, 0, stone, { frame: wf });
  // a little pointed cap
  addCone(kit, "stone", ww * 0.55, wh * 0.26, 4, 0, wh / 2 + wh * 0.14 + 0.02, 0.012, stone, { frame: wf, yaw: Math.PI / 4 });
}

// ---- castle keep on its rise -----------------------------------------------------------------
export function buildKeep(plan, kit, out) {
  const rng = new Rng(`${plan.seed}:keep`);
  const base = plan.heightAt(plan.kc.x, plan.kc.z);
  const f = makeFrame(plan.kc.x, base, plan.kc.z, plan.keepYaw);
  f.m.multiply(new THREE.Matrix4().makeScale(1.12, 1.12, 1.12));
  const stone = new THREE.Color("#b9ad98");
  const stoneLight = new THREE.Color("#cdc1ab");
  const stoneDark = new THREE.Color("#978c79");
  const plaster = new THREE.Color("#e3d7bf");
  const timber = new THREE.Color("#4b3424");
  const slate = new THREE.Color("#56616d");
  const terracotta = new THREE.Color("#a54d36");
  const gold = new THREE.Color("#caa24a");
  const prevEntity = kit.entity;
  const eBailey = out.addEntity("castle", {
    x: plan.kc.x, z: plan.kc.z, y: base, r: 1.55, h: 2.05, hp: 3, label: "the keep",
    colors: [stone, stoneLight, stoneDark, terracotta, slate, gold, plaster],
  });
  kit.entity = eBailey;

  // cobbled bailey yard
  addDisc(kit, "cobble", 1.34, 1.34, 0, 0.035, 0.0, new THREE.Color("#b3a58e"), { frame: f, density: DENSITY.cobble, seg: 26 });

  // curtain wall ring with a gap at the gatehouse (+Z)
  const R = 1.56, wallH = 0.74, wallT = 0.23, gap = 0.23, segs = 30;
  for (let i = 0; i < segs; i++) {
    const a0 = gap + (TAU - 2 * gap) * (i / segs), a1 = gap + (TAU - 2 * gap) * ((i + 1) / segs), am = (a0 + a1) / 2;
    const p0 = { x: Math.sin(a0) * R, z: Math.cos(a0) * R }, p1 = { x: Math.sin(a1) * R, z: Math.cos(a1) * R };
    const mx = (p0.x + p1.x) / 2, mz = (p0.z + p1.z) / 2, dx = p1.x - p0.x, dz = p1.z - p0.z, len = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    const col = shade(stone, 0.94 + 0.06 * Math.sin(i * 1.7));
    addBox(kit, "stone", len + 0.025, wallH + 0.34, wallT, mx, (wallH - 0.34) / 2, mz, yaw, col, { frame: f });
    addBox(kit, "stone", len, 0.03, 0.16, mx, wallH + 0.015, mz, yaw, stoneLight, { frame: f });
    const nx = Math.sin(am), nz = Math.cos(am);
    for (const k of [-0.26, 0.26]) {
      const cx = mx + (dx / len) * len * k, cz = mz + (dz / len) * len * k;
      addBox(kit, "stone", len * 0.24, 0.15, 0.1, cx + nx * 0.075, wallH + 0.095, cz + nz * 0.075, yaw, stoneLight, { frame: f });
    }
  }
  // wall towers
  const towerAngles = [-0.64, 0.64, -1.58, 1.58, -2.48, 2.48, Math.PI];
  towerAngles.forEach((a, i) => {
    const x = Math.sin(a) * R, z = Math.cos(a) * R;
    addRoundTowerLocal(kit, f, x, z, -0.18, 0.3, 1.04, i % 3 === 1 ? stoneLight : stone, {
      seg: 10, merlons: 8, roof: i % 2 === 0, roofH: 0.44, roofColor: i % 4 === 0 ? slate : terracotta, finial: gold,
    });
  });

  // gatehouse facing the town
  const gz = R + 0.02;
  addArchPanel(kit, "stone", 0.92, 1.14, 0.3, 0.46, 0.68, 0.23, 0, -0.06, gz, 0, stoneLight, { frame: f });
  addBox(kit, "stone", 0.98, 0.1, 0.38, 0, 1.07, gz, 0, stoneLight, { frame: f });
  for (let k = -1; k <= 1; k++) addBox(kit, "stone", 0.2, 0.16, 0.1, k * 0.32, 1.19, gz + 0.14, 0, stoneLight, { frame: f });
  for (const s of [-1, 1]) {
    addBox(kit, "stone", 0.34, 1.5, 0.34, s * 0.38, 0.6, gz - 0.02, 0, shade(stone, 0.99), { frame: f });
    addBox(kit, "stone", 0.4, 0.1, 0.4, s * 0.38, 1.33, gz - 0.02, 0, stoneLight, { frame: f });
    for (const k of [-1, 1]) {
      addBox(kit, "stone", 0.11, 0.16, 0.11, s * 0.38 + k * 0.14, 1.45, gz + 0.14, 0, stoneLight, { frame: f });
      addBox(kit, "stone", 0.11, 0.16, 0.11, s * 0.38 + k * 0.14, 1.45, gz - 0.18, 0, stoneLight, { frame: f });
    }
  }
  // closed oak gate, slightly recessed
  addBox(kit, "timber", 0.45, 0.65, 0.07, 0, 0.31, gz + 0.02, 0, new THREE.Color("#3e2c1f"), { frame: f, density: 1.1 });
  addBox(kit, "painted", 0.025, 0.6, 0.025, 0, 0.31, gz + 0.065, 0, 0x2a2521, { frame: f });
  for (const yy of [0.16, 0.46]) addBox(kit, "painted", 0.44, 0.035, 0.03, 0, yy, gz + 0.062, 0, 0x2a2521, { frame: f });
  // heraldic shield above the gate
  const crest = out.heraldry.palettes[0];
  addBlob(kit, "painted", 0.16, 1, 0, 0.92, gz + 0.18, 1.05, 1.05, 0.35, new THREE.Color(crest.p), { frame: f });
  addBox(kit, "painted", 0.2, 0.045, 0.025, 0, 0.92, gz + 0.225, 0, new THREE.Color(crest.m), { frame: f });
  addBox(kit, "painted", 0.045, 0.2, 0.025, 0, 0.92, gz + 0.225, 0, new THREE.Color(crest.m), { frame: f });

  // gatehouse flag pole (front-left square tower)
  addCyl(kit, "painted", 0.014, 0.02, 0.72, 5, -0.38, 1.38 + 0.36, gz - 0.02, gold, { frame: f });
  out.flags.push({ pos: framePoint(f, -0.38, 2.1, gz - 0.02), w: 0.46, h: 0.27, heraldry: 1, phase: rng.range(0, 6), entity: eBailey });

  // --- the donjon ---
  const dx = -0.3, dz = -0.36;
  const donjonW = framePoint(f, dx, 0, dz);
  const eDonjon = out.addEntity("donjon", {
    x: donjonW.x, z: donjonW.z, y: base, r: 0.72, h: 4.25, hp: 3, label: "the donjon",
    colors: [stone, stoneLight, stoneDark, terracotta, gold, "#8c7b62"],
  });
  kit.entity = eDonjon;
  addBox(kit, "stone", 1.2, 0.52, 1.2, dx, 0.08, dz, 0, stoneDark, { frame: f });
  addBox(kit, "stone", 1.0, 2.26, 1.0, dx, 1.16, dz, 0, shade(stone, 1.02), { frame: f });
  // stone quoins at the corners
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(kit, "stone", 0.13, 2.2, 0.13, dx + sx * 0.47, 1.14, dz + sz * 0.47, 0, stoneLight, { frame: f });
  }
  // string courses
  for (const yy of [1.06, 1.68]) addBox(kit, "stone", 1.07, 0.055, 1.07, dx, yy, dz, 0, stoneLight, { frame: f });
  // corbelled fighting gallery
  for (let k = 0; k < 4; k++) {
    addBox(kit, "stone", 1.24, 0.24, 1.24, dx, 2.33, dz, 0, stoneLight, { frame: f });
    break;
  }
  addBox(kit, "stone", 1.16, 0.04, 1.16, dx, 2.47, dz, 0, shade(stone, 0.82), { frame: f });
  // merlons around the gallery
  for (const s of [-1, 1]) {
    for (let k = -2; k <= 2; k++) {
      addBox(kit, "stone", 0.16, 0.19, 0.11, dx + k * 0.24, 2.57, dz + s * 0.565, 0, stoneLight, { frame: f });
      addBox(kit, "stone", 0.11, 0.19, 0.16, dx + s * 0.565, 2.57, dz + k * 0.24, 0, stoneLight, { frame: f });
    }
  }
  // four corner tourelles with conical roofs
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = dx + sx * 0.5, tz = dz + sz * 0.5;
    addCyl(kit, "stone", 0.16, 0.185, 2.72, 10, tx, 1.34, tz, shade(stone, 1.03), { frame: f });
    addCyl(kit, "stone", 0.215, 0.18, 0.14, 10, tx, 2.7, tz, stoneLight, { frame: f });
    addCone(kit, "roof", 0.235, 0.52, 10, tx, 2.77 + 0.26, tz, shade(terracotta, 0.95 + 0.1 * sx * sz), { frame: f });
    addBlob(kit, "painted", 0.03, 0, tx, 2.77 + 0.52 + 0.02, tz, 1, 1, 1, gold, { frame: f });
  }
  // windows and door of the donjon: front (+Z) and right (+X, facing the courtyard)
  const frontFace = dz + 0.505, rightFace = dx + 0.505;
  const win1 = mulFrame(f, dx - 0.2, 1.38, frontFace, 0), win2 = mulFrame(f, dx + 0.2, 1.38, frontFace, 0);
  const win3 = mulFrame(f, dx, 1.98, frontFace, 0);
  addWindow(kit, win1, 0.11, 0.2, rng, { lit: true, timber: 0x3f2d20, shutters: false, glow: 2.3 });
  addWindow(kit, win2, 0.11, 0.2, rng, { lit: rng.chance(0.8), timber: 0x3f2d20, shutters: false, glow: 2.2 });
  addWindow(kit, win3, 0.13, 0.23, rng, { lit: true, timber: 0x3f2d20, shutters: false, glow: 2.4 });
  addWindow(kit, mulFrame(f, rightFace, 1.38, dz + 0.18, Math.PI / 2), 0.1, 0.19, rng, { lit: true, timber: 0x3f2d20, shutters: false });
  addWindow(kit, mulFrame(f, rightFace, 1.98, dz - 0.12, Math.PI / 2), 0.11, 0.21, rng, { lit: rng.chance(0.7), timber: 0x3f2d20, shutters: false });
  addWindow(kit, mulFrame(f, dx - 0.505, 1.55, dz - 0.05, -Math.PI / 2), 0.1, 0.2, rng, { lit: rng.chance(0.5), timber: 0x3f2d20, shutters: false });
  // donjon entrance
  const df = mulFrame(f, dx, 0.52, frontFace + 0.004, 0);
  addBox(kit, "timber", 0.23, 0.4, 0.04, 0, 0, 0, 0, new THREE.Color("#44301f"), { frame: df, density: 1.2 });
  addBox(kit, "stone", 0.36, 0.06, 0.13, 0, -0.19, 0.08, 0, stoneLight, { frame: df });
  // flag pole and city banner on top of the donjon
  addCyl(kit, "painted", 0.022, 0.032, 1.18, 6, dx, 2.56 + 0.59, dz, 0x8c7b62, { frame: f });
  addBlob(kit, "painted", 0.055, 0, dx, 3.77, dz, 1, 1, 1, gold, { frame: f });
  out.flags.push({ pos: framePoint(f, dx, 3.7, dz), w: 0.8, h: 0.46, heraldry: 0, phase: rng.range(0, 6), main: true, entity: eDonjon });

  // --- great hall on the right of the yard ---
  const hx = 0.57, hz = -0.04, hw = 0.86, hd = 0.94;
  const hallW = framePoint(f, hx, 0, hz);
  const eHall = out.addEntity("hall", {
    x: hallW.x, z: hallW.z, y: base, r: 0.64, h: 1.75, hp: 2, label: "the great hall",
    colors: [stone, stoneDark, stoneLight, terracotta, plaster, timber],
  });
  kit.entity = eHall;
  addBox(kit, "stone", hw + 0.08, 0.55, hd + 0.08, hx, 0.08, hz, 0, stoneDark, { frame: f });
  addBox(kit, "stone", hw, 1.02, hd, hx, 0.5, hz, 0, shade(stone, 0.99), { frame: f });
  addGableRoof(kit, f, hw, hd, 1.01, 0.56, "x", 0.065, terracotta, shade(terracotta, 0.76));
  for (const s of [-1, 1]) {
    const gx = hx + s * (hw / 2 - 0.01);
    kit.add("plaster", triPrismX(hd, 0.56, 0.055), f.m.clone().multiply(new THREE.Matrix4().makeTranslation(gx, 1.01, hz)), plaster);
    // timber king post + rakes on the visible gables
    addBox(kit, "timber", 0.055, 0.52, 0.05, gx + s * 0.035, 1.27, hz, 0, timber, { frame: f, density: 1.2 });
  }
  // windows on the hall's front wall (+Z)
  const hallFront = hz + hd / 2 + 0.004;
  addWindow(kit, mulFrame(f, hx - 0.2, 0.66, hallFront, 0), 0.11, 0.22, rng, { lit: true, timber, shutters: rng.chance(0.6), shutterColor: 0x5e6f5a });
  addWindow(kit, mulFrame(f, hx + 0.2, 0.66, hallFront, 0), 0.11, 0.22, rng, { lit: true, timber, shutters: false });
  // hall door
  addBox(kit, "timber", 0.22, 0.4, 0.035, hx, 0.21, hallFront + 0.01, 0, new THREE.Color("#493220"), { frame: f, density: 1.2 });
  // chimney on the hall roof
  const chX = hx + 0.22, chTop = 1.01 + 0.56 + 0.28;
  addBox(kit, "stone", 0.17, 0.58, 0.17, chX, chTop - 0.29, hz, 0, stoneLight, { frame: f });
  addBox(kit, "stone", 0.22, 0.055, 0.22, chX, chTop + 0.025, hz, 0, stoneDark, { frame: f });
  addCyl(kit, "painted", 0.048, 0.058, 0.13, 6, chX, chTop + 0.1, hz, 0x7b5c49, { frame: f, density: 1 });
  out.smoke.push({ pos: framePoint(f, chX, chTop + 0.2, hz), scale: 1.0, entity: eHall });

  // courtyard clutter: well, barrels, a hay cart side
  kit.entity = eBailey;
  addCyl(kit, "stone", 0.15, 0.16, 0.2, 10, 0.02, 0.13, 0.86, stoneLight, { frame: f });
  addCyl(kit, "painted", 0.115, 0.115, 0.02, 10, 0.02, 0.235, 0.86, new THREE.Color("#23414a"), { frame: f });
  for (const [bx, bz] of [[0.1, 0.52], [0.24, 0.6], [0.9, 0.4], [-0.05, -0.72]]) {
    addCyl(kit, "timber", 0.075, 0.085, 0.2, 8, bx, 0.14, bz, new THREE.Color("#7b5a3d"), { frame: f, density: 1.4 });
  }
  // freestanding stones and bushes around the plateau rim
  for (let i = 0; i < 9; i++) {
    const a = rng.range(0, TAU), rr = rng.range(1.78, 1.95);
    const c = new THREE.Color(rng.pick(["#7c8a52", "#6a7d47", "#8b8f54"]));
    addBlob(kit, "foliage", 0.22, 1, Math.sin(a) * rr, 0.16, Math.cos(a) * rr, rng.range(0.9, 1.3), rng.range(0.7, 1), rng.range(0.85, 1.2), c, { frame: f });
  }

  kit.entity = prevEntity;
  return { frame: f, entities: { bailey: eBailey, donjon: eDonjon, hall: eHall } };
}

function addRoundTowerLocal(kit, frame, x, z, baseY, r, h, color, opts = {}) {
  const seg = opts.seg ?? 10, yaw = opts.yaw ?? 0;
  const sf = { m: frame.m.clone().multiply(new THREE.Matrix4().makeTranslation(x, baseY, z)) };
  addCyl(kit, "stone", r * 1.08, r * 1.14, 0.55, seg, 0, 0.0, 0, shade(color, 0.92), { frame: sf });
  addCyl(kit, "stone", r, r * 1.03, h - 0.22, seg, 0, 0.24 + (h - 0.22) / 2, 0, color, { frame: sf });
  const pr = r * 1.15;
  addCyl(kit, "stone", pr, r * 0.98, 0.14, seg, 0, h - 0.04, 0, shade(color, 1.06), { frame: sf });
  addCyl(kit, "stone", 0.001, pr - 0.04, 0.025, seg, 0, h + 0.03, 0, shade(color, 0.82), { frame: sf });
  const merlons = opts.merlons ?? 8;
  for (let i = 0; i < merlons; i++) {
    const a = (i / merlons) * TAU + yaw;
    addBox(kit, "stone", (TAU * pr / merlons) * 0.54, 0.17, 0.1, Math.cos(a) * (pr - 0.04), h + 0.06, Math.sin(a) * (pr - 0.04), -a + Math.PI / 2, shade(color, 1.04), { frame: sf });
  }
  if (opts.roof) {
    const capH = opts.roofH ?? r * 1.8;
    addCone(kit, "roof", pr * 0.97, capH, seg, 0, h + 0.05 + capH / 2, 0, opts.roofColor ?? slateColor(), { frame: sf, thetaStart: yaw });
    addCyl(kit, "painted", 0.014, 0.02, 0.28, 5, 0, h + 0.05 + capH + 0.1, 0, opts.finial ?? 0xcaa24a, { frame: sf });
  }
  return h;
}
const slateColor = () => new THREE.Color("#56616d");
