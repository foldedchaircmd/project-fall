// Screenshots: every building form in both orientations, then a grown town in the real renderer.
import { mkdirSync } from "node:fs";
import { createServer } from "vite";
import { chromium } from "playwright";

mkdirSync("test-output", { recursive: true });
const server = await createServer({ server: { port: 4178 }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://localhost:4178/?e2e");
const clipped = await page.evaluate(async () => {
  const { paintBuilding } = await import("/src/render/buildingArt.ts");
  const sheet = document.createElement("canvas"), clipped = [];
  sheet.id = "sheet"; sheet.width = 1280; sheet.height = 900;
  sheet.style.cssText = "position:fixed;inset:0;z-index:99";
  const g = sheet.getContext("2d");
  g.fillStyle = "#7f9a4e"; g.fillRect(0, 0, 1280, 900); g.imageSmoothingEnabled = false;
  const forms = [["house", 70, 98], ["market", 70, 82], ["workshop", 70, 90], ["hall", 106, 126], ["granary", 70, 86], ["barracks", 70, 86], ["academy", 70, 86], ["monument", 124, 120]];
  ["classical", "eastern", "timber"].forEach((style, row) => {
    for (let stage = 0; stage < 5; stage++) forms.forEach(([kind, w, h], i) => {
      if ((kind === "academy" || kind === "monument") && stage < 3) return;
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const cg = c.getContext("2d");
      paintBuilding(cg, kind, stage, w, h, 0, false, style);
      const d = cg.getImageData(0, 0, w, h).data;
      for (let p = 3; p < d.length; p += 4) { const x = (p >> 2) % w, y = Math.floor((p >> 2) / w); if (d[p] > 200 && (!x || !y || x === w - 1)) { clipped.push(`${style} ${kind} s${stage}`); break; } }
      const left = [0, 80, 160, 240, 360, 440, 520, 600][i] + (i > 7 ? 0 : 0);
      // one column block per stage
      g.drawImage(c, stage * 256 + (i % 4) * 62, row * 300 + Math.floor(i / 4) * 130 + 140 - h, w, h);
    });
  });
  document.body.append(sheet);
  return clipped;
});
await page.screenshot({ path: "test-output/stages-sheet.png" });
await page.evaluate(() => document.getElementById("sheet").remove());
await page.selectOption("#in-region", "europe");
await page.click("#btn-location");
const box = await page.locator("#start-map").boundingBox();
search: for (let fy = 0.45; fy < 0.85; fy += 0.04) for (let fx = 0.45; fx < 0.8; fx += 0.03) {
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  if (await page.locator("#btn-confirm").isEnabled()) break search;
}
await page.click("#btn-confirm");
await page.waitForFunction(() => window.__frontline?.world.tick > 5);
await page.evaluate(async () => {
  const { foundSettlement } = await import("/src/sim/admin.ts");
  const { world } = window.__frontline, owner = world.grid.owner.toArray();
  const mine = [...owner.keys()].filter((i) => owner[i] === 0);
  for (const t of mine.slice(mine.length >> 1).concat(mine)) if (!foundSettlement(world, 0, t, true)) break;
});
const stats = await page.evaluate(async () => {
  const { tickTowns } = await import("/src/sim/towns.ts");
  const { world, camera } = window.__frontline, a = world.admin;
  const s = a.settlements[a.countries[0].capital];
  if (process.env.CULTURE) { a.countries[0].culture = process.env.CULTURE; a.towns[s.id] = undefined; }
  for (let i = 0; i < 30000; i++) {
    s.population = 60; s.prosperity = 90; a.provinces[s.province].development = 4;
    world.tick++; tickTowns(world);
  }
  camera.scale = 34;
  camera.x = (s.tile % world.grid.width) - Math.floor(s.tile / world.grid.width) - 1280 / 68;
  camera.y = ((s.tile % world.grid.width) + Math.floor(s.tile / world.grid.width)) / 2 - 900 / 68;
  const t = a.towns[s.id];
  return { tier: t.tier, culture: a.countries[0].culture, kinds: t.buildings.reduce((m, b) => (m[b.kind] = (m[b.kind] ?? 0) + 1, m), {}), layout: t.layout, buildings: t.buildings.length, turned: t.buildings.filter((b) => b.turn).length, looks: [0, 1, 2, 3].map((n) => t.buildings.filter((b) => b.kind === "house" && b.look === n).length) };
});
await page.waitForTimeout(800);
await page.screenshot({ path: "test-output/stages-town.png" });
console.log(JSON.stringify({ clipped, stats, errors }));
await browser.close();
await server.close();
