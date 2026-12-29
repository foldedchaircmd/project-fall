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
  await page.selectOption("#in-region", "procedural");
  await page.selectOption("#in-size", "very-small");
  await page.click("#btn-location");
  const box = await page.locator("#start-map").boundingBox();
  for (let n = 0; n < 200 && !(await page.locator("#btn-confirm").isEnabled()); n++) {
    await page.mouse.click(box.x + box.width * (0.3 + (n % 10) * 0.045), box.y + box.height * (0.3 + Math.floor(n / 10) * 0.022));
  }
  await page.locator("#btn-confirm").waitFor({ state: "visible" });
  assert.ok(await page.locator("#btn-confirm").isEnabled(), "start site must be valid for the fixed seed");
  await page.click("#btn-confirm");
  await page.locator("#game-canvas").waitFor();
  await page.waitForFunction(() => window.__frontline?.world?.tick > 0);
  log(`match launched with seed ${SEED}`);

  const landPct = async () => parseFloat(await page.locator("#stat-land").textContent());
  const rivalLand = () => page.evaluate(() => {
    const { world } = window.__frontline; let n = 0;
    for (const o of world.grid.owner.toArray()) if (o > 0) n++;
    return n;
  });
  const message = () => page.locator("#game-message").textContent();

  // Screen position of a tile centre, from the live camera and canvas rect (2:1 iso projection)
  const toScreen = (tile) => page.evaluate((t) => {
    const { world, camera, canvas } = window.__frontline;
    const r = canvas.getBoundingClientRect();
    const x = t % world.grid.width, y = (t / world.grid.width) | 0;
    return { x: r.left + (x - y + 0.5 - camera.x) * camera.scale, y: r.top + ((x + y) / 2 + 0.5 - camera.y) * camera.scale };
  }, tile);
  const findTile = (kind) => page.evaluate(([kind, ocean]) => {
    const { world, camera, canvas } = window.__frontline;
    const { width: w, height: h } = world.grid; const owner = world.grid.owner.toArray(), terrain = world.grid.terrain.toArray();
    const visible = (i) => {
      const x = i % w, y = (i / w) | 0;
      const sx = (x - y + 0.5 - camera.x) * camera.scale, sy = ((x + y) / 2 + 0.5 - camera.y) * camera.scale;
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

  // A distant neutral tile selects a direction for a broad frontier wave, not a one-tile route.
  const rivalBefore = await rivalLand();
  const startOwned = await page.evaluate(() => window.__frontline.world.grid.owner.counts[0]);
  const far = await page.evaluate((ocean) => {
    const { world, camera, canvas } = window.__frontline;
    const { width: w } = world.grid; const owner = world.grid.owner.toArray(), terrain = world.grid.terrain.toArray();
    const origin = owner.findIndex((o) => o === 0);
    const ox = origin % w, oy = (origin / w) | 0;
    for (let i = 0; i < owner.length; i++) {
      const x = i % w, y = (i / w) | 0;
      const sx = (x - y + 0.5 - camera.x) * camera.scale;
      const sy = ((x + y) / 2 + 0.5 - camera.y) * camera.scale;
      if (sx < 260 || sy < 120 || sx > canvas.width - 260 || sy > canvas.height - 120) continue;
      if (owner[i] !== -1 || terrain[i] === ocean) continue;
      const d = Math.abs((i % w) - ox) + Math.abs(((i / w) | 0) - oy);
      if (d >= 18 && d <= 28) return i;
    }
    return -1;
  }, OCEAN);
  assert.ok(far >= 0, "a distant neutral land sector is visible");
  p = await toScreen(far);
  await page.mouse.click(p.x, p.y);
  await page.waitForFunction(() => document.querySelector("#game-message").textContent.includes("Frontier push ordered"));
  const order = await page.evaluate((tile) => {
    const attack = window.__frontline.world.attacks.find((a) => a.attackerId === 0 && a.targetId === -1);
    return attack ? { targetTile: attack.targetTile, hasRoute: Array.isArray(attack.route), owner: window.__frontline.world.grid.owner.get(tile) } : null;
  }, far);
  assert.ok(order, "a human frontier order was created");
  assert.equal(order.targetTile, far, "clicked sector directs the push");
  assert.equal(order.hasRoute, false, "the push is not a one-tile route");
  assert.equal(order.owner, -1, "the distant sector is not claimed instantly");
  await page.waitForFunction((n) => window.__frontline.world.grid.owner.counts[0] >= n + 3, startOwned, { timeout: 10000 });
  const pushed = await page.evaluate((tile) => ({
    playerTiles: window.__frontline.world.grid.owner.counts[0],
    targetOwner: window.__frontline.world.grid.owner.get(tile),
    connected: (() => {
      const { width, height } = window.__frontline.world.grid; const owner = window.__frontline.world.grid.owner.toArray();
      const start = owner.findIndex((o) => o === 0);
      const seen = new Uint8Array(owner.length), stack = [start];
      seen[start] = 1;
      while (stack.length) {
        const i = stack.pop(), x = i % width, y = (i / width) | 0;
        for (const n of [x > 0 ? i - 1 : -1, x + 1 < width ? i + 1 : -1, y > 0 ? i - width : -1, y + 1 < height ? i + width : -1]) {
          if (n >= 0 && !seen[n] && owner[n] === 0) { seen[n] = 1; stack.push(n); }
        }
      }
      return owner.reduce((count, o, i) => count + Number(o === 0 && seen[i]), 0);
    })()
  }), far);
  assert.equal(pushed.connected, pushed.playerTiles, "all claimed territory remains connected");
  assert.equal(pushed.targetOwner, -1, "front advances as an area; it does not teleport to the clicked sector");
  log("broad frontier expanded from " + startOwned + " to " + pushed.playerTiles + " tiles toward the selected sector");
  await page.waitForFunction((n) => {
    let c = 0; for (const o of window.__frontline.world.grid.owner.toArray()) if (o > 0) c++; return c > n;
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

