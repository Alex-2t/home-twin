// The data shapes the modules hand to each other (D-087): small geometry, the plan file, what the plan's geometry gives back,
// Home Assistant's data as the editor reads it, and the UI's saved state. Types only: nothing here runs.
//
// Units: lengths and positions are metres on the plan (x is east, y is north), heights are metres above the floor, angles are
// degrees unless a name says radians. A value from outside (a plan file, localStorage, Home Assistant) is checked before it
// gets one of these types (plan-file.ts checks a plan file).
import type {MultiPolygon as ClipMultiPolygon, Polygon as ClipPolygonType} from 'polygon-clipping';
import type {RugSpec} from './rug-pattern-spec.ts';

// ---------- small geometry ----------

/** A point on the plan: [x, y], metres; x is east, y is north. */
export type Point = [number, number];

/** A direction or an offset on the plan: [x, y]; a normal or a unit vector has length 1. */
export type Vector = [number, number];

/** A straight piece between two points. */
export type Segment = [Point, Point];

/** A shape's corners in order, not closed (the first corner is not repeated at the end). A room's outline runs counterclockwise. */
export type Outline = Point[];

/** polygon-clipping's polygon: closed rings (the first point repeated at the end), the outer ring first, then its holes. */
export type ClipPolygon = ClipPolygonType;

/** polygon-clipping's result: separate polygons, each an outer ring and its holes, closed. */
export type MultiPolygon = ClipMultiPolygon;

/** A solid on the plan for the 3D view: a shape raised from `bottom` to `top` (metres above the floor). */
export interface Prism {
  mp: MultiPolygon;
  bottom: number;
  top: number;
}

// ---------- the plan file: rooms and openings ----------

/**
 * A finish's pattern parameters (D-089): the sizes and colours of its pattern, each optional (none: the finish's own). A
 * finish uses only those that mean something for it (surfaces.ts patternSpec); the others are left out when drawn, and so is
 * a value that is not well formed.
 */
export interface FinishPattern {
  /**
   * [width, height or length], metres: a tile, a brick, a slab, a plank (width × length), a herringbone slat, a slat or a
   * stripe or a flute (width only: the second number is not used), a wallpaper's repeat, classic panels (a panel's width ×
   * the dado rail's height).
   */
  tile?: [number, number];
  /** The joint between tiles or bricks, the gap between slats, metres. */
  joint?: number;
  /** '#rrggbb': the colour of the joints (grout, mortar) or of the gap behind slats. */
  grout?: string;
  /** '#rrggbb': the second colour — a striped wallpaper's second stripe, a checkerboard's dark tiles, an art deco lattice. */
  tint2?: string;
  /** How tiles are laid: in a grid, or each row offset by half a tile. */
  lay?: TileLayout;
}

/** How tiles are laid (FinishPattern.lay): straight in a grid, or each row offset by half a tile (a running bond). */
export type TileLayout = 'grid' | 'bond';

/** A finish on one edge of a room (room.wf[i]): a wall finish key (surfaces.ts WALL_KINDS), an optional '#rrggbb' tint and pattern. */
export interface EdgeFinish extends FinishPattern {
  k: string;
  tint?: string | null;
}

/**
 * A piece of finish on a wall (room.wp[i][j], pieces.ts, D-084): part of one edge finished differently, later pieces on top.
 * Set by the AI build; by hand a finish covers a whole wall. A bad value inside one is skipped when drawn.
 */
export interface WallPiece extends FinishPattern {
  /** [from, to]: fractions of the edge from its start corner; none: all of it. */
  t?: [number, number];
  /** [bottom, top]: metres above the floor; none: floor to ceiling. */
  z?: [number, number];
  /** A wall finish key (surfaces.ts WALL_KINDS). */
  k: string;
  /** '#rrggbb' instead of the finish's own colour. */
  tint?: string;
}

/** A piece of the floor finished differently (room.fp[j], pieces.ts, D-084), drawn only inside the room, later ones on top. */
export interface FloorPiece extends FinishPattern {
  /** The piece's outline in plan metres. */
  poly: Outline;
  /** A floor finish key (surfaces.ts FLOOR_KINDS). */
  k: string;
  /** '#rrggbb' instead of the finish's own colour. */
  tint?: string;
}

/**
 * Two Home Assistant areas in one room without a wall between them (a kitchen-living room): the segment a–b across the room.
 * `area` is the area of the part to the left of a→b when `left` is true (else of the part to the right); the rest is room.area.
 */
export interface RoomZone {
  a: Point;
  b: Point;
  /** The HA area id of the zone's part; null: not linked yet. */
  area?: string | null;
  left: boolean;
  /** The zone's part was marked as having no HA area on purpose (the rooms step). */
  noArea?: boolean;
}

/** A room: its outline and everything kept per room. Edge arrays (wt, wf, wp, rail) have one entry per edge i → i+1. */
export interface Room {
  id: string;
  /** Older files may have none; the editor gives every new room one. */
  name?: string;
  /** The outline: corners in metres, counterclockwise (addRoom turns a clockwise one round). */
  polygon: Outline;
  /** The Home Assistant area id the room is linked to. */
  area?: string;
  /** Marked as having no HA area on purpose (the rooms step does not ask again). */
  noArea?: boolean;
  /** A shaft, a column or a boxing: not a room to walk in; it stays a solid mass at full height. */
  solid?: boolean;
  /** Per edge: the exterior wall's own thickness in metres; 0 means no wall there; null: the plan's default. */
  wt?: Array<number | null>;
  /** Per edge: the edge's own finish; null: the room's finish. */
  wf?: Array<EdgeFinish | null>;
  /** Per edge: the pieces of finish on that wall (pieces.ts); null: none. */
  wp?: Array<WallPiece[] | null>;
  /** Pieces of the floor (pieces.ts). */
  fp?: FloorPiece[];
  /** Per edge: a railing in place of the wall, its height in metres (geometry.ts RAIL); null: a wall; 0 on an outer edge: no wall. */
  rail?: Array<number | null>;
  /** Every railing of this room is glass (D-075). */
  railGlass?: boolean;
  zone?: RoomZone;
  /** The wall finish key (surfaces.ts WALL_KINDS); none: guessed from the name. */
  wall?: string;
  /** '#rrggbb' instead of the wall finish's own colour. */
  wallTint?: string | null;
  /** The wall finish's pattern parameters; used only with a `wall` of its own. */
  wallPattern?: FinishPattern;
  /** The floor finish key (surfaces.ts FLOOR_KINDS); none: guessed from the name. */
  floor?: string;
  /** '#rrggbb' instead of the floor finish's own colour. */
  floorTint?: string | null;
  /** The floor finish's pattern parameters; used only with a `floor` of its own. */
  floorPattern?: FinishPattern;
  /** Position among the home’s room buttons, starting at zero. Unranked rooms follow in plan order. */
  buttonOrder?: number;
  /** The room screen's dashboard layout in Preview (look/layout.ts). */
  panel?: PanelLayout;
  /** What the 3D does when the room is pressed on the dashboard (press-view.ts); none: it flies in at an angle it picks. */
  press?: PressView;
  /** The same for what stands in the room or is seen from it, by its Home Assistant entity (a lamp with none: its id). */
  devicePress?: Record<string, PressView>;
  /** Readings used to live on the room (the first draft of D-033); the format's step to version 1 deletes them (plan-format.ts). */
  sens?: unknown;
}

export type OpeningKind = 'door' | 'window';

/**
 * Where an opening sits (opening.at): on edge `edge` of room `room`, from s0 to s1 metres along the edge from its start corner,
 * d metres across it (positive to the left of the edge's direction).
 */
export interface OpeningAt {
  room: string;
  edge: number;
  s0: number;
  s1: number;
  /** A file may lack it (the file check lets it through); the code reads it as a number. */
  d: number;
}

/** A door or a window. Its ends on the plan are not kept up to date: openingCoords gives them from `at`. */
export interface Opening {
  id: string;
  kind: OpeningKind;
  at: OpeningAt;
  /** Metres above the floor; missing in some older files. */
  bottom?: number;
  top?: number;
  /** A door's leaf: an index into plan.ts SWING (which end has the hinges, inward or outward). */
  swing?: number;
  /** A glazed door. */
  glass?: boolean;
  /** false: an opening without a leaf (a doorway). */
  leaf?: boolean;
  /** A sectional garage door (D-148): it lifts up under the ceiling as it opens; its swing says which side it lifts into. */
  garage?: boolean;
  /** How a door looks (D-150). None: white and panelled. A glazed or a garage door has a look of its kind and does not read it. */
  look?: DoorLook;
  /** The ends an opening came with from a file without `at`; kept as they were, not moved with the wall. */
  a?: Point;
  b?: Point;
}

/**
 * How a door looks (D-150, core/door-look.ts): the leaf's form and the colour of the leaf and the casing round it. Everything
 * is optional: none is a white panelled door, as every door was before.
 */
export interface DoorLook {
  /**
   * 'panel' (the usual one), 'flat', 'strip' (flat, a narrow strip of glass up it), 'insert' (frosted glass over a panel),
   * 'frosted' (a sheet of frosted glass in a frame), 'loft' (glass in a thin frame with bars) or 'window' (a front door: a
   * low window at its top).
   */
  form?: string;
  /** '#rrggbb': its paint, or the tint of its wood; none: the form's usual colour, or the wood's own. */
  color?: string;
  /** A real wood (materials.ts SURFACES: 'oak', 'walnut'…); none: painted. */
  tex?: string;
}

/** An opening with its ends on the plan now (openingCoords). */
export type PlacedOpening = Opening & {a: Point; b: Point};

/** An opening given by its two ends only, as older files hold it: migrate puts it on the nearest room edge. */
export interface LooseOpening extends Omit<Opening, 'id' | 'at' | 'a' | 'b'> {
  id?: string;
  at?: undefined;
  a: Point;
  b: Point;
}

/** An opening as migrate takes it: placed on an edge (its id may still be missing) or given by its ends. */
export type OpeningInput = (Omit<Opening, 'id'> & {id?: string}) | LooseOpening;

