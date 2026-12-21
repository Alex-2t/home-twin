// One floor of a home of several built by AI (D-145). The AI build reads and builds one floor, as it always did; the editor
// puts what it builds into that floor alone, the other floors staying as they are. The build is the floor's: its `source`
// names it (each floor has its own, core/storeys.ts), from the moment the build starts.
//
// The build knows nothing of the other floors, so the floor it makes stands wherever its plan put it, turned as its drawing
// was. The first time it comes into the editor it is lined up over the floor next to it (alignOver: moved, and turned by a
// quarter or a half when its drawing was), and that stays with the floor (source.shift, source.turn); "Move this floor" and
// "Rotate plan" add to it. Everything the build sends — the plan, its rounds, the pins it gives back — is placed by it as it
// comes in, and everything sent to it is placed back, so the build sees its own floor where it put it and the owner sees it
// where it stands in the home. A home of one floor is never moved: what goes and comes is as it always was.

import pc from 'polygon-clipping';
import {area} from './geometry.ts';
import {movePlan, rotatePlan} from './plan.ts';
import {isStairs} from './catalog.ts';
import {stairsRise} from './ceiling.ts';
import {outline as itemOutline} from './layout.ts';
import {roomKind} from './overview.ts';
import {
  STOREY_PARTS,
  addStorey,
  boxOf,
  hasStoreys,
  shownStorey,
  storeyOutline,
  storeysOf,
  withStoreyFacts,
  withStoreyShown,
} from './storeys.ts';
import type {FurnitureItem, HomeView, Outline, Plan, PlanSource, Point, Room, Vector} from './types.ts';

/**
 * Where a floor built by AI stands in the home: turned by `turn` radians (counterclockwise, round the build's origin), then
 * moved by `shift` metres.
 */
export interface FloorPlace {
  shift: Vector;
  turn: number;
}

/** Where its build put it. */
const AS_BUILT: FloorPlace = {shift: [0, 0], turn: 0};

/** Whether a place leaves the floor where its build put it. */
export function isAsBuilt(place: FloorPlace): boolean {
  return place.shift[0] === 0 && place.shift[1] === 0 && place.turn === 0;
}

/** Where a floor stands against where its build put it: as built for a home of one floor, or a floor not lined up yet. */
export function placeOf(source: PlanSource | null | undefined): FloorPlace {
  return {shift: source?.shift ?? [0, 0], turn: source?.turn ?? 0};
}

/**
 * The floor of a home of several that build `build` is for: the one whose source names it. None in a home of one floor,
 * where the build's home is the whole home, as before floors.
 */
export function floorOfBuild(plan: Plan, build: string | null | undefined): string | null {
  if (!build || !hasStoreys(plan)) return null;
  if (plan.source?.build === build) return shownStorey(plan).id;
  return plan.storeys?.find(storey => storey.source?.build === build)?.id ?? null;
}

/** A floor's source, whichever floor is shown. */
export function floorSource(plan: Plan, id: string): PlanSource | undefined {
  if (shownStorey(plan).id === id) return plan.source;
  return plan.storeys?.find(storey => storey.id === id)?.source;
}

/** A build's home: a sheet's build for one of its floors (`<sheet>-f2`) is the sheet's. */
const homeBuildOf = (build: string): string => build.replace(/-f\d+$/, '');

/**
 * Whether a floor of this home was built by that build (the account's free reading): another floor added to the home is
 * read free too (the owner, 2026-12-12: a basement on a sheet of its own, added later, is the same home).
 */
export function homeBuiltBy(plan: Plan, build: string | null | undefined): boolean {
  if (!build || !hasStoreys(plan)) return false;
  const home = homeBuildOf(build);
  return storeysOf(plan).some(floor => {
    const source = floorSource(plan, floor.id)?.build;
    return !!source && homeBuildOf(source) === home;
  });
}

const round = (value: number): number => +value.toFixed(4);

/** A point placed: turned round the origin, then moved. */
function placedPoint([x, y]: Point, place: FloorPlace): Point {
  const cos = Math.cos(place.turn);
  const sin = Math.sin(place.turn);
  return [round(x * cos - y * sin + place.shift[0]), round(x * sin + y * cos + place.shift[1])];
}

