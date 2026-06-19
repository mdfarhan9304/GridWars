import { useEffect, useMemo, useRef, useState } from "react";
import { useSocket } from "@/hooks/useSocket";
import { GridCanvas } from "@/components/GridCanvas";
import { Leaderboard } from "@/components/Leaderboard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { Activity, Users, Zap, Wifi, WifiOff, MousePointerClick } from "lucide-react";
import type { ConnStatus, GridState } from "@/hooks/useSocket";

const REJECT_COPY: Record<string, string> = {
  COOLDOWN: "Cooling down — wait for the timer",
  VERSION_CONFLICT: "Too slow — someone grabbed it first",
  RATE_LIMITED: "Slow down a touch",
};

export default function App() {
  const { state, buffers, claim, sendCursor, setName } = useSocket();
  const [name, setLocalName] = useState("");
  const [joined, setJoined] = useState(false);

  if (!joined) {
    return <JoinScreen name={name} setName={setLocalName} onJoin={() => { setName(name); setJoined(true); }} status={state.status} />;
  }

  return (
    <TooltipProvider delayDuration={150}>
      <div className="relative h-screen w-screen overflow-hidden">
        <GridCanvas
          width={state.width}
          height={state.height}
          buffers={buffers}
          cursors={state.cursors}
          youId={state.you?.id ?? null}
          onClaim={claim}
          onCursor={sendCursor}
        />

        {/* top bar */}
        <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4 sm:p-5">
          <div className="pointer-events-auto flex items-center gap-3">
            <div className="glass sheen flex items-center gap-2.5 rounded-xl border border-border/80 px-3.5 py-2.5">
              <div className="grid h-7 w-7 place-items-center rounded-md bg-primary text-primary-foreground">
                <Zap className="h-4 w-4" strokeWidth={2.5} />
              </div>
              <div className="leading-none">
                <div className="font-display text-base font-extrabold uppercase tracking-[-0.01em]">GridWars</div>
                <div className="eyebrow mt-0.5 text-[9px] text-muted-foreground">
                  live tile board
                </div>
              </div>
            </div>
            <StatusPill status={state.status} />
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <Badge className="h-8 px-3">
              <Users className="h-3 w-3 text-primary" />
              <span className="tabular">{state.online}</span>
              <span className="text-muted-foreground">online</span>
            </Badge>
            {state.you && (
              <Badge className="h-8 px-3">
                <span className="h-2.5 w-2.5 rounded-[2px] ring-1 ring-black/10" style={{ background: state.you.color }} />
                <span>{state.you.name}</span>
              </Badge>
            )}
          </div>
        </header>

        {/* side panel */}
        <aside className="absolute right-4 top-20 z-10 hidden w-64 flex-col gap-3 sm:flex">
          <Leaderboard rows={state.leaderboard} youId={state.you?.id ?? null} />
          <YourStats state={state} />
        </aside>

        {/* bottom dock — cooldown + hint */}
        <footer className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 p-5">
          <CooldownBar cooldownUntil={state.cooldownUntil} cooldownMs={state.cooldownMs} />
          <div className="glass sheen flex items-center gap-2 rounded-full border border-border/80 px-3.5 py-1.5 font-mono text-[11px] text-muted-foreground">
            <MousePointerClick className="h-3.5 w-3.5" />
            click to claim · scroll to zoom · shift-drag to pan
          </div>
        </footer>

        <RejectToast lastReject={state.lastReject} />
      </div>
    </TooltipProvider>
  );
}

