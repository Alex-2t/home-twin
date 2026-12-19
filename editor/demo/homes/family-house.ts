// Example home: a modern family house, a made-up contemporary two-storey detached house of 10.8 × 9 m; both its floors are
// drawn (D-145) and the upper floor covers the whole ground floor. Garden to the south, street to the north.
// Ground floor, about 90 m² indoors: the entrance hall in the middle of the street side with the straight oak staircase along its
// west wall, a built-in wardrobe and the guest WC; the home office to the west; the utility room with its pantry corner and a side
// door to the east; the whole garden side is open from wall to wall: the living room in the west and the kitchen with its dining
// table in the east (two rooms, two HA areas, no wall between them at x = 4.65), each with a big sliding door to the garden.
// Upper floor, about 88 m² indoors: the staircase comes up into a landing with a reading nook at the street window; the primary
// bedroom with its walk-in wardrobe and en-suite takes the west side, Mia's room the middle of the garden side, Leo's room the
// south-east corner and the family bathroom (a bath and a walk-in shower) the north-east.
// Design concept (made up, nobody's house): light oak, warm white and black steel. Warm white limewash walls and oak floors through the
// house, fluted oak behind the TV and a graphite fireplace, white handle-less kitchen fronts with oak tall units, a sage island and white
// quartz, black steel accents (pendants, the hood, chair frames, frames and handrails), terracotta and sage as the colours: a terracotta
// plaster wall behind the dining sideboard, a sage headboard wall, sage zellige in the WC and the en-suite shower, terracotta zellige
// behind the family bath. Mia's room is blush and white with oak, Leo's room navy and sage with oak.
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

// The home's own finish (kit.ts: STYLES has the shape): warm white limewash, oak floors, fluted oak behind the TV, a sage headboard
// wall, white zellige behind the kitchen, warm porcelain in the bathrooms and the hall
const STYLE: Style = {
  wall: {
    living: {k: 'plasterLime', tint: '#d8d2c8'},
    bed: {k: 'plasterLime', tint: '#d2cbc0'},
    kitchen: {k: 'plasterLime', tint: '#d8d2c8'},
    hall: {k: 'plasterLime', tint: '#cfc8bc'},
    kids: '#ccd1c6',
    office: {k: 'plasterLime', tint: '#cdc6ba'},
  },
  bed: {k: 'paintSage', tint: '#8e9985'},
  media: {k: 'flutedOak'},
  sofa: {k: 'plaster', tint: '#ad6f55'},
  splash: {k: 'zelligeWhite'},
  bath: {k: 'tileStone', tint: '#d6d0c6'},
  office: {k: 'paintSage', tint: '#8e9985'},
  floor: {
    living: 'wood',
    bed: 'wood',
    kids: 'wood',
    hall: 'stone',
    office: 'wood',
    kitchen: 'wood',
    bath: 'stone',
  },
};
const TERRACOTTA = '#ad6f55';
const SAGE = '#93a08a';
const CLAY = '#c4947c'; // a lighter terracotta for glazed tiles: the plaster tone reads as brick on zellige

// The garden side is open from wall to wall: the living room and the kitchen with its dining table are two rooms (two HA areas)
// that meet at x = 4.65 with no wall between them (room.wt 0 on that edge); the floor runs on.
const ROOMS: DemoRoom[] = [
  {
    id: 'living',
    short: 'Living room',
    polygon: [
      [0, 0],
      [4.65, 0],
      [4.65, 4.9],
      [0, 4.9],
    ],
  },
  {
    id: 'kitchen',
    short: 'Kitchen',
    polygon: [
      [4.65, 0],
      [10.8, 0],
      [10.8, 4.9],
      [4.65, 4.9],
    ],
  },
  {
    id: 'office',
    short: 'Home office',
    polygon: [
      [0, 5],
      [4.05, 5],
      [4.05, 9],
      [0, 9],
    ],
  },
  {
    id: 'hall',
    short: 'Entrance hall',
    polygon: [
      [4.15, 5],
      [7.4, 5],
      [7.4, 9],
      [4.15, 9],
    ],
  },
  {
    id: 'wc',
    short: 'Guest WC',
    polygon: [
      [7.5, 7.4],
      [9, 7.4],
      [9, 9],
      [7.5, 9],
    ],
  },
  {
    id: 'utility',
    short: 'Utility room',
    polygon: [
      [7.5, 5],
      [10.8, 5],
      [10.8, 9],
      [9.1, 9],
      [9.1, 7.3],
      [7.5, 7.3],
    ],
  },
];
// Finishes on top of the home's style: no wall between the living room and the kitchen; the kitchen's north wall (edge 2, behind
// the dining sideboard and the oak tall units) terracotta plaster, not the kitchen's zellige; the WC in sage zellige; the utility
// room tiled to 1.2 m
type RoomFinishOpen = RoomFinish & Pick<Room, 'wt'>;
const FINISH: Partial<Record<string, RoomFinishOpen>> = {
  living: {wt: [null, 0, null, null]},
  kitchen: {wt: [null, null, null, 0], wf: [null, null, {k: 'plaster', tint: TERRACOTTA}, null]},
  wc: {wall: 'zellige', wallTint: SAGE, floor: 'tileSmall'},
  utility: {wall: 'tilePanel', floor: 'stone'},
};

const OPENINGS: LooseOpening[] = [
  door([5.55, 9], [6.55, 9], 2.3), // front door
  win([4.5, 9], [5.3, 9], 0.9, 2.3), // hall, at the foot of the stairs
  {...door([5.35, 4.95], [6.45, 4.95], 2.3), leaf: false}, // hall ↔ kitchen, an opening
  door([4.09, 8.1], [4.09, 8.9]), // hall ↔ office
  door([7.46, 7.7], [7.46, 8.4]), // hall ↔ guest WC
  win([7.95, 9], [8.45, 9], 1.5, 2.1), // guest WC
  door([8, 4.96], [8.8, 4.96]), // kitchen ↔ utility room
  door([10.8, 6], [10.8, 6.9]), // utility room, the side entrance
  win([9.2, 9], [9.8, 9], 1.2, 2.1), // utility room, over the sink
  win([0, 6.3], [0, 7.7], 0.8, 2.3), // office
  win([1.3, 9], [2.7, 9], 0.8, 2.3),
  {...door([0.7, 0], [3.7, 0], 2.4), glass: true}, // living room, the sliding garden door
  {...door([5, 0], [7.4, 0], 2.4), glass: true}, // kitchen, the sliding patio door by the dining table
  win([8.3, 0], [9.9, 0], 0.9, 2.3), // kitchen
];

