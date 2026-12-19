// The real materials of furniture and floors (D-143): photo-scanned surfaces from Poly Haven and ambientCG, both CC0, made
// small enough to ship inside the editor's single file. For each surface: its colour (WebP, 512 px), its relief (a height
// map, grey WebP, 512 or 256 px, none for polished stone) and its roughness (grey WebP, 128 px: roughness changes slowly
// over a surface), written to
// assets/surfaces/<key>-color.webp, -height.webp, -rough.webp, with assets/surfaces/surfaces.json (each surface's source,
// its kind, its mean colour in linear light for tinting, its real size) and the credits in assets/surfaces/SOURCES.md.
//   node tools/fetch-surfaces.ts            (every surface; the downloads are kept in the system's temp folder)
//   node tools/fetch-surfaces.ts walnut oak (only these)
// Chrome draws and encodes the pictures (ffmpeg here has no WebP encoder), as render-examples.ts makes the gallery's renders.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {connect, evaluate, startChrome} from './headless-chrome.ts';

/** Where a surface comes from: a Poly Haven texture or an ambientCG material, by its id there. */
type SurfaceSource = 'polyhaven' | 'ambientcg';

/**
 * How a surface takes the item's colour (core/materials.ts): `natural` keeps its own colours (wood, stone) and is shifted
 * towards the item's colour; `neutral` is made grey here and takes the item's colour whole (fabric, leather, carpet).
 */
type SurfaceTone = 'natural' | 'neutral';

interface SurfaceSpec {
  key: string;
  source: SurfaceSource;
  id: string;
  tone: SurfaceTone;
  /** Its real size, metres (one repeat of the picture); Poly Haven's own when it says one. */
  size: number;
  /**
   * Its relief map's side, px: 512 where the relief is what one sees (a weave, a pebbled leather), 256 for a fine one (wood
   * grain, plaster), 0 for none (polished stone and lacquer are flat: their look is their colour and their shine).
   */
  relief: 0 | 256 | 512;
}

/** The surfaces: 8 woods and a rattan, 8 fabrics, 3 leathers, 2 carpets, a metal, 10 stones, a plaster. */
const SURFACES: SurfaceSpec[] = [
  {key: 'walnut', source: 'polyhaven', id: 'walnut_veneer', tone: 'natural', size: 1.8, relief: 256},
  {key: 'oak', source: 'polyhaven', id: 'oak_veneer_01', tone: 'natural', size: 1.83, relief: 256},
  {key: 'whiteOak', source: 'polyhaven', id: 'white_oak_veneer', tone: 'natural', size: 0.5, relief: 256},
  {key: 'greyOak', source: 'polyhaven', id: 'washed_grey_oak_veneer', tone: 'natural', size: 1, relief: 256},
  {key: 'teak', source: 'polyhaven', id: 'teak_veneer', tone: 'natural', size: 1, relief: 256},
  {key: 'sapele', source: 'polyhaven', id: 'sapele_veneer', tone: 'natural', size: 0.5, relief: 256},
  {key: 'maple', source: 'polyhaven', id: 'white_maple_veneer', tone: 'natural', size: 1, relief: 256},
  {key: 'lacquerWood', source: 'polyhaven', id: 'lacquered_cherry_wood', tone: 'natural', size: 1, relief: 0},
  // garden furniture's synthetic rattan: round strands in a dense weave, one colour (the item's)
  {key: 'rattan', source: 'ambientcg', id: 'Wicker010A', tone: 'neutral', size: 0.25, relief: 512},
  {key: 'linen', source: 'polyhaven', id: 'rough_linen', tone: 'neutral', size: 0.27, relief: 512},
  {key: 'boucle', source: 'ambientcg', id: 'Fabric045', tone: 'neutral', size: 0.3, relief: 512},
  {key: 'velvet', source: 'polyhaven', id: 'velour_velvet', tone: 'neutral', size: 0.28, relief: 256},
  {key: 'woven', source: 'ambientcg', id: 'Fabric030', tone: 'neutral', size: 0.3, relief: 512},
  {key: 'knit', source: 'ambientcg', id: 'Fabric062', tone: 'neutral', size: 0.3, relief: 512},
  {key: 'cotton', source: 'polyhaven', id: 'cotton_jersey', tone: 'neutral', size: 0.26, relief: 256},
  {
    key: 'herringbone',
    source: 'polyhaven',
    id: 'poly_wool_herringbone',
    tone: 'neutral',
    size: 0.27,
    relief: 512,
  },
  {key: 'teddy', source: 'polyhaven', id: 'curly_teddy_natural', tone: 'neutral', size: 0.33, relief: 512},
  {key: 'leather', source: 'polyhaven', id: 'leather_white', tone: 'neutral', size: 0.3, relief: 256},
  {key: 'leatherPebbled', source: 'ambientcg', id: 'Leather026', tone: 'neutral', size: 0.4, relief: 512},
  {key: 'leatherAged', source: 'polyhaven', id: 'brown_leather', tone: 'natural', size: 0.4, relief: 256},
  {key: 'carpet', source: 'ambientcg', id: 'Carpet016', tone: 'neutral', size: 0.5, relief: 512},
  {key: 'carpetLoop', source: 'ambientcg', id: 'Carpet012', tone: 'neutral', size: 0.5, relief: 512},
  {key: 'brushedMetal', source: 'ambientcg', id: 'Metal009', tone: 'neutral', size: 0.5, relief: 256},
  {key: 'marbleWhite', source: 'ambientcg', id: 'Marble012', tone: 'natural', size: 1.5, relief: 0},
  {key: 'marbleCream', source: 'ambientcg', id: 'Marble014', tone: 'natural', size: 1.5, relief: 0},
  {key: 'marbleBlack', source: 'ambientcg', id: 'Marble016', tone: 'natural', size: 1.5, relief: 0},
  {key: 'stoneVeined', source: 'ambientcg', id: 'Marble006', tone: 'natural', size: 1.5, relief: 0},
  {key: 'graniteSalt', source: 'ambientcg', id: 'Granite002A', tone: 'natural', size: 0.6, relief: 0},
  {key: 'graniteGrey', source: 'ambientcg', id: 'Granite005A', tone: 'natural', size: 0.6, relief: 0},
  {key: 'graniteBeige', source: 'ambientcg', id: 'Granite001A', tone: 'natural', size: 0.6, relief: 0},
  {key: 'travertine', source: 'ambientcg', id: 'Travertine009', tone: 'natural', size: 1.2, relief: 0},
  {key: 'terrazzo', source: 'ambientcg', id: 'Terrazzo013', tone: 'natural', size: 0.8, relief: 0},
  {key: 'concrete', source: 'polyhaven', id: 'smooth_concrete_floor', tone: 'neutral', size: 2, relief: 256},
  {key: 'plaster', source: 'polyhaven', id: 'white_plaster_02', tone: 'neutral', size: 1, relief: 256},
];

