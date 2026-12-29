// app.js — client. No framework; the server owns the truth and sends a full
// snapshot on every change, so this file only ever draws what it is told.

import { Chess } from "/vendor/chess.js";
import { DEFAULT_TC, TIME_CONTROLS, fmtClock, remaining, tcById } from "/rules.js";

const $ = (id) => document.getElementById(id);
const FILES = "abcdefgh";

const el = {
  lobby: $("lobby"), game: $("game"),
  tcPicker: $("tc-picker"), newGame: $("new-game"),
  joinCode: $("join-code"), joinBtn: $("join-btn"), note: $("lobby-note"),
  stage: $("stage"), board: $("board"), hud: $("hud"),
  chatForm: $("chat-form"), chatInput: $("chat-input"),
  promo: $("promo"), banner: $("banner"), moves: $("moves"),
  topName: $("top-name"), bottomName: $("bottom-name"),
  topClock: $("top-clock"), bottomClock: $("bottom-clock"),
  topDot: $("top-dot"), bottomDot: $("bottom-dot"),
  btnDraw: $("btn-draw"), btnResign: $("btn-resign"), btnRematch: $("btn-rematch"),
  btnCopy: $("btn-copy"),
};

let ws = null;
let S = null;            // latest snapshot from the server
let mySeat = null;       // 'w' | 'b' | null
let myToken = null;
let sel = null;          // selected square, e.g. "e2"
let hints = [];          // legal destinations for `sel`
let dragging = null;     // { from, piece, ghost, pointerId, moved }
let pendingTarget = null;
let clockOffset = 0;     // serverNow - Date.now()
let lastRenderedMove = -1;
let rafId = 0;
let tcChoice = DEFAULT_TC;

// ---------- lobby ----------

function buildTcPicker() {
  el.tcPicker.innerHTML = "";
  for (const tc of TIME_CONTROLS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = tc.id;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(tc.id === tcChoice));
    b.addEventListener("click", () => {
      tcChoice = tc.id;
      for (const child of el.tcPicker.children) {
        child.setAttribute("aria-checked", String(child.textContent === tcChoice));
      }
    });
    el.tcPicker.appendChild(b);
  }
}

el.newGame.addEventListener("click", async () => {
  el.newGame.disabled = true;
  try {
    const res = await fetch(`/api/room?tc=${encodeURIComponent(tcChoice)}`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "could not open a room");
    history.pushState({}, "", `/r/${data.code}`);
    enterRoom(data.code);
  } catch (err) {
    el.note.hidden = false;
    el.note.textContent = err.message;
  } finally {
    el.newGame.disabled = false;
  }
});

el.joinBtn.addEventListener("click", () => {
  const code = el.joinCode.value.trim().toUpperCase();
  if (code.length !== 5) {
    el.note.hidden = false;
    el.note.textContent = "a room code is five characters";
    return;
  }
  history.pushState({}, "", `/r/${code}`);
  enterRoom(code);
});
el.joinCode.addEventListener("keydown", (e) => {
  if (e.key === "Enter") el.joinBtn.click();
});

// ---------- connection ----------

function roomFromPath() {
  const m = location.pathname.match(/^\/r\/([A-Za-z0-9]{5})$/);
  return m ? m[1].toUpperCase() : null;
}

function tokenKey(code) { return `glassboard:${code}`; }

function enterRoom(code) {
  el.lobby.hidden = true;
  el.game.hidden = false;
  myToken = localStorage.getItem(tokenKey(code)) || null;
  connect(code);
}

