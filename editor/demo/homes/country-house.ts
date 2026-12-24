// Example home: a classic two-storey country house of about 11 × 8.5 m; both floors have the same outline (D-145). Made up: nobody's house.
// Ground floor, the street to the south: a symmetric front with the front door in the middle and two tall sash windows either side.
// The entrance hall has the staircase along its east wall, rising from the front door to the back; the living room with its
// fireplace takes the west front, the snug (a small library with the TV) the east front. At the back the farmhouse kitchen runs
// the whole west half; the boot room with the laundry and the back door, the pantry and the guest WC share the east half.
// About 87 m² indoors.
// Upper floor: the staircase comes up into a landing with a window seat over the front door, open over the stairwell; the primary
// bedroom (west front) goes through its dressing room into its own bathroom with a freestanding tub, the teenager's room takes the
// east front, the guest room and the family bathroom the back. About 83 m² indoors.
// Design concept (made up): classic country. Warm white panelling and wide oak boards; a heritage green chimney breast with a
// white mantel and a gilt mirror, ochre armchairs facing the fire, linen and an oriental rug; the snug panelled in deep heritage
// green with bookcases round the TV, a navy sofa on a plaid rug. The kitchen is cream with an oak worktop and flagstones, a navy
// range cooker under a cream canopy, a butler sink under the window, a heritage green dresser and a long oak table with a bench.
// The boot room has terracotta quarry tiles and sage tongue-and-groove. Upstairs: heritage blue panelling behind the primary bed,
// a muted ochre headboard wall in the guest room's striped room, black-and-white checker floors and metro tiles in the bathrooms;
// brass for the lamps and fittings.
// A door between two rooms sits 1 cm off the wall middle towards the room its leaf swings into. The wall face is 5 cm inside a room's
// outline, so items stand with their backs 5 cm in. Metres, x east, y north.
import {door, win, F, haLight, sensorKit, deviceKit, stats, WEATHER, worktop, wallSensors} from '../kit.ts';
import type {
  DemoHomeSource,
  DemoLight,
  DemoPlan,
  DemoPlanLight,
  DemoRoom,
  DemoStorey,
  RoomFinish,
  Style,
} from '../kit.ts';
import type {DemoHaData, FurnitureItem, LooseOpening, Room} from '../../src/core/types.ts';

const FV = (v: string, ...a: Parameters<typeof F>): FurnitureItem => ({...F(...a), v}); // an item in a catalog variant
const Z = (z: number, f: FurnitureItem): FurnitureItem => ({...f, z}); // an item at its own height above the floor
const custom = (
  id: string,
  name: string,
  x: number,
  y: number,
  rot: number,
  w: number,
  d: number,
  h: number,
  color: string,
  extra: Partial<FurnitureItem> = {},
): FurnitureItem => ({
  ...F(id, 'custom', x, y, rot, w, d, h, color),
  name,
  ...extra,
});
/** A rug with a pattern of its two colours (catalog: rug pats). */
const rug = (
  id: string,
  v: string,
  x: number,
  y: number,
  rot: number,
  w: number,
  d: number,
  color: string,
  color2: string,
  pat?: string,
): FurnitureItem => ({...FV(v, id, 'rug', x, y, rot, w, d, 0.012, color), color2, ...(pat ? {pat} : {})});

// the palette: heritage green, sage, heritage blue, navy, ochre, cream; brass for the fittings
const HERITAGE_GREEN = '#5d6b58';
const SAGE = '#a3ad97';
const HERITAGE_BLUE = '#566a7d';
const NAVY = '#2f3e52';
const OCHRE = '#b88b42';
const CREAM = '#e4dccb';
const BRASS = '#b08d57';
const COGNAC = '#7a4630';

/** A room's own finish: what RoomFinish has, and pieces on its walls (a dado of panels or tiles, pieces.ts). */
type CountryFinish = RoomFinish & Partial<Pick<Room, 'wp'>>;
/** The same piece on every wall of a room of n corners: panels or tiles from the floor up to `top`. */
const dado = (n: number, k: string, tint: string, top: number): Room['wp'] =>
  Array.from({length: n}, () => [{z: [0, top], k, tint}]);

// The home's own style (kit.ts: STYLES has the shape): warm white panelling, a cream kitchen with cream metro tiles behind the units,
// heritage blue panels behind a bed, deep heritage green panels round the snug's TV, metro tiles in the bathrooms; wide oak boards,
// flagstones in the kitchen, a checkerboard in the bathrooms
const STYLE: Style = {
  wall: {
    living: {k: 'panelsClassic', tint: '#ddd6c8'},
    bed: {k: 'wallpaperLinen', tint: '#d3cbbb'},
    kitchen: '#ddd5c4',
    hall: {k: 'plasterLime', tint: '#d8d0c1'},
    kids: '#c3ccd2',
    office: {k: 'panelsClassic', tint: HERITAGE_GREEN},
  },
  bed: {k: 'panelsClassic', tint: HERITAGE_BLUE},
  media: {k: 'panelsClassic', tint: HERITAGE_GREEN},
  sofa: {k: 'panelsClassic', tint: SAGE},
  splash: {k: 'tileSubway', tint: '#ece5d6'},
  bath: {k: 'tileSubway', tint: '#e6e8e2'},
  office: {k: 'panelsClassic', tint: HERITAGE_GREEN},
  floor: {
    living: 'wood',
    bed: 'wood',
    kids: 'wood',
    hall: 'wood',
    office: 'wood',
    kitchen: 'stone',
    bath: 'checker',
  },
};

const ROOMS: DemoRoom[] = [
  {
    id: 'living',
    short: 'Living room',
    polygon: [
      [0, 0],
      [4.3, 0],
      [4.3, 4.7],
      [0, 4.7],
    ],
  },
  {
    id: 'hall',
    short: 'Hallway',
    polygon: [
      [4.4, 0],
      [6.6, 0],
      [6.6, 4.7],
      [4.4, 4.7],
    ],
  },
  {
    id: 'snug',
    short: 'Snug',
    polygon: [
      [6.7, 0],
      [11, 0],
      [11, 4.7],
      [6.7, 4.7],
    ],
  },
  {
    id: 'kitchen',
    short: 'Kitchen',
    polygon: [
      [0, 4.8],
      [6, 4.8],
      [6, 8.5],
      [0, 8.5],
    ],
  },
  {
    id: 'boot_room',
    short: 'Boot room',
    polygon: [
      [6.1, 4.8],
      [9.2, 4.8],
      [9.2, 8.5],
      [6.1, 8.5],
    ],
  },
  {
    id: 'pantry',
    short: 'Pantry',
    polygon: [
      [9.3, 4.8],
      [11, 4.8],
      [11, 6.4],
      [9.3, 6.4],
    ],
  },
  {
    id: 'wc',
    short: 'Guest WC',
    polygon: [
      [9.3, 6.5],
      [11, 6.5],
      [11, 8.5],
      [9.3, 8.5],
    ],
  },
];
// The hall: lime plaster over sage panels to the dado rail; the snug panelled in deep heritage green all round; the boot room sage
// tongue-and-groove to 1.2 m on terracotta quarry tiles; the pantry the same tiles; the guest WC an ochre stripe over sage panels
const FINISH: Partial<Record<string, CountryFinish>> = {
  hall: {wp: dado(4, 'panelsClassic', SAGE, 1.1)},
  snug: {wall: 'panelsClassic', wallTint: HERITAGE_GREEN},
  boot_room: {
    wall: 'paintWarm',
    wallTint: '#d9d2c3',
    floor: 'terracotta',
    wp: dado(4, 'panelsWood', SAGE, 1.2),
  },
  pantry: {wall: 'paintWarm', wallTint: CREAM, floor: 'terracotta'},
  wc: {wall: 'wallpaperStripe', wallTint: '#cdbb8e', wp: dado(4, 'panelsClassic', SAGE, 1)},
};

const OPENINGS: LooseOpening[] = [
  door([5.05, 0], [5.95, 0], 2.2), // front door
  win([4.6, 0], [4.9, 0], 0.4, 2.2), // its sidelights
  win([6.1, 0], [6.4, 0], 0.4, 2.2),
  win([0.55, 0], [1.65, 0], 0.5, 2.3), // living room, the front's sash windows
  win([2.65, 0], [3.75, 0], 0.5, 2.3),
  door([4.34, 3.75], [4.34, 4.55]), // hallway ↔ living room
  door([6.66, 0.35], [6.66, 1.15]), // hallway ↔ snug
  win([7.25, 0], [8.35, 0], 0.5, 2.3), // snug
  win([9.35, 0], [10.45, 0], 0.5, 2.3),
  win([11, 1.8], [11, 2.9], 0.5, 2.3),
  door([4.55, 4.76], [5.4, 4.76]), // hallway ↔ kitchen
  win([1.5, 8.5], [2.5, 8.5], 1.05, 2.3), // kitchen, over the sink
  win([3.2, 8.5], [4.2, 8.5], 1.05, 2.3),
  door([6.06, 5], [6.06, 5.8]), // kitchen ↔ boot room
  door([7.4, 8.5], [8.3, 8.5]), // back door
  win([6.35, 8.5], [6.95, 8.5], 1, 2.1), // boot room
  door([9.26, 5.45], [9.26, 6.15]), // boot room ↔ pantry
  win([11, 5.5], [11, 6.1], 1.1, 1.9), // pantry
  door([9.26, 6.75], [9.26, 7.45]), // boot room ↔ guest WC
  win([9.9, 8.5], [10.5, 8.5], 1.3, 2), // guest WC
];

