// Most of the time a wall control is only a few pixels wide. Use one mesh for its
// silhouette. Only a close view needs the working parts and high resolution glass.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {byId, hexOf, zOf} from './catalog.ts';
import type {Item3d} from './furniture3d.ts';
import {climateModels} from './climate-models.ts';
import {boilerDimensions, boilerOverview} from './boiler-display.ts';
import {supportsHeatingSignal} from './radiator.ts';
import {ladderBars, railSurface, RAIL_INSET, RAIL_RADIUS} from './towel-rail.ts';
import {convectorDimensions, heaterOverview, HEATER_HEADER, HEATER_RED} from './radiator-display.ts';
import {PowerLook, aura, flame} from './power-looks.ts';
import {paintThermostat, thermostatAccent} from './thermostat-display.ts';
import type {SwitchPower} from './switches.ts';

const models = new Set(['climate', 'fan', 'humidifier'].flatMap(domain => climateModels({domain})));
export function hasClimateDetail(item: Item3d): boolean {
  return !!item.power && models.has(item.model) && item.model !== 'floorHeat';
}

export type ClimateLevel = 'hidden' | 'small' | 'static' | 'full';
const READOUT_PX = 20;
const MOTION_PX = 100;
// On a big screen a fireplace passes 100 pixels with the whole home in view, and its flame would keep the picture redrawn
// all day: the full model also has to take an eighth of the view's shorter side, as it does once a room is looked at.
const MOTION_SHARE = 1 / 8;
/** How much of a climate appliance to draw at its size on the screen; `viewSide` is the view's shorter side, pixels. */
export function climateLevel(pixels: number, visible: boolean, viewSide: number): ClimateLevel {
  if (!visible) return 'hidden';
  if (pixels < READOUT_PX) return 'small';
  return pixels <= Math.max(MOTION_PX, viewSide * MOTION_SHARE) ? 'static' : 'full';
}

const glass = 0x162431;
const casing = new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.55});

