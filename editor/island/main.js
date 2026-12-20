import {campfire} from './campfire.ts';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import home from '../demo/homes/family-house.ts';
import {dress, daylight} from '../demo/kit.ts';
import {migrate} from '../src/core/plan.ts';
import {storeyAsPlan} from '../src/core/storeys.ts';
import {createView} from '../src/core/scene.ts';
import {planFurniture, planWalls} from '../src/core/plan-scene.ts';
import {root, halo, flush, V, glows, light, textures} from './kit.js';
import {house, windows} from './house.js';
import {landscape} from './land.js';
import {sky, atmosphere} from './sky.js';
import {motion} from './motion.js';

const $ = id => document.getElementById(id);
async function init() {
  const {HA, DEMO, STYLE} = await home();
  const plan = migrate(daylight(HA, dress(DEMO, STYLE)));
  const floors = [plan, storeyAsPlan(plan, 'upper')];
  const renderer = new T.WebGLRenderer({antialias: true, alpha: false});
  document.body.prepend(renderer.domElement);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(33, 1, 0.3, 500);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enablePan = false;
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.08;
  orbit.minPolarAngle = 0.24;
  orbit.maxPolarAngle = 1.77;
  orbit.minDistance = 22;
  orbit.maxDistance = 124;
  const sunlight = new T.DirectionalLight(),
    hemi = new T.HemisphereLight(),
    rim = new T.DirectionalLight();
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 2048);
  Object.assign(sunlight.shadow.camera, {left: -24, right: 24, top: 21, bottom: -21, near: 1, far: 107});
  sunlight.shadow.normalBias = 0.035;
  sunlight.shadow.bias = -0.00023;
  sunlight.shadow.radius = 3;
  rim.position.set(6, 4, -10);
  scene.add(root, sunlight, hemi, rim);
  const chimney = house(floors),
    falls = landscape();
  const flow = motion(falls, chimney);
  const fire = campfire(root, halo);
  flush();
  const paint = sky(renderer, scene),
    air = atmosphere(scene);
  orbit.addEventListener('change', () => {
    dirty = true;
  });
  let dirty = true;
  let mode = 0,
    view = 0,
    interior,
    paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const icons = {
    Sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
    Sunset: 'M2 17h20M5 21h14M6 14a6 6 0 0 1 12 0M12 2v3M2 7l2 2m16 0 2-2',
    Night: 'M20.5 14A9 9 0 0 1 10 3a9.1 9.1 0 1 0 10.5 11ZM18 3v5m-2.5-2.5h5',
    Island: 'M3 11l9-8 9 8M6 9v7h12V9M2 16l10 6 10-6M10 16v-5h4v5',
    Reset: 'M3 10a9 9 0 1 1 2 8M3 4v6h6',
    Pause: 'M8 5v14m8-14v14',
    Play: 'M7 4v16l13-8Z',
    Hide: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  };
  const icon = name =>
    icons[name]
      ? '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="' +
        icons[name] +
        '"/></svg>'
      : '';
  function button(parent, name, action, label = name) {
    const b = document.createElement('button');
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = icon(name) + (parent === 'tools' ? '' : '<span>' + label + '</span>');
    b.onclick = action;
    $(parent).append(b);
    return b;
  }
  function select(id, index) {
    [...$(id).children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
  }
  function setSky(i) {
    dirty = true;
    mode = i;
    select('sky', [1, 0, 2][i]);
    paint(i);
    sunlight.position.set(-23, [15, 37, 19][i], 17);
    sunlight.color.set([0xffbc74, 0xffefd2, 0x92bbff][i]);
    sunlight.intensity = [3.65, 3.1, 1][i];
    hemi.color.set([0xffedf0, 0xe4f6ff, 0xb2beff][i]);
    hemi.groundColor.set([0x9c85ae, 0xc0a698, 0x9272af][i]);
    hemi.intensity = [1.45, 1.73, 0.96][i];
    rim.color.set([0xffce8c, 0xfff1ca, 0xbebaff][i]);
    rim.intensity = [1.72, 0.61, 1.34][i];
    windows([0xffb850, 0x638594, 0xffbb65][i]);
    light.color.set([0xffdf90, 0xaeaa92, 0xffda82][i]);
    glows.forEach(o => (o.material.opacity = [0.78, 0, 1][i]));
    renderer.shadowMap.needsUpdate = true;
  }
  function show(i) {
    if (i === view) return;
    dirty = true;
    view = i;
    select('views', i);
    document.body.classList.toggle('indoors', !!i);
    if (!i) {
      interior?.pause();
      return;
    }
    interior ??= createView($('inside'));
    interior.resume();
    interior.reframe();
    const floor = floors[i - 1],
      {g, ops} = planWalls(floor);
    interior.set(g, floor.rooms, ops);
    interior.setFurniture(planFurniture(floor, {open: new Map()}));
    interior.setLights(floor.lights, floor.rooms);
    interior.home();
  }
  function reset() {
    dirty = true;
    const distance = Math.max(56, 83 / camera.aspect);
    orbit.target.set(4.8, -0.53, 0);
    camera.position.copy(orbit.target).addScaledVector(V(0.44, 0.29, 0.88).normalize(), distance);
    orbit.update();
  }
  function size() {
    renderer.setPixelRatio(Math.min(1.85, devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    orbit.maxDistance = Math.max(124, 98 / camera.aspect);
    reset();
    setSky(mode);
  }
  function pause() {
    $('pause').innerHTML = icon(paused ? 'Play' : 'Pause');
    $('pause').title = paused ? 'Play' : 'Pause';
    $('pause').setAttribute('aria-label', $('pause').title);
  }
  for (const i of [1, 0, 2])
    button('sky', ['Sunset', 'Sun', 'Night'][i], () => setSky(i), ['Sunset', 'Day', 'Night'][i]);
  ['Island', 'Floor 1', 'Floor 2'].forEach((name, i) => button('views', name, () => show(i)));
  button('tools', 'Reset', () => (view ? interior.home() : reset()), 'Reset camera');
  button('tools', 'Pause', () => {
    paused = !paused;
    pause();
  }).id = 'pause';
  const hide = () => document.body.classList.toggle('hidden');
  button('tools', 'Hide', hide, 'Hide controls · H · Tap to restore');
  window.addEventListener('pointerdown', () => {
    if (document.body.classList.contains('hidden')) hide();
  });
  window.addEventListener('keydown', e => {
    if (e.key === 'h' || e.key === 'H') hide();
    if (e.key === 'Escape') document.body.classList.remove('hidden');
  });
  window.addEventListener('resize', size);
  select('views', 0);
  pause();
  size();
  let t = 0,
    last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (view || now - last < 1000 / 45) return;
    if (!paused) t += Math.min(0.05, (now - last) / 1000);
    last = now;
    const changed = orbit.update();
    if (paused && !changed && !dirty) return;
    dirty = false;
    draw(t);
  }
  function draw(t) {
    const bob = 0.19 * Math.sin(t * 0.85);
    root.position.y = bob;
    sunlight.position.y = [15, 37, 19][mode] + bob;
    sunlight.target.position.y = bob;
    sunlight.target.updateMatrixWorld();
    flow(t, undefined, mode === 1 ? 1 : 0, mode === 2 ? 1 : 0);
    fire(t, mode === 1 ? 1 : 0, 0, false);
    air(t, mode);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
  await Promise.all(textures);
  dirty = true;
  $('loading').style.opacity = 0;
  setTimeout(() => ($('hint').style.opacity = 0), 6500);
}
init().catch(e => {
  console.error(e);
  $('loading').textContent = e.message;
});
