// Wire protocol shared by the server and client.

export type Tile = {
  id: number; // x = id % W, y = floor(id / W)
  owner: string | null; // userId, or null when unclaimed
  color: string;
  version: number; // bumped on every successful claim
};

export type Player = {
  id: string;
  name: string;
  color: string;
};

export type LeaderRow = { id: string; name: string; color: string; tiles: number };

export type RejectReason = "COOLDOWN" | "VERSION_CONFLICT" | "RATE_LIMITED";

// Client → Server
export type ClientMessage =
  | { type: "HELLO"; name?: string }
  | { type: "CLAIM"; tileId: number; baseVersion: number }
  | { type: "CURSOR"; x: number; y: number };

// Server → Client
export type ServerMessage =
  | {
      type: "WELCOME";
      you: Player;
      width: number;
      height: number;
      cooldownMs: number;
      tiles: Tile[]; // full snapshot, sent on connect
      online: number;
      leaderboard: LeaderRow[];
    }
  | { type: "DELTA"; tileId: number; owner: string; color: string; version: number }
  | { type: "CLAIM_REJECTED"; tileId: number; reason: RejectReason; retryInMs: number }
  | { type: "CLAIM_OK"; tileId: number; version: number; cooldownUntil: number }
  | { type: "PRESENCE"; online: number; cursors: Cursor[] }
  | { type: "LEADERBOARD"; rows: LeaderRow[] };

export type Cursor = { id: string; name: string; color: string; x: number; y: number };

// Player colors, handed out round-robin.
export const PALETTE = [
  "#ff5c5c", "#ff9f40", "#ffd23f", "#7bd651", "#36c5a0",
  "#34a0ff", "#6c7bff", "#a96bff", "#ff6bd6", "#ff8fb1",
  "#e0a96d", "#9aa7b2",
] as const;
