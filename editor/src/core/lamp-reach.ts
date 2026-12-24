// How far each lamp's light gets, whichever way it goes (the home seen at eye level): the shadows of a table and its chairs under
// a ceiling lamp, of a doorway on the hall's floor. The home (home-proxy.ts) is drawn as each lamp sees it, only how far off
// everything is; that is laid out on a small square map, blurred by as much as the lamp is large, and kept: a lamp switched
// on or dimmed costs nothing, only a thing moved does. The maps are read in inside-glsl.ts (htReached).
import * as THREE from 'three';
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js';
import {OCTAHEDRON_GLSL, REACH_LAYERS, REACH_METRES} from './inside-glsl.ts';

/** A lamp, or a window by day, whose light things stand in the way of. */
export interface ReachingLamp {
  light: THREE.Light;
  at: THREE.Vector3;
  /** Nearer than this to its middle only a wall is in its way: its own shade and foot are not, metres. */
  clear: number;
  /** How large it is seen from what it lights, radians: its shadows' edges are as soft. */
  size: number;
  /** Its shade: what goes through it and past it, as shares, and how high and low its openings are (sines); none: bare. */
  shade: {through: number; past: number; up: number; down: number} | null;
}

const SEEN_PIXELS = 192;
const MAP_PIXELS = 256;
// How many lamps' maps are drawn in one frame.
const LAMPS_A_FRAME = 3;
const NO_LAYER = -1;

/** One lamp's place among the maps. */
interface Layer {
  light: THREE.Light;
  /** Where it was when its map was drawn. */
  drawnFor: string;
}

const lampKey = ({at, clear, size}: ReachingLamp, home: number): string =>
  `${at
    .toArray()
    .map(metres => metres.toFixed(2))
    .join()}|${clear}|${size}|${home}`;

export class LampReach {
  readonly maps = new THREE.WebGLArrayRenderTarget(MAP_PIXELS, MAP_PIXELS, REACH_LAYERS, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  /** Each map's lamp: where it is, and its shade (htReachLamp, htReachShade). */
  readonly lamps = Array.from({length: REACH_LAYERS}, () => new THREE.Vector4());
  readonly shades = Array.from({length: REACH_LAYERS}, () => new THREE.Vector4());

  private readonly renderer: THREE.WebGLRenderer;
  private readonly layers: Array<Layer | null> = new Array(REACH_LAYERS).fill(null);
  private readonly seen = new THREE.WebGLCubeRenderTarget(SEEN_PIXELS, {
    type: THREE.HalfFloatType,
    format: THREE.RedFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  private readonly cameras = cubeCameras();
  private readonly farness = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {from: {value: new THREE.Vector3()}, clear: {value: 0}},
    vertexShader: `attribute vec4 paint;varying vec3 spot;varying float wall;
void main(){spot=position;wall=paint.a;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0);}`,
    fragmentShader: `varying vec3 spot;varying float wall;uniform vec3 from;uniform float clear;
void main(){float far=distance(spot,from);
  if(far<clear&&wall<0.5)discard;
  gl_FragColor=vec4(far/${REACH_METRES.toFixed(1)});}`,
  });
  private readonly laidOut = new FullScreenQuad(layOutMaterial(this.seen.texture));

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
  }

  /** Which map is a light's; −1: it has none, or it is not drawn yet. */
  layerOf(light: THREE.Light): number {
    return this.layers.findIndex(layer => layer?.light === light && layer.drawnFor !== '');
  }

  /**
   * Draws the maps that are missing or older than the home as it is now (its number), the lamps handed first first.
   * → true: some are still to be drawn.
   */
  keepUp(lamps: ReachingLamp[], home: THREE.Scene, version: number): boolean {
    const wanted = lamps.slice(0, REACH_LAYERS);
    const wantedLights = new Set(wanted.map(lamp => lamp.light));
    let left = LAMPS_A_FRAME;
    let more = false;
    for (const lamp of wanted) {
      const layer = this.layerFor(lamp.light, wantedLights);
      if (layer === NO_LAYER) continue;
      const kept = this.layers[layer]!;
      const key = lampKey(lamp, version);
      this.shades[layer].set(
        lamp.shade?.up ?? 0,
        lamp.shade?.down ?? 0,
        lamp.shade?.through ?? 0,
        lamp.shade?.past ?? 0,
      );
      if (kept.drawnFor === key) continue;
      if (left === 0) {
        more = true;
        continue;
      }
      left -= 1;
      this.draw(lamp, layer, home);
      kept.drawnFor = key;
    }
    return more;
  }

