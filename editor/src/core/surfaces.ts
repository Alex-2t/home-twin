// Floors and shading along walls (D-028). Core of the 3D view, no UI.
// The floor covering is guessed from the room name; planks and tiles are drawn in code on a canvas, there are no image files.
// Shading along walls and in corners is computed once from the plan (a top-down map, `bakeAO`), and the wall and floor shader reads it from a texture:
// almost free for weak tablets, unlike screen-space shading on every frame.
import {t} from '../i18n/i18n.ts';
import {fmtLen, tileSize} from './units.ts';
import * as THREE from 'three';
import {edgePieces, edgeRuns, hasPattern, patternKey, wellFormedPattern} from './pieces.ts';
import {onSurfaceLoad, realMaterials, surfaceDetail, surfaceSize} from './materials.ts';
import type {
  Finish,
  FinishBand,
  FinishPattern,
  MultiPolygon,
  Outline,
  Point,
  Room,
  TileLayout,
  Vector,
  WallBand,
  WallPlan,
} from './types.ts';

/** A colour as [r, g, b], 0–255. */
export type RGB = number[];

/** What every floor finish has (FLOOR_KINDS): its name, colour, how many metres one repeat covers, roughness, its popup section. */
interface FloorBase {
  label: string;
  base: RGB;
  size: number;
  rough: number;
  group: string;
  seed?: number;
  cols?: number;
  rows?: number;
  blots?: number;
  alt?: RGB;
}
/** Planks, drawn from a seed. */
interface PlankFloor extends FloorBase {
  pattern: 'planks';
  seed: number;
}
/** Tiles and marble slabs: cols × rows per repeat, drawn from a seed, with soft blotches. */
interface TileFloor extends FloorBase {
  pattern: 'tile' | 'marble';
  cols: number;
  rows: number;
  seed: number;
}
/** A checkerboard: cols × cols tiles of base and alt. */
interface CheckerFloor extends FloorBase {
  pattern: 'checker';
  alt: RGB;
  cols: number;
  seed: number;
}
/** A finish drawn from its colour alone. */
interface PlainFloor extends FloorBase {
  pattern: 'herringbone' | 'concrete' | 'carpet' | 'grass' | 'gravel';
}
/** A floor finish (FLOOR_KINDS), by how it is drawn. */
export type FloorKind = PlankFloor | TileFloor | CheckerFloor | PlainFloor;

/** What every wall finish has (WALL_KINDS): its name, colour and popup section; the sizes are metres. */
interface WallBase {
  label: string;
  base: RGB;
  group: string;
  w?: number;
  h?: number;
  joint?: number;
  panel?: number;
}
/**
 * Tiles in a grid or staggered, bricks, zellige, stacked stone: the tile w × h (a stacked stone: its usual length and its
 * course) and the joint; panel: tiles up to this height, paint above.
 */
interface TiledWall extends WallBase {
  pattern: 'grid' | 'bond' | 'brick' | 'zellige' | 'ledgestone';
  w: number;
  h: number;
  joint: number;
}
/** Vertical slats or panels w wide, joint apart. */
interface SlatWall extends WallBase {
  pattern: 'slats';
  w: number;
  joint: number;
}
/** Stripes or flutes w wide. */
interface StripeWall extends WallBase {
  pattern: 'stripes' | 'fluted';
  w: number;
}
/** A pattern w × h: an art deco repeat, classic panels (w: a panel, h: the dado rail), marble slabs. */
interface PanelWall extends WallBase {
  pattern: 'deco' | 'boiserie' | 'marble';
  w: number;
  h: number;
}
/** A finish drawn from its colour alone. */
interface PlainWall extends WallBase {
  pattern: 'paint' | 'plaster' | 'limewash' | 'linen' | 'concrete';
}
/** A wall finish (WALL_KINDS), by how it is drawn. */
export type WallKind = TiledWall | SlatWall | StripeWall | PanelWall | PlainWall;

/** The finish of one wall (sideWall): own, the edge has its own setting (room.wf[i]). */
export interface WallFinish extends Finish {
  own: boolean;
}
/** The wall finish maps of a home (bakeFinish): the edge map, the finish and stack tables, the edge map's box, how many finishes. */
export interface FinishMaps {
  /**
   * The side map: in front of each side of a room, the stack of its finish — in red for a side facing along y (a side
   * drawn across the plan), in green for one facing along x. Two channels so that two sides meeting in a corner each
   * reach into it: the wall shader looks 9 cm in front of a face, and with one map a corner's last 9 cm of each side
   * showed the other side's finish, a stripe in every corner whose two walls differ (the owner, 2026-12-01).
   */
  tex: THREE.DataTexture;
  tab: THREE.DataTexture;
  stk: THREE.DataTexture;
  /** The edge map's origin and 1/size in plan metres. */
  box: [number, number, number, number];
  count: number;
}
/** The shading maps of a home (bakeAO): A = (interior, S, E, N), B = (W, floor present, room light in two bytes), and their box. */
export interface AoMaps {
  A: THREE.DataTexture;
  B: THREE.DataTexture;
  box: THREE.Vector4;
}
/** The shading and wall finish uniforms one scene shares (aoUniforms). */
export interface AoUniforms {
  htAoA: {value: THREE.DataTexture};
  htAoB: {value: THREE.DataTexture};
  /** 0 for normal lighting, 1 for a climate map, 2 for a single room. */
  htClimate: {value: number};
  htAoBox: {value: THREE.Vector4};
  htAoVis: {value: THREE.Vector4};
  htFin: {value: THREE.DataTexture};
  htFinTab: {value: THREE.DataTexture};
  htFinStk: {value: THREE.DataTexture};
  htFinBox: {value: THREE.Vector4};
  /** The realistic quality (D-143): 1 gives the walls' paint its unevenness and relief, 0 draws it flat. */
  htReal: {value: number};
  htAoK: {value: THREE.Vector4};
}

// ---------- floor covering ----------
// Coverings: pattern is how it is drawn (planks, herringbone, tile with cols×rows per repeat, concrete,
// carpet, marble, checker with alt), base is the RGB color, size is how many meters one texture repeat covers, group is the section
// in the “All options and custom color” popup. The first eight (FLOOR_QUICK) are in the room's “Floor” row, the rest are in the popup.
// The user picks the room's floor (room.floor) and, optionally, a custom color (room.floorTint, '#rrggbb', instead of base);
// if nothing is picked, we guess from the name (floorGuess).
const W = t('Wood');
const H = t('Herringbone');
const T = t('Tile & stone');
const O = t('Other');
export const FLOOR_KINDS: Record<string, FloorKind> = {
  wood: {
    label: t('Oak'),
    pattern: 'planks',
    base: [178, 147, 114],
    seed: 11,
    size: 2.4,
    rough: 0.62,
    group: W,
  },
  woodLight: {
    label: t('Light wood'),
    pattern: 'planks',
    base: [206, 182, 148],
    seed: 13,
    size: 2.4,
    rough: 0.6,
    group: W,
  },
  woodDark: {
    label: t('Dark wood'),
    pattern: 'planks',
    base: [118, 86, 62],
    seed: 17,
    size: 2.4,
    rough: 0.55,
    group: W,
  },
  herringbone: {
    label: t('Herringbone'),
    pattern: 'herringbone',
    base: [176, 141, 106],
    size: 0.8,
    rough: 0.58,
    group: H,
  },
  tile: {
    label: t('Tile'),
    pattern: 'tile',
    base: [188, 190, 187],
    cols: 2,
    rows: 2,
    seed: 5,
    size: 1.2,
    rough: 0.38,
    group: T,
  }, // 60×60
  stone: {
    label: t('Porcelain'),
    pattern: 'tile',
    base: [184, 173, 159],
    cols: 2,
    rows: 4,
    seed: 9,
    blots: 5,
    size: 2.4,
    rough: 0.5,
    group: T,
  }, // 120×60
  concrete: {
    label: t('Concrete'),
    pattern: 'concrete',
    base: [168, 167, 163],
    size: 3,
    rough: 0.72,
    group: O,
  },
  carpet: {label: t('Carpet'), pattern: 'carpet', base: [155, 149, 139], size: 1, rough: 0.96, group: O},
  oakWhite: {
    label: t('Whitewashed oak'),
    pattern: 'planks',
    base: [218, 205, 184],
    seed: 19,
    size: 2.4,
    rough: 0.6,
    group: W,
  },
  honey: {
    label: t('Honey oak'),
    pattern: 'planks',
    base: [194, 145, 92],
    seed: 23,
    size: 2.4,
    rough: 0.58,
    group: W,
  },
  wenge: {
    label: t('Wenge'),
    pattern: 'planks',
    base: [76, 57, 44],
    seed: 29,
    size: 2.4,
    rough: 0.52,
    group: W,
  },
  woodGrey: {
    label: t('Gray wood'),
    pattern: 'planks',
    base: [154, 146, 136],
    seed: 31,
    size: 2.4,
    rough: 0.62,
    group: W,
  },
  hbLight: {
    label: t('Light herringbone'),
    pattern: 'herringbone',
    base: [210, 186, 150],
    size: 0.8,
    rough: 0.58,
    group: H,
  },
  hbDark: {
    label: t('Dark herringbone'),
    pattern: 'herringbone',
    base: [112, 82, 58],
    size: 0.8,
    rough: 0.55,
    group: H,
  },
  hbGrey: {
    label: t('Gray herringbone'),
    pattern: 'herringbone',
    base: [150, 144, 136],
    size: 0.8,
    rough: 0.6,
    group: H,
  },
  tileWhite: {
    label: t('White tile'),
    pattern: 'tile',
    base: [228, 227, 223],
    cols: 2,
    rows: 2,
    seed: 6,
    size: 1.2,
    rough: 0.3,
    group: T,
  },
  tileGraphite: {
    label: t('Graphite tile'),
    pattern: 'tile',
    base: [88, 90, 94],
    cols: 2,
    rows: 2,
    seed: 7,
    size: 1.2,
    rough: 0.4,
    group: T,
  },
  tileSmall: {
    label: t('Small tile'),
    pattern: 'tile',
    base: [214, 212, 206],
    cols: 6,
    rows: 6,
    seed: 8,
    size: 1.2,
    rough: 0.35,
    group: T,
  }, // 20×20
  terracotta: {
    label: t('Terracotta'),
    pattern: 'tile',
    base: [168, 98, 70],
    cols: 4,
    rows: 4,
    seed: 10,
    blots: 2,
    size: 1.2,
    rough: 0.6,
    group: T,
  }, // 30×30
  marble: {
    label: t('Marble'),
    pattern: 'marble',
    base: [232, 230, 226],
    cols: 2,
    rows: 4,
    seed: 12,
    size: 2.4,
    rough: 0.22,
    group: T,
  },
  checker: {
    label: t('Checkerboard'),
    pattern: 'checker',
    base: [232, 230, 226],
    alt: [42, 42, 44],
    cols: 4,
    seed: 14,
    size: 1.2,
    rough: 0.3,
    group: T,
  }, // 30×30
  concreteDark: {
    label: t('Dark concrete'),
    pattern: 'concrete',
    base: [108, 108, 106],
    size: 3,
    rough: 0.7,
    group: O,
  },
  carpetGrey: {
    label: t('Gray carpet'),
    pattern: 'carpet',
    base: [120, 122, 127],
    size: 1,
    rough: 0.96,
    group: O,
  },
  carpetBlue: {
    label: t('Blue carpet'),
    pattern: 'carpet',
    base: [72, 86, 112],
    size: 1,
    rough: 0.96,
    group: O,
  },
  grass: {label: t('Lawn'), pattern: 'grass', base: [86, 110, 64], size: 2, rough: 0.95, group: O},
  gravel: {label: t('Gravel'), pattern: 'gravel', base: [176, 168, 154], size: 1.2, rough: 0.92, group: O},
};
// A floor kind from a plan file: one of the keys above, as an own key ('toString' is on every object, but is no floor).
export const isFloorKind = (k: string | null | undefined): k is string =>
  k != null && Object.hasOwn(FLOOR_KINDS, k);
export const FLOOR_QUICK = [
  'wood',
  'woodLight',
  'woodDark',
  'herringbone',
  'tile',
  'stone',
  'concrete',
  'carpet',
];
export const FLOOR_GROUPS = [W, H, T, O].map((g): [string, string[]] => [
  g,
  Object.keys(FLOOR_KINDS).filter(k => FLOOR_KINDS[k].group === g),
]);
const hex = (c: RGB): string => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
// h passed the test: it is a '#rrggbb' string
const unhex = (h: string | null | undefined): RGB | null =>
  /^#[0-9a-f]{6}$/i.test(h || '') ? [1, 3, 5].map(i => parseInt(h!.slice(i, i + 2), 16)) : null;
export const floorBase = (kind: string, tint?: string | null): string =>
  hex(unhex(tint) || FLOOR_KINDS[kind].base);
// Bathroom, toilet and laundry: tiles; garage, utility room, basement: concrete; kitchen, balcony, terrace, garden: porcelain stoneware,
// but a kitchen-living room gets parquet; everything else: parquet.
// The demo apartment's names match their ids (bathroom, kitchen, panorama), so we look at the id too.
// by room name, in the eleven UI languages (D-036): bathroom and toilet, living room, kitchen and balcony
export const BATH =
  /ванн|санузел|с\/у|туалет|уборн|душ|bath|shower|en-?suite|wc|toilet|badezimmer|^bad\b|\bbad$|dusche|salle de bain|sdb|douche|badkamer|douche|baño|aseo|ducha|bagno|doccia|łazienk|toalet|prysznic|banheiro|casa de banho|lavabo|chuveiro|badeværelse|bruse|卫生间|浴室|厕所|洗手间/;
