// The outline round a thing in the 3D while the mouse is over it, or just after a tap: a line and a soft glow round its shape,
// and a little light on the thing itself. Its shape is drawn white into a small picture of its own, and the outline is made of
// that, over the frame already on the canvas: nothing of the home is drawn again for it (scene.ts keeps the home's picture,
// moving-layer.ts). Drawn over what stands in front of the thing too, so that the whole of it is seen.
import * as THREE from 'three';

/** How long the outline comes and goes, ms. */
const FADE_MS = 140;
/** The most one frame moves it on, ms: the first one after a pause does not jump. */
const MOST_STEP_MS = 40;
/** The side of the picture with the thing's shape, px: it is stretched over the thing's place on the canvas. */
const SHAPE_PX = 512;
const SHAPE_SAMPLES = 4;
/** The line's width and how far the glow goes, CSS pixels. */
const LINE_PX = 2.5;
const GLOW_PX = 11;

const vertexShader = `
  uniform vec2 middle;
  uniform vec2 half_;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(middle + position.xy * half_, 0., 1.);
  }`;
const fragmentShader = `
  uniform sampler2D shape;
  uniform vec2 pixel;
  uniform float amount;
  uniform vec3 lineColour;
  uniform vec3 glowColour;
  varying vec2 vUv;
  const int DIRECTIONS = 16;
  const int RINGS = 4;
  float shapeAt(vec2 away) {
    return texture2D(shape, vUv + away * pixel).r;
  }
  void main() {
    float inside = shapeAt(vec2(0.));
    float line = 0.;
    float glow = 0.;
    for (int i = 0; i < DIRECTIONS; i++) {
      float angle = 6.2831853 * float(i) / float(DIRECTIONS);
      vec2 way = vec2(cos(angle), sin(angle));
      line = max(line, shapeAt(way * ${LINE_PX.toFixed(1)}));
      for (int ring = 1; ring <= RINGS; ring++)
        glow += shapeAt(way * ${GLOW_PX.toFixed(1)} * float(ring) / float(RINGS));
    }
    glow = smoothstep(0., .5, glow / float(DIRECTIONS * RINGS));
    float outside = 1. - inside;
    line *= outside;
    glow *= outside * (1. - line) * .9;
    float light = inside * .12;
    float alpha = line + glow + light;
    vec3 colour = (lineColour * (line + light) + glowColour * glow) / max(alpha, .001);
    gl_FragColor = vec4(colour, alpha * amount);
  }`;

type DrawnObject = THREE.Object3D & {
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material | THREE.Material[];
};

/** Whether a piece is a part of the thing's shape: not its glow, its steam or its icon. */
function isSolid(object: THREE.Object3D): object is THREE.Mesh {
  if (!(object as THREE.Mesh).isMesh) return false;
  const {material} = object as THREE.Mesh;
  return [material].flat().some(({transparent, visible}) => visible && !transparent);
}

const cropOf = ({min, max}: THREE.Box2): THREE.Matrix4 => {
  const [wide, high] = [max.x - min.x, max.y - min.y];
  return new THREE.Matrix4()
    .makeScale(2 / wide, 2 / high, 1)
    .setPosition(-(min.x + max.x) / wide, -(min.y + max.y) / high, 0);
};

