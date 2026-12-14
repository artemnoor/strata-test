// Catapult / destruction check for the medieval diorama.
// Uses real pointer clicks (and a real tap on a phone page) to shell the town, proves that a drag
// does NOT fire, that buildings disappear from the merged meshes and that Repair brings them back,
// and saves timed screenshots. Runs on the GPU when available (set GPU=0 to force SwiftShader).
//
//   node experiments/tools/diorama-siege.mjs experiments/6-medieval-diorama   (SHOT_DIR=dir for shots)
import pw from "playwright-core";
import { createServer } from "node:http";
import { readFile, stat, mkdir } from "node:fs/promises";
import { extname, join, resolve, normalize, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = pw;
const target = process.argv[2] ?? "experiments/6-medieval-diorama";
const root = resolve(dirname(target));
const shotDir = process.env.SHOT_DIR ?? null;
if (shotDir) await mkdir(shotDir, { recursive: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg" };
const server = createServer(async (req, res) => {
  try {
    let p = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
    let file = join(root, p);
    if (!file.startsWith(root)) throw new Error("outside");
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(body);
  } catch { if (!res.headersSent) res.writeHead(404); res.end("not found"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/${basename(target)}/`;

const executablePath = process.env.CHROMIUM_PATH ?? (process.platform === "win32"
  ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
  : fileURLToPath(new URL("../../games/tools/chromium-capped.sh", import.meta.url)));
const gpu = process.env.GPU !== "0";
const browser = await chromium.launch({
  executablePath, headless: true,
  args: gpu ? ["--disable-extensions", "--disable-background-networking"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--single-process", "--no-zygote", "--disable-dev-shm-usage"],
});
const errors = [];
const watch = (page) => {
  page.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.location().url)) errors.push("console: " + m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url()));
};
const snap = (page) => page.evaluate(() => {
  const e = window.experiment, s = e.state(), api = e.api;
  return {
    shots: s.shots, destroyed: s.destroyed, destructible: s.destructible, siege: s.siege, autoRotate: s.autoRotate,
    alive: api.siegeEntities().filter((q) => q && q.alive).length,
    dead: api.siegeEntities().filter((q) => q && !q.alive).map((q) => q.label),
    hint: document.getElementById("siege-text")?.textContent,
    repairDisabled: document.getElementById("btn-repair")?.disabled,
  };
});
const shot = async (page, name) => { if (shotDir) await page.screenshot({ path: join(shotDir, name), type: "jpeg", quality: 80 }); };

// ---------------- desktop ----------------
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
watch(page);
await page.goto(`${base}?seed=731942&spin=0`, { waitUntil: "load", timeout: 45000 });
await page.waitForTimeout(5000);
await page.evaluate(() => window.experiment.api.prepare("overview", false));
await page.waitForTimeout(400);
const initial = await snap(page);
const targetPoint = await page.evaluate(() => window.experiment.api.worldPointAt(0.51, 0.41));

// a drag must orbit, not fire
await page.mouse.move(640, 330); await page.mouse.down();
for (let i = 1; i <= 8; i++) { await page.mouse.move(640 + i * 9, 330 + i * 2); await page.waitForTimeout(25); }
await page.mouse.up(); await page.waitForTimeout(450);
const afterDrag = await snap(page);
const dragDidNotFire = afterDrag.shots === 0;

// real click on the roofs
await page.mouse.click(640, 336);
await page.waitForTimeout(1950);
const impact = await snap(page);
await shot(page, "siege-impact.jpg");
await page.waitForTimeout(2600);
const settled = await snap(page);
await shot(page, "siege-after.jpg");
const clickFired = impact.shots === 1 && (impact.destroyed > 0 || settled.destroyed > 0) && impact.alive < initial.destructible;

// keyboard R repairs
await page.keyboard.press("r");
await page.waitForTimeout(700);
const repaired = await snap(page);
await shot(page, "siege-repaired.jpg");
const repairWorked = repaired.destroyed === 0 && repaired.shots === 0 && repaired.siege.chunks === 0 && repaired.siege.sites === 0 && repaired.alive === initial.destructible && repaired.repairDisabled === true;

// two quick clicks: the second target queues behind the first shot
await page.mouse.click(600, 370);
await page.waitForTimeout(160);
await page.mouse.click(700, 360);
await page.waitForTimeout(4800);
const doubleShot = await snap(page);
const twoShots = doubleShot.shots === 2 && doubleShot.destroyed >= 2;
await shot(page, "siege-double.jpg");

// close-up: market under fire
await page.evaluate(() => window.experiment.api.repair());
await page.evaluate(() => window.experiment.api.setView("market", true));
await page.waitForTimeout(500);
await page.mouse.click(640, 400);
await page.waitForTimeout(2000);
const marketImpact = await snap(page);
await shot(page, "siege-market.jpg");
const marketFired = marketImpact.shots >= 1 && marketImpact.destroyed > 0;

// ---------------- phone ----------------
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
watch(phone);
await phone.goto(`${base}?seed=731942&spin=0`, { waitUntil: "load", timeout: 45000 });
await phone.waitForTimeout(5000);
await phone.evaluate(() => window.experiment.api.prepare("overview", false));
await phone.waitForTimeout(400);
const phoneBefore = await snap(phone);
await phone.touchscreen.tap(200, 388);
await phone.waitForTimeout(2250);
const phoneAfter = await snap(phone);
await shot(phone, "siege-phone.jpg");
const tapFired = phoneAfter.shots === 1 && phoneAfter.alive <= phoneBefore.alive && (phoneAfter.destroyed > 0 || phoneAfter.siege.chunks > 0);

// explicit API fire at a known house cluster + repair
const apiFire = await page.evaluate(async () => {
  const e = window.experiment, api = e.api;
  api.repair();
  const houses = api.siegeEntities().filter((q) => q && q.kind === "house" && q.alive);
  const h = houses[Math.floor(houses.length / 2)];
  const ok = api.fireAt(h.x, h.z);
  await new Promise((r) => setTimeout(r, 2600));
  const s1 = api.siegeState();
  api.repair();
  const s2 = api.siegeState();
  return { ok, target: h.id, afterFire: s1, afterRepair: s2 };
});
const apiOk = apiFire.ok && apiFire.afterFire.shots === 1 && apiFire.afterFire.destroyed >= 1 && apiFire.afterRepair.destroyed === 0;

// tough landmarks survive a direct hit: the minster has 3 HP, a direct hit takes 2, the second razes it
const tough = await page.evaluate(async () => {
  const api = window.experiment.api;
  api.repair();
  const m = api.siegeEntities().find((q) => q && q.kind === "minster");
  const max = api.siegeEntities().find((q) => q && q.id === m.id).hp;
  api.fireAt(m.x, m.z);
  await new Promise((r) => setTimeout(r, 2500));
  const afterOne = api.siegeEntities().find((q) => q && q.id === m.id);
  api.fireAt(m.x, m.z);
  await new Promise((r) => setTimeout(r, 2500));
  const afterTwo = api.siegeEntities().find((q) => q && q.id === m.id);
  api.repair();
  return { id: m.id, max, afterOne: { hp: afterOne.hp, alive: afterOne.alive }, afterTwo: { hp: afterTwo.hp, alive: afterTwo.alive } };
});
const toughOk = tough.max === 3 && tough.afterOne.alive === true && tough.afterOne.hp === 1 && tough.afterTwo.alive === false;

const result = {
  url: base, gpu, targetPoint: targetPoint && { x: +targetPoint.x.toFixed(2), z: +targetPoint.z.toFixed(2) },
  initial: { destructible: initial.destructible, shots: initial.shots, hint: initial.hint },
  dragDidNotFire, afterDragShots: afterDrag.shots,
  clickFired, impact: { shots: impact.shots, destroyed: impact.destroyed, chunks: impact.siege.chunks, sites: impact.siege.sites, dead: impact.dead.slice(0, 8), hint: impact.hint },
  settled: { destroyed: settled.destroyed, chunks: settled.siege.chunks, sites: settled.siege.sites },
  repairWorked, repaired: { destroyed: repaired.destroyed, alive: repaired.alive, shots: repaired.shots, hint: repaired.hint },
  twoShots, doubleShot: { shots: doubleShot.shots, destroyed: doubleShot.destroyed },
  marketFired, marketImpact: { shots: marketImpact.shots, destroyed: marketImpact.destroyed },
  tapFired, phone: { shots: phoneAfter.shots, destroyed: phoneAfter.destroyed, chunks: phoneAfter.siege.chunks },
  apiOk, apiFire: { before: { shots: 1 }, afterFire: apiFire.afterFire, afterRepair: apiFire.afterRepair },
  toughOk, tough,
  errors,
};
console.log(JSON.stringify(result, null, 2));
await browser.close(); server.close();
const pass = dragDidNotFire && clickFired && repairWorked && twoShots && marketFired && tapFired && apiOk && toughOk && errors.length === 0;
process.exit(pass ? 0 : 1);
