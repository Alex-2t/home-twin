// The mirrors of the home seen at eye level: what each shows is drawn anew for every frame, by a camera standing as far behind
// the glass as the eye is before it. Drawn in the corner of the canvas before the view itself and copied from there, with the
// view's own shaders in their own form, as the reflections are (room-reflections.ts). From above, and where the light inside is
// not worked out, a mirror is its painted glass (furniture3d.ts).
import * as THREE from 'three';

/** Mirrors in one plane: a wardrobe's doors are one. */
interface MirrorPlane {
  /** Out of the glass, into the room. */
  normal: THREE.Vector3;
  at: THREE.Vector3;
  corners: THREE.Vector3[];
}

/** A plane as the view has it now: how much of the picture it takes, −1 to 1 across and up. */
interface MirrorSeen {
  plane: MirrorPlane;
  view: THREE.Box2;
}

/** What a mirror shows: the picture, and where in it a place of the home is. */
interface MirrorPicture {
  texture: THREE.FramebufferTexture;
  from: THREE.Matrix4;
}

// So many planes at once, the largest on the picture; the rest are painted glass.
const AT_ONCE = 2;
// Two panes are one mirror when their planes differ by less than this: a sliding door runs before the next one.
const SAME_PLANE_METRES = 0.05;
const SAME_WAY = 0.9995;
// Not worth it: a mirror nearly edge on, or a sliver of the view.
const EDGE_ON_METRES = 0.03;
const LEAST_AREA = 0.0012;
// A picture's size goes up in steps, so that it is not made anew for every frame of a walk.
const SIZE_STEP = 128;
const MARGIN_PIXELS = 2;

const isMirror = (object: THREE.Object3D): object is THREE.Mesh => {
  const {isMesh, material} = object as THREE.Mesh;
  return isMesh === true && !Array.isArray(material) && material.userData.mirror === true;
};

