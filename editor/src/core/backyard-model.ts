// Garden pieces in metres. The same shapes serve the catalog, the editor and the dashboard.
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {gardenFinish, plankUV} from './garden-finishes.ts';
import {gardenRandom, plantVariant} from './garden-sprays.ts';
import {realMaterials} from './materials.ts';
import {plantIds} from './accessories.ts';
import {plantTree} from './garden-trees.ts';
import {GARDEN_WARM} from './garden-lights.ts';
import type {SwitchPower} from './switches.ts';
import {hexOf} from './catalog.ts';
import type {Item3d} from './furniture3d.ts';

type Point = [number, number, number];
type Paint = number | T.Material;
const iron = gardenFinish('iron', 0x293136);
const steel = gardenFinish('steel', 0xb8bfc0);
const brass = gardenFinish('brass', 0xcf9653);
const teak = gardenFinish('plank', 0xaf7043);
const bark = 0x604132;
const cream = 0xeee3c8;
const stone = gardenFinish('stone', 0x828787);
const charcoal = 0x24211f;
const clear = new T.MeshStandardMaterial({
  color: 0xe7f4fc,
  transparent: true,
  opacity: 0.22,
  roughness: 0.12,
  depthWrite: false,
});
const lit = new T.MeshBasicMaterial({color: GARDEN_WARM});
const glass = new T.MeshStandardMaterial({color: 0x9aa5a6, roughness: 0.28});
const sides = [-1, 1];
const turn = Math.PI * 2;
const up = new T.Vector3(0, 1, 0);

