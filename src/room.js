// room.js — one Durable Object per game. Authoritative board, clock and chat.
//
// Hibernation rules that shape this file:
//   * In-memory state is wiped when the object sleeps, so the constructor
//     rehydrates from storage (and replays the move list, which is the only way
//     to keep threefold-repetition history across a wake).
//   * Per-connection identity lives in ws.serializeAttachment(), not in a Map,
//     because a Map dies with the isolate.
//   * A flag fall is scheduled with storage.setAlarm() so a timeout is
//     adjudicated even if nobody is awake to notice.

import { Chess } from "../public/vendor/chess.js";
import {
  CODE_RE,
  DEFAULT_TC,
  canMateWith,
  chargeMove,
  flagAt,
  other,
  remaining,
  tcById,
} from "../public/rules.js";

const MAX_CHAT = 100;
const MAX_CHAT_LEN = 300;
const CHAT_MIN_GAP_MS = 600;

function freshState(code, tcId) {
  const tc = tcById(tcId || DEFAULT_TC);
  return {
    code,
    createdAt: Date.now(),
    status: "waiting", // waiting | playing | over
    tc: { id: tc.id, base: tc.base, inc: tc.inc },
    seats: { w: null, b: null },
    moves: [],
    fen: new Chess().fen(),
    turn: "w",
    clock: { w: tc.base, b: tc.base, startedAt: null },
    result: null,
    drawOffer: null,
    rematch: { w: false, b: false },
    chat: [],
    seq: 0,
  };
}

