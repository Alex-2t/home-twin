// Pieces of finish (D-084): parts of a room's walls and floor finished differently from the rest — a kitchen backsplash,
// tiles up to 1.5 m, slats behind the TV, a tiled entrance in a parquet hall. The AI build sets them from the video. By hand
// one picks a finish for a whole wall or a whole floor, and the pick removes the pieces it covers: the AI build may do more
// than the editor's controls, on purpose (the owner).
//
// room.wp[i] — the pieces on edge i, later ones on top. An edge key like wf: they follow the corners (plan.ts).
//   [{t: [from, to] — fractions of the edge from its start corner (none: all of it),
//     z: [bottom, top] — metres above the floor (none: floor to ceiling),
//     k: a wall finish (surfaces.ts WALL_KINDS), tint: '#rrggbb',
//     and the pattern parameters (types.ts FinishPattern, D-089): tile: [width, height] — metres, the tile, brick, slat or
//     panel; joint — metres; grout, tint2: '#rrggbb'; lay: 'grid' | 'bond'}]
// room.fp — pieces of the floor, later ones on top, drawn only inside the room:
//   [{poly: [[x, y], …] — plan metres, k: a floor finish (surfaces.ts FLOOR_KINDS), tint: '#rrggbb', the pattern parameters}]
import pc from 'polygon-clipping';
import {poly} from './geometry.ts';
import type {
  EdgePiece,
  EdgeRun,
  Finish,
  FinishBand,
  FinishPattern,
  FloorPiece,
  FloorPieceShape,
  MultiPolygon,
  Outline,
  Point,
  Room,
  WallPiece,
} from './types.ts';

// At most this many pieces on one edge and on one floor; at most this many finishes up one wall (the wall shader reads four);
// heights, tiles and joints within these metres.
export const PIECE_LIMITS = {perEdge: 8, floor: 16, bands: 4, height: 5, tile: 2.5, joint: 0.05};

const HEX = /^#[0-9a-f]{6}$/i;
const EPSILON = 1e-6;

const isRange = (range: unknown, low: number, high: number): range is [number, number] =>
  Array.isArray(range) &&
  range.length === 2 &&
  range.every(Number.isFinite) &&
  range[0] >= low - EPSILON &&
  range[1] <= high + EPSILON &&
  range[1] - range[0] > EPSILON;

const isPoint = (point: unknown): point is Point =>
  Array.isArray(point) && point.length === 2 && point.every(Number.isFinite);

const round = (value: number): number => +value.toFixed(4);

/**
 * The pattern parameters of a finish (a piece, an edge's finish, a room's wallPattern or floorPattern, D-089) that are well
 * formed: a tile of two sizes within the limits, a joint within them, colours as '#rrggbb', a layout the editor knows. Which of
 * them a finish uses is surfaces.ts's (usedPattern); here only their form.
 */
export function wellFormedPattern(fields: FinishPattern | null | undefined): FinishPattern {
  const pattern: FinishPattern = {};
  if (!fields || typeof fields !== 'object') return pattern;
  const tile = fields.tile;
  const tileOk =
    Array.isArray(tile) &&
    tile.length === 2 &&
    tile.every(size => Number.isFinite(size) && size > 0 && size <= PIECE_LIMITS.tile);
  if (tileOk) pattern.tile = [tile[0], tile[1]];
  const joint = fields.joint;
  const jointOk =
    typeof joint === 'number' && Number.isFinite(joint) && joint >= 0 && joint <= PIECE_LIMITS.joint;
  if (jointOk) pattern.joint = joint;
  if (typeof fields.grout === 'string' && HEX.test(fields.grout)) pattern.grout = fields.grout;
  if (typeof fields.tint2 === 'string' && HEX.test(fields.tint2)) pattern.tint2 = fields.tint2;
  if (fields.lay === 'grid' || fields.lay === 'bond') pattern.lay = fields.lay;
  return pattern;
}

/** Whether a pattern sets anything. */
export const hasPattern = (pattern: FinishPattern | null | undefined): boolean =>
  pattern != null && Object.keys(pattern).length > 0;