const FURNITURE: FurnitureItem[] = [
  // living room: the fluted oak media wall — a graphite fireplace with the TV over it between two oak bookcases styled with books,
  // vases and candles; a linen corner sofa facing it on a sand rug with an oak coffee table; a black shell lounge chair with its
  // footstool and a reading lamp in the north-west corner, a black side table with a lamp at the sofa's end, the robot vacuum's dock,
  // a fiddle-leaf fig between the two garden doors, linen curtains
  F('l1', 'fireplace', 0.225, 2.45, 90, 1.6, 0.35, 1, 'graphite'),
  Z(1.3, F('l2', 'tv', 0.08, 2.45, 90, 1.45, 0.06, 0.84)),
  Z(1, FV('candles', 'l3', 'decor', 0.22, 1.85, 90, 0.3, 0.14, 0.2, 'white')),
  Z(1, FV('vase', 'l4', 'decor', 0.22, 3.05, 0, 0.16, 0.16, 0.42, 'black')),
  FV('styled', 'l5', 'shelf', 0.225, 0.95, 90, 1, 0.35, 2.2, 'oak'),
  FV('styled', 'l6', 'shelf', 0.225, 3.95, 90, 1, 0.35, 2.2, 'oak'),
  F('l7', 'sofaCorner', 3.35, 2.45, 270, 3, 2, 0.82, 'linen'),
  F('l8', 'rug', 1.85, 2.45, 90, 2.8, 2.6, 0.012, 'sand'),
  FV('rect', 'l9', 'tableCoffee', 1.4, 2.45, 90, 1.2, 0.7, 0.36, 'oak'),
  Z(0.36, FV('books', 'l10', 'decor', 1.4, 2.1, 90, 0.3, 0.22, 0.12, 'terracotta')),
  Z(0.36, FV('bowl', 'l11', 'decor', 1.4, 2.75, 0, 0.3, 0.3, 0.12, 'black')),
  FV('chair', 'l12', 'shellLounge', 1.4, 4.4, 0, 0.84, 0.85, 0.84, 'black'),
  FV('footstool', 'l13', 'shellLounge', 1.4, 3.45, 0, 0.66, 0.55, 0.43, 'black'),
  F('l14', 'lampRoundFloor', 0.65, 4.55, 0, 0.36, 0.36, 1.6, 'graphite'),
  FV('round', 'l15', 'sideTable', 2.9, 0.62, 0, 0.45, 0.45, 0.55, 'black'),
  F('l16', 'robotVacuum', 2.2, 4.59, 0, 0.38, 0.52, 0.12, 'black'),
  FV('open', 'l17', 'curtains', 2.2, 0.12, 180, 3.6, 0.14, 2.5, 'linen'),
  FV('ficus', 'l18', 'pottedPlant', 4.3, 0.45, 0, 0.6, 0.6, 1.8, 'terracotta'),
  // kitchen, dining side: an oak table for eight with black chairs on a linen rug, hydrangeas and candles on it, two glass globes over it; an
  // oak sideboard on the terracotta wall with a table lamp, books, a vase and a picture leaning on it; linen curtains
  FV('long', 'd1', 'tableExt', 6.15, 2.25, 90, 2, 1, 0.75, 'oak'),
  ...[1.6, 2.25, 2.9].flatMap((y, i) => [
    F('d' + (2 + i), 'chairCushion', 5.49, y, 90, 0.45, 0.52, 0.84, 'black'),
    F('d' + (5 + i), 'chairCushion', 6.81, y, 270, 0.45, 0.52, 0.84, 'black'),
  ]),
  F('d8', 'chairCushion', 6.15, 1.09, 180, 0.45, 0.52, 0.84, 'black'),
  F('d9', 'chairCushion', 6.15, 3.41, 0, 0.45, 0.52, 0.84, 'black'),
  F('d10', 'rug', 6.15, 2.25, 90, 3, 2.4, 0.012, 'linen'),
  Z(0.75, FV('flowers', 'd11', 'pottedPlant', 6.15, 2.45, 0, 0.34, 0.34, 0.4, 'white')),
  Z(0.75, FV('candles', 'd12', 'decor', 6.15, 1.85, 90, 0.32, 0.14, 0.22, 'black')),
  F('d13', 'sideboard', 7.225, 4.625, 0, 1.25, 0.45, 0.75, 'oak'),
  Z(0.75, FV('art', 'd14', 'picture', 7.1, 4.8, 0, 0.9, 0.03, 0.65, 'black')),
  Z(0.75, FV('books', 'd15', 'decor', 7.25, 4.6, 0, 0.3, 0.22, 0.16, 'sand')),
  Z(0.75, FV('vase', 'd16', 'decor', 7.65, 4.6, 0, 0.16, 0.16, 0.45, 'white')),
  FV('open', 'd17', 'curtains', 6.2, 0.12, 180, 2.9, 0.14, 2.5, 'linen'),
  // kitchen, cooking side: white handle-less fronts along the east wall under white zellige — the cooktop under a black hood, the dishwasher,
  // white wall cabinets, the coffee machine; three oak tall units on the north wall (the fridge, the ovens); a sage island with the
  // sink, a bowl of lemons and eucalyptus, three oak bar stools; a snake plant in the corner
  F('k1', 'kitchenBase', 10.45, 0.75, 270, 0.6, 0.6, 0.9, 'white'),
  F('k2', 'kitchenBase', 10.45, 1.35, 270, 0.6, 0.6, 0.9, 'white'),
  FV('oven', 'k3', 'kitchenHob', 10.45, 2.05, 270, 0.8, 0.6, 0.9, 'white'),
  F('k4', 'kitchenBase', 10.45, 2.75, 270, 0.6, 0.6, 0.9, 'white'),
  F('k5', 'dishwasher', 10.45, 3.35, 270, 0.6, 0.6, 0.9, 'white'),
  F('k6', 'kitchenBase', 10.45, 3.95, 270, 0.6, 0.6, 0.9, 'white'),
  FV('slant', 'k7', 'hood', 10.5, 2.05, 270, 0.8, 0.5, 0.9, 'black'),
  Z(1.45, F('k8', 'kitchenWall', 10.575, 1.05, 270, 1.2, 0.35, 0.7, 'white')),
  Z(1.45, F('k9', 'kitchenWall', 10.575, 3.35, 270, 1.8, 0.35, 0.7, 'white')),
  Z(0.9, F('k10', 'coffee', 10.5, 3.95, 270, 0.25, 0.4, 0.38, 'black')),
  Z(0.9, FV('dish', 'k11', 'decor', 10.5, 2.75, 0, 0.26, 0.26, 0.06, 'oak')),
  FV('doors', 'k12', 'kitchenTall', 10.45, 4.55, 0, 0.6, 0.6, 2.3, 'oak'),
  FV('oven', 'k13', 'kitchenTall', 9.85, 4.55, 0, 0.6, 0.6, 2.3, 'oak'),
  FV('doors', 'k14', 'kitchenTall', 9.25, 4.55, 0, 0.6, 0.6, 2.3, 'oak'),
  FV('sink', 'k15', 'kitchenIsland', 8.6, 2.25, 270, 2.2, 1, 0.92, 'sage'),
  ...[1.6, 2.25, 2.9].map((y, i) => F('k' + (16 + i), 'barStool', 7.85, y, 90, 0.42, 0.42, 0.9, 'oak')),
  Z(0.92, FV('bowl', 'k19', 'decor', 8.75, 1.6, 0, 0.32, 0.32, 0.14, 'white')),
  Z(0.92, FV('eucalyptus', 'k20', 'floorVase', 8.75, 2.95, 0, 0.3, 0.3, 0.55, 'white')),
  FV('snake', 'k21', 'pottedPlant', 10.5, 0.24, 0, 0.32, 0.32, 0.8, 'white'),
  // entrance hall: the oak staircase along the west wall, an oak bench under an oak coat rack with a shelf on the east wall (low, so
  // the readings on the north wall by the kitchen opening are seen past it), an oak shoe cabinet by the front door with a vase and
  // keys under a round black mirror, a sand runner, a snake plant
  FV('solid', 'st1', 'stairs', 4.7, 6.55, 180, 1, 3, 2.82, 'oak'),
  F('h1', 'bench', 7.15, 6.6, 270, 1.4, 0.4, 0.45, 'oak'),
  Z(1.6, FV('shelf', 'h8', 'coatHooks', 7.225, 6.6, 270, 1.4, 0.25, 0.35, 'oak')),
  F('h2', 'shoeCabinet', 6.975, 8.8, 0, 0.7, 0.3, 0.95, 'oak'),
  Z(1.25, FV('round', 'h3', 'wallMirror', 6.975, 8.935, 0, 0.6, 0.03, 0.6, 'black')),
  Z(0.95, FV('vase', 'h4', 'decor', 7.2, 8.8, 0, 0.14, 0.14, 0.4, 'terracotta')),
  Z(0.95, FV('dish', 'h5', 'decor', 6.8, 8.8, 0, 0.22, 0.22, 0.05, 'black')),
  F('h6', 'rug', 5.97, 6.6, 90, 2.6, 0.9, 0.012, 'sand'),
  FV('snake', 'h7', 'pottedPlant', 5.37, 8.75, 0, 0.3, 0.3, 0.75, 'terracotta'),
  // guest WC (sage zellige): a wall-hung toilet, a small basin with a round oak mirror, a black towel ring, a snake plant
  FV('wall', 'w1', 'toilet', 8.675, 8.4, 270, 0.38, 0.55, 0.8, 'white'),
  FV('wall', 'w2', 'basin', 8.5, 7.625, 180, 0.45, 0.35, 0.85),
  Z(1.2, FV('round', 'w3', 'wallMirror', 8.5, 7.465, 180, 0.45, 0.03, 0.45, 'oak')),
  Z(0.95, F('w4', 'towelRail', 8.9, 7.75, 270, 0.4, 0.08, 0.45, 'black')),
  FV('snake', 'w5', 'pottedPlant', 7.75, 8.75, 0, 0.3, 0.3, 0.7, 'white'),
  // home office (sage behind the desk): an oak desk at the west window with a monitor, a desk lamp and books, a black chair, a round
  // sand rug; an oak bookcase along the south wall, a terracotta sofa bed for guests on the east wall with a picture over it and a floor
  // lamp; an oak credenza under the street window with the printer and a vase; a fiddle-leaf fig
  F('o1', 'desk', 0.4, 7, 90, 1.6, 0.7, 0.75, 'oak'),
  FV('stand', 'o2', 'monitor', 0.22, 7, 90, 0.62, 0.2, 0.45),
  F('o3', 'chairDesk', 1.05, 7, 270, 0.62, 0.62, 1.05, 'black'),
  Z(0.75, FV('books', 'o4', 'decor', 0.3, 6.45, 90, 0.3, 0.22, 0.14, 'sand')),
  FV('round', 'o5', 'rug', 1.75, 7, 0, 1.8, 1.8, 0.012, 'sand'),
  FV('books', 'o6', 'shelf', 1.5, 5.225, 180, 2.6, 0.35, 2.2, 'oak'),
  F('o7', 'sofaBed', 3.55, 6.6, 270, 1.8, 0.9, 0.85, 'terracotta'),
  Z(1.3, FV('art', 'o8', 'picture', 3.985, 6.6, 270, 1, 0.03, 0.6, 'oak')),
  F('o9', 'lampRoundFloor', 3.7, 7.85, 0, 0.34, 0.34, 1.55, 'linen'),
  F('o10', 'sideboard', 2, 8.725, 0, 1.4, 0.45, 0.7, 'oak'),
  Z(0.7, F('o11', 'printer', 1.6, 8.72, 0, 0.42, 0.36, 0.25, 'black')),
  Z(0.7, FV('vase', 'o12', 'decor', 2.45, 8.72, 0, 0.16, 0.16, 0.4, 'terracotta')),
  FV('ficus', 'o13', 'pottedPlant', 0.4, 8.55, 0, 0.55, 0.55, 1.7, 'white'),
  // utility room: the pantry corner — white shelving with boxes along the west wall and over the WC wall; the heat pump's hot water
  // cylinder, the electrical panel and a tall utility cabinet on the south wall; the washing machine and the dryer on the east wall
  // under an oak shelf, a sage utility sink under the window, the network cabinet by the side door, a laundry basket, the folded
  // ironing board
  FV('boxes', 'u1', 'shelf', 7.725, 6.15, 90, 2, 0.35, 2.1, 'white'),
  FV('boxes', 'u2', 'shelf', 8.55, 7.075, 180, 1, 0.35, 2.1, 'white'),
  F('u3', 'utilityCabinet', 9.1, 5.35, 180, 0.5, 0.6, 2.1, 'white'),
  Z(1.2, F('u4', 'elPanel', 9.65, 5.11, 180, 0.5, 0.12, 0.7, 'white')),
  custom('u5', 'Hot water cylinder', 10.4, 5.4, 0, 0.6, 0.6, 1.9, 'white', {v: 'cyl'}),
  F('u6', 'dryer', 10.45, 7.8, 270, 0.6, 0.6, 0.85, 'white'),
  F('u7', 'washer', 10.475, 8.4, 270, 0.6, 0.55, 0.85, 'white'),
  Z(1.4, F('u8', 'wallShelf', 10.61, 8.1, 270, 1.2, 0.28, 0.03, 'oak')),
  FV('one', 'u9', 'kitchenSink', 9.45, 8.65, 0, 0.6, 0.6, 0.9, 'sage'),
  {...F('u10', 'netRack', 10.525, 7.2, 270, 0.55, 0.45, 0.5, 'black'), v: 'wall', z: 1.5},
  F('u11', 'laundryBasket', 9.6, 7.6, 0, 0.45, 0.35, 0.6, 'linen'),
  FV('folded', 'u12', 'ironingBoard', 9.19, 7.7, 90, 0.38, 0.08, 1.35, 'grey'),
];

