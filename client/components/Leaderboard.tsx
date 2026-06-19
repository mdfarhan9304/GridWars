import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { LeaderRow } from "@/protocol";
import { Crown } from "lucide-react";

export function Leaderboard({ rows, youId }: { rows: LeaderRow[]; youId: string | null }) {
  const max = rows[0]?.tiles ?? 1;
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Leaderboard</CardTitle>
        <Crown className="h-3.5 w-3.5 text-primary" />
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.length === 0 && (
          <p className="font-mono text-xs text-muted-foreground">No tiles claimed yet.</p>
        )}
        {rows.map((r, i) => {
          const isYou = r.id === youId;
          return (
            <div key={r.id} className="relative">
              <div
                className="absolute inset-y-0 left-0 rounded-[3px] opacity-25 transition-all duration-500"
                style={{ width: `${(r.tiles / max) * 100}%`, background: r.color }}
              />
              <div className="relative flex items-center gap-2.5 px-1.5 py-1.5">
                <span className="w-4 text-center font-mono text-[11px] text-muted-foreground tabular">
                  {i + 1}
                </span>
                <span
                  className="h-3 w-3 shrink-0 rounded-[2px] ring-1 ring-black/15"
                  style={{ background: r.color }}
                />
                <span className="flex-1 truncate text-sm font-medium">
                  {r.name}
                  {isYou && <span className="eyebrow ml-1.5 text-[9px] text-foreground">you</span>}
                </span>
                <span className="font-mono text-sm tabular text-foreground/90">{r.tiles}</span>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
