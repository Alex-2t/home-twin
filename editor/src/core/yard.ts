import {N} from '../i18n/i18n.ts';
import {area, segDist, dist2, pointIn, ceilingOf, STOREY_SLAB} from './geometry.ts';
import {shownStorey, storeysOf, storeyAsPlan} from './storeys.ts';
import {landscaping} from './accessories.ts';
import {byId} from './catalog.ts';
import {variantSize} from './catalog-cards.ts';
import {vehiclePower, validVehicle} from './vehicle.ts';
import {livePower} from './live-places.ts';
import {checkItem} from './parts.ts';
import {smartState, validSignal} from './smart-state.ts';
import type {CatalogEntry, Yard, YardGate, YardPlant, Point, Plan, HassEntityState} from './types.ts';
import type {Item3d} from './furniture3d.ts';

export const surfaces: Record<string, string> = {
  grass: N('Lawn'),
  paving: N('Paving stones'),
  gravel: N('Gravel'),
  bark: N('Bark mulch'),
  sand: N('Sand'),
  concrete: N('Concrete'),
  deck: N('Decking'),
};
export const fences: Record<string, string> = {
  none: N('None'),
  slats: N('Horizontal slats'),
  picket: N('Metal pickets'),
  wood: N('Timber fence'),
  brick: N('Brick fence'),
  mesh: N('Wire mesh'),
};
export const gates: Record<string, string> = {
  slide: N('Sliding gate'),
  swing: N('Swing gate'),
  wicket: N('Wicket gate'),
  boom: N('Barrier arm'),
};
export type YardReader = (id: string) => HassEntityState | null | undefined;

export function gateSignal(id: unknown): id is string {
  return validSignal(id) && /^(cover|binary_sensor)\./.test(id);
}
export function gatePosition(gate: YardGate, read: YardReader): number | null {
  if (!gate.entity) return gate.open ?? 0;
  const live = read(gate.entity);
  if (!live || ['unknown', 'unavailable'].includes(live.state)) return null;
  const value = live.attributes?.current_position;
  if (gate.entity.startsWith('cover.') && typeof value === 'number' && Number.isFinite(value))
    return Math.min(100, Math.max(0, value));
  if (['open', 'on', 'opening'].includes(live.state)) return 100;
  if (['closed', 'off', 'closing'].includes(live.state)) return 0;
  return null;
}
export function yardLevel(plan: Plan): number {
  const top = shownStorey(plan).level;
  return storeysOf(plan)
    .filter(f => f.level < top && f.level >= 0)
    .reduce((base, f) => base - ceilingOf(storeyAsPlan(plan, f.id)) - STOREY_SLAB, 0);
}

// The plot and the furniture catalogue use the same dimensions and generators.
// Only free-standing pieces go here. Mounted lights belong to the house.
export const gardenGroups = {
  leisure: [
    'pool',
    'gardenBench',
    'roundPool',
    'slatBench',
    'spa',
    'gardenSwing',
    'sunLounger',
    'parasol',
    'patioSofa',
    'patioLoungeChair',
    'patioCoffee',
    'fireCircle',
  ],
  planting: [...landscaping.map(entry => entry.id), 'gardenMaple', 'spruce', 'cherry', 'hedge', 'flowerBed'],
  kitchen: [
    'picnicSet',
    'grill',
    'patioTable',
    'patioChair',
    'mangal',
    'gardenSink',
    'pizzaOven',
    'logRack',
    'fireBowl',
  ],
  structures: ['gazebo', 'pergola', 'carport', 'car', 'garage', 'path'],
};
export type GardenGroup = keyof typeof gardenGroups;
export const yardModels = new Map(
  Object.values(gardenGroups)
    .flat()
    .map(id => [id, byId(id)!]),
);

/** The model of a plant that is the user's own thing: it is drawn from the parts it carries. */
export const OWN_MODEL = 'parts';

/** What stands on the plot: its name, its size as made (metres), and how the plan draws it. */
export type PlantModel = Pick<CatalogEntry, 'name' | 'w' | 'd' | 'h' | 'round'> &
  Partial<Pick<CatalogEntry, 'color'>>;

/** What a thing on the plot is, wherever it stands. */
export type PlantKind = Pick<YardPlant, 'model' | 'parts' | 'name' | 'entity' | 'v' | 'color'>;