const FURNITURE: FurnitureItem[] = [
  // living room: a heritage green chimney breast on the west wall with a white mantelpiece and the fire, a gilt overmantel mirror,
  // candles and a vase on the mantel, a log basket; alcove bookcases either side; a linen sofa facing the fire across an oak coffee
  // table with books and flowers on an oriental rug, two ochre armchairs turned to the fire; an oak side table with a table lamp,
  // a floor lamp at the sofa's end; an oak sideboard with a lamp, books and a vase under a picture; linen curtains, a fiddle-leaf fig
  custom('l1', 'Chimney breast', 0.25, 2.35, 90, 1.8, 0.4, 2.6, HERITAGE_GREEN),
  F('l2', 'fireplace', 0.64, 2.35, 90, 1.4, 0.38, 1.1, 'white'),
  Z(1.35, FV('rect', 'l3', 'wallMirror', 0.465, 2.35, 90, 0.9, 0.03, 0.85, 'oak')),
  Z(1.1, FV('candles', 'l4', 'decor', 0.64, 1.9, 90, 0.3, 0.12, 0.22, 'white')),
  Z(1.1, FV('vase', 'l5', 'decor', 0.64, 2.85, 0, 0.16, 0.16, 0.42, 'sand')),
  custom('l6', 'Log basket', 0.65, 3.35, 0, 0.42, 0.42, 0.4, 'oak', {v: 'cyl'}),
  FV('books', 'l7', 'shelf', 0.225, 0.95, 90, 0.8, 0.35, 2.2, 'white'),
  FV('books', 'l8', 'shelf', 0.225, 3.85, 90, 0.8, 0.35, 2.2, 'white'),
  F('l9', 'loungeSofa', 3.25, 2.35, 270, 2.3, 0.95, 0.85, 'linen'),
  FV('rect', 'l10', 'tableCoffee', 2, 2.35, 90, 1.2, 0.65, 0.42, 'oak'),
  Z(0.42, FV('books', 'l11', 'decor', 2, 2.05, 90, 0.3, 0.22, 0.14, 'navy')),
  Z(0.42, FV('flowers', 'l12', 'pottedPlant', 2, 2.65, 0, 0.3, 0.3, 0.35, 'white')),
  rug('l13', 'rect', 2.05, 2.35, 90, 3, 2.4, 'terracotta', 'navy', 'oriental'),
  F('l14', 'loungeChair', 1.45, 1, 225, 0.8, 0.8, 0.82, OCHRE),
  F('l15', 'loungeChair', 1.45, 3.7, 315, 0.8, 0.8, 0.82, OCHRE),
  FV('round', 'l16', 'sideTable', 3.3, 0.85, 0, 0.45, 0.45, 0.55, 'oak'),
  F('l17', 'lampRoundFloor', 3.25, 3.75, 0, 0.36, 0.36, 1.6, 'linen'),
  F('l18', 'sideboard', 2.8, 4.425, 0, 1.1, 0.45, 0.8, 'oak'),
  Z(1.35, FV('art', 'l19', 'picture', 2.8, 4.635, 0, 0.9, 0.03, 0.65, 'oak')),
  Z(0.8, FV('books', 'l20', 'decor', 3, 4.4, 0, 0.3, 0.22, 0.16, 'terracotta')),
  Z(0.8, FV('vase', 'l21', 'decor', 3.25, 4.4, 0, 0.16, 0.16, 0.38, 'white')),
  FV('open', 'l22', 'curtains', 1.1, 0.12, 180, 1.7, 0.14, 2.5, 'linen'),
  FV('open', 'l23', 'curtains', 3.2, 0.12, 180, 1.7, 0.14, 2.5, 'linen'),
  FV('ficus', 'l24', 'pottedPlant', 3.95, 0.45, 0, 0.5, 0.5, 1.7, 'terracotta'),
  // hallway: the oak staircase along the east wall, its foot by the front door; an oak console with a lamp and flowers under an
  // arched mirror, a longcase clock, a coat stand by the door, a striped runner
  FV('solid', 'st1', 'stairs', 6.1, 3, 0, 0.9, 3.2, 2.82, 'oak'),
  F('h1', 'console', 4.6, 2, 90, 1, 0.3, 0.8, 'oak'),
  Z(1.25, FV('arch', 'h2', 'wallMirror', 4.465, 2, 90, 0.6, 0.03, 0.9, 'oak')),
  Z(0.8, FV('flowers', 'h3', 'pottedPlant', 4.6, 2.3, 0, 0.28, 0.28, 0.35, 'white')),
  custom('h4', 'Longcase clock', 4.62, 3.2, 90, 0.5, 0.3, 2.1, 'walnut'),
  F('h5', 'coatStand', 4.7, 0.4, 0, 0.45, 0.45, 1.8, 'walnut'),
  rug('h6', 'rect', 5.15, 2.45, 90, 3.2, 0.7, 'navy', 'linen', 'stripes'),
  // snug (deep heritage green, a small library): walnut bookcases either side of the TV on a walnut bench, books and candles on it,
  // a navy sofa facing it on a plaid rug with an ochre ottoman, an upright piano under a picture, a writing desk under the window
  // with a desk lamp and a chair, a cognac reading armchair and a floor lamp in the corner, linen curtains, a palm
  FV('books', 's1', 'shelf', 7.4, 4.475, 0, 1.3, 0.35, 2.2, 'walnut'),
  F('s2', 'tvStand', 8.85, 4.43, 0, 1.6, 0.44, 0.55, 'walnut'),
  Z(1, F('s3', 'tv', 8.85, 4.6, 0, 1.3, 0.06, 0.75)),
  FV('books', 's4', 'shelf', 10.3, 4.475, 0, 1.3, 0.35, 2.2, 'walnut'),
  Z(0.55, FV('books', 's5', 'decor', 8.25, 4.42, 0, 0.3, 0.22, 0.16, 'oak')),
  Z(0.55, FV('candles', 's6', 'decor', 9.45, 4.42, 0, 0.3, 0.12, 0.2, 'white')),
  F('s7', 'loungeSofa', 8.85, 2.1, 180, 2.3, 0.95, 0.85, 'navy'),
  rug('s8', 'rect', 8.85, 2.9, 0, 3, 2.2, 'olive', 'sand', 'plaid'),
  F('s9', 'ottoman', 8.85, 3.25, 0, 0.9, 0.6, 0.42, OCHRE),
  Z(0.42, FV('dish', 's10', 'decor', 8.7, 3.25, 0, 0.26, 0.26, 0.06, 'walnut')),
  FV('upright', 's11', 'piano', 7.05, 2.9, 90, 1.4, 0.6, 1.25, 'walnut'),
  Z(1.55, FV('art', 's12', 'picture', 6.765, 2.9, 90, 0.9, 0.03, 0.6, 'oak')),
  Z(1.25, FV('candles', 's13', 'decor', 7.05, 2.5, 90, 0.28, 0.12, 0.2, 'white')),
  F('s14', 'desk', 9.9, 0.35, 180, 1.2, 0.6, 0.75, 'walnut'),
  F('s15', 'chairCushion', 9.9, 0.95, 0, 0.45, 0.52, 0.86, 'walnut'),
  Z(0.75, FV('books', 's16', 'decor', 9.55, 0.25, 0, 0.3, 0.22, 0.12, 'navy')),
  F('s17', 'loungeChair', 10.35, 3.6, 315, 0.8, 0.8, 0.82, COGNAC),
  F('s18', 'lampRoundFloor', 10.7, 2.95, 0, 0.36, 0.36, 1.55, 'linen'),
  FV('open', 's19', 'curtains', 7.8, 0.12, 180, 1.7, 0.14, 2.5, 'linen'),
  FV('open', 's20', 'curtains', 9.9, 0.12, 180, 1.7, 0.14, 2.5, 'linen'),
  FV('open', 's21', 'curtains', 10.88, 2.35, 270, 1.7, 0.14, 2.5, 'linen'),
  FV('palm', 's22', 'pottedPlant', 7.15, 4.0, 0, 0.5, 0.5, 1.4, 'terracotta'),
  // kitchen (cream units, an oak worktop, cream metro tiles, flagstones): along the west wall a navy range cooker under a cream
  // canopy hood with wall cupboards either side; along the north wall a butler sink under the window, the dishwasher, two tall
  // units (the fridge, the oven) with open oak shelves between the windows; a heritage green dresser on the east wall with plates,
  // jugs and cookbooks; a long oak table with an oak bench and Windsor-style chairs, a jug of flowers and a fruit bowl on it;
  // a braided rug at the range, herbs on the sill, a coffee machine; three botanical prints over the bench
  F('k1', 'kitchenBase', 0.35, 5.15, 90, 0.6, 0.6, 0.9, CREAM),
  FV('gas', 'k2', 'stove', 0.35, 5.9, 90, 0.9, 0.6, 0.92, NAVY),
  F('k3', 'kitchenBase', 0.35, 7.1, 90, 1.5, 0.6, 0.9, CREAM),
  FV('dome', 'k4', 'hood', 0.3, 5.9, 90, 1, 0.5, 0.95, CREAM),
  Z(1.45, F('k5', 'kitchenWall', 0.225, 5.1, 90, 0.5, 0.35, 0.7, CREAM)),
  Z(1.45, F('k6', 'kitchenWall', 0.225, 7.125, 90, 1.35, 0.35, 0.7, CREAM)),
  F('k7', 'kitchenBase', 0.55, 8.15, 0, 1, 0.6, 0.9, CREAM),
  F('k8', 'kitchenBase', 1.3, 8.15, 0, 0.5, 0.6, 0.9, CREAM),
  FV('one', 'k9', 'kitchenSink', 2, 8.15, 0, 0.9, 0.6, 0.9, CREAM),
  F('k10', 'dishwasher', 2.75, 8.15, 0, 0.6, 0.6, 0.9, CREAM),
  F('k11', 'kitchenBase', 3.725, 8.15, 0, 1.35, 0.6, 0.9, CREAM),
  FV('doors', 'k12', 'kitchenTall', 4.7, 8.15, 0, 0.6, 0.6, 2.2, CREAM),
  FV('oven', 'k13', 'kitchenTall', 5.3, 8.15, 0, 0.6, 0.6, 2.2, CREAM),
  Z(1.5, F('k14', 'wallShelf', 2.85, 8.335, 0, 0.6, 0.22, 0.03, 'oak')),
  Z(1.9, F('k15', 'wallShelf', 2.85, 8.335, 0, 0.6, 0.22, 0.03, 'oak')),
  Z(1.53, FV('bowl', 'k16', 'decor', 2.85, 8.34, 0, 0.24, 0.2, 0.1, 'white')),
  Z(1.93, FV('vase', 'k17', 'decor', 2.75, 8.34, 0, 0.14, 0.14, 0.26, 'sand')),
  Z(1.93, FV('vase', 'k18', 'decor', 2.97, 8.34, 0, 0.12, 0.12, 0.2, 'white')),
  Z(0.9, FV('flowers', 'k19', 'pottedPlant', 1.7, 8.32, 0, 0.25, 0.25, 0.3, 'terracotta')),
  Z(0.9, FV('flowers', 'k20', 'pottedPlant', 2.3, 8.32, 0, 0.25, 0.25, 0.3, 'terracotta')),
  Z(0.9, F('k21', 'coffee', 3.9, 8.25, 0, 0.25, 0.4, 0.38, 'steel')),
  Z(0.9, FV('vase', 'k22', 'decor', 0.3, 6.6, 0, 0.16, 0.16, 0.3, 'white')),
  Z(0.9, FV('books', 'k23', 'decor', 0.3, 7.5, 90, 0.28, 0.2, 0.18, 'navy')),
  F('k24', 'sideboard', 5.725, 6.85, 270, 1.5, 0.45, 0.9, HERITAGE_GREEN),
  Z(1.3, F('k25', 'wallShelf', 5.84, 6.85, 270, 1.4, 0.22, 0.03, HERITAGE_GREEN)),
  Z(1.7, F('k26', 'wallShelf', 5.84, 6.85, 270, 1.4, 0.22, 0.03, HERITAGE_GREEN)),
  Z(2.1, F('k27', 'wallShelf', 5.84, 6.85, 270, 1.4, 0.22, 0.03, HERITAGE_GREEN)),
  Z(1.33, FV('dish', 'k28', 'decor', 5.85, 6.4, 0, 0.24, 0.24, 0.06, 'white')),
  Z(1.33, FV('bowl', 'k29', 'decor', 5.85, 7.25, 0, 0.26, 0.2, 0.12, 'navy')),
  Z(1.73, FV('vase', 'k30', 'decor', 5.85, 6.55, 0, 0.14, 0.14, 0.24, 'white')),
  Z(1.73, FV('vase', 'k31', 'decor', 5.85, 7.05, 0, 0.14, 0.14, 0.24, 'navy')),
  Z(2.13, FV('books', 'k32', 'decor', 5.85, 6.85, 270, 0.32, 0.18, 0.2, 'terracotta')),
  Z(0.9, FV('vase', 'k33', 'decor', 5.72, 6.35, 0, 0.18, 0.18, 0.4, 'sand')),
  Z(0.9, FV('bowl', 'k34', 'decor', 5.72, 7.3, 0, 0.3, 0.3, 0.12, 'white')),
  F('k35', 'diningTable', 2.9, 6.3, 0, 2.2, 0.95, 0.76, 'oak'),
  FV('wood', 'k36', 'bench', 2.9, 5.55, 0, 1.7, 0.35, 0.45, 'oak'),
  ...[2.2, 2.9, 3.6].map((x, i) => F('k' + (37 + i), 'chairCushion', x, 7.05, 0, 0.45, 0.52, 0.88, 'oak')),
  F('k40', 'chairCushion', 1.5, 6.3, 90, 0.45, 0.52, 0.88, 'oak'),
  F('k41', 'chairCushion', 4.3, 6.3, 270, 0.45, 0.52, 0.88, 'oak'),
  Z(0.76, FV('flowers', 'k42', 'pottedPlant', 2.9, 6.3, 0, 0.32, 0.32, 0.38, 'white')),
  Z(0.76, FV('bowl', 'k43', 'decor', 3.55, 6.3, 0, 0.3, 0.3, 0.12, 'terracotta')),
  Z(1.3, FV('botanical', 'k45', 'picture', 2.3, 4.865, 180, 0.42, 0.03, 0.56, 'oak')),
  Z(1.3, FV('botanical', 'k46', 'picture', 2.9, 4.865, 180, 0.42, 0.03, 0.56, 'oak')),
  Z(1.3, FV('botanical', 'k47', 'picture', 3.5, 4.865, 180, 0.42, 0.03, 0.56, 'oak')),
  rug('k44', 'oval', 1.1, 5.9, 90, 1.3, 0.75, 'navy', 'linen', 'rings'),
  // boot room (sage tongue-and-groove, quarry tiles): the washing machine, the dryer and a sage utility sink along the south wall
  // with a shelf above and the consumer unit; an oak boot bench under the coat pegs, a boot rack; the hot water cylinder; the dog's
  // bed by the back door; a laundry basket, a folded ironing board
  F('b1', 'washer', 7.25, 5.125, 180, 0.6, 0.55, 0.85, 'white'),
  F('b2', 'dryer', 7.85, 5.15, 180, 0.6, 0.6, 0.85, 'white'),
  FV('one', 'b3', 'kitchenSink', 8.45, 5.15, 180, 0.6, 0.6, 0.9, 'sage'),
  F('b4', 'kitchenBase', 8.95, 5.15, 180, 0.4, 0.6, 0.9, 'sage'),
  Z(1.5, F('b5', 'wallShelf', 7.55, 4.99, 180, 1.2, 0.28, 0.03, 'oak')),
  Z(1.53, F('b6', 'laundryBasket', 7.3, 4.99, 0, 0.4, 0.25, 0.35, 'linen')),
  Z(1.5, F('b7', 'elPanel', 8.95, 4.91, 180, 0.38, 0.12, 0.5, 'white')),
  FV('wood', 'b8', 'bench', 6.35, 6.6, 90, 1.2, 0.4, 0.45, 'oak'),
  FV('hooks', 'b9', 'coatHooks', 6.275, 6.6, 90, 1.2, 0.25, 0.35, 'oak'),
  custom('b10', 'Boot rack', 6.3, 7.75, 90, 0.8, 0.3, 0.4, 'oak'),
  custom('b11', 'Hot water cylinder', 8.8, 8.1, 0, 0.6, 0.6, 1.9, 'white', {v: 'cyl'}),
  FV('round', 'b12', 'petBed', 7, 7.6, 0, 0.7, 0.7, 0.22, 'olive'),
  F('b13', 'laundryBasket', 8.6, 5.75, 0, 0.45, 0.35, 0.6, 'linen'),
  FV('folded', 'b14', 'ironingBoard', 9.11, 6.45, 270, 0.38, 0.08, 1.35, 'sage'),
  // pantry: white shelving full of jars and boxes along the south wall, the chest freezer under the window
  FV('boxes', 'p1', 'shelf', 10.15, 5.05, 180, 1.6, 0.4, 2.2, 'white'),
  F('p2', 'freezer', 10.65, 5.85, 270, 0.9, 0.6, 0.85, 'white'),
  Z(0.85, FV('bowl', 'p3', 'decor', 10.65, 5.7, 0, 0.3, 0.3, 0.12, 'terracotta')),
  // guest WC (an ochre stripe over sage panels): a close-coupled toilet under the window, a pedestal basin with a round brass-framed
  // mirror, a towel ring, a botanical print, a snake plant
  FV('floor', 'w1', 'toilet', 10.15, 8.125, 0, 0.38, 0.65, 0.8, 'white'),
  FV('pedestal', 'w2', 'basin', 10.775, 7, 270, 0.45, 0.35, 0.85, 'white'),
  Z(1.15, FV('round', 'w3', 'wallMirror', 10.935, 7, 270, 0.45, 0.03, 0.45, 'oak')),
  Z(1, F('w4', 'towelRail', 10.5, 6.6, 180, 0.4, 0.08, 0.5, 'chrome')),
  Z(1.35, FV('botanical', 'w5', 'picture', 9.365, 8.05, 90, 0.35, 0.03, 0.45, 'oak')),
  FV('snake', 'w6', 'pottedPlant', 10.75, 8.2, 0, 0.3, 0.3, 0.6, 'terracotta'),
];

