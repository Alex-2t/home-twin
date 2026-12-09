// Real materials (D-143): which surfaces there are, and what the furniture draws in them — without a DOM the pictures are not
// decoded, so a surface is a physical material in the item's colour with the surface's shine; flat colours draw as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {makeObject} from './furniture3d.ts';
import type {Item3d} from './furniture3d.ts';
import {
  SURFACES,
  isSurface,
  realMaterials,
  setRealMaterials,
  surfaceMaterial,
  surfacesOfKind,
} from './materials.ts';
import type {SurfaceKind} from './materials.ts';
import {checkItem} from './parts.ts';
import type {PartsItem} from './types.ts';

const isMesh = (object: THREE.Object3D): object is THREE.Mesh => (object as THREE.Mesh).isMesh === true;
const itemOf = (look: Partial<Item3d>): Item3d => look as Item3d;

/** Every material an item is drawn with. */
function materialsOf(object: THREE.Object3D): THREE.Material[] {
  const found: THREE.Material[] = [];
  object.traverse(child => {
    if (isMesh(child)) found.push(...[child.material].flat());
  });
  return found;
}

const physical = (material: THREE.Material): material is THREE.MeshPhysicalMaterial =>
  (material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial === true;

/** Runs a check in a quality, putting the quality back after. */
function inQuality(realistic: boolean, check: () => void): void {
  const before = realMaterials();
  setRealMaterials(realistic);
  try {
    check();
  } finally {
    setRealMaterials(before);
  }
}

test('every surface has a kind and a name, and the kinds list them all once', () => {
  const kinds: SurfaceKind[] = ['wood', 'fabric', 'leather', 'carpet', 'metal', 'stone', 'plaster'];
  const listed = kinds.flatMap(kind => surfacesOfKind(kind));
  assert.deepEqual([...listed].sort(), Object.keys(SURFACES).sort());
  for (const [key, look] of Object.entries(SURFACES)) assert.ok(look.label, key);
  assert.equal(isSurface('walnut'), true);
  assert.equal(isSurface('toString'), false);
  assert.equal(isSurface(undefined), false);
});

test('a surface is one shared material per colour, in the colour while its pictures are not decoded', () => {
  const first = surfaceMaterial('boucle', '#e8e2d6');
  assert.equal(surfaceMaterial('boucle', '#e8e2d6'), first);
  assert.notEqual(surfaceMaterial('boucle', '#2b2b2d'), first);
  assert.equal('#' + first.color.getHexString(), '#e8e2d6');
  assert.ok(first.sheen > 0, 'a fabric has its sheen');
});

test('soft furniture draws its fabric in a fabric surface in realistic quality, and flat in the light one', () => {
  const sofa = itemOf({model: 'loungeSofa', w: 2.2, d: 0.95, h: 0.85, color: 'linen'});
  inQuality(true, () => {
    const fabrics = materialsOf(makeObject(sofa)).filter(physical);
    assert.ok(fabrics.length > 0, 'the sofa has fabric surfaces');
    assert.ok(fabrics.every(material => material.sheen > 0));
  });
  inQuality(false, () => {
    assert.equal(materialsOf(makeObject(sofa)).filter(physical).length, 0);
  });
});

test("an item's own surface draws what its colour made: a walnut wardrobe; its legs and handles stay as they were", () => {
  inQuality(true, () => {
    const wardrobe = makeObject(
      itemOf({model: 'wardrobe', w: 1.2, d: 0.6, h: 2.2, color: '#6e4228', tex: 'walnut'}),
    );
    const surfaces = materialsOf(wardrobe).filter(physical);
    assert.ok(surfaces.length > 0);
    assert.ok(surfaces.every(material => material.clearcoat === SURFACES.walnut.clearcoat));
    // without one, a colour that names no wood stays flat
    const painted = makeObject(itemOf({model: 'wardrobe', w: 1.2, d: 0.6, h: 2.2, color: '#6e4228'}));
    assert.equal(materialsOf(painted).filter(physical).length, 0);
  });
});

test("a kitchen's worktop draws in its stone; an item from parts in each material's surface, by its key or its name", () => {
  inQuality(true, () => {
    const run = makeObject(
      itemOf({model: 'kitchenBase', w: 2.4, d: 0.6, h: 0.9, color: 'white', topTex: 'marbleWhite'}),
    );
    assert.ok(
      materialsOf(run).some(
        material => physical(material) && material.roughness === SURFACES.marbleWhite.roughness,
      ),
    );
    const parts: PartsItem = {
      w: 1,
      d: 0.5,
      h: 0.5,
      materials: {
        seat: {color: '#7a2e2e'},
        frame: {color: '#5a3a26', tex: 'oak'},
        leg: {color: '#222222', tex: 'no-such-surface'},
      },
      parts: [
        {kind: 'box', mat: 'seat', size: [1, 0.2, 0.5], at: [0, 0.3, 0]},
        {kind: 'box', mat: 'frame', size: [1, 0.1, 0.5], at: [0, 0.2, 0]},
        {kind: 'box', mat: 'leg', size: [0.05, 0.2, 0.05], at: [0, 0, 0]},
      ],
    };
    assert.deepEqual(checkItem(parts), []);
    const drawn = materialsOf(makeObject(itemOf({model: 'parts', w: 1, d: 0.5, h: 0.5, parts})));
    const sheens = drawn.filter(physical).map(material => material.sheen);
    // the seat by its name a fabric (sheen), the frame oak by its key; the leg's unknown surface draws plain
    assert.ok(sheens.some(sheen => sheen > 0));
    assert.ok(drawn.filter(physical).some(material => material.clearcoat === SURFACES.oak.clearcoat));
    assert.ok(drawn.some(material => !physical(material)));
  });
});

test('a part material whose tex is not a key is refused; one the editor does not know draws plain', () => {
  const parts = {
    w: 1,
    d: 1,
    h: 1,
    materials: {a: {color: '#ffffff', tex: 7}},
    parts: [{kind: 'box', mat: 'a', size: [1, 1, 1], at: [0, 0, 0]}],
  };
  assert.deepEqual(checkItem(parts), ['materials.a: tex must be a material key']);
});
