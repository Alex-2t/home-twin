// The readings lit under the glass of the solar panels and the collectors in 3D (core/solar-reading.ts has their words): a thin
// picture right over the panels' faces, on the block that reads best from where the home is seen, turned by quarters so it is
// never upside down. It is a part of the panels, not a label over them: seen from behind the roof there is none.

import * as THREE from 'three';
import {SOLAR_UNITS, type SolarKind, type SolarUse} from './solar-kinds.ts';
import type {LaidBlock} from './solar-panels.ts';
import {axesOf, toWorld} from './solar-pieces3d.ts';
import {
  layReading,
  MORE,
  paintReading,
  wordMeasure,
  type MeasureWord,
  type SolarReading,
} from './solar-reading.ts';

/** A piece of glass the words can take: its middle and axes in the home (x along the row, y up, z out), metres. */
export interface SolarGlass {
  axes: THREE.Matrix4;
  width: number;
  height: number;
  /** How dark it goes behind the words, 0 to 1. */
  shade: number;
}

/**
 * The part of a unit's length that is glass, from its foot and from its top, how high over its underside the words lie, and how
 * dark it goes behind them: a panel's light wires and frames would cross the words, what is dark by itself is left as it is.
 */
interface UnitGlass {
  fromFoot: number;
  fromTop: number;
  over: number;
  shade: number;
}
const WHOLE = {fromFoot: 0, fromTop: 0};
const GLASS: Record<SolarKind, UnitGlass> = {
  panel: {...WHOLE, over: 0.045, shade: 0.92},
  black: {...WHOLE, over: 0.045, shade: 0.5},
  plate: {...WHOLE, over: 0.1, shade: 0.6},
  // over the tubes, between the box at their top and the bar at their tips
  tubes: {fromFoot: 0.1, fromTop: 0.17, over: 0.118, shade: 0.55},
  // clear of the tank, which from the side would hide the end of the words
  plateTank: {fromFoot: 0, fromTop: 0.7, over: 0.1, shade: 0.6},
  tubesTank: {fromFoot: 0.1, fromTop: 0.6, over: 0.118, shade: 0.55},
  pool: {fromFoot: 0.06, fromTop: 0.06, over: 0.035, shade: 0.35},
};
/** Units further apart than this are not read as one piece of glass, metres. */
const MOST_GAP = 0.1;
/** The usual words are about this many times as wide as they are high: what a piece of glass is chosen by. */
const WORDS_SHAPE = 2.6;

/** The rows of a block, each a set of the places in it that have a panel. */
function gridOf(block: LaidBlock): {
  rows: Array<{y: number; z: number; columns: Set<number>}>;
  first: THREE.Matrix4;
} {
  const {gap} = SOLAR_UNITS[block.kind];
  const first = axesOf(block.panels[0]);
  const back = first.clone().invert();
  const rows: Array<{y: number; z: number; columns: Set<number>}> = [];
  for (const panel of block.panels) {
    const {x, y, z} = toWorld(panel.middle).applyMatrix4(back);
    let row = rows.find(each => Math.abs(each.y - y) < 0.05 && Math.abs(each.z - z) < 0.05);
    if (!row) {
      row = {y, z, columns: new Set()};
      rows.push(row);
    }
    row.columns.add(Math.round(x / (panel.width + gap)));
  }
  return {rows: rows.sort((a, b) => a.y - b.y), first};
}