worktop(FURNITURE, 'oak'); // the worktops: oak

const LIGHTS: DemoLight[] = [
  {id: 'hall_lantern', name: 'Hall lantern', room: 'hall', kind: 'ceiling', color: '#ffc773'},
  {id: 'hall_skirting', name: 'Hall skirting strip', room: 'hall', kind: 'strip'},
  {id: 'hall_console', name: 'Hall table lamp', room: 'hall', kind: 'accent', color: '#ffd9a0'},
  {id: 'porch', name: 'Porch light', room: null, kind: 'accent', h: 2},
  {
    id: 'living_chandelier',
    name: 'Living room chandelier',
    room: 'living',
    kind: 'ceiling',
    color: '#ffc773',
  },
  {id: 'living_picture', name: 'Picture light', room: 'living', kind: 'accent'},
  {id: 'living_floor', name: 'Floor lamp', room: 'living', kind: 'accent'},
  {id: 'living_table', name: 'Table lamp', room: 'living', kind: 'accent', color: '#ffd9a0'},
  {id: 'living_sideboard', name: 'Sideboard table lamp', room: 'living', kind: 'accent', color: '#ffd9a0'},
  {id: 'snug_main', name: 'Snug ceiling light', room: 'snug', kind: 'ceiling'},
  {id: 'snug_bookcase', name: 'Bookcase lights', room: 'snug', kind: 'accent', color: '#ffd9a0'},
  {id: 'snug_reading', name: 'Reading floor lamp', room: 'snug', kind: 'accent'},
  {id: 'snug_desk', name: 'Desk lamp', room: 'snug', kind: 'accent', color: '#ffd9a0'},
  {id: 'snug_tv', name: 'TV backlight', room: 'snug', kind: 'strip'},
  {id: 'kitchen_spots', name: 'Kitchen spots', room: 'kitchen', kind: 'ceiling'},
  {
    id: 'kitchen_pendants',
    name: 'Kitchen table pendants',
    room: 'kitchen',
    kind: 'ceiling',
    color: '#ffc773',
  },
  {id: 'kitchen_worktop', name: 'Worktop strip', room: 'kitchen', kind: 'strip'},
  {id: 'kitchen_dresser', name: 'Dresser light', room: 'kitchen', kind: 'accent', color: '#ffd9a0'},
  {id: 'boot_main', name: 'Boot room light', room: 'boot_room', kind: 'ceiling'},
  {id: 'back_door', name: 'Back door light', room: null, kind: 'accent', h: 2},
  {id: 'pantry_main', name: 'Pantry light', room: 'pantry', kind: 'ceiling'},
  {id: 'wc_main', name: 'Guest WC light', room: 'wc', kind: 'ceiling', color: '#ffc773'},
  {id: 'wc_mirror', name: 'WC mirror light', room: 'wc', kind: 'accent'},
];
// every lamp with an area is placed; the porch and back door lights have none. Table lamps stand 42 cm above the top they stand
// on (an 80 cm console or sideboard: 1.22 m, a 55 cm side table: 0.97 m, a 75 cm desk: 1.17 m), floor lamps sit in their
// lampshades; the hall's skirting strip runs along its west wall at the floor, the worktop strip under the wall cupboards,
// the TV backlight behind the TV; the brass fittings hang over the coffee table and the kitchen table
const PLACED: DemoPlanLight[] = [
  {
    id: 'hall_lantern',
    placed: true,
    room: 'hall',
    form: 'pendant',
    shade: 'globe',
    body: BRASS,
    h: 2,
    points: [[5.05, 2.4]],
  },
  {
    id: 'hall_skirting',
    placed: true,
    room: 'hall',
    form: 'strip',
    opt: 'floor',
    h: 0.1,
    segments: [
      [
        [4.48, 0.75],
        [4.48, 3.7],
      ],
    ],
  },
  {
    id: 'hall_console',
    placed: true,
    room: 'hall',
    form: 'lamp',
    opt: 'table',
    body: BRASS,
    h: 1.22,
    points: [[4.6, 1.7]],
  },
  {
    id: 'living_chandelier',
    placed: true,
    room: 'living',
    form: 'pendant',
    shade: 'globe',
    body: BRASS,
    h: 1.95,
    points: [[2, 2.35]],
  },
  {
    id: 'living_picture',
    placed: true,
    room: 'living',
    form: 'wall',
    body: BRASS,
    h: 2.1,
    points: [[0.47, 2.35]],
  },
  {
    id: 'living_floor',
    placed: true,
    room: 'living',
    form: 'lamp',
    opt: 'floor',
    body: BRASS,
    h: 1.5,
    points: [[3.25, 3.75]],
  },
  {
    id: 'living_table',
    placed: true,
    room: 'living',
    form: 'lamp',
    opt: 'table',
    body: BRASS,
    h: 0.97,
    points: [[3.3, 0.85]],
  },
  {
    id: 'living_sideboard',
    placed: true,
    room: 'living',
    form: 'lamp',
    opt: 'table',
    body: BRASS,
    h: 1.22,
    points: [[2.5, 4.42]],
  },
  {id: 'snug_main', placed: true, room: 'snug', points: [[8.85, 2.4]]},
  {
    id: 'snug_bookcase',
    placed: true,
    room: 'snug',
    form: 'wall',
    body: BRASS,
    h: 2.35,
    points: [
      [7.4, 4.62],
      [10.3, 4.62],
    ],
  },
  {
    id: 'snug_reading',
    placed: true,
    room: 'snug',
    form: 'lamp',
    opt: 'floor',
    body: BRASS,
    h: 1.45,
    points: [[10.7, 2.95]],
  },
  {
    id: 'snug_desk',
    placed: true,
    room: 'snug',
    form: 'lamp',
    opt: 'table',
    body: BRASS,
    h: 1.17,
    points: [[10.3, 0.25]],
  },
  {
    id: 'snug_tv',
    placed: true,
    room: 'snug',
    h: 1.37,
    segments: [
      [
        [8.35, 4.62],
        [9.35, 4.62],
      ],
    ],
  },
  {
    id: 'kitchen_spots',
    placed: true,
    room: 'kitchen',
    form: 'spots',
    h: 2.58,
    points: [
      [1.1, 5.35],
      [1.1, 7.6],
      [2.9, 7.6],
      [4.7, 7.6],
      [4.9, 5.35],
    ],
  },
  {
    id: 'kitchen_pendants',
    placed: true,
    room: 'kitchen',
    form: 'pendant',
    shade: 'dome',
    body: BRASS,
    h: 1.7,
    points: [
      [2.2, 6.3],
      [2.9, 6.3],
      [3.6, 6.3],
    ],
  },
  {
    id: 'kitchen_worktop',
    placed: true,
    room: 'kitchen',
    form: 'strip',
    opt: 'under',
    h: 1.44,
    segments: [
      [
        [0.34, 4.87],
        [0.34, 5.33],
      ],
      [
        [0.34, 6.47],
        [0.34, 7.78],
      ],
    ],
  },
  {
    id: 'kitchen_dresser',
    placed: true,
    room: 'kitchen',
    form: 'wall',
    body: BRASS,
    h: 2.35,
    points: [[5.92, 6.85]],
  },
  {id: 'boot_main', placed: true, room: 'boot_room', points: [[7.65, 6.65]]},
  {id: 'pantry_main', placed: true, room: 'pantry', points: [[10.15, 5.65]]},
  {
    id: 'wc_main',
    placed: true,
    room: 'wc',
    form: 'pendant',
    shade: 'globe',
    body: BRASS,
    h: 2.05,
    points: [[10.15, 7.4]],
  },
  {id: 'wc_mirror', placed: true, room: 'wc', form: 'wall', body: BRASS, h: 1.8, points: [[10.93, 7]]},
];

