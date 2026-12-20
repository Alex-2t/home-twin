import * as T from 'three';
import {STOREY_SLAB, WALL, ceilingOf, openingCoords, sideOf} from '../src/core/geometry.ts';
import {roofSettings} from '../src/core/roof-shape.ts';
import {wallInfo} from '../src/core/plan.ts';
import {storeysOf, storeyAsPlan, shownStorey} from '../src/core/storeys.ts';

const oak = 0x69391f,
  honey = 0xaf6735;
const boards = [0xc68b54, 0xd99b62, 0xd19358, 0xcc8d53, 0xdba264];

// Horizontal boards stop at every opening they cross, including full-height doors.
function siding(length, height, openings, beam) {
  const rows = Math.ceil(height / 0.22);
  const step = height / rows;
  for (let row = 0; row < rows; row++) {
    const low = row * step;
    let start = 0;
    const plank = end => {
      if (end > start)
        beam(
          (start + end) / 2,
          low + step / 2,
          end - start,
          step - 0.014,
          0.038,
          boards[(row * 3) % boards.length],
          0.016,
        );
    };
    for (const op of openings) {
      if (op.bottom >= low + step || op.top <= low) continue;
      plank(op.left);
      start = Math.max(start, op.right);
    }
    plank(length);
  }
}

function casing(op, clearance, beam, bloom) {
  const {left, right, top, bottom, kind, glass} = op;
  const center = (left + right) / 2,
    len = right - left;
  const mid = (top + bottom) / 2,
    h = top - bottom;
  for (const sign of [-1, 1]) beam(center + sign * (len / 2 + 0.045), mid, 0.105, h + 0.09, 0.16);
  beam(center, top + 0.055, len + 0.32, 0.105, 0.2);
  if (bottom > 0.05) beam(center, bottom - 0.045, len + 0.29, 0.09, 0.24, honey, 0.09);
  if (kind !== 'window' && !glass) return;
  const panes = Math.ceil(len / 0.97);
  for (let j = 1; j < panes; j++) beam(left + (len * j) / panes, mid, 0.046, h, 0.075);
  beam(center, top - 0.27 * h, len, 0.042, 0.068);
  if (kind !== 'window' || bottom < 0.48 || len < 0.54) return;
  // Only fit paired shutters if they clear both neighbouring openings and the corner posts.
  const w = Math.min(0.41, len * 0.36, clearance - 0.16);
  if (w > 0.21 && h > 0.55) {
    for (const sign of [-1, 1]) {
      const x = center + sign * (len / 2 + 0.12 + w / 2);
      beam(x, mid, w, h, 0.085, 0x245749, 0.083);
      for (let i = -1; i <= 1; i++)
        beam(x + (i * w) / 3, mid, w / 3 - 0.012, h - 0.035, 0.028, 0x397566, 0.132);
      for (const y of [bottom + 0.14, top - 0.14]) beam(x, y, w + 0.016, 0.071, 0.042, 0x163e36, 0.161);
    }
  }
  const span = Math.min(2.6, len + 0.04);
  beam(center, bottom - 0.22, span, 0.21, 0.31, oak, 0.189);
  beam(center, bottom - 0.142, span + 0.06, 0.06, 0.36, honey, 0.197);
  const n = Math.ceil(span / 0.17);
  for (let i = 0; i < n; i++) {
    const x = center + span * ((i + 0.5) / n - 0.5);
    bloom(x, bottom - 0.073, 0.24, 0.17, 0.27, i % 2 ? 0x52772d : 0x324f1f, 0.29);
    bloom(
      x,
      bottom - 0.024 + 0.046 * Math.sin(i * 4),
      0.104,
      0.104,
      0.1,
      [0xffbd4d, 0xe34a39, 0xfff1ad, 0xf16b56][i % 4],
      0.392,
    );
  }
}

