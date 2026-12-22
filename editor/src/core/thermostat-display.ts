// The glass carries the setpoint. A white tick shows the room reading, even inside a two-stop band.
import * as THREE from 'three';
import {num} from '../i18n/i18n.ts';
import {switchIconPaths} from './switch-icons.ts';
import type {Thermostat} from './thermostat.ts';
import type {PowerLook} from './power-looks.ts';

const SIZE = 768;
const CENTRE = SIZE / 2;
const RADIUS = 337;
const START = Math.PI * 0.75;
const SWEEP = Math.PI * 1.5;
const HEAT = '#ff9249';
const COOL = '#56c8ff';
const REST = '#aec5dc';

export function activeClimate(state: Thermostat): boolean {
  return (
    state.on &&
    ['heating', 'cooling', 'preheating', 'defrosting', 'drying', 'fan'].includes(state.action ?? '')
  );
}

export function thermostatAccent(state: Thermostat): string {
  switch (state.action ?? state.mode) {
    case 'heat':
    case 'heating':
      return HEAT;
    case 'preheating':
      return '#ffbd56';
    case 'cool':
    case 'cooling':
      return COOL;
    case 'defrosting':
      return '#94e6ff';
    case 'dry':
    case 'drying':
      return '#c7a1ff';
    case 'fan_only':
    case 'fan':
      return '#53efc9';
    case 'auto':
    case 'heat_cool':
      return '#81dab8';
    default:
      return REST;
  }
}

function symbol(context: CanvasRenderingContext2D, state: Thermostat): void {
  const action = state.action ?? state.mode;
  context.save();
  context.translate(332, 117);
  context.scale(104 / 24, 104 / 24);
  context.lineWidth = 1.7;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  const paths: Record<string, string> = {
    cooling:
      'M12 1V23 M2.5 6.5L21.5 17.5 M2.5 17.5L21.5 6.5 M9 3L12 6L15 3 M9 21L12 18L15 21 M3 10L7 9L6 5 M18 19L17 15L21 14 M3 14L7 15L6 19 M18 5L17 9L21 10',
    idle: 'M8 5V19 M16 5V19',
    preheating: 'M4 19V5M1 9L4 5L7 9 M12 19V5 M9 9L12 5L15 9 M20 19V5 M17 9L20 5L23 9',
    defrosting: 'M6 3V13 M2 5L10 11 M2 11L10 5 M16 5Q16 8 12 13A5 5 0 1 0 20 13Q16 8 16 5Z',
    auto: 'M6 8L2 8L2 4 M2 8A10 10 0 0 1 21 9 M18 16H22V20 M22 16A10 10 0 0 1 3 15',
  };
  const key =
    action === 'cool'
      ? 'cooling'
      : action === 'heat_cool'
        ? 'auto'
        : action === 'off'
          ? 'idle'
          : (action ?? '');
  if (key === 'idle') context.lineWidth = 3.5;
  if (Object.hasOwn(paths, key)) context.stroke(new Path2D(paths[key]));
  else if (['heating', 'heat', 'dry', 'drying', 'fan', 'fan_only'].includes(key)) {
    const icon =
      key === 'heating' || key === 'heat' ? 'flame' : key === 'dry' || key === 'drying' ? 'droplet' : 'fan';
    for (const path of switchIconPaths(icon)) context.stroke(new Path2D(path));
  }
  context.restore();
}

interface Scale {
  drying: boolean;
  range: boolean;
  min: number;
  max: number;
  value?: number;
  current?: number;
  point: (value: number) => number;
}

function scale(s: Thermostat): Scale {
  const drying = s.mode === 'dry' && s.humidity != null;
  const min = drying ? s.minHumidity : s.min;
  const max = drying ? s.maxHumidity : s.max;
  const value = drying ? s.humidity : s.temperature;
  const current = drying ? s.currentHumidity : s.current;
  const range = !drying && s.low != null && s.high != null;
  const point = (value: number): number =>
    START + SWEEP * THREE.MathUtils.clamp((value - min) / Math.max(0.001, max - min), 0, 1);
  return {drying, min, max, value, current, point, range};
}

