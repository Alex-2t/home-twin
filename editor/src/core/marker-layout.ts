// Layout in screen pixels, shared by all the devices drawn over the model.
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
