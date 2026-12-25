// The “Furniture” mode: the catalog in the panel, dragging onto the plan, snapping back-to-wall, rotation, sizes.
import {supportsHeatingSignal, heatingSources} from '../../core/radiator.ts';
import {lightEntity} from '../../core/garden-lights.ts';
import {gardenLightIds, smartIds} from '../../core/accessories.ts';
import {readPrint} from '../../core/wall-art.ts';
import {t} from '../../i18n/i18n.ts';
import {axisCursor} from '../drag-gesture.ts';
import {listDrag} from '../list-drag.ts';
import type {ListPointer} from '../list-drag.ts';
import {modelDrag} from '../model-drag.ts';
import {
  CATEGORIES,
  colorOf,
  TOPS,
  FRONT_STYLES,
  isWorktop,
  byId,
  modelOf,
  UNKNOWN_KIND,
  zOf,
  colorsOf,
  nameOf,
  lArms,
  hexOf,
} from '../../core/catalog.ts';
import {takesHandle} from '../../core/furn-handles.ts';
import {drawThumbnails} from '../../core/furniture3d.ts';
import {isHex, cssHex, shadeHex, snapColor} from '../../core/color.ts';
import {GRID, axes, corners, localXY, snapToWall, inFoot, stackOf} from '../../core/layout.ts';
import {WALL, ceilingOf, pointIn} from '../../core/geometry.ts';
import {fitNewItem, heightLimit} from '../../core/ceiling.ts';
import {
  isRun,
  runGeo,
  runRoom,
  runAt,
  runSet,
  runStops,
  ring,
  faceOf,
  ringProject,
  syncRun,
  RUN_MIN,
} from '../../core/runs.ts';
import {entityOfItem} from '../../core/devices.ts';
import {roomAt} from '../../core/plan.ts';
import {roomKind} from '../../core/overview.ts';
import {notePlaced} from '../visits.ts';
import {
  SURFACES,
  isSurface,
  onSurfaceLoad,
  surfaceOwnColor,
  surfaceSwatch,
  surfacesOfKind,
} from '../../core/materials.ts';
import {$, el, esc, find as findElement, pictureTip, popoverAt, section, tip} from '../ui.ts';
import {icon} from '../icons.ts';
import {pressGear} from '../press-gear.ts';
import {dimLabel, drawRun, furnitureDrawOrder, pal} from '../draw.ts';
import type {Ring, RunGeo, RunHandles} from '../../core/runs.ts';
import type {
  CatalogEntry,
  FrontsGroup,
  FurnitureItem,
  MultiPolygon,
  Plan,
  Point,
  Room,
  Vector,
  VariantSize,
} from '../../core/types.ts';
import type {PlanView2d} from '../view2d.ts';
import type {PopoverItem} from '../ui.ts';
import type {Editor, FurnitureMode, PlanBox, Selection} from '../editor-types.ts';
import {cleanRugSpec} from '../../core/rug-pattern-spec.ts';
import {moved} from '../nudge.ts';
import {homeCards, homePreview} from '../home-furniture.ts';
import type {HomeCard} from '../home-furniture.ts';
import type {ThumbnailSubject} from '../../core/furniture3d.ts';
import {stairsShapeLine} from '../stairs-ui.ts';
import {isStairs} from '../../core/catalog.ts';
import {growRound, isSpiral} from '../../core/stairs.ts';
import {snapKeepingTurn} from '../../core/stairs-place.ts';
import {searchCatalog} from '../../core/catalog-search.ts';
import {catalogCards, catalogGroups, modelCard, popularCards, tileCards} from '../../core/catalog-cards.ts';
import type {CatalogCard, CatalogGroup} from '../../core/catalog-cards.ts';
import {CUSTOM_KEY, customCard, customKey} from '../../core/custom-models.ts';
import {isLive} from '../../core/live-places.ts';
import {modelSignal} from '../custom-models.ts';
import {signalNames} from '../signal-picker.ts';
import type {CustomModel} from '../../core/custom-models.ts';
import {partsKey} from '../../core/parts.ts';
import {addModelTile, waitingTile, withPen} from '../custom-tiles.ts';
import type {ModelPlace} from '../custom-model-dialog.ts';

// How long a finger is held still on a thing before the "what is here" menu opens, ms (a phone's own long press).
const HOLD_MS = 500;
// The pattern chip that stands for an item's own pattern (patSpec): no named pattern has this key.
const CUSTOM_PATTERN = ' custom';
// The catalog's grid has three columns (styles.css, .catalog); "Popular" shows two rows of it until "N more" is pressed.
const CATALOG_COLUMNS = 3;
const POPULAR_ROWS = 2;
// The pieces a group's tile shows, two by two.
const TILE_PICTURES = 4;

/** A catalog tab's name on its chip: the long room names shortened. */
function tabLabel(tab: string): string {
  if (tab === t('Kitchen & dining')) return t('Kitchen');
  if (tab === t('Home office')) return t('Office');
  if (tab === t('Lighting & decor')) return t('Decor');
  return tab;
}

/** Whether an item has a pattern of its own that is drawn (a patSpec that is not drawable is drawn as its pat). */
const hasOwnPattern = (item: FurnitureItem): boolean =>
  item.patSpec !== undefined && cleanRugSpec(item.patSpec) !== null;

/** An item's handles: w and d for a sized one, a and b (the ends) and rd (the depth) for a built-in run. */
type ItemHandle = 'w' | 'd' | 'a' | 'b' | 'rd';

/** What a press hits: an item, and its handle. */
interface FurnitureHit {
  f: FurnitureItem;
  handle?: ItemHandle;
}

/** The size handles in the item's axes [x, z]; w[2]: where the width grows (+1 to the right, −1 to the left). */
interface SizeHandles {
  w: [number, number, number];
  d: [number, number];
}

/** A resize by a handle, from the item as it was. */
interface SizeDrag {
  kind: 'size';
  f: FurnitureItem;
  handle: ItemHandle;
  orig: FurnitureItem;
  moved?: boolean;
}

/** A move, with the offset from the pointer to the item's centre. */
interface MoveDrag {
  kind: 'move';
  f: FurnitureItem;
  off: Vector;
  moved?: boolean;
}

/** A built-in run without its shape: nothing to drag. */
interface StillRunDrag {
  kind: 'run';
  f: FurnitureItem;
  end: 'none';
  cursor: string;
  moved?: boolean;
}

/**
 * A built-in run dragged by an end (a, b), by its depth (rd) or whole (null): its room and ring, where it starts and how long,
 * the pointer along the ring, the places its ends snap to.
 */
interface ActiveRunDrag {
  kind: 'run';
  f: FurnitureItem;
  end: ItemHandle | null;
  room: Room;
  R: Ring;
  sa: number;
  L: number;
  sp: number;
  stops: number[];
  dh: RunHandles['d'] | undefined;
  cursor: string;
  moved?: boolean;
}

type RunDrag = StillRunDrag | ActiveRunDrag;

type FurnitureDrag = SizeDrag | MoveDrag | RunDrag;

/** An item picked in the catalog: dragged by its card, or clicked (it waits for a click on the plan or in the 3D). */
interface Placing {
  /** The card: its model, its variant and the size it is placed in. */
  card: CatalogCard;
  /** A press on a home card moves its source. Only the explicit copy action adds a new item. */
  home?: {source: FurnitureItem; action: 'move' | 'copy'};
  /** A custom item's name, from the search that found nothing. */
  name?: string | null;
  click?: boolean;
  /** The item where it would stand; null: the pointer is off the plan and the 3D. */
  item?: FurnitureItem | null;
}

/** An item pressed in the 3D: where on it, and how high. */
interface PressedItem {
  f: FurnitureItem;
  at: Point;
  height: number;
}

/** The distance from an item's side to the wall: the direction, from o to q on the wall, how far, the room behind it. */
interface WallGap {
  d: Vector;
  o: Point;
  g: number;
  /** How far the opposite side can go (to its wall). */
  room: number;
  q: Point;
}

/** A label's box on the canvas, px (draw.ts dimLabel). */
type LabelBox = [x: number, y: number, w: number, h: number];

/** A distance drawn on the plan: its label's box and centre, for the click that types it. */
type ShownGap = WallGap & {r: LabelBox; X: number; Y: number};