  /** The light's own map, or one no lamp wanted now has. */
  private layerFor(light: THREE.Light, wanted: Set<THREE.Light>): number {
    const own = this.layers.findIndex(layer => layer?.light === light);
    if (own >= 0) return own;
    const free = this.layers.findIndex(layer => layer === null || !wanted.has(layer.light));
    if (free >= 0) this.layers[free] = {light, drawnFor: ''};
    return free;
  }

  private draw(lamp: ReachingLamp, layer: number, home: THREE.Scene): void {
    const {renderer} = this;
    this.lamps[layer].set(lamp.at.x, lamp.at.y, lamp.at.z, 1);
    this.farness.uniforms.from.value.copy(lamp.at);
    this.farness.uniforms.clear.value = lamp.clear;
    home.overrideMaterial = this.farness;
    this.cameras.forEach((camera, face) => {
      camera.position.copy(lamp.at);
      camera.updateMatrixWorld();
      renderer.setRenderTarget(this.seen, face);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear();
      renderer.render(home, camera);
    });
    home.overrideMaterial = null;
    const {uniforms} = this.laidOut.material as THREE.ShaderMaterial;
    uniforms.size.value = lamp.size;
    renderer.setRenderTarget(this.maps, layer);
    this.laidOut.render(renderer);
  }

  /** Another home, or another floor: no map is anyone's. */
  forget(): void {
    this.layers.fill(null);
  }

  dispose(): void {
    this.maps.dispose();
    this.seen.dispose();
    this.farness.dispose();
    (this.laidOut.material as THREE.Material).dispose();
    this.laidOut.dispose();
  }
}

/** The six cameras of a cube picture, turned as WebGL has its faces (three.js's CubeCamera). */
export function cubeCameras(): THREE.PerspectiveCamera[] {
  const faces: Array<[THREE.Vector3Tuple, THREE.Vector3Tuple]> = [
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
      [0, 0, -1],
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
  return faces.map(([ahead, up]) => {
    // the turned lens is WebGL's: a cube's faces are pictures seen from outside it
    const camera = new THREE.PerspectiveCamera(-90, 1, 0.03, 60);
    camera.up.fromArray(up);
    camera.lookAt(...ahead);
    return camera;
  });
}

/** Six pictures laid out on one square, each spot of it the average of those round it, by the lamp's size. */
function layOutMaterial(seen: THREE.CubeTexture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
    uniforms: {seen: {value: seen}, size: {value: 0.05}},
    vertexShader: 'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader: `
varying vec2 at;
uniform samplerCube seen;
uniform float size;
${OCTAHEDRON_GLSL}
const float KEPT_STEPS=256.0;
void main(){
  vec3 way=htWayOf(at);
  vec3 across=normalize(cross(way,abs(way.y)<0.9?vec3(0.0,1.0,0.0):vec3(1.0,0.0,0.0)));
  vec3 along=cross(way,across);
  float gets=0.0;float squared=0.0;float all=0.0;
  // a spiral of looks round the way, more weight to the middle
  for(int i=0;i<48;i++){
    float out1=sqrt((float(i)+0.5)/48.0);
    float turn=float(i)*2.39996323;
    vec3 look=way+(across*cos(turn)+along*sin(turn))*out1*size;
    float far=min(textureCube(seen,look).r,1.0);
    float weight=1.0-0.7*out1*out1;
    gets+=far*weight;squared+=far*far*weight;all+=weight;
  }
  gets/=all;squared/=all;
  float getsKept=floor(gets*KEPT_STEPS)/KEPT_STEPS;
  float squaredKept=floor(squared*KEPT_STEPS)/KEPT_STEPS;
  gl_FragColor=vec4(getsKept,gets-getsKept,squaredKept,squared-squaredKept);
}`,
  });
}