export class Highlight {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly shapeScene = new THREE.Scene();
  private readonly shapeCamera = new THREE.Camera();
  private readonly frame: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly frameCamera = new THREE.Camera();
  private target: THREE.WebGLRenderTarget | null = null;
  /** What is outlined, looked up at each frame: a changed plan makes its objects anew. A lamp may be several. */
  private find: (() => THREE.Object3D[]) | null = null;
  private key: string | null = null;
  private isWanted = false;
  private amount = 0;
  private steppedAt = 0;
  private isStale = false;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.shapeScene.matrixWorldAutoUpdate = false;
    this.shapeScene.overrideMaterial = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.shapeCamera.matrixWorldAutoUpdate = false;
    this.frame = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          shape: {value: null},
          middle: {value: new THREE.Vector2()},
          half_: {value: new THREE.Vector2()},
          pixel: {value: new THREE.Vector2()},
          amount: {value: 0},
          // as they are on the canvas: nothing converts them on the way
          lineColour: {value: new THREE.Vector3(1, 1, 1)},
          glowColour: {value: new THREE.Vector3(0.1, 0.62, 0.45)},
        },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.frame.frustumCulled = false;
  }

  /** Outlines a thing, by a key of its own; null: none. The same one again changes nothing. */
  show(key: string | null, find: () => THREE.Object3D[]): void {
    this.isWanted = key !== null;
    if (key === null || key === this.key) return;
    this.key = key;
    this.find = find;
    this.amount = 0;
    this.isStale = true;
  }

  /** Whether there is an outline on the canvas, or one on its way. */
  isOn(): boolean {
    return this.key !== null;
  }

  /** Moves the outline on to this moment: whether the frame has to be drawn for it. */
  step(now: number, isInstant: boolean): boolean {
    const passed = Math.min(MOST_STEP_MS, now - this.steppedAt);
    this.steppedAt = now;
    if (this.key === null) return false;
    const step = isInstant ? 1 : passed / FADE_MS;
    const before = this.amount;
    this.amount = this.isWanted ? Math.min(1, before + step) : Math.max(0, before - step);
    const isGone = !this.isWanted && this.amount === 0;
    if (isGone) {
      this.key = null;
      this.find = null;
    }
    const isChanged = this.isStale || isGone || this.amount !== before;
    this.isStale = false;
    return isChanged;
  }

  /** Draws the outline over the frame on the canvas, seen by this camera. */
  draw(camera: THREE.Camera, [width, height]: [number, number]): void {
    const objects = (this.amount > 0 && this.find?.()) || [];
    const place = this.placeOf(objects, camera, [width, height]);
    if (!place) return;
    this.drawShape(objects, camera, place);
    const {uniforms} = this.frame.material;
    place.getCenter(uniforms.middle.value as THREE.Vector2);
    const size = place.getSize(new THREE.Vector2());
    (uniforms.half_.value as THREE.Vector2).copy(size).multiplyScalar(0.5);
    // one CSS pixel, as a share of the shape's picture
    (uniforms.pixel.value as THREE.Vector2).set(2 / (size.x * width), 2 / (size.y * height));
    uniforms.amount.value = this.amount;
    const {renderer} = this;
    const {autoClear} = renderer;
    renderer.autoClear = false;
    renderer.render(this.frame, this.frameCamera);
    renderer.autoClear = autoClear;
  }

  /** Where the thing and its glow are on the canvas, from -1 to 1; null: out of the view. */
  private placeOf(
    objects: THREE.Object3D[],
    camera: THREE.Camera,
    size: [number, number],
  ): THREE.Box2 | null {
    const box = new THREE.Box3();
    const part = new THREE.Box3();
    const add = (piece: THREE.Object3D): void => {
      if (!isSolid(piece)) return;
      const {geometry, matrixWorld} = piece;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      box.union(part.copy(geometry.boundingBox!).applyMatrix4(matrixWorld));
    };
    for (const object of objects) object.traverseVisible(add);
    if (box.isEmpty()) return null;
    box.applyMatrix4(camera.matrixWorldInverse);
    // at eye level a thing may reach behind the eye: its corners there have no place on the canvas
    const {isPerspectiveCamera, near} = camera as THREE.PerspectiveCamera;
    if (isPerspectiveCamera && box.max.z > -near)
      return new THREE.Box2(new THREE.Vector2(-1, -1), new THREE.Vector2(1, 1));
    box.applyMatrix4(camera.projectionMatrix);
    const [across, down] = size.map(pixels => (2 * (GLOW_PX + 1)) / pixels);
    const {min, max} = box;
    if (min.x > 1 || max.x < -1 || min.y > 1 || max.y < -1) return null;
    return new THREE.Box2(
      new THREE.Vector2(Math.max(-1, min.x - across), Math.max(-1, min.y - down)),
      new THREE.Vector2(Math.min(1, max.x + across), Math.min(1, max.y + down)),
    );
  }

  private drawShape(objects: THREE.Object3D[], camera: THREE.Camera, place: THREE.Box2): void {
    const {renderer, shapeScene, shapeCamera} = this;
    const target = this.targetNow();
    shapeCamera.matrixWorld.copy(camera.matrixWorld);
    shapeCamera.matrixWorldInverse.copy(camera.matrixWorldInverse);
    shapeCamera.projectionMatrix.multiplyMatrices(cropOf(place), camera.projectionMatrix);
    const hidden: THREE.Object3D[] = [];
    const hide = (piece: THREE.Object3D): void => {
      if (!(piece as DrawnObject).material || isSolid(piece) || !piece.layers.isEnabled(0)) return;
      // its own children may be solid: only it is taken off the picture
      hidden.push(piece);
      piece.layers.disable(0);
    };
    for (const object of objects) object.traverse(hide);
    const clearColour = renderer.getClearColor(new THREE.Color());
    const clearAlpha = renderer.getClearAlpha();
    const {autoClear} = renderer;
    // put there without taking it from the home
    shapeScene.children = objects;
    try {
      renderer.autoClear = true;
      renderer.setClearColor('#000000', 0);
      renderer.setRenderTarget(target);
      renderer.render(shapeScene, shapeCamera);
    } finally {
      renderer.setRenderTarget(null);
      renderer.setClearColor(clearColour, clearAlpha);
      renderer.autoClear = autoClear;
      shapeScene.children = [];
      for (const piece of hidden) piece.layers.enable(0);
    }
  }

  private targetNow(): THREE.WebGLRenderTarget {
    this.target ??= new THREE.WebGLRenderTarget(SHAPE_PX, SHAPE_PX, {
      format: THREE.RedFormat,
      depthBuffer: false,
      samples: SHAPE_SAMPLES,
    });
    this.frame.material.uniforms.shape.value = this.target.texture;
    return this.target;
  }

  dispose(): void {
    this.target?.dispose();
    this.target = null;
    this.frame.geometry.dispose();
    this.frame.material.dispose();
    (this.shapeScene.overrideMaterial as THREE.Material).dispose();
  }
}