export function furnitureMode(ed: Editor): FurnitureMode {
  const m = {id: 'furniture'} as FurnitureMode; // its members are set below, before app.ts calls any
  let drag: FurnitureDrag | null = null;
  // Where the press that may take the next thing under the selected one was (takeNextUnder); null: not such a press.
  let cycleAt: Point | null = null;
  // A finger held still on things standing on one another opens the "what is here" menu (holdMenu); the wait.
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  const stopHold = (): void => {
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = null;
  };
  let placing: Placing | null = null;
  const sizeCursor = (f: FurnitureItem, handle: ItemHandle): string =>
    isRun(f) ? runCursor(f, handle) : axisCursor(axes(f)[handle === 'w' ? 0 : 1]);
  m.dragCursor = () =>
    drag?.kind === 'size' ? sizeCursor(drag.orig, drag.handle) : drag?.kind === 'run' ? drag.cursor : 'move';
  m.cancelDrag = () => {
    stopHold();
    drag = null;
  };
  const plan = (): Plan => ed.plan;
  const sel = (): Selection => ed.sel;
  const v = (): PlanView2d => ed.v;
  const find = (id: string | null | undefined): FurnitureItem | undefined =>
    plan().furniture.find(f => f.id === id);

  // Size handles in the object's axes ([x, z], z — toward the front): width — on the end, depth — on the front. For an L-shaped one (a corner
  // sofa, corner cabinets) — at the ends of the arms: width — the end of the back arm, depth — the end of the side arm (the owner: stretch
  // a corner sofa both ways; a handle in the middle of the recess cannot be found). w[2] — where the width grows: +1 to the right, −1 to the left.
  function handlesOf(f: FurnitureItem): SizeHandles {
    const L = lArms(f);
    const W = f.w / 2;
    const D = f.d / 2;
    if (!L) return {w: [W, 0, 1], d: [0, D]};
    const s = f.mx && !L.u ? -1 : 1;
    return {w: [s * W, -D + L.back / 2, s], d: [s * (-W + L.side / 2), D]};
  }
  // Whether a point is on a thing (a built-in run: on its outline).
  function onThing(f: FurnitureItem, p: Point): boolean {
    if (!isRun(f)) return inFoot(f, p);
    const g: RunGeo | null = runGeo(plan(), f);
    return !!g && g.outline.some(P => pointIn(p, P[0]));
  }
  // The things under a point, the one drawn on top first (draw.ts furnitureDrawOrder).
  function stackAt(p: Point): FurnitureItem[] {
    return furnitureDrawOrder(plan().furniture)
      .reverse()
      .filter(f => onThing(f, p));
  }
  // The selected thing's handles first (on a small one only near its edge: core/furn-handles.ts), then the selected thing
  // itself (it is dragged even where another stands on it), then the thing on top.
  function hit(p: Point): FurnitureHit | null {
    const tol = v().tol();
    const selected = find(sel().furn);
    if (selected && isRun(selected)) {
      const H: RunHandles | null | undefined = runGeo(plan(), selected)?.handles;
      const near = (q: Point): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) < tol * 1.2;
      if (H) {
        if (near(H.a)) return {f: selected, handle: 'a'};
        if (near(H.b)) return {f: selected, handle: 'b'};
        if (near(H.d.p)) return {f: selected, handle: 'rd'};
      }
    } else if (selected && modelOf(selected).kind === 'gen') {
      const press = localXY(selected, p);
      const H = handlesOf(selected);
      const onIt = onThing(selected, p);
      if (takesHandle(press, [H.w[0], H.w[1]], tol * 1.2, onIt)) return {f: selected, handle: 'w'};
      if (takesHandle(press, H.d, tol * 1.2, onIt)) return {f: selected, handle: 'd'};
    }
    const stack = stackAt(p);
    if (selected && stack.includes(selected)) return {f: selected};
    return stack[0] ? {f: stack[0]} : null;
  }
  // The items turned by hand (R, the rotate button) in this visit: a drag keeps their turn instead of putting their back to the
  // nearest wall.
  const turnedByHand = new Set<string>();
  // to a corner and the middle of a wall — within 12 px on screen (no farther than 25 cm): zoomed in — barely pulls, zoomed out — as before
  // at a window — to its center; curtains from the catalog also take the window width with a margin (fit)
  function place(f: FurnitureItem, p: Point, free: boolean, fit?: boolean): void {
    // an along-the-walls object — right away over the whole free wall under the pointer (runs.ts): up to a corner, a door, a window at its height, other
    // furniture at the wall (fridge, tall cabinet, hood); no wall nearby — it is not placed
    if (isRun(f)) {
      const z = zOf(f);
      const r = runAt(plan(), p, modelOf(f).w, f.d, {z0: z, z1: z + f.h});
      if (r) runSet(plan(), f, r.room, r.R, r.sa, r.L);
      else {
        delete f.a;
        delete f.b;
      }
      ed.guides = [];
      return;
    }
    const snap = Math.min(0.25, v().tol(12));
    // a staircase, and an item turned by hand, keep their turn and slide flush along the walls (core/stairs-place.ts): turned
    // with its back to a wall, as other furniture is, a staircase swung across the hall at every wall it came near, and a bed
    // turned with R turned back at the next drag (the walks of 12.12)
    if ((isStairs(f) || turnedByHand.has(f.id)) && !free) {
      const stairs = snapKeepingTurn(plan(), f, p, Math.max(snap, 0.2));
      f.x = stairs.x;
      f.y = stairs.y;
      ed.guides = stairs.walls.map(seg => ({seg}));
      return;
    }
    let s = snapToWall(plan(), f, p, free, snap);
    const c = modelOf(f);
    if (fit && c.fit && s.win) {
      f.w = +Math.max(c.min[0], Math.min(c.max[0], s.win + c.fit)).toFixed(3);
      s = snapToWall(plan(), f, p, free, snap);
    }
    ed.guides = [
      ...(s.wall ? [{seg: s.wall}] : []),
      ...(s.mid ? [{line: s.mid}] : []),
      ...(s.edge ? [{line: s.edge}] : []),
    ];
    f.x = s.x;
    f.y = s.y;
    f.rot = s.rot;
  }

  // ---------- distances to walls ----------
  // For the selected object (and while it is dragged from the catalog or across the plan) — dashed distances from its sides to the walls along
  // its axes, in cm to the wall surface: across the width and the depth — to the nearer one; a side flush against a wall — to the opposite one
  // (back to the wall — the passage in front of it). A click on the number — type it exactly: the object moves to that distance (the owner, like in SketchUp).
  let gaps: ShownGap[] = [];
  let hoverGap = -1;
  function wallGaps(f: FurnitureItem): WallGap[] {
    const r = !isRun(f) && roomAt(plan(), [f.x, f.y]);
    if (!r) return [];
    const P = r.polygon;
    const [ax, fz] = axes(f);
    const out: WallGap[] = [];
    const ray = (o: Point, d: Vector): number => {
      let best = Infinity;
      for (let i = 0; i < P.length; i++) {
        const a = P[i];
        const b = P[(i + 1) % P.length];
        const e = [b[0] - a[0], b[1] - a[1]];
        const den = d[0] * e[1] - d[1] * e[0];
        if (Math.abs(den) < 1e-9) continue;
        const w = [a[0] - o[0], a[1] - o[1]];
        const t = (w[0] * e[1] - w[1] * e[0]) / den;
        const u = (w[0] * d[1] - w[1] * d[0]) / den;
        if (t > -1e-6 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t;
      }
      return best - WALL.inner;
    };
    for (const [u, h] of [
      [ax, f.w / 2],
      [fz, f.d / 2],
    ] as const) {
      const sides = [1, -1].map(k => {
        const d: Vector = [u[0] * k, u[1] * k];
        const o: Point = [f.x + d[0] * h, f.y + d[1] * h];
        return {d, o, g: ray(o, d)};
      });
      const s = sides.filter(x => isFinite(x.g) && x.g >= 0.01 && x.g < 8).sort((a, b) => a.g - b.g)[0];
      if (!s) continue;
      const back = sides.find(x => x !== s)!; // the other of the two sides
      out.push({
        ...s,
        room: isFinite(back.g) ? Math.max(0, back.g) : 0,
        q: [s.o[0] + s.d[0] * s.g, s.o[1] + s.d[1] * s.g],
      });
    }
    return out;
  }
  function drawGaps(f: FurnitureItem, live: boolean): void {
    const {ctx} = v();
    gaps = [];
    wallGaps(f).forEach((g, i) => {
      ctx.strokeStyle = pal.acc;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(...v().S(g.o));
      ctx.lineTo(...v().S(g.q));
      ctx.stroke();
      ctx.setLineDash([]);
      v().dot(g.q, 2.5, pal.acc);
      const [X, Y] = v().S([(g.o[0] + g.q[0]) / 2, (g.o[1] + g.q[1]) / 2]);
      // dimLabel gives the label's box [x, y, w, h]
      const r: LabelBox = dimLabel(v(), X, Y, t('{0} cm', Math.round(g.g * 100)));
      if (!live) {
        if (i === hoverGap) {
          ctx.strokeStyle = pal.dark ? '#fff' : '#0b0c10';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(...r, 6);
          ctx.stroke();
        }
        gaps.push({...g, r, X, Y});
      }
    });
  }
  const gapAt = (p: Point): number => {
    const [X, Y] = v().S(p);
    return gaps.findIndex(
      g => X >= g.r[0] - 3 && X <= g.r[0] + g.r[2] + 3 && Y >= g.r[1] - 3 && Y <= g.r[1] + g.r[3] + 3,
    );
  };
  function typeGap(f: FurnitureItem, g: ShownGap): void {
    ed.ask(g.X, g.Y, t('Distance to wall, cm'), Math.round(g.g * 100), {
      type: 'len',
      ok: x => {
        const k = g.g - Math.min(x, g.g + g.room); // farther from the wall than the opposite one allows — not possible
        f.x = +(f.x + g.d[0] * k).toFixed(4);
        f.y = +(f.y + g.d[1] * k).toFixed(4);
        ed.commit();
      },
    });
  }
  // A piece placed by hand from the catalog goes into the plan, selected. The statistics count it by its card and the kind
  // of room it is in, never the room's name or the place (visits.ts).
  function addToPlan(item: FurnitureItem, card: CatalogCard): void {
    takeRoomFronts(item);
    plan().furniture.push(item);
    sel().furn = item.id;
    const room = roomAt(plan(), [item.x, item.y]);
    // A home card key contains a private item id. Count only the generic model.
    notePlaced(item.model === 'parts' ? 'parts' : card.key, roomKind(room?.name, room?.area, room?.id));
    ed.commit();
  }
  // From the keyboard an item goes to the middle of the plan in view, placed as a click there would place it; R turns it,
  // Delete removes it, the mouse moves it. The focus stays on its card, for the next one. An item that goes along a wall
  // (kitchen cabinets) finds no wall there and is not placed, as with a click away from the walls.
  function placeFromKeyboard(entry: Pick<Placing, 'card' | 'name'>): void {
    const item = makeItem(entry);
    place(item, v().W([v().w / 2, v().h / 2]), false, true);
    ed.guides = [];
    if (placeable(item)) addToPlan(item, entry.card);
    $('side-body')
      .querySelector<HTMLElement>(`.item[data-key="${CSS.escape(entry.card.key)}"]`)
      ?.focus();
  }
  m.down = (e, p) => {
    if (placing?.click) {
      placeCard(p, e.shiftKey);
      return true;
    }
    {
      const i = gapAt(p);
      const f = find(sel().furn);
      if (i >= 0 && f) {
        typeGap(f, gaps[i]);
        return true;
      }
    }
    const h = hit(p);
    if (!h) return false;
    const was = sel().furn;
    // A press on the thing already selected, let go without moving it, takes the next one under it (cycleAt, in up).
    cycleAt = was === h.f.id && !h.handle ? p : null;
    stopHold();
    if (e.pointerType === 'touch') holdTimer = setTimeout(() => holdMenu(e, p), HOLD_MS);
    sel().furn = h.f.id;
    isHandIn3d = false;
    drag = isRun(h.f)
      ? runStart(h.f, h.handle, p)
      : h.handle
        ? {kind: 'size', f: h.f, handle: h.handle, orig: {...h.f}}
        : {kind: 'move', f: h.f, off: [h.f.x - p[0], h.f.y - p[1]]};
    const changed = was !== h.f.id;
    ed.drag = drag;
    if (changed) {
      more = false;
      m.refresh();
    }
    ed.draw();
    return true;
  };
  m.move = (e, p) => {
    if (!drag) {
      const gi = gapAt(p);
      const h = gi < 0 ? hit(p) : null;
      const hv = h?.f.id || null; // under the pointer — the name, if it did not fit into the outline (draw.ts)
      // the others standing there with it: draw.ts says so beside the pointer, following it
      const others = h && !h.handle ? stackAt(p).filter(f => f.id !== h.f.id) : [];
      const also = others.length ? {at: p, ids: others.map(f => f.id)} : null;
      const alsoChanged = !!also || !!ed.furnAlso;
      ed.furnAlso = also;
      if (gi !== hoverGap || hv !== ed.furnHover || alsoChanged) {
        hoverGap = gi;
        ed.furnHover = hv;
        ed.draw();
      }
      if (gi >= 0) {
        v().cv.style.cursor = 'pointer';
        return;
      }
      v().cv.style.cursor = h ? (h.handle ? sizeCursor(h.f, h.handle) : 'move') : 'grab';
      return;
    }
    dragTo(p, e.shiftKey);
  };
  /** The item in hand goes with the pointer, on the plan or in the 3D; free (Shift): no snapping. */
  function dragTo(p: Point, free: boolean): void {
    if (!drag) return;
    drag.moved = true;
    stopHold();
    const f = drag.f;
    if (drag.kind === 'run') {
      runDrag(drag, p, free);
      ed.update();
      return;
    }
    if (drag.kind === 'move') place(f, [p[0] + drag.off[0], p[1] + drag.off[1]], free);
    else {
      const c = modelOf(f);
      const o = drag.orig;
      const [ax, fz] = axes(o);
      const q = (x: number): number => (free ? x : Math.round(x / GRID) * GRID);
      // the width grows from the opposite end (for a mirrored L-shaped one the handle is on the left, it grows to the left)
      if (drag.handle === 'w') {
        const k = handlesOf(o).w[2];
        const L = [o.x - (k * ax[0] * o.w) / 2, o.y - (k * ax[1] * o.w) / 2];
        const w = Math.max(
          c.min[0],
          Math.min(c.max[0], q(k * ((p[0] - L[0]) * ax[0] + (p[1] - L[1]) * ax[1]))),
        );
        f.w = +w.toFixed(3);
        f.x = L[0] + (k * ax[0] * w) / 2;
        f.y = L[1] + (k * ax[1] * w) / 2;
      } else {
        const B = [o.x - (fz[0] * o.d) / 2, o.y - (fz[1] * o.d) / 2];
        const d = Math.max(c.min[1], Math.min(c.max[1], q((p[0] - B[0]) * fz[0] + (p[1] - B[1]) * fz[1])));
        f.d = +d.toFixed(3);
        f.x = B[0] + (fz[0] * d) / 2;
        f.y = B[1] + (fz[1] * d) / 2;
      }
      if (isSpiral(f)) growRound(f, o, drag.handle === 'w' ? f.w : f.d);
    }
    ed.update();
  }
  m.up = () => dropPiece();
  function dropPiece(): void {
    stopHold();
    if (drag) {
      const moved = drag.moved;
      drag = null;
      ed.drag = null;
      ed.guides = [];
      if (!moved && cycleAt) takeNextUnder(cycleAt);
      cycleAt = null;
      if (moved) ed.commit();
      else ed.draw();
    }
  }
  // Things standing on one another (a fridge on a rug, a chair under a table): a click on the selected one takes the one
  // under it, round the stack again after the last.
  function takeNextUnder(p: Point): void {
    const stack = stackAt(p);
    if (stack.length < 2) return;
    const at = stack.findIndex(f => f.id === sel().furn);
    sel().furn = stack[(at + 1) % stack.length].id;
    m.refresh();
  }
  // A right-click on things standing on one another: a menu of them, the top one first; the one pointed at in it is
  // outlined on the plan, a click on it selects it (2026-11-22: a second click on the selected thing for the one under it
  // stays, but few users would find it on their own).
  m.menuAt = (e, p) => {
    const stack = stackAt(p);
    if (stack.length < 2) return false;
    ed.furnAlso = null;
    ed.furnHover = null;
    const items = stack.map((f): PopoverItem => {
      const selected = f.id === sel().furn;
      return [selected ? 'check' : 'box', nameOf(f), () => pick(f), selected ? 'on' : ''];
    });
    const peek = (index: number | null): void => {
      const id = index === null ? null : stack[index].id;
      if (id === ed.furnPeek) return;
      ed.furnPeek = id;
      ed.draw();
    };
    popoverAt(v().cv, {x: e.clientX, y: e.clientY}, items, peek);
    ed.draw();
    return true;
  };
  function pick(f: FurnitureItem): void {
    if (sel().furn !== f.id) more = false;
    sel().furn = f.id;
    m.refresh();
    ed.draw();
  }
  function selectHomePiece(source: FurnitureItem): void {
    putAway();
    if (find(source.id) !== source) return;
    const [x, y] = v().S([source.x, source.y]);
    const bounds = v().cv.getBoundingClientRect();
    // On phones the catalog floats over the fitted plan. Pan into the strip beside it.
    const side = $('side').getBoundingClientRect();
    if (innerWidth <= 760 && side.right > bounds.left && side.right < bounds.right && ed.sideOpen()) {
      v().ox += (side.right + bounds.right) / 2 - bounds.left - x;
      v().oy += bounds.height / 2 - y;
      v().fitted = false;
    } else if (document.elementFromPoint(bounds.left + x, bounds.top + y) !== v().cv) {
      ed.fit(roomAt(plan(), [source.x, source.y])?.polygon);
    }
    pick(source);
  }
  // A finger held still on a thing (touch has no right-click): the same menu when there is more than one thing there; the
  // press then drags nothing.
  function holdMenu(e: PointerEvent, p: Point): void {
    holdTimer = null;
    if (!drag || drag.moved || stackAt(p).length < 2) return;
    drag = null;
    ed.drag = null;
    cycleAt = null;
    m.menuAt?.(e, p);
  }
  m.deselect = () => {
    if (sel().furn) {
      sel().furn = null;
      m.refresh();
    }
  };
  m.key = e => {
    if (e.key === 'Escape' && placing) {
      putAway();
      m.refresh();
      ed.draw();
      return;
    }
    // Escape puts the selected item's panel away (the walks of 12.12: it stayed over the plan and took the next click)
    if (e.key === 'Escape') {
      m.deselect();
      ed.draw();
      return;
    }
    const f = find(sel().furn);
    if (!f) return;
    if (!e.metaKey && !e.ctrlKey && !isRun(f) && /^[rк]$/.test(e.key.toLowerCase())) {
      f.rot = (f.rot + (e.shiftKey ? -15 : 90) + 360) % 360;
      turnedByHand.add(f.id);
      ed.commit();
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      plan().furniture = plan().furniture.filter(x => x !== f);
      sel().furn = null;
      ed.commit();
    }
  };
  // The arrows (nudge.ts): the selected item moves by exactly the step, as a typed distance does, without the pull to the
  // walls. A built-in run follows its walls by its ends and is not nudged.
  m.nudge = step => {
    const f = find(sel().furn);
    if (!f || placing || drag) return false;
    if (isRun(f)) return true;
    [f.x, f.y] = moved([f.x, f.y], step);
    ed.commitNudge('furn:' + f.id);
    return true;
  };
  m.draw = () => {
    const f = find(sel().furn);
    const pf = placing?.item;
    const run = (x: FurnitureItem | null | undefined): boolean | null | undefined => x && isRun(x);
    if (run(f))
      drawRunSel(f!); // run() is true only for an item
    else if (f) {
      if (modelOf(f).kind === 'gen') {
        const [ax, fz] = axes(f);
        const H = handlesOf(f);
        for (const [x, z] of [H.w, H.d])
          v().dot([f.x + ax[0] * x + fz[0] * z, f.y + ax[1] * x + fz[1] * z], 5, '#fff', pal.acc, 1.8);
      }
      // the size of the selected one — as a badge below it
      const cs = corners(f).map(q => v().S(q));
      const X = cs.reduce((a, q) => a + q[0], 0) / 4;
      const Y = Math.max(...cs.map(q => q[1]));
      dimLabel(v(), X, Y + 16, `${Math.round(f.w * 100)} × ${Math.round(f.d * 100)}`);
    }
    if (run(pf))
      drawRun(ed, pf!, false, false, true); // run() is true only for an item
    else if (pf) {
      v().path(corners(pf));
      v().ctx.fillStyle = pal.acc2;
      v().ctx.fill();
      v().ctx.strokeStyle = pal.acc;
      v().ctx.lineWidth = 1.5;
      v().ctx.stroke();
    }
    // distances to walls — not for a built-in cabinet: it runs along the walls by itself
    if (pf && !run(pf)) drawGaps(pf, true);
    else if (f && !run(f) && !pf) drawGaps(f, !!drag);
    else gaps = [];
  };

  // ---------- built-in cabinet (runs.ts) ----------
  // Dragged by the ends — the cabinet follows the wall faces and around the corner; by the middle of the front — depth; by the cabinet itself — slides along the walls,
  // into another room — moves there. The ends snap to corners and to the edges of doors and windows (Shift — no snapping).
  const placeable = (f: FurnitureItem): boolean => !isRun(f) || !!runGeo(plan(), f);
  function runBox(f: FurnitureItem): PlanBox | null {
    const g: RunGeo | null = runGeo(plan(), f);
    if (!g?.outline.length) return null;
    const q = g.outline.flatMap(P => P[0]);
    const xs = q.map(x => x[0]);
    const ys = q.map(x => x[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  function runCursor(f: FurnitureItem, handle: ItemHandle): string {
    const g: RunGeo | null = runGeo(plan(), f);
    const fr = g?.sides.filter(s => s.front) || [];
    if (!fr.length) return 'move';
    // it has fronts, so its shape is there and it has handles
    return axisCursor(handle === 'rd' ? g!.handles!.d.n : handle === 'a' ? fr[0].u : fr[fr.length - 1].u);
  }
  function runStart(f: FurnitureItem, handle: ItemHandle | undefined, p: Point): RunDrag {
    const g: RunGeo | null = runGeo(plan(), f);
    if (!g) return {kind: 'run', f, end: 'none', cursor: 'move'};
    return {
      kind: 'run',
      f,
      end: handle || null,
      room: g.room,
      R: g.R,
      sa: g.sa,
      L: g.L,
      sp: ringProject(g.R, p)!.s, // a room's ring has edges
      stops: runStops(plan(), g.room, g.R, f.d).stops,
      dh: g.handles?.d,
      cursor: handle ? runCursor(f, handle) : 'move',
    };
  }
  const wrap = (x: number, P: number): number => (((x % P) + P * 1.5) % P) - P / 2; // difference around the outline ring: −P/2…P/2
  function runDrag(dr: RunDrag, p: Point, free: boolean): void {
    const f = dr.f;
    if (dr.end === 'none') return;
    if (dr.end === 'rd') {
      const h = dr.dh!; // the depth handle was pressed: the run has its handles
      const c = modelOf(f);
      const x = p[0] * h.n[0] + p[1] * h.n[1] - h.ref;
      f.d = +Math.max(c.min[1], Math.min(c.max[1], free ? x : Math.round(x / GRID) * GRID)).toFixed(3);
      syncRun(plan(), f);
      return;
    }
    if (!dr.end) {
      const r = roomAt(plan(), p);
      if (r && r !== dr.room) {
        const R = ring(faceOf(r));
        const s = ringProject(R, p)!.s;
        Object.assign(dr, {
          room: r,
          R,
          L: Math.min(dr.L, R.P - 0.05),
          sp: s,
          stops: runStops(plan(), r, R, f.d).stops,
        });
        dr.sa = s - dr.L / 2;
      }
    }
    const R = dr.R;
    const P = R.P;
    const s = ringProject(R, p)!.s;
    const ds = wrap(s - dr.sp, P);
    dr.sp = s;
    if (dr.end === 'a') {
      dr.sa += ds;
      dr.L -= ds;
    } else if (dr.end === 'b') dr.L += ds;
    else dr.sa += ds;
    if (dr.L < RUN_MIN) {
      if (dr.end === 'a') dr.sa -= RUN_MIN - dr.L;
      dr.L = RUN_MIN;
    }
    if (dr.L > P - 0.05) {
      if (dr.end === 'a') dr.sa += dr.L - (P - 0.05);
      dr.L = P - 0.05;
    }
    let sa = dr.sa;
    let L = dr.L;
    if (!free) {
      const tol = Math.min(0.25, v().tol(12));
      const near = (x: number): number | null => {
        let b: number | null = null;
        for (const q of dr.stops) {
          const o = wrap(q - x, P);
          if (Math.abs(o) < tol && (!b || Math.abs(o) < Math.abs(b))) b = o;
        }
        return b;
      };
      if (dr.end === 'a') {
        const o = near(sa);
        if (o != null) {
          sa += o;
          L -= o;
        }
      } else if (dr.end === 'b') {
        const o = near(sa + L);
        if (o != null) L += o;
      } else {
        const o1 = near(sa);
        const o2 = near(sa + L);
        const o = o1 != null && (o2 == null || Math.abs(o1) <= Math.abs(o2)) ? o1 : o2;
        if (o != null) sa += o;
      }
    }
    runSet(plan(), f, dr.room, R, sa, L);
  }
  function drawRunSel(f: FurnitureItem): void {
    const g: RunGeo | null = runGeo(plan(), f);
    if (!g?.handles) return;
    const H = g.handles;
    for (const q of [H.a, H.b, H.d.p]) v().dot(q, 5, '#fff', pal.acc, 1.8);
    const b = runBox(f)!; // its shape is there (checked above)
    const [X, Y] = v().S([(b[0] + b[2]) / 2, b[3]]);
    const [, Y2] = v().S([0, b[1]]);
    dimLabel(v(), X, Math.max(Y, Y2) + 16, `${Math.round(f.w * 100)} × ${Math.round(f.d * 100)}`);
  }
  // ---------- catalog ----------
  // (under the plan's own ceiling, curtains reach it and nothing goes over it: fitNewItem)
  // A card's item: its model in the card's size, with the card's variant (catalog-cards.ts); a variant that hangs elsewhere
  // than its model has its own bottom.
  const makeItem = ({card, name, home}: Placing): FurnitureItem => {
    const id = 'f' + Date.now().toString(36);
    if (home) return homePreview(home.source, home.action === 'copy' ? id : undefined);
    const own = card.key.startsWith(CUSTOM_KEY) ? card.key.slice(CUSTOM_KEY.length) : null;
    const signal = own && modelSignal(ed, own);
    return fitNewItem(
      {
        id,
        model: card.entry.id,
        w: card.w,
        d: card.d,
        h: card.h,
        color: card.color ?? card.entry.color,
        rot: 0,
        x: 0,
        y: 0,
        ...(card.v ? {v: card.v} : {}),
        ...(card.z != null ? {z: card.z} : {}),
        // the user's own model goes into the plan itself: the piece is drawn without their catalog, and keeps its look
        ...(card.parts ? {parts: structuredClone(card.parts), name: card.name} : {}),
        ...(signal ? {displayEntity: signal} : {}),
        ...(name ? {name} : {}),
      },
      plan(),
    );
  };
  // Where a card's item goes: the plan, or the 3D, on the floor under the pointer. It is shown in both as it would stand.
  m.carried = () => (placing?.item && placeable(placing.item) ? placing.item : null);
  // The room being furnished fills the 3D (the owner, 2026-12-24): the room of the piece picked or put last, until another
  // room's turn comes or the step is left. The camera does not move under a piece that is dragged in the 3D itself.
  let furnishedRoom: string | null = null;
  let isHandIn3d = false;
  function roomOf(f: FurnitureItem): Room | null | undefined {
    if (isRun(f)) return f.a ? runRoom(plan(), {...f, a: f.a}) : null;
    const [, front] = axes(f);
    const REACH_METRES = 0.4; // a radiator or a curtain has its middle in the wall: the room is before it
    const before: Point = [f.x + front[0] * REACH_METRES, f.y + front[1] * REACH_METRES];
    return roomAt(plan(), [f.x, f.y]) ?? roomAt(plan(), before);
  }
  m.closeLook = () => {
    const inHand = m.carried() ?? drag?.f;
    if (inHand && isHandIn3d) return undefined;
    const piece = inHand ?? find(sel().furn);
    const itsRoom = piece && roomOf(piece);
    if (itsRoom && !inHand) furnishedRoom = itsRoom.id;
    const room = itsRoom ?? plan().rooms.find(each => each.id === furnishedRoom);
    if (!room) return null;
    return {key: 'room:' + room.id, subject: piece?.id, outline: room.polygon, inHand: !!inHand};
  };
  /** Nothing is in hand any more. */
  function putAway(): void {
    const wasShown = !!placing?.item;
    placing = null;
    ed.guides = [];
    if (wasShown) ed.update();
  }
  /** The place under the pointer, on the plan or on the floor in the 3D; null: over neither. */
  function placeUnder({clientX, clientY}: Pick<ListPointer, 'clientX' | 'clientY'>): Point | null {
    const under = document.elementFromPoint(clientX, clientY);
    const canvas = v().cv;
    isHandIn3d = under === ed.view.renderer.domElement;
    if (under === canvas) {
      const box = canvas.getBoundingClientRect();
      return v().W([clientX - box.left, clientY - box.top]);
    }
    return isHandIn3d ? ed.view.pointAt(clientX, clientY, 0) : null;
  }
  /** The card's item goes with the pointer; true: it is shown where it would stand. */
  function carry(pointer: ListPointer): boolean {
    if (!placing) return false;
    const p = placeUnder(pointer);
    const wasShown = !!placing.item;
    if (p) {
      placing.item ||= makeItem(placing);
      place(placing.item, p, !!pointer.shiftKey, true);
    } else {
      placing.item = null;
      ed.guides = [];
    }
    if (p || wasShown) ed.update();
    return !!m.carried();
  }
  /** Puts the item in hand where it is shown: a new one into the plan, the home's own piece in its new place. */
  function putCarried(): void {
    const item = m.carried();
    const card = placing?.card;
    const source = placing?.home?.action === 'move' ? placing.home.source : undefined;
    putAway();
    if (!item || !card || (source && find(source.id) !== source)) {
      m.refresh();
      ed.draw();
    } else if (source) {
      source.x = item.x;
      source.y = item.y;
      source.rot = item.rot;
      sel().furn = source.id;
      ed.commit();
    } else addToPlan(item, card);
  }
  /** A click with a card in hand, on the plan or in the 3D. */
  function placeCard(p: Point, free: boolean): void {
    if (!placing) return;
    placing.item = makeItem(placing);
    place(placing.item, p, free, true);
    putCarried();
  }
  const cardDrag = listDrag<Placing>({
    start(entry) {
      placing = {...entry};
      makeRoom();
    },
    move: (_entry, pointer) => carry(pointer),
    drop: putCarried,
    cancel() {
      putAway();
      m.refresh();
    },
    chip: ({card, name, home}) => {
      const picture = home ? homePictures.get(card.key)?.picture : cardPicture(card);
      return `${picture ? `<img src="${picture}" alt="">` : icon('box', 14)}<span>${esc(name || card.name)}</span>`;
    },
  });
  addEventListener('pointermove', e => {
    if (placing?.click && ed.mode === m && !e.buttons) carry(e);
  });

  // ---------- the furniture in the 3D ----------
  // A piece is taken and moved there as on the plan (model-drag.ts); not in the small window over the plan, where the pieces
  // are too small to press one and not another: that one is turned and looked at. A card is placed in it all the same.
  const is3dBig = (): boolean => ed.role('3d') === 'main' || ed.role('3d') === 'dock';
  let planBefore: Plan | null = null;
  const pieceDrag = modelDrag<PressedItem>(ed.view, {
    isOn: () => ed.mode === m && !ed.look() && !ed.bare() && !ed.presses.isOpen(),
    at({clientX, clientY}) {
      if (placing?.click || !is3dBig()) return null;
      const hit = ed.view.pick(clientX, clientY);
      const f = hit?.item ? find(hit.item) : undefined;
      return hit && f ? {f, at: hit.p, height: hit.height} : null;
    },
    click(pressed, {clientX, clientY, shiftKey}) {
      if (placing?.click) placeCard(ed.view.pointAt(clientX, clientY, 0), shiftKey);
      else if (pressed) pick(pressed.f);
      else if (is3dBig()) {
        m.deselect();
        ed.draw();
      }
    },
    start({f, at}) {
      planBefore = structuredClone(plan());
      isHandIn3d = true;
      drag = isRun(f) ? runStart(f, undefined, at) : {kind: 'move', f, off: [f.x - at[0], f.y - at[1]]};
      ed.drag = drag;
      pick(f);
    },
    // at the height it was taken by, so the piece stays under the pointer
    move: ({height}, {clientX, clientY, shiftKey}) =>
      dragTo(ed.view.pointAt(clientX, clientY, height), shiftKey),
    drop() {
      cycleAt = null;
      dropPiece();
    },
    cancel() {
      const wasMoved = drag?.moved;
      drag = null;
      ed.drag = null;
      ed.guides = [];
      if (wasMoved && planBefore) ed.plan = planBefore;
      ed.update();
      m.refresh();
    },
  });
  m.cancelCarried = () => cardDrag.cancel() || pieceDrag.cancel();
  m.leave = () => {
    putAway();
    makeRoom();
    furnishedRoom = null;
    ed.furnHover = null;
    ed.furnAlso = null;
  };
  // ---------- top row, catalog, panel above the object ----------
  // Keep only the current floor's pictures. A changed size or shape needs a fresh render,
  // while moving, selecting or renaming a piece reuses its picture.
  const homePictures = new Map<string, {shape: string; picture?: string}>();
  /** A card's picture; the user's own models have theirs apart (custom-models.ts). undefined: not drawn yet. */
  function cardPicture(card: CatalogCard): string | undefined {
    if (!card.parts) return ed.thumbs?.[card.key];
    const own = ed.customModels?.list().find(model => customKey(model) === card.key);
    return own && ed.customModels?.picture(own.id);
  }
  // The catalog's cards drawn again when the user's own models change (one is ready, renamed or gone), the search and its
  // focus left alone; a card in hand is let go of first.
  let redrawCatalog: (() => void) | null = null;
  let watchedModels: Editor['customModels'];
  function watchModels(): void {
    if (watchedModels === ed.customModels) return;
    watchedModels = ed.customModels;
    watchedModels?.onChange(() => {
      if (ed.mode === m && !cardDrag.carried()) redrawCatalog?.();
    });
  }
  let query = '';
  let cat = t('All');
  // "All" shows its groups as tiles; a tile opens its group, whose cards are then shown alone under a way back (the owner:
  // "All" was 300 cards in a row). The open group stays open while the panel is drawn again, as placing a piece does.
  let openGroup: string | null = null;
  // How far the tiles were scrolled when a group was opened: the way back returns there.
  let tilesScroll = 0;
  // "Popular" shows its first rows until "N more" is pressed.
  let popularWhole = false;
  // On a phone the catalog lies over the plan: out of the way while a card is carried or waits for its place, back after.
  const makeRoom = (): void => {
    $('side').classList.toggle('aside', !!placing && ed.mode === m);
  };
  m.refresh = () => {
    if (ed.mode !== m) return;
    // Undo can replace the source even when the floor and item id are unchanged.
    const source = placing?.home?.source;
    if (source && find(source.id) !== source) putAway();
    makeRoom();
    const tools = $('tools');
    tools.innerHTML = '';
    tools.appendChild(ed.selectButton());
    if (placing?.click) {
      tools.appendChild(el(`<span class="hint">${esc(t('Click the plan to place the item.'))}</span>`));
      const cancel = el<HTMLButtonElement>(`<button class="soft">${esc(t('Cancel'))}</button>`);
      cancel.onclick = () => {
        putAway();
        m.refresh();
        ed.draw();
      };
      tools.appendChild(cancel);
    }
    const side = $('side-body');
    side.innerHTML = '';
    ed.sideHead(t('Catalog'), plan().furniture.length ? t('{0} placed', plan().furniture.length) : '');
    // the search and the room tags are pinned at the top on a solid background: cards slide under them instead of showing through (the owner)
    const top = el(`<div class="cat-top"></div>`);
    side.appendChild(top);
    const search = el(
      `<div class="search">${icon('search', 15)}<input type="search" placeholder="${t('Search furniture')}" value="${esc(query)}"></div>`,
    );
    top.appendChild(search);
    const inp = search.querySelector('input')!; // in the markup above
    inp.oninput = () => {
      query = inp.value;
      renderCatalog();
    };
    inp.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Escape') inp.blur();
    };
    // room tags instead of drop-downs: one is selected, the search covers the whole catalog
    const chips = el(`<div class="chips"></div>`);
    top.appendChild(chips);
    chips.onwheel = e => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        chips.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    };
    for (const c of [t('All'), ...CATEGORIES]) {
      const b = el(`<button class="${c === cat ? 'on' : ''}">${esc(tabLabel(c))}</button>`);
      b.onclick = () => {
        cat = c;
        openGroup = null;
        side.scrollTop = 0;
        chips.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
        renderCatalog();
      };
      chips.appendChild(b);
    }
    // the way back from an open group, pinned with the search and the tabs
    const crumb = el(`<div class="cat-crumb" hidden></div>`);
    top.appendChild(crumb);
    const holder = el(`<div></div>`);
    side.appendChild(holder);
    const size = (card: CatalogCard): string => `${Math.round(card.w * 100)}×${Math.round(card.d * 100)}`;
    // Back from a group with the keyboard: the focus returns to the group's tile, the one the arrows go on from.
    const focusTile = (key: string): void => {
      const tile = holder.querySelector<HTMLElement>(`.tile[data-group="${CSS.escape(key)}"]`);
      if (!tile) return;
      tile.dataset.rovingLast = '';
      tile.focus();
    };
    function drawCatalogPictures(home: HomeCard[]): void {
      const subjects: ThumbnailSubject[] = [];
      const pending = new Map<string, {shape: string; picture?: string}>();
      const keys = new Set(home.map(card => card.key));
      for (const key of homePictures.keys()) if (!keys.has(key)) homePictures.delete(key);
      for (const {key, source, w, d, h} of home) {
        const shape = JSON.stringify([w, d, h, source.parts]);
        if (homePictures.get(key)?.shape === shape) continue;
        const slot = {shape};
        homePictures.set(key, slot);
        pending.set(key, slot);
        subjects.push({key, model: source.model, w, d, h, parts: source.parts});
      }
      // The shared catalog only needs a single pass, after the home's own pieces.
      if (!ed.thumbs) {
        ed.thumbs = {};
        const seen = new Set<string>();
        for (const card of [...popularCards(), ...catalogCards(), modelCard(byId('custom')!)]) {
          if (seen.has(card.key)) continue;
          seen.add(card.key);
          subjects.push({...card, model: card.entry.id});
        }
      }
      if (!subjects.length) return;
      const pictures = ed.thumbs;
      drawThumbnails(subjects, (key, picture) => {
        const slot = pending.get(key);
        if (slot) {
          if (homePictures.get(key) !== slot) return;
          slot.picture = picture;
        } else pictures[key] = picture;
        const selector = `.item[data-key="${CSS.escape(key)}"] img, img[data-thumb="${CSS.escape(key)}"]`;
        for (const image of $('side-body').querySelectorAll(selector))
          if (image instanceof HTMLImageElement) image.src = picture;
      });
    }
    const homePieces = homeCards(plan());
    drawCatalogPictures(homePieces);
    watchModels();
    const customs = ed.customModels;
    customs?.open();
    // where a model of the user's own asked for here goes: in hand, as a click on its card takes it
    const ownPlace = (name?: string): ModelPlace => ({
      place: 'home',
      group: '',
      name,
      use(model) {
        const card = customCard(model);
        if (!card || ed.mode !== m) return;
        putAway();
        placing = {card, click: true};
        m.refresh();
      },
    });
    function renderCatalog(): void {
      holder.innerHTML = '';
      crumb.innerHTML = '';
      crumb.hidden = true;
      const q = query.trim().toLowerCase();
      // the tab's groups (catalog-cards.ts), and the one opened from a tile of "All", if any; a search shows its finds
      // instead
      const groups = catalogGroups(cat === t('All') ? null : cat);
      const group = q || cat !== t('All') ? undefined : groups.find(tabGroup => tabGroup.key === openGroup);
      const own = modelCard(byId('custom')!); // the catalog's custom item
      const ownModels = customs?.list() ?? [];
      // a piece placed from the user's own models has its card among them, so it is not shown among the home's pieces too
      const ownShapes = new Set(ownModels.map(model => partsKey(model.parts)).filter(Boolean));
      const home = homePieces.filter(card => !ownShapes.has(partsKey(card.source.parts)));
      const cardHint = t('Select an item, then click the plan. You can also drag it.');
      const homeHint = t('Select a piece or drag it onto the plan to move it.');
      const addCard = (
        grid: HTMLElement,
        card: CatalogCard,
        name?: string | null,
        source?: FurnitureItem,
      ): void => {
        const label = name || card.name;
        const hint = source ? homeHint : cardHint;
        const active = source ? sel().furn === source.id : placing?.card.key === card.key;
        const picture = source ? homePictures.get(card.key)?.picture : cardPicture(card);
        const room = source && card.cat ? `<span>${esc(card.cat)}</span>` : '';
        const accessible = room ? label + ', ' + card.cat : label;
        const it = el(
          `<button type="button" class="item ${active ? 'on' : ''}" data-key="${esc(card.key)}" data-id="${esc(card.entry.id)}" title="${hint}" aria-label="${esc(accessible)}"><img src="${picture || ''}" draggable="false" alt="">${card.entry.kind === 'gen' ? `<span class="rs" title="${t('Any size')}">${icon('resize', 12)}</span>` : ''}<b>${esc(label)}</b><small>${room}${size(card)}</small></button>`,
        );
        // A name longer than its two lines ends in "…" (styles.css): the whole of it shows in a tooltip, in place of the
        // card's hint. Measured when the mouse comes, as a folded group's cards have no size before.
        const nameElement = findElement(it, 'b'); // the name in the card's markup above
        const nameCut = (): boolean => nameElement.scrollHeight > nameElement.clientHeight + 1;
        it.addEventListener('pointerenter', () => {
          if (nameCut()) it.removeAttribute('title');
          else it.title = hint;
        });
        tip(it, () => (nameCut() ? label.replace(/\u00ad/g, '') : ''));
        it.onpointerdown = e => {
          cardDrag.press({card, name, home: source ? {source, action: 'move'} : undefined}, e);
        };
        it.onclick = e => {
          if (cardDrag.endsDrag()) return;
          if (e.detail !== 0) {
            if (source) selectHomePiece(source);
            else {
              putAway();
              placing = {card, name, click: true};
              m.refresh();
            }
            return;
          }
          // Enter or Space (a click without a pointer): the keyboard cannot point at the plan (D-096)
          if (source) {
            selectHomePiece(source);
            $('side-body')
              .querySelector<HTMLElement>(`.item[data-key="${CSS.escape(card.key)}"]`)
              ?.focus();
          } else placeFromKeyboard({card, name});
        };
        const model = card.parts && ownModels.find(ownModel => customKey(ownModel) === card.key);
        if (!customs || !model) {
          grid.appendChild(it);
          return;
        }
        findElement<HTMLImageElement>(it, 'img').dataset.customPicture = model.id;
        grid.appendChild(withPen(customs, model, ownPlace(), it));
      };
      // "Add custom model from photos" is the first card of the first grid; name: what the search has not found
      const addFirst = (grid: HTMLElement, name?: string): void => {
        if (customs) grid.appendChild(addModelTile(customs, ownPlace(name), 'item'));
      };
      const addOwn = (grid: HTMLElement, model: CustomModel): void => {
        const card = customCard(model);
        if (card) addCard(grid, card);
        else if (customs) grid.appendChild(waitingTile(customs, model, ownPlace(), 'item'));
      };
      // A group's tile: a few of its pieces (tileCards), its name and how many cards it has; a click opens it. A tile is
      // an .item of a .catalog grid, so the arrows walk the tiles as they walk the cards (app.ts).
      const addTile = (grid: HTMLElement, tileGroup: CatalogGroup): void => {
        const pictures = tileCards(tileGroup, TILE_PICTURES)
          .map(
            card =>
              `<img data-thumb="${esc(card.key)}" src="${ed.thumbs?.[card.key] || ''}" draggable="false" alt="">`,
          )
          .join('');
        const count = tileGroup.cards.length;
        const tile = el(
          `<button type="button" class="item tile" data-group="${esc(tileGroup.key)}" aria-label="${esc(tileGroup.name)}, ${count}"><span class="pics">${pictures}</span><b>${esc(tileGroup.name)}</b><small>${count}</small></button>`,
        );
        tile.onclick = e => {
          tilesScroll = side.scrollTop;
          openGroup = tileGroup.key;
          renderCatalog();
          side.scrollTop = 0;
          // Enter or Space: the focus goes on to the group's first card
          if (e.detail === 0) holder.querySelector<HTMLElement>('.catalog .item')?.focus();
        };
        grid.appendChild(tile);
      };
      if (!q && !group && cat === t('All') && ownModels.length) {
        const body = section(holder, 'catalog-own', t('Your models'), {
          count: ownModels.length,
          className: 'cat-group',
        });
        const grid = el('<div class="catalog"></div>');
        body.appendChild(grid);
        addFirst(grid);
        ownModels.forEach(model => addOwn(grid, model));
      }
      const matches = q ? searchCatalog(home, q) : cat === t('All') && !group ? home : [];
      if (matches.length) {
        const selected = matches.find(card => card.source.id === sel().furn);
        const body = section(holder, 'catalog-home', t('Your furniture'), {
          count: matches.length,
          className: 'cat-group home-models',
          action: selected
            ? [
                t('Place a copy'),
                () => {
                  placing = {card: selected, home: {source: selected.source, action: 'copy'}, click: true};
                  ed.guides = [];
                  m.refresh();
                  ed.draw();
                },
                t('Click the plan to place the item.'),
              ]
            : undefined,
        });
        body.appendChild(
          el(
            `<p class="empty">${placing?.home?.action === 'copy' ? t('Click the plan to place the item.') : homeHint}</p>`,
          ),
        );
        const grid = el('<div class="catalog"></div>');
        body.appendChild(grid);
        matches.forEach(card => addCard(grid, card, null, card.source));
      }
      // a search: the cards named by it first, then by a word of the name, then inside a name, then by its room or tags
      // (“kitchen” also finds the kitchen cabinets, “oven” — the hob and the tall cabinet); the custom item last
      if (q) {
        const ownCards = ownModels.map(customCard).filter(card => card !== null);
        const found = [...searchCatalog(ownCards, q), ...searchCatalog(catalogCards(), q)];
        const grid = el(`<div class="catalog"></div>`);
        holder.appendChild(grid);
        const typed = query.trim().replace(/^./, x => x.toUpperCase());
        // nothing of that name: a model of the user's own first, named as typed; else the finds come first
        const none = !found.length && !matches.length;
        if (none) addFirst(grid, typed);
        found.forEach(card => addCard(grid, card));
        if (none)
          holder.insertBefore(
            el(
              `<p class="empty">${customs ? t('Not found — make a model from photos or add a custom item; the name is filled in.') : t('Not found — add a custom item; the name is filled in.')}</p>`,
            ),
            grid,
          );
        addCard(grid, own, none ? typed : null);
        if (!none) addFirst(grid);
      } else if (group) {
        // an open group: its cards alone, under the way back to the tiles
        crumb.hidden = false;
        const back = el(
          `<button type="button" class="back" title="${t('Back')}">${icon('left', 14)}${esc(tabLabel(cat))}</button>`,
        );
        back.onclick = e => {
          openGroup = null;
          renderCatalog();
          side.scrollTop = tilesScroll;
          if (e.detail === 0) focusTile(group.key);
        };
        crumb.append(back, el(`<span class="name">${esc(group.name)}</span>`));
        crumb.append(el(`<span class="count">${group.cards.length}</span>`));
        const grid = el(`<div class="catalog"></div>`);
        holder.appendChild(grid);
        addFirst(grid);
        group.cards.forEach(card => addCard(grid, card));
      } else if (cat === t('All')) {
        // "All": the most used first, its first rows only; then every group as a tile; last the custom item. Each section
        // folds, and stays as the user left it.
        const popular = popularCards();
        const popularBody = section(holder, 'catalog-popular', t('Popular'), {
          count: popular.length,
          className: 'cat-group',
        });
        const popularGrid = el(`<div class="catalog"></div>`);
        popularBody.appendChild(popularGrid);
        const addsHere = !!customs && !ownModels.length;
        if (addsHere) addFirst(popularGrid);
        // the first rows are whole with "Add custom model from photos" in them
        const firstRows = POPULAR_ROWS * CATALOG_COLUMNS - (addsHere ? 1 : 0);
        const shown = popularWhole ? popular.length : firstRows;
        popular.slice(0, shown).forEach(card => addCard(popularGrid, card));
        if (popular.length > firstRows) {
          const notShown = popular.length - shown;
          const label = popularWhole ? t('Show fewer') : t('{0} more', notShown);
          const more = el(`<button type="button" class="soft cat-more">${esc(label)}</button>`);
          more.onclick = () => {
            popularWhole = !popularWhole;
            renderCatalog();
          };
          popularBody.appendChild(more);
        }
        const tilesBody = section(holder, 'catalog-groups', t('Categories'), {className: 'cat-group'});
        const tiles = el(`<div class="catalog tiles"></div>`);
        tilesBody.appendChild(tiles);
        groups.forEach(tabGroup => addTile(tiles, tabGroup));
        const customBody = section(holder, 'catalog-custom', t('Not in the catalog'), {
          count: 1,
          className: 'cat-group',
        });
        const customGrid = el(`<div class="catalog"></div>`);
        customBody.appendChild(customGrid);
        addCard(customGrid, own);
      } else {
        // a room's tab: its own groups' cards under their headings, few enough to show at once (a tile there would be a
        // click for a handful of cards); last the custom item. Each group folds, and stays as the user left it.
        const custom = {key: 'custom', name: t('Not in the catalog'), cards: [own]};
        for (const [index, tabGroup] of [...groups, custom].entries()) {
          const body = section(holder, `catalog-${tabGroup.key}`, tabGroup.name, {
            count: tabGroup.cards.length,
            className: 'cat-group',
          });
          const grid = el(`<div class="catalog"></div>`);
          body.appendChild(grid);
          if (!index) addFirst(grid);
          tabGroup.cards.forEach(card => addCard(grid, card));
        }
      }
      const foot = el(`<div class="foot"></div>`);
      holder.appendChild(foot);
      const placed = section(foot, 'placed', t('Placed'), {
        count: plan().furniture.length || '',
        open: false,
      });
      if (!plan().furniture.length)
        placed.appendChild(el(`<p class="empty">${t('Drag an item from the catalog onto the plan.')}</p>`));
      for (const f of plan().furniture) {
        const c = byId(f.model);
        const row = el(
          `<div class="row ${f.id === sel().furn ? 'sel' : ''} ${ed.conflicts.has(f.id) || !c ? 'warn' : ''}"><span class="name">${esc(nameOf(f))}</span><small>${Math.round(f.w * 100)}×${Math.round(f.d * 100)}</small><button class="x ib" title="${t('Delete')}">${icon('x', 14)}</button></div>`,
        );
        row.onclick = () => ed.select('furn', f.id);
        // the button is in the row's markup
        row.querySelector<HTMLElement>('.x')!.onclick = e => {
          e.stopPropagation();
          plan().furniture = plan().furniture.filter(x => x !== f);
          ed.commit();
        };
        placed.appendChild(row);
      }
    }
    renderCatalog();
    redrawCatalog = renderCatalog;
    ctxPanel();
    stepBanner();
  };
  let more = false;
  const named = (c: CatalogEntry): boolean => c.id === 'custom' || c.id === 'parts';
  // Colors: the model's swatches and a custom one (the color picker); a picked color practically equal to a swatch (ΔE < 3) selects that
  // Real materials (D-143): what the item's own colour is drawn in — its own surface, or "Auto" (the one its colour or its kind
  // means). Each swatch is the surface in the item's colour. Soft furniture offers fabrics and leathers, the rest woods,
  // stones, metal and leathers. A wood or a stone chosen takes its own colour, to be tinted from there with the colours.
  // Two rows of kinds, so twenty swatches never make one long row: woods, then metal and leathers after a gap; stones below.
  // Soft furniture: fabrics, leathers below.
  const materialRows = (c: CatalogEntry): string[][][] =>
    c.colors?.includes('linen')
      ? [[surfacesOfKind('fabric')], [surfacesOfKind('leather')]]
      : [
          [surfacesOfKind('wood'), surfacesOfKind('metal'), surfacesOfKind('leather')],
          [surfacesOfKind('stone')],
        ];
  // The swatch on hover, large, with its name (ui.ts pictureTip): what the material is, read without a click.
  const PREVIEW_PX = 112;
  const materialPreview = (key: string, tint: string): Node => {
    const picture = surfaceSwatch(key, tint, PREVIEW_PX);
    const look = picture ? `background-image:url(${picture})` : `background:${tint}`;
    return el(
      `<span class="mat-tip"><span class="mat-tip-pic" style="${look}"></span><b>${esc(t(SURFACES[key].label))}</b></span>`,
    );
  };
  const materialSwatch = (key: string, tint: string, on: boolean): HTMLElement => {
    const picture = surfaceSwatch(key, tint);
    const look = picture ? `background-image:url(${picture});background-size:cover` : `background:${tint}`;
    const swatch = el(
      `<button class="sw tex ${on ? 'on' : ''}" aria-label="${esc(t(SURFACES[key].label))}" style="${look}"></button>`,
    );
    pictureTip(swatch, () => materialPreview(key, tint));
    return swatch;
  };
  // The rows of swatches beside "Auto": each row its kinds, a gap between two kinds.
  const swatchRows = (rows: string[][][], swatch: (key: string) => HTMLElement): HTMLElement => {
    const box = el(`<div class="mat-rows"></div>`);
    for (const kinds of rows) {
      const row = el(`<div class="mat-row"></div>`);
      for (const keys of kinds) {
        const group = el(`<span class="mat-group"></span>`);
        for (const key of keys) group.append(swatch(key));
        if (keys.length) row.append(group);
      }
      box.append(row);
    }
    return box;
  };
  function materialLine(f: FurnitureItem, c: CatalogEntry): HTMLElement {
    const line = el(`<div class="line opts mats"><small>${t('Material')}</small></div>`);
    const own = isSurface(f.tex) ? f.tex : null;
    const auto = el(
      `<button class="chip ${own ? '' : 'on'}" title="${t('Chosen by the kind of item and its color')}">${t('Auto|material')}</button>`,
    );
    auto.onclick = () => {
      if (!own) return;
      delete f.tex;
      ed.commit();
    };
    line.append(auto);
    const tint = cssHex(hexOf(f.color || c.color));
    const swatchOf = (key: string): HTMLElement => {
      const swatch = materialSwatch(key, tint, key === own);
      swatch.onclick = () => {
        if (key === own) return;
        f.tex = key;
        if (SURFACES[key].kind === 'wood' || SURFACES[key].kind === 'stone') f.color = surfaceOwnColor(key);
        ed.commit();
      };
      return swatch;
    };
    line.append(swatchRows(materialRows(c), swatchOf));
    return line;
  }
  // the fronts' style: one for the group in this room, as a kitchen's worktop — every kitchen unit there gets it (every
  // built-in wardrobe for a wardrobe)
  function frontsLine(f: FurnitureItem, group: FrontsGroup): HTMLElement {
    const styles = FRONT_STYLES[group];
    const line = el(`<div class="line opts"><small>${t('Fronts|furniture')}</small></div>`);
    const current = styles.some(([key]) => key === f.fronts) ? f.fronts : 'plain';
    const room = roomAt(plan(), [f.x, f.y]);
    for (const [key, name] of styles) {
      const chip = el(`<button class="chip ${key === current ? 'on' : ''}">${esc(name)}</button>`);
      chip.onclick = () => {
        if (key === current) return;
        for (const g of plan().furniture) {
          const sameRoom = g === f || (room && roomAt(plan(), [g.x, g.y]) === room);
          if (byId(g.model)?.fronts !== group || !sameRoom) continue;
          if (key === 'plain') delete g.fronts;
          else g.fronts = key;
        }
        ed.commit();
      };
      line.append(chip);
    }
    return line;
  }
  // the style of a model whose variants say something else (a sofa bed: folded or unfolded; a plant: its pot); the first
  // style is no field
  function styleLine(f: FurnitureItem, styles: [key: string, name: string][], label?: string): HTMLElement {
    const line = el(`<div class="line opts"><small>${esc(label ?? t('Style|furniture'))}</small></div>`);
    const stored = styles.find(([key]) => key === f.style);
    const current = stored ? stored[0] : styles[0][0];
    for (const [key, name] of styles) {
      const chip = el(`<button class="chip ${key === current ? 'on' : ''}">${esc(name)}</button>`);
      chip.onclick = () => {
        if (key === current) return;
        if (key === styles[0][0]) delete f.style;
        else f.style = key;
        ed.commit();
      };
      line.append(chip);
    }
    return line;
  }
  // An item added to a room where the others of its group have their fronts in a style (a kitchen's units) takes that style.
  function takeRoomFronts(f: FurnitureItem): void {
    const group = byId(f.model)?.fronts;
    if (!group) return;
    const room = roomAt(plan(), [f.x, f.y]);
    if (!room) return;
    const styled = plan().furniture.find(
      g => g.fronts && byId(g.model)?.fronts === group && roomAt(plan(), [g.x, g.y]) === room,
    );
    if (styled) f.fronts = styled.fronts;
  }
  // the worktop's material: one for the whole kitchen, as its colour
  function worktopMaterialLine(f: FurnitureItem, room: ReturnType<typeof roomAt>): HTMLElement {
    const line = el(`<div class="line opts mats"><small>${t('Worktop material')}</small></div>`);
    const own = isSurface(f.topTex) ? f.topTex : null;
    const setTex = (key: string | null): void => {
      for (const g of plan().furniture)
        if (byId(g.model)?.tops && (g === f || (room && roomAt(plan(), [g.x, g.y]) === room))) {
          if (key) {
            g.topTex = key;
            g.top = surfaceOwnColor(key);
          } else delete g.topTex;
        }
      ed.commit();
    };
    const auto = el(`<button class="chip ${own ? '' : 'on'}">${t('Auto|material')}</button>`);
    auto.onclick = () => own && setTex(null);
    line.append(auto);
    const tint = isHex(f.top) ? f.top : cssHex(TOPS[isWorktop(f.top) ? f.top : 'stone'][1]);
    const swatchOf = (key: string): HTMLElement => {
      const swatch = materialSwatch(key, own ? tint : surfaceOwnColor(key), key === own);
      swatch.onclick = () => key !== own && setTex(key);
      return swatch;
    };
    line.append(swatchRows([[surfacesOfKind('stone')], [surfacesOfKind('wood')]], swatchOf));
    return line;
  }
  // A pattern of the item's two colors (a rug's tiles, stripes, patches…) as chips, its own look first as "Plain"; a pattern the
  // model does not have reads as Plain. A pattern of its own (patSpec, set by the AI build) shows as a chosen "Custom" chip at
  // the end; picking another chip drops it (⌘Z brings it back).
  function patternLine(f: FurnitureItem, patterns: [key: string, name: string][]): HTMLElement {
    const line = el(`<div class="line opts"><small>${t('Pattern')}</small></div>`);
    const custom = hasOwnPattern(f);
    const current = custom ? CUSTOM_PATTERN : patterns.some(([key]) => key === f.pat) ? f.pat : undefined;
    const choices: [string | undefined, string][] = [[undefined, t('Plain')], ...patterns];
    if (custom) choices.push([CUSTOM_PATTERN, t('Custom')]);
    for (const [key, name] of choices) {
      const chip = el(`<button class="chip ${key === current ? 'on' : ''}">${esc(name)}</button>`);
      chip.onclick = () => {
        if (key === current) return;
        delete f.patSpec;
        if (key) f.pat = key;
        else delete f.pat;
        ed.commit();
      };
      line.appendChild(chip);
    }
    return line;
  }
  // swatch. key: 'color', or 'color2' — a rug's border; not set, it is a shade darker than the field: the first swatch, split in two.
  function swatches(f: FurnitureItem, c: CatalogEntry, key: 'color' | 'color2'): HTMLElement[] {
    const two = key === 'color2';
    const cur = two ? f.color2 : (f.color ?? c.color);
    const keys: string[] = colorsOf(c);
    const hex = (k: string): number => colorOf(c, k)?.[1] ?? hexOf(k);
    const out: HTMLElement[] = [];
    const set = (v: string | null): void => {
      if (v === cur) return;
      if (v == null) delete f[key];
      else f[key] = v;
      ed.commit();
    };
    const main = hex(f.color ?? c.color);
    const auto = shadeHex(main, 0.78);
    // only a rug's border is a shade darker by itself; a bed's bedding, a chair's upholstery, a garden chair's cushions each
    // have their own (furniture3d.ts)
    const autoTitle =
      f.model === 'rug' ? t('A shade darker than the rug') : t('Chosen by the kind of item and its color');
    if (two) {
      const b = el(
        `<button class="sw ${cur ? '' : 'on'}" title="${autoTitle}" style="background:linear-gradient(135deg,${cssHex(main)} 50%,${cssHex(auto)} 50%)"></button>`,
      );
      b.onclick = () => set(null);
      out.push(b);
    }
    for (const k of keys) {
      // the keys a catalog entry offers are its swatches (catalog COLORS)
      const b = el(
        `<button class="sw ${k === cur ? 'on' : ''}" title="${esc(colorOf(c, k)![0])}" style="background:${cssHex(hex(k))}"></button>`,
      );
      b.onclick = () => set(k);
      out.push(b);
    }
    const own = isHex(cur);
    const pk = el(
      `<label class="sw own ${own ? 'on' : ''}" title="${t('Custom color')}"${own ? ` style="background:${cur}"` : ''}><input type="color" value="${own ? cur.toLowerCase() : cssHex(cur ? hex(cur) : auto)}"></label>`,
    );
    // the input is in the markup above
    pk.querySelector('input')!.onchange = e =>
      set(
        snapColor(
          (e.target as HTMLInputElement).value,
          keys.map(k => [k, hex(k)]),
        ),
      );
    out.push(pk);
    return out;
  }
  // a material's swatches come as its pictures are decoded: the open panel shows them then
  let swatchesWaited = false;
  onSurfaceLoad(() => {
    if (!swatchesWaited || !find(sel().furn)) return;
    swatchesWaited = false;
    requestAnimationFrame(ctxPanel);
  });
  // The panel's lines of choices under its first line share one column of labels ("Colour", "Material", "Worktop"…), each
  // label beside the first row of its choices; a line of choices without a label (variants, patterns) starts at the choices.
  // The exact size and a warning keep their own full lines.
  function labelColumn(lines: HTMLElement[]): HTMLElement[] {
    const [head, ...rest] = lines;
    const out: HTMLElement[] = [head];
    let props: HTMLElement | null = null;
    for (const line of rest) {
      const choices = line.matches('.line.opts') && !line.querySelector(':scope > small.warn');
      if (!choices) {
        props = null;
        out.push(line);
        continue;
      }
      if (!props) {
        props = el(`<div class="props"></div>`);
        out.push(props);
      }
      const first = line.firstElementChild;
      const label = first?.tagName === 'SMALL' ? first : el(`<small></small>`);
      label.classList.add('prop-l');
      const value = el(`<div class="prop-v"></div>`);
      value.append(...[...line.childNodes].filter(n => n !== label));
      line.classList.add('prop');
      line.replaceChildren(label, value);
      props.append(line);
    }
    return out;
  }
  function ctxPanel(): void {
    swatchesWaited = true;
    const f = find(sel().furn);
    if (!f) {
      ed.showCtx(null);
      return;
    }
    const c = modelOf(f);
    const cm = (x: number): number => Math.round(x * 100);
    // the arrows' key is in the name's tooltip (D-022); a built-in run follows its walls and is not nudged
    const nudgeTip = isRun(f) ? '' : ` title="${t('Arrows move it: 1 cm, with Shift 10 cm')}"`;
    const line = el(`<div class="line"><b${nudgeTip}>${esc(c.name)}</b></div>`);
    // a custom item and one from parts (the AI build) have their own name instead of the catalog one
    if (named(c)) {
      const nm = el<HTMLInputElement>(
        `<input class="nm" value="${esc(f.name || '')}" placeholder="${t('Name it')}" title="${t('Item name')}">`,
      );
      nm.onkeydown = e => {
        e.stopPropagation();
        if (e.key === 'Enter') nm.blur();
      };
      nm.onchange = () => {
        const t = nm.value.trim();
        if (t) f.name = t;
        else delete f.name;
        ed.commit();
      };
      line.firstChild!.replaceWith(nm); // the name in the line's markup
    }
    // stacked on top of each other — a switch instead of the name: bottom to top, the selected one highlighted (the owner: a hanging one cannot be selected by click)
    const stack = stackOf(plan(), f);
    if (stack.length > 1) {
      const seg = el(
        `<span class="stack" title="${t('Stacked on top of each other — choose which one to edit')}"></span>`,
      );
      const own = line.firstChild!; // the line starts with the name
      for (const g of stack) {
        if (g === f && named(c)) {
          seg.append(own);
          continue;
        }
        const b = el(`<button class="chip ${g === f ? 'on' : ''}">${esc(nameOf(g))}</button>`);
        b.onclick = () => {
          if (g !== f) {
            more = false;
            ed.select('furn', g.id);
          }
        };
        seg.append(b);
      }
      line.prepend(seg);
      if (own.parentNode === line) own.remove();
    }
    const rot = el(`<button class="ib" title="${t('Rotate 90° (R)')}">${icon('rotate', 15)}</button>`);
    rot.onclick = () => {
      f.rot = (f.rot + 90) % 360;
      turnedByHand.add(f.id);
      ed.commit();
    };
    const del = el(`<button class="ib bad" title="${t('Remove (Delete)')}">${icon('trash', 15)}</button>`);
    del.onclick = () => {
      plan().furniture = plan().furniture.filter(x => x !== f);
      sel().furn = null;
      ed.commit();
    };
    if (!isRun(f)) line.append(el('<span class="sep"></span>'), rot);
    if (c.mirror) {
      const mb = el(
        `<button class="ib ${f.mx ? 'on' : ''}" title="${t('Mirror: left or right')}">${icon('swap', 15)}</button>`,
      );
      mb.onclick = () => {
        f.mx = !f.mx;
        if (!f.mx) delete f.mx;
        ed.commit();
      };
      line.append(mb);
    }
    const lines = [line];
    // red on the plan: why, first in its panel (the walks of 12.12: a red wardrobe and bath with no reason in sight); a door it
    // blocks has its zone drawn red on the plan (draw.ts)
    const why = ed.conflicts.get(f.id);
    if (why)
      lines.push(
        el(
          `<div class="line opts conflict-why"><small class="warn">${icon('alert', 13)} ${esc(t('“{0}” {1}', nameOf(f), why))}</small></div>`,
        ),
      );
    // the item's colour on a line of its own, the material right under it: each swatch of the material is drawn in that colour
    if (c.kind === 'gen' && c.color) {
      const colour = el(`<div class="line opts"><small>${t('Color')}</small></div>`);
      colour.append(...swatches(f, c, 'color'));
      lines.push(colour);
    }
    // an item from parts (the AI build's) has a material for each part (parts.ts): one for the whole would change nothing
    if ((c.kind === 'gen' && c.id !== 'parts') || c.run) lines.push(materialLine(f, c));
    // a model this catalog does not have (a newer editor's, a broken file's): it is a plain box, and says so
    if (c.kind === UNKNOWN_KIND)
      lines.push(
        el(
          `<div class="line opts"><small class="warn">${esc(t('Unknown model “{0}”: drawn as a box', f.model))}</small></div>`,
        ),
      );
    if (c.pats) lines.push(patternLine(f, c.pats));
    if (c.color2) {
      // a rug's second color: its border, or with a pattern the pattern's second color; a bed's: its bedding; a chair's or a
      // bar stool's: its upholstery; a garden chair's, sofa's, armchair's or sun lounger's: its cushions
      const patterned = hasOwnPattern(f) || !!c.pats?.some(([key]) => key === f.pat);
      let label = patterned ? t('Second color') : t('Border');
      if (f.model === 'bed') label = t('Bedding');
      if (f.model === 'chairCushion' || f.model === 'barStool') label = t('Upholstery');
      if (['patioChair', 'patioSofa', 'patioLoungeChair', 'sunLounger'].includes(f.model))
        label = t('Cushions');
      const bl = el(`<div class="line opts"><small>${esc(label)}</small></div>`);
      bl.append(...swatches(f, c, 'color2'));
      lines.push(bl);
    }
    // a staircase's shape: straight, L, U (stairs-ui.ts)
    if (isStairs(f)) lines.push(stairsShapeLine(ed, f));
    if (c.vars) {
      const vl = el(`<div class="line opts"><small>${t('Type|furniture variant')}</small></div>`);
      // variants of one object — as chips, like for a strip; a variant the model no longer has reads as its first
      const stored = c.vars.find(q => q[0] === f.v);
      const cur = stored ? stored[0] : c.vars[0][0];
      for (const [k, n] of c.vars) {
        const b = el(`<button class="chip ${k === cur ? 'on' : ''}">${esc(n)}</button>`);
        b.onclick = () => {
          if (k === cur) return;
          // a sofa bed unfolded — deeper toward the front, the backrest stays at the wall
          // a variant may have its own sizes ({w,d,h}: a top-loading washer is narrower, a folded dryer rack is thinner) — the back stays at the wall
          // inside `if (c.vars)`; x is a variant key: the chip's or the current one
          const opt = (x: string): number | VariantSize | undefined => c.vars!.find(q => q[0] === x)![2];
          // the same call as the check
          const ext = (x: string): number => (typeof opt(x) === 'number' ? (opt(x) as number) : 0);
          const to = opt(k);
          let dd = ext(k) - ext(cur);
          if (to && typeof to === 'object') {
            for (const q of ['w', 'h'] as const) if (to[q]) f[q] = to[q];
            if (to.d) {
              dd = to.d - f.d;
            }
            if (to.z != null) {
              if (Math.abs(to.z - (c.lift ?? 0)) < 0.001) delete f.z;
              else f.z = to.z;
            }
          }
          if (dd) {
            const [, fz] = axes(f);
            f.d = +(f.d + dd).toFixed(3);
            f.x = +(f.x + (fz[0] * dd) / 2).toFixed(4);
            f.y = +(f.y + (fz[1] * dd) / 2).toFixed(4);
          }
          f.v = k;
          ed.commit();
        };
        vl.appendChild(b);
      }
      lines.push(vl);
    }
    const heater = supportsHeatingSignal(c.id);
    const garden = gardenLightIds.has(c.id);
    const isLiveThing = c.id === 'parts' && isLive(f.parts);
    if (smartIds.has(c.id) || heater || isLiveThing) {
      const label = el('<label class="line opts"></label>');
      const caption = el('<small></small>');
      caption.textContent =
        c.id === 'radiator'
          ? t('Radiator valve')
          : heater
            ? t('Heating level')
            : garden
              ? t('Home Assistant light')
              : isLiveThing
                ? t('Sensor or switch (optional)')
                : t('Status entity');
      const select = document.createElement('select');
      select.style.cssText = 'max-width:100%;min-width:0';
      select.add(new Option(t('None'), ''));
      const entities = ed.ha.entities();
      const choices = heater
        ? heatingSources(entities, roomAt(plan(), [f.x, f.y])?.area)
        : garden
          ? entities.filter(e => lightEntity(e.entity))
          : entities;
      if (isLiveThing) {
        // only what the thing has a place for (live-places.ts), its room's own first
        const names = signalNames(ed.ha, f.parts, roomAt(plan(), [f.x, f.y])?.area);
        for (const [entity, label] of Object.entries(names)) select.add(new Option(label, entity));
      } else
        for (const entity of choices)
          select.add(new Option(entity.name + ' · ' + entity.entity, entity.entity));
      if (f.displayEntity && ![...select.options].some(o => o.value === f.displayEntity))
        select.add(new Option(f.displayEntity, f.displayEntity));
      select.value = f.displayEntity ?? '';
      select.onchange = () => {
        if (select.value) f.displayEntity = select.value;
        else delete f.displayEntity;
        ed.commit();
      };
      label.append(caption, select);
      lines.push(label);
    }
    if (c.id === 'picture') {
      const upload = el('<div class="line opts"></div>');
      const button = el('<button class="chip"></button>');
      button.textContent = t('Use photo');
      const file = document.createElement('input');
      file.type = 'file';
      file.accept = 'image/jpeg,image/png,image/webp';
      button.onclick = () => file.click();
      file.onchange = async () => {
        const photo = file.files?.[0];
        if (!photo) return;
        try {
          const result = await readPrint(photo, f.w / f.h);
          if (!plan().furniture.includes(f)) return;
          f.printRGB = result;
          ed.commit();
        } catch {
          button.textContent = t('Try again');
        }
      };
      upload.append(button);
      if (f.printRGB) {
        const clear = el('<button class="chip"></button>');
        clear.textContent = t('Reset');
        clear.onclick = () => {
          delete f.printRGB;
          ed.commit();
        };
        upload.append(clear);
      }
      lines.push(upload);
    }
    if (c.styles) lines.push(styleLine(f, c.styles, c.stylesLabel));
    if (c.fronts) lines.push(frontsLine(f, c.fronts));
    // the worktop: one for the whole kitchen — every unit with a worktop in this room gets it; a swatch or a custom colour, a
    // picked colour practically one of the swatches (ΔE < 3) is that swatch
    if (c.tops) {
      const tl = el(`<div class="line opts"><small>${t('Worktop')}</small></div>`);
      const cur = isWorktop(f.top) || isHex(f.top) ? f.top : 'stone';
      const room = roomAt(plan(), [f.x, f.y]);
      const setTop = (k: string): void => {
        if (k === cur) return;
        for (const g of plan().furniture)
          if (byId(g.model)?.tops && (g === f || (room && roomAt(plan(), [g.x, g.y]) === room))) {
            if (k === 'stone') delete g.top;
            else g.top = k;
          }
        ed.commit();
      };
      for (const [k, [n, hex]] of Object.entries(TOPS)) {
        const b = el(
          `<button class="sw ${k === cur ? 'on' : ''}" title="${esc(n)}" style="background:${cssHex(hex)}"></button>`,
        );
        b.onclick = () => setTop(k);
        tl.appendChild(b);
      }
      const own = isHex(cur);
      const pk = el(
        `<label class="sw own ${own ? 'on' : ''}" title="${t('Custom color')}"${own ? ` style="background:${cur}"` : ''}><input type="color" value="${own ? cur.toLowerCase() : cssHex(TOPS[cur]?.[1] ?? TOPS.stone[1])}"></label>`,
      );
      // the input is in the markup above
      pk.querySelector('input')!.onchange = e =>
        setTop(
          snapColor(
            (e.target as HTMLInputElement).value,
            Object.entries(TOPS).map(([k, [, hex]]): [string, number] => [k, hex]),
          ),
        );
      tl.appendChild(pk);
      lines.push(tl);
      lines.push(worktopMaterialLine(f, room));
    }
    if (c.kind === 'gen') {
      const mb = el(
        `<button class="ib ${more ? 'on' : ''}" title="${t('Exact size')}">${icon('more', 15)}</button>`,
      );
      mb.onclick = () => {
        more = !more;
        ctxPanel();
      };
      line.append(mb);
      if (more) {
        const ml = el(`<div class="line more"></div>`);
        for (const [k, l, i] of [
          ['w', t('W'), 0],
          ['d', t('D'), 1],
          ['h', t('H'), 2],
        ] as const) {
          const lab = el(`<label>${l}<input type="number" step="5" value="${cm(f[k])}"></label>`);
          const x = lab.querySelector('input')!; // in the markup above
          x.onkeydown = e => e.stopPropagation();
          x.onchange = () => {
            // the height: up to the model's limit, and a floor-to-ceiling one up to the plan's own ceiling (heightLimit)
            const most = i === 2 ? heightLimit(c, plan()) : c.max[i];
            const val = +Math.max(c.min[i], Math.min(most, (+x.value || 0) / 100)).toFixed(3);
            // for a built-in cabinet the width is the length along the walls: the end goes further along the outline (and around the corner)
            if (isRun(f) && k === 'w') {
              const g: RunGeo | null = runGeo(plan(), f);
              if (g) runSet(plan(), f, g.room, g.R, g.sa, g.L + val - f.w);
            } else {
              f[k] = val;
              // round: as long as it is wide
              if (isSpiral(f) && k !== 'h') f.w = f.d = val;
              if (isRun(f)) syncRun(plan(), f);
            }
            ed.commit();
          };
          ml.appendChild(lab);
        }
        if ('lift' in c) {
          const lab = el(
            `<label title="${t('Bottom edge above floor')}">${t('Above floor')}<input type="number" step="5" value="${cm(zOf(f))}"></label>`,
          );
          const x = lab.querySelector('input')!; // in the markup above
          x.onkeydown = e => e.stopPropagation();
          x.onchange = () => {
            const z = +Math.max(0, Math.min(ceilingOf(plan()) - f.h, (+x.value || 0) / 100)).toFixed(3);
            // 'lift' in c (above)
            if (Math.abs(z - c.lift!) < 0.001) delete f.z;
            else f.z = z;
            ed.commit();
          };
          ml.appendChild(lab);
        }
        ml.appendChild(el(`<small>${t('cm')}</small>`));
        lines.push(ml);
      }
    } else line.append(el(`<small>${t('{0}×{1} cm', cm(f.w), cm(f.d))}</small>`));
    // a piece Home Assistant knows of: what a press on its device does
    const entity = entityOfItem(plan(), f);
    if (entity) line.append(pressGear(ed, {room: roomAt(plan(), [f.x, f.y])?.id ?? null, device: entity}));
    line.append(del);
    ed.showCtx(labelColumn(lines));
  }
  m.anchor = () => {
    // A card in hand: the last item's panel goes away, the click that places the next one is the plan's (the walks of 12.12:
    // the panel by each new item took the next click, and nothing was placed)
    if (placing?.click) return null;
    const f = find(sel().furn);
    if (!f) return null;
    if (isRun(f)) {
      const b = runBox(f);
      return b && [b[0], b[1], b[2], b[3]];
    }
    const cs = corners(f);
    const xs = cs.map(q => q[0]);
    const ys = cs.map(q => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  m.status = () => '';
  // ---------- “Furniture” wizard step ----------
  // Between “Link rooms” and “Lights” (the owner: lighting is often on furniture — the kitchen plinth, under cabinets, under the bed).
  // Short: place the furniture (lighting is not mentioned in the text — the owner: unclear what it is), not ready — “For later”. When on — the project has ui.wiz[id] = {furn:true}.
  const wizOn = (): boolean => !!ed.wizard?.get(plan().id)?.furn;
  m.wizardOn = wizOn;
  let stepKey: string | null = null;
  m.reset = () => {
    homePictures.clear();
    furnishedRoom = null;
    query = '';
    cat = t('All');
    stepKey = null;
    placing = null;
    openGroup = null;
    tilesScroll = 0;
    popularWhole = false;
  };
  function stepBanner(): void {
    if (!wizOn()) {
      if (stepKey != null) {
        stepKey = null;
        if (ed.stepNow()?.mode === m) ed.step(null);
      }
      return;
    }
    const has = plan().furniture.length > 0;
    const key = has + '|' + !!placing?.click;
    if (stepKey === key && ed.stepNow()?.mode === m) return;
    stepKey = key;
    ed.step(
      `${t('Place furniture from the catalog.')}<small>${t('Select an item, then click the plan. You can also drag it.')}</small><small>${t('No need to add everything now — you can add more later.')}</small>`,
      [[has ? t('Done') : t('For later'), () => ed.path.after('furniture', {defer: !has}), has]],
      null,
      {id: 'furniture', short: placing?.click ? t('Click the plan to place the item.') : undefined},
    );
  }
  return m;
}
