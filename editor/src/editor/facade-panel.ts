import {roomCeiling} from '../core/buildings.ts';
import {Mesh, Raycaster, Vector2, Vector3, Plane} from 'three';
import type {Group} from 'three';
import {aimAt, facadeItems, placement, fitsFacade} from '../core/facade.ts';
import {FACADES, facadeSignal, motionSignal, headAngles} from '../core/facade-spec.ts';
import {ceilingOf, STOREY_SLAB} from '../core/geometry.ts';
import {fmtLen} from '../core/units.ts';
import {storeysOf, storeyAsPlan, shownStorey, withStoreyShown} from '../core/storeys.ts';
import {makeObject} from '../core/furniture3d.ts';
import {t} from '../i18n/i18n.ts';
import {el, esc} from './ui.ts';
import {icon} from './icons.ts';
import {listDrag} from './list-drag.ts';
import type {FacadeLight, Point} from '../core/types.ts';
import type {Editor} from './editor-types.ts';

// A front elevation for each fitting. The amber shapes indicate the direction of the light.
const symbols: Record<string, string> = {
  cylinder:
    '<path d="M25 16 18 1H46L39 16M25 32 18 47H46L39 32" fill="#efbb74"/><rect x="24" y="12" width="16" height="24" rx="5"/><path stroke="#84909b" d="M28 14v20"/>',
  cube: '<path d="m26 16-14-14h40L38 16M26 32 12 46h40L38 32" fill="#efbb74"/><rect x="20" y="13" width="24" height="22" rx="3"/>',
  blade:
    '<rect x="26" y="3" width="12" height="42" rx="5"/><rect x="29" y="6" width="6" height="36" rx="3" fill="#ffdc9a"/>',
  coach:
    '<path d="m32 2 16 13-5 22-11 9-11-9-5-22z"/><path fill="#ffdc9a" d="M20 17h10v17h-7zm14 0h10l-3 17h-7z"/>',
  spot: '<path fill="#efbb74" d="M24 22 9 42l30 4-5-19z"/><g transform="rotate(24 32 20)"><rect x="23" y="5" width="18" height="24" rx="4"/><ellipse cx="32" cy="27" rx="7" ry="3" fill="#ffe4b7"/></g>',
  flood:
    '<path d="M19 25h26v14H19z"/><rect x="11" y="7" width="42" height="28" rx="4"/><rect x="15" y="11" width="34" height="20" rx="2" fill="#ffdc9a"/>',
  pir: '<rect x="13" y="6" width="38" height="26" rx="4"/><rect x="17" y="10" width="30" height="18" rx="2" fill="#ffdc9a"/><circle cx="32" cy="36" r="8"/><circle cx="32" cy="36" r="5" fill="#b6c3ce"/>',
  twin: '<path d="M24 18h16v19H24z"/><g transform="rotate(-15 18 20)"><rect x="4" y="9" width="25" height="23" rx="4"/><rect x="8" y="13" width="17" height="15" fill="#ffdc9a"/></g><g transform="rotate(15 46 20)"><rect x="35" y="9" width="25" height="23" rx="4"/><rect x="39" y="13" width="17" height="15" fill="#ffdc9a"/></g>',
  wash: '<path fill="#efbb74" d="M19 36 8 3h48L45 36"/><rect x="13" y="32" width="38" height="10" rx="3"/>',
  eaves:
    '<path d="M4 11h56v9H4z"/><path fill="#ffdc9a" d="M6 19h52v4H6z"/><path fill="#efbb74" opacity=".55" d="M6 23h52l5 17H1z"/>',
};

const symbolOf = (id: string): string =>
  `<svg width="28" height="21" viewBox="0 0 64 48" aria-hidden="true" fill="#374350">${symbols[id]}</svg>`;

