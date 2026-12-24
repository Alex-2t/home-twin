// What moves by itself in a home that stands still (an air conditioner's airflow, a fan or a washer at work) is drawn apart
// from the home. The home is drawn once without the moving things, and its picture and depths are kept; from then on a frame is
// that picture, the moving things and what see-through stands in front of them (glass, a sheer curtain, a lamp's glow): a few
// draw calls instead of the whole home's hundreds, about 20 times a second.
// The Sky island floats and has a way of its own (island/cache.js).
import * as THREE from 'three';

/** A camera layer nothing else uses: what goes over the kept picture is drawn alone on it. The island has 31. */
const MOVING_LAYER = 30;
const PICTURE_LAYER = 0;

/** Steam, a halo and the like go this far out of an appliance as it works. */
const REACH_METRES = 0.4;
/** The camera never looks from below: what ends this little above a thing's foot (a floor's shadow) cannot cover the thing. */
const FOOT_METRES = 0.05;

const fullScreenVertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }`;
// One depth is kept for a pixel, at its middle, while its smoothed edges are tested at several points of it. On a slope those
// points are nearer and farther, so a glow 3 mm over the floor would be half hidden by it: the kept depth goes back by what
// the surface slopes within half a pixel (towards the neighbour nearer in depth: the other may be past the surface's edge).
const keptDepth = `
  uniform sampler2D depths;
  float depthAt(ivec2 pixel) {
    return texelFetch(depths, pixel, 0).r;
  }
  float slope(float depth, ivec2 pixel, ivec2 step) {
    return min(abs(depthAt(pixel - step) - depth), abs(depthAt(pixel + step) - depth));
  }
  float keptDepth(ivec2 pixel) {
    float depth = depthAt(pixel);
    return depth + .5 * (slope(depth, pixel, ivec2(1, 0)) + slope(depth, pixel, ivec2(0, 1)));
  }`;
// pixel for pixel: the canvas's own picture, its edges as smooth as they were drawn
const pictureFragment = `
  ${keptDepth}
  uniform sampler2D colours;
  void main() {
    ivec2 pixel = ivec2(gl_FragCoord.xy);
    gl_FragColor = texelFetch(colours, pixel, 0);
    gl_FragDepth = keptDepth(pixel);
  }`;
// the home's depth again: whatever is now nearer than it is a moving thing, and gets the occlusion the home already has
const occlusionFragment = `
  ${keptDepth}
  uniform sampler2D occlusion;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(vec3(texture2D(occlusion, vUv).r), 1.);
    gl_FragDepth = keptDepth(ivec2(gl_FragCoord.xy));
  }`;

/** How the home is drawn for its kept picture. */
export interface HomeDrawing {
  /** Draws the home onto the canvas as in any other frame. */
  draw: () => void;
  /** The ambient occlusion over the solid things (its red channel); null: the picture has none. */
  occlusion: () => THREE.Texture | null;
}

type DrawnObject = THREE.Object3D & {material?: THREE.Material | THREE.Material[]};

const materialsOf = (object: THREE.Object3D): THREE.Material[] => {
  const {material} = object as DrawnObject;
  return material ? [material].flat() : [];
};

const isSeeThrough = (object: THREE.Object3D): boolean =>
  materialsOf(object).some(material => material.transparent && material.visible);

/** Whether a see-through thing may stand in front of a moving one in this view. */
export function mayCover(
  cover: THREE.Object3D,
  moving: THREE.Object3D,
  viewProjection: THREE.Matrix4,
): boolean {
  const reach = new THREE.Box3().setFromObject(moving);
  const box = new THREE.Box3().setFromObject(cover);
  if (box.max.y <= reach.min.y + FOOT_METRES) return false;
  // a mower goes all over its lawn
  if (moving.userData.setPass) return true;
  reach.expandByScalar(REACH_METRES).applyMatrix4(viewProjection);
  box.applyMatrix4(viewProjection);
  const isBehind = box.min.z > reach.max.z;
  const isAside =
    box.max.x < reach.min.x || box.min.x > reach.max.x || box.max.y < reach.min.y || box.min.y > reach.max.y;
  return !isBehind && !isAside;
}

const isSame = (one: THREE.Object3D[], other: THREE.Object3D[]): boolean =>
  one.length === other.length && one.every((object, index) => object === other[index]);

export class MovingLayer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly picture: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly shade: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly size = new THREE.Vector2();
  private target: THREE.WebGLRenderTarget | null = null;
  /** The things the kept picture is without; null: there is no picture. */
  private without: THREE.Object3D[] | null = null;
  /** The see-through things in front of the moving ones: no part of the picture either, drawn over with them. */
  private covers: THREE.Object3D[] = [];
  private lights: THREE.Object3D[] = [];

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.renderer = renderer;
    this.scene = scene;
    const screen = new THREE.PlaneGeometry(2, 2);
    this.picture = new THREE.Mesh(
      screen,
      new THREE.ShaderMaterial({
        uniforms: {colours: {value: null}, depths: {value: null}},
        vertexShader: fullScreenVertex,
        fragmentShader: pictureFragment,
        depthFunc: THREE.AlwaysDepth,
        toneMapped: false,
      }),
    );
    this.shade = new THREE.Mesh(
      screen,
      new THREE.ShaderMaterial({
        uniforms: {occlusion: {value: null}, depths: {value: null}},
        vertexShader: fullScreenVertex,
        fragmentShader: occlusionFragment,
        transparent: true,
        depthFunc: THREE.GreaterDepth,
        depthWrite: false,
        toneMapped: false,
        // multiplies the colour, leaves the canvas's alpha
        blending: THREE.CustomBlending,
        blendSrc: THREE.DstColorFactor,
        blendDst: THREE.ZeroFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    );
    // after the solid moving things, before anything see-through
    this.shade.renderOrder = -Infinity;
    this.shade.layers.set(MOVING_LAYER);
    for (const mesh of [this.picture, this.shade]) mesh.frustumCulled = false;
  }

  /** A frame in which only these things move. The home itself is drawn only while there is no picture of it without them. */
  draw(moving: THREE.Object3D[], camera: THREE.Camera, home: HomeDrawing): void {
    if (!this.without || !isSame(this.without, moving) || !this.fits())
      this.keepPicture(moving, camera, home);
    this.withoutClearing(() => {
      this.renderer.render(this.picture, pictureCamera);
      this.drawOver(moving, camera);
    });
  }

  /** The home or the view of it has changed: the picture is taken again when it is next needed. */
  forget(): void {
    this.without = null;
    this.covers = [];
    this.lights = [];
  }

  /** Frees its memory: nothing moves, or the view is closed. */
  release(): void {
    this.forget();
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.target = null;
  }

  dispose(): void {
    this.release();
    this.picture.geometry.dispose();
    this.picture.material.dispose();
    this.shade.material.dispose();
  }

  private fits(): boolean {
    const {width, height} = this.renderer.getDrawingBufferSize(this.size);
    return this.target?.width === width && this.target.height === height;
  }

  private withoutClearing(draw: () => void): void {
    const {renderer} = this;
    const {autoClear} = renderer;
    renderer.autoClear = false;
    try {
      draw();
    } finally {
      renderer.autoClear = autoClear;
    }
  }

  private keepPicture(moving: THREE.Object3D[], camera: THREE.Camera, home: HomeDrawing): void {
    const {renderer, scene} = this;
    const target = this.targetNow();
    this.findCovers(moving, camera);
    const hidden: Array<[THREE.Layers, number]> = [];
    const hide = ({layers}: THREE.Object3D): void => {
      hidden.push([layers, layers.mask]);
      layers.disable(PICTURE_LAYER);
    };
    for (const object of moving) object.traverse(hide);
    for (const object of this.covers) hide(object);
    try {
      // the depths, into the texture; its colours are then the canvas's own, with their smooth edges
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      home.draw();
    } finally {
      // the last hidden first: a cover may be a part of a moving thing
      for (const [layers, mask] of hidden.reverse()) layers.mask = mask;
    }
    renderer.copyFramebufferToTexture(target.texture);
    this.shade.material.uniforms.occlusion.value = home.occlusion();
    this.without = [...moving];
  }

  private findCovers(moving: THREE.Object3D[], camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    const viewProjection = new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    this.covers = [];
    this.lights = [];
    this.scene.traverseVisible(object => {
      if ((object as THREE.Light).isLight) this.lights.push(object);
      else if (isSeeThrough(object) && moving.some(thing => mayCover(object, thing, viewProjection)))
        this.covers.push(object);
    });
  }

  /** The moving things and what covers them, on the home's depths. */
  private drawOver(moving: THREE.Object3D[], camera: THREE.Camera): void {
    const {renderer, scene, shade, covers, lights} = this;
    const shown: THREE.Layers[] = [...covers, ...lights].map(({layers}) => layers);
    for (const object of moving) {
      // nothing else has moved since the picture was taken: only their places are worked out again
      object.updateMatrixWorld();
      object.traverse(({layers}) => shown.push(layers));
    }
    const {mask} = camera.layers;
    const {matrixWorldAutoUpdate} = scene;
    for (const layers of shown) layers.enable(MOVING_LAYER);
    camera.layers.set(MOVING_LAYER);
    scene.matrixWorldAutoUpdate = false;
    if (shade.material.uniforms.occlusion.value) scene.children.push(shade);
    try {
      renderer.render(scene, camera);
    } finally {
      if (scene.children.at(-1) === shade) scene.children.pop();
      scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
      camera.layers.mask = mask;
      for (const layers of shown) layers.disable(MOVING_LAYER);
    }
  }

  private targetNow(): THREE.WebGLRenderTarget {
    if (this.target && this.fits()) return this.target;
    this.release();
    const {width, height} = this.renderer.getDrawingBufferSize(this.size);
    const target = new THREE.WebGLRenderTarget(width, height, {
      depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType),
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      colorSpace: THREE.SRGBColorSpace,
      internalFormat: 'RGBA8',
    });
    // three.js then draws into it with the canvas's own shaders: none is compiled for it
    (target as THREE.WebGLRenderTarget & {isXRRenderTarget?: boolean}).isXRRenderTarget = true;
    this.target = target;
    this.picture.material.uniforms.colours.value = target.texture;
    for (const mesh of [this.picture, this.shade]) mesh.material.uniforms.depths.value = target.depthTexture;
    return target;
  }
}

const pictureCamera = new THREE.Camera();