// ---------- the upper floor (D-145) ----------
// The staircase (st1) comes up at the north end of its opening, x 5.65–6.55, y 1.4–4.6, by the landing's east wall: the landing is
// open over it, with a balustrade along its west and south sides, and goes on north of the top step to the guest room's and the
// bathroom's doors; the gallery in front of its foot reaches the window seat and the teen room's door.
const UP_ROOMS: DemoRoom[] = [
  {
    id: 'bedroom',
    short: 'Primary bedroom',
    polygon: [
      [0, 0],
      [4.3, 0],
      [4.3, 4.7],
      [0, 4.7],
    ],
  },
  {
    id: 'landing',
    short: 'Landing',
    polygon: [
      [4.4, 0],
      [6.6, 0],
      [6.6, 4.8],
      [7.4, 4.8],
      [7.4, 5.9],
      [4.4, 5.9],
    ],
  },
  {
    id: 'teen',
    short: 'Teen room',
    polygon: [
      [6.7, 0],
      [11, 0],
      [11, 4.7],
      [6.7, 4.7],
    ],
  },
  {
    id: 'primary_bath',
    short: 'Primary bathroom',
    polygon: [
      [0, 4.8],
      [2.6, 4.8],
      [2.6, 8.5],
      [0, 8.5],
    ],
  },
  {
    id: 'dressing',
    short: 'Dressing room',
    polygon: [
      [2.7, 4.8],
      [4.3, 4.8],
      [4.3, 8.5],
      [2.7, 8.5],
    ],
  },
  {
    id: 'bathroom',
    short: 'Bathroom',
    polygon: [
      [4.4, 6],
      [7.4, 6],
      [7.4, 8.5],
      [4.4, 8.5],
    ],
  },
  {
    id: 'guest',
    short: 'Guest room',
    polygon: [
      [7.5, 4.8],
      [11, 4.8],
      [11, 8.5],
      [7.5, 8.5],
    ],
  },
];
// the primary bedroom's headboard wall heritage blue panels (the style); the landing like the hall below; the teen room a pale blue
// grey; the guest room an ochre-cream stripe with a muted ochre panelled headboard wall (east, edge 1); the primary bathroom white
// metro tiles to 1.25 m under sage paint, on marble; the family bathroom heritage blue panels to 1.1 m under cream paint; the
// dressing room cream
const UP_FINISH: Partial<Record<string, CountryFinish>> = {
  landing: {wp: dado(6, 'panelsClassic', SAGE, 1.1)},
  teen: {wall: 'paintWarm', wallTint: '#bdc7ce'},
  guest: {
    wall: 'wallpaperStripe',
    wallTint: '#d6caa8',
    wf: [null, {k: 'panelsClassic', tint: '#c2a467'}, null, null],
  },
  primary_bath: {
    wall: 'paintSage',
    wallTint: '#b9c0ae',
    floor: 'marble',
    wp: dado(4, 'tileSubway', '#f1efe9', 1.25),
  },
  bathroom: {
    wall: 'paintWarm',
    wallTint: CREAM,
    wp: dado(4, 'panelsWood', HERITAGE_BLUE, 1.1),
  },
  dressing: {wall: 'paintWarm', wallTint: CREAM},
};

