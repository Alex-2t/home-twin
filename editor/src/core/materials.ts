// Real materials (D-143): photo-scanned surfaces (wood veneers, fabrics, leathers, carpets, brushed metal, stones, plaster;
// assets/surfaces, CC0) drawn on furniture instead of a flat colour. Each surface keeps its own grain, weave and relief and
// takes the item's colour: a natural surface (wood, stone) is shifted towards it, a neutral one (fabric, leather) takes it
// whole. The pictures are laid on by position, not by the parts' UVs (triplanar mapping): every part of every model gets
// them at their real size without UVs of its own, and in the item's own space, so the grain moves and turns with the item.
// Relief comes from a height map, shine from a roughness map; fabrics get a soft sheen, lacquer and leather a clear coat.
// The pictures are decoded when a surface is first drawn; until then the material draws in its plain colour, and the scene
// draws again when they come (onSurfaceLoad). Without a DOM (the tests) surfaces draw plain.
import * as THREE from 'three';
import {N} from '../i18n/i18n.ts';

/** What a surface is: how it shines and what the panel groups it under. */
export type SurfaceKind = 'wood' | 'fabric' | 'leather' | 'carpet' | 'metal' | 'stone' | 'plaster';

/** A surface's pictures as the build embeds them (build.ts, src/gen/surfaces.gen.js): data URLs and what they are. */
export interface SurfaceData {
  tone: 'natural' | 'neutral';
  /** One repeat of the picture, metres. */
  size: number;
  /** The colour picture's mean colour in linear light: tinting divides by it. */
  mean: [number, number, number];
  relief: boolean;
  color: string;
  height?: string;
  rough: string;
}

/** How a surface shines, beyond its pictures. */
interface SurfaceLook {
  kind: SurfaceKind;
  label: string;
  roughness: number;
  metalness?: number;
  /** How strongly the relief map bends the light (0 none). */
  bump: number;
  /** A fabric's soft rim of light (0–1) and how wide it is. */
  sheen?: number;
  sheenRoughness?: number;
  /** A clear coat over it: lacquer, polished leather (0–1), and how glossy the coat is. */
  clearcoat?: number;
  clearcoatRoughness?: number;
  /** The picture shown this much larger than its real size: a weave seen from across a room reads as cloth, not as noise. */
  scale?: number;
}