/** The model of a thing on the plot: the catalog's, or the user's own; undefined: one this editor does not know. */
export function plantModel(plant: PlantKind): PlantModel | undefined {
  if (plant.model === 'car') {
    const car = yardModels.get('car')!;
    const color = plant.color && car.colors?.includes(plant.color) ? plant.color : car.color;
    return {name: car.name, ...variantSize(car, plant.v), color};
  }
  if (plant.model !== OWN_MODEL) return yardModels.get(plant.model);
  if (!plant.parts) return undefined;
  const {w, d, h} = plant.parts;
  return {name: plant.name || byId(OWN_MODEL)!.name, w, d, h};
}

/** What the user's own thing shows of its entity (live-places.ts). */
function ownPower({model, parts, entity}: YardPlant, read: YardReader): Pick<Item3d, 'power'> {
  const power = model === OWN_MODEL ? livePower(parts, entity, read) : null;
  return power ? {power} : {};
}

export function yardItems(plan: Plan, read: YardReader): Item3d[] {
  if (!plan.yard?.plants.length) return [];
  const z = yardLevel(plan);
  return plan.yard.plants.flatMap(plant => {
    const model = plantModel(plant);
    if (!model) return [];
    return [
      {
        id: 'yard:' + plant.id,
        model: plant.model,
        x: plant.point[0],
        y: plant.point[1],
        rot: plant.rotation,
        z,
        w: model.w * plant.scale,
        d: model.d * plant.scale,
        h: model.h * plant.scale,
        color: model.color,
        ...(plant.model === 'car' && plant.v ? {v: plant.v} : {}),
        ...(plant.model === OWN_MODEL ? {parts: plant.parts} : {}),
        ...(plant.model === 'fountain' && plant.entity ? {power: smartState(read(plant.entity))} : {}),
        ...(plant.model === 'car' && plant.vehicle
          ? {vehicle: plant.vehicle, power: vehiclePower(plant.vehicle, read)}
          : {}),
        ...ownPower(plant, read),
      },
    ];
  });
}