const UP_OPENINGS: LooseOpening[] = [
  door([4.34, 3.7], [4.34, 4.5]), // landing ↔ primary bedroom
  door([6.66, 0.35], [6.66, 1.15]), // landing ↔ teen room
  door([7.46, 5], [7.46, 5.75]), // landing ↔ guest room
  door([5.2, 5.96], [5.95, 5.96]), // landing ↔ bathroom
  door([3.1, 4.76], [3.9, 4.76]), // primary bedroom ↔ dressing room
  door([2.64, 7.55], [2.64, 8.3]), // dressing room ↔ primary bathroom
  win([0.55, 0], [1.65, 0], 0.6, 2.3), // primary bedroom, over the living room's windows
  win([2.65, 0], [3.75, 0], 0.6, 2.3),
  win([5.05, 0], [5.95, 0], 0.55, 2.3), // landing, over the front door
  win([7.25, 0], [8.35, 0], 0.6, 2.3), // teen room
  win([9.35, 0], [10.45, 0], 0.6, 2.3),
  win([11, 1.8], [11, 2.9], 0.6, 2.3),
  win([0, 6.85], [0, 7.75], 0.9, 2.1), // primary bathroom, over the tub
  win([0.7, 8.5], [1.4, 8.5], 1.2, 2.1),
  win([2.9, 8.5], [3.45, 8.5], 1.2, 2.1), // dressing room
  win([4.9, 8.5], [5.7, 8.5], 1.2, 2.1), // bathroom, over the bath
  win([8.3, 8.5], [9.4, 8.5], 0.6, 2.3), // guest room
  win([9.95, 8.5], [10.65, 8.5], 0.6, 2.3),
];