/** The surfaces, in the order the panel lists them. */
export const SURFACES: Record<string, SurfaceLook> = {
  walnut: {
    kind: 'wood',
    label: N('Walnut'),
    roughness: 0.48,
    bump: 0.25,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
  },
  oak: {kind: 'wood', label: N('Oak'), roughness: 0.55, bump: 0.3, clearcoat: 0.15, clearcoatRoughness: 0.45},
  whiteOak: {
    kind: 'wood',
    label: N('White oak'),
    roughness: 0.55,
    bump: 0.3,
    clearcoat: 0.15,
    clearcoatRoughness: 0.45,
  },
  greyOak: {kind: 'wood', label: N('Gray oak'), roughness: 0.6, bump: 0.3},
  teak: {
    kind: 'wood',
    label: N('Teak'),
    roughness: 0.6,
    bump: 0.3,
    clearcoat: 0.08,
    clearcoatRoughness: 0.55,
  },
  sapele: {
    kind: 'wood',
    label: N('Cherry'),
    roughness: 0.45,
    bump: 0.2,
    clearcoat: 0.3,
    clearcoatRoughness: 0.3,
  },
  maple: {
    kind: 'wood',
    label: N('Maple'),
    roughness: 0.5,
    bump: 0.2,
    clearcoat: 0.2,
    clearcoatRoughness: 0.4,
  },
  lacquerWood: {
    kind: 'wood',
    label: N('Lacquered wood'),
    roughness: 0.3,
    bump: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
  },
  // garden furniture's synthetic rattan, listed with the woods: flat strands in a basket weave, in the item's colour
  rattan: {
    kind: 'wood',
    label: N('Rattan'),
    roughness: 0.55,
    bump: 1.4,
    clearcoat: 0.1,
    clearcoatRoughness: 0.5,
  },
  woven: {
    kind: 'fabric',
    label: N('Woven fabric'),
    roughness: 0.92,
    bump: 1,
    sheen: 0.5,
    sheenRoughness: 0.7,
    scale: 1.4,
  },
  linen: {
    kind: 'fabric',
    label: N('Linen'),
    roughness: 0.9,
    bump: 0.8,
    sheen: 0.4,
    sheenRoughness: 0.75,
    scale: 1.4,
  },
  boucle: {
    kind: 'fabric',
    label: N('Bouclé'),
    roughness: 0.95,
    bump: 1.4,
    sheen: 0.45,
    sheenRoughness: 0.8,
    scale: 1.4,
  },
  velvet: {
    kind: 'fabric',
    label: N('Velvet'),
    roughness: 0.8,
    bump: 0.4,
    sheen: 1,
    sheenRoughness: 0.35,
    scale: 1.4,
  },
  knit: {
    kind: 'fabric',
    label: N('Knit'),
    roughness: 0.93,
    bump: 1.2,
    sheen: 0.45,
    sheenRoughness: 0.75,
    scale: 1.4,
  },
  cotton: {
    kind: 'fabric',
    label: N('Cotton'),
    roughness: 0.9,
    bump: 0.6,
    sheen: 0.35,
    sheenRoughness: 0.8,
    scale: 1.4,
  },
  herringbone: {
    kind: 'fabric',
    label: N('Herringbone wool'),
    roughness: 0.92,
    bump: 1,
    sheen: 0.45,
    sheenRoughness: 0.75,
    scale: 1.4,
  },
  teddy: {
    kind: 'fabric',
    label: N('Teddy'),
    roughness: 0.97,
    bump: 1.4,
    sheen: 0.6,
    sheenRoughness: 0.8,
    scale: 1.2,
  },
  leather: {
    kind: 'leather',
    label: N('Smooth leather'),
    roughness: 0.42,
    bump: 0.5,
    clearcoat: 0.3,
    clearcoatRoughness: 0.45,
    sheen: 0.15,
    sheenRoughness: 0.5,
  },
  leatherPebbled: {
    kind: 'leather',
    label: N('Pebbled leather'),
    roughness: 0.5,
    bump: 0.9,
    clearcoat: 0.2,
    clearcoatRoughness: 0.5,
  },
  leatherAged: {
    kind: 'leather',
    label: N('Aged leather'),
    roughness: 0.5,
    bump: 0.6,
    clearcoat: 0.2,
    clearcoatRoughness: 0.5,
  },
  carpet: {
    kind: 'carpet',
    label: N('Cut-pile carpet'),
    roughness: 0.97,
    bump: 1.2,
    sheen: 0.4,
    sheenRoughness: 0.85,
  },
  carpetLoop: {
    kind: 'carpet',
    label: N('Loop carpet'),
    roughness: 0.97,
    bump: 1.2,
    sheen: 0.3,
    sheenRoughness: 0.85,
  },
  brushedMetal: {kind: 'metal', label: N('Brushed metal'), roughness: 0.3, metalness: 0.8, bump: 0.04},
  marbleWhite: {kind: 'stone', label: N('White marble'), roughness: 0.12, bump: 0},
  marbleCream: {kind: 'stone', label: N('Cream marble'), roughness: 0.12, bump: 0},
  marbleBlack: {kind: 'stone', label: N('Black marble'), roughness: 0.1, bump: 0},
  stoneVeined: {kind: 'stone', label: N('Veined dark stone'), roughness: 0.12, bump: 0},
  graniteSalt: {kind: 'stone', label: N('Salt-and-pepper granite'), roughness: 0.15, bump: 0},
  graniteGrey: {kind: 'stone', label: N('Gray granite'), roughness: 0.15, bump: 0},
  graniteBeige: {kind: 'stone', label: N('Beige granite'), roughness: 0.15, bump: 0},
  travertine: {kind: 'stone', label: N('Travertine'), roughness: 0.4, bump: 0},
  terrazzo: {kind: 'stone', label: N('Terrazzo'), roughness: 0.3, bump: 0},
  concrete: {kind: 'stone', label: N('Concrete'), roughness: 0.75, bump: 0.4},
  plaster: {kind: 'plaster', label: N('Plaster'), roughness: 0.9, bump: 0.35},
};

/** Whether a key names a surface. */
export const isSurface = (key: string | null | undefined): key is string =>
  key != null && Object.hasOwn(SURFACES, key);

/** The surfaces of a kind, in the panel's order. */
export const surfacesOfKind = (kind: SurfaceKind): string[] =>
  Object.keys(SURFACES).filter(key => SURFACES[key].kind === kind);

/** Whether furniture draws in real materials (the quality setting; off: flat colours, as before D-143). */
let real = true;
export const realMaterials = (): boolean => real;
export function setRealMaterials(on: boolean): void {
  real = on;
}