/** What the wall builder needs of an opening: its ends now, its heights, and its place (for the wall's thickness). */
export interface WallOpening {
  a: Point;
  b: Point;
  at?: OpeningAt;
  bottom?: number;
  top?: number;
}

// ---------- the plan file: furniture ----------

/**
 * [x, y, z], metres (or degrees for a tilt). In three.js space y is up and z is −(plan y); in an item's own space (parts.ts) x runs
 * along its width, y up, z along its depth (its front faces +z).
 */
export type Vec3 = [number, number, number];

/** A material of an item from parts: '#rrggbb', roughness and metalness 0–1. */
export interface PartMaterial {
  color: string;
  rough?: number;
  metal?: number;
  /** A real material (materials.ts SURFACES: 'walnut', 'boucle', 'marbleWhite'…) in this colour; one this editor does not know draws plain. */
  tex?: string;
}

/** What every simple part has: its material, its anchor and its tilt in degrees around the anchor. */
export interface PartBase {
  /** A key of the item's materials. */
  mat: string;
  /** The anchor: box, cyl and sphere stand on it (bottom centre); profile and lathe use their own coordinates around it. */
  at: Vec3;
  tilt?: Vec3;
}

/** A block [w, h, d], its edges rounded by `round` metres. */
export interface BoxPart extends PartBase {
  kind: 'box';
  size: Vec3;
  round?: number;
}

/** A cylinder: radius r at the bottom, r2 at the top (none: the same), h high, seg sides. */
export interface CylPart extends PartBase {
  kind: 'cyl';
  r: number;
  h: number;
  r2?: number;
  seg?: number;
}

/** A sphere of radius r, stretched by scale [x, y, z]. */
export interface SpherePart extends PartBase {
  kind: 'sphere';
  r: number;
  scale?: Vec3;
}

/** A flat outline [[x, y], …] in the x–y plane, extruded `depth` metres along z. */
export interface ProfilePart extends PartBase {
  kind: 'profile';
  points: Array<[number, number]>;
  depth: number;
}

/** An outline [[r, y], …] turned around the y axis. */
export interface LathePart extends PartBase {
  kind: 'lathe';
  points: Array<[number, number]>;
}

/** `count` copies of a part, each moved by `step` from the one before. */
export interface RepeatPart {
  kind: 'repeat';
  count: number;
  step: Vec3;
  part: Part;
}

/** A simple part of an item (parts.ts). */
export type Part = BoxPart | CylPart | SpherePart | ProfilePart | LathePart | RepeatPart;

/** A part that is a shape (repeats expanded). */
export type ShapePart = Exclude<Part, RepeatPart>;

/** Where an item from parts is live (live-places.ts): a flat place on it, or some of its parts. */
interface LivePlaceBase {
  /** Its middle, on the thing's surface, in the item's own coordinates. */
  at: Vec3;
}

/** A flat place that lights up: its width and height; tilt in degrees, none: it looks out of the front (+z), as a part's. */
interface LiveFace extends LivePlaceBase {
  size: [number, number];
  tilt?: Vec3;
  /** What it glows in, '#rrggbb'. */
  color: string;
}

/** Digits on a display. */
export interface LiveDigits extends LiveFace {
  kind: 'digits';
  /** Which of the entity's values (live-signal.ts): 'state', or an attribute's key; none: its first. */
  value?: string;
  /** What stands there where nothing is linked: in the catalog's picture. */
  sample?: string;
}

/** A bar that fills with a value: to the right, or up when it is higher than wide. */
export interface LiveBar extends LiveFace {
  kind: 'bar';
  value?: string;
  /** The values it is empty and full at; none: the entity's own range. */
  min?: number;
  max?: number;
}

/** A light that is on while the entity is. */
export interface LiveLight extends LiveFace {
  kind: 'light';
  /** Round, not a rectangle. */
  round?: boolean;
  /** Its colour while off; none: a dark one. */
  off?: string;
}

/** Parts that turn while the entity is on (a fan's blades), round the line through `at` along an axis. */
export interface LiveTurn extends LivePlaceBase {
  kind: 'turn';
  axis: 'x' | 'y' | 'z';
  /** The entries of the item's parts, counted from 0. */
  parts: number[];
}

/** A place of an item from parts that shows what Home Assistant tells of it. */
export type LivePlace = LiveDigits | LiveBar | LiveLight | LiveTurn;

/**
 * An item described by simple parts (furniture model 'parts', parts.ts): what the AI build could not match to the catalog.
 * Its own size w × h × d (the 3D view stretches it to the item's), at most 7 materials and 64 parts after expanding repeats.
 */
export interface PartsItem {
  w: number;
  d: number;
  h: number;
  materials: Record<string, PartMaterial>;
  parts: Part[];
  /** It slides under a table up to its top (true) or up to this height in metres (a chair's seat). */
  under?: true | number;
  /** It is a table: its top is its height (true) or this height in metres. */
  table?: true | number;
  /** Where it shows its entity's state (FurnitureItem.displayEntity, YardPlant.entity); one this editor cannot draw is left out. */
  live?: LivePlace[];
}

/** Optional Home Assistant entities for one car, in a room or on the plot. */
export interface VehicleLinks {
  home?: string;
  battery?: string;
  charging?: string;
  power?: string;
  remaining?: string;
  range?: string;
  control?: string;
}

/**
 * An item on the plan (plan.furniture[]): a catalog model (catalog.ts) or 'parts'. Its centre is at x, y; w × d is its footprint
 * along and across its front, h its height.
 */
export interface FurnitureItem {
  vehicle?: VehicleLinks;
  id: string;
  /** A catalog id, or 'parts' (then `parts` describes it). */
  model: string;
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  /** Degrees: 0 faces south (−y), 90 east, 180 north, 270 west. A file may lack it (the file check lets it through). */
  rot: number;
  /** The bottom above the floor, metres; none: the catalog's lift. */
  z?: number;
  /** A named colour (catalog COLORS) or '#rrggbb'; color2: the second one (a rug's border). */
  color?: string;
  color2?: string;
  /** A countertop (catalog TOPS: 'stone', 'white', 'oak', 'walnut', 'black'). */
  top?: string;
  /**
   * Real materials (D-143, materials.ts SURFACES): what the item's own colour is drawn in ('walnut', 'boucle', 'leather'…),
   * and its countertop's ('marbleWhite', 'graniteSalt'…); none: the one its colour or its model means. One this editor does
   * not know draws as none.
   */
  tex?: string;
  topTex?: string;
  /** A variant: a key of the model's catalog vars ('hinged', 'sliding', 'round'…). */
  v?: string;
  /**
   * The style of its fronts (a model with catalog fronts): 'fluted', 'panel' (framed, brass knobs) or 'push' (handleless, a
   * grip groove under a kitchen's worktop); a built-in wardrobe also 'mirror'. None, or one this editor does not know: plain
   * fronts, as they always were. A kitchen's units share it, so do the built-in wardrobes in a room and a bathroom's vanity
   * units and tall cabinets (a vanity's top, basin and tap go with its style).
   */
  fronts?: string;
  /**
   * Its style, for a model whose variants say something else (catalog styles: a sofa bed's variants are folded and unfolded):
   * 'scandi', 'low' or 'chesterfield' for a sofa bed; a plant's pot, 'fluted', 'basket', 'stand', 'urn' or 'concrete'. None,
   * or one this editor does not know: the model's first style, as it always looked.
   */
  style?: string;
  /** A framed photo, 128 × 128 RGB bytes encoded in base64. */
  printRGB?: string;
  /**
   * Home Assistant status. A garden light can also control its bound light.* entity. An item from parts shows it in its live
   * places (PartsItem.live).
   */
  displayEntity?: string;
  /**
   * A pattern of the item's two colours: a key of the model's catalog pats (a rug's 'tiles', 'stripes', 'oriental'…); none, or one
   * the model does not have — its own look (a rug's field and border).
   */
  pat?: string;
  /**
   * A pattern of its own (a rug's, core/rug-pattern-spec.ts): layers of shapes in its two colours and up to four more. Drawn
   * instead of `pat` when it is drawable; `pat` is then the nearest named pattern, for an editor that does not read this. As
   * read from a file it is not cleaned yet: rug-pattern.ts rugSpecOf cleans it before drawing.
   */
  patSpec?: RugSpec;
  /** Mirrored (models with mirror in the catalog: a corner sofa, a shower…). */
  mx?: boolean;
  /** Its own name (a custom item, an item from parts). */
  name?: string;
  parts?: PartsItem;
  /**
   * A built-in run (catalog run: wardrobeRun, kitchenBase, kitchenWall): its room, and where it starts and ends on the room's
   * inner wall face, counterclockwise from a to b (runs.ts).
   */
  room?: string;
  a?: Point;
  b?: Point;
}

/** A catalog variant's own sizes, metres: any of them; z is its bottom above the floor (on the wall or not). */
export interface VariantSize {
  w?: number;
  d?: number;
  h?: number;
  z?: number;
}

/** A catalog variant: its key (item.v), its name, and how far a sofa bed unfolds or the variant's own sizes. */
export type CatalogVariant = [key: string, name: string, extra?: number | VariantSize];

