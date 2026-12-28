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
  const forms = [["house", 0], ["house", 1], ["house", 2], ["house", 3], ["market", 1], ["workshop", 1], ["barn", 1], ["market", 0], ["workshop", 0], ["barn", 0]];
  for (let stage = 0; stage < 3; stage++) for (const turn of [false, true]) forms.forEach(([kind, look], i) => {
    const c = document.createElement("canvas");
    [c.width, c.height] = { house: [70, 70], market: [70, 66], workshop: [70, 74], barn: [70, 66] }[kind];
    const cg = c.getContext("2d");
    paintBuilding(cg, kind, stage, c.width, c.height, look, turn);
    const d = cg.getImageData(0, 0, c.width, c.height).data;
    for (let p = 3; p < d.length; p += 4) {
      const x = (p >> 2) % c.width, y = Math.floor((p >> 2) / c.width);
      if (d[p] > 200 && (!x || !y || x === c.width - 1)) { clipped.push(`${kind}${look} s${stage} ${turn}`); break; }
    }
    g.drawImage(c, i * 128, (stage * 2 + +turn) * 148, c.width * 1.8, c.height * 1.8);
  });
  document.body.append(sheet);
  return clipped;
});
await page.screenshot({ path: "test-output/variety-sheet.png" });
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
  for (let i = 0; i < 9000; i++) {
    s.population = 30; s.prosperity = 90; a.provinces[s.province].development = 4;
    world.tick++; tickTowns(world);
  }
  camera.scale = 46;
  camera.x = (s.tile % world.grid.width) - 1280 / 92;
  camera.y = Math.floor(s.tile / world.grid.width) - 900 / 92;
  const t = a.towns[s.id];
  return { layout: t.layout, buildings: t.buildings.length, turned: t.buildings.filter((b) => b.turn).length, looks: [0, 1, 2, 3].map((n) => t.buildings.filter((b) => b.kind === "house" && b.look === n).length) };
});
await page.waitForTimeout(800);
await page.screenshot({ path: "test-output/variety-town.png" });
console.log(JSON.stringify({ clipped, stats, errors }));
await browser.close();
await server.close();