export const floorGuess = (room: Room | null | undefined): string => {
  const s = `${room?.name || ''} ${room?.id || ''}`.toLowerCase();
  if (BATH.test(s)) return 'tile';
  // a garage, utility or boiler room, a basement, a shed: concrete; a laundry room: tiles (the homes check: these had parquet)
  // (the garage's and the boiler room's names in all eleven languages, as the room kinds name them: core/overview.ts KIND_NAME)
  if (
    /гараж|котельн|подвал|сарай|мастерск|garag|garaj|garaż|utility|boiler|plant room|basement|cellar|\bshed\b|workshop|keller|hauswirtschaft|heizungsraum|heizraum|schuppen|werkstatt|chaufferie|calderas|caldaia|ketelruimte|stookruimte|bijkeuken|caldeira|sótano|scantinato|piwnica|kotłownia|porão|fyrrum|fyrkælder|teknikrum|bryggers|grovkøkken|kælder|værksted|skur(?:et)?(?![a-zæøå])|车库|锅炉|地下室/.test(
      s,
    )
  )
    return 'concrete';
  if (
    /прачечн|постироч|laundry|waschküche|buanderie|wasruimte|lavadero|lavanderia|pralni|lavandaria|vaskerum|vaskeri|洗衣/.test(
      s,
    )
  )
    return 'tile';
  if (
    /гостин|living|зал|wohnzimmer|salon|séjour|woonkamer|sala|soggiorno|salotto|pokój dzienny|(?:^|[^a-zæøå])stue(?!etage)|dagligstue|opholdsstue|alrum|客厅/.test(
      s,
    )
  )
    return 'wood';
  if (
    /газон|лужайк|(?:^|[^а-яё])двор(?![а-яё])|lawn|backyard|\byard\b|rasen|pelouse|gazon|césped|prato|trawnik|gramado|relvado|græs|plæne|草坪/.test(
      s,
    )
  )
    return 'grass';
  if (
    /кухн|kitchen|балкон|лодж|террас|веранд|патио|(?:^|[^а-яё])сад(?![а-яё])|terrace|patio|porch|\bdeck\b|garden|garten|jardin|jardín|giardino|tuin|ogród|jardim|balcon|panorama|küche|balkon|terrasse|loggia|cuisine|keuken|terras|cocina|balcón|terraza|cucina|balcone|terrazzo|kuchni|taras|cozinha|varanda|sacada|terraço|køkken|altan(?!a)|gård|^haven?(?![^\s\d-])|(?:^|[^a-zæøå])(?:for|bag|køkken|urte|pryd|tag)haven?(?![a-zæøå])|udestue|vinterhave|厨房|阳台/.test(
      s,
    )
  )
    return 'stone';
  return 'wood';
};
export const floorKind = (room: Room | null | undefined): string =>
  isFloorKind(room?.floor) ? room.floor : floorGuess(room);
export const floorColor = (room: Room | null | undefined): string =>
  floorBase(floorKind(room), room?.floorTint);

// deterministic random: the same texture on every run
const rng =
  (seed: number): (() => number) =>
  (): number => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
const N = 1024;
// A new canvas, N × N. Every browser the 3D view runs in gives a canvas a 2D context, hence getContext('2d')! below.
function canvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  return c;
}
const rgb = (c: RGB, k = 1, a = 1): string =>
  `rgba(${Math.round(Math.min(255, c[0] * k))},${Math.round(Math.min(255, c[1] * k))},${Math.round(Math.min(255, c[2] * k))},${a})`;

/** How planks lie in the 2.4 m repeat (plankLayout): rows of planks across it, planks in a row. */
interface PlankLayout {
  rows: number;
  perRow: number;
}
// The planks of a row: where each starts and how long it is (pixels), from the row's random offset. Two a row (the planks'
// own look) splits the row once, between 36 % and 64 %; more cut it evenly with as much play each.
function rowPlanks(r: () => number, perRow: number): Array<[number, number]> {
  const offset = r() * N;
  if (perRow === 1) return [[offset, N]];
  if (perRow === 2) {
    const first = N * (0.36 + r() * 0.28);
    return [
      [offset, first],
      [offset + first, N - first],
    ];
  }
  const cuts = [0];
  for (let i = 1; i < perRow; i++) cuts.push(N * (i / perRow + (r() - 0.5) * (0.56 / perRow)));
  cuts.push(N);
  return cuts.slice(1).map((end, i): [number, number] => [offset + cuts[i], end - cuts[i]]);
}
// ---------- real materials in the floors (D-143) ----------
// Each floor drawn in code takes the grain, the veins or the pile of a real material (materials.ts surfaceDetail): laid over
// each plank, slat or tile at its real size from a place of its own, as an overlay, so the floor keeps its own colour and the
// shade of each plank. Until the material's pictures are decoded (and in flat colours) the floor is drawn as before, its
// grain drawn in code; it is drawn again when they come (refreshFloors).

/** What a floor takes its detail from, and how strongly: its kind's real material. */
interface FloorDetail {
  surface: string;
  strength: number;
}
const WOOD_DETAIL = 0.9;
const FLOOR_DETAIL: Record<string, FloorDetail> = {
  wood: {surface: 'oak', strength: WOOD_DETAIL},
  woodLight: {surface: 'maple', strength: WOOD_DETAIL},
  woodDark: {surface: 'walnut', strength: WOOD_DETAIL},
  oakWhite: {surface: 'whiteOak', strength: WOOD_DETAIL},
  honey: {surface: 'oak', strength: WOOD_DETAIL},
  wenge: {surface: 'walnut', strength: WOOD_DETAIL},
  woodGrey: {surface: 'greyOak', strength: WOOD_DETAIL},
  herringbone: {surface: 'oak', strength: WOOD_DETAIL},
  hbLight: {surface: 'whiteOak', strength: WOOD_DETAIL},
  hbDark: {surface: 'walnut', strength: WOOD_DETAIL},
  hbGrey: {surface: 'greyOak', strength: WOOD_DETAIL},
  marble: {surface: 'marbleWhite', strength: 0.85},
  stone: {surface: 'travertine', strength: 0.35},
  tile: {surface: 'concrete', strength: 0.25},
  tileWhite: {surface: 'concrete', strength: 0.2},
  tileGraphite: {surface: 'concrete', strength: 0.3},
  tileSmall: {surface: 'concrete', strength: 0.25},
  terracotta: {surface: 'concrete', strength: 0.35},
  concrete: {surface: 'concrete', strength: 0.75},
  concreteDark: {surface: 'concrete', strength: 0.75},
  carpet: {surface: 'carpet', strength: 0.8},
  carpetGrey: {surface: 'carpet', strength: 0.8},
  carpetBlue: {surface: 'carpetLoop', strength: 0.8},
};

/** A floor's detail as it is drawn now: the material's grey picture, how many of its pixels make a pixel of the floor's repeat. */
interface DetailDrawing {
  picture: HTMLCanvasElement;
  /** Detail pixels per floor pixel: the picture's px per metre over the floor repeat's px per metre. */
  scale: number;
  strength: number;
}

/** The detail of a floor kind drawn over a repeat of `floorSize` metres; null without one or before its pictures come. */
function floorDetail(kind: string, floorSize: number): DetailDrawing | null {
  const own = FLOOR_DETAIL[kind];
  if (!own) return null;
  const picture = surfaceDetail(own.surface);
  if (!picture) return null;
  const detailPerMetre = picture.width / surfaceSize(own.surface);
  const floorPerMetre = N / floorSize;
  return {picture, scale: detailPerMetre / floorPerMetre, strength: own.strength};
}

/**
 * The detail laid over a rectangle of the floor (a plank, a slat, a tile): from a place of its own in the picture (r), along
 * x or turned to run along y (the veneers' grain runs up their pictures: a plank along x takes them turned).
 */
function overlayDetail(
  g: CanvasRenderingContext2D,
  detail: DetailDrawing,
  r: () => number,
  [x, y, w, h]: [number, number, number, number],
  turned: boolean,
): void {
  const {picture, scale} = detail;
  const size = picture.width;
  // a rectangle larger than the picture repeats it; the place is random within one repeat
  const sx = r() * size;
  const sy = r() * size;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = detail.strength;
  const pattern = g.createPattern(picture, 'repeat')!;
  const matrix = new DOMMatrix();
  if (turned) {
    // picture's y (the grain) along the floor's x
    matrix
      .translateSelf(x, y)
      .rotateSelf(-90)
      .scaleSelf(1 / scale, 1 / scale)
      .translateSelf(-sx, -sy);
  } else {
    matrix
      .translateSelf(x, y)
      .scaleSelf(1 / scale, 1 / scale)
      .translateSelf(-sx, -sy);
  }
  pattern.setTransform(matrix);
  g.fillStyle = pattern;
  g.fillRect(x, y, w, h);
  g.restore();
}

/** The detail laid over the whole repeat (concrete, carpet): a whole number of the picture's repeats, so it stays seamless. */
function overlayWhole(g: CanvasRenderingContext2D, detail: DetailDrawing): void {
  const repeats = Math.max(1, Math.round(N / (detail.picture.width / detail.scale)));
  const scale = detail.picture.width / (N / repeats);
  g.save();
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = detail.strength;
  const pattern = g.createPattern(detail.picture, 'repeat')!;
  pattern.setTransform(new DOMMatrix().scaleSelf(1 / scale, 1 / scale));
  g.fillStyle = pattern;
  g.fillRect(0, 0, N, N);
  g.restore();
}

