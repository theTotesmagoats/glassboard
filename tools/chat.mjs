import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:390,height:844} })).newPage();
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(900);
for (const msg of ["good luck", "nice one, that knight is trouble"]) {
  await A.fill("#chat-input", msg); await A.press("#chat-input", "Enter"); await A.waitForTimeout(250);
}
await A.waitForTimeout(400);
await A.screenshot({ path: "shots/chat.png" });
await b.close();
