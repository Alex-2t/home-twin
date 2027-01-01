// The plan drawing: dotted background, plan photo (underlay), rooms, walls in section with openings, windows, doors, furniture, lights.
// Colors come from the theme (CSS variables) so the plan matches the light and dark look. Handles of the selection are drawn by the mode.
import {isStairs, stairwell} from '../core/plan-scene.ts';
import {fmtArea} from './ui.ts';
import {SQUARE_FOOT, units} from './units.ts';
import {
  hasStoreys,
  shownStorey,
  storeyBelow,
  storeyFurniture,
  storeyNext,
  storeyRooms,
} from '../core/storeys.ts';
import {t, num} from '../i18n/i18n.ts';
import {
  WALL,
  area,
  ceilingOf,
  joinGrown,
  labelPoint,
  openingCoords,
  openingOut,
  pointIn,
} from '../core/geometry.ts';
import {outline, footRects, isRound, blockedDoorZones} from '../core/layout.ts';
import {isRun, runGeo} from '../core/runs.ts';
import {stairLines} from '../core/stairs.ts';
import {zOf, nameOf} from '../core/catalog.ts';
import {byId} from '../core/catalog.ts';
import {floorStrips, openBorders} from '../core/open-plan.ts';
import {OPENING, swingOf, wallInfo, zoneParts} from '../core/plan.ts';
import {GARAGE_DOOR, garageDoorShape, isGarageDoor, liftsOut, openReach} from '../core/garage-door.ts';
import {formFor, lineForm, isFurnStrip} from '../core/fixtures.ts';
import type {RunSide} from '../core/runs.ts';
import type {FurnitureItem, Outline, Plan, PlanLight, Point, Segment, Vector} from '../core/types.ts';
import type {PlanView2d} from './view2d.ts';
import type {Editor, PathStep} from './editor-types.ts';

const VARS = [
  'cv',
  'dot',
  'room',
  'room-line',
  'wall',
  'furn',
  'furn-line',
  'win',
  'door',
  'lamp',
  'glow',
  'label',
  'label2',
  'acc',
  'acc2',
  'bad',
  'warn',
  'guide',
] as const;

/** The theme's colours for the plan (the CSS variables in VARS: the first dash becomes an underscore), and whether it is dark. */
export interface Palette {
  cv: string;
  dot: string;
  room: string;
  room_line: string;
  wall: string;
  furn: string;
  furn_line: string;
  win: string;
  door: string;
  lamp: string;
  glow: string;
  label: string;
  label2: string;
  acc: string;
  acc2: string;
  bad: string;
  warn: string;
  guide: string;
  dark: boolean;
}

/** A side of a built-in run (runs.ts runGeo) that has a front: the front's ends, and the outward normal. */
type FrontSide = RunSide & {front: Segment; n: Vector};

/** An item's name drawn as a badge over it, last of all (furnName). */
interface NamePill {
  text: string;
  X: number;
  Y: number;
  tw: number;
}

const LABEL_AT = new Map<string, Point>(); // room shape → label position
// the room label position — the roomiest spot inside, away from walls and shafts (labelPoint); computed once per shape
export function labelAt(plan: Pick<Plan, 'rooms'>, poly: Outline): Point {
  const near = plan.rooms
    .filter(r => r.solid && r.polygon !== poly)
    .map(r => r.polygon)
    .filter(h => h.some(q => pointIn(q, poly)) || poly.some(q => pointIn(q, h)));
  const key = JSON.stringify([poly, near]);
  let s = LABEL_AT.get(key);
  if (!s) {
    if (LABEL_AT.size > 500) LABEL_AT.clear();
    s = labelPoint(poly, near);
    LABEL_AT.set(key, s);
  }
  return s;
}
// empty until readPalette fills it, before the first drawing
export const pal = {} as Palette;
export const FONT =
  'Inter, -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif';
