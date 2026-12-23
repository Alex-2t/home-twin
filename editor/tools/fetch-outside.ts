// Makes the views outside the windows of the home seen at eye level (core/outside-view.ts): a garden for a house, a city for a
// flat. node tools/fetch-outside.ts [garden|city] → assets/outside/. From Poly Haven's panoramas (CC0), all round and from 48° below the
// horizon to 40° above it: the sky is cut out, so that our own is behind them by day and by night, and for the night each has
// a picture of the lights there: lamps among the bushes, windows of the houses.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {connect, evaluate, startChrome} from './headless-chrome.ts';

const OUT_DIR = 'assets/outside';
const DOWNLOADS = path.join(os.tmpdir(), 'home-twin-outside');
const PHOTOS = {garden: 'suburban_garden', city: 'portland_landing_pad'};
// the garden's leaves and grass take much more than the city's even walls
const VIEW_QUALITY = {garden: 0.46, city: 0.62};
const LIGHTS_QUALITY = 0.6;

async function photo(id: string): Promise<string> {
  const file = path.join(DOWNLOADS, `${id}.jpg`);
  if (fs.existsSync(file)) return file;
  const response = await fetch(
    `https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/${id}.jpg`,
  );
  if (!response.ok) throw new Error(`${id}: ${response.status}`);
  fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  return file;
}

