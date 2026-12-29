// checkmate.mjs — plays fool's mate through the real UI on two phones,
// exercising tap-to-move on both orientations, then screenshots the result.
import { chromium } from "playwright";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const browser = await chromium.launch();
const mk = () => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const A = await (await mk()).newPage();
const B = await (await mk()).newPage();

const errors = [];
for (const [n, p] of [["A", A], ["B", B]]) {
  p.on("pageerror", (e) => errors.push(`${n}: ${e.message}`));
}

// data-sq is the real square name in either orientation, so no flip maths.
async function tapSquare(page, sq) {
  const box = await page.locator(`.sq[data-sq="${sq}"]`).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(140);
}

async function move(page, from, to) {
  await tapSquare(page, from);
  await tapSquare(page, to);
  await page.waitForTimeout(260);
}

await A.goto(BASE);
await A.click("#new-game");
await A.waitForURL(/\/r\/[A-Z0-9]{5}$/);
await B.goto(A.url());
await A.waitForTimeout(700);

await move(A, "f2", "f3");
await move(B, "e7", "e5");
await move(A, "g2", "g4");

// check state before the mate: nothing should be flagged yet
const before = await A.evaluate(() => document.getElementById("banner").hidden);
console.log("banner hidden before mate:", before);

await move(B, "d8", "h4");
await A.waitForTimeout(500);

const text = await A.locator("#banner").innerText();
console.log("banner:", JSON.stringify(text));
console.log("errors:", errors.length ? errors : "none");

await A.screenshot({ path: "shots/checkmate.png" });
await B.screenshot({ path: "shots/checkmate-b.png" });
await browser.close();