function connect(code) {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(`${proto}//${location.host}/ws?room=${code}`);

  ws.addEventListener("open", () => {
    ws.send(JSON.stringify({
      t: "hello",
      name: localStorage.getItem("glassboard:name") || "",
      token: myToken,
    }));
  });

  ws.addEventListener("message", (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }

    if (msg.t === "welcome") {
      mySeat = msg.you;
      if (msg.token) {
        myToken = msg.token;
        localStorage.setItem(tokenKey(code), msg.token);
      }
    } else if (msg.t === "state") {
      clockOffset = msg.serverNow - Date.now();
      S = msg;
      mySeat = msg.you;
      onState();
    } else if (msg.t === "chatlog") {
      for (const item of msg.items) pushLine(item, false);
    } else if (msg.t === "chat") {
      pushLine(msg.item, true);
    } else if (msg.t === "error") {
      if (msg.msg !== "slow down") sysLine(msg.msg);
    }
  });

  ws.addEventListener("close", () => {
    sysLine("connection lost — reconnecting");
    setTimeout(() => connect(code), 1200);
  });
}

function send(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

// ---------- rendering ----------

function parseFen(fen) {
  const rows = fen.split(" ")[0].split("/");
  const out = [];
  for (const row of rows) {
    for (const ch of row) {
      if (ch >= "1" && ch <= "8") {
        for (let i = 0; i < +ch; i++) out.push(null);
      } else {
        out.push({ c: ch === ch.toLowerCase() ? "b" : "w", t: ch.toLowerCase() });
      }
    }
  }
  return out; // 64, from rank 8 to rank 1
}

function orientation() { return mySeat === "b" ? "b" : "w"; }

// display index (0..63, reading order) -> square name
function squareAt(r, c) {
  const white = orientation() === "w";
  const file = white ? c : 7 - c;
  const rank = white ? 8 - r : r + 1;
  return FILES[file] + rank;
}

function displayIndex(sq) {
  const file = FILES.indexOf(sq[0]);
  const rank = +sq[1];
  const white = orientation() === "w";
  const c = white ? file : 7 - file;
  const r = white ? 8 - rank : rank - 1;
  return r * 8 + c;
}

// Pieces are inline SVG so their single stroke can be drawn on. Templates are
// fetched once at boot; every piece on the board is a fresh clone.
const PIECE_SRC = {};
async function loadPieces() {
  const jobs = [];
  for (const c of ["w", "b"]) {
    for (const t of ["p", "n", "b", "r", "q", "k"]) {
      jobs.push(
        fetch(`/pieces/${c}${t}.svg`)
          .then((r) => r.text())
          .then((txt) => { PIECE_SRC[c + t] = txt; })
      );
    }
  }
  await Promise.all(jobs);
}

function pieceSvg(p) {
  const src = PIECE_SRC[p.c + p.t];
  if (!src) return document.createElement("span");
  const holder = document.createElement("div");
  holder.innerHTML = src;
  const svg = holder.firstElementChild;
  svg.setAttribute("class", "pc " + p.c);
  svg.setAttribute("aria-hidden", "true");
  return svg;
}

// A piece on the board: a position wrapper that travels in the board plane,
// a counter-rotated wrapper that stands the drawing up, and the drawing.
function pieceNode(p) {
  const pos = document.createElement("div");
  pos.className = "pc-pos";
  const shadow = document.createElement("div");
  shadow.className = "shadow";
  const refl = document.createElement("div");
  refl.className = "pc-wrap refl";
  refl.appendChild(pieceSvg(p));
  const wrap = document.createElement("div");
  wrap.className = "pc-wrap";
  const svg = pieceSvg(p);
  wrap.appendChild(svg);
  pos.appendChild(shadow);
  pos.appendChild(refl);
  pos.appendChild(wrap);
  return pos;
}

let squares = [];

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

function buildBoard() {
  el.board.innerHTML = "";
  squares = [];
  for (let i = 0; i < 64; i++) {
    const d = document.createElement("div");
    d.className = "sq " + ((Math.floor(i / 8) + (i % 8)) % 2 === 1 ? "dark" : "light");
    el.board.appendChild(d);
    squares.push(d);
  }
}

function drawBoard() {
  if (!S) return;
  const fen = parseFen(S.fen);
  const chess = new Chess(S.fen);
  const inCheck = chess.inCheck ? chess.inCheck() : chess.isCheck();

  for (let i = 0; i < 64; i++) {
    const sq = squares[i];
    const name = squareAt(Math.floor(i / 8), i % 8);
    sq.dataset.sq = name;

    // FEN array is rank 8..1 in file order; index it by real square.
    const fi = (8 - +name[1]) * 8 + FILES.indexOf(name[0]);
    const p = fen[fi];

    sq.replaceChildren();
    sq.classList.toggle("sel", sel === name);
    sq.classList.toggle(
      "last",
      !!S.lastMove && (S.lastMove.from === name || S.lastMove.to === name)
    );
    sq.classList.toggle("check", !!(p && p.t === "k" && inCheck && p.c === S.turn));

    if (p) sq.appendChild(pieceNode(p));
    if (sel && hints.includes(name)) {
      const hint = document.createElement("span");
      hint.className = "hint" + (p ? " cap" : "");
      hint.appendChild(document.createElement("i"));
      sq.appendChild(hint);
    }
  }
}

// ---------- ink ----------
// Every piece is one stroke with pathLength="100", so a draw-on is just a
// dash offset. No measuring, no per-piece maths.

function inkOf(svg) {
  return svg && svg.querySelector("path.s");
}

function drawIn(svg, delay = 0, dur = 380) {
  if (!svg || REDUCED) return;
  [...svg.querySelectorAll("path")].forEach((path, i) => {
    const filled = path.getAttribute("fill") !== "none";
    const d0 = delay + i * 90;
    path.style.strokeDasharray = "100";
    path.style.strokeDashoffset = "100";
    if (filled) path.style.fillOpacity = "0";
    requestAnimationFrame(() => {
      let tr = `stroke-dashoffset ${dur}ms cubic-bezier(.33,.06,.2,1) ${d0}ms`;
      if (filled) tr += `, fill-opacity ${Math.round(dur * 0.7)}ms ease ${d0 + dur * 0.2}ms`;
      path.style.transition = tr;
      path.style.strokeDashoffset = "0";
      if (filled) path.style.fillOpacity = "1";
    });
  });
}

// The old square keeps a ghost of the piece whose line is pulled back into
// the pen, while the new square is being drawn.
function retractAt(sqName, svg) {
  if (!svg) return;
  const sq = squares[displayIndex(sqName)];
  if (!sq) return;
  const pos = document.createElement("div");
  pos.className = "pc-pos";
  pos.style.pointerEvents = "none";
  const wrap = document.createElement("div");
  wrap.className = "pc-wrap";
  wrap.appendChild(svg);
  pos.appendChild(wrap);
  sq.appendChild(pos);

  const paths = [...svg.querySelectorAll("path")];
  if (!paths.length || REDUCED) {
    setTimeout(() => pos.remove(), 140);
    return;
  }
  for (const path of paths) {
    path.style.strokeDasharray = "100";
    path.style.strokeDashoffset = "0";
  }
  requestAnimationFrame(() => {
    for (const path of paths) {
      path.style.transition = "stroke-dashoffset 200ms cubic-bezier(.4,0,.7,.3)";
      path.style.strokeDashoffset = "100";
    }
    wrap.style.transition = "opacity 200ms ease";
    wrap.style.opacity = "0";
  });
  setTimeout(() => pos.remove(), 240);
}

// The arriving piece travels across the glass while its line is being drawn,
// lifted a little off the surface at the middle of the arc.
function travel(pos, fromSq, toSq) {
  if (!pos || REDUCED) return;
  const a = displayIndex(fromSq), b = displayIndex(toSq);
  const dx = ((a % 8) - (b % 8)) * 100;
  const dy = (Math.floor(a / 8) - Math.floor(b / 8)) * 100;
  if (!dx && !dy) return;
  const lift = Math.min(46, Math.max(18, Math.hypot(dx, dy) * 0.14));
  pos.animate(
    [
      { transform: `translate3d(${dx}%, ${dy}%, 0)` },
      { transform: `translate3d(${dx * 0.42}%, ${dy * 0.42}%, 0) translateZ(${lift}px)`, offset: 0.52 },
      { transform: "translate3d(0, 0, 0)" },
    ],
    { duration: 300, easing: "cubic-bezier(.34,.08,.24,1)" }
  );
}

function seatLabel(seat) {
  const s = S.seats[seat];
  if (!s) return seat === "w" ? "waiting for white" : "waiting for black";
  return s.name;
}

function onState() {
  if (!S) return;

  if (!squares.length) buildBoard();

  const moved = S.moveCount !== lastRenderedMove;
  // Grab the ink that is about to vanish before the redraw replaces it: the
  // mover on its old square, and — on a capture — the piece it takes.
  let ghost = null;
  let victim = null;
  if (moved && lastRenderedMove >= 0 && S.lastMove) {
    const from = squares[displayIndex(S.lastMove.from)];
    const svg = from && from.querySelector("svg");
    if (svg) ghost = svg.cloneNode(true);
    const to = squares[displayIndex(S.lastMove.to)];
    const taken = to && to.querySelector("svg");
    if (taken) victim = taken.cloneNode(true);
  }

  drawBoard();

  if (moved && lastRenderedMove >= 0 && S.lastMove) {
    if (victim) retractAt(S.lastMove.to, victim);
    if (ghost) retractAt(S.lastMove.from, ghost);
    const arrived = squares[displayIndex(S.lastMove.to)];
    const svg = arrived && arrived.querySelector("svg");
    const pos = arrived && arrived.querySelector(".pc-pos");
    if (svg) drawIn(svg, 40, 380);
    if (pos) travel(pos, S.lastMove.from, S.lastMove.to);
  }
  lastRenderedMove = S.moveCount;

  const top = mySeat === "b" ? "w" : "b";
  const bottom = mySeat === "b" ? "b" : "w";
  el.topName.textContent = seatLabel(top);
  el.bottomName.textContent = seatLabel(bottom);
  el.topDot.classList.toggle("on", !!(S.seats[top] && S.seats[top].connected));
  el.bottomDot.classList.toggle("on", !!(S.seats[bottom] && S.seats[bottom].connected));

  drawMoves();
  drawBanner();
  drawControls();
  tickClocks();
}

function drawMoves() {
  if (!S.san.length) { el.moves.innerHTML = ""; return; }
  let html = "";
  for (let i = 0; i < S.san.length; i++) {
    if (i % 2 === 0) html += `<b>${i / 2 + 1}.</b>`;
    html += `<span>${S.san[i]}</span>`;
  }
  el.moves.innerHTML = html;
  el.moves.scrollLeft = el.moves.scrollWidth;
}

function drawBanner() {
  if (S.status === "over" && S.result) {
    const r = S.result;
    let text;
    if (r.winner === "d") text = `draw`;
    else {
      const name = S.seats[r.winner] ? S.seats[r.winner].name : (r.winner === "w" ? "white" : "black");
      text = `${name} wins`;
    }
    el.banner.innerHTML = `${text}<small>${r.reason}</small>`;
    el.banner.hidden = false;
  } else if (S.status === "waiting") {
    el.banner.innerHTML = `waiting for an opponent<small>share the link — ${S.code}</small>`;
    el.banner.hidden = false;
  } else {
    el.banner.hidden = true;
  }
}

function drawControls() {
  const playing = S.status === "playing" && mySeat;
  el.btnDraw.hidden = !playing;
  el.btnResign.hidden = !playing;
  el.btnRematch.hidden = !(S.status === "over" && mySeat);
  el.btnDraw.textContent = S.drawOffer && S.drawOffer !== mySeat ? "accept draw" : "offer draw";
}

// ---------- clocks ----------

function tickClocks() {
  if (!S) return;
  const now = Date.now() + clockOffset;
  const top = mySeat === "b" ? "w" : "b";
  const bottom = mySeat === "b" ? "b" : "w";

  for (const [seat, node] of [[top, el.topClock], [bottom, el.bottomClock]]) {
    const ms = remaining(S.clock, S.turn, seat, now);
    node.textContent = fmtClock(ms);
    const running = S.status === "playing" && S.turn === seat;
    node.classList.toggle("running", running);
    node.classList.toggle("low", ms < 20_000 && S.status === "playing");
  }

  if (S.status === "playing") {
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tickClocks);
  }
}

