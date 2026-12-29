import * as T from 'three';
import {area} from './geometry.ts';
import {gardenFinish} from './garden-finishes.ts';
import {gardenRandom} from './garden-sprays.ts';
import {LAWN_Y} from './yard-ground.ts';
import {fenceHeight, gateTravel, rampHeight, sideLength, stonePosts} from './yard.ts';
import type {GateTravel} from './yard.ts';
import type {Point, Yard, YardBed, YardGate} from './types.ts';

const finishes = new Map<string, T.MeshStandardMaterial>();
const colours: Record<string, number> = {
  grass: 0x76984e,
  gravel: 0xb3aaa0,
  deck: 0xc38755,
  paving: 0xb7b4aa,
  bark: 0x845233,
  sand: 0xe7ce98,
  concrete: 0xbdbbb4,
};
function finish(kind: string): T.MeshStandardMaterial {
  if (!Object.hasOwn(colours, kind)) kind = 'grass';
  const known = finishes.get(kind);
  if (known) return known;
  const random = gardenRandom(42);
  const size = 512;
  const data = new Uint8ClampedArray(size * size * 4);
  const patches = Array.from({length: 256}, () => random());
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (x + y * size) * 4;
      const u = x / size;
      const v = y / size;
      const noise = random() - 0.5;
      const tile = (w: number, h: number): number =>
        patches[((Math.floor(x / w) * 17) % 128) + (Math.floor(y / h) % 128)];
      let c = 235 + noise * 22;
      if (kind === 'grass')
        c =
          203 +
          noise * 87 +
          Math.sin(u * 31.416 + Math.cos(6.283 * v) * 3) * 3 +
          Math.sin(v * 18.85 + u * 12.566) * 3 +
          tile(2, 4) * 31;
      if (kind === 'paving') {
        const column = x + 32 * (Math.floor(y / 32) % 2);
        c =
          y % 32 < 2 || column % 64 < 2
            ? 119
            : y % 32 === 2
              ? 255
              : 195 + noise * 33 + patches[Math.floor(column / 64) * 16 + Math.floor(y / 32)] * 55;
      }
      if (kind === 'deck')
        c =
          y % 24 === 0 || y % 24 === 1
            ? 79
            : 206 + Math.sin(y * 1.57 + Math.sin(12 * u)) * 17 + noise * 28 + tile(512, 24) * 28;
      if (kind === 'gravel' || kind === 'bark') c = 153 + tile(kind === 'bark' ? 15 : 5, 5) * 98 + noise * 65;
      if (kind === 'sand') c = 227 + noise * 50;
      data[i] = data[i + 1] = data[i + 2] = c;
      data[i + 3] = 255;
    }
  const map = new T.DataTexture(new Uint8Array(data.buffer), size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.setScalar(kind === 'grass' ? 0.15 : 0.4);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  const material = new T.MeshStandardMaterial({color: colours[kind], map, roughness: 0.96});
  finishes.set(kind, material);
  return material;
}
const steel = gardenFinish('iron', 0x424d54);
const rail = gardenFinish('steel', 0x282d32);
const wood = gardenFinish('plank', 0xc28a57);
const masonry = gardenFinish('stone', 0xbfb6a7);
const brick = gardenFinish('clay', 0xb96c53);
const red = gardenFinish('iron', 0xe54332);
const white = gardenFinish('iron', 0xf4f4ed);
const amber = gardenFinish('iron', 0xffa318);

// Convert repeated boards, masonry courses and wire runs to one instanced draw per material.
class Blocks {
  parts = new Map<T.Material, T.Matrix4[]>();
  add(
    material: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    frame?: T.Matrix4,
  ): void {
    const matrix = new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z);
    if (frame) matrix.premultiply(frame);
    const batch = this.parts.get(material) ?? [];
    batch.push(matrix);
    this.parts.set(material, batch);
  }
  draw(parent: T.Group): void {
    for (const [material, batch] of this.parts) {
      const mesh = new T.InstancedMesh(new T.BoxGeometry(), material, batch.length);
      batch.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      mesh.receiveShadow = mesh.castShadow = true;
      parent.add(mesh);
    }
  }
}
type Drive = (position: number) => void;

