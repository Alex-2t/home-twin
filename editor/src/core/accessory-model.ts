import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {backyardIds} from './accessories.ts';
import {buildBackyard} from './backyard-model.ts';
import {hexOf} from './catalog.ts';
import type {Item3d} from './furniture3d.ts';

const finishes = new Map<number, T.MeshStandardMaterial>();
function finish(color: number): T.MeshStandardMaterial {
  let material = finishes.get(color);
  if (!material) {
    material = new T.MeshStandardMaterial({color, roughness: 0.55});
    finishes.set(color, material);
  }
  return material;
}
const ink = 0x222a32;
const trim = 0x495463;
const metal = 0xadb5bb;
const screen = 0x0b1927;
const amber = 0xf2b14b;
const water = 0x31989d;
const wood = 0xa06a40;
const signal = new T.MeshBasicMaterial({color: 0x64ffb8});
const fire = new T.MeshBasicMaterial({color: 0xffac40});

// Coordinates in the model's own bounding box. Front is +z. The bake folds
// static parts into material batches. Moving parts keep their local pivots.
export function buildAccessory(group: T.Group, item: Item3d): void {
  if (backyardIds.has(item.model)) return buildBackyard(group, item, finish);
  const body = hexOf(item.color);
  const model = item.model;
  const frame = new T.Group();
  frame.scale.set(item.w, item.h, item.d);
  group.add(frame);
  const add = (
    geometry: T.BufferGeometry,
    color: number | T.Material,
    x: number,
    y: number,
    z: number,
    parent: T.Object3D = frame,
  ): T.Mesh => {
    const mesh = new T.Mesh(geometry, typeof color === 'number' ? finish(color) : color);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (
    color: number | T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
  ): T.Mesh => add(r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d), color, x, y, z);
  const disc = (
    color: number | T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    front = false,
  ): T.Mesh => {
    const mesh = add(new T.CylinderGeometry(r, r, h, 28), color, x, y, z);
    if (front) mesh.rotation.x = Math.PI / 2;
    return mesh;
  };
  const oval = (
    color: number | T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ): T.Mesh => {
    const mesh = add(new T.SphereGeometry(1, 16, 10), color, x, y, z);
    mesh.scale.set(w, h, d);
    return mesh;
  };
  const moving = new T.Group();
  moving.scale.copy(frame.scale);
  moving.userData.moves = true;
  const rotors: T.Group[] = [];
  let led = [0, 0.8, 0.49, 0.28, 0.026];
  const rotor = (x: number, y: number, z: number, r: number, ratio: number): void => {
    const hub = new T.Group();
    hub.position.set(x, y, z);
    hub.scale.set(r, r * ratio, 0.04);
    moving.add(hub);
    rotors.push(hub);
    for (let i = 0; i < 5; i++) {
      const angle = (i * Math.PI * 2) / 5;
      const blade = add(
        new T.SphereGeometry(1, 10, 6),
        trim,
        0.51 * Math.cos(angle),
        0.51 * Math.sin(angle),
        0,
        hub,
      );
      blade.scale.set(0.44, 0.19, 0.34);
      blade.rotation.z = angle + 0.36;
    }
  };
  switch (model) {
    case 'wallTablet':
      box(body, 0, 0.5, 0, 1, 1, 0.92, 0.05);
      box(screen, 0, 0.5, 0.466, 0.925, 0.88, 0.02);
      for (let i = 0; i < 6; i++)
        box(
          [0x2c5b6b, 0x345051, 0xb08c56][i % 3],
          -0.27 + (i % 3) * 0.27,
          0.59 - Math.floor(i / 3) * 0.32,
          0.484,
          0.241,
          0.285,
          0.01,
          0.005,
        );
      box(0xd4ebda, -0.22, 0.835, 0.485, 0.34, 0.035, 0.012);
      led = [0.29, 0.83, 0.495, 0.15, 0.048];
      break;
    case 'wallbox':
      box(body, 0, 0.67, -0.15, 0.84, 0.66, 0.7, 0.12);
      box(ink, 0, 0.77, 0.202, 0.61, 0.22, 0.04, 0.02);
      for (let i = 0; i < 3; i++)
        add(new T.TorusGeometry(0.405, 0.026, 6, 36), ink, 0, 0.246 + i * 0.014, 0.11 + i * 0.11).scale.set(
          1,
          0.52,
          1,
        );
      box(trim, 0.34, 0.41, 0.35, 0.12, 0.26, 0.26, 0.035).rotation.z = -0.17;
      led = [0, 0.77, 0.23, 0.4, 0.032];
      break;
    case 'solarArray': {
      const rack = new T.Group();
      frame.add(rack);
      rack.position.y = 0.53;
      rack.rotation.x = 0.29;
      const plate = box(body, 0, 0, 0, 1, 0.08, 1);
      rack.add(plate);
      for (let row = 0; row < 6; row++)
        for (let col = 0; col < 10; col++)
          rack.add(
            box(
              (row + col) % 2 ? 0x172e53 : 0x1b375c,
              (col - 4.5) * 0.097,
              0.047,
              (row - 2.5) * 0.16,
              0.093,
              0.012,
              0.155,
            ),
          );
      for (const side of [-1, 1]) box(trim, side * 0.4, 0.41, -0.414, 0.04, 0.82, 0.04);
      box(body, 0, 0.062, 0.45, 0.65, 0.124, 0.082);
      led = [0, 0.074, 0.496, 0.38, 0.029];
      break;
    }
    case 'homeBattery':
      box(body, 0, 0.5, -0.04, 1, 1, 0.9, 0.08);
      box(ink, 0, 0.76, 0.421, 0.74, 0.083, 0.025, 0.009);
      led = [0, 0.76, 0.455, 0.69, 0.04];
      break;
    case 'heatPump':
    case 'condenser': {
      box(body, 0, 0.51, -0.09, 1, 0.95, 0.81, 0.055);
      const ratio = item.w / item.h;
      const radius = Math.min(0.345, (0.214 * (model === 'heatPump' ? 1 : 2)) / ratio);
      for (const y of model === 'heatPump' ? [0.29, 0.74] : [0.5]) {
        disc(ink, -0.086, y, 0.335, radius, 0.03, true).scale.z = ratio;
        rotor(-0.086, y, 0.378, radius, ratio);
        for (let i = -6; i <= 6; i++)
          box(
            metal,
            -0.086,
            y + (i * radius * ratio) / 7,
            0.435,
            2 * radius * Math.sqrt(1 - (i / 7) ** 2),
            0.008,
            0.018,
          );
      }
      for (const side of [-1, 1]) box(trim, side * 0.36, 0.027, 0, 0.105, 0.054, 0.78);
      led = [0.369, 0.815, 0.333, 0.14, 0.024];
      break;
    }
    case 'securityCam':
      box(body, 0, 0.56, -0.435, 0.54, 0.74, 0.13, 0.06);
      box(trim, 0, 0.44, -0.23, 0.22, 0.14, 0.4);
      disc(body, 0, 0.55, 0.14, 0.46, 0.63, true);
      disc(ink, 0, 0.55, 0.463, 0.39, 0.035, true);
      disc(0x305479, 0, 0.55, 0.486, 0.22, 0.012, true);
      disc(screen, 0, 0.55, 0.496, 0.14, 0.006, true);
      led = [0, 0.29, 0.49, 0.086, 0.032];
      break;
    case 'entryBell':
    case 'smartLock':
      box(body, 0, 0.5, -0.1, 1, 1, 0.78, 0.14);
      disc(ink, 0, 0.725, 0.32, 0.37, 0.12, true).scale.z = 0.46;
      disc(model === 'entryBell' ? 0x26425d : metal, 0, 0.725, 0.41, 0.24, 0.06, true).scale.z = 0.46;
      disc(metal, 0, 0.274, 0.32, 0.28, 0.14, true).scale.z = 0.46;
      disc(trim, 0, 0.274, 0.415, 0.21, 0.052, true).scale.z = 0.46;
      led = [0, 0.497, 0.325, 0.45, 0.025];
      break;
    case 'mower':
    case 'vacuumBase':
      if (model === 'mower') {
        box(ink, 0, 0.34, 0, 0.84, 0.47, 0.98, 0.2);
        box(body, 0, 0.673, 0.02, 0.89, 0.56, 0.91, 0.18);
        box(screen, 0, 0.948, -0.18, 0.36, 0.062, 0.27, 0.027);
        for (const side of [-1, 1]) {
          const wheel = disc(ink, side * 0.41, 0.278, -0.24, 0.265, 0.154);
          wheel.rotation.z = Math.PI / 2;
          wheel.scale.z = item.h / item.d;
          const axle = disc(metal, side * 0.41, 0.278, -0.24, 0.132, 0.16);
          axle.rotation.z = Math.PI / 2;
          axle.scale.z = item.h / item.d;
        }
        led = [0, 0.596, 0.487, 0.39, 0.034];
      } else {
        box(body, 0, 0.493, -0.18, 0.99, 0.99, 0.61, 0.067);
        for (const side of [-1, 1]) box(trim, side * 0.237, 0.781, 0.138, 0.44, 0.364, 0.035, 0.016);
        box(ink, 0, 0.195, 0.145, 0.85, 0.28, 0.04);
        disc(body, 0, 0.089, 0.077, 0.416, 0.174);
        disc(trim, 0, 0.178, 0.043, 0.112, 0.045);
        led = [0, 0.493, 0.154, 0.22, 0.023];
      }
      break;
    case 'meteo':
      disc(body, 0, 0.41, 0, 0.044, 0.82);
      disc(trim, 0, 0.022, 0, 0.22, 0.044);
      for (let i = 0; i < 5; i++) disc(body, 0, 0.65 + i * 0.03, 0, 0.19, 0.016);
      disc(trim, 0, 0.87, 0, 0.027, 0.21);
      for (let i = 0; i < 3; i++) {
        const angle = (i * Math.PI * 2) / 3;
        box(trim, Math.cos(angle) * 0.18, 0.922, Math.sin(angle) * 0.18, 0.36, 0.012, 0.024).rotation.y =
          -angle;
        oval(ink, 0.35 * Math.cos(angle), 0.922, 0.35 * Math.sin(angle), 0.125, 0.042, 0.125);
      }
      led = [0, 0.61, 0.052, 0.135, 0.017];
      break;
    default:
      garden();
      return;
  }
  const [x, y, z, width, height] = led;
  box(ink, x, y, z - 0.006, width * 1.08, height * 1.38, 0.009);
  if (!item.power) {
    // A disconnected unit still has its fan blades. Bake them with the case.
    for (const hub of rotors) frame.add(hub);
    return;
  }
  const strip = add(new T.BoxGeometry(width, height, 0.008), signal, x, y, z + 0.003, moving);
  group.add(moving);
  group.userData.setPower = (on: boolean): void => {
    strip.visible = on;
  };
  group.userData.setLevel = (amount: number): void => {
    strip.scale.x = amount;
    strip.position.x = x - (width * (1 - amount)) / 2;
  };
  if (rotors.length)
    group.userData.tickPower = (seconds: number): void => {
      for (const hub of rotors) hub.rotation.z -= Math.min(0.1, seconds) * 6;
    };
  function waterSurface(): void {
    // One transparent surface for the ripples and, on the spa, a few jets of steam.
    const ripples = new T.ShaderMaterial({
      uniforms: {time: {value: 0}},
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 st;uniform float time;void main(){
      vec2 p=st*38.;
      float wave=sin(p.x+sin(p.y+time)+time)+sin(p.y*.8+sin(p.x-time));
      gl_FragColor=vec4(.65,.98,1.,.08+.45*smoothstep(1.4,2.,wave));}`,
    });
    const round = model === 'roundPool';
    const top = round ? new T.CircleGeometry(0.445, 64) : new T.PlaneGeometry(0.84, 0.81);
    const surface = add(top, ripples, 0, round ? 0.89 : 0.977, 0, moving);
    surface.rotation.x = -Math.PI / 2;
    const steam: T.Mesh[] = [];
    if (model === 'spa') {
      const vapour = new T.MeshBasicMaterial({transparent: true, opacity: 0.095, depthWrite: false});
      for (let i = 0; i < 10; i++)
        steam.push(
          add(
            new T.SphereGeometry(1, 8, 5),
            vapour,
            0.26 * Math.cos(i * 4),
            1,
            0.26 * Math.sin(i * 4),
            moving,
          ),
        );
    }
    group.add(moving);
    group.userData.waterMotion = true;
    group.userData.tickPower = (dt: number): void => {
      const time = (ripples.uniforms.time.value += Math.min(dt, 0.1));
      steam.forEach((p, i) => {
        const age = (time * 0.42 + i * 0.1) % 1;
        p.position.y = 0.99 + age * 0.48;
        p.scale.setScalar(0.078 * Math.sin(age * Math.PI));
        p.scale.y *= 2;
      });
    };
    group.userData.tickPower(0);
    surface.geometry.addEventListener('dispose', () => {
      ripples.dispose();
      if (steam[0]?.material instanceof T.Material) steam[0].material.dispose();
    });
  }
  function garden(): void {
    switch (model) {
      case 'roundPool': {
        // The vinyl liner sits inside the steel rail. Its pale inner face stays
        // visible above the water line, including when viewed from the side.
        const rail = 0xe2e6df;
        add(new T.CylinderGeometry(0.456, 0.462, 0.955, 64, 1, true), body, 0, 0.482, 0);
        const lining = new T.CylinderGeometry(0.45, 0.45, 0.12, 64, 1, true);
        lining.scale(-1, 1, 1);
        add(lining, 0x91cfdb, 0, 0.907, 0);
        add(new T.CylinderGeometry(0.451, 0.451, 0.027, 64), water, 0, 0.875, 0);
        for (const height of [0.045, 0.47, 0.96]) {
          const rim = add(
            new T.TorusGeometry(0.46, height === 0.96 ? 0.014 : 0.006, 8, 64),
            height === 0.96 ? rail : trim,
            0,
            height,
            0,
          );
          rim.rotation.x = Math.PI / 2;
          rim.scale.z = 2.4;
        }
        const supports = 14;
        for (let i = 0; i < supports; i++) {
          const angle = (2 * Math.PI * i) / supports;
          const x = Math.cos(angle) * 0.474;
          const z = Math.sin(angle) * 0.474;
          disc(rail, x, 0.492, z, 0.009, 0.94);
          disc(trim, x, 0.019, z, 0.026, 0.038);
          disc(rail, x, 0.958, z, 0.017, 0.084);
          disc(metal, x, 0.47, z, 0.012, 0.07);
        }
        waterSurface();
        break;
      }
      case 'pool':
      case 'spa':
        box(body, 0, 0.45, 0, 1, 0.89, 1, 0.055);
        box(0xedece4, 0, 0.9, 0, 0.994, 0.12, 0.994, 0.05);
        box(water, 0, 0.954, 0, 0.88, 0.04, 0.85, 0.02);
        waterSurface();
        if (model === 'pool')
          for (const x of [-0.32, -0.23])
            add(new T.TorusGeometry(0.06, 0.006, 6, 18, Math.PI), metal, x, 0.94, 0.425).rotation.y =
              Math.PI / 2;
        break;
      case 'gazebo': {
        disc(body, 0, 0.036, 0, 0.48, 0.072);
        const roof = add(new T.ConeGeometry(0.5, 0.26, 8), trim, 0, 0.87, 0);
        roof.rotation.y = Math.PI / 8;
        for (let side = 0; side < 8; side++) {
          const angle = (side * Math.PI) / 4;
          const corner = angle + Math.PI / 8;
          box(body, Math.sin(corner) * 0.43, 0.41, Math.cos(corner) * 0.43, 0.031, 0.68, 0.031).rotation.y =
            angle;
          for (const height of side === 0 ? [0.72] : [0.72, 0.36, 0.12]) {
            box(
              body,
              Math.sin(angle) * 0.397,
              height,
              Math.cos(angle) * 0.397,
              0.33,
              0.028,
              0.03,
            ).rotation.y = angle;
          }
          if (side === 0) continue;
          for (let i = -2; i <= 2; i++)
            box(
              body,
              0.397 * Math.sin(angle) + i * 0.053 * Math.cos(angle),
              0.235,
              0.397 * Math.cos(angle) - i * 0.053 * Math.sin(angle),
              0.012,
              0.23,
              0.012,
            ).rotation.y = angle;
        }
        break;
      }
      case 'fireCircle': {
        const bowl = new T.Group();
        buildAccessory(bowl, {...item, model: 'fireBowl', w: 0.26, h: 0.75, d: 0.26, color: 'graphite'});
        frame.add(bowl);
        for (let side = 0; side < 4; side++) {
          const chair = new T.Group();
          chair.rotation.y = (side * Math.PI) / 2;
          frame.add(chair);
          for (const x of [-0.087, 0.087]) {
            for (const z of [0.25, 0.4]) chair.add(box(body, x, 0.24, z, 0.018, 0.48, 0.018));
            chair.add(box(body, x, 0.58, 0.327, 0.024, 0.052, 0.19));
            chair.add(box(body, x, 0.53, 0.25, 0.018, 0.14, 0.018));
          }
          chair.add(box(body, 0, 0.383, 0.33, 0.19, 0.071, 0.19));
          chair.add(box(0xe4d3b7, 0, 0.47, 0.316, 0.154, 0.11, 0.151, 0.019));
          const back = box(0x849374, 0, 0.72, 0.41, 0.156, 0.55, 0.045, 0.02);
          back.rotation.x = 0.068;
          chair.add(back);
        }
        break;
      }
      case 'garage':
      case 'pergola':
      case 'carport':
        for (const x of [-0.46, 0.46])
          for (const z of [-0.46, 0.46]) box(body, x, 0.46, z, 0.052, 0.92, 0.052);
        if (model === 'garage') {
          box(body, 0, 0.46, 0, 1, 0.92, 0.99);
          for (let i = 0; i < 9; i++) box(trim, 0, 0.046 + i * 0.091, 0.497, 0.85, 0.087, 0.006);
        }
        for (const side of [-1, 1]) box(body, side * 0.46, 0.936, 0, 0.07, 0.065, 1);
        if (model === 'pergola')
          for (let i = 0; i < 13; i++) box(body, 0, 0.977, (i - 6) * 0.08, 1, 0.046, 0.038);
        else box(ink, 0, 0.976, 0, 1, 0.048, 1);
        break;
      case 'path':
        for (let i = 0; i < 6; i++) box(body, 0, 0.5, (i - 2.5) / 6, 1, 1, 0.15, 0.025);
        break;
      case 'bollard':
        box(body, 0, 0.5, 0, 0.84, 1, 0.84, 0.045);
        box(fire, 0, 0.806, 0, 0.852, 0.19, 0.852);
        break;
      case 'logStove':
        disc(ink, 0, 0.72, -0.18, 0.116, 0.56);
        for (const x of [-0.34, 0.34]) box(ink, x, 0.05, 0, 0.09, 0.1, 0.65);
        box(body, 0, 0.268, 0, 1, 0.385, 1, 0.04);
        box(screen, 0, 0.26, 0.497, 0.8, 0.27, 0.02);
        for (let i = -2; i < 3; i++)
          oval(fire, i * 0.108, 0.193, 0.514, 0.089, 0.04 + 0.014 * (i % 3), 0.007);
        break;
      case 'fireBowl':
        disc(body, 0, 0.135, 0, 0.33, 0.27);
        add(new T.CylinderGeometry(0.5, 0.31, 0.25, 32), body, 0, 0.36, 0);
        for (let i = 0; i < 6; i++) {
          box(wood, 0, 0.51, i * 0.095 - 0.23, 0.53, 0.086, 0.087).rotation.y = i;
          add(
            new T.ConeGeometry(0.08, 0.27 + 0.114 * Math.cos(i), 7),
            fire,
            0.18 * Math.cos(i),
            0.69,
            0.18 * Math.sin(i),
          ).rotation.z = 0.23 * Math.sin(i);
        }
        break;
      case 'sleepingCat':
        oval(body, -0.08, 0.365, 0, 0.415, 0.352, 0.46);
        oval(body, 0.249, 0.514, 0.179, 0.22, 0.33, 0.256);
        for (const side of [-1, 1]) {
          add(new T.ConeGeometry(0.093, 0.313, 6), body, 0.244 + side * 0.13, 0.84, 0.113);
          oval(ink, 0.249 + side * 0.079, 0.55, 0.417, 0.039, 0.013, 0.009);
        }
        oval(ink, 0.249, 0.472, 0.431, 0.025, 0.03, 0.022);
        oval(body, -0.136, 0.18, 0.384, 0.302, 0.129, 0.096);
        break;
      default:
        throw Error('Unknown accessory');
    }
  }
}