// Oak planks, 20 cm wide and two a row by default (a plank width and length change how many), a random joint in each row;
// each plank has its own shade and grain. The 2.4 m repeat is seamless.
function wood(
  base: RGB = [178, 147, 114],
  seed = 11,
  {rows, perRow}: PlankLayout = {rows: 12, perRow: 2},
  detail: DetailDrawing | null = null,
): HTMLCanvasElement {
  const c = canvas();
  const g = c.getContext('2d')!;
  const r = rng(seed);
  const h = N / rows;
  g.fillStyle = rgb(base);
  g.fillRect(0, 0, N, N);
  const joints: Point[] = [];
  for (let i = 0; i < rows; i++) {
    const y = i * h;
    for (const [a, len] of rowPlanks(r, perRow)) {
      joints.push([a % N, y]);
      // plank parameters are chosen once: the plank is also drawn shifted by the texture width so the joint across the edge matches
      const k = 0.94 + r() * 0.11;
      const warm = r() * 0.05 - 0.025;
      const tone = [base[0] * (1 + warm), base[1], base[2] * (1 - warm * 1.5)];
      const lines = Array.from({length: 30}, () => ({
        y: y + 2 + r() * (h - 4),
        a: 0.02 + r() * 0.06,
        w: 0.5 + r() * 1.6,
        amp: 0.6 + r() * 2.2,
        f: 0.002 + r() * 0.006,
        ph: r() * 7,
        dark: r() < 0.8,
      }));
      const knot =
        r() < 0.18 ? {x: r() * len, y: y + h * (0.25 + r() * 0.5), rx: 6 + r() * 10, ry: 2 + r() * 3} : null;
      for (const sh of [0, -N]) {
        const x = a + sh;
        g.save();
        g.beginPath();
        g.rect(x, y, len, h);
        g.clip();
        g.fillStyle = rgb(tone, k);
        g.fillRect(x, y, len, h);
        // a soft band along the plank: the middle is slightly lighter, like a sawn cut
        const grad = g.createLinearGradient(0, y, 0, y + h);
        grad.addColorStop(0, 'rgba(60,35,15,.06)');
        grad.addColorStop(0.5, 'rgba(255,240,215,.05)');
        grad.addColorStop(1, 'rgba(60,35,15,.06)');
        g.fillStyle = grad;
        g.fillRect(x, y, len, h);
        if (detail) {
          // the real grain, from this plank's own place in the picture (the same for its copy across the edge)
          overlayDetail(g, detail, rng(seed * 977 + i * 131 + Math.round(a)), [x, y, len, h], true);
          g.restore();
          continue;
        }
        for (const l of lines) {
          g.strokeStyle = l.dark ? `rgba(70,42,18,${l.a})` : `rgba(255,236,205,${l.a * 0.8})`;
          g.lineWidth = l.w;
          g.beginPath();
          for (let t = 0; t <= len; t += 12) {
            const yy = l.y + Math.sin(t * l.f + l.ph) * l.amp;
            t ? g.lineTo(x + t, yy) : g.moveTo(x, yy);
          }
          g.stroke();
        }
        if (knot) {
          g.fillStyle = 'rgba(80,48,20,.22)';
          g.beginPath();
          g.ellipse(x + knot.x, knot.y, knot.rx, knot.ry, 0, 0, 7);
          g.fill();
          g.strokeStyle = 'rgba(80,48,20,.12)';
          g.lineWidth = 1;
          g.beginPath();
          g.ellipse(x + knot.x, knot.y, knot.rx * 1.8, knot.ry * 1.9, 0, 0, 7);
          g.stroke();
        }
        g.restore();
      }
    }
  }
  // joints: a dark line with a light bevel below it
  for (let i = 0; i <= rows; i++) {
    const y = i * h;
    g.fillStyle = 'rgba(55,34,16,.38)';
    g.fillRect(0, y - 1, N, 2);
    g.fillStyle = 'rgba(255,236,205,.12)';
    g.fillRect(0, y + 1, N, 1);
  }
  for (const [x, y] of joints)
    for (const sh of [0, N]) {
      g.fillStyle = 'rgba(55,34,16,.32)';
      g.fillRect(x - sh - 1, y, 2, h);
    }
  return c;
}
/** How a floor's tiles are drawn (tiles, checker): the joints' colour and width across and along (pixels), the layout. */
interface TileDrawing {
  grout: string;
  jointAcross?: number;
  jointAlong?: number;
  bond?: boolean;
}
// The joint the tile floors have always had: 3 px of the 1024 px repeat.
const FLOOR_JOINT_PX = 3;
// One tile: its own barely visible shade, soft blotches (marble, porcelain) and fine specks, all from r.
function tileBody(
  g: CanvasRenderingContext2D,
  r: () => number,
  [x0, y0, w, h]: [number, number, number, number],
  base: RGB,
  blots: number,
  detail: DetailDrawing | null = null,
): void {
  const k = 0.975 + r() * 0.05;
  g.fillStyle = rgb(base, k);
  g.fillRect(x0, y0, w, h);
  if (detail) {
    overlayDetail(g, detail, r, [x0, y0, w, h], false);
    return;
  }
  g.save();
  g.beginPath();
  g.rect(x0, y0, w, h);
  g.clip();
  for (let n = 0; n < blots; n++) {
    const x = x0 + r() * w;
    const y = y0 + r() * h;
    const rad = 20 + r() * 120;
    const l = r() < 0.5;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, l ? 'rgba(255,255,255,.035)' : 'rgba(70,60,50,.03)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let n = 0; n < 900; n++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(60,55,50,.06)';
    g.fillRect(x0 + r() * w, y0 + r() * h, 1.3, 1.3);
  }
  g.restore();
}
// Tile: squares or rectangles with a thin joint, each with a barely visible color variation, like porcelain stoneware.
// In a running bond every other row is offset by half a tile; the tile cut by the repeat's edge is drawn on both sides.
function tiles(
  base: RGB,
  cols: number,
  rows: number,
  seed: number,
  {
    blots = 0,
    grout,
    jointAcross = FLOOR_JOINT_PX,
    jointAlong = FLOOR_JOINT_PX,
    bond = false,
    detail = null,
  }: TileDrawing & {blots?: number; detail?: DetailDrawing | null},
): HTMLCanvasElement {
  const c = canvas();
  const g = c.getContext('2d')!;
  const r = rng(seed);
  const w = N / cols;
  const h = N / rows;
  if (!bond) {
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) tileBody(g, r, [i * w, j * h, w, h], base, blots, detail);
    // the joint is drawn along the edge of every tile (half on each side), so it stays whole at the repeat boundary
    g.fillStyle = grout;
    for (let i = 0; i <= cols; i++) g.fillRect(i * w - jointAcross / 2, 0, jointAcross, N);
    for (let j = 0; j <= rows; j++) g.fillRect(0, j * h - jointAlong / 2, N, jointAlong);
    return c;
  }
  for (let j = 0; j < rows; j++) {
    const shift = j % 2 ? w / 2 : 0;
    for (let i = 0; i < cols; i++) {
      const x = i * w + shift;
      // each tile its own random numbers, so the part past the edge is the same tile again on the other side
      const tileSeed = seed * 7919 + j * 131 + i;
      tileBody(g, rng(tileSeed), [x, j * h, w, h], base, blots, detail);
      if (x + w > N) tileBody(g, rng(tileSeed), [x - N, j * h, w, h], base, blots, detail);
    }
  }
  g.fillStyle = grout;
  for (let j = 0; j < rows; j++) {
    const shift = j % 2 ? w / 2 : 0;
    for (let i = 0; i <= cols; i++) g.fillRect(i * w + shift - jointAcross / 2, j * h, jointAcross, h);
  }
  for (let j = 0; j <= rows; j++) g.fillRect(0, j * h - jointAlong / 2, N, jointAlong);
  return c;
}
// Herringbone: 4:1 slats, axes along the walls (in 3D it is rotated along the room). “Horizontal–vertical” chains run
// diagonally and repeat every 2n slats on both axes, so the texture is seamless; a slat's tone depends on its place in the repeat.
// A slat is n times as long as it is wide (4 by default; a slat's width and length change it).
function herringbone(
  base: RGB = [176, 141, 106],
  n = 4,
  detail: DetailDrawing | null = null,
): HTMLCanvasElement {
  const c = canvas();
  const g = c.getContext('2d')!;
  const P = 2 * n;
  const u = N / P;
  g.fillStyle = rgb(base);
  g.fillRect(0, 0, N, N);
  const md = (a: number, b: number): number => ((a % b) + b) % b;
  const hash = (x: number, y: number, t: number): number => {
    let h = x * 374761393 + y * 668265263 + t * 69069;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const plank = (x: number, y: number, w: number, h: number, vert: boolean): void => {
    const key = hash(md(x, P), md(y, P), vert ? 1 : 0);
    const r = rng(Math.floor(key * 1e6));
    const k = 0.95 + key * 0.08;
    const warm = r() * 0.03 - 0.015;
    const tone = [base[0] * (1 + warm), base[1], base[2] * (1 - warm * 1.5)];
    const X = x * u;
    const Y = y * u;
    const W = w * u;
    const H = h * u;
    g.save();
    g.beginPath();
    g.rect(X, Y, W, H);
    g.clip();
    g.fillStyle = rgb(tone, k);
    g.fillRect(X, Y, W, H);
    if (detail) {
      overlayDetail(g, detail, rng(Math.floor(key * 1e6) + 7), [X, Y, W, H], !vert);
      g.restore();
      g.strokeStyle = 'rgba(55,34,16,.3)';
      g.lineWidth = 1.6;
      g.strokeRect(X, Y, W, H);
      return;
    }
    for (let i = 0; i < 9; i++) {
      const o = 2 + r() * ((vert ? W : H) - 4);
      const a = 0.02 + r() * 0.06;
      const amp = 0.5 + r() * 1.6;
      const f = 0.004 + r() * 0.01;
      const ph = r() * 7;
      g.strokeStyle = r() < 0.8 ? `rgba(70,42,18,${a})` : `rgba(255,236,205,${a * 0.8})`;
      g.lineWidth = 0.5 + r() * 1.3;
      g.beginPath();
      for (let t = 0; t <= (vert ? H : W); t += 10) {
        const q = o + Math.sin(t * f + ph) * amp;
        vert
          ? t
            ? g.lineTo(X + q, Y + t)
            : g.moveTo(X + q, Y)
          : t
            ? g.lineTo(X + t, Y + q)
            : g.moveTo(X, Y + q);
      }
      g.stroke();
    }
    g.restore();
    g.strokeStyle = 'rgba(55,34,16,.3)';
    g.lineWidth = 1.6;
    g.strokeRect(X, Y, W, H);
  };
  for (let s = -2 * P; s <= 2 * P; s += P)
    for (let k = -2 * P; k <= 2 * P; k++) {
      plank(k + s, k, n, 1, false);
      plank(k + s, k + 1, 1, n, true);
    }
  return c;
}
// Concrete (microcement): an even gray with soft blotches and fine grain; the blotches are also drawn shifted by the width, so there is no seam.
function concrete(base: RGB = [168, 167, 163], detail: DetailDrawing | null = null): HTMLCanvasElement {
  const c = canvas();
  const g = c.getContext('2d')!;
  const r = rng(21);
  g.fillStyle = rgb(base);
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 70; i++) {
    const x = r() * N;
    const y = r() * N;
    const rad = 60 + r() * 260;
    const l = r() < 0.5;
    const a = 0.02 + r() * 0.04;
    for (const dx of [-N, 0, N])
      for (const dy of [-N, 0, N]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
        gr.addColorStop(0, l ? `rgba(255,255,255,${a})` : `rgba(60,58,55,${a})`);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
      }
  }
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.06)' : 'rgba(40,40,38,.06)';
    g.fillRect(r() * N, r() * N, 1.4, 1.4);
  }
  if (detail) overlayWhole(g, detail);
  return c;
}
// Carpet: soft pile, dense fine grain and a slight tone variation.
function carpet(base: RGB = [155, 149, 139], detail: DetailDrawing | null = null): HTMLCanvasElement {
  const c = canvas();
  const g = c.getContext('2d')!;
  const r = rng(31);
  g.fillStyle = rgb(base);
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 40; i++) {
    const x = r() * N;
    const y = r() * N;
    const rad = 60 + r() * 120;
    const a = 0.02 + r() * 0.025;
    for (const dx of [-N, 0, N])
      for (const dy of [-N, 0, N]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
        gr.addColorStop(0, `rgba(${r() < 0.5 ? '255,255,255' : '50,45,40'},${a})`);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
      }
  }
  for (let i = 0; i < 140000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,250,240,.07)' : 'rgba(45,40,35,.08)';
    g.fillRect(r() * N, r() * N, 1, 1);
  }
  // tufts a few millimetres across, so the pile still reads from across the room (D-080: the carpet looked a flat colour)
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,250,240,.06)' : 'rgba(40,35,30,.07)';
    g.fillRect(r() * N, r() * N, 3, 3);
  }
  if (detail) overlayWhole(g, detail);
  return c;
}
// Lawn: mown grass — soft lighter and darker patches (drawn shifted by the width too, no seam) and thousands of short blades leaning
// every way in greens from olive to fresh, a few dry ones.
function grass(base: RGB = [86, 110, 64]): HTMLCanvasElement {
  const c = canvas();
  const g = c.getContext('2d')!;
  const r = rng(41);
  g.fillStyle = rgb(base);
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 60; i++) {
    const x = r() * N;
    const y = r() * N;
    const rad = 80 + r() * 240;
    const l = r() < 0.5;
    const a = 0.04 + r() * 0.06;
    for (const dx of [-N, 0, N])
      for (const dy of [-N, 0, N]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
        gr.addColorStop(0, l ? `rgba(170,190,120,${a})` : `rgba(40,55,30,${a})`);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
      }
  }
  g.lineCap = 'round';
  for (let i = 0; i < 22000; i++) {
    const x = r() * N;
    const y = r() * N;
    const a = r() * Math.PI * 2;
    const L = 4 + r() * 7;
    const k = 0.75 + r() * 0.6;
    const dry = r() < 0.04;
    g.strokeStyle = dry
      ? `rgba(196,180,120,.5)`
      : rgb([base[0] * (0.85 + r() * 0.3), base[1], base[2] * (0.8 + r() * 0.4)], k, 0.55);
    g.lineWidth = 1 + r() * 1.2;
    for (const dx of x < 12 ? [0, N] : x > N - 12 ? [0, -N] : [0])
      for (const dy of y < 12 ? [0, N] : y > N - 12 ? [0, -N] : [0]) {
        g.beginPath();
        g.moveTo(x + dx, y + dy);
        g.lineTo(x + dx + Math.cos(a) * L, y + dy + Math.sin(a) * L);
        g.stroke();
      }
  }
  return c;
}
// Gravel: small rounded stones of warm grays, packed, with shadows under them.
function gravel(base: RGB = [176, 168, 154]): HTMLCanvasElement {
  const c = canvas();
  const g = c.getContext('2d')!;
  const r = rng(43);
  g.fillStyle = rgb(base, 0.82);
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 9000; i++) {
    const x = r() * N;
    const y = r() * N;
    const rx = 3 + r() * 5;
    const ry = rx * (0.6 + r() * 0.4);
    const a = r() * Math.PI;
    const k = 0.8 + r() * 0.4;
    for (const dx of x < 10 ? [0, N] : x > N - 10 ? [0, -N] : [0])
      for (const dy of y < 10 ? [0, N] : y > N - 10 ? [0, -N] : [0]) {
        g.fillStyle = 'rgba(40,36,30,.25)';
        g.beginPath();
        g.ellipse(x + dx + 1.2, y + dy + 1.6, rx, ry, a, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = rgb(base, k);
        g.beginPath();
        g.ellipse(x + dx, y + dy, rx, ry, a, 0, Math.PI * 2);
        g.fill();
      }
  }
  return c;
}
// Marble: slabs with soft clouds and thin veins (also drawn shifted by the width, so there is no seam at the repeat).
// The veins are laid over the whole repeat; a slab size changes only how many slabs it holds.
function marble(
  base: RGB,
  cols: number,
  rows: number,
  seed: number,
  detail: DetailDrawing | null = null,
): HTMLCanvasElement {
  const c = tiles(base, cols, rows, seed, {
    blots: 6,
    grout: `rgba(${base.map(v => (v * 0.7) | 0).join(',')},.35)`,
    detail,
  });
  // the real veins are in the detail
  if (detail) return c;
  const g = c.getContext('2d')!;
  const r = rng(seed + 100);
  for (let i = 0; i < 14; i++) {
    let x = r() * N;
    let y = r() * N;
    let a = r() * Math.PI * 2;
    const pts = [[x, y]];
    for (let k = 0; k < 40; k++) {
      a += (r() - 0.5) * 0.6;
      x += Math.cos(a) * 14;
      y += Math.sin(a) * 14;
      pts.push([x, y]);
    }
    const w = 0.4 + r() * 1.4;
    const al = 0.06 + r() * 0.14;
    for (const dx of [-N, 0, N])
      for (const dy of [-N, 0, N]) {
        g.strokeStyle = `rgba(${base.map(v => (v * 0.55) | 0).join(',')},${al})`;
        g.lineWidth = w;
        g.beginPath();
        pts.forEach(([px, py], k) => (k ? g.lineTo(px + dx, py + dy) : g.moveTo(px + dx, py + dy)));
        g.stroke();
      }
  }
  return c;
}
// The checkerboard's joints by default: a mid grey, half see-through.
const CHECKER_GROUT = 'rgba(120,120,116,.5)';
// Checker: tiles of two alternating colors, cols × rows in the repeat (both even, so it repeats).
function checker(
  base: RGB,
  alt: RGB,
  cols: number,
  seed: number,
  {
    rows = cols,
    grout = CHECKER_GROUT,
    jointAcross = FLOOR_JOINT_PX,
    jointAlong = FLOOR_JOINT_PX,
  }: Partial<TileDrawing> & {rows?: number} = {},
): HTMLCanvasElement {
  const c = canvas();
  const g = c.getContext('2d')!;
  const r = rng(seed);
  const w = N / cols;
  const h = N / rows;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const col = (i + j) % 2 ? alt : base;
      const k = 0.98 + r() * 0.04;
      g.fillStyle = rgb(col, k);
      g.fillRect(i * w, j * h, w, h);
      for (let n = 0; n < 500; n++) {
        g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(40,40,40,.05)';
        g.fillRect(i * w + r() * w, j * h + r() * h, 1.3, 1.3);
      }
    }
  g.fillStyle = grout;
  for (let i = 0; i <= Math.max(cols, rows); i++) {
    if (i <= cols) g.fillRect(i * w - jointAcross / 2, 0, jointAcross, N);
    if (i <= rows) g.fillRect(0, i * h - jointAlong / 2, N, jointAlong);
  }
  return c;
}
// ---------- pattern parameters (D-089) ----------
// A finish may have its pattern set like the real one: a plank's width and length, a tile's size, joint, grout colour and
// layout, a stripe's width and second colour, a brick's size and mortar. Each finish takes only those that mean something for
// how it is drawn (patternSpec); none set: the finish's own look, exactly as before. The AI build sets them from the video;
// by hand they are set in the finish popup.

