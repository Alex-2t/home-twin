// A spray is a small twig with leaves, flowers or needles. Draw it once per species, including
// in Node where there is no canvas. Cutouts keep small gaps in the canopy and cast patterned shadows.
import * as T from 'three';

export type Species =
  'gardenMaple' | 'spruce' | 'cherry' | 'hedge' | 'willow' | 'palm' | 'appleTree' | 'birch' | 'oliveTree';
// A stable, small family of meshes allows rows of trees to share buffers.
export function plantVariant(id = ''): number {
  let hash = 0;
  for (const letter of id) hash = (hash * 31 + letter.charCodeAt(0)) | 0;
  return hash & 7;
}
export function gardenRandom(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const pixels = 512;
const maps = new Map<Species, T.DataTexture>();
const materials = new Map<string, T.MeshStandardMaterial>();
export function sprayMaterial(species: Species, color: number): T.MeshStandardMaterial {
  const key = species + color;
  const cached = materials.get(key);
  if (cached) return cached;
  const map = maps.get(species) ?? twigTexture(species);
  maps.set(species, map);
  const material = new T.MeshStandardMaterial({
    color,
    map,
    side: T.DoubleSide,
    alphaTest: 0.235,
    vertexColors: true,
    roughness: 0.86,
  });
  materials.set(key, material);
  return material;
}

function twigTexture(species: Species): T.DataTexture {
  const random = gardenRandom(47);
  const data = new Uint8ClampedArray(pixels * pixels * 4);
  const flower = species === 'cherry';
  const needle = species === 'spruce';
  // Keep colour in empty texels so mipmaps do not give the leaves black fringes.
  for (let i = 0; i < data.length; i += 4) {
    data[i] = flower ? 241 : 163;
    data[i + 1] = flower ? 158 : 182;
    data[i + 2] = flower ? 177 : 126;
  }
  // Sweep a tapered stroke from its base. The two halves of each blade catch light differently.
  function stroke(
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    rgb: number,
    light: number,
    leaf = false,
  ): void {
    const dx = Math.sin(angle);
    const dy = Math.cos(angle);
    const steps = Math.ceil(length * 1.5);
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const half = width * (leaf ? Math.pow(Math.sin(Math.PI * t), 0.8) : 1 - t * 0.66);
      const a = x + dx * length * t;
      const b = y + dy * length * t;
      for (let i = -half; i <= half; i += 0.72) {
        const u = Math.round(a + dy * i);
        const v = Math.round(b - dx * i);
        if (u < 0 || v < 0 || u >= pixels || v >= pixels) continue;
        const index = 4 * (v * pixels + u);
        const shade = light * (0.78 + 0.25 * t) * (leaf ? (Math.abs(i) < 0.85 ? 1.22 : i < 0 ? 1 : 0.84) : 1);
        data[index] = (rgb >> 16) * shade;
        data[index + 1] = ((rgb >> 8) & 255) * shade;
        data[index + 2] = (rgb & 255) * shade;
        data[index + 3] = 255;
      }
    }
  }

  function blossom(x: number, y: number): void {
    const turn = random() * Math.PI;
    const size = 9 + random() * 11;
    const colour = random() < 0.42 ? 0xffa7ba : 0xffebeb;
    for (let j = 0; j < 5; j++) {
      const a = turn + j * Math.PI * 0.4;
      stroke(x, y, a, size, size * 0.43, colour, 1.1, true);
      stroke(x, y, a, 0.55 * size, 2, 0xf76093, 1.04);
      stroke(x, y, a - 0.4, size * 0.36, 1.4, 0xffb24e, 1.22);
    }
  }
  function leaves(x: number, y: number, angle: number): void {
    const maple = species === 'gardenMaple';
    const size = (maple ? 43 : 39) * (0.68 + random() * 0.48);
    const brightness = 0.83 + random() * 0.49;
    const colour = random() < 0.5 ? 0xd1ee92 : 0xf5ffbf;
    if (!maple) {
      stroke(
        x,
        y,
        angle,
        size,
        size * (species === 'willow' || species === 'oliveTree' ? 0.13 : 0.34),
        colour,
        brightness,
        true,
      );
      return;
    }
    for (const side of [-1, 1]) {
      stroke(x, y, angle + side * 1.24, size * 0.65, size * 0.19, colour, brightness, true);
      stroke(x, y, angle + side * 0.63, size * 0.88, size * 0.23, colour, brightness, true);
    }
    stroke(x, y, angle, size, size * 0.23, colour, brightness, true);
  }
  const centre = pixels / 2;
  const palm = species === 'palm';
  const length = needle ? 468 : 434;
  stroke(centre, 0, 0, length, 5, flower ? 0x532e2a : 0x9f7744, 1);
  if (palm) {
    for (let i = 0; i < 112; i++) {
      const t = i / 112;
      const reach = 212 * (0.6 + 0.4 * Math.sin(Math.PI * t)) * (1 - t ** 4);
      stroke(
        centre,
        12 + t * 430,
        (i % 2 ? 1 : -1) * (1.32 - t * 0.79),
        reach,
        6 + random() * 4,
        0xdbefb0,
        0.59 + random() * 0.58,
        true,
      );
    }
  } else
    for (let i = 0; i < 16; i++) {
      const t = i / 16;
      const side = i % 2 ? 1 : -1;
      const base = length * (0.06 + 0.9 * t);
      const angle = side * (0.88 + random() * 0.55 - t * 0.47);
      const reach = (needle ? 208 : 190) * (1 - t ** 2 * 0.87) * (0.78 + random() * 0.28);
      stroke(centre, base, angle, reach, 3, flower ? 0x764132 : 0x92713d, 1);
      const count = Math.ceil(reach / (needle ? 2.5 : species === 'gardenMaple' ? 25 : 18));
      for (let j = 0; j <= count; j++) {
        const distance = (reach * j) / count;
        const x = centre + Math.sin(angle) * distance;
        const y = base + Math.cos(angle) * distance;
        const a = angle + (j % 2 ? 1 : -1) * (0.42 + random() * 0.91);
        if (needle)
          stroke(
            x,
            y,
            a,
            20 + random() * 29,
            2.5,
            random() < 0.35 ? 0xbde2cf : 0xe9ffe4,
            0.68 + random() * 0.47,
          );
        else if (flower) {
          if (random() < 0.2) stroke(x, y, a, 34, 9, 0x927f4b, 1, true);
          for (let k = 0; k < 3; k++) blossom(x + random() * 45 - 22, y + random() * 48 - 24);
        } else leaves(x, y, j === count ? angle : a);
      }
    }
  if (needle) {
    for (let i = 0; i < 320; i++)
      stroke(
        centre,
        (length * i) / 320,
        (i % 2 ? 1 : -1) * (0.2 + random()),
        40,
        2,
        0xccebdc,
        0.73 + random() * 0.45,
      );
  } else if (!flower) leaves(centre, length, 0);
  if (species === 'appleTree') {
    for (const [x, y] of [
      [138, 195],
      [333, 306],
    ]) {
      for (let i = -30; i <= 30; i++)
        stroke(
          x + i,
          y - Math.sqrt(900 - i * i),
          0,
          2 * Math.sqrt(900 - i * i),
          1.5,
          0xff3821,
          1.5 - i * 0.017,
        );
      stroke(x - 8, y + 12, 0, 11, 4, 0xffd7a1, 1, true);
    }
  }
  const map = new T.DataTexture(new Uint8Array(data.buffer), pixels, pixels);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}