export class Mirrors {
  /** Of the glass (room-light-mask.ts): the planes shown, and the picture of each. */
  readonly uniforms = {
    htMirrorA: {value: null as THREE.Texture | null},
    htMirrorB: {value: null as THREE.Texture | null},
    htMirrorFrom: {value: [new THREE.Matrix4(), new THREE.Matrix4()]},
    // the way out of the glass, and how far that way it is; all 0: none
    htMirrorPlane: {value: [new THREE.Vector4(), new THREE.Vector4()]},
    htMirrorShown: {value: 0},
  };

  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly pictures: MirrorPicture[] = [];
  private planes: MirrorPlane[] = [];
  private builtFor = '';
  private readonly size = new THREE.Vector2();

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
  }

  /**
   * What the mirrors show to a view about to be drawn with this camera. version: changes with the things of the home;
   * share: how much of it, 0 to 1.
   */
  take(
    scene: THREE.Scene,
    things: THREE.Object3D,
    version: string,
    view: THREE.PerspectiveCamera,
    share: number,
  ): void {
    const {uniforms} = this;
    // in another mirror a mirror is painted glass
    uniforms.htMirrorShown.value = 0;
    if (share <= 0) return;
    if (version !== this.builtFor) {
      this.builtFor = version;
      this.planes = this.gather(things);
    }
    const seen = this.planes.flatMap(plane => seenBy(plane, view) ?? []);
    seen.sort((a, b) => areaOf(b.view) - areaOf(a.view));
    if (!seen.length) return;
    const {renderer} = this;
    const target = renderer.getRenderTarget();
    const viewport = renderer.getViewport(new THREE.Vector4());
    renderer.setRenderTarget(null);
    renderer.setScissorTest(true);
    for (const [index, mirror] of seen.slice(0, AT_ONCE).entries()) this.draw(scene, mirror, view, index);
    renderer.setScissorTest(false);
    renderer.setViewport(viewport);
    renderer.setRenderTarget(target);
    if (seen.length < AT_ONCE) uniforms.htMirrorPlane.value[1].set(0, 0, 0, 0);
    uniforms.htMirrorA.value = this.pictures[0].texture;
    uniforms.htMirrorB.value = (this.pictures[1] ?? this.pictures[0]).texture;
    uniforms.htMirrorShown.value = share;
  }

  private draw(
    scene: THREE.Scene,
    {plane, view: seen}: MirrorSeen,
    view: THREE.PerspectiveCamera,
    index: number,
  ): void {
    const {renderer, camera} = this;
    const canvas = renderer.getDrawingBufferSize(this.size);
    const pixels = (share: number, all: number): number =>
      Math.min(all, Math.ceil((share / 2) * all) + 2 * MARGIN_PIXELS);
    const width = pixels(seen.max.x - seen.min.x, canvas.x);
    const height = pixels(seen.max.y - seen.min.y, canvas.y);
    const picture = this.pictureFor(index, width, height, canvas);
    // behind the glass as far as the eye is before it, all of it turned over left to right
    const over = turnedOver(plane);
    camera.matrixWorld.multiplyMatrices(over, view.matrixWorld).multiply(LEFT_TO_RIGHT);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    const middle = seen.getCenter(new THREE.Vector2());
    const across = canvas.x / width;
    const up = canvas.y / height;
    const crop = new THREE.Matrix4().set(
      across,
      0,
      0,
      middle.x * across,
      0,
      up,
      0,
      -middle.y * up,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1,
    );
    camera.projectionMatrix
      .copy(LEFT_TO_RIGHT)
      .multiply(view.projectionMatrix)
      .multiply(LEFT_TO_RIGHT)
      .premultiply(crop);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // where in the picture a place of the home is
    const {width: wide, height: high} = picture.texture.image;
    const inPicture = new THREE.Matrix4()
      .makeTranslation(width / 2 / wide, height / 2 / high, 0)
      .scale(new THREE.Vector3(width / 2 / wide, height / 2 / high, 1));
    picture.from.multiplyMatrices(inPicture, camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    cutAt(camera, plane);
    const ratio = renderer.getPixelRatio();
    renderer.setViewport(0, 0, width / ratio, height / ratio);
    renderer.setScissor(0, 0, width / ratio, height / ratio);
    renderer.render(scene, camera);
    renderer.copyFramebufferToTexture(picture.texture, CORNER);
    const {htMirrorFrom, htMirrorPlane} = this.uniforms;
    htMirrorFrom.value[index].copy(picture.from);
    const {x, y, z} = plane.normal;
    htMirrorPlane.value[index].set(x, y, z, plane.normal.dot(plane.at));
  }

  private pictureFor(index: number, width: number, height: number, canvas: THREE.Vector2): MirrorPicture {
    const kept = this.pictures[index];
    const had = kept?.texture.image ?? {width: 0, height: 0};
    if (kept && had.width >= width && had.height >= height && had.width <= canvas.x && had.height <= canvas.y)
      return kept;
    kept?.texture.dispose();
    const upTo = (needed: number, was: number, all: number): number =>
      Math.min(all, Math.max(was, Math.ceil(needed / SIZE_STEP) * SIZE_STEP));
    const texture = new THREE.FramebufferTexture(
      upTo(width, had.width, canvas.x),
      upTo(height, had.height, canvas.y),
    );
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    const made = {texture, from: new THREE.Matrix4()};
    this.pictures[index] = made;
    return made;
  }

  private gather(things: THREE.Object3D): MirrorPlane[] {
    const planes: MirrorPlane[] = [];
    things.updateMatrixWorld();
    for (const item of things.children) {
      const front = new THREE.Vector3(0, 0, 1).transformDirection(item.matrixWorld);
      item.traverse(object => {
        if (!isMirror(object)) return;
        const pane = planeOf(object, front);
        const same = planes.find(
          ({normal, at}) =>
            normal.dot(pane.normal) > SAME_WAY &&
            Math.abs(normal.dot(pane.at) - normal.dot(at)) < SAME_PLANE_METRES,
        );
        if (!same) planes.push(pane);
        else {
          same.corners.push(...pane.corners);
          // the one before the others
          if (same.normal.dot(pane.at) > same.normal.dot(same.at)) same.at.copy(pane.at);
        }
      });
    }
    return planes;
  }

  forget(): void {
    for (const {texture} of this.pictures.splice(0)) texture.dispose();
    this.uniforms.htMirrorA.value = null;
    this.uniforms.htMirrorB.value = null;
    this.uniforms.htMirrorShown.value = 0;
  }
}

const CORNER = new THREE.Vector2(0, 0);
const LEFT_TO_RIGHT = new THREE.Matrix4().makeScale(-1, 1, 1);

const areaOf = (box: THREE.Box2): number => ((box.max.x - box.min.x) * (box.max.y - box.min.y)) / 4;

/** Every place turned over to the other side of the glass. */
function turnedOver({normal, at}: MirrorPlane): THREE.Matrix4 {
  const {x, y, z} = normal;
  const off = 2 * normal.dot(at);
  // prettier-ignore
  return new THREE.Matrix4().set(
    1 - 2 * x * x, -2 * x * y, -2 * x * z, off * x,
    -2 * x * y, 1 - 2 * y * y, -2 * y * z, off * y,
    -2 * x * z, -2 * y * z, 1 - 2 * z * z, off * z,
    0, 0, 0, 1,
  );
}

