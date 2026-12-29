// worker.js — entry. Static assets from ./public, /api/room to mint a room,
// /ws?room=CODE upgraded and handed to that room's Durable Object.

import { makeCode, CODE_RE } from "../public/rules.js";
import { Room } from "./room.js";

export { Room };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/room" && request.method === "POST") {
      const tc = url.searchParams.get("tc") || undefined;
      for (let i = 0; i < 8; i++) {
        const code = makeCode();
        const id = env.ROOMS.idFromName(code);
        const stub = env.ROOMS.get(id);
        const probe = await stub.fetch(`https://room/probe?tc=${encodeURIComponent(tc || "")}`);
        if (probe.status === 404) {
          // Free room: touch it so the time control is persisted with it.
          await stub.fetch(`https://room/init?tc=${encodeURIComponent(tc || "")}`);
          return Response.json({ code, tc: tc || null });
        }
      }
      return Response.json({ error: "no room available" }, { status: 503 });
    }

    if (url.pathname === "/ws") {
      const code = (url.searchParams.get("room") || "").toUpperCase();
      if (!CODE_RE.test(code)) return new Response("bad room code", { status: 400 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
};
