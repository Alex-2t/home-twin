// The purifier's filter, wraparound display and outlet. A fan percentage measures speed.
// Only a separate particle sensor on this device can supply the air reading.
import * as THREE from 'three';
import {airTrails} from './extraction.ts';
import type {PowerLook, PowerSpots} from './power-looks.ts';
import type {FanView} from './climate-models.ts';
import {METRICS} from './sensors.ts';
import {switchIconPaths} from './switch-icons.ts';

let holes: THREE.DataTexture | undefined;

// One repeating tile, with mipmaps so the holes merge into a soft grey from across the room.
function perforation(): THREE.DataTexture {
  if (holes) return holes;
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2);
      const value = radius < 7 ? 24 : radius < 8 ? 135 : 255;
      pixels.set([value, value, value, 255], (y * size + x) * 4);
    }
  }
  holes = new THREE.DataTexture(pixels, size, size);
  holes.wrapS = holes.wrapT = THREE.RepeatWrapping;
  holes.generateMipmaps = true;
  holes.minFilter = THREE.LinearMipmapLinearFilter;
  holes.magFilter = THREE.LinearFilter;
  holes.needsUpdate = true;
  return holes;
}

export function purifierSleeve(
  radius: number,
  height: number,
  shell: THREE.MeshStandardMaterial,
): THREE.Mesh {
  const sleeveHeight = height * 0.405;
  const pitch = 0.011;
  const sleeve = new THREE.CylinderGeometry(radius, radius, sleeveHeight, 64, 1, true);
  const uv = sleeve.getAttribute('uv');
  const columns = Math.round((Math.PI * 2 * radius) / pitch);
  const rows = Math.round(sleeveHeight / pitch);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * columns, uv.getY(i) * rows);
  const material = shell.clone();
  material.map = perforation();
  const mesh = new THREE.Mesh(sleeve, material);
  mesh.position.y = height * 0.115 + sleeveHeight / 2;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const MINT = '#60ffe0';
const AMBER = '#ffbf6b';
const CORAL = '#ff8161';
const PM = METRICS.find(metric => metric.cls === 'pm25')!;
export function quietPurifier(fan?: FanView): boolean {
  return /^(sleep|night|silent|quiet)$/i.test(fan?.preset ?? '');
}

function readingColor(value: number): string {
  return [MINT, AMBER, CORAL][PM.lvl(value)];
}

const WIDTH = 512;
const HEIGHT = 320;
const SPEED_HEIGHT = 220;

function paint(
  context: CanvasRenderingContext2D,
  fan: FanView,
  speed: number | undefined,
  accent: string,
): void {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  context.save();
  context.fillStyle = accent;
  context.textAlign = 'center';
  if (fan.action === 'unavailable' || speed == null) {
    context.save();
    context.translate(168, 22);
    context.scale(7.3, 7.3);
    context.strokeStyle = accent;
    context.lineWidth = 2;
    context.lineCap = 'round';
    const icon = fan.action === 'unavailable' ? 'fan' : fan.preset ? 'wind' : 'power';
    for (const path of switchIconPaths(icon)) context.stroke(new Path2D(path));
    if (fan.action === 'unavailable') context.stroke(new Path2D('M2 2L22 22'));
    context.restore();
  } else {
    const value = String(Math.round(speed * 100));
    context.font = '600 264px system-ui,sans-serif';
    context.fillStyle = '#f5ffff';
    context.fillText(value, value.length === 1 ? 224 : 203, 206, 344);
    context.font = '600 112px system-ui,sans-serif';
    context.fillStyle = accent;
    context.fillText('%', value.length === 1 ? 375 : 423, 119, 103);
  }
  context.font = '600 48px system-ui,sans-serif';
  const mode = fan.preset?.toUpperCase();
  if (mode) context.fillText(mode, fan.pm25 == null ? 256 : 139, 291, fan.pm25 == null ? 390 : 199);
  if (fan.pm25 != null) {
    const x = mode ? 371 : 256;
    context.fillStyle = readingColor(fan.pm25);
    context.font = '600 37px system-ui,sans-serif';
    context.fillText('PM2.5', x - 48, 285, 106);
    context.font = '700 68px system-ui,sans-serif';
    context.fillText(PM.text(fan.pm25), x + 52, 297, 94);
  }
  context.restore();
}

