// Copy of 3d_floor/apartment/smart-home/web/src/room-light-mask.js (commit 2aaa6d3, 2026-11-03). Card lighting; edits go here, 3d_floor is not touched.
import {ShaderChunk} from 'three';
import type {
  Light,
  Material,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Scene,
  WebGLProgramParametersWithUniforms,
} from 'three';
import {
  INSIDE_AMBIENT_GLSL,
  INSIDE_GLOW_GLSL,
  INSIDE_PARS_GLSL,
  INSIDE_SHADE_GLSL,
  INSIDE_SHEER_GLSL,
  INSIDE_SHEER_LIGHT_GLSL,
  INSIDE_SPOT_GLSL,
  INSIDE_WHITE_GLSL,
  insideMaps,
  insideReflections,
} from '../inside-glsl.ts';
import {MIRROR_GLSL, MIRROR_PARS_GLSL} from '../mirrors.ts';
import type {IUniform} from 'three';
import type {Outline} from '../types.ts';
import type {AoUniforms} from '../surfaces.ts';
import {CLIMATE_GLSL} from '../room-tint.ts';

/**
 * A room and its lamps' lights: they light only inside its outline, or, with no wall to the next rooms (open-plan.ts), inside the
 * outline of the whole open space: its rings, the ones round what stands in its middle among them.
 */
export interface RoomLights {
  room: {polygon: Outline; space?: Outline[]};
  lights: Light[];
}
/**
 * A lamp's lights on a wall outside: they light only what is on the outer side of it. `side` is [x, z, from]: the points of the scene
 * with x·point.x + z·point.z ≥ from. Read from uniforms, so another such lamp, or one moved, needs no other shaders.
 */
export interface OutsideLights {
  side: [number, number, number];
  lights: Light[];
}
const ringsOf = ({room}: RoomLights): Outline[] => room.space ?? [room.polygon];

/** The light of the home seen at eye level (bounce-light.ts), in the same materials. */
export interface InsideLight {
  uniforms: Record<string, IUniform>;
  /** Which shadow map is a light's; −1: it has none. */
  layerOf: (light: Light) => number;
}

// The mask fades over this much (m) outside the room's outline: a precision seam at the wall surface is avoided.
const MASK_FEATHER = 0.025;

const number = (n: number): string => Number(n).toFixed(6);

// Outside the room's box widened by the feather the mask is 0, exactly as the edges would give: a fragment in another room (most
// of them, for each room) returns at once instead of measuring every edge (D-115). None for an outline without an area.
function outsideBoxTest(rings: Outline[]): string {
  if (rings.some(ring => ring.length < 3)) return '';
  const xs = rings.flat().map(([x]) => x);
  const ys = rings.flat().map(([, y]) => -y);
  const boxMin = `vec2(${number(Math.min(...xs) - MASK_FEATHER)},${number(Math.min(...ys) - MASK_FEATHER)})`;
  const boxMax = `vec2(${number(Math.max(...xs) + MASK_FEATHER)},${number(Math.max(...ys) + MASK_FEATHER)})`;
  return `if (any(lessThan(p,${boxMin})) || any(greaterThan(p,${boxMax}))) return 0.0;`;
}

// The lamps' and windows' lights as real loops, not one copy per light. three.js writes the body of each light loop out once per
// light (#pragma unroll_loop_start), and the GPU compiler inlines the whole shading into every copy: with a home's 40 lights
// (a lamp's spares and the windows' daylight among them, most of them dark) every lit shader carried 40 full shadings. On
// Windows, where Chrome compiles shaders through Direct3D, such shaders take long to compile and a lot of memory. A loop keeps
// one copy, and a dark light skips its shading (the guards below) as before. What the lights give does not change.
const UNROLL_START = '#pragma unroll_loop_start';
const UNROLL_END = '#pragma unroll_loop_end';
const LOOPED_LIGHTS = [
  'pointLight = pointLights[ i ];',
  'spotLight = spotLights[ i ];',
  'rectAreaLight = rectAreaLights[ i ];',
];