/** The page's script. Places in the photos are pixels of their 8192 × 4096. */
const MAKE = `
const WIDTH = 4096;
const TOP = 40;
const BOTTOM = -48;
const PER_DEGREE = WIDTH / 360;
const HEIGHT = Math.round((TOP - BOTTOM) * PER_DEGREE);
const rowAt = elevation => (TOP - elevation) * PER_DEGREE;

const canvasOf = (width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.imageSmoothingQuality = 'high';
  return [canvas, context];
};
const loaded = async url => {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
};
// the same places every time the tool is run
let seed = 7;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const between = (low, high) => low + (high - low) * random();
const step = (low, high, value) => {
  const share = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return share * share * (3 - 2 * share);
};
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** A softly blurred copy: what is outside is out of focus. */
const soft = (canvas, pixels) => {
  const [out, context] = canvasOf(canvas.width, canvas.height);
  context.filter = 'blur(' + pixels + 'px)';
  // three times beside itself, so that the ends of the round meet
  for (const shift of [-canvas.width, 0, canvas.width]) context.drawImage(canvas, shift, 0);
  return out;
};

/** The blue sky of the garden's photo out of a piece of it. */
const withoutBlue = (context, x0, y0, width, height, scale) => {
  const pixels = context.getImageData(0, 0, width, height);
  const {data} = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const x = x0 + ((i / 4) % width) * scale;
    const y = y0 + Math.floor(i / 4 / width) * scale;
    if (y > 2070) break;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    let sky = step(38, 80, b - r) * step(60, 90, luma(r, g, b));
    // small clouds low over the trees
    if (y < 1985 && x > 700 && b >= r) sky = Math.max(sky, step(160, 185, luma(r, g, b)));
    data[i + 3] = 255 * (1 - sky);
    // the sky's blue between the leaves
    if (b > g && b - r > 12) data[i + 2] = g * 0.96;
  }
  context.putImageData(pixels, 0, 0);
};

window.makeGarden = async (url, quality, lightsQuality) => {
  const image = await loaded(url);
  const [work, before] = canvasOf(8192, 4096);
  before.drawImage(image, 0, 0);
  // a pole and its wires before the trees: the roof and the trees beside it are put over the pole
  before.drawImage(image, 4648, 1700, 70, 300, 4580, 1700, 70, 300);
  // little orange signs on the fence
  for (const [x, y] of [[3830, 1915], [5722, 1928], [6592, 1965]]) before.drawImage(image, x + 46, y, 36, 36, x, y, 36, 36);
  const [view, context] = canvasOf(WIDTH, HEIGHT);
  const top = 2048 - TOP * (8192 / 360);
  context.filter = 'contrast(1.06) saturate(0.92)';
  context.drawImage(work, 0, top, 8192, HEIGHT * 2, 0, 0, WIDTH, HEIGHT);
  context.filter = 'none';
  withoutBlue(context, 0, top, WIDTH, HEIGHT, 2);
  for (const [x, y, width, height] of [
    [3204, 1500, 1379, 292], [4220, 1759, 190, 106], [4400, 1660, 183, 150], [4570, 1500, 90, 222],
    [4646, 1500, 214, 212], [4860, 1500, 578, 262], [300, 1500, 950, 240], [300, 1740, 950, 85], [3307, 1790, 240, 62],
    [3830, 1790, 330, 68],
  ]) context.clearRect(x / 2, (y - top) / 2, width / 2, height / 2);

  // the night: the garden as its own lamps light it
  const [lights, dark] = canvasOf(WIDTH / 2, HEIGHT / 2);
  dark.fillStyle = '#000';
  dark.fillRect(0, 0, WIDTH / 2, HEIGHT / 2);
  const WARM = [255, 190, 110];
  const lamp = (x, y, radius, [r, g, b], strength, flat = 1) => {
    dark.save();
    dark.globalCompositeOperation = 'lighter';
    dark.translate(x / 4, (y - top) / 4);
    dark.scale(1, flat);
    const glow = dark.createRadialGradient(0, 0, 0, 0, 0, radius / 4);
    for (const [at, share] of [[0, 1], [0.25, 0.62], [0.55, 0.22], [1, 0]])
      glow.addColorStop(at, 'rgba(' + [r, g, b].join(',') + ',' + strength * share + ')');
    dark.fillStyle = glow;
    dark.fillRect(-radius / 4, -radius / 4, radius / 2, radius / 2);
    dark.restore();
  };
  // up into the trees, along the bushes, under the thatched roof
  lamp(1790, 2080, 420, WARM, 0.95);
  lamp(2640, 2010, 640, WARM, 0.75);
  lamp(3150, 2170, 330, WARM, 0.8);
  for (const x of [3480, 3830, 4180]) lamp(x, 2230, 230, WARM, 0.7);
  lamp(4480, 2270, 360, WARM, 0.85);
  lamp(4760, 2150, 330, WARM, 0.85);
  lamp(5270, 2230, 330, WARM, 0.75);
  for (const x of [5560, 5960, 6200, 6660]) lamp(x, 2200, 260, WARM, 0.8);
  lamp(8010, 2200, 560, WARM, 1);
  lamp(180, 2170, 420, WARM, 0.9);
  lamp(1050, 2110, 360, WARM, 0.55);
  // what they light is the garden's own picture
  dark.globalCompositeOperation = 'multiply';
  dark.filter = 'brightness(1.9)';
  const [solid, under] = canvasOf(WIDTH / 2, HEIGHT / 2);
  under.fillStyle = '#000';
  under.fillRect(0, 0, WIDTH / 2, HEIGHT / 2);
  under.drawImage(view, 0, 0, WIDTH / 2, HEIGHT / 2);
  dark.drawImage(solid, 0, 0);
  dark.filter = 'none';
  // the pool, lit from in it, and the neighbours' windows
  dark.globalCompositeOperation = 'lighter';
  dark.filter = 'blur(2px)';
  dark.fillStyle = 'rgba(40,205,225,0.9)';
  dark.beginPath();
  for (const [x, y] of [[7040, 2170], [7300, 2146], [7500, 2142], [7490, 2160], [7180, 2182]]) dark.lineTo(x / 4, (y - top) / 4);
  dark.fill();
  dark.fillStyle = 'rgba(255,196,120,0.95)';
  for (const [x, y, width, height] of [
    [7330, 1970, 150, 62], [7500, 1972, 60, 60], [4370, 1922, 90, 16], [4500, 1914, 110, 16], [5150, 1980, 100, 20], [5300, 1980, 100, 20],
  ]) dark.fillRect(x / 4, (y - top) / 4, width / 4, height / 4);
  dark.filter = 'none';
  lamp(7270, 2160, 330, [60, 200, 220], 0.35, 0.5);
  // the lawn close by is more out of focus than the bushes
  const near = soft(view, 2.2);
  const fade = near.getContext('2d');
  fade.globalCompositeOperation = 'destination-in';
  const lawn = fade.createLinearGradient(0, rowAt(-12), 0, rowAt(-22));
  lawn.addColorStop(0, 'transparent');
  lawn.addColorStop(1, '#000');
  fade.fillStyle = lawn;
  fade.fillRect(0, 0, WIDTH, HEIGHT);
  const made = soft(view, 0.7);
  made.getContext('2d').drawImage(near, 0, 0);
  return {
    view: made.toDataURL('image/webp', quality),
    lights: soft(lights, 0.8).toDataURL('image/webp', lightsQuality),
  };
};

window.makeCity = async (url, gardenUrl, quality, lightsQuality) => {
  const image = await loaded(url);
  // the houses round a parking lot, without the one being built with its crane; made smaller, they stand further off, half
  // way round, and once more turned over: where the halves meet is the open sky
  const PIECES = [[5080, 3112], [0, 3480]];
  const across = PIECES.reduce((sum, [, width]) => sum + width, 0);
  const scale = WIDTH / 2 / across;
  const [half, one] = canvasOf(WIDTH / 2, HEIGHT);
  one.filter = 'contrast(1.12) saturate(1.2)';
  let x = 0;
  for (const [from, width] of PIECES) {
    const above = rowAt(0) / scale;
    one.drawImage(image, from, 2048 - above, width, above + 250, x, 0, width * scale, (above + 250) * scale);
    x += width * scale;
  }
  one.filter = 'none';
  // the sky: all that is as light and as even as it is, from the top down to the houses
  const pixels = one.getImageData(0, 0, WIDTH / 2, HEIGHT);
  const {data} = pixels;
  const width = WIDTH / 2;
  const light = i => luma(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  const sky = new Uint8Array(width * HEIGHT);
  const waiting = [];
  for (let i = 0; i < width; i++) {
    sky[i] = 1;
    waiting.push(i);
  }
  const lowest = Math.floor(rowAt(0.35)) * width;
  while (waiting.length) {
    const at = waiting.pop();
    const here = light(at);
    for (const next of [at - 1, at + 1, at - width, at + width]) {
      if (next < 0 || next >= lowest || sky[next]) continue;
      if (Math.abs(light(next) - here) > 7 || light(next) < 118) continue;
      if (light(next) < 165 && data[next * 4] > data[next * 4 + 2] + 4) continue;
      sky[next] = 1;
      waiting.push(next);
    }
  }
  for (let i = 0; i < sky.length; i++) if (sky[i]) data[i * 4 + 3] = 0;
  // the edge a pixel in: no light rim of the photo's sky
  for (let i = width; i < sky.length - width; i++)
    if (!sky[i] && (sky[i - 1] || sky[i + 1] || sky[i - width] || sky[i + width])) data[i * 4 + 3] = 90;
  one.putImageData(pixels, 0, 0);

  const [view, context] = canvasOf(WIDTH, HEIGHT);
  context.drawImage(half, 0, 0);
  context.save();
  context.translate(WIDTH, 0);
  context.scale(-1, 1);
  context.drawImage(half, 0, 0);
  context.restore();
  const houses = context.getImageData(0, 0, WIDTH, HEIGHT);

  // under them the tops of the trees of a park, seen from the eighth floor: the garden's trees, thousands of them
  const garden = await loaded(gardenUrl);
  const leavesOf = [[1500, 1740, 570, 330], [2068, 1262, 1110, 690], [6411, 1716, 335, 270], [1280, 1690, 260, 290], [5450, 1600, 250, 200]].map(
    ([x0, y0, across, tall]) => {
      const [tree, leaves] = canvasOf(Math.round(across / 2), Math.round(tall / 2));
      leaves.drawImage(garden, x0, y0, across, tall, 0, 0, tree.width, tree.height);
      withoutBlue(leaves, x0, y0, tree.width, tree.height, 2);
      // greener than against the light: from above one sees their lit side
      const pixels = leaves.getImageData(0, 0, tree.width, tree.height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const green = pixels.data[i + 1];
        pixels.data[i] = Math.max(pixels.data[i] * 0.86, green * 0.76);
        pixels.data[i + 2] = Math.min(pixels.data[i + 2], green * 0.46);
      }
      leaves.putImageData(pixels, 0, 0);
      // round below too
      leaves.globalCompositeOperation = 'destination-in';
      leaves.translate(tree.width / 2, tree.height / 2);
      leaves.scale(1, tree.height / tree.width);
      const round = leaves.createRadialGradient(0, 0, 0, 0, 0, tree.width / 2);
      round.addColorStop(0.72, '#000');
      round.addColorStop(1, 'transparent');
      leaves.fillStyle = round;
      leaves.fillRect(-tree.width, -tree.width, tree.width * 2, tree.width * 2);
      return tree;
    },
  );
  // each darker and lighter, large and small: made once, not for every place it is put
  const trees = leavesOf.map(tree =>
    [1, 0.5, 0.25, 0.12].map(size =>
      [0.62, 0.74, 0.86, 1].map(bright => {
        const [made, drawn] = canvasOf(Math.ceil(tree.width * size), Math.ceil(tree.height * size));
        drawn.filter = 'brightness(' + bright * 1.12 + ') saturate(' + between(0.8, 1.1).toFixed(2) + ')';
        drawn.drawImage(tree, 0, 0, made.width, made.height);
        return made;
      }),
    ),
  );
  const HIGH = 27;
  const below = metres => rowAt((-Math.atan(HIGH / metres) * 180) / Math.PI);
  const ground = context.createLinearGradient(0, below(520), 0, HEIGHT);
  ground.addColorStop(0, '#5d6c56');
  ground.addColorStop(0.2, '#4c5c3c');
  ground.addColorStop(1, '#35462b');
  context.fillStyle = ground;
  context.fillRect(0, below(520), WIDTH, HEIGHT);
  // two streets, one near and one further off
  const STREETS = [[62, 74], [188, 206]];
  for (const [near, far] of STREETS) {
    context.fillStyle = '#74777a';
    context.fillRect(0, below(far), WIDTH, below(near) - below(far));
    context.fillStyle = '#a3a39c';
    context.fillRect(0, below(near) - 3, WIDTH, 3);
  }
  const CARS = ['#e9ebee', '#23262b', '#9aa1a8', '#7c1f1f', '#22405f', '#d9d9d4'];
  for (const [near, far] of STREETS) {
    const middle = (near + far) / 2;
    const metre = PER_DEGREE * (180 / Math.PI) / middle;
    for (let at = 0; at < WIDTH; at += metre * between(6, 26)) {
      const lane = near + (far - near) * (random() < 0.5 ? 0.3 : 0.7);
      context.fillStyle = CARS[Math.floor(random() * CARS.length)];
      context.beginPath();
      context.roundRect(at, below(lane) - metre * 0.8, metre * 4.4, metre * 1.2, metre * 0.4);
      context.fill();
    }
  }
  // groves: the trees of a kind stand together, with a clearing here and there
  const grove = (at, metres) => {
    const angle = (at / WIDTH) * 2 * Math.PI;
    const [px, py] = [Math.cos(angle) * metres, Math.sin(angle) * metres];
    return Math.sin(px * 0.055 + 1.3) + Math.sin(py * 0.07 + px * 0.03) + 0.8 * Math.sin((px - py) * 0.12);
  };
  for (let metres = 560; metres > 16; metres *= 0.968) {
    const onStreet = STREETS.some(([near, far]) => metres > near - 5 && metres < far - 1);
    if (onStreet) continue;
    const metre = (PER_DEGREE * 180) / Math.PI / metres;
    for (let at = -8 * metre; at < WIDTH; at += metre * between(3.4, 9)) {
      const kind = grove(at, metres);
      if (random() < (kind > 1.7 && metres < 330 ? 0.85 : 0.08)) continue;
      const sizes = trees[Math.min(trees.length - 1, Math.max(0, Math.floor((kind + 2.6) * 0.95 + between(-0.8, 0.8))))];
      const across = metre * between(6, 12);
      const size = sizes.findLast(([made]) => made.width >= across) ?? sizes[0];
      const tree = size[Math.floor(random() * size.length)];
      const tall = Math.min(across * 1.05, (across * tree.height) / tree.width) * between(0.9, metres > 300 ? 2.3 : 1.2);
      context.save();
      context.translate(at + across / 2, below(metres) - tall * 0.5 - across * 0.06);
      if (random() < 0.5) context.scale(-1, 1);
      context.drawImage(tree, -across / 2, -tall / 2, across, tall);
      context.restore();
    }
  }
  // the air between: more of it the further off
  context.globalCompositeOperation = 'source-atop';
  const air = context.createLinearGradient(0, 0, 0, HEIGHT);
  const airy = 'rgba(196,204,206,';
  air.addColorStop(0, airy + '0.06)');
  air.addColorStop(rowAt(1) / HEIGHT, airy + '0.2)');
  for (const metres of [420, 250, 150, 90, 50, 27]) air.addColorStop(below(metres) / HEIGHT, airy + (0.36 * (1 - Math.exp(-metres / 210))).toFixed(3) + ')');
  context.fillStyle = air;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.globalCompositeOperation = 'source-over';

  // the night: windows, street lamps, cars
  const [lights, dark] = canvasOf(WIDTH, HEIGHT);
  dark.fillStyle = '#000';
  dark.fillRect(0, 0, WIDTH, HEIGHT);
  dark.globalCompositeOperation = 'lighter';
  const COLORS = [[255, 186, 104], [255, 203, 132], [255, 222, 176], [214, 228, 255]];
  const CELL = [7, 9];
  const trunk = below(330);
  const isHouse = (px, py) => houses.data[(Math.floor(py) * WIDTH + (Math.floor(px) + WIDTH) % WIDTH) * 4 + 3] > 200;
  const rowOn = new Map();
  for (let y = 0; y < trunk; y += CELL[1])
    for (let at = 0; at < WIDTH; at += CELL[0]) {
      if (!isHouse(at, y) || !isHouse(at + CELL[0], y) || !isHouse(at, y + CELL[1]) || !isHouse(at + CELL[0], y - 6)) continue;
      const house = Math.floor(at / 92);
      const key = house + ':' + y;
      // some floors work late, most have a window or two
      if (!rowOn.has(key)) rowOn.set(key, random() < 0.16 ? between(0.5, 0.85) : between(0.03, 0.3));
      if (random() > rowOn.get(key)) continue;
      const pick = random();
      const color = COLORS[pick < 0.4 ? 0 : pick < 0.72 ? 1 : pick < 0.92 ? 2 : 3];
      dark.fillStyle = 'rgba(' + color.join(',') + ',' + between(0.25, 1).toFixed(2) + ')';
      dark.fillRect(at + 1, y + 2, CELL[0] - 2, CELL[1] - 4);
    }
  const glow = (px, py, radius, color, strength) => {
    const round = dark.createRadialGradient(px, py, 0, px, py, radius);
    round.addColorStop(0, 'rgba(' + color + ',' + strength + ')');
    round.addColorStop(0.2, 'rgba(' + color + ',' + strength * 0.45 + ')');
    round.addColorStop(1, 'rgba(' + color + ',0)');
    dark.fillStyle = round;
    dark.fillRect(px - radius, py - radius, radius * 2, radius * 2);
  };
  // far off, where the sky comes down between the houses
  for (let i = 0; i < 900; i++) {
    const px = random() * WIDTH;
    const py = rowAt(between(-2.4, 0.2));
    if (isHouse(px, py - 14)) continue;
    glow(px, py, between(2, 5), random() < 0.7 ? '255,190,110' : '255,236,210', between(0.4, 1));
  }
  for (const [near, far] of STREETS) {
    const metre = (PER_DEGREE * 180) / Math.PI / ((near + far) / 2);
    for (let at = 0; at < WIDTH; at += metre * between(17, 31)) {
      const top = below(near) - metre * between(4, 6);
      glow(at, top, metre * between(5, 7), '255,178,92', 0.6);
      glow(at, top, metre * 1.3, '255,226,180', 1);
    }
    for (let at = 0; at < WIDTH; at += metre * between(14, 60)) {
      const there = random() < 0.5;
      const lane = near + (far - near) * (there ? 0.3 : 0.7);
      for (const side of [0, 1.3])
        glow(at + side * metre, below(lane) - metre * 0.5, metre * 1.5, there ? '255,40,24' : '255,244,220', 1);
    }
  }
  // lamps on the paths among the trees
  for (let i = 0; i < 150; i++) {
    const metres = between(45, 420);
    const metre = (PER_DEGREE * 180) / Math.PI / metres;
    glow(random() * WIDTH, below(metres) - metre * 3, metre * between(5, 9), '255,190,112', 0.5);
  }
  const [glowing, all] = canvasOf(WIDTH / 2, HEIGHT / 2);
  all.drawImage(lights, 0, 0, WIDTH / 2, HEIGHT / 2);
  all.globalCompositeOperation = 'lighter';
  all.globalAlpha = 0.55;
  all.drawImage(soft(lights, 7), 0, 0, WIDTH / 2, HEIGHT / 2);
  return {
    view: soft(view, 0.9).toDataURL('image/webp', quality),
    lights: glowing.toDataURL('image/webp', lightsQuality),
  };
};
`;

