// clock.test.mjs — pure clock/rules math. No server needed.
import assert from "node:assert/strict";
import { chargeMove, flagAt, fmtClock, makeCode, remaining, tcById } from "../public/rules.js";
import { Chess } from "../public/vendor/chess.js";
import { canMateWith } from "../public/rules.js";

let n = 0;
const t = (name, fn) => { fn(); n++; console.log(`  ok   ${name}`); };

t("idle clock returns the stored value", () => {
  const c = { w: 300000, b: 300000, startedAt: null };
  assert.equal(remaining(c, "w", "w", 999999), 300000);
});

t("only the side to move burns time", () => {
  const c = { w: 300000, b: 300000, startedAt: 1000 };
  assert.equal(remaining(c, "w", "w", 5000), 296000);
  assert.equal(remaining(c, "w", "b", 5000), 300000);
});

t("remaining never goes below zero", () => {
  const c = { w: 1000, b: 1000, startedAt: 0 };
  assert.equal(remaining(c, "w", "w", 99999), 0);
});

t("a move charges the mover and adds the increment", () => {
  const c = { w: 180000, b: 180000, startedAt: 1000 };
  const next = chargeMove(c, "w", 2000, 6000); // 5s spent
  assert.equal(next.w, 177000); // 180 - 5 + 2
  assert.equal(next.b, 180000);
  assert.equal(next.startedAt, 6000);
  assert.equal(c.w, 180000, "input clock is not mutated");
});

t("increment cannot rescue a clock that already hit zero", () => {
  const c = { w: 1000, b: 1000, startedAt: 0 };
  const next = chargeMove(c, "w", 2000, 5000);
  assert.equal(next.w, 2000, "clamped at 0 then incremented");
});

t("flag time is start + remaining for the side to move", () => {
  const c = { w: 60000, b: 60000, startedAt: 1000 };
  assert.equal(flagAt(c, "w"), 61000);
  assert.equal(flagAt({ ...c, startedAt: null }, "w"), null);
});

t("formatting switches to tenths under 20s", () => {
  assert.equal(fmtClock(300000), "5:00");
  assert.equal(fmtClock(61000), "1:01");
  assert.equal(fmtClock(19900), "0:19.9");
  assert.equal(fmtClock(0), "0:00.0");
  assert.equal(fmtClock(-5), "0:00.0");
});

t("room codes avoid lookalike characters", () => {
  for (let i = 0; i < 200; i++) assert.match(makeCode(), /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
});

t("time controls resolve and fall back", () => {
  assert.equal(tcById("3+2").base, 180000);
  assert.equal(tcById("nope").id, "5+3");
});

t("bare king cannot mate, a pawn can", () => {
  const bare = new Chess("4k3/8/8/8/8/8/8/4K3 w - - 0 1");
  assert.equal(canMateWith(bare, "w"), false);
  const pawn = new Chess("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1");
  assert.equal(canMateWith(pawn, "w"), true);
  const bishopOnly = new Chess("4k3/8/8/8/8/8/8/2B1K3 w - - 0 1");
  assert.equal(canMateWith(bishopOnly, "w"), false, "K+B vs bare K is a draw on time");
  const knightVsKnight = new Chess("4k3/8/8/8/8/8/8/2N1K3 w - - 0 1");
  assert.equal(canMateWith(knightVsKnight, "w"), false);
  const knightVsPawn = new Chess("4k3/4p3/8/8/8/8/8/2N1K3 w - - 0 1");
  assert.equal(canMateWith(knightVsPawn, "w"), true, "opponent's pawn makes mate possible");
});

console.log(`\n${n} passed`);
