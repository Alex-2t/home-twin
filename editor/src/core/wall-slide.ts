// What hides from the camera to show the rooms (an exterior wall, a wardrobe with its back to it) goes down into the floor and
// comes up out of it as the home is turned, instead of vanishing and appearing at once: it is cut at a height that moves.
//
// Only a frame's drawing knows of it. While something moves its materials are changed for copies that draw it up to the cut
// (dress), and put back once the frame is drawn, so the rest of the view (the rooms' light mask, the occlusion, a tap) never
// meets a copy, and a home that stands still is drawn exactly as without the slide.
import * as THREE from 'three';
import {copySurfaceHooks} from './card/room-light-mask.ts';

/** How fast it goes: the share of the way left that is covered in a second falls as e^(-rate): quick at first, soft at the end. */
const SLIDE_RATE = 7;
/** This little of the way left (4 mm of a wall) is the end of it. */
const SLIDE_END_SHARE = 0.0015;
/** A frame that came later than this does not make the slide jump. */
const LONGEST_STEP_SECONDS = 0.05;
/** How much of a quiet frame making the shaders ready may take, ms. */
const READY_WORK_MS = 5;
/** The cut's own edge fades to the slab's colour under this height, metres: at the floor it is not seen to go. */
const EDGE_FADES_UNDER_METRES = 0.5;

/** The share of a thing shown after `seconds` more on its way to `wanted`, both 0 (in the floor) to 1 (whole). */
export function slideStep(share: number, wanted: number, seconds: number): number {
  const step = 1 - Math.exp(-SLIDE_RATE * Math.min(LONGEST_STEP_SECONDS, Math.max(0, seconds)));
  const next = share + (wanted - share) * step;
  return Math.abs(wanted - next) < SLIDE_END_SHARE ? wanted : next;
}

/** A mesh, a line or a sprite: what three.js draws with a material. */
type Drawn = THREE.Object3D & {material?: THREE.Material | THREE.Material[]; geometry?: THREE.BufferGeometry};

/** Something that slides: a group of the scene, and what is drawn apart from it but goes with it. */
interface SlidingPart {
  object: THREE.Object3D;
  /** How much of its height is shown, 0 to 1. */
  share: number;
  /** Whether it is to be shown. */
  shown: boolean;
  /** The last sync it was asked for in: one missing since then starts anew, with no slide. */
  sync: number;
  /** Where it goes down to and its highest point, heights in the scene, metres; measured as it starts to move. */
  floor: number;
  top: number;
  /** The same for each thing drawn in it. */
  spans: Map<THREE.Object3D, Span>;
  hanging: () => THREE.Object3D[];
  downTo: DownTo;
}

/** The height something goes down to, by its own box in the scene; a height, metres. */
type DownTo = (box: THREE.Box3) => number;

interface Span {
  bottom: number;
  top: number;
}

/** A material's copy that draws nothing above `cut` (a height in the scene, metres). */
interface CutCopy {
  material: THREE.Material;
  cut: {value: number};
  sourceVersion: number;
}

/** The copies of one material: as many as things in it move at once, each cut at its own height. */
interface CopiesOf {
  copies: CutCopy[];
  drop: () => void;
}

