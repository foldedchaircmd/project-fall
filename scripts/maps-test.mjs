import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createServer } from "vite";
import { chromium } from "playwright";

mkdirSync("test-output", { recursive: true });
const server = await createServer({ server: { port: 4174, strictPort: true }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch();
let failed = false;
try {
  for (const [region, size] of [["world", "very-small"], ["europe", "small"], ["asia", "medium"], ["southeast-asia", "large"], ["russia", "medium"], ["middle-east", "small"], ["british-isles", "extra-large"]]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const problems = [];
    page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("http://localhost:4174/?e2e");
    await page.selectOption("#in-region", region);
    await page.selectOption("#in-size", size);
    await page.fill("#in-seed", "20261227");
    await page.click("#btn-location");
    const canvas = page.locator("#start-map");
    const box = await canvas.boundingBox();
    assert.ok(box, "start map canvas is visible");
    let selected = false;
    search: for (let fy = 0.3; fy < 0.75; fy += 0.015) {
      for (let fx = 0.35; fx < 0.9; fx += 0.02) {
        await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
        if (await page.locator("#btn-confirm").isEnabled()) { selected = true; break search; }
      }
    }
    if (!selected) await page.screenshot({ path: "/tmp/dbg.png" });
    assert.ok(selected, region + " " + size + " has a selectable start");
    await page.screenshot({ path: "test-output/" + region + "-" + size + "-picker.png" });
    await page.click("#btn-confirm");
    await page.waitForFunction(() => window.__frontline?.world.tick > 5);
    const rate = await page.evaluate(async () => {
      const startTick = window.__frontline.world.tick;
      await new Promise((resolve) => setTimeout(resolve, 2000));
      return (window.__frontline.world.tick - startTick) / 2;
    });
    await page.screenshot({ path: "test-output/" + region + "-" + size + "-overview.png" });
    await page.mouse.move(640, 360);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -400);
    await page.waitForTimeout(400);
    await page.screenshot({ path: "test-output/" + region + "-" + size + "-close.png" });
    assert.deepEqual(problems, [], region + " " + size + " browser errors");
    console.log("ok " + region + " " + size + ": " + rate + " ticks/s");
    await page.close();
  }
} catch (error) {
  failed = true;
  console.error("FAIL", error);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