export function paintThermostat(context: CanvasRenderingContext2D, s: Thermostat): void {
  context.clearRect(0, 0, SIZE, SIZE);
  context.save();
  context.scale(context.canvas.width / SIZE, context.canvas.height / SIZE);
  context.translate(CENTRE, CENTRE);
  const tint = thermostatAccent(s);
  const glass = context.createRadialGradient(-125, -260, 10, 0, 0, CENTRE);
  glass.addColorStop(0, '#22303d');
  glass.addColorStop(0.72, '#0c141e');
  glass.addColorStop(1, '#070c13');
  context.fillStyle = glass;
  context.beginPath();
  context.arc(0, 0, CENTRE, 0, Math.PI * 2);
  context.fill();
  context.lineCap = 'round';
  if (!s.on) {
    const offline = s.status === 'unavailable';
    context.strokeStyle = offline ? '#ff9777' : '#677784';
    context.scale(7, 7);
    context.lineWidth = 1.8;
    if (offline)
      context.stroke(new Path2D('M-10 -4Q-1 -12 10 -4 M-7 0Q0 -6 7 0 M-3 4Q0 1 3 4 M0 8h.1 M-10 -10L10 10'));
    else {
      context.translate(-12, -12);
      for (const path of switchIconPaths('power')) context.stroke(new Path2D(path));
    }
    context.restore();
    return;
  }
  const arc = (from: number, to: number, color: string, width: number): void => {
    context.beginPath();
    context.arc(0, 0, RADIUS, from, to);
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke();
  };
  const {drying, min, max, value, current, point, range} = scale(s);
  const tick = (angle: number, inner: number, outer: number, color: string, width: number): void => {
    context.beginPath();
    context.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    context.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke();
  };
  arc(START, START + SWEEP, '#354350', 18);
  for (let i = 0; i <= 60; i++)
    tick(START + (SWEEP * i) / 60, i % 5 ? 300 : 290, 311, i % 5 ? '#506071' : '#93a2af', i % 5 ? 2 : 4);
  const dot = (angle: number, color: string): void => {
    context.beginPath();
    context.arc(Math.cos(angle) * RADIUS, Math.sin(angle) * RADIUS, 21, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
    context.strokeStyle = '#f5faff';
    context.lineWidth = 6;
    context.stroke();
  };

  if (max > min) {
    if (range && s.low != null && s.high != null) {
      arc(point(s.low), point(s.high), tint, 20);
      dot(point(s.low), HEAT);
      dot(point(s.high), COOL);
    } else if (value != null) {
      arc(START, point(value), tint, 20);
      dot(point(value), tint);
    }
    if (current != null) tick(point(current), 281, 315, '#ffffff', 9);
  }
  context.translate(-CENTRE, -CENTRE);
  context.fillStyle = context.strokeStyle = tint;
  symbol(context, s);
  context.save();
  context.lineWidth = 9;
  const speed = ['low', 'medium', 'high'].indexOf(s.fan ?? '');
  if (speed >= 0)
    for (let i = 0; i < 3; i++) {
      context.strokeStyle = i <= speed ? tint : '#516172';
      context.beginPath();
      context.moveTo(234 + i * 18, 211);
      context.lineTo(234 + i * 18, 194 - i * 15);
      context.stroke();
    }
  if (s.swing && ['vertical', 'both', 'on'].includes(s.swing))
    context.stroke(new Path2D('M511 158V218 M496 173L511 158L526 173 M496 203L511 218L526 203'));
  if (s.horizontal === 'on' || s.swing === 'both' || s.swing === 'horizontal')
    context.stroke(new Path2D('M481 188H541 M496 173L481 188L496 203 M526 173L541 188L526 203'));
  context.restore();
  const target =
    range && s.low != null && s.high != null
      ? num(s.low) + '–' + num(s.high)
      : value != null
        ? num(value)
        : null;
  const primary = target ?? (s.current != null ? num(s.current) : '—');
  context.textAlign = 'center';
  context.fillStyle = '#f5faff';
  context.font = '600 ' + (range ? 148 : 219) + 'px system-ui,sans-serif';
  context.fillText(primary, 358, range ? 421 : 443, 448);
  const edge = 358 + Math.min(448, context.measureText(primary).width) / 2;
  context.font = '500 61px system-ui,sans-serif';
  context.fillStyle = tint;
  context.fillText(drying ? '%' : s.unit, edge + 41, range ? 368 : 331, 77);
  const measured = target != null && s.current != null ? num(s.current) + '°' : '';
  const humidity = [s.currentHumidity, !drying ? s.humidity : undefined]
    .filter(n => n != null)
    .map(n => num(n))
    .join('→');
  context.font = '500 60px system-ui,sans-serif';
  context.fillStyle = '#cad8e4';
  context.fillText(
    [measured, humidity ? humidity + '%' : ''].filter(Boolean).join('  ·  '),
    CENTRE,
    539,
    431,
  );
  const preset = s.preset && s.preset !== 'none' ? s.preset : s.mode;
  const badge = preset === 'heat_cool' ? 'AUTO' : preset === 'fan_only' ? (s.fan ?? 'FAN') : preset;
  context.fillStyle = tint;
  context.font = '600 47px system-ui,sans-serif';
  context.fillText((badge ?? '').toUpperCase(), CENTRE, 642, 316);
  context.restore();
}

export function thermostatLook(look: PowerLook, {w, h, d}: {w: number; h: number; d: number}): void {
  const size = Math.min(w, h);
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (canvas) canvas.width = canvas.height = SIZE;
  const texture = canvas && new THREE.CanvasTexture(canvas);
  if (texture) texture.colorSpace = THREE.SRGBColorSpace;
  const ink = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const display = look.face(size * 0.904, size * 0.904, ink, [0, h / 2, d / 2 + 0.00025]);
  // A light travelling along the arc is a separate mesh so the display needs no per-frame uploads.
  const glintMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const glint = new THREE.Mesh(
    new THREE.RingGeometry(size * 0.389, size * 0.403, 24, 1, 0, 0.14),
    glintMaterial,
  );
  glint.position.set(0, h / 2, d / 2 + 0.00035);
  glint.renderOrder = display.renderOrder + 1;
  look.parts.add(glint);
  const light = new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, toneMapped: false});
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(size * 0.494, size * 0.494, d * 0.09, 96, 1, true),
    light,
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, h / 2, d * 0.25);
  look.parts.add(rim);
  display.geometry.addEventListener('dispose', () => {
    texture?.dispose();
    ink.dispose();
    light.dispose();
    glintMaterial.dispose();
  });
  let from = 0;
  let to = 0;
  let last = '';
  let phase = 0;
  let strength = 1;
  look.onPower((_on, power) => {
    const state = power?.thermostat;
    display.visible = !!state;
    glint.visible = !!state && activeClimate(state);
    rim.visible = !!state?.on;
    if (!state) return;
    const key = JSON.stringify(state);
    if (key === last) return;
    last = key;
    const {point, range, min, max, value} = scale(state);
    from = point(range ? (state.low ?? min) : min);
    to = point(range ? (state.high ?? max) : (value ?? max));
    if (state.action === 'cooling') [from, to] = [to, from];
    glintMaterial.opacity = 0;
    const dim = /^(sleep|night)$/i.test(state.preset ?? '');
    strength = (dim ? 0.45 : 1) * (activeClimate(state) ? 1 : 0.48);
    light.color.set(thermostatAccent(state));
    light.opacity = strength;
    ink.color.setScalar(dim ? 0.55 : 1);
    const context = canvas?.getContext('2d');
    if (context && texture) {
      paintThermostat(context, state);
      texture.needsUpdate = true;
    }
  });
  look.every(seconds => {
    phase += seconds * 2;
    const progress = (phase / 5) % 1;
    glint.rotation.z = -(from + (to - from) * progress) - 0.07;
    glintMaterial.opacity = strength * 0.78 * Math.sin(progress * Math.PI);
    light.opacity = strength * (0.8 + 0.2 * Math.cos(phase));
  });
}