export function buildBackyard(group: T.Group, item: Item3d, finish: (color: number) => T.Material): void {
  const body = hexOf(item.color);
  const shell = gardenFinish('iron', body);
  const timber =
    realMaterials() && (item.tex || item.color === 'oak' || item.color === 'walnut')
      ? finish(body)
      : gardenFinish('plank', body);
  const variant = plantIds.has(item.model) ? plantVariant(item.id) : 0;
  const random = gardenRandom(17 + variant);
  const frame = new T.Group();
  group.add(frame);
  const bulbs: T.Mesh[] = [];
  function part(paint: Paint, geometry: T.BufferGeometry, x: number, y: number, z: number): T.Mesh {
    const mesh = new T.Mesh(geometry, typeof paint === 'number' ? finish(paint) : paint);
    mesh.position.set(x, y, z);
    mesh.castShadow = paint !== clear;
    mesh.receiveShadow = true;
    frame.add(mesh);
    if (paint === lit) bulbs.push(mesh);
    return mesh;
  }
  function box(
    paint: Paint,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
  ): T.Mesh {
    const mesh = part(paint, r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d), x, y, z);
    if (paint === timber || paint === teak) plankUV(mesh, w, h, d);
    return mesh;
  }
  function turned(paint: Paint, profile: [number, number][], segments = 32): T.Mesh {
    return part(
      paint,
      new T.LatheGeometry(
        profile.map(([r, y]) => new T.Vector2(r, y)),
        segments,
      ),
      0,
      0,
      0,
    );
  }
  function post(
    paint: Paint,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    top = r,
    segments = 20,
  ): T.Mesh {
    return part(paint, new T.CylinderGeometry(top, r, h, segments), x, y, z);
  }
  function rod(paint: Paint, start: Point, end: Point, r: number, tip = r, segments = 10): T.Mesh {
    const from = new T.Vector3(...start);
    const to = new T.Vector3(...end);
    const middle = from.clone().lerp(to, 0.5);
    const mesh = post(paint, middle.x, middle.y, middle.z, r, from.distanceTo(to), tip, segments);
    mesh.quaternion.setFromUnitVectors(up, to.sub(from).normalize());
    return mesh;
  }
  function oval(paint: Paint, x: number, y: number, z: number, w: number, h: number, d: number): T.Mesh {
    const mesh = part(paint, new T.SphereGeometry(1, 12, 8), x, y, z);
    mesh.scale.set(w, h, d);
    return mesh;
  }
  function cluster(
    paint: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    detail = 0,
  ): T.Mesh {
    const mesh = part(paint, new T.IcosahedronGeometry(1, detail), x, y, z);
    mesh.rotation.y = x * 13 + z * 5;
    mesh.scale.set(w, h, d);
    return mesh;
  }

  switch (item.model) {
    case 'lampPost': {
      // Cast base, fluted shaft and a swept octagonal copper cap.
      turned(shell, [
        [0.167, 0],
        [0.17, 0.032],
        [0.153, 0.044],
        [0.14, 0.079],
        [0.105, 0.094],
        [0.082, 0.16],
        [0.073, 0.38],
        [0.082, 0.41],
        [0.055, 0.46],
        [0.035, 1.68],
        [0.058, 1.72],
        [0.047, 1.766],
        [0.091, 1.823],
        [0.155, 1.85],
        [0.154, 1.868],
        [0, 1.868],
      ]);
      for (const y of [0.1, 0.408, 0.448, 1.722, 1.843])
        post(brass, 0, y, 0, y < 0.43 ? 0.106 : y > 1.8 ? 0.143 : 0.066, 0.012);
      for (let i = 0; i < 12; i++) {
        const a = (i * turn) / 12;
        const x = Math.cos(a);
        const z = Math.sin(a);
        rod(shell, [x * 0.054, 0.46, z * 0.054], [x * 0.035, 1.68, z * 0.035], 0.006, 0.004, 6);
        if (i % 3 === 0) post(iron, x * 0.136, 0.061, z * 0.136, 0.012, 0.032, 0.012, 6);
      }
      post(brass, 0, 1.91, 0, 0.041, 0.086);
      oval(lit, 0, 2.025, 0, 0.077, 0.123, 0.077);
      part(clear, new T.CylinderGeometry(0.177, 0.132, 0.33, 8, 1, true), 0, 2.025, 0);
      for (let i = 0; i < 8; i++) {
        const a = (i * turn) / 8;
        const x = Math.cos(a);
        const z = Math.sin(a);
        rod(shell, [0.134 * x, 1.85, 0.134 * z], [0.18 * x, 2.2, 0.18 * z], 0.009);
        const next = a + turn / 8;
        rod(
          shell,
          [0.166 * x, 2.094, 0.166 * z],
          [0.166 * Math.cos(next), 2.094, 0.166 * Math.sin(next)],
          0.005,
        );
      }
      post(shell, 0, 2.194, 0, 0.23, 0.028, 0.23, 8);
      post(brass, 0, 2.211, 0, 0.218, 0.008, 0.219, 8);
      turned(
        shell,
        [
          [0.223, 2.213],
          [0.158, 2.232],
          [0.101, 2.267],
          [0.066, 2.314],
          [0.032, 2.331],
          [0, 2.331],
        ],
        8,
      );
      post(brass, 0, 2.337, 0, 0.049, 0.019);
      oval(shell, 0, 2.374, 0, 0.035, 0.042, 0.035);
      break;
    }
    case 'treeSpot': {
      turned(shell, [
        [0.078, 0],
        [0.078, 0.011],
        [0.073, 0.019],
        [0.035, 0.03],
        [0.019, 0.04],
        [0.015, 0.12],
        [0, 0.12],
      ]);
      post(brass, 0, 0.043, 0, 0.019, 0.006);
      box(shell, 0, 0.129, 0, 0.146, 0.016, 0.04, 0.004);
      for (const side of sides) {
        box(shell, side * 0.068, 0.17, 0, 0.012, 0.11, 0.04, 0.005);
        rod(iron, [side * 0.053, 0.21, 0], [side * 0.077, 0.21, 0], 0.018, 0.018, 20);
        rod(brass, [side * 0.077, 0.21, 0], [side * 0.081, 0.21, 0], 0.011, 0.011, 6);
        for (const z of [-0.038, 0.038]) post(steel, side * 0.046, 0.024, z, 0.005, 0.006, 0.005, 6);
      }
      rod(shell, [0, 0.14, -0.07], [0, 0.267, 0.057], 0.047, 0.064, 36);
      for (let i = 0; i < 5; i++) {
        const y = 0.149 + i * 0.012;
        rod(iron, [0, y, y - 0.21], [0, y + 0.004, y - 0.206], 0.054 + 0.002 * i, 0.054 + 0.002 * i, 32);
      }
      rod(iron, [0, 0.261, 0.051], [0, 0.288, 0.078], 0.072, 0.072, 40);
      rod(brass, [0, 0.267, 0.057], [0, 0.269, 0.059], 0.073, 0.073, 40);
      rod(steel, [0, 0.287, 0.077], [0, 0.289, 0.079], 0.061, 0.061, 40);
      for (let i = 0; i < 7; i++) {
        const a = (turn * i) / 6;
        const x = i === 6 ? 0 : 0.037 * Math.cos(a);
        const offset = i === 6 ? 0 : 0.026 * Math.sin(a);
        const y = 0.289 + offset;
        const z = 0.079 - offset;
        rod(brass, [x, y, z], [x, y + 0.002, z + 0.002], 0.017, 0.016, 20);
        rod(lit, [x, y + 0.002, z + 0.002], [x, y + 0.003, z + 0.003], 0.013, 0.013, 20);
      }
      oval(clear, 0, 0.293, 0.083, 0.062, 0.009, 0.062).rotation.x = Math.PI / 4;
      break;
    }
    case 'wallLantern':
      box(shell, 0, 0.16, -0.074, 0.16, 0.235, 0.042, 0.01);
      box(iron, 0, 0.16, -0.03, 0.073, 0.09, 0.062, 0.009);
      post(shell, 0, 0.16, 0.026, 0.069, 0.228, 0.069, 48);
      for (let i = 0; i < 36; i++) {
        const a = (i * turn) / 36;
        post(shell, 0.069 * Math.sin(a), 0.16, 0.026 + 0.069 * Math.cos(a), 0.003, 0.188, 0.003, 8);
      }
      for (const side of sides) {
        post(brass, 0, 0.16 + side * 0.106, 0.026, 0.07, 0.006, 0.07, 48);
        post(lit, 0, 0.16 + side * 0.134, 0.026, 0.066, 0.04, 0.066, 48);
        post(shell, 0, 0.16 + side * 0.155, 0.026, 0.07, 0.01, 0.07, 48);
        post(brass, 0, 0.16 + side * 0.16, 0.026, 0.057, 0.002, 0.057, 48);
        post(lit, 0, 0.16 + side * 0.161, 0.026, 0.051, 0.002, 0.051, 48);
        for (const x of [-0.065, 0.065])
          rod(steel, [x, 0.16 + side * 0.097, -0.056], [x, 0.16 + side * 0.097, -0.05], 0.004);
      }
      break;
    case 'festoon': {
      for (const side of sides) {
        const x = side * 1.78;
        post(shell, x, 0.036, 0, 0.12, 0.072, 0.105);
        post(shell, x, 1.26, 0, 0.037, 2.46, 0.026);
        post(brass, x, 2.46, 0, 0.033, 0.08);
        post(iron, x, 0.147, 0, 0.054, 0.156, 0.045);
        post(brass, x, 0.23, 0, 0.046, 0.014);
        oval(shell, x, 2.506, 0, 0.036, 0.024, 0.036);
      }
      const spans = 24;
      const cable = (i: number): Point => {
        const t = (2 * i) / spans - 1;
        return [t * 1.78, 2.18 + 0.28 * t * t, 0];
      };
      for (let i = 1; i <= spans; i++) {
        const [x, y, z] = cable(i);
        rod(iron, cable(i - 1), [x, y, z], 0.009);
        if (i % 2) {
          post(iron, x, y - 0.031, 0, 0.018, 0.065);
          post(brass, x, y - 0.061, 0, 0.023, 0.016);
          post(iron, x, y - 0.076, 0, 0.037, 0.018, 0.023);
          oval(clear, x, y - 0.124, 0, 0.053, 0.067, 0.053);
          oval(lit, x, y - 0.128, 0, 0.036, 0.046, 0.036);
        }
      }
      break;
    }
    case 'pine':
    case 'thuja':
    case 'willow':
    case 'birch':
    case 'appleTree':
    case 'magnolia':
    case 'oliveTree':
    case 'acer':
    case 'palm':
    case 'oakTree':
    case 'juniper':
    case 'boxwood':
    case 'gardenMaple':
    case 'cherry':
    case 'spruce':
    case 'hedge':
      plantTree(frame, item.model, body, variant);
      break;
    case 'fountain': {
      const marble = gardenFinish('stone', body);
      const water = gardenFinish('steel', 0x64bdd1);
      turned(
        marble,
        [
          [0, 0],
          [0.94, 0],
          [0.99, 0.04],
          [1, 0.24],
          [1.04, 0.26],
          [1.04, 0.32],
          [0.91, 0.32],
          [0.88, 0.24],
          [0.82, 0.15],
          [0, 0.15],
        ],
        56,
      );
      post(water, 0, 0.21, 0, 0.92, 0.08, 0.92, 56);
      turned(marble, [
        [0, 0.2],
        [0.34, 0.2],
        [0.33, 0.34],
        [0.17, 0.38],
        [0.1, 0.79],
        [0.26, 0.83],
        [0.49, 0.91],
        [0.55, 1.04],
        [0.56, 1.12],
        [0.49, 1.12],
        [0.4, 1],
        [0, 1],
      ]);
      post(water, 0, 1.04, 0, 0.48, 0.07, 0.48, 40);
      post(brass, 0, 1.11, 0, 0.09, 0.18, 0.04);
      const jets = new T.Group();
      jets.userData.moves = true;
      group.add(jets);
      for (let i = 0; i < 18; i++) {
        const a = (i * turn) / 18;
        const arc = new T.CatmullRomCurve3(
          Array.from({length: 10}, (_, k) => {
            const t = k / 9;
            const reach = i % 2 ? t * 0.41 : 0.52 + t * 0.28;
            const y = i % 2 ? 1.19 + 1.94 * t * (1 - t) - 0.15 * t : 1.11 - 0.88 * t * t;
            return new T.Vector3(Math.cos(a) * reach, y, Math.sin(a) * reach);
          }),
        );
        const jet = part(water, new T.TubeGeometry(arc, 14, i % 2 ? 0.017 : 0.021, 5), 0, 0, 0);
        jet.castShadow = false;
        jets.add(jet);
      }
      frame.add(jets);
      group.userData.setPower = (on: boolean): void => {
        jets.visible = item.power ? on : true;
      };
      jets.visible = item.power?.on ?? true;
      break;
    }
    case 'boulders':
      for (let i = 0; i < 7; i++) {
        const rock = part(
          gardenFinish('stone', i % 2 ? 0xada696 : body),
          new T.IcosahedronGeometry(1, 1),
          0.51 * Math.sin(i * 2.4),
          0.1,
          0.34 * Math.cos(i * 2.4),
        );
        const size = 0.62 - i * 0.067;
        rock.scale.set(size, size * (0.49 + random() * 0.4), size * 0.78);
        rock.rotation.set(random(), i, random());
      }
      break;
    case 'urn':
    case 'rockBed':
    case 'lavender':
    case 'grassTuft':
    case 'hydrangea':
    case 'roseBush':
      shrub();
      break;
    case 'flowerBed':
      flowers();
      break;
    case 'mangal':
      brazier();
      break;
    case 'gardenSink':
      sink();
      break;
    case 'logRack':
      rack();
      break;
    case 'pizzaOven':
      oven();
      break;
    case 'slatBench':
      for (const side of sides) {
        const x = side * 0.646;
        box(stone, x, 0.204, 0, 0.212, 0.388, 0.425, 0.016);
        box(iron, x, 0.012, 0, 0.174, 0.024, 0.393);
        box(iron, x, 0.404, 0, 0.14, 0.018, 0.423);
      }
      for (let i = -2; i <= 2; i++) {
        box(timber, 0, 0.436, i * 0.094, 1.8, 0.048, 0.084, 0.007);
        for (const x of [-0.646, 0.646]) post(steel, x, 0.46, i * 0.094, 0.006, 0.002);
      }
      break;
    case 'picnicSet':
      picnicTable();
      break;
    case 'gardenBench':
      bench();
      break;
    case 'gardenSwing':
      swing();
      break;
    default:
      throw Error('Unknown garden model');
  }
  // Include the outermost leaves and sloping parts in the footprint the user sees on the plan.
  const bounds = new T.Box3().setFromObject(frame, true);
  const centre = bounds.getCenter(new T.Vector3());
  const size = bounds.getSize(new T.Vector3());
  frame.scale.set(item.w / size.x, item.h / size.y, item.d / size.z);
  frame.position.set(-centre.x, -bounds.min.y, -centre.z).multiply(frame.scale);
  if (item.power && bulbs.length) {
    // Only the lenses stay out of the static batches. Switching one lamp never changes a shared material.
    const lenses = new T.Group();
    lenses.userData.moves = true;
    lenses.scale.copy(frame.scale);
    lenses.position.copy(frame.position);
    lenses.add(...bulbs);
    group.add(lenses);
    const glow = lit.clone();
    bulbs[0].geometry.addEventListener('dispose', () => glow.dispose());
    group.userData.setPower = (on: boolean, power?: SwitchPower): void => {
      if (on)
        glow.color.set(power?.lightColor ?? GARDEN_WARM).multiplyScalar(Math.max(0.08, power?.level ?? 1));
      for (const bulb of bulbs) bulb.material = on ? glow : glass;
    };
    group.userData.setPower(item.power.ok && item.power.on, item.power);
  }

  if (item.model === 'fountain') {
    const jets = frame.children.find(child => child.userData.moves);
    if (jets) {
      jets.scale.copy(frame.scale);
      jets.position.copy(frame.position);
      group.add(jets);
    }
  }
  // Folded blades and cupped petals share a short strip, broadening away from the stem.
  function blade(
    colour: number,
    base: Point,
    angle: number,
    length: number,
    width: number,
    rise: number,
    bend: number,
  ): void {
    const vertices: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const radius = width * (i === 0 || i === 4 ? 0.05 : Math.sin(Math.PI * t) ** 0.68);
      for (const side of [-1, 0, 1]) {
        const x = length * t * Math.cos(angle) - side * radius * Math.sin(angle);
        const z = length * t * Math.sin(angle) + side * radius * Math.cos(angle);
        vertices.push(
          base[0] + x,
          base[1] + rise * t + bend * t * t + Math.abs(side) * radius * 0.29,
          base[2] + z,
        );
        if (i > 0 && side >= 0) {
          const k = vertices.length / 3 - 1;
          indices.push(k - 4, k - 3, k - 1, k - 1, k - 3, k);
        }
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    part(gardenFinish('petal', colour), geometry, 0, 0, 0);
  }
  function shrub(): void {
    const urn = item.model === 'urn';
    const bed = item.model === 'rockBed';
    const grass = item.model === 'grassTuft';
    const lavender = item.model === 'lavender';
    const base = urn ? 0.78 : bed ? 0.27 : 0;
    if (urn)
      turned(gardenFinish('clay', body), [
        [0, 0],
        [0.22, 0],
        [0.24, 0.08],
        [0.28, 0.46],
        [0.33, 0.72],
        [0.35, 0.73],
        [0.35, 0.81],
        [0.29, 0.81],
        [0.28, 0.74],
        [0, 0.7],
      ]);
    if (bed) {
      for (let i = 0; i < 24; i++) {
        const a = (i * turn) / 24;
        const block = box(
          gardenFinish('stone', body),
          Math.cos(a) * 0.89,
          0.15,
          Math.sin(a) * 0.89,
          0.18,
          0.3,
          0.226,
          0.026,
        );
        block.rotation.y = -a;
      }
    }
    if (base) post(0x422e21, 0, base - 0.08, 0, urn ? 0.3 : 0.84, 0.16, urn ? 0.3 : 0.84, 42);
    const count = grass ? 310 : lavender ? 93 : bed ? 67 : 34;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4;
      const t = Math.sqrt((i + 1) / count);
      const radius = t * (bed ? 0.69 : urn ? 0.19 : 0.16);
      const start: Point = [radius * Math.cos(a), base, radius * Math.sin(a)];
      if (grass) {
        blade(
          [body, 0x778f31, 0xc7ba6b][i % 3],
          start,
          a,
          t * 0.47,
          0.01 + random() * 0.012,
          1.12 + random() * 0.32,
          -t * 0.79,
        );
        continue;
      }
      const rise =
        (urn || bed ? 0.38 : lavender ? 0.66 : 0.97) * (1 - 0.48 * t * t) * (0.85 + random() * 0.36);
      const end: Point = [start[0] * 1.76, base + rise, start[2] * 1.76];
      if (bed) {
        end[0] = start[0];
        end[2] = start[2];
      }
      rod(0x486228, start, end, 0.006, 0.003, 5);
      for (let k = 0; k < 9; k++) {
        const f = k / 11;
        blade(
          [bed || urn ? 0x456626 : body, 0x497032, 0x729346][k % 3],
          [start[0] * (1 - f) + f * end[0], base + rise * f, start[2] * (1 - f) + f * end[2]],
          a + 2.4 * k,
          lavender ? 0.056 : 0.14,
          lavender ? 0.009 : 0.05,
          0.13,
          -0.105,
        );
      }
      if (lavender) {
        for (let j = 0; j < 6; j++)
          cluster(j % 2 ? 0xa991e0 : 0x7453a5, end[0], end[1] + j * 0.018, end[2], 0.017, 0.02, 0.016);
      } else if (item.model === 'hydrangea') {
        for (let j = 0; j < 34; j++) {
          const y = (2 * j) / 34 - 1;
          const r = Math.sqrt(1 - y * y) * 0.094;
          cluster(
            [0xb4b6f8, 0x8c92db, 0xd8c3ee][j % 3],
            end[0] + r * Math.cos(j * 2.4),
            end[1] + y * 0.094,
            end[2] + r * Math.sin(j * 2.4),
            0.036,
            0.034,
            0.035,
          );
        }
      } else
        for (let j = 0; j < 17; j++) {
          const f = j / 17;
          blade(
            bed || urn ? [0xffad3a, 0xffeabb, 0xf86a43][i % 3] : [0xcd2846, 0xf85767, 0xb41233][j % 3],
            end,
            a + 2.4 * j,
            0.085 * f,
            0.034,
            0.081,
            -f * 0.076,
          );
        }
    }
  }
  function flowers(): void {
    box(0x483529, 0, 0.18, 0, 1.52, 0.31, 0.62);
    for (const side of sides) {
      for (let i = 0; i < 3; i++) {
        box(timber, 0, 0.064 + i * 0.119, side * 0.33, 1.6, 0.111, 0.05, 0.006);
        box(timber, side * 0.775, 0.064 + i * 0.119, 0, 0.05, 0.111, 0.61, 0.006);
      }
      for (const x of [-0.68, 0.68]) {
        box(iron, x, 0.18, side * 0.358, 0.045, 0.36, 0.01);
        for (const y of [0.06, 0.3]) rod(brass, [x, y, side * 0.36], [x, y, side * 0.368], 0.01);
      }
    }
    for (let i = 0; i < 36; i++) {
      const x = ((i % 9) - 4) * 0.164 + random() * 0.08 - 0.04;
      const z = (Math.floor(i / 9) - 1.5) * 0.14 + random() * 0.06 - 0.03;
      const y = 0.54 + random() * 0.2 - z * 0.16;
      const base: Point = [x, 0.328, z];
      const centre: Point = [x + random() * 0.092 - 0.046, y, z + random() * 0.07 - 0.035];
      rod(0x517932, base, centre, 0.005, 0.003, 5);
      for (let j = 0; j < 8; j++) {
        blade(
          [0x355722, 0x628632, 0x86a344][j % 3],
          base,
          j * 2.4 + i,
          0.08 + random() * 0.077,
          0.016 + random() * 0.016,
          0.27 + random() * 0.17,
          -0.236,
        );
      }
      const colour = [0xffcb36, 0xf15b46, 0xfff7e6, 0xd34368][Math.floor(random() * 4)];
      for (let j = 0; j < 11; j++) {
        blade(
          colour,
          centre,
          (j * turn) / 11 + i,
          0.054 + random() * 0.017,
          0.017,
          0.053 + random() * 0.022,
          -0.061,
        );
      }
      const [cx, cy, cz] = centre;
      cluster(0x9c5122, cx, cy + 0.013, cz, 0.025, 0.016, 0.025, 1);
      for (let j = 0; j < 9; j++)
        cluster(
          0xffae23,
          cx + 0.019 * Math.sin((j * turn) / 9),
          cy + 0.021,
          cz + 0.019 * Math.cos((j * turn) / 9),
          0.005,
          0.006,
          0.005,
        );
    }
  }

  function brazier(): void {
    for (const side of sides) {
      for (const x of [-0.36, 0.36]) box(iron, x, 0.355, side * 0.182, 0.039, 0.71, 0.039);
      box(shell, 0, 0.77, side * 0.2, 0.84, 0.2, 0.016);
      box(shell, side * 0.41, 0.77, 0, 0.02, 0.2, 0.39);
      for (let i = -6; i <= 6; i++) {
        const x = i * 0.056;
        rod(charcoal, [x, 0.721, side * 0.205], [x, 0.721, side * 0.211], 0.014);
      }
      box(iron, side * 0.49, 0.822, 0, 0.264, 0.031, 0.36);
      for (let i = 0; i < 5; i++) box(teak, side * 0.524, 0.849, (i - 2) * 0.076, 0.196, 0.025, 0.069, 0.005);
    }
    for (const side of sides) {
      box(iron, 0, 0.174, side * 0.176, 0.75, 0.041, 0.028, 0.003);
      box(steel, 0, 0.867, side * 0.201, 0.84, 0.009, 0.022);
      for (const x of [-0.36, 0.36]) {
        box(shell, x, 0.027, side * 0.182, 0.057, 0.054, 0.057, 0.005);
        rod(steel, [x, 0.802, side * 0.207], [x, 0.802, side * 0.216], 0.009, 0.009, 6);
      }
      rod(iron, [side * 0.365, 0.636, 0], [side * 0.569, 0.815, 0], 0.014);
    }
    for (let i = -6; i <= 6; i++) box(shell, i * 0.053, 0.196, 0, 0.036, 0.018, 0.378, 0.003);

    box(charcoal, 0, 0.76, 0, 0.83, 0.159, 0.39);
    for (let i = 0; i < 40; i++)
      cluster(
        i % 5 ? 0x4a4140 : 0xdd6128,
        ((i % 10) - 4.5) * 0.075,
        0.839,
        (Math.floor(i / 10) - 1.5) * 0.085,
        0.043,
        0.023,
        0.042,
      );
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.099;
      rod(steel, [x, 0.879, -0.248], [x, 0.879, 0.261], 0.008);
      rod(teak, [x, 0.879, 0.225], [x, 0.879, 0.337], 0.017, 0.013, 16);
      for (const z of [0.227, 0.331]) rod(brass, [x, 0.879, z], [x, 0.879, z + 0.008], 0.018);
      for (let j = -2; j <= 2; j++) {
        const z = j * 0.061;
        const angle = random() * Math.PI;
        if ((i + j) % 3 === 0) {
          oval(j % 2 ? 0xe25c25 : 0x8fa03e, x, 0.881, z, 0.038, 0.039, 0.025).rotation.z = angle;
        } else {
          const meat = box(
            (i + j) % 2 ? 0x90432a : 0xb04f2c,
            x,
            0.884,
            z,
            0.062 + random() * 0.012,
            0.063,
            0.06,
            0.021,
          );
          meat.rotation.z = angle;
          for (const side of sides) {
            box(0x5b291c, x, 0.916, z + 0.011 * side, 0.043, 0.005, 0.004).rotation.y = 0.27;
          }
        }
      }
    }
  }

  function sink(): void {
    box(iron, 0, 0.431, 0, 1.41, 0.77, 0.568);
    for (const side of sides) {
      for (const z of [-0.235, 0.235]) box(iron, side * 0.64, 0.05, z, 0.07, 0.1, 0.07);
      box(timber, side * 0.711, 0.46, 0, 0.03, 0.77, 0.58);
    }
    for (let i = -1; i <= 1; i++) {
      for (let j = -3; j <= 3; j++)
        box(timber, i * 0.473 + j * 0.066, 0.464, 0.292, 0.062, 0.736, 0.027, 0.004);
      box(iron, i * 0.473, 0.741, 0.316, 0.183, 0.024, 0.032, 0.004);
    }
    // Leave a real opening in the counter, with the drain below its rim.
    box(stone, -0.385, 0.862, 0, 0.73, 0.076, 0.65);
    box(stone, 0.664, 0.862, 0, 0.172, 0.076, 0.65);
    for (const side of sides) box(stone, 0.279, 0.862, side * 0.271, 0.598, 0.076, 0.108);
    box(steel, 0.279, 0.816, 0, 0.6, 0.017, 0.435);
    post(iron, 0.279, 0.826, 0, 0.043, 0.006);
    post(steel, 0.279, 0.83, 0, 0.038, 0.004);
    for (let i = 0; i < 10; i++)
      post(
        iron,
        0.279 + Math.cos((i * turn) / 10) * 0.026,
        0.833,
        Math.sin((i * turn) / 10) * 0.026,
        0.005,
        0.002,
        0.005,
        8,
      );
    post(brass, 0.28, 0.907, -0.269, 0.04, 0.019);
    post(steel, 0.28, 1.078, -0.039, 0.023, 0.011);
    for (let i = -2; i <= 2; i++) box(steel, 0.641 + i * 0.025, 0.901, 0, 0.005, 0.003, 0.414);

    for (const side of sides) {
      box(steel, 0.279 + side * 0.298, 0.868, 0, 0.022, 0.093, 0.47);
      box(steel, 0.279, 0.868, side * 0.217, 0.599, 0.093, 0.026);
    }
    post(iron, 0.28, 1.017, -0.269, 0.024, 0.243);
    const arc = new T.TorusGeometry(0.115, 0.018, 8, 18, Math.PI);
    part(iron, arc, 0.28, 1.134, -0.154).rotation.y = Math.PI / 2;
    post(iron, 0.28, 1.103, -0.039, 0.021, 0.075);
    rod(brass, [0.28, 0.954, -0.269], [0.398, 0.995, -0.269], 0.012);
    box(teak, -0.38, 0.919, 0.01, 0.49, 0.038, 0.34, 0.017);
    for (let i = 0; i < 3; i++) {
      const x = -0.49 + i * 0.105;
      const z = 0.043 * Math.cos(i * 3);
      oval(i === 2 ? 0xe8bd37 : 0xd43a24, x, 0.982, z, 0.053, 0.045, 0.052);
      for (let j = 0; j < 5; j++)
        rod(
          0x476228,
          [x, 1.027, z],
          [x + 0.029 * Math.sin((j * turn) / 5), 1.023, z + 0.029 * Math.cos((j * turn) / 5)],
          0.007,
          0.001,
          5,
        );
      rod(0x476228, [x, 1.027, z], [x + 0.004, 1.043, z], 0.004, 0.003);
    }
    // Folded tea towel over the left handle.
    box(gardenFinish('weave', cream), -0.474, 0.601, 0.339, 0.137, 0.307, 0.022, 0.009);
    for (const y of [0.473, 0.484, 0.502]) box(0x396268, -0.474, y, 0.351, 0.135, 0.005, 0.002);
  }

  function logs(columns: number, rows: number, start: number, r: number, z: number): void {
    for (let row = 0; row < rows; row++) {
      const count = columns - (row % 2);
      for (let col = 0; col < count; col++) {
        const x = (col - (count - 1) / 2) * 2.02 * r;
        const y = start + r + row * 1.76 * r;
        const front = z + 0.03 * Math.sin(row * 6.9 + col * 3);
        const radius = r * (0.91 + random() * 0.11);
        const cut = gardenFinish('log', [0xe5b07a, 0xbb8852, 0xe7c498][Math.floor(random() * 3)]);
        const angle = random() * turn;
        const log = rod(col % 2 ? bark : 0x774d32, [x, y, front - 0.41], [x, y, front], radius, radius, 11);
        const end = rod(cut, [x, y, front], [x, y, front + 0.003], radius * 0.88, radius * 0.88, 11);
        for (const mesh of [log, end]) {
          mesh.rotateY(angle);
          mesh.scale.x = 0.91 + 0.09 * Math.sin(angle);
        }
      }
    }
  }

  function rack(): void {
    for (const side of sides) {
      for (const z of [-0.201, 0.201]) box(shell, side * 0.578, 0.722, z, 0.052, 1.444, 0.052);
      for (const y of [0.12, 0.81, 1.39]) box(shell, side * 0.578, y, 0, 0.046, 0.053, 0.45);
      rod(shell, [side * 0.556, 0.12, -0.208], [-side * 0.556, 1.381, -0.208], 0.016);
    }
    box(shell, 0, 0.094, 0, 1.18, 0.065, 0.465);
    box(shell, 0, 1.462, 0, 1.32, 0.068, 0.53, 0.008).rotation.x = 0.107;
    for (let i = -4; i <= 4; i++)
      box(shell, i * 0.14, 1.499, 0, 0.017, 0.016, 0.524, 0.004).rotation.x = 0.107;
    for (const side of sides) {
      for (const y of [0.12, 0.81, 1.39])
        rod(steel, [side * 0.578, y, 0.221], [side * 0.578, y, 0.236], 0.013, 0.013, 6);
      box(shell, side * 0.578, 0.029, 0, 0.087, 0.058, 0.49, 0.008);
    }
    logs(8, 10, 0.127, 0.068, 0.221);
  }

  function oven(): void {
    for (const x of [-0.483, 0.483]) box(cream, x, 0.526, 0, 0.197, 0.744, 1.006);
    box(cream, 0, 0.526, -0.415, 0.87, 0.744, 0.17);
    box(stone, 0, 0.08, 0, 1.159, 0.16, 1.01);
    logs(5, 4, 0.16, 0.073, 0.437);
    box(stone, 0, 0.938, 0, 1.28, 0.098, 1.2, 0.016);
    // Stagger courses around the dome and leave narrow mortar joints.
    part(0x916f59, new T.SphereGeometry(0.557, 48, 24, 0, turn, 0, Math.PI / 2), 0, 0.986, -0.022);
    const course = Math.PI / 20;
    const tile = realMaterials() && item.tex ? finish(body) : gardenFinish('clay', body);
    for (let row = 0; row < 10; row++) {
      const count = Math.round(24 * Math.sin((row + 0.5) * course));
      const span = turn / count;
      for (let j = 0; j < count; j++) {
        const brick = new T.SphereGeometry(
          0.562,
          5,
          3,
          span * (j + (row % 2) / 2),
          span - 0.009,
          row * course,
          course - 0.009,
        );
        part(tile, brick, 0, 0.986, -0.022);
      }
    }
    post(iron, 0, 1.54, -0.128, 0.128, 0.057, 0.111);
    for (const y of [1.578, 1.855]) post(steel, 0, y, -0.128, 0.097, 0.021);

    post(iron, 0, 1.711, -0.128, 0.091, 0.561);
    post(iron, 0, 2.012, -0.128, 0.146, 0.076, 0.056);
    post(brass, 0, 1.92, -0.128, 0.096, 0.027);
    // The arched throat projects beyond the dome. Each brick follows the arch.
    box(charcoal, 0, 1.059, 0.436, 0.526, 0.15, 0.298);
    rod(charcoal, [0, 1.13, 0.332], [0, 1.13, 0.586], 0.221, 0.221, 32);
    for (const side of sides) box(cream, side * 0.257, 1.059, 0.47, 0.078, 0.15, 0.248);
    for (let i = 0; i < 13; i++) {
      const a = ((i + 0.5) * Math.PI) / 13;
      box(
        i % 2 ? cream : 0xd9c2a5,
        0.26 * Math.cos(a),
        1.13 + 0.26 * Math.sin(a),
        0.473,
        0.059,
        0.081,
        0.25,
      ).rotation.z = a - Math.PI / 2;
    }
    for (let i = -5; i <= 5; i++) {
      const x = i * 0.032;
      const height = 0.052 + random() * 0.112;
      const flame = part(
        i % 2 ? 0xf86a25 : 0xffbd49,
        new T.ConeGeometry(0.026, height, 8),
        x,
        1.009 + height / 2,
        0.59,
      );
      flame.scale.z = 0.24;
      flame.rotation.z = 0.23 * Math.sin(i);
    }
    for (const side of sides) rod(bark, [side * 0.16, 1.009, 0.599], [-side * 0.064, 1.043, 0.602], 0.021);
    box(stone, 0, 0.993, 0.628, 0.688, 0.041, 0.176, 0.009);
    for (const x of [-0.483, 0.483])
      for (let i = 0; i < 8; i++)
        box(
          gardenFinish('stone', i % 2 ? cream : 0xdac3a9),
          x,
          0.202 + i * 0.092,
          0.487,
          0.205,
          0.088,
          0.053,
          0.005,
        );
  }

  function picnicTable(): void {
    for (const side of sides) {
      const x = side * 0.684;
      box(timber, x, 0.674, 0, 0.07, 0.09, 0.735, 0.006);
      box(timber, x, 0.36, 0, 0.07, 0.103, 1.61, 0.006);
      // Paired A-frames, through bolts and diagonal braces under the top.
      for (const leg of sides) {
        box(timber, x - side * 0.072, 0.363, leg * 0.399, 0.074, 0.762, 0.104, 0.006).rotation.x =
          -leg * 0.49;
        for (const y of [0.36, 0.674]) {
          const z = leg * (0.399 + (0.363 - y) * 0.533);
          rod(steel, [x, y, z], [x + side * 0.045, y, z], 0.018, 0.018, 6);
        }
      }
      box(timber, side * 0.38, 0.528, 0, 0.59, 0.073, 0.066, 0.005).rotation.z = -side * 0.55;
    }
    box(timber, 0, 0.682, 0, 1.32, 0.08, 0.067, 0.005);
    for (let i = -2; i <= 2; i++) box(timber, 0, 0.744, i * 0.153, 1.9, 0.052, 0.145, 0.008);
    for (const side of sides)
      for (const offset of [0.604, 0.756]) box(timber, 0, 0.438, side * offset, 1.9, 0.054, 0.143, 0.008);
  }

  function bench(): void {
    for (const side of sides) {
      const x = side * 0.676;
      for (const z of [-0.234, 0.234]) {
        rod(iron, [x, 0.014, z], [x, 0.42, z * 0.75], 0.031);
        box(iron, x, 0.014, z, 0.088, 0.028, 0.096, 0.009);
      }
      box(iron, x, 0.387, 0, 0.057, 0.057, 0.55);
      rod(iron, [x, 0.4, -0.198], [x, 0.851, -0.308], 0.027);
      const rail = new T.CatmullRomCurve3([
        new T.Vector3(x, 0.36, 0.194),
        new T.Vector3(x, 0.523, 0.252),
        new T.Vector3(x, 0.61, 0.179),
        new T.Vector3(x, 0.61, -0.201),
      ]);
      part(iron, new T.TubeGeometry(rail, 22, 0.019, 10), 0, 0, 0);
      const scroll = part(iron, new T.TorusGeometry(0.059, 0.011, 8, 24), x, 0.544, 0.151);
      scroll.rotation.y = Math.PI / 2;
      for (const z of [-0.18, 0.18]) post(brass, x, 0.661, z, 0.009, 0.005);
      rod(iron, [x, 0.362, -0.146], [x * 0.66, 0.215, -0.146], 0.014);

      box(iron, x, 0.62, -0.006, 0.05, 0.034, 0.512, 0.009);
      box(timber, x, 0.648, -0.006, 0.081, 0.026, 0.519, 0.011);
    }
    rod(iron, [-0.676, 0.215, -0.146], [0.676, 0.215, -0.146], 0.023);
    for (let i = 0; i < 5; i++) {
      const z = 0.267 - i * 0.097;
      const y = 0.438 + 0.004 * (i - 2) ** 2;
      box(timber, 0, y, z, 1.65, 0.046, 0.088, 0.008).rotation.x = 0.08 * (i - 2);
      for (const x of [-0.676, 0.676]) post(brass, x, y + 0.024, z, 0.008, 0.004, 0.008, 8);
    }
    for (let i = 0; i < 4; i++) {
      const y = 0.524 + i * 0.099;
      const z = -0.181 - i * 0.024;
      box(timber, 0, y, z, 1.65, 0.09, 0.043, 0.008).rotation.x = -0.24;
      for (const x of [-0.676, 0.676]) rod(brass, [x, y, z + 0.019], [x, y + 0.001, z + 0.026], 0.009);
    }
  }

  function swing(): void {
    const canvas = realMaterials() && item.tex ? finish(body) : gardenFinish('weave', body);
    const linen = gardenFinish('weave', cream);
    for (const side of sides) {
      const x = side * 0.94;
      for (const z of [-0.61, 0.61]) {
        rod(iron, [x, 0.023, z], [x, 1.783, 0], 0.034);
        box(iron, x, 0.021, z, 0.11, 0.042, 0.134, 0.009);
      }
      rod(iron, [x, 0.51, -0.447], [x, 0.51, 0.447], 0.02);
      const pivot: Point = [side * 0.777, 1.704, 0];
      part(brass, new T.TorusGeometry(0.039, 0.01, 8, 24), side * 0.777, 1.726, 0).rotation.y = Math.PI / 2;
      rod(steel, [side * 0.732, 1.764, 0], [side * 0.823, 1.764, 0], 0.058, 0.058, 24);
      for (const z of [-0.243, 0.243]) rod(steel, [side * 0.745, 0.63, z], [side * 0.818, 0.63, z], 0.011);

      rod(brass, pivot, [side * 0.777, 0.392, 0.271], 0.012);
      rod(brass, pivot, [side * 0.777, 0.392, -0.267], 0.012);
      box(teak, side * 0.777, 0.623, 0, 0.072, 0.042, 0.533, 0.011);
      box(iron, side * 0.777, 0.382, 0, 0.051, 0.048, 0.605);
      box(iron, side * 0.777, 0.638, -0.276, 0.051, 0.531, 0.051).rotation.x = -0.16;
    }
    rod(iron, [-1, 1.764, 0], [1, 1.764, 0], 0.047);
    box(teak, 0, 0.413, 0, 1.611, 0.056, 0.6, 0.014);
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.488;
      box(linen, x, 0.493, 0.038, 0.484, 0.109, 0.511, 0.044);
      box(canvas, x, 0.752, -0.192, 0.484, 0.503, 0.155, 0.068).rotation.x = -0.165;
      rod(canvas, [x - 0.209, 0.493, 0.293], [x + 0.209, 0.493, 0.293], 0.005);
      for (const side of sides) {
        oval(linen, x + side * 0.083, 0.761, -0.115, 0.013, 0.013, 0.009);
        rod(linen, [x + side * 0.202, 0.622, -0.113], [x + side * 0.202, 0.916, -0.162], 0.004);
      }
    }
    for (const side of sides) {
      const cushion = box(
        gardenFinish('weave', 0xcc815d),
        0.563 * side,
        0.689,
        0.055,
        0.318,
        0.315,
        0.143,
        0.068,
      );
      cushion.rotation.set(-0.31, -side * 0.3, -side * 0.168);
      // The valance hangs in shallow scallops below the striped canvas.
      const strips = 13;
      const width = 2.1 / strips;
      for (let i = 0; i < strips; i++) {
        const x = (i - 6) * width;
        const fabric = i % 2 ? linen : canvas;
        box(fabric, x, 1.855, side * 0.34, width, 0.023, 0.694, 0.004).rotation.x = side * 0.18;
        box(fabric, x, 1.763, side * 0.674, width, 0.083, 0.023, 0.003);
        oval(fabric, x, 1.723, side * 0.674, width / 2, 0.053, 0.012);
      }
      for (const x of [-0.95, 0.95]) rod(iron, [x, 1.75, 0], [x, 1.779, side * 0.656], 0.018);
    }
  }
}