/** The finish a piece gives: its key and those of its overrides that are well formed. */
export function pieceFinish(piece: WallPiece): Finish {
  const finish: Finish = {k: piece.k};
  if (piece.tint && HEX.test(piece.tint)) finish.tint = piece.tint;
  return {...finish, ...wellFormedPattern(piece)};
}

/** One string per distinct pattern: equal patterns share it; none set: ''. */
export const patternKey = (pattern: FinishPattern): string =>
  hasPattern(pattern)
    ? [
        pattern.tile ? pattern.tile.join('x') : '',
        pattern.joint ?? '',
        pattern.grout || '',
        pattern.tint2 || '',
        pattern.lay || '',
      ].join('|')
    : '';

/** One string per distinct finish: equal finishes share it. */
export const finishKey = (finish: Finish): string =>
  [finish.k, finish.tint || '', finish.tile ? finish.tile.join('x') : '', finish.joint ?? ''].join('|') +
  (finish.grout || finish.tint2 || finish.lay
    ? `|${finish.grout || ''}|${finish.tint2 || ''}|${finish.lay || ''}`
    : '');

/**
 * The well-formed pieces on edge i of a room, in order: from and to along the edge, bottom and top (Infinity: up to the
 * ceiling), the finish. isKind says which finish keys exist; a piece with an unknown one is skipped.
 */
export function edgePieces(
  room: Room | null | undefined,
  edge: number,
  isKind: (key: string) => boolean,
): EdgePiece[] {
  const list = room?.wp?.[edge];
  if (!Array.isArray(list)) return [];
  const pieces: EdgePiece[] = [];
  for (const piece of list.slice(0, PIECE_LIMITS.perEdge)) {
    if (!piece || typeof piece !== 'object' || !isKind(piece.k)) continue;
    const along: [number, number] = piece.t ?? [0, 1];
    const height: [number, number] = piece.z ?? [0, Infinity];
    if (!isRange(along, 0, 1)) continue;
    if (piece.z != null && !isRange(height, 0, PIECE_LIMITS.height)) continue;
    pieces.push({
      from: Math.max(0, along[0]),
      to: Math.min(1, along[1]),
      bottom: Math.max(0, height[0]),
      top: height[1] >= PIECE_LIMITS.height - EPSILON ? Infinity : height[1],
      finish: pieceFinish(piece),
    });
  }
  return pieces;
}

/** Carve [bottom, top] out of a bottom-to-top list of bands and put the finish there. */
function layBand(bands: FinishBand[], bottom: number, top: number, finish: Finish): FinishBand[] {
  const next: FinishBand[] = [];
  for (const band of bands) {
    if (band.top <= bottom || band.bottom >= top) {
      next.push(band);
      continue;
    }
    if (band.bottom < bottom) next.push({...band, top: bottom});
    if (band.top > top) next.push({...band, bottom: top});
  }
  next.push({bottom, top, finish});
  return next.sort((first, second) => first.bottom - second.bottom);
}

/**
 * The finishes up a wall at one point along it (a fraction of the edge), bottom to top: the wall's own finish, then each
 * piece over that point lays its finish over its heights. Equal neighbours merge. More bands than the shader reads: the
 * last one it reads goes up to the ceiling.
 */
export function bandsAt(base: Finish, pieces: EdgePiece[], along: number): FinishBand[] {
  let bands: FinishBand[] = [{bottom: 0, top: Infinity, finish: base}];
  for (const piece of pieces) {
    if (along < piece.from || along > piece.to) continue;
    bands = layBand(bands, piece.bottom, piece.top, piece.finish);
  }
  const merged: FinishBand[] = [];
  for (const band of bands) {
    const last = merged[merged.length - 1];
    if (last && finishKey(last.finish) === finishKey(band.finish)) last.top = band.top;
    else merged.push({...band});
  }
  const kept = merged.slice(0, PIECE_LIMITS.bands);
  kept[kept.length - 1].top = Infinity;
  return kept;
}

