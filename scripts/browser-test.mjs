/**
 * Reproducible browser gameplay test. Run: npm run test:browser
 * Env: FRONTLINE_TEST_SEED (default 20261227), PW_HEADED=1 to watch.
 * Starts its own Vite dev server and Chromium, and closes both on exit.
 */
import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

const SEED = process.env.FRONTLINE_TEST_SEED ?? "20261227";
const PORT = 4173;
const URL = `http://localhost:${PORT}/?e2e`;
const START = { fx: 0.6, fy: 0.5 }; // valid start site on the main continent for the fixed seed
const OCEAN = 0;
const log = (m) => console.log(`  ok  ${m}`);

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ headless: !process.env.PW_HEADED });
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const problems = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

  await page.goto(URL);
  // Headless Chromium does not request favicons itself, so fetch the one index.html declares.
  const href = await page.getAttribute('link[rel="icon"]', "href");
  const icon = await page.request.get(new globalThis.URL(href, URL).href);
  assert.equal(icon.status(), 200); assert.match(icon.headers()["content-type"] ?? "", /svg/);
  log(`favicon ${href} served with 200 (svg)`);

  // Menu -> fixed seed -> starting location -> deploy
  await page.fill("#in-seed", SEED);
  await page.selectOption("#in-opponents", { index: 1 });
  await page.click("#btn-location");
  const box = await page.locator("#start-map").boundingBox();
  await page.mouse.click(box.x + box.width * START.fx, box.y + box.height * START.fy);
  await page.locator("#btn-confirm").waitFor({ state: "visible" });
  assert.ok(await page.locator("#btn-confirm").isEnabled(), "start site must be valid for the fixed seed");
  await page.click("#btn-confirm");
  await page.locator("#game-canvas").waitFor();
  await page.waitForFunction(() => window.__frontline?.world?.tick > 0);
  log(`match launched with seed ${SEED}`);

  const landPct = async () => parseFloat(await page.locator("#stat-land").textContent());
  const rivalLand = () => page.evaluate(() => {
    const { world } = window.__frontline; let n = 0;
    for (const o of world.grid.owner) if (o > 0) n++;
    return n;
  });
  const message = () => page.locator("#game-message").textContent();

  // Screen position of a tile centre, from the live camera and canvas rect
  const toScreen = (tile) => page.evaluate((t) => {
    const { world, camera, canvas } = window.__frontline;
    const r = canvas.getBoundingClientRect();
    const x = t % world.grid.width, y = (t / world.grid.width) | 0;
    return { x: r.left + (x + 0.5 - camera.x) * camera.scale, y: r.top + (y + 0.5 - camera.y) * camera.scale };
  }, tile);
  const findTile = (kind) => page.evaluate(([kind, ocean]) => {
    const { world, camera, canvas } = window.__frontline;
    const { width: w, height: h, owner, terrain } = world.grid;
    const visible = (i) => {
      const sx = ((i % w) + 0.5 - camera.x) * camera.scale, sy = (((i / w) | 0) + 0.5 - camera.y) * camera.scale;
      return sx > 20 && sy > 20 && sx < canvas.width - 20 && sy < canvas.height - 20;
    };
    for (let i = 0; i < owner.length; i++) {
      if (!visible(i)) continue;
      if (kind === "owned" && owner[i] === 0) return i;
      if (kind === "neutral" && owner[i] === -1 && terrain[i] !== ocean) {
        const x = i % w, y = (i / w) | 0;
        if ([[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy]) => x+dx>=0 && x+dx<w && y+dy>=0 && y+dy<h && owner[(y+dy)*w+x+dx] === 0)) return i;
      }
    }
    return -1;
  }, [kind, OCEAN]);

  // Rejection of owned land: land % unchanged, message shown
  const startPct = await landPct();
  const owned = await findTile("owned"); assert.ok(owned >= 0, "an owned tile is visible");
  let p = await toScreen(owned); await page.mouse.click(p.x, p.y);
  await page.waitForFunction(() => document.querySelector("#game-message").textContent.includes("already yours"));
  log(`owned land rejected ("${(await message()).trim()}")`);

  // Far destination: the march must claim the route in order, not teleport
  const rivalBefore = await rivalLand();
  const pick = (kind) => page.evaluate(([kind, ocean]) => {
    const { world, camera, canvas } = window.__frontline;
    const { width: w, owner, terrain } = world.grid;
    const mine = [...owner.keys()].filter((i) => owner[i] === 0);
    for (let i = 0; i < owner.length; i++) {
      const sx = ((i % w) + 0.5 - camera.x) * camera.scale, sy = (((i / w) | 0) + 0.5 - camera.y) * camera.scale;
      if (sx < 260 || sy < 120 || sx > canvas.width - 260 || sy > canvas.height - 120) continue; // clear of the HUD
      const d = Math.min(...mine.map((m) => Math.abs((m % w) - (i % w)) + Math.abs(((m / w) | 0) - ((i / w) | 0))));
      if (kind === "ocean" && terrain[i] === ocean && d > 6) return i;
      if (kind === "far" && terrain[i] !== ocean && owner[i] === -1 && d >= 20 && d <= 24) return i;
    }
    return -1;
  }, [kind, OCEAN]);

  const sea = await pick("ocean"); assert.ok(sea >= 0, "an ocean tile is visible");
  p = await toScreen(sea); await page.mouse.click(p.x, p.y);
  await page.waitForFunction(() => document.querySelector("#game-message").textContent.includes("open water"));
  log("ocean destination rejected");

  const far = await pick("far"); assert.ok(far >= 0, "a far neutral tile is visible");
  p = await toScreen(far); await page.mouse.click(p.x, p.y);
  await page.waitForFunction(() => window.__frontline.world.attacks.some((a) => a.attackerId === 0 && a.route));
  const march = () => page.evaluate((t) => {
    const { world } = window.__frontline;
    const a = world.attacks.find((x) => x.attackerId === 0 && x.route);
    return { dest: world.grid.owner[t], progress: a?.progress, route: a?.route };
  }, far);
  const first = await march();
  assert.ok(first.route.length >= 20, "route is many tiles long");
  assert.equal(first.dest, -1, "destination is not claimed on launch");
  await page.waitForTimeout(800);
  const mid = await march();
  const owners = await page.evaluate((r) => r.map((t) => window.__frontline.world.grid.owner[t]), first.route);
  const claimed = owners.findIndex((o) => o !== 0);
  assert.ok(claimed > 0 && claimed < first.route.length && mid.dest === -1, "route is partly claimed");
  assert.ok(owners.slice(claimed).every((o) => o !== 0), "tiles are claimed in route order");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.waitForFunction(() => document.querySelector("#game-message").textContent.includes("Destination reached"), null, { timeout: 20000 });
  assert.equal((await march()).dest, 0);
  assert.ok((await landPct()) >= startPct);
  log(`destination reached over a ${first.route.length}-tile route (${claimed} claimed at mid-march)`);
  await page.waitForFunction((n) => {
    let c = 0; for (const o of window.__frontline.world.grid.owner) if (o > 0) c++; return c > n;
  }, rivalBefore, { timeout: 30000 });
  log("AI nation expanded");

  // Camera: wheel zoom first (at start scale the map fits the view, so panning is clamped), then keys and drag must each move it
  const cam = () => page.evaluate(() => ({ ...window.__frontline.camera }));
  const moveSum = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  await page.mouse.move(640, 360);
  const wheelBefore = await cam();
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -400);
  await page.waitForFunction((s) => window.__frontline.camera.scale > s * 1.5, wheelBefore.scale, { timeout: 4000 });
  const zoomed = await cam();
  log(`wheel zoom in ${wheelBefore.scale.toFixed(2)} -> ${zoomed.scale.toFixed(2)}`);

  // Opposite keys in pairs so the camera never sits against a clamped edge for the second key
  for (const [first, second] of [["d", "a"], ["s", "w"], ["ArrowRight", "ArrowLeft"], ["ArrowDown", "ArrowUp"]]) {
    for (const key of [first, second]) {
      const before = await cam();
      await page.keyboard.down(key);
      await page.waitForFunction((b) => Math.abs(window.__frontline.camera.x - b.x) + Math.abs(window.__frontline.camera.y - b.y) > 1, before, { timeout: 4000 });
      await page.keyboard.up(key);
      log(`key ${key} moved camera`);
    }
  }

  const dragBefore = await cam();
  await page.mouse.move(640, 360); await page.mouse.down(); await page.mouse.move(540, 310, { steps: 8 }); await page.mouse.up();
  assert.ok(moveSum(dragBefore, await cam()) > 1, "drag pans camera");
  log("mouse drag panned camera");

  const zoomedIn = await cam();
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 400);
  await page.waitForFunction((s) => window.__frontline.camera.scale < s, zoomedIn.scale, { timeout: 4000 });
  log(`wheel zoom out -> ${(await cam()).scale.toFixed(2)}`);

  assert.deepEqual(problems, [], `console warnings/errors:\n${problems.join("\n")}`);
  log("no console errors or warnings");
  console.log("PASS");
} catch (e) {
  failed = true; console.error("FAIL", e);
} finally {
  await browser.close(); await server.close();
}
process.exit(failed ? 1 : 0);

