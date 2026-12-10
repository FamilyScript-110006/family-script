/**
 * Pure geometry for the tree minimap. No Pixi / DOM imports so it can be unit tested.
 *
 * Coordinate spaces
 *  - world:  where people live (Person.x / Person.y)
 *  - screen: CSS pixels inside the Pixi canvas (what the user sees)
 *  - map:    CSS pixels inside the minimap's drawing area
 */

export type Rect = { x: number; y: number; w: number; h: number };

export type MinimapNode = {
  id: string;
  x: number;
  y: number;
  isMe: boolean;
  deceased: boolean;
  selected: boolean;
};

export type MinimapLine = { x1: number; y1: number; x2: number; y2: number; dotted: boolean };

/** Everything the minimap needs, produced by TreeEngine.getMinimapSnapshot(). */
export type MinimapSnapshot = {
  nodes: MinimapNode[];
  lines: MinimapLine[];
  /** world-space bounds of the people currently shown */
  bounds: Rect;
  /** the part of the world visible in the canvas right now, in world space */
  viewport: Rect;
};

/** The camera is the Pixi `world` container: position + uniform scale. */
export type Camera = { x: number; y: number; scale: number };

/**
 * Inverse of the world->screen transform `screen = world * scale + position`
 * applied to the screen rectangle [0, W] x [0, H].
 */
export function viewportRect(cam: Camera, screenW: number, screenH: number): Rect {
  const s = cam.scale || 1;
  return { x: -cam.x / s, y: -cam.y / s, w: screenW / s, h: screenH / s };
}

/** The camera position that puts world point (wx, wy) in the middle of the screen. */
export function cameraCenteredOn(
  wx: number,
  wy: number,
  scale: number,
  screenW: number,
  screenH: number,
): { x: number; y: number } {
  return { x: screenW / 2 - wx * scale, y: screenH / 2 - wy * scale };
}

export type MapFrame = {
  /** map px per world unit (uniform, so the tree is never stretched) */
  k: number;
  /** mapX = worldX * k + ox,  mapY = worldY * k + oy */
  ox: number;
  oy: number;
};

/**
 * Fit `bounds` (plus a margin) inside a boxW x boxH drawing area, centred.
 * The frame depends only on the tree, never on the camera, so the tree stays
 * still in the minimap while the viewport rectangle moves over it.
 */
export function mapFrame(bounds: Rect, boxW: number, boxH: number): MapFrame {
  const padX = bounds.w * 0.06 + 24;
  const padY = bounds.h * 0.06 + 24;
  const ext: Rect = {
    x: bounds.x - padX,
    y: bounds.y - padY,
    w: Math.max(bounds.w + padX * 2, 1),
    h: Math.max(bounds.h + padY * 2, 1),
  };
  const k = Math.min(boxW / ext.w, boxH / ext.h);
  return {
    k,
    ox: (boxW - ext.w * k) / 2 - ext.x * k,
    oy: (boxH - ext.h * k) / 2 - ext.y * k,
  };
}

export const worldToMap = (f: MapFrame, wx: number, wy: number) => ({
  x: wx * f.k + f.ox,
  y: wy * f.k + f.oy,
});

export const mapToWorld = (f: MapFrame, mx: number, my: number) => ({
  x: (mx - f.ox) / f.k,
  y: (my - f.oy) / f.k,
});

export const rectCentre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export const rectContains = (r: Rect, x: number, y: number) =>
  x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