/** One size a pattern takes (PatternSpec): what the panel calls it, the range it offers and the finish's own, metres. */
export interface PatternSize {
  label: string;
  min: number;
  max: number;
  own: number;
}

/**
 * The pattern parameters a finish uses (D-089), with their own values: tile[0] (width), tile[1] (height; its own label when
 * it is not the second side of the same thing — the dado rail of classic panels), the joint, the joint's and the second
 * colour, the layout of tiles.
 */
export interface PatternSpec {
  width?: PatternSize;
  height?: PatternSize & {named?: boolean};
  joint?: PatternSize;
  /** The joints' own colour ('#rrggbb', near what is drawn). */
  grout?: string;
  /** The second colour's own ('#rrggbb'). */
  tint2?: string;
  /** How its tiles lie by default. */
  lay?: TileLayout;
}

const size = (label: string, min: number, max: number, own: number): PatternSize => ({label, min, max, own});
const shade = (c: RGB, k: number): string => hex(c.map(v => Math.min(255, v * k)));
// The floors' default joint: base × 0.62 at 55 % over the tile — about base × 0.79.
const FLOOR_GROUT_SHADE = 0.45 + 0.62 * 0.55;

/** The pattern parameters a floor finish uses, with its own values. */
function floorSpec(K: FloorKind): PatternSpec {
  switch (K.pattern) {
    case 'planks':
      return {width: size(t('Plank'), 0.06, 0.4, 0.2), height: size(t('Plank'), 0.4, 2.4, 1.2)};
    case 'herringbone':
      return {width: size(t('Plank'), 0.05, 0.2, 0.1), height: size(t('Plank'), 0.2, 0.9, 0.4)};
    case 'tile':
      return {
        width: size(t('Tile'), 0.05, 1.6, K.size / K.cols),
        height: size(t('Tile'), 0.05, 1.6, K.size / K.rows),
        joint: size(t('Joint'), 0, 0.015, (FLOOR_JOINT_PX / N) * K.size), // as drawn: 3 px of the repeat
        grout: shade(K.base, FLOOR_GROUT_SHADE),
        lay: 'grid',
      };
    case 'marble':
      return {
        width: size(t('Slab'), 0.3, 1.6, K.size / K.cols),
        height: size(t('Slab'), 0.3, 1.6, K.size / K.rows),
      };
    case 'checker':
      return {
        width: size(t('Tile'), 0.1, 0.6, K.size / K.cols),
        height: size(t('Tile'), 0.1, 0.6, K.size / K.cols),
        grout: '#bdbdba',
        tint2: hex(K.alt),
      };
    default:
      return {};
  }
}

/** The pattern parameters a wall finish uses, with its own values. */
function wallSpec(K: WallKind): PatternSpec {
  switch (K.pattern) {
    case 'grid':
    case 'bond':
      return {
        width: size(t('Tile'), 0.02, 1.6, K.w),
        height: size(t('Tile'), 0.02, 1.6, K.h),
        joint: size(t('Joint'), 0, 0.015, K.joint),
        grout: shade(K.base, 0.74),
        lay: K.pattern,
      };
    case 'zellige':
      return {
        width: size(t('Tile'), 0.04, 0.3, K.w),
        height: size(t('Tile'), 0.04, 0.3, K.h),
        joint: size(t('Joint'), 0, 0.015, K.joint),
        grout: shade(K.base, 0.84),
      };
    case 'brick':
      return {
        width: size(t('Brick'), 0.1, 0.5, K.w),
        height: size(t('Brick'), 0.03, 0.2, K.h),
        joint: size(t('Joint'), 0, 0.03, K.joint),
        grout: '#adaa9e',
      };
    case 'ledgestone':
      return {
        width: size(t('Stone'), 0.1, 0.8, K.w),
        height: size(t('Stone'), 0.04, 0.3, K.h),
        joint: size(t('Joint'), 0, 0.02, K.joint),
        grout: shade(K.base, 0.45),
      };
    case 'slats':
      return {
        width: size(t('Slat'), 0.01, 0.4, K.w),
        joint: size(t('Gap'), 0, 0.05, K.joint),
        grout: shade(K.base, 0.3),
      };
    case 'stripes':
      return {width: size(t('Stripe'), 0.01, 0.5, K.w), tint2: shade(K.base, 0.86)};
    case 'fluted':
      return {width: size(t('Flute'), 0.01, 0.15, K.w)};
    case 'deco':
      return {
        width: size(t('Repeat'), 0.1, 1, K.w),
        height: size(t('Repeat'), 0.1, 1, K.h),
        tint2: '#bd9c63',
      };
    case 'boiserie':
      return {
        width: size(t('Panel|wall'), 0.3, 2, K.w),
        height: {...size(t('Rail'), 0.5, 1.5, K.h), named: true},
      };
    case 'marble':
      return {
        width: size(t('Slab'), 0.3, 2.5, K.w),
        height: size(t('Slab'), 0.3, 2.5, K.h),
      };
    default:
      return {};
  }
}

/** The pattern parameters a finish uses (floor: FLOOR_KINDS, wall: WALL_KINDS); none for a key the editor does not have. */
export function patternSpec(type: 'floor' | 'wall', key: string): PatternSpec {
  if (type === 'floor') return isFloorKind(key) ? floorSpec(FLOOR_KINDS[key]) : {};
  return isWallKind(key) ? wallSpec(WALL_KINDS[key]) : {};
}

/** Of a pattern, the well-formed parameters (pieces.ts wellFormedPattern) the finish uses; the others are left out. */
export function usedPattern(
  type: 'floor' | 'wall',
  key: string,
  fields: FinishPattern | null | undefined,
): FinishPattern {
  const spec = patternSpec(type, key);
  const wellFormed = wellFormedPattern(fields);
  const used: FinishPattern = {};
  if (spec.width && wellFormed.tile) used.tile = wellFormed.tile;
  if (spec.joint && wellFormed.joint != null) used.joint = wellFormed.joint;
  if (spec.grout && wellFormed.grout) used.grout = wellFormed.grout;
  if (spec.tint2 && wellFormed.tint2) used.tint2 = wellFormed.tint2;
  if (spec.lay && wellFormed.lay) used.lay = wellFormed.lay;
  return used;
}

/** A room's floor to draw: its key, tint and the pattern it uses (only with a floor of its own: a guess has the guess's look). */
export function roomFloor(room: Room | null | undefined): Finish {
  const k = floorKind(room);
  const finish: Finish = {k, tint: room?.floorTint || null};
  if (!isFloorKind(room?.floor)) return finish;
  return {...finish, ...usedPattern('floor', k, room.floorPattern)};
}

// ---------- the floor's layout in its repeat ----------
// A floor texture is one 1024 px repeat laid along the room (floorUV). Its own sizes come from the finish (size, cols,
// rows); a pattern's sizes change how many planks or tiles the repeat holds and, for tiles, how big the repeat is.

/** How a floor finish fills its repeat (floorLayout): the repeat's size along and across (metres), and its pieces. */
interface FloorLayout {
  repeat: [number, number];
  /** Tiles, slabs, checker squares: how many along and across. */
  cols: number;
  rows: number;
  /** Planks: rows across the repeat and planks in a row. */
  planks: PlankLayout;
  /** Herringbone: a slat's length in widths. */
  slatRatio: number;
}
// A tile floor's repeat holds tiles up to about this long (metres), so a texture pixel stays a few millimetres.
const TILE_REPEAT_METRES = 1.2;
// At most this many tiles or plank rows along one side of a repeat (the joints would be thinner than a pixel).
const MOST_PER_REPEAT = 48;
const clampCount = (value: number, least: number): number =>
  Math.max(least, Math.min(MOST_PER_REPEAT, Math.round(value)));
const evenCount = (value: number): number => 2 * Math.max(1, Math.round(clampCount(value, 1) / 2));

/** How the floor finish fills its repeat with these pattern parameters (only well-formed, used ones: usedPattern). */
function floorLayout(kind: string, pattern: FinishPattern = {}): FloorLayout {
  const K = FLOOR_KINDS[kind];
  const cols = K.cols ?? 1;
  const own: FloorLayout = {
    repeat: [K.size, K.size],
    cols,
    rows: K.pattern === 'checker' ? cols : (K.rows ?? 1),
    planks: {rows: 12, perRow: 2},
    slatRatio: 4,
  };
  const tile = pattern.tile;
  if (!tile) {
    if (pattern.lay === 'bond') own.rows = evenCount(own.rows);
    return own;
  }
  const [width, length] = tile;
  if (K.pattern === 'planks')
    return {
      ...own,
      planks: {rows: clampCount(K.size / width, 2), perRow: clampCount(K.size / length, 1)},
    };
  if (K.pattern === 'herringbone') {
    const slatRatio = Math.max(2, Math.min(10, Math.round(length / width)));
    const side = 2 * slatRatio * width;
    return {...own, slatRatio, repeat: [side, side]};
  }
  // tiles, slabs, a checkerboard: whole tiles along the repeat; a checkerboard and a running bond need even counts to repeat
  const even = K.pattern === 'checker' || pattern.lay === 'bond';
  const along = clampCount(TILE_REPEAT_METRES / width, 1);
  const across = clampCount(TILE_REPEAT_METRES / length, 1);
  const tilesAlong = K.pattern === 'checker' ? evenCount(along) : along;
  const tilesAcross = even ? evenCount(across) : across;
  return {
    ...own,
    cols: tilesAlong,
    rows: tilesAcross,
    repeat: [tilesAlong * width, tilesAcross * length],
  };
}

/** How many metres one repeat of a floor's texture covers along and across the room (floorUV). */
export const floorRepeat = (kind: string, pattern?: FinishPattern): [number, number] =>
  floorLayout(kind, pattern).repeat;

/** A joint in metres as pixels of a repeat side: at least one pixel, so a thin joint still shows. */
const jointPixels = (joint: number, side: number): number =>
  joint > 0 ? Math.max(1, (joint / side) * N) : 0;

/**
 * How the tiles' joints are drawn: the default, or the pattern's joint width, colour and layout. A tile size set without a
 * joint keeps the finish's own joint in millimetres (ownJoint), not in pixels of the new repeat.
 */
function tileDrawing(
  layout: FloorLayout,
  pattern: FinishPattern,
  grout: string,
  ownJoint: number,
): TileDrawing {
  const drawing: TileDrawing = {grout: pattern.grout ? rgb(unhex(pattern.grout)!) : grout};
  const joint = pattern.joint ?? (pattern.tile ? ownJoint : null);
  if (joint != null) {
    drawing.jointAcross = jointPixels(joint, layout.repeat[0]);
    drawing.jointAlong = jointPixels(joint, layout.repeat[1]);
  }
  if (pattern.lay === 'bond') drawing.bond = true;
  return drawing;
}

// Draw a covering: a custom color (tint) replaces the base one; the tile joint is derived from the color; the pattern's
// parameters (used ones only) change the sizes, the joints and the second colour.
function drawFloor(kind: string, tint?: string | null, pattern: FinishPattern = {}): HTMLCanvasElement {
  const K = FLOOR_KINDS[kind];
  const base = unhex(tint) || K.base;
  const grout = `rgba(${base.map(v => (v * 0.62) | 0).join(',')},.55)`;
  const layout = floorLayout(kind, pattern);
  const ownJoint = (FLOOR_JOINT_PX / N) * K.size;
  const detail = floorDetail(kind, floorRepeat(kind, pattern)[0]);
  switch (K.pattern) {
    case 'planks':
      return wood(base, K.seed, layout.planks, detail);
    case 'herringbone':
      return herringbone(base, layout.slatRatio, detail);
    case 'concrete':
      return concrete(base, detail);
    case 'carpet':
      return carpet(base, detail);
    case 'grass':
      return grass(base);
    case 'gravel':
      return gravel(base);
    case 'marble':
      return marble(base, layout.cols, layout.rows, K.seed, detail);
    case 'checker':
      return checker(base, unhex(pattern.tint2) || K.alt, layout.cols, K.seed, {
        ...tileDrawing(layout, pattern, CHECKER_GROUT, ownJoint),
        rows: layout.rows,
      });
    default:
      return tiles(base, layout.cols, layout.rows, K.seed, {
        blots: K.blots || 0,
        ...tileDrawing(layout, pattern, grout, ownJoint),
        detail,
      });
  }
}
const texCache = new Map<string, THREE.CanvasTexture>();
const swCache = new Map<string, string>();
const drawn = new Map<string, HTMLCanvasElement>();
// One string per floor finish drawn: the key, the tint and the pattern (none: as before the patterns).
const floorCacheKey = (kind: string, tint?: string | null, pattern?: FinishPattern): string =>
  kind +
  '|' +
  (tint || '') +
  (pattern && hasPattern(pattern) ? '|' + patternKey(pattern) : '') +
  (realMaterials() ? '' : '|flat');
