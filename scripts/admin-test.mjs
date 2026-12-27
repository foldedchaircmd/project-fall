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
  const panel = page.locator("#admin-panel");
  const admin = () => page.evaluate(() => {
    const { admin, players } = window.__frontline.world;
    return { ...admin.countries[0], rivals: admin.countries.slice(1).filter((c) => c.capital !== null).length,
      provinces: admin.provinces.filter((p) => p.country === 0).map((p) => ({ ...p })), capBonus: players[0].capBonus };
  });

  assert.ok((await admin()).rivals > 0, "rivals start with capitals");
  await panel.getByRole("button", { name: "Establish capital" }).click();
  // Click an owned, settleable tile through the real canvas input.
  const spot = await page.evaluate(() => {
    const { world, camera, canvas } = window.__frontline;
    const w = world.grid.width;
    for (const t of world.grid.owner.borders[0]) {
      const i = [t, t + 1, t - 1, t + w, t - w].find((n) => world.grid.owner.get(n) === 0 && world.grid.terrain.get(n) !== 3) ?? t;
      const r = canvas.getBoundingClientRect();
      const x = r.left + ((i % w) + 0.5 - camera.x) * camera.scale, y = r.top + (Math.floor(i / w) + 0.5 - camera.y) * camera.scale;
      if (document.elementFromPoint(x, y) === canvas) return { x, y };
    }
  });
  await page.mouse.click(spot.x, spot.y);
  let s = await admin();
  assert.notEqual(s.capital, null, "capital established");
  assert.equal(s.provinces.length, 1, "one province");
  console.log("  ok  capital and first province created");

  const before = s.treasury;
  await panel.getByRole("button", { name: "Invest 25 in province" }).click();
  s = await admin();
  assert.ok(s.treasury < before - 20, "treasury spent");
  console.log("  ok  provincial investment spends treasury");

  await panel.locator("input[type=range]").fill("80");
  assert.equal((await admin()).provinces[0].autonomy, 0.8);
  console.log("  ok  autonomy slider updates the province");

  await page.waitForFunction(() => window.__frontline.world.players[0].capBonus > 0, null, { timeout: 90000 });
  s = await admin();
  console.log(`  ok  development level ${s.provinces[0].development}, troop capacity +${s.capBonus}, treasury ${s.treasury.toFixed(1)}`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${SIZE}.png` });

  await page.setViewportSize({ width: 390, height: 780 });
  await page.waitForTimeout(500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${SIZE}-phone.png` });

  assert.deepEqual(problems, []);
  console.log("PASS");
} catch (e) {
  failed = true; console.error("FAIL", e.message);
} finally {
  await browser.close(); await server.close();
}
process.exit(failed ? 1 : 0);