function token() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function clean(text) {
  // Strip control characters and collapse runs of whitespace. The client
  // renders with textContent, so this is hygiene, not escaping.
  return String(text ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_CHAT_LEN);
}

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.state = freshState(ctx.id.name || "?????");
    this.chess = new Chess();

    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get("state");
      if (saved) this.state = saved;
      this.state.code = ctx.id.name || this.state.code;
      this.chess = new Chess();
      for (const m of this.state.moves) {
        this.chess.move({ from: m.from, to: m.to, promotion: m.promotion });
      }
    });
  }

  async persist() {
    await this.ctx.storage.put("state", this.state);
  }

  // ---------- transport ----------

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/probe") {
      const taken = Boolean(this.state.seats.w || this.state.seats.b);
      return new Response(taken ? "taken" : "free", { status: taken ? 200 : 404 });
    }

    // A freshly minted room records its time control before anyone joins.
    if (url.pathname === "/init") {
      const tc = tcById(url.searchParams.get("tc") || undefined);
      if (this.state.status === "waiting" && !this.state.seats.w && !this.state.seats.b) {
        this.state.tc = { id: tc.id, base: tc.base, inc: tc.inc };
        this.state.clock = { w: tc.base, b: tc.base, startedAt: null };
        await this.persist();
      }
      return Response.json({ ok: true, tc: this.state.tc });
    }

    if (url.pathname !== "/ws") return new Response("not found", { status: 404 });
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("expected websocket", { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  sockets() {
    return this.ctx.getWebSockets();
  }

  // Full snapshot, tailored to one connection. Snapshots (not deltas) mean a
  // dropped message can never leave a client with a wrong board.
  snapshot(seat) {
    const s = this.state;
    return {
      t: "state",
      code: s.code,
      status: s.status,
      fen: s.fen,
      turn: s.turn,
      you: seat,
      tc: s.tc,
      seats: {
        w: s.seats.w ? { name: s.seats.w.name, connected: s.seats.w.connected } : null,
        b: s.seats.b ? { name: s.seats.b.name, connected: s.seats.b.connected } : null,
      },
      clock: s.clock,
      lastMove: s.moves.length
        ? { from: s.moves.at(-1).from, to: s.moves.at(-1).to }
        : null,
      moveCount: s.moves.length,
      san: s.moves.map((m) => m.san),
      result: s.result,
      drawOffer: s.drawOffer,
      rematch: s.rematch,
      serverNow: Date.now(),
    };
  }

  broadcast() {
    for (const ws of this.sockets()) {
      const att = ws.deserializeAttachment() || {};
      try {
        ws.send(JSON.stringify(this.snapshot(att.seat ?? null)));
      } catch {
        /* socket already gone */
      }
    }
  }

  send(ws, payload) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      /* ignore */
    }
  }

  // ---------- lifecycle ----------

  async webSocketMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return this.send(ws, { t: "error", msg: "bad json" });
    }

    const att = ws.deserializeAttachment() || {};
    if (!att.joined) {
      if (msg.t !== "hello") return this.send(ws, { t: "error", msg: "say hello first" });
      return this.onHello(ws, msg);
    }

    switch (msg.t) {
      case "move":
        return this.onMove(ws, att, msg);
      case "chat":
        return this.onChat(ws, att, msg);
      case "resign":
        return this.onResign(ws, att);
      case "draw":
        return this.onDraw(ws, att);
      case "rematch":
        return this.onRematch(ws, att);
      case "ping":
        // Wakes a hibernated room and refreshes the client's clock offset.
        return this.send(ws, this.snapshot(att.seat ?? null));
      default:
        return this.send(ws, { t: "error", msg: "unknown message" });
    }
  }

  async webSocketClose(ws, code) {
    const att = ws.deserializeAttachment() || {};
    if (att.seat && this.state.seats[att.seat]?.token === att.token) {
      // Only clear presence if this socket is the seat's current connection.
      this.state.seats[att.seat].connected = false;
      await this.persist();
      this.broadcast();
    }
    try {
      ws.close(code === 1006 ? 1000 : code, "bye");
    } catch {
      /* already closed */
    }
  }

  async webSocketError(ws) {
    try {
      ws.close(1011, "error");
    } catch {
      /* ignore */
    }
  }

  async onHello(ws, msg) {
    const name = clean(msg.name).slice(0, 18) || "Player";
    const wantToken = typeof msg.token === "string" ? msg.token : null;

    // Reclaim a seat by token (refresh, dropped connection, phone waking up).
    let seat = null;
    if (wantToken) {
      for (const c of ["w", "b"]) {
        const s = this.state.seats[c];
        if (s && s.token === wantToken) {
          seat = c;
          s.connected = true;
          if (name && name !== "Player") s.name = name;
        }
      }
    }

    // Otherwise take a free seat.
    if (!seat) {
      for (const c of ["w", "b"]) {
        if (!this.state.seats[c]) {
          seat = c;
          this.state.seats[c] = { name, token: token(), connected: true, joinedAt: Date.now() };
          break;
        }
      }
    }

    ws.serializeAttachment({
      joined: true,
      seat, // null => spectator
      token: seat ? this.state.seats[seat].token : null,
    });

    // Both seats filled and nobody is mid-game: start the clocks.
    if (this.state.status === "waiting" && this.state.seats.w && this.state.seats.b) {
      this.state.status = "playing";
      this.state.clock.startedAt = Date.now();
      await this.armFlag();
    }

    await this.persist();
    this.send(ws, { t: "welcome", you: seat, token: seat ? this.state.seats[seat].token : null });
    this.send(ws, { t: "chatlog", items: this.state.chat });
    this.broadcast();
  }

  async onMove(ws, att, msg) {
    const s = this.state;
    if (s.status !== "playing") return this.send(ws, { t: "error", msg: "not playing" });
    if (!att.seat) return this.send(ws, { t: "error", msg: "spectators cannot move" });
    if (att.seat !== s.turn) return this.send(ws, { t: "error", msg: "not your turn" });

    const now = Date.now();
    const mover = s.turn;

    // Flag fell before the move arrived: the move does not count.
    if (remaining(s.clock, s.turn, mover, now) <= 0) {
      return this.finish(other(mover), "timeout");
    }

    let move;
    try {
      move = this.chess.move({
        from: String(msg.from),
        to: String(msg.to),
        promotion: msg.promotion ? String(msg.promotion) : undefined,
      });
    } catch {
      return this.send(ws, { t: "error", msg: "illegal move" });
    }

    s.moves.push({
      from: move.from,
      to: move.to,
      promotion: move.promotion || undefined,
      san: move.san,
    });
    s.fen = this.chess.fen();
    s.turn = other(mover);
    s.clock = chargeMove(s.clock, mover, s.tc.inc, now);
    s.drawOffer = null;

    // Game over by rule?
    if (this.chess.isGameOver()) {
      if (this.chess.isCheckmate()) return this.finish(mover, "checkmate");
      if (this.chess.isStalemate()) return this.finish(null, "stalemate");
      if (this.chess.isInsufficientMaterial()) return this.finish(null, "insufficient material");
      if (this.chess.isThreefoldRepetition()) return this.finish(null, "threefold repetition");
      if (this.chess.isDraw()) return this.finish(null, "fifty-move rule");
    }

    await this.armFlag();
    await this.persist();
    this.broadcast();
  }

  async onChat(ws, att, msg) {
    const text = clean(msg.text);
    if (!text) return;
    const s = this.state;
    const last = s.chat.at(-1);
    if (last && last.ts && Date.now() - last.ts < CHAT_MIN_GAP_MS && last.s === att.seat) {
      return this.send(ws, { t: "error", msg: "slow down" });
    }
    const name = att.seat ? s.seats[att.seat].name : "spectator";
    const item = { s: att.seat, n: name, t: text, ts: Date.now() };
    s.chat.push(item);
    if (s.chat.length > MAX_CHAT) s.chat = s.chat.slice(-MAX_CHAT);
    await this.persist();
    for (const sock of this.sockets()) this.send(sock, { t: "chat", item });
  }

  async onResign(ws, att) {
    const s = this.state;
    if (s.status !== "playing" || !att.seat) return;
    return this.finish(other(att.seat), "resignation");
  }

  async onDraw(ws, att) {
    const s = this.state;
    if (s.status !== "playing" || !att.seat) return;
    if (s.drawOffer && s.drawOffer !== att.seat) return this.finish(null, "agreement");
    s.drawOffer = att.seat;
    await this.persist();
    this.broadcast();
  }

  async onRematch(ws, att) {
    const s = this.state;
    if (s.status !== "over" || !att.seat) return;
    s.rematch[att.seat] = true;
    if (s.rematch.w && s.rematch.b) {
      const swap = s.seats.w;
      s.seats.w = s.seats.b;
      s.seats.b = swap;
      s.status = "playing";
      s.moves = [];
      s.fen = new Chess().fen();
      s.turn = "w";
      s.clock = { w: s.tc.base, b: s.tc.base, startedAt: Date.now() };
      s.result = null;
      s.drawOffer = null;
      s.rematch = { w: false, b: false };
      this.chess = new Chess();
      await this.armFlag();
    }
    await this.persist();
    this.broadcast();
  }

  // ---------- end of game ----------

  async finish(winner, reason) {
    const s = this.state;
    s.status = "over";
    s.result = { winner: winner ?? "d", reason };
    s.drawOffer = null;
    s.clock.startedAt = null;
    await this.ctx.storage.deleteAlarm();
    await this.persist();
    this.broadcast();
  }

  async armFlag() {
    const at = flagAt(this.state.clock, this.state.turn);
    if (at) await this.ctx.storage.setAlarm(at);
    else await this.ctx.storage.deleteAlarm();
  }

  // The alarm wakes a hibernated object, so a timeout is enforced even if
  // both players closed the tab.
  async alarm() {
    const s = this.state;
    if (s.status !== "playing") return;
    const now = Date.now();
    const loser = s.turn;
    if (remaining(s.clock, s.turn, loser, now) > 0) return this.armFlag();

    const winner = other(loser);
    if (!canMateWith(this.chess, winner)) return this.finish(null, "timeout (no mating material)");
    return this.finish(winner, "timeout");
  }
}

export { CODE_RE };
