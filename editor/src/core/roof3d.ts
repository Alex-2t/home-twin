// The home's roof in 3D: the planes of core/roof-shape.ts covered (shingles, tiles, metal tiles, a box-profile
// or corrugated sheet, standing seam or slate, in the colour picked; their rows along the eaves), with a thickness, an
// underside, a board under every edge, a gutter under each eave, caps on the ridges and hips, and the gable ends and a
// parapet in the walls' own finish; a flat roof's deck in bitumen, a membrane, gravel or plants. Plan (x, y) and height h go
// to three.js as (x, h, -y).

import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {COVERINGS, coveringOf, DECKS, deckOf, roofColour} from './roof-coverings.ts';
import {
  OVER_WALLS,
  type Canopy,
  type RoofPlane,
  type RoofPoint,
  type RoofRim,
  type RoofShape,
} from './roof-shape.ts';
import type {RoofCovering, RoofDeck, RoofPlan} from './types.ts';

/** The roofing's thickness, the board's depth under an edge, metres. */
const THICKNESS = 0.1;
const BOARD = 0.22;
/** A gutter's and a ridge cap's radius, metres. */
const GUTTER_RADIUS = 0.065;
const CAP_RADIUS = 0.07;
/** The posts and beams under an outdoor room's own roof, metres. */
const POST_SIDE = 0.12;
const BEAM_WIDTH = 0.1;
const BEAM_HEIGHT = 0.16;

/** The walls' outer finish (scene.ts facadeMat's colour), the boards' and the gutters'. */
const WALL_COLOUR = 0xece8e0;
const TRIM_COLOUR = 0xf1efea;
const GUTTER_COLOUR = 0x9a9fa3;

/** A picture's side, pixels: one metre of roof. */
const PICTURE_SIZE = 512;

function world([x, y, h]: RoofPoint): THREE.Vector3 {
  return new THREE.Vector3(x, h, -y);
}

// ---------- pictures ----------

/** A blank square picture, mid grey. */
function blankPicture(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE_SIZE;
  canvas.height = PICTURE_SIZE;
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'rgb(200,200,200)';
  context.fillRect(0, 0, PICTURE_SIZE, PICTURE_SIZE);
  return [canvas, context];
}

/** The same numbers on every call: a picture comes out alike each time it is drawn. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** A grey of the given brightness (0–255) as a CSS colour, its alpha 1 or the one given. */
function grey(shade: number, alpha = 1): string {
  const value = Math.round(Math.max(0, Math.min(255, shade)));
  return `rgba(${value},${value},${value},${alpha})`;
}

/** A band across the picture, its shade changing along x by the stops (place 0–1 in the band, brightness). */
function bandAcross(
  context: CanvasRenderingContext2D,
  x: number,
  width: number,
  stops: Array<[place: number, shade: number]>,
): void {
  const gradient = context.createLinearGradient(x, 0, x + width, 0);
  for (const [place, shade] of stops) gradient.addColorStop(place, grey(shade));
  context.fillStyle = gradient;
  context.fillRect(x, 0, width, PICTURE_SIZE);
}

/** Round spots (a stone, a clump of plants) scattered over the picture, drawn again across its edges so it tiles. */
function spots(
  context: CanvasRenderingContext2D,
  count: number,
  radius: [number, number],
  shade: [number, number],
  random: () => number,
): void {
  for (let k = 0; k < count; k++) {
    const x = random() * PICTURE_SIZE;
    const y = random() * PICTURE_SIZE;
    const r = radius[0] + random() * (radius[1] - radius[0]);
    const stretch = 0.7 + random() * 0.6;
    const turn = random() * Math.PI;
    context.fillStyle = grey(shade[0] + random() * (shade[1] - shade[0]));
    for (const dx of [-PICTURE_SIZE, 0, PICTURE_SIZE]) {
      for (const dy of [-PICTURE_SIZE, 0, PICTURE_SIZE]) {
        context.beginPath();
        context.ellipse(x + dx, y + dy, r, r * stretch, turn, 0, Math.PI * 2);
        context.fill();
      }
    }
  }
}

/**
 * One metre square of a covering, greyscale (the colour comes from the material): its rows, its joints, its shading. The
 * picture's top is up the slope.
 */