// ---------- the pictures ----------
let data: Record<string, SurfaceData> = {};
/** The surfaces' pictures, from the build (boot.ts, card-main.ts): until then every surface draws plain. */
export function registerSurfaces(surfaces: Record<string, SurfaceData>): void {
  data = surfaces;
}

/** The decoded pictures of a surface: colour, height (none for a flat one) and roughness. */
interface SurfaceTextures {
  color: THREE.Texture;
  height: THREE.Texture | null;
  rough: THREE.Texture;
}

const textures = new Map<string, SurfaceTextures>();
const listeners = new Set<() => void>();
let pending = 0;
let anisotropy = 4;

/** Called each time a surface's pictures are decoded: the scene draws again (it draws only on demand). */
export function onSurfaceLoad(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** How many pictures are still being decoded: a screenshot waits for none (body[data-surfaces-loading] says it too). */
export const surfacesPending = (): number => pending;

/** The renderer's anisotropic filtering, for pictures seen at a slant (floors, tabletops from the side). */
export function setSurfaceAnisotropy(value: number): void {
  anisotropy = value;
  for (const set of textures.values()) {
    for (const texture of [set.color, set.height, set.rough]) {
      if (texture) {
        texture.anisotropy = value;
        texture.needsUpdate = true;
      }
    }
  }
}

function markPending(change: number): void {
  pending += change;
  if (typeof document !== 'undefined' && document.body) {
    if (pending > 0) document.body.dataset.surfacesLoading = 'true';
    else delete document.body.dataset.surfacesLoading;
  }
}

/** A picture decoded from its data URL into a repeating texture; empty until it is decoded. */
function pictureTexture(url: string, colour: boolean): THREE.Texture {
  const texture = new THREE.Texture();
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = anisotropy;
  const image = new Image();
  markPending(1);
  image.onload = () => {
    texture.image = image;
    texture.needsUpdate = true;
    markPending(-1);
    for (const listener of listeners) listener();
  };
  image.onerror = () => markPending(-1);
  image.src = url;
  return texture;
}

/** A surface's textures, decoded the first time it is asked for; null without its pictures or without a DOM. */
function surfaceTextures(key: string): SurfaceTextures | null {
  const known = textures.get(key);
  if (known) return known;
  const pictures = data[key];
  if (!pictures || typeof Image === 'undefined') return null;
  const set: SurfaceTextures = {
    color: pictureTexture(pictures.color, true),
    height: pictures.height ? pictureTexture(pictures.height, false) : null,
    rough: pictureTexture(pictures.rough, false),
  };
  textures.set(key, set);
  return set;
}

// ---------- a surface's detail for pictures drawn in code ----------
// The floors are drawn in code (surfaces.ts: planks, herringbone, tiles, carpet), each plank or tile its own shade; a surface's
// detail is laid over them: its colour picture made grey around a middle grey, so an "overlay" adds its grain, its veins or its
// pile to the floor's own colour without changing it.
const DETAIL_PX = 512;
const DETAIL_CONTRAST = 1.6;
const details = new Map<string, HTMLCanvasElement>();

/** A surface's grey detail around a middle grey (null until its pictures are decoded, and in flat colours). */
export function surfaceDetail(key: string): HTMLCanvasElement | null {
  if (!real) return null;
  const known = details.get(key);
  if (known) return known;
  const set = surfaceTextures(key);
  const image = set?.color.image as HTMLImageElement | undefined;
  if (!image || !image.naturalWidth) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = DETAIL_PX;
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0, DETAIL_PX, DETAIL_PX);
  const pixels = context.getImageData(0, 0, DETAIL_PX, DETAIL_PX);
  const values = pixels.data;
  let sum = 0;
  for (let i = 0; i < values.length; i += 4)
    sum += 0.2126 * values[i] + 0.7152 * values[i + 1] + 0.0722 * values[i + 2];
  const mean = sum / (values.length / 4);
  for (let i = 0; i < values.length; i += 4) {
    const luma = 0.2126 * values[i] + 0.7152 * values[i + 1] + 0.0722 * values[i + 2];
    const grey = Math.max(0, Math.min(255, 128 + (luma - mean) * DETAIL_CONTRAST));
    values[i] = values[i + 1] = values[i + 2] = grey;
  }
  context.putImageData(pixels, 0, 0);
  details.set(key, canvas);
  return canvas;
}

/** A surface's real size, metres (one repeat of its picture). */
export const surfaceSize = (key: string): number => data[key]?.size ?? 1;