// A loop body's preprocessor blocks that only an unrolled copy can compile: they name the copy's index (a light's shadow map,
// a spot light's picture). They are left out: looped shaders are only used where no point light has a shadow and no spot light a
// picture, and the spot lights' shadows are read before the loops (SPOT_SHADES).
const UNROLLED_ONLY = /UNROLLED_LOOP_INDEX|SPOT_LIGHT_MAP_INDEX/;

function withoutUnrolledOnlyBlocks(body: string): string | null {
  const kept: string[] = [];
  let skippedDepth = 0;
  for (const line of body.split('\n')) {
    const directive = line.trim();
    const opens = /^#if/.test(directive);
    const closes = directive.startsWith('#endif');
    if (skippedDepth > 0) {
      if (opens) skippedDepth += 1;
      if (closes) skippedDepth -= 1;
      continue;
    }
    if (opens && UNROLLED_ONLY.test(directive)) {
      skippedDepth = 1;
      continue;
    }
    if (directive.startsWith('#undef SPOT_LIGHT_MAP_INDEX')) continue;
    kept.push(line);
  }
  const looped = kept.join('\n');
  if (UNROLLED_ONLY.test(looped)) return null;
  return looped;
}

// A shadow map cannot be read by a loop's index, so the shadows of the few spot lights that have one (floodlights outside) are read
// first, a copy for each, and the loop takes what they gave. Before, one such lamp put every shader of the home back to a copy of
// the shading per light: 18 seconds to compile them all on a fast computer.
const DIRECT_LIGHT = 'IncidentLight directLight;';
const SPOT_SHADES = `
    #if defined( USE_SHADOWMAP ) && defined( RE_Direct ) && NUM_SPOT_LIGHT_SHADOWS > 0
      float confinedSpotShades[NUM_SPOT_LIGHT_SHADOWS];
      SpotLightShadow confinedShadow;
      #pragma unroll_loop_start
      for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
        getSpotLightInfo( spotLights[ i ], geometryPosition, directLight );
        confinedShadow = spotLightShadows[ i ];
        confinedSpotShades[ i ] = ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], confinedShadow.shadowMapSize, confinedShadow.shadowIntensity, confinedShadow.shadowBias, confinedShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
      }
      #pragma unroll_loop_end
    #endif
`;
const SPOT_LIGHT_READ = 'getSpotLightInfo( spotLight, geometryPosition, directLight );';
const SPOT_SHADED = `${SPOT_LIGHT_READ}
      #if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
        if ( i < NUM_SPOT_LIGHT_SHADOWS ) directLight.color *= confinedSpotShades[ i ];
      #endif
`;

/** The light chunk with the point, spot and area light loops kept as loops; null when three.js's chunk is not as expected. */
function withLoopedLights(chunk: string): string | null {
  if (!chunk.includes(DIRECT_LIGHT) || !chunk.includes(SPOT_LIGHT_READ)) return null;
  let looped = chunk
    .replace(SPOT_LIGHT_READ, SPOT_SHADED)
    .replace(DIRECT_LIGHT, `${DIRECT_LIGHT}${SPOT_SHADES}`);
  for (const marker of LOOPED_LIGHTS) {
    const markerAt = looped.indexOf(marker);
    if (markerAt < 0) return null;
    const startAt = looped.lastIndexOf(UNROLL_START, markerAt);
    const endAt = looped.indexOf(UNROLL_END, markerAt);
    if (startAt < 0 || endAt < 0) return null;
    const body = withoutUnrolledOnlyBlocks(looped.slice(startAt + UNROLL_START.length, endAt));
    if (body === null) return null;
    looped = looped.slice(0, startAt) + body + looped.slice(endAt + UNROLL_END.length);
  }
  return looped;
}

// The area light's shading reads its two lookup tables with an explicit level: inside a loop a plain read needs screen-space
// derivatives, which Direct3D's compiler does not allow there (it would unroll the loop again or fail). The tables have no
// smaller levels and are read magnified, so level 0 reads exactly what the plain read did.
const AREA_LIGHT_PARS = ShaderChunk.lights_physical_pars_fragment.replace(
  /texture2D\( (ltc_[12]), (\w+) \)/g,
  'textureLod( $1, $2, 0.0 )',
);

