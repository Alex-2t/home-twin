import * as T from 'three';
// The HA build serves these only to a view that actually uses the island.
const pictures = import('./island-textures.js');

export const V = (...v) => new T.Vector3(...v),
  C = c => new T.Color(c),
  tau = 2 * Math.PI;
let seed = 883;
export const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
export const range = (a, b) => a + rand() * (b - a);
export let root = new T.Group();
export const textures = [];
function tex(name, n = 1) {
  const t = new T.Texture();
  textures.push(
    pictures.then(async urls => {
      t.image = await new T.ImageLoader().loadAsync(urls[name]);
      t.needsUpdate = true;
    }),
  );
  if (name !== 'normal') t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(n, n);
  t.anisotropy = 4;
  return t;
}
export const plain = new T.MeshStandardMaterial({roughness: 0.87});
export const leaves = new T.MeshLambertMaterial({side: T.DoubleSide, vertexColors: true});
export const rock = new T.MeshStandardMaterial({
  map: tex('cliff'),
  normalMap: tex('normal'),
  normalScale: new T.Vector2(0.8, 0.8),
  vertexColors: true,
  side: T.DoubleSide,
});
export const stone = new T.MeshStandardMaterial({map: rock.map, normalMap: rock.normalMap});
export const mossy = new T.MeshStandardMaterial({map: tex('moss')});
export const turf = new T.MeshStandardMaterial({map: tex('lawn'), vertexColors: true, side: T.DoubleSide});
export const tiles = new T.MeshStandardMaterial({map: tex('slate', 3)});
export let light = new T.MeshBasicMaterial({color: 0xffdb95});
export function mesh(g, m, parent = root, cast = true) {
  const o = new T.Mesh(g, m);
  o.castShadow = cast;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
const cube = new T.BoxGeometry(),
  log = new T.CylinderGeometry(1, 1, 1, 7),
  ball = new T.DodecahedronGeometry(1, 0),
  // Tiny flowers and trailing vines need fewer faces than the large boulders.
  bud = new T.IcosahedronGeometry(1, 0);
const batches = new Map(),
  dummy = new T.Object3D(),
  up = V(0, 1, 0);
export function add(g, m, c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
  if (!batches.has(g)) batches.set(g, new Map());
  const materials = batches.get(g);
  if (!materials.has(m)) materials.set(m, []);
  dummy.position.set(x, y, z);
  dummy.scale.set(w, h, d);
  if (rx instanceof T.Quaternion) dummy.quaternion.copy(rx);
  else dummy.rotation.set(rx, ry, rz, 'YXZ');
  dummy.updateMatrix();
  materials.get(m).push([dummy.matrix.clone(), C(c)]);
}
export const box = (c, x, y, z, w, h, d, rx, ry, rz, m = plain) =>
  add(cube, m, c, x, y, z, w, h, d, rx, ry, rz);
export const blob = (c, x, y, z, w, h, d, m = plain) =>
  add(
    Math.max(w, h, d) <= 0.36 ? bud : ball,
    m,
    c,
    x,
    y,
    z,
    w,
    h,
    d,
    range(-0.3, 0.3),
    rand() * tau,
    range(-0.3, 0.3),
  );
export function beam(c, a, b, r, m = plain, square = false) {
  const delta = V(...b).sub(V(...a)),
    p = V(...a).lerp(V(...b), 0.5);
  const q = new T.Quaternion().setFromUnitVectors(up, delta.clone().normalize());
  add(square ? cube : log, m, c, p.x, p.y, p.z, r, delta.length(), r, q);
}
export function flush() {
  for (const [g, materials] of batches)
    for (const [m, list] of materials) {
      const o = new T.InstancedMesh(g, m, list.length);
      list.forEach(([matrix, c], i) => {
        o.setMatrixAt(i, matrix);
        o.setColorAt(i, c);
      });
      o.castShadow = m !== light;
      o.receiveShadow = true;
      root.add(o);
    }
  batches.clear();
}
export function geometry(positions, colors, uv, indices) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  if (colors) g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  if (indices) g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
const canvas = document.createElement('canvas');
canvas.width = canvas.height = 128;
const ctx = canvas.getContext('2d'),
  grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
for (const [stop, a] of [
  [0, 1],
  [0.09, 0.65],
  [0.26, 0.25],
  [0.57, 0.07],
  [1, 0],
])
  grad.addColorStop(stop, 'rgba(255,255,255,' + a + ')');
ctx.fillStyle = grad;
ctx.fillRect(0, 0, 128, 128);
export const halo = new T.CanvasTexture(canvas);
export let glows = [];
// Give each card its own scene graph and lamps. Only immutable resources are shared.
export function takeIsland() {
  const built = {root, light, glows};
  root = new T.Group();
  light = light.clone();
  glows = [];
  return built;
}
export function resetSeed() {
  seed = 883;
}
export function glow(x, y, z, size, color = 0xff923d) {
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map: halo,
      color,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  s.position.set(x, y, z);
  s.scale.setScalar(size);
  root.add(s);
  glows.push(s);
  return s;
}
export function lamp(x, y, z, h = 1) {
  beam(0x32252a, [x, y, z], [x, y + h, z], 0.055);
  box(0xffffff, x, y + h, z, 0.19, 0.28, 0.19, 0, 0, 0, light);
  box(0x302629, x, y + h + 0.16, z, 0.29, 0.05, 0.29);
  glow(x, y + h, z + 0.1, 1.65);
}
