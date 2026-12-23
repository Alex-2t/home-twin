// What an appliance shows of the switch that powers it (D-147), drawn over the model its builder made (furniture3d.ts): a
// TV's picture, a kettle's blue ring and its steam, a washer's drum turning behind its lit door, a fan's blades spinning, a
// boiler's lit display. The model's own little lights (an LED, a display, a fire's flames) go dark while it is off. All of it
// is built only for an item a switch powers: every other item is drawn as it always was.
// Seen from across the home those are small, so a working appliance glows around its edges
// (aura below). Radiators glow red, other heaters amber and most appliances green. What is meant to be on day and night (a fridge, the
// network, an aquarium: the kinds that ask before turning off) has no glow, or it would glow all the time.
import * as THREE from 'three';
import {thermostatLook} from './thermostat-display.ts';
import {intakeFlow} from './extraction.ts';
import {dehumidifierLook, dehumidifierAccent} from './dehumidifier.ts';
import {zOf} from './catalog.ts';
import {purifierLook, quietPurifier} from './purifier.ts';
import type {Item3d} from './furniture3d.ts';
import {boilerLook} from './boiler-display.ts';
import {RAIL_INSET} from './towel-rail.ts';
import {supportsHeatingSignal} from './radiator.ts';
import {heaterLook, heatLevel, HEATER_RED} from './radiator-display.ts';
import {SWITCH_KINDS, type SwitchPower} from './switches.ts';

/** A point in the item's own coordinates: across, up from its bottom, out towards its front (metres). */
export type Spot = [number, number, number];

/** A flat face on the model looking out of its front: its middle, its width and height (metres). */
export interface FacePlace {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
}

/** Where a builder's model has the things its on-look lights up or moves (all in the item's own coordinates). */
export interface PowerSpots {
  /** A TV's or a monitor's picture. */
  screen?: FacePlace;
  /** A small display that shows a number while on (a washer's time left, a water heater's temperature). */
  display?: FacePlace;
  /** What the display shows. */
  displayText?: string;
  /** A round door's glass: its middle, its radius; a washer's has water behind it. */
  door?: {x: number; y: number; z: number; r: number; water: boolean};
  /** Parts that turn round their own z while on (a fan's blades). */
  rotor?: THREE.Object3D;
  /** Where steam or mist rises from. */
  steam?: Spot;
  /** A kettle: its power base's ring, and the water it shows (its gauge, or all of it through a glass jug). */
  kettle?: {
    ring: {x: number; y: number; r: number};
    gauge?: {geometry: THREE.BufferGeometry; x: number; y: number};
    water?: {geometry: THREE.BufferGeometry; x: number; y: number; height: number; radius: number};
  };
  /** A front lit from inside: a microwave's window. */
  window?: FacePlace;
  /** A hob's cooking zones (their middles and radii) and the height of its top; gas burners or radiant zones. */
  hob?: {zones: Array<{x: number; z: number; r: number}>; y: number; gas: boolean};
  /** A cooker hood's lamps under it. */
  lamps?: Spot[];
  /** A water tank lit from its lid (an aquarium): the water's middle and size. */
  tank?: {x: number; y: number; z: number; w: number; h: number; d: number};
  /** A tower PC's glass side, its inside seen through it. */
  sideGlass?: {x: number; y: number; z: number; d: number; h: number};
  /** Where a glow is seen from across the room while on (an LED's bloom). */
  halo?: Spot;
  /** The colour of that glow. */
  haloColour?: number;
  /** A light strip along the front (a soundbar's). */
  strip?: FacePlace;
  /** A fireplace's firebox: its middle across, its bottom, its depth's middle, its width and height. */
  firebox?: FacePlace;
}

/** An item as its builder got it, with the switch that powers it. */
type PoweredItem = Item3d & {color: string};

/** One model's on-look: what it adds to the parts and how they change. */
type Dress = (look: PowerLook, item: PoweredItem, spots: PowerSpots) => void;

/** Seconds of one step at most: the first frame after the page was hidden does not jump. */
const LONGEST_STEP_S = 0.1;
/** An unlit LED or display segment: the dark it is while off. */
const UNLIT = 0x24262a;
/** A dark screen's glass. */
const SCREEN_OFF = 0x07080b;
/** A kitchen worktop's height: a cooker hood lights it from above (metres). */
const WORKTOP_HEIGHT_M = 0.9;
/** The glow round an appliance that is on: green, a power light's colour (lamps are warm, a room's highlight is icy blue). */
const ON_GLOW_COLOUR = 0x3ddc84;
const ON_GLOW_OPACITY = 0.85;
/** How far the glow reaches out from an appliance's edges, at least and at most (metres): 60 % of its size between them. */
const ON_GLOW_WALL_REACH_M: [number, number] = [0.2, 0.45];
const ON_GLOW_FLOOR_REACH_M: [number, number] = [0.22, 0.4];
/** Models that hang on a wall: their glow lies on the wall round them, not on what is under them. */
const HUNG_MODELS = new Set([
  'extractor',
  'ventGrille',
  'waterHeater',
  'gasBoiler',
  'hood',
  'towelRail',
  'radiator',
  'convector',
  'tv',
]);
/** Above this (metres up from the floor) a hanging model is on its wall (a radiator 15 cm up); lower, it stands on the floor. */
const HUNG_ABOVE_M = 0.05;
/** Models whose glow is on the wall round them as they stand on the floor: a fireplace's own warm light lies on the floor. */
const GLOW_ON_WALL_MODELS = new Set(['fireplace']);
/** Models meant to be on day and night: the kinds that ask before turning off (switches.ts). They do not glow. */
const ALWAYS_ON_MODELS = new Set(SWITCH_KINDS.filter(kind => kind.ask).flatMap(kind => kind.items));

/** How a lit surface looks. */
interface LitOptions {
  /** Its colour while off (an unlit screen's dark glass); none: an unlit LED's dark. */
  off?: number;
  /** How bright its glow is while on. */
  strength?: number;
  /** A picture it glows in (a TV's), instead of one colour. */
  picture?: THREE.Texture | null;
  /** Seen through: its opacity (water lit from below). */
  opacity?: number;
  roughness?: number;
}

/** A puff's look: steam over a kettle, mist over a humidifier, bubbles in water. */
interface PuffOptions {
  count: number;
  /** How far a puff rises before it fades (metres) and in how many seconds. */
  rise: number;
  seconds: number;
  /** Its size as it leaves and as it fades (metres). */
  size: number;
  grow: number;
  /** How far it drifts sideways as it rises (metres). */
  drift: number;
  opacity: number;
  texture: THREE.Texture | null;
  /** Drawn where the puffs are and left so: for what is on for hours, so the 3D is not drawn again and again for it. */
  still?: boolean;
  /** Mist depends on the action, even while the device stays powered. */
  mist?: boolean;
}

/** The parts of one item's on-look, and the changes the switch makes to them. */
export type PowerChange = (on: boolean, power?: SwitchPower) => void;

export class PowerLook {
  /** Kept out of the merging (bake: its userData.moves), so its parts change in place. */
  readonly parts = new THREE.Group();
  /** The model's own little lights, moved into parts: dark while it is off. */
  readonly ownLights: THREE.Mesh[] = [];
  private readonly changes: Array<PowerChange> = [];
  private readonly steps: Array<(seconds: number) => void> = [];
  private hideOwnLights = false;

