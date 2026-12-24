import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {drawByProgram} from './program-order.ts';

interface Drawn {
  id: number;
  material: THREE.Material;
  groupOrder: number;
  renderOrder: number;
  z: number;
}
type Sort = (a: Drawn, b: Drawn) => number;

/** A scene of one mesh a material, each material with the shader numbered in `programs`. */
function sortOf(materials: THREE.Material[], programs: (number | undefined)[]): Sort {
  const scene = new THREE.Scene();
  for (const material of materials) scene.add(new THREE.Mesh(undefined, material));
  let sort: Sort | undefined;
  const renderer = {
    setOpaqueSort: (own: Sort) => (sort = own),
    properties: {
      get: (material: THREE.Material) => {
        const id = programs[materials.indexOf(material)];
        return id === undefined ? {} : {currentProgram: {id}};
      },
    },
  } as unknown as THREE.WebGLRenderer;
  drawByProgram(renderer, scene)();
  assert.ok(sort);
  return sort;
}

const materialsOf = (count: number): THREE.Material[] =>
  Array.from({length: count}, () => new THREE.MeshStandardMaterial());

test('things of one shader are drawn together, and of one material within it the nearest first', () => {
  const [oak, steel, linen] = materialsOf(3);
  const sort = sortOf([oak, steel, linen], [7, 3, 7]);
  const list: Drawn[] = [
    {id: 1, material: oak, groupOrder: 0, renderOrder: 0, z: 0.5},
    {id: 2, material: steel, groupOrder: 0, renderOrder: 0, z: 0.1},
    {id: 3, material: linen, groupOrder: 0, renderOrder: 0, z: 0.2},
    {id: 4, material: steel, groupOrder: 0, renderOrder: 0, z: 0.9},
    {id: 5, material: oak, groupOrder: 0, renderOrder: 0, z: 0.3},
  ];
  assert.deepEqual(
    list.sort(sort).map(({id}) => id),
    [2, 4, 5, 1, 3],
  );
});

test('an order asked for by hand comes before the shaders', () => {
  const [oak, steel] = materialsOf(2);
  const sort = sortOf([oak, steel], [1, 2]);
  const list: Drawn[] = [
    {id: 1, material: oak, groupOrder: 0, renderOrder: 5, z: 0},
    {id: 2, material: steel, groupOrder: 0, renderOrder: 0, z: 0},
    {id: 3, material: oak, groupOrder: -1, renderOrder: 9, z: 0},
  ];
  assert.deepEqual(
    list.sort(sort).map(({id}) => id),
    [3, 2, 1],
  );
});

test('a material not drawn yet has a place too', () => {
  const [known, fresh] = materialsOf(2);
  const sort = sortOf([known, fresh], [4, undefined]);
  const thing = (material: THREE.Material): Drawn => ({id: 1, material, groupOrder: 0, renderOrder: 0, z: 0});
  assert.ok(sort(thing(fresh), thing(known)) < 0);
  assert.ok(sort(thing(known), thing(fresh)) > 0);
});
