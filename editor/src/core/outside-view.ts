// What one sees out of the windows of the home seen at eye level: a garden round a house, a city under a flat. Photographs
// (assets/outside, tools/fetch-outside.ts) all round, with our own sky (eye-level.ts) behind them; at night the lamps and the
// windows there are lit. They come in once loaded: until then, and where they cannot be, there is the sky and the ground alone.
import * as THREE from 'three';

export type OutsidePlace = 'garden' | 'city';

/** The pictures' top and bottom edges, degrees over the horizon (tools/fetch-outside.ts makes them so). */
const TOP_DEGREES = 40;
const BOTTOM_DEGREES = -48;
// Where the sun stands in the garden's photograph: the share of the way round. The city's was cut out.
const GARDEN_SUN = 0.6;
// How high the garden was photographed from, and how far off the fence round it is, metres: from the upper floor one looks down
// on it, and as one walks about the rooms it turns a little.
const TAKEN_HIGH_METRES = 1.65;
const FENCE_METRES = 13;
const COMES_SECONDS = 0.6;
const ANISOTROPY = 4;

// A view that did not load (no connection) is asked for again after this long.
const ASKED_AGAIN_MS = 30_000;

const radians = THREE.MathUtils.degToRad;

export class OutsideView {
  readonly uniforms = {
    htView: {value: null as THREE.Texture | null},
    htViewLights: {value: null as THREE.Texture | null},
    // how far it has come in, 0 to 1
    htViewShown: {value: 0},
    // how far the picture is turned, as a share of the way round, and whether it is the garden
    htViewTurn: {value: 0},
    htViewNear: {value: 0},
    htViewMiddle: {value: new THREE.Vector2()},
  };

  private readonly loaded: () => void;
  private wanted: OutsidePlace | null = null;
  private shown: OutsidePlace | null = null;
  private closed = false;
  /** Until then a view that did not load is not asked for again (performance.now()). */
  private notBefore = 0;

  /** loaded: a view has just come: the picture is to be drawn. */
  constructor(loaded: () => void) {
    this.loaded = loaded;
  }

  /** What is outside now; null: nothing but the sky. */
  want(place: OutsidePlace | null): void {
    if (place === this.wanted || (place !== null && performance.now() < this.notBefore)) return;
    this.wanted = place;
    if (place !== null && place !== this.shown) void this.load(place);
  }

  /** Where the light comes from outside (three.js's way to the sun), and the middle of the home. */
  turnTo(sun: THREE.Vector3, middle: THREE.Vector3): void {
    this.uniforms.htViewTurn.value = GARDEN_SUN - (Math.atan2(sun.z, sun.x) / (2 * Math.PI) + 0.5);
    this.uniforms.htViewMiddle.value.set(middle.x, middle.z);
  }

  /** One frame; true: the view is coming in or going. */
  step(seconds: number): boolean {
    const {htViewShown} = this.uniforms;
    const to = this.wanted !== null && this.wanted === this.shown ? 1 : 0;
    if (htViewShown.value === to) return false;
    const change = seconds / COMES_SECONDS;
    htViewShown.value =
      to > htViewShown.value
        ? Math.min(to, htViewShown.value + change)
        : Math.max(to, htViewShown.value - change);
    return true;
  }

  private async load(place: OutsidePlace): Promise<void> {
    let pictures: [THREE.Texture, THREE.Texture];
    try {
      const {OUTSIDE_PICTURES} = await import('./outside-pictures.js');
      const {view, lights} = OUTSIDE_PICTURES[place];
      pictures = await Promise.all([picture(view), picture(lights)]);
    } catch {
      // without it there is the sky
      this.notBefore = performance.now() + ASKED_AGAIN_MS;
      if (this.wanted === place) this.wanted = null;
      return;
    }
    if (this.closed || this.wanted !== place) {
      for (const texture of pictures) texture.dispose();
      return;
    }
    this.forget();
    [this.uniforms.htView.value, this.uniforms.htViewLights.value] = pictures;
    this.uniforms.htViewNear.value = place === 'garden' ? 1 : 0;
    this.shown = place;
    this.loaded();
  }

