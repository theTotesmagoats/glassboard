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

async function tapSquare(page, sq, flipped) {
  const box = await page.locator("#board").boundingBox();
  const size = box.width / 8;
  const file = "abcdefgh".indexOf(sq[0]);
  const rank = +sq[1];
  const col = flipped ? 7 - file : file;
  const row = flipped ? rank - 1 : 8 - rank;
  const x = box.x + col * size + size / 2;
  const y = box.y + row * size + size / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(140);
}

async function move(page, from, to, flipped) {
  await tapSquare(page, from, flipped);
  await tapSquare(page, to, flipped);
  await page.waitForTimeout(260);
}

await A.goto(BASE);
await A.click("#new-game");
await A.waitForURL(/\/r\/[A-Z0-9]{5}$/);
await B.goto(A.url());
await A.waitForTimeout(700);

await move(A, "f2", "f3", false);
await move(B, "e7", "e5", true);
await move(A, "g2", "g4", false);

// check state before the mate: nothing should be flagged yet
const before = await A.evaluate(() => document.getElementById("banner").hidden);
console.log("banner hidden before mate:", before);

await move(B, "d8", "h4", true);
await A.waitForTimeout(500);

const text = await A.locator("#banner").innerText();
console.log("banner:", JSON.stringify(text));
console.log("errors:", errors.length ? errors : "none");

await A.screenshot({ path: "shots/checkmate.png" });
await B.screenshot({ path: "shots/checkmate-b.png" });
await browser.close();