// (Each cache's get! below: the entry was set just before.)
/** The floors drawn so far by their key: what to draw them again from, and whether they had their real detail. */
const drawnFrom = new Map<
  string,
  {kind: string; tint?: string | null; pattern?: FinishPattern; detailed: boolean}
>();
const drawOnce = (kind: string, tint?: string | null, pattern?: FinishPattern): HTMLCanvasElement => {
  const k = floorCacheKey(kind, tint, pattern);
  if (!drawn.has(k)) {
    drawn.set(k, drawFloor(kind, tint, pattern));
    drawnFrom.set(k, {kind, tint, pattern, detailed: floorDetail(kind, 1) !== null});
  }
  return drawn.get(k)!;
}; // drawn once, both for 3D and for the swatch
/**
 * The floors drawn before their real material's pictures came, drawn again into the same canvas with them: the textures made
 * from them take it up, the swatches are made anew. Called as each surface is decoded (materials.ts onSurfaceLoad).
 */
function refreshFloors(): void {
  for (const [key, from] of drawnFrom) {
    if (from.detailed || floorDetail(from.kind, 1) === null) continue;
    const canvas = drawn.get(key)!;
    const fresh = drawFloor(from.kind, from.tint, from.pattern);
    const context = canvas.getContext('2d')!;
    context.clearRect(0, 0, N, N);
    context.drawImage(fresh, 0, 0);
    from.detailed = true;
    const texture = texCache.get(key);
    if (texture) texture.needsUpdate = true;
    swCache.delete(key);
  }
}
onSurfaceLoad(refreshFloors);
// A floor swatch for the room panel: a ~60 cm piece of the texture, 48 px. pattern: only the used, well-formed parameters.
export function floorSwatch(kind: string, tint?: string | null, pattern?: FinishPattern): string {
  const key = floorCacheKey(kind, tint, pattern);
  if (!swCache.has(key)) {
    const src = drawOnce(kind, tint, pattern);
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const [along, across] = floorRepeat(kind, pattern);
    const shareAlong = Math.min(1, 0.6 / along);
    const shareAcross = Math.min(1, 0.6 / across);
    c.getContext('2d')!.drawImage(src, 0, 0, N * shareAlong, N * shareAcross, 0, 0, 48, 48);
    swCache.set(key, c.toDataURL());
  }
  return swCache.get(key)!;
}
export function floorTexture(
  kind: string,
  anisotropy = 8,
  tint?: string | null,
  pattern?: FinishPattern,
): THREE.CanvasTexture {
  const key = floorCacheKey(kind, tint, pattern);
  if (!texCache.has(key)) {
    const t = new THREE.CanvasTexture(drawOnce(kind, tint, pattern));
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    texCache.set(key, t);
  }
  return texCache.get(key)!;
}
// Floor UV mapping: plan meters rotated along the longest edge of the room (planks run along the room, tiles square with the walls).
// size: the metres one repeat covers, or along and across when they differ (a tile's pattern: floorRepeat).
export function floorUV(
  geometry: THREE.BufferGeometry,
  polygon: Outline,
  size: number | [number, number],
): void {
  const [sizeAlong, sizeAcross] = typeof size === 'number' ? [size, size] : size;
  let best = 0;
  let ang = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > best) {
      best = l;
      ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  }
  const c = Math.cos(-ang);
  const s = Math.sin(-ang);
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  // the ShapeGeometry is already rotated into the floor: x is plan x, z is minus plan y
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = -pos.getZ(i);
    uv.setXY(i, (x * c - y * s) / sizeAlong, (x * s + y * c) / sizeAcross);
  }
  uv.needsUpdate = true;
}

// ---------- wall finish ----------
// pattern: paint, grid (tiles in a grid), bond (staggered tiles, “subway tile”), brick, slats (vertical
// battens), concrete; w×h is the tile size (m), joint is the joint (m), panel means tiles only up to this height, paint above.
// The user picks the room's finish (room.wall, room.wallTint) and, optionally, one for a single edge (room.wf[i] = {k, tint});
// if nothing is picked, it goes by name (wallGuess): bathroom and toilet get white tiles up to the ceiling (the owner), everything else warm white.
const WP = t('Paint');
const WPL = t('Plaster');
const WWP = t('Wallpaper');
const WT = t('Tile');
const WB = t('Brick');
const WW = t('Wood');
const WO = t('Other');
export const WALL_KINDS: Record<string, WallKind> = {
  paintWarm: {label: t('Warm white'), pattern: 'paint', base: [240, 236, 229], group: WP},
  paintWhite: {label: t('White'), pattern: 'paint', base: [247, 247, 245], group: WP},
  paintGrey: {label: t('Light gray'), pattern: 'paint', base: [214, 214, 211], group: WP},
  paintGreige: {label: t('Greige'), pattern: 'paint', base: [206, 198, 186], group: WP},
  paintBeige: {label: t('Beige|surface'), pattern: 'paint', base: [228, 214, 192], group: WP},
  paintPink: {label: t('Blush'), pattern: 'paint', base: [224, 199, 192], group: WP},
  paintSage: {label: t('Sage'), pattern: 'paint', base: [180, 190, 170], group: WP},
  paintOlive: {label: t('Olive'), pattern: 'paint', base: [142, 142, 110], group: WP},
  paintBlue: {label: t('Light blue'), pattern: 'paint', base: [178, 197, 211], group: WP},
  paintNavy: {label: t('Navy|surface'), pattern: 'paint', base: [64, 78, 100], group: WP},
  paintTerra: {label: t('Terracotta'), pattern: 'paint', base: [190, 122, 94], group: WP},
  paintGraphite: {label: t('Graphite'), pattern: 'paint', base: [88, 90, 94], group: WP},
  // textures (D-062: the examples looked flat with paint alone): trowelled and lime plaster, wallpapers, classic and fluted panels, marble, zellige
  plaster: {label: t('Venetian plaster'), pattern: 'plaster', base: [208, 198, 184], group: WPL},
  plasterLime: {label: t('Limewash'), pattern: 'limewash', base: [222, 214, 200], group: WPL},
  plasterClay: {label: t('Clay plaster'), pattern: 'limewash', base: [188, 158, 130], group: WPL},
  plasterCharcoal: {label: t('Charcoal plaster'), pattern: 'plaster', base: [86, 84, 82], group: WPL},
  wallpaperStripe: {
    label: t('Striped wallpaper'),
    pattern: 'stripes',
    base: [206, 198, 182],
    w: 0.1,
    group: WWP,
  },
  wallpaperDeco: {
    label: t('Art deco wallpaper'),
    pattern: 'deco',
    base: [52, 70, 64],
    w: 0.26,
    h: 0.26,
    group: WWP,
  },
  wallpaperLinen: {label: t('Linen wallpaper'), pattern: 'linen', base: [214, 206, 192], group: WWP},
  tileWhite: {
    get label(): string {
      return t('White tile {0}', tileSize(this.w, this.h));
    },
    pattern: 'grid',
    base: [238, 238, 234],
    w: 0.6,
    h: 0.3,
    joint: 0.002,
    group: WT,
  },
  tileSquare: {
    get label(): string {
      return t('White tile {0}', tileSize(this.w, this.h));
    },
    pattern: 'grid',
    base: [240, 240, 236],
    w: 0.2,
    h: 0.2,
    joint: 0.002,
    group: WT,
  },
  tileSubway: {
    label: t('Subway tile'),
    pattern: 'bond',
    base: [242, 242, 238],
    w: 0.15,
    h: 0.075,
    joint: 0.002,
    group: WT,
  },
  tileSubwayGreen: {
    label: t('Green subway tile'),
    pattern: 'bond',
    base: [118, 150, 130],
    w: 0.15,
    h: 0.075,
    joint: 0.002,
    group: WT,
  },
  tileGrey: {
    get label(): string {
      return t('Gray tile {0}', tileSize(this.w, this.h));
    },
    pattern: 'grid',
    base: [170, 170, 168],
    w: 0.6,
    h: 0.3,
    joint: 0.002,
    group: WT,
  },
  tileStone: {
    get label(): string {
      return t('Porcelain {0}', tileSize(this.w, this.h));
    },
    pattern: 'grid',
    base: [196, 188, 176],
    w: 1.2,
    h: 0.6,
    joint: 0.002,
    group: WT,
  },
  tilePanel: {
    get label(): string {
      return t('Tile up to {0}', fmtLen(this.panel!, 'm'));
    },
    pattern: 'bond',
    base: [242, 242, 238],
    w: 0.15,
    h: 0.075,
    joint: 0.002,
    panel: 1.2,
    group: WT,
  },
  zellige: {
    label: t('Zellige tile'),
    pattern: 'zellige',
    base: [110, 140, 134],
    w: 0.1,
    h: 0.1,
    joint: 0.002,
    group: WT,
  },
  zelligeWhite: {
    label: t('White zellige'),
    pattern: 'zellige',
    base: [236, 232, 222],
    w: 0.1,
    h: 0.1,
    joint: 0.002,
    group: WT,
  },
  marble: {label: t('Marble'), pattern: 'marble', base: [232, 229, 224], w: 1.2, h: 2.4, group: WT},
  marbleGreen: {label: t('Green marble'), pattern: 'marble', base: [66, 92, 80], w: 1.2, h: 2.4, group: WT},
  brickWhite: {
    label: t('White brick'),
    pattern: 'brick',
    base: [230, 226, 218],
    w: 0.25,
    h: 0.075,
    joint: 0.01,
    group: WB,
  },
  brickRed: {
    label: t('Red brick'),
    pattern: 'brick',
    base: [164, 86, 64],
    w: 0.25,
    h: 0.075,
    joint: 0.01,
    group: WB,
  },
  brickGrey: {
    label: t('Gray brick'),
    pattern: 'brick',
    base: [140, 136, 130],
    w: 0.25,
    h: 0.075,
    joint: 0.01,
    group: WB,
  },
  // stacked stone (ledgestone): split stones of many lengths laid dry in courses, some courses split in two, each stone its
  // own shade from cream to tan
  ledgestone: {
    label: t('Stacked stone'),
    pattern: 'ledgestone',
    base: [222, 212, 192],
    w: 0.36,
    h: 0.1,
    joint: 0.004,
    group: WB,
  },
  ledgestoneGrey: {
    label: t('Gray stacked stone'),
    pattern: 'ledgestone',
    base: [138, 134, 128],
    w: 0.36,
    h: 0.1,
    joint: 0.004,
    group: WB,
  },
  slatsOak: {
    label: t('Oak slats'),
    pattern: 'slats',
    base: [178, 147, 114],
    w: 0.04,
    joint: 0.012,
    group: WW,
  },
  slatsWalnut: {
    label: t('Walnut slats'),
    pattern: 'slats',
    base: [118, 86, 62],
    w: 0.04,
    joint: 0.012,
    group: WW,
  },
  slatsBlack: {
    label: t('Black slats'),
    pattern: 'slats',
    base: [46, 46, 48],
    w: 0.04,
    joint: 0.012,
    group: WW,
  },
  panelsWood: {
    label: t('Wood panels'),
    pattern: 'slats',
    base: [198, 164, 124],
    w: 0.16,
    joint: 0.003,
    group: WW,
  },
  panelsClassic: {
    label: t('Classic panels'),
    pattern: 'boiserie',
    base: [232, 228, 220],
    w: 0.9,
    h: 0.95,
    group: WW,
  }, // w — panel width, h — the dado rail
  flutedWhite: {label: t('Fluted panels'), pattern: 'fluted', base: [232, 228, 220], w: 0.045, group: WW},
  flutedOak: {label: t('Fluted oak'), pattern: 'fluted', base: [176, 140, 102], w: 0.045, group: WW},
  concrete: {label: t('Concrete'), pattern: 'concrete', base: [176, 174, 170], group: WO},
  microcement: {label: t('Microcement'), pattern: 'concrete', base: [212, 206, 198], group: WO},
};
// A wall kind from a plan file: one of the keys above, as an own key (as for floors).
export const isWallKind = (k: string | null | undefined): k is string =>
  k != null && Object.hasOwn(WALL_KINDS, k);
export const WALL_QUICK = [
  'paintWarm',
  'paintWhite',
  'paintGrey',
  'paintGreige',
  'paintSage',
  'tileWhite',
  'brickWhite',
  'slatsOak',
];
export const WALL_GROUPS = [WP, WPL, WWP, WT, WB, WW, WO].map((g): [string, string[]] => [
  g,
  Object.keys(WALL_KINDS).filter(k => WALL_KINDS[k].group === g),
]);
export const wallGuess = (room: Room | null | undefined): string =>
  BATH.test(`${room?.name || ''} ${room?.id || ''}`.toLowerCase()) ? 'tileWhite' : 'paintWarm';