const INSIDE_REFLECTIONS = insideReflections(ShaderChunk.envmap_physical_pars_fragment);
const INSIDE_MAPS = insideMaps(ShaderChunk.lights_fragment_maps);

/** Whether a program can have looped lights: no point light with a shadow, no spot light with a picture (the house's never have). */
function canLoopLights(parameters: WebGLProgramParametersWithUniforms): boolean {
  return parameters.numPointLightShadows === 0 && parameters.numSpotLightMaps === 0;
}

const isMesh = (object: Object3D): object is Mesh => (object as Mesh).isMesh === true;
const isLight = (object: Object3D): object is Light => (object as Light).isLight === true;
const isStandard = (material: Material): material is MeshStandardMaterial =>
  (material as MeshStandardMaterial).isMeshStandardMaterial === true;

/** A material's own compile hooks, before any mask wrapped them. */
interface OwnHooks {
  onBeforeCompile: Material['onBeforeCompile'];
  customProgramCacheKey: Material['customProgramCacheKey'];
}

// Kept the first time a mask covers a material: a new mask wraps these, not the previous mask.
const ownHooks = new WeakMap<Material, OwnHooks>();

// Each mask's shader text has a number, the same for the same text: it stands for the text in the materials' keys. three.js puts
// a key together and looks it up each time it draws a curtain or another see-through thing with two sides, and the text is long.
const NO_MASK = -1;
const maskNumbers = new Map<string, number>();
function numberOfMask(shaderText: string): number {
  const number = maskNumbers.get(shaderText) ?? maskNumbers.size;
  maskNumbers.set(shaderText, number);
  return number;
}

// A furniture finish can already be on a lit floor when a new style reuses
// it for a curtain or textured cushion. Copy only the underlying surface.
export function copySurfaceHooks(source: Material, target: Material): void {
  const hooks = ownHooks.get(source) ?? source;
  target.onBeforeCompile = hooks.onBeforeCompile;
  target.customProgramCacheKey = hooks.customProgramCacheKey;
}

const meshMaterials = (mesh: Mesh): Material[] =>
  Array.isArray(mesh.material) ? mesh.material : [mesh.material];

// Every material in the model gets its own hooks back: the previous mask is gone, whether a new one is installed or not.
function removeMask(model: Object3D): void {
  model.traverse(o => {
    if (!isMesh(o)) return;
    for (const material of meshMaterials(o)) {
      const hooks = ownHooks.get(material);
      if (!hooks) continue;
      material.onBeforeCompile = hooks.onBeforeCompile;
      material.customProgramCacheKey = hooks.customProgramCacheKey;
      material.needsUpdate = true;
    }
  });
}

const EDGE_TEST = `
        vec2 edge=b-a;
        float t=clamp(dot(p-a,edge)/dot(edge,edge),0.0,1.0);
        distanceToEdge=min(distanceToEdge,length(p-a-t*edge));
        if ((a.y>p.y)!=(b.y>p.y)) {
          if(p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) inside=!inside;
        }
`;

// Reuse one program across storeys. Keep the uniform budget bounded; larger
// plans and GPUs with less uniform space use the original polygon shaders.
const MAX_ROOMS = 12;
const MAX_EDGES = 64;
function floorMask(active: RoomLights[]) {
  if (
    active.length > MAX_ROOMS ||
    active.some(group => ringsOf(group).some(ring => ring.length < 3)) ||
    active.reduce((n, group) => n + ringsOf(group).flat().length, 0) > MAX_EDGES
  )
    return;
  const bounds = new Float32Array(MAX_ROOMS * 4);
  const edges = new Float32Array(MAX_EDGES * 4);
  const ranges = new Int32Array(MAX_ROOMS * 2);
  let end = 0;
  active.forEach((group, i) => {
    const start = end;
    let xmin = Infinity,
      xmax = -Infinity,
      zmin = Infinity,
      zmax = -Infinity;
    for (const ring of ringsOf(group))
      ring.forEach(([x, y], j) => {
        const [bx, by] = ring[(j + 1) % ring.length];
        edges.set([x, -y, bx, -by], 4 * end++);
        xmin = Math.min(xmin, x);
        xmax = Math.max(xmax, x);
        zmin = Math.min(zmin, -y);
        zmax = Math.max(zmax, -y);
      });
    bounds.set([xmin - MASK_FEATHER, zmin - MASK_FEATHER, xmax + MASK_FEATHER, zmax + MASK_FEATHER], 4 * i);
    ranges.set([start, end], 2 * i);
  });
  return {bounds, edges, ranges};
}

