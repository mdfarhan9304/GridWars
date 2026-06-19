import type { Tile, LeaderRow } from "../../shared/protocol.ts";

export type ClaimOutcome =
  | { ok: true; tile: Tile }
  | { ok: false; reason: "VERSION_CONFLICT"; tile: Tile };

// Storage contract. compareAndClaim must be atomic across concurrent callers
// so a swappable backend (Redis, Postgres) only has to satisfy this one method.
export interface Store {
  init(): Promise<void>;

  // Full board, for the snapshot sent on connect.
  snapshot(): Tile[];

  // Claim a tile only if baseVersion still matches; bump the version on success.
  // On a mismatch, return the current tile so the caller can reconcile.
  compareAndClaim(
    tileId: number,
    userId: string,
    color: string,
    baseVersion: number,
  ): Promise<ClaimOutcome>;

  leaderboard(names: Map<string, { name: string; color: string }>): LeaderRow[];
}
