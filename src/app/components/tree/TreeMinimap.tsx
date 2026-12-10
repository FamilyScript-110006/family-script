"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import {
  mapFrame,
  mapToWorld,
  rectCentre,
  rectContains,
  worldToMap,
  type MapFrame,
  type MinimapSnapshot,
} from "@/lib/tree/minimap";

/** Drawing area in CSS pixels (the box adds a 4px border/padding around it). */
const W = 150;
const H = 90;

const COLORS = {
  living: "#c98aa6",
  deceased: "#8a6577",
  me: "#cba356",
  selected: "#e9e7da",
  line: "rgba(181, 160, 170, 0.38)",
  viewportFill: "rgba(201, 138, 166, 0.14)",
  viewportStroke: "rgba(233, 231, 218, 0.92)",
};

/** Arrow-key step, as a fraction of the visible area. */
const KEY_STEP = 0.15;

export type MinimapHandle = {
  /** Store the latest snapshot and repaint on the next frame. Does not re-render React. */
  update: (snapshot: MinimapSnapshot) => void;
};

type Props = {
  /** Centre the main canvas on a world point. */
  onNavigate: (wx: number, wy: number) => void;
  className?: string;
};

const TreeMinimap = forwardRef<MinimapHandle, Props>(function TreeMinimap({ onNavigate, className = "" }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const snapRef = useRef<MinimapSnapshot | null>(null);
  const frameRef = useRef<MapFrame | null>(null);
  const rafRef = useRef(0);
  /** while dragging: world-space offset from the pointer to the viewport centre */
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  const draw = useCallback(() => {
    rafRef.current = 0;
    const canvas = canvasRef.current;
    const snap = snapRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !snap) return;

    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const f = mapFrame(snap.bounds, W, H);
    frameRef.current = f;

    // edges
    ctx.lineWidth = 1;
    ctx.strokeStyle = COLORS.line;
    for (const dotted of [false, true]) {
      ctx.setLineDash(dotted ? [2, 2] : []);
      ctx.beginPath();
      for (const l of snap.lines) {
        if (l.dotted !== dotted) continue;
        const a = worldToMap(f, l.x1, l.y1);
        const b = worldToMap(f, l.x2, l.y2);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // people
    for (const n of snap.nodes) {
      const p = worldToMap(f, n.x, n.y);
      ctx.beginPath();
      ctx.arc(p.x, p.y, n.selected ? 3.2 : n.isMe ? 2.8 : 2, 0, Math.PI * 2);
      ctx.fillStyle = n.selected ? COLORS.selected : n.isMe ? COLORS.me : n.deceased ? COLORS.deceased : COLORS.living;
      ctx.fill();
    }

    // visible area (clipped by the canvas edges if the camera sees more than the tree)
    const v = snap.viewport;
    const tl = worldToMap(f, v.x, v.y);
    const w = v.w * f.k;
    const h = v.h * f.k;
    ctx.fillStyle = COLORS.viewportFill;
    ctx.fillRect(tl.x, tl.y, w, h);
    ctx.lineWidth = 1;
    ctx.strokeStyle = COLORS.viewportStroke;
    ctx.strokeRect(Math.round(tl.x) + 0.5, Math.round(tl.y) + 0.5, Math.round(w), Math.round(h));
  }, []);

  const schedule = useCallback(() => {
    if (!rafRef.current) rafRef.current = requestAnimationFrame(draw);
  }, [draw]);

  useImperativeHandle(
    ref,
    () => ({
      update: (snapshot) => {
        snapRef.current = snapshot;
        schedule();
      },
    }),
    [schedule],
  );

  useEffect(
    () => () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  // ---- navigation -------------------------------------------------------

  const pointerToWorld = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const f = frameRef.current;
    if (!f) return null;
    const r = e.currentTarget.getBoundingClientRect();
    // the canvas is drawn at W x H CSS px; guard against it being scaled by layout
    const mx = ((e.clientX - r.left) / (r.width || W)) * W;
    const my = ((e.clientY - r.top) / (r.height || H)) * H;
    return mapToWorld(f, mx, my);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const snap = snapRef.current;
    const p = pointerToWorld(e);
    if (!snap || !p) return;
    // grabbing the rectangle keeps it under the cursor; clicking elsewhere recentres on that spot
    const c = rectCentre(snap.viewport);
    dragRef.current = rectContains(snap.viewport, p.x, p.y) ? { dx: c.x - p.x, dy: c.y - p.y } : { dx: 0, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    onNavigate(p.x + dragRef.current.dx, p.y + dragRef.current.dy);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const p = pointerToWorld(e);
    if (p) onNavigate(p.x + d.dx, p.y + d.dy);
  };

  const endDrag = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLCanvasElement>) => {
    const snap = snapRef.current;
    if (!snap) return;
    const dir: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const d = dir[e.key];
    if (!d) return;
    e.preventDefault();
    const c = rectCentre(snap.viewport);
    onNavigate(c.x + d[0] * snap.viewport.w * KEY_STEP, c.y + d[1] * snap.viewport.h * KEY_STEP);
  };

  return (
    <div
      className={`overflow-hidden rounded-[9px] border border-white/[0.18] bg-[#160810]/85 p-[6px] shadow-[0_12px_40px_rgba(0,0,0,0.42)] backdrop-blur-md ${className}`}
    >
      <canvas
        ref={canvasRef}
        role="application"
        aria-label="Tree minimap. Drag or click to move the view, or use the arrow keys."
        tabIndex={0}
        width={W}
        height={H}
        style={{ width: W, height: H, touchAction: "none" }}
        className="block cursor-crosshair rounded-[2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d98aa8]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      />
    </div>
  );
});

export default TreeMinimap;