// ---------- glass HUD ----------

function pushLine(item, live) {
  const div = document.createElement("div");
  div.className = "line";
  const nm = document.createElement("span");
  nm.className = "nm";
  nm.textContent = item.n || "";
  div.appendChild(nm);
  div.appendChild(document.createTextNode(item.t));
  el.hud.appendChild(div);
  while (el.hud.children.length > 3) el.hud.firstChild.remove();

  if (live) {
    setTimeout(() => div.classList.add("fade"), 9_000);
    setTimeout(() => div.remove(), 10_000);
  } else {
    // Replayed history should not linger.
    div.classList.add("fade");
    setTimeout(() => div.remove(), 900);
  }
}

function sysLine(text) {
  const div = document.createElement("div");
  div.className = "line sys";
  div.textContent = text;
  el.hud.appendChild(div);
  setTimeout(() => div.classList.add("fade"), 6000);
  setTimeout(() => div.remove(), 7000);
}

el.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = el.chatInput.value.trim();
  if (!text) return;
  send({ t: "chat", text });
  el.chatInput.value = "";
  el.chatInput.blur();
});

// ---------- board input ----------

// Hit-test against the document's hit stack rather than board-rect maths:
// the board is tilted in 3D and a standing piece can occlude a square, so
// elementFromPoint can land on #board. elementsFromPoint still lists the
// square that is under the pointer, so take the first square in the stack.
function squareFromPoint(x, y) {
  for (const node of document.elementsFromPoint(x, y)) {
    const sq = node.closest && node.closest("[data-sq]");
    if (sq) return sq.dataset.sq;
  }
  return null;
}