const UP_FURNITURE: FurnitureItem[] = [
  // primary bedroom: an upholstered linen bed on the heritage blue panelled west wall under a picture, oak nightstands with table
  // lamps, a navy rug; an oak bench at the bed's foot; an oak chest of drawers with a mirror, a vase and books on the north wall;
  // a dressing table with a stool on the east wall; an ochre reading chair and a floor lamp in the window corner; linen curtains
  {...FV('upholstered', 'm1', 'bed', 1.125, 2.35, 90, 1.8, 2.15, 1.2, 'linen'), color2: 'navy'},
  F('m2', 'nightstand', 0.275, 0.95, 90, 0.5, 0.45, 0.55, 'oak'),
  F('m3', 'nightstand', 0.275, 3.75, 90, 0.5, 0.45, 0.55, 'oak'),
  Z(1.4, FV('art', 'm4', 'picture', 0.065, 2.35, 90, 1.2, 0.03, 0.7, 'oak')),
  rug('m5', 'rect', 1.6, 2.35, 90, 3, 2.4, 'navy', 'linen'),
  FV('upholstered', 'm6', 'bench', 2.45, 2.35, 90, 1.4, 0.42, 0.45, OCHRE),
  F('m7', 'dresser', 1.4, 4.4, 0, 1.2, 0.5, 0.85, 'oak'),
  Z(1.15, FV('round', 'm8', 'wallMirror', 1.4, 4.635, 0, 0.7, 0.03, 0.7, 'oak')),
  Z(0.85, FV('vase', 'm9', 'decor', 1, 4.38, 0, 0.16, 0.16, 0.42, 'white')),
  Z(0.85, FV('books', 'm10', 'decor', 1.8, 4.38, 0, 0.3, 0.22, 0.14, 'navy')),
  F('m11', 'dressingTable', 4.025, 2.4, 270, 1, 0.45, 1.45, 'white'),
  FV('round', 'm12', 'stool', 3.6, 2.4, 0, 0.36, 0.36, 0.45, 'oak'),
  F('m13', 'loungeChair', 3.55, 0.8, 225, 0.78, 0.78, 0.8, OCHRE),
  F('m14', 'lampRoundFloor', 4.0, 1.45, 0, 0.36, 0.36, 1.55, 'linen'),
  FV('open', 'm15', 'curtains', 1.1, 0.12, 180, 1.7, 0.14, 2.45, 'linen'),
  FV('open', 'm16', 'curtains', 3.2, 0.12, 180, 1.7, 0.14, 2.45, 'linen'),
  // landing: a balustrade of white spindles with an oak handrail round the stairwell (open at its top step); a navy window seat with a
  // floor lamp at the front window; an oak console with a lamp and a vase under a picture; the cream linen cupboard; a striped runner; a
  // picture at the top of the stairs, a fiddle-leaf fig by the guest room
  FV('spindles', 'n1', 'balustrade', 5.62, 3, 90, 3.2, 0.05, 0.95, 'oak'),
  FV('spindles', 'n2', 'balustrade', 6.09, 1.37, 0, 0.92, 0.05, 0.95, 'oak'),
  FV('upholstered', 'n3', 'bench', 5.5, 0.26, 0, 1.1, 0.42, 0.45, 'navy'),
  F('n4', 'lampRoundFloor', 4.7, 0.3, 0, 0.36, 0.36, 1.55, 'linen'),
  F('n5', 'console', 4.58, 2.4, 90, 1, 0.26, 0.8, 'oak'),
  Z(0.8, FV('vase', 'n6', 'decor', 4.58, 2.7, 0, 0.16, 0.16, 0.42, 'white')),
  Z(1.3, FV('art', 'n7', 'picture', 4.465, 2.4, 90, 0.8, 0.03, 0.6, 'oak')),
  FV('hinged', 'n8', 'wardrobe', 4.8, 5.6, 0, 0.7, 0.5, 2.1, CREAM),
  rug('n9', 'rect', 5.05, 2.6, 90, 3.4, 0.7, 'navy', 'linen', 'stripes'),
  Z(1.3, FV('botanical', 'n10', 'picture', 6.35, 5.865, 0, 0.6, 0.03, 0.8, 'oak')),
  FV('ficus', 'n11', 'pottedPlant', 6.85, 5.5, 0, 0.4, 0.4, 1.5, 'terracotta'),
  // dressing room: a run of cream wardrobes along the east wall, a floor mirror and a runner
  FV('hinged', 'r1', 'wardrobe', 3.95, 7.025, 270, 2.75, 0.6, 2.3, CREAM),
  F('r2', 'floorMirror', 2.85, 6.4, 90, 0.5, 0.2, 1.7, 'oak'),
  rug('r3', 'rect', 3.25, 6.6, 90, 2.4, 0.6, 'linen', 'sand'),
  // primary bathroom (white metro tiles, marble): a freestanding tub under the window, a walk-in shower with a black frame, an oak
  // double vanity with two round mirrors, a wall-hung toilet, a ladder towel warmer, a bath mat, a snake plant
  FV('oval', 'e1', 'bathFree', 0.6, 7.3, 90, 1.7, 0.8, 0.6, 'white'),
  F('e2', 'walkIn', 0.65, 5.3, 180, 1.2, 0.9, 2, 'black'),
  FV('wall', 'e3', 'vanity', 1.9, 5.1, 180, 1.2, 0.5, 0.85, 'oak'),
  Z(1.15, FV('round', 'e4', 'wallMirror', 1.6, 4.865, 180, 0.5, 0.03, 0.5, 'oak')),
  Z(1.15, FV('round', 'e5', 'wallMirror', 2.2, 4.865, 180, 0.5, 0.03, 0.5, 'oak')),
  FV('wall', 'e6', 'toilet', 2.275, 6.4, 270, 0.38, 0.55, 0.8, 'white'),
  FV('ladder', 'e7', 'towelRail', 2.5, 7.1, 270, 0.5, 0.1, 0.9, 'chrome'),
  rug('e8', 'rect', 1.4, 6.9, 90, 0.9, 0.55, 'linen', 'sand'),
  FV('snake', 'e9', 'pottedPlant', 1.3, 8.25, 0, 0.3, 0.3, 0.7, 'terracotta'),
  // family bathroom (heritage blue panels): a bath under the window, a shower in the corner, an oak vanity with a mirror cabinet,
  // a wall-hung toilet, a towel warmer, a bath mat
  F('a1', 'bath', 5.3, 8.075, 0, 1.7, 0.75, 0.58, 'white'),
  FV('rect', 'a2', 'shower', 6.9, 8, 0, 0.9, 0.9, 2, 'chrome'),
  FV('wall', 'a3', 'vanity', 7.1, 6.75, 270, 0.9, 0.5, 0.85, 'oak'),
  Z(1.2, F('a4', 'mirrorCabinet', 7.28, 6.75, 270, 0.6, 0.14, 0.7, 'white')),
  FV('wall', 'a5', 'toilet', 4.725, 6.75, 90, 0.38, 0.55, 0.8, 'white'),
  FV('ladder', 'a6', 'towelRail', 6.5, 6.1, 180, 0.5, 0.1, 0.9, 'chrome'),
  rug('a7', 'rect', 5.3, 7.35, 0, 1, 0.55, 'navy', 'linen'),
  // teen room (pale blue-grey, heritage blue panels behind the bed): a navy bed with a poster above it and a nightstand with a lamp;
  // a white desk under the window with two monitors, the PC under it and a terracotta gaming chair; a white wardrobe on the west
  // wall, a bookcase with books, an olive armchair on a round rug, linen roller blinds
  {...FV('upholstered', 't1', 'bed', 9.6, 3.6, 0, 1.4, 2.1, 1, 'navy'), color2: 'grey'},
  F('t2', 'nightstand', 10.6, 4.4, 0, 0.45, 0.4, 0.5, 'white'),
  Z(1.3, FV('poster', 't3', 'picture', 9.6, 4.635, 0, 0.7, 0.03, 0.9, 'black')),
  F('t4', 'desk', 9.9, 0.375, 180, 1.4, 0.65, 0.75, 'white'),
  FV('stand', 't5', 'monitor', 9.6, 0.2, 180, 0.6, 0.2, 0.42),
  FV('stand', 't6', 'monitor', 10.2, 0.2, 180, 0.6, 0.2, 0.42),
  F('t7', 'pcTower', 10.45, 0.35, 180, 0.21, 0.45, 0.45, 'black'),
  F('t8', 'chairDesk', 9.9, 1.05, 180, 0.65, 0.65, 1.25, 'terracotta'),
  FV('hinged', 't9', 'wardrobe', 7.05, 2.6, 90, 1.8, 0.6, 2.1, 'white'),
  FV('books', 't10', 'shelf', 7.9, 4.475, 0, 1.2, 0.35, 1.8, 'white'),
  F('t11', 'loungeChair', 7.95, 1.6, 135, 0.78, 0.78, 0.8, 'olive'),
  rug('t12', 'round', 8.4, 2, 0, 1.6, 1.6, 'grey', 'linen'),
  Z(0.85, FV('roller', 't13', 'blind', 7.8, 0.08, 180, 1.3, 0.06, 1.5, 'linen')),
  Z(0.85, FV('roller', 't14', 'blind', 9.9, 0.08, 180, 1.3, 0.06, 1.5, 'linen')),
  Z(0.85, FV('roller', 't15', 'blind', 10.92, 2.35, 270, 1.3, 0.06, 1.5, 'linen')),
  // guest room (an ochre-cream stripe, a muted ochre panelled headboard wall): an oak bed on the east wall under a picture with
  // white nightstands and lamps, a sage rug; a white wardrobe on the west wall; an oak chest of drawers with a lamp and flowers on
  // the south wall; a linen armchair and a floor lamp under the north windows, linen curtains
  {...FV('wood', 'g1', 'bed', 9.925, 6.65, 270, 1.6, 2.05, 1.05, 'oak'), color2: 'sand'},
  F('g2', 'nightstand', 10.74, 5.4, 270, 0.45, 0.42, 0.55, 'white'),
  F('g3', 'nightstand', 10.74, 7.9, 270, 0.45, 0.42, 0.55, 'white'),
  Z(1.35, FV('art', 'g4', 'picture', 10.935, 6.65, 270, 1.1, 0.03, 0.65, 'oak')),
  rug('g5', 'rect', 9.5, 6.65, 90, 2.6, 2.2, 'olive', 'linen'),
  FV('hinged', 'g6', 'wardrobe', 7.85, 7.4, 90, 1.6, 0.6, 2.1, 'white'),
  F('g7', 'dresser', 9.4, 5.075, 180, 1.1, 0.45, 0.85, 'oak'),
  Z(0.85, FV('flowers', 'g8', 'pottedPlant', 9.75, 5.05, 0, 0.26, 0.26, 0.32, 'white')),
  F('g9', 'loungeChair', 8.7, 7.9, 45, 0.75, 0.75, 0.8, 'linen'),
  F('g10', 'lampRoundFloor', 9.55, 8.2, 0, 0.35, 0.35, 1.55, 'linen'),
  FV('open', 'g11', 'curtains', 8.85, 8.38, 0, 1.6, 0.14, 2.45, 'linen'),
  FV('open', 'g12', 'curtains', 10.3, 8.38, 0, 1.1, 0.14, 2.45, 'linen'),
];