/** Where a mirror is on the picture, when it is to be seen at all. */
function seenBy(plane: MirrorPlane, view: THREE.PerspectiveCamera): MirrorSeen | null {
  const eye = new THREE.Vector3().setFromMatrixPosition(view.matrixWorld);
  if (plane.normal.dot(eye.sub(plane.at)) < EDGE_ON_METRES) return null;
  const box = new THREE.Box2();
  const whole = new THREE.Box2(new THREE.Vector2(-1, -1), new THREE.Vector2(1, 1));
  let before = 0;
  for (const corner of plane.corners) {
    const inView = corner.clone().applyMatrix4(view.matrixWorldInverse);
    if (inView.z > -view.near) continue;
    before += 1;
    const {x, y} = inView.applyMatrix4(view.projectionMatrix);
    box.expandByPoint(new THREE.Vector2(x, y));
  }
  if (!before) return null;
  // part of it is behind the eye: it may go on to the picture's edge
  const seen = before < plane.corners.length ? whole : box.intersect(whole);
  if (seen.isEmpty() || areaOf(seen) < LEAST_AREA) return null;
  return {plane, view: seen};
}

/** The camera sees nothing nearer than the glass: what is behind it on the wall (Eric Lengyel's oblique near plane). */
function cutAt(camera: THREE.PerspectiveCamera, {normal, at}: MirrorPlane): void {
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, at);
  plane.applyMatrix4(camera.matrixWorldInverse);
  const cut = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const {elements} = camera.projectionMatrix;
  const far = new THREE.Vector4(
    (Math.sign(cut.x) + elements[8]) / elements[0],
    (Math.sign(cut.y) + elements[9]) / elements[5],
    -1,
    (1 + elements[10]) / elements[14],
  );
  cut.multiplyScalar(2 / cut.dot(far));
  elements[2] = cut.x;
  elements[6] = cut.y;
  elements[10] = cut.z + 1;
  elements[14] = cut.w;
}

/** The plane of a pane's face: the way the largest part of it faces, of the two the one its item faces. */
function planeOf(pane: THREE.Mesh, front: THREE.Vector3): MirrorPlane {
  const position = pane.geometry.getAttribute('position');
  const index = pane.geometry.getIndex();
  const placeOf = (i: number): THREE.Vector3 =>
    new THREE.Vector3()
      .fromBufferAttribute(position, index ? index.getX(i) : i)
      .applyMatrix4(pane.matrixWorld);
  const normal = new THREE.Vector3();
  let largest = 0;
  const count = index ? index.count : position.count;
  for (let i = 0; i + 2 < count; i += 3) {
    const [a, b, c] = [placeOf(i), placeOf(i + 1), placeOf(i + 2)];
    const face = b.sub(a).cross(c.sub(a));
    const area = face.length();
    if (area <= largest) continue;
    largest = area;
    normal.copy(face).divideScalar(area);
  }
  if (normal.dot(front) < 0) normal.negate();
  // the foremost of it is the glass
  const at = new THREE.Vector3();
  let foremost = -Infinity;
  for (let i = 0; i < position.count; i++) {
    const place = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(pane.matrixWorld);
    const reach = place.dot(normal);
    if (reach <= foremost) continue;
    foremost = reach;
    at.copy(place);
  }
  pane.geometry.computeBoundingBox();
  const {min, max} = pane.geometry.boundingBox!;
  const corners: THREE.Vector3[] = [];
  for (const x of [min.x, max.x])
    for (const y of [min.y, max.y])
      for (const z of [min.z, max.z]) corners.push(new THREE.Vector3(x, y, z).applyMatrix4(pane.matrixWorld));
  return {normal, at, corners};
}

/** For the glass (room-light-mask.ts): before the shader, and over its colour once that is the screen's. */
export const MIRROR_PARS_GLSL = `
uniform sampler2D htMirrorA,htMirrorB;
uniform mat4 htMirrorFrom[2];
uniform vec4 htMirrorPlane[2];
uniform float htMirrorShown;
bool htInMirror(int which){
  vec4 plane=htMirrorPlane[which];
  return dot(plane.xyz,htSide)>0.9&&abs(dot(plane.xyz,htSpot)-plane.w)<0.06;}
`;
export const MIRROR_GLSL = `
#include <colorspace_fragment>
    if(htMirrorShown>0.0&&htInside>0.0){
      bool first=htInMirror(0);
      if(first||htInMirror(1)){
        vec4 behind=(first?htMirrorFrom[0]:htMirrorFrom[1])*vec4(htSpot,1.0);
        vec2 at=behind.xy/behind.w;
        vec3 shown=first?textureLod(htMirrorA,at,0.0).rgb:textureLod(htMirrorB,at,0.0).rgb;
        gl_FragColor.rgb=mix(gl_FragColor.rgb,shown*vec3(0.955,0.97,0.965),htMirrorShown);
      }
    }
`;
