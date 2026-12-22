import * as THREE from 'three';
import type {Item3d} from './furniture3d.ts';
import type {PowerLook} from './power-looks.ts';
import type {SwitchPower} from './switches.ts';
import {HEATER_RED} from './radiator-display.ts';

export const BOILER_CORNER = 0.024;
const SIDE_RETURN = BOILER_CORNER;
const ARC_LENGTH = (BOILER_CORNER * Math.PI) / 2 + SIDE_RETURN;

interface BoilerDimensions {
  base: number;
  top: number;
  band: number;
  y: number;
  knob: number;
  knobX: number;
}

// Keep the fascia clear of the flue and plinth even on short, wide cabinets.
export function boilerDimensions(w: number, h: number, variant?: string): BoilerDimensions {
  const floor = variant === 'floor';
  const base = floor ? 0.065 : 0;
  const top = floor ? h : h - 0.11;
  const band = Math.min(w * 0.25, (top - base) * 0.26);
  const y = base + (top - base) * (floor ? 0.8 : 0.24);
  return {base, top, band, y, knob: band * 0.3, knobX: w / 2 - BOILER_CORNER - band * 0.55};
}

// Wrap the glass over the radiused corners and finish it at the side return.
// Keep the front UVs linear so the readout and the shaft always line up.
export function boilerGlass(w: number, d: number, band: number): THREE.PlaneGeometry {
  const segments = 6;
  const half = w / 2 - BOILER_CORNER;
  const length = half + ARC_LENGTH;
  const radius = BOILER_CORNER + 0.0008;
  const columns = (segments + 2) * 2;
  const geometry = new THREE.PlaneGeometry(w, band, columns - 1, 1);
  const {position, normal, uv} = geometry.attributes;
  for (const side of [-1, 1]) {
    for (let i = 0; i < segments + 2; i++) {
      const angle = (Math.min(i, segments) * Math.PI) / (2 * segments);
      const back = i > segments ? SIDE_RETURN : 0;
      const distance = half + BOILER_CORNER * angle + back;
      const nx = side * Math.sin(angle);
      const nz = Math.cos(angle);
      const column = side < 0 ? segments + 1 - i : segments + 2 + i;
      for (const j of [column, column + columns]) {
        position.setXYZ(
          j,
          side * half + radius * nx,
          position.getY(j),
          d / 2 - BOILER_CORNER + radius * nz - back,
        );
        normal.setXYZ(j, nx, 0, nz);
        uv.setX(j, 0.5 + (side * distance) / (2 * length));
      }
    }
  }
  return geometry;
}

// Radial highlights on a spun aluminium cap. The rim and side are separate, lit surfaces.
export function boilerKnob(radius: number): THREE.CircleGeometry {
  const face = new THREE.CircleGeometry(radius, 32);
  const {position} = face.attributes;
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const angle = Math.atan2(position.getY(i), position.getX(i));
    const shine = 0.5 + 0.5 * Math.cos(4 * angle - 0.8);
    const light = i === 0 ? 0.53 : 0.22 + 0.7 * shine * shine + 0.06 * Math.sin(2 * angle);
    colors.push(light, light * 0.99, light * 0.95);
  }
  face.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return face;
}

type Reading = 'missing' | 'standby' | 'heating' | number;
function reading(on: boolean, power?: SwitchPower): Reading {
  if (power?.ok === false) return 'missing';
  if (!on) return power?.standby ? 'standby' : 0;
  return power?.valve?.position ?? 'heating';
}

// The last strip on the overview sits just in front of the glass. Move its two ends
// in the merged mesh so a change of output costs no texture upload or extra draw call.
export function boilerOverview(geometry: THREE.BufferGeometry, item: Item3d): (power: SwitchPower) => void {
  const {position, color} = geometry.attributes;
  const strip: number[] = [];
  for (let i = 0; i < position.count; i++) if (position.getZ(i) > item.d / 2 + 0.004) strip.push(i);
  const halfWidth = item.w / 2 - BOILER_CORNER;
  const right = strip.map(i => position.getX(i) > 0);
  const tint = new THREE.Color();
  let last: Reading | undefined;
  return power => {
    const state = reading(power.on, power);
    if (state === last) return;
    last = state;
    const level = typeof state === 'number' ? state / 100 : 1;
    const indicator = state === 'missing' || state === 'standby';
    const start = indicator ? -0.15 : -1;
    const end = indicator ? 0.15 : 2 * level - 1;
    if (state === 'missing') tint.setHex(0xb197ec);
    else if (state === 'standby') tint.setHex(0xc6d4e3);
    else tint.setHex(HEATER_RED).multiplyScalar(0.7 + level * 0.7);
    const leftEdge = halfWidth * (item.mx ? -end : start);
    const rightEdge = halfWidth * (item.mx ? -start : end);
    for (const [index, i] of strip.entries()) {
      position.setX(i, right[index] ? rightEdge : leftEdge);
      color.setXYZ(i, tint.r, tint.g, tint.b);
    }
    position.needsUpdate = true;
    color.needsUpdate = true;
  };
}

