// 3D view: walls, floor and glass from buildPlan2d, furniture and lights. Walls are rebuilt in full when rooms are edited.
// Floor, wall shading, soft light and Neutral tone mapping — D-028 (the render used to match the walls-from-json sketch, D-006).
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {STOREY_SLAB, WALL, openingOut, pointIn, underStairs} from './geometry.ts';
import {closed, cutWells, openedTo, prism, toShapes} from './plan-shapes.ts';
import {InsideView} from './inside-view.ts';
import type {InsideControl} from './inside-view.ts';
import {lightFor} from './eye-level.ts';
import type {ViewFrame, ViewFromAbove} from './eye-level.ts';
import {outline as itemOutline} from './layout.ts';
import {doorLining, trimBoxes} from './trim.ts';
import {OPENING} from './plan.ts';
import {CONE, CONE_MAX, MIN_LIT_SEGMENT, floorLightReserve} from './light-reserve.ts';
import {formFor, lineForm, shadeOf, housingOf, lampStyleOf} from './fixtures.ts';
import {isHex, hexNum, shadeHex} from './color.ts';
import {setDetail} from './model-detail.ts';
import {CallWatch} from './call-news.ts';
import {Highlight} from './highlight.ts';
import {wallBounce, type RoomLight} from './room-tint.ts';
import {MovingLayer} from './moving-layer.ts';
import {ClimateDetail, climateLevel, hasClimateDetail} from './climate-detail.ts';
import {makeObject} from './furniture3d.ts';
import {FurnitureModels, furnitureKey} from './furniture-models.ts';
import {IntakeMotor} from './extraction.ts';
import {createAirflow} from './airflow.ts';
import {frameSteps, isGarageDoor} from './garage-door.ts';
import {drivenGarageDoors} from './garage-driver.ts';
import type {DrivenGarageDoors} from './garage-driver.ts';
import {clearForLeaf} from './door-leaf.ts';
import {DOOR_WHITE} from './door-look.ts';
import type {ShownDoorLook} from './door-look.ts';
import {doorMaterial, grainAcross} from './door-material.ts';
import {doorLeaves} from './door-leaf3d.ts';
import {windowSashes} from './window-sash3d.ts';
import {solarDisplay, type SolarDisplay} from './solar-display3d.ts';
import type {SolarReadings} from './solar-reading.ts';
import type {SolarGroupFacts} from './solar-panels3d.ts';
import type {SolarUse} from './solar-kinds.ts';
import type {DrivenLeaves, LeafSurroundings} from './leaf-driver.ts';
import {DOOR_BELOW_MIDDLE, bestDoorAngle, doorAngles, doorFrame} from './door-view.ts';
import type {DoorAngle} from './door-view.ts';
import type {DoorLeafState} from './door-leaf.ts';
import {createRoomGlow} from './room-glow.ts';
import {yardModel} from './yard-3d.ts';
import type {YardModel} from './yard-3d.ts';
import {GROUND_Y, STAGE_Y, yardBackdrop, yardGround, type YardGround} from './yard-ground.ts';
import {plotWay} from './yard-move.ts';
import type {Yard} from './types.ts';
import {isMountedLight, outerSide} from './facade.ts';
import {facadeSources} from './facade-3d.ts';
import {gardenSources} from './garden-light-3d.ts';
import {gardenRoom, GARDEN_WARM} from './garden-lights.ts';
import {gardenLightIds} from './accessories.ts';
import {WallSlides, markWallBand, normalsAtCut} from './wall-slide.ts';
import {MaterialOrder, drawInOrder} from './depth-order.ts';
import {sendTablesOnce} from './sent-tables.ts';
import {drawByProgram} from './program-order.ts';
import {zOf, byId} from './catalog.ts';
import {COVER_TRAVEL_MS} from './devices.ts';
import type {GarageDoorState, VacuumSpot} from './devices.ts';
import type {LivePlaces} from './live-places-3d.ts';
import type {PowerChange} from './power-looks.ts';
import {activeClimate} from './thermostat-display.ts';
import type {HumidityView} from './climate-models.ts';
import {humidifierLabelGeometry, printHumidity} from './humidifier-label.ts';
import type {SwitchMark, SwitchPower} from './switches.ts';
import {switchIconPaths} from './switch-icons.ts';
import {
  cleaningRoute,
  dockSpot,
  headingOf,
  placeOnRoute,
  routeHome,
  routeLength,
  vacuumMap,
} from './vacuum-route.ts';
import type {RouteStep, VacuumMap} from './vacuum-route.ts';
import {LABEL, WELL_SEEN, facing, itemH} from './sensors.ts';
import {t, locale} from '../i18n/i18n.ts';
import {groundShade} from './ground-shade.ts';
import {onSurfaceLoad, realMaterials, setSurfaceAnisotropy} from './materials.ts';
import {RectAreaLightUniformsLib} from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
// Lighting is a copy of the card code from 3d_floor (card/), D-006.
import {buildDeviceLights, setDeviceLighting} from './card/lighting.ts';
import {installRoomLightMask} from './card/room-light-mask.ts';
import {InsideLight} from './inside-light.ts';
import {LensGlow} from './lens-glow.ts';
import {Mirrors} from './mirrors.ts';
import type {ReachingLamp} from './lamp-reach.ts';
import {floorOutline, floorStrips, lightSpaces} from './open-plan.ts';
import {
  FLOOR_KINDS,
  isFloorKind,
  floorRepeat,
  floorTexture,
  floorUV,
  roomFloor,
  usedPattern,
  bakeAO,
  bakeFinish,
  aoUniforms,
  withAO,
} from './surfaces.ts';
import {floorPieces} from './pieces.ts';
import {
  MOTION_RESOLUTION,
  MotionResolution,
  SceneryClock,
  ShadowSchedule,
  SlowFrameWatch,
  sharpRatioFor,
} from './render-budget.ts';
import type {LightDevice} from './card/lighting.ts';
import type {Item3d} from './furniture3d.ts';
import type {
  FacadeSideId,
  FurnitureItem,
  GlassRail,
  HomeView,
  LightForm,
  MultiPolygon,
  Outline,
  Opening,
  PlacedOpening,
  PlanLight,
  Point,
  PressView,
  Room,
  Storey,
  Vec3,
  Vector,
  WallBand,
  WallPlan,
} from './types.ts';
import {PACE_TIMES, flightTurn} from './press-view.ts';
export {floorColor} from './surfaces.ts';

/** One line of a reading on a wall: its caption, its number as text, its level (0 normal, 1 attention, 2 bad), digit size, colour. */
export interface SensorLabelItem {
  label: string;
  text: string;
  lvl?: number;
  k?: number;
  c?: string;
  /** The plate behind it, '#rrggbb'; none: the digits right on the wall. */
  bg?: string;
}

/**
 * A reading on a wall (sensors.ts layoutSensors, D-033): its sensor and room; c and n, the point on the wall face and the normal
 * into the room (plan); its width w and scale; its centre's height y (none: LABEL.y); its size; what it says; the wall's colour.
 */
export interface SensorSpot {
  id: string;
  room: string;
  c: Point;
  n: Vector;
  w: number;
  scale: number;
  y?: number;
  size: {w: number; h: number; ws: number[]};
  items: SensorLabelItem[];
  base?: string | null;
}

/** The airflow of an air conditioner (airflow.ts). */
type Airflow = ReturnType<typeof createAirflow>;

/** An air conditioner from HA (devices.ts liveScene): its entity, its item on the plan, and what its airflow shows. */
export type ClimateSpot = {id: string; f: FurnitureItem} & Parameters<Airflow['set']>[0];

/** A contact sensor from HA (devices.ts liveScene): its entity, the opening's ends, heights and normal into the room, open or not. */
export interface ContactSpot {
  id: string;
  kind: Opening['kind'];
  a: Point;
  b: Point;
  /** The opening's sill and head, metres; older files may lack them (see setContacts). */
  bottom?: number;
  top?: number;
  n: Vector;
  open: boolean;
}

/** An angle to look from: round the vertical and down from it (radians); how much of the room it shows. */
/** Where a room's readings would be with its view seen from toCamera (scene focus): each label's point on the wall, normal, height. */
export type RoomReadingsAt = (toCamera: Vector) => Array<Pick<SensorSpot, 'c' | 'n' | 'y'>>;
export interface ViewAngle {
  theta: number;
  phi: number;
  score?: number;
  vis?: number;
}

/** What lookAtRoom comes close to: a room's outline, and the reading in it that has to be seen. */
export interface RoomLook {
  outline: Outline;
  reading?: Pick<SensorSpot, 'c' | 'n' | 'y'>;
}

/** What is under the pointer (pick): where on the plan and how high, a point a little back towards the camera, the item hit. */
export interface PickHit {
  p: Point;
  /** Over the shown floor, metres; 0 for all under it. */
  z: number;
  /** The same, below 0 for what is under the shown floor (the floors below it). */
  height: number;
  inside: Point;
  /** The furniture's id; 'gate:' and its number for a gate of the plot; 'plot' for its ground and fence; null: the house. */
  item: string | null;
  /** The lamp whose fitting was hit. */
  lamp: string | null;
  /** The opening whose garage door was hit (from inside the home only). */
  opening: string | null;
  /** The solar panels ('power') or the collectors ('water') on the roof were hit; null: neither. */
  solar: SolarUse | null;
}

/** Direction to the sun or moon in world space and normalized intensities. */
export interface SkyLight {
  direction: [number, number, number];
  brightness: number;
  direct: number;
  daylight: number;
}

/** A landscape sits under the live model. Its view uses the same controls, insets and picking as a floor. */
export interface Landscape {
  /** Resolves after the scenery textures have settled. */
  ready?: Promise<unknown>;
  effects?: THREE.Group;
  cache?: {
    render(lift: number, settled: boolean, running: ReadonlySet<THREE.Object3D>): void;
    release(): void;
  };
  group: THREE.Group;
  /** Optional decoration follows the same cutaway as the actual walls. */
  facades?: Partial<Record<FacadeSideId, THREE.Group>>;
  /** Temporary finishes for the renderer only. */
  finishes?: {
    walls(room: Room, height: number): Room;
    colors: typeof buildingColors;
    dressRoof(roof: THREE.Object3D): () => void;
  };
  fit(bounds: THREE.Box3, ground: number, apart: boolean): HomeView;
  /** Cap ambient draws only. Navigation and explicit updates still draw immediately. */
  readonly ambientFps: number;
  draw(
    seconds: number,
    night: boolean,
    width: number,
    height: number,
    insetBottom: number,
    lift: number,
    interior: boolean,
  ): void;
}

/** The 3D view (createView): what the editor's screens and the dashboard card do with it. */
export interface SceneView {
  setLandscape(layer: Landscape | null, interior?: boolean): void;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  controls: OrbitControls;
  /** The sky light and the sun. */
  lights: {hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight};
  /** The shading uniforms the walls and the floor read (surfaces.ts aoUniforms). */
  ao: ReturnType<typeof aoUniforms>;
  /** Out of sight: no frames until resume. */
  pause(): void;
  resume(): void;
  /** Gone for good: the GPU context and the listeners are let go. */
  dispose(): void;
  /** Compiles the scene's shaders off the page's thread. */
  warm(): Promise<unknown>;
  /** A real draw, including when an offscreen view resumes. */
  nextFrame(): Promise<void>;
  /** Draws the next frames. */
  redraw(): void;
  /** Panels cover l pixels on the left, r on the right and b at the bottom: the model fits into the rest. */
  setInsets(l: number, r?: number, b?: number, t?: number): void;
  setTheme(dark: boolean): void;
  setSensors(list: SensorSpot[]): void;
  /** Frames the reading picked in the editor; null: none. */
  pickReading(id: string | null): void;
  /** The home view's direction on the plan, [x, y]. */
  homeCam(): [number, number];
  /** To the home view, smoothly. */
  home(): void;
  getView(): HomeView;
  /** The view the camera is flying to; null: it stands, or is turned by hand. */
  flightTo(): HomeView | null;
  /** Remembers the view, whether it was moved by hand and what it is close to; the function returned puts it back, at once. */
  keepView(): () => void;
  /** The view as the whole canvas shows it, whatever panel floats over it (a pin's camera: getFrameView). */
  getFrameView(): HomeView;
  setHome(view: HomeView | null | undefined): void;
  /** Called when the view is moved by hand (true) or goes back to the home view (false). */
  onMoved(listener: (moved: boolean) => void): void;
  moved(): boolean;
  /** Called each time the user turns, moves or zooms the view by hand. */
  onHandled(listener: () => void): void;
  /** Turns the camera round the target by an angle in radians; false while a flight is on. */
  spin(angle: number): boolean;
  setClimate(list: ClimateSpot[]): void;
  /** Switches of nothing the catalog has (D-147): each stands as its icon on the plan, on or off. */
  setSwitchMarks(list: SwitchMark[]): void;
  setContacts(list: ContactSpot[]): void;
  /** Garage doors (D-148): how far HA says each is open, by its opening; a garage door not in the list stays shut. */
  setGarageDoors(list: GarageDoorState[]): void;
  /** Doors with a door sensor on them (D-149): each has its leaf, open or shut; a door not in the list stays a doorway. */
  setDoors(list: DoorLeafState[]): void;
  /** Windows with a window sensor on them (D-152): each has its frame and sashes, open or shut; another stays a pane of glass. */
  setWindows(list: DoorLeafState[]): void;
  /** Robot vacuums: each drives round the home from its dock while HA says it is cleaning (vacuum-route.ts). */
  setVacuums(list: VacuumSpot[]): void;
  /**
   * To a saved view, smoothly; none: home. way: a press's own (press-view.ts): which way the home turns and how fast; the view
   * then stays when the walls are built again, as a room's does.
   */
  flyTo(view?: HomeView | null, way?: FlightWay): void;
  /**
   * Close to a door, smoothly, from the side that shows it (the door selected on the plan); null: back to the view there was
   * before the first door, unless it was moved by hand since. → false: the walls as built have no such door (yet), or the home
   * is seen from outside.
   */
  lookAtOpening(opening: string | null): boolean;
  /**
   * The same for a room, whole, or for one of its readings on a wall, from a side it is seen from; lookAtOpening(null) goes
   * back from it as well.
   */
  lookAtRoom(room: RoomLook): boolean;
  /** Whether the view is close to a door, a window or a room, as the camera came there or turned by hand since. */
  isClose(): boolean;
  /** The view as the user left it: a close look the camera took by itself since is not one. */
  ownView(): HomeView;
  /** Outlines a room on the floor (none: no outline). */
  setOutline(id: string | null | undefined): void;
  /** Outlines a thing or a lamp's fitting while it is pointed at; null: no longer. A lamp goes before a thing. */
  setHighlight(kind: 'item' | 'lamp', id: string | null): void;
  /** These rooms glow from the floor; pulse: three waves. */
  setGlow(ids?: string[], options?: {pulse?: boolean}): void;
  /** The next walls fit the whole plan again. */
  reframe(): void;
  /** Shows an outline (plan metres) in the middle of the view, from the angle that sees most of it; none: the whole model. */
  /**
   * Flies to a room's outline (none: the whole home). readings: where the room's readings would be with a view seen from a
   * direction on the plan, towards the camera (plan-scene.ts roomReadings).
   */
  focus(
    poly: Outline | null | undefined,
    options?: {pad?: number; readings?: RoomReadingsAt; bounds?: [number, number]},
  ): ViewAngle | undefined;
  /**
   * The floors under the one shown, of a home of several (D-145): each a closed block of its outer walls, windows and slab,
   * at its height under it; none: a home of one floor. Before set: the next walls fit the whole house.
   */
  setBelow(list: LowerStorey[]): void;
  /**
   * The rooms of the floors drawn whole under the one shown whose lamps are on (`floor|room`): at night their floors glow
   * warm, as a lit room does (their lamps are not drawn: the light the 3D view has is the floor shown's).
   */
  setBelowLit(rooms: string[]): void;
  /** The windows with a window sensor on the floors drawn whole under the one shown: framed and opening as its own are. */
  setBelowOpenings(list: StoreyOpenings[]): void;
  /** A single floor's climate. An empty map has no readings. Null restores the ordinary view. */
  setRoomMap(readings: ReadonlyMap<string, RoomLight> | null, detail?: boolean): void;
  /** The rooms someone is in now (core/presence.ts): their floors glow softly; []: none. */
  setPresence(rooms: string[], heated?: string[]): void;
  /** The walls, the floors and the glass; null: an empty scene. */
  set(plan2d: null): void;
  /** `looks`: how each opening looks as a door (door-look.ts); none, or null for one: the usual white trim. */
  set(
    plan2d: WallPlan,
    rooms: Room[],
    openings: PlacedOpening[],
    selected?: string | null,
    looks?: Array<ShownDoorLook | null>,
  ): void;
  setFurniture(items: Item3d[], selected?: string | null): void;
  /** The plan's lights; ceiling: how high its ceiling is (pendants hang from it), none: the usual walls. */
  setLights(
    list: PlanLight[],
    rooms: Room[],
    ceiling?: number,
    otherFloors?: Storey[],
    heights?: Map<string, number>,
  ): void;
  /** Keeps each lamp's light inside its room; the time it took, ms. */
  applyMask(rooms: Room[]): number;
  setLightOn(id: string, on: boolean | undefined): void;
  /** A lamp's brightness 0–1 while it blinks; null: as it is. */
  setLightLevel(id: string, level: number | null): void;
  /** A dimmable lamp's brightness 0–1 when it is on, as HA reports it; 1: full. Kept across setLights. */
  setLightDim(id: string, dim: number): void;
  /** A lamp shines for a moment (selected, placed or changed). */
  shine(id: string, t0?: number): void;
  /** Light only in this room (null: everywhere); with ids, only these lamps, in a darkened scene. */
  setSolo(roomId: string | null | undefined, ids?: string[] | null): void;
  setNight(night: boolean, light?: SkyLight): void;
  lightCount(): number;
  /** How long the last shading map took, ms. */
  aoMs(): number;
  /** The picture's details that change while the view runs (quality.ts); smoothing is set when the view is made. */
  setPicture(picture: {lampLight: boolean; sharp: boolean}): void;
  /** Called each time the frames come too slowly while the user turns the view (render-budget.ts SlowFrameWatch). */
  onSlowFrames(listener: () => void): void;
  /** Highlights a room's floor. */
  select(id: string | null | undefined): void;
  /** Only facade placement and aiming reach the walls of floors below the one being edited. */
  pick(clientX: number, clientY: number, mode?: 'facade'): PickHit | null;
  /** The plan's point under the pointer at this height over the shown floor, metres, whatever stands before it. */
  pointAt(clientX: number, clientY: number, height: number): Point;
  /** A point of the plan at height z, in the view's pixels. */
  project(point: Point, z?: number): [number, number];
  /**
   * Whether a lamp's fitting is drawn now: not while the facade it is on is hidden to show the room, nor for a lamp drawn as
   * part of another fixture (a tap on the 3D switches only a lamp the eye sees, look/lamp-tap.ts).
   */
  lampShown(id: string): boolean;
  /** Where an item is on the canvas, in its pixels; null: it is hidden, or off the canvas. */
  itemBox(item: Item3d): {left: number; top: number; right: number; bottom: number} | null;
  /** Whether nothing stands in front of the item at this spot of the page: seen there is the item, or what is behind it. */
  isItemClearAt(item: Item3d, clientX: number, clientY: number): boolean;
  /** The view as it is now, drawn once more. */
  snapshot(): HTMLCanvasElement;
  /** The home seen from outside (every facade and the roof shown), or cut away as usual. */
  setOutsideView(on: boolean): void;
  /** Whether the home is seen from outside now. */
  outsideViewOn(): boolean;
  /** Told each time the home starts or stops being seen from outside (Preview's "Outside", the "Outside" step). */
  onOutsideView(listener: (on: boolean) => void): void;
  /** Called after each frame drawn, before it is seen: marks laid over the view are put in place here, or they shake as it turns. */
  onDrawn(listener: () => void): void;
  /** The home's own roof (core/roof.ts), shown when the home is seen from outside; null: none. */
  setRoof(roof: THREE.Object3D | null): void;
  setYard(yard: Yard | undefined, level: number, positions: (number | null)[]): void;
  /**
   * Whether zooming into the home seen from outside lifts its roof off like a dollhouse's lid (and zooming out puts it back):
   * Preview's and the card's "Outside", where a closer look is a look inside. The "Outside" step keeps the roof on: its
   * covering is looked at up close there.
   */
  setRoofLid(on: boolean): void;
  /** The solar panels on that roof (core/solar-panels3d.ts), given again after each setRoof; they come and go with it. */
  setSolar(panels: THREE.Object3D | null): void;
  /** What the panels make and how warm the collectors' water is, on the signs over them; null: not known, no sign. */
  setSolarReadings(readings: SolarReadings): void;
  /**
   * The home seen from a person's eye inside it (the AI build's check against the video: our room from where a frame was
   * filmed), drawn once and handed over at once: every wall and tall thing shown, as inside a room.
   */
  eyeShot(eye: EyeView): HTMLCanvasElement;
  /** The home from inside it, at eye level: coming down into a room and walking through the home (inside-view.ts). */
  inside: InsideControl;
  /** A point of the plan at height z on the page; null: behind the eye, or outside what the camera reaches. */
  onPage(point: Point, z: number): [number, number] | null;
}

/** A floor under the one shown (plan-scene.ts lowerStoreys): its walls, its openings, how far under it its floor is (m, < 0). */
export interface LowerStorey {
  walls: WallPlan;
  openings: PlacedOpening[];
  y: number;
  /** Its staircases: drawn in it, each through an opening in its ceiling. */
  stairs: Item3d[];
  /** Right under the floor shown: its staircases come up through that floor, which is open over them. */
  under: boolean;
  /**
   * Where the floors over it reach past it (overhang.ts): the building's plain mass there, from its floor to the floor over
   * it, so an upper floor does not hang in the air. Stacked only.
   */
  filler?: MultiPolygon;
  /** Its part with no floor over it (overhang.ts notUnder), a garage's: its ceiling thins under a roof that is shown. */
  wing?: MultiPolygon;
  /**
   * Drawn as a block: its rooms open to the sky (a terrace, an open balcony) and the furniture on them, drawn with their
   * floors and railings, with no ceiling over them.
   */
  outdoor?: {
    rooms: Room[];
    items: Item3d[];
    /** The walls between its rooms and those (overhang.ts wallsFacingTheSky): the house's front seen from the terrace. */
    bands: WallBand[];
    /** The openings in those walls, by index into `openings`: drawn as the block's windows are. */
    openings: number[];
  };
  /**
   * The whole home seen at once (plan-scene.ts lowerStoreys): the floor drawn as the one shown is, its rooms' floors, its
   * walls and its furniture, instead of a quiet block; seen into from the side, its facades hiding from the camera.
   */
  whole?: {
    id: string;
    /** Only the detached one-storey buildings, open beside the selected floor. */
    detached?: boolean;
    rooms: Room[];
    items: Item3d[];
    /** How each of `openings` looks as a door, as `set` takes it for the floor shown. */
    doorLooks: Array<ShownDoorLook | null>;
    /**
     * Side by side (WholeHomeLayout `apart`): moved aside along x on the ground, its name on the ground before it, and the
     * floor shown's before that one (plan metres).
     */
    apart?: {
      dx: number;
      label: {name: string; x: number; y: number};
      shownLabel: {name: string; x: number; y: number};
    };
  };
}

/** What moves in the openings of a floor under the one shown (plan-scene.ts openingsBelow), by the floor's id. */
export interface StoreyOpenings {
  floor: string;
  /** Its windows and its doors with a sensor on them, and its garage doors. */
  windows: DoorLeafState[];
  doors: DoorLeafState[];
  garages: GarageDoorState[];
}

/**
 * Where an eye stands and looks: on the plan (x, y), its height above the floor (z), which way on the plan it looks (yaw:
 * degrees from the plan's x axis towards its y), up or down (pitch, degrees, up positive), and its view's height (fov, degrees).
 */
export interface EyeView {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  fov: number;
}

/** A lamp in the view: placed, so it has its height. */
type PlacedLamp = PlanLight & {h: number};

/** A fixture's part: its own mesh with a standard material. */
type LampMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

/** A light source the view keeps in its fixed set. */
type PoolLight = THREE.PointLight | THREE.RectAreaLight | THREE.SpotLight;

/** A fixture's probe for its facade side (userData.probe): the room's outline and the fixture's height. */
type FixtureProbe = [poly: Outline, h: number];

/** A facade side in the view: its walls' group and the direction its outer face points. */
interface FacadeGroup {
  id: FacadeSideId;
  grp: THREE.Group;
  out: THREE.Vector3;
}

/** A lamp in the view: the plan lamp, the one it shines as (its host for a part of another fixture), its parts and its state. */
interface Dev {
  garden?: {item: string; level: number};
  /** A light on a wall outside: the wall's outer side, all it lights. */
  outerSide?: [number, number, number];
  L: PlanLight;
  src: PlacedLamp;
  form: LightForm;
  device: LightDevice;
  lights: PoolLight[];
  meshes: LampMesh[];
  glow: LampMesh[];
  halos: THREE.Sprite[];
  room: {id: string; polygon: Outline; center: Point};
  on: boolean | undefined;
  /** Its brightness while it blinks; null: not blinking. */
  blink: number | null;
  /** How much it is lit by the "own room" fade, 0–1. */
  solo: number;
}

/** A highlight of a lamp's shine: a halo, a ring spreading on the floor, or a spot of the wave along a strip. */
type ShinePart =
  | {o: THREE.Sprite; kind: 'halo'; big: number}
  | {o: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; kind: 'ring'; at: number; big: number}
  | {o: THREE.Sprite; kind: 'run'; s: number; total: number};

/** A lamp's shine: when it started, its highlights, its colour now, from and towards, and how strong it is now (m, e). */
interface Shine {
  t0: number;
  parts: ShinePart[];
  col: THREE.Color;
  base: THREE.Color;
  hot: THREE.Color;
  m: number;
  e: number;
}

/** A reading's label on a wall: its canvas, texture and plane; drawn dim or not, for what; the spot it is on and its facade side. */
interface SensorLabel {
  cv: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  dim: boolean | null;
  key: string;
  data: SensorSpot;
  sp?: SensorSpot;
  /** The wall colour it was painted for. */
  pb?: string;
  side?: FacadeSideId | null;
}

/** Where the camera is: its target, its angles, its distance and its frame [w, h]. */
interface CameraPose {
  t: THREE.Vector3;
  theta: number;
  phi: number;
  r: number;
  fit: number[];
}

/**
 * The close look at a door, a window or a room (lookAtOpening, lookAtRoom): where the opening was, the view, and the view to
 * go back to.
 */
interface CloseUp {
  /** The door or the window; none: it is a room. */
  opening?: string;
  at: Point;
  view: HomeView;
  back: HomeView;
  /** Whether that view had been moved by hand: one that had not goes back home, to a home that may have changed since. */
  backMoved: boolean;
  /** Moved by hand since the camera came close: it stays where the hand left it. */
  touched: boolean;
}
/** How the camera gets to a view (press-view.ts). */
export type FlightWay = Pick<PressView, 'turn' | 'pace'>;

/** A camera flight: when it started, how long it takes, how far it turns, from and to. */
interface Tween {
  t0: number;
  last?: number;
  dur: number;
  turn: number;
  from: CameraPose;
  to: CameraPose;
}

const isMesh = (object: THREE.Object3D): object is THREE.Mesh => (object as THREE.Mesh).isMesh === true;
const isPointLight = (light: PoolLight): light is THREE.PointLight =>
  (light as THREE.PointLight).isPointLight === true;
const isSpotLight = (light: PoolLight): light is THREE.SpotLight =>
  (light as THREE.SpotLight).isSpotLight === true;
/** The share of its lamp's glow a fixture's part glows with (a chandelier's candle sleeves); null: none of its own. */
const glowShareOf = (material: THREE.Material | THREE.Material[]): number | null => {
  const share = Array.isArray(material) ? undefined : material.userData.glowShare;
  return typeof share === 'number' ? share : null;
};

// The 3D frame is this much larger than what it fits: a margin round the model.
const FRAME_MARGIN = 1.08;
// How far a view zooms out: the home stands small in its middle. From a room it goes on until the whole home is seen (allowZoomOut).
const LEAST_ZOOM = 0.4;
/** The frame to use without the editor's panels to put a pin at the same place in the picture. */
export function canvasFrame(
  camera: THREE.OrthographicCamera,
  target: THREE.Vector3,
): Pick<HomeView, 't' | 'fit'> {
  const r3 = (value: number): number => +value.toFixed(3);
  // Three's orthographic zoom changes the frame's size around its centre. The panel's offset stays put.
  const middleX = (camera.left + camera.right) / 2;
  const middleY = (camera.top + camera.bottom) / 2;
  camera.updateMatrixWorld();
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const middle = target.clone().addScaledVector(right, middleX).addScaledVector(up, middleY);
  const halfWidth = (camera.right - camera.left) / 2 / camera.zoom;
  const halfHeight = (camera.top - camera.bottom) / 2 / camera.zoom;
  return {
    t: middle.toArray().map(r3) as Vec3,
    fit: [r3(halfWidth / FRAME_MARGIN), r3(halfHeight / FRAME_MARGIN)],
  };
}

const buildingColors = {
  wall: 0xf0ece5,
  trim: 0xf3f1ec,
  facade: 0xece8e0,
  cap: 0x4a4f57,
  slab: 0xb7b1a7,
  belowWall: 0xdcd7ce,
};
const belowGlassMat = new THREE.MeshStandardMaterial({
  color: 0x56626e,
  roughness: 0.25,
  metalness: 0.1,
  side: THREE.DoubleSide,
});

