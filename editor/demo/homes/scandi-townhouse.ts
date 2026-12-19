// A Scandinavian townhouse (made up, nobody's house): a narrow end-of-terrace town house of two full storeys, 6.4 m wide and
// 11.5 m deep, both floors on the same outline. The street is to the south (y 0), the garden to the north (y 11.5); the west wall
// (x 0) is the party wall, so it has no windows, the east wall (x 6.4) is the end of the terrace and has them.
// Ground floor: the entrance hall along the party wall with a straight oak staircase rising from the front door to the back; the
// living room at the street front with a wood stove; a guest WC off the hall and a utility room (laundry, the heat pump's hot water
// cylinder, the meters) between the living room and the kitchen; at the back the kitchen-dining room across the whole width, a long
// kitchen run along the party wall and under the garden window, an island with stools, a table for six by the glazed garden doors.
// About 64 m² indoors.
// Upper floor: the landing over the staircase (open over it, white spindles along its side), the primary bedroom across the street
// front with a built-in wardrobe on the party wall, the family bathroom on the end wall, the nursery at the back and a small home
// office over the garden. About 64 m² indoors.
// Design concept: Nordic light. White limewashed walls, whitewashed oak floors and a light herringbone in the hall, pale oak furniture,
// light greys and linen; soft blue (the kitchen fronts, the bedroom's headboard wall, the office chair) and dusty pink (the guest WC,
// the nursery, the armchairs, the bedding) as the accents; sheepskins, wool and rattan-coloured pieces, pampas grass and many plants.
// A door between two rooms sits 1 cm off the wall middle towards the room its leaf swings into. The wall face is 5 cm inside a room's
// outline, so items stand with their backs 5 cm in.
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
import type {DemoHaData, FurnitureItem, LooseOpening} from '../../src/core/types.ts';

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

// The palette's own colours (any item takes a custom #rrggbb besides its swatches)
const BLUE = '#a3b2bd'; // soft blue-gray: the kitchen fronts
const BLUE_DEEP = '#8a9fb2'; // the office chair, the nursery's play mat
const PINK = '#c9a39b'; // dusty pink: the armchairs, the pouf
const BLUSH = '#dcc2ba'; // the bedding, the nursery's curtains
const GREY = '#bab8b2'; // the sofa
const BOUCLE = '#e6e0d6'; // the bedroom armchair
const SHEEPSKIN = '#efeae2';

// The home's own style (kit.ts: STYLES has the shape): white limewash and warm white paint, oak slats behind the TV, the bed's
// headboard wall soft blue, white zellige behind the kitchen run, white square tiles in the bathroom, whitewashed oak everywhere but
// the light herringbone hall and the bathroom's small tiles; the nursery dusty pink
const STYLE: Style = {
  wall: {
    living: {k: 'plasterLime', tint: '#d9d5cd'},
    bed: '#d8d5cf',
    kitchen: '#dad7d1',
    hall: {k: 'plasterLime', tint: '#d3cec5'},
    kids: '#dcc6bd',
    office: '#d6d4ce',
  },
  bed: {k: 'paintBlue', tint: '#a9b7c3'},
  media: {k: 'slatsOak'},
  sofa: {k: 'paintBlue', tint: '#a9b7c3'},
  splash: {k: 'zelligeWhite'},
  bath: 'tileSquare',
  office: {k: 'paintBlue', tint: '#b4c0ca'},
  floor: {
    living: 'oakWhite',
    bed: 'oakWhite',
    kids: 'oakWhite',
    hall: 'hbLight',
    office: 'oakWhite',
    kitchen: 'oakWhite',
    bath: 'tileSmall',
  },
};

// ---------- the ground floor ----------
const ROOMS: DemoRoom[] = [
  {
    id: 'living',
    short: 'Living room',
    polygon: [
      [2.2, 0],
      [6.4, 0],
      [6.4, 5],
      [2.2, 5],
    ],
  },
  {
    id: 'hall',
    short: 'Hallway',
    polygon: [
      [0, 0],
      [2.1, 0],
      [2.1, 7.1],
      [0, 7.1],
    ],
  },
  {
    id: 'wc',
    short: 'Guest WC',
    polygon: [
      [2.2, 5.1],
      [3.3, 5.1],
      [3.3, 7.1],
      [2.2, 7.1],
    ],
  },
  {
    id: 'utility',
    short: 'Utility room',
    polygon: [
      [3.4, 5.1],
      [6.4, 5.1],
      [6.4, 7.1],
      [3.4, 7.1],
    ],
  },
  {
    id: 'kitchen',
    short: 'Kitchen-dining room',
    polygon: [
      [0, 7.2],
      [6.4, 7.2],
      [6.4, 11.5],
      [0, 11.5],
    ],
  },
];
// The guest WC is a dusty pink jewel box; the kitchen keeps its zellige on the party wall behind the run (the style's), its garden
// wall stays limewash around the glazed doors (edge 2); the utility room has white tiles on the floor
const FINISH: Partial<Record<string, RoomFinish>> = {
  wc: {wall: 'paintPink', wallTint: '#d4b5ab', floor: 'tileSmall'},
  kitchen: {wf: [null, null, {k: 'plasterLime', tint: '#d9d5cd'}, null]},
  utility: {floor: 'tileWhite'},
};

const OPENINGS: LooseOpening[] = [
  door([0.55, 0], [1.55, 0], 2.2), // front door
  door([2.16, 3.9], [2.16, 4.75]), // hallway ↔ living room
  door([2.16, 5.5], [2.16, 6.25]), // hallway ↔ guest WC
  door([1.1, 7.14], [1.9, 7.14]), // hallway ↔ kitchen, opens into the hallway
  door([3.7, 7.14], [4.5, 7.14]), // kitchen ↔ utility room
  {...door([3.5, 11.5], [5.9, 11.5], 2.3), glass: true}, // glazed doors to the garden
  win([3.1, 0], [5.6, 0], 0.45, 2.3), // living room, to the street
  win([6.4, 1.35], [6.4, 2.45], 0.95, 2.2), // living room, over the sofa
  win([6.4, 5.5], [6.4, 6.3], 1.1, 2), // utility room
  win([1.05, 11.5], [2.05, 11.5], 1, 2.2), // kitchen, over the sink
  win([6.4, 8.3], [6.4, 9.7], 0.85, 2.3), // dining, on the end wall
];

