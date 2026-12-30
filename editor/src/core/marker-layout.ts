// Layout in screen pixels, shared by all the devices drawn over the model.
import {pointIn, segX} from './geometry.ts';
import type {Point} from './types.ts';

export interface MarkerRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type MarkerKind = 'leader' | 'area';
export interface MarkerPosition extends MarkerRect {
  slot: number;
}

const TARGET_PX = 44;
const GAP_PX = 3;
const EDGE_PX = 3;

function intersects(a: MarkerRect, b: MarkerRect): boolean {
  return (
    Math.abs(a.x - b.x) * 2 < a.width + b.width + GAP_PX * 2 &&
    Math.abs(a.y - b.y) * 2 < a.height + b.height + GAP_PX * 2
  );
}

// Positions are centres. Prefer the previous slot while turning.
export function placeMarker(
  [x, y]: Point,
  kind: MarkerKind,
  width: number,
  height: number,
  bounds: Point,
  occupied: MarkerRect[],
  previous?: number,
): MarkerPosition | undefined {
  const across = width / 2 + EDGE_PX;
  const down = height / 2 + EDGE_PX;
  if (bounds[0] < 2 * across || bounds[1] < 2 * down) return;
  const step = TARGET_PX + GAP_PX;
  const lift = Math.max(step, down + 25);
  const offsets: Point[] =
    kind === 'leader'
      ? [
          [0, -lift],
          [-across, -lift],
          [across, -lift],
          [0, lift],
          [-across, lift],
          [across, lift],
          [0, -lift - step],
        ]
      : [
          [0, 0],
          [0, -step],
          [0, step],
          [-step, 0],
          [step, 0],
          [-step, -step],
          [step, -step],
          [-step, step],
          [step, step],
        ];
  const choices = offsets.map(([dx, dy], slot) => ({
    x: Math.round(Math.max(across, Math.min(bounds[0] - across, x + dx))),
    y: Math.round(Math.max(down, Math.min(bounds[1] - down, y + dy))),
    width,
    height,
    slot,
  }));
  if (previous && kind === 'leader' && choices[previous]) choices.unshift(...choices.splice(previous, 1));
  return choices.find(
    box =>
      (kind !== 'leader' || Math.abs(box.y - y) >= down + 9) &&
      !occupied.some(other => intersects(box, other)),
  );
}

export interface MarkerAnchor {
  key: string;
  group?: string;
  at: Point;
  hidden: boolean;
}

// Never group two rooms that happen to line up in the camera. Use a wider
// threshold to split a group than to join it so a small turn doesn't flicker.
export function groupMarkers<T extends MarkerAnchor>(
  anchors: T[],
  previous: Set<string>,
  compact: ReadonlySet<string> = new Set(),
): T[][] {
  const groups: T[][] = [];
  for (const anchor of anchors) {
    const other =
      anchor.group &&
      groups.find(list =>
        list.some(member => {
          if (member.group !== anchor.group) return false;
          if ((member.hidden && anchor.hidden) || (anchor.group && compact.has(anchor.group))) return true;
          const together = previous.has(member.key) && previous.has(anchor.key);
          const distance = Math.hypot(anchor.at[0] - member.at[0], anchor.at[1] - member.at[1]);
          return distance < TARGET_PX * (together ? 2 : 1.6);
        }),
      );
    if (other) other.push(anchor);
    else groups.push([anchor]);
  }
  return groups;
}

// Count linked cars before filtering away cars. Neither the camera angle nor
// someone leaving the garage should change a car's name.
export function markerNames(names: string[], fallback: (index: number, name: string) => string): string[] {
  const used = new Set<string>();
  const reserved = new Set(names.filter(Boolean));
  return names.map((name, index) => {
    if (name && !used.has(name)) {
      used.add(name);
      return name;
    }
    let number = index + 1;
    let label = fallback(number, name);
    while (used.has(label) || reserved.has(label)) label = fallback(++number, name);
    used.add(label);
    return label;
  });
}