worktop(FURNITURE, 'white'); // the kitchen's worktop: white quartz

const LIGHTS: DemoLight[] = [
  {id: 'hall_spots', name: 'Hall spots', room: 'hall', kind: 'ceiling'},
  {id: 'hall_stairs', name: 'Stair LED strip', room: 'hall', kind: 'strip'},
  {id: 'entrance', name: 'Entrance light', room: null, kind: 'accent', h: 2},
  {id: 'garden', name: 'Garden lights', room: null, kind: 'accent', h: 0.5},
  {id: 'living_spots', name: 'Living room spots', room: 'living', kind: 'ceiling'},
  {id: 'living_cove', name: 'Ceiling cove light', room: 'living', kind: 'cove'},
  {id: 'living_tv', name: 'TV backlight', room: 'living', kind: 'strip', h: 1.72},
  {id: 'living_reading', name: 'Reading floor lamp', room: 'living', kind: 'accent'},
  {id: 'living_side', name: 'Sofa table lamp', room: 'living', kind: 'accent', color: '#ffd9a0'},
  {id: 'kitchen_spots', name: 'Kitchen spots', room: 'kitchen', kind: 'ceiling'},
  {id: 'kitchen_island', name: 'Island pendants', room: 'kitchen', kind: 'ceiling', color: '#ffc773'},
  {id: 'kitchen_worktop', name: 'Worktop strip', room: 'kitchen', kind: 'strip'},
  {id: 'kitchen_plinth', name: 'Plinth strip', room: 'kitchen', kind: 'strip'},
  {id: 'dining_pendants', name: 'Dining pendants', room: 'kitchen', kind: 'ceiling', color: '#ffc773'},
  {id: 'dining_lamp', name: 'Sideboard table lamp', room: 'kitchen', kind: 'accent', color: '#ffd9a0'},
  {id: 'office_main', name: 'Office ceiling light', room: 'office', kind: 'ceiling'},
  {id: 'office_desk', name: 'Desk lamp', room: 'office', kind: 'accent'},
  {id: 'office_floor', name: 'Office floor lamp', room: 'office', kind: 'accent'},
  {id: 'wc_main', name: 'Guest WC light', room: 'wc', kind: 'ceiling'},
  {id: 'wc_mirror', name: 'WC mirror light', room: 'wc', kind: 'accent'},
  {id: 'utility_main', name: 'Utility room light', room: 'utility', kind: 'ceiling'},
];
// every lamp with an area is placed; the entrance and garden lights have none. Table lamps stand 42 cm above the top they stand on
// (a 75 cm sideboard or desk: 1.17 m, a 55 cm side table: 0.97 m), floor lamps sit in their shades; the stair strip runs along the
// foot of the steps' open side, the worktop strip under the wall cabinets, the plinth strip along the toe kicks, the cove over the media
// wall, the backlight behind the TV; black metal shades over the island, glass globes over the dining table
const PLACED: DemoPlanLight[] = [
  {
    id: 'hall_spots',
    placed: true,
    room: 'hall',
    form: 'spots',
    h: 2.58,
    points: [
      [5.98, 5.6],
      [5.98, 6.9],
      [5.98, 8.2],
    ],
  },
  {
    id: 'hall_stairs',
    placed: true,
    room: 'hall',
    h: 0.1,
    segments: [
      [
        [5.25, 5.1],
        [5.25, 8],
      ],
    ],
  },
  {
    id: 'living_spots',
    placed: true,
    room: 'living',
    form: 'spots',
    h: 2.58,
    points: [
      [1.2, 1.05],
      [1.2, 2.45],
      [1.2, 3.85],
      [3.3, 1.05],
      [3.3, 2.45],
      [3.3, 3.85],
    ],
  },
  {
    id: 'living_cove',
    placed: true,
    room: 'living',
    segments: [
      [
        [0.15, 0.3],
        [0.15, 4.6],
      ],
    ],
  },
  {
    id: 'living_tv',
    placed: true,
    room: 'living',
    h: 1.72,
    segments: [
      [
        [0.12, 1.85],
        [0.12, 3.05],
      ],
    ],
  },
  {
    id: 'living_reading',
    placed: true,
    room: 'living',
    form: 'lamp',
    opt: 'floor',
    h: 1.5,
    points: [[0.65, 4.55]],
  },
  {
    id: 'living_side',
    placed: true,
    room: 'living',
    form: 'lamp',
    opt: 'table',
    h: 0.97,
    points: [[2.9, 0.62]],
  },
  {
    id: 'kitchen_spots',
    placed: true,
    room: 'kitchen',
    form: 'spots',
    h: 2.58,
    points: [
      [9.75, 0.9],
      [9.75, 2.05],
      [9.75, 3.2],
      [9.25, 3.95],
      [10.3, 3.95],
    ],
  },
  {
    id: 'kitchen_island',
    placed: true,
    room: 'kitchen',
    form: 'pendant',
    shade: 'metal',
    h: 1.75,
    points: [
      [8.6, 1.55],
      [8.6, 2.25],
      [8.6, 2.95],
    ],
  },
  {
    id: 'kitchen_worktop',
    placed: true,
    room: 'kitchen',
    segments: [
      [
        [10.46, 0.47],
        [10.46, 1.63],
      ],
      [
        [10.46, 2.47],
        [10.46, 4.23],
      ],
    ],
  },
  {
    id: 'kitchen_plinth',
    placed: true,
    room: 'kitchen',
    form: 'strip',
    opt: 'plinth',
    h: 0.04,
    segments: [
      [
        [10.23, 0.47],
        [10.23, 4.23],
      ],
      [
        [8.97, 4.33],
        [10.73, 4.33],
      ],
    ],
  },
  {
    id: 'dining_pendants',
    placed: true,
    room: 'kitchen',
    form: 'pendant',
    shade: 'globe',
    h: 1.65,
    points: [
      [6.15, 1.7],
      [6.15, 2.8],
    ],
  },
  {
    id: 'dining_lamp',
    placed: true,
    room: 'kitchen',
    form: 'lamp',
    opt: 'table',
    h: 1.17,
    points: [[6.85, 4.6]],
  },
  {id: 'office_main', placed: true, room: 'office', points: [[2, 7]]},
  {
    id: 'office_desk',
    placed: true,
    room: 'office',
    form: 'lamp',
    opt: 'table',
    h: 1.17,
    points: [[0.3, 7.6]],
  },
  {
    id: 'office_floor',
    placed: true,
    room: 'office',
    form: 'lamp',
    opt: 'floor',
    h: 1.45,
    points: [[3.7, 7.85]],
  },
  {id: 'wc_main', placed: true, room: 'wc', points: [[8.25, 8.2]]},
  {id: 'wc_mirror', placed: true, room: 'wc', form: 'wall', h: 1.85, points: [[8.5, 7.47]]},
  {id: 'utility_main', placed: true, room: 'utility', points: [[9.6, 6.4]]},
];

