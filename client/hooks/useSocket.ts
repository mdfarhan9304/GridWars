import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ClientMessage,
  ServerMessage,
  Player,
  Cursor,
  LeaderRow,
  RejectReason,
} from "@/protocol";

export type ConnStatus = "connecting" | "online" | "reconnecting" | "offline";

export type GridState = {
  status: ConnStatus;
  you: Player | null;
  width: number;
  height: number;
  cooldownMs: number;
  online: number;
  cursors: Cursor[];
  leaderboard: LeaderRow[];
  cooldownUntil: number;
  // set when a claim is rejected, used for the toast
  lastReject: { reason: RejectReason; at: number } | null;
};

// Manages the WebSocket and holds tile data in flat arrays (refs). The canvas
// reads those refs each frame; React state is only used for the UI chrome, so
// tile updates don't trigger re-renders.
export function useSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const colorsRef = useRef<string[]>([]); // tileId -> css color ("" = empty)
  const ownersRef = useRef<string[]>([]); // tileId -> ownerId ("" = empty)
  const versionsRef = useRef<Int32Array>(new Int32Array(0));
  const dirtyRef = useRef<Set<number>>(new Set()); // tiles changed since last frame
  const reconnectAttempts = useRef(0);
  const nameRef = useRef<string>("");

  const [state, setState] = useState<GridState>({
    status: "connecting",
    you: null,
    width: 0,
    height: 0,
    cooldownMs: 2000,
    online: 0,
    cursors: [],
    leaderboard: [],
    cooldownUntil: 0,
    lastReject: null,
  });

  const applyDelta = useCallback((tileId: number, owner: string, color: string, version: number) => {
    // ignore deltas older than what we already show (out-of-order packets)
    if (version <= versionsRef.current[tileId]) return;
    versionsRef.current[tileId] = version;
    ownersRef.current[tileId] = owner;
    colorsRef.current[tileId] = color;
    dirtyRef.current.add(tileId);
  }, []);

  const connect = useCallback(() => {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const url = `${proto}://${location.host}/ws`;
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      reconnectAttempts.current = 0;
      ws.send(JSON.stringify({ type: "HELLO", name: nameRef.current || undefined } as ClientMessage));
    };

    ws.onmessage = (ev) => {
      const msg: ServerMessage = JSON.parse(ev.data);
      switch (msg.type) {
        case "WELCOME": {
          const total = msg.width * msg.height;
          colorsRef.current = new Array(total).fill("");
          ownersRef.current = new Array(total).fill("");
          versionsRef.current = new Int32Array(total);
          dirtyRef.current = new Set();
          for (const t of msg.tiles) {
            versionsRef.current[t.id] = t.version;
            if (t.owner) {
              ownersRef.current[t.id] = t.owner;
              colorsRef.current[t.id] = t.color;
            }
            dirtyRef.current.add(t.id);
          }
          setState((s) => ({
            ...s,
            status: "online",
            you: msg.you,
            width: msg.width,
            height: msg.height,
            cooldownMs: msg.cooldownMs,
            online: msg.online,
            leaderboard: msg.leaderboard,
          }));
          break;
        }
        case "DELTA":
          applyDelta(msg.tileId, msg.owner, msg.color, msg.version);
          break;
        case "CLAIM_OK":
          versionsRef.current[msg.tileId] = Math.max(versionsRef.current[msg.tileId], msg.version);
          setState((s) => ({ ...s, cooldownUntil: msg.cooldownUntil }));
          break;
        case "CLAIM_REJECTED":
          setState((s) => ({
            ...s,
            lastReject: { reason: msg.reason, at: Date.now() },
            cooldownUntil: msg.retryInMs > 0 ? Date.now() + msg.retryInMs : s.cooldownUntil,
          }));
          break;
        case "PRESENCE":
          setState((s) => ({ ...s, online: msg.online, cursors: msg.cursors }));
          break;
        case "LEADERBOARD":
          setState((s) => ({ ...s, leaderboard: msg.rows }));
          break;
      }
    };

    ws.onclose = () => {
      const attempt = reconnectAttempts.current++;
      setState((s) => ({ ...s, status: attempt === 0 ? "reconnecting" : "reconnecting" }));
      // reconnect with exponential backoff, capped at 8s
      const delay = Math.min(1000 * 2 ** attempt, 8000);
      setTimeout(connect, delay);
    };

    ws.onerror = () => ws.close();
  }, [applyDelta]);

  useEffect(() => {
    connect();
    return () => wsRef.current?.close();
  }, [connect]);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  const claim = useCallback(
    (tileId: number) => {
      if (!state.you) return;
      if (Date.now() < state.cooldownUntil) return;
      const baseVersion = versionsRef.current[tileId];
      // paint our color right away; the server will confirm or correct it
      ownersRef.current[tileId] = state.you.id;
      colorsRef.current[tileId] = state.you.color;
      dirtyRef.current.add(tileId);
      send({ type: "CLAIM", tileId, baseVersion });
    },
    [send, state.you, state.cooldownUntil],
  );

  const sendCursor = useCallback((x: number, y: number) => send({ type: "CURSOR", x, y }), [send]);

  const setName = useCallback((name: string) => {
    nameRef.current = name;
  }, []);

  // Keep a stable object — a new one each render would restart GridCanvas's
  // render loop (which clears the canvas) and make the grid blink.
  const buffers = useMemo(
    () => ({ colors: colorsRef, owners: ownersRef, versions: versionsRef, dirty: dirtyRef }),
    [],
  );

  return {
    state,
    buffers,
    claim,
    sendCursor,
    setName,
  };
}