// Preserve the outline, finish and main openings. Grilles, pipe bends and chamfers
// on the full models can each cost more triangles than this entire mesh.
function body(item: Item3d): THREE.Mesh {
  const {w, h, d, model} = item;
  const entry = byId(model);
  const variant = item.v ?? entry?.vars?.[0][0];
  const shell = hexOf(item.color ?? entry?.color);
  const pieces: THREE.BufferGeometry[] = [];
  function add(shape: THREE.BufferGeometry, color: number, x: number, y: number, z: number): void {
    const tint = new THREE.Color(color);
    const count = shape.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
    shape.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    pieces.push(shape.translate(x, y, z));
  }
  function box(width: number, height: number, depth: number, y: number, color = shell, x = 0, z = 0): void {
    add(new THREE.BoxGeometry(width, height, depth), color, x, y, z);
  }
  function disc(radius: number, depth: number, y: number, z: number, color: number): void {
    add(new THREE.CylinderGeometry(radius, radius, depth, 20).rotateX(Math.PI / 2), color, 0, y, z);
  }
  function blades(radius: number, y: number, z: number): void {
    for (let i = 0; i < 5; i++) {
      const angle = (2 * Math.PI * i) / 5;
      const blade = new THREE.CircleGeometry(radius * 0.42, 7).scale(1, 0.43, 1).rotateZ(angle + 0.36);
      add(blade, 0xb7c7d3, radius * 0.49 * Math.cos(angle), y + radius * 0.49 * Math.sin(angle), z);
    }
  }
  const radius = Math.min(w, d) / 2;
  switch (model) {
    case 'thermostat':
      disc(Math.min(w, h) / 2, d, h / 2, 0, shell);
      break;
    case 'humidifier':
    case 'purifier': {
      const purifier = model === 'purifier';
      add(new THREE.CylinderGeometry(radius, radius, h, 20), shell, 0, h / 2, 0);
      add(
        new THREE.CylinderGeometry(radius * 1.01, radius * 1.01, h * (purifier ? 0.32 : 0.06), 20),
        glass,
        0,
        h * (purifier ? 0.74 : 0.87),
        0,
      );
      add(new THREE.CylinderGeometry(radius * 0.87, radius * 0.87, 0.002, 20), glass, 0, h, 0);
      break;
    }
    case 'fan': {
      const head = Math.min(w * 0.48, h * 0.28);
      add(new THREE.CylinderGeometry(radius * 0.85, radius * 0.85, h * 0.025, 16), shell, 0, h * 0.013, 0);
      box(w * 0.08, h - head, w * 0.08, (h - head) / 2);
      disc(head, d * 0.25, h - head, 0, 0x637580);
      blades(head, h - head, d * 0.14);
      disc(head * 0.24, d * 0.3, h - head, 0, shell);
      break;
    }
    case 'extractor':
      box(w, h, d, h / 2);
      disc(Math.min(w, h) * 0.42, 0.005, h / 2, d / 2, glass);
      blades(Math.min(w, h) * 0.42, h / 2, d / 2 + 0.003);
      break;
    case 'hood': {
      box(w * 0.43, h, d * 0.53, h / 2, shell, 0, -d * 0.235);
      box(w, h * 0.07, d, h * 0.035);
      if (variant === 'slant')
        add(new THREE.BoxGeometry(w, h * 0.5, d * 0.08).rotateX(0.52), glass, 0, h * 0.27, d * 0.21);
      else
        add(
          new THREE.CylinderGeometry(0.26, 0.7, 0.19, 4).rotateY(Math.PI / 4).scale(w, h, d),
          shell,
          0,
          h * 0.16,
          0,
        );
      break;
    }
    case 'gasBoiler': {
      const {base, top, band, y} = boilerDimensions(w, h, variant);
      box(w, top - base, d, (top + base) / 2);
      if (base) box(w - 0.04, base, d - 0.04, base / 2, glass);
      else
        box(
          0.09,
          h - top,
          Math.min(d * 0.75, 0.18),
          (h + top) / 2,
          shell,
          0,
          -d / 2 + Math.min(d * 0.75, 0.18) / 2,
        );
      add(new THREE.PlaneGeometry(w, band), glass, 0, y, d / 2 + 0.003);
      add(new THREE.PlaneGeometry(w, band * 0.32), glass, 0, y - band * 0.34, d / 2 + 0.005);
      break;
    }
    case 'towelRail': {
      if (variant === 'snake') {
        add(railSurface(w, h, d, true, 'overview').geometry, shell, 0, 0, 0);
      } else {
        const z = d / 2 - RAIL_INSET;
        const bar = 2 * RAIL_RADIUS;
        for (const side of [-1, 1]) box(bar, h, bar, h / 2, shell, side * (w / 2 - RAIL_INSET), z);
        for (const y of ladderBars(h)) box(w - 2 * RAIL_INSET, 0.022, 0.022, y, shell, 0, z);
      }
      break;
    }
    case 'radiator': {
      const fins = h - HEATER_HEADER;
      if (variant === 'sections') {
        const count = Math.max(4, Math.round(w / 0.08));
        for (let i = 0; i < count; i++)
          box((w * 0.91) / count, fins, d, fins / 2, shell, w * ((i + 0.5) / count - 0.5));
      } else box(w, fins, d, fins / 2);
      box(w, HEATER_HEADER, d, h - HEATER_HEADER / 2);
      break;
    }
    case 'convector': {
      const {feet, width, outlet} = convectorDimensions(w, h, variant);
      const body = h - feet - HEATER_HEADER;
      box(w, body, d, feet + body / 2);
      box(w, HEATER_HEADER, d, h - HEATER_HEADER / 2);
      add(new THREE.PlaneGeometry(width, outlet), glass, 0, h - HEATER_HEADER - outlet / 2, d / 2 + 0.002);
      if (feet) for (const side of [-1, 1]) box(0.035, feet, d, feet / 2, shell, w * 0.35 * side);
      break;
    }
    case 'fireplace':
      box(w * 0.94, h, d * 0.9, h / 2);
      box(w, h * 0.08, d, h * 0.96);
      box(w * 0.73, h * 0.66, 0.006, h * 0.45, glass, 0, d * 0.45);
      break;
    case 'dehumidifier':
      box(w, h, d, h / 2);
      box(w * 0.88, h * 0.31, 0.004, h * 0.2, 0x8698a4, 0, d / 2);
      for (let i = 0; i < 3; i++) box(w * 0.8, h * 0.021, 0.003, h * (0.39 + i * 0.04), glass, 0, d / 2);
      break;
    case 'ventGrille':
      box(w, h, d, h / 2);
      for (let i = 1; i <= 4; i++) box(w * 0.86, h * 0.09, 0.003, (h * i) / 5, glass, 0, d / 2);
      break;
    default:
      box(w, h, d, h / 2);
      box(w * 0.42, h * 0.12, 0.003, h * 0.27, glass, 0, d / 2);
  }
  const mesh = new THREE.Mesh(mergeGeometries(pieces), casing);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// The small dot needs no canvas. The middle view gets a single, static readout.
function indicator(look: PowerLook, item: Item3d): (power: SwitchPower, readable: boolean) => void {
  const {model, w, h, d} = item;
  const dial = model === 'thermostat';
  if (model === 'fireplace') {
    const material = new THREE.MeshBasicMaterial({
      map: flame(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const fire = look.whenOn(look.face(w * 0.58, h * 0.46, material, [0, h * 0.36, d * 0.46 + 0.004]));
    fire.geometry.addEventListener('dispose', () => material.dispose());
    return () => {};
  }
  const round = model === 'purifier' || model === 'humidifier';
  if (!dial && !round && model !== 'dehumidifier') {
    const heating = item.power?.icon === 'flame';
    const material = new THREE.MeshBasicMaterial({color: heating ? 0xff9d46 : 0x5bffce, toneMapped: false});
    const fan = model === 'fan';
    const y = fan ? h - Math.min(w * 0.48, h * 0.28) : h * (heating ? 0.8 : 0.05);
    const z = fan ? d * 0.16 : d / 2 + 0.004;
    const strip = look.whenOn(
      look.face(
        w * (heating ? 0.2 : fan ? 0.16 : 0.65),
        h * (heating ? 0.055 : fan ? 0.04 : 0.065),
        material,
        [heating ? w * 0.32 : 0, y, z],
      ),
    );
    strip.geometry.addEventListener('dispose', () => material.dispose());
    if (!heating && !fan)
      look.onPower((_on, power) => {
        const speed = power?.speed;
        strip.scale.x = Math.max(0.2, speed ?? 1);
      });
    return () => {};
  }
  const size = Math.min(w, h) * 0.92;
  const width = round ? Math.min(w, d) : w;
  const geometry = dial
    ? new THREE.CircleGeometry(size / 2, 24)
    : round
      ? new THREE.CylinderGeometry(width * 0.51, width * 0.51, h * 0.31, 16, 1, true, -1.1, 2.2)
      : new THREE.PlaneGeometry(w * 0.68, h * 0.32);
  const material = new THREE.MeshBasicMaterial({toneMapped: false});
  const screen = new THREE.Mesh(geometry, material);
  screen.position.set(0, h * (dial ? 0.5 : round ? 0.74 : 0.67), round ? 0 : d / 2 + 0.001);
  look.parts.add(screen);
  let texture: THREE.CanvasTexture | undefined;
  let last = '';
  geometry.addEventListener('dispose', () => {
    material.dispose();
    texture?.dispose();
  });
  return (power, readable) => {
    const state = power.thermostat;
    const percent =
      power.humidity?.target ?? (power.speed == null ? undefined : Math.round(power.speed * 100));
    const digits = readable && (dial ? !!state : power.ok && power.on && percent != null);
    const key = digits ? JSON.stringify(state ?? percent) : '';
    if (digits && key !== last && typeof document !== 'undefined') {
      if (!texture) {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = dial ? 160 : 80;
        texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
      }
      const context = texture.image.getContext('2d');
      if (context) {
        if (state) paintThermostat(context, state);
        else {
          context.fillStyle = '#162431';
          context.fillRect(0, 0, 160, 80);
          context.fillStyle = '#f6ffff';
          context.font = '600 64px system-ui,sans-serif';
          context.textAlign = 'center';
          context.fillText(percent + '%', 80, 62, 154);
        }
        texture.needsUpdate = true;
      }
    }
    last = key;
    const map = digits && texture ? texture : null;
    if (material.map !== map) {
      material.map = map;
      material.needsUpdate = true;
    }
    if (map) material.color.setHex(0xffffff);
    else if (!power.ok) material.color.setHex(0xff875b);
    else if (state?.on) material.color.set(thermostatAccent(state));
    else if (!power.on) material.color.setHex(glass);
    else material.color.setHex(power.humidity?.action === 'idle' ? 0xffbf60 : 0x4bdba8);
  };
}

// At room scale keep the direction of the heat visible on the single silhouette mesh.
function railOverview(geometry: THREE.BufferGeometry, item: Item3d): (power: SwitchPower) => void {
  const {position, uv, color} = geometry.attributes;
  const base = new THREE.Color().fromBufferAttribute(color, 0);
  const tint = base.clone();
  let last: number | undefined;
  return power => {
    const fill = !power.ok ? -1 : power.on ? (power.valve?.position ?? 100) / 100 : 0;
    if (fill === last) return;
    last = fill;
    const accent = new THREE.Color(fill < 0 ? 0xb197ec : HEATER_RED);
    for (let i = 0; i < position.count; i++) {
      const level = item.v === 'snake' ? uv.getX(i) : position.getY(i) / item.h;
      let amount = 0;
      if (fill < 0 && Math.abs(level - 0.5) < 0.12) amount = 1;
      if (fill > 0) amount = THREE.MathUtils.smoothstep(fill - level, -0.12, 0.04);
      tint.copy(base).lerp(accent, amount * 0.85);
      color.setXYZ(i, tint.r, tint.g, tint.b);
    }
    color.needsUpdate = true;
  };
}

function overview(item: Item3d, root: THREE.Group): (power: SwitchPower, readable: boolean) => void {
  root.position.y = zOf(item);
  if (item.mx) root.scale.x = -1;
  const look = new PowerLook(root);
  const shell = body(item);
  root.add(shell);
  if (item.model !== 'thermostat') aura(look, item);
  const display =
    item.model === 'gasBoiler'
      ? boilerOverview(shell.geometry, item)
      : item.model === 'towelRail'
        ? railOverview(shell.geometry, item)
        : supportsHeatingSignal(item.model)
          ? heaterOverview(shell.geometry, item.h)
          : indicator(look, item);
  return (power, readable) => {
    look.set(power.ok && power.on, power);
    display(power, readable);
  };
}

// Both views live under one pickable object. Construct each on first use and
// refresh from the latest HA state on return, including after an off-screen change.
export class ClimateDetail {
  readonly root = new THREE.Group();
  readonly simple = new THREE.Group();
  full?: THREE.Group;
  item: Item3d;
  private paint?: ReturnType<typeof overview>;
  private level: ClimateLevel = 'hidden';
  private changed = true;

  constructor(item: Item3d) {
    this.item = item;
    this.root.add(this.simple);
  }

  update(item: Item3d): void {
    this.item = item;
    this.changed = true;
  }

  show(
    level: ClimateLevel,
    build: (item: Item3d) => THREE.Group,
    power: (group: THREE.Group, item: Item3d) => void,
    running: Set<THREE.Object3D>,
  ): boolean {
    const switched = level !== this.level;
    if (!switched && !this.changed) return false;
    this.changed = false;
    this.level = level;
    this.simple.visible = level === 'small' || level === 'static';
    if (level === 'full') {
      if (!this.full) {
        this.full = build(this.item);
        this.root.add(this.full);
      }
      this.full.visible = true;
      power(this.full, this.item);
    } else {
      if (this.full) {
        this.full.visible = false;
        running.delete(this.full);
      }
      if (this.simple.visible && this.item.power) {
        this.paint ??= overview(this.item, this.simple);
        this.paint(this.item.power, level === 'static');
      }
    }
    return switched;
  }
}