// ---------- the panel's swatches ----------
const SWATCH_PX = 44;
const swatches = new Map<string, string>();

/** A surface's own colour as '#rrggbb' (its picture's mean): a wood or a stone chosen takes it, to be tinted from there. */
export function surfaceOwnColor(key: string): string {
  const mean = data[key]?.mean;
  if (!mean) return '#b0a090';
  return '#' + new THREE.Color(mean[0], mean[1], mean[2]).getHexString();
}

/**
 * A swatch of a surface in a colour for the panel (a data URL), `px` pixels square (larger for the preview a swatch shows on
 * hover); null until its pictures are decoded (onSurfaceLoad).
 */
export function surfaceSwatch(key: string, tint: string, px = SWATCH_PX): string | null {
  const cacheKey = key + '|' + tint + '|' + px;
  const known = swatches.get(cacheKey);
  if (known) return known;
  const set = surfaceTextures(key);
  const image = set?.color.image as HTMLImageElement | undefined;
  if (!image || !image.naturalWidth) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const context = canvas.getContext('2d')!;
  // about 15 cm of a fabric, 40 cm of a wood or a stone: what one recognises it by
  const share = Math.min(
    1,
    (SURFACES[key].kind === 'fabric' || SURFACES[key].kind === 'leather' ? 0.15 : 0.4) / surfaceSize(key),
  );
  context.drawImage(image, 0, 0, image.naturalWidth * share, image.naturalHeight * share, 0, 0, px, px);
  const pixels = context.getImageData(0, 0, px, px);
  const values = pixels.data;
  const factor = tintOver(new THREE.Color(tint), data[key]);
  const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const toSrgb = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const channels = [factor.r, factor.g, factor.b];
  for (let i = 0; i < values.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const linear = toLinear(values[i + c] / 255) * channels[c];
      values[i + c] = Math.round(Math.min(1, toSrgb(linear)) * 255);
    }
  }
  context.putImageData(pixels, 0, 0);
  const url = canvas.toDataURL();
  swatches.set(cacheKey, url);
  return url;
}

// ---------- the material ----------
/**
 * The triplanar sampling: each picture is read three times, once projected along each of the item's axes, and blended by how
 * much the surface faces that axis. The relief is turned into a normal from the height's slope on each projection and the
 * three blended the "whiteout" way, so a seam between projections stays soft. The relief is made strong enough to be seen
 * from above, metres away; for the view from inside the home, a step from a blind or a sofa, HT_NEAR_RELIEF of it is left.
 */
const TRIPLANAR_GLSL = `
#define HT_NEAR_RELIEF 0.4
varying vec3 htTriPos;
varying vec3 htTriNrm;
uniform float htTriScale;
uniform sampler2D htRoughMap;
uniform float htRoughMix;
#ifdef HT_RELIEF
uniform mat3 normalMatrix;
uniform sampler2D htHeightMap;
uniform float htBump;
uniform float htTexel;
#endif
vec3 htTriWeights(vec3 n){vec3 w=pow(abs(n),vec3(4.0));return w/(w.x+w.y+w.z);}
vec4 htTri(sampler2D t,vec3 p,vec3 w){
  return texture2D(t,p.zy)*w.x+texture2D(t,p.xz)*w.y+texture2D(t,p.xy)*w.z;}
#ifdef HT_RELIEF
vec3 htSlope(vec2 uv){float h=texture2D(htHeightMap,uv).r;
  vec2 g=vec2(texture2D(htHeightMap,uv+vec2(htTexel,0.0)).r-h,texture2D(htHeightMap,uv+vec2(0.0,htTexel)).r-h)*htBump*(isOrthographic?1.0:HT_NEAR_RELIEF);
  return normalize(vec3(-g,1.0));}
vec3 htReliefNormal(vec3 p,vec3 n,vec3 w){
  vec3 s=sign(n);
  vec3 tx=htSlope(p.zy);vec3 ty=htSlope(p.xz);vec3 tz=htSlope(p.xy);
  tx.x*=s.x;ty.x*=s.y;tz.x*=-s.z;
  tx=vec3(tx.xy+n.zy,abs(tx.z)*n.x);
  ty=vec3(ty.xy+n.xz,abs(ty.z)*n.y);
  tz=vec3(tz.xy+n.xy,abs(tz.z)*n.z);
  return normalize(tx.zyx*w.x+ty.xzy*w.y+tz.xyz*w.z);}
#endif
`;

/** The vertex shader's part: the position and normal in the item's own space (metres: generated parts are baked there). */
const TRIPLANAR_VERTEX = `#include <begin_vertex>
htTriPos=position;htTriNrm=normal;`;

