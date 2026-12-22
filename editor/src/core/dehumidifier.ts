// A display behind smoked glass. The top repeats its large target for the overhead view.
import * as THREE from 'three';
import type {HumidityView} from './climate-models.ts';
import {intakeFlow} from './extraction.ts';
import type {PowerLook} from './power-looks.ts';
import {switchIconPaths} from './switch-icons.ts';

const WIDTH = 512;
const HEIGHT = 352;
const TARGET_HEIGHT = 252;
const DRYING = '#68ffce';
const WAITING = '#ffc579';
const POWERED = '#9cdfff';

export function dehumidifierAccent(action: HumidityView['action']): string {
  if (action === 'unavailable') return '#ff875b';
  if (action === 'idle') return WAITING;
  return action === 'drying' ? DRYING : POWERED;
}

function symbol(context: CanvasRenderingContext2D, name: string, x: number, y: number, size: number): void {
  context.save();
  context.translate(x - size / 2, y - size / 2);
  context.scale(size / 24, size / 24);
  context.lineWidth = 2.3;
  context.lineCap = 'round';
  for (const path of switchIconPaths(name)) context.stroke(new Path2D(path));
  context.restore();
}

function draw(context: CanvasRenderingContext2D, view: HumidityView, accent: string): void {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  const offline = view.action === 'unavailable';
  const idle = view.action === 'idle';
  const drying = view.action === 'drying';
  const icon = drying ? 'wind' : offline || view.action === 'humidifying' ? 'droplet' : 'power';
  context.strokeStyle = context.fillStyle = accent;
  const hasTarget = view.target != null;
  const x = hasTarget ? 42 : WIDTH / 2;
  const y = hasTarget ? 296 : TARGET_HEIGHT / 2;
  const size = hasTarget ? 60 : 168;
  if (idle) {
    for (const side of [-1, 1])
      context.fillRect(x + (side * 0.21 - 0.09) * size, y - size * 0.36, size * 0.18, size * 0.72);
  } else {
    symbol(context, icon, x, y, size);
    if (offline) {
      context.lineWidth = 16;
      context.lineCap = 'round';
      context.stroke(new Path2D('M196 66L316 186'));
    }
  }
  if (view.target != null) {
    const digits = String(Math.round(view.target));
    context.fillStyle = '#f1fffc';
    context.font = '600 300px system-ui, sans-serif';
    context.textAlign = 'center';
    context.fillText(digits, digits.length === 1 ? 219 : 201, 232, 386);
    context.font = '600 132px system-ui, sans-serif';
    context.fillStyle = accent;
    context.fillText('%', digits.length === 1 ? 365 : 448, 124, 116);
  }
  if (view.mode) {
    context.font = '600 47px system-ui, sans-serif';
    context.textAlign = 'left';
    context.fillStyle = accent;
    context.fillText(view.mode.toUpperCase(), hasTarget ? 90 : 16, 313, view.current == null ? 383 : 212);
  }
  if (view.current != null) {
    context.strokeStyle = context.fillStyle = '#c8deea';
    symbol(context, 'droplet', 354, 295, 46);
    context.font = '500 52px system-ui, sans-serif';
    context.textAlign = 'right';
    context.fillText(Math.round(view.current) + '%', 501, 313, 121);
  }
}

export function dehumidifierLook(look: PowerLook, {w, d, h}: {w: number; d: number; h: number}): void {
  // Keep one texture per appliance. The number of combinations of mode and two readings is unbounded.
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (canvas) {
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
  }
  const texture = canvas && new THREE.CanvasTexture(canvas);
  if (texture) texture.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const front = look.face(w * 0.855, h * 0.36, panel, [0, h * 0.77, d / 2 + 0.0008]);
  const lid = panel.clone();
  const top = look.face(w * 0.69, d * 0.45, lid, [0, h + 0.0008, d * 0.135], 'up');
  // Fade the duplicate away at eye level. At steep angles the lid becomes easier to read.
  top.onBeforeRender = (_renderer, _scene, camera) => {
    lid.opacity = THREE.MathUtils.smoothstep(camera.matrixWorld.elements[9], 0.36, 0.76);
  };
  const uv = top.geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - ((1 - uv.getY(i)) * TARGET_HEIGHT) / HEIGHT);
  front.geometry.addEventListener('dispose', () => {
    texture?.dispose();
    panel.dispose();
    lid.dispose();
  });
  const light = new THREE.MeshBasicMaterial({toneMapped: false});
  const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.976, h * 0.009, d * 0.976), light);
  strip.position.y = h * 0.532;
  look.parts.add(strip);
  const flow = intakeFlow(true, w, d, h * 0.806, Math.min(0.47, h * 0.66));
  look.parts.add(flow.mesh);
  let rate = 1;
  let last = '';
  look.onPower((on, power) => {
    const humidity = power?.humidity;
    const view = humidity ?? {action: on ? 'on' : 'off'};
    const offline = view.action === 'unavailable';
    front.visible = top.visible = strip.visible = on || offline;
    flow.mesh.visible = on && view.action === 'drying';
    if (!front.visible) return;
    const key = JSON.stringify(view);
    if (key === last) return;
    last = key;
    const mode = view.mode?.toLowerCase();
    rate = mode === 'boost' ? 1.45 : mode === 'sleep' ? 0.5 : mode === 'eco' ? 0.72 : 1;
    const accent = dehumidifierAccent(view.action);
    panel.color.setScalar(mode === 'sleep' ? 0.56 : 1);
    lid.color.copy(panel.color);
    light.color.set(accent).multiplyScalar(mode === 'sleep' ? 0.32 : 1);
    const context = canvas?.getContext('2d');
    if (context && texture) {
      draw(context, view, accent);
      texture.needsUpdate = true;
    }
  });
  look.every(seconds => {
    if (flow.mesh.visible) flow.step(seconds * rate);
  });
}