// ---------- the upper floor (D-145) ----------
// The staircase (st1, its foot by the front door) comes up at the south end of its opening, x 4.2–5.2, y 5.05–8.05: the landing
// is open over it, with a balustrade along its east side and its north end, and goes on south in front of the top step to the
// bedroom's, Mia's and Leo's doors; the reading nook is at the street window, past the opening.
const UP_ROOMS: DemoRoom[] = [
  {
    id: 'bedroom',
    short: 'Bedroom',
    polygon: [
      [0, 0],
      [4.05, 0],
      [4.05, 4.9],
      [0, 4.9],
    ],
  },
  {
    id: 'closet',
    short: 'Walk-in wardrobe',
    polygon: [
      [0, 5],
      [2, 5],
      [2, 9],
      [0, 9],
    ],
  },
  {
    id: 'ensuite',
    short: 'En-suite bathroom',
    polygon: [
      [2.1, 5],
      [4.05, 5],
      [4.05, 9],
      [2.1, 9],
    ],
  },
  {
    id: 'landing',
    short: 'Landing',
    polygon: [
      [4.15, 3.7],
      [7.4, 3.7],
      [7.4, 9],
      [4.15, 9],
    ],
  },
  {
    id: 'kids_mia',
    short: "Mia's room",
    polygon: [
      [4.15, 0],
      [7.4, 0],
      [7.4, 3.6],
      [4.15, 3.6],
    ],
  },
  {
    id: 'kids_leo',
    short: "Leo's room",
    polygon: [
      [7.5, 0],
      [10.8, 0],
      [10.8, 4.9],
      [7.5, 4.9],
    ],
  },
  {
    id: 'bathroom',
    short: 'Family bathroom',
    polygon: [
      [7.5, 5],
      [10.8, 5],
      [10.8, 9],
      [7.5, 9],
    ],
  },
];
// the walk-in wardrobe in warm limewash; the en-suite's shower wall (north, edge 2) sage zellige; the family bathroom's bath wall
// (north, edge 2) terracotta zellige; Mia's room blush; Leo's room soft blue with a navy wall behind the bunk bed (north, edge 2)
const UP_FINISH: Partial<Record<string, RoomFinish>> = {
  closet: {wall: 'plasterLime', wallTint: '#d2cbc0'},
  ensuite: {wf: [null, null, {k: 'zellige', tint: SAGE}, null]},
  bathroom: {wf: [null, null, {k: 'zellige', tint: CLAY}, null]},
  kids_mia: {wall: 'paintPink', wallTint: '#dcbdb5'},
  kids_leo: {
    wall: 'paintBlue',
    wallTint: '#b3c0ca',
    wf: [null, null, {k: 'paintNavy', tint: '#3e4b60'}, null],
  },
};

const UP_OPENINGS: LooseOpening[] = [
  door([4.09, 3.85], [4.09, 4.7]), // landing ↔ bedroom
  door([5.5, 3.64], [6.35, 3.64]), // landing ↔ Mia's room
  door([7.46, 3.85], [7.46, 4.7]), // landing ↔ Leo's room
  door([7.46, 5.7], [7.46, 6.5]), // landing ↔ family bathroom
  door([0.78, 4.96], [1.48, 4.96]), // bedroom ↔ walk-in wardrobe
  door([2.55, 4.96], [3.3, 4.96]), // bedroom ↔ en-suite
  win([0.8, 0], [3.2, 0], 0.5, 2.3), // bedroom, to the garden
  win([0.7, 9], [1.3, 9], 1.4, 2.1), // walk-in wardrobe
  win([2.7, 9], [3.5, 9], 1.4, 2.1), // en-suite, over the shower
  win([4.9, 0], [6.6, 0], 0.8, 2.3), // Mia's room
  win([8.3, 0], [10, 0], 0.8, 2.3), // Leo's room
  win([10.8, 2.6], [10.8, 3.6], 0.8, 2.3),
  win([8, 9], [9.2, 9], 1.3, 2.1), // family bathroom, over the bath
  win([5.6, 9], [7, 9], 0.45, 2.3), // landing, the reading nook's street window
];

