// visual.mjs — two real browser pages, mobile viewport, plays a move by
// tapping and sends a chat line, then screenshots both sides.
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

await A.goto(BASE);
await A.screenshot({ path: "shots/lobby.png" });

await A.click("#new-game");
await A.waitForURL(/\/r\/[A-Z0-9]{5}$/);
const url = A.url();
console.log("room url", url);

await B.goto(url);
await A.waitForTimeout(600);

// chat from A
await A.fill("#chat-input", "good luck");
await A.press("#chat-input", "Enter");
await A.waitForTimeout(300);

// A taps e2 then e4
const box = await A.locator("#board").boundingBox();
const sq = box.width / 8;
const tap = async (p, file, rank, fromWhite = true) => {
  const col = "abcdefgh".indexOf(file);
  const x = box.x + (fromWhite ? col : 7 - col) * sq + sq / 2;
  const y = box.y + (fromWhite ? 8 - rank : rank - 1) * sq + sq / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.up();
  await p.waitForTimeout(120);
};
await tap(A, "e", 2);
await A.screenshot({ path: "shots/selected.png" });
await tap(A, "e", 4);
await A.waitForTimeout(400);

await B.screenshot({ path: "shots/opponent.png" });
await A.screenshot({ path: "shots/moved.png" });

const fenA = await A.evaluate(() => window.__fen || null);
console.log("errors:", errors.length ? errors : "none");

await browser.close();
