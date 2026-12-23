// The staircase of a home of several floors (D-145): part of the home's structure, not a piece of furniture to look for in the
// catalog (the owner, 2026-12-11: "nobody will think of it as furniture"). The plan's tools have "Staircase" on a home of
// several floors, and the windows-and-doors step of a floor with one over it offers it: it puts a straight staircase against a
// wall of the hall (or the largest room) and opens its panel, where its shape (straight, L, U, spiral), side and steps are chosen. On
// the floor over it the opening comes by itself (draw.ts drawStairwells, the 3D slab).
//
// A staircase is kept on the floor it starts from, but people see it on the plan of the floor it comes up to as well, and may
// set the top floor first (the owner, 2026-12-11, on the first floor of a house: "where is the Staircase button?"). The top
// floor has "Staircase" too: it marks the staircase coming up from the floor below here, on this floor's plan photo, and
// "Done" (or going to another floor) puts it on the floor below (floor-build.ts stairsToFloorBelow), where it rises from.
// One already on the floor below is brought up here to be set the same way.

import {N, t} from '../i18n/i18n.ts';
import {byId, isStairs} from '../core/catalog.ts';
import {stairsRise} from '../core/ceiling.ts';
import {labelPoint} from '../core/geometry.ts';
import {axes, snapToWall} from '../core/layout.ts';
import {roomAt} from '../core/plan.ts';
import {stairsToFloorBelow} from '../core/floor-build.ts';
import {modelOfShape, shapeOf} from '../core/stairs.ts';
import {placeNewStairs, roomsForStairs, snapKeepingTurn} from '../core/stairs-place.ts';
import {shownStorey, storeyFurniture, storeysOf} from '../core/storeys.ts';
import {el, esc} from './ui.ts';
import {icon} from './icons.ts';
import type {StairShape} from '../core/stairs.ts';
import type {FurnitureItem, Plan, Room, StoreyFacts} from '../core/types.ts';
import type {Editor} from './editor-types.ts';

/** The floor right over the one shown, the staircase's way up; none on the top floor or a home of one floor. */
export function floorAbove(plan: Plan): StoreyFacts | null {
  const level = shownStorey(plan).level;
  return storeysOf(plan).find(floor => floor.level === level + 1) ?? null;
}

/** The floor right under the one shown, where a staircase up to it starts; none on the lowest floor. */
export function floorBelow(plan: Plan): StoreyFacts | null {
  const level = shownStorey(plan).level;
  return storeysOf(plan).find(floor => floor.level === level - 1) ?? null;
}

/** The floor shown's staircase, if it has one. */
export const stairsOf = (plan: Plan): FurnitureItem | null => plan.furniture.find(isStairs) ?? null;

/** The staircase coming up to the floor shown from the floor below, if that floor has one. */
function stairsBelow(plan: Plan): FurnitureItem | null {
  const below = floorBelow(plan);
  return below ? (storeyFurniture(plan, below.id).find(isStairs) ?? null) : null;
}

/** Whether the floor shown has the staircase's tool: a floor of a home of several floors with one over or under it. */
export const hasStairsTool = (plan: Plan): boolean => !!floorAbove(plan) || !!floorBelow(plan);

/**
 * The line the windows-and-doors step asks for the staircase with, or null when it asks nothing: a floor with one over it
 * and no staircase yet ("up to"), or the top floor with none coming up to it ("from").
 */
export function stairsAsk(plan: Plan): string | null {
  if (!plan.rooms.length || stairsOf(plan)) return null;
  const above = floorAbove(plan);
  if (above) return t('The staircase up to {0}: add it here too.', above.name);
  const below = floorBelow(plan);
  if (below && !stairsBelow(plan)) return t('The staircase from {0}: mark it here too.', below.name);
  return null;
}

/** Whether the floor shown is asked about its staircase (stairsAsk). */
export const asksForStairs = (plan: Plan): boolean => stairsAsk(plan) !== null;

/** How far from its middle a new staircase looks for a wall to stand against, metres. */
const WALL_REACH = 6;

/** The room a staircase starts in, most often: the hall or landing, else the room most doors open from. */
const stairsRoom = (plan: Plan): Room | null => roomsForStairs(plan)[0] ?? null;

/**
 * "Staircase": the floor's staircase shown and opened in its panel; on a floor with none, a straight one put against a wall of
 * the hall (or the largest room), rising to the floor over it, as one step of the history.
 */
export function addStairs(ed: Editor): void {
  // the top floor: the staircase coming up from the floor below, set here and put back there
  const up = !floorAbove(ed.plan);
  const existing = stairsOf(ed.plan);
  if (existing) {
    openStairs(ed, existing, up);
    return;
  }
  const below = up ? stairsBelow(ed.plan) : null;
  if (below) {
    bringUp(ed, below);
    return;
  }
  const room = stairsRoom(ed.plan);
  if (!room) return;
  const entry = byId('stairs')!; // the catalog has it
  const item: FurnitureItem = {
    id: 'f' + Date.now().toString(36),
    model: 'stairs',
    x: 0,
    y: 0,
    w: entry.w,
    d: entry.d,
    h: stairsRise(ed.plan),
    rot: 0,
    color: entry.color,
    v: 'solid',
  };
  // along a wall of the hall (or another room, the largest first), its side against it, nearest a corner, over no door
  const found = placeNewStairs(ed.plan, item, roomsForStairs(ed.plan));
  if (found) {
    item.x = found.x;
    item.y = found.y;
    item.rot = found.rot;
  } else {
    const middle = labelPoint(room.polygon);
    const placed = snapToWall(ed.plan, item, middle, false, WALL_REACH);
    item.x = placed.x;
    item.y = placed.y;
    item.rot = placed.rot;
    // a wall too far: in the middle of the room, to be dragged into place
    if (roomAt(ed.plan, [item.x, item.y]) !== room) {
      item.x = middle[0];
      item.y = middle[1];
    }
  }
  ed.versions.mark('before', 'stairs');
  ed.plan.furniture.push(item);
  ed.commit();
  openStairs(ed, item, up);
}