/** The place that undoes `place`: moved back, then turned back. */
export function backPlace(place: FloorPlace): FloorPlace {
  const cos = Math.cos(-place.turn);
  const sin = Math.sin(-place.turn);
  const [x, y] = place.shift;
  return {shift: [-(x * cos - y * sin), -(x * sin + y * cos)], turn: -place.turn};
}

/**
 * A home view placed with the plan: its target is in three.js space, where z is the plan's y turned round; a turn of the plan
 * is a turn of the view round the vertical by as much.
 */
function placedView(view: HomeView, place: FloorPlace): HomeView {
  const [x, y] = placedPoint([view.t[0], -view.t[2]], place);
  return {...view, t: [x, view.t[1], -y], theta: round(view.theta + place.turn)};
}

/** A copy of the plan whose floor shown is placed: what stands on it, its readings, its home view. */
export function placedFloor(plan: Plan, place: FloorPlace): Plan {
  if (isAsBuilt(place)) return plan;
  const placed = structuredClone(plan);
  if (place.turn) rotatePlan(placed, [0, 0], place.turn);
  movePlan(placed, place.shift);
  const point = (p: Point): Point => placedPoint(p, place);
  for (const sensor of placed.sensors) {
    if (sensor.at) sensor.at = point(sensor.at);
  }
  for (const opening of placed.openings) {
    if (opening.a) opening.a = point(opening.a);
    if (opening.b) opening.b = point(opening.b);
  }
  if (placed.view) placed.view = placedView(placed.view, place);
  return placed;
}

/** A plan from the build as the editor shows it: where the floor stands in the home. */
export function fromBuild(plan: Plan, place: FloorPlace): Plan {
  return placedFloor(plan, place);
}

/**
 * The floor shown as the build is told it: that floor alone, a plan of one floor, put back where the build put it. The build
 * never gets the other floors (it builds one).
 */
export function toBuild(plan: Plan, place: FloorPlace): Plan {
  const floor: Plan = {...plan};
  delete floor.storey;
  delete floor.storeys;
  return placedFloor(floor, backPlace(place));
}

/** A spot the build knows (a pin, a thing it could not place) placed: as the editor shows it, or back (backPlace). */
export function placedSpot<Spot extends {x: number; y: number; camera?: HomeView}>(
  spot: Spot,
  place: FloorPlace,
): Spot {
  if (isAsBuilt(place)) return spot;
  const [x, y] = placedPoint([spot.x, spot.y], place);
  const placed = {...spot, x, y};
  if (spot.camera) placed.camera = placedView(spot.camera, place);
  return placed;
}

/**
 * The floor's place after the editor moved it by `move` (Move this floor), or turned it by `turn` round `pivot` (Rotate plan):
 * the floor's own change added to where it stood.
 */
export function placeAfter(
  place: FloorPlace,
  {move = [0, 0], turn = 0, pivot = [0, 0]}: {move?: Vector; turn?: number; pivot?: Point},
): FloorPlace {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const x = place.shift[0] - pivot[0];
  const y = place.shift[1] - pivot[1];
  return {
    shift: [round(pivot[0] + x * cos - y * sin + move[0]), round(pivot[1] + x * sin + y * cos + move[1])],
    turn: round(place.turn + turn),
  };
}

/**
 * The home with floor `id` made of the build's plan: its lists the build's, its facts (name, level, Home Assistant floor) and
 * its source the home's; the other floors and what the home shares (its name, scenes, panel) as they were. The floor is the
 * one shown after.
 */
export function withFloorBuilt(home: Plan, built: Plan, id: string): Plan {
  const shown = withStoreyShown(home, id);
  const next: Record<string, unknown> = {...shown};
  for (const part of STOREY_PARTS) {
    if (part === 'source') continue;
    if (built[part] === undefined) delete next[part];
    else next[part] = structuredClone(built[part]);
  }
  return next as unknown as Plan;
}

/** Two outlines' overlap, square metres. */
function overlap(one: Outline, other: Outline): number {
  const shared = pc.intersection([one], [other]);
  let total = 0;
  for (const piece of shared) {
    total += Math.abs(area(piece[0].slice(0, -1) as Outline));
    for (const hole of piece.slice(1)) total -= Math.abs(area(hole.slice(0, -1) as Outline));
  }
  return total;
}