const UP_LIGHTS: DemoLight[] = [
  {id: 'landing_lantern', name: 'Landing lantern', room: 'landing', kind: 'ceiling', color: '#ffc773'},
  {id: 'landing_reading', name: 'Window seat floor lamp', room: 'landing', kind: 'accent'},
  {id: 'landing_console', name: 'Landing table lamp', room: 'landing', kind: 'accent', color: '#ffd9a0'},
  {id: 'landing_night', name: 'Landing skirting strip', room: 'landing', kind: 'strip'},
  {id: 'bedroom_main', name: 'Bedroom ceiling light', room: 'bedroom', kind: 'ceiling'},
  {id: 'bedroom_bedside', name: 'Bedside lamps', room: 'bedroom', kind: 'accent', color: '#ffd9a0'},
  {id: 'bedroom_reading', name: 'Bedroom reading floor lamp', room: 'bedroom', kind: 'accent'},
  {id: 'bedroom_dressing', name: 'Dressing table lamp', room: 'bedroom', kind: 'accent', color: '#ffd9a0'},
  {id: 'dressing_spots', name: 'Dressing room spots', room: 'dressing', kind: 'ceiling'},
  {id: 'dressing_wardrobe', name: 'Wardrobe cove strip', room: 'dressing', kind: 'strip'},
  {id: 'primary_bath_spots', name: 'Primary bath spots', room: 'primary_bath', kind: 'ceiling'},
  {id: 'primary_bath_mirror', name: 'Vanity mirror light', room: 'primary_bath', kind: 'accent'},
  {id: 'bathroom_main', name: 'Bathroom light', room: 'bathroom', kind: 'ceiling'},
  {id: 'bathroom_mirror', name: 'Mirror light', room: 'bathroom', kind: 'accent'},
  {id: 'teen_main', name: 'Teen room ceiling light', room: 'teen', kind: 'ceiling'},
  {id: 'teen_desk', name: 'Desk lamp', room: 'teen', kind: 'accent'},
  {id: 'teen_strip', name: 'Under-bed strip', room: 'teen', kind: 'strip', color: '#8fb4ff'},
  {id: 'teen_bedside', name: 'Teen bedside lamp', room: 'teen', kind: 'accent', color: '#ffd9a0'},
  {id: 'guest_main', name: 'Guest room ceiling light', room: 'guest', kind: 'ceiling'},
  {id: 'guest_bedside', name: 'Guest bedside lamps', room: 'guest', kind: 'accent', color: '#ffd9a0'},
  {id: 'guest_reading', name: 'Guest room reading floor lamp', room: 'guest', kind: 'accent'},
  {id: 'guest_chest', name: 'Chest of drawers table lamp', room: 'guest', kind: 'accent', color: '#ffd9a0'},
];
// table lamps 42 cm over the top they stand on (a 55 cm nightstand: 0.97 m, a 50 cm one: 0.92 m, an 85 cm chest: 1.27 m, a 75 cm
// desk: 1.17 m, an 80 cm console: 1.22 m), floor lamps in their shades; the lantern hangs over the stairwell; the mirror lights over
// the mirrors; the landing's strip along its west wall at the floor, a blue strip under the teen's bed, the wardrobe's cove strip
// at the ceiling over it
const UP_PLACED: DemoPlanLight[] = [
  {
    id: 'landing_lantern',
    placed: true,
    room: 'landing',
    form: 'pendant',
    shade: 'globe',
    body: BRASS,
    h: 1.9,
    points: [[6.1, 3]],
  },
  {
    id: 'landing_reading',
    placed: true,
    room: 'landing',
    form: 'lamp',
    opt: 'floor',
    body: BRASS,
    h: 1.45,
    points: [[4.7, 0.3]],
  },
  {
    id: 'landing_console',
    placed: true,
    room: 'landing',
    form: 'lamp',
    opt: 'table',
    body: BRASS,
    h: 1.22,
    points: [[4.58, 2.05]],
  },
  {
    id: 'landing_night',
    placed: true,
    room: 'landing',
    form: 'strip',
    opt: 'floor',
    h: 0.1,
    segments: [
      [
        [4.48, 0.75],
        [4.48, 3.65],
      ],
    ],
  },
  {id: 'bedroom_main', placed: true, room: 'bedroom', points: [[2.2, 2.35]]},
  {
    id: 'bedroom_bedside',
    placed: true,
    room: 'bedroom',
    form: 'lamp',
    opt: 'table',
    body: BRASS,
    h: 0.97,
    points: [
      [0.275, 0.95],
      [0.275, 3.75],
    ],
  },
  {
    id: 'bedroom_reading',
    placed: true,
    room: 'bedroom',
    form: 'lamp',
    opt: 'floor',
    body: BRASS,
    h: 1.45,
    points: [[4, 1.45]],
  },
  {
    id: 'bedroom_dressing',
    placed: true,
    room: 'bedroom',
    form: 'lamp',
    opt: 'table',
    body: BRASS,
    h: 1.18,
    points: [[4.05, 2.78]],
  },
  {
    id: 'dressing_spots',
    placed: true,
    room: 'dressing',
    form: 'spots',
    h: 2.58,
    points: [
      [3.25, 5.7],
      [3.25, 7],
      [3.25, 8.1],
    ],
  },
  {
    id: 'dressing_wardrobe',
    placed: true,
    room: 'dressing',
    form: 'strip',
    opt: 'top',
    h: 2.5,
    segments: [
      [
        [4.2, 5.7],
        [4.2, 8.35],
      ],
    ],
  },
  {
    id: 'primary_bath_spots',
    placed: true,
    room: 'primary_bath',
    form: 'spots',
    h: 2.58,
    points: [
      [0.65, 5.4],
      [1.9, 5.6],
      [0.75, 7.3],
      [1.9, 7.6],
    ],
  },
  {
    id: 'primary_bath_mirror',
    placed: true,
    room: 'primary_bath',
    form: 'wall',
    body: BRASS,
    h: 1.85,
    points: [
      [1.6, 4.87],
      [2.2, 4.87],
    ],
  },
  {id: 'bathroom_main', placed: true, room: 'bathroom', points: [[5.9, 7.2]]},
  {
    id: 'bathroom_mirror',
    placed: true,
    room: 'bathroom',
    form: 'wall',
    body: BRASS,
    h: 2,
    points: [[7.33, 6.75]],
  },
  {id: 'teen_main', placed: true, room: 'teen', points: [[8.85, 2.35]]},
  {id: 'teen_desk', placed: true, room: 'teen', form: 'lamp', opt: 'table', h: 1.17, points: [[9.3, 0.25]]},
  {
    id: 'teen_strip',
    placed: true,
    room: 'teen',
    form: 'strip',
    opt: 'bed',
    h: 0.08,
    segments: [
      [
        [8.96, 4.4],
        [8.96, 2.61],
      ],
      [
        [8.96, 2.61],
        [10.24, 2.61],
      ],
      [
        [10.24, 2.61],
        [10.24, 4.4],
      ],
    ],
  },
  {
    id: 'teen_bedside',
    placed: true,
    room: 'teen',
    form: 'lamp',
    opt: 'table',
    h: 0.92,
    points: [[10.6, 4.4]],
  },
  {id: 'guest_main', placed: true, room: 'guest', points: [[9.2, 6.65]]},
  {
    id: 'guest_bedside',
    placed: true,
    room: 'guest',
    form: 'lamp',
    opt: 'table',
    body: BRASS,
    h: 0.97,
    points: [
      [10.74, 5.4],
      [10.74, 7.9],
    ],
  },
  {
    id: 'guest_reading',
    placed: true,
    room: 'guest',
    form: 'lamp',
    opt: 'floor',
    body: BRASS,
    h: 1.45,
    points: [[9.55, 8.2]],
  },
  {
    id: 'guest_chest',
    placed: true,
    room: 'guest',
    form: 'lamp',
    opt: 'table',
    body: BRASS,
    h: 1.27,
    points: [[9.05, 5.05]],
  },
];