const FURNITURE: FurnitureItem[] = [
  // living room: a light gray sofa under the end window, a round oak coffee table with books and a bowl on a big linen rug, a dusty
  // pink armchair on a sheepskin and a rattan-coloured one at the street window; the oak TV bench on the oak-slatted media wall with
  // candles and a vase; a black wood stove on a stone hearth with a log basket and a botanical print, an oak bookcase; a round oak
  // side table, a floor lamp, a monstera, pampas grass, linen curtains and a white roller blind
  F('l1', 'loungeSofa', 5.875, 1.9, 270, 2.4, 0.95, 0.82, GREY),
  {...F('l2', 'rug', 4.35, 1.9, 270, 2.6, 2.1, 0.012, 'linen'), color2: 'sand'},
  FV('round', 'l3', 'tableCoffee', 4.55, 1.9, 0, 0.8, 0.8, 0.4, 'oak'),
  Z(0.4, FV('books', 'l4', 'decor', 4.68, 1.78, 330, 0.3, 0.22, 0.12, 'white')),
  Z(0.4, FV('bowl', 'l5', 'decor', 4.42, 2.06, 0, 0.26, 0.26, 0.1, 'oak')),
  F('l6', 'loungeChair', 4.4, 3.6, 0, 0.8, 0.8, 0.8, PINK),
  F('l7', 'rug', 4.4, 3.55, 0, 1, 0.7, 0.02, SHEEPSKIN),
  F('l8', 'loungeChair', 3.5, 0.62, 180, 0.8, 0.8, 0.8, 'sand'),
  FV('round', 'l9', 'sideTable', 6.05, 0.42, 0, 0.45, 0.45, 0.55, 'oak'),
  F('l10', 'lampRoundFloor', 6.1, 3.42, 0, 0.36, 0.36, 1.6, 'white'),
  F('l11', 'tvStand', 2.47, 1.9, 90, 1.8, 0.44, 0.5, 'oak'),
  Z(0.95, F('l12', 'tv', 2.28, 1.9, 90, 1.45, 0.06, 0.84)),
  Z(0.5, F('l13', 'soundbar', 2.4, 1.9, 90, 0.9, 0.1, 0.07, 'white')),
  Z(0.5, FV('candles', 'l14', 'decor', 2.45, 1.2, 90, 0.3, 0.14, 0.2, 'white')),
  Z(0.5, FV('vase', 'l15', 'decor', 2.45, 2.62, 0, 0.16, 0.16, 0.42, 'sand')),
  custom('l16', 'Hearth', 5.85, 4.6, 0, 0.9, 0.7, 0.03, 'grey'),
  Z(0.03, custom('l17', 'Wood stove', 5.85, 4.6, 0, 0.5, 0.5, 1.1, 'black', {v: 'cyl'})),
  Z(1.13, custom('l18', 'Stove flue', 5.85, 4.6, 0, 0.14, 0.14, 1.45, 'black', {v: 'cyl'})),
  custom('l19', 'Log basket', 5.05, 4.7, 0, 0.42, 0.36, 0.42, 'oak'),
  Z(1.45, FV('botanical', 'l20', 'picture', 5.05, 4.935, 0, 0.45, 0.03, 0.6, 'oak')),
  F('l21', 'shelf', 3.95, 4.775, 0, 1.2, 0.35, 2, 'oak'),
  FV('monstera', 'l22', 'pottedPlant', 2.58, 0.4, 0, 0.6, 0.6, 1, 'white'),
  FV('pampas', 'l23', 'floorVase', 2.45, 3.2, 0, 0.4, 0.4, 1.2, 'white'),
  FV('open', 'l24', 'curtains', 4.35, 0.12, 180, 3, 0.14, 2.45, 'linen'),
  Z(0.95, FV('roller', 'l25', 'blind', 6.32, 1.9, 270, 1.25, 0.06, 1.25, 'white')),
  // hallway: the oak staircase along the party wall, its foot towards the front door; a white shoe cabinet with an arched oak mirror,
  // a vase and a key dish by the door, an oak bench under oak coat hooks, a light gray runner, a snake plant, a print on the passage wall
  FV('solid', 'st1', 'stairs', 0.525, 5.25, 0, 0.95, 3.6, 2.82, 'oak'),
  F('h1', 'shoeCabinet', 0.2, 0.95, 90, 0.8, 0.3, 1, 'white'),
  Z(1.15, FV('arch', 'h2', 'wallMirror', 0.065, 0.95, 90, 0.5, 0.03, 0.9, 'oak')),
  Z(1, FV('vase', 'h3', 'decor', 0.2, 0.7, 0, 0.14, 0.14, 0.38, 'white')),
  Z(1, FV('dish', 'h4', 'decor', 0.2, 1.15, 0, 0.22, 0.22, 0.06, 'oak')),
  FV('wood', 'h5', 'bench', 1.85, 1.9, 270, 1.1, 0.4, 0.45, 'oak'),
  Z(1.6, FV('hooks', 'h6', 'coatHooks', 1.925, 1.9, 270, 1, 0.25, 0.35, 'oak')),
  F('h7', 'rug', 1.05, 1.75, 270, 2.4, 0.8, 0.012, 'grey'),
  FV('snake', 'h8', 'pottedPlant', 0.3, 2.4, 0, 0.35, 0.35, 0.85, 'white'),
  Z(1.4, FV('poster', 'h9', 'picture', 2.035, 5.1, 270, 0.5, 0.03, 0.7, 'white')),
  // guest WC (dusty pink): a wall-hung toilet under a botanical print, a small basin with a round oak mirror, a white towel rail, a snake plant
  FV('wall', 'w1', 'toilet', 2.75, 6.775, 0, 0.38, 0.55, 0.8, 'white'),
  FV('wall', 'w2', 'basin', 3.1, 5.6, 270, 0.45, 0.3, 0.85),
  Z(1.15, FV('round', 'w3', 'wallMirror', 3.235, 5.6, 270, 0.4, 0.03, 0.4, 'oak')),
  Z(0.9, F('w4', 'towelRail', 3.21, 6.45, 270, 0.4, 0.08, 0.5, 'white')),
  FV('snake', 'w5', 'pottedPlant', 2.4, 6.88, 0, 0.25, 0.25, 0.6, 'white'),
  Z(1.45, FV('botanical', 'w6', 'picture', 2.75, 7.035, 0, 0.35, 0.03, 0.45, 'oak')),
  // utility room: the washing machine with the dryer on it, a utility sink and a tall cabinet with an oak shelf over them, the heat
  // pump's hot water cylinder, the electrical panel, a laundry basket, the robot vacuum's dock
  F('u1', 'washer', 4.9, 6.775, 0, 0.6, 0.55, 0.85, 'white'),
  Z(0.85, F('u2', 'dryer', 4.9, 6.75, 0, 0.6, 0.6, 0.85, 'white')),
  FV('one', 'u3', 'kitchenSink', 5.5, 6.75, 0, 0.6, 0.6, 0.9, 'white'),
  F('u4', 'utilityCabinet', 6.075, 6.75, 0, 0.55, 0.6, 2, 'white'),
  Z(1.8, F('u5', 'wallShelf', 5.2, 6.91, 0, 1.2, 0.28, 0.03, 'oak')),
  custom('u6', 'Hot water cylinder', 3.8, 5.5, 0, 0.6, 0.6, 1.85, 'white', {v: 'cyl'}),
  Z(1.4, F('u7', 'elPanel', 3.51, 6.3, 90, 0.4, 0.12, 0.5, 'white')),
  F('u8', 'laundryBasket', 5, 5.4, 0, 0.45, 0.35, 0.6, 'linen'),
  F('u9', 'robotVacuum', 5.75, 5.41, 180, 0.38, 0.52, 0.12, 'white'),
  // kitchen: soft blue fronts with an oak worktop, white zellige behind the run on the party wall: the fridge and the oven columns, the
  // cooktop under a white hood between white wall cabinets, the sink and the dishwasher under the garden window with open oak shelves
  // beside it; an island in the same blue with three oak stools, a coffee machine, a fruit bowl, a herb pot and cookbooks
  FV('doors', 'k1', 'kitchenTall', 0.35, 7.55, 90, 0.6, 0.6, 2.3, BLUE),
  FV('oven', 'k2', 'kitchenTall', 0.35, 8.15, 90, 0.6, 0.6, 2.3, BLUE),
  F('k3', 'kitchenBase', 0.35, 8.8, 90, 0.7, 0.6, 0.9, BLUE),
  FV('oven', 'k4', 'kitchenHob', 0.35, 9.55, 90, 0.8, 0.6, 0.9, BLUE),
  F('k5', 'kitchenBase', 0.35, 10.4, 90, 0.9, 0.6, 0.9, BLUE),
  F('k6', 'kitchenBase', 0.35, 11.15, 0, 0.6, 0.6, 0.9, BLUE),
  F('k7', 'dishwasher', 0.95, 11.15, 0, 0.6, 0.6, 0.9, BLUE),
  FV('one', 'k8', 'kitchenSink', 1.55, 11.15, 0, 0.6, 0.6, 0.9, BLUE),
  F('k9', 'kitchenBase', 2.25, 11.15, 0, 0.8, 0.6, 0.9, BLUE),
  FV('dome', 'k10', 'hood', 0.3, 9.55, 90, 0.8, 0.5, 0.9, 'white'),
  Z(1.45, F('k11', 'kitchenWall', 0.225, 8.8, 90, 0.7, 0.35, 0.75, 'white')),
  Z(1.45, F('k12', 'kitchenWall', 0.225, 10.4, 90, 0.9, 0.35, 0.75, 'white')),
  Z(1.5, F('k13', 'wallShelf', 0.525, 11.325, 0, 0.8, 0.25, 0.03, 'oak')),
  Z(1.9, F('k14', 'wallShelf', 0.525, 11.325, 0, 0.8, 0.25, 0.03, 'oak')),
  Z(1.53, FV('vase', 'k15', 'decor', 0.7, 11.33, 0, 0.14, 0.14, 0.28, 'white')),
  Z(1.53, FV('books', 'k16', 'decor', 0.35, 11.33, 0, 0.28, 0.2, 0.2, 'sand')),
  Z(1.93, FV('bowl', 'k17', 'decor', 0.6, 11.33, 0, 0.24, 0.2, 0.1, 'white')),
  F('k18', 'coffee', 0.25, 8.65, 90, 0.25, 0.4, 0.38, 'steel'),
  Z(0.9, FV('bowl', 'k19', 'decor', 0.35, 10.55, 0, 0.3, 0.3, 0.12, 'oak')),
  Z(0.9, FV('snake', 'k20', 'pottedPlant', 2.4, 11.25, 0, 0.25, 0.25, 0.35, 'white')),
  FV('plain', 'k21', 'kitchenIsland', 2.15, 9.1, 270, 1.8, 0.9, 0.92, BLUE),
  ...[8.6, 9.1, 9.6].map((y, i) => F('k' + (22 + i), 'barStool', 2.85, y, 270, 0.42, 0.42, 0.9, 'oak')),
  Z(0.92, FV('bowl', 'k25', 'decor', 2.15, 9.45, 0, 0.32, 0.32, 0.14, 'white')),
  Z(0.92, FV('books', 'k26', 'decor', 2.15, 8.6, 270, 0.28, 0.2, 0.14, 'oak')),
  F('k27', 'rug', 1.18, 9.1, 270, 2.2, 0.7, 0.012, 'grey'),
  Z(0.96, FV('roller', 'k28', 'blind', 1.55, 11.42, 0, 1.1, 0.06, 1.2, 'white')),
  // dining: an oak table for six with oak chairs on a sand rug by the garden doors, a bouquet and candles on it under two woven pendants;
  // an oak sideboard with a vase and cookbooks under a framed print, a fiddle-leaf fig and an olive tree in white pots, linen curtains at
  // the garden doors, a white roller blind on the end window
  F('d1', 'diningTable', 4.95, 9.7, 270, 1.8, 0.9, 0.75, 'oak'),
  ...[9.1, 9.7, 10.3].flatMap((y, i) => [
    F('d' + (2 + i), 'chairCushion', 5.87, y, 270, 0.45, 0.52, 0.85, 'oak'),
    F('d' + (5 + i), 'chairCushion', 4.03, y, 90, 0.45, 0.52, 0.85, 'oak'),
  ]),
  {...F('d8', 'rug', 4.95, 9.7, 270, 2.8, 2.2, 0.012, 'sand'), color2: 'linen'},
  Z(0.75, FV('bouquet', 'd9', 'floorVase', 4.95, 9.55, 0, 0.3, 0.3, 0.45, 'white')),
  Z(0.75, FV('candles', 'd10', 'decor', 4.95, 10.15, 270, 0.3, 0.14, 0.22, 'white')),
  F('d11', 'sideboard', 5.45, 7.475, 180, 1.6, 0.45, 0.75, 'oak'),
  Z(1.25, FV('art', 'd12', 'picture', 5.45, 7.265, 180, 0.9, 0.03, 0.65, 'oak')),
  Z(0.75, FV('vase', 'd13', 'decor', 4.95, 7.45, 0, 0.16, 0.16, 0.42, 'sand')),
  Z(0.75, FV('books', 'd14', 'decor', 5.5, 7.45, 180, 0.3, 0.22, 0.16, 'white')),
  FV('ficus', 'd15', 'pottedPlant', 6.05, 10.9, 0, 0.55, 0.55, 1.75, 'white'),
  FV('ficus', 'd16', 'pottedPlant', 3.1, 11.1, 0, 0.55, 0.55, 1.5, 'sand'),
  FV('open', 'd17', 'curtains', 4.7, 11.38, 0, 2.9, 0.14, 2.45, 'linen'),
  Z(0.81, FV('roller', 'd18', 'blind', 6.32, 9, 270, 1.5, 0.06, 1.45, 'white')),
];

