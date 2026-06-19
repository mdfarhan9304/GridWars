import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import { CONFIG } from "./config.ts";
import { GridService, type Player } from "./GridService.ts";
import { InMemoryStore } from "./store/InMemoryStore.ts";
import { PALETTE, type ClientMessage, type ServerMessage, type Cursor } from "../shared/protocol.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// in-memory board
const store = new InMemoryStore(CONFIG.WIDTH, CONFIG.HEIGHT);
await store.init();

const grid = new GridService(store, CONFIG.COOLDOWN_MS);

// health check + serve the built client in production
const app = express();
app.get("/health", (_req, res) => res.json({ ok: true }));
if (CONFIG.IS_PROD) {
  const dist = path.resolve(__dirname, "../dist");
  app.use(express.static(dist));
  app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

// connected clients
type Client = { ws: WebSocket; player: Player; cursor: Cursor | null };
const clients = new Map<string, Client>();
let nextColor = 0;

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}
function broadcast(msg: ServerMessage) {
  const data = JSON.stringify(msg);
  for (const { ws } of clients.values()) {
    if (ws.readyState === WebSocket.OPEN) ws.send(data);
  }
}

let leaderboardDirty = false;
function markLeaderboardDirty() {
  leaderboardDirty = true;
}

wss.on("connection", (ws) => {
  const id = `u_${Math.random().toString(36).slice(2, 9)}`;
  const color = PALETTE[nextColor++ % PALETTE.length];
  const player: Player = { id, name: `Player-${id.slice(2, 6)}`, color };

  ws.on("message", async (raw) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === "HELLO") {
      if (msg.name && msg.name.trim()) player.name = msg.name.trim().slice(0, 16);
      grid.addPlayer(player);
      clients.set(id, { ws, player, cursor: null });
      send(ws, {
        type: "WELCOME",
        you: player,
        width: CONFIG.WIDTH,
        height: CONFIG.HEIGHT,
        cooldownMs: CONFIG.COOLDOWN_MS,
        tiles: store.snapshot(),
        online: clients.size,
        leaderboard: grid.leaderboard(),
      });
      broadcastPresence();
      return;
    }

    if (msg.type === "CLAIM") {
      const result = await grid.claim(player, msg.tileId, msg.baseVersion, Date.now());
      if (result.ok) {
        send(ws, { type: "CLAIM_OK", tileId: result.tileId, version: result.version, cooldownUntil: result.cooldownUntil });
        broadcast({
          type: "DELTA",
          tileId: result.tileId,
          owner: result.owner,
          color: result.color,
          version: result.version,
        });
        markLeaderboardDirty();
      } else {
        send(ws, { type: "CLAIM_REJECTED", tileId: result.tileId, reason: result.reason, retryInMs: result.retryInMs });
        // the loser's view is stale, so send the current tile back
        if (result.reason === "VERSION_CONFLICT") {
          const t = store.snapshot()[result.tileId];
          if (t && t.owner) {
            send(ws, { type: "DELTA", tileId: t.id, owner: t.owner, color: t.color, version: t.version });
          }
        }
      }
      return;
    }

    if (msg.type === "CURSOR") {
      const c = clients.get(id);
      if (c) c.cursor = { id, name: player.name, color: player.color, x: msg.x, y: msg.y };
      return;
    }
  });

  ws.on("close", () => {
    clients.delete(id);
    grid.removePlayer(id);
    broadcastPresence();
    markLeaderboardDirty();
  });
  ws.on("error", () => ws.close());
});

function broadcastPresence() {
  const cursors: Cursor[] = [];
  for (const c of clients.values()) if (c.cursor) cursors.push(c.cursor);
  broadcast({ type: "PRESENCE", online: clients.size, cursors });
}

// Broadcast presence/leaderboard on a timer instead of per-event, so a burst
// of cursor moves collapses into one frame.
setInterval(broadcastPresence, 80);
setInterval(() => {
  if (!leaderboardDirty) return;
  leaderboardDirty = false;
  broadcast({ type: "LEADERBOARD", rows: grid.leaderboard() });
}, 500);

server.listen(CONFIG.PORT, () => {
  console.log(`\n  GridWars server`);
  console.log(`  ├─ ws://localhost:${CONFIG.PORT}/ws`);
  console.log(`  └─ grid:  ${CONFIG.WIDTH}×${CONFIG.HEIGHT} (${CONFIG.WIDTH * CONFIG.HEIGHT} tiles)\n`);
});
