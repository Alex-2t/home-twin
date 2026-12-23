// The sign over the solar panels in 3D (D-153): the power they make now, under it the energy they made today. It keeps its size
// on the screen at any zoom and is seen over whatever stands before it, so it reads from every side of the house; it stands on
// the panels' group, and so comes and goes with the roof.

import * as THREE from 'three';

/** What the sign says, ready to be shown; a null part is left out. */
export interface SolarSignText {
  /** The power now: "3.2 kW". */
  power: string | null;
  /** The energy today: "14.6 kWh today". */
  today: string | null;
  /** They make power now: the sun on it is lit. */
  isMaking: boolean;
}

export interface SolarSign {
  sprite: THREE.Sprite;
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
const SUN_ASLEEP = 'rgba(255,255,255,0.5)';

interface SignLine {
  text: string;
  size: number;
  weight: number;
  colour: string;
}

function linesOf({power, today}: SolarSignText): SignLine[] {
  const lines: SignLine[] = [];
  if (power) lines.push({text: power, size: FIRST_LINE, weight: 700, colour: TEXT});
  if (today) {
    const isAlone = !power;
    lines.push({
      text: today,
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
  paintSun(context, PADDING + ICON / 2, body / 2, text.isMaking ? SUN : SUN_ASLEEP);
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

/** The sign, not seen until it is given something to say. `worldPerPixel`: a screen pixel's size where the sign is, metres. */
export function solarSign(
  worldPerPixel: (sign: THREE.Object3D, camera: THREE.Camera) => number | null,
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
    sprite.updateMatrixWorld();
  };
  return {
    sprite,
    show(text) {
      const said = text && (text.power || text.today) ? text : null;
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