// Test the measured text and its padding against the projected room. Four
// corners alone miss a notch in a concave wall.
export function fitsReading({x, y, width, height}: MarkerRect, polygon: Point[], margin = 0): boolean {
  const w = width / 2 + margin;
  const h = height / 2 + margin;
  const corners: Point[] = [
    [x - w, y - h],
    [x + w, y - h],
    [x + w, y + h],
    [x - w, y + h],
  ];
  return corners.every(
    (p, i) =>
      pointIn(p, polygon) &&
      !polygon.some((q, j) => segX(p, corners[(i + 1) % 4], q, polygon[(j + 1) % polygon.length])),
  );
}

// A room reading may be wider than an icon, and several rooms may project to a
// single fingertip. Try nearby positions in distance order, leaving each other
// room's anchor clear so a displaced label can still point to it.
const READING_STEP_PX = 12;
const READING_REACH_PX = 112;
function readingOffsets(step: number): Point[] {
  const offsets: Point[] = [];
  const steps = Math.floor(READING_REACH_PX / step);
  for (let i = -steps; i <= steps; i++)
    for (let j = -steps; j <= steps; j++) {
      const dx = i * step;
      const dy = j * step;
      if (Math.hypot(dx, dy) <= READING_REACH_PX) offsets.push([dx, dy]);
    }
  return offsets.sort(([ax, ay], [bx, by]) => ax * ax + ay * ay - bx * bx - by * by);
}
const offsetsByDistance = readingOffsets(READING_STEP_PX);
const fineOffsets = readingOffsets(READING_STEP_PX / 2);

export function placeReadings(
  readings: (MarkerRect & {leader?: boolean})[],
  bounds: Point,
  controls: MarkerRect[],
): (MarkerPosition | undefined)[] {
  const first = fitReadings(readings, bounds, controls);
  const distance = (spot: MarkerPosition, index: number): number =>
    (spot.x - readings[index].x) ** 2 + (spot.y - readings[index].y) ** 2;
  if (first.every((spot, index) => spot && distance(spot, index) <= TARGET_PX ** 2)) return first;

  // On a narrow screen the outside rooms can box in the centre. Try giving the
  // tightest cluster first choice, then keep the layout with fewer long lines.
  const order = readings
    .map(({x, y}, index) => ({
      index,
      weight: readings.reduce((sum, other) => sum + 1 / (1 + (other.x - x) ** 2 + (other.y - y) ** 2), 0),
    }))
    .sort((a, b) => b.weight - a.weight);
  const packed = fitReadings(
    order.map(({index}) => readings[index]),
    bounds,
    controls,
    // A full unit can leave less than one step of space on a small screen.
    // Search more closely only when the first pass could not place every reading.
    first.includes(undefined) ? fineOffsets : offsetsByDistance,
  );
  const second = first.slice();
  order.forEach(({index}, i) => {
    second[index] = packed[i];
  });
  const score = (spots: typeof first): number =>
    spots.reduce(
      (sum, spot, i) => sum + (spot ? distance(spot, i) : readings.length * READING_REACH_PX ** 2),
      0,
    );
  return score(second) < score(first) ? second : first;
}

function fitReadings(
  readings: (MarkerRect & {leader?: boolean})[],
  bounds: Point,
  controls: MarkerRect[],
  offsets = offsetsByDistance,
): (MarkerPosition | undefined)[] {
  const occupied = [...controls];
  const anchors = readings.map(({x, y}) => ({x, y, width: 6, height: 6}));
  return readings.map(({x, y, width, height}, index) => {
    for (const [slot, [dx, dy]] of offsets.entries()) {
      // Keep a visible line even when a control forced a label aside.
      if (
        (slot || readings[index].leader) &&
        Math.abs(dx) < width / 2 + GAP_PX &&
        Math.abs(dy) < height / 2 + GAP_PX
      )
        continue;
      const box = {x: Math.round(x + dx), y: Math.round(y + dy), width, height, slot};
      if (
        box.x < width / 2 + EDGE_PX ||
        box.x > bounds[0] - width / 2 - EDGE_PX ||
        box.y < height / 2 + EDGE_PX ||
        box.y > bounds[1] - height / 2 - EDGE_PX
      )
        continue;
      if (
        anchors.some((other, i) => i !== index && intersects(box, other)) ||
        occupied.some(other => intersects(box, other))
      )
        continue;
      occupied.push(box);
      return box;
    }
  });
}
