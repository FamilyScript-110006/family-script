import {
  Application,
  Assets,
  Circle,
  Container,
  Graphics,
  Sprite,
  Text,
} from "pixi.js";

import { NODE_R, generationLabel, type Edge, type Person, type TreeModel } from "./layout";
import { cameraCenteredOn, viewportRect, type MinimapSnapshot } from "./minimap";

const FONT = "Futura, Arial, sans-serif";
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.2;
/** how much of the smaller screen side must keep showing part of the tree */
const PAN_MARGIN_RATIO = 0.3;

// ---- Slice 7: generation-lane dragging
/** minimum centre-to-centre distance between two people in the same row */
const MIN_GAP = 2 * NODE_R + 16;
/** how far past the outermost person a row may extend */
const EDGE_PAD = 200;
/** vertical wobble while dragging: damping factor and max pixels */
const WOBBLE_DAMP = 0.1;
const WOBBLE_MAX = 4;
const SNAP_MS = 150;
const PUSH_MS = 120;
const RESET_MS = 250;

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

type Tween = { from: number; to: number; start: number; dur: number };
type DragState = {
  id: string;
  dx: number;
  dy: number;
  sx: number;
  sy: number;
  moved: boolean;
  /** same-row neighbours, nearest first, fixed when the drag starts */
  left: string[];
  right: string[];
  minX: number;
  maxX: number;
};

const COLORS = {
  ringLiving: 0xc98aa6,
  ringDeceased: 0x693b4d,
  ringMe: 0xcba356,
  ringGlow: 0x5a1b3a,
  disc: 0x282027,
  silhouette: 0xd6c4c9,
  blood: 0xb5a0aa,
  partner: 0xc8b5bf,
  name: 0xe9e7da,
  years: 0x9a8590,
  gutter: 0x8a6577,
};

type NodeView = {
  person: Person;
  box: Container;
  ring: Graphics;
  /** computed layout x (before any user offset) */
  baseX: number;
  /** computed layout y: the row this person lives in */
  homeY: number;
  /** logical x (where the node is heading); box.x animates towards it */
  tx: number;
};

export type EngineHandlers = {
  onSelect?: (id: string | null) => void;
  onAddPerson?: (connectedId: string) => void;
  onHover?: (id: string | null, x: number, y: number) => void;
  /** Called after a drag, a load-time fix-up or a reset with { [personId]: offsetX }. */
  onOffsetsChange?: (offsets: Record<string, number>) => void;
  /**
   * Called (at most once per animation frame) whenever the camera, the canvas size,
   * the shown people or a person's position changes. Used by the minimap.
   */
  onViewChange?: (snapshot: MinimapSnapshot) => void;
};

export class TreeEngine {
  private app = new Application();
  private world = new Container();
  private solid = new Graphics();
  private dotted = new Graphics();
  private labelLayer = new Container();
  private edgeLabels = new Map<string, Text>();
  private gutter = new Container();
  private views = new Map<string, NodeView>();
  private addHandles = new Map<string, { box: Container; line: Graphics }>();
  private gutterLabels = new Map<number, Text>();
  private visible: Set<string> | null = null;
  private selected: string | null = null;
  private ready = false;
  private destroyed = false;

  private pan: { sx: number; sy: number; wx: number; wy: number } | null = null;
  private drag: DragState | null = null;
  private tweensX = new Map<string, Tween>();
  private tweensY = new Map<string, Tween>();
  private cleanup: Array<() => void> = [];
  private viewRaf = 0;

  constructor(
    private host: HTMLElement,
    private model: TreeModel,
    private handlers: EngineHandlers = {},
    private savedOffsets?: Record<string, number>,
  ) {}

  /** Changes whenever someone is added/removed or a relationship changes. */
  private layoutSignature() {
    const ids = this.model.people.map((p) => p.id).sort().join(",");
    const rel = this.model.edges.map((e) => `${e.kind}:${e.from}>${e.to}`).sort().join(",");
    const str = `${ids}|${rel}`;
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
    return String(h);
  }

  /**
   * Saved drag offsets belong to the layout they were made on. If the family structure has
   * changed since (or we have never seen this layout before) they would be applied on top of a
   * different layout and open up gaps, so they are dropped.
   */
  private offsetsStillValid() {
    try {
      const key = `tree-layout-sig:${this.model.meId ?? ""}`;
      const sig = this.layoutSignature();
      const prev = window.localStorage.getItem(key);
      window.localStorage.setItem(key, sig);
      return prev === sig;
    } catch {
      return true; // storage unavailable: keep the old behaviour
    }
  }