const FLOOR_MASK = `
    uniform vec4 confinedBounds[${MAX_ROOMS}];
    uniform vec4 confinedEdges[${MAX_EDGES}];
    uniform ivec2 confinedRanges[${MAX_ROOMS}];
    uniform int confinedCount;

    float confinedFloorMask(int i, vec2 p) {
      vec4 box=confinedBounds[i];
      if(any(lessThan(p,box.xy)) || any(greaterThan(p,box.zw))) return 0.0;
      ivec2 span=confinedRanges[i];
      bool inside=false; float distanceToEdge=10000.0;
      for(int k=span.x;k<span.y;k++) {
        vec2 a=confinedEdges[k].xy, b=confinedEdges[k].zw;
        ${EDGE_TEST}
      }
      return inside ? 1.0 : 1.0-smoothstep(0.0,${number(MASK_FEATHER)},distanceToEdge);
    }
`;

// The side of a light that is on no wall outside: every point is on it.
const EVERY_SIDE = [0, 0, -1];
// The part of a light a point gets: all on the outer side of its wall, none behind the wall's face, with the rooms' own feather.
const OUTSIDE_SHARE = `
    float confinedOutside(vec3 side, vec2 p) {
      return 1.0-smoothstep(0.0,${number(MASK_FEATHER)},side.z-dot(side.xy,p));
    }
`;

type MaskUniforms = Record<
  | 'confinedAreaRooms'
  | 'confinedPointRooms'
  | 'confinedSpotRooms'
  | 'confinedAreaReach'
  | 'confinedPointReach'
  | 'confinedSpotReach'
  | 'confinedPointSides'
  | 'confinedSpotSides',
  {value: number[]}
> & {
  confinedCount: {value: number};
  confinedBounds: {value: Float32Array};
  confinedEdges: {value: Float32Array};
  confinedRanges: {value: Int32Array};
};
// One set per scene, shared by every mask installed on it. three.js keeps a material's program by its cache key together with the
// uniforms it was built with: back to rooms shown before (a floor, then another, then the first again) the material takes its old
// program, and with uniforms of its own each install's would be stale, no longer refreshed, every lamp lighting through the walls.
const uniformsByScene = new WeakMap<Scene, MaskUniforms>();
function sceneUniforms(scene: Scene): MaskUniforms {
  let uniforms = uniformsByScene.get(scene);
  if (!uniforms) {
    uniforms = {
      confinedAreaRooms: {value: []},
      confinedCount: {value: 0},
      confinedBounds: {value: new Float32Array()},
      confinedEdges: {value: new Float32Array()},
      confinedRanges: {value: new Int32Array()},
      confinedPointRooms: {value: []},
      confinedSpotRooms: {value: []},
      confinedAreaReach: {value: []},
      confinedPointReach: {value: []},
      confinedSpotReach: {value: []},
      confinedPointSides: {value: []},
      confinedSpotSides: {value: []},
    };
    uniformsByScene.set(scene, uniforms);
  }
  return uniforms;
}