const VERTEX_START = '#include <begin_vertex>';
const FRAGMENT_START = /void main\(\)\s*\{/;

// In the scene, not in the thing's own space: a door's leaf is turned, a floor stands on another.
const PLACE_GLSL = `
  mat4 htPlace = modelMatrix;
  #ifdef USE_INSTANCING
    htPlace = modelMatrix * instanceMatrix;
  #endif
  vec4 htSpot = htPlace * vec4(transformed, 1.0);`;

/**
 * A solid thing: what is over the cut comes down to it, so a wall keeps its thickness and its top. A thousandth of its height
 * over the cut is left: all of it in one plane, a wardrobe's top, shelves and rounded edges would blink through one another.
 */
const LOWERED_GLSL = `${VERTEX_START}
{${PLACE_GLSL}
  if (htSpot.y > htCut) {
    htSpot.y = htCut + (htSpot.y - htCut) * 0.001;
    transformed = (inverse(htPlace) * htSpot).xyz;
  }
}`;

/** A thing with a picture laid on it (a reading on a wall): what is over the cut is left out, the picture is not squeezed. */
const MEASURED_GLSL = `${VERTEX_START}
{${PLACE_GLSL}
  htHeight = htSpot.y;
}`;

/** Whether a material's picture is laid on by the mesh's own coordinates; the real materials' (materials.ts) go by position. */
const hasPicture = (material: THREE.Material): boolean =>
  !!(material as THREE.MeshStandardMaterial).map &&
  !material.customProgramCacheKey().startsWith('ht-surface');

/** Whether three.js's own shader draws it, which the cut is written into. */
const canBeCut = (material: THREE.Material): boolean =>
  !(material as THREE.ShaderMaterial).isShaderMaterial &&
  !(material as THREE.SpriteMaterial).isSpriteMaterial;

// The depth pass replaces a material, which would otherwise bring back
// outlines above a cut in the form of faint shadows. Share its height
// with the normal shader and release the companion with the cut copy.
const cutSurfaces = new WeakMap<THREE.Material, CutCopy>();
const cutNormals = new WeakMap<THREE.Material, CutCopy>();

export function normalsAtCut(surface: THREE.Material, normal: THREE.MeshNormalMaterial): THREE.Material {
  const surfaceCut = cutSurfaces.get(surface);
  if (!surfaceCut) return normal;
  let companion = cutNormals.get(surface);
  if (!companion) {
    companion = cutCopyOf(normal);
    companion.material.allowOverride = false;
    cutNormals.set(surface, companion);
    const dispose = (): void => {
      surface.removeEventListener('dispose', dispose);
      cutNormals.get(surface)?.material.dispose();
      cutNormals.delete(surface);
    };
    surface.addEventListener('dispose', dispose);
  }
  companion.cut.value = surfaceCut.cut.value;
  return companion.material;
}

function cutCopyOf(source: THREE.Material): CutCopy {
  const material = source.clone();
  const cut = {value: 0};
  const copy: CutCopy = {material, cut, sourceVersion: source.version};
  if (!canBeCut(source)) return copy;
  cutSurfaces.set(material, copy);
  // The source's own surface, without the rooms' light mask it is covered with: the mask covers whatever is drawn in the scene,
  // the copy too, as the copy's first frame is drawn.
  copySurfaceHooks(source, material);
  const drawSurface = material.onBeforeCompile;
  const surfaceKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    drawSurface.call(material, shader, renderer);
    shader.uniforms.htCut = cut;
    if (hasPicture(source)) {
      const height = 'varying float htHeight;\n';
      shader.vertexShader = height + shader.vertexShader.replace(VERTEX_START, MEASURED_GLSL);
      shader.fragmentShader =
        `${height}uniform float htCut;\n` +
        shader.fragmentShader.replace(FRAGMENT_START, main => `${main}\n  if (htHeight > htCut) discard;`);
      return;
    }
    shader.vertexShader =
      'uniform float htCut;\n' +
      shader.vertexShader
        .replace(VERTEX_START, LOWERED_GLSL)
        // the grain stays where it is as the wood over it goes
        .replace('htTriPos=position;', 'htTriPos=transformed;');
  };
  material.customProgramCacheKey = () => `${surfaceKey}:${hasPicture(source) ? 'clipped' : 'lowered'}`;
  return copy;
}

/** The materials' copies, kept: a program is compiled once, not at every turn of the home. */
class CutCopies {
  private readonly bySource = new Map<THREE.Material, CopiesOf>();
  private readonly taken = new Map<THREE.Material, number>();

  /** A new frame: every copy is free again. */
  free(): void {
    this.taken.clear();
  }

  /** A copy of `source` nobody has taken this frame, as the source looks now. */
  take(source: THREE.Material): CutCopy {
    let kept = this.bySource.get(source);
    if (!kept) {
      const drop = (): void => this.drop(source);
      kept = {copies: [], drop};
      this.bySource.set(source, kept);
      source.addEventListener('dispose', drop);
    }
    const index = this.taken.get(source) ?? 0;
    this.taken.set(source, index + 1);
    const known = kept.copies[index];
    if (!known) {
      const made = cutCopyOf(source);
      kept.copies.push(made);
      return made;
    }
    known.material.copy(source);
    if (known.sourceVersion !== source.version) {
      known.sourceVersion = source.version;
      known.material.needsUpdate = true;
    }
    return known;
  }

  private drop(source: THREE.Material): void {
    const kept = this.bySource.get(source);
    if (!kept) return;
    source.removeEventListener('dispose', kept.drop);
    for (const {material} of kept.copies) material.dispose();
    this.bySource.delete(source);
  }