function pieceAt(sq) {
  if (!S) return null;
  const fen = parseFen(S.fen);
  const fi = (8 - +sq[1]) * 8 + FILES.indexOf(sq[0]);
  return fen[fi];
}

function selectSquare(sq) {
  sel = sq;
  const chess = new Chess(S.fen);
  hints = chess.moves({ square: sq, verbose: true }).map((m) => m.to);
  drawBoard();
}

function clearSelection() {
  sel = null;
  hints = [];
  pendingTarget = null;
  drawBoard();
}

function tryMove(from, to) {
  const chess = new Chess(S.fen);
  const legal = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!legal.length) return false;
  if (legal.some((m) => m.flags.includes("p"))) return askPromotion(from, to);
  send({ t: "move", from, to });
  clearSelection();
  return true;
}

function askPromotion(from, to) {
  const color = pieceAt(from).c;
  el.promo.hidden = false;
  el.promo.innerHTML = "";
  const row = document.createElement("div");
  row.className = "row";
  for (const t of ["q", "r", "b", "n"]) {
    const b = document.createElement("button");
    b.type = "button";
    b.appendChild(pieceSvg({ c: color, t }));
    b.setAttribute("aria-label", t);
    b.addEventListener("click", () => {
      el.promo.hidden = true;
      send({ t: "move", from, to, promotion: t });
      clearSelection();
    });
    row.appendChild(b);
  }
  el.promo.appendChild(row);
  return true;
}