function writeDataUrl(dataUrl: string, name: string): void {
  const file = path.join(OUT_DIR, `${name}.webp`);
  fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log(file, (fs.statSync(file).size / 1024).toFixed(0), 'KB');
}

async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, {recursive: true});
  fs.mkdirSync(DOWNLOADS, {recursive: true});
  const garden = await photo(PHOTOS.garden);
  const city = await photo(PHOTOS.city);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'home-twin-outside-chrome-'));
  const chrome = await startChrome(profile, 800, 600);
  const devTools = await connect(chrome.socketUrl);
  try {
    const page = path.join(DOWNLOADS, 'page.html');
    fs.writeFileSync(page, `<!doctype html><script>${MAKE}</script>`);
    const {targetId} = (await devTools.call('Target.createTarget', {url: `file://${page}`})) as {
      targetId: string;
    };
    const {sessionId} = (await devTools.call('Target.attachToTarget', {targetId, flatten: true})) as {
      sessionId: string;
    };
    await new Promise(resolve => setTimeout(resolve, 1000));
    const made = (call: string): Promise<{view: string; lights: string}> =>
      evaluate<{view: string; lights: string}>(devTools, sessionId, call);
    const only = process.argv[2];
    const calls = {
      garden: `makeGarden('file://${garden}', ${VIEW_QUALITY.garden}, ${LIGHTS_QUALITY})`,
      city: `makeCity('file://${city}', 'file://${garden}', ${VIEW_QUALITY.city}, ${LIGHTS_QUALITY})`,
    };
    for (const [name, call] of Object.entries(calls)) {
      if (only && only !== name) continue;
      const {view, lights} = await made(call);
      writeDataUrl(view, name);
      writeDataUrl(lights, `${name}-lights`);
    }
  } finally {
    devTools.close();
    await chrome.stop();
  }
  const credits = [
    '# Views outside the windows',
    '',
    'Panoramas of Poly Haven, CC0 (public domain), cut, joined and lit for the night by `tools/fetch-outside.ts`.',
    '',
    '| View | Source |',
    '|---|---|',
    ...Object.entries(PHOTOS).map(([view, id]) => `| ${view} | [${id}](https://polyhaven.com/a/${id}) |`),
    '',
  ];
  fs.writeFileSync(path.join(OUT_DIR, 'SOURCES.md'), credits.join('\n'));
}

await main();