  dispose(): void {
    for (const source of [...this.bySource.keys()]) this.drop(source);
  }
}

/** What the slides need of the view. */
export interface SlidesHost {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  /** A thing that casts a shadow started to go or to come, or is there or gone at once. */
  shadowsChanged(): void;
  /** The material of a cut wall's top, and of what is left where a wall went into the floor. */
  edge: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
}

export interface ShowOptions {
  /** With no slide: the home is seen another way now (from outside), or the user wants no motion. */
  instant?: boolean;
  /** What is drawn apart from it but goes with it: a wall's lamps and readings. */
  hanging?: () => THREE.Object3D[];
  /** The height it goes down to, asked for as it starts to move. Without it: its own lowest point. */
  downTo?: DownTo;
}

/** What three.js gives a scene's hook besides the view: nothing of it is used (room-light-mask.ts). */
const NONE = null as never;

const NOTHING_HANGS = (): THREE.Object3D[] => [];
const ITS_OWN_BOTTOM: DownTo = box => box.min.y;

/** The band of an exterior wall its material's first part of is the top: a cut through any of them has the wall's own edge. */
export const markWallBand = (mesh: THREE.Object3D | null): void => {
  if (mesh) mesh.userData.wallBand = true;
};

export class WallSlides {
  private readonly parts = new WeakMap<THREE.Object3D, SlidingPart>();
  private readonly moving = new Set<SlidingPart>();
  /** The parts of the last sync: those the shaders are made ready for (prepare). */
  private current: SlidingPart[] = [];
  private toPrepare: SlidingPart[] = [];
  /** The materials made ready since the last time all were asked for. */
  private readonly prepared = new Set<THREE.Material>();
  private preparedFor = '';
  /** How many programs there were once all was ready: more of them, and another light or material came since. */
  private readyWith = -1;
  private readonly copies = new CutCopies();
  /** The own materials of what is dressed now. */
  private readonly own = new Map<THREE.Object3D, THREE.Material | THREE.Material[]>();
  private readonly nothing = new THREE.MeshBasicMaterial({visible: false});
  private readonly readBefore = new WeakSet<object>();
  private sync = 0;
  private readonly host: SlidesHost;

  constructor(host: SlidesHost) {
    this.host = host;
  }

  /** Whether anything is on its way. */
  get busy(): boolean {
    return this.moving.size > 0;
  }

  /** What hides and what does not is asked anew (show, for each thing that can hide). */
  startSync(): void {
    this.sync += 1;
    this.current = [];
  }

  /** Shows a thing or hides it. → how much of it is shown now, 0 to 1. */
  show(object: THREE.Object3D, shown: boolean, options: ShowOptions = {}): number {
    const known = this.parts.get(object);
    const isNew = !known || known.sync < this.sync - 1;
    const part: SlidingPart =
      known ??
      ({
        object,
        share: 0,
        shown,
        sync: 0,
        floor: 0,
        top: 0,
        spans: new Map(),
        hanging: NOTHING_HANGS,
        downTo: ITS_OWN_BOTTOM,
      } satisfies SlidingPart);
    this.parts.set(object, part);
    this.current.push(part);
    part.sync = this.sync;
    part.hanging = options.hanging ?? NOTHING_HANGS;
    part.downTo = options.downTo ?? ITS_OWN_BOTTOM;
    const turned = part.shown !== shown;
    part.shown = shown;
    if (isNew || options.instant || (turned && !this.busy && !this.isReady())) {
      part.share = shown ? 1 : 0;
      this.moving.delete(part);
      if (object.visible !== shown) this.host.shadowsChanged();
    } else if (turned) {
      if (!this.moving.has(part)) measure(part);
      this.moving.add(part);
      this.host.shadowsChanged();
    }
    object.visible = part.share > 0 || this.moving.has(part);
    return part.share;
  }

  /** Whether a thing is going into the floor: it takes no tap any more. */
  isLeaving(object: THREE.Object3D): boolean {
    const part = this.parts.get(object);
    return !!part && !part.shown && this.moving.has(part);
  }

  /** The things on their way go on. → whether there were any (the frame is drawn). */
  step(seconds: number): boolean {
    if (!this.moving.size) return false;
    for (const part of this.moving) {
      const wanted = part.shown ? 1 : 0;
      part.share = slideStep(part.share, wanted, seconds);
      // gone from the home meanwhile (the walls were built again)
      const isGone = part.sync !== this.sync;
      if (part.share !== wanted && !isGone) continue;
      this.end(part);
    }
    return true;
  }

