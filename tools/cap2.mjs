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
await A.evaluate(() => {
  window.__log = [];
  const t0 = performance.now();
  const tick = () => {
    const d5 = document.querySelector('.sq[data-sq="d5"]');
    const e4 = document.querySelector('.sq[data-sq="e4"]');
    window.__log.push([Math.round(performance.now()-t0), d5 ? d5.querySelectorAll(".pc-pos").length : -1, e4 ? e4.querySelectorAll(".pc-pos").length : -1]);
    if (performance.now()-t0 < 900) requestAnimationFrame(tick);
  };
  tick();
});
await tap(A, "e4"); await tap(A, "d5");
await A.waitForTimeout(1200);
const log = await A.evaluate(() => window.__log.filter((_, i) => i % 6 === 0));
console.log("t, d5 pieces, e4 pieces");
console.log(log.map(r => r.join("\t")).join("\n"));
await b.close();
