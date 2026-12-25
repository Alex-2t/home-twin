import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {FACADES, clamp, headAngles} from './facade-spec.ts';
import {headCenter} from './facade.ts';
import {gardenFinish} from './garden-finishes.ts';
import type {MountedLight} from './facade.ts';
import type {SwitchPower} from './switches.ts';

const steel = gardenFinish('steel', 0x9a9fa1);
const brass = gardenFinish('brass', 0xbd8849);
const seal = gardenFinish('iron', 0x14171a);
const glass = new T.MeshStandardMaterial({
  color: 0xbad3dc,
  roughness: 0.12,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
});
// The sensor's whole dome tells of motion: a lamp of its own, a centimetre across under the head, was seen from nowhere.
const motionOn = new T.MeshBasicMaterial({color: 0xff5838});
const motionOff = new T.MeshStandardMaterial({color: 0x9a9fa1, roughness: 0.4, metalness: 0.3});

function head(item: MountedLight, second: boolean): T.Group {
  const group = new T.Group();
  const {yaw, tilt} = headAngles(item.facade, second);
  group.position.set(...headCenter(item.facade.kind, second));
  group.rotation.set(-T.MathUtils.degToRad(tilt), T.MathUtils.degToRad(yaw), 0, 'YXZ');
  return group;
}

// Local origin is the centre of the mounting plate on the wall. The model and cone use exactly the same gimbal.
export function facadeSources(item: MountedLight): (T.PointLight | T.SpotLight)[] {
  const light = item.facade;
  const spec = FACADES[light.kind];
  const power = (spec.power * clamp(light.intensity ?? 100, 5, 200)) / 100;
  const range = clamp(light.range ?? spec.range, 1, 20);
  const angle = T.MathUtils.degToRad(clamp(light.spread ?? spec.spread, 10, 140) / 2);
  const transform = new T.Matrix4().makeRotationY(T.MathUtils.degToRad(item.rot));
  transform.setPosition(item.x, (item.z ?? 0) + item.h / 2, -item.y);
  function spot(at: T.Vector3, target: T.Vector3): T.SpotLight {
    const source = new T.SpotLight(0xffffff, 0, range, angle, 0.6);
    source.position.copy(at.applyMatrix4(transform));
    source.target.position.copy(target.applyMatrix4(transform));
    source.userData.fullIntensity = power;
    source.castShadow = spec.heads > 0;
    return source;
  }
  function point(x: number, y: number, z: number, scale = 1): T.PointLight {
    const source = new T.PointLight(0xffffff, 0, range);
    source.position.set(x, y, z).applyMatrix4(transform);
    source.userData.fullIntensity = power * scale;
    return source;
  }
  if (spec.heads)
    return Array.from({length: spec.heads}, (_, i) => {
      const swivel = head(item, i === 1);
      const along = (distance: number): T.Vector3 =>
        new T.Vector3(0, 0, distance).applyQuaternion(swivel.quaternion).add(swivel.position);
      return spot(along(light.kind === 'spot' ? 0.115 : 0.055), along(1));
    });
  switch (light.kind) {
    case 'coach':
      return [point(0, -0.03, 0.218)];
    case 'blade':
      return [-1, 1].map(side => point(0, side * 0.16, 0.094));
    case 'wash':
      return [spot(new T.Vector3(0, 0.08, 0.32), new T.Vector3(0, 2.2, -0.04))];
    case 'eaves': {
      const count = Math.min(6, Math.ceil(item.w / 1.1));
      return Array.from({length: count}, (_, i) =>
        point(item.w * ((i + 0.5) / count - 0.5), -0.036, 0.055, item.w / count),
      );
    }
    default:
      return [-1, 1].map(side =>
        spot(new T.Vector3(0, (side * item.h) / 2, item.d * 0.58), new T.Vector3(0, side * 1.25, -0.06)),
      );
  }
}

