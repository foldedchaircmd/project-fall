// Every theatre and size preview, two launches, narrow layout. Screenshots in test-output/.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createServer } from "vite";
import { chromium } from "playwright";
const server = await createServer({ server: { port: 4175 }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
mkdirSync("test-output", { recursive: true });
const open = () => page.goto("http://localhost:4175/?e2e");
const map = () => page.evaluate(() => document.querySelector("#start-map").toDataURL());
await open();
const seen = new Set();
for (const region of ["world", "asia", "southeast-asia", "europe", "british-isles", "russia", "middle-east"]) {
  await page.selectOption("#in-region", region);
  for (const size of ["very-small", "small", "medium", "large", "extra-large"]) {
    await page.selectOption("#in-size", size);
    seen.add(await map());
  }
}
assert.equal(seen.size, 7); // sizes share geography, theatres differ
console.log("7 distinct theatre previews");
await page.locator('[data-value="europe"]').click(); // real mouse click on the list
await page.selectOption("#in-size", "medium");
await page.screenshot({ path: "test-output/menu-desktop.png" });
for (const [region, size] of [["europe", "medium"], ["world", "small"]]) {
  await open();
  await page.selectOption("#in-region", region);
  await page.selectOption("#in-size", size);
  await page.click("#btn-location");
  const box = await page.locator("#start-map").boundingBox();
  search: for (let fy = 0.3; fy < 0.8; fy += 0.04) for (let fx = 0.45; fx < 0.8; fx += 0.03) {
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    if (await page.locator("#btn-confirm").isEnabled()) break search;
  }
  if (region === "world") await page.screenshot({ path: "test-output/menu-placing.png" });
  await page.click("#btn-confirm");
  await page.waitForFunction(() => window.__frontline?.world.tick > 5);
  console.log("launched", region, size, await page.evaluate(() => window.__frontline.world.grid.width));
}
await page.setViewportSize({ width: 420, height: 800 });
await open();
console.log("narrow overflow px", await page.evaluate(() => { const o = document.querySelector("#start-screen"); return o.scrollWidth - o.clientWidth; }));
await page.screenshot({ path: "test-output/menu-narrow.png" });
assert.deepEqual(errors, []);
await browser.close();
await server.close();