/** A catalog entry (catalog.ts CATALOG): a model an item can be, with its sizes, colours and how it stands. */
/** The items whose fronts share one style in a room: a kitchen's units, built-in wardrobes, a bathroom's cabinets. */
export type FrontsGroup = 'kitchen' | 'wardrobe' | 'bathroom';
export interface CatalogEntry {
  id: string;
  /** Its category in the picker ('' for none) and the other categories it shows in. */
  cat: string;
  also?: string[];
  name: string;
  /** How it is drawn in 3D ('gen': built in code, 'kenney': a model file…). */
  kind: string;
  /** The default size, metres. */
  w: number;
  d: number;
  h: number;
  /** The smallest and the largest size: [w, d, h], metres. */
  min: [number, number, number];
  max: [number, number, number];
  /** The default colour key (catalog COLORS), the keys offered, and whether it takes a second colour (a rug's border). */
  color: string;
  colors?: string[];
  color2?: boolean;
  /** Search words. */
  tags?: string;
  /** Variants: [key, name, extra]; extra is how far a sofa bed unfolds, or the variant's own sizes. */
  vars?: CatalogVariant[];
  /** Patterns of its two colours (item.pat): [key, name]; its own look comes first in the panel, as "Plain". */
  pats?: [key: string, name: string][];
  /** Its styles apart from its variants (item.style): [key, name], the first its own look, drawn when none is set. */
  styles?: [key: string, name: string][];
  /** What the panel calls its styles (a plant's: its pot); none: "Style". */
  stylesLabel?: string;
  /** Its bottom above the floor, metres (wall cabinets, a TV on the wall). */
  lift?: number;
  /** A table: true, or its top's height in metres (a dressing table has a mirror above it). */
  table?: true | number;
  /** It slides under a table: all of it (true) or up to this height in metres (a chair's seat). */
  under?: true | number;
  /** It belongs inside one of these models (a shower set in a shower or over a bath): standing in one is no conflict. */
  within?: string[];
  /** It can be mirrored (a corner sofa, a shower). */
  mirror?: boolean;
  /** Round on the plan: always, or in these variants. */
  round?: boolean | string[];
  /** It has a worktop (catalog TOPS). */
  tops?: boolean;
  /** Its fronts come in a style (item.fronts), shared with the others of its group in a room (catalog FRONT_STYLES). */
  fronts?: FrontsGroup;
  /** An L- or U-shaped footprint: the depth of its back arm and its side arm, metres. */
  foot?: {back: number; side: number; u?: boolean};
  /** Soft (curtains): it overlaps nothing. */
  soft?: boolean;
  /** A built-in run along the walls (runs.ts). */
  run?: boolean;
  /** Snapped to a window, it is this much wider than the window, metres (curtains). */
  fit?: number;
  free?: boolean;
  /** It usually stands in the middle of a room: it snaps to a wall only when almost touching it. */
  loose?: boolean;
  /** Never shown in the picker (the 'parts' entry). */
  hidden?: boolean;
}

// ---------- the plan file: lights ----------

/** How a light was given by HA or the demo: points or a strip. */
export type LightKind = 'point' | 'strip';

/** What a fixture is (fixtures.ts FORMS). */
export type LightForm = 'ceiling' | 'pendant' | 'spots' | 'line' | 'strip' | 'wall' | 'lamp';

/**
 * A lamp on the plan (plan.lights[]): an HA light (or a relay with a light behind it) and where it is. The saved entry is merged
 * with HA's on load (ha.ts mergePlanLights): name, entity and area always come from HA.
 */
export interface PlanLight {
  /** An HA light: its entity id without "light."; a relay: 'relay_' + the switch's entity id. */
  id: string;
  /** 'light.…', or 'switch.…' for a relay. */
  entity?: string;
  name?: string;
  /** Its HA area id. */
  area?: string | null;
  /** '#rrggbb', its light's colour in 3D. */
  color?: string;
  /** A model name to guess the fixture from. */
  model?: string;
  /** An HA light group: its members' entity ids. */
  members?: string[];
  /** A switch marked "It's a light". */
  relay?: boolean;
  /** A wall switch's backlight marked "It's a light" (it is no lamp of the plan until then: switch-light.ts). */
  backlight?: boolean;
  /**
   * The AI build put it in a room no lamp was seen in (a ceiling light in the middle): not a lamp of the home, a stand-in for
   * one. Any HA light placed in its room takes it off the plan, whatever its form (light-place.ts).
   */
  guessed?: boolean;
  kind?: LightKind;
  /** None in older plans: fixtures.ts formFor guesses it from kind and h. */
  form?: LightForm;
  /**
   * The form's option: spots 'grid' | 'row' | 'ring' | 'free'; line 'along' | 'across' | 'frame' | 'free'; strip 'top' |
   * 'floor' | 'plinth' | 'under' | 'bed'; lamp 'floor' | 'table'.
   */
  opt?: string;
  /**
   * A pendant's shade ('dome', 'metal', 'globe', 'woven', 'chandelier', 'cage', 'cone', 'paper'; none: from the name), a
   * floor or a table lamp's look ('drum', 'pleated', 'tripod', 'mushroom', 'globe', 'task'; none: the drum) or a line light's
   * body ('white', 'black'; none: from the name).
   */
  shade?: string;
  /**
   * '#rrggbb', the colour of the fitting's body: what does not glow — the cord, the canopy, a metal or rattan shade, a line
   * light's rail, a lamp's stand and base, a wall plate, a spot's ring (fixtures.ts BODY_COLORS); none: as the form draws it.
   */
  body?: string;
  /** Metres above the floor (a table lamp: its bulb); a lamp from HA has none until it is placed. */
  h?: number;
  /** How many points (ceiling, pendant, spots, wall). */
  count?: number;
  /** The point lights' centres. */
  points: Point[];
  /** The line or strip pieces. */
  segments: Segment[];
  /** The room it is in; null: not on the plan. */
  room?: string | null;
  placed?: boolean;
  /** Its state in the demo (HA's own state elsewhere); read as on !== false. */
  on?: boolean;
  /** Placed by a guess, not by hand. */
  auto?: boolean;
  /** Placed during the guided steps, its room not confirmed yet. */
  draft?: boolean;
  /** "Not on the plan" on purpose. */
  skip?: boolean;
  /** Part of another fixture: that light's id (this one has no points or segments of its own). */
  with?: string;
  /** 1: a strip already rebuilt as one line round the contour. */
  loop?: number;
  /**
   * Before the guided steps changed it: the room part it was asked about (k: the room id and its first corner) and the light's
   * own fields as JSON of [key, value] pairs (s).
   */
  was?: {k?: string | null; s: string};
  /**
   * The lamps the AI build saw (lights without an entity, D-091) whose place this HA light took (light-place.ts), as they
   * were: they come back when it leaves that place.
   */
  seen?: SeenLamp[];
}

/** A lamp the AI build saw, kept inside the HA light that took its place (PlanLight.seen). */
export type SeenLamp = Omit<PlanLight, 'seen' | 'was' | 'draft'>;

// ---------- the plan file: sensors and devices ----------

/** A reading written on a room's wall (plan.sensors[], D-033). */
export interface PlanSensor {
  id: string;
  /** 'sensor.…' */
  entity: string;
  room: string;
  /** Pinned to this point of the room's outline; none: placed in the room's row. */
  at?: Point;
  /** Hangs below this sensor (its id) in a column. */
  under?: string;
  /** How much its label was squeezed when it was pinned (below 1). */
  sc?: number;
  /** The digits' size (0.75 … 2); none: 1. */
  k?: number;
  /** Its own caption. */
  label?: string;
  /** The digits' colour, '#rrggbb'. */
  c?: string;
  /** A plate behind its label, its colour '#rrggbb'; none: no plate, the digits right on the wall. */
  bg?: string;
}

/** An HA device in the model (plan.devices[], D-048): an air conditioner or a cover on an item, a contact sensor on an opening. */
export interface PlanDevice {
  id: string;
  /** 'climate.…', 'fan.…', 'humidifier.…', 'cover.…' or 'binary_sensor.…' */
  entity: string;
  /** The climate appliance or window covering. */
  furn?: string;
  /** A heated floor follows the room outline. */
  floorRoom?: string;
  /** The opening a contact sensor is on. */
  opening?: string;
  /** The item was made together with the device: unplacing the device removes it too. */
  made?: boolean;
}

/**
 * What a Home Assistant switch powers (core/switches.ts): a light, a TV or computer, ventilation (a hood, an extractor fan),
 * heating (a towel rail, a radiator, a heated floor), the laundry or dishes, a water heater, a kitchen appliance, an air
 * purifier or humidifier, a fridge or freezer, the network, a pump or watering, an aquarium, or something else.
 */
export type SwitchKind =
  | 'light'
  | 'media'
  | 'vent'
  | 'heat'
  | 'laundry'
  | 'boiler'
  | 'kitchen'
  | 'air'
  | 'cold'
  | 'network'
  | 'water'
  | 'aquarium'
  | 'other';

/**
 * What the owner told of a Home Assistant switch (plan.switches[]): what it powers, whether to ask before it is turned off,
 * and the item on the plan it powers. A switch with nothing told has no entry: its kind is guessed from its name and icon.
 */
export interface PlanSwitch {
  /** 'switch.…' */
  entity: string;
  /** What it powers, as the owner chose; none: guessed each time. */
  kind?: SwitchKind;
  /** Ask before it is turned off, as the owner set it; none: by its kind (a fridge, the network, an aquarium ask). */
  ask?: boolean;
  /** The item on the plan it powers (a towel rail, a hood): in 3D the item shows whether the switch is on. */
  furn?: string;
  /** Its item was put on the plan for it (its kettle): taking the switch off the plan takes the item away too. */
  made?: boolean;
  /** Where its icon stands on the plan, metres, for a switch of nothing the catalog has (a pump): on or off in 3D. */
  at?: Point;
}

// ---------- the plan file: the plan ----------

/** A step of the guided path (wizard-path.ts) and how far it is. */
export type OnboardingStepId =
  'rect' | 'split' | 'open' | 'names' | 'furniture' | 'lights' | 'devices' | 'sensors';
export type OnboardingStatus = 'in_progress' | 'confirmed' | 'deferred';

/** What one Preview scene does with one device: keyed 'light:<plan light id>', 'cover:<entity>' or 'ac:<entity>'. */
export interface SceneSetting {
  action: 'on' | 'off' | 'open' | 'close';
}

export type SceneId = 'home' | 'away' | 'night';

/** A card of a Preview dashboard: a built-in one by its id, or a favourites card of entities. */
export type PanelCard =
  {id: string; type?: undefined} | {id: string; type: 'entities'; title?: string; entities: string[]};

/** How a thermostat or an air conditioner is shown on a card: one line, or its whole remote with the dial. */
export type ClimateCardView = 'row' | 'dial';

