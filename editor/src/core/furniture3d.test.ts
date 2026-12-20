// Colors in the generated models: every visible catalog model has a color to choose and draws a custom #rrggbb; a rug's border takes
// color2, and a rug's pattern draws both colours.
import test from 'node:test';
import assert from 'node:assert/strict';
import type * as THREE from 'three';
import {Box3, Raycaster, Vector3} from 'three';
import {CATALOG, byId, hexOf} from './catalog.ts';
import {surfaceMaterial} from './materials.ts';
import {makeObject} from './furniture3d.ts';
import type {Item3d} from './furniture3d.ts';
import {RUG_PATTERNS} from './rug-pattern-spec.ts';

const isMesh = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true;
// a test item: only its look, not an item placed on a plan
const itemOf = (look: Partial<Item3d>): Item3d => look as Item3d;
const colorsIn = (g: THREE.Object3D): Set<number> => {
  const s = new Set<number>();
  g.traverse(o => {
    // Skip shader overlays such as water ripples when collecting model colours.
    if (isMesh(o))
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[])
        if (m.color) s.add(m.color.getHex());
  });
  return s;
};
const models = CATALOG.filter(c => !c.hidden && c.kind === 'gen');

test('every visible model has a color to choose', () => {
  assert.deepEqual(
    models.filter(c => !c.color).map(c => c.id),
    [],
  );
});
test('a custom color: every visible model in every variant builds and draws it', () => {
  const bad: string[] = [];
  for (const c of models)
    for (const v of c.vars?.map(x => x[0]) || [undefined]) {
      let g;
      try {
        g = makeObject(itemOf({model: c.id, w: c.w, d: c.d, h: c.h, color: '#3a7bd5', v}));
      } catch (e) {
        // what a generator throws is an Error
        bad.push(`${c.id} ${v ?? ''}: ${(e as Error).message}`);
        continue;
      }
      // makeObject draws a model whose generator fails as a plain box (in its colour): that is a failure here
      if (g.userData.plainBox) bad.push(`${c.id} ${v ?? ''}: drawn as a plain box`);
      else if (!colorsIn(g).has(0x3a7bd5)) bad.push(`${c.id} ${v ?? ''}: the color is not drawn`);
    }
  assert.deepEqual(bad, []);
});
test('a rug: the field in color, the border in color2; without color2 — a darker shade of the field', () => {
  const rug = {model: 'rug', w: 2, d: 1.4, h: 0.012, color: '#b8b1a5'};
  for (const v of ['rect', 'round', 'oval']) {
    const auto = colorsIn(makeObject(itemOf({...rug, v})));
    const two = colorsIn(makeObject(itemOf({...rug, v, color2: '#978e80'})));
    assert.ok(auto.has(0xb8b1a5) && !auto.has(0x978e80), v);
    assert.ok(two.has(0xb8b1a5) && two.has(0x978e80), v);
  }
});
test("a bed's bedding in color2, the owner's (a pink cover); without it a muted tone off the bed's own", () => {
  const bed = {model: 'bed', w: 1.6, d: 2.15, h: 1.05, color: '#d9b27a'};
  const plain = colorsIn(makeObject(itemOf(bed)));
  const pink = colorsIn(makeObject(itemOf({...bed, color2: '#b5576a'})));
  assert.ok(!plain.has(0xb5576a));
  assert.ok(pink.has(0xb5576a));
});
// The pictures on the rugs' patterned tops: their textures, by the materials that carry one.
const texturesIn = (g: THREE.Object3D): THREE.DataTexture[] => {
  const found: THREE.DataTexture[] = [];
  g.traverse(o => {
    // Skip shader overlays such as water ripples when collecting model colours.
    if (isMesh(o))
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[])
        if (m.map) found.push(m.map as THREE.DataTexture);
  });
  return found;
};
// The colours a picture holds (0xrrggbb).
const pixelColours = (texture: THREE.DataTexture): Set<number> => {
  const pixels = texture.image.data as Uint8Array;
  const colours = new Set<number>();
  for (let i = 0; i < pixels.length; i += 4)
    colours.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
  return colours;
};
// Whether a picture holds a colour, each channel within this much of it.
const holdsNear = (colours: Set<number>, target: number, within: number): boolean =>
  [...colours].some(colour =>
    [16, 8, 0].every(shift => Math.abs(((colour >> shift) & 255) - ((target >> shift) & 255)) <= within),
  );