function gateModel(
  parent: T.Group,
  gate: YardGate,
  {direction, room}: GateTravel,
  height: number,
  sign: number,
  index: number,
): Drive {
  const width = gate.width;
  const group = new T.Group();
  group.userData.yardGate = index;
  group.position.x = gate.at;
  parent.add(group);
  const leaf = (pivot: number, side: number, length: number): T.Group => {
    const node = new T.Group();
    node.position.x = pivot;
    group.add(node);
    const parts = new Blocks();
    const centre = (side * length) / 2;
    for (const y of [0.12, height - 0.05]) parts.add(rail, centre, y, 0, length, 0.08, 0.075);
    for (const x of [0.04, length - 0.04]) parts.add(rail, side * x, height / 2, 0, 0.07, height, 0.08);
    const count = Math.max(1, Math.round((length - 0.16) / 0.115));
    const pitch = (length - 0.16) / count;
    for (let i = 0; i < count; i++)
      parts.add(
        steel,
        side * (0.08 + (i + 0.5) * pitch),
        height / 2 + 0.025,
        0,
        pitch * 0.89,
        height - 0.22,
        0.04,
      );
    for (const y of [0.19, height - 0.16]) parts.add(rail, side * 0.014, y, 0.049, 0.09, 0.094, 0.05);
    if (gate.kind === 'wicket') parts.add(white, side * (length - 0.13), height * 0.57, 0, 0.028, 0.26, 0.16);
    parts.draw(node);
    return node;
  };
  if (gate.kind === 'boom') {
    const support = new Blocks();
    support.add(amber, (-direction * width) / 2, 0.54, 0, 0.28, 1.08, 0.34);
    support.add(rail, (-direction * width) / 2, 1.1, 0, 0.31, 0.11, 0.37);
    support.draw(group);
    const pivot = new T.Group();
    pivot.position.set((-direction * width) / 2, 0.98, 0.21);
    group.add(pivot);
    const arm = new Blocks();
    arm.add(white, (direction * width) / 2, 0, 0, width, 0.1, 0.053);
    for (let x = 0.2; x < width - 0.09; x += 0.42) arm.add(red, direction * x, 0, 0, 0.18, 0.104, 0.055);
    arm.draw(pivot);
    return fraction => {
      pivot.rotation.z = direction * fraction * Math.PI * 0.48;
    };
  }
  if (gate.kind === 'slide') {
    const panel = leaf(-width / 2, 1, width);
    panel.position.z = -sign * 0.24;
    const track = new Blocks();
    const travel = Math.min(width, room);
    const motor = Math.min(0.22, travel - 0.145); // its middle past the opening; it is 29 cm long
    track.add(rail, (direction * travel) / 2, 0.025, panel.position.z, width + travel, 0.045, 0.08);
    track.add(steel, direction * (width / 2 + motor), 0.16, panel.position.z - sign * 0.16, 0.29, 0.32, 0.17);
    track.draw(group);
    // Short of room, the leaf folds against the end of its way as a telescopic one does: the passage is clear all the same.
    return fraction => {
      const gone = fraction * width;
      const ahead = Math.min(gone, travel);
      panel.scale.x = (width + ahead - gone) / width;
      panel.position.x = -width / 2 + (direction > 0 ? gone : -ahead);
    };
  }
  const single = gate.kind === 'wicket';
  const left = leaf(-width / 2, 1, (single ? width : width / 2) - 0.02);
  const right = single ? null : leaf(width / 2, -1, width / 2 - 0.02);
  return fraction => {
    left.rotation.y = (fraction * direction * sign * Math.PI) / 2;
    if (right) right.rotation.y = -left.rotation.y;
  };
}