worktop(FURNITURE, 'oak'); // the kitchen's worktop: oak

const LIGHTS: DemoLight[] = [
  {id: 'hall_spots', name: 'Hallway spots', room: 'hall', kind: 'ceiling'},
  {id: 'hall_stairs', name: 'Stair LED strip', room: 'hall', kind: 'strip'},
  {id: 'hall_mirror', name: 'Hall mirror light', room: 'hall', kind: 'accent'},
  {id: 'entrance', name: 'Entrance light', room: null, kind: 'accent', h: 2},
  {id: 'living_pendant', name: 'Living room pendant', room: 'living', kind: 'ceiling'},
  {id: 'living_floor', name: 'Floor lamp', room: 'living', kind: 'accent'},
  {id: 'living_side', name: 'Side table lamp', room: 'living', kind: 'accent', color: '#ffd9a0'},
  {id: 'living_tv', name: 'TV backlight strip', room: 'living', kind: 'strip', color: '#ffc98a'},
  {id: 'wc_main', name: 'Guest WC light', room: 'wc', kind: 'ceiling'},
  {id: 'wc_mirror', name: 'WC mirror light', room: 'wc', kind: 'accent'},
  {id: 'utility_main', name: 'Utility room light', room: 'utility', kind: 'ceiling'},
  {id: 'kitchen_spots', name: 'Kitchen spots', room: 'kitchen', kind: 'ceiling'},
  {id: 'kitchen_island', name: 'Island pendants', room: 'kitchen', kind: 'ceiling'},
  {id: 'kitchen_worktop', name: 'Worktop strip', room: 'kitchen', kind: 'strip'},
  {id: 'dining_pendant', name: 'Dining pendants', room: 'kitchen', kind: 'ceiling', color: '#ffc773'},
  {id: 'dining_lamp', name: 'Sideboard table lamp', room: 'kitchen', kind: 'accent', color: '#ffd9a0'},
];
// every lamp with an area is placed; the entrance light has none. Table lamps stand 42 cm above the top they stand on (a 55 cm side
// table: 0.97 m, a 75 cm sideboard: 1.17 m), the floor lamp sits in its lampshade; the stair strip runs along the foot of the steps'
// open side, the worktop strip under the wall cabinets, the TV's strip behind it
const PLACED: DemoPlanLight[] = [
  {
    id: 'hall_spots',
    placed: true,
    room: 'hall',
    form: 'spots',
    h: 2.58,
    points: [
      [1.05, 0.9],
      [1.05, 2.5],
      [1.55, 4.2],
      [1.55, 5.9],
    ],
  },
  {
    id: 'hall_stairs',
    placed: true,
    room: 'hall',
    h: 0.1,
    segments: [
      [
        [1.04, 3.5],
        [1.04, 7],
      ],
    ],
  },
  {id: 'hall_mirror', placed: true, room: 'hall', form: 'wall', h: 2.15, points: [[0.1, 0.95]]},
  {
    id: 'living_pendant',
    placed: true,
    room: 'living',
    form: 'pendant',
    shade: 'woven',
    h: 1.95,
    points: [[4.35, 1.9]],
  },
  {
    id: 'living_floor',
    placed: true,
    room: 'living',
    form: 'lamp',
    opt: 'floor',
    h: 1.5,
    points: [[6.1, 3.42]],
  },
  {
    id: 'living_side',
    placed: true,
    room: 'living',
    form: 'lamp',
    opt: 'table',
    h: 0.97,
    points: [[6.05, 0.42]],
  },
  {
    id: 'living_tv',
    placed: true,
    room: 'living',
    h: 1.3,
    segments: [
      [
        [2.3, 1.3],
        [2.3, 2.5],
      ],
    ],
  },
  {id: 'wc_main', placed: true, room: 'wc', points: [[2.75, 6.1]]},
  {id: 'wc_mirror', placed: true, room: 'wc', form: 'wall', h: 1.75, points: [[3.22, 5.6]]},
  {id: 'utility_main', placed: true, room: 'utility', points: [[4.9, 6.15]]},
  {
    id: 'kitchen_spots',
    placed: true,
    room: 'kitchen',
    form: 'spots',
    h: 2.58,
    points: [
      [1.2, 7.85],
      [1.2, 9.1],
      [1.2, 10.35],
      [3.3, 7.85],
    ],
  },
  {
    id: 'kitchen_island',
    placed: true,
    room: 'kitchen',
    form: 'pendant',
    shade: 'globe',
    h: 1.75,
    points: [
      [2.15, 8.65],
      [2.15, 9.55],
    ],
  },
  {
    id: 'kitchen_worktop',
    placed: true,
    room: 'kitchen',
    segments: [
      [
        [0.38, 8.5],
        [0.38, 9.1],
      ],
      [
        [0.38, 10],
        [0.38, 10.8],
      ],
    ],
  },
  {
    id: 'dining_pendant',
    placed: true,
    room: 'kitchen',
    form: 'pendant',
    shade: 'woven',
    h: 1.65,
    points: [
      [4.95, 9.25],
      [4.95, 10.15],
    ],
  },
  {
    id: 'dining_lamp',
    placed: true,
    room: 'kitchen',
    form: 'lamp',
    opt: 'table',
    h: 1.17,
    points: [[6, 7.45]],
  },
];

