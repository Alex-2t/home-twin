// The sign over the solar panels in 3D (D-153): the power they make now, under it the energy they made today; over collectors, how
// warm the water is, under it how warm they are. It keeps its size
// on the screen at any zoom and is seen over whatever stands before it, so it reads from every side of the house; it stands on
// the panels' group, and so comes and goes with the roof.

import * as THREE from 'three';
import type {SolarUse} from './solar-kinds.ts';

/** What the sign says, ready to be shown; a null part is left out. */
export interface SolarSignText {
  /** The first line: "3.2 kW", "Water 54°". */
  main: string | null;
  /** The quieter one under it: "14.6 kWh today", "Collector 71°". */
  more: string | null;
  /** The sun does its work now: the picture beside the text is lit. */
  isOn: boolean;
  picture: 'sun' | 'drop';
}

/** The signs on a roof: over the panels, and over what heats water; null: nothing is known, no sign. */
export type SolarSigns = Record<SolarUse, SolarSignText | null>;

export interface SolarSign {
  sprite: THREE.Sprite;
  /** Its size on the screen, pixels, before a small view makes it smaller. */
  size(): {width: number; height: number};
  /** Null: nothing is known, no sign. */
  show(text: SolarSignText | null): void;
  dispose(): void;
}

const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
/** The sign's measures on the screen, pixels. */
const PADDING = 10;
const ICON = 20;
const ICON_GAP = 7;
const FIRST_LINE = 15;
const SECOND_LINE = 11.5;
const LINE_GAP = 4;
const POINTER = 7;
const CORNER = 11;
/** Its picture is drawn this many times larger, for sharp screens. */
const SHARP = 3;

const BACKGROUND = 'rgba(22,26,32,0.88)';
const TEXT = '#ffffff';
const QUIET_TEXT = 'rgba(255,255,255,0.74)';
const SUN = '#ffc845';
const DROP = '#63c7ff';
const ASLEEP = 'rgba(255,255,255,0.5)';

interface SignLine {
  text: string;
  size: number;
  weight: number;
  colour: string;
}

function linesOf({main, more}: SolarSignText): SignLine[] {
  const lines: SignLine[] = [];
  if (main) lines.push({text: main, size: FIRST_LINE, weight: 700, colour: TEXT});
  if (more) {
    const isAlone = !main;
    lines.push({
      text: more,
      size: isAlone ? FIRST_LINE : SECOND_LINE,
      weight: isAlone ? 700 : 500,
      colour: isAlone ? TEXT : QUIET_TEXT,
    });
  }
  return lines;
}