function coveringPicture(covering: RoofCovering): HTMLCanvasElement {
  const [canvas, context] = blankPicture();
  const size = PICTURE_SIZE;
  const random = randomFrom(11);
  const {rows, columns} = COVERINGS[covering];
  if (covering === 'metal') {
    // standing seams: a raised rib every half metre, the sheet between them barely shaded
    const seams = Math.round(columns);
    const width = size / seams;
    for (let k = 0; k < seams; k++) {
      bandAcross(context, k * width, width, [
        [0, 150],
        [0.04, 245],
        [0.08, 185],
        [0.5, 205],
        [1, 190],
      ]);
    }
    return canvas;
  }
  if (covering === 'profiled') {
    // a box profile: a flat pan, then a trapezoid rib (its sides in light and shade, its top bright) every 20 cm
    const ribs = Math.round(columns);
    const width = size / ribs;
    for (let k = 0; k < ribs; k++) {
      bandAcross(context, k * width, width, [
        [0, 200],
        [0.46, 206],
        [0.5, 128],
        [0.6, 150],
        [0.63, 245],
        [0.75, 236],
        [0.78, 172],
        [0.88, 186],
        [0.92, 200],
        [1, 200],
      ]);
    }
    return canvas;
  }
  if (covering === 'corrugated') {
    // waves across, light on their crests and dark in their troughs; a sheet's overlap a thin shadow at the top
    const waves = Math.round(columns);
    const width = size / waves;
    for (let k = 0; k < waves; k++) {
      const stops: Array<[number, number]> = [];
      for (let step = 0; step <= 12; step++) {
        const place = step / 12;
        stops.push([place, 198 + 46 * Math.cos(place * Math.PI * 2)]);
      }
      bandAcross(context, k * width, width, stops);
    }
    context.fillStyle = grey(0, 0.35);
    context.fillRect(0, 0, size, 5);
    context.fillStyle = grey(255, 0.2);
    context.fillRect(0, 5, size, 3);
    return canvas;
  }
  if (covering === 'metalTiles') {
    // steel pressed as tiles: a wave across every 18 cm, and every 35 cm down the slope a step, its face dark (no bright
    // line on its edge: with the bump it glints in dots along every row)
    const waves = Math.round(columns);
    const width = size / waves;
    for (let k = 0; k < waves; k++) {
      bandAcross(context, k * width, width, [
        [0, 118],
        [0.25, 200],
        [0.5, 246],
        [0.75, 200],
        [1, 118],
      ]);
    }
    const rowHeight = size / rows;
    for (let row = 0; row < Math.ceil(rows); row++) {
      const y = row * rowHeight;
      const step = context.createLinearGradient(0, y, 0, y + rowHeight);
      step.addColorStop(0, grey(0, 0.22));
      step.addColorStop(0.15, grey(0, 0));
      step.addColorStop(0.74, grey(0, 0));
      step.addColorStop(0.9, grey(0, 0.5));
      step.addColorStop(1, grey(0, 0.4));
      context.fillStyle = step;
      context.fillRect(0, y, size, rowHeight);
    }
    return canvas;
  }
  const rowHeight = size / rows;
  const across = Math.round(columns);
  const width = size / across;
  for (let row = 0; row < rows; row++) {
    const shift = row % 2 ? width / 2 : 0;
    for (let k = -1; k <= across; k++) {
      const x = k * width + shift;
      const y = row * rowHeight;
      if (covering === 'tiles' || covering === 'concrete') {
        // a clay tile's roll: light on its crown, dark in the trough beside it; a concrete tile flatter and more even, a
        // broad pan and a low roll at its side; a shadow under the row above
        const shade = covering === 'tiles' ? 165 + random() * 60 : 188 + random() * 26;
        const profile: Array<[number, number]> =
          covering === 'tiles'
            ? [
                [0, 0.55],
                [0.35, 1],
                [0.6, 1.08],
                [1, 0.5],
              ]
            : [
                [0, 0.72],
                [0.12, 1],
                [0.62, 0.96],
                [0.8, 1.08],
                [0.92, 0.9],
                [1, 0.66],
              ];
        const roll = context.createLinearGradient(x, 0, x + width, 0);
        for (const [place, light] of profile) roll.addColorStop(place, grey(shade * light));
        context.fillStyle = roll;
        context.fillRect(x, y, width, rowHeight);
        const lip = context.createLinearGradient(0, y + rowHeight * 0.82, 0, y + rowHeight);
        lip.addColorStop(0, grey(0, 0));
        lip.addColorStop(1, grey(0, covering === 'tiles' ? 0.45 : 0.55));
        context.fillStyle = lip;
        context.fillRect(x, y + rowHeight * 0.82, width, rowHeight * 0.18);
      } else {
        // slates and shingles: flat pieces with a gap between them and a shadow along the row's lower edge
        const shade = 165 + random() * 60;
        const gap = covering === 'slate' ? 3 : 4;
        const gradient = context.createLinearGradient(0, y, 0, y + rowHeight);
        gradient.addColorStop(0, grey(shade * 0.85));
        gradient.addColorStop(0.8, grey(shade));
        gradient.addColorStop(1, grey(shade * 0.6));
        context.fillStyle = gradient;
        context.fillRect(x + gap / 2, y, width - gap, rowHeight - gap);
        context.fillStyle = grey(70);
        context.fillRect(x, y + rowHeight - gap, width, gap);
      }
    }
  }
  return canvas;
}