/** The three maps of a surface as downloaded: its colour, its height, its roughness (JPEG files). */
interface SourceMaps {
  color: string;
  height: string;
  rough: string;
}

/** What surfaces.json keeps of a surface. */
interface SurfaceEntry {
  source: SurfaceSource;
  id: string;
  page: string;
  tone: SurfaceTone;
  size: number;
  /** The colour picture's mean colour in linear light, 0–1: tinting divides by it. */
  mean: [number, number, number];
  /** Whether it has a relief map. */
  relief: boolean;
}

const OUT_DIR = 'assets/surfaces';
const DOWNLOADS = path.join(os.tmpdir(), 'home-twin-surfaces');
const COLOR_PX = 512;
const ROUGH_PX = 128;
const COLOR_QUALITY = 0.72;
const GREY_QUALITY = 0.8;

async function download(url: string, file: string): Promise<void> {
  if (fs.existsSync(file)) return;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
}

/** A Poly Haven texture's 1k JPEG maps. */
async function polyHavenMaps(spec: SurfaceSpec, folder: string): Promise<SourceMaps> {
  const response = await fetch(`https://api.polyhaven.com/files/${spec.id}`);
  const files = (await response.json()) as Record<string, Record<string, Record<string, {url: string}>>>;
  const urlOf = (map: string): string => files[map]['1k'].jpg.url;
  const maps: SourceMaps = {
    color: path.join(folder, 'color.jpg'),
    height: path.join(folder, 'height.jpg'),
    rough: path.join(folder, 'rough.jpg'),
  };
  await download(urlOf('Diffuse'), maps.color);
  await download(urlOf('Displacement'), maps.height);
  await download(urlOf('Rough'), maps.rough);
  return maps;
}

/** An ambientCG material's 1K JPEG maps, from its zip. */
async function ambientCgMaps(spec: SurfaceSpec, folder: string): Promise<SourceMaps> {
  const zip = path.join(folder, 'maps.zip');
  await download(`https://ambientcg.com/get?file=${spec.id}_1K-JPG.zip`, zip);
  const unpacked = path.join(folder, 'maps');
  if (!fs.existsSync(unpacked)) {
    fs.mkdirSync(unpacked);
    execFileSync('unzip', ['-q', '-o', zip, '-d', unpacked]);
  }
  const files = fs.readdirSync(unpacked);
  const fileOf = (suffix: string): string => {
    const name = files.find(file => file.endsWith(`_${suffix}.jpg`));
    if (!name) throw new Error(`${spec.id}: no ${suffix} map`);
    return path.join(unpacked, name);
  };
  return {color: fileOf('Color'), height: fileOf('Displacement'), rough: fileOf('Roughness')};
}

function pageOf(spec: SurfaceSpec): string {
  return spec.source === 'polyhaven'
    ? `https://polyhaven.com/a/${spec.id}`
    : `https://ambientcg.com/view?id=${spec.id}`;
}