export function purifierLook(
  look: PowerLook,
  {w, d, h}: {w: number; d: number; h: number},
  spots: PowerSpots,
): void {
  const radius = Math.min(w, d) / 2;
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (canvas) {
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
  }
  const texture = canvas && new THREE.CanvasTexture(canvas);
  if (texture) texture.colorSpace = THREE.SRGBColorSpace;
  const ink = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const arc = 2.14;
  const face = new THREE.Mesh(
    new THREE.CylinderGeometry(radius + 0.001, radius + 0.001, h * 0.29, 48, 1, true, -arc / 2, arc),
    ink,
  );
  face.position.y = h * 0.74;
  look.parts.add(face);
  const lid = look.face(radius * 0.76, radius * 0.4, ink, [0, h + 0.001, 0], 'up');
  const uv = lid.geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - ((1 - uv.getY(i)) * SPEED_HEIGHT) / HEIGHT);
  // Keep the digits on the near side of the cylindrical glass as the camera orbits.
  const rotation = new THREE.Quaternion();
  const toward = new THREE.Vector3();
  face.onBeforeRender = (_renderer, _scene, camera) => {
    look.parts.getWorldQuaternion(rotation).invert();
    toward.setFromMatrixColumn(camera.matrixWorld, 2).applyQuaternion(rotation);
    face.rotation.y = Math.atan2(toward.x, toward.z);
    face.updateMatrixWorld();
  };
  const segments = 100;
  const lamp = new THREE.MeshBasicMaterial({toneMapped: false});
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.88, radius * 0.97, segments), lamp);
  ring.position.y = h * 0.997;
  ring.rotation.x = -Math.PI / 2;
  const quality = lamp.clone();
  const seam = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.005, radius * 1.005, h * 0.012, 64, 1, true),
    quality,
  );
  seam.position.y = h * 0.58;
  look.parts.add(ring, seam);
  const reach = Math.min(0.42, h * 0.51);
  const stream = airTrails(
    reach,
    lane =>
      new THREE.CubicBezierCurve3(
        new THREE.Vector3(lane * radius * 0.52, 0, radius * (lane === 0 ? -0.58 : 0.29)),
        new THREE.Vector3(lane * radius * 0.48, reach * 0.33, 0),
        new THREE.Vector3(lane * radius * 0.68, reach * 0.8, -radius * 0.15),
        new THREE.Vector3(lane * radius * 1.15, reach, radius * 0.2),
      ),
  );
  stream.mesh.position.y = h;
  look.parts.add(stream.mesh);
  face.geometry.addEventListener('dispose', () => {
    texture?.dispose();
    ink.dispose();
    lamp.dispose();
    quality.dispose();
    stream.mesh.material.dispose();
  });
  let direction = 1;
  let swing = false;
  let phase = 0;
  let running = false;
  let last = '';
  look.onPower((on, power) => {
    const reported = power?.fan;
    const speed = power?.speed;
    const fan: FanView = reported ?? {action: on ? 'on' : 'off'};
    running = on;
    const awake = fan.action !== 'off';
    face.visible = lid.visible = seam.visible = awake;
    ring.visible = on;
    stream.mesh.visible = on && !!reported && (speed != null || !!fan.preset || !!fan.oscillating);
    direction = fan.direction === 'reverse' ? -1 : 1;
    swing = !!fan.oscillating;
    if (!swing) stream.mesh.rotation.z = 0;
    if (!awake) return;
    const key = JSON.stringify([fan, speed]);
    if (key === last) return;
    last = key;
    const dim = quietPurifier(fan);
    const accent = fan.action === 'unavailable' ? CORAL : fan.action === 'idle' ? AMBER : MINT;
    ink.color.setScalar(dim ? 0.55 : 1);
    lamp.color.set(accent).multiplyScalar(dim ? 0.36 : 1);
    quality.color
      .set(fan.pm25 == null || !on ? accent : readingColor(fan.pm25))
      .multiplyScalar(dim ? 0.42 : 1);
    ring.geometry.setDrawRange(0, Math.round((speed ?? 1) * segments) * 6);
    const context = canvas?.getContext('2d');
    if (context && texture) {
      paint(context, fan, speed, accent);
      texture.needsUpdate = true;
    }
  });
  look.every(seconds => {
    if (!running) return;
    if (spots.rotor) spots.rotor.rotation.z -= direction * seconds * 6.2;
    if (stream.mesh.visible) stream.step(seconds);
    if (swing) {
      phase += seconds * 2;
      stream.mesh.rotation.z = Math.sin(phase) * 0.38;
    }
  });
}