  async init() {
    // work on our own copy so moving nodes never edits the caller's model
    this.model = { ...this.model, people: this.model.people.map((p) => ({ ...p })) };
    const fontReady = document.fonts?.load(`500 12px Futura`).catch(() => undefined);
    await Promise.all([
      this.app.init({
        resizeTo: this.host,
        backgroundAlpha: 0,
        antialias: true,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
      }),
      fontReady,
    ]);
    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }

    this.host.appendChild(this.app.canvas);
    const stage = this.app.stage;
    stage.eventMode = "static";
    stage.hitArea = this.app.screen;

    this.world.addChild(this.solid, this.dotted, this.labelLayer);
    stage.addChild(this.world, this.gutter);

    this.buildGutter();
    this.model.people.forEach((p) => this.createNode(p));
    this.model.people.forEach((p) => this.createAddHandle(p));
    this.drawAddHandles();
    if (!this.offsetsStillValid() && this.savedOffsets && Object.keys(this.savedOffsets).length) {
      this.savedOffsets = undefined;
      this.handlers.onOffsetsChange?.({});
    }
    this.applySavedOffsets();
    this.drawEdges();

    // ---- background pan
    stage.on("pointerdown", (e) => {
      this.pan = { sx: e.global.x, sy: e.global.y, wx: this.world.x, wy: this.world.y };
      this.app.canvas.style.cursor = "grabbing";
    });
    stage.on("globalpointermove", (e) => {
      if (this.drag) return this.moveDrag(e.global.x, e.global.y);
      if (!this.pan) return;
      this.world.x = this.pan.wx + (e.global.x - this.pan.sx);
      this.world.y = this.pan.wy + (e.global.y - this.pan.sy);
      this.clampPan();
      this.syncGutter();
      this.notifyView();
    });
    const release = () => {
      if (this.drag) {
        const d = this.drag;
        const v = this.views.get(d.id)!;
        // clicking the open person keeps them selected; empty canvas deselects
        if (!d.moved) this.select(d.id);
        else {
          v.tx = v.box.x;
          this.animateY(d.id, v.homeY, SNAP_MS);
          this.saveOffsets();
        }
        v.box.cursor = "pointer";
      } else if (this.pan) {
        const moved =
          Math.abs(this.world.x - this.pan.wx) + Math.abs(this.world.y - this.pan.wy) > 3;
        if (!moved) this.select(null);
      }
      this.drag = null;
      this.pan = null;
      this.app.canvas.style.cursor = "grab";
    };
    stage.on("pointerup", release);
    stage.on("pointerupoutside", release);
    this.app.canvas.style.cursor = "grab";

