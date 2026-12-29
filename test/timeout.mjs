// timeout.mjs — a real 1+0 game where white never moves. Proves the Durable
// Object's alarm adjudicates a flag fall with no client input at all.
// Takes ~65s by design.
const BASE = process.env.BASE || "http://127.0.0.1:8787";
const WS = BASE.replace(/^http/, "ws");

const { code } = await (await fetch(`${BASE}/api/room?tc=1%2B0`, { method: "POST" })).json();
console.log("room", code, "1+0");

function open(name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS}/ws?room=${code}`);
    const queue = [];
    ws.addEventListener("message", (ev) => queue.push(JSON.parse(ev.data)));
    ws.addEventListener("open", () => {
      ws.send(JSON.stringify({ t: "hello", name, token: null }));
      resolve({ ws, queue });
    });
    ws.addEventListener("error", reject);
  });
}

const w = await open("Ann");
const b = await open("Bob");
const t0 = Date.now();

// Nobody moves. Poll the black client for a finished game.
const done = await new Promise((resolve) => {
  const timer = setInterval(() => {
    const over = b.queue.find((m) => m.t === "state" && m.status === "over");
    if (over) {
      clearInterval(timer);
      resolve(over);
    }
  }, 500);
  setTimeout(() => { clearInterval(timer); resolve(null); }, 75_000);
});

const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
if (!done) {
  console.log(`FAIL no timeout after ${elapsed}s`);
  process.exit(1);
}
console.log(`flagged after ${elapsed}s`);
console.log("result:", JSON.stringify(done.result));
const ok = done.result.winner === "b" && /timeout/.test(done.result.reason);
console.log(ok ? "ok   white lost on time, black awarded" : "FAIL wrong result");
w.ws.close(); b.ws.close();
process.exit(ok ? 0 : 1);