const bandsKey = (bands: FinishBand[]): string =>
  bands.map(band => finishKey(band.finish) + '@' + band.bottom).join(';');

/** The runs along an edge: from and to (fractions) and the bands over them. No pieces: one run, the wall's own finish. */
export function edgeRuns(base: Finish, pieces: EdgePiece[]): EdgeRun[] {
  const cuts = [...new Set([0, 1, ...pieces.flatMap(piece => [piece.from, piece.to])])].sort((a, b) => a - b);
  const runs: EdgeRun[] = [];
  for (let j = 1; j < cuts.length; j++) {
    const from = cuts[j - 1];
    const to = cuts[j];
    if (to - from < EPSILON) continue;
    const bands = bandsAt(base, pieces, (from + to) / 2);
    const last = runs[runs.length - 1];
    if (last && bandsKey(last.bands) === bandsKey(bands)) last.to = to;
    else runs.push({from, to, bands});
  }
  return runs;
}

/**
 * The floor pieces of a room cut to its outline, in order: rings (the outer one first, then holes; not closed), the key,
 * the tint. isKind says which floor keys exist.
 */
export function floorPieces(
  room: {polygon: Outline; fp?: FloorPiece[]} | null | undefined,
  isKind: (key: string) => boolean,
): FloorPieceShape[] {
  if (!room || !Array.isArray(room.fp) || !Array.isArray(room.polygon) || room.polygon.length < 3) return [];
  const outline = poly(room.polygon);
  const pieces: FloorPieceShape[] = [];
  for (const piece of room.fp.slice(0, PIECE_LIMITS.floor)) {
    if (!piece || !isKind(piece.k)) continue;
    if (!Array.isArray(piece.poly) || piece.poly.length < 3 || !piece.poly.every(isPoint)) continue;
    let shapes: MultiPolygon;
    try {
      shapes = pc.intersection(outline, poly(piece.poly));
    } catch {
      continue;
    }
    const pattern = wellFormedPattern(piece);
    for (const shape of shapes)
      pieces.push({
        rings: shape.map(ring => ring.slice(0, -1)),
        k: piece.k,
        tint: piece.tint && HEX.test(piece.tint) ? piece.tint : null,
        ...(hasPattern(pattern) ? {pattern} : {}),
      });
  }
  return pieces;
}

// ---------- edits by hand ----------

/** Whether any of these edges has pieces. */
export const hasWallPieces = (room: Room | null | undefined, edges: number[]): boolean =>
  edges.some(edge => (room?.wp?.[edge]?.length ?? 0) > 0);

/** Whether the floor has pieces. */
export const hasFloorPieces = (room: Room | null | undefined): boolean => (room?.fp?.length ?? 0) > 0;

/** Drop an edge list that holds nothing. */
function tidyWallPieces(room: Room): void {
  if (room.wp && !room.wp.some(list => list?.length)) delete room.wp;
}

/** A finish picked by hand for these walls covers them whole: their pieces go. */
export function clearWallPieces(room: Room, edges: number[]): void {
  if (!room.wp) return;
  for (const edge of edges) if (edge < room.wp.length) room.wp[edge] = null;
  tidyWallPieces(room);
}

/** A floor picked by hand covers it whole: its pieces go. */
export function clearFloorPieces(room: Room): void {
  delete room.fp;
}

// ---------- the pieces follow the corners and the plan ----------

/** A copy of a piece over [from, to] of its edge; all of it: no t. */
function alongCopy(piece: WallPiece, from: number, to: number): WallPiece {
  const copy: WallPiece = JSON.parse(JSON.stringify(piece));
  if (from <= EPSILON && to >= 1 - EPSILON) delete copy.t;
  else copy.t = [round(Math.max(0, from)), round(Math.min(1, to))];
  return copy;
}

const listOrNull = (list: WallPiece[]): WallPiece[] | null => (list.length ? list : null);