// Confine device lights to their room in world space. Ambient light, sun and
// visible emitters remain unchanged. Light-to-room lookup runs on the CPU;
// each fragment evaluates each room boundary once, not once per light.
// A mesh added to the model later (an item rebuilt when a curtain moves or its colour changes, a new item) is covered on the first
// frame it is drawn: before, it had no mask until the lights or rooms changed, and every lamp in reach lit it through the walls.
// outside: the lamps on the walls outside; null: a home without any, whose shaders do without that part.
// → the number of the mask's shader text: another number means new shaders for the whole home.
export function installRoomLightMask(
  model: Object3D,
  groups: RoomLights[],
  scene: Scene,
  sharedFloorProgram = false,
  inside: InsideLight | null = null,
  outside: OutsideLights[] | null = null,
  climate?: Pick<AoUniforms, 'htClimate' | 'htAoB' | 'htAoBox'>,
): number {
  removeMask(model);
  const active = groups.filter(g => g.lights.length);
  const lights = active.flatMap(g => g.lights);
  if (!lights.length && !outside && !inside && !climate) return NO_MASK;
  const hasOutside = outside !== null;
  const sideByLight = new Map(
    (outside ?? []).flatMap(g => g.lights.map((l): [Light, number[]] => [l, g.side])),
  );
  const floor = sharedFloorProgram && floorMask(active);
  const roomFunctions = floor
    ? FLOOR_MASK
    : active
        .map((group, index) => {
          const boxTest = outsideBoxTest(ringsOf(group));
          const edges = ringsOf(group)
            .flatMap(ring => {
              const vertices = ring.map(([x, y]) => `vec2(${number(x)},${number(-y)})`);
              return vertices.map((a, i) => {
                const b = vertices[(i + 1) % vertices.length];
                return `{ vec2 a=${a}, b=${b};
        ${EDGE_TEST}
      }`;
              });
            })
            .join('\n');
          return `
    float confinedRoomMask${index}(vec2 p) {
      ${boxTest}
      bool inside=false; float distanceToEdge=10000.0;
      ${edges}
      // Small feather at the wall surface avoids a precision seam. It ends
      // within the partition, before the neighbouring room begins.
      return inside ? 1.0 : 1.0-smoothstep(0.0,${number(MASK_FEATHER)},distanceToEdge);
    }
  `;
        })
        .join('\n');
  // The model is usually the scene itself (scene.ts): its meshes are then covered in the walk that finds the lights.
  const coverInSceneWalk = model === scene;
  const roomByLight = new Map(active.flatMap((g, i) => g.lights.map((l): [Light, number] => [l, i + 1])));
  const uniforms = sceneUniforms(scene);
  if (floor) {
    uniforms.confinedCount.value = active.length;
    uniforms.confinedBounds.value = floor.bounds;
    uniforms.confinedEdges.value = floor.edges;
    uniforms.confinedRanges.value = floor.ranges;
  }
  // Mirror Three.js WebGLLights ordering (shadow lights, then textured lights).
  // Refresh before traversal so visibility, camera layers and shadow changes
  // cannot silently assign an emitter to another room.
  const previousRender = scene.onBeforeRender;
  scene.onBeforeRender = function (renderer, renderScene, camera, ...rest) {
    previousRender.call(this, renderer, renderScene, camera, ...rest);
    const visible: Light[] = [];
    scene.traverseVisible(o => {
      if (isLight(o) && o.layers.test(camera.layers)) visible.push(o);
      else if (coverInSceneWalk && isMesh(o)) coverMesh(o);
    });
    if (!coverInSceneWalk)
      model.traverseVisible(o => {
        if (isMesh(o)) coverMesh(o);
      });
    visible.sort(
      // map: a SpotLight's texture; other lights have none
      (a, b) =>
        (b.castShadow ? 2 : 0) -
        (a.castShadow ? 2 : 0) +
        ('map' in b && b.map ? 1 : 0) -
        ('map' in a && a.map ? 1 : 0),
    );
    for (const [type, name] of [
      ['RectAreaLight', 'Area'],
      ['PointLight', 'Point'],
      ['SpotLight', 'Spot'],
    ] as const) {
      const ofType = visible.filter(l => l.type === type);
      uniforms[`confined${name}Rooms`].value = ofType.map(l => roomByLight.get(l) || 0);
      if (inside) uniforms[`confined${name}Reach`].value = ofType.map(inside.layerOf);
      if (hasOutside && name !== 'Area')
        uniforms[`confined${name}Sides`].value = ofType.flatMap(l => sideByLight.get(l) ?? EVERY_SIDE);
    }
  };
  const declarations = `
    #if NUM_RECT_AREA_LIGHTS > 0
      uniform int confinedAreaRooms[NUM_RECT_AREA_LIGHTS];
      ${inside ? 'uniform int confinedAreaReach[NUM_RECT_AREA_LIGHTS];' : ''}
    #endif
    #if NUM_POINT_LIGHTS > 0
      uniform int confinedPointRooms[NUM_POINT_LIGHTS];
      ${inside ? 'uniform int confinedPointReach[NUM_POINT_LIGHTS];' : ''}
      ${hasOutside ? 'uniform vec3 confinedPointSides[NUM_POINT_LIGHTS];' : ''}
    #endif
    #if NUM_SPOT_LIGHTS > 0
      uniform int confinedSpotRooms[NUM_SPOT_LIGHTS];
      ${inside ? 'uniform int confinedSpotReach[NUM_SPOT_LIGHTS];' : ''}
      ${hasOutside ? 'uniform vec3 confinedSpotSides[NUM_SPOT_LIGHTS];' : ''}
    #endif
    ${roomFunctions}
    ${hasOutside ? OUTSIDE_SHARE : ''}
    ${inside ? INSIDE_PARS_GLSL : ''}
    ${climate ? 'uniform int htClimate;' : ''}
  `;
  const worldPosition = '((vec4(geometryPosition,1.0)-viewMatrix[3])*viewMatrix).xz';
  let chunk = ShaderChunk.lights_fragment_begin.replace(
    'IncidentLight directLight;',
    `
    float confinedMasks[${(floor ? MAX_ROOMS : active.length) + 1}];
    confinedMasks[0]=1.0;
    vec2 confinedPosition=${worldPosition};
    ${floor ? 'for(int j=0;j<confinedCount;j++) confinedMasks[j+1]=confinedFloorMask(j,confinedPosition);' : active.map((_, i) => `confinedMasks[${i + 1}]=confinedRoomMask${i}(confinedPosition);`).join('\n')}
    IncidentLight directLight;
    ${inside ? INSIDE_SPOT_GLSL : ''}
  `,
  );
  for (const [light, array, name] of [
    ['rectAreaLight', 'rectAreaLights', 'Area'],
    ['pointLight', 'pointLights', 'Point'],
    ['spotLight', 'spotLights', 'Spot'],
  ]) {
    const marker = `${light} = ${array}[ i ];`;
    if (!chunk.includes(marker)) throw new Error('Unsupported Three.js direct-light shader');
    const roomShare = `confinedMasks[confined${name}Rooms[i]]`;
    // the lamps of the walls outside are points and spots
    const mask =
      hasOutside && name !== 'Area'
        ? `${roomShare}*confinedOutside(confined${name}Sides[i],confinedPosition)`
        : roomShare;
    // at eye level a lamp's own shadows say where its light gets to, through an open door too, not its room's outline
    const reached = `if(any(greaterThan(${light}.color,vec3(0.0)))) ${light}.color *= htLampShare(${mask},confined${name}Reach[i]);
      ${name === 'Area' ? '' : `${light}.distance = htLampRange(${light}.distance,confined${name}Reach[i]);`}`;
    chunk = chunk.replace(
      marker,
      `${marker}
      ${inside ? reached : `${light}.color *= ${mask};`}`,
    );
  }
  if (inside) {
    const ambientEnd = '#if defined( RE_IndirectSpecular )';
    if (!chunk.includes(ambientEnd)) throw new Error('Unsupported Three.js ambient-light shader');
    chunk = chunk.replace(ambientEnd, `${INSIDE_AMBIENT_GLSL}\n${ambientEnd}`);
  }
  // A point or spot light out of reach here (off, in another room, out of its range or cone) adds nothing: its shading is skipped,
  // so a dark light in the shader costs a few instructions, not a full BRDF (D-115).
  const directCall =
    'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  for (const loopStart of ['pointLight = pointLights[ i ];', 'spotLight = spotLights[ i ];']) {
    const loopAt = chunk.indexOf(loopStart);
    const callAt = loopAt < 0 ? -1 : chunk.indexOf(directCall, loopAt);
    if (callAt < 0) throw new Error('Unsupported Three.js direct-light evaluation');
    const guarded = `if ( directLight.visible ) { ${directCall} }`;
    chunk = chunk.slice(0, callAt) + guarded + chunk.slice(callAt + directCall.length);
  }
  // LTC area-light evaluation is expensive. A zero contribution needs no LTC
  // sampling/integration, whether the light is off or belongs to another room.
  const areaCall =
    'RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  if (!chunk.includes(areaCall)) throw new Error('Unsupported Three.js area-light evaluation');
  chunk = chunk.replace(areaCall, `if(any(greaterThan(rectAreaLight.color,vec3(0.0)))) { ${areaCall} }`);
  const loopedChunk = withLoopedLights(chunk);
  const maskNumber = numberOfMask(declarations);
  // The materials this mask has wrapped. A material is wrapped once; one shared by several meshes is not wrapped twice.
  const covered = new WeakSet<Material>();
  function cover(material: Material): void {
    if (!isStandard(material) || covered.has(material)) return;
    covered.add(material);
    let hooks = ownHooks.get(material);
    if (!hooks) {
      hooks = {
        onBeforeCompile: material.onBeforeCompile,
        customProgramCacheKey: material.customProgramCacheKey,
      };
      ownHooks.set(material, hooks);
    }
    const ownCompile = hooks.onBeforeCompile;
    const cacheKey = hooks.customProgramCacheKey.call(material);
    material.onBeforeCompile = function (shader, renderer) {
      ownCompile.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms, inside?.uniforms);
      // three.js keys a program by its lights' shadow and picture counts too, so each program gets the same choice every time
      const loopedLights = canLoopLights(shader) ? loopedChunk : null;
      let fragment = shader.fragmentShader.replace('#include <lights_fragment_begin>', loopedLights ?? chunk);
      if (loopedLights !== null)
        fragment = fragment.replace('#include <lights_physical_pars_fragment>', AREA_LIGHT_PARS);
      if (inside)
        fragment = fragment
          .replace('#include <envmap_physical_pars_fragment>', INSIDE_REFLECTIONS)
          .replace('#include <lights_fragment_maps>', INSIDE_MAPS)
          .replace(
            '#include <emissivemap_fragment>',
            material.userData.shade ? INSIDE_SHADE_GLSL : INSIDE_GLOW_GLSL,
          )
          .replace('#include <tonemapping_fragment>', INSIDE_WHITE_GLSL);
      if (inside && material.userData.sheer)
        fragment = fragment
          .replace(
            '#include <lights_physical_fragment>',
            `${INSIDE_SHEER_GLSL}#include <lights_physical_fragment>`,
          )
          .replace('#include <lights_fragment_end>', INSIDE_SHEER_LIGHT_GLSL);
      if (inside && material.userData.mirror)
        fragment = MIRROR_PARS_GLSL + fragment.replace('#include <colorspace_fragment>', MIRROR_GLSL);
      if (climate) {
        // Walls and floors already declare these two uniforms for their shadows.
        if (!shader.uniforms.htAoB) fragment = 'uniform sampler2D htAoB; uniform vec4 htAoBox;\n' + fragment;
        const {htClimate, htAoBox, htAoB} = climate;
        Object.assign(shader.uniforms, {htClimate, htAoBox, htAoB});
        fragment = fragment.replace(
          '#include <colorspace_fragment>',
          '#include <colorspace_fragment>\n' + CLIMATE_GLSL,
        );
      }
      shader.fragmentShader = declarations + fragment;
    };
    // what is drawn in its own way at eye level (inside-glsl.ts, mirrors.ts)
    const kind = ['sheer', 'mirror', 'shade'].filter(own => material.userData[own]).join('');
    material.customProgramCacheKey = () => `${cacheKey}:${kind}:room-mask:${maskNumber}`;
    material.needsUpdate = true;
  }
  function coverMesh(mesh: Mesh): void {
    for (const material of meshMaterials(mesh)) cover(material);
  }
  model.traverse(o => {
    if (isMesh(o)) coverMesh(o);
  });
  return maskNumber;
}