/** The page's script: draws one map to a square canvas and gives it back as a WebP data URL (and the mean colour). */
const PROCESS = `
window.processMap = async (url, px, quality, grey, stretch) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, px, px);
  const pixels = context.getImageData(0, 0, px, px);
  const data = pixels.data;
  const toLinear = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  let sum = [0, 0, 0];
  let low = 255;
  let high = 0;
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) sum[c] += toLinear(data[i + c] / 255);
    const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    low = Math.min(low, luma);
    high = Math.max(high, luma);
  }
  const count = data.length / 4;
  const mean = sum.map(value => value / count);
  if (grey) {
    // a neutral surface keeps its light and shade, not its hue: it takes the item's colour whole
    for (let i = 0; i < data.length; i += 4) {
      let luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      if (stretch && high > low) luma = ((luma - low) / (high - low)) * 255;
      data[i] = data[i + 1] = data[i + 2] = luma;
    }
    context.putImageData(pixels, 0, 0);
  }
  return {url: canvas.toDataURL('image/webp', quality), mean};
};
`;

/** The neutral surface's mean colour after it was made grey: its luminance in every channel. */
function greyMean(mean: [number, number, number]): [number, number, number] {
  const luma = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
  return [luma, luma, luma];
}

function writeDataUrl(dataUrl: string, file: string): void {
  fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
}

async function main(): Promise<void> {
  const only = process.argv.slice(2);
  const specs = only.length > 0 ? SURFACES.filter(spec => only.includes(spec.key)) : SURFACES;
  fs.mkdirSync(OUT_DIR, {recursive: true});
  fs.mkdirSync(DOWNLOADS, {recursive: true});
  const manifestFile = path.join(OUT_DIR, 'surfaces.json');
  const manifest: Record<string, SurfaceEntry> = fs.existsSync(manifestFile)
    ? JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
    : {};

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'home-twin-surfaces-chrome-'));
  const chrome = await startChrome(profile, 800, 600);
  const devTools = await connect(chrome.socketUrl);
  try {
    const page = path.join(DOWNLOADS, 'page.html');
    fs.writeFileSync(page, `<!doctype html><script>${PROCESS}</script>`);
    const {targetId} = (await devTools.call('Target.createTarget', {url: `file://${page}`})) as {
      targetId: string;
    };
    const {sessionId} = (await devTools.call('Target.attachToTarget', {targetId, flatten: true})) as {
      sessionId: string;
    };
    await new Promise(resolve => setTimeout(resolve, 1000));
    for (const spec of specs) {
      // by its source as well as its key: a surface given another source downloads that one, not the kept old one
      const folder = path.join(DOWNLOADS, `${spec.key}-${spec.id}`);
      fs.mkdirSync(folder, {recursive: true});
      const maps =
        spec.source === 'polyhaven' ? await polyHavenMaps(spec, folder) : await ambientCgMaps(spec, folder);
      const neutral = spec.tone === 'neutral';
      const run = (file: string, px: number, quality: number, grey: boolean, stretch: boolean) =>
        evaluate<{url: string; mean: [number, number, number]}>(
          devTools,
          sessionId,
          `processMap(${JSON.stringify('file://' + file)}, ${px}, ${quality}, ${grey}, ${stretch})`,
        );
      const color = await run(maps.color, COLOR_PX, COLOR_QUALITY, neutral, false);
      const rough = await run(maps.rough, ROUGH_PX, GREY_QUALITY, true, false);
      writeDataUrl(color.url, path.join(OUT_DIR, `${spec.key}-color.webp`));
      writeDataUrl(rough.url, path.join(OUT_DIR, `${spec.key}-rough.webp`));
      const heightFile = path.join(OUT_DIR, `${spec.key}-height.webp`);
      fs.rmSync(heightFile, {force: true});
      if (spec.relief > 0) {
        const height = await run(maps.height, spec.relief, GREY_QUALITY, true, true);
        writeDataUrl(height.url, heightFile);
      }
      const mean = neutral ? greyMean(color.mean) : color.mean;
      manifest[spec.key] = {
        source: spec.source,
        id: spec.id,
        page: pageOf(spec),
        tone: spec.tone,
        size: spec.size,
        mean: mean.map(value => +value.toFixed(4)) as [number, number, number],
        relief: spec.relief > 0,
      };
      console.log(spec.key, spec.id);
    }
  } finally {
    devTools.close();
    await chrome.stop();
  }
  const ordered = Object.fromEntries(
    SURFACES.filter(spec => manifest[spec.key]).map(spec => [spec.key, manifest[spec.key]]),
  );
  fs.writeFileSync(manifestFile, JSON.stringify(ordered, null, 1) + '\n');
  const credits = [
    '# Surfaces',
    '',
    'Photo-scanned materials, all CC0 (public domain): made smaller by `tools/fetch-surfaces.ts`.',
    '',
    '| Surface | Source |',
    '|---|---|',
    ...Object.entries(ordered).map(([key, entry]) => `| ${key} | [${entry.id}](${entry.page}) |`),
    '',
  ];
  fs.writeFileSync(path.join(OUT_DIR, 'SOURCES.md'), credits.join('\n'));
}

await main();
