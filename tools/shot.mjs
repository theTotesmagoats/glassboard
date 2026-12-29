import { chromium } from "playwright";
const BASE = process.env.BASE || "http://127.0.0.1:8787";
const browser = await chromium.launch();
const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const A = await ctxA.newPage(), B = await ctxB.newPage();
const errors = [];
for (const [n,p] of [["A",A],["B",B]]) { p.on("pageerror", e => errors.push(`${n}: ${e.message}`)); p.on("console", m => { if (m.type()==="error") errors.push(`${n} console: ${m.text()}`); }); }
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\/[A-Z0-9]{5}$/);
const url = A.url(); console.log(url);
await B.goto(url); await A.waitForTimeout(900);
await A.screenshot({ path: "shots/new-start.png" });
// tap e2 -> e4
const center = async (page, sq, flip) => {
  const box = await page.locator(`.sq[data-sq="${sq}"]`).boundingBox();
  return { x: box.x + box.width/2, y: box.y + box.height/2 };
};
let p1 = await center(A, "e2"); await A.mouse.click(p1.x, p1.y); await A.waitForTimeout(200);
await A.screenshot({ path: "shots/new-selected.png" });
let p2 = await center(A, "e4"); await A.mouse.click(p2.x, p2.y);
await A.waitForTimeout(120);
await A.screenshot({ path: "shots/new-midmove.png" });
await A.waitForTimeout(700);
await A.screenshot({ path: "shots/new-moved.png" });
// black moves e7-e5
let q1 = await center(B, "e7"); await B.mouse.click(q1.x, q1.y); await B.waitForTimeout(150);
let q2 = await center(B, "e5"); await B.mouse.click(q2.x, q2.y);
await A.waitForTimeout(900);
await A.screenshot({ path: "shots/new-two-moves.png" });
console.log("errors:", errors.length ? errors : "none");
await browser.close();