/** The sun beside the text: a disc and eight rays, its middle at x, y. */
function paintSun(context: CanvasRenderingContext2D, x: number, y: number, colour: string): void {
  const disc = ICON * 0.2;
  const rayFrom = ICON * 0.33;
  const rayTo = ICON * 0.47;
  context.fillStyle = colour;
  context.strokeStyle = colour;
  context.lineWidth = ICON / 12;
  context.lineCap = 'round';
  context.beginPath();
  context.arc(x, y, disc, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  for (let ray = 0; ray < 8; ray++) {
    const angle = (ray * Math.PI) / 4;
    context.moveTo(x + Math.cos(angle) * rayFrom, y + Math.sin(angle) * rayFrom);
    context.lineTo(x + Math.cos(angle) * rayTo, y + Math.sin(angle) * rayTo);
  }
  context.stroke();
}

/** The drop of water beside the text, its middle at x, y. */
function paintDrop(context: CanvasRenderingContext2D, x: number, y: number, colour: string): void {
  const radius = ICON * 0.3;
  const middle = y + ICON * 0.12;
  context.fillStyle = colour;
  context.beginPath();
  context.moveTo(x, y - ICON * 0.46);
  context.bezierCurveTo(
    x + radius * 0.5,
    y - ICON * 0.2,
    x + radius,
    middle - radius * 0.6,
    x + radius,
    middle,
  );
  context.arc(x, middle, radius, 0, Math.PI);
  context.bezierCurveTo(
    x - radius,
    middle - radius * 0.6,
    x - radius * 0.5,
    y - ICON * 0.2,
    x,
    y - ICON * 0.46,
  );
  context.fill();
}

/** Draws the sign; gives its size on the screen, pixels. */
function paint(canvas: HTMLCanvasElement, text: SolarSignText): {width: number; height: number} {
  const context = canvas.getContext('2d')!; // a canvas always has a 2D context
  const lines = linesOf(text);
  const fontOf = ({weight, size}: SignLine): string => `${weight} ${size}px ${FONT}`;
  const widths = lines.map(line => {
    context.font = fontOf(line);
    return context.measureText(line.text).width;
  });
  const textHeight = lines.reduce((sum, {size}) => sum + size, 0) + (lines.length - 1) * LINE_GAP;
  const width = Math.ceil(PADDING * 2 + ICON + ICON_GAP + Math.max(...widths));
  const body = Math.ceil(PADDING * 1.6 + Math.max(textHeight, ICON));
  const height = body + POINTER;
  canvas.width = width * SHARP;
  canvas.height = height * SHARP;
  context.scale(SHARP, SHARP);
  context.fillStyle = BACKGROUND;
  context.beginPath();
  context.roundRect(0, 0, width, body, CORNER);
  context.fill();
  context.beginPath();
  context.moveTo(width / 2 - POINTER, body);
  context.lineTo(width / 2 + POINTER, body);
  context.lineTo(width / 2, height);
  context.fill();
  const isSun = text.picture === 'sun';
  const lit = isSun ? SUN : DROP;
  (isSun ? paintSun : paintDrop)(context, PADDING + ICON / 2, body / 2, text.isOn ? lit : ASLEEP);
  context.textBaseline = 'middle';
  let y = (body - textHeight) / 2;
  for (const line of lines) {
    context.font = fontOf(line);
    context.fillStyle = line.colour;
    context.fillText(line.text, PADDING + ICON + ICON_GAP, y + line.size / 2 + 0.5);
    y += line.size + LINE_GAP;
  }
  return {width, height};
}

/** Where a sign stands on the screen, pixels: its pointer's end (y upwards), and its size. */
export interface SignBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** Between two signs, pixels. */
const APART = 4;

/** How much a sign is raised, pixels, so it does not lie over the other one: the one that stands higher goes up. */
export function liftOver(own: SignBox, other: SignBox): number {
  if (Math.abs(own.x - other.x) >= (own.width + other.width) / 2 + APART) return 0;
  const isUpper = own.y > other.y || (own.y === other.y && own.x < other.x);
  return isUpper ? Math.max(0, other.y + other.height + APART - own.y) : 0;
}

/**
 * The sign, not seen until it is given something to say. `worldPerPixel`: a screen pixel's size where the sign is, metres;
 * `lift`: how much it is raised off its place now, a share of its height.
 */
export function solarSign(
  worldPerPixel: (sign: THREE.Object3D, camera: THREE.Camera) => number | null,
  lift: (camera: THREE.Camera) => number,
): SolarSign {
  const canvas = document.createElement('canvas');
  let texture: THREE.CanvasTexture | null = null;
  let size = {width: 1, height: 1};
  let shown = '';
  const material = new THREE.SpriteMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.name = 'solar sign';
  sprite.visible = false;
  sprite.renderOrder = 12;
  // its size is known only as it is drawn: judged by the last one, a sign coming into the picture was left out
  sprite.frustumCulled = false;
  // it stands on its pointer
  sprite.center.set(0.5, 0);
  // a tap on it is a tap on what it stands over
  sprite.raycast = () => {};
  sprite.onBeforeRender = (_renderer, _scene, camera) => {
    const pixel = worldPerPixel(sprite, camera);
    if (pixel == null) return;
    sprite.scale.set(size.width * pixel, size.height * pixel, 1);
    sprite.center.y = -lift(camera);
    sprite.updateMatrixWorld();
  };
  return {
    sprite,
    size: () => size,
    show(text) {
      const said = text && (text.main || text.more) ? text : null;
      sprite.visible = !!said;
      const key = JSON.stringify(said);
      if (!said || key === shown) return;
      shown = key;
      size = paint(canvas, said);
      // a texture keeps the size it was first given to the graphics card with: a new one for each picture
      texture?.dispose();
      texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      material.map = texture;
      material.needsUpdate = true;
    },
    dispose() {
      texture?.dispose();
      material.dispose();
    },
  };
}