export interface YardModel {
  group: T.Group;
  aim(positions: (number | null)[], immediate: boolean): void;
  step(time: number, reduced: boolean): boolean;
  dispose(): void;
}
const rampSide = new T.MeshStandardMaterial({color: 0x938c82, roughness: 0.95, side: T.DoubleSide});
/** The sides of a ramp's cut, from the yard down to the sloped surface; the low edge is left open for the wall below. */
function rampWalls(bed: YardBed, group: T.Group): void {
  const ramp = bed.ramp;
  if (!ramp) return;
  const pts = bed.polygon;
  const n = pts.length;
  const verts: number[] = [];
  for (let i = 0; i < n; i++) {
    if (i === ramp.edge) continue;
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const ha = rampHeight(pts, ramp, a);
    const hb = rampHeight(pts, ramp, b);
    if (ha > -0.005 && hb > -0.005) continue;
    verts.push(
      a[0],
      0,
      -a[1],
      b[0],
      0,
      -b[1],
      b[0],
      hb,
      -b[1],
      a[0],
      0,
      -a[1],
      b[0],
      hb,
      -b[1],
      a[0],
      ha,
      -a[1],
    );
  }
  if (!verts.length) return;
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  const mesh = new T.Mesh(geo, rampSide);
  mesh.receiveShadow = true;
  group.add(mesh);
}
export function yardModel(yard: Yard): YardModel {
  const group = new T.Group();
  const blocks = new Blocks();
  const drives: Drive[] = [];
  const sign = Math.sign(area(yard.boundary));
  function patch(points: Point[], surface: string, level: number, holes: Point[][] = []): void {
    const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
    for (const hole of holes) shape.holes.push(new T.Path(hole.map(([x, y]) => new T.Vector2(x, y))));
    const mesh = new T.Mesh(new T.ShapeGeometry(shape), finish(surface));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = level;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  const ramps = yard.beds.filter(bed => bed.ramp);
  patch(
    yard.boundary,
    yard.surface,
    LAWN_Y,
    ramps.map(bed => bed.polygon),
  );
  yard.beds.forEach((bed, i) => {
    if (!bed.ramp) patch(bed.polygon, bed.surface, -0.02 + i * 0.00025);
  });
  // A ramp bed descends from the yard level along the high side to -drop at its low edge; the ground is cut under
  // it, the sides close the trench down to the sloped surface and the floor below (a garage) stands at its foot.
  for (const bed of ramps) {
    const ramp = bed.ramp!;
    const shape = new T.Shape(bed.polygon.map(([x, y]) => new T.Vector2(x, y)));
    const geo = new T.ShapeGeometry(shape);
    const pos = geo.attributes.position as T.BufferAttribute;
    for (let i = 0; i < pos.count; i++)
      pos.setZ(i, rampHeight(bed.polygon, ramp, [pos.getX(i), pos.getY(i)]));
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, finish(bed.surface));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -0.02;
    mesh.receiveShadow = true;
    group.add(mesh);
    rampWalls(bed, group);
  }
  // A shared post reaches the taller panel. One masonry side is enough for a masonry corner.
  const size = (stone: boolean): number => (stone ? 0.28 : 0.092);
  const corners = yard.fences.map((_, edge) => {
    const previous = (edge + yard.fences.length - 1) % yard.fences.length;
    const sides = [previous, edge].filter(i => yard.fences[i] !== 'none');
    return {
      height: Math.max(0, ...sides.map(i => fenceHeight(yard, i))),
      stone: sides.some(i => stonePosts(yard, i)),
    };
  });
  yard.boundary.forEach(([x, y], edge) => {
    const [bx, by] = yard.boundary[(edge + 1) % yard.boundary.length];
    const frame = new T.Matrix4().makeRotationY(Math.atan2(by - y, bx - x)).setPosition(x, 0, -y);
    const length = sideLength(yard, edge);
    const material = yard.fences[edge];
    const h = fenceHeight(yard, edge);
    const stone = stonePosts(yard, edge);
    const postSize = size(stone);
    const startCorner = corners[edge];
    const endCorner = corners[(edge + 1) % corners.length];
    function post(at: number, height = h, masonryPost = stone): void {
      const width = size(masonryPost);
      const count = masonryPost ? Math.ceil(height / 0.22) : 1;
      for (let i = 0; i < count; i++)
        blocks.add(
          masonryPost ? masonry : rail,
          at,
          ((i + 0.5) * (height + 0.075)) / count - 0.025,
          0,
          width,
          (height + 0.075) / count - 0.006,
          width,
          frame,
        );
      blocks.add(rail, at, height + 0.07, 0, width + 0.038, 0.045, width + 0.038, frame);
    }
    function run(start: number, end: number): void {
      if (material === 'none' || end <= start) return;
      const n = Math.ceil((end - start) / 2.45);
      const span = (end - start) / n;
      for (let j = 0; j < n; j++) {
        const a = start + span * j;
        if (j) post(a);
        const leftPost = j === 0 && start === 0 ? size(startCorner.stone) : postSize;
        const rightPost = j === n - 1 && end === length ? size(endCorner.stone) : postSize;
        const w = span - (leftPost + rightPost) / 2;
        if (w <= 0) continue;
        const middle = a + (leftPost + w) / 2;
        const board = (
          paint: T.Material,
          dx: number,
          dy: number,
          width: number,
          height: number,
          depth: number,
          z = 0,
        ): void => blocks.add(paint, middle + dx, dy, z, width, height, depth, frame);
        if (material === 'brick') {
          const rows = Math.ceil(h / 0.114);
          const count = Math.ceil(w / 0.29);
          const unit = w / count;
          board(masonry, 0, h / 2, w, h, 0.125);
          for (let row = 0; row < rows; row++) {
            const shift = ((row % 2) * unit) / 2;
            for (let i = 0; i < count + (row % 2); i++) {
              const left = Math.max(0, i * unit - shift);
              const right = Math.min(w, (i + 1) * unit - shift);
              if (right - left > 0.01)
                board(
                  brick,
                  (left + right - w) / 2,
                  ((row + 0.5) * h) / rows,
                  right - left - 0.01,
                  h / rows - 0.009,
                  0.156,
                );
            }
          }
          board(rail, 0, h, w, 0.046, 0.19);
        } else if (material === 'slats') {
          const rows = Math.max(2, Math.round(h / 0.13));
          for (let k = 0; k < rows; k++) board(steel, 0, ((k + 0.5) * h) / rows, w, (0.84 * h) / rows, 0.047);
        } else {
          const mesh = material === 'mesh';
          const timber = material === 'wood';
          for (const ratio of [0.16, 0.84]) board(rail, 0, h * ratio, w, mesh ? 0.025 : 0.067, 0.036, -0.03);
          const count = Math.ceil(w / (mesh ? 0.072 : 0.124));
          for (let k = 0; k < count; k++)
            board(
              timber ? wood : steel,
              w * ((k + 0.5) / count - 0.5),
              h / 2,
              mesh ? 0.008 : (w / count) * (timber ? 0.91 : 0.32),
              h,
              mesh ? 0.008 : 0.03,
            );
          if (mesh)
            for (let level = 0.045; level < h; level += 0.142) board(steel, 0, level, w, 0.009, 0.009, 0.006);
        }
      }
    }
    if (startCorner.height) post(0, startCorner.height, startCorner.stone);
    let cursor = 0;
    for (const gate of yard.gates.filter(g => g.edge === edge).sort((a, b) => a.at - b.at)) {
      const left = gate.at - (gate.width + postSize) / 2;
      const right = gate.at + (gate.width + postSize) / 2;
      run(cursor, left);
      post(left);
      post(right);
      cursor = right;
      const root = new T.Group();
      root.applyMatrix4(frame);
      group.add(root);
      const index = yard.gates.indexOf(gate);
      drives[index] = gateModel(root, gate, gateTravel(yard, gate), h, sign, index);
    }
    run(cursor, length);
  });
  blocks.draw(group);
  const current = drives.map(() => 0);
  const target = current.slice();
  let last = 0;
  return {
    group,
    aim(positions, immediate) {
      drives.forEach((move, i) => {
        target[i] = positions[i] === null ? current[i] : (positions[i] ?? 0) / 100;
        if (immediate) {
          current[i] = target[i];
          move(current[i]);
        }
      });
    },
    step(now, reduced) {
      const step = reduced ? 1 : Math.min(0.06, Math.max(0, now - last) / 1300);
      last = now;
      let changed = false;
      drives.forEach((move, i) => {
        const delta = target[i] - current[i];
        if (!delta) return;
        current[i] = Math.abs(delta) <= step ? target[i] : current[i] + Math.sign(delta) * step;
        move(current[i]);
        changed = true;
      });
      return changed;
    },
    dispose() {
      group.removeFromParent();
      group.traverse(o => {
        if (o instanceof T.InstancedMesh) o.dispose();
        if (o instanceof T.Mesh) o.geometry.dispose();
      });
    },
  };
}
