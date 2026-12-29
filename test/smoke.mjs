// smoke.mjs — end-to-end against a running `wrangler dev` (default :8787).
// Uses Node's built-in WebSocket; no dependencies.

const BASE = process.env.BASE || "http://127.0.0.1:8787";
const WS_BASE = BASE.replace(/^http/, "ws");

let pass = 0;
let fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log(`  ok   ${label}`); }
  else { fail++; console.log(`  FAIL ${label}`); }
}

class Client {
  constructor() {
    this.queue = [];
    this.waiters = [];
  }
  async open(code) {
    this.ws = new WebSocket(`${WS_BASE}/ws?room=${code}`);
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      this.queue.push(msg);
      this.flush();
    });
    await new Promise((res, rej) => {
      this.ws.addEventListener("open", res);
      this.ws.addEventListener("error", rej);
    });
    return this;
  }
  flush() {
    for (let i = 0; i < this.waiters.length; i++) {
      const w = this.waiters[i];
      const idx = this.queue.findIndex(w.match);
      if (idx >= 0) {
        const [msg] = this.queue.splice(idx, 1);
        this.waiters.splice(i--, 1);
        w.resolve(msg);
      }
    }
  }
  wait(match, timeout = 3000) {
    const idx = this.queue.findIndex(match);
    if (idx >= 0) return Promise.resolve(this.queue.splice(idx, 1)[0]);
    return new Promise((resolve, reject) => {
      const w = { match, resolve };
      this.waiters.push(w);
      setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) { this.waiters.splice(i, 1); reject(new Error("timeout waiting for message")); }
      }, timeout);
    });
  }
  send(obj) { this.ws.send(JSON.stringify(obj)); }
  state() { return this.wait((m) => m.t === "state"); }
  close() { this.ws.close(); }
}

const isState = (m) => m.t === "state";

async function main() {
  console.log(`target ${BASE}`);

  // ---- room allocation ----
  const res = await fetch(`${BASE}/api/room?tc=3%2B2`, { method: "POST" });
  const { code } = await res.json();
  ok(/^[A-Z2-9]{5}$/.test(code), `room minted: ${code}`);

  // ---- two players ----
  const w = await new Client().open(code);
  w.send({ t: "hello", name: "Ann", token: null });
  const welcomeW = await w.wait((m) => m.t === "welcome");
  ok(welcomeW.you === "w", "first joiner sits white");
  ok(typeof welcomeW.token === "string" && welcomeW.token.length >= 16, "white gets a seat token");
  const s1 = await w.state();
  ok(s1.status === "waiting", "waiting for an opponent");
  ok(s1.tc.id === "3+2", "time control came from the query string");

  const b = await new Client().open(code);
  b.send({ t: "hello", name: "Bob", token: null });
  const welcomeB = await b.wait((m) => m.t === "welcome");
  ok(welcomeB.you === "b", "second joiner sits black");
  const s2 = await b.state();
  ok(s2.status === "playing", "both seats filled -> playing");
  ok(s2.clock.startedAt != null, "clock started on join");
  ok(s2.seats.w.name === "Ann" && s2.seats.b.name === "Bob", "names carried through");

  // ---- a legal move ----
  w.send({ t: "move", from: "e2", to: "e4" });
  const s3 = await b.state();
  ok(s3.fen.startsWith("rnbqkbnr/pppppppp/8/8/4P3"), "e4 reached the opponent");
  ok(s3.turn === "b", "turn handed over");
  ok(s3.san[0] === "e4", "SAN recorded");
  ok(s3.lastMove.from === "e2" && s3.lastMove.to === "e4", "last move tracked");

  // ---- illegal move is refused, and nothing changes ----
  b.send({ t: "move", from: "e7", to: "e5" }); // legal
  await w.state();
  w.send({ t: "move", from: "d1", to: "d5" }); // not white's turn... it is white's turn now
  const err = await w.wait((m) => m.t === "error", 1500).catch(() => null);
  ok(err !== null, "illegal move returns an error");

  // ---- chat ----
  w.send({ t: "chat", text: "  good luck  " });
  const chat = await b.wait((m) => m.t === "chat");
  ok(chat.item.t === "good luck", "chat is trimmed");
  ok(chat.item.n === "Ann" && chat.item.s === "w", "chat carries the seat and name");

  // ---- spectators cannot move ----
  const spec = await new Client().open(code);
  spec.send({ t: "hello", name: "Sue", token: null });
  const welcomeS = await spec.wait((m) => m.t === "welcome");
  ok(welcomeS.you === null, "third joiner is a spectator");
  spec.send({ t: "move", from: "e2", to: "e4" });
  const specErr = await spec.wait((m) => m.t === "error", 1500).catch(() => null);
  ok(specErr && /spectator/i.test(specErr.msg), "spectator move rejected");

  // ---- reconnect by token keeps the seat ----
  const tokenW = welcomeW.token;
  w.close();
  const w2 = await new Client().open(code);
  w2.send({ t: "hello", name: "Ann", token: tokenW });
  const welcomeW2 = await w2.wait((m) => m.t === "welcome");
  ok(welcomeW2.you === "w", "token reclaims the white seat");

  // ---- resign ends it ----
  w2.send({ t: "resign" });
  const over = await b.wait((m) => m.t === "state" && m.status === "over");
  ok(over.result.winner === "b" && over.result.reason === "resignation", "resignation awarded to black");

  // ---- rematch needs both, and swaps colours ----
  w2.send({ t: "rematch" });
  await b.wait((m) => m.t === "state" && m.rematch.w === true);
  b.send({ t: "rematch" });
  const re = await b.wait((m) => m.t === "state" && m.status === "playing" && m.moveCount === 0);
  ok(re.seats.w.name === "Bob", "rematch swaps colours");
  ok(re.turn === "w" && re.clock.w === 180000, "fresh clock for the new game");

  b.close(); w2.close(); spec.close();

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error("smoke failed:", err);
  process.exit(1);
});
