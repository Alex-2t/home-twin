// The solar panels and the collectors as the plan draws them, from above: each kind by what tells it apart (its colour, its
// tubes, its tank), so a home with both reads at once.
import type {LaidPanel} from '../core/solar-panels.ts';
import type {SolarKind} from '../core/solar-kinds.ts';
import type {Point} from '../core/types.ts';

/** What the drawing needs of the plan's view. */
export interface SolarCanvas {
  ctx: CanvasRenderingContext2D;
  /** A closed path through points of the plan, a path of its own. */
  path(points: Point[]): void;
  /** A point of the plan on the screen. */
  S(point: Point): Point;
}

const FACES: Record<SolarKind, string> = {
  panel: 'rgba(22,38,70,0.94)',
  black: 'rgba(17,18,21,0.95)',
  plate: 'rgba(24,46,92,0.94)',
  tubes: 'rgba(38,42,54,0.92)',
  plateTank: 'rgba(24,46,92,0.94)',
  tubesTank: 'rgba(38,42,54,0.92)',
  pool: 'rgba(28,28,28,0.95)',
};
const FRAME = 'rgba(214,224,236,0.9)';
const DARK_FRAME = 'rgba(150,158,168,0.75)';
const CHOSEN_FACE = 'rgba(38,84,160,0.95)';
const CHOSEN_FRAME = '#a9d0ff';
const LINE = 'rgba(190,206,230,0.4)';
const TANK_FACE = '#eef1f3';
const TANK_EDGE = 'rgba(60,70,82,0.8)';

/** The lines down a unit: a tube or a pipe each, as shares of its width. */
const LINES: Partial<Record<SolarKind, number>> = {plate: 4, tubes: 8, plateTank: 7, tubesTank: 8, pool: 5};
/** A tank on the plan, as shares of the unit: its half width, and from where to where up the unit. */
const TANK: Partial<Record<SolarKind, {half: number; from: number; to: number}>> = {
  plateTank: {half: 0.4, from: 0.29, to: 0.49},
  tubesTank: {half: 0.5, from: 0.3, to: 0.5},
};
/** Lines nearer to each other than this many pixels are left out: they would only be a grey field. */
const LEAST_BETWEEN = 3;

/** A point of a unit: shares of its width and length from its middle. */
function pointOn({middle, along, up, width, length}: LaidPanel, across: number, higher: number): Point {
  return [
    middle[0] + along[0] * across * width + up[0] * higher * length,
    middle[1] + along[1] * across * width + up[1] * higher * length,
  ];
}

const boxOn = (panel: LaidPanel, half: number, from: number, to: number): Point[] => [
  pointOn(panel, -half, from),
  pointOn(panel, half, from),
  pointOn(panel, half, to),
  pointOn(panel, -half, to),
];

function drawLines(view: SolarCanvas, panel: LaidPanel, count: number, isAcross: boolean): void {
  const {ctx} = view;
  const at = (share: number, end: number): Point =>
    view.S(isAcross ? pointOn(panel, end, share) : pointOn(panel, share, end));
  const [firstX, firstY] = at(0, 0);
  const [nextX, nextY] = at(1 / (count + 1), 0);
  if (Math.hypot(nextX - firstX, nextY - firstY) < LEAST_BETWEEN) return;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let line = 1; line <= count; line++) {
    const share = line / (count + 1) - 0.5;
    ctx.moveTo(...at(share, -0.5));
    ctx.lineTo(...at(share, 0.5));
  }
  ctx.stroke();
}

/** One unit of a block. */
export function drawSolarUnit(view: SolarCanvas, kind: SolarKind, panel: LaidPanel, isChosen: boolean): void {
  const {ctx} = view;
  const outline = boxOn(panel, 0.5, -0.5, 0.5);
  view.path(outline);
  ctx.fillStyle = isChosen ? CHOSEN_FACE : FACES[kind];
  ctx.fill();
  const lines = LINES[kind];
  // a flat collector or a mat on its long side: its pipes run the other way
  if (lines) drawLines(view, panel, lines, panel.width > panel.length);
  view.path(outline);
  const isDark = kind === 'black' || kind === 'pool';
  ctx.strokeStyle = isChosen ? CHOSEN_FRAME : isDark ? DARK_FRAME : FRAME;
  ctx.lineWidth = isChosen ? 2 : 1;
  ctx.stroke();
  const tank = TANK[kind];
  if (!tank) return;
  view.path(boxOn(panel, tank.half, tank.from, tank.to));
  ctx.fillStyle = TANK_FACE;
  ctx.fill();
  ctx.strokeStyle = isChosen ? CHOSEN_FRAME : TANK_EDGE;
  ctx.lineWidth = 1;
  ctx.stroke();
}