// the finish of the room and of edge i: {k, tint, the pattern it uses, own: the edge has its own setting}
export function roomWall(room: Room | null | undefined): Finish {
  if (!isWallKind(room?.wall)) return {k: wallGuess(room), tint: null};
  return {k: room.wall, tint: room.wallTint, ...usedPattern('wall', room.wall, room.wallPattern)};
}
export function sideWall(room: Room | null | undefined, i: number): WallFinish {
  const o = room?.wf?.[i];
  if (!o || !isWallKind(o.k)) return {...roomWall(room), own: false};
  return {k: o.k, tint: o.tint || null, ...usedPattern('wall', o.k, o), own: true};
}
export const wallBase = (k: string, tint?: string | null): string => hex(unhex(tint) || WALL_KINDS[k].base);
// A finish swatch, 48 px ≈ 60 cm of wall (the same pattern as in the shader). pattern: only the used, well-formed parameters.
const wsCache = new Map<string, string>();
export function wallSwatch(k: string, tint?: string | null, pattern: FinishPattern = {}): string {
  const key = k + '|' + (tint || '') + (hasPattern(pattern) ? '|' + patternKey(pattern) : '');
  if (wsCache.has(key)) return wsCache.get(key)!;
  const K = WALL_KINDS[k];
  const base = unhex(tint) || K.base;
  const width = pattern.tile?.[0] ?? K.w ?? 0;
  const height = pattern.tile?.[1] ?? K.h ?? 0;
  const joint = pattern.joint ?? K.joint ?? 0;
  const grout = unhex(pattern.grout);
  const second = unhex(pattern.tint2);
  const tiles = K.pattern === 'grid' || K.pattern === 'bond' ? (pattern.lay ?? K.pattern) : K.pattern;
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  const g = c.getContext('2d')!;
  const px = 48 / 0.6;
  const r = rng(7);
  g.fillStyle = rgb(base);
  g.fillRect(0, 0, 48, 48);
  if (K.pattern === 'grid' || K.pattern === 'bond' || K.pattern === 'brick') {
    const w = width * px;
    const h = height * px;
    const j = Math.max(1, joint * px);
    for (let y = 0, row = 0; y < 48; y += h, row++)
      for (let x = -(tiles !== 'grid' && row % 2 ? w / 2 : 0); x < 48; x += w) {
        g.fillStyle = rgb(base, K.pattern === 'brick' ? 0.88 + r() * 0.22 : 0.97 + r() * 0.06);
        g.fillRect(x + j / 2, y + j / 2, w - j, h - j);
      }
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = grout ? rgb(grout) : K.pattern === 'brick' ? 'rgb(170,166,158)' : rgb(base, 0.72);
    g.fillRect(0, 0, 48, 48);
    g.globalCompositeOperation = 'source-over';
    if (K.panel) {
      g.fillStyle = rgb(WALL_KINDS.paintWarm.base);
      g.fillRect(0, 0, 48, 16);
    }
  } else if (K.pattern === 'slats') {
    const w = width * px;
    const j = Math.max(1, joint * px);
    g.fillStyle = grout ? rgb(grout) : rgb(base, 0.35);
    g.fillRect(0, 0, 48, 48);
    for (let x = 0; x < 48; x += w + j) {
      g.fillStyle = rgb(base, 0.9 + r() * 0.18);
      g.fillRect(x, 0, w, 48);
    }
  } else if (K.pattern === 'concrete') {
    for (let i = 0; i < 300; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.08)' : 'rgba(40,40,38,.08)';
      g.fillRect(r() * 48, r() * 48, 2, 2);
    }
  } else if (K.pattern === 'plaster' || K.pattern === 'limewash' || K.pattern === 'linen') {
    for (let i = 0; i < 40; i++) {
      const x = r() * 48;
      const y = r() * 48;
      const R = 6 + r() * 14;
      const gr = g.createRadialGradient(x, y, 0, x, y, R);
      gr.addColorStop(0, r() < 0.5 ? 'rgba(255,255,255,.12)' : 'rgba(30,25,20,.10)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 48, 48);
    }
    if (K.pattern === 'linen')
      for (let i = 0; i < 48; i += 2) {
        g.fillStyle = 'rgba(0,0,0,.05)';
        g.fillRect(i, 0, 1, 48);
        g.fillRect(0, i, 48, 1);
      }
  } else if (K.pattern === 'stripes') {
    const w = width * px;
    for (let x = w; x < 48; x += 2 * w) {
      g.fillStyle = second ? rgb(second) : rgb(base, 0.86);
      g.fillRect(x, 0, w, 48);
    }
  } else if (K.pattern === 'deco') {
    const w = width * px * 1.6;
    g.strokeStyle = second ? rgb(second) : 'rgb(194,158,97)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = -48; x < 96; x += w) {
      g.moveTo(x, 0);
      g.lineTo(x + 48, 48);
      g.moveTo(x + 48, 0);
      g.lineTo(x, 48);
    }
    g.stroke();
  } else if (K.pattern === 'boiserie') {
    g.strokeStyle = rgb(base, 0.78);
    g.lineWidth = 1.5;
    g.strokeRect(6, 4, 36, 22);
    g.strokeRect(6, 32, 36, 13);
    g.fillStyle = rgb(base, 0.86);
    g.fillRect(0, 28, 48, 2);
  } else if (K.pattern === 'fluted') {
    const w = Math.max(3, width * px);
    for (let x = 0; x < 48; x += w) {
      const gr = g.createLinearGradient(x, 0, x + w, 0);
      gr.addColorStop(0, rgb(base, 0.62));
      gr.addColorStop(0.5, rgb(base, 1.06));
      gr.addColorStop(1, rgb(base, 0.62));
      g.fillStyle = gr;
      g.fillRect(x, 0, w, 48);
    }
  } else if (K.pattern === 'marble') {
    const dark = base[0] + base[1] + base[2] < 300;
    g.strokeStyle = dark ? 'rgba(255,255,255,.35)' : 'rgba(60,55,50,.3)';
    g.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(r() * 48, 0);
      g.bezierCurveTo(r() * 48, 16, r() * 48, 32, r() * 48, 48);
      g.stroke();
    }
  } else if (K.pattern === 'ledgestone') {
    // courses of stones of many lengths on dark gaps, each its own shade
    const h = height * px;
    g.fillStyle = grout ? rgb(grout) : rgb(base, 0.45);
    g.fillRect(0, 0, 48, 48);
    for (let y = 0; y < 48; y += h) {
      let x = -r() * width * px;
      while (x < 48) {
        const w = width * px * (0.5 + r());
        g.fillStyle = rgb(base, 0.8 + r() * 0.36);
        g.fillRect(x + 0.5, y + 0.5, w - 1, h - 1);
        x += w;
      }
    }
  } else if (K.pattern === 'zellige') {
    const w = width * px;
    const h = height * px;
    if (grout) {
      g.fillStyle = rgb(grout);
      g.fillRect(0, 0, 48, 48);
    }
    for (let y = 0; y < 48; y += h)
      for (let x = 0; x < 48; x += w) {
        g.fillStyle = rgb(base, 0.82 + r() * 0.34);
        g.fillRect(x + 0.5, y + 0.5, w - 1, h - 1);
      }
  }
  const u = c.toDataURL();
  wsCache.set(key, u);
  return u;
}
// The edge map: top-down, 2 cm per pixel; each room edge gets a strip 30 cm inward (ends cut along the corner bisector)
// holding a stack number. In the shader a wall reads the number 9 cm in front of its face. A stack is up to four finishes
// bottom to top with the heights where each next one starts (pieces of finish, pieces.ts, D-084: tiles up to 1.5 m, a
// backsplash); a wall without pieces is a stack of one. Along an edge the stack changes where pieces start and end.
// The finish numbers index a table: color, pattern, sizes.
const FIN_PAT: Record<WallKind['pattern'], number> = {
  paint: 0,
  grid: 1,
  bond: 2,
  slats: 3,
  concrete: 4,
  brick: 5,
  plaster: 6,
  limewash: 7,
  stripes: 8,
  deco: 9,
  boiserie: 10,
  fluted: 11,
  marble: 12,
  zellige: 13,
  linen: 14,
  ledgestone: 15,
};
const TABLE_SIZE = 256; // finishes and stacks per home; number 0 is none
const BAND_STEP = 0.02; // stack heights in steps of 2 cm (up to 5.1 m)

// The finish table's rows: colour and pattern; sizes; the joints' colour (D-089); the second colour (D-089).
const FINISH_ROWS = 4;
// A colour in the table's last two rows: its RGB and this in alpha when it is set (0: the finish's own, as before).
const COLOUR_SET = 255;
// The joints' row of a finish with a pattern but its own joint colour: the shader filters its joints by distance (see
// htJoint in FINISH_GLSL) without taking a colour from the row. A finish without a pattern keeps 0 and the old joints, so an
// old file draws as it did.
const FILTERED_JOINTS = 128;

/** The finish table: one entry per distinct finish (key, tint, tile size, joint, joint colour, second colour, layout). */
function finishTable(): {data: Uint8Array; idOf: (finish: Finish) => number; count: () => number} {
  const data = new Uint8Array(TABLE_SIZE * FINISH_ROWS * 4);
  const ids = new Map<string, number>();
  const idOf = (finish: Finish): number => {
    const kind = WALL_KINDS[finish.k];
    const width = finish.tile?.[0] ?? kind.w ?? 0;
    const height = finish.tile?.[1] ?? kind.h ?? 0;
    const joint = finish.joint ?? kind.joint ?? 0;
    // tiles laid in a grid or offset by half: the grid's or the bond's pattern
    const tiled = kind.pattern === 'grid' || kind.pattern === 'bond';
    const pattern = tiled && finish.lay ? finish.lay : kind.pattern;
    const grout = unhex(finish.grout);
    const second = unhex(finish.tint2);
    const patterned = Boolean(finish.tile || finish.joint != null || grout || second || finish.lay);
    const colours = patterned ? ['', finish.grout || '', finish.tint2 || '', 'filtered'] : [];
    const key = [finish.k, finish.tint || '', width, height, joint, ...colours, pattern].join('|');
    if (ids.has(key)) return ids.get(key)!;
    if (ids.size >= TABLE_SIZE - 1) return 0;
    const id = ids.size + 1;
    const base = unhex(finish.tint) || kind.base;
    ids.set(key, id);
    data.set([base[0], base[1], base[2], FIN_PAT[pattern]], id * 4);
    data.set(
      [
        Math.round(width * 100),
        Math.round(height * 100),
        Math.round((kind.panel || 0) * 100),
        Math.round(joint * 1000),
      ],
      (TABLE_SIZE + id) * 4,
    );
    if (grout) data.set([grout[0], grout[1], grout[2], COLOUR_SET], (2 * TABLE_SIZE + id) * 4);
    else if (patterned) data.set([0, 0, 0, FILTERED_JOINTS], (2 * TABLE_SIZE + id) * 4);
    if (second) data.set([second[0], second[1], second[2], COLOUR_SET], (3 * TABLE_SIZE + id) * 4);
    return id;
  };
  return {data, idOf, count: () => ids.size};
}

/** The stack table: row 0 — up to four finish numbers bottom to top, row 1 — the heights where the 2nd, 3rd and 4th start. */
function stackTable(idOf: (finish: Finish) => number): {
  data: Uint8Array;
  idOf: (bands: FinishBand[]) => number;
} {
  const data = new Uint8Array(TABLE_SIZE * 2 * 4);
  const ids = new Map<string, number>();
  const stackId = (bands: FinishBand[]): number => {
    const finishes = [0, 0, 0, 0];
    const starts = [255, 255, 255, 0];
    bands.forEach((band, j) => {
      finishes[j] = idOf(band.finish);
      if (j > 0) starts[j - 1] = Math.min(255, Math.round(band.bottom / BAND_STEP));
    });
    if (!finishes[0]) return 0;
    const key = finishes.join(',') + '@' + starts.join(',');
    if (ids.has(key)) return ids.get(key)!;
    if (ids.size >= TABLE_SIZE - 1) return 0;
    const id = ids.size + 1;
    ids.set(key, id);
    data.set(finishes, id * 4);
    data.set(starts, (TABLE_SIZE + id) * 4);
    return id;
  };
  return {data, idOf: stackId};
}

