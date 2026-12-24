// The solid things of the home drawn shader by shader. three.js draws them material by material, and going over to another
// shader is the dearest step of a frame: every lamp of the home is told to it anew. In a furnished house that was done some 130
// times a frame for 60 shaders. The picture does not depend on the order: solid things hide one another by their depth, and
// those in one plane have an order of their own (depth-order.ts). See-through things keep three.js's order, the farthest first.
import type * as THREE from 'three';

/** three.js numbers its materials, though its types do not say so. */
type NumberedMaterial = THREE.Material & {id: number};

/** One thing to be drawn, as three.js lists them (WebGLRenderLists.js). */
interface Drawn {
  id: number;
  material: NumberedMaterial;
  materialVariant?: number;
  groupOrder: number;
  renderOrder: number;
  z: number;
}

/** What three.js knows of a material it has drawn with, as far as its shader goes. */
interface KnownOfMaterial {
  currentProgram?: {id: number};
}

/** A material not drawn yet: its shader is not known, it comes first. */
const NO_PROGRAM = -1;

/** Has the renderer draw solid things shader by shader. → to be called before a frame: which material has which shader now. */
export function drawByProgram(renderer: THREE.WebGLRenderer, scene: THREE.Scene): () => void {
  // by the materials' numbers. One that is out of date costs a step more, nothing else
  const programs: number[] = [];
  const programOf = (material: NumberedMaterial): number => programs[material.id] ?? NO_PROGRAM;
  renderer.setOpaqueSort((a: Drawn, b: Drawn) => {
    if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder;
    if (a.renderOrder !== b.renderOrder) return a.renderOrder - b.renderOrder;
    if (a.material !== b.material)
      return programOf(a.material) - programOf(b.material) || a.material.id - b.material.id;
    // as three.js goes on by itself: the nearest first
    return (a.materialVariant ?? 0) - (b.materialVariant ?? 0) || a.z - b.z || a.id - b.id;
  });
  const note = (material: THREE.Material): void => {
    const {currentProgram} = renderer.properties.get(material) as KnownOfMaterial;
    programs[(material as NumberedMaterial).id] = currentProgram?.id ?? NO_PROGRAM;
  };
  return () => {
    scene.traverseVisible(object => {
      const {material} = object as THREE.Mesh;
      if (Array.isArray(material)) material.forEach(note);
      else if (material) note(material);
    });
  };
}