  constructor(inner: THREE.Group) {
    inner.updateMatrixWorld(true);
    const glowing: THREE.Mesh[] = [];
    inner.traverse(object => {
      if (isOwnLight(object)) glowing.push(object);
    });
    this.parts.userData.moves = true;
    inner.add(this.parts);
    for (const light of glowing) {
      this.parts.attach(light);
      light.castShadow = false;
      this.ownLights.push(light);
    }
  }

  onPower(change: PowerChange): void {
    this.changes.push(change);
  }

  /** The model's own lights (a fire's flames) are taken away while it is off, not only darkened. */
  hideOwnLightsWhenOff(): void {
    this.hideOwnLights = true;
  }

  /** A surface that glows in its colour (or its picture) while on, and is dark while off. */
  lit(colour: number, options: LitOptions = {}): THREE.MeshStandardMaterial {
    const offColour = options.off ?? UNLIT;
    const strength = options.strength ?? 1;
    const picture = options.picture ?? null;
    const material = new THREE.MeshStandardMaterial({
      color: offColour,
      roughness: options.roughness ?? 0.25,
      emissive: picture ? 0xffffff : colour,
      emissiveIntensity: 0,
      emissiveMap: picture,
    });
    if (options.opacity !== undefined) {
      material.transparent = true;
      material.opacity = options.opacity;
      material.depthWrite = false;
    }
    const onColour = picture ? 0x000000 : colour;
    this.changes.push(on => {
      material.color.setHex(on ? onColour : offColour);
      material.emissiveIntensity = on ? strength : 0;
    });
    return material;
  }

  /** A flat part looking out of the front (or up, for a hob's zone), at its middle. */
  face(
    w: number,
    h: number,
    material: THREE.Material,
    at: Spot,
    facing: 'front' | 'up' | 'side' = 'front',
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    if (facing === 'up') mesh.rotation.x = -Math.PI / 2;
    if (facing === 'side') mesh.rotation.y = Math.PI / 2;
    mesh.position.set(...at);
    mesh.raycast = noHit;
    this.parts.add(mesh);
    return mesh;
  }

  /** Shown only while on. */
  whenOn<T extends THREE.Object3D>(object: T): T {
    object.visible = false;
    if (!object.parent) this.parts.add(object);
    this.changes.push(on => {
      object.visible = on;
    });
    return object;
  }

  /** Something that moves while on: step gets the seconds since the last frame. */
  every(step: (seconds: number) => void): void {
    this.steps.push(step);
  }

  /** Turns round its own axis while on, so many turns a second. */
  turn(object: THREE.Object3D, axis: 'x' | 'y' | 'z', turnsPerSecond: number): void {
    this.every(seconds => {
      object.rotation[axis] =
        (object.rotation[axis] + seconds * turnsPerSecond * Math.PI * 2) % (Math.PI * 2);
    });
  }

