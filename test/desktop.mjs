// desktop.mjs — wide viewport + a real drag (pointer down, move, up).
import { chromium } from "playwright";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
const A = await ctx.newPage();
const B = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const errors = [];
A.on("pageerror", (e) => errors.push(e.message));

await A.goto(BASE);
await A.click("#new-game");
await A.waitForURL(/\/r\/[A-Z0-9]{5}$/);
await B.goto(A.url());
await A.waitForTimeout(700);

const center = async (sq) => {
  const box = await A.locator(`.sq[data-sq="${sq}"]`).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

// drag e2 -> e4
const a = await center("e2");
const b = await center("e4");
await A.mouse.move(a.x, a.y);
await A.mouse.down();
await A.mouse.move(a.x, a.y - 10, { steps: 3 });
await A.mouse.move(b.x, b.y, { steps: 12 });
await A.screenshot({ path: "shots/drag.png" });
await A.mouse.up();
await A.waitForTimeout(500);

const san = await B.locator("#moves").innerText();
console.log("opponent move list:", JSON.stringify(san));
console.log("errors:", errors.length ? errors : "none");
if (!/e4/.test(san)) { console.log("FAIL: drag did not land"); process.exitCode = 1; }
await A.screenshot({ path: "shots/desktop.png" });
await browser.close();