el.stage.addEventListener("pointerdown", (e) => {
  if (!S || S.status !== "playing" || !mySeat) return;
  if (e.target.closest("#promo")) return;

  const sq = squareFromPoint(e.clientX, e.clientY);
  if (!sq) return;

  const p = pieceAt(sq);
  const mine = p && p.c === mySeat;

  // A drag or tap on one of your own pieces always wins over a previous
  // selection — the Lichess "move on release" bug this design avoids.
  if (mine) {
    if (S.turn !== mySeat) return;
    selectSquare(sq);
    const ghost = document.createElement("div");
    ghost.id = "ghost";
    ghost.appendChild(pieceSvg(p));
    ghost.style.left = `${e.clientX}px`;
    ghost.style.top = `${e.clientY}px`;
    ghost.style.opacity = "0";
    document.body.appendChild(ghost);
    dragging = { from: sq, ghost, pointerId: e.pointerId, moved: false, startX: e.clientX, startY: e.clientY };
    el.stage.setPointerCapture(e.pointerId);
    return;
  }

  if (sel && hints.includes(sq)) {
    // Commit on release, so a finger can still slide to another square.
    pendingTarget = sq;
    el.stage.setPointerCapture(e.pointerId);
    return;
  }

  clearSelection();
});

el.stage.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  const dx = e.clientX - dragging.startX;
  const dy = e.clientY - dragging.startY;
  if (!dragging.moved && Math.hypot(dx, dy) > 5) {
    dragging.moved = true;
    dragging.ghost.style.opacity = "1";
    const from = squares[displayIndex(dragging.from)];
    const pc = from.querySelector(".pc-wrap");
    if (pc) pc.style.opacity = "0.22";
  }
  dragging.ghost.style.left = `${e.clientX}px`;
  dragging.ghost.style.top = `${e.clientY}px`;
});