export function sideLength(yard: Yard, edge: number): number {
  const points = yard.boundary;
  return Math.sqrt(dist2(points[edge], points[(edge + 1) % points.length]));
}
export function alongSide(yard: Yard, edge: number, at: number): Point {
  const points = yard.boundary;
  const a = points[edge];
  const b = points[(edge + 1) % points.length];
  const f = at / sideLength(yard, edge);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/** From the least to the most a plot can have. */
export type Limits = [least: number, most: number];
export const FENCE_HEIGHT_METRES: Limits = [0.4, 3];
/** A ramp's drop below the yard, metres. */
export const RAMP_DROP_METRES: Limits = [0.2, 6];
/** Height of a ramp at p, relative to the yard: 0 along the high side, -drop at the low edge. */
export function rampHeight(
  polygon: Point[],
  ramp: {edge: number; drop: number} | undefined,
  p: Point,
): number {
  if (!ramp) return 0;
  const n = polygon.length;
  const a = polygon[ramp.edge % n];
  const b = polygon[(ramp.edge + 1) % n];
  const l = Math.sqrt(dist2(a, b));
  if (l < 1e-6) return 0;
  let nx = -(b[1] - a[1]) / l;
  let ny = (b[0] - a[0]) / l;
  let cx = 0;
  let cy = 0;
  for (const q of polygon) {
    cx += q[0];
    cy += q[1];
  }
  cx /= n;
  cy /= n;
  if ((cx - a[0]) * nx + (cy - a[1]) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  let far = 0;
  for (const q of polygon) far = Math.max(far, (q[0] - a[0]) * nx + (q[1] - a[1]) * ny);
  if (far < 1e-6) return 0;
  const d = (p[0] - a[0]) * nx + (p[1] - a[1]) * ny;
  return -ramp.drop * Math.min(1, Math.max(0, 1 - d / far));
}
export const GATE_WIDTH_METRES: Limits = [0.6, 10];
export const GATE_OPEN_PERCENT: Limits = [0, 100];
export const THING_SCALE: Limits = [0.3, 3];
export const THING_TURN_DEGREES: Limits = [-360, 360];
export const MOST_FENCE_METRES = 1200;

const numberIn = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && v >= min && v <= max;
const point = (p: unknown): p is Point =>
  Array.isArray(p) && p.length === 2 && p.every(v => numberIn(v, -10000, 10000));
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const name = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
function crosses(a: Point, b: Point, c: Point, d: Point): boolean {
  const turn = (p: Point, q: Point, r: Point): number =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}
function simple(v: unknown): v is Point[] {
  if (!Array.isArray(v) || v.length < 3 || v.length > 128 || !v.every(point) || Math.abs(area(v)) < 0.02)
    return false;
  return v.every((a, i) => {
    const next = (i + 1) % v.length;
    const b = v[next];
    return (
      dist2(a, b) >= 0.01 &&
      v.every(
        (c, j) =>
          i === j || next === j || (segDist(c, a, b)[0] > 0.001 && !crosses(a, b, c, v[(j + 1) % v.length])),
      )
    );
  });
}
export function insideLot(p: Point, ring: Point[]): boolean {
  return pointIn(p, ring) || ring.some((a, i) => segDist(p, a, ring[(i + 1) % ring.length])[0] < 0.0001);
}
/** Whether an outline lies in another whole; it may touch it. */
export function insideOutline(polygon: Point[], ring: Point[]): boolean {
  return polygon.every((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    return (
      insideLot(a, ring) &&
      insideLot([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ring) &&
      !ring.some((c, j) => crosses(a, b, c, ring[(j + 1) % ring.length]))
    );
  });
}

/** The corners a round thing's outline is taken with. */
const ROUND_CORNERS = 24;

/** The ground a thing covers, turned and sized as it stands; null: a plant, which may lean over the fence, or an unknown model. */
function covered(plant: YardPlant): Point[] | null {
  const model = gardenGroups.planting.includes(plant.model) ? undefined : plantModel(plant);
  if (!model) return null;
  const right = (model.w * plant.scale) / 2;
  const deep = (model.d * plant.scale) / 2;
  const outline: Point[] =
    model.round === true
      ? Array.from({length: ROUND_CORNERS}, (_, i) => {
          const angle = (i * 2 * Math.PI) / ROUND_CORNERS;
          return [right * Math.cos(angle), deep * Math.sin(angle)];
        })
      : [
          [-right, -deep],
          [right, -deep],
          [right, deep],
          [-right, deep],
        ];
  const angle = (plant.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const [x, y] = plant.point;
  // without what a turn by 90° leaves over in the decimals: a thing may touch the fence
  const tidy = (metres: number): number => Math.round(metres * 1e6) / 1e6;
  return outline.map(([u, v]) => [tidy(x + u * cos - v * sin), tidy(y + u * sin + v * cos)]);
}

/** Whether a thing stands inside the fence: a plant by its middle, anything else whole. */
export function thingFits(plant: YardPlant, ring: Point[]): boolean {
  if (!insideLot(plant.point, ring)) return false;
  const outline = covered(plant);
  return !outline || insideOutline(outline, ring);
}

/** How finely and in how many directions a place for a thing that meets the fence is looked for. */
const NEAR_STEP_METRES = 0.05;
const NEAR_DIRECTIONS = 32;

/** The place nearest to where a thing was put that it fits in whole; its own place when there is none (a plot too small for it). */
export function nearestPlace(plant: YardPlant, ring: Point[]): Point {
  const [x, y] = plant.point;
  const outline = covered(plant);
  if (!outline || thingFits(plant, ring)) return plant.point;
  // past the thing's own size from the fence it is clear of it, but for a sharp corner
  const reach = 2 * Math.max(...outline.map(corner => Math.sqrt(dist2(corner, plant.point))));
  for (let away = NEAR_STEP_METRES; away < reach; away += NEAR_STEP_METRES) {
    for (let i = 0; i < NEAR_DIRECTIONS; i++) {
      const angle = (i * 2 * Math.PI) / NEAR_DIRECTIONS;
      const point: Point = [
        Math.round((x + away * Math.cos(angle)) * 100) / 100,
        Math.round((y + away * Math.sin(angle)) * 100) / 100,
      ];
      if (thingFits({...plant, point}, ring)) return point;
    }
  }
  return plant.point;
}

const GATE_CLEARANCE_METRES = 0.36;
// A gap of exactly 36 cm can be a few floating-point steps smaller after subtraction.
const ROUNDING_METRES = 1e-9;
const MAX_GATES = 64;

// A moving gate frees its old opening, even when the pointer stays on the same side.
function* gateGaps(yard: Yard, edge: number, moving?: YardGate): Generator<[number, number]> {
  const existing = yard.gates
    .filter(gate => gate !== moving && gate.edge === edge)
    .sort((a, b) => a.at - b.at);
  let start = GATE_CLEARANCE_METRES;
  for (const gate of existing) {
    yield [start, gate.at - gate.width / 2 - GATE_CLEARANCE_METRES];
    start = gate.at + gate.width / 2 + GATE_CLEARANCE_METRES;
  }
  yield [start, sideLength(yard, edge) - GATE_CLEARANCE_METRES];
}

/** From a sliding leaf to the corner's post or the next opening, metres. */
const LEAF_CLEARANCE_METRES = 0.15;

/** Where a gate opens to. */
export interface GateTravel {
  /** 1: on along its side, −1: back. */
  direction: 1 | -1;
  /** How far a sliding leaf can go there before a corner or the next opening, metres. */
  room: number;
  /** Whether it can open the other way too. */
  canTurn: boolean;
}

/**
 * A sliding gate goes the way it is set to, unless its leaf would pass the corner of the plot or another opening there while
 * the other way has more room. The other kinds take no room along the fence.
 */
export function gateTravel(yard: Yard, gate: YardGate): GateTravel {
  const set = gate.reverse ? -1 : 1;
  if (gate.kind !== 'slide') return {direction: set, room: Infinity, canTurn: true};
  const start = gate.at - gate.width / 2;
  const end = gate.at + gate.width / 2;
  let left = 0;
  let right = sideLength(yard, gate.edge);
  for (const other of yard.gates) {
    if (other === gate || other.edge !== gate.edge) continue;
    if (other.at < gate.at) left = Math.max(left, other.at + other.width / 2);
    else right = Math.min(right, other.at - other.width / 2);
  }
  const rooms = {
    [-1]: Math.max(0, start - left - LEAF_CLEARANCE_METRES),
    [1]: Math.max(0, right - end - LEAF_CLEARANCE_METRES),
  };
  const suits = (way: 1 | -1): boolean => rooms[way] >= gate.width || rooms[way] >= rooms[way === 1 ? -1 : 1];
  const other = set === 1 ? -1 : 1;
  const direction = suits(set) ? set : other;
  return {direction, room: rooms[direction], canTurn: suits(1) && suits(-1)};
}

/** The side nearest to a point, and how far along it (0–1); in a tie at a corner the one it was at before. */
export function nearestSide(ring: Point[], point: Point, before = 0): {edge: number; fraction: number} {
  let nearest = {edge: before, fraction: 0};
  let distance = Infinity;
  for (let edge = 0; edge < ring.length; edge++) {
    const [away, fraction] = segDist(point, ring[edge], ring[(edge + 1) % ring.length]);
    if (away < distance || (away === distance && edge === before)) {
      distance = away;
      nearest = {edge, fraction};
    }
  }
  return nearest;
}

// Follow the nearest side.
// Snap to free space on that side without shrinking the opening or moving neighbours.
export function draggedGate(yard: Yard, index: number, point: Point): Pick<YardGate, 'edge' | 'at'> | null {
  const gate = yard.gates[index];
  const {edge, fraction} = nearestSide(yard.boundary, point, gate.edge);
  const target = Math.round(fraction * sideLength(yard, edge) * 100) / 100;
  let at: number | undefined;
  for (const [start, end] of gateGaps(yard, edge, gate)) {
    if (end - start + ROUNDING_METRES < gate.width) continue;
    const centre = Math.max(start + gate.width / 2, Math.min(target, end - gate.width / 2));
    if (at === undefined || Math.abs(centre - target) < Math.abs(at - target)) at = centre;
  }
  return at === undefined ? null : {edge, at};
}

/** Prefer the first fenced side with space for the usual opening. On a short fence,
 * use the widest available gap and show its actual width in the editor. */
export function newGate(yard: Yard, kind: string): YardGate | null {
  if (yard.gates.length >= MAX_GATES) return null;
  const width = kind === 'wicket' ? 1.1 : 3.6;
  const sides = yard.boundary.map((_, i) => i);
  sides.sort((a, b) => Number(yard.fences[a] === 'none') - Number(yard.fences[b] === 'none'));
  let best: YardGate | null = null;
  let widest = 0;
  for (const edge of sides) {
    for (const [start, end] of gateGaps(yard, edge)) {
      const gap = end - start;
      if (gap > widest && gap + ROUNDING_METRES >= GATE_WIDTH_METRES[0]) {
        widest = gap;
        const fit = Math.min(width, Math.floor((gap + ROUNDING_METRES) * 100) / 100);
        const centre = (start + end) / 2;
        const snapped = Math.round(centre * 100) / 100;
        const at = snapped - fit / 2 >= start && snapped + fit / 2 <= end ? snapped : centre;
        best = {kind, edge, at, width: fit};
      }
    }
    if (best?.width === width) break;
  }
  return best;
}

export const fenceHeight = (yard: Yard, edge: number): number => yard.sideHeights?.[edge] ?? yard.height;
export const stonePosts = (yard: Yard, edge: number): boolean =>
  yard.sideStonePosts?.[edge] ?? yard.stonePosts;

// Setting one property on all sides leaves the other property alone. Store uniform values in the original fields.
function uniformFence(yard: Yard): void {
  const heights = yard.sideHeights;
  if (heights && heights.every(value => value === heights[0])) {
    yard.height = heights[0];
    delete yard.sideHeights;
  }
  const posts = yard.sideStonePosts;
  if (posts && posts.every(value => value === posts[0])) {
    yard.stonePosts = posts[0];
    delete yard.sideStonePosts;
  }
}

export function setFenceHeight(yard: Yard, edge: number | null, value: number): void {
  if (edge === null) {
    yard.height = value;
    delete yard.sideHeights;
  } else {
    yard.sideHeights ??= yard.boundary.map(() => yard.height);
    yard.sideHeights[edge] = value;
    uniformFence(yard);
  }
}

export function setStonePosts(yard: Yard, edge: number | null, value: boolean): void {
  if (edge === null) {
    yard.stonePosts = value;
    delete yard.sideStonePosts;
  } else {
    yard.sideStonePosts ??= yard.boundary.map(() => yard.stonePosts);
    yard.sideStonePosts[edge] = value;
    uniformFence(yard);
  }
}

export function validSideHeights(value: unknown, sides: number): boolean {
  return (
    Array.isArray(value) && value.length === sides && value.every(h => numberIn(h, ...FENCE_HEIGHT_METRES))
  );
}
export function validSidePosts(value: unknown, sides: number): boolean {
  return Array.isArray(value) && value.length === sides && value.every(stone => typeof stone === 'boolean');
}

export function validYard(value: unknown): value is Yard {
  return yardIssue(value) === null;
}

type YardIssue =
  {kind: 'boundary' | 'settings' | 'perimeter'} | {kind: 'bed' | 'plant' | 'gate'; index: number};

/** The same checks guard plan files and explain which edit the plot cannot keep. */
export function yardIssue(value: unknown): YardIssue | null {
  if (!record(value)) return {kind: 'settings'};
  const {boundary, surface, fences, height, stonePosts, gates, beds, plants} = value;
  if (!simple(boundary)) return {kind: 'boundary'};
  if (
    !name(surface) ||
    !Array.isArray(fences) ||
    fences.length !== boundary.length ||
    !fences.every(name) ||
    !numberIn(height, ...FENCE_HEIGHT_METRES) ||
    typeof stonePosts !== 'boolean' ||
    (value.sideHeights !== undefined && !validSideHeights(value.sideHeights, boundary.length)) ||
    (value.sideStonePosts !== undefined && !validSidePosts(value.sideStonePosts, boundary.length)) ||
    !Array.isArray(gates) ||
    gates.length > MAX_GATES ||
    !Array.isArray(beds) ||
    beds.length > 64 ||
    !Array.isArray(plants) ||
    plants.length > 300
  )
    return {kind: 'settings'};
  const perimeter = boundary.reduce(
    (sum, a, i) => sum + Math.sqrt(dist2(a, boundary[(i + 1) % boundary.length])),
    0,
  );
  if (perimeter > MOST_FENCE_METRES) return {kind: 'perimeter'};
  for (const [index, bed] of (beds as unknown[]).entries()) {
    if (!record(bed) || !name(bed.surface) || !simple(bed.polygon) || !insideOutline(bed.polygon, boundary))
      return {kind: 'bed', index};
    const ramp = bed.ramp;
    if (ramp !== undefined) {
      const ok =
        record(ramp) &&
        Number.isInteger(ramp.edge) &&
        numberIn(ramp.edge, 0, bed.polygon.length - 1) &&
        numberIn(ramp.drop, ...RAMP_DROP_METRES);
      if (!ok) return {kind: 'bed', index};
    }
  }
  const ids = new Set<string>();
  for (const [index, plant] of (plants as unknown[]).entries()) {
    if (
      !record(plant) ||
      !name(plant.id) ||
      ids.has(plant.id) ||
      !name(plant.model) ||
      !point(plant.point) ||
      !insideLot(plant.point, boundary) ||
      !numberIn(plant.scale, ...THING_SCALE) ||
      !numberIn(plant.rotation, ...THING_TURN_DEGREES) ||
      (plant.model === OWN_MODEL && checkItem(plant.parts).length > 0) ||
      (plant.v !== undefined && !name(plant.v)) ||
      (plant.color !== undefined && !name(plant.color)) ||
      (plant.vehicle !== undefined && !validVehicle(plant.vehicle)) ||
      (plant.name !== undefined && typeof plant.name !== 'string') ||
      (plant.entity !== undefined &&
        (!validSignal(plant.entity) || (plant.model !== OWN_MODEL && !plant.entity.startsWith('switch.'))))
    )
      return {kind: 'plant', index};
    ids.add(plant.id);
  }
  const accepted: YardGate[] = [];
  for (const [index, gate] of (gates as unknown[]).entries()) {
    if (
      !record(gate) ||
      !name(gate.kind) ||
      !numberIn(gate.edge, 0, boundary.length - 1) ||
      !Number.isInteger(gate.edge) ||
      !numberIn(gate.width, ...GATE_WIDTH_METRES) ||
      !numberIn(gate.at, 0, MOST_FENCE_METRES) ||
      (gate.entity !== undefined && !gateSignal(gate.entity)) ||
      (gate.reverse !== undefined && typeof gate.reverse !== 'boolean') ||
      (gate.open !== undefined && !numberIn(gate.open, ...GATE_OPEN_PERCENT))
    )
      return {kind: 'gate', index};
    const {at, width, edge, kind} = gate;
    const length = Math.sqrt(dist2(boundary[edge], boundary[(edge + 1) % boundary.length]));
    const clearance = GATE_CLEARANCE_METRES - ROUNDING_METRES;
    if (
      at - width / 2 < clearance ||
      at + width / 2 > length - clearance ||
      accepted.some(g => g.edge === edge && Math.abs(g.at - at) < (g.width + width) / 2 + clearance)
    )
      return {kind: 'gate', index};
    accepted.push({at, width, edge, kind});
  }
  return null;
}

// Keep gate centres in metres when a straight side is split. Splitting through a gate is rejected by validYard.
export function splitSide(yard: Yard, edge: number, at: number): void {
  yard.boundary.splice(edge + 1, 0, alongSide(yard, edge, at));
  yard.fences.splice(edge + 1, 0, yard.fences[edge]);
  yard.sideHeights?.splice(edge + 1, 0, yard.sideHeights[edge]);
  yard.sideStonePosts?.splice(edge + 1, 0, yard.sideStonePosts[edge]);
  for (const gate of yard.gates) {
    if (gate.edge === edge && gate.at > at) {
      gate.at -= at;
      gate.edge++;
    } else if (gate.edge > edge) gate.edge++;
  }
}
export function joinSides(yard: Yard, corner: number): void {
  const previous = (corner + yard.boundary.length - 1) % yard.boundary.length;
  const offset = sideLength(yard, previous);
  for (const gate of yard.gates) {
    if (gate.edge === corner) {
      gate.edge = previous;
      gate.at += offset;
    }
    if (gate.edge > corner) gate.edge--;
  }
  yard.boundary.splice(corner, 1);
  yard.fences.splice(corner, 1);
  yard.sideHeights?.splice(corner, 1);
  yard.sideStonePosts?.splice(corner, 1);
  uniformFence(yard);
}