export function bakeFinish(
  rooms: Room[],
  {px = 0.02, D = 0.3}: {px?: number; D?: number} = {},
): FinishMaps | null {
  const list = rooms.filter(r => !r.solid && r.polygon?.length > 2);
  if (!list.length) return null;
  const pts = list.flatMap(r => r.polygon);
  const x0 = Math.min(...pts.map(p => p[0])) - 0.5;
  const y0 = Math.min(...pts.map(p => p[1])) - 0.5;
  const x1 = Math.max(...pts.map(p => p[0])) + 0.5;
  const y1 = Math.max(...pts.map(p => p[1])) + 0.5;
  const W = Math.ceil((x1 - x0) / px);
  const H = Math.ceil((y1 - y0) / px);
  const map = new Uint8Array(W * H * 4);
  const finishes = finishTable();
  const stacks = stackTable(finishes.idOf);
  for (const r of list) {
    const P = r.polygon;
    const n = P.length;
    const s = area(P) > 0 ? 1 : -1;
    const nrm = (i: number): Vector => {
      const a = P[i];
      const b = P[(i + 1) % n];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(-(b[1] - a[1]) / l) * s, ((b[0] - a[0]) / l) * s];
    }; // into the room
    const inset = (i: number): Point => {
      const n1 = nrm((i - 1 + n) % n);
      const n2 = nrm(i);
      const d = 1 + n1[0] * n2[0] + n1[1] * n2[1];
      const k = d > 0.2 ? D / d : D / 0.2;
      return [P[i][0] + (n1[0] + n2[0]) * k, P[i][1] + (n1[1] + n2[1]) * k];
    };
    const In = P.map((_, i) => inset(i));
    // A side facing along y goes in red, one facing along x in green (FinishMaps.tex): at a corner whose two sides are of
    // one kind the strips meet on the corner's bisector, as before; of two kinds each strip reaches the corner square.
    const channel = (i: number): number => {
      const [nx, ny] = nrm(i);
      return Math.abs(ny) >= Math.abs(nx) ? 0 : 1;
    };
    const stripEnd = (i: number, corner: number, other: number): Point => {
      if (channel(other) === channel(i)) return In[corner];
      const [nx, ny] = nrm(i);
      return [P[corner][0] + nx * D, P[corner][1] + ny * D];
    };
    for (let i = 0; i < n; i++) {
      const runs = edgeRuns(sideWall(r, i), edgePieces(r, i, isWallKind));
      const ids = runs.map(run => stacks.idOf(run.bands));
      if (!ids.some(id => id)) continue;
      const a = P[i];
      const b = P[(i + 1) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const lengthSquared = dx * dx + dy * dy || 1;
      // which run a point of the strip is in: by where it falls along the edge
      const idAt = (p: Point): number => {
        if (ids.length === 1) return ids[0];
        const along = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared;
        for (let j = 0; j < runs.length; j++) if (along < runs[j].to) return ids[j];
        return ids[ids.length - 1];
      };
      const next = (i + 1) % n;
      const q = [a, b, stripEnd(i, next, next), stripEnd(i, i, (i - 1 + n) % n)];
      const side = channel(i);
      const bx0 = Math.max(0, Math.floor((Math.min(...q.map(p => p[0])) - x0) / px));
      const bx1 = Math.min(W - 1, Math.ceil((Math.max(...q.map(p => p[0])) - x0) / px));
      const by0 = Math.max(0, Math.floor((Math.min(...q.map(p => p[1])) - y0) / px));
      const by1 = Math.min(H - 1, Math.ceil((Math.max(...q.map(p => p[1])) - y0) / px));
      for (let y = by0; y <= by1; y++)
        for (let x = bx0; x <= bx1; x++) {
          const p: Point = [x0 + (x + 0.5) * px, y0 + (y + 0.5) * px];
          if (pointIn(p, q)) map[(y * W + x) * 4 + side] = idAt(p);
        }
    }
  }
  const tex = new THREE.DataTexture(map, W, H);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  const table = (data: Uint8Array, rows: number): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, TABLE_SIZE, rows);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    return t;
  };
  return {
    tex,
    tab: table(finishes.data, FINISH_ROWS),
    stk: table(stacks.data, 2),
    box: [x0, y0, 1 / (W * px), 1 / (H * px)],
    count: finishes.count(),
  };
}
const area = (P: Outline): number =>
  P.reduce((s, p, i) => {
    const q = P[(i + 1) % P.length];
    return s + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2;
const pointIn = ([x, y]: Point, P: Outline): boolean => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i];
    const [xj, yj] = P[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
// wall shader fragment: the finish number in front of the face → color and pattern (grid, staggered, brick, slats, concrete)
export const FINISH_GLSL = `
uniform sampler2D htFin,htFinTab,htFinStk;uniform vec4 htFinBox;uniform float htReal;
float htHash(vec2 c){return fract(sin(dot(c,vec2(127.1,311.7)))*43758.5453);}
float htNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(htHash(i),htHash(i+vec2(1.,0.)),f.x),mix(htHash(i+vec2(0.,1.)),htHash(i+vec2(1.,1.)),f.x),f.y);}
vec3 htLin(vec3 c){return pow(c,vec3(2.2));}
float htFbm(vec2 p){return 0.5*htNoise(p)+0.3*htNoise(p*2.03+7.1)+0.2*htNoise(p*4.11+3.7);}
// The share of a pixel's footprint along one axis (d wide, round x) covered by joints jt wide every p, centred on multiples of
// p: a box filter in closed form, so joints thinner than a pixel fade to their real share of the wall instead of a hatch of
// half-dark lines (D-089: the joints of a set pattern; seen steeply, a wall's height is squeezed and only v's footprint grows).
float htJoint(float x,float p,float jt,float d){d=max(d,1e-5);float a=x+jt*0.5+d*0.5,b=a-d;
  return clamp(((floor(a/p)*jt+min(mod(a,p),jt))-(floor(b/p)*jt+min(mod(b,p),jt)))/d,0.0,1.0);}
void htFinish(inout vec4 dc){
  vec3 n=normalize(htNrm);if(abs(n.y)>0.5)return;
  vec2 pl=vec2(htPos.x,-htPos.z),np=normalize(vec2(n.x,-n.z)),uv=(pl+np*0.09-htFinBox.xy)*htFinBox.zw;
  if(uv.x<=0.0||uv.y<=0.0||uv.x>=1.0||uv.y>=1.0)return;
  // the side's own channel (FinishMaps.tex), the other one for a face the map put in it (a side at 45°)
  vec2 sides=floor(texture2D(htFin,uv).rg*255.0+0.5);bool acrossY=abs(np.y)>=abs(np.x);
  float stack=acrossY?sides.x:sides.y;if(stack<0.5)stack=acrossY?sides.y:sides.x;if(stack<0.5)return;
  // the stack: up to four finishes bottom to top and the heights where the next ones start (pieces of finish, D-084)
  vec4 S=floor(texture2D(htFinStk,vec2((stack+0.5)/256.0,0.25))*255.0+0.5),Z=floor(texture2D(htFinStk,vec2((stack+0.5)/256.0,0.75))*255.0+0.5)*0.02;
  float id=S.r;if(htPos.y>=Z.r)id=S.g;if(htPos.y>=Z.g)id=S.b;if(htPos.y>=Z.b)id=S.a;if(id<0.5)return;
  // the finish: colour and pattern, sizes, and its own joint colour and second colour when set (alpha 1; D-089)
  vec4 A=texture2D(htFinTab,vec2((id+0.5)/256.0,0.125)),B=texture2D(htFinTab,vec2((id+0.5)/256.0,0.375)),
    C=texture2D(htFinTab,vec2((id+0.5)/256.0,0.625)),D=texture2D(htFinTab,vec2((id+0.5)/256.0,0.875));
  bool ownJoint=C.a>0.75,filtered=C.a>0.25,ownSecond=D.a>0.5;
  float pat=floor(A.a*255.0+0.5);vec3 col=htLin(A.rgb);
  float u=dot(pl,vec2(-np.y,np.x)),v=htPos.y,tw=max(0.01,B.r*2.55),th=max(0.01,B.g*2.55),panel=B.b*2.55,jt=B.a*0.255,aa=max(fwidth(u),fwidth(v))+1e-4,fu=fwidth(u),fv=fwidth(v);
  if(panel>0.0&&v>panel){dc.rgb=htLin(vec3(0.941,0.925,0.898));return;}
  float P=pat;bool brick=abs(P-5.0)<0.5,zel=abs(P-13.0)<0.5;
  if((P>0.5&&P<2.5)||brick||zel){float row=floor(v/th),uu=u+((P>1.5&&!zel&&mod(row,2.0)>0.5)?tw*0.5:0.0),cx=floor(uu/tw);
    vec2 f=vec2(uu-cx*tw,v-row*th);float j=min(min(f.x,tw-f.x),min(f.y,th-f.y)),m=1.0-smoothstep(jt*0.5-aa,jt*0.5+aa,j);
    if(filtered)m=1.0-(1.0-htJoint(uu,tw,jt,fu))*(1.0-htJoint(v,th,jt,fv)); // each axis by its own footprint
    vec3 tc=col*(1.0+(htHash(vec2(cx,row))-0.5)*(brick?0.22:zel?0.34:0.05));if(brick)tc*=0.9+0.18*htNoise(vec2(u,v)*60.0);
    if(zel)tc*=0.86+0.18*htNoise(f/tw*2.2+vec2(cx,row)*3.1)+0.1*smoothstep(0.0,0.35*tw,j); // handmade glaze: uneven, lighter in the middle
    col=mix(tc,ownJoint?htLin(C.rgb):brick?htLin(vec3(0.68,0.66,0.62)):col*(zel?0.84:0.74),m);}
  else if(abs(P-3.0)<0.5){float per=tw+jt,cx=floor(u/per),f=u-cx*per,g=smoothstep(tw-aa,tw+aa,f)*(1.0-smoothstep(per-aa,per,f));
    if(filtered)g=htJoint(u-tw-jt*0.5,per,jt,fu);
    col=mix(col*(0.92+0.16*htHash(vec2(cx,3.0))),ownJoint?htLin(C.rgb):col*0.3,g);}
  else if(abs(P-4.0)<0.5)col*=(0.9+0.2*htNoise(vec2(u,v)*2.5))*(0.96+0.08*htNoise(vec2(u,v)*28.0));
  // Venetian plaster: soft clouds and diagonal trowel strokes
  else if(abs(P-6.0)<0.5){float c=htFbm(vec2(u,v)*1.3),k=htNoise(vec2(u*2.6+v*1.1,v*7.0-u*1.7));col*=0.84+0.26*c+0.08*(k-0.5);}
  // limewash, clay: brushed clouds, a faint vertical brush
  else if(abs(P-7.0)<0.5)col*=0.9+0.15*htFbm(vec2(u*0.8,v*1.3))+0.05*(htNoise(vec2(u*16.0,v*2.2))-0.5);
  // striped wallpaper: two tones and a fine line between them
  else if(abs(P-8.0)<0.5){float f=mod(u,tw*2.0),second=smoothstep(tw-aa,tw+aa,f)*(1.0-smoothstep(2.0*tw-aa,2.0*tw,f));
    if(ownSecond)col=mix(col,htLin(D.rgb),second);else col*=mix(1.0,0.86,second);
    col=mix(col,col*0.72,(1.0-smoothstep(0.0015,0.0015+aa,abs(f-tw)))*0.6);}
  // art deco wallpaper: a brass lattice of diamonds with a dot in each
  else if(abs(P-9.0)<0.5){vec2 g=fract(vec2(u/tw,v/th))-0.5;float a2=aa/tw,l=1.0-smoothstep(0.008,0.008+a2*1.5,abs(abs(g.x)+abs(g.y)-0.5)),d=1.0-smoothstep(0.03,0.03+a2*1.5,length(g));
    col=mix(col,ownSecond?htLin(D.rgb):htLin(vec3(0.74,0.61,0.39)),max(l,d)*0.7);}
  // classic panels (boiserie): framed panels below and above a dado rail, a skirting; the frames lit from above
  else if(abs(P-10.0)<0.5){float dado=th,cx=floor(u/tw),fx=u-cx*tw;bool lo=v<dado;
    float y0=lo?0.16:dado+0.14,y1=lo?dado-0.1:2.38,x0=0.09,x1=tw-0.09,dx=min(fx-x0,x1-fx),dy=min(v-y0,y1-v),d=min(dx,dy);
    float e=step(0.0,d)*(1.0-smoothstep(0.016,0.016+aa,d)),lit=(dy<dx)?((v-y0)<(y1-v)?0.84:1.08):((fx-x0)<(x1-fx)?1.06:0.88);
    col*=mix(1.0,lit,e);float r=abs(v-dado);col*=mix(1.0,1.07,1.0-smoothstep(0.02,0.02+aa,r));col*=mix(1.0,0.84,1.0-smoothstep(0.0025,0.0025+aa,abs(r-0.022)));
    col*=mix(1.0,0.9,1.0-smoothstep(0.1,0.1+aa,v));}
  // fluted panels: rounded flutes with a groove between them
  else if(abs(P-11.0)<0.5){float f=fract(u/tw);col*=0.8+0.28*sin(3.14159*f);col*=mix(1.0,0.62,1.0-smoothstep(0.0,0.08+aa/tw,min(f,1.0-f)));}
  // marble: veins over a cloudy ground, slabs with fine seams; on a dark marble the veins are light
  else if(abs(P-12.0)<0.5){vec2 q=vec2(u,v);float n=htFbm(q*1.2),v1=1.0-smoothstep(0.0,0.05,abs(sin((q.x*0.9+q.y*1.6+n*4.5)*1.9))),v2=1.0-smoothstep(0.0,0.025,abs(sin((q.x*2.2-q.y*0.8+n*6.0)*2.6)));
    float lum=dot(col,vec3(0.3,0.6,0.1));vec3 vc=lum<0.15?min(col*3.5+0.1,vec3(1.0)):col*0.55;col*=0.95+0.08*n;col=mix(col,vc,v1*0.5+v2*0.3);
    float sx=mod(u,tw),sy=mod(v,th);col=mix(col,col*0.8,(1.0-smoothstep(0.0,0.0015+aa,min(min(sx,tw-sx),min(sy,th-sy))))*0.5);}
  // stacked stone: courses th high of stones tw long on average, made of half-length cells that each start a new stone or
  // not (a stone at most four cells, up to 2 tw); a third of the stones split in two thin courses; each stone its own cream-to-tan shade
  // and a rough face, lit on its top edge and shaded along its bottom, on dark gaps of a dry stack with ragged edges
  else if(abs(P-15.0)<0.5){float row=floor(v/th),fy=v-row*th,cw=tw*0.5,cu=u+htHash(vec2(row,7.3))*tw*3.0,ci=floor(cu/cw);
    // a cell's left edge is a joint at random or on every fourth cell, so every cell finds the same stone it is part of
    float left=ci;for(int k=0;k<3;k++){if(htHash(vec2(left,row))<0.5&&mod(left,4.0)>0.5)left-=1.0;else break;}
    float right=ci+1.0;for(int k=0;k<3;k++){if(htHash(vec2(right,row))<0.5&&mod(right,4.0)>0.5)right+=1.0;else break;}
    float fx=cu-left*cw,sw=(right-left)*cw;vec2 sid=vec2(left,row);
    float y0=0.0,y1=th,hy=th*(0.4+0.2*htHash(sid+1.9));
    if(htHash(sid+3.7)<0.33){if(fy<hy){y1=hy;sid+=0.31;}else{y0=hy;sid+=0.62;}}
    float j=min(min(fx,sw-fx),min(fy-y0,y1-fy))+(htNoise(vec2(u,v)*90.0)-0.5)*jt*0.9,sh=htHash(sid),tone=htHash(sid+5.1)-0.5;
    vec3 tc=col*(0.8+0.36*sh)*vec3(1.0+0.06*tone,1.0,1.0-0.1*tone);
    tc*=0.86+0.22*htFbm(vec2(u,v)*14.0+sid*5.0);
    tc*=1.0+0.1*(1.0-smoothstep(0.0,0.02,y1-fy))-0.16*(1.0-smoothstep(0.0,0.025,fy-y0));
    float m=1.0-smoothstep(jt*0.5-aa,jt*0.5+aa,j);
    col=mix(tc,ownJoint?htLin(C.rgb):col*0.42,m);}
  // linen wallpaper: a fine weave, it fades out when seen from far (no shimmer)
  else if(abs(P-14.0)<0.5){float fade=1.0-smoothstep(0.002,0.01,aa);col*=0.95+fade*(0.05*htNoise(vec2(u*180.0,v*6.0))+0.05*htNoise(vec2(u*6.0,v*180.0))-0.05)+0.05*(htFbm(vec2(u,v)*2.0)-0.5);}
  // the realistic quality (D-143): paint is never one flat colour — a soft unevenness over a metre or so, and a roller's fine
  // stipple that fades out from far (no shimmer)
  if(htReal>0.5&&P<0.5){float fade=1.0-smoothstep(0.0015,0.006,aa);
    col*=0.975+0.05*htFbm(vec2(u,v)*0.9+vec2(3.1,7.7))+fade*0.035*(htNoise(vec2(u,v)*420.0)-0.5);}
  dc.rgb=col;}
`;

// ---------- shading along walls (ambient occlusion) ----------
// A top-down map: for every floor point, how much the walls occlude it. In 16 directions we find the distance t to the nearest
// wall (a sweep over the grid, not rays from every point); a direction contributes 1 − t/R: a flat wall gives ½, a corner ¾,
// wall thickness does not matter. Linear falloff and a one-meter radius: (1 − (t/R)²) with R 0.6 would be more physical, but such a shadow
// fades within 10–15 cm and is invisible in a whole-apartment view.
// Interior walls and each facade side are separate: 3D hides the facade facing the camera, and its shadow on the floor fades with it.
export const AO = {R: 1, px: 0.04};
const DIRS: Vector[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
  [2, 1],
  [1, 2],
  [-1, 2],
  [-2, 1],
  [-2, -1],
  [-1, -2],
  [1, -2],
  [2, -1],
];
/** Where the plan's metres are on the map: its origin and metres per pixel. */
interface MapBox {
  x: number;
  y: number;
  px: number;
}
/** A shape drawn onto the map: 1 where it is, and the pixel box it fills [x0, y0, x1, y1]. */
interface Raster {
  mask: Uint8Array;
  win: [number, number, number, number];
}
function raster(
  g: CanvasRenderingContext2D,
  mps: MultiPolygon[],
  box: MapBox,
  W: number,
  H: number,
  {erase = []}: {erase?: MultiPolygon[]} = {},
): Raster {
  const path = (mp: MultiPolygon): Path2D => {
    const p = new Path2D();
    for (const poly of mp)
      for (const ring of poly) {
        ring.forEach(([x, y], i) => {
          const X = (x - box.x) / box.px;
          const Y = (y - box.y) / box.px;
          i ? p.lineTo(X, Y) : p.moveTo(X, Y);
        });
        p.closePath();
      }
    return p;
  };
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#fff';
  for (const mp of mps) g.fill(path(mp), 'evenodd');
  g.globalCompositeOperation = 'destination-out';
  for (const mp of erase) g.fill(path(mp), 'evenodd');
  const d = g.getImageData(0, 0, W, H).data;
  const out = new Uint8Array(W * H);
  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++)
      if (d[i * 4 + 3] > 127) {
        out[i] = 1;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return {mask: out, win: [x0, y0, x1, y1]};
}
// Compute only within the walls' bounding box + R: for a facade strip that is a narrow band, not the whole map.
function occlusion({mask, win}: Raster, W: number, H: number, px: number, R: number): Float32Array {
  const occ = new Float32Array(W * H);
  const Rp = R / px;
  const m = Math.ceil(Rp) + 2;
  const X0 = Math.max(0, win[0] - m);
  const Y0 = Math.max(0, win[1] - m);
  const X1 = Math.min(W, win[2] + m + 1);
  const Y1 = Math.min(H, win[3] + m + 1);
  const w = X1 - X0;
  const h = Y1 - Y0;
  if (w <= 0 || h <= 0) return occ;
  const dist = new Float32Array(w * h);
  const acc = new Float32Array(w * h);
  for (const [sx, sy] of DIRS) {
    const step = Math.hypot(sx, sy);
    // t[x,y] = 0 inside a wall, otherwise t[x+sx,y+sy] + step; the traversal order ensures the neighbor in that direction is already computed
    const ya = sy > 0 ? h - 1 : 0;
    const yb = sy > 0 ? -1 : h;
    const yd = sy > 0 ? -1 : 1;
    const xa = sx > 0 ? w - 1 : 0;
    const xb = sx > 0 ? -1 : w;
    const xd = sx > 0 ? -1 : 1;
    for (let y = ya; y !== yb; y += yd) {
      const Y = y + sy;
      const row = (Y0 + y) * W + X0;
      for (let x = xa; x !== xb; x += xd) {
        const i = y * w + x;
        if (mask[row + x]) {
          dist[i] = 0;
          continue;
        }
        const X = x + sx;
        dist[i] = X < 0 || Y < 0 || X >= w || Y >= h ? 1e9 : dist[Y * w + X] + step;
      }
    }
    for (let i = 0; i < w * h; i++) {
      const t = (dist[i] - 0.5) / Rp;
      if (t < 1) acc[i] += t > 0 ? 1 - t : 1;
    }
  }
  // inside the wall itself, the same as at its face: ½. Otherwise the texture would blend in “fully occluded” where the floor meets the wall.
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = (Y0 + y) * W + X0 + x;
      occ[j] = mask[j] ? 0.5 : acc[y * w + x] / DIRS.length;
    }
  return occ;
}
// plan2d comes from buildPlan2d. Returns two textures: A = (interior, S, E, N), B = (W, floor present, room light in two bytes) and the bounding box in plan meters.
export function bakeAO(
  plan2d: WallPlan,
  {R = AO.R, px = AO.px}: {R?: number; px?: number} = {},
): AoMaps | null {
  const pts = plan2d.footprint.flat(2);
  if (!pts.length) return null;
  const xs = pts.map(p => p[0]);
  const ys = pts.map(p => p[1]);
  let x0 = Math.min(...xs) - R;
  let y0 = Math.min(...ys) - R;
  let W = Math.ceil((Math.max(...xs) + R - x0) / px);
  let H = Math.ceil((Math.max(...ys) + R - y0) / px);
  const k = Math.max(1, Math.sqrt((W * H) / 400000));
  if (k > 1) {
    px *= k;
    W = Math.ceil(W / k);
    H = Math.ceil(H / k);
  } // a huge plan gets a coarser map rather than a slower one
  const box = {x: x0, y: y0, px};
  const ground = (bands: WallBand[]): MultiPolygon => bands.find(b => b.bottom === 0)?.mp || [];
  const parts = [
    ground(plan2d.interior),
    ...['S', 'E', 'N', 'W'].map(id => ground(plan2d.sides.find(s => s.id === id)?.bands || [])),
  ];
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', {willReadFrequently: true})!;
  const occ = parts.map(mp => (mp.length ? occlusion(raster(g, [mp], box, W, H), W, H, px, R) : null));
  const floor = raster(g, [plan2d.footprint], box, W, H, {erase: parts}).mask;
  const A = new Uint8Array(W * H * 4);
  const B = new Uint8Array(W * H * 4);
  const v = (o: Float32Array | null, i: number): number => (o ? Math.round(o[i] * 255) : 0);
  for (let i = 0; i < W * H; i++) {
    A[i * 4] = v(occ[0], i);
    A[i * 4 + 1] = v(occ[1], i);
    A[i * 4 + 2] = v(occ[2], i);
    A[i * 4 + 3] = v(occ[3], i);
    B[i * 4] = v(occ[4], i);
    B[i * 4 + 1] = floor[i] * 255;
  }
  const tex = (d: Uint8Array): THREE.DataTexture => {
    const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  // the bounding box for the shader: origin and 1/size in plan meters
  return {A: tex(A), B: tex(B), box: new THREE.Vector4(x0, y0, 1 / (W * px), 1 / (H * px))};
}
// Shared shading uniforms: one map per scene. vis is whether each facade side is visible (S, E, N, W).
export function aoUniforms(): AoUniforms {
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  blank.needsUpdate = true;
  return {
    htAoA: {value: blank},
    htAoB: {value: blank},
    htClimate: {value: 0},
    htAoBox: {value: new THREE.Vector4(0, 0, 1, 1)},
    htAoVis: {value: new THREE.Vector4(1, 1, 1, 1)},
    htFin: {value: blank},
    htFinTab: {value: blank},
    htFinStk: {value: blank},
    htFinBox: {value: new THREE.Vector4(0, 0, 0, 0)}, // wall finish: the edge map, the finishes, the stacks
    // the realistic quality (D-143): 1 gives paint its unevenness, its stipple and its orange-peel relief
    htReal: {value: 1},
    // strength at the floor, strength in vertical wall corners, how much shading applies to direct light (sun, lamps), radius
    htAoK: {value: new THREE.Vector4(0.8, 1, 0.65, AO.R)},
  };
}
// Paint's orange peel on walls (the realistic quality, D-143): its bumps per metre and how much they bend the light. The
// strength is for the view from above, metres away; a step from the wall (the view from inside) it read as rough stucco.
const PEEL_GLSL = `#define PEEL_PER_METRE 280.0
#define PEEL_STRENGTH (isOrthographic?0.35:0.1)
`;
// Hook the shading into MeshStandardMaterial. wall is a wall face: sample the map slightly in front of the face, the bottom of the wall darkens toward the floor
// (only on the side where the floor is), vertical corners darken full height. The floor samples the map right at the point.
export function withAO<Material extends THREE.Material>(
  material: Material,
  uniforms: AoUniforms,
  wall: boolean,
): Material {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      'varying vec3 htPos;\nvarying vec3 htNrm;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
      htPos=(modelMatrix*vec4(transformed,1.0)).xyz;htNrm=normalize(mat3(modelMatrix)*objectNormal);`,
      );
    shader.fragmentShader =
      `varying vec3 htPos;
varying vec3 htNrm;
uniform sampler2D htAoA,htAoB;uniform vec4 htAoBox,htAoVis,htAoK;
vec2 htUV(vec2 p){return (p-htAoBox.xy)*htAoBox.zw;}
${wall ? PEEL_GLSL + FINISH_GLSL : ''}
float htOcc(vec2 uv){vec4 a=texture2D(htAoA,uv);float b=texture2D(htAoB,uv).r;
  return 1.0-(1.0-a.r)*(1.0-a.g*htAoVis.x)*(1.0-a.b*htAoVis.y)*(1.0-a.a*htAoVis.z)*(1.0-b*htAoVis.w);}
` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          wall ? '#include <color_fragment>\n      htFinish(diffuseColor);' : '#include <color_fragment>',
        )
        .replace(
          '#include <normal_fragment_maps>',
          wall
            ? `#include <normal_fragment_maps>
      // paint's orange peel (the realistic quality, D-143): a fine relief a few millimetres across that catches the light,
      // fading out from far
      if(htReal>0.5){vec3 wn=normalize(htNrm);
        if(abs(wn.y)<0.5){vec3 wt=normalize(vec3(wn.z,0.0,-wn.x));vec2 q=vec2(dot(htPos,wt),htPos.y)*PEEL_PER_METRE;
          float fade=1.0-smoothstep(0.3,1.0,max(fwidth(q.x),fwidth(q.y)));
          if(fade>0.0){float h=htNoise(q),gu=htNoise(q+vec2(0.5,0.0))-h,gv=htNoise(q+vec2(0.0,0.5))-h;
            vec3 bent=normalize(wn-PEEL_STRENGTH*fade*(gu*wt+gv*vec3(0.0,1.0,0.0)));
            vec3 viewBent=normalize((viewMatrix*vec4(bent,0.0)).xyz);vec3 viewFlat=normalize((viewMatrix*vec4(wn,0.0)).xyz);
            normal=normalize(normal+(viewBent-viewFlat)*sign(dot(normal,viewFlat)));}}}`
            : '#include <normal_fragment_maps>',
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
      {vec2 p=vec2(htPos.x,-htPos.z);float occ;
      ${
        wall
          ? `vec3 n=normalize(htNrm);float side=1.0-abs(n.y);vec2 uv=htUV(p+vec2(n.x,-n.z)*0.06);
        float floorHere=texture2D(htAoB,uv).g,fl=1.0-clamp(htPos.y/htAoK.w,0.0,1.0);
        occ=side*(0.5*fl*fl*floorHere+htAoK.y*max(0.0,htOcc(uv)-0.5));`
          : `occ=htOcc(htUV(p));`
      }
      float ao=1.0-htAoK.x*clamp(occ,0.0,1.0);
      reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=ao;reflectedLight.directDiffuse*=mix(1.0,ao,htAoK.z);}`,
        );
  };
  material.customProgramCacheKey = () => (wall ? 'ht-ao-wall' : 'ht-ao-floor');
  return material;
}