  /** All that is on its way is where it goes: for a picture taken now. */
  finish(): void {
    for (const part of this.moving) this.end(part);
  }

  private end(part: SlidingPart): void {
    part.share = part.shown ? 1 : 0;
    part.object.visible = part.shown;
    part.spans.clear();
    this.moving.delete(part);
  }

  /** A thing's own material (the first of several), in a frame it is dressed for too. */
  ownMaterialOf(thing: THREE.Mesh): THREE.Material {
    return [this.own.get(thing) ?? thing.material].flat()[0];
  }

  /** The things on their way made ready for one frame. → puts them back as they were. */
  dress(section?: {roots: THREE.Object3D[]; height: number}): () => void {
    if (!this.moving.size && !section) return () => {};
    const undo: Array<() => void> = [];
    this.copies.free();
    if (section) {
      this.dressPart({floor: 0, shown: true, spans: new Map()}, section.roots, section.height, undo);
    }
    for (const part of this.moving) {
      const cut = part.floor + part.share * (part.top - part.floor);
      this.dressPart(part, [part.object, ...part.hanging()], cut, undo);
    }
    return () => {
      for (const back of undo) back();
    };
  }

  private dressPart(
    part: Pick<SlidingPart, 'floor' | 'shown' | 'spans'>,
    roots: THREE.Object3D[],
    cut: number,
    undo: Array<() => void>,
  ): void {
    const taken = new Map<THREE.Material, CutCopy>();
    const copyOf = (source: THREE.Material): THREE.Material => {
      const copy = taken.get(source) ?? this.copies.take(source);
      taken.set(source, copy);
      copy.cut.value = cut;
      return copy.material;
    };
    /** The wall's top, dark as on every wall, fading to the slab it goes into. */
    const edge = (): THREE.Material => {
      const {edge, floor} = this.host;
      const material = copyOf(edge) as THREE.MeshStandardMaterial;
      const near = 1 - Math.min(1, (cut - part.floor) / EDGE_FADES_UNDER_METRES);
      material.color.copy(edge.color).lerp(floor.color, near);
      return material;
    };
    const dressed = (thing: Drawn): THREE.Material | THREE.Material[] => {
      const own = thing.material!; // asked for of things with one only
      const {bottom, top} = spanOf(part, thing);
      if (bottom >= cut) return this.nothing;
      if (thing instanceof THREE.Sprite) {
        const copy = copyOf(thing.material);
        copy.opacity = thing.material.opacity * Math.min(1, (cut - bottom) / Math.max(1e-3, top - bottom));
        return copy;
      }
      if (top <= cut) return own;
      if (!Array.isArray(own)) return canBeCut(own) ? copyOf(own) : own;
      const materials = own.map(copyOf);
      if (thing.userData.wallBand) materials[0] = edge();
      return materials;
    };
    for (const root of roots) {
      eachDrawn(root, thing => {
        const material = thing.material!; // eachDrawn gives things with one only
        const {castShadow} = thing;
        this.own.set(thing, material);
        undo.push(() => {
          thing.material = material;
          thing.castShadow = castShadow;
          this.own.delete(thing);
        });
        thing.material = dressed(thing);
        // its shadow is there as it starts to come, and gone as it starts to go: the shadow map is drawn once for a slide
        thing.castShadow = castShadow && part.shown;
      });
    }
  }

  private programCount(): number {
    return this.host.renderer.info.programs?.length ?? 0;
  }

  /** Whether everything can slide with no wait for a shader. Until then things vanish and appear at once: no frame is held up. */
  private isReady(): boolean {
    return this.readyWith === this.programCount();
  }

  /**
   * The shaders of the cut things compiled ahead, a little at each call: compiled at the first turn they would hold its frames
   * up. To be called in quiet frames; `home`: what stands in it now, another one is made ready anew.
   */
  prepare(home: string): void {
    if (this.busy) return;
    const wanted = (): string => `${home}|${this.programCount()}`;
    if (this.preparedFor !== wanted()) {
      // the walls last in the list are the first taken from it
      this.toPrepare = [...this.current].reverse();
      this.prepared.clear();
    }
    const until = performance.now() + READY_WORK_MS;
    let part = this.toPrepare.pop();
    while (part) {
      this.preparePart(part);
      if (performance.now() > until) break;
      part = this.toPrepare.pop();
    }
    this.preparedFor = wanted();
    if (this.toPrepare.length || this.isReady()) return;
    if (this.readPrograms(until)) this.readyWith = this.programCount();
  }

