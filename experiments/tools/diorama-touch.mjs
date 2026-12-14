// Touch check for the medieval diorama: emulates a phone (390x844, DPR 2, touch) and drives real
// CDP touch gestures on the canvas: one finger orbits and stops the auto-rotation, two fingers pinch
// to zoom. Prints JSON and exits 1 if either gesture failed.
//
//   node experiments/tools/diorama-touch.mjs experiments/6-medieval-diorama
import pw from "playwright-core";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, normalize, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = pw;
const target = process.argv[2] ?? "experiments/6-medieval-diorama";
const root = resolve(dirname(target));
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
const url = `http://127.0.0.1:${server.address().port}/${basename(target)}/?seed=731942`;

const executablePath = process.env.CHROMIUM_PATH ?? (process.platform === "win32"
  ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
  : fileURLToPath(new URL("../../games/tools/chromium-capped.sh", import.meta.url)));
const browser = await chromium.launch({
  executablePath, headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--single-process", "--no-zygote", "--disable-dev-shm-usage", "--js-flags=--max-old-space-size=256"],
});
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.location().url)) errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(url, { waitUntil: "load", timeout: 40000 });
await page.waitForTimeout(6000);
const cdp = await context.newCDPSession(page);
const snap = async () => page.evaluate(() => {
  const e = window.experiment, cam = e.camera, t = e.lab.orbit.target;
  const dx = cam.position.x - t.x, dy = cam.position.y - t.y, dz = cam.position.z - t.z;
  return { autoRotate: e.state().autoRotate, shots: e.state().shots, azimuth: +(Math.atan2(dx, dz) * 180 / Math.PI).toFixed(2), distance: +Math.hypot(dx, dy, dz).toFixed(2) };
});
const touch = async (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 12, radiusY: 12, force: 1 })) });
const before = await snap();

// one finger: drag right across the town, below the title and above the dock
await touch("touchStart", [[180, 560]]);
for (let i = 1; i <= 8; i++) { await touch("touchMove", [[180 + i * 9, 560 + i * 1.5]]); await page.waitForTimeout(35); }
await touch("touchEnd", []);
await page.waitForTimeout(900);
const afterOrbit = await snap();

// two fingers: pinch out (zoom in)
await touch("touchStart", [[165, 600], [225, 600]]);
for (let i = 1; i <= 8; i++) { await touch("touchMove", [[165 - i * 7, 600], [225 + i * 7, 600]]); await page.waitForTimeout(35); }
await touch("touchEnd", []);
await page.waitForTimeout(900);
const afterPinch = await snap();
if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, "touch-after.jpg"), type: "jpeg", quality: 78 });

const orbitOk = before.autoRotate === true && afterOrbit.autoRotate === false && Math.abs(afterOrbit.azimuth - before.azimuth) > 4;
const pinchOk = Math.abs(afterPinch.distance - afterOrbit.distance) > 0.5;
const noAccidentalShot = before.shots === 0 && afterOrbit.shots === 0 && afterPinch.shots === 0; // drags and pinches must not loose the catapult
console.log(JSON.stringify({ url, before, afterOrbit, afterPinch, orbitOk, pinchOk, noAccidentalShot, errors }, null, 2));
await browser.close(); server.close();
process.exit(errors.length || !orbitOk || !pinchOk || !noAccidentalShot ? 1 : 0);