export function buildFacade(inner: T.Group, item: MountedLight, bake: (group: T.Group) => T.Group): T.Group {
  const {kind} = item.facade;
  const spec = FACADES[kind];
  const body = gardenFinish('iron', new T.Color(item.color).getHex());
  const glow = new T.MeshBasicMaterial();
  const half = Math.PI / 2;
  const signs = [-1, 1];
  function part(
    parent: T.Group,
    geometry: T.BufferGeometry,
    material: T.Material,
    x: number,
    y: number,
    z: number,
  ): T.Mesh {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = material !== glow && material !== glass;
    parent.add(mesh);
    return mesh;
  }
  function box(
    parent: T.Group,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.004,
  ): T.Mesh {
    return part(parent, new RoundedBoxGeometry(w, h, d, 2, r), m, x, y, z);
  }
  function round(
    parent: T.Group,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    front = false,
    top = r,
    sides = 32,
  ): T.Mesh {
    const mesh = part(parent, new T.CylinderGeometry(top, r, h, sides), m, x, y, z);
    if (front) mesh.rotation.x = half;
    return mesh;
  }
  function screw(parent: T.Group, x: number, y: number, z: number): void {
    round(parent, steel, x, y, z, 0.004, 0.003, true, 0.004, 8);
    box(parent, seal, x, y, z + 0.0017, 0.005, 0.001, 0.0008).rotation.z = 0.6;
  }
  const width = kind === 'eaves' ? item.w : Math.min(0.12, item.w * 0.85);
  const height = Math.min(0.16, item.h * 0.78);
  box(inner, seal, 0, 0, 0.004, width, height, 0.008);
  box(inner, body, 0, 0, 0.018, width, height, 0.024, 0.008);
  for (const sign of signs) screw(inner, sign * width * 0.38, 0, 0.031);
  if (kind === 'cylinder' || kind === 'cube') {
    const cylinder = kind === 'cylinder';
    const z = cylinder ? 0.111 : 0.085;
    box(inner, body, 0, 0, 0.043, 0.074, 0.095, 0.04);
    if (cylinder) round(inner, body, 0, 0, z, 0.069, 0.305);
    else box(inner, body, 0, 0, z, item.w, item.h, 0.11, 0.009);
    for (const side of signs) {
      const y = (side * item.h) / 2;
      if (cylinder) {
        round(inner, seal, 0, y - side * 0.009, z, 0.07, 0.014);
        round(inner, body, 0, y - side * 0.003, z, 0.069, 0.006);
        round(inner, brass, 0, y, z, 0.055, 0.002);
        round(inner, glow, 0, y + side * 0.002, z, 0.05, 0.002);
      } else {
        box(inner, seal, 0, y, z, 0.141, 0.003, 0.087);
        box(inner, glow, 0, y + side * 0.002, z, 0.119, 0.002, 0.065);
        for (const sign of signs)
          box(inner, body, sign * 0.066, y + 0.004 * side, z, 0.012, 0.009, 0.079).rotation.z = sign * 0.35;
      }
    }
  } else if (kind === 'blade') {
    box(inner, body, 0, 0, 0.053, item.w, item.h, 0.051, 0.011);
    box(inner, glow, 0, 0, 0.075, 0.046, 0.604, 0.023, 0.01);
    for (const side of signs) box(inner, brass, 0, side * 0.307, 0.056, 0.069, 0.004, 0.053);
  } else if (kind === 'coach') {
    // A hexagonal glass cage with narrow mullions, a stepped roof and a filament bulb on a brass socket.
    box(inner, body, 0, 0.075, 0.111, 0.028, 0.027, 0.22);
    box(inner, body, 0, 0.012, 0.105, 0.017, 0.024, 0.209).rotation.x = -0.7;
    const z = 0.218;
    round(inner, glass, 0, -0.035, z, 0.074, 0.24, false, 0.105, 6);
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      const rail = box(
        inner,
        body,
        Math.sin(angle) * 0.09,
        -0.035,
        z + Math.cos(angle) * 0.09,
        0.011,
        0.245,
        0.011,
      );
      rail.rotation.set(0.126, angle, 0, 'YXZ');
    }
    round(inner, body, 0, 0.134, z, 0.132, 0.086, false, 0.027, 6);
    round(inner, body, 0, 0.087, z, 0.132, 0.013, false, 0.132, 6);
    round(inner, brass, 0, 0.178, z, 0.031, 0.009);
    round(inner, body, 0, 0.201, z, 0.022, 0.044, false, 0.006);
    round(inner, body, 0, -0.165, z, 0.063, 0.028, false, 0.093, 6);
    round(inner, brass, 0, -0.184, z, 0.049, 0.01);
    round(inner, body, 0, -0.208, z, 0.009, 0.042, false, 0.045);
    round(inner, brass, 0, -0.11, z, 0.026, 0.082);
    part(inner, new T.SphereGeometry(0.043, 24, 16), glow, 0, -0.016, z).scale.y = 1.55;
  } else if (kind === 'eaves' || kind === 'wash') {
    const strip = kind === 'eaves';
    const z = strip ? 0.046 : 0.31;
    const w = item.w;
    if (!strip) for (const side of signs) box(inner, body, side * 0.105, 0, 0.16, 0.024, 0.035, 0.293);
    box(inner, body, 0, 0, z, w, strip ? 0.042 : 0.115, strip ? 0.049 : 0.162);
    if (strip) box(inner, glow, 0, -0.021, z, w - 0.025, 0.01, 0.032);
    else
      for (let i = 0; i < 6; i++) {
        const x = (i - 2.5) * 0.048;
        round(inner, steel, x, 0.059, z, 0.022, 0.006);
        round(inner, glow, x, 0.063, z, 0.017, 0.007);
      }
  } else {
    const twin = kind === 'twin';
    for (let i = 0; i < spec.heads; i++) {
      const swivel = head(item, i === 1);
      const {x, y, z} = swivel.position;
      const baseDepth = 0.023;
      const arm = new T.Vector3(x, y, z - baseDepth);
      box(
        inner,
        body,
        x / 2,
        y / 2,
        (z + baseDepth) / 2,
        0.038,
        0.038,
        arm.length(),
      ).quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), arm.normalize());
      part(inner, new T.SphereGeometry(0.036, 20, 12), steel, x, y, z);
      inner.add(swivel);
      if (kind === 'spot') {
        round(swivel, body, 0, 0, 0, 0.059, 0.188, true);
        for (let j = 0; j < 5; j++) round(swivel, seal, 0, 0, -0.074 + 0.009 * j, 0.061, 0.004, true);
        round(swivel, brass, 0, 0, 0.083, 0.061, 0.006, true);
        round(swivel, seal, 0, 0, 0.096, 0.055, 0.009, true);
        round(swivel, glow, 0, 0, 0.102, 0.045, 0.004, true);
      } else {
        const w = twin ? 0.196 : item.w;
        const h = w * 0.68;
        box(swivel, body, 0, 0, 0, w, h, 0.068, 0.016);
        for (let j = -5; j <= 5; j++) box(swivel, body, (j * w) / 13, 0, -0.041, 0.006, h * 0.8, 0.019);
        box(swivel, seal, 0, 0, 0.034, w - 0.014, h - 0.014, 0.006);
        box(swivel, steel, 0, 0, 0.038, w - 0.042, h - 0.04, 0.006);
        box(swivel, glow, 0, 0, 0.042, w - 0.058, h - 0.058, 0.005);
        for (const side of signs)
          for (const end of signs) screw(swivel, side * (w / 2 - 0.014), end * (h / 2 - 0.014), 0.039);
        for (let col = -2; col <= 2; col++)
          for (let row = -1; row <= 1; row++)
            round(swivel, brass, (col * (w - 0.078)) / 5, (row * (h - 0.067)) / 3, 0.045, 0.005, 0.002, true);
      }
    }
    if (kind === 'pir') {
      box(inner, body, 0, -0.095, 0.09, 0.113, 0.113, 0.146, 0.021);
      part(inner, new T.SphereGeometry(0.045, 24, 16), motionOff, 0, -0.103, 0.152).scale.z = 0.66;
    }
  }
  const model = bake(inner);
  model.position.y = (item.z ?? 0) + item.h / 2;
  const group = new T.Group();
  group.add(model);
  let indicator: T.Mesh | undefined;
  model.traverse(mesh => {
    if (!(mesh instanceof T.Mesh)) return;
    if (mesh.material === glow) mesh.geometry.addEventListener('dispose', () => glow.dispose());
    if (mesh.material === motionOff) indicator = mesh;
  });
  group.userData.setPower = (on: boolean, power?: SwitchPower): void => {
    if (on) glow.color.set(power?.lightColor ?? '#ffe5ad').multiplyScalar(Math.max(0.08, power?.level ?? 1));
    else glow.color.set('#687277');
    if (indicator) indicator.material = power?.motion ? motionOn : motionOff;
  };
  group.userData.setPower(item.power?.on ?? true, item.power);
  return group;
}
