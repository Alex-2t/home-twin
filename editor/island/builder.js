import {garlands} from './garlands.ts';
import {campfire} from './campfire.ts';
import {chimney} from './chimney.js';
// Scenery and temporary finishes around Home Twin’s live building.
import * as T from 'three';
import {takeIsland, halo, flush, resetSeed, textures, stone, leaves, mossy} from './kit.js';
import {seasons} from './seasons.js';
import {landscape} from './land.js';
import {timber} from './trim.js';
import {islandFootprint} from './framing.ts';
import {chaletFinishes} from './finishes.ts';
import {islandCache} from './cache.js';
import {precipitation} from './precipitation.js';
import {motion} from './motion.js';
import {sky, atmosphere} from './sky.js';
import {travelers} from './travelers.js';
import {festiveFlights} from './sleigh.ts';

export function makeIsland(view, getPlan, currentSky, budget) {
  const group = new T.Group();
  const effects = new T.Group();
  const flowing = new T.Group();
  const cache = islandCache(view, effects);
  resetSeed();
  const trees = [];
  const flow = motion(landscape(true, trees), null, flowing);
  flush();
  const {root, light, glows} = takeIsland();
  // Birds and the herd share the same distant plane, in units of visible sky height.
  const horizon = new T.Group();
  effects.add(horizon, flowing);
  const air = atmosphere(flowing, horizon);
  const flights = festiveFlights(horizon);
  const shower = precipitation(effects);
  group.add(root, effects);
  const paint = sky(view.renderer, effects);
  const foundation = new T.Mesh(new T.BoxGeometry(), stone);
  foundation.receiveShadow = true;
  group.add(foundation);
  group.traverse(o => {
    o.raycast = () => {};
  });
  const ready = Promise.allSettled(textures).then(() => view.redraw());
  const facades = {N: new T.Group(), E: new T.Group(), S: new T.Group(), W: new T.Group()};
  const lights = garlands(flowing, effects, trees);
  const dress = timber(facades, lights.fit);
  group.add(...Object.values(facades));
  const canopy = root.children.find(o => o.material === leaves).geometry;
  const outcrops = root.children.filter(
    o => o.isInstancedMesh && (o.material === mossy || o.material === stone),
  );
  const season = seasons(root);
  const smoke = chimney(effects);
  const fire = campfire(flowing, halo);
  const finishes = chaletFinishes();
  let nightStart = 0;
  let herd, previous, previousSky, lastWidth, lastHeight, lastInset;

  return {
    ready,
    group,
    effects,
    cache,
    get ambientFps() {
      return budget().fps;
    },
    facades,
    finishes,
    fit(box, ground, apart) {
      const plan = getPlan();
      const footprint = islandFootprint(plan, box, apart);
      const {x, z} = footprint.getCenter(new T.Vector3());
      const size = footprint.getSize(new T.Vector3());
      const sx = Math.max(0.62, size.x / 14.25, size.z / 13.8);
      const sz = Math.max(0.6, size.z / 9.45, sx * 0.68);
      const scale = Math.max(sx, sz);
      const sy = (sx + sz) * 0.5;
      const y = ground - 0.52 * sy;
      root.position.set(x, y, z);
      root.scale.set(sx, sy, sz);
      flowing.position.copy(root.position);
      flowing.scale.copy(root.scale);
      foundation.position.set(x, ground - 0.33 * sy, z);
      foundation.scale.set(14.48 * sx, 0.68 * sy, 9.56 * sz);
      const house = !!plan.roof;
      dress(plan, house, apart);
      const h = Math.max(house ? 10 : 8, (box.max.y - ground) / scale);
      return {
        t: [x + 4.4 * sx, y + ((h - 10) * sy) / 2, z],
        theta: house ? 0.48 : 0.31,
        phi: house ? 1.21 : 0.73,
        fit: [19.95 * sx + Math.max(0, sz - sx) * 5, Math.max(12.6 * sz, (h * scale + 15 * sy) / 2)],
      };
    },
    draw(seconds, night, width, height, insetBottom, lift, interior) {
      if (!width || !height) return;
      const visibleHeight = Math.max(1, height - insetBottom);
      const skyNow = currentSky();
      const {dream, darkness, daylight} = skyNow;
      smoke(finishes.roof, skyNow, seconds);
      season(skyNow);
      finishes.weather(skyNow.ground);
      const mode = night ? 2 : daylight < 0.5 ? 0 : 1;
      const quality = budget();
      const rain = skyNow.weather.precipitation * (1 - skyNow.weather.snow);
      fire(seconds, daylight, rain, quality.fps <= 20);
      if (quality !== previous) {
        canopy.setDrawRange(0, 3 * Math.floor((canopy.index.count * quality.foliage) / 3));
        for (const o of outcrops) o.castShadow = quality.shadows;
      }
      if (
        quality !== previous ||
        previousSky?.daylight !== daylight ||
        previousSky.darkness !== darkness ||
        previousSky.dawn !== skyNow.dawn ||
        previousSky.weather.cover !== skyNow.weather.cover ||
        previousSky.weather.fog !== skyNow.weather.fog ||
        previousSky.dream !== dream ||
        previousSky.night !== night ||
        width !== lastWidth ||
        height !== lastHeight ||
        insetBottom !== lastInset
      ) {
        if (dream && !previousSky?.dream) nightStart = seconds;
        previous = quality;
        previousSky = skyNow;
        lastWidth = width;
        lastHeight = height;
        lastInset = insetBottom;
        const background = paint(mode, width, visibleHeight, dream, quality.sky, height, skyNow);
        if (dream && !herd) {
          herd = travelers(background);
          horizon.add(herd.group);
        }
        if (herd) herd.group.visible = dream;
        light.color.set(night ? 0xffcd74 : 0xffdd85);
        for (const o of glows) {
          o.visible = daylight < 1;
          o.material.opacity = 1 - daylight;
        }
      }
      flow(seconds, quality.spray, daylight, darkness);
      const camera = view.camera;
      // Project onto the open part of the panorama. The light stays fixed in world space on orbit.
      const right = camera.matrixWorld.elements;
      const [east, up, south] = skyNow.light.direction;
      const across = east * right[0] + south * right[2];
      // The editor covers the left edge, while the dashboard covers the right.
      const inset = -(camera.left + camera.right) / (camera.right - camera.left);
      const x = Math.max(0, inset) + (0.5 + 0.397 * across) * (1 - Math.abs(inset));
      const y = insetBottom > 0 ? 0.54 + 0.16 * Math.sqrt(up) : 0.696 + 0.193 * Math.sqrt(up);
      paint.orb(x, y, skyNow);
      const span = (camera.top - camera.bottom) / camera.zoom;
      lights.draw(
        skyNow.garlands,
        seconds,
        daylight,
        interior,
        (height * view.renderer.getPixelRatio()) / span,
        finishes.roof,
      );
      horizon.quaternion.copy(camera.quaternion);
      horizon.position
        .set(
          (camera.left + camera.right) / 2 - (span * width) / height / 2,
          (camera.top + camera.bottom) / 2 + span * (0.5 - visibleHeight / height - lift / 2),
          -160,
        )
        .applyQuaternion(camera.quaternion)
        .add(camera.position);
      horizon.scale.setScalar((span * visibleHeight) / height);
      shower(seconds, skyNow.weather, darkness, width / height, quality.drops, interior);
      air(seconds, mode, quality.mist, width / visibleHeight, insetBottom > 0, skyNow);
      flights(seconds, skyNow.sleigh, width / visibleHeight, insetBottom > 0, inset > 0, skyNow.weather.fog);
      if (dream) {
        const editing = inset > 0;
        herd.draw(
          editing ? seconds - nightStart : seconds,
          width,
          height,
          visibleHeight,
          quality.herd,
          darkness,
          editing,
          skyNow.weather.fog,
        );
      }
    },
  };
}