/** One metre square of a flat roof's deck, greyscale: bitumen's grain and the seam of its rolls, a membrane's seam, gravel, plants. */
function deckPicture(deck: RoofDeck): HTMLCanvasElement {
  const [canvas, context] = blankPicture();
  const size = PICTURE_SIZE;
  const random = randomFrom(29);
  if (deck === 'gravel') {
    context.fillStyle = grey(150);
    context.fillRect(0, 0, size, size);
    spots(context, 2600, [2.5, 6.5], [125, 245], random);
    return canvas;
  }
  if (deck === 'green') {
    context.fillStyle = grey(120);
    context.fillRect(0, 0, size, size);
    spots(context, 900, [7, 17], [150, 245], random);
    spots(context, 500, [2, 5], [215, 255], random);
    return canvas;
  }
  // bitumen and a membrane: even, a fine grain, and the seam where one roll overlaps the next (a metre apart)
  const base = deck === 'bitumen' ? 205 : 228;
  context.fillStyle = grey(base);
  context.fillRect(0, 0, size, size);
  spots(context, deck === 'bitumen' ? 1800 : 400, [0.8, 1.8], [base - 25, base + 15], random);
  context.fillStyle = grey(0, deck === 'bitumen' ? 0.3 : 0.12);
  context.fillRect(0, 0, 4, size);
  return canvas;
}

/** A picture as a texture repeating each metre. */
function textureOf(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const coveringPictures = new Map<RoofCovering, HTMLCanvasElement>();
const deckPictures = new Map<RoofDeck, HTMLCanvasElement>();

/** The covering's picture, drawn once. */
function pictureOf(covering: RoofCovering): HTMLCanvasElement {
  const known = coveringPictures.get(covering);
  if (known) return known;
  const canvas = coveringPicture(covering);
  coveringPictures.set(covering, canvas);
  return canvas;
}

/** The deck's picture, drawn once. */
function deckPictureOf(deck: RoofDeck): HTMLCanvasElement {
  const known = deckPictures.get(deck);
  if (known) return known;
  const canvas = deckPicture(deck);
  deckPictures.set(deck, canvas);
  return canvas;
}

const samples = new Map<string, string>();

/** A picture (one metre) in small, 48 pixels, as an image URL, for the panel's buttons: it repeats as the roof does. */
function sampleOf(key: string, picture: HTMLCanvasElement): string {
  const known = samples.get(key);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const context = canvas.getContext('2d')!;
  context.drawImage(picture, 0, 0, PICTURE_SIZE, PICTURE_SIZE, 0, 0, 48, 48);
  const url = canvas.toDataURL();
  samples.set(key, url);
  return url;
}

/** A covering's look in small (greyscale, to be tinted with its colour), a metre to 48 pixels, as an image URL. */
export function coveringSample(covering: RoofCovering): string {
  return sampleOf(`covering ${covering}`, pictureOf(covering));
}

/** A deck's look in small (greyscale, to be tinted with its colour), a metre to 48 pixels, as an image URL. */
export function deckSample(deck: RoofDeck): string {
  return sampleOf(`deck ${deck}`, deckPictureOf(deck));
}

const coveringTextures = new Map<RoofCovering, THREE.CanvasTexture>();
const coveringMaterials = new Map<string, THREE.MeshStandardMaterial>();
const capMaterials = new Map<string, THREE.MeshStandardMaterial>();
const deckMaterials = new Map<RoofDeck, THREE.MeshStandardMaterial>();

/** The covering's material in a colour, made once: its picture as colour and as bump, one metre of picture to a metre. */
export function coveringMaterial(covering: RoofCovering, colour: string): THREE.MeshStandardMaterial {
  const key = `${covering} ${colour}`;
  const known = coveringMaterials.get(key);
  if (known) return known;
  const look = COVERINGS[covering];
  let texture = coveringTextures.get(covering);
  if (!texture) {
    texture = textureOf(pictureOf(covering));
    coveringTextures.set(covering, texture);
  }
  const material = new THREE.MeshStandardMaterial({
    color: colour,
    map: texture,
    bumpMap: texture,
    bumpScale: 2.5,
    roughness: look.roughness,
    metalness: look.metalness,
  });
  material.userData.wetGloss = 0.8;
  coveringMaterials.set(key, material);
  return material;
}

/** The ridge caps' material: the covering's colour, a shade darker, plain. */
function capMaterial(covering: RoofCovering, colour: string): THREE.MeshStandardMaterial {
  const key = `${covering} ${colour}`;
  const known = capMaterials.get(key);
  if (known) return known;
  const look = COVERINGS[covering];
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colour).multiplyScalar(0.8),
    roughness: look.roughness,
    metalness: look.metalness,
  });
  material.userData.wetGloss = 0.8;
  capMaterials.set(key, material);
  return material;
}