// Daylight: sky (h), sun (s), reflections (e). The sun is high (SUN.up m above the center, SUN.back m to the side) and follows
// the camera: it shines from over the viewer's left shoulder (SUN.turn), so visible walls are lit at any rotation instead of sinking into gray
// shadow. SOFT is the shadow edge blur.
// Day (2026-11-07, the owner: “the model is so bright that turning on a light is barely noticeable”): overall light is weaker than before
// (sky 1.4 → 0.82, sun 1.6 → 1.15, ambient 0.6 → 0.34). Lamps by day at 55% (D-067: their light is local now, so it no longer floods
// the room with peach; it was 42%, before that 20%).
const DAY = {h: 0.82, s: 1.15, e: 0.34};
// Daylight in the realistic quality (D-143): less of the flat sky, more sun and more of the room's reflections, so the shape of
// things reads in their own light and shade (ambient occlusion and the real materials do the rest).
// The sun through the windows (WINDOW_SUN, 2026-12-08) reaches only the patches it lays: the sky and the room's reflections light the
// rest (they were 0.4 and 0.42 under a sun that lit every room from over the removed roof), the sun bright where it falls, warm.
const DAY_REALISTIC = {h: 0.72, s: 2.4, e: 0.55};
const WINDOW_SUN_COLOR = 0xffe2bd;
const REALISTIC_EXPOSURE = 0.82;
// Daylight through the windows (the realistic quality, D-143): each window a soft panel of sky light facing into its room, kept
// to the room (the lamps' room mask): the walls and floor by a window lighter, the light falling away into the room, as in a
// photo. Its colour a cool daylight, its strength; none at night.
const WINDOW_DAYLIGHT_COLOR = 0xf1f5ff;
const WINDOW_DAYLIGHT = 5;
// how far inside the wall's middle line the panel hangs: inside the room, past the wall's face
const WINDOW_LIGHT_INSET_METRES = 0.14;
// how large a window is for the shadows of what stands before it, radians: their edges are soft
const WINDOW_LIGHT_SIZE = 0.2;
// By day a room is lit by its windows, its lamps hardly show; seen from above, with no roof, there is light enough.
const INSIDE_DAYLIGHT = 2.6;
// The light outside at night, and how much of the sky's comes back from the ground.
const NIGHT_SKY_LIGHT = new THREE.Color(0.07, 0.095, 0.17);
const GROUND_SHARE = new THREE.Color(0.3, 0.3, 0.26);
// How a floor or a table lamp's shade parts its light (inside-light.ts): what goes through the cloth and what goes past it,
// up and down, against a bare bulb's; how high and how low its openings are seen from the bulb, as sines. The looks not named
// here glow all round.
const DRUM_SHADE = {through: 0.3, past: 1.3, up: 0.8, down: 0.55};
const LAMP_SHADES: Record<string, {through: number; past: number; up: number; down: number}> = {
  drum: DRUM_SHADE,
  pleated: DRUM_SHADE,
  tripod: DRUM_SHADE,
  task: {through: 0.02, past: 1.3, up: 2, down: 0.5},
};
const FLOOR_LAMP_MODELS = new Set(['lampRoundFloor']);
const LAMP_TWIN_METRES = 0.25;
// The even light of a room whose lamps are on where they light nothing themselves (the economy picture).
const UNLIT_LAMPS_LIGHT = 1.5;
const UNLIT_LAMPS_COLOR = new THREE.Color(0xffdcb4);
const SUN = {up: 14, back: 6.5, turn: THREE.MathUtils.degToRad(40)};
// The sun through the windows (the realistic quality by day): it stands still, low over the side of the home with the most
// window, a little round from straight on, and only the windows let it in: an unseen ceiling over the rooms and an unseen copy
// of the exterior walls (shown or hidden as the view turns) cast its shadow, so it lays patches of sun on the floors, as in a
// photo, instead of lighting the rooms from over the removed roof. Its height and turn, degrees; how far off it stands, m.
const WINDOW_SUN = {up: 34, turn: 28, off: 28};
// what only casts the sun's shadow: never drawn, never in the occlusion's depths (no depth written), never picked
const shadowOnlyMat = new THREE.MeshBasicMaterial({
  colorWrite: false,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const SOFT = 3;
const SIDE_AO: Record<FacadeSideId, number> = {S: 0, E: 1, N: 2, W: 3};
const DAY_LAMPS = 0.75;
// A lamp's light right beside it. three.js lights a surface from a point, by 1 / d²: a wall a hand's width from a shade took
// some 25 times the light it took a metre off, and beside every bedside and floor lamp the evening burnt a patch of wall to
// white. A real shade gives its light from its whole face, and a disc of radius r lights what faces it by 1 / (d² + r²): the
// same a metre off and further, a fraction of it close by. Every point and spot light falls off so; r, m.
const SHADE_RADIUS = 0.35;
const POINT_FALLOFF = 'float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );';
const SHADE_FALLOFF = `float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ) + ${(SHADE_RADIUS ** 2).toFixed(4)} * step( 0.5, decayExponent ), 0.01 );`;
THREE.ShaderChunk.lights_pars_begin = THREE.ShaderChunk.lights_pars_begin.replace(
  POINT_FALLOFF,
  SHADE_FALLOFF,
);
/** Whether three.js's lights fall off as from a shade (its chunk was as expected). */
export const shadeFalloff = (): boolean => THREE.ShaderChunk.lights_pars_begin.includes(SHADE_FALLOFF);
// Lamp light (D-067, the owner: “I don't like how the light works”). It used to be one point under the ceiling per lamp reaching 4.5 m in amber
// (#ffce87): every lamp lit the whole flat evenly and turning it on tinted the walls yellow instead of lighting a place. Now:
//  - the colour: a lamp's colour mixed halfway with white — a warm white keeps the finishes their own colour, a coloured lamp stays coloured;
//  - pools, not a flood: pendants and spots shine down in a cone (a pool on the table, on the floor), lamps and sconces light about 2.5 m around
//    them, a ceiling light the room; strips are about 2.5 times softer;
//  - the fixture shows it is on: a soft halo at the shade or bulb, stronger by day (when the room light hardly shows) than at night.
const LAMP_TINT = 0.5;
const STRIP_POWER = 75;
const WHITE = new THREE.Color(0xffffff);
const NEAR: Partial<Record<LightForm, number>> = {lamp: 2.6, wall: 2.6, ceiling: 4.5};
// Which facade a strip or a sconce hides with is probed at its height, but under the ceiling by this: the top band is the wall's last.
const PROBE_UNDER_CEILING = 0.1;
const HALO: {day: number; night: number; size: Record<string, number | undefined>} = {
  day: 0.85,
  night: 0.5,
  size: {pendant: 0.7, spots: 0.34, ceiling: 0.9, wall: 0.55, lamp: 0.62, table: 0.6},
};
const glassMat = new THREE.MeshStandardMaterial({
  color: 0xcfe6f2,
  roughness: 0.05,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const railMat = new THREE.MeshStandardMaterial({color: 0xb9bec4, roughness: 0.3, metalness: 0.7}); // a glass railing's handrail
const OUT: Record<FacadeSideId, THREE.Vector3> = {
  S: new THREE.Vector3(0, 0, 1),
  E: new THREE.Vector3(1, 0, 0),
  N: new THREE.Vector3(0, 0, -1),
  W: new THREE.Vector3(-1, 0, 0),
};

// The renderer's pixel ratio at rest (sharper costs more than it shows), and while the camera moves on a slow GPU (D-115).
const FULL_PIXEL_RATIO_CAP = 1.65;
const MOVING_PIXEL_RATIO = 1;

/**
 * The ambient occlusion's reach and look (GTAOPass): a radius of a hand's breadth or two, metres, the shade growing as surfaces
 * come close, enough samples not to speckle; how strongly it darkens.
 */
const GTAO = {
  radius: 0.6,
  distanceExponent: 2,
  thickness: 1.5,
  scale: 1.3,
  samples: 16,
  screenSpaceRadius: false,
};
const GTAO_STRENGTH = 1;
/**
 * The same for the view from inside the home. From above the shade is seen from metres away; a step from a lamp or a picture its
 * reach made a dark cloud on the wall behind, and a band as wide as a hand is long under every ceiling.
 */
const GTAO_AT_EYE = {...GTAO, radius: 0.3, thickness: 0.35};
const GTAO_AT_EYE_STRENGTH = 0.75;
// With the light worked out for the home as it is, corners are darker by themselves: the occlusion is for what is too small for
// that, a book on a shelf, a chair's foot.
const GTAO_IN_LIGHT = {...GTAO, radius: 0.2, thickness: 0.25};
const GTAO_IN_LIGHT_STRENGTH = 0.55;
/**
 * The occlusion is worked out at this share of the frame's width and height: all of it. At half the size each of its pixels
 * spans four of the picture's, and along an edge (a throw's hem on a duvet, a lampshade's rim, a pillow's side) the shade of
 * what lies behind came onto the edge in a dotted line (the owner, 2026-12-11). It costs no frame rate (it is not drawn while
 * the view moves, OCCLUSION_SETTLE_MS) but video memory: about 16 bytes a pixel, some 60 MB more than at half the size.
 */
const OCCLUSION_SCALE = 1;
/**
 * How many more times the occlusion is smoothed after GTAOPass's own smoothing. Its shade comes out in a fine regular stipple
 * (its sampling pattern), and one smoothing left it as grain on chairs, cushions and vases (the owner, 2026-12-11: "looks
 * awful"); more samples or a wider smoothing did not take it away, the same smoothing run again does. Each run is one pass
 * over the occlusion's quarter of the pixels.
 */
const OCCLUSION_SMOOTHING_PASSES = 3;
/** Its smoothing: wide enough that a wall's corner shades evenly, not in a speckle. */
const GTAO_DENOISE = {
  lumaPhi: 10,
  depthPhi: 2,
  normalPhi: 3,
  radius: 10,
  radiusExponent: 1,
  rings: 3,
  samples: 24,
};

/** The occlusion pass as the view drives it: what three.js keeps private, typed for the uses below. */
interface OcclusionInternals {
  _overrideVisibility: () => void;
  _restoreVisibility: () => void;
  _renderPass: (
    renderer: THREE.WebGLRenderer,
    material: THREE.Material,
    target: THREE.WebGLRenderTarget | null,
  ) => void;
  gtaoMaterial: THREE.ShaderMaterial;
  pdMaterial: THREE.ShaderMaterial;
  blendMaterial: THREE.ShaderMaterial;
  gtaoRenderTarget: THREE.WebGLRenderTarget;
  pdRenderTarget: THREE.WebGLRenderTarget;
}

/** The normals of the occlusion's own picture, of the faces a thing's material shows: front, back or both. */
function normalsOf(side: THREE.Side): THREE.MeshNormalMaterial {
  const material = new THREE.MeshNormalMaterial({side, blending: THREE.NoBlending});
  // drawn as it is, not as the one material GTAOPass sets for the whole scene
  material.allowOverride = false;
  return material;
}

/**
 * What the ambient occlusion sees: the same faces as the picture does. GTAOPass draws its picture of depths and normals with
 * one material, front faces only: a board seen from its back (a roof's fascia, thin and drawn from both sides) was missing
 * there, and the shade of the wall behind it lay over the board, as if it were see-through once the view stopped (the owner,
 * 2026-12-24). So each mesh is given normals of its own material's side for that picture.
 *
 * Left out of it: see-through things (window glass, a lamp's glow, the shadow under the house, the platform), those that write
 * no depth (the backdrop), besides the points and lines three.js leaves out itself. The occlusion would otherwise have them
 * solid, and shade what is seen through them (a lamp's glow drew a black square). They get a material that draws nothing, the
 * mesh is not hidden: a hidden mesh hides the lamps' lights under it, and the rooms' light mask, worked out on every render,
 * then lost them.
 */
function dressForOcclusion(occlusion: GTAOPass, scene: THREE.Scene): void {
  const pass = occlusion as unknown as OcclusionInternals;
  const ownHide = pass._overrideVisibility.bind(occlusion);
  const ownRestore = pass._restoreVisibility.bind(occlusion);
  const normals = new Map(
    [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide].map(side => [side as THREE.Side, normalsOf(side)]),
  );
  const nothing = new THREE.MeshNormalMaterial({visible: false});
  // a mesh or a sprite (a lamp's halo)
  type Drawn = THREE.Object3D & {material?: THREE.Material | THREE.Material[]};
  const dressed: Array<{object: Drawn; material: THREE.Material | THREE.Material[]}> = [];
  pass._overrideVisibility = () => {
    ownHide();
    scene.traverseVisible(object => {
      const drawn = object as Drawn;
      if (!drawn.material) return;
      const seenAs = (material: THREE.Material): THREE.Material =>
        !material.visible || drawnLate(object, material) || !material.depthWrite
          ? nothing
          : normalsAtCut(material, normals.get(material.side)!); // every side has one
      dressed.push({object: drawn, material: drawn.material});
      drawn.material = Array.isArray(drawn.material) ? drawn.material.map(seenAs) : seenAs(drawn.material);
    });
  };
  pass._restoreVisibility = () => {
    ownRestore();
    for (const {object, material} of dressed) object.material = material;
    dressed.length = 0;
  };
}

/**
 * What is drawn over the ambient occlusion instead of under it: see-through things, and curtains and blinds (anything that
 * moves open and shut): their folds and slats are finer than the occlusion can see, and it laid a grey speckle over them.
 */
function drawnLate(object: THREE.Object3D, material: THREE.Material): boolean {
  if (material.transparent) return true;
  for (let parent: THREE.Object3D | null = object; parent; parent = parent.parent) {
    if (parent.userData.setOpen) return true;
  }
  return false;
}

/** The occlusion's shaders for an orthographic camera (the view) or a perspective one (an eye inside the home). */
function setOcclusionCamera(occlusion: GTAOPass, perspective: boolean): void {
  const pass = occlusion as unknown as OcclusionInternals;
  for (const material of [pass.gtaoMaterial, pass.pdMaterial]) {
    material.defines.PERSPECTIVE_CAMERA = perspective ? 1 : 0;
    material.needsUpdate = true;
  }
}

/**
 * How many frames the occlusion is averaged over once the view is still. Its stipple (GTAOPass's noise) moves to another place
 * each still frame and the frames are averaged, so the grain goes without blurring the shade; the frames are drawn only after
 * the view stops, and a change of the view or the home starts them again. Once they are drawn the average is kept: a frame
 * drawn for an animation alone (airflow) reuses it and works out no occlusion.
 */
const OCCLUSION_STILL_FRAMES = 8;
/**
 * While the view moves the frames are drawn without the occlusion (the owner, 2026-12-11: the moving view may look worse, the
 * still one as good as it can be): it is a second drawing of the whole home and its passes every frame. It comes back this
 * long (ms) after the camera last moved visibly, with the sharp frame (MOTION_RESOLUTION.settleMs).
 */
const OCCLUSION_SETTLE_MS = MOTION_RESOLUTION.settleMs;
// How far from the camera (m) a turn of it is judged by: a turn moves a point this far away by its angle times this.
const OCCLUSION_TURN_REACH_M = 20;
// Past an exterior wall's outer face, metres: which side of a door is the outside.
const OVER_THRESHOLD_METRES = 0.6;
// At eye level the camera is quite still once it is: this is only what the numbers' rounding makes of standing still.
const EYE_STILL_METRES = 1e-4;

// The still frames' noise shifts follow the golden ratio: spread evenly, never the same twice.
const GOLDEN_RATIO_FRACTION = 0.6180339887;

// The line of GTAOPass's shaders (the occlusion and its smoothing) that reads their noise; shifted by htNoiseShift.
const NOISE_READ = 'vec4 noiseTexel = textureLod(tNoise, noiseUv, 0.0);';

/** GTAOPass's noise read shifted by the returned vector: a shader of another three.js version keeps its own (no averaging gain). */
function shiftableOcclusionNoise(pass: OcclusionInternals): THREE.Vector2 {
  const shift = new THREE.Vector2();
  for (const material of [pass.gtaoMaterial, pass.pdMaterial]) {
    if (!material.fragmentShader.includes(NOISE_READ)) continue;
    material.fragmentShader =
      'uniform vec2 htNoiseShift;\n' +
      material.fragmentShader.replace(
        NOISE_READ,
        'vec4 noiseTexel = textureLod(tNoise, noiseUv + htNoiseShift, 0.0);',
      );
    material.uniforms.htNoiseShift = {value: shift};
    material.needsUpdate = true;
  }
  return shift;
}

// The line of GTAOPass's blend that multiplies the occlusion's colour over the picture; the average keeps only its red.
const BLEND_COLOUR = 'mix(vec3(1.), texel.rgb, intensity)';

/** The blend reads the occlusion from its one channel (the average's): a blend of another three.js version is left as it is. */
function greyOcclusionBlend(blend: THREE.ShaderMaterial): void {
  if (!blend.fragmentShader.includes(BLEND_COLOUR)) return;
  blend.fragmentShader = blend.fragmentShader.replace(
    BLEND_COLOUR,
    'mix(vec3(1.), vec3(texel.r), intensity)',
  );
  blend.needsUpdate = true;
}

/** Averages the occlusion of the still frames: the new frame mixed into the average so far by its weight. */
const averageMaterial = (): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    uniforms: {tNew: {value: null}, tAverage: {value: null}, weight: {value: 1}},
    vertexShader:
      'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:
      'uniform sampler2D tNew;uniform sampler2D tAverage;uniform float weight;varying vec2 vUv;' +
      'void main(){gl_FragColor=mix(texture2D(tAverage,vUv),texture2D(tNew,vUv),weight);}',
    depthTest: false,
    depthWrite: false,
  });

/** How the view is made (quality.ts): smoothed edges are part of the GPU context, set once when the view is made. */
export interface ViewOptions {
  smoothing?: boolean;
  /** Lamps are added in this view (the editor): more light sources are kept in reserve for them. */
  addsLamps?: boolean;
}

export function createView(host: HTMLElement, options: ViewOptions = {}): SceneView {
  // Maps and the active climate layer belong to this view, even when two
  // dashboard cards share a page.
  const AOU = aoUniforms();
  let layerLights: ReadonlyMap<string, RoomLight> | null = null;
  let wallParts: THREE.Object3D[] = [];
  const mapWallHeightMetres = 1;
  let dirty = 2;
  let drawn: (() => void) | undefined;
  let pendingFrame: Promise<void> | undefined;
  const drawnListeners: Array<() => void> = [];
  function nextFrame(): Promise<void> {
    if (gone) return Promise.resolve();
    dirty = Math.max(dirty, 1);
    return (pendingFrame ??= new Promise(resolve => {
      drawn = resolve;
    }));
  }
  function finishFrame() {
    drawn?.();
    drawn = undefined;
    pendingFrame = undefined;
  }
  // The sun's shadow map is drawn only after a change, not for a frame that only moves the camera (D-115).
  const shadows = new ShadowSchedule();
  // frames on demand (see loop): 2 — this frame and the next; a change through the view also redraws the shadow map
  // every change through the view: the still occlusion frames start again (drawScene)
  let sceneVersion = 0;
  const redraw = (): void => {
    dirty = 2;
    sceneVersion += 1;
    shadows.markChanged();
  };
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const reducedMotion = () => !!motion?.matches;
  const DEG0 = THREE.MathUtils.degToRad;
  RectAreaLightUniformsLib.init();
  const renderer = new THREE.WebGLRenderer({antialias: options.smoothing ?? true, alpha: true});
  // the device's ratio, capped (one CSS pixel per pixel when the picture is not sharp, quality.ts); the frame at rest is drawn
  // with it unless the canvas is too big for the pixel budget (fitSharpRatio)
  const deviceRatioFor = (sharp: boolean): number =>
    Math.min(devicePixelRatio, sharp ? FULL_PIXEL_RATIO_CAP : 1);
  let deviceRatio = deviceRatioFor(true);
  let fullPixelRatio = deviceRatio;
  renderer.setPixelRatio(fullPixelRatio);
  const resolution = new MotionResolution({
    fullRatio: fullPixelRatio,
    movingRatio: Math.min(fullPixelRatio, MOVING_PIXEL_RATIO),
    ...MOTION_RESOLUTION,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0xe9edf1, 1);
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const STUDIO_FAR_METRES = 100;
  const camera = new THREE.OrthographicCamera(-9, 9, 6, -6, 0.1, STUDIO_FAR_METRES);
  // Realistic quality (D-143, with the real materials): the home drawn to the screen as before, then ambient occlusion
  // multiplied over it (GTAO: the shade things cast on each other close up, under a sofa, in a cabinet's corner, where a chair
  // meets the floor). Over the finished picture, not inside a post-processing chain: such a chain tone-maps everything at its
  // end, the lamps' glows and the backdrop too, which the view draws untouched (the evening went dim and grey with it).
  const occlusion = new GTAOPass(scene, camera, 1, 1);
  occlusion.updatePdMaterial(GTAO_DENOISE);
  occlusion.output = GTAOPass.OUTPUT.Off;
  dressForOcclusion(occlusion, scene);
  const occlusionParts = occlusion as unknown as OcclusionInternals;
  greyOcclusionBlend(occlusionParts.blendMaterial);
  // the still view's occlusion averaged (OCCLUSION_STILL_FRAMES): the noise's shift, the average in two buffers taking turns
  const occlusionNoiseShift = shiftableOcclusionNoise(occlusionParts);
  const occlusionAverage = averageMaterial();
  // one channel: the occlusion is grey
  let averageTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    format: THREE.RedFormat,
    depthBuffer: false,
  });
  let averageSpare = averageTarget.clone();
  // how many still frames are in the average, and what they were drawn for: the home, the size, the camera and where it stood
  let stillFrames = 0;
  let stillKey = '';
  const stillPosition = new THREE.Vector3();
  const stillQuaternion = new THREE.Quaternion();
  // The camera the occlusion is worked out for: its type is part of its shaders.
  let occlusionPerspective = false;
  setOcclusionCamera(occlusion, occlusionPerspective);
  // the quality the light was last set for: daylight differs between them (applyAmb)
  let lightedRealistic = realMaterials();
  // how brightly the picture is developed for the light there is (applyAmb); inside, the eye gets used to its room besides
  let exposure = 1;
  const expose = (atEye: boolean): void => {
    renderer.toneMappingExposure = atEye ? exposure * inside.level.exposure : exposure;
    insideLight.developed(renderer.toneMappingExposure, lightFor(inside.level.exposure, daylightNow()));
  };
  // viewMoving: the camera moved visibly a moment ago (OCCLUSION_SETTLE_MS): the frame is drawn without the occlusion
  function drawScene(view: THREE.Camera, viewMoving = false): void {
    // the picture kept for what moves (drawMoving) is out of date; with nothing moving its memory is free again
    if (movingNow().length || highlight.isOn()) movingLayer.forget();
    else movingLayer.release();
    if (lightedRealistic !== realMaterials()) applyAmb();
    expose(view === inside.camera);
    if (!realMaterials() || viewMoving) {
      renderer.render(scene, view);
      // the still frames start again once the view stops
      stillKey = '';
      return;
    }
    drawShaded(view);
  }
  // A frame in which nothing but what moves by itself has moved: the home's own picture is kept (moving-layer.ts).
  function drawMoving(view: THREE.Camera): void {
    const moving = movingNow();
    if (!moving.length && !onlyHighlight) {
      drawScene(view);
      return;
    }
    expose(false);
    movingLayer.draw(moving, view, {
      draw: () => {
        if (realMaterials()) drawShaded(view);
        else renderer.render(scene, view);
      },
      occlusion: () => (realMaterials() ? averageTarget.texture : null),
    });
  }
  /** The home with the ambient occlusion. */
  function drawShaded(view: THREE.Camera): void {
    // the solid things first, the occlusion over them, then what is seen through (sheer curtains, glass, a lamp's glow) on
    // top: the occlusion of the wall behind a curtain would otherwise darken the curtain, and dim a glow to a grey patch
    // curtains share their materials with other things (the shared material cache): they are hidden as objects, see-through
    // things by their materials
    const moving = movingThings();
    for (const object of moving) object.visible = false;
    const seeThrough = hideMaterials(material => material.transparent);
    renderer.render(scene, view);
    showMaterials(seeThrough);
    for (const object of moving) object.visible = true;
    const perspective = (view as THREE.PerspectiveCamera).isPerspectiveCamera === true;
    if (perspective !== occlusionPerspective) {
      occlusionPerspective = perspective;
      setOcclusionCamera(occlusion, perspective);
    }
    const atEye = view === inside.camera;
    const worked = atEye ? insideLight.shown : 0;
    occlusion.updateGtaoMaterial(worked > 0.5 ? GTAO_IN_LIGHT : atEye ? GTAO_AT_EYE : GTAO);
    const eyeStrength = GTAO_AT_EYE_STRENGTH + (GTAO_IN_LIGHT_STRENGTH - GTAO_AT_EYE_STRENGTH) * worked;
    occlusionParts.blendMaterial.uniforms.intensity.value = atEye ? eyeStrength : GTAO_STRENGTH;
    occlusion.camera = view;
    const size = renderer.getDrawingBufferSize(occlusionSize);
    const occlusionWidth = Math.max(1, Math.round(size.x * OCCLUSION_SCALE));
    const occlusionHeight = Math.max(1, Math.round(size.y * OCCLUSION_SCALE));
    if (occlusionWidth !== occlusion.width || occlusionHeight !== occlusion.height)
      occlusion.setSize(occlusionWidth, occlusionHeight);
    // the same home, size and camera as the still frames before, standing within half a pixel of where they were drawn (the
    // last tiny steps of damping move it by less): one more still frame, its noise elsewhere
    const key = `${sceneVersion}|${occlusionWidth}x${occlusionHeight}|${view.uuid}|${(view as THREE.OrthographicCamera).projectionMatrix.elements.join()}`;
    if (key !== stillKey || !standsStill(view)) {
      stillFrames = 0;
      stillKey = key;
      stillPosition.copy(view.position);
      stillQuaternion.copy(view.quaternion);
    }
    if (stillFrames < OCCLUSION_STILL_FRAMES) {
      occlusionNoiseShift.set(
        (stillFrames * GOLDEN_RATIO_FRACTION) % 1,
        (stillFrames * GOLDEN_RATIO_FRACTION * GOLDEN_RATIO_FRACTION) % 1,
      );
      averageOcclusion(occlusionWidth, occlusionHeight);
      stillFrames += 1;
      // not averaged enough yet: one more frame
      if (stillFrames < OCCLUSION_STILL_FRAMES) dirty = Math.max(dirty, 1);
    }
    occlusionParts.blendMaterial.uniforms.tDiffuse.value = averageTarget.texture;
    occlusionParts._renderPass(renderer, occlusionParts.blendMaterial, null);
    // the see-through things over the picture, on the solid things' depths
    const late = new Set<THREE.Material>();
    for (const object of moving)
      object.traverse(part => {
        const drawn = part as THREE.Object3D & {material?: THREE.Material | THREE.Material[]};
        if (drawn.material) for (const material of [drawn.material].flat()) late.add(material);
      });
    const solid = hideMaterials(material => !material.transparent && !late.has(material));
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.shadowMap.needsUpdate = false;
    renderer.render(scene, view);
    renderer.autoClear = autoClear;
    showMaterials(solid);
  }
  /** Whether the camera stands within half a pixel of where the still frames were drawn from. */
  function standsStill(view: THREE.Camera): boolean {
    const ortho = view as THREE.OrthographicCamera;
    const worldPerPixel = ortho.isOrthographicCamera
      ? (ortho.right - ortho.left) / ortho.zoom / (renderer.domElement.clientWidth || 1)
      : EYE_STILL_METRES;
    const turned =
      2 * Math.acos(Math.min(1, Math.abs(view.quaternion.dot(stillQuaternion)))) * OCCLUSION_TURN_REACH_M;
    return view.position.distanceTo(stillPosition) + turned <= worldPerPixel / 2;
  }
  /** One still frame's occlusion worked out, smoothed and mixed into the average of the still frames before it. */
  function averageOcclusion(width: number, height: number): void {
    // the depths, normals and occlusion worked out (output Off draws nothing)
    occlusion.render(
      renderer,
      null as unknown as THREE.WebGLRenderTarget,
      null as unknown as THREE.WebGLRenderTarget,
      0,
      false,
    );
    // smoothed again, back and forth between the smoothed buffer and the raw one (the raw one is not needed any more)
    let smoothed = occlusionParts.pdRenderTarget;
    let spare = occlusionParts.gtaoRenderTarget;
    for (let pass = 0; pass < OCCLUSION_SMOOTHING_PASSES; pass++) {
      occlusionParts.pdMaterial.uniforms.tDiffuse.value = smoothed.texture;
      occlusionParts._renderPass(renderer, occlusionParts.pdMaterial, spare);
      [smoothed, spare] = [spare, smoothed];
    }
    // GTAOPass smooths its raw buffer the next frame
    occlusionParts.pdMaterial.uniforms.tDiffuse.value = occlusionParts.gtaoRenderTarget.texture;
    if (averageTarget.width !== width || averageTarget.height !== height) {
      averageTarget.setSize(width, height);
      averageSpare.setSize(width, height);
    }
    occlusionAverage.uniforms.tNew.value = smoothed.texture;
    occlusionAverage.uniforms.tAverage.value = averageTarget.texture;
    occlusionAverage.uniforms.weight.value = 1 / (stillFrames + 1);
    occlusionParts._renderPass(renderer, occlusionAverage, averageSpare);
    [averageTarget, averageSpare] = [averageSpare, averageTarget];
  }
  const movingLayer = new MovingLayer(renderer, scene);
  // the outline round the thing or the lamp pointed at (highlight.ts): over every frame, the home not drawn again for it
  const highlight = new Highlight(renderer);
  /** Whether this frame is drawn for the outline alone, the home and its view as they were. */
  let onlyHighlight = false;
  const highlighted: Record<'item' | 'lamp', string | null> = {item: null, lamp: null};
  function setHighlight(kind: 'item' | 'lamp', id: string | null): void {
    if (highlighted[kind] === id) return;
    highlighted[kind] = id;
    const {item, lamp} = highlighted;
    if (lamp) highlight.show('lamp:' + lamp, () => shownBy(fixtures, 'lamp', lamp));
    else highlight.show(item && 'item:' + item, () => shownBy(furn, 'id', item));
  }
  function shownBy(group: THREE.Group, field: 'id' | 'lamp', id: string | null): THREE.Object3D[] {
    if (!group.visible) return [];
    return group.children.filter(child => child.userData[field] === id && child.visible);
  }
  /** What moves by itself now: the airflow, and the appliances at work (whole: their other parts may flicker or show through). */
  function movingNow(): THREE.Object3D[] {
    const flows = [...airs.values()].map(({group}) => group).filter(group => group.visible);
    return [...flows, ...running];
  }
  /** Hides the materials of the shown meshes and sprites that pass the test, for one render; showMaterials brings them back. */
  /** The curtains and blinds shown (furniture that moves open and shut): drawn over the occlusion (drawnLate). */
  function movingThings(): THREE.Object3D[] {
    return furn.children.filter(object => object.visible && object.userData.setOpen);
  }
  function hideMaterials(test: (material: THREE.Material) => boolean): THREE.Material[] {
    const hidden: THREE.Material[] = [];
    scene.traverseVisible(object => {
      const drawn = object as THREE.Object3D & {material?: THREE.Material | THREE.Material[]};
      if (!drawn.material) return;
      for (const material of [drawn.material].flat()) {
        if (material.visible && test(material)) {
          material.visible = false;
          hidden.push(material);
        }
      }
    });
    return hidden;
  }
  function showMaterials(hidden: THREE.Material[]): void {
    for (const material of hidden) material.visible = true;
  }
  const occlusionSize = new THREE.Vector2();
  const setPixelRatio = (ratio: number): void => {
    renderer.setPixelRatio(ratio);
  };
  const controls = new OrbitControls(camera, renderer.domElement);
  renderer.domElement.style.cursor = 'grab';
  controls.addEventListener('start', () => {
    renderer.domElement.style.cursor = 'grabbing';
  });
  controls.addEventListener('end', () => {
    renderer.domElement.style.cursor = 'grab';
  });
  // Like Blender: middle button orbits, Shift + middle pans; left orbits too (a trackpad has no middle button), Shift + left pans.
  controls.mouseButtons = {LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN};
  // Trackpad like Blender: two fingers orbit, Shift + two fingers pan, pinch zooms. Mouse wheel zooms.
  renderer.domElement.addEventListener(
    'wheel',
    e => {
      if (!controls.enabled) return; // a still picture (the compact dashboard card): the page scrolls
      // wheelDeltaY: the browsers' own field, not in the standard event; a mouse wheel moves in steps of 120
      const wheelDeltaY = (e as WheelEvent & {wheelDeltaY?: number}).wheelDeltaY;
      const mouse =
        e.deltaX === 0 && wheelDeltaY !== undefined && wheelDeltaY !== 0 && wheelDeltaY % 120 === 0;
      if (e.ctrlKey || mouse) return; // OrbitControls zooms by itself
      e.preventDefault();
      e.stopImmediatePropagation();
      movedByHand();
      tween = null;
      const off = camera.position.clone().sub(controls.target);
      if (e.shiftKey) {
        const k = 1 / (camera.zoom * 60);
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
        const d = right.multiplyScalar(e.deltaX * k).add(up.multiplyScalar(-e.deltaY * k));
        controls.target.add(d);
        camera.position.add(d);
      } else {
        const sph = new THREE.Spherical().setFromVector3(off);
        sph.theta += e.deltaX * 0.005;
        sph.phi = Math.max(
          controls.minPolarAngle + 0.01,
          Math.min(controls.maxPolarAngle, sph.phi + e.deltaY * 0.005),
        );
        camera.position.copy(controls.target).add(off.setFromSpherical(sph));
      }
      camera.lookAt(controls.target);
    },
    {passive: false, capture: true},
  );
  const sceneryClock = new SceneryClock();
  const onMotion = () => {
    controls.enableDamping = !reducedMotion();
    sceneryClock.pause();
    redraw();
  };
  onMotion();
  motion?.addEventListener('change', onMotion);
  controls.dampingFactor = 0.12;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.minZoom = LEAST_ZOOM;
  controls.maxZoom = 6;
  // the wheel and a pinch zoom where the pointer is, as on the plan, not into the middle (the walks of 12.12)
  controls.zoomToCursor = true;
  // Daylight is soft, like inside an apartment, not sun through a removed roof: diffuse from above (sky and floor bounce), sun
  // high and weaker, shadow with a blurred edge. That way there are no big slanted shadows on walls, while shadows under furniture and corner shading remain.
  const hemi = new THREE.HemisphereLight(0xf6f6ff, 0xb39f88, DAY.h);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e6, DAY.s);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = SOFT;
  scene.add(sun, sun.target);
  // real materials (D-143): their pictures are sharp at a slant, and the view draws again as each surface is decoded
  setSurfaceAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  // what the light falls on in the home, and stands in its way: its version (inside-light.ts)
  let thingsVersion = 0;
  const stopSurfaces = onSurfaceLoad(() => {
    thingsVersion++;
    redraw();
  });
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = DAY.e;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), groundShade(0.22));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  ground.receiveShadow = true;
  scene.add(ground);
  // The background is a studio, not a void (D-032): a soft gradient towards the window edges, under the model a light platform with a 1 m grid (like the plan's
  // grid), fading towards the edges. Colors follow the theme, day and night; with a lamp selected they darken together with the overall light. Tone mapping leaves it alone.
  const NOISE = '(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.';
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {cIn: {value: new THREE.Color()}, cOut: {value: new THREE.Color()}, asp: {value: 1}},
      vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,1.,1.);}',
      fragmentShader: `uniform vec3 cIn,cOut;uniform float asp;varying vec2 vU;
      void main(){vec2 p=(vU-vec2(.5,.6))*vec2(asp,1.)/(.5*max(asp,1.));
        gl_FragColor=vec4(mix(cIn,cOut,smoothstep(.1,1.4,length(p))),1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=${NOISE};}`,
    }),
  );
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1e3;
  backdrop.raycast = () => {};
  scene.add(backdrop);
  const stage = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        cG: {value: new THREE.Color()},
        cL: {value: new THREE.Color()},
        aG: {value: 0},
        aL: {value: 0},
        aC: {value: 0},
        ctr: {value: new THREE.Vector2()},
        rad: {value: 10},
        fade: {value: 1},
        htAoA: AOU.htAoA,
        htAoB: AOU.htAoB,
        htAoBox: AOU.htAoBox,
      },
      vertexShader:
        'varying vec2 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xz;gl_Position=projectionMatrix*viewMatrix*w;}',
      // shadow around the house comes from the same shading map as the walls (exterior walls, 1 m radius), ignoring hidden facades
      fragmentShader: `uniform vec3 cG,cL;uniform float aG,aL,aC,rad,fade;uniform vec2 ctr;uniform sampler2D htAoA,htAoB;uniform vec4 htAoBox;varying vec2 vW;
      void main(){float k=1.-smoothstep(.4,1.,length(vW-ctr)/rad);k*=k;vec2 fw=fwidth(vW),g=abs(fract(vW+.5)-.5)/fw;
        float l=(1.-min(min(g.x,g.y),1.))*aL*clamp(1.4-max(fw.x,fw.y)*8.,0.,1.),a=(aG+l*(1.-aG))*k;
        vec2 uv=(vec2(vW.x,-vW.y)-htAoBox.xy)*htAoBox.zw;vec4 A=texture2D(htAoA,uv);
        float c=clamp((A.g+A.b+A.a+texture2D(htAoB,uv).r)*2.,0.,1.)*aC;float o=c+a*(1.-c);
        gl_FragColor=vec4((cG*aG*(1.-l)+cL*l)/max(aG+l*(1.-aG),1e-4)*a*(1.-c)/max(o,1e-4),o*fade);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=${NOISE};}`,
    }),
  );
  stage.rotation.x = -Math.PI / 2;
  stage.position.y = STAGE_Y;
  stage.renderOrder = -1;
  stage.raycast = () => {};
  scene.add(stage);

  let model: THREE.Group | null = null;
  let sides: FacadeGroup[] = [];
  let floors = new Map<string, THREE.Mesh>();
  // The room selected in the editor (select) and the rooms someone is in (setPresence): their floors glow (glowFloors).
  let selectedFloor: string | null = null;
  let presentRooms = new Set<string>();
  let heatedRooms = new Set<string>();
  let occluders: THREE.Mesh[] = [];
  // the windows' daylight panels by room (the realistic quality): made with the walls, kept to their rooms by the mask
  let reserve: ReturnType<typeof floorLightReserve> | undefined;
  const windowLights = new Map<string, THREE.RectAreaLight[]>();
  const windowLightGroup = new THREE.Group();
  scene.add(windowLightGroup);
  let framed = false;
  let userMoved = false;
  let closeUp: CloseUp | null = null;
  let aoMs = 0;
  const sunAt = new THREE.Vector3();
  const sunDir = new THREE.Vector3();
  // the sun through the windows: its way from the home's middle (set with the walls), and the unseen shell casting its shadow
  const windowSunWay = new THREE.Vector3(0, 1, 0);
  // the home seen from outside (its facades whole, its roof on) and its roof
  let outsideView = false;
  let lot: YardModel | undefined;
  const plotBackground = yardBackdrop(backdrop.material);
  let plotGround: YardGround | undefined;
  function showGround(): void {
    const atPlot = outsideView && !!plotGround && !landscape && !inside.drawn;
    if (plotGround) plotGround.group.visible = atPlot;
    stage.visible = ground.visible = !landscape && !atPlot;
  }
  let lotKey = '';
  let lotShown: Yard | undefined;
  function setYard(yard: Yard | undefined, level: number, positions: (number | null)[]): void {
    const key = yard
      ? JSON.stringify([
          level,
          yard.boundary,
          yard.fences,
          yard.height,
          yard.stonePosts,
          yard.sideHeights,
          yard.sideStonePosts,
          yard.surface,
          yard.beds,
          yard.gates.map(g => [g.edge, g.at, g.width, g.kind, g.reverse]),
        ])
      : '';
    const rebuild = key !== lotKey;
    if (rebuild) {
      const way = yard && lotShown && plotWay(lotShown, yard);
      if (way) moveWithPlot(way);
      if (JSON.stringify(lotShown?.boundary) !== JSON.stringify(yard?.boundary)) {
        plotGround?.dispose();
        plotGround = yard
          ? yardGround(yard.boundary, STUDIO_FAR_METRES, plotBackground, stage.material, ground.material)
          : undefined;
        if (plotGround) scene.add(plotGround.group);
      }
      if (plotGround) plotGround.group.position.y = level;
      showGround();
      lotShown = yard && structuredClone(yard);
      lot?.dispose();
      lot = yard ? yardModel(yard) : undefined;
      lotKey = key;
      if (lot) {
        lot.group.position.y = level;
        lot.group.visible = outsideView;
        scene.add(lot.group);
      }
    }
    lot?.aim(positions, rebuild);
    if (rebuild && model && outsideView && !userMoved) {
      framed = true;
      frame(modelBox(model));
    }
  }
  // The house is moved in its plot, and in the plan's own metres that is the plot moving under it. A view turned by hand goes
  // with the plot, so on the screen the plot stands still and the house moves; any other view is fitted anew below.
  function moveWithPlot([dx, dy]: Vector): void {
    if (!outsideView || !userMoved || landscapeView) return;
    const way = new THREE.Vector3(dx, 0, -dy);
    controls.target.add(way);
    camera.position.add(way);
  }
  let homeRoof: THREE.Object3D | null = null;
  // the solar panels on it, and the readings lit under their glass (setSolar)
  let homeSolar: THREE.Object3D | null = null;
  let solarReadings: SolarReadings = {power: null, water: null};
  const solarDisplays = new Map<SolarUse, SolarDisplay>();
  // Each view owns its tinted materials. The preview never recolors a shared roof material.
  const wallMat = withAO(
    new THREE.MeshStandardMaterial({color: buildingColors.wall, roughness: 0.92}),
    AOU,
    true,
  );
  // Skirting boards and door and window trim (D-080).
  const trimMat = new THREE.MeshStandardMaterial({color: buildingColors.trim, roughness: 0.5});
  const facadeMat = withAO(
    new THREE.MeshStandardMaterial({color: buildingColors.facade, roughness: 0.95}),
    AOU,
    true,
  );
  const facadePaint = new Map<string, THREE.MeshStandardMaterial>();
  function exterior(band: WallBand, fallback = facadeMat): THREE.MeshStandardMaterial {
    if (!band.facade) return fallback;
    let paint = facadePaint.get(band.facade);
    if (!paint) {
      paint = withAO(new THREE.MeshStandardMaterial({color: band.facade, roughness: 0.95}), AOU, true);
      paint.userData.facade = true;
      facadePaint.set(band.facade, paint);
    }
    return paint;
  }
  function wallMaterials(band: WallBand): THREE.Material[] {
    const paint = exterior(band);
    return [band.last ? capMat : paint, paint];
  }
  function ceilingAt(walls: WallPlan, point: Point): number {
    return (
      walls.ceilings?.find(piece =>
        piece.footprint.some(
          ([outer, ...holes]) => pointIn(point, outer) && !holes.some(hole => pointIn(point, hole)),
        ),
      )?.height ?? walls.height
    );
  }
  const capMat = new THREE.MeshStandardMaterial({color: buildingColors.cap, roughness: 0.8});
  const slabMat = new THREE.MeshStandardMaterial({color: buildingColors.slab, roughness: 0.9});
  // The floors under the one shown (D-145): plain outer walls a shade quieter than the floor shown, windows as dark panes.
  const belowWallMat = new THREE.MeshStandardMaterial({color: buildingColors.belowWall, roughness: 0.95});
  // the exterior walls and the tall furniture going into the floor and out of it as the home is turned (wall-slide.ts)
  const slides = new WallSlides({
    renderer,
    scene,
    camera,
    shadowsChanged: () => shadows.markChanged(),
    edge: capMat,
    floor: slabMat,
  });
  let landscape: Landscape | null = null;
  let skyLight: SkyLight | undefined;
  let undoRoofFinish: (() => void) | undefined;
  function finishRoof(): void {
    undoRoofFinish?.();
    undoRoofFinish = homeRoof ? landscape?.finishes?.dressRoof(homeRoof) : undefined;
  }
  let landscapeView: HomeView | null = null;
  let landscapeInterior = false;
  let floorsApart = false;
  function fitLandscape(box: THREE.Box3): void {
    landscapeView = landscape?.fit(box, ground.position.y, floorsApart) ?? null;
  }
  function setLandscape(layer: Landscape | null, interior = false): void {
    // Entering a floor changes the camera destination, not the scenery or its clock.
    landscapeInterior = interior;
    if (landscape === layer) return;
    landscape?.cache?.release();
    if (landscape) scene.remove(landscape.group);
    landscape = layer;
    showSurroundings();
    sceneryClock.pause();
    landscapeView = null;
    if (layer) scene.add(layer.group);
    const colors = layer?.finishes?.colors ?? buildingColors;
    wallMat.color.setHex(colors.wall);
    trimMat.color.setHex(colors.trim);
    facadeMat.color.setHex(colors.facade);
    capMat.color.setHex(colors.cap);
    slabMat.color.setHex(colors.slab);
    belowWallMat.color.setHex(colors.belowWall);
    finishRoof();
    if (model) bakeWalls(roomsNow);
    camera.near = layer ? -250 : 0.1;
    camera.far = layer ? 350 : STUDIO_FAR_METRES;
    camera.updateProjectionMatrix();
    tween = null;
    if (model) {
      setMoved(false);
      if (!layer && saved && !outsideView && !wholeBelow) applyView(saved);
      else frame(modelBox(model));
    }
    redraw();
  }
  /**
   * What is round the home: the studio with its platform, or the landscape; at eye level the sky (eye-level.ts) in place of the
   * studio and of the landscape's own sky and waters, which are drawn for the view from above alone. The landscape's land stays.
   */
  function showSurroundings(): void {
    const eyeLevel = inside.drawn;
    const effects = landscape?.effects;
    backdrop.visible = !landscape && !eyeLevel;
    showGround();
    stage.material.uniforms.fade.value = 1;
    if (effects) effects.visible = !eyeLevel;
    // the air conditioners' airflow is drawn with the landscape's moving things, or with the home
    (effects && !eyeLevel ? effects : scene).add(airGrp);
    if (eyeLevel) landscape?.cache?.release();
  }
  // Zoomed into the home seen from outside, its roof lifts off like a dollhouse's lid: the top floor's rooms show over its
  // whole facades. Zoomed back out, the roof is put back (setRoofLid: Preview's and the card's "Outside").
  let roofLid = false;
  let roofLifted = false;
  // It lifts once the view is zoomed in this far past the home fitted whole (zoom 1), and is put back under the lower mark:
  // between the two it stays as it is, so a hand resting near one mark does not make it flicker.
  const ROOF_LIFT_ZOOM = 1.5;
  const ROOF_BACK_ZOOM = 1.3;
  // On a plot, zoom 1 fits the plot, and the house is a part of it: the marks go up by how many times the frame of both is larger
  // than the house's own, so the roof lifts when the house itself is as large as it would be without a plot. Not past the zoom
  // a hand can reach.
  let plotSpread = 1;
  const MOST_SPREAD = 3;
  let sunShell: THREE.Group | null = null;
  // The shading map is recomputed with the walls (~20 ms). Edits come in a stream (dragging a corner or a wall), so the map is coarse (8 cm, 4 times
  // faster) and precise 200 ms after the last edit: the shadow always matches the walls, and the frame does not stutter.
  let aoAt = 0;
  let aoTimer: ReturnType<typeof setTimeout> | number = 0;
  function bakeShade(plan2d: WallPlan): void {
    const t0 = performance.now();
    const rush = t0 - aoAt < 300;
    aoAt = t0;
    clearTimeout(aoTimer);
    const ao = bakeAO(plan2d, rush ? {px: 0.08} : {});
    if (ao) {
      AOU.htAoA.value.dispose();
      AOU.htAoB.value.dispose();
      AOU.htAoA.value = ao.A;
      AOU.htAoB.value = ao.B;
      AOU.htAoBox.value.copy(ao.box);
      wallBounce(AOU, roomsNow, layerLights);
    }
    aoMs = performance.now() - t0;
    if (rush)
      aoTimer = setTimeout(() => {
        aoAt = 0;
        if (model) {
          bakeShade(plan2d);
          redraw();
        }
      }, 200);
  }
  // the sun is over the viewer's left shoulder; reposition only when the camera has been rotated
  function placeSun(d: THREE.Vector3): void {
    if (sunDir.dot(d) > 0.9999) return;
    sunDir.copy(d);
    const c = Math.cos(SUN.turn);
    const s = Math.sin(SUN.turn);
    sun.position.set(
      sunAt.x + (-d.x * c + d.z * s) * SUN.back,
      SUN.up,
      sunAt.z + (-d.z * c - d.x * s) * SUN.back,
    );
    shadows.markChanged();
  }
  // The sun follows the view once the view has settled, catching up over a few frames. Moved with the camera on every frame of a
  // turn, the shadow map was drawn from a new angle each time and shadow edges crawled and flickered along wall joints and corners.
  // → true while it is still on its way (one more frame is wanted)
  const sunNext = new THREE.Vector3();
  /** Whether the sun shines through the windows now (WINDOW_SUN): the realistic quality by day. */
  function windowSun(): boolean {
    return realMaterials() && !night;
  }
  /** The sun for the light now: still, through the windows, its shell casting; else over the viewer's shoulder, no shell. */
  function placeSunForLight(): void {
    const through = windowSun();
    if (sunShell) sunShell.visible = through;
    if (skyLight) {
      sun.position.fromArray(skyLight.direction).multiplyScalar(WINDOW_SUN.off).add(sunAt);
      sun.target.position.copy(sunAt);
    } else if (through) {
      sun.position.copy(sunAt).addScaledVector(windowSunWay, WINDOW_SUN.off);
      sun.target.position.copy(sunAt);
    } else {
      sunDir.set(0, 0, 0);
      sun.target.position.copy(sunAt);
    }
    shadows.markChanged();
  }
  function sunToward(d: THREE.Vector3): boolean {
    if (skyLight || windowSun()) return false;
    const k = sunDir.dot(d);
    if (sunDir.lengthSq() < 0.5 || k > 0.995 || k < -0.3) {
      placeSun(d);
      return k <= 0.9999;
    } // there, nearly there, or turned right round: at once
    sunNext.copy(sunDir).lerp(d, 0.35).normalize();
    placeSun(sunNext);
    return true;
  }
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  // rotated by hand: when the view really moved, not just a press: a click on the 3D window swaps the windows
  let grab = false;
  controls.addEventListener('start', () => {
    grab = true;
  });
  controls.addEventListener('end', () => {
    grab = false;
  });
  controls.addEventListener('change', () => {
    if (grab) movedByHand();
  });
  const dir = new THREE.Vector3();
  // Wall finishes: the side map (which finish each side of a room has), rebuilt with the rooms, ~ms.
  function bakeWalls(rooms: Room[]): void {
    const finishes = landscape?.finishes;
    const height = plan2dNow?.height ?? WALL.height;
    const f = bakeFinish(finishes ? rooms.map(room => finishes.walls(room, height)) : rooms);
    const old = [AOU.htFin.value, AOU.htFinTab.value, AOU.htFinStk.value];
    if (f) {
      AOU.htFin.value = f.tex;
      AOU.htFinTab.value = f.tab;
      AOU.htFinStk.value = f.stk;
      const [originX, originY, inverseWidth, inverseHeight] = f.box;
      AOU.htFinBox.value.set(originX, originY, inverseWidth, inverseHeight);
    } else AOU.htFinBox.value.set(0, 0, 0, 0);
    const now = [AOU.htFin.value, AOU.htFinTab.value, AOU.htFinStk.value];
    for (const t of old) if (!now.includes(t) && t.image?.width > 1) t.dispose();
  }
  // Pieces of the floor (pieces.ts, D-084): a tiled kitchen area in a parquet room — over the room's floor, 1 mm up,
  // the pattern laid along the same walls as the room's (outline: laidAlong).
  function addFloorPieces(room: Room, outline: Outline, floorMesh: THREE.Mesh, selected: boolean): void {
    // FLOOR_KINDS: a floor finish key → the finish; any other key is none
    for (const piece of floorPieces(room, isFloorKind)) {
      const kind = FLOOR_KINDS[piece.k];
      const pattern = usedPattern('floor', piece.k, piece.pattern);
      const toVectors = (ring: Outline): THREE.Vector2[] => ring.map(([x, y]) => new THREE.Vector2(x, y));
      const shape = new THREE.Shape(toVectors(piece.rings[0]));
      for (const hole of piece.rings.slice(1)) shape.holes.push(new THREE.Path(toVectors(hole)));
      const geometry = new THREE.ShapeGeometry(shape);
      geometry.rotateX(-Math.PI / 2);
      floorUV(geometry, outline, floorRepeat(piece.k, pattern));
      const material = withAO(
        new THREE.MeshStandardMaterial({
          map: floorTexture(piece.k, aniso, piece.tint, pattern),
          roughness: kind.rough,
          emissive: 0x2f6fd0,
          emissiveIntensity: selected ? 0.35 : 0,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
        AOU,
        false,
      );
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      mesh.position.y = 0.001;
      mesh.userData.own = true;
      floorMesh.add(mesh);
    }
  }
  /** Each window's daylight panel, facing into its room, in the realistic quality; none in the light one. */
  function placeWindowLights(roomList: Room[], openingList: PlacedOpening[]): void {
    const previous = windowLightGroup.children.slice() as THREE.RectAreaLight[];
    windowLightGroup.clear();
    windowLights.clear();
    if (!realMaterials()) {
      for (const light of previous) light.dispose();
      return;
    }
    for (const opening of openingList) {
      if (opening.kind !== 'window') continue;
      const room = roomList.find(each => each.id === opening.at?.room);
      if (!room || room.solid) continue;
      const [ax, ay] = opening.a;
      const [bx, by] = opening.b;
      const width = Math.hypot(bx - ax, by - ay);
      const bottom = opening.bottom ?? 0.9;
      const top = opening.top ?? 2.1;
      if (width < 0.1 || top - bottom < 0.1) continue;
      // into the room: the side of the window's line its room lies on
      let inward: Point = [-(by - ay) / width, (bx - ax) / width];
      const middle: Point = [(ax + bx) / 2, (ay + by) / 2];
      const probe: Point = [middle[0] + inward[0] * 0.4, middle[1] + inward[1] * 0.4];
      if (!pointIn(probe, room.polygon)) inward = [-inward[0], -inward[1]];
      const at: Point = [
        middle[0] + inward[0] * WINDOW_LIGHT_INSET_METRES,
        middle[1] + inward[1] * WINDOW_LIGHT_INSET_METRES,
      ];
      const light = previous.pop() ?? new THREE.RectAreaLight(WINDOW_DAYLIGHT_COLOR, 0);
      light.width = width;
      light.height = top - bottom;
      light.position.set(at[0], (bottom + top) / 2, -at[1]);
      light.lookAt(at[0] + inward[0], (bottom + top) / 2, -(at[1] + inward[1]));
      windowLightGroup.add(light);
      windowLights.set(room.id, [...(windowLights.get(room.id) ?? []), light]);
    }
    // A change in light count recompiles every lit shader. Keep a small number
    // of unused window lights dark when revisiting floors on the same island.
    if (reserve) {
      const extra = Math.min(
        4,
        Math.max(previous.length, reserve.windows - windowLightGroup.children.length),
      );
      for (let i = 0; i < extra; i++) {
        const light = previous.pop() ?? new THREE.RectAreaLight(WINDOW_DAYLIGHT_COLOR, 0);
        light.intensity = 0;
        windowLightGroup.add(light);
      }
    }
    for (const light of previous) light.dispose();
    setWindowDaylight();
  }
  /** How light it is outside: 0 at night, 1 by full day. */
  const dayBrightness = (): number => skyLight?.brightness ?? (night ? 0 : 1);
  const windowDaylight = (): number => WINDOW_DAYLIGHT * amb * dayBrightness();
  /** The windows' daylight as the light is now: by day in the realistic quality, darkened with the scene for a lamp. */
  function setWindowDaylight(share = 1): void {
    const strength = windowDaylight() * share;
    for (const lights of windowLights.values()) for (const light of lights) light.intensity = strength;
  }
  // The floors under the one shown (D-145): quiet blocks, lit but casting and taking no shadow (the sun's shadow
  // camera covers the floor shown). Away from the plot, the ground goes down under the lowest.
  // The facade tool works on every level. Other tools must still see through the floors below.
  const facadeRay = new THREE.Raycaster();
  function lowerSurface(
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    const intersect = mesh.raycast.bind(mesh);
    mesh.raycast = (ray, hits) => {
      if (ray === facadeRay) intersect(ray, hits);
    };
    return mesh;
  }
  const below = new THREE.Group();
  scene.add(below);
  // the staircases coming up from the floor right under the one shown: its floor is open over them (set)
  // the staircases of the floor under the one shown, for walking down them (inside-view.ts); null: none under it
  let stairsBelow: {stairs: Item3d[]; y: number} | null = null;
  let wellsUp: Outline[] = [];
  // What the view fits: the floor shown, and of the floors under it only their top (BELOW_IN_FIT): the house is seen going
  // on down while the floor shown stays large, however many floors are under it.
  const BELOW_IN_FIT = 1.5;
  const modelBox = (shown: THREE.Group): THREE.Box3 => {
    const box = new THREE.Box3().setFromObject(shown);
    if (below.children.length) {
      box.union(new THREE.Box3().setFromObject(below));
      // the whole home seen at once fits every floor, and so does the home seen from outside: its ground floor was cut off
      if (!wholeFloors.size && !outsideView) box.min.y = Math.max(box.min.y, -STOREY_SLAB - BELOW_IN_FIT);
    }
    // the home seen from outside fits its roof too, lifted or not: its ridge went past the view's edge
    if (homeRoof && outsideView) box.union(new THREE.Box3().setFromObject(homeRoof));
    plotSpread = 1;
    if (lot && outsideView) {
      const houseFrame = frameWidthFor(box);
      box.union(new THREE.Box3().setFromObject(lot.group));
      if (!landscape) plotSpread = Math.min(MOST_SPREAD, frameWidthFor(box) / houseFrame);
    }
    return box;
  };
  /** Half the width of the view that fits a box from the home's usual side, metres. */
  function frameWidthFor(box: THREE.Box3): number {
    const seenFrom = new THREE.Object3D();
    seenFrom.position.setFromSphericalCoords(1, home.phi, home.theta);
    // an object looks along its z axis, a camera against it: from behind a box is as wide and as high
    seenFrom.lookAt(0, 0, 0);
    seenFrom.updateMatrixWorld();
    const seen = box.clone().applyMatrix4(seenFrom.matrixWorld.clone().invert());
    const halfWidth = (seen.max.x - seen.min.x) / 2;
    const halfHeight = (seen.max.y - seen.min.y) / 2;
    return halfWidthToFit([halfWidth, halfHeight], host.clientWidth || 1, host.clientHeight || 1);
  }
  // The whole home seen at once (LowerStorey.whole): the floors under the one shown open, their facades and their tall
  // furniture hiding from the camera as the floor shown's do (the loop below), and the view fitting all of them.
  let belowSides: {grp: THREE.Group; out: THREE.Vector3}[] = [];
  /** The ceilings over one-storey wings of the floors drawn as blocks, each with its underside's height. */
  let wingCeilings: {mesh: THREE.Mesh; bottom: number}[] = [];
  let belowItems: THREE.Object3D[] = [];
  let wholeBelow = false;
  // the floors of those floors' rooms (`floor|room`), and which of them are lit (setBelowLit)
  const belowFloors = new Map<string, THREE.MeshStandardMaterial>();
  let belowLit = new Set<string>();
  // how bright a lit room's floor glows at night, and in what light: warm, as the lamps' own
  const BELOW_GLOW = 0.45;
  const BELOW_GLOW_COLOR = 0xffc68e;
  function applyBelowGlow(): void {
    for (const [key, material] of belowFloors) {
      material.emissive.setHex(BELOW_GLOW_COLOR);
      material.emissiveIntensity = night && belowLit.has(key) ? BELOW_GLOW : 0;
    }
    redraw();
  }
  // A floor's name lying on the ground before it (the whole home side by side): flat text, light on the dark ground and dark
  // on the light one (setTheme), never picked.
  const groundLabels: THREE.MeshBasicMaterial[] = [];
  const LABEL_HEIGHT_METRES = 0.6;
  function groundLabel({name, x, y}: {name: string; x: number; y: number}): THREE.Mesh {
    const canvas = document.createElement('canvas');
    const px = 96;
    const context = canvas.getContext('2d')!;
    const font = `600 ${px}px Inter, system-ui, -apple-system, Segoe UI, sans-serif`;
    context.font = font;
    canvas.width = Math.ceil(context.measureText(name).width) + px;
    canvas.height = Math.ceil(px * 1.4);
    context.font = font;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#ffffff';
    context.fillText(name, canvas.width / 2, canvas.height / 2);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = aniso;
    const material = new THREE.MeshBasicMaterial({map: texture, transparent: true, depthWrite: false});
    groundLabels.push(material);
    paintGroundLabels();
    const height = LABEL_HEIGHT_METRES * (canvas.height / px);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry((height * canvas.width) / canvas.height, height),
      material,
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.01, -y);
    mesh.raycast = () => {};
    mesh.userData.own = true;
    return mesh;
  }
  function paintGroundLabels(): void {
    for (const material of groundLabels) {
      material.color.setHex(dark ? 0xe9ecf2 : 0x2a2f3a);
      material.opacity = dark ? 0.88 : 0.8;
    }
  }
  function setBelowLit(rooms: string[]): void {
    belowLit = new Set(rooms);
    applyBelowGlow();
  }
  /** The floors drawn whole under the shown one (LowerStorey.whole), by id: their group and rooms, for a room's glow. */
  const wholeFloors = new Map<string, {group: THREE.Group; rooms: Room[]; covered: boolean}>();
  /** What moves in those floors' openings, by the floor's id, and the ways out of the home on each. */
  interface BelowOpenings {
    sashes: DrivenLeaves;
    leaves: DrivenLeaves;
    garages: DrivenGarageDoors;
    waysOut: string[];
  }
  const belowOpenings = new Map<string, BelowOpenings>();
  function setBelowOpenings(list: StoreyOpenings[]): void {
    const still = reducedMotion();
    for (const {floor, windows, doors, garages} of list) {
      const openings = belowOpenings.get(floor);
      if (!openings) continue;
      openings.sashes.setStates(windows, still);
      openings.leaves.setStates([...doors, ...shutWaysOut(openings.waysOut, doors)], still);
      openings.garages.setStates(garages, still);
    }
    redraw();
  }
  const furnitureModels = new FurnitureModels(8 * 1024 * 1024);
  const lowerModels: THREE.Group[] = [];
  function lowerModel(item: Item3d): THREE.Group {
    const object = furnitureModels.acquire(item);
    lowerModels.push(object);
    return object;
  }
  function releaseLowerModels(): void {
    // Detach furniture before disposing the floor. Another floor can still use its buffers.
    for (const object of lowerModels) {
      object.removeFromParent();
      furnitureModels.release(object);
    }
    lowerModels.length = 0;
  }
  function setBelow(list: LowerStorey[]): void {
    releaseLowerModels();
    below.traverse(o => {
      if (isMesh(o)) {
        o.geometry.dispose();
        if (o.userData.own) (o.material as THREE.Material).dispose();
      }
    });
    for (const material of groundLabels) {
      material.map?.dispose();
      material.dispose();
    }
    groundLabels.length = 0;
    // a glow in a floor drawn under the shown one goes with it
    dropRoomFx();
    wholeFloors.clear();
    below.clear();
    wellsUp = [];
    stairsBelow = null;
    floorVersion++;
    belowSides = [];
    wingCeilings = [];
    belowItems = [];
    belowFloors.clear();
    // A detached building is visible on an ordinary floor view, which keeps its saved camera.
    wholeBelow = list.some(storey => storey.whole && !storey.whole.detached);
    floorsApart = list.some(storey => storey.whole?.apart);
    let lowest = 0;
    for (const storey of list) {
      const group = new THREE.Group();
      group.position.y = storey.y;
      if (storey.whole) {
        const apart = storey.whole.apart;
        if (apart) {
          // aside, on the ground, its name before it (and the floor shown's, once)
          group.position.x = apart.dx;
          below.add(groundLabel(apart.label));
          if (storey.under) below.add(groundLabel(apart.shownLabel));
        }
        dressedStorey(group, storey, storey.whole);
        // stacked, a floor lies under the ones over it: its rooms are hidden from above
        wholeFloors.set(storey.whole.id, {
          group,
          rooms: storey.whole.rooms,
          covered: !apart && !storey.whole.detached,
        });
        if (storey.under) wellsUp = storey.stairs.map(item => itemOutline(item).pts);
        if (storey.under && !apart) stairsBelow = {stairs: storey.stairs, y: storey.y};
        below.add(group);
        lowest = Math.min(lowest, storey.y);
        continue;
      }
      const add = (
        g: THREE.BufferGeometry | null,
        m: THREE.Material | THREE.Material[],
      ): THREE.Mesh | null => {
        if (!g) return null;
        const mesh = lowerSurface(g, m);
        group.add(mesh);
        return mesh;
      };
      const walls = storey.walls;
      const wells = storey.stairs.map(item => itemOutline(item).pts);
      add(prism(walls.footprint, -STOREY_SLAB, 0), slabMat);
      for (const side of walls.sides)
        for (const band of side.bands)
          add(prism(band.mp, band.bottom, band.top), exterior(band, belowWallMat));
      // its ceiling, up to the slab of the floor over it (the same material: where they meet nothing flickers), open over its
      // staircases and over its rooms open to the sky with their railings
      const outdoor = storey.outdoor;
      const ceiling = outdoor
        ? openedTo(cutWells(walls.footprint, wells), [
            ...outdoor.rooms.map(room => [closed(room.polygon)]),
            ...(walls.rails || []).flatMap(band => band.mp),
          ])
        : cutWells(walls.footprint, wells);
      let remaining = ceiling;
      for (const part of walls.ceilings ?? []) {
        const rest = openedTo(remaining, part.footprint);
        const own = openedTo(remaining, rest);
        const mesh = add(prism(own, part.height, part.height + STOREY_SLAB), slabMat);
        if (mesh) wingCeilings.push({mesh, bottom: part.height});
        remaining = rest;
      }
      const underFloors = openedTo(remaining, storey.wing ?? []);
      add(prism(underFloors, walls.height, walls.height + STOREY_SLAB), slabMat);
      if (storey.wing) {
        const overWing = openedTo(remaining, underFloors);
        const mesh = add(prism(overWing, walls.height, walls.height + STOREY_SLAB), slabMat);
        if (mesh) wingCeilings.push({mesh, bottom: walls.height});
      }
      if (outdoor) {
        // a terrace as the floor shown draws one: its floor, its railings and what stands on it
        for (const room of outdoor.rooms) {
          const floor = add(roomFloorMesh(room, outdoor.rooms), roomFloorMaterial(room))!;
          floor.position.y = 0.002;
          floor.userData.own = true;
        }
        for (const band of walls.rails || []) add(prism(band.mp, band.bottom, band.top), [capMat, facadeMat]);
        for (const rail of walls.glassRails || []) glassRail(rail, group);
        for (const item of outdoor.items) group.add(placedBelow(item));
        for (const band of outdoor.bands) add(prism(band.mp, band.bottom, band.top), belowWallMat);
        for (const index of outdoor.openings) {
          const o = storey.openings[index];
          const length = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
          // a door to the terrace too: a dark pane, as the block's windows are (older files may miss the heights)
          const bottom = o.bottom ?? (o.kind === 'window' ? 0.9 : 0);
          const top = o.top ?? 2.1;
          const pane = add(new THREE.PlaneGeometry(length, top - bottom), belowGlassMat)!;
          pane.position.set((o.a[0] + o.b[0]) / 2, (bottom + top) / 2, -(o.a[1] + o.b[1]) / 2);
          pane.rotation.y = Math.atan2(o.b[1] - o.a[1], o.b[0] - o.a[0]);
        }
      }
      if (storey.filler) add(prism(storey.filler, -STOREY_SLAB, walls.height), belowWallMat);
      for (const item of storey.stairs) {
        const stairs = lowerModel(item);
        stairs.position.set(item.x, 0, -item.y);
        stairs.rotation.y = THREE.MathUtils.degToRad(item.rot || 0);
        stairs.traverse(o => {
          o.raycast = () => {};
        });
        group.add(stairs);
      }
      if (storey.under) {
        wellsUp = wells;
        stairsBelow = {stairs: storey.stairs, y: storey.y};
      }
      storey.openings.forEach((o, i) => {
        if (!walls.openingSide[i] || (o.kind !== 'window' && !o.glass)) return;
        const length = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
        const bottom = o.bottom!;
        const top = o.top!;
        const pane = add(new THREE.PlaneGeometry(length, top - bottom), belowGlassMat)!;
        pane.position.set((o.a[0] + o.b[0]) / 2, (bottom + top) / 2, -(o.a[1] + o.b[1]) / 2);
        pane.rotation.y = Math.atan2(o.b[1] - o.a[1], o.b[0] - o.a[0]);
      });
      below.add(group);
      lowest = Math.min(lowest, storey.y);
    }
    for (const floor of [...belowOpenings.keys()]) if (!wholeFloors.has(floor)) belowOpenings.delete(floor);
    // The selected floor always has y=0. Rebase the camera by the same amount as
    // the ground so the island stays at the same pixel when floors are swapped.
    if (landscapeView) {
      const dy = GROUND_Y + lowest - ground.position.y;
      controls.target.y += dy;
      camera.position.y += dy;
    }
    ground.position.y = GROUND_Y + lowest;
    stage.position.y = STAGE_Y + lowest;
    applyBelowGlow();
  }
  /** The outline a room's floor is laid along: its own, or of all the rooms open to it with the same floor (D-151). */
  function laidAlong(rooms: Room[], room: Room): Outline {
    const finish = JSON.stringify(roomFloor(room));
    return floorOutline({rooms}, room, other => JSON.stringify(roomFloor(other)) === finish);
  }
  /** What a room's floor covers: its outline, and the strips where a wall to a room open to it was (D-151). */
  function floorShape(rooms: Room[], room: Room): MultiPolygon {
    return [room.polygon, ...floorStrips({rooms}, room)].map(outline => [closed(outline)]);
  }
  /** A room's floor as the floor shown lays it: its outline at floor height, textured by its finish (D-143). */
  function roomFloorMesh(room: Room, rooms: Room[]): THREE.ShapeGeometry {
    const {k: kind, ...pattern} = roomFloor(room);
    const g = new THREE.ShapeGeometry(toShapes(floorShape(rooms, room)));
    g.rotateX(-Math.PI / 2);
    floorUV(g, laidAlong(rooms, room), floorRepeat(kind, pattern));
    return g;
  }
  /** A room's floor finish as a material of its own (the caller's mesh owns it: userData.own). */
  function roomFloorMaterial(room: Room): THREE.MeshStandardMaterial {
    const {k: kind, tint, ...pattern} = roomFloor(room);
    return new THREE.MeshStandardMaterial({
      map: floorTexture(kind, aniso, tint, pattern),
      roughness: FLOOR_KINDS[kind].rough,
    });
  }
  /** A glass railing on a floor under the one shown: the pane on its kerb and a slim steel handrail on top (D-075). */
  function glassRail(rail: GlassRail, parent: THREE.Object3D): void {
    const length = Math.hypot(rail.b[0] - rail.a[0], rail.b[1] - rail.a[1]);
    const angle = Math.atan2(rail.b[1] - rail.a[1], rail.b[0] - rail.a[0]);
    const middle = [(rail.a[0] + rail.b[0]) / 2, (rail.a[1] + rail.b[1]) / 2];
    const pane = new THREE.Mesh(
      new THREE.BoxGeometry(length, rail.top - rail.bottom - 0.03, 0.012),
      glassMat,
    );
    pane.position.set(middle[0], (rail.bottom + rail.top - 0.03) / 2, -middle[1]);
    const handrail = new THREE.Mesh(new THREE.BoxGeometry(length, 0.03, 0.045), railMat);
    handrail.position.set(middle[0], rail.top - 0.015, -middle[1]);
    for (const mesh of [pane, handrail]) {
      mesh.rotation.y = angle;
      mesh.raycast = () => {};
      parent.add(mesh);
    }
  }
  /** An item on a floor under the one shown, placed as the floor shown places its furniture (placeItem), never picked. */
  function placedBelow(item: Item3d): THREE.Object3D {
    const object = lowerModel(item);
    // a built-in run comes in plan coordinates, hiding piece by piece
    if (item.geo) {
      object.userData.tall = false;
    } else {
      object.position.set(item.x, 0, -item.y);
      object.rotation.y = THREE.MathUtils.degToRad(item.rot || 0);
      object.userData.tall = zOf(item) + item.h > 1.5 && !byId(item.model)?.free;
    }
    object.traverse(o => {
      o.raycast = () => {};
    });
    return object;
  }
  /**
   * A floor under the one shown, drawn whole (the whole home seen at once): its rooms' floors as the floor shown has them,
   * its walls and facades, its windows, its staircases and furniture; no ceiling, so it is seen into from above.
   * Only the facade tool picks the structure of a lower floor.
   */
  function dressedStorey(
    group: THREE.Group,
    storey: LowerStorey,
    whole: NonNullable<LowerStorey['whole']>,
  ): void {
    const add = (
      g: THREE.BufferGeometry | null,
      m: THREE.Material | THREE.Material[],
      parent: THREE.Object3D = group,
    ): THREE.Mesh | null => {
      if (!g) return null;
      const mesh = lowerSurface(g, m);
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const walls = storey.walls;
    for (const r of whole.rooms) {
      if (r.solid) continue;
      const m = roomFloorMaterial(r);
      const mesh = add(roomFloorMesh(r, whole.rooms), m)!;
      mesh.position.y = 0.002;
      mesh.userData.own = true;
      belowFloors.set(`${whole.id}|${r.id}`, m);
    }
    add(prism(walls.footprint, -STOREY_SLAB, 0), slabMat);
    for (const b of underStairs(walls.interior, walls.stairs ?? []))
      add(prism(b.mp, b.bottom, b.top), [b.last ? capMat : wallMat, wallMat]);
    for (const b of walls.rails || []) add(prism(b.mp, b.bottom, b.top), [capMat, facadeMat]);
    for (const rail of walls.glassRails || []) glassRail(rail, group);
    // the building's mass under what the floors over it reach past it (stacked)
    if (storey.filler) add(prism(storey.filler, -STOREY_SLAB, walls.height), belowWallMat);
    const facades = new Map<FacadeSideId, THREE.Group>();
    for (const s of walls.sides) {
      const grp = new THREE.Group();
      group.add(grp);
      facades.set(s.id, grp);
      belowSides.push({grp, out: OUT[s.id]});
      for (const b of s.bands) markWallBand(add(prism(b.mp, b.bottom, b.top), wallMaterials(b), grp));
    }
    const facadeOf = (index: number): THREE.Group | undefined => {
      const side = walls.openingSide[index];
      return side ? facades.get(side) : undefined;
    };
    const panes = new Map<string, THREE.Object3D>();
    storey.openings.forEach((o, i) => {
      if (o.kind !== 'window' && !o.glass) return;
      const length = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
      const bottom = o.bottom!;
      const top = o.top!;
      const pane = add(new THREE.PlaneGeometry(length, top - bottom), glassMat, facadeOf(i) ?? group)!;
      pane.position.set((o.a[0] + o.b[0]) / 2, (bottom + top) / 2, -(o.a[1] + o.b[1]) / 2);
      pane.rotation.y = Math.atan2(o.b[1] - o.a[1], o.b[0] - o.a[0]);
      panes.set(o.id, pane);
    });
    const standing = [...storey.stairs, ...whole.items];
    const moving = belowOpenings.get(whole.id) ?? {
      sashes: windowSashes(),
      leaves: doorLeaves(),
      garages: drivenGarageDoors(part => {
        part.raycast = () => {};
      }),
      waysOut: [],
    };
    belowOpenings.set(whole.id, moving);
    moving.waysOut = waysOut(storey.openings, whole.rooms, walls);
    const surroundings: LeafSurroundings = {
      rooms: whole.rooms,
      openings: storey.openings,
      home: group,
      facadeOf,
      lookOf: index => whole.doorLooks[index] ?? null,
      faceOf: (opening, outOfRoom, out) => doorFace(opening, outOfRoom, out, walls),
      isClear: (leaf, opening) => clearForLeaf(leaf, opening, walls, whole.rooms, standing),
      stillPane: id => panes.get(id),
      glass: glassMat,
    };
    moving.sashes.rebuild(surroundings);
    moving.leaves.rebuild(surroundings);
    moving.garages.rebuild(surroundings, point => ceilingAt(walls, point));
    for (const item of standing) {
      const object = placedBelow(item);
      object.userData.storeyWalls = walls;
      object.traverse(o => {
        if (isMesh(o)) o.castShadow = o.receiveShadow = true;
      });
      group.add(object);
      belowItems.push(object);
    }
  }
  // A door's casing: the usual white one is the trim's, which a landscape tints with the walls.
  const casingMaterial = (look: ShownDoorLook): THREE.Material =>
    !look.tex && look.color === DOOR_WHITE ? trimMat : doorMaterial(look);
  // across an opening's wall, level
  const outOfWall = ({a, b}: PlacedOpening): THREE.Vector3 =>
    new THREE.Vector3(b[1] - a[1], 0, b[0] - a[0]).normalize();
  function set(
    plan2d: WallPlan | null,
    rooms?: Room[],
    openings?: PlacedOpening[],
    selected?: string | null,
    looks: Array<ShownDoorLook | null> = [],
  ): void {
    wallParts = [];
    roomsNow = rooms || [];
    selectedFloor = selected ?? null;
    // another home may be lighter: the next move tries the full resolution again
    resolution.reset();
    dropRoomFx();
    // the garage doors, the doors' leaves and the windows' sashes are built again with the walls (their meshes go with the old model)
    garages.rebuild(null);
    stillPanes.clear();
    leaves.rebuild(null);
    sashes.rebuild(null);
    if (model) {
      scene.remove(model);
      model.traverse(o => {
        if (isMesh(o)) {
          o.geometry.dispose();
          // a mesh's own material is a single one (a floor's)
          if (o.userData.own) (o.material as THREE.Material).dispose();
        }
      });
    }
    if (!plan2d) {
      model = null;
      sides = [];
      floors = new Map();
      occluders = [];
      AOU.htAoBox.value.set(1e6, 1e6, 1, 1);
      inside.leave(false);
      return;
    } // empty plan means an empty scene, no shadow on the platform
    model = new THREE.Group();
    sides = [];
    floors = new Map();
    occluders = [];
    plan2dNow = plan2d;
    floorChanged('walls', String(++wallsBuilt));
    // new walls: the open doors' labels find their wall faces again at the next setContacts
    for (const o of opens.values()) dropContact(o);
    opens.clear();
    // walls come with their rooms and openings: set(null) is the only call without them
    const roomList = rooms!;
    const openingList = openings!;
    placeWindowLights(roomList, openingList);
    // null only for an empty prism: any other shape gives a mesh
    const add = (
      g: THREE.BufferGeometry | null,
      m: THREE.Material | THREE.Material[],
      parent: THREE.Object3D,
    ): THREE.Mesh | null => {
      if (!g) return null;
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    for (const r of roomList) {
      if (r.solid) continue;
      // the room's floor: its key, colour and pattern (D-089)
      const {k: kind, tint, ...pattern} = roomFloor(r);
      const K = FLOOR_KINDS[kind];
      // open where a staircase comes up from the floor under it (D-145)
      const g = new THREE.ShapeGeometry(toShapes(cutWells(floorShape(roomList, r), wellsUp)));
      g.rotateX(-Math.PI / 2);
      const outline = laidAlong(roomList, r);
      floorUV(g, outline, floorRepeat(kind, pattern));
      const m = withAO(
        new THREE.MeshStandardMaterial({
          map: floorTexture(kind, aniso, tint, pattern),
          roughness: K.rough,
          emissive: 0x2f6fd0,
          emissiveIntensity: r.id === selected ? 0.35 : 0,
        }),
        AOU,
        false,
      );
      const mesh = add(g, m, model)!;
      mesh.position.y = 0.002;
      mesh.userData.own = true;
      floors.set(r.id, mesh);
      addFloorPieces(r, outline, mesh, r.id === selected);
    }
    glowFloors();
    add(prism(cutWells(plan2d.footprint, wellsUp), -STOREY_SLAB, 0), [slabMat, slabMat], model);
    const wallStart = model.children.length;
    // the walls under a staircase go up to its underside, not through its steps
    for (const b of underStairs(plan2d.interior, plan2d.stairs ?? [])) {
      const m = add(prism(b.mp, b.bottom, b.top), [b.last ? capMat : wallMat, wallMat], model);
      if (m) occluders.push(m);
    }
    for (const b of plan2d.rails || []) add(prism(b.mp, b.bottom, b.top), [capMat, facadeMat], model); // a balcony's or terrace's railing: low, never hidden
    // a glass railing: the pane on its kerb and a slim steel handrail on top (D-075)
    for (const g of plan2d.glassRails || []) {
      const l = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
      const ang = Math.atan2(g.b[1] - g.a[1], g.b[0] - g.a[0]);
      const mid = [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2];
      const pane = add(new THREE.BoxGeometry(l, g.top - g.bottom - 0.03, 0.012), glassMat, model)!;
      pane.position.set(mid[0], (g.bottom + g.top - 0.03) / 2, -mid[1]);
      pane.rotation.y = ang;
      pane.castShadow = false;
      const top = add(new THREE.BoxGeometry(l, 0.03, 0.045), railMat, model)!;
      top.position.set(mid[0], g.top - 0.015, -mid[1]);
      top.rotation.y = ang;
    }
    const sideGroup: Partial<Record<FacadeSideId, THREE.Group>> = {};
    // an opening's facade group; none: it is on no exterior wall
    const facadeOf = (side: FacadeSideId | null | undefined): THREE.Group | undefined =>
      side ? sideGroup[side] : undefined;
    for (const s of plan2d.sides) {
      const grp = new THREE.Group();
      model.add(grp);
      sides.push({id: s.id, grp, out: OUT[s.id]});
      sideGroup[s.id] = grp;
      for (const b of s.bands) markWallBand(add(prism(b.mp, b.bottom, b.top), wallMaterials(b), grp));
    }
    // The sun's shell (WINDOW_SUN): a ceiling over each room under a roof (not one open to the sky, with a railing), and the
    // exterior walls again, never hidden as the view turns.
    sunShell = new THREE.Group();
    model.add(sunShell);
    const shadowOnly = (g: THREE.BufferGeometry | null): void => {
      if (!g) return;
      const mesh = new THREE.Mesh(g, shadowOnlyMat);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.raycast = () => {};
      sunShell!.add(mesh);
    };
    for (const r of roomList) {
      if (r.solid || (r.rail ?? []).some(height => (height ?? 0) > 0)) continue;
      const ceiling = new THREE.ShapeGeometry(toShapes(floorShape(roomList, r)));
      ceiling.rotateX(-Math.PI / 2);
      ceiling.translate(0, ceilingAt(plan2d, r.polygon[0]), 0);
      shadowOnly(ceiling);
    }
    for (const s of plan2d.sides) for (const b of s.bands) shadowOnly(prism(b.mp, b.bottom, b.top));
    // the side with the most window: the sun comes from outside it
    const windowBySide: Partial<Record<FacadeSideId, number>> = {};
    openingList.forEach((o, i) => {
      const side = plan2d.openingSide[i];
      if (o.kind !== 'window' || !side) return;
      windowBySide[side] = (windowBySide[side] ?? 0) + Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
    });
    const sunnySide = (Object.keys(OUT) as FacadeSideId[]).reduce((best, side) =>
      (windowBySide[side] ?? 0) > (windowBySide[best] ?? 0) ? side : best,
    );
    const up = THREE.MathUtils.degToRad(WINDOW_SUN.up);
    const across = OUT[sunnySide]
      .clone()
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(WINDOW_SUN.turn));
    windowSunWay.set(across.x * Math.cos(up), Math.sin(up), across.z * Math.cos(up)).normalize();
    // Skirting boards and door and window trim (D-080), white; a door's casing in its door's colour (D-150). A casing on an
    // exterior wall hides with its facade.
    // under a staircase the trim goes up to its underside, as the walls do: a cupboard door's casing not through the steps
    const trims = trimBoxes(roomList, openingList, plan2d.height);
    openingList.forEach((opening, index) => {
      const look = looks[index];
      if (!look || casingMaterial(look) === trimMat) return;
      const outOfRoom = openingOut(roomList, opening);
      const faces = {
        outOfRoom,
        inRoom: doorFace(opening, outOfRoom, false),
        beyond: doorFace(opening, outOfRoom, true),
      };
      trims.push(...doorLining(opening, index, faces, plan2d.height));
    });
    for (const t of underStairs(trims, plan2d.stairs ?? [])) {
      const facade = t.opening != null ? facadeOf(plan2d.openingSide[t.opening]) : null;
      const look = t.opening != null ? looks[t.opening] : null;
      const m = add(prism(t.mp, t.bottom, t.top), look ? casingMaterial(look) : trimMat, facade ?? model);
      if (!m) continue;
      m.castShadow = false;
      if (t.across && look?.tex) grainAcross(m, outOfWall(openingList[t.opening!]));
    }
    openingList.forEach((o, i) => {
      if (o.kind !== 'window' && !o.glass) return; // windows and glazed doors
      const [ax, ay] = o.a;
      const [bx, by] = o.b;
      const l = Math.hypot(bx - ax, by - ay);
      // Glass hides together with its facade side.
      // a window's heights: migrate gives an opening from a file without them its kind's own
      const bottom = o.bottom!;
      const top = o.top!;
      const m = add(
        new THREE.PlaneGeometry(l, top - bottom),
        glassMat,
        facadeOf(plan2d.openingSide[i]) ?? model!,
      )!;
      m.castShadow = false;
      m.position.set((ax + bx) / 2, (bottom + top) / 2, -(ay + by) / 2);
      m.rotation.y = Math.atan2(by - ay, bx - ax);
      stillPanes.set(o.id, m);
    });
    const surroundings: LeafSurroundings = {
      rooms: roomList,
      openings: openingList,
      home: model,
      facadeOf: index => facadeOf(plan2d.openingSide[index]),
      lookOf: index => looks[index] ?? null,
      faceOf: doorFace,
      isClear: (leaf, opening) => clearForLeaf(leaf, opening, plan2d, roomList, itemsNow),
      stillPane: id => stillPanes.get(id),
      glass: glassMat,
    };
    leaves.rebuild(surroundings);
    sashes.rebuild(surroundings);
    garages.rebuild(surroundings, point => ceilingAt(plan2d, point));
    // Only this storey's walls, trim and openings. Keep the original
    // sun shell for indoor shadows and leave the furniture intact.
    wallParts = model.children.slice(wallStart).filter(part => part !== sunShell);
    scene.add(model);
    bakeShade(plan2d);
    bakeWalls(roomList);
    for (const o of labels.values()) if (o.sp) o.side = sideOfLabel(o.sp);
    for (const m of fixtures.children)
      if (m.userData.probe) m.userData.side = fixtureSide(m, ...(m.userData.probe as FixtureProbe)); // the lights may come before the walls
    const box = modelBox(model);
    homeSpan = box.getSize(new THREE.Vector3()).length();
    const c = box.getCenter(new THREE.Vector3());
    sunAt.copy(c);
    sun.target.position.copy(c);
    sunDir.set(0, 0, 0);
    const r = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.75 + 2;
    Object.assign(sun.shadow.camera, {
      left: -r,
      right: r,
      top: r,
      bottom: -r,
      near: 1,
      far: 50 + WINDOW_SUN.off,
    });
    sun.shadow.camera.updateProjectionMatrix();
    placeSunForLight();
    ground.position.x = c.x;
    ground.position.z = c.z;
    const rad = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.6 + 5;
    stage.position.x = c.x;
    stage.position.z = c.z;
    stage.scale.setScalar(rad);
    stage.material.uniforms.ctr.value.set(c.x, c.z);
    stage.material.uniforms.rad.value = rad;
    openingsNow = openingList;
    inside.floorBuilt();
    // another floor walked up to has front doors of its own
    if (inside.drawn || outsideView) showDoors(true);
    const own = savedHere();
    if (landscape && (own || (framed && (userMoved || closeUp)))) fitLandscape(box);
    // Until the camera has been moved by hand, the view fits the whole plan. A close look at a door stays, and goes with the
    // door as it is dragged along its wall.
    if (framed && closeUp) followDoor();
    else if (!framed || !userMoved) {
      framed = true;
      if (own) applyView(own);
      else frame(box);
    }
  }
  // Furniture lives apart from the walls: dragging only changes the position; an item is rebuilt when its size, color, variant, pattern, mirroring or height changes.
  const furn = new THREE.Group();
  scene.add(furn);
  const objs = new Map<string, THREE.Group>();
  const climateDetails = new Map<THREE.Group, ClimateDetail>();
  // the user's own things that show what Home Assistant tells of them (live-places-3d.ts), each as its item is now
  const liveThings = new Map<THREE.Group, Item3d>();
  const livePlacesOn = (object: THREE.Object3D): LivePlaces | undefined => object.userData.livePlaces;
  function removeItem(object: THREE.Group): void {
    const detail = climateDetails.get(object);
    if (detail?.full) running.delete(detail.full);
    climateDetails.delete(object);
    liveThings.delete(object);
    furn.remove(object);
    thingsVersion++;
    running.delete(object);
    furnitureModels.release(object);
  }
  function setFurniture(items: Item3d[], selected?: string | null): void {
    itemsNow = items;
    // what stands in the way of a door or a window may have moved
    if (floorChanged('items', itemsKey(items))) {
      leaves.refit();
      sashes.refit();
    }
    const keep = new Set<string>();
    for (const it of items) {
      placeItem(coverAsShown(it));
      keep.add(it.id);
    }
    for (const [id, o] of objs)
      if (!keep.has(id)) {
        removeItem(o);
        objs.delete(id);
        coverMotions.delete(id);
        coverShown.delete(id);
      }
    for (const dev of devs) {
      if (!dev.garden) continue;
      const item = items.find(it => it.id === dev.garden?.item);
      if (item) {
        updateGardenLight(dev, item);
        applyLevel(dev);
      }
    }
    markLampTwins();
    // an item built again has its robot back on the dock: put each robot where it is
    for (const rover of rovers.values()) showRover(rover);
  }
  // An item is built again only when something it is built from has changed; otherwise it is only moved (and a cover only set to how
  // far it is open).
  function placeItem(it: Item3d): void {
    const key = furnitureKey(it);
    let o = objs.get(it.id);
    if (!o || o.userData.key !== key) {
      if (o) removeItem(o);
      if (hasClimateDetail(it)) {
        const detail = new ClimateDetail(it);
        o = detail.root;
        o.userData.key = key;
        climateDetails.set(o, detail);
      } else o = furnitureModels.acquire(it, key);
      objs.set(it.id, o);
      furn.add(o);
    }
    o.userData.id = it.id; // pick() names the item under the pointer
    o.userData.model = it.model;
    o.userData.onWall = !!byId(it.model)?.lift || !!o.userData.setOpen;
    const stands = [key, it.x, it.y, it.rot, it.open, it.passLength].join('|');
    if (o.userData.stands !== stands) {
      o.userData.stands = stands;
      thingsVersion++;
    }
    // curtains and blinds are not built again as they move: they are set to where they have got to (D-122)
    o.userData.setOpen?.(it.open);
    o.userData.setPass?.(it.passLength ?? 0);
    const climate = climateDetails.get(o);
    if (livePlacesOn(o)) liveThings.set(o, it);
    if (climate) climate.update(it);
    else showPower(o, it);
    // a built-in wardrobe (it.geo) is built directly in plan coordinates; it hides piece by piece, each wall has its own
    if (it.geo) {
      o.position.set(0, 0, 0);
      o.rotation.y = 0;
      o.userData.tall = false;
    } else {
      o.position.set(it.x, 0, -it.y);
      // a file may lack the rotation (the file check lets it through): facing south, as the plan draws it
      o.rotation.y = THREE.MathUtils.degToRad(it.rot || 0);
      o.userData.tall = !it.facade && zOf(it) + it.h > 1.5 && !byId(it.model)?.free;
    }
  }
  // Curtains and blinds move as their motor does (D-122): what is drawn travels toward the position HA (or the demo) reports at the
  // pace of its kind (COVER_TRAVEL_MS), speeding up and slowing down over COVER_RAMP_MS. HA reports a moving cover's position only now
  // and then (about once a second): while it says the cover is opening or closing, the model carries on past the last report, at most
  // COVER_LEAD_MS of travel ahead of it, so it glides instead of stopping at each report. A cover drawn for the first time, and every
  // cover with reduced motion, is shown where it is at once.
  const COVER_RAMP_MS = 400;
  const COVER_LEAD_MS = 1500;
  interface CoverMotion {
    item: Item3d;
    /** What is drawn now, 0–1. */
    shown: number;
    /** How fast and which way it is moving, open per millisecond. */
    velocity: number;
    /** The position last reported and when it came. */
    reported: number;
    reportedAt: number;
  }
  const coverMotions = new Map<string, CoverMotion>();
  const coverShown = new Map<string, number>();
  let coversSteppedAt = 0;
  const travelMs = (it: Item3d): number =>
    it.model === 'blind' ? COVER_TRAVEL_MS.blind : COVER_TRAVEL_MS.curtains;
  // → the item as it is drawn now: its opening is where the cover has got to, not where it is going
  function coverAsShown(it: Item3d): Item3d {
    if (it.open == null) {
      coverMotions.delete(it.id);
      coverShown.delete(it.id);
      return it;
    }
    const reported = Math.max(0, Math.min(1, it.open));
    const shown = coverShown.get(it.id);
    if (shown == null || reducedMotion()) {
      coverMotions.delete(it.id);
      coverShown.set(it.id, reported);
      return it;
    }
    const motion = coverMotions.get(it.id);
    if (motion) {
      if (motion.reported !== reported) motion.reportedAt = performance.now();
      motion.reported = reported;
      motion.item = it;
    } else if (Math.abs(reported - shown) > 0.002 || it.heading) {
      if (!coverMotions.size) coversSteppedAt = performance.now();
      coverMotions.set(it.id, {item: it, shown, velocity: 0, reported, reportedAt: performance.now()});
    }
    return {...it, open: shown};
  }
  // Where the cover is heading this frame: the last report, or past it while HA says the motor is running.
  function coverGoal(motion: CoverMotion, now: number, topSpeed: number): number {
    const heading = motion.item.heading;
    if (!heading) return motion.reported;
    const sinceReportMs = Math.min(COVER_LEAD_MS, now - motion.reportedAt);
    return Math.max(0, Math.min(1, motion.reported + heading * topSpeed * sinceReportMs));
  }
  // one step of a cover's travel, `frameMs` long, ending at `now`: → whether it has arrived
  function stepCover(motion: CoverMotion, now: number, frameMs: number): boolean {
    const topSpeed = 1 / travelMs(motion.item);
    const acceleration = topSpeed / COVER_RAMP_MS;
    const goal = coverGoal(motion, now, topSpeed);
    const remaining = goal - motion.shown;
    // as fast as it can go while still able to stop at the goal
    const wanted =
      Math.sign(remaining) * Math.min(topSpeed, Math.sqrt(2 * acceleration * Math.abs(remaining)));
    const change = Math.max(
      -acceleration * frameMs,
      Math.min(acceleration * frameMs, wanted - motion.velocity),
    );
    motion.velocity += change;
    const next = motion.shown + motion.velocity * frameMs;
    const overshot = Math.sign(goal - next) !== Math.sign(remaining);
    motion.shown = overshot ? goal : next;
    if (overshot) motion.velocity = 0;
    const arrived = !motion.item.heading && Math.abs(goal - motion.shown) < 0.0005 && motion.velocity === 0;
    if (arrived) motion.shown = goal;
    return arrived;
  }
  // one frame of every cover on its way, in steps as long as the time gone (a slow tablet's too); → whether any is still moving
  function stepCovers(): boolean {
    if (!coverMotions.size) return false;
    const now = performance.now();
    const steps = frameSteps(now - coversSteppedAt);
    coversSteppedAt = now;
    const stepsFrom = now - steps.reduce((sum, stepMs) => sum + stepMs, 0);
    for (const [id, motion] of coverMotions) {
      let arrived = false;
      let at = stepsFrom;
      for (const stepMs of steps) {
        at += stepMs;
        arrived = stepCover(motion, at, stepMs);
        if (arrived) break;
      }
      if (arrived) coverMotions.delete(id);
      coverShown.set(id, motion.shown);
      placeItem({...motion.item, open: motion.shown});
    }
    shadows.markChanged();
    return true;
  }
  // ---------- lights ----------
  const fixtures = new THREE.Group();
  scene.add(fixtures);
  let devs: Dev[] = [];
  // Which of two surfaces in one plane is in front (depth-order.ts), from the farthest: the floors under the one shown, the
  // home's slab, walls and trim, the furniture, each piece in the order its materials are put on, the lamps, the rest (the roof,
  // the readings). A landscape is behind them all.
  const SHOWN_FLOOR_PLACE = 5;
  const FURNITURE_PLACE = SHOWN_FLOOR_PLACE + 6;
  const FURNITURE_PLACES = 14;
  const LAMP_PLACE = FURNITURE_PLACE + FURNITURE_PLACES + 2;
  const LAMP_PLACES = 4;
  const LAST_PLACE = LAMP_PLACE + LAMP_PLACES + 2;
  const LAST_PLACES = 6;
  const LANDSCAPE_PLACES = 6;
  // of a floor's own parts; those of the floor shown are all in front of those under it: its slab lies on their ceiling
  const HOME_PLACES = new Map<THREE.Material, number>([
    [slabMat, 0],
    [belowWallMat, 0],
    [facadeMat, 1],
    [wallMat, 2],
    [capMat, 3],
  ]);
  const HOME_PLACE_OF_REST = 4;
  const materialOrders = new WeakMap<THREE.Object3D, MaterialOrder>();
  function orderIn(root: THREE.Object3D, places: number): MaterialOrder {
    const order = materialOrders.get(root) ?? new MaterialOrder(places);
    materialOrders.set(root, order);
    return order;
  }
  drawInOrder(scene, mesh => {
    const material = slides.ownMaterialOf(mesh);
    // the piece of furniture or the lamp the mesh is of: what stands in the group of them all
    let root: THREE.Object3D = mesh;
    let isLower = false;
    for (let object: THREE.Object3D | null = mesh; object && object !== scene; object = object.parent) {
      if (object.parent === furn || belowItems.includes(object))
        return FURNITURE_PLACE + orderIn(object, FURNITURE_PLACES).placeOf(material);
      if (object.parent === fixtures) return LAMP_PLACE + orderIn(object, LAMP_PLACES).placeOf(material);
      root = object;
      isLower ||= object === below;
    }
    if (root === landscape?.group) return orderIn(root, LANDSCAPE_PLACES).placeOf(material);
    if (root !== model && !isLower) return LAST_PLACE + orderIn(root, LAST_PLACES).placeOf(material);
    return (HOME_PLACES.get(material) ?? HOME_PLACE_OF_REST) + (isLower ? 0 : SHOWN_FLOOR_PLACE);
  });
  const noteProgramsNow = drawByProgram(renderer, scene);
  const baseOBR = scene.onBeforeRender;
  const centroid = (p: Outline): Point =>
    p.reduce<Point>((s, v) => [s[0] + v[0] / p.length, s[1] + v[1] / p.length], [0, 0]);
  // Lamp body by shape (fixtures.ts): only the diffuser glows (glass, shade); cord, stand and mounts have no emissive.
  // A lamp that is part of another fixture (L.with) shines from that fixture's position and draws no body: the host owns it.
  const sharedDark = new THREE.MeshStandardMaterial({color: 0x3b3b3f, roughness: 0.5, metalness: 0.35});
  const sharedBase = new THREE.MeshStandardMaterial({color: 0xe9e2d4, roughness: 0.45});
  // pendant shades that do not glow: black metal (the inside too), rattan (a woven bell with darker ribs)
  const sharedShell = new THREE.MeshStandardMaterial({
    color: 0x232427,
    roughness: 0.42,
    metalness: 0.45,
    side: THREE.DoubleSide,
  });
  const sharedRattan = new THREE.MeshStandardMaterial({
    color: 0xb48c5c,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const sharedRib = new THREE.MeshStandardMaterial({color: 0x8a6741, roughness: 0.9});
  // the premium shades' own: brass (arms, a cone), the candles' ivory, crystal drops, a paper lantern's ribs
  const sharedBrass = new THREE.MeshStandardMaterial({color: 0xc39a5c, roughness: 0.3, metalness: 1});
  const sharedBrassShell = sharedBrass.clone();
  sharedBrassShell.side = THREE.DoubleSide;
  const sharedIvory = new THREE.MeshStandardMaterial({color: 0xf2ead8, roughness: 0.6});
  const sharedCrystal = new THREE.MeshStandardMaterial({color: 0xe8eef5, roughness: 0.04, metalness: 0.95});
  const sharedPaperRib = new THREE.MeshStandardMaterial({color: 0xcfc6b6, roughness: 0.9});
  // a tripod lamp's oiled oak legs, a globe floor lamp's marble foot
  const sharedOak = new THREE.MeshStandardMaterial({color: 0x9c7048, roughness: 0.6});
  const sharedMarble = new THREE.MeshStandardMaterial({color: 0xeeebe5, roughness: 0.22});
  const SHARED = new Set([
    sharedDark,
    sharedBase,
    sharedShell,
    sharedRattan,
    sharedRib,
    sharedBrass,
    sharedBrassShell,
    sharedIvory,
    sharedCrystal,
    sharedPaperRib,
    sharedOak,
    sharedMarble,
  ]);
  // A fitting in its own colour (L.body): its parts, its shade seen from inside too, and a rattan shade's ribs a shade darker.
  // They belong to that one fitting and go with it (setLights disposes what is not SHARED).
  const BODY_RIB_SHADE = 0.75;
  function bodyMaterials(color: string): {
    solid: THREE.MeshStandardMaterial;
    shell: THREE.MeshStandardMaterial;
    rib: THREE.MeshStandardMaterial;
  } {
    const solid = new THREE.MeshStandardMaterial({color: hexNum(color), roughness: 0.45, metalness: 0.25});
    const shell = solid.clone();
    shell.side = THREE.DoubleSide;
    const rib = new THREE.MeshStandardMaterial({
      color: shadeHex(hexNum(color), BODY_RIB_SHADE),
      roughness: 0.9,
    });
    return {solid, shell, rib};
  }
  const cyl = (rt: number, rb: number, h: number, s = 24, open = false): THREE.CylinderGeometry =>
    new THREE.CylinderGeometry(rt, rb, h, s, 1, open);
  const lathe = (pts: Array<[number, number]>): THREE.LatheGeometry =>
    new THREE.LatheGeometry(
      pts.map(([r, y]) => new THREE.Vector2(r, y)),
      36,
    );
  const UP = new THREE.Vector3(0, 1, 0);
  // wall for a sconce: the nearest side of the room, n points from the wall into the room (the sconce sits 8 cm from it)
  function wallDir(poly: Outline, p: Point): Vector {
    return wallNear(poly, p)?.n || [0, 1];
  }
  function wallNear(poly: Outline, p: Point): {d: number; n: Vector} | null {
    let best: {d: number; n: Vector} | null = null;
    const s =
      poly.reduce((a, q, i) => {
        const b = poly[(i + 1) % poly.length];
        return a + q[0] * b[1] - b[0] * q[1];
      }, 0) > 0
        ? 1
        : -1;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1e-6) continue;
      const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const t = Math.max(0, Math.min(l, (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]));
      const d = Math.hypot(a[0] + u[0] * t - p[0], a[1] + u[1] * t - p[1]);
      if (!best || d < best.d) best = {d, n: [-u[1] * s, u[0] * s]};
    }
    return best;
  }
  // A strip or a wall light on an exterior wall hides together with that facade when it faces the camera (like a sensor label):
  // otherwise it hangs in the air across the room. The facade side: probe 12 cm into the nearest wall at the fixture's height.
  function fixtureSide(m: THREE.Object3D, poly: Outline, h: number): FacadeSideId | null {
    if (!plan2dNow) return null;
    const p: Point = [m.position.x, -m.position.z];
    const w = wallNear(poly, p);
    if (!w || w.d > 0.35) return null;
    const q: Point = [p[0] - w.n[0] * (w.d + 0.12), p[1] - w.n[1] * (w.d + 0.12)];
    for (const sd of plan2dNow.sides) {
      const b = sd.bands.find(b => b.bottom <= h && b.top > h);
      if (b && inMP(q, b.mp)) return sd.id;
    }
    return null;
  }
  function fixtureMeshes(
    L: PlacedLamp,
    form: LightForm,
    mat: THREE.MeshStandardMaterial,
    poly: Outline | undefined,
    lightsCeiling: number,
  ): LampMesh[] {
    const out: LampMesh[] = [];
    // The fitting's own colour (L.body) on everything of it that does not glow; none: the shared materials as drawn.
    const body = isHex(L.body) ? bodyMaterials(L.body) : null;
    const darkMat = body?.solid ?? sharedDark;
    const bodyMat = body?.solid ?? sharedBase;
    const shellMat = body?.shell ?? sharedShell;
    const rattanMat = body?.shell ?? sharedRattan;
    const rattanRib = body?.rib ?? sharedRib;
    const brassMat = body?.solid ?? sharedBrass;
    const brassShell = body?.shell ?? sharedBrassShell;
    const at = (g: THREE.BufferGeometry, p: Point, y: number, m = mat): LampMesh => {
      const o = new THREE.Mesh(g, m);
      o.position.set(p[0], y, -p[1]);
      out.push(o);
      return o;
    };
    // A floor or a table lamp in its look, its shade's middle at (p, y). Only what diffuses the light glows (mat): a fabric or
    // a pleated shade, an opal dome or globe, the inside of a metal one.
    const lampBody = (p: Point, y: number, tall: boolean, style: string): void => {
      const foot = tall ? 0 : y - TABLE_LAMP_BELOW_SHADE;
      const world = (q: Point, height: number): THREE.Vector3 => new THREE.Vector3(q[0], height, -q[1]);
      if (style === 'pleated') {
        // an empire shade of crisp pleats on a ginger-jar base (table) or a brass column on a round brass foot (floor)
        const top = tall ? 0.12 : 0.085;
        const bottom = tall ? 0.21 : 0.15;
        const height = tall ? 0.28 : 0.19;
        at(pleatedShade(top, bottom, height, tall ? 36 : 28), p, y);
        if (tall) {
          at(cyl(0.012, 0.012, y - height / 2, 12), p, (y - height / 2) / 2, brassMat);
          at(lathe(LAMP_PROFILES.brassFoot), p, 0, brassMat);
        } else {
          at(lathe(LAMP_PROFILES.gingerJar), p, foot, bodyMat);
          at(
            cyl(0.006, 0.006, y - height / 2 - foot - 0.26, 10),
            p,
            (y - height / 2 + foot + 0.26) / 2,
            brassMat,
          );
        }
        at(new THREE.SphereGeometry(0.03, 14, 10), p, y - 0.03);
        return;
      }
      if (style === 'tripod') {
        // a straight linen drum on three splayed oak legs meeting under it
        const radius = tall ? 0.2 : 0.13;
        const height = tall ? 0.3 : 0.17;
        at(cyl(radius, radius, height, 40, true), p, y);
        const meet = y - height / 2 - (tall ? 0.04 : 0.02);
        const spread = tall ? 0.3 : 0.1;
        for (let i = 0; i < 3; i++) {
          const angle = (i / 3) * Math.PI * 2 + Math.PI / 6;
          const ground: Point = [p[0] + Math.cos(angle) * spread, p[1] + Math.sin(angle) * spread];
          strut(world(ground, foot), world(p, meet), tall ? 0.013 : 0.008, body?.solid ?? sharedOak);
        }
        at(cyl(0.022, 0.022, 0.05, 12), p, meet + 0.02, body?.solid ?? sharedOak);
        at(new THREE.SphereGeometry(tall ? 0.04 : 0.03, 14, 10), p, y - 0.03);
        return;
      }
      if (style === 'mushroom') {
        // an opal glass dome on a slim stem flaring to a round foot, in the fitting's colour
        const dome = tall ? 0.22 : 0.17;
        at(lathe(LAMP_PROFILES.mushroomDome.map(([r, h]): [number, number] => [r * dome, h * dome])), p, y);
        if (tall) {
          at(cyl(0.014, 0.014, y, 12), p, y / 2, bodyMat);
          at(
            lathe(LAMP_PROFILES.mushroomFoot.map(([r, h]): [number, number] => [r * 1.6, h])),
            p,
            0,
            bodyMat,
          );
        } else
          at(lathe(LAMP_PROFILES.mushroomStem.map(([r, h]): [number, number] => [r, h])), p, foot, bodyMat);
        return;
      }
      if (style === 'globe') {
        // an opal globe on a brass stem and foot (table), on a tall brass pole over a marble disc (floor)
        const radius = tall ? 0.15 : 0.11;
        at(new THREE.SphereGeometry(radius, 32, 20), p, y);
        at(cyl(0.03, 0.036, 0.03, 20), p, y - radius - 0.005, brassMat);
        if (tall) {
          at(cyl(0.011, 0.011, y - radius, 12), p, (y - radius) / 2, brassMat);
          at(cyl(0.14, 0.145, 0.03, 40), p, 0.015, body?.solid ?? sharedMarble);
        } else {
          at(cyl(0.008, 0.008, y - radius - foot, 12), p, (y - radius + foot) / 2, brassMat);
          at(cyl(0.065, 0.07, 0.022, 28), p, foot + 0.011, brassMat);
        }
        return;
      }
      if (style === 'task') {
        // a black metal dome bowing over its pole on a swan neck, its inside glowing; the pole stands a little behind it
        const reach = tall ? 0.16 : 0.1;
        const base: Point = [p[0] - reach, p[1]];
        const domeRadius = tall ? 0.15 : 0.1;
        const domeTop = y + domeRadius * 0.45;
        const neckTop = domeTop + (tall ? 0.12 : 0.08);
        at(cyl(0.011, 0.011, neckTop - foot, 12), base, (neckTop + foot) / 2, darkMat);
        const neck = new THREE.QuadraticBezierCurve3(
          world(base, neckTop),
          world([base[0], base[1]], neckTop + (tall ? 0.08 : 0.05)),
          world(p, domeTop),
        );
        const tube = new THREE.Mesh(new THREE.TubeGeometry(neck, 16, 0.009, 8), darkMat);
        out.push(tube);
        const domeProfile = LAMP_PROFILES.taskDome.map(([r, h]): [number, number] => [
          r * domeRadius,
          h * domeRadius,
        ]);
        const shell = at(lathe(domeProfile), p, y, shellMat);
        shell.rotation.z = -TASK_TILT;
        // its glowing inside: a disc across the rim, facing down and tilted as the dome is
        const inner = at(new THREE.CircleGeometry(domeRadius * 0.92, 28), p, y - domeRadius * 0.02);
        inner.rotation.set(Math.PI / 2, 0, -TASK_TILT, 'ZYX');
        at(cyl(tall ? 0.12 : 0.075, tall ? 0.13 : 0.08, 0.022, 32), base, foot + 0.011, darkMat);
        return;
      }
      // the fabric drum: an open shade with a bulb inside on a dark pole and disc (floor) or a ceramic base (table)
      const shadeTop = tall ? 0.12 : 0.085;
      const shadeBottom = tall ? 0.17 : 0.125;
      const shadeHeight = tall ? 0.26 : 0.17;
      at(cyl(shadeTop, shadeBottom, shadeHeight, 36, true), p, y);
      at(new THREE.SphereGeometry(tall ? 0.04 : 0.03, 14, 10), p, y - 0.03);
      if (tall) {
        const pole = y - 0.12;
        at(cyl(0.011, 0.011, pole, 10), p, y - 0.12 - pole / 2, darkMat);
        at(cyl(0.13, 0.14, 0.025, 32), p, 0.0125, darkMat);
      } else at(lathe(LAMP_PROFILES.ceramic), p, y, bodyMat);
    };
    // a rod from a to b (world points), r thick
    const strut = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.MeshStandardMaterial): void => {
      const rod = new THREE.Mesh(cyl(r, r, a.distanceTo(b), 10), m);
      rod.position.copy(a).add(b).multiplyScalar(0.5);
      rod.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
      out.push(rod);
    };
    // a brass chandelier: a turned column, eight S-shaped arms each with a dish, a candle, its flame-shaped bulb glowing and a
    // crystal drop under the dish, strings of crystal beads swagged from dish to dish and a large drop under the column. The
    // candles' sleeves glow a little with the lamp, as a resin sleeve under a lit bulb does: the lamp's light shines down from
    // under the arms and left them grey under burning flames.
    const chandelier = (p: Point, y: number): void => {
      const sleeveMat = sharedIvory.clone();
      sleeveMat.userData.glowShare = CANDLE_SLEEVE_GLOW;
      at(
        lathe([
          [0, -0.24],
          [0.03, -0.23],
          [0.045, -0.2],
          [0.026, -0.15],
          [0.058, -0.1],
          [0.066, -0.075],
          [0.04, -0.04],
          [0.022, 0.04],
          [0.04, 0.09],
          [0.02, 0.13],
          [0.026, 0.16],
          [0, 0.16],
        ]),
        p,
        y,
        brassMat,
      );
      at(new THREE.OctahedronGeometry(0.024), p, y - 0.28, sharedCrystal).scale.set(1, 1.9, 1);
      const arms = 8;
      const reach = 0.36;
      const dishY = -0.025;
      const ends: THREE.Vector3[] = [];
      for (let i = 0; i < arms; i++) {
        const angle = (i / arms) * Math.PI * 2;
        const along = (radial: number, up: number): THREE.Vector3 =>
          new THREE.Vector3(Math.cos(angle) * radial, up, -Math.sin(angle) * radial);
        const curve = new THREE.CatmullRomCurve3([
          along(0.05, -0.075),
          along(0.15, -0.15),
          along(0.29, -0.11),
          along(reach, dishY),
        ]);
        at(new THREE.TubeGeometry(curve, 28, 0.009, 8), p, y, brassMat);
        ends.push(along(reach, dishY));
        const end: Point = [p[0] + Math.cos(angle) * reach, p[1] + Math.sin(angle) * reach];
        at(cyl(0.04, 0.022, 0.014, 20), end, y + dishY, brassMat);
        at(cyl(0.014, 0.014, 0.085, 14), end, y + dishY + 0.05, sleeveMat);
        at(new THREE.SphereGeometry(0.016, 12, 10), end, y + dishY + 0.11).scale.set(1, 1.7, 1);
        at(new THREE.OctahedronGeometry(0.017), end, y + dishY - 0.05, sharedCrystal).scale.set(1, 1.8, 1);
      }
      // a string of beads from each dish to the next, sagging between them
      for (let i = 0; i < arms; i++) {
        const from = ends[i];
        const to = ends[(i + 1) % arms];
        // halfway, drawn in a little towards the column and 10 cm lower
        const middle = from.clone().add(to).multiplyScalar(0.46);
        middle.y = from.y - 0.1;
        const swag = new THREE.CatmullRomCurve3([from, middle, to]);
        at(new THREE.TubeGeometry(swag, 20, 0.003, 5), p, y - 0.012, sharedCrystal);
      }
    };
    // a loft pendant: an Edison bulb, its glass glowing, in a black wire cage on a black socket
    const edisonCage = (p: Point, y: number): void => {
      at(
        lathe([
          [0, -0.1],
          [0.03, -0.095],
          [0.052, -0.065],
          [0.058, -0.03],
          [0.048, 0.005],
          [0.022, 0.045],
          [0.018, 0.075],
          [0, 0.075],
        ]),
        p,
        y,
      );
      at(cyl(0.022, 0.022, 0.06, 18), p, y + 0.1, darkMat);
      const ribs = 8;
      const outline: Array<[number, number]> = [
        [0.03, 0.125],
        [0.085, 0.07],
        [0.1, -0.02],
        [0.085, -0.1],
        [0.03, -0.14],
      ];
      for (let i = 0; i < ribs; i++) {
        const angle = (i / ribs) * Math.PI * 2;
        const curve = new THREE.CatmullRomCurve3(
          outline.map(([r, up]) => new THREE.Vector3(Math.cos(angle) * r, up, -Math.sin(angle) * r)),
        );
        at(new THREE.TubeGeometry(curve, 16, 0.0025, 4), p, y, darkMat);
      }
      for (const [r, up] of [
        [0.085, 0.07],
        [0.1, -0.02],
        [0.085, -0.1],
      ])
        at(new THREE.TorusGeometry(r, 0.003, 6, 36), p, y + up, darkMat).rotation.x = Math.PI / 2;
    };
    // a paper lantern: a ribbed ball of paper glowing all over, its ribs darker lines round it
    const paperLantern = (p: Point, y: number): void => {
      const radius = 0.2;
      const half = 0.17;
      const profile: Array<[number, number]> = [];
      for (let i = 0; i <= 16; i++) {
        const up = -half + (2 * half * i) / 16;
        profile.push([radius * Math.sqrt(Math.max(0.04, 1 - (up / (half * 1.08)) ** 2)), up]);
      }
      at(lathe(profile), p, y);
      for (let i = 1; i < 12; i++) {
        const up = -half + (2 * half * i) / 12;
        const r = radius * Math.sqrt(Math.max(0.04, 1 - (up / (half * 1.08)) ** 2)) + 0.001;
        at(new THREE.TorusGeometry(r, 0.0015, 4, 48), p, y + up, sharedPaperRib).rotation.x = Math.PI / 2;
      }
    };
    // a linear light or track: a white body that glows, or (housingOf: black) a black rail with a narrow diffuser under it;
    // a strip: a thin aluminium profile that only shows when it glows (off, a white bar read as a beam across the room)
    if (lineForm(form))
      for (const [a, b] of L.segments) {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const ry = Math.atan2(b[1] - a[1], b[0] - a[0]);
        // a line light in its own colour is the rail, in that colour
        if (form === 'line' && (housingOf(L) === 'black' || body)) {
          at(new THREE.BoxGeometry(len, 0.035, 0.045), mid, L.h + 0.012, shellMat).rotation.y = ry;
          at(new THREE.BoxGeometry(len - 0.02, 0.006, 0.026), mid, L.h - 0.008).rotation.y = ry;
        } else {
          const w = form === 'line' ? 0.05 : 0.02;
          const o = at(new THREE.BoxGeometry(len, form === 'line' ? 0.018 : 0.012, w), mid, L.h);
          o.rotation.y = ry;
        }
      }
    else
      for (const p of L.points) {
        if (form === 'spots') {
          at(cyl(0.045, 0.045, 0.012, 16), p, L.h);
          at(cyl(0.052, 0.052, 0.006, 20), p, L.h + 0.009, darkMat);
        }
        // pendant (fixtures.ts: shadeOf): an opal glass dome; a black metal dome with a glowing diffuser under it; an opal glass globe;
        // a rattan bell with the bulb seen through its open bottom; a brass chandelier with candles, an Edison bulb in a wire cage,
        // a slim brass cone, a paper lantern. All: a cap, a cord to the ceiling and a canopy on the ceiling (brass for the
        // chandelier and the cone, dark for the rest).
        else if (form === 'pendant') {
          const sh = shadeOf(L);
          if (sh === 'metal') {
            at(
              lathe([
                [0.03, 0.1],
                [0.06, 0.092],
                [0.13, 0.035],
                [0.185, -0.055],
                [0.195, -0.075],
                [0.19, -0.078],
              ]),
              p,
              L.h,
              shellMat,
            );
            const d = at(new THREE.CircleGeometry(0.17, 32), p, L.h - 0.06);
            d.rotation.x = Math.PI / 2;
            at(new THREE.SphereGeometry(0.04, 16, 12), p, L.h - 0.02);
          } else if (sh === 'globe') {
            at(new THREE.SphereGeometry(0.15, 32, 22), p, L.h - 0.04);
          } else if (sh === 'chandelier') {
            chandelier(p, L.h);
          } else if (sh === 'cage') {
            edisonCage(p, L.h);
          } else if (sh === 'cone') {
            at(
              lathe([
                [0.018, 0.16],
                [0.022, 0.15],
                [0.1, -0.12],
                [0.103, -0.13],
                [0.099, -0.132],
              ]),
              p,
              L.h,
              brassShell,
            );
            const glowDisc = at(new THREE.CircleGeometry(0.097, 36), p, L.h - 0.125);
            glowDisc.rotation.x = Math.PI / 2;
          } else if (sh === 'paper') {
            paperLantern(p, L.h);
          } else if (sh === 'woven') {
            at(
              lathe([
                [0.035, 0.1],
                [0.09, 0.09],
                [0.17, 0.03],
                [0.225, -0.06],
                [0.235, -0.1],
                [0.228, -0.104],
              ]),
              p,
              L.h,
              rattanMat,
            );
            for (const y of [0.05, -0.005, -0.06])
              at(
                new THREE.TorusGeometry(y > 0.03 ? 0.12 : y > -0.03 ? 0.19 : 0.228, 0.004, 6, 40),
                p,
                L.h + y,
                rattanRib,
              ).rotation.x = Math.PI / 2;
            at(new THREE.SphereGeometry(0.05, 16, 12), p, L.h - 0.03);
          } else {
            at(
              lathe([
                [0.03, 0.085],
                [0.065, 0.075],
                [0.115, 0.04],
                [0.155, -0.02],
                [0.172, -0.08],
                [0.168, -0.085],
              ]),
              p,
              L.h,
            );
            at(new THREE.SphereGeometry(0.035, 16, 12), p, L.h - 0.02);
          }
          const top = PENDANT_TOP[sh] ?? 0.095;
          // a chandelier and a brass cone hang from brass, the rest from a dark cap and cord
          const hanger = sh === 'chandelier' || sh === 'cone' ? brassMat : darkMat;
          at(cyl(0.034, 0.04, 0.03, 20), p, L.h + top, hanger);
          const c = Math.max(0, lightsCeiling - L.h - top - 0.015);
          at(
            cyl(sh === 'chandelier' ? 0.007 : 0.004, sh === 'chandelier' ? 0.007 : 0.004, c, 6),
            p,
            L.h + top + 0.015 + c / 2,
            hanger,
          );
          at(cyl(0.05, 0.055, 0.02, 24), p, lightsCeiling - 0.01, hanger);
        }
        // sconce: a wall plate, a bracket, a shade flaring upwards
        else if (form === 'wall') {
          const n = poly ? wallDir(poly, p) : [0, 1];
          const w = [p[0] - n[0] * 0.08, p[1] - n[1] * 0.08];
          const d3 = new THREE.Vector3(n[0], 0, -n[1]);
          const pl = at(
            new THREE.BoxGeometry(0.09, 0.15, 0.016),
            [w[0] + n[0] * 0.008, w[1] + n[1] * 0.008],
            L.h,
            darkMat,
          );
          pl.rotation.y = Math.atan2(n[0], -n[1]);
          const arm = at(
            cyl(0.008, 0.008, 0.07, 8),
            [w[0] + n[0] * 0.045, w[1] + n[1] * 0.045],
            L.h - 0.045,
            darkMat,
          );
          arm.quaternion.setFromUnitVectors(UP, d3);
          at(cyl(0.008, 0.008, 0.05, 8), p, L.h - 0.05, darkMat);
          at(cyl(0.075, 0.05, 0.13, 28, true), p, L.h + 0.02);
          at(new THREE.SphereGeometry(0.028, 14, 10), p, L.h);
        }
        // floor and table lamp in its look (L.shade, fixtures.ts LAMP_STYLES): where the shade glows is the light's point at
        // L.h; a floor lamp stands on the floor, a table lamp on whatever is 42 cm under its shade's middle (standSpot)
        else if (form === 'lamp') {
          const tall = L.opt ? L.opt === 'floor' : L.h > 1.1; // a table lamp on a desk stands at 1.17 m: still a table lamp
          lampBody(p, L.h, tall, lampStyleOf(L));
        }
        // chandelier / ceiling light: a plate with a soft dome
        else
          at(
            lathe([
              [0, -0.04],
              [0.11, -0.035],
              [0.18, -0.018],
              [0.205, 0.005],
              [0.205, 0.025],
              [0, 0.025],
            ]),
            p,
            L.h,
          );
      }
    return out;
  }
  // A table lamp's foot is this far under its shade's middle (fixtures.ts standSpot puts the shade there over the stand's top).
  // How brightly a part that glows with its lamp glows, as a share of the bulb's glow (its material's userData.glowShare): a
  // chandelier's candle sleeves.
  const CANDLE_SLEEVE_GLOW = 0.25;
  const TABLE_LAMP_BELOW_SHADE = 0.42;
  // how far a task lamp's dome leans over, radians
  const TASK_TILT = 0.35;
  // Lamps' turned parts, [radius, height] from the bottom up in metres (a dome's in its own radii, from its middle).
  const LAMP_PROFILES: Record<string, Array<[number, number]>> = {
    // the drum's ceramic table base, from its shade's middle down
    ceramic: [
      [0, -0.42],
      [0.06, -0.42],
      [0.075, -0.38],
      [0.08, -0.3],
      [0.06, -0.2],
      [0.025, -0.13],
      [0.02, -0.09],
      [0, -0.09],
    ],
    // a ginger jar: a foot ring, a full belly, a shoulder, a short neck under a lid
    gingerJar: [
      [0, 0],
      [0.045, 0],
      [0.05, 0.015],
      [0.08, 0.075],
      [0.088, 0.13],
      [0.076, 0.19],
      [0.042, 0.228],
      [0.036, 0.244],
      [0.042, 0.252],
      [0.02, 0.262],
      [0, 0.262],
    ],
    // a floor lamp's brass foot: a low round step rising into a collar round the pole
    brassFoot: [
      [0, 0],
      [0.13, 0],
      [0.13, 0.012],
      [0.11, 0.03],
      [0.035, 0.045],
      [0.016, 0.085],
      [0, 0.085],
    ],
    // a mushroom's opal dome, in the dome's radii from its middle: a soft crown, a rounded rim, a flat underside
    mushroomDome: [
      [0, 0.62],
      [0.35, 0.58],
      [0.65, 0.45],
      [0.88, 0.22],
      [1, 0],
      [0.97, -0.05],
      [0.8, -0.04],
      [0, -0.02],
    ],
    // a table mushroom's stem flaring into its round foot
    mushroomStem: [
      [0, 0],
      [0.09, 0],
      [0.09, 0.012],
      [0.07, 0.02],
      [0.022, 0.05],
      [0.016, 0.2],
      [0.014, 0.4],
      [0, 0.41],
    ],
    // a floor mushroom's foot under its pole
    mushroomFoot: [
      [0, 0],
      [0.14, 0],
      [0.14, 0.012],
      [0.1, 0.025],
      [0.03, 0.06],
      [0, 0.06],
    ],
    // a task lamp's metal dome, open below, in the dome's radii from its rim's middle
    taskDome: [
      [0.08, 0.45],
      [0.3, 0.42],
      [0.6, 0.3],
      [0.85, 0.12],
      [1, 0],
    ],
  };
  // An empire shade of crisp pleats: a cone open at both ends whose edge folds in and out `pleats` times round it.
  const PLEAT_DEPTH = 0.06;
  const pleatedShade = (
    top: number,
    bottom: number,
    height: number,
    pleats: number,
  ): THREE.BufferGeometry => {
    const geometry = new THREE.CylinderGeometry(top, bottom, height, pleats * 4, 1, true);
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      const turn = (Math.atan2(x, z) / (Math.PI * 2)) * pleats;
      // a triangle wave: out at a fold's edge, in at its valley
      const fold = Math.abs(turn - Math.round(turn)) * 2;
      const out = 1 + PLEAT_DEPTH * (fold - 0.5);
      position.setX(i, x * out);
      position.setZ(i, z * out);
    }
    geometry.computeVertexNormals();
    return geometry;
  };
  // how far above a pendant's middle its cap sits, by shade (the rest: an opal dome's)
  const PENDANT_TOP: Record<string, number> = {
    globe: 0.12,
    metal: 0.11,
    woven: 0.11,
    chandelier: 0.16,
    cage: 0.13,
    cone: 0.16,
    paper: 0.18,
  };
  // point light brightness by shape: spots and chandeliers light the whole room, sconces and table lamps light around themselves
  const POWER: Record<string, number> = {ceiling: 36, spots: 42, pendant: 30, wall: 26, lamp: 35}; // wall and lamp: a near reach (D-067), so stronger than they were (16, 22)
  // A fixed set of light sources (D-011). The number of sources is part of the shader key: a new source recompiles every material,
  // a 0.5–1.5 s freeze (the owner: “I drag the strip and it lags terribly”: a strip segment kept appearing and disappearing). So sources
  // are never removed: extra ones fade to zero and stay in the scene, new ones are taken from a reserve. The reserve grows with headroom, so the next
  // strip segment or a new lamp no longer recompiles shaders. A lamp keeps its own objects (key “lamp:index”): the room
  // mask bound to the objects stays correct even while dragging.
  const pool: Record<string, PoolLight[]> = {PointLight: [], RectAreaLight: [], SpotLight: []};
  // The lamps light the rooms (quality.ts); off, their sources are left out of the shaders and the lamps only glow. Switching
  // recompiles the materials once, as a new source would.
  let lampLight = true;
  const SPARE: Record<string, number> = options.addsLamps
    ? {PointLight: 6, RectAreaLight: 3, SpotLight: 8}
    : {PointLight: 2, RectAreaLight: 3, SpotLight: 2};
  // The first two floodlights outside cast shadows: a bound on the shadow maps of a wall tablet. The number of shadows is part of
  // the shader key too, so from the first floodlight on, and from the start where lamps are added, there are always two, a dark
  // spare's one of them when need be.
  const SHADOW_SLOTS = 2;
  let keepsShadows = !!options.addsLamps;
  function adopt(list: Array<{fresh: PoolLight; key: string}>): PoolLight[] {
    const all = Object.values(pool).flat();
    const out: PoolLight[] = new Array(list.length);
    const need: Record<string, number> = {};
    all.forEach(l => {
      l.userData.used = false;
    });
    const take = (i: number, P: PoolLight[], pick: (light: PoolLight) => boolean): boolean => {
      const l = P.find(x => !x.userData.used && pick(x));
      if (l) {
        l.userData.used = true;
        out[i] = l;
      }
      return !!l;
    };
    list.forEach(({fresh, key}, i) => take(i, pool[fresh.type], x => x.userData.key === key));
    list.forEach(({fresh}, i) => {
      if (!out[i] && !take(i, pool[fresh.type], () => true)) need[fresh.type] = (need[fresh.type] || 0) + 1;
    });
    const casting = list.filter(({fresh}) => fresh.castShadow).length;
    keepsShadows ||= casting > 0;
    const spareShadows = keepsShadows ? Math.max(0, SHADOW_SLOTS - casting) : 0;
    const spotsWanted = list.filter(({fresh}) => isSpotLight(fresh)).length + spareShadows;
    need.SpotLight = Math.max(need.SpotLight ?? 0, spotsWanted - pool.SpotLight.length);
    // The shader key includes the light counts. Allow up to twice the usual
    // spare capacity on an island so the first floor change can reuse it.
    for (const type of Object.keys(pool)) {
      const n = need[type] ?? 0;
      const wanted = reserve?.lamps[type as keyof typeof reserve.lamps] ?? 0;
      const extra = Math.min(n + 2 * SPARE[type], wanted - pool[type].length);
      const grow = Math.max(n ? n + SPARE[type] : 0, extra);
      for (let k = 0; k < grow; k++) {
        const l: PoolLight =
          type === 'PointLight'
            ? new THREE.PointLight(0xffffff, 0)
            : type === 'SpotLight'
              ? new THREE.SpotLight(0xffffff, 0)
              : new THREE.RectAreaLight(0xffffff, 0, 1, 0.03);
        l.visible = lampLight;
        pool[type].push(l);
        scene.add(l);
        if (isSpotLight(l)) scene.add(l.target);
      }
    }
    list.forEach(({fresh}, i) => {
      if (!out[i]) take(i, pool[fresh.type], () => true);
    });
    let shadowSlots = SHADOW_SLOTS;
    list.forEach(({fresh, key}, i) => {
      const l = out[i];
      l.color.copy(fresh.color);
      l.position.copy(fresh.position);
      l.quaternion.copy(fresh.quaternion);
      // l comes from the pool of fresh's own type
      if (isPointLight(fresh) || isSpotLight(fresh)) {
        const near = l as THREE.PointLight | THREE.SpotLight;
        near.distance = fresh.distance;
        near.decay = fresh.decay;
      } else {
        const area = l as THREE.RectAreaLight;
        area.width = fresh.width;
        area.height = fresh.height;
      }
      if (isSpotLight(fresh)) {
        const spot = l as THREE.SpotLight;
        spot.castShadow = fresh.castShadow && shadowSlots > 0;
        if (spot.castShadow) {
          shadowSlots--;
          spot.shadow.autoUpdate = true;
          spot.shadow.mapSize.set(512, 512);
          spot.shadow.camera.near = 0.035;
          spot.shadow.bias = -0.0002;
          spot.shadow.normalBias = 0.012;
          spot.shadow.radius = 2;
          shadows.markChanged();
        }
        spot.angle = fresh.angle;
        spot.penumbra = fresh.penumbra;
        spot.target.position.copy(fresh.target.position);
        spot.target.updateMatrixWorld();
      }
      l.intensity = 0;
      l.userData = {...fresh.userData, key, used: true};
    });
    for (const l of all)
      if (!l.userData.used) {
        l.castShadow = false;
        l.intensity = 0;
        l.userData.fullIntensity = 0;
      }
    const darkSpots = pool.SpotLight.filter(isSpotLight).filter(spot => !spot.userData.used);
    for (const spot of darkSpots.slice(0, spareShadows)) {
      spot.castShadow = true;
      // It lights nothing, so its shadow map is drawn once and never again. It has to be there: with none three.js 0.186 gives the
      // shader an empty texture of a wrong kind, and nothing with that shader is drawn at all.
      spot.shadow.autoUpdate = false;
      spot.shadow.needsUpdate = !spot.shadow.map;
      if (spot.shadow.needsUpdate) shadows.markChanged();
    }
    return out;
  }
  // The sources of a lamp with a point form (D-067): pendants and spots — cones straight down, the rest — a point with a near reach
  function pointLights(form: LightForm, positions: Vec3[], tint: string, table: boolean): PoolLight[] {
    const c = CONE[form];
    if (c) {
      let pts: number[][] = positions;
      let k = 1;
      let angle = c.angle;
      if (pts.length > CONE_MAX) {
        const m = pts.reduce((a, p) => a.map((v, i) => v + p[i] / pts.length), [0, 0, 0]);
        pts = [m];
        k = Math.sqrt(positions.length);
        angle = Math.min(1.1, angle * 1.5);
      }
      return pts.map(p => {
        const l = new THREE.SpotLight(tint, 0, 6, angle, 0.85, 2);
        l.position.fromArray(p);
        l.target.position.set(p[0], 0, p[2]);
        l.userData.fullIntensity = c.power * k;
        return l;
      });
    }
    const m = positions.reduce<number[]>((a, p) => a.map((v, i) => v + p[i] / positions.length), [0, 0, 0]);
    const l = new THREE.PointLight(tint, 0, NEAR[form] ?? NEAR.lamp, 2);
    l.position.fromArray(m);
    l.userData.fullIntensity = POWER[form] * (table ? 0.55 : 1);
    return [l];
  }
  // a soft glow at the shade or bulb while the lamp is on (applyLevel sets how strong): faces the camera, hidden behind walls, not clickable
  let haloTex: THREE.CanvasTexture | null = null;
  function halo(tint: string, at: Vec3, size: number, more?: (m: THREE.Sprite) => void): THREE.Sprite {
    haloTex ??= (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      // a canvas always has a 2D context
      const g = c.getContext('2d')!;
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.22, 'rgba(255,255,255,.5)');
      r.addColorStop(0.55, 'rgba(255,255,255,.12)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const m = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: tint,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    m.position.fromArray(at);
    m.scale.set(size, size, 1);
    m.visible = false;
    m.raycast = () => {};
    m.renderOrder = 5;
    more?.(m);
    fixtures.add(m);
    return m;
  }
  function setLights(
    list: PlanLight[],
    rooms: Room[],
    ceiling = WALL.height,
    otherFloors?: Storey[],
    heights?: Map<string, number>,
  ): void {
    reserve = otherFloors?.length ? floorLightReserve(otherFloors) : undefined;
    lightsNow = list;
    floorChanged('lights', JSON.stringify(list.map(light => [light.form, light.opt, light.points])));
    const was = new Map(devs.map(d => [d.L.id, d.solo]));
    for (const d of devs) {
      d.meshes.forEach(m => {
        fixtures.remove(m);
        m.geometry.dispose();
        if (!SHARED.has(m.material)) m.material.dispose();
      });
      d.halos.forEach(h => {
        fixtures.remove(h);
        h.material.dispose();
      });
    }
    devs = [];
    // One lamp must not take the others down (D-095, 2026-11-14): a lamp that fails to build is left out, with what it had added.
    for (const L0 of list) {
      const drawnBefore = fixtures.children.length;
      try {
        addLamp(L0, list, rooms, was, heights?.get(L0.room ?? '') ?? ceiling);
      } catch (error) {
        for (const o of fixtures.children.slice(drawnBefore)) {
          fixtures.remove(o);
          if (isMesh(o)) o.geometry.dispose();
        }
        console.warn(`Home Twin: light "${L0.id}" left out of the 3D:`, error);
      }
    }
    for (const item of itemsNow) {
      const mounted = isMountedLight(item) ? item : null;
      if (!mounted && !gardenLightIds.has(item.model)) continue;
      const owner = mounted ? undefined : gardenRoom(item, rooms);
      const center: Point = [item.x, item.y];
      const room = {id: owner?.id ?? '', polygon: owner?.polygon ?? [], center};
      const id = 'garden:' + item.id;
      const L: PlacedLamp = {
        id,
        form: 'lamp',
        room: owner?.id,
        points: [center],
        segments: [],
        h: zOf(item) + item.h,
      };
      const dev: Dev = {
        L,
        src: L,
        form: 'lamp',
        room,
        garden: {item: item.id, level: 1},
        device: {id, kind: 'ceiling', color: GARDEN_WARM, positions: []},
        lights: mounted ? facadeSources(mounted) : gardenSources(item),
        outerSide: mounted ? outerSide(mounted) : undefined,
        meshes: [],
        glow: [],
        halos: [],
        on: true,
        blink: null,
        solo: was.get(id) ?? soloOf({L, room}),
      };
      updateGardenLight(dev, item);
      devs.push(dev);
    }
    lightsAdopted();
  }
  function updateGardenLight(dev: Dev, item: Item3d): void {
    const power = item.power;
    dev.on = !power || (power.ok && power.on);
    dev.device.color = power?.lightColor ?? GARDEN_WARM;
    if (dev.garden) dev.garden.level = power?.level ?? 1;
  }
  // One lamp in the 3D: its fitting, its glow and its light sources (taken from the fixed set by lightsAdopted).
  function addLamp(
    L0: PlanLight,
    list: PlanLight[],
    rooms: Room[],
    was: Map<string, number>,
    lightsCeiling: number,
  ): void {
    const host = L0.with && list.find(x => x.id === L0.with);
    const own = host ? {...host, id: L0.id, on: L0.on, color: L0.color} : L0;
    const r = rooms.find(r => r.id === own.room);
    if (!r) return;
    const room = {id: r.id, polygon: r.polygon, center: centroid(r.polygon)};
    // A placed lamp has its height; one without (a broken file's, a demo plan opened with another home's HA) has no place in 3D
    // and is left out, as it was always drawn nowhere (its parts stood at NaN).
    if (own.h == null || !Number.isFinite(own.h)) return;
    const form: LightForm = formFor(own);
    // a lamp keeps no points or segments it does not have
    const L: PlacedLamp = {...own, h: own.h, points: own.points ?? [], segments: own.segments ?? []};
    const mat = new THREE.MeshStandardMaterial({
      color: form === 'strip' ? 0xb4b7ba : 0xf4f1ea,
      emissive: 0x000000,
      roughness: 0.4,
      metalness: form === 'strip' ? 0.3 : 0,
      side: THREE.DoubleSide,
    });
    // cloth or glass round a lamp, large enough to be looked at; a strip and a spot are the light itself
    mat.userData.shade = !lineForm(form) && form !== 'spots';
    const meshes = fixtureMeshes(L, form, mat, r.polygon, lightsCeiling);
    meshes.forEach(m => {
      // whose fitting it is (lampShown)
      m.userData.lamp = L0.id;
      if (host) m.userData.off = true;
      else if (form === 'strip' || form === 'wall') {
        m.userData.probe = [r.polygon, Math.min(L.h, lightsCeiling - PROBE_UNDER_CEILING)];
        m.userData.side = fixtureSide(m, ...(m.userData.probe as FixtureProbe));
      }
      m.visible = !host;
      fixtures.add(m);
    });
    fixtures.updateMatrixWorld(true);
    // the fixture's glowing parts: its bulbs and shades, and what glows with them more dimly (glowShare)
    const glow = meshes.filter(m => m.material === mat || glowShareOf(m.material) !== null);
    const point = !lineForm(form);
    const lift = form === 'pendant' ? -0.12 : 0;
    const tint = '#' + new THREE.Color(L.color || '#ffce87').lerp(WHITE, LAMP_TINT).getHexString();
    const device: LightDevice = {
      id: L.id,
      kind: point ? 'ceiling' : L.h >= 1.8 ? 'cove' : 'strip',
      color: tint,
      down: form === 'line',
      positions: point ? L.points.map((p): Vec3 => [p[0], L.h + lift, -p[1]]) : [],
      ...(point ? {} : {intensity: L.h < 0.5 ? STRIP_POWER / 2 : STRIP_POWER}),
    };
    // for a strip, light comes from segments of 30 cm or more (a short step in a corner glows but gets no source of its own: each costs ms per frame)
    const lit = point
      ? glow
      : (() => {
          // a strip's pieces are boxes
          const g = glow.filter(
            m => ((m.geometry as THREE.BoxGeometry).parameters?.width ?? 1) >= MIN_LIT_SEGMENT,
          );
          return g.length ? g : glow.slice(0, 1);
        })();
    const table = form === 'lamp' && (L.opt ? L.opt !== 'floor' : L.h < 1.1);
    const lights = point
      ? pointLights(form, device.positions, tint, table)
      : buildDeviceLights(device, lit, room);
    const halos =
      point && !host
        ? L.points.map(q =>
            halo(
              tint,
              [
                q[0],
                L.h + (form === 'pendant' ? -0.06 : form === 'spots' || form === 'ceiling' ? -0.03 : 0),
                -q[1],
              ],
              HALO.size[table ? 'table' : form] ?? 0.6,
              m => {
                if (form === 'wall') {
                  m.userData.probe = [r.polygon, Math.min(L.h, lightsCeiling - PROBE_UNDER_CEILING)];
                  m.userData.side = fixtureSide(m, ...(m.userData.probe as FixtureProbe));
                }
              },
            ),
          )
        : [];
    devs.push({
      L: L0,
      src: L,
      form,
      device,
      lights,
      meshes,
      glow,
      halos,
      room,
      on: L.on,
      blink: null,
      solo: was.get(L0.id) ?? soloOf({L: L0, room}),
    });
  }
  // A floor lamp from the catalog under a light of one's own: the light has a floor lamp's body of its own there, the one that
  // shows whether it is on. From above the two are one; from inside, two lamps grown into each other, and the catalog's is left out.
  function markLampTwins(): void {
    for (const object of furn.children) {
      if (!FLOOR_LAMP_MODELS.has(object.userData.model)) continue;
      const {x, z} = object.position;
      object.userData.lampTwin = devs.some(
        ({form, src}) =>
          form === 'lamp' && src.points.some(p => Math.hypot(p[0] - x, -p[1] - z) < LAMP_TWIN_METRES),
      );
    }
  }
  function lightsAdopted(): void {
    markLampTwins();
    // fresh sources are only a calculation: the scene gets objects from the fixed set
    const fresh = devs.flatMap(d => d.lights.map((l, j) => ({fresh: l, key: d.L.id + ':' + j})));
    const got = adopt(fresh);
    let k = 0;
    for (const d of devs) {
      d.lights = d.lights.map(() => got[k++]);
      applyLevel(d);
    }
    for (const [id, sh] of [...shines])
      if (devs.some(d => d.L.id === id)) shine(id, sh.t0);
      else unshine(id, true);
    for (const [id, at] of [...pendingShine]) {
      pendingShine.delete(id);
      if (performance.now() - at < 1500 && devs.some(d => d.L.id === id)) shine(id);
    }
    inkSens();
  }
  // The “light does not leave the room” mask is set again when the lights or rooms change (the mask gives the materials their own
  // hooks back first). An item built later (a curtain moved, a colour changed) is covered when it is first drawn.
  function applyMask(rooms: Room[]): number {
    scene.onBeforeRender = baseOBR;
    const t = performance.now();
    const outside = devs.flatMap(({outerSide: side, lights}) => (side ? [{side, lights}] : []));
    maskText = installRoomLightMask(
      scene,
      lightSpaces({rooms}).map(({rooms: lamps, outline}) => ({
        room: {polygon: lamps[0].polygon, space: outline},
        lights: lamps.flatMap(r => [
          ...devs.filter(d => d.room.id === r.id).flatMap(d => d.lights),
          ...(windowLights.get(r.id) ?? []),
        ]),
      })),
      scene,
      !!reserve && renderer.capabilities.maxFragmentUniforms >= 512,
      realMaterials() ? insideLight : null,
      outside.length || options.addsLamps ? outside : null,
      AOU,
    );
    return performance.now() - t;
  }
  // Whether the home's shaders are ready to draw with. Another number of light sources, or another text of the mask, means new
  // shaders for every material. A frame drawn at once would compile them one by one, each waited for, with the page frozen for
  // seconds. So they are all asked for first, the browser compiles them side by side, and until they are done the picture stays
  // as it was and the page answers.
  let maskText = 0;
  let shadersFor = '';
  let shadersAskedAt: number | null = null;
  const SHADERS_WAIT_MS = 30_000; // then a frame is drawn all the same
  function shadersReady(now: number): boolean {
    const spots = pool.SpotLight as THREE.SpotLight[];
    const wanted = [
      maskText,
      lampLight,
      pool.PointLight.length,
      spots.length,
      spots.filter(spot => spot.castShadow).length,
      pool.RectAreaLight.length,
      windowLightGroup.children.filter(light => light.visible).length,
    ].join();
    if (wanted !== shadersFor) {
      shadersFor = wanted;
      shadersAskedAt = now;
      // what a frame starts and ends with: the mask covers new things, the drawing order puts the things back
      const none = null as never;
      scene.onBeforeRender(renderer, scene, camera, none, none, none);
      renderer.compile(scene, camera);
      scene.onAfterRender(renderer, scene, camera, none, none, none);
    }
    if (shadersAskedAt === null) return true;
    const programs = (renderer.info.programs ?? []) as (THREE.WebGLProgram & {isReady(): boolean})[];
    if (now - shadersAskedAt < SHADERS_WAIT_MS && !programs.every(program => program.isReady())) return false;
    shadersAskedAt = null;
    return true;
  }
  // Lamp brightness = on × “own room” (solo: light only in the room in question, the rest fade out smoothly) ×
  // blink (blink 0…1 while a new or changed lamp blinks). When a lamp is selected (ids: it and the parts of its fixture) only it
  // is lit and the whole scene darkens (amb 1 → 0): you can see exactly how it shines (the owner: “it glows like a beacon, unclear”).
  let soloRoom: string | null = null;
  let soloIds: string[] | null = null;
  let soloKey = '';
  let soloRaf = 0;
  let amb = 1;
  // A dimmer's level by lamp id (setLightDim); none: full. Kept here, not on Dev, so setLights rebuilding the lamps keeps it.
  const dims = new Map<string, number>();
  // The darkest a dimmed lamp gets in 3D: at 1 % a real lamp still glows, a zero light would read as off.
  const DIM_FLOOR = 0.08;
  const soloOf = (d: Pick<Dev, 'L' | 'room'>): number =>
    soloRoom == null ? 1 : soloIds ? (soloIds.includes(d.L.id) ? 1 : 0) : d.room.id === soloRoom ? 1 : 0;
  // blinks even when off, so you can see where it is; selected in a dark scene it is twice as bright: its light on walls and floor is visible at once
  // shine (shine): when on it is sh.m times brighter and warmer; when off it lights up for the duration of the shine (so you can see where it is)
  function applyLevel(d: Dev): void {
    const sh = shines.get(d.L.id);
    const lit = d.blink != null || d.on;
    // a blink is a flash at its own strength; otherwise a dimmed lamp is as bright as its dimmer
    const dim = d.blink == null ? Math.max(DIM_FLOOR, d.garden?.level ?? dims.get(d.L.id) ?? 1) : 1;
    const k = d.solo * (d.blink ?? 1) * dim;
    const level = sh && !lit ? sh.e * Math.max(d.solo, 0.6) : k;
    setDeviceLighting(d.lights, d.glow, d.device, {
      on: (lit || !!sh) && level > 0,
      brightness: level * 100,
      colour: sh?.col,
    });
    // once per material: a chandelier's eight sleeves share theirs
    for (const material of new Set(d.glow.map(g => g.material))) {
      const share = glowShareOf(material);
      if (share !== null) material.emissiveIntensity *= share;
    }
    const b = (soloIds?.includes(d.L.id) ? 1 + 0.6 * (1 - amb) : 1) * (sh && lit ? sh.m : 1);
    // by day a lamp is weaker (DAY_LAMPS, 42%): on top of the sun full brightness burns the room into peach; with a lamp selected (the scene
    // darkens, amb → 0) it is back to full strength
    const day = 1 - (1 - DAY_LAMPS) * amb * (skyLight?.brightness ?? (night ? 0 : 1));
    if (b * day !== 1) for (const l of d.lights) l.intensity *= b * day;
    if (b !== 1)
      for (const m of new Set(d.glow.map(g => g.material))) if (m.emissive) m.emissiveIntensity *= b;
    // the halo: by day stronger (the room light hardly shows), at night and with the scene darkened — the night one
    const ho =
      (lit || sh) && level > 0
        ? Math.min(1, level * b) * (night ? HALO.night : HALO.night + (HALO.day - HALO.night) * amb)
        : 0;
    for (const h of d.halos) {
      h.material.opacity = ho;
      h.visible = ho > 0.01;
    }
  }
  function setLightOn(id: string, on: boolean | undefined): void {
    const d = devs.find(d => d.L.id === id);
    if (d) {
      d.on = on;
      d.blink = null;
      applyLevel(d);
      inkSens();
    }
  }
  // light only in room roomId (null means everywhere), and with ids only for these lamps and in a dark scene: they fade out and in smoothly, over 0.45 s
  function setSolo(roomId: string | null | undefined, ids: string[] | null = null): void {
    const key = roomId == null ? '' : roomId + '|' + (ids || []).join(',');
    if (key === soloKey) return;
    soloKey = key;
    soloRoom = roomId ?? null;
    soloIds = roomId != null && ids?.length ? ids : null;
    if (soloRaf) return;
    let t = performance.now();
    const step = () => {
      redraw();
      const now = performance.now();
      const dk = reducedMotion() ? 1 : (now - t) / 450;
      t = now;
      let moving = false;
      for (const d of devs) {
        const g = soloOf(d);
        if (d.solo === g) continue;
        d.solo = g > d.solo ? Math.min(g, d.solo + dk) : Math.max(g, d.solo - dk);
        applyLevel(d);
        moving = true;
      }
      const ga = soloIds ? 0 : 1;
      if (amb !== ga) {
        amb = ga > amb ? Math.min(ga, amb + dk) : Math.max(ga, amb - dk);
        applyAmb();
        for (const d of devs) if (soloIds?.includes(d.L.id)) applyLevel(d);
        moving = true;
      }
      soloRaf = moving ? requestAnimationFrame(step) : 0;
    };
    soloRaf = requestAnimationFrame(step);
  }
  // brightness 0…1 for blinking a new lamp (does not change whether it is on)
  function setLightDim(id: string, dim: number): void {
    const level = Math.min(1, Math.max(0, dim));
    if ((dims.get(id) ?? 1) === level) return;
    if (level === 1) dims.delete(id);
    else dims.set(id, level);
    const d = devs.find(d => d.L.id === id);
    if (d) applyLevel(d);
  }
  function setLightLevel(id: string, k: number | null): void {
    const d = devs.find(d => d.L.id === id);
    if (d) {
      d.blink = k;
      applyLevel(d);
    }
  }
  // Lamp shine: when it is selected, placed or changed (the owner: “premium, not half-assed”). It does not fade out but breathes:
  // it smoothly brightens almost threefold and shifts to warm gold, then a soft echo (2.6 s). A halo around the fixture; a thin gold ring
  // spreads from it across the floor (on every breath); along a strip or line a wave of light runs there and back.
  const GOLD = new THREE.Color(0xffc56e);
  const SHINE = 2600;
  const shines = new Map<string, Shine>();
  const fx = new THREE.Group();
  fx.renderOrder = 10;
  scene.add(fx);
  let shineRaf = 0;
  let texs: {halo: THREE.CanvasTexture; ring: THREE.CanvasTexture} | null = null;
  function glowTex(ring: boolean): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    // a canvas always has a 2D context
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    if (ring) {
      r.addColorStop(0, 'rgba(255,255,255,0)');
      r.addColorStop(0.7, 'rgba(255,255,255,0)');
      r.addColorStop(0.86, 'rgba(255,255,255,1)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.18, 'rgba(255,255,255,.55)');
      r.addColorStop(0.5, 'rgba(255,255,255,.12)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
    }
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const fxMat = (map: THREE.Texture, col: THREE.Color) => ({
    map,
    color: col,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ease = (u: number): number => 1 - (1 - u) ** 3;
  const swell = (u: number): number => Math.sin(Math.PI * u) ** 2;
  // the lamp is not in 3D yet (just placed, the scene is rebuilt next): the shine starts as soon as it is built; rebuilt
  // mid-shine (moved, changed): the highlights move to the new place, time keeps running
  const pendingShine = new Map<string, number>(); // id → when requested; wait no longer than 1.5 s
  function shine(id: string, t0 = performance.now()): void {
    if (reducedMotion()) return;
    const d = devs.find(d => d.L.id === id);
    if (!d) {
      pendingShine.set(id, performance.now());
      return;
    }
    texs ??= {halo: glowTex(false), ring: glowTex(true)};
    unshine(id, true);
    const L = d.src;
    const col = new THREE.Color(L.color || '#ffce87');
    const hot = col.clone().lerp(GOLD, 0.6);
    const parts: ShinePart[] = [];
    const line = lineForm(d.form);
    if (!line) {
      const big = d.form === 'ceiling' ? 1.1 : d.form === 'spots' ? 0.5 : d.form === 'wall' ? 1 : 0.8;
      for (const [x, y, z] of d.device.positions) {
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({...fxMat(texs.halo, hot), depthTest: false}));
        halo.position.set(x, y, z);
        fx.add(halo);
        parts.push({o: halo, kind: 'halo', big});
        for (const at of [0, 0.5]) {
          const ring = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({...fxMat(texs.ring, GOLD), side: THREE.DoubleSide}),
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(x, 0.02, z);
          ring.scale.setScalar(0.01);
          fx.add(ring);
          parts.push({o: ring, kind: 'ring', at, big});
        }
      }
    } else {
      const pts: Array<{p: Vec3; s: number}> = [];
      let s0 = 0;
      for (const [a, b] of L.segments) {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.max(1, Math.round(len / 0.35));
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          pts.push({p: [a[0] + (b[0] - a[0]) * t, L.h, -(a[1] + (b[1] - a[1]) * t)], s: s0 + len * t});
        }
        s0 += len;
      }
      const step = Math.max(1, Math.ceil(pts.length / 48)); // at most 48 highlights per strip
      for (let i = 0; i < pts.length; i += step) {
        const q = pts[i];
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({...fxMat(texs.halo, hot), depthTest: false}));
        sp.position.set(...q.p);
        fx.add(sp);
        parts.push({o: sp, kind: 'run', s: q.s, total: s0});
      }
    }
    shines.set(id, {t0, parts, col: col.clone(), base: col, hot, m: 1, e: 0});
    if (!shineRaf) shineRaf = requestAnimationFrame(tickShine);
  }
  function unshine(id: string, quiet?: boolean): void {
    const sh = shines.get(id);
    if (!sh) return;
    for (const p of sh.parts) {
      fx.remove(p.o);
      p.o.material.dispose();
      p.o.geometry?.dispose?.();
    }
    shines.delete(id);
    if (quiet) return;
    const d = devs.find(d => d.L.id === id);
    if (d) applyLevel(d);
  }
  function tickShine(): void {
    shineRaf = 0;
    redraw();
    const now = performance.now();
    for (const [id, sh] of shines) {
      const t = (now - sh.t0) / SHINE;
      if (t >= 1 || reducedMotion()) {
        unshine(id);
        continue;
      }
      // breath and echo: 0 → 1 → 0 over the first half, 0 → 0.45 → 0 over the second
      const e = t < 0.5 ? swell(t / 0.5) : 0.45 * swell((t - 0.5) / 0.5);
      sh.e = e;
      sh.m = 1 + 0.6 * e;
      sh.col.copy(sh.base).lerp(sh.hot, Math.min(1, e * 0.8));
      for (const p of sh.parts) {
        const o = p.o;
        if (p.kind === 'halo') {
          o.material.opacity = 0.85 * e;
          o.scale.setScalar(p.big * (0.7 + 0.6 * e));
        } else if (p.kind === 'ring') {
          const u = (t - p.at) / 0.5;
          if (u < 0 || u > 1) {
            o.material.opacity = 0;
            continue;
          }
          o.scale.setScalar(p.big * (0.4 + 2.6 * ease(u)));
          o.material.opacity = (p.at ? 0.45 : 0.8) * (1 - u) ** 1.5;
        } else {
          const w = t < 0.5 ? t / 0.5 : 1 - (t - 0.5) / 0.5;
          const x = w * p.total;
          const dd = (p.s - x) / Math.max(0.6, p.total * 0.12);
          o.material.opacity =
            Math.min(1, 0.15 * e + 0.95 * Math.exp(-dd * dd)) *
            (t < 0.5 ? 1 : 0.6) *
            (1 - Math.max(0, t - 0.85) / 0.15);
          o.scale.setScalar(0.45 + 0.4 * Math.exp(-dd * dd));
        }
      }
      const d = devs.find(d => d.L.id === id);
      if (d) applyLevel(d);
    }
    if (shines.size) shineRaf = requestAnimationFrame(tickShine);
  }
  let night = false;
  // Scene background: dark at night and in the dark theme, light otherwise (D-018).
  // Overall light: day or night; with a lamp selected (amb → 0) even darker than night, background is the night one
  // night (D-067): cool and dim — moonlight — so the warm pools of the lamps stand out; it was .48/.30/.12 in the day's colours
  const NIGHT = {h: 0.32, s: 0.18, e: 0.06};
  const FOCUS = {h: 0.2, s: 0.08, e: 0.05};
  const SKY: Record<'day' | 'night', [number, number, number]> = {
    day: [0xf6f6ff, 0xb39f88, 0xfff4e6],
    night: [0xb4c3e0, 0x4a4540, 0xc9d6f0],
  }; // sky, ground, sun
  // Background: center, edges, platform (color, density), grid lines (color, density). With a lamp selected, towards FOCUS.
  const BG = Object.fromEntries(
    Object.entries<[string, string, string, number, string, number, number]>({
      light: ['#f8f9fb', '#dce2e9', '#ffffff', 0.8, '#6f7b8c', 0.14, 0.45],
      dark: ['#1d222c', '#0a0c10', '#2b313d', 0.75, '#9aabc8', 0.07, 0.75],
      night: ['#142034', '#05070c', '#1b2438', 0.7, '#7d93bd', 0.06, 0.75],
      focus: ['#10141e', '#040509', '#161b26', 0.6, '#7d93bd', 0.04, 0.7],
    }).map(([k, [i, o, g, ag, l, al, ac]]) => [
      k,
      {
        i: new THREE.Color(i),
        o: new THREE.Color(o),
        g: new THREE.Color(g),
        ag,
        l: new THREE.Color(l),
        al,
        ac,
      },
    ]),
  );
  let dark = false;
  function bg() {
    // Keep the contact shadow but drop the long cast shadow and grid.
    ground.material.opacity = AOU.htClimate.value ? 0 : dark ? 0.4 : 0.22;
    const a = BG[night ? 'night' : dark ? 'dark' : 'light'];
    const b = BG.focus;
    const t = 1 - amb;
    const U = backdrop.material.uniforms;
    const S = stage.material.uniforms;
    U.cIn.value.lerpColors(a.i, b.i, t);
    U.cOut.value.lerpColors(a.o, b.o, t);
    renderer.setClearColor(U.cOut.value, 1);
    S.cG.value.lerpColors(a.g, b.g, t);
    S.cL.value.lerpColors(a.l, b.l, t);
    S.aG.value = a.ag + (b.ag - a.ag) * t;
    S.aL.value = AOU.htClimate.value ? 0 : a.al + (b.al - a.al) * t;
    S.aC.value = a.ac + (b.ac - a.ac) * t;
  }
  bg();
  const warmSun = new THREE.Color(0xff953b);
  const noonSun = new THREE.Color(0xfff5e1);
  const skyBlue = new THREE.Color(0xddeeff);
  const bounce = new THREE.Color(0xe2b594);
  function applyAmb() {
    lightedRealistic = realMaterials();
    AOU.htReal.value = lightedRealistic ? 1 : 0;
    // by day light walls stop short of white: their paint's unevenness and the corners' shade stay seen; the evening keeps
    // the lamps' full light
    exposure = lightedRealistic && !night ? REALISTIC_EXPOSURE : 1;
    const b = night ? NIGHT : lightedRealistic ? DAY_REALISTIC : DAY;
    const x = (f: typeof DAY, k: keyof typeof DAY): number => FOCUS[k] + (f[k] - FOCUS[k]) * amb;
    hemi.intensity = x(b, 'h');
    sun.intensity = x(b, 's');
    scene.environmentIntensity = x(b, 'e');
    const [sky, ground, sunC] = SKY[night ? 'night' : 'day'];
    hemi.color.setHex(sky);
    hemi.groundColor.setHex(ground);
    sun.color.setHex(windowSun() ? WINDOW_SUN_COLOR : sunC);
    if (skyLight) {
      const {brightness, direct, daylight} = skyLight;
      const full = lightedRealistic ? DAY_REALISTIC : DAY;
      exposure = lightedRealistic ? 1 + (REALISTIC_EXPOSURE - 1) * brightness : 1;
      hemi.intensity = x(NIGHT, 'h') + (full.h - NIGHT.h + 0.12) * brightness * amb;
      scene.environmentIntensity = x(NIGHT, 'e') + (full.e - NIGHT.e) * brightness * amb;
      sun.intensity = x(full, 's') * direct;
      hemi.color.setHex(SKY.night[0]).lerp(skyBlue, brightness);
      hemi.groundColor.setHex(SKY.night[1]).lerp(bounce, brightness);
      if (!night) sun.color.lerpColors(warmSun, noonSun, daylight);
    }
    placeSunForLight();
    bg();
    for (const d of devs) applyLevel(d);
    setWindowDaylight();
    inkSens();
  }
  function setNight(n: boolean, light?: SkyLight): void {
    skyLight = light;
    night = n;
    applyAmb();
    applyBelowGlow();
    redraw();
    // the open doors' paint: light at night, as the readings' in a dark room
    for (const o of opens.values()) paintContact(o);
  }
  // ---------- readings on walls (D-033) ----------
  // A label is “paint” on the wall, with no backing: a canvas with a transparent background on a plane 6 mm in front of the face. As in 3d_floor,
  // unlit (light from a neighboring room does not shine through), and the paint follows the wall: dark on a light finish, light on a dark one.
  // A room in the dark (night and its lamps are off, or the scene darkened for a selected lamp) gets light paint: otherwise it would vanish with the wall.
  // A label on an exterior wall hides together with it when the facade faces the camera.
  const sensGrp = new THREE.Group();
  scene.add(sensGrp);
  const labels = new Map<string, SensorLabel>();
  let plan2dNow: WallPlan | null = null;
  // The ceiling the lights were set under (setLights): a pendant's cord and canopy reach it.
  const LPX = 360;
  const LFONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
  const INK = {
    dark: {ink: '#2a322d', muted: 'rgba(42,50,45,.7)', lvl: ['#2a322d', '#b5690a', '#c0392b']},
    light: {ink: '#f4f2ec', muted: 'rgba(244,242,236,.78)', lvl: ['#f4f2ec', '#ffbf5a', '#ff7b68']},
  };
  const lumOf = (h: string): number => {
    const c = new THREE.Color(h);
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  };
  const inMP = (q: Point, mp: MultiPolygon): boolean =>
    mp.some(([o, ...hs]) => pointIn(q, o) && !hs.some(h => pointIn(q, h)));
  function paintLabel(o: SensorLabel): void {
    const d = o.data;
    const base = (o.sp || d).base || '#f0ece5';
    o.pb = base;
    // a plate of the sensor's own (PlanSensor.bg): the ink is read against it, not against the wall
    const plate = d.items.find(it => it.bg)?.bg;
    const P = plate
      ? lumOf(plate) < 0.5
        ? INK.light
        : INK.dark
      : o.dim || lumOf(base) < 0.25
        ? INK.light
        : INK.dark;
    const cv = o.cv;
    // a canvas always has a 2D context
    const g = cv.getContext('2d')!;
    cv.width = Math.round(d.size.w * LPX);
    cv.height = Math.round(d.size.h * LPX);
    g.clearRect(0, 0, cv.width, cv.height);
    if (plate) {
      g.globalAlpha = 0.85;
      g.fillStyle = plate;
      g.beginPath();
      g.roundRect(0, 0, cv.width, cv.height, cv.height * 0.16);
      g.fill();
      g.globalAlpha = 1;
    }
    g.textAlign = 'center';
    let x = LABEL.pad;
    d.items.forEach((it, i) => {
      const cx = (x + d.size.ws[i] / 2) * LPX;
      const k = it.k || 1;
      const ls = LABEL.ls * k;
      const vs = LABEL.vs * k;
      const top = (LABEL.pad + d.size.h - 2 * LABEL.pad - itemH(k)) * LPX;
      x += d.size.ws[i] + LABEL.gap;
      g.fillStyle = P.muted;
      g.font = `600 ${Math.round(ls * LPX)}px ${LFONT}`;
      if ('letterSpacing' in g) g.letterSpacing = Math.round(ls * LPX * 0.08) + 'px';
      g.fillText(it.label, cx, top + ls * LPX * 0.95);
      if ('letterSpacing' in g) g.letterSpacing = '0px';
      g.fillStyle = (it.lvl ? P.lvl[it.lvl] : it.c) || P.ink; // own color for normal values; alarming ones in yellow and red
      g.font = `600 ${Math.round(vs * LPX)}px ${LFONT}`;
      g.fillText(it.text, cx, top + (ls * 1.3 + vs * 0.9) * LPX);
    });
    o.tex.needsUpdate = true;
  }
  // The reading picked in the editor has a frame, as its badge on the plan has: the camera comes to a wall of several, and dark
  // digits on a wall in the dark are found by it. The light in the frame is faint: the reading's own look is what is chosen.
  const FRAME_GAP_METRES = 0.05;
  const FRAME_LINE_METRES = 0.012;
  const FRAME_CORNER_METRES = 0.06;
  let readingPicked: string | null = null;
  let readingFrame: THREE.Group | null = null;
  function roundedBox(halfWidth: number, halfHeight: number, radius: number): THREE.Shape {
    const shape = new THREE.Shape();
    shape.absarc(halfWidth - radius, halfHeight - radius, radius, 0, Math.PI / 2, false);
    shape.absarc(radius - halfWidth, halfHeight - radius, radius, Math.PI / 2, Math.PI, false);
    shape.absarc(radius - halfWidth, radius - halfHeight, radius, Math.PI, 1.5 * Math.PI, false);
    shape.absarc(halfWidth - radius, radius - halfHeight, radius, 1.5 * Math.PI, 2 * Math.PI, false);
    return shape;
  }
  function framePart(shape: THREE.Shape, color: number, opacity: number): THREE.Mesh {
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const part = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
    part.renderOrder = -1; // under the digits
    part.raycast = () => {};
    return part;
  }
  function dropFrame(): void {
    readingFrame?.removeFromParent();
    readingFrame?.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      part.geometry.dispose();
      part.material.dispose();
    });
    readingFrame = null;
  }
  /** The frame of the reading picked, on its label: it moves and hides with it. */
  function frameReading(label: SensorLabel | undefined): void {
    dropFrame();
    if (!label) return;
    const {x: width, y: height} = label.mesh.scale;
    const halfWidth = width / 2 + FRAME_GAP_METRES;
    const halfHeight = height / 2 + FRAME_GAP_METRES;
    const inside = roundedBox(halfWidth, halfHeight, FRAME_CORNER_METRES);
    const line = roundedBox(
      halfWidth + FRAME_LINE_METRES,
      halfHeight + FRAME_LINE_METRES,
      FRAME_CORNER_METRES + FRAME_LINE_METRES,
    );
    line.holes.push(new THREE.Path(inside.getPoints()));
    readingFrame = new THREE.Group();
    readingFrame.add(framePart(inside, 0xffffff, 0.16), framePart(line, 0x7c74ff, 1));
    readingFrame.scale.set(1 / width, 1 / height, 1); // the label's plane is one metre stretched to its size
    label.mesh.add(readingFrame);
  }
  function pickReading(id: string | null): void {
    readingPicked = id;
    frameReading(id === null ? undefined : labels.get(id));
  }
  // A label stays put (2026-11-07, the owner): on the wall for the home view or where it was placed; it does not move when the 3D view rotates.
  function placeLabel(o: SensorLabel, sp: SensorSpot): void {
    o.sp = sp;
    o.side = sideOfLabel(sp);
    const d = o.data;
    if (sp.base && sp.base !== o.pb) paintLabel(o);
    o.mesh.scale.set(sp.w, d.size.h * sp.scale, 1);
    o.mesh.position.set(sp.c[0] + sp.n[0] * 0.006, sp.y ?? LABEL.y, -(sp.c[1] + sp.n[1] * 0.006));
    o.mesh.rotation.set(0, Math.atan2(sp.n[0], -sp.n[1]), 0);
    if (sp.id === readingPicked) frameReading(o);
  }
  function sideOfLabel(d: {c: Point; n: Vector; y?: number}): FacadeSideId | null {
    if (!plan2dNow) return null;
    const q: Point = [d.c[0] - d.n[0] * 0.12, d.c[1] - d.n[1] * 0.12];
    const y = d.y ?? LABEL.y;
    for (const s of plan2dNow.sides) {
      const b = s.bands.find(b => b.bottom <= y && b.top > y);
      if (b && inMP(q, b.mp)) return s.id;
    }
    return null;
  }
  function roomDark(id: string): boolean {
    if (!night && amb > 0.5) return false;
    return !devs.some(
      d => d.room.id === id && d.on && d.solo > 0.5 && (amb > 0.5 || soloIds?.includes(d.L.id)),
    );
  }
  function inkSens(): void {
    for (const o of labels.values()) {
      const dk = roomDark(o.data.room);
      if (dk !== o.dim) {
        o.dim = dk;
        paintLabel(o);
      }
    }
  }
  // list: [{id (sensor), room, c, n (point on the wall face and normal into the room, plan), w (width), scale, size {w,h,ws}, items, base (wall color), own}]
  function setSensors(list: SensorSpot[]): void {
    const keep = new Set<string>();
    for (const d of list) {
      let o = labels.get(d.id);
      const key = JSON.stringify([d.items, d.size]);
      if (!o) {
        const cv = document.createElement('canvas');
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = aniso;
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
        );
        mesh.raycast = () => {};
        sensGrp.add(mesh);
        o = {cv, tex, mesh, dim: null, key: '', data: d};
        labels.set(d.id, o);
      }
      o.data = d;
      o.dim = roomDark(d.room);
      if (o.key !== key) {
        o.key = key;
        paintLabel(o);
      }
      placeLabel(o, d);
      keep.add(d.id);
    }
    for (const [id, o] of labels)
      if (!keep.has(id)) {
        if (id === readingPicked) dropFrame();
        sensGrp.remove(o.mesh);
        o.mesh.geometry.dispose();
        o.mesh.material.dispose();
        o.tex.dispose();
        labels.delete(id);
      }
  }
  function setTheme(d: boolean): void {
    dark = d;
    bg();
    paintGroundLabels();
  }
  function select(id: string | null | undefined): void {
    selectedFloor = id ?? null;
    glowFloors();
  }
  function setPresence(rooms: string[], heated: string[] = []): void {
    heatedRooms = new Set(heated);
    presentRooms = new Set(rooms);
    glowFloors();
  }
  // A floor's glow: blue for the room selected in the editor, amber for heating, violet for presence.
  // Steady: an open door that glowed and breathed took the eye (setContacts).
  const SELECTED_GLOW = {color: 0x2f6fd0, intensity: 0.35};
  const PRESENCE_GLOW = {color: 0x8a6cff, intensity: 0.06};
  function glowFloors(): void {
    for (const [room, floor] of floors) {
      let glow: {color: number; intensity: number} | null = null;
      if (room === selectedFloor) glow = SELECTED_GLOW;
      else if (heatedRooms.has(room)) glow = {color: 0xff761d, intensity: 0.25};
      else if (presentRooms.has(room)) glow = PRESENCE_GLOW;
      floor.traverse(part => {
        if (!isMesh(part)) return;
        // floors and their pieces have standard materials
        const material = part.material as THREE.MeshStandardMaterial;
        if (glow) material.emissive.setHex(glow.color);
        material.emissiveIntensity = glow && !layerLights ? glow.intensity : 0;
      });
    }
  }
  // Home view (D-035): where the apartment opens and where “Home” leads. Until the user saves their own, the old
  // angle (32° around, 58° tilt), whole model. Their own is {t (look-at target), theta, phi, fit (frame size)}, stored in the plan.
  const HOME0 = {theta: DEG0(32), phi: DEG0(58)};
  let home = HOME0;
  const climateAngle = {theta: DEG0(13), phi: DEG0(31)};
  const overviewAngle = (): typeof HOME0 => (AOU.htClimate.value && !saved ? climateAngle : home);
  let saved: HomeView | null = null;
  const r3 = (v: number): number => +v.toFixed(3);
  function getView(): HomeView {
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    return {
      // the target's three coordinates, rounded
      t: controls.target.toArray().map(r3) as Vec3,
      theta: +s.theta.toFixed(4),
      phi: +s.phi.toFixed(4),
      fit: (camera.userData.fit || [8, 5]).map((v: number) => r3(v / camera.zoom)),
    };
  }
  /**
   * The view as the whole canvas shows it: its middle as the target and its full size as the frame. A panel floating over the
   * view moves the target into the free part (resize), so getView's target is off the canvas's middle; a pin's camera is this
   * one, and a picture taken from it without the panel is what the owner saw (home-mwm9z57w: the review's panel on the right,
   * and the service's picture of the pin was half empty floor).
   */
  function getFrameView(): HomeView {
    return {...getView(), ...canvasFrame(camera, controls.target)};
  }
  function applyView(v: HomeView): void {
    controls.target.fromArray(v.t);
    camera.position.setFromSphericalCoords(24, v.phi, v.theta).add(controls.target);
    camera.lookAt(controls.target);
    camera.userData.fit = [...v.fit];
    resize();
  }
  function setHome(v: HomeView | null | undefined): void {
    saved = v?.t && v.fit ? v : null;
    home = saved ? {theta: saved.theta, phi: saved.phi} : HOME0;
  }
  // The home view saved, where it is the one to show: it is one floor's from inside. The whole home, the home from outside and the
  // Sky island round it are fitted whole; a floor entered on the island has its own.
  const savedHere = (): HomeView | null =>
    wholeBelow || outsideView || (landscape && !landscapeInterior) ? null : saved;
  // “Home”: smoothly to the saved view; with none, to the old angle with the whole model
  function goHome(): void {
    closeUp = null;
    const own = savedHere();
    if (!own) {
      focus(null);
      return;
    }
    startFlight(own);
    framed = true;
    setMoved(false);
  }
  // rotated or zoomed by hand: report it (the 3D window shows “Save view”)
  let onMoved: ((moved: boolean) => void) | null = null;
  const setMoved = (m: boolean): void => {
    if (userMoved === m) return;
    userMoved = m;
    onMoved?.(m);
  };
  const handledListeners: (() => void)[] = [];
  const movedByHand = (): void => {
    if (closeUp) closeUp.touched = true;
    setMoved(true);
    for (const listener of handledListeners) listener();
  };
  // Fit the model by its on-screen silhouette: frame corners are converted to camera space, center and scale come from them.
  let lastBox: THREE.Box3 | null = null;
  function frame(box: THREE.Box3): void {
    lastBox = box.clone();
    const alreadyOnIsland = !!landscapeView;
    fitLandscape(box);
    if (landscapeView) {
      if (landscapeInterior) goHome();
      else if (alreadyOnIsland) flyTo(landscapeView);
      else applyView(landscapeView);
      return;
    }
    const c = box.getCenter(new THREE.Vector3());
    c.y = 0.8;
    const {phi: tilt, theta: spin} = overviewAngle();
    controls.target.copy(c);
    camera.position
      .set(Math.sin(tilt) * Math.sin(spin), Math.cos(tilt), Math.sin(tilt) * Math.cos(spin))
      .multiplyScalar(24)
      .add(c);
    camera.lookAt(c);
    camera.updateMatrixWorld();
    const inv = camera.matrixWorldInverse;
    const pts = [];
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z).applyMatrix4(inv));
    const xs = pts.map(p => p.x);
    const ys = pts.map(p => p.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    // move the target to the center of the silhouette
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const shift = right.multiplyScalar((x0 + x1) / 2).add(up.multiplyScalar((y0 + y1) / 2));
    controls.target.add(shift);
    camera.position.add(shift);
    camera.userData.fit = [(x1 - x0) / 2, (y1 - y0) / 2];
    resize();
  }
  // Show an area (outline in plan meters) centered, with neighbors around it (frame = area ×2.2, i.e. it takes
  // about 45% of the window, but not further out than the whole model). The angle is chosen by counting: 8 sides × 2 tilts, for each, what share
  // of the area's floor is visible rather than hidden by walls (rays from floor points to the camera; a facade hidden at this angle does not block).
  // The best is where more is visible; turning away from the default view and a higher tilt are penalized slightly so the model does not spin needlessly.
  // Without an outline, the whole model, as at the start. Smooth; touching the view aborts the flight.
  let tween: Tween | null = null;
  const ray = new THREE.Raycaster();
  const DEG = THREE.MathUtils.degToRad;
  const FLY = (turn: number): number => 700 + Math.abs(turn) * 100;
  // Fly to a saved view (getView): “Back” from a room in Preview returns the previous frame.
  function flyTo(v?: HomeView | null, way?: FlightWay): void {
    if (!v) return goHome();
    closeUp = null;
    startFlight(v, way);
    if (way) setMoved(true);
  }
  function startFlight(v: HomeView, {turn, pace}: FlightWay = {}): void {
    const s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const f0 = (camera.userData.fit || v.fit).map((x: number) => x / camera.zoom);
    const dt = flightTurn(v.theta - s0.theta, turn);
    tween = {
      t0: performance.now(),
      // a flight of no time still takes its one step
      dur: Math.max(1, FLY(dt) * (pace ? PACE_TIMES[pace] : 1)),
      turn: dt,
      from: {t: controls.target.clone(), theta: s0.theta, phi: s0.phi, r: s0.radius, fit: f0},
      to: {t: new THREE.Vector3().fromArray(v.t), theta: s0.theta + dt, phi: v.phi, r: 24, fit: [...v.fit]},
    };
  }
  // A room in Preview (as in 3d_floor/viewer.js): the selected one is outlined on the floor; the one hovered from the panel glows
  // (room-glow.ts): the light rises from the floor over 1/6 s; a flash on chip click is three waves over 1.5 s.
  let roomsNow: Room[] = [];
  let outline: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial> | null = null;
  let outlineId: string | null = null;
  let glowPulse: number | null = null;
  const glows = new Map<string, {glow: ReturnType<typeof createRoomGlow>; amount: number; target: number}>();
  const centerOf = (P: Outline): Point => {
    const xs = P.map(q => q[0]);
    const ys = P.map(q => q[1]);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  };
  function dropRoomFx(): void {
    if (outline) {
      scene.remove(outline);
      outline.geometry.dispose();
      outline = null;
    }
    for (const g of glows.values()) {
      g.glow.group.removeFromParent();
      g.glow.group.traverse(o => {
        if (isMesh(o)) {
          o.geometry.dispose();
          // the glow's meshes have one material each
          (o.material as THREE.Material).dispose();
        }
      });
    }
    glows.clear();
    if (outlineId) setOutline(outlineId);
  }
  function setOutline(id: string | null | undefined): void {
    outlineId = id || null;
    if (outline) {
      scene.remove(outline);
      outline.geometry.dispose();
      outline = null;
    }
    const r = id && roomsNow.find(x => x.id === id);
    if (!r) return;
    outline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(r.polygon.map(([x, y]) => new THREE.Vector3(x, 0.048, -y))),
      new THREE.LineBasicMaterial({color: 0x5f8b78, transparent: true, opacity: 0.8}),
    );
    scene.add(outline);
  }
  // A room of the whole home (D-145) comes as "floor|room": one of a floor drawn under the shown one glows in that floor's
  // group (at its height, or aside), one of the shown floor as the floor's own rooms do.
  function glowRoom(id: string): {room: Room; parent: THREE.Object3D; covered: boolean} | null {
    const bar = id.indexOf('|');
    const storey = bar < 0 ? null : wholeFloors.get(id.slice(0, bar));
    const roomId = bar < 0 ? id : id.slice(bar + 1);
    const room = (storey ? storey.rooms : roomsNow).find(each => each.id === roomId);
    if (!room || room.solid) return null;
    return {room, parent: storey ? storey.group : scene, covered: !!storey?.covered};
  }
  function setGlow(ids: string[] = [], {pulse = false} = {}): void {
    const want = new Set(ids);
    for (const id of want)
      if (!glows.has(id)) {
        const found = glowRoom(id);
        if (!found) continue;
        const {room, parent, covered} = found;
        const glow = createRoomGlow({id: room.id, polygon: room.polygon, center: centerOf(room.polygon)});
        glow.group.traverse(part => {
          if (!isMesh(part)) return;
          // The translucent curtain at the room edge must let taps reach the appliances inside.
          part.raycast = () => {};
          // A room under the shown floor needs its glow to show through the floors above.
          if (!covered) return;
          (part.material as THREE.Material).depthTest = false;
          part.renderOrder = 10;
        });
        parent.add(glow.group);
        glows.set(id, {glow, amount: 0, target: 0});
      }
    for (const [id, g] of glows) g.target = want.has(id) ? 1 : 0;
    glowPulse = pulse && want.size ? performance.now() : null;
  }
  // The glow only adds light: at its full strength, as made for the evening, it burnt a room's floor to white by day.
  const GLOW_BY_DAY = 0.4;
  const glowForTheHour = (): number => 1 + (GLOW_BY_DAY - 1) * dayBrightness();
  let glowT = performance.now();
  function stepGlow(): boolean {
    const now = performance.now();
    const dt = Math.min(0.1, (now - glowT) / 1000);
    glowT = now;
    const pulse = glowPulse != null && now - glowPulse < 1500 ? (now - glowPulse) / 1500 : null;
    if (pulse === null) glowPulse = null;
    let moving = pulse !== null;
    for (const g of glows.values()) {
      const d = g.target - g.amount;
      if (Math.abs(d) > 0.001) {
        g.amount += Math.sign(d) * Math.min(Math.abs(d), reducedMotion() ? 1 : dt * 6);
        moving = true;
      } else if (g.amount !== g.target) {
        g.amount = g.target;
        moving = true;
      } else if (pulse === null) continue;
      const flash = pulse === null ? 1 : 1 + 1.1 * Math.abs(Math.sin(pulse * Math.PI * 3)) * (1 - pulse);
      g.glow.set(g.amount, flash * glowForTheHour());
    }
    return moving;
  }
  // A room's readings need a wall its view sees, free of tall furniture and openings; seen from a side where every such wall is
  // near and cut low, none shows (the owner's ask, 2026-12-11: every sensor seen in every room; family-house's hall, Leo's
  // room, its guest WC). Of the angles that show the floor about as well, one that shows the readings wins.
  const READINGS_SEEN = 0.5;
  // The one reading picked has to be seen, the straighter the better, however little of the floor is seen with it.
  const PICKED_READING_SEEN = 3;
  function bestView(poly: Outline, readings?: RoomReadingsAt, picked?: RoomLook['reading']): ViewAngle {
    // the share of the room's labels a view sees: facing it, and no wall between them and the camera (a label in a corner of a
    // narrow hall hides behind the side wall of a view a little from the side: family-house's hall)
    const readingsSeen = (toCamera: Vector, d: THREE.Vector3, objs: THREE.Object3D[]): number => {
      const spots = picked ? [picked] : (readings?.(toCamera) ?? []);
      if (!spots.length) return 0;
      const seen = spots.filter(spot => {
        if (facing(spot, toCamera) <= WELL_SEEN) return false;
        const at = new THREE.Vector3(
          spot.c[0] + spot.n[0] * 0.03,
          spot.y ?? LABEL.y,
          -(spot.c[1] + spot.n[1] * 0.03),
        );
        ray.set(at, d);
        return !ray.intersectObjects(objs, false).length;
      });
      return seen.length / spots.length;
    };
    const xs = poly.map(q => q[0]);
    const ys = poly.map(q => q[1]);
    const x0 = Math.min(...xs) + 0.15;
    const x1 = Math.max(...xs) - 0.15;
    const y0 = Math.min(...ys) + 0.15;
    const y1 = Math.max(...ys) - 0.15;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 6; j++) {
        const q: Point = [x0 + ((x1 - x0) * (i + 0.5)) / 6, y0 + ((y1 - y0) * (j + 0.5)) / 6];
        if (pointIn(q, poly)) pts.push(new THREE.Vector3(q[0], 0.05, -q[1]));
      }
    if (!pts.length) return {theta: DEG(32), phi: DEG(58)};
    // focus calls it only when there is a model
    model!.updateMatrixWorld(true);
    ray.near = 0.02;
    ray.far = 40;
    let best: Required<ViewAngle> | null = null;
    for (const tilt of [58, 40])
      for (let i = 0; i < 8; i++) {
        const theta = DEG(32 + 45 * i);
        const phi = DEG(tilt);
        const d = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
        const view = new THREE.Vector3(-d.x, 0, -d.z).normalize();
        const objs = [
          ...occluders,
          ...sides.filter(x => x.out.dot(view) > -0.25).flatMap(x => x.grp.children),
        ];
        let vis = 0;
        for (const p of pts) {
          ray.set(p, d);
          if (!ray.intersectObjects(objs, false).length) vis++;
        }
        const toCamera: Vector = [Math.sin(theta), -Math.cos(theta)];
        const seen = readingsSeen(toCamera, d, objs);
        const seenWorth = picked ? PICKED_READING_SEEN * facing(picked, toCamera) : READINGS_SEEN;
        const score =
          vis / pts.length - 0.04 * Math.min(i, 8 - i) - (tilt !== 58 ? 0.05 : 0) + seenWorth * seen;
        if (!best || score > best.score + 1e-9) best = {theta, phi, score, vis: vis / pts.length};
      }
    // all 16 angles were scored, the first one sets it
    return best!;
  }
  function roomBox(poly: Outline): THREE.Box3 {
    const box = new THREE.Box3();
    for (const [x, y] of poly) {
      box.expandByPoint(new THREE.Vector3(x, 0, -y));
      box.expandByPoint(new THREE.Vector3(x, plan2dNow?.height ?? WALL.height, -y));
    }
    return box;
  }
  /** The view of a box in the middle of the canvas, pad times its size, but no further out than the whole model. */
  function aimedAt(
    box: THREE.Box3,
    {theta, phi}: ViewAngle,
    {pad = 1, height}: {pad?: number; height: number},
  ): HomeView {
    const target = box.getCenter(new THREE.Vector3());
    target.y = height;
    const cam = camera.clone();
    cam.position.setFromSphericalCoords(24, phi, theta).add(target);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    const silhouette = (b: THREE.Box3): [number, number, number, number] => {
      const pts = [];
      for (const x of [b.min.x, b.max.x])
        for (const y of [b.min.y, b.max.y])
          for (const z of [b.min.z, b.max.z])
            pts.push(new THREE.Vector3(x, y, z).applyMatrix4(cam.matrixWorldInverse));
      const xs = pts.map(p => p.x);
      const ys = pts.map(p => p.y);
      return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    };
    const [x0, x1, y0, y1] = silhouette(box);
    const [w0, w1, v0, v1] = silhouette(modelBox(model!)); // called only when there is a model
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    target.add(right.multiplyScalar((x0 + x1) / 2).add(up.multiplyScalar((y0 + y1) / 2)));
    const fit: HomeView['fit'] = [
      Math.min(((x1 - x0) / 2) * pad, (w1 - w0) / 2),
      Math.min(((y1 - y0) / 2) * pad, (v1 - v0) / 2),
    ];
    return {t: target.toArray(), theta, phi, fit};
  }
  // pad is the margin around the room: 2.2 in the editor (neighbors visible), 1.25 in Preview, tight, as in the 3d_floor card
  function focus(
    poly: Outline | null | undefined,
    {pad = 2.2, readings, bounds}: {pad?: number; readings?: RoomReadingsAt; bounds?: [number, number]} = {},
  ): ViewAngle | undefined {
    if (!model) return;
    closeUp = null;
    const whole = modelBox(model);
    if (!poly?.length && landscape && !landscapeInterior) {
      fitLandscape(whole);
      if (landscapeView) {
        flyTo(landscapeView);
        setMoved(false);
        return {theta: landscapeView.theta, phi: landscapeView.phi, score: 1};
      }
    }
    const box = poly?.length ? roomBox(poly) : whole;
    // A detached building can end several storeys below the exterior view's origin.
    if (bounds) [box.min.y, box.max.y] = bounds;
    const view: ViewAngle = bounds
      ? {theta: viewAimedAt().theta, phi: 0.98, score: 1}
      : poly?.length
        ? bestView(poly, readings)
        : landscapeInterior && landscapeView
          ? {theta: floorsApart ? 0.1 : landscapeView.theta, phi: 0.68, score: 1}
          : {...overviewAngle(), score: 1};
    const height = bounds ? (bounds[0] + bounds[1]) / 2 : 0.6;
    startFlight(aimedAt(box, view, poly ? {pad, height} : {height: 0.8}));
    if (poly)
      setMoved(true); // own view: rebuilding the walls will not reset it
    else {
      framed = true;
      setMoved(false);
    }
    return view;
  }
  // The door or the window selected on the plan, close (the owner, 2026-12-22: a click on a door shows that place in the 3D
  // window). The view there was before the first one comes back when none is selected.
  let openingsNow: PlacedOpening[] = [];
  const heightsOf = ({kind, bottom, top}: PlacedOpening): {bottom: number; top: number} => ({
    bottom: bottom ?? OPENING[kind].bottom,
    top: top ?? OPENING[kind].top,
  });
  const middleOf = ({a, b}: PlacedOpening): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const flightTo = (): HomeView | null =>
    tween && {
      t: tween.to.t.toArray() as Vec3,
      theta: tween.to.theta,
      phi: tween.to.phi,
      fit: [tween.to.fit[0], tween.to.fit[1]],
    };
  /** Where the camera is, or where it is flying to. */
  const viewAimedAt = (): HomeView => flightTo() ?? getView();
  /** What is left of a turn by hand stops: it would carry on a view put back. */
  function stopInertia(): void {
    const {enableDamping} = controls;
    // with no damping the controls use up the rest of the turn at once
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = enableDamping;
  }
  function keepView(): () => void {
    const view = viewAimedAt();
    const wasMoved = userMoved;
    // the close look a step of the editor took by itself is one again: the way back from it is kept
    const wasClose = closeUp && {...closeUp};
    return () => {
      tween = null;
      closeUp = wasClose;
      stopInertia();
      applyView(view);
      setMoved(wasMoved);
    };
  }
  function comeClose(at: Point, view: HomeView, opening?: string): void {
    const back = closeUp?.back ?? viewAimedAt();
    const backMoved = closeUp?.backMoved ?? userMoved;
    closeUp = {opening, at, view, back, backMoved, touched: false};
    startFlight(view);
  }
  function lookAtOpening(id: string | null): boolean {
    if (id === null) {
      leaveCloseUp();
      return true;
    }
    const door = openingsNow.find(opening => opening.id === id);
    // from outside, the walls and the roof are whole: there is no door to come close to
    if (!door || !model || outsideView) return false;
    comeClose(middleOf(door), doorView(door), door.id);
    return true;
  }
  // A room being furnished fills the view with a little of what is round it. A reading picked is looked at close, with the
  // wall it is on: in a large room seen whole it is a few pixels.
  const ROOM_MARGIN = 1.1;
  const READING_AROUND_METRES = 1.3;
  function lookAtRoom({outline, reading}: RoomLook): boolean {
    if (!model || outsideView) return false;
    const angle = bestView(outline, undefined, reading);
    if (!reading) {
      comeClose(centerOf(outline), aimedAt(roomBox(outline), angle, {pad: ROOM_MARGIN, height: 0.6}));
      return true;
    }
    const [x, y] = reading.c;
    const height = reading.y ?? LABEL.y;
    const middle = new THREE.Vector3(x, height, -y);
    const box = new THREE.Box3(middle.clone(), middle).expandByScalar(READING_AROUND_METRES);
    comeClose(reading.c, aimedAt(box, angle, {height}));
    return true;
  }
  const isClose = (): boolean => !!closeUp;
  const ownView = (): HomeView => (closeUp && !closeUp.touched ? closeUp.back : getView());
  function leaveCloseUp(): void {
    const last = closeUp;
    closeUp = null;
    if (!last || last.touched) return;
    if (!last.backMoved) return goHome();
    startFlight(last.back);
    setMoved(true);
  }
  // the camera keeps its angle and goes along with the door
  function followDoor(): void {
    const door = openingsNow.find(opening => opening.id === closeUp?.opening);
    if (!closeUp || closeUp.touched || !door) return;
    const [x, y] = middleOf(door);
    const [wasX, wasY] = closeUp.at;
    if (Math.hypot(x - wasX, y - wasY) < 0.01) return;
    const [targetX, targetY, targetZ] = closeUp.view.t;
    closeUp.at = [x, y];
    closeUp.view = {...closeUp.view, t: [targetX + x - wasX, targetY, targetZ - (y - wasY)]};
    startFlight(closeUp.view);
  }
  function doorView(door: PlacedOpening): HomeView {
    const outOfRoom = openingOut(roomsNow, door);
    const [x, y] = middleOf(door);
    const width = Math.hypot(door.b[0] - door.a[0], door.b[1] - door.a[1]);
    const {bottom, top} = heightsOf(door);
    const now = viewAimedAt().theta;
    const angle = bestDoorAngle(doorAngles(outOfRoom, now), each => doorSeen(door, outOfRoom, each));
    return {
      t: [x, (bottom + top) / 2 + DOOR_BELOW_MIDDLE, -y],
      theta: angle.theta,
      phi: angle.phi,
      fit: doorFrame(width, top - bottom, angle),
    };
  }
  // The share of a door seen from an angle: no wall, no tall furniture and no lamp between its face and the camera. From out of the
  // home its own facade is hidden, and the shut door with it: nothing of it is seen.
  const TALL_IN_THE_WAY = -0.5;
  const LEAST_SEEN = 0.01;
  function doorSeen(door: PlacedOpening, outOfRoom: Vector, {theta, phi, out}: DoorAngle): number {
    const toCamera = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    const view = new THREE.Vector3(-toCamera.x, 0, -toCamera.z).normalize();
    const facadeShown = (side: FacadeGroup): boolean => side.out.dot(view) > -0.25;
    const own = plan2dNow?.openingSide[openingsNow.indexOf(door)];
    if (own && sides.some(side => side.id === own && !facadeShown(side))) return 0;
    model!.updateMatrixWorld(true);
    const walls = [...occluders, ...sides.filter(facadeShown).flatMap(side => side.grp.children)];
    // tall furniture with its back to the camera is hidden too (syncVisibility)
    const turnedToCamera = ({rotation}: THREE.Object3D): boolean =>
      -(Math.sin(rotation.y) * view.x + Math.cos(rotation.y) * view.z) > TALL_IN_THE_WAY;
    const builtIn = new Set(itemsNow.filter(item => item.geo).map(item => item.id));
    const boxOf = (part: THREE.Object3D): THREE.Box3 => new THREE.Box3().setFromObject(part);
    // a window's own curtains and blinds hang at it from every side
    const hangings = new Set(itemsNow.filter(item => byId(item.model)?.soft).map(item => item.id));
    const isTall = ({userData}: THREE.Object3D): boolean => userData.tall && !hangings.has(userData.id);
    const inTheWay = [
      ...furn.children.filter(item => isTall(item) && turnedToCamera(item)).map(boxOf),
      // a built-in wardrobe stands along its walls: each of its parts is in the way by itself
      ...furn.children
        .filter(item => builtIn.has(item.userData.id))
        .flatMap(item => item.children)
        .map(boxOf),
      // a lamp under the ceiling hangs before the door
      ...fixtures.children.filter(fixture => fixture.visible).map(boxOf),
    ];
    const face = doorFace(door, outOfRoom, out) + 0.06;
    const [awayX, awayY] = out ? outOfRoom : [-outOfRoom[0], -outOfRoom[1]];
    const {bottom, top} = heightsOf(door);
    const hit = new THREE.Vector3();
    let seen = 0;
    let points = 0;
    ray.near = 0.02;
    ray.far = 40;
    for (const across of [0.15, 0.5, 0.85])
      for (const up of [0.1, 0.4, 0.7, 0.95]) {
        const x = door.a[0] + (door.b[0] - door.a[0]) * across + awayX * face;
        const y = door.a[1] + (door.b[1] - door.a[1]) * across + awayY * face;
        ray.set(new THREE.Vector3(x, bottom + (top - bottom) * up, -y), toCamera);
        points++;
        if (inTheWay.some(box => ray.ray.intersectBox(box, hit))) continue;
        if (!ray.intersectObjects(walls, false).length) seen++;
      }
    // behind things from every side: still better from where its wall is shown than from where it is hidden with its wall
    return Math.max(seen / points, LEAST_SEEN);
  }
  // Camera flight, as in the 3d_floor card (room-camera.js): smooth acceleration and deceleration (smootherstep); a long rotation
  // lifts the camera slightly above the apartment; duration 0.7 s + 0.1 s per radian of rotation.
  function stepTween(): boolean {
    if (!tween) return false;
    const now = performance.now();
    // A cold shader compilation must not consume the flight before its first few frames.
    if (landscape) {
      tween.t0 += Math.max(0, now - (tween.last ?? now) - 50);
      if (tween.last === undefined) tween.t0 = now;
      tween.last = now;
    }
    placeInFlight(tween, reducedMotion() ? 1 : Math.min(1, (now - tween.t0) / tween.dur));
    return true;
  }
  /** Puts the camera a share q (0–1) of a flight along; at 1 the flight is over. */
  function placeInFlight(flight: Tween, q: number): void {
    const e = q * q * q * (q * (q * 6 - 15) + 10);
    const {from: a, to: b} = flight;
    const L = (x: number, y: number): number => x + (y - x) * e;
    const lift = Math.sin(Math.PI * e) * Math.min(0.16, Math.abs(flight.turn || 0) * 0.07);
    controls.target.lerpVectors(a.t, b.t, e);
    camera.position
      .setFromSphericalCoords(L(a.r, b.r), Math.max(0.02, L(a.phi, b.phi) - lift), L(a.theta, b.theta))
      .add(controls.target);
    camera.lookAt(controls.target);
    camera.userData.fit = [L(a.fit[0], b.fit[0]), L(a.fit[1], b.fit[1])];
    // Only the frustum changes in flight. Resizing the WebGL drawing buffer
    // and invalidating every shadow on every camera step stalls slower GPUs.
    updateProjection(host.clientWidth || 1, host.clientHeight || 1);
    if (q >= 1) tween = null;
  }
  /** The view from above for the one from inside (inside-view.ts); settled: the end of the flight it is on, reached at once. */
  function viewAbove(settled: boolean): ViewFromAbove {
    if (settled && tween) placeInFlight(tween, 1);
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    return {
      target: controls.target.clone(),
      theta: from.theta,
      phi: from.phi,
      metresPerPixel: (camera.right - camera.left) / camera.zoom / (host.clientWidth || 1),
    };
  }
  controls.addEventListener('start', () => {
    tween = null;
  });
  // “How to rotate” demo (view-demo.ts): rotate the camera around the target by angle a; it does not count as rotated by hand.
  // While a smooth transition to the home view is running, no (false): the demo will not disrupt it.
  function spin(a: number): boolean {
    if (tween) return false;
    const o = camera.position.clone().sub(controls.target).applyAxisAngle(UP, a);
    camera.position.copy(controls.target).add(o);
    camera.lookAt(controls.target);
    controls.update();
    return true;
  }
  // Devices from HA (D-048). Air conditioner: airflow from under the body, forward and down, color by mode; when turned on it fades
  // in smoothly. list: [{id, f (its item on the plan), on, tone, fan}]
  const airGrp = new THREE.Group();
  scene.add(airGrp);
  const airs = new Map<string, Airflow>();
  function setClimate(list: ClimateSpot[]): void {
    const keep = new Set<string>();
    for (const c of list) {
      let a = airs.get(c.id);
      if (!a) {
        a = createAirflow();
        airs.set(c.id, a);
        airGrp.add(a.group);
      }
      keep.add(c.id);
      const f = c.f;
      const r = (f.rot * Math.PI) / 180;
      const fz = [Math.sin(r), -Math.cos(r)];
      const o = f.d / 2 + 0.03;
      a.group.position.set(f.x + fz[0] * o, zOf(f) + 0.02, -(f.y + fz[1] * o));
      a.group.rotation.y = Math.atan2(-fz[0], fz[1]);
      a.set(c);
    }
    for (const [id, a] of airs)
      if (!keep.has(id)) {
        airGrp.remove(a.group);
        a.dispose();
        airs.delete(id);
      }
  }
  // Switches (D-147). An appliance whose switch is in Home Assistant shows it by its own look (a kettle's ring, a TV's
  // screen: furniture3d.ts setPower); one with no such look yet, and a switch of nothing the catalog has (a pump: its spot on
  // the plan), stand as the switch's icon in a round chip over it: pale with a grey icon when off, green with a white icon
  // and a soft glow when on (the green an appliance glows in while on, power-looks.ts), faded when Home Assistant does not
  // answer. The same pixels at any zoom; hidden by what stands in front, as a lamp's glow is.
  const ICON_PX = 30;
  const ICON_LIFT_M = 0.18;
  const ICON_MARK_HEIGHT_M = 1.1;
  const iconTextures = new Map<string, THREE.CanvasTexture>();
  function switchIconTexture(power: SwitchPower): THREE.CanvasTexture {
    const key = power.icon + (power.on ? ':on' : ':off');
    const known = iconTextures.get(key);
    if (known) return known;
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d')!; // a canvas always has a 2D context
    const middle = size / 2;
    const radius = size * 0.3;
    if (power.on) {
      const glow = g.createRadialGradient(middle, middle, radius * 0.9, middle, middle, size / 2);
      glow.addColorStop(0, 'rgba(61,220,132,0.55)');
      glow.addColorStop(1, 'rgba(61,220,132,0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, size, size);
    }
    g.beginPath();
    g.arc(middle, middle, radius, 0, Math.PI * 2);
    // a little deeper than the glow, so its white icon reads on it
    g.fillStyle = power.on ? '#1faa5c' : 'rgba(246,246,243,0.94)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = power.on ? '#8ae8b4' : 'rgba(120,124,132,0.55)';
    g.stroke();
    const iconSize = radius * 1.15;
    g.save();
    g.translate(middle - iconSize / 2, middle - iconSize / 2);
    g.scale(iconSize / 24, iconSize / 24);
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = power.on ? '#ffffff' : '#5c6068';
    for (const d of switchIconPaths(power.icon)) g.stroke(new Path2D(d));
    g.restore();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    iconTextures.set(key, texture);
    return texture;
  }
  // A label on the humidifier's round tank. A hollow drop means it reports power alone.
  const MIN_TARGET_DIAMETER_PX = 19;
  function humidityTexture(view: HumidityView, symbolOnly: boolean, dark: boolean): THREE.CanvasTexture {
    const target = symbolOnly || view.target == null ? '' : Math.round(view.target) + '%';
    const key = 'tank:' + dark + ':' + view.action + ':' + target;
    const known = iconTextures.get(key);
    if (known) return known;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d')!;
    context.scale(4, 4);
    const offline = view.action === 'unavailable';
    const accent = !target || !dark ? (offline ? '#c55811' : '#006a51') : offline ? '#ffd298' : '#74f8b1';
    if (view.target != null && !symbolOnly) printHumidity(context, view.target);
    context.fillStyle = accent;
    context.strokeStyle = accent;
    context.lineCap = 'round';
    context.lineWidth = 2.6;
    const size = target ? 7 : 15;
    context.translate((32 - size) / 2, target ? 22.5 : 2);
    context.scale(size / 24, size / 24);
    if (view.action === 'idle') {
      context.fillRect(4, 3, 5, 18);
      context.fillRect(15, 3, 5, 18);
    } else {
      const symbol = view.action === 'drying' ? 'wind' : 'droplet';
      for (const path of switchIconPaths(symbol)) {
        const shape = new Path2D(path);
        if (view.action === 'humidifying') context.fill(shape);
        context.stroke(shape);
      }
      if (offline) context.stroke(new Path2D('M3 3L21 21'));
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    iconTextures.set(key, texture);
    return texture;
  }
  interface HumidityDisplay {
    full: THREE.CanvasTexture;
    symbol: THREE.CanvasTexture;
    diameter: number;
  }
  const towardsCamera = new THREE.Vector3();
  const localRotation = new THREE.Quaternion();
  function positionDisplay(icon: THREE.Mesh, cam: THREE.Camera): void {
    const parent = icon.parent!;
    if (cam instanceof THREE.OrthographicCamera) {
      parent.getWorldQuaternion(localRotation).invert();
      towardsCamera.setFromMatrixColumn(cam.matrixWorld, 2).applyQuaternion(localRotation);
    } else {
      cam.getWorldPosition(towardsCamera);
      parent.worldToLocal(towardsCamera).sub(icon.position).normalize();
    }
    // Only turn around the vertical axis. The ink stays on the surface even when looking down.
    icon.rotation.y = Math.atan2(towardsCamera.x, towardsCamera.z);
  }
  type ApplianceIcon = THREE.Sprite | THREE.Mesh<THREE.LatheGeometry, THREE.MeshBasicMaterial>;
  /** A screen pixel's size where the object is, metres; null: a camera of another kind. */
  function pixelSizeAt(object: THREE.Object3D, cam: THREE.Camera): number | null {
    const height = host.clientHeight || 1;
    if (cam instanceof THREE.OrthographicCamera) return (cam.top - cam.bottom) / cam.zoom / height;
    if (!(cam instanceof THREE.PerspectiveCamera)) return null;
    const distance = object.getWorldPosition(new THREE.Vector3()).distanceTo(cam.position);
    return (2 * distance * Math.tan((cam.fov * Math.PI) / 360)) / height;
  }
  function keepIconPixels(icon: ApplianceIcon, cam: THREE.Camera): void {
    const display = icon.userData.humidity as HumidityDisplay | undefined;
    if (display && isMesh(icon)) positionDisplay(icon, cam);
    const worldPerPixel = pixelSizeAt(icon, cam);
    if (worldPerPixel == null) return;
    if (display) {
      const diameterPx = display.diameter / worldPerPixel;
      const texture = diameterPx < MIN_TARGET_DIAMETER_PX ? display.symbol : display.full;
      icon.material.map = texture;
    } else icon.scale.setScalar((ICON_PX / 0.6) * worldPerPixel);
    icon.updateMatrixWorld();
  }
  function switchIcon(): THREE.Sprite {
    const icon = new THREE.Sprite(
      new THREE.SpriteMaterial({transparent: true, depthWrite: false, toneMapped: false}),
    );
    icon.raycast = () => {};
    icon.renderOrder = 6;
    icon.onBeforeRender = (_renderer, _scene, cam) => keepIconPixels(icon, cam);
    return icon;
  }
  function showSwitchIcon(icon: THREE.Sprite, power: SwitchPower): void {
    icon.material.map = switchIconTexture(power);
    icon.material.opacity = power.ok ? 1 : 0.45;
    icon.material.needsUpdate = true;
  }
  // an item a switch powers: its own look, or its switch's icon over it
  function showPower(o: THREE.Object3D, it: Item3d): void {
    let icon = o.userData.switchIcon as ApplianceIcon | undefined;
    o.userData.speed = it.power?.speed ?? 1;
    const humidity = it.power?.humidity;
    const ownLook = o.userData.setPower as PowerChange | undefined;
    const on = !!it.power?.on && !!it.power.ok;
    ownLook?.(on, it.power);
    const places = livePlacesOn(o);
    // a new reading is drawn over the still occlusion and casts no shadow; one nobody can read asks for no frame
    if (places?.takeChange()) dirty = Math.max(dirty, 1);
    if (it.power && (it.model === 'hood' || it.model === 'extractor')) {
      const motor: IntakeMotor = (o.userData.motor ??= new IntakeMotor());
      motor.set(on, it.power.speed, it.model === 'extractor' && it.power.ok && !reducedMotion());
    }
    o.userData.setLevel?.(it.power?.level ?? (it.power?.on ? 1 : 0));
    const curved = it.model === 'humidifier' && humidity && humidity.action !== 'off';
    const wantIcon = !!it.power && (!ownLook || curved);
    if (!wantIcon) {
      if (icon) {
        o.remove(icon);
        if (isMesh(icon)) icon.geometry.dispose();
        icon.material.dispose();
        delete o.userData.switchIcon;
      }
    } else {
      const diameter = Math.min(it.w, it.d);
      if (!icon) {
        if (curved) {
          const label = new THREE.Mesh(
            humidifierLabelGeometry(diameter, it.h),
            new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, toneMapped: false}),
          );
          label.renderOrder = 6;
          label.raycast = () => {};
          label.onBeforeRender = (_renderer, _scene, cam) => keepIconPixels(label, cam);
          icon = label;
        } else icon = switchIcon();
        o.userData.switchIcon = icon;
        o.add(icon);
      }
      if (curved) {
        const dark = it.color === 'graphite' || it.color === 'black';
        const display: HumidityDisplay = {
          full: humidityTexture(humidity, false, dark),
          symbol: humidityTexture(humidity, true, dark),
          diameter,
        };
        icon.userData.humidity = display;
        icon.position.set(0, zOf(it), 0);
      } else if (icon instanceof THREE.Sprite) {
        icon.position.set(0, zOf(it) + it.h + ICON_LIFT_M, 0);
        showSwitchIcon(icon, it.power!);
      }
    }
    const moving = it.power?.thermostat
      ? activeClimate(it.power.thermostat)
      : on &&
        (it.model === 'dehumidifier'
          ? humidity?.action === 'drying'
          : !humidity || humidity.action === 'humidifying');
    const runs = places
      ? places.isTurning()
      : o.userData.tickPower && (o.userData.waterMotion || moving || o.userData.motor?.coasting());
    if (runs) running.add(o);
    else running.delete(o);
  }
  // the appliances that move while on (a drum turning, steam rising): their frames go with the airflow's
  const running = new Set<THREE.Object3D>();
  const markGrp = new THREE.Group();
  scene.add(markGrp);
  const marks = new Map<string, THREE.Sprite>();
  function setSwitchMarks(list: SwitchMark[]): void {
    const keep = new Set<string>();
    for (const mark of list) {
      let icon = marks.get(mark.id);
      if (!icon) {
        icon = switchIcon();
        marks.set(mark.id, icon);
        markGrp.add(icon);
      }
      keep.add(mark.id);
      icon.position.set(mark.at[0], ICON_MARK_HEIGHT_M, -mark.at[1]);
      showSwitchIcon(icon, mark);
    }
    for (const [id, icon] of marks) {
      if (keep.has(id)) continue;
      markGrp.remove(icon);
      icon.material.dispose();
      marks.delete(id);
    }
  }
  // Contact sensor: an open door or window is written on its wall, above it, in the readings' own paint (D-033): a small caption
  // (“DOOR”, “WINDOW”) and “Open” in amber, as “TEMP. 23.1°” is (the owner: an open door is a small thing and must not take the
  // eye — the opening used to glow and breathe, then a round badge floated over it). On each face of the wall that is a room's,
  // hidden by what stands in front as paint is; a closed opening has nothing. On an exterior wall it hides with the facade.
  // list: [{id, a, b, bottom, top, n (normal into the room), open}]
  const doorGrp = new THREE.Group();
  scene.add(doorGrp);
  // per open opening: its label planes (one per room face of the wall), the canvas they share and what it was painted for
  type ContactLabel = {
    planes: THREE.Mesh[];
    tex: THREE.CanvasTexture;
    cv: HTMLCanvasElement;
    kind: 'door' | 'window';
    key: string;
  };
  const opens = new Map<string, ContactLabel>();
  // the label's lettering, metres: the caption as the readings' captions, the value smaller than a reading's
  const OPEN_CAPTION_M = LABEL.ls;
  const OPEN_VALUE_M = 0.12;
  const OPEN_ABOVE_M = 0.2;
  const OPEN_TOP_M = 2.42;
  const openText = (kind: 'door' | 'window'): {caption: string; value: string} => ({
    caption: t(kind === 'door' ? 'Door' : 'Window').toLocaleUpperCase(locale()),
    value: t('Open'),
  });
  function paintContact(o: ContactLabel): void {
    const P = night ? INK.light : INK.dark;
    const {caption, value} = openText(o.kind);
    const g = o.cv.getContext('2d') as CanvasRenderingContext2D;
    g.font = `600 ${Math.round(OPEN_VALUE_M * LPX)}px ${LFONT}`;
    const valueW = g.measureText(value).width;
    g.font = `600 ${Math.round(OPEN_CAPTION_M * LPX)}px ${LFONT}`;
    const captionW = g.measureText(caption).width * 1.1;
    const pad = LABEL.pad * LPX;
    o.cv.width = Math.ceil(Math.max(valueW, captionW) + 2 * pad);
    o.cv.height = Math.ceil((OPEN_CAPTION_M * 1.3 + OPEN_VALUE_M) * LPX + 2 * pad);
    g.clearRect(0, 0, o.cv.width, o.cv.height);
    g.textAlign = 'center';
    const cx = o.cv.width / 2;
    g.fillStyle = P.muted;
    g.font = `600 ${Math.round(OPEN_CAPTION_M * LPX)}px ${LFONT}`;
    if ('letterSpacing' in g) g.letterSpacing = Math.round(OPEN_CAPTION_M * LPX * 0.08) + 'px';
    g.fillText(caption, cx, pad + OPEN_CAPTION_M * LPX * 0.95);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.fillStyle = P.lvl[1];
    g.font = `600 ${Math.round(OPEN_VALUE_M * LPX)}px ${LFONT}`;
    g.fillText(value, cx, pad + (OPEN_CAPTION_M * 1.3 + OPEN_VALUE_M * 0.9) * LPX);
    o.tex.needsUpdate = true;
    for (const plane of o.planes) plane.scale.set(o.cv.width / LPX, o.cv.height / LPX, 1);
  }
  // How far the wall's face is from its middle line at c along dir, at height y (null: no wall there, or no room beyond it).
  function faceAt(c: Point, dir: Vector, y: number, walls: WallPlan | null = plan2dNow): number | null {
    if (!walls) return null;
    const bands = [...walls.interior, ...walls.sides.flatMap(side => side.bands)].filter(
      band => band.bottom <= y && band.top > y,
    );
    const inWall = (q: Point): boolean => bands.some(band => inMP(q, band.mp));
    for (let d = 0.01; d <= 0.5; d += 0.01) {
      const q: Point = [c[0] + dir[0] * d, c[1] + dir[1] * d];
      if (inWall(q)) continue;
      // past the face: a room's side only, not the street
      return inMP(q, walls.footprint) ? d : null;
    }
    return null;
  }
  function dropContact(o: ContactLabel): void {
    for (const plane of o.planes) {
      doorGrp.remove(plane);
      (plane.material as THREE.Material).dispose();
      plane.geometry.dispose();
    }
    o.tex.dispose();
  }
  function setContacts(list: ContactSpot[]): void {
    const keep = new Set<string>();
    for (const c of list) {
      if (!c.open) continue;
      keep.add(c.id);
      // An opening without heights (older files) makes the numbers below NaN, as it always did.
      const bottom = c.bottom as number;
      const top = c.top as number;
      const {kind} = c;
      const key = [c.a, c.b, c.bottom, c.top, kind].join();
      let o = opens.get(c.id);
      if (o && o.key !== key) {
        dropContact(o);
        opens.delete(c.id);
        o = undefined;
      }
      if (o) continue;
      const mid: Point = [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2];
      const y = Math.min(top + OPEN_ABOVE_M, OPEN_TOP_M);
      const cv = document.createElement('canvas');
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const planes: THREE.Mesh[] = [];
      for (const dir of [c.n, [-c.n[0], -c.n[1]] as Vector]) {
        const face = faceAt(mid, dir, y);
        if (face == null) continue;
        const plane = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({map: tex, transparent: true, depthWrite: false, toneMapped: false}),
        );
        plane.raycast = () => {};
        const at: Point = [mid[0] + dir[0] * (face + 0.006), mid[1] + dir[1] * (face + 0.006)];
        plane.position.set(at[0], y, -at[1]);
        plane.rotation.set(0, Math.atan2(dir[0], -dir[1]), 0);
        plane.userData.side = sideOfLabel({c: at, n: dir, y});
        doorGrp.add(plane);
        planes.push(plane);
      }
      // no wall face found (the walls are not built yet): tried again at the next call
      if (!planes.length) {
        tex.dispose();
        continue;
      }
      o = {planes, tex, cv, kind, key};
      paintContact(o);
      opens.set(c.id, o);
    }
    for (const [id, o] of opens)
      if (!keep.has(id)) {
        dropContact(o);
        opens.delete(id);
      }
  }
  // the face of the wall a door stands against is found above the opening, where the wall goes on
  const FACE_PROBE_ABOVE_M = 0.05;
  // How far the wall's face is from an opening's line, out of its room or into it; `walls`: its floor's, the shown one's if not given.
  function doorFace(
    opening: PlacedOpening,
    outOfRoom: Vector,
    out: boolean,
    walls: WallPlan | null = plan2dNow,
  ): number {
    const top = opening.top ?? OPENING.door.top;
    const into: Vector = out ? outOfRoom : [-outOfRoom[0], -outOfRoom[1]];
    const middle: Point = [(opening.a[0] + opening.b[0]) / 2, (opening.a[1] + opening.b[1]) / 2];
    // no wall above it (a door up to the ceiling): the wall's usual faces from the room's edge
    const usualFace = out ? WALL.outer - WALL.inner : WALL.inner;
    return faceAt(middle, into, top + FACE_PROBE_ABOVE_M, walls) ?? usualFace;
  }
  // the garage doors (D-148), as Home Assistant's openers and sensors say
  const garages = drivenGarageDoors((part, openingId) => {
    // from above a tap on the door picks the garage behind it, as a tap through a window does; from inside, the door
    const hits = part.raycast.bind(part);
    part.raycast = (ray, found) => {
      if (inside.drawn) hits(ray, found);
    };
    part.userData.opening = openingId;
  });
  function setGarageDoors(list: GarageDoorState[]): void {
    if (garages.setStates(list, reducedMotion())) redraw();
  }
  // The leaves of the doors with a door sensor on them (D-149) and the sashes of the windows with a window sensor (D-152), built
  // with the walls; the still pane of a glazed door or a window gives way to them.
  const leaves = doorLeaves();
  const sashes = windowSashes();
  const stillPanes = new Map<string, THREE.Object3D>();
  let sensedDoors: DoorLeafState[] = [];
  function setDoors(list: DoorLeafState[]): void {
    sensedDoors = list;
    showDoors(reducedMotion());
  }
  /**
   * The doors with a sensor as their sensors say. Seen from inside, or from the plot, a way out of the home with no sensor is
   * shut too: from above it is a doorway like any other, at eye level it would be a hole into the sky, and from outside a
   * house without its front door.
   */
  function showDoors(still: boolean): void {
    const ways = inside.drawn || outsideView ? waysOut(openingsNow, roomsNow, plan2dNow) : [];
    leaves.setStates([...sensedDoors, ...shutWaysOut(ways, sensedDoors)], still);
  }
  /** The ways out of the home that no sensor tells of, shut. */
  function shutWaysOut(ways: string[], sensed: DoorLeafState[]): DoorLeafState[] {
    return ways
      .filter(id => !sensed.some(door => door.opening === id))
      .map(id => ({opening: id, open: false}));
  }
  /** The doors out of the home on a floor: in an exterior wall, solid, with a room on one side only. */
  function waysOut(openings: PlacedOpening[], rooms: Room[], walls: WallPlan | null): string[] {
    const isWayOut = (opening: PlacedOpening, index: number): boolean => {
      if (opening.kind !== 'door' || opening.glass || opening.leaf === false || isGarageDoor(opening))
        return false;
      if (!walls?.openingSide[index]) return false;
      const [x, y] = middleOf(opening);
      const out = openingOut(rooms, opening);
      const beyond: Point = [x + out[0] * OVER_THRESHOLD_METRES, y + out[1] * OVER_THRESHOLD_METRES];
      return !rooms.some(room => pointIn(beyond, room.polygon));
    };
    return openings.filter(isWayOut).map(({id}) => id);
  }
  function setWindows(list: DoorLeafState[]): void {
    sashes.setStates(list, reducedMotion());
  }
  // Robot vacuums (D-125). HA tells what a robot is doing, not where it is: while it says “cleaning”, the robot on the model backs
  // off its dock and sweeps the rooms in lanes on a route of its own (vacuum-route.ts), around the furniture, and comes back;
  // “returning” or “docked” takes it home from wherever it is; “paused”, “idle” or an error leaves it where it stands, and
  // “cleaning” again carries on from there. A robot found cleaning when the model opens is put as far along its route as it would
  // have got since HA says it started. A home where the robot cannot leave its dock (no room in front of it), and reduced motion,
  // keep it on the dock.
  const ROVER_SPEED_M_S = 0.3;
  const ROVER_TURN_RAD_S = 2.4;
  // it turns on the spot before it drives on, unless the turn is this small
  const ROVER_TURN_FIRST_RAD = 0.05;
  // between one cleaning and the next (HA still says cleaning when the route is done): a rest on the dock
  const ROVER_REST_MS = 5000;
  // a plan being edited changes many times a second: the route is made again once it has been still this long
  const ROVER_REPLAN_MS = 400;
  const ROVER_LONGEST_FRAME_S = 0.1;
  type RoverMode = 'clean' | 'home' | 'still';
  interface Rover {
    id: string;
    dock: string;
    activity: string | null;
    mode: RoverMode;
    route: RouteStep[];
    step: number;
    p: Point;
    heading: number;
    /** On its dock: it is drawn where the dock is now, even while the dock is being dragged. */
    docked: boolean;
    /** Not before then (ms) does it set off on the next cleaning. */
    restUntil: number;
  }
  const rovers = new Map<string, Rover>();
  let itemsNow: Item3d[] = [];
  let lightsNow: PlanLight[] = [];
  // What the floor the robots drive on is made of changed: the walls (always a new plan), the furniture or the lamps, each told
  // by a key of what a robot bumps into. The maps are made again once the changes settle (ROVER_REPLAN_MS).
  const floorKeys = {walls: '', items: '', lights: ''};
  let wallsBuilt = 0;
  let floorVersion = 0;
  let floorChangedAt = 0;
  const roverMaps = new Map<string, {version: number; map: VacuumMap | null}>();
  function floorChanged(what: keyof typeof floorKeys, key: string): boolean {
    if (floorKeys[what] === key) return false;
    floorKeys[what] = key;
    floorVersion++;
    floorChangedAt = performance.now();
    return true;
  }
  // what of the furniture a robot bumps into: where each item stands and how big it is (not a curtain's opening)
  const itemsKey = (items: Item3d[]): string =>
    JSON.stringify(
      items.map(it => [it.id, it.model, it.x, it.y, it.w, it.d, it.rot, it.z, it.v, it.mx, it.geo?.key]),
    );
  const dockItem = (rover: Rover): Item3d | undefined => itemsNow.find(it => it.id === rover.dock);
  function mapOf(rover: Rover): VacuumMap | null {
    const kept = roverMaps.get(rover.dock);
    if (kept && kept.version === floorVersion) return kept.map;
    const dock = dockItem(rover);
    const map =
      dock && plan2dNow
        ? vacuumMap({rooms: roomsNow, furniture: itemsNow, lights: lightsNow}, plan2dNow, dock)
        : null;
    roverMaps.set(rover.dock, {version: floorVersion, map});
    return map;
  }
  // the robot's spot and heading on the model: inside its dock item, as the item stands now
  function showRover(rover: Rover): void {
    const dock = dockItem(rover);
    const part: THREE.Object3D | undefined = objs.get(rover.dock)?.userData.rover;
    if (!dock || !part) return;
    if (rover.docked) {
      const spot = dockSpot(dock);
      rover.p = spot.home;
      rover.heading = spot.heading;
    }
    const rot = ((dock.rot || 0) * Math.PI) / 180;
    const dx = rover.p[0] - dock.x;
    const dy = rover.p[1] - dock.y;
    part.position.x = dx * Math.cos(rot) + dy * Math.sin(rot);
    part.position.z = dx * Math.sin(rot) - dy * Math.cos(rot);
    part.rotation.y = rover.heading - rot;
    // over a rug, on top of it
    const rug = itemsNow.find(it => it.model === 'rug' && pointIn(rover.p, itemOutline(it).pts));
    part.position.y = rug ? zOf(rug) + rug.h : 0;
  }
  const modeOf = (activity: string | null): RoverMode =>
    activity === 'cleaning' ? 'clean' : activity === 'returning' || activity === 'docked' ? 'home' : 'still';
  // a route from where the robot is now, for what it is doing
  function routeRover(rover: Rover, map: VacuumMap): void {
    rover.step = 0;
    if (rover.mode === 'clean') rover.route = cleaningRoute(map, rover.docked ? map.home : rover.p);
    else if (rover.mode === 'home') rover.route = rover.docked ? [] : routeHome(map, rover.p);
    else rover.route = [];
  }
  function setVacuums(list: VacuumSpot[]): void {
    const keep = new Set<string>();
    for (const spot of list) {
      keep.add(spot.id);
      let rover = rovers.get(spot.id);
      const mode = modeOf(spot.activity);
      if (rover && rover.dock !== spot.f.id) {
        rovers.delete(spot.id);
        rover = undefined;
      }
      if (!rover) {
        const home = dockSpot(spot.f);
        rover = {
          id: spot.id,
          dock: spot.f.id,
          activity: spot.activity,
          mode,
          route: [],
          step: 0,
          p: home.home,
          heading: home.heading,
          docked: true,
          restUntil: 0,
        };
        rovers.set(spot.id, rover);
        const map = mode === 'clean' && !reducedMotion() ? mapOf(rover) : null;
        if (map) {
          // as far along as it has got since it started
          routeRover(rover, map);
          const startedMs = spot.since ?? Date.now();
          const length = routeLength(rover.route, map.home);
          const gone =
            length > 0 ? ((Math.max(0, Date.now() - startedMs) / 1000) * ROVER_SPEED_M_S) % length : 0;
          if (gone > 0) {
            const place = placeOnRoute(rover.route, map.home, map.homeHeading, gone);
            rover.step = place.step;
            rover.p = place.p;
            rover.heading = place.heading;
            rover.docked = false;
          }
        }
      } else if (rover.activity !== spot.activity) {
        rover.activity = spot.activity;
        const resuming = rover.mode === 'still' && mode === 'clean' && rover.step < rover.route.length;
        const wasCleaning = rover.mode === 'clean';
        rover.mode = mode;
        // paused, then cleaning again: on along the same route
        const map = mode === 'still' || resuming || reducedMotion() ? null : mapOf(rover);
        if (map && !(wasCleaning && mode === 'clean')) routeRover(rover, map);
        rover.restUntil = 0;
      }
      showRover(rover);
    }
    for (const id of [...rovers.keys()]) if (!keep.has(id)) rovers.delete(id);
    if ([...rovers.values()].some(rover => rover.mode !== 'still')) redraw();
  }
  let roversSteppedAt = performance.now();
  // one frame of every robot on its way; → whether any moved
  function stepRovers(): boolean {
    const now = performance.now();
    const dt = Math.min(ROVER_LONGEST_FRAME_S, (now - roversSteppedAt) / 1000);
    roversSteppedAt = now;
    let moved = false;
    for (const rover of rovers.values()) {
      if (rover.mode === 'still' || reducedMotion()) continue;
      // the plan changed under it: a new route from where it is, once the editing has settled
      const kept = roverMaps.get(rover.dock);
      if (kept && kept.version !== floorVersion && now - floorChangedAt > ROVER_REPLAN_MS) {
        const map = mapOf(rover);
        if (map) routeRover(rover, map);
      }
      if (rover.step >= rover.route.length) {
        // done: on the dock; still cleaning, it sets off again after a rest
        if (rover.mode !== 'clean') continue;
        if (!rover.restUntil) rover.restUntil = now + ROVER_REST_MS;
        if (now < rover.restUntil) continue;
        rover.restUntil = 0;
        const map = mapOf(rover);
        if (!map) continue;
        routeRover(rover, map);
      }
      const target = rover.route[rover.step];
      const dx = target.p[0] - rover.p[0];
      const dy = target.p[1] - rover.p[1];
      const left = Math.hypot(dx, dy);
      if (left > 1e-4) {
        const wanted = headingOf(rover.p, target.p, target.reverse);
        const turn = Math.atan2(Math.sin(wanted - rover.heading), Math.cos(wanted - rover.heading));
        const most = ROVER_TURN_RAD_S * dt;
        rover.heading += Math.max(-most, Math.min(most, turn));
        moved = true;
        rover.docked = false;
        if (Math.abs(turn) > ROVER_TURN_FIRST_RAD) {
          showRover(rover);
          continue;
        }
      }
      const travel = ROVER_SPEED_M_S * dt;
      if (travel >= left) {
        rover.p = target.p;
        rover.step++;
        // back on the dock
        if (rover.step >= rover.route.length && target.reverse) rover.docked = true;
      } else rover.p = [rover.p[0] + (dx / left) * travel, rover.p[1] + (dy / left) * travel];
      moved = true;
      showRover(rover);
    }
    return moved;
  }
  let lastT = performance.now();
  function tickDevices(): boolean {
    const now = performance.now();
    const elapsed = (now - lastT) / 1000;
    const dt = landscape ? Math.min(0.1, elapsed) : elapsed;
    lastT = now;
    let moving = false;
    for (const a of airs.values())
      if (a.group.visible) {
        a.tick(dt);
        // off the screen it goes on by itself, with no frames drawn for it (its last one, faded out, is drawn anywhere)
        if (!a.group.visible || isOnScreen(a.group)) moving = true;
      }
    if (!reducedMotion())
      for (const o of running) {
        const motor = o.userData.motor as IntakeMotor | undefined;
        const coasting = motor?.coasting();
        const step = motor ? motor.advance(dt) : dt * (o.userData.speed ?? 1);
        (o.userData.tickPower as (seconds: number) => void)(step);
        if (coasting && !motor?.coasting()) running.delete(o);
        moving = true;
      }
    return moving;
  } // airflow is an animation: frames while it lasts
  // A panel can float over the 3D view: the model fits into the free part and sits in its center (camera frame offset).
  let insetL = 0;
  let insetR = 0;
  let insetB = 0;
  let insetT = 0;
  /** From one corner of the home to the farthest one, metres: wherever in it the camera looks, all of it is within that. 0: no home. */
  let homeSpan = 0;
  /** What the panels leave of a view this large: never less than a part of it, however large they are. */
  function coveredParts(width: number, height: number): ViewFrame {
    // In portrait Preview the toolbar occupies the top of the small map above the panel.
    const top = Math.min(Math.max(insetT, landscape && insetB ? 116 : 0), height * 0.15);
    return {
      width,
      height,
      left: Math.min(insetL, width * 0.5),
      right: Math.min(insetR, width * 0.5),
      top,
      bottom: Math.min(insetB, height * (top ? 0.66 : 0.6)),
    };
  }
  /** Half the width of the view of a canvas of w × h pixels that fits this much, clear of the panels over it, metres. */
  function halfWidthToFit([halfWidth, halfHeight]: HomeView['fit'], w: number, h: number): number {
    const {left, right, top, bottom} = coveredParts(w, h);
    const free = (w - left - right) / w;
    const freeV = (h - bottom - top) / h;
    return Math.max((halfWidth * FRAME_MARGIN) / free, (halfHeight * FRAME_MARGIN * (w / h)) / freeV);
  }
  function updateProjection(w: number, h: number): void {
    const {left: L, right: R, top: T, bottom: B} = coveredParts(w, h);
    const hw = halfWidthToFit(camera.userData.fit || [8, 5], w, h);
    const hh = hw / (w / h);
    const off = ((L - R) * hw) / w;
    const offY = ((B - T) * hh) / h;
    Object.assign(camera, {left: -hw - off, right: hw - off, top: hh - offY, bottom: -hh - offY, zoom: 1});
    camera.updateProjectionMatrix();
    allowZoomOut(Math.min((hw * (w - L - R)) / w, (hh * (h - T - B)) / h));
  }
  // From a room, a door or a reading one zooms out until the whole home is seen (the owner, 2026-12-25: the limit was counted from
  // the view itself, so from a room the home never fitted). half: from the middle of the view's free part to its nearer edge, metres.
  function allowZoomOut(half: number): void {
    controls.minZoom = homeSpan ? Math.min(LEAST_ZOOM, half / homeSpan) : LEAST_ZOOM;
  }
  function resize(): void {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    updateProjection(w, h);
    fitSharpRatio(w, h);
    renderer.setSize(w, h);
    redraw();
    backdrop.material.uniforms.asp.value = w / h;
    // read mid-change (the panes swap twice in one go: leave Preview, then 3D large again) the size can be a passing one, and the observer
    // sees no change by the next frame: look once more then
    if (!sizeCheck)
      sizeCheck = requestAnimationFrame(() => {
        sizeCheck = 0;
        if ((host.clientWidth || 1) !== w || (host.clientHeight || 1) !== h) resize();
      });
  }
  let sizeCheck = 0;
  // The pixel ratio at rest for a canvas of w × h CSS pixels: the device's, or fewer pixels per CSS pixel for a canvas bigger
  // than the pixel budget (sharpRatioFor).
  function fitSharpRatio(w: number, h: number): void {
    const sharpRatio = sharpRatioFor(deviceRatio, w, h);
    if (sharpRatio === fullPixelRatio) return;
    fullPixelRatio = sharpRatio;
    resolution.setRatios(fullPixelRatio, Math.min(fullPixelRatio, MOVING_PIXEL_RATIO));
    setPixelRatio(fullPixelRatio);
  }
  // Panels cover L pixels on the left, R on the right and B at the bottom (the bottom one is Preview's on a narrow screen): the model fits into
  // the middle of the free part.
  const setInsets = (l: number, r = 0, b = 0, t = 0): void => {
    if (
      Math.abs(l - insetL) < 1 &&
      Math.abs(r - insetR) < 1 &&
      Math.abs(b - insetB) < 1 &&
      Math.abs(t - insetT) < 1
    )
      return;
    insetL = l;
    insetR = r;
    insetB = b;
    insetT = t;
    resize();
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(host);
  // pause() — the view is out of sight (the dashboard card scrolled away or another page): no frames until resume().
  // dispose() — gone for good (the card was removed): the GPU context and everything listening are let go
  let paused = false;
  let raf = 0;
  let gone = false;
  const pause = (): void => {
    paused = true;
    furnitureModels.clearIdle();
    landscape?.cache?.release();
    sceneryClock.pause();
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const resume = (): void => {
    if (!paused || gone) return;
    paused = false;
    redraw();
    if (!raf) raf = requestAnimationFrame(loop);
  };
  // Frames on demand: a still home is not redrawn. Drawn 60–120 times a second for nothing, the scene kept the GPU busy — the page
  // stuttered (the loading bar too), so did the whole computer, and a wall tablet with the HA card ran hot. A frame is drawn when the camera
  // has moved, something animates (a fly, damping, airflow, an open window breathing, a room glow, a lamp's shine, solo) or the view was
  // changed: every function the view returns marks it (below), its own timers and animations call redraw().
  const camWas = new Float64Array(12);
  let drawnAt = 0;
  // against the last drawn frame, with a tolerance: damping ends in endless tiny steps that change no pixel
  function camMoved(): boolean {
    const c = camera;
    const p = c.position;
    const q = c.quaternion;
    const v = [p.x, p.y, p.z, q.x, q.y, q.z, q.w, c.left, c.right, c.top, c.bottom, c.zoom];
    let ch = false;
    for (let i = 0; i < 12; i++)
      if (Math.abs(v[i] - camWas[i]) > (i > 2 && i < 7 ? 1e-6 : 1e-4)) {
        ch = true;
        break;
      }
    if (ch) camWas.set(v);
    return ch;
  }
  // shaders of the current scene compiled in parallel, off the page's thread (KHR_parallel_shader_compile): the first frame does not freeze the page
  const warm = (): Promise<unknown> =>
    renderer.compileAsync ? renderer.compileAsync(scene, camera) : Promise.resolve();
  const restored = (): void => {
    landscape?.cache?.release();
    movingLayer.release();
    redraw();
  };
  renderer.domElement.addEventListener('webglcontextrestored', restored);
  const dispose = (): void => {
    if (gone) return;
    gone = true;
    finishFrame();
    pause();
    sizes.disconnect();
    stopSurfaces();
    motion?.removeEventListener('change', onMotion);
    renderer.domElement.removeEventListener('webglcontextrestored', restored);
    movingLayer.dispose();
    highlight.dispose();
    releaseLowerModels();
    for (const object of objs.values()) removeItem(object);
    objs.clear();
    furnitureModels.clearIdle();
    for (const light of pool.SpotLight) if (isSpotLight(light)) light.shadow.dispose();
    lot?.dispose();
    plotGround?.dispose();
    plotBackground.dispose();
    inside.dispose();
    insideLight.dispose();
    for (const paint of facadePaint.values()) paint.dispose();
    slides.dispose();
    lensGlow.dispose();
    mirrors.forget();
    controls.dispose();
    for (const display of solarDisplays.values()) display.dispose();
    occlusion.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    renderer.forceContextLoss();
  };
  // A shadow caster shown or hidden for the view (a facade, a fixture on it, tall furniture with its back to the camera): the sun's
  // shadow map no longer matches and is drawn again.
  function showForView(object: THREE.Object3D, visible: boolean): void {
    if (object.visible === visible) return;
    object.visible = visible;
    shadows.markChanged();
  }
  // Whether the camera moved by more than half a pixel since the last frame: the long tail of damping, which moves it by far
  // less, counts as still, so the sharp frame comes when the view looks still.
  const cameraBefore = new THREE.Vector3();
  let zoomBefore = 1;
  function cameraVisiblyMoved(): boolean {
    if (inside.drawn) return eyeMoving;
    const worldPerPixel = (camera.right - camera.left) / camera.zoom / (host.clientWidth || 1);
    const shifted = camera.position.distanceTo(cameraBefore) > worldPerPixel / 2;
    const zoomed = Math.abs(camera.zoom / zoomBefore - 1) > 1e-3;
    cameraBefore.copy(camera.position);
    zoomBefore = camera.zoom;
    return shifted || zoomed;
  }
  // Lower the resolution while the camera moves on a GPU too slow for the full one, sharp again once it is still (D-115).
  // → true when the ratio changed (the frame has to be drawn).
  let drewLastLoop = false;
  let lastLoopAt = 0;
  let lastVisibleMoveAt = -Infinity;
  // Frames too slow for the picture while the user turns the view: the listeners are told (quality.ts Auto steps down).
  const slowFrames = new SlowFrameWatch();
  const slowListeners: Array<() => void> = [];
  function watchSlowFrames(moving: boolean, sinceDrawnMs: number | null): void {
    const byHand = grab || inside.drawn;
    if (!byHand || !moving || sinceDrawnMs === null || document.hidden) return;
    if (!slowFrames.add(sinceDrawnMs)) return;
    for (const listener of slowListeners) listener();
  }
  function fitPixelRatio(now: number): boolean {
    // the light inside being worked out takes of the frames what it needs: they say nothing of how fast the home is drawn
    const busy = inside.drawn && lightBusy;
    const sinceDrawnMs = drewLastLoop && !busy ? now - lastLoopAt : null;
    const moving = cameraVisiblyMoved();
    if (moving) lastVisibleMoveAt = now;
    watchSlowFrames(moving, sinceDrawnMs);
    const ratio = resolution.ratioFor(now, moving, sinceDrawnMs);
    if (ratio === renderer.getPixelRatio()) return false;
    setPixelRatio(ratio);
    return true;
  }
  const clipSpace = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
  const itemProjection = new THREE.Matrix4();
  const viewProjection = new THREE.Matrix4();
  const itemBounds = new THREE.Box3();
  // How an item is seen: how long its longer side is on the screen, pixels, and whether any of it is there. viewProjection is
  // the camera's now.
  function itemOnScreen(object: THREE.Group, item: Item3d): {pixels: number; isSeen: boolean} {
    // Measure the rotated casing, excluding the halo, steam and moving air.
    object.updateMatrix();
    itemProjection.multiplyMatrices(viewProjection, object.matrix);
    const base = zOf(item);
    itemBounds.min.set(-item.w / 2, base, -item.d / 2);
    itemBounds.max.set(item.w / 2, base + item.h, item.d / 2);
    itemBounds.applyMatrix4(itemProjection);
    const width = (itemBounds.max.x - itemBounds.min.x) * host.clientWidth;
    const height = (itemBounds.max.y - itemBounds.min.y) * host.clientHeight;
    return {
      pixels: Math.max(width, height) / 2,
      isSeen: object.visible && clipSpace.intersectsBox(itemBounds),
    };
  }
  /** Whether a thing is within the view, by its bounds. */
  function isOnScreen(object: THREE.Object3D): boolean {
    const bounds = new THREE.Box3().setFromObject(object);
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    return clipSpace.intersectsBox(bounds.applyMatrix4(viewProjection));
  }
  const pixelsPerMetreNow = (): number => (host.clientWidth * camera.zoom) / (camera.right - camera.left);
  function syncClimateDetail(): boolean {
    let changed = false;
    const viewSide = Math.min(host.clientWidth, host.clientHeight);
    for (const [object, detail] of climateDetails) {
      const {pixels, isSeen} = itemOnScreen(object, detail.item);
      const level = inside.drawn ? 'full' : climateLevel(pixels, isSeen, viewSide);
      if (detail.show(level, makeObject, showPower, running)) changed = true;
    }
    return changed;
  }
  // The user's own things draw of their readings what can be made out from here, and turn when they are looked at close, as
  // the catalog's appliances do.
  function syncLivePlaces(): void {
    if (inside.drawn) {
      // at eye level they are near: all of it is shown, and turns
      for (const object of liveThings.keys()) {
        const places = livePlacesOn(object);
        places?.see(null);
        if (places?.isTurning()) running.add(object);
        else running.delete(object);
      }
      return;
    }
    const viewSide = Math.min(host.clientWidth, host.clientHeight);
    // of the frame at rest, so that digits do not go and come as the view moves
    const pixelsPerMetre = pixelsPerMetreNow() * fullPixelRatio;
    for (const [object, item] of liveThings) {
      const places = livePlacesOn(object);
      if (!places) continue;
      const {pixels, isSeen} = itemOnScreen(object, item);
      places.see({
        toCamera: new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, object.matrix),
        pixelsPerMetre,
        isSeen,
        isClose: climateLevel(pixels, isSeen, viewSide) === 'full',
      });
      if (places.isTurning()) running.add(object);
      else running.delete(object);
    }
  }
  // The roof of a one-storey wing starts at the top of its walls, so near its eaves the slab over the wing, as thick as
  // between two floors, stuck out through the slope as a light strip. While the roof is shown the slab is a thin sheet.
  const WING_CEILING_UNDER_ROOF = 0.02 / STOREY_SLAB;
  function thinWingCeilings(): void {
    const thickness = homeRoof?.visible ? WING_CEILING_UNDER_ROOF : 1;
    for (const {mesh, bottom} of wingCeilings) {
      if (mesh.scale.y === thickness) continue;
      mesh.scale.y = thickness;
      mesh.position.y = bottom * (1 - thickness);
      shadows.markChanged();
    }
  }
  /** What is drawn apart from an exterior wall of the floor shown but goes with it: its lamps, readings and decorations. */
  function hangingOn(side: FacadeSideId): THREE.Object3D[] {
    const decoration = landscape?.facades?.[side];
    return [
      ...(decoration ? [decoration] : []),
      ...fixtures.children.filter(fitting => fitting.userData.side === side),
      ...[...labels.values()].filter(label => label.side === side).map(label => label.mesh),
      ...[...opens.values()].flatMap(open => open.planes.filter(plane => plane.userData.side === side)),
    ];
  }
  /** What hangs on a wall that stays is gone once it is cut this share of its height under its bottom: no sheet of it lingers. */
  const GONE_UNDER_SHARE = 0.35;
  /** This deep behind the back of a thing its wall is looked for, metres. */
  const WALL_BEHIND_METRES = 0.12;
  /**
   * How far down tall furniture goes, a part of `item` of the size `box` with its back turned to the camera by `turn`: to its
   * floor with the exterior wall behind it, a blind or a wall cabinet too; what hangs on an interior wall, which stays, only to
   * its own bottom.
   */
  function goesDownTo(box: THREE.Box3, turn: number, item: THREE.Object3D): number {
    const floor = item.getWorldPosition(new THREE.Vector3()).y;
    const storey = item.parent?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
    const into: Vector = [Math.sin(turn), -Math.cos(turn)];
    const size = box.getSize(new THREE.Vector3());
    const middle = box.getCenter(new THREE.Vector3()).sub(storey);
    const back = (Math.abs(into[0]) * size.x + Math.abs(into[1]) * size.z) / 2 + WALL_BEHIND_METRES;
    const behind: Point = [middle.x - into[0] * back, -middle.z - into[1] * back];
    const walls: WallPlan | null = item.userData.storeyWalls ?? plan2dNow;
    // at any height: a blind hangs before its window, where the wall is under it and over it only
    const isOnExterior = walls?.sides.some(side => side.bands.some(band => inMP(behind, band.mp)));
    return isOnExterior ? floor : Math.max(floor, box.min.y - GONE_UNDER_SHARE * size.y);
  }
  /** Whether an exterior wall is on its way into the floor. */
  const sideLeaves = (id: FacadeSideId): boolean =>
    sides.some(side => side.id === id && slides.isLeaving(side.grp));
  // Walls and tall furniture slide as the view turns; seen another way (from outside, from within) the home is as it is at once.
  let wholeBefore: boolean | null = null;
  function syncVisibility() {
    // from above, a wall and a tall thing with their back to the camera hide to show the room; from inside the home none does
    const eyeLevel = inside.drawn;
    const showAll = eyeLevel && inside.inHome;
    const whole = outsideView || showAll;
    const instant = !!AOU.htClimate.value || whole !== wholeBefore || reducedMotion();
    wholeBefore = whole;
    slides.startSync();
    const along = eyeLevel ? inside.camera.getWorldDirection(eyeAlong).setY(0).normalize() : dir;
    if (outline) outline.visible = !eyeLevel;
    for (const {glow} of glows.values()) glow.group.visible = !eyeLevel;
    for (const s of sides) {
      const share = slides.show(s.grp, !!AOU.htClimate.value || whole || s.out.dot(along) > -0.25, {
        instant,
        hanging: () => hangingOn(s.id),
      });
      const decoration = landscape?.facades?.[s.id];
      if (decoration) showForView(decoration, s.grp.visible);
      // the shade a wall lays in its corners goes with it
      AOU.htAoVis.value.setComponent(SIDE_AO[s.id], share);
    }
    for (const o of labels.values())
      o.mesh.visible = !o.side || sides.find(s => s.id === o.side)?.grp.visible !== false;
    for (const m of fixtures.children)
      if (m.userData.side && !m.userData.off)
        showForView(m, sides.find(s => s.id === m.userData.side)?.grp.visible !== false);
    const pixelsPerMetre = eyeLevel ? Infinity : pixelsPerMetreNow();
    let detailChanged = false;
    for (const group of [furn.children, lowerModels]) {
      for (const model of group)
        if (model.userData.shared && setDetail(model, pixelsPerMetre)) detailChanged = true;
    }
    // Tall furniture with its back to the camera hides like a facade: otherwise a wardrobe by an exterior wall blocks the room.
    const faces = (t: number): boolean => showAll || -(Math.sin(t) * along.x + Math.cos(t) * along.z) > -0.5;
    for (const items of [furn.children, belowItems])
      for (const o of items) {
        const {tall, lampTwin} = o.userData;
        const isTwin = eyeLevel && !!lampTwin;
        if (tall)
          slides.show(o, faces(o.rotation.y) && !isTwin, {
            instant: instant || isTwin,
            downTo: box => goesDownTo(box, o.rotation.y, o),
          });
        else if (lampTwin !== undefined) showForView(o, !isTwin);
        for (const q of o.userData.parts || [])
          slides.show(q, faces(q.userData.ry), {
            instant,
            downTo: box => goesDownTo(box, q.userData.ry, o),
          });
      }
    if (climateDetails.size || liveThings.size) {
      camera.updateMatrixWorld();
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (syncClimateDetail()) detailChanged = true;
      syncLivePlaces();
    }
    if (detailChanged) {
      shadows.markChanged();
      sceneVersion++;
    }
    for (const s of belowSides) slides.show(s.grp, whole || s.out.dot(along) > -0.25, {instant});
    thinWingCeilings();
    // an open door's label hides with its facade
    for (const o of opens.values())
      for (const plane of o.planes) {
        const sd = plane.userData.side;
        plane.visible = !sd || sides.find(s => s.id === sd)?.grp.visible !== false;
      }
  }
  // The home from inside it (inside-view.ts): its own camera, drawn in place of the view from above while it is on.
  const eyeAlong = new THREE.Vector3();
  let eyeMoving = false;
  const inside: InsideView = new InsideView({
    canvas: renderer.domElement,
    floor: () =>
      model && plan2dNow
        ? {
            walls: plan2dNow,
            rooms: roomsNow,
            items: itemsNow,
            lights: lightsNow,
            openings: openingsNow,
            below: stairsBelow,
          }
        : null,
    floorVersion: () => String(floorVersion),
    viewAbove,
    frame: () => coveredParts(host.clientWidth || 1, host.clientHeight || 1),
    light: () => ({
      daylight: daylightNow(),
      lampsOf: lampsLit,
      worked: insideLight.shown,
      roundEye: insideLight.lightAt(inside.eyeAt),
    }),
    reducedMotion,
    redraw,
    onSwitch: on => {
      controls.enabled = !on;
      showSurroundings();
      showDoors(true);
      // the roof over the rooms that keeps the sun out comes and goes with the view
      shadows.markChanged();
      if (!on) {
        lensGlow.forget();
        mirrors.forget();
      }
      redraw();
    },
  });
  scene.add(inside.group);
  /** The light outside: 0 at night, 1 by day; less while the scene is darkened for a lamp. */
  function daylightNow(): number {
    return (skyLight?.brightness ?? (night ? 0 : 1)) * amb;
  }
  // The light inside, worked out for the home as it is (inside-light.ts): what stands in its way, and where it comes from.
  const lampSizes: Record<LightForm, {clear: number; size: number}> = {
    ceiling: {clear: 0.14, size: 0.09},
    pendant: {clear: 0.24, size: 0.07},
    spots: {clear: 0.08, size: 0.035},
    wall: {clear: 0.2, size: 0.07},
    lamp: {clear: 0.36, size: 0.08},
    line: {clear: 0.1, size: 0.1},
    strip: {clear: 0.1, size: 0.1},
  };
  const insideLight: InsideLight = new InsideLight(renderer, scene, pmrem, AOU, {
    roomsVersion: () => String(wallsBuilt),
    thingsVersion: () => String(thingsVersion),
    rooms: () =>
      plan2dNow && {
        rooms: roomsNow
          .filter(room => !room.solid)
          .map(room => ({
            polygon: room.polygon,
            strips: floorStrips({rooms: roomsNow}, room),
            open: (room.rail ?? []).some(height => (height ?? 0) > 0),
          })),
        height: plan2dNow.height,
      },
    things: () => ({
      roots: [...(model ? [model] : []), furn, inside.level.group],
      skip: object => object === sunShell || object.userData.lampTwin === true,
      isWall: material => material === wallMat || material === facadeMat || material.userData.facade === true,
    }),
    lights: () => [
      ...Object.values(pool)
        .flat()
        .map(light => ({light, strength: light.intensity})),
      ...[...windowLights.values()]
        .flat()
        .map(light => ({light, strength: windowDaylight() * INSIDE_DAYLIGHT})),
    ],
    reaching: reachingLamps,
    outside: () => {
      const daylight = daylightNow();
      const above = new THREE.Color(WINDOW_DAYLIGHT_COLOR).multiplyScalar(
        WINDOW_DAYLIGHT * INSIDE_DAYLIGHT * daylight,
      );
      above.add(NIGHT_SKY_LIGHT);
      return {
        sun: windowSun()
          ? {
              way: windowSunWay.clone(),
              light: sun.color.clone().multiplyScalar(sun.intensity * INSIDE_DAYLIGHT),
            }
          : null,
        above,
        below: above.clone().multiply(GROUND_SHARE),
      };
    },
  });
  const lampShade = (lamp: PlacedLamp, form: LightForm): ReachingLamp['shade'] =>
    form === 'lamp' ? (LAMP_SHADES[lampStyleOf(lamp)] ?? null) : null;
  inside.level.developLike(insideLight.uniforms);
  /** The lamps and windows whose light things stand in the way of, those near the eye and lit first. */
  function reachingLamps(eye: THREE.Vector3): ReachingLamp[] {
    const lamps: ReachingLamp[] = [];
    for (const dev of devs) {
      if (lineForm(dev.form)) continue;
      const shade = lampShade(dev.src, dev.form);
      for (const light of dev.lights)
        lamps.push({light, at: light.position.clone(), ...lampSizes[dev.form], shade});
    }
    for (const lights of windowLights.values())
      for (const light of lights)
        lamps.push({light, at: light.position.clone(), clear: 0.02, size: WINDOW_LIGHT_SIZE, shade: null});
    const order = ({light, at}: ReachingLamp): number => at.distanceTo(eye) + (light.intensity > 0 ? 0 : 100);
    return lamps.sort((a, b) => order(a) - order(b));
  }
  /** The camera the view is drawn with now. */
  const viewCamera = (): THREE.Camera => (inside.drawn ? inside.camera : camera);
  /** How brightly a room is lit by its lamps, 0 to 1. */
  function lampsLit(room: string): number {
    let light = 0;
    for (const lamp of devs)
      if (lamp.room.id === room && lamp.on) light += (dims.get(lamp.L.id) ?? 1) * lamp.solo;
    return Math.min(1, light * 0.5);
  }
  /** A frame from inside: the home with the sky and the ceilings. */
  function drawInside(viewMoving: boolean): void {
    const studio = backdrop.material.uniforms;
    inside.level.setStudio(studio.cIn.value, studio.cOut.value);
    inside.level.setGround(ground.position.y);
    // the platform the home stands on from above goes as the sky comes; a flat has no ground under its windows either
    stage.material.uniforms.fade.value = 1 - inside.level.skyShown;
    ground.visible = !landscape && (inside.level.grounded || inside.level.skyShown < 1);
    // the sky island has its own land; the light picture qualities have the plain sky
    const {outside, grounded} = inside.level;
    outside.want(landscape || !realMaterials() ? null : grounded ? 'garden' : 'city');
    outside.turnTo(windowSunWay, sunAt);
    // with the light worked out for the home as it is, the room's own reflections, and no moon through the ceiling
    const {environment} = scene;
    const environmentStrength = scene.environmentIntensity;
    const sunStrength = sun.intensity;
    const hemiStrength = hemi.intensity;
    const hemiColor = hemi.color.clone();
    const hemiBounce = hemi.groundColor.clone();
    // where the lamps only glow (quality.ts), a room with its lamps on is lit evenly instead
    if (!lampLight) {
      const lit = lampsLit(inside.roomNow ?? '') * (1 - 0.6 * daylightNow());
      hemi.intensity += UNLIT_LAMPS_LIGHT * lit;
      hemi.color.lerp(UNLIT_LAMPS_COLOR, 0.8 * lit);
      hemi.groundColor.lerp(UNLIT_LAMPS_COLOR, 0.6 * lit);
    }
    const own = insideLight.environment;
    if (own) {
      scene.environment = own;
      scene.environmentIntensity += (1 - environmentStrength) * insideLight.shown;
    }
    const daylightShare = 1 + (INSIDE_DAYLIGHT - 1) * insideLight.shown;
    sun.intensity *= windowSun() ? daylightShare : 1 - insideLight.shown;
    setWindowDaylight(daylightShare);
    expose(true);
    mirrors.take(scene, furn, String(thingsVersion), inside.camera, inside.inHome ? insideLight.shown : 0);
    drawScene(inside.camera, viewMoving);
    lensGlow.draw(insideLight.shown);
    setWindowDaylight();
    scene.environment = environment;
    scene.environmentIntensity = environmentStrength;
    sun.intensity = sunStrength;
    hemi.intensity = hemiStrength;
    hemi.color.copy(hemiColor);
    hemi.groundColor.copy(hemiBounce);
  }
  const lensGlow = new LensGlow(renderer);
  const mirrors = new Mirrors(renderer);
  Object.assign(insideLight.uniforms, mirrors.uniforms);
  let insideLitAt = 0;
  let lightBusy = false;
  /** One frame's share of the light inside; true: the picture changes with it. */
  function stepInsideLight(now: number): boolean {
    const seconds = Math.min(0.1, (now - insideLitAt) / 1000);
    insideLitAt = now;
    if (!inside.drawn || !realMaterials()) return false;
    const {inHome} = inside;
    const stepping = insideLight.step({eye: inside.eyeAt, inside: inside.isOn(), inHome, seconds, now});
    lightBusy = insideLight.working;
    return stepping;
  }
  // The shaders of the walls and the tall furniture on their way are made ready once the view has been quiet for a moment.
  const SLIDES_READY_AFTER_MS = 150;
  let lastFastAt = 0;
  function readySlides(now: number, fast: boolean): void {
    if (fast || dirty > 1) lastFastAt = now;
    if (now - lastFastAt < SLIDES_READY_AFTER_MS || inside.drawn || reducedMotion()) return;
    slides.prepare(`${wallsBuilt}|${thingsVersion}`);
  }
  function loop(timestamp = performance.now()): void {
    if (paused) {
      raf = 0;
      return;
    }
    // all of them step every frame; slow ambient motion (airflow, an open window breathing) is drawn at ~24 fps — smooth for it, and the
    // whole scene is not redrawn at the display's 60–120 Hz just for that
    const now = performance.now();
    const tweening = stepTween();
    const damping = controls.update();
    eyeMoving = inside.step(now);
    const eyeLevel = inside.drawn;
    // the landscape moves for the view from above alone
    const scenery = eyeLevel ? null : landscape;
    if (scenery && lightedRealistic !== realMaterials()) applyAmb();
    const glowing = stepGlow();
    const camChanged = camMoved();
    const sliding = slides.step((now - lastLoopAt) / 1000);
    const animateIsland = !!scenery && !reducedMotion();
    const ambient = animateIsland ? sceneryClock.ready(timestamp) : tickDevices() && now - drawnAt >= 41;
    const covering = stepCovers();
    // every floor's doors and windows take their step
    const below = [...belowOpenings.values()];
    const lifting = [garages, ...below.map(floor => floor.garages)].map(each => each.step()).includes(true);
    if (lifting) shadows.markChanged();
    const gateMoved = lot?.step(now, reducedMotion()) ?? false;
    const leavesSwinging = [leaves, sashes, ...below.flatMap(floor => [floor.leaves, floor.sashes])]
      .map(each => each.step())
      .includes(true);
    const swinging = leavesSwinging || gateMoved;
    if (swinging) shadows.markChanged();
    if (swinging || lifting) thingsVersion++;
    const driving = stepRovers();
    const solarFading = stepSolar(now);
    const devicesMove = covering || lifting || swinging || driving || solarFading;
    const fast = tweening || damping || glowing || camChanged || eyeMoving || sliding || devicesMove;
    readySlides(now, fast);
    // the sun stays while the view moves (by hand, damping out or flying) and comes after it once it is still
    camera.getWorldDirection(dir);
    dir.y = 0;
    dir.normalize();
    const turning = grab || tweening || damping || camChanged || eyeLevel;
    if (!turning && sunToward(dir)) dirty = Math.max(dirty, 1);
    if (stepInsideLight(now)) dirty = Math.max(dirty, 1);
    const unchanged = !dirty && !fast;
    const highlighting = highlight.step(now, reducedMotion());
    onlyHighlight = unchanged && (highlighting || highlight.isOn());
    if (fast || ambient || highlighting) dirty = Math.max(dirty, 1);
    const resized = fitPixelRatio(now);
    const roofChanged = liftRoofByZoom();
    if (resized || roofChanged) dirty = Math.max(dirty, 1);
    lastLoopAt = now;
    drewLastLoop = dirty > 0;
    if (dirty <= 0) {
      raf = requestAnimationFrame(loop);
      return;
    }
    if (!shadersReady(now)) {
      raf = requestAnimationFrame(loop);
      return;
    }
    dirty--;
    drawnAt = now;
    if (animateIsland) tickDevices();
    // A floating projection, and what moves by itself, leave all facade and furniture cutaways unchanged.
    if (!unchanged || resized || roofChanged) syncVisibility();
    renderer.shadowMap.needsUpdate = shadows.takeUpdate();
    // a robot vacuum or a door on its way moves a solid thing: the still frames' occlusion no longer fits
    if (driving || swinging) sceneVersion += 1;
    const viewMoving = slides.busy || now - lastVisibleMoveAt < OCCLUSION_SETTLE_MS;
    const settled = unchanged && !viewMoving && !resized && !roofChanged && !renderer.shadowMap.needsUpdate;
    const undress =
      AOU.htClimate.value && !eyeLevel && !outsideView
        ? slides.dress({
            roots: [...wallParts, fixtures, doorGrp, ...furn.children.filter(item => item.userData.onWall)],
            height: mapWallHeightMetres,
          })
        : slides.dress();
    sendTablesOnce(renderer);
    noteProgramsNow();
    if (eyeLevel) drawInside(viewMoving);
    else if (scenery) {
      expose(false);
      const seconds = reducedMotion() ? 0 : sceneryClock.draw(timestamp, scenery.ambientFps);
      // Float the island independently of its sky. Keep the inverse in sync for pointer picking.
      const lift = (0.018 * Math.sin(0.83 * seconds)) / Math.max(1, camera.zoom);
      scenery.draw(seconds, night, host.clientWidth, host.clientHeight, insetB, lift, landscapeInterior);
      camera.updateProjectionMatrix();
      camera.projectionMatrix.elements[13] += lift;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      // Moving water and transparent sky layers do not participate in indoor occlusion.
      if (scenery.cache) scenery.cache.render(lift, settled, running);
      else renderer.render(scene, camera);
    } else if (settled) drawMoving(camera);
    else drawScene(camera, viewMoving);
    highlight.draw(viewCamera(), [host.clientWidth || 1, host.clientHeight || 1]);
    undress();
    // the last frame of an outline: the home's picture is kept for what moves alone
    if (!highlight.isOn() && !movingNow().length) movingLayer.release();
    for (const listener of drawnListeners) listener();
    if (drawn) finishFrame();
    // the frame after the settling draws the occlusion
    if (viewMoving) dirty = Math.max(dirty, 1);
    raf = requestAnimationFrame(loop);
  }
  loop();
  // The spot under the pointer (the AI build's pins, ai-review.ts): where on the plan and how high, the furniture item hit, and a
  // point a little back towards the camera — inside the room even when the hit is on its wall. Hidden facades are seen through.
  // → {p: [x, y], z, height, inside: [x, y], item: id | null} or null (nothing there)
  const pickRay = new THREE.Raycaster();
  const pickAt = new THREE.Vector2();
  function aimPickRay(clientX: number, clientY: number, ray: THREE.Raycaster = pickRay): void {
    const box = renderer.domElement.getBoundingClientRect();
    const view = viewCamera();
    view.updateMatrixWorld();
    pickAt.set(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(pickAt, view);
  }
  // The view always looks down a little (maxPolarAngle), so its rays, which are parallel, meet every level plane.
  function pointAt(clientX: number, clientY: number, height: number): Point {
    aimPickRay(clientX, clientY);
    const {origin, direction} = pickRay.ray;
    const along = (height - origin.y) / direction.y;
    return [origin.x + along * direction.x, -(origin.z + along * direction.z)];
  }
  function pick(clientX: number, clientY: number, mode?: 'facade'): PickHit | null {
    const ray = mode === 'facade' ? facadeRay : pickRay;
    aimPickRay(clientX, clientY, ray);
    const shown = (o: THREE.Object3D): boolean => {
      for (let q: THREE.Object3D | null = o; q; q = q.parent)
        if (!q.visible || slides.isLeaving(q)) return false;
      return true;
    };
    const hit = ray
      .intersectObjects(scene.children, true)
      .find(h => (isMesh(h.object) || h.object.userData.humidity) && shown(h.object));
    if (!hit) return null;
    let item: string | null = null;
    for (let q: THREE.Object3D | null = hit.object; q; q = q.parent)
      if (typeof q.userData.yardGate === 'number') {
        item = 'gate:' + q.userData.yardGate;
        break;
      } else if (q.parent === furn) {
        item = q.userData.id ?? null;
        break;
      } else if (q === lot?.group) {
        item = 'plot';
        break;
      }
    let lamp: string | null = null;
    for (let q: THREE.Object3D | null = hit.object; q && !lamp; q = q.parent) lamp = q.userData.lamp ?? null;
    const back = hit.point.clone().addScaledVector(ray.ray.direction, -0.12);
    const r3 = (v: number): number => +v.toFixed(3);
    return {
      p: [r3(hit.point.x), r3(-hit.point.z)],
      z: r3(Math.max(0, hit.point.y)),
      height: r3(hit.point.y),
      inside: [r3(back.x), r3(-back.z)],
      item,
      lamp,
      opening: hit.object.userData.opening ?? null,
      solar: solarUseOf(hit.object),
    };
  }
  function itemBox(item: Item3d): {left: number; top: number; right: number; bottom: number} | null {
    const object = furn.children.find(child => child.userData.id === item.id);
    if (!object) return null;
    camera.updateMatrixWorld();
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!itemOnScreen(object as THREE.Group, item).isSeen) return null;
    // where it was measured, from -1 to 1
    const {min, max} = itemBounds;
    const across = (at: number): number => ((at + 1) / 2) * host.clientWidth;
    const down = (at: number): number => ((1 - at) / 2) * host.clientHeight;
    return {left: across(min.x), right: across(max.x), top: down(max.y), bottom: down(min.y)};
  }
  function isItemClearAt(item: Item3d, clientX: number, clientY: number): boolean {
    const hit = pick(clientX, clientY);
    if (!hit || hit.item === item.id) return true;
    // a fan's pole is thin: what is seen beside it is behind the fan, not in front of it
    const away = camera.getWorldDirection(new THREE.Vector3());
    const middle = new THREE.Vector3(item.x, zOf(item) + item.h / 2, -item.y);
    const [x, y] = hit.p;
    return new THREE.Vector3(x, hit.height, -y).sub(middle).dot(away) > 0;
  }
  function lampShown(id: string): boolean {
    if (!fixtures.visible) return false;
    return fixtures.children.some(
      fitting => fitting.userData.lamp === id && fitting.visible && !sideLeaves(fitting.userData.side),
    );
  }
  // The view as it is now, drawn once more and handed over at once: a WebGL canvas keeps its picture only until the frame
  // ends, so the caller copies it straight away (the AI build's pins keep what the owner was looking at, ai-review.ts).
  // The picture's details that change while the view runs (quality.ts): the lamps lighting the rooms, and the sharp picture.
  function setPicture(picture: {lampLight: boolean; sharp: boolean}): void {
    if (picture.lampLight !== lampLight) {
      lampLight = picture.lampLight;
      for (const light of Object.values(pool).flat()) light.visible = lampLight;
    }
    const sharpRatio = deviceRatioFor(picture.sharp);
    if (sharpRatio !== deviceRatio) {
      deviceRatio = sharpRatio;
      fitSharpRatio(host.clientWidth || 1, host.clientHeight || 1);
    }
    // the lighter picture's frames are judged on their own
    slowFrames.reset();
    resolution.reset();
  }
  /** A picture is taken of the home with its walls where they go, not on their way. */
  function settleSlides(): void {
    if (!slides.busy) return;
    slides.finish();
    syncVisibility();
  }
  function snapshot(): HTMLCanvasElement {
    if (renderer.getPixelRatio() !== fullPixelRatio) setPixelRatio(fullPixelRatio);
    settleSlides();
    renderer.shadowMap.needsUpdate = shadows.takeUpdate();
    drawScene(viewCamera());
    return renderer.domElement;
  }
  // The home from an eye inside it (EyeView), drawn once and handed over at once as snapshot is: every facade and tall thing
  // shown (the loop hides those that face its own camera), a perspective camera of the canvas's shape. The next frame puts
  // the view's own visibility back.
  const eyeCamera = new THREE.PerspectiveCamera(60, 1, 0.05, 80);
  function eyeShot(eye: EyeView): HTMLCanvasElement {
    if (renderer.getPixelRatio() !== fullPixelRatio) setPixelRatio(fullPixelRatio);
    settleSlides();
    for (const side of sides) showForView(side.grp, true);
    for (const m of fixtures.children) if (m.userData.side && !m.userData.off) showForView(m, true);
    for (const o of [...furn.children, ...belowItems]) {
      if (o.userData.tall) showForView(o, true);
      for (const q of o.userData.parts || []) showForView(q, true);
    }
    for (const s of belowSides) showForView(s.grp, true);
    const canvas = renderer.domElement;
    eyeCamera.fov = eye.fov;
    eyeCamera.aspect = (canvas.width || 1) / (canvas.height || 1);
    eyeCamera.updateProjectionMatrix();
    eyeCamera.position.set(eye.x, eye.z, -eye.y);
    const yaw = (eye.yaw * Math.PI) / 180;
    const pitch = (eye.pitch * Math.PI) / 180;
    // The plan's (x, y) is three's (x, −z); up is y.
    const ahead = new THREE.Vector3(
      Math.cos(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.sin(yaw) * Math.cos(pitch),
    );
    eyeCamera.lookAt(eyeCamera.position.clone().add(ahead));
    renderer.shadowMap.needsUpdate = true;
    for (const group of [furn.children, lowerModels])
      for (const item of group) if (item.userData.shared) setDetail(item, Infinity);
    for (const detail of climateDetails.values()) detail.show('full', makeObject, showPower, running);
    for (const object of liveThings.keys()) livePlacesOn(object)?.see(null);
    drawScene(eyeCamera);
    dirty = Math.max(dirty, 2);
    return canvas;
  }
  // A spot of the plan at height z, in pixels of the view (for pins drawn over it).
  const projected = new THREE.Vector3();
  function project([x, y]: Point, z = 0): [number, number] {
    // between two frames the controls leave the camera's new place with its old turn (lookAt)
    const view = viewCamera();
    view.updateMatrixWorld();
    projected.set(x, z, -y).project(view);
    return [
      ((projected.x + 1) / 2) * (host.clientWidth || 1),
      ((1 - projected.y) / 2) * (host.clientHeight || 1),
    ];
  }
  function onPage(point: Point, z: number): [number, number] | null {
    const [x, y] = project(point, z);
    if (projected.z >= 1) return null;
    const box = renderer.domElement.getBoundingClientRect();
    return [box.left + x, box.top + y];
  }
  const outsideViewListeners: Array<(on: boolean) => void> = [];
  function setOutsideView(on: boolean): void {
    const changed = on !== outsideView;
    if (on) inside.leave(false);
    outsideView = on;
    showGround();
    roofLifted = false;
    if (lot) lot.group.visible = on;
    if (homeRoof) homeRoof.visible = on;
    redraw();
    if (!changed) return;
    showDoors(true);
    shadows.markChanged();
    for (const listener of outsideViewListeners) listener(on);
  }
  /** The roof lifted or put back for the zoom now (setRoofLid); true: it changed, the frame is drawn again. */
  function liftRoofByZoom(): boolean {
    const mark = roofLifted ? ROOF_BACK_ZOOM : ROOF_LIFT_ZOOM;
    const lifted = roofLid && outsideView && camera.zoom > mark * plotSpread;
    if (lifted === roofLifted) return false;
    roofLifted = lifted;
    if (homeRoof) showForView(homeRoof, outsideView && !lifted);
    return true;
  }
  function setRoofLid(on: boolean): void {
    roofLid = on;
    if (liftRoofByZoom()) redraw();
  }
  // The solar panels are the roof's: on its group, so they lift, hide and go with it. What they make, and how warm the water the
  // collectors heat is, is lit under their own glass (solar-display3d.ts).
  function solarUseOf(object: THREE.Object3D): SolarUse | null {
    if (!homeSolar?.getObjectById(object.id)) return null;
    for (let part: THREE.Object3D | null = object; part; part = part.parent)
      if (part.userData.solarUse) return (part.userData as SolarGroupFacts).solarUse;
    return null;
  }
  /** Turns the readings on the panels to where the home is seen from; true while they fade in or out. */
  function stepSolar(now: number): boolean {
    if (!homeSolar) return false;
    let isFading = false;
    for (const display of solarDisplays.values()) {
      if (!display.object.parent) continue;
      const pixel = pixelSizeAt(display.object, camera);
      if (pixel && display.step(camera, 1 / pixel, now, reducedMotion())) isFading = true;
    }
    return isFading;
  }
  function takeSolarOff(): void {
    if (!homeSolar) return;
    for (const {object} of solarDisplays.values()) object.removeFromParent();
    homeSolar.removeFromParent();
    // the materials are shared by every home's panels: only their geometry goes with them
    homeSolar.traverse(part => {
      if (part instanceof THREE.Mesh) part.geometry.dispose();
    });
    homeSolar = null;
  }
  function setSolar(panels: THREE.Object3D | null): void {
    takeSolarOff();
    if (!panels || !homeRoof) return;
    homeSolar = panels;
    homeRoof.add(panels);
    for (const group of panels.children) {
      const {solarUse, blocks} = group.userData as SolarGroupFacts; // solarObject sets them
      const display = solarDisplays.get(solarUse) ?? solarDisplay(solarUse);
      solarDisplays.set(solarUse, display);
      display.lay(blocks);
      display.show(solarReadings[solarUse]);
      group.add(display.object);
    }
  }
  function setSolarReadings(readings: SolarReadings): void {
    solarReadings = readings;
    for (const [use, display] of solarDisplays) display.show(readings[use]);
  }
  function setRoof(roof: THREE.Object3D | null): void {
    takeSolarOff();
    if (homeRoof) {
      scene.remove(homeRoof);
      // its materials are shared by every roof (core/roof3d.ts): only its geometry goes with it
      homeRoof.traverse(part => {
        if (part instanceof THREE.Mesh) part.geometry.dispose();
      });
    }
    homeRoof = roof;
    finishRoof();
    if (roof) {
      roof.visible = outsideView && !roofLifted;
      scene.add(roof);
    }
    // As the walls do: until the camera is moved by hand, the view fits the home, now with its roof (it may come after the
    // walls, once the roof's module has loaded). Also when the view still waits to be fitted (reframe): opening the
    // "Environment" step builds no walls again, so the roof is what it is fitted to.
    if (roof?.visible && model && !userMoved) {
      tween = null;
      framed = true;
      frame(modelBox(model));
    }
    redraw();
  }
  const api = {
    setLandscape,
    setOutsideView,
    outsideViewOn: () => outsideView,
    onOutsideView: (listener: (on: boolean) => void) => {
      outsideViewListeners.push(listener);
    },
    onDrawn: (listener: () => void) => {
      drawnListeners.push(listener);
    },
    setYard,
    setRoof,
    setRoofLid,
    setSolar,
    setSolarReadings,
    renderer,
    scene,
    pause,
    resume,
    dispose,
    warm,
    nextFrame,
    redraw,
    setInsets,
    setTheme,
    setSensors,
    pickReading,
    homeCam: (): [number, number] => [+Math.sin(home.theta).toFixed(4), +(-Math.cos(home.theta)).toFixed(4)],
    home: goHome,
    getView,
    getFrameView,
    setHome,
    onMoved: (f: (moved: boolean) => void) => {
      onMoved = f;
    },
    onHandled: (listener: () => void) => {
      handledListeners.push(listener);
    },
    moved: () => userMoved,
    spin,
    setClimate,
    setSwitchMarks,
    setRoomMap(readings: ReadonlyMap<string, RoomLight> | null, detail = false): void {
      const changed = !!layerLights !== !!readings;
      layerLights = readings;
      sensGrp.visible = !readings;
      markGrp.visible = !readings;
      airGrp.visible = !readings;
      AOU.htClimate.value = readings ? (detail ? 2 : 1) : 0;
      wallBounce(AOU, roomsNow, readings);
      glowFloors();
      if (changed) {
        shadows.markChanged();
        bg();
        if (!saved && !userMoved && !landscape && !outsideView && !wholeBelow && !closeUp && !inside.drawn)
          focus(null);
      }
      sceneVersion++;
      dirty = Math.max(dirty, 2);
    },
    setPresence,
    setContacts,
    setGarageDoors,
    setDoors,
    setWindows,
    setVacuums,
    flyTo,
    flightTo,
    keepView,
    lookAtOpening,
    lookAtRoom,
    isClose,
    ownView,
    setOutline,
    setHighlight,
    setGlow,
    reframe: () => {
      framed = false;
      closeUp = null;
      setMoved(false);
      tween = null;
    },
    focus,
    setBelow,
    setBelowLit,
    setBelowOpenings,
    set,
    setFurniture,
    setLights,
    applyMask,
    setLightOn,
    setLightLevel,
    setLightDim,
    shine,
    setSolo,
    setNight,
    lightCount: () => devs.reduce((s, d) => s + d.lights.length, 0),
    aoMs: () => aoMs,
    setPicture,
    onSlowFrames: (listener: () => void) => {
      slowListeners.push(listener);
    },
    ao: AOU,
    lights: {hemi, sun},
    select,
    camera,
    controls,
    pick,
    pointAt,
    project,
    onPage,
    lampShown,
    itemBox,
    isItemClearAt,
    snapshot,
    eyeShot,
    inside: inside as InsideControl,
  };
  // a change through the view — a frame; reading it is not one
  const READ = new Set([
    'pause',
    'resume',
    'dispose',
    'warm',
    'nextFrame',
    'redraw',
    'homeCam',
    'getView',
    'keepView',
    'getFrameView',
    'isClose',
    'ownView',
    'onMoved',
    'onHandled',
    'moved',
    'lightCount',
    'aoMs',
    'onSlowFrames',
    'outsideViewOn',
    'onOutsideView',
    'onDrawn',
    'pick',
    'pointAt',
    'project',
    'onPage',
    'lampShown',
    'itemBox',
    'setHighlight',
    'isItemClearAt',
    'snapshot',
    'eyeShot',
  ]);
  const calls = new CallWatch(() => sceneVersion);
  const methods: Record<string, unknown> = api;
  for (const [k, f] of Object.entries(api))
    if (typeof f === 'function' && !READ.has(k)) {
      // each method gets its own arguments, passed on as they came
      const method = f as (...args: unknown[]) => unknown;
      methods[k] = (...a: unknown[]) => {
        const r = method(...a);
        calls.called(k, a, news => {
          if (news === 'solid') redraw();
          else if (news !== 'none') dirty = Math.max(dirty, 1);
        });
        return r;
      };
    }
  return api;
}
