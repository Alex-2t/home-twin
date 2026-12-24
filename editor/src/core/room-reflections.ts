// What the shining things of a room reflect, in the home seen at eye level: the room itself, taken from its middle all round
// (a lamp's streak on the parquet, the window in the television). The home seen from above has a studio's reflections instead.
// inside-glsl.ts looks into it from where each thing stands (htFromRoomMiddle).
import * as THREE from 'three';
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js';
import {cubeCameras} from './lamp-reach.ts';

/** Where they are taken, and the box of the room they are looked into through. */
export interface ReflectedRoom {
  at: THREE.Vector3;
  box: THREE.Box3;
}

// as large as three.js makes the studio's: another size would have every material compiled anew
const SIDE_PIXELS = 256;
// Developed this dark, a lamp's light is within what the picture keeps; it is made as light again after.
const TAKEN_AT = 0.25;
const CORNER = new THREE.Vector2(0, 0);

export class RoomReflections {
  /** The room the reflections shown were taken in; null: none yet. */
  room: ReflectedRoom | null = null;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly prefilter: THREE.PMREMGenerator;
  private readonly cameras = cubeCameras();
  private readonly taken = new THREE.FramebufferTexture(SIDE_PIXELS, SIDE_PIXELS);
  private readonly sides = new THREE.WebGLCubeRenderTarget(SIDE_PIXELS, {type: THREE.HalfFloatType});
  private readonly developed: FullScreenQuad;
  private shown: THREE.WebGLRenderTarget | null = null;
  private spare: THREE.WebGLRenderTarget | null = null;
  private readonly size = new THREE.Vector2();
  private taking: {room: ReflectedRoom; side: number} | null = null;

  constructor(renderer: THREE.WebGLRenderer, prefilter: THREE.PMREMGenerator) {
    this.renderer = renderer;
    this.prefilter = prefilter;
    this.developed = new FullScreenQuad(developMaterial(this.taken));
  }

  get texture(): THREE.Texture | null {
    return this.shown?.texture ?? null;
  }
  get busy(): boolean {
    return this.taking !== null;
  }

  /** Takes a room's anew: a side of it a frame (step). */
  take(room: ReflectedRoom): void {
    this.taking = {room, side: 0};
  }

  /** Whether the view is large enough for a side to be drawn in its corner. */
  get able(): boolean {
    const size = this.renderer.getDrawingBufferSize(this.size);
    return Math.min(size.x, size.y) >= SIDE_PIXELS;
  }

  /**
   * One side of the room; → true: they are all taken, and shown from now on. It is drawn in the corner of the view itself, just
   * before the view is drawn over it, and copied from there: with the very shaders the view has, in the very form. For a
   * picture of any other form the graphics would prepare every material of the home once more, a second or two with nothing
   * moving. What was done to the light for the screen is undone after (developMaterial).
   */
  step(scene: THREE.Scene): boolean {
    const {renderer, taking} = this;
    if (!taking) return false;
    const camera = this.cameras[taking.side];
    camera.position.copy(taking.room.at);
    camera.updateMatrixWorld();
    const exposure = renderer.toneMappingExposure;
    const viewport = renderer.getViewport(new THREE.Vector4());
    const side = SIDE_PIXELS / renderer.getPixelRatio();
    renderer.toneMappingExposure = TAKEN_AT;
    renderer.setRenderTarget(null);
    renderer.setViewport(0, 0, side, side);
    renderer.setScissor(0, 0, side, side);
    renderer.setScissorTest(true);
    renderer.render(scene, camera);
    renderer.copyFramebufferToTexture(this.taken, CORNER);
    renderer.setScissorTest(false);
    renderer.setViewport(viewport);
    renderer.toneMappingExposure = exposure;
    renderer.setRenderTarget(this.sides, taking.side);
    this.developed.render(renderer);
    renderer.setRenderTarget(null);
    taking.side += 1;
    if (taking.side < this.cameras.length) return false;
    const made = this.prefilter.fromCubemap(this.sides.texture, this.spare ?? undefined);
    this.spare = this.shown;
    this.shown = made;
    this.room = taking.room;
    this.taking = null;
    return true;
  }

  forget(): void {
    this.room = null;
    this.taking = null;
  }

  dispose(): void {
    this.taken.dispose();
    this.sides.dispose();
    this.shown?.dispose();
    this.spare?.dispose();
    (this.developed.material as THREE.Material).dispose();
    this.developed.dispose();
  }
}

/** Undoes what the view does to its light for the screen: three.js's NeutralToneMapping and the screen's curve. */
function developMaterial(taken: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
    uniforms: {taken: {value: taken}},
    vertexShader: 'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader: `
varying vec2 at;
uniform sampler2D taken;
const float START=0.76;
void main(){
  vec3 shown=texture2D(taken,at).rgb;
  vec3 light=mix(shown/12.92,pow((shown+0.055)/1.055,vec3(2.4)),step(0.04045,shown));
  // the highest lights were pressed together: spread again
  float peak=min(max(light.r,max(light.g,light.b)),0.985);
  if(peak>START){
    float room=1.0-START;
    light*=(room*room/(1.0-peak)-room+START)/peak;
  }
  float least=min(light.r,min(light.g,light.b));
  light+=least<0.04?sqrt(max(least,0.0)/6.25)-least:0.04;
  gl_FragColor=vec4(light/${TAKEN_AT.toFixed(3)},1.0);
}`,
  });
}