// ---------- the upper floor (D-145) ----------
// The staircase (st1) comes up at the north end of its opening, x 0.05–1.0, y 3.45–7.05: the landing is open over it, with a
// balustrade along its east side (its south end is the bedroom's wall, its west side the party wall), and goes on north of the top
// step to the nursery's and the office's doors; a passage east of the opening leads south to the bedroom's and the bathroom's doors.
const UP_ROOMS: DemoRoom[] = [
  {
    id: 'bedroom',
    short: 'Bedroom',
    polygon: [
      [0, 0],
      [6.4, 0],
      [6.4, 4.4],
      [1.1, 4.4],
      [1.1, 3.3],
      [0, 3.3],
    ],
  },
  {
    id: 'landing',
    short: 'Landing',
    polygon: [
      [0, 3.4],
      [1, 3.4],
      [1, 4.5],
      [2.4, 4.5],
      [2.4, 8.4],
      [0, 8.4],
    ],
  },
  {
    id: 'bathroom',
    short: 'Bathroom',
    polygon: [
      [2.5, 4.5],
      [6.4, 4.5],
      [6.4, 7],
      [2.5, 7],
    ],
  },
  {
    id: 'nursery',
    short: 'Nursery',
    polygon: [
      [2.5, 7.1],
      [6.4, 7.1],
      [6.4, 11.5],
      [2.5, 11.5],
    ],
  },
  {
    id: 'office',
    short: 'Office',
    polygon: [
      [0, 8.5],
      [2.4, 8.5],
      [2.4, 11.5],
      [0, 11.5],
    ],
  },
];
// the bed's headboard wall soft blue (the style's), the nursery dusty pink (the style's kids' room), the bathroom white square tiles
const UP_FINISH: Partial<Record<string, RoomFinish>> = {};