interface Panel {
  section: HTMLDetailsElement;
  refresh(): void;
  reset(): void;
  tap(x: number, y: number): boolean;
}
type Mode = 'add' | 'move' | 'aim' | 'aim2' | null;
export function facadePanel(ed: Editor): Panel {
  const section = el<HTMLDetailsElement>(
    '<details class="env-section" id="facade-lights" name="home-twin-finishes"></details>',
  );
  const body = el('<div class="facade-panel"></div>');
  const summary = el(
    `<summary>${icon('down', 15)}<b>${esc(t('Facade lighting'))}</b><span></span></summary>`,
  );
  section.append(summary, body);
  let selected = '';
  let kind = '';
  let mode: Mode = null;
  let ghost: Group | null = null;
  let ghostKey = '';
  let night = false;
  let drag: {pointer: number; x: number; y: number; id: string} | null = null;
  const active = (): boolean =>
    section.open && ed.mode.id === 'outside' && !ed.look() && !ed.yardPreview && ed.view.outsideViewOn();
  const all = (): FacadeLight[] => ed.plan.facadeLights ?? [];
  const current = (): FacadeLight | undefined => all().find(light => light.id === selected);
  const canvas = (): HTMLCanvasElement => ed.view.renderer.domElement;
  const button = (label: string, action: () => void): HTMLButtonElement => {
    const node = el<HTMLButtonElement>(`<button type="button" class="chip">${esc(label)}</button>`);
    node.onclick = action;
    return node;
  };
  function clearGhost(): void {
    if (!ghost) return;
    ghost.removeFromParent();
    ghost.traverse(mesh => {
      if (mesh instanceof Mesh) mesh.geometry.dispose();
    });
    ghost = null;
    ed.view.redraw();
  }
  function reset(): void {
    clearGhost();
    drag = null;
    mode = null;
    selected = '';
    kind = '';
    if (night) ed.view.setNight(!!ed.night());
    night = false;
  }
  section.ontoggle = () => {
    if (!section.open) reset();
    if (ed.mode.id === 'outside' && !ed.look()) {
      ed.syncEnvironment();
      refresh();
    }
  };
  function choose(next: Mode, id = selected): void {
    clearGhost();
    selected = id;
    mode = next;
    refresh();
  }
  function save(light: FacadeLight): void {
    clearGhost();
    if (mode === 'add') {
      light.id = crypto.getRandomValues(new Uint32Array(3)).join('-');
      (ed.plan.facadeLights ??= []).push(light);
    } else {
      const existing = current();
      if (!existing) return;
      Object.assign(existing, light);
    }
    selected = light.id;
    mode = null;
    ed.commit();
  }
  function wall(x: number, y: number): FacadeLight | null {
    const hit = ed.view.pick(x, y, 'facade');
    if (!hit) return null;
    const old = mode === 'move' ? current() : undefined;
    return placement(ed.plan, hit, old?.kind ?? kind, old);
  }
  function target(x: number, y: number): {p: Point; height: number} | null {
    const hit = ed.view.pick(x, y, 'facade');
    if (hit) return hit;
    const box = canvas().getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(
      new Vector2((2 * (x - box.left)) / box.width - 1, 1 - (2 * (y - box.top)) / box.height),
      ed.view.camera,
    );
    const ground = storeysOf(ed.plan)
      .filter(f => f.level < shownStorey(ed.plan).level)
      .reduce((z, f) => z - ceilingOf(storeyAsPlan(ed.plan, f.id)) - STOREY_SLAB, 0);
    const point = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -ground), new Vector3());
    return point ? {p: [point.x, -point.z], height: ground} : null;
  }
  function tap(x: number, y: number): boolean {
    if (!active()) return false;
    if (mode === 'add' || mode === 'move') {
      const candidate = wall(x, y);
      if (candidate) save(candidate);
      else ed.banner(t('Choose a clear patch of exterior wall.'));
      return true;
    }
    if (mode === 'aim' || mode === 'aim2') {
      const item = facadeItems(ed.plan, () => null, true).find(f => f.facade.id === selected);
      const hit = target(x, y);
      const angles = item && hit && aimAt(item, hit, mode === 'aim2');
      if (item && angles) save({...item.facade, ...angles});
      else ed.banner(t('Pick a point in front of the light.'));
      return true;
    }
    const hit = ed.view.pick(x, y);
    if (!hit?.item?.startsWith('facade:')) return false;
    choose(null, hit.item.slice(7));
    return true;
  }
  function preview(x: number, y: number): void {
    const candidate = wall(x, y);
    const item = candidate && facadeItems({...ed.plan, facadeLights: [candidate]}, () => null, true)[0];
    if (!item) return clearGhost();
    const key = JSON.stringify([item.facade.kind, item.w, item.color]);
    if (!ghost || key !== ghostKey) {
      clearGhost();
      ghostKey = key;
      ghost = makeObject({...item, z: 0, power: {ok: true, on: true, icon: 'power', lightColor: '#ffe09d'}});
      ghost.traverse(mesh => {
        mesh.raycast = () => {};
      });
      ed.view.scene.add(ghost);
    }
    ghost.position.set(item.x, item.z ?? 0, -item.y);
    ghost.rotation.y = (item.rot * Math.PI) / 180;
    ed.view.redraw();
  }
  // A picture of the grid dragged onto a wall: the fitting is on it while it goes, as it is after a click on the picture.
  const tileDrag = listDrag<string>({
    start: id => void (kind = id),
    move(_id, {clientX, clientY}) {
      if (document.elementFromPoint(clientX, clientY) === canvas()) preview(clientX, clientY);
      else clearGhost();
      return !!ghost;
    },
    drop(id, {clientX, clientY}) {
      if (document.elementFromPoint(clientX, clientY) !== canvas()) return clearGhost();
      kind = id;
      mode = 'add';
      tap(clientX, clientY);
      if (mode) choose(null, ''); // no wall there: the words are said, the pictures stay
    },
    cancel: clearGhost,
    chip: id => symbolOf(id) + `<span>${esc(t(FACADES[id].name))}</span>`,
  });
  addEventListener(
    'keydown',
    event => {
      if (event.key === 'Escape' && tileDrag.cancel()) event.stopImmediatePropagation();
    },
    true,
  );
  // A drag starting on a fitting moves it. A drag on the wall still orbits the house.
  addEventListener(
    'pointerdown',
    event => {
      if (!active() || mode || event.button !== 0 || event.target !== canvas()) return;
      const id = ed.view.pick(event.clientX, event.clientY)?.item;
      if (!id?.startsWith('facade:')) return;
      event.stopImmediatePropagation();
      drag = {pointer: event.pointerId, x: event.clientX, y: event.clientY, id: id.slice(7)};
      canvas().setPointerCapture(event.pointerId);
    },
    true,
  );
  let pending = 0;
  addEventListener(
    'pointermove',
    event => {
      if (!active()) return;
      if (drag?.pointer === event.pointerId) {
        event.stopImmediatePropagation();
        if (!mode && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5) choose('move', drag.id);
      }
      if (mode !== 'move' && mode !== 'add') return;
      cancelAnimationFrame(pending);
      if (event.target !== canvas() || (event.buttons && !drag)) return clearGhost();
      pending = requestAnimationFrame(() => {
        if (active() && (mode === 'move' || mode === 'add')) preview(event.clientX, event.clientY);
      });
    },
    true,
  );
  addEventListener(
    'pointerup',
    event => {
      if (drag?.pointer !== event.pointerId) return;
      event.stopImmediatePropagation();
      const id = drag.id;
      drag = null;
      if (mode === 'move') tap(event.clientX, event.clientY);
      if (mode === 'move' || !mode) choose(null, id);
    },
    true,
  );
  addEventListener(
    'pointercancel',
    event => {
      if (event.pointerId === drag?.pointer) {
        drag = null;
        choose(null);
      }
    },
    true,
  );
  addEventListener('keydown', event => {
    if (active() && event.key === 'Escape' && (mode || selected)) choose(null, mode ? selected : '');
  });
  function settings(light: FacadeLight): void {
    const spec = Object.hasOwn(FACADES, light.kind) ? FACADES[light.kind] : null;
    const item = facadeItems(ed.plan, () => null, true).find(f => f.facade.id === light.id);
    const heading = el('<div class="facade-actions"></div>');
    heading.append(
      button(t('Back'), () => choose(null, '')),
      button(t('Move'), () => choose('move')),
      button(t('Delete'), () => {
        ed.plan.facadeLights = all().filter(f => f !== light);
        if (!ed.plan.facadeLights.length) delete ed.plan.facadeLights;
        selected = '';
        ed.commit();
      }),
    );
    body.append(heading);
    if (!spec) return;
    body.append(el(`<b>${esc(t(spec.name))}</b>`));
    if (!item) {
      body.append(el(`<small>${esc(t('Choose a clear patch of exterior wall.'))}</small>`));
      return;
    }
    function slider(
      field: keyof FacadeLight,
      label: string,
      value: number,
      min: number,
      max: number,
      reading: string | ((shown: number) => string), // the unit after the number, or the whole reading
      factor = 1,
    ): void {
      const line = el(`<label><span>${esc(label)}</span><output></output></label>`);
      const input = el<HTMLInputElement>(
        `<input type="range" data-field="${field}" min="${min}" max="${max}" value="${Math.round(value * factor)}">`,
      );
      const output = line.querySelector('output')!;
      const before = {...light};
      const showReading = (): void => {
        output.textContent =
          typeof reading === 'string' ? input.value + reading : reading(input.valueAsNumber);
      };
      showReading();
      input.oninput = () => {
        showReading();
        Object.assign(light, {[field]: input.valueAsNumber / factor});
        if (field === 'kelvin') delete light.tint;
        ed.update();
      };
      input.onchange = () => {
        if (!fitsFacade(ed.plan, light)) {
          if (before[field] === undefined) delete light[field];
          else Object.assign(light, before);
          ed.banner(t('Choose a clear patch of exterior wall.'));
          refresh();
          ed.update();
          return;
        }
        ed.commit();
      };
      line.append(input);
      body.append(line);
    }
    function color(field: 'body' | 'tint', label: string, value: string): void {
      const line = el(`<label><span>${esc(label)}</span></label>`);
      const input = el<HTMLInputElement>(`<input type="color" value="${esc(value)}">`);
      input.onchange = () => {
        light[field] = input.value;
        ed.commit();
      };
      line.append(input);
      body.append(line);
    }
    function link(field: 'entity' | 'motion', label: string, valid: (id: unknown) => boolean): void {
      const line = el(`<label><span>${esc(label)}</span></label>`);
      const select = document.createElement('select');
      select.dataset.field = field;
      select.add(new Option(t('None'), ''));
      for (const entity of ed.ha.entities().filter(e => valid(e.entity)))
        select.add(new Option(entity.name + ' · ' + entity.entity, entity.entity));
      const saved = light[field];
      if (saved && ![...select.options].some(o => o.value === saved)) select.add(new Option(saved, saved));
      select.value = saved ?? '';
      select.onchange = () => {
        if (select.value) light[field] = select.value;
        else delete light[field];
        ed.commit();
      };
      line.append(select);
      body.append(line);
    }
    const length = (centimetres: number): string => fmtLen(centimetres / 100);
    const high = roomCeiling(withStoreyShown(ed.plan, light.floor), light.room);
    slider(
      'height',
      t('Height above floor'),
      light.height,
      Math.ceil(spec.h * 50) + 1,
      Math.floor((high - spec.h / 2) * 100) - 1,
      length,
      100,
    );
    if (light.kind === 'eaves') slider('span', t('Length'), item.w, 25, 1200, length, 100);
    for (let index = 0; index < spec.heads; index++) {
      const second = index === 1;
      const angles = headAngles(light, second);
      const title = t('Aim in 3D') + (spec.heads === 2 ? ' ' + (index + 1) : '');
      body.append(button(title, () => choose(second ? 'aim2' : 'aim')));
      slider(second ? 'yaw2' : 'yaw', t('Horizontal angle'), angles.yaw, -85, 85, '°');
      slider(second ? 'tilt2' : 'tilt', t('Vertical angle'), angles.tilt, -88, 88, '°');
    }
    if (spec.spread) slider('spread', t('Beam angle'), light.spread ?? spec.spread, 10, 140, '°');
    slider('range', t('Light range'), light.range ?? spec.range, 100, 2000, length, 100);
    slider('intensity', t('Light intensity'), light.intensity ?? 100, 5, 200, '%');
    color('body', t('Body color'), light.body ?? '#30363b');
    link('entity', t('Light or relay'), facadeSignal);
    if (light.kind === 'pir') link('motion', t('Motion'), motionSignal);
    const known = light.entity ? ed.ha.entity(light.entity)?.attributes?.supported_color_modes : [];
    const modes = Array.isArray(known) ? known : [];
    if (!modes?.some(m => m !== 'onoff'))
      slider('brightness', t('Brightness'), light.brightness ?? 100, 1, 100, '%');
    if (!modes?.some(m => !['brightness', 'onoff'].includes(m))) {
      slider('kelvin', t('Color temperature'), light.kelvin ?? 3000, 1800, 7000, ' K');
      color('tint', t('Light color'), light.tint ?? item.power?.lightColor ?? '#ffb16e');
    }
  }
  function refresh(): void {
    summary.querySelector('span')!.textContent = all().length ? String(all().length) : '';
    body.replaceChildren();
    if (!section.open) return;
    const nightButton = button(t('Night preview'), () => {
      night = !night;
      ed.view.setNight(night || !!ed.night());
      refresh();
    });
    nightButton.setAttribute('aria-pressed', String(night));
    body.append(nightButton);
    if (mode) {
      body.append(
        el(
          `<p>${esc(mode === 'aim' || mode === 'aim2' ? t('Pick a point in front of the light.') : t('Choose a clear patch of exterior wall.'))}</p>`,
        ),
        button(t('Cancel'), () => choose(null)),
      );
      return;
    }
    const light = current();
    if (light) return settings(light);
    const grid = el('<div class="facade-grid"></div>');
    for (const [id, spec] of Object.entries(FACADES)) {
      const tile = button(t(spec.name), () => {
        if (tileDrag.endsDrag()) return;
        kind = id;
        choose('add', '');
      });
      tile.dataset.kind = id;
      tile.onpointerdown = event => tileDrag.press(id, event);
      tile.insertAdjacentHTML('afterbegin', symbolOf(id));
      grid.append(tile);
    }
    body.append(grid);
    // A window or a door moved onto a light's place leaves it without one: it is not drawn, and the list says so.
    const hung = new Set(facadeItems(ed.plan, () => null, true).map(item => item.facade.id));
    all().forEach((fixture, i) => {
      const name = Object.hasOwn(FACADES, fixture.kind) ? t(FACADES[fixture.kind].name) : fixture.kind;
      const row = button(i + 1 + ' · ' + name, () => choose(null, fixture.id));
      if (!hung.has(fixture.id))
        row.append(el(`<small>${esc(t('Choose a clear patch of exterior wall.'))}</small>`));
      body.append(row);
    });
  }
  return {section, refresh, reset, tap};
}