/** A Preview dashboard's layout (look/layout.ts): the cards in order and the built-in ones taken away. None: the default. */
export interface PanelLayout {
  cards: PanelCard[];
  removed?: string[];
  /** The view chosen for a climate device, by its entity id; one that is not here follows the card (look/layout.ts). */
  views?: Record<string, ClimateCardView>;
}

/** One's own view for a press on the dashboard (D-162, press-view.ts): where the camera goes, and how it gets there. */
export interface PressView {
  /** Where the camera flies, its target `t` counted from the middle of the floor of the room that keeps it. */
  view: HomeView;
  /** Which way the home turns on the way there; none: the shortest. */
  turn?: 'left' | 'right';
  /** How fast; 'cut': at once, with no flight; none: as usual. */
  pace?: 'slow' | 'fast' | 'cut';
}

/** The home view in 3D (scene.ts): the camera's target in three.js space (y up, z = −plan y), its angles and the frame. */
export interface HomeView {
  t: Vec3;
  /** Radians: round the vertical, and down from it. */
  theta: number;
  phi: number;
  /** The frame [w, h] in metres. */
  fit: [number, number];
}

/** The plan file (D-005): plain JSON, saved by the editor and by the HA integration. Every list is there after migrate. */
export interface Plan {
  /**
   * The format the plan is in (plan-format.ts PLAN_VERSION, D-121); a file without one is version 0. After migrate it is
   * PLAN_VERSION, or higher for a plan from a newer editor (shown, never saved).
   */
  version: number;
  /** The project's own id ('plan_…'); migrate gives a plan one, an empty plan has none yet. */
  id?: string;
  name?: string;
  rooms: Room[];
  openings: Opening[];
  furniture: FurnitureItem[];
  lights: PlanLight[];
  sensors: PlanSensor[];
  /** HA sensors marked "Don't show": their entity ids. */
  sensorSkip: string[];
  devices: PlanDevice[];
  /** What the owner told of Home Assistant's switches (core/switches.ts); none: nothing told yet. */
  switches?: PlanSwitch[];
  /**
   * The plan's walls, metres: the exterior thickness (none: geometry.ts OUTER), the partitions' (none: 10 cm) and the height from
   * the floor to the ceiling, the floor's default (none: geometry.ts WALL.height, 2.6 m; ceilingOf).
   */
  wall?: {outer?: number; inner?: number; height?: number};
  /** The area from the documents, m². */
  docArea?: number;
  /** The documents' area includes the balcony. */
  docBalcony?: boolean;
  /**
   * How the plan was scaled: from the drawn rectangle, from the rooms' area, from a wall's length, or (a floor of a home of
   * several, D-145) from the floor next to it, whose outline it took.
   */
  scaleBy?: 'rect' | 'rooms' | 'wall' | 'floor';
  onboarding?: {steps: Partial<Record<OnboardingStepId, OnboardingStatus>>};
  /** Preview scenes' settings (look/scenes.ts). */
  scenes?: Partial<Record<SceneId, Record<string, SceneSetting>>>;
  /** The project's 3D environment. Island includes the night herd unless only stars were chosen. */
  environment?: Environment;
  /** Show weather on this island. Enabled unless explicitly turned off. */
  islandWeather?: boolean;
  /** Fixed lighting or minutes from midnight at home. Absent follows the sun. */
  islandTime?: IslandTime;
  /** The scene alone uses this condition. Absent follows Home Assistant. */
  islandCondition?: IslandCondition;
  /** Occasional festive sleigh flights, off unless explicitly enabled. */
  islandSleigh?: boolean;
  /** Recurring holiday decorations, using the calendar at home. */
  islandHolidays?: IslandHolidays;
  /** Compass north clockwise from the top of the plan, in degrees. No home coordinates in the file. */
  north?: number;
  /** Additional named views of this plan. The main dashboard keeps its original settings. */
  dashboards?: Dashboard[];
  /** The overview dashboard's layout (look/layout.ts). */
  panel?: PanelLayout;
  /** The home view in 3D, as the card opens it. */
  view?: HomeView;
  /**
   * The AI build this home came from and the version taken (D-129): a fix of one of its pins is offered to it later. In a home
   * of several floors each floor has its own: the one its build was for (core/floor-build.ts).
   */
  source?: PlanSource;
  /**
   * A home of more than one floor (D-145): the floor the plan's own lists are (its name, level, Home Assistant floor), and the
   * other floors, each with lists of its own (core/storeys.ts). None: a home of one floor, as every plan before.
   */
  storey?: StoreyFacts;
  storeys?: Storey[];
  /** Kept for older projects. Every plan can have a roof. */
  dwelling?: Dwelling;
  /** The main roof and the default for detached buildings (core/roof-shape.ts). None: no roof. */
  roof?: RoofPlan;
  /** Settings for buildings detected from the walls. Absent on plans with shared finishes. */
  buildings?: BuildingSettings[];
  /** Exterior lights anchored to the outer face of a room wall on any floor. */
  facadeLights?: FacadeLight[];
  /** One lot in the same metre coordinates as every floor. */
  yard?: Yard;
}

export interface Yard {
  boundary: Point[];
  surface: string;
  fences: string[];
  height: number;
  stonePosts: boolean;
  /** Metres and post style in boundary order, only when sides differ. Otherwise use height and stonePosts. */
  sideHeights?: number[];
  sideStonePosts?: boolean[];
  gates: YardGate[];
  beds: YardBed[];
  plants: YardPlant[];
}

export interface YardGate {
  edge: number;
  /** Centre and clear width in metres along this side. */
  at: number;
  width: number;
  kind: string;
  reverse?: boolean;
  entity?: string;
  /** Unlinked position in percent. */
  open?: number;
}

export interface YardBed {
  polygon: Point[];
  surface: string;
  /** A ramp down to a lower level (a garage driveway): the polygon's edge `edge` is the low one, `drop` metres below the yard. */
  ramp?: {edge: number; drop: number};
}

export interface YardPlant {
  /** A car's body and finish, using the same catalog keys as indoor furniture. */
  v?: string;
  color?: string;
  vehicle?: VehicleLinks;
  id: string;
  model: string;
  point: Point;
  scale: number;
  rotation: number;
  entity?: string;
  /** The user's own model (model 'parts', custom-models.ts): the thing itself, so the plan is drawn without its catalog. */
  parts?: PartsItem;
  /** The user's own model's name. */
  name?: string;
}

export interface FacadeLight {
  id: string;
  kind: string;
  floor: string;
  room: string;
  edge: number;
  /** Fraction along the edge, mounting centre above that floor in metres. */
  at: number;
  height: number;
  span?: number;
  body?: string;
  /** Degrees from the outward normal, elevation above horizontal, and full beam angle. */
  yaw?: number;
  tilt?: number;
  yaw2?: number;
  tilt2?: number;
  spread?: number;
  /** Throw in metres, output and dimmer in percent. */
  range?: number;
  intensity?: number;
  brightness?: number;
  kelvin?: number;
  tint?: string;
  entity?: string;
  motion?: string;
}

export type Environment = 'standard' | 'island' | 'island-stars';

export interface IslandHolidays {
  enabled: boolean;
  /** Inclusive month and day, MM-DD. An end before the start spans New Year. */
  from: string;
  to: string;
}

export type IslandTime = 'day' | 'night' | number;
export type IslandCondition = 'sunny' | 'cloudy' | 'rainy' | 'snowy' | 'fog';

export interface Dashboard {
  id: string;
  name: string;
  environment: Environment;
  islandWeather?: boolean;
  /** Fixed lighting or minutes from midnight at home. Absent follows the sun. */
  islandTime?: IslandTime;
  /** The scene alone uses this condition. Absent follows Home Assistant. */
  islandCondition?: IslandCondition;
  islandSleigh?: boolean;
  /** Recurring holiday decorations, using the calendar at home. */
  islandHolidays?: IslandHolidays;
}

/** A flat in a building, or a house of its own. */
export type Dwelling = 'flat' | 'house';

/** A roof's form: gable (the wings' ends upright), hip (sloping on every side), shed (one slope), flat (with a parapet). */
export type RoofForm = 'gable' | 'hip' | 'shed' | 'flat';

/**
 * What covers a roof's slopes (core/roof-coverings.ts): asphalt shingles, clay tiles, concrete tiles, metal tiles (steel
 * sheets pressed as rows of tiles), a box-profile sheet (trapezoid ribs), standing-seam metal, a corrugated sheet (waves:
 * fibre cement, bitumen or steel) or slate.
 */
export type RoofCovering =
  'shingles' | 'tiles' | 'concrete' | 'metalTiles' | 'profiled' | 'metal' | 'corrugated' | 'slate';

/**
 * A wing's end: upright (a gable), sloping (a hip), a gable with its top sloping (a half-hip), or a hip with its top upright
 * (a Dutch gable).
 */
export type RoofEndKind = 'gable' | 'hip' | 'halfHip' | 'dutch';

/** What a flat roof's deck is: bitumen, a light membrane, gravel, or plants (sedum). */
export type RoofDeck = 'bitumen' | 'membrane' | 'gravel' | 'green';

/**
 * A roof an outdoor room has of its own, on posts (core/roof-canopy.ts): one slope falling away from the house, or a flat one.
 * Its covering is the house's roof's.
 */
export interface OwnRoof {
  form: 'shed' | 'flat';
  /** The slope, degrees (none: the usual one, gentler over a deep terrace). */
  pitch?: number;
  /** It slopes down to the room's side nearest to this point (none: away from the house). */
  low?: Point;
}

export interface BuildingSettings {
  /** A room on the footprint identifies it even if it moves or grows another floor. */
  floor: string;
  room: string;
  main?: boolean;
  name?: string;
  /** No value follows the main roof, null leaves this building open. Solar belongs to the site. */
  roof?: Omit<RoofPlan, 'solar'> | null;
  facade?: string;
  /** Height of the walls on this building's highest floor, metres. */
  height?: number;
}

