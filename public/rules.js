// rules.js — pure, shared by client and server. No DOM, no imports.
// Everything here is deterministic given (state, now) so it can be unit tested
// in node and reused verbatim inside the Durable Object.

export const TIME_CONTROLS = [
  { id: "1+0", base: 60_000, inc: 0 },
  { id: "3+2", base: 180_000, inc: 2_000 },
  { id: "5+3", base: 300_000, inc: 3_000 },
  { id: "10+0", base: 600_000, inc: 0 },
  { id: "15+10", base: 900_000, inc: 10_000 },
];

export const DEFAULT_TC = "5+3";

export function tcById(id) {
  return TIME_CONTROLS.find((t) => t.id === id) || TIME_CONTROLS[2];
}

export function other(color) {
  return color === "w" ? "b" : "w";
}

// Remaining milliseconds for `color` as of `now`.
// While playing, the side to move is the only one burning time.
export function remaining(clock, turn, color, now) {
  const base = clock[color];
  if (clock.startedAt == null || color !== turn) return base;
  return Math.max(0, base - (now - clock.startedAt));
}

// Apply a completed move at time `now`: charge the mover, add the increment,
// hand the turn over. Returns a new clock object (never mutates).
export function chargeMove(clock, mover, inc, now) {
  const elapsed = clock.startedAt == null ? 0 : Math.max(0, now - clock.startedAt);
  const left = Math.max(0, clock[mover] - elapsed);
  return {
    ...clock,
    [mover]: left + inc,
    startedAt: now,
  };
}

// When the running clock hits zero (epoch ms), or null if not running.
export function flagAt(clock, turn) {
  if (clock.startedAt == null) return null;
  return clock.startedAt + clock[turn];
}

// Can `color` possibly deliver mate, given only the opponent's bare king?
// Used for the FIDE timeout rule: flag fall is a draw if the winner cannot mate.
export function canMateWith(chess, color) {
  let heavy = 0;
  let opponentPieces = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq) continue;
      if (sq.color === color) {
        if (sq.type === "p" || sq.type === "r" || sq.type === "q") heavy++;
      } else if (sq.type !== "k") {
        opponentPieces++;
      }
    }
  }
  if (heavy > 0) return true;
  // K+minor vs bare K cannot mate; anything else is still theoretically possible.
  return opponentPieces > 0;
}

export function fmtClock(ms) {
  const t = Math.max(0, ms);
  const totalSec = Math.floor(t / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (t < 20_000) {
    const tenths = Math.floor((t % 1000) / 100);
    return `${m}:${String(s).padStart(2, "0")}.${tenths}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

// Room codes: no 0/O/1/I/L so a code can be read aloud over a phone.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function makeCode(rand = Math.random) {
  let out = "";
  for (let i = 0; i < 5; i++) out += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  return out;
}

export const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