/** A corner put at a fraction of an edge splits it: the pieces before it and after it, as fractions of each part. */
export function splitPieces(
  list: WallPiece[] | null | undefined,
  cut: number,
): [WallPiece[] | null, WallPiece[] | null] {
  if (!Array.isArray(list)) return [null, null];
  const before: WallPiece[] = [];
  const after: WallPiece[] = [];
  for (const piece of list) {
    const [from, to] = piece.t || [0, 1];
    if (cut > EPSILON && from < cut - EPSILON)
      before.push(alongCopy(piece, from / cut, Math.min(to, cut) / cut));
    if (cut < 1 - EPSILON && to > cut + EPSILON)
      after.push(alongCopy(piece, (Math.max(from, cut) - cut) / (1 - cut), (to - cut) / (1 - cut)));
  }
  return [listOrNull(before), listOrNull(after)];
}

/** Removing the corner between two edges joins them: the pieces of both over the joined edge, by the two lengths. */
export function joinPieces(
  first: WallPiece[] | null | undefined,
  second: WallPiece[] | null | undefined,
  firstLength: number,
  secondLength: number,
): WallPiece[] | null {
  const total = firstLength + secondLength;
  if (!(total > EPSILON)) return first ?? null;
  const share = firstLength / total;
  const joined: WallPiece[] = [];
  for (const piece of first || []) {
    const [from, to] = piece.t || [0, 1];
    joined.push(alongCopy(piece, from * share, to * share));
  }
  for (const piece of second || []) {
    const [from, to] = piece.t || [0, 1];
    joined.push(alongCopy(piece, share + from * (1 - share), share + to * (1 - share)));
  }
  return listOrNull(joined);
}

/** Where a point falls along the line start→end: 0 at start, 1 at end; and how far off the line it is (metres). */
function onLine(point: Point, start: Point, end: Point): {at: number; off: number} {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return {at: 0, off: Infinity};
  const at = ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSquared;
  const off = Math.abs((point[0] - start[0]) * dy - (point[1] - start[1]) * dx) / Math.sqrt(lengthSquared);
  return {at, off};
}

/** The fraction of an edge at which a point lies (a corner put on it). */
export const fractionAlong = (point: Point, start: Point, end: Point): number =>
  Math.max(0, Math.min(1, onLine(point, start, end).at));

/**
 * The pieces of an old edge carried onto a new edge that lies along it (two rooms joined): as fractions of the new edge,
 * only what overlaps it. Not on the same line: none.
 */
export function carryPieces(
  list: WallPiece[] | null | undefined,
  oldStart: Point,
  oldEnd: Point,
  newStart: Point,
  newEnd: Point,
  offLine = 1e-3,
): WallPiece[] {
  if (!Array.isArray(list) || !list.length) return [];
  const startOn = onLine(newStart, oldStart, oldEnd);
  const endOn = onLine(newEnd, oldStart, oldEnd);
  if (startOn.off > offLine || endOn.off > offLine || Math.abs(endOn.at - startOn.at) < EPSILON) return [];
  const carried: WallPiece[] = [];
  for (const piece of list) {
    const [from, to] = piece.t || [0, 1];
    let low = (from - startOn.at) / (endOn.at - startOn.at);
    let high = (to - startOn.at) / (endOn.at - startOn.at);
    if (low > high) [low, high] = [high, low];
    low = Math.max(0, low);
    high = Math.min(1, high);
    if (high - low > EPSILON) carried.push(alongCopy(piece, low, high));
  }
  return carried;
}

/** Move every point of the floor pieces (the plan turned, scaled or the room dragged). */
export function mapFloorPieces(room: Room, move: (point: Point) => Point): void {
  if (!Array.isArray(room.fp)) return;
  for (const piece of room.fp) if (Array.isArray(piece?.poly)) piece.poly = piece.poly.map(move);
}

/** Keep only the floor pieces that reach into the room (a room split in two: each part keeps its own). */
export function keepFloorPiecesInside(room: Room): void {
  if (!Array.isArray(room.fp)) return;
  room.fp = room.fp.filter(piece => floorPieces({polygon: room.polygon, fp: [piece]}, () => true).length > 0);
  if (!room.fp.length) delete room.fp;
}
