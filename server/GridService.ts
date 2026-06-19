import type { Store } from "./store/Store.ts";
import type { RejectReason } from "../shared/protocol.ts";

export type Player = { id: string; name: string; color: string };

type ClaimResult =
  | { ok: true; tileId: number; owner: string; color: string; version: number; cooldownUntil: number }
  | { ok: false; tileId: number; reason: RejectReason; retryInMs: number };

// Checks the cooldown, then hands the write to the store. Cooldown is enforced
// here on the server so a tampered client can't skip it.
export class GridService {
  private players = new Map<string, Player>();
  private lastClaimAt = new Map<string, number>();

  constructor(private store: Store, private cooldownMs: number) {}

  addPlayer(p: Player) {
    this.players.set(p.id, p);
  }
  removePlayer(id: string) {
    this.players.delete(id);
    this.lastClaimAt.delete(id);
  }
  playerNames() {
    const m = new Map<string, { name: string; color: string }>();
    for (const [id, p] of this.players) m.set(id, { name: p.name, color: p.color });
    return m;
  }

  async claim(player: Player, tileId: number, baseVersion: number, now: number): Promise<ClaimResult> {
    // cooldown check
    const last = this.lastClaimAt.get(player.id) ?? 0;
    const elapsed = now - last;
    if (elapsed < this.cooldownMs) {
      return { ok: false, tileId, reason: "COOLDOWN", retryInMs: this.cooldownMs - elapsed };
    }

    const outcome = await this.store.compareAndClaim(tileId, player.id, player.color, baseVersion);
    if (!outcome.ok) {
      return { ok: false, tileId, reason: "VERSION_CONFLICT", retryInMs: 0 };
    }

    this.lastClaimAt.set(player.id, now);
    return {
      ok: true,
      tileId,
      owner: player.id,
      color: player.color,
      version: outcome.tile.version,
      cooldownUntil: now + this.cooldownMs,
    };
  }

  leaderboard() {
    return this.store.leaderboard(this.playerNames());
  }
}
