// Screenshots of the art layer: picker, overview, expansion with AI, close zoom.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createServer } from "vite";
import { chromium } from "playwright";

mkdirSync("test-output", { recursive: true });
const server = await createServer({ server: { port: 4176 }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch();
for (const [region, size] of [["europe", "medium"], ["world", "large"], ["british-isles", "extra-large"]]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:4176/?e2e");
  await page.selectOption("#in-region", region);
  await page.selectOption("#in-size", size);
  await page.click("#btn-location");
  const box = await page.locator("#start-map").boundingBox();
  let spot;
  search: for (let fy = 0.45; fy < 0.85; fy += 0.04) for (let fx = 0.45; fx < 0.8; fx += 0.03) {
    spot = { x: box.x + box.width * fx, y: box.y + box.height * fy };
    await page.mouse.click(spot.x, spot.y);
    if (await page.locator("#btn-confirm").isEnabled()) break search;
  }
  const shot = (name) => page.screenshot({ path: `test-output/art-${region}-${name}.png` });
  await shot("picker");
  await page.click("#btn-confirm");
  await page.waitForFunction(() => window.__frontline?.world.tick > 5);
  // Click beside the capital to start a broad expansion.
  const target = await page.evaluate(() => {
    const { world, camera } = window.__frontline;
    const { width } = world.grid; const owner = world.grid.owner.toArray(), terrain = world.grid.terrain.toArray();
    const t = owner.findIndex((o, i) => o === -1 && terrain[i] !== 0 && (owner[i - 1] === 0 || owner[i - width] === 0));
    return { x: ((t % width) - Math.floor(t / width) + 0.5 - camera.x) * camera.scale, y: (((t % width) + Math.floor(t / width)) / 2 + 0.5 - camera.y) * camera.scale };
  });
  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(6000);
  const rate = await page.evaluate(async () => {
    const tick = window.__frontline.world.tick;
    let frames = 0;
    const count = () => { frames++; requestAnimationFrame(count); };
    requestAnimationFrame(count);
    await new Promise((r) => setTimeout(r, 2000));
    return { ticks: (window.__frontline.world.tick - tick) / 2, fps: frames / 2 };
  });
  await shot("overview");
  const home = await page.evaluate(() => {
    const { world, camera } = window.__frontline;
    const { width } = world.grid; const owner = world.grid.owner.toArray();
    const t = owner.indexOf(0);
    return { x: ((t % width) - Math.floor(t / width) - camera.x) * camera.scale, y: (((t % width) + Math.floor(t / width)) / 2 - camera.y) * camera.scale };
  });
  await page.mouse.move(home.x, home.y);
  for (let i = 0; i < 2; i++) await page.mouse.wheel(0, -400);
  await page.waitForTimeout(600);
  await shot("mid");
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -400);
  await page.waitForTimeout(600);
  await shot("close");
  assert.deepEqual(errors, []);
  console.log("ok", region, size, JSON.stringify(rate));
  await page.close();
}
await browser.close();
await server.close();