/** The roof as the person sets it (modes/roof.ts); its shape follows the walls (core/roof-shape.ts). */
export interface RoofPlan {
  form: RoofForm;
  /** The slope, degrees (none: the form's usual one). */
  pitch?: number;
  /** How far the eaves reach past the walls, metres (none: the form's usual). */
  overhang?: number;
  /** What covers the slopes (none: clay tiles). */
  covering?: RoofCovering;
  /** The covering's colour, '#rrggbb' (none: the covering's usual one). */
  color?: string;
  /** A flat roof's deck (none: bitumen). */
  deck?: RoofDeck;
  /**
   * A gable or hip roof broken (gambrel, mansard): each slope steep up to a break, gentle above it (`pitch` is the gentle
   * one), for an attic room under it.
   */
  broken?: boolean;
  /**
   * Wing ends set apart from the form: the end nearest to `at` (plan metres, the middle of its wall). Kept by place, so they
   * stay with their wall while the plan is edited.
   */
  ends?: {at: Point; kind: RoofEndKind}[];
  /**
   * A gable or hip roof's fronts its ridge is turned to, against its usual way along the longer side: each stands upright, a
   * gable. A point on each (the middle of its line, plan metres), kept by place like `ends` (core/roof-facade.ts).
   */
  gables?: Point[];
  /**
   * An outdoor room the roof covers (true) or leaves open (false) against the usual (one with walls all round covered; one
   * with a railing at some edge, or a garden, open), by "floor id/room id" (core/roof.ts roomKey).
   */
  rooms?: Record<string, boolean>;
  /** The outdoor rooms with a roof of their own (a porch's, a balcony's), by the same key; the house's roof leaves them open. */
  own?: Record<string, OwnRoof>;
  /** A shed roof: it slopes down to the wall nearest to this point (none: the longest wall). */
  low?: Point;
  /** The solar panels on it, and Home Assistant's sensors of what they make. */
  solar?: RoofSolar;
}

/**
 * What a block on the roof is made of, besides the usual solar panels: panels all black, or what heats water: flat collectors,
 * vacuum tubes, either with its tank on the roof over it, and black mats that warm a pool (core/solar-kinds.ts).
 */
export type SolarBlockKind = 'black' | 'plate' | 'tubes' | 'plateTank' | 'tubesTank' | 'pool';

/** Solar panels or collectors laid as one block on a slope or a flat roof (core/solar-panels.ts); its place follows the roof. */
export interface SolarBlock {
  /** None: the usual solar panels. */
  kind?: SolarBlockKind;
  /** Its middle, plan metres: it lies on the slope under this point, moved so that as many panels as can lie on it whole. */
  at: Point;
  /** Its rows up the slope, and the panels in a row. */
  rows: number;
  perRow: number;
  /**
   * Turned by this many quarters (none: 0). On a slope an odd number lays the panels on their long side; on a flat roof the
   * rows face another side of the house than the one nearest to the south.
   */
  turn?: number;
}

/** The home's solar panels and collectors, and what they make. */
export interface RoofSolar {
  blocks: SolarBlock[];
  /** The sensor of the power they make now (none: Home Assistant's Energy dashboard's). */
  power?: string;
  /** The sensor of the energy they make (none: the Energy dashboard's). What it counted since midnight is shown. */
  energy?: string;
  /** The temperature of the water the collectors heat: its sensor, or a water heater. */
  water?: string;
  /** The sensor of the temperature of the collectors themselves. */
  collector?: string;
}

/**
 * What a floor of the home is, apart from what stands on it: its id, its name ("Ground floor"), its level (0 the entrance
 * floor, 1 the one above, -1 a basement: the order they stack in) and the Home Assistant floor it is.
 */
export interface StoreyFacts {
  id: string;
  name: string;
  level: number;
  /** Home Assistant's floor (floor_id): its areas are the ones offered for this floor's rooms. */
  haFloor?: string;
}

/**
 * The parts of a plan each floor has its own of: what stands on it, its walls (thickness, ceiling height), its own home view in
 * 3D, how far its setup has got, and the AI build it came from (core/storeys.ts).
 */
export type StoreyPart =
  | 'wall'
  | 'view'
  | 'rooms'
  | 'openings'
  | 'furniture'
  | 'lights'
  | 'sensors'
  | 'sensorSkip'
  | 'devices'
  | 'switches'
  | 'onboarding'
  | 'docArea'
  | 'docBalcony'
  | 'scaleBy'
  | 'source';

/** A floor of the home other than the one the plan's own lists are: its facts and its own lists. */
export type Storey = StoreyFacts & Pick<Plan, StoreyPart>;

/** Where an AI-built home came from: the build, and the round of it the home was taken after (0: before any round). */
export interface PlanSource {
  build: string;
  round: number;
  /** The home's rooms and walls as it came into the editor (core/ai-fix.ts): what the user changed since is told by them. */
  prints?: ContentPrints;
  /**
   * A floor of a home of several built by AI (core/floor-build.ts): how far, in metres, the floor stands from where its build
   * put it, lined up over the floor next to it. What goes to the build and comes from it is moved by it. None: not lined up
   * yet (a home of one floor never is).
   */
  shift?: Vector;
  /** Turned, radians counterclockwise round the build's origin, before the shift: its drawing was turned (core/floor-build.ts). */
  turn?: number;
}

/** Short prints of a home's contents: each room's (furniture, lights, finishes) by its id, and the walls and openings. */
export interface ContentPrints {
  rooms: Record<string, string>;
  walls: string;
}

/**
 * A plan as migrate takes it (a file, an older editor, the AI build): any field may be missing, and an opening may be given by
 * its ends only.
 */
export interface PlanInput extends Partial<Omit<Plan, 'openings'>> {
  openings?: OpeningInput[];
}

/**
 * The parts of a plan the room, wall and opening edits read. Functions that read only these take PlanCore, so a test can hand
 * them a bare {rooms, openings, furniture, lights}; a whole Plan is one too.
 */
export type PlanCore = Pick<Plan, 'rooms' | 'openings' | 'furniture' | 'lights' | 'wall'>;

// ---------- what the plan's geometry gives back ----------

/** A problem that keeps the plan from being built (geometry.ts validate): the room, the other room it overlaps, the message. */
export interface PlanProblem {
  room: string;
  other?: string;
  text: string;
}

/** Which way an exterior wall's outer face points: south, east, north, west. The 3D view hides the side facing the camera. */
export type FacadeSideId = 'S' | 'E' | 'N' | 'W';

/** A band of wall between two heights; `last` is the top band (its top face shows). */
export interface WallBand extends Prism {
  facade?: string;
  last: boolean;
}

/** The exterior walls on one side of the building: their shape on the plan and their bands up the height. */
export interface FacadeSide {
  id: FacadeSideId;
  shape: MultiPolygon;
  bands: WallBand[];
}

/** A glass railing's pane: along a..b on the plan, from `bottom` to `top` metres. */
export interface GlassRail {
  a: Point;
  b: Point;
  bottom: number;
  top: number;
}

/** A piece of a staircase's footprint and how high the staircase's underside is over it (stairs.ts stairSlices). */
export interface StairSlice {
  /** The piece on the plan: one step of a flight, or a landing. */
  ring: Point[];
  /** Its underside over the floor, metres: a wall under the staircase goes up to here and no higher. */
  top: number;
}

/** The walls built from the room outlines (geometry.ts buildPlan2d). */
export interface WallPlan {
  /** The whole building on the plan, walls included. */
  footprint: MultiPolygon;
  /** Partitions: always shown. */
  interior: WallBand[];
  /** Exterior walls by the side they face. */
  sides: FacadeSide[];
  /** Parapets under the railings: never hidden. */
  rails: WallBand[];
  glassRails: GlassRail[];
  /** For each opening handed in: the side whose wall holds most of it (its glass hides with that side), or null. */
  openingSide: Array<FacadeSideId | null>;
  /** The rounding the build succeeded with (1000: 1 mm). */
  step: number;
  /** How high the walls go: the plan's ceiling, metres (geometry.ts ceilingOf). */
  height: number;
  /** Where an exposed ceiling has a different height. */
  ceilings?: {footprint: MultiPolygon; height: number}[];
  /** The plan's staircases cut into steps and landings (plan-scene.ts planWalls): the 3D draws the walls under them up to their underside. */
  stairs?: StairSlice[];
}

/** Edge j of a room: the room and the edge's index (the edge runs from corner j to corner j + 1). */
export type EdgeRef = [Room, number];

/** A room edge with its geometry (plan.ts roomEdges): ends, length, unit direction u and the inward normal n. */
export interface RoomEdge {
  room: Room;
  i: number;
  a: Point;
  b: Point;
  l: number;
  u: Vector;
  n: Vector;
}

/** The wall at edge i of a room (plan.ts wallInfo). */
export interface WallInfo {
  room: Room;
  i: number;
  a: Point;
  b: Point;
  u: Vector;
  /** Outward from the room. */
  n: Vector;
  /** The edges on this side of the wall (this one first) and on the other side (the neighbours'). */
  A: EdgeRef[];
  B: EdgeRef[];
  /** Between rooms (it has edges on the other side). */
  interior: boolean;
  /** The gap between the two sides, metres. */
  gap: number;
  /** Taken away (room.wt[i] is 0). */
  open: boolean;
  /** A railing's height in place of the wall; 0: a wall. */
  rail: number;
  /** The wall's thickness, metres. */
  t: number;
}

/** The stretch of a wall under one point (plan.ts wallAt): only the part shared with one neighbour. */
export interface WallStretch extends WallInfo {
  /** The neighbour across this stretch; null: an exterior stretch. */
  neighbor: Room | null;
  /** [from, to] metres along the edge from its start. */
  seg: [number, number];
}

/** What settleRoom moved: edge i by d metres along its outward normal, to leave a partition ('gap') or to line up ('align'). */
export interface SettleMove {
  i: number;
  d: number;
  kind: 'gap' | 'align';
}

/** One part of a split outline (plan.ts splitPolygon): its corners and its per-edge values; the last edge is the split. */
export interface SplitPart {
  pts: Outline;
  /** wt, wf, rail and wp of each edge. */
  ws: Array<number | null>;
  fs: Array<EdgeFinish | null>;
  rs: Array<number | null>;
  ps: Array<WallPiece[] | null>;
}

