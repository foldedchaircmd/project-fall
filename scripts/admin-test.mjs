/** Browser test for the administration layer. Run: npm run test:admin (ADMIN_SIZE, ADMIN_SHOTS=dir). */
import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";

const URL = "http://localhost:4174/?e2e";
const SIZE = process.env.ADMIN_SIZE ?? "very-small";
const SHOTS = process.env.ADMIN_SHOTS;
const server = await createServer({ server: { port: 4174, strictPort: true }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch();
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const problems = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto(URL);
  await page.fill("#in-seed", "20261227");
  await page.selectOption("#in-opponents", { index: 1 });
  await page.selectOption("#in-region", "procedural");
  await page.selectOption("#in-size", SIZE);
  await page.click("#btn-location");
  const box = await page.locator("#start-map").boundingBox();
  for (let n = 0; n < 200 && !(await page.locator("#btn-confirm").isEnabled()); n++) {
    await page.mouse.click(box.x + box.width * (0.3 + (n % 10) * 0.045), box.y + box.height * (0.3 + Math.floor(n / 10) * 0.022));
  }
  await page.click("#btn-confirm");
  await page.waitForFunction(() => window.__frontline?.world?.tick > 10);
  const dock = page.locator("#hud .dock");
  const card = page.locator("#side-window");
  const admin = () => page.evaluate(() => {
    const { admin, players } = window.__frontline.world;
    return { ...admin.countries[0], rivals: admin.countries.slice(1).filter((c) => c.capital !== null).length,
      provinces: admin.provinces.filter((p) => p.country === 0).map((p) => ({ ...p })), capBonus: players[0].capBonus };
  });

  assert.ok((await admin()).rivals > 0, "rivals start with capitals");
  await dock.getByRole("button", { name: "Found capital" }).click();
  // Click an owned, settleable tile through the real canvas input.
  const spot = await page.evaluate(() => {
    const { world, camera, canvas } = window.__frontline;
    const w = world.grid.width;
    for (const t of world.grid.owner.borders[0]) {
      const i = [t, t + 1, t - 1, t + w, t - w].find((n) => world.grid.owner.get(n) === 0 && world.grid.terrain.get(n) !== 3) ?? t;
      const r = canvas.getBoundingClientRect();
      const x = r.left + ((i % w) - (Math.floor(i / w)) + 0.5 - camera.x) * camera.scale, y = r.top + (((i % w) + Math.floor(i / w)) / 2 + 0.5 - camera.y) * camera.scale;
      if (document.elementFromPoint(x, y) === canvas) return { x, y };
    }
  });
  await page.mouse.click(spot.x, spot.y);
  let s = await admin();
  assert.notEqual(s.capital, null, "capital established");
  assert.equal(s.provinces.length, 1, "one province");
  console.log("  ok  capital and first province created");
  const town = () => page.evaluate(() => { const a = window.__frontline.world.admin; const t = a.towns[a.countries[0].capital]; return { buildings: t?.buildings.length ?? 0, fields: t?.fields.length ?? 0 }; });
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${SIZE}-${name}.png` }); };
  await page.waitForTimeout(1500);
  assert.ok((await town()).buildings >= 1, "first building within 2 s");
  await shot("0s");
  await page.waitForTimeout(18500);
  await shot("20s");
  const at20 = await town();
  await page.waitForTimeout(40000);
  await shot("60s");
  const at60 = await town();
  assert.ok(at60.buildings > at20.buildings && at60.fields > 0, "town keeps growing");
  console.log("  ok  growth", JSON.stringify({ at20, at60 }));

  s = await admin();
  const rivals = await page.evaluate(() => { const a = window.__frontline.world.admin; return a.settlements.filter((t) => t.country > 0).map((t) => a.towns[t.id]?.buildings.length ?? 0); });
  assert.ok(rivals.length && rivals.every((n) => n > 0), "rival towns grow too");
  console.log("  ok  rival town buildings", rivals.join(","));
  const before = s.treasury;
  await card.getByRole("button", { name: "Invest 25 gold" }).click();
  s = await admin();
  assert.ok(s.treasury < before - 20, "treasury spent");
  console.log("  ok  investing from the town card spends gold");

  await card.getByRole("button", { name: "More" }).click();
  await card.locator("input[type=range]").fill("80");
  assert.equal((await admin()).provinces[0].autonomy, 0.8);
  console.log("  ok  province share slider works");
  await card.locator("input[type=range]").fill("40");

  // A second town, a few cells away, gets a road to the capital.
  await dock.getByRole("button", { name: /Found town|Cancel/ }).waitFor();
  const second = await page.evaluate(async () => {
    const { world } = window.__frontline;
    const { foundSettlement } = await import("/src/sim/admin.ts");
    world.admin.countries[0].treasury += 200;
    const w = world.grid.width, home = world.admin.settlements[world.admin.countries[0].capital].tile;
    const own = [];
    for (let t = 0; t < world.grid.owner.length; t++) if (world.grid.owner.get(t) === 0) own.push(t);
    const gap = (t) => Math.hypot((t % w) - (home % w), Math.floor(t / w) - Math.floor(home / w));
    for (const t of own.sort((p, q) => Math.abs(gap(p) - 24) - Math.abs(gap(q) - 24))) if (foundSettlement(world, 0, t) === null) return gap(t);
    return null;
  });
  if (second !== null) {
    await page.waitForFunction(() => window.__frontline.world.admin.roads.some((r) => r?.finished && window.__frontline.world.admin.settlements[r.from].country === 0), null, { timeout: 60000 });
    console.log(`  ok  road finished (town ${second.toFixed(0)} tiles away)`);
    await page.waitForTimeout(3000);
    await shot("road");
    await page.mouse.move(640, 300);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 200);
    await page.waitForTimeout(500);
    await shot("zoomed-out");
  } else console.log("  skip  no room for a second town");

  await page.waitForFunction(() => window.__frontline.world.players[0].capBonus > 0, null, { timeout: 90000 });
  s = await admin();
  console.log(`  ok  development level ${s.provinces[0].development}, troop capacity +${s.capBonus}, treasury ${s.treasury.toFixed(1)}`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${SIZE}.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${SIZE}-phone.png` });

  const phone = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  phone.on("pageerror", (e) => problems.push(e.message));
  await phone.goto(URL);
  await phone.fill("#in-seed", "7");
  await phone.selectOption("#in-region", "procedural");
  await phone.selectOption("#in-size", SIZE);
  await phone.click("#btn-location");
  const map = await phone.locator("#start-map").boundingBox();
  for (let n = 0; n < 200 && !(await phone.locator("#btn-confirm").isEnabled()); n++) {
    await phone.mouse.click(map.x + map.width * (0.3 + (n % 10) * 0.045), map.y + map.height * (0.3 + Math.floor(n / 10) * 0.022));
  }
  await phone.click("#btn-confirm");
  await phone.waitForFunction(() => window.__frontline?.world?.tick > 5);
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.waitForTimeout(500);
  await phone.getByRole("button", { name: "Found capital" }).click();
  const at = await phone.evaluate(() => {
    const { world, camera, canvas } = window.__frontline, w = world.grid.width;
    for (const t of world.grid.owner.borders[0]) for (const i of [t + 1, t - 1, t + w, t - w, t]) {
      const x = ((i % w) - (Math.floor(i / w)) + 0.5 - camera.x) * camera.scale, y = (((i % w) + Math.floor(i / w)) / 2 + 0.5 - camera.y) * camera.scale;
      if (world.grid.owner.get(i) === 0 && world.grid.terrain.get(i) !== 3 && document.elementFromPoint(x, y) === canvas) return { x, y };
    }
  });
  await phone.mouse.click(at.x, at.y);
  await phone.waitForTimeout(20000);
  if (SHOTS) await phone.screenshot({ path: `${SHOTS}/${SIZE}-phone-new.png` });

  assert.deepEqual(problems, []);
  console.log("PASS");
} catch (e) {
  failed = true; console.error("FAIL", e.message);
} finally {
  await browser.close(); await server.close();
}
process.exit(failed ? 1 : 0);
