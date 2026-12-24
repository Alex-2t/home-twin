// The home as light sees it (bounce-light.ts, lamp-shadows.ts): everything solid in it as a few plain meshes, each triangle with
// the side it faces and its average colour. What bounces the light and casts the lamps' shadows need not be fine: a chair's
// turned leg becomes a few triangles, so the whole home is drawn hundreds of times over in the time one sharp frame takes.
import * as THREE from 'three';

/** What of the scene goes in, and how. */
export interface ProxySource {
  roots: THREE.Object3D[];
  /** Not in the light's way: what is only a mark, a glow or a sheet for the sun's shadow. With everything in it. */
  skip: (object: THREE.Object3D) => boolean;
  /** A wall's material: its finish is worked out where it is seen (surfaces.ts FINISH_GLSL), not one colour for all of it. */
  isWall: (material: THREE.Material) => boolean;
}

/** One block of the home: the triangles of a few metres of it, of one kind. */
export interface ProxyPart {
  geometry: THREE.BufferGeometry;
  wall: boolean;
}

// Blocks this wide on the plan: a view from one room leaves out the blocks of the others.
const BLOCK_METRES = 3;
// Of a finely shaped thing, corners closer than this become one. A plain one keeps every corner.
const CORNER_METRES = 0.022;
const PLAIN_TRIANGLES = 60;
// How long one slice of the work may take, milliseconds: the view goes on being drawn between them.
const TRIANGLES_BETWEEN_LOOKS = 4000;
// Nothing gives back all the light: white paint some three quarters.
const LIGHTEST = 0.75;
// What lets more light through than this throws no shadow and gives nothing back: glass, a sheer curtain; nor does what other
// things are seen through whatever its opacity (a fire).
const SEEN_THROUGH_OPACITY = 0.62;

/** The triangles of one block as they are gathered. */
interface Gathered {
  positions: number[];
  /** The side each corner's triangle faces, −127 to 127; the fourth: 127 when it has no back (a leaf, a picture). */
  normals: number[];
  /** Its colour; the fourth: 255 for a wall. */
  colors: number[];
}

/** Works through the home a slice at a time: each yield is a place to stop for the frame; the parts at the end. */
export function* homeProxy(source: ProxySource): Generator<void, ProxyPart[]> {
  const blocks = new Map<string, Gathered>();
  const meshes: THREE.Mesh[] = [];
  const gather = (object: THREE.Object3D): void => {
    if (source.skip(object)) return;
    if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
    for (const child of object.children) gather(child);
  };
  for (const root of source.roots) {
    root.updateWorldMatrix(true, true);
    gather(root);
  }
  let sinceLook = 0;
  for (const mesh of meshes) {
    for (const {material, start, count} of drawnParts(mesh)) {
      if (!isSolid(material)) continue;
      const wall = source.isWall(material);
      const color = averageColor(material);
      const twoSided = !wall && material.side === THREE.DoubleSide;
      const triangles = cornersOf(mesh, start, count);
      addTriangles(blocks, triangles, {wall, color, twoSided});
      sinceLook += count / 3;
      if (sinceLook > TRIANGLES_BETWEEN_LOOKS) {
        sinceLook = 0;
        yield;
      }
    }
  }
  return [...blocks].map(([key, block]) => ({geometry: geometryOf(block), wall: key.startsWith('wall')}));
}

/** The parts of a mesh by material: which corners each covers. */
function drawnParts(mesh: THREE.Mesh): Array<{material: THREE.Material; start: number; count: number}> {
  const {geometry, material} = mesh;
  const position = geometry.getAttribute('position');
  if (!position) return [];
  const all = Math.min(
    geometry.index?.count ?? position.count,
    geometry.drawRange.start + geometry.drawRange.count,
  );
  if (!Array.isArray(material)) return [{material, start: geometry.drawRange.start, count: all}];
  return geometry.groups
    .filter(group => material[group.materialIndex ?? 0])
    .map(group => ({
      material: material[group.materialIndex ?? 0],
      start: group.start,
      count: Math.min(group.count, all - group.start),
    }));
}

function isSolid(material: THREE.Material): material is THREE.MeshStandardMaterial {
  if (!(material as THREE.MeshStandardMaterial).color || !material.visible || !material.colorWrite)
    return false;
  return !material.transparent || (material.opacity > SEEN_THROUGH_OPACITY && material.depthWrite);
}

/** Triangles in the home's metres: three corners each, three numbers a corner. */
function cornersOf(mesh: THREE.Mesh, start: number, count: number): Float32Array {
  const {geometry, matrixWorld} = mesh;
  const position = geometry.getAttribute('position');
  const {index} = geometry;
  const wanted = count - (count % 3);
  const corners = new Float32Array(wanted * 3);
  const corner = new THREE.Vector3();
  // mirrored furniture: its triangles would turn inside out
  const mirrored = matrixWorld.determinant() < 0;
  for (let i = 0; i < wanted; i++) {
    const inTriangle = i % 3;
    const from = mirrored && inTriangle ? i - inTriangle + 3 - inTriangle : i;
    const vertex = index ? index.getX(start + from) : start + from;
    corner.fromBufferAttribute(position, vertex).applyMatrix4(matrixWorld);
    corners[i * 3] = corner.x;
    corners[i * 3 + 1] = corner.y;
    corners[i * 3 + 2] = corner.z;
  }
  return corners.length / 9 > PLAIN_TRIANGLES ? roughened(corners) : corners;
}