// A plaid mixes its bands in partly: where they cross is near the second colour, not the colour itself.
const PLAID_CROSSING_WITHIN = 40;
test('a rug with a pattern: its body in the field colour, its top a picture of both colours, in every shape', () => {
  const rug = {model: 'rug', w: 2, d: 1.4, h: 0.012, color: '#b8b1a5', color2: '#3a4a6b'};
  for (const pat of RUG_PATTERNS)
    for (const v of ['rect', 'round', 'oval']) {
      const drawn = makeObject(itemOf({...rug, v, pat}));
      const textures = texturesIn(drawn);
      assert.equal(textures.length, 1, `${pat} ${v}`);
      assert.ok(colorsIn(drawn).has(0xb8b1a5), `${pat} ${v}: the body`);
      const colours = pixelColours(textures[0]);
      const within = pat === 'plaid' ? PLAID_CROSSING_WITHIN : 0;
      assert.ok(colours.has(0xb8b1a5) && holdsNear(colours, 0x3a4a6b, within), `${pat} ${v}: both colours`);
    }
});
test("a rug's pattern without color2 uses the border's darker shade; one the rug does not have draws its own look", () => {
  const rug = {model: 'rug', w: 2, d: 1.4, h: 0.012, color: '#b8b1a5', v: 'rect'};
  const plain = colorsIn(makeObject(itemOf(rug)));
  const shadeOnly = [...plain].filter(colour => colour !== 0xb8b1a5);
  const tiles = texturesIn(makeObject(itemOf({...rug, pat: 'tiles'})));
  assert.ok(
    shadeOnly.some(colour => pixelColours(tiles[0]).has(colour)),
    'the darker shade is in the tiles',
  );
  const unknown = makeObject(itemOf({...rug, pat: 'paisley'}));
  assert.deepEqual(texturesIn(unknown), []);
  assert.deepEqual(colorsIn(unknown), plain);
});
test("a rug's own pattern draws instead of its named one; one with nothing drawable draws the named one", () => {
  const rug = {
    model: 'rug',
    w: 2,
    d: 1.4,
    h: 0.012,
    color: '#b8b1a5',
    color2: '#3a4a6b',
    v: 'round',
    pat: 'tiles',
  };
  const own = {colors: ['#c03030'], layers: [{shape: 'frame' as const, color: 2, inset: 0.05, width: 0.08}]};
  const drawnOwn = pixelColours(texturesIn(makeObject(itemOf({...rug, patSpec: own})))[0]);
  assert.ok(drawnOwn.has(0xc03030), 'its own colour');
  assert.ok(!drawnOwn.has(0x3a4a6b), 'no tiles of the second colour');
  const odd = {layers: [{shape: 'paisley'}]} as unknown as typeof own;
  const tiles = texturesIn(makeObject(itemOf(rug)))[0].image.data;
  assert.deepEqual(texturesIn(makeObject(itemOf({...rug, patSpec: odd})))[0].image.data, tiles);
});
test('a worktop key from a file: an unknown one, even one every object has, is gray stone', () => {
  const base = {model: 'kitchenBase', w: 0.6, d: 0.6, h: 0.9};
  const stone = colorsIn(makeObject(itemOf(base)));
  assert.deepEqual(colorsIn(makeObject(itemOf({...base, top: 'toString'}))), stone);
  assert.deepEqual(colorsIn(makeObject(itemOf({...base, top: 'nope'}))), stone);
});
test('a worktop in a custom colour: every model with a worktop draws it', () => {
  for (const entry of CATALOG.filter(model => model.tops && !model.hidden)) {
    const unit = {model: entry.id, w: entry.w, d: entry.d, h: entry.h, top: '#3a7bd5'};
    assert.ok(colorsIn(makeObject(itemOf(unit))).has(0x3a7bd5), entry.id);
  }
});
const verticesIn = (g: THREE.Object3D): number => {
  let count = 0;
  g.traverse(o => {
    if (isMesh(o)) count += o.geometry.attributes.position.count;
  });
  return count;
};
test("a kitchen's fronts: every unit with fronts draws each style, fluted and panelled with brass; one unknown draws plain", () => {
  const BRASS = 0xc39a5c;
  for (const entry of CATALOG.filter(model => model.fronts === 'kitchen' && !model.hidden))
    for (const v of entry.vars?.map(x => x[0]) || [undefined]) {
      const unit = {model: entry.id, w: entry.w, d: entry.d, h: entry.h, v};
      const name = `${entry.id} ${v ?? ''}`;
      const plain = makeObject(itemOf(unit));
      assert.ok(!colorsIn(plain).has(BRASS), name);
      for (const fronts of ['fluted', 'panel'])
        assert.ok(colorsIn(makeObject(itemOf({...unit, fronts}))).has(BRASS), `${name} ${fronts}`);
      assert.notEqual(
        verticesIn(makeObject(itemOf({...unit, fronts: 'push'}))),
        verticesIn(plain),
        `${name} push`,
      );
      const unknown = makeObject(itemOf({...unit, fronts: 'shaker'}));
      assert.equal(verticesIn(unknown), verticesIn(plain), `${name} unknown`);
      assert.deepEqual(colorsIn(unknown), colorsIn(plain), `${name} unknown`);
    }
});
test("a built-in wardrobe's fronts: sliding and hinged draw each style, each unlike the plain doors; one unknown draws plain", () => {
  const entry = byId('wardrobeRun');
  assert.ok(entry?.fronts === 'wardrobe');
  for (const v of ['sliding', 'hinged']) {
    const wardrobe = {model: 'wardrobeRun', w: 2.4, d: 0.6, h: 2.5, v};
    const plain = makeObject(itemOf(wardrobe));
    for (const fronts of ['mirror', 'fluted', 'panel', 'push'])
      assert.notEqual(
        verticesIn(makeObject(itemOf({...wardrobe, fronts}))),
        verticesIn(plain),
        `${v} ${fronts}`,
      );
    const unknown = makeObject(itemOf({...wardrobe, fronts: 'shaker'}));
    assert.equal(verticesIn(unknown), verticesIn(plain), `${v} unknown`);
  }
});
test("a bathroom's cabinets: every one with fronts draws each style, unlike the plain one, the panelled in brass; one unknown draws plain", () => {
  const BRASS = 0xc39a5c;
  const cabinets = CATALOG.filter(model => model.fronts === 'bathroom' && !model.hidden);
  assert.deepEqual(cabinets.map(entry => entry.id).sort(), ['bathTall', 'vanity']);
  for (const entry of cabinets)
    for (const v of entry.vars?.map(x => x[0]) || [undefined]) {
      const cabinet = {model: entry.id, w: entry.w, d: entry.d, h: entry.h, v};
      const name = `${entry.id} ${v ?? ''}`;
      const plain = makeObject(itemOf(cabinet));
      assert.ok(!colorsIn(plain).has(BRASS), name);
      assert.ok(colorsIn(makeObject(itemOf({...cabinet, fronts: 'panel'}))).has(BRASS), `${name} panel`);
      for (const fronts of ['fluted', 'panel', 'push'])
        assert.notEqual(
          verticesIn(makeObject(itemOf({...cabinet, fronts}))),
          verticesIn(plain),
          `${name} ${fronts}`,
        );
      const unknown = makeObject(itemOf({...cabinet, fronts: 'shaker'}));
      assert.equal(verticesIn(unknown), verticesIn(plain), `${name} unknown`);
      assert.deepEqual(colorsIn(unknown), colorsIn(plain), `${name} unknown`);
    }
});
// The height where a ray straight down at (x, z) first meets the model: what is seen of it from above there.
const seenFromAbove = (g: THREE.Object3D, x: number, z: number): number | null => {
  g.updateMatrixWorld(true);
  const down = new Raycaster(new Vector3(x, 3, z), new Vector3(0, -1, 0));
  const hits = down.intersectObject(g, true);
  return hits.length ? hits[0].point.y : null;
};
test("a bath's and a basin's bowl is open from above and faces up: a ray down into it lands on its floor", () => {
  // [the item, a point over its bowl's floor clear of the drain, the floor's height]
  const bowls: [Partial<Item3d>, number, number, number][] = [
    [{model: 'bath', w: 1.7, d: 0.75, h: 0.58}, -0.1, 0.03, 0.1],
    [{model: 'bathFree', v: 'rect', w: 1.7, d: 0.8, h: 0.6}, 0.12, 0.03, 0.13],
    [{model: 'bathFree', v: 'roll', w: 1.7, d: 0.8, h: 0.65}, 0.07, 0.03, 0.17],
    [{model: 'vanity', w: 0.8, d: 0.5, h: 0.85}, 0, -0.04, 0.71],
    [{model: 'vanity', w: 1, d: 0.48, h: 0.85, fronts: 'push'}, 0.1, 0.02, 0.74],
    [{model: 'vanity', w: 1.2, d: 0.55, h: 0.85, fronts: 'panel'}, -0.27, 0.045, 0.66],
  ];
  for (const [look, x, z, floor] of bowls) {
    const seen = seenFromAbove(makeObject(itemOf({color: 'white', ...look})), x, z);
    assert.ok(
      seen !== null && Math.abs(seen - floor) < 0.01,
      `${look.model} ${look.v ?? look.fronts ?? ''}: ${seen}`,
    );
  }
});
test('a clawfoot bath: painted outside in its colour, white enamel inside, brass feet and taps', () => {
  const colours = colorsIn(
    makeObject(itemOf({model: 'bathFree', v: 'roll', w: 1.7, d: 0.8, h: 0.65, color: '#3d5a4a'})),
  );
  for (const colour of [0x3d5a4a, 0xf6f5f0, 0xc39a5c]) assert.ok(colours.has(colour), colour.toString(16));
});
test('a shelving unit in each style draws a frame of its own, the same every time, within its size', () => {
  const entry = byId('shelf')!; // the catalog has it
  const styles = ['ladder', 'cubes', 'library', 'industrial'];
  const counts = styles.map(v => {
    const extra = entry.vars?.find(variant => variant[0] === v)?.[2];
    assert.ok(extra && typeof extra === 'object', v);
    const unit = itemOf({model: 'shelf', w: extra.w, d: extra.d, h: extra.h, color: 'oak', v});
    const drawn = makeObject(unit);
    assert.equal(verticesIn(makeObject(unit)), verticesIn(drawn), `${v}: the same every time`);
    // a cornice, a ledge or a plank may stand out a few centimetres over the sides, as a case's top does
    const box = new Box3().setFromObject(drawn);
    const over = 0.04;
    assert.ok(box.max.x - box.min.x <= extra.w! + 2 * over, `${v} width`);
    assert.ok(box.max.z - box.min.z <= extra.d! + over, `${v} depth`);
    assert.ok(box.max.y <= extra.h! + 0.001 && box.min.y >= -0.005, `${v} height`);
    return verticesIn(drawn);
  });
  assert.equal(new Set(counts).size, styles.length);
});
test("a sofa bed in a style: folded that style's sofa, unfolded a bed of its own within its size", () => {
  const styles = [undefined, 'scandi', 'low', 'chesterfield'];
  const sofaBed = (v: string, style: string | undefined): Item3d =>
    itemOf({model: 'sofaBed', w: 2, d: v === 'night' ? 2.05 : 1, h: 0.85, color: 'sand', v, style});
  for (const style of styles.slice(1)) {
    const sofa = itemOf({model: 'loungeSofa', w: 2, d: 1, h: 0.85, color: 'sand', v: style});
    assert.equal(
      verticesIn(makeObject(sofaBed('day', style))),
      verticesIn(makeObject(sofa)),
      `${style} folded`,
    );
  }
  const unfolded = styles.map(style => {
    const drawn = makeObject(sofaBed('night', style));
    const box = new Box3().setFromObject(drawn);
    // the duvet and the throw hang a little over the bed's foot, as a bed's do; a Chesterfield's rolled arms swell out
    assert.ok(box.max.x - box.min.x <= 2 + 0.03, `${style} width`);
    assert.ok(box.max.z - box.min.z <= 2.05 + 0.1, `${style} depth`);
    assert.ok(box.max.y <= 0.85 + 0.001 && box.min.y >= -0.005, `${style} height`);
    return verticesIn(drawn);
  });
  assert.equal(new Set(unfolded).size, styles.length);
  // a style this editor does not know draws the modern one
  for (const v of ['day', 'night'])
    assert.equal(
      verticesIn(makeObject(sofaBed(v, 'rattan'))),
      verticesIn(makeObject(sofaBed(v, undefined))),
      v,
    );
});
test('a sofa and an armchair in each newer look draw within their size, the same every time, each its own', () => {
  const looks: Array<[model: string, variants: string[]]> = [
    ['loungeSofa', ['curved', 'cloud', 'channel']],
    ['loungeChair', ['barrel', 'cloud', 'channel', 'wingback', 'cane']],
  ];
  for (const [model, variants] of looks) {
    const entry = byId(model)!; // the catalog has it
    const counts = variants.map(v => {
      const extra = entry.vars?.find(variant => variant[0] === v)?.[2];
      assert.ok(extra && typeof extra === 'object', `${model} ${v}`);
      const item = itemOf({model, w: extra.w, d: extra.d, h: extra.h, color: 'linen', v});
      const drawn = makeObject(item);
      assert.equal(verticesIn(makeObject(item)), verticesIn(drawn), `${model} ${v}: the same every time`);
      // a pillow leaning on the back or a cushion's piping may swell a centimetre past the frame
      const box = new Box3().setFromObject(drawn);
      assert.ok(box.max.x - box.min.x <= extra.w! + 0.02, `${model} ${v} width ${box.max.x - box.min.x}`);
      assert.ok(box.max.z - box.min.z <= extra.d! + 0.02, `${model} ${v} depth ${box.max.z - box.min.z}`);
      assert.ok(box.max.y <= extra.h! + 0.01 && box.min.y >= -0.001, `${model} ${v} height ${box.max.y}`);
      return verticesIn(drawn);
    });
    assert.equal(new Set(counts).size, variants.length, model);
  }
  // a cloud corner and U sofa: within their footprint, each unlike the low one of that shape
  for (const model of ['sofaCorner', 'sofaU']) {
    const entry = byId(model)!; // the catalog has it
    const item = (v: string): Item3d =>
      itemOf({model, w: entry.w, d: entry.d, h: entry.h, color: 'linen', v});
    const drawn = makeObject(item('cloud'));
    const box = new Box3().setFromObject(drawn);
    assert.ok(box.max.x - box.min.x <= entry.w + 0.02, `${model} width`);
    assert.ok(box.max.z - box.min.z <= entry.d + 0.02, `${model} depth`);
    assert.notEqual(verticesIn(drawn), verticesIn(makeObject(item('low'))), model);
  }
});
test('a bed in each newer style draws within its size, the same every time, each its own', () => {
  const entry = byId('bed')!; // the catalog has it
  const styles = ['platform', 'arched', 'cane', 'canopy'];
  const counts = styles.map(v => {
    const extra = entry.vars?.find(variant => variant[0] === v)?.[2];
    assert.ok(extra && typeof extra === 'object', v);
    const bed = itemOf({model: 'bed', w: extra.w, d: extra.d, h: extra.h, color: 'oak', v});
    const drawn = makeObject(bed);
    assert.equal(verticesIn(makeObject(bed)), verticesIn(drawn), `${v}: the same every time`);
    // the duvet hangs a little over the mattress's sides and foot, as on every bed
    const box = new Box3().setFromObject(drawn);
    assert.ok(box.max.x - box.min.x <= extra.w! + 0.1, `${v} width ${box.max.x - box.min.x}`);
    assert.ok(box.max.z - box.min.z <= extra.d! + 0.06, `${v} depth ${box.max.z - box.min.z}`);
    assert.ok(box.max.y <= extra.h! + 0.01 && box.min.y >= -0.001, `${v} height ${box.max.y}`);
    return verticesIn(drawn);
  });
  assert.equal(new Set(counts).size, styles.length);
});
test('the newer styles (chairs, tables, poufs, hall pieces, dressing tables, chaises, garden pieces) draw within their size, the same every time, each its own', () => {
  const looks: Array<[string, string, string]> = [
    ['chairCushion', 'yback', 'oak'],
    ['chairCushion', 'cantilever', 'black'],
    ['chairCushion', 'bentwood', 'walnut'],
    ['tableCoffee', 'nesting', 'walnut'],
    ['tableCoffee', 'pebble', 'oak'],
    ['barStool', 'bucket', 'black'],
    ['barStool', 'cane', 'oak'],
    ['barStool', 'wood', 'oak'],
    ['tableRound', 'tulip', 'oak'],
    ['tableRound', 'tripod', 'oak'],
    ['diningTable', 'live', 'walnut'],
    ['diningTable', 'racetrack', 'oak'],
    ['sideTable', 'drum', 'oak'],
    ['sideTable', 'pedestal', 'walnut'],
    ['sideTable', 'tray', 'walnut'],
    ['ottoman', 'round', 'sand'],
    ['ottoman', 'knit', 'linen'],
    ['ottoman', 'tufted', '#6b3a22'],
    ['console', 'arch', 'oak'],
    ['console', 'marble', 'walnut'],
    ['console', 'steel', 'oak'],
    ['bench', 'wood', 'oak'],
    ['bench', 'slatted', 'oak'],
    ['bench', 'storage', 'white'],
    ['bench', 'cane', 'oak'],
    ['dressingTable', 'modern', 'white'],
    ['dressingTable', 'hollywood', 'white'],
    ['dressingTable', 'fluted', 'oak'],
    ['shoeCabinet', 'legs', 'oak'],
    ['shoeCabinet', 'cane', 'oak'],
    ['chaise', 'channel', 'sand'],
    ['chaise', 'wave', 'linen'],
    ['chaise', 'chesterfield', '#6b3a22'],
    ['patioChair', 'slatted', 'graphite'],
    ['patioChair', 'rope', 'graphite'],
    ['patioChair', 'rattan', 'oak'],
    ['patioChair', 'bistro', 'sage'],
    ['patioChair', 'teak', 'oak'],
    ['patioTable', 'rect', 'graphite'],
    ['patioTable', 'round', 'white'],
    ['patioTable', 'teak', 'oak'],
    ['patioTable', 'stone', 'black'],
    ['patioTable', 'bistro', 'sage'],
    ['patioSofa', 'frame', 'graphite'],
    ['patioSofa', 'rattan', 'oak'],
    ['patioSofa', 'rope', 'white'],
    ['patioSofa', 'teak', 'oak'],
    ['patioLoungeChair', 'frame', 'graphite'],
    ['patioLoungeChair', 'rattan', 'graphite'],
    ['patioLoungeChair', 'rope', 'graphite'],
    ['patioLoungeChair', 'teak', 'white'],
    ['patioCoffee', 'rattan', 'oak'],
    ['sunLounger', 'slatted', 'oak'],
    ['sunLounger', 'sling', 'white'],
    ['sunLounger', 'rattan', 'graphite'],
    ['sunLounger', 'cushioned', 'graphite'],
    ['parasol', 'market', 'sand'],
    ['parasol', 'cantilever', 'graphite'],
  ];
  const counts = looks.map(([model, v, color]) => {
    const entry = byId(model)!;
    const extra = entry.vars?.find(variant => variant[0] === v)?.[2] ?? {w: entry.w, d: entry.d, h: entry.h};
    assert.ok(typeof extra === 'object', v);
    const item = itemOf({model, w: extra.w, d: extra.d, h: extra.h, color, v});
    const drawn = makeObject(item);
    assert.equal(verticesIn(makeObject(item)), verticesIn(drawn), `${v}: the same every time`);
    const box = new Box3().setFromObject(drawn);
    assert.ok(box.max.x - box.min.x <= extra.w! + 0.01, `${v} width ${box.max.x - box.min.x}`);
    assert.ok(box.max.z - box.min.z <= extra.d! + 0.01, `${v} depth ${box.max.z - box.min.z}`);
    assert.ok(
      box.max.y <= extra.h! + 0.01 && box.min.y >= -0.002,
      `${v} height ${box.min.y} to ${box.max.y}`,
    );
    return verticesIn(drawn);
  });
  assert.equal(new Set(counts).size, looks.length);
});
test('a pouf with no style is the upholstered block', () => {
  const pouf = (v: string | undefined): Item3d =>
    itemOf({model: 'ottoman', w: 0.6, d: 0.6, h: 0.42, color: 'sand', v});
  assert.equal(verticesIn(makeObject(pouf('box'))), verticesIn(makeObject(pouf(undefined))));
});
test('a bar stool with no style is the swivel stool, drawn as it was', () => {
  const stool = (v: string | undefined): Item3d =>
    itemOf({model: 'barStool', w: 0.42, d: 0.42, h: 0.9, color: 'black', v});
  assert.equal(verticesIn(makeObject(stool('swivel'))), verticesIn(makeObject(stool(undefined))));
});
test('a console with no style is the one with a shelf, a bench with none the plain one', () => {
  const console = (v: string | undefined): Item3d =>
    itemOf({model: 'console', w: 1.1, d: 0.35, h: 0.8, color: 'oak', v});
  assert.equal(verticesIn(makeObject(console('shelf'))), verticesIn(makeObject(console(undefined))));
  const bench = (v: string | undefined): Item3d =>
    itemOf({model: 'bench', w: 1.2, d: 0.38, h: 0.45, color: 'oak', v});
  assert.equal(verticesIn(makeObject(bench('wood'))), verticesIn(makeObject(bench(undefined))));
});
test('a dressing table, a shoe cabinet, a chaise longue and a garden piece with no style are drawn in their first look', () => {
  const firstLooks: Array<[model: string, first: string, color: string]> = [
    ['dressingTable', 'modern', 'white'],
    ['shoeCabinet', 'legs', 'oak'],
    ['chaise', 'channel', 'sand'],
    ['patioChair', 'slatted', 'graphite'],
    ['patioTable', 'rect', 'graphite'],
    ['patioSofa', 'frame', 'graphite'],
    ['patioLoungeChair', 'frame', 'graphite'],
    ['patioCoffee', 'slatted', 'graphite'],
    ['sunLounger', 'slatted', 'white'],
    ['parasol', 'market', 'sand'],
  ];
  for (const [model, first, color] of firstLooks) {
    const entry = byId(model)!;
    const item = (v: string | undefined): Item3d =>
      itemOf({model, w: entry.w, d: entry.d, h: entry.h, color, v});
    assert.equal(verticesIn(makeObject(item(first))), verticesIn(makeObject(item(undefined))), model);
  }
  // a shoe cabinet takes the case looks too, each its own
  const shoeCabinet = (v: string): Item3d =>
    itemOf({model: 'shoeCabinet', w: 0.8, d: 0.3, h: 1.1, color: 'oak', v});
  const counts = ['legs', 'cane', 'fluted', 'panel', 'push'].map(v => verticesIn(makeObject(shoeCabinet(v))));
  assert.equal(new Set(counts).size, counts.length);
});
test('a garden coffee table in each look draws within its size, each its own; its slatted, stone and teak looks are the dining tables lower', () => {
  const entry = byId('patioCoffee')!; // the catalog has it
  const looks = ['slatted', 'stone', 'rattan', 'teak'];
  const counts = looks.map(v => {
    const drawn = makeObject(
      itemOf({model: 'patioCoffee', w: entry.w, d: entry.d, h: entry.h, color: 'oak', v}),
    );
    const box = new Box3().setFromObject(drawn);
    assert.ok(box.max.x - box.min.x <= entry.w + 0.01, `${v} width ${box.max.x - box.min.x}`);
    assert.ok(box.max.z - box.min.z <= entry.d + 0.01, `${v} depth ${box.max.z - box.min.z}`);
    assert.ok(box.max.y <= entry.h + 0.001 && box.min.y >= -0.001, `${v} height ${box.max.y}`);
    return verticesIn(drawn);
  });
  assert.equal(new Set(counts).size, looks.length);
  const table = (model: string, v: string): Item3d =>
    itemOf({model, w: 1, d: 0.6, h: 0.4, color: 'black', v});
  assert.equal(
    verticesIn(makeObject(table('patioCoffee', 'stone'))),
    verticesIn(makeObject(table('patioTable', 'stone'))),
  );
});
test('a garden sofa has a seat and a back cushion for each seat and scatter cushions at its ends; an armchair one of each', () => {
  const lounge = (model: string, w: number): number =>
    verticesIn(makeObject(itemOf({model, w, d: 0.86, h: 0.74, color: 'graphite', v: 'frame'})));
  // two seats wide, three seats wide: two more cushions for the third seat; the armchair has no scatter cushions
  assert.ok(lounge('patioSofa', 2) > lounge('patioSofa', 1.4));
  assert.ok(lounge('patioLoungeChair', 0.82) < lounge('patioSofa', 1.4));
});
test('a garden chair or a wooden sun lounger without cushions gets them once a cushion colour is chosen', () => {
  for (const v of ['slatted', 'bistro', 'teak']) {
    const chair = (color2: string | undefined): Item3d =>
      itemOf({model: 'patioChair', w: 0.56, d: 0.58, h: 0.84, color: 'graphite', color2, v});
    assert.ok(verticesIn(makeObject(chair('terracotta'))) > verticesIn(makeObject(chair(undefined))), v);
  }
  const lounger = (color2: string | undefined): Item3d =>
    itemOf({model: 'sunLounger', w: 0.65, d: 1.95, h: 0.85, color: 'oak', color2, v: 'slatted'});
  assert.ok(verticesIn(makeObject(lounger('navy'))) > verticesIn(makeObject(lounger(undefined))));
});
test("a parasol's canopy is seen from above and from below: each of its faces is there turned both ways", () => {
  const parasol = makeObject(itemOf({model: 'parasol', w: 2.7, d: 2.7, h: 2.5, color: 'sand', v: 'market'}));
  const below = new Raycaster(new Vector3(0.6, 0.5, 0.3), new Vector3(0, 1, 0));
  const above = new Raycaster(new Vector3(0.6, 4, 0.3), new Vector3(0, -1, 0));
  for (const ray of [below, above]) {
    const hit = ray.intersectObject(parasol, true)[0];
    assert.ok(hit?.face, 'the canopy is hit');
    // the face hit looks back at the ray: drawn from that side
    assert.ok(hit.face.normal.dot(ray.ray.direction) < 0);
  }
});
test('a desk in each style draws a frame of its own within its size; the office one is the desk as it was', () => {
  const desk = (v: string | undefined): Item3d =>
    itemOf({model: 'desk', w: 1.2, d: 0.6, h: 0.75, color: 'oak', v});
  assert.equal(verticesIn(makeObject(desk('office'))), verticesIn(makeObject(desk(undefined))));
  const styles = ['office', 'writing', 'waterfall', 'bureau', 'steel'];
  const counts = styles.map(v => {
    const drawn = makeObject(desk(v));
    const box = new Box3().setFromObject(drawn);
    assert.ok(box.max.x - box.min.x <= 1.2 + 0.001, `${v} width`);
    assert.ok(box.max.z - box.min.z <= 0.6 + 0.005, `${v} depth`);
    // a leather inlay or a cable slot lies on the top, a millimetre over it
    assert.ok(box.max.y <= 0.75 + 0.002 && box.min.y >= -0.001, `${v} height`);
    return verticesIn(drawn);
  });
  assert.equal(new Set(counts).size, styles.length);
});
test('an office chair in each style draws a chair of its own, the same every time, within its size', () => {
  const entry = byId('chairDesk')!; // the catalog has it
  const counts = (entry.vars ?? []).map(([v, , extra]) => {
    assert.ok(extra && typeof extra === 'object', v);
    const chair = itemOf({model: 'chairDesk', w: extra.w, d: extra.d, h: extra.h, color: 'navy', v});
    const drawn = makeObject(chair);
    assert.equal(verticesIn(makeObject(chair)), verticesIn(drawn), `${v}: the same every time`);
    const box = new Box3().setFromObject(drawn);
    assert.ok(box.max.x - box.min.x <= extra.w! + 0.01, `${v} width ${box.max.x - box.min.x}`);
    assert.ok(box.max.z - box.min.z <= extra.d! + 0.01, `${v} depth ${box.max.z - box.min.z}`);
    assert.ok(box.max.y <= extra.h! + 0.01 && box.min.y >= -0.001, `${v} height ${box.max.y}`);
    return verticesIn(drawn);
  });
  assert.equal(new Set(counts).size, 4);
  // a chair from before the styles (no variant) is the mesh one
  const plain = itemOf({model: 'chairDesk', w: 0.62, d: 0.62, h: 1.05, color: 'navy'});
  assert.equal(verticesIn(makeObject(plain)), verticesIn(makeObject({...plain, v: 'mesh'})));
});
test('a plant of each kind in each pot draws within its size, the same every time, each kind and pot its own', () => {
  const entry = byId('pottedPlant')!; // the catalog has it
  const pots = [undefined, ...(entry.styles ?? []).slice(1).map(([key]) => key)];
  assert.ok(pots.length >= 5);
  const drawings = new Set<number>();
  for (const [v, , extra] of entry.vars ?? []) {
    assert.ok(extra && typeof extra === 'object', v);
    for (const style of pots) {
      const plant = itemOf({
        model: 'pottedPlant',
        w: extra.w,
        d: extra.d,
        h: extra.h,
        color: 'terracotta',
        v,
        style,
      });
      const drawn = makeObject(plant);
      assert.ok(!drawn.userData.plainBox, `${v} ${style}: drawn`);
      assert.equal(verticesIn(makeObject(plant)), verticesIn(drawn), `${v} ${style}: the same every time`);
      const box = new Box3().setFromObject(drawn);
      const label = `${v} ${style ?? 'own pot'}`;
      assert.ok(box.max.x - box.min.x <= extra.w! + 0.03, `${label} width ${box.max.x - box.min.x}`);
      assert.ok(box.max.z - box.min.z <= extra.d! + 0.03, `${label} depth ${box.max.z - box.min.z}`);
      assert.ok(
        box.max.y <= extra.h! + 0.02 && box.min.y >= -0.001,
        `${label} height ${box.min.y} ${box.max.y}`,
      );
      drawings.add(verticesIn(drawn));
    }
  }
  assert.equal(drawings.size, (entry.vars ?? []).length * pots.length);
  // a pot style this editor does not know: the plant's own pot
  const plain = itemOf({model: 'pottedPlant', w: 0.8, d: 0.8, h: 1, color: 'white', v: 'monstera'});
  assert.equal(verticesIn(makeObject({...plain, style: 'tub'})), verticesIn(makeObject(plain)));
});
test("a plant given a surface draws its pot in it and keeps its leaves' and soil's own colours", () => {
  const plant = itemOf({
    model: 'pottedPlant',
    w: 0.8,
    d: 0.8,
    h: 1,
    color: 'white',
    v: 'monstera',
    tex: 'travertine',
  });
  const materials = new Set<THREE.Material>();
  makeObject(plant).traverse(o => {
    if (isMesh(o)) materials.add(o.material as THREE.Material);
  });
  assert.ok(materials.has(surfaceMaterial('travertine', hexOf('white'))), 'the pot in travertine');
  const coloured = [...materials].filter(m => m.vertexColors);
  assert.ok(coloured.length >= 2, 'the leaves and the soil');
  for (const m of coloured) assert.equal((m as THREE.MeshStandardMaterial).color.getHex(), 0xffffff);
});
test('a built-in wardrobe can reach the ceiling of a 2.7 m room', () => {
  // the catalog has it
  const wardrobe = byId('wardrobeRun')!; // the catalog has it
  assert.ok(wardrobe.max[2] >= 2.7);
});
// Curtains and blinds move in place as their motor runs (D-122): the same meshes, set to any position, not only whole percents, and
// set in place they look as built at that position.
test('curtains and blinds: set in place to any position, the same as built there', async () => {
  const THREE = await import('three');
  // every mesh's box, where it is drawn
  const extent = (g: THREE.Object3D): number[] => {
    g.updateMatrixWorld(true);
    const out: number[] = [];
    g.traverse(o => {
      if (!isMesh(o)) return;
      const box = new THREE.Box3().setFromObject(o, true);
      out.push(...[...box.min.toArray(), ...box.max.toArray()].map(x => Math.round(x * 1e5) / 1e5));
    });
    return out;
  };
  const meshes = (g: THREE.Object3D): string[] => {
    const ids: string[] = [];
    g.traverse(o => isMesh(o) && ids.push(o.uuid));
    return ids;
  };
  const covers: Array<Partial<Item3d>> = [
    ...['roller', 'venetian', 'daynight'].map(v => ({
      model: 'blind',
      w: 1.2,
      d: 0.1,
      h: 1.6,
      color: 'white',
      v,
    })),
    {model: 'curtains', w: 2, d: 0.2, h: 2.6, color: 'linen'},
  ];
  for (const cover of covers) {
    const name = `${cover.model} ${cover.v ?? ''}`;
    const g = makeObject(itemOf({...cover, open: 0}));
    const setOpen = g.userData.setOpen as (open?: number) => void;
    assert.equal(typeof setOpen, 'function', name);
    const before = meshes(g);
    setOpen(0.5);
    const half = extent(g);
    setOpen(0.503);
    assert.notDeepEqual(extent(g), half, `${name}: moves by less than a percent`);
    assert.deepEqual(meshes(g), before, `${name}: built again`);
    for (const open of [0, 0.37, 1]) {
      setOpen(open);
      assert.deepEqual(extent(g), extent(makeObject(itemOf({...cover, open}))), `${name} at ${open}`);
    }
  }
});