const UP_OPENINGS: LooseOpening[] = [
  door([1.3, 4.44], [2.1, 4.44]), // landing ↔ bedroom
  door([2.46, 5], [2.46, 5.8]), // landing ↔ bathroom
  door([2.46, 7.4], [2.46, 8.2]), // landing ↔ nursery
  door([1.3, 8.46], [2.1, 8.46]), // landing ↔ office
  win([3.2, 0], [5, 0], 0.7, 2.3), // bedroom, to the street, facing the bed
  win([1.5, 0], [2.5, 0], 0.9, 2.3),
  win([6.4, 1], [6.4, 2.2], 0.9, 2.3), // bedroom, on the end wall
  win([6.4, 5], [6.4, 5.9], 1.3, 2), // bathroom, over the tub
  win([3.7, 11.5], [5.1, 11.5], 0.9, 2.3), // nursery, to the garden
  win([6.4, 8.4], [6.4, 9.6], 0.9, 2.3), // nursery, on the end wall
  win([0.6, 11.5], [1.8, 11.5], 0.9, 2.3), // office, over the desk
];

const UP_FURNITURE: FurnitureItem[] = [
  // primary bedroom: a linen upholstered bed with blush bedding on the soft blue wall under a long print, oak nightstands, a big light
  // rug, an upholstered dusty pink bench at its foot; a white built-in wardrobe along the party wall; a white dresser with a round oak
  // mirror, a vase and books; a bouclé armchair on a sheepskin with a floor lamp in the window corner; linen curtains, white roller
  // blinds, a fiddle-leaf fig, pampas grass
  {...FV('upholstered', 'm1', 'bed', 4.1, 3.275, 0, 1.8, 2.15, 1.1, 'linen'), color2: BLUSH},
  F('m2', 'nightstand', 5.3, 4.14, 0, 0.5, 0.42, 0.55, 'oak'),
  F('m3', 'nightstand', 2.9, 4.14, 0, 0.5, 0.42, 0.55, 'oak'),
  Z(0.55, FV('books', 'm4', 'decor', 5.4, 4.15, 0, 0.24, 0.18, 0.1, 'white')),
  Z(0.55, FV('vase', 'm5', 'decor', 2.78, 4.15, 0, 0.12, 0.12, 0.3, 'white')),
  Z(1.4, FV('art', 'm6', 'picture', 4.1, 4.335, 0, 1.2, 0.03, 0.6, 'oak')),
  F('m7', 'rug', 4.1, 2.9, 0, 2.9, 2.4, 0.012, 'linen'),
  FV('upholstered', 'm8', 'bench', 4.1, 1.95, 0, 1.4, 0.4, 0.45, PINK),
  FV('sliding', 'm9', 'wardrobeRun', 0.35, 1.65, 90, 3.2, 0.6, 2.4, 'white'),
  F('m10', 'dresser', 6.125, 2.8, 270, 1, 0.45, 0.8, 'white'),
  Z(1.2, FV('round', 'm11', 'wallMirror', 6.335, 2.8, 270, 0.6, 0.03, 0.6, 'oak')),
  Z(0.8, FV('vase', 'm12', 'decor', 6.12, 2.5, 0, 0.16, 0.16, 0.4, 'sand')),
  Z(0.8, FV('books', 'm13', 'decor', 6.12, 3.05, 270, 0.28, 0.2, 0.14, 'oak')),
  F('m14', 'loungeChair', 5.8, 0.6, 270, 0.8, 0.8, 0.78, BOUCLE),
  F('m15', 'rug', 5.65, 0.75, 0, 1, 0.75, 0.02, SHEEPSKIN),
  F('m16', 'lampRoundFloor', 6.1, 1.25, 0, 0.35, 0.35, 1.55, 'white'),
  FV('open', 'm17', 'curtains', 4.1, 0.12, 180, 2.6, 0.14, 2.45, 'linen'),
  Z(0.86, FV('roller', 'm18', 'blind', 2, 0.08, 180, 1.1, 0.06, 1.45, 'white')),
  Z(0.86, FV('roller', 'm19', 'blind', 6.32, 1.6, 270, 1.3, 0.06, 1.45, 'white')),
  FV('ficus', 'm20', 'pottedPlant', 0.95, 0.38, 0, 0.5, 0.5, 1.7, 'white'),
  FV('pampas', 'm21', 'floorVase', 2.45, 3.95, 0, 0.35, 0.35, 1.1, 'sand'),
  // bathroom (white square tiles): a tub under the end wall's window, a walk-in shower with a black frame, a double oak vanity with a
  // wide oak mirror, a wall-hung toilet, a white ladder towel rail, a linen basket, a blush mat, a snake plant
  F('b1', 'bath', 5.975, 5.45, 270, 1.7, 0.75, 0.58, 'white'),
  FV('rect', 'b2', 'walkIn', 4.1, 5, 180, 1.2, 0.9, 2, 'black'),
  FV('wall', 'b3', 'toilet', 3.2, 6.675, 0, 0.38, 0.55, 0.8, 'white'),
  FV('wall', 'b4', 'vanity', 4.55, 6.7, 0, 1.4, 0.5, 0.85, 'oak'),
  Z(1.15, FV('rect', 'b5', 'wallMirror', 4.55, 6.935, 0, 1.2, 0.03, 0.75, 'oak')),
  FV('ladder', 'b6', 'towelRail', 5.15, 4.6, 180, 0.5, 0.1, 0.9, 'white'),
  F('b7', 'laundryBasket', 2.85, 4.75, 0, 0.45, 0.35, 0.6, 'linen'),
  F('b8', 'rug', 4.55, 5.95, 0, 0.9, 0.5, 0.012, BLUSH),
  FV('snake', 'b9', 'pottedPlant', 5.95, 6.7, 0, 0.3, 0.3, 0.7, 'white'),
  // nursery (dusty pink): a white cot on the west wall under a botanical print with a humidifier beside it, a white changing dresser
  // with a shelf above, a white wardrobe; a dusty pink nursing armchair on a sheepskin with a floor lamp in the garden corner; white toy
  // storage under the end window with books on it, a round soft blue play mat with a pouf, blush curtains and white roller blinds, a fig
  F('c1', 'crib', 2.88, 9.7, 90, 1.26, 0.66, 0.95, 'white'),
  Z(1.3, FV('botanical', 'c2', 'picture', 2.565, 9.7, 90, 0.6, 0.03, 0.5, 'oak')),
  F('c3', 'changer', 5.65, 7.4, 180, 0.9, 0.5, 0.98, 'white'),
  Z(1.55, F('c4', 'wallShelf', 5.65, 7.26, 180, 0.8, 0.22, 0.03, 'oak')),
  Z(1.58, FV('books', 'c5', 'decor', 5.85, 7.26, 180, 0.26, 0.18, 0.18, 'white')),
  Z(1.58, FV('snake', 'c6', 'pottedPlant', 5.4, 7.26, 0, 0.25, 0.25, 0.3, 'white')),
  FV('hinged', 'c7', 'wardrobe', 4.05, 7.45, 180, 1.2, 0.6, 2, 'white'),
  F('c8', 'loungeChair', 5.85, 10.85, 270, 0.8, 0.8, 0.8, PINK),
  F('c9', 'rug', 5.65, 10.75, 0, 1, 0.75, 0.02, SHEEPSKIN),
  F('c10', 'lampRoundFloor', 5.2, 11.2, 0, 0.32, 0.32, 1.5, 'white'),
  FV('neutral', 'c11', 'toyStorage', 6.13, 9, 270, 1, 0.44, 0.56, 'white'),
  Z(0.56, FV('books', 'c12', 'decor', 6.13, 8.75, 270, 0.26, 0.18, 0.16, 'sand')),
  FV('round', 'c13', 'rug', 4.5, 9.6, 0, 1.6, 1.6, 0.012, BLUE_DEEP),
  F('c14', 'ottoman', 4.65, 10.2, 0, 0.45, 0.45, 0.38, PINK),
  F('c15', 'humidifier', 2.8, 8.75, 0, 0.25, 0.25, 0.35, 'white'),
  FV('ficus', 'c16', 'pottedPlant', 2.9, 11.1, 0, 0.5, 0.5, 1.5, 'white'),
  FV('open', 'c17', 'curtains', 4.4, 11.38, 0, 2, 0.14, 2.45, BLUSH),
  Z(0.86, FV('roller', 'c18', 'blind', 4.4, 11.42, 0, 1.5, 0.06, 1.45, 'white')),
  Z(0.86, FV('roller', 'c19', 'blind', 6.32, 9, 270, 1.3, 0.06, 1.45, 'white')),
  // office (a small box room over the garden): an oak desk under the window with a monitor and books, a soft blue desk chair on a light
  // gray rug, a white bookcase on the party wall, a low oak credenza with the printer under a print, a white roller blind, a snake plant
  F('o1', 'desk', 1.2, 11.1, 0, 1.4, 0.7, 0.75, 'oak'),
  FV('stand', 'o2', 'monitor', 1.2, 11.3, 0, 0.62, 0.2, 0.45, 'white'),
  Z(0.75, FV('books', 'o3', 'decor', 1.68, 11.2, 0, 0.28, 0.2, 0.12, 'sand')),
  F('o4', 'chairDesk', 1.2, 10.4, 180, 0.62, 0.62, 1.05, BLUE_DEEP),
  F('o5', 'shelf', 0.225, 9.6, 90, 1.4, 0.35, 2.2, 'white'),
  F('o6', 'sideboard', 2.15, 9.9, 270, 1, 0.4, 0.6, 'oak'),
  Z(0.6, F('o7', 'printer', 2.15, 10.15, 270, 0.42, 0.36, 0.25, 'white')),
  Z(0.6, FV('vase', 'o8', 'decor', 2.15, 9.65, 0, 0.14, 0.14, 0.32, 'white')),
  Z(1.3, FV('poster', 'o9', 'picture', 2.335, 9.9, 270, 0.5, 0.03, 0.7, 'oak')),
  F('o10', 'rug', 1.2, 10.1, 0, 1.6, 1.2, 0.012, 'grey'),
  Z(0.86, FV('roller', 'o11', 'blind', 1.2, 11.42, 0, 1.3, 0.06, 1.45, 'white')),
  FV('snake', 'o12', 'pottedPlant', 0.25, 11.2, 0, 0.35, 0.35, 0.8, 'white'),
  // landing: a balustrade of white spindles with an oak handrail along the stairwell's open side; an oak console with a vase under a print
  // by the passage, a linen runner, a fiddle-leaf fig at the top of the stairs
  FV('spindles', 'n1', 'balustrade', 1.02, 5.8, 270, 2.5, 0.05, 0.95, 'oak'),
  F('n2', 'console', 2.2, 6.5, 270, 1, 0.3, 0.8, 'oak'),
  Z(0.8, FV('vase', 'n3', 'decor', 2.2, 6.2, 0, 0.16, 0.16, 0.42, 'white')),
  Z(1.35, FV('art', 'n4', 'picture', 2.335, 6.5, 270, 0.7, 0.03, 0.5, 'oak')),
  F('n5', 'rug', 1.7, 5.8, 270, 2.4, 0.7, 0.012, 'linen'),
  FV('ficus', 'n6', 'pottedPlant', 0.3, 8.1, 0, 0.45, 0.45, 1.6, 'white'),
];