/** A room divided by its zone (plan.ts zoneParts): the chord across, its direction and normal, and the two parts. */
export interface ZoneParts {
  ch: Segment;
  d: Vector;
  n: Vector;
  /** The zone's part, and the rest (room.area). */
  zone: Outline;
  main: Outline;
}

// ---------- what placing furniture and lights gives back (layout.ts) ----------

/** A rectangle in an item's own axes: [x0, x1, z0, z1], metres from its centre (x along its width, z towards its front). */
export type FootRect = [number, number, number, number];

/** An item's outline on the plan and its front side (for an L-shaped item, the inner corner). */
export interface ItemOutline {
  pts: Outline;
  front: Point[];
}

/**
 * Where an item goes when it snaps to a wall: its centre and rotation; the wall to highlight; the guide through the middle of
 * the wall or a window, or along a neighbour's edge; the window's width when it is centred on one. Free placement: x, y, rot.
 */
export interface WallSnap {
  x: number;
  y: number;
  rot: number;
  wall?: Segment;
  mid?: Segment | null;
  edge?: Segment | null;
  win?: number | null;
}

/** A guide line a light point snapped to: the vertical line x or the horizontal line y. */
export type LightGuide = {x: number} | {y: number};

/** Where a light point goes and the guides it snapped to. */
export interface LightSnap {
  p: Point;
  guides?: LightGuide[];
}

/** A strip along a wall: its room and its two ends. */
export interface WallStrip {
  room: string;
  seg: Segment;
}

// ---------- pieces of finish (pieces.ts) ----------

/** A finish to draw: its key and the overrides that are well formed. Tint null: the finish's own colour. */
export interface Finish extends FinishPattern {
  k: string;
  tint?: string | null;
}

/** A well-formed wall piece: from and to along the edge (fractions), bottom and top (metres; Infinity: up to the ceiling). */
export interface EdgePiece {
  from: number;
  to: number;
  bottom: number;
  top: number;
  finish: Finish;
}

/** One finish up a wall, from bottom to top metres (the last one goes on to the ceiling: Infinity). */
export interface FinishBand {
  bottom: number;
  top: number;
  finish: Finish;
}

/** A stretch of an edge (fractions from and to) with the same finishes up the wall. */
export interface EdgeRun {
  from: number;
  to: number;
  bands: FinishBand[];
}

/** A floor piece cut to its room: rings (the outer one first, then holes; not closed), the finish key, the tint, the pattern. */
export interface FloorPieceShape {
  rings: Outline[];
  k: string;
  tint: string | null;
  /** Its pattern parameters that are well formed; none when it has none. */
  pattern?: FinishPattern;
}

// ---------- items from parts (parts.ts) ----------

/** A part after expanding repeats, with its path for messages ("parts[3].part#2": the 3rd entry, copy 2). */
export interface ExpandedPart {
  part: ShapePart;
  path: string;
}

/** The full check of an item from parts: errors stop drawing it, warnings do not; how many parts it has once checked. */
export interface ItemCheck {
  errors: string[];
  warnings: string[];
  parts?: number;
}

// ---------- trim (trim.ts) ----------

/** A piece of skirting, casing or sill; `opening`: the index of the opening a casing frames (null for skirting). */
export interface TrimBox extends Prism {
  opening: number | null;
  /** A casing's head: it lies along the wall, and the grain of its wood with it. */
  across?: boolean;
}

// ---------- the overview (overview.ts) ----------

/** A room's kind, from its name: for its icon and what the AI build calls it. */
export type RoomKind =
  | 'bath'
  | 'kids'
  | 'bed'
  | 'kitchen'
  | 'living'
  | 'hall'
  | 'balcony'
  | 'office'
  | 'dining'
  | 'dressing'
  | 'storage'
  | 'utility'
  | 'boiler'
  | 'garage'
  | 'room';

/**
 * A quantity a sensor shows (sensors.ts METRICS for room air, metricOf for the rest): its key ('t', 'h', 'co2', 'pm'; for other
 * sensors their class), HA device class, captions, how its number is written, whether a reading is plausible, and its level.
 */
export interface Metric {
  k: string;
  cls: string | null;
  label: string;
  name: string;
  /** The HA area setting that names this quantity's sensor. */
  area?: 'temperature_entity_id' | 'humidity_entity_id';
  text(value: number, unit?: string | null): string;
  sane?(value: number, unit?: string | null): boolean;
  /** 0 normal, 1 attention, 2 bad. */
  lvl(value: number): number;
  /** Not shown yet. */
  off?: boolean;
}

/** One quantity of a room's climate: the sensor, the number, how it is written and its level (Metric lvl). */
export interface ClimateReading {
  entity: string;
  v: number;
  text: string;
  lvl: number;
}

/** A room's climate by quantity key ('t', 'h', 'co2'); a quantity without a sensor or a number is missing. */
export type RoomClimate = Partial<Record<string, ClimateReading>>;

/** An air conditioner's or a thermostat's state for the controls (devices.ts acView); only ok and on when HA has none. */
export interface AcView {
  ok: boolean;
  on: boolean;
  /** HA's hvac mode ('cool', 'heat', 'off'…), its tone for colours and its name in the UI. */
  mode?: string;
  tone?: string;
  name?: string;
  /** The target and the current temperature, °; null: HA has none. */
  temp?: number | null;
  current?: number | null;
  min?: number;
  max?: number;
  step?: number;
  fan?: string;
  action?: string;
  modes?: string[];
}

/** A cover's state (devices.ts coverView): how open, 0–1 (pos: 0–100), and whether it is moving. */
export interface CoverView {
  ok: boolean;
  open: number;
  pos?: number;
  moving?: boolean;
  /** Moving, and toward closed (lowering, for a blind). */
  closing?: boolean;
}

/** A contact sensor's state (devices.ts contactView). */
export interface ContactView {
  ok: boolean;
  open: boolean;
}

/** An air conditioner or a heater in a room's area; `name` is its mode's name, `title` the appliance's. */
export type RoomAc = AcView & {entity: string; name: string; kind: 'ac' | 'heat'; title: string};

/** A cover in a room's area; blind: a roller or venetian blind, else curtains. */
export type RoomCover = CoverView & {entity: string; name: string; blind: boolean};

/**
 * A contact sensor in a room's area; cls: its device class (door, window…). A garage door's opener (D-148) is one too, with
 * `opener`: how far its door is open and whether it runs; its tile opens and shuts the door.
 */
export type RoomContact = ContactView & {
  entity: string;
  name: string;
  cls?: string | null;
  opener?: CoverView;
};

/** The HA devices of a room's area (D-048), whether or not they are in the model. */
export interface RoomDevices {
  air?: HaDevice[];
  acs: RoomAc[];
  covers: RoomCover[];
  contacts: RoomContact[];
  /** The switches of the room's area that are not its lights (core/switches.ts roomSwitches). */
  switches: RoomSwitch[];
}

/** A switch on a room's page: its entity, name and kind, what it shows now, and whether it asks before turning off. */
export interface RoomSwitch {
  entity: string;
  name: string;
  /** What it powers; null: not known. */
  kind: SwitchKind | null;
  /** The dashboard's icon (look/icons.ts). */
  icon: string;
  /** Home Assistant answers for it. */
  ok: boolean;
  on: boolean;
  /** What its device draws now, W; null: no power sensor, or no reading. */
  watts: number | null;
  ask: boolean;
}

/** A lamp of a room in the overview. */
export interface OverviewLamp {
  id: string;
  name: string;
  form: LightForm;
  on: boolean;
}

/** A room of the home overview (overview.ts): its name, kind, outline, climate, lamps (how many on) and devices. */
export interface OverviewRoom {
  buttonOrder?: number;
  id: string;
  name: string;
  kind: RoomKind;
  poly: Outline;
  climate: RoomClimate;
  lamps: OverviewLamp[];
  lit: number;
  dev: RoomDevices;
}

// ---------- Home Assistant: the hass object ----------
// What the editor reads of the `hass` object Home Assistant hands to the panel and the card (ha-live.ts, ha-panel.ts, card.ts,
// card-main.ts). Only the fields the code reads; HA's own object has many more.

/** hass.locale: the HA user's number and time formats, as i18n.ts setFormats reads them. */
export interface HassLocale {
  language?: string;
  /** 'language' (the default), 'system', 'comma_decimal', 'decimal_comma', 'space_comma', 'quote_decimal' or 'none'. */
  number_format?: string;
  /** 'language' (the default), 'system', '12' (HA's am_pm) or '24'. */
  time_format?: string;
}

/** An entity's attributes; the ones the code reads are named, the rest are open. */
export interface HassAttributes {
  /** Home zone. */
  latitude?: number;
  longitude?: number;
  friendly_name?: string;
  /** The icon Home Assistant shows ('mdi:kettle'): the owner's own, copied into the state. */
  icon?: string;
  /** The demo layer passes its sensors' null unit and class on as they are. */
  unit_of_measurement?: string | null;
  device_class?: string | null;
  /** A light group: its members' entity ids. */
  entity_id?: string[];
  /** climate */
  percentage?: number;
  percentage_step?: number;
  preset_mode?: string;
  preset_modes?: string[];
  direction?: string;
  oscillating?: boolean;
  humidity?: number;
  current_humidity?: number;
  min_humidity?: number;
  max_humidity?: number;
  target_humidity_step?: number;
  mode?: string;
  available_modes?: string[];
  action?: string;
  hvac_modes?: string[];
  hvac_action?: string;
  temperature?: number;
  current_temperature?: number;
  min_temp?: number;
  max_temp?: number;
  target_temp_step?: number;
  temperature_unit?: string;
  target_temp_low?: number;
  target_temp_high?: number;
  swing_mode?: string;
  swing_modes?: string[];
  swing_horizontal_mode?: string;
  swing_horizontal_modes?: string[];
  fan_mode?: string;
  fan_modes?: string[];
  /** light: 0–255, reported only while it is on */
  brightness?: number;
  /** light: 'onoff', 'brightness', 'color_temp', 'hs', 'rgb'…; anything but 'onoff' can be dimmed */
  supported_color_modes?: string[];
  rgb_color?: number[];
  color_temp_kelvin?: number;
  min_color_temp_kelvin?: number;
  max_color_temp_kelvin?: number;
  /** light: the effects it can play ("Night Light", "Party"…) */
  effect_list?: string[];
  color_mode?: string;
  /** cover or valve: 0 closed … 100 open */
  current_position?: number;
  /** camera: the frame's path (ha.url makes it a full URL) */
  entity_picture?: string;
  /** a bit set of what the entity can do (vacuum: pause 4, return home 16, start 8192) */
  supported_features?: number;
  /** weather */
  apparent_temperature?: number;
  /** sun.sun: ISO times */
  next_rising?: string;
  next_setting?: string;
  [name: string]: unknown;
}