/** The best piece of a block's glass for words along the row, and for words turned to run up the slope. */
export function glassOf(block: LaidBlock): {along: SolarGlass; up: SolarGlass} {
  const {gap} = SOLAR_UNITS[block.kind];
  const {fromFoot, fromTop, over, shade} = GLASS[block.kind];
  const [{width: unitWidth, length: unitLength}] = block.panels;
  const {rows, first} = gridOf(block);
  // rows on racks stand one behind another, and a tank or a box of tubes parts one row from the next
  const isOneRow = block.onRacks || gap > MOST_GAP || fromTop > 0;
  const mostColumns = gap > MOST_GAP ? 1 : Infinity;
  const best: Partial<Record<'along' | 'up', {size: number; area: number; glass: SolarGlass}>> = {};
  const offer = (way: 'along' | 'up', size: number, area: number, make: () => SolarGlass): void => {
    const than = best[way];
    // of two as good the larger one: the words stand in the middle of the whole field
    const isBetter = !than || size > than.size + 1e-6 || (size > than.size - 1e-6 && area > than.area + 1e-6);
    if (isBetter) best[way] = {size, area, glass: make()};
  };
  for (let low = 0; low < rows.length; low++) {
    let shared = [...rows[low].columns].sort((a, b) => a - b);
    for (let high = low; high < (isOneRow ? low + 1 : rows.length); high++) {
      shared = shared.filter(column => rows[high].columns.has(column));
      const height = (high - low) * (unitLength + gap) + unitLength - fromFoot - fromTop;
      for (let i = 0; i < shared.length; i++) {
        for (let j = i; j < shared.length && shared[j] - shared[i] === j - i && j - i < mostColumns; j++) {
          const width = (j - i) * (unitWidth + gap) + unitWidth;
          const make = (): SolarGlass => {
            const x = ((shared[i] + shared[j]) / 2) * (unitWidth + gap);
            const y = (rows[low].y + rows[high].y) / 2 + (fromFoot - fromTop) / 2;
            const axes = first
              .clone()
              .multiply(new THREE.Matrix4().makeTranslation(x, y, rows[low].z + over));
            return {axes, width, height, shade};
          };
          offer('along', Math.min(width / WORDS_SHAPE, height), width * height, make);
          offer('up', Math.min(height / WORDS_SHAPE, width), width * height, make);
        }
      }
    }
  }
  // a block has a panel, so there is a piece for both ways
  return {along: best.along!.glass, up: best.up!.glass};
}

/** A place for the words: a piece of glass, by how many quarters they are turned on it, counterclockwise, and which words. */
interface Place {
  key: string;
  glass: SolarGlass;
  quarters: number;
  /** The large number alone. */
  isBrief: boolean;
}

/** Less than this much of the glass turned to the eye (the cosine), or letters lower than this, pixels, are not read. */
const LEAST_FACING = 0.14;
const LEAST_LETTERS = 6;
/** The small line is shown from this type size on the screen, pixels; smaller, the number has the glass to itself. */
const LEAST_MORE = 6.5;
/** With the small line there and read, the number is worth being this much smaller. */
const WORTH_OF_MORE = 2;
/** Words turned another way, or on another block, have to read this many times better to be moved there. */
const WORTH_MOVING = 1.25;
/** Words that stand up the slope are preferred a little: they look built in. */
const UPRIGHT = 1.1;
const FADE_MS = 240;

export interface SolarDisplay {
  object: THREE.Object3D;
  /** The panels as they lie now. */
  lay(blocks: LaidBlock[]): void;
  /** Null: nothing is known, the glass is dark. */
  show(reading: SolarReading | null): void;
  /**
   * Turns the words to the camera; `metre`: how many pixels one is where the home is. True while they fade in or out: another
   * frame is needed.
   */
  step(camera: THREE.Camera, metre: number, now: number, isStill: boolean): boolean;
  dispose(): void;
}