const UP_LIGHTS: DemoLight[] = [
  {id: 'landing_spots', name: 'Landing spots', room: 'landing', kind: 'ceiling'},
  {id: 'landing_wall', name: 'Stairwell wall lights', room: 'landing', kind: 'accent'},
  {id: 'landing_console', name: 'Console table lamp', room: 'landing', kind: 'accent', color: '#ffd9a0'},
  {id: 'bedroom_main', name: 'Bedroom pendant', room: 'bedroom', kind: 'ceiling'},
  {id: 'bedroom_bedside', name: 'Bedside lamps', room: 'bedroom', kind: 'accent', color: '#ffd9a0'},
  {id: 'bedroom_reading', name: 'Bedroom reading floor lamp', room: 'bedroom', kind: 'accent'},
  {id: 'bedroom_bed_strip', name: 'Under-bed strip', room: 'bedroom', kind: 'strip', color: '#ffb46b'},
  {id: 'bathroom_spots', name: 'Bathroom spots', room: 'bathroom', kind: 'ceiling'},
  {id: 'bathroom_mirror', name: 'Mirror light', room: 'bathroom', kind: 'accent'},
  {id: 'nursery_main', name: 'Nursery ceiling light', room: 'nursery', kind: 'ceiling'},
  {id: 'nursery_night', name: 'Nursery night light', room: 'nursery', kind: 'accent', color: '#ffb46b'},
  {id: 'nursery_floor', name: 'Nursing floor lamp', room: 'nursery', kind: 'accent', color: '#ffd9a0'},
  {id: 'office_main', name: 'Office ceiling light', room: 'office', kind: 'ceiling'},
  {id: 'office_desk', name: 'Desk lamp', room: 'office', kind: 'accent'},
];
// table lamps 42 cm over the top they stand on (a 55 cm nightstand: 0.97 m, a 75 cm desk: 1.17 m, the 80 cm console: 1.22 m; the
// night light is a small one on the 56 cm toy storage), floor lamps in their shades, the wall lights on the party wall over the
// staircase, the bathroom's light over the mirror, the strip under the bed's sides and foot
const UP_PLACED: DemoPlanLight[] = [
  {
    id: 'landing_spots',
    placed: true,
    room: 'landing',
    form: 'spots',
    h: 2.58,
    points: [
      [1.7, 5],
      [1.7, 6.5],
      [1.55, 7.75],
    ],
  },
  {
    id: 'landing_wall',
    placed: true,
    room: 'landing',
    form: 'wall',
    h: 1.9,
    points: [
      [0.08, 5.6],
      [0.08, 7.6],
    ],
  },
  {
    id: 'landing_console',
    placed: true,
    room: 'landing',
    form: 'lamp',
    opt: 'table',
    h: 1.22,
    points: [[2.2, 6.8]],
  },
  {
    id: 'bedroom_main',
    placed: true,
    room: 'bedroom',
    form: 'pendant',
    shade: 'dome',
    h: 2.05,
    points: [[4.1, 2.1]],
  },
  {
    id: 'bedroom_bedside',
    placed: true,
    room: 'bedroom',
    form: 'lamp',
    opt: 'table',
    h: 0.97,
    points: [
      [5.2, 4.14],
      [3, 4.14],
    ],
  },
  {
    id: 'bedroom_reading',
    placed: true,
    room: 'bedroom',
    form: 'lamp',
    opt: 'floor',
    h: 1.45,
    points: [[6.1, 1.25]],
  },
  {
    id: 'bedroom_bed_strip',
    placed: true,
    room: 'bedroom',
    form: 'strip',
    opt: 'bed',
    h: 0.08,
    segments: [
      [
        [4.98, 4.2],
        [4.98, 2.22],
      ],
      [
        [4.98, 2.22],
        [3.22, 2.22],
      ],
      [
        [3.22, 2.22],
        [3.22, 4.2],
      ],
    ],
  },
  {
    id: 'bathroom_spots',
    placed: true,
    room: 'bathroom',
    form: 'spots',
    h: 2.58,
    points: [
      [4.1, 5],
      [3.3, 5.9],
      [4.55, 6],
      [5.95, 5.45],
    ],
  },
  {id: 'bathroom_mirror', placed: true, room: 'bathroom', form: 'wall', h: 1.98, points: [[4.55, 6.92]]},
  {id: 'nursery_main', placed: true, room: 'nursery', points: [[4.5, 9.4]]},
  {
    id: 'nursery_night',
    placed: true,
    room: 'nursery',
    form: 'lamp',
    opt: 'table',
    h: 0.86,
    points: [[6.13, 9.3]],
  },
  {
    id: 'nursery_floor',
    placed: true,
    room: 'nursery',
    form: 'lamp',
    opt: 'floor',
    h: 1.4,
    points: [[5.2, 11.2]],
  },
  {id: 'office_main', placed: true, room: 'office', points: [[1.2, 9.9]]},
  {
    id: 'office_desk',
    placed: true,
    room: 'office',
    form: 'lamp',
    opt: 'table',
    h: 1.17,
    points: [[0.65, 11.25]],
  },
];