let trimMaterial: THREE.MeshStandardMaterial | null = null;

/** A flat roof's deck: bitumen, a membrane, gravel or plants, inside its parapet. */
function deckMaterial(deck: RoofDeck): THREE.MeshStandardMaterial {
  const known = deckMaterials.get(deck);
  if (known) return known;
  const look = DECKS[deck];
  const texture = textureOf(deckPictureOf(deck));
  const material = new THREE.MeshStandardMaterial({
    color: look.colour,
    map: texture,
    bumpMap: texture,
    bumpScale: deck === 'gravel' || deck === 'green' ? 1.2 : 0.6,
    roughness: look.roughness,
  });
  material.userData.wetGloss = deck === 'green' ? 0.2 : 0.6;
  deckMaterials.set(deck, material);
  return material;
}
const wallMaterials = new Map<number, THREE.MeshStandardMaterial>();
let gutterMaterial: THREE.MeshStandardMaterial | null = null;

function trim(): THREE.MeshStandardMaterial {
  trimMaterial ??= new THREE.MeshStandardMaterial({
    color: TRIM_COLOUR,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  return trimMaterial;
}

function walls(facade?: string): THREE.MeshStandardMaterial {
  const color = facade ? Number.parseInt(facade.slice(1), 16) : WALL_COLOUR;
  const known = wallMaterials.get(color);
  if (known) return known;
  const wallMaterial = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  wallMaterials.set(color, wallMaterial);
  return wallMaterial;
}

function gutters(): THREE.MeshStandardMaterial {
  gutterMaterial ??= new THREE.MeshStandardMaterial({color: GUTTER_COLOUR, roughness: 0.45, metalness: 0.5});
  return gutterMaterial;
}

// ---------- pieces ----------

/** A plane of roofing as triangles, facing up, its picture's rows along the eave and up the slope at true length. */
function planeGeometry(plane: RoofPlane, lower: number, facingDown: boolean): THREE.BufferGeometry {
  const contour = plane.points.map(([x, y]) => new THREE.Vector2(x, y));
  const holes = plane.holes.map(hole => hole.map(([x, y]) => new THREE.Vector2(x, y)));
  const triangles = THREE.ShapeUtils.triangulateShape(contour, holes);
  const all = [...plane.points, ...plane.holes.flat()];
  const positions: number[] = [];
  const uvs: number[] = [];
  const stretch = Math.sqrt(1 + plane.slope * plane.slope);
  for (const triangle of triangles) {
    const corners = triangle.map(index => world(all[index]));
    corners.forEach(corner => (corner.y -= lower));
    // facing up (or down for the underside) whichever way the outline ran
    const normal = new THREE.Vector3()
      .subVectors(corners[1], corners[0])
      .cross(new THREE.Vector3().subVectors(corners[2], corners[0]));
    if (normal.y < 0 !== facingDown) corners.reverse();
    for (const corner of corners) {
      positions.push(corner.x, corner.y, corner.z);
      const x = corner.x;
      const y = -corner.z;
      uvs.push(x * plane.along[0] + y * plane.along[1], (x * plane.up[0] + y * plane.up[1]) * stretch);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** A flat polygon in space (a gable's triangle, a wall's or a coping's quad): a fan of triangles. */
function faceGeometry(points: RoofPoint[]): THREE.BufferGeometry {
  const corners = points.map(world);
  const positions: number[] = [];
  for (let i = 1; i + 1 < corners.length; i++) {
    for (const corner of [corners[0], corners[i], corners[i + 1]])
      positions.push(corner.x, corner.y, corner.z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Array((positions.length / 3) * 2).fill(0), 2),
  );
  geometry.computeVertexNormals();
  return geometry;
}

/** A gable's or a parapet's wall, its foot down on the house's own wall: a dark slit showed between the two. */
function wallGeometry(points: RoofPoint[]): THREE.BufferGeometry {
  const foot = Math.min(...points.map(([, , height]) => height)) + 0.001;
  return faceGeometry(
    points.map(([x, y, height]): RoofPoint => [x, y, height < foot ? height - OVER_WALLS : height]),
  );
}

/** The board under an edge of the roofing: from just over its top down by the roofing and the board's depth. */
function boardGeometry(rim: RoofRim): THREE.BufferGeometry {
  const [ax, ay, ah] = rim.a;
  const [bx, by, bh] = rim.b;
  return faceGeometry([
    [ax, ay, ah + 0.02],
    [bx, by, bh + 0.02],
    [bx, by, bh - THICKNESS - BOARD],
    [ax, ay, ah - THICKNESS - BOARD],
  ]);
}

/** A round bar from a to b (a gutter, a ridge's cap). */
function barGeometry(a: THREE.Vector3, b: THREE.Vector3, radius: number): THREE.BufferGeometry {
  const span = a.distanceTo(b);
  const geometry = new THREE.CylinderGeometry(radius, radius, span, 8, 1, false);
  const middle = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const way = new THREE.Vector3().subVectors(b, a).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way);
  geometry.applyMatrix4(new THREE.Matrix4().compose(middle, turn, new THREE.Vector3(1, 1, 1)));
  return geometry.toNonIndexed();
}

/** Geometries merged into one mesh of the material; null when there are none. */
function meshOf(pieces: THREE.BufferGeometry[], material: THREE.Material, name: string): THREE.Mesh | null {
  if (!pieces.length) return null;
  const plain = pieces.map(piece => {
    const flat = piece.index ? piece.toNonIndexed() : piece;
    for (const attribute of Object.keys(flat.attributes)) {
      if (attribute !== 'position' && attribute !== 'normal' && attribute !== 'uv')
        flat.deleteAttribute(attribute);
    }
    if (!flat.attributes.uv)
      flat.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(new Array(flat.attributes.position.count * 2).fill(0), 2),
      );
    return flat;
  });
  const merged = mergeGeometries(plain, false);
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Keep the actual overhangs for decorations, including sloping gable edges and roofs over lower floors.
const rims = new WeakMap<THREE.Object3D, RoofRim[]>();
export function roofRims(roof: THREE.Object3D): readonly RoofRim[] {
  return rims.get(roof) ?? [];
}

/** A square post or beam from a to b, `width` by `height` across, its top edge along the line for a beam. */
function timberGeometry(
  a: THREE.Vector3,
  b: THREE.Vector3,
  width: number,
  height: number,
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, a.distanceTo(b));
  const middle = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  geometry.applyMatrix4(new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0)).setPosition(middle));
  return geometry;
}

/** An outdoor room's own roof's posts and beams, under its roofing. */
function timbersOf({posts, beams}: Canopy): THREE.BufferGeometry[] {
  const pieces: THREE.BufferGeometry[] = [];
  for (const {at, from, to} of posts) {
    const top = to - THICKNESS - BEAM_HEIGHT / 2;
    const post = new THREE.BoxGeometry(POST_SIDE, top - from, POST_SIDE);
    const [x, y, z] = world([at[0], at[1], (from + top) / 2]).toArray();
    pieces.push(post.translate(x, y, z));
  }
  const drop = new THREE.Vector3(0, -THICKNESS - BEAM_HEIGHT / 2, 0);
  for (const [a, b] of beams)
    pieces.push(timberGeometry(world(a).add(drop), world(b).add(drop), BEAM_WIDTH, BEAM_HEIGHT));
  return pieces;
}

/** The whole roof (every part of the home's, then the outdoor rooms' own ones) as one group, covered as the roof says. */
export function roofObject(shapes: RoofShape[], roof: RoofPlan): THREE.Group {
  const group = new THREE.Group();
  group.name = 'roof';
  rims.set(
    group,
    shapes.flatMap(shape => [...shape.eaves, ...shape.rakes]),
  );
  const groups = new Map<string, RoofShape[]>();
  for (const shape of shapes) {
    if (shape.canopy) {
      addShapes(group, [shape], shape.canopy.look);
      continue;
    }
    const key = shape.building?.key ?? '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(shape);
  }
  for (const parts of groups.values()) addShapes(group, parts, parts[0].building?.look ?? roof);
  return group;
}

/** Puts these shapes into the roof's group, one mesh for each finish. */
function addShapes(group: THREE.Group, shapes: RoofShape[], roof: RoofPlan): void {
  const covering = coveringOf(roof);
  const colour = roofColour(roof);
  const roofing: THREE.BufferGeometry[] = [];
  const decks: THREE.BufferGeometry[] = [];
  const undersides: THREE.BufferGeometry[] = [];
  const boards: THREE.BufferGeometry[] = [];
  const upright: THREE.BufferGeometry[] = [];
  const copings: THREE.BufferGeometry[] = [];
  const bars: THREE.BufferGeometry[] = [];
  const caps: THREE.BufferGeometry[] = [];
  const timbers: THREE.BufferGeometry[] = [];
  for (const shape of shapes) {
    if (shape.canopy) timbers.push(...timbersOf(shape.canopy));
    for (const plane of shape.planes) {
      if (plane.slope > 0) roofing.push(planeGeometry(plane, 0, false));
      else decks.push(planeGeometry(plane, 0, false));
      // the house's flat deck lies inside its parapet: no underside to show
      if (plane.slope > 0 || shape.canopy) undersides.push(planeGeometry(plane, THICKNESS, true));
    }
    for (const rim of [...shape.eaves, ...shape.rakes]) boards.push(boardGeometry(rim));
    for (const wall of shape.walls) upright.push(wallGeometry(wall));
    for (const coping of shape.copings) copings.push(faceGeometry(coping));
    for (const eave of shape.eaves) {
      // the gutter hangs just out from the board, under the roofing's edge
      const shift = new THREE.Vector3(
        eave.out[0] * (GUTTER_RADIUS + 0.02),
        -THICKNESS - GUTTER_RADIUS * 0.6,
        -eave.out[1] * (GUTTER_RADIUS + 0.02),
      );
      bars.push(barGeometry(world(eave.a).add(shift), world(eave.b).add(shift), GUTTER_RADIUS));
    }
    for (const [a, b] of shape.ridges) {
      const lift = new THREE.Vector3(0, CAP_RADIUS * 0.45, 0);
      caps.push(barGeometry(world(a).add(lift), world(b).add(lift), CAP_RADIUS));
    }
  }
  for (const mesh of [
    meshOf(roofing, coveringMaterial(covering, colour), 'roofing'),
    meshOf(decks, deckMaterial(deckOf(roof)), 'deck'),
    meshOf(undersides, trim(), 'underside'),
    meshOf(boards, trim(), 'boards'),
    meshOf(upright, walls(shapes[0]?.building?.facade), 'gable walls'),
    meshOf(copings, trim(), 'copings'),
    meshOf(bars, gutters(), 'gutters'),
    meshOf(caps, capMaterial(covering, colour), 'ridge caps'),
    meshOf(timbers, trim(), 'posts'),
  ]) {
    if (mesh) group.add(mesh);
  }
}
