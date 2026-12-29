// visual.mjs — two real browser pages, mobile viewport, plays a move by
// tapping and sends a chat line, then screenshots both sides.
//
// Squares are addressed by name (.sq[data-sq="e2"]): the board is a tilted
// glass slab in 3D, so board-rect maths no longer lands on a square.
import { chromium } from "playwright";

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const browser = await chromium.launch();
const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const A = await ctxA.newPage();
const B = await ctxB.newPage();

const errors = [];
for (const [name, p] of [["A", A], ["B", B]]) {
  p.on("pageerror", (e) => errors.push(`${name} pageerror: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error") errors.push(`${name} console: ${m.text()}`); });
}

async function tap(page, sq) {
  const box = await page.locator(`.sq[data-sq="${sq}"]`).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(140);
}

await A.goto(BASE);
await A.screenshot({ path: "shots/lobby.png" });

await A.click("#new-game");
await A.waitForURL(/\/r\/[A-Z0-9]{5}$/);
const url = A.url();
console.log("room url", url);

await B.goto(url);
await A.waitForTimeout(700);

// chat from A
await A.fill("#chat-input", "good luck");
await A.press("#chat-input", "Enter");
await A.waitForTimeout(300);

// A taps e2 then e4
await tap(A, "e2");
await A.screenshot({ path: "shots/selected.png" });
await tap(A, "e4");
await A.waitForTimeout(500);

await B.screenshot({ path: "shots/opponent.png" });
await A.screenshot({ path: "shots/moved.png" });

const moves = await A.locator("#moves").innerText();
console.log("moves:", JSON.stringify(moves));
console.log("errors:", errors.length ? errors : "none");
if (!/e4/.test(moves)) { console.log("FAIL: e4 never reached the move list"); process.exitCode = 1; }

await browser.close();
