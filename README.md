# Glassboard

Two-player chess. A board, two clocks, and a chat written on the glass.

- **Free to host.** Cloudflare Workers + one Durable Object per room. No
  database, no server to babysit, no build step.
- **No runtime dependencies.** The rules engine is `chess.js` (BSD-2), vendored
  into `public/vendor/` so the browser and the Worker run the same file.
- **Server-authoritative.** The client never decides a move, a clock value, or
  a result. It sends `from`/`to` and draws what it is told.

```
public/
  index.html      shell
  style.css       all styling — one board, two clocks, text on glass
  app.js          client: routing, websocket, board input, HUD
  rules.js        clock math + helpers (shared with the server)
  vendor/chess.js chess.js 1.4.0, vendored
  pieces/         Meridian piece set, CC0 (see LICENSE.txt)
src/
  worker.js       entry: /api/room, /ws, everything else → assets
  room.js         Durable Object: one authoritative game per room
test/
  clock.test.mjs  pure clock/rules math
  smoke.mjs       end-to-end over a real websocket
  timeout.mjs     a real 1+0 flag fall (~65s)
  visual.mjs      two phone-sized pages, a move and a chat line
  checkmate.mjs   fool's mate through the UI
```

## Run it locally

```bash
npm install
npx wrangler dev          # http://localhost:8787
node test/clock.test.mjs
node test/smoke.mjs       # against the dev server
```

Open two browser windows, create a room in one, join with the code in the other.

## Deploy (free)

```bash
npx wrangler login        # once, opens a browser
npm run deploy            # → https://glassboard.<your-subdomain>.workers.dev
```

Free plan: 100,000 requests/day, 13,000 GB-s/day, 5 GB storage. Rooms hibernate
when nobody moves, so an idle game costs nothing. A finished game is a few
hundred messages.

## How the clock works

The server stores `remaining` milliseconds per side plus `startedAt` — the
moment the current turn began. On each move it does
`remaining −= now − startedAt; remaining += increment`. A `setAlarm` is set for
the flag, so a timeout is adjudicated even if both tabs are closed and the
object has hibernated. The client interpolates locally against a server-time
offset; it never sends a time.

Timeout loses, unless the winner cannot mate with what is left on the board
(king alone, or king plus one minor against a bare king) — then it is a draw.

## Things that will bite you

- **Persist the move list, not just the FEN.** Threefold repetition needs the
  history; a room that wakes from hibernation replays the moves to rebuild it.
- **Hibernation wipes memory.** Per-connection identity lives in
  `ws.serializeAttachment()`, never in a `Map`. State is rehydrated in the
  constructor under `blockConcurrencyWhile`.
- **`chess.move()` throws on illegal input.** Every call is inside a try/catch.
- **`[hidden]` loses to `display: flex`.** The stylesheet has an explicit
  `[hidden] { display: none !important }` for that reason.
- **Dragging a different piece must win over a selection.** Lichess shipped a
  "move on release" setting and hit exactly this: select the queen, drag a
  pawn, and the queen moved. Here a pointerdown on your own piece always
  replaces the selection.
- **Chat over a board needs contrast.** The HUD is white text with
  `mix-blend-mode: difference`, so it inverts against a white rook and a dark
  square alike. No plate, no halo.

## Credits

- Pieces: [Meridian](https://github.com/kmar/chess_svg_piece_sets), CC0 —
  a design from a 1952 German newspaper.
- Rules: [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause.

Browser tests (`visual.mjs`, `checkmate.mjs`, `desktop.mjs`) need Playwright:

```bash
npm i -D playwright && npx playwright install chromium
node test/visual.mjs
```