function JoinScreen({
  name,
  setName,
  onJoin,
  status,
}: {
  name: string;
  setName: (v: string) => void;
  onJoin: () => void;
  status: ConnStatus;
}) {
  return (
    <div className="grid h-screen place-items-center p-6">
      <div className="animate-fade-up w-full max-w-sm">
        <Card className="overflow-hidden">
          <div className="h-1.5 w-full bg-foreground" />
          <CardHeader className="items-center gap-3 pt-7 text-center">
            <div className="grid h-12 w-12 place-items-center rounded-xl bg-primary text-primary-foreground shadow-[0_14px_32px_-12px_hsl(30_10%_10%/0.55)]">
              <Zap className="h-6 w-6" strokeWidth={2.5} />
            </div>
            <div>
              <h1 className="font-display text-4xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em] text-foreground">
                Grid<br />Wars
              </h1>
              <p className="eyebrow mt-2.5 text-[10px] text-muted-foreground">
                claim tiles · in real time
              </p>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pb-7">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onJoin()}
              maxLength={16}
              placeholder="Pick a display name"
              className="w-full rounded-lg border border-border bg-secondary/50 px-3.5 py-2.5 text-sm outline-none transition-all placeholder:text-muted-foreground/60 focus:border-primary/60 focus:ring-2 focus:ring-primary/20"
            />
            <Button className="w-full" size="lg" onClick={onJoin}>
              Enter the board
            </Button>
            <p className="text-center font-mono text-[10px] text-muted-foreground">
              {status === "online" || status === "connecting"
                ? "open in two windows to see real-time sync"
                : "connecting to server…"}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: ConnStatus }) {
  const map: Record<ConnStatus, { label: string; dot: string; icon: JSX.Element }> = {
    connecting: { label: "connecting", dot: "bg-foreground/45", icon: <Activity className="h-3 w-3" /> },
    online: { label: "live", dot: "bg-foreground", icon: <Wifi className="h-3 w-3" /> },
    reconnecting: { label: "reconnecting", dot: "bg-foreground/45", icon: <Activity className="h-3 w-3" /> },
    offline: { label: "offline", dot: "bg-foreground/20 ring-1 ring-foreground/40", icon: <WifiOff className="h-3 w-3" /> },
  };
  const s = map[status];
  return (
    <div className="glass flex items-center gap-2 rounded-xl border border-border/80 px-3 py-2.5">
      <span className="relative flex h-2 w-2">
        {status === "online" && (
          <span className={cn("absolute inline-flex h-full w-full rounded-full opacity-75", s.dot, "animate-ping")} />
        )}
        <span className={cn("relative inline-flex h-2 w-2 rounded-full", s.dot)} />
      </span>
      <span className="font-mono text-[11px] uppercase tracking-wider text-foreground/80">{s.label}</span>
    </div>
  );
}

function YourStats({ state }: { state: GridState }) {
  const yours = state.leaderboard.find((r) => r.id === state.you?.id);
  const rank = state.leaderboard.findIndex((r) => r.id === state.you?.id);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your stats</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-2">
        <Stat label="tiles held" value={yours?.tiles ?? 0} />
        <Stat label="rank" value={rank >= 0 ? `#${rank + 1}` : "—"} />
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-border/60 bg-secondary/30 px-3 py-2.5">
      <div className="font-display text-2xl font-bold tabular leading-none">{value}</div>
      <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
    </div>
  );
}

function CooldownBar({ cooldownUntil, cooldownMs }: { cooldownUntil: number; cooldownMs: number }) {
  const [now, setNow] = useState(Date.now());
  const raf = useRef(0);
  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, []);
  const remaining = Math.max(0, cooldownUntil - now);
  const ready = remaining <= 0;
  const pct = ready ? 100 : 100 - (remaining / cooldownMs) * 100;

  return (
    <div className="glass sheen w-64 rounded-full border border-border/80 px-3 py-2">
      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider">
        <span className={ready ? "text-foreground" : "text-muted-foreground"}>
          {ready ? "ready to claim" : "cooldown"}
        </span>
        <span className="tabular text-foreground/80">{ready ? "0.0s" : `${(remaining / 1000).toFixed(1)}s`}</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
        <div
          className={cn("h-full rounded-full transition-[width] duration-75", ready ? "bg-foreground" : "bg-foreground/35")}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function RejectToast({ lastReject }: { lastReject: GridState["lastReject"] }) {
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!lastReject) return;
    setMsg(REJECT_COPY[lastReject.reason] ?? "Claim rejected");
    setShow(true);
    const t = setTimeout(() => setShow(false), 1800);
    return () => clearTimeout(t);
  }, [lastReject?.at]);

  return (
    <div
      className={cn(
        "pointer-events-none absolute left-1/2 top-20 z-20 -translate-x-1/2 transition-all duration-300",
        show ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0",
      )}
    >
      <div className="flex items-center gap-2.5 rounded-full bg-foreground px-4 py-2 font-mono text-xs uppercase tracking-wider text-background shadow-[0_18px_40px_-18px_hsl(30_10%_10%/0.7)]">
        <span className="h-1.5 w-1.5 rounded-full bg-background" />
        {msg}
      </div>
    </div>
  );
}