const UP_FURNITURE: FurnitureItem[] = [
  // primary bedroom: a linen upholstered bed against the sage west wall with a picture over it, oak nightstands with table lamps, a
  // sand rug, an oak bench at its foot; an oak dresser with a round black mirror, a vase and books on the east wall; a sand reading chair
  // and a floor lamp at the garden window, linen curtains, a fiddle-leaf fig
  {...FV('upholstered', 'm1', 'bed', 1.125, 2.45, 90, 1.8, 2.15, 1.1, 'linen'), color2: 'white'},
  F('m2', 'nightstand', 0.26, 1.27, 90, 0.5, 0.42, 0.55, 'oak'),
  F('m3', 'nightstand', 0.26, 3.63, 90, 0.5, 0.42, 0.55, 'oak'),
  Z(1.35, FV('art', 'm4', 'picture', 0.065, 2.45, 90, 1.4, 0.03, 0.7, 'oak')),
  F('m5', 'rug', 1.6, 2.45, 90, 2.8, 2.4, 0.012, 'sand'),
  F('m6', 'bench', 2.45, 2.45, 90, 1.4, 0.42, 0.45, 'oak'),
  F('m7', 'dresser', 3.775, 2.2, 270, 1.2, 0.45, 0.8, 'oak'),
  Z(1.2, FV('round', 'm8', 'wallMirror', 3.985, 2.2, 270, 0.7, 0.03, 0.7, 'black')),
  Z(0.8, FV('vase', 'm9', 'decor', 3.77, 1.85, 0, 0.16, 0.16, 0.45, 'white')),
  Z(0.8, FV('books', 'm10', 'decor', 3.77, 2.55, 270, 0.3, 0.22, 0.16, 'terracotta')),
  F('m11', 'loungeChair', 3.45, 0.75, 0, 0.8, 0.8, 0.78, 'sand'),
  F('m12', 'lampRoundFloor', 3.8, 1.35, 0, 0.35, 0.35, 1.55, 'linen'),
  FV('open', 'm13', 'curtains', 2, 0.12, 180, 2.8, 0.14, 2.45, 'linen'),
  FV('ficus', 'm14', 'pottedPlant', 0.4, 4.4, 0, 0.55, 0.55, 1.7, 'terracotta'),
  // walk-in wardrobe: an oak hinged wardrobe run along the west wall, two open oak wardrobes on the east wall, a sand pouf, a linen
  // runner, a standing mirror by the door
  FV('hinged', 'r1', 'wardrobeRun', 0.325, 7, 90, 3.8, 0.55, 2.4, 'oak'),
  F('r2', 'openWardrobe', 1.74, 6.65, 270, 1.3, 0.42, 2.2, 'oak'),
  F('r3', 'openWardrobe', 1.74, 7.95, 270, 1.3, 0.42, 2.2, 'oak'),
  F('r4', 'ottoman', 1.05, 7.4, 0, 0.45, 0.45, 0.42, 'sand'),
  F('r5', 'rug', 1.07, 7.2, 90, 2.8, 0.7, 0.012, 'linen'),
  F('r6', 'floorMirror', 1.75, 5.2, 180, 0.4, 0.3, 1.7, 'black'),
  // en-suite (warm porcelain, sage zellige in the shower): a walk-in shower with a black frame at the north wall, a wall-hung oak vanity
  // with a mirror on the east wall, a wall-hung toilet, a black towel warmer, a linen mat, a snake plant
  FV('rect', 'e1', 'walkIn', 3.075, 8.45, 0, 1.8, 1, 2, 'black'),
  FV('wall', 'e2', 'vanity', 3.75, 6.7, 270, 1.2, 0.5, 0.85, 'oak'),
  Z(1.15, FV('rect', 'e3', 'wallMirror', 3.985, 6.7, 270, 0.9, 0.03, 0.8, 'black')),
  FV('wall', 'e4', 'toilet', 2.425, 6.9, 90, 0.38, 0.55, 0.8, 'white'),
  FV('ladder', 'e5', 'towelRail', 2.2, 5.6, 90, 0.5, 0.1, 0.9, 'black'),
  F('e6', 'rug', 3, 7.45, 0, 0.9, 0.5, 0.012, 'linen'),
  FV('snake', 'e7', 'pottedPlant', 3.75, 7.65, 0, 0.3, 0.3, 0.7, 'white'),
  // landing: a glass balustrade with an oak handrail round the staircase's opening (open at its top step); a reading nook at the street
  // window with a sage window bench, an oak bookcase and a floor lamp on a round linen rug with a pouf; an oak console with a vase under a
  // picture between Leo's and the bathroom's doors; a sand runner in front of the bedrooms
  FV('glass', 'n1', 'balustrade', 5.23, 6.58, 90, 3.06, 0.05, 0.95, 'oak'),
  FV('glass', 'n2', 'balustrade', 4.705, 8.09, 0, 1.01, 0.05, 0.95, 'oak'),
  custom('n3', 'Handrail', 5.23, 6.58, 90, 3.06, 0.05, 0.04, 'black', {z: 0.95}),
  custom('n4', 'Handrail', 4.705, 8.09, 0, 1.01, 0.05, 0.04, 'black', {z: 0.95}),
  FV('upholstered', 'n5', 'bench', 6.35, 8.725, 0, 1.4, 0.45, 0.45, 'sage'),
  FV('books', 'n6', 'shelf', 7.175, 7.6, 270, 1.6, 0.35, 2.2, 'oak'),
  F('n7', 'lampRoundFloor', 5.4, 8.7, 0, 0.35, 0.35, 1.55, 'linen'),
  FV('round', 'n8', 'rug', 6.3, 7.5, 0, 1.6, 1.6, 0.012, 'linen'),
  F('n9', 'ottoman', 6.05, 7.55, 0, 0.5, 0.5, 0.4, 'terracotta'),
  F('n10', 'console', 7.2, 5.2, 270, 0.8, 0.3, 0.8, 'oak'),
  Z(0.8, FV('vase', 'n11', 'decor', 7.2, 4.95, 0, 0.16, 0.16, 0.45, 'white')),
  Z(1.3, FV('art', 'n12', 'picture', 7.335, 5.2, 270, 0.6, 0.03, 0.8, 'oak')),
  F('n13', 'rug', 5.75, 4.35, 0, 2.6, 0.8, 0.012, 'sand'),
  // Mia's room (blush): a white bed with blush bedding along the west wall under a poster, a white nightstand with a lamp, a white desk
  // under the garden window with a terracotta chair and a desk lamp, a white wardrobe, colourful toy storage with a dollhouse and oak
  // shelves above, a small play table with two stools on a round rug, blush curtains
  {...F('c1', 'bed', 4.675, 2.55, 0, 0.95, 2, 0.9, 'white'), color2: '#d9aaa2'},
  FV('poster', 'c2', 'picture', 4.215, 2.55, 90, 0.6, 0.03, 0.8, 'oak'),
  F('c3', 'nightstand', 4.375, 1.3, 90, 0.4, 0.35, 0.5, 'white'),
  F('c4', 'desk', 5.75, 0.35, 180, 1.1, 0.6, 0.72, 'white'),
  F('c5', 'chairDesk', 5.75, 0.95, 180, 0.55, 0.55, 0.95, 'terracotta'),
  FV('hinged', 'c6', 'wardrobe', 7.075, 1, 270, 1.2, 0.55, 2.1, 'white'),
  FV('colorful', 'c7', 'toyStorage', 7.13, 2.3, 270, 1, 0.44, 0.56, 'white'),
  custom('c8', 'Dollhouse', 7.15, 2.3, 270, 0.6, 0.3, 0.55, 'white', {z: 0.56}),
  Z(1.4, F('c9', 'wallShelf', 7.24, 2.3, 270, 1, 0.22, 0.03, 'oak')),
  Z(1.43, FV('books', 'c10', 'decor', 7.24, 2.55, 270, 0.3, 0.18, 0.16, 'terracotta')),
  FV('round', 'c11', 'rug', 5.95, 1.85, 0, 1.6, 1.6, 0.012, '#d9b3aa'),
  F('c12', 'kidsTable', 5.95, 1.85, 0, 0.6, 0.6, 0.5, 'white'),
  FV('round', 'c13', 'stool', 5.45, 1.85, 0, 0.3, 0.3, 0.3, 'oak'),
  FV('round', 'c14', 'stool', 6.45, 1.85, 0, 0.3, 0.3, 0.3, 'oak'),
  FV('open', 'c15', 'curtains', 5.75, 0.12, 180, 2.1, 0.14, 2.45, '#d9b3aa'),
  // Leo's room (soft blue, a navy wall): an oak bunk bed along the north wall, an oak desk under the garden window with a monitor, a navy
  // chair and a desk lamp, a navy sliding wardrobe, oak wall bars and a poster by the door, a low oak bookcase by the east window, a
  // navy rug and a sage pouf; the north wall left of the bunk bed is kept for the readings, seen from the room's view
  F('b1', 'bunkBed', 9.65, 4.35, 0, 2.05, 1, 1.65, 'oak'),
  F('b2', 'desk', 9.15, 0.35, 180, 1.2, 0.6, 0.75, 'oak'),
  FV('stand', 'b3', 'monitor', 9.15, 0.2, 180, 0.6, 0.2, 0.42),
  F('b4', 'chairDesk', 9.15, 0.95, 180, 0.55, 0.55, 0.95, 'navy'),
  FV('sliding', 'b5', 'wardrobeRun', 7.85, 1, 90, 1.6, 0.6, 2.3, 'navy'),
  FV('plain', 'b6', 'wallBars', 7.625, 2.6, 90, 0.9, 0.15, 2.3, 'oak'),
  FV('books', 'b7', 'shelf', 10.575, 1.4, 270, 1.4, 0.35, 1.2, 'oak'),
  Z(1.2, FV('snake', 'b8', 'pottedPlant', 10.575, 1.05, 0, 0.25, 0.25, 0.35, 'white')),
  F('b9', 'rug', 9.2, 2.3, 0, 2, 1.6, 0.012, 'navy'),
  F('b10', 'ottoman', 9.85, 2.4, 0, 0.55, 0.55, 0.4, 'sage'),
  Z(1.3, FV('poster', 'b11', 'picture', 7.565, 3.45, 90, 0.5, 0.03, 0.7, 'black')),
  // family bathroom (warm porcelain, terracotta zellige behind the bath): a bath along the north wall under the window, a walk-in shower
  // with a black frame in the corner, a wall-hung oak double vanity with two round mirrors, a wall-hung toilet, a black towel warmer, a
  // linen mat, a laundry basket, a snake plant
  F('x1', 'bath', 8.45, 8.575, 0, 1.7, 0.75, 0.58, 'white'),
  FV('rect', 'x2', 'walkIn', 10.15, 8.5, 0, 1.2, 0.9, 2, 'black'),
  FV('wall', 'x3', 'vanity', 9.4, 5.3, 180, 1.4, 0.5, 0.85, 'oak'),
  Z(1.15, FV('round', 'x4', 'wallMirror', 9.05, 5.065, 180, 0.55, 0.03, 0.55, 'black')),
  Z(1.15, FV('round', 'x5', 'wallMirror', 9.75, 5.065, 180, 0.55, 0.03, 0.55, 'black')),
  FV('wall', 'x6', 'toilet', 10.475, 6.4, 270, 0.38, 0.55, 0.8, 'white'),
  FV('ladder', 'x7', 'towelRail', 10.7, 7.4, 270, 0.5, 0.1, 0.9, 'black'),
  F('x8', 'rug', 9, 6.9, 0, 0.9, 0.55, 0.012, 'linen'),
  F('x9', 'laundryBasket', 7.83, 7.6, 0, 0.45, 0.35, 0.6, 'linen'),
  FV('snake', 'x10', 'pottedPlant', 10.55, 5.3, 0, 0.3, 0.3, 0.7, 'white'),
];