    // ---- wheel zoom around the cursor
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const factor = Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015));
      const r = this.app.canvas.getBoundingClientRect();
      this.zoomAt(factor, ev.clientX - r.left, ev.clientY - r.top);
    };
    this.app.canvas.addEventListener("wheel", onWheel, { passive: false });
    this.cleanup.push(() => this.app.canvas.removeEventListener("wheel", onWheel));

    const onResize = () => {
      this.clampPan();
      this.syncGutter();
      this.notifyView();
    };
    this.app.renderer.on("resize", onResize);
    this.cleanup.push(() => this.app.renderer.off("resize", onResize));

    this.app.ticker.add(this.tick);
    this.cleanup.push(() => this.app.ticker.remove(this.tick));

    this.ready = true;
    this.fit();
  }

  destroy() {
    this.destroyed = true;
    if (this.viewRaf) cancelAnimationFrame(this.viewRaf);
    this.viewRaf = 0;
    this.cleanup.forEach((fn) => fn());
    if (this.ready) this.app.destroy(true, { children: true });
  }

  // ------------------------------------------------------------------ nodes

  private createNode(p: Person) {
    const box = new Container();
    box.position.set(p.x, p.y);
    box.eventMode = "static";
    box.cursor = "grab";
    box.hitArea = new Circle(0, 0, NODE_R + 6);

    const ring = new Graphics();
    box.addChild(ring);

    const disc = new Graphics().circle(0, 0, NODE_R - 4).fill(COLORS.disc);
    box.addChild(disc);

    const mask = new Graphics().circle(0, 0, NODE_R - 4).fill(0xffffff);
    const art = new Container();
    art.mask = mask;
    art.addChild(
      new Graphics()
        .circle(0, -7, 8)
        .fill({ color: COLORS.silhouette, alpha: 0.65 })
        .ellipse(0, 17, 17, 11)
        .fill({ color: COLORS.silhouette, alpha: 0.65 }),
    );
    box.addChild(art, mask);

    if (p.avatarUrl) {
      Assets.load(p.avatarUrl)
        .then((tex) => {
          if (this.destroyed || box.destroyed) return;
          const s = new Sprite(tex);
          const d = (NODE_R - 4) * 2;
          s.anchor.set(0.5);
          s.scale.set(d / Math.min(tex.width, tex.height));
          art.removeChildren().forEach((c) => c.destroy());
          art.addChild(s);
        })
        .catch(() => {
          /* keep silhouette */
        });
    }

    const name = new Text({
      text: p.name,
      style: { fontFamily: FONT, fontSize: 12, fill: COLORS.name, align: "center" },
      resolution: 2,
    });
    name.anchor.set(0.5, 0);
    name.y = NODE_R + 8;
    box.addChild(name);

    if (p.isMe) {
      const you = new Text({
        text: "YOU",
        style: { fontFamily: FONT, fontSize: 9, fill: 0xe7c98f, align: "center", letterSpacing: 1 },
        resolution: 2,
      });
      you.anchor.set(0.5, 0);
      you.y = NODE_R + 25;
      box.addChild(you);
    }

    box.on("pointerover", (e) => {
      box.scale.set(1.06);
      this.app.canvas.style.cursor = "pointer";
      this.handlers.onHover?.(p.id, e.global.x, e.global.y);
    });
    box.on("pointermove", (e) => {
      this.handlers.onHover?.(p.id, e.global.x, e.global.y);
    });
    box.on("pointerout", () => {
      box.scale.set(1);
      if (!this.drag) this.app.canvas.style.cursor = "grab";
      this.handlers.onHover?.(null, 0, 0);
    });
    box.on("pointerdown", (e) => {
      e.stopPropagation();
      const w = this.world.toLocal(e.global);
      this.tweensX.delete(p.id);
      this.tweensY.delete(p.id);
      this.drag = {
        id: p.id,
        dx: box.x - w.x,
        dy: box.y - w.y,
        sx: e.global.x,
        sy: e.global.y,
        moved: false,
        left: [],
        right: [],
        minX: 0,
        maxX: 0,
      };
      box.cursor = "grabbing";
      box.zIndex = 10;
      this.world.sortableChildren = true;
    });

    this.world.addChild(box);
    const view: NodeView = { person: p, box, ring, baseX: p.x, homeY: p.y, tx: p.x };
    this.views.set(p.id, view);
    this.paintRing(view);
  }

  private createAddHandle(p: Person) {
    const line = new Graphics();
    this.world.addChild(line);

    const box = new Container();
    box.eventMode = "static";
    box.cursor = "pointer";
    box.hitArea = new Circle(0, 0, 12);

    const ring = new Graphics()
      .circle(0, 0, 10)
      .stroke({ color: COLORS.ringLiving, width: 1, alpha: 0.55 });
    box.addChild(ring);

    const plus = new Text({
      text: "+",
      style: { fontFamily: FONT, fontSize: 12, fill: 0xd0c4c8, align: "center" },
      resolution: 2,
    });
    // alpha is a display-object property, not a TextStyle property.
    plus.alpha = 0.72;
    plus.anchor.set(0.5);
    box.addChild(plus);

    box.on("pointerover", () => {
      ring.clear().circle(0, 0, 11).fill({ color: 0x7b294d, alpha: 0.55 }).stroke({ color: COLORS.ringLiving, width: 1.25, alpha: 0.75 });
      this.app.canvas.style.cursor = "pointer";
    });
    box.on("pointerout", () => {
      ring.clear().circle(0, 0, 10).stroke({ color: COLORS.ringLiving, width: 1, alpha: 0.55 });
      this.app.canvas.style.cursor = "grab";
    });
    box.on("pointerdown", (event) => {
      event.stopPropagation();
      this.handlers.onAddPerson?.(p.id);
    });

    this.world.addChild(box);
    this.addHandles.set(p.id, { box, line });
  }

  private drawAddHandles() {
    for (const [personId, handle] of this.addHandles) {
      const view = this.views.get(personId);
      if (!view) continue;
      handle.box.x = view.box.x;
      handle.box.y = view.box.y + NODE_R + 42;
      handle.box.visible = this.isShown(personId);
      handle.line.clear();
      if (!handle.box.visible) continue;
      handle.line
        .moveTo(view.box.x, view.box.y + NODE_R)
        .lineTo(handle.box.x, handle.box.y - 10)
        .stroke({ color: COLORS.ringLiving, width: 1, alpha: 0.45 });
    }
  }

  private paintRing(v: NodeView) {
    const selected = this.selected === v.person.id;
    const color = v.person.isMe
      ? COLORS.ringMe
      : v.person.deceased
        ? COLORS.ringDeceased
        : COLORS.ringLiving;
    v.ring.clear();
    v.ring
      .circle(0, 0, NODE_R + 3)
      .stroke({ color: COLORS.ringGlow, width: selected ? 12 : 9, alpha: selected ? 0.18 : 0.12 });
    v.ring
      .circle(0, 0, NODE_R + 2)
      .stroke({ color: COLORS.ringGlow, width: selected ? 6 : 4, alpha: selected ? 0.2 : 0.14 });
    v.ring
      .circle(0, 0, NODE_R)
      .stroke({ color, width: selected ? 1.5 : 1, alpha: selected ? 0.9 : 0.6 });
    if (selected || v.person.isMe) {
      v.ring
        .circle(0, 0, NODE_R + 5)
        .stroke({ color, width: 0.75, alpha: selected ? 0.4 : 0.2 });
    }
  }

  /** Deselect (used when the profile panel is closed from React). */
  clearSelection() {
    if (this.selected) this.select(null);
  }

  private select(id: string | null) {
    const prev = this.selected;
    this.selected = id;
    if (prev) this.paintRing(this.views.get(prev)!);
    if (id) this.paintRing(this.views.get(id)!);
    this.handlers.onSelect?.(id);
    this.notifyView(); // the minimap highlights the selected person
  }

  // ------------------------------------------------------- lane dragging

  private reduceMotion() {
    return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  }

  private syncPerson(v: NodeView) {
    v.person.x = v.box.x;
    v.person.y = v.box.y;
  }

  private animateX(id: string, to: number, dur: number) {
    const v = this.views.get(id);
    if (!v) return;
    if (this.reduceMotion() || dur <= 0 || Math.abs(v.box.x - to) < 0.01) {
      this.tweensX.delete(id);
      v.box.x = to;
      this.syncPerson(v);
      return;
    }
    this.tweensX.set(id, { from: v.box.x, to, start: performance.now(), dur });
  }

  private animateY(id: string, to: number, dur: number) {
    const v = this.views.get(id);
    if (!v) return;
    if (this.reduceMotion() || dur <= 0 || Math.abs(v.box.y - to) < 0.01) {
      this.tweensY.delete(id);
      v.box.y = to;
      this.syncPerson(v);
      this.drawEdges();
      return;
    }
    this.tweensY.set(id, { from: v.box.y, to, start: performance.now(), dur });
  }

  /** Runs every frame; moves animated nodes and redraws edges so lines stay attached. */
  private tick = () => {
    if (!this.tweensX.size && !this.tweensY.size) return;
    const now = performance.now();
    const step = (map: Map<string, Tween>, axis: "x" | "y") => {
      for (const [id, t] of map) {
        const v = this.views.get(id);
        if (!v || v.box.destroyed) {
          map.delete(id);
          continue;
        }
        const k = Math.min(1, (now - t.start) / t.dur);
        v.box[axis] = t.from + (t.to - t.from) * easeOut(k);
        if (k >= 1) {
          v.box[axis] = t.to;
          map.delete(id);
        }
        this.syncPerson(v);
      }
    };
    step(this.tweensX, "x");
    step(this.tweensY, "y");
    this.drawEdges();
  };

  /** Freeze the row edges and the left/right neighbours for this drag. */
  private beginDrag(d: DragState) {
    const v = this.views.get(d.id)!;
    let min = Infinity;
    let max = -Infinity;
    for (const o of this.views.values()) {
      min = Math.min(min, o.tx);
      max = Math.max(max, o.tx);
    }
    d.minX = min - EDGE_PAD;
    d.maxX = max + EDGE_PAD;

    const row = [...this.views.values()]
      .filter((o) => o !== v && o.person.gen === v.person.gen && this.isShown(o.person.id))
      .sort((a, b) => a.tx - b.tx || a.person.id.localeCompare(b.person.id));
    d.left = row.filter((o) => o.tx < v.tx || (o.tx === v.tx && o.person.id < v.person.id)).reverse().map((o) => o.person.id);
    d.right = row.filter((o) => !d.left.includes(o.person.id)).map((o) => o.person.id);
  }

  /**
   * Where the dragged person ends up for a desired x, and where each pushed
   * neighbour must go. Pushes chain; if the chain hits a row edge the dragged
   * person stops.
   */
  private resolveDrag(d: DragState, desired: number) {
    let x = clamp(desired, d.minX, d.maxX);

    const chain = (ids: string[], dir: 1 | -1) => {
      const out: Array<[string, number]> = [];
      let need = x + dir * MIN_GAP;
      for (const id of ids) {
        const cur = this.views.get(id)!.tx;
        if (dir * (cur - need) >= 0) break; // already far enough, chain ends
        out.push([id, need]);
        need += dir * MIN_GAP;
      }
      return out;
    };

    for (let i = 0; i < 3; i++) {
      const r = chain(d.right, 1);
      if (r.length) x -= Math.max(0, r[r.length - 1][1] - d.maxX);
      const l = chain(d.left, -1);
      if (l.length) x += Math.max(0, d.minX - l[l.length - 1][1]);
    }
    x = clamp(x, d.minX, d.maxX);

    return { x, pushed: [...chain(d.right, 1), ...chain(d.left, -1)] };
  }

  private moveDrag(gx: number, gy: number) {
    const d = this.drag!;
    if (!d.moved) {
      if (Math.hypot(gx - d.sx, gy - d.sy) < 4) return;
      d.moved = true;
      this.beginDrag(d);
    }
    const w = this.world.toLocal({ x: gx, y: gy });
    const v = this.views.get(d.id)!;

    // vertical: only a small, damped wobble around the row
    const wobble = clamp((w.y + d.dy - v.homeY) * WOBBLE_DAMP, -WOBBLE_MAX, WOBBLE_MAX);
    v.box.y = v.homeY + wobble;

    // horizontal: free, but pushes neighbours and stops at the row edges
    const { x, pushed } = this.resolveDrag(d, w.x + d.dx);
    v.box.x = x;
    v.tx = x;
    for (const [id, to] of pushed) {
      const n = this.views.get(id)!;
      if (Math.abs(n.tx - to) < 0.01) continue;
      n.tx = to;
      this.animateX(id, to, PUSH_MS);
    }
    this.syncPerson(v);
    this.drawEdges();
  }

  // --------------------------------------------------- saved positions

  /** { [personId]: x offset from the computed layout } for everyone who moved. */
  private currentOffsets() {
    const out: Record<string, number> = {};
    for (const v of this.views.values()) {
      const off = v.tx - v.baseX;
      if (Math.abs(off) > 0.5) out[v.person.id] = Math.round(off * 100) / 100;
    }
    return out;
  }

  private saveOffsets() {
    this.handlers.onOffsetsChange?.(this.currentOffsets());
  }

  private applySavedOffsets() {
    const saved = this.savedOffsets;
    if (!saved) return;
    let stale = false;
    let applied = false;
    for (const [id, off] of Object.entries(saved)) {
      const v = this.views.get(id);
      if (!v) {
        stale = true; // person no longer exists
        continue;
      }
      if (typeof off !== "number" || !Number.isFinite(off)) continue;
      v.tx = v.baseX + off;
      v.box.x = v.tx;
      this.syncPerson(v);
      applied = true;
    }
    if (!applied && !stale) return;

    // one no-overlap pass per row, in case the new layout collides with saved offsets
    let changed = stale;
    const rows = new Map<number, NodeView[]>();
    for (const v of this.views.values()) {
      (rows.get(v.person.gen) ?? rows.set(v.person.gen, []).get(v.person.gen)!).push(v);
    }
    for (const row of rows.values()) {
      row.sort((a, b) => a.tx - b.tx || a.person.id.localeCompare(b.person.id));
      for (let i = 1; i < row.length; i++) {
        const min = row[i - 1].tx + MIN_GAP;
        if (row[i].tx < min) {
          row[i].tx = min;
          row[i].box.x = min;
          this.syncPerson(row[i]);
          changed = true;
        }
      }
    }
    if (changed) this.saveOffsets();
  }

  /** Clear every offset and glide everyone back to the computed layout. */
  resetLayout() {
    this.drag = null;
    for (const v of this.views.values()) {
      v.tx = v.baseX;
      this.animateX(v.person.id, v.baseX, RESET_MS);
      this.animateY(v.person.id, v.homeY, RESET_MS);
    }
    this.drawEdges();
    this.handlers.onOffsetsChange?.({});
  }

  // ------------------------------------------------------------------ edges

  private isShown(id: string) {
    return !this.visible || this.visible.has(id);
  }

  private drawEdges() {
    this.solid.clear();
    this.dotted.clear();
    const R = NODE_R;

    for (const [, t] of this.edgeLabels) t.visible = false;

    for (const e of this.model.edges) {
      if (!this.isShown(e.from) || !this.isShown(e.to)) continue;
      const a = this.views.get(e.from)?.person;
      const b = this.views.get(e.to)?.person;
      if (!a || !b) continue;

      if (e.kind === "partner") this.dottedLine(a, b);
      else if (e.kind === "other") {
        this.dottedLine(a, b);
        if (e.label) this.placeEdgeLabel(e, a, b);
      }
      else if (e.kind !== "blood") this.curve(e, a, b, R);
    }

    this.drawMergedBloodBranches(R);

    this.drawAddHandles();
    this.solid.stroke({ color: COLORS.blood, width: 1.5, alpha: 0.65 });
    this.dotted.stroke({ color: COLORS.partner, width: 1.3, alpha: 0.6 });
    // drawEdges runs whenever a person moves (drag, tween, reset), so the minimap follows too
    this.notifyView();
  }

  private drawMergedBloodBranches(R: number) {
    const parentsByChild = new Map<string, Person[]>();

    for (const edge of this.model.edges) {
      if (edge.kind !== "blood") continue;
      if (!this.isShown(edge.from) || !this.isShown(edge.to)) continue;
      const parent = this.views.get(edge.from)?.person;
      const child = this.views.get(edge.to)?.person;
      if (!parent || !child) continue;
      const parents = parentsByChild.get(child.id) ?? [];
      if (!parents.some((person) => person.id === parent.id)) parents.push(parent);
      parentsByChild.set(child.id, parents);
    }

    const groups = new Map<string, { parents: Person[]; children: Person[] }>();
    for (const [childId, parents] of parentsByChild) {
      const child = this.views.get(childId)?.person;
      if (!child) continue;
      const key = parents.map((parent) => parent.id).sort().join("|");
      const group = groups.get(key) ?? { parents, children: [] };
      if (!group.children.some((person) => person.id === child.id)) group.children.push(child);
      groups.set(key, group);
    }

    /** Use the resting row for branch curves so they do not wobble while a node moves. */
    const home = (p: Person) => this.views.get(p.id)?.homeY ?? p.y;

    for (const { parents, children } of groups.values()) {
      children.sort((a, b) => a.x - b.x);
      parents.sort((a, b) => a.x - b.x);

      if (parents.length === 1 && children.length === 1) {
        const parent = parents[0];
        const child = children[0];
        this.curve({ id: "", from: parent.id, to: child.id, kind: "blood", label: "Parent" }, parent, child, R);
        continue;
      }

      const parentXs = parents.map((parent) => parent.x);
      const parentBottom = Math.max(...parents.map((p) => home(p) + R));
      const childTop = Math.min(...children.map((c) => home(c) - R));
      const mergeX = parents.length === 1
        ? parents[0].x
        : parentXs.reduce((sum, x) => sum + x, 0) / parentXs.length;
      const mergeY = parentBottom + 26;
      const splitY = childTop - 28;

      for (const parent of parents) {
        this.curvePath(parent.x, parent.y + R, mergeX, mergeY);
      }

      this.curvePath(mergeX, mergeY, mergeX, splitY);

      for (const child of children) {
        this.curvePath(mergeX, splitY, child.x, child.y - R);
      }
    }
  }

  private curvePath(x1: number, y1: number, x2: number, y2: number) {
    const middleY = (y1 + y2) / 2;
    const height = y2 - y1;
    if (Math.abs(x2 - x1) < 1) {
      const bendX = x1 + Math.min(18, Math.abs(height) * 0.08);
      this.solid
        .moveTo(x1, y1)
        .bezierCurveTo(x1, y1 + height / 3, bendX, middleY - height / 6, bendX, middleY)
        .bezierCurveTo(bendX, middleY + height / 6, x2, y2 - height / 3, x2, y2);
      return;
    }

    this.solid
      .moveTo(x1, y1)
      .bezierCurveTo(x1, middleY, x2, middleY, x2, y2);
  }

  private curve(e: Edge, a: Person, b: Person, R: number) {
    // parent (a) above child (b): leave from the bottom, arrive at the top
    const [top, bottom] = a.y <= b.y ? [a, b] : [b, a];
    const x1 = top.x;
    const y1 = top.y + R;
    const x2 = bottom.x;
    const y2 = bottom.y - R;
    if (e.kind === "sibling" || Math.abs(a.y - b.y) < 1) {
      // same row: gentle arc above
      this.solid.moveTo(a.x, a.y - R).quadraticCurveTo((a.x + b.x) / 2, a.y - R - 40, b.x, b.y - R);
      return;
    }
    this.curvePath(x1, y1, x2, y2);
  }

  private placeEdgeLabel(e: Edge, a: Person, b: Person) {
    let t = this.edgeLabels.get(e.id);
    const text = e.label ?? "";

    if (!t) {
      t = new Text({
        text,
        style: { fontFamily: FONT, fontSize: 10, fill: 0xcbbbc1, align: "center" },
        resolution: 2,
      });
      t.anchor.set(0.5, 1);
      this.labelLayer.addChild(t);
      this.edgeLabels.set(e.id, t);
    } else {
      t.text = text;
    }
    const horizontal = e.kind === "sibling" || Math.abs(a.y - b.y) < 1;
    if (horizontal) {
      t.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 - 8);
      t.rotation = 0;
    } else {
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      t.position.set(mx - 9, my - 7);
      t.rotation = Math.atan2(dy, dx) * 0.18;
    }
  }

  private dottedLine(a: Person, b: Person) {
    const [l, r] = a.x <= b.x ? [a, b] : [b, a];
    const ang = Math.atan2(r.y - l.y, r.x - l.x);
    const x1 = l.x + Math.cos(ang) * (NODE_R + 4);
    const y1 = l.y + Math.sin(ang) * (NODE_R + 4);
    const x2 = r.x - Math.cos(ang) * (NODE_R + 4);
    const y2 = r.y - Math.sin(ang) * (NODE_R + 4);
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len <= 0) return;
    const steps = Math.max(1, Math.floor(len / 9));
    for (let i = 0; i < steps; i++) {
      const t1 = i / steps;
      const t2 = Math.min(t1 + 0.45 / steps, 1);
      this.dotted.moveTo(x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1);
      this.dotted.lineTo(x1 + (x2 - x1) * t2, y1 + (y2 - y1) * t2);
    }
  }

  // ----------------------------------------------------------------- gutter

  private buildGutter() {
    const gens = [...new Set(this.model.people.map((p) => p.gen))];
    for (const g of gens) {
      const t = new Text({
        text: generationLabel(g - this.model.meGen, this.model.hasVisibleMe),
        style: { fontFamily: FONT, fontSize: 11, fill: COLORS.gutter, letterSpacing: 3 },
        resolution: 2,
      });
      t.alpha = 0.55;
      t.anchor.set(0, 0.5);
      t.x = 28;
      this.gutter.addChild(t);
      this.gutterLabels.set(g, t);
    }
  }

  private rowY(gen: number) {
    const p = this.model.people.find((q) => q.gen === gen && this.isShown(q.id));
    return p ? this.views.get(p.id)!.homeY : null;
  }

  private syncGutter() {
    for (const [gen, label] of this.gutterLabels) {
      const y = this.rowY(gen);
      label.visible = y !== null;
      if (y !== null) label.y = this.world.y + y * this.world.scale.x;
    }
  }

  // ------------------------------------------------------------- viewport

  private bounds() {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const v of this.views.values()) {
      if (!this.isShown(v.person.id)) continue;
      minX = Math.min(minX, v.box.x);
      maxX = Math.max(maxX, v.box.x);
      minY = Math.min(minY, v.box.y);
      maxY = Math.max(maxY, v.box.y);
    }
    if (minX === Infinity) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
    return { minX: minX - NODE_R, maxX: maxX + NODE_R, minY: minY - NODE_R, maxY: maxY + NODE_R + 40 };
  }

  /** The canvas can be dragged, but never so far that the tree leaves the screen. */
  private clampPan() {
    const s = this.world.scale.x;
    const b = this.bounds();
    const W = this.app.screen.width;
    const H = this.app.screen.height;
    const m = Math.min(W, H) * PAN_MARGIN_RATIO;
    this.world.x = Math.min(Math.max(this.world.x, m - b.maxX * s), W - m - b.minX * s);
    this.world.y = Math.min(Math.max(this.world.y, m - b.maxY * s), H - m - b.minY * s);
  }

  private zoomAt(factor: number, px: number, py: number) {
    const old = this.world.scale.x;
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, old * factor));
    const wx = (px - this.world.x) / old;
    const wy = (py - this.world.y) / old;
    this.world.scale.set(next);
    this.world.x = px - wx * next;
    this.world.y = py - wy * next;
    this.clampPan();
    this.syncGutter();
    this.notifyView();
  }

  zoomBy(factor: number) {
    this.zoomAt(factor, this.app.screen.width / 2, this.app.screen.height / 2);
  }

  fit() {
    const b = this.bounds();
    const W = this.app.screen.width;
    const H = this.app.screen.height;
    const padX = 140;
    const padY = 130;
    const bw = Math.max(b.maxX - b.minX, 1);
    const bh = Math.max(b.maxY - b.minY, 1);
    const s = Math.min(1.1, Math.max(MIN_ZOOM, Math.min((W - padX * 2) / bw, (H - padY * 2) / bh)));
    this.world.scale.set(s);
    this.world.x = W / 2 - ((b.minX + b.maxX) / 2) * s;
    this.world.y = H / 2 - ((b.minY + b.maxY) / 2) * s;
    this.clampPan();
    this.syncGutter();
    this.notifyView();
  }

  /** Centre the canvas on one person and select them. Falls back to fit(). */
  focusNode(id: string | null | undefined) {
    const v = id ? this.views.get(id) : null;
    if (!v) return this.fit();
    this.world.scale.set(1);
    this.world.x = this.app.screen.width / 2 - v.box.x;
    this.world.y = this.app.screen.height / 2 - v.box.y;
    this.clampPan();
    this.syncGutter();
    this.notifyView();
    this.select(v.person.id);
  }

  getNodeAtClientPoint(clientX: number, clientY: number): string | null {
    if (!this.ready) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    const local = this.world.toLocal({
      x: (clientX - rect.left) * (this.app.screen.width / rect.width),
      y: (clientY - rect.top) * (this.app.screen.height / rect.height),
    });
    const radius = NODE_R + 14;
    let nearest: { id: string; distance: number } | null = null;
    for (const [id, view] of this.views) {
      if (!this.isShown(id)) continue;
      const distance = Math.hypot(view.box.x - local.x, view.box.y - local.y);
      if (distance <= radius && (!nearest || distance < nearest.distance)) {
        nearest = { id, distance };
      }
    }
    return nearest?.id ?? null;
  }

  /**
   * Centre the camera on a world point, keeping the current zoom (used by the minimap).
   * Goes through clampPan() so the tree can never be dragged out of view this way either.
   */
  panToWorld(wx: number, wy: number) {
    if (!this.ready) return;
    const c = cameraCenteredOn(wx, wy, this.world.scale.x, this.app.screen.width, this.app.screen.height);
    this.world.x = c.x;
    this.world.y = c.y;
    this.clampPan();
    this.syncGutter();
    this.notifyView();
  }

  // ------------------------------------------------------------- minimap

  /**
   * A light copy of what the minimap draws: people, edge segments, the tree's bounds and the
   * visible area in world space. The viewport comes straight from the real camera
   * (world.x / world.y / world.scale) and the real canvas size (app.screen).
   */
  getMinimapSnapshot(): MinimapSnapshot {
    const b = this.bounds();
    const nodes: MinimapSnapshot["nodes"] = [];
    for (const v of this.views.values()) {
      if (!this.isShown(v.person.id)) continue;
      nodes.push({
        id: v.person.id,
        x: v.box.x,
        y: v.box.y,
        isMe: v.person.isMe,
        deceased: v.person.deceased,
        selected: this.selected === v.person.id,
      });
    }
    const lines: MinimapSnapshot["lines"] = [];
    for (const e of this.model.edges) {
      if (!this.isShown(e.from) || !this.isShown(e.to)) continue;
      const a = this.views.get(e.from)?.box;
      const c = this.views.get(e.to)?.box;
      if (!a || !c) continue;
      lines.push({ x1: a.x, y1: a.y, x2: c.x, y2: c.y, dotted: e.kind === "partner" || e.kind === "other" });
    }
    return {
      nodes,
      lines,
      bounds: { x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY },
      viewport: viewportRect(
        { x: this.world.x, y: this.world.y, scale: this.world.scale.x },
        this.app.screen.width,
        this.app.screen.height,
      ),
    };
  }

  /** Coalesces any number of changes in a frame into one onViewChange call. */
  private notifyView() {
    if (!this.handlers.onViewChange || this.viewRaf || this.destroyed) return;
    this.viewRaf = requestAnimationFrame(() => {
      this.viewRaf = 0;
      if (this.destroyed || !this.ready) return;
      this.handlers.onViewChange?.(this.getMinimapSnapshot());
    });
  }

  focusMe() {
    this.focusNode(this.model.meId);
  }

  setVisible(ids: Set<string> | null) {
    this.visible = ids;
    for (const v of this.views.values()) v.box.visible = this.isShown(v.person.id);
    if (this.selected && !this.isShown(this.selected)) this.select(null);
    this.drawEdges();
    this.fit();
  }
}