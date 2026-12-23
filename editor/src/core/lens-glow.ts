// What a camera's lens does to the picture of the home seen at eye level: a soft glow round what is as light as it can show (a
// lampshade, a window by day), and corners a little darker than the middle. Over the finished picture, taken from the canvas.
import * as THREE from 'three';
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js';

// From how light on something glows, as the screen shows it, 0 to 1.
const GLOWS_FROM = 0.8;
const GLOW = 0.5;
const DARKER_CORNERS = 0.16;
// The glow is made of the picture at a quarter of its size, and half of that over and over: this many times.
const FIRST_SMALLER = 4;
const LEVELS = 5;
const CORNER = new THREE.Vector2(0, 0);

const VERTEX = 'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.0,1.0);}';

export class LensGlow {
  private readonly renderer: THREE.WebGLRenderer;
  private taken: THREE.FramebufferTexture | null = null;
  private readonly smaller: THREE.WebGLRenderTarget[] = [];
  private readonly pick = pass({picture: {value: null}, pixel: {value: new THREE.Vector2()}}, PICK);
  private readonly halve = pass({picture: {value: null}, pixel: {value: new THREE.Vector2()}}, HALVE);
  private readonly spread = pass({picture: {value: null}, pixel: {value: new THREE.Vector2()}}, SPREAD);
  private readonly finish = pass(
    {
      picture: {value: null},
      glow: {value: null},
      share: {value: 0},
      aspect: {value: 1},
      pixel: {value: new THREE.Vector2()},
    },
    FINISH,
  );
  private readonly quad = new FullScreenQuad(this.pick);
  private readonly size = new THREE.Vector2();

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    // each level's glow is added to the next larger one's
    this.spread.blending = THREE.CustomBlending;
    this.spread.blendSrc = THREE.OneFactor;
    this.spread.blendDst = THREE.OneFactor;
  }

  /** Over the picture just drawn on the canvas; share: how much of it, 0 to 1. */
  draw(share: number): void {
    if (share <= 0) return;
    const {renderer} = this;
    const target = renderer.getRenderTarget();
    const {autoClear} = renderer;
    const {width, height} = renderer.getDrawingBufferSize(this.size);
    this.fit(width, height);
    const taken = this.taken!;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.copyFramebufferToTexture(taken, CORNER);
    this.pass(this.pick, taken, width, height, this.smaller[0]);
    for (let i = 1; i < LEVELS; i++) {
      const {texture, width: across, height: down} = this.smaller[i - 1];
      this.pass(this.halve, texture, across, down, this.smaller[i]);
    }
    for (let i = LEVELS - 1; i > 0; i--) {
      const {texture, width: across, height: down} = this.smaller[i];
      this.pass(this.spread, texture, across, down, this.smaller[i - 1]);
    }
    const {uniforms} = this.finish;
    uniforms.glow.value = this.smaller[0].texture;
    uniforms.share.value = share;
    uniforms.aspect.value = width / height;
    this.pass(this.finish, taken, width / FIRST_SMALLER, height / FIRST_SMALLER, null);
    renderer.setRenderTarget(target);
    renderer.autoClear = autoClear;
  }

  private pass(
    material: THREE.ShaderMaterial,
    picture: THREE.Texture,
    width: number,
    height: number,
    to: THREE.WebGLRenderTarget | null,
  ): void {
    material.uniforms.picture.value = picture;
    material.uniforms.pixel.value.set(1 / width, 1 / height);
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  private fit(width: number, height: number): void {
    const {taken} = this;
    if (taken && taken.image.width === width && taken.image.height === height) return;
    this.forget();
    this.taken = new THREE.FramebufferTexture(width, height);
    this.taken.minFilter = THREE.LinearFilter;
    this.taken.magFilter = THREE.LinearFilter;
    for (let i = 0; i < LEVELS; i++) {
      const by = FIRST_SMALLER * 2 ** i;
      this.smaller.push(
        new THREE.WebGLRenderTarget(
          Math.max(1, Math.round(width / by)),
          Math.max(1, Math.round(height / by)),
          {
            type: THREE.HalfFloatType,
            depthBuffer: false,
          },
        ),
      );
    }
  }

  /** Lets go of its pictures: nobody is at eye level. */
  forget(): void {
    this.taken?.dispose();
    this.taken = null;
    for (const target of this.smaller.splice(0)) target.dispose();
  }

  dispose(): void {
    this.forget();
    for (const material of [this.pick, this.halve, this.spread, this.finish]) material.dispose();
    this.quad.dispose();
  }
}

const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
    uniforms,
    vertexShader: VERTEX,
    fragmentShader,
  });

/** What glows: the lightest of the picture, a quarter of its size, its pixels weighed so that a small bright spot does not flicker. */
const PICK = `
varying vec2 at;
uniform sampler2D picture;
uniform vec2 pixel;
vec4 taken(vec2 off){
  vec3 seen=texture2D(picture,at+off*pixel).rgb;
  float light=max(seen.r,max(seen.g,seen.b));
  vec3 glows=pow(seen,vec3(2.2))*smoothstep(${GLOWS_FROM.toFixed(2)},1.0,light);
  float weight=1.0/(1.0+dot(glows,vec3(0.3,0.6,0.1)));
  return vec4(glows,1.0)*weight;}
void main(){
  vec4 sum=taken(vec2(-1.0,-1.0))+taken(vec2(1.0,-1.0))+taken(vec2(-1.0,1.0))+taken(vec2(1.0,1.0));
  gl_FragColor=vec4(sum.rgb/sum.a,1.0);}`;

const HALVE = `
varying vec2 at;
uniform sampler2D picture;
uniform vec2 pixel;
vec3 taken(float x,float y){return texture2D(picture,at+vec2(x,y)*pixel).rgb;}
void main(){
  vec3 sum=taken(0.0,0.0)*4.0+taken(-1.0,-1.0)+taken(1.0,-1.0)+taken(-1.0,1.0)+taken(1.0,1.0);
  gl_FragColor=vec4(sum/8.0,1.0);}`;

const SPREAD = `
varying vec2 at;
uniform sampler2D picture;
uniform vec2 pixel;
vec3 taken(float x,float y){return texture2D(picture,at+vec2(x,y)*pixel*0.5).rgb;}
void main(){
  vec3 sum=taken(-2.0,0.0)+taken(2.0,0.0)+taken(0.0,-2.0)+taken(0.0,2.0);
  sum+=2.0*(taken(-1.0,-1.0)+taken(1.0,-1.0)+taken(-1.0,1.0)+taken(1.0,1.0));
  gl_FragColor=vec4(sum/12.0,1.0);}`;

const FINISH = `
varying vec2 at;
uniform sampler2D picture,glow;
uniform vec2 pixel;
uniform float share,aspect;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
  vec4 seen=texture2D(picture,at);
  vec3 light=pow(seen.rgb,vec3(2.2));
  vec3 round=vec3(0.0);
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)
    round+=texture2D(glow,at+vec2(float(i),float(j))*pixel).rgb*(i==0?2.0:1.0)*(j==0?2.0:1.0)/16.0;
  round*=${(GLOW / LEVELS).toFixed(4)}*share;
  light=light+round*(1.0-light);
  vec2 off=(at-0.5)*vec2(aspect,1.0)/length(vec2(aspect,1.0))*2.0;
  light*=1.0-${DARKER_CORNERS.toFixed(2)}*share*smoothstep(0.35,1.05,length(off));
  gl_FragColor=vec4(pow(light,vec3(1.0/2.2))+(hash(gl_FragCoord.xy)-0.5)/255.0,seen.a);}`;