/** The height map's slope per texel times this, and the look's bump, bends the light. */
const BUMP_STRENGTH = 3;

/** The surfaces' materials by surface, tint and how the caller's material shone; shared like furniture3d.ts's own. */
const materials = new Map<string, THREE.MeshPhysicalMaterial>();

/** A colour taken whole by a neutral surface, or the natural surface shifted towards it: the tint over the picture's mean. */
function tintOver(tint: THREE.Color | null, pictures: SurfaceData | undefined): THREE.Color {
  if (!tint || !pictures) return tint ? tint.clone() : new THREE.Color(1, 1, 1);
  const [r, g, b] = pictures.mean;
  const floor = 0.02;
  return new THREE.Color(
    tint.r / Math.max(r, floor),
    tint.g / Math.max(g, floor),
    tint.b / Math.max(b, floor),
  );
}

/**
 * A surface's material in a colour (null: the surface's own colours). Shared: the same surface in the same colour is one
 * material for every item. Draws plain in the colour until its pictures are decoded, and wherever there are none.
 */
export function surfaceMaterial(
  key: string,
  tint: THREE.ColorRepresentation | null,
): THREE.MeshPhysicalMaterial {
  const tintColor = tint === null ? null : new THREE.Color(tint);
  const cacheKey = `${key}|${tintColor ? tintColor.getHexString() : 'own'}`;
  const known = materials.get(cacheKey);
  if (known) return known;
  const look = SURFACES[key];
  const pictures = data[key];
  const set = surfaceTextures(key);
  const material = new THREE.MeshPhysicalMaterial({
    roughness: look.roughness,
    metalness: look.metalness ?? 0,
    sheen: look.sheen ?? 0,
    sheenRoughness: look.sheenRoughness ?? 0.5,
    clearcoat: look.clearcoat ?? 0,
    clearcoatRoughness: look.clearcoatRoughness ?? 0.3,
  });
  if (!set) {
    // no pictures: the item's colour, plain, with the surface's shine
    material.color = tintColor ?? new THREE.Color(pictures ? 0xffffff : 0xb0a090);
    materials.set(cacheKey, material);
    return material;
  }
  material.color = tintOver(tintColor, pictures);
  // what of the light it gives back on the whole (home-proxy.ts)
  const [meanRed, meanGreen, meanBlue] = pictures?.mean ?? [0.5, 0.5, 0.5];
  material.userData.averageColor = tintColor ?? new THREE.Color(meanRed, meanGreen, meanBlue);
  if (look.sheen)
    material.sheenColor = (tintColor ?? new THREE.Color(0xffffff))
      .clone()
      .lerp(new THREE.Color(1, 1, 1), 0.35);
  material.map = set.color;
  const relief = Boolean(set.height && look.bump > 0);
  const size = (pictures?.size ?? 1) * (look.scale ?? 1);
  const heightSize = 512;
  material.onBeforeCompile = shader => {
    shader.uniforms.htTriScale = {value: 1 / size};
    shader.uniforms.htRoughMap = {value: set.rough};
    shader.uniforms.htRoughMix = {value: 0.45};
    if (relief) {
      shader.uniforms.htHeightMap = {value: set.height};
      shader.uniforms.htBump = {value: look.bump * BUMP_STRENGTH};
      shader.uniforms.htTexel = {value: 1 / heightSize};
      shader.defines = {...shader.defines, HT_RELIEF: ''};
    }
    shader.vertexShader =
      'varying vec3 htTriPos;\nvarying vec3 htTriNrm;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', TRIPLANAR_VERTEX);
    shader.fragmentShader = (relief ? '#define HT_RELIEF\n' : '') + TRIPLANAR_GLSL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `vec3 htN=normalize(htTriNrm);vec3 htW=htTriWeights(htN);vec3 htP=htTriPos*htTriScale;
        diffuseColor*=htTri(map,htP,htW);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor=clamp(mix(roughness,roughness*(0.5+htTri(htRoughMap,htP,htW).r),htRoughMix),0.04,1.0);`,
      );
    if (relief) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {vec3 htBent=htReliefNormal(htP,htN,htW);
        normal=normalize(normal+(normalize(normalMatrix*htBent)-normalize(normalMatrix*htN))*faceDirection);}`,
      );
    }
  };
  material.customProgramCacheKey = () => (relief ? 'ht-surface-relief' : 'ht-surface');
  materials.set(cacheKey, material);
  return material;
}