export function readPalette(): void {
  const s = getComputedStyle(document.documentElement);
  // the variable's name with its first dash as an underscore is a Palette key
  for (const k of VARS)
    pal[k.replace('-', '_') as Exclude<keyof Palette, 'dark'>] = s.getPropertyValue('--' + k).trim();
  pal.dark = document.documentElement.dataset.theme === 'dark';
}
export const alpha = (hex: string, a: number): string => {
  const h = hex.replace('#', '');
  if (h.length < 6) return hex;
  const n = parseInt(h.slice(0, 6), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

export const outward = openingOut; // outward from the opening's room (geometry.ts)

/** An edge of a floor's room outline, on the floor's outside or inside it. */
interface FloorEdge {
  a: Point;
  b: Point;
  outer: boolean;
}
/** The edges worked out for a floor, by its list of rooms. */
const floorEdgesOf = new WeakMap<Plan['rooms'], FloorEdge[]>();

/** How far round its rooms a floor's outside is looked for: wider than half the widest gap a wall leaves between two rooms. */
const FLOOR_REACH = 0.15;

/**
 * A floor's room outlines as separate edges, each marked as on the floor's outside or inside it. An edge two rooms share is
 * one edge: drawn dashed twice, from either room, the dashes fell into each other's gaps and the wall came out solid. An edge
 * is outside when it lies on the rooms joined together across their walls (the rooms grown by FLOOR_REACH and joined: its
 * outline stands FLOOR_REACH off an outside edge).
 */
function floorEdges(rooms: Plan['rooms']): FloorEdge[] {
  // the floor under the one shown is not edited while it is drawn there: worked out once per list of its rooms
  const known = floorEdgesOf.get(rooms);
  if (known) return known;
  const drawn = rooms.filter(room => !room.solid && room.polygon.length >= 3);
  if (!drawn.length) return [];
  const joined = joinGrown(
    drawn.map(room => room.polygon),
    FLOOR_REACH,
  );
  const outside = joined.map(piece => piece[0]);
  const fromOutside = (point: Point): number =>
    Math.min(
      ...outside.flatMap(ring =>
        ring.slice(1).map((end, i) => {
          const start = ring[i];
          const dx = end[0] - start[0];
          const dy = end[1] - start[1];
          const length = dx * dx + dy * dy || 1;
          const along = Math.max(
            0,
            Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / length),
          );
          return Math.hypot(point[0] - start[0] - along * dx, point[1] - start[1] - along * dy);
        }),
      ),
    );
  const key = (p: Point): string => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
  const edges = new Map<string, FloorEdge>();
  for (const room of drawn) {
    room.polygon.forEach((a, i) => {
      const b = room.polygon[(i + 1) % room.polygon.length];
      const id = [key(a), key(b)].sort().join(' ');
      if (edges.has(id)) return;
      const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      edges.set(id, {a, b, outer: Math.abs(fromOutside(middle) - FLOOR_REACH) < 0.05});
    });
  }
  const found = [...edges.values()];
  floorEdgesOf.set(rooms, found);
  return found;
}

/**
 * The floor the one shown is drawn over (D-145): the floor right under it, or for a basement the one over it, faint under
 * this one: its rooms a shade lighter than the canvas, its outside dashed, the walls inside it fainter. Nothing for a home
 * of one floor.
 */
function drawFloorBelow(ed: Editor): void {
  const below = storeyNext(ed.plan, shownStorey(ed.plan).id);
  if (!below) return;
  const {v} = ed;
  const {ctx} = v;
  const rooms = storeyRooms(ed.plan, below.id);
  const edges = floorEdges(rooms);
  ctx.save();
  ctx.fillStyle = alpha(pal.label2, 0.035);
  for (const room of rooms) {
    if (room.solid) continue;
    v.path(room.polygon);
    ctx.fill();
  }
  ctx.setLineDash([6, 5]);
  for (const outer of [false, true]) {
    ctx.beginPath();
    for (const edge of edges) {
      if (edge.outer !== outer) continue;
      ctx.moveTo(...v.S(edge.a));
      ctx.lineTo(...v.S(edge.b));
    }
    ctx.lineWidth = outer ? 1.4 : 1;
    ctx.strokeStyle = alpha(pal.label2, outer ? 0.7 : 0.3);
    ctx.stroke();
  }
  ctx.restore();
}

/** The panels that float over the plan (app.ts places them): the name of the floor below keeps clear of them. */
const FLOATING_PANELS = '#side, #brand, #modes, #topr, #storeys, #dock, #banner, #pill, .pane.pip';

/**
 * The name of the floor drawn dashed under the one shown (D-145), small, just outside a corner of its outline: what the dashed
 * lines are is said where they are. Of its four corners the first whose label stays clear of the floor shown and on the
 * screen (top left, top right, bottom left, bottom right); none where no corner is (the floor shown covers it). Drawn over
 * everything else on the canvas's own colour. Nothing for a home of one floor.
 */
function drawFloorBelowName(ed: Editor): void {
  const below = storeyNext(ed.plan, shownStorey(ed.plan).id);
  if (!below) return;
  const {v} = ed;
  const {ctx} = v;
  const screenBox = (
    rooms: Plan['rooms'],
    grow: number,
  ): {x0: number; y0: number; x1: number; y1: number} | null => {
    const points = rooms.filter(room => !room.solid).flatMap(room => room.polygon);
    if (!points.length) return null;
    const screen = points.map(point => v.S(point));
    const xs = screen.map(point => point[0]);
    const ys = screen.map(point => point[1]);
    return {
      x0: Math.min(...xs) - grow,
      y0: Math.min(...ys) - grow,
      x1: Math.max(...xs) + grow,
      y1: Math.max(...ys) + grow,
    };
  };
  const box = screenBox(storeyRooms(ed.plan, below.id), 0);
  if (!box) return;
  // the floor shown with its outer walls round it
  const shown = screenBox(ed.plan.rooms, WALL.outer * v.sc + 4);
  const text = below.name.toLocaleUpperCase();
  ctx.save();
  ctx.font = `600 10.5px ${FONT}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0.06em';
  const width = ctx.measureText(text).width + 14;
  const height = 16;
  const gap = 6;
  // each corner's label: over a top corner, under a bottom one; at a left corner from its left, at a right one to its right
  const corners = [
    {x: box.x0, y: box.y0 - gap - height},
    {x: box.x1 - width, y: box.y0 - gap - height},
    {x: box.x0, y: box.y1 + gap},
    {x: box.x1 - width, y: box.y1 + gap},
  ];
  // the panels floating over the plan, in the canvas's own pixels: a label under one of them is not seen
  const canvasBox = v.cv.getBoundingClientRect();
  const panels = [...document.querySelectorAll<HTMLElement>(FLOATING_PANELS)]
    .filter(panel => !panel.hidden && panel.offsetParent !== null)
    .map(panel => {
      const r = panel.getBoundingClientRect();
      return {
        x0: r.left - canvasBox.left,
        y0: r.top - canvasBox.top,
        x1: r.right - canvasBox.left,
        y1: r.bottom - canvasBox.top,
      };
    });
  const overlaps = (
    corner: {x: number; y: number},
    other: {x0: number; y0: number; x1: number; y1: number},
  ): boolean =>
    corner.x < other.x1 && corner.x + width > other.x0 && corner.y < other.y1 && corner.y + height > other.y0;
  const clear = (corner: {x: number; y: number}): boolean => {
    const onScreen =
      corner.x >= 4 && corner.y >= 4 && corner.x + width <= v.w - 4 && corner.y + height <= v.h - 4;
    const overShown = !!shown && overlaps(corner, shown);
    return onScreen && !overShown && !panels.some(panel => overlaps(corner, panel));
  };
  // no corner clear: the floor shown covers the dashed one (it is not seen), or it is off the screen; nothing to name
  const place = corners.find(clear);
  if (!place) {
    ctx.restore();
    return;
  }
  const {x, y} = place;
  ctx.fillStyle = alpha(pal.cv, 0.85);
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 4);
  ctx.fill();
  ctx.fillStyle = alpha(pal.label2, 0.9);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + 7, y + height / 2 + 0.5);
  ctx.restore();
}

/**
 * A staircase as a plan draws one (D-145): its outline, a line at each tread's edge, and the walking line from its foot to the
 * top with an arrow at the top (the way up). Drawn in every mode, as the walls are; selected (the furniture mode), in the accent.
 */
function drawStairs(ed: Editor, f: FurnitureItem, selected: boolean): void {
  const {v} = ed;
  const {ctx} = v;
  const ink = selected ? pal.acc : pal.label2;
  ctx.save();
  v.path(outline(f).pts);
  ctx.fillStyle = selected ? pal.acc2 : alpha(pal.furn, 0.7);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = selected ? 1.8 : 1.2;
  ctx.stroke();
  const {treads, walk} = stairLines(f);
  ctx.beginPath();
  for (const [a, b] of treads) {
    ctx.moveTo(...v.S(a));
    ctx.lineTo(...v.S(b));
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = alpha(ink, 0.75);
  ctx.stroke();
  // the walking line, a dot at the foot and an arrowhead at the top. Selected (being set), in the labels' strong ink over the
  // accent fill, larger, its tip short of the end where the size handle sits: in the accent on the accent, under the handle,
  // the way up was not seen while it was set (the walks of 12.12)
  const screen = walk.map(point => v.S(point));
  const way = selected ? pal.label : ink;
  const end = screen[screen.length - 1];
  const before = screen[screen.length - 2] ?? screen[0];
  const lastLength = Math.hypot(end[0] - before[0], end[1] - before[1]) || 1;
  const pullBack = selected ? Math.min(12, lastLength / 2) : 0;
  const tip: [number, number] = [
    end[0] - ((end[0] - before[0]) / lastLength) * pullBack,
    end[1] - ((end[1] - before[1]) / lastLength) * pullBack,
  ];
  const line = [...screen.slice(0, -1), tip];
  ctx.beginPath();
  line.forEach((point, i) => (i ? ctx.lineTo(...point) : ctx.moveTo(...point)));
  ctx.lineWidth = selected ? 2 : 1.4;
  ctx.strokeStyle = way;
  ctx.stroke();
  const [fx, fy] = screen[0];
  ctx.beginPath();
  ctx.arc(fx, fy, selected ? 3.4 : 2.6, 0, Math.PI * 2);
  ctx.fillStyle = way;
  ctx.fill();
  const back = before;
  const angle = Math.atan2(tip[1] - back[1], tip[0] - back[0]);
  const head = selected ? 11 : 8;
  ctx.beginPath();
  ctx.moveTo(...tip);
  ctx.lineTo(tip[0] - head * Math.cos(angle - 0.45), tip[1] - head * Math.sin(angle - 0.45));
  ctx.lineTo(tip[0] - head * Math.cos(angle + 0.45), tip[1] - head * Math.sin(angle + 0.45));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** A staircase of the floor right under this one comes up through it (D-145): its opening, as a plan draws one, a box crossed. */
function drawStairwells(ed: Editor): void {
  const below = storeyBelow(ed.plan, shownStorey(ed.plan).id);
  if (!below || below.level !== shownStorey(ed.plan).level - 1) return;
  const stairs = storeyFurniture(ed.plan, below.id).filter(isStairs);
  if (!stairs.length) return;
  const {v} = ed;
  const {ctx} = v;
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = alpha(pal.label2, 0.85);
  for (const item of stairs) {
    const well = stairwell(item);
    v.path(well);
    ctx.fillStyle = pal.cv;
    ctx.fill();
    ctx.stroke();
    // the cross, corner to corner of each part (an L's two arms each crossed); a spiral's round opening from rim to rim
    ctx.beginPath();
    const parts = isRound(item) ? [[4, 12, 20, 28].map(i => well[i])] : footRects(item);
    for (const part of parts)
      for (const [from, to] of [
        [0, 2],
        [1, 3],
      ]) {
        ctx.moveTo(...v.S(part[from]));
        ctx.lineTo(...v.S(part[to]));
      }
    ctx.stroke();
  }
  ctx.restore();
}

// Draw over the mode's symbols as well as the walls. Leave courtyards and the rest of the plot clear.
export function dimNeighbours(ed: Editor): void {
  const {v} = ed;
  const {ctx} = v;
  if (!ed.buildings.neighbours.length) return;
  ctx.save();
  ctx.fillStyle = alpha(pal.cv, 0.7);
  ctx.beginPath();
  for (const building of ed.buildings.neighbours) {
    for (const ring of building.footprint) {
      ctx.moveTo(...v.S(ring[0]));
      for (let i = 1; i < ring.length; i++) ctx.lineTo(...v.S(ring[i]));
      ctx.closePath();
    }
  }
  ctx.fill('evenodd');
  ctx.restore();
}

export function drawPlan(ed: Editor): void {
  const {v, plan, sel} = ed;
  const {ctx} = v;
  const mode = ed.mode.id;
  v.base();
  ctx.clearRect(0, 0, v.w, v.h);
  ctx.fillStyle = pal.cv;
  ctx.fillRect(0, 0, v.w, v.h);
  // dotted background: 1 m step, at a large zoom — 50 cm
  const step = v.sc * 0.5 >= 16 ? 0.5 : v.sc >= 14 ? 1 : v.sc * 5 >= 14 ? 5 : 0;
  if (step) {
    const [x0, y1] = v.W([0, 0]);
    const [x1, y0] = v.W([v.w, v.h]);
    ctx.fillStyle = pal.dot;
    for (let x = Math.ceil(x0 / step) * step; x < x1; x += step)
      for (let y = Math.ceil(y0 / step) * step; y < y1; y += step) {
        const [X, Y] = v.S([x, y]);
        ctx.fillRect(Math.round(X) - 1, Math.round(Y) - 1, 2, 2);
      }
  }
  // plan photo (underlay) — only the plan lines, the paper is transparent (underlay.ts, inkMask)
  if (ed.underlay.ready && ed.underlay.visible) ed.underlay.draw(v, pal.dark);
  // A home of several floors (D-145): the floor below shows faintly under this one, dashed, its walls to line up with.
  drawFloorBelow(ed);

  const bad = new Set(ed.errors.flatMap(e => [e.room, e.other].filter(Boolean)));
  for (const r of plan.rooms) {
    if (r.solid) continue;
    const isSel = mode === 'rooms' && r.id === sel.room;
    const isBad = bad.has(r.id);
    const isHover = ed.hover === r.id;
    v.path(r.polygon);
    ctx.fillStyle = isBad ? alpha(pal.bad, 0.16) : isSel ? pal.acc2 : pal.room;
    ctx.globalAlpha = ed.underlay.ready && ed.underlay.visible && !isSel && !isBad ? 0.82 : 1;
    ctx.fill();
    ctx.globalAlpha = 1;
    // the room whose panel is now under the pointer is slightly tinted: it shows which room the panel belongs to
    if (!isSel && !isBad && mode === 'rooms' && ed.mode.tintRoom?.() === r.id) {
      ctx.fillStyle = alpha(pal.acc, 0.08);
      ctx.fill();
    }
    // the room of the "Link rooms" chip under the pointer: filled and outlined, to be found at a glance
    const isPointed = ed.mode.chipRoom?.() === r.id;
    if (isPointed) {
      ctx.fillStyle = alpha(pal.acc, 0.3);
      ctx.fill();
    }
    if (isBad || isSel || isHover || isPointed || !ed.walls2d) {
      ctx.strokeStyle = isBad ? pal.bad : isSel || isHover || isPointed ? pal.acc : pal.wall;
      ctx.lineWidth = isSel || isHover || isPointed || isBad ? 2 : 1.5;
      ctx.stroke();
    }
  }
  // the strip of floor where a wall between rooms not quite flush was (open-plan.ts)
  ctx.fillStyle = pal.room;
  for (const strip of plan.rooms.flatMap(room => floorStrips(plan, room))) {
    v.path(strip);
    ctx.fill();
  }
  // a staircase from the floor under it comes up here: the floor is open over it
  drawStairwells(ed);
  // no wall (kitchen-living room) — the room border is dashed; under the walls, so that it ends at the face of the ones it meets
  ctx.strokeStyle = pal.label2;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  for (const [from, to] of openBorders(plan)) {
    ctx.beginPath();
    ctx.moveTo(...v.S(from));
    ctx.lineTo(...v.S(to));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // walls in section — from the same geometry as 3D
  if (ed.walls2d) {
    ctx.beginPath();
    for (const poly of ed.walls2d)
      for (const ring of poly)
        ring.forEach((p, i) => {
          const [X, Y] = v.S(p);
          i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
        });
    // the “Windows & doors” step with a plan photo (D-044): walls are semi-transparent, the photo lines in them — in a contrasting color, to see
    // where the windows and doors are on the plan (a regular underlay of the same color as the walls would not read through them)
    const see = ed.path?.cur?.() === 'open' && ed.underlay.ready && ed.underlay.visible;
    ctx.fillStyle = pal.wall;
    ctx.globalAlpha = see ? 0.5 : 1;
    ctx.fill('evenodd');
    ctx.globalAlpha = 1;
    if (see) {
      ctx.save();
      ctx.clip('evenodd');
      ed.underlay.draw(v, !pal.dark);
      ctx.restore();
    }
  }
  // railings (an open balcony, a terrace): the low parapet, paler than the walls in section
  if (ed.rails2d?.length) {
    ctx.beginPath();
    for (const b of ed.rails2d)
      for (const poly of b.mp)
        for (const ring of poly)
          ring.forEach((p, i) => {
            const [X, Y] = v.S(p);
            i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
          });
    ctx.fillStyle = alpha(pal.wall, 0.3);
    ctx.fill('evenodd');
    ctx.strokeStyle = pal.wall;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // a glass railing (D-075): its pane, drawn like a window's glass
  if (ed.glass2d?.length) {
    ctx.strokeStyle = pal.win;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const g of ed.glass2d) {
      ctx.moveTo(...v.S(g.a));
      ctx.lineTo(...v.S(g.b));
    }
    ctx.stroke();
  }
  // windows — two thin lines across the opening; doors — a leaf with the swing arc
  for (const o0 of plan.openings) {
    const o = openingCoords(plan.rooms, o0);
    if (!o) continue;
    const n = outward(plan.rooms, o);
    // glass across the opening: a window, or a glazed door (with its leaf, if it has one)
    const glass = (): void => {
      ctx.strokeStyle = pal.win;
      ctx.lineWidth = 1.5;
      for (const k of [0.04, 0.12, 0.2]) {
        if (k === 0.12 && v.sc < 60) continue;
        ctx.beginPath();
        ctx.moveTo(...v.S([o.a[0] + n[0] * k, o.a[1] + n[1] * k]));
        ctx.lineTo(...v.S([o.b[0] + n[0] * k, o.b[1] + n[1] * k]));
        ctx.stroke();
      }
    };
    // a glazed door with no leaf drawn (D-128): two panes side by side, each over a little more than half the doorway,
    // one nearer each face — the sliding glass door of a printed plan; the window's three lines across the whole opening
    // made it read as a window (an AI build's porch: "a door here, not a window?!")
    const panes = (): void => {
      ctx.strokeStyle = pal.win;
      ctx.lineWidth = 2;
      const share = 0.55;
      const ends: [Point, Point, number][] = [
        [o.a, [o.a[0] + (o.b[0] - o.a[0]) * share, o.a[1] + (o.b[1] - o.a[1]) * share], 0.07],
        [[o.b[0] + (o.a[0] - o.b[0]) * share, o.b[1] + (o.a[1] - o.b[1]) * share], o.b, 0.17],
      ];
      for (const [start, end, k] of ends) {
        ctx.beginPath();
        ctx.moveTo(...v.S([start[0] + n[0] * k, start[1] + n[1] * k]));
        ctx.lineTo(...v.S([end[0] + n[0] * k, end[1] + n[1] * k]));
        ctx.stroke();
      }
    };
    // an opening without a door (a doorway): the wall's two faces dashed across it, as a plan draws the lintel above it. A bare
    // gap read as no wall at all: the owner could not tell the way into the bathroom from a wall that is not there.
    const doorway = (): void => {
      const room = plan.rooms.find(each => each.id === o0.at.room);
      if (!room) return;
      const thickness = wallInfo(plan, room, o0.at.edge).t;
      // the wall's faces: WALL.inner into the opening's room, the rest of its thickness out of it; one line when they are
      // too close on screen to tell apart
      const faces =
        thickness * v.sc < 6 ? [thickness / 2 - WALL.inner] : [-WALL.inner, thickness - WALL.inner];
      ctx.strokeStyle = pal.door;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      for (const k of faces) {
        ctx.beginPath();
        ctx.moveTo(...v.S([o.a[0] + n[0] * k, o.a[1] + n[1] * k]));
        ctx.lineTo(...v.S([o.b[0] + n[0] * k, o.b[1] + n[1] * k]));
        ctx.stroke();
      }
      ctx.setLineDash([]);
    };
    // A garage door (D-148), as a plan draws an up-and-over door: the shut door across the opening on the side it lifts into,
    // and dashed, where it lies open under the ceiling.
    const garageDoor = (): void => {
      const room = plan.rooms.find(each => each.id === o0.at.room);
      if (!room) return;
      const wall = wallInfo(plan, room, o0.at.edge);
      const lifts = liftsOut(o0);
      // n points out of the opening's room; the wall's faces are WALL.inner into the room and the rest of it beyond
      const into: Vector = lifts ? n : [-n[0], -n[1]];
      const beyondFace = wall.interior ? wall.gap + WALL.inner : wall.t - WALL.inner;
      const face = lifts ? beyondFace : WALL.inner;
      const shape = garageDoorShape(
        o.bottom ?? OPENING.door.bottom,
        o.top ?? OPENING.door.top,
        ceilingOf(plan),
      );
      const shut = face + GARAGE_DOOR.faceGap + GARAGE_DOOR.thickness / 2;
      const lyingTo = shut + openReach(shape);
      const length = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) || 1;
      const along: Vector = [(o.b[0] - o.a[0]) / length, (o.b[1] - o.a[1]) / length];
      const overlap = GARAGE_DOOR.sideOverlap;
      const at = (s: number, d: number): Point => [
        o.a[0] + along[0] * s + into[0] * d,
        o.a[1] + along[1] * s + into[1] * d,
      ];
      ctx.strokeStyle = pal.door;
      ctx.lineWidth = Math.max(2, GARAGE_DOOR.thickness * v.sc);
      ctx.beginPath();
      ctx.moveTo(...v.S(at(-overlap, shut)));
      ctx.lineTo(...v.S(at(length + overlap, shut)));
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 4]);
      v.path(
        [
          at(-overlap, shut),
          at(-overlap, lyingTo),
          at(length + overlap, lyingTo),
          at(length + overlap, shut),
        ],
        false,
      );
      ctx.stroke();
      ctx.setLineDash([]);
    };
    if (isGarageDoor(o0)) {
      garageDoor();
      continue;
    }
    if (o.kind === 'door') {
      const L = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
      // an opening without a door — a hole in the wall, marked as a doorway; in old plans wide “doors” (over 1.15 m) are
      // openings too
      const noLeaf = o.leaf === false || (o.swing == null && L > 1.15);
      if (o.glass) (noLeaf ? panes : glass)();
      else if (noLeaf) doorway();
      if (noLeaf) continue;
      const sw = swingOf(o);
      const a = sw.hinge ? o.b : o.a;
      const u: Vector = sw.hinge
        ? [(o.a[0] - o.b[0]) / L, (o.a[1] - o.b[1]) / L]
        : [(o.b[0] - o.a[0]) / L, (o.b[1] - o.a[1]) / L];
      const inn: Vector = sw.out ? n : [-n[0], -n[1]];
      ctx.strokeStyle = pal.door;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(...v.S(a));
      ctx.lineTo(...v.S([a[0] + inn[0] * L, a[1] + inn[1] * L]));
      ctx.stroke();
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      for (let i = 0; i <= 16; i++) {
        const t = ((i / 16) * Math.PI) / 2;
        const p: Point = [
          a[0] + (u[0] * Math.cos(t) + inn[0] * Math.sin(t)) * L,
          a[1] + (u[1] * Math.cos(t) + inn[1] * Math.sin(t)) * L,
        ];
        const [X, Y] = v.S(p);
        i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    } else glass();
  }
  // furniture: brighter in its own mode, and with the AI build review's move tool (its names, the one taken)
  const furnitureOn = mode === 'furniture' || !!ed.movingFurniture;
  ctx.globalAlpha = furnitureOn ? 1 : 0.6;
  ctx.lineJoin = 'round';
  // a staircase is part of the home's structure, drawn as a plan draws one in every mode (drawStairs)
  ctx.globalAlpha = 1;
  for (const f of plan.furniture) if (isStairs(f)) drawStairs(ed, f, furnitureOn && f.id === sel.furn);
  ctx.globalAlpha = furnitureOn ? 1 : 0.6;
  // the selected item blocks a door: that door's zone (the leaf's sweep) in red under it, so it is seen which door and where
  // the item is in its way (the walks of 12.12: "blocks a door" said not which)
  const selectedItem = furnitureOn ? plan.furniture.find(f => f.id === sel.furn) : undefined;
  if (selectedItem && ed.conflicts.has(selectedItem.id)) {
    for (const zone of blockedDoorZones(plan, selectedItem)) {
      v.path(zone);
      ctx.fillStyle = alpha(pal.bad, 0.14);
      ctx.fill();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = alpha(pal.bad, 0.8);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (const f of furnitureDrawOrder(plan.furniture)) {
    if (isStairs(f)) continue;
    // an item whose model this catalog does not have is drawn too, as its outline and name (catalog.ts modelOf)
    const isSel = (furnitureOn || mode === 'devices') && f.id === sel.furn;
    const isBad = furnitureOn && ed.conflicts.has(f.id);
    if (isRun(f)) {
      drawRun(ed, f, isSel, isBad);
      continue;
    }
    const ol = outline(f);
    const cs = ol.pts;
    // hangs on the wall (wall cabinets, TV) — dashed and more transparent, like on a drawing: the floor-standing one shows underneath
    const hung = zOf(f) > 0;
    v.path(cs);
    ctx.fillStyle = isBad ? alpha(pal.bad, 0.18) : isSel ? pal.acc2 : pal.furn;
    if (hung) ctx.globalAlpha *= 0.55;
    ctx.fill();
    if (hung) ctx.globalAlpha /= 0.55;
    ctx.strokeStyle = isBad ? pal.bad : isSel ? pal.acc : pal.furn_line;
    ctx.lineWidth = isSel ? 1.6 : 1;
    if (hung) ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ol.front.forEach((q, i) => (i ? ctx.lineTo(...v.S(q)) : ctx.moveTo(...v.S(q))));
    ctx.lineWidth = isSel ? 2.4 : 2;
    ctx.stroke(); // the front side (for an L-shaped one — inside the corner)
    if (furnitureOn) {
      const r = cs.length > 4 ? footRects(f)[0] : cs;
      const c: Point = [r.reduce((a, q) => a + q[0], 0) / 4, r.reduce((a, q) => a + q[1], 0) / 4];
      furnName(
        ed,
        f,
        c,
        [r[1][0] - r[0][0], r[1][1] - r[0][1]],
        [r[3][0] - r[0][0], r[3][1] - r[0][1]],
        isRound(f) ? 0.7 : 1,
      );
    }
  }
  ctx.globalAlpha = 1;
  if (furnitureOn) drawPeek(ed);
  // lights: a soft glow and a shape icon; a lamp that is off is gray, without a glow. A lamp that is part of another fixture is not drawn.
  const glow = +pal.glow || 0.3;
  const lit = mode === 'lights' ? 1 : 0.75;
  // a lamp is selected — it shines brighter, the others much paler (the owner: so it is clear which one is meant); for a part of another
  // fixture — its fixture. This also shows a gap in a strip: at the floor and at the ceiling on the same wall they coincide in the plan
  const selL = mode === 'lights' && plan.lights.find(l => l.id === sel.light && l.placed);
  const act = selL ? selL.with || selL.id : null;
  for (const L of plan.lights) {
    if (!L.placed || L.with) continue;
    const on = L.on;
    const isSel = mode === 'lights' && L.id === sel.light;
    const col = on ? L.color || pal.lamp : pal.label2;
    const form = formFor(L);
    const off = !!act && L.id !== act;
    const fade = off ? 0.2 : 1;
    const boost = act && !off ? 1.8 : 1;
    if (!lineForm(form)) {
      const small = form === 'spots';
      for (const q of L.points) {
        const [X, Y] = v.S(q);
        if (on) {
          const R = Math.max(small ? 9 : 14, v.sc * (small ? 0.45 : 0.75)) * (boost > 1 ? 1.2 : 1);
          const g = ctx.createRadialGradient(X, Y, 1, X, Y, R);
          g.addColorStop(0, alpha(col, Math.min(0.95, glow * lit * boost) * (off ? 0.15 : 1)));
          g.addColorStop(1, alpha(col, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(X, Y, R, 0, 7);
          ctx.fill();
        }
        ctx.globalAlpha = (mode === 'lights' ? 1 : 0.85) * fade;
        const r = (small ? 3 : form === 'ceiling' ? 5.5 : 4.5) + (isSel ? 1.5 : 0);
        // a pendant and a floor lamp — with a ring (shade), a chandelier — larger
        if (form === 'pendant' || form === 'lamp') {
          ctx.beginPath();
          ctx.arc(X, Y, r + 3.5, 0, 7);
          ctx.strokeStyle = isSel ? pal.acc : col;
          ctx.lineWidth = 1.3;
          ctx.stroke();
        }
        v.dot(q, r, col, isSel ? pal.acc : pal.room, isSel ? 2.5 : 1.5);
        ctx.globalAlpha = 1;
      }
    } else {
      // a strip and a line — as solid polylines (piece joints are smooth, the glow does not double); at the floor — slightly inward and thinner
      const paths: Point[][] = [];
      for (const [a, b] of shiftSegs(plan, L)) {
        const last = paths[paths.length - 1];
        const e = last?.[last.length - 1];
        if (e && Math.hypot(e[0] - a[0], e[1] - a[1]) < 1e-3) last.push(b);
        else paths.push([a, b]);
      }
      const trace = (pts: Point[]): void => {
        ctx.beginPath();
        ctx.moveTo(...v.S(pts[0]));
        for (const q of pts.slice(1)) ctx.lineTo(...v.S(q));
        const f = pts[0];
        const l = pts[pts.length - 1];
        if (pts.length > 2 && Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-3) ctx.closePath();
      };
      const w = form === 'line' ? 4 : floorStrip(L) ? 2.4 : 3;
      for (const pts of paths) {
        ctx.save();
        ctx.lineCap = ctx.lineJoin = 'round';
        if (on && !off) {
          ctx.shadowColor = col;
          ctx.shadowBlur = boost > 1 ? 18 : 10;
        }
        trace(pts);
        ctx.strokeStyle = col;
        ctx.globalAlpha = off ? 0.2 : mode === 'lights' ? 1 : 0.8;
        ctx.lineWidth = w + (isSel ? 2 : 0);
        ctx.stroke();
        ctx.restore();
        if (isSel) {
          ctx.save();
          ctx.lineCap = ctx.lineJoin = 'round';
          trace(pts);
          ctx.strokeStyle = pal.acc;
          ctx.lineWidth = 1.2;
          ctx.globalAlpha = 0.9;
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }
  // room labels
  // on the “Link rooms” step, unlinked ones are paler: it shows what is left
  // by default the lamp sits in the middle of the room — exactly where the label is: then the label moves above the lamp
  const dots = plan.lights
    .filter(L => L.placed)
    .flatMap(L => L.points || [])
    .map(q => v.S(q));
  const label = (poly: Outline, name: string, dim?: boolean, sub?: string): void => {
    let [X, Y] = v.S(labelAt(plan, poly));
    ctx.font = `600 12.5px ${FONT}`;
    const hw = Math.max(ctx.measureText(name).width, 44) / 2 + 6;
    const d = dots.find(([x, y]) => Math.abs(x - X) < hw && y > Y - 22 && y < Y + 24);
    if (d) Y = d[1] - 26;
    ctx.textAlign = 'center';
    ctx.fillStyle = dim ? pal.label2 : pal.label;
    ctx.font = `600 12.5px ${FONT}`;
    ctx.fillText(name, X, Y - 2);
    ctx.font = `500 11px ${FONT}`;
    ctx.fillStyle = pal.label2;
    ctx.fillText(sub ?? fmtArea(area(poly)), X, Y + 12);
  };
  // the “Outline” and “Rooms” steps, while only the whole apartment is outlined: it is not a room yet — “Whole home” and the area per
  // documents (the rectangle also includes walls and empty corners, its area is larger than the real one)
  const outlineSteps: Array<PathStep | null> = ['rect', 'split'];
  const whole = plan.rooms.length === 1 && outlineSteps.includes(ed.path?.cur?.()) ? plan.rooms[0] : null;
  for (const r of plan.rooms) {
    if (r.solid) continue;
    const zp = zoneParts(r);
    // two areas in a room: the border is dashed, each part has its own label
    if (zp) {
      ctx.strokeStyle = pal.label2;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(...v.S(zp.ch[0]));
      ctx.lineTo(...v.S(zp.ch[1]));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (!(mode === 'rooms' || v.sc > 36)) continue;
    if (r === whole) {
      label(
        r.polygon,
        // a home of several floors: the outline is one floor's (D-145)
        hasStoreys(plan) ? t('Whole floor') : t('Whole home'),
        false,
        plan.docArea
          ? units() === 'ft'
            ? t('{0} ft² per documents', num(plan.docArea / SQUARE_FOOT, 1))
            : t('{0} m² per documents', num(plan.docArea))
          : undefined,
      );
      continue;
    }
    // a room from an older file may have no name: no label then, only its area
    label(zp ? zp.main : r.polygon, r.name ?? '', ed.mode.unnamed?.(r));
    // zp is there only with a zone
    if (zp)
      label(
        zp.zone,
        r.zone?.area ? ed.areaName(r.zone.area) : t('Part of room'),
        ed.mode.unnamedZone?.(r) || !r.zone?.area,
      );
  }
  if (pill) drawPill(ctx, pill);
  if (furnitureOn && !ed.drag) drawAlsoHere(ed);
  // what the dashed floor under this one is (D-145)
  drawFloorBelowName(ed);
}
// A floor strip on the plan is 12 cm into the room and thinner, a ceiling one is at the wall: on the same wall they do not merge.
// Only the plan view; in the data and in 3D the strip is where it is. Neighbouring segments are joined at the corner (like an offset outline).
export const FLOOR_SHIFT = 0.12;
// on furniture — where it is; a lamp without a height is not low (undefined < 1 was false); an opt that is not a furniture
// strip reads nothing
export const floorStrip = (L: PlanLight): boolean =>
  formFor(L) === 'strip' && L.h !== undefined && L.h < 1 && !isFurnStrip(L.opt);
export function shiftSegs(plan: Pick<Plan, 'rooms'>, L: PlanLight, segs: Segment[] = L.segments): Segment[] {
  if (!floorStrip(L)) return segs;
  const r = plan.rooms.find(r => r.id === L.room);
  if (!r) return segs;
  const P = r.polygon;
  const d = FLOOR_SHIFT;
  const sh = segs.map(([a, b]) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n: Vector = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    const m: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const k = pointIn([m[0] + n[0] * 0.03, m[1] + n[1] * 0.03], P) ? d : -d;
    const shift: Vector = [n[0] * k, n[1] * k];
    return {a, b, n: shift};
  });
  const out = sh.map((x): Segment => [
    [x.a[0] + x.n[0], x.a[1] + x.n[1]],
    [x.b[0] + x.n[0], x.b[1] + x.n[1]],
  ]);
  for (let i = 0; i < sh.length; i++) {
    const j = (i + 1) % sh.length;
    const A = sh[i];
    const B = sh[j];
    if (i === j || Math.hypot(A.b[0] - B.a[0], A.b[1] - B.a[1]) > 1e-6) continue;
    // joint: the intersection of the offset lines
    const p = out[i][0];
    const r1: Vector = [out[i][1][0] - p[0], out[i][1][1] - p[1]];
    const q = out[j][0];
    const r2: Vector = [out[j][1][0] - q[0], out[j][1][1] - q[1]];
    const den = r1[0] * r2[1] - r1[1] * r2[0];
    if (Math.abs(den) < 1e-9) continue;
    const t = ((q[0] - p[0]) * r2[1] - (q[1] - p[1]) * r2[0]) / den;
    const x: Point = [p[0] + r1[0] * t, p[1] + r1[1] * t];
    out[i][1] = x;
    out[j][0] = x;
  }
  return out;
}
// a point on the strip (the end of a section) — where it is seen on the plan
export function shiftPoint(
  plan: Pick<Plan, 'rooms'>,
  L: PlanLight,
  q: Point,
  segs: Segment[] = L.segments,
): Point {
  if (!floorStrip(L)) return q;
  const sh = shiftSegs(plan, L, segs);
  // set in the callback below, so the type is not narrowed to null here
  let best = null as {d: number; p: Point} | null;
  segs.forEach(([a, b], i) => {
    const ends: Array<[Point, 0 | 1]> = [
      [a, 0],
      [b, 1],
    ];
    for (const [e, k] of ends) {
      const d = Math.hypot(e[0] - q[0], e[1] - q[1]);
      if (!best || d < best.d) best = {d, p: sh[i][k]};
    }
  });
  return best && best.d < 0.05 ? best.p : q;
}
// Snap guides: {x}, {y} — a line across the whole plan, {seg} — a highlighted wall.
export function drawGuides(ed: Editor): void {
  const {v} = ed;
  const {ctx} = v;
  ctx.strokeStyle = pal.guide;
  ctx.setLineDash([4, 4]);
  for (const g of ed.guides) {
    ctx.beginPath();
    if (g.seg) {
      ctx.setLineDash([]);
      ctx.lineWidth = 3;
      ctx.moveTo(...v.S(g.seg[0]));
      ctx.lineTo(...v.S(g.seg[1]));
      ctx.stroke();
      ctx.setLineDash([4, 4]);
      continue;
    }
    if (g.line) {
      ctx.lineWidth = 1.2;
      ctx.moveTo(...v.S(g.line[0]));
      ctx.lineTo(...v.S(g.line[1]));
      ctx.stroke();
      continue;
    } // the middle of a wall
    ctx.lineWidth = 1;
    if (g.x != null) {
      const X = v.S([g.x, 0])[0];
      ctx.moveTo(X, 0);
      ctx.lineTo(X, v.h);
    } else {
      // a guide is one of its kinds: without seg, line and x it is the line at y
      const Y = v.S([0, g.y as number])[1];
      ctx.moveTo(0, Y);
      ctx.lineTo(v.w, Y);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
}
// A size label on the plan (for the selection): a badge in the accent color with white text.
export function dimLabel(
  v: PlanView2d,
  X: number,
  Y: number,
  text: string,
): [number, number, number, number] {
  const {ctx} = v;
  ctx.font = `600 11px ${FONT}`;
  const w = ctx.measureText(text).width + 14;
  ctx.fillStyle = pal.acc;
  ctx.beginPath();
  ctx.roundRect(X - w / 2, Y - 9, w, 18, 6);
  ctx.fill();
  ctx.fillStyle = pal.dark ? '#0b0c10' : '#fff';
  ctx.textAlign = 'center';
  ctx.fillText(text, X, Y + 4);
  return [X - w / 2, Y - 9, w, 18];
}
// Built-in cabinet: an outline along the walls (recesses filled, a column cut out), the front of each wall — a bold line.
export function drawRun(ed: Editor, f: FurnitureItem, isSel: boolean, isBad: boolean, ghost = false): void {
  const {v} = ed;
  const {ctx} = v;
  const g = runGeo(ed.plan, f);
  if (!g) return;
  ctx.beginPath();
  for (const P of g.outline)
    for (const r of P)
      r.forEach((q: Point, i: number) => {
        const [X, Y] = v.S(q);
        i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
      });
  // hangs on the wall (kitchen wall cabinets) — dashed and more transparent, like straight objects
  const hung = zOf(f) > 0;
  const a0 = ctx.globalAlpha;
  ctx.fillStyle = isBad ? alpha(pal.bad, 0.18) : isSel || ghost ? pal.acc2 : pal.furn;
  if (hung) ctx.globalAlpha = a0 * 0.55;
  ctx.fill('evenodd');
  ctx.globalAlpha = a0;
  ctx.strokeStyle = isBad ? pal.bad : isSel || ghost ? pal.acc : pal.furn_line;
  ctx.lineWidth = isSel ? 1.6 : 1;
  if (hung) ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.beginPath();
  for (const s of g.sides)
    if (s.front) {
      ctx.moveTo(...v.S(s.front[0]));
      ctx.lineTo(...v.S(s.front[1]));
    }
  ctx.lineWidth = isSel ? 2.4 : 2;
  ctx.stroke();
  ctx.setLineDash([]);
  // the name — at the longest front, in the middle of the depth
  if (ghost || ed.mode.id !== 'furniture') return;
  const s = g.sides
    .filter((side: RunSide): side is FrontSide => !!side.front)
    .reduce(
      (a: FrontSide | null, b: FrontSide) =>
        !a ||
        Math.hypot(b.front[1][0] - b.front[0][0], b.front[1][1] - b.front[0][1]) >
          Math.hypot(a.front[1][0] - a.front[0][0], a.front[1][1] - a.front[0][1])
          ? b
          : a,
      null,
    );
  if (!s) return;
  const [p0, p1] = s.front;
  furnName(
    ed,
    f,
    [(p0[0] + p1[0]) / 2 - (s.n[0] * f.d) / 2, (p0[1] + p1[1]) / 2 - (s.n[1] * f.d) / 2],
    [p1[0] - p0[0], p1[1] - p0[1]],
    [s.n[0] * f.d, s.n[1] * f.d],
  );
}

// The object name on the plan — only inside its outline (the owner, 2026-11-07: do not spill over the edges). It does not fit across — along
// the long side (a narrow cabinet at the wall — the label is rotated, read bottom to top, like on a drawing). It does not fit at all — not
// drawn; hovering the object shows the name as a badge over it. c — the center (m), e1, e2 — the rectangle sides (vectors, m),
// k — which share of the sides is usable for text (for a round one — the inscribed rectangle).
function furnName(ed: Editor, f: FurnitureItem, c: Point, e1: Vector, e2: Vector, k = 1): void {
  const {v} = ed;
  const {ctx} = v;
  const text = nameOf(f);
  ctx.font = `500 11px ${FONT}`;
  ctx.textAlign = 'center';
  const tw = ctx.measureText(text).width + 8;
  const [X, Y] = v.S(c);
  const len = (e: Vector): number => Math.hypot(e[0], e[1]) * v.sc * k;
  const fit = [
    [e1, e2],
    [e2, e1],
  ]
    .filter(([a, b]) => tw <= len(a) && 16 <= len(b))
    .map(([a]) => {
      let r = Math.atan2(-a[1], a[0]); // screen: y down
      if (r >= Math.PI / 2 - 1e-3) r -= Math.PI;
      if (r < -Math.PI / 2 - 1e-3) r += Math.PI;
      return r;
    })
    .sort((a, b) => Math.abs(a) - Math.abs(b))[0];
  if (fit != null) {
    ctx.save();
    ctx.translate(X, Y);
    ctx.rotate(fit);
    ctx.fillStyle = pal.label2;
    ctx.fillText(text, 0, 4);
    ctx.restore();
    return;
  }
  if (ed.furnHover === f.id && !ed.drag) pill = {text, X, Y, tw}; // drawn last — over the neighbours and the room labels
}
/**
 * The furniture as the plan draws it, bottom first: rugs, then the bigger footprint below the smaller (a fridge on a rug, a
 * chair at a table, a nightstand by a bed show on top), the plan's own order between equals. The furniture mode picks in the
 * same order from the top (modes/furniture.ts), so what is seen on top is what a click takes (the owner, 2026-11-22: the
 * rug under the fridge came up instead of the fridge).
 */
export function furnitureDrawOrder(furniture: FurnitureItem[]): FurnitureItem[] {
  const flat = (f: FurnitureItem): number => (byId(f.model)?.soft && f.h < 0.05 ? 0 : 1);
  const footprint = (f: FurnitureItem): number => (f.w || 0) * (f.d || 0);
  return furniture
    .map((f, i) => ({f, i}))
    .sort((a, b) => flat(a.f) - flat(b.f) || footprint(b.f) - footprint(a.f) || a.i - b.i)
    .map(({f}) => f);
}
// The thing an item of the "what is here" menu is about: its outline over everything, even when it lies under the others
// (a rug under a table), so the owner sees which one the item means.
function drawPeek(ed: Editor): void {
  const f = ed.furnPeek ? ed.plan.furniture.find(item => item.id === ed.furnPeek) : null;
  if (!f) return;
  const {v} = ed;
  const {ctx} = v;
  const shapes: Point[][] = isRun(f)
    ? (runGeo(ed.plan, f)?.outline || []).map(polygon => polygon[0])
    : [outline(f).pts];
  ctx.save();
  ctx.strokeStyle = pal.acc;
  ctx.lineWidth = 2.4;
  ctx.setLineDash([6, 4]);
  for (const shape of shapes) {
    v.path(shape);
    ctx.stroke();
  }
  ctx.restore();
}
// Things standing on one another under the pointer: beside it, what else is there and that a right-click picks it
// (2026-11-22: nothing on the plan said a rug lay under the table the pointer was on).
function drawAlsoHere(ed: Editor): void {
  const also = ed.furnAlso;
  if (!also) return;
  const names = also.ids
    .map(id => ed.plan.furniture.find(item => item.id === id))
    .filter((f): f is FurnitureItem => !!f)
    .map(f => nameOf(f));
  if (!names.length) return;
  const {v} = ed;
  const {ctx} = v;
  const text = t('Also here: {0} · right-click', names.join(', '));
  ctx.font = `500 11px ${FONT}`;
  const tw = ctx.measureText(text).width + 8;
  const [pointerX, pointerY] = v.S(also.at);
  const width = v.cv.clientWidth;
  // below and right of the pointer, clear of its arrow, as a tooltip; to its left at the plan's right edge
  const right = pointerX + 14 + tw / 2;
  const X = right + tw / 2 + 6 > width ? Math.max(tw / 2 + 6, pointerX - 14 - tw / 2) : right;
  const Y = pointerY + 28;
  drawPill(ctx, {text, X, Y, tw});
}
let pill: NamePill | null = null;
function drawPill(ctx: CanvasRenderingContext2D, shown: NamePill): void {
  const {text, X, Y, tw} = shown;
  pill = null;
  ctx.font = `500 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.cv;
  ctx.strokeStyle = pal.furn_line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(X - tw / 2 - 2, Y - 10, tw + 4, 20, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.label;
  ctx.fillText(text, X, Y + 4);
}
