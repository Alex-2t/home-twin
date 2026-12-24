// The light that comes back from everything it falls on, in the home seen at eye level: the ceiling lit by the floor, a corner lit
// by the wall beside it, warm from oak and green from a green sofa. What every point of the rooms' grids (bounce-layout.ts)
// sees round itself is drawn once, not as a picture but as what is there: where, what colour, facing which way. How that is lit
// is worked out from it anew whenever a lamp or the day changes, every spot by the lamps and by the light of the grids
// themselves as it was a moment ago: so light goes on from wall to wall, once more each time. inside-glsl.ts reads the grids.
import * as THREE from 'three';
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js';
import {bounceLayout, POINT_STEP_METRES, pointSources} from './bounce-layout.ts';
import {LIGHT_GRIDS_GLSL} from './inside-glsl.ts';
import {FINISH_GLSL} from './surfaces.ts';
import type {BounceLayout, LitRoom} from './bounce-layout.ts';
import type {AoUniforms} from './surfaces.ts';
import type {Point} from './types.ts';
import type {ProxyPart} from './home-proxy.ts';
import type {LampReach} from './lamp-reach.ts';

/** The light the home stands in: what comes from outside. */
export interface OutsideLight {
  /** The way to the sun and its light; none: no sun. */
  sun: {way: THREE.Vector3; light: THREE.Color} | null;
  /** The light from the sky and from the ground, as it looks from inside. */
  above: THREE.Color;
  below: THREE.Color;
}

/** A light source of the home and how strong it is for the eye inside. */
export interface HomeLight {
  light: THREE.Light;
  strength: number;
}

// Each side of what a point sees is this many pixels across: enough for where the light comes from, not for what it is.
const SEEN_PIXELS = 12;
const TILE_WIDTH = SEEN_PIXELS * 6;
const TILES_ACROSS = 28;
const POINTS_A_FRAME = 24;
const SEEN_NEAR = 0.02;
const SEEN_FAR = 45;
// A point that sees more than this share of things from behind is inside one: a wardrobe, a wall.
const BEHIND_SHARE = 0.2;
// How many times the light goes on from wall to wall after the last change.
const BOUNCES = 14;
// After this many most of the light is where it will be.
const FIRST_BOUNCES = 4;
const MOST_LAMPS = 64;
const LAMP_TEXELS = 4;
const SUN_PIXELS = 1024;
// Under the open sky a terrace has many times the light of a room, more than one picture can show: it is given less.
const OPEN_AIR_SHARE = 0.3;

// The eye gets used to the light within about this far of it.
const LIGHT_SEEN_METRES = 2.5;

