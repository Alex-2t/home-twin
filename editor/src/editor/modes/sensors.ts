// The “Sensors” mode (D-033): which Home Assistant sensors to show on the walls and where — like with lights, each has its own place.
// On the left — sensors by area: climate (temperature, humidity, CO₂, PM2.5) right away, the other numeric ones — under “All sensors”.
// Any row is dragged to any wall, on the plan or in 3D; the reading shows there while it is carried. A click on a row puts it on a
// wall of its area's room (the place is automatic — next to the room's other sensors); one with no room to go to waits for a click on
// a wall. A question “Which room is it in?” was there before: the hint said “click a wall”, a click asked about an area (the owner,
// 2026-12-24). The room's area goes to a sensor that has none in HA only by a button of its panel.
// On the plan, at the wall, a marker and a badge with numbers: drag along the walls of any room (the sensor moves into it and stays
// where it was put) or onto another one's number — it lands below it in a column (S.under); a click selects it: own label, number
// color, size, “Auto position”, remove.
// Wizard step: the “Sensors on walls” item in “Finishing touches” (begin, D-039) — the suggested ones are placed automatically.
import {t} from '../../i18n/i18n.ts';
import {nudgeWords} from '../../core/units.ts';
import {segDist, pointIn} from '../../core/geometry.ts';
import {wallRuns} from '../../core/open-plan.ts';
import {
  METRICS,
  isClimate,
  metricOf,
  recommend,
  missingRecommended,
  roomOfArea,
  whyNot,
  orphans,
  rowNames,
  SIZES,
  INKS,
  PLATES,
} from '../../core/sensors.ts';
import {$, el, esc, section} from '../ui.ts';
import {icon} from '../icons.ts';
import {FONT, pal} from '../draw.ts';
import {roomById} from '../../core/plan.ts';
import {listDrag} from '../list-drag.ts';
import type {ListPointer} from '../list-drag.ts';
import {columnOf, keepRow, keptAt, wallPointOf, withCarried} from '../sensor-carry.ts';
import type {Carry} from '../sensor-carry.ts';
import {separatePlates} from '../sensor-plates.ts';
import {moved, nearestOnOutline} from '../nudge.ts';
import type {HaSensor, Plan, PlanSensor, Point, Room, SensorContext, Vector} from '../../core/types.ts';
import type {PlanView2d} from '../view2d.ts';
import type {PlacedSensor} from '../../core/sensors.ts';
import type {CanvasPoint, Editor, PlanPointer, Selection, SensorsMode} from '../editor-types.ts';

/** The nearest wall point (wallAt): the distance to it, its room, the wall's direction and the point, metres. */
interface SensorWall {
  d: number;
  room: Room;
  u: Vector;
  q: Point;
}

/**
 * A reading carried to a wall: its badge dragged on the plan, its row dragged from the list, or a click on a wall awaited. One from
 * the list that is on no wall yet (S) is not in the plan until it is let go. start: where the press was; cur: where the pointer is
 * on the plan's canvas (null: not over the plan); grab: the pointer's offset from the badge; wall: the wall it would go on; on: the
 * reading it would hang below, since the pointer was at stackAt; skip: the one it just came off.
 */
interface SensorDrag {
  S: PlanSensor;
  start: CanvasPoint;
  grab: CanvasPoint;
  moved?: boolean;
  cur?: CanvasPoint | null;
  wall?: SensorWall | null;
  on?: string | null;
  stackAt?: CanvasPoint;
  skip?: string | null;
}

/** How far the pointer goes from where a reading hung itself below another, canvas pixels, before it comes off. */
const UNSTACK_PX = 36;
/** A point of the 3D this close to a wall (metres) is on it, though it is in no room: the wall's top or its outer face. */
const ON_WALL_METRES = 0.5;
/** A point of the 3D lower than this (metres) is of a floor below, or of the ground. */
const BELOW_FLOOR_METRES = -0.1;
/** The carried reading's plate and digits in the 3D: the editor's accent. */
const CARRIED_PLATE = '#4f46e5';
const CARRIED_INK = '#ffffff';
/** A press on the 3D that moved less than this, CSS pixels, is a click: more turns the home. */
const CLICK_SLOP = 5;

/** A row's icon by what the sensor measures. */
const SENSOR_ICONS: Record<string, string> = {
  temperature: 'thermo',
  humidity: 'droplet',
  moisture: 'droplet',
  carbon_dioxide: 'cloud',
  pm25: 'wind',
  pm10: 'wind',
  pm1: 'wind',
  aqi: 'wind',
  illuminance: 'sun',
  power: 'zap',
  energy: 'zap',
};
const iconOf = (s: HaSensor): string => SENSOR_ICONS[s.cls ?? ''] ?? 'gauge';

/** A marker on the wall under the pointer: the sensor and its ends on the canvas (x0, y0, x1, y1). */
interface MarkerHit {
  id: string;
  seg: [number, number, number, number];
}

/** A badge under the pointer: the sensor, its centre and angle, half its length and height, and its box (canvas pixels). */
interface PlateHit {
  id: string;
  seg?: undefined;
  X: number;
  Y: number;
  ang: number;
  hw: number;
  hh: number;
  X0: number;
  Y0: number;
  X1: number;
  Y1: number;
}

type SensorHit = MarkerHit | PlateHit;

/** A box on the canvas: [x0, y0, x1, y1]. */
type CanvasBox = [number, number, number, number];

/** A badge laid out on the canvas: its spot, its length and angle, and its centre. */
interface PlateItem {
  sp: PlacedSensor;
  L: number;
  ang: number;
  X: number;
  Y: number;
}

/**
 * A column of badges at one marker, as sensor-plates.ts moves it: the wall's normal on screen, whether the wall is horizontal,
 * the two layouts (flat: text horizontal, turn: across the wall) and the one used (items), the widest badge, the wall's ends and
 * its x range on screen, and the offset the badges are moved by.
 */
interface PlateBlock {
  n: Vector;
  horiz: boolean;
  flat: PlateItem[];
  turn: PlateItem[];
  W: number;
  wall: [CanvasPoint, CanvasPoint];
  wx: [number, number];
  items: PlateItem[];
  o: [number, number];
  box(): CanvasBox;
}

/** Neighbouring columns on a horizontal wall that stand together: their total width and their left edge (x). */
interface PlateStack {
  bs: PlateBlock[];
  W: number;
  l: number;
}