  private preparePart(part: SlidingPart): void {
    const {renderer, scene, camera, edge} = this.host;
    const undo: Array<() => void> = [];
    this.copies.free();
    // a list of the things alone, not their groups: compile() counts a group's lights a second time
    const things = new THREE.Group();
    const taken = new Map<THREE.Material, THREE.Material>();
    const copyOf = (source: THREE.Material): THREE.Material => {
      const copy = taken.get(source) ?? this.copies.take(source).material;
      taken.set(source, copy);
      return copy;
    };
    for (const root of [part.object, ...part.hanging()]) {
      const {visible} = root;
      undo.push(() => {
        root.visible = visible;
      });
      root.visible = true;
      eachDrawn(root, thing => {
        const material = thing.material!; // eachDrawn gives things with one only
        const own = [material].flat();
        if (!own.every(canBeCut) || own.every(each => this.prepared.has(each))) return;
        for (const each of own) this.prepared.add(each);
        this.own.set(thing, material);
        undo.push(() => {
          thing.material = material;
          this.own.delete(thing);
        });
        const cut = Array.isArray(material) ? material.map(copyOf) : copyOf(material);
        if (Array.isArray(cut) && thing.userData.wallBand) cut[0] = copyOf(edge);
        thing.material = cut;
        things.children.push(thing);
      });
    }
    if (things.children.length) {
      // what a frame's drawing starts with: the rooms' light mask covers the copies
      scene.onBeforeRender(renderer, scene, camera, NONE, NONE, NONE);
      renderer.compile(things, camera, scene);
      // and what it ends with: the drawing order puts the things back (depth-order.ts)
      scene.onAfterRender(renderer, scene, camera, NONE, NONE, NONE);
    }
    for (const back of undo) back();
  }

  /**
   * Asks the compiled programs for their uniforms, which three.js does as it first draws with one, waiting for the GPU.
   * → whether all have been asked.
   */
  private readPrograms(until: number): boolean {
    for (const program of this.host.renderer.info.programs ?? []) {
      if (this.readBefore.has(program)) continue;
      const compiled = program as THREE.WebGLProgram & {isReady(): boolean};
      if (!compiled.isReady() || performance.now() > until) return false;
      program.getUniforms();
      program.getAttributes();
      this.readBefore.add(program);
    }
    return true;
  }

  dispose(): void {
    this.finish();
    this.copies.dispose();
    this.nothing.dispose();
  }
}

/** Every mesh, line and sprite drawn in `root`, hidden ones and what is under them left out. */
function eachDrawn(root: THREE.Object3D, each: (thing: Drawn) => void): void {
  if (!root.visible) return;
  if ((root as Drawn).material) each(root as Drawn);
  for (const child of root.children) eachDrawn(child, each);
}

const box = new THREE.Box3();

function measure(part: SlidingPart): void {
  part.spans.clear();
  part.object.updateWorldMatrix(true, true);
  box.setFromObject(part.object);
  if (box.isEmpty()) box.set(new THREE.Vector3(), new THREE.Vector3());
  part.top = box.max.y;
  part.floor = part.downTo(box);
}

/** The lowest and highest points of one thing (a sprite's: about its middle), measured once a slide. */
function spanOf(part: Pick<SlidingPart, 'spans'>, thing: Drawn): Span {
  const known = part.spans.get(thing);
  if (known) return known;
  thing.updateWorldMatrix(true, false);
  const {geometry} = thing;
  if (geometry && !(thing instanceof THREE.Sprite)) {
    if (thing instanceof THREE.InstancedMesh) {
      if (!thing.boundingBox) thing.computeBoundingBox();
      box.copy(thing.boundingBox!);
    } else {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      box.copy(geometry.boundingBox!);
    }
    box.applyMatrix4(thing.matrixWorld);
  } else {
    const middle = new THREE.Vector3().setFromMatrixPosition(thing.matrixWorld);
    box.setFromCenterAndSize(middle, new THREE.Vector3().setScalar(thing.scale.y));
  }
  const span = {bottom: box.min.y, top: box.max.y};
  part.spans.set(thing, span);
  return span;
}