const FACE_WAYS_GLSL = `
vec3 htFaceWay(int face,vec2 at){
  if(face==0)return vec3(1.0,at.y,at.x);
  if(face==1)return vec3(-1.0,at.y,-at.x);
  if(face==2)return vec3(at.x,1.0,at.y);
  if(face==3)return vec3(-at.x,-1.0,at.y);
  if(face==4)return vec3(-at.x,at.y,1.0);
  return vec3(at.x,at.y,-1.0);}
`;
const FACES: Array<[THREE.Vector3Tuple, THREE.Vector3Tuple]> = [
  [
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [-1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [0, 0, 1],
  ],
  [
    [0, -1, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [0, 1, 0],
  ],
];

/** What depends on the home's rooms: the points and the textures of their size. */
interface Grids {
  layout: BounceLayout;
  /** What the points see: where it is, its colour, the side it faces. */
  seen: THREE.WebGLRenderTarget;
  /** The light on it. */
  lit: THREE.WebGLRenderTarget;
  /** The light at the points: red, green and blue one over another. */
  light: THREE.WebGL3DRenderTarget;
  /** Which point's light each place of the grids takes, and how much of it. */
  sources: THREE.DataTexture;
  spaces: THREE.DataTexture;
  /** How light it is at each place, to be read back. */
  lightness: THREE.WebGLRenderTarget;
}

export class BounceLight {
  /** The home as light sees it: lamp-reach.ts draws it too. */
  readonly home = new THREE.Scene();
  readonly uniforms: Record<string, THREE.IUniform>;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly thing: THREE.ShaderMaterial;
  private readonly wall: THREE.ShaderMaterial;
  private readonly camera = new THREE.PerspectiveCamera(90, 1, SEEN_NEAR, SEEN_FAR);
  private readonly lampRows = new Float32Array(MOST_LAMPS * LAMP_TEXELS * 4);
  private readonly lampTexture = new THREE.DataTexture(
    this.lampRows,
    LAMP_TEXELS,
    MOST_LAMPS,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  private readonly lighting: FullScreenQuad;
  private readonly gathering: FullScreenQuad;
  private readonly sunCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 120);
  private readonly sunSeen = new THREE.WebGLRenderTarget(SUN_PIXELS, SUN_PIXELS, {
    type: THREE.HalfFloatType,
    format: THREE.RedFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
  private readonly sunFarness = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `varying float far;
void main(){vec4 seen=viewMatrix*vec4(position,1.0);far=-seen.z;gl_Position=projectionMatrix*seen;}`,
    fragmentShader: 'varying float far;void main(){gl_FragColor=vec4(far-60.0);}',
  });
  private grids: Grids | null = null;
  // the points still to be drawn, the nearest to the eye first; how many bounces are still to come
  private toSee: number[] = [];
  private sourcesDue = false;
  private bouncesLeft = 0;
  private lightKey = '';
  private sunDrawnFor = '';
  private homeVersion = 0;
  private readonly measuring = new FullScreenQuad(measuringMaterial());
  private lightness: Float32Array | null = null;
  private reading = false;

  constructor(renderer: THREE.WebGLRenderer, reach: LampReach, finishes: AoUniforms) {
    this.renderer = renderer;
    this.lampTexture.needsUpdate = true;
    this.uniforms = {
      htBounce: {value: null},
      htSpaces: {value: null},
      htReach: {value: reach.maps.texture},
      htSpacesBox: {value: new THREE.Vector4(0, 0, 1, 1)},
      htBounceSize: {value: new THREE.Vector4(1, 1, 1, 1)},
      htLayers: {value: new THREE.Vector2(0, 1)},
      htReachLamp: {value: reach.lamps},
      htReachShade: {value: reach.shades},
    };
    this.thing = seenMaterial(null);
    this.wall = seenMaterial(finishes);
    this.lighting = new FullScreenQuad(
      lightingMaterial(this.uniforms, this.lampTexture, this.sunSeen.texture),
    );
    this.gathering = new FullScreenQuad(gatheringMaterial());
  }

  /** Whether every point has seen the home and the light has gone round it: the grids are worth showing. */
  get ready(): boolean {
    return (
      this.grids !== null &&
      !this.toSee.length &&
      !this.sourcesDue &&
      this.bouncesLeft <= BOUNCES - FIRST_BOUNCES
    );
  }
  get layout(): BounceLayout | null {
    return this.grids?.layout ?? null;
  }
  get version(): number {
    return this.homeVersion;
  }

  /** The rooms are others: grids of their own, dark until they have seen the home. */
  setRooms(rooms: LitRoom[], height: number): void {
    this.dropGrids();
    const layout = bounceLayout(rooms, height);
    if (!layout) return;
    this.grids = newGrids(layout);
    const {map, columns, rows, heights} = layout;
    this.uniforms.htBounce.value = this.grids.light.texture;
    this.uniforms.htSpaces.value = this.grids.spaces;
    this.uniforms.htSpacesBox.value.set(map.x0, map.y0, 20 / map.cols, 20 / map.rows);
    this.uniforms.htBounceSize.value.set(columns, rows, heights.length, 1 / POINT_STEP_METRES);
    this.uniforms.htLayers.value.set(heights[0], 1 / (heights[1] - heights[0]));
  }

  /** The home as it stands now: every point looks at it again, those nearest to the eye first. */
  setHome(parts: ProxyPart[], eye: THREE.Vector3): void {
    this.clearHome();
    for (const {geometry, wall} of parts) {
      const mesh = new THREE.Mesh(geometry, wall ? this.wall : this.thing);
      mesh.matrixAutoUpdate = false;
      this.home.add(mesh);
    }
    this.homeVersion += 1;
    this.sunDrawnFor = '';
    if (!this.grids) return;
    const {points} = this.grids.layout;
    const from = points.map(({at}) => Math.hypot(at[0] - eye.x, at[1] - eye.y, at[2] - eye.z));
    this.toSee = points.map((_, index) => index).sort((a, b) => from[a] - from[b]);
    this.sourcesDue = true;
    this.lightKey = '';
  }

  /** One frame's share of the work. → true: the light has changed, or is about to. */
  step(lights: HomeLight[], outside: OutsideLight, reach: LampReach): boolean {
    const {grids} = this;
    if (!grids || !this.home.children.length) return false;
    if (this.toSee.length) {
      this.see(grids, this.toSee.splice(0, POINTS_A_FRAME));
      return true;
    }
    if (this.sourcesDue) {
      this.findSources(grids);
      return true;
    }
    this.lookFromSun(outside);
    const key = this.setLamps(lights, outside, reach, grids.layout);
    if (key !== this.lightKey) {
      this.lightKey = key;
      this.bouncesLeft = BOUNCES;
    }
    if (this.bouncesLeft === 0) return false;
    this.bouncesLeft -= 1;
    this.bounce(grids);
    if (this.bouncesLeft === BOUNCES - FIRST_BOUNCES || this.bouncesLeft === 0)
      void this.readLightness(grids);
    return true;
  }

  // ---------- what the points see ----------

  private see(grids: Grids, points: number[]): void {
    const {renderer, camera} = this;
    const {seen, layout} = grids;
    renderer.setClearColor(0x000000, 0);
    seen.scissorTest = true;
    for (const index of points) {
      camera.position.fromArray(layout.points[index].at);
      const left = (index % TILES_ACROSS) * TILE_WIDTH;
      const bottom = Math.floor(index / TILES_ACROSS) * SEEN_PIXELS;
      FACES.forEach(([ahead, up], face) => {
        camera.up.fromArray(up);
        camera.lookAt(
          camera.position.x + ahead[0],
          camera.position.y + ahead[1],
          camera.position.z + ahead[2],
        );
        seen.viewport.set(left + face * SEEN_PIXELS, bottom, SEEN_PIXELS, SEEN_PIXELS);
        seen.scissor.copy(seen.viewport);
        renderer.setRenderTarget(seen);
        renderer.clear();
        renderer.render(this.home, camera);
      });
    }
    seen.scissorTest = false;
    seen.viewport.set(0, 0, seen.width, seen.height);
  }

  /** The points inside a wardrobe or a wall see its back: the places of the grid there take the light of the nearest good one. */
  private findSources(grids: Grids): void {
    const {renderer} = this;
    this.sourcesDue = false;
    const {layout, seen} = grids;
    const places = new Float32Array(seen.width * seen.height * 4);
    renderer.readRenderTargetPixels(seen, 0, 0, seen.width, seen.height, places);
    const isGood = (point: number): boolean => {
      const left = (point % TILES_ACROSS) * TILE_WIDTH;
      const bottom = Math.floor(point / TILES_ACROSS) * SEEN_PIXELS;
      let behind = 0;
      for (let row = 0; row < SEEN_PIXELS; row++)
        for (let column = 0; column < TILE_WIDTH; column++)
          if (places[((bottom + row) * seen.width + left + column) * 4 + 3] < 0) behind += 1;
      return behind < BEHIND_SHARE * TILE_WIDTH * SEEN_PIXELS;
    };
    const sources = pointSources(layout, isGood);
    const data = grids.sources.image.data as Float32Array;
    sources.forEach((point, place) => {
      data[place * 4] = point;
      data[place * 4 + 1] = point >= 0 && layout.spaces[layout.points[point].space].open ? OPEN_AIR_SHARE : 1;
    });
    grids.sources.needsUpdate = true;
  }

  // ---------- the light on it ----------

  /** The lamps that are on, as the shader reads them; the key tells whether anything of the light has changed. */
  private setLamps(
    lights: HomeLight[],
    outside: OutsideLight,
    reach: LampReach,
    layout: BounceLayout,
  ): string {
    const {uniforms} = this.lighting.material as THREE.ShaderMaterial;
    const rows = this.lampRows;
    let count = 0;
    const forward = new THREE.Vector3();
    for (const {light, strength} of lights) {
      if (strength <= 0 || count === MOST_LAMPS) continue;
      const row = count * LAMP_TEXELS * 4;
      const {r, g, b} = light.color;
      const {x, y, z} = light.position;
      const layer = reach.layerOf(light);
      rows.set([x, y, z, 0], row);
      rows.set([r * strength, g * strength, b * strength, layer], row + 4);
      rows.set([0, -1, 0, spaceAt(layout, x, -z)], row + 8);
      rows.set([0, 0, 0, 0], row + 12);
      if ((light as THREE.SpotLight).isSpotLight) {
        const spot = light as THREE.SpotLight;
        forward.copy(spot.target.position).sub(spot.position).normalize();
        rows[row + 3] = 1;
        rows.set([forward.x, forward.y, forward.z], row + 8);
        rows.set([Math.cos(spot.angle), Math.cos(spot.angle * (1 - spot.penumbra))], row + 12);
      } else if ((light as THREE.RectAreaLight).isRectAreaLight) {
        const area = light as THREE.RectAreaLight;
        forward.set(0, 0, -1).applyQuaternion(area.quaternion);
        rows[row + 3] = 2;
        rows.set([forward.x, forward.y, forward.z], row + 8);
        rows[row + 12] = area.width * area.height;
      }
      count += 1;
    }
    rows.fill(0, count * LAMP_TEXELS * 4);
    uniforms.lampCount.value = count;
    uniforms.above.value.copy(outside.above);
    uniforms.below.value.copy(outside.below);
    uniforms.sunLight.value.copy(outside.sun?.light ?? new THREE.Color(0, 0, 0));
    if (outside.sun) uniforms.sunWay.value.copy(outside.sun.way);
    let key = `${this.sunDrawnFor}|${outside.above.getHex()}|${outside.sun?.light.getHexString()}`;
    for (let i = 0; i < count * LAMP_TEXELS * 4; i++) key += rows[i].toFixed(2);
    if (key !== this.lightKey) this.lampTexture.needsUpdate = true;
    return key;
  }

  /** What the sun reaches: through the windows, onto the floor. */
  private lookFromSun({sun}: OutsideLight): void {
    if (!sun || !this.grids) return;
    const key = `${this.homeVersion}|${sun.way.toArray().map(part => part.toFixed(3))}`;
    if (key === this.sunDrawnFor) return;
    this.sunDrawnFor = key;
    const {renderer, sunCamera} = this;
    const {map} = this.grids.layout;
    const wide = map.cols / 20;
    const long = map.rows / 20;
    const middle = new THREE.Vector3(map.x0 + wide / 2, 1, -(map.y0 + long / 2));
    const reach = Math.hypot(wide, long) / 2 + 1.5;
    Object.assign(sunCamera, {left: -reach, right: reach, top: reach, bottom: -reach});
    sunCamera.position.copy(middle).addScaledVector(sun.way, 60);
    sunCamera.lookAt(middle);
    sunCamera.updateProjectionMatrix();
    sunCamera.updateMatrixWorld();
    this.home.overrideMaterial = this.sunFarness;
    renderer.setRenderTarget(this.sunSeen);
    renderer.setClearColor(0xffffff, 1);
    renderer.clear();
    renderer.render(this.home, sunCamera);
    this.home.overrideMaterial = null;
    const {uniforms} = this.lighting.material as THREE.ShaderMaterial;
    uniforms.fromSun.value.multiplyMatrices(sunCamera.projectionMatrix, sunCamera.matrixWorldInverse);
    uniforms.sunView.value.copy(sunCamera.matrixWorldInverse);
  }

  /** The light goes on once more: onto everything the points see, and from there to the points. */
  private bounce(grids: Grids): void {
    const {renderer} = this;
    const lighting = this.lighting.material as THREE.ShaderMaterial;
    const [places, paints, sides] = grids.seen.textures;
    lighting.uniforms.places.value = places;
    lighting.uniforms.paints.value = paints;
    lighting.uniforms.sides.value = sides;
    renderer.setRenderTarget(grids.lit);
    this.lighting.render(renderer);
    const gathering = this.gathering.material as THREE.ShaderMaterial;
    gathering.uniforms.lit.value = grids.lit.texture;
    gathering.uniforms.sources.value = grids.sources;
    const layers = grids.layout.heights.length;
    gathering.uniforms.rows.value = grids.layout.rows;
    for (let channel = 0; channel < 3; channel++) {
      gathering.uniforms.channel.value.set(+(channel === 0), +(channel === 1), +(channel === 2));
      for (let layer = 0; layer < layers; layer++) {
        gathering.uniforms.layer.value = layer;
        renderer.setRenderTarget(grids.light, channel * layers + layer);
        this.gathering.render(renderer);
      }
    }
  }

  /** How light it is at every point, all round: read back a frame or two later, so that nothing waits for it. */
  private async readLightness(grids: Grids): Promise<void> {
    if (this.reading) return;
    this.reading = true;
    const {renderer} = this;
    const {uniforms} = this.measuring.material as THREE.ShaderMaterial;
    uniforms.light.value = grids.light.texture;
    uniforms.size.value.set(grids.layout.columns, grids.layout.rows, grids.layout.heights.length);
    renderer.setRenderTarget(grids.lightness);
    this.measuring.render(renderer);
    const {width, height} = grids.lightness;
    const values = new Float32Array(width * height * 4);
    try {
      await renderer.readRenderTargetPixelsAsync(grids.lightness, 0, 0, width, height, values);
      if (this.grids === grids) this.lightness = values;
    } catch {
      // the page is going, or the graphics were lost: the eye keeps to what it was used to
    } finally {
      this.reading = false;
    }
  }

  /** How light it is all round a spot of a space, on the average of its points near it; null: not known yet. */
  lightNear(space: number, [x, y]: Point): number | null {
    const {grids, lightness} = this;
    if (!grids || !lightness) return null;
    const {columns, rows, points, spaces} = grids.layout;
    let sum = 0;
    let all = 0;
    for (const point of points) {
      if (point.space !== space) continue;
      const apart = Math.hypot(point.at[0] - x, -point.at[2] - y);
      const place = (point.layer * rows + point.row) * columns + spaces[space].offset + point.column;
      const share = 1 / (1 + (apart / LIGHT_SEEN_METRES) ** 2);
      sum += lightness[place * 4] * share;
      all += share;
    }
    return all ? sum / all : null;
  }

  private clearHome(): void {
    for (const mesh of this.home.children as THREE.Mesh[]) mesh.geometry.dispose();
    this.home.clear();
  }
  private dropGrids(): void {
    const {grids} = this;
    if (!grids) return;
    grids.seen.dispose();
    grids.lit.dispose();
    grids.light.dispose();
    grids.sources.dispose();
    grids.spaces.dispose();
    grids.lightness.dispose();
    this.grids = null;
    this.lightness = null;
    this.toSee = [];
    this.sourcesDue = false;
    this.bouncesLeft = 0;
    this.lightKey = '';
  }
  dispose(): void {
    this.clearHome();
    this.dropGrids();
    this.sunSeen.dispose();
    this.sunFarness.dispose();
    this.lampTexture.dispose();
    this.thing.dispose();
    this.wall.dispose();
    for (const pass of [this.lighting, this.gathering, this.measuring]) {
      (pass.material as THREE.Material).dispose();
      pass.dispose();
    }
  }
}

function spaceAt(layout: BounceLayout, x: number, y: number): number {
  const {map} = layout;
  const column = Math.floor((x - map.x0) * 20);
  const row = Math.floor((y - map.y0) * 20);
  if (column < 0 || row < 0 || column >= map.cols || row >= map.rows) return -1;
  return map.space[row * map.cols + column];
}

function newGrids(layout: BounceLayout): Grids {
  const {columns, rows, heights, points, spaces, map} = layout;
  const tilesUp = Math.ceil(points.length / TILES_ACROSS);
  const plain = {minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter} as const;
  const seen = new THREE.WebGLRenderTarget(TILES_ACROSS * TILE_WIDTH, tilesUp * SEEN_PIXELS, {
    ...plain,
    count: 3,
    type: THREE.FloatType,
  });
  // where things are needs a float's precision, their colour and side do not
  seen.textures[1].type = THREE.UnsignedByteType;
  seen.textures[2].type = THREE.UnsignedByteType;
  const lit = new THREE.WebGLRenderTarget(seen.width, seen.height, {
    ...plain,
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  const light = new THREE.WebGL3DRenderTarget(columns, rows, heights.length * 3, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  const floats = (width: number, height: number): THREE.DataTexture => {
    const texture = new THREE.DataTexture(
      new Float32Array(width * height * 4),
      width,
      height,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    texture.needsUpdate = true;
    return texture;
  };
  const spaceTexture = floats(map.cols, map.rows);
  const spaceData = spaceTexture.image.data as Float32Array;
  map.space.forEach((index, cell) => {
    const space = spaces[index];
    if (!space) {
      spaceData[cell * 4 + 2] = -1;
      return;
    }
    // its size and its first column in one number (htGridAt)
    const packed = space.offset + space.across * 1024 + space.along * 65536;
    spaceData.set([space.x0, space.y0, packed, index], cell * 4);
  });
  const lightness = new THREE.WebGLRenderTarget(columns, rows * heights.length, {
    ...plain,
    type: THREE.FloatType,
    depthBuffer: false,
  });
  const sources = floats(columns, rows * heights.length);
  return {layout, seen, lit, light, sources, spaces: spaceTexture, lightness};
}

/** Draws what is there: where, in what colour, facing which way. `finishes`: a wall, its colour from its finish. */
function seenMaterial(finishes: AoUniforms | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    toneMapped: false,
    uniforms: finishes ? {...finishes} : {},
    vertexShader: `
in vec4 faces;
in vec4 paint;
out vec3 htPos;
out vec3 htNrm;
out vec4 look;
void main(){
  htPos=position;htNrm=faces.xyz;look=vec4(paint.rgb*paint.rgb,faces.w);
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0);}`,
    fragmentShader: `
in vec3 htPos;
in vec3 htNrm;
in vec4 look;
layout(location=0) out highp vec4 place;
layout(location=1) out highp vec4 paint;
layout(location=2) out highp vec4 side;
${finishes ? FINISH_GLSL : ''}
void main(){
  vec4 color=vec4(look.rgb,1.0);
  ${finishes ? 'htFinish(color);' : ''}
  vec3 facing=normalize(htNrm);
  bool behind=!gl_FrontFacing;
  // a leaf or a picture has no back to be inside of: it faces whoever looks
  if(behind&&look.a>0.5){facing=-facing;behind=false;}
  place=vec4(htPos,behind?-1.0:1.0);
  paint=vec4(sqrt(clamp(color.rgb,0.0,0.82)),1.0);
  side=vec4(facing*0.5+0.5,1.0);}`,
  });
}

/** The light on everything the points see: of the lamps, the windows and the sun, and what came back to it a moment ago. */
function lightingMaterial(
  shared: Record<string, THREE.IUniform>,
  lamps: THREE.DataTexture,
  sunSeen: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
    uniforms: {
      ...shared,
      places: {value: null},
      paints: {value: null},
      sides: {value: null},
      lamps: {value: lamps},
      lampCount: {value: 0},
      above: {value: new THREE.Color()},
      below: {value: new THREE.Color()},
      sunSeen: {value: sunSeen},
      sunWay: {value: new THREE.Vector3(0, 1, 0)},
      sunLight: {value: new THREE.Color(0, 0, 0)},
      fromSun: {value: new THREE.Matrix4()},
      sunView: {value: new THREE.Matrix4()},
    },
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader: `
${LIGHT_GRIDS_GLSL}
${FACE_WAYS_GLSL}
uniform highp sampler2D places;
uniform sampler2D paints;
uniform sampler2D sides;
uniform highp sampler2D lamps;
uniform highp sampler2D sunSeen;
uniform int lampCount;
uniform vec3 above;
uniform vec3 below;
uniform vec3 sunWay;
uniform vec3 sunLight;
uniform mat4 fromSun;
uniform mat4 sunView;
layout(location=0) out highp vec4 light;
const int FACE=${SEEN_PIXELS};
vec3 lampLight(int lamp,vec3 spot,vec3 side,float space){
  vec4 one=texelFetch(lamps,ivec2(0,lamp),0);
  vec4 two=texelFetch(lamps,ivec2(1,lamp),0);
  vec4 three=texelFetch(lamps,ivec2(2,lamp),0);
  vec4 four=texelFetch(lamps,ivec2(3,lamp),0);
  // with no shadows of its own a lamp lights its own room
  if(two.w<0.0&&three.w!=space)return vec3(0.0);
  vec3 way=one.xyz-spot;
  float squared=dot(way,way);
  way/=sqrt(max(squared,1e-6));
  float takes=dot(side,way);
  if(takes<=0.0)return vec3(0.0);
  float gives=1.0/max(squared,0.02);
  if(one.w>1.5){
    float towards=dot(three.xyz,-way);
    if(towards<=0.0)return vec3(0.0);
    gives=four.x*towards/(squared+four.x/3.14159265);
  }else if(one.w>0.5)gives*=smoothstep(four.x,four.y,dot(three.xyz,-way));
  vec3 lit=two.rgb*gives*takes;
  if(two.w>=0.0)lit*=htReached(int(two.w+0.5),spot+side*0.05);
  return lit;}
float sunReaches(vec3 spot){
  vec4 at=fromSun*vec4(spot,1.0);
  float far=-(sunView*vec4(spot,1.0)).z-60.0;
  return far<texture(sunSeen,at.xy*0.5+0.5).r+0.12?1.0:0.0;}
void main(){
  ivec2 texel=ivec2(gl_FragCoord.xy);
  vec4 place=texelFetch(places,texel,0);
  if(place.w==0.0){
    int across=texel.x%(FACE*6);
    vec2 at=(vec2(across%FACE,texel.y%FACE)+0.5)/float(FACE)*2.0-1.0;
    vec3 way=normalize(htFaceWay(across/FACE,at));
    light=vec4(mix(below,above,smoothstep(-0.05,0.15,way.y)),1.0);
    return;
  }
  if(place.w<0.0){light=vec4(0.0);return;}
  vec3 side=normalize(texelFetch(sides,texel,0).xyz*2.0-1.0);
  vec3 paint=texelFetch(paints,texel,0).rgb;
  paint*=paint;
  vec3 spot=place.xyz;
  vec3 before=spot+side*0.09;
  vec4 space=htSpaceAt(before);
  vec3 taken=vec3(0.0);
  for(int lamp=0;lamp<lampCount;lamp++)taken+=lampLight(lamp,spot,side,space.w);
  float toSun=dot(side,sunWay);
  if(toSun>0.0&&sunLight.r>0.0)taken+=sunLight*toSun*sunReaches(spot+side*0.05);
  vec3 at;
  float mean;
  if(htGridAt(before,space,at))taken+=htBounced(at,side,mean);
  // a spot right by a lamp would be a speck of light in one point's view and not in the next one's
  light=vec4(min(taken*paint/3.14159265,vec3(24.0)),1.0);}`,
  });
}

/** The light that comes to each point from all it sees, and which way most of it comes. */
function gatheringMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
    uniforms: {
      lit: {value: null},
      sources: {value: null},
      channel: {value: new THREE.Vector3()},
      layer: {value: 0},
      rows: {value: 1},
    },
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader: `
${FACE_WAYS_GLSL}
uniform highp sampler2D lit;
uniform highp sampler2D sources;
uniform vec3 channel;
uniform int layer;
uniform int rows;
layout(location=0) out highp vec4 light;
const int FACE=${SEEN_PIXELS};
void main(){
  ivec2 place=ivec2(gl_FragCoord.xy);
  vec4 source=texelFetch(sources,ivec2(place.x,place.y+layer*rows),0);
  if(source.x<0.0){light=vec4(0.0);return;}
  int point=int(source.x+0.5);
  ivec2 corner=ivec2((point%${TILES_ACROSS})*FACE*6,(point/${TILES_ACROSS})*FACE);
  vec4 sum=vec4(0.0);
  float all=0.0;
  for(int face=0;face<6;face++)
    for(int row=0;row<FACE;row++)
      for(int column=0;column<FACE;column++){
        vec2 at=(vec2(column,row)+0.5)/float(FACE)*2.0-1.0;
        float share=1.0/pow(1.0+dot(at,at),1.5);
        vec4 seen=texelFetch(lit,corner+ivec2(face*FACE+column,row),0);
        float much=dot(seen.rgb,channel)*share*seen.a;
        sum+=vec4(much,much*normalize(htFaceWay(face,at)));
        all+=share*seen.a;
      }
  light=sum/max(all,1e-4)*source.y;}`,
  });
}

/** How light it is at each place of the grids: the layers one over another in one picture. */
function measuringMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
    uniforms: {light: {value: null}, size: {value: new THREE.Vector3(1, 1, 1)}},
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader: `
uniform highp sampler3D light;
uniform vec3 size;
layout(location=0) out highp vec4 measured;
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy);
  int rows=int(size.y);
  int layers=int(size.z);
  ivec3 place=ivec3(at.x,at.y%rows,at.y/rows);
  float red=texelFetch(light,place,0).x;
  float green=texelFetch(light,place+ivec3(0,0,layers),0).x;
  float blue=texelFetch(light,place+ivec3(0,0,2*layers),0).x;
  measured=vec4(dot(vec3(red,green,blue),vec3(0.2126,0.7152,0.0722)));}`,
  });
}
