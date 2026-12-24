// Two surfaces in one plane (a kitchen's plinth and the skirting board behind it, a wardrobe's front and its side, a floor's slab
// and the ceiling under it) have the same depth but for the rounding, which falls another way in every frame as the view turns:
// they blink in stripes. Here each thing has its place in an order, and as a frame is drawn it is moved towards the camera by a
// few hundredths of a millimetre for each place. Nobody sees the move, and of two surfaces in one plane the same one is always in front.
//
// One rule for every model, not a gap left in each: a model may be the user's own, or built of parts by the AI.
import * as THREE from 'three';

/**
 * A place's share of the way to the camera, metres: over what the graphics card's rounding of a position takes. Half of it
 * left stripes on the largest faces (checked on the example homes, 2026-12-24).
 */
const STEP_METRES = 0.00004;
/** A step is this many of the steps the depth buffer can tell apart, on top of that. */
const STEP_DEPTH_UNITS = 2.5;
/** What a depth buffer of 24 bits, the least a browser gives, can tell apart: this share of the camera's range. */
const DEPTH_UNIT = 2 ** -24;
/** Inside the home, seen in perspective: depths are told apart worse the farther a thing is. This much is enough for a room. */
const PERSPECTIVE_STEP_METRES = 0.00012;

/** A thing drawn in the scene: a mesh. */
const isMesh = (object: THREE.Object3D): object is THREE.Mesh => (object as THREE.Mesh).isMesh;

/** How far a thing is moved for each place in the order, metres, for this camera. */
export function orderStep(camera: THREE.Camera): number {
  const {isOrthographicCamera, near, far} = camera as THREE.OrthographicCamera;
  return isOrthographicCamera
    ? STEP_METRES + STEP_DEPTH_UNITS * (far - near) * DEPTH_UNIT
    : PERSPECTIVE_STEP_METRES;
}

/** The places of one model's things, by their materials: what is put on later (a front, a handle) goes over what it is put on. */
export class MaterialOrder {
  private readonly places = new Map<THREE.Material, number>();
  private readonly most: number;

  /** `most`: how many places there are; a model of more materials starts from the first again. */
  constructor(most: number) {
    this.most = most;
  }

  placeOf(material: THREE.Material): number {
    const known = this.places.get(material);
    if (known !== undefined) return known;
    const place = this.places.size % this.most;
    this.places.set(material, place);
    return place;
  }
}

/** A mesh's place in the order, 0 the farthest from the camera. Asked for once for each mesh, as it is first drawn. */
export type PlaceOf = (mesh: THREE.Mesh) => number;

/** What a frame's drawing moved, to be put back: the meshes and where they were. */
interface Moved {
  meshes: THREE.Mesh[];
  positions: number[];
}

/** Draws the scene's meshes in their order from now on. */
export function drawInOrder(scene: THREE.Scene, placeOf: PlaceOf): void {
  const places = new WeakMap<THREE.Mesh, number>();
  // a frame may be drawn within another's (a mirror's): the inner one puts back what it moved first
  const drawing: Moved[] = [];
  const towardsCamera = new THREE.Vector3();
  const before = scene.onBeforeRender;
  scene.onBeforeRender = function (renderer, drawnScene, camera, ...rest) {
    before.call(this, renderer, drawnScene, camera, ...rest);
    const step = orderStep(camera);
    towardsCamera.setFromMatrixColumn(camera.matrixWorld, 2).normalize();
    const moved: Moved = {meshes: [], positions: []};
    scene.traverseVisible(object => {
      if (!isMesh(object)) return;
      let place = places.get(object);
      if (place === undefined) {
        place = placeOf(object);
        places.set(object, place);
      }
      if (!place) return;
      const {elements} = object.matrixWorld;
      moved.meshes.push(object);
      moved.positions.push(elements[12], elements[13], elements[14]);
      elements[12] += towardsCamera.x * step * place;
      elements[13] += towardsCamera.y * step * place;
      elements[14] += towardsCamera.z * step * place;
    });
    drawing.push(moved);
  };
  const after = scene.onAfterRender;
  scene.onAfterRender = function (...drawn) {
    const {meshes, positions} = drawing.pop() ?? {meshes: [], positions: []};
    meshes.forEach((mesh, index) => {
      const {elements} = mesh.matrixWorld;
      [elements[12], elements[13], elements[14]] = positions.slice(index * 3, index * 3 + 3);
    });
    after.apply(this, drawn);
  };
}