/** An entity's state, as hass.states[entity_id] holds it (and as the demo HA layer makes it). */
export interface HassEntityState {
  /** hass.states entries have it; the demo's do not. */
  entity_id?: string;
  /** 'on', 'off', 'unavailable', 'unknown', a number as text, 'open', 'cleaning', 'below_horizon'… */
  state: string;
  attributes: HassAttributes;
  /** ISO time; the demo's lamps have none. */
  last_changed?: string;
  last_updated?: string;
  /** Who made the last change (hass.states has it; the demo does not): a person (user_id), an automation's run (parent_id). */
  context?: {id?: string; parent_id?: string | null; user_id?: string | null};
}

/** An entity registry entry (hass.entities[entity_id]). */
export interface HassEntityEntry {
  entity_id: string;
  device_id?: string | null;
  area_id?: string | null;
  name?: string | null;
  hidden?: boolean;
  /** 'config' or 'diagnostic' for service entities, which the editor leaves out. */
  entity_category?: string | null;
  /** The integration that made it ('met' for the met.no weather). */
  platform?: string;
  /** The icon the owner gave it ('mdi:kettle'). */
  icon?: string | null;
}

/** A device registry entry (hass.devices[device_id]). */
export interface HassDeviceEntry {
  id?: string;
  area_id?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  /** Its name, as its integration gave it and as the owner renamed it. */
  name?: string | null;
  name_by_user?: string | null;
}

/** An area registry entry (hass.areas[area_id]). */
export interface HassAreaEntry {
  area_id: string;
  name: string;
  /** The floor the area is on (HA's floor registry), if any. */
  floor_id?: string | null;
  /** The area's own sensors, set in HA's area settings. */
  temperature_entity_id?: string | null;
  humidity_entity_id?: string | null;
}

/** A floor registry entry (hass.floors[floor_id]): its name and level (0 ground, 1 above, −1 a basement; may be unset). */
export interface HassFloorEntry {
  floor_id: string;
  name: string;
  level?: number | null;
}

/** A floor of the home in Home Assistant, as the editor lists them (HaLayer.floors): the top one first. */
export interface HaFloor {
  floor_id: string;
  name: string;
  level: number | null;
}

/** A WebSocket message to Home Assistant: its type and its own fields. */
export interface HassMessage {
  type: string;
  [field: string]: unknown;
}

/** The parts of HA's `hass` object the editor uses. Answers from HA are unknown until checked. */
export interface Hass {
  states: Record<string, HassEntityState>;
  /** The registries; missing until HA has loaded them. */
  areas?: Record<string, HassAreaEntry>;
  /** HA's floors (since 2024.4), by id. */
  floors?: Record<string, HassFloorEntry>;
  entities?: Record<string, HassEntityEntry>;
  devices?: Record<string, HassDeviceEntry>;
  callWS(message: HassMessage): Promise<unknown>;
  callService(domain: string, service: string, data?: Record<string, unknown>): Promise<unknown>;
  connection?: {
    subscribeMessage(onMessage: (message: unknown) => void, subscribe: HassMessage): Promise<() => void>;
  };
  fetchWithAuth(path: string, init?: RequestInit): Promise<Response>;
  hassUrl?(path?: string): string;
  /** Registered panels and dashboards by url path; only whether one exists is read. */
  panels?: Record<string, unknown>;
  config?: {
    unit_system?: {length?: string; temperature?: string};
    location_name?: string;
    latitude?: number;
    longitude?: number;
    time_zone?: string;
  };
  language?: string;
  locale?: HassLocale;
  themes?: {darkMode?: boolean};
  connected?: boolean;
  user?: {is_admin?: boolean};
}

// ---------- Home Assistant: the HA layer ----------
// The editor knows HA only through this object (editor/ha.ts describes each member): the demo one (ha.ts mockHA) until HA is
// connected, the real one (ha-live.ts liveHA) in the HA panel and the card. Members marked "live only" are missing in the demo.

/** An HA area as the layer lists it. The demo leaves the two sensor ids out rather than null. */
export interface HaArea {
  area_id: string;
  name: string;
  /** The Home Assistant floor the area is on (live HA only). */
  floor_id?: string | null;
  temperature_entity_id?: string | null;
  humidity_entity_id?: string | null;
}

/** A light entity as lights() lists it: not placed on the plan yet (haPlanLights makes a plan lamp of it). */
export interface HaLamp {
  /** The entity id without "light.". */
  id: string;
  entity: string;
  name: string;
  area: string | null;
  /** '#rrggbb', the light's colour in 3D. */
  color: string;
  /** A model name to guess the fixture from (fixtures.ts reads it; neither layer sets it yet). */
  model?: string;
  /** A light group: its members' entity ids. */
  members?: string[];
  /** The backlight of a wall switch's own panel (switch-light.ts isSwitchBacklight): not a lamp of the room. */
  backlight?: boolean;
  /** Demo only: a shape hint. */
  kind?: LightKind;
  /** Demo only: the mounting height, metres. */
  h?: number;
}

/** A switch entity (a relay that may have a light behind it). The live layer lists only switches with an area. */
export interface HaSwitch {
  entity: string;
  name: string;
  area: string | null;
  /** The icon Home Assistant shows for it ('mdi:kettle'): the owner's own, or its integration's. */
  icon?: string | null;
  /** Its device class is outlet: a plug or a socket, whatever is plugged in. */
  outlet?: boolean;
  /** Its device's name in Home Assistant ("Kitchen plug"). */
  device?: string | null;
  /** The power sensor (W) of its device, when the device has this one switch: what the switch powers draws now. */
  power?: string | null;
  /** An option of a richer device (an air conditioner's "Sleep", a camera's "Privacy"), not a thing of its own. */
  part?: boolean;
}

/** A numeric sensor (sensor domain) as sensors() lists it. */
export interface HaSensor {
  entity: string;
  name: string;
  /** The entity's area or its device's. */
  area: string | null;
  /** The device id (the demo: a demo device key). */
  device: string | null;
  /** device_class: 'temperature', 'humidity', 'carbon_dioxide', 'pm25', 'battery'… */
  cls: string | null;
  unit: string | null;
  /** entity_category: 'config' or 'diagnostic' for service sensors. */
  cat?: string | null;
  hidden?: boolean;
  /** Demo only (ha-demo.ts): the daily amount for energy sensors and the shape of the day's curve. */
  daily?: number;
  shape?: 'flat' | 'home' | 'day' | 'evening';
}

/**
 * A device for the model and Preview (D-048): climate, fan, humidifier, cover, camera, valve, vacuum, or a binary_sensor with class door, window,
 * garage_door, opening or moisture.
 */
export interface HaDevice {
  entity: string;
  name: string;
  area: string | null;
  /** The entity's domain: 'climate', 'fan', 'humidifier', 'cover', 'camera', 'valve', 'vacuum', 'binary_sensor'. */
  domain: string;
  /** device_class: for a cover 'curtain', 'blind', 'shade'…; for a binary_sensor 'door', 'window', 'moisture'…; for a valve 'water', 'gas'. */
  cls?: string | null;
  /** A leak sensor: the battery charge sensor and the "battery low" binary_sensor of the same device. */
  battery?: string;
  low?: string;
  /** Its HA device id (the real HA layer; the demo's devices have none): Preview's statistics group a device's entities by it. */
  device?: string;
}

/** Any entity, for "Favorites" in Preview. */
export interface HaEntityItem {
  entity: string;
  name: string;
  area: string | null;
  domain: string;
  /** Its device in Home Assistant (live only, when it has one). */
  device?: string;
  /** The demo layer lists its sensors' null class and unit as they are. */
  cls?: string | null;
  unit?: string | null;
}

/** One hour of the weather forecast; `at` in ms. */
export interface HaWeatherHour {
  at: number;
  condition: string;
  temperature: number;
}

/** The weather for the "Whole home" header; times in ms. The live layer has null where HA has no value. */
export interface HaWeather {
  entity: string;
  /** HA's condition: 'sunny', 'cloudy', 'rainy'… */
  condition: string;
  temperature: number | null;
  feels: number | null;
  hourly: HaWeatherHour[];
  sunrise: number | null;
  sunset: number | null;
}

/** What long-term statistics to fetch: times in ms. */
export interface HaStatisticsQuery {
  start: number;
  end: number;
  /** Five minutes: the ten days or so Home Assistant keeps them for. */
  period: '5minute' | 'hour' | 'day' | 'month';
  types: Array<'mean' | 'min' | 'max' | 'change'>;
}

/** One period of long-term statistics; times in ms, energy in kWh. */
export interface HaStatisticsRow {
  start: number;
  end: number;
  mean?: number | null;
  min?: number | null;
  max?: number | null;
  change?: number | null;
}

/** One change of state from the raw history: the state, and when (lu, seconds). */
export interface HaStateChange {
  s: string;
  lu: number;
}

/** A logbook entry (HA's logbook/get_events): what changed, when (seconds), and what caused it. */
export interface LogbookEntry {
  entity_id?: string;
  state?: string;
  when?: number;
  context_user_id?: string | null;
  context_event_type?: string;
  context_entity_id?: string;
  context_name?: string;
}

/** The HA "Energy" dashboard: the grid consumption statistics, the solar production and the devices it lists. */
export interface HaEnergyPrefs {
  grid: string[];
  /** Each solar source's energy statistic, and its power sensor where the dashboard has one (since HA 2025.12). */
  solar?: Array<{energy: string; power?: string}>;
  devices: Array<{statistic: string; name?: string; parent?: string}>;
}