/** The floor below's staircase brought up to the floor shown, where it comes out, to be set over this floor's plan photo. */
function bringUp(ed: Editor, item: FurnitureItem): void {
  const below = floorBelow(ed.plan)!; // the staircase is that floor's
  const here: FurnitureItem = {...item, h: stairsRise(ed.plan)};
  ed.versions.mark('before', 'stairs');
  ed.changeStoreys({
    ...ed.plan,
    furniture: [...ed.plan.furniture, here],
    storeys: (ed.plan.storeys ?? []).map(floor =>
      floor.id === below.id
        ? {...floor, furniture: floor.furniture.filter(other => other.id !== item.id)}
        : floor,
    ),
  });
  openStairs(ed, here, true);
}

/**
 * The top floor's staircase put on the floor below, where it rises from (its height that floor's); nothing on any other
 * floor. Called by "Done" and before another floor is shown, so a staircase is never left on the top floor.
 */
export function settleStairs(plan: Plan): Plan {
  if (floorAbove(plan) || !floorBelow(plan) || !stairsOf(plan)) return plan;
  return stairsToFloorBelow(plan, shownStorey(plan).id);
}

/**
 * A staircase opened to be set: the furniture's tools on it (drag, turn, the panel with its shape), and a line saying how;
 * "Done" goes back to the plan's tools, where the setup's step was.
 */
function openStairs(ed: Editor, item: FurnitureItem, up: boolean): void {
  const back = ed.mode.id;
  ed.setMode('furniture');
  ed.select('furn', item.id);
  // the view moves only when the staircase is off the screen (the walks of 12.12: the plan jumped at each "Staircase")
  const [screenX, screenY] = ed.v.S([item.x, item.y]);
  if (screenX < 0 || screenY < 0 || screenX > ed.v.w || screenY > ed.v.h) ed.fit();
  const above = floorAbove(ed.plan);
  const below = floorBelow(ed.plan);
  const line =
    up && below
      ? t(
          'Drag the staircase over the one on the plan: it comes up here from {0}, the arrow points up. Its shape is in its panel.',
          below.name,
        )
      : above
        ? t(
            'Drag the staircase to where it starts; the arrow goes up to {0}. Its shape is in its panel.',
            above.name,
          )
        : t('Drag the staircase to where it starts; the arrow goes up. Its shape is in its panel.');
  ed.banner(line, [
    [
      t('Done'),
      () => {
        ed.banner();
        const settled = up ? settleStairs(ed.plan) : ed.plan;
        const movedDown = settled !== ed.plan;
        if (movedDown) ed.changeStoreys(settled);
        if (back !== 'furniture') ed.setMode(back);
        // on the top floor it goes to the floor it starts from, and only its opening stays here: said, or it looks deleted
        // (the walks of 12.12)
        if (movedDown && below) {
          const said = t(
            'The staircase is kept on {0}, where it starts; here it shows as the opening in the floor.',
            below.name,
          );
          ed.banner(said, [[t('Got it'), () => ed.banner(), true]]);
        }
      },
      true,
    ],
  ]);
}

/** The shapes the panel offers, in its order. */
const SHAPES: [shape: StairShape, label: string, icon: string][] = [
  ['straight', N('Straight|stairs'), 'stairsStraight'],
  ['L', N('L-shaped'), 'stairsL'],
  ['U', N('U-shaped'), 'stairsU'],
  ['spiral', N('Spiral|stairs'), 'stairsSpiral'],
];

/**
 * A staircase's shape in its panel (furniture.ts): straight, L (a quarter turn), U (a half turn), spiral. Another shape takes
 * that shape's usual size, its foot where the old one's was (the first step stays where one comes to it), out of the walls
 * the old one stood against.
 */
export function stairsShapeLine(ed: Editor, item: FurnitureItem): HTMLElement {
  const line = el(`<div class="line opts stairs-shape"><small>${esc(t('Shape'))}</small></div>`);
  const current = shapeOf(item.model);
  for (const [shape, label, glyph] of SHAPES) {
    const chip = el(
      `<button class="chip ${shape === current ? 'on' : ''}" aria-pressed="${shape === current}">${icon(glyph, 15)}<span>${esc(t(label))}</span></button>`,
    );
    chip.onclick = () => {
      if (shape === current) return;
      const entry = byId(modelOfShape(shape))!; // every shape has its model
      // the foot of the staircase (its front's middle) stays where it was
      const [, front] = axes(item);
      const footX = item.x + (front[0] * item.d) / 2;
      const footY = item.y + (front[1] * item.d) / 2;
      item.model = entry.id;
      item.w = entry.w;
      item.d = entry.d;
      const x = footX - (front[0] * item.d) / 2;
      const y = footY - (front[1] * item.d) / 2;
      const placed = snapKeepingTurn(ed.plan, item, [x, y], 0);
      item.x = placed.x;
      item.y = placed.y;
      ed.commit();
    };
    line.append(chip);
  }
  return line;
}
