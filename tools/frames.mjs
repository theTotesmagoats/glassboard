import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:390,height:844} })).newPage();
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(900);
const center = async (sq) => { const bx = await A.locator(`.sq[data-sq="${sq}"]`).boundingBox(); return { x: bx.x + bx.width/2, y: bx.y + bx.height/2 }; };
// knight move: b1 -> c3 for a longer arc
let p = await center("g1"); await A.mouse.click(p.x, p.y); await A.waitForTimeout(250);
p = await center("f3"); await A.mouse.click(p.x, p.y);
const t0 = Date.now();
for (const t of [0, 60, 120, 180, 240, 320, 450, 700]) {
  const wait = t - (Date.now() - t0); if (wait > 0) await A.waitForTimeout(wait);
  await A.screenshot({ path: `shots/f-${String(t).padStart(3,"0")}.png`, clip: { x: 0, y: 280, width: 390, height: 420 } });
}
console.log("frames done");
await b.close();