export default async function (): Promise<DemoHomeSource> {
  const HA: DemoHaData = {
    areas: Object.fromEntries([...ROOMS, ...UP_ROOMS].map(r => [r.id, r.short])),
    lights: [...LIGHTS, ...UP_LIGHTS].map(haLight),
  };
  // Sensors: a room sensor (temperature, humidity) in every room one lives in, the hall's is the heating's main thermostat; air
  // monitors with CO2 in the snug and the three bedrooms, PM2.5 in the kitchen; the hot water cylinder, the heat pump's flow and
  // the outdoor sensor are “not room air”; the smart meter, the solar inverter, the heat pump; plugs on the washing machine, the
  // dryer, the dishwasher, the TV and the gaming PC; batteries and the router's temperature for housekeeping
  const S = sensorKit();
  const add = S.add;
  add('hall', 'hall_thermostat', 'Hall thermostat Temperature', 'temperature', '°C', 19.6);
  add('hall', 'hall_thermostat', 'Hall thermostat Humidity', 'humidity', '%', 49);
  add('living', 'living_sensor', 'Living room sensor Temperature', 'temperature', '°C', 21.4);
  add('living', 'living_sensor', 'Living room sensor Humidity', 'humidity', '%', 44);
  add('snug', 'snug_air', 'Snug air monitor Temperature', 'temperature', '°C', 21.1);
  add('snug', 'snug_air', 'Snug air monitor Humidity', 'humidity', '%', 46);
  add('snug', 'snug_air', 'Snug air monitor CO2', 'carbon_dioxide', 'ppm', 910);
  add('kitchen', 'kitchen_air', 'Kitchen air monitor Temperature', 'temperature', '°C', 21.8);
  add('kitchen', 'kitchen_air', 'Kitchen air monitor Humidity', 'humidity', '%', 55);
  add('kitchen', 'kitchen_air', 'Kitchen air monitor PM2.5', 'pm25', 'µg/m³', 12);
  add('boot_room', 'boot_sensor', 'Boot room sensor Temperature', 'temperature', '°C', 17.9);
  add('boot_room', 'boot_sensor', 'Boot room sensor Humidity', 'humidity', '%', 63);
  add('pantry', 'pantry_sensor', 'Pantry sensor Temperature', 'temperature', '°C', 14.2);
  add('pantry', 'pantry_sensor', 'Pantry sensor Humidity', 'humidity', '%', 58);
  add('wc', 'wc_sensor', 'Guest WC sensor Temperature', 'temperature', '°C', 18.7);
  add('wc', 'wc_sensor', 'Guest WC sensor Humidity', 'humidity', '%', 57);
  add('landing', 'landing_sensor', 'Landing sensor Temperature', 'temperature', '°C', 20.2);
  add('landing', 'landing_sensor', 'Landing sensor Humidity', 'humidity', '%', 47);
  add('bedroom', 'bedroom_air', 'Bedroom air monitor Temperature', 'temperature', '°C', 18.9);
  add('bedroom', 'bedroom_air', 'Bedroom air monitor Humidity', 'humidity', '%', 51);
  add('bedroom', 'bedroom_air', 'Bedroom air monitor CO2', 'carbon_dioxide', 'ppm', 1180);
  add('dressing', 'dressing_sensor', 'Dressing room sensor Temperature', 'temperature', '°C', 19.3);
  add('dressing', 'dressing_sensor', 'Dressing room sensor Humidity', 'humidity', '%', 48);
  add('primary_bath', 'primary_bath_sensor', 'Primary bath sensor Temperature', 'temperature', '°C', 22.6);
  add('primary_bath', 'primary_bath_sensor', 'Primary bath sensor Humidity', 'humidity', '%', 66);
  add('bathroom', 'bathroom_sensor', 'Bathroom sensor Temperature', 'temperature', '°C', 21.9);
  add('bathroom', 'bathroom_sensor', 'Bathroom sensor Humidity', 'humidity', '%', 61);
  add('guest', 'guest_air', 'Guest room air monitor Temperature', 'temperature', '°C', 18.4);
  add('guest', 'guest_air', 'Guest room air monitor Humidity', 'humidity', '%', 50);
  add('guest', 'guest_air', 'Guest room air monitor CO2', 'carbon_dioxide', 'ppm', 640);
  add('teen', 'teen_air', 'Teen room air monitor Temperature', 'temperature', '°C', 21.7);
  add('teen', 'teen_air', 'Teen room air monitor Humidity', 'humidity', '%', 45);
  add('teen', 'teen_air', 'Teen room air monitor CO2', 'carbon_dioxide', 'ppm', 1430);
  add('boot_room', 'cylinder', 'Hot water cylinder Temperature', 'temperature', '°C', 52.5);
  add('boot_room', 'heat_pump', 'Heat pump Flow water temperature', 'temperature', '°C', 41.5);
  add(null, 'outdoor', 'Outdoor sensor Temperature', 'temperature', '°C', 5.9);
  add(null, 'outdoor', 'Outdoor sensor Humidity', 'humidity', '%', 86);
  add('boot_room', 'smart_meter', 'Smart meter Energy', 'energy', 'kWh', 31842.6, {
    daily: 14.2,
    shape: 'home',
  });
  add('boot_room', 'smart_meter', 'Smart meter Power', 'power', 'W', 1380);
  add('boot_room', 'solar', 'Solar inverter Power', 'power', 'W', 640);
  add('boot_room', 'solar', 'Solar inverter Energy', 'energy', 'kWh', 18230.4, {daily: 7.6, shape: 'day'});
  add('boot_room', 'heat_pump', 'Heat pump Power', 'power', 'W', 1120);
  add('boot_room', 'heat_pump', 'Heat pump Energy', 'energy', 'kWh', 9874.1, {daily: 18.3, shape: 'home'});
  add('boot_room', 'washer', 'Washing machine Energy', 'energy', 'kWh', 688.2, {daily: 0.8, shape: 'day'});
  add('boot_room', 'dryer', 'Dryer Energy', 'energy', 'kWh', 512.7, {daily: 0.9, shape: 'day'});
  add('kitchen', 'dishwasher', 'Dishwasher Energy', 'energy', 'kWh', 604.9, {daily: 0.9, shape: 'evening'});
  add('snug', 'tv_plug', 'TV Energy', 'energy', 'kWh', 431.5, {daily: 0.5, shape: 'evening'});
  add('teen', 'gaming_pc', 'Gaming PC Energy', 'energy', 'kWh', 815.3, {daily: 1.4, shape: 'evening'});
  add('teen', 'gaming_pc', 'Gaming PC Power', 'power', 'W', 236);
  add('snug', 'snug_air', 'Snug air monitor Battery', 'battery', '%', 71, {cat: 'diagnostic'});
  add('bedroom', 'bedroom_air', 'Bedroom air monitor Battery', 'battery', '%', 54, {cat: 'diagnostic'});
  add('pantry', 'pantry_sensor', 'Pantry sensor Battery', 'battery', '%', 38, {cat: 'diagnostic'});
  add('boot_room', 'router', 'Router CPU temperature', 'temperature', '°C', 49, {cat: 'diagnostic'});
  Object.assign(HA, {sensors: S.sensors, states: S.states});
  // Devices: the heat pump's radiators on smart valves room by room, air conditioners in the three bedrooms; blinds on the front
  // windows and the kitchen's; contacts on the front and back doors and some windows; a video doorbell, a driveway and a garden
  // camera; leak sensors at every sink and the washing machine, the water main; a robot vacuum
  const K = deviceKit();
  K.thermostat('living_heating', 'Living room heating', 'living', 21.5, 21.4);
  K.thermostat('hall_heating', 'Hall heating', 'hall', 19.5, 19.6);
  K.thermostat('snug_heating', 'Snug heating', 'snug', 21, 21.1);
  K.thermostat('kitchen_heating', 'Kitchen heating', 'kitchen', 20.5, 21.8);
  K.thermostat('boot_heating', 'Boot room heating', 'boot_room', 17, 17.9);
  K.thermostat('bathroom_heating', 'Bathroom heating', 'bathroom', 22, 21.9);
  K.thermostat('primary_bath_floor', 'Primary bath underfloor heating', 'primary_bath', 24, 22.6);
  K.ac('bedroom_ac', 'Bedroom AC', 'bedroom', 'heat', 19, 18.9);
  K.ac('guest_ac', 'Guest room AC', 'guest', 'off', 20, 18.4);
  K.ac('teen_ac', 'Teen room AC', 'teen', 'cool', 21, 21.7);
  K.cover('living_blind_left', 'Living room blind left', 'living', 'blind', 100);
  K.cover('living_blind_right', 'Living room blind right', 'living', 'blind', 100);
  K.cover('snug_blind', 'Snug blind', 'snug', 'blind', 70);
  K.cover('kitchen_blind', 'Kitchen blind', 'kitchen', 'blind', 100);
  K.cover('bedroom_blind_left', 'Bedroom blind left', 'bedroom', 'blind', 100);
  K.cover('bedroom_blind_right', 'Bedroom blind right', 'bedroom', 'blind', 100);
  K.cover('guest_curtains', 'Guest room curtains', 'guest', 'curtain', 100);
  K.contact('front_door', 'Front door', 'hall', 'door', false);
  K.contact('garden_door', 'Garden door', 'boot_room', 'door', false);
  K.contact('boot_window', 'Boot room window', 'boot_room', 'window', true);
  K.contact('bathroom_window', 'Bathroom window', 'bathroom', 'window', false);
  K.contact('dressing_window', 'Dressing room window', 'dressing', 'window', true);
  K.contact('landing_window', 'Landing window', 'landing', 'window', false);
  K.camera('doorbell', 'Video doorbell', 'hall');
  K.camera('driveway', 'Driveway camera', null);
  K.camera('garden', 'Garden camera', 'boot_room');
  K.leak('leak_kitchen_sink', 'Kitchen sink leak', 'kitchen', 88);
  K.leak('leak_washer', 'Washing machine leak', 'boot_room', 79);
  K.leak('leak_cylinder', 'Cylinder leak', 'boot_room', 93);
  K.leak('leak_primary_bath', 'Primary bath leak', 'primary_bath', 66);
  K.leak('leak_bathroom', 'Bathroom leak', 'bathroom', 72);
  K.leak('leak_wc', 'WC leak', 'wc', 85);
  K.valve('water_main', 'Water main valve', 'boot_room');
  K.vacuum('robot', 'Robot vacuum', 'kitchen');
  K.favorites([
    ['scene.fireside', 'Fireside evening', 'living', '2026-11-07T19:10:00Z'],
    ['scene.supper', 'Supper', 'kitchen', '2026-11-07T18:20:00Z'],
    ['scene.movie_night', 'Movie night', 'snug', '2026-11-06T20:05:00Z'],
    ['script.goodnight', 'Goodnight', null, 'off'],
    ['switch.towel_warmer', 'Towel warmer', 'bathroom', 'on'],
    ['input_boolean.away', 'Away mode', null, 'off'],
    ['lock.front_door', 'Front door lock', 'hall', 'locked'],
    ['lock.back_door', 'Back door lock', 'boot_room', 'locked'],
  ]);
  Object.assign(HA, {devices: K.devices, entities: K.entities, extra: K.extra});
  HA.stats = stats(
    ['sensor.smart_meter_energy'],
    ['heat_pump', 'washer', 'dryer', 'dishwasher', 'tv_plug', 'gaming_pc'],
    {
      'camera.garden': {hours: 3, drops: 4},
      'sensor.pantry_sensor_temperature': {hours: 0.4, drops: 1},
    },
    [{energy: 'sensor.solar_energy', power: 'sensor.solar_power'}],
  );
  HA.weather = WEATHER;
  // two floors (D-145): the ground floor is the plan's own lists, the upper floor one of its storeys
  const upper: DemoStorey = {
    id: 'upper',
    name: 'Upper floor',
    level: 1,
    rooms: UP_ROOMS.map(r => ({
      id: r.id,
      name: r.short,
      polygon: r.polygon,
      ...structuredClone(UP_FINISH[r.id] || {}),
    })),
    openings: UP_OPENINGS,
    furniture: UP_FURNITURE,
    lights: UP_PLACED,
    // each room's readings on its walls, as the editor suggests them
    sensors: wallSensors(
      UP_ROOMS.map(r => ({id: r.id, name: r.short})),
      S,
      'u',
    ),
    sensorSkip: [],
    devices: [],
  };
  const DEMO: DemoPlan = {
    version: 1,
    units: 'm',
    // a house of its own: the "Outside" step and its roof
    dwelling: 'house',
    rooms: ROOMS.map(r => ({
      id: r.id,
      name: r.short,
      polygon: r.polygon,
      ...structuredClone(FINISH[r.id] || {}),
    })),
    openings: OPENINGS,
    furniture: FURNITURE,
    lights: PLACED,
    sensors: wallSensors(
      ROOMS.map(r => ({id: r.id, name: r.short})),
      S,
      's',
    ),
    storey: {id: 'main', name: 'Ground floor', level: 0},
    storeys: [upper],
  };
  return {HA, DEMO, DEMO_UNDERLAY: null, STYLE};
}