const WIDTH = 512;
const HEIGHT = 128;

function paintGlass(
  ctx: CanvasRenderingContext2D,
  w: number,
  band: number,
  knobX: number,
  state: Reading,
): void {
  const half = w / 2 - BOILER_CORNER;
  const length = half + ARC_LENGTH;
  const scale = HEIGHT / band;
  const edge = half * scale;
  const span = length * scale;
  ctx.save();
  ctx.translate(WIDTH / 2, 0);
  ctx.scale(WIDTH / (2 * span), 1);
  const glass = ctx.createLinearGradient(-edge * 0.5, 0, edge * 0.5, HEIGHT);
  glass.addColorStop(0, '#2a3036');
  glass.addColorStop(0.5, '#161a20');
  glass.addColorStop(0.52, '#11151a');
  glass.addColorStop(1, '#0a0e13');
  ctx.fillStyle = glass;
  ctx.fillRect(-span, 0, 2 * span, HEIGHT);
  for (const side of [-1, 1]) {
    const corner = ctx.createLinearGradient(side * edge, 0, side * span, 0);
    corner.addColorStop(0, '#ffffff00');
    corner.addColorStop(0.22, side === -1 ? '#ffffff34' : '#ffffff18');
    corner.addColorStop(0.55, '#05080cc0');
    corner.addColorStop(1, '#121519');
    ctx.fillStyle = corner;
    ctx.fillRect(side * edge, 0, side * (span - edge), HEIGHT);
  }
  ctx.fillStyle = '#ffffff35';
  ctx.fillRect(-span, 1, 2 * span, 2);
  const shadow = ctx.createRadialGradient(knobX * scale, 65, 32, knobX * scale, 65, 56);
  shadow.addColorStop(0, '#000');
  shadow.addColorStop(0.68, '#0008');
  shadow.addColorStop(1, '#0000');
  ctx.fillStyle = shadow;
  ctx.fillRect(-span, 0, 2 * span, HEIGHT);
  const left = -edge + 24;
  ctx.lineCap = 'round';
  if (state === 'standby' || state === 'missing') {
    ctx.strokeStyle = state === 'missing' ? '#b399ff' : '#dcf1ff';
    ctx.beginPath();
    ctx.lineWidth = 10;
    ctx.moveTo(left + 5, 60);
    ctx.lineTo(left + (state === 'missing' ? 37 : 5.1), 60);
    ctx.stroke();
  } else if (state !== 0) {
    ctx.strokeStyle = '#fff7f0';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const x = left + 5 + i * 13;
      ctx.moveTo(x, 76);
      ctx.bezierCurveTo(x - 11, 62, x + 11, 58, x, 43);
    }
    ctx.stroke();
    if (typeof state === 'number') {
      ctx.fillStyle = '#fff';
      ctx.font = '400 65px "Helvetica Neue", Arial, sans-serif';
      const label = state < 1 ? '<1' : String(Math.round(state));
      ctx.fillText(label, left + 60, 82);
      const next = left + 64 + ctx.measureText(label).width;
      ctx.font = '400 33px "Helvetica Neue", Arial, sans-serif';
      ctx.fillText('%', next, 81);
    }
    const fill = state === 'heating' ? 1 : state / 100;
    const end = (2 * fill - 1) * edge;
    const light = ctx.createLinearGradient(-edge, 0, end, 0);
    light.addColorStop(0, '#d40527');
    light.addColorStop(0.94, '#ff1730');
    light.addColorStop(1, '#ff7666');
    ctx.shadowColor = '#ff0022';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = light;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-edge, 119);
    ctx.lineTo(end, 119);
    ctx.stroke();
  }
  ctx.restore();
}

export function boilerLook(look: PowerLook, item: Item3d): void {
  const {band, y, knobX} = boilerDimensions(item.w, item.h, item.v);
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (canvas) {
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
  }
  const ctx = canvas?.getContext('2d');
  const texture = canvas && new THREE.CanvasTexture(canvas);
  if (texture) texture.colorSpace = THREE.SRGBColorSpace;
  const ink = new THREE.MeshBasicMaterial({map: texture, toneMapped: false});
  const fascia = new THREE.Mesh(boilerGlass(item.w, item.d, band), ink);
  fascia.position.y = y;
  if (item.mx) fascia.scale.x = -1;
  fascia.raycast = () => {};
  look.parts.add(fascia);
  fascia.geometry.addEventListener('dispose', () => {
    texture?.dispose();
    ink.dispose();
  });
  let last: Reading | undefined;
  look.onPower((on, power) => {
    const state = reading(on, power);
    if (!ctx || !texture || last === state) return;
    last = state;
    paintGlass(ctx, item.w, band, knobX, state);
    texture.needsUpdate = true;
  });
}
