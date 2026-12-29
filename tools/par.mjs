import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:1280,height:900} })).newPage();
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(800);
for (const [x, y, name] of [[100, 450, "left"], [1180, 450, "right"]]) {
  await A.mouse.move(x, y); await A.waitForTimeout(700);
  await A.screenshot({ path: `shots/par-${name}.png`, clip: { x: 300, y: 120, width: 680, height: 560 } });
}
await b.close();
