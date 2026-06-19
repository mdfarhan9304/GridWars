import { useEffect, useRef } from "react";
import type { Cursor } from "@/protocol";

const CELL = 18; // world-units per tile
const GAP = 1;

type Buffers = {
  colors: React.MutableRefObject<string[]>;
  owners: React.MutableRefObject<string[]>;
  versions: React.MutableRefObject<Int32Array>;
  dirty: React.MutableRefObject<Set<number>>;
};

type Props = {
  width: number;
  height: number;
  buffers: Buffers;
  cursors: Cursor[];
  youId: string | null;
  onClaim: (tileId: number) => void;
  onCursor: (x: number, y: number) => void;
};

type View = { scale: number; ox: number; oy: number };

export function GridCanvas({ width, height, buffers, cursors, youId, onClaim, onCursor }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ scale: 1, ox: 0, oy: 0 });
  const hover = useRef<number>(-1);
  const pops = useRef<Map<number, number>>(new Map()); // tileId -> start time
  const cursorsRef = useRef<Cursor[]>(cursors);
  const dragging = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const moved = useRef(false);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  useEffect(() => {
    cursorsRef.current = cursors;
  }, [cursors]);

  // Fit the board to the viewport on first mount / resize.
  useEffect(() => {
    const wrap = wrapRef.current!;
    const fit = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      const worldW = width * CELL;
      const worldH = height * CELL;
      const scale = Math.min(w / worldW, h / worldH) * 0.92;
      view.current = {
        scale,
        ox: (w - worldW * scale) / 2,
        oy: (h - worldH * scale) / 2,
      };
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [width, height]);

  // render loop: one requestAnimationFrame reading the buffers directly
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;

    const resize = () => {
      const wrap = wrapRef.current!;
      canvas.width = wrap.clientWidth * dpr;
      canvas.height = wrap.clientHeight * dpr;
      canvas.style.width = `${wrap.clientWidth}px`;
      canvas.style.height = `${wrap.clientHeight}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrapRef.current!);

    const draw = (now: number) => {
      const { scale, ox, oy } = view.current;
      const W = canvas.width;
      const H = canvas.height;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const colors = buffers.colors.current;
      const owners = buffers.owners.current;

      const s = scale;
      const cell = CELL * s;
      const inner = (CELL - GAP) * s;
      const radius = Math.max(0.5, inner * 0.08);

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const id = y * width + x;
          const sx = ox + x * cell;
          const sy = oy + y * cell;
          const owned = owners[id] !== "" && owners[id] !== undefined;

          // pop animation: scale + glow for ~420ms after a claim
          let popScale = 1;
          let glow = 0;
          const popStart = pops.current.get(id);
          if (popStart !== undefined) {
            const t = (now - popStart) / 420;
            if (t >= 1) pops.current.delete(id);
            else {
              const e = 1 - Math.pow(1 - t, 3);
              popScale = 1 + 0.35 * (1 - e);
              glow = (1 - t) * 0.8;
            }
          }

          const pad = (inner * (popScale - 1)) / 2;
          const dx = sx + (cell - inner) / 2 - pad;
          const dy = sy + (cell - inner) / 2 - pad;
          const size = inner + pad * 2;

          if (owned) {
            ctx.fillStyle = colors[id];
            if (glow > 0) {
              ctx.shadowColor = colors[id];
              ctx.shadowBlur = 22 * glow;
            }
          } else {
            // empty cell
            ctx.fillStyle = "rgba(255,255,255,0.55)";
          }
          roundRect(ctx, dx, dy, size, size, radius);
          ctx.fill();
          ctx.shadowBlur = 0;

          if (!owned) {
            ctx.strokeStyle = "rgba(24,22,18,0.07)";
            ctx.lineWidth = 1;
            roundRect(ctx, dx, dy, size, size, radius);
            ctx.stroke();
          }
        }
      }

      // hover ring
      if (hover.current >= 0) {
        const x = hover.current % width;
        const y = Math.floor(hover.current / width);
        const sx = ox + x * cell;
        const sy = oy + y * cell;
        ctx.strokeStyle = "rgba(18,16,13,0.9)";
        ctx.lineWidth = 2;
        roundRect(ctx, sx + (cell - inner) / 2 - 2, sy + (cell - inner) / 2 - 2, inner + 4, inner + 4, radius + 2);
        ctx.stroke();
      }

      // other players' cursors
      for (const c of cursorsRef.current) {
        if (c.id === youId) continue;
        const sx = ox + (c.x + 0.5) * cell;
        const sy = oy + (c.y + 0.5) * cell;
        ctx.beginPath();
        ctx.arc(sx, sy, 4, 0, Math.PI * 2);
        ctx.fillStyle = c.color;
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.95)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        // name tag on a small background so it stays readable over any tile
        ctx.font = "600 10px 'JetBrains Mono', monospace";
        const tw = ctx.measureText(c.name).width;
        ctx.fillStyle = "rgba(250,249,245,0.92)";
        roundRect(ctx, sx + 7, sy - 6, tw + 7, 13, 2);
        ctx.fill();
        ctx.fillStyle = "rgba(18,16,13,0.92)";
        ctx.fillText(c.name, sx + 10.5, sy + 3.5);
      }

      buffers.dirty.current.clear();
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [width, height, buffers, youId, dpr]);

  // watch for version changes and trigger the pop animation on those tiles
  const prevVersions = useRef<Int32Array | null>(null);
  useEffect(() => {
    let raf = 0;
    const check = () => {
      const v = buffers.versions.current;
      if (!prevVersions.current || prevVersions.current.length !== v.length) {
        prevVersions.current = new Int32Array(v);
      } else {
        const p = prevVersions.current;
        for (let i = 0; i < v.length; i++) {
          if (v[i] !== p[i]) {
            pops.current.set(i, performance.now());
            p[i] = v[i];
          }
        }
      }
      raf = requestAnimationFrame(check);
    };
    raf = requestAnimationFrame(check);
    return () => cancelAnimationFrame(raf);
  }, [buffers]);

  // interaction
  const tileAt = (clientX: number, clientY: number) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const { scale, ox, oy } = view.current;
    const wx = (clientX - rect.left - ox) / scale;
    const wy = (clientY - rect.top - oy) / scale;
    const tx = Math.floor(wx / CELL);
    const ty = Math.floor(wy / CELL);
    if (tx < 0 || ty < 0 || tx >= width || ty >= height) return { id: -1, tx: -1, ty: -1 };
    return { id: ty * width + tx, tx, ty };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1 || e.button === 2 || e.shiftKey) {
      dragging.current = { x: e.clientX, y: e.clientY, ox: view.current.ox, oy: view.current.oy };
      moved.current = false;
    } else {
      dragging.current = { x: e.clientX, y: e.clientY, ox: view.current.ox, oy: view.current.oy };
      moved.current = false;
    }
    (e.target as Element).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const { id, tx, ty } = tileAt(e.clientX, e.clientY);
    hover.current = id;
    if (id >= 0) onCursor(tx, ty);

    if (dragging.current) {
      const dx = e.clientX - dragging.current.x;
      const dy = e.clientY - dragging.current.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved.current = true;
      if (moved.current) {
        view.current.ox = dragging.current.ox + dx;
        view.current.oy = dragging.current.oy + dy;
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (dragging.current && !moved.current) {
      const { id } = tileAt(e.clientX, e.clientY);
      if (id >= 0) onClaim(id);
    }
    dragging.current = null;
  };

  const onWheel = (e: React.WheelEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const next = Math.max(0.4, Math.min(6, view.current.scale * factor));
    const k = next / view.current.scale;
    // zoom toward the cursor
    view.current.ox = mx - (mx - view.current.ox) * k;
    view.current.oy = my - (my - view.current.oy) * k;
    view.current.scale = next;
  };

  return (
    <div ref={wrapRef} className="absolute inset-0 touch-none">
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => (hover.current = -1)}
        onWheel={onWheel}
        onContextMenu={(e) => e.preventDefault()}
        className="cursor-crosshair"
      />
    </div>
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