  private forget(): void {
    for (const shown of [this.uniforms.htView, this.uniforms.htViewLights]) {
      if (!shown.value) continue;
      shown.value.dispose();
      (shown.value.image as ImageBitmap).close();
      shown.value = null;
    }
    this.uniforms.htViewShown.value = 0;
    this.shown = null;
  }

  dispose(): void {
    this.closed = true;
    this.forget();
  }
}

/** A picture ready to be drawn, all round: read in the background, not on the frame that first shows it. */
async function picture(url: string): Promise<THREE.Texture> {
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), letter => letter.charCodeAt(0));
  // what is see-through has no colour of its own to show at the edges
  const image = await createImageBitmap(new Blob([bytes], {type: 'image/webp'}), {
    premultiplyAlpha: 'premultiply',
    colorSpaceConversion: 'none',
  });
  const texture = new THREE.Texture(image);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = ANISOTROPY;
  texture.needsUpdate = true;
  return texture;
}

/**
 * htOutside(way looked, eye, height of the ground, daylight): the light from there, and how much of the sky it covers; the
 * colour is already multiplied by that.
 */
export const OUTSIDE_VIEW_GLSL = `
uniform sampler2D htView;
uniform sampler2D htViewLights;
uniform float htViewShown,htViewTurn,htViewNear;
uniform vec2 htViewMiddle;
vec4 htOutside(vec3 look,vec3 eye,float groundY,float daylight){
  if(htViewShown<=0.0)return vec4(0.0);
  float round=atan(look.z,look.x)/6.2831853+0.5+htViewTurn;
  float up=asin(clamp(look.y,-1.0,1.0));
  if(htViewNear>0.5){
    // where the look meets the lawn or, further off, the fence; and which way that was from the camera
    vec2 off=(eye.xz-htViewMiddle)*0.3;
    off*=min(1.0,${(FENCE_METRES * 0.4).toFixed(2)}/max(length(off),1e-3));
    vec2 along=normalize(look.xz+vec2(1e-5));
    float level=max(length(look.xz),1e-4);
    float half_=dot(off,along);
    float fence=-half_+sqrt(max(half_*half_-dot(off,off)+${(FENCE_METRES ** 2).toFixed(1)},0.0));
    float high=max(eye.y-groundY,0.3);
    float reach=look.y<0.0?min(fence,high*level/-look.y):fence;
    vec2 spot=off+along*reach;
    float over=high+reach*look.y/level-${TAKEN_HIGH_METRES.toFixed(2)};
    round=atan(spot.y,spot.x)/6.2831853+0.5+htViewTurn;
    up=atan(over,length(spot));
  }
  float down=(${radians(TOP_DEGREES).toFixed(5)}-up)/${radians(TOP_DEGREES - BOTTOM_DEGREES).toFixed(5)};
  // the ends of the round meet: no seam where the count starts again
  float again=fract(round);
  vec2 across=abs(dFdx(round))<abs(dFdx(again-0.5))?vec2(dFdx(round),dFdy(round)):vec2(dFdx(again),dFdy(again));
  across-=floor(across+0.5);
  vec2 dx=vec2(across.x,dFdx(down));
  vec2 dy=vec2(across.y,dFdy(down));
  vec2 at=vec2(round,clamp(down,0.002,0.998));
  vec4 view=textureGrad(htView,at,dx,dy)*step(0.0,down);
  vec3 lights=textureGrad(htViewLights,at,dx,dy).rgb*step(0.0,down);
  vec3 dark=dot(view.rgb,vec3(0.3,0.5,0.2))*vec3(0.030,0.044,0.085)+view.rgb*0.010;
  vec3 seen=mix(dark+lights*mix(2.4,3.2,htViewNear),view.rgb,daylight);
  return vec4(seen,view.a)*htViewShown;}
`;