const UP_LIGHTS: DemoLight[] = [
  {id: 'landing_spots', name: 'Landing spots', room: 'landing', kind: 'ceiling'},
  {id: 'landing_reading', name: 'Reading floor lamp', room: 'landing', kind: 'accent'},
  {id: 'landing_console', name: 'Console table lamp', room: 'landing', kind: 'accent', color: '#ffd9a0'},
  {id: 'bedroom_main', name: 'Bedroom ceiling light', room: 'bedroom', kind: 'ceiling'},
  {id: 'bedroom_bedside', name: 'Bedside lamps', room: 'bedroom', kind: 'accent', color: '#ffd9a0'},
  {id: 'bedroom_bed', name: 'Under-bed strip', room: 'bedroom', kind: 'strip', h: 0.08},
  {id: 'bedroom_reading', name: 'Bedroom reading floor lamp', room: 'bedroom', kind: 'accent'},
  {id: 'closet_main', name: 'Walk-in wardrobe light', room: 'closet', kind: 'ceiling'},
  {id: 'ensuite_spots', name: 'En-suite spots', room: 'ensuite', kind: 'ceiling'},
  {id: 'ensuite_mirror', name: 'En-suite mirror light', room: 'ensuite', kind: 'accent'},
  {id: 'mia_main', name: "Mia's ceiling light", room: 'kids_mia', kind: 'ceiling'},
  {id: 'mia_desk', name: "Mia's desk lamp", room: 'kids_mia', kind: 'accent'},
  {id: 'mia_bedside', name: "Mia's bedside lamp", room: 'kids_mia', kind: 'accent', color: '#ffd9a0'},
  {id: 'mia_fairy', name: "Mia's fairy lights", room: 'kids_mia', kind: 'strip', color: '#ffc46b', h: 1.95},
  {id: 'leo_main', name: "Leo's ceiling light", room: 'kids_leo', kind: 'ceiling'},
  {id: 'leo_desk', name: "Leo's desk lamp", room: 'kids_leo', kind: 'accent'},
  {id: 'leo_bunk', name: 'Bunk bed reading light', room: 'kids_leo', kind: 'accent', h: 1.3},
  {id: 'leo_strip', name: "Leo's LED strip", room: 'kids_leo', kind: 'strip', color: '#8fb4ff'},
  {id: 'bathroom_spots', name: 'Bathroom spots', room: 'bathroom', kind: 'ceiling'},
  {id: 'bathroom_mirror', name: 'Bathroom mirror light', room: 'bathroom', kind: 'accent'},
];
// table lamps 42 cm over the top they stand on (a 55 cm nightstand: 0.97 m, a 50 cm one: 0.92 m, a 72–75 cm desk: 1.14–1.17 m, an
// 80 cm console: 1.22 m), floor lamps in their shades, the mirror lights over the mirrors, the under-bed strip along the bed's sides and
// foot, Mia's fairy lights over her bed, Leo's strip along the ceiling of his east wall, his reading light by the lower bunk
const UP_PLACED: DemoPlanLight[] = [
  {
    id: 'landing_spots',
    placed: true,
    room: 'landing',
    form: 'spots',
    h: 2.58,
    points: [
      [4.7, 4.4],
      [6.3, 4.4],
      [6.3, 6.1],
      [6.3, 7.8],
    ],
  },
  {
    id: 'landing_reading',
    placed: true,
    room: 'landing',
    form: 'lamp',
    opt: 'floor',
    h: 1.45,
    points: [[5.4, 8.7]],
  },
  {
    id: 'landing_console',
    placed: true,
    room: 'landing',
    form: 'lamp',
    opt: 'table',
    h: 1.22,
    points: [[7.2, 5.45]],
  },
  {id: 'bedroom_main', placed: true, room: 'bedroom', points: [[2, 2.45]]},
  {
    id: 'bedroom_bedside',
    placed: true,
    room: 'bedroom',
    form: 'lamp',
    opt: 'table',
    h: 0.97,
    points: [
      [0.26, 1.27],
      [0.26, 3.63],
    ],
  },
  {
    id: 'bedroom_bed',
    placed: true,
    room: 'bedroom',
    form: 'strip',
    opt: 'bed',
    h: 0.08,
    segments: [
      [
        [0.3, 1.61],
        [2.14, 1.61],
      ],
      [
        [2.14, 1.61],
        [2.14, 3.29],
      ],
      [
        [2.14, 3.29],
        [0.3, 3.29],
      ],
    ],
  },
  {
    id: 'bedroom_reading',
    placed: true,
    room: 'bedroom',
    form: 'lamp',
    opt: 'floor',
    h: 1.45,
    points: [[3.8, 1.35]],
  },
  {
    id: 'closet_main',
    placed: true,
    room: 'closet',
    form: 'line',
    h: 2.58,
    segments: [
      [
        [1.07, 5.6],
        [1.07, 8.4],
      ],
    ],
  },
  {
    id: 'ensuite_spots',
    placed: true,
    room: 'ensuite',
    form: 'spots',
    h: 2.58,
    points: [
      [3.075, 5.8],
      [3.075, 7],
      [3.075, 8.45],
    ],
  },
  {id: 'ensuite_mirror', placed: true, room: 'ensuite', form: 'wall', h: 1.98, points: [[3.99, 6.7]]},
  {id: 'mia_main', placed: true, room: 'kids_mia', points: [[5.75, 1.8]]},
  {
    id: 'mia_desk',
    placed: true,
    room: 'kids_mia',
    form: 'lamp',
    opt: 'table',
    h: 1.14,
    points: [[6.15, 0.25]],
  },
  {
    id: 'mia_bedside',
    placed: true,
    room: 'kids_mia',
    form: 'lamp',
    opt: 'table',
    h: 0.92,
    points: [[4.375, 1.3]],
  },
  {
    id: 'mia_fairy',
    placed: true,
    room: 'kids_mia',
    form: 'strip',
    h: 1.95,
    segments: [
      [
        [4.23, 1.6],
        [4.23, 3.5],
      ],
    ],
  },
  {id: 'leo_main', placed: true, room: 'kids_leo', points: [[9.15, 2.45]]},
  {
    id: 'leo_desk',
    placed: true,
    room: 'kids_leo',
    form: 'lamp',
    opt: 'table',
    h: 1.17,
    points: [[9.6, 0.25]],
  },
  {id: 'leo_bunk', placed: true, room: 'kids_leo', form: 'wall', h: 1.3, points: [[10.73, 4.4]]},
  {
    id: 'leo_strip',
    placed: true,
    room: 'kids_leo',
    form: 'strip',
    opt: 'top',
    h: 2.5,
    segments: [
      [
        [10.7, 0.15],
        [10.7, 4.75],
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
      [8.45, 7.7],
      [9.4, 6.3],
      [10.15, 8.4],
    ],
  },
  {id: 'bathroom_mirror', placed: true, room: 'bathroom', form: 'wall', h: 1.95, points: [[9.4, 5.07]]},
];

export default async function (): Promise<DemoHomeSource> {
  const HA: DemoHaData = {
    areas: Object.fromEntries([...ROOMS, ...UP_ROOMS].map(r => [r.id, r.short])),
    lights: [...LIGHTS, ...UP_LIGHTS].map(haLight),
  };
  // Sensors: an air monitor or a temperature and humidity sensor in every room (CO2 too in the living room, the office, the bedrooms);
  // the heat pump's water flow, the hot water cylinder and outdoor are “not room air”; the smart meter, the PV inverter, the heat pump,
  // the appliances and the TV and the gaming PC on plugs; a battery and the router's CPU as diagnostics
  const S = sensorKit();
  const add = S.add;
  add('living', 'living_air', 'Living room air Temperature', 'temperature', '°C', 21.6);
  add('living', 'living_air', 'Living room air Humidity', 'humidity', '%', 44);
  add('living', 'living_air', 'Living room air CO2', 'carbon_dioxide', 'ppm', 760);
  add('kitchen', 'kitchen_sensor', 'Kitchen sensor Temperature', 'temperature', '°C', 22.1);
  add('kitchen', 'kitchen_sensor', 'Kitchen sensor Humidity', 'humidity', '%', 49);
  add('hall', 'hall_sensor', 'Hall sensor Temperature', 'temperature', '°C', 20.3);
  add('hall', 'hall_sensor', 'Hall sensor Humidity', 'humidity', '%', 45);
  add('office', 'office_air', 'Office air monitor Temperature', 'temperature', '°C', 22.4);
  add('office', 'office_air', 'Office air monitor Humidity', 'humidity', '%', 42);
  add('office', 'office_air', 'Office air monitor CO2', 'carbon_dioxide', 'ppm', 1130);
  add('wc', 'wc_sensor', 'Guest WC sensor Temperature', 'temperature', '°C', 20.6);
  add('wc', 'wc_sensor', 'Guest WC sensor Humidity', 'humidity', '%', 54);
  add('utility', 'utility_sensor', 'Utility room sensor Temperature', 'temperature', '°C', 19.4);
  add('utility', 'utility_sensor', 'Utility room sensor Humidity', 'humidity', '%', 57);
  add('landing', 'landing_sensor', 'Landing sensor Temperature', 'temperature', '°C', 20.8);
  add('landing', 'landing_sensor', 'Landing sensor Humidity', 'humidity', '%', 45);
  add('bedroom', 'bedroom_air', 'Bedroom air monitor Temperature', 'temperature', '°C', 19.3);
  add('bedroom', 'bedroom_air', 'Bedroom air monitor Humidity', 'humidity', '%', 48);
  add('bedroom', 'bedroom_air', 'Bedroom air monitor CO2', 'carbon_dioxide', 'ppm', 960);
  add('ensuite', 'ensuite_sensor', 'En-suite sensor Temperature', 'temperature', '°C', 23.2);
  add('ensuite', 'ensuite_sensor', 'En-suite sensor Humidity', 'humidity', '%', 63);
  add('kids_mia', 'mia_air', "Mia's room air Temperature", 'temperature', '°C', 20.9);
  add('kids_mia', 'mia_air', "Mia's room air Humidity", 'humidity', '%', 46);
  add('kids_mia', 'mia_air', "Mia's room air CO2", 'carbon_dioxide', 'ppm', 840);
  add('kids_leo', 'leo_air', "Leo's room air Temperature", 'temperature', '°C', 21.3);
  add('kids_leo', 'leo_air', "Leo's room air Humidity", 'humidity', '%', 43);
  add('kids_leo', 'leo_air', "Leo's room air CO2", 'carbon_dioxide', 'ppm', 980);
  add('bathroom', 'bathroom_sensor', 'Bathroom sensor Temperature', 'temperature', '°C', 22.5);
  add('bathroom', 'bathroom_sensor', 'Bathroom sensor Humidity', 'humidity', '%', 61);
  add(null, 'outdoor', 'Outdoor sensor Temperature', 'temperature', '°C', 6.4);
  add(null, 'outdoor', 'Outdoor sensor Humidity', 'humidity', '%', 84);
  add('utility', 'heat_pump', 'Heat pump Water flow temperature', 'temperature', '°C', 35.5);
  add('utility', 'hot_water', 'Hot water cylinder Temperature', 'temperature', '°C', 51);
  add('utility', 'smart_meter', 'Smart meter Energy', 'energy', 'kWh', 18450.3, {daily: 13.8, shape: 'home'});
  add('utility', 'smart_meter', 'Smart meter Power', 'power', 'W', 860);
  add('utility', 'pv', 'PV inverter Power', 'power', 'W', 1240);
  add('utility', 'pv', 'PV inverter Energy', 'energy', 'kWh', 15210.7, {daily: 9.6, shape: 'day'});
  add('utility', 'heat_pump', 'Heat pump Power', 'power', 'W', 1450);
  add('utility', 'heat_pump', 'Heat pump Energy', 'energy', 'kWh', 6230.4, {daily: 11.2, shape: 'home'});
  add('utility', 'washer', 'Washing machine Energy', 'energy', 'kWh', 512.8, {daily: 0.7, shape: 'day'});
  add('utility', 'dryer', 'Tumble dryer Energy', 'energy', 'kWh', 688.1, {daily: 0.9, shape: 'day'});
  add('kitchen', 'dishwasher', 'Dishwasher Energy', 'energy', 'kWh', 455.6, {daily: 0.8, shape: 'evening'});
  add('kitchen', 'oven', 'Oven Energy', 'energy', 'kWh', 391.2, {daily: 0.6, shape: 'evening'});
  add('living', 'tv_plug', 'TV Energy', 'energy', 'kWh', 298.4, {daily: 0.4, shape: 'evening'});
  add('kids_leo', 'gaming_pc', 'Gaming PC Energy', 'energy', 'kWh', 210.5, {daily: 0.5, shape: 'evening'});
  add('bedroom', 'bedroom_air', 'Bedroom air monitor Battery', 'battery', '%', 61, {cat: 'diagnostic'});
  add('utility', 'router', 'Router CPU temperature', 'temperature', '°C', 52, {cat: 'diagnostic'});
  Object.assign(HA, {sensors: S.sensors, states: S.states});
  // Devices: split air conditioners in the living room, the office and the three bedrooms, the heat pump and underfloor heating
  // (heating only) in the hall, the kitchen and the bathrooms; curtains on the garden doors and the bedroom window, roller blinds on
  // the windows; contacts on the outer doors and some windows; a video doorbell and a garden camera; leak sensors at every water
  // point, the water main; the robot vacuum
  const K = deviceKit();
  K.ac('living_ac', 'Living room AC', 'living', 'heat', 22, 21.6);
  K.ac('office_ac', 'Office AC', 'office', 'off', 22, 22.4);
  K.ac('bedroom_ac', 'Bedroom AC', 'bedroom', 'off', 20, 19.3);
  K.ac('mia_ac', "Mia's room AC", 'kids_mia', 'off', 21, 20.9);
  K.ac('leo_ac', "Leo's room AC", 'kids_leo', 'heat', 21.5, 21.3);
  K.thermostat('heat_pump', 'Heat pump', 'utility', 45, 35.5);
  K.thermostat('hall_floor', 'Hall underfloor heating', 'hall', 20, 20.3);
  K.thermostat('kitchen_floor', 'Kitchen underfloor heating', 'kitchen', 21, 22.1);
  K.thermostat('ensuite_floor', 'En-suite underfloor heating', 'ensuite', 24, 23.2);
  K.thermostat('bathroom_floor', 'Bathroom underfloor heating', 'bathroom', 24, 22.5);
  K.cover('living_door_curtains', 'Garden door curtains', 'living', 'curtain', 100);
  K.cover('dining_door_curtains', 'Patio door curtains', 'kitchen', 'curtain', 100);
  K.cover('kitchen_blind', 'Kitchen blind', 'kitchen', 'blind', 100);
  K.cover('office_blind', 'Office blind', 'office', 'blind', 70);
  K.cover('bedroom_curtains', 'Bedroom curtains', 'bedroom', 'curtain', 100);
  K.cover('bedroom_blind', 'Bedroom blackout blind', 'bedroom', 'blind', 100);
  K.cover('mia_blind', "Mia's room blind", 'kids_mia', 'blind', 100);
  K.cover('leo_blind', "Leo's room blind", 'kids_leo', 'blind', 100);
  K.cover('bathroom_blind', 'Bathroom blind', 'bathroom', 'blind', 40);
  K.contact('front_door', 'Front door', 'hall', 'door', false);
  K.contact('living_door', 'Garden door', 'living', 'door', false);
  K.contact('patio_door', 'Patio door', 'kitchen', 'door', false);
  K.contact('side_door', 'Side entrance', 'utility', 'door', false);
  K.contact('kitchen_window', 'Kitchen window', 'kitchen', 'window', true);
  K.contact('landing_window', 'Landing window', 'landing', 'window', false);
  K.contact('mia_window', "Mia's room window", 'kids_mia', 'window', false);
  K.contact('bedroom_window', 'Bedroom window', 'bedroom', 'window', false);
  K.contact('ensuite_window', 'En-suite window', 'ensuite', 'window', false);
  K.contact('bathroom_window', 'Bathroom window', 'bathroom', 'window', true);
  K.camera('doorbell', 'Video doorbell', 'hall');
  K.camera('garden_cam', 'Garden camera', 'living');
  K.leak('leak_sink', 'Leak under the island sink', 'kitchen', 91);
  K.leak('leak_washer', 'Washing machine leak', 'utility', 78);
  K.leak('leak_wc', 'Guest WC leak', 'wc', 88);
  K.leak('leak_ensuite', 'En-suite leak', 'ensuite', 84);
  K.leak('leak_bathroom', 'Bathroom leak', 'bathroom', 67);
  K.valve('water_main', 'Water main valve', 'utility');
  K.vacuum('robot', 'Robot vacuum', 'living');
  K.favorites([
    ['scene.movie_night', 'Movie night', 'living', '2026-11-07T20:00:00Z'],
    ['scene.dinner', 'Dinner', 'kitchen', '2026-11-07T18:30:00Z'],
    ['scene.bedtime', 'Bedtime', 'bedroom', '2026-11-07T22:15:00Z'],
    ['scene.homework', 'Homework', 'kids_leo', '2026-11-07T16:00:00Z'],
    ['script.all_blinds_down', 'All blinds down', null, 'off'],
    ['switch.bio_fire', 'Bioethanol fire', 'living', 'off'],
    ['input_boolean.away', 'Away mode', null, 'off'],
    ['lock.front_door', 'Front door lock', 'hall', 'locked'],
    ['lock.side_door', 'Side door lock', 'utility', 'locked'],
  ]);
  Object.assign(HA, {devices: K.devices, entities: K.entities, extra: K.extra});
  HA.stats = stats(['sensor.smart_meter_energy'], ['heat_pump', 'washer', 'dryer', 'dishwasher', 'tv_plug'], {
    'climate.leo_ac': {hours: 1.5, drops: 2},
    'camera.garden_cam': {hours: 3, drops: 4},
  });
  HA.weather = WEATHER;
  // two floors (D-145): the ground floor is the plan's own lists, the upper floor one of its storeys
  const upper: DemoStorey = {
    id: 'upper',
    name: 'Upper floor',
    level: 1,
    rooms: UP_ROOMS.map(r => ({id: r.id, name: r.short, polygon: r.polygon, ...UP_FINISH[r.id]})),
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
      ...FINISH[r.id],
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
