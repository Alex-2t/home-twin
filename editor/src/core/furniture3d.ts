// Furniture in 3D: size-driven furniture generators and Kenney models. Catalog data lives in catalog.ts.
// Item coordinate system: origin on the floor at the center, width along X, depth along Z, facing +Z.
import {isMountedLight} from './facade.ts';
import {buildFacade} from './facade-3d.ts';
import type {FacadeLight} from './types.ts';
import {smartModels, gardenModels} from './accessories.ts';
import {buildAccessory} from './accessory-model.ts';
import {hangPrint, validPrint} from './wall-art.ts';
import {copySurfaceHooks} from './card/room-light-mask.ts';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {furniturePart, mergeFurnitureParts} from './furniture-geometry.ts';
import {softGeometry} from './soft.ts';
import {channelPanel, tuftedPanel} from './tufting.ts';
import {bladeGeometry, floretGeometry, paintAlong, paintGeometry} from './leaf-blade.ts';
import {bendRound, bentPath, ellipseSteps, lineSteps, sweep} from './sweep.ts';
import type {SweepOptions, SweepStep} from './sweep.ts';
import type {LeafPoint} from './leaf-blade.ts';
import type {SwitchPower} from './switches.ts';
import {HUMIDIFIER_BASE_HEIGHT, HUMIDIFIER_TANK_HEIGHT, HUMIDIFIER_TANK_RADIUS} from './humidifier-label.ts';
import {purifierSleeve} from './purifier.ts';
import {extractorBlades} from './extraction.ts';
import {ladderBars, railSurface, RAIL_INSET, RAIL_RADIUS} from './towel-rail.ts';
import {boilerDimensions, boilerGlass, boilerKnob, BOILER_CORNER} from './boiler-display.ts';
import {convectorDimensions, HEATER_HEADER, HEATER_RADIUS} from './radiator-display.ts';
import {livePlacesOf, samplePower} from './live-places-3d.ts';
import {dressForPower, fire} from './power-looks.ts';
import type {PowerSpots} from './power-looks.ts';
import type {SoftPiece} from './soft.ts';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries, mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {CATALOG, COLORS, TOPS, isWorktop, byId, zOf, lArms, extOf, hexOf} from './catalog.ts';
import {arcTurns, spiralPoint, stairLayout, TREAD} from './stairs.ts';
import type {StairFlight, StairShape} from './stairs.ts';
import {isHex} from './color.ts';
import {runShape} from './runs.ts';
import {rugPatternTexture, rugSpecOf} from './rug-pattern.ts';
import type {RugOutline} from './rug-pattern.ts';
import type {RugSpec} from './rug-pattern-spec.ts';
import {car as car3d, chargingLead} from './car3d.ts';
import {checkItem, buildItem} from './parts.ts';
import {
  SURFACES,
  isSurface,
  onSurfaceLoad,
  realMaterials,
  surfaceDetail,
  surfaceMaterial,
  surfaceSize,
  surfacesPending,
} from './materials.ts';
import {robotOnDock} from './vacuum-route.ts';
import type {RunGeo, RunSide} from './runs.ts';
import type {FurnitureItem, MultiPolygon, PartMaterial, Point, Segment, Vec3, Vector} from './types.ts';

/** A generated part: a mesh with one material. */
type Part3d = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

// generated parts each have one material
const isPart = (object: THREE.Object3D): object is Part3d => (object as THREE.Mesh).isMesh === true;
const isMesh = (object: THREE.Object3D): object is THREE.Mesh => (object as THREE.Mesh).isMesh === true;

/**
 * An item as the 3D view builds it (plan-scene.ts planFurniture): a plan item; a built-in run with its shape on the plan
 * (runs.ts runGeo); curtains or a blind as far open as HA says (0–1).
 */
export type Item3d = FurnitureItem & {
  facade?: FacadeLight;
  geo?: RunGeo | null;
  open?: number;
  heading?: 1 | -1;
  power?: SwitchPower;
  passLength?: number;
  hollow?: number[];
};

/** What the shared builders read of an item: its size, its colour, its worktop, its variant and a kitchen unit's fronts. */
type Look = Pick<FurnitureItem, 'w' | 'd' | 'h' | 'color' | 'top' | 'v' | 'fronts'>;

/** What a generator gets: the item with the catalog's colour and first variant filled in. */
type GenItem = Item3d & {color: string};

/** Draws an item into g at its own size, in item coordinates (see the top of the file). */
type Generator = (g: THREE.Group, p: GenItem) => void;

/** A catalog entry, as catalog.ts gives it. */
type Entry = NonNullable<ReturnType<typeof byId>>;

/** A point of a flat outline: [x, y]. */
type Flat = [number, number];

// ---------- generators ----------
const mats = new Map<string, THREE.MeshStandardMaterial>();
const mat = (color: number | string, rough = 0.62, metal = 0): THREE.MeshStandardMaterial => {
  const k = color + ':' + rough + ':' + metal;
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({color, roughness: rough, metalness: metal}));
  // made just above when it was missing
  return mats.get(k)!;
};
// the dark disc under a robot vacuum, made once (the shadow it does not cast)
let roverShadow: THREE.MeshBasicMaterial | null = null;
const ROVER_SHADOW = (): THREE.MeshBasicMaterial =>
  (roverShadow ??= new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  }));
// metal by color key: chrome and steel are shiny, the rest is painted
const finish = (k: string | undefined): THREE.MeshStandardMaterial =>
  k === 'brass'
    ? brass()
    : k === 'chrome'
      ? mat(COLORS.chrome[1], 0.14, 0.9)
      : k === 'steel'
        ? mat(COLORS.steel[1], 0.3, 0.75)
        : mat(hexOf(k), k === 'black' ? 0.4 : 0.32);
const shade = (c: number | string, k: number): number => new THREE.Color(c).multiplyScalar(k).getHex();
// A named color this item draws in its own tone (an appliance white is not the furniture white); any other color, a custom #rrggbb too, as it is.
const tone = (k: string, own: Record<string, number>): number => own[k] ?? hexOf(k);
function part(
  g: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x: number,
  y: number,
  z: number,
  r = 0.006,
): THREE.Mesh {
  // y is the bottom of the part
  const mesh = new THREE.Mesh(
    new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)),
    m,
  );
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
// A soft thing filled with something (a seat or back cushion, a pillow, a duvet): a rounded block whose two broad faces swell
// out (their middle by `swell` of its thickness, nothing at the seams) and a little unevenly, by `seed`, as filled fabric
// does, so it does not read as a box. y is its bottom; `dent`: a pillow's chop, its top edge pressed in at the middle;
// `folds`: ridges across its top, metres high.
function puffy(
  g: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x: number,
  y: number,
  z: number,
  {
    r = 0.04,
    swell = 0.22,
    seed = 1,
    dent = 0,
    folds = 0,
  }: {r?: number; swell?: number; seed?: number; dent?: number; folds?: number} = {},
): THREE.Mesh {
  const geometry = new RoundedBoxGeometry(w, h, d, 6, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
  const size = [w, h, d];
  // the thinnest way is the one it swells along
  const thin = size.indexOf(Math.min(w, h, d));
  const [a, b] = [0, 1, 2].filter(axis => axis !== thin);
  const position = geometry.attributes.position;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    const along = [point.x, point.y, point.z];
    const u = Math.min(1, Math.abs(along[a]) / (size[a] / 2));
    const v = Math.min(1, Math.abs(along[b]) / (size[b] / 2));
    const fill = (1 - u * u) * (1 - v * v);
    const uneven =
      1 + 0.18 * Math.sin(seed * 12.9898 + along[a] * 9.1) * Math.cos(seed * 78.233 + along[b] * 7.3);
    const side = Math.sign(along[thin]) || 1;
    along[thin] += side * swell * size[thin] * 0.5 * fill * uneven;
    // folds: soft ridges across the top, slanting, as a duvet or a throw lies (`folds` metres high), none at the seams
    if (folds > 0 && side > 0)
      along[thin] +=
        folds *
        Math.sqrt(fill) *
        (Math.sin(along[a] * 5.1 + along[b] * 3.3 + seed) +
          0.6 * Math.sin(along[a] * 2.3 - along[b] * 6.7 + seed * 2.1));
    // the chop: the edge farthest up along `b` pressed in towards the middle of `a`
    if (dent > 0 && along[b] > 0) along[b] -= dent * size[b] * (1 - u * u) * v * v;
    position.setXYZ(i, along[0], along[1], along[2]);
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, m);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
// A piece of the soft kit (soft.ts) scaled into w × h × d, its middle at x, y + h / 2, z (y its bottom, as a part's); without the
// kit (the tests) the puffy shape stands in. `upright`: turned to stand on its edge, leaning back by `lean` (a sofa's back
// cushion, a pillow propped up): its thin side then faces forward.
function sewn(
  g: THREE.Object3D,
  piece: SoftPiece,
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x: number,
  y: number,
  z: number,
  {upright = false, lean = 0, seed = 1}: {upright?: boolean; lean?: number; seed?: number} = {},
): THREE.Mesh {
  const geometry = softGeometry(piece);
  // standing, its sewn height (thin) runs front to back and its depth up
  const [sw, sh, sd] = upright ? [w, d, h] : [w, h, d];
  let mesh: THREE.Mesh;
  if (geometry) {
    mesh = new THREE.Mesh(geometry, m);
    mesh.scale.set(sw, sh, sd);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  } else {
    mesh = puffy(g, sw, sh, sd, m, 0, 0, 0, {
      swell: piece === 'pillow' || piece === 'square' ? 0.8 : 0.3,
      seed,
    });
  }
  mesh.position.set(x, y + h / 2, z);
  // turned round by the seed (not mirrored: a mirror turns its faces inside out): two alike side by side do not repeat
  mesh.rotation.set(upright ? -Math.PI / 2 - lean : -lean, geometry && seed % 2 === 1 ? Math.PI : 0, 0);
  return mesh;
}
/** A mattress as the made bed's linen lie on it: its size, its top's height and its middle front to back, metres. */
interface Mattress {
  w: number;
  d: number;
  top: number;
  z: number;
}
// A piece of the kit's made bed (the duvet, its turned-down top, the throw) laid on a mattress: the pieces share the
// mattress's frame, so they lie on each other at any bed size. False without the kit.
function onMattress(g: THREE.Object3D, piece: SoftPiece, m: THREE.Material, mattress: Mattress): boolean {
  const geometry = softGeometry(piece);
  if (!geometry) return false;
  const mesh = new THREE.Mesh(geometry, m);
  mesh.scale.set(mattress.w, 1, mattress.d);
  mesh.position.set(0, mattress.top, mattress.z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return true;
}
// Common table construction: a tabletop and four legs.
function table(g: THREE.Object3D, {w, d, h, color}: Look, thickness = 0.04): void {
  const m = mat(hexOf(color));
  part(g, w, thickness, d, m, 0, h - thickness, 0, 0.012);
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      part(g, 0.045, h - thickness, 0.045, m, x * (w / 2 - 0.055), 0, z * (d / 2 - 0.055));
}
// Carcass with separate drawers; proportions are kept when resizing.
function drawers(g: THREE.Object3D, {w, d, h, color}: Look, rows = 3, base = 0.08): void {
  const c = hexOf(color);
  const m = mat(c);
  if (base) part(g, w - 0.08, base, d - 0.08, mat(shade(c, 0.6)), 0, 0, 0);
  part(g, w, h - base, d - 0.02, mat(shade(c, 0.8)), 0, base, -0.01);
  const dh = (h - base) / rows;
  for (let i = 0; i < rows; i++) {
    part(g, w - 0.008, dh - 0.006, 0.02, m, 0, base + i * dh + 0.003, d / 2 - 0.01);
    part(g, Math.min(w * 0.3, 0.3), 0.014, 0.018, mat(0x424448), 0, base + (i + 0.65) * dh, d / 2 + 0.009);
  }
}
/** A cylinder's options: the bottom radius, the sides, the axis ('y' standing; 'z', 'x' lying) and the stretch along x and z. */
interface CylOptions {
  rb?: number;
  seg?: number;
  axis?: 'x' | 'y' | 'z';
  sx?: number;
  sz?: number;
}
// Cylinder: along the y axis, the bottom is at y; along z or x, centered at (x,y,z). sx/sz stretch it into an ellipse (r=.5 → diameter = sx/sz).
function cyl(
  g: THREE.Object3D,
  r: number,
  h: number,
  m: THREE.Material,
  x: number,
  y: number,
  z: number,
  {rb = r, seg = 24, axis = 'y', sx = 1, sz = 1}: CylOptions = {},
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, rb, h, seg), m);
  mesh.scale.set(sx, 1, sz);
  if (axis === 'z') {
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
  } else if (axis === 'x') {
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, y, z);
  } else mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
function box(
  g: THREE.Object3D,
  geo: THREE.BufferGeometry,
  m: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
// The patterned top lies this far over the rug's body (no flicker against it), this much smaller than the rug (its edge rounds off).
const RUG_TOP_LIFT_METRES = 0.0006;
const RUG_TOP_INSET_METRES = 0.004;
// A plain rug's bound edge, this wide.
const RUG_BINDING_METRES = 0.03;
// A rug's patterned top (rug-pattern.ts): one material per pattern spec, size, outline and colours, kept like mat() keeps its own.
const rugMats = new Map<string, THREE.MeshStandardMaterial>();
function rugPatternMat(
  spec: RugSpec,
  width: number,
  depth: number,
  field: number,
  second: number,
  outline: RugOutline,
): THREE.MeshStandardMaterial {
  const real = realMaterials();
  const key = [JSON.stringify(spec), width.toFixed(3), depth.toFixed(3), field, second, outline, real].join(
    ':',
  );
  let material = rugMats.get(key);
  if (!material) {
    const texture = rugPatternTexture(spec, width, depth, field, second, outline);
    material = real
      ? piledRug(texture, width, depth, field)
      : new THREE.MeshStandardMaterial({map: texture, roughness: 0.98});
    rugMats.set(key, material);
  }
  return material;
}
// The wool over a rug's picture in real materials, so a rug reads as a rug, not as a print: the wool's own unevenness, blotches
// a few centimetres to a quarter metre across; abrash, the bands across a hand-knotted rug where one batch of dyed wool gave way
// to the next; the cut pile's fine grain (the carpet's grey detail, materials.ts surfaceDetail, at its real size); and a soft
// sheen over it as over wool. One pile texture for every rug: a neutral grey until the carpet's pictures are decoded.
const RUG_PILE = {
  surface: 'carpet',
  least: 0.8,
  range: 0.4,
  sheen: 0.4,
  sheenRoughness: 0.7,
  wool: 0.22,
  abrash: 0.12,
  relief: 0.004,
  knotsPerMetre: 90,
  ragged: 0.003,
  soft: 0.003,
};
const RUG_WOOL_GLSL = `varying vec2 htUv;
uniform sampler2D htPile;
uniform vec2 htPileRepeat;
uniform vec2 htRugSize;
float htRugHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float htRugNoise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(htRugHash(i),htRugHash(i+vec2(1.0,0.0)),f.x),mix(htRugHash(i+vec2(0.0,1.0)),htRugHash(i+vec2(1.0,1.0)),f.x),f.y);}
`;
// The picture is read a few millimetres off where it lies, the offset wandering knot by knot, and from four points around that
// (a soft edge): a woven pattern's edges are ragged and soft, never a printed line.
const RUG_WOOL_FRAGMENT = `vec2 htM=htUv*htRugSize;
#ifdef USE_MAP
vec2 htKnot=vec2(htRugNoise(htM*${RUG_PILE.knotsPerMetre.toFixed(1)}),htRugNoise(htM*${RUG_PILE.knotsPerMetre.toFixed(1)}+17.0))-0.5;
vec2 htAt=htUv+htKnot*${(RUG_PILE.ragged * 2).toFixed(4)}/htRugSize;
vec2 htSoft=vec2(${RUG_PILE.soft.toFixed(4)})/htRugSize;
vec4 sampledDiffuseColor=0.25*(texture2D(map,htAt+vec2(htSoft.x,0.0))+texture2D(map,htAt-vec2(htSoft.x,0.0))
  +texture2D(map,htAt+vec2(0.0,htSoft.y))+texture2D(map,htAt-vec2(0.0,htSoft.y)));
diffuseColor*=sampledDiffuseColor;
#endif
float htWool=htRugNoise(htM*4.0)*0.45+htRugNoise(htM*11.0)*0.35+htRugNoise(htM*33.0)*0.2;
float htAbrash=htRugNoise(vec2(htM.x*2.5,0.5))*0.6+htRugNoise(vec2(htM.x*7.0,3.5))*0.4;
float htGrain=texture2D(htPile,htUv*htPileRepeat).r;
diffuseColor.rgb*=(${(1 - RUG_PILE.wool / 2).toFixed(3)}+${RUG_PILE.wool.toFixed(3)}*htWool)
  *(${(1 - RUG_PILE.abrash / 2).toFixed(3)}+${RUG_PILE.abrash.toFixed(3)}*htAbrash)
  *(${RUG_PILE.least.toFixed(3)}+${RUG_PILE.range.toFixed(3)}*htGrain);
`;
// The pile's relief: the wool's finer blotches and the grain raise and sink it by a few millimetres, the light catching them
// (the slope from the screen-space change of that height, as three.js's own bump map finds it).
const RUG_RELIEF_FRAGMENT = `#include <normal_fragment_maps>
{float htHeight=(htRugNoise(htM*33.0)*0.5+htGrain*0.5)*${RUG_PILE.relief.toFixed(4)};
vec3 htSigmaX=dFdx(-vViewPosition);
vec3 htSigmaY=dFdy(-vViewPosition);
vec3 htR1=cross(htSigmaY,normal);
vec3 htR2=cross(normal,htSigmaX);
float htDet=dot(htSigmaX,htR1)*faceDirection;
vec3 htGrad=sign(htDet)*(dFdx(htHeight)*htR1+dFdy(htHeight)*htR2);
normal=normalize(abs(htDet)*normal-htGrad);}
`;
let rugPileTexture: THREE.CanvasTexture | null = null;
function rugPile(): THREE.CanvasTexture {
  if (rugPileTexture) return rugPileTexture;
  const neutral = document.createElement('canvas');
  neutral.width = neutral.height = 2;
  const context = neutral.getContext('2d')!;
  context.fillStyle = '#808080';
  context.fillRect(0, 0, 2, 2);
  const texture = new THREE.CanvasTexture(surfaceDetail(RUG_PILE.surface) ?? neutral);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  if (texture.image === neutral) {
    const stop = onSurfaceLoad(() => {
      const detail = surfaceDetail(RUG_PILE.surface);
      if (!detail) return;
      // WebGL texture storage is immutable. The neutral 2px canvas may
      // already have been uploaded before this full-size picture arrived.
      texture.dispose();
      texture.image = detail;
      texture.needsUpdate = true;
      stop();
    });
  }
  rugPileTexture = texture;
  return texture;
}
/** A plain rug's wool in one colour, piled: no picture, the colour the material's own. */
function plainPiledRug(colour: number, width: number, depth: number): THREE.MeshPhysicalMaterial {
  const key = ['plain', colour, width.toFixed(3), depth.toFixed(3)].join(':');
  const known = rugMats.get(key);
  if (known) return known as THREE.MeshPhysicalMaterial;
  const material = piledRug(null, width, depth, colour);
  material.color.setHex(colour);
  rugMats.set(key, material);
  return material;
}
function piledRug(
  map: THREE.Texture | null,
  width: number,
  depth: number,
  field: number,
): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    map,
    roughness: 0.96,
    sheen: RUG_PILE.sheen,
    sheenRoughness: RUG_PILE.sheenRoughness,
    sheenColor: new THREE.Color(field).lerp(new THREE.Color(0xffffff), 0.2),
  });
  const size = surfaceSize(RUG_PILE.surface);
  const repeat = new THREE.Vector2(width / size, depth / size);
  const metres = new THREE.Vector2(width, depth);
  material.onBeforeCompile = shader => {
    shader.uniforms.htPile = {value: rugPile()};
    shader.uniforms.htPileRepeat = {value: repeat};
    shader.uniforms.htRugSize = {value: metres};
    // the rug's own place on it (its uv), whether or not it has a picture: the wool is laid by it
    shader.vertexShader =
      'varying vec2 htUv;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nhtUv = uv;');
    shader.fragmentShader =
      RUG_WOOL_GLSL +
      shader.fragmentShader
        .replace('#include <map_fragment>', RUG_WOOL_FRAGMENT)
        .replace('#include <normal_fragment_maps>', RUG_RELIEF_FRAGMENT);
  };
  material.customProgramCacheKey = () => 'ht-rug-pile';
  return material;
}
// The patterned rug: its body in the field colour, and a thin top over it showing the pattern edge to edge (rectangular), or
// within its circle or ellipse (round, oval: a flat disc's texture spans its square, stretched to the rug's w × d).
function rugPatterned(
  g: THREE.Object3D,
  {w, d, h, v}: Pick<FurnitureItem, 'w' | 'd' | 'h' | 'v'>,
  spec: RugSpec,
  field: number,
  second: number,
  fringed = false,
): void {
  const body = mat(field, 0.98);
  const lift = h + RUG_TOP_LIFT_METRES;
  if (v === 'rect' || !v) {
    // a fringed rug's knotted part stops short of its ends, the fringe within its length
    const fringe = fringed ? rugFringe(g, w, d, h) : 0;
    const knotted = w - 2 * fringe;
    const top = rugPatternMat(spec, knotted, d, field, second, 'rect');
    part(g, knotted, h, d, body, 0, 0, 0, 0.003);
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(knotted - RUG_TOP_INSET_METRES, d - RUG_TOP_INSET_METRES),
      top,
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = lift;
    plane.receiveShadow = true;
    g.add(plane);
    return;
  }
  const top = rugPatternMat(spec, w, d, field, second, 'ellipse');
  const across = v === 'round' ? Math.min(w, d) : w;
  const along = v === 'round' ? Math.min(w, d) : d;
  cyl(g, 0.5, h, body, 0, 0, 0, {sx: across, sz: along, seg: 72});
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.5 - RUG_TOP_INSET_METRES / 2, 72), top);
  disc.rotation.x = -Math.PI / 2;
  disc.scale.set(across, along, 1);
  disc.position.y = lift;
  disc.receiveShadow = true;
  g.add(disc);
}
// An oriental rug's fringe at both ends of its length (x): cotton warp threads, a little uneven, lying on the floor. Returns
// how far in from each end the knotted part starts.
const RUG_FRINGE = {length: 0.055, step: 0.011, colour: 0xe6dcc8};
function rugFringe(g: THREE.Object3D, w: number, d: number, h: number): number {
  const threads: THREE.BufferGeometry[] = [];
  const count = Math.max(4, Math.floor((d - 0.02) / RUG_FRINGE.step));
  for (const end of [-1, 1])
    for (let i = 0; i < count; i++) {
      const z = -d / 2 + 0.01 + (i + 0.5) * ((d - 0.02) / count);
      // a thread's length and lean, the same on every run
      const wobble = Math.sin(i * 12.9898 + end * 78.233) * 0.5 + 0.5;
      const length = RUG_FRINGE.length * (0.82 + 0.18 * wobble);
      const thread = new THREE.BoxGeometry(length, 0.0025, 0.0035);
      thread.rotateY((wobble - 0.5) * 0.25);
      thread.translate(end * (w / 2 - RUG_FRINGE.length + length / 2), Math.min(0.004, h / 3), z);
      threads.push(thread);
    }
  const merged = mergeGeometries(threads, false);
  threads.forEach(thread => thread.dispose());
  if (merged) {
    const mesh = new THREE.Mesh(merged, mat(RUG_FRINGE.colour, 0.95));
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  return RUG_FRINGE.length;
}
// Truncated block: bottom w×d, top tw×td, shifted along z by tz (hood dome, slanted-hood wedge); bottom at y.
function frustum(w: number, h: number, d: number, tw: number, td: number, tz: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const a = geo.attributes.position;
  for (let i = 0; i < a.count; i++) {
    if (a.getY(i) > 0) {
      a.setX(i, (a.getX(i) * tw) / w);
      a.setZ(i, (a.getZ(i) * td) / d + tz);
    }
    a.setY(i, a.getY(i) + h / 2);
  }
  geo.computeVertexNormals();
  return geo;
}
// TOP(k): the kitchen worktop (catalog TOPS, item.top): gray stone by default, white quartz, oak, walnut, black stone, or a
// custom #rrggbb (D-070 everywhere), as smooth as the stones
const CERAMIC = (): THREE.MeshStandardMaterial => mat(0xf6f5f0, 0.22);
const CHROME = (): THREE.MeshStandardMaterial => finish('chrome');
const METAL = (): THREE.MeshStandardMaterial => mat(0xb9bcc0, 0.3);
const CUSTOM_TOP_ROUGHNESS = 0.3;
const TOP = (k: string | undefined): THREE.MeshStandardMaterial => {
  if (isHex(k)) return mat(hexOf(k), CUSTOM_TOP_ROUGHNESS);
  // TOPS: a worktop key → [name, colour, roughness]; any other key is gray stone
  const [, color, rough] = isWorktop(k) ? TOPS[k] : TOPS.stone;
  return mat(color, rough);
};
// Sanitary ware (toilet, bidet, washbasin, bathtubs): white ceramic, black or any other color glazed; inside — the floor of the bowl or tub.
const glaze = (k: string | undefined): number =>
  !k || k === 'white' ? 0xf6f5f0 : k === 'black' ? 0x2a2b2e : hexOf(k);
const ceramic = (k: string | undefined): THREE.MeshStandardMaterial =>
  mat(glaze(k), !k || k === 'white' ? 0.22 : k === 'black' ? 0.3 : 0.25);
const inside = (k: string | undefined, white: number, rough?: number): THREE.MeshStandardMaterial =>
  mat(!k || k === 'white' ? white : shade(glaze(k), 1.04), rough);
// Appliances and devices: their own white, any other color painted (steel and chrome shiny); a panel on the front a little lighter.
const enamel = (k: string | undefined, white: number, rough = 0.3): THREE.MeshStandardMaterial =>
  k === 'white' ? mat(white, rough) : finish(k);
const panel = (k: string | undefined, white: number): number =>
  k === 'white' ? white : shade(hexOf(k), 1.05);
const GLASS = new THREE.MeshStandardMaterial({
  color: 0xd6e6ec,
  roughness: 0.05,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const glass = (mesh: THREE.Mesh): THREE.Mesh => {
  mesh.castShadow = false;
  return mesh;
};
// Kitchen base unit: recessed plinth, carcass, overhanging countertop — shared by all units, so a row reads as one kitchen.
const KB = {P: 0.1, T: 0.038};
/** A kitchen unit's fronts as kitBase leaves them for row: the colour, the front and handle materials, the front's z, the plinth's and the worktop's heights. */
interface KitchenFront {
  c: number;
  front: THREE.Material;
  metal: THREE.Material;
  F: number;
  y0: number;
  y1: number;
  /** the unit's fronts in a style (item.fronts); null: plain, a bar handle on each */
  look: CaseLook | null;
}
function kitBase(
  g: THREE.Object3D,
  {w, d, h, color = 'white', top: tk, fronts}: Look,
  {top = true, body = true} = {},
): KitchenFront {
  const c = hexOf(color);
  const {P, T} = KB;
  part(g, w, P, d - 0.09, mat(0x2c2d30, 0.7), 0, 0, -0.045, 0.002);
  if (body) part(g, w, h - T - P, d - 0.05, mat(shade(c, 0.82)), 0, P, -0.025, 0.003);
  if (top) {
    part(g, w, T, d, TOP(tk), 0, h - T, 0, 0.007);
    part(g, w, 0.009, 0.01, mat(shade(c, 0.32)), 0, h - T - 0.009, d / 2 - 0.016, 0.001);
  }
  return {
    c,
    front: mat(c, 0.5),
    metal: METAL(),
    F: d / 2 - 0.032,
    y0: P,
    y1: h - T,
    look: caseLookOf(fronts),
  };
}
// A front of a kitchen unit lower than this is a drawer's
const KITCHEN_DRAWER_BELOW = 0.4;
/**
 * One kitchen front, its face at z: in a style (fluted, panelled, handleless, the cases' own fronts) or plain, a bar handle
 * near its top or bottom edge, where a hand reaches for it.
 */
function kitchenFront(
  g: THREE.Object3D,
  k: Pick<KitchenFront, 'front' | 'metal' | 'look'>,
  front: CaseFront,
  z: number,
): void {
  if (k.look === 'fluted') fluteFront(g, k.front, front, z);
  else if (k.look === 'panel') fieldFront(g, k.front, front, z, false);
  else if (k.look === 'push') pushFront(g, k.front, kitchenGroove(), front, z);
  else {
    part(g, front.w, front.h, 0.018, k.front, front.x, front.y, z, 0.003);
    const handleY = front.pull === 'bottom' ? front.y + 0.039 : front.y + front.h - 0.064;
    part(g, Math.min(0.3, front.w * 0.5), 0.012, 0.018, k.metal, front.x, handleY, z + 0.018, 0.005);
  }
}
let kitchenGrooveMaterial: THREE.Material | null = null;
/** The dark of a handleless kitchen's grip groove. */
function kitchenGroove(): THREE.Material {
  kitchenGrooveMaterial ??= mat(0x1b1a19, 0.7);
  return kitchenGrooveMaterial;
}
// fronts in a row over width len from x0: n doors (~60 cm by default), bar handle at the top or bottom
function row(
  g: THREE.Object3D,
  {front: frontMaterial, metal, F, look}: KitchenFront,
  x0: number,
  len: number,
  y: number,
  hh: number,
  hp = 'top',
  n = Math.max(1, Math.round(len / 0.6)),
): void {
  const gap = 0.006;
  const dw = (len - gap * (n + 1)) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + gap + dw / 2 + i * (dw + gap);
    if (look) {
      const front: CaseFront = {
        x,
        y,
        w: dw,
        h: hh,
        drawer: hh < KITCHEN_DRAWER_BELOW,
        hinge: i % 2 ? 1 : -1,
        pull: hp === 'top' ? 'top' : 'bottom',
      };
      kitchenFront(g, {front: frontMaterial, metal, look}, front, F - 0.009);
      continue;
    }
    part(g, dw, hh, 0.018, frontMaterial, x, y, F - 0.009, 0.003);
    part(
      g,
      Math.min(0.3, dw * 0.5),
      0.012,
      0.018,
      metal,
      x,
      hp === 'top' ? y + hh - 0.067 : y + 0.042,
      F + 0.009,
      0.005,
    );
  }
}
// Oven: frame, dark glass, handle, a panel with program knobs; height 59.5 cm from y.
function oven(g: THREE.Object3D, w: number, y: number, F: number): void {
  const fr = mat(0x2a2c30, 0.3);
  part(g, w - 0.008, 0.595, 0.02, fr, 0, y, F - 0.01, 0.004);
  part(g, w - 0.12, 0.32, 0.004, mat(0x0b0c0e, 0.1), 0, y + 0.07, F, 0.002);
  part(g, w * 0.72, 0.018, 0.024, METAL(), 0, y + 0.43, F + 0.012, 0.006);
  part(g, 0.1, 0.03, 0.004, mat(0x0b0c0e, 0.1), 0, y + 0.52, F, 0.002);
  for (const s of [-1, 1])
    cyl(g, 0.02, 0.02, METAL(), s * (w / 2 - 0.1), y + 0.535, F + 0.01, {axis: 'z', seg: 16});
}
// ---------- loft beds ----------
const LOFT = {
  // a wooden post's side; the frame's rails, how high and how thick; the slats' top above the frame's bottom; the mattress
  post: 0.07,
  rail: 0.16,
  railThickness: 0.035,
  deck: 0.04,
  mattress: 0.16,
  guardThickness: 0.022,
  // a wooden guard stands this far over the rail, a shadow line between them; the posts rise this far over the guards
  guardGap: 0.02,
  postOver: 0.025,
  // the ladder's width, its rungs' spacing, how far its stiles rise over the guard to hold on to
  ladderWidth: 0.42,
  rungPitch: 0.27,
  grab: 0.1,
  // storage stairs' width and steps, the opening in the bed's guard over them; a bed beside stairs is at least this long
  stairWidth: 0.5,
  stairSteps: 5,
  stairOpening: 0.45,
  shortestBed: 1.4,
  // a steel post's radius, a guard bar's, the bars' spacing
  tube: 0.021,
  bar: 0.008,
  barPitch: 0.11,
};
/** A loft bed's frame: from x0 to x1, d deep, its guards h over its bottom, which is `lift` over the floor. */
interface LoftFrame {
  x0: number;
  x1: number;
  d: number;
  h: number;
  lift: number;
}
/**
 * A board `length` long, `height` high and `thickness` thick, its face across z, its bottom at y 0: its top corners
 * rounded and, when `slot` is more than nothing, a hand slot that long with round ends cut through it.
 */
function slotBoard(length: number, height: number, thickness: number, slot: number): THREE.BufferGeometry {
  const corner = Math.min(0.03, height / 3, length / 3);
  const outline = new THREE.Shape();
  outline.moveTo(-length / 2, 0);
  outline.lineTo(length / 2, 0);
  outline.lineTo(length / 2, height - corner);
  outline.quadraticCurveTo(length / 2, height, length / 2 - corner, height);
  outline.lineTo(-length / 2 + corner, height);
  outline.quadraticCurveTo(-length / 2, height, -length / 2, height - corner);
  outline.lineTo(-length / 2, 0);
  if (slot > 0) {
    const radius = Math.min(0.035, height * 0.18);
    const middle = height * 0.6;
    const straight = slot / 2 - radius;
    const hole = new THREE.Path();
    hole.moveTo(-straight, middle - radius);
    hole.lineTo(straight, middle - radius);
    hole.absarc(straight, middle, radius, -Math.PI / 2, Math.PI / 2, false);
    hole.lineTo(-straight, middle + radius);
    hole.absarc(-straight, middle, radius, Math.PI / 2, (3 * Math.PI) / 2, false);
    outline.holes.push(hole);
  }
  const bevel = 0.003;
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: thickness - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geometry.translate(0, 0, -thickness / 2 + bevel);
  return geometry;
}
/** A guard board standing on y from x0 to x1 at z (along x), or from z0 to z1 at x (along z, `across`). */
function guardBoard(
  g: THREE.Object3D,
  m: THREE.Material,
  from: number,
  to: number,
  at: number,
  y: number,
  height: number,
  {across = false, slot = 0}: {across?: boolean; slot?: number} = {},
): void {
  const length = to - from;
  if (length < 0.05) return;
  const board = box(g, slotBoard(length, height, LOFT.guardThickness, slot), m, 0, y, 0);
  if (across) {
    board.rotation.y = Math.PI / 2;
    board.position.set(at, y, (from + to) / 2);
  } else board.position.set((from + to) / 2, y, at);
}
/** The wooden loft bed: posts, rails, the deck, the guards and, without stairs, the ladder at its front right. */
function woodLoft(
  g: THREE.Object3D,
  {x0, x1, d, h, lift}: LoftFrame,
  c: number,
  besideStairs: boolean,
): void {
  const wood = mat(c, 0.55);
  const {post, rail, railThickness} = LOFT;
  const inner = {x0: x0 + post, x1: x1 - post, z0: -d / 2 + post, z1: d / 2 - post};
  for (const x of [x0 + post / 2, x1 - post / 2])
    for (const z of [-d / 2 + post / 2, d / 2 - post / 2])
      part(g, post, lift + h + LOFT.postOver, post, wood, x, -lift, z, 0.016);
  const railFront = d / 2 - railThickness / 2;
  for (const z of [-railFront, railFront])
    part(g, inner.x1 - inner.x0, rail, railThickness, wood, (x0 + x1) / 2, 0, z, 0.006);
  for (const x of [x0 + railThickness / 2, x1 - railThickness / 2])
    part(g, railThickness, rail, inner.z1 - inner.z0, wood, x, 0, 0, 0.006);
  // the deck the mattress lies on: what one sees from the desk below
  part(
    g,
    x1 - x0 - 2 * railThickness,
    0.018,
    d - 2 * railThickness,
    mat(shade(c, 0.92), 0.6),
    (x0 + x1) / 2,
    LOFT.deck - 0.018,
    0,
    0.003,
  );
  const guardBottom = rail + LOFT.guardGap;
  const guardHeight = h - guardBottom;
  guardBoard(g, wood, inner.x0, inner.x1, -railFront, guardBottom, guardHeight);
  guardBoard(g, wood, inner.z0, inner.z1, x0 + railThickness / 2, guardBottom, guardHeight, {
    across: true,
    slot: (inner.z1 - inner.z0) * 0.5,
  });
  // beside stairs the guard at the bed's foot opens over the top of them, at the back; the front guard runs its whole length
  const ladderStart = inner.x1 - LOFT.ladderWidth;
  if (besideStairs) {
    guardBoard(g, wood, inner.x0, inner.x1, railFront, guardBottom, guardHeight, {
      slot: Math.min(0.9, (inner.x1 - inner.x0) * 0.45),
    });
    guardBoard(
      g,
      wood,
      inner.z0 + LOFT.stairOpening,
      inner.z1,
      x1 - railThickness / 2,
      guardBottom,
      guardHeight,
      {
        across: true,
      },
    );
    return;
  }
  guardBoard(g, wood, inner.x0, ladderStart, railFront, guardBottom, guardHeight, {
    slot: Math.min(0.9, (ladderStart - inner.x0) * 0.5),
  });
  guardBoard(g, wood, inner.z0, inner.z1, x1 - railThickness / 2, guardBottom, guardHeight, {
    across: true,
    slot: (inner.z1 - inner.z0) * 0.5,
  });
  // the ladder: two stiles from the floor to above the guard, round rungs up to the frame
  const ladderZ = d / 2 + 0.015;
  const stiles = [ladderStart + 0.022, inner.x1 - 0.022];
  for (const x of stiles) part(g, 0.044, lift + h + LOFT.grab, 0.03, wood, x, -lift, ladderZ, 0.012);
  for (let y = -lift + LOFT.rungPitch; y < rail; y += LOFT.rungPitch)
    cyl(g, 0.016, stiles[1] - stiles[0], wood, (stiles[0] + stiles[1]) / 2, y, ladderZ, {axis: 'x', seg: 14});
}
const powderCoats = new Map<number, THREE.MeshPhysicalMaterial>();
/** Powder-coated steel in colour c: a satin paint over metal (a physical material, so real materials leave it as it is). */
function powderCoat(c: number): THREE.MeshPhysicalMaterial {
  let coat = powderCoats.get(c);
  if (!coat) {
    coat = new THREE.MeshPhysicalMaterial({
      color: c,
      metalness: 0.3,
      roughness: 0.42,
      clearcoat: 0.2,
      clearcoatRoughness: 0.5,
    });
    powderCoats.set(c, coat);
  }
  return coat;
}
/** The steel loft bed: round posts, square rails, oak slats, guard rails of bars and a steel ladder at its front right. */
function steelLoft(g: THREE.Object3D, {x0, x1, d, h, lift}: LoftFrame, c: number): void {
  const steel = powderCoat(c);
  const oak = realMaterials() ? surfaceMaterial('oak', 0xb98d5e) : mat(0xb98d5e, 0.5);
  const {tube, bar, barPitch} = LOFT;
  const left = x0 + tube;
  const right = x1 - tube;
  const back = -d / 2 + tube;
  const front = d / 2 - tube;
  for (const x of [left, right])
    for (const z of [back, front]) {
      cyl(g, tube, lift + h, steel, x, -lift, z, {seg: 18});
      // a rounded cap on each post
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(tube, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        steel,
      );
      cap.position.set(x, h, z);
      g.add(cap);
    }
  const railHeight = 0.07;
  for (const z of [back, front])
    part(g, right - left, railHeight, 0.03, steel, (left + right) / 2, 0, z, 0.004);
  for (const x of [left, right]) part(g, 0.03, railHeight, front - back, steel, x, 0, 0, 0.004);
  // oak slats across, on ledges inside the rails
  const slats = Math.max(6, Math.round((right - left) / 0.1));
  const slatWidth = 0.065;
  for (let i = 0; i < slats; i++) {
    const x = left + 0.04 + ((right - left - 0.08) * (i + 0.5)) / slats;
    part(g, slatWidth, 0.016, front - back - 0.03, oak, x, LOFT.deck - 0.016, 0, 0.004);
  }
  // guard rails: a top tube with thin bars down to the frame's rail
  const top = h - 0.014;
  const bars = (from: number, to: number, at: number, across: boolean): void => {
    const length = to - from;
    if (length < 0.05) return;
    const middle = (from + to) / 2;
    if (across) cyl(g, 0.014, length, steel, at, top, middle, {axis: 'z', seg: 14});
    else cyl(g, 0.014, length, steel, middle, top, at, {axis: 'x', seg: 14});
    const count = Math.max(1, Math.round(length / barPitch) - 1);
    for (let i = 1; i <= count; i++) {
      const along = from + (length * i) / (count + 1);
      if (across) cyl(g, bar, top - railHeight, steel, at, railHeight, along, {seg: 10});
      else cyl(g, bar, top - railHeight, steel, along, railHeight, at, {seg: 10});
    }
  };
  const ladderStart = right - LOFT.ladderWidth;
  bars(left, right, back, false);
  bars(back, front, left, true);
  bars(back, front, right, true);
  bars(left, ladderStart, front, false);
  // the ladder: two tubes from the floor to above the guard, round rungs up to the frame
  const ladderZ = d / 2 + 0.02;
  const stiles = [ladderStart, right - 0.03];
  for (const x of stiles) cyl(g, 0.016, lift + h + LOFT.grab, steel, x, -lift, ladderZ, {seg: 14});
  for (let y = -lift + LOFT.rungPitch; y < railHeight; y += LOFT.rungPitch)
    cyl(g, 0.013, stiles[1] - stiles[0], steel, (stiles[0] + stiles[1]) / 2, y, ladderZ, {
      axis: 'x',
      seg: 12,
    });
}
/**
 * Storage stairs beside a loft bed, from x0 to x1: steps rising from the front to the back, where the top one is level with
 * the bed's frame; a drawer with a round finger hole in each step's front, an oak tread on each, a guard on the top step's
 * open side.
 */
function storageStairs(g: THREE.Object3D, {x0, x1, d, h, lift}: LoftFrame, c: number): void {
  const body = mat(c, 0.55);
  const drawer = mat(shade(c, 1.03), 0.5);
  const oak = realMaterials() ? surfaceMaterial('oak', 0xb98d5e) : mat(0xb98d5e, 0.5);
  const hole = mat(0x2a2623, 0.8);
  const steps = LOFT.stairSteps;
  const rise = (lift + LOFT.rail * 0.6) / steps;
  const tread = d / steps;
  const width = x1 - x0;
  const middle = (x0 + x1) / 2;
  const treadThickness = 0.024;
  for (let i = 0; i < steps; i++) {
    const front = d / 2 - i * tread;
    // the top step reaches back to the wall
    const back = i === steps - 1 ? -d / 2 : front - tread;
    const top = -lift + (i + 1) * rise;
    part(
      g,
      width - 0.004,
      top - treadThickness + lift,
      front - back,
      body,
      middle,
      -lift,
      (front + back) / 2,
      0.004,
    );
    part(
      g,
      width,
      treadThickness,
      front - back + 0.012,
      oak,
      middle,
      top - treadThickness,
      (front + back) / 2 + 0.006,
      0.006,
    );
    // the drawer: what shows of this step's front over the one before it
    const bottom = -lift + i * rise + 0.012;
    const drawerHeight = top - treadThickness - 0.012 - bottom;
    if (drawerHeight < 0.08) continue;
    part(g, width - 0.03, drawerHeight, 0.018, drawer, middle, bottom, front + 0.004, 0.004);
    cyl(g, 0.019, 0.006, hole, middle, bottom + drawerHeight - 0.05, front + 0.011, {axis: 'z', seg: 20});
  }
  // the top step's open side guarded up to the bed's guards
  const landingTop = -lift + steps * rise;
  guardBoard(g, body, -d / 2, -d / 2 + tread, x1 - LOFT.guardThickness / 2, landingTop, h - landingTop, {
    across: true,
  });
}
/** A loft bed's mattress and bedding inside its guards: the pillow at its left end, a duvet folded back, a throw at the foot. */
function loftBedding(g: THREE.Object3D, {x0, x1, d}: LoftFrame, c: number, color2: string | undefined): void {
  const linen = mat(0xf1eee8, 0.85);
  const duvet = mat(0xe8e3da, 0.9);
  const blanket = color2 ? mat(hexOf(color2, 0xb9a88f), 0.95) : throwFabric(c);
  const inset = LOFT.railThickness + 0.01;
  const start = x0 + inset;
  const end = x1 - inset;
  const width = d - 2 * inset;
  const length = end - start;
  const top = LOFT.deck + LOFT.mattress;
  part(g, length, LOFT.mattress, width, linen, (start + end) / 2, LOFT.deck, 0, 0.04);
  const cover = length * 0.7;
  puffy(g, cover, 0.07, width - 0.01, duvet, end - cover / 2, top - 0.025, 0, {swell: 0.35, seed: 3});
  puffy(g, 0.2, 0.04, width, linen, end - cover + 0.1, top + 0.03, 0, {r: 0.02, swell: 0.6, seed: 5});
  puffy(g, 0.42, 0.04, width + 0.004, blanket, end - 0.27, top + 0.035, 0, {swell: 0.3, seed: 2});
  // the pillow lies across the bed: sewn along x, turned a quarter
  const pillow = sewn(g, 'pillow', width * 0.72, 0.14, 0.42, linen, 0, top - 0.01, 0, {seed: 2});
  pillow.rotation.y = Math.PI / 2;
  pillow.position.x = start + 0.26;
}
// ---------- upholstered furniture ----------
// Sofas and armchair: legs, frame rail, armrests and cushions as separate soft blocks; cushions ~70 cm each, throw pillows in a contrasting color.
// Seat at 45 cm, armrest up to 62 cm, back at the full height h.
const SOFA = {leg: 0.1, base: 0.2, seat: 0.15, back: 0.17};
/** The materials of upholstered furniture: the fabric, the frame, the cushions, the legs and two pillows. */
interface SoftMats {
  fab: THREE.Material;
  frame: THREE.Material;
  cush: THREE.Material;
  leg: THREE.Material;
  pil: THREE.Material;
  pil2: THREE.Material;
}
// The pillows on a sofa, as a designer pairs them with it: rust and sage on a light one, cream and camel on a dark one (the
// slate and mustard there were looked cheap).
const SOFA_PILLOWS = {
  light: [0x8e4f33, 0x6f7a62],
  dark: [0xe6ddcd, 0xa9845a],
};
function softMats(color: string | undefined): SoftMats {
  // COLORS: a colour key → [name, number]
  const c: number = hexOf(color, COLORS.grey[1] as number);
  const lum = (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
  const [first, second] = lum > 0.5 ? SOFA_PILLOWS.light : SOFA_PILLOWS.dark;
  // in real materials one pillow is velvet and the other linen, as a designer mixes them
  const real = realMaterials();
  return {
    fab: mat(c, 0.95),
    frame: mat(shade(c, 0.88), 0.96),
    cush: mat(shade(c, 1.05), 0.93),
    leg: mat(0x2f2620, 0.45),
    pil: real ? surfaceMaterial('velvet', first) : mat(first, 0.95),
    pil2: real ? surfaceMaterial('linen', second) : mat(second, 0.95),
  };
}
const sofaLegs = (g: THREE.Object3D, M: SoftMats, pts: Flat[]): void => {
  for (const [x, z] of pts) cyl(g, 0.022, SOFA.leg, M.leg, x, 0, z, {rb: 0.015, seg: 12});
};
const seatTop = SOFA.leg + SOFA.base + SOFA.seat;
function seatRow(
  g: THREE.Object3D,
  M: SoftMats,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  n = Math.max(1, Math.round((x1 - x0) / 0.72)),
): void {
  const sw = (x1 - x0) / n;
  for (let i = 0; i < n; i++)
    sewn(
      g,
      'cushion',
      sw - 0.012,
      SOFA.seat,
      z1 - z0 - 0.008,
      M.cush,
      x0 + sw * (i + 0.5),
      SOFA.leg + SOFA.base,
      (z0 + z1) / 2,
      {
        seed: i + 1,
      },
    );
}
function backRow(
  g: THREE.Object3D,
  M: SoftMats,
  x0: number,
  x1: number,
  z: number,
  h: number,
  n = Math.max(1, Math.round((x1 - x0) / 0.72)),
): void {
  const sw = (x1 - x0) / n;
  const y = seatTop - 0.02;
  const bh = h - y - 0.015;
  for (let i = 0; i < n; i++) {
    sewn(g, 'back', sw - 0.02, bh, 0.2, M.cush, x0 + sw * (i + 0.5), y, z + 0.1, {
      upright: true,
      lean: 0.12,
      seed: i + 7,
    });
  }
}
function pillow(g: THREE.Object3D, m: THREE.Material, x: number, z: number, ry: number): void {
  const q = sewn(g, 'square', 0.46, 0.44, 0.15, m, x, seatTop - 0.04, z, {
    upright: true,
    lean: 0.32,
    seed: x > 0 ? 2 : 3,
  });
  q.rotation.y = ry;
}
function sofaBody(
  g: THREE.Object3D,
  {w, d, h, color}: Look,
  {pillows = true, A = Math.min(0.2, Math.max(0.12, w * 0.09))} = {},
): SoftMats {
  const M = softMats(color);
  const {leg, base, back} = SOFA;
  const AH = Math.min(0.64, h - 0.08);
  const k = 0.07;
  sofaLegs(g, M, [
    [-w / 2 + k, -d / 2 + k],
    [w / 2 - k, -d / 2 + k],
    [-w / 2 + k, d / 2 - k],
    [w / 2 - k, d / 2 - k],
    ...(w > 2.2
      ? ([
          [0, -d / 2 + k],
          [0, d / 2 - k],
        ] satisfies Flat[])
      : []),
  ]);
  part(g, w, base, d, M.frame, 0, leg, 0, 0.03);
  for (const s of [-1, 1]) part(g, A, AH - leg, d, M.fab, s * (w / 2 - A / 2), leg, 0, 0.075);
  part(g, w - 2 * A, h - leg - 0.04, back, M.frame, 0, leg, -d / 2 + back / 2, 0.06);
  seatRow(g, M, -w / 2 + A, w / 2 - A, -d / 2 + back, d / 2);
  backRow(g, M, -w / 2 + A, w / 2 - A, -d / 2 + back, h);
  if (pillows && w >= 1.4) {
    pillow(g, M.pil, -(w / 2 - A - 0.27), -d / 2 + back + 0.27, 0.2);
    pillow(g, M.pil2, w / 2 - A - 0.27, -d / 2 + back + 0.27, -0.2);
  }
  return M;
}
/**
 * A bed's bedding on its mattress (top at 0.52, its head at -d/2 + 0.08): the sheet over the mattress is the bed's own part;
 * this is the duvet from the foot to below the pillows, hanging over the mattress's sides and foot, its top turned down, a
 * throw across the foot (the kit's made bed laid on this mattress, or without it, in the tests, shapes of our own), the
 * pillows and a cushion propped up in front of them. The throw is the bedding the owner chose (color2: pink, a check), else a
 * muted tone off the bed's colour c.
 */
function madeBed(
  g: THREE.Object3D,
  w: number,
  d: number,
  c: number,
  color2: string | undefined,
  style?: string,
): void {
  const linen = mat(0xf1eee8, 0.85);
  const duvet = mat(0xe8e3da, 0.9);
  const blanket = color2 ? mat(hexOf(color2, 0xb9a88f), 0.95) : throwFabric(c);
  const mattress = {w: w - 0.06, d: d - 0.16, top: 0.52, z: 0.05};
  if (onMattress(g, 'duvet', duvet, mattress)) {
    onMattress(g, 'fold', linen, mattress);
    if (style === 'cozy' || style === 'scandi') {
      const thick = style === 'cozy';
      const mesh = sewn(
        g,
        'cushion',
        w * 0.9,
        thick ? 0.11 : 0.055,
        d * (thick ? 0.39 : 0.27),
        blanket,
        0,
        0.563,
        d * 0.21,
      );
      mesh.rotation.y = thick ? -0.085 : 0.16;
    } else if (style !== 'modern') onMattress(g, 'throw', blanket, mattress);
  } else {
    const cover = (d - 0.16) * 0.72;
    const coverZ = d / 2 + 0.02 - cover / 2;
    const drape = 0.27;
    puffy(g, w + 0.06, drape, cover, duvet, 0, 0.56 - drape, coverZ, {swell: 0.3, seed: 2});
    puffy(g, w + 0.02, 0.045, 0.24, linen, 0, 0.545, coverZ - cover / 2 + 0.13, {
      r: 0.02,
      swell: 0.6,
      seed: w * 5,
    });
    puffy(g, w + 0.08, 0.05, 0.5, blanket, 0, 0.56, d / 2 + 0.05 - 0.25, {swell: 0.3, seed: 2});
  }
  const pw = w > 1.2 ? (w - 0.24) / 2 : w - 0.2;
  for (const sx of w > 1.2 ? [-1, 1] : [0])
    sewn(g, 'pillow', pw, 0.17, 0.44, linen, sx * (pw / 2 + 0.04), 0.5, -d / 2 + 0.33, {
      lean: 0.2,
      seed: sx + 4,
    });
  if (style === 'hotel' || style === 'modern') {
    if (style === 'hotel')
      for (const side of w > 1.2 ? [-1, 1] : [0])
        sewn(g, 'pillow', pw, 0.32, 0.17, linen, side * (pw / 2 + 0.03), 0.54, -d / 2 + 0.52, {
          upright: true,
          lean: 0.26,
        });
    sewn(
      g,
      'pillow',
      Math.min(w * 0.62, 0.85),
      0.2,
      0.16,
      blanket,
      0,
      0.56,
      -d / 2 + (style === 'hotel' ? 0.7 : 0.51),
      {upright: true},
    );
    return;
  }
  if (style === 'kids') {
    const toy = mat(0xc78b56, 0.93);
    for (const [x, y, r] of [
      [0, 0.678, 0.13],
      [0, 0.85, 0.106],
      [-0.085, 0.92, 0.048],
      [0.085, 0.92, 0.048],
      [-0.11, 0.62, 0.057],
      [0.11, 0.62, 0.057],
    ]) {
      const bear = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), toy);
      bear.position.set(x, y, -d / 2 + 0.64);
      g.add(bear);
    }
    for (const side of [-1, 1])
      cyl(g, 0.012, 0.01, mat(0x342720), side * 0.04, 0.87, -d / 2 + 0.738, {axis: 'z'});
    cyl(g, 0.024, 0.018, mat(0x553527), 0, 0.83, -d / 2 + 0.746, {axis: 'z'});
    return;
  }
  // a cushion in front of the pillows, propped up
  if (w > 1.2)
    sewn(g, 'square', 0.46, 0.44, 0.15, blanket, 0, 0.57, -d / 2 + 0.62, {
      upright: true,
      lean: 0.35,
      seed: 9,
    });
}
// ---------- tables and chairs in the styles ----------
// Dining tables: 'trestle' (Scandinavian: a solid top on two A-shaped trestles and a stretcher), 'steel' (loft: a thick
// slab on two black steel sled frames), 'pedestal' (minimal: a stone racetrack top on fluted stone columns), 'turned'
// (neoclassic: a moulded top over an apron on turned legs). A round table's 'drum': a stone top on one fluted column.
// Coffee tables: 'block' (a stone monolith), 'drum' (a fluted stone drum), 'steel' (a slab and a shelf in a steel frame).
// Chairs: 'upholstered' (seat and back padded, on tapered legs with brass caps), 'cord' (an oak frame, a curved top rail
// and a seat woven of paper cord), 'steel' (a black steel frame with a moulded wooden seat and back). The wood is the
// item's colour; a stone part is the item's stone (its tex) or travertine.
let blackSteelMaterial: THREE.MeshPhysicalMaterial | null = null;
/** Black powder-coated steel. */
function blackSteel(): THREE.MeshPhysicalMaterial {
  blackSteelMaterial ??= new THREE.MeshPhysicalMaterial({color: 0x1f1f20, metalness: 0.55, roughness: 0.5});
  return blackSteelMaterial;
}
let brassMaterial: THREE.MeshPhysicalMaterial | null = null;
/** Brushed brass, as a leg's cap or a lamp's arm. */
function brass(): THREE.MeshPhysicalMaterial {
  brassMaterial ??= new THREE.MeshPhysicalMaterial({color: 0xc39a5c, metalness: 1, roughness: 0.3});
  return brassMaterial;
}
/**
 * The item's stone: its tex when that is a stone, else `fallback`. A wood's colour (a table's oak, its default) says nothing of
 * a stone, which keeps its own colours; any other colour tints it (white, graphite, one of the owner's own).
 */
function stoneOf(item: GenItem, fallback: string): THREE.Material {
  const key = isSurface(item.tex) && SURFACES[item.tex].kind === 'stone' ? item.tex : fallback;
  const tint = Object.hasOwn(COLOUR_SURFACES, item.color) ? null : hexOf(item.color);
  if (realMaterials()) return surfaceMaterial(key, tint);
  return mat(tint ?? 0xd8cdbb, 0.4);
}
/** A slab `thickness` thick, its plan a rectangle w × d with corners rounded by `corner`, its bottom at y 0, edges eased. */
function roundedSlab(w: number, d: number, thickness: number, corner: number): THREE.BufferGeometry {
  const ease = Math.min(0.008, thickness / 4);
  const outline = roundedOutline(w / 2 - ease, d / 2 - ease, corner);
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: thickness - 2 * ease,
    bevelEnabled: true,
    bevelThickness: ease,
    bevelSize: ease,
    bevelSegments: 3,
    curveSegments: 16,
  });
  // the shape lies in x–y and is pushed along z: turned to lie flat, its bottom at 0
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, ease, 0);
  geometry.computeVertexNormals();
  return geometry;
}
/** A slab added to g: roundedSlab's, its bottom at (x, y, z). */
function roundSlab(
  g: THREE.Object3D,
  m: THREE.Material,
  w: number,
  d: number,
  thickness: number,
  corner: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(roundedSlab(w, d, thickness, corner), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
/** A fluted column `radius` round and `height` tall, standing on y 0: `flutes` round grooves down it, `depth` deep. */
function flutedColumn(radius: number, height: number, flutes: number, depth: number): THREE.BufferGeometry {
  const perFlute = 12;
  const geometry = new THREE.CylinderGeometry(radius, radius, height, flutes * perFlute, 1);
  const positions = geometry.attributes.position;
  const fillet = 0.12;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-6) continue;
    const angle = Math.atan2(z, x);
    const phase = ((((angle / (Math.PI * 2)) * flutes) % 1) + 1) % 1;
    // a round groove between two narrow fillets
    const across = (phase - 0.5) / (0.5 - fillet);
    const groove = Math.abs(across) < 1 ? depth * Math.sqrt(1 - across * across) : 0;
    const k = (radius - groove) / r;
    positions.setX(i, x * k);
    positions.setZ(i, z * k);
  }
  geometry.translate(0, height / 2, 0);
  geometry.computeVertexNormals();
  return geometry;
}
/** A fluted column added to g, standing at (x, y, z). */
function fluted(
  g: THREE.Object3D,
  m: THREE.Material,
  radius: number,
  height: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const flutes = Math.max(12, Math.round((Math.PI * 2 * radius) / 0.045));
  const mesh = new THREE.Mesh(flutedColumn(radius, height, flutes, Math.min(0.012, radius * 0.06)), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
/** A turned leg, `height` tall and `radius` at its widest: a square block on top, a collar, a tapering shaft, a spinning-top foot. */
function turnedLeg(
  g: THREE.Object3D,
  m: THREE.Material,
  height: number,
  radius: number,
  x: number,
  z: number,
): void {
  const block = 0.12;
  // [fraction of the radius, fraction of the height], from the floor up to the block
  const profile: [number, number][] = [
    [0.38, 0],
    [0.6, 0.025],
    [0.74, 0.055],
    [0.6, 0.09],
    [0.5, 0.11],
    [0.56, 0.13],
    [0.8, 0.8],
    [0.94, 0.82],
    [1, 0.845],
    [0.88, 0.865],
    [0.9, 1 - block],
  ];
  const points = profile.map(([r, t]) => new THREE.Vector2(r * radius, t * height));
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(points, 24), m);
  mesh.position.set(x, 0, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  part(g, radius * 1.9, height * block, radius * 1.9, m, x, height * (1 - block), z, 0.004);
}
/** A leg from (x0, 0, z0) on the floor to (x1, top, z1), `size` square. */
function leaningLeg(
  g: THREE.Object3D,
  m: THREE.Material,
  size: number,
  top: number,
  from: Flat,
  to: Flat,
): void {
  const run = new THREE.Vector3(to[0] - from[0], top, to[1] - from[1]);
  const length = run.length();
  const leg = new THREE.Mesh(new RoundedBoxGeometry(size, length, size, 2, Math.min(0.006, size / 3)), m);
  leg.position.set((from[0] + to[0]) / 2, top / 2, (from[1] + to[1]) / 2);
  leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), run.normalize());
  leg.castShadow = leg.receiveShadow = true;
  g.add(leg);
}
/** A dining table in one of the styles; false when its variant is none of them (drawn the old way). */
function styledDiningTable(g: THREE.Object3D, item: GenItem): boolean {
  const {w, d, h, v} = item;
  if (v === 'live') {
    liveEdgeTable(g, item);
    return true;
  }
  if (v === 'racetrack') {
    racetrackTable(g, item);
    return true;
  }
  const wood = mat(hexOf(item.color), 0.55);
  if (v === 'trestle') {
    const top = 0.045;
    part(g, w, top, d, wood, 0, h - top, 0, 0.01);
    const endX = w / 2 - Math.min(0.28, w * 0.17);
    for (const side of [-1, 1]) {
      const x = side * endX;
      part(g, 0.06, 0.05, d - 0.14, wood, x, h - top - 0.05, 0, 0.008);
      part(g, 0.07, 0.05, d - 0.08, wood, x, 0, 0, 0.008);
      for (const edge of [-1, 1])
        leaningLeg(g, wood, 0.055, h - top - 0.05, [x, edge * (d / 2 - 0.12)], [x, edge * (d / 2 - 0.26)]);
    }
    part(g, 2 * endX, 0.05, 0.05, wood, 0, 0.24, 0, 0.008);
    return true;
  }
  if (v === 'steel') {
    const top = 0.06;
    part(g, w, top, d, wood, 0, h - top, 0, 0.006);
    const steel = blackSteel();
    const bar = 0.05;
    const frameX = w / 2 - Math.min(0.2, w * 0.12);
    for (const side of [-1, 1]) {
      const x = side * frameX;
      part(g, bar, bar, d - 0.12, steel, x, h - top - bar, 0, 0.003);
      part(g, bar, 0.025, d - 0.12, steel, x, 0, 0, 0.003);
      for (const edge of [-1, 1])
        part(g, bar, h - top - bar, bar, steel, x, 0, edge * (d / 2 - 0.06 - bar / 2), 0.003);
    }
    return true;
  }
  if (v === 'pedestal') {
    const stone = stoneOf(item, 'travertine');
    const top = 0.035;
    roundSlab(g, stone, w, d, top, d * 0.45, 0, h - top, 0);
    const columns = w >= 1.5 ? [-(w / 2 - Math.min(0.42, w * 0.24)), w / 2 - Math.min(0.42, w * 0.24)] : [0];
    const radius = Math.min(0.17, d * 0.22);
    for (const x of columns) fluted(g, stone, radius, h - top, x, 0, 0);
    return true;
  }
  if (v === 'turned') {
    const top = 0.03;
    part(g, w, top, d, wood, 0, h - top, 0, 0.012);
    part(g, w - 0.03, 0.02, d - 0.03, wood, 0, h - top - 0.02, 0, 0.008);
    const inset = 0.07;
    const legRadius = 0.035;
    const apron = 0.09;
    const apronBottom = h - top - 0.02 - apron;
    for (const edge of [-1, 1]) {
      part(g, w - 2 * inset, apron, 0.022, wood, 0, apronBottom, edge * (d / 2 - inset), 0.004);
      part(g, 0.022, apron, d - 2 * inset, wood, edge * (w / 2 - inset), apronBottom, 0, 0.004);
    }
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        turnedLeg(g, wood, h - top - 0.02, legRadius, x * (w / 2 - inset), z * (d / 2 - inset));
    return true;
  }
  return false;
}
/** A coffee table in one of the styles; false when its variant is none of them. */
function styledCoffeeTable(g: THREE.Object3D, item: GenItem): boolean {
  const {w, d, h, v} = item;
  if (v === 'nesting') {
    nestingTables(g, item);
    return true;
  }
  if (v === 'pebble') {
    pebbleTable(g, item);
    return true;
  }
  if (v === 'block') {
    const stone = stoneOf(item, 'travertine');
    const recess = 0.025;
    roundSlab(g, stone, w, d, h - recess, Math.min(w, d) * 0.18, 0, recess, 0);
    roundSlab(g, stone, w - 0.08, d - 0.08, recess + 0.002, Math.min(w, d) * 0.16, 0, 0, 0);
    return true;
  }
  if (v === 'drum') {
    const stone = stoneOf(item, 'travertine');
    const radius = Math.min(w, d) / 2;
    const column = fluted(g, stone, radius - 0.01, h - 0.03, 0, 0, 0);
    column.scale.set(1, 1, d / w);
    cyl(g, radius, 0.03, stone, 0, h - 0.03, 0, {seg: 64, sz: d / w});
    return true;
  }
  if (v === 'steel') {
    const wood = mat(hexOf(item.color), 0.55);
    const steel = blackSteel();
    const bar = 0.035;
    part(g, w, 0.05, d, wood, 0, h - 0.05, 0, 0.006);
    part(g, w - 0.08, 0.03, d - 0.08, wood, 0, 0.1, 0, 0.004);
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        part(g, bar, h - 0.05, bar, steel, x * (w / 2 - 0.03), 0, z * (d / 2 - 0.03), 0.003);
    for (const edge of [-1, 1]) {
      part(g, w - 0.06, bar, bar, steel, 0, h - 0.05 - bar, edge * (d / 2 - 0.03), 0.003);
      part(g, bar, bar, d - 0.06, steel, edge * (w / 2 - 0.03), h - 0.05 - bar, 0, 0.003);
    }
    return true;
  }
  return false;
}
// Coffee tables, more styles: 'nesting' — two round tables, the smaller one lower and tucked under the other's edge, their
// tops shallow trays of the item's wood on slim brass legs; 'pebble' — a thick top of a soft, a little uneven outline with
// well-rounded edges on a pedestal of the same outline, all of the item's wood, or of its stone when its finish is a stone.
const NESTING = {smaller: 0.8, lower: 0.82, tray: 0.032, floor: 0.016, lip: 0.012, leg: 0.0095, legsIn: 0.78};
/** The 'nesting' coffee tables. */
function nestingTables(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const big = Math.min(d / 2, w * 0.34);
  const small = Math.min(big * NESTING.smaller, d / 2);
  const bigMiddle = new THREE.Vector2(-w / 2 + big, -d / 2 + big);
  const smallMiddle = new THREE.Vector2(w / 2 - small, d / 2 - small);
  // the way from the big table to the small one, round the plan: no leg of either stands in it
  const towards = Math.atan2(smallMiddle.y - bigMiddle.y, smallMiddle.x - bigMiddle.x);
  const table = (middle: THREE.Vector2, radius: number, height: number, legsFrom: number): void => {
    const top = new THREE.Mesh(trayTop(radius), wood);
    top.position.set(middle.x, height - NESTING.tray, middle.y);
    top.castShadow = top.receiveShadow = true;
    g.add(top);
    for (let i = 0; i < 3; i++) {
      const angle = legsFrom + (i * Math.PI * 2) / 3;
      const x = middle.x + Math.cos(angle) * radius * NESTING.legsIn;
      const z = middle.y + Math.sin(angle) * radius * NESTING.legsIn;
      cyl(g, NESTING.leg, height - NESTING.tray, brass(), x, 0, z, {seg: 14});
      cyl(g, NESTING.leg * 1.5, 0.012, brass(), x, 0, z, {rb: NESTING.leg * 1.2, seg: 14});
    }
  };
  table(bigMiddle, big, h, towards + Math.PI / 3);
  table(smallMiddle, small, h * NESTING.lower, towards + Math.PI);
}
/** A round tray `radius` across, NESTING.tray tall on y 0: a floor and a lip round it, its edges eased. */
function trayTop(radius: number): THREE.BufferGeometry {
  const {tray, floor, lip} = NESTING;
  const ease = 0.004;
  // the section from the middle of its underside out, up the outside, over the lip, down its inside and in across the floor
  const profile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(radius - ease * 2, 0),
    new THREE.Vector2(radius, ease * 2),
    new THREE.Vector2(radius, tray - ease),
    new THREE.Vector2(radius - ease, tray),
    new THREE.Vector2(radius - lip + ease, tray),
    new THREE.Vector2(radius - lip, tray - ease),
    new THREE.Vector2(radius - lip, floor + ease),
    new THREE.Vector2(radius - lip - ease, floor),
    new THREE.Vector2(0, floor),
  ];
  return new THREE.LatheGeometry(profile, 72);
}
const PEBBLE = {top: 0.05, topEase: 0.018, base: 0.6, baseEase: 0.01, square: 2.6, points: 120};
/** A pebble's outline filling half sizes a × b round the middle: a soft superellipse whose radius wanders a little. */
function pebbleOutline(a: number, b: number): THREE.Vector2[] {
  const power = 2 / PEBBLE.square;
  const raw = Array.from({length: PEBBLE.points}, (_, i) => {
    const angle = (i / PEBBLE.points) * Math.PI * 2;
    const wander =
      1 +
      0.08 * Math.sin(2 * angle + 0.9) +
      0.06 * Math.sin(3 * angle + 2.3) +
      0.025 * Math.sin(5 * angle + 0.4);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return new THREE.Vector2(
      Math.sign(cos) * Math.abs(cos) ** power * wander,
      Math.sign(sin) * Math.abs(sin) ** power * wander,
    );
  });
  const box = new THREE.Box2().setFromPoints(raw);
  const middle = box.getCenter(new THREE.Vector2());
  const size = box.getSize(new THREE.Vector2());
  return raw.map(
    point =>
      new THREE.Vector2(((point.x - middle.x) / size.x) * 2 * a, ((point.y - middle.y) / size.y) * 2 * b),
  );
}
/** A slab of a pebble's outline filling w × d, `thickness` thick on y 0, its edges rounded by `ease`. */
function pebbleSlab(w: number, d: number, thickness: number, ease: number): THREE.BufferGeometry {
  const outline = new THREE.Shape(pebbleOutline(w / 2 - ease, d / 2 - ease));
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: thickness - 2 * ease,
    bevelEnabled: true,
    bevelThickness: ease,
    bevelSize: ease,
    bevelSegments: 6,
    curveSegments: 4,
  });
  // the outline lies in x–y and is pushed along z: turned to lie flat (its y the plan's z, towards the front), bottom on 0
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, thickness - ease, 0);
  geometry.computeVertexNormals();
  return geometry;
}
/** The 'pebble' coffee table. */
function pebbleTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const stone = isSurface(item.tex) && SURFACES[item.tex].kind === 'stone';
  const m = stone ? stoneOf(item, 'travertine') : woodIn(item.color);
  const top = new THREE.Mesh(pebbleSlab(w, d, PEBBLE.top, PEBBLE.topEase), m);
  top.position.y = h - PEBBLE.top;
  const base = new THREE.Mesh(
    pebbleSlab(w * PEBBLE.base, d * PEBBLE.base, h - PEBBLE.top + 0.002, PEBBLE.baseEase),
    m,
  );
  base.position.set(-w * 0.04, 0, d * 0.03);
  for (const mesh of [top, base]) {
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
}
// Dining tables, more styles. Round: 'tulip' (a thin stone top, white marble unless its finish is another stone, on one
// pedestal flaring from a slim stem into a wide flat foot, white, or the item's colour when that is a paint), 'tripod' (a
// wooden top, its underside chamfered to a thin edge, on three splayed tapering legs held by a ring under it). Rectangular:
// 'live' (a thick slab of the item's wood, its long sides left as the tree grew, on black steel frames), 'racetrack' (a top
// with round ends on a plinth of the same shape, a shadow gap between them, all the item's wood).
const TULIP = {top: 0.022, foot: 0.03, stem: 0.045, cup: 0.12, paint: 0xf1efea};
/** An oval disc w × d (a lathe scaled), `thickness` thick on y 0: its edge eased, its underside chamfered by `chamfer` in. */
function discTop(w: number, d: number, thickness: number, chamfer: number): THREE.BufferGeometry {
  const ease = 0.004;
  const across = Math.min(w, d);
  // the profile across as a share of the width (scaled to w and d after), up in metres
  const share = (metres: number): number => metres / across;
  const edge = Math.max(ease * 2, thickness * 0.4);
  const profile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.5 - share(chamfer), 0),
    new THREE.Vector2(0.5, thickness - edge),
    new THREE.Vector2(0.5, thickness - ease),
    new THREE.Vector2(0.5 - share(ease), thickness),
    new THREE.Vector2(0, thickness),
  ];
  const geometry = new THREE.LatheGeometry(profile, 72);
  geometry.scale(w, 1, d);
  geometry.computeVertexNormals();
  return geometry;
}
/** The 'tulip' round table. */
function tulipTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const stone = stoneOf(item, 'marbleWhite');
  const painted = item.color === 'oak' || item.color === 'walnut' ? TULIP.paint : hexOf(item.color);
  const paint = mat(painted, 0.32);
  const top = new THREE.Mesh(discTop(w, d, TULIP.top, 0.006), stone);
  top.position.y = h - TULIP.top;
  const pedestalHeight = h - TULIP.top;
  const foot = Math.min(0.3, Math.min(w, d) * 0.3);
  // the pedestal's outline from its foot up: a thin edge, a quick concave flare into the stem, a slow one into the cup
  const profile = [new THREE.Vector2(0, 0), new THREE.Vector2(foot, 0), new THREE.Vector2(foot, 0.008)];
  const steps = 40;
  for (let i = 1; i <= steps; i++) {
    const share = i / steps;
    const y = 0.008 + (pedestalHeight - 0.008) * share;
    const flare = (foot - TULIP.stem) * Math.exp(-share / 0.075);
    const cup = (TULIP.cup - TULIP.stem) * share ** 3;
    profile.push(new THREE.Vector2(TULIP.stem + flare + cup, y));
  }
  profile.push(new THREE.Vector2(0, pedestalHeight));
  const pedestal = new THREE.Mesh(new THREE.LatheGeometry(profile, 64), paint);
  for (const mesh of [top, pedestal]) {
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
}
/** The 'tripod' round table. */
function tripodTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const thickness = 0.032;
  const top = new THREE.Mesh(discTop(w, d, thickness, 0.03), wood);
  top.position.y = h - thickness;
  top.castShadow = top.receiveShadow = true;
  g.add(top);
  const across = Math.min(w, d);
  const ringRadius = across * 0.27;
  const ringHeight = 0.075;
  const ringTop = h - thickness;
  const ring = new THREE.Mesh(seatRim(ringRadius, ringHeight), wood);
  ring.scale.set(w / across, 1, d / across);
  ring.position.y = ringTop - ringHeight;
  ring.castShadow = ring.receiveShadow = true;
  g.add(ring);
  for (let i = 0; i < 3; i++) {
    const angle = Math.PI / 2 + (i * Math.PI * 2) / 3;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const inner = ringRadius - 0.02;
    const outer = across * 0.42;
    taperedLeg(
      g,
      wood,
      0.03,
      0.018,
      new THREE.Vector3(((cos * inner) / across) * w, ringTop - 0.01, ((sin * inner) / across) * d),
      new THREE.Vector3(((cos * outer) / across) * w, 0.004, ((sin * outer) / across) * d),
    );
  }
}
/** The 'live' dining table. */
function liveEdgeTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const thickness = 0.055;
  const top = new THREE.Mesh(liveEdgeSlab(w, d, thickness), wood);
  top.position.y = h - thickness;
  top.castShadow = top.receiveShadow = true;
  g.add(top);
  // a frame of flat steel bar at each end, set in under the slab
  const steel = blackSteel();
  const bar = 0.06;
  const flat = 0.022;
  const frameX = w / 2 - Math.min(0.22, w * 0.13);
  const frameDepth = d - 0.2;
  const frameHeight = h - thickness;
  for (const side of [-1, 1]) {
    const x = side * frameX;
    part(g, flat, bar, frameDepth, steel, x, frameHeight - bar, 0, 0.003);
    part(g, flat, bar * 0.6, frameDepth, steel, x, 0, 0, 0.003);
    for (const edge of [-1, 1])
      part(g, flat, frameHeight, bar, steel, x, 0, edge * (frameDepth / 2 - bar / 2), 0.003);
  }
}
/** A slab w × d, `thickness` thick on y 0: its ends sawn straight, its long sides wandering in as a tree's edge does. */
function liveEdgeSlab(w: number, d: number, thickness: number): THREE.BufferGeometry {
  const steps = 64;
  const edge = (x: number, seed: number): number => {
    const share = x / w + 0.5;
    const wander =
      0.5 +
      0.28 * Math.sin(share * 4.3 + seed) +
      0.14 * Math.sin(share * 9.7 + seed * 2.3) +
      0.08 * Math.sin(share * 21.1 + seed * 1.7);
    // within 0 and 1 of the edge's play, so the slab stays within its depth
    return THREE.MathUtils.clamp(wander, 0, 1) * Math.min(0.09, d * 0.1);
  };
  const outline = new THREE.Shape();
  const ease = 0.004;
  for (let i = 0; i <= steps; i++) {
    const x = -w / 2 + ease + ((w - 2 * ease) * i) / steps;
    const z = d / 2 - ease - edge(x, 0.7);
    if (i === 0) outline.moveTo(x, z);
    else outline.lineTo(x, z);
  }
  for (let i = steps; i >= 0; i--) {
    const x = -w / 2 + ease + ((w - 2 * ease) * i) / steps;
    outline.lineTo(x, -d / 2 + ease + edge(x, 2.9));
  }
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: thickness - 2 * ease,
    bevelEnabled: true,
    bevelThickness: ease,
    bevelSize: ease,
    bevelSegments: 2,
  });
  // the outline lies in x–y and is pushed along z: turned to lie flat, its y the plan's z, its bottom on 0
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, thickness - ease, 0);
  geometry.computeVertexNormals();
  return geometry;
}
/** The 'racetrack' dining table. */
function racetrackTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const thickness = 0.04;
  roundSlab(g, wood, w, d, thickness, d / 2 - 0.001, 0, h - thickness, 0);
  const gap = 0.018;
  const plinthW = Math.max(0.4, w * 0.44);
  const plinthD = Math.max(0.28, d * 0.34);
  roundSlab(
    g,
    mat(0x1b1a19, 0.7),
    plinthW - 0.04,
    plinthD - 0.04,
    gap,
    plinthD / 2 - 0.021,
    0,
    h - thickness - gap,
    0,
  );
  const plinth = new THREE.Mesh(reededStadium(plinthW / 2, plinthD / 2, h - thickness - gap), wood);
  plinth.castShadow = plinth.receiveShadow = true;
  g.add(plinth);
}
const REEDS = {pitch: 0.032, depth: 0.007, perReed: 12};
/**
 * A column standing on y 0, `height` tall, its plan a stadium (half sizes halfW × halfD, its ends round): reeds run up all
 * round it, round grooves REEDS.pitch apart between narrow flat fillets.
 */
function reededStadium(halfW: number, halfD: number, height: number): THREE.BufferGeometry {
  const radius = halfD;
  const straight = 2 * (halfW - radius);
  const perimeter = 2 * straight + 2 * Math.PI * radius;
  // a whole number of reeds round it
  const reeds = Math.max(8, Math.round(perimeter / REEDS.pitch));
  const count = reeds * REEDS.perReed;
  const outline = new THREE.Shape();
  for (let i = 0; i < count; i++) {
    const along = (i / count) * perimeter;
    // the point on the stadium `along` the way round, and its outward normal: the front side, the right end, the back, the left
    let point: [number, number];
    let normal: [number, number];
    if (along < straight) {
      point = [-straight / 2 + along, radius];
      normal = [0, 1];
    } else if (along < straight + Math.PI * radius) {
      const angle = Math.PI / 2 - (along - straight) / radius;
      point = [straight / 2 + radius * Math.cos(angle), radius * Math.sin(angle)];
      normal = [Math.cos(angle), Math.sin(angle)];
    } else if (along < 2 * straight + Math.PI * radius) {
      point = [straight / 2 - (along - straight - Math.PI * radius), -radius];
      normal = [0, -1];
    } else {
      const angle = -Math.PI / 2 - (along - 2 * straight - Math.PI * radius) / radius;
      point = [-straight / 2 + radius * Math.cos(angle), radius * Math.sin(angle)];
      normal = [Math.cos(angle), Math.sin(angle)];
    }
    const phase = (i % REEDS.perReed) / REEDS.perReed;
    const across = (phase - 0.5) / 0.42;
    const groove = Math.abs(across) < 1 ? REEDS.depth * Math.sqrt(1 - across * across) : 0;
    const x = point[0] - normal[0] * groove;
    const y = point[1] - normal[1] * groove;
    if (i === 0) outline.moveTo(x, y);
    else outline.lineTo(x, y);
  }
  const extruded = new THREE.ExtrudeGeometry(outline, {depth: height, bevelEnabled: false});
  // standing: the outline's plane turned flat, pushed up from the floor
  extruded.rotateX(-Math.PI / 2);
  extruded.deleteAttribute('normal');
  extruded.deleteAttribute('uv');
  const geometry = mergeVertices(extruded, 1e-6);
  extruded.dispose();
  geometry.computeVertexNormals();
  return geometry;
}
/** A round table in one of the newer styles; false when its variant is none of them. */
function styledRoundTable(g: THREE.Object3D, item: GenItem): boolean {
  if (item.v === 'tulip') tulipTable(g, item);
  else if (item.v === 'tripod') tripodTable(g, item);
  else return false;
  return true;
}
// Side tables, more styles (all round on the plan): 'drum' (a fluted column of stone, travertine unless its finish is another
// stone or its colour tints it, under a top of the same), 'pedestal' (a round top on a slim column and a round foot, all the
// item's wood or paint), 'tray' (a tray of the item's wood lifting off three crossed brass legs).
/** A side table in one of the newer styles; false when its variant is none of them. */
function styledSideTable(g: THREE.Object3D, item: GenItem): boolean {
  const {w, d, h, v} = item;
  const across = Math.min(w, d);
  if (v === 'drum') {
    const stone = stoneOf(item, 'travertine');
    const column = fluted(g, stone, across / 2 - 0.012, h - 0.028, 0, 0, 0);
    column.scale.set(w / across, 1, d / across);
    const top = new THREE.Mesh(discTop(w, d, 0.028, 0.004), stone);
    top.position.y = h - 0.028;
    top.castShadow = top.receiveShadow = true;
    g.add(top);
    return true;
  }
  if (v === 'pedestal') {
    const wood = woodIn(item.color);
    const thickness = 0.024;
    const top = new THREE.Mesh(discTop(w, d, thickness, 0.012), wood);
    top.position.y = h - thickness;
    const foot = new THREE.Mesh(discTop(w * 0.62, d * 0.62, 0.026, 0.003), wood);
    for (const mesh of [top, foot]) {
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    }
    cyl(g, 0.032, h - thickness - 0.026, wood, 0, 0.026, 0, {rb: 0.04, seg: 28});
    return true;
  }
  if (v === 'tray') {
    const wood = woodIn(item.color);
    const tray = new THREE.Mesh(trayTop(across / 2), wood);
    tray.scale.set(w / across, 1, d / across);
    tray.position.y = h - NESTING.tray;
    tray.castShadow = tray.receiveShadow = true;
    g.add(tray);
    // three legs crossing under the tray's middle, each from its rim on one side to the floor on the other
    const height = h - NESTING.tray;
    for (let i = 0; i < 3; i++) {
      const angle = Math.PI / 2 + (i * Math.PI * 2) / 3;
      const top: Vec3 = [Math.cos(angle) * w * 0.3, height, Math.sin(angle) * d * 0.3];
      const foot: Vec3 = [-Math.cos(angle) * w * 0.42, 0.004, -Math.sin(angle) * d * 0.42];
      rod(g, foot, top, 0.0085, brass(), 14);
    }
    // where they cross, a collar holds them
    const crossing = (0.42 / (0.42 + 0.3)) * height;
    cyl(g, 0.019, 0.03, brass(), 0, crossing - 0.015, 0, {seg: 20});
    return true;
  }
  return false;
}
// Poufs: 'box' (the first: an upholstered block, a soft top cushion over a piped seam, on a dark plinth set back in its
// shadow), 'round' (a drum, its top edge piped and a little domed), 'knit' (a round pouf of chunky knit: cables of stitches
// running up it, its top gathered to the middle), 'tufted' (Chesterfield: a buttoned top in leather over plain sides, on
// walnut bun feet). The fabric is the item's colour and its finish when that is a fabric (a leather for the tufted one).
const POUF = {plinth: 0.035, piping: 0.006};
/** A piping cord round a rounded rectangle's edge at height y (half sizes, corner), as a seam's. */
function pipingRound(
  g: THREE.Object3D,
  m: THREE.Material,
  halfW: number,
  halfD: number,
  corner: number,
  y: number,
): void {
  const outline = roundedOutline(halfW, halfD, corner);
  const points = outline.getSpacedPoints(160).map(point => new THREE.Vector3(point.x, y, point.y));
  const path = new THREE.CatmullRomCurve3(points, true);
  const cord = new THREE.Mesh(new THREE.TubeGeometry(path, 240, POUF.piping, 8, true), m);
  cord.castShadow = cord.receiveShadow = true;
  g.add(cord);
}
/** The 'box' pouf: its look as the first. */
function boxPouf(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const cloth = upholsteryOf(item, 'linen');
  const {plinth} = POUF;
  part(g, w - 0.08, plinth, d - 0.08, mat(0x1d1b19, 0.7), 0, 0, 0, 0.004);
  const cushion = Math.min(0.11, h * 0.28);
  const body = h - plinth - cushion + 0.02;
  part(g, w, body, d, cloth, 0, plinth, 0, 0.03);
  puffy(g, w - 0.01, cushion, d - 0.01, cloth, 0, plinth + body - 0.02, 0, {r: 0.04, swell: 0.18, seed: 3});
  pipingRound(g, cloth, w / 2 - POUF.piping, d / 2 - POUF.piping, 0.03, plinth + body - 0.012);
}
/** The 'round' pouf: a drum. */
function roundPouf(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const cloth = upholsteryOf(item, 'linen');
  const across = Math.min(w, d);
  const edge = Math.min(0.045, h / 4);
  const share = edge / across;
  // its outline from the middle of its foot out, up its side and in over its domed top, as a share of its width
  const profile = [new THREE.Vector2(0, 0), new THREE.Vector2(0.5 - share, 0)];
  for (let i = 0; i <= 6; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 12;
    profile.push(new THREE.Vector2(0.5 - share + share * Math.cos(angle), edge + edge * Math.sin(angle)));
  }
  // its top edge rounds over below the dome, which rises to its full height in the middle
  const dome = 0.01;
  for (let i = 0; i <= 8; i++) {
    const angle = (i * Math.PI) / 16;
    profile.push(
      new THREE.Vector2(0.5 - share + share * Math.cos(angle), h - dome - edge + edge * Math.sin(angle)),
    );
  }
  profile.push(new THREE.Vector2(0.25, h - dome * 0.25), new THREE.Vector2(0, h));
  const drum = new THREE.Mesh(new THREE.LatheGeometry(profile, 64), cloth);
  drum.scale.set(w, 1, d);
  drum.castShadow = drum.receiveShadow = true;
  g.add(drum);
  for (const y of [h - dome - edge * 0.55, edge * 0.55]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(across / 2 - 0.002, POUF.piping, 8, 96), cloth);
    ring.rotation.x = Math.PI / 2;
    ring.scale.set(w / across, d / across, 1);
    ring.position.y = y;
    ring.castShadow = ring.receiveShadow = true;
    g.add(ring);
  }
}
const KNIT = {columns: 15, rows: 8, stitch: 0.016, lean: 0.35, side: 0.84};
/** How far a chunky knit stands out at a place: `across` round the pouf in columns, `up` its height in rows. */
function knitRelief(across: number, up: number): number {
  const within = across - Math.floor(across);
  // each column is a V of two strands, their stitches leaning in towards its middle
  const left = within < 0.5;
  const offset = (within - (left ? 0.25 : 0.75)) / 0.25;
  const lobe = Math.sqrt(Math.max(0, 1 - offset * offset));
  const row = up + (left ? offset : -offset) * KNIT.lean;
  const stitch = Math.sqrt(Math.abs(Math.sin(Math.PI * row)));
  return lobe * (0.45 + 0.55 * stitch);
}
/** The 'knit' pouf: a round body of chunky knit, its stitches running up the side and on over the top to its middle. */
function knitPouf(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const cloth = upholsteryOf(item, 'woven');
  const across = Math.min(w, d);
  const radius = across / 2 - KNIT.stitch;
  const around = KNIT.columns * 16;
  const up = 80;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= up; j++) {
    const share = j / up;
    // up the side from the foot (round under, as a filled pouf sits), then in over the top to its middle
    const onSide = share < KNIT.side;
    const side = Math.min(1, share / KNIT.side);
    const top = onSide ? 0 : (share - KNIT.side) / (1 - KNIT.side);
    const sideTop = h * 0.8;
    const y = onSide
      ? sideTop * (1 - Math.cos((side * Math.PI) / 2) ** 3)
      : sideTop + (h - KNIT.stitch * 0.5 - sideTop) * Math.sin((top * Math.PI) / 2);
    const bulge = onSide
      ? Math.sin(0.75 + side * (Math.PI / 2 - 0.75)) ** 0.5
      : Math.cos((top * Math.PI) / 2);
    for (let i = 0; i <= around; i++) {
      const angle = (i / around) * Math.PI * 2;
      const relief = knitRelief((i / around) * KNIT.columns, (share * KNIT.rows) / KNIT.side);
      const r = Math.max(0.005, radius * bulge + KNIT.stitch * relief * (1 - top * 0.7));
      positions.push(((Math.sin(angle) * r) / across) * w, y, ((Math.cos(angle) * r) / across) * d);
    }
  }
  for (let j = 0; j < up; j++)
    for (let i = 0; i < around; i++) {
      const a = j * (around + 1) + i;
      const b = a + around + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const body = new THREE.Mesh(geometry, cloth);
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  // the stitches gathered in the middle of the top
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 10), cloth);
  knot.scale.set(1, 0.5, 1);
  knot.position.y = h - KNIT.stitch * 0.5;
  g.add(knot);
}
/** The 'tufted' pouf. */
function tuftedPouf(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const M = chesterfieldMats(item.color, item.tex);
  const feet = 0.07;
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 18, 12), M.wood);
      foot.scale.set(1, 0.9, 1);
      foot.position.set(x * (w / 2 - 0.06), 0.035, z * (d / 2 - 0.06));
      foot.castShadow = true;
      g.add(foot);
    }
  // the sides up to the top's seam, the buttoned top laid flat over them: its puffs reach the full height
  const seam = h - 0.035;
  part(g, w, seam - feet, d, M.leather, 0, feet, 0, 0.02);
  tufted(g, M, w - 0.03, d - 0.03, 0, h - 0.032, 0, 0, Math.PI / 2, 5);
  for (const y of [feet + 0.012, seam - 0.004])
    pipingRound(g, M.leather, w / 2 - POUF.piping, d / 2 - POUF.piping, 0.02, y);
}
const POUFS = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['box', boxPouf],
  ['round', roundPouf],
  ['knit', knitPouf],
  ['tufted', tuftedPouf],
]);
// ---------- console tables and benches in the styles ----------
// Console tables: 'shelf' (the first: a top on four legs over a shelf, as before), 'arch' (modern: one solid body, its front
// an arcade of round arches rising from the floor, in the item's wood or paint), 'marble' (neoclassic: a white marble top
// over an apron with a drawer and a brass knob, fluted tapering legs on brass sabots), 'steel' (loft: a top of two thick
// planks and a shelf low down on black steel end frames). Benches: 'wood' (the first: a plank on two solid ends, see
// plankBench), 'slatted' (Scandinavian: oak slats on splayed legs held by
// a stretcher), 'storage' (a hall bench: a padded seat over an open case of cubbies, woven baskets in its lower row), 'cane'
// (Japandi: a cane seat in an oak frame on square legs with low stretchers). The wood is the item's colour.
/** The 'arch' console table. */
function archConsole(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const top = 0.035;
  const body = h - top;
  const arches = w >= 1.25 ? 3 : 2;
  const post = Math.min(0.1, w * 0.085);
  const span = (w - post * (arches + 1)) / arches;
  // the arches spring where their crowns come a hand below the top
  const spring = Math.max(0.05, body - 0.09 - span / 2);
  const ease = 0.004;
  const outline = new THREE.Shape();
  outline.moveTo(-w / 2 + ease, 0);
  for (let i = 0; i < arches; i++) {
    const left = -w / 2 + post * (i + 1) + span * i;
    outline.lineTo(left, 0);
    outline.lineTo(left, spring);
    outline.absarc(left + span / 2, spring, span / 2, Math.PI, 0, true);
    outline.lineTo(left + span, 0);
  }
  outline.lineTo(w / 2 - ease, 0);
  outline.lineTo(w / 2 - ease, body - 2 * ease);
  outline.lineTo(-w / 2 + ease, body - 2 * ease);
  outline.lineTo(-w / 2 + ease, 0);
  const depth = d - 0.03;
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: depth - 2 * ease,
    bevelEnabled: true,
    bevelThickness: ease,
    bevelSize: ease,
    bevelSegments: 2,
    curveSegments: 32,
  });
  // the bevel swells the outline by `ease` all round: lift it so its foot stands on the floor
  geometry.translate(0, ease, -depth / 2 + ease);
  const mesh = new THREE.Mesh(geometry, wood);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  roundSlab(g, wood, w, d, top, 0.012, 0, body, 0);
}
/** The 'marble' console table. */
function marbleConsole(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const stone = stoneOf(item, 'marbleWhite');
  const top = 0.03;
  const legTop = h - top;
  const apron = 0.1;
  const inset = 0.035;
  roundSlab(g, stone, w, d, top, 0.012, 0, legTop, 0);
  part(g, w - 2 * inset + 0.012, apron, d - 2 * inset + 0.012, wood, 0, legTop - apron, 0, 0.004);
  // a drawer in the apron's middle, raised a little, with a brass knob
  const front = d / 2 - inset + 0.006;
  part(g, Math.min(0.5, w * 0.42), apron - 0.03, 0.012, wood, 0, legTop - apron + 0.015, front, 0.003);
  cyl(g, 0.011, 0.02, brass(), 0, legTop - apron / 2, front + 0.014, {axis: 'z', seg: 16});
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      flutedLeg(g, wood, legTop - apron, 0.024, 0.014, x * (w / 2 - inset), z * (d / 2 - inset));
}
/** The 'steel' console table. */
function steelConsole(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const steel = blackSteel();
  const top = 0.045;
  const seam = 0.003;
  for (const side of [-1, 1])
    part(g, w, top, d / 2 - seam / 2, wood, 0, h - top, side * (d / 4 + seam / 4), 0.006);
  const frameX = w / 2 - 0.05;
  const bar = 0.03;
  part(g, 2 * frameX - bar, 0.03, d - 0.07, wood, 0, 0.13, 0, 0.004);
  for (const side of [-1, 1]) {
    const x = side * frameX;
    for (const edge of [-1, 1]) part(g, bar, h - top, bar, steel, x, 0, edge * (d / 2 - 0.035), 0.003);
    for (const y of [h - top - bar, 0.13 - bar]) part(g, bar, bar, d - 0.07 + bar, steel, x, y, 0, 0.003);
  }
  part(g, 2 * frameX, bar * 0.6, bar * 0.6, steel, 0, h - top - bar, -(d / 2 - 0.035), 0.002);
}
const MORE_CONSOLES = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['arch', archConsole],
  ['marble', marbleConsole],
  ['steel', steelConsole],
]);
/** The 'slatted' bench. */
function slattedBench(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const thickness = 0.028;
  const slats = Math.max(4, Math.round(d / 0.07));
  const gap = 0.009;
  const slat = (d - gap * (slats - 1)) / slats;
  for (let i = 0; i < slats; i++)
    part(g, w, thickness, slat, wood, 0, h - thickness, -d / 2 + slat / 2 + i * (slat + gap), 0.006);
  const inset = Math.min(0.16, w * 0.13);
  const railTop = h - thickness;
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - inset);
    part(g, 0.05, 0.035, d - 0.03, wood, x, railTop - 0.035, 0, 0.005);
    for (const edge of [-1, 1])
      taperedLeg(
        g,
        wood,
        0.022,
        0.016,
        new THREE.Vector3(x, railTop - 0.03, edge * (d / 2 - 0.07)),
        new THREE.Vector3(x + side * 0.045, 0.003, edge * (d / 2 - 0.035)),
      );
  }
  // the stretcher between the two ends, through the legs' middles
  const stretcherY = 0.16;
  const along = (stretcherY - 0.003) / (railTop - 0.03 - 0.003);
  const stretcherX = w / 2 - inset + 0.045 * (1 - along);
  rod(g, [-stretcherX, stretcherY, 0], [stretcherX, stretcherY, 0], 0.014, wood, 14);
  for (const side of [-1, 1]) {
    const z = d / 2 - 0.035 - 0.035 * along;
    rod(g, [side * stretcherX, stretcherY, -z], [side * stretcherX, stretcherY, z], 0.012, wood, 12);
  }
}
/** A woven basket w × h × d standing at (x, y, z): narrower at its foot, a rim round its top. */
function seagrassBasket(
  g: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): void {
  const colour = 0xb79d6c;
  const weave = realMaterials() ? surfaceMaterial('woven', colour) : mat(colour, 0.95);
  box(g, frustum(w * 0.92, h - 0.02, d * 0.92, w, d, 0), weave, x, y, z);
  part(g, w + 0.006, 0.02, d + 0.006, weave, x, y + h - 0.02, z, 0.008);
}
/** The 'storage' bench. */
function storageBench(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const board = 0.018;
  const plinth = 0.03;
  const cushion = 0.075;
  const caseTop = h - cushion;
  part(g, w - 0.04, plinth, d - 0.04, mat(0x1d1b19, 0.7), 0, 0, 0, 0.003);
  // the case: its sides, top, bottom, back, a shelf across its middle and dividers into cubbies
  for (const side of [-1, 1])
    part(g, board, caseTop - plinth, d, wood, side * (w / 2 - board / 2), plinth, 0, 0.003);
  part(g, w, board, d, wood, 0, caseTop - board, 0, 0.003);
  part(g, w - 2 * board, board, d - 0.01, wood, 0, plinth, 0.005, 0.002);
  part(g, w - 2 * board, caseTop - plinth - 2 * board, 0.008, wood, 0, plinth + board, -d / 2 + 0.004, 0.001);
  const inner = caseTop - plinth - 2 * board;
  const shelfY = plinth + board + inner / 2 - board / 2;
  part(g, w - 2 * board, board, d - 0.02, wood, 0, shelfY, 0.005, 0.002);
  const columns = Math.max(2, Math.round(w / 0.36));
  const column = (w - 2 * board - (columns - 1) * board) / columns;
  for (let i = 1; i < columns; i++) {
    const x = -w / 2 + board + i * column + (i - 0.5) * board;
    part(g, board, inner, d - 0.02, wood, x, plinth + board, 0.005, 0.002);
  }
  // baskets in the lower row
  const lowerHeight = shelfY - plinth - board;
  for (let i = 0; i < columns; i++) {
    const x = -w / 2 + board + column / 2 + i * (column + board);
    seagrassBasket(g, column - 0.03, lowerHeight - 0.02, d - 0.07, x, plinth + board, 0.01);
  }
  // the padded seat over the case
  const fabric = realMaterials() ? surfaceMaterial('linen', 0xd6cbb8) : mat(0xd6cbb8, 0.9);
  const seat =
    isSurface(item.tex) && SURFACES[item.tex].kind === 'fabric' ? upholsteryOf(item, 'linen') : fabric;
  puffy(g, w - 0.01, cushion, d - 0.01, seat, 0, caseTop, 0, {r: 0.03, swell: 0.15, seed: 2});
}
/** The 'cane' bench. */
function caneBench(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const oak = woodIn(item.color);
  const bar = 0.036;
  const rail = 0.045;
  const legX = w / 2 - bar / 2;
  const legZ = d / 2 - bar / 2;
  for (const x of [-1, 1]) for (const z of [-1, 1]) part(g, bar, h, bar, oak, x * legX, 0, z * legZ, 0.006);
  // the seat's frame round the cane, flush with the legs' tops
  for (const z of [-1, 1]) part(g, w - 2 * bar, rail, 0.03, oak, 0, h - rail, z * (d / 2 - 0.015), 0.004);
  for (const x of [-1, 1]) part(g, 0.03, rail, d - 2 * bar, oak, x * (w / 2 - 0.015), h - rail, 0, 0.004);
  const cane = caneSheet(w - 2 * 0.03 + 0.01, d - 2 * 0.03 + 0.01);
  cane.rotation.x = -Math.PI / 2;
  cane.position.y = h - 0.012;
  g.add(cane);
  // stretchers low down: across each end, and along the middle between them
  for (const x of [-1, 1]) part(g, 0.024, 0.024, d - 2 * bar, oak, x * legX, 0.13, 0, 0.004);
  part(g, w - 2 * bar, 0.024, 0.024, oak, 0, 0.13, 0, 0.004);
}
/**
 * The 'wood' bench (the first): a thick plank on two solid ends set in from its own ends, a low arch cut out between each
 * end's feet, and a stretcher low down passing through both ends, its tenons showing outside them.
 */
function plankBench(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const top = 0.045;
  const endThickness = 0.04;
  const endDepth = d - 0.05;
  const endHeight = h - top;
  const inset = Math.min(0.12, w * 0.09);
  roundSlab(g, wood, w, d, top, 0.008, 0, endHeight, 0);
  const foot = Math.min(0.06, endDepth * 0.2);
  const rise = Math.min(0.07, endHeight * 0.2);
  const span = endDepth - 2 * foot;
  const ease = 0.003;
  const outline = new THREE.Shape();
  outline.moveTo(-endDepth / 2 + ease, 0);
  outline.lineTo(-span / 2, 0);
  outline.absellipse(0, 0, span / 2, rise, Math.PI, 0, true);
  outline.lineTo(endDepth / 2 - ease, 0);
  outline.lineTo(endDepth / 2 - ease, endHeight - 2 * ease);
  outline.lineTo(-endDepth / 2 + ease, endHeight - 2 * ease);
  outline.lineTo(-endDepth / 2 + ease, 0);
  for (const side of [-1, 1]) {
    const geometry = new THREE.ExtrudeGeometry(outline, {
      depth: endThickness - 2 * ease,
      bevelEnabled: true,
      bevelThickness: ease,
      bevelSize: ease,
      bevelSegments: 2,
      curveSegments: 24,
    });
    // the bevel swells the outline by `ease` all round: lift it so its feet stand on the floor
    geometry.translate(0, ease, -endThickness / 2 + ease);
    geometry.rotateY(Math.PI / 2);
    const end = new THREE.Mesh(geometry, wood);
    end.position.x = side * (w / 2 - inset);
    end.castShadow = end.receiveShadow = true;
    g.add(end);
  }
  const tenon = 0.02;
  const stretcherLength = w - 2 * inset + endThickness + 2 * tenon;
  part(g, stretcherLength, 0.05, 0.028, wood, 0, Math.max(rise + 0.06, 0.14), 0, 0.004);
}
const MORE_BENCHES = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['wood', plankBench],
  ['slatted', slattedBench],
  ['storage', storageBench],
  ['cane', caneBench],
]);
// ---------- dressing tables and shoe cabinets in the styles ----------
// Dressing tables: 'modern' (the first: Scandinavian, a top with rounded corners over an apron of drawers pulled by leather
// tabs, on splayed tapering legs, a round mirror in a slim brass ring standing on the back of the top), 'hollywood' (a
// kneehole table between two pedestals of drawers, a mirror framed in a border of round bulbs that glow), 'fluted' (a top
// with round corners over an apron of fluted drawers on slim brass legs, an arched mirror in a slim brass frame). The body
// is the item's colour: a wood's own grain, a light colour painted. Shoe cabinets: 'legs' (the first: tilt-out flaps over
// each other pulled by leather tabs, on short tapering oak legs), 'cane' (doors of cane in wooden frames on splayed legs),
// and the case looks 'fluted', 'panel' and 'push' (styledCase) with tilt-out flaps.
const DRESSING = {
  table: 0.76,
  top: 0.025,
  apron: 0.1,
  legInset: 0.045,
  // the mirror's slim frame, its bulbs' radius and how far apart they stand at most
  frame: 0.018,
  bulb: 0.021,
  bulbPitch: 0.15,
  lean: 0.05,
};
const LEATHER_TAB = 0x8a5a36;
/** Is the item's colour light enough to be paint (as woodIn reads it)? */
function lightColour(colour: string): boolean {
  if (colour === 'oak' || colour === 'walnut') return false;
  return new THREE.Color(hexOf(colour)).getHSL({h: 0, s: 0, l: 0}).l > 0.7;
}
/**
 * A handleless drawer `width` × `height`, flush in a front at `front` (z), its bottom at `bottom` and middle at x: a thin
 * shadow round it and a leather tab riveted at its middle, hanging from `tabAt` ('top': its top edge, 'bottom': below it).
 */
function tabDrawer(
  g: THREE.Object3D,
  m: THREE.Material,
  width: number,
  height: number,
  x: number,
  bottom: number,
  front: number,
  tabAt: 'top' | 'bottom',
): void {
  part(g, width + 0.006, height + 0.006, 0.001, deskShadow(), x, bottom - 0.003, front + 0.0005, 0.0004);
  part(g, width, height, 0.004, m, x, bottom, front + 0.002, 0.001);
  const tab = realMaterials() ? surfaceMaterial('leather', LEATHER_TAB) : mat(LEATHER_TAB, 0.5);
  const tabHeight = 0.05;
  const tabBottom = tabAt === 'top' ? bottom + height - tabHeight + 0.012 : bottom - 0.018;
  part(g, 0.032, tabHeight, 0.005, tab, x, tabBottom, front + 0.0065, 0.002);
  const rivetY = tabAt === 'top' ? bottom + height - 0.012 : bottom + 0.018;
  cyl(g, 0.0045, 0.003, brass(), x, rivetY, front + 0.0105, {axis: 'z', seg: 12});
}
/**
 * A mirror standing on a top with its foot at (0, y, z), leaning back by DRESSING.lean against the wall: `outline(inset)` is
 * its shape (its bottom at y 0) drawn `inset` in from its edge, the frame `frame` wide and `depth` deep, the glass in it.
 */
function standingMirror(
  g: THREE.Object3D,
  outline: (inset: number) => THREE.Shape,
  frame: number,
  depth: number,
  frameMaterial: THREE.Material,
  y: number,
  z: number,
): THREE.Group {
  const holder = new THREE.Group();
  holder.position.set(0, y, z);
  holder.rotation.x = -DRESSING.lean;
  g.add(holder);
  const ring = outline(0);
  ring.holes.push(outline(frame));
  addFlat(
    holder,
    new THREE.ExtrudeGeometry(ring, {depth, bevelEnabled: false, curveSegments: 48}),
    frameMaterial,
    -depth / 2,
  );
  const glass = silver;
  addFlat(
    holder,
    new THREE.ShapeGeometry(outline(frame - 0.002), 48),
    glass,
    -depth / 2 + depth * MIRROR.glassBack,
  );
  // the back, so the mirror is no see-through ring from behind
  addFlat(holder, new THREE.ShapeGeometry(outline(0), 48), frameMaterial, -depth / 2 + 0.001);
  return holder;
}
/** A rectangle w × h with corners rounded by `corner`, its bottom at y 0, `inset` inside its edge. */
function roundedRectOutline(w: number, h: number, corner: number, inset: number): THREE.Shape {
  const halfWidth = w / 2 - inset;
  const bottom = inset;
  const top = h - inset;
  const radius = Math.max(0.002, corner - inset);
  const shape = new THREE.Shape();
  shape.moveTo(-halfWidth + radius, bottom);
  shape.lineTo(halfWidth - radius, bottom);
  shape.absarc(halfWidth - radius, bottom + radius, radius, -Math.PI / 2, 0, false);
  shape.lineTo(halfWidth, top - radius);
  shape.absarc(halfWidth - radius, top - radius, radius, 0, Math.PI / 2, false);
  shape.lineTo(-halfWidth + radius, top);
  shape.absarc(-halfWidth + radius, top - radius, radius, Math.PI / 2, Math.PI, false);
  shape.lineTo(-halfWidth, bottom + radius);
  shape.absarc(-halfWidth + radius, bottom + radius, radius, Math.PI, Math.PI * 1.5, false);
  return shape;
}
/** The 'modern' dressing table (the first). */
function modernDressingTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const body = woodIn(item.color);
  const legs = lightColour(item.color) ? scandiOak() : body;
  const {table, top, apron, legInset} = DRESSING;
  roundSlab(g, body, w, d, top, 0.035, 0, table - top, 0);
  const apronBottom = table - top - apron;
  part(g, w - 2 * legInset, apron, d - 2 * legInset, body, 0, apronBottom, 0, 0.004);
  const front = d / 2 - legInset;
  const drawers = w >= 0.9 ? 2 : 1;
  const drawerWidth = Math.min(0.42, (w - 2 * legInset - 0.08) / drawers - 0.02);
  for (let i = 0; i < drawers; i++) {
    const x = drawers === 1 ? 0 : (i ? 1 : -1) * (drawerWidth / 2 + 0.02);
    tabDrawer(g, body, drawerWidth, apron - 0.024, x, apronBottom + 0.012, front, 'bottom');
  }
  const legX = w / 2 - legInset - 0.03;
  const legZ = d / 2 - legInset - 0.03;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      taperedLeg(
        g,
        legs,
        0.026,
        0.015,
        new THREE.Vector3(sx * legX, apronBottom + 0.002, sz * legZ),
        new THREE.Vector3(sx * (legX + 0.03), 0.003, sz * (legZ + 0.02)),
      );
  // the round mirror, as wide as fits between the top and the item's height, standing on the top's back
  const radius = Math.min(w * 0.31, (h - table - 0.02) / 2, 0.42);
  standingMirror(
    g,
    inset => circleOutline(radius - inset, radius),
    DRESSING.frame,
    0.022,
    brass(),
    table,
    -d / 2 + 0.06,
  );
}
/** The 'hollywood' dressing table. */
function hollywoodDressingTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const body = woodIn(item.color);
  const shadow = deskShadow();
  const chrome = CHROME();
  const {table} = DRESSING;
  const top = 0.03;
  const plinth = 0.04;
  part(g, w, top, d, body, 0, table - top, 0, 0.006);
  const pedestal = Math.min(0.4, w * 0.3) - 0.01;
  // the pedestals' fronts stand back under the top, so their knobs stay within its depth
  const front = d / 2 - 0.028;
  const back = -d / 2 + 0.01;
  const knob = (x: number, y: number, z: number): void => {
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 10), chrome);
    head.position.set(x, y, z + 0.014);
    head.castShadow = true;
    g.add(head);
    cyl(g, 0.004, 0.01, chrome, x, y, z + 0.005, {axis: 'z', seg: 8});
  };
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.005 - pedestal / 2);
    part(g, pedestal - 0.03, plinth, front - back - 0.03, shadow, x, 0, (front + back) / 2 - 0.01, 0.002);
    part(g, pedestal, table - top - plinth, front - back, body, x, plinth, (front + back) / 2, 0.004);
    // three drawers, a thin shadow between them
    const height = (table - top - plinth - 0.016) / 3;
    for (let row = 0; row < 3; row++) {
      const bottom = plinth + 0.004 + row * (height + 0.004);
      part(g, pedestal - 0.008, 0.003, 0.002, shadow, x, bottom - 0.0035, front + 0.0005, 0.0005);
      knob(x, bottom + height / 2, front);
    }
  }
  // the kneehole's drawer under the top, between the pedestals
  const kneeWidth = w - 0.01 - 2 * pedestal;
  const kneeDrawer = 0.1;
  const kneeFront = front - 0.02;
  part(
    g,
    kneeWidth,
    kneeDrawer,
    kneeFront - back,
    body,
    0,
    table - top - kneeDrawer,
    (kneeFront + back) / 2,
    0.003,
  );
  part(g, kneeWidth - 0.01, 0.003, 0.002, shadow, 0, table - top - 0.004, kneeFront + 0.0005, 0.0005);
  knob(0, table - top - kneeDrawer / 2, kneeFront);
  // the mirror: a rectangle with round corners, a wide flat border of bulbs round its top and sides
  const mirrorWidth = Math.min(w * 0.78, 1);
  const mirrorHeight = Math.min(h - table - 0.03, 0.85);
  const border = 0.075;
  const mirror = standingMirror(
    g,
    inset => roundedRectOutline(mirrorWidth, mirrorHeight, 0.05, inset),
    border,
    0.03,
    body,
    table,
    -d / 2 + 0.06,
  );
  const bulb = glow(0xfff1d6);
  const bulbs = (from: THREE.Vector2, to: THREE.Vector2): void => {
    const count = Math.max(2, Math.round(from.distanceTo(to) / DRESSING.bulbPitch) + 1);
    for (let i = 0; i < count; i++) {
      const at = from.clone().lerp(to, i / (count - 1));
      const globe = new THREE.Mesh(new THREE.SphereGeometry(DRESSING.bulb, 16, 10), bulb);
      globe.position.set(at.x, at.y, 0.015 + DRESSING.bulb * 0.55);
      mirror.add(globe);
      const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.01, 12), chrome);
      socket.rotation.x = Math.PI / 2;
      socket.position.set(at.x, at.y, 0.017);
      mirror.add(socket);
    }
  };
  const halfBorder = border / 2;
  const left = -mirrorWidth / 2 + halfBorder;
  const right = mirrorWidth / 2 - halfBorder;
  const low = 0.12;
  const high = mirrorHeight - halfBorder;
  bulbs(new THREE.Vector2(left, low), new THREE.Vector2(left, high - 0.06));
  bulbs(new THREE.Vector2(right, low), new THREE.Vector2(right, high - 0.06));
  bulbs(new THREE.Vector2(left + 0.06, high), new THREE.Vector2(right - 0.06, high));
}
/** The 'fluted' dressing table. */
function flutedDressingTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const body = woodIn(item.color);
  const {table} = DRESSING;
  const top = 0.028;
  const apron = 0.15;
  const apronBottom = table - top - apron;
  roundSlab(g, body, w, d, top, 0.08, 0, table - top, 0);
  const inset = 0.03;
  part(
    g,
    w - 2 * inset,
    apron,
    d - 2 * inset - CASE.frontThickness,
    body,
    0,
    apronBottom,
    -CASE.frontThickness / 2,
    0.004,
  );
  const area = {x0: -w / 2 + inset, x1: w / 2 - inset, y0: apronBottom, y1: table - top};
  const z = d / 2 - inset - CASE.frontThickness / 2;
  for (const each of drawerStack(area, 1, 2)) fluteFront(g, body, each, z);
  // slim brass legs, a collar under the apron and a cap at the foot
  const legX = w / 2 - inset - 0.03;
  const legZ = d / 2 - inset - 0.03;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      cyl(g, 0.011, apronBottom, brass(), sx * legX, 0, sz * legZ, {seg: 14});
      cyl(g, 0.016, 0.012, brass(), sx * legX, 0, sz * legZ, {seg: 14});
      cyl(g, 0.016, 0.01, brass(), sx * legX, apronBottom - 0.01, sz * legZ, {seg: 14});
    }
  // the arched mirror
  const mirrorWidth = Math.min(w * 0.56, 0.66);
  const mirrorHeight = Math.min(h - table - 0.02, mirrorWidth * 1.55);
  standingMirror(
    g,
    inset => archOutline(mirrorWidth, mirrorHeight, inset),
    DRESSING.frame,
    0.022,
    brass(),
    table,
    -d / 2 + 0.06,
  );
}
const DRESSING_TABLES = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['modern', modernDressingTable],
  ['hollywood', hollywoodDressingTable],
  ['fluted', flutedDressingTable],
]);
const SHOE_CABINET = {legs: 0.12, top: 0.022, gap: 0.004};
/** The 'legs' shoe cabinet (the first). */
function flapShoeCabinet(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const body = woodIn(item.color);
  const legs = lightColour(item.color) ? scandiOak() : body;
  const {top, gap} = SHOE_CABINET;
  const legHeight = SHOE_CABINET.legs;
  roundSlab(g, body, w, d, top, 0.02, 0, h - top, 0);
  part(g, w - 0.01, h - top - legHeight, d - 0.01, body, 0, legHeight, -0.005, 0.004);
  const rows = h >= 1.2 ? 3 : 2;
  const columns = w >= 1 ? 2 : 1;
  const front = d / 2 - 0.006;
  const flapHeight = (h - top - legHeight - gap * (rows + 1)) / rows;
  const flapWidth = (w - 0.01 - gap * (columns + 1)) / columns;
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const x = -w / 2 + 0.005 + gap + flapWidth / 2 + column * (flapWidth + gap);
      const bottom = legHeight + gap + row * (flapHeight + gap);
      tabDrawer(g, body, flapWidth, flapHeight, x, bottom, front, 'top');
    }
  const legX = w / 2 - 0.05;
  const legZ = d / 2 - 0.045;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      taperedLeg(
        g,
        legs,
        0.02,
        0.013,
        new THREE.Vector3(sx * legX, legHeight + 0.002, sz * legZ),
        new THREE.Vector3(sx * (legX + 0.012), 0.003, sz * (legZ + 0.008)),
      );
}
/** The 'cane' shoe cabinet. */
function caneShoeCabinet(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const body = woodIn(item.color);
  const {top, gap} = SHOE_CABINET;
  const legHeight = SHOE_CABINET.legs + 0.02;
  roundSlab(g, body, w, d, top, 0.012, 0, h - top, 0);
  // the doors stand back under the top, so their knobs stay within its depth
  const front = d / 2 - 0.04;
  const back = -d / 2 + 0.005;
  const caseFront = front - 0.01;
  part(g, w - 0.01, h - top - legHeight, caseFront - back, body, 0, legHeight, (caseFront + back) / 2, 0.004);
  const doors = w >= 0.6 ? 2 : 1;
  const doorHeight = h - top - legHeight - 2 * gap;
  const doorWidth = (w - 0.01 - gap * (doors + 1)) / doors;
  const rail = 0.045;
  const shadow = deskShadow();
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + 0.005 + gap + doorWidth / 2 + i * (doorWidth + gap);
    const bottom = legHeight + gap;
    // the door's frame: stiles and rails round the cane, a dark lining behind it
    for (const side of [-1, 1])
      part(g, rail, doorHeight, 0.02, body, x + side * (doorWidth / 2 - rail / 2), bottom, front, 0.003);
    for (const y of [bottom, bottom + doorHeight - rail])
      part(g, doorWidth - 2 * rail, rail, 0.02, body, x, y, front, 0.002);
    part(
      g,
      doorWidth - 2 * rail,
      doorHeight - 2 * rail,
      0.002,
      shadow,
      x,
      bottom + rail,
      front - 0.008,
      0.0005,
    );
    canePanel(
      g,
      doorWidth - 2 * rail + 0.006,
      doorHeight - 2 * rail + 0.006,
      x,
      bottom + doorHeight / 2,
      front + 0.003,
    );
    // a round brass knob near the opening edge
    const opening = doors === 1 ? 1 : i ? -1 : 1;
    const knobX = x + opening * (doorWidth / 2 - rail / 2);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 10), brass());
    head.scale.set(1, 1, 0.8);
    head.position.set(knobX, bottom + doorHeight * 0.55, front + 0.028);
    head.castShadow = true;
    g.add(head);
    cyl(g, 0.005, 0.018, brass(), knobX, bottom + doorHeight * 0.55, front + 0.016, {axis: 'z', seg: 10});
  }
  const legX = w / 2 - 0.05;
  const legZ = d / 2 - 0.075;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      taperedLeg(
        g,
        body,
        0.022,
        0.014,
        new THREE.Vector3(sx * legX, legHeight + 0.002, sz * legZ),
        new THREE.Vector3(sx * (legX + 0.025), 0.003, sz * (legZ + 0.012)),
      );
}
const SHOE_CABINETS = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['legs', flapShoeCabinet],
  ['cane', caneShoeCabinet],
]);
// ---------- chaise longues in the styles ----------
// Chaise longues, each raised at its left end (the plan mirrors one to the right): 'channel' (the first: armless, its seat
// rising in one curve into the back, upholstered in channels running its length, on tapering walnut legs), 'wave'
// (sculptural: one soft body in bouclé, a knee roll at the foot dipping into the seat and rising into the back, over a shadow
// plinth), 'chesterfield' (a fainting couch: a scrolled arm at the raised end and a half back along the rear, both
// deep-buttoned, box cushions, a skirt on bun feet edged in brass). The upholstery is the item's (its tex) in its colour.
const CHAISE = {
  leg: 0.15,
  plinth: 0.05,
  seat: 0.44,
  // the upholstered layer's thickness, a channel's width (about), how far each channel's ends round off
  layer: 0.13,
  channel: 0.12,
  endRound: 0.04,
  backStart: 0.62,
  points: 72,
};
/**
 * The line along the top of a chaise's seat and back, in x–y: from the foot end (right) along the seat and up the back to
 * its top (left), leaving `back` behind the back's top and `headRoom` over it. `knee`: a roll at the foot that high over
 * the seat, the line coming up the foot's face into it (0: none, the seat runs flat to the foot).
 */
function chaiseTopLine(
  w: number,
  h: number,
  seat: number,
  knee: number,
  back = CHAISE.layer,
  headRoom = CHAISE.endRound,
): THREE.CurvePath<THREE.Vector2> {
  const rise = Math.min(CHAISE.backStart, w * 0.38);
  const line = new THREE.CurvePath<THREE.Vector2>();
  const bend = new THREE.Vector2(-w / 2 + rise, seat);
  const head = new THREE.Vector2(-w / 2 + back + 0.012, h - headRoom - 0.005);
  if (knee > 0) {
    const foot = new THREE.Vector2(w / 2 - 0.004, seat - 0.16);
    line.add(
      new THREE.CubicBezierCurve(
        foot,
        new THREE.Vector2(w / 2 - 0.004, seat + knee * 1.5),
        new THREE.Vector2(bend.x + 0.35, seat - 0.03),
        bend,
      ),
    );
  } else line.add(new THREE.LineCurve(new THREE.Vector2(w / 2 - CHAISE.endRound, seat), bend));
  line.add(
    new THREE.CubicBezierCurve(
      bend,
      new THREE.Vector2(-w / 2 + rise * 0.4, seat),
      new THREE.Vector2(head.x + 0.03, h - 0.25),
      head,
    ),
  );
  return line;
}
/**
 * A chaise's upholstery along `top` (chaiseTopLine): the layer under its top line in `channels` side by side across the
 * depth, and the body under it down to `bottom`, its edges eased by `soften`.
 */
function sweptChaise(
  g: THREE.Object3D,
  item: GenItem,
  top: THREE.CurvePath<THREE.Vector2>,
  channels: number,
  fabric: THREE.Material,
  bottom: number,
  soften: number,
): void {
  const {w, d} = item;
  const {layer, endRound, points} = CHAISE;
  // points evenly along the line and the way out of the upholstery at each (the line's left normal: up on the seat)
  const along = Array.from({length: points + 1}, (_, i) => {
    const u = i / points;
    const point = top.getPointAt(u);
    const tangent = top.getTangentAt(u);
    return {point, up: new THREE.Vector2(tangent.y, -tangent.x)};
  });
  const width = d / channels;
  for (let k = 0; k < channels; k++) {
    const z = -d / 2 + width * (k + 0.5);
    const steps: SweepStep[] = along.map(({point, up}) => ({
      at: new THREE.Vector3(point.x - (up.x * layer) / 2, point.y - (up.y * layer) / 2, z),
      across: new THREE.Vector3(0, 0, 1),
      up: new THREE.Vector3(up.x, up.y, 0),
      halfAcross: width / 2,
      halfUp: layer / 2,
    }));
    addSwept(g, steps, fabric, {square: channels > 1 ? 3.2 : 4, endRound});
  }
  // the body: its top a little inside the layer's underside, its back straight down from the back's top
  const sink = layer - 0.015;
  const under = along.map(({point, up}) => new THREE.Vector2(point.x - up.x * sink, point.y - up.y * sink));
  chaiseBody(g, under, w, d - 0.03, bottom, soften, fabric);
}
/**
 * A chaise's body in g: the outline under `top` (points from the foot end to the back's top) down to `bottom`, its foot
 * and its back straight up from the floor, pushed `depth` across the chaise, its edges rounded by `soften` (the outline is
 * drawn that much in, the rounding swells it back out).
 */
function chaiseBody(
  g: THREE.Object3D,
  top: THREE.Vector2[],
  w: number,
  depth: number,
  bottom: number,
  soften: number,
  fabric: THREE.Material,
): void {
  const outline = top.map(point => point.clone());
  const footX = w / 2 - soften - 0.002;
  const backX = -w / 2 + soften + 0.002;
  outline[0].x = footX;
  const last = outline[outline.length - 1];
  if (last.x > backX + 0.001) outline.push(new THREE.Vector2(backX, last.y));
  outline.push(new THREE.Vector2(backX, bottom + soften));
  outline.push(new THREE.Vector2(footX, bottom + soften));
  const body = new THREE.ExtrudeGeometry(new THREE.Shape(outline), {
    depth: depth - 2 * soften,
    bevelEnabled: true,
    bevelThickness: soften,
    bevelSize: soften,
    bevelSegments: soften > 0.03 ? 8 : 4,
    curveSegments: 8,
  });
  body.translate(0, 0, -depth / 2 + soften);
  const mesh = new THREE.Mesh(body, fabric);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
}
/** The 'channel' chaise longue (the first). */
function channelChaise(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const seat = Math.min(CHAISE.seat, h - 0.25);
  const fabric = upholsteryOf(item, 'velvet');
  const channels = Math.max(3, Math.round(d / CHAISE.channel));
  sweptChaise(g, item, chaiseTopLine(w, h, seat, 0), channels, fabric, CHAISE.leg, 0.012);
  const walnut = woodIn('walnut');
  const legX = w / 2 - 0.1;
  const legZ = d / 2 - 0.07;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      taperedLeg(
        g,
        walnut,
        0.022,
        0.013,
        new THREE.Vector3(sx * legX, CHAISE.leg + 0.004, sz * legZ),
        new THREE.Vector3(sx * (legX + 0.02), 0.003, sz * (legZ + 0.015)),
      );
}
/** The 'wave' chaise longue: one body, no layer over it. */
function waveChaise(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const seat = Math.min(CHAISE.seat - 0.02, h - 0.27);
  const fabric = upholsteryOf(item, 'boucle');
  const soften = 0.075;
  const top = chaiseTopLine(w, h, seat, 0.07, 0.2, soften);
  const points = top.getSpacedPoints(CHAISE.points);
  const under = points.map((point, i) => {
    const tangent = top.getTangentAt(i / CHAISE.points);
    return new THREE.Vector2(point.x - tangent.y * soften, point.y + tangent.x * soften);
  });
  chaiseBody(g, under, w, d, CHAISE.plinth, soften, fabric);
  const inset = 0.07;
  part(g, w - 2 * inset - 0.1, CHAISE.plinth + 0.01, d - 2 * inset, plinthShadow(), -0.05, 0, 0, 0.004);
}
/** The 'chesterfield' chaise longue. */
function chesterfieldChaise(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const M = chesterfieldMats(item.color, item.tex);
  const {foot, skirt, cushion} = CHESTERFIELD;
  const back = 0.18;
  const armWidth = Math.min(0.22, w * 0.13);
  const rollRadius = Math.min(0.085, armWidth * 0.42, h * 0.12);
  const skirtTop = foot + skirt;
  const seatTop = skirtTop + cushion;
  const backFace = -d / 2 + back;
  const inset = 0.08;
  for (const x of [-w / 2 + inset, w / 2 - inset])
    for (const z of [-d / 2 + inset, d / 2 - inset]) bunFoot(g, M.wood, 0.042, foot, x, z);
  part(g, w, skirt, d, M.leather, 0, foot, 0, 0.03);
  // the half back: from the arm along the rear, tufted in front, a roll along its top
  const armInside = -w / 2 + armWidth;
  const backEnd = -w / 2 + Math.max(armWidth + 0.4, w * 0.6);
  const backWidth = backEnd - armInside;
  const backTop = h - 0.07;
  const backMiddle = (armInside + backEnd) / 2;
  part(
    g,
    backWidth + 0.02,
    backTop - rollRadius - skirtTop,
    back,
    M.leather,
    backMiddle,
    skirtTop,
    -d / 2 + back / 2,
    0.04,
  );
  const panelBottom = seatTop - 0.05;
  const panelTop = backTop - rollRadius * 1.15;
  tufted(
    g,
    M,
    backWidth - 0.02,
    panelTop - panelBottom,
    backMiddle,
    (panelBottom + panelTop) / 2,
    backFace - 0.012,
    0,
    0.05,
    1,
  );
  roll(
    g,
    M.leather,
    rollRadius,
    backWidth + rollRadius,
    backMiddle + rollRadius / 2,
    backTop - rollRadius,
    -d / 2 + back / 2,
    'x',
  );
  // the arm at the raised end: a block, its tufted inside, the roll on top swelling outwards, the scroll's face in front
  const armX = -w / 2 + armWidth / 2;
  part(g, armWidth, h - rollRadius - skirtTop, d, M.leather, armX, skirtTop, 0, 0.04);
  const armPanelDepth = d - back - 0.03;
  tufted(
    g,
    M,
    armPanelDepth,
    panelTop - panelBottom + 0.04,
    armInside + 0.006,
    (panelBottom + panelTop) / 2 + 0.02,
    backFace + armPanelDepth / 2,
    Math.PI / 2,
    0,
    2,
  );
  const scrollRadius = rollRadius * 1.08;
  // the scroll swells out past the arm's block as far as the chaise's end
  const rollX = -w / 2 + scrollRadius + 0.002;
  const scrollY = h - scrollRadius;
  cyl(g, scrollRadius, d - 0.004, M.leather, rollX, scrollY, 0, {axis: 'z', seg: 36});
  const face = new THREE.Mesh(scrollFace(scrollRadius), shadedByVertex(M.leather));
  face.position.set(rollX, scrollY, d / 2 - 0.002);
  face.castShadow = face.receiveShadow = true;
  g.add(face);
  // the seat: a box cushion in front of the back, a deeper one past its end
  sewn(
    g,
    'cushion',
    backEnd - armInside - 0.01,
    cushion + 0.02,
    d / 2 - backFace - 0.01,
    M.leather,
    backMiddle,
    skirtTop - 0.01,
    (backFace + d / 2) / 2,
    {seed: 1},
  );
  const footLength = w / 2 - backEnd;
  sewn(
    g,
    'cushion',
    footLength - 0.01,
    cushion + 0.02,
    d - 0.01,
    M.leather,
    backEnd + footLength / 2,
    skirtTop - 0.01,
    0,
    {seed: 2},
  );
  // brass round the scroll, down the arm's front and along the skirt's foot
  const nails: THREE.BufferGeometry[] = [
    ...nailheadArc(
      new THREE.Vector3(rollX, scrollY, d / 2 + 0.004),
      scrollRadius * 0.86,
      0,
      Math.PI * 2 - CHESTERFIELD.nailStep / scrollRadius,
    ),
  ];
  const nailY = foot + 0.025;
  nails.push(
    ...nailheadGeometries(
      new THREE.Vector3(-w / 2 + 0.02, nailY, d / 2 + 0.001),
      new THREE.Vector3(w / 2 - 0.02, nailY, d / 2 + 0.001),
      new THREE.Vector3(0, 0, 1),
    ),
  );
  for (const side of [-1, 1])
    nails.push(
      ...nailheadGeometries(
        new THREE.Vector3(side * (w / 2 + 0.001), nailY, d / 2 - 0.02),
        new THREE.Vector3(side * (w / 2 + 0.001), nailY, -d / 2 + 0.02),
        new THREE.Vector3(side, 0, 0),
      ),
    );
  const merged = mergeGeometries(nails, false);
  nails.forEach(nail => nail.dispose());
  if (merged) {
    const mesh = new THREE.Mesh(merged, M.brass);
    mesh.receiveShadow = true;
    g.add(mesh);
  }
}
const CHAISES = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['channel', channelChaise],
  ['wave', waveChaise],
  ['chesterfield', chesterfieldChaise],
]);
// ---------- garden furniture: dining ----------
// Garden chairs and tables, their front at +z. The colour is the frame's (powder-coated aluminium or painted steel) or the
// woven rattan's; 'oak' stands for teak: an anthracite frame under teak, natural rattan, an all-teak piece oiled. Cushions
// are outdoor canvas in off-white or in the second colour (color2); a look without cushions gets a seat pad once a cushion
// colour is chosen. Chairs: 'slatted' (the first: an aluminium frame, teak slats in its seat and back, teak caps on its arms),
// 'rope' (the frame with its back strung with rope and a seat cushion on a corded seat), 'rattan' (a tub of synthetic rattan
// sweeping down into its arms, on slim legs, a seat cushion), 'bistro' (a café chair in painted steel: round tubes, a
// slatted seat, two curved bands in its back), 'teak' (classic, all wood: a slatted seat, an arched top rail over spindles,
// flat arms; painted in a colour, weathered grey in graphite). Tables: 'rect' (the first: teak slats in an aluminium frame
// on square legs), 'round' (slats cut to a circle in an aluminium ring on four legs), 'teak' (planks between breadboard ends
// on square tapered legs), 'stone' (a travertine slab on two sled frames), 'bistro' (a small round painted top with a
// rolled rim on four splayed legs and a ring).
const GARDEN = {
  anthracite: 0x2e3033,
  // an 'oak' rattan piece: natural rattan's honey
  rattan: 0xa08566,
  cloth: 0xe4ded2,
  rope: 0xbfb196,
  tube: 0.012,
  seat: 0.45,
  pad: 0.06,
  cushion: 0.08,
};
const gardenPaints = new Map<number, THREE.MeshPhysicalMaterial>();
/** Paint on metal or wood out of doors, satin; one material per colour. */
function gardenPaint(hex: number, metal: boolean): THREE.MeshPhysicalMaterial {
  const key = hex * 2 + (metal ? 1 : 0);
  let known = gardenPaints.get(key);
  if (!known) {
    known = new THREE.MeshPhysicalMaterial({
      color: hex,
      metalness: metal ? 0.3 : 0,
      roughness: metal ? 0.42 : 0.5,
      clearcoat: metal ? 0.3 : 0.15,
      clearcoatRoughness: 0.45,
    });
    gardenPaints.set(key, known);
  }
  return known;
}
/** A garden piece's metal: its colour powder-coated; anthracite under teak ('oak'). */
const gardenMetal = (item: GenItem): THREE.Material =>
  gardenPaint(item.color === 'oak' ? GARDEN.anthracite : hexOf(item.color), true);
/** Oiled teak, its own colour; `weathered`: gone silver-grey in the sun. */
function teakWood(weathered = false): THREE.Material {
  if (!realMaterials()) return mat(weathered ? 0x9c988f : 0xa36f3e, 0.6);
  return surfaceMaterial(weathered ? 'greyOak' : 'teak', null);
}
/** The teak of a piece's slats: the item's wood when it was given one (its tex), else teak. */
function slatTeak(item: GenItem): THREE.Material {
  if (realMaterials() && isSurface(item.tex) && SURFACES[item.tex].kind === 'wood')
    return surfaceMaterial(item.tex, null);
  return teakWood();
}
/** An all-wood garden piece: teak ('oak'), weathered teak (graphite), else painted wood in its colour. */
function gardenWood(item: GenItem): THREE.Material {
  if (realMaterials() && isSurface(item.tex) && SURFACES[item.tex].kind === 'wood')
    return surfaceMaterial(item.tex, null);
  if (item.color === 'oak') return teakWood();
  if (item.color === 'graphite') return teakWood(true);
  return gardenPaint(hexOf(item.color), false);
}
/** Synthetic rattan in the item's colour: natural honey for 'oak'. */
function gardenRattan(item: GenItem): THREE.Material {
  const hex = item.color === 'oak' ? GARDEN.rattan : hexOf(item.color);
  return realMaterials() ? surfaceMaterial('rattan', hex) : mat(hex, 0.7);
}
/** Outdoor canvas for cushions: the second colour, else off-white; the item's own fabric when it was given one. */
function gardenCloth(item: GenItem): THREE.Material {
  const hex = item.color2 ? hexOf(item.color2) : GARDEN.cloth;
  if (!realMaterials()) return mat(hex, 0.9);
  const own = isSurface(item.tex) && SURFACES[item.tex].kind === 'fabric' ? item.tex : 'woven';
  return surfaceMaterial(own, hex);
}
/** Rope, as a chair is strung with it: braided outdoor cord in sand. */
const gardenRope = (): THREE.Material =>
  realMaterials() ? surfaceMaterial('woven', GARDEN.rope) : mat(GARDEN.rope, 0.85);
/** A seat cushion `width` × `depth` on a seat at `y`, its middle at z: piped, in the cushion cloth. */
function gardenSeatCushion(
  g: THREE.Object3D,
  item: GenItem,
  width: number,
  depth: number,
  thickness: number,
  y: number,
  z: number,
): void {
  sewn(g, 'cushion', width, thickness, depth, gardenCloth(item), 0, y, z, {seed: 3});
}
/** The two sides and the rails of an aluminium garden chair, and where its seat and back are. */
interface GardenChairFrame {
  /** the seat rails' top */
  seatY: number;
  /** half the width between the sides' tubes */
  inner: number;
  seatFront: number;
  seatBack: number;
  /** the back: its foot at the seat (y, z), leaning back by `lean` radians, `height` long */
  backY: number;
  backZ: number;
  lean: number;
  height: number;
  armY: number;
}
/**
 * The sides of a garden chair in `m`: each a tube up the front leg and back along the arm, a back post from the floor
 * leaning back to the top; rails round the seat and across the back's top and foot.
 */
function gardenChairSides(
  g: THREE.Object3D,
  m: THREE.Material,
  w: number,
  d: number,
  h: number,
): GardenChairFrame {
  const {tube} = GARDEN;
  const x = w / 2 - tube;
  const front = d / 2 - tube - 0.02;
  const armY = Math.min(0.66, h - 0.15);
  const seatY = GARDEN.seat - 0.03;
  const footZ = -d / 2 + 0.1;
  const topZ = -d / 2 + tube + 0.004;
  const top = h - tube;
  const zAt = (y: number): number => footZ + ((topZ - footZ) * y) / top;
  for (const side of [-1, 1]) {
    const sx = side * x;
    bentRod(
      g,
      m,
      tube,
      [
        new THREE.Vector3(sx, 0, front),
        new THREE.Vector3(sx, armY, front),
        new THREE.Vector3(sx, armY, zAt(armY) + tube),
      ],
      0.05,
    );
    bentRod(g, m, tube, [new THREE.Vector3(sx, 0, footZ), new THREE.Vector3(sx, top, topZ)], 0);
    rod(g, [sx, seatY, front], [sx, seatY, zAt(seatY)], tube * 0.85, m, 12);
  }
  rod(g, [-x, seatY, front], [x, seatY, front], tube * 0.85, m, 12);
  rod(g, [-x, seatY, zAt(seatY)], [x, seatY, zAt(seatY)], tube * 0.85, m, 12);
  const backFootY = seatY + 0.1;
  rod(g, [-x, backFootY, zAt(backFootY)], [x, backFootY, zAt(backFootY)], tube * 0.85, m, 12);
  rod(g, [-x, top - 0.01, zAt(top - 0.01)], [x, top - 0.01, zAt(top - 0.01)], tube, m, 12);
  return {
    seatY: seatY + tube * 0.85,
    inner: x - tube,
    seatFront: front,
    seatBack: zAt(seatY),
    backY: backFootY,
    backZ: zAt(backFootY),
    lean: Math.atan2(footZ - topZ, top),
    height: top - 0.01 - backFootY,
    armY,
  };
}
/** A group at the foot of a chair's back, turned to lean with it: +y runs up the back, +z out of it. */
function alongBack(g: THREE.Object3D, frame: GardenChairFrame): THREE.Group {
  const back = new THREE.Group();
  back.position.set(0, frame.backY, frame.backZ);
  back.rotation.x = -frame.lean;
  g.add(back);
  return back;
}
/** Teak caps along a garden chair's arms. */
function gardenArmCaps(g: THREE.Object3D, wood: THREE.Material, w: number, frame: GardenChairFrame): void {
  const length = frame.seatFront - frame.seatBack + 0.02;
  for (const side of [-1, 1])
    part(
      g,
      0.05,
      0.018,
      length,
      wood,
      side * (w / 2 - 0.026),
      frame.armY + GARDEN.tube - 0.004,
      (frame.seatFront + frame.seatBack) / 2 + 0.01,
      0.006,
    );
}
/** The 'slatted' garden chair (the first). */
function slattedGardenChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const metal = gardenMetal(item);
  const teak = slatTeak(item);
  const frame = gardenChairSides(g, metal, w, d, h);
  const length = 2 * frame.inner + 0.01;
  const depth = frame.seatFront - frame.seatBack;
  const slats = Math.max(4, Math.round(depth / 0.075));
  const gap = 0.01;
  const slat = (depth - gap * (slats - 1)) / slats;
  for (let i = 0; i < slats; i++)
    part(g, length, 0.02, slat, teak, 0, frame.seatY, frame.seatBack + slat / 2 + i * (slat + gap), 0.004);
  const back = alongBack(g, frame);
  const rows = 3;
  const rowHeight = 0.075;
  const span = frame.height - 0.04;
  for (let i = 0; i < rows; i++) {
    const y = 0.03 + ((span - rowHeight) * i) / (rows - 1);
    part(back, length, rowHeight, 0.02, teak, 0, y, GARDEN.tube + 0.006, 0.005);
  }
  gardenArmCaps(g, teak, w, frame);
  if (item.color2)
    gardenSeatCushion(
      g,
      item,
      length - 0.02,
      depth - 0.02,
      GARDEN.pad,
      frame.seatY + 0.02,
      (frame.seatFront + frame.seatBack) / 2,
    );
}
/** The 'rope' garden chair. */
function ropeGardenChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const metal = gardenMetal(item);
  const rope = gardenRope();
  const frame = gardenChairSides(g, metal, w, d, h);
  const pitch = 0.024;
  const radius = 0.0055;
  const count = Math.floor((2 * frame.inner) / pitch);
  const start = -((count - 1) * pitch) / 2;
  // the back: cords up from its foot rail to its top rail, each wrapped round both
  const back = alongBack(g, frame);
  for (let i = 0; i < count; i++) {
    const x = start + i * pitch;
    rod(back, [x, 0, 0], [x, frame.height, 0], radius, rope, 8);
  }
  // the seat: cords from front to back over the rails, a cushion on them
  for (let i = 0; i < count; i++) {
    const x = start + i * pitch;
    rod(
      g,
      [x, frame.seatY - 0.004, frame.seatFront],
      [x, frame.seatY - 0.004, frame.seatBack],
      radius,
      rope,
      8,
    );
  }
  const depth = frame.seatFront - frame.seatBack;
  gardenSeatCushion(
    g,
    item,
    2 * frame.inner - 0.01,
    depth - 0.01,
    GARDEN.cushion,
    frame.seatY,
    (frame.seatFront + frame.seatBack) / 2,
  );
  gardenArmCaps(g, teakWood(), w, frame);
}
/** The 'rattan' garden chair. */
function rattanGardenChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const rattan = gardenRattan(item);
  const legs = gardenPaint(GARDEN.anthracite, true);
  const band = 0.05;
  const deckTop = GARDEN.seat - 0.05;
  const deckBottom = deckTop - 0.09;
  // the seat's deck, an oval of rattan, the tub round its back and sides sweeping down to the arms' ends
  cyl(g, 0.5, deckTop - deckBottom, rattan, 0, deckBottom, 0.01, {sx: w - 0.08, sz: d - 0.06, seg: 56});
  const reach = Math.PI * 0.62;
  const armDrop = h - 0.66;
  addSwept(
    g,
    ellipseSteps(w / 2 - band / 2, d / 2 - band / 2, 0, -reach, reach, 110, angle => ({
      bottom: deckBottom,
      top: h - armDrop * THREE.MathUtils.smoothstep(Math.abs(angle) / reach, 0.3, 1),
      thickness: band,
    })),
    rattan,
    {square: 4, endRound: band * 0.45},
  );
  ovalCushion(
    g,
    gardenCloth(item),
    w - 2 * band - 0.01,
    d - band - 0.04,
    GARDEN.cushion,
    0,
    deckTop - 0.005,
    band / 2,
  );
  // slim legs from under the deck, splayed a little
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      taperedLeg(
        g,
        legs,
        0.012,
        0.01,
        new THREE.Vector3(sx * (w / 2 - 0.13), deckBottom + 0.01, sz * (d / 2 - 0.13)),
        new THREE.Vector3(sx * (w / 2 - 0.07), 0.003, sz * (d / 2 - 0.08)),
      );
}
/** The 'bistro' garden chair. */
function bistroChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const metal = gardenMetal(item);
  const slats = item.color === 'oak' ? slatTeak(item) : metal;
  const tube = 0.011;
  const x = w / 2 - tube - 0.01;
  const seatY = GARDEN.seat - 0.02;
  const front = d / 2 - tube - 0.03;
  const postFoot = -d / 2 + 0.1;
  const postSeat = -d / 2 + 0.085;
  const postTop = -d / 2 + tube + 0.01;
  const top = h - tube;
  for (const side of [-1, 1]) {
    // the front legs splay forward a little to the floor; the back posts run from the floor up past the seat to the top
    rod(g, [side * x, 0, front + 0.02], [side * x, seatY, front], tube, metal, 12);
    bentRod(
      g,
      metal,
      tube,
      [
        new THREE.Vector3(side * x, 0, postFoot),
        new THREE.Vector3(side * x, seatY, postSeat),
        new THREE.Vector3(side * (x - 0.01), top, postTop),
      ],
      0.12,
    );
    rod(g, [side * x, seatY, front], [side * x, seatY, postSeat], tube * 0.8, metal, 10);
  }
  rod(g, [-x, seatY, front], [x, seatY, front], tube * 0.8, metal, 10);
  rod(g, [-x, seatY, postSeat], [x, seatY, postSeat], tube * 0.8, metal, 10);
  // the stretchers low down between the legs
  rod(g, [-x, 0.16, front + 0.012], [-x, 0.16, postFoot + 0.004], tube * 0.7, metal, 10);
  rod(g, [x, 0.16, front + 0.012], [x, 0.16, postFoot + 0.004], tube * 0.7, metal, 10);
  // the seat: slats across, curved down a little at the front
  const count = 6;
  const gap = 0.01;
  const depth = front - postSeat + 0.02;
  const slat = (depth - gap * (count - 1)) / count;
  for (let i = 0; i < count; i++)
    part(
      g,
      2 * x + 0.016,
      0.008,
      slat,
      slats,
      0,
      seatY + tube * 0.8,
      postSeat - 0.01 + slat / 2 + i * (slat + gap),
      0.003,
    );
  // the back: two bands curving back between the posts, a wide one at the top and a narrow one below it
  const postZAt = (y: number): number => postSeat + ((postTop - postSeat) * (y - seatY)) / (top - seatY);
  const bands: [number, number][] = [
    [top - 0.13, top - 0.025],
    [top - 0.25, top - 0.19],
  ];
  for (const [bottom, upper] of bands) {
    const middle = (bottom + upper) / 2;
    addSwept(
      g,
      ellipseSteps(x - 0.005, 0.045, postZAt(middle) + 0.004, -Math.PI / 2, Math.PI / 2, 40, () => ({
        bottom,
        top: upper,
        thickness: 0.006,
      })),
      metal,
      {square: 6, endRound: 0.003},
    );
  }
  if (item.color2)
    gardenSeatCushion(
      g,
      item,
      2 * x - 0.02,
      depth - 0.04,
      GARDEN.pad,
      seatY + tube * 0.8 + 0.008,
      (front + postSeat) / 2,
    );
}
/** The 'teak' garden chair. */
function teakGardenChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = gardenWood(item);
  const leg = 0.042;
  const seatY = GARDEN.seat;
  const armY = Math.min(0.66, h - 0.2);
  const legX = w / 2 - leg / 2 - 0.01;
  const frontZ = d / 2 - leg / 2 - 0.06;
  const backFootZ = -d / 2 + leg / 2 + 0.06;
  const backTopZ = -d / 2 + leg / 2 + 0.002;
  const rail = 0.06;
  const seatRailY = seatY - 0.025 - rail;
  for (const side of [-1, 1]) {
    const x = side * legX;
    part(g, leg, armY, leg, wood, x, 0, frontZ, 0.004);
    part(g, leg, seatY, leg, wood, x, 0, backFootZ, 0.004);
    strut(
      g,
      wood,
      leg,
      leg,
      new THREE.Vector3(x, seatY - 0.02, backFootZ),
      new THREE.Vector3(x, h - 0.004, backTopZ),
    );
    // the side rail under the seat, and a stretcher low down
    part(g, leg * 0.7, rail, frontZ - backFootZ, wood, x, seatRailY, (frontZ + backFootZ) / 2, 0.003);
    part(g, leg * 0.6, 0.03, frontZ - backFootZ, wood, x, 0.12, (frontZ + backFootZ) / 2, 0.003);
    // the flat arm, from the back post to past the front leg
    const armBack = backFootZ + ((backTopZ - backFootZ) * (armY - seatY)) / (h - seatY) - leg / 2;
    part(
      g,
      0.07,
      0.024,
      frontZ + 0.05 - armBack,
      wood,
      side * (w / 2 - 0.036),
      armY,
      (frontZ + 0.05 + armBack) / 2,
      0.008,
    );
  }
  const inner = 2 * legX - leg;
  part(g, inner, rail, leg * 0.7, wood, 0, seatRailY, frontZ, 0.003);
  part(g, inner, rail, leg * 0.7, wood, 0, seatRailY, backFootZ, 0.003);
  // the seat's slats, side to side, gaps between
  const depth = frontZ - backFootZ + leg;
  const count = 5;
  const gap = 0.012;
  const slat = (depth - gap * (count - 1)) / count;
  for (let i = 0; i < count; i++)
    part(
      g,
      inner + 0.01,
      0.022,
      slat,
      wood,
      0,
      seatY - 0.025,
      backFootZ - leg / 2 + slat / 2 + i * (slat + gap),
      0.004,
    );
  // the back: a rail at its foot, an arched top rail, spindles between them, all leaning with the posts
  const lean = Math.atan2(backFootZ - backTopZ, h - seatY);
  const back = new THREE.Group();
  back.position.set(0, seatY + 0.08, backFootZ + ((backTopZ - backFootZ) * 0.08) / (h - seatY));
  back.rotation.x = -lean;
  g.add(back);
  const length = (h - seatY - 0.08) / Math.cos(lean);
  part(back, inner, 0.05, 0.024, wood, 0, 0, 0, 0.004);
  const rise = 0.035;
  const railHeight = 0.08;
  const arched = new THREE.Shape();
  arched.moveTo(-inner / 2, 0);
  arched.lineTo(inner / 2, 0);
  arched.lineTo(inner / 2, railHeight);
  arched.quadraticCurveTo(0, railHeight + 2 * rise, -inner / 2, railHeight);
  arched.lineTo(-inner / 2, 0);
  const topRail = new THREE.ExtrudeGeometry(arched, {depth: 0.026, bevelEnabled: false, curveSegments: 24});
  topRail.translate(0, length - railHeight - rise - 0.01, -0.013);
  const railMesh = new THREE.Mesh(topRail, wood);
  railMesh.castShadow = railMesh.receiveShadow = true;
  back.add(railMesh);
  const spindles = 5;
  const spindle = 0.045;
  const between = (inner - spindles * spindle) / (spindles + 1);
  for (let i = 0; i < spindles; i++) {
    const x = -inner / 2 + between + spindle / 2 + i * (spindle + between);
    part(back, spindle, length - railHeight - rise - 0.05, 0.016, wood, x, 0.045, 0, 0.003);
  }
  if (item.color2)
    gardenSeatCushion(
      g,
      item,
      inner - 0.02,
      depth - 0.03,
      GARDEN.pad,
      seatY - 0.003,
      (frontZ + backFootZ) / 2,
    );
}
const GARDEN_CHAIRS = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['slatted', slattedGardenChair],
  ['rope', ropeGardenChair],
  ['rattan', rattanGardenChair],
  ['bistro', bistroChair],
  ['teak', teakGardenChair],
]);
/** The 'rect' garden table (the first). */
function slattedGardenTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const metal = gardenMetal(item);
  const teak = slatTeak(item);
  const top = 0.03;
  const border = 0.05;
  const topY = h - top;
  for (const side of [-1, 1]) {
    part(g, w, top, border, metal, 0, topY, side * (d / 2 - border / 2), 0.004);
    part(g, border, top, d - 2 * border, metal, side * (w / 2 - border / 2), topY, 0, 0.004);
  }
  const inner = d - 2 * border;
  const count = Math.max(4, Math.round(inner / 0.075));
  const gap = 0.008;
  const slat = (inner - gap * (count + 1)) / count;
  for (let i = 0; i < count; i++)
    part(
      g,
      w - 2 * border,
      0.022,
      slat,
      teak,
      0,
      h - 0.024,
      -inner / 2 + gap + slat / 2 + i * (slat + gap),
      0.003,
    );
  // rails under the slats, square legs at the corners
  const apron = 0.05;
  for (const side of [-1, 1]) {
    part(g, w - 2 * border, apron, 0.025, metal, 0, topY - apron, side * (d / 2 - border / 2), 0.003);
    part(g, 0.025, apron, d - 2 * border, metal, side * (w / 2 - border / 2), topY - apron, 0, 0.003);
  }
  if (w > 1.7) part(g, 0.04, 0.03, d - 2 * border, metal, 0, topY - 0.03, 0, 0.003);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      part(g, border, topY, border, metal, sx * (w / 2 - border / 2), 0, sz * (d / 2 - border / 2), 0.006);
}
/** A flat ring in x–z: outer and inner radius as shares of a unit circle, scaled to w × d, `thickness` thick, its bottom at y. */
function flatRing(
  g: THREE.Object3D,
  m: THREE.Material,
  w: number,
  d: number,
  inner: number,
  thickness: number,
  y: number,
): void {
  const ring = new THREE.Shape();
  ring.absarc(0, 0, 0.5, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
  ring.holes.push(hole);
  const geometry = new THREE.ExtrudeGeometry(ring, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 64,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.scale(w, 1, d);
  const mesh = new THREE.Mesh(geometry, m);
  mesh.position.y = y;
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
}
/** The 'round' garden table. */
function roundGardenTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const metal = gardenMetal(item);
  const teak = slatTeak(item);
  const top = 0.03;
  const border = 0.045;
  const topY = h - top;
  const inner = 0.5 - border / Math.min(w, d);
  flatRing(g, metal, w, d, inner, top, topY);
  // slats across, each cut to the circle inside the ring
  const innerHalf = inner * d;
  const count = Math.max(5, Math.round((2 * innerHalf) / 0.075));
  const gap = 0.008;
  const slat = (2 * innerHalf - gap * (count - 1)) / count;
  for (let i = 0; i < count; i++) {
    const z = -innerHalf + slat / 2 + i * (slat + gap);
    // long enough that its nearer corners meet the ring's inside, short enough that its farther ones stay in the ring
    const nearest = Math.max(0, Math.abs(z) - slat / 2);
    const farthest = Math.abs(z) + slat / 2;
    const reach = inner * w * Math.sqrt(Math.max(0, 1 - (nearest / innerHalf) ** 2));
    const room = (w / 2 - 0.004) * Math.sqrt(Math.max(0, 1 - (farthest / (d / 2)) ** 2));
    const half = Math.min(reach, room);
    if (half > 0.02) part(g, 2 * half, 0.022, slat, teak, 0, h - 0.024, z, 0.003);
  }
  // four legs under the ring at the diagonals, a cross under the slats
  const legInset = border / 2 + 0.01;
  const corner = Math.SQRT1_2;
  const legX = (w / 2 - legInset) * corner;
  const legZ = (d / 2 - legInset) * corner;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) part(g, 0.04, topY, 0.04, metal, sx * legX, 0, sz * legZ, 0.006);
  rod(g, [-legX, topY - 0.03, -legZ], [legX, topY - 0.03, legZ], 0.012, metal, 10);
  rod(g, [-legX, topY - 0.03, legZ], [legX, topY - 0.03, -legZ], 0.012, metal, 10);
}
/** The 'teak' garden table. */
function teakGardenTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = gardenWood(item);
  const top = 0.035;
  const topY = h - top;
  const end = 0.07;
  part(g, end, top, d, wood, -w / 2 + end / 2, topY, 0, 0.005);
  part(g, end, top, d, wood, w / 2 - end / 2, topY, 0, 0.005);
  const count = Math.max(4, Math.round(d / 0.11));
  const gap = 0.005;
  const plank = (d - gap * (count - 1)) / count;
  for (let i = 0; i < count; i++)
    part(g, w - 2 * end - 0.004, top, plank, wood, 0, topY, -d / 2 + plank / 2 + i * (plank + gap), 0.004);
  const inset = 0.06;
  const apron = 0.08;
  for (const side of [-1, 1]) {
    part(g, w - 2 * inset - 0.1, apron, 0.025, wood, 0, topY - apron, side * (d / 2 - inset - 0.025), 0.003);
    part(g, 0.025, apron, d - 2 * inset - 0.1, wood, side * (w / 2 - inset - 0.025), topY - apron, 0, 0.003);
  }
  const legBottom = 0.05;
  const legTop = 0.07;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      box(
        g,
        frustum(legBottom, topY, legBottom, legTop, legTop, 0),
        wood,
        sx * (w / 2 - inset - legTop / 2 + 0.02),
        0,
        sz * (d / 2 - inset - legTop / 2 + 0.02),
      );
}
/** The 'stone' garden table. */
function stoneGardenTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const metal = gardenMetal(item);
  const key = isSurface(item.tex) && SURFACES[item.tex].kind === 'stone' ? item.tex : 'travertine';
  const stone = realMaterials() ? surfaceMaterial(key, null) : mat(0xd8cbb5, 0.4);
  const top = 0.03;
  const topY = h - top;
  roundSlab(g, stone, w, d, top, 0.02, 0, topY, 0);
  // two sleds of flat bar: up from the floor, along under the top, down again, joined along the floor
  const bar = 0.04;
  const thick = 0.016;
  const sledX = w / 2 - Math.min(0.22, w * 0.16);
  const sledZ = d / 2 - 0.1;
  for (const side of [-1, 1]) {
    const x = side * sledX;
    for (const z of [-sledZ, sledZ]) part(g, thick, topY - 0.004, bar, metal, x, 0.004, z, 0.002);
    part(g, thick, thick, 2 * sledZ + bar, metal, x, 0, 0, 0.002);
    part(g, thick, thick, 2 * sledZ + bar, metal, x, topY - thick, 0, 0.002);
  }
  for (const z of [-sledZ, sledZ]) part(g, 2 * sledX, 0.03, thick, metal, 0, topY - 0.03, z, 0.002);
}
/** The 'bistro' garden table. */
function bistroTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const metal = gardenMetal(item);
  const rim = 0.009;
  const top = 0.01;
  const topY = h - top;
  cyl(g, w / 2 - rim, top, metal, 0, topY, 0, {sx: 1, sz: d / w, seg: 56});
  const ring = new THREE.Mesh(new THREE.TorusGeometry(w / 2 - rim, rim, 10, 64), metal);
  ring.rotation.x = Math.PI / 2;
  ring.scale.set(1, d / w, 1);
  ring.position.y = topY + top / 2;
  ring.castShadow = ring.receiveShadow = true;
  g.add(ring);
  // a hub under the top, four legs splaying out from it to the floor, a ring holding them low down
  cyl(g, 0.06, 0.04, metal, 0, topY - 0.04, 0, {seg: 24});
  const footRadius = Math.min(w, d) / 2 - 0.05;
  const ringY = 0.2;
  const ringRadius = 0.06 + (footRadius - 0.06) * (1 - ringY / (topY - 0.04));
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    rod(
      g,
      [0.05 * cos, topY - 0.03, 0.05 * sin],
      [footRadius * cos, 0.006, footRadius * sin],
      0.01,
      metal,
      10,
    );
  }
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(ringRadius, 0.007, 8, 48), metal);
  hoop.rotation.x = Math.PI / 2;
  hoop.position.y = ringY;
  hoop.castShadow = true;
  g.add(hoop);
}
const GARDEN_TABLES = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['rect', slattedGardenTable],
  ['round', roundGardenTable],
  ['teak', teakGardenTable],
  ['stone', stoneGardenTable],
  ['bistro', bistroTable],
]);
// ---------- garden furniture: lounge ----------
// A garden sofa and armchair, their front at +z: a frame in one of four looks, deep seat and back cushions of outdoor canvas
// on it (the second colour, else off-white), and on a sofa two scatter cushions at its ends. The colour is the frame's
// ('oak': teak, or natural rattan under an anthracite foot). Looks: 'frame' (the first: powder-coated aluminium, louvred
// sides and back under a flat arm), 'rattan' (chunky blocks of synthetic rattan with rounded edges on low feet), 'rope'
// (an aluminium frame strung with sand rope in its sides and back, teak on its arms), 'teak' (all wood: square legs, a wide
// flat arm over upright slats, a back of wide boards). The garden coffee table: 'slatted' (the first, as the dining table
// with teak slats), 'stone' (a travertine slab on sleds), 'rattan' (a rattan block under a glass top) and 'teak' (planks
// between breadboard ends).
const LOUNGE = {
  deck: 0.29,
  cushion: 0.14,
  back: 0.17,
  lean: 0.17,
  /** the scatter cushions' colour when the seat cushions are off-white: a warm taupe */
  accent: 0xaa9a85,
  seatWidth: 0.66,
  /** a rattan piece's bound edges and a rope piece's cords, radius */
  binding: 0.013,
  cord: 0.007,
};
/** Where a garden lounge frame leaves room for its cushions. */
interface LoungeFrame {
  arm: number;
  backDepth: number;
  deckTop: number;
  /** the seat cushions' front edge */
  front: number;
}
/** The 'frame' garden sofa (the first): square aluminium tubes, louvres in its sides and back, a flat cap on each arm. */
function frameLounge(g: THREE.Object3D, item: GenItem): LoungeFrame {
  const {w, d, h} = item;
  const metal = gardenMetal(item);
  const post = 0.04;
  const arm = 0.07;
  const armTop = Math.min(0.6, h - 0.12);
  const backTop = h - 0.14;
  const backDepth = 0.055;
  const louvre = 0.035;
  const pitch = 0.065;
  const lowest = 0.1;
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - arm / 2);
    // the posts at the corners, the arm's flat cap, a rail along the foot of the side
    part(g, post, armTop - 0.02, post, metal, side * (w / 2 - post / 2), 0, d / 2 - post / 2, 0.004);
    part(g, post, backTop, post, metal, side * (w / 2 - post / 2), 0, -d / 2 + post / 2, 0.004);
    part(g, arm, 0.022, d, metal, x, armTop - 0.022, 0, 0.006);
    part(g, 0.02, 0.03, d - 2 * post, metal, side * (w / 2 - 0.02), lowest - 0.03, 0, 0.003);
    for (let y = lowest; y + louvre <= armTop - 0.04; y += pitch)
      part(g, 0.014, louvre, d - 2 * post, metal, side * (w / 2 - 0.02), y, 0, 0.003);
  }
  // the back: louvres across between the back posts, a top rail
  const across = w - 2 * post;
  for (let y = lowest; y + louvre <= backTop - 0.04; y += pitch)
    part(g, across, louvre, 0.014, metal, 0, y, -d / 2 + 0.02, 0.003);
  part(g, across, 0.03, post, metal, 0, backTop - 0.03, -d / 2 + post / 2, 0.004);
  // the deck under the cushions: a front rail and webbing on it
  const deckTop = LOUNGE.deck;
  part(g, w - 2 * post, 0.06, post, metal, 0, deckTop - 0.06, d / 2 - post / 2, 0.004);
  part(
    g,
    w - 2 * arm,
    0.02,
    d - backDepth - post,
    metal,
    0,
    deckTop - 0.03,
    (backDepth + post) / 2 - post,
    0.003,
  );
  return {arm, backDepth, deckTop, front: d / 2 - 0.01};
}
/** The darker cane a rattan piece's edges are bound with, smooth and a little glossy. */
function rattanBinding(item: GenItem): THREE.Material {
  const hex = item.color === 'oak' ? GARDEN.rattan : hexOf(item.color);
  return gardenPaint(shade(hex, 0.72), false);
}
/** Cane bound along a rattan block's edge: a round strand following `points`, bent at the corners. */
function bindEdge(g: THREE.Object3D, m: THREE.Material, points: THREE.Vector3[]): void {
  bentRod(g, m, LOUNGE.binding, points, 0.025);
}
/** The 'rattan' garden sofa: blocks of synthetic rattan with rounded edges bound in darker cane, on low anthracite feet. */
function rattanLounge(g: THREE.Object3D, item: GenItem): LoungeFrame {
  const {w, d, h} = item;
  const rattan = gardenRattan(item);
  const binding = rattanBinding(item);
  const feet = gardenPaint(GARDEN.anthracite, true);
  const foot = 0.05;
  const arm = 0.15;
  const backDepth = 0.15;
  const armTop = Math.min(0.62, h - 0.1);
  const backTop = h - 0.1;
  const deckTop = LOUNGE.deck + 0.01;
  const corner = 0.03;
  const edge = 0.012;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      part(g, 0.05, foot, 0.05, feet, sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06), 0.006);
  if (w > 1.6) part(g, 0.05, foot, 0.05, feet, 0, 0, 0, 0.006);
  for (const side of [-1, 1]) {
    part(g, arm, armTop - foot, d, rattan, side * (w / 2 - arm / 2), foot, 0, corner);
    // each arm bound up its front edges and back along its top
    for (const x of [side * (w / 2 - edge), side * (w / 2 - arm + edge)])
      bindEdge(g, binding, [
        new THREE.Vector3(x, foot + 0.01, d / 2 - edge),
        new THREE.Vector3(x, armTop - edge, d / 2 - edge),
        new THREE.Vector3(x, armTop - edge, -d / 2 + edge),
      ]);
  }
  const between = w - 2 * arm + 0.02;
  part(g, between, backTop - foot, backDepth, rattan, 0, foot, -d / 2 + backDepth / 2, corner);
  part(g, between, deckTop - foot, d - backDepth, rattan, 0, foot, backDepth / 2, 0.02);
  // the back's top edges and the seat's front edges bound across between the arms
  const inside = w / 2 - arm;
  for (const z of [-d / 2 + edge, -d / 2 + backDepth - edge])
    rod(g, [-inside, backTop - edge, z], [inside, backTop - edge, z], LOUNGE.binding, binding, 10);
  for (const y of [foot + edge, deckTop - edge])
    rod(g, [-inside, y, d / 2 - edge], [inside, y, d / 2 - edge], LOUNGE.binding, binding, 10);
  return {arm, backDepth, deckTop, front: d / 2};
}
/**
 * Rope strung criss-cross over a panel: cords on both diagonals `pitch` apart along the panel, one way laid over the other.
 * `at(u, v, over)` is the point on the panel `u` along and `v` up, `over` out of it.
 */
function ropeLattice(
  g: THREE.Object3D,
  m: THREE.Material,
  at: (u: number, v: number, over: number) => [number, number, number],
  length: number,
  height: number,
  pitch: number,
): void {
  const radius = LOUNGE.cord;
  for (const way of [1, -1]) {
    const over = way * radius * 0.7;
    // a cord along u − way·v = k, cut to the panel
    for (let k = -height; k <= length + height; k += pitch) {
      const from = way > 0 ? Math.max(0, -k) : Math.max(0, k - length);
      const to = way > 0 ? Math.min(height, length - k) : Math.min(height, k);
      if (to - from < 0.02) continue;
      const u = (v: number): number => (way > 0 ? k + v : k - v);
      rod(g, at(u(from), from, over), at(u(to), to, over), radius, m, 8);
    }
  }
}
/** The 'rope' garden sofa: an aluminium frame, sand rope strung criss-cross in its sides and back, teak flat on its arms. */
function ropeLounge(g: THREE.Object3D, item: GenItem): LoungeFrame {
  const {w, d, h} = item;
  const metal = gardenMetal(item);
  const rope = gardenRope();
  const teak = teakWood();
  const post = 0.035;
  const arm = 0.08;
  const armTop = Math.min(0.6, h - 0.12);
  const backTop = h - 0.13;
  const backDepth = 0.06;
  const low = 0.12;
  const pitch = 0.075;
  const sideTop = armTop - 0.055;
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - post / 2);
    part(g, post, armTop - 0.03, post, metal, x, 0, d / 2 - post / 2, 0.004);
    part(g, post, backTop, post, metal, x, 0, -d / 2 + post / 2, 0.004);
    part(g, post, 0.03, d - 2 * post, metal, x, low - 0.03, 0, 0.004);
    part(g, post, 0.025, d - 2 * post, metal, x, sideTop, 0, 0.004);
    // the rope across the side between its rails, and the teak arm over them
    const along = d - 2 * post;
    ropeLattice(
      g,
      rope,
      (u, v, over) => [x + side * over, low + v, -along / 2 + u],
      along,
      sideTop - low,
      pitch,
    );
    part(g, arm + 0.01, 0.03, d, teak, side * (w / 2 - (arm + 0.01) / 2), armTop - 0.03, 0, 0.008);
  }
  const across = w - 2 * post;
  const backZ = -d / 2 + post / 2;
  part(g, across, 0.03, post, metal, 0, low - 0.03, backZ, 0.004);
  part(g, across, 0.03, post, metal, 0, backTop - 0.03, backZ, 0.004);
  ropeLattice(
    g,
    rope,
    (u, v, over) => [-across / 2 + u, low + v, backZ - over],
    across,
    backTop - 0.03 - low,
    pitch,
  );
  const deckTop = LOUNGE.deck;
  part(g, across, 0.06, post, metal, 0, deckTop - 0.06, d / 2 - post / 2, 0.004);
  part(g, across, 0.02, d - 2 * post, rope, 0, deckTop - 0.025, 0, 0.004);
  return {arm, backDepth, deckTop, front: d / 2 - 0.01};
}
/** The 'teak' garden sofa: square legs, a seat rail, upright slats under a wide flat arm, a back of wide boards. */
function teakLounge(g: THREE.Object3D, item: GenItem): LoungeFrame {
  const {w, d, h} = item;
  const wood = gardenWood(item);
  const leg = 0.055;
  const arm = 0.11;
  const armTop = Math.min(0.6, h - 0.12);
  const backTop = h - 0.12;
  const backDepth = 0.06;
  const deckTop = LOUNGE.deck;
  const rail = 0.085;
  const railY = deckTop - rail;
  const legX = w / 2 - arm / 2;
  for (const side of [-1, 1]) {
    const x = side * legX;
    part(g, leg, armTop - 0.035, leg, wood, x, 0, d / 2 - leg / 2 - 0.03, 0.005);
    part(g, leg, backTop, leg, wood, x, 0, -d / 2 + leg / 2, 0.005);
    // the side rail under the seat, the arm flat over the legs and past the front one
    const between = d - leg - 0.03 - leg;
    const middle = (d / 2 - leg - 0.03 + (-d / 2 + leg)) / 2;
    part(g, leg * 0.7, rail, between, wood, x, railY, middle, 0.004);
    part(g, arm, 0.035, d, wood, side * (w / 2 - arm / 2), armTop - 0.035, 0, 0.01);
    // upright slats between the rail and the arm
    const slat = 0.03;
    const count = Math.max(3, Math.round(between / 0.075));
    for (let i = 0; i < count; i++) {
      const z = middle - between / 2 + ((i + 0.5) * between) / count;
      part(g, 0.02, armTop - 0.035 - deckTop, slat, wood, x, deckTop, z, 0.003);
    }
  }
  const across = 2 * legX - leg;
  part(g, across, rail, leg * 0.7, wood, 0, railY, d / 2 - leg / 2 - 0.03, 0.004);
  part(g, across, rail, leg * 0.7, wood, 0, railY, -d / 2 + leg / 2, 0.004);
  if (w > 1.6) part(g, 0.05, railY, 0.05, wood, 0, 0, d / 2 - leg / 2 - 0.04, 0.004);
  // the back: wide boards across with a gap between, the top one heavier
  const boards = Math.max(3, Math.round((backTop - deckTop) / 0.11));
  const gap = 0.018;
  const board = (backTop - deckTop - gap * (boards - 1)) / boards;
  for (let i = 0; i < boards; i++)
    part(g, across, board, 0.022, wood, 0, deckTop + i * (board + gap), -d / 2 + leg / 2, 0.004);
  part(g, across, 0.02, d - backDepth - 0.04, wood, 0, deckTop - 0.02, backDepth / 2 - 0.01, 0.003);
  return {arm: arm + 0.005, backDepth, deckTop, front: d / 2 - 0.01};
}
const LOUNGE_FRAMES = new Map<string, (g: THREE.Object3D, item: GenItem) => LoungeFrame>([
  ['frame', frameLounge],
  ['rattan', rattanLounge],
  ['rope', ropeLounge],
  ['teak', teakLounge],
]);
/** A garden sofa or armchair: its frame in its look, deep seat and back cushions on it, two scatter cushions on a sofa. */
function gardenLounge(g: THREE.Object3D, item: GenItem, armchair: boolean): void {
  const {w, d, h} = item;
  const look = LOUNGE_FRAMES.get(item.v ?? 'frame') ?? frameLounge;
  const frame = look(g, item);
  const cloth = gardenCloth(item);
  const inner = w - 2 * frame.arm;
  const seats = armchair ? 1 : Math.max(2, Math.round(inner / LOUNGE.seatWidth));
  const seatWidth = inner / seats;
  const seatBack = -d / 2 + frame.backDepth;
  for (let i = 0; i < seats; i++)
    sewn(
      g,
      'cushion',
      seatWidth - 0.008,
      LOUNGE.cushion,
      frame.front - seatBack,
      cloth,
      -inner / 2 + seatWidth * (i + 0.5),
      frame.deckTop,
      (frame.front + seatBack) / 2,
      {seed: 3 + i},
    );
  // the backs rest on the seat cushions' back, leaning against the frame
  const backBottom = frame.deckTop + LOUNGE.cushion - 0.04;
  const backHeight = h - backBottom - 0.02;
  const backZ = seatBack + LOUNGE.back / 2 + (backHeight / 2) * Math.sin(LOUNGE.lean) - 0.01;
  for (let i = 0; i < seats; i++)
    sewn(
      g,
      'back',
      seatWidth - 0.02,
      backHeight,
      LOUNGE.back,
      cloth,
      -inner / 2 + seatWidth * (i + 0.5),
      backBottom,
      backZ,
      {upright: true, lean: LOUNGE.lean, seed: 5 + i},
    );
  if (armchair || w < 1.5) return;
  const accent = item.color2
    ? gardenCloth({...item, color2: undefined})
    : realMaterials()
      ? surfaceMaterial('woven', LOUNGE.accent)
      : mat(LOUNGE.accent, 0.9);
  const seatTop = frame.deckTop + LOUNGE.cushion;
  const pillowZ = seatBack + LOUNGE.back + 0.1;
  // outdoor scatter cushions are 40 to 45 cm, smaller on a low back so they stay under its top
  const pillowSize = Math.min(0.45, h - seatTop + 0.06);
  pillowAt(g, accent, seatTop, -(inner / 2 - 0.25), pillowZ, 0.25, 2, pillowSize);
  pillowAt(g, accent, seatTop, inner / 2 - 0.25, pillowZ, -0.25, 3, pillowSize);
}
/** The 'rattan' garden coffee table: a rattan block, its edges bound in darker cane, a glass top laid on it. */
function rattanCoffeeTable(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const rattan = gardenRattan(item);
  const binding = rattanBinding(item);
  const feet = gardenPaint(GARDEN.anthracite, true);
  const foot = 0.03;
  const glassTop = 0.008;
  const edge = 0.012;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      part(g, 0.04, foot, 0.04, feet, sx * (w / 2 - 0.05), 0, sz * (d / 2 - 0.05), 0.005);
  const top = h - glassTop;
  part(g, w, top - foot, d, rattan, 0, foot, 0, 0.03);
  // the top's and the foot's edges bound all round
  for (const y of [top - edge, foot + edge]) {
    const x = w / 2 - edge;
    const z = d / 2 - edge;
    bindEdge(g, binding, [
      new THREE.Vector3(0, y, z),
      new THREE.Vector3(x, y, z),
      new THREE.Vector3(x, y, -z),
      new THREE.Vector3(-x, y, -z),
      new THREE.Vector3(-x, y, z),
      new THREE.Vector3(0.001, y, z),
    ]);
  }
  const glassPane = new THREE.Mesh(new RoundedBoxGeometry(w - 0.03, glassTop, d - 0.03, 2, 0.003), GLASS);
  glassPane.position.set(0, h - glassTop / 2, 0);
  g.add(glass(glassPane));
}
const GARDEN_COFFEE_TABLES = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['slatted', slattedGardenTable],
  ['stone', stoneGardenTable],
  ['rattan', rattanCoffeeTable],
  ['teak', teakGardenTable],
]);
// ---------- garden furniture: sun loungers and parasols ----------
// Sun loungers, their head at −z, their back raised there on a hinge and the bed flat to the foot at +z. The colour is
// the frame's ('oak': teak, natural rattan); the second colour the cushions' (or a sling's cloth). Looks: 'slatted' (the
// first: all wood, slats across a frame, a slatted back on a prop, two wheels at the head; a thin cushion once a cushion
// colour is chosen), 'sling' (bent aluminium tubes with outdoor cloth strung between them and a head pad), 'rattan' (one
// sculpted rattan body rising to its back, a thick cushion on it), 'cushioned' (a low aluminium tray on slim legs, a thick
// mattress over it and its back, a head pillow).
const LOUNGER = {
  /** the back's length, a share of the lounger's */
  back: 0.34,
  slat: 0.06,
  slatGap: 0.012,
  wheel: 0.085,
  pad: 0.05,
  /** a sling's cloth when no cushion colour is chosen: a warm taupe */
  sling: 0x8c8478,
};
/** A lounger's back: where it hinges (z), how long it is and how far it is raised from flat, radians. */
interface LoungerBack {
  hinge: number;
  length: number;
  angle: number;
}
/** The back that rises from a bed at `bedY` to the lounger's height, `thickness` standing on its face. */
function loungerBack(d: number, h: number, bedY: number, thickness: number): LoungerBack {
  const length = d * LOUNGER.back;
  const rise = THREE.MathUtils.clamp((h - bedY - thickness) / length, 0.15, 0.95);
  return {hinge: -d / 2 + length, length, angle: Math.asin(rise)};
}
/** A group at a lounger back's hinge, turned to its angle: −z runs up the back to the head, +y out of its face. */
function alongLoungerBack(g: THREE.Object3D, back: LoungerBack, y: number): THREE.Group {
  const group = new THREE.Group();
  group.position.set(0, y, back.hinge);
  group.rotation.x = back.angle;
  g.add(group);
  return group;
}
/** Where a point `along` the back and `out` of its face lies in the lounger: [y above the hinge, z]. */
function onLoungerBack(back: LoungerBack, along: number, out: number): [number, number] {
  const sin = Math.sin(back.angle);
  const cos = Math.cos(back.angle);
  return [along * sin + out * cos, back.hinge - along * cos + out * sin];
}
/** The 'slatted' sun lounger (the first). */
function slattedLounger(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = gardenWood(item);
  const rubber = mat(0x26272a, 0.8);
  const rail = 0.035;
  const railHeight = 0.09;
  const slatThickness = 0.022;
  const bedTop = Math.min(0.34, h - 0.3);
  const railTop = bedTop - slatThickness;
  const railBottom = railTop - railHeight;
  const wheelWidth = 0.03;
  const railX = w / 2 - wheelWidth - 0.012 - rail / 2;
  const span = 2 * railX + rail;
  const back = loungerBack(d, h, railTop, slatThickness + LOUNGER.pad + 0.005);
  for (const side of [-1, 1]) {
    const x = side * railX;
    part(g, rail, railHeight, d - 0.02, wood, x, railBottom, 0, 0.004);
    // the legs at the foot, the wheel's bracket and the wheel at the head
    part(g, 0.05, railBottom + 0.01, 0.05, wood, side * (railX - 0.008), 0, d / 2 - 0.07, 0.005);
    part(
      g,
      rail,
      railBottom - LOUNGER.wheel + 0.02,
      0.06,
      wood,
      x,
      LOUNGER.wheel - 0.01,
      -d / 2 + 0.1,
      0.004,
    );
    const wheelX = side * (w / 2 - wheelWidth / 2);
    cyl(g, LOUNGER.wheel, wheelWidth, rubber, wheelX, LOUNGER.wheel, -d / 2 + 0.1, {axis: 'x', seg: 28});
    cyl(g, LOUNGER.wheel * 0.62, wheelWidth + 0.004, wood, wheelX, LOUNGER.wheel, -d / 2 + 0.1, {
      axis: 'x',
      seg: 24,
    });
  }
  rod(g, [-railX, LOUNGER.wheel, -d / 2 + 0.1], [railX, LOUNGER.wheel, -d / 2 + 0.1], 0.01, rubber, 10);
  for (const z of [d / 2 - 0.07, back.hinge + 0.02, -d / 2 + 0.03])
    part(g, span - 2 * rail, 0.06, 0.03, wood, 0, railTop - 0.065, z, 0.003);
  // the bed's slats from the hinge to the foot
  const bedLength = d / 2 - 0.015 - back.hinge;
  const count = Math.max(6, Math.round(bedLength / (LOUNGER.slat + LOUNGER.slatGap)));
  const slat = (bedLength - LOUNGER.slatGap * (count - 1)) / count;
  for (let i = 0; i < count; i++)
    part(
      g,
      span,
      slatThickness,
      slat,
      wood,
      0,
      railTop,
      back.hinge + slat / 2 + i * (slat + LOUNGER.slatGap),
      0.004,
    );
  // the back: two rails under slats across, a prop under it standing on the side rails
  const raised = alongLoungerBack(g, back, railTop);
  const backLength = back.length - 0.02;
  for (const side of [-1, 1])
    part(raised, rail, 0.04, backLength, wood, side * railX, -0.04, -backLength / 2, 0.004);
  const backCount = Math.max(5, Math.round(backLength / (LOUNGER.slat + LOUNGER.slatGap)));
  const backSlat = (backLength - LOUNGER.slatGap * (backCount - 1)) / backCount;
  for (let i = 0; i < backCount; i++)
    part(
      raised,
      span,
      slatThickness,
      backSlat,
      wood,
      0,
      0,
      -backSlat / 2 - i * (backSlat + LOUNGER.slatGap),
      0.004,
    );
  const [propY, propZ] = onLoungerBack(back, back.length * 0.6, -0.04);
  for (const side of [-1, 1])
    strut(
      g,
      wood,
      0.025,
      0.02,
      new THREE.Vector3(side * (railX - rail), railTop, propZ + 0.16),
      new THREE.Vector3(side * (railX - rail), railTop + propY, propZ),
    );
  if (!item.color2) return;
  const cloth = gardenCloth(item);
  sewn(
    g,
    'cushion',
    span - 0.02,
    LOUNGER.pad,
    bedLength - 0.01,
    cloth,
    0,
    bedTop,
    back.hinge + bedLength / 2,
    {seed: 3},
  );
  sewn(
    raised,
    'cushion',
    span - 0.02,
    LOUNGER.pad,
    backLength - 0.02,
    cloth,
    0,
    slatThickness,
    -backLength / 2,
    {
      seed: 4,
    },
  );
}
/** The 'sling' sun lounger: bent aluminium tubes, outdoor cloth strung between them, a pad for the head. */
function slingLounger(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const metal = gardenMetal(item);
  const cloth = item.color2
    ? gardenCloth(item)
    : realMaterials()
      ? surfaceMaterial('woven', LOUNGER.sling)
      : mat(LOUNGER.sling, 0.9);
  const tube = 0.014;
  const bedY = Math.min(0.36, h - 0.3);
  const x = w / 2 - tube;
  const back = loungerBack(d, h, bedY, 0.075);
  const footZ = d / 2 - 0.05;
  const [topY, topZ] = onLoungerBack(back, back.length - tube, 0);
  for (const side of [-1, 1]) {
    const sx = side * x;
    // one tube from the floor at the foot, along the bed and up the back; a leg slanting from the floor at the head
    bentRod(
      g,
      metal,
      tube,
      [
        new THREE.Vector3(sx, 0.01, footZ),
        new THREE.Vector3(sx, bedY, footZ - 0.04),
        new THREE.Vector3(sx, bedY, back.hinge),
        new THREE.Vector3(sx, bedY + topY, topZ),
      ],
      0.06,
    );
    rod(g, [sx, 0.01, -d / 2 + 0.16], [sx, bedY - 0.01, back.hinge - 0.04], tube, metal, 12);
  }
  rod(g, [-x, bedY, footZ - 0.04], [x, bedY, footZ - 0.04], tube, metal, 12);
  rod(g, [-x, bedY, back.hinge], [x, bedY, back.hinge], tube, metal, 12);
  rod(g, [-x, bedY + topY, topZ], [x, bedY + topY, topZ], tube, metal, 12);
  rod(g, [-x, 0.12, -d / 2 + 0.2], [x, 0.12, -d / 2 + 0.2], tube * 0.8, metal, 10);
  // the cloth, flat along the bed and up the back
  const clothWidth = 2 * x - 0.02;
  const bedLength = footZ - 0.06 - back.hinge;
  part(g, clothWidth, 0.006, bedLength, cloth, 0, bedY - 0.004, back.hinge + bedLength / 2, 0.002);
  const raised = alongLoungerBack(g, back, bedY);
  part(raised, clothWidth, 0.006, back.length - 0.03, cloth, 0, -0.004, -(back.length - 0.03) / 2, 0.002);
  sewn(raised, 'cushion', clothWidth * 0.7, 0.06, 0.2, cloth, 0, 0.002, -back.length + 0.14, {seed: 5});
}
/** The 'rattan' sun lounger: one rattan body, flat to the foot and rising to its back, a thick cushion over both. */
function rattanLounger(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const rattan = gardenRattan(item);
  const feet = gardenPaint(GARDEN.anthracite, true);
  const cloth = gardenCloth(item);
  const foot = 0.04;
  const bevel = 0.02;
  const cushion = 0.09;
  const bedY = Math.min(0.3, h - 0.35);
  const back = loungerBack(d, h, bedY, cushion + 0.01);
  const [topY, topZ] = onLoungerBack(back, back.length, 0);
  // the body's side: along the floor, up at the foot, flat to the hinge, up the back, down at the head
  const outline = new THREE.Shape();
  const head = -d / 2 + bevel;
  outline.moveTo(d / 2 - bevel, foot + bevel);
  outline.lineTo(d / 2 - bevel, bedY - bevel);
  outline.lineTo(back.hinge, bedY - bevel);
  outline.lineTo(Math.max(head, topZ), bedY + topY - bevel);
  outline.lineTo(head, bedY + topY - bevel);
  outline.lineTo(head, foot + bevel);
  outline.lineTo(d / 2 - bevel, foot + bevel);
  const body = new THREE.ExtrudeGeometry(outline, {
    depth: w - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 8,
  });
  body.rotateY(-Math.PI / 2);
  body.translate(w / 2 - bevel, 0, 0);
  const mesh = new THREE.Mesh(body, rattan);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      part(g, 0.05, foot, 0.05, feet, sx * (w / 2 - 0.08), 0, sz * (d / 2 - 0.1), 0.006);
  const bedLength = d / 2 - back.hinge - 0.01;
  sewn(g, 'cushion', w - 0.06, cushion, bedLength, cloth, 0, bedY, back.hinge + bedLength / 2, {seed: 3});
  const raised = alongLoungerBack(g, back, bedY);
  sewn(
    raised,
    'cushion',
    w - 0.06,
    cushion,
    back.length - 0.04,
    cloth,
    0,
    0,
    -(back.length - 0.04) / 2 - 0.02,
    {
      seed: 4,
    },
  );
}
/** The 'cushioned' sun lounger: a low aluminium tray on slim legs, a mattress over it and its back, a head pillow. */
function cushionedLounger(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const metal = gardenMetal(item);
  const cloth = gardenCloth(item);
  const side = 0.03;
  const trayTop = Math.min(0.24, h - 0.4);
  const trayHeight = 0.1;
  const mattress = 0.11;
  const back = loungerBack(d, h, trayTop, mattress + 0.03);
  // the tray: a frame all round with a deck in it, on four slim legs set in
  for (const sx of [-1, 1])
    part(g, side, trayHeight, d, metal, sx * (w / 2 - side / 2), trayTop - trayHeight, 0, 0.004);
  for (const sz of [-1, 1])
    part(g, w - 2 * side, trayHeight, side, metal, 0, trayTop - trayHeight, sz * (d / 2 - side / 2), 0.004);
  part(g, w - 2 * side, 0.015, d - 2 * side, metal, 0, trayTop - 0.04, 0, 0.003);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      part(g, 0.035, trayTop - trayHeight, 0.035, metal, sx * (w / 2 - 0.07), 0, sz * (d / 2 - 0.09), 0.004);
  // the back: a thin aluminium frame on its hinge, a mattress folding up over it
  const raised = alongLoungerBack(g, back, trayTop - 0.02);
  part(raised, w - 2 * side, 0.025, back.length - 0.03, metal, 0, 0, -(back.length - 0.03) / 2 - 0.01, 0.004);
  const bedLength = d / 2 - side - back.hinge;
  sewn(g, 'cushion', w - 0.05, mattress, bedLength, cloth, 0, trayTop - 0.02, back.hinge + bedLength / 2, {
    seed: 3,
  });
  sewn(
    raised,
    'cushion',
    w - 0.05,
    mattress,
    back.length - 0.05,
    cloth,
    0,
    0.02,
    -(back.length - 0.05) / 2 - 0.02,
    {
      seed: 4,
    },
  );
  sewn(raised, 'pillow', w * 0.55, 0.08, 0.22, cloth, 0, 0.02 + mattress - 0.01, -back.length + 0.16, {
    seed: 6,
  });
}
const SUN_LOUNGERS = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['slatted', slattedLounger],
  ['sling', slingLounger],
  ['rattan', rattanLounger],
  ['cushioned', cushionedLounger],
]);
// Parasols: 'market' (the first: a teak pole on a round stone base, eight ribs under an octagonal canopy with a valance, a
// finial on top) and 'cantilever' (an anthracite mast on a cross base to one side, its arm curving over to hang a square
// canopy above the middle). The colour is the canopy's: outdoor canvas, seen from both sides.
const PARASOL = {valance: 0.13, sag: 0.035, pole: 0.022, rib: 0.006};
/** The canopy's canvas in the item's colour (its own fabric when it was given one); its geometry has both sides. */
function parasolCanvas(item: GenItem): THREE.Material {
  const hex = hexOf(item.color);
  if (!realMaterials()) return mat(hex, 0.9);
  const own = isSurface(item.tex) && SURFACES[item.tex].kind === 'fabric' ? item.tex : 'woven';
  return surfaceMaterial(own, hex);
}
/**
 * A canopy: panels from its apex down to each pair of neighbouring rim points, sagging a little between the ribs, and a
 * valance hanging from the rim all round. `rim` runs round the canopy in x–z. Each face is there twice, turned both ways,
 * so the canvas is seen from above and from below in its surface's own material.
 */
function canopyGeometry(rim: [number, number][], apexY: number, rimY: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const rows = 6;
  const columns = 6;
  const pointAt = (i: number, t: number, s: number): [number, number, number] => {
    const [ax, az] = rim[i];
    const [bx, bz] = rim[(i + 1) % rim.length];
    const x = (ax + (bx - ax) * s) * t;
    const z = (az + (bz - az) * s) * t;
    const sag = PARASOL.sag * Math.sin(Math.PI * s) * t;
    return [x, apexY + (rimY - apexY) * t - sag, z];
  };
  for (let i = 0; i < rim.length; i++)
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < columns; c++) {
        const t0 = r / rows;
        const t1 = (r + 1) / rows;
        const s0 = c / columns;
        const s1 = (c + 1) / columns;
        const a = pointAt(i, t0, s0);
        const b = pointAt(i, t1, s0);
        const e = pointAt(i, t1, s1);
        const f = pointAt(i, t0, s1);
        positions.push(...a, ...b, ...e, ...a, ...e, ...f);
        positions.push(...a, ...e, ...b, ...a, ...f, ...e);
      }
  // the valance: straight down from the rim's edges
  for (let i = 0; i < rim.length; i++) {
    const [ax, az] = rim[i];
    const [bx, bz] = rim[(i + 1) % rim.length];
    const bottom = rimY - PARASOL.valance;
    positions.push(ax, rimY, az, ax, bottom, az, bx, bottom, bz, ax, rimY, az, bx, bottom, bz, bx, rimY, bz);
    positions.push(ax, rimY, az, bx, bottom, bz, ax, bottom, az, ax, rimY, az, bx, rimY, bz, bx, bottom, bz);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}
/** The canopy over (x, z): its canvas, and ribs under it from the hub to each rim point. */
function canopy(
  g: THREE.Object3D,
  canvas: THREE.Material,
  ribs: THREE.Material,
  rim: [number, number][],
  apexY: number,
  rimY: number,
): void {
  const mesh = new THREE.Mesh(canopyGeometry(rim, apexY, rimY), canvas);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  for (const [x, z] of rim)
    rod(g, [0, apexY - 0.03, 0], [x * 0.98, rimY - 0.012, z * 0.98], PARASOL.rib, ribs, 6);
}
/** The 'market' parasol (the first). */
function marketParasol(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const canvas = parasolCanvas(item);
  const wood = teakWood();
  const metal = gardenPaint(GARDEN.anthracite, true);
  const stone = realMaterials() ? surfaceMaterial('graniteGrey', null) : mat(0x6d6e70, 0.5);
  const radius = Math.min(w, d) / 2 - 0.01;
  const apexY = h - 0.1;
  const rimY = apexY - radius * 0.34;
  cyl(g, 0.25, 0.07, stone, 0, 0, 0, {seg: 40});
  cyl(g, 0.045, 0.1, metal, 0, 0.07, 0, {seg: 20});
  cyl(g, PARASOL.pole, apexY - 0.07, wood, 0, 0.07, 0, {seg: 16});
  const rim: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const angle = Math.PI / 8 + (i * Math.PI) / 4;
    rim.push([
      radius * Math.cos(angle) * (w / Math.min(w, d)),
      radius * Math.sin(angle) * (d / Math.min(w, d)),
    ]);
  }
  canopy(g, canvas, wood, rim, apexY, rimY);
  // the runner on the pole and the stretchers from it to the ribs
  const runnerY = rimY - 0.45;
  cyl(g, 0.035, 0.08, wood, 0, runnerY - 0.04, 0, {seg: 16});
  for (const [x, z] of rim)
    rod(g, [0, runnerY, 0], [x * 0.45, apexY + (rimY - apexY) * 0.45 - 0.02, z * 0.45], 0.005, wood, 6);
  // the finial
  cyl(g, 0.03, 0.04, wood, 0, apexY - 0.005, 0, {seg: 16});
  cyl(g, 0.012, h - apexY - 0.035, wood, 0, apexY + 0.035, 0, {seg: 12, rb: 0.028});
}
/** The 'cantilever' parasol: its mast just outside the canopy's edge, the canopy over the rest of the footprint. */
function cantileverParasol(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const canvas = parasolCanvas(item);
  const metal = gardenPaint(GARDEN.anthracite, true);
  const reach = 0.3;
  const mastX = -w / 2 + reach;
  const apexY = h - 0.14;
  // the canopy from just past the mast to the far side, the whole depth
  const canopyFrom = mastX + 0.06;
  const middle = (canopyFrom + w / 2) / 2;
  const half = (w / 2 - canopyFrom) / 2;
  const rimY = apexY - Math.min(half, d / 2) * 0.3;
  // the cross base, weighted with a slab
  for (const turn of [Math.PI / 4, -Math.PI / 4]) {
    const beam = new THREE.Group();
    beam.position.set(mastX, 0, 0);
    beam.rotation.y = turn;
    g.add(beam);
    part(beam, 2 * reach * Math.SQRT2 - 0.02, 0.07, 0.07, metal, 0, 0, 0, 0.006);
  }
  const slab = realMaterials() ? surfaceMaterial('concrete', null) : mat(0x9a9894, 0.8);
  part(g, 0.4, 0.05, 0.4, slab, mastX, 0.07, 0, 0.01);
  // the mast, its arm curving over to above the canopy's middle, and the drop to the canopy's hub
  part(g, 0.07, apexY - 0.02, 0.07, metal, mastX, 0.12, 0, 0.012);
  bentRod(
    g,
    metal,
    0.028,
    [
      new THREE.Vector3(mastX, apexY - 0.3, 0),
      new THREE.Vector3(mastX, apexY + 0.1, 0),
      new THREE.Vector3(middle, apexY + 0.1, 0),
      new THREE.Vector3(middle, apexY - 0.02, 0),
    ],
    0.25,
  );
  // a rectangular canopy, its ribs to the corners and the middles of its sides
  const holder = new THREE.Group();
  holder.position.x = middle;
  g.add(holder);
  const x = half - 0.01;
  const z = d / 2 - 0.01;
  const rim: [number, number][] = [
    [x, 0],
    [x, z],
    [0, z],
    [-x, z],
    [-x, 0],
    [-x, -z],
    [0, -z],
    [x, -z],
  ];
  canopy(holder, canvas, metal, rim, apexY, rimY);
}
const PARASOLS = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['market', marketParasol],
  ['cantilever', cantileverParasol],
]);
// ---------- desks in the styles ----------
// Desks: 'office' (the first: steel side frames and a case of drawers, drawn as before), 'writing' (Scandinavian: a top with
// rounded corners on splayed tapering legs, a slim drawer in the apron pulled by a leather tab), 'waterfall' (minimal: one
// thick slab folding down into both sides, a handleless drawer slung under it, a cable slot along the back), 'bureau'
// (neoclassic: a moulded top with a leather writing surface edged in gilt, three panelled drawers with brass knobs between
// leg blocks with brass rosettes, fluted tapering legs on brass sabots), 'steel' (loft: a top of thick planks on a black steel
// frame, a shelf low down, a cross brace at the back). The wood is the item's colour.
const DESK = {
  legInset: 0.06,
  apron: 0.085,
  leather: 0x2f4537,
  tab: 0x8a5a36,
  shadow: 0x1b1a19,
};
const deskShadow = (): THREE.Material => mat(DESK.shadow, 0.7);
/** A flat bar from `from` to `to`, `width` across and `thickness` thick: its broad side faces ±z while it runs in x and y. */
function strut(
  g: THREE.Object3D,
  m: THREE.Material,
  width: number,
  thickness: number,
  from: THREE.Vector3,
  to: THREE.Vector3,
): void {
  const run = to.clone().sub(from);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(width, run.length(), thickness), m);
  bar.position.copy(from).add(to).multiplyScalar(0.5);
  bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), run.normalize());
  bar.castShadow = bar.receiveShadow = true;
  g.add(bar);
}
/** A fluted leg `height` tall, tapering from `top` to `foot` (radii) down to a brass sabot, a collar under its top, at (x, z). */
function flutedLeg(
  g: THREE.Object3D,
  m: THREE.Material,
  height: number,
  top: number,
  foot: number,
  x: number,
  z: number,
): void {
  const sabot = 0.045;
  const shaft = height - sabot;
  const geometry = flutedColumn(top, shaft, 10, Math.min(0.004, top * 0.12));
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const narrowing = (foot + ((top - foot) * positions.getY(i)) / shaft) / top;
    positions.setX(i, positions.getX(i) * narrowing);
    positions.setZ(i, positions.getZ(i) * narrowing);
  }
  geometry.computeVertexNormals();
  const leg = new THREE.Mesh(geometry, m);
  leg.position.set(x, sabot, z);
  leg.castShadow = leg.receiveShadow = true;
  g.add(leg);
  cyl(g, top * 1.2, 0.016, m, x, height - 0.045, z, {seg: 24});
  cyl(g, foot * 1.08, sabot, brass(), x, 0, z, {rb: foot * 0.9, seg: 24});
}
/** A round leg tapering from radius `top` at `from` (its top) to `foot` at `to` (on the floor). */
function taperedLeg(
  g: THREE.Object3D,
  m: THREE.Material,
  top: number,
  foot: number,
  from: THREE.Vector3,
  to: THREE.Vector3,
): void {
  const run = from.clone().sub(to);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(top, foot, run.length(), 18), m);
  leg.position.copy(from).add(to).multiplyScalar(0.5);
  leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), run.normalize());
  leg.castShadow = leg.receiveShadow = true;
  g.add(leg);
}
/** A Scandinavian writing desk: a top with rounded corners, an apron with a slim drawer pulled by a leather tab, splayed legs. */
function writingDesk(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = mat(hexOf(item.color), 0.55);
  const top = 0.025;
  roundSlab(g, wood, w, d, top, 0.035, 0, h - top, 0);
  const inset = DESK.legInset;
  const apron = DESK.apron;
  const apronBottom = h - top - apron;
  part(g, w - 2 * inset, apron, d - 2 * inset, wood, 0, apronBottom, 0, 0.004);
  // the drawer's front flush in the apron's, a thin shadow round it
  const front = d / 2 - inset;
  const drawerWidth = Math.min(0.62, (w - 2 * inset) * 0.55);
  const drawerHeight = apron - 0.02;
  const drawerBottom = apronBottom + 0.01;
  part(
    g,
    drawerWidth + 0.006,
    drawerHeight + 0.006,
    0.001,
    deskShadow(),
    0,
    drawerBottom - 0.003,
    front + 0.0005,
    0.0004,
  );
  part(g, drawerWidth, drawerHeight, 0.004, wood, 0, drawerBottom, front + 0.002, 0.001);
  // the tab: a strip of leather riveted on, hanging below the drawer
  const tab = realMaterials() ? surfaceMaterial('leather', DESK.tab) : mat(DESK.tab, 0.5);
  part(g, 0.032, 0.05, 0.005, tab, 0, drawerBottom - 0.018, front + 0.0065, 0.002);
  cyl(g, 0.0045, 0.003, brass(), 0, drawerBottom + 0.018, front + 0.0105, {axis: 'z', seg: 12});
  // the legs: their tops under the apron's corners, their feet splayed out towards the desk's corners
  const legX = w / 2 - inset - 0.03;
  const legZ = d / 2 - inset - 0.03;
  const spread = 0.035;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      taperedLeg(
        g,
        wood,
        0.027,
        0.016,
        new THREE.Vector3(sx * legX, apronBottom + 0.002, sz * legZ),
        // the foot's rim, tilted, stays on the floor
        new THREE.Vector3(sx * (legX + spread), 0.002, sz * (legZ + spread)),
      );
}
/** A minimal desk: one thick slab folding down into both sides, a handleless drawer slung under it, a cable slot at the back. */
function waterfallDesk(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const colour = hexOf(item.color);
  const wood = mat(colour, 0.5);
  const slab = 0.04;
  part(g, w, slab, d, wood, 0, h - slab, 0, 0.004);
  for (const side of [-1, 1]) part(g, slab, h - slab, d, wood, side * (w / 2 - slab / 2), 0, 0, 0.004);
  const drawerWidth = Math.min(0.5, (w - 2 * slab) * 0.38);
  const drawerHeight = 0.095;
  const drawerX = w / 2 - slab - drawerWidth / 2;
  const drawerBottom = h - slab - drawerHeight;
  const drawerFront = d / 2 - 0.05;
  part(
    g,
    drawerWidth,
    drawerHeight,
    d - 0.1,
    mat(shade(colour, 0.88), 0.55),
    drawerX,
    drawerBottom,
    -0.05,
    0.003,
  );
  part(g, drawerWidth, drawerHeight - 0.004, 0.018, wood, drawerX, drawerBottom, drawerFront - 0.009, 0.002);
  part(g, drawerWidth, 0.004, 0.012, deskShadow(), drawerX, h - slab - 0.004, drawerFront - 0.008, 0.001);
  part(g, Math.min(0.9, w * 0.5), 0.0012, 0.035, deskShadow(), 0, h - 0.0006, -d / 2 + 0.07, 0.0005);
}
/** A neoclassic bureau: a moulded top inlaid with leather, three drawers between leg blocks, fluted legs on brass sabots. */
function bureau(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const colour = hexOf(item.color);
  const wood = mat(colour, 0.45);
  const top = 0.026;
  const moulding = 0.016;
  part(g, w, top, d, wood, 0, h - top, 0, 0.01);
  part(g, w - 0.022, moulding, d - 0.022, wood, 0, h - top - moulding, 0, 0.006);
  // the writing surface: leather set in the top, a gilt line tooled round it
  const leather = realMaterials() ? surfaceMaterial('leather', DESK.leather) : mat(DESK.leather, 0.5);
  const border = Math.min(0.08, d * 0.12);
  const leatherWidth = w - 2 * border;
  const leatherDepth = d - 2 * border;
  part(g, leatherWidth, 0.0012, leatherDepth, leather, 0, h - 0.0004, 0, 0.0004);
  const line = 0.003;
  const lineInset = 0.014;
  for (const side of [-1, 1]) {
    const lineZ = side * (leatherDepth / 2 - lineInset);
    const lineX = side * (leatherWidth / 2 - lineInset);
    part(g, leatherWidth - 2 * lineInset, 0.0014, line, brass(), 0, h - 0.0003, lineZ, 0.0003);
    part(g, line, 0.0014, leatherDepth - 2 * lineInset, brass(), lineX, h - 0.0003, 0, 0.0003);
  }
  // the apron, a block over each leg with a brass rosette on its face, three panelled drawers in front between them
  const inset = 0.045;
  const block = 0.075;
  const apron = 0.13;
  const apronBottom = h - top - moulding - apron;
  part(g, w - 2 * inset, apron, d - 2 * inset, mat(shade(colour, 0.86), 0.55), 0, apronBottom, 0, 0.003);
  const blockX = w / 2 - inset - block / 2 + 0.004;
  const blockZ = d / 2 - inset - block / 2 + 0.004;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      part(g, block, apron, block, wood, sx * blockX, apronBottom, sz * blockZ, 0.004);
      flutedLeg(g, wood, apronBottom, 0.03, 0.019, sx * blockX, sz * blockZ);
    }
  const faceZ = blockZ + block / 2;
  for (const sx of [-1, 1])
    cyl(g, 0.017, 0.006, brass(), sx * blockX, apronBottom + apron / 2, faceZ + 0.003, {axis: 'z', seg: 24});
  const x0 = -blockX + block / 2;
  const span = 2 * (blockX - block / 2);
  const widths = [span * 0.3, span * 0.4, span * 0.3];
  let left = x0;
  for (const width of widths) {
    const drawer: CaseFront = {
      x: left + width / 2,
      y: apronBottom + CASE.gap,
      w: width - 2 * CASE.gap,
      h: apron - 2 * CASE.gap,
      drawer: true,
      hinge: 1,
    };
    // set back a little between the blocks, the knobs inside the desk's depth
    fieldFront(g, wood, drawer, d / 2 - inset + CASE.frontThickness / 2 - 0.014, true);
    left += width;
  }
}
/** A loft desk: a top of thick planks on a black steel frame, a shelf low down, a cross brace at the back. */
function steelDesk(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = mat(hexOf(item.color), 0.55);
  const steel = blackSteel();
  const top = 0.045;
  const planks = Math.max(2, Math.round(d / 0.22));
  const plankDepth = d / planks;
  for (let i = 0; i < planks; i++)
    part(g, w, top, plankDepth - 0.003, wood, 0, h - top, -d / 2 + plankDepth * (i + 0.5), 0.004);
  const bar = 0.04;
  const inset = 0.03;
  const legX = w / 2 - inset - bar / 2;
  const legZ = d / 2 - inset - bar / 2;
  const railTop = h - top;
  const rail = 0.035;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) part(g, bar, railTop, bar, steel, sx * legX, 0, sz * legZ, 0.003);
  const shelfRail = 0.12;
  for (const y of [railTop - rail, shelfRail]) {
    for (const side of [-1, 1]) {
      part(g, w - 2 * inset, rail, 0.02, steel, 0, y, side * (legZ + bar / 2 - 0.01), 0.002);
      part(g, 0.02, rail, d - 2 * inset, steel, side * (legX + bar / 2 - 0.01), y, 0, 0.002);
    }
  }
  part(g, 2 * legX - bar, 0.025, 2 * legZ - bar, wood, 0, shelfRail + rail, 0, 0.003);
  const braceZ = -legZ;
  const braceX = legX - bar / 2;
  const low = shelfRail + rail;
  const high = railTop - rail;
  strut(
    g,
    steel,
    0.025,
    0.006,
    new THREE.Vector3(-braceX, low, braceZ),
    new THREE.Vector3(braceX, high, braceZ),
  );
  strut(
    g,
    steel,
    0.025,
    0.006,
    new THREE.Vector3(braceX, low, braceZ),
    new THREE.Vector3(-braceX, high, braceZ),
  );
}
const DESK_STYLES = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['writing', writingDesk],
  ['waterfall', waterfallDesk],
  ['bureau', bureau],
  ['steel', steelDesk],
]);
// ---------- office chairs ----------
// Office chairs: 'mesh' (the first: a task chair, a mesh back in a frame over a lumbar pad, an upholstered seat, arms on
// posts, on a black five-star base), 'executive' (a high back and a seat of leather stitched in channels, polished loop arms
// padded in leather, a polished aluminium base), 'shell' (Scandinavian: one upholstered tub, its back sweeping round into
// the arms, on an oak four-star base), 'ribbed' (minimal: a ribbed leather pad slung between polished aluminium side
// rails, slim arms). The fabric or the leather is the item's colour; every one swivels on twin-wheel casters.
const OFFICE_CHAIR = {
  seat: 0.47,
  wheel: 0.024,
  plastic: 0x1d1e20,
};
let aluminiumMaterial: THREE.MeshPhysicalMaterial | null = null;
/** Polished aluminium, as a chair's base. */
function polishedAluminium(): THREE.MeshPhysicalMaterial {
  aluminiumMaterial ??= new THREE.MeshPhysicalMaterial({color: 0xd2d5d9, metalness: 1, roughness: 0.2});
  return aluminiumMaterial;
}
const chairPlastic = (): THREE.Material => mat(OFFICE_CHAIR.plastic, 0.45);
/** Leather in a colour: aged leather in a brown it takes, a plain dyed one in any other (agedLeatherTakes). */
function leatherIn(colour: number): THREE.Material {
  if (!realMaterials()) return mat(colour, 0.5);
  return surfaceMaterial(agedLeatherTakes(colour) ? 'leatherAged' : 'leather', colour);
}
/** A spoke of a chair's base along +x from 0 to `length`: `hub` and `tip` its [width, height], its underside arching up
 * by `rise` towards the hub, its bottom at the tip at y 0. */
function spokeGeometry(length: number, hub: Flat, tip: Flat, rise: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(length, 1, 1, 10, 1, 1);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const along = (positions.getX(i) + length / 2) / length;
    const width = hub[0] + (tip[0] - hub[0]) * along;
    const height = hub[1] + (tip[1] - hub[1]) * along;
    const arch = rise * (1 - along) * (1 - along);
    positions.setXYZ(
      i,
      positions.getX(i) + length / 2,
      (positions.getY(i) + 0.5) * height + arch,
      positions.getZ(i) * width,
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}
/** A twin-wheel caster at (x, z), turned by `angle`: two wheels under a hood, a stem up to the spoke. */
function caster(g: THREE.Object3D, m: THREE.Material, x: number, z: number, angle: number): void {
  const wheel = OFFICE_CHAIR.wheel;
  const holder = new THREE.Group();
  holder.position.set(x, 0, z);
  holder.rotation.y = -angle;
  for (const side of [-1, 1]) cyl(holder, wheel, 0.013, m, 0, wheel, side * 0.012, {axis: 'z', seg: 20});
  part(holder, 0.05, 0.02, 0.012, m, -0.006, wheel + 0.008, 0, 0.005);
  cyl(holder, 0.007, 0.022, m, 0, wheel * 2, 0, {seg: 10});
  g.add(holder);
}
/** A chair's swivel base: `spokes` spokes of `m` round a hub out to `radius`, a caster under each; the spokes' tops' height. */
function starBase(
  g: THREE.Object3D,
  m: THREE.Material,
  radius: number,
  spokes: number,
  turn = Math.PI / 2,
): number {
  const tipBottom = OFFICE_CHAIR.wheel * 2 + 0.018;
  const hubHeight = 0.04 + 0.03;
  for (let i = 0; i < spokes; i++) {
    const angle = turn + (i * Math.PI * 2) / spokes;
    const spoke = new THREE.Mesh(spokeGeometry(radius, [0.05, 0.04], [0.032, 0.024], 0.03), m);
    spoke.position.y = tipBottom;
    spoke.rotation.y = -angle;
    spoke.castShadow = spoke.receiveShadow = true;
    g.add(spoke);
    const reach = radius - 0.016;
    caster(g, chairPlastic(), Math.cos(angle) * reach, Math.sin(angle) * reach, angle);
  }
  cyl(g, 0.05, hubHeight, m, 0, tipBottom, 0, {rb: 0.055, seg: 28});
  return tipBottom + hubHeight;
}
/** The gas lift from the hub at `from` up to the seat's mechanism at `to`: a sleeve, a ring, the mechanism under the seat. */
function chairColumn(g: THREE.Object3D, m: THREE.Material, from: number, to: number): void {
  cyl(g, 0.028, to - from, m, 0, from, 0, {seg: 24});
  cyl(g, 0.033, 0.012, m, 0, from + (to - from) * 0.55, 0, {seg: 24});
  part(g, 0.24, 0.05, 0.25, chairPlastic(), 0, to, 0.01, 0.012);
  // the lever under the right of the seat
  cyl(g, 0.006, 0.12, chairPlastic(), 0.15, to + 0.02, 0.04, {axis: 'x', seg: 10});
}
/** A tube of radius r through the points, round its corners (a chair's arm or rail). */
function bentTube(g: THREE.Object3D, m: THREE.Material, r: number, points: THREE.Vector3[]): void {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, r, 12, false), m);
  tube.castShadow = tube.receiveShadow = true;
  g.add(tube);
  for (const end of [points[0], points[points.length - 1]]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), m);
    cap.position.copy(end);
    g.add(cap);
  }
}
/** A channel-stitched pad (tufting.ts), its seams shaded darker, added to g at (x, y, z) turned by `turnX` round x. */
function channelPad(
  g: THREE.Object3D,
  m: THREE.Material,
  width: number,
  height: number,
  across: number,
  puff: number,
  x: number,
  y: number,
  z: number,
  turnX: number,
): void {
  const face = channelPanel(width, height, {across, puff, roll: Math.min(0.03, puff), run: 'along'});
  shadeVertices(face, (_x, _y, depth) => 0.62 + 0.38 * THREE.MathUtils.clamp(depth / puff, 0, 1));
  const mesh = new THREE.Mesh(face, shadedByVertex(m));
  mesh.position.set(x, y, z);
  mesh.rotation.x = turnX;
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
}
/** A point on a superellipse of half-sizes a and b at `angle` (power 4: a rounded rectangle). */
function squircle(a: number, b: number, angle: number): Flat {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [a * Math.sign(c) * Math.sqrt(Math.abs(c)), b * Math.sign(s) * Math.sqrt(Math.abs(s))];
}
/** The task chair: a mesh back in a frame over a lumbar pad, an upholstered seat, arms on posts, a black five-star base. */
function meshChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const colour = hexOf(item.color);
  const plastic = chairPlastic();
  const fabric = mat(colour, 0.92);
  const mesh = realMaterials()
    ? surfaceMaterial('woven', shade(colour, 0.85))
    : mat(shade(colour, 0.85), 0.9);
  const seatTop = OFFICE_CHAIR.seat;
  const hubTop = starBase(g, plastic, Math.min(w, d) / 2 - 0.02, 5);
  chairColumn(g, plastic, hubTop, seatTop - 0.15);
  part(g, w - 0.14, 0.03, d * 0.7, plastic, 0, seatTop - 0.1, 0.02, 0.012);
  sewn(g, 'cushion', w - 0.1, 0.085, d * 0.74, fabric, 0, seatTop - 0.085, 0.03, {seed: 2});
  // the back: a mesh in a frame, bowed round the sitter and leaning back, its own group
  const backWidth = w - 0.12;
  const backBottom = seatTop + 0.07;
  const backHeight = h - backBottom - 0.01;
  const bow = 0.06;
  const back = new THREE.Group();
  // far enough forward that its top, leaning back, stays inside the chair's depth
  const backZ = -d / 2 + 0.09;
  back.position.set(0, backBottom, backZ);
  back.rotation.x = -0.14;
  g.add(back);
  const at = (u: number, v: number, forward = 0): THREE.Vector3 =>
    new THREE.Vector3((u * backWidth) / 2, ((v + 1) * backHeight) / 2, bow * u * u + forward);
  const rings = 6;
  const around = 64;
  const vertices: number[] = [];
  const index: number[] = [];
  for (const face of [1, -1]) {
    const first = vertices.length / 3;
    for (let ring = 0; ring <= rings; ring++)
      for (let k = 0; k < around; k++) {
        const [u, v] = squircle(ring / rings, ring / rings, (k / around) * Math.PI * 2);
        vertices.push(...at(u, v, face * 0.003).toArray());
      }
    for (let ring = 0; ring < rings; ring++)
      for (let k = 0; k < around; k++) {
        const a = first + ring * around + k;
        const b = first + ring * around + ((k + 1) % around);
        const c = a + around;
        const e = b + around;
        if (face > 0) index.push(a, b, e, a, e, c);
        else index.push(a, e, b, a, c, e);
      }
  }
  const panel = new THREE.BufferGeometry();
  panel.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  panel.setIndex(index);
  panel.computeVertexNormals();
  const meshPanel = new THREE.Mesh(panel, mesh);
  meshPanel.castShadow = meshPanel.receiveShadow = true;
  back.add(meshPanel);
  const rim = Array.from({length: around}, (_, k) => {
    const [u, v] = squircle(1, 1, (k / around) * Math.PI * 2);
    return at(u, v);
  });
  const frame = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), 128, 0.014, 10, true),
    plastic,
  );
  frame.castShadow = frame.receiveShadow = true;
  back.add(frame);
  // the lumbar pad: a bar across the mesh's lower part, bowed with it
  const lumbar = [-0.7, -0.35, 0, 0.35, 0.7].map(u => at(u, -0.6, 0.02));
  bentTube(back, plastic, 0.017, lumbar);
  // the spine from the mechanism up to the frame's foot
  const spine = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, seatTop - 0.12, -0.08),
    new THREE.Vector3(0, seatTop - 0.12, backZ),
    new THREE.Vector3(0, backBottom + 0.01, backZ),
  );
  const spineMesh = new THREE.Mesh(new THREE.TubeGeometry(spine, 16, 0.02, 10, false), plastic);
  spineMesh.castShadow = true;
  g.add(spineMesh);
  // the arms: a post from under the seat, a soft pad on it
  const pad = mat(0x2a2b2e, 0.8);
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.05);
    part(
      g,
      w / 2 - 0.05 - 0.1 + 0.014,
      0.024,
      0.05,
      plastic,
      side * ((w / 2 - 0.05 + 0.1) / 2),
      seatTop - 0.12,
      -0.02,
      0.006,
    );
    part(g, 0.028, 0.32, 0.05, plastic, x, seatTop - 0.12, -0.02, 0.01);
    roundSlab(g, pad, 0.075, 0.25, 0.026, 0.03, x, seatTop + 0.2, 0);
  }
}
/** The executive chair: a high back and a seat stitched in channels, polished loop arms padded in leather. */
function executiveChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const leather = leatherIn(hexOf(item.color));
  const aluminium = polishedAluminium();
  const seatTop = OFFICE_CHAIR.seat + 0.02;
  const hubTop = starBase(g, aluminium, Math.min(w, d) / 2 - 0.01, 5);
  chairColumn(g, aluminium, hubTop, seatTop - 0.17);
  // the back: high, leaning back over a leather shell, its top inside the chair's depth, channels across it
  const lean = 0.12;
  const shell = 0.07;
  const backHeight = (h - seatTop + 0.03) / Math.cos(lean) - 0.01;
  const backZ = -d / 2 + 0.005 + shell + backHeight * Math.sin(lean);
  const back = new THREE.Group();
  back.position.set(0, seatTop - 0.03, backZ);
  back.rotation.x = -lean;
  g.add(back);
  // the seat: a leather base, a cushion stitched in channels from side to side on it, from the back to the front
  const seatFront = d / 2 - 0.04;
  const seatDepth = seatFront - backZ;
  const seatZ = (seatFront + backZ) / 2;
  part(g, w - 0.12, 0.08, seatDepth + 0.02, leather, 0, seatTop - 0.13, seatZ - 0.01, 0.03);
  channelPad(g, leather, w - 0.14, seatDepth, 0.11, 0.028, 0, seatTop - 0.055, seatZ, -Math.PI / 2);
  part(back, w - 0.08, backHeight, shell, leather, 0, 0, -shell / 2, 0.03);
  channelPad(back, leather, w - 0.12, backHeight - 0.04, 0.12, 0.032, 0, backHeight / 2, 0.004, 0);
  // the arms: polished loops from the seat's back corner up, forward and down, a leather pad on top
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.045);
    bentTube(g, aluminium, 0.011, [
      new THREE.Vector3(x, seatTop - 0.09, -0.14),
      new THREE.Vector3(x, seatTop + 0.15, -0.12),
      new THREE.Vector3(x, seatTop + 0.2, 0.0),
      new THREE.Vector3(x, seatTop + 0.16, 0.15),
      new THREE.Vector3(x, seatTop - 0.07, 0.19),
    ]);
    roundSlab(g, leather, 0.06, 0.24, 0.028, 0.025, x, seatTop + 0.2, 0.02);
  }
}
/**
 * A band swept along a path: at each step a section `thickness` thick (across its outward normal) from y `bottom` to `top`,
 * its top edge rounded; both ends closed.
 */
function sweptBand(
  steps: {at: THREE.Vector3; out: THREE.Vector3; bottom: number; top: number}[],
  thickness: number,
): THREE.BufferGeometry {
  const half = thickness / 2;
  const roundSteps = 8;
  // the section as [across, up from the top's round's centre] points, the up measured from the bottom when `fromBottom`
  const section = (bottom: number, top: number): Flat[] => {
    const crown = Math.max(bottom + half, top - half);
    const points: Flat[] = [[-half, bottom]];
    for (let i = 0; i <= roundSteps; i++) {
      const angle = Math.PI - (i * Math.PI) / roundSteps;
      points.push([half * Math.cos(angle), crown + half * Math.sin(angle)]);
    }
    points.push([half, bottom]);
    return points;
  };
  const perSection = roundSteps + 3;
  const vertices: number[] = [];
  const index: number[] = [];
  for (const step of steps)
    for (const [across, up] of section(step.bottom, step.top)) {
      const point = step.at.clone().addScaledVector(step.out, across);
      vertices.push(point.x, up, point.z);
    }
  for (let i = 0; i < steps.length - 1; i++)
    for (let j = 0; j < perSection; j++) {
      const a = i * perSection + j;
      const b = i * perSection + ((j + 1) % perSection);
      const c = a + perSection;
      const e = b + perSection;
      index.push(a, c, e, a, e, b);
    }
  // the ends: a fan from each end section's middle, on vertices of their own so the ends shade flat
  for (const [end, flip] of [
    [0, false],
    [steps.length - 1, true],
  ] as const) {
    const centre = vertices.length / 3;
    const step = steps[end];
    vertices.push(step.at.x, (step.bottom + step.top) / 2, step.at.z);
    for (let j = 0; j < perSection; j++) {
      const k = end * perSection + j;
      vertices.push(vertices[k * 3], vertices[k * 3 + 1], vertices[k * 3 + 2]);
    }
    for (let j = 0; j < perSection; j++) {
      const a = centre + 1 + j;
      const b = centre + 1 + ((j + 1) % perSection);
      if (flip) index.push(centre, b, a);
      else index.push(centre, a, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
/** An oval cushion `width` × `depth` and `height` tall, its bottom at (x, y, z): its edge rounded, its top a little domed. */
function ovalCushion(
  g: THREE.Object3D,
  m: THREE.Material,
  width: number,
  depth: number,
  height: number,
  x: number,
  y: number,
  z: number,
): void {
  // the profile out from the middle, as a share of the half width, and up in metres
  const edge = Math.min(0.04, height / 2);
  const share = edge / Math.min(width, depth);
  const profile: THREE.Vector2[] = [new THREE.Vector2(0, 0), new THREE.Vector2(0.5 - share, 0)];
  for (let i = 0; i <= 8; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 8;
    profile.push(
      new THREE.Vector2(0.5 - share + share * Math.cos(angle), height / 2 + (height / 2) * Math.sin(angle)),
    );
  }
  profile.push(new THREE.Vector2(0.25, height + height * 0.08), new THREE.Vector2(0, height + height * 0.1));
  // up its outside, from the bottom: a lathe's faces then face out
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), m);
  mesh.scale.set(width, 1, depth);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
}
/** The Scandinavian chair: one upholstered tub, high at the back and sweeping down into the arms, on an oak four-star base. */
function shellChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const colour = hexOf(item.color);
  const cloth = realMaterials() ? surfaceMaterial('boucle', colour) : mat(colour, 0.95);
  const seatTop = OFFICE_CHAIR.seat - 0.02;
  const hubTop = starBase(g, scandiOak(), Math.min(w, d) / 2 - 0.02, 4, Math.PI / 4);
  const panBottom = seatTop - 0.13;
  chairColumn(g, chairPlastic(), hubTop, panBottom - 0.05);
  ovalCushion(g, cloth, w - 0.01, d - 0.01, 0.06, 0, panBottom, 0);
  // the tub round the seat: an ellipse's arc from one arm's front round the back to the other's
  const thickness = 0.07;
  const radiusX = w / 2 - thickness / 2;
  const radiusZ = d / 2 - thickness / 2;
  const reach = Math.PI * 0.6;
  const armTop = seatTop + 0.19;
  const count = 72;
  const steps = Array.from({length: count + 1}, (_, i) => {
    const angle = -reach + (2 * reach * i) / count;
    const at = new THREE.Vector3(radiusX * Math.sin(angle), 0, -radiusZ * Math.cos(angle));
    const out = new THREE.Vector3(Math.sin(angle) / radiusX, 0, -Math.cos(angle) / radiusZ).normalize();
    // high across the back, sweeping down round the sides to the arms
    const t = THREE.MathUtils.smoothstep(Math.abs(angle) / reach, 0.22, 0.78);
    return {at, out, bottom: panBottom + 0.01, top: h - (h - armTop) * t};
  });
  const band = new THREE.Mesh(sweptBand(steps, thickness), cloth);
  band.castShadow = band.receiveShadow = true;
  g.add(band);
  // the seat: an oval cushion filling the tub, its front over the pan's
  ovalCushion(
    g,
    cloth,
    w - 2 * thickness,
    d - thickness - 0.02,
    0.07,
    0,
    panBottom + 0.055,
    thickness / 2 - 0.01,
  );
}
/** The minimal chair: a ribbed leather pad slung between polished aluminium side rails, slim arms with black pads. */
function ribbedChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const leather = leatherIn(hexOf(item.color));
  const aluminium = polishedAluminium();
  const seatTop = OFFICE_CHAIR.seat;
  const hubTop = starBase(g, aluminium, Math.min(w, d) / 2 - 0.02, 5);
  chairColumn(g, aluminium, hubTop, seatTop - 0.1);
  const railX = w / 2 - 0.06;
  const front = d / 2 - 0.05;
  const seatBack = -d / 2 + 0.12;
  const lean = 0.2;
  const backBottom = seatTop + 0.03;
  const backTop = h - 0.01;
  const backLength = (backTop - backBottom) / Math.cos(lean);
  const backFoot = -d / 2 + 0.06 + (backTop - backBottom) * Math.tan(lean);
  for (const side of [-1, 1])
    bentTube(g, aluminium, 0.012, [
      new THREE.Vector3(side * railX, seatTop - 0.025, front),
      new THREE.Vector3(side * railX, seatTop - 0.045, seatBack + 0.05),
      new THREE.Vector3(side * railX, backBottom, backFoot),
      new THREE.Vector3(side * railX, backTop, -d / 2 + 0.06),
    ]);
  const padWidth = 2 * railX - 0.03;
  // the seat's pad tilted a little back, the back's leaning back along the rails
  const seatLength = front - seatBack;
  channelPad(
    g,
    leather,
    padWidth,
    seatLength,
    0.052,
    0.018,
    0,
    seatTop - 0.03,
    (front + seatBack) / 2,
    -Math.PI / 2 - 0.05,
  );
  channelPad(
    g,
    leather,
    padWidth,
    backLength - 0.04,
    0.052,
    0.018,
    0,
    (backBottom + backTop) / 2 + 0.01,
    (backFoot - d / 2 + 0.06) / 2 + 0.012,
    -lean,
  );
  // the arms: a slim bar from under the seat up and back to the back's rail, a black pad on top
  const pad = mat(0x222325, 0.6);
  for (const side of [-1, 1]) {
    const x = side * (railX + 0.02);
    bentTube(g, aluminium, 0.009, [
      new THREE.Vector3(side * (railX - 0.02), seatTop - 0.06, 0.1),
      new THREE.Vector3(x, seatTop + 0.17, 0.08),
      new THREE.Vector3(x, seatTop + 0.19, -0.1),
      new THREE.Vector3(side * railX, seatTop + 0.17, -d / 2 + 0.06 + 0.2 * Math.tan(lean) * 1.2),
    ]);
    roundSlab(g, pad, 0.05, 0.2, 0.018, 0.02, x, seatTop + 0.19, -0.01);
  }
}
const OFFICE_CHAIRS = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['executive', executiveChair],
  ['shell', shellChair],
  ['ribbed', ribbedChair],
]);
/** A curved rail across a chair's back: an arc of `width` bowed back by `bow`, `height` tall and `thickness` thick, its bottom at y 0. */
function curvedRail(width: number, bow: number, height: number, thickness: number): THREE.BufferGeometry {
  // the circle through the rail's ends and its middle, bowed back towards -z
  const radius = (width * width) / (8 * bow) + bow / 2;
  const half = Math.asin(width / 2 / radius);
  const outline = new THREE.Shape();
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const a = -half + (2 * half * i) / steps;
    const x = radius * Math.sin(a);
    const y = radius * Math.cos(a) - radius + bow;
    if (i === 0) outline.moveTo(x, y);
    else outline.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const a = -half + (2 * half * i) / steps;
    outline.lineTo((radius - thickness) * Math.sin(a), (radius - thickness) * Math.cos(a) - radius + bow);
  }
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  // the outline's y is the plan's back-to-front, its depth the height: stood up, the bow towards -z
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, height, 0);
  geometry.computeVertexNormals();
  return geometry;
}
/** A dining chair in one of the styles; false when its variant is none of them. */
function styledChair(g: THREE.Object3D, item: GenItem): boolean {
  const {w, d, h, v} = item;
  const more = v ? MORE_CHAIRS.get(v) : undefined;
  if (more) {
    more(g, item);
    return true;
  }
  const seatHeight = 0.46;
  if (v === 'upholstered') {
    const wood = mat(hexOf(item.color), 0.55);
    const fabricColour = hexOf(item.color2, 0xcbbfae);
    const cloth = realMaterials() ? surfaceMaterial('velvet', fabricColour) : mat(fabricColour, 0.9);
    const legHeight = seatHeight - 0.1;
    for (const [x, z, splay] of [
      [-1, 1, 0],
      [1, 1, 0],
      [-1, -1, 0.04],
      [1, -1, 0.04],
    ] as const) {
      const fromX = x * (w / 2 - 0.045);
      const fromZ = z * (d / 2 - 0.045);
      leaningLeg(g, wood, 0.032, legHeight, [fromX, fromZ - splay], [fromX, fromZ]);
      cyl(g, 0.019, 0.035, brass(), fromX, 0, fromZ - splay, {seg: 14});
    }
    part(g, w, 0.1, d - 0.02, cloth, 0, legHeight, 0.01, 0.035);
    const back = part(
      g,
      w - 0.01,
      h - legHeight - 0.02,
      0.07,
      cloth,
      0,
      legHeight + 0.02,
      -d / 2 + 0.035,
      0.03,
    );
    back.rotation.x = -0.1;
    back.position.z -= Math.sin(0.1) * (h - legHeight) * 0.5;
    return true;
  }
  if (v === 'cord') {
    const oak = mat(hexOf(item.color), 0.55);
    const legRadius = 0.017;
    for (const x of [-1, 1]) {
      // the front legs, and the back legs running on up as the back's posts
      cyl(g, legRadius, seatHeight, oak, x * (w / 2 - 0.04), 0, d / 2 - 0.04, {rb: 0.013, seg: 14});
      const post = cyl(g, legRadius, h - 0.03, oak, x * (w / 2 - 0.045), 0, -d / 2 + 0.06, {
        rb: 0.014,
        seg: 14,
      });
      post.rotation.x = -0.07;
      post.position.z -= Math.sin(0.07) * (h - 0.03) * 0.5;
    }
    for (const edge of [-1, 1]) {
      part(g, w - 0.06, 0.035, 0.025, oak, 0, seatHeight - 0.05, edge * (d / 2 - 0.045), 0.006);
      part(g, 0.025, 0.035, d - 0.08, oak, edge * (w / 2 - 0.042), seatHeight - 0.05, 0, 0.006);
    }
    paperCordSeat(g, w - 0.07, d - 0.08, 0.028, 0, seatHeight - 0.035, 0);
    const rail = new THREE.Mesh(curvedRail(w + 0.02, 0.07, 0.075, 0.022), oak);
    rail.position.set(0, h - 0.1, -d / 2 + 0.03);
    rail.castShadow = rail.receiveShadow = true;
    g.add(rail);
    return true;
  }
  if (v === 'steel') {
    const wood = mat(hexOf(item.color), 0.55);
    const steel = blackSteel();
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        cyl(g, 0.011, seatHeight - 0.03, steel, x * (w / 2 - 0.04), 0, z * (d / 2 - 0.04), {seg: 12});
    for (const edge of [-1, 1]) {
      part(g, w - 0.06, 0.018, 0.018, steel, 0, seatHeight - 0.05, edge * (d / 2 - 0.04), 0.004);
      part(g, 0.018, 0.018, d - 0.06, steel, edge * (w / 2 - 0.04), seatHeight - 0.05, 0, 0.004);
      part(g, w - 0.06, 0.012, 0.012, steel, 0, 0.12, edge * (d / 2 - 0.04), 0.003);
    }
    roundSlab(g, wood, w, d - 0.02, 0.03, 0.05, 0, seatHeight - 0.032, 0.01);
    for (const x of [-1, 1]) {
      const post = cyl(
        g,
        0.009,
        h - seatHeight + 0.02,
        steel,
        x * (w / 2 - 0.05),
        seatHeight - 0.03,
        -d / 2 + 0.04,
        {seg: 10},
      );
      post.rotation.x = -0.1;
    }
    const rail = new THREE.Mesh(curvedRail(w - 0.02, 0.05, 0.16, 0.014), wood);
    rail.position.set(0, h - 0.17, -d / 2 + 0.005);
    rail.castShadow = rail.receiveShadow = true;
    g.add(rail);
    return true;
  }
  return false;
}
// ---------- dining chairs, more styles ----------
// 'yback' (Danish): round legs tapering down, the back legs bending at the seat and on up to a steam-bent top rail that bows
// round behind the sitter and out into short arms, a Y-shaped splat from the seat's back rail up to it, a seat woven of paper
// cord. 'cantilever' (Bauhaus): one chrome tube bent into the whole frame — runners on the floor joined at the back, curving
// up at the front to carry the seat, then on up behind as the back's posts — and a seat and a curved back of the item's wood
// framing woven cane. 'bentwood' (bistro): a round cane seat in a bent wooden rim, splayed legs held by a ring low down, the
// back legs running on up into a hoop with a smaller loop inside it. The wood is the item's colour.
const Y_CHAIR = {
  seat: 0.45,
  leg: 0.018,
  /** how far the top rail bows back behind its posts */
  bow: 0.11,
  /** the top rail's height at its middle and at its ends */
  rail: 0.05,
  railEnds: 0.03,
  railThickness: 0.026,
  /** how far round the rail runs each way from its middle, in half turns: past the posts into short arms */
  reach: 0.66,
  splat: 0.016,
};
/** Rods are divided into steps this long, metres. */
const ROD_STEP = 0.008;
/** A round rod `radius` thick along a bent path (sweep.ts bentPath): its ends rounded off, but those on the floor left flat. */
function bentRod(
  g: THREE.Object3D,
  m: THREE.Material,
  radius: number,
  points: THREE.Vector3[],
  bend: number | number[],
): void {
  const path = bentPath(points, bend);
  const steps = Math.max(12, Math.ceil(path.getLength() / ROD_STEP));
  const rod = new THREE.Mesh(new THREE.TubeGeometry(path, steps, radius, 16, false), m);
  rod.castShadow = rod.receiveShadow = true;
  g.add(rod);
  for (const end of [points[0], points[points.length - 1]]) {
    if (end.y <= radius * 1.5) continue;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 8), m);
    cap.position.copy(end);
    g.add(cap);
  }
}
/** The 'yback' dining chair. */
function yBackChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const {seat, leg, bow} = Y_CHAIR;
  const frontX = w / 2 - 0.035;
  const frontZ = d / 2 - 0.035;
  const backX = w / 2 - 0.045;
  // the posts' tops are the top rail's sides; the rail bows back from them by `bow`, to the chair's back
  const postX = w / 2 - 0.07;
  const railZ = -d / 2 + bow + 0.015;
  const seatBackZ = railZ - 0.03;
  const footZ = railZ - 0.065;
  const railTop = h - 0.004;
  // the front legs, tapering down
  for (const side of [-1, 1])
    taperedLeg(
      g,
      wood,
      0.02,
      0.015,
      new THREE.Vector3(side * frontX, seat - 0.02, frontZ),
      new THREE.Vector3(side * (frontX + 0.006), 0, frontZ + 0.008),
    );
  // the back legs, bending a little at the seat and on up into the rail
  for (const side of [-1, 1])
    bentRod(
      g,
      wood,
      leg,
      [
        new THREE.Vector3(side * backX, 0, footZ),
        new THREE.Vector3(side * backX, seat - 0.03, seatBackZ),
        new THREE.Vector3(side * postX, railTop - 0.03, railZ),
      ],
      0.2,
    );
  // the seat's rails round it, the cord woven over them
  const railBottom = seat - 0.06;
  part(g, 2 * frontX, 0.04, 0.022, wood, 0, railBottom, frontZ, 0.006);
  part(g, 2 * backX, 0.04, 0.022, wood, 0, railBottom, seatBackZ, 0.006);
  for (const side of [-1, 1]) {
    const run = Math.hypot(frontX - backX, frontZ - seatBackZ);
    const sideRail = part(
      g,
      0.022,
      0.04,
      run,
      wood,
      (side * (frontX + backX)) / 2,
      railBottom,
      (frontZ + seatBackZ) / 2,
      0.006,
    );
    sideRail.rotation.y = side * Math.atan2(frontX - backX, frontZ - seatBackZ);
  }
  paperCordSeat(
    g,
    frontX + backX - 0.012,
    frontZ - seatBackZ - 0.004,
    0.024,
    0,
    seat - 0.024,
    (frontZ + seatBackZ) / 2,
  );
  // the top rail: tallest at the back, slimmer towards its ends, which dip a little
  const reach = Y_CHAIR.reach * Math.PI;
  const rail = ellipseSteps(postX, bow, railZ, -reach, reach, 72, angle => {
    const share = Math.abs(angle) / reach;
    const top = railTop - 0.012 * share * share;
    const tall = Y_CHAIR.rail - (Y_CHAIR.rail - Y_CHAIR.railEnds) * share;
    return {bottom: top - tall, top, thickness: Y_CHAIR.railThickness * (1 - 0.25 * share)};
  });
  addSwept(g, rail, wood, {square: 3, around: 32, endRound: 0.012});
  // the splat: a Y from the seat's back rail up into the top rail, bent as the rail is
  const from = new THREE.Vector3(0, railBottom + 0.02, seatBackZ);
  const to = new THREE.Vector3(0, railTop - Y_CHAIR.rail + 0.012, railZ - bow + Y_CHAIR.railThickness * 0.2);
  const length = from.distanceTo(to);
  const splat = new THREE.Mesh(ySplat(length), wood);
  splat.position.copy(from);
  splat.rotation.x = -Math.atan2(from.z - to.z, to.y - from.y);
  // the rail's curve where the splat meets it, the middle of an ellipse: radius postX² / bow
  const curve = (postX * postX) / bow;
  bendRound(splat, to.z + curve, curve);
  splat.castShadow = splat.receiveShadow = true;
  g.add(splat);
}
/** A Y-shaped splat `length` long, standing on its stem's foot at the origin, `Y_CHAIR.splat` thick round z 0. */
function ySplat(length: number): THREE.BufferGeometry {
  const stem = 0.024;
  const fork = length * 0.5;
  const outline = new THREE.Shape();
  outline.moveTo(-stem, 0);
  outline.lineTo(stem, 0);
  outline.lineTo(stem * 0.8, fork);
  outline.quadraticCurveTo(stem * 0.9, length * 0.78, 0.11, length + 0.015);
  outline.lineTo(0.062, length + 0.015);
  outline.quadraticCurveTo(0.02, length * 0.84, 0, length * 0.66);
  outline.quadraticCurveTo(-0.02, length * 0.84, -0.062, length + 0.015);
  outline.lineTo(-0.11, length + 0.015);
  outline.quadraticCurveTo(-stem * 0.9, length * 0.78, -stem * 0.8, fork);
  outline.lineTo(-stem, 0);
  const ease = 0.003;
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: Y_CHAIR.splat - 2 * ease,
    bevelEnabled: true,
    bevelThickness: ease,
    bevelSize: ease,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geometry.translate(0, 0, -Y_CHAIR.splat / 2 + ease);
  return geometry;
}
const CANTILEVER = {seat: 0.46, tube: 0.0125, back: 0.21, rake: 0.17, border: 0.042, curve: 0.5};
let chromeMaterial: THREE.MeshPhysicalMaterial | null = null;
/** Polished chrome, as a tube frame. */
function chromeTube(): THREE.MeshPhysicalMaterial {
  chromeMaterial ??= new THREE.MeshPhysicalMaterial({color: 0xe4e6e9, metalness: 1, roughness: 0.09});
  return chromeMaterial;
}
/** A frame of wood round a hole, in the x–y plane: half sizes, its corners rounded, `border` wide, `thickness` deep in z from 0. */
function frameAround(
  halfW: number,
  halfH: number,
  corner: number,
  border: number,
  thickness: number,
): THREE.BufferGeometry {
  const ease = 0.005;
  const outline = roundedOutline(halfW - ease, halfH - ease, corner);
  outline.holes.push(
    roundedOutline(halfW - border + ease, halfH - border + ease, Math.max(0.01, corner - border)),
  );
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: thickness - 2 * ease,
    bevelEnabled: true,
    bevelThickness: ease,
    bevelSize: ease,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geometry.translate(0, 0, ease);
  return geometry;
}
/** The 'cantilever' dining chair. */
function cantileverChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const {seat, tube, rake, border} = CANTILEVER;
  const x = w / 2 - 0.03;
  const tubeY = seat - 0.045;
  const seatFront = d / 2 - 0.085;
  const seatBack = -d / 2 + 0.11;
  const floorFront = seatFront + 0.045;
  const floorBack = -d / 2 + 0.035;
  const postTop = h - 0.05;
  const lean = Math.tan(rake);
  const postZ = (y: number): number => seatBack - (y - tubeY) * lean;
  // one tube: down the left post, along under the seat, round the front, back along the floor, across and the same way back
  const side = (sign: number): THREE.Vector3[] => [
    new THREE.Vector3(sign * x, postTop, postZ(postTop)),
    new THREE.Vector3(sign * x, tubeY, seatBack),
    new THREE.Vector3(sign * x, tubeY, seatFront),
    new THREE.Vector3(sign * x, tube, floorFront),
    new THREE.Vector3(sign * x, tube, floorBack),
  ];
  const points = [...side(-1), ...side(1).reverse()];
  bentRod(g, chromeTube(), tube, points, [0.05, 0.17, 0.17, 0.06, 0.06, 0.17, 0.17, 0.05]);
  // the seat: a frame on the tube, the cane in it
  const seatHalfDepth = (seatFront - seatBack) / 2 + 0.05;
  const seatMiddle = (seatFront + seatBack) / 2 + 0.03;
  const seatFrame = new THREE.Mesh(frameAround(w / 2 - 0.004, seatHalfDepth, 0.07, border, 0.026), wood);
  seatFrame.rotation.x = -Math.PI / 2;
  seatFrame.position.set(0, tubeY + tube, seatMiddle);
  seatFrame.castShadow = seatFrame.receiveShadow = true;
  g.add(seatFrame);
  const seatCane = caneSheet(w - 2 * border + 0.024, 2 * (seatHalfDepth - border) + 0.024);
  seatCane.rotation.x = -Math.PI / 2;
  seatCane.position.set(0, tubeY + tube + 0.015, seatMiddle);
  g.add(seatCane);
  // the back: a frame curving round the sitter, raked as the posts are, its sides on them
  const backHeight = Math.min(CANTILEVER.back, h - seat - 0.12);
  const backMiddle = h - 0.006 - backHeight / 2;
  const halfW = w / 2 - 0.006;
  const thickness = 0.022;
  // how far the back's sides come forward of its middle, bent round `curve`
  const forward = CANTILEVER.curve * (1 - Math.cos(x / CANTILEVER.curve));
  const backZ = postZ(backMiddle) + tube - forward;
  const backFrame = new THREE.Mesh(frameAround(halfW, backHeight / 2, 0.05, border, thickness), wood);
  backFrame.position.set(0, backMiddle, backZ);
  backFrame.rotation.x = -rake;
  bendRound(backFrame, backZ + CANTILEVER.curve, CANTILEVER.curve);
  backFrame.castShadow = backFrame.receiveShadow = true;
  g.add(backFrame);
  const backCane = caneSheet(2 * (halfW - border) + 0.024, backHeight - 2 * border + 0.024, 24);
  backCane.position.set(0, backMiddle, backZ + thickness / 2);
  backCane.rotation.x = -rake;
  bendRound(backCane, backZ + CANTILEVER.curve, CANTILEVER.curve, {asMade: true});
  g.add(backCane);
}
/** The bentwood chair as drawn, metres: stretched to the item's size. */
const BENTWOOD = {
  w: 0.43,
  d: 0.52,
  h: 0.88,
  seat: 0.46,
  seatRadius: 0.205,
  seatZ: 0.03,
  rim: 0.045,
  rod: 0.0145,
  loop: 0.011,
  ringY: 0.21,
  ringRadius: 0.2,
};
/** The 'bentwood' dining chair. */
function bentwoodChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const {seat, rim, rod} = BENTWOOD;
  const across = w / BENTWOOD.w;
  const deep = d / BENTWOOD.d;
  // a point of the drawing at the item's size: above the seat its height stretched to the item's
  const at = (x: number, y: number, z: number): THREE.Vector3 => {
    const height = y > seat ? seat + ((y - seat) * (h - seat)) / (BENTWOOD.h - seat) : y;
    return new THREE.Vector3(x * across, height, z * deep);
  };
  const seatZ = BENTWOOD.seatZ * deep;
  // the seat: a bent rim, the cane over it
  const rimRing = new THREE.Mesh(seatRim(BENTWOOD.seatRadius, rim), wood);
  rimRing.scale.set(across, 1, deep);
  rimRing.position.set(0, seat - rim, seatZ);
  rimRing.castShadow = rimRing.receiveShadow = true;
  g.add(rimRing);
  const caneRadius = BENTWOOD.seatRadius - 0.012;
  const seatCane = new THREE.Mesh(new THREE.CircleGeometry(caneRadius, 48), caneMaterial());
  const uv = seatCane.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (uv.getX(i) * 2 * caneRadius) / CANE.repeat, (uv.getY(i) * 2 * caneRadius) / CANE.repeat);
  seatCane.rotation.x = -Math.PI / 2;
  seatCane.scale.set(across, deep, 1);
  seatCane.position.set(0, seat - 0.008, seatZ);
  seatCane.castShadow = seatCane.receiveShadow = true;
  g.add(seatCane);
  // the front legs, splayed, tapering down; a leg's cut end leans with it, so its foot is lifted by as much
  const frontTop = at(0.12, seat - rim, 0.125);
  const frontFoot = at(0.17, 0.003, 0.2);
  for (const side of [-1, 1])
    taperedLeg(
      g,
      wood,
      0.017,
      0.013,
      new THREE.Vector3(side * frontTop.x, frontTop.y, frontTop.z),
      new THREE.Vector3(side * frontFoot.x, frontFoot.y, frontFoot.z),
    );
  // the back legs and the hoop: one bent piece from foot to foot
  const backFoot = at(0.17, 0.003, -0.21);
  const backAtSeat = at(0.12, 0.42, -0.155);
  const hoopTop = 0.865;
  const hoopZ = -0.155 - 0.191 * (hoopTop - 0.42);
  const hoop = (sign: number): THREE.Vector3[] => [
    new THREE.Vector3(sign * backFoot.x, backFoot.y, backFoot.z),
    new THREE.Vector3(sign * backAtSeat.x, backAtSeat.y, backAtSeat.z),
    at(sign * 0.15, hoopTop, hoopZ),
  ];
  bentRod(g, wood, rod, [...hoop(-1), ...hoop(1).reverse()], [0.2, 0.15 * across, 0.15 * across, 0.2]);
  // the loop inside the hoop, from the seat's rim
  const loopTop = 0.74;
  const loopZ = -0.157 - 0.191 * (loopTop - 0.43);
  bentRod(
    g,
    wood,
    BENTWOOD.loop,
    [
      at(-0.075, 0.43, -0.157),
      at(-0.075, loopTop, loopZ),
      at(0.075, loopTop, loopZ),
      at(0.075, 0.43, -0.157),
    ],
    0.075 * across,
  );
  // the ring: an ellipse through all four legs at its height
  const share = (y: number, top: THREE.Vector3, foot: THREE.Vector3): THREE.Vector3 =>
    foot.clone().lerp(top, y / top.y);
  const front = share(BENTWOOD.ringY, frontTop, frontFoot);
  const back = share(BENTWOOD.ringY, backAtSeat, backFoot);
  const ringX = BENTWOOD.ringRadius * across;
  const ringMiddle = (front.z + back.z) / 2;
  const ringDepth = (front.z - back.z) / 2 / Math.sqrt(1 - (front.x / ringX) ** 2);
  const ringBand = {bottom: BENTWOOD.ringY - 0.01, top: BENTWOOD.ringY + 0.01, thickness: 0.018};
  addSwept(
    g,
    ellipseSteps(ringX, ringDepth, ringMiddle, -Math.PI, Math.PI, 96, () => ringBand),
    wood,
    {
      square: 2,
      around: 16,
    },
  );
}
/** A seat's bent rim: a band `radius` round and `height` tall standing on y 0, its edges rounded. */
function seatRim(radius: number, height: number): THREE.BufferGeometry {
  const thickness = 0.018;
  const ease = 0.005;
  const inside = radius - thickness;
  // round the band's section, from its inner foot outwards and up, back in over its top and down its inside
  const profile = [
    new THREE.Vector2(inside + ease, 0),
    new THREE.Vector2(radius - ease, 0),
    new THREE.Vector2(radius, ease),
    new THREE.Vector2(radius, height - ease),
    new THREE.Vector2(radius - ease, height),
    new THREE.Vector2(inside + ease, height),
    new THREE.Vector2(inside, height - ease),
    new THREE.Vector2(inside, ease),
    new THREE.Vector2(inside + ease, 0),
  ];
  return new THREE.LatheGeometry(profile, 64);
}
const MORE_CHAIRS = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['yback', yBackChair],
  ['cantilever', cantileverChair],
  ['bentwood', bentwoodChair],
]);
// ---------- bar stools in the styles ----------
// Bar stools: 'swivel' (the first: a round padded seat and a low back on a column with a foot ring, drawn as before),
// 'bucket' (an upholstered tub wrapping round from its back into low arms, a domed seat cushion, on four slim legs joined by
// a foot rest), 'cane' (a wooden frame, woven cane between the back's posts under a top rail, a padded seat, stretchers to
// rest the feet on), 'wood' (backless: an oval wooden seat dished to sit in, on four splayed legs with stretchers). The frame
// is the item's colour, the upholstery its second (a pale boucle when it has none).
const BAR_STOOL = {footrest: 0.25, fabric: 0xe6dfd2, leg: 0.012};
/** A bar stool's seat height for its height: its back above it, as the swivel stool's. */
const barSeatOf = (h: number): number => Math.min(0.82, h - 0.25);
/** A bar stool's frame in its colour: chrome, black steel, white paint, oak or walnut, or any colour of the owner's painted. */
function barFrame(colour: string): THREE.Material {
  if (colour === 'chrome') return chromeTube();
  if (colour === 'black') return blackSteel();
  if (colour === 'oak' || colour === 'walnut') return woodIn(colour);
  return mat(hexOf(colour), 0.4);
}
/** A bar stool's upholstery: its finish when that is a fabric or a leather, else boucle, in its second colour. */
function barUpholstery(item: GenItem): THREE.Material {
  const colour = hexOf(item.color2, BAR_STOOL.fabric);
  if (!realMaterials()) return mat(colour, 0.9);
  const kind = isSurface(item.tex) ? SURFACES[item.tex].kind : null;
  return surfaceMaterial(kind === 'fabric' || kind === 'leather' ? item.tex! : 'boucle', colour);
}
/** Four bars between four corners at a height: the stretchers a sitter rests their feet on. */
function stretchers(
  g: THREE.Object3D,
  m: THREE.Material,
  radius: number,
  corners: Array<[number, number]>,
  y: number,
): void {
  for (let i = 0; i < corners.length; i++) {
    const [x0, z0] = corners[i];
    const [x1, z1] = corners[(i + 1) % corners.length];
    rod(g, [x0, y, z0], [x1, y, z1], radius, m, 12);
  }
}
/** Where a leg from `foot` (on the floor) to `top` (at height `topY`) is at height y. */
function alongLeg(foot: [number, number], top: [number, number], topY: number, y: number): [number, number] {
  const share = y / topY;
  return [foot[0] + (top[0] - foot[0]) * share, foot[1] + (top[1] - foot[1]) * share];
}
/** The 'bucket' bar stool. */
function bucketStool(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const frame = barFrame(item.color);
  const cloth = barUpholstery(item);
  const seat = barSeatOf(h);
  const base = seat - 0.075;
  const feet: Array<[number, number]> = [
    [-(w / 2 - 0.035), -(d / 2 - 0.035)],
    [w / 2 - 0.035, -(d / 2 - 0.035)],
    [w / 2 - 0.035, d / 2 - 0.035],
    [-(w / 2 - 0.035), d / 2 - 0.035],
  ];
  const tops = feet.map(([x, z]): [number, number] => [x * 0.7, z * 0.7]);
  for (let i = 0; i < 4; i++)
    rod(g, [feet[i][0], 0, feet[i][1]], [tops[i][0], base, tops[i][1]], BAR_STOOL.leg, frame, 14);
  stretchers(
    g,
    frame,
    BAR_STOOL.leg * 0.85,
    feet.map((foot, i) => alongLeg(foot, tops[i], base, BAR_STOOL.footrest)),
    BAR_STOOL.footrest,
  );
  // a plate under the seat holds the legs
  part(g, w * 0.62, 0.02, d * 0.62, frame, 0, base - 0.02, 0, 0.006);
  // the tub: tallest at the back, falling to low arms at its front ends
  const thickness = 0.07;
  const reach = 0.7 * Math.PI;
  const tub = ellipseSteps(w / 2 - thickness / 2, d / 2 - thickness / 2, 0, -reach, reach, 72, angle => {
    const share = Math.abs(angle) / reach;
    const fall = Math.cos((share * Math.PI) / 2) ** 1.4;
    return {bottom: base, top: seat + 0.1 + (h - 0.005 - seat - 0.1) * fall, thickness};
  });
  addSwept(g, tub, cloth, {square: 4, around: 40, endRound: 0.03});
  ovalCushion(g, cloth, w - 2 * thickness + 0.04, d - thickness - 0.02, 0.075, 0, base, thickness / 2 - 0.01);
}
const CANE_STOOL = {bar: 0.03, rail: 0.05};
/** The 'cane' bar stool. */
function caneStool(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = barFrame(item.color);
  const cloth = barUpholstery(item);
  const seat = barSeatOf(h);
  const {bar, rail} = CANE_STOOL;
  const legX = w / 2 - bar / 2 - 0.01;
  const frontZ = d / 2 - bar / 2 - 0.02;
  const backFootZ = -d / 2 + bar / 2 + 0.035;
  const backTopZ = -d / 2 + bar / 2 + 0.005;
  const apron = seat - 0.1;
  // the front legs to the seat; the back legs, raked a little, on up as the back's posts
  for (const side of [-1, 1]) {
    part(g, bar, apron + 0.04, bar, wood, side * legX, 0, frontZ, 0.006);
    leaningLeg(g, wood, bar, h - 0.004, [side * legX, backFootZ], [side * legX, backTopZ]);
  }
  const backZ = (y: number): number => backFootZ + ((backTopZ - backFootZ) * y) / h;
  // the aprons under the seat
  for (const z of [frontZ, backZ(apron)]) part(g, 2 * legX, 0.04, 0.022, wood, 0, apron, z, 0.005);
  for (const side of [-1, 1])
    part(g, 0.022, 0.04, frontZ - backZ(apron), wood, side * legX, apron, (frontZ + backZ(apron)) / 2, 0.005);
  // the padded seat
  part(g, w - 0.012, 0.065, d - 0.03, cloth, 0, apron + 0.04, 0.008, 0.028);
  // the back: a top rail, a lower rail, the cane between
  const lower = seat + 0.1;
  const top = h - 0.004 - rail;
  const rake = Math.atan2(backFootZ - backTopZ, h);
  for (const [y, tall] of [
    [top, rail],
    [lower - 0.03, 0.03],
  ] as const) {
    const piece = part(g, 2 * legX, tall, 0.022, wood, 0, y, backZ(y + tall / 2), 0.006);
    piece.rotation.x = -rake;
  }
  const cane = caneSheet(2 * legX - bar + 0.004, top - lower + 0.01);
  cane.position.set(0, (top + lower) / 2, backZ((top + lower) / 2));
  cane.rotation.x = -rake;
  g.add(cane);
  // stretchers to rest the feet on: the front one lowest
  const footrest = BAR_STOOL.footrest;
  part(g, 2 * legX, 0.024, 0.024, wood, 0, footrest, frontZ, 0.005);
  part(g, 2 * legX, 0.02, 0.02, wood, 0, footrest + 0.06, backZ(footrest + 0.06), 0.005);
  for (const side of [-1, 1])
    part(
      g,
      0.02,
      0.02,
      frontZ - backZ(footrest + 0.06),
      wood,
      side * legX,
      footrest + 0.06,
      (frontZ + backZ(footrest + 0.06)) / 2,
      0.005,
    );
}
/** The 'wood' bar stool: backless, its seat at the item's height. */
function woodenStool(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = barFrame(item.color);
  const thickness = 0.042;
  const seatBottom = h - thickness;
  const seatMesh = new THREE.Mesh(dishedSeat(thickness, 0.016), wood);
  seatMesh.scale.set(w, 1, d);
  seatMesh.position.y = seatBottom;
  seatMesh.castShadow = seatMesh.receiveShadow = true;
  g.add(seatMesh);
  const feet: Array<[number, number]> = [
    [-(w / 2 - 0.02), -(d / 2 - 0.02)],
    [w / 2 - 0.02, -(d / 2 - 0.02)],
    [w / 2 - 0.02, d / 2 - 0.02],
    [-(w / 2 - 0.02), d / 2 - 0.02],
  ];
  const tops = feet.map(([x, z]): [number, number] => [x * 0.55, z * 0.55]);
  for (let i = 0; i < 4; i++)
    taperedLeg(
      g,
      wood,
      0.019,
      0.015,
      new THREE.Vector3(tops[i][0], seatBottom + 0.01, tops[i][1]),
      new THREE.Vector3(feet[i][0], 0.003, feet[i][1]),
    );
  stretchers(
    g,
    wood,
    0.011,
    feet.map((foot, i) => alongLeg(foot, tops[i], seatBottom, BAR_STOOL.footrest)),
    BAR_STOOL.footrest,
  );
}
/** An oval seat 1 × 1 across (scaled to its size), `thickness` thick on y 0: its top dished `dish` deep, its edges eased. */
function dishedSeat(thickness: number, dish: number): THREE.BufferGeometry {
  const ease = 0.008;
  const profile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.5 - ease, 0),
    new THREE.Vector2(0.5, ease),
    new THREE.Vector2(0.5, thickness - ease),
    new THREE.Vector2(0.485, thickness),
    new THREE.Vector2(0.4, thickness - dish * 0.15),
    new THREE.Vector2(0.3, thickness - dish * 0.55),
    new THREE.Vector2(0.18, thickness - dish * 0.88),
    new THREE.Vector2(0, thickness - dish),
  ];
  return new THREE.LatheGeometry(profile, 56);
}
const MORE_BAR_STOOLS = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['bucket', bucketStool],
  ['cane', caneStool],
  ['wood', woodenStool],
]);
// ---------- storage in the styles ----------
// A case's look, the v of a sideboard, a TV bench, a dresser, a nightstand and a cabinet: 'fluted' — fronts of half-round
// reeds under a top with rounded corners, on a plinth set back in its shadow (a modern, a loft or a Scandinavian room's);
// 'panel' — framed fronts with a raised field, a moulded plinth, brass knobs, a low case under a white marble top (neoclassic);
// 'push' — flush fronts without handles, a shadow groove to pull at, the case floating over a dark plinth (minimal). The case
// and its fronts are the item's colour; standing on the wall (lifted), a case has no plinth.
type CaseLook = 'fluted' | 'panel' | 'push';
const CASE_LOOKS: readonly string[] = ['fluted', 'panel', 'push'];
const caseLookOf = (v: string | undefined): CaseLook | null =>
  v && CASE_LOOKS.includes(v) ? (v as CaseLook) : null;
/** A front on the case: its middle across (x), its bottom (y), its size; a drawer, or a door opening on the side away from `hinge`. */
interface CaseFront {
  x: number;
  y: number;
  w: number;
  h: number;
  drawer: boolean;
  hinge: -1 | 1;
  /**
   * Where a hand reaches for it, a kitchen's: a base unit's front near its top, a wall unit's near its bottom, 'none' a tall
   * door opened at a push; none: a case's own (a door's at hand height, a drawer's in its middle).
   */
  pull?: 'top' | 'bottom' | 'none';
}
/** The fronts' area, as caseFronts lays them out over it. */
interface FrontArea {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
const CASE = {
  gap: 0.004,
  frontThickness: 0.018,
  plinth: {fluted: 0.08, panel: 0.09, push: 0.06},
  plinthSetBack: {fluted: 0.04, panel: 0, push: 0.06},
  top: {fluted: 0.028, panel: 0.03, push: 0},
  topOverhang: {fluted: 0.012, panel: 0.022, push: 0},
  reedPitch: 0.032,
  reedDepth: 0.008,
  grooveShade: 0.35,
  fieldInset: 0.065,
  fieldRaise: 0.012,
  fieldBevel: 0.022,
  grooveHeight: 0.028,
  mouldingHeight: 0.02,
  knobFromEdge: 0.05,
  handHeight: 1.05,
  // a door this tall or taller (a wardrobe's) has a long pull at hand height
  tallDoor: 1.6,
  corniceHeight: 0.04,
  // a case lower than this is a sideboard's or a chest's, with a marble top; a taller one a cabinet's, with a cornice
  marbleBelowHeight: 1.2,
};
/** Doors in a row over the area, `count` of them, each opening away from its neighbour as pairs do. */
function doorRow(area: FrontArea, count: number): CaseFront[] {
  const width = (area.x1 - area.x0 - CASE.gap * (count + 1)) / count;
  return Array.from({length: count}, (_, i) => ({
    x: area.x0 + CASE.gap + width / 2 + i * (width + CASE.gap),
    y: area.y0 + CASE.gap,
    w: width,
    h: area.y1 - area.y0 - 2 * CASE.gap,
    drawer: false,
    hinge: i % 2 ? 1 : -1,
  }));
}
/** Drawers over the area: `rows` of them, each row `columns` wide (the top row may have more, as a chest's small drawers). */
function drawerStack(area: FrontArea, rows: number, columns: number, topColumns = columns): CaseFront[] {
  const height = (area.y1 - area.y0 - CASE.gap * (rows + 1)) / rows;
  const fronts: CaseFront[] = [];
  for (let row = 0; row < rows; row++) {
    const across = row === rows - 1 ? topColumns : columns;
    const width = (area.x1 - area.x0 - CASE.gap * (across + 1)) / across;
    for (let column = 0; column < across; column++)
      fronts.push({
        x: area.x0 + CASE.gap + width / 2 + column * (width + CASE.gap),
        y: area.y0 + CASE.gap + row * (height + CASE.gap),
        w: width,
        h: height,
        drawer: true,
        hinge: -1,
      });
  }
  return fronts;
}
/**
 * Builds a case in its look: plinth (standing on the floor), carcass, top and the fronts `layout` lays over the area between
 * them. Returns false for a look it does not know (the model draws its own).
 */
function styledCase(g: THREE.Object3D, item: GenItem, layout: (area: FrontArea) => CaseFront[]): boolean {
  const look = caseLookOf(item.v);
  if (!look) return false;
  const {w, d, h} = item;
  const c = hexOf(item.color);
  const front = mat(c, 0.5);
  const carcass = mat(shade(c, 0.86), 0.55);
  const shadow = mat(0x1b1a19, 0.7);
  const onWall = zOf(item) > 0;
  const plinth = onWall ? 0 : Math.min(CASE.plinth[look], h * 0.18);
  const low = h < CASE.marbleBelowHeight;
  const topThickness = CASE.top[look];
  const overhang = CASE.topOverhang[look];
  if (plinth && look === 'panel') {
    // a neoclassic plinth stands a little proud of the case, a rounded moulding along its top prouder still
    part(g, w + 0.008, plinth, d + 0.004, carcass, 0, 0, 0.002, 0.003);
    part(g, w + 0.018, CASE.mouldingHeight, d + 0.014, front, 0, plinth - CASE.mouldingHeight, 0.007, 0.008);
  } else if (plinth) {
    const setBack = CASE.plinthSetBack[look];
    part(g, w - 2 * setBack, plinth, d - 0.02 - setBack, shadow, 0, 0, -0.01 - setBack / 2, 0.002);
  }
  const bodyTop = h - topThickness;
  const cornice = !low && look === 'panel' ? CASE.corniceHeight : 0;
  part(g, w, bodyTop - plinth, d - 0.02, carcass, 0, plinth, -0.01, look === 'push' ? 0.002 : 0.006);
  if (topThickness) {
    const marble = look === 'panel' && low;
    const top = marble ? caseMarble() : front;
    if (look === 'fluted')
      roundSlab(g, top, w + 2 * overhang, d + overhang, topThickness, 0.03, 0, bodyTop, overhang / 2);
    else {
      part(g, w + 2 * overhang, topThickness, d + overhang, top, 0, bodyTop, overhang / 2, 0.008);
      // a tall neoclassic cabinet's cornice: a second, deeper step under the top
      if (cornice)
        part(g, w + overhang, cornice, d + overhang / 2, front, 0, bodyTop - cornice, overhang / 4, 0.01);
    }
  }
  const area = {x0: -w / 2, x1: w / 2, y0: plinth, y1: bodyTop - cornice};
  const zFront = d / 2 - CASE.frontThickness / 2;
  // dark behind the fronts, so the gaps between them read as the thin shadows they are
  const backing = d / 2 - CASE.frontThickness - 0.001;
  part(g, w - 0.006, area.y1 - area.y0, 0.002, shadow, 0, area.y0, backing, 0.0005);
  for (const each of layout(area)) {
    if (look === 'fluted') fluteFront(g, front, each, zFront);
    else if (look === 'panel') fieldFront(g, front, each, zFront, low);
    else pushFront(g, front, shadow, each, zFront);
  }
  return true;
}
let caseMarbleMaterial: THREE.Material | null = null;
let caseMarbleReal: boolean | null = null;
/** A neoclassic case's top: white marble (its own picture in real materials). */
function caseMarble(): THREE.Material {
  const real = realMaterials();
  if (!caseMarbleMaterial || caseMarbleReal !== real) {
    caseMarbleMaterial = real ? surfaceMaterial('marbleWhite', null) : mat(0xeeebe5, 0.2);
    caseMarbleReal = real;
  }
  return caseMarbleMaterial;
}
/** A fluted front: a thin board with half-round reeds across it, one merged mesh; a drawer gets a slim brass pull. */
function fluteFront(g: THREE.Object3D, m: THREE.Material, front: CaseFront, z: number): void {
  const board = CASE.frontThickness - CASE.reedDepth;
  part(g, front.w, front.h, board, m, front.x, front.y, z - CASE.reedDepth / 2, 0.002);
  const count = Math.max(3, Math.round(front.w / CASE.reedPitch));
  const pitch = front.w / count;
  const radius = pitch / 2;
  const reeds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const reed = new THREE.CylinderGeometry(radius, radius, front.h, 10, 1, false, -Math.PI / 2, Math.PI);
    // each reed darker towards the grooves either side of it, so the fluting reads from across the room
    shadeVertices(reed, x => 1 - CASE.grooveShade * (x / radius) ** 2);
    reed.scale(1, 1, CASE.reedDepth / radius);
    reed.translate(
      front.x - front.w / 2 + radius + i * pitch,
      front.y + front.h / 2,
      z + board / 2 - CASE.reedDepth / 2,
    );
    reeds.push(reed);
  }
  const merged = mergeGeometries(reeds, false);
  reeds.forEach(reed => reed.dispose());
  if (merged) {
    const mesh = new THREE.Mesh(merged, shadedByVertex(m));
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  const outside = z + CASE.frontThickness / 2;
  if (front.drawer) {
    const pull = Math.min(0.16, front.w * 0.35);
    // a kitchen's drawer pulls line up with its doors' near the top; a case's sit a little above the middle
    const pullY =
      front.pull === 'top' ? front.y + front.h - Math.min(0.06, front.h * 0.38) : front.y + front.h * 0.62;
    cyl(g, 0.005, pull, brass(), front.x, pullY, outside + 0.012, {axis: 'x', seg: 12});
    for (const side of [-1, 1])
      cyl(g, 0.0035, 0.014, brass(), front.x + (side * pull) / 2.4, pullY, outside + 0.005, {
        axis: 'z',
        seg: 8,
      });
  } else if (front.pull !== 'none') {
    // a door's pull: a slim brass bar standing off the reeds near its opening edge; a tall door's long, at hand height
    const x = front.x - front.hinge * (front.w / 2 - 0.04);
    const tall = front.h >= CASE.tallDoor;
    const length = tall ? Math.min(0.6, front.h * 0.25) : Math.min(0.22, front.h * 0.35);
    const middle = front.y + Math.min(front.h - length - 0.06, Math.max(0.06, front.h * 0.5 - length / 2));
    const atHand = Math.max(front.y + 0.06, CASE.handHeight - length / 2);
    const y =
      front.pull === 'top'
        ? front.y + front.h - length - 0.05
        : front.pull === 'bottom'
          ? front.y + 0.05
          : tall
            ? atHand
            : middle;
    cyl(g, 0.005, length, brass(), x, y, outside + 0.012, {seg: 12});
    for (const end of [0.15, 0.85])
      cyl(g, 0.0035, 0.014, brass(), x, y + end * length, outside + 0.005, {axis: 'z', seg: 8});
  }
}
/** A panelled front: a frame with a raised, bevelled field inside it (a tall door has two, the upper one taller); brass knobs. */
function fieldFront(g: THREE.Object3D, m: THREE.Material, front: CaseFront, z: number, low: boolean): void {
  part(g, front.w, front.h, CASE.frontThickness, m, front.x, front.y, z, 0.003);
  const inset = Math.min(CASE.fieldInset, front.w * 0.16, front.h * 0.22);
  const surface = z + CASE.frontThickness / 2;
  // the moulding round a field a shade darker, its own shadow on the frame, so a pale front's fields still read
  const bead = 0.006;
  const beadMaterial =
    m instanceof THREE.MeshStandardMaterial ? mat(shade(m.color.getHex(), 0.8), m.roughness) : m;
  const tall = !front.drawer && !low && front.h > CASE.marbleBelowHeight;
  const fields: [number, number][] = tall
    ? [
        [front.y + inset, front.h * 0.36 - 1.5 * inset],
        [front.y + front.h * 0.36 - inset / 2, front.h * 0.64 - inset / 2 - inset],
      ]
    : [[front.y + inset, front.h - 2 * inset]];
  for (const [bottom, height] of fields) {
    const width = front.w - 2 * inset;
    if (width < 0.03 || height < 0.03) continue;
    const bevel = Math.min(CASE.fieldBevel, width / 4, height / 4);
    const field = frustum(width, CASE.fieldRaise, height, width - 2 * bevel, height - 2 * bevel, 0);
    field.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(field, m);
    mesh.position.set(front.x, bottom + height / 2, surface);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    for (const side of [-1, 1]) {
      const y = bottom + (side < 0 ? -bead : height);
      const x = front.x + side * (width / 2 + bead / 2);
      part(g, width + 2 * bead, bead, bead, beadMaterial, front.x, y, surface + bead / 2, bead / 2);
      part(g, bead, height, bead, beadMaterial, x, bottom, surface + bead / 2, bead / 2);
    }
  }
  // a drawer's knobs in the middle (two on a wide one), a door's near its opening edge at hand height
  const drawerKnobs = front.w > 0.6 ? [front.x - front.w / 4, front.x + front.w / 4] : [front.x];
  const knobs = front.drawer ? drawerKnobs : [front.x - front.hinge * (front.w / 2 - CASE.knobFromEdge)];
  const atHand = front.y + Math.min(front.h / 2, CASE.handHeight - front.y);
  const doorY =
    front.pull === 'top' ? front.y + front.h - 0.07 : front.pull === 'bottom' ? front.y + 0.07 : atHand;
  const drawerY =
    front.pull === 'top' ? front.y + front.h - Math.min(0.07, front.h / 2) : front.y + front.h / 2;
  const y = front.drawer ? drawerY : doorY;
  for (const x of front.pull === 'none' ? [] : knobs) {
    cyl(g, 0.006, 0.022, brass(), x, y, surface + 0.011, {axis: 'z', seg: 12});
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 10), brass());
    head.scale.set(1, 1, 0.75);
    head.position.set(x, y, surface + 0.026);
    head.castShadow = true;
    g.add(head);
  }
}
/**
 * A handleless front: a flush board. A low one's top is cut back into a dark groove to pull at; a tall door opens at a push,
 * nothing on it but the thin shadows round it.
 */
function pushFront(
  g: THREE.Object3D,
  m: THREE.Material,
  groove: THREE.Material,
  front: CaseFront,
  z: number,
): void {
  const cut = CASE.grooveHeight;
  // a wall unit's front (pulled at its bottom edge) and a tall door are flush; a base unit's and a case's are cut at the top
  const flush =
    front.pull === 'bottom' ||
    front.pull === 'none' ||
    (!front.drawer && !front.pull && front.h >= CASE.marbleBelowHeight);
  if (flush) {
    part(g, front.w, front.h, CASE.frontThickness, m, front.x, front.y, z, 0.002);
    return;
  }
  part(g, front.w, front.h - cut, CASE.frontThickness, m, front.x, front.y, z, 0.002);
  const grooveZ = z - CASE.frontThickness / 2 + 0.006;
  part(g, front.w, cut, 0.004, groove, front.x, front.y + front.h - cut, grooveZ, 0.001);
  // the groove's lip: the front's top edge folding back into it
  part(g, front.w, 0.006, 0.014, m, front.x, front.y + front.h - cut, z - 0.002, 0.002);
}
// ---------- mirrors ----------

const MIRROR = {
  // a slim frame's width, a carved one's (at most), how far back in the frame the glass sits (a share of its depth)
  slimFrame: 0.022,
  carvedFrame: 0.09,
  glassBack: 0.55,
};
/** An arched outline w wide and h tall, its bottom at y 0, `inset` inside its edge: straight sides under a half circle. */
function archOutline(w: number, h: number, inset: number): THREE.Shape {
  const radius = w / 2 - inset;
  const spring = Math.max(inset, h - w / 2);
  const shape = new THREE.Shape();
  shape.moveTo(-radius, inset);
  shape.lineTo(radius, inset);
  shape.lineTo(radius, spring);
  shape.absarc(0, spring, radius, 0, Math.PI, false);
  shape.lineTo(-radius, inset);
  return shape;
}
/** A circle `radius` round, its middle at (0, y). */
function circleOutline(radius: number, y: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.absarc(0, y, radius, 0, Math.PI * 2, false);
  return shape;
}
/** A rectangle reaching `halfWidth` either side of x 0, from y `bottom` up to `top`. */
function rectOutline(halfWidth: number, top: number, bottom: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(-halfWidth, bottom);
  shape.lineTo(halfWidth, bottom);
  shape.lineTo(halfWidth, top);
  shape.lineTo(-halfWidth, top);
  shape.lineTo(-halfWidth, bottom);
  return shape;
}
/** A flat shape's mesh (drawn in x–y, facing +z) added to g, its back at z. */
function addFlat(
  g: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  m: THREE.Material,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, m);
  mesh.position.z = z;
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
// ---------- Scandinavian and low sofas ----------
// The sofa's and the armchair's 'scandi': a tailored frame on splayed, tapered oak legs, slim track arms a little under the
// back, a bench seat cushion across the whole seat and loose back cushions; two linen pillows. 'low' (minimal): a deep, low
// body floating over a dark plinth set back in its shadow, wide arms as high as the back, thick seat cushions and plump back
// cushions standing over the frame. Both in the item's fabric and colour (softMats). The corner and U sofas take both looks
// too: the same parts over their footprint, a run along the back and a chaise reaching to the front on one side or both.
/** A sofa's footprint: the run along its back, `run` deep, and a chaise `chaise` wide reaching to its front on the left, the
 * right or both. A straight sofa is a run as deep as the sofa itself. */
interface SofaShape {
  run: number;
  chaise: number;
  left: boolean;
  right: boolean;
}
const straightShape = (item: GenItem): SofaShape => ({run: item.d, chaise: 0, left: false, right: false});
/** A corner sofa's footprint (its chaise on the left; the scene mirrors it for the right) or a U sofa's (one on each side),
 * from the catalog's arms (foot). */
function sectionalShape(item: GenItem): SofaShape {
  const arms = lArms(item);
  if (!arms) return straightShape(item);
  return {run: arms.back, chaise: arms.side, left: true, right: arms.u};
}
/** A stretch across the sofa, from x0 to x1. */
type Span = [number, number];
/** Where a sofa is sat on: the run's seat between the chaises (else between the arms), and each chaise's between its arm and
 * its inner side. */
function sofaSeats(w: number, shape: SofaShape, arm: number): {run: Span; chaises: Span[]} {
  const left = -w / 2;
  const right = w / 2;
  const run: Span = [
    shape.left ? left + shape.chaise : left + arm,
    shape.right ? right - shape.chaise : right - arm,
  ];
  const chaises: Span[] = [];
  if (shape.left) chaises.push([left + arm, left + shape.chaise]);
  if (shape.right) chaises.push([right - shape.chaise, right - arm]);
  return {run, chaises};
}
/** A rectangle of a sofa's footprint: x0 to x1 across, z0 (back) to z1 (front). */
interface SofaBlock {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
/** The rectangles a sofa stands on: the run along its back, then each chaise in front of it. */
function sofaBlocks(w: number, d: number, shape: SofaShape): SofaBlock[] {
  const back = -d / 2;
  const front = back + shape.run;
  const blocks: SofaBlock[] = [{x0: -w / 2, x1: w / 2, z0: back, z1: front}];
  if (shape.run >= d) return blocks;
  if (shape.left) blocks.push({x0: -w / 2, x1: -w / 2 + shape.chaise, z0: front, z1: d / 2});
  if (shape.right) blocks.push({x0: w / 2 - shape.chaise, x1: w / 2, z0: front, z1: d / 2});
  return blocks;
}
/** A corner of a sofa's footprint where a leg stands, and which way out of the footprint it faces (signs, across and
 * forward): an inner corner, where a chaise meets the run's front, faces the open floor in front of the run. */
interface SofaCorner {
  x: number;
  z: number;
  out: Flat;
}
function sofaCorners(w: number, d: number, shape: SofaShape): SofaCorner[] {
  const left = -w / 2;
  const right = w / 2;
  const back = -d / 2;
  const front = d / 2;
  const runFront = back + shape.run;
  const corners: SofaCorner[] = [
    {x: left, z: back, out: [-1, -1]},
    {x: right, z: back, out: [1, -1]},
  ];
  if (shape.right && shape.run < d) {
    corners.push({x: right, z: front, out: [1, 1]});
    corners.push({x: right - shape.chaise, z: front, out: [-1, 1]});
    corners.push({x: right - shape.chaise, z: runFront, out: [-1, 1]});
  } else {
    corners.push({x: right, z: runFront, out: [1, 1]});
  }
  if (shape.left && shape.run < d) {
    corners.push({x: left + shape.chaise, z: runFront, out: [1, 1]});
    corners.push({x: left + shape.chaise, z: front, out: [1, 1]});
    corners.push({x: left, z: front, out: [-1, 1]});
  } else {
    corners.push({x: left, z: runFront, out: [-1, 1]});
  }
  return corners;
}
/** How deep an arm is: the whole depth on a chaise's side, else the run's. */
const sofaArmDepth = (d: number, shape: SofaShape, side: -1 | 1): number =>
  (side < 0 ? shape.left : shape.right) && shape.run < d ? d : shape.run;
/** A tapered oak leg splayed out from the corner it stands at (towards `out`, by default away from the sofa's middle),
 * `height` tall, its top at (x, height, z). */
function splayedLeg(
  g: THREE.Object3D,
  m: THREE.Material,
  height: number,
  x: number,
  z: number,
  out: Flat = [Math.sign(x), Math.sign(z)],
): void {
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.013, height, 14), m);
  const splay = 0.12;
  const [outX, outZ] = out;
  leg.position.set(x + outX * splay * height * 0.5, height / 2, z + outZ * splay * height * 0.5);
  leg.rotation.set(outZ * splay, 0, -outX * splay);
  leg.castShadow = leg.receiveShadow = true;
  g.add(leg);
}
/** Where a sofa's seat cushions lie, in its own frame: across `width` between its arms, on the frame's top at `bottom`, from
 * its back's face at `back` (z) to its front. A sofa bed's mattress lies there. */
interface SofaSeat {
  width: number;
  bottom: number;
  back: number;
}
/** A Scandinavian sofa's oak legs and the frame they carry, metres. */
const SCANDI_SOFA = {leg: 0.17, frame: 0.13};
const scandiOak = (): THREE.Material =>
  realMaterials() ? surfaceMaterial('oak', 0xb98d5e) : mat(0xb98d5e, 0.5);
/** `bed`: a sofa bed's frame unfolded, without its seat and back cushions and pillows. */
function scandiSofa(
  g: THREE.Object3D,
  item: GenItem,
  armchair: boolean,
  shape = straightShape(item),
  bed = false,
): SofaSeat {
  const {w, d, h} = item;
  const M = softMats(item.color);
  const oak = scandiOak();
  const legHeight = SCANDI_SOFA.leg;
  const frameHeight = SCANDI_SOFA.frame;
  const arm = armchair ? 0.085 : 0.09;
  const armTop = Math.min(0.6, h - 0.14);
  const backDepth = 0.13;
  const inset = 0.06;
  // a leg at each corner of the footprint, and one in the middle of a long back and of a long run's front
  for (const corner of sofaCorners(w, d, shape))
    splayedLeg(
      g,
      oak,
      legHeight,
      corner.x - corner.out[0] * inset,
      corner.z - corner.out[1] * inset,
      corner.out,
    );
  const runFront = -d / 2 + shape.run;
  const frontFrom = shape.left && shape.run < d ? -w / 2 + shape.chaise : -w / 2;
  const frontTo = shape.right && shape.run < d ? w / 2 - shape.chaise : w / 2;
  if (w > 2.2) splayedLeg(g, oak, legHeight, 0.0001, -d / 2 + inset);
  if (frontTo - frontFrom > 2.2)
    splayedLeg(g, oak, legHeight, (frontFrom + frontTo) / 2 + 0.0001, runFront - inset);
  for (const block of sofaBlocks(w, d, shape))
    part(
      g,
      block.x1 - block.x0,
      frameHeight,
      block.z1 - block.z0,
      oak,
      (block.x0 + block.x1) / 2,
      legHeight,
      (block.z0 + block.z1) / 2,
      0.02,
    );
  for (const side of [-1, 1] as const) {
    const armDepth = sofaArmDepth(d, shape, side);
    part(
      g,
      arm,
      armTop - legHeight,
      armDepth,
      M.fab,
      side * (w / 2 - arm / 2),
      legHeight,
      -d / 2 + armDepth / 2,
      0.04,
    );
  }
  const backTop = h - 0.16;
  part(g, w - 2 * arm, backTop - legHeight, backDepth, M.frame, 0, legHeight, -d / 2 + backDepth / 2, 0.035);
  const innerWidth = w - 2 * arm;
  const seatBottom = legHeight + frameHeight;
  const seat = {width: innerWidth, bottom: seatBottom, back: -d / 2 + backDepth};
  if (bed) return seat;
  const seats = sofaSeats(w, shape, arm);
  // one bench cushion across the run's seat, and one along each chaise
  const seatBack = -d / 2 + backDepth + 0.01;
  const benches: Array<{span: Span; front: number}> = [
    {span: seats.run, front: runFront},
    ...seats.chaises.map(span => ({span, front: d / 2})),
  ];
  benches.forEach(({span, front}, index) =>
    sewn(
      g,
      'cushion',
      span[1] - span[0] - 0.01,
      0.13,
      front - seatBack,
      M.cush,
      (span[0] + span[1]) / 2,
      seatBottom,
      (seatBack + front) / 2,
      {
        seed: 3 + index,
      },
    ),
  );
  const backs = armchair ? 1 : Math.max(2, Math.round(innerWidth / 0.75));
  const backWidth = innerWidth / backs;
  const backBottom = seatBottom + 0.11;
  for (let i = 0; i < backs; i++)
    sewn(
      g,
      'back',
      backWidth - 0.02,
      h - backBottom,
      0.18,
      M.cush,
      -innerWidth / 2 + backWidth * (i + 0.5),
      backBottom,
      -d / 2 + backDepth + 0.08,
      {
        upright: true,
        lean: 0.16,
        seed: i + 5,
      },
    );
  if (!armchair && w >= 1.6) {
    pillow(g, M.pil, -(innerWidth / 2 - 0.26), -d / 2 + backDepth + 0.3, 0.22);
    pillow(g, M.pil2, innerWidth / 2 - 0.26, -d / 2 + backDepth + 0.3, -0.22);
  }
  return seat;
}
/** A low sofa's shadow plinth (set in from the edges) and the body on it, metres. */
const LOW_SOFA = {plinth: 0.06, plinthInset: 0.08, body: 0.2};
const plinthShadow = (): THREE.Material => mat(0x1d1c1b, 0.8);
/** `bed`: a sofa bed's frame unfolded, without its seat and back cushions and pillows. */
function lowSofa(
  g: THREE.Object3D,
  item: GenItem,
  armchair: boolean,
  shape = straightShape(item),
  bed = false,
): SofaSeat {
  const {w, d, h} = item;
  const M = softMats(item.color);
  const plinth = LOW_SOFA.plinth;
  const plinthInset = LOW_SOFA.plinthInset;
  const bodyHeight = LOW_SOFA.body;
  const arm = armchair ? 0.2 : Math.min(0.3, Math.max(0.21, w * 0.128));
  const frameTop = Math.min(h - 0.06, 0.62);
  const backDepth = 0.2;
  const shadow = plinthShadow();
  const blocks = sofaBlocks(w, d, shape);
  // the plinth under each block, set back from the footprint's outer edges and running on into the block it joins
  blocks.forEach((block, index) => {
    const z0 = index === 0 ? block.z0 + plinthInset : block.z0 - plinthInset;
    const z1 = block.z1 - plinthInset;
    part(
      g,
      block.x1 - block.x0 - 2 * plinthInset,
      plinth,
      z1 - z0,
      shadow,
      (block.x0 + block.x1) / 2,
      0,
      (z0 + z1) / 2,
      0.004,
    );
  });
  for (const block of blocks)
    part(
      g,
      block.x1 - block.x0,
      bodyHeight,
      block.z1 - block.z0,
      M.frame,
      (block.x0 + block.x1) / 2,
      plinth,
      (block.z0 + block.z1) / 2,
      0.05,
    );
  for (const side of [-1, 1] as const) {
    const armDepth = sofaArmDepth(d, shape, side);
    part(
      g,
      arm,
      frameTop - plinth,
      armDepth,
      M.fab,
      side * (w / 2 - arm / 2),
      plinth,
      -d / 2 + armDepth / 2,
      0.07,
    );
  }
  part(g, w - 2 * arm + 0.02, frameTop - plinth, backDepth, M.frame, 0, plinth, -d / 2 + backDepth / 2, 0.07);
  const innerWidth = w - 2 * arm;
  const seatBottom = plinth + bodyHeight;
  const seat = {width: innerWidth, bottom: seatBottom, back: -d / 2 + backDepth};
  if (bed) return seat;
  const spans = sofaSeats(w, shape, arm);
  const runFront = -d / 2 + shape.run;
  const seatBack = -d / 2 + backDepth;
  // the run's seat in cushions about 85 cm wide (two at least on a straight sofa), one long cushion on each chaise
  const runWidth = spans.run[1] - spans.run[0];
  const fewest = armchair ? 1 : spans.chaises.length ? 1 : 2;
  const seats = armchair ? 1 : Math.max(fewest, Math.round(runWidth / 0.85));
  const seatWidth = runWidth / seats;
  for (let i = 0; i < seats; i++)
    sewn(
      g,
      'cushion',
      seatWidth - 0.012,
      0.19,
      runFront - seatBack - 0.012,
      M.cush,
      spans.run[0] + seatWidth * (i + 0.5),
      seatBottom,
      (seatBack + runFront) / 2,
      {
        seed: i + 1,
      },
    );
  spans.chaises.forEach((span, index) =>
    sewn(
      g,
      'cushion',
      span[1] - span[0] - 0.012,
      0.19,
      d / 2 - seatBack - 0.012,
      M.cush,
      (span[0] + span[1]) / 2,
      seatBottom,
      (seatBack + d / 2) / 2,
      {
        seed: index + 11,
      },
    ),
  );
  // plump back cushions along the whole back, their tops over the frame
  const backs = armchair ? 1 : Math.max(2, Math.round(innerWidth / 0.85));
  const backWidth = innerWidth / backs;
  const backBottom = seatBottom + 0.16;
  for (let i = 0; i < backs; i++)
    sewn(
      g,
      'back',
      backWidth - 0.03,
      h - backBottom,
      0.26,
      M.cush,
      -innerWidth / 2 + backWidth * (i + 0.5),
      backBottom,
      -d / 2 + backDepth + 0.1,
      {
        upright: true,
        lean: 0.2,
        seed: i + 8,
      },
    );
  if (!armchair && w >= 1.8) {
    pillow(g, M.pil, -(innerWidth / 2 - 0.3), -d / 2 + backDepth + 0.36, 0.18);
    pillow(g, M.pil2, innerWidth / 2 - 0.3, -d / 2 + backDepth + 0.36, -0.18);
  }
  return seat;
}
// ---------- curved upholstery ----------
/** Upholstery: the item's own fabric or leather (its tex) in its colour, else the style's surface. */
function upholsteryOf(item: GenItem, fallback: string): THREE.Material {
  const colour = hexOf(item.color);
  if (!realMaterials()) return mat(colour, 0.9);
  const kind = isSurface(item.tex) ? SURFACES[item.tex].kind : null;
  const surface = kind === 'fabric' || kind === 'leather' ? item.tex! : fallback;
  return surfaceMaterial(surface, colour);
}
/** A swept piece (sweep.ts) in g. */
function addSwept(
  g: THREE.Object3D,
  steps: SweepStep[],
  m: THREE.Material,
  options: SweepOptions,
): THREE.Mesh {
  const mesh = new THREE.Mesh(sweep(steps, options), m);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
/**
 * A square pillow `size` across on a seat at `seatTop`, its middle at (x, z), turned by `turn` and leaning back against what
 * is behind.
 */
function pillowAt(
  g: THREE.Object3D,
  m: THREE.Material,
  seatTop: number,
  x: number,
  z: number,
  turn: number,
  seed: number,
  size = 0.46,
): void {
  const holder = new THREE.Group();
  holder.position.set(x, 0, z);
  holder.rotation.y = turn;
  // its bottom pressed down into the seat cushion
  sewn(holder, 'square', size, size - 0.02, 0.15, m, 0, seatTop - 0.07, 0, {upright: true, lean: 0.34, seed});
  g.add(holder);
}

// The sofa's 'curved' (a crescent): its back and its seat follow one arc, bowed back at the middle and coming forward at the
// ends, so the people on it sit turned towards each other. A tight back of one piece, rounding down at its ends; the seat
// long cushions bent along the arc; on a dark plinth set back in its shadow. In the item's fabric (its tex), else bouclé.
const CURVED_SOFA = {
  /** from the back's outside to the seat's front, along a radius */
  depth: 0.9,
  back: 0.22,
  plinth: 0.05,
  plinthInset: 0.07,
  frameTop: 0.29,
  cushion: 0.15,
  /** how far the back's top comes down at its ends */
  endDrop: 0.16,
  edge: 0.05,
  /** a seat cushion's length along the arc, about */
  cushionLength: 0.9,
};
/** The arc a curved sofa follows: its back's outside radius, the half angle it spans, the axis's z and its depth. */
interface SofaArc {
  radius: number;
  half: number;
  centreZ: number;
  depth: number;
}
/**
 * The arc of a curved sofa w wide and d deep: its back's middle on the back edge, its back's outside corners on the sides
 * and its seat's front ends on the front edge. The first half angle that reaches d; one too shallow to reach it takes the
 * angle that comes nearest.
 */
function curvedSofaArc(w: number, d: number): SofaArc {
  const depth = Math.min(CURVED_SOFA.depth, d - 0.05);
  const reach = (half: number): number => (w / 2) * Math.tan(half / 2) + depth * Math.cos(half);
  const smallest = 0.02;
  const largest = 1.45;
  const step = 0.005;
  let half = smallest;
  let best = smallest;
  for (let angle = smallest; angle <= largest; angle += step) {
    if (reach(angle) > reach(best)) best = angle;
    if (reach(angle) >= d) {
      // between the step before and this one: halved down to a fraction of a degree
      let low = angle - step;
      let high = angle;
      for (let i = 0; i < 20; i++) {
        const middle = (low + high) / 2;
        if (reach(middle) < d) low = middle;
        else high = middle;
      }
      half = high;
      break;
    }
    half = best;
  }
  const radius = w / (2 * Math.sin(half));
  return {radius, half, centreZ: -d / 2 + radius, depth};
}
function curvedSofa(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const cloth = upholsteryOf(item, 'boucle');
  const M = softMats(item.color);
  const {radius, half, centreZ, depth} = curvedSofaArc(w, d);
  const {back, plinth, plinthInset, frameTop, cushion, endDrop, edge} = CURVED_SOFA;
  const front = radius - depth;
  const steps = 96;
  // a piece's half angle: its end, rounded by `round`, kept inside the sofa's at its inner radius
  const halfFor = (inner: number, round: number): number => half - round / inner;
  const upright = (bottom: number, top: number, thickness: number) => () => ({bottom, top, thickness});
  // the plinth, set in from every edge
  const plinthRadius = radius - depth / 2;
  const plinthHalf = halfFor(front + plinthInset, plinthInset);
  addSwept(
    g,
    ellipseSteps(
      plinthRadius,
      plinthRadius,
      centreZ,
      -plinthHalf,
      plinthHalf,
      steps,
      upright(0, plinth + 0.01, depth - 2 * plinthInset),
    ),
    plinthShadow(),
    {square: 8, endRound: 0.005},
  );
  // the seat's frame, the whole depth
  const frameHalf = halfFor(front, edge);
  addSwept(
    g,
    ellipseSteps(
      plinthRadius,
      plinthRadius,
      centreZ,
      -frameHalf,
      frameHalf,
      steps,
      upright(plinth, frameTop, depth),
    ),
    cloth,
    {square: 5, endRound: edge},
  );
  // the back: down to the plinth outside, its top rounding down over its last stretch to each end
  const backRadius = radius - back / 2;
  const backRound = back * 0.48;
  const backHalf = halfFor(radius - back, backRound);
  addSwept(
    g,
    ellipseSteps(backRadius, backRadius, centreZ, -backHalf, backHalf, steps, angle => ({
      bottom: plinth,
      top: h - endDrop * THREE.MathUtils.smoothstep(Math.abs(angle) / backHalf, 0.62, 1),
      thickness: back,
    })),
    cloth,
    {square: 3.2, endRound: backRound},
  );
  // the seat: cushions bent along the arc between the back and the front
  const seatRadius = radius - back - (depth - back) / 2;
  const seatHalf = halfFor(front, 0.012);
  const seatLength = 2 * seatHalf * seatRadius;
  const count = Math.max(2, Math.round(seatLength / CURVED_SOFA.cushionLength));
  const length = seatLength / count;
  for (let i = 0; i < count; i++) {
    const seat = sewn(
      g,
      'cushion',
      length - 0.014,
      cushion,
      depth - back - 0.012,
      cloth,
      -seatLength / 2 + length * (i + 0.5),
      frameTop,
      centreZ - seatRadius,
      {seed: i + 1},
    );
    bendRound(seat, centreZ, seatRadius);
  }
  // two pillows against the back, turned with it
  const pillowRadius = radius - back - 0.13;
  const seatTop = frameTop + cushion;
  ([-1, 1] as const).forEach((side, index) => {
    const angle = side * half * 0.5;
    pillowAt(
      g,
      index === 0 ? M.pil : M.pil2,
      seatTop,
      pillowRadius * Math.sin(angle),
      centreZ - pillowRadius * Math.cos(angle),
      -angle - side * 0.2,
      index + 2,
      0.38,
    );
  });
}

// The armchair's 'barrel': a round tub chair. One upholstered band wraps from arm to arm round the back at nearly one height,
// a plump round cushion sits inside it, and it swivels on a round plinth set back in its shadow. In the item's fabric (its
// tex), else bouclé.
const BARREL_CHAIR = {
  plinth: 0.035,
  frameTop: 0.3,
  band: 0.15,
  cushion: 0.12,
  /** how far round the band goes each way from the back, radians */
  reach: Math.PI * 0.7,
  /** how far its top comes down towards the arms' ends */
  armDrop: 0.1,
};
function barrelChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const cloth = upholsteryOf(item, 'boucle');
  const {plinth, frameTop, band, cushion, reach, armDrop} = BARREL_CHAIR;
  // the swivel: a dark bronze disc under the drum
  cyl(g, 0.5, plinth + 0.01, mat(0x3a332b, 0.35, 0.7), 0, 0, 0, {sx: w - 0.16, sz: d - 0.16, seg: 48});
  ovalCushion(g, cloth, w - 0.05, d - 0.05, frameTop - plinth - 0.03, 0, plinth, 0);
  const radiusX = w / 2 - band / 2;
  const radiusZ = d / 2 - band / 2;
  addSwept(
    g,
    ellipseSteps(radiusX, radiusZ, 0, -reach, reach, 120, angle => ({
      bottom: plinth + 0.005,
      top: h - armDrop * THREE.MathUtils.smoothstep(Math.abs(angle) / reach, 0.3, 1),
      thickness: band,
    })),
    cloth,
    {square: 4, endRound: band * 0.48},
  );
  ovalCushion(g, cloth, w - 2 * band + 0.06, d - band - 0.02, cushion, 0, frameTop - 0.03, band / 2 - 0.01);
}

// The sofa's 'cloud': deep, low and overstuffed. Arms as thick as a pillow is wide and rounded all over, plump deep seat
// cushions and big soft back cushions, slipcovered down to a thin shadow at the floor. Straight, corner or U. In the item's
// fabric (its tex), else linen.
const CLOUD_SOFA = {
  plinth: 0.025,
  plinthInset: 0.1,
  frameTop: 0.25,
  armTop: 0.6,
  back: 0.26,
  seat: 0.21,
  backCushion: 0.3,
  round: 0.08,
};
function cloudSofa(g: THREE.Object3D, item: GenItem, armchair: boolean, shape = straightShape(item)): void {
  const {w, d, h} = item;
  const cloth = upholsteryOf(item, 'linen');
  const M = softMats(item.color);
  const {plinth, plinthInset, frameTop, back, seat, backCushion, round} = CLOUD_SOFA;
  const arm = armchair ? 0.22 : Math.min(0.32, Math.max(0.24, w * 0.11));
  const armTop = Math.min(CLOUD_SOFA.armTop, h - 0.14);
  const backTop = h - 0.2;
  const blocks = sofaBlocks(w, d, shape);
  // the thin shadow at the floor under each block, set back from its outer edges
  blocks.forEach((block, index) => {
    const z0 = index === 0 ? block.z0 + plinthInset : block.z0 - plinthInset;
    const z1 = block.z1 - plinthInset;
    part(
      g,
      block.x1 - block.x0 - 2 * plinthInset,
      plinth + 0.01,
      z1 - z0,
      plinthShadow(),
      (block.x0 + block.x1) / 2,
      0,
      (z0 + z1) / 2,
      0.004,
    );
  });
  for (const block of blocks)
    part(
      g,
      block.x1 - block.x0,
      frameTop - plinth,
      block.z1 - block.z0,
      cloth,
      (block.x0 + block.x1) / 2,
      plinth,
      (block.z0 + block.z1) / 2,
      round,
    );
  // the arms: one soft roll each, rounded at both ends
  for (const side of [-1, 1] as const) {
    const armDepth = sofaArmDepth(d, shape, side);
    const x = side * (w / 2 - arm / 2);
    const ends = Math.min(0.1, arm * 0.4);
    addSwept(
      g,
      lineSteps([x, -d / 2 + ends], [x, -d / 2 + armDepth - ends], 16, () => ({
        bottom: plinth,
        top: armTop,
        thickness: arm,
      })),
      cloth,
      {square: 3, endRound: ends},
    );
  }
  part(g, w - 2 * arm + 0.06, backTop - plinth, back, cloth, 0, plinth, -d / 2 + back / 2, round);
  const innerWidth = w - 2 * arm;
  const spans = sofaSeats(w, shape, arm);
  const runFront = -d / 2 + shape.run;
  const seatBack = -d / 2 + back;
  // the run's seat in cushions about 95 cm wide (two at least on a straight sofa), one long cushion on each chaise
  const runWidth = spans.run[1] - spans.run[0];
  const fewest = armchair || spans.chaises.length ? 1 : 2;
  const seats = armchair ? 1 : Math.max(fewest, Math.round(runWidth / 0.95));
  const seatWidth = runWidth / seats;
  for (let i = 0; i < seats; i++)
    sewn(
      g,
      'cushion',
      seatWidth - 0.01,
      seat,
      runFront - seatBack - 0.01,
      cloth,
      spans.run[0] + seatWidth * (i + 0.5),
      frameTop,
      (seatBack + runFront) / 2,
      {seed: i + 1},
    );
  spans.chaises.forEach((span, index) =>
    sewn(
      g,
      'cushion',
      span[1] - span[0] - 0.01,
      seat,
      d / 2 - seatBack - 0.01,
      cloth,
      (span[0] + span[1]) / 2,
      frameTop,
      (seatBack + d / 2) / 2,
      {seed: index + 11},
    ),
  );
  // big back cushions along the whole back, over its top: as tall as reaches the sofa's top once leant back
  const seatTop = frameTop + seat;
  const backBottom = seatTop - 0.04;
  const lean = 0.24;
  const backHeight = (2 * (h - 0.01 - backBottom) - backCushion * Math.sin(lean)) / (1 + Math.cos(lean));
  const backs = armchair ? 1 : Math.max(2, Math.round(innerWidth / 0.95));
  const backWidth = innerWidth / backs;
  for (let i = 0; i < backs; i++)
    sewn(
      g,
      'back',
      backWidth - 0.02,
      backHeight,
      backCushion,
      cloth,
      -innerWidth / 2 + backWidth * (i + 0.5),
      backBottom,
      -d / 2 + back + backCushion / 2 - 0.06,
      {upright: true, lean, seed: i + 8},
    );
  if (!armchair && w >= 1.8) {
    const pillowZ = -d / 2 + back + backCushion + 0.06;
    pillowAt(g, M.pil, seatTop, -(innerWidth / 2 - 0.3), pillowZ, 0.18, 2, 0.4);
    pillowAt(g, M.pil2, seatTop, innerWidth / 2 - 0.3, pillowZ, -0.18, 3, 0.4);
  }
}

// The sofa's and the armchair's 'channel' (a tuxedo): back and arms of one height, their insides stitched in upright channels,
// one long seat cushion, on slim brass legs. In the item's fabric (its tex), else velvet.
const CHANNEL_SOFA = {
  leg: 0.13,
  frameTop: 0.33,
  cushion: 0.12,
  back: 0.2,
  arm: 0.17,
  channel: 0.15,
  puff: 0.035,
};
/** A channel-stitched face (tufting.ts) in g, its seams darker: centred at (x, y, z), turned by `turn` from facing +z. */
function channelFace(
  g: THREE.Object3D,
  m: THREE.Material,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  turn: number,
): void {
  const {channel, puff} = CHANNEL_SOFA;
  const geometry = channelPanel(width, height, {across: channel, puff, roll: 0.025});
  shadeVertices(geometry, (_x, _y, depth) => 0.62 + 0.38 * THREE.MathUtils.clamp(depth / puff, 0, 1));
  const face = new THREE.Mesh(geometry, shadedByVertex(m));
  face.position.set(x, y, z);
  face.rotation.y = turn;
  face.castShadow = face.receiveShadow = true;
  g.add(face);
}
function channelSofa(g: THREE.Object3D, item: GenItem, armchair: boolean): void {
  const {w, d, h} = item;
  const cloth = upholsteryOf(item, 'velvet');
  const M = softMats(item.color);
  const {leg, frameTop, cushion, back} = CHANNEL_SOFA;
  const arm = armchair ? 0.14 : CHANNEL_SOFA.arm;
  const inset = 0.06;
  const legs: Flat[] = [
    [-w / 2 + inset, -d / 2 + inset],
    [w / 2 - inset, -d / 2 + inset],
    [-w / 2 + inset, d / 2 - inset],
    [w / 2 - inset, d / 2 - inset],
  ];
  if (w > 2.2) legs.push([0, -d / 2 + inset], [0, d / 2 - inset]);
  for (const [x, z] of legs) {
    cyl(g, 0.017, leg, brass(), x, 0, z, {rb: 0.009, seg: 16});
    cyl(g, 0.019, 0.012, brass(), x, leg - 0.012, z, {seg: 16});
  }
  // the body: the back and the arms of one height, the seat's frame between them
  part(g, w - 2 * arm + 0.04, h - leg, back, cloth, 0, leg, -d / 2 + back / 2, 0.035);
  for (const side of [-1, 1]) part(g, arm, h - leg, d, cloth, side * (w / 2 - arm / 2), leg, 0, 0.04);
  part(g, w - 2 * arm + 0.02, frameTop - leg, d - back, cloth, 0, leg, back / 2, 0.03);
  const innerWidth = w - 2 * arm;
  sewn(g, 'cushion', innerWidth - 0.01, cushion, d - back - 0.02, cloth, 0, frameTop, back / 2, {seed: 3});
  // the channels inside the back and the arms, from under the cushion's top to the top
  const faceBottom = frameTop + cushion * 0.6;
  const faceTop = h - 0.012;
  const faceY = (faceBottom + faceTop) / 2;
  channelFace(g, cloth, innerWidth, faceTop - faceBottom, 0, faceY, -d / 2 + back, 0);
  for (const side of [-1, 1] as const)
    channelFace(
      g,
      cloth,
      d - back - 0.02,
      faceTop - faceBottom,
      side * (w / 2 - arm),
      faceY,
      back / 2 - 0.01,
      (-side * Math.PI) / 2,
    );
  if (!armchair && w >= 1.6) {
    const seatTop = frameTop + cushion;
    pillowAt(g, M.pil, seatTop, -(innerWidth / 2 - 0.26), -d / 2 + back + 0.12, 0.22, 2, 0.4);
    pillowAt(g, M.pil2, seatTop, innerWidth / 2 - 0.26, -d / 2 + back + 0.12, -0.22, 3, 0.4);
  }
}

// The armchair's 'wingback' (neoclassic): a tall back raked a little, its sides flaring forward into wings that sweep down
// onto rolled arms, a loose seat cushion on an upholstered deck, tapered walnut legs, the back ones raked. In the item's
// fabric (its tex), else velvet.
const WINGBACK = {
  leg: 0.17,
  deck: 0.35,
  cushion: 0.12,
  back: 0.12,
  side: 0.1,
  armTop: 0.62,
  roll: 0.06,
  /** how far the back leans back, radians */
  rake: 0.13,
  /** the share of the sides' depth the wings take, from the back */
  wing: 0.55,
};
function wingbackChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const cloth = upholsteryOf(item, 'velvet');
  const wood = realMaterials() ? surfaceMaterial('walnut', 0x3a2416) : mat(0x3a2416, 0.45);
  const {leg, deck, cushion, back, side, roll, rake, wing} = WINGBACK;
  const armTop = Math.min(WINGBACK.armTop, h - 0.3);
  // the legs: tapered, the back ones raked out behind
  for (const x of [-1, 1]) {
    const legX = x * (w / 2 - 0.07);
    taperedLeg(
      g,
      wood,
      0.02,
      0.013,
      new THREE.Vector3(legX, leg + 0.01, d / 2 - 0.08),
      new THREE.Vector3(legX, 0, d / 2 - 0.08),
    );
    taperedLeg(
      g,
      wood,
      0.02,
      0.013,
      new THREE.Vector3(legX, leg + 0.01, -d / 2 + 0.1),
      // raked, its foot's rim would dip under the floor
      new THREE.Vector3(legX, 0.005, -d / 2 + 0.04),
    );
  }
  // the deck between the legs and the seat cushion
  part(g, w - 0.02, deck - leg, d - 0.06, cloth, 0, leg, 0.01, 0.03);
  // the sides: a wing high at the back sweeping down onto the arm, in one piece down to the deck
  const back0 = -d / 2 + 0.03;
  const front = d / 2 - 0.04;
  const wingTop = h - 0.07;
  for (const x of [-1, 1] as const) {
    const sideX = x * (w / 2 - side / 2 - 0.005);
    addSwept(
      g,
      lineSteps([sideX, back0 + 0.04], [sideX, front - roll], 40, share => {
        const fall = THREE.MathUtils.smoothstep(share / wing, 0.12, 1);
        return {
          bottom: leg + 0.02,
          top: armTop - 0.03 + (wingTop - armTop + 0.03) * (1 - fall),
          thickness: side,
        };
      }),
      cloth,
      {square: 3.2, endRound: 0.04},
    );
    // the rolled arm over the side's front stretch
    const rollX = x * (w / 2 - side / 2 - 0.012);
    addSwept(
      g,
      lineSteps([rollX, back0 + (front - back0) * (wing - 0.05)], [rollX, front - roll], 20, () => ({
        bottom: armTop - 2 * roll + 0.01,
        top: armTop,
        thickness: side + 0.02,
      })),
      cloth,
      {square: 2.3, endRound: roll * 0.95},
    );
  }
  // the back: raked from the deck, a little higher in the middle
  const backZ = -d / 2 + 0.06 + back / 2;
  const holder = new THREE.Group();
  holder.position.set(0, deck - 0.06, backZ);
  holder.rotation.x = -rake;
  g.add(holder);
  const backHalf = w / 2 - side - 0.005;
  const backHeight = (h - 0.02 - (deck - 0.06)) / Math.cos(rake);
  addSwept(
    holder,
    lineSteps([-backHalf, 0], [backHalf, 0], 32, share => ({
      bottom: 0,
      top: backHeight - 0.03 * (2 * share - 1) ** 2,
      thickness: back,
    })),
    cloth,
    {square: 3.5, endRound: 0.02},
  );
  // the seat cushion, from the back's face to the front
  const cushionBack = backZ + back / 2 - 0.02;
  sewn(
    g,
    'cushion',
    w - 2 * side - 0.01,
    cushion,
    front - cushionBack,
    cloth,
    0,
    deck,
    (cushionBack + front) / 2,
    {seed: 4},
  );
}

// ---------- cane ----------
// Woven cane (rattan) in the classic six-way weave: strands in pairs up and across and single ones on both diagonals, leaving
// small octagons open. A picture of one repeat made once (no DOM needed), its holes cut out where it is drawn; far away its
// smaller copies blend the holes in, and the weave reads as a light panel.
const CANE = {
  /** one repeat of the weave, metres */
  repeat: 0.026,
  pixels: 64,
  colour: [214, 183, 134],
};
let caneShared: THREE.MeshStandardMaterial | null = null;
/** The weave's picture: its colour, and its alpha 0 in the octagons. */
function canePicture(): THREE.DataTexture {
  const size = CANE.pixels;
  const data = new Uint8Array(size * size * 4);
  const [red, green, blue] = CANE.colour;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      // the repeat centred on its octagon
      const u = Math.abs((x + 0.5) / size - 0.5);
      const v = Math.abs((y + 0.5) / size - 0.5);
      const octagon = Math.max(u / 0.27, v / 0.27, (u + v) / 0.38);
      // 0 inside, 1 out, over about a pixel
      const solid = THREE.MathUtils.clamp((octagon - 1) * size * 0.3 + 0.5, 0, 1);
      // the strands: pairs along the repeat's edges (a dark line between the two), the diagonals across its corners
      const upright = u > 0.27 && v < 0.27;
      const across = v > 0.27 && u < 0.27;
      const pairLine = upright ? 0.5 - u : across ? 0.5 - v : 1;
      const ridge = upright
        ? Math.sin(((u - 0.27) / 0.23) * Math.PI)
        : across
          ? Math.sin(((v - 0.27) / 0.23) * Math.PI)
          : 0.6;
      const crossing = !upright && !across && u > 0.2 && v > 0.2 ? 0.86 : 1;
      const rim = THREE.MathUtils.clamp((octagon - 1) * 6, 0, 1);
      const shade = (0.72 + 0.28 * ridge) * crossing * (pairLine < 0.025 ? 0.7 : 1) * (0.8 + 0.2 * rim);
      const index = (y * size + x) * 4;
      data[index] = Math.round(red * shade);
      data[index + 1] = Math.round(green * shade);
      data[index + 2] = Math.round(blue * shade);
      data[index + 3] = Math.round(255 * solid);
    }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
/** The cane's material: its picture, the octagons cut out, seen from both sides. */
function caneMaterial(): THREE.MeshStandardMaterial {
  caneShared ??= new THREE.MeshStandardMaterial({
    map: canePicture(),
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.62,
  });
  return caneShared;
}
/** A sheet of cane `width` × `height` facing +z, its middle at the origin, `segments` across it (to bend it later). */
function caneSheet(width: number, height: number, segments = 1): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(width, height, segments, 1);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (uv.getX(i) * width) / CANE.repeat, (uv.getY(i) * height) / CANE.repeat);
  const mesh = new THREE.Mesh(geometry, caneMaterial());
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
// Danish paper cord, as a chair's seat is woven of it: the cord wraps round each of the seat's four rails, so the seat shows
// four triangles meeting along its diagonals, the strands in each running from its rail across the seat. The picture spans the
// whole seat (a part's top face, by its UVs), drawn for a seat of about this size.
const PAPER_CORD = {
  width: 0.46,
  depth: 0.38,
  /** one strand, metres */
  pitch: 0.0052,
  /** a twist of the cord along a strand, metres */
  twist: 0.006,
  pixels: 512,
  colour: [201, 180, 140],
  /** how steep the strands' relief is in the normal map */
  relief: 3.2,
};
/** The cord's height at a point of the seat (u across, v front to back, each 0 to 1): 1 on a strand's crown, 0 between. */
function paperCordHeight(u: number, v: number): {height: number; seam: number} {
  const {width, depth, pitch, twist} = PAPER_CORD;
  const fromEdges = [u * width, (1 - u) * width, v * depth, (1 - v) * depth];
  const nearest = Math.min(...fromEdges);
  const side = fromEdges.indexOf(nearest);
  // the next nearest edge: where it is as near, two triangles meet
  const second = Math.min(...fromEdges.filter((_, i) => i !== side));
  const seam = THREE.MathUtils.clamp((second - nearest) / 0.004, 0, 1);
  // a strand runs away from its rail: across it, the strands' number; along it, how far from the rail
  const sideways = side < 2;
  const across = sideways ? (v * depth) / pitch : (u * width) / pitch;
  const along = nearest;
  const crown = Math.sqrt(Math.sin(Math.PI * (((across % 1) + 1) % 1)));
  const twisted = 0.5 + 0.5 * Math.sin(Math.PI * 2 * (along / twist + (((across % 1) + 1) % 1)));
  return {height: crown * (0.86 + 0.14 * twisted) * (0.55 + 0.45 * seam), seam};
}
let paperCordShared: THREE.MeshStandardMaterial | null = null;
/** The paper cord seat's material: its picture and the strands' relief. */
function paperCordMaterial(): THREE.MeshStandardMaterial {
  if (paperCordShared) return paperCordShared;
  const size = PAPER_CORD.pixels;
  const heights = new Float32Array(size * size);
  const seams = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const {height, seam} = paperCordHeight((x + 0.5) / size, (y + 0.5) / size);
      heights[y * size + x] = height;
      seams[y * size + x] = seam;
    }
  const colours = new Uint8Array(size * size * 4);
  const normals = new Uint8Array(size * size * 4);
  const [red, green, blue] = PAPER_CORD.colour;
  const at = (x: number, y: number): number =>
    heights[THREE.MathUtils.clamp(y, 0, size - 1) * size + THREE.MathUtils.clamp(x, 0, size - 1)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const index = y * size + x;
      const shade = (0.68 + 0.32 * heights[index]) * (0.75 + 0.25 * seams[index]);
      colours[index * 4] = Math.round(red * shade);
      colours[index * 4 + 1] = Math.round(green * shade);
      colours[index * 4 + 2] = Math.round(blue * shade);
      colours[index * 4 + 3] = 255;
      const slopeX = (at(x + 1, y) - at(x - 1, y)) * PAPER_CORD.relief * 0.5;
      const slopeY = (at(x, y + 1) - at(x, y - 1)) * PAPER_CORD.relief * 0.5;
      const normal = new THREE.Vector3(-slopeX, -slopeY, 1).normalize();
      normals[index * 4] = Math.round((normal.x * 0.5 + 0.5) * 255);
      normals[index * 4 + 1] = Math.round((normal.y * 0.5 + 0.5) * 255);
      normals[index * 4 + 2] = Math.round((normal.z * 0.5 + 0.5) * 255);
      normals[index * 4 + 3] = 255;
    }
  const texture = (data: Uint8Array, colour: boolean): THREE.DataTexture => {
    const picture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    if (colour) picture.colorSpace = THREE.SRGBColorSpace;
    picture.magFilter = THREE.LinearFilter;
    picture.minFilter = THREE.LinearMipmapLinearFilter;
    picture.generateMipmaps = true;
    picture.anisotropy = 4;
    picture.needsUpdate = true;
    return picture;
  };
  paperCordShared = new THREE.MeshStandardMaterial({
    map: texture(colours, true),
    normalMap: texture(normals, false),
    roughness: 0.82,
  });
  return paperCordShared;
}
/** A seat woven of paper cord w × d, `thickness` thick, its bottom at (x, y, z). */
function paperCordSeat(
  g: THREE.Object3D,
  w: number,
  d: number,
  thickness: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  if (!realMaterials()) return part(g, w, thickness, d, mat(0xc9b48c, 0.9), x, y, z, 0.008);
  return part(g, w, thickness, d, paperCordMaterial(), x, y, z, 0.008);
}
/** A cane panel `width` × `height` facing +z (both ways), its middle at (x, y, z), turned by `turn` round the upright. */
function canePanel(
  g: THREE.Object3D,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  turn = 0,
): THREE.Mesh {
  const mesh = caneSheet(width, height);
  mesh.position.set(x, y, z);
  mesh.rotation.y = turn;
  g.add(mesh);
  return mesh;
}

// The armchair's 'cane' (Japandi): a solid oak frame, square legs running up under flat arms and a raked back frame, woven
// cane in the sides and the back, a loose seat cushion and a back cushion in the item's fabric and colour.
const CANE_CHAIR = {bar: 0.036, rail: 0.05, armTop: 0.6, seatRail: 0.3, cushion: 0.12, rake: 0.22};
function caneChair(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const oak = scandiOak();
  const cloth = upholsteryOf(item, 'linen');
  const {bar, rail, seatRail, cushion, rake} = CANE_CHAIR;
  const armTop = Math.min(CANE_CHAIR.armTop, h - 0.12);
  const legX = w / 2 - bar / 2 - 0.02;
  // the front legs set back under the arms' ends, the back legs at the back
  const frontZ = d / 2 - bar / 2 - 0.06;
  const backZ = -d / 2 + bar / 2 + 0.02;
  // the four legs, up to the arms
  for (const x of [-1, 1])
    for (const z of [frontZ, backZ]) part(g, bar, armTop - 0.025, bar, oak, x * legX, 0, z, 0.008);
  // the arms: flat boards over the legs, a little past the front ones
  const armBack = backZ - bar / 2;
  const armFront = frontZ + 0.05;
  for (const x of [-1, 1])
    part(g, 0.065, 0.026, armFront - armBack, oak, x * legX, armTop - 0.026, (armFront + armBack) / 2, 0.008);
  // each side: a low rail, the cane between it and the arm
  const sideBottom = 0.18;
  for (const x of [-1, 1]) {
    part(
      g,
      bar * 0.8,
      rail * 0.7,
      frontZ - backZ,
      oak,
      x * legX,
      sideBottom - rail * 0.7,
      (frontZ + backZ) / 2,
      0.006,
    );
    canePanel(
      g,
      frontZ - backZ - bar,
      armTop - 0.026 - sideBottom,
      x * legX,
      (armTop - 0.026 + sideBottom) / 2,
      (frontZ + backZ) / 2,
      Math.PI / 2,
    );
  }
  // the back: a raked frame standing on the seat, its top's back over the back legs
  const frameBottom = seatRail - 0.02;
  const frameHeight = (h - frameBottom) / Math.cos(rake) - 0.01;
  const backFrameZ = -d / 2 + bar * 0.45 + 0.005 + frameHeight * Math.sin(rake);
  // the seat: front and back rails, a deck, the cushion from the back frame to the front
  const frameWidth = 2 * legX - bar;
  part(g, frameWidth, rail, bar, oak, 0, seatRail - rail, frontZ, 0.006);
  part(g, frameWidth, rail, bar, oak, 0, seatRail - rail, backZ, 0.006);
  part(g, frameWidth, 0.02, frontZ - backZ, oak, 0, seatRail - 0.02, (frontZ + backZ) / 2, 0.004);
  const cushionBack = backFrameZ + bar * 0.45;
  const cushionFront = frontZ + bar / 2;
  sewn(
    g,
    'cushion',
    frameWidth - 0.01,
    cushion,
    cushionFront - cushionBack,
    cloth,
    0,
    seatRail,
    (cushionBack + cushionFront) / 2,
    {seed: 5},
  );
  const holder = new THREE.Group();
  holder.position.set(0, frameBottom, backFrameZ);
  holder.rotation.x = -rake;
  g.add(holder);
  for (const x of [-1, 1])
    part(holder, bar, frameHeight, bar * 0.9, oak, x * (frameWidth / 2 - bar / 2), 0, 0, 0.008);
  part(holder, frameWidth, rail, bar * 0.9, oak, 0, frameHeight - rail, 0, 0.008);
  part(holder, frameWidth, rail * 0.8, bar * 0.9, oak, 0, 0.06, 0, 0.006);
  canePanel(
    holder,
    frameWidth - 2 * bar,
    frameHeight - rail - 0.06 - rail * 0.8,
    0,
    (frameHeight - rail + 0.06 + rail * 0.8) / 2,
    0,
  );
  // a back cushion leaning on the cane, from the seat cushion to under the top rail
  const backBottom = (seatRail + cushion - frameBottom) / Math.cos(rake) - 0.015;
  const backHeight = frameHeight - 0.05 - backBottom;
  sewn(holder, 'back', frameWidth - 2 * bar - 0.02, backHeight, 0.13, cloth, 0, backBottom, 0.08, {
    upright: true,
    lean: 0,
    seed: 9,
  });
}
// ---------- grand beds ----------
// The bed's 'tufted' and 'channel' headboards: a tall upholstered headboard as wide as the bed, standing on the floor, over an
// upholstered base. 'tufted' (neoclassic): its face deep-buttoned in diamonds inside a rolled frame, the base on turned feet.
// 'channel' (modern): its face stitched in upright channels, the base floating over a plinth set back in the shadow. Drawn in
// the item's fabric or leather (its tex), else velvet, in its colour.
const GRAND_BED = {
  base: 0.08,
  baseTop: 0.32,
  frameRoll: 0.045,
};
function grandBed(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const colour = hexOf(item.color);
  const kind = isSurface(item.tex) ? SURFACES[item.tex].kind : null;
  const upholstery = kind === 'fabric' || kind === 'leather' ? item.tex! : 'velvet';
  const real = realMaterials();
  const cloth = real ? surfaceMaterial(upholstery, colour) : mat(colour, 0.85);
  const shaded = shadedByVertex(cloth);
  const tufted = item.v === 'tufted';
  const {base, baseTop, frameRoll} = GRAND_BED;
  const headDepth = tufted ? 0.13 : 0.09;
  const headBack = -d / 2;
  const headFront = headBack + headDepth;
  // the headboard's block, from the floor up
  part(
    g,
    w,
    h - (tufted ? frameRoll : 0),
    headDepth,
    cloth,
    0,
    0,
    headBack + headDepth / 2,
    tufted ? 0.03 : 0.025,
  );
  if (tufted) {
    // the frame: a roll along the top and down both sides, the diamonds inside it
    const rollZ = headFront - frameRoll * 0.6;
    roll(g, cloth, frameRoll, w, 0, h - frameRoll, rollZ, 'x');
    for (const side of [-1, 1]) {
      const sideRoll = new THREE.Mesh(
        new THREE.CapsuleGeometry(frameRoll, Math.max(0.001, h - frameRoll * 2), 8, 24),
        cloth,
      );
      sideRoll.position.set(side * (w / 2 - frameRoll), (h - frameRoll) / 2, rollZ);
      sideRoll.castShadow = sideRoll.receiveShadow = true;
      g.add(sideRoll);
    }
    const panelBottom = baseTop + 0.08;
    const panelTop = h - frameRoll * 1.6;
    const panelWidth = w - frameRoll * 3.2;
    const panel = tuftedPanel(panelWidth, panelTop - panelBottom, {seed: 7, border: 0.04});
    shadeVertices(panel.geometry, (_x, _y, z) => {
      const up = THREE.MathUtils.clamp((z + 0.018) / 0.05, 0, 1);
      return 0.55 + 0.45 * Math.pow(up, 0.7);
    });
    const face = new THREE.Mesh(panel.geometry, shaded);
    face.position.set(0, (panelBottom + panelTop) / 2, headFront - 0.004);
    face.castShadow = face.receiveShadow = true;
    g.add(face);
    const buttons = panel.buttons.map(at => {
      const button = new THREE.SphereGeometry(0.012, 10, 6);
      button.scale(1, 1, 0.45);
      button.translate(at.x, at.y + (panelBottom + panelTop) / 2, at.z + headFront - 0.004);
      shadeVertices(button, () => 0.55);
      return button;
    });
    const merged = mergeGeometries(buttons, false);
    buttons.forEach(button => button.dispose());
    if (merged) {
      const mesh = new THREE.Mesh(merged, shaded);
      mesh.castShadow = true;
      g.add(mesh);
    }
  } else {
    // upright channels over the whole face, their seams darker
    const face = channelPanel(w - 0.01, h - 0.01, {across: 0.17, puff: 0.032, roll: 0.03});
    shadeVertices(face, (_x, _y, z) => 0.6 + 0.4 * THREE.MathUtils.clamp(z / 0.032, 0, 1));
    const mesh = new THREE.Mesh(face, shaded);
    mesh.position.set(0, h / 2, headFront - 0.002);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  // the base, its foot at d / 2, on turned feet or over a dark plinth set back
  const baseWidth = w - (tufted ? 0.06 : 0.02);
  const baseDepth = d / 2 - headFront;
  const baseZ = headFront + baseDepth / 2;
  part(g, baseWidth, baseTop - base, baseDepth, cloth, 0, base, baseZ, 0.04);
  if (tufted) {
    const wood = real ? surfaceMaterial('walnut', 0x3a2416) : mat(0x3a2416, 0.45);
    for (const x of [-baseWidth / 2 + 0.07, baseWidth / 2 - 0.07])
      for (const z of [headFront + 0.07, d / 2 - 0.07]) bunFoot(g, wood, 0.034, base, x, z);
  } else {
    part(g, baseWidth - 0.2, base, baseDepth - 0.2, mat(0x1c1b1a, 0.8), 0, 0, baseZ, 0.004);
  }
  // the mattress and the bedding on it
  part(g, w - 0.08, 0.2, d - 0.16, mat(0xf1eee8, 0.85), 0, baseTop, 0.05, 0.05);
  madeBed(g, w, d, colour, item.color2, item.style);
}
// ---------- beds in the styles ----------
// The bed's 'platform' (Japandi): a low solid-wood platform wider and longer than its mattress, floating over a dark plinth
// set back in its shadow, a low headboard of the same wood. 'arched': a plump upholstered headboard with an arched top over an
// upholstered base, in bouclé unless the item has its own fabric. 'cane': a wooden frame on tapered legs, its headboard posts
// and rails with woven cane between them. 'canopy': four slim black steel posts joined by a frame at the top, round an
// upholstered headboard and base. Each made as every bed is (madeBed), on a mattress as high as its frame puts it.

/** Wood in the item's colour: oak or walnut veneer, any other colour lacquered over the wood. */
function woodIn(colour: string): THREE.Material {
  const hex = hexOf(colour);
  if (!realMaterials()) return mat(hex, 0.55);
  if (colour === 'oak' || colour === 'walnut') return surfaceMaterial(colour, hex);
  // a light colour is paint: lacquer tinted light keeps its own pale wood's grain
  if (new THREE.Color(hex).getHSL({h: 0, s: 0, l: 0}).l > 0.7) return mat(hex, 0.38);
  return surfaceMaterial('lacquerWood', hex);
}
/** A bed's soft parts: wood when the item is in a wood's colour, else upholstery in its fabric, or the style's. */
function bedBody(item: GenItem, fabric: string): THREE.Material {
  return item.color === 'oak' || item.color === 'walnut' ? woodIn(item.color) : upholsteryOf(item, fabric);
}
/** Where madeBed puts a mattress's top. */
const BED_MATTRESS_TOP = 0.52;
/**
 * The mattress and the made bedding of a sleeping area `w` × `d` (as a whole bed's, madeBed), its middle `z` along the bed
 * and its mattress's top at `top`.
 */
function madeMattress(g: THREE.Object3D, w: number, d: number, z: number, top: number, item: GenItem): void {
  const holder = new THREE.Group();
  holder.position.set(0, top - BED_MATTRESS_TOP, z);
  g.add(holder);
  part(holder, w - 0.06, 0.2, d - 0.16, mat(0xf1eee8, 0.85), 0, BED_MATTRESS_TOP - 0.2, 0.05, 0.05);
  madeBed(holder, w, d, hexOf(item.color), item.color2, item.style);
}

const PLATFORM_BED = {
  plinth: 0.08,
  plinthInset: 0.16,
  top: 0.27,
  /** the platform round the mattress at the sides and at the foot */
  ledge: 0.12,
  foot: 0.14,
  head: 0.06,
};
function platformBed(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const {plinth, plinthInset, top, ledge, foot, head} = PLATFORM_BED;
  part(g, w - 2 * plinthInset, plinth + 0.01, d - 2 * plinthInset, plinthShadow(), 0, 0, 0, 0.004);
  part(g, w, top - plinth, d - head, wood, 0, plinth, head / 2, 0.012);
  // the headboard: one board from the floor, its top capped a little proud
  part(g, w, h - 0.025, head, wood, 0, 0, -d / 2 + head / 2, 0.01);
  part(g, w + 0.02, 0.025, head + 0.03, wood, 0, h - 0.025, -d / 2 + head / 2 + 0.01, 0.008);
  const sleepWidth = w - 2 * ledge;
  const sleepDepth = d - head - foot;
  madeMattress(g, sleepWidth, sleepDepth, -d / 2 + head + sleepDepth / 2, top + 0.2, item);
}

const ARCHED_BED = {base: 0.08, baseTop: 0.32, head: 0.12, edge: 0.04};
function archedBed(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const cloth = upholsteryOf(item, 'boucle');
  const {base, baseTop, head, edge} = ARCHED_BED;
  // the headboard: an arch's outline, its edges rounded off as upholstery is
  const half = w / 2 - edge;
  const rise = THREE.MathUtils.clamp(h - 0.75, 0.15, half);
  const shoulder = h - edge - rise;
  const outline = new THREE.Shape();
  outline.moveTo(-half, edge);
  outline.lineTo(half, edge);
  outline.lineTo(half, shoulder);
  const steps = 48;
  for (let i = 1; i < steps; i++) {
    const angle = (i / steps) * Math.PI;
    // a superellipse's top half: rounder than a box, fuller than an ellipse
    const [across, up] = [Math.cos(angle), Math.sin(angle)];
    outline.lineTo(half * Math.sign(across) * Math.abs(across) ** 0.8, shoulder + rise * Math.abs(up) ** 0.8);
  }
  outline.lineTo(-half, shoulder);
  outline.closePath();
  const board = new THREE.ExtrudeGeometry(outline, {
    depth: head - 2 * edge,
    bevelEnabled: true,
    bevelThickness: edge,
    bevelSize: edge,
    bevelSegments: 6,
    curveSegments: 12,
  });
  const headboard = new THREE.Mesh(board, cloth);
  headboard.position.z = -d / 2 + edge;
  headboard.castShadow = headboard.receiveShadow = true;
  g.add(headboard);
  // the base, floating over a plinth set back in its shadow
  const baseDepth = d - head;
  const baseZ = -d / 2 + head + baseDepth / 2;
  part(g, w - 0.03, baseTop - base, baseDepth, cloth, 0, base, baseZ, 0.04);
  part(g, w - 0.22, base + 0.01, baseDepth - 0.2, plinthShadow(), 0, 0, baseZ, 0.004);
  madeMattress(g, w, d, 0, BED_MATTRESS_TOP, item);
}

const CANE_BED = {leg: 0.17, frameTop: 0.36, frame: 0.17, post: 0.055, rail: 0.06, head: 0.055};
function caneBed(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const wood = woodIn(item.color);
  const {leg, frameTop, frame, post, rail, head} = CANE_BED;
  // the frame round the mattress on tapered legs
  for (const x of [-1, 1])
    for (const z of [-d / 2 + head + 0.08, d / 2 - 0.08])
      taperedLeg(
        g,
        wood,
        0.026,
        0.017,
        new THREE.Vector3(x * (w / 2 - 0.08), leg + 0.02, z),
        new THREE.Vector3(x * (w / 2 - 0.08), 0, z),
      );
  part(g, w, frame, d - head, wood, 0, frameTop - frame, head / 2, 0.012);
  // the headboard: a post at each side, rails at the top and above the mattress, cane between; two panels on a wide bed
  const railBottom = frameTop + 0.24;
  for (const x of [-1, 1]) part(g, post, h, head, wood, x * (w / 2 - post / 2), 0, -d / 2 + head / 2, 0.012);
  part(g, w - 2 * post + 0.01, rail, head * 0.8, wood, 0, h - rail - 0.02, -d / 2 + head / 2, 0.01);
  part(g, w - 2 * post + 0.01, rail * 0.8, head * 0.8, wood, 0, railBottom, -d / 2 + head / 2, 0.008);
  part(g, w - 2 * post, railBottom, head * 0.5, wood, 0, 0, -d / 2 + head / 2, 0.006);
  const panels = w > 1.3 ? 2 : 1;
  const between = w - 2 * post;
  const muntin = panels > 1 ? 0.045 : 0;
  const panelWidth = (between - muntin * (panels - 1)) / panels;
  const panelBottom = railBottom + rail * 0.8;
  const panelTop = h - rail - 0.02;
  if (panels > 1)
    part(g, muntin, panelTop - panelBottom, head * 0.7, wood, 0, panelBottom, -d / 2 + head / 2, 0.006);
  for (let i = 0; i < panels; i++)
    canePanel(
      g,
      panelWidth,
      panelTop - panelBottom,
      -between / 2 + panelWidth / 2 + i * (panelWidth + muntin),
      (panelBottom + panelTop) / 2,
      -d / 2 + head / 2,
    );
  const sleepDepth = d - head - 0.03;
  madeMattress(g, w - 0.04, sleepDepth, -d / 2 + head + sleepDepth / 2, frameTop + 0.17, item);
}

const CANOPY_BED = {post: 0.032, base: 0.12, baseTop: 0.34, head: 0.08, headTop: 1.15};
function canopyBed(g: THREE.Object3D, item: GenItem): void {
  const {w, d, h} = item;
  const steel = blackSteel();
  const body = bedBody(item, 'linen');
  const {post, base, baseTop, head} = CANOPY_BED;
  const headTop = Math.min(CANOPY_BED.headTop, h - 0.3);
  // the posts and the frame joining them at the top and under the base
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      part(g, post, h, post, steel, x * (w / 2 - post / 2), 0, z * (d / 2 - post / 2), 0.004);
  for (const z of [-1, 1]) {
    part(g, w - 2 * post, post * 0.8, post * 0.8, steel, 0, h - post * 0.8, z * (d / 2 - post / 2), 0.003);
    part(g, w - 2 * post, post * 0.8, post * 0.8, steel, 0, base, z * (d / 2 - post / 2), 0.003);
  }
  for (const x of [-1, 1]) {
    part(g, post * 0.8, post * 0.8, d - 2 * post, steel, x * (w / 2 - post / 2), h - post * 0.8, 0, 0.003);
    part(g, post * 0.8, post * 0.8, d - 2 * post, steel, x * (w / 2 - post / 2), base, 0, 0.003);
  }
  // the headboard between the back posts, the base on the frame
  part(g, w - 2 * post - 0.01, headTop - base, head, body, 0, base, -d / 2 + post + head / 2, 0.035);
  const baseDepth = d - 2 * post - head;
  const baseZ = -d / 2 + post + head + baseDepth / 2;
  part(
    g,
    w - 2 * post - 0.02,
    baseTop - base - post * 0.8,
    baseDepth,
    body,
    0,
    base + post * 0.8,
    baseZ,
    0.03,
  );
  madeMattress(g, w - 2 * post - 0.02, baseDepth + 0.04, baseZ - 0.02, baseTop + 0.2, item);
}
// ---------- Chesterfield ----------
// The sofa's and the armchair's 'chesterfield': leather deep-buttoned on the inside of its back and arms, back and arms of
// one height under a roll along their tops, the arms rolled outwards over a round scroll front, a seat of piped box cushions,
// a skirt edged with brass nailheads, on turned bun feet. Drawn in the item's leather (its tex when that is a leather or a
// velvet, else aged leather) in its colour.
const CHESTERFIELD = {
  foot: 0.075,
  skirt: 0.2,
  cushion: 0.14,
  back: 0.22,
  nail: 0.0065,
  nailStep: 0.024,
};
/** The materials a Chesterfield is made of: its upholstery, its feet's wood and its nailheads' brass. */
interface ChesterfieldMats {
  leather: THREE.Material;
  wood: THREE.Material;
  brass: THREE.Material;
}
/**
 * Whether aged leather takes this colour: its picture is a brown with next to no blue, which tinting cannot bring back, so it
 * takes a brown, a tan or a cognac; a blue, a grey or a beige would read green or yellow in it.
 */
function agedLeatherTakes(colour: number): boolean {
  const linear = new THREE.Color(colour);
  return linear.b <= linear.r * 0.35;
}
function chesterfieldMats(color: string, tex: string | undefined): ChesterfieldMats {
  const colour = hexOf(color, 0x6a3720);
  const chosen = isSurface(tex) && (SURFACES[tex].kind === 'leather' || tex === 'velvet');
  // else aged leather in a brown, a plain leather dyed in any other colour
  const upholstery = chosen ? tex : agedLeatherTakes(colour) ? 'leatherAged' : 'leather';
  const real = realMaterials();
  return {
    leather: real ? surfaceMaterial(upholstery, colour) : mat(colour, 0.5),
    wood: real ? surfaceMaterial('walnut', 0x3a2416) : mat(0x3a2416, 0.45),
    brass: brass(),
  };
}
/**
 * The same material with its vertices' colours on: a part made with a `color` attribute shades itself with it (a tufted
 * panel's folds and buttons darker than its puffs, as worn leather is). One copy per material, shared like the material.
 */
const vertexShaded = new WeakMap<THREE.Material, THREE.Material>();
function shadedByVertex(material: THREE.Material): THREE.Material {
  const known = vertexShaded.get(material);
  if (known) return known;
  const shaded = material.clone();
  shaded.vertexColors = true;
  // a real surface draws its pictures in its own shader code, which a copy does not carry over
  copySurfaceHooks(material, shaded);
  vertexShaded.set(material, shaded);
  return shaded;
}
/** Gives a geometry a grey `color` attribute: each vertex's shade (0 black, 1 the material's own colour) from shadeOf. */
function shadeVertices(
  geometry: THREE.BufferGeometry,
  shadeOf: (x: number, y: number, z: number) => number,
): void {
  const positions = geometry.attributes.position;
  const colours = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    const shade = shadeOf(positions.getX(i), positions.getY(i), positions.getZ(i));
    colours[i * 3] = shade;
    colours[i * 3 + 1] = shade;
    colours[i * 3 + 2] = shade;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
}
/** A turned bun foot, `height` tall, its widest `radius`, standing at (x, z). */
function bunFoot(
  g: THREE.Object3D,
  m: THREE.Material,
  radius: number,
  height: number,
  x: number,
  z: number,
): void {
  const profile: THREE.Vector2[] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // a squat bulb on a narrow collar under the skirt
    const bulb = Math.sin(Math.min(1, t / 0.8) * Math.PI);
    const r = t < 0.8 ? radius * (0.55 + 0.45 * bulb) : radius * 0.62;
    profile.push(new THREE.Vector2(Math.max(0.004, r), t * height));
  }
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 20), m);
  mesh.position.set(x, 0, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
}
/** Brass nailheads, one mesh, along a line from (x0, y0, z0) to (x1, y1, z1); `out` turns each to face it. */
function nailheadGeometries(
  from: THREE.Vector3,
  to: THREE.Vector3,
  out: THREE.Vector3,
): THREE.BufferGeometry[] {
  const length = from.distanceTo(to);
  const count = Math.max(2, Math.round(length / CHESTERFIELD.nailStep) + 1);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), out.clone().normalize());
  const geometries: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const head = new THREE.SphereGeometry(CHESTERFIELD.nail, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    head.scale(1, 0.6, 1);
    head.applyQuaternion(turn);
    const at = from.clone().lerp(to, i / (count - 1));
    head.translate(at.x, at.y, at.z);
    geometries.push(head);
  }
  return geometries;
}
/** Nailheads round an arc of a circle: its centre, radius, from and to angle (radians, in the x–y plane), facing +z. */
function nailheadArc(
  centre: THREE.Vector3,
  radius: number,
  from: number,
  to: number,
): THREE.BufferGeometry[] {
  const count = Math.max(3, Math.round((Math.abs(to - from) * radius) / CHESTERFIELD.nailStep) + 1);
  const geometries: THREE.BufferGeometry[] = [];
  const turn = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
  );
  for (let i = 0; i < count; i++) {
    const angle = from + ((to - from) * i) / (count - 1);
    const head = new THREE.SphereGeometry(CHESTERFIELD.nail, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    head.scale(1, 0.6, 1);
    head.applyQuaternion(turn);
    head.translate(centre.x + radius * Math.cos(angle), centre.y + radius * Math.sin(angle), centre.z);
    geometries.push(head);
  }
  return geometries;
}
/** A tufted panel added to g: its face turned by `turnY` (radians round the vertical), then leaned back by `lean`. */
function tufted(
  g: THREE.Object3D,
  M: ChesterfieldMats,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  turnY: number,
  lean: number,
  seed: number,
): void {
  const panel = tuftedPanel(width, height, {seed});
  // the leather is darker where it is pulled in: in the folds, deepest at the buttons, lightest on the puffs
  const deepest = -0.018;
  const highest = 0.032;
  shadeVertices(panel.geometry, (_x, _y, z) => {
    const up = THREE.MathUtils.clamp((z - deepest) / (highest - deepest), 0, 1);
    return 0.5 + 0.5 * Math.pow(up, 0.7);
  });
  const leather = shadedByVertex(M.leather);
  const holder = new THREE.Group();
  holder.position.set(x, y, z);
  holder.rotation.set(0, turnY, 0);
  const leaning = new THREE.Group();
  leaning.rotation.x = -lean;
  holder.add(leaning);
  const face = new THREE.Mesh(panel.geometry, leather);
  face.castShadow = face.receiveShadow = true;
  leaning.add(face);
  if (panel.buttons.length > 0) {
    const buttons = panel.buttons.map(at => {
      const button = new THREE.SphereGeometry(0.011, 10, 6);
      button.scale(1, 1, 0.45);
      button.translate(at.x, at.y, at.z);
      shadeVertices(button, () => 0.55);
      return button;
    });
    const merged = mergeGeometries(buttons, false);
    buttons.forEach(button => button.dispose());
    if (merged) {
      const mesh = new THREE.Mesh(merged, leather);
      mesh.castShadow = true;
      leaning.add(mesh);
    }
  }
  g.add(holder);
}
/** A scroll's round face, `radius` across, facing +z: the leather gathered in pleats towards a button in its middle. */
function scrollFace(radius: number): THREE.BufferGeometry {
  const rings = 10;
  const segments = 72;
  const pleats = 14;
  const positions: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    for (let segment = 0; segment <= segments; segment++) {
      const angle = (segment / segments) * Math.PI * 2;
      const r = radius * t;
      // domed a little, the pleats deepest halfway out and gone at the rim and at the button
      const dome = 0.012 * (1 - t * t);
      const pleat = 0.005 * Math.sin(t * Math.PI) * Math.pow(Math.abs(Math.cos((angle * pleats) / 2)), 3);
      positions.push(
        r * Math.cos(angle),
        r * Math.sin(angle),
        dome - pleat - 0.006 * Math.exp(-((t / 0.12) ** 2)),
      );
    }
  }
  const indices: number[] = [];
  const row = segments + 1;
  for (let ring = 0; ring < rings; ring++) {
    for (let segment = 0; segment < segments; segment++) {
      const inner = ring * row + segment;
      const outer = (ring + 1) * row + segment;
      indices.push(inner, outer, outer + 1);
      indices.push(inner, outer + 1, inner + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // darker in the pleats and at the button, as on the tufted panels
  const highest = 0.012;
  shadeVertices(
    geometry,
    (_x, _y, z) => 0.55 + 0.45 * THREE.MathUtils.clamp((z + 0.008) / (highest + 0.008), 0, 1),
  );
  return geometry;
}
/** A roll of upholstery `length` long along the x axis (axis 'x') or the z axis, its centre at (x, y, z). */
function roll(
  g: THREE.Object3D,
  m: THREE.Material,
  radius: number,
  length: number,
  x: number,
  y: number,
  z: number,
  axis: 'x' | 'z',
): void {
  const body = new THREE.CapsuleGeometry(radius, Math.max(0.001, length - 2 * radius), 8, 28);
  const mesh = new THREE.Mesh(body, m);
  if (axis === 'x') mesh.rotation.z = Math.PI / 2;
  else mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
}
/** `bed`: a sofa bed's frame unfolded, without its seat cushions. */
function chesterfield(g: THREE.Object3D, item: GenItem, bed = false): SofaSeat {
  const {w, d, h} = item;
  const M = chesterfieldMats(item.color, item.tex);
  const {foot, skirt, cushion, back} = CHESTERFIELD;
  const armWidth = Math.min(0.26, Math.max(0.17, w * 0.11));
  const rollRadius = Math.min(0.085, armWidth * 0.42, h * 0.12);
  const skirtTop = foot + skirt;
  const seatTop = skirtTop + cushion;
  const backFace = -d / 2 + back;
  // feet: at the corners, and a middle pair under a long sofa
  const inset = 0.08;
  const feet: Flat[] = [
    [-w / 2 + inset, -d / 2 + inset],
    [w / 2 - inset, -d / 2 + inset],
    [-w / 2 + inset, d / 2 - inset],
    [w / 2 - inset, d / 2 - inset],
  ];
  if (w > 2.2) feet.push([0, -d / 2 + inset], [0, d / 2 - inset]);
  for (const [x, z] of feet) bunFoot(g, M.wood, 0.042, foot, x, z);
  // the skirt the seat stands on
  part(g, w, skirt, d, M.leather, 0, foot, 0, 0.03);
  // the back: a plain block behind, the tufted face in front, a roll along its top
  const innerWidth = w - 2 * armWidth;
  part(
    g,
    innerWidth + 0.02,
    h - rollRadius - skirtTop,
    back,
    M.leather,
    0,
    skirtTop,
    -d / 2 + back / 2,
    0.04,
  );
  const backPanelBottom = seatTop - 0.05;
  const backPanelTop = h - rollRadius * 1.15;
  tufted(
    g,
    M,
    innerWidth,
    backPanelTop - backPanelBottom,
    0,
    (backPanelBottom + backPanelTop) / 2,
    backFace - 0.012,
    0,
    0.05,
    1,
  );
  roll(g, M.leather, rollRadius, innerWidth + rollRadius, 0, h - rollRadius, -d / 2 + back / 2, 'x');
  // the arms: a block, the tufted inside, the roll on top swelling outwards, the scroll's face at the front
  const nails: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const armX = side * (w / 2 - armWidth / 2);
    part(g, armWidth, h - rollRadius - skirtTop, d, M.leather, armX, skirtTop, 0, 0.04);
    const armPanelDepth = d - back - 0.03;
    tufted(
      g,
      M,
      armPanelDepth,
      backPanelTop - backPanelBottom - 0.02,
      side * (w / 2 - armWidth) - side * 0.006,
      (backPanelBottom + backPanelTop) / 2 - 0.01,
      backFace + armPanelDepth / 2,
      (side * -Math.PI) / 2,
      0,
      side === -1 ? 2 : 3,
    );
    const rollX = armX + side * rollRadius * 0.35;
    const scrollRadius = rollRadius * 1.08;
    const scrollY = h - scrollRadius;
    const arm = cyl(g, scrollRadius, d - 0.004, M.leather, rollX, scrollY, 0, {axis: 'z', seg: 36});
    arm.castShadow = true;
    // the scroll's face: leather pleated in to a button, brass round its rim and down the arm's front edges
    const face = new THREE.Mesh(scrollFace(scrollRadius), shadedByVertex(M.leather));
    face.position.set(rollX, scrollY, d / 2 - 0.002);
    face.castShadow = face.receiveShadow = true;
    g.add(face);
    const scrollCentre = new THREE.Vector3(rollX, scrollY, d / 2 + 0.004);
    nails.push(
      ...nailheadArc(
        scrollCentre,
        scrollRadius * 0.86,
        0,
        Math.PI * 2 - CHESTERFIELD.nailStep / scrollRadius,
      ),
    );
    for (const edge of [-1, 1]) {
      const edgeX = armX + edge * (armWidth / 2 - 0.018);
      nails.push(
        ...nailheadGeometries(
          new THREE.Vector3(edgeX, skirtTop + 0.02, d / 2 + 0.001),
          new THREE.Vector3(edgeX, h - rollRadius * 2.2, d / 2 + 0.001),
          new THREE.Vector3(0, 0, 1),
        ),
      );
    }
  }
  // brass along the skirt's foot, round the front and the sides
  const nailY = foot + 0.025;
  nails.push(
    ...nailheadGeometries(
      new THREE.Vector3(-w / 2 + 0.02, nailY, d / 2 + 0.001),
      new THREE.Vector3(w / 2 - 0.02, nailY, d / 2 + 0.001),
      new THREE.Vector3(0, 0, 1),
    ),
  );
  for (const side of [-1, 1]) {
    nails.push(
      ...nailheadGeometries(
        new THREE.Vector3(side * (w / 2 + 0.001), nailY, d / 2 - 0.02),
        new THREE.Vector3(side * (w / 2 + 0.001), nailY, -d / 2 + 0.02),
        new THREE.Vector3(side, 0, 0),
      ),
    );
  }
  const brass = mergeGeometries(nails, false);
  nails.forEach(nail => nail.dispose());
  if (brass) {
    const mesh = new THREE.Mesh(brass, M.brass);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  const seat = {width: innerWidth, bottom: skirtTop, back: backFace};
  if (bed) return seat;
  // the seat: piped box cushions in the same leather, side by side between the arms
  const seats = Math.max(1, Math.round(innerWidth / 0.62));
  const seatWidth = innerWidth / seats;
  for (let i = 0; i < seats; i++) {
    sewn(
      g,
      'cushion',
      seatWidth - 0.01,
      cushion + 0.02,
      d / 2 - backFace - 0.01,
      M.leather,
      -innerWidth / 2 + seatWidth * (i + 0.5),
      skirtTop - 0.01,
      (backFace + d / 2) / 2,
      {seed: i + 1},
    );
  }
  return seat;
}
// ---------- sofa beds in the styles ----------
// A sofa bed in a style (its `style`): folded, the style's sofa; unfolded, the style's frame with its seat cushions taken
// off, a base pulled out in front on the style's own feet (oak legs, a shadow plinth, bun feet under a leather skirt edged
// in brass) and a mattress made up from the back to the front: a fitted sheet, a duvet turned down, a throw across the foot
// off the sofa's colour, two pillows against the back and a cushion propped up in front of them.
const SOFA_BED = {mattress: 0.14, gap: 0.01};
/** A style's frame drawn into g (`bed`: unfolded, its cushions off), and its base pulled out from z0 to z1. */
interface SofaBedStyle {
  frame: (g: THREE.Object3D, item: GenItem, bed: boolean) => SofaSeat;
  pullOut: (g: THREE.Object3D, item: GenItem, seat: SofaSeat, z0: number, z1: number) => void;
}
const SOFA_BED_STYLES = new Map<string, SofaBedStyle>([
  [
    'scandi',
    {
      frame: (g, item, bed) => scandiSofa(g, item, false, straightShape(item), bed),
      pullOut: scandiPullOut,
    },
  ],
  [
    'low',
    {
      frame: (g, item, bed) => lowSofa(g, item, false, straightShape(item), bed),
      pullOut: lowPullOut,
    },
  ],
  ['chesterfield', {frame: chesterfield, pullOut: chesterfieldPullOut}],
]);
/** Draws a sofa bed in its style; false when it has none of ours (the modern one is drawn then). `ext`: how far it is
 * unfolded, metres (0 folded). */
function styledSofaBed(g: THREE.Object3D, item: GenItem, ext: number): boolean {
  const style = SOFA_BED_STYLES.get(item.style ?? '');
  if (!style) return false;
  if (!ext) {
    style.frame(g, item, false);
    return true;
  }
  const {d} = item;
  const foldedDepth = d - ext;
  // the frame stays at the wall at its folded depth
  const frame = new THREE.Group();
  frame.position.z = -d / 2 + foldedDepth / 2;
  g.add(frame);
  const frameSeat = style.frame(frame, {...item, d: foldedDepth}, true);
  const seat = {...frameSeat, back: frameSeat.back + frame.position.z};
  style.pullOut(g, item, seat, -d / 2 + foldedDepth, d / 2);
  madeSofaBed(g, seat, d / 2, item.w, hexOf(item.color, COLORS.grey[1] as number));
  return true;
}
/** A Scandinavian sofa bed's base pulled out: its frame on two splayed oak legs at the front. */
function scandiPullOut(g: THREE.Object3D, item: GenItem, seat: SofaSeat, z0: number, z1: number): void {
  const M = softMats(item.color);
  const legHeight = seat.bottom - SCANDI_SOFA.frame;
  const start = z0 + 0.005;
  part(g, seat.width - 0.01, SCANDI_SOFA.frame, z1 - start, M.frame, 0, legHeight, (start + z1) / 2, 0.02);
  const inset = 0.06;
  const oak = scandiOak();
  for (const side of [-1, 1])
    splayedLeg(g, oak, legHeight, side * (seat.width / 2 - inset), z1 - inset, [side, 1]);
}
/** A low sofa bed's base pulled out: its body on the shadow plinth, which runs on under the frame. */
function lowPullOut(g: THREE.Object3D, item: GenItem, seat: SofaSeat, z0: number, z1: number): void {
  const M = softMats(item.color);
  const {plinth, plinthInset, body} = LOW_SOFA;
  const plinthStart = z0 - plinthInset;
  const plinthEnd = z1 - plinthInset;
  part(
    g,
    seat.width - 2 * plinthInset,
    plinth,
    plinthEnd - plinthStart,
    plinthShadow(),
    0,
    0,
    (plinthStart + plinthEnd) / 2,
    0.004,
  );
  const start = z0 + 0.005;
  part(g, seat.width - 0.01, body, z1 - start, M.frame, 0, plinth, (start + z1) / 2, 0.05);
}
/** A Chesterfield sofa bed's base pulled out: a leather skirt on bun feet, brass nailheads along its foot. */
function chesterfieldPullOut(g: THREE.Object3D, item: GenItem, seat: SofaSeat, z0: number, z1: number): void {
  const M = chesterfieldMats(item.color, item.tex);
  const {foot, skirt} = CHESTERFIELD;
  const start = z0 + 0.005;
  const width = seat.width - 0.01;
  part(g, width, skirt, z1 - start, M.leather, 0, foot, (start + z1) / 2, 0.03);
  const inset = 0.08;
  for (const side of [-1, 1]) bunFoot(g, M.wood, 0.042, foot, side * (width / 2 - inset), z1 - inset);
  const nailY = foot + 0.025;
  const nails = nailheadGeometries(
    new THREE.Vector3(-width / 2 + 0.02, nailY, z1 + 0.001),
    new THREE.Vector3(width / 2 - 0.02, nailY, z1 + 0.001),
    new THREE.Vector3(0, 0, 1),
  );
  for (const side of [-1, 1])
    nails.push(
      ...nailheadGeometries(
        new THREE.Vector3(side * (width / 2 + 0.001), nailY, z1 - 0.02),
        new THREE.Vector3(side * (width / 2 + 0.001), nailY, start + 0.02),
        new THREE.Vector3(side, 0, 0),
      ),
    );
  const brass = mergeGeometries(nails, false);
  nails.forEach(nail => nail.dispose());
  if (!brass) return;
  const mesh = new THREE.Mesh(brass, M.brass);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  g.add(mesh);
}
/** The made bed's duvet across a mattress as wide as 1 (soft.ts), out to its sides. */
const DUVET_SPAN = 1.186;
/**
 * A sofa bed's mattress made up on its seat, from the back to `front`; the throw and the cushion off the sofa's colour. The
 * mattress is narrow enough that the duvet hanging over its sides stays inside the sofa's `outerWidth` (not through thin
 * arms).
 */
function madeSofaBed(
  g: THREE.Object3D,
  seat: SofaSeat,
  front: number,
  outerWidth: number,
  colour: number,
): void {
  const linen = mat(0xf1eee8, 0.85);
  const duvet = mat(0xe8e3da, 0.9);
  const blanket = throwFabric(colour);
  const width = Math.min(seat.width - 0.03, (outerWidth - 0.01) / DUVET_SPAN);
  const head = seat.back + SOFA_BED.gap;
  const foot = front - SOFA_BED.gap;
  const length = foot - head;
  const top = seat.bottom + SOFA_BED.mattress;
  // the mattress in its fitted sheet
  part(g, width, SOFA_BED.mattress, length, linen, 0, seat.bottom, (head + foot) / 2, 0.04);
  const mattress = {w: width, d: length, top, z: (head + foot) / 2};
  if (onMattress(g, 'duvet', duvet, mattress)) {
    onMattress(g, 'fold', linen, mattress);
    onMattress(g, 'throw', blanket, mattress);
  } else {
    // without the kit (the tests): shapes of our own, as a bed's
    const cover = length * 0.72;
    const coverZ = foot + 0.05 - cover / 2;
    const drape = 0.24;
    puffy(g, width + 0.12, drape, cover, duvet, 0, top + 0.04 - drape, coverZ, {swell: 0.3, seed: 2});
    puffy(g, width + 0.08, 0.045, 0.24, linen, 0, top + 0.025, coverZ - cover / 2 + 0.13, {
      r: 0.02,
      swell: 0.6,
      seed: 3,
    });
    puffy(g, width + 0.14, 0.05, 0.5, blanket, 0, top + 0.04, foot - 0.17, {swell: 0.3, seed: 2});
  }
  const pairs = width > 1.2;
  const pillowWidth = pairs ? (width - 0.18) / 2 : width - 0.14;
  for (const side of pairs ? [-1, 1] : [0])
    sewn(
      g,
      'pillow',
      pillowWidth,
      0.17,
      0.44,
      linen,
      side * (pillowWidth / 2 + 0.04),
      top - 0.02,
      head + 0.2,
      {
        lean: 0.2,
        seed: side + 4,
      },
    );
  // a cushion propped up against the pillows, its top under the sofa's back
  if (pairs)
    sewn(g, 'square', 0.42, 0.4, 0.15, blanket, 0, top - 0.02, head + 0.47, {
      upright: true,
      lean: 0.35,
      seed: 9,
    });
}
// How far a pleated panel stands out at t (0 at its left edge, 1 at its right): a wave of folds, amp deep.
const foldDepth = (t: number, folds: number, amp: number): number =>
  (Math.sin(t * folds * Math.PI * 2) + 0.35 * Math.sin(t * folds * 1.7 * Math.PI * 2 + 1.3)) * amp;
// Parts that move with a cover's motor (D-122) go into a group of their own: bake leaves it as it is, so the parts can be moved in
// place, frame by frame, without building the item again.
function movingGroup(g: THREE.Group): THREE.Group {
  const moving = new THREE.Group();
  moving.userData.moves = true;
  g.add(moving);
  return moving;
}
// Where a model has what its on-look lights up or moves (its screen, its display, its door): told for an item a switch powers
// (power-looks.ts, D-147); nothing is drawn for it here.
function powerSpots(g: THREE.Object3D, spots: PowerSpots): void {
  g.userData.powerSpots = {...g.userData.powerSpots, ...spots};
}
// How a heavy drape hangs: its pinch-pleated heading holds the folds shallow and even at the top; below it the cloth falls into
// deeper folds that drift a little sideways and open out towards the hem. Deep in a fold the cloth lies in its own shadow (the
// vertices' shade), which is what makes folds read as folds from across the room.
const DRAPE = {
  rows: 24,
  headingMetres: 0.11,
  headingDepth: 0.45,
  hemFlare: 0.4,
  drift: 0.22,
  valleyShade: 0.55,
};
// The highest a fold stands out, as a share of its depth (foldDepth's two waves together).
const FOLD_PEAK = 1.35;
// A drape that gathers and spreads in place: → set(x0, x1, folds, amp, flare) gives it its width, its folds (a fraction is fine:
// the folds change smoothly), their depth, and how much wider than its top its hem falls (a share of its width), away from the
// wall it is drawn back to (wallSide: −1 its left edge, 1 its right). maxFolds is the most it is ever given.
function movingDrape(
  g: THREE.Object3D,
  m: THREE.Material,
  y0: number,
  hh: number,
  z: number,
  maxFolds: number,
  wallSide: -1 | 1,
): (x0: number, x1: number, folds: number, amp: number, flare: number) => void {
  const geo = new THREE.PlaneGeometry(1, hh, Math.max(16, Math.ceil(maxFolds) * 10), DRAPE.rows);
  const position = geo.attributes.position;
  // where each vertex is across the panel (0 its left edge, 1 its right) and down it (0 the rod, 1 the hem)
  const across = Array.from({length: position.count}, (_, i) => position.getX(i) + 0.5);
  const down = Array.from({length: position.count}, (_, i) => 0.5 - position.getY(i) / hh);
  const shades = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  geo.setAttribute('color', shades);
  const headingShare = Math.min(0.5, DRAPE.headingMetres / hh);
  const mesh = new THREE.Mesh(geo, shadedByVertex(m));
  mesh.position.set(0, y0 + hh / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return (x0, x1, folds, amp, flare) => {
    const width = x1 - x0;
    for (let i = 0; i < position.count; i++) {
      // how far from the wall side this vertex is, 0–1: the hem flares out on the far side, the wall edge stays put
      const fromWall = wallSide < 0 ? across[i] : 1 - across[i];
      const flaredOut = -wallSide * fromWall * width * flare * down[i] ** 2;
      const fall = smoothStep(clamp01(down[i] / headingShare));
      const depth =
        amp * (DRAPE.headingDepth + (1 - DRAPE.headingDepth) * fall + DRAPE.hemFlare * down[i] ** 2);
      // the folds wander sideways down the drop, never further than a share of one fold
      const wander = (DRAPE.drift / Math.max(1, folds)) * fall * Math.sin(down[i] * 4.1 + across[i] * 9.7);
      const standsOut = foldDepth(across[i] + wander, folds, depth);
      position.setX(i, (across[i] - 0.5) * width + flaredOut);
      position.setZ(i, standsOut);
      const lit = standsOut / (FOLD_PEAK * depth) / 2 + 0.5;
      const shade = DRAPE.valleyShade + (1 - DRAPE.valleyShade) * clamp01(lit);
      shades.setXYZ(i, shade, shade, shade);
    }
    position.needsUpdate = true;
    shades.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    mesh.position.x = (x0 + x1) / 2;
  };
}
const smoothStep = (t: number): number => t * t * (3 - 2 * t);
const CURTAIN_OPEN_FLARE = 0.25;
// Curtains' cloth: the owner's fabric if they chose one, else a deep velvet in a dark or a strong colour (graphite, navy, olive,
// terracotta: the heavy drapes of a classic or a loft room) and linen in a light one (a Scandinavian or a minimal room's). Seen
// from both sides: a drape is one sheet.
function curtainCloth(colour: number, tex: string | undefined): THREE.Material {
  if (!realMaterials())
    return new THREE.MeshStandardMaterial({color: colour, roughness: 0.96, side: THREE.DoubleSide});
  const seen = new THREE.Color(colour).getHSL({h: 0, s: 0, l: 0}, THREE.SRGBColorSpace);
  const heavy = seen.l < 0.45 || (seen.s > 0.3 && seen.l < 0.6);
  const own = isSurface(tex) && SURFACES[tex].kind === 'fabric' ? tex : null;
  return doubleSided(surfaceMaterial(own ?? (heavy ? 'velvet' : 'linen'), colour));
}
/** The same material seen from both sides (a drape's one sheet). One copy per material, shared like the material. */
const seenFromBothSides = new WeakMap<THREE.Material, THREE.Material>();
function doubleSided(material: THREE.Material): THREE.Material {
  const known = seenFromBothSides.get(material);
  if (known) return known;
  const copy = material.clone();
  copy.side = THREE.DoubleSide;
  // a real surface draws its pictures in its own shader code, which a copy does not carry over
  copySurfaceHooks(material, copy);
  seenFromBothSides.set(material, copy);
  return copy;
}
// Many copies of one part in one mesh (a venetian blind's slats, a day-night blind's stripes): one draw call however many there
// are. → place(i, matrix) puts copy i, done() sends the new places to the GPU.
function movingCopies(
  g: THREE.Object3D,
  part: THREE.BufferGeometry,
  m: THREE.Material,
  count: number,
  shadow = true,
): {place: (i: number, matrix: THREE.Matrix4) => void; done: () => void} {
  const one = part.index ? part.toNonIndexed() : part;
  const shapePosition = one.attributes.position.array as Float32Array;
  const shapeNormal = one.attributes.normal.array as Float32Array;
  const size = shapePosition.length;
  const geo = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(size * count), 3);
  const normal = new THREE.BufferAttribute(new Float32Array(size * count), 3);
  geo.setAttribute('position', position);
  geo.setAttribute('normal', normal);
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((size / 3) * 2 * count), 2));
  const mesh = new THREE.Mesh(geo, m);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  g.add(mesh);
  const point = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const place = (i: number, matrix: THREE.Matrix4): void => {
    const start = i * size;
    normalMatrix.getNormalMatrix(matrix);
    for (let k = 0; k < size; k += 3) {
      point
        .fromArray(shapePosition, k)
        .applyMatrix4(matrix)
        .toArray(position.array, start + k);
      point
        .fromArray(shapeNormal, k)
        .applyMatrix3(normalMatrix)
        .normalize()
        .toArray(normal.array, start + k);
    }
  };
  const done = (): void => {
    position.needsUpdate = true;
    normal.needsUpdate = true;
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
  };
  return {place, done};
}
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
// Pleated fabric: a panel of width pw and height hh, a wave across the width (folds — how many folds, amp — their depth).
function drape(
  g: THREE.Object3D,
  m: THREE.Material,
  x0: number,
  x1: number,
  y0: number,
  hh: number,
  z: number,
  folds: number,
  amp: number,
  shadow = true,
): THREE.Mesh {
  const pw = x1 - x0;
  const geo = new THREE.PlaneGeometry(pw, hh, Math.max(16, folds * 10), 1);
  const a = geo.attributes.position;
  for (let i = 0; i < a.count; i++) a.setZ(i, foldDepth(a.getX(i) / pw + 0.5, folds, amp));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set((x0 + x1) / 2, y0 + hh / 2, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
const glow = (c: number): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({color: c, emissive: c, emissiveIntensity: 1.1, roughness: 0.4});
// Rod from point a to point b ([x,y,z]): splayed legs, crossbars.
function rod(g: THREE.Object3D, a: Vec3, b: Vec3, r: number, m: THREE.Material, seg = 12): THREE.Mesh {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const L = A.distanceTo(B);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg), m);
  mesh.position.copy(A).add(B).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
// Kids' room: pastel bedding and drawer colors
const PASTEL = [0xf2c9a0, 0xa9d1c2, 0xf3e1a2, 0xb9c8e6, 0xe7b5c2];
// A throw's or a cushion's fabric on a bed: a muted tone off the bed's own, as staged beds have, a soft weave.
// A bed's throw and its cushion, as a designer pairs them with the bed: a dark or a strong bed takes a warm camel, a light
// neutral one charcoal, a light warm one (oak, sand, terracotta) a deep sage (a throw a shade off the bed's own hue looked
// lilac on a navy bed and lime on a beige one; one in the bed's own warm hue melted into an oak bed).
const THROW = {
  camel: 0x8a6a48,
  charcoal: 0x3e3d3c,
  sage: 0x56614f,
};
const throwFabric = (bed: number): THREE.MeshStandardMaterial => {
  // as the colour is seen (sRGB): in the working (linear) space every bed but a white one reads dark
  const hsl = new THREE.Color(bed).getHSL({h: 0, s: 0, l: 0}, THREE.SRGBColorSpace);
  const dark = hsl.l < 0.4;
  const strong = hsl.s > 0.35 && hsl.l < 0.55;
  if (dark || strong) return mat(THROW.camel, 0.95);
  const warm = hsl.h > 0.02 && hsl.h < 0.17 && hsl.s >= 0.18;
  return mat(warm ? THROW.sage : THROW.charcoal, 0.95);
};
const SOFT_BED = new Set(['beige', 'linen', 'sand', 'grey', 'olive', 'navy', 'terracotta', 'sage']); // a bed in one of these colors is upholstered all over
// Sleeping place: mattress, sheet and blanket in pastels, a pillow at the left edge (in item axes, the long side along x).
function bedding(
  g: THREE.Object3D,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  tint = 0,
): void {
  const L = x1 - x0;
  const D = z1 - z0;
  const c = PASTEL[tint % PASTEL.length];
  part(g, L, 0.13, D, mat(0xf3f1ec, 0.85), (x0 + x1) / 2, y, (z0 + z1) / 2, 0.035);
  part(g, L * 0.68, 0.04, D + 0.01, mat(c, 0.9), x1 - L * 0.34, y + 0.12, (z0 + z1) / 2, 0.02);
  // the pillow lies across the bed: sewn along x, turned a quarter
  const pillowLength = Math.min(0.45, L * 0.22);
  const lying = sewn(g, 'pillow', D * 0.7, 0.13, pillowLength, mat(0xfaf8f4, 0.85), 0, y + 0.12, 0, {
    seed: 2,
  });
  lying.rotation.y = Math.PI / 2;
  lying.position.x = x0 + pillowLength / 2 + 0.05;
  lying.position.z = (z0 + z1) / 2;
}
// Washing machine (front- or top-loading) and dryer: body, a panel with a drawer and a display, a door or a lid on top.
function appliance(g: THREE.Object3D, {w, d, h, color = 'white'}: Look, kind: string): void {
  const wh = color === 'white' ? mat(0xf4f4f2, 0.34) : finish(color);
  const dark = mat(0x23262a, 0.3);
  const ch = CHROME();
  const blk = color === 'black';
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    cyl(g, 0.022, 0.02, dark, sx * (w / 2 - 0.05), 0, sz * (d / 2 - 0.05), {seg: 12});
  part(g, w, h - 0.02, d, wh, 0, 0.02, 0, 0.025);
  if (kind === 'top') {
    const lid = mat(blk ? 0x34363a : 0xe9e9e6, 0.35);
    part(g, w - 0.04, 0.012, d * 0.62, lid, 0, h, d * 0.12, 0.01);
    part(g, w * 0.5, 0.01, 0.02, dark, 0, h + 0.012, d / 2 - 0.05, 0.004);
    part(g, w - 0.04, 0.05, d * 0.22, lid, 0, h, -d / 2 + d * 0.12, 0.01);
    part(g, w * 0.36, 0.03, 0.004, dark, 0, h + 0.02, -d / 2 + d * 0.23 + 0.001, 0.002);
    cyl(g, 0.025, 0.02, ch, w / 2 - 0.08, h + 0.05, -d / 2 + d * 0.12, {seg: 20});
    powerSpots(g, {
      display: {x: 0, y: h + 0.035, z: -d / 2 + d * 0.23 + 0.003, w: w * 0.36, h: 0.03},
      displayText: '0:48',
    });
    return;
  }
  const py = h - 0.145;
  part(g, w - 0.04, 0.003, 0.002, mat(0xcfd0cd, 0.5), 0, py, d / 2 + 0.001, 0.001);
  part(
    g,
    w * 0.3,
    0.085,
    0.012,
    blk ? mat(0x3a3c40, 0.4) : mat(0xe9e9e6, 0.4),
    -w / 2 + 0.03 + w * 0.15,
    py + 0.035,
    d / 2 + 0.005,
    0.006,
  );
  part(g, w * 0.2, 0.045, 0.004, dark, w * 0.06, py + 0.055, d / 2 + 0.002, 0.003);
  cyl(g, 0.032, 0.025, ch, w / 2 - 0.1, py + 0.075, d / 2 + 0.012, {axis: 'z'});
  const dy = Math.min(0.43, (py - 0.04) / 2 + 0.04);
  const r = Math.min(0.19, w * 0.32);
  const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 12, 48), kind === 'dryer' ? wh : ch);
  t.position.set(0, dy, d / 2 + 0.012);
  g.add(t);
  cyl(
    g,
    r - 0.012,
    0.016,
    kind === 'dryer' ? mat(0x8e9aa3, 0.06, 0.2) : mat(0x2d3a44, 0.08),
    0,
    dy,
    d / 2 + 0.006,
    {axis: 'z', seg: 40},
  );
  if (kind === 'dryer') part(g, w * 0.22, 0.012, 0.004, dark, 0, 0.06, d / 2 + 0.002, 0.003); // grille at the bottom — air outlet
  powerSpots(g, {
    door: {x: 0, y: dy, z: d / 2 + 0.014, r: r - 0.014, water: kind === 'washer'},
    display: {x: w * 0.06, y: py + 0.0775, z: d / 2 + 0.004, w: w * 0.2, h: 0.045},
    displayText: kind === 'dryer' ? '0:52' : '1:24',
  });
}
// Clothes on hangers along a rail from x0 to x1 (rail at height ry, garment depth dz): varying lengths and colors.
function clothes(g: THREE.Object3D, x0: number, x1: number, ry: number, dz: number): void {
  const CL = [0x3e4b60, 0xd9d1c3, 0x8d9095, 0xa8644b, 0x737c5c, 0xf3f1ec, 0x27282b];
  const ch = CHROME();
  let x = x0;
  let k = 0;
  while (x < x1) {
    const L = 0.55 + ((k * 37) % 5) * 0.12;
    const cw = 0.035 + ((k * 13) % 3) * 0.012;
    part(g, cw, L, dz, mat(CL[k % CL.length], 0.9), x, ry - 0.04 - L, 0, 0.012);
    part(g, 0.006, 0.04, Math.min(0.3, dz * 0.75), ch, x, ry - 0.04, 0, 0.002);
    x += cw + 0.025;
    k++;
  }
}
/** A worktop with a basin: its size, height and thickness, the basin's size, centre and depth, and the two materials. */
interface BowlTop {
  w: number;
  d: number;
  y: number;
  T: number;
  bw: number;
  bd: number;
  bx?: number;
  bz?: number;
  dep: number;
  top: THREE.Material;
  bowl: THREE.Material;
}
// Countertop with a basin: a w×d cutout around a bw×bd basin (center bx,bz), basin depth dep (sink, vanity unit).
function bowlTop(g: THREE.Object3D, {w, d, y, T, bw, bd, bx = 0, bz = 0, dep, top, bowl}: BowlTop): void {
  const L = bx - bw / 2 + w / 2;
  const R = w / 2 - bx - bw / 2;
  const B = bz - bd / 2 + d / 2;
  const F = d / 2 - bz - bd / 2;
  part(g, L, T, d, top, -w / 2 + L / 2, y, 0, 0.006);
  part(g, R, T, d, top, w / 2 - R / 2, y, 0, 0.006);
  part(g, bw, T, B, top, bx, y, -d / 2 + B / 2, 0.003);
  part(g, bw, T, F, top, bx, y, d / 2 - F / 2, 0.003);
  part(g, bw, 0.01, bd, bowl, bx, y + T - dep, bz, 0.004);
  for (const s of [-1, 1]) {
    part(g, 0.01, dep, bd, bowl, bx + s * (bw / 2 - 0.005), y + T - dep, bz, 0.003);
    part(g, bw, dep, 0.01, bowl, bx, y + T - dep, bz + s * (bd / 2 - 0.005), 0.003);
  }
}
// Faucet on the ledge behind the basin: base, body, forward spout, lever.
function faucet(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  reach = 0.11,
  m: THREE.Material = CHROME(),
): void {
  cyl(g, 0.02, 0.025, m, x, y, z);
  cyl(g, 0.014, 0.14, m, x, y + 0.025, z);
  cyl(g, 0.012, reach, m, x, y + 0.15, z + reach / 2, {axis: 'z'});
  cyl(g, 0.01, 0.03, m, x, y + 0.125, z + reach - 0.005);
  part(g, 0.012, 0.012, 0.07, m, x, y + 0.165, z - 0.035, 0.004);
}
// ---------- tubs, basins and taps ----------
/**
 * One section of a tub's or a basin's shell: a rounded rectangle (a superellipse) a across and b deep from its middle (x, z)
 * at height y; `square` its exponent, 2 an ellipse, higher squarer; `rise` lifts its two ends (along x) that much higher.
 */
interface ShellRing {
  a: number;
  b: number;
  y: number;
  square: number;
  x?: number;
  z?: number;
  rise?: number;
}
const SHELL_SEGMENTS = 96;
/** The point at angle t round a ring. */
function ringPoint(ring: ShellRing, t: number): Vec3 {
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  const power = 2 / ring.square;
  const x = (ring.x ?? 0) + ring.a * Math.sign(cos) * Math.abs(cos) ** power;
  const z = (ring.z ?? 0) + ring.b * Math.sign(sin) * Math.abs(sin) ** power;
  const y = ring.y + (ring.rise ?? 0) * Math.abs(cos) ** 4;
  return [x, y, z];
}
/**
 * A smooth shell through the rings in order, each the next section of its surface: a tub's outside up, over its rim and
 * down into it. It faces out of the way it turns (out on the way up, in on the way down); a last ring as thin as a line
 * closes a bottom.
 */
function shell(rings: ShellRing[]): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const ring of rings)
    for (let i = 0; i < SHELL_SEGMENTS; i++)
      positions.push(...ringPoint(ring, (i / SHELL_SEGMENTS) * Math.PI * 2));
  const indices: number[] = [];
  for (let k = 0; k < rings.length - 1; k++)
    for (let i = 0; i < SHELL_SEGMENTS; i++) {
      const here = k * SHELL_SEGMENTS + i;
      const next = k * SHELL_SEGMENTS + ((i + 1) % SHELL_SEGMENTS);
      const above = here + SHELL_SEGMENTS;
      const aboveNext = next + SHELL_SEGMENTS;
      indices.push(here, above, next, next, above, aboveNext);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
function addShell(g: THREE.Object3D, rings: ShellRing[], m: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(shell(rings), m);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
/** A ring drawn in to a line along its length: the last of a shell, closing its bottom with no slit down the middle. */
const closing = (ring: ShellRing): ShellRing => ({...ring, b: 0});
/**
 * A bowl from its rim at `top` down to its floor: the walls leave the rim straight down and round into the floor, coming in
 * so far at each end (`head` at -x, `foot` at +x) and at the sides; the section rounder towards the floor.
 */
interface Bowl {
  rim: ShellRing;
  floor: number;
  head: number;
  foot: number;
  side: number;
  /** the section's exponent at the floor */
  round: number;
  /** the head end leans back from the rim (a bath's backrest), not only at the floor */
  backrest?: boolean;
}
function bowlRings({rim, floor, head, foot, side, round, backrest = false}: Bowl): ShellRing[] {
  const steps = 12;
  const left = (rim.x ?? 0) - rim.a;
  const right = (rim.x ?? 0) + rim.a;
  const rings: ShellRing[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = ((i / steps) * Math.PI) / 2;
    // how far in the wall has come (0 at the rim, 1 at the floor) and how far down
    const inward = 1 - Math.cos(angle);
    const down = Math.sin(angle);
    const headEnd = left + head * (backrest ? down * 0.55 + inward * 0.45 : inward);
    const footEnd = right - foot * inward;
    rings.push({
      a: (footEnd - headEnd) / 2,
      b: rim.b - side * inward,
      x: (footEnd + headEnd) / 2,
      z: rim.z,
      y: rim.y - (rim.y - floor) * down,
      square: rim.square + (round - rim.square) * inward,
      rise: (rim.rise ?? 0) * (1 - down),
    });
  }
  rings.push(closing(rings[rings.length - 1]));
  return rings;
}
/** A rounded rectangle's outline, halfW by halfD from its middle, corners rounded by r. */
function roundedOutline(halfW: number, halfD: number, corner: number): THREE.Shape {
  const r = Math.min(corner, halfW - 1e-4, halfD - 1e-4);
  const outline = new THREE.Shape();
  outline.moveTo(-halfW + r, -halfD);
  outline.lineTo(halfW - r, -halfD);
  outline.absarc(halfW - r, -halfD + r, r, -Math.PI / 2, 0, false);
  outline.lineTo(halfW, halfD - r);
  outline.absarc(halfW - r, halfD - r, r, 0, Math.PI / 2, false);
  outline.lineTo(-halfW + r, halfD);
  outline.absarc(-halfW + r, halfD - r, r, Math.PI / 2, Math.PI, false);
  outline.lineTo(-halfW, -halfD + r);
  outline.absarc(-halfW + r, -halfD + r, r, Math.PI, Math.PI * 1.5, false);
  return outline;
}
/**
 * A slab w × d (corners rounded by `corner`), `thickness` thick, its bottom at y 0, with the rings' outlines cut through it: a
 * tub's rim, a top over basins. Its edges eased a little.
 */
function holedSlab(
  w: number,
  d: number,
  thickness: number,
  corner: number,
  holes: ShellRing[],
): THREE.BufferGeometry {
  const ease = Math.min(0.003, thickness / 4);
  const outline = roundedOutline(w / 2 - ease, d / 2 - ease, corner);
  for (const hole of holes) {
    const path = new THREE.Path();
    for (let i = 0; i < SHELL_SEGMENTS; i++) {
      const [x, , z] = ringPoint({...hole, rise: 0}, (i / SHELL_SEGMENTS) * Math.PI * 2);
      // the outline lies in x–y and is turned to lie flat: its y is the plan's -z
      if (i === 0) path.moveTo(x, -z);
      else path.lineTo(x, -z);
    }
    path.closePath();
    outline.holes.push(path);
  }
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: thickness - 2 * ease,
    bevelEnabled: true,
    bevelThickness: ease,
    bevelSize: ease,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, ease, 0);
  return geometry;
}
/** A bowl's first ring for a hole cut to `rim` in a slab of the bowl's own material: tucked just under the hole's eased lip. */
const underLip = (rim: ShellRing): ShellRing => ({
  ...rim,
  a: rim.a - 0.0015,
  b: rim.b - 0.0015,
  y: rim.y - 0.003,
});
/** A drain's chrome disc in a bowl's floor at (x, y, z). */
function drain(g: THREE.Object3D, x: number, y: number, z: number, radius = 0.02): void {
  cyl(g, radius, 0.003, CHROME(), x, y, z, {seg: 24});
  cyl(g, radius * 0.55, 0.0035, mat(0x55585c, 0.4, 0.6), x, y, z, {seg: 16});
}
// Taps on a basin's ledge, each standing at (x, y) with its spout reaching towards +z by `reach`, in the metal m.
/** A tall mixer for a basin set on the top: a slim column, the spout from its top, a pin lever at its side. */
function tallMixer(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  reach: number,
  m: THREE.Material,
): void {
  cyl(g, 0.024, 0.008, m, x, y, z, {seg: 24});
  cyl(g, 0.015, 0.29, m, x, y + 0.008, z, {seg: 20});
  cyl(g, 0.011, reach, m, x, y + 0.285, z + reach / 2, {axis: 'z', seg: 16});
  cyl(g, 0.011, 0.025, m, x, y + 0.262, z + reach - 0.004, {seg: 16});
  cyl(g, 0.004, 0.07, m, x + 0.035, y + 0.24, z, {axis: 'x', seg: 8});
}
/** A cross handle on its valve standing at (x, y, z): four short arms tipped with balls, a porcelain button on top. */
function crossHandle(g: THREE.Object3D, x: number, y: number, z: number, m: THREE.Material): void {
  cyl(g, 0.009, 0.02, m, x, y, z, {seg: 12});
  const armY = y + 0.012;
  for (const turn of [Math.PI / 4, -Math.PI / 4]) {
    const arm = cyl(g, 0.0055, 0.07, m, x, armY, z, {axis: 'x', seg: 10});
    arm.rotation.y = turn;
  }
  for (let k = 0; k < 4; k++) {
    const angle = Math.PI / 4 + (k * Math.PI) / 2;
    const end = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), m);
    end.position.set(x + Math.cos(angle) * 0.035, armY, z - Math.sin(angle) * 0.035);
    g.add(end);
  }
  cyl(g, 0.007, 0.006, mat(0xf7f5f0, 0.25), x, armY + 0.006, z, {seg: 14});
}
/** A swan neck from (x, y, z) up and over, its mouth `reach` away along the direction (dx, dz), `rise` above its foot. */
function swanNeck(
  g: THREE.Object3D,
  [x, y, z]: Vec3,
  [dx, dz]: Flat,
  reach: number,
  rise: number,
  m: THREE.Material,
  radius = 0.01,
): void {
  const at = (along: number, up: number): THREE.Vector3 =>
    new THREE.Vector3(x + dx * along, y + up, z + dz * along);
  const neck = new THREE.CatmullRomCurve3([
    at(0, 0),
    at(-0.005, rise * 0.6),
    at(reach * 0.35, rise),
    at(reach * 0.85, rise * 0.82),
    at(reach, rise * 0.55),
  ]);
  const spout = new THREE.Mesh(new THREE.TubeGeometry(neck, 40, radius, 12), m);
  spout.castShadow = true;
  g.add(spout);
}
/** A bridge mixer: two cross handles on short columns, the bridge between them, a swan-neck spout from its middle. */
function bridgeMixer(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  reach: number,
  m: THREE.Material,
): void {
  const span = 0.085;
  for (const side of [-1, 1]) {
    const cx = x + side * span;
    cyl(g, 0.02, 0.012, m, cx, y, z, {seg: 20});
    cyl(g, 0.013, 0.07, m, cx, y + 0.012, z, {rb: 0.016, seg: 16});
    crossHandle(g, cx, y + 0.082, z, m);
  }
  cyl(g, 0.011, span * 2, m, x, y + 0.05, z, {axis: 'x', seg: 14});
  swanNeck(g, [x, y + 0.05, z], [0, 1], reach, 0.19, m);
}
/** A slim square tap: a flat column, a thin blade of a spout, a slender lever on top. */
function slimTap(g: THREE.Object3D, x: number, y: number, z: number, reach: number, m: THREE.Material): void {
  part(g, 0.036, 0.17, 0.03, m, x, y, z, 0.004);
  part(g, 0.036, 0.014, reach, m, x, y + 0.15, z + reach / 2, 0.003);
  part(g, 0.008, 0.008, 0.06, m, x, y + 0.172, z - 0.012, 0.003);
}
// A built-in bath: its rim slab, the rim's width along the sides, at the head end and at the foot end (the taps' deck), how
// far the rim stands over the panel under it, the panel's thickness, the toe recess, the bowl's floor over the room's.
const TUB = {
  deck: 0.03,
  rimSide: 0.065,
  rimHead: 0.075,
  rimFoot: 0.14,
  overhang: 0.012,
  panel: 0.02,
  toe: 0.05,
  toeSetBack: 0.025,
  floor: 0.1,
};
/**
 * A freestanding rectangular bath of cast stone: straight walls a little narrower at the floor, a thin flat rim rounded at
 * its edges, a deep bowl draining in its middle, floating over a shadow plinth. a × b its half size, x its middle.
 */
function stoneTub(g: THREE.Object3D, a: number, b: number, h: number, x: number, m: THREE.Material): void {
  const plinth = 0.025;
  roundSlab(g, mat(0x1b1a19, 0.7), 2 * a - 0.14, 2 * b - 0.14, plinth, 0.12, x, 0, 0);
  const wall = 0.04;
  const square = 6;
  const rings: ShellRing[] = [
    {a: a - 0.015, b: b - 0.015, y: plinth, square, x},
    {a: a - 0.002, b: b - 0.002, y: h - 0.03, square, x},
    {a, b, y: h - 0.012, square, x},
    {a: a - 0.004, b: b - 0.004, y: h - 0.002, square, x},
    {a: a - 0.012, b: b - 0.012, y: h, square, x},
    {a: a - wall + 0.008, b: b - wall + 0.008, y: h, square, x},
    {a: a - wall + 0.002, b: b - wall + 0.002, y: h - 0.004, square, x},
  ];
  const rim: ShellRing = {a: a - wall, b: b - wall, y: h - 0.014, square: 5.5, x};
  const bowl = bowlRings({
    rim,
    floor: 0.13,
    head: Math.min(0.26, rim.a * 0.3),
    foot: Math.min(0.26, rim.a * 0.3),
    side: rim.b * 0.3,
    round: 3,
    backrest: true,
  });
  // the backrest leans at both ends: the drain is in the middle
  for (const ring of bowl) ring.x = x;
  addShell(g, [...rings, ...bowl], m);
  drain(g, x, 0.13, 0, 0.026);
}
/**
 * A double-ended roll-top bath on four claw feet: the outside painted (its colour) and flaring up from a narrower bottom to a
 * rolled rim, white enamel over the roll and inside; its ends a little higher than its middle. a × b its half size, x its middle.
 */
function rollTopTub(
  g: THREE.Object3D,
  a: number,
  b: number,
  h: number,
  x: number,
  outside: THREE.Material,
): void {
  const enamel = ceramic('white');
  const feet = 0.13;
  const square = 2.7;
  const rise = 0.06;
  const top = h - rise;
  const lift = (y: number): number => (rise * Math.max(0, y - feet)) / (top - feet);
  const ring = (inset: number, y: number, s = square): ShellRing => ({
    a: a - inset,
    b: b - inset * (b / a) ** 0.3,
    y,
    square: s,
    x,
    rise: lift(y),
  });
  const body: ShellRing[] = [
    closing(ring(0.16, feet - 0.005, 2.4)),
    ring(0.16, feet - 0.005, 2.4),
    ring(0.12, feet + 0.015, 2.5),
    ring(0.07, feet + 0.07),
    ring(0.04, (feet + top) / 2),
    ring(0.025, top - 0.075),
    ring(0.012, top - 0.05),
  ];
  const roll: ShellRing[] = [
    ring(0.012, top - 0.05),
    ring(0.002, top - 0.038),
    ring(0, top - 0.022),
    ring(0.004, top - 0.008),
    ring(0.014, top),
    ring(0.026, top - 0.004),
    ring(0.034, top - 0.018),
  ];
  addShell(g, body, outside);
  const rim = ring(0.036, top - 0.03);
  const bowl = bowlRings({
    rim,
    floor: feet + 0.04,
    head: Math.min(0.3, rim.a * 0.34),
    foot: Math.min(0.3, rim.a * 0.34),
    side: rim.b * 0.36,
    round: 2.3,
    backrest: true,
  });
  for (const each of bowl) each.x = x;
  addShell(g, [...roll, ...bowl], enamel);
  drain(g, x, feet + 0.04, 0, 0.024);
  // the claw feet, cast in brass: a ball on the floor, a flared leg up under the tub
  const foot: Flat[] = [
    [0, 0],
    [0.024, 0.002],
    [0.033, 0.018],
    [0.028, 0.036],
    [0.016, 0.05],
    [0.017, 0.08],
    [0.026, 0.11],
    [0.036, feet + 0.01],
    [0, feet + 0.012],
  ];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const leg = vessel(g, foot, brass());
      leg.position.set(x + sx * (a - 0.26), 0, sz * (b - 0.17));
      leg.rotation.z = sx * 0.12;
    }
}
/** A freestanding bath's floor mixer, in the gap beside its foot end at x: a column with the spout over the rim, a hand shower. */
function floorMixer(g: THREE.Object3D, x: number, h: number, m: THREE.Material): void {
  cyl(g, 0.03, 0.02, m, x, 0, 0);
  cyl(g, 0.014, h + 0.25, m, x, 0.02, 0, {seg: 12});
  rod(g, [x, h + 0.27, 0], [x - 0.16, h + 0.27, 0], 0.013, m);
  cyl(g, 0.012, 0.04, m, x - 0.16, h + 0.23, 0, {seg: 10});
  part(g, 0.06, 0.012, 0.012, m, x, h + 0.05, 0, 0.004);
}
/**
 * A roll-top bath's floor taps at x: two standpipes up to a bridge with cross handles, a swan-neck spout over the rim, a
 * telephone hand shower lying in its cradle on top.
 */
function standpipeMixer(g: THREE.Object3D, x: number, h: number, m: THREE.Material): void {
  const y = h + 0.02;
  for (const side of [-1, 1]) {
    cyl(g, 0.026, 0.015, m, x, 0, side * 0.05, {seg: 20});
    cyl(g, 0.012, y - 0.015, m, x, 0.015, side * 0.05, {seg: 14});
    cyl(g, 0.016, 0.05, m, x, y, side * 0.05, {rb: 0.014, seg: 16});
    crossHandle(g, x, y + 0.05, side * 0.05, m);
  }
  cyl(g, 0.011, 0.1, m, x, y + 0.025, 0, {axis: 'z', seg: 14});
  swanNeck(g, [x, y + 0.025, 0], [-1, 0], 0.17, 0.2, m);
  // the telephone hand shower lying in its cradle on the bridge, on the side away from the bath
  cyl(g, 0.006, 0.05, m, x + 0.035, y + 0.025, 0, {seg: 10});
  cyl(g, 0.011, 0.15, m, x + 0.035, y + 0.085, 0, {axis: 'z', seg: 14});
  for (const end of [-1, 1])
    cyl(g, 0.02, 0.028, m, x + 0.035, y + 0.08, end * 0.08, {axis: 'z', rb: 0.012, seg: 18});
}
// ---------- the bathroom in the styles ----------
// A bathroom's cabinets share one style (item.fronts, the group 'bathroom'), and a vanity's top, basin and tap go with it:
// fluted — a travertine top with a round basin set on it and a tall black mixer; panelled — a white marble top over oval basins
// set under it, a marble upstand, a brass bridge mixer with cross handles; handleless — a thin white top of one piece with its
// shallow basins, a slim square tap. Standing on the floor the case has its style's plinth; wall-hung it floats.
const VANITY = {
  top: {fluted: 0.03, panel: 0.03, push: 0.014},
  overhang: {fluted: 0.012, panel: 0.02, push: 0},
  // under the top, how deep a basin goes (none: the basin is set on the top)
  sink: {fluted: 0, panel: 0.16, push: 0.11},
  ledge: 0.1,
  frontMargin: 0.06,
  upstand: 0.09,
  wallBottom: 0.35,
  vesselHeight: 0.13,
  drawerRow: 0.17,
  twoBasinsFrom: 1.2,
};
let vanityStoneMaterial: THREE.Material | null = null;
let vanityStoneReal: boolean | null = null;
/** A fluted vanity's top: travertine (its own picture in real materials). */
function vanityStone(): THREE.Material {
  const real = realMaterials();
  if (!vanityStoneMaterial || vanityStoneReal !== real) {
    vanityStoneMaterial = real ? surfaceMaterial('travertine', null) : mat(0xd9cfbf, 0.4);
    vanityStoneReal = real;
  }
  return vanityStoneMaterial;
}
/** A case's plinth in its look, as styledCase stands a case on the floor: `height` tall under a w × d case. */
function lookPlinth(
  g: THREE.Object3D,
  look: CaseLook,
  w: number,
  d: number,
  height: number,
  carcass: THREE.Material,
  front: THREE.Material,
  shadow: THREE.Material,
): void {
  if (look === 'panel') {
    part(g, w + 0.008, height, d + 0.004, carcass, 0, 0, 0.002, 0.003);
    part(g, w + 0.018, CASE.mouldingHeight, d + 0.014, front, 0, height - CASE.mouldingHeight, 0.007, 0.008);
    return;
  }
  const setBack = CASE.plinthSetBack[look];
  part(g, w - 2 * setBack, height, d - 0.02 - setBack, shadow, 0, 0, -0.01 - setBack / 2, 0.002);
}
/** One front in a look, as styledCase draws it. */
function lookFront(
  g: THREE.Object3D,
  look: CaseLook,
  front: THREE.Material,
  shadow: THREE.Material,
  each: CaseFront,
  z: number,
): void {
  if (look === 'fluted') fluteFront(g, front, each, z);
  else if (look === 'panel') fieldFront(g, front, each, z, true);
  else pushFront(g, front, shadow, each, z);
}
/** A round basin set on a top at y, its middle at (x, z), `radius` round: a thin ceramic bowl on a narrow foot. */
function vesselBasin(g: THREE.Object3D, x: number, y: number, z: number, radius: number): void {
  const height = VANITY.vesselHeight;
  const bowl = vessel(
    g,
    [
      [0, 0],
      [radius * 0.36, 0],
      [radius * 0.46, 0.012],
      [radius * 0.86, height * 0.45],
      [radius, height - 0.006],
      [radius - 0.004, height],
      [radius - 0.009, height - 0.005],
      [radius * 0.8, height * 0.45],
      [radius * 0.3, 0.02],
      [0, 0.018],
    ],
    CERAMIC(),
  );
  bowl.position.set(x, y, z);
  drain(g, x, y + 0.018, z, 0.018);
}
/** A vanity in a look: its case, fronts, top, basins (two from 1.2 m wide) and taps. */
function styledVanity(g: THREE.Object3D, item: GenItem, look: CaseLook): void {
  const {w, d, h} = item;
  const c = hexOf(item.color);
  const front = mat(c, 0.5);
  const carcass = mat(shade(c, 0.86), 0.55);
  const shadow = mat(0x1b1a19, 0.7);
  const onWall = item.v === 'wall';
  const plinth = onWall ? 0 : Math.min(CASE.plinth[look], h * 0.12);
  const bottom = onWall ? Math.min(VANITY.wallBottom, h * 0.4) : plinth;
  if (plinth) lookPlinth(g, look, w, d, plinth, carcass, front, shadow);
  const thickness = VANITY.top[look];
  const overhang = VANITY.overhang[look];
  const topY = h - thickness;
  const sink = VANITY.sink[look];
  // solid below the basins, its sides and back up to the top round them
  part(g, w, topY - sink - 0.01 - bottom, d - 0.02, carcass, 0, bottom, -0.01, 0.004);
  for (const side of [-1, 1])
    part(g, 0.018, topY - bottom, d - 0.02, carcass, side * (w / 2 - 0.009), bottom, -0.01, 0.002);
  part(g, w, topY - bottom, 0.018, carcass, 0, bottom, -d / 2 + 0.009, 0.002);
  const zFront = d / 2 - CASE.frontThickness / 2;
  part(g, w - 0.006, topY - bottom, 0.002, shadow, 0, bottom, d / 2 - CASE.frontThickness - 0.001, 0.0005);
  const area = {x0: -w / 2, x1: w / 2, y0: bottom, y1: topY};
  const two = w >= VANITY.twoBasinsFrom;
  const columns = two ? 2 : 1;
  const fronts =
    look === 'panel' && area.y1 - area.y0 > 2 * VANITY.drawerRow
      ? [
          ...doorRow({...area, y1: area.y1 - VANITY.drawerRow}, w < 0.6 ? 1 : w < 1.4 ? 2 : 4),
          ...drawerStack({...area, y0: area.y1 - VANITY.drawerRow}, 1, columns),
        ]
      : drawerStack(area, 2, columns);
  for (const each of fronts) lookFront(g, look, front, shadow, each, zFront);
  const half = two ? w / 2 : w;
  const centres = two ? [-w / 4, w / 4] : [0];
  const basinDepth = d - VANITY.ledge - VANITY.frontMargin;
  const basinZ = -d / 2 + VANITY.ledge + basinDepth / 2;
  if (look === 'fluted') {
    roundSlab(g, vanityStone(), w + 2 * overhang, d + overhang, thickness, 0.01, 0, topY, overhang / 2);
    const radius = Math.min(0.21, (d - 0.14) / 2, half / 2 - 0.06);
    const z = d / 2 - VANITY.frontMargin - radius + 0.02;
    for (const x of centres) {
      vesselBasin(g, x, h, z, radius);
      const tapZ = z - radius - 0.035;
      tallMixer(g, x, h, tapZ, radius * 0.6 + 0.035, blackSteel());
    }
    return;
  }
  const basinWidth = Math.min(half - 0.16, look === 'panel' ? 0.5 : 0.56);
  const rims: ShellRing[] = centres.map(x => ({
    a: basinWidth / 2,
    b: basinDepth / 2,
    x,
    z: basinZ,
    y: look === 'panel' ? topY - 0.001 : h - 0.002,
    square: look === 'panel' ? 2.2 : 6,
  }));
  if (look === 'panel') {
    // an oval basin set under the marble: the marble's cut edge shows round it, the bowl's own rim hidden under the top
    const cuts = rims.map(rim => ({
      ...rim,
      a: rim.a - 0.004,
      b: rim.b - 0.004,
      z: (rim.z ?? 0) - overhang / 2,
    }));
    box(
      g,
      holedSlab(w + 2 * overhang, d + overhang, thickness, 0.004, cuts),
      caseMarble(),
      0,
      topY,
      overhang / 2,
    );
    part(g, w, VANITY.upstand, 0.02, caseMarble(), 0, h, -d / 2 + 0.01, 0.004);
    for (const rim of rims) {
      const bowl = bowlRings({
        rim,
        floor: topY - sink,
        head: rim.a * 0.55,
        foot: rim.a * 0.55,
        side: rim.b * 0.6,
        round: 2,
      });
      // a basin under a top casts no shadow of its own: only the top's falls in it
      addShell(g, bowl, CERAMIC()).castShadow = false;
      drain(g, rim.x ?? 0, topY - sink, basinZ, 0.018);
      const tapZ = -d / 2 + 0.02 + (VANITY.ledge - 0.02) / 2;
      bridgeMixer(g, rim.x ?? 0, h, tapZ, basinZ - tapZ - rim.b * 0.35, brass());
    }
    return;
  }
  // handleless: the top and its shallow basins one white piece
  const solid = mat(0xf3f2ee, 0.32);
  box(g, holedSlab(w, d, thickness, 0.004, rims), solid, 0, topY, 0);
  for (const rim of rims) {
    const bowl = bowlRings({
      rim: underLip(rim),
      floor: h - sink,
      head: 0.03,
      foot: 0.03,
      side: 0.03,
      round: 4.5,
    });
    addShell(g, bowl, solid).castShadow = false;
    drain(g, rim.x ?? 0, h - sink, basinZ, 0.018);
    const tapZ = -d / 2 + VANITY.ledge / 2 - 0.01;
    slimTap(g, rim.x ?? 0, h, tapZ, basinZ - tapZ - rim.b * 0.45, finish('steel'));
  }
}
/** A tall bathroom cabinet in a look: a door below and a door above an open niche of folded towels, the look's top. */
function styledBathTall(g: THREE.Object3D, item: GenItem, look: CaseLook): void {
  const {w, d, h} = item;
  const c = hexOf(item.color);
  const front = mat(c, 0.5);
  const carcass = mat(shade(c, 0.86), 0.55);
  const shadow = mat(0x1b1a19, 0.7);
  const legs = item.v === 'wall' ? 0 : 0.1;
  const legMaterial = look === 'panel' ? brass() : look === 'fluted' ? blackSteel() : CHROME();
  if (legs)
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        cyl(g, 0.013, legs, legMaterial, sx * (w / 2 - 0.04), 0, sz * (d / 2 - 0.04), {rb: 0.009, seg: 14});
  const thickness = CASE.top[look];
  const overhang = CASE.topOverhang[look];
  const bodyTop = h - thickness;
  const cornice = look === 'panel' ? CASE.corniceHeight : 0;
  const frontsTop = bodyTop - cornice;
  const niche = {bottom: legs + (frontsTop - legs) * 0.34, top: legs + (frontsTop - legs) * 0.52};
  const side = 0.018;
  for (const s of [-1, 1])
    part(g, side, bodyTop - legs, d - 0.02, carcass, s * (w / 2 - side / 2), legs, -0.01, 0.002);
  part(g, w - 2 * side, niche.bottom - legs, d - 0.02, carcass, 0, legs, -0.01, 0.002);
  part(g, w - 2 * side, bodyTop - niche.top, d - 0.02, carcass, 0, niche.top, -0.01, 0.002);
  part(
    g,
    w - 2 * side,
    niche.top - niche.bottom,
    0.012,
    mat(shade(c, 0.74), 0.55),
    0,
    niche.bottom,
    -d / 2 + 0.006,
    0.002,
  );
  if (look === 'fluted')
    roundSlab(g, front, w + 2 * overhang, d + overhang, thickness, 0.03, 0, bodyTop, overhang / 2);
  else if (look === 'panel') {
    part(g, w + 2 * overhang, thickness, d + overhang, front, 0, bodyTop, overhang / 2, 0.008);
    part(g, w + overhang, cornice, d + overhang / 2, front, 0, bodyTop - cornice, overhang / 4, 0.01);
  }
  const gap = CASE.gap;
  const doors: CaseFront[] = [
    {
      x: 0,
      y: legs + gap,
      w: w - 2 * gap,
      h: niche.bottom - legs - 2 * gap,
      drawer: false,
      hinge: -1,
      pull: 'top',
    },
    {
      x: 0,
      y: niche.top + gap,
      w: w - 2 * gap,
      h: frontsTop - niche.top - 2 * gap,
      drawer: false,
      hinge: -1,
      pull: 'bottom',
    },
  ];
  const zFront = d / 2 - CASE.frontThickness / 2;
  for (const door of doors) {
    part(
      g,
      w - 0.006,
      door.h + 2 * gap,
      0.002,
      shadow,
      0,
      door.y - gap,
      d / 2 - CASE.frontThickness - 0.001,
      0.0005,
    );
    lookFront(g, look, front, shadow, door, zFront);
  }
  const towels = [0xf3f1ec, 0xd9d0c3, 0xf3f1ec];
  towels.forEach((colour, i) =>
    part(g, w * 0.72, 0.045, d * 0.62, mat(colour, 0.95), 0, niche.bottom + 0.002 + i * 0.047, 0.02, 0.016),
  );
}
// ---------- showers ----------
const SHOWER = {
  tray: 0.05,
  // glass under the top of the enclosure by so much
  glassBelow: 0.04,
  frameBar: 0.018,
  glazingBar: 0.012,
  // a framed pane's glazing bars about so far apart, across and up
  barColumn: 0.42,
  barRow: 0.48,
  mixerHeight: 1.0,
  railLength: 0.75,
  armReach: 0.38,
  head: 0.25,
};
/**
 * A shower's glass pane from a to b (plan points [x, z]), standing from y0 up `height`: frameless, or framed in metal round its
 * edges with a grid of glazing bars across it (a black screen, as a loft's).
 */
function showerPane(
  g: THREE.Object3D,
  a: Flat,
  b: Flat,
  y0: number,
  height: number,
  metal: THREE.Material,
  framed: boolean,
): void {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  const pane = new THREE.Group();
  pane.position.set((a[0] + b[0]) / 2, y0, (a[1] + b[1]) / 2);
  // its x runs from a to b
  pane.rotation.y = -Math.atan2(dz, dx);
  g.add(pane);
  glass(part(pane, length, height, 0.008, GLASS, 0, 0, 0, 0.002));
  if (!framed) return;
  const bar = SHOWER.frameBar;
  part(pane, length, bar, 0.022, metal, 0, 0, 0, 0.002);
  part(pane, length, bar, 0.022, metal, 0, height - bar, 0, 0.002);
  for (const side of [-1, 1])
    part(pane, bar, height, 0.022, metal, side * (length / 2 - bar / 2), 0, 0, 0.002);
  const rows = Math.max(2, Math.round(height / SHOWER.barRow));
  const columns = Math.max(1, Math.round(length / SHOWER.barColumn));
  const thin = SHOWER.glazingBar;
  for (let row = 1; row < rows; row++)
    part(pane, length - 2 * bar, thin, 0.016, metal, 0, (height * row) / rows - thin / 2, 0, 0.002);
  for (let column = 1; column < columns; column++)
    part(pane, thin, height, 0.016, metal, -length / 2 + (length * column) / columns, 0, 0, 0.002);
}
/**
 * A shower set on the wall at z (facing +z) round x: a thermostatic bar mixer, a slide rail with the hand shower on its hose,
 * a rain shower on an arm from the wall under `top`, its head square or round.
 */
function showerSet(
  g: THREE.Object3D,
  x: number,
  z: number,
  top: number,
  m: THREE.Material,
  round: boolean,
): void {
  const y = SHOWER.mixerHeight;
  cyl(g, 0.028, 0.3, m, x, y, z + 0.05, {axis: 'x', seg: 24});
  for (const side of [-1, 1]) {
    cyl(g, 0.032, 0.045, m, x + side * 0.17, y, z + 0.05, {axis: 'x', seg: 24});
    cyl(g, 0.012, 0.05, m, x + side * 0.075, y, z + 0.025, {axis: 'z', seg: 12});
  }
  const railX = x + 0.13;
  cyl(g, 0.011, SHOWER.railLength, m, railX, y + 0.12, z + 0.04, {seg: 14});
  for (const at of [y + 0.14, y + 0.12 + SHOWER.railLength - 0.03])
    cyl(g, 0.009, 0.04, m, railX, at, z + 0.02, {axis: 'z', seg: 10});
  const handY = y + 0.55;
  part(g, 0.032, 0.035, 0.03, m, railX, handY, z + 0.052, 0.006);
  rod(g, [railX, handY - 0.06, z + 0.07], [railX, handY + 0.12, z + 0.085], 0.013, m);
  const handHead = cyl(g, 0.038, 0.022, m, railX, handY + 0.14, z + 0.09, {seg: 24});
  handHead.rotation.x = 0.35;
  const hose = new THREE.CatmullRomCurve3([
    new THREE.Vector3(x + 0.1, y - 0.03, z + 0.05),
    new THREE.Vector3(x + 0.08, y - 0.32, z + 0.07),
    new THREE.Vector3(railX + 0.03, y - 0.36, z + 0.08),
    new THREE.Vector3(railX + 0.02, y + 0.05, z + 0.08),
    new THREE.Vector3(railX, handY - 0.06, z + 0.07),
  ]);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(hose, 40, 0.006, 8), m);
  tube.castShadow = true;
  g.add(tube);
  const armY = top - 0.04;
  rod(g, [x, armY, z], [x, armY, z + SHOWER.armReach], 0.011, m);
  cyl(g, 0.026, 0.012, m, x, armY - 0.006, z + 0.006, {axis: 'z', seg: 20});
  cyl(g, 0.01, 0.03, m, x, armY - 0.03, z + SHOWER.armReach, {seg: 12});
  const head = SHOWER.head;
  if (round) cyl(g, head / 2, 0.01, m, x, armY - 0.04, z + SHOWER.armReach, {seg: 40});
  else part(g, head, 0.01, head, m, x, armY - 0.04, z + SHOWER.armReach, 0.004);
}
// ---------- shelving in the styles ----------
// What stands on a shelving unit's shelves (its v, or its style's own mix): books in rows, a styled mix (muted books in
// groups, a lying stack, ceramics, a basket, with air between them) or storage boxes.
type ShelfContent = 'books' | 'styled' | 'boxes';
const SHELF_BOOKS = [0x8c3b2e, 0x2f4f6b, 0xc9a24a, 0x4f6b4a, 0xd8d2c4, 0x6b4a6b];
const SHELF_MUTED = [0xd9d1c3, 0xc1a785, 0x3e4b60, 0xa8644b, 0x737c5c, 0x2b2c2f, 0xe9e2d4, 0x8d9095];
const SHELF_CERAMICS = [0xf1efe9, 0x2b2c2f, 0xb9a184, 0xa8644b];
// a library's bindings: oxblood, bottle green, navy, tan, cream, black, brown leather
const SHELF_LEATHER = [0x5e2320, 0x2d4434, 0x27324a, 0x9a6a3e, 0xe3d8c2, 0x262422, 0x7a4a2a];
/** A seeded random: the same shelving unit fills its shelves the same way every time it is drawn. */
function shelfRandom(seed: number): () => number {
  let s = seed;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) | 0) >>> 0) / 4294967296;
}
/** A shelf's room for things: from x0 to x1 along it, standing on y with `top` free above, `depth` deep round z. */
interface ShelfBay {
  x0: number;
  x1: number;
  y: number;
  top: number;
  depth: number;
  z: number;
}
/** Books standing in a row from x on y, up to `count` of them in the palette's colours; returns where the row ends. */
function bookRow(
  g: THREE.Object3D,
  bay: ShelfBay,
  x: number,
  y: number,
  top: number,
  count: number,
  palette: number[],
  rnd: () => number,
): number {
  for (let j = 0; j < count && x < bay.x1 - 0.03; j++) {
    const bw = 0.022 + rnd() * 0.024;
    const bh = Math.min(top, 0.17 + rnd() * 0.1);
    const colour = palette[Math.floor(rnd() * palette.length)];
    part(g, bw, bh, bay.depth * 0.72, mat(colour, 0.8), x + bw / 2, y, bay.z, 0.003);
    x += bw + 0.002;
  }
  return x;
}
/** A ceramic vase standing at x on y, no taller than `top`. */
function shelfVase(
  g: THREE.Object3D,
  bay: ShelfBay,
  x: number,
  y: number,
  top: number,
  rnd: () => number,
): void {
  const R = Math.min(0.06, bay.depth * 0.25);
  const H = Math.min(top, 0.12 + rnd() * 0.12);
  const q = vessel(
    g,
    [
      [0, 0],
      [R * 0.6, 0],
      [R, H * 0.4],
      [R * 0.85, H * 0.75],
      [R * 0.45, H * 0.92],
      [R * 0.5, H],
      [R * 0.4, H],
      [0, H * 0.9],
    ],
    mat(SHELF_CERAMICS[Math.floor(rnd() * SHELF_CERAMICS.length)], 0.4),
  );
  q.position.set(x, y, bay.z);
}
/** A woven basket w × d standing on y at (x, z): narrower at its foot, a thicker rim, bands of weave, a hand hole each end. */
function wovenBasket(
  g: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  colour: number,
  x: number,
  y: number,
  z: number,
): void {
  const weave = mat(colour, 0.95);
  const band = mat(shade(colour, 0.78), 0.95);
  box(g, frustum(w * 0.9, h - 0.02, d * 0.9, w, d, 0), weave, x, y, z);
  part(g, w + 0.008, 0.022, d + 0.008, band, x, y + h - 0.022, z, 0.008);
  for (const at of [0.3, 0.6])
    part(
      g,
      w * (0.93 + at * 0.06) + 0.002,
      0.008,
      d * (0.93 + at * 0.06) + 0.002,
      band,
      x,
      y + h * at,
      z,
      0.003,
    );
  for (const side of [-1, 1])
    part(g, 0.004, 0.025, d * 0.3, mat(0x2a2622, 0.9), x + side * (w / 2 + 0.002), y + h - 0.06, z, 0.002);
}
/** One shelf's things; its index varies a styled shelf's mix, `palette` the books' colours. */
function fillShelf(
  g: THREE.Object3D,
  content: ShelfContent,
  bay: ShelfBay,
  index: number,
  rnd: () => number,
  palette = SHELF_BOOKS,
): void {
  const {x0, x1, y, top, depth, z} = bay;
  if (content === 'books') {
    if (rnd() < 0.7) {
      let x = x0 + 0.02 + rnd() * 0.15;
      while (x < x1 - 0.05 && rnd() < 0.93) {
        const bw = 0.02 + rnd() * 0.03;
        const bh = Math.min(top, 0.18 + rnd() * 0.12);
        const colour = palette[Math.floor(rnd() * palette.length)];
        part(g, bw, bh, depth * 0.75, mat(colour, 0.8), x + bw / 2, y, z, 0.003);
        x += bw + 0.003;
      }
    }
  } else if (content === 'styled') {
    const kind = (index + Math.floor(rnd() * 3)) % 3;
    const left = rnd() < 0.5;
    if (kind === 0) {
      const x = bookRow(
        g,
        bay,
        left ? x0 + 0.02 : x0 + (x1 - x0) * 0.45,
        y,
        top,
        5 + Math.floor(rnd() * 5),
        SHELF_MUTED,
        rnd,
      );
      shelfVase(g, bay, left ? Math.max(x + 0.1, x1 - 0.12) : x0 + 0.1, y, top, rnd);
    } else if (kind === 1) {
      let stackTop = y;
      const cx = left ? x0 + 0.16 : x1 - 0.16;
      for (let j = 0; j < 3; j++) {
        const thickness = 0.025 + rnd() * 0.015;
        const width = 0.24 + rnd() * 0.04;
        const colour = SHELF_MUTED[Math.floor(rnd() * SHELF_MUTED.length)];
        part(g, width, thickness, depth * 0.7, mat(colour, 0.8), cx, stackTop, z, 0.003);
        stackTop += thickness;
      }
      shelfVase(g, bay, cx + (rnd() - 0.5) * 0.06, stackTop, top - (stackTop - y), rnd);
      if (x1 - x0 > 0.6) shelfVase(g, bay, left ? x1 - 0.14 : x0 + 0.14, y, top, rnd);
    } else {
      const bw = Math.min(0.34, (x1 - x0) * 0.5);
      const bh = Math.min(top, 0.2);
      const basket = rnd() < 0.5 ? 0xb08a5c : 0xd9d1c3;
      wovenBasket(g, bw, bh, depth * 0.78, basket, left ? x0 + bw / 2 + 0.03 : x1 - bw / 2 - 0.03, y, z);
      bookRow(g, bay, left ? x0 + bw + 0.1 : x0 + 0.04, y, top, 3 + Math.floor(rnd() * 3), SHELF_MUTED, rnd);
    }
  } else {
    const k = Math.max(1, Math.round((x1 - x0) / 0.4));
    const bw = (x1 - x0 - 0.02 * (k + 1)) / k;
    const bh = Math.min(top, 0.28);
    for (let j = 0; j < k; j++) {
      if (rnd() < 0.15) continue;
      const x = x0 + 0.02 + bw / 2 + j * (bw + 0.02);
      const bc = rnd() < 0.6 ? 0xb58e5f : rnd() < 0.5 ? 0x8d9095 : 0xe6e3dc;
      part(g, bw, bh, depth * 0.85, mat(bc, 0.9), x, y, z, 0.006);
      part(
        g,
        bw * 0.35,
        0.05,
        0.004,
        mat(shade(bc, 0.75), 0.9),
        x,
        y + bh * 0.55,
        z + depth * 0.425 + 0.001,
        0.001,
      );
    }
  }
}
// A ladder shelf (Scandinavian): two rails leaning from their feet at the front to the wall, shelves between them deeper
// towards the floor, the rails running on above the top one.
const LADDER = {rail: 0.045, railDepth: 0.032, shelf: 0.022, firstShelf: 0.12, above: 0.2, narrowest: 0.14};
function ladderShelf(g: THREE.Object3D, {w, d, h, color}: GenItem): void {
  const wood = mat(hexOf(color), 0.55);
  const foot = d / 2 - LADDER.railDepth / 2;
  const head = -d / 2 + LADDER.railDepth / 2 + 0.005;
  const lean = Math.atan2(foot - head, h);
  // tilted, a rail's corners stand off its middle line: it is cut so short that they stay between the floor and the top
  const length = Math.hypot(h, foot - head) - LADDER.railDepth * Math.tan(lean);
  for (const side of [-1, 1]) {
    const rail = part(
      g,
      LADDER.rail,
      length,
      LADDER.railDepth,
      wood,
      side * (w / 2 - LADDER.rail / 2),
      0,
      0,
      0.01,
    );
    rail.position.set(side * (w / 2 - LADDER.rail / 2), h / 2, (foot + head) / 2);
    rail.rotation.x = -lean;
  }
  // the rail's middle line at a height, and the shelves' back against the wall
  const railAt = (y: number): number => foot - ((foot - head) * y) / h;
  const wall = -d / 2 + 0.008;
  const count = Math.max(3, Math.round((h - LADDER.firstShelf - LADDER.above) / 0.36) + 1);
  const pitch = (h - LADDER.firstShelf - LADDER.above) / (count - 1);
  const rnd = shelfRandom(Math.round(w * 1000 + h * 100) + 7);
  for (let i = 0; i < count; i++) {
    const y = LADDER.firstShelf + i * pitch;
    const front = railAt(y + LADDER.shelf) + LADDER.railDepth / 2;
    const depth = front - wall;
    const width = w - 2 * LADDER.rail + 0.02;
    part(g, width, LADDER.shelf, depth, wood, 0, y, (front + wall) / 2, 0.005);
    if (i === count - 1 || depth < LADDER.narrowest) continue;
    const bay = {
      x0: -w / 2 + LADDER.rail,
      x1: w / 2 - LADDER.rail,
      y: y + LADDER.shelf,
      top: pitch - LADDER.shelf - 0.04,
      depth: depth - 0.02,
      z: (front + wall) / 2,
    };
    fillShelf(g, i === 0 ? 'books' : 'styled', bay, i, rnd, SHELF_MUTED);
  }
}
// A cube grid (modern minimal): a lacquered grid of square cells in a thick frame on a shadow plinth; cells closed by flush
// doors, holding a fabric box, books with a vase, ceramics, or left open.
const CUBES = {frame: 0.038, divider: 0.016, cell: 0.335, plinth: 0.04};
const CUBE_BOXES = [0xd8cfc0, 0x8d9095, 0x3c3d3f];
function cubeShelf(g: THREE.Object3D, {w, d, h, color}: GenItem): void {
  const c = hexOf(color);
  const body = mat(c, 0.42);
  const back = mat(shade(c, 0.9), 0.5);
  const shadow = mat(0x1b1a19, 0.7);
  const plinth = CUBES.plinth;
  part(g, w - 0.08, plinth, d - 0.06, shadow, 0, 0, -0.02, 0.002);
  const height = h - plinth;
  const frame = Math.min(CUBES.frame, w * 0.06, height * 0.06);
  const divider = CUBES.divider;
  const columns = Math.max(1, Math.round((w - 2 * frame + divider) / (CUBES.cell + divider)));
  const rows = Math.max(1, Math.round((height - 2 * frame + divider) / (CUBES.cell + divider)));
  const cellW = (w - 2 * frame - (columns - 1) * divider) / columns;
  const cellH = (height - 2 * frame - (rows - 1) * divider) / rows;
  for (const side of [-1, 1]) part(g, frame, height, d, body, side * (w / 2 - frame / 2), plinth, 0, 0.004);
  part(g, w - 2 * frame, frame, d, body, 0, plinth, 0, 0.003);
  part(g, w - 2 * frame, frame, d, body, 0, h - frame, 0, 0.003);
  part(g, w - 2 * frame, height - 2 * frame, 0.004, back, 0, plinth + frame, -d / 2 + 0.002, 0.001);
  const cellX = (column: number): number => -w / 2 + frame + cellW / 2 + column * (cellW + divider);
  const cellY = (row: number): number => plinth + frame + row * (cellH + divider);
  for (let column = 1; column < columns; column++)
    part(
      g,
      divider,
      height - 2 * frame,
      d - 0.004,
      body,
      cellX(column) - cellW / 2 - divider / 2,
      plinth + frame,
      -0.002,
      0.002,
    );
  for (let row = 1; row < rows; row++)
    part(g, w - 2 * frame, divider, d - 0.004, body, 0, cellY(row) - divider, -0.002, 0.002);
  const rnd = shelfRandom(Math.round(w * 1000 + h * 100) + 11);
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const x = cellX(column);
      const y = cellY(row);
      // closed cells low down, ceramics up high
      const pick = rnd() + (row === 0 ? -0.25 : row === rows - 1 ? 0.1 : 0);
      const bay = {x0: x - cellW / 2, x1: x + cellW / 2, y, top: cellH - 0.03, depth: d - 0.05, z: 0.01};
      if (pick < 0.22) part(g, cellW - 0.004, cellH - 0.004, 0.016, body, x, y + 0.002, d / 2 - 0.008, 0.002);
      else if (pick < 0.42) {
        const fabric = mat(CUBE_BOXES[Math.floor(rnd() * CUBE_BOXES.length)], 0.95);
        part(g, cellW - 0.02, cellH - 0.03, d * 0.85, fabric, x, y + 0.002, 0.01, 0.012);
        part(g, 0.09, 0.028, 0.004, shadow, x, y + cellH * 0.68, 0.01 + d * 0.425, 0.012);
      } else if (pick < 0.72) {
        const end = bookRow(
          g,
          bay,
          x - cellW / 2 + 0.02,
          y,
          bay.top,
          4 + Math.floor(rnd() * 5),
          SHELF_MUTED,
          rnd,
        );
        if (end < x + cellW / 2 - 0.1) shelfVase(g, bay, (end + x + cellW / 2) / 2, y, bay.top, rnd);
      } else if (pick < 0.94) shelfVase(g, bay, x + (rnd() - 0.5) * cellW * 0.3, y, bay.top, rnd);
    }
}
// A library bookcase (neoclassic): a cupboard of panelled doors on a moulded plinth under a ledge, open shelves of
// leather-bound books set back above it between fluted pilasters, a stepped cornice.
const LIBRARY = {
  plinth: 0.1,
  cupboard: 0.82,
  ledge: 0.035,
  ledgeOverhang: 0.025,
  setBack: 0.08,
  pilaster: 0.07,
  shelf: 0.024,
  pitch: 0.34,
};
function libraryShelf(g: THREE.Object3D, {w, d, h, color}: GenItem): void {
  const c = hexOf(color);
  const front = mat(c, 0.5);
  const carcass = mat(shade(c, 0.86), 0.55);
  const inside = mat(shade(c, 0.74), 0.6);
  const shadow = mat(0x1b1a19, 0.7);
  const cupboard = Math.min(LIBRARY.cupboard, h * 0.4);
  lookPlinth(g, 'panel', w, d, LIBRARY.plinth, carcass, front, shadow);
  part(g, w, cupboard - LIBRARY.plinth, d - 0.02, carcass, 0, LIBRARY.plinth, -0.01, 0.004);
  const doors = doorRow(
    {x0: -w / 2, x1: w / 2, y0: LIBRARY.plinth, y1: cupboard},
    Math.max(1, Math.round(w / 0.45)),
  );
  const zFront = d / 2 - CASE.frontThickness / 2;
  part(
    g,
    w - 0.006,
    cupboard - LIBRARY.plinth,
    0.002,
    shadow,
    0,
    LIBRARY.plinth,
    d / 2 - CASE.frontThickness - 0.001,
    0.0005,
  );
  for (const door of doors) fieldFront(g, front, door, zFront, true);
  const overhang = LIBRARY.ledgeOverhang;
  part(g, w + 2 * overhang, LIBRARY.ledge, d + overhang, front, 0, cupboard, overhang / 2, 0.008);
  // the upper case, set back: its sides, back, the pilasters on its front edges and the cornice over them
  const upperDepth = d - LIBRARY.setBack;
  const upperZ = -d / 2 + upperDepth / 2;
  const bottom = cupboard + LIBRARY.ledge;
  // the cornice's steps: how far each stands out over the case's sides, how tall it is
  const cornice = [
    [0.008, 0.03],
    [0.022, 0.035],
    [0.035, 0.025],
  ];
  const corniceHeight = cornice.reduce((sum, [, height]) => sum + height, 0);
  const top = h - corniceHeight;
  const side = 0.025;
  for (const s of [-1, 1])
    part(g, side, top - bottom, upperDepth, carcass, s * (w / 2 - side / 2), bottom, upperZ, 0.003);
  part(g, w - 2 * side, top - bottom, 0.012, inside, 0, bottom, -d / 2 + 0.006, 0.002);
  const pilaster = Math.min(LIBRARY.pilaster, w * 0.08);
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - pilaster / 2);
    const zPilaster = upperZ + upperDepth / 2 + CASE.frontThickness / 2;
    fluteFront(
      g,
      front,
      {x, y: bottom + 0.05, w: pilaster, h: top - bottom - 0.1, drawer: false, hinge: -1, pull: 'none'},
      zPilaster,
    );
    for (const y of [bottom, top - 0.05])
      part(g, pilaster + 0.012, 0.05, CASE.frontThickness + 0.008, front, x, y, zPilaster + 0.002, 0.004);
  }
  let corniceY = top;
  for (const [out, height] of cornice) {
    part(g, w + 2 * out, height, upperDepth + out, front, 0, corniceY, upperZ + out / 2, 0.006);
    corniceY += height;
  }
  // shelves with a lipped front edge, leather-bound books, now and then a styled shelf
  const span = top - bottom;
  const count = Math.max(2, Math.round(span / LIBRARY.pitch));
  const pitch = span / count;
  const rnd = shelfRandom(Math.round(w * 1000 + h * 100) + 13);
  const inner = {x0: -w / 2 + pilaster + 0.01, x1: w / 2 - pilaster - 0.01};
  for (let i = 0; i < count; i++) {
    const shelfY = bottom + i * pitch;
    if (i > 0) {
      part(g, w - 2 * side, LIBRARY.shelf, upperDepth - 0.02, carcass, 0, shelfY, upperZ - 0.01, 0.003);
      part(g, w - 2 * pilaster, 0.036, 0.02, front, 0, shelfY - 0.012, upperZ + upperDepth / 2 - 0.01, 0.004);
    }
    const standOn = i > 0 ? shelfY + LIBRARY.shelf : shelfY;
    const bay = {
      ...inner,
      y: standOn,
      top: pitch - LIBRARY.shelf - 0.03,
      depth: upperDepth - 0.04,
      z: upperZ,
    };
    libraryShelfRow(g, bay, i, rnd);
  }
}
/**
 * A library shelf's books: a full row of bound books; on every other shelf a lying stack topped by a small vase at one end
 * (alternating sides), a gap at the other, as a kept library has.
 */
function libraryShelfRow(g: THREE.Object3D, bay: ShelfBay, index: number, rnd: () => number): void {
  const stack = index % 2 === 1;
  const stackWidth = 0.3;
  const onLeft = index % 4 === 1;
  const rowStart = stack && onLeft ? bay.x0 + stackWidth + 0.03 : bay.x0 + 0.01;
  const rowEnd = stack && !onLeft ? bay.x1 - stackWidth - 0.03 : bay.x1 - 0.06 - rnd() * 0.12;
  let x = rowStart;
  while (x < rowEnd - 0.03) {
    const bw = 0.022 + rnd() * 0.026;
    const bh = Math.min(bay.top, 0.2 + rnd() * 0.09);
    const colour = SHELF_LEATHER[Math.floor(rnd() * SHELF_LEATHER.length)];
    part(g, bw, bh, bay.depth * 0.8, mat(colour, 0.7), x + bw / 2, bay.y, bay.z, 0.003);
    // a gilt band across the spine of the darker bindings
    if (colour !== 0xe3d8c2)
      part(
        g,
        bw + 0.001,
        0.008,
        0.002,
        brass(),
        x + bw / 2,
        bay.y + bh * 0.8,
        bay.z + bay.depth * 0.4,
        0.001,
      );
    x += bw + 0.0015;
  }
  if (!stack) return;
  const cx = onLeft ? bay.x0 + stackWidth / 2 + 0.01 : bay.x1 - stackWidth / 2 - 0.01;
  let top = bay.y;
  for (let j = 0; j < 4; j++) {
    const thickness = 0.03 + rnd() * 0.012;
    const colour = SHELF_LEATHER[Math.floor(rnd() * SHELF_LEATHER.length)];
    part(g, 0.25 + rnd() * 0.04, thickness, bay.depth * 0.7, mat(colour, 0.7), cx, top, bay.z, 0.003);
    top += thickness;
  }
  shelfVase(g, bay, cx, top, bay.top - (top - bay.y), rnd);
}
// An industrial shelving unit (loft): black steel posts and back bracing, thick planks of two boards each on steel rails.
const INDUSTRIAL = {post: 0.028, plank: 0.036, rail: 0.03, firstShelf: 0.1, pitch: 0.4};
function industrialShelf(g: THREE.Object3D, {w, d, h, color}: GenItem): void {
  const wood = mat(hexOf(color), 0.62);
  const steel = blackSteel();
  const post = INDUSTRIAL.post;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x = sx * (w / 2 - post / 2);
      const z = sz * (d / 2 - post / 2);
      part(g, post, h, post, steel, x, 0, z, 0.002);
      part(g, post + 0.012, 0.012, post + 0.012, steel, x, 0, z, 0.002);
    }
  const count = Math.max(3, Math.round((h - INDUSTRIAL.firstShelf) / INDUSTRIAL.pitch) + 1);
  const pitch = (h - INDUSTRIAL.firstShelf - INDUSTRIAL.plank) / (count - 1);
  const rnd = shelfRandom(Math.round(w * 1000 + h * 100) + 17);
  const boardDepth = (d - 0.004) / 2;
  for (let i = 0; i < count; i++) {
    const y = INDUSTRIAL.firstShelf + i * pitch;
    for (const sz of [-1, 1]) {
      part(g, w - 0.004, INDUSTRIAL.rail, 0.004, steel, 0, y - INDUSTRIAL.rail, sz * (d / 2 - 0.002), 0.001);
      part(g, w + 0.03, INDUSTRIAL.plank, boardDepth, wood, 0, y, sz * (boardDepth / 2 + 0.002), 0.005);
    }
    if (i === count - 1) continue;
    const bay = {
      x0: -w / 2 + post,
      x1: w / 2 - post,
      y: y + INDUSTRIAL.plank,
      top: pitch - INDUSTRIAL.plank - 0.04,
      depth: d - 0.02,
      z: 0,
    };
    fillShelf(g, 'styled', bay, i, rnd, SHELF_MUTED);
  }
  // the back's cross bracing, rod from corner to corner
  const z = -d / 2 + post / 2;
  const low = INDUSTRIAL.firstShelf;
  const high = h - post;
  rod(g, [-w / 2 + post, low, z], [w / 2 - post, high, z], 0.005, steel);
  rod(g, [w / 2 - post, low, z], [-w / 2 + post, high, z], 0.005, steel);
}
/** The shelving unit's styles (its v) and how each is drawn. */
const SHELF_STYLES = new Map<string, (g: THREE.Object3D, item: GenItem) => void>([
  ['ladder', ladderShelf],
  ['cubes', cubeShelf],
  ['library', libraryShelf],
  ['industrial', industrialShelf],
]);
const sideM = (c: string | undefined): THREE.MeshStandardMaterial =>
  c === 'chrome'
    ? CHROME()
    : c === 'black'
      ? mat(0x27282b, 0.4, 0.3)
      : c === 'white'
        ? mat(0xf2f2f0, 0.4)
        : mat(hexOf(c, 0x888888), 0.5);
const BINC = [0x6c8f5a, 0x4f6d9a, 0xc9a24a];
// Wide refrigerator: side-by-side (narrower freezer on the left, two full-height doors, dispenser) or French door (two doors on top, a drawer below).
function wideFridge(g: THREE.Object3D, {w, d, h, color = 'white', v}: Look): void {
  const c = hexOf(color);
  const mt = color === 'steel' ? 0.6 : 0;
  const side = mat(shade(c, 0.92), 0.46, mt);
  const fr = mat(c, 0.3, mt);
  const seal = mat(0x373b40, 0.8);
  const hm = mat(0xc9cdd1, 0.2, 0.8);
  const D = 0.05;
  const z = d / 2 - D / 2;
  part(g, w - 0.07, 0.035, d - 0.08, seal, 0, 0, 0, 0.008);
  part(g, w, h - 0.035, d - D, side, 0, 0.035, -D / 2, 0.02);
  part(g, w - 0.012, h - 0.05, 0.006, seal, 0, 0.04, d / 2 - D, 0.002);
  const bar = (x: number, y0: number, y1: number): void => {
    cyl(g, 0.012, y1 - y0, hm, x, y0, d / 2 + 0.03, {seg: 12});
    for (const y of [y0 + 0.01, y1 - 0.01]) cyl(g, 0.008, 0.03, hm, x, y, d / 2 + 0.012, {axis: 'z', seg: 8});
  };
  if (v === 'sbs') {
    const xl = -w / 2 + w * 0.42;
    part(g, w * 0.42 - 0.008, h - 0.05, D - 0.004, fr, (-w / 2 + xl) / 2, 0.04, z, 0.014);
    part(g, w * 0.58 - 0.008, h - 0.05, D - 0.004, fr, (xl + w / 2) / 2, 0.04, z, 0.014);
    bar(xl - 0.04, h * 0.3, h * 0.85);
    bar(xl + 0.04, h * 0.3, h * 0.85);
    part(g, 0.16, 0.26, 0.012, mat(0x1d1f22, 0.3), (-w / 2 + xl) / 2, h * 0.5, d / 2 + 0.002, 0.012);
    powerSpots(g, {
      display: {x: (-w / 2 + xl) / 2, y: h * 0.5 + 0.31, z: d / 2 - 0.0015, w: 0.12, h: 0.045},
      displayText: '-18°',
    });
  } else {
    const yb = h * 0.36;
    part(g, w - 0.008, yb - 0.05, D - 0.004, fr, 0, 0.04, z, 0.014);
    part(g, w / 2 - 0.008, h - yb - 0.012, D - 0.004, fr, -w / 4, yb + 0.004, z, 0.014);
    part(g, w / 2 - 0.008, h - yb - 0.012, D - 0.004, fr, w / 4, yb + 0.004, z, 0.014);
    bar(-0.04, yb + 0.25, h - 0.15);
    bar(0.04, yb + 0.25, h - 0.15);
    part(g, w * 0.6, 0.02, 0.025, hm, 0, yb - 0.08, d / 2 + 0.015, 0.008);
    powerSpots(g, {
      display: {x: w / 4, y: h * 0.72, z: d / 2 - 0.0015, w: 0.12, h: 0.045},
      displayText: '4°',
    });
  }
}
const ART = [0xd9a441, 0x3e4b60, 0xa8644b, 0x98a38f, 0xe9e2d4, 0x27282b, 0x6f8fa8];
const transp = (color: number, opacity: number, rough = 0.1): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({
    color,
    roughness: rough,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
// Ellipsoid leaf from point base in direction dir with length L (aquarium and potted plants).
function leaf(g: THREE.Object3D, m: THREE.Material, base: Vec3, dir: Vec3, L: number, wd = 0.03): THREE.Mesh {
  const v = new THREE.Vector3(...dir).normalize();
  const q = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), m);
  q.scale.set(wd, L / 2, wd * 0.25);
  q.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
  q.position.set(base[0] + (v.x * L) / 2, base[1] + (v.y * L) / 2, base[2] + (v.z * L) / 2);
  g.add(q);
  return q;
}
// Double-bowl sink: lower carcass, two bowls side by side, faucet in the middle at the back.
function sinkTwo(g: THREE.Object3D, p: Look): void {
  const {w, d, h} = p;
  const {P, T} = KB;
  const k = kitBase(g, p, {top: false, body: false});
  const body = mat(shade(k.c, 0.82));
  const steel = mat(0xb4b8bc, 0.26);
  const dep = 0.18;
  const bd = Math.min(d - 0.2, 0.42);
  const bz = 0.02;
  part(g, w, h - T - P - dep - 0.02, d - 0.05, body, 0, P, -0.025, 0.003);
  for (const s2 of [-1, 1]) part(g, 0.018, h - T - P, d - 0.05, body, s2 * (w / 2 - 0.009), P, -0.025, 0.002);
  part(g, w, h - T - P, 0.018, body, 0, P, -d / 2 + 0.009, 0.002);
  for (const x of [-w / 4, w / 4]) {
    const q = new THREE.Group();
    q.position.x = x;
    g.add(q);
    bowlTop(q, {
      w: w / 2,
      d,
      y: h - T,
      T,
      bw: Math.min(w / 2 - 0.06, 0.4),
      bd,
      bz,
      dep,
      top: TOP(p.top),
      bowl: steel,
    });
    cyl(q, 0.02, 0.003, mat(0x2a2c30, 0.4), 0, h - dep + 0.008, bz, {seg: 16});
  }
  faucet(g, 0, h, -d / 2 + 0.055, 0.16);
  row(g, k, -w / 2, w, P + 0.003, h - T - P - 0.006, 'top', 2);
}
// The island's sink: the carcass lowered under a wide bowl let into the worktop over the cabinets (q: the cabinets' group,
// turned to face the kitchen; bd: their depth), the faucet on the bowl's far side reaching over it.
const ISLAND_SINK = {width: 0.76, depth: 0.42, drop: 0.2};
function islandSink(g: THREE.Object3D, q: THREE.Object3D, p: Look, bd: number): void {
  const {w, d, h, color} = p;
  const {P, T} = KB;
  const body = mat(shade(hexOf(color), 0.82));
  const steel = mat(0xb4b8bc, 0.26);
  const bw = Math.min(ISLAND_SINK.width, w - 0.3);
  const bowlDepth = Math.min(ISLAND_SINK.depth, bd - 0.16);
  const dep = ISLAND_SINK.drop;
  part(q, w, h - T - P - dep - 0.02, bd - 0.05, body, 0, P, -0.025, 0.003);
  for (const side of [-1, 1])
    part(q, 0.018, h - T - P, bd - 0.05, body, side * (w / 2 - 0.009), P, -0.025, 0.002);
  // the bowl sits over the cabinets, a little toward the kitchen side (the worktop's -z)
  const toKitchen = 0.02;
  const bz = -d / 2 + bd / 2 - toKitchen;
  bowlTop(g, {w, d, y: h - T, T, bw, bd: bowlDepth, bz, dep, top: TOP(p.top), bowl: steel});
  cyl(g, 0.022, 0.004, mat(0x2a2c30, 0.4), 0, h - dep + 0.01, bz, {seg: 16});
  // q is turned: its -z is the worktop's far side, where the faucet stands, its spout reaching back over the bowl
  faucet(q, 0, h, toKitchen - bowlDepth / 2 - 0.07, 0.17);
}
// The island's cooktop: a black glass hob with four rings over the cabinets (q: the cabinets' group).
function islandHob(q: THREE.Object3D, pw: number, pd: number, h: number): void {
  const glassTop = mat(0x121316, 0.14);
  const ring = mat(0x55585d, 0.35);
  part(q, pw, 0.006, pd, glassTop, 0, h, 0, 0.003);
  const rings: [number, number, number][] = [
    [-0.3, -0.12, 0.09],
    [0.3, -0.12, 0.07],
    [-0.3, 0.12, 0.07],
    [0.3, 0.12, 0.09],
    [0, 0, 0.11],
  ];
  for (const [x, z, r] of rings) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.003, 6, 40), ring);
    t.rotation.x = Math.PI / 2;
    t.position.set((x * pw) / 0.78, h + 0.006, (z * pd) / 0.52);
    q.add(t);
  }
}
// ---------- plants and vases ----------
// Leaves are flat outlined shapes with a bend (tip and edges drooping), double-sided; the pot and vase are solids of revolution with a
// wall and a rim. Randomness is seeded by the dimensions: rebuild the item and the plant stays the same.
const V3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const UP = V3(0, 1, 0);
const twoSided = new Map<string, THREE.MeshStandardMaterial>();
const leafMat = (color: number, rough = 0.62): THREE.MeshStandardMaterial => {
  const k = color + ':' + rough;
  if (!twoSided.has(k))
    twoSided.set(k, new THREE.MeshStandardMaterial({color, roughness: rough, side: THREE.DoubleSide}));
  // made just above when it was missing
  return twoSided.get(k)!;
};
const seeded = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
// Pot (or vase) from a profile [[r,y],…] going up on the outside and down on the inside; returns the soil level.
function vessel(g: THREE.Object3D, pts: Flat[], m: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.LatheGeometry(
      pts.map(([x, y]) => new THREE.Vector2(x, y)),
      40,
    ),
    m,
  );
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
function stalk(
  g: THREE.Object3D,
  pts: THREE.Vector3[],
  r: number,
  m: THREE.Material,
  seg = 12,
): THREE.Curve<THREE.Vector3> {
  const c =
    pts.length === 3
      ? new THREE.QuadraticBezierCurve3(pts[0], pts[1], pts[2])
      : new THREE.CatmullRomCurve3(pts);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(c, seg, r, 5, false), m);
  mesh.castShadow = true;
  g.add(mesh);
  return c;
}
/** How a leaf bends: the tip droops (bend), the edges (cup), it twists along its axis (twist, radians). */
interface LeafBend {
  bend?: number;
  cup?: number;
  twist?: number;
}
// Leaf by outline (x — across, y — from stalk to tip): bend droops the tip, cup — the edges, twist twists along the axis.
function leafGeo(pts: Flat[], {bend = 0, cup = 0, twist = 0}: LeafBend = {}): THREE.ShapeGeometry {
  const geo = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), 3);
  const a = geo.attributes.position;
  let L = 1e-6;
  let W = 1e-6;
  for (const [x, y] of pts) {
    L = Math.max(L, y);
    W = Math.max(W, Math.abs(x));
  }
  for (let i = 0; i < a.count; i++) {
    let x = a.getX(i);
    let y = a.getY(i);
    let v = Math.max(0, y) / L;
    let z = -bend * L * v * v - cup * W * (x / W) ** 2;
    if (twist) {
      const c = Math.cos(twist * v);
      const sn = Math.sin(twist * v);
      const nx = x * c - z * sn;
      z = x * sn + z * c;
      x = nx;
    }
    a.setX(i, x);
    a.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}
const mirror = (half: Flat[]): Flat[] => [
  ...half,
  ...half
    .slice(1, -1)
    .reverse()
    .map(([x, y]): Flat => [-x, y]),
]; // right half from stalk to tip → the full outline
// Leaf at point base along axis dir; its face points up where possible (so the leaf does not stand edge-on)
function putLeaf(
  g: THREE.Object3D,
  geo: THREE.BufferGeometry,
  m: THREE.Material,
  base: Vec3,
  dir: Vec3,
): THREE.Mesh {
  const Y = V3(...dir).normalize();
  const X = new THREE.Vector3().crossVectors(Y, UP);
  if (X.lengthSq() < 1e-6) X.set(1, 0, 0);
  X.normalize();
  const Z = new THREE.Vector3().crossVectors(X, Y).normalize();
  const mesh = new THREE.Mesh(geo, m);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  mesh.position.set(...base);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
// ---------- potted plants ----------
// A plant's leaves are blades drawn vein by vein (leaf-blade.ts) and coloured by their vertices: each leaf its own shade, its
// midrib and veins lighter, the young ones fresher, the undersides paler. One material draws all of a plant's leaves and its
// green stalks. The pot is the plant's own (a tapered ceramic pot, a cylinder, a bowl) or the one the item's style picks:
// fluted, a coiled basket, on an oak stand, a classical urn, a square concrete planter.

/** How much paler a leaf's underside is than its face (0 the same, 1 grey). */
const LEAF_UNDERSIDE = 0.35;
const foliageMaterials = new Map<number, THREE.MeshStandardMaterial>();
/** The leaves' material, shared by roughness: white, coloured by the vertices, both faces drawn and the underside paler. */
function foliage(roughness: number): THREE.MeshStandardMaterial {
  const known = foliageMaterials.get(roughness);
  if (known) return known;
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      if (!gl_FrontFacing) {
        float leafGrey = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(leafGrey) * 1.3, ${LEAF_UNDERSIDE.toFixed(2)});
      }`,
    );
  };
  material.customProgramCacheKey = () => 'foliage';
  material.userData.ownColours = true;
  foliageMaterials.set(roughness, material);
  return material;
}
const paintedMaterials = new Map<number, THREE.MeshStandardMaterial>();
/** A material coloured by the vertices, its outer face drawn: the soil, a coiled basket. */
function vertexPainted(roughness: number): THREE.MeshStandardMaterial {
  const known = paintedMaterials.get(roughness);
  if (known) return known;
  const material = new THREE.MeshStandardMaterial({color: 0xffffff, roughness, vertexColors: true});
  material.userData.ownColours = true;
  paintedMaterials.set(roughness, material);
  return material;
}
/** A leaf's own shade of a colour: a little lighter or darker, warmer or cooler than its neighbours. */
function leafTone(hex: number, rnd: () => number, spread = 0.12): THREE.Color {
  const colour = new THREE.Color(hex);
  const hsl = colour.getHSL({h: 0, s: 0, l: 0});
  const hue = hsl.h + (rnd() - 0.5) * 0.03;
  const saturation = Math.min(1, hsl.s * (1 + (rnd() - 0.5) * 0.25));
  const lightness = Math.min(1, hsl.l * (1 + (rnd() - 0.5) * 2 * spread));
  return colour.setHSL(hue, saturation, lightness);
}
/** A leaf's outline drawn in shares of its length, at a length. */
const scaled = (outline: LeafPoint[], length: number, widthShare = 1): LeafPoint[] =>
  outline.map(([x, y]): LeafPoint => [x * length * widthShare, y * length]);
/** A leaf at `base`, its length along `dir`, its face up where it can be, turned by `roll` about its length. */
function setLeaf(
  g: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  base: THREE.Vector3,
  dir: THREE.Vector3,
  roll = 0,
): void {
  const along = dir.clone().normalize();
  const across = new THREE.Vector3().crossVectors(along, UP);
  if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
  across.normalize();
  const face = new THREE.Vector3().crossVectors(across, along).normalize();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, along, face));
  if (roll) mesh.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, roll));
  mesh.position.copy(base);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
}
/**
 * A green stalk through `points` in the leaves' material, coloured from `from` at its foot to `to`, reached `fade` of the way
 * up (a palm frond's brown sheath, a leaf stalk darkening to its blade).
 */
function greenStalk(
  g: THREE.Object3D,
  points: THREE.Vector3[],
  radius: number,
  from: THREE.Color,
  to: THREE.Color,
  material: THREE.Material,
  segments = 12,
  fade = 1,
): THREE.Curve<THREE.Vector3> {
  const curve =
    points.length === 3
      ? new THREE.QuadraticBezierCurve3(points[0], points[1], points[2])
      : new THREE.CatmullRomCurve3(points);
  const radial = 5;
  const geometry = new THREE.TubeGeometry(curve, segments, radius, radial, false);
  paintAlong(geometry, from, to, index => Math.floor(index / (radial + 1)) / segments / fade);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  g.add(mesh);
  return curve;
}
/** A woody stem through `points`, `foot` thick at its foot tapering to `tip`: a trunk, a branch. */
function woodyStem(
  g: THREE.Object3D,
  points: THREE.Vector3[],
  foot: number,
  tip: number,
  m: THREE.Material,
  segments = 16,
): THREE.Curve<THREE.Vector3> {
  const curve =
    points.length === 3
      ? new THREE.QuadraticBezierCurve3(points[0], points[1], points[2])
      : new THREE.CatmullRomCurve3(points);
  const radial = 7;
  const geometry = new THREE.TubeGeometry(curve, segments, foot, radial, false);
  const positions = geometry.attributes.position;
  const centre = new THREE.Vector3();
  const point = new THREE.Vector3();
  for (let ring = 0; ring <= segments; ring++) {
    // the tube's rings sit at even lengths along the curve
    curve.getPointAt(ring / segments, centre);
    const scale = 1 + (tip / foot - 1) * (ring / segments);
    for (let k = 0; k <= radial; k++) {
      const index = ring * (radial + 1) + k;
      point.fromBufferAttribute(positions, index).sub(centre).multiplyScalar(scale).add(centre);
      positions.setXYZ(index, point.x, point.y, point.z);
    }
  }
  const mesh = new THREE.Mesh(geometry, m);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return curve;
}

// ----- the pots -----
/** Where a pot's soil is: its top's height and radius (a square planter's: half its side). */
interface PotTop {
  y: number;
  radius: number;
  square?: boolean;
}
/** A plant's place: its spread D, its height h, its pot's colour, style and surface (item.tex), and its seeded randomness. */
interface PlantArgs {
  D: number;
  h: number;
  colour: string;
  style?: string;
  tex?: string;
  rnd: () => number;
}
type PotMaker = (g: THREE.Group, R: number, H: number, o: PlantArgs) => PotTop;
/** A pot's inside floor lies this far under its soil's edge: the soil meets the wall, no floor shows round it. */
const POT_FLOOR = 0.008;

const potGlazes = new Map<number, THREE.MeshPhysicalMaterial>();
/** A glazed ceramic in a colour: a satin glaze under a thin clear coat. */
function potGlaze(hex: number): THREE.MeshPhysicalMaterial {
  const known = potGlazes.get(hex);
  if (known) return known;
  const material = new THREE.MeshPhysicalMaterial({
    color: hex,
    roughness: 0.4,
    clearcoat: 0.5,
    clearcoatRoughness: 0.22,
  });
  potGlazes.set(hex, material);
  return material;
}
/**
 * A pot's ceramic in the item's colour: the surface chosen for the item, else terracotta and sand bare clay (in real
 * materials with a fine grain), the rest glazed.
 */
function potCeramic(colour: string, tex?: string): THREE.Material {
  const hex = hexOf(colour);
  if (realMaterials() && isSurface(tex)) return surfaceMaterial(tex, hex);
  if (colour === 'terracotta' || colour === 'sand') {
    return realMaterials() ? surfaceMaterial('plaster', hex) : mat(hex, 0.88);
  }
  return potGlaze(hex);
}
/**
 * A pot's body turned from a profile ([r, y]: up the outside, over the rim, down the inside), its outside raised or sunk round
 * it where `relief(angle, point)` says (flutes, gadroons): metres added to the radius of profile point `point` at that angle.
 */
function turned(
  g: THREE.Object3D,
  profile: Flat[],
  m: THREE.Material,
  segments = 48,
  relief?: (angle: number, point: number) => number,
): void {
  let geometry: THREE.BufferGeometry = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
  if (relief) {
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 1e-6) continue;
      const extra = relief(Math.atan2(x, z), i % profile.length);
      if (extra === 0) continue;
      const scale = (r + extra) / r;
      positions.setX(i, x * scale);
      positions.setZ(i, z * scale);
    }
    // the seam's twin vertices joined, so the relief shades smoothly across it
    geometry.deleteAttribute('normal');
    geometry.deleteAttribute('uv');
    geometry = mergeVertices(geometry);
    geometry.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(geometry, m);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
}
/** A tapered pot with a rolled lip and a chamfered foot, its body swelling a little. */
function roundPot(g: THREE.Object3D, R: number, H: number, m: THREE.Material): PotTop {
  const lip = Math.min(0.011, R * 0.07);
  const wall = Math.min(0.014, R * 0.09);
  const foot = R * 0.74;
  const profile: Flat[] = [
    [0, 0.003],
    [foot - 0.008, 0],
    [foot - 0.002, 0.003],
    [foot, 0.012],
  ];
  const bodyTop = H - 2 * lip;
  const steps = 8;
  for (let k = 1; k <= steps; k++) {
    const share = k / steps;
    const r = foot + (R - lip - foot) * Math.pow(share, 0.8) + R * 0.03 * Math.sin(Math.PI * share);
    profile.push([r, 0.012 + (bodyTop - 0.012) * share]);
  }
  // the lip: a bead rolling out round the outside and over the top
  for (let k = 1; k <= 8; k++) {
    const angle = -Math.PI / 2 + (k / 8) * Math.PI * 1.5;
    profile.push([R - lip + lip * Math.cos(angle), H - lip + lip * Math.sin(angle)]);
  }
  const inner = R - Math.max(2 * lip, wall);
  const soilY = H - lip - 0.03;
  profile.push([inner - 0.002, H - 2 * lip], [inner - 0.004, soilY - POT_FLOOR], [0, soilY - POT_FLOOR]);
  turned(g, profile, m);
  return {y: soilY, radius: inner - 0.004};
}
/** A straight cylinder, its edges eased. */
function cylinderPot(g: THREE.Object3D, R: number, H: number, m: THREE.Material): PotTop {
  const wall = Math.min(0.012, R * 0.08);
  const ease = 0.006;
  const soilY = H - 0.035;
  turned(g, cylinderProfile(R, H, wall, ease, soilY), m);
  return {y: soilY, radius: R - wall - 0.002};
}
function cylinderProfile(R: number, H: number, wall: number, ease: number, soilY: number): Flat[] {
  return [
    [0, 0],
    [R - ease, 0],
    [R - ease * 0.3, ease * 0.3],
    [R, ease],
    [R, H - ease],
    [R - ease * 0.3, H - ease * 0.3],
    [R - ease, H],
    [R - wall + ease * 0.5, H],
    [R - wall, H - ease],
    [R - wall, soilY - POT_FLOOR],
    [0, soilY - POT_FLOOR],
  ];
}
/** A wide low bowl on a small foot, its rim rounded. */
function bowlPot(g: THREE.Object3D, R: number, H: number, m: THREE.Material): PotTop {
  const wall = Math.min(0.012, R * 0.08);
  const foot = R * 0.56;
  const ease = 0.006;
  const profile: Flat[] = [
    [0, 0],
    [foot, 0],
    [foot + 0.004, 0.008],
  ];
  const steps = 8;
  for (let k = 1; k <= steps; k++) {
    const share = k / steps;
    profile.push([foot + (R - foot) * Math.sin((Math.PI / 2) * share), 0.008 + (H - ease - 0.008) * share]);
  }
  const soilY = H * 0.84;
  profile.push(
    [R - ease * 0.3, H - ease * 0.3],
    [R - ease, H],
    [R - wall, H - ease],
    [R - wall, soilY - POT_FLOOR],
    [0, soilY - POT_FLOOR],
  );
  turned(g, profile, m);
  return {y: soilY, radius: R - wall - 0.002};
}
/** A cylinder tapering to its foot, ribbed all round under a plain band at the top. */
const flutedPot: PotMaker = (g, R, H, o) => {
  const wall = Math.min(0.012, R * 0.08);
  const ease = 0.005;
  const band = Math.min(0.022, H * 0.08);
  const foot = R * 0.88;
  const ribs = Math.max(16, Math.round((2 * Math.PI * R) / 0.024));
  const depth = Math.min(0.007, R * 0.05);
  const soilY = H - 0.035;
  const profile: Flat[] = [
    [0, 0],
    [foot - ease, 0],
    [foot, ease],
  ];
  const ribbedFrom = profile.length;
  const steps = 3;
  for (let k = 1; k <= steps; k++) {
    const share = k / steps;
    profile.push([foot + (R - depth - foot) * share, ease + (H - band - ease) * share]);
  }
  const ribbedTo = profile.length - 1;
  profile.push(
    [R, H - band + 0.002],
    [R, H - ease],
    [R - ease, H],
    [R - wall, H],
    [R - wall, soilY - POT_FLOOR],
    [0, soilY - POT_FLOOR],
  );
  // each rib rounded, the grooves between them sharp
  const relief = (angle: number, point: number): number => {
    if (point < ribbedFrom || point > ribbedTo) return 0;
    const crest = Math.sqrt(Math.abs(Math.sin((angle * ribs) / 2)));
    return -depth * (1 - crest);
  };
  turned(g, profile, potCeramic(o.colour, o.tex), ribs * 4, relief);
  return {y: soilY, radius: R - wall - 0.002};
};
/** A belly basket of coiled rope (seagrass, cotton cord), a thicker coil round its rim. */
const basketPot: PotMaker = (g, R, H, o) => {
  const base = new THREE.Color(hexOf(o.colour));
  const coilHeight = 0.016;
  const coils = Math.max(6, Math.round((H - 0.02) / coilHeight));
  const perCoil = 3;
  const rows = coils * perCoil;
  const around = 72;
  const strands = 18;
  const rope = 0.0045;
  const body = H - 0.016;
  const radiusAt = (share: number): number => {
    if (share <= 0.55) return R * (0.84 + 0.16 * Math.sin((Math.PI / 2) * (share / 0.55)));
    return R * (1 - 0.06 * ((share - 0.55) / 0.45) ** 2);
  };
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  const colour = new THREE.Color();
  for (let row = 0; row <= rows; row++) {
    const share = row / rows;
    const phase = (row % perCoil) / perCoil;
    // a coil's round: in at the groove under it, out at its middle
    const swell = Math.sqrt(Math.sin(Math.PI * phase));
    const y = body * share;
    for (let k = 0; k <= around; k++) {
      const angle = (k / around) * Math.PI * 2;
      // the rope's twisted strands, slanting round the coil
      const twist = Math.sin(angle * strands + phase * Math.PI * 2);
      const r = radiusAt(share) - rope + rope * swell + rope * 0.18 * twist * swell;
      positions.push(Math.sin(angle) * r, y, Math.cos(angle) * r);
      colour.copy(base).multiplyScalar((0.62 + 0.38 * swell) * (0.93 + 0.07 * twist));
      colours.push(colour.r, colour.g, colour.b);
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let k = 0; k < around; k++) {
      const a = row * (around + 1) + k;
      const b = a + 1;
      const c = b + around + 1;
      const d = a + around + 1;
      indices.push(a, b, c, a, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const basket = new THREE.Mesh(geometry, vertexPainted(0.95));
  basket.castShadow = true;
  basket.receiveShadow = true;
  g.add(basket);
  // the rim: one thick coil
  const rimRadius = radiusAt(1);
  const rim = new THREE.Mesh(
    paintGeometry(
      new THREE.TorusGeometry(rimRadius - 0.004, 0.009, 10, 72),
      base.clone().multiplyScalar(0.9),
    ),
    vertexPainted(0.95),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = body + 0.004;
  rim.castShadow = true;
  g.add(rim);
  // inside: a darker wall down to the soil, and the floor under it
  const soilY = H - 0.05;
  const inside = base.clone().multiplyScalar(0.45);
  turned(
    g,
    [
      [rimRadius - 0.012, body],
      [rimRadius - 0.014, soilY - POT_FLOOR],
      [0, soilY - POT_FLOOR],
    ],
    mat(inside.getHex(), 0.95),
    48,
  );
  cyl(g, radiusAt(0) - rope, 0.004, mat(base.clone().multiplyScalar(0.7).getHex(), 0.95), 0, 0, 0, {seg: 32});
  return {y: soilY, radius: rimRadius - 0.016};
};
/** A mid-century stand: four splayed oak legs and a ring round the pot, the pot a cylinder resting on crossed slats. */
const standPot: PotMaker = (g, R, H, o) => {
  const oak = scandiOak();
  const lift = Math.min(0.28, Math.max(0.1, o.h * 0.18));
  const potHeight = Math.max(0.12, Math.min(H * 0.8, o.h * 0.5 - lift));
  const potRadius = R * 0.88;
  const pot = new THREE.Group();
  pot.position.y = lift;
  g.add(pot);
  const top = cylinderPot(pot, potRadius, potHeight, potCeramic(o.colour, o.tex));
  // the ring round the pot's middle, the legs from it out to the floor
  const ringY = lift + potHeight * 0.55;
  const legTopY = ringY + 0.02;
  const legTopOut = potRadius + 0.012;
  const legFootOut = potRadius + 0.06;
  // the slats it rests on, crossed under it from leg to leg
  const slatY = lift - 0.014;
  const legOutAtSlat = legFootOut + (legTopOut - legFootOut) * (slatY / legTopY);
  for (const turn of [Math.PI / 4, -Math.PI / 4]) {
    const slat = part(g, 2 * legOutAtSlat, 0.014, 0.022, oak, 0, slatY, 0, 0.003);
    slat.rotation.y = turn;
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(potRadius + 0.012, 0.006, 8, 64), oak);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = ringY;
  ring.castShadow = true;
  g.add(ring);
  for (let k = 0; k < 4; k++) {
    const angle = Math.PI / 4 + (k * Math.PI) / 2;
    const out = V3(Math.cos(angle), 0, Math.sin(angle));
    const legTop = out.clone().multiplyScalar(legTopOut).setY(legTopY);
    // the foot lifted a little: the leg leans, so its end's rim dips below its middle
    const legFoot = out.clone().multiplyScalar(legFootOut).setY(0.003);
    taperedLeg(g, oak, 0.011, 0.007, legTop, legFoot);
  }
  return {y: lift + top.y, radius: top.radius};
};
/** A classical urn: a square plinth, a turned foot with a collar, a bowl gadrooned below, a rolled rim. */
const urnPot: PotMaker = (g, R, H, o) => {
  const m = potCeramic(o.colour, o.tex);
  const height = Math.min(H * 1.25, o.h * 0.5);
  const plinth = 0.03;
  const side = R * 1.15;
  part(g, side, plinth, side, m, 0, 0, 0, 0.004);
  const lip = Math.min(0.012, R * 0.07);
  const bowlFoot = plinth + height * 0.3;
  const profile: Flat[] = [
    [0, plinth],
    [R * 0.45, plinth],
    [R * 0.45, plinth + 0.012],
    [R * 0.36, plinth + 0.02],
    [R * 0.26, plinth + height * 0.14],
    [R * 0.24, bowlFoot - 0.03],
    [R * 0.34, bowlFoot - 0.022],
    [R * 0.34, bowlFoot - 0.01],
    [R * 0.3, bowlFoot],
  ];
  const gadroonFrom = profile.length;
  const steps = 7;
  for (let k = 1; k <= steps; k++) {
    const share = k / steps;
    const r = R * 0.3 + (R * 0.92 - R * 0.3) * Math.sin((Math.PI / 2) * share);
    profile.push([r, bowlFoot + (height - bowlFoot) * 0.45 * share]);
  }
  const gadroonTo = profile.length - 1;
  profile.push([R * 0.9, bowlFoot + (height - bowlFoot) * 0.58], [R * 0.92, height - 2 * lip]);
  for (let k = 1; k <= 8; k++) {
    const angle = -Math.PI / 2 + (k / 8) * Math.PI * 1.5;
    profile.push([R - lip + lip * Math.cos(angle), height - lip + lip * Math.sin(angle)]);
  }
  const soilY = height - lip - 0.03;
  const inner = R - 2 * lip - 0.002;
  profile.push([inner, height - 2 * lip], [inner, soilY - POT_FLOOR], [0, soilY - POT_FLOOR]);
  const lobes = 16;
  const depth = Math.min(0.01, R * 0.06);
  // the gadroons: rounded lobes up the lower bowl, fading out towards its top
  const relief = (angle: number, point: number): number => {
    if (point < gadroonFrom || point > gadroonTo) return 0;
    const rise = (point - gadroonFrom) / Math.max(1, gadroonTo - gadroonFrom);
    const crest = Math.sqrt(Math.abs(Math.cos((angle * lobes) / 2)));
    return -depth * (1 - crest) * (1 - rise * 0.6);
  };
  turned(g, profile, m, lobes * 6, relief);
  return {y: soilY, radius: inner - 0.002};
};
/** A square planter tapering to its foot, in concrete. */
const concretePot: PotMaker = (g, R, H, o) => {
  const hex = hexOf(o.colour);
  const surface = isSurface(o.tex) ? o.tex : 'concrete';
  const m = realMaterials() ? surfaceMaterial(surface, hex) : mat(hex, 0.85);
  // a four-sided turned shape: its radius is to the corners
  const corner = R * 0.88 * Math.SQRT2;
  const wall = 0.014 * Math.SQRT2;
  const soilY = H - 0.035;
  const points = [
    [0, 0],
    [corner * 0.82, 0],
    [corner, H],
    [corner - wall, H],
    [corner - wall, soilY - POT_FLOOR],
    [0, soilY - POT_FLOOR],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  // apart, each face's vertices keep the face's own normal: flat sides, sharp corners
  const geometry = new THREE.LatheGeometry(points, 4, Math.PI / 4).toNonIndexed();
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, m);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return {y: soilY, radius: (corner - wall) / Math.SQRT2 - 0.002, square: true};
};
const PLANTERS: Record<string, PotMaker> = {
  round: (g, R, H, o) => roundPot(g, R, H, potCeramic(o.colour, o.tex)),
  cyl: (g, R, H, o) => cylinderPot(g, R, H, potCeramic(o.colour, o.tex)),
  bowl: (g, R, H, o) => bowlPot(g, R, H, potCeramic(o.colour, o.tex)),
  fluted: flutedPot,
  basket: basketPot,
  stand: standPot,
  urn: urnPot,
  concrete: concretePot,
};
/** The styles a plant's pot may take (item.style); any other: its own pot. */
const POT_STYLES = new Set(['fluted', 'basket', 'stand', 'urn', 'concrete']);
const SOIL = 0x3a2a1f;
const SOIL_LIGHT = 0x6b553f;
/** The soil in a pot: a low mound of dark mottled earth. */
function soil(g: THREE.Object3D, top: PotTop, rnd: () => number): void {
  const rings = 6;
  const around = 32;
  const positions: number[] = [0, top.y + 0.007, 0];
  const colours: number[] = [];
  const indices: number[] = [];
  const dark = new THREE.Color(SOIL);
  const light = new THREE.Color(SOIL_LIGHT);
  const colour = new THREE.Color();
  const earth = (): void => {
    colour.copy(dark).multiplyScalar(0.75 + 0.5 * rnd());
    if (rnd() < 0.12) colour.lerp(light, 0.5);
    colours.push(colour.r, colour.g, colour.b);
  };
  earth();
  for (let ring = 1; ring <= rings; ring++) {
    const share = ring / rings;
    for (let k = 0; k < around; k++) {
      const angle = (k / around) * Math.PI * 2;
      const reach = top.square
        ? top.radius / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)))
        : top.radius;
      const bump = ring < rings ? (rnd() - 0.5) * 0.003 : 0;
      positions.push(
        Math.sin(angle) * reach * share,
        top.y + 0.007 * (1 - share * share) + bump,
        Math.cos(angle) * reach * share,
      );
      earth();
    }
  }
  for (let k = 0; k < around; k++) indices.push(0, 1 + k, 1 + ((k + 1) % around));
  for (let ring = 1; ring < rings; ring++) {
    const inner = 1 + (ring - 1) * around;
    const outer = inner + around;
    for (let k = 0; k < around; k++) {
      const next = (k + 1) % around;
      indices.push(inner + k, outer + k, outer + next, inner + k, outer + next, inner + next);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, vertexPainted(0.97));
  mesh.receiveShadow = true;
  g.add(mesh);
}
/** The pot a plant stands in, with its soil: the plant's own shape, or the one its style picks. Returns the soil's height. */
function potFor(g: THREE.Group, o: PlantArgs, own: 'round' | 'cyl' | 'bowl', R: number, H: number): number {
  const look = o.style && POT_STYLES.has(o.style) ? o.style : own;
  const top = PLANTERS[look](g, R, H, o);
  soil(g, top, o.rnd);
  return top.y;
}

// ----- the plants -----
/** A monstera's leaf: a broad heart, its lobes by the stalk (shares of its length). */
const MONSTERA_OUTLINE: LeafPoint[] = [
  [0, 0],
  [0.1, -0.06],
  [0.22, -0.1],
  [0.34, -0.09],
  [0.44, -0.03],
  [0.5, 0.06],
  [0.53, 0.18],
  [0.53, 0.32],
  [0.5, 0.46],
  [0.44, 0.6],
  [0.36, 0.73],
  [0.26, 0.84],
  [0.15, 0.93],
  [0.06, 0.98],
  [0, 1],
];
/** A fiddle-leaf fig's leaf: narrow at the stalk, a waist, broad and rounded towards the tip. */
const FIDDLE_OUTLINE: LeafPoint[] = [
  [0, 0],
  [0.09, 0.01],
  [0.17, 0.06],
  [0.21, 0.15],
  [0.22, 0.27],
  [0.21, 0.38],
  [0.24, 0.5],
  [0.29, 0.62],
  [0.33, 0.74],
  [0.32, 0.85],
  [0.25, 0.94],
  [0.12, 0.99],
  [0, 1],
];
/** A peace lily's leaf: a long pointed ellipse. */
const PEACE_LILY_OUTLINE: LeafPoint[] = [
  [0, 0],
  [0.07, 0.03],
  [0.17, 0.15],
  [0.22, 0.35],
  [0.22, 0.55],
  [0.18, 0.74],
  [0.1, 0.88],
  [0.03, 0.97],
  [0, 1],
];
/** A peace lily's spathe: a pointed oval. */
const SPATHE_OUTLINE: LeafPoint[] = [
  [0, 0],
  [0.14, 0.05],
  [0.3, 0.22],
  [0.36, 0.45],
  [0.31, 0.68],
  [0.17, 0.86],
  [0.05, 0.96],
  [0, 1],
];
/** An olive's leaf: narrow, pointed both ends. */
const OLIVE_OUTLINE: LeafPoint[] = [
  [0, 0],
  [0.06, 0.08],
  [0.09, 0.3],
  [0.09, 0.6],
  [0.06, 0.85],
  [0, 1],
];
/** A narrow leaflet (a palm's), `width` across. */
const leaflet = (length: number, width: number): LeafPoint[] => [
  [0, 0],
  [width * 0.5, length * 0.06],
  [width * 0.5, length * 0.4],
  [width * 0.32, length * 0.78],
  [0, length],
];
/** A hydrangea's leaf: an ovate blade with a toothed edge. */
function toothedOvate(length: number): LeafPoint[] {
  const half: LeafPoint[] = [[0, 0]];
  const steps = 18;
  for (let k = 1; k < steps; k++) {
    const share = k / steps;
    const width = length * 0.3 * Math.sin(Math.PI * Math.pow(share, 0.85));
    half.push([width * (k % 2 === 1 ? 1 : 0.9), share * length]);
  }
  half.push([0, length]);
  return half;
}
/** A direction out from the middle at angle `a`, tilted up from flat by `tilt`. */
const outAndUp = (a: number, tilt: number): THREE.Vector3 =>
  V3(Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt));

const PLANT: Record<string, (g: THREE.Group, o: PlantArgs) => void> = {
  // monstera: broad heart leaves on long stalks splaying from the soil, the old ones low and far out, the young high in the
  // middle; the larger the leaf, the more slits from its edge in towards the midrib
  monstera(g, o) {
    const {D, h, rnd} = o;
    const R = Math.min(0.24, D * 0.27);
    const y0 = potFor(g, o, 'round', R, Math.min(0.38, h * 0.36));
    const top = h - y0;
    const leaves = foliage(0.4);
    const stalkFoot = new THREE.Color(0x5b8040);
    const stalkTop = new THREE.Color(0x3d6a2e);
    const vein = new THREE.Color(0x6c9a45);
    const n = Math.max(6, Math.round(5 + D * 8));
    for (let i = 0; i < n; i++) {
      // 1 the oldest leaf, 0 the youngest
      const age = 1 - i / (n - 1);
      const a = i * 2.39996 + rnd() * 0.5;
      const length = Math.min(0.46, top * 0.52, D * 0.44) * (0.6 + 0.4 * age) * (0.88 + 0.22 * rnd());
      const tilt = ((14 + 40 * (1 - age) + rnd() * 10) * Math.PI) / 180;
      const dir = outAndUp(a, tilt);
      // the blade reaches out its length and spreads half of it to either side
      const reach = Math.max(0.04, D / 2 - length * (Math.cos(tilt) + 0.2)) * (0.45 + 0.55 * age);
      const height = Math.max(0.1, (top - length * Math.sin(tilt) * 0.85) * (0.55 + 0.45 * (1 - age)));
      const leafBase = V3(Math.cos(a) * reach, y0 + height, Math.sin(a) * reach);
      greenStalk(
        g,
        [
          V3(Math.cos(a) * 0.035, y0, Math.sin(a) * 0.035),
          V3(
            Math.cos(a) * reach * (0.25 + 0.35 * age),
            y0 + height * (0.95 - 0.3 * age),
            Math.sin(a) * reach * (0.25 + 0.35 * age),
          ),
          leafBase,
        ],
        0.0065,
        stalkFoot,
        stalkTop,
        leaves,
        16,
      );
      const slits = length > 0.3 ? 6 : length > 0.23 ? 5 : length > 0.17 ? 3 : 0;
      const blade = bladeGeometry(scaled(MONSTERA_OUTLINE, length), {
        colour: leafTone(age < 0.25 ? 0x3c7432 : 0x1d4a26, rnd),
        vein,
        veins: slits + 1,
        veinStrength: 0.35,
        sweep: 0.45,
        slits,
        slitFrom: 0.2,
        slitWidth: 0.3,
        bend: 0.12,
        cup: 0.12,
        wave: 0.025,
        waves: 5,
        rows: 32,
        rnd,
      });
      setLeaf(g, blade, leaves, leafBase, dir, (rnd() - 0.5) * 0.4);
    }
  },
  // fiddle-leaf fig: a slender trunk with two branches, large glossy fiddle leaves with pale veins and wavy edges spiralling up
  // its upper part, the youngest fresher green at the top
  ficus(g, o) {
    const {D, h, rnd} = o;
    const R = Math.min(0.2, D * 0.3);
    const y0 = potFor(g, o, 'cyl', R, Math.min(0.42, h * 0.25));
    const bark = mat(0x7a6a58, 0.85);
    const top = h - 0.03;
    const rise = top - y0;
    const trunk = woodyStem(
      g,
      [
        V3(0, y0 - 0.01, 0),
        V3(0.02, y0 + rise * 0.3, 0.01),
        V3(-0.015, y0 + rise * 0.62, -0.01),
        V3(0.006, top - 0.12, 0.004),
      ],
      0.02,
      0.009,
      bark,
      24,
    );
    const branches = [0.48, 0.62].map((u, k) => {
      const from = trunk.getPointAt(u);
      const a = 0.6 + k * 2.8;
      const reach = D * 0.2;
      return woodyStem(
        g,
        [
          from,
          V3(from.x + Math.cos(a) * reach * 0.6, from.y + rise * 0.14, from.z + Math.sin(a) * reach * 0.6),
          V3(from.x + Math.cos(a) * reach, from.y + rise * (k ? 0.24 : 0.3), from.z + Math.sin(a) * reach),
        ],
        0.009,
        0.005,
        bark,
        12,
      );
    });
    const leaves = foliage(0.36);
    const stem = new THREE.Color(0x5d7c3a);
    const vein = new THREE.Color(0xa7b86e);
    const n = Math.round(26 + Math.max(0, h - 1) * 18);
    for (let i = 0; i < n; i++) {
      const onBranch = i % 3 === 2;
      const curve = onBranch ? branches[i % 2] : trunk;
      const u = onBranch ? 0.3 + 0.7 * rnd() : 0.4 + 0.6 * (i / n);
      const at = curve.getPointAt(u);
      const a = i * 2.39996;
      const tilt = ((20 + 40 * u + rnd() * 12) * Math.PI) / 180;
      const dir = outAndUp(a, tilt);
      const leafBase = at.clone().addScaledVector(dir, 0.03);
      const reach = Math.hypot(leafBase.x, leafBase.z);
      const wanted = (0.21 + 0.12 * rnd()) * Math.min(1.15, h / 1.5);
      const sideways = (D / 2 - reach - 0.02) / Math.max(0.3, Math.cos(tilt));
      const upwards = (h - leafBase.y - 0.01) / Math.max(0.3, Math.sin(tilt) * 0.95);
      const length = Math.max(0.1, Math.min(0.34, wanted, sideways, upwards));
      greenStalk(
        g,
        [
          at,
          at
            .clone()
            .addScaledVector(dir, 0.015)
            .add(V3(0, 0.004, 0)),
          leafBase,
        ],
        0.003,
        stem,
        stem,
        leaves,
        3,
      );
      const young = u > 0.85 && !onBranch;
      const blade = bladeGeometry(scaled(FIDDLE_OUTLINE, length), {
        colour: leafTone(young ? 0x4a8234 : 0x234d27, rnd),
        vein,
        veins: 6,
        veinStrength: 0.38,
        sweep: 0.55,
        bend: 0.14,
        cup: 0.12,
        wave: 0.07,
        waves: 2.5,
        rows: 18,
        rnd,
      });
      setLeaf(g, blade, leaves, leafBase, dir, (rnd() - 0.5) * 0.7);
    }
  },
  // palm (kentia): fronds arching from the middle on bare stalks browning at their foot, long leaflets drooping from both sides
  palm(g, o) {
    const {D, h, rnd} = o;
    const R = Math.min(0.25, D * 0.26);
    const y0 = potFor(g, o, 'round', R, Math.min(0.4, h * 0.26));
    const top = h - y0;
    const leaves = foliage(0.5);
    const sheath = new THREE.Color(0x7a6a46);
    const rachis = new THREE.Color(0x4e7232);
    const n = Math.max(7, Math.round(6 + D * 6));
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const a = i * 2.39996 + rnd() * 0.3;
      const tipReach = (D / 2) * (0.45 + 0.3 * t) * (0.9 + 0.1 * rnd());
      const peak = top * 0.9 * (1 - 0.4 * t) * (0.92 + 0.08 * rnd());
      const base = V3(Math.cos(a) * 0.02, y0, Math.sin(a) * 0.02);
      const bendPoint = V3(Math.cos(a) * tipReach * 0.3, y0 + peak * 1.55, Math.sin(a) * tipReach * 0.3);
      const tip = V3(Math.cos(a) * tipReach, y0 + peak * (0.55 - 0.2 * t), Math.sin(a) * tipReach);
      const frond = greenStalk(g, [base, bendPoint, tip], 0.0055, sheath, rachis, leaves, 18, 0.25);
      const longest = Math.min(0.38, D * 0.32) * (0.85 + 0.2 * rnd());
      const pairs = 20;
      for (let j = 0; j < pairs; j++) {
        const u = 0.3 + (0.68 * j) / (pairs - 1);
        const at = frond.getPointAt(u);
        const along = frond.getTangentAt(u);
        const side = new THREE.Vector3().crossVectors(along, UP);
        if (side.lengthSq() < 1e-6) continue;
        side.normalize();
        // the leaflets are longest in the frond's middle
        const size = Math.pow(Math.sin(Math.PI * Math.min(1, (u - 0.22) / 0.82)), 0.6);
        const length = Math.max(0.05, longest * size);
        const width = 0.012 + 0.014 * size;
        for (const sign of [-1, 1]) {
          const dir = side
            .clone()
            .multiplyScalar(sign * 0.8)
            .addScaledVector(along, 0.6)
            .addScaledVector(UP, 0.1);
          const blade = bladeGeometry(leaflet(length, width), {
            colour: leafTone(0x2d5a29, rnd, 0.08),
            midrib: 0.5,
            columns: [0, 1],
            bend: 0.5 + 0.2 * rnd(),
            cup: -0.6,
            rows: 4,
            smooth: false,
            rnd,
          });
          setLeaf(g, blade, leaves, at, dir, sign * 0.3);
        }
      }
    }
  },
  // snake plant: stiff sword leaves in clumps, banded in pale grey-green across their dark green, edged in gold
  snake(g, o) {
    const {D, h, rnd} = o;
    const R = Math.min(0.22, D * 0.46);
    const y0 = potFor(g, o, 'cyl', R, Math.min(0.34, h * 0.36));
    const leaves = foliage(0.45);
    const rise = h - y0;
    const vein = new THREE.Color(0x2c4a2a);
    const band = new THREE.Color(0x8ca282);
    const gold = new THREE.Color(0xc9b552);
    const clumps = [0, 1, 2].map(k => {
      const a = k * 2.1 + rnd();
      const r = R * 0.3 * rnd();
      return V3(Math.cos(a) * r, 0, Math.sin(a) * r);
    });
    const n = Math.max(7, Math.round(6 + D * 16));
    for (let i = 0; i < n; i++) {
      const clump = clumps[i % 3];
      const a = i * 2.39996 + rnd() * 0.6;
      const spot = V3(clump.x + Math.cos(a) * 0.02, y0 - 0.01, clump.z + Math.sin(a) * 0.02);
      const length = i === 0 ? rise * 0.99 : rise * (0.45 + 0.5 * rnd());
      const width = 0.05 + 0.035 * rnd();
      // leaning out, but within the plant's width
      const room = (D / 2 - Math.hypot(spot.x, spot.z) - width / 2) / length;
      const lean = Math.max(0.02, Math.min(0.06 + 0.22 * rnd(), room));
      const outline: LeafPoint[] = [
        [0, 0],
        [width * 0.32, length * 0.02],
        [width * 0.46, length * 0.12],
        [width * 0.5, length * 0.45],
        [width * 0.46, length * 0.74],
        [width * 0.3, length * 0.9],
        [width * 0.08, length * 0.985],
        [0, length],
      ];
      const seed = rnd() * 10;
      // pale bands across the leaf, uneven and wavering a little
      const pattern = (x: number, y: number): number => {
        const waver = Math.sin(x * 55 + seed) * 0.5 + Math.sin(y * 17 + seed * 2) * 0.8;
        const bands = Math.sin(y * 62 + waver + seed) + 0.45 * Math.sin(y * 151 + seed * 3);
        return THREE.MathUtils.smoothstep(bands, 0.55, 1.25) * 0.55;
      };
      const blade = bladeGeometry(outline, {
        colour: leafTone(0x263f25, rnd, 0.1),
        vein,
        midrib: 0.02,
        accent: band,
        pattern,
        rim: gold,
        rimWidth: 0.1,
        cup: 0.35,
        twist: (rnd() - 0.5) * 1.2,
        rows: 44,
        rnd,
      });
      setLeaf(g, blade, leaves, spot, V3(Math.cos(a) * lean, 1, Math.sin(a) * lean), (rnd() - 0.5) * 1.2);
    }
  },
  // hydrangea: a dome of toothed leaves under round heads of four-petalled florets, lilac, pink and blue
  flowers(g, o) {
    const {D, h, rnd} = o;
    const R = Math.min(0.22, D * 0.34);
    const y0 = potFor(g, o, 'bowl', R, Math.min(0.3, h * 0.42));
    const top = h - y0;
    const crown = D / 2;
    const leaves = foliage(0.6);
    const stem = new THREE.Color(0x4f7a3a);
    const vein = new THREE.Color(0x6f9a52);
    for (let i = 0; i < 20; i++) {
      const t = i / 19;
      const a = i * 2.39996;
      const length = 0.11 + 0.05 * rnd();
      const reach = crown * 0.5 * Math.sqrt(t);
      const tilt = ((10 + 45 * (1 - t)) * Math.PI) / 180;
      const base = V3(Math.cos(a) * reach * 0.5, y0 + top * (0.4 - 0.22 * t), Math.sin(a) * reach * 0.5);
      const blade = bladeGeometry(toothedOvate(length), {
        colour: leafTone(0x33612e, rnd),
        vein,
        veins: 5,
        veinStrength: 0.3,
        sweep: 0.7,
        bend: 0.18,
        cup: 0.18,
        rows: 18,
        smooth: false,
        rnd,
      });
      setLeaf(g, blade, leaves, base, outAndUp(a, tilt), (rnd() - 0.5) * 0.5);
    }
    const shades = [0xc7a2d9, 0xe0a6c6, 0xa9b6e8, 0xd6b0e3];
    const heads = Math.max(4, Math.round(3 + D * 7));
    const radius = Math.min(0.095, crown * 0.33);
    const florets = 90;
    for (let i = 0; i < heads; i++) {
      const a = i * 2.39996 + 0.6;
      const reach = (crown - radius) * (i ? 0.4 + 0.55 * rnd() : 0);
      const centre = V3(Math.cos(a) * reach, h - radius - (i ? top * 0.18 * rnd() : 0), Math.sin(a) * reach);
      greenStalk(
        g,
        [V3(0, y0, 0), V3(centre.x * 0.5, (y0 + centre.y) / 2, centre.z * 0.5), centre],
        0.0045,
        stem,
        stem,
        leaves,
        8,
      );
      const shade = shades[i % shades.length];
      // the head's heart, seen between its florets
      const heart = new THREE.Mesh(
        paintGeometry(
          new THREE.SphereGeometry(radius * 0.62, 12, 8),
          new THREE.Color(shade).multiplyScalar(0.45),
        ),
        leaves,
      );
      heart.position.copy(centre);
      heart.scale.y = 0.85;
      g.add(heart);
      for (let k = 0; k < florets; k++) {
        // spread over the head's upper part (a Fibonacci cap), in two layers, each turned its own way
        const share = (k + 0.5) / florets;
        const polar = Math.acos(1 - 1.5 * share);
        const around = k * 2.39996;
        const normal = V3(
          Math.sin(polar) * Math.cos(around),
          Math.cos(polar) * 0.85,
          Math.sin(polar) * Math.sin(around),
        );
        const depth = k % 3 === 0 ? 0.74 : 0.88 + 0.12 * rnd();
        const facing = normal
          .clone()
          .add(V3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.7))
          .normalize();
        const floret = new THREE.Mesh(
          floretGeometry(0.014 + 0.005 * rnd(), leafTone(shade, rnd, 0.1), rnd() * Math.PI),
          leaves,
        );
        floret.position.copy(centre).addScaledVector(normal, radius * depth);
        floret.quaternion.setFromUnitVectors(V3(0, 0, 1), facing);
        floret.castShadow = true;
        g.add(floret);
      }
    }
  },
  // olive tree: two slim stems twisting round each other up to an airy round crown of branches and twigs, narrow grey-green
  // leaves along them pointing every way, silvery underneath
  olive(g, o) {
    const {D, h, rnd} = o;
    const R = Math.min(0.22, D * 0.3);
    const y0 = potFor(g, o, 'round', R, Math.min(0.4, h * 0.25));
    const bark = mat(0x766d60, 0.9);
    const crownBase = y0 + (h - y0) * 0.38;
    const stems = [0, 1].map(k => {
      const points: THREE.Vector3[] = [];
      for (let s = 0; s <= 6; s++) {
        const share = s / 6;
        const turn = share * Math.PI * 1.6 + k * Math.PI;
        points.push(
          V3(0.018 * Math.sin(turn), y0 - 0.01 + (crownBase - y0 + 0.04) * share, 0.012 * Math.cos(turn)),
        );
      }
      return woodyStem(g, points, 0.018 - 0.004 * k, 0.011, bark, 20);
    });
    const crownTop = h - 0.03;
    const spread = D / 2 - 0.05;
    const centreY = (crownTop + crownBase) / 2 + 0.04;
    const halfHeight = (crownTop - crownBase) / 2;
    // a point pulled back inside the crown's ellipsoid
    const inCrown = (point: THREE.Vector3): THREE.Vector3 => {
      const dx = point.x / spread;
      const dy = (point.y - centreY) / halfHeight;
      const dz = point.z / spread;
      const out = Math.hypot(dx, dy, dz);
      if (out <= 1) return point;
      return V3(point.x / out, centreY + (point.y - centreY) / out, point.z / out);
    };
    const leaves = foliage(0.65);
    const vein = new THREE.Color(0x9aa486);
    const branchCount = 8;
    for (let b = 0; b < branchCount; b++) {
      const a = b * 2.39996 + rnd() * 0.4;
      const from = stems[b % 2].getPointAt(0.86 + 0.14 * rnd());
      const out = 0.6 + 0.35 * rnd();
      const end = inCrown(
        V3(
          Math.cos(a) * spread * out,
          centreY + halfHeight * (rnd() * 1.1 - 0.35),
          Math.sin(a) * spread * out,
        ),
      );
      const middle = V3((from.x + end.x) * 0.45, (from.y + end.y) * 0.5 + 0.05, (from.z + end.z) * 0.45);
      const branch = woodyStem(g, [from, middle, end], 0.008, 0.003, bark, 10);
      for (let t = 0; t < 7; t++) {
        const at = branch.getPointAt(0.3 + 0.1 * t);
        const twigAngle = a + (rnd() - 0.5) * 2.6;
        const twigLength = 0.1 + 0.07 * rnd();
        const twigEnd = inCrown(
          V3(
            at.x + Math.cos(twigAngle) * twigLength,
            at.y + (rnd() - 0.3) * 0.12,
            at.z + Math.sin(twigAngle) * twigLength,
          ),
        );
        const twig = stalk(
          g,
          [
            at,
            at
              .clone()
              .lerp(twigEnd, 0.5)
              .add(V3(0, 0.012, 0)),
            twigEnd,
          ],
          0.002,
          bark,
          6,
        );
        for (let k = 0; k < 9; k++) {
          const u = 0.12 + (0.88 * k) / 8;
          const point = twig.getPoint(u);
          const along = twig.getTangent(u);
          // each leaf its own way: out to a side, forward along the twig, up or down a little
          const dir = V3(rnd() - 0.5, rnd() - 0.35, rnd() - 0.5)
            .normalize()
            .addScaledVector(along, 0.8);
          const blade = bladeGeometry(scaled(OLIVE_OUTLINE, 0.055 + 0.03 * rnd()), {
            colour: leafTone(0x4f5f3c, rnd, 0.12),
            vein,
            midrib: 0.5,
            columns: [0, 1],
            bend: 0.15,
            cup: 0.15,
            rows: 4,
            rnd,
          });
          setLeaf(g, blade, leaves, point, dir, (rnd() - 0.5) * 1.2);
        }
      }
    }
  },
  // peace lily: a fountain of glossy dark pointed leaves on stalks fanning out from the soil, white spathes on taller stems
  // standing apart above them, each turned out round a cream spike
  peaceLily(g, o) {
    const {D, h, rnd} = o;
    const R = Math.min(0.2, D * 0.3);
    const y0 = potFor(g, o, 'round', R, Math.min(0.3, h * 0.36));
    const top = h - y0;
    const leaves = foliage(0.36);
    const stem = new THREE.Color(0x3f6e2f);
    const vein = new THREE.Color(0x3d6d33);
    const n = Math.max(10, Math.round(8 + D * 14));
    for (let i = 0; i < n; i++) {
      // 0 an outer leaf, low and far out; 1 one in the middle, standing up
      const t = i / (n - 1);
      const a = i * 2.39996 + rnd() * 0.4;
      const length = Math.min(0.3, top * 0.5, D * 0.4) * (0.8 + 0.25 * rnd());
      const tilt = ((22 + 40 * t + rnd() * 10) * Math.PI) / 180;
      const reach = Math.max(0.03, D / 2 - length * Math.cos(tilt) - 0.03) * (0.45 + 0.55 * (1 - t));
      const height = Math.max(0.05, (top * 0.82 - length * Math.sin(tilt) * 0.85) * (0.4 + 0.5 * t));
      const leafBase = V3(Math.cos(a) * reach, y0 + height, Math.sin(a) * reach);
      greenStalk(
        g,
        [
          V3(Math.cos(a) * 0.015, y0, Math.sin(a) * 0.015),
          V3(Math.cos(a) * reach * 0.45, y0 + height * 0.95, Math.sin(a) * reach * 0.45),
          leafBase,
        ],
        0.004,
        stem,
        stem,
        leaves,
        10,
      );
      const blade = bladeGeometry(scaled(PEACE_LILY_OUTLINE, length), {
        colour: leafTone(0x1c4824, rnd),
        vein,
        veins: 7,
        veinStrength: 0.45,
        sweep: 1.4,
        bend: 0.26,
        cup: 0.24,
        wave: 0.03,
        waves: 3,
        rows: 22,
        rnd,
      });
      setLeaf(g, blade, leaves, leafBase, outAndUp(a, tilt), (rnd() - 0.5) * 0.5);
    }
    const flowers = Math.max(3, Math.round(2 + D * 6));
    const white = new THREE.Color(0xf3f2ea);
    const whiteVein = new THREE.Color(0xe4e8d6);
    const greenTip = new THREE.Color(0xa9c08c);
    const cream = new THREE.Color(0xe8dfb4);
    for (let k = 0; k < flowers; k++) {
      const a = k * ((Math.PI * 2) / flowers) + rnd() * 0.6;
      const outward = V3(Math.cos(a), 0, Math.sin(a));
      const spathe = 0.1 + 0.03 * rnd();
      const reach = D * (0.12 + 0.12 * rnd());
      const head = V3(outward.x * reach, h - spathe * 0.95 - rnd() * 0.1, outward.z * reach);
      greenStalk(
        g,
        [V3(0, y0, 0), V3(head.x * 0.3, (y0 + head.y) / 2, head.z * 0.3), head],
        0.003,
        stem,
        stem,
        leaves,
        10,
      );
      // the spathe stands up behind the spike, its hollow turned out, its tip greening
      const dir = V3(outward.x * 0.35, 1, outward.z * 0.35);
      const blade = bladeGeometry(scaled(SPATHE_OUTLINE, spathe), {
        colour: white,
        vein: whiteVein,
        midrib: 0.04,
        accent: greenTip,
        pattern: (_x, y) => THREE.MathUtils.smoothstep(y / spathe, 0.75, 1),
        cup: 0.55,
        bend: -0.08,
        rows: 20,
        rnd,
      });
      setLeaf(g, blade, leaves, head, dir, 0);
      const spike = new THREE.Mesh(
        paintGeometry(new THREE.CylinderGeometry(0.004, 0.006, 0.045, 8), cream),
        leaves,
      );
      spike.position
        .copy(head)
        .addScaledVector(dir.clone().normalize(), 0.03)
        .addScaledVector(outward, 0.014);
      spike.quaternion.setFromUnitVectors(UP, dir.clone().addScaledVector(outward, 0.3).normalize());
      spike.castShadow = true;
      g.add(spike);
    }
  },
  // spider plant: a fountain of narrow arching leaves striped cream down the middle, runners arching out over the rim to
  // small plantlets
  spider(g, o) {
    const {D, h, rnd} = o;
    const R = Math.min(0.13, D * 0.26);
    const y0 = potFor(g, o, 'round', R, Math.min(0.18, h * 0.45));
    const top = h - y0;
    const leaves = foliage(0.5);
    const cream = new THREE.Color(0xe9e4c0);
    const stripe = (_x: number, _y: number, t: number): number => (t < 0.3 ? 1 : 0);
    const leafOf = (length: number, width: number): LeafPoint[] => [
      [0, 0],
      [width * 0.35, length * 0.04],
      [width * 0.5, length * 0.25],
      [width * 0.45, length * 0.65],
      [width * 0.2, length * 0.92],
      [0, length],
    ];
    const n = 44;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const a = i * 2.39996 + rnd() * 0.3;
      const tilt = ((35 + 35 * t + rnd() * 10) * Math.PI) / 180;
      const bend = 0.35 + 0.25 * (1 - t);
      // within the plant's width and height, arching
      const outwards = Math.cos(tilt) + bend * Math.sin(tilt);
      const length =
        Math.min(0.42, (D / 2 - 0.03) / outwards, top / Math.max(0.3, Math.sin(tilt))) *
        (0.65 + 0.35 * rnd());
      const blade = bladeGeometry(leafOf(length, 0.016 + 0.008 * rnd()), {
        colour: leafTone(0x4a8a35, rnd, 0.1),
        vein: cream,
        midrib: 0.3,
        accent: cream,
        pattern: stripe,
        columns: [0, 0.28, 0.34, 1],
        bend,
        cup: 0.25,
        twist: (rnd() - 0.5) * 0.8,
        rows: 10,
        rnd,
      });
      setLeaf(
        g,
        blade,
        leaves,
        V3(Math.cos(a) * 0.015, y0, Math.sin(a) * 0.015),
        outAndUp(a, tilt),
        (rnd() - 0.5) * 0.4,
      );
    }
    const runner = new THREE.Color(0xd2cf9c);
    for (let r = 0; r < 3; r++) {
      const a = r * 2.2 + rnd();
      const reach = D / 2 - 0.05;
      // the plantlet hangs out beside the pot, below its rim
      const plantlet = V3(Math.cos(a) * reach, y0 * 0.65, Math.sin(a) * reach);
      greenStalk(
        g,
        [
          V3(0, y0 + 0.02, 0),
          V3(Math.cos(a) * reach * 0.6, y0 + top * 0.7, Math.sin(a) * reach * 0.6),
          plantlet,
        ],
        0.0018,
        runner,
        runner,
        leaves,
        14,
      );
      for (let k = 0; k < 7; k++) {
        const b = k * 2.39996;
        const blade = bladeGeometry(leafOf(0.05 + 0.02 * rnd(), 0.012), {
          colour: leafTone(0x4a8a35, rnd, 0.1),
          vein: cream,
          midrib: 0.3,
          accent: cream,
          pattern: stripe,
          columns: [0, 0.28, 0.34, 1],
          bend: 0.3,
          cup: 0.2,
          rows: 6,
          rnd,
        });
        setLeaf(g, blade, leaves, plantlet, outAndUp(b, (40 * Math.PI) / 180), 0);
      }
    }
  },
};
/** What is in a vase: up to height h, from the vase's top y0, its radius R, the width D it may fill and its seeded randomness. */
interface VaseArgs {
  h: number;
  y0: number;
  R: number;
  /** The width it may fill (the smaller of the vase's w and d). */
  D: number;
  rnd: () => number;
}
const VASE: Record<string, (g: THREE.Group, o: VaseArgs) => void> = {
  // pampas grass: thin arching stems with fluffy plumes of several elongated puffs on top
  pampas(g, {h, y0, R, rnd}) {
    const st = leafMat(0xa48d66, 0.8);
    const pl = mat(0xe9dcc2, 1);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.39996 + rnd() * 0.4;
      const lean = ((8 + 20 * rnd()) * Math.PI) / 180;
      const L = (h - y0) * (0.82 + 0.18 * (i ? rnd() : 1));
      const tip = V3(
        Math.cos(a) * Math.sin(lean) * L,
        y0 + Math.cos(lean) * L,
        Math.sin(a) * Math.sin(lean) * L,
      );
      const c = stalk(
        g,
        [
          V3(Math.cos(a) * R * 0.15, y0 - 0.05, Math.sin(a) * R * 0.15),
          V3(tip.x * 0.3, y0 + (tip.y - y0) * 0.6, tip.z * 0.3),
          tip,
        ],
        0.003,
        st,
        12,
      );
      const pk = 0.18 + 0.12 * rnd();
      for (let k = 0; k < 3; k++) {
        const u = 1 - (pk / L) * (0.25 + 0.3 * k);
        const P = c.getPoint(Math.max(0.5, u));
        const T = c.getTangent(Math.max(0.5, u));
        const q = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), pl);
        q.scale.set(0.03 - 0.006 * k, pk * (0.45 - 0.08 * k), 0.03 - 0.006 * k);
        q.quaternion.setFromUnitVectors(UP, T);
        q.position.copy(P).addScaledVector(T, pk * 0.15);
        q.castShadow = true;
        g.add(q);
      }
    }
  },
  // eucalyptus: slanted stems with pairs of round gray-blue leaves along them
  eucalyptus(g, {h, y0, R, rnd}) {
    const st = leafMat(0x6f6a55, 0.8);
    const lm = leafMat(0x8ea493, 0.75);
    const disc = (r: number): Flat[] => {
      const p: Flat[] = [];
      for (let k = 0; k <= 12; k++) {
        const t = (k / 12) * Math.PI * 2;
        p.push([Math.sin(t) * r, r - Math.cos(t) * r]);
      }
      return p;
    };
    for (let i = 0; i < 6; i++) {
      const a = i * 2.39996 + rnd() * 0.5;
      const lean = ((14 + 28 * rnd()) * Math.PI) / 180;
      const L = (h - y0) * (0.75 + 0.25 * (i ? rnd() : 1));
      const tip = V3(
        Math.cos(a) * Math.sin(lean) * L,
        y0 + Math.cos(lean) * L,
        Math.sin(a) * Math.sin(lean) * L,
      );
      const c = stalk(
        g,
        [V3(0, y0 - 0.05, 0), V3(tip.x * 0.25, y0 + (tip.y - y0) * 0.6, tip.z * 0.25), tip],
        0.0035,
        st,
        12,
      );
      for (let u = 0.3; u <= 1; u += 0.055 / L) {
        const P = c.getPoint(u);
        const T = c.getTangent(u);
        const side = new THREE.Vector3().crossVectors(T, UP);
        if (side.lengthSq() < 1e-6) continue;
        side.normalize();
        const r = 0.016 + 0.016 * (1 - u);
        for (const sg of [-1, 1])
          putLeaf(
            g,
            leafGeo(disc(r), {cup: 0.15}),
            lm,
            P.toArray(),
            side.clone().multiplyScalar(sg).addScaledVector(UP, 0.35).toArray(),
          );
      }
    }
  },
  // bouquet: a loose dome of fresh flowers over the neck: leafy stems arching out, cream roses of nested cupped petals, pale
  // green-white hydrangea heads, and one curled willow branch rising above them to the top
  bouquet(g, {h, y0, D, rnd}) {
    const top = h - y0;
    const crown = D / 2;
    const stem = leafMat(0x557a3e, 0.7);
    const neck = V3(0, y0 - 0.04, 0);
    const ovate = (L: number): Flat[] => {
      const half: Flat[] = [[0, 0]];
      for (let k = 1; k <= 8; k++) {
        const v = k / 8;
        half.push([L * 0.32 * Math.sin(Math.PI * Math.pow(v, 0.8)), v * L]);
      }
      return mirror(half);
    };
    // the flower heads fill a low dome from just over the rim, so little of their stems shows
    const heads = 13;
    const spots: THREE.Vector3[] = [];
    for (let i = 0; i < heads; i++) {
      const t = Math.sqrt((i + 0.5) / heads);
      const a = i * 2.39996 + 0.8;
      spots.push(
        V3(
          Math.cos(a) * crown * 0.78 * t,
          y0 + top * (0.2 + 0.5 * (1 - t * t) + 0.06 * rnd()),
          Math.sin(a) * crown * 0.78 * t,
        ),
      );
    }
    // the leaves, out over the rim and up between the heads
    const GREENS = [0x3f6b3a, 0x4d7a43, 0x5b8a4c];
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const a = i * 2.39996 + rnd() * 0.3;
      const reach = crown * (0.25 + 0.5 * (1 - t));
      const base = V3(Math.cos(a) * reach * 0.6, y0 + top * (0.05 + 0.4 * t), Math.sin(a) * reach * 0.6);
      const tilt = ((5 + 55 * t) * Math.PI) / 180;
      putLeaf(
        g,
        leafGeo(ovate(0.12 + 0.06 * rnd()), {bend: 0.25, cup: 0.3}),
        leafMat(GREENS[i % 3], 0.7),
        base.toArray(),
        [Math.cos(tilt) * Math.cos(a), Math.sin(tilt), Math.cos(tilt) * Math.sin(a)],
      );
    }
    const cup = new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55);
    const bud = new THREE.SphereGeometry(1, 7, 5);
    const roseShades = [0xf3ece0, 0xf6f1e8, 0xefe2d0];
    const hydrangeaShades = [0xd9e29a, 0xe9edd9, 0xf1e6a8];
    for (const [i, spot] of spots.entries()) {
      stalk(g, [neck, V3(spot.x * 0.35, (neck.y + spot.y) / 2, spot.z * 0.35), spot], 0.004, stem, 8);
      // each head turned out from a point under the vase's neck: the dome opens like a real bunch
      const facing = V3(spot.x, spot.y - (y0 - top * 0.4), spot.z).normalize();
      const head = new THREE.Group();
      head.position.copy(spot);
      head.quaternion.setFromUnitVectors(UP, facing);
      if (i % 3 === 0) {
        // a rose: three cups of petals nested one in another, a tight bud in the middle
        const size = 0.06 + 0.015 * rnd();
        const petals = leafMat(roseShades[i % 3], 0.75);
        for (let k = 0; k < 3; k++) {
          const ring = new THREE.Mesh(cup, petals);
          const r = size * (1 - 0.26 * k);
          ring.scale.set(r, r * 0.9, r);
          ring.position.y = size * (0.3 + 0.14 * k);
          ring.rotation.y = k * 0.9;
          ring.castShadow = true;
          head.add(ring);
        }
        const middle = new THREE.Mesh(bud, petals);
        middle.scale.set(size * 0.32, size * 0.38, size * 0.32);
        middle.position.y = size * 0.6;
        head.add(middle);
      } else {
        // a hydrangea head: a ball of small blossoms, lime, cream or pale yellow
        const size = 0.075 + 0.025 * rnd();
        const blossom = mat(hydrangeaShades[i % 3], 0.8);
        for (let k = 0; k < 40; k++) {
          const th = rnd() * Math.PI * 2;
          const ph = Math.acos(1 - 1.3 * rnd());
          const q = new THREE.Mesh(bud, blossom);
          q.scale.set(0.02, 0.009, 0.02);
          const out = V3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
          q.position.copy(out).multiplyScalar(size * 0.75);
          q.quaternion.setFromUnitVectors(UP, out);
          q.castShadow = true;
          head.add(q);
        }
      }
      g.add(head);
    }
    // the willow branch: a thin dark stem curling up from the neck to the top
    const curls: THREE.Vector3[] = [neck];
    const turns = 2.2;
    const side = rnd() * Math.PI * 2;
    for (let k = 1; k <= 12; k++) {
      const u = k / 12;
      const swing = 0.06 * Math.sin(u * turns * Math.PI * 2);
      const lean = crown * 0.3 * u;
      curls.push(
        V3(
          Math.cos(side) * lean + Math.cos(side + Math.PI / 2) * swing,
          y0 + (top - 0.01) * u,
          Math.sin(side) * lean + Math.sin(side + Math.PI / 2) * swing,
        ),
      );
    }
    stalk(g, curls, 0.0035, leafMat(0x4a3b2c, 0.8), 60);
  },
  empty() {},
};
// A blind's hanging part, built at its longest: → hang(drop) shows it drop metres below the cassette (top is the cassette's bottom).
// A roller blind's sheet: the part still unrolled.
function rollerSheet(
  g: THREE.Group,
  w: number,
  top: number,
  z: number,
  fab: THREE.Material,
): (drop: number) => void {
  const sheet = part(g, w - 0.02, top, 0.003, fab, 0, 0, z, 0.0008);
  return drop => {
    sheet.scale.y = drop / top;
    sheet.position.y = top - drop / 2;
  };
}
// A day-night blind: opaque and sheer stripes 5 cm each that roll up with the bottom bar into the cassette.
function dayNightStripes(
  g: THREE.Group,
  w: number,
  top: number,
  z: number,
  fab: THREE.Material,
): (drop: number) => void {
  const stripe = 0.05;
  const sheer = new THREE.MeshStandardMaterial({
    color: (fab as THREE.MeshStandardMaterial).color,
    roughness: 0.9,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  sheer.userData.sheer = true;
  const pairs = Math.ceil(top / stripe / 2);
  const shape = new RoundedBoxGeometry(w - 0.02, stripe, 0.003, 2, 0.0005);
  const opaque = movingCopies(g, shape, fab, pairs);
  const seeThrough = movingCopies(g, shape, sheer, pairs, false);
  const matrix = new THREE.Matrix4();
  // a stripe or a slat rolled up into the cassette: flattened to nothing inside it
  const rolledUp = new THREE.Matrix4().makeScale(1, 1e-6, 1).setPosition(0, top + 0.02, z);
  return drop => {
    const bottom = top - drop;
    for (let i = 0; i < pairs * 2; i++) {
      // counting up from the bottom bar; the part of a stripe above the cassette's bottom is rolled up
      const low = bottom + i * stripe;
      const high = Math.min(top, low + stripe);
      const copies = i % 2 === 0 ? opaque : seeThrough;
      if (high - low < 1e-4) copies.place(i >> 1, rolledUp);
      else
        copies.place(
          i >> 1,
          matrix.makeScale(1, (high - low) / stripe, 1).setPosition(0, (low + high) / 2, z),
        );
    }
    opaque.done();
    seeThrough.done();
  };
}
// Venetian blinds: slats 2.5 cm apart; raised, the bottom bar lifts them into a stack, flat, under the cassette.
function venetianSlats(g: THREE.Group, w: number, top: number, z: number, c: number): (drop: number) => void {
  const count = Math.max(4, Math.round(top / 0.025));
  const pitch = top / count;
  const stackedGap = 0.004;
  const slats = movingCopies(
    g,
    new RoundedBoxGeometry(w - 0.02, 0.002, 0.025, 2, 0.0008),
    mat(c, 0.5),
    count,
  );
  const cords = [-0.3, 0.3].map(side =>
    cyl(g, 0.0015, top, mat(0xdddddd, 0.8), side * w, 0, z + 0.012, {seg: 4}),
  );
  const matrix = new THREE.Matrix4();
  // a stripe or a slat rolled up into the cassette: flattened to nothing inside it
  const rolledUp = new THREE.Matrix4().makeScale(1, 1e-6, 1).setPosition(0, top + 0.02, z);
  const tilt = new THREE.Matrix4();
  return drop => {
    const barTop = top - drop;
    for (let i = 0; i < count; i++) {
      const hanging = top - 0.02 - i * pitch;
      const stacked = barTop + (count - 1 - i) * stackedGap;
      const y = Math.max(hanging, stacked) + 0.001;
      if (y > top) {
        slats.place(i, rolledUp);
        continue;
      }
      // a slat tilts while it hangs and lies flat once the stack has reached it
      const angle = 0.5 * clamp01((hanging - stacked) / 0.02);
      slats.place(i, matrix.makeTranslation(0, y, z).multiply(tilt.makeRotationX(angle)));
    }
    slats.done();
    for (const cord of cords) {
      cord.scale.y = drop / top;
      cord.position.y = top - drop / 2;
    }
  };
}
// ---------- staircases (D-145) ----------

/** The handrail over the nosings, metres. */
const RAIL_HEIGHT = 0.9;

/**
 * A staircase in its own axes (x along its width, z towards its front, y up), laid out as core/stairs.ts lays it (the plan
 * draws the same flights): each flight's steps closed down to the floor (solid; `hollow`: with room left under these) or
 * floating on two stringers (open), a handrail
 * on the right of the way up, a landing at a turn.
 */
function staircase(
  g: THREE.Object3D,
  {
    w,
    d,
    h,
    color,
    open,
    shape,
    arms = null,
    hollow = [],
  }: {
    w: number;
    d: number;
    h: number;
    color?: string;
    open: boolean;
    shape: StairShape;
    arms?: {back: number; side: number} | null;
    hollow?: number[];
  },
): void {
  const c = hexOf(color);
  const tread = mat(c, 0.55);
  const white = mat(0xeeebe6, 0.6);
  const steel = mat(0x26272a, 0.4, 0.45);
  const rail = open ? steel : mat(c, 0.5);
  const post = open ? steel : white;
  const layout = stairLayout(shape, w, d, h, arms);
  const rise = layout.rise;
  // the closed steps with a thing under them (layout.ts stepsOverThings) go down to the tread before them only
  const hollowSteps = new Set(hollow);
  let drawn = 0;
  const footOf = (top: number): number => (hollowSteps.has(drawn++) ? Math.max(0, top - TREAD - rise) : 0);
  const flight = ({foot, dir, n, run, width, from}: StairFlight): void => {
    const along = dir[0] !== 0;
    for (let i = 0; i < n; i++) {
      const top = (from + i + 1) * rise;
      const cx = foot[0] + dir[0] * run * (i + 0.5);
      const cz = foot[1] + dir[1] * run * (i + 0.5);
      const sx = along ? run : width;
      const sz = along ? width : run;
      const low = footOf(top);
      if (!open) part(g, sx, top - TREAD - low, sz, white, cx, low, cz, 0.002);
      // the tread reaches over the step below by its nosing
      const nose = 0.025;
      part(
        g,
        sx + (along ? nose : 0),
        TREAD,
        sz + (along ? 0 : nose),
        tread,
        cx - (dir[0] * nose) / 2,
        top - TREAD,
        cz - (dir[1] * nose) / 2,
        0.004,
      );
    }
    // the way across it, to the right of the way up
    const right: [number, number] = [-dir[1], dir[0]];
    const end: [number, number] = [foot[0] + dir[0] * run * n, foot[1] + dir[1] * run * n];
    const bottom = from * rise;
    const topY = (from + n) * rise;
    if (open)
      for (const side of [-1, 1]) {
        const off = side * (width / 2 - 0.08);
        rod(
          g,
          [foot[0] + right[0] * off, bottom + 0.06, foot[1] + right[1] * off],
          [end[0] + right[0] * off, topY - 0.06, end[1] + right[1] * off],
          0.03,
          steel,
          4,
        );
      }
    const off = width / 2 - 0.04;
    const railFrom: Vec3 = [foot[0] + right[0] * off, bottom + rise + RAIL_HEIGHT, foot[1] + right[1] * off];
    const railTo: Vec3 = [end[0] + right[0] * off, topY + RAIL_HEIGHT, end[1] + right[1] * off];
    rod(g, railFrom, railTo, 0.025, rail, 10);
    // a post at each end, balusters on every second step
    for (const [x, y, z] of [railFrom, railTo])
      rod(g, [x, y - RAIL_HEIGHT - rise, z], [x, y + 0.05, z], 0.03, rail, 12);
    for (let i = 1; i < n; i += 2) {
      const top = (from + i + 1) * rise;
      const x = foot[0] + dir[0] * run * (i + 0.5) + right[0] * off;
      const z = foot[1] + dir[1] * run * (i + 0.5) + right[1] * off;
      rod(g, [x, top, z], [x, top + RAIL_HEIGHT, z], 0.012, post, 8);
    }
  };
  for (const one of layout.flights) flight(one);
  // a landing: a step as large as the turn, at the height of the steps before it
  for (const {x0, x1, z0, z1, at} of layout.landings) {
    const top = at * rise;
    const low = footOf(top);
    if (!open) part(g, x1 - x0, top - TREAD - low, z1 - z0, white, (x0 + x1) / 2, low, (z0 + z1) / 2, 0.002);
    part(g, x1 - x0, TREAD, z1 - z0, tread, (x0 + x1) / 2, top - TREAD, (z0 + z1) / 2, 0.004);
    if (open) part(g, 0.08, top - TREAD, 0.08, steel, x0 + 0.06, 0, z1 - 0.06, 0.004);
  }
}

/** A spiral staircase's parts, metres. */
const SPIRAL = {
  /** The post's radius: a steel tube (open steps), a plastered column (closed ones). */
  tube: 0.055,
  column: 0.09,
  /** A tread reaches over the one below it by this. */
  nose: 0.03,
  /** The handrail and its balusters stand this far in from the rim. */
  railInset: 0.045,
  railRadius: 0.021,
};

/** A spiral staircase's slab between two turns, from the post to the rim, `thickness` thick on height `y`. */
function wedgeSlab(
  g: THREE.Object3D,
  size: {w: number; d: number},
  wedge: {from: number; to: number},
  y: number,
  thickness: number,
  m: THREE.Material,
  ease: number,
): void {
  const at = (turn: number, share: number): THREE.Vector2 => {
    const [x, z] = spiralPoint(size.w - 2 * ease, size.d - 2 * ease, turn, share);
    return new THREE.Vector2(x, z);
  };
  const outline = new THREE.Shape([
    at(wedge.from, 0),
    ...arcTurns(wedge.from, wedge.to).map(turn => at(turn, 1)),
  ]);
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: thickness - 2 * ease,
    bevelEnabled: ease > 0,
    bevelThickness: ease,
    bevelSize: ease,
    bevelSegments: 2,
  });
  // the outline lies in x–y and is pushed along z: turned to lie flat, its y the staircase's z, its bottom on y
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, y + thickness - ease, 0);
  const mesh = new THREE.Mesh(geometry, m);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
}

/**
 * A spiral staircase in its own axes, laid out as core/stairs.ts lays it (the plan draws the same wedges): treads round a
 * post, floating on steel arms (open) or closed by a white riser down to the tread before (solid), a handrail along the rim
 * on a baluster for every tread, and a landing at the top with a rail on the side of the drop.
 */
function spiralStaircase(
  g: THREE.Object3D,
  {w, d, h, color, open}: {w: number; d: number; h: number; color?: string; open: boolean},
): void {
  const c = hexOf(color);
  const tread = mat(c, 0.55);
  const white = mat(0xeeebe6, 0.6);
  const steel = mat(0x26272a, 0.4, 0.45);
  const rail = open ? steel : mat(c, 0.5);
  const postMaterial = open ? steel : white;
  const baluster = open ? steel : white;
  const {rise, wedges} = stairLayout('spiral', w, d, h);
  const radius = Math.min(w, d) / 2;
  const postRadius = open ? SPIRAL.tube : SPIRAL.column;
  const postTop = h + RAIL_HEIGHT;
  cyl(g, postRadius, postTop, postMaterial, 0, 0, 0, {seg: 28});
  cyl(g, postRadius + 0.012, 0.02, rail, 0, postTop, 0, {seg: 28});
  if (open) cyl(g, 0.13, 0.012, steel, 0, 0, 0, {seg: 32});

  const railShare = 1 - SPIRAL.railInset / radius;
  const onRim = (turn: number, y: number): Vec3 => {
    const [x, z] = spiralPoint(w, d, turn, railShare);
    return [x, y, z];
  };
  const noseTurn = SPIRAL.nose / radius;
  const landing = wedges[wedges.length - 1];
  const climbing = wedges.slice(0, -1);
  wedges.forEach((wedge, i) => {
    const top = wedge.at * rise;
    const over = {from: i ? wedge.from - noseTurn : wedge.from, to: wedge.to};
    wedgeSlab(g, {w, d}, over, top - TREAD, TREAD, tread, 0.004);
    const under = Math.max(0, top - TREAD - rise);
    if (!open) wedgeSlab(g, {w: w - 0.01, d: d - 0.01}, wedge, under, top - TREAD - under, white, 0);
    if (!open) return;
    // the arm that carries the tread, from its collar on the post out to the rim
    cyl(g, postRadius + 0.014, 0.09, steel, 0, top - TREAD - 0.09, 0, {seg: 24});
    const middles = wedge === landing ? [wedge.from + noseTurn, wedge.to - noseTurn] : [middleTurn(wedge)];
    for (const turn of middles) {
      const [x, z] = spiralPoint(w, d, turn, 0.94);
      rod(g, [0, top - TREAD - 0.045, 0], [x, top - TREAD - 0.014, z], 0.014, steel, 6);
    }
  });

  // the handrail climbs with the treads from the first one to the landing, a baluster on every tread
  const railAt = climbing.map(wedge => onRim(middleTurn(wedge), wedge.at * rise + RAIL_HEIGHT));
  const landingEdge = onRim(landing.from, landing.at * rise + RAIL_HEIGHT);
  const path = new THREE.CatmullRomCurve3([...railAt, landingEdge].map(([x, y, z]) => V3(x, y, z)));
  addTube(g, path, climbing.length * 6, SPIRAL.railRadius, rail);
  climbing.forEach((wedge, i) => {
    const [x, y, z] = railAt[i];
    const isFirst = i === 0;
    rod(g, [x, wedge.at * rise, z], [x, y, z], isFirst ? 0.02 : 0.011, isFirst ? rail : baluster, 8);
  });
  const [endX, endY, endZ] = landingEdge;
  rod(g, [endX, endY - RAIL_HEIGHT, endZ], [endX, endY + 0.03, endZ], 0.02, rail, 10);
  // the landing's far side is over the first steps: a rail from the post to the rim
  const drop = onRim(landing.to - noseTurn, h + RAIL_HEIGHT);
  rod(g, [0, h + RAIL_HEIGHT - 0.02, 0], drop, SPIRAL.railRadius, rail, 10);
  for (const share of [0.4, 0.7]) {
    const [x, z] = [drop[0] * share, drop[2] * share];
    rod(g, [x, h, z], [x, h + RAIL_HEIGHT - 0.02, z], 0.011, baluster, 8);
  }
  rod(g, [drop[0], h, drop[2]], [drop[0], drop[1] + 0.03, drop[2]], 0.02, rail, 10);
}

/** The middle of a wedge, as a turn. */
const middleTurn = ({from, to}: {from: number; to: number}): number => (from + to) / 2;

/** A round tube along a curve. */
function addTube(
  g: THREE.Object3D,
  curve: THREE.Curve<THREE.Vector3>,
  segments: number,
  radius: number,
  m: THREE.Material,
): void {
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 10, false), m);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
}

// A soft diagonal window reflection with no extra scene render.
// At eye level it shows the room (mirrors.ts).
const silver = new THREE.MeshPhysicalMaterial({color: 0xd8e3ed, metalness: 0.32, roughness: 0.12});
silver.userData.mirror = true;
silver.onBeforeCompile = shader => {
  shader.vertexShader =
    'varying vec2 mirrorPoint;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nmirrorPoint=position.xy;',
    );
  shader.fragmentShader =
    'varying vec2 mirrorPoint;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
  float across=mirrorPoint.x*.65+mirrorPoint.y;
  float broad=exp(-pow(abs(across-.36)*6.,2.));
  float edge=exp(-pow(abs(across-.58)*32.,2.));
  diffuseColor.rgb*=.6+.21*smoothstep(-.4,1.,mirrorPoint.y)+.35*broad+.21*edge;`,
    );
};
const GEN: Record<string, Generator> = {
  ...Object.fromEntries([...smartModels, ...gardenModels].map(m => [m.id, buildAccessory])),
  // Our own generic model: two compartments, recessed handles, no brand and no external assets.
  // The bounding box includes the doors; all parts stay within w/d/h for an accurate plan.
  fridge(g, p) {
    const {w, d, h, color = 'white', v} = p;
    if (v === 'sbs' || v === 'french') {
      wideFridge(g, p);
      return;
    }
    const c = hexOf(color);
    const mt = color === 'steel' ? 0.6 : 0;
    const enamel = mat(c, 0.38, mt);
    const side = mat(shade(c, 0.92), 0.48, mt);
    const seal = mat(0x373b40, 0.8);
    const foot = 0.035;
    const door = 0.045;
    const gap = 0.009;
    const split = h * 0.34;
    part(g, w - 0.07, foot, d - 0.08, seal, 0, 0, 0, 0.008);
    part(g, w, h - foot, d - door, side, 0, foot, -door / 2, 0.018);
    // The dark backing is visible only in the seam and in the recesses for gripping the doors.
    part(g, w - 0.018, h - foot - 0.014, 0.008, seal, 0, foot + 0.007, d / 2 - door + 0.004, 0.003);
    const front = mat(c, color === 'steel' ? 0.28 : 0.32, mt);
    const z = d / 2 - door / 2 - 0.002;
    part(g, w - 0.012, split - foot - gap / 2, door - 0.004, front, 0, foot, z, 0.012);
    part(g, w - 0.012, h - split - gap / 2, door - 0.004, front, 0, split + gap / 2, z, 0.014);
    // Shallow horizontal handles at the compartment joint, not protruding beyond the bounding box.
    const gripW = w * 0.48;
    const gripX = -w * 0.17;
    for (const y of [split - 0.039, split + 0.014]) {
      part(g, gripW, 0.022, 0.005, seal, gripX, y, d / 2 - 0.0025, 0.006);
      part(g, gripW, 0.006, 0.006, enamel, gripX, y + 0.016, d / 2 - 0.003, 0.002);
    }
    powerSpots(g, {
      display: {x: w * 0.24, y: split + 0.075, z: d / 2 - 0.0035, w: 0.1, h: 0.04},
      displayText: '4°',
    });
  },
  dresser(g, p) {
    // a neoclassic chest has two small drawers over its long ones; a wide modern one, two columns
    const columns = p.v !== 'panel' && p.w >= 1.1 ? 2 : 1;
    const topColumns = p.v === 'panel' && p.w >= 0.8 ? 2 : columns;
    if (styledCase(g, p, area => drawerStack(area, 3, columns, topColumns))) return;
    drawers(g, p, 3);
  },
  tvStand(g, p) {
    if (styledCase(g, p, area => drawerStack(area, 1, Math.max(2, Math.round(p.w / 0.6))))) return;
    const {w, d, h, color} = p;
    const m = mat(hexOf(color));
    // wall-hung (above the floor) — a carcass without legs, a row of flap fronts
    if (zOf(p) > 0) {
      const c = hexOf(color);
      const n = Math.max(2, Math.round(w / 0.6));
      const gap = 0.004;
      const dw = (w - gap * (n + 1)) / n;
      part(g, w, h, d - 0.02, mat(shade(c, 0.85), 0.55), 0, 0, -0.01, 0.006);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + gap + dw / 2 + i * (dw + gap);
        part(g, dw, h - 0.008, 0.018, m, x, 0.004, d / 2 - 0.009, 0.003);
      }
      return;
    }
    table(g, p);
    part(g, w - 0.08, 0.025, d - 0.04, m, 0, 0.12, 0);
    for (const x of [-1, 0, 1]) part(g, 0.02, h - 0.16, d - 0.04, m, x * (w / 2 - 0.05), 0.12, 0);
    part(g, w - 0.08, h - 0.16, 0.012, m, 0, 0.12, -d / 2 + 0.02);
  },
  diningTable(g, p) {
    if (styledDiningTable(g, p)) return;
    table(g, p);
  },
  console(g, p) {
    const more = p.v ? MORE_CONSOLES.get(p.v) : undefined;
    if (more) {
      more(g, p);
      return;
    }
    table(g, p);
    part(g, p.w - 0.12, 0.02, p.d - 0.08, mat(hexOf(p.color)), 0, 0.18, 0);
  },
  // Bench: a thick plank on two solid ends (the first look); upholstered — a padded seat in the color on dark wooden legs
  // (a hall or dining banquette); the other looks are in MORE_BENCHES
  bench(g, p) {
    if (p.v !== 'upholstered') {
      const look = MORE_BENCHES.get(p.v ?? 'wood') ?? plankBench;
      look(g, p);
      return;
    }
    const {w, d, h, color} = p;
    const c = hexOf(color);
    const leg = mat(0x3a2f26, 0.6);
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        part(g, 0.04, 0.12, 0.04, leg, x * (w / 2 - 0.06), 0, z * (d / 2 - 0.06), 0.01);
    part(g, w, h - 0.12, d, mat(c, 0.92), 0, 0.12, 0, 0.05);
    part(g, w - 0.02, 0.04, d - 0.02, mat(shade(c, 1.05), 0.94), 0, h - 0.04, 0, 0.02);
  },
  ottoman(g, p) {
    const style = POUFS.get(p.v ?? 'box') ?? boxPouf;
    style(g, p);
  },
  // Shoe cabinet: tilt-out flaps over each other (in a case look, see styledCase) or its own looks (SHOE_CABINETS)
  shoeCabinet(g, p) {
    const columns = p.w >= 1 ? 2 : 1;
    const rows = p.h >= 1.2 ? 3 : 2;
    if (styledCase(g, p, area => drawerStack(area, rows, columns))) return;
    const look = SHOE_CABINETS.get(p.v ?? 'legs') ?? flapShoeCabinet;
    look(g, p);
  },
  bathShelf(g, p) {
    const {w, d, h, color} = p;
    const m = mat(hexOf(color));
    for (const x of [-1, 1])
      for (const z of [-1, 1]) part(g, 0.025, h, 0.025, m, x * (w / 2 - 0.013), 0, z * (d / 2 - 0.013));
    for (let i = 0; i < 5; i++) part(g, w, 0.025, d, m, 0, 0.08 + (i * (h - 0.105)) / 4, 0);
  },
  // Vanity unit: two drawers, a ceramic top with its basins (two from 1.2 m wide) rounded into their floors and a tap behind
  // each; wall-hung — no plinth, the floor beneath it stays free. In a style (item.fronts) its top, basins and taps go with it.
  vanity(g, p) {
    const look = caseLookOf(p.fronts);
    if (look) {
      styledVanity(g, p, look);
      return;
    }
    const {w, d, h, v, color} = p;
    const c = hexOf(color);
    const body = mat(shade(c, 0.85));
    const front = mat(c, 0.5);
    const mt = mat(0x2b2c2f, 0.4, 0.4);
    const cer = CERAMIC();
    const wall = v === 'wall';
    const y0 = wall ? Math.min(0.35, h * 0.4) : 0.08;
    const T = 0.04;
    const dep = 0.14;
    const y = h - T;
    if (!wall) part(g, w - 0.08, 0.08, d - 0.08, mat(shade(c, 0.6)), 0, 0, 0, 0.002);
    part(g, w, y - dep - 0.01 - y0, d - 0.03, body, 0, y0, -0.015, 0.004);
    for (const s2 of [-1, 1]) part(g, 0.018, y - y0, d - 0.03, body, s2 * (w / 2 - 0.009), y0, -0.015, 0.002);
    part(g, w, y - y0, 0.018, body, 0, y0, -d / 2 + 0.009, 0.002);
    const fh = (y - y0 - 0.012) / 2;
    for (let i = 0; i < 2; i++) {
      const yy = y0 + 0.004 + i * (fh + 0.004);
      part(g, w - 0.008, fh, 0.018, front, 0, yy, d / 2 - 0.024, 0.003);
      part(g, Math.min(0.3, w * 0.4), 0.01, 0.014, mt, 0, yy + fh - 0.05, d / 2 - 0.008, 0.004);
    }
    const bk = 0.09;
    const two = w >= VANITY.twoBasinsFrom;
    const hw = two ? w / 2 : w;
    const bw = Math.min(hw - 0.12, 0.58);
    const bd = d - bk - 0.05;
    const bz = -d / 2 + bk + bd / 2;
    const rims: ShellRing[] = (two ? [-w / 4, w / 4] : [0]).map(x => ({
      a: bw / 2,
      b: bd / 2,
      x,
      z: bz,
      y: h - 0.002,
      square: 5,
    }));
    box(g, holedSlab(w, d, T, 0.008, rims), cer, 0, y, 0);
    for (const rim of rims) {
      const bowl = bowlRings({
        rim: underLip(rim),
        floor: h - dep,
        head: 0.06,
        foot: 0.06,
        side: 0.05,
        round: 3,
      });
      addShell(g, bowl, cer).castShadow = false;
      drain(g, rim.x ?? 0, h - dep, bz + 0.03, 0.018);
      faucet(g, rim.x ?? 0, h, -d / 2 + bk / 2);
    }
  },
  wardrobe(g, p) {
    if (styledCase(g, p, area => doorRow(area, Math.max(1, Math.round(p.w / 0.5))))) return;
    const {w, d, h, color, v} = p;
    const c = hexOf(color);
    const body = mat(shade(c, 0.82));
    const front = mat(c, 0.55);
    const metal = mat(0x3c3e42, 0.4);
    part(g, w - 0.04, 0.06, d - 0.05, mat(shade(c, 0.6)), 0, 0, -0.02, 0.002);
    part(g, w, h - 0.06, d - 0.02, body, 0, 0.06, -0.01, 0.004);
    // sliding: doors overlapping in two rows, rails at the top and bottom, full-height profile handles
    if (v === 'sliding') {
      const n = Math.max(2, Math.round(w / 0.9));
      const dw = (w - 0.02) / n + 0.03;
      const al = mat(0xb8bcc0, 0.3, 0.6);
      part(g, w, 0.03, 0.06, al, 0, h - 0.03, d / 2 - 0.03, 0.003);
      part(g, w, 0.02, 0.06, al, 0, 0.06, d / 2 - 0.03, 0.003);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.01 + ((w - 0.02) * (i + 0.5)) / n;
        const z = d / 2 - (i % 2 ? 0.045 : 0.015);
        part(g, dw, h - 0.12, 0.018, front, x, 0.08, z, 0.003);
        for (const s of [-1, 1])
          part(g, 0.018, h - 0.12, 0.026, al, x + s * (dw / 2 - 0.009), 0.08, z, 0.003);
      }
      return;
    }
    const n = Math.max(1, Math.round(w / 0.5));
    const gap = 0.004;
    const dw = (w - gap * (n + 1)) / n;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + gap + dw / 2 + i * (dw + gap);
      part(g, dw, h - 0.06 - gap * 2, 0.018, front, x, 0.06 + gap, d / 2 - 0.009, 0.003);
      const side = i % 2 ? -1 : 1;
      part(
        g,
        0.012,
        Math.min(0.35, h * 0.2),
        0.02,
        metal,
        x + side * (dw / 2 - 0.04),
        Math.min(1.0, h * 0.42),
        d / 2 + 0.01,
        0.005,
      );
    }
  },
  // Shelving unit: sides, a back, shelves every ~36 cm, filled by variant: books — rows of colorful books; styled — muted books
  // in groups, a lying stack, ceramic vases and a basket, with air between them; boxes — storage boxes (a garage, a utility
  // room); empty. In a style, its own frame and its own mix: a ladder leaning on the wall, a cube grid, a library bookcase, a
  // loft's steel and planks.
  shelf(g, p) {
    const style = SHELF_STYLES.get(p.v ?? '');
    if (style) {
      style(g, p);
      return;
    }
    const {w, d, h, color, v = 'books'} = p;
    const c = hexOf(color);
    const m = mat(c);
    const t = 0.018;
    part(g, t, h, d, m, -w / 2 + t / 2, 0, 0);
    part(g, t, h, d, m, w / 2 - t / 2, 0, 0);
    part(g, w, h, 0.006, mat(shade(c, 0.85)), 0, 0, -d / 2 + 0.003, 0.001);
    const n = Math.max(2, Math.round(h / 0.36));
    const rnd = shelfRandom(Math.round(w * 1000 + h * 100));
    const x0 = -w / 2 + t;
    const x1 = w / 2 - t;
    for (let i = 0; i <= n; i++) {
      const y = i === 0 ? 0.02 : i === n ? h - t : (i * (h - t)) / n;
      part(g, w - 2 * t, t, d - 0.008, m, 0, y, 0.004);
      if (i >= n) continue;
      const top = (h - t) / n - 0.04;
      if (v === 'books' || v === 'styled' || v === 'boxes')
        fillShelf(g, v, {x0, x1, y: y + t, top, depth: d, z: 0}, i, rnd);
    }
  },
  // Bed: a base, mattress, duvet, pillows and a headboard. Upholstered (the default): in a fabric color the whole bed is upholstered
  // in it, in a wood color the frame is wood and the headboard a neutral fabric. Wooden: a solid headboard in the frame color with
  // vertical joints and a capping rail. A custom color is fabric on the upholstered bed and wood on the wooden one.
  bed(g, p) {
    if (p.v === 'tufted' || p.v === 'channel') {
      grandBed(g, p);
      return;
    }
    const styled: Record<string, (g: THREE.Object3D, item: GenItem) => void> = {
      platform: platformBed,
      arched: archedBed,
      cane: caneBed,
      canopy: canopyBed,
    };
    if (p.v && Object.hasOwn(styled, p.v)) {
      styled[p.v](g, p);
      return;
    }
    const {w, d, h, color, color2, v} = p;
    const c = hexOf(color);
    const soft = SOFT_BED.has(color) || (isHex(color) && v !== 'wood');
    const frame = soft ? mat(c, 0.9) : mat(c);
    const fabric = soft ? mat(shade(c, 1.04), 0.92) : mat(0xd2cabb, 0.9);
    const linen = mat(0xf1eee8, 0.85);
    const leg = soft ? mat(0x3a2f26, 0.6) : mat(shade(c, 0.7));
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      part(g, 0.05, 0.08, 0.05, leg, sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06), 0.01);
    part(g, w, 0.24, d - 0.06, frame, 0, 0.08, 0.03, soft ? 0.03 : 0.012);
    part(g, w - 0.06, 0.2, d - 0.16, linen, 0, 0.32, 0.05, 0.05);
    madeBed(g, w, d, c, color2, p.style);
    if (v === 'wood') {
      const wood = soft ? mat(COLORS.oak[1], 0.55) : mat(c, 0.55);
      const seam = mat(shade(soft ? COLORS.oak[1] : c, 0.72), 0.6);
      const H = h - 0.08;
      const n = Math.max(3, Math.round(w / 0.32));
      part(g, w, H, 0.06, wood, 0, 0.08, -d / 2 + 0.03, 0.008);
      part(g, w + 0.02, 0.035, 0.08, wood, 0, 0.08 + H - 0.035, -d / 2 + 0.04, 0.006);
      for (let i = 1; i < n; i++)
        part(g, 0.006, H - 0.08, 0.004, seam, -w / 2 + (w * i) / n, 0.12, -d / 2 + 0.061, 0.001);
    } else {
      part(g, w, h - 0.08, 0.09, fabric, 0, 0.08, -d / 2 + 0.045, 0.03);
      if (soft)
        for (const sx of w > 1.2 ? [-1, 1] : [0])
          part(
            g,
            w > 1.2 ? w / 2 - 0.04 : w - 0.08,
            h - 0.32,
            0.03,
            mat(shade(c, 0.97), 0.95),
            sx * (w > 1.2 ? w / 4 : 0),
            0.3,
            -d / 2 + 0.1,
            0.015,
          );
    }
  },
  nightstand(g, p) {
    if (styledCase(g, p, area => drawerStack(area, 2, 1))) return;
    const {w, d, h, color} = p;
    const L = zOf(p) > 0 ? 0 : 0.06; // wall-hung — no legs
    const c = hexOf(color);
    const body = mat(shade(c, 0.85));
    const front = mat(c, 0.55);
    const metal = mat(0x3c3e42, 0.4);
    if (L)
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        part(g, 0.025, L, 0.025, metal, sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03), 0.005);
    part(g, w, h - L, d - 0.02, body, 0, L, -0.01, 0.006);
    const fh = (h - L - 0.012) / 2;
    for (let i = 0; i < 2; i++) {
      const y = L + 0.004 + i * (fh + 0.004);
      part(g, w - 0.008, fh, 0.016, front, 0, y, d / 2 - 0.008, 0.003);
      part(g, 0.08, 0.01, 0.012, metal, 0, y + fh * 0.6, d / 2 + 0.006, 0.004);
    }
  },
  // Kitchen: plinth recessed under the fronts, overhanging countertop; fronts in ~60 cm modules, bar handles.
  // The hob is no longer part of “Base cabinets” — it is a separate unit, like the sink and the dishwasher.
  // kitchen base and wall cabinets are wall-run items: their look is in RUN_LOOK below
  tv(g, {w, d, h, color}) {
    part(g, w, h, d, color === 'black' ? mat(0x1b1c1f, 0.35) : finish(color), 0, 0, 0, 0.006);
    part(g, w - 0.024, h - 0.024, 0.004, mat(0x07080b, 0.12), 0, 0.012, d / 2, 0.001);
    powerSpots(g, {screen: {x: 0, y: h / 2, z: d / 2 + 0.002, w: w - 0.024, h: h - 0.024}});
  },
  // Sink: a cutout in the countertop with a bowl beneath; from 80 cm — bowl on the left and a drainer on the right. The carcass is lower so the bowl is visible.
  kitchenSink(g, p) {
    if (p.v === 'two') {
      sinkTwo(g, p);
      return;
    }
    const {w, d, h} = p;
    const {P, T} = KB;
    const k = kitBase(g, p, {top: false, body: false});
    const body = mat(shade(k.c, 0.82));
    const top = TOP(p.top);
    const steel = mat(0xb4b8bc, 0.26);
    const bw = Math.min(w - 0.16, 0.5);
    const bd = Math.min(d - 0.2, 0.42);
    const bx = w >= 0.8 ? -w / 2 + 0.08 + bw / 2 : 0;
    const bz = 0.02;
    const dep = 0.18;
    part(g, w, h - T - P - dep - 0.02, d - 0.05, body, 0, P, -0.025, 0.003);
    for (const s of [-1, 1]) part(g, 0.018, h - T - P, d - 0.05, body, s * (w / 2 - 0.009), P, -0.025, 0.002);
    part(g, w, h - T - P, 0.018, body, 0, P, -d / 2 + 0.009, 0.002);
    const L = bx - bw / 2 + w / 2;
    const R = w / 2 - bx - bw / 2;
    const B = bz - bd / 2 + d / 2;
    const Fd = d / 2 - bz - bd / 2;
    part(g, L, T, d, top, -w / 2 + L / 2, h - T, 0, 0.004);
    part(g, R, T, d, top, w / 2 - R / 2, h - T, 0, 0.004);
    part(g, bw, T, B, top, bx, h - T, -d / 2 + B / 2, 0.002);
    part(g, bw, T, Fd, top, bx, h - T, d / 2 - Fd / 2, 0.002);
    part(g, bw, 0.008, bd, steel, bx, h - dep, bz, 0.002);
    for (const s of [-1, 1]) {
      part(g, 0.008, dep, bd, steel, bx + s * (bw / 2 - 0.004), h - dep, bz, 0.001);
      part(g, bw, dep, 0.008, steel, bx, h - dep, bz + s * (bd / 2 - 0.004), 0.001);
      part(g, 0.02, 0.004, bd + 0.04, steel, bx + s * (bw / 2 + 0.01), h, bz, 0.002);
      part(g, bw + 0.04, 0.004, 0.02, steel, bx, h, bz + s * (bd / 2 + 0.01), 0.002);
    }
    cyl(g, 0.022, 0.004, mat(0x2a2c30, 0.4), bx, h - dep + 0.008, bz);
    if (w >= 0.8) {
      const x0 = bx + bw / 2 + 0.03;
      const x1 = w / 2 - 0.05;
      part(g, x1 - x0, 0.004, bd, steel, (x0 + x1) / 2, h, bz, 0.002);
      for (let x = x0 + 0.03; x < x1 - 0.02; x += 0.035)
        part(g, 0.006, 0.003, bd - 0.08, mat(0x9a9ea3, 0.3), x, h + 0.004, bz, 0.001);
    }
    const ch = CHROME();
    const fz = -d / 2 + B / 2;
    cyl(g, 0.02, 0.03, ch, bx, h, fz);
    cyl(g, 0.013, 0.24, ch, bx, h + 0.03, fz);
    cyl(g, 0.012, 0.2, ch, bx, h + 0.26, fz + 0.1, {axis: 'z'});
    cyl(g, 0.012, 0.05, ch, bx, h + 0.21, fz + 0.19);
    part(g, 0.012, 0.012, 0.08, ch, bx + 0.03, h + 0.2, fz + 0.02, 0.004);
    row(g, k, -w / 2, w, P + 0.003, h - T - P - 0.006, 'top', Math.max(1, Math.round(w / 0.45)));
  },
  // Hob: glass with burners; drawers or an oven beneath it.
  kitchenHob(g, p) {
    const {w, d, h, v} = p;
    const k = kitBase(g, p);
    const hob = mat(0x121316, 0.14);
    const ring = mat(0x55585d, 0.35);
    if (v === 'oven') {
      const oh = 0.595;
      oven(g, w, k.y1 - 0.006 - oh, k.F);
      row(g, k, -w / 2, w, k.y0 + 0.003, k.y1 - k.y0 - oh - 0.012);
    } else {
      const H = k.y1 - k.y0 - 0.006;
      const hs = [0.25, 0.375, 0.375];
      let y = k.y0 + 0.003;
      for (const f of hs) {
        row(g, k, -w / 2, w, y, H * f - 0.004, 'top', 1);
        y += H * f;
      }
    }
    const pw = Math.min(0.58, w - 0.04);
    const pd = Math.min(0.52, d - 0.08);
    part(g, pw, 0.006, pd, hob, 0, h, -0.01, 0.003);
    for (const [x, z, r] of [
      [-0.13, -0.13, 0.09],
      [0.13, -0.13, 0.07],
      [-0.13, 0.11, 0.07],
      [0.13, 0.11, 0.09],
    ]) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(r * Math.min(1, pw / 0.58), 0.003, 6, 40), ring);
      t.rotation.x = Math.PI / 2;
      t.position.set((x * pw) / 0.58, h + 0.006, -0.01 + (z * pd) / 0.52);
      g.add(t);
    }
  },
  // Dishwasher: semi-integrated — a control panel is visible on top, a kitchen front below.
  dishwasher(g, p) {
    const {w, h} = p;
    const k = kitBase(g, p);
    const dark = mat(0x34373c, 0.32);
    const y = k.y1 - 0.08;
    part(g, w - 0.008, 0.077, 0.02, dark, 0, y, k.F - 0.01, 0.003);
    part(g, 0.07, 0.022, 0.004, mat(0x0b0c0e, 0.1), w / 2 - 0.12, y + 0.028, k.F, 0.002);
    powerSpots(g, {
      display: {x: w / 2 - 0.12, y: y + 0.039, z: k.F + 0.002, w: 0.07, h: 0.022},
      displayText: '2:10',
    });
    for (let i = 0; i < 4; i++)
      cyl(g, 0.008, 0.004, mat(0xb9bcc0, 0.3), -w / 2 + 0.08 + i * 0.045, y + 0.039, k.F + 0.002, {
        axis: 'z',
        seg: 12,
      });
    if (k.look) {
      // its front opens down, as a drawer's does: the pull across its top
      const front: CaseFront = {
        x: 0,
        y: k.y0 + 0.003,
        w: w - 0.008,
        h: y - k.y0 - 0.006,
        drawer: true,
        hinge: -1,
        pull: 'top',
      };
      kitchenFront(g, k, front, k.F - 0.009);
      return;
    }
    part(g, w - 0.008, y - k.y0 - 0.006, 0.018, k.front, 0, k.y0 + 0.003, k.F - 0.009, 0.003);
    part(g, Math.min(0.3, w * 0.5), 0.012, 0.018, k.metal, 0, y - 0.06, k.F + 0.009, 0.005);
  },
  // Corner cabinet: L-shaped — one arm along the back wall and one along the left (mirrored — the right), fronts facing into the corner.
  kitchenCorner(g, p) {
    const {w, d, h, color} = p;
    const c = hexOf(color);
    const look = caseLookOf(p.fronts);
    const {P, T} = KB;
    // the catalog gives this model its arms (foot)
    const {back: A, side: S} = lArms(p)!;
    const body = mat(shade(c, 0.82));
    const pl = mat(0x2c2d30, 0.7);
    const top = TOP(p.top);
    const front = mat(c, 0.5);
    const metal = METAL();
    const L = -w / 2;
    const B = -d / 2;
    const H = h - T - P;
    const gap = 0.004;
    part(g, w, P, A - 0.09, pl, 0, 0, B + (A - 0.09) / 2, 0.002);
    part(g, S - 0.09, P, d - A + 0.09, pl, L + (S - 0.09) / 2, 0, B + A - 0.09 + (d - A + 0.09) / 2, 0.002);
    part(g, w, H, A - 0.05, body, 0, P, B + (A - 0.05) / 2, 0.003);
    part(g, S - 0.05, H, d - A + 0.05, body, L + (S - 0.05) / 2, P, B + A - 0.05 + (d - A + 0.05) / 2, 0.003);
    part(g, w, T, A, top, 0, h - T, B + A / 2, 0.004);
    part(g, S, T, d - A, top, L + S / 2, h - T, B + A + (d - A) / 2, 0.004);
    const fb = B + A - 0.041;
    const lb = w / 2 - (L + S - 0.05);
    const n = Math.max(1, Math.round(lb / 0.6));
    const dw = (lb - gap * (n + 1)) / n;
    for (let i = 0; i < n; i++) {
      const x = L + S - 0.05 + gap + dw / 2 + i * (dw + gap);
      if (look) {
        const door: CaseFront = {
          x,
          y: P + 0.003,
          w: dw,
          h: H - 0.006,
          drawer: false,
          hinge: i % 2 ? 1 : -1,
          pull: 'top',
        };
        kitchenFront(g, {front, metal, look}, door, fb);
        continue;
      }
      part(g, dw, H - 0.006, 0.018, front, x, P + 0.003, fb, 0.003);
      part(g, Math.min(0.3, dw * 0.5), 0.012, 0.018, metal, x, h - T - 0.07, fb + 0.018, 0.005);
    }
    const fl = L + S - 0.041;
    const ls = d / 2 - (B + A - 0.05) - gap * 2;
    const zc = B + A - 0.05 + gap + ls / 2;
    if (look) {
      // the side arm's door faces +x: drawn in a frame turned a quarter, its x running along −z, hinged at the corner
      const side = new THREE.Group();
      side.rotation.y = Math.PI / 2;
      side.position.x = fl;
      g.add(side);
      const door: CaseFront = {
        x: -zc,
        y: P + 0.003,
        w: ls,
        h: H - 0.006,
        drawer: false,
        hinge: 1,
        pull: 'top',
      };
      kitchenFront(side, {front, metal, look}, door, 0);
      return;
    }
    part(g, 0.018, H - 0.006, ls, front, fl, P + 0.003, zc, 0.003);
    part(g, 0.018, 0.012, Math.min(0.3, ls * 0.5), metal, fl + 0.018, h - T - 0.07, zc, 0.005);
  },
  // Tall unit: a tall cabinet reaching up to the overhead storage; two doors or an oven at eye level.
  kitchenTall(g, {w, d, h, color, v, fronts}) {
    const c = hexOf(color);
    const look = caseLookOf(fronts);
    const {P} = KB;
    const F = d / 2 - 0.032;
    const body = mat(shade(c, 0.82));
    const front = mat(c, 0.5);
    const metal = METAL();
    part(g, w, P, d - 0.09, mat(0x2c2d30, 0.7), 0, 0, -0.045, 0.002);
    part(g, w, h - P, d - 0.05, body, 0, P, -0.025, 0.003);
    const door = (y0: number, y1: number, hy: number): void => {
      if (look) {
        // pulled where a hand meets it: a lower door near its top, an upper one near its bottom; handleless ones at a push
        const handleLow = hy < y0 + (y1 - y0) / 2;
        const pull = look === 'push' ? 'none' : handleLow ? 'bottom' : 'top';
        const doorFront: CaseFront = {
          x: 0,
          y: y0 + 0.003,
          w: w - 0.008,
          h: y1 - y0 - 0.006,
          drawer: false,
          hinge: -1,
          pull,
        };
        kitchenFront(g, {front, metal, look}, doorFront, F - 0.009);
        return;
      }
      part(g, w - 0.008, y1 - y0 - 0.006, 0.018, front, 0, y0 + 0.003, F - 0.009, 0.003);
      part(g, 0.012, Math.min(0.25, (y1 - y0) * 0.4), 0.018, metal, w / 2 - 0.05, hy, F + 0.009, 0.005);
    };
    if (v === 'oven') {
      const oy = Math.min(0.85, h - 0.9);
      door(P, oy - 0.003, oy - 0.3);
      oven(g, w, oy, F);
      door(oy + 0.598, h, oy + 0.62);
    } else {
      const m = P + (h - P) * 0.55;
      door(P, m, m - 0.3);
      door(m, h, m + 0.04);
    }
  },
  // Range hood: dome or slanted, the chimney goes up (height is to the top of the chimney).
  hood(g, {w, d, h, v, color = 'steel'}) {
    const st = finish(color);
    const cw = Math.min(0.28, w * 0.5);
    const cd = Math.min(0.24, d * 0.6);
    const cz = -d / 2 + cd / 2;
    // A recessed filter, continuous glass fascia and a fine metal edge shared by both canopies.
    const glass = mat(0x151c22, 0.17, 0.36);
    const rim = mat(0x858e96, 0.3, 0.58);
    const lip = 0.054;
    part(g, w, lip, d, st, 0, 0, 0, 0.009);
    part(g, w - 0.01, 0.039, 0.009, glass, 0, 0.008, d / 2 - 0.003, 0.004);
    part(g, w - 0.02, 0.003, 0.01, rim, 0, 0.006, d / 2 - 0.004, 0.001);
    part(g, w - 0.045, 0.004, d - 0.045, mat(0x262c31), 0, -0.004, 0, 0.001);
    for (let i = 0; i < 10; i++)
      part(g, w * 0.81, 0.002, d * 0.018, rim, 0, -0.006, d * (i * 0.052 - 0.32), 0.0008);
    const rise = v === 'slant' ? Math.min(0.45, h - lip - 0.05) : 0.15;
    if (v === 'slant') {
      const run = d - cd;
      const angle = Math.atan2(rise, run);
      box(g, frustum(w, rise, d, w, cd, cz), st, 0, lip, 0);
      const face = new THREE.Mesh(
        new RoundedBoxGeometry(w - 0.018, 0.008, Math.hypot(rise, run) - 0.02, 2, 0.003),
        glass,
      );
      face.rotation.x = angle;
      face.position.set(0, lip + rise / 2 + Math.cos(angle) * 0.005, cd / 2 + Math.sin(angle) * 0.005);
      g.add(face);
    } else {
      box(g, frustum(w - 0.012, rise, d - 0.012, cw + 0.026, cd + 0.016, cz + 0.008), st, 0, lip, 0);
    }
    const neck = rise + lip;
    part(g, cw, h - neck, cd, st, 0, neck, cz, 0.006);
    part(g, cw + 0.008, 0.012, cd + 0.004, glass, 0, neck, cz + 0.002, 0.002);
    const slotHeight = Math.min((h - neck) * 0.48, 0.085);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        part(
          g,
          0.002,
          slotHeight,
          0.007,
          glass,
          (side * cw) / 2,
          h - slotHeight - 0.018,
          cz + (i - 3) * 0.016,
          0.0006,
        );
      }
    }
    powerSpots(g, {
      lamps: [
        [-w * 0.34, -0.004, d * 0.33],
        [w * 0.34, -0.004, d * 0.33],
      ],
    });
  },
  // ---------- bathroom ----------
  // Toilet: the bowl is an ellipse sized to fit, floor-standing with a cistern or wall-hung on an installation frame box (height is the top of the cistern or box).
  toilet(g, {w, d, h, v, color = 'white'}) {
    const blk = color === 'black';
    const cer = ceramic(color);
    const seat = blk
      ? mat(0x323337, 0.35)
      : color === 'white'
        ? mat(0xfbfaf7, 0.3)
        : mat(shade(glaze(color), 1.05), 0.3);
    const ch = CHROME();
    const wall = v === 'wall';
    const back = wall ? 0.16 : 0.17;
    const z0 = -d / 2 + (wall ? back : back - 0.04);
    const bl = d / 2 - z0;
    const zc = (z0 + d / 2) / 2;
    const bw = Math.min(w, 0.4); // bowl no wider than 40 cm, the installation box spans the full width
    if (wall) {
      part(g, w, h, back, mat(0xdedbd5, 0.7), 0, 0, -d / 2 + back / 2, 0.004);
      part(
        g,
        Math.min(0.24, w * 0.65),
        0.15,
        0.01,
        ch,
        0,
        Math.max(0.45, Math.min(h - 0.2, 1)),
        -d / 2 + back + 0.005,
        0.004,
      );
      cyl(g, 0.5, 0.2, cer, 0, 0.18, zc, {rb: 0.3, sx: bw * 0.96, sz: bl});
    } else {
      cyl(g, 0.5, 0.2, cer, 0, 0, zc + 0.02, {sx: bw * 0.55, sz: bl * 0.6});
      cyl(g, 0.5, 0.2, cer, 0, 0.18, zc, {rb: 0.4, sx: bw * 0.96, sz: bl});
      part(g, w * 0.95, h - 0.39, back, cer, 0, 0.39, -d / 2 + back / 2, 0.03);
      part(g, bw * 0.6, 0.4, 0.12, cer, 0, 0, -d / 2 + 0.06, 0.02);
      cyl(g, 0.025, 0.008, ch, 0, h, -d / 2 + back / 2);
    }
    cyl(g, 0.5, 0.018, seat, 0, 0.38, zc + 0.005, {sx: bw * 0.98, sz: bl * 0.97});
    cyl(g, 0.5, 0.014, seat, 0, 0.398, zc, {sx: bw * 0.92, sz: bl * 0.9});
  },
  // Bathtub, built in: a rim of one piece over a front panel (a shadow line under the rim, a toe recess at the floor), the
  // bowl rounded into its floor with a backrest sloping from the head end, the drain and overflow at the foot, a deck mixer
  // with a hand shower on the foot end's wide rim.
  bath(g, {w, d, h, color}) {
    const cer = ceramic(color);
    const ch = CHROME();
    const top = h - TUB.deck;
    const panelWidth = w - 2 * TUB.overhang;
    const panelDepth = d - 2 * TUB.overhang;
    const panelHeight = top - TUB.toe;
    for (const side of [-1, 1]) {
      part(
        g,
        panelWidth,
        panelHeight,
        TUB.panel,
        cer,
        0,
        TUB.toe,
        side * (panelDepth / 2 - TUB.panel / 2),
        0.004,
      );
      part(
        g,
        TUB.panel,
        panelHeight,
        panelDepth - 2 * TUB.panel,
        cer,
        side * (panelWidth / 2 - TUB.panel / 2),
        TUB.toe,
        0,
        0.004,
      );
    }
    const toeInset = TUB.toeSetBack + TUB.overhang;
    part(g, w - 2 * toeInset, TUB.toe, d - 2 * toeInset, mat(shade(glaze(color), 0.5), 0.6), 0, 0, 0, 0.002);
    const rim: ShellRing = {
      a: (w - TUB.rimHead - TUB.rimFoot) / 2,
      b: d / 2 - TUB.rimSide,
      x: (TUB.rimHead - TUB.rimFoot) / 2,
      y: h - 0.002,
      square: 7,
    };
    box(g, holedSlab(w, d, TUB.deck, 0.02, [rim]), cer, 0, top, 0);
    const length = 2 * rim.a;
    const rings = bowlRings({
      rim: underLip(rim),
      floor: TUB.floor,
      head: Math.min(0.34, length * 0.22),
      foot: Math.min(0.08, length * 0.05),
      side: rim.b * 0.32,
      round: 3.2,
      backrest: true,
    });
    addShell(g, rings, cer);
    const bottom = rings[rings.length - 2];
    const footWall = (rim.x ?? 0) + rim.a;
    drain(g, (bottom.x ?? 0) + bottom.a - 0.1, TUB.floor, 0, 0.026);
    cyl(g, 0.028, 0.008, ch, footWall - 0.006, h - 0.11, 0, {axis: 'x', seg: 24});
    // the deck set on the foot end: spout in the middle, the mixer's lever behind it, the hand shower in its holder before it
    const x = w / 2 - TUB.rimFoot / 2;
    const across = Math.min(0.15, d / 2 - 0.1);
    cyl(g, 0.022, 0.025, ch, x, h, 0, {seg: 24});
    swanNeck(g, [x, h + 0.025, 0], [-1, 0], 0.17, 0.12, ch, 0.014);
    cyl(g, 0.02, 0.06, ch, x, h, -across, {seg: 20});
    part(g, 0.08, 0.012, 0.014, ch, x - 0.03, h + 0.055, -across, 0.005);
    cyl(g, 0.022, 0.035, ch, x, h, across, {seg: 20});
    cyl(g, 0.013, 0.15, ch, x, h + 0.035, across, {rb: 0.011, seg: 16});
    cyl(g, 0.028, 0.022, ch, x, h + 0.185, across, {rb: 0.016, seg: 24});
  },
  // Shower enclosure: a low stone tray with a slot drain, glass in front and on the right (walls at the back and left;
  // mirrored — on the right): chrome — frameless, a door on wall hinges with a bar handle, clamps at the corner; black (or any
  // painted metal) — framed panes with glazing bars; curved — a quarter-round front. A thermostatic set with a rain head on
  // the back wall.
  shower(g, {w, d, h, v, color = 'chrome'}) {
    const tray = mat(0xeceae5, 0.5);
    const ch = finish(color);
    const framed = color !== 'chrome';
    const T = SHOWER.tray;
    const gh = h - T - SHOWER.glassBelow;
    const steel = mat(0x9a9ea3, 0.3, 0.6);
    if (v === 'round') {
      const x0 = -w / 2 + 0.2 * w;
      const z0 = -d / 2 + 0.2 * d;
      const rx = 0.8 * w - 0.015;
      const rz = 0.8 * d - 0.015;
      const s = new THREE.Shape();
      s.moveTo(-w / 2, d / 2);
      s.lineTo(w / 2, d / 2);
      s.lineTo(w / 2, -z0);
      s.absellipse(x0, -z0, 0.8 * w, 0.8 * d, 0, -Math.PI / 2, true);
      s.lineTo(-w / 2, -d / 2);
      s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, {depth: T, bevelEnabled: false, curveSegments: 24});
      geo.rotateX(-Math.PI / 2);
      box(g, geo, tray, 0, 0, 0);
      const arc = (y: number, hh: number, m: THREE.Material): THREE.Mesh => {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, hh, 40, 1, true, 0, Math.PI / 2), m);
        c.scale.set(rx, 1, rz);
        c.position.set(x0, y + hh / 2, z0);
        g.add(c);
        return c;
      };
      glass(arc(T, gh, GLASS));
      arc(T + gh - 0.025, 0.025, ch);
      if (framed) arc(T, 0.02, ch);
      showerPane(g, [w / 2 - 0.015, z0], [w / 2 - 0.015, -d / 2 + 0.005], T, gh, ch, framed);
      showerPane(g, [-w / 2 + 0.005, d / 2 - 0.015], [x0, d / 2 - 0.015], T, gh, ch, framed);
      cyl(g, 0.02, 0.003, steel, x0 + rx * 0.35, T, z0 + rz * 0.35, {seg: 20});
    } else {
      part(g, w, T, d, tray, 0, 0, 0, 0.012);
      part(g, Math.min(0.6, w * 0.6), 0.003, 0.035, steel, 0, T, -d / 2 + 0.07, 0.001);
      const zf = d / 2 - 0.03;
      const xs = w / 2 - 0.03;
      const doorEnd = -w / 2 + Math.min(0.75, w * 0.55);
      showerPane(g, [-w / 2 + 0.01, zf], [doorEnd, zf], T, gh, ch, framed);
      showerPane(g, [doorEnd + 0.006, zf], [xs, zf], T, gh, ch, framed);
      showerPane(g, [xs, zf - 0.008], [xs, -d / 2 + 0.005], T, gh, ch, framed);
      if (!framed) {
        for (const y of [T + 0.25, T + gh - 0.32])
          part(g, 0.045, 0.07, 0.03, ch, -w / 2 + 0.03, y, zf, 0.006);
        for (const y of [T + 0.3, T + gh - 0.36]) part(g, 0.03, 0.05, 0.03, ch, xs, y, zf, 0.005);
        part(g, 0.02, gh, 0.024, ch, xs, T, -d / 2 + 0.012, 0.002);
      }
      // the door's bar handle by its free edge, standing off the glass on two posts
      const handleX = doorEnd - 0.07;
      cyl(g, 0.009, 0.34, ch, handleX, T + 0.82, zf + 0.04, {seg: 12});
      for (const y of [T + 0.88, T + 1.1])
        cyl(g, 0.006, 0.04, ch, handleX, y, zf + 0.02, {axis: 'z', seg: 10});
    }
    showerSet(g, -w * 0.05, -d / 2, h, ch, v === 'round');
  },
  // Front-loading washing machine: a panel with a drawer, display and program knob, a door.
  washer(g, p) {
    appliance(g, p, p.v === 'top' ? 'top' : 'washer');
  },
  dryer(g, p) {
    appliance(g, p, 'dryer');
  },
  // ---------- living room: upholstered furniture ----------
  loungeSofa(g, p) {
    if (p.v === 'chesterfield') {
      chesterfield(g, p);
      return;
    }
    if (p.v === 'scandi') {
      scandiSofa(g, p, false);
      return;
    }
    if (p.v === 'low') {
      lowSofa(g, p, false);
      return;
    }
    if (p.v === 'curved') {
      curvedSofa(g, p);
      return;
    }
    if (p.v === 'cloud') {
      cloudSofa(g, p, false);
      return;
    }
    if (p.v === 'channel') {
      channelSofa(g, p, false);
      return;
    }
    sofaBody(g, p);
  },
  loungeChair(g, p) {
    if (p.v === 'chesterfield') {
      chesterfield(g, p);
      return;
    }
    if (p.v === 'scandi') {
      scandiSofa(g, p, true);
      return;
    }
    if (p.v === 'low') {
      lowSofa(g, p, true);
      return;
    }
    if (p.v === 'barrel') {
      barrelChair(g, p);
      return;
    }
    if (p.v === 'cloud') {
      cloudSofa(g, p, true);
      return;
    }
    if (p.v === 'channel') {
      channelSofa(g, p, true);
      return;
    }
    if (p.v === 'wingback') {
      wingbackChair(g, p);
      return;
    }
    if (p.v === 'cane') {
      caneChair(g, p);
      return;
    }
    sofaBody(g, p, {pillows: false, A: Math.min(0.17, p.w * 0.19)});
  },
  // Shell lounge chair (mid-century): tufted leather cushions on bent walnut plywood shells, a seat, a lower back and a
  // headrest, the arms with leather pads, all on a black swivel star base; its footstool the same tray and cushion on a
  // four-star base. The color is the leather's; made at its own size and scaled to w × h × d.
  shellLounge(g, {w, d, h, color = 'black', v = 'chair'}) {
    const leather = mat(hexOf(color), 0.45);
    const tuft = mat(shade(hexOf(color), 0.7), 0.5);
    // the shells are walnut veneer: in real materials the photo-scanned one (D-143)
    const wood = realMaterials() ? surfaceMaterial('walnut', 0x5e3b25) : mat(0x5e3b25, 0.42);
    const base = mat(0x232427, 0.35, 0.5);
    const footstool = v === 'footstool';
    const own = footstool ? {w: 0.66, d: 0.55, h: 0.43} : {w: 0.84, d: 0.85, h: 0.84};
    const chair = new THREE.Group();
    chair.scale.set(w / own.w, h / own.h, d / own.d);
    g.add(chair);
    // a bent plywood shell: a thin crescent across its width, its sides `curl` higher, `length` long from z 0 to -length
    const shell = (into: THREE.Object3D, width: number, length: number, curl: number): void => {
      const outline = new THREE.Shape();
      const steps = 16;
      const thick = 0.014;
      for (let i = 0; i <= steps; i++) {
        const x = -width / 2 + (width * i) / steps;
        const y = curl * ((2 * x) / width) ** 2;
        if (i === 0) outline.moveTo(x, y);
        else outline.lineTo(x, y);
      }
      for (let i = steps; i >= 0; i--) {
        const x = -width / 2 + (width * i) / steps;
        outline.lineTo(x, curl * ((2 * x) / width) ** 2 + thick);
      }
      const geometry = new THREE.ExtrudeGeometry(outline, {
        depth: length,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.004,
        bevelSegments: 2,
      });
      geometry.translate(0, 0, -length);
      const mesh = new THREE.Mesh(geometry, wood);
      mesh.castShadow = mesh.receiveShadow = true;
      into.add(mesh);
    };
    // a tufted cushion over a shell: a soft block with buttons in rows, from z 0 to -length
    const cushion = (
      into: THREE.Object3D,
      width: number,
      length: number,
      thick: number,
      y: number,
      rows: number,
    ): void => {
      part(into, width, thick, length, leather, 0, y, -length / 2, Math.min(0.045, thick * 0.45));
      const button = new THREE.SphereGeometry(0.009, 8, 6);
      for (let row = 0; row < rows; row++)
        for (let k = -1; k <= 1; k++) {
          const b = new THREE.Mesh(button, tuft);
          b.scale.y = 0.5;
          b.position.set(k * width * 0.28, y + thick - 0.002, -length * ((row + 1) / (rows + 1)));
          into.add(b);
        }
    };
    // a star base of `arms` flat legs with glides, a column up to `top`
    const star = (arms: number, reach: number, top: number): void => {
      for (let i = 0; i < arms; i++) {
        const a = (i * Math.PI * 2) / arms + Math.PI / 2;
        const leg = part(chair, reach, 0.03, 0.045, base, 0, 0.02, 0, 0.01);
        leg.geometry.translate(reach / 2, 0, 0);
        leg.rotation.y = -a;
        cyl(chair, 0.018, 0.02, base, Math.cos(a) * reach * 0.94, 0, Math.sin(a) * reach * 0.94, {seg: 12});
      }
      cyl(chair, 0.055, 0.05, base, 0, 0.02, 0, {seg: 24});
      cyl(chair, 0.028, top - 0.07, base, 0, 0.07, 0, {seg: 16});
    };
    if (footstool) {
      star(4, 0.27, 0.27);
      const tray = new THREE.Group();
      tray.position.set(0, 0.27, 0.25);
      tray.rotation.x = 0.05;
      chair.add(tray);
      shell(tray, 0.6, 0.5, 0.03);
      cushion(tray, 0.56, 0.47, 0.12, 0.022, 1);
      return;
    }
    star(5, 0.36, 0.27);
    // the seat, its front raised a little
    const seat = new THREE.Group();
    seat.position.set(0, 0.27, 0.4);
    seat.rotation.x = 0.12;
    chair.add(seat);
    shell(seat, 0.66, 0.62, 0.035);
    cushion(seat, 0.6, 0.58, 0.11, 0.022, 2);
    // the lower back and the headrest, leaning back; the panels built along -z, so a turn about x stands them up and back
    const back = new THREE.Group();
    back.position.set(0, 0.29, -0.2);
    back.rotation.x = 1.15;
    chair.add(back);
    shell(back, 0.7, 0.38, 0.06);
    cushion(back, 0.62, 0.36, 0.1, 0.02, 2);
    const head = new THREE.Group();
    head.position.set(0, 0.29 + 0.385 * Math.sin(1.15), -0.2 - 0.385 * Math.cos(1.15));
    head.rotation.x = 1.25;
    chair.add(head);
    shell(head, 0.62, 0.22, 0.05);
    cushion(head, 0.56, 0.2, 0.09, 0.02, 1);
    // the arms: walnut boards with leather pads, held to the back by black brackets
    for (const side of [-1, 1]) {
      const x = side * 0.37;
      const arm = new THREE.Group();
      arm.position.set(x, 0.5, 0.33);
      arm.rotation.x = 0.1;
      chair.add(arm);
      part(arm, 0.09, 0.016, 0.5, wood, 0, 0, -0.25, 0.004);
      part(arm, 0.075, 0.035, 0.44, leather, 0, 0.014, -0.24, 0.015);
      part(chair, 0.03, 0.2, 0.05, base, side * 0.35, 0.32, -0.1, 0.008);
    }
  },
  // Corner sofa with a chaise: the main part along the back (depth foot.back), chaise on the left (width foot.side; mirrored — on the right).
  sofaCorner(g, p) {
    if (p.v === 'scandi') {
      scandiSofa(g, p, false, sectionalShape(p));
      return;
    }
    if (p.v === 'low') {
      lowSofa(g, p, false, sectionalShape(p));
      return;
    }
    if (p.v === 'cloud') {
      cloudSofa(g, p, false, sectionalShape(p));
      return;
    }
    const {w, d, h, color} = p;
    const M = softMats(color);
    const {leg, base, back} = SOFA;
    // the catalog gives this model its arms (foot)
    const {back: B, side: S} = lArms(p)!;
    const A = Math.min(0.2, w * 0.075);
    const AH = Math.min(0.64, h - 0.08);
    const L = -w / 2;
    const Z = -d / 2;
    const k = 0.07;
    sofaLegs(g, M, [
      [L + k, Z + k],
      [w / 2 - k, Z + k],
      [w / 2 - k, Z + B - k],
      [L + S - k, Z + B + k],
      [L + S - k, d / 2 - k],
      [L + k, d / 2 - k],
      [0, Z + k],
      [0, Z + B - k],
    ]);
    part(g, w, base, B, M.frame, 0, leg, Z + B / 2, 0.03);
    part(g, S, base, d - B, M.frame, L + S / 2, leg, Z + B + (d - B) / 2, 0.03);
    part(g, A, AH - leg, B, M.fab, w / 2 - A / 2, leg, Z + B / 2, 0.075);
    part(g, A, AH - leg, d, M.fab, L + A / 2, leg, 0, 0.075);
    part(g, w - 2 * A, h - leg - 0.04, back, M.frame, 0, leg, Z + back / 2, 0.06);
    seatRow(g, M, L + S, w / 2 - A, Z + back, Z + B);
    sewn(
      g,
      'cushion',
      S - A - 0.012,
      SOFA.seat,
      d - back - 0.008,
      M.cush,
      L + A + (S - A) / 2,
      leg + base,
      (Z + back + d / 2) / 2,
      {seed: 3},
    );
    backRow(g, M, L + A, w / 2 - A, Z + back, h);
    pillow(g, M.pil, L + A + 0.27, Z + back + 0.27, 0.25);
    pillow(g, M.pil2, w / 2 - A - 0.27, Z + back + 0.27, -0.2);
  },
  // Sofa bed (pull-out): folded — a sofa; unfolded — the seat slides forward and the back lies down: a flat sleeping place with bedding.
  sofaBed(g, p) {
    const {w, d, h, color} = p;
    // its variants give how far it unfolds, metres
    const ext = extOf(p) as number;
    if (styledSofaBed(g, p, ext)) return;
    if (!ext) {
      sofaBody(g, p, {A: Math.min(0.18, w * 0.085)});
      return;
    }
    const M = softMats(color);
    const {leg, base, back} = SOFA;
    const A = Math.min(0.18, w * 0.085);
    const AH = Math.min(0.62, h - 0.1);
    const df = d - ext;
    const Z = -d / 2;
    const k = 0.07;
    const iw = w - 2 * A;
    sofaLegs(g, M, [
      [-w / 2 + k, Z + k],
      [w / 2 - k, Z + k],
      [-w / 2 + k, Z + df - k],
      [w / 2 - k, Z + df - k],
      [-iw / 2 + k, d / 2 - k],
      [iw / 2 - k, d / 2 - k],
    ]);
    part(g, w, base, df, M.frame, 0, leg, Z + df / 2, 0.03);
    part(g, iw - 0.01, base, ext, M.frame, 0, leg, Z + df + ext / 2, 0.03);
    for (const s of [-1, 1]) part(g, A, AH - leg, df, M.fab, s * (w / 2 - A / 2), leg, Z + df / 2, 0.075);
    part(g, iw, seatTop + 0.3 - leg, back, M.frame, 0, leg, Z + back / 2, 0.06);
    // the mattress made up from the back to the front over the base pulled out
    const seat = {width: iw, bottom: leg + base, back: Z + back};
    madeSofaBed(g, seat, d / 2, w, hexOf(color, COLORS.grey[1] as number));
  },
  // ---------- bathroom, continued ----------
  // Washbasin: a rectangular bowl with a faucet ledge; wall-mounted with a trap, or on a pedestal.
  basin(g, {w, d, h, v, color}) {
    const cer = ceramic(color);
    const ch = CHROME();
    const T = 0.15;
    const y = h - T;
    const t = 0.028;
    const bk = 0.09;
    const zc = (-d / 2 + bk + d / 2 - t) / 2;
    const iz = d - bk - t;
    part(g, w, 0.04, d, cer, 0, y, 0, 0.014);
    part(g, w, T, bk, cer, 0, y, -d / 2 + bk / 2, 0.02);
    part(g, w, T, t, cer, 0, y, d / 2 - t / 2, 0.014);
    for (const s of [-1, 1]) part(g, t, T, iz + 0.004, cer, s * (w / 2 - t / 2), y, zc, 0.014);
    part(g, w - 2 * t, 0.004, iz, inside(color, 0xeeede8, 0.14), 0, y + 0.04, zc, 0.001);
    cyl(g, 0.017, 0.003, ch, 0, y + 0.044, zc + 0.03, {seg: 20});
    const fz = -d / 2 + bk / 2;
    cyl(g, 0.022, 0.025, ch, 0, h, fz);
    cyl(g, 0.014, 0.13, ch, 0, h + 0.025, fz);
    cyl(g, 0.012, 0.11, ch, 0, h + 0.15, fz + 0.05, {axis: 'z'});
    cyl(g, 0.01, 0.03, ch, 0, h + 0.125, fz + 0.1);
    part(g, 0.012, 0.012, 0.07, ch, 0, h + 0.16, fz - 0.04, 0.004);
    if (v === 'pedestal') box(g, frustum(0.19, y, 0.16, 0.15, 0.12, -0.02), cer, 0, 0, -d / 2 + 0.13);
    else {
      cyl(g, 0.012, 0.07, ch, 0, y - 0.07, zc + 0.03);
      cyl(g, 0.032, 0.13, ch, 0, y - 0.2, zc + 0.03, {rb: 0.03});
      cyl(g, 0.012, zc + 0.03 + d / 2, ch, 0, y - 0.11, (zc + 0.03 - d / 2) / 2, {axis: 'z'});
    }
  },
  // Mirror cabinet: carcass, mirrored doors (one, two or three across the width), lighting underneath.
  mirrorCabinet(g, {w, d, h, color}) {
    const c = hexOf(color);
    const body = mat(shade(c, 0.9));
    const n = w < 0.7 ? 1 : w < 1.05 ? 2 : 3;
    const gap = 0.004;
    const dw = (w - gap * (n + 1)) / n;
    part(g, w, h, d - 0.02, body, 0, 0, -0.01, 0.004);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + gap + dw / 2 + i * (dw + gap);
      part(g, dw, h - 0.008, 0.018, mat(c, 0.5), x, 0.004, d / 2 - 0.009, 0.003);
      mirrorPane(g, dw - 0.024, h - 0.032, x, 0.016, d / 2 + 0.001);
    }
    part(g, w - 0.06, 0.006, 0.02, glow(0xfff2dc), 0, -0.004, d / 2 - 0.05, 0.002);
  },
  // The wall fixings double as end caps on a single bent pipe.
  towelRail(g, {w, d, h, v, color}) {
    const metal = color === 'chrome' ? mat(0xcbd1d7, 0.26, 0.78) : finish(color);
    const z = d / 2 - RAIL_INSET;
    function bracket(x: number, y: number): void {
      cyl(g, 0.011, d - RAIL_INSET, metal, x, y, -RAIL_INSET / 2, {axis: 'z', seg: 12});
      cyl(g, 0.025, 0.009, metal, x, y, -d / 2 + 0.0045, {axis: 'z', seg: 16});
    }
    if (v === 'snake') {
      const {geometry, start, end} = railSurface(w, h, d, true, 'pipe');
      box(g, geometry, metal, 0, 0, 0);
      for (const point of [start, end]) {
        bracket(point.x, point.y);
        cyl(g, 0.018, 0.032, metal, point.x, point.y, z, {axis: 'x', seg: 16});
      }
    } else {
      const half = w / 2 - RAIL_INSET;
      for (const side of [-1, 1]) {
        const x = side * half;
        cyl(g, RAIL_RADIUS, h, metal, x, 0, z, {seg: 16});
        bracket(x, 0.05);
        bracket(x, h - 0.05);
      }
      for (const y of ladderBars(h)) cyl(g, 0.011, 2 * half, metal, 0, y, z, {axis: 'x', seg: 12});
    }
  },
  // ---------- climate ----------
  // Radiator: sectional (fins) or panel (smooth front, grille on top); pipes to the floor and a thermostatic head on the right.
  radiator(g, p) {
    const {w, d, h, v, color = 'white'} = p;
    const c = hexOf(color);
    const m = mat(c, 0.38);
    const grille = mat(0x67666a, 0.6);
    const ch = CHROME();
    const lift = zOf(p);
    // A rolled front edge carries the light guide. On the column model it belongs to the header.
    const radius = HEATER_RADIUS;
    if (v === 'panel') {
      part(g, w, h, d, m, 0, 0, 0, radius);
    } else {
      const header = HEATER_HEADER;
      const n = Math.max(2, Math.round(w / 0.08));
      const sw = w / n;
      part(g, w, header, d, m, 0, h - header, 0, radius);
      for (let i = 0; i < n; i++)
        part(g, sw - 0.009, h - header + 0.008, d - 0.012, m, -w / 2 + sw * (i + 0.5), 0, 0, 0.016);
      for (const y of [0.035, h - header - 0.025])
        cyl(g, 0.016, w - 0.02, grille, 0, y, -0.005, {axis: 'x', seg: 12});
    }
    // Slim longitudinal vents follow the rolled edge.
    const rows = Math.min(5, Math.max(1, Math.round((d - 2 * radius) / 0.021)));
    const pitch = (d - 2 * radius) / rows;
    const ventWidth = Math.min(0.0075, pitch * 0.47);
    const slot = roundedRectOutline(w - 0.072, ventWidth, ventWidth / 2, 0);
    for (let i = 0; i < rows; i++)
      box(
        g,
        new THREE.ShapeGeometry(slot, 3).rotateX(-Math.PI / 2),
        grille,
        0,
        h + 0.0006,
        (i + 0.5 - rows / 2) * pitch + ventWidth / 2,
      );
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.05);
      const z = -d / 2 + 0.025;
      cyl(g, 0.011, lift + 0.02, ch, x, -lift, z, {seg: 12});
      if (lift > 0.045) {
        cyl(g, 0.017, 0.026, ch, x, -0.023, z, {seg: 16});
        cyl(g, 0.023, 0.006, ch, x, -lift, z, {seg: 20});
      }
    }
    if (p.power) return;
    cyl(g, 0.016, 0.05, ch, w / 2 - 0.05, -0.03, -d / 2 + 0.025, {axis: 'z', seg: 16});
    cyl(g, 0.026, 0.06, mat(0xf3f3f1, 0.4), w / 2 - 0.05, -0.03, -d / 2 + 0.08, {axis: 'z'});
  },
  // Wall-mounted air conditioner: rounded body, front panel, a louvered slot at the bottom, indicator, grille on top.
  aircon(g, {w, d, h, color}) {
    const wh = enamel(color, 0xf5f5f3);
    const dk = mat(0x2b2e32, 0.55);
    part(g, w, h, d, wh, 0, 0, 0, 0.04);
    part(g, w - 0.012, h * 0.6, 0.006, mat(panel(color, 0xfbfbf9), 0.22), 0, h * 0.37, d / 2 + 0.001, 0.005);
    part(g, w - 0.1, 0.03, d * 0.5, dk, 0, -0.001, d * 0.16, 0.008);
    const fl = part(g, w - 0.11, 0.006, 0.075, wh, 0, 0.012, d / 2 - 0.03, 0.002);
    fl.rotation.x = 0.45;
    part(g, 0.045, 0.01, 0.003, glow(0x7fd9ff), w / 2 - 0.11, h * 0.3, d / 2 + 0.004, 0.002);
    part(g, 0.012, 0.01, 0.003, glow(0x9cf0b0), w / 2 - 0.17, h * 0.3, d / 2 + 0.004, 0.002);
    for (let i = 0; i < 5; i++)
      part(g, w - 0.1, 0.003, 0.012, mat(0xd9dad7, 0.5), 0, h - 0.002, -d / 2 + 0.035 + i * 0.03, 0.001);
  },
  // ---------- windows ----------
  // Curtains: a rod, full-width sheer and two drapes — closed (meeting in the middle) or open (gathered at the edges). Height is to the rod.
  // open (0…1) — for curtains from HA (D-048): how far open; the drapes gather toward the edges and the folds get deeper.
  curtains(g, {w, d, h, v, color = 'linen', open, tex}) {
    const c = hexOf(color);
    const cloth = curtainCloth(c, tex);
    const tulle = new THREE.MeshStandardMaterial({
      color: 0xfbfaf6,
      roughness: 0.9,
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    tulle.userData.sheer = true;
    const rod = mat(0x3b3c3f, 0.35, 0.5);
    const yr = h - 0.035;
    const zr = d / 2 - 0.03;
    const zc = zr - 0.035;
    const zt = -d / 2 + 0.03;
    const drop = h - 0.07;
    cyl(g, 0.011, w, rod, 0, yr, zr, {axis: 'x', seg: 16});
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), rod);
      b.position.set(s * (w / 2 - 0.02), yr, zr);
      g.add(b);
      cyl(g, 0.007, zr + d / 2, rod, s * (w / 2 - 0.12), yr, (zr - d / 2) / 2, {axis: 'z', seg: 10});
    }
    drape(
      g,
      tulle,
      -w / 2 + 0.03,
      w / 2 - 0.03,
      0.015,
      drop - 0.01,
      zt,
      Math.max(6, Math.round(w / 0.08)),
      0.01,
      false,
    );
    // the drapes are built once and gather or spread in place as the motor runs (D-122, g.userData.setOpen)
    const bw = Math.max(0.2, Math.min(0.45, w * 0.15));
    const widest = w / 2 - 0.014;
    const moving = movingGroup(g);
    const maxFolds = Math.max(4, widest / 0.12);
    const left = movingDrape(moving, cloth, 0.01, drop, zc, maxFolds, -1);
    const right = movingDrape(moving, cloth, 0.01, drop, zc, maxFolds, 1);
    const setOpen = (opened?: number): void => {
      const k = opened != null ? 1 - clamp01(opened) : v === 'closed' ? 1 : 0; // k — how closed they are
      const pw = bw + (widest - bw) * k;
      const folds = Math.max(4, 4 + (pw / 0.12 - 4) * k);
      const amp = 0.052 - 0.02 * k;
      // drawn back, a drape's hem falls a quarter wider than its gathered top; closed, it hangs straight
      const flare = CURTAIN_OPEN_FLARE * (1 - k);
      left(-w / 2 + 0.01, -w / 2 + 0.01 + pw, folds, amp, flare);
      right(w / 2 - 0.01 - pw, w / 2 - 0.01, folds, amp, flare);
    };
    setOpen(open);
    g.userData.setOpen = setOpen;
  },
  // ---------- tables, chairs, floor lamp (instead of Kenney models: any size and color) ----------
  // Coffee table: tabletop, lower shelf, tapered legs; round — an oval sized to fit, on three legs.
  tableCoffee(g, p) {
    if (styledCoffeeTable(g, p)) return;
    const {w, d, h, color, v} = p;
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const lg = mat(shade(c, 0.78), 0.55);
    const T = 0.03;
    if (v === 'round') {
      cyl(g, 0.5, T, m, 0, h - T, 0, {sx: w, sz: d, seg: 48});
      cyl(g, 0.5, 0.018, m, 0, 0.12, 0, {sx: w * 0.78, sz: d * 0.78, seg: 40});
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + Math.PI / 2;
        const x = Math.cos(a) * w * 0.36;
        const z = Math.sin(a) * d * 0.36;
        cyl(g, 0.018, h - T, lg, x, 0, z, {rb: 0.013, seg: 12});
      }
    } else {
      part(g, w, T, d, m, 0, h - T, 0, 0.01);
      part(g, w - 0.12, 0.018, d - 0.1, m, 0, 0.12, 0, 0.004);
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        cyl(g, 0.019, h - T, lg, sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06), {rb: 0.013, seg: 12});
    }
  },
  // Round (oval) dining table on a central pedestal with a cross base; the newer styles: dining tables, more styles.
  tableRound(g, p) {
    if (styledRoundTable(g, p)) return;
    const {w, d, h, color} = p;
    if (p.v === 'drum') {
      const stone = stoneOf(p, 'travertine');
      const radius = Math.min(0.24, Math.min(w, d) * 0.22);
      fluted(g, stone, radius, h - 0.035, 0, 0, 0);
      cyl(g, 0.5, 0.035, stone, 0, h - 0.035, 0, {sx: w, sz: d, seg: 64});
      return;
    }
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const lg = mat(shade(c, 0.8), 0.55);
    const T = 0.035;
    cyl(g, 0.5, T, m, 0, h - T, 0, {sx: w, sz: d, seg: 56});
    cyl(g, 0.5, 0.05, mat(shade(c, 0.85), 0.6), 0, h - T - 0.05, 0, {sx: w * 0.86, sz: d * 0.86, seg: 48});
    cyl(g, 0.05, h - T - 0.05, lg, 0, 0, 0, {rb: 0.065, seg: 20});
    for (let i = 0; i < 2; i++) {
      const q = part(g, Math.min(0.62, w * 0.55), 0.05, 0.07, lg, 0, 0, 0, 0.012);
      q.rotation.y = (i * Math.PI) / 2 + Math.PI / 4;
    }
  },
  // Dining chair: tapered legs, a seat with a soft cushion, a back on two posts with a curved rail.
  chairCushion(g, p) {
    if (styledChair(g, p)) return;
    const {w, d, h, color} = p;
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const cu = mat(0xd7cfc1, 0.95);
    const S = 0.45;
    const T = 0.025;
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      cyl(g, 0.016, S - T, m, sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03), {rb: 0.012, seg: 12});
    part(g, w, T, d, m, 0, S - T, 0, 0.008);
    part(g, w - 0.04, 0.035, d - 0.06, cu, 0, S, 0.01, 0.015);
    for (const sx of [-1, 1]) {
      const q = part(g, 0.022, h - S, 0.022, m, sx * (w / 2 - 0.03), S, -d / 2 + 0.03, 0.006);
      q.rotation.x = -0.08;
    }
    const z = -d / 2 + 0.03 - Math.sin(0.08) * (h - S) * 0.5;
    for (const [y, hh] of [
      [h - 0.12, 0.1],
      [S + 0.2, 0.035],
    ]) {
      const q = part(g, w - 0.05, hh, 0.02, m, 0, y, z + Math.sin(0.08) * (y - S), 0.007);
      q.rotation.x = -0.08;
    }
  },
  // Desk: tabletop, metal U-shaped supports, modesty panel, a drawer pedestal on the right from 1 m.
  desk(g, p) {
    const style = DESK_STYLES.get(p.v ?? '');
    if (style) {
      style(g, p);
      return;
    }
    const {w, d, h, color} = p;
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const mt = mat(0x2d2f33, 0.45, 0.4);
    const T = 0.03;
    part(g, w, T, d, m, 0, h - T, 0, 0.006);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.05);
      part(g, 0.04, h - T, 0.04, mt, x, 0, -d / 2 + 0.06, 0.004);
      part(g, 0.04, h - T, 0.04, mt, x, 0, d / 2 - 0.06, 0.004);
      part(g, 0.04, 0.04, d - 0.08, mt, x, 0, 0, 0.004);
      part(g, 0.03, 0.03, d - 0.08, mt, x, h - T - 0.03, 0, 0.004);
    }
    part(g, w - 0.14, 0.3, 0.016, mat(shade(c, 0.9), 0.6), 0, h - T - 0.3, -d / 2 + 0.06, 0.003);
    if (w >= 1) {
      const dw = 0.4;
      const x = w / 2 - 0.1 - dw / 2;
      const hh = 0.36;
      part(g, dw, hh, d - 0.1, mat(shade(c, 0.92), 0.6), x, h - T - hh, 0, 0.004);
      for (let i = 0; i < 2; i++) {
        const y = h - T - hh + 0.006 + (i * hh) / 2;
        part(g, dw - 0.01, hh / 2 - 0.01, 0.016, m, x, y, d / 2 - 0.05 + 0.008, 0.003);
        part(g, 0.12, 0.01, 0.012, mt, x, y + hh / 4, d / 2 - 0.05 + 0.02, 0.004);
      }
    }
  },
  // Office chair: the task chair with a mesh back, or one in a style (OFFICE_CHAIRS).
  chairDesk(g, p) {
    const style = OFFICE_CHAIRS.get(p.v ?? '') ?? meshChair;
    style(g, p);
  },
  // Floor lamp: heavy base, thin stand, a cone-shaped fabric shade (the color is the shade's).
  lampRoundFloor(g, {w, d, h, color}) {
    const sh = new THREE.MeshStandardMaterial({color: hexOf(color), roughness: 0.95, side: THREE.DoubleSide});
    const mt = mat(0x2b2c2f, 0.4, 0.5);
    const r = Math.min(w, d) / 2;
    const sH = Math.min(0.36, h * 0.24);
    cyl(g, r * 0.62, 0.025, mt, 0, 0, 0, {rb: r * 0.66, seg: 32});
    cyl(g, 0.011, h - sH * 0.6, mt, 0, 0.025, 0, {seg: 12});
    const s = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r, sH, 40, 1, true), sh);
    s.position.set(0, h - sH / 2, 0);
    s.castShadow = true;
    g.add(s);
    cyl(g, 0.03, 0.06, mat(0xf4efe4, 0.6), 0, h - sH * 0.75, 0, {seg: 16});
  },
  // Potted plant: monstera, fiddle-leaf fig, palm, snake plant, hydrangea, olive tree, peace lily, spider plant (PLANT above) in its
  // own pot or one of the pot styles (item.style); w×d is the canopy width, the pot is sized from it, the colour is the pot's
  pottedPlant(g, {w, d, h, color = 'white', v = 'monstera', style, tex}) {
    (PLANT[v] || PLANT.monstera)(g, {
      D: Math.min(w, d),
      h,
      colour: color,
      style,
      tex,
      rnd: seeded(Math.round(w * 1000) * 31 + Math.round(h * 1000)),
    });
  },
  // Floor vase: a solid of revolution with a neck; dried flowers, eucalyptus, a bouquet of fresh flowers or empty (then the
  // whole height is the vase)
  floorVase(g, {w, d, h, color = 'sand', v = 'pampas'}) {
    const D = Math.min(w, d);
    const share = v === 'eucalyptus' ? 0.36 : v === 'bouquet' ? 0.3 : 0.45;
    const R = Math.min(0.17, D * share);
    const hv = v === 'empty' ? h : v === 'bouquet' ? Math.min(0.45, h * 0.42) : Math.min(0.65, h * 0.5);
    vessel(
      g,
      [
        [0, 0],
        [R * 0.55, 0],
        [R * 0.62, 0.01],
        [R, hv * 0.36],
        [R * 0.9, hv * 0.62],
        [R * 0.42, hv * 0.86],
        [R * 0.37, hv * 0.93],
        [R * 0.47, hv],
        [R * 0.4, hv],
        [R * 0.31, hv * 0.93],
        [0, hv * 0.88],
      ],
      leafMat(hexOf(color), 0.5),
    );
    (VASE[v] || VASE.empty)(g, {
      h,
      y0: hv,
      R,
      D,
      rnd: seeded(Math.round(w * 1000) * 17 + Math.round(h * 1000)),
    });
  },
  // Tabletop decor: stands on furniture at its own height (f.z). Books — a stack of 3–4 lying books (covers, a spine, cream pages) with
  // a small ceramic vase on top; vase — a bud vase with eucalyptus; candles — three pillar candles on a tray; bowl — a bowl of fruit.
  // The color is the ceramic (books, vase, bowl) or the tray.
  decor(g, {w, d, h, color = 'white', v = 'books'}) {
    const c = hexOf(color);
    if (['tea', 'dinner', 'bread', 'spices', 'herbs', 'tools'].includes(v)) {
      const set = new THREE.Group();
      set.scale.set(w, h, d);
      g.add(set);
      const ceramic = mat(c, 0.27);
      const wood = mat(0xaa7043, 0.74);
      const ivory = mat(0xede4ce);
      if (v === 'dinner') {
        cyl(set, 0.49, 0.04, ceramic, 0, 0, 0, {sx: 0.73});
        cyl(set, 0.38, 0.025, ivory, 0, 0.04, 0, {sx: 0.73});
        part(set, 0.2, 0.09, 0.56, ceramic, 0, 0.07, 0);
        for (const side of [-1, 1]) part(set, 0.033, 0.046, 0.67, METAL(), side * 0.422, 0, 0);
        cyl(set, 0.075, 0.75, transp(0xa3d2da, 0.42, 0.1), 0.38, 0, -0.4, {sz: 1.26});
      } else if (v === 'tea') {
        part(set, 1, 0.09, 1, wood, 0, 0, 0, 0.04);
        for (const x of [-0.214, 0.214]) {
          cyl(set, 0.186, 0.04, ivory, x, 0.09, 0, {sz: 1.5});
          cyl(set, 0.122, 0.67, ceramic, x, 0.13, 0, {rb: 0.089, sz: 1.5});
          cyl(set, 0.107, 0.01, mat(0x683925), x, 0.8, 0, {sz: 1.5});
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.083, 0.018, 6, 16), ceramic);
          ring.scale.y = 2.5;
          ring.position.set(x + 0.126, 0.5, 0);
          set.add(ring);
        }
      } else if (v === 'bread') {
        part(set, 1, 0.14, 1, wood, 0, 0, 0, 0.06);
        for (let i = 0; i < 5; i++)
          part(
            set,
            0.097,
            0.68,
            0.62,
            mat(i % 2 ? 0xd99c5c : 0xc08647),
            -0.35 + i * 0.11,
            0.14,
            -0.05,
            0.045,
          );
        part(set, 0.055, 0.21, 0.78, ceramic, 0.32, 0.14, 0);
        part(set, 0.035, 0.18, 0.4, METAL(), 0.32, 0.15, -0.17);
      } else if (v === 'tools') {
        cyl(set, 0.46, 0.49, ceramic, 0, 0, 0);
        for (let i = -1; i <= 1; i++) {
          rod(set, [0, 0.26, 0], [i * 0.29, 0.85, 0], 0.035, wood);
          cyl(set, 0.14, 0.07, wood, i * 0.29, 0.85, 0, {axis: 'z', sz: 0.72});
        }
      } else
        for (let i = -1; i <= 1; i++) {
          const x = i * 0.326;
          if (v === 'spices') {
            cyl(set, 0.14, 0.79, [mat(0x8c3c25), ceramic, mat(0xaa762c)][i + 1], x, 0, 0, {sz: 2.7});
            cyl(set, 0.144, 0.13, wood, x, 0.79, 0, {sz: 2.7});
            part(set, 0.135, 0.25, 0.01, ivory, x, 0.31, 0.375);
          } else {
            cyl(set, 0.153, 0.4, ceramic, x, 0, 0, {rb: 0.114, sz: 2.5});
            for (let j = 0; j < 9; j++) {
              const leaf = new THREE.Mesh(
                new THREE.SphereGeometry(1, 8, 5),
                mat(j % 2 ? 0x587538 : 0x84954a),
              );
              leaf.scale.set(0.058, 0.23, 0.096);
              leaf.rotation.z = Math.sin(j * 4) * 0.44;
              leaf.position.set(x + 0.068 * Math.cos(j * 4), 0.54 + 0.02 * j, 0.21 * Math.sin(j * 4));
              set.add(leaf);
            }
          }
        }
      return;
    }
    const cer = mat(c, color === 'terracotta' || color === 'sand' ? 0.7 : 0.35);
    const rnd = seeded(Math.round(w * 1000) * 13 + Math.round(d * 1000) * 7 + Math.round(h * 1000));
    const small = (R: number, H: number, y: number, x = 0, z = 0): void => {
      const m = vessel(
        g,
        [
          [0, 0],
          [R * 0.55, 0],
          [R * 0.6, 0.004],
          [R, H * 0.42],
          [R * 0.88, H * 0.7],
          [R * 0.36, H * 0.9],
          [R * 0.42, H],
          [R * 0.34, H],
          [0, H * 0.92],
        ],
        cer,
      );
      m.position.set(x, y, z);
    };
    if (v === 'books') {
      const BK = [0x3e4b60, 0xd9d1c3, 0xa8644b, 0x737c5c, 0x27282b, 0xe9e2d4, 0xb59a72, 0x6f8fa8];
      const pg = mat(0xf1ebdc, 0.85);
      const n = 3 + Math.floor(rnd() * 2);
      const bh = Math.min(0.045, (h * 0.55) / n);
      let y = 0;
      for (let i = 0; i < n; i++) {
        const bw = w * (0.8 + 0.18 * rnd());
        const bd = d * (0.74 + 0.24 * rnd());
        const t = bh * (0.7 + 0.5 * rnd());
        const cv = mat(BK[Math.floor(rnd() * BK.length)], 0.72);
        const b = new THREE.Group();
        part(b, bw, 0.003, bd, cv, 0, 0, 0, 0.001);
        part(b, bw, 0.003, bd, cv, 0, t - 0.003, 0, 0.001);
        part(b, 0.004, t, bd, cv, -bw / 2 + 0.002, 0, 0, 0.001);
        part(b, bw - 0.01, t - 0.006, bd - 0.008, pg, 0.003, 0.003, 0, 0.001);
        b.position.set((rnd() - 0.5) * w * 0.06, y, (rnd() - 0.5) * d * 0.06);
        b.rotation.y = (rnd() - 0.5) * 0.3;
        g.add(b);
        y += t;
      }
      const top = h - y;
      if (top > 0.04) small(Math.min(top * 0.32, w * 0.16, d * 0.24), top, y, w * 0.12, 0);
    } else if (v === 'vase') {
      const R = Math.min(w, d) * 0.3;
      const hv = Math.min(h * 0.42, 0.28);
      vessel(
        g,
        [
          [0, 0],
          [R * 0.62, 0],
          [R * 0.68, 0.006],
          [R, hv * 0.38],
          [R * 0.94, hv * 0.66],
          [R * 0.46, hv * 0.9],
          [R * 0.5, hv],
          [R * 0.42, hv],
          [0, hv * 0.94],
        ],
        cer,
      );
      VASE.eucalyptus(g, {h, y0: hv, R, D: Math.min(w, d), rnd});
    } else if (v === 'candles') {
      const T = 0.014;
      const rim = 0.008;
      const wax = mat(0xf3eee3, 0.85);
      const wick = mat(0x2a2522, 0.9);
      const r = Math.min(0.04, d * 0.3, w * 0.14);
      part(g, w, T, d, cer, 0, 0, 0, 0.004);
      for (const s2 of [-1, 1]) {
        part(g, w, 0.02, rim, cer, 0, T, s2 * (d / 2 - rim / 2), 0.003);
        part(g, rim, 0.02, d, cer, s2 * (w / 2 - rim / 2), T, 0, 0.003);
      }
      [
        [-0.3, 1],
        [0, 0.72],
        [0.3, 0.5],
      ].forEach(([k, f], i) => {
        const H = (h - T) * f;
        const x = (k * (w - 2 * r - 0.02)) / 0.6;
        const z = (i % 2 ? 0.18 : -0.12) * (d - 2 * r);
        cyl(g, r * (i === 1 ? 0.9 : 1), H, wax, x, T, z, {seg: 28});
        cyl(g, 0.0016, 0.012, wick, x, T + H, z, {seg: 6});
        const top = new THREE.Mesh(new THREE.CircleGeometry(r * 0.8, 24), mat(0xe9e2d2, 0.9));
        top.rotation.x = -Math.PI / 2;
        top.position.set(x, T + H + 0.0005, z);
        g.add(top);
      });
    } else if (v === 'dish') {
      const R = Math.min(w, d) / 2;
      const H = Math.min(h, R * 0.4);
      vessel(
        g,
        [
          [0, 0],
          [R * 0.5, 0],
          [R * 0.55, 0.005],
          [R * 0.86, H * 0.5],
          [R, H],
          [R - 0.006, H],
          [R * 0.82, H * 0.55],
          [R * 0.45, H * 0.18],
          [0, H * 0.15],
        ],
        cer,
      );
    } else {
      const R = Math.min(w, d) / 2;
      const H = Math.min(h * 0.5, R * 0.55);
      vessel(
        g,
        [
          [0, 0],
          [R * 0.42, 0],
          [R * 0.46, 0.006],
          [R * 0.8, H * 0.45],
          [R, H],
          [R - 0.006, H],
          [R * 0.78, H * 0.5],
          [R * 0.4, H * 0.14],
          [0, H * 0.12],
        ],
        cer,
      );
      const F = [0xe08a2e, 0xe8cf4a, 0x9bb53f, 0xb8322f, 0xe08a2e];
      const fr = Math.min(R * 0.3, 0.045);
      F.forEach((col, i) => {
        const a = i * 2.4;
        const rr = i === 4 ? 0 : R * 0.42;
        const q = new THREE.Mesh(new THREE.SphereGeometry(fr * (i === 1 ? 0.85 : 1), 18, 14), mat(col, 0.45));
        q.scale.y = i === 1 ? 1.25 : 0.92;
        q.position.set(Math.cos(a) * rr, H * 0.35 + fr * (i === 4 ? 1.6 : 0.9), Math.sin(a) * rr);
        q.rotation.z = i === 1 ? 1.2 : 0;
        q.castShadow = true;
        g.add(q);
      });
    }
  },
  // ---------- on the wall ----------
  // Floating shelf: a board with hidden mounting, the end edge slightly lighter.
  wallShelf(g, {w, d, h, color}) {
    const c = hexOf(color);
    part(g, w, h, d, mat(c, 0.55), 0, 0, 0, 0.004);
    part(g, w - 0.004, 0.002, d - 0.004, mat(shade(c, 1.06), 0.55), 0, h - 0.001, 0.001, 0.001);
  },
  // Coat rack: a rail with hooks (every ~15 cm), with a shelf on top if selected.
  coatHooks(g, {w, d, h, color, v}) {
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const mt = mat(0x2b2c2f, 0.4, 0.5);
    const n = Math.max(2, Math.round(w / 0.15));
    const sh = v !== 'hooks';
    const ph = sh ? h - 0.025 : Math.min(0.12, h);
    const py = sh ? 0 : (h - ph) / 2;
    const y = sh ? 0.07 : py + ph / 2;
    const L = Math.min(0.1, d - 0.04); // with a shelf — hooks at the bottom of the rail, visible from under the shelf
    part(g, w, ph, 0.022, m, 0, py, -d / 2 + 0.011, 0.004);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w * (i + 0.5)) / n;
      cyl(g, 0.007, L, mt, x, y, -d / 2 + 0.022 + L / 2, {axis: 'z', seg: 10});
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), mt);
      b.position.set(x, y + 0.008, -d / 2 + 0.022 + L);
      g.add(b);
    }
    if (sh) {
      part(g, w, 0.025, d, m, 0, h - 0.025, 0, 0.004);
      for (const s2 of [-1, 1])
        box(
          g,
          frustum(0.02, 0.12, 0.02, 0.02, d - 0.04, (d - 0.04) / 2 - 0.01),
          m,
          s2 * (w / 2 - 0.06),
          h - 0.145,
          -d / 2 + 0.032,
        );
    } // brackets: narrow at the wall, under the whole shelf at the top
  },
  // Framed mirror: rectangular, round (an oval sized to fit) or arched.
  wallMirror(g, {w, d, h, color, v}) {
    const fr = color === 'chrome' ? CHROME() : mat(hexOf(color), 0.5, color === 'black' ? 0.3 : 0);
    const mir = silver;
    const F = Math.min(0.03, w * 0.06);
    const z = -d / 2;
    if (v === 'round') {
      cyl(g, 0.5, d, fr, 0, h / 2, 0, {axis: 'z', sx: w, sz: h, seg: 56});
      cyl(g, 0.5, 0.004, mir, 0, h / 2, d / 2, {axis: 'z', sx: w - 2 * F, sz: h - 2 * F, seg: 56});
    } else if (v === 'arch') {
      const sh = (W: number, H: number): THREE.Shape => {
        const r = W / 2;
        const s = new THREE.Shape();
        s.moveTo(-r, 0);
        s.lineTo(r, 0);
        s.lineTo(r, H - r);
        s.absarc(0, H - r, r, 0, Math.PI, false);
        s.lineTo(-r, 0);
        return s;
      };
      const a = new THREE.Mesh(
        new THREE.ExtrudeGeometry(sh(w, h), {depth: d, bevelEnabled: false, curveSegments: 32}),
        fr,
      );
      a.position.z = z;
      a.castShadow = true;
      g.add(a);
      const b = new THREE.Mesh(
        new THREE.ExtrudeGeometry(sh(w - 2 * F, h - 2 * F), {
          depth: 0.004,
          bevelEnabled: false,
          curveSegments: 32,
        }),
        mir,
      );
      b.position.set(0, F, d / 2 - 0.001);
      g.add(b);
    } else {
      part(g, w, h, d, fr, 0, 0, 0, 0.004);
      part(g, w - 2 * F, h - 2 * F, 0.004, mir, 0, F, d / 2, 0.001);
    }
  },
  // ---------- kids' room ----------
  // Crib: posts, rails, dense bars along the long sides, solid headboards, mattress at 35 cm.
  crib(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.5);
    const P = 0.045;
    const Y = 0.32;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) part(g, P, h, P, m, sx * (w / 2 - P / 2), 0, sz * (d / 2 - P / 2), 0.012);
    for (const sz of [-1, 1]) {
      part(g, w - P, 0.035, 0.035, m, 0, h - 0.04, sz * (d / 2 - 0.0175), 0.01);
      part(g, w - P, 0.05, 0.03, m, 0, Y - 0.03, sz * (d / 2 - 0.015), 0.008);
      const n = Math.max(6, Math.round((w - P * 2) / 0.075));
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + P + ((i + 0.5) * (w - 2 * P)) / n;
        cyl(g, 0.011, h - 0.04 - Y - 0.02, m, x, Y + 0.02, sz * (d / 2 - 0.0175), {seg: 10});
      }
    }
    for (const sx of [-1, 1]) part(g, 0.025, h - 0.1, d - 2 * P, m, sx * (w / 2 - 0.0175), 0.08, 0, 0.01);
    part(g, w - 0.09, 0.1, d - 0.09, mat(0xf6f4ef, 0.85), 0, Y, 0, 0.03);
    part(g, (w - 0.1) * 0.5, 0.03, d - 0.1, mat(PASTEL[3], 0.9), (w - 0.1) * 0.22, Y + 0.1, 0, 0.012);
  },
  // Bunk bed: posts, two beds with bedding, guard rails on top (in front — up to the ladder), ladder at the front right.
  bunkBed(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const P = 0.06;
    const Y1 = 0.2;
    const Y2 = Math.min(1.2, h - 0.42);
    const L = -w / 2 + P;
    const R = w / 2 - P;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) part(g, P, h, P, m, sx * (w / 2 - P / 2), 0, sz * (d / 2 - P / 2), 0.012);
    for (const y of [Y1, Y2]) {
      for (const sz of [-1, 1]) part(g, w - 2 * P, 0.14, 0.03, m, 0, y, sz * (d / 2 - 0.015), 0.006);
      for (const sx of [-1, 1]) part(g, 0.03, 0.14, d - 2 * P, m, sx * (w / 2 - 0.015), y, 0, 0.006);
    }
    bedding(g, L + 0.01, R - 0.01, -d / 2 + 0.04, d / 2 - 0.04, Y1 + 0.08, 0);
    bedding(g, L + 0.01, R - 0.01, -d / 2 + 0.04, d / 2 - 0.04, Y2 + 0.08, 3);
    for (const sx of [-1, 1])
      part(g, 0.025, h - Y2 - 0.14 - 0.03, d - 2 * P, m, sx * (w / 2 - 0.0125), Y2 + 0.14, 0, 0.006); // upper bunk end panels
    for (const sx of [-1, 1]) part(g, 0.025, 0.5, d - 2 * P, m, sx * (w / 2 - 0.0125), Y1 + 0.14, 0, 0.006); // lower bunk end panels
    const gr = Y2 + 0.34;
    part(g, w - 2 * P, 0.05, 0.03, m, 0, gr, -d / 2 + 0.015, 0.008);
    const lx0 = R - 0.42;
    part(g, lx0 - L, 0.05, 0.03, m, (L + lx0) / 2, gr, d / 2 - 0.015, 0.008);
    for (const x of [lx0, R - 0.02]) part(g, 0.04, gr + 0.05, 0.035, m, x, 0, d / 2 + 0.0, 0.008);
    for (let y = 0.3; y < gr; y += 0.27)
      cyl(g, 0.014, R - 0.02 - lx0, m, (lx0 + R - 0.02) / 2, y, d / 2, {axis: 'x', seg: 12});
  },
  // Loft bed: the bed up on four posts (its bottom is “Above floor”), guarded round, a way up at its front right; the space
  // below fits a desk. 'wood': square wooden posts, guard boards with a hand slot, a ladder of round rungs; 'stairs': the bed
  // beside storage stairs, a drawer in each step under an oak tread; 'steel': a powder-coated steel frame, guard rails of
  // thin bars, a steel ladder and oak slats under the mattress.
  loftBed(g, p) {
    const {w, d, h, color, color2, v} = p;
    const c = hexOf(color);
    const lift = zOf(p);
    const stairs = v === 'stairs' ? Math.min(LOFT.stairWidth, w - LOFT.shortestBed) : 0;
    const bed: LoftFrame = {x0: -w / 2, x1: w / 2 - stairs, d, h, lift};
    if (v === 'steel') steelLoft(g, bed, c);
    else woodLoft(g, bed, c, stairs > 0);
    if (stairs > 0) storageStairs(g, {x0: bed.x1, x1: w / 2, d, h, lift}, c);
    loftBedding(g, bed, c, color2);
  },
  // Changing dresser: a dresser with drawers, rails and a soft pad on top.
  changer(g, p) {
    const {w, d, h, color} = p;
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const T = 0.12;
    drawers(g, {...p, h: h - T}, 3);
    part(g, w, T, 0.02, m, 0, h - T, -d / 2 + 0.01, 0.005);
    for (const s of [-1, 1]) part(g, 0.02, T, d - 0.02, m, s * (w / 2 - 0.01), h - T, 0.01, 0.005);
    part(
      g,
      Math.min(0.72, w - 0.06),
      0.06,
      d - 0.06,
      mat(PASTEL[1], 0.9),
      -(w - 0.06 - Math.min(0.72, w - 0.06)) / 2,
      h - T,
      0.01,
      0.028,
    );
  },
  // High chair: splayed legs, seat, back, footrest, tray in front.
  highChair(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.5);
    const S = 0.56;
    const sw = 0.36;
    const sd = 0.34;
    const wh = mat(0xf7f6f2, 0.4);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        rod(
          g,
          [sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03)],
          [sx * (sw / 2 - 0.03), S, sz * (sd / 2 - 0.03) - 0.02],
          0.016,
          m,
        );
    rod(g, [-(w / 2 - 0.09), 0.24, d / 2 - 0.13], [w / 2 - 0.09, 0.24, d / 2 - 0.13], 0.014, m);
    part(g, sw, 0.035, sd, m, 0, S, -0.02, 0.01);
    part(g, sw - 0.04, 0.03, sd - 0.04, mat(PASTEL[2], 0.9), 0, S + 0.035, -0.02, 0.012);
    const bk = part(g, sw, h - S - 0.05, 0.03, m, 0, S + 0.03, -0.02 - sd / 2 + 0.02, 0.01);
    bk.rotation.x = -0.12;
    for (const s of [-1, 1]) part(g, 0.03, 0.16, sd - 0.06, m, s * (sw / 2 - 0.015), S + 0.035, 0, 0.008);
    part(g, sw + 0.1, 0.025, 0.2, wh, 0, S + 0.2, sd / 2 + 0.03, 0.01);
    part(g, sw + 0.1, 0.025, 0.02, wh, 0, S + 0.225, sd / 2 + 0.12, 0.006);
  },
  // Toy storage: a frame, pastel bins in two or three rows (open at the top), a shelf on top.
  toyStorage(g, {w, d, h, color, v}) {
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const t = 0.018;
    const n = Math.max(1, Math.round((w - 2 * t) / 0.42));
    const rows = Math.max(1, Math.round((h - 0.06) / 0.24));
    const bw = (w - 2 * t - (n - 1) * t) / n;
    const bh = (h - 0.04 - t) / rows;
    for (const s of [-1, 1]) part(g, t, h, d, m, s * (w / 2 - t / 2), 0, 0, 0.004);
    part(g, w, t, d, m, 0, h - t, 0, 0.004);
    part(g, w - 2 * t, t, d - 0.02, m, 0, 0.03, 0, 0.003);
    for (let i = 1; i < n; i++)
      part(g, t, h - t - 0.03, d - 0.02, m, -w / 2 + t + i * (bw + t) - t / 2, 0.03, 0, 0.003);
    const BINS = v === 'neutral' ? [0xd9d1c3, 0xb9a184, 0x9aa293, 0x8d9095, 0xe9e2d4] : PASTEL;
    let k = 0;
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + t + bw / 2 + i * (bw + t);
        const y = 0.03 + t + r * bh;
        const bc = BINS[k++ % BINS.length];
        part(g, bw - 0.02, bh - 0.03, d - 0.05, mat(bc, 0.6), x, y + 0.005, 0.01, 0.012);
        part(g, bw - 0.05, 0.004, d - 0.08, mat(shade(bc, 0.72), 0.7), x, y + bh - 0.025, 0.01, 0.002);
      }
  },
  // ---------- workspace ----------
  // Corner desk: L-shaped tabletop, supports at the corners, back panels.
  deskCorner(g, p) {
    const {w, d, h, color} = p;
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const mt = mat(0x2d2f33, 0.45, 0.4);
    const T = 0.03;
    // the catalog gives this model its arms (foot)
    const {back: A, side: S} = lArms(p)!;
    const L = -w / 2;
    const B = -d / 2;
    part(g, w, T, A, m, 0, h - T, B + A / 2, 0.006);
    part(g, S, T, d - A, m, L + S / 2, h - T, B + A + (d - A) / 2, 0.006);
    for (const [x, z] of [
      [L + 0.04, B + 0.04],
      [w / 2 - 0.04, B + 0.04],
      [w / 2 - 0.04, B + A - 0.04],
      [L + 0.04, d / 2 - 0.04],
      [L + S - 0.04, d / 2 - 0.04],
    ])
      part(g, 0.045, h - T, 0.045, mt, x, 0, z, 0.006);
    part(g, w - 0.1, 0.28, 0.016, mat(shade(c, 0.9), 0.6), 0, h - T - 0.28, B + 0.06, 0.003);
    part(g, 0.016, 0.28, d - 0.1, mat(shade(c, 0.9), 0.6), L + 0.06, h - T - 0.28, 0, 0.003);
  },
  // Height-adjustable desk: two telescopic columns on feet, a crossbar, a control panel at the side of the tabletop.
  deskStanding(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const mt = mat(0x2d2f33, 0.4, 0.45);
    const mt2 = mat(0x3d3f44, 0.4, 0.45);
    const T = 0.025;
    const fH = 0.04;
    part(g, w, T, d, m, 0, h - T, 0, 0.008);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.12);
      part(g, 0.07, fH, d - 0.05, mt, x, 0, 0, 0.012);
      const hh = h - T - 0.03 - fH;
      const lo = Math.min(0.5, hh * 0.55);
      part(g, 0.07, lo, 0.05, mt, x, fH, 0, 0.006);
      part(g, 0.06, hh - lo + 0.02, 0.042, mt2, x, fH + lo - 0.02, 0, 0.006);
      part(g, 0.05, 0.03, d - 0.12, mt, x, h - T - 0.03, 0, 0.006);
    }
    part(g, w - 0.3, 0.04, 0.05, mt, 0, h - T - 0.06, -0.02, 0.006);
    part(g, 0.12, 0.02, 0.04, mat(0x16171a, 0.3), w / 2 - 0.2, h - T - 0.02, d / 2 - 0.02, 0.006);
  },
  // Mobile pedestal: three drawers, on casters.
  pedestal(g, {w, d, h, color}) {
    const c = hexOf(color);
    const body = mat(shade(c, 0.88), 0.55);
    const fr = mat(c, 0.5);
    const mt = mat(0x2b2c2f, 0.4, 0.4);
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const wh = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), mt);
      wh.position.set(sx * (w / 2 - 0.04), 0.022, sz * (d / 2 - 0.05));
      g.add(wh);
    }
    part(g, w, h - 0.045, d - 0.02, body, 0, 0.045, -0.01, 0.004);
    const hs = [0.25, 0.25, 0.5];
    let y = 0.045 + 0.004;
    for (const f of hs) {
      const hh = (h - 0.053) * f - 0.004;
      part(g, w - 0.008, hh, 0.016, fr, 0, y, d / 2 - 0.008, 0.003);
      part(g, Math.min(0.2, w * 0.45), 0.01, 0.012, mt, 0, y + hh - 0.035, d / 2 + 0.006, 0.004);
      y += hh + 0.004;
    }
  },
  // Monitor: a thin screen with a bezel; on a stand — a base, on an arm — a clamp at the rear edge of the desk and the arm.
  monitor(g, {w, d, h, v, color}) {
    const blk = color === 'black';
    const bd = blk ? mat(0x1b1c1f, 0.35) : finish(color);
    const sc = mat(0x07080b, 0.1);
    const mt = blk ? mat(0x2b2c2f, 0.35, 0.5) : METAL();
    const sh = h * 0.72;
    const sy = h - sh;
    const zs = d / 2 - 0.02;
    part(g, w, sh, 0.018, bd, 0, sy, zs, 0.006);
    part(g, w - 0.016, sh - 0.016, 0.003, sc, 0, sy + 0.008, zs + 0.009, 0.001);
    powerSpots(g, {screen: {x: 0, y: sy + sh / 2, z: zs + 0.0105, w: w - 0.016, h: sh - 0.016}});
    part(g, w * 0.4, sh * 0.5, 0.025, bd, 0, sy + sh * 0.25, zs - 0.02, 0.01);
    if (v === 'arm') {
      part(g, 0.05, 0.12, 0.06, mt, 0, -0.06, -d / 2 + 0.03, 0.008);
      cyl(g, 0.015, sy + 0.06, mt, 0, 0, -d / 2 + 0.03, {seg: 12});
      rod(g, [0, sy, -d / 2 + 0.03], [0, sy + sh * 0.4, zs - 0.035], 0.014, mt);
    } else {
      part(g, 0.24, 0.012, Math.min(0.18, d - 0.01), mt, 0, 0, 0, 0.004);
      const q = part(g, 0.04, sy + sh * 0.4, 0.025, mt, 0, 0, -0.02, 0.006);
      q.rotation.x = 0.08;
    }
  },
  // ---------- laundry ----------
  // Laundry basket: woven walls (ribs), a lid with a handle.
  // Laundry basket: a woven body narrowing to the bottom in bands of two tones (the weave), a thick rim, a linen liner folded
  // over it, a handle hole on each short side. (Vertical ribs read as a radiator.)
  laundryBasket(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.92);
    const dk = mat(shade(c, 0.84), 0.95);
    const liner = mat(color === 'linen' || color === 'white' ? 0xf1ece2 : 0xe2dccf, 0.95);
    const H = h - 0.03;
    const k = 0.86;
    box(g, frustum(w * k, H, d * k, w - 0.012, d - 0.012, 0), m, 0, 0, 0);
    for (let y = 0.03; y < H - 0.03; y += 0.045) {
      const t = y / H;
      const bw = w * k + (w - 0.012 - w * k) * t;
      const bd = d * k + (d - 0.012 - d * k) * t;
      part(g, bw + 0.006, 0.018, bd + 0.006, dk, 0, y, 0, 0.008);
    }
    part(g, w, 0.03, d, m, 0, H - 0.01, 0, 0.014);
    part(g, w + 0.012, 0.07, d + 0.012, liner, 0, H - 0.05, 0, 0.02);
    for (const s2 of [-1, 1]) {
      const q = part(g, 0.006, 0.035, 0.1, mat(0x3a332b, 0.9), s2 * (w / 2 + 0.004), H - 0.12, 0, 0.012);
    }
  },
  // Drying rack: unfolded — a center and two wings on crossed legs; folded — a flat frame.
  dryingRack(g, {w, d, h, v, color = 'white'}) {
    const m = color === 'chrome' ? CHROME() : mat(tone(color, {white: 0xf2f2f0}), 0.4);
    const r = 0.006;
    const t = 0.01;
    if (v === 'folded') {
      for (const s of [-1, 1]) cyl(g, t, h, m, s * (w / 2 - 0.02), 0, 0, {seg: 10});
      for (let y = 0.1; y < h - 0.05; y += 0.06) cyl(g, r, w - 0.04, m, 0, y, 0, {axis: 'x', seg: 8});
      return;
    }
    const cw = w * 0.5;
    const y = h - 0.02;
    for (const s of [-1, 1]) {
      rod(g, [(s * cw) / 2, y, -d / 2 + 0.02], [(s * cw) / 2, y, d / 2 - 0.02], t, m);
      rod(g, [(s * cw) / 2, y, -d / 2 + 0.02], [s * (w / 2 - 0.02), y - 0.25, -d / 2 + 0.02], t, m);
      rod(g, [(s * cw) / 2, y, d / 2 - 0.02], [s * (w / 2 - 0.02), y - 0.25, d / 2 - 0.02], t, m);
      for (const z of [-1, 1])
        rod(
          g,
          [s * (cw / 2 - 0.04), 0, z * (d / 2 - 0.02)],
          [s * (cw / 2 - 0.04), y, -z * (d / 2 - 0.02)],
          t,
          m,
        );
    }
    for (let z = -d / 2 + 0.05; z < d / 2 - 0.03; z += 0.055) cyl(g, r, cw, m, 0, y, z, {axis: 'x', seg: 8});
    for (const s of [-1, 1])
      for (let k = 0.06; k < 1; k += 0.16) {
        const x = s * (cw / 2 + (w / 2 - 0.02 - cw / 2) * k);
        const yy = y - 0.25 * k;
        cyl(g, r, d - 0.04, m, x, yy, 0, {axis: 'z', seg: 8});
      }
  },
  // Ironing board: a board with a nose on X-legs and an iron rest; folded — stands upright against the wall.
  ironingBoard(g, {w, d, h, v, color}) {
    const cv = mat(hexOf(color), 0.95);
    const mt = mat(0xc9ccd0, 0.3, 0.6);
    const T = 0.025;
    const shape = (L: number, W: number): THREE.Shape => {
      const s = new THREE.Shape();
      const r = W / 2;
      s.moveTo(-L / 2, -r);
      s.lineTo(L / 2 - W * 1.2, -r);
      s.quadraticCurveTo(L / 2, -r * 0.6, L / 2, 0);
      s.quadraticCurveTo(L / 2, r * 0.6, L / 2 - W * 1.2, r);
      s.lineTo(-L / 2, r);
      s.lineTo(-L / 2, -r);
      return s;
    };
    if (v === 'folded') {
      const b = new THREE.Mesh(
        new THREE.ExtrudeGeometry(shape(h, w), {depth: T, bevelEnabled: false, curveSegments: 20}),
        cv,
      );
      b.rotation.z = Math.PI / 2;
      b.position.set(0, h / 2, -d / 2 + 0.01);
      b.castShadow = true;
      g.add(b);
      for (const s of [-1, 1])
        rod(g, [s * 0.1, 0.02, d / 2 - 0.02], [-s * 0.1, h - 0.2, d / 2 - 0.02], 0.01, mt);
      return;
    }
    const b = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape(w - 0.02, d), {depth: T, bevelEnabled: false, curveSegments: 20}),
      cv,
    );
    b.rotation.x = -Math.PI / 2;
    b.position.set(0, h - T, 0);
    b.castShadow = true;
    g.add(b);
    for (const s of [-1, 1]) {
      rod(g, [-w * 0.3, 0, s * (d / 2 - 0.02)], [w * 0.16, h - T, s * (d / 2 - 0.1)], 0.011, mt);
      rod(g, [w * 0.16, 0, s * (d / 2 - 0.02)], [-w * 0.3, h - T, s * (d / 2 - 0.1)], 0.011, mt);
    }
    cyl(g, 0.01, d - 0.04, mt, -w * 0.3, 0.012, 0, {axis: 'z', seg: 10});
    cyl(g, 0.01, d - 0.04, mt, w * 0.16, 0.012, 0, {axis: 'z', seg: 10});
    part(g, 0.14, 0.008, d * 0.8, mt, -w / 2 + 0.07, h - T - 0.01, 0, 0.003);
  },
  // Robot vacuum with a dock: the dock at the wall, a round robot with a bumper and a top sensor in front of it. The robot is its
  // own moving part (g.userData.rover): it drives round the home while HA says it is cleaning (scene.ts, vacuum-route.ts). It
  // faces away from the dock, its sensor towards the back, and a dark window in its bumper shows its front as it turns. It casts
  // no shadow of its own (the sun's shadow map would be drawn again every frame it moves): a soft dark disc under it stands in.
  robotVacuum(g, {w, d, h, color}) {
    const c = tone(color, {black: 0x2a2b2e, white: 0xf3f3f1});
    const m = mat(c, 0.3);
    const dk = mat(0x1d1e21, 0.4);
    const bh = Math.max(0.1, h);
    const {radius: r, z} = robotOnDock({w, d});
    part(g, Math.min(w, 0.3), bh, 0.12, m, 0, 0, -d / 2 + 0.06, 0.02);
    part(g, Math.min(w, 0.3) - 0.04, 0.025, 0.004, dk, 0, bh * 0.55, -d / 2 + 0.122, 0.003);
    const rover = movingGroup(g);
    rover.position.set(0, 0, z);
    cyl(rover, r, 0.08, m, 0, 0.01, 0, {seg: 40});
    cyl(rover, r + 0.003, 0.03, dk, 0, 0.012, 0, {seg: 40});
    cyl(rover, 0.04, 0.018, dk, 0, 0.09, -r * 0.3, {seg: 24});
    part(rover, r * 0.9, 0.022, 0.012, dk, 0, 0.05, r - 0.008, 0.004);
    rover.traverse(o => {
      o.castShadow = false;
    });
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(r * 1.06, 40), ROVER_SHADOW());
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.003;
    shadow.receiveShadow = false;
    rover.add(shadow);
    g.userData.rover = rover;
  },
  // ---------- storage ----------
  // Corner wardrobe: L-shaped, doors on the inner sides.
  wardrobeCorner(g, p) {
    const {w, d, h, color} = p;
    const c = hexOf(color);
    const body = mat(shade(c, 0.82));
    const front = mat(c, 0.55);
    const mt = mat(0x3c3e42, 0.4);
    // the catalog gives this model its arms (foot)
    const {back: A, side: S} = lArms(p)!;
    const L = -w / 2;
    const B = -d / 2;
    const P = 0.06;
    const gap = 0.004;
    part(g, w, h - P, A - 0.02, body, 0, P, B + (A - 0.02) / 2, 0.004);
    part(
      g,
      S - 0.02,
      h - P,
      d - A + 0.02,
      body,
      L + (S - 0.02) / 2,
      P,
      B + A - 0.02 + (d - A + 0.02) / 2,
      0.004,
    );
    part(g, w - 0.04, P, A - 0.05, mat(shade(c, 0.6)), 0, 0, B + (A - 0.05) / 2, 0.002);
    part(g, S - 0.05, P, d - A, mat(shade(c, 0.6)), L + (S - 0.05) / 2, 0, B + A + (d - A) / 2 - 0.02, 0.002);
    const lb = w / 2 - (L + S - 0.02);
    const n = Math.max(1, Math.round(lb / 0.5));
    const dw = (lb - gap * (n + 1)) / n;
    for (let i = 0; i < n; i++) {
      const x = L + S - 0.02 + gap + dw / 2 + i * (dw + gap);
      part(g, dw, h - P - 2 * gap, 0.018, front, x, P + gap, B + A - 0.011, 0.003);
      part(g, 0.012, Math.min(0.35, h * 0.2), 0.02, mt, x - dw / 2 + 0.04, h * 0.42, B + A + 0.008, 0.005);
    }
    const ls = d / 2 - (B + A - 0.02);
    const m2 = Math.max(1, Math.round(ls / 0.5));
    const dl = (ls - gap * (m2 + 1)) / m2;
    for (let i = 0; i < m2; i++) {
      const z = B + A - 0.02 + gap + dl / 2 + i * (dl + gap);
      part(g, 0.018, h - P - 2 * gap, dl, front, L + S - 0.011, P + gap, z, 0.003);
      part(g, 0.02, Math.min(0.35, h * 0.2), 0.012, mt, L + S + 0.008, h * 0.42, z + dl / 2 - 0.04, 0.005);
    }
  },
  // Walk-in closet section: side panels, a shelf on top, a rail with clothes on hangers, a shoe shelf at the bottom.
  openWardrobe(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const t = 0.02;
    const ch = CHROME();
    for (const s of [-1, 1]) part(g, t, h, d, m, s * (w / 2 - t / 2), 0, 0, 0.004);
    part(g, w - 2 * t, t, d, m, 0, h - 0.3, 0, 0.003);
    part(g, w - 2 * t, t, d, m, 0, h - t, 0, 0.003);
    part(g, w - 2 * t, t, d, m, 0, 0.12, 0, 0.003);
    const ry = h - 0.36;
    cyl(g, 0.012, w - 2 * t, ch, 0, ry, 0, {axis: 'x', seg: 12});
    clothes(g, -w / 2 + t + 0.05, w / 2 - t - 0.05, ry, d - 0.12);
    for (let i = 0; i < Math.floor((w - 2 * t) / 0.3); i++) {
      const sx = -w / 2 + t + 0.15 + i * 0.3;
      part(g, 0.1, 0.09, 0.26, mat(i % 2 ? 0x2b2c2f : 0xa58a6a, 0.6), sx - 0.03, 0.14, 0, 0.03);
      part(g, 0.1, 0.09, 0.26, mat(i % 2 ? 0x2b2c2f : 0xa58a6a, 0.6), sx + 0.07, 0.14, 0, 0.03);
    }
  },
  // Utility cabinet: tall, doors with ventilation slots (a vacuum and mops inside).
  utilityCabinet(g, {w, d, h, color}) {
    const c = hexOf(color);
    const body = mat(shade(c, 0.82));
    const front = mat(c, 0.55);
    const dk = mat(shade(c, 0.6), 0.6);
    const mt = mat(0x3c3e42, 0.4);
    const n = w > 0.75 ? 2 : 1;
    const gap = 0.004;
    const dw = (w - gap * (n + 1)) / n;
    part(g, w - 0.04, 0.06, d - 0.05, mat(shade(c, 0.6)), 0, 0, -0.02, 0.002);
    part(g, w, h - 0.06, d - 0.02, body, 0, 0.06, -0.01, 0.004);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + gap + dw / 2 + i * (dw + gap);
      part(g, dw, h - 0.068, 0.018, front, x, 0.064, d / 2 - 0.009, 0.003);
      for (const y0 of [0.18, h - 0.35])
        for (let k = 0; k < 6; k++)
          part(g, dw * 0.6, 0.008, 0.004, dk, x, y0 + k * 0.025, d / 2 + 0.001, 0.002);
      part(g, 0.012, 0.3, 0.02, mt, x + (i % 2 ? -1 : 1) * (dw / 2 - 0.04), h * 0.45, d / 2 + 0.01, 0.005);
    }
  },
  // Display cabinet: carcass, glass doors, shelves with dishes.
  displayCabinet(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.5);
    const t = 0.022;
    const plate = mat(0xf6f4ef, 0.25);
    const gl = mat(0xdfe8ec, 0.1);
    part(g, w, 0.08, d - 0.03, mat(shade(c, 0.7)), 0, 0, -0.01, 0.003);
    for (const s of [-1, 1]) part(g, t, h - 0.08, d, m, s * (w / 2 - t / 2), 0.08, 0, 0.004);
    part(g, w, t, d, m, 0, h - t, 0, 0.004);
    part(g, w - 2 * t, h - 0.1, 0.008, mat(shade(c, 0.62)), 0, 0.08, -d / 2 + 0.004, 0.002);
    const n = Math.max(3, Math.round((h - 0.1) / 0.38));
    for (let i = 0; i < n; i++) {
      const y = 0.08 + (i * (h - 0.1)) / n;
      if (i) glass(part(g, w - 2 * t, 0.012, d - 0.03, GLASS, 0, y, 0, 0.002));
      else part(g, w - 2 * t, 0.015, d - 0.03, m, 0, y, 0, 0.002);
      if (i) {
        for (let x = -w / 2 + t + 0.08; x < w / 2 - t - 0.06; x += 0.13) {
          cyl(g, 0.06, 0.012, plate, x, y + 0.015, -0.02, {seg: 24});
          cyl(g, 0.035, 0.09, i % 2 ? gl : plate, x + 0.05, y + 0.015, 0.06, {rb: 0.03, seg: 16});
        }
      }
    }
    const dn = w > 0.9 ? 2 : 1;
    const dw = (w - 0.01) / dn;
    for (let i = 0; i < dn; i++) {
      const x = -w / 2 + 0.005 + dw * (i + 0.5);
      glass(part(g, dw - 0.006, h - 0.12, 0.006, GLASS, x, 0.09, d / 2 - 0.004, 0.002));
      for (const s of [-1, 1])
        part(g, 0.025, h - 0.12, 0.02, m, x + s * (dw / 2 - 0.0155), 0.09, d / 2 - 0.01, 0.003);
      part(g, dw - 0.006, 0.025, 0.02, m, x, 0.09, d / 2 - 0.01, 0.003);
      part(g, dw - 0.006, 0.025, 0.02, m, x, h - 0.055, d / 2 - 0.01, 0.003);
    }
  },
  // Sideboard: on legs, a row of doors, thin handles.
  sideboard(g, p) {
    if (styledCase(g, p, area => doorRow(area, Math.max(2, Math.round(p.w / 0.45))))) return;
    const {w, d, h, color} = p;
    const c = hexOf(color);
    const m = mat(c, 0.5);
    const body = mat(shade(c, 0.85), 0.55);
    const mt = mat(0x2b2c2f, 0.4, 0.4);
    const L = zOf(p) > 0 ? 0 : 0.16;
    const n = Math.max(2, Math.round(w / 0.42));
    const gap = 0.004;
    const dw = (w - gap * (n + 1)) / n;
    if (L)
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          rod(
            g,
            [sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06)],
            [sx * (w / 2 - 0.08), L, sz * (d / 2 - 0.08)],
            0.014,
            m,
          );
    part(g, w, h - L, d - 0.02, body, 0, L, -0.01, 0.008);
    part(g, w, 0.022, d, m, 0, h - 0.022, 0, 0.006);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + gap + dw / 2 + i * (dw + gap);
      part(g, dw, h - L - 0.03, 0.016, m, x, L + 0.004, d / 2 - 0.008, 0.003);
      part(
        g,
        0.01,
        0.12,
        0.012,
        mt,
        x + (i % 2 ? -1 : 1) * (dw / 2 - 0.035),
        L + (h - L) * 0.45,
        d / 2 + 0.006,
        0.004,
      );
    }
  },
  // Coat stand: round base, a pole, hooks in a circle at the top.
  coatStand(g, {w, d, h, color}) {
    const c = color === 'black' ? mat(0x27282b, 0.4, 0.3) : mat(hexOf(color), 0.5);
    const r = Math.min(w, d) / 2;
    cyl(g, r * 0.75, 0.03, c, 0, 0, 0, {rb: r * 0.8, seg: 36});
    cyl(g, 0.018, h - 0.03, c, 0, 0.03, 0, {seg: 14});
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), c);
    b.position.set(0, h, 0);
    g.add(b);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const y = h - 0.08 - (i % 2) * 0.12;
      rod(g, [0, y - 0.03, 0], [Math.cos(a) * r * 0.55, y + 0.06, Math.sin(a) * r * 0.55], 0.009, c, 8);
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), c);
      k.position.set(Math.cos(a) * r * 0.55, y + 0.06, Math.sin(a) * r * 0.55);
      g.add(k);
    }
  },
  // ---------- second batch: living room and bedroom ----------
  // U-shaped sofa: a full-width back, two chaises at the sides, seats in the middle.
  sofaU(g, p) {
    if (p.v === 'scandi') {
      scandiSofa(g, p, false, sectionalShape(p));
      return;
    }
    if (p.v === 'low') {
      lowSofa(g, p, false, sectionalShape(p));
      return;
    }
    if (p.v === 'cloud') {
      cloudSofa(g, p, false, sectionalShape(p));
      return;
    }
    const {w, d, h, color} = p;
    const M = softMats(color);
    const {leg, base, back} = SOFA;
    // the catalog gives this model its arms (foot)
    const {back: B, side: S} = lArms(p)!;
    const A = Math.min(0.2, w * 0.06);
    const AH = Math.min(0.64, h - 0.08);
    const L = -w / 2;
    const R = w / 2;
    const Z = -d / 2;
    const k = 0.07;
    sofaLegs(g, M, [
      [L + k, Z + k],
      [R - k, Z + k],
      [L + k, d / 2 - k],
      [L + S - k, d / 2 - k],
      [R - k, d / 2 - k],
      [R - S + k, d / 2 - k],
      [0, Z + k],
      [0, Z + B - k],
    ]);
    part(g, w, base, B, M.frame, 0, leg, Z + B / 2, 0.03);
    for (const s2 of [-1, 1]) {
      part(g, S, base, d - B, M.frame, s2 * (w / 2 - S / 2), leg, Z + B + (d - B) / 2, 0.03);
      part(g, A, AH - leg, d, M.fab, s2 * (w / 2 - A / 2), leg, 0, 0.075);
      sewn(
        g,
        'cushion',
        S - A - 0.012,
        SOFA.seat,
        d - back - 0.008,
        M.cush,
        s2 * (w / 2 - A - (S - A) / 2),
        leg + base,
        (Z + back + d / 2) / 2,
        {seed: 6},
      );
    }
    part(g, w - 2 * A, h - leg - 0.04, back, M.frame, 0, leg, Z + back / 2, 0.06);
    seatRow(g, M, L + S, R - S, Z + back, Z + B);
    backRow(g, M, L + A, R - A, Z + back, h);
    pillow(g, M.pil, L + A + 0.27, Z + back + 0.27, 0.25);
    pillow(g, M.pil2, R - A - 0.27, Z + back + 0.27, -0.25);
    pillow(g, M.pil2, 0.35, Z + back + 0.27, 0.05);
  },
  // Side table: round on a pedestal or C-shaped (the base slides under the sofa, the top sits over the seat).
  sideTable(g, p) {
    if (styledSideTable(g, p)) return;
    const {w, d, h, color, v} = p;
    const m = sideM(color);
    const mt = mat(0x2b2c2f, 0.4, 0.5);
    const T = 0.022;
    if (v === 'c') {
      part(g, w, 0.018, d, mt, 0, 0, 0, 0.006);
      part(g, w * 0.5, h - T, 0.022, mt, 0, 0, -d / 2 + 0.011, 0.006);
      part(g, w, T, d, m, 0, h - T, 0, 0.008);
    } else {
      cyl(g, 0.5, T, m, 0, h - T, 0, {sx: w, sz: d, seg: 44});
      cyl(g, 0.014, h - T, mt, 0, 0, 0, {seg: 12});
      cyl(g, 0.5, 0.012, mt, 0, 0, 0, {sx: w * 0.6, sz: d * 0.6, seg: 36});
    }
  },
  // Dressing table: a table with a mirror standing on its back, in the looks of DRESSING_TABLES
  dressingTable(g, p) {
    const look = DRESSING_TABLES.get(p.v ?? 'modern') ?? modernDressingTable;
    look(g, p);
  },
  // Floor mirror: tall, framed, leaning against the wall at an angle.
  floorMirror(g, {w, d, h, color}) {
    const fr = color === 'chrome' ? CHROME() : mat(hexOf(color), 0.5, color === 'black' ? 0.3 : 0);
    const mir = silver;
    const F = 0.035;
    const T = 0.03;
    const run = Math.max(0.05, d - 0.06);
    const a = Math.atan2(run, h);
    const L = Math.hypot(h, run);
    const q = new THREE.Group();
    q.position.set(0, 0, d / 2 - 0.04);
    q.rotation.x = -a;
    g.add(q);
    part(q, w, L, T, fr, 0, 0, 0, 0.008);
    part(q, w - 2 * F, L - 2 * F, 0.004, mir, 0, F, T / 2 + 0.001, 0.001);
  },
  // Clothes rack: two uprights on feet, a rail with clothes, a bottom shelf with a box and shoes.
  clothesRack(g, {w, d, h, color}) {
    const m = sideM(color);
    const wd = mat(COLORS.oak[1], 0.55);
    for (const s2 of [-1, 1]) {
      cyl(g, 0.014, h, m, s2 * (w / 2 - 0.03), 0, 0, {seg: 12});
      cyl(g, 0.012, d, m, s2 * (w / 2 - 0.03), 0.015, 0, {axis: 'z', seg: 10});
    }
    cyl(g, 0.013, w - 0.04, m, 0, h - 0.03, 0, {axis: 'x', seg: 14});
    part(g, w - 0.08, 0.02, d - 0.1, wd, 0, 0.2, 0, 0.004);
    clothes(g, -w / 2 + 0.08, w / 2 - 0.08, h - 0.03, Math.min(0.38, d - 0.05));
    part(g, 0.3, 0.16, 0.25, mat(0xe6dccb, 0.7), -w / 2 + 0.25, 0.22, 0, 0.008);
    for (const x of [w / 2 - 0.32, w / 2 - 0.2])
      part(g, 0.1, 0.09, 0.27, mat(0x2b2c2f, 0.6), x, 0.22, 0, 0.03);
  },
  // ---------- second batch: kitchen ----------
  // Kitchen island: fronts facing the kitchen (at the back), the countertop overhangs forward with bar stools beneath.
  // "With sink": a wide steel bowl let into the worktop over the cabinets, the faucet on its far side; "with cooktop": a glass
  // hob there instead — the island of a home whose sink or hob is in it, drawn as one thing.
  kitchenIsland(g, p) {
    const {w, d, h, color, v} = p;
    const {P, T} = KB;
    const ov = Math.min(0.3, d * 0.32);
    const bd = d - ov;
    const sink = v === 'sink';
    const q = new THREE.Group();
    q.rotation.y = Math.PI;
    q.position.z = -d / 2 + bd / 2;
    g.add(q);
    const k = kitBase(q, {w, d: bd, h, color, fronts: p.fronts}, {top: false, body: !sink});
    row(q, k, -w / 2, w, k.y0 + 0.003, k.y1 - k.y0 - 0.006);
    part(g, w, h - T - P, 0.018, mat(hexOf(color), 0.5), 0, P, -d / 2 + bd - 0.009 + 0.0, 0.003);
    if (sink) {
      islandSink(g, q, p, bd);
      return;
    }
    part(g, w, T, d, TOP(p.top), 0, h - T, 0, 0.006);
    if (v === 'hob') islandHob(q, Math.min(0.78, w - 0.2), Math.min(0.52, bd - 0.08), h);
  },
  // Cooker: an oven with a handle, a knob panel, a glass top with burners or gas burners with grates on top.
  stove(g, {w, d, h, color, v}) {
    const body = color === 'white' ? mat(0xf4f4f2, 0.32) : finish(color);
    const dk = mat(0x16171a, 0.12);
    const ch = CHROME();
    const T = h - 0.06;
    part(g, w, T - 0.06, d, body, 0, 0.06, 0, 0.012);
    part(g, w - 0.03, 0.06, d - 0.05, mat(0x2a2c30, 0.6), 0, 0, -0.015, 0.004);
    part(g, w - 0.04, 0.44, 0.016, mat(0x2a2c30, 0.3), 0, 0.12, d / 2, 0.006);
    part(g, w - 0.12, 0.3, 0.004, dk, 0, 0.17, d / 2 + 0.009, 0.003);
    part(g, w * 0.72, 0.02, 0.024, METAL(), 0, 0.58, d / 2 + 0.02, 0.006);
    part(g, w - 0.02, 0.08, 0.012, body, 0, T - 0.09, d / 2 + 0.002, 0.004);
    for (let i = 0; i < 4; i++)
      cyl(g, 0.018, 0.02, ch, -w / 2 + 0.09 + (i * (w - 0.18)) / 3, T - 0.05, d / 2 + 0.012, {
        axis: 'z',
        seg: 16,
      });
    if (v === 'gas') {
      part(g, w, 0.012, d, mat(0x2b2c2f, 0.4, 0.4), 0, T, 0, 0.006);
      for (const [x, z] of [
        [-0.14, -0.13],
        [0.14, -0.13],
        [-0.14, 0.12],
        [0.14, 0.12],
      ]) {
        const X = (x * w) / 0.6;
        const Z = (z * d) / 0.6;
        cyl(g, 0.05, 0.012, mat(0x3a3b3f, 0.5, 0.4), X, T + 0.012, Z, {seg: 20});
        cyl(g, 0.03, 0.014, mat(0x1b1c1f, 0.4), X, T + 0.024, Z, {seg: 16});
        for (const r of [0, 1]) {
          const b = part(g, 0.2, 0.012, 0.012, mat(0x18191b, 0.6), X, T + 0.04, Z, 0.003);
          b.rotation.y = (r * Math.PI) / 2;
        }
      }
    } else {
      part(g, w - 0.01, 0.008, d - 0.01, dk, 0, T, 0, 0.003);
      for (const [x, z, r] of [
        [-0.13, -0.13, 0.09],
        [0.13, -0.13, 0.07],
        [-0.13, 0.11, 0.07],
        [0.13, 0.11, 0.09],
      ]) {
        const t = new THREE.Mesh(new THREE.TorusGeometry((r * w) / 0.6, 0.003, 6, 40), mat(0x55585d, 0.35));
        t.rotation.x = Math.PI / 2;
        t.position.set((x * w) / 0.6, T + 0.008, (z * d) / 0.6);
        g.add(t);
      }
    }
    // its zones, as the burners and rings above are placed (back left, back right, front left, front right)
    const zones = [
      [-0.13, -0.13, 0.09],
      [0.13, -0.13, 0.07],
      [-0.13, 0.11, 0.07],
      [0.13, 0.11, 0.09],
    ].map(([x, z, r]) => ({x: (x * w) / 0.6, z: (z * d) / 0.6, r: v === 'gas' ? 0.05 : (r * w) / 0.6}));
    powerSpots(g, {hob: {zones, y: v === 'gas' ? T + 0.012 : T + 0.008, gas: v === 'gas'}});
  },
  // Microwave: body, a door with a dark window, a panel on the right.
  // An electric kettle on its power base (D-147): a jug with a lip spout and a handle across from it, a water gauge by the
  // handle and its switch under it; or a glass one, its water seen through it between steel bands. Its x runs from the spout
  // (left) to the handle (right).
  kettle(g, p) {
    const {w, d, h, v, color} = p;
    const glassJug = v === 'glass';
    const plastic = mat(0x1d1e21, 0.45);
    const own = finish(color);
    const steelJug = color === 'steel' && !glassJug;
    // the handle, the lid and the base: black on a steel jug, the colour on a coloured or a glass one
    const trim = steelJug ? plastic : own;
    const radius = Math.min(d / 2 - 0.005, (w - 0.084) / 2);
    const middle = -w / 2 + 0.035 + radius;
    const baseHeight = 0.022;
    const top = h - 0.034;
    const tall = top - baseHeight;
    // the power base, a little wider than the jug, its plate a shade darker
    cyl(g, radius + 0.008, baseHeight - 0.004, trim, middle, 0, 0, {rb: radius + 0.012, seg: 48});
    cyl(g, radius + 0.002, 0.004, plastic, middle, baseHeight - 0.004, 0, {seg: 48});
    // the jug's outline, from its foot to its rim: full at the bottom, narrowing to the shoulder
    const outline: Flat[] = [
      [radius * 0.94, 0],
      [radius, 0.008],
      [radius * 1.012, tall * 0.32],
      [radius * 0.975, tall * 0.66],
      [radius * 0.88, tall * 0.92],
      [radius * 0.85, tall],
    ];
    const radiusAt = (y: number): number => {
      for (let i = 1; i < outline.length; i++) {
        const [r0, y0] = outline[i - 1];
        const [r1, y1] = outline[i];
        if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0);
      }
      return outline[outline.length - 1][0];
    };
    const lathe = (points: Flat[], segments: number, from = 0, turn = Math.PI * 2): THREE.LatheGeometry =>
      new THREE.LatheGeometry(
        points.map(([r, y]) => new THREE.Vector2(r, y)),
        segments,
        from,
        turn,
      );
    const jugMaterial = glassJug ? transp(0xe4edf1, 0.28, 0.04) : own;
    const jug = new THREE.Mesh(lathe(outline, 56), jugMaterial);
    jug.position.set(middle, baseHeight, 0);
    jug.castShadow = !glassJug;
    jug.receiveShadow = true;
    g.add(jug);
    const spots: PowerSpots = {};
    if (glassJug) {
      // steel bands at the foot and the rim, the heating plate, and the water in it
      const steel = METAL();
      cyl(g, radius * 1.006, 0.026, steel, middle, baseHeight, 0, {rb: radius * 0.95, seg: 48});
      cyl(g, radius * 0.86, 0.016, steel, middle, top - 0.016, 0, {rb: radius * 0.875, seg: 48});
      cyl(g, radius * 0.92, 0.004, steel, middle, baseHeight + 0.012, 0, {seg: 40});
      const waterTop = tall * 0.62;
      const waterOutline: Flat[] = outline
        .filter(([, y]) => y < waterTop)
        .map(([r, y]): Flat => [r * 0.965, Math.max(0.014, y)]);
      waterOutline.push([radiusAt(waterTop) * 0.965, waterTop], [0, waterTop]);
      const waterShape = lathe(waterOutline, 48);
      const water = new THREE.Mesh(waterShape, transp(0x9cc9e0, 0.32, 0.05));
      water.position.set(middle, baseHeight, 0);
      water.castShadow = false;
      g.add(water);
      spots.kettle = {
        ring: {x: middle, y: baseHeight - 0.001, r: radius + 0.006},
        water: {geometry: waterShape, x: middle, y: baseHeight, height: waterTop, radius},
      };
    } else {
      // a band round its foot, and the water gauge by the handle: dark glass on the jug's front quarter
      cyl(g, radius * 0.99, 0.012, steelJug ? plastic : CHROME(), middle, baseHeight, 0, {
        rb: radius * 0.95,
        seg: 48,
      });
      const gaugeOutline: Flat[] = [];
      for (let y = tall * 0.2; y <= tall * 0.7 + 1e-6; y += tall * 0.1)
        gaugeOutline.push([radiusAt(y) + 0.0012, y]);
      const gaugeShape = lathe(gaugeOutline, 8, 0.42, 0.36);
      const gauge = new THREE.Mesh(gaugeShape, mat(0x1f2a33, 0.12));
      gauge.position.set(middle, baseHeight, 0);
      g.add(gauge);
      spots.kettle = {
        ring: {x: middle, y: baseHeight - 0.001, r: radius + 0.006},
        gauge: {geometry: gaugeShape, x: middle, y: baseHeight},
      };
    }
    // the lid: a low dome on the rim, its knob on top
    const lidRadius = radius * 0.85;
    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(lidRadius, 40, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      trim,
    );
    lid.scale.y = 0.02 / lidRadius;
    lid.position.set(middle, top, 0);
    lid.castShadow = true;
    g.add(lid);
    cyl(g, 0.013, 0.014, steelJug ? plastic : CHROME(), middle, top + 0.016, 0, {rb: 0.016, seg: 20});
    // the lip spout on the left, leaning out
    const spoutAngle = 0.87;
    const spoutLength = 0.048;
    const spoutFoot = new THREE.Vector3(middle - radiusAt(tall * 0.86) * 0.86, baseHeight + tall * 0.86, 0);
    const spoutAim = new THREE.Vector3(-Math.sin(spoutAngle), Math.cos(spoutAngle), 0);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.022, spoutLength, 24), jugMaterial);
    spout.rotation.z = spoutAngle;
    spout.position.copy(spoutFoot).addScaledVector(spoutAim, spoutLength / 2);
    spout.scale.z = 0.8;
    spout.castShadow = !glassJug;
    g.add(spout);
    const spoutTip = spoutFoot.clone().addScaledVector(spoutAim, spoutLength);
    spots.steam = [spoutTip.x, spoutTip.y + 0.01, 0];
    // the handle on the right: a grip from the rim down to the foot, oval in section
    const side = middle + radius;
    const grip = new THREE.CatmullRomCurve3([
      new THREE.Vector3(middle + radius * 0.75, baseHeight + tall * 0.96, 0),
      new THREE.Vector3(side + 0.026, baseHeight + tall * 0.985, 0),
      new THREE.Vector3(side + 0.038, baseHeight + tall * 0.82, 0),
      new THREE.Vector3(side + 0.036, baseHeight + tall * 0.36, 0),
      new THREE.Vector3(side + 0.018, baseHeight + tall * 0.17, 0),
      new THREE.Vector3(side - 0.004, baseHeight + tall * 0.12, 0),
    ]);
    const handle = new THREE.Mesh(new THREE.TubeGeometry(grip, 48, 0.0105, 12), trim);
    handle.scale.z = 1.5;
    handle.castShadow = true;
    g.add(handle);
    // its switch under the handle, the light beside it
    part(g, 0.018, 0.01, 0.02, plastic, side + 0.012, baseHeight + tall * 0.1, 0, 0.003);
    part(
      g,
      0.005,
      0.004,
      0.003,
      glow(0x4fb6ff),
      side + 0.012,
      baseHeight + tall * 0.1 + 0.003,
      0.0115,
      0.001,
    );
    powerSpots(g, spots);
  },
  // A Wi-Fi router (D-147): a low box with its lights along the front and four antennas at the back; or a mesh unit, a
  // rounded tower with one light on its front.
  router(g, p) {
    const {w, d, h, v, color} = p;
    const shell = color === 'white' ? mat(0xf2f2f0, 0.42) : mat(tone(color, {black: 0x1c1d20}), 0.5);
    const dark = mat(0x111214, 0.5);
    if (v === 'mesh') {
      part(g, w * 0.86, 0.006, d * 0.86, dark, 0, 0, 0, 0.004);
      part(g, w, h - 0.006, d, shell, 0, 0.006, 0, Math.min(w, d) * 0.24);
      cyl(
        g,
        Math.min(w, d) * 0.3,
        0.002,
        mat(shade(color === 'white' ? 0xf2f2f0 : 0x1c1d20, 0.9), 0.6),
        0,
        h - 0.001,
        0,
        {
          seg: 40,
        },
      );
      part(g, 0.006, 0.006, 0.002, glow(0x7fe3c4), 0, h * 0.8, d / 2 + 0.0005, 0.002);
      powerSpots(g, {halo: [0, h * 0.8, d / 2 + 0.004], haloColour: 0x7fe3c4});
      return;
    }
    const body = Math.min(0.038, h * 0.2);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        cyl(g, 0.01, 0.005, dark, sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.025), {seg: 10});
    part(g, w, body - 0.005, d, shell, 0, 0.005, 0, 0.012);
    // vent slots across its top
    for (let i = 0; i < 9; i++)
      part(g, w * 0.52, 0.001, 0.003, dark, 0, body - 0.0005, -d * 0.22 + i * d * 0.055, 0.0005);
    // power, internet, two Wi-Fi bands, the network port: each its own light (the Wi-Fi and network ones flicker while on)
    const lights = [0x6fe08a, 0x6fe08a, 0x6fd0ff, 0x6fd0ff, 0x6fe08a];
    lights.forEach((colour, index) => {
      const x = -w * 0.24 + index * 0.022;
      part(g, 0.008, 0.003, 0.002, glow(colour), x, body * 0.5, d / 2 + 0.0005, 0.0008);
    });
    // four antennas at the back on their hinges, leaning a little outwards
    const antennas: Array<[number, number]> = [
      [-w * 0.4, 0.12],
      [-w * 0.14, 0.04],
      [w * 0.14, -0.04],
      [w * 0.4, -0.12],
    ];
    for (const [x, lean] of antennas) {
      const hinge = new THREE.Group();
      hinge.position.set(x, body - 0.004, -d / 2 + 0.012);
      hinge.rotation.z = lean;
      g.add(hinge);
      cyl(hinge, 0.006, 0.014, dark, 0, 0.002, 0, {axis: 'x', seg: 12});
      part(hinge, 0.016, h - body, 0.007, shell, 0, 0.004, 0, 0.0034);
    }
    powerSpots(g, {halo: [-w * 0.24 + 0.044, body * 0.5, d / 2 + 0.004], haloColour: 0x6fe08a});
  },
  microwave(g, {w, d, h, color}) {
    const body = color === 'white' ? mat(0xf4f4f2, 0.32) : finish(color);
    const dk = mat(0x0f1013, 0.1);
    const pn = mat(0x2a2c30, 0.3);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        cyl(g, 0.012, 0.01, pn, sx * (w / 2 - 0.04), 0, sz * (d / 2 - 0.04), {seg: 10});
    part(g, w, h - 0.01, d, body, 0, 0.01, 0, 0.014);
    part(g, w * 0.72, h - 0.04, 0.012, body, -w * 0.13, 0.03, d / 2, 0.006);
    part(g, w * 0.58, h - 0.1, 0.004, dk, -w * 0.15, 0.06, d / 2 + 0.007, 0.004);
    part(g, w * 0.2, h - 0.05, 0.006, pn, w / 2 - w * 0.12, 0.035, d / 2 + 0.002, 0.004);
    part(g, w * 0.12, 0.025, 0.003, glow(0x8fe0ff), w / 2 - w * 0.12, h - 0.075, d / 2 + 0.006, 0.002);
    cyl(g, 0.018, 0.015, CHROME(), w / 2 - w * 0.12, h * 0.38, d / 2 + 0.01, {axis: 'z', seg: 16});
    powerSpots(g, {
      window: {x: -w * 0.15, y: 0.06 + (h - 0.1) / 2, z: d / 2 + 0.009, w: w * 0.58, h: h - 0.1},
      display: {x: w / 2 - w * 0.12, y: h - 0.0625, z: d / 2 + 0.0075, w: w * 0.12, h: 0.025},
      displayText: '0:45',
    });
  },
  // Pedal bin or a sorting unit: three containers in the item's color, lids and labels in the sorting colors.
  bin(g, {w, d, h, color, v}) {
    const m = finish(color);
    const dk = mat(0x2b2c2f, 0.45);
    if (v === 'sort') {
      const n = 3;
      const bw = (w - 0.02) / n;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.01 + bw * (i + 0.5);
        const c = mat(BINC[i], 0.5);
        part(g, bw - 0.012, h - 0.03, d, m, x, 0, 0, 0.02);
        part(g, bw - 0.012, 0.03, d, c, x, h - 0.03, 0, 0.012);
        part(g, bw * 0.5, 0.07, 0.004, c, x, h * 0.5, d / 2 + 0.001, 0.002);
        part(g, bw * 0.4, 0.014, 0.02, dk, x, h - 0.07, d / 2 + 0.006, 0.005);
      }
    } else {
      cyl(g, 0.5, h - 0.03, m, 0, 0, 0, {sx: w, sz: d, rb: 0.47, seg: 36});
      cyl(g, 0.5, 0.03, m, 0, h - 0.03, 0, {sx: w * 1.02, sz: d * 1.02, seg: 36});
      part(g, 0.09, 0.016, 0.06, dk, 0, 0.02, d / 2 + 0.02, 0.006);
      cyl(g, 0.5, 0.012, dk, 0, 0, 0, {sx: w * 0.95, sz: d * 0.95, seg: 36});
    }
  },
  // Extending table: a tabletop on legs with an apron; extended — longer, with a leaf in the middle.
  tableExt(g, {w, d, h, color, v}) {
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const lg = mat(shade(c, 0.85), 0.55);
    const T = 0.035;
    part(g, w, T, d, m, 0, h - T, 0, 0.01);
    part(g, w - 0.14, 0.08, d - 0.14, lg, 0, h - T - 0.08, 0, 0.006);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        part(g, 0.06, h - T, 0.06, lg, sx * (w / 2 - 0.07), 0, sz * (d / 2 - 0.07), 0.008);
    if (v === 'long') {
      const lw = Math.min(0.5, w * 0.26);
      const dk = mat(shade(c, 0.6));
      for (const s2 of [-1, 1]) part(g, 0.004, 0.002, d - 0.004, dk, (s2 * lw) / 2, h - 0.001, 0, 0.001);
      part(g, lw - 0.006, 0.001, d - 0.01, mat(shade(c, 1.05), 0.55), 0, h - 0.0005, 0, 0.0004);
    }
  },
  // Drop-leaf wall table: a wall rail, the tabletop on brackets; folded — hangs down along the wall.
  tableFold(g, {w, d, h, color, v}) {
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const mt = mat(0x2b2c2f, 0.4, 0.5);
    const T = 0.025;
    part(g, w, 0.06, 0.035, m, 0, h - 0.06, -d / 2 + 0.0175, 0.004);
    if (v === 'closed') {
      part(g, w, 0.56, T, m, 0, h - 0.62, d / 2 - T / 2, 0.006);
      return;
    }
    part(g, w, T, d, m, 0, h - T, 0, 0.008);
    for (const s2 of [-1, 1])
      rod(
        g,
        [s2 * (w / 2 - 0.08), h - 0.36, -d / 2 + 0.012],
        [s2 * (w / 2 - 0.08), h - T, d * 0.18],
        0.01,
        mt,
      );
  },
  // Bar stool: base, column, foot ring, seat and a low back (the swivel stool); the other styles: bar stools in the styles.
  barStool(g, p) {
    const more = p.v ? MORE_BAR_STOOLS.get(p.v) : undefined;
    if (more) {
      more(g, p);
      return;
    }
    const {w, d, h, color} = p;
    const m = sideM(color);
    // its upholstery in its second colour, when it has one
    const seat = mat(p.color2 ? hexOf(p.color2) : color === 'black' ? 0x3a3b3f : 0xd7cfc1, 0.9);
    const r = Math.min(w, d) / 2;
    const S = Math.min(0.82, h - 0.25);
    cyl(g, r * 0.82, 0.02, m, 0, 0, 0, {seg: 36});
    cyl(g, 0.024, S - 0.06, m, 0, 0.02, 0, {seg: 16});
    const t = new THREE.Mesh(new THREE.TorusGeometry(r * 0.68, 0.01, 8, 40), m);
    t.rotation.x = Math.PI / 2;
    t.position.y = 0.3;
    g.add(t);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      rod(g, [0, 0.3, 0], [Math.cos(a) * r * 0.68, 0.3, Math.sin(a) * r * 0.68], 0.008, m, 8);
    }
    cyl(g, r * 0.95, 0.06, seat, 0, S - 0.06, 0, {seg: 32});
    const bk = part(g, w * 0.72, h - S - 0.02, 0.03, seat, 0, S, -r * 0.82, 0.014);
    bk.rotation.x = -0.15;
  },
  // Stool: round on three legs with a ring, or square on four with aprons.
  stool(g, {w, d, h, color, v}) {
    const c = hexOf(color);
    const m = mat(c, 0.5);
    const T = 0.035;
    if (v === 'square') {
      part(g, w, T, d, m, 0, h - T, 0, 0.008);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          rod(
            g,
            [sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03)],
            [sx * (w / 2 - 0.06), h - T, sz * (d / 2 - 0.06)],
            0.015,
            m,
          );
      for (const s2 of [-1, 1]) {
        part(g, w - 0.1, 0.02, 0.02, m, 0, 0.15, s2 * (d / 2 - 0.045), 0.004);
        part(g, 0.02, 0.02, d - 0.1, m, s2 * (w / 2 - 0.045), 0.15, 0, 0.004);
      }
    } else {
      const r = Math.min(w, d) / 2;
      cyl(g, r, T, m, 0, h - T, 0, {seg: 32});
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + 0.5;
        rod(
          g,
          [Math.cos(a) * r * 0.92, 0, Math.sin(a) * r * 0.92],
          [Math.cos(a) * r * 0.55, h - T, Math.sin(a) * r * 0.55],
          0.015,
          m,
        );
      }
      const t = new THREE.Mesh(new THREE.TorusGeometry(r * 0.8, 0.009, 8, 36), m);
      t.rotation.x = Math.PI / 2;
      t.position.y = 0.17;
      g.add(t);
    }
  },
  // Freestanding bath: oval (a sculpted shell on four low feet), rectangular (cast stone, floating over a shadow plinth) or a
  // roll-top (painted outside, white enamel in, on claw feet); a floor mixer beside its foot end, the roll-top's in brass.
  bathFree(g, {w, d, h, v, color}) {
    const cer = new THREE.MeshStandardMaterial({color: glaze(color), roughness: 0.2, side: THREE.DoubleSide});
    const ch = CHROME();
    const bw = w - 0.16;
    if (v === 'rect') stoneTub(g, bw / 2, d / 2, h, -0.08, cer);
    else if (v === 'roll') rollTopTub(g, bw / 2, d / 2, h, -0.08, cer);
    else {
      const pr = [
        [0, 0.07],
        [0.38, 0.07],
        [0.45, 0.14],
        [0.495, h - 0.02],
        [0.5, h],
        [0.47, h],
        [0.44, h - 0.03],
        [0.41, 0.2],
        [0.33, 0.14],
        [0, 0.14],
      ].map(([r, y]) => new THREE.Vector2(r, y));
      const b = new THREE.Mesh(new THREE.LatheGeometry(pr, 64), cer);
      b.scale.set(bw, 1, d);
      b.position.x = -0.08;
      b.castShadow = b.receiveShadow = true;
      g.add(b);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          cyl(g, 0.03, 0.08, ch, -0.08 + sx * bw * 0.3, 0, sz * d * 0.26, {rb: 0.02, seg: 14});
    }
    const x = w / 2 - 0.05;
    if (v === 'roll') standpipeMixer(g, x, h, brass());
    else floorMixer(g, x, h, ch);
  },
  // Walk-in shower: tiles flush with the floor, a linear drain along the back wall, one glass screen (chrome — frameless on a
  // wall profile; black — framed with glazing bars), a support bar to the back wall, a thermostatic set with a rain head.
  walkIn(g, {w, d, h, color}) {
    const m = finish(color);
    const framed = color !== 'chrome';
    const T = 0.02;
    const pw = w * 0.62;
    const zf = d / 2 - 0.03;
    part(g, w, T, d, mat(0xd6d4cf, 0.65), 0, 0, 0, 0.004);
    part(g, w * 0.6, 0.004, 0.05, mat(0x9a9ea3, 0.3, 0.6), 0, T, -d / 2 + 0.1, 0.002);
    showerPane(g, [-w / 2 + 0.01, zf], [-w / 2 + pw, zf], T, h - T - 0.02, m, framed);
    if (!framed) part(g, 0.02, h - T - 0.02, 0.03, m, -w / 2 + 0.01, T, zf, 0.004);
    rod(g, [-w / 2 + pw - 0.01, h - 0.05, zf], [-w / 2 + pw - 0.01, h - 0.05, -d / 2], 0.009, m);
    showerSet(g, -w / 2 + pw * 0.55, -d / 2, h, m, false);
  },
  // Shower column: mixer, rail, an overhead shower on an arm, a hand shower in a holder.
  showerColumn(g, {w, d, h, color}) {
    const m = finish(color);
    const z = -d / 2 + 0.035;
    part(g, Math.min(0.2, w), 0.07, 0.06, m, 0, 0, z + 0.005, 0.014);
    cyl(g, 0.03, 0.03, m, 0, 0.035, z + 0.045, {axis: 'z', seg: 16});
    cyl(g, 0.013, h - 0.08, m, 0, 0.07, z, {seg: 12});
    rod(g, [0, h - 0.02, z], [0, h - 0.02, d / 2 - 0.13], 0.012, m);
    cyl(g, Math.min(0.12, w / 2), 0.014, m, 0, h - 0.045, d / 2 - 0.13, {seg: 32});
    const lh = rod(g, [0.06, 0.45, z + 0.05], [0.06, 0.62, z + 0.08], 0.016, m);
    part(g, 0.05, 0.03, 0.04, m, 0.03, 0.5, z + 0.02, 0.008);
  },
  // Bathroom tall cabinet: on legs or wall-hung; a door at the top, an open niche with towels, a door at the bottom.
  bathTall(g, p) {
    const look = caseLookOf(p.fronts);
    if (look) {
      styledBathTall(g, p, look);
      return;
    }
    const {w, d, h, color, v} = p;
    const c = hexOf(color);
    const body = mat(shade(c, 0.88), 0.55);
    const fr = mat(c, 0.5);
    const mt = CHROME();
    const L = v === 'wall' ? 0 : 0.1;
    const H = h - L;
    if (L)
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          cyl(g, 0.012, L, mt, sx * (w / 2 - 0.04), 0, sz * (d / 2 - 0.04), {seg: 10});
    part(g, w, H, d - 0.02, body, 0, L, -0.01, 0.004);
    const n0 = L + H * 0.32;
    const n1 = L + H * 0.5;
    part(g, w - 0.008, n0 - L - 0.008, 0.016, fr, 0, L + 0.004, d / 2 - 0.008, 0.003);
    part(g, w - 0.008, h - n1 - 0.008, 0.016, fr, 0, n1 + 0.004, d / 2 - 0.008, 0.003);
    part(g, w - 0.04, n1 - n0 - 0.01, 0.02, mat(shade(c, 0.6)), 0, n0 + 0.005, d / 2 - 0.03, 0.002);
    for (let i = 0; i < 3; i++)
      part(
        g,
        w * 0.7,
        0.045,
        d * 0.7,
        mat(i % 2 ? 0xf3f1ec : PASTEL[1], 0.95),
        0,
        n0 + 0.012 + i * 0.046,
        0,
        0.018,
      ); // stack of towels
    for (const y of [n0 - 0.12, n1 + 0.04])
      part(g, 0.012, 0.08, 0.012, mt, w / 2 - 0.04, y, d / 2 + 0.004, 0.004);
  },
  // Water heater: a round tank with domed ends or a flat one; a panel at the bottom, pipes to the faucets.
  waterHeater(g, {w, d, h, v, color}) {
    const wh = enamel(color, 0xf4f4f2);
    const ch = CHROME();
    const dk = mat(0x2a2c30, 0.35);
    if (v === 'flat') {
      part(g, w, h, d, wh, 0, 0, 0, 0.06);
      part(g, w * 0.3, 0.05, 0.004, dk, 0, h * 0.22, d / 2 + 0.001, 0.004);
      part(g, w * 0.06, 0.015, 0.003, glow(0x8fe0ff), 0, h * 0.22 + 0.017, d / 2 + 0.003, 0.002);
      powerSpots(g, {
        // the whole dark panel: lit, it is seen from across the room
        display: {x: 0, y: h * 0.22 + 0.025, z: d / 2 + 0.003, w: w * 0.27, h: 0.04},
        displayText: '62°',
      });
    } else {
      const r = Math.min(w, d) / 2;
      const k = r * 0.32;
      cyl(g, r, h - 2 * k, wh, 0, k, 0, {seg: 40});
      for (const [y, up] of [
        [h - k, 1],
        [k, -1],
      ]) {
        const sp = new THREE.Mesh(
          new THREE.SphereGeometry(r, 40, 16, 0, Math.PI * 2, up > 0 ? 0 : Math.PI / 2, Math.PI / 2),
          wh,
        );
        sp.scale.y = k / r;
        sp.position.y = y;
        sp.castShadow = true;
        g.add(sp);
      }
      part(g, r * 0.8, 0.06, 0.004, dk, 0, k + 0.04, r - 0.004 + 0.002, 0.004);
      powerSpots(g, {display: {x: 0, y: k + 0.07, z: r, w: r * 0.74, h: 0.05}, displayText: '62°'});
    }
    for (const s2 of [-1, 1]) cyl(g, 0.01, 0.28, ch, s2 * 0.05, -0.28, 0, {seg: 10});
    cyl(g, 0.016, 0.03, mat(0xc0392b, 0.5), 0.05, -0.18, 0, {axis: 'z', seg: 12});
    cyl(g, 0.016, 0.03, mat(0x2f6db5, 0.5), -0.05, -0.18, 0, {axis: 'z', seg: 12});
  },
  // ---------- second batch: climate ----------
  // A perforated filter sleeve, a continuous smoked display and a recessed impeller.
  purifier(g, {w, d, h, color, power}) {
    const radius = Math.min(w, d) / 2;
    const shell = mat(tone(color, {white: 0xf3f4f2}), 0.34);
    const glass = mat(0x11212c, 0.21, 0.28);
    const rim = mat(0xb7c6ca, 0.3, 0.55);
    const vent = mat(0x101923, 0.52);
    cyl(g, radius * 0.87, h * 0.055, vent, 0, 0, 0, {seg: 64});
    cyl(g, radius, h * 0.075, shell, 0, h * 0.04, 0, {rb: radius * 0.96, seg: 64});
    g.add(purifierSleeve(radius, h, shell));
    cyl(g, radius, h * 0.06, shell, 0, h * 0.52, 0, {seg: 64});
    cyl(g, radius, h * 0.32, glass, 0, h * 0.58, 0, {seg: 64});
    cyl(g, radius, h * 0.056, shell, 0, h * 0.9, 0, {seg: 64});
    cyl(g, radius * 0.98, h * 0.014, rim, 0, h * 0.956, 0, {rb: radius, seg: 64});
    cyl(g, radius * 0.96, h * 0.006, vent, 0, h * 0.97, 0, {seg: 64});
    const wheel = new THREE.Mesh(extractorBlades(radius * 0.88, h * 0.02), mat(0x8197a1, 0.32, 0.35));
    wheel.rotation.x = -Math.PI / 2;
    wheel.position.y = h * 0.981;
    if (power) {
      movingGroup(g).add(wheel);
      powerSpots(g, {rotor: wheel});
    } else g.add(wheel);
    for (let i = 0; i < 28; i++) {
      const angle = (i * Math.PI) / 14;
      const spoke = part(
        g,
        radius * 0.022,
        h * 0.01,
        radius * 0.52,
        vent,
        Math.sin(angle) * radius * 0.64,
        h * 0.986,
        Math.cos(angle) * radius * 0.64,
        0.001,
      );
      spoke.rotation.y = angle + 0.28;
    }
    cyl(g, radius * 0.43, h * 0.022, glass, 0, h * 0.978, 0, {seg: 48});
  },
  // A continuous folded shell with a recessed outlet and two satin louvres.
  convector(g, {w, d, h, v, color}) {
    const shell = mat(tone(color, {white: 0xf4f4f2}), 0.32);
    const shadow = mat(0x22252a, 0.62);
    const trim = mat(0x80858b, 0.36, 0.48);
    const {feet, width, outlet} = convectorDimensions(w, h, v);
    part(g, w, h - feet, d, shell, 0, feet, 0, HEATER_RADIUS);
    const bottom = h - HEATER_HEADER - outlet;
    part(g, width, outlet, 0.014, shadow, 0, bottom, d / 2 - 0.005, 0.006);
    for (const row of [1, 2])
      box(
        g,
        new THREE.BoxGeometry(width - 0.012, 0.003, 0.005),
        trim,
        0,
        bottom + (outlet * row) / 3,
        d / 2 + 0.003,
      );
    box(g, new THREE.BoxGeometry(width, 0.004, d * 0.44), shadow, 0, feet, 0);
    if (feet)
      for (const side of [-1, 1]) {
        const x = side * w * 0.35;
        part(g, 0.029, feet, 0.047, trim, x, 0.01, 0, 0.006);
        part(g, 0.042, 0.018, 0.22, shell, x, 0.003, 0, 0.008);
        box(g, new THREE.BoxGeometry(0.032, 0.004, 0.2), shadow, x, 0.002, 0);
      }
  },
  // A recessed wall mount, a satin dial with a light seam and a flush glass lens.
  thermostat(g, {w, d, h, color}) {
    const radius = Math.min(w, h) / 2;
    const shell = mat(tone(color, {white: 0xe1e3e4, black: 0x343941}), 0.36, 0.4);
    const graphite = mat(0x242831, 0.35, 0.24);
    const trim = mat(0x909da5, 0.27, 0.58);
    const disc = (r: number, back: number, front: number, material: THREE.Material): void => {
      cyl(g, radius * r, d * (front - back), material, 0, h / 2, (d * (front + back)) / 2, {
        axis: 'z',
        seg: 96,
      });
    };
    disc(0.81, -0.5, -0.35, graphite);
    disc(0.96, -0.35, -0.27, trim);
    disc(1, -0.27, 0.2, shell);
    disc(0.98, 0.2, 0.3, graphite);
    disc(0.993, 0.3, 0.389, shell);
    disc(0.961, 0.389, 0.45, trim);
    disc(0.941, 0.45, 0.5, mat(0x0a1018, 0.18));
    const bevel = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.96, radius * 0.03, 10, 96), shell);
    bevel.position.set(0, h / 2, d * 0.383);
    g.add(bevel);
  },
  // ---------- second batch: decor ----------
  // Rug: the field in color, its edge bound with a narrow tape in color2 (not set — a darker shade of the field), as a good plain
  // wool rug is; rectangular, round or oval. With a pattern (its own patSpec, else a named pat), its top is a picture instead
  // (rugPatterned). Furniture stands on top of it.
  rug(g, {w, d, h, color, color2, v, pat, patSpec, tex}) {
    const c = hexOf(color);
    const second = color2 ? hexOf(color2, shade(c, 0.78)) : shade(c, 0.78);
    const spec = rugSpecOf(pat, patSpec);
    if (spec) {
      rugPatterned(g, {w, d, h, v}, spec, c, second, pat === 'oriental');
      return;
    }
    // in real materials a plain rug is wool with its pile, unless the owner gave it a surface of its own (realize lays that)
    const piled = realMaterials() && !isSurface(tex);
    const wool = (colour: number): THREE.MeshStandardMaterial =>
      piled ? plainPiledRug(colour, w, d) : mat(colour, 0.98);
    const binding = wool(second);
    const field = wool(c);
    const inset = 2 * RUG_BINDING_METRES;
    if (v === 'rect') {
      part(g, w, h, d, binding, 0, 0, 0, 0.003);
      part(g, w - inset, 0.0015, d - inset, field, 0, h, 0, 0.0005);
    } else {
      const sx = v === 'round' ? Math.min(w, d) : w;
      const sz = v === 'round' ? Math.min(w, d) : d;
      cyl(g, 0.5, h, binding, 0, 0, 0, {sx, sz, seg: 72});
      cyl(g, 0.5, 0.0015, field, 0, h, 0, {sx: sx - inset, sz: sz - inset, seg: 72});
    }
  },
  // Roller blind (lowered to two thirds), venetian blinds (slats) or “Day-night” (stripes); a cassette on top.
  // open (0…1) — for blinds from HA (D-048): how far raised; closed — all the way down, open — rolled into the cassette.
  // What hangs below the cassette is built once and moved in place as the motor runs (D-122, g.userData.setOpen).
  blind(g, {w, d, h, color, v, open}) {
    const c = hexOf(color);
    const fab = new THREE.MeshStandardMaterial({color: c, roughness: 0.92, side: THREE.DoubleSide});
    const cas = mat(0xf2f2f0, 0.4);
    const z = d / 2 - 0.02;
    const top = h - 0.07;
    part(g, w, 0.07, d, cas, 0, top, 0, 0.012);
    const moving = movingGroup(g);
    const bar = part(moving, w - 0.02, 0.02, 0.012, cas, 0, 0, z, 0.004);
    const hang =
      v === 'venetian'
        ? venetianSlats(moving, w, top, z, c)
        : v === 'daynight'
          ? dayNightStripes(moving, w, top, z, fab)
          : rollerSheet(moving, w, top, z, fab);
    const setOpen = (raised?: number): void => {
      const drop = raised != null ? Math.max(0.03, top * (1 - clamp01(raised))) : top * 0.68;
      bar.position.y = top - drop - 0.01;
      hang(drop);
    };
    setOpen(open);
    g.userData.setOpen = setOpen;
  },
  // ---------- third batch (P2) ----------
  // Recliner: an armchair; reclined — the footrest is extended (deeper forward), the back tilts slightly.
  recliner(g, p) {
    const {w, d, h, color} = p;
    // its variants give how far it unfolds, metres
    const ext = extOf(p) as number;
    const df = d - ext;
    const q = new THREE.Group();
    q.position.z = -ext / 2;
    g.add(q);
    const A = Math.min(0.18, w * 0.2);
    const M = sofaBody(q, {...p, d: df}, {pillows: false, A});
    if (ext) {
      sewn(g, 'cushion', w - 2 * A - 0.04, 0.12, ext - 0.04, M.cush, 0, 0.3, d / 2 - ext / 2, {seed: 2});
      rod(g, [0, 0.12, -d / 2 + df - 0.1], [0, 0.3, d / 2 - ext / 2], 0.02, mat(0x2b2c2f, 0.4, 0.4));
    }
  },
  // Chaise longue: raised at its left end (mirrored — at its right), in the looks of CHAISES
  chaise(g, p) {
    const look = CHAISES.get(p.v ?? 'channel') ?? channelChaise;
    look(g, p);
  },
  // Soundbar: an elongated body, a fabric grille in front, a status light.
  soundbar(g, {w, d, h, color}) {
    const c = tone(color, {white: 0xf2f2f0, black: 0x232427});
    const m = mat(c, 0.55);
    part(g, w, h, d, m, 0, 0, 0, Math.min(0.025, h / 2 - 0.002));
    part(g, w - 0.04, h * 0.7, 0.004, mat(shade(c, 0.8), 0.95), 0, h * 0.15, d / 2 + 0.001, 0.002);
    part(g, 0.012, 0.004, 0.002, glow(0xffffff), w * 0.35, h * 0.55, d / 2 + 0.004, 0.001);
    powerSpots(g, {
      strip: {x: 0, y: h * 0.1, z: d / 2 + 0.0015, w: w * 0.16, h: 0.003},
      halo: [w * 0.35, h * 0.55, d / 2 + 0.006],
      haloColour: 0xffffff,
    });
  },
  // Floor-standing speaker: a cabinet on spikes, a black baffle, a tweeter and two woofers.
  speaker(g, {w, d, h, color}) {
    const body =
      color === 'walnut'
        ? mat(COLORS.walnut[1], 0.5)
        : color === 'white'
          ? mat(0xf2f2f0, 0.4)
          : mat(tone(color, {black: 0x232427}), 0.45);
    const cone = mat(0x2b2c2f, 0.65);
    const ring = mat(0x8a8d91, 0.3, 0.6);
    const ft = mat(0x1b1c1e, 0.4);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        cyl(g, 0.012, 0.03, ft, sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03), {rb: 0.004, seg: 10});
    part(g, w, h - 0.03, d, body, 0, 0.03, 0, 0.012);
    part(g, w - 0.012, h - 0.05, 0.006, ft, 0, 0.04, d / 2 + 0.001, 0.004);
    const drv = (y: number, r: number): void => {
      cyl(g, r, 0.012, cone, 0, y, d / 2 + 0.006, {axis: 'z', seg: 28});
      const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.006, 8, 32), ring);
      t.position.set(0, y, d / 2 + 0.01);
      g.add(t);
      cyl(g, r * 0.3, 0.01, ring, 0, y, d / 2 + 0.01, {axis: 'z', seg: 16});
    };
    drv(h - 0.12, 0.025);
    const r = w * 0.34;
    drv(h * 0.55, r);
    drv(h * 0.55 - 2.3 * r, r);
    powerSpots(g, {
      strip: {x: 0, y: 0.05, z: d / 2 + 0.0045, w: 0.012, h: 0.005},
      halo: [0, 0.05, d / 2 + 0.008],
      haloColour: 0xffffff,
    });
  },
  // Electric fireplace: a surround with a mantel, a dark firebox behind glass, logs and flames (glowing).
  fireplace(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.5);
    const dk = mat(0x141416, 0.6);
    const fw = w * 0.58;
    const fh = h * 0.5;
    const fy = 0.12;
    const pd = d - 0.05;
    part(g, w, 0.045, d, m, 0, h - 0.045, 0, 0.008);
    for (const s2 of [-1, 1])
      part(g, (w - fw) / 2, h - 0.045, pd, m, s2 * (w / 2 - (w - fw) / 4), 0, -0.025, 0.006);
    part(g, fw, h - 0.045 - fy - fh, pd, m, 0, fy + fh, -0.025, 0.004);
    part(g, fw, fy, pd, m, 0, 0, -0.025, 0.004);
    part(g, fw, fh, 0.02, dk, 0, fy, -d / 2 + 0.03, 0.002);
    for (const s2 of [-1, 1]) part(g, 0.02, fh, pd - 0.04, dk, s2 * (fw / 2 - 0.01), fy, -0.025, 0.002);
    part(g, fw, 0.01, pd - 0.04, dk, 0, fy, -0.025, 0.002);
    const lg = mat(0x5a3a26, 0.8);
    for (const [x, z, a] of [
      [-0.08, 0, 0.2],
      [0.08, 0.02, -0.25],
      [0, -0.04, 0],
    ]) {
      const q = cyl(g, 0.035, fw * 0.55, lg, x * fw, fy + 0.045, z, {axis: 'x', seg: 12});
      q.rotation.y = a;
    }
    const flames = new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: 0xffffff,
      emissiveMap: fire(),
      map: fire(),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      roughness: 1,
    });
    // two fires, one before the other and turned over: how wide and tall against the firebox, how far back
    for (const [wide, tall, back] of [
      [0.86, 0.78, -0.035],
      [-0.66, 0.6, 0.015],
    ]) {
      const burning = new THREE.Mesh(new THREE.PlaneGeometry(fw * Math.abs(wide), fh * tall), flames);
      burning.scale.x = Math.sign(wide);
      burning.position.set(0, fy + 0.035 + (fh * tall) / 2, back);
      g.add(burning);
    }
    glass(part(g, fw - 0.02, fh, 0.006, GLASS, 0, fy, d / 2 - 0.04, 0.002));
    powerSpots(g, {halo: [0, fy + fh * 0.35, d / 2 - 0.02], firebox: {x: 0, y: fy, z: -0.02, w: fw, h: fh}});
  },
  // Murphy bed: folded — a tall cabinet with a front; unfolded — the bed is lowered forward out of the cabinet, legs flipped down.
  wallBed(g, {w, d, h, color, v}) {
    const c = hexOf(color);
    const body = mat(shade(c, 0.86));
    const fr = mat(c, 0.5);
    const mt = mat(0x2b2c2f, 0.4, 0.4);
    const C = 0.45;
    const B = -d / 2;
    for (const s2 of [-1, 1]) part(g, 0.025, h, C, body, s2 * (w / 2 - 0.0125), 0, B + C / 2, 0.004);
    part(g, w - 0.05, 0.025, C, body, 0, h - 0.025, B + C / 2, 0.003);
    part(g, w - 0.05, h - 0.025, 0.015, mat(shade(c, 0.7)), 0, 0, B + 0.0075, 0.002);
    if (v === 'open') {
      const L = d - C + 0.12;
      const z0 = B + C - 0.12;
      const zc = z0 + L / 2;
      part(g, w - 0.06, 0.2, L, fr, 0, 0.12, zc, 0.008);
      for (const s2 of [-1, 1]) part(g, 0.04, 0.12, 0.04, mt, s2 * (w / 2 - 0.08), 0, d / 2 - 0.05, 0.006);
      part(g, w - 0.1, 0.18, L - 0.06, mat(0xf3f1ec, 0.85), 0, 0.32, zc, 0.04);
      part(g, w - 0.08, 0.05, (L - 0.06) * 0.62, mat(PASTEL[3], 0.9), 0, 0.49, zc + (L - 0.06) * 0.19, 0.025);
      const n = w > 1.2 ? 2 : 1;
      const pw = n > 1 ? (w - 0.24) / 2 : w - 0.2;
      for (let i = 0; i < n; i++)
        part(
          g,
          pw,
          0.11,
          0.34,
          mat(0xfaf8f4, 0.85),
          n > 1 ? (i ? 1 : -1) * (pw / 2 + 0.04) : 0,
          0.5,
          z0 + 0.25,
          0.05,
        );
      part(g, w - 0.06, 0.6, 0.04, body, 0, h - 0.62, B + C - 0.05, 0.004);
    } else {
      const n = 2;
      const ph = (h - 0.03) / n;
      for (let i = 0; i < n; i++)
        part(g, w - 0.056, ph - 0.006, 0.02, fr, 0, 0.003 + i * ph, B + C - 0.01, 0.003);
      part(g, w * 0.4, 0.02, 0.025, mt, 0, h * 0.48, B + C + 0.012, 0.006);
    }
  },
  // Room divider: folding panels in a frame with fabric.
  screen(g, {w, d, h, color}) {
    const wood = color === 'oak' || color === 'walnut';
    const fab = wood ? mat(0xece6da, 0.95) : mat(hexOf(color), 0.95);
    const fr = wood ? mat(hexOf(color), 0.5) : mat(0x8a6e4e, 0.5);
    const n = w > 1.2 ? 4 : 3;
    const dz = Math.max(0.02, d - 0.05);
    const sx = w / n;
    const a = Math.atan2(dz, sx);
    const pl = Math.hypot(dz, sx) - 0.01;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + sx * (i + 0.5);
      const sg = i % 2 ? -1 : 1;
      const q = new THREE.Group();
      q.position.set(x, 0, 0);
      q.rotation.y = -sg * a;
      g.add(q);
      part(q, pl, h - 0.03, 0.022, fr, 0, 0.03, 0, 0.004);
      part(q, pl - 0.06, h - 0.15, 0.026, fab, 0, 0.09, 0, 0.002);
      for (const s2 of [-1, 1]) part(q, 0.03, 0.03, 0.06, fr, s2 * (pl / 2 - 0.04), 0, 0, 0.006);
    }
  },
  // Kitchen trolley: three basket tiers on posts, casters, jars on top.
  kitchenCart(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.4, 0.15);
    const dk = mat(0x2b2c2f, 0.4, 0.4);
    const y0 = 0.05;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        cyl(g, 0.01, h - y0, m, sx * (w / 2 - 0.015), y0, sz * (d / 2 - 0.015), {seg: 10});
        const wh = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), dk);
        wh.position.set(sx * (w / 2 - 0.03), 0.024, sz * (d / 2 - 0.03));
        g.add(wh);
      }
    for (const y of [y0 + 0.04, y0 + (h - y0) * 0.45, h - 0.09]) {
      part(g, w - 0.02, 0.008, d - 0.02, m, 0, y, 0, 0.002);
      for (const s2 of [-1, 1]) {
        part(g, w - 0.02, 0.07, 0.004, m, 0, y, s2 * (d / 2 - 0.012), 0.001);
        part(g, 0.004, 0.07, d - 0.02, m, s2 * (w / 2 - 0.012), y, 0, 0.001);
      }
    }
    for (let i = 0; i < 3; i++)
      cyl(g, 0.035, 0.09, transp(0xdfe8ec, 0.55), -w / 2 + 0.08 + i * 0.1, h - 0.082, 0, {seg: 16});
  },
  // Coffee machine: body, a group head with a spout, a drip tray with a cup, a display, a bean container on top.
  coffee(g, {w, d, h, color}) {
    const body = color === 'white' ? mat(0xf4f4f2, 0.3) : finish(color);
    const ch = CHROME();
    const dk = mat(0x15161a, 0.3);
    const zf = d * 0.35;
    part(g, w, h, d * 0.7, body, 0, 0, -d * 0.15, 0.02);
    part(g, w, h * 0.24, d * 0.3, body, 0, h * 0.76, zf, 0.02);
    part(g, w, 0.02, d * 0.3, body, 0, 0, zf, 0.006);
    part(g, w * 0.82, 0.02, d * 0.28, ch, 0, 0.02, zf, 0.004);
    cyl(g, 0.012, 0.04, ch, 0, h * 0.76 - 0.04, zf + 0.02, {seg: 12});
    cyl(g, 0.03, 0.06, mat(0xf6f4ef, 0.3), 0, 0.04, zf + 0.02, {rb: 0.025, seg: 18});
    part(g, w * 0.55, 0.035, 0.004, dk, 0, h * 0.85, d / 2 + 0.001, 0.004);
    cyl(g, w * 0.3, 0.05, transp(0x6b4a2e, 0.6, 0.2), 0, h, -d * 0.2, {seg: 24});
    powerSpots(g, {
      display: {x: 0, y: h * 0.85 + 0.0175, z: d / 2 + 0.003, w: w * 0.55, h: 0.035},
      displayText: '93°',
      steam: [0, 0.105, zf + 0.02],
      halo: [0, h * 0.85 + 0.0175, d / 2 + 0.006],
      haloColour: 0x8fe0ff,
    });
  },
  // Bidet: a bowl without a cistern, faucet at the back; floor-standing or wall-hung.
  bidet(g, {w, d, h, v, color}) {
    const cer = ceramic(color);
    const ch = CHROME();
    const wall = v === 'wall';
    const back = wall ? 0.12 : 0.05;
    const z0 = -d / 2 + back;
    const bl = d / 2 - z0;
    const zc = (z0 + d / 2) / 2;
    if (wall) {
      part(g, w, h + 0.1, back, mat(0xdedbd5, 0.7), 0, 0, -d / 2 + back / 2, 0.004);
      cyl(g, 0.5, 0.1, cer, 0, h - 0.2, zc, {rb: 0.32, sx: w * 0.96, sz: bl});
    } else {
      cyl(g, 0.5, 0.2, cer, 0, 0, zc + 0.02, {sx: w * 0.55, sz: bl * 0.6});
      cyl(g, 0.5, h - 0.28, cer, 0, 0.18, zc, {rb: 0.4, sx: w * 0.96, sz: bl});
    }
    const bowl = vessel(
      g,
      [
        [0.435, -0.102],
        [0.485, -0.015],
        [0.47, 0],
        [0.405, 0.003],
        [0.38, -0.006],
        [0.32, -0.055],
        [0.12, -0.087],
        [0, -0.087],
      ],
      cer,
    );
    bowl.scale.set(w, 1, bl);
    bowl.position.set(0, h, zc);
    drain(g, 0, h - 0.086, zc, 0.017);
    part(g, w * 0.8, 0.04, 0.08, cer, 0, h - 0.04, z0 + 0.04, 0.015);
    cyl(g, 0.014, 0.06, ch, 0, h, z0 + 0.04, {seg: 12});
    cyl(g, 0.01, 0.06, ch, 0, h + 0.055, z0 + 0.07, {axis: 'z', seg: 10});
  },
  // PC tower: case, a glass side panel with lighting inside, a button on the front.
  pcTower(g, {w, d, h, color}) {
    const c = tone(color, {white: 0xf2f2f0, black: 0x1e1f22});
    const m = mat(c, 0.4, 0.2);
    for (const sz of [-1, 1])
      part(g, w - 0.02, 0.02, 0.04, mat(0x111214, 0.5), 0, 0, sz * (d / 2 - 0.04), 0.006);
    part(g, w, h - 0.02, d, m, 0, 0.02, 0, 0.008);
    part(g, 0.004, h - 0.08, d - 0.08, transp(0x111214, 0.75, 0.05), w / 2 + 0.001, 0.05, 0, 0.002);
    part(g, 0.003, 0.006, d - 0.12, glow(0x8a7dff), w / 2 - 0.004, h - 0.09, 0, 0.001);
    part(g, 0.003, h - 0.16, 0.006, glow(0x5fd0ff), w / 2 - 0.004, 0.08, d / 2 - 0.08, 0.001);
    cyl(g, 0.01, 0.004, glow(0x9fe3ff), 0, h - 0.04, d / 2 + 0.001, {axis: 'z', seg: 16});
    powerSpots(g, {
      sideGlass: {x: w / 2 + 0.0035, y: 0.05 + (h - 0.08) / 2, z: 0, d: d - 0.09, h: h - 0.09},
      halo: [0, h - 0.04, d / 2 + 0.004],
      haloColour: 0x9fe3ff,
    });
    for (let y = 0.06; y < h * 0.6; y += 0.02)
      part(g, w * 0.6, 0.004, 0.002, mat(shade(c, 0.75), 0.5), 0, y, d / 2 + 0.001, 0.001);
  },
  // Printer / MFP: body, scanner lid, paper tray, output slot, panel.
  printer(g, {w, d, h, color}) {
    const c = tone(color, {black: 0x2a2b2e, white: 0xf1f1ef});
    const m = mat(c, 0.4);
    const dk = mat(0x2a2c30, 0.4);
    part(g, w, h * 0.78, d, m, 0, 0, 0, 0.015);
    part(g, w - 0.004, h * 0.22, d - 0.004, mat(shade(c, 0.94), 0.35), 0, h * 0.78, 0, 0.012);
    part(g, w - 0.02, 0.003, 0.002, dk, 0, h * 0.78, d / 2 + 0.001, 0.001);
    part(g, w * 0.7, 0.022, 0.004, dk, 0, h * 0.46, d / 2 + 0.001, 0.003);
    part(g, w * 0.55, 0.008, 0.1, m, 0, h * 0.4, d / 2 - 0.05, 0.003);
    part(g, w * 0.5, 0.004, 0.12, mat(0xffffff, 0.8), 0, h * 0.41, d / 2 - 0.06, 0.001);
    const pn = part(g, w * 0.28, 0.012, 0.07, dk, w * 0.28, h - 0.006, d / 2 - 0.045, 0.004);
    pn.rotation.x = 0.35;
    powerSpots(g, {
      strip: {x: -w * 0.3, y: h * 0.78 + 0.02, z: d / 2 - 0.0015, w: 0.012, h: 0.006},
      halo: [-w * 0.3, h * 0.78 + 0.02, d / 2 + 0.002],
      haloColour: 0x6fe08a,
    });
  },
  // Playpen: posts, soft rails, mesh on the sides, a pad and toys.
  playpen(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.55);
    const net = transp(0xf4f4f2, 0.45, 0.9);
    const pad = mat(PASTEL[3], 0.9);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) cyl(g, 0.022, h, m, sx * (w / 2 - 0.025), 0, sz * (d / 2 - 0.025), {seg: 12});
    for (const sz of [-1, 1]) {
      cyl(g, 0.022, w - 0.05, m, 0, h - 0.02, sz * (d / 2 - 0.025), {axis: 'x', seg: 12});
      part(g, w - 0.06, h - 0.08, 0.004, net, 0, 0.05, sz * (d / 2 - 0.025), 0.001);
    }
    for (const sx of [-1, 1]) {
      cyl(g, 0.022, d - 0.05, m, sx * (w / 2 - 0.025), h - 0.02, 0, {axis: 'z', seg: 12});
      part(g, 0.004, h - 0.08, d - 0.06, net, sx * (w / 2 - 0.025), 0.05, 0, 0.001);
    }
    part(g, w - 0.06, 0.05, d - 0.06, pad, 0, 0.01, 0, 0.02);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 14), mat(0xe96f4c, 0.5));
    b.position.set(-w * 0.2, 0.12, d * 0.1);
    g.add(b);
    for (let i = 0; i < 3; i++)
      part(
        g,
        0.07,
        0.07,
        0.07,
        mat(PASTEL[i], 0.5),
        w * 0.15 + i * 0.06,
        0.06 + (i === 2 ? 0.07 : 0),
        -d * 0.15 + (i === 2 ? -0.03 : 0),
        0.01,
      );
  },
  // Kids' play table: a rounded tabletop on colored legs, pencils.
  kidsTable(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.5);
    const T = 0.025;
    part(g, w, T, d, m, 0, h - T, 0, 0.03);
    let i = 0;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        cyl(g, 0.025, h - T, mat(PASTEL[i++], 0.55), sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06), {seg: 16});
    for (let k = 0; k < 3; k++) {
      const q = cyl(g, 0.005, 0.15, mat(ART[k], 0.5), -w * 0.15 + k * 0.025, h + 0.005, 0.05, {
        axis: 'x',
        seg: 8,
      });
      q.rotation.y = 0.3;
    }
    part(g, 0.2, 0.002, 0.28, mat(0xffffff, 0.8), w * 0.15, h, 0, 0.001);
  },
  ventGrille(g, {w, d, h, color}) {
    const shell = mat(tone(color, {white: 0xf4f4f2}), 0.38);
    part(g, w, h, d * 0.88, shell, 0, 0, -d * 0.06, 0.008);
    part(g, w * 0.91, h * 0.8, d * 0.06, mat(0x393e45), 0, h * 0.1, d * 0.41);
    const rows = Math.max(4, Math.round(h / 0.031));
    const pitch = (h * 0.8) / rows;
    for (let i = 0; i < rows; i++) {
      part(g, w * 0.92, pitch * 0.49, d * 0.09, shell, 0, h * 0.1 + pitch * (i + 0.25), d * 0.455, 0.002);
    }
  },
  extractor(g, {w, d, h, color, power}) {
    const shell = mat(tone(color, {white: 0xf5f5f4}), 0.29);
    const radius = Math.min(w, h) * 0.425;
    const bezel = mat(0x242d35, 0.33, 0.25);
    const satin = mat(0xa0acb3, 0.34, 0.5);
    part(g, w * 0.92, h * 0.92, d * 0.26, bezel, 0, h * 0.04, -d * 0.37, 0.012);
    part(g, w, h, d * 0.76, shell, 0, 0, -d * 0.04, Math.min(0.03, radius * 0.26));
    cyl(g, radius * 1.045, d * 0.065, bezel, 0, h / 2, d * 0.373, {axis: 'z', seg: 64});
    cyl(g, radius * 0.94, d * 0.02, mat(0x10161e), 0, h / 2, d * 0.412, {axis: 'z', seg: 64});
    const rotor = new THREE.Mesh(extractorBlades(radius * 0.94, d * 0.44), mat(0xb4c3ce, 0.34, 0.3));
    rotor.position.set(0, h / 2, d * 0.461);
    if (power) {
      movingGroup(g).add(rotor);
      powerSpots(g, {rotor});
    } else g.add(rotor);
    cyl(g, radius * 0.26, d * 0.07, bezel, 0, h / 2, d * 0.464, {axis: 'z', seg: 40});
    cyl(g, radius * 0.19, d * 0.012, satin, 0, h / 2, d * 0.496, {axis: 'z', seg: 40});
    const trim = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.05, radius * 0.021, 6, 64), satin);
    trim.position.set(0, h / 2, d * 0.398);
    g.add(trim);
  },
  dehumidifier(g, {w, d, h, color}) {
    const shell = mat(tone(color, {white: 0xf3f3f0}), 0.32);
    const glass = mat(0x101d26, 0.18, 0.22);
    const recess = mat(0x10161c, 0.46);
    const satin = mat(0x677a85, 0.33, 0.5);
    const radius = Math.min(w, d, h) * 0.105;
    // A recessed foot and a removable lower tank. Its sight glass has no invented water level.
    part(g, w * 0.9, h * 0.065, d * 0.9, recess, 0, 0, 0, radius * 0.55);
    part(g, w, h * 0.25, d, shell, 0, h * 0.03, 0, radius);
    part(g, w * 0.94, h * 0.09, d * 0.94, satin, 0, h * 0.24, 0, radius);
    part(g, w * 0.055, h * 0.137, d * 0.04, glass, 0, h * 0.083, d * 0.487, w * 0.02);
    part(g, w, h * 0.246, d, shell, 0, h * 0.282, 0, radius * 0.66);
    // Vertical intake slots, with the air arriving at the centre of the grille.
    for (let i = -12; i <= 12; i++) {
      part(g, w * 0.014, h * 0.138, d * 0.025, recess, i * w * 0.032, h * 0.334, d * 0.493, 0.003);
    }
    // Smoked glass wraps over the top, so the display can be read from above the plan too.
    part(g, w * 0.972, h * 0.09, d * 0.972, satin, 0, h * 0.49, 0, radius * 0.6);
    part(g, w, h * 0.464, d, glass, 0, h * 0.536, 0, radius);
    part(g, w * 0.78, h * 0.014, d * 0.26, recess, 0, h * 0.988, -d * 0.244, 0.004);
    for (let i = 0; i < 5; i++) {
      part(g, w * 0.75, h * 0.008, d * 0.021, satin, 0, h * 0.998, d * (i * 0.047 - 0.338), 0.002);
    }
  },
  // Humidifier: base, a transparent water tank, a lid with a mist outlet, a puff of mist.
  humidifier(g, p) {
    const {w, d, h, color} = p;
    const wh = mat(tone(color, {white: 0xf6f6f4}), 0.3);
    const r = Math.min(w, d) / 2;
    const baseHeight = h * HUMIDIFIER_BASE_HEIGHT;
    const tankHeight = h * HUMIDIFIER_TANK_HEIGHT;
    cyl(g, r, baseHeight, wh, 0, 0, 0, {seg: 36});
    cyl(g, r * HUMIDIFIER_TANK_RADIUS, tankHeight, transp(0xcfe6f2, 0.5), 0, baseHeight, 0, {seg: 36});
    cyl(g, r * 0.86, h * 0.36, transp(0x9fd0ea, 0.35), 0, h * 0.33, 0, {seg: 32});
    cyl(g, r * 0.8, h * 0.12, wh, 0, baseHeight + tankHeight, 0, {rb: r * 0.9, seg: 32});
    cyl(g, 0.016, 0.03, mat(0x2b2c2f, 0.4), 0, h * 0.94, 0, {seg: 12});
    part(g, 0.03, 0.006, 0.002, glow(0x7fd9ff), 0, h * 0.16, r + 0.001, 0.001);
    // on a switch, its mist rises only while it is on (D-147)
    if (p.power) {
      powerSpots(g, {steam: [0, h * 0.97, 0], halo: [0, h * 0.16, r + 0.004], haloColour: 0x7fd9ff});
      return;
    }
    for (const [y, s2] of [
      [0.08, 0.05],
      [0.15, 0.07],
      [0.23, 0.06],
    ]) {
      const q = new THREE.Mesh(new THREE.SphereGeometry(s2, 12, 10), transp(0xffffff, 0.18, 0.9));
      q.position.set(0.01, h + y, 0);
      g.add(q);
    }
  },
  // Floor fan: base, pole, motor, a ring-and-spoke guard, blades.
  fan(g, p) {
    const {w, d, h, color} = p;
    const m = color === 'black' ? mat(0x232427, 0.4, 0.2) : mat(tone(color, {white: 0xf3f3f1}), 0.4);
    const cg = mat(tone(color, {black: 0x2b2c2f, white: 0xdedfdd}), 0.35, 0.4);
    const r = Math.min(w / 2 - 0.01, 0.2);
    const hy = h - r - 0.01;
    const z = 0.04;
    cyl(g, Math.min(w, d) * 0.42, 0.03, m, 0, 0, 0, {seg: 36});
    cyl(g, 0.015, hy - 0.05, m, 0, 0.03, 0, {seg: 12});
    cyl(g, 0.06, 0.13, m, 0, hy, -0.04, {axis: 'z', seg: 24});
    for (const zz of [z + 0.04, z - 0.03]) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.004, 6, 48), cg);
      t.position.set(0, hy, zz);
      g.add(t);
    }
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      rod(g, [0, hy, z + 0.045], [Math.cos(a) * r, hy + Math.sin(a) * r, z + 0.04], 0.0018, cg, 4);
    }
    // on a switch the blades turn while it is on (D-147): then they are a part of their own, round the hub
    const rotor = new THREE.Group();
    rotor.position.set(0, hy, z);
    if (p.power) {
      movingGroup(g).add(rotor);
      powerSpots(g, {rotor});
    } else g.add(rotor);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), transp(0xbfd8e6, 0.7, 0.3));
      b.scale.set(r * 0.42, r * 0.18, 0.008);
      const a = (i * Math.PI * 2) / 3;
      b.rotation.z = a;
      b.position.set(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, 0);
      rotor.add(b);
    }
    cyl(g, 0.03, 0.03, m, 0, hy, z + 0.01, {axis: 'z', seg: 16});
  },
  // Picture: a frame, a mat and an abstract composition; poster — a thin frame, the print fills the whole area.
  picture(g, {w, d, h, color, v, printRGB}) {
    const fr = sideM(color);
    const F = v === 'poster' ? 0.012 : Math.min(0.04, w * 0.07);
    const T = d;
    const k = Math.round(w * 7 + h * 11) % ART.length;
    const A = (i: number): THREE.MeshStandardMaterial => mat(ART[(k + i) % ART.length], 0.7);
    if (v === 'diptych' || v === 'triptych') {
      const count = v === 'diptych' ? 2 : 3;
      const gap = Math.min(w * 0.04, 0.05);
      const width = (w - gap * (count - 1)) / count;
      const border = Math.min(0.02, width * 0.07, h * 0.07);
      for (let i = 0; i < count; i++)
        part(g, width, h, T, fr, (i - (count - 1) / 2) * (width + gap), 0, 0, 0.003);
      hangPrint(
        g,
        v === 'diptych' ? 'sea' : 'alpine',
        width - 2 * border,
        h - 2 * border,
        T / 2 + 0.001,
        h / 2,
        printRGB,
        count,
        width + gap,
      );
      return;
    }
    part(g, w, h, T, fr, 0, 0, 0, 0.003);
    const iw = w - 2 * F;
    const ih = h - 2 * F;
    const z = T / 2 + 0.001;
    if (validPrint(printRGB) || v === 'alpine' || v === 'sea' || v === 'arches') {
      part(g, iw, ih, 0.002, mat(0xf7f3ea), 0, F, z, 0.0005);
      hangPrint(g, v ?? 'art', iw * 0.89, ih * 0.89, z + 0.0015, h / 2, printRGB);
      return;
    }
    if (v === 'botanical') {
      part(g, iw, ih, 0.002, mat(0xf2ede2, 0.85), 0, F, z, 0.0005);
      const G = [0x56704a, 0x7b9160, 0x445c3b, 0x8fa070];
      const r = seeded(k * 97 + Math.round(w * 100));
      const cx = 0;
      const base = F + ih * 0.1;
      const top = F + ih * 0.88;
      part(g, 0.004, top - base, 0.001, mat(0x5a5a3e, 0.8), cx, base, z + 0.0015, 0.0004);
      const n = 7 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) {
        const u = (i + 1) / (n + 1);
        const y = base + (top - base) * u;
        const s2 = i % 2 ? 1 : -1;
        const L = Math.min(iw * 0.36, ih * 0.16) * (1.15 - u * 0.45);
        const lf = new THREE.Mesh(new THREE.CircleGeometry(1, 20), mat(G[Math.floor(r() * G.length)], 0.8));
        lf.scale.set(L, L * 0.36, 1);
        lf.rotation.z = s2 * (0.5 + r() * 0.35);
        lf.position.set(cx + s2 * L * 0.85, y, z + 0.002 + i * 0.0002);
        g.add(lf);
      }
      const tipL = Math.min(iw * 0.14, ih * 0.08);
      const tip = new THREE.Mesh(new THREE.CircleGeometry(1, 20), mat(G[0], 0.8));
      tip.scale.set(tipL * 0.4, tipL, 1);
      tip.position.set(cx, top, z + 0.0035);
      g.add(tip);
    } else if (v === 'poster') {
      part(g, iw, ih, 0.002, A(4), 0, F, z, 0.0005);
      part(g, iw, ih * 0.45, 0.002, A(1), 0, F, z + 0.0005, 0.0005);
      cyl(g, Math.min(iw, ih) * 0.2, 0.002, A(0), iw * 0.15, F + ih * 0.62, z + 0.001, {axis: 'z', seg: 40});
      part(g, iw * 0.7, 0.01, 0.002, A(5), 0, F + ih * 0.12, z + 0.001, 0.0005);
    } else {
      part(g, iw, ih, 0.003, mat(0xf6f4ef, 0.8), 0, F, z, 0.0005);
      const aw = iw - 0.08;
      const ah = ih - 0.08;
      part(g, aw, ah, 0.002, A(4), 0, F + 0.04, z + 0.002, 0.0005);
      part(g, aw * 0.5, ah * 0.6, 0.002, A(1), -aw * 0.18, F + 0.04 + ah * 0.1, z + 0.003, 0.0005);
      cyl(g, Math.min(aw, ah) * 0.18, 0.002, A(0), aw * 0.18, F + 0.04 + ah * 0.7, z + 0.004, {
        axis: 'z',
        seg: 40,
      });
      part(g, aw * 0.8, ah * 0.04, 0.002, A(2), 0, F + 0.04 + ah * 0.25, z + 0.005, 0.0005);
    }
  },
  // Wall mirror: an arch or a circle in a slim frame of brass, black steel or wood, or a rectangle in a deep carved moulding
  // (neoclassic, brass by default as gilt). The glass sits a little back in the frame and shows the room's light (the scene's
  // environment), as a mirror does.
  mirror(g, {w, d, h, v, color}) {
    const frame = color === 'brass' ? brass() : color === 'black' ? blackSteel() : mat(hexOf(color), 0.45);
    const glass = silver;
    if (v === 'round' || v === 'arch') {
      const radius = v === 'round' ? Math.min(w, h) / 2 : w / 2;
      const outline = (inset: number): THREE.Shape =>
        v === 'round' ? circleOutline(radius - inset, h / 2) : archOutline(w, h, inset);
      const rim = MIRROR.slimFrame;
      const ring = outline(0);
      ring.holes.push(outline(rim));
      addFlat(
        g,
        new THREE.ExtrudeGeometry(ring, {depth: d, bevelEnabled: false, curveSegments: 48}),
        frame,
        -d / 2,
      );
      addFlat(g, new THREE.ShapeGeometry(outline(rim - 0.002), 48), glass, -d / 2 + d * MIRROR.glassBack);
      return;
    }
    // carved: a moulded frame (its bevels round it over), a fine bead inside it, the glass in the middle
    const border = Math.min(MIRROR.carvedFrame, w * 0.14, h * 0.14);
    const round = border * 0.3;
    const moulding = rectOutline(w / 2 - round, h - round, round);
    // the bevels grow the outline by `round` and shrink the hole by as much: drawn that much in, the frame is border wide
    moulding.holes.push(rectOutline(w / 2 - border + round, h - border + round, border - round));
    const carved = new THREE.ExtrudeGeometry(moulding, {
      depth: d - 2 * round,
      bevelEnabled: true,
      bevelThickness: round,
      bevelSize: round,
      bevelSegments: 4,
    });
    addFlat(g, carved, frame, -d / 2 + round);
    const beadWidth = 0.012;
    const bead = rectOutline(w / 2 - border, h - border, border);
    bead.holes.push(rectOutline(w / 2 - border - beadWidth, h - border - beadWidth, border + beadWidth));
    addFlat(g, new THREE.ExtrudeGeometry(bead, {depth: d * 0.7, bevelEnabled: false}), frame, -d / 2);
    addFlat(
      g,
      new THREE.ShapeGeometry(rectOutline(w / 2 - border - 0.004, h - border - 0.004, border + 0.004)),
      glass,
      -d / 2 + d * 0.35,
    );
  },
  // Piano. Upright: a tall case with a lid, side cheeks holding the keybed, 52 white and 36 black keys, a dark name board over them,
  // a kick board with three brass pedals, toe blocks. Digital: a slim case on two side panels, the keyboard, a music rest, a pedal bar.
  piano(g, {w, d, h, color, v = 'upright'}) {
    const c = hexOf(color);
    const gloss = color === 'black' || color === 'white';
    const body = mat(c, gloss ? 0.16 : 0.45);
    const dk = mat(shade(c, 0.62), gloss ? 0.2 : 0.5);
    const ivory = mat(0xf4f1ea, 0.35);
    const ebony = mat(0x141416, 0.22);
    const brass = mat(0xc9a65a, 0.25, 0.8);
    const kd = 0.15;
    const kw = Math.min(w - 0.12, 1.25);
    const ky = v === 'digital' ? h - 0.12 : 0.72;
    const keys = (z0: number): void => {
      part(g, kw, 0.022, kd, ivory, 0, ky, z0 + kd / 2, 0.002);
      const wk = kw / 52;
      for (let i = 0; i < 52; i++)
        if (i)
          part(
            g,
            0.0015,
            0.0225,
            kd - 0.004,
            mat(0xc9c5bc, 0.5),
            -kw / 2 + i * wk,
            ky + 0.0003,
            z0 + kd / 2 + 0.002,
            0.0003,
          );
      for (let i = 0; i < 51; i++) {
        const n = (i + 5) % 7;
        if (n === 2 || n === 6) continue;
        part(g, wk * 0.56, 0.018, 0.09, ebony, -kw / 2 + (i + 1) * wk, ky + 0.02, z0 + 0.045, 0.002);
      }
    };
    if (v === 'digital') {
      for (const sx of [-1, 1])
        part(g, 0.03, ky - 0.02, d - 0.04, body, sx * (w / 2 - 0.015), 0, -0.02, 0.004);
      part(g, w, 0.1, d, body, 0, ky - 0.1, 0, 0.006);
      part(g, w, 0.05, d - kd - 0.02, body, 0, ky, -d / 2 + (d - kd - 0.02) / 2, 0.006);
      keys(d / 2 - kd - 0.01);
      const r = part(g, w * 0.62, 0.24, 0.015, dk, 0, ky + 0.05, -d / 2 + 0.08, 0.004);
      r.rotation.x = -0.18;
      part(g, w - 0.06, 0.012, 0.25, body, 0, 0.1, -0.06, 0.003);
      part(g, 0.3, 0.03, 0.12, mat(0x1d1e20, 0.5), 0, 0, d / 2 - 0.12, 0.006);
      return;
    }
    const cd = d - kd - 0.035;
    const zf = -d / 2 + cd;
    part(g, w, h - 0.03, cd, body, 0, 0, -d / 2 + cd / 2, 0.008);
    part(g, w + 0.02, 0.03, cd + 0.03, body, 0, h - 0.03, -d / 2 + cd / 2 + 0.005, 0.006);
    part(g, w - 0.12, h - ky - 0.32, 0.012, dk, 0, ky + 0.2, zf + 0.004, 0.004); // the upper front panel, a shade darker
    part(g, kw, 0.07, 0.012, dk, 0, ky + 0.03, zf + 0.006, 0.003);
    keys(zf + 0.01);
    part(g, w, 0.06, kd + 0.035, body, 0, ky - 0.06, zf + (kd + 0.035) / 2, 0.006); // the keybed under the keys
    for (const sx of [-1, 1]) {
      part(g, 0.05, 0.36, kd + 0.035, body, sx * (w / 2 - 0.025), ky - 0.27, zf + (kd + 0.035) / 2, 0.008);
      part(g, 0.05, ky - 0.27, 0.06, body, sx * (w / 2 - 0.025), 0, d / 2 - 0.03, 0.006);
    }
    part(g, w - 0.1, ky - 0.1, 0.012, dk, 0, 0.04, zf + 0.007, 0.004);
    for (const x of [-0.11, 0, 0.11]) cyl(g, 0.011, 0.09, brass, x, 0.07, zf + 0.05, {axis: 'z', seg: 12});
  },
  // A grand piano seen from above: the keyboard at the front (+z), the case behind it with its long straight side on the left
  // and the bent side curving in from the right to the rounded tail at the back; the case on three tapered legs with brass
  // casters, the lyre and its three pedals under the keys, the lid closed with the music desk standing on it.
  grandPiano(g, {w, d, h, color}) {
    const c = hexOf(color);
    const gloss = color === 'black' || color === 'white';
    const body = mat(c, gloss ? 0.14 : 0.42);
    const dk = mat(shade(c, 0.62), gloss ? 0.2 : 0.5);
    const ivory = mat(0xf4f1ea, 0.35);
    const ebony = mat(0x141416, 0.22);
    const brass = mat(0xc9a65a, 0.25, 0.8);
    const keyDepth = 0.15;
    const keysWidth = w - 0.14;
    const keysTop = 0.72;
    const caseBottom = 0.6;
    const lid = 0.025;
    const caseFront = d / 2 - keyDepth - 0.03;
    // The case's outline in the extruded shape's plane: x as on the plan, y pointing to the back (the world's -z).
    const front = -caseFront;
    const tail = d / 2;
    const length = tail - front;
    const outline = new THREE.Shape();
    outline.moveTo(-w / 2, front);
    outline.lineTo(w / 2, front);
    outline.lineTo(w / 2, front + 0.18 * length);
    outline.bezierCurveTo(
      w / 2,
      front + 0.55 * length,
      -0.08 * w,
      front + 0.5 * length,
      -0.12 * w,
      front + 0.86 * length,
    );
    outline.quadraticCurveTo(-0.16 * w, tail, -0.32 * w, tail);
    outline.quadraticCurveTo(-w / 2, tail, -w / 2, tail - 0.18 * w);
    outline.closePath();
    const slab = (bottom: number, thickness: number, material: THREE.Material): THREE.Mesh => {
      const geometry = new THREE.ExtrudeGeometry(outline, {
        depth: thickness,
        bevelEnabled: false,
        curveSegments: 32,
      });
      geometry.rotateX(-Math.PI / 2);
      return box(g, geometry, material, 0, bottom, 0);
    };
    slab(caseBottom, h - lid - caseBottom, body);
    slab(h - lid, lid, dk);
    // The keyboard: its bed and cheeks in front of the case, the keys on it, the fallboard behind them.
    const keysFront = caseFront + keyDepth + 0.03;
    part(g, w, 0.07, keysFront - caseFront, body, 0, keysTop - 0.07, (caseFront + keysFront) / 2, 0.006);
    for (const side of [-1, 1])
      part(
        g,
        0.06,
        0.1,
        keyDepth + 0.03,
        body,
        side * (w / 2 - 0.03),
        keysTop - 0.02,
        caseFront + (keyDepth + 0.03) / 2,
        0.008,
      );
    part(g, keysWidth, 0.022, keyDepth, ivory, 0, keysTop, caseFront + 0.015 + keyDepth / 2, 0.002);
    const whiteKey = keysWidth / 52;
    for (let i = 1; i < 52; i++)
      part(
        g,
        0.0015,
        0.0225,
        keyDepth - 0.004,
        mat(0xc9c5bc, 0.5),
        -keysWidth / 2 + i * whiteKey,
        keysTop + 0.0003,
        caseFront + 0.015 + keyDepth / 2 + 0.002,
        0.0003,
      );
    for (let i = 0; i < 51; i++) {
      const note = (i + 5) % 7;
      if (note === 2 || note === 6) continue;
      part(
        g,
        whiteKey * 0.56,
        0.018,
        0.09,
        ebony,
        -keysWidth / 2 + (i + 1) * whiteKey,
        keysTop + 0.02,
        caseFront + 0.015 + 0.045,
        0.002,
      );
    }
    part(g, keysWidth, h - lid - keysTop - 0.04, 0.02, dk, 0, keysTop + 0.03, caseFront - 0.005, 0.003);
    // The music desk standing on the closed lid, leaning back.
    const desk = part(g, w * 0.55, 0.26, 0.015, dk, 0, h, caseFront - 0.22, 0.004);
    desk.rotation.x = -0.22;
    // Three tapered legs with brass casters: two under the keyboard's ends, one under the tail.
    const legs: Array<[number, number]> = [
      [-w / 2 + 0.1, caseFront - 0.08],
      [w / 2 - 0.1, caseFront - 0.08],
      [-0.2 * w, -d / 2 + 0.25],
    ];
    for (const [x, z] of legs) {
      cyl(g, 0.055, caseBottom - 0.05, body, x, 0.05, z, {rb: 0.035, seg: 20});
      cyl(g, 0.03, 0.05, brass, x, 0, z, {seg: 16});
    }
    // The lyre: two posts from the keybed down to the pedal box, three brass pedals in front of it.
    for (const x of [-0.06, 0.06])
      part(g, 0.025, keysTop - 0.07 - 0.1, 0.025, body, x, 0.1, caseFront - 0.05, 0.006);
    part(g, 0.24, 0.1, 0.1, body, 0, 0, caseFront - 0.05, 0.01);
    for (const x of [-0.06, 0, 0.06]) part(g, 0.025, 0.012, 0.09, brass, x, 0.04, caseFront + 0.03, 0.004);
  },
  // Staircase (D-145): a straight flight rising from the front (+z) to the back, steps ~18 cm high. Solid: steps closed down to
  // the floor in white with treads in the color, a wooden handrail on white balusters; open: floating treads on black steel
  // stringers and a black rail. The rail is on the right (mirrored: the left).
  stairs(g, {w, d, h, color, v = 'solid', hollow}) {
    staircase(g, {w, d, h, color, open: v === 'open', shape: 'straight', hollow});
  },
  // An L-shaped staircase (a quarter turn): up the left arm from the front, a square landing in the back corner, on along the
  // back to the right (mirrored: the other way round). Its footprint is the catalog's L (foot).
  stairsL(g, {w, d, h, color, v = 'solid', hollow}) {
    const arms = lArms({model: 'stairsL', w, d});
    staircase(g, {w, d, h, color, open: v === 'open', shape: 'L', arms, hollow});
  },
  // A U-shaped staircase (a half turn): up the left half from the front, a landing across the back, back towards the front up
  // the right half.
  stairsU(g, {w, d, h, color, v = 'solid', hollow}) {
    staircase(g, {w, d, h, color, open: v === 'open', shape: 'U', hollow});
  },
  // A spiral staircase: up from the front of its left side, round by the back, one turn (mirrored: the other way round).
  stairsSpiral(g, {w, d, h, color, v = 'solid'}) {
    spiralStaircase(g, {w, d, h, color, open: v === 'open'});
  },
  // Stair railing (D-145): a handrail in the color on posts at the ends and about every 1.2 m, a bottom rail, and between them white
  // spindles (spindles), glass panels in steel clamps (glass) or thin black bars (bars). See-through: the stairs show through it.
  balustrade(g, {w, d, h, color, v = 'spindles'}) {
    const handrail = mat(hexOf(color), 0.45);
    const white = mat(0xeeebe6, 0.6);
    const steel = mat(0x26272a, 0.4, 0.45);
    const posts = v === 'spindles' ? white : steel;
    const thick = Math.min(d, 0.06);
    const railHeight = 0.045;
    const spans = Math.max(1, Math.round(w / 1.2));
    const span = w / spans;
    const post = Math.min(0.06, d);
    part(g, w, railHeight, Math.max(thick, 0.05), handrail, 0, h - railHeight, 0, 0.012);
    for (let i = 0; i <= spans; i++) {
      const x = Math.min(w / 2 - post / 2, Math.max(-w / 2 + post / 2, -w / 2 + i * span));
      part(g, post, h - railHeight, post, posts, x, 0, 0, 0.004);
    }
    if (v === 'glass') {
      const clamp = mat(0xb8bcc0, 0.25, 0.85);
      for (let i = 0; i < spans; i++) {
        const x0 = -w / 2 + i * span + post / 2 + 0.03;
        const x1 = -w / 2 + (i + 1) * span - post / 2 - 0.03;
        if (x1 - x0 < 0.05) continue;
        glass(part(g, x1 - x0, h - railHeight - 0.14, 0.012, GLASS, (x0 + x1) / 2, 0.08, 0, 0.002));
        for (const x of [x0 + 0.01, x1 - 0.01])
          for (const y of [0.14, h - railHeight - 0.16]) part(g, 0.03, 0.05, 0.03, clamp, x, y, 0, 0.004);
      }
      return;
    }
    part(g, w, 0.04, Math.max(thick * 0.7, 0.03), posts, 0, 0.05, 0, 0.006);
    // spindles about every 11 cm (under the 12 cm a child's head must not pass), bars every 10 cm
    const gap = v === 'bars' ? 0.1 : 0.11;
    const size = v === 'bars' ? 0.014 : 0.03;
    const count = Math.max(1, Math.floor(w / gap));
    for (let i = 1; i < count; i++) {
      const x = -w / 2 + (i * w) / count;
      part(g, size, h - railHeight - 0.09, size, posts, x, 0.09, 0, 0.002);
    }
  },
  // Aquarium on a stand: a stand with doors, a glass tank with water, substrate, plants, stones, fish, a lid with lighting.
  aquarium(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.5);
    const ch = h * 0.55;
    const th = h - ch - 0.06;
    const dk = mat(shade(c, 0.7));
    part(g, w, ch, d, m, 0, 0, 0, 0.006);
    for (const s2 of [-1, 1])
      part(g, w / 2 - 0.012, ch - 0.06, 0.016, mat(shade(c, 1.05), 0.5), (s2 * w) / 4, 0.03, d / 2, 0.003);
    glass(part(g, w, th, d, GLASS, 0, ch, 0, 0.004));
    const wt = part(g, w - 0.02, th * 0.86, d - 0.02, transp(0x4fa3c7, 0.3, 0.05), 0, ch + 0.01, 0, 0.002);
    wt.castShadow = false;
    part(g, w - 0.02, 0.04, d - 0.02, mat(0xd8c49a, 0.95), 0, ch + 0.005, 0, 0.01);
    const pl = mat(0x4d7a43, 0.7);
    const pl2 = mat(0x6b9655, 0.7);
    for (let i = 0; i < 9; i++) {
      const x = -w / 2 + 0.08 + (i * (w - 0.16)) / 8;
      for (let j = 0; j < 3; j++)
        leaf(
          g,
          j % 2 ? pl : pl2,
          [x, ch + 0.04, -d / 2 + 0.08 + (i % 3) * 0.04],
          [(j - 1) * 0.25, 1, 0],
          th * (0.4 + (0.35 * ((i * 7 + j) % 3)) / 2),
          0.012,
        );
    }
    for (const [x, s2] of [
      [0.2, 0.05],
      [-0.1, 0.035],
      [0.32, 0.03],
    ]) {
      const q = new THREE.Mesh(new THREE.SphereGeometry(s2, 10, 8), mat(0x8a8d91, 0.8));
      q.scale.y = 0.6;
      q.position.set(x * w, ch + 0.05, 0.05);
      g.add(q);
    }
    for (const [x, y, c2] of [
      [-0.15, 0.45, 0xff8a3d],
      [0.1, 0.6, 0xffc46b],
      [0.25, 0.35, 0xe96f4c],
    ]) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), mat(c2, 0.4));
      f.scale.set(0.025, 0.012, 0.008);
      f.position.set(x * w, ch + th * y, 0.02);
      g.add(f);
    }
    part(g, w, 0.06, d, dk, 0, h - 0.06, 0, 0.006);
    part(g, w - 0.06, 0.006, d * 0.4, glow(0xe8f6ff), 0, h - 0.064, 0, 0.002);
    powerSpots(g, {tank: {x: 0, y: ch + 0.01 + th * 0.43, z: 0, w: w - 0.03, h: th * 0.86, d: d - 0.02}});
  },
  // Cat tree: base, sisal-wrapped posts, shelves, a cubby with an entrance, a bed on top, a toy on a string.
  catTree(g, {w, d, h, color}) {
    const fab = mat(hexOf(color), 0.95);
    const sis = mat(0xcbb48a, 0.95);
    const dk = mat(0x1b1c1e, 0.6);
    part(g, w, 0.05, d, fab, 0, 0, 0, 0.015);
    const p1 = [-w * 0.25, -d * 0.22];
    const p2 = [w * 0.24, d * 0.2];
    const hm = h * 0.55;
    cyl(g, 0.045, hm - 0.05, sis, p1[0], 0.05, p1[1], {seg: 18});
    cyl(g, 0.045, h - 0.12 - 0.05, sis, p2[0], 0.05, p2[1], {seg: 18});
    for (let y = 0.1; y < h - 0.15; y += 0.05) {
      for (const [px, pz, top] of [
        [...p1, hm],
        [...p2, h - 0.12],
      ])
        if (y < top) {
          const t = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.004, 4, 24), mat(0xb9a175, 0.95));
          t.rotation.x = Math.PI / 2;
          t.position.set(px, y, pz);
          g.add(t);
        }
    }
    part(g, w * 0.6, 0.03, d * 0.55, fab, p1[0] + w * 0.1, hm, p1[1] + d * 0.05, 0.01);
    cyl(g, Math.min(w, d) * 0.24, 0.035, fab, p2[0], h - 0.12, p2[1], {seg: 28});
    const t = new THREE.Mesh(new THREE.TorusGeometry(Math.min(w, d) * 0.21, 0.03, 8, 28), fab);
    t.rotation.x = Math.PI / 2;
    t.position.set(p2[0], h - 0.06, p2[1]);
    g.add(t);
    part(g, 0.3, 0.26, 0.3, fab, w * 0.18, 0.05, -d * 0.18, 0.04);
    cyl(g, 0.07, 0.004, dk, w * 0.18, 0.18, -d * 0.18 + 0.151, {axis: 'z', seg: 20});
    cyl(g, 0.002, 0.2, mat(0xdddddd, 0.8), p1[0] + w * 0.3, hm - 0.2, p1[1] + d * 0.25, {seg: 4});
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), mat(0xe96f4c, 0.5));
    b.position.set(p1[0] + w * 0.3, hm - 0.22, p1[1] + d * 0.25);
    g.add(b);
  },
  // Pet bed: a soft bolster and a cushion; round (an oval sized to fit) or rectangular with a low entrance at the front.
  petBed(g, {w, d, h, color, v}) {
    const M = softMats(color);
    if (v === 'rect') {
      part(g, w, h * 0.4, d, M.frame, 0, 0, 0, 0.03);
      part(g, w, h * 0.6, 0.1, M.fab, 0, h * 0.4, -d / 2 + 0.05, 0.04);
      for (const s2 of [-1, 1])
        part(g, 0.1, h * 0.6, d - 0.1, M.fab, s2 * (w / 2 - 0.05), h * 0.4, 0.05, 0.04);
      part(g, w - 0.2, h * 0.2, 0.08, M.fab, 0, h * 0.4, d / 2 - 0.04, 0.03);
      part(g, w - 0.2, h * 0.25, d - 0.18, M.cush, 0, h * 0.35, 0, 0.05);
    } else {
      cyl(g, 0.5, h * 0.35, M.frame, 0, 0, 0, {sx: w, sz: d, seg: 40});
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.09, 12, 40), M.fab);
      t.rotation.x = Math.PI / 2;
      t.scale.set(w, d, (h / 0.18) * 0.7);
      t.position.y = h * 0.62;
      t.castShadow = true;
      g.add(t);
      cyl(g, 0.5, h * 0.25, M.cush, 0, h * 0.3, 0, {sx: w * 0.72, sz: d * 0.72, seg: 40});
    }
  },
  // Wall bars: two uprights at the wall, rungs every 25 cm; with a pull-up bar — brackets forward and a bar.
  wallBars(g, {w, d, h, color, v}) {
    const c = hexOf(color);
    const m = mat(c, 0.5);
    const mt = mat(0x2b2c2f, 0.4, 0.5);
    const z = -d / 2 + 0.05;
    for (const s2 of [-1, 1]) {
      part(g, 0.045, h, 0.07, m, s2 * (w / 2 - 0.0225), 0, z, 0.008);
      for (const y of [0.3, h - 0.3])
        part(g, 0.06, 0.06, 0.03, mt, s2 * (w / 2 - 0.0225), y, -d / 2 + 0.015, 0.006);
    }
    for (let y = 0.2; y < h - 0.05; y += 0.25) cyl(g, 0.016, w - 0.09, m, 0, y, z, {axis: 'x', seg: 14});
    if (v !== 'plain') {
      const y = h - 0.12;
      for (const s2 of [-1, 1])
        rod(g, [s2 * (w / 2 - 0.0225), y, z], [s2 * (w / 2 - 0.0225), y, d / 2 - 0.04], 0.016, mt);
      cyl(g, 0.016, w - 0.02, mt, 0, y, d / 2 - 0.04, {axis: 'x', seg: 14});
      for (const s2 of [-1, 1])
        cyl(g, 0.022, 0.12, mat(0x1b1c1e, 0.8), s2 * (w / 2 - 0.12), y, d / 2 - 0.04, {axis: 'x', seg: 12});
    }
  },
  // Custom item: a block with rounded edges or a cylinder (an oval sized to fit) — for anything not in the catalog.
  custom(g, {w, d, h, color, v}) {
    const m = finish(color === 'steel' ? 'steel' : color);
    if (v === 'cyl') cyl(g, 0.5, h, m, 0, 0, 0, {sx: w, sz: d, seg: 40});
    else part(g, w, h, d, m, 0, 0, 0, Math.min(0.015, w / 4, d / 4, h / 4));
  },
  // ---------- house: utilities, garage, outdoors ----------
  // The smoked fascia wraps around the porcelain front to the service joint on each side.
  gasBoiler(g, item) {
    const {w, d, h, v, color} = item;
    const {base, top, band, y, knob, knobX} = boilerDimensions(w, h, v);
    const enamelled = vertexPainted(0.28);
    const steel = mat(0xd0cfcd, 0.28, 0.58);
    const shadow = new THREE.Color(0x24262a);
    const casing = mat(tone(color, {white: 0xc6c8c8, black: 0x414247, steel: 0x72777c}), 0.4, 0.18);
    const joint = d / 2 - 2 * BOILER_CORNER;
    // The folded cover has a broad radius at the front and a tight return at the chassis.
    const cover = part(
      g,
      w,
      top - base,
      3 * BOILER_CORNER,
      enamelled,
      0,
      base,
      d / 2 - 1.5 * BOILER_CORNER,
      BOILER_CORNER,
    );
    const {position} = cover.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const z = position.getZ(i);
      if (z < -BOILER_CORNER / 2) position.setZ(i, -BOILER_CORNER / 2 + (z + BOILER_CORNER / 2) * 0.1);
    }
    // A shallow vertical falloff keeps the broad enamel face legible in the unlit plan.
    const highlight = new THREE.Color(tone(color, {white: 0xfffefa, steel: 0xbac1c7, black: 0x43464b}));
    const lowlight = highlight.clone().multiplyScalar(color === 'white' ? 0.84 : 0.5);
    paintAlong(
      cover.geometry,
      lowlight,
      highlight,
      i => 0.5 + position.getY(i) / (top - base) - (0.2 * position.getX(i)) / w,
    );
    const bodyDepth = d / 2 + joint;
    const chassis = new RoundedBoxGeometry(w - 0.01, top - base - 0.008, bodyDepth, 1, 0.008);
    box(g, chassis, casing, 0, (base + top) / 2, -BOILER_CORNER);

    if (!item.power) box(g, paintGeometry(boilerGlass(w, d, band), shadow), enamelled, 0, y, 0);
    const x = item.mx ? -knobX : knobX;
    const depth = knob * 0.42;
    const side = new THREE.CylinderGeometry(knob, knob, depth, 32, 1, true).rotateX(Math.PI / 2);
    box(g, side, steel, x, y, d / 2 + depth / 2);
    const rim = new THREE.CylinderGeometry(knob * 0.93, knob, 0.003, 32, 1, true).rotateX(Math.PI / 2);
    box(g, rim, steel, x, y, d / 2 + depth + 0.0015);
    box(g, boilerKnob(knob * 0.93), enamelled, x, y, d / 2 + depth + 0.003);
    if (v === 'floor') {
      // A recessed louvred intake under the uninterrupted front panel.
      const plinthDepth = d - 0.056;
      const plinth = new THREE.BoxGeometry(w - 0.044, base + 0.016, plinthDepth);
      box(g, paintGeometry(plinth, shadow), enamelled, 0, base / 2 + 0.008, 0);
      for (const row of [1, 2, 3])
        box(
          g,
          new THREE.BoxGeometry(w - 0.06, 0.003, 0.011),
          steel,
          0,
          (base * row) / 4,
          plinthDepth / 2 + 0.004,
        );
      return;
    }
    // A compact concentric flue turns into the wall. Keep the bend inside the item's footprint.
    const wall = -d / 2;
    const bend = Math.min(0.088, d * 0.36);
    const flueZ = wall + bend + 0.054;
    const flue = new THREE.TorusGeometry(0.054, 0.042, 16, 6, Math.PI / 2).rotateY(-Math.PI / 2);
    box(g, paintGeometry(flue, highlight), enamelled, 0, top + 0.011, wall + bend);
    const outlet = new THREE.CylinderGeometry(0.042, 0.042, bend, 16, 1, true).rotateX(Math.PI / 2);
    box(g, paintGeometry(outlet, highlight), enamelled, 0, top + 0.065, wall + bend / 2);
    cyl(g, 0.051, 0.014, steel, 0, top, flueZ, {seg: 16});
    cyl(g, 0.045, 0.019, steel, 0, top + 0.065, wall + 0.0095, {axis: 'z', seg: 16});
    // The pipes return to the wall beneath the casing, with a union at each connection.
    const drop = Math.min(0.14, zOf(item) - 0.012);
    if (drop < 0.09) return;
    const reach = Math.min(0.103, d * 0.4);
    for (const offset of [-1.5, -0.5, 0.5, 1.5]) {
      const x = offset * w * 0.213;
      const pipe = new THREE.CylinderGeometry(0.011, 0.011, drop - 0.024, 8, 1, true);
      box(g, pipe, steel, x, -(drop - 0.024) / 2, wall + reach);
      const elbow = new THREE.TorusGeometry(0.024, 0.011, 8, 3, Math.PI / 2)
        .rotateY(-Math.PI / 2)
        .rotateZ(Math.PI);
      box(g, elbow, steel, x, 0.024 - drop, wall + reach - 0.024);
      const back = new THREE.CylinderGeometry(0.011, 0.011, reach - 0.024, 8, 1, true).rotateX(Math.PI / 2);
      box(g, back, steel, x, -drop, wall + (reach - 0.024) / 2);
      cyl(g, 0.018, 0.028, casing, x, -0.075, wall + reach, {seg: 6});
      const collar = new THREE.CylinderGeometry(0.011, 0.022, 0.012, 8, 1, true).rotateX(Math.PI / 2);
      box(g, collar, casing, x, -drop, wall + 0.006);
    }
  },
  // Electrical panel: a cabinet, a door with a window showing the breakers.
  elPanel(g, {w, d, h, color}) {
    const m = color === 'grey' ? mat(0xb9bcc0, 0.4, 0.3) : mat(tone(color, {white: 0xf3f3f1}), 0.35);
    const dk = mat(0x1d1f22, 0.4);
    part(g, w, h, d, m, 0, 0, 0, 0.008);
    part(
      g,
      w - 0.02,
      h - 0.02,
      0.006,
      mat(color === 'grey' ? 0xc5c8cc : panel(color, 0xfafaf8), 0.3),
      0,
      0.01,
      d / 2 + 0.002,
      0.003,
    );
    part(g, w * 0.75, h * 0.22, 0.004, transp(0x202226, 0.55, 0.05), 0, h * 0.55, d / 2 + 0.006, 0.002);
    for (let i = 0; i < Math.round((w * 0.75) / 0.025); i++)
      part(
        g,
        0.016,
        h * 0.12,
        0.004,
        i % 5 === 0 ? mat(0xd9483b, 0.5) : mat(0xf2f2f0, 0.5),
        -w * 0.36 + i * 0.025 + 0.012,
        h * 0.6,
        d / 2 + 0.004,
        0.001,
      );
    cyl(g, 0.008, 0.01, dk, w / 2 - 0.04, h * 0.45, d / 2 + 0.008, {axis: 'z', seg: 10});
  },
  // Network rack: a frame, a glass door, a router, a switch and a NAS with status lights inside.
  netRack(g, {w, d, h, color}) {
    const m = color === 'white' ? mat(0xf2f2f0, 0.4, 0.2) : mat(tone(color, {black: 0x1b1c1f}), 0.45, 0.3);
    const dv = mat(0x2a2c30, 0.4, 0.3);
    const L = [glow(0x5fe08a), glow(0x5fb8ff), glow(0xffb35f)];
    part(g, w, h, d, m, 0, 0, 0, 0.008);
    const n = Math.max(2, Math.floor((h - 0.12) / 0.09));
    for (let i = 0; i < n; i++) {
      const y = 0.06 + (i * (h - 0.12)) / n;
      const hh = Math.min(0.07, (h - 0.12) / n - 0.015);
      part(g, w - 0.08, hh, d - 0.12, dv, 0, y, -0.02, 0.004);
      for (let k = 0; k < 6; k++)
        part(
          g,
          0.008,
          0.006,
          0.003,
          L[(i + k) % 3],
          -w / 2 + 0.08 + k * 0.03,
          y + hh * 0.6,
          d / 2 - 0.058,
          0.001,
        );
    }
    glass(part(g, w - 0.04, h - 0.06, 0.005, transp(0x2a3038, 0.35, 0.05), 0, 0.03, d / 2 + 0.001, 0.002));
    for (let y = h - 0.05; y > h - 0.2; y -= 0.02)
      part(g, w * 0.5, 0.004, 0.003, mat(0x3a3c40, 0.6), 0, y, d / 2 + 0.004, 0.001);
    powerSpots(g, {
      strip: {x: w / 2 - 0.06, y: h - 0.04, z: d / 2 + 0.0045, w: 0.03, h: 0.006},
      halo: [w / 2 - 0.06, h - 0.04, d / 2 + 0.008],
      haloColour: 0x6fe08a,
    });
  },
  // Car: a fastback electric sedan or a large luxury SUV, a smooth lofted body (car3d.ts).
  car(g, o) {
    car3d(g, o);
    if (o.vehicle && o.power?.icon === 'car') chargingLead(g, o);
  },
  // Bicycle: spoked wheels, a “triangle” frame, handlebar, saddle.
  bicycle(g, {w, d, h, color}) {
    const c = hexOf(color);
    const fr = mat(c, 0.35, 0.3);
    const dk = mat(0x1b1c1e, 0.7);
    const sp = mat(0xb7bbbf, 0.3, 0.6);
    const R = Math.min(0.34, (h - 0.3) / 2 + 0.05);
    const zf = d / 2 - R - 0.02;
    const zb = -d / 2 + R + 0.02;
    for (const z of [zf, zb]) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(R, 0.022, 10, 40), dk);
      t.rotation.y = Math.PI / 2;
      t.position.set(0, R, z);
      t.castShadow = true;
      g.add(t);
      cyl(g, 0.03, 0.06, sp, 0, R, z, {axis: 'x', seg: 12});
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        rod(g, [0, R, z], [0, R + Math.sin(a) * R, z + Math.cos(a) * R], 0.002, sp, 4);
      }
    }
    const bb: Vec3 = [0, R - 0.02, (zf + zb) / 2 - 0.05];
    const seat: Vec3 = [0, h - 0.12, zb + 0.25];
    const head: Vec3 = [0, h - 0.08, zf - 0.18];
    rod(g, [0, R, zb], bb, 0.014, fr);
    rod(g, bb, seat, 0.016, fr);
    rod(g, [0, R, zb], seat, 0.012, fr);
    rod(g, bb, head, 0.02, fr);
    rod(g, seat, head, 0.016, fr);
    rod(g, head, [0, R, zf], 0.016, fr);
    rod(g, head, [0, h, head[2] + 0.03], 0.014, fr);
    cyl(g, 0.012, Math.min(w, 0.6), dk, 0, h, head[2] + 0.03, {axis: 'x', seg: 10});
    part(g, 0.12, 0.04, 0.26, dk, 0, h - 0.1, zb + 0.22, 0.02);
  },
  // Workbench: a thick top, legs, a lower shelf, a vise and a toolbox.
  workbench(g, {w, d, h, color}) {
    const c = hexOf(color);
    const m = mat(c, 0.6);
    const mt = mat(0x3d4f63, 0.45, 0.4);
    const T = 0.05;
    part(g, w, T, d, m, 0, h - T, 0, 0.006);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        part(g, 0.06, h - T, 0.06, mt, sx * (w / 2 - 0.05), 0, sz * (d / 2 - 0.05), 0.006);
    part(g, w - 0.1, 0.025, d - 0.1, m, 0, 0.18, 0, 0.004);
    part(g, 0.14, 0.08, 0.12, mt, w / 2 - 0.12, h, d / 2 - 0.08, 0.008);
    part(g, 0.4, 0.12, 0.2, mat(0xc0392b, 0.5, 0.2), -w / 2 + 0.3, h, -0.05, 0.01);
    part(g, 0.5, 0.3, 0.3, mat(0x8a6e4e, 0.8), -w * 0.15, 0.205, -0.05, 0.01);
  },
  // Chest freezer: body, a lid with a seam and a handle, feet.
  freezer(g, {w, d, h, color}) {
    const wh = enamel(color, 0xf4f4f2, 0.32);
    const dk = mat(0x2b2c2f, 0.5);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        part(g, 0.04, 0.03, 0.04, dk, sx * (w / 2 - 0.05), 0, sz * (d / 2 - 0.05), 0.006);
    part(g, w, h - 0.11, d, wh, 0, 0.03, 0, 0.02);
    part(g, w + 0.004, 0.08, d + 0.004, color === 'white' ? mat(0xfafaf8, 0.3) : wh, 0, h - 0.08, 0, 0.02);
    part(g, w * 0.3, 0.02, 0.025, mat(0xb7bbbf, 0.3, 0.5), 0, h - 0.07, d / 2 + 0.01, 0.006);
    part(g, 0.05, 0.012, 0.004, glow(0x7ee08a), w / 2 - 0.1, h - 0.12, d / 2 + 0.001, 0.002);
    powerSpots(g, {halo: [w / 2 - 0.1, h - 0.114, d / 2 + 0.005], haloColour: 0x7ee08a});
  },
  // Garden table and chair: in the looks of GARDEN_TABLES and GARDEN_CHAIRS
  patioTable(g, p) {
    const look = GARDEN_TABLES.get(p.v ?? 'rect') ?? slattedGardenTable;
    look(g, p);
  },
  patioChair(g, p) {
    const look = GARDEN_CHAIRS.get(p.v ?? 'slatted') ?? slattedGardenChair;
    look(g, p);
  },
  // Garden sofa, armchair and coffee table: in the looks of LOUNGE_FRAMES and GARDEN_COFFEE_TABLES
  patioSofa(g, p) {
    gardenLounge(g, p, false);
  },
  patioLoungeChair(g, p) {
    gardenLounge(g, p, true);
  },
  patioCoffee(g, p) {
    const look = GARDEN_COFFEE_TABLES.get(p.v ?? 'slatted') ?? slattedGardenTable;
    look(g, p);
  },
  // Sun lounger and parasol: in the looks of SUN_LOUNGERS and PARASOLS
  sunLounger(g, p) {
    const look = SUN_LOUNGERS.get(p.v ?? 'slatted') ?? slattedLounger;
    look(g, p);
  },
  parasol(g, p) {
    const look = PARASOLS.get(p.v ?? 'market') ?? marketParasol;
    look(g, p);
  },
  // Grill: a bowl and a dome lid, a handle, three legs, wheels, a lower shelf.
  grill(g, {w, d, h, color}) {
    const m = color === 'steel' ? finish('steel') : mat(hexOf(color), 0.3, 0.3);
    const dk = mat(0x1b1c1e, 0.6);
    const r = Math.min(w, d) / 2 - 0.02;
    const Y = h - r * 0.95;
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      m,
    );
    b.position.y = Y;
    b.castShadow = true;
    g.add(b);
    const l = new THREE.Mesh(new THREE.SphereGeometry(r * 1.01, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2.2), m);
    l.scale.y = 0.85;
    l.position.y = Y;
    l.castShadow = true;
    g.add(l);
    part(g, 0.16, 0.025, 0.03, dk, 0, Y + r * 0.82, 0, 0.01);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 + Math.PI / 2;
      rod(
        g,
        [Math.cos(a) * r * 0.5, Y - r * 0.5, Math.sin(a) * r * 0.5],
        [Math.cos(a) * r * 0.95, 0, Math.sin(a) * r * 0.95],
        0.012,
        dk,
      );
    }
    for (const s2 of [-1, 1]) cyl(g, 0.06, 0.03, dk, s2 * r * 0.8, 0.06, -r * 0.4, {axis: 'x', seg: 16});
    cyl(g, r * 0.7, 0.01, mat(0x4a4b4f, 0.6, 0.4), 0, h * 0.3, 0, {seg: 24});
  },
};

// The parts of one item are merged by material (and by shadow casting): dozens of meshes become a few, fewer draw calls
// (the owner: so it doesn't lag on weak devices). It looks the same. If merging fails, it stays as it was.
function bake(inner: THREE.Group): THREE.Group {
  // a group of parts that move (movingGroup) stays as it is
  const moving = inner.children.filter(o => o.userData.moves);
  for (const o of moving) inner.remove(o);
  inner.updateMatrixWorld(true);
  const groups = new Map<string, {m: THREE.Material; cast: boolean; list: Part3d[]}>();
  inner.traverse(o => {
    if (!isPart(o)) return;
    const k = o.material.uuid + (o.castShadow ? '|s' : '');
    if (!groups.has(k)) groups.set(k, {m: o.material, cast: o.castShadow, list: []});
    // made just above when it was missing
    groups.get(k)!.list.push(o);
  });
  const out = new THREE.Group();
  for (const {m, cast, list} of groups.values()) {
    const geos = list.map(o => furniturePart(o.geometry, o.matrixWorld, m.vertexColors));
    const merged = mergeFurnitureParts(geos);
    if (!merged) {
      geos.forEach(x => x.dispose());
      for (const o of moving) inner.add(o);
      return inner;
    }
    if (geos.length > 1) geos.forEach(x => x.dispose());
    const mesh = new THREE.Mesh(merged, m);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  inner.traverse(o => isPart(o) && o.geometry.dispose());
  for (const o of moving) out.add(o);
  return out;
}
// ---------- Kenney ----------
const kenney = new Map<string, THREE.Group>();
// models — {id: base64 .glb}; assembled by build.ts from assets/kenney.
export async function loadKenney(models: Record<string, string>): Promise<void> {
  const loader = new GLTFLoader();
  // a Kenney model may carry its own scale; none does yet, so every one is drawn at 2
  const entries: Array<Entry & {scale?: number}> = CATALOG.filter(c => c.kind === 'kenney');
  for (const c of entries) {
    const buf = Uint8Array.from(atob(models[c.id]), ch => ch.charCodeAt(0)).buffer;
    const scene = (await loader.parseAsync(buf, '')).scene;
    scene.traverse(o => {
      if (!isMesh(o)) return;
      o.castShadow = o.receiveShadow = true;
      // as in walls-from-json: no metalness and no gloss
      // (GLTFLoader gives a glTF model's materials as MeshStandardMaterial)
      const ms = (Array.isArray(o.material) ? o.material : [o.material]) as THREE.MeshStandardMaterial[];
      o.material = ms.map(m => {
        const k = m.clone();
        k.metalness = 0;
        k.roughness = Math.max(k.roughness ?? 1, 0.55);
        return k;
      });
      if (o.material.length === 1) o.material = o.material[0];
    });
    scene.scale.setScalar(c.scale || 2);
    const box = new THREE.Box3().setFromObject(scene);
    const ctr = box.getCenter(new THREE.Vector3());
    const holder = new THREE.Group();
    scene.position.set(-ctr.x, -box.min.y, -ctr.z);
    holder.add(scene);
    c.w = +(box.max.x - box.min.x).toFixed(3);
    c.d = +(box.max.z - box.min.z).toFixed(3);
    c.h = +(box.max.y - box.min.y).toFixed(3);
    kenney.set(c.id, holder);
  }
}
/** Over this height (top, metres above the floor) a built-in run hides with its back to the camera (scene.ts: tall furniture too). */
const TALL_HIDES_ABOVE = 1.5;
// ---------- built-in wardrobe (runs.ts) ----------
// The shape comes ready-made in the plan (item.geo, x/y — plan): the carcass is a prism along the outline, the plinth is recessed, doors run along the front
// of each wall. Each wall is its own part: 3D hides the one facing away from the camera, like tall furniture (userData.ry).
// Without a shape (catalog picture) — a straight w×d wardrobe at the wall.
const P3 = (q: Point, y: number): THREE.Vector3 => new THREE.Vector3(q[0], y, -q[1]);
function prism(
  g: THREE.Object3D,
  mp: MultiPolygon | null | undefined,
  y0: number,
  y1: number,
  m: THREE.Material,
): void {
  for (const P of mp || []) {
    const ring = (r: Point[]): THREE.Vector2[] => r.slice(0, -1).map(q => new THREE.Vector2(q[0], q[1]));
    const sh = new THREE.Shape(ring(P[0]));
    sh.holes = P.slice(1).map(h => new THREE.Path(ring(h)));
    const geo = new THREE.ExtrudeGeometry(sh, {depth: y1 - y0, bevelEnabled: false});
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, y0, 0);
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
}
// panel along u: center at plan point q, width w, height h from y, thickness t
function slab(
  g: THREE.Object3D,
  m: THREE.Material,
  q: Point,
  u: Vector,
  w: number,
  y: number,
  h: number,
  t: number,
): void {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), m);
  mesh.position.copy(P3(q, y + h / 2));
  mesh.rotation.y = Math.atan2(u[1], u[0]);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
}
/** Hinged fronts along a wall: from y0 to y1, about step wide, the handle at the side, the top or the bottom, the materials. */
interface RunDoors {
  y0: number;
  y1: number;
  step: number;
  handle: 'side' | 'top' | 'bottom';
  front: THREE.Material;
  metal: THREE.Material;
}
// fronts along the line a→b: doors ~step wide, handle — vertical at the edge (wardrobe), bar at the top or bottom (kitchen); y0…y1 — height
function runDoors(
  g: THREE.Object3D,
  [a, b]: Segment,
  u: Vector,
  n: Vector,
  {y0, y1, step, handle, front, metal}: RunDoors,
): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const gap = 0.004;
  const k = Math.max(1, Math.round(L / step));
  const dw = (L - gap * (k + 1)) / k;
  const at = (s: number, z: number): Point => [a[0] + u[0] * s + n[0] * z, a[1] + u[1] * s + n[1] * z];
  for (let i = 0; i < k; i++) {
    const c = gap + dw / 2 + i * (dw + gap);
    slab(g, front, at(c, 0.009), u, dw, y0 + gap, y1 - y0 - 2 * gap, 0.018);
    if (handle === 'side') {
      const sd = i % 2 ? -1 : 1;
      slab(
        g,
        metal,
        at(c + sd * (dw / 2 - 0.04), 0.025),
        u,
        0.012,
        Math.min(1, (y1 - y0) * 0.42),
        Math.min(0.35, (y1 - y0) * 0.2),
        0.02,
      );
    } else
      slab(
        g,
        metal,
        at(c, 0.025),
        u,
        Math.min(0.3, dw * 0.5),
        handle === 'top' ? y1 - 0.07 : y0 + 0.042,
        0.012,
        0.018,
      );
  }
}
/** Kitchen fronts in a style along a wall: from y0 to y1, about 60 cm each, pulled near their top or bottom, the materials. */
interface RunFronts {
  y0: number;
  y1: number;
  /** About how wide each front is, metres. */
  step: number;
  /** Where a hand reaches for them (CaseFront.pull); none: a case's own (a tall door's at hand height). */
  pull?: 'top' | 'bottom';
  look: FrontLook;
  front: THREE.Material;
  metal: THREE.Material;
}
// A run's fronts in a style, drawn as a straight unit's row draws them: in a frame whose x runs along the wall and whose z
// points out of it (a frame turned the other way would be a mirror image, so then it runs from b back to a).
function runFronts(g: THREE.Object3D, [a, b]: Segment, u: Vector, n: Vector, fronts: RunFronts): void {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const outwardOnRight = n[0] * u[1] - n[1] * u[0] > 0;
  const start = outwardOnRight ? a : b;
  const along: Vector = outwardOnRight ? u : [-u[0], -u[1]];
  const frame = new THREE.Group();
  frame.position.copy(P3(start, 0));
  frame.rotation.y = Math.atan2(along[1], along[0]);
  g.add(frame);
  const gap = 0.004;
  const count = Math.max(1, Math.round(length / fronts.step));
  const width = (length - gap * (count + 1)) / count;
  const height = fronts.y1 - fronts.y0 - 2 * gap;
  for (let i = 0; i < count; i++) {
    const front: CaseFront = {
      x: gap + width / 2 + i * (width + gap),
      y: fronts.y0 + gap,
      w: width,
      h: height,
      drawer: height < KITCHEN_DRAWER_BELOW,
      hinge: i % 2 ? 1 : -1,
      pull: fronts.pull,
    };
    if (fronts.look === 'mirror') mirrorFront(frame, fronts, front, 0.009);
    else kitchenFront(frame, {...fronts, look: fronts.look}, front, 0.009);
  }
}
/** A door faced with a mirror: the door in its colour round a mirror pane, a slim metal bar near its opening edge. */
function mirrorFront(
  g: THREE.Object3D,
  k: Pick<RunFronts, 'front' | 'metal'>,
  front: CaseFront,
  z: number,
): void {
  part(g, front.w, front.h, CASE.frontThickness, k.front, front.x, front.y, z, 0.003);
  const border = Math.min(0.045, front.w * 0.1);
  const surface = z + CASE.frontThickness / 2;
  mirrorPane(g, front.w - 2 * border, front.h - 2 * border, front.x, front.y + border, surface + 0.001);
  const length = Math.min(0.5, front.h * 0.3);
  const x = front.x - front.hinge * (front.w / 2 - border / 2);
  part(g, 0.012, length, 0.02, k.metal, x, CASE.handHeight - length / 2, surface + 0.01, 0.005);
}
let mirrorPaneMaterial: THREE.MeshPhysicalMaterial | null = null;
// A mirror pane, w by h, its bottom middle at (x, y), facing +z at z. The scene has no reflections of the room, and a sharp
// metal mirrors only the plain studio light round it, so a mirror read as grey glass: this one is painted with what a
// mirror shows a room in a picture, bright and cool, lighter towards the top, a soft diagonal sheen across it.
function mirrorPane(g: THREE.Object3D, w: number, h: number, x: number, y: number, z: number): void {
  const geometry = new THREE.PlaneGeometry(w, h, 6, Math.max(8, Math.round(h / 0.08)));
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const across = position.getX(i) / w + 0.5;
    const up = position.getY(i) / h + 0.5;
    const diagonal = across * w * 0.7 + up * h;
    const broad = 0.2 * Math.exp(-(((diagonal - h * 0.62) / 0.14) ** 2));
    const fine = 0.1 * Math.exp(-(((diagonal - h * 0.62 - 0.3) / 0.05) ** 2));
    const light = 0.6 + 0.26 * up + broad + fine;
    colours[i * 3] = 0.8 * light;
    colours[i * 3 + 1] = 0.86 * light;
    colours[i * 3 + 2] = 0.91 * light;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.translate(x, y + h / 2, z);
  mirrorPaneMaterial ??= new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.08,
    metalness: 0.15,
  });
  mirrorPaneMaterial.userData.mirror = true;
  const mesh = new THREE.Mesh(geometry, mirrorPaneMaterial);
  mesh.receiveShadow = true;
  g.add(mesh);
}
/** The styles a built-in wardrobe's doors come in (item.fronts): the cases' own and mirror-faced. */
type FrontLook = CaseLook | 'mirror';
const frontLookOf = (fronts: string | undefined): FrontLook | null =>
  fronts === 'mirror' ? 'mirror' : caseLookOf(fronts);
/** Sliding doors in a style along a wall, as runSliding lays them out: its height, style and materials. */
interface SlidingLook {
  h: number;
  look: FrontLook;
  front: THREE.Material;
  al: THREE.Material;
}
// The profiles a sliding door's style is framed in: mirror in silver aluminium, fluted in black, panelled in champagne;
// a handleless door has none, only a slim dark grip down each edge.
const SLIDING = {
  plinth: 0.06,
  profile: 0.02,
  rail: 0.035,
  overlap: 0.03,
  doorStep: 0.9,
  tracks: [0.015, 0.045],
};
function slidingProfile(look: FrontLook, al: THREE.Material): THREE.Material {
  if (look === 'fluted') return blackSteel();
  if (look === 'panel') return mat(0xc9b48f, 0.32, 0.75);
  return al;
}
// Sliding doors in a style: in a frame whose x runs along the wall and whose z points out of it (as runFronts), the rails at
// the top and bottom, the doors on two tracks overlapping a little, each framed in its profiles round its panel.
function runSlidingStyled(
  g: THREE.Object3D,
  [a, b]: Segment,
  u: Vector,
  n: Vector,
  sliding: SlidingLook,
): void {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const outwardOnRight = n[0] * u[1] - n[1] * u[0] > 0;
  const start = outwardOnRight ? a : b;
  const along: Vector = outwardOnRight ? u : [-u[0], -u[1]];
  const frame = new THREE.Group();
  frame.position.copy(P3(start, 0));
  frame.rotation.y = Math.atan2(along[1], along[0]);
  g.add(frame);
  const {h, look, front, al} = sliding;
  const {plinth, profile, rail, overlap} = SLIDING;
  const profileMaterial = slidingProfile(look, al);
  part(frame, length, 0.03, 0.06, profileMaterial, length / 2, h - 0.03, 0.03, 0.003);
  part(frame, length, 0.02, 0.06, profileMaterial, length / 2, plinth, 0.03, 0.003);
  const count = Math.max(1, Math.round(length / SLIDING.doorStep));
  const doorWidth = Math.min((length - 0.02) / count + (count > 1 ? overlap : 0), length - 0.01);
  const bottom = plinth + 0.02;
  const height = h - plinth - 0.05;
  for (let i = 0; i < count; i++) {
    const x = 0.01 + ((length - 0.02) * (i + 0.5)) / count;
    const z = SLIDING.tracks[i % 2];
    if (look === 'push') {
      // handleless: a flat panel, a slim dark grip cut down each edge
      part(frame, doorWidth, height, 0.018, front, x, bottom, z, 0.002);
      for (const side of [-1, 1])
        part(
          frame,
          0.008,
          height,
          0.004,
          kitchenGroove(),
          x + side * (doorWidth / 2 - 0.004),
          bottom,
          z + 0.008,
          0.001,
        );
      continue;
    }
    for (const side of [-1, 1])
      part(
        frame,
        profile,
        height,
        0.026,
        profileMaterial,
        x + side * (doorWidth / 2 - profile / 2),
        bottom,
        z,
        0.003,
      );
    for (const y of [bottom, bottom + height - rail])
      part(frame, doorWidth - 2 * profile, rail, 0.022, profileMaterial, x, y, z, 0.003);
    const pane = {x, w: doorWidth - 2 * profile, y: bottom + rail, h: height - 2 * rail};
    if (look === 'mirror') {
      part(frame, pane.w, pane.h, 0.006, front, pane.x, pane.y, z - 0.004, 0.001);
      mirrorPane(frame, pane.w, pane.h, pane.x, pane.y, z);
    } else if (look === 'fluted') {
      const door: CaseFront = {...pane, drawer: false, hinge: 1, pull: 'none'};
      fluteFront(frame, front, door, z);
    } else {
      // panelled: three panes between two rails, the middle one tallest, each a raised field
      const shares = [0.26, 0.48, 0.26];
      let y = pane.y;
      for (const [index, share] of shares.entries()) {
        const paneHeight = (pane.h - rail * (shares.length - 1)) * share;
        const door: CaseFront = {x, y, w: pane.w, h: paneHeight, drawer: false, hinge: 1, pull: 'none'};
        fieldFront(frame, front, door, z - 0.002, true);
        y += paneHeight;
        if (index < shares.length - 1) {
          part(frame, pane.w, rail, 0.022, profileMaterial, x, y, z, 0.003);
          y += rail;
        }
      }
    }
  }
}
function runSliding(
  g: THREE.Object3D,
  [a, b]: Segment,
  u: Vector,
  n: Vector,
  {h, front, al}: {h: number; front: THREE.Material; al: THREE.Material},
): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const P = 0.06;
  const at = (s: number, k: number): Point => [a[0] + u[0] * s + n[0] * k, a[1] + u[1] * s + n[1] * k];
  const k = Math.max(1, Math.round(L / 0.9));
  const dw = (L - 0.02) / k + (k > 1 ? 0.03 : 0);
  slab(g, al, at(L / 2, 0.03), u, L, h - 0.03, 0.03, 0.06);
  slab(g, al, at(L / 2, 0.03), u, L, P, 0.02, 0.06);
  for (let i = 0; i < k; i++) {
    const c = 0.01 + ((L - 0.02) * (i + 0.5)) / k;
    const z = i % 2 ? 0.045 : 0.015;
    const w = Math.min(dw, L - 0.01);
    slab(g, front, at(c, z), u, w, P + 0.02, h - P - 0.05, 0.018);
    for (const sg of [-1, 1])
      slab(g, al, at(c + sg * (w / 2 - 0.009), z), u, 0.018, P + 0.02, h - P - 0.05, 0.026);
  }
}
/** A wall-run item's look: its height, its variant, a kitchen's fronts (item.fronts) and its materials. */
interface RunLook {
  h: number;
  v: string | undefined;
  fronts: string | undefined;
  M: Record<'front' | 'body' | 'base' | 'metal' | 'al' | 'top', THREE.Material>;
}
// The look of each wall-run item: which layers (runs.ts: body at depth d − layer) and what is on the front.
const RUN_LOOK: Record<string, (g: THREE.Group, s: RunSide, look: RunLook) => void> = {
  // built-in wardrobe: plinth recessed by 5 cm, full-depth carcass, sliding or hinged doors, plain or in a style (item.fronts)
  wardrobeRun(g, s, {h, v, fronts, M}) {
    prism(g, s.layer[0.05].body, 0, 0.06, M.base);
    prism(g, s.body, 0.06, h, M.body);
    const look = frontLookOf(fronts);
    if (s.front && look && v === 'sliding')
      runSlidingStyled(g, s.front, s.u, s.n, {h, look, front: M.front, al: M.al});
    else if (s.front && look)
      runFronts(g, s.front, s.u, s.n, {y0: 0.06, y1: h, step: 0.5, look, front: M.front, metal: M.metal});
    else if (s.front) {
      if (v === 'sliding') runSliding(g, s.front, s.u, s.n, {h, front: M.front, al: M.al});
      else
        runDoors(g, s.front, s.u, s.n, {
          y0: 0.06,
          y1: h,
          step: 0.5,
          handle: 'side',
          front: M.front,
          metal: M.metal,
        });
    }
  },
  // kitchen base cabinets: dark plinth recessed by 9 cm, carcass by 5 cm, full-depth countertop, ~60 cm fronts with a bar handle at the top
  kitchenBase(g, s, {h, fronts, M}) {
    const {P, T} = KB;
    prism(g, s.layer[0.09].body, 0, P, mat(0x2c2d30, 0.7));
    prism(g, s.layer[0.05].body, P, h - T, M.body);
    prism(g, s.body, h - T, h, M.top);
    const f = s.layer[0.05].front;
    const look = caseLookOf(fronts);
    if (f && look)
      runFronts(g, f, s.u, s.n, {
        y0: P,
        y1: h - T,
        step: 0.6,
        pull: 'top',
        look,
        front: M.front,
        metal: METAL(),
      });
    else if (f)
      runDoors(g, f, s.u, s.n, {y0: P, y1: h - T, step: 0.6, handle: 'top', front: M.front, metal: METAL()});
  },
  // wall cabinets: carcass 2 cm shallower than the depth, ~60 cm fronts with a bar handle at the bottom
  kitchenWall(g, s, {h, fronts, M}) {
    prism(g, s.layer[0.02].body, 0, h, M.body);
    const f = s.layer[0.02].front;
    const look = caseLookOf(fronts);
    if (f && look)
      runFronts(g, f, s.u, s.n, {
        y0: 0,
        y1: h,
        step: 0.6,
        pull: 'bottom',
        look,
        front: M.front,
        metal: METAL(),
      });
    else if (f)
      runDoors(g, f, s.u, s.n, {y0: 0, y1: h, step: 0.6, handle: 'bottom', front: M.front, metal: METAL()});
  },
};
function runObject(item: Item3d, c: Entry): THREE.Group {
  const color = item.color || c.color;
  const col = hexOf(color);
  // a variant is [key, name, extra]: the first one's key
  const v = item.v || (c.vars?.[0][0] as string | undefined);
  const h = item.h;
  // a counter-clockwise “room”: the wardrobe along the whole top wall (y = d/2), its front facing −y, toward the picture camera
  const w = item.w / 2;
  const d = item.d / 2;
  const geo =
    item.geo ||
    runShape(
      [
        [-w, -3],
        [w, -3],
        [w, d],
        [-w, d],
      ],
      2 * w + 3 + d,
      item.w,
      item.d,
    );
  const M = {
    front: mat(col, c.id === 'wardrobeRun' ? 0.55 : 0.5),
    body: mat(shade(col, 0.82)),
    base: mat(shade(col, 0.6)),
    metal: mat(0x3c3e42, 0.4),
    al: mat(0xb8bcc0, 0.3, 0.6),
    top: TOP(item.top),
  };
  const out = new THREE.Group();
  const z = zOf(item);
  out.userData.parts = [];
  for (const s of geo?.sides || []) {
    const inner = new THREE.Group();
    RUN_LOOK[c.id](inner, s, {h, v, fronts: item.fronts, M});
    if (!inner.children.length) continue;
    const b = bake(inner);
    realize(b, item, c);
    b.position.y = z;
    b.userData.ry = s.ry;
    out.add(b);
    // only a tall run hides (a wardrobe, wall cabinets up the wall), as tall furniture does: a run of base cabinets stays,
    // else a kitchen along an exterior wall lost its cabinets and kept its cooktop and dishwasher standing alone
    if (z + h > TALL_HIDES_ABOVE) out.userData.parts.push(b);
  }
  return out;
}
// ---------- real materials (D-143, materials.ts) ----------
// A generated model makes its materials from the item's colour (the main one, its shades for a carcass or a seam) and from
// fixed ones (legs, handles, chrome). In real materials, those made from the item's colour draw in the item's surface: its own
// (item.tex), else the one its colour names (oak, walnut), else the one its kind is made of (soft furniture: a woven fabric).
// A worktop draws in stone or wood; steel in brushed metal; the matte textiles of soft furniture and beds in fabric. The rest
// (chrome, glass, lamps, pictures) stays as it was.

/** A colour derived from another by a shade (furniture3d.ts shade): every channel the same multiple of it. */
const DERIVED_SPREAD = 0.12;
const DERIVED_LEAST = 0.45;
const DERIVED_MOST = 1.25;
function derivedFrom(colour: THREE.Color, base: THREE.Color): boolean {
  const channels: number[] = [];
  for (const [own, from] of [
    [colour.r, base.r],
    [colour.g, base.g],
    [colour.b, base.b],
  ]) {
    if (from > 0.02) channels.push(own / from);
  }
  if (channels.length === 0) return colour.r + colour.g + colour.b < 0.06;
  const least = Math.min(...channels);
  const most = Math.max(...channels);
  const middle = (least + most) / 2;
  return most - least <= DERIVED_SPREAD * middle * 2 && middle >= DERIVED_LEAST && middle <= DERIVED_MOST;
}

/** The surface the colour keys mean: a wood colour is that wood. */
const COLOUR_SURFACES: Record<string, string> = {oak: 'oak', walnut: 'walnut'};
/** A worktop key's surface; white quartz is even, it stays plain. */
const TOP_SURFACES: Record<string, string> = {
  stone: 'graniteGrey',
  black: 'marbleBlack',
  oak: 'oak',
  walnut: 'walnut',
};
/** Models whose matte materials are textiles: beds, soft furniture, covers. */
const TEXTILE_MODEL = /bed|sofa|armchair|chair|pouf|ottoman|curtain|cushion|bench|lounge/i;
const TEXTILE_ROUGHNESS = 0.85;
const BRUSHED_LEAST = 0.2;
const BRUSHED_MOST = 0.5;

/** What an item's own colour is drawn in: its own surface, the one its colour names, the one its model is made of; or none. */
function mainSurface(item: Item3d, c: Entry): string | null {
  if (isSurface(item.tex)) return item.tex;
  const color = item.color || c.color || '';
  if (Object.hasOwn(COLOUR_SURFACES, color)) return COLOUR_SURFACES[color];
  if (c.colors?.includes('linen')) return 'woven';
  return null;
}

function topSurface(item: Item3d): string | null {
  if (isSurface(item.topTex)) return item.topTex;
  const top = item.top ?? 'stone';
  return Object.hasOwn(TOP_SURFACES, top) ? TOP_SURFACES[top] : null;
}

/** A material's colour as '#rrggbb', for the surface to take. */
const hexOfMaterial = (material: THREE.MeshStandardMaterial): string => '#' + material.color.getHexString();

/** The baked item's materials swapped for real ones where they stand for its colour, its worktop, steel or a textile. */
function realize(baked: THREE.Object3D, item: Item3d, c: Entry): void {
  if (!realMaterials()) return;
  const main = mainSurface(item, c);
  const top = c.tops || c.run ? topSurface(item) : null;
  const topMaterial = top ? TOP(item.top) : null;
  const base = new THREE.Color(hexOf(item.color || c.color || 'white'));
  const textiles =
    main && SURFACES[main].kind === 'fabric' ? main : TEXTILE_MODEL.test(c.id) ? 'cotton' : null;
  baked.traverse(object => {
    if (!isPart(object)) return;
    const material = object.material;
    if (!(material instanceof THREE.MeshStandardMaterial) || material instanceof THREE.MeshPhysicalMaterial)
      return;
    if (material.map || material.transparent || material.emissive.getHex() !== 0) return;
    // colours of their own in the vertices (a plant's leaves, its soil, a coiled basket): drawn as they are
    if (material.userData.ownColours) return;
    let key: string | null = null;
    if (topMaterial && material === topMaterial) key = top;
    else if (main && derivedFrom(material.color, base)) key = main;
    else if (
      material.metalness >= 0.5 &&
      material.roughness >= BRUSHED_LEAST &&
      material.roughness <= BRUSHED_MOST
    )
      key = 'brushedMetal';
    else if (textiles && material.metalness < 0.1 && material.roughness >= TEXTILE_ROUGHNESS) key = textiles;
    if (key) object.material = surfaceMaterial(key, hexOfMaterial(material));
  });
}

/** A part material's surface by its name in the item, for an item from parts that names none (the AI build's older files). */
const PART_NAMES: {pattern: RegExp; surface: (light: number) => string}[] = [
  {pattern: /leather/i, surface: () => 'leather'},
  {
    pattern: /fabric|cushion|upholster|textile|cloth|pillow|seat|sofa|velvet|linen|boucle|wool/i,
    surface: () => 'woven',
  },
  {pattern: /wood|oak|walnut|timber|veneer|plank/i, surface: light => (light > 0.45 ? 'oak' : 'walnut')},
  {
    pattern: /marble|granite|stone|worktop|counter/i,
    surface: light => (light > 0.6 ? 'marbleWhite' : light > 0.25 ? 'graniteGrey' : 'stoneVeined'),
  },
];

/** A part's material: its real one (tex, or the one its name means) in real materials, else the shared plain one. */
function partMaterial(m: PartMaterial, name: string): THREE.Material {
  const plain = mat(m.color, m.rough ?? 0.6, m.metal ?? 0);
  if (!realMaterials()) return plain;
  // a key given: its surface, or plain when it is none this editor knows (a newer file's, or "none" to keep it plain)
  if (m.tex !== undefined) return isSurface(m.tex) ? surfaceMaterial(m.tex, m.color) : plain;
  if ((m.metal ?? 0) >= 0.5 && (m.rough ?? 0.6) >= BRUSHED_LEAST)
    return surfaceMaterial('brushedMetal', m.color);
  const light = new THREE.Color(m.color).getHSL({h: 0, s: 0, l: 0}).l;
  const byName = PART_NAMES.find(entry => entry.pattern.test(name));
  return byName ? surfaceMaterial(byName.surface(light), m.color) : plain;
}

// ---------- a plain box ----------
// What an item is drawn as when what it says it is cannot be built: a box of the item's size in its colour, slightly rounded
// (an unknown model, parts that do not pass checkItem, a model whose generator failed on this item's values).
const PLAIN_SIZE_METRES = 0.5;
function plainBox(item: Item3d): THREE.Group {
  const sizeOr = (size: number | undefined): number =>
    Number.isFinite(size) && size! > 0 ? size! : PLAIN_SIZE_METRES;
  const w = sizeOr(item.w);
  const d = sizeOr(item.d);
  const h = sizeOr(item.h);
  const inner = new THREE.Group();
  part(inner, w, h, d, finish(item.color || 'white'), 0, 0, 0, Math.min(0.015, w / 4, d / 4, h / 4));
  const g = new THREE.Group();
  const b = bake(inner);
  b.position.y = zOf(item);
  g.add(b);
  // the tests tell a plain box from the model it stands in for
  g.userData.plainBox = true;
  return g;
}
// ---------- an item from parts (model 'parts', parts.ts) ----------
// The parts describe the item at its own size (parts.w/d/h); resized on the plan, it is stretched to the item's w/d/h along each axis.
// Shared materials (mat) and merged by material, like a generated item. Parts that do not pass checkItem (a plan from HA or the history
// is not checked by plan-file.ts) — a plain box of the item's size.
function partsObject(item: Item3d): THREE.Group {
  const P = item.parts;
  if (!P || checkItem(P).length) return plainBox(item);
  const {w = P.w, d = P.d, h = P.h} = item;
  const inner = new THREE.Group();
  const built = buildItem(P, partMaterial);
  inner.add(built);
  // checked parts have their size, so an item without one takes theirs
  inner.scale.set(w / P.w, h / P.h, d / P.d);
  // where it shows what Home Assistant tells of it: kept apart from the merging, as an appliance's on-look is
  const places = livePlacesOf(inner, built, P, bake);
  const g = new THREE.Group();
  const b = bake(inner);
  b.position.y = zOf(item);
  g.add(b);
  if (places) {
    places.set(!!item.power?.on && item.power.ok, item.power);
    g.userData.livePlaces = places;
    g.userData.setPower = (on: boolean, power?: SwitchPower): void => places.set(on, power);
    if (places.hasTurning()) g.userData.tickPower = (seconds: number): void => places.step(seconds);
  }
  return g;
}
// An item in 3D, by its model. One item must not take the whole home down (D-095, 2026-11-14): a model this catalog does not
// have, or one whose generator fails on this item's values (a variant or a colour from a newer editor), is a plain box of its size.
export function makeObject(item: Item3d): THREE.Group {
  if (isMountedLight(item)) return buildFacade(new THREE.Group(), item, bake);
  const c = byId(item.model);
  if (!c) return plainBox(item);
  try {
    return modelObject(item, c);
  } catch (error) {
    console.warn(`Home Twin: furniture "${item.id}" (${item.model}) drawn as a box:`, error);
    return plainBox(item);
  }
}
function modelObject(item: Item3d, c: Entry): THREE.Group {
  if (c.run) return runObject(item, c);
  // loadKenney has loaded every Kenney model before the first item is drawn
  if (c.kind === 'kenney') return kenney.get(c.id)!.clone(true);
  if (c.id === 'parts') return partsObject(item);
  // hanging items at their own height (f.z), left/right by mirroring across the width; parts merged by material
  const g = new THREE.Group();
  const inner = new THREE.Group();
  // every generated model has a colour in the catalog (furniture3d.test.ts); a variant is [key, name, extra]
  const look = {
    ...item,
    color: item.color || c.color!,
    v: item.v || (c.vars?.[0][0] as string | undefined),
  };
  GEN[c.id](inner, look);
  // an item a switch powers: its on-look, kept apart from the merging (power-looks.ts, D-147)
  if (item.power) dressForPower(inner, look);
  const b = bake(inner);
  realize(b, item, c);
  b.position.y = zOf(item);
  if (item.mx) b.scale.x = -1;
  g.add(b);
  // curtains and blinds move in place (D-122); a robot vacuum drives off its dock; an appliance shows its switch on or off
  // (D-147: setPower, and tickPower while it moves when on)
  if (inner.userData.setOpen) g.userData.setOpen = inner.userData.setOpen;
  if (inner.userData.setLevel) g.userData.setLevel = inner.userData.setLevel;
  if (inner.userData.setPower) g.userData.setPower = inner.userData.setPower;
  if (inner.userData.waterMotion) g.userData.waterMotion = true;
  if (inner.userData.tickPower) g.userData.tickPower = inner.userData.tickPower;
  if (item.model === 'mower' && item.power) {
    let phase = 0;
    g.userData.setPass = (distance: number): void => {
      if (!distance) {
        b.position.z = phase = 0;
        delete g.userData.tickPower;
        return;
      }
      g.userData.tickPower = (dt: number): void => {
        phase += (0.46 * Math.min(dt, 0.1)) / distance;
        b.position.z = (distance * (1 - Math.cos(phase))) / 2;
      };
    };
  }
  if (inner.userData.rover) g.userData.rover = inner.userData.rover;
  return g;
}
// How long one turn of drawing the catalog's pictures may hold the page (ms): a few pictures a turn, the page answers between them.
const THUMBNAIL_TURN_MS = 12;
// How often the pictures that wait for the surfaces look whether they are decoded (ms).
const SURFACES_LOOK_MS = 50;

/** What a catalog picture is of: a card's key, its model, its variant and its size (catalog-cards.ts). */
export interface ThumbnailSubject {
  key: string;
  model: string;
  parts?: FurnitureItem['parts'];
  v?: string;
  w: number;
  d: number;
  h: number;
  /** Its colour, when not the model's. */
  color?: string;
}

/** Calls next once no surface's pictures are being decoded: at once if none are. */
function whenSurfacesDecoded(next: () => void): void {
  if (!surfacesPending()) {
    setTimeout(next, 0);
    return;
  }
  const look = setInterval(() => {
    if (surfacesPending()) return;
    clearInterval(look);
    next();
  }, SURFACES_LOOK_MS);
}

/**
 * Pictures for the catalog, each card rendered separately, a few at a time between the page's turns: drawn in one go they held
 * the page up for most of a second (longer on a slow computer). onPicture gets each one as it is drawn (a PNG data URL), in the
 * order given, so the cards shown first come first.
 */
export function drawThumbnails(
  subjects: ThumbnailSubject[],
  onPicture: (key: string, picture: string) => void,
  size = 112,
): void {
  const r = new THREE.WebGLRenderer({antialias: true, alpha: true, preserveDrawingBuffer: true});
  r.setSize(size, size);
  r.setPixelRatio(1);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9c8268, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
  const drawOne = (subject: ThumbnailSubject): string => {
    // a catalog picture: only the item's look, not an item placed on a plan
    const entry = byId(subject.model);
    const look = {
      model: subject.model,
      parts: subject.parts,
      w: subject.w,
      d: subject.d,
      h: subject.h,
      color: subject.color || entry?.color || 'oak',
      ...(subject.v ? {v: subject.v} : {}),
      // a thing with a display is pictured with it lit
      ...(subject.parts?.live ? {power: samplePower(subject.parts)} : {}),
    };
    const obj = makeObject(look as Item3d);
    scene.add(obj);
    const box = new THREE.Box3().setFromObject(obj);
    const s = box.getSize(new THREE.Vector3());
    const ctr = box.getCenter(new THREE.Vector3());
    const R = Math.max(s.x, s.y, s.z) * 0.72;
    Object.assign(cam, {left: -R, right: R, top: R, bottom: -R});
    cam.updateProjectionMatrix();
    cam.position.copy(ctr).add(new THREE.Vector3(1.4, 1.1, 2).normalize().multiplyScalar(10));
    cam.lookAt(ctr);
    r.render(scene, cam);
    const picture = r.domElement.toDataURL();
    scene.remove(obj);
    return picture;
  };
  let next = 0;
  // Drawn while a surface's pictures were still being decoded: wood is black until they are, as when the page opens on the
  // catalog. The drawing itself asks for them, so these are drawn once more as soon as all are there, before the rest: the
  // first cards are the ones in view.
  const waiting: ThumbnailSubject[] = [];
  const nextSubject = (): ThumbnailSubject | undefined => {
    if (waiting.length && !surfacesPending()) return waiting.shift();
    const subject = subjects[next];
    next += 1;
    return subject;
  };
  const turn = (): void => {
    const turnStart = performance.now();
    while (performance.now() - turnStart < THUMBNAIL_TURN_MS) {
      const subject = nextSubject();
      if (!subject) break;
      const picture = drawOne(subject);
      if (surfacesPending()) waiting.push(subject);
      else onPicture(subject.key, picture);
    }
    if (next < subjects.length) {
      setTimeout(turn, 0);
      return;
    }
    if (waiting.length) {
      whenSurfacesDecoded(turn);
      return;
    }
    r.dispose();
    // The context is let go now, not when the page drops the canvas: the geometry of every catalog item (~66 MB) and its
    // shaders stayed on the GPU for as long as the page was open.
    r.forceContextLoss();
  };
  turn();
}