/** A staircase lined up with one under it counts if the outlines still overlap this share of their best overlap. */
const STAIRS_HOLD = 0.85;
/** A floor is turned only when turned it lies over the floor next to it this much better than as drawn. */
const TURN_GAIN = 1.25;
/** The turns tried: as drawn, a quarter either way, a half. */
const TURNS = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

/** The best move of a floor's outline over another, as it is turned: its sides or middle on theirs, or its stairs on theirs. */
function bestMove(
  own: Outline,
  ownStairs: Point[],
  next: Outline,
  nextStairs: Point[],
): {shift: Vector; overlap: number} {
  const ownBox = boxOf([{id: '', name: '', polygon: own}]);
  const nextBox = boxOf([{id: '', name: '', polygon: next}]);
  if (!ownBox || !nextBox) return {shift: [0, 0], overlap: 0};
  const xs = [
    nextBox.x0 - ownBox.x0,
    nextBox.x1 - ownBox.x1,
    (nextBox.x0 + nextBox.x1) / 2 - (ownBox.x0 + ownBox.x1) / 2,
  ];
  const ys = [
    nextBox.y0 - ownBox.y0,
    nextBox.y1 - ownBox.y1,
    (nextBox.y0 + nextBox.y1) / 2 - (ownBox.y0 + ownBox.y1) / 2,
  ];
  const middle: Vector = [xs[2], ys[2]];
  const moved = (by: Vector): Outline => own.map(([x, y]): Point => [x + by[0], y + by[1]]);
  let best: Vector = middle;
  let bestOverlap = -1;
  for (const x of xs) {
    for (const y of ys) {
      const shared = overlap(moved([x, y]), next);
      // the same overlap: the move nearer to the middle one
      const nearer =
        Math.hypot(x - middle[0], y - middle[1]) < Math.hypot(best[0] - middle[0], best[1] - middle[1]);
      if (shared > bestOverlap + 1e-6 || (Math.abs(shared - bestOverlap) <= 1e-6 && nearer)) {
        best = [x, y];
        bestOverlap = shared;
      }
    }
  }
  if (ownStairs.length === 1 && nextStairs.length === 1) {
    // The stairs choose the place only between the sides lined up one way and the other: a plan often draws a staircase cut
    // short on one floor (its top flight only), and its middle then pushed the whole floor out past the walls under it
    // (Hereford on staging, 2026-12-12: 0.32 m over the front wall).
    const between = (value: number, one: number, other: number): number =>
      Math.min(Math.max(value, Math.min(one, other)), Math.max(one, other));
    const byStairs: Vector = [
      between(nextStairs[0][0] - ownStairs[0][0], xs[0], xs[1]),
      between(nextStairs[0][1] - ownStairs[0][1], ys[0], ys[1]),
    ];
    const shared = overlap(moved(byStairs), next);
    if (shared >= bestOverlap * STAIRS_HOLD) return {shift: byStairs, overlap: shared};
  }
  return {shift: best, overlap: bestOverlap};
}

/**
 * Where a floor goes over the floor next to it (D-145): its outline's sides or middle lined up with that floor's, along each
 * axis, so the two overlap most; a staircase on both lined up when that keeps nearly as much overlap (the stairs of one floor
 * go up to the other). Turned a quarter or a half only when its drawing was turned: turned, it lies over that floor clearly
 * better (TURN_GAIN). As built when either floor has no rooms.
 */
export function alignOver(
  own: Pick<Plan, 'rooms' | 'furniture'>,
  next: Pick<Plan, 'rooms' | 'furniture'>,
): FloorPlace {
  const ownOutline = storeyOutline(own.rooms);
  const nextOutline = storeyOutline(next.rooms);
  if (!ownOutline || !nextOutline) return AS_BUILT;
  const stairsOf = (plan: Pick<Plan, 'furniture'>): Point[] =>
    plan.furniture.filter(isStairs).map((item): Point => [item.x, item.y]);
  const nextStairs = stairsOf(next);
  let best: FloorPlace = AS_BUILT;
  let bestOverlap = -1;
  for (const turn of TURNS) {
    const turned = (point: Point): Point => placedPoint(point, {shift: [0, 0], turn});
    const move = bestMove(ownOutline.map(turned), stairsOf(own).map(turned), nextOutline, nextStairs);
    const needed = turn === 0 ? 0 : bestOverlap * TURN_GAIN;
    if (move.overlap > needed + 1e-6) {
      best = {shift: move.shift, turn};
      bestOverlap = move.overlap;
    }
  }
  // no staircase read on this floor: the one under it comes up into its hall (stairsIntoHall)
  const ownStairs = own.furniture.filter(isStairs);
  const nextStairsItems = next.furniture.filter(isStairs);
  if (!ownStairs.length && nextStairsItems.length === 1 && bestOverlap > 0) {
    const intoHall = stairsIntoHall(
      own.rooms,
      ownOutline,
      nextOutline,
      nextStairsItems[0],
      best,
      bestOverlap,
    );
    if (intoHall) best = intoHall;
  }
  return {
    shift: [Math.round(best.shift[0] * 1000) / 1000, Math.round(best.shift[1] * 1000) / 1000],
    turn: best.turn,
  };
}

