import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:390,height:844} })).newPage();
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(900);
const tap = async (page, sq) => { const bx = await page.locator(`.sq[data-sq="${sq}"]`).boundingBox(); await page.mouse.move(bx.x+bx.width/2, bx.y+bx.height/2); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(160); };
const mv = async (page, a, z) => { await tap(page, a); await tap(page, z); await page.waitForTimeout(420); };
await mv(A, "e2", "e4"); await mv(B, "d7", "d5");
// capture: e4xd5
await tap(A, "e4"); await tap(A, "d5");
const t0 = Date.now();
for (const t of [0, 80, 160, 260, 420, 700]) {
  const w = t - (Date.now() - t0); if (w > 0) await A.waitForTimeout(w);
  await A.screenshot({ path: `shots/c-${String(t).padStart(3,"0")}.png`, clip: { x: 0, y: 280, width: 390, height: 420 } });
}
console.log("moves:", JSON.stringify(await A.locator("#moves").innerText()));
await b.close();