const CORNER_CELLS = 2 ** 15;
const cornerCell = (metres: number): number => Math.round(metres / CORNER_METRES) + CORNER_CELLS / 2;

/** A finely shaped thing with its near corners put together: the triangles that shrink to nothing are gone, so are doubles. */
function roughened(corners: Float32Array): Float32Array {
  const place = new Map<number, number>();
  const sums: number[] = [];
  const ids = new Int32Array(corners.length / 3);
  for (let i = 0; i < ids.length; i++) {
    const x = corners[i * 3];
    const y = corners[i * 3 + 1];
    const z = corners[i * 3 + 2];
    // one number for the corner's place: a home is no larger than CORNER_CELLS across
    const key = (cornerCell(x) * CORNER_CELLS + cornerCell(y)) * CORNER_CELLS + cornerCell(z);
    let id = place.get(key);
    if (id === undefined) {
      id = place.size;
      place.set(key, id);
      sums.push(0, 0, 0, 0);
    }
    ids[i] = id;
    sums[id * 4] += x;
    sums[id * 4 + 1] += y;
    sums[id * 4 + 2] += z;
    sums[id * 4 + 3] += 1;
  }
  const kept: number[] = [];
  const seen = new Set<number>();
  const many = place.size;
  for (let i = 0; i < ids.length; i += 3) {
    const [a, b, c] = [ids[i], ids[i + 1], ids[i + 2]];
    if (a === b || b === c || a === c) continue;
    const [low, middle, high] = [a, b, c].sort((one, other) => one - other);
    const key = (low * many + middle) * many + high;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const id of [a, b, c]) {
      const share = sums[id * 4 + 3];
      kept.push(sums[id * 4] / share, sums[id * 4 + 1] / share, sums[id * 4 + 2] / share);
    }
  }
  return new Float32Array(kept);
}

function addTriangles(
  blocks: Map<string, Gathered>,
  corners: Float32Array,
  look: {wall: boolean; color: THREE.Color; twoSided: boolean},
): void {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const side = new THREE.Vector3();
  const across = new THREE.Vector3();
  const color = [look.color.r, look.color.g, look.color.b].map(channel =>
    // stored as a root: a byte would leave a dark wood too few steps
    Math.round(Math.sqrt(Math.min(LIGHTEST, Math.max(0, channel))) * 255),
  );
  for (let i = 0; i < corners.length; i += 9) {
    a.fromArray(corners, i);
    b.fromArray(corners, i + 3);
    c.fromArray(corners, i + 6);
    side.subVectors(b, a).cross(across.subVectors(c, a));
    if (side.lengthSq() < 1e-14) continue;
    side.normalize();
    const column = Math.floor((a.x + b.x + c.x) / 3 / BLOCK_METRES);
    const row = Math.floor((a.z + b.z + c.z) / 3 / BLOCK_METRES);
    const key = `${look.wall ? 'wall' : 'thing'}|${column}|${row}`;
    let block = blocks.get(key);
    if (!block) {
      block = {positions: [], normals: [], colors: []};
      blocks.set(key, block);
    }
    for (let k = 0; k < 9; k++) block.positions.push(corners[i + k]);
    for (let corner = 0; corner < 3; corner++) {
      block.normals.push(
        Math.round(side.x * 127),
        Math.round(side.y * 127),
        Math.round(side.z * 127),
        look.twoSided ? 127 : 0,
      );
      block.colors.push(color[0], color[1], color[2], look.wall ? 255 : 0);
    }
  }
}

function geometryOf({positions, normals, colors}: Gathered): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('faces', new THREE.Int8BufferAttribute(normals, 4, true));
  geometry.setAttribute('paint', new THREE.Uint8BufferAttribute(colors, 4, true));
  geometry.computeBoundingSphere();
  return geometry;
}

// ---------- average colours ----------

// by the picture as it was drawn then: a floor's is drawn again once its photograph has come
const pictureColors = new WeakMap<THREE.Texture, {version: number; color: THREE.Color}>();
const PICTURE_SAMPLES = 8;

/** The colour a material gives back on the whole: its own, over the average of its picture. */
export function averageColor(material: THREE.MeshStandardMaterial): THREE.Color {
  // a surface with pictures of its own knows its average (materials.ts), decoded or not
  const known = material.userData.averageColor as THREE.Color | undefined;
  if (known) return known;
  const color = material.color.clone();
  if (material.map) color.multiply(pictureColor(material.map));
  return color;
}

function pictureColor(texture: THREE.Texture): THREE.Color {
  const known = pictureColors.get(texture);
  if (known?.version === texture.version) return known.color;
  const image = texture.image as CanvasImageSource & {width?: number; height?: number; complete?: boolean};
  const color = new THREE.Color(1, 1, 1);
  if (!image?.width || !image.height || image.complete === false) return color.setScalar(0.5);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PICTURE_SAMPLES;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  if (!context) return color.setScalar(0.5);
  try {
    context.drawImage(image, 0, 0, PICTURE_SAMPLES, PICTURE_SAMPLES);
    const pixels = context.getImageData(0, 0, PICTURE_SAMPLES, PICTURE_SAMPLES).data;
    const sum = new THREE.Color(0, 0, 0);
    const sample = new THREE.Color();
    for (let i = 0; i < pixels.length; i += 4)
      sum.add(sample.setRGB(pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255, THREE.SRGBColorSpace));
    color.copy(sum).multiplyScalar(4 / pixels.length);
  } catch {
    // a picture from another site may not be read: a middle grey
    color.setScalar(0.5);
  }
  pictureColors.set(texture, {version: texture.version, color});
  return color;
}