el.stage.addEventListener("pointerup", (e) => {
  const sq = squareFromPoint(e.clientX, e.clientY);

  if (dragging) {
    const d = dragging;
    dragging = null;
    d.ghost.remove();
    const pc = squares[displayIndex(d.from)].querySelector(".pc-wrap");
    if (pc) pc.style.opacity = "";

    if (d.moved) {
      if (sq && sq !== d.from) {
        if (!tryMove(d.from, sq)) clearSelection();
      } else {
        clearSelection();
      }
    }
    // Not moved: a tap. Selection stays, ready for a tap on a target.
    return;
  }

  if (pendingTarget) {
    const target = pendingTarget;
    pendingTarget = null;
    if (sq === target && sel) tryMove(sel, target);
    else clearSelection();
  }
});

el.stage.addEventListener("pointercancel", () => {
  if (dragging) {
    dragging.ghost.remove();
    dragging = null;
  }
  pendingTarget = null;
});

// ---------- parallax ----------
// A few degrees of lean that follows a mouse or a finger across the glass.
// Pointer only; touch is left alone so a drag never shifts the board under it.
if (matchMedia("(hover: hover) and (pointer: fine)").matches && !REDUCED) {
  const tilt = 42;
  let raf = 0, px = 0, py = 0;
  const apply = () => {
    raf = 0;
    el.stage.style.setProperty("--ry", `${(px * 3).toFixed(2)}deg`);
    el.stage.style.setProperty("--rx", `${(tilt - py * 2.6).toFixed(2)}deg`);
  };
  addEventListener("pointermove", (e) => {
    px = (e.clientX / innerWidth) * 2 - 1;
    py = (e.clientY / innerHeight) * 2 - 1;
    if (!raf) raf = requestAnimationFrame(apply);
  });
  addEventListener("pointerleave", () => {
    px = 0; py = 0;
    if (!raf) raf = requestAnimationFrame(apply);
  });
}

// ---------- controls ----------

el.btnResign.addEventListener("click", () => send({ t: "resign" }));
el.btnDraw.addEventListener("click", () => send({ t: "draw" }));
el.btnRematch.addEventListener("click", () => send({ t: "rematch" }));
el.btnCopy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    sysLine("link copied");
  } catch {
    sysLine(location.href);
  }
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && ws && ws.readyState === 1) send({ t: "ping" });
});

// ---------- boot ----------

buildTcPicker();
loadPieces().then(() => {
  const code = roomFromPath();
  if (code) enterRoom(code);
});