export function sensorsMode(ed: Editor): SensorsMode {
  const m = {id: 'sensors'} as SensorsMode; // its members are set below, before app.ts calls any
  let drag: SensorDrag | null = null;
  let hits: SensorHit[] = [];
  let all = false;
  let stepKey: string | null = null;
  /** The sensor clicked in the list that has no room to go to: the next click on a wall puts it there. */
  let placing: HaSensor | null = null;
  let lastMoved: string | null = null;
  const plan = (): Plan => ed.plan;
  const sel = (): Selection => ed.sel;
  const v = (): PlanView2d => ed.v;
  const ctx = (): SensorContext => ed.sensorCtx();
  const find = (id: string | null | undefined): PlanSensor | null | undefined =>
    id ? plan().sensors.find(S => S.id === id) : null;
  const shown = (e: string): PlanSensor | undefined => plan().sensors.find(S => S.entity === e);
  const newId = (): string => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const info = (S: PlanSensor | null | undefined): HaSensor | undefined =>
    ctx().sensors.find(s => s.entity === S?.entity);
  const val = (s: HaSensor): string => {
    const x = ctx().state(s.entity);
    return x == null ? '—' : metricOf(s).text(x, s.unit);
  };
  const order = (s: HaSensor): number => {
    const i = METRICS.findIndex(m => m.cls === s.cls);
    return i < 0 ? 99 : i;
  };

  // the nearest wall point: in the room under the pointer, otherwise of the nearest room
  function wallAt(p: Point): SensorWall | null {
    const rooms = plan().rooms.filter(r => !r.solid);
    const inR = rooms.find(r => pointIn(p, r.polygon));
    let best: SensorWall | null = null;
    for (const r of inR ? [inR] : rooms) {
      for (const {a, b} of wallRuns(plan(), r)) {
        const [d, t] = segDist(p, a, b);
        if (!best || d < best.d) {
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          best = {
            d,
            room: r,
            u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
            q: [+(a[0] + (b[0] - a[0]) * t).toFixed(3), +(a[1] + (b[1] - a[1]) * t).toFixed(3)],
          };
        }
      }
    }
    return best;
  }
  const newSensor = (s: HaSensor, room = ''): PlanSensor => ({id: newId(), entity: s.entity, room});
  // on a wall of the room, beside its other readings
  function put(s: HaSensor, room: Room): void {
    const S = newSensor(s, room.id);
    plan().sensors.push(S);
    sel().sensor = S.id;
    placing = null;
    ed.commit();
  }
  // the device's other climate readings that are on no wall (a thermometer with humidity): offered beside this one
  const companions = (s: HaSensor): HaSensor[] =>
    s.device
      ? ctx().sensors.filter(
          x => x !== s && x.device === s.device && isClimate(x) && !x.cat && !x.hidden && !shown(x.entity),
        )
      : [];
  function remove(S: PlanSensor): void {
    for (const x of plan().sensors)
      if (x.under === S.id) {
        if (S.under) x.under = S.under;
        else {
          delete x.under;
          if (S.at && !x.at) x.at = S.at;
        }
      }
    plan().sensors = plan().sensors.filter(x => x !== S);
    if (sel().sensor === S.id) sel().sensor = null;
    ed.commit();
  }
  // a click on a row: one on a wall is selected there; one that has a room goes on its wall; one with no room waits for a wall
  function clickRow(s: HaSensor): void {
    const S = shown(s.entity);
    const room = roomOfArea(plan(), s.area);
    if (!S && room) {
      put(s, room);
      return;
    }
    const again = placing?.entity === s.entity; // a second click on its row: never mind
    dropCarried();
    placing = S || again ? null : s;
    sel().sensor = S?.id ?? null;
    m.refresh();
    ed.draw();
  }

  // ---------- carrying a reading to a wall ----------
  // One way for all: a badge dragged on the plan, a row dragged from the list onto the plan or the 3D, a click on a wall after a
  // click on a row. The plan does not change until the reading is let go: where it would stand is worked out at each move, and
  // the plan and the 3D both show that.
  const carryOf = (d: SensorDrag): Carry | null => {
    const above = find(d.on);
    if (above) return {sensor: d.S, room: above.room, under: above.id};
    return d.wall ? {sensor: d.S, room: d.wall.room.id, at: d.wall.q} : null;
  };
  const carryFrom = (s: HaSensor): SensorDrag => ({
    S: shown(s.entity) ?? newSensor(s),
    start: [0, 0],
    grab: [0, 0],
    moved: true,
    cur: null,
  });
  function showCarried(): void {
    const carry = drag && carryOf(drag);
    const wasShown = !!ed.trialSpots;
    ed.trialSpots = null;
    if (carry) {
      const sensors = withCarried(plan().sensors, carry, ed.spots || []);
      const spots = ed.sensorSpots({...plan(), sensors}, carry.sensor.id);
      // on an accented plate, so that it is seen on any wall while it is carried
      ed.trialSpots = spots.map(spot =>
        spot.id === carry.sensor.id
          ? {...spot, items: spot.items.map(item => ({...item, bg: CARRIED_PLATE, c: CARRIED_INK}))}
          : spot,
      );
    }
    if (ed.trialSpots || wasShown) ed.view.setSensors(ed.trialSpots ?? ed.spots ?? []);
    ed.draw();
  }
  function dropCarried(): void {
    if (!drag && !ed.trialSpots) return;
    drag = null;
    ed.drag = null;
    showCarried();
  }
  /** Over the plan: the badge follows the pointer, over another reading's badge it hangs itself below it. */
  function carryOverPlan(d: SensorDrag, at: CanvasPoint, p: Point): void {
    d.moved = true;
    d.cur = at;
    d.wall = wallAt(p);
    if (d.on) {
      if (Math.hypot(at[0] - d.stackAt![0], at[1] - d.stackAt![1]) < UNSTACK_PX) return; // set with on
      d.skip = d.on;
      d.on = null;
    }
    showCarried();
    const me = badgeOf(d.S.id);
    if (!me) return;
    if (d.skip) {
      const left = badgeOf(d.skip);
      if (!left || !overlap(me, left)) d.skip = null;
    } // just detached — it does not stick to the same one until they separate
    const column = columnOf(plan().sensors, d.S.id);
    const other = hits.find(
      h => !h.seg && h.id !== d.skip && !column.has(h.id) && overlap(me, h as PlateHit),
    );
    if (!other) return;
    d.on = other.id;
    d.stackAt = at;
    showCarried();
  }
  /** The wall under the pointer in the 3D: of the room the point is in, or the wall itself; past the home: none. */
  function wallIn3d(clientX: number, clientY: number): SensorWall | null {
    const hit = ed.view.pick(clientX, clientY);
    if (!hit || hit.height < BELOW_FLOOR_METRES) return null;
    const wall = wallAt(hit.inside);
    const inRoom = plan().rooms.some(room => !room.solid && pointIn(hit.inside, room.polygon));
    return wall && (inRoom || wall.d < ON_WALL_METRES) ? wall : null;
  }
  const in3d = (element: Element | null): boolean =>
    !!element && $('pane-3d').contains(element) && !element.closest('button');
  /** Carries the reading to what is under the pointer; true: over the plan, where its badge follows the pointer. */
  function carryTo(d: SensorDrag, {clientX, clientY}: Pick<ListPointer, 'clientX' | 'clientY'>): boolean {
    const under = document.elementFromPoint(clientX, clientY);
    const canvas = v().cv;
    if (under === canvas) {
      const box = canvas.getBoundingClientRect();
      const at: CanvasPoint = [clientX - box.left, clientY - box.top];
      carryOverPlan(d, at, v().W(at));
      return true;
    }
    d.cur = null;
    d.on = null;
    d.skip = null;
    d.wall = in3d(under) ? wallIn3d(clientX, clientY) : null;
    showCarried();
    return false;
  }
  /** Lets the reading go where it is; false: over no wall, nothing changes. */
  function letGo(): boolean {
    const carry = drag && carryOf(drag);
    drag = null;
    ed.drag = null;
    ed.trialSpots = null;
    if (!carry) {
      m.refresh();
      ed.update();
      return false;
    }
    const sensors = withCarried(plan().sensors, carry, ed.spots || []);
    const i = sensors.findIndex(x => x.id === carry.sensor.id);
    if (sensors[i].at) {
      // Save the free place found with neighbours' priority, not the occupied point under the pointer.
      // After release and reload the sensor order can no longer push a neighbour out.
      const spot = ed.sensorSpots({...plan(), sensors}, carry.sensor.id).find(x => x.id === carry.sensor.id);
      if (spot) sensors[i] = keptAt(sensors[i], spot);
    }
    plan().sensors = sensors;
    lastMoved = carry.sensor.id;
    sel().sensor = carry.sensor.id;
    placing = null;
    ed.commit();
    return true;
  }
  const rowDrag = listDrag<HaSensor>({
    start(s) {
      placing = null;
      sel().sensor = null;
      drag = carryFrom(s);
      ed.showCtx(null);
      makeRoom();
    },
    move: (_s, pointer) => !!drag && carryTo(drag, pointer),
    drop: () => letGo(),
    cancel() {
      dropCarried();
      m.refresh();
    },
    chip: s => `${icon(iconOf(s), 14)}<span>${esc(s.name)}</span><b>${esc(val(s))}</b>`,
  });
  // A sensor waiting for its wall: its badge goes with the mouse over the plan (m.move), and over the 3D and past both here; a
  // click in the 3D puts it on the wall there.
  let pressedAt: CanvasPoint = [0, 0];
  addEventListener('pointerdown', e => (pressedAt = [e.clientX, e.clientY]), {capture: true});
  addEventListener('pointermove', e => {
    if (!placing || ed.mode !== m || e.buttons || e.pointerType === 'touch' || e.target === v().cv) return;
    drag ??= carryFrom(placing);
    carryTo(drag, e);
  });
  addEventListener('click', e => {
    if (!placing || ed.mode !== m || !in3d(e.target as Element)) return;
    if (Math.hypot(e.clientX - pressedAt[0], e.clientY - pressedAt[1]) > CLICK_SLOP) return;
    drag ??= carryFrom(placing);
    carryTo(drag, e);
    if (drag.wall) letGo();
  });

  // ---------- plan ----------
  // A marker on the wall face — where the label is in 3D; a badge with numbers — for sensors standing together (auto position), one for all.
  // Badges: each sensor has its own, at its own marker on the wall (the same place as the label in 3D). The text is horizontal; on a horizontal
  // wall neighbours overlap — they spread along it; if they still do not fit on the wall — they turn across it (along the wall — 20 px),
  // all at once, so the wall is not a mix. The lower ones in a column are farther from the wall, following the top one.
  // A sensor is dragged — it follows the pointer with its lower ones, a dashed line on the wall shows where it will land. It overlaps another one's badge — it immediately
  // lands below it; the pointer moved away — separate again. If they still overlap (small zoom) — the one just moved gives way.
  const PH = 20;
  const VG = 3;
  const pw = (g: CanvasRenderingContext2D, sp: PlacedSensor): number =>
    g.measureText(sp.items[0].text).width + 14;
  function plateAt(
    g: CanvasRenderingContext2D,
    sp: PlacedSensor,
    X: number,
    Y: number,
    ang: number,
    L: number,
  ): void {
    const on = sp.id === sel().sensor || (!!drag?.moved && sp.id === drag.S.id);
    const it = sp.items[0];
    g.save();
    g.translate(X, Y);
    g.rotate(ang);
    g.fillStyle = on ? pal.acc2 : pal.cv;
    g.strokeStyle = on ? pal.acc : pal.wall;
    g.lineWidth = on ? 1.5 : 1;
    g.beginPath();
    g.roundRect(-L / 2, -PH / 2, L, PH, 7);
    g.fill();
    g.stroke();
    g.fillStyle = it.lvl === 2 ? pal.bad : it.lvl === 1 ? pal.warn : on ? pal.acc : pal.label;
    g.fillText(it.text, 0, 4);
    g.restore();
    const c = Math.abs(Math.cos(ang));
    const s = Math.abs(Math.sin(ang));
    const hx = (L / 2) * c + (PH / 2) * s;
    const hy = (L / 2) * s + (PH / 2) * c;
    hits.unshift({
      id: sp.id,
      X: X,
      Y: Y,
      ang,
      hw: L / 2,
      hh: PH / 2,
      X0: X - hx,
      Y0: Y - hy,
      X1: X + hx,
      Y1: Y + hy,
    });
  }
  function column(g: CanvasRenderingContext2D, ss: PlacedSensor[], X: number, Y: number, st: Vector): void {
    ss.forEach((sp, j) => plateAt(g, sp, X + st[0] * j, Y + st[1] * j, 0, pw(g, sp)));
  } // horizontal: dragging
  const floating = (): CanvasPoint | false | null | undefined => drag?.moved && !drag.on && drag.cur;
  m.draw = () => {
    const g = v().ctx;
    const spots = (ed.trialSpots || ed.spots || []).filter(spot => ed.buildings.room(spot.room));
    const fl = floating() ? columnOf(plan().sensors, drag!.S.id) : null; // floating() holds only while a sensor is carried
    hits = [];
    for (const sp of spots) {
      if (fl?.has(sp.id)) continue;
      const a: Point = [sp.c[0] - (sp.u[0] * sp.w) / 2, sp.c[1] - (sp.u[1] * sp.w) / 2];
      const b: Point = [sp.c[0] + (sp.u[0] * sp.w) / 2, sp.c[1] + (sp.u[1] * sp.w) / 2];
      const [AX, AY] = v().S(a);
      const [BX, BY] = v().S(b);
      g.strokeStyle = pal.acc;
      g.globalAlpha = sp.id === sel().sensor ? 0.95 : 0.6;
      g.lineWidth = 3;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(AX, AY);
      g.lineTo(BX, BY);
      g.stroke();
      g.globalAlpha = 1;
      g.lineCap = 'butt';
      hits.push({id: sp.id, seg: [AX, AY, BX, BY]});
    }
    g.font = `600 10.5px ${FONT}`;
    g.textAlign = 'center';
    const cols = new Map<string, PlacedSensor[]>();
    for (const sp of spots) {
      if (fl?.has(sp.id)) continue;
      if (!cols.has(sp.col)) cols.set(sp.col, []);
      cols.get(sp.col)!.push(sp); // set just above
    }
    // overlap — the one just moved gives way (the neighbours stay put), the rest — in plan order
    const order = (id: string): number =>
      plan().sensors.findIndex(S => S.id === id) + (cols.get(id)?.some(sp => sp.id === lastMoved) ? 1e6 : 0);
    const blocks: PlateBlock[] = [];
    // each column has two layouts: flat — text horizontal at the marker (the lower ones farther from the wall), turn — across the wall
    const boxOf = (its: PlateItem[]): CanvasBox => {
      const ps = its.flatMap(it => {
        const c = Math.abs(Math.cos(it.ang));
        const s = Math.abs(Math.sin(it.ang));
        const hx = (it.L / 2) * c + (PH / 2) * s;
        const hy = (it.L / 2) * s + (PH / 2) * c;
        return [
          [it.X - hx, it.Y - hy],
          [it.X + hx, it.Y + hy],
        ];
      });
      return [
        Math.min(...ps.map(q => q[0])),
        Math.min(...ps.map(q => q[1])),
        Math.max(...ps.map(q => q[0])),
        Math.max(...ps.map(q => q[1])),
      ];
    };
    for (const [id, ss] of [...cols].sort((x, y) => order(x[0]) - order(y[0]))) {
      ss.sort((x, y) => y.y - x.y);
      const r = ss[0];
      const [CX, CY] = v().S(r.c);
      const [NX, NY] = v().S([r.c[0] + r.n[0], r.c[1] + r.n[1]]);
      const nl = Math.hypot(NX - CX, NY - CY) || 1;
      const n: Vector = [(NX - CX) / nl, (NY - CY) / nl];
      const Ls = ss.map(sp => pw(g, sp));
      const W = Math.max(...Ls);
      const horiz = Math.abs(n[1]) >= Math.abs(n[0]);
      const e = (Math.abs(n[0]) * W) / 2 + (Math.abs(n[1]) * PH) / 2 + 5;
      const st = horiz ? [0, Math.sign(n[1]) * (PH + VG)] : [0, PH + VG];
      const flat = ss.map((sp, j) => ({
        sp,
        L: Ls[j],
        ang: 0,
        X: CX + n[0] * e + st[0] * j,
        Y: CY + n[1] * e + st[1] * j,
      }));
      let ang = Math.atan2(n[1], n[0]);
      if (ang > Math.PI / 2 + 1e-6) ang -= Math.PI;
      else if (ang < -Math.PI / 2 - 1e-6) ang += Math.PI;
      let d = 5;
      const turn = ss.map((sp, j) => {
        const it = {sp, L: Ls[j], ang, X: CX + n[0] * (d + Ls[j] / 2), Y: CY + n[1] * (d + Ls[j] / 2)};
        d += Ls[j] + VG;
        return it;
      });
      // the wall side on screen (along x) — badges on a horizontal wall can be spread within its bounds
      const wa = v().S([r.c[0] - r.u[0] * r.t, r.c[1] - r.u[1] * r.t]);
      const wb = v().S([r.c[0] + r.u[0] * (r.L - r.t), r.c[1] + r.u[1] * (r.L - r.t)]);
      blocks.push({
        n,
        horiz,
        flat,
        turn,
        W,
        wall: [wa, wb],
        wx: [Math.min(wa[0], wb[0]), Math.max(wa[0], wb[0])],
        items: flat,
        o: [0, 0],
        box() {
          const b = boxOf(this.items);
          return [b[0] + this.o[0], b[1] + this.o[1], b[2] + this.o[0], b[3] + this.o[1]];
        },
      });
    }
    const ov = (a: CanvasBox, b: CanvasBox): boolean =>
      a[0] < b[2] + 1 && b[0] < a[2] + 1 && a[1] < b[3] + 1 && b[1] < a[3] + 1;
    // On a horizontal wall neighbouring badges overlap each other — first spread them along the wall (as close as possible to their
    // markers, within the wall); if they still do not fit — the whole group goes across the wall.
    const grp = blocks.map((_, i) => i);
    const root = (i: number): number => (grp[i] === i ? i : (grp[i] = root(grp[i])));
    blocks.forEach((A, i) => {
      if (!A.horiz) return;
      blocks.forEach((B, j) => {
        if (j <= i || !B.horiz) return;
        if (ov(boxOf(A.flat), boxOf(B.flat))) grp[root(j)] = root(i);
      });
    });
    const groups = new Map<number, PlateBlock[]>();
    blocks.forEach((B, i) => {
      if (!B.horiz) return;
      const k = root(i);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(B); // set just above
    });
    const GAP = 4;
    for (const G of groups.values()) {
      if (G.length < 2) continue;
      G.sort((a, b) => a.flat[0].X - b.flat[0].X);
      const lo = Math.min(...G.map(B => B.wx[0])) + 2;
      const hi = Math.max(...G.map(B => B.wx[1])) - 2;
      const need = G.reduce((a, B) => a + B.W, 0) + GAP * (G.length - 1);
      if (need > hi - lo) {
        for (const B of G) B.items = B.turn;
        continue;
      }
      // 1D layout: stacks merge while they overlap; a stack lands at the mean of the desired places, then within the wall bounds
      let cl = G.map(B => ({bs: [B]}) as PlateStack); // place() sets W and l right below, before they are read
      const place = (c: PlateStack): void => {
        let off = 0;
        const ls = c.bs.map(B => {
          const l = B.flat[0].X - B.W / 2 - off;
          off += B.W + GAP;
          return l;
        });
        c.W = off - GAP;
        c.l = Math.max(lo, Math.min(hi - c.W, ls.reduce((a, b) => a + b, 0) / ls.length));
      };
      cl.forEach(place);
      for (let i = 0; i + 1 < cl.length;) {
        if (cl[i].l + cl[i].W + GAP > cl[i + 1].l) {
          cl[i].bs.push(...cl[i + 1].bs);
          cl.splice(i + 1, 1);
          place(cl[i]);
          if (i) i--;
        } else i++;
      }
      for (const c of cl) {
        let x = c.l;
        for (const B of c.bs) {
          B.o[0] = x + B.W / 2 - B.flat[0].X;
          x += B.W + GAP;
        }
      }
    }
    separatePlates(blocks);
    for (const B of blocks)
      for (const it of B.items) plateAt(g, it.sp, it.X + B.o[0], it.Y + B.o[1], it.ang, it.L);
    if (fl) {
      const mine = spots.filter(sp => fl.has(sp.id)).sort((x, y) => y.y - x.y);
      const j = Math.max(
        0,
        mine.findIndex(sp => sp.id === drag!.S.id),
      );
      if (mine.length) {
        // where it will land: the free place nearest the pointer
        const landing = mine[j];
        const half = landing.w / 2;
        const from: Point = [landing.c[0] - landing.u[0] * half, landing.c[1] - landing.u[1] * half];
        const to: Point = [landing.c[0] + landing.u[0] * half, landing.c[1] + landing.u[1] * half];
        g.strokeStyle = pal.acc;
        g.lineWidth = 3;
        g.setLineDash([5, 4]);
        g.beginPath();
        g.moveTo(...v().S(from));
        g.lineTo(...v().S(to));
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 0.92;
        // floating(): drag and its pointer are there
        column(g, mine, drag!.cur![0] - drag!.grab[0], drag!.cur![1] - drag!.grab[1] - j * (PH + VG), [
          0,
          PH + VG,
        ]);
        g.globalAlpha = 1;
      }
    }
  };
  const inPlate = (h: PlateHit, x: number, y: number): boolean => {
    const dx = x - h.X;
    const dy = y - h.Y;
    const c = Math.cos(h.ang);
    const s = Math.sin(h.ang);
    return Math.abs(dx * c + dy * s) <= h.hw && Math.abs(-dx * s + dy * c) <= h.hh;
  };
  const hitAt = (e: Pick<PlanPointer, 'offsetX' | 'offsetY'>): SensorHit | undefined =>
    hits.find(h =>
      h.seg
        ? segDist([e.offsetX, e.offsetY], [h.seg[0], h.seg[1]], [h.seg[2], h.seg[3]])[0] < 7
        : inPlate(h, e.offsetX, e.offsetY),
    );
  m.down = (e, p) => {
    if (placing) {
      drag ??= carryFrom(placing);
      carryOverPlan(drag, [e.offsetX, e.offsetY], p);
      letGo();
      return true;
    }
    const h = hitAt(e);
    const S = h && find(h.id);
    if (!S) return false;
    const was = sel().sensor;
    sel().sensor = S.id;
    drag = {
      S,
      start: [e.offsetX, e.offsetY],
      grab: h.seg ? [0, 0] : [e.offsetX - h.X, e.offsetY - h.Y],
    };
    ed.drag = drag;
    if (was !== S.id) m.refresh();
    ed.draw();
    return true;
  };
  m.move = (e, p) => {
    if (placing) {
      v().cv.style.cursor = 'copy';
      drag ??= carryFrom(placing);
      carryOverPlan(drag, [e.offsetX, e.offsetY], p);
      return;
    }
    if (!drag) {
      v().cv.style.cursor = hitAt(e) ? 'move' : 'grab';
      return;
    }
    if (!drag.moved && Math.hypot(e.offsetX - drag.start[0], e.offsetY - drag.start[1]) < 3) return;
    if (!drag.moved) ed.showCtx(null); // while dragging there is no panel
    carryOverPlan(drag, [e.offsetX, e.offsetY], p);
  };
  m.dragCursor = () => 'move';
  m.cancelDrag = () => {
    drag = null;
    ed.trialSpots = null;
  };
  m.up = () => {
    if (!drag || placing) return;
    if (drag.moved) {
      letGo();
      return;
    }
    drag = null;
    ed.drag = null;
    m.refresh();
    ed.draw();
  };
  const badgeOf = (id: string): PlateHit | undefined =>
    hits.find((h): h is PlateHit => !h.seg && h.id === id);
  const overlap = (a: PlateHit, b: PlateHit): boolean =>
    Math.min(a.X1, b.X1) - Math.max(a.X0, b.X0) > Math.min(a.X1 - a.X0, b.X1 - b.X0) * 0.4 &&
    Math.min(a.Y1, b.Y1) - Math.max(a.Y0, b.Y0) > Math.min(a.Y1 - a.Y0, b.Y1 - b.Y0) * 0.4;
  // The reading picked in the list or on the plan is seen in the 3D (the owner, 2026-12-24): the camera comes to it from a side
  // its wall is seen from, again when it is moved to another wall. While it is carried the view waits.
  m.closeLook = () => {
    if (drag) return undefined;
    const picked = find(sel().sensor);
    const room = picked && roomById(plan(), picked.room);
    if (!room) return null;
    const reading = (ed.spots ?? []).find(spot => spot.id === picked.id);
    const wall = reading ? reading.n.map(part => part.toFixed(1)).join() : '';
    return {key: ['reading', picked.id, room.id, wall].join(':'), outline: room.polygon, reading};
  };
  m.deselect = () => {
    if (placing) {
      stopPlacing();
      return;
    }
    if (!sel().sensor) return;
    sel().sensor = null;
    m.refresh();
  };
  function stopPlacing(): void {
    placing = null;
    dropCarried();
    m.refresh();
  }
  // Esc
  m.closeHint = () => {
    if (rowDrag.cancel()) return true;
    if (!placing) return false;
    stopPlacing();
    return true;
  };
  // The arrows (nudge.ts): the selected reading slides along its room's walls and round its corners; one hanging below
  // another moves its whole column (the top one moves). Its neighbours that stand in a row are pinned where they are, as a
  // drag pins them.
  m.nudge = step => {
    if (drag) return false;
    const S = find(sel().sensor);
    if (!S) return false;
    // up the column to its top (no further than there are readings, should a file have them in a ring)
    let top = S;
    for (let i = 0; i < plan().sensors.length && top.under; i++) top = find(top.under) || top;
    const room = plan().rooms.find(r => r.id === top.room);
    const spot = (ed.spots || []).find(q => q.id === top.id);
    const from: Point | null = top.at || (spot ? wallPointOf(spot) : null);
    if (!room || !from) return true;
    const to = nearestOnOutline(room.polygon, moved(from, step));
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 1e-6) return true;
    plan().sensors = keepRow(plan().sensors, new Set([top.room]), ed.spots || [], new Set([top.id]));
    top.at = to;
    ed.commitNudge('sensor:' + top.id);
    return true;
  };
  m.key = e => {
    if (e.key === 'Escape') {
      m.deselect();
      ed.draw();
      return;
    }
    const S = find(sel().sensor);
    if (!S) return;
    if (e.key === 'Delete' || e.key === 'Backspace') remove(S);
  };
  m.anchor = () => {
    const sp = (ed.spots || []).find(x => x.id === sel().sensor);
    if (!sp) return null;
    // the panel is above the sensor's whole room: it does not cover its badges (they are dragged onto neighbours)
    const P = plan().rooms.find(r => r.id === sp.room)?.polygon || [sp.c];
    const xs = P.map(q => q[0]);
    const ys = P.map(q => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  m.status = () => '';
  m.hits = () => hits; // for tests
  m.reset = () => {
    rowDrag.cancel();
    drag = null;
    ed.trialSpots = null;
    stepKey = null;
    placing = null;
  };
  m.leave = () => {
    rowDrag.cancel();
    placing = null;
    dropCarried();
    makeRoom();
  };

  // ---------- panel above the selection ----------
  // The sensor panel is one row: name and number, number size (− 150% +, each has its own), “Auto position”, remove; below — label and number color.
  function ctxPanel(): void {
    const S = find(sel().sensor);
    const s = info(S);
    if (!S || !s || drag) {
      ed.showCtx(null);
      return;
    }
    const mt = metricOf(s);
    const line = el(
      `<div class="line"><b title="${t('Arrows move it: {0}, with Shift {1}', ...nudgeWords())}">${esc(s.name)}</b><small>${esc(val(s))}</small></div>`,
    );
    const k = S.k || 1;
    const i = SIZES.indexOf(k);
    const setK = (x: number): void => {
      if (x === 1) delete S.k;
      else S.k = x;
      ed.commit();
    };
    const step = el(
      `<span class="step" title="${t('Number size')}"><button title="${t('Smaller')}" ${i <= 0 ? 'disabled' : ''}>−</button><small>${Math.round(k * 100)}%</small><button title="${t('Larger')}" ${i >= SIZES.length - 1 ? 'disabled' : ''}>+</button></span>`,
    );
    const [dn, up] = step.querySelectorAll('button');
    dn.onclick = () => setK(SIZES[Math.max(0, i - 1)]);
    up.onclick = () => setK(SIZES[Math.min(SIZES.length - 1, i + 1)]);
    line.append(el('<span class="sep"></span>'), step);
    if (S.at) {
      const b = el(
        `<button class="ib" title="${t("Auto position, next to the room's other sensors")}">${icon('undo', 15)}</button>`,
      );
      b.onclick = () => {
        delete S.at;
        delete S.sc;
        const r = roomOfArea(plan(), s.area);
        if (r) S.room = r.id;
        ed.commit();
      };
      line.append(b);
    }
    const del = el(
      `<button class="ib bad" title="${t('Remove from wall (Delete)')}">${icon('trash', 15)}</button>`,
    );
    del.onclick = () => remove(S);
    line.append(del);
    const nm = el<HTMLInputElement>(
      `<input class="nm" value="${esc(S.label || '')}" placeholder="${esc((mt.label || s.name).toUpperCase())}" title="${t('Label above the number')}">`,
    );
    nm.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Enter') nm.blur();
    };
    nm.onchange = () => {
      const t = nm.value.trim();
      if (t) S.label = t;
      else delete S.label;
      ed.commit();
    };
    const line2 = el(`<div class="line"><small>${t('Label')}</small></div>`);
    line2.append(nm);
    // number color: “Match the wall” (automatic), presets, custom
    const setC = (c: string | null): void => {
      if (c) S.c = c;
      else delete S.c;
      ed.commit();
    };
    const own = !!S.c && !INKS.includes(S.c);
    const ink = el(
      `<span class="ink" title="${t('Number color. Alert values stay yellow and red')}"></span>`,
    );
    const au = el(`<button class="sw auto ${S.c ? '' : 'on'}" title="${t('Match the wall')}"></button>`);
    au.onclick = () => setC(null);
    ink.append(au);
    for (const h of INKS) {
      const b = el(`<button class="sw ${S.c === h ? 'on' : ''}" style="background:${h}"></button>`);
      b.onclick = () => setC(h);
      ink.append(b);
    }
    const pk = el(
      `<label class="sw own ${own ? 'on' : ''}" title="${t('Custom color')}"${own ? ` style="background:${S.c}"` : ''}><input type="color" value="${S.c || INKS[2]}"></label>`,
    );
    // the input is in the markup above
    pk.querySelector('input')!.onchange = e => setC((e.target as HTMLInputElement).value);
    ink.append(pk);
    line2.append(el('<span class="sep"></span>'), ink);
    ed.showCtx([line, line2, plateLine(S), ...companionsLine(S, s), ...areaLine(S, s)]);
  }
  // The other readings of its device that are on no wall: a click hangs one below this.
  function companionsLine(S: PlanSensor, s: HaSensor): HTMLElement[] {
    const others = companions(s);
    if (!others.length) return [];
    const line = el(`<div class="line names"><small>${t('Same device')}</small></div>`);
    for (const other of others) {
      const add = el(
        `<button class="chip" title="${esc(other.name)}">${icon('plus', 12)}${esc(metricOf(other).name)}</button>`,
      );
      add.onclick = () => {
        plan().sensors.push({...newSensor(other, S.room), under: S.id});
        ed.commit();
      };
      line.append(add);
    }
    return [line];
  }
  // A sensor Home Assistant has in no area: its room's area is offered, not written on its own.
  function areaLine(S: PlanSensor, s: HaSensor): HTMLElement[] {
    const area = plan().rooms.find(room => room.id === S.room)?.area;
    if (s.area || !area || !ed.ha.setArea) return [];
    const line = el(`<div class="line"><small>${t('No area in Home Assistant')}</small></div>`);
    const set = el(`<button class="soft">${esc(t('Set to “{0}”', ed.areaName(area)))}</button>`);
    set.onclick = () => void ed.ha.setArea!(s.entity, area); // checked above; the list is redrawn when HA answers
    line.append(el('<span class="sep"></span>'), set);
    return [line];
  }
  // The plate behind a label (PlanSensor.bg): none by default, the digits on the wall; presets and any colour; “Same for all”
  // gives every reading of the home, on every floor, the plate chosen here (or takes them all off).
  function plateLine(S: PlanSensor): HTMLElement {
    const setBg = (bg: string | null): void => {
      if (bg) S.bg = bg;
      else delete S.bg;
      ed.commit();
    };
    const line = el(`<div class="line"><small>${t('Backing')}</small></div>`);
    const swatches = el(`<span class="ink"></span>`);
    const none = el(`<button class="sw none ${S.bg ? '' : 'on'}" title="${t('No backing')}"></button>`);
    none.onclick = () => setBg(null);
    swatches.append(none);
    for (const h of PLATES) {
      const b = el(`<button class="sw ${S.bg === h ? 'on' : ''}" style="background:${h}"></button>`);
      b.onclick = () => setBg(h);
      swatches.append(b);
    }
    const own = !!S.bg && !PLATES.includes(S.bg);
    const pick = el(
      `<label class="sw own ${own ? 'on' : ''}" title="${t('Custom color')}"${own ? ` style="background:${S.bg}"` : ''}><input type="color" value="${S.bg || PLATES[0]}"></label>`,
    );
    // the input is in the markup above
    pick.querySelector('input')!.onchange = e => setBg((e.target as HTMLInputElement).value);
    swatches.append(pick);
    const all = el(
      `<button class="soft" title="${t('Every reading on the walls gets this backing')}">${t('Same for all')}</button>`,
    );
    all.onclick = () => {
      const lists = [plan().sensors, ...(plan().storeys || []).map(storey => storey.sensors || [])];
      for (const list of lists)
        for (const sensor of list) {
          if (S.bg) sensor.bg = S.bg;
          else delete sensor.bg;
        }
      ed.commit();
    };
    line.append(swatches, el('<span class="sep"></span>'), all);
    return line;
  }

  // ---------- top row and list ----------
  // On a phone the list lies over the plan: out of the way while a sensor is carried or waits for its wall.
  const makeRoom = (): void => {
    const carrying = !!placing || !!rowDrag.carried();
    $('side').classList.toggle('aside', carrying && ed.mode === m);
  };
  // Under the row of a sensor waiting for its wall: what to do now, where the eye is.
  function placingNote(): HTMLElement {
    const note = el(`<p class="switch-placing">${esc(t('Now click a wall, on the plan or in 3D.'))} </p>`);
    const cancel = el<HTMLButtonElement>(`<button>${esc(t('Cancel'))}</button>`);
    cancel.onclick = stopPlacing;
    note.appendChild(cancel);
    return note;
  }
  // A sensor's row: what it measures, its value now, a tick while it is on a wall. The tick takes it off, a plus puts it on.
  function sensorRow(s: HaSensor, name: string): HTMLElement {
    const S = shown(s.entity);
    const waits = placing?.entity === s.entity;
    const selected = waits || (!!S && S.id === sel().sensor);
    const room = roomOfArea(plan(), s.area);
    let tip = t('Drag to a wall, or click and then pick the wall');
    if (S) tip = t('On a wall · click to select, drag to move');
    else if (room) tip = t('Drag to any wall, or click: it goes on a wall of its room');
    const why = isClimate(s) ? whyNot(s) : '';
    const title = [name === s.name ? '' : s.name, tip, why].filter(Boolean).join(' · ');
    const row = el(
      `<div class="row sensor ${S ? 'on' : ''} ${selected ? 'sel' : ''}" title="${esc(title)}"><span class="dev-ic">${icon(iconOf(s), 15)}</span><span class="name">${esc(name)}</span><small>${esc(val(s))}</small></div>`,
    );
    const label = S ? t('Remove from wall') : t('Show on a wall');
    const button = el<HTMLButtonElement>(
      `<button class="ib ck" title="${esc(label)}" aria-label="${esc(label)}: ${esc(name)}">${S ? icon('check', 14) + icon('x', 14) : icon('plus', 14)}</button>`,
    );
    button.onclick = e => {
      e.stopPropagation();
      if (rowDrag.endsDrag()) return;
      if (S) remove(S);
      else clickRow(s);
    };
    row.append(button);
    row.onpointerdown = e => rowDrag.press(s, e);
    row.onclick = () => {
      if (!rowDrag.endsDrag()) clickRow(s);
    };
    return row;
  }
  m.refresh = () => {
    if (ed.mode !== m) return;
    makeRoom();
    const tools = $('tools');
    tools.innerHTML = '';
    tools.appendChild(ed.selectButton());
    const C = ctx();
    // a home of several floors: this floor's sensors (another floor's area is that floor's, ed.areaHere)
    const offered = C.sensors.filter(s => {
      if (s.cat || s.hidden) return false;
      const placed = ed.buildings.active && shown(s.entity);
      return placed ? ed.buildings.room(placed.room) : ed.areaHere(s.area);
    });
    const showAll = all || (!!ed.buildings.active && !offered.some(isClimate));
    const list = offered.filter(s => showAll || isClimate(s));
    // As in Devices: while there is something to place (the owner: with two readings on the walls the button was gone, though
    // the other rooms had none). It adds only what a room does not show yet, and says how many.
    const rec = missingRecommended(plan(), C).filter(reading => ed.buildings.room(reading.room));
    if (placing) {
      tools.appendChild(el(`<span class="hint">${esc(t('Click a wall for “{0}”', placing.name))}</span>`));
      const cancel = el(`<button class="soft">${t('Cancel')}</button>`);
      cancel.onclick = stopPlacing;
      tools.appendChild(cancel);
    } else if (rec.length) {
      const b = el(
        `<button class="primary" title="${t('Temperature, humidity and CO₂ in every room with sensors')}">${icon('sparkles', 15)}${t('Place automatically')}</button>`,
      );
      b.onclick = () => {
        ed.versions.mark('before', 'sensors');
        for (const x of rec) plan().sensors.push({id: newId(), ...x});
        ed.commit();
        ed.banner(
          t('Placed {0, plural, one {# reading} other {# readings}}. Move any that are off.', rec.length),
          [[t('Got it'), () => ed.banner()]],
        );
      };
      tools.appendChild(b);
    }
    const side = $('side-body');
    side.innerHTML = '';
    const count = plan().sensors.filter(s => ed.buildings.room(s.room)).length;
    ed.sideHead(t('Sensors'), count ? t('{0} on walls', count) : '');
    if (!C.sensors.length || (ed.buildings.active && !offered.length)) {
      const message = ed.buildings.active
        ? t('No sensors in this building.')
        : t('No numeric sensors in Home Assistant.');
      side.appendChild(el(`<p class="empty">${esc(message)}</p>`));
      stepBanner();
      ctxPanel();
      return;
    }
    // one line on top for what both a drag and a click do, while a room's sensor is on no wall yet
    if (list.some(s => !shown(s.entity) && roomOfArea(plan(), s.area)))
      side.appendChild(
        el(
          `<p class="empty">${t('Drag a sensor to any wall, or click it: it goes on a wall of its room.')}</p>`,
        ),
      );
    for (const ar of ed.sortAreas(new Set(list.map(s => s.area || '')))) {
      const ss = list
        .filter(s => (s.area || '') === ar)
        .sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
      const on = ss.filter(s => shown(s.entity)).length;
      const room = roomOfArea(plan(), ar);
      const body = section(side, 'sens:' + ar, ar ? ed.areaName(ar) : t('No area'), {
        count: `${on}/${ss.length}`,
        open: !!room || !ar,
      });
      if (!room)
        body.appendChild(
          el(
            `<p class="empty">${ar ? t("This area isn't on the plan: drag a sensor to a wall, or click it and then the wall.") : t('Drag a sensor to a wall, or click it and then the wall.')}</p>`,
          ),
        );
      const names = rowNames(ss, room);
      for (const s of ss) {
        body.appendChild(sensorRow(s, names.get(s.entity) ?? s.name));
        if (placing?.entity === s.entity) body.appendChild(placingNote());
      }
    }
    const rest = offered.filter(s => !isClimate(s)).length;
    if ((rest && !showAll) || all) {
      const b = el(
        `<button class="soft more-sens">${all ? t('Climate only') : t('All sensors · {0} more', rest)}</button>`,
      );
      b.onclick = () => {
        all = !all;
        m.refresh();
      };
      side.appendChild(b);
    }
    stepBanner();
    ctxPanel();
  };

  // ---------- wizard step ----------
  const wizOn = (): boolean => !!ed.wizard?.get(plan().id)?.sens;
  m.wizardOn = wizOn;
  m.needView = () => wizOn() && !plan().view && !ed.wizard.get(plan().id)?.viewSkip; // the step asks to pick the 3D view first
  // First — the home 3D view (D-035): labels land on the walls visible from it; this is how the home will be seen on the card.
  // In the wizard step — as the first tile (“Skip” — straight to the sensors); outside the step — once per project, if there is no view.
  const UNDER = `<small>${t('Wall readings will be placed for this view.')}</small>`;
  const viewTip = (): string => ed.viewTip().full + UNDER;
  const VIEW_AIM = ed.aim.el('pane-3d'); // the view hint is at the 3D window (3D full screen — at the bottom)
  function stepBanner(): void {
    if (!wizOn()) {
      if (stepKey) {
        stepKey = null;
        if (ed.stepNow()?.mode === m) ed.step(null);
      }
      const key = 'viewAsk:' + plan().id;
      // readings put on a wall by hand do not depend on the view: nothing to interrupt them for
      const byView = !placing && plan().sensors.some(S => !S.at && !S.under);
      if (!plan().view && byView && ed.hints && ed.hints.count(key) < 1 && !ed.stepNow())
        ed.banner(
          viewTip(),
          [
            [
              t('Later'),
              () => {
                ed.hints.done(key, 1);
                ed.banner();
              },
            ],
            [
              t('Save view'),
              () => {
                ed.hints.done(key, 1);
                ed.saveView();
              },
              true,
            ],
          ],
          VIEW_AIM,
        );
      return;
    }
    const w = ed.wizard.get(plan().id);
    const needView = !plan().view && !w?.viewSkip;
    const key = needView ? 'view' : 'on:' + plan().sensors.length;
    if (stepKey === key && ed.stepNow()?.mode === m) return;
    stepKey = key;
    if (needView) {
      const tip = ed.viewTip();
      ed.step(
        tip.full + UNDER,
        [
          [
            t('For later'),
            () => {
              ed.wizard.set(plan().id, {...w, viewSkip: true});
              m.refresh();
            },
          ],
          [t('Save view'), () => ed.saveView({quiet: true}), true],
        ],
        VIEW_AIM,
        {id: 'sensors-view', short: tip.short},
      );
    } else
      ed.step(
        `${t('Readings on walls: remove extras, add what you need, drag numbers along walls.')}<small>${t("When you're done, click “Done”.")}</small>`,
        [
          [
            t('Done'),
            () => {
              ed.wizard.set(plan().id, null);
              stepKey = null;
              ed.step(null);
              m.refresh();
              ed.path.after('sensors');
            },
            true,
          ],
        ],
        null,
        {id: 'sensors', short: t('Readings on walls: {0}. Keep the ones you need.', plan().sensors.length)},
      );
  }
  // The “Sensors on walls” item in “Finishing touches” (D-039): the walls are empty — the recommended ones right away, then the wizard step.
  m.available = () =>
    plan().sensors.length > 0 || recommend(plan(), ctx()).length > 0 || orphans(plan(), ctx()).length > 0;
  m.begin = () => {
    if (!plan().sensors.length)
      for (const x of recommend(plan(), ctx())) plan().sensors.push({id: newId(), ...x});
    ed.wizard.set(plan().id, {sens: true});
    stepKey = null;
    ed.setMode('sensors');
    ed.commit();
    ed.view.focus?.(null);
  };
  return m;
}