export default async function (): Promise<DemoHomeSource> {
  const HA: DemoHaData = {
    areas: Object.fromEntries([...ROOMS, ...UP_ROOMS].map(r => [r.id, r.short])),
    lights: [...LIGHTS, ...UP_LIGHTS].map(haLight),
  };
  // Sensors: underfloor heating thermostats (temperature, humidity) in the living room, the kitchen and the bathroom; climate sensors
  // in the hall, the guest WC, the utility room and on the landing; air monitors with CO2 in the bedroom, the nursery (with noise and
  // light, the baby monitor's) and the office; the heat pump's hot water and outdoor unit are “not room air”, so is the fridge; the
  // smart meter, the heat pump's energy, the appliances' plugs; a few diagnostic ones
  const S = sensorKit();
  const add = S.add;
  add('living', 'living_thermostat', 'Living room thermostat Temperature', 'temperature', '°C', 21.4);
  add('living', 'living_thermostat', 'Living room thermostat Humidity', 'humidity', '%', 44);
  add('kitchen', 'kitchen_thermostat', 'Kitchen thermostat Temperature', 'temperature', '°C', 21.8);
  add('kitchen', 'kitchen_thermostat', 'Kitchen thermostat Humidity', 'humidity', '%', 49);
  add('hall', 'hall_sensor', 'Hallway sensor Temperature', 'temperature', '°C', 19.6);
  add('hall', 'hall_sensor', 'Hallway sensor Humidity', 'humidity', '%', 45);
  add('wc', 'wc_sensor', 'Guest WC sensor Temperature', 'temperature', '°C', 20.2);
  add('wc', 'wc_sensor', 'Guest WC sensor Humidity', 'humidity', '%', 53);
  add('utility', 'utility_sensor', 'Utility room sensor Temperature', 'temperature', '°C', 19.1);
  add('utility', 'utility_sensor', 'Utility room sensor Humidity', 'humidity', '%', 58);
  add('landing', 'landing_sensor', 'Landing sensor Temperature', 'temperature', '°C', 20.7);
  add('landing', 'landing_sensor', 'Landing sensor Humidity', 'humidity', '%', 43);
  add('bedroom', 'bedroom_air', 'Bedroom air monitor Temperature', 'temperature', '°C', 18.9);
  add('bedroom', 'bedroom_air', 'Bedroom air monitor Humidity', 'humidity', '%', 47);
  add('bedroom', 'bedroom_air', 'Bedroom air monitor CO2', 'carbon_dioxide', 'ppm', 1080);
  add('nursery', 'nursery_air', 'Nursery monitor Temperature', 'temperature', '°C', 20.4);
  add('nursery', 'nursery_air', 'Nursery monitor Humidity', 'humidity', '%', 51);
  add('nursery', 'nursery_air', 'Nursery monitor CO2', 'carbon_dioxide', 'ppm', 760);
  add('nursery', 'nursery_air', 'Nursery monitor Noise', 'sound_pressure', 'dB', 31);
  add('nursery', 'nursery_air', 'Nursery monitor Light', 'illuminance', 'lx', 4);
  add('office', 'office_air', 'Office air monitor Temperature', 'temperature', '°C', 21.9);
  add('office', 'office_air', 'Office air monitor Humidity', 'humidity', '%', 41);
  add('office', 'office_air', 'Office air monitor CO2', 'carbon_dioxide', 'ppm', 1320);
  add('office', 'office_air', 'Office air monitor VOC', 'volatile_organic_compounds_parts', 'ppb', 210);
  add('bathroom', 'bathroom_thermostat', 'Bathroom thermostat Temperature', 'temperature', '°C', 23.1);
  add('bathroom', 'bathroom_thermostat', 'Bathroom thermostat Humidity', 'humidity', '%', 62);
  add('kitchen', 'fridge', 'Fridge Temperature', 'temperature', '°C', 4.2);
  add('utility', 'heat_pump_water', 'Heat pump Hot water temperature', 'temperature', '°C', 49.5);
  add('utility', 'heat_pump_outdoor', 'Heat pump Outdoor unit temperature', 'temperature', '°C', 4.6);
  add('utility', 'heat_pump', 'Heat pump Power', 'power', 'W', 1180);
  add('utility', 'heat_pump', 'Heat pump Energy', 'energy', 'kWh', 11842.6, {daily: 14.2, shape: 'home'});
  add(null, 'outdoor', 'Outdoor sensor Temperature', 'temperature', '°C', 5.4);
  add(null, 'outdoor', 'Outdoor sensor Humidity', 'humidity', '%', 86);
  add('utility', 'smart_meter', 'Smart meter Energy', 'energy', 'kWh', 24518.3, {daily: 21.6, shape: 'home'});
  add('utility', 'smart_meter', 'Smart meter Power', 'power', 'W', 1620);
  add('utility', 'washer', 'Washing machine Energy', 'energy', 'kWh', 642.1, {daily: 0.9, shape: 'day'});
  add('utility', 'washer', 'Washing machine Power', 'power', 'W', 0);
  add('kitchen', 'dishwasher', 'Dishwasher Energy', 'energy', 'kWh', 571.8, {daily: 1, shape: 'evening'});
  add('living', 'tv', 'TV Energy', 'energy', 'kWh', 296.4, {daily: 0.4, shape: 'evening'});
  add('office', 'office_plug', 'Office desk plug Energy', 'energy', 'kWh', 418.9, {daily: 1.2, shape: 'day'});
  add('office', 'office_plug', 'Office desk plug Power', 'power', 'W', 86);
  add('bedroom', 'bedroom_air', 'Bedroom air monitor Battery', 'battery', '%', 72, {cat: 'diagnostic'});
  add('nursery', 'nursery_air', 'Nursery monitor Battery', 'battery', '%', 64, {cat: 'diagnostic'});
  add('hall', 'hall_sensor', 'Hallway sensor Battery', 'battery', '%', 88, {cat: 'diagnostic'});
  add('utility', 'router', 'Router CPU temperature', 'temperature', '°C', 52, {cat: 'diagnostic'});
  Object.assign(HA, {sensors: S.sensors, states: S.states});
  // Devices: the heat pump's underfloor heating downstairs and in the bathroom (thermostats: heating only), air-to-air heat pumps (air
  // conditioners) in the bedroom and the office; roller blinds and curtains on the windows; contacts on the front and garden doors and
  // on some windows; a video doorbell and the nursery's baby monitor; leak sensors under the sinks, by the washing machine and the
  // toilets, the water main; a robot vacuum
  const K = deviceKit();
  K.thermostat('living_heating', 'Living room heating', 'living', 21.5, 21.4);
  K.thermostat('kitchen_heating', 'Kitchen heating', 'kitchen', 21, 21.8);
  K.thermostat('hall_heating', 'Hallway heating', 'hall', 19.5, 19.6);
  K.thermostat('bathroom_heating', 'Bathroom floor heating', 'bathroom', 23, 23.1);
  K.thermostat('nursery_heating', 'Nursery heating', 'nursery', 20.5, 20.4);
  K.ac('bedroom_ac', 'Bedroom AC', 'bedroom', 'off', 19, 18.9);
  K.ac('office_ac', 'Office AC', 'office', 'heat', 22, 21.9);
  K.cover('living_curtains', 'Living room curtains', 'living', 'curtain', 100);
  K.cover('living_blind', 'Living room roller blind', 'living', 'blind', 100);
  K.cover('kitchen_blind', 'Kitchen roller blind', 'kitchen', 'blind', 100);
  K.cover('dining_blind', 'Dining roller blind', 'kitchen', 'blind', 100);
  K.cover('garden_door_curtains', 'Garden door curtains', 'kitchen', 'curtain', 100);
  K.cover('bedroom_curtains', 'Bedroom curtains', 'bedroom', 'curtain', 100);
  K.cover('bedroom_blind', 'Bedroom roller blind', 'bedroom', 'blind', 100);
  K.cover('bedroom_side_blind', 'Bedroom side roller blind', 'bedroom', 'blind', 100);
  K.cover('nursery_blind', 'Nursery blackout blind', 'nursery', 'blind', 100);
  K.cover('nursery_side_blind', 'Nursery side roller blind', 'nursery', 'blind', 100);
  K.cover('nursery_curtains', 'Nursery curtains', 'nursery', 'curtain', 100);
  K.cover('office_blind', 'Office roller blind', 'office', 'blind', 70);
  K.contact('front_door', 'Front door', 'hall', 'door', false);
  K.contact('garden_door', 'Garden door', 'kitchen', 'door', false);
  K.contact('utility_window', 'Utility room window', 'utility', 'window', true);
  K.contact('bathroom_window', 'Bathroom window', 'bathroom', 'window', true);
  K.contact('office_window', 'Office window', 'office', 'window', false);
  K.camera('doorbell', 'Video doorbell', 'hall');
  K.camera('baby_monitor', 'Baby monitor', 'nursery');
  K.leak('leak_sink', 'Leak under the sink', 'kitchen', 91);
  K.leak('leak_washer', 'Washing machine leak', 'utility', 78);
  K.leak('leak_bathroom', 'Bathroom leak', 'bathroom', 85);
  K.leak('leak_wc', 'Guest WC leak', 'wc', 96);
  K.valve('water_main', 'Water main valve', 'utility');
  K.vacuum('robot', 'Robot vacuum', 'utility');
  K.favorites([
    ['scene.morning', 'Morning', 'kitchen', '2026-11-07T06:45:00Z'],
    ['scene.dinner', 'Dinner', 'kitchen', '2026-11-07T18:15:00Z'],
    ['scene.fireside', 'Fireside evening', 'living', '2026-11-07T20:00:00Z'],
    ['scene.lullaby', 'Lullaby', 'nursery', '2026-11-07T19:10:00Z'],
    ['script.all_blinds_down', 'All blinds down', null, 'off'],
    ['switch.towel_warmer', 'Towel warmer', 'bathroom', 'on'],
    ['input_boolean.away', 'Away mode', null, 'off'],
    ['lock.front_door', 'Front door lock', 'hall', 'locked'],
  ]);
  Object.assign(HA, {devices: K.devices, entities: K.entities, extra: K.extra});
  HA.stats = stats(
    ['sensor.smart_meter_energy'],
    ['heat_pump', 'washer', 'dishwasher', 'tv', 'office_plug'],
    {
      'camera.baby_monitor': {hours: 0.5, drops: 3},
      'climate.office_ac': {hours: 2, drops: 2},
    },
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