/** The Home Twin dashboard in HA (D-059): whether it exists, make it (an administrator), go there. */
export interface HaBoard {
  exists(id?: string): boolean;
  add(title: string, id?: string): Promise<void>;
  open(id?: string): void;
}

/** The HA layer (editor/ha.ts describes each member). */
export interface HaLayer {
  /** The home's display unit exists even when no sensors are registered. */
  readonly temperatureUnit?: '°C' | '°F';
  /** Demo data: Preview shows "Demo". */
  demo: boolean;
  /** Live only: the registries are loaded (before that an empty area list does not mean the areas were deleted). */
  ready?(): boolean;
  /** Live only: HA handed a new hass object. */
  update?(hass: Hass): void;
  areas(): HaArea[];
  /** Live only: Home Assistant's floors, the top one first (none in HA, or demo data: an empty list). */
  floors?(): HaFloor[];
  lights(): HaLamp[];
  switches(): HaSwitch[];
  sensors(): HaSensor[];
  /** The only visible PM2.5 sensor on this appliance, if unambiguous. */
  pm25Sensor?(entity: string): string | undefined;
  /** A sensor's current number, or null (unavailable, unknown, not a number). */
  state(entity: string): number | null;
  entity(entity: string): HassEntityState | null;
  /** Readings changed; returns the unsubscribe function. */
  onState(listener: () => void): () => void;
  /** Areas or lamps changed; returns the unsubscribe function. */
  onChange(listener: () => void): () => void;
  /** A sensor's last 3 hours, a point every 5 minutes, the last one now; none: []. */
  history(entity: string): number[];
  weather(): HaWeather | null;
  /** The current condition alone, without fetching a forecast. */
  currentCondition?(): string | undefined;
  /** The live home, independent of the phone or tablet viewing it. */
  homeConfig?(): Hass['config'];
  sunEvents?(): Pick<HaWeather, 'sunrise' | 'sunset'>;
  /** The sun is below the horizon; the demo takes the time to check. */
  sunDown(now?: number): boolean;
  statistics(ids: string[], query: HaStatisticsQuery): Promise<Record<string, HaStatisticsRow[]>>;
  stateHistory(ids: string[], range: {start: number; end: number}): Promise<Record<string, HaStateChange[]>>;
  /** Live only: HA's logbook for these entities (what caused each change), for the notifications' history. */
  logbook?(ids: string[], range: {start: number; end: number}): Promise<LogbookEntry[]>;
  energy(): Promise<HaEnergyPrefs | null>;
  devices(): HaDevice[];
  entities(): HaEntityItem[];
  /** A command (hass.callService); resolves to whether it went through. */
  call(domain: string, service: string, data?: Record<string, unknown>): Promise<boolean>;
  /** Blink a lamp in the home; resolves to its entity id. */
  identify(entity: string): Promise<string>;
  /**
   * Set an entity's area (on its device when HA does not allow it on the entity). Both layers have it; the modes check for it
   * all the same.
   */
  setArea?(entity: string, area: string | null): Promise<void>;
  /** Live only: open the entity's card in HA. */
  moreInfo?(entity: string): void;
  /** Live only: the maker and model of the entity's device ("Signify Netherlands B.V. Hue go"), or null. */
  deviceOf?(entity: string): string | null;
  /** Live only: the full URL for an HA path. */
  url?(path: string): string;
  /** Live only: the Home Twin dashboard. */
  board?: HaBoard;
  /** Where to add an area and where to add a device and set its area. */
  areasUrl: string;
  devicesUrl: string;
  /** Live only: no longer needed (the card was removed). */
  close?(): void;
}

/** The demo HA layer's extra controls, for the editor's own lamps and for tests; it sets areas too. */
export interface DemoHaLayer extends HaLayer {
  setArea(entity: string, area: string | null): Promise<void>;
  /** Where the demo reads the plan's lamps from (their `on` is the lamps' state). */
  _lightsFrom(lamps: () => PlanLight[]): void;
  _setState(entity: string, value: number): void;
  _setEntity(entity: string, state: string, attributes?: HassAttributes): void;
  _add(area: HaArea): void;
  _addSwitch(sw: HaSwitch): void;
  _remove(areaId: string): void;
}

/** The demo weather (ha.ts demoWeather): the day's low and high, °; sunrise and sunset, 'HH:MM'; HA's condition for each hour. */
export interface DemoWeatherProfile {
  low: number;
  high: number;
  sunrise: string;
  sunset: string;
  /** 24 conditions ('sunny', 'cloudy'…), one per hour of the day. */
  hours: string[];
}

/**
 * The demo's "Statistics" (ha.ts mockHA): how many days of statistics, how many days ago HA restarted, the "Energy" dashboard,
 * and which entities dropped out (for how many hours, how many times).
 */
export interface DemoStats {
  since?: number;
  restart?: number;
  energy?: HaEnergyPrefs;
  outages?: Record<string, {hours: number; drops: number}>;
}

/** Home Assistant's data for the demo, as mockHA takes it (ha.ts) and a demo home gives it (demo/kit.ts). */
export interface DemoHaData {
  /** Thermostat entity → the valve or output sensor it drives in the climate demo. */
  heatingSignals?: Record<string, string>;
  /** Area id → its name. */
  areas: Record<string, string>;
  lights: HaLamp[];
  switches?: HaSwitch[];
  sensors?: HaSensor[];
  /** Sensor entity → its number. */
  states?: Record<string, number>;
  /** An area's own sensors (HA's area settings), by area id. */
  areaSensors?: Record<string, {temperature_entity_id?: string; humidity_entity_id?: string}>;
  devices?: HaDevice[];
  /** Entity → its state, for the devices and the extra entities. */
  entities?: Record<string, HassEntityState>;
  weather?: DemoWeatherProfile | null;
  stats?: DemoStats;
  /** Other entities for "Favorites" (scenes, scripts, relays, toggles); their states are in entities. */
  extra?: HaEntityItem[];
}

/** A demo home (demo/<name>.ts, src/gen/demo.gen.js): its HA data, its plan, and its plan photo (none in the repository). */
export interface DemoHome {
  HA: DemoHaData;
  DEMO: PlanInput;
  DEMO_UNDERLAY: unknown;
}

/** An example home on the start screen (src/gen/examples.gen.js). */
export interface ExampleHome {
  id: string;
  HA: DemoHaData;
  DEMO: PlanInput;
  /** Its 3D render for the start screen and the gallery (D-113): a WebP data URL from assets/renders/; none: not rendered yet. */
  render?: string;
}

/** What room climate and the sensor suggestions read (app.ts sensorCtx): HA's sensors, areas and current readings. */
export interface SensorContext {
  temperatureUnit?: HaLayer['temperatureUnit'];
  sensors: HaSensor[];
  areas: HaArea[];
  state(entity: string): number | null;
}

// ---------- the UI's saved state ----------

/** A UI language (i18n.ts LANGS). */
export type Lang = 'en' | 'de' | 'fr' | 'nl' | 'es' | 'zh' | 'it' | 'pl' | 'pt' | 'ru' | 'da';

/** Day and night in 3D (daynight.ts, D-068), kept under 'home-twin:daynight'. */
export type DayNightMode = 'auto' | 'day' | 'night';

/** The editor's steps that have a side panel. */
export type SidePanel = 'rooms' | 'furniture' | 'lights' | 'devices' | 'sensors' | 'outside';

/** Where a project is in the guided steps (ui.wiz[planId]); each flag: that step is on. */
export interface WizardProgress {
  open?: boolean;
  names?: boolean;
  furn?: boolean;
  lights?: boolean;
  /** The lights step: the lamp it is asking about. */
  at?: string;
  dev?: boolean;
  sens?: boolean;
  askDev?: boolean;
  ask?: boolean;
  fin?: boolean;
  viewSkip?: boolean;
  /** Read by the rooms step, never written. */
  view?: boolean;
}

/** The editor's screen settings, saved in localStorage under 'home-twin-editor:ui' (app.ts saveUI). */
export interface UiState {
  /** The main view; the other one is the small window. */
  main: 'plan' | '3d';
  /** The second view: a small window in the corner, side by side, or collapsed. */
  pip: 'win' | 'dock' | 'off';
  /** The small window's size, px; pipH 0: two thirds of pipW. */
  pipW: number;
  pipH: number;
  /** Side by side: the second view's share of the width, percent (20–75). */
  view: number;
  /** Per step: its side panel is open. */
  sideBy: Partial<Record<SidePanel, boolean>>;
  /** The side panel is pinned open. */
  pinned?: boolean;
  /** The side panel's width the user dragged it to, px; none: the stylesheet's. */
  sideW?: number;
  /** none: 'auto' (the system's or HA's theme). */
  theme?: 'auto' | 'light' | 'dark';
  /** none: the HA user's or the system's language. */
  lang?: Lang;
  /** Wall thickness is set per edge. */
  wallEach?: boolean;
  /** Hints already shown, by key ('pipGrip:<planId>', 'solidAsk:<planId>'…): when. */
  hints?: Record<string, number>;
  /** Guided steps per project id; the last 10 projects are kept. */
  wiz?: Record<string, WizardProgress>;
}

/** Where the plan photo sits under the plan ('home-twin-editor:underlay'; in HA, the integration keeps it). */
export interface UnderlayPlace {
  /** The similarity world = a·z + b, where z = (u, −v) is an image pixel: a and b as complex numbers. */
  a: Point;
  b: Point;
  opacity: number;
  visible: boolean;
}

// ---------- globals ----------
// The HA panel (ha-panel.ts) sets these before the editor's modules load.
declare global {
  /** The HA user's language (hass.language). */
  var HOME_TWIN_LANG: string | undefined;
  /** The HA user's number and time formats (hass.locale). */
  var HOME_TWIN_LOCALE: HassLocale | undefined;
  /** HA's theme is dark (hass.themes.darkMode). */
  var HOME_TWIN_DARK: boolean | undefined;
}
