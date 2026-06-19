import type { Tile, LeaderRow } from "../../shared/protocol.ts";
import type { Store, ClaimOutcome } from "./Store.ts";

// Board kept in a plain array. compareAndClaim has no `await` between read and
// write, so Node's single thread runs it start-to-finish — that's what keeps
// two simultaneous claims on the same tile from both winning.
export class InMemoryStore implements Store {
  private tiles: Tile[];

  constructor(private width: number, private height: number) {
    const total = width * height;
    this.tiles = new Array(total);
    for (let i = 0; i < total; i++) {
      this.tiles[i] = { id: i, owner: null, color: "", version: 0 };
    }
  }

  async init() {
    // nothing to set up
  }

  snapshot(): Tile[] {
    return this.tiles;
  }

  async compareAndClaim(
    tileId: number,
    userId: string,
    color: string,
    baseVersion: number,
  ): Promise<ClaimOutcome> {
    const tile = this.tiles[tileId];
    if (!tile) return { ok: false, reason: "VERSION_CONFLICT", tile: this.tiles[0] };

    // keep this block await-free so it can't be interrupted mid-update
    if (tile.version !== baseVersion) {
      return { ok: false, reason: "VERSION_CONFLICT", tile };
    }
    tile.owner = userId;
    tile.color = color;
    tile.version += 1;
    return { ok: true, tile };
  }

  leaderboard(names: Map<string, { name: string; color: string }>): LeaderRow[] {
    const counts = new Map<string, number>();
    for (const t of this.tiles) {
      if (t.owner) counts.set(t.owner, (counts.get(t.owner) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([id, tiles]) => ({
        id,
        tiles,
        name: names.get(id)?.name ?? "anon",
        color: names.get(id)?.color ?? "#9aa7b2",
      }))
      .sort((a, b) => b.tiles - a.tiles)
      .slice(0, 8);
  }
}
