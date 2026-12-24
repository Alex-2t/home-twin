// One model in 3D by itself, turned with the pointer or a finger and brought nearer with the wheel or a pinch: how the
// user's own model looks before it is placed (editor/custom-model-dialog.ts). Drawn only when something changes.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {makeObject} from './furniture3d.ts';
import {onSurfaceLoad} from './materials.ts';
import {samplePower} from './live-places-3d.ts';
import type {Item3d} from './furniture3d.ts';
import type {SwitchPower} from './switches.ts';
import type {PartsItem} from './types.ts';

export interface ModelPreview {
  readonly canvas: HTMLCanvasElement;
  /** Shows another model in its place, turned as the one before. */
  show(parts: PartsItem): void;
  /**
   * What its live places show (live-places.ts); null: as while it is on, with their samples, or with no digits where what is
   * linked has no numbers.
   */
  setPower(power: SwitchPower | null, hasNumbers?: boolean): void;
  close(): void;
}

const FIELD_OF_VIEW_DEGREES = 32;
/** From where the model is first seen: from the front, a little from the right and from above. */
const FIRST_VIEW = new THREE.Vector3(0.75, 0.5, 1).normalize();
/** Room left round the model, as a share of its size. */
const MARGIN = 1.15;
const MOST_PIXEL_RATIO = 2;
/** How near and how far the model is brought, from its first distance. */
const NEAREST = 0.45;
const FARTHEST = 2;
/** A tab come back to does not turn its blades through all the time it was away. */
const LONGEST_STEP_SECONDS = 0.1;

/** place: the element the model is shown in; the canvas fills it and follows its size. */
export function modelPreview(place: HTMLElement): ModelPreview {
  const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
  renderer.setPixelRatio(Math.min(MOST_PIXEL_RATIO, devicePixelRatio || 1));
  // as the service draws it for its check (ACES makes a white thing grey)
  renderer.toneMapping = THREE.NeutralToneMapping;
  const canvas = renderer.domElement;
  place.append(canvas);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfcac4, 2.7));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW_DEGREES, 1, 0.01, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = false;
  // not from under the floor
  controls.maxPolarAngle = Math.PI / 2;

  let model: THREE.Object3D | null = null;
  let shown: PartsItem | null = null;
  let power: SwitchPower | null = null;
  let numbers = true;
  let pending = 0;
  let lastFrame = 0;
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw(now: number): void {
    pending = 0;
    const seconds = Math.min(LONGEST_STEP_SECONDS, (now - lastFrame) / 1000);
    lastFrame = now;
    const turns = model?.userData.tickPower as ((seconds: number) => void) | undefined;
    // what turns while on keeps the frames coming
    if (turns && !isStill && (!power || power.on)) {
      turns(seconds);
      redraw();
    }
    // the light goes with the eye, from its left: whichever side is looked at is lit
    sun.position.copy(camera.position).applyAxisAngle(camera.up, -0.6);
    sun.position.y += camera.position.distanceTo(controls.target);
    renderer.render(scene, camera);
  }
  const redraw = (): void => {
    pending ||= requestAnimationFrame(draw);
  };
  controls.addEventListener('change', redraw);
  const stopSurfaces = onSurfaceLoad(redraw);

  function fit(): void {
    const width = Math.max(1, place.clientWidth);
    const height = Math.max(1, place.clientHeight);
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    redraw();
  }
  const resized = new ResizeObserver(fit);
  resized.observe(place);

  /** Frees the model's shapes; its materials are the editor's own, shared with the home. */
  function clear(): void {
    if (!model) return;
    scene.remove(model);
    model.traverse(object => {
      if (object instanceof THREE.Mesh) (object.geometry as THREE.BufferGeometry).dispose();
    });
    model = null;
  }

  function dress(): void {
    if (!model || !shown) return;
    const now = power ?? samplePower(shown, numbers);
    model.userData.setPower?.(now.on && now.ok, now);
    redraw();
  }

  function show(parts: PartsItem): void {
    const wasShown = !!model;
    clear();
    shown = parts;
    const {w, d, h} = parts;
    model = makeObject({id: 'preview', model: 'parts', parts, x: 0, y: 0, rot: 0, w, d, h} as Item3d);
    scene.add(model);
    const ball = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
    const angle = THREE.MathUtils.degToRad(FIELD_OF_VIEW_DEGREES / 2);
    const away = (ball.radius * MARGIN) / Math.sin(angle);
    const direction = wasShown ? camera.position.clone().sub(controls.target).normalize() : FIRST_VIEW;
    controls.target.copy(ball.center);
    controls.minDistance = away * NEAREST;
    controls.maxDistance = away * FARTHEST;
    camera.position.copy(ball.center).addScaledVector(direction, away);
    controls.update();
    dress();
    redraw();
  }

  fit();
  return {
    canvas,
    show,
    setPower(next, hasNumbers = true) {
      power = next;
      numbers = hasNumbers;
      dress();
    },
    close() {
      cancelAnimationFrame(pending);
      resized.disconnect();
      stopSurfaces();
      controls.dispose();
      clear();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