/** The step the moves are tried at, metres, when a staircase from below is fitted into a hall (stairsIntoHall). */
const HALL_STEP = 0.05;
/** How much of a staircase may stick out of the hall, square metres: the hall is drawn by its walls' inner faces. */
const HALL_SLACK = 0.05;

/**
 * A floor with no staircase read on it (the plan's step drops one it cannot make out), over one with a staircase: moved
 * within its sides lined up with that floor's, so the staircase from below comes up whole inside a hall or landing of this
 * floor, at the middle of the moves that do, keeping nearly the best overlap (STAIRS_HOLD). Null: no such move, the floor
 * stays lined up by its outline. (Clarkston on staging, 2026-12-12: the upper floor's U staircase was dropped as too narrow,
 * none of the nine lined-up moves put the stairwell in its hallway, and the opening cut a bedroom's wall about a metre off.)
 */
function stairsIntoHall(
  rooms: readonly Room[],
  ownOutline: Outline,
  nextOutline: Outline,
  stairs: FurnitureItem,
  best: FloorPlace,
  bestOverlap: number,
): FloorPlace | null {
  const turned = (point: Point): Point => placedPoint(point, {shift: [0, 0], turn: best.turn});
  const halls = rooms
    .filter(room => !room.solid && roomKind(room.name) === 'hall')
    .map(room => room.polygon.map(turned));
  if (!halls.length) return null;
  const outline = ownOutline.map(turned);
  const ownBox = boxOf([{id: '', name: '', polygon: outline}]);
  const nextBox = boxOf([{id: '', name: '', polygon: nextOutline}]);
  if (!ownBox || !nextBox) return null;
  const footprint = itemOutline(stairs).pts;
  const footprintArea = Math.abs(area(footprint));
  const xs = [nextBox.x0 - ownBox.x0, nextBox.x1 - ownBox.x1].sort((a, b) => a - b);
  const ys = [nextBox.y0 - ownBox.y0, nextBox.y1 - ownBox.y1].sort((a, b) => a - b);
  const fits: Vector[] = [];
  for (let x = xs[0]; x <= xs[1] + 1e-9; x += HALL_STEP) {
    for (let y = ys[0]; y <= ys[1] + 1e-9; y += HALL_STEP) {
      // the staircase as this floor sees it, moved back by the move
      const seen = footprint.map(([px, py]): Point => [px - x, py - y]);
      const inHall = halls.some(hall => footprintArea - overlap(seen, hall) <= HALL_SLACK);
      if (inHall) fits.push([x, y]);
    }
  }
  if (!fits.length) return null;
  const middle: Vector = [
    fits.reduce((sum, fit) => sum + fit[0], 0) / fits.length,
    fits.reduce((sum, fit) => sum + fit[1], 0) / fits.length,
  ];
  const nearestFirst = [...fits].sort(
    (a, b) => Math.hypot(a[0] - middle[0], a[1] - middle[1]) - Math.hypot(b[0] - middle[0], b[1] - middle[1]),
  );
  for (const shift of nearestFirst) {
    const moved = outline.map(([px, py]): Point => [px + shift[0], py + shift[1]]);
    if (overlap(moved, nextOutline) >= bestOverlap * STAIRS_HOLD) return {shift, turn: best.turn};
  }
  return null;
}