function decorateEdge(floor, edge, beam, bloom) {
  const {room, i, a, b, u} = edge;
  const height = ceilingOf(floor);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const openings = [];
  for (const op of floor.openings) {
    if (op.at.room !== room.id || op.at.edge !== i) continue;
    const o = openingCoords(floor.rooms, op);
    if (!o) continue;
    const along = p => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
    const s = along(o.a),
      end = along(o.b);
    openings.push({
      left: Math.min(s, end),
      right: Math.max(s, end),
      top: op.top ?? 2.1,
      bottom: op.bottom ?? (op.kind === 'window' ? 0.9 : 0),
      kind: op.kind,
      glass: op.glass,
    });
  }
  openings.sort((a, b) => a.left - b.left);
  siding(length, height, openings, beam);
  beam(length / 2, -STOREY_SLAB / 2, length + 0.44, STOREY_SLAB - 0.006, 0.13);
  beam(length / 2, height - 0.055, length + 0.44, 0.11, 0.13);
  for (const end of [0, length]) beam(end, height / 2, 0.135, height, 0.13);
  openings.forEach((op, j) => {
    const before = openings[j - 1],
      after = openings[j + 1];
    const space = Math.min(
      before ? (op.left - before.right) / 2 : op.left,
      after ? (after.left - op.right) / 2 : length - op.right,
    );
    casing(op, space, beam, bloom);
  });
}

// Batch by facade so the cutaway hides the decorations with the wall behind them.
export function timber(facades, fitGarlands) {
  let previous = '';
  const material = new T.MeshStandardMaterial({roughness: 0.86});
  const cube = new T.BoxGeometry(),
    bud = new T.IcosahedronGeometry(0.5);
  const obj = new T.Object3D();
  return (plan, house, apart) => {
    const floors = storeysOf(plan)
      .filter(f => (apart ? f.id === shownStorey(plan).id : f.level <= shownStorey(plan).level))
      .map(f => storeyAsPlan(plan, f.id));
    const pitch = house ? (plan.roof ? roofSettings(plan.roof).pitch : 36) : 0;
    const slope = Math.tan(T.MathUtils.degToRad(pitch));
    const key = JSON.stringify([pitch, floors.map(f => [f.rooms, f.wall, f.openings])]);
    if (key === previous) return;
    previous = key;
    const batches = {};
    const eaves = [];
    for (const [side, parent] of Object.entries(facades)) {
      for (const batch of parent.children) batch.dispose();
      parent.clear();
      batches[side] = new Map([
        [cube, []],
        [bud, []],
      ]);
    }
    let y = 0;
    for (const [index, floor] of floors.entries()) {
      const height = ceilingOf(floor);
      if (index) y -= height + STOREY_SLAB;
      for (const room of floor.rooms) {
        if (room.solid) continue;
        room.polygon.forEach((_, i) => {
          const edge = wallInfo(floor, room, i);
          if (edge.interior || edge.rail || edge.open) return;
          const {a, u, n, t} = edge;
          const side = batches[sideOf(n)];
          if (!index) {
            const offset = t - WALL.inner + 0.16;
            const level = y + height - 0.09 - Math.min(0.35, slope * 0.18);
            const anchor = p => [p[0] + offset * n[0], level, -p[1] - offset * n[1]];
            eaves.push([anchor(a), anchor(edge.b)]);
          }
          obj.rotation.y = Math.atan2(u[1], u[0]);
          const add =
            geometry =>
            (along, level, w, h, depth, color = oak, offset = 0.053) => {
              // Stop the projecting timbers under the eaves, even on a steep roof.
              if (!index && slope) {
                const limit = height - slope * (offset + depth / 2);
                const excess = Math.max(0, level + h / 2 - limit);
                if (excess >= h) return;
                level -= excess / 2;
                h -= excess;
              }
              const d = t - WALL.inner + offset;
              obj.position.set(a[0] + along * u[0] + d * n[0], y + level, -a[1] - along * u[1] - d * n[1]);
              obj.scale.set(w, h, depth);
              obj.updateMatrix();
              side.get(geometry).push([obj.matrix.clone(), new T.Color(color)]);
            };
          decorateEdge(floor, edge, add(cube), add(bud));
        });
      }
    }
    fitGarlands(eaves);
    for (const [side, batch] of Object.entries(batches))
      for (const [geometry, parts] of batch) {
        if (!parts.length) continue;
        const mesh = new T.InstancedMesh(geometry, material, parts.length);
        parts.forEach(([matrix, color], i) => {
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, color);
        });
        mesh.raycast = () => {};
        mesh.castShadow = mesh.receiveShadow = true;
        facades[side].add(mesh);
      }
  };
}