  /** A soft glow round a light, seen from across the room while on (as an LED blooms in a photo). */
  halo(at: Spot, colour: number, metres: number, opacity = 0.85): THREE.Sprite {
    const material = new THREE.SpriteMaterial({
      map: softDot(),
      color: colour,
      transparent: true,
      opacity,
      depthWrite: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.raycast = noHit;
    sprite.position.set(...at);
    sprite.scale.setScalar(metres);
    sprite.renderOrder = 2;
    return this.whenOn(sprite);
  }

  /** Puffs that rise from a point and fade, one after another, while on: steam, mist, bubbles. */
  puffs(from: Spot, options: PuffOptions): void {
    const puffs: Array<{sprite: THREE.Sprite; phase: number; seed: number}> = [];
    for (let index = 0; index < options.count; index++) {
      const material = new THREE.SpriteMaterial({
        map: options.texture,
        color: options.mist ? 0xc7f4ff : 0xffffff,
        toneMapped: !options.mist,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.raycast = noHit;
      sprite.renderOrder = 3;
      if (options.mist) {
        this.parts.add(sprite);
        this.onPower((on, power) => {
          const humidity = power?.humidity;
          // A simple switch has only on/off. A native humidifier can also wait or dry.
          sprite.visible = on && (!humidity || humidity.action === 'humidifying');
        });
      } else this.whenOn(sprite);
      puffs.push({sprite, phase: index / options.count, seed: index * 2.399});
    }
    const place = (seconds: number): void => {
      for (const puff of puffs) {
        puff.phase = (puff.phase + seconds / options.seconds) % 1;
        const along = puff.phase;
        const sideways = Math.sin(puff.seed + along * 3.1) * options.drift * along;
        const across = Math.cos(puff.seed * 1.7 + along * 2.3) * options.drift * 0.6 * along;
        puff.sprite.position.set(from[0] + sideways, from[1] + options.rise * along, from[2] + across);
        puff.sprite.scale.setScalar(options.size + options.grow * along);
        // seen as soon as it leaves, thinning out as it rises
        const leaving = Math.min(1, along * 8);
        puff.sprite.material.opacity = options.opacity * leaving * (1 - along) ** 1.3;
      }
    };
    place(0);
    if (!options.still) this.every(place);
  }

  /** Shows the item on or off. */
  set(on: boolean, power?: SwitchPower): void {
    for (const light of this.ownLights) showOwnLight(light, on, this.hideOwnLights);
    for (const change of this.changes) change(on, power);
  }

  /** Whether anything moves while it is on. */
  moves(): boolean {
    return this.steps.length > 0;
  }

  /** One frame of what moves while it is on. */
  step(seconds: number): void {
    const step = Math.min(LONGEST_STEP_S, Math.max(0, seconds));
    for (const each of this.steps) each(step);
  }
}

const noHit = (): void => {};

/** A model's own light: a part that glows (furniture3d's glow), not one seen through. */
function isOwnLight(object: THREE.Object3D): object is THREE.Mesh {
  const mesh = object as THREE.Mesh;
  if (!mesh.isMesh) return false;
  const material = mesh.material;
  if (!(material instanceof THREE.MeshStandardMaterial)) return false;
  if (material.transparent) return false;
  return material.emissiveIntensity > 0 && material.emissive.getHex() !== 0;
}

/** An own light lit or dark: its glow and colour as the builder gave them are kept on the material. */
function showOwnLight(light: THREE.Mesh, on: boolean, hide: boolean): void {
  const material = light.material as THREE.MeshStandardMaterial;
  const kept = material.userData.lit as {colour: number; strength: number} | undefined;
  const lit = kept ?? {colour: material.color.getHex(), strength: material.emissiveIntensity};
  material.userData.lit = lit;
  material.color.setHex(on ? lit.colour : UNLIT);
  material.emissiveIntensity = on ? lit.strength : 0;
  light.visible = on || !hide;
}

// ---------- pictures ----------
// Drawn once on a canvas and shared by every item that shows them; none where there is no page (the tests).

const pictures = new Map<string, THREE.CanvasTexture | null>();

function picture(
  key: string,
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture | null {
  if (pictures.has(key)) return pictures.get(key)!;
  let texture: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (context) {
      draw(context);
      texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
    }
  }
  pictures.set(key, texture);
  return texture;
}

/** A soft round glow, white at its middle: a halo, steam's base. */
function softDot(): THREE.CanvasTexture | null {
  return picture('soft-dot', 64, 64, context => {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  });
}

/** A puff of steam: soft all through, thickest a little off its middle, so puffs together read as one plume. */
function steamPuff(): THREE.CanvasTexture | null {
  return picture('steam', 128, 128, context => {
    const blobs: Array<[number, number, number, number]> = [
      [64, 64, 60, 0.32],
      [54, 58, 38, 0.18],
      [76, 70, 34, 0.14],
    ];
    for (const [x, y, radius, alpha] of blobs) {
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, `rgba(255,255,255,${alpha})`);
      gradient.addColorStop(0.45, `rgba(255,255,255,${alpha * 0.55})`);
      gradient.addColorStop(0.75, `rgba(255,255,255,${alpha * 0.18})`);
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 128, 128);
    }
  });
}

/** A bubble in water: a thin bright rim and a glint. */
function bubble(): THREE.CanvasTexture | null {
  return picture('bubble', 32, 32, context => {
    context.strokeStyle = 'rgba(255,255,255,0.9)';
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(16, 16, 12, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = 'rgba(255,255,255,0.8)';
    context.beginPath();
    context.arc(11, 11, 3, 0, Math.PI * 2);
    context.fill();
  });
}

/** A TV's picture: a lake under mountains at sunset, warm and calm, so it reads as a TV that is on from across the room. */
function tvPicture(): THREE.CanvasTexture | null {
  return picture('tv', 512, 288, context => {
    const sky = context.createLinearGradient(0, 0, 0, 170);
    sky.addColorStop(0, '#24407a');
    sky.addColorStop(0.55, '#c76b6a');
    sky.addColorStop(1, '#f6b45e');
    context.fillStyle = sky;
    context.fillRect(0, 0, 512, 170);
    const sun = context.createRadialGradient(330, 150, 0, 330, 150, 70);
    sun.addColorStop(0, 'rgba(255,240,200,1)');
    sun.addColorStop(0.2, 'rgba(255,214,140,0.9)');
    sun.addColorStop(1, 'rgba(255,190,110,0)');
    context.fillStyle = sun;
    context.fillRect(0, 60, 512, 120);
    const ridges: Array<[string, number, number, number]> = [
      ['#6c5a7c', 128, 34, 0.011],
      ['#4a3f63', 146, 26, 0.017],
      ['#2c2a45', 164, 18, 0.029],
    ];
    for (const [colour, base, height, frequency] of ridges) {
      context.fillStyle = colour;
      context.beginPath();
      context.moveTo(0, 175);
      for (let x = 0; x <= 512; x += 4) {
        const y =
          base - height * (0.6 * Math.sin(x * frequency + base) + 0.4 * Math.sin(x * frequency * 2.7 + 1.3));
        context.lineTo(x, y);
      }
      context.lineTo(512, 175);
      context.closePath();
      context.fill();
    }
    const lake = context.createLinearGradient(0, 170, 0, 288);
    lake.addColorStop(0, '#e59b62');
    lake.addColorStop(0.3, '#7d5b78');
    lake.addColorStop(1, '#1d2440');
    context.fillStyle = lake;
    context.fillRect(0, 170, 512, 118);
    context.fillStyle = 'rgba(255,226,170,0.55)';
    for (let row = 0; row < 14; row++) {
      const width = 60 - row * 3.5;
      context.fillRect(330 - width / 2 + Math.sin(row * 1.7) * 6, 176 + row * 7, width, 2);
    }
    const shade = context.createRadialGradient(256, 144, 120, 256, 144, 300);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.35)');
    context.fillStyle = shade;
    context.fillRect(0, 0, 512, 288);
  });
}

/** A monitor's picture: a desktop with a window open on it. */
function desktopPicture(): THREE.CanvasTexture | null {
  return picture('desktop', 512, 320, context => {
    const wallpaper = context.createLinearGradient(0, 0, 512, 320);
    wallpaper.addColorStop(0, '#3a5fa8');
    wallpaper.addColorStop(0.5, '#6a7fd0');
    wallpaper.addColorStop(1, '#c98bb6');
    context.fillStyle = wallpaper;
    context.fillRect(0, 0, 512, 320);
    context.fillStyle = 'rgba(255,255,255,0.12)';
    context.beginPath();
    context.ellipse(380, 250, 220, 90, -0.4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#f4f5f7';
    context.fillRect(70, 50, 300, 190);
    context.fillStyle = '#dfe2e8';
    context.fillRect(70, 50, 300, 22);
    context.fillStyle = '#c4c9d2';
    for (let line = 0; line < 7; line++) context.fillRect(90, 90 + line * 19, 160 + ((line * 53) % 90), 7);
    context.fillStyle = '#7fa6e8';
    context.fillRect(270, 90, 80, 60);
    context.fillStyle = 'rgba(20,22,30,0.55)';
    context.fillRect(150, 292, 212, 22);
    const icons = ['#f2b84b', '#5dbb7a', '#e8685f', '#62a8ef', '#b48be8'];
    icons.forEach((colour, index) => {
      context.fillStyle = colour;
      context.fillRect(162 + index * 40, 296, 14, 14);
    });
  });
}

/** Laundry tumbling in a drum, seen through its door: dark steel round it, clothes in it. */
function laundry(): THREE.CanvasTexture | null {
  return picture('laundry', 256, 256, context => {
    const drum = context.createRadialGradient(128, 128, 20, 128, 128, 128);
    drum.addColorStop(0, '#9aa3ab');
    drum.addColorStop(0.7, '#59626b');
    drum.addColorStop(1, '#1d2125');
    context.fillStyle = drum;
    context.fillRect(0, 0, 256, 256);
    context.fillStyle = 'rgba(20,24,28,0.5)';
    for (let ring = 1; ring < 4; ring++)
      for (let hole = 0; hole < 18; hole++) {
        const angle = (hole / 18) * Math.PI * 2 + ring;
        context.beginPath();
        context.arc(
          128 + Math.cos(angle) * ring * 32,
          128 + Math.sin(angle) * ring * 32,
          2.5,
          0,
          Math.PI * 2,
        );
        context.fill();
      }
    const clothes = ['#3e6fb5', '#f1efe9', '#c4473f', '#2f3d55', '#e8c35a', '#7aa9d6', '#f1efe9'];
    clothes.forEach((colour, index) => {
      const angle = (index / clothes.length) * Math.PI * 1.3 + 0.4;
      const reach = 58 + (index % 3) * 14;
      context.fillStyle = colour;
      context.beginPath();
      context.ellipse(
        128 + Math.cos(angle) * reach,
        128 + Math.sin(angle) * reach,
        34 - (index % 2) * 8,
        20 + (index % 3) * 4,
        angle + 0.6,
        0,
        Math.PI * 2,
      );
      context.fill();
    });
  });
}

/** Water in a washer's drum, seen through its door: clear at the top, blue and frothy at the bottom. */
function washWater(): THREE.CanvasTexture | null {
  return picture('wash-water', 128, 128, context => {
    const water = context.createLinearGradient(0, 50, 0, 128);
    water.addColorStop(0, 'rgba(160,205,235,0)');
    water.addColorStop(0.25, 'rgba(170,215,240,0.55)');
    water.addColorStop(1, 'rgba(90,150,200,0.75)');
    context.fillStyle = water;
    context.fillRect(0, 50, 128, 78);
    context.fillStyle = 'rgba(255,255,255,0.7)';
    for (let bubbleIndex = 0; bubbleIndex < 26; bubbleIndex++) {
      const x = (bubbleIndex * 37) % 128;
      const y = 66 + ((bubbleIndex * 19) % 14);
      context.beginPath();
      context.arc(x, y, 2 + (bubbleIndex % 3), 0, Math.PI * 2);
      context.fill();
    }
  });
}

/** A microwave's inside lit: warm walls, a plate turning, a bowl on it. */
function microwaveInside(): THREE.CanvasTexture | null {
  return picture('microwave', 256, 160, context => {
    const walls = context.createRadialGradient(128, 70, 10, 128, 80, 160);
    walls.addColorStop(0, '#fff1c2');
    walls.addColorStop(0.6, '#f0c66d');
    walls.addColorStop(1, '#a8752f');
    context.fillStyle = walls;
    context.fillRect(0, 0, 256, 160);
    context.fillStyle = 'rgba(255,255,255,0.45)';
    context.beginPath();
    context.ellipse(128, 132, 96, 16, 0, 0, Math.PI * 2);
    context.fill();
  });
}

/** A bowl on a microwave's plate, drawn apart so it can go round with the plate. */
function microwaveBowl(): THREE.CanvasTexture | null {
  return picture('microwave-bowl', 64, 40, context => {
    context.fillStyle = '#f7f4ee';
    context.beginPath();
    context.moveTo(4, 8);
    context.quadraticCurveTo(32, 50, 60, 8);
    context.closePath();
    context.fill();
    context.fillStyle = '#d9875a';
    context.beginPath();
    context.ellipse(32, 9, 27, 5, 0, 0, Math.PI * 2);
    context.fill();
  });
}

/** A radiant cooking zone glowing under dark glass: its coil's rings, red-orange, darker between them. */
function hotZone(): THREE.CanvasTexture | null {
  return picture('hot-zone', 128, 128, context => {
    const glow = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, 'rgba(255,90,40,0.95)');
    glow.addColorStop(0.8, 'rgba(230,50,20,0.85)');
    glow.addColorStop(1, 'rgba(200,30,10,0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, 128, 128);
    context.strokeStyle = 'rgba(80,10,5,0.45)';
    context.lineWidth = 3;
    for (let ring = 10; ring < 60; ring += 9) {
      context.beginPath();
      context.arc(64, 64, ring, 0, Math.PI * 2);
      context.stroke();
    }
  });
}

/** A gas burner's flame ring from above: small blue tongues round it. */
function gasFlame(): THREE.CanvasTexture | null {
  return picture('gas-flame', 128, 128, context => {
    for (let tongue = 0; tongue < 24; tongue++) {
      const angle = (tongue / 24) * Math.PI * 2;
      const x = 64 + Math.cos(angle) * 40;
      const y = 64 + Math.sin(angle) * 40;
      const gradient = context.createRadialGradient(x, y, 0, x, y, 14);
      gradient.addColorStop(0, 'rgba(170,215,255,0.95)');
      gradient.addColorStop(0.5, 'rgba(60,120,255,0.6)');
      gradient.addColorStop(1, 'rgba(40,80,255,0)');
      context.fillStyle = gradient;
      context.fillRect(x - 14, y - 14, 28, 28);
    }
  });
}

/** A warm glow, strongest in its middle and fading to its edges: a fire's on its hearth. */
function warmGlow(): THREE.CanvasTexture | null {
  return picture('warm-glow', 128, 128, context => {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,150,70,0.9)');
    gradient.addColorStop(0.55, 'rgba(255,130,60,0.45)');
    gradient.addColorStop(1, 'rgba(255,120,50,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  });
}

/** The light from an aquarium's lid falling through its water: bright under the lid, blue below. */
function tankLight(): THREE.CanvasTexture | null {
  return picture('tank-light', 64, 128, context => {
    const light = context.createLinearGradient(0, 0, 0, 128);
    light.addColorStop(0, 'rgba(235,250,255,0.95)');
    light.addColorStop(0.35, 'rgba(120,205,240,0.85)');
    light.addColorStop(1, 'rgba(40,120,190,0.8)');
    context.fillStyle = light;
    context.fillRect(0, 0, 64, 128);
  });
}

/** Inside a tower PC through its glass: violet and blue light, two fans. */
function pcInside(): THREE.CanvasTexture | null {
  return picture('pc-inside', 128, 256, context => {
    const light = context.createLinearGradient(0, 0, 0, 256);
    light.addColorStop(0, '#6a4dff');
    light.addColorStop(1, '#25c4ff');
    context.fillStyle = light;
    context.fillRect(0, 0, 128, 256);
    context.fillStyle = 'rgba(10,12,20,0.55)';
    context.fillRect(14, 120, 100, 60);
    context.fillRect(20, 196, 88, 18);
  });
}

/** A fan's blades as a blur while they spin, seen through a tower PC's glass. */
function fanBlur(): THREE.CanvasTexture | null {
  return picture('fan-blur', 64, 64, context => {
    const ring = context.createRadialGradient(32, 32, 6, 32, 32, 30);
    ring.addColorStop(0, 'rgba(255,255,255,0.9)');
    ring.addColorStop(0.3, 'rgba(200,190,255,0.35)');
    ring.addColorStop(0.95, 'rgba(160,150,255,0.6)');
    ring.addColorStop(1, 'rgba(160,150,255,0)');
    context.fillStyle = ring;
    context.fillRect(0, 0, 64, 64);
    context.fillStyle = 'rgba(30,30,50,0.5)';
    for (let blade = 0; blade < 7; blade++) {
      context.save();
      context.translate(32, 32);
      context.rotate((blade / 7) * Math.PI * 2);
      context.fillRect(6, -2, 22, 5);
      context.restore();
    }
  });
}

/** A display's digits, in its colour on its dark glass: drawn to the display's own shape. */
function digits(text: string, colour: string, aspect: number): THREE.CanvasTexture | null {
  const width = 256;
  const height = Math.max(32, Math.round(width / Math.max(0.5, aspect)));
  return picture(`digits:${text}:${colour}:${height}`, width, height, context => {
    context.fillStyle = '#000000';
    context.fillRect(0, 0, width, height);
    context.fillStyle = colour;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const size = Math.min(height * 0.72, (width / Math.max(1, text.length)) * 1.4);
    context.font = `600 ${size}px ui-monospace, Menlo, monospace`;
    context.fillText(text, width / 2, height / 2 + size * 0.04);
  });
}

// ---------- each model's on-look ----------

/** A display lit with its digits while on, over its dark glass. */
function showDigits(look: PowerLook, place: FacePlace, text: string, colour: number, css: string): void {
  const material = look.lit(colour, {
    picture: digits(text, css, place.w / place.h),
    strength: 1.2,
    off: SCREEN_OFF,
  });
  look.face(place.w, place.h, material, [place.x, place.y, place.z + 0.0008]);
}

/** A screen's picture while on; off, the builder's own dark screen shows. */
const screenLook =
  (image: () => THREE.CanvasTexture | null, strength: number): Dress =>
  (look, _item, spots) => {
    const screen = spots.screen;
    if (!screen) return;
    const material = look.lit(0xffffff, {picture: image(), strength, off: SCREEN_OFF, roughness: 0.15});
    look.whenOn(look.face(screen.w, screen.h, material, [screen.x, screen.y, screen.z + 0.0008]));
  };

/** Its own lights, a halo round them, and its display's digits: the look of a device that only lights up while on. */
const indicatorLook: Dress = (look, _item, spots) => {
  if (spots.halo) look.halo(spots.halo, spots.haloColour ?? 0x7fd9ff, 0.05, 0.7);
  if (spots.display) showDigits(look, spots.display, spots.displayText ?? '', 0x8fe0ff, '#9fe6ff');
  if (spots.strip) {
    const material = look.lit(0xfff1dc, {strength: 0.9});
    look.whenOn(
      look.face(spots.strip.w, spots.strip.h, material, [spots.strip.x, spots.strip.y, spots.strip.z]),
    );
  }
};

/** Flames in a firebox: tongues of fire that flicker, seen from any side. */
export function flame(): THREE.CanvasTexture | null {
  return picture('flame', 128, 256, context => {
    const tongues: Array<[number, number, number]> = [
      [64, 230, 1],
      [40, 236, 0.75],
      [90, 234, 0.8],
      [58, 238, 0.55],
    ];
    for (const [x, foot, tall] of tongues) {
      const top = foot - 200 * tall;
      const gradient = context.createLinearGradient(0, foot, 0, top);
      gradient.addColorStop(0, 'rgba(255,244,200,0.95)');
      gradient.addColorStop(0.25, 'rgba(255,190,80,0.9)');
      gradient.addColorStop(0.65, 'rgba(240,100,30,0.6)');
      gradient.addColorStop(1, 'rgba(200,60,20,0)');
      context.fillStyle = gradient;
      context.beginPath();
      context.moveTo(x - 26 * tall, foot);
      context.bezierCurveTo(x - 30 * tall, foot - 80 * tall, x - 4, top + 50 * tall, x, top);
      context.bezierCurveTo(x + 6, top + 60 * tall, x + 30 * tall, foot - 70 * tall, x + 26 * tall, foot);
      context.closePath();
      context.fill();
    }
  });
}

/** A fire burning along a firebox, 2 : 1: tongues torn by the draught out of a bed of embers. */
export function fire(): THREE.CanvasTexture | null {
  const width = 256;
  const height = 128;
  return picture('fire', width, height, context => {
    const pixels = context.createImageData(width, height);
    const {data} = pixels;
    const cell = (x: number, y: number): number => {
      const spread = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return spread - Math.floor(spread);
    };
    const smooth = (share: number): number => share * share * (3 - 2 * share);
    const noise = (x: number, y: number): number => {
      const [column, row] = [Math.floor(x), Math.floor(y)];
      const [across, down] = [smooth(x - column), smooth(y - row)];
      const over = cell(column, row) + (cell(column + 1, row) - cell(column, row)) * across;
      const under = cell(column, row + 1) + (cell(column + 1, row + 1) - cell(column, row + 1)) * across;
      return over + (under - over) * down;
    };
    for (let i = 0; i < width * height; i++) {
      const x = (i % width) / width;
      const up = 1 - Math.floor(i / width) / height;
      // the draught bends the tongues, more the higher they are
      const bent = x + (noise(x * 5 + 3, up * 3) - 0.5) * 0.16 * up;
      const tongue = 0.42 + 0.58 * noise(bent * 9, up * 0.9 + 4);
      const middle = 1 - Math.abs(2 * x - 1) ** 2.6;
      const torn = noise(bent * 16, up * 4.5 + 9) * 0.34;
      const heat = Math.max(0, Math.min(1, 1.55 * (tongue * middle - up * 0.92 - torn * up + 0.12)));
      const glow = Math.min(1, heat * 1.5);
      data[i * 4] = 255;
      data[i * 4 + 1] = 40 + 205 * glow ** 1.35;
      data[i * 4 + 2] = 8 + 165 * glow ** 3.4;
      data[i * 4 + 3] = 255 * smooth(Math.min(1, heat * 1.9));
    }
    context.putImageData(pixels, 0, 0);
  });
}

/** A heating display's picture: amber digits and a flame beside them (heating now), on its dark glass. */
function heatingDigits(text: string, aspect: number): THREE.CanvasTexture | null {
  const width = 384;
  const height = Math.max(48, Math.round(width / Math.max(0.5, aspect)));
  return picture(`heating:${text}:${height}`, width, height, context => {
    context.fillStyle = '#000000';
    context.fillRect(0, 0, width, height);
    const size = height * 0.74;
    context.fillStyle = '#ffb04a';
    context.textAlign = 'right';
    context.textBaseline = 'middle';
    context.font = `600 ${size}px ui-monospace, Menlo, monospace`;
    context.fillText(text, width * 0.66, height / 2 + size * 0.04);
    const flameX = width * 0.8;
    const foot = height * 0.84;
    const top = height * 0.14;
    const half = height * 0.24;
    const gradient = context.createLinearGradient(0, foot, 0, top);
    gradient.addColorStop(0, '#ffd27a');
    gradient.addColorStop(0.5, '#ff9a2e');
    gradient.addColorStop(1, '#ff6a1a');
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(flameX, foot);
    context.bezierCurveTo(flameX - half * 1.3, foot, flameX - half * 1.1, top + height * 0.3, flameX, top);
    context.bezierCurveTo(
      flameX + half * 0.5,
      top + height * 0.25,
      flameX + half * 1.4,
      foot - height * 0.2,
      flameX,
      foot,
    );
    context.fill();
  });
}

/** A water heater heating: its whole display lit amber, the water's temperature and a flame. */
const heatingLook: Dress = (look, _item, spots) => {
  const display = spots.display;
  if (!display) return;
  const material = look.lit(0xffb04a, {
    picture: heatingDigits(spots.displayText ?? '', display.w / display.h),
    strength: 1.3,
    off: SCREEN_OFF,
  });
  // in front of the model's own little light, whose place it takes
  look.face(display.w, display.h, material, [display.x, display.y, display.z + 0.0035]);
};

/** A soft glow round a rectangle, white (its material tints it), drawn to the rectangle's size, reaching `reach` metres out. */
function rimGlow(w: number, h: number, reach: number): THREE.CanvasTexture | null {
  // drawn for sizes in steps of 5 cm and reaches in steps of 1 cm, so items of about one size share one picture
  const step = 0.05;
  const width = Math.max(step, Math.round(w / step) * step);
  const height = Math.max(step, Math.round(h / step) * step);
  const out = Math.round(reach * 100) / 100;
  const pixelsPerMetre = 160;
  const canvasWidth = Math.round((width + 2 * out) * pixelsPerMetre);
  const canvasHeight = Math.round((height + 2 * out) * pixelsPerMetre);
  return picture(`rim-glow:${width}:${height}:${out}`, canvasWidth, canvasHeight, context => {
    const edge = out * pixelsPerMetre;
    // only the blur of a shape 2 cm bigger than the item, brightest right at its edges: the shape is drawn off the canvas and
    // its shadow thrown onto it, so no hard edge shows
    const grow = 0.02 * pixelsPerMetre;
    const away = canvasWidth + canvasHeight;
    context.shadowColor = '#ffffff';
    context.shadowBlur = edge * 0.8;
    context.shadowOffsetX = away;
    context.fillStyle = '#000000';
    const shapeWidth = width * pixelsPerMetre + 2 * grow;
    const shapeHeight = height * pixelsPerMetre + 2 * grow;
    // twice: one blur alone is too faint near the item
    for (let pass = 0; pass < 2; pass++)
      context.fillRect(edge - grow - away, edge - grow, shapeWidth, shapeHeight);
  });
}

/** How far an item's glow reaches out: 60 % of its size, within the bounds. */
function glowReach(size: number, [least, most]: [number, number]): number {
  return Math.min(most, Math.max(least, 0.6 * size));
}

/**
 * The sign that an appliance is on, seen from across the home: a soft glow round it, on the
 * wall round what hangs there (and round a fireplace), else on what it stands on (the floor, a worktop). None for what is on
 * day and night.
 */
export function aura(look: PowerLook, item: Item3d): void {
  if (ALWAYS_ON_MODELS.has(item.model)) return;
  const heater = supportsHeatingSignal(item.model);
  const rail = item.model === 'towelRail';
  const boiler = item.model === 'gasBoiler';
  const moisture = item.model === 'humidifier' || item.model === 'dehumidifier';
  const material = new THREE.MeshBasicMaterial({
    color: heater ? HEATER_RED : item.power?.icon === 'flame' ? 0xff8629 : ON_GLOW_COLOUR,
    transparent: true,
    opacity: ON_GLOW_OPACITY,
    depthWrite: false,
    toneMapped: false,
    // Adding light to a white tabletop washes out the colour of a small appliance.
    blending: moisture || heater ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  if (heater)
    look.onPower((_on, power) => {
      material.opacity = (rail || boiler ? 0.2 : 0.4) * (power ? heatLevel(power) : 1);
    });
  if (item.model === 'purifier')
    look.onPower((_on, power) => {
      const fan = power?.fan;
      material.opacity = ON_GLOW_OPACITY * (quietPurifier(fan) ? 0.18 : 0.64);
    });
  if (moisture)
    look.onPower((_on, power) => {
      const humidity = power?.humidity;
      if (item.model === 'dehumidifier' && humidity) {
        material.color.set(dehumidifierAccent(humidity.action));
        material.opacity = humidity.action === 'drying' ? 0.88 : 0.42;
        if (humidity.mode?.toLowerCase() === 'sleep') material.opacity *= 0.45;
        return;
      }
      const active = !humidity || humidity.action === 'humidifying' || humidity.action === 'drying';
      material.opacity = (active ? 0.62 : 0.28) + (humidity?.level ?? 0.5) * 0.35;
    });
  const hung = HUNG_MODELS.has(item.model) && zOf(item) > HUNG_ABOVE_M;
  let glow: THREE.Mesh;
  if (hung || GLOW_ON_WALL_MODELS.has(item.model)) {
    const height = heater && !rail && !boiler ? Math.min(0.12, item.h) : item.h;
    const reach = heater ? 0.25 : glowReach(Math.max(item.w, height), ON_GLOW_WALL_REACH_M);
    const upright = rail && item.v !== 'snake';
    const width = upright ? 0.065 : item.w;
    material.map = rimGlow(width, height, reach);
    // on the wall behind it: a hair in front of the wall's face, as an item stands 3 mm off it (layout.ts snapToWall)
    const onWall = -item.d / 2 + (heater ? 0.003 : -0.0015);
    const x = upright ? item.w / 2 - RAIL_INSET : 0;
    glow = look.face(width + 2 * reach, height + 2 * reach, material, [x, item.h - height / 2, onWall]);
    // Let the reflection rise with the lit part of the rail without rebuilding the blur texture.
    if (rail)
      look.onPower((_on, power) => {
        const lit = height * ((power?.valve?.position ?? 100) / 100);
        glow.scale.y = (lit + 2 * reach) / (height + 2 * reach);
        glow.position.y = lit / 2;
      });
  } else {
    const reach = moisture ? 0.36 : glowReach(Math.max(item.w, item.d), ON_GLOW_FLOOR_REACH_M);
    material.map = rimGlow(item.w, item.d, reach);
    glow = look.face(item.w + 2 * reach, item.d + 2 * reach, material, [0, 0.003, 0], 'up');
  }
  glow.geometry.addEventListener('dispose', () => material.dispose());
  glow.renderOrder = 2;
  look.whenOn(glow);
}

// The signal is part of the appliance. On a switch the whole light shines softly.
// Where HA knows the speed, the length of the bright part follows it.
const INTAKE_LIGHT = 0x58f5c3;
function drawIntake(look: PowerLook, item: PoweredItem, height: number): void {
  const flow = intakeFlow(item.model === 'extractor', item.w, item.d, height);
  look.whenOn(flow.mesh);
  look.every(flow.step);
}

function intakeIndicator(look: PowerLook, item: PoweredItem): void {
  const light = new THREE.MeshBasicMaterial({color: INTAKE_LIGHT, toneMapped: false});
  const segments = 120;
  const wall = item.model === 'extractor';
  const radius = Math.min(item.w, item.h) * 0.425;
  const width = item.w * 0.56;
  const geometry = wall
    ? new THREE.RingGeometry(radius * 0.95, radius * 1.025, segments, 1, -Math.PI * 0.5, Math.PI * 2)
    : new THREE.PlaneGeometry(width, 0.014);
  const mark = look.whenOn(new THREE.Mesh(geometry, light));
  mark.raycast = noHit;
  if (wall) mark.position.set(0, item.h / 2, item.d * 0.414);
  else {
    const front = item.d / 2 + 0.002;
    mark.position.set(0, 0.027, front);
    const readout = new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, toneMapped: false});
    const display = look.face(0.081, 0.034, readout, [item.w * 0.385, 0.027, front]);
    look.onPower((on, power) => {
      const speed = power?.speed;
      display.visible = on && speed != null;
      if (!display.visible || speed == null) return;
      const percent = Math.round(speed * 100);
      readout.map = picture('hood-speed:' + percent, 162, 68, context => {
        context.fillStyle = '#dafff3';
        context.font = '600 54px system-ui, sans-serif';
        context.textAlign = 'center';
        context.fillText(percent + '%', 81, 53, 155);
      });
    });
    const touch = new THREE.MeshBasicMaterial({
      map: picture('hood-fan', 64, 64, context => {
        context.fillStyle = 'white';
        context.beginPath();
        context.arc(32, 32, 6, 0, Math.PI * 2);
        context.fill();
        context.translate(32, 32);
        for (let blade = 0; blade < 3; blade++) {
          context.rotate((2 * Math.PI) / 3);
          context.beginPath();
          context.ellipse(17, 0, 12, 7, -0.4, 0, 2 * Math.PI);
          context.fill();
        }
      }),
      color: 0xbfffea,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    look.whenOn(look.face(0.031, 0.031, touch, [-item.w * 0.385, 0.027, front]));
    const track = new THREE.MeshBasicMaterial({color: 0x39434b, toneMapped: false});
    look.face(width, 0.014, track, [0, 0.027, item.d / 2 + 0.0017]);
    const edge = new THREE.MeshBasicMaterial({color: 0xffe3b2, toneMapped: false});
    look.whenOn(look.face(item.w * 0.88, 0.006, edge, [0, 0.004, item.d / 2 + 0.002]));
  }
  look.onPower((_on, power) => {
    const speed = power?.speed;
    const amount = speed ?? 1;
    light.color.setHex(speed == null ? 0x43dcab : INTAKE_LIGHT);
    if (wall) geometry.setDrawRange(0, Math.ceil(segments * amount) * 6);
    else {
      mark.scale.x = amount;
      mark.position.x = ((amount - 1) * width) / 2;
    }
  });
}

/** The on-looks, by model. A model without one shows its switch's icon over it (scene.ts). */
const DRESSES: Record<string, Dress> = {
  kettle(look, _item, spots) {
    const kettle = spots.kettle;
    if (!kettle) return;
    const ring = look.lit(0x3fa2ff, {strength: 1.6});
    const torus = new THREE.Mesh(new THREE.TorusGeometry(kettle.ring.r, 0.0022, 6, 64), ring);
    torus.rotation.x = Math.PI / 2;
    torus.position.set(kettle.ring.x, kettle.ring.y, 0);
    look.whenOn(torus);
    look.halo([kettle.ring.x, kettle.ring.y + 0.004, kettle.ring.r * 0.9], 0x3fa2ff, 0.09, 0.45);
    if (kettle.gauge) {
      const lit = look.lit(0x58b8ff, {strength: 1.1, off: 0x1f2a33, roughness: 0.15});
      const gauge = new THREE.Mesh(kettle.gauge.geometry, lit);
      gauge.position.set(kettle.gauge.x, kettle.gauge.y, 0);
      gauge.scale.set(1.006, 1, 1.006);
      look.whenOn(gauge);
    }
    if (kettle.water) {
      const water = kettle.water;
      const lit = look.lit(0x3d9dff, {strength: 0.75, opacity: 0.5, off: 0x9cc9e0});
      lit.side = THREE.DoubleSide;
      const glowing = new THREE.Mesh(water.geometry, lit);
      glowing.position.set(water.x, water.y, 0);
      glowing.scale.set(1.004, 1, 1.004);
      look.whenOn(glowing);
      look.puffs([water.x, water.y + 0.01, 0], {
        count: 12,
        rise: water.height - 0.015,
        seconds: 1.4,
        size: 0.005,
        grow: 0.004,
        drift: water.radius * 0.6,
        opacity: 0.9,
        texture: bubble(),
      });
    }
    if (spots.steam)
      look.puffs(spots.steam, {
        count: 16,
        rise: 0.32,
        seconds: 2.4,
        size: 0.03,
        grow: 0.16,
        drift: 0.045,
        opacity: 0.55,
        texture: steamPuff(),
      });
  },
  // on day and night: its lights lit and steady, so the 3D is not drawn again and again for it
  router(look, _item, spots) {
    if (spots.halo) look.halo(spots.halo, spots.haloColour ?? 0x6fe08a, 0.045, 0.6);
  },
  tv: screenLook(tvPicture, 0.95),
  monitor: screenLook(desktopPicture, 0.9),
  coffee(look, _item, spots) {
    indicatorLook(look, _item, spots);
    if (spots.steam)
      look.puffs(spots.steam, {
        count: 10,
        rise: 0.15,
        seconds: 2,
        size: 0.025,
        grow: 0.07,
        drift: 0.02,
        opacity: 0.45,
        texture: steamPuff(),
        // a coffee machine may stay on all morning
        still: true,
      });
  },
  washer: laundryLook,
  dryer: laundryLook,
  dishwasher(look, item, spots) {
    indicatorLook(look, item, spots);
    // the spot of light it throws on the floor while it runs
    const material = new THREE.MeshBasicMaterial({
      map: softDot(),
      color: 0xff4436,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      toneMapped: false,
    });
    const floor = -zOf(item) + 0.002;
    look.whenOn(look.face(0.09, 0.09, material, [item.w * 0.25, floor, item.d / 2 + 0.07], 'up'));
  },
  towelRail: heaterLook,
  radiator: heaterLook,
  convector: heaterLook,
  thermostat: thermostatLook,
  dehumidifier: dehumidifierLook,
  extractor(look, item, spots) {
    // Keep the five blades distinct at the dashboard's usual 24 frames per second.
    if (spots.rotor) look.turn(spots.rotor, 'z', 1.55);
    intakeIndicator(look, item);
    drawIntake(look, item, item.h);
  },
  ventGrille(look, item) {
    // Three short streams leave the louvers and bend down into the room.
    const material = new THREE.MeshBasicMaterial({
      color: 0x62dacf,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
    });
    for (const offset of [-0.3, 0, 0.3]) {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(offset * item.w, item.h * 0.54, item.d / 2),
        new THREE.Vector3(offset * item.w, item.h * 0.54, 0.36),
        new THREE.Vector3(offset * item.w * 1.3, -0.28, 0.62),
      );
      for (let i = 0; i < 4; i++) {
        const bead = look.whenOn(new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), material));
        bead.raycast = noHit;
        let phase = i / 4;
        curve.getPoint(phase, bead.position);
        look.every(seconds => {
          phase = (phase + seconds * 0.68) % 1;
          curve.getPoint(phase, bead.position);
          bead.scale.setScalar(Math.sin(phase * Math.PI));
        });
      }
    }
  },
  fan(look, _item, spots) {
    if (spots.rotor) look.turn(spots.rotor, 'z', 2.2);
  },
  hood(look, item, spots) {
    intakeIndicator(look, item);
    const lamps = spots.lamps ?? [];
    const lamp = look.lit(0xfff3dc, {strength: 1.4});
    for (const at of lamps) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.022, 20), lamp);
      disc.rotation.x = Math.PI / 2;
      disc.position.set(at[0], at[1] - 0.0008, at[2]);
      disc.raycast = noHit;
      look.parts.add(disc);
      look.halo([at[0], at[1] - 0.02, at[2]], 0xffe7bd, 0.12, 0.6);
    }
    // Leave room for the hob and its grate under the working light.
    const worktopBelow = zOf(item) - WORKTOP_HEIGHT_M;
    if (worktopBelow < 0.3) return;
    const pool = new THREE.MeshBasicMaterial({
      map: softDot(),
      color: 0xfff0d2,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    look.whenOn(look.face(item.w * 1.24, item.d * 1.1, pool, [0, -worktopBelow + 0.038, item.d * 0.1], 'up'));
    drawIntake(look, item, worktopBelow);
  },
  microwave(look, item, spots) {
    indicatorLook(look, item, spots);
    const window = spots.window;
    if (!window) return;
    const inside = look.lit(0xffffff, {picture: microwaveInside(), strength: 0.85, off: SCREEN_OFF});
    look.whenOn(look.face(window.w, window.h, inside, [window.x, window.y, window.z + 0.0008]));
    const bowlMaterial = new THREE.MeshBasicMaterial({
      map: microwaveBowl(),
      transparent: true,
      depthWrite: false,
    });
    const bowl = look.whenOn(
      look.face(window.w * 0.3, window.h * 0.32, bowlMaterial, [
        window.x,
        window.y - window.h * 0.2,
        window.z + 0.0016,
      ]),
    );
    let time = 0;
    look.every(seconds => {
      time += seconds;
      bowl.position.x = window.x + Math.sin(time * 0.9) * window.w * 0.12;
    });
  },
  stove(look, _item, spots) {
    const hob = spots.hob;
    if (!hob) return;
    // two zones on: the front left and the back right, as a hob is used
    const zones = [hob.zones[2], hob.zones[1]].filter(Boolean);
    for (const zone of zones) {
      const material = new THREE.MeshBasicMaterial({
        map: hob.gas ? gasFlame() : hotZone(),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: hob.gas ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const size = zone.r * (hob.gas ? 2.3 : 2);
      look.whenOn(look.face(size, size, material, [zone.x, hob.y + (hob.gas ? 0.03 : 0.0012), zone.z], 'up'));
    }
  },
  purifier: purifierLook,
  humidifier(look, item, spots) {
    indicatorLook(look, item, spots);
    // A solid band around the lid stays legible from above, on a dark floor and in direct light.
    const radius = Math.min(item.w, item.d) / 2;
    const band = new THREE.MeshBasicMaterial({toneMapped: false});
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.84, radius * 0.125, 10, 48), band);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = item.h * 0.89;
    ring.raycast = noHit;
    look.parts.add(ring);
    const low = new THREE.Color(0x00af64);
    const high = new THREE.Color(0x58ffa3);
    look.onPower((on, power) => {
      const humidity = power?.humidity;
      if (on) band.color.lerpColors(low, high, humidity?.level ?? 0.5);
      else band.color.setHex(UNLIT);
    });
    if (spots.steam)
      look.puffs(spots.steam, {
        mist: true,
        count: 16,
        rise: 0.58,
        seconds: 2.7,
        size: 0.075,
        grow: 0.24,
        drift: 0.075,
        opacity: 0.9,
        texture: softDot(),
      });
  },
  fridge: indicatorLook,
  freezer: indicatorLook,
  waterHeater: heatingLook,
  gasBoiler: boilerLook,
  aquarium(look, _item, spots) {
    const tank = spots.tank;
    if (!tank) return;
    // its lamp lights the water: bright under the lid and blue below, seen behind its plants and fish
    const material = new THREE.MeshBasicMaterial({
      map: tankLight(),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      toneMapped: false,
    });
    // a little in from its back glass, behind the plants (they stand 8 cm in)
    look.whenOn(look.face(tank.w, tank.h, material, [tank.x, tank.y, tank.z - tank.d / 2 + 0.035]));
    look.puffs([tank.x + tank.w * 0.38, tank.y - tank.h / 2 + 0.03, tank.z], {
      count: 10,
      rise: tank.h - 0.05,
      seconds: 2.4,
      size: 0.006,
      grow: 0.004,
      drift: 0.012,
      opacity: 0.85,
      texture: bubble(),
      // on day and night
      still: true,
    });
  },
  fireplace(look, item, spots) {
    // the builder's flames give way to flames that flicker; the fire, its glow on the hearth
    look.hideOwnLightsWhenOff();
    for (const cone of look.ownLights) look.parts.remove(cone);
    const box = spots.firebox;
    if (box) {
      const material = new THREE.SpriteMaterial({
        map: flame(),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
      });
      const flames: THREE.Sprite[] = [];
      const tongues: Array<[number, number]> = [
        [-0.18, 0.8],
        [0.04, 1],
        [0.22, 0.75],
      ];
      for (const [across, tall] of tongues) {
        const sprite = new THREE.Sprite(material);
        sprite.raycast = noHit;
        sprite.userData.tall = tall;
        sprite.position.set(box.x + across * box.w, box.y, box.z);
        flames.push(look.whenOn(sprite));
      }
      let time = 0;
      const flicker = (seconds: number): void => {
        time += seconds;
        flames.forEach((sprite, index) => {
          const height = box.h * 0.62 * (sprite.userData.tall as number);
          const lively =
            1 + 0.1 * Math.sin(time * (8 + index * 2.3) + index) + 0.05 * Math.sin(time * 21 + index * 4);
          sprite.scale.set(box.w * 0.42, height * lively, 1);
          sprite.position.y = box.y + 0.04 + (height * lively) / 2;
        });
      };
      flicker(0);
      look.every(flicker);
    }
    const glow = new THREE.MeshBasicMaterial({
      map: warmGlow(),
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    });
    look.whenOn(look.face(item.w * 1.1, item.d * 1.6, glow, [0, 0.004, item.d / 2 + 0.1], 'up'));
    if (spots.halo) look.halo(spots.halo, 0xff9a4a, item.w * 0.5, 0.35);
  },
  // on day and night: lit and steady
  netRack: indicatorLook,
  pcTower(look, item, spots) {
    const glass = spots.sideGlass;
    if (!glass) return;
    const inside = look.lit(0xffffff, {picture: pcInside(), strength: 0.8, off: 0x111214});
    look.whenOn(look.face(glass.d, glass.h, inside, [glass.x, glass.y, glass.z], 'side'));
    const fanMaterial = new THREE.MeshBasicMaterial({
      map: fanBlur(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    for (const height of [0.72, 0.42]) {
      const fanMiddle: Spot = [
        glass.x + 0.0008,
        glass.y - glass.h / 2 + glass.h * height,
        glass.z - glass.d * 0.28,
      ];
      const fan = look.face(0.1, 0.1, fanMaterial, fanMiddle, 'side');
      // as a blur: a computer may be on all day
      look.whenOn(fan);
    }
    indicatorLook(look, item, spots);
  },
  printer: indicatorLook,
  speaker: indicatorLook,
  soundbar: indicatorLook,
};

/** A washer's or a dryer's door lit from inside, its laundry turning (a washer's in water), its display counting down. */
function laundryLook(look: PowerLook, item: PoweredItem, spots: PowerSpots): void {
  indicatorLook(look, item, spots);
  const door = spots.door;
  if (!door) return;
  const material = look.lit(0xffffff, {picture: laundry(), strength: 0.75, off: 0x2d3a44});
  const drum = look.whenOn(new THREE.Mesh(new THREE.CircleGeometry(door.r, 48), material));
  drum.position.set(door.x, door.y, door.z + 0.0008);
  drum.raycast = noHit;
  look.turn(drum, 'z', 0.7);
  if (!door.water) return;
  const waterMaterial = new THREE.MeshBasicMaterial({map: washWater(), transparent: true, depthWrite: false});
  const water = look.whenOn(new THREE.Mesh(new THREE.CircleGeometry(door.r, 48), waterMaterial));
  water.position.set(door.x, door.y, door.z + 0.0016);
  water.raycast = noHit;
}

/**
 * Dresses a built model (its parts in inner, before they are merged) for the switch that powers it: setPower(on) shows it on
 * or off, tickPower(seconds) moves what moves while it is on (only when something does).
 */
export function dressForPower(inner: THREE.Group, item: PoweredItem): void {
  const dress = DRESSES[item.model];
  if (!dress) return;
  const spots = (inner.userData.powerSpots ?? {}) as PowerSpots;
  const look = new PowerLook(inner);
  dress(look, item, spots);
  if (item.model !== 'thermostat') aura(look, item);
  look.set(false);
  inner.userData.setPower = look.set.bind(look);
  if (look.moves()) inner.userData.tickPower = (seconds: number): void => look.step(seconds);
}