/**
 * A staircase the build read on a floor's plan, once that floor is in the home (D-145). A plan draws the staircase on both
 * floors it joins; the home keeps it on the floor it goes up from, and the floor over it has its opening. So a staircase read
 * on a floor over another: dropped where the floor under it has one there already (the same staircase, seen from above), else
 * moved down to that floor, rising to this one. A floor with none under it (the lowest) keeps its own. One more where the
 * floor under has its staircase elsewhere goes up from this floor when there is one over it; on the top floor it can only be
 * that same staircase read another way (its plan drawn cut short on one floor), and is dropped: kept, it would rise through
 * the roof (Clarkston, 2026-12-11).
 */
export function stairsToFloorBelow(home: Plan, id: string): Plan {
  const shown = withStoreyShown(home, id);
  const read = shown.furniture.filter(isStairs);
  if (!read.length) return shown;
  const level = shownStorey(shown).level;
  const below = (shown.storeys ?? []).find(storey => storey.level === level - 1);
  if (!below) return shown;
  const above = (shown.storeys ?? []).some(storey => storey.level === level + 1);
  const outlineOf = (item: Plan['furniture'][number]): Outline => itemOutline(item).pts;
  const kept: Plan['furniture'] = [];
  const moved: Plan['furniture'] = [];
  for (const item of read) {
    const same = below.furniture.some(
      other => isStairs(other) && overlap(outlineOf(item), outlineOf(other)) > 0,
    );
    if (same) continue;
    if (!below.furniture.some(isStairs)) moved.push({...item, h: stairsRise(below)});
    else if (above) kept.push(item);
  }
  return {
    ...shown,
    furniture: [...shown.furniture.filter(item => !isStairs(item)), ...kept],
    storeys: (shown.storeys ?? []).map(storey =>
      storey.id === below.id ? {...storey, furniture: [...storey.furniture, ...moved]} : storey,
    ),
  };
}

// ---------- a sheet of several floors (the AI build splits it into a build for each floor) ----------

/** One floor's build of a sheet of several, the lowest floor first: the build's id and the floor's label as written. */
export interface SheetFloorBuild {
  id: string;
  label: string;
}

/** A floor's name and Home Assistant floor: the caller's (Home Assistant's floor at the level, else the sheet's label). */
export type FloorNaming = (level: number, label: string) => {name: string; haFloor?: string};

/** A floor below the ground, as plans write it in the languages the editor speaks. */
const BELOW_GROUND =
  /basement|cellar|lower ground|souterrain|sous-sol|cave|keller|untergeschoss|sótano|semisótano|seminterrato|cantina|piwnica|suterena|kelder|kælder|подвал|цокол/i;

/**
 * The home with a floor for each floor of a sheet, each floor's source naming its build (floorOfBuild then finds it). The
 * levels come from the order, the lowest first: the floors below the ground the sheet starts with (by their labels) are
 * basements, the next is the ground floor. A floor at a level the home has already is that floor (its name and Home
 * Assistant floor as `named` gives them); a home of one floor is its ground floor. Done once: a home with one of these
 * builds on a floor is given back as it is.
 */
export function withSheetFloors(home: Plan, builds: SheetFloorBuild[], named: FloorNaming): Plan {
  if (builds.some(build => floorOfBuild(home, build.id) !== null || home.source?.build === build.id))
    return home;
  let basements = 0;
  while (basements < builds.length - 1 && BELOW_GROUND.test(builds[basements].label)) basements++;
  let plan = home;
  builds.forEach((build, index) => {
    const level = index - basements;
    const facts = {level, ...named(level, build.label)};
    const at = storeysOf(plan).find(storey => storey.level === level);
    let id: string;
    if (at) {
      id = at.id;
      plan = withStoreyFacts(plan, id, {name: facts.name, haFloor: facts.haFloor});
    } else {
      const added = addStorey(plan, facts);
      plan = added.plan;
      id = added.id;
    }
    plan = withFloorSource(plan, id, {build: build.id, round: 0});
  });
  return plan;
}

/** The home with floor `id`'s source set, whichever floor is shown. */
function withFloorSource(plan: Plan, id: string, source: PlanSource): Plan {
  if (shownStorey(plan).id === id) return {...plan, source};
  return {
    ...plan,
    storeys: (plan.storeys ?? []).map(storey => (storey.id === id ? {...storey, source} : storey)),
  };
}