export function solarDisplay(use: SolarUse): SolarDisplay {
  const canvas = document.createElement('canvas');
  const material = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.name = 'solar reading';
  mesh.matrixAutoUpdate = false;
  mesh.visible = false;
  // a tap on the words is a tap on the panels under them
  mesh.raycast = () => {};
  let measure: MeasureWord | null = null;
  let places: Place[] = [];
  let reading: SolarReading | null = null;
  let sizes = new Map<string, number>();
  let shown: Place | null = null;
  let painted = '';
  let last = 0;

  const span = ({glass, quarters}: Place): [width: number, height: number] =>
    quarters % 2 ? [glass.height, glass.width] : [glass.width, glass.height];

  const wordsOn = ({isBrief}: Place, all: SolarReading): SolarReading =>
    isBrief ? {...all, more: null} : all;

  /** The words' size on each place, metres. */
  function measureAll(): void {
    sizes = new Map();
    if (!reading) return;
    measure ??= wordMeasure();
    for (const place of places) {
      if (!place.isBrief && !reading.more) continue;
      sizes.set(place.key, layReading(wordsOn(place, reading), ...span(place), measure).size);
    }
  }

  function put(place: Place): void {
    shown = place;
    const [width, height] = span(place);
    mesh.matrix
      .copy(place.glass.axes)
      .multiply(new THREE.Matrix4().makeRotationZ((place.quarters * Math.PI) / 2))
      .multiply(new THREE.Matrix4().makeScale(width, height, 1));
    mesh.matrixWorldNeedsUpdate = true;
    if (!reading || !measure) return;
    const words = wordsOn(place, reading);
    const key = JSON.stringify([words, width, height, place.glass.shade]);
    if (key === painted) return;
    painted = key;
    const layout = layReading(words, width, height, measure);
    paintReading(canvas, use, words, layout, {width, height, shade: place.glass.shade});
    // a texture keeps the size it was first given to the graphics card with: a new one for each picture
    material.map?.dispose();
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    material.map = map;
    material.needsUpdate = true;
  }

  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const out = new THREE.Vector3();
  const middle = new THREE.Vector3();
  const toEye = new THREE.Vector3();
  const view = new THREE.Matrix4();
  /** How well words on a place read from the camera: their letters' height on the screen, less when they lean; 0: not at all. */
  function readable(place: Place, camera: THREE.Camera, metre: number): number {
    const size = sizes.get(place.key);
    if (!size) return 0;
    const home = mesh.parent?.matrixWorld;
    view.copy(place.glass.axes);
    if (home) view.premultiply(home);
    view.extractBasis(right, up, out);
    middle.setFromMatrixPosition(view);
    if (camera instanceof THREE.PerspectiveCamera) toEye.copy(camera.position).sub(middle).normalize();
    else toEye.setFromMatrixColumn(camera.matrixWorld, 2);
    if (out.normalize().dot(toEye) < LEAST_FACING) return 0;
    view.premultiply(camera.matrixWorldInverse).extractBasis(right, up, out);
    const [lineX, lineY] = [
      [right.x, right.y],
      [up.x, up.y],
      [-right.x, -right.y],
      [-up.x, -up.y],
    ][place.quarters];
    const [highX, highY] = [
      [up.x, up.y],
      [-right.x, -right.y],
      [-up.x, -up.y],
      [right.x, right.y],
    ][place.quarters];
    const lineLength = Math.hypot(lineX, lineY);
    const level = lineX / (lineLength || 1);
    if (level <= 0.2) return 0;
    const letters = size * metre * Math.min(lineLength, Math.hypot(highX, highY));
    if (letters < (place.isBrief ? LEAST_LETTERS : LEAST_MORE / MORE)) return 0;
    return letters * level * (place.quarters ? 1 : UPRIGHT) * (place.isBrief ? 1 : WORTH_OF_MORE);
  }

  return {
    object: mesh,
    lay(blocks) {
      places = blocks.flatMap(block => {
        const {along, up: turned} = glassOf(block);
        return [along, turned, along, turned].flatMap((glass, quarters) =>
          [false, true].map(isBrief => ({
            key: `${block.index}/${quarters}/${isBrief}`,
            glass,
            quarters,
            isBrief,
          })),
        );
      });
      measureAll();
      // where the words were they stay, on the glass as it lies now
      const same = places.find(({key}) => key === shown?.key);
      if (same) put(same);
      else shown = null;
    },
    show(next) {
      if (JSON.stringify(next) === JSON.stringify(reading)) return;
      reading = next;
      measureAll();
      if (shown && reading) put(shown);
    },
    step(camera, metre, now, isStill) {
      const passed = Math.min(now - last, 50);
      last = now;
      let best: Place | null = null;
      let most = 0;
      for (const place of places) {
        const score = readable(place, camera, metre) * (place.key === shown?.key ? WORTH_MOVING : 1);
        if (score <= most) continue;
        best = place;
        most = score;
      }
      const isThere = !!best && best.key === shown?.key;
      if (!isThere && (material.opacity <= 0 || !shown || isStill)) {
        material.opacity = 0;
        if (best) put(best);
        else shown = null;
      }
      const target = best && best.key === shown?.key ? 1 : 0;
      const step = isStill ? 1 : passed / FADE_MS;
      const before = material.opacity;
      material.opacity = target > before ? Math.min(target, before + step) : Math.max(target, before - step);
      mesh.visible = material.opacity > 0;
      return material.opacity !== target || material.opacity !== before;
    },
    dispose() {
      material.map?.dispose();
      material.dispose();
      mesh.geometry.dispose();
    },
  };
}
