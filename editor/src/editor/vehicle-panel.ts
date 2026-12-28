import {markerArea, markerDialog, type SceneMarker} from './scene-markers.ts';
import {t} from '../i18n/i18n.ts';
import {vehicleFields, vehicleState} from '../core/vehicle.ts';
import type {VehicleState} from '../core/vehicle.ts';
import type {VehicleLinks, Point} from '../core/types.ts';
import {yardLevel, plantModel} from '../core/yard.ts';
import {zOf} from '../core/catalog.ts';
import {vehicleLabels, vehicleReadings, vehicleNames} from './vehicle-links.ts';
import type {LookEditor} from './editor-types.ts';
import {esc, find} from './ui.ts';

interface Car {
  id: string;
  at: Point;
  base: number;
  height: number;
  depth: number;
  rotation: number;
  links: VehicleLinks;
  name: string;
}

// A plot car is seen from outside, a garage car on its floor. Both use the
// same ids as the meshes, so the badge also works under a carport roof.
function carsOnView(ed: LookEditor): Car[] {
  const cars: Car[] = [];
  if (ed.view.outsideViewOn()) {
    for (const plant of ed.plan.yard?.plants ?? []) {
      if (plant.model !== 'car' || !plant.vehicle) continue;
      const model = plantModel(plant);
      if (!model) continue;
      cars.push({
        id: 'yard:' + plant.id,
        at: plant.point,
        base: yardLevel(ed.plan),
        height: model.h * plant.scale,
        depth: model.d * plant.scale,
        rotation: plant.rotation,
        links: plant.vehicle,
        name: plant.name?.trim() || '',
      });
    }
  } else if (!ed.wholeHome?.()) {
    for (const item of ed.plan.furniture) {
      if (item.model !== 'car' || !item.vehicle) continue;
      cars.push({
        id: item.id,
        at: [item.x, item.y],
        base: zOf(item),
        height: item.h,
        depth: item.d,
        rotation: item.rot ?? 0,
        links: item.vehicle,
        name: typeof item.name === 'string' ? item.name.trim() : '',
      });
    }
  }
  const names = vehicleNames(cars, ed.ha);
  return cars.map((car, index) => ({...car, name: names[index]}));
}

interface VehiclePanel {
  sync(): SceneMarker[];
  open(id: string): boolean;
  close(): void;
}

export function vehiclePanel(ed: LookEditor, wrap: HTMLElement, interactive: () => boolean): VehiclePanel {
  const parked = new Map<string, Car>();
  const dialog = markerDialog(
    wrap,
    'car-title',
    `<div class="vehicle-battery"><i></i></div><dl></dl>
    <button class="device-control"></button><p role="status"></p>`,
    close,
  );
  const control = find<HTMLButtonElement>(dialog, '.device-control');
  const status = find(dialog, 'p');
  const battery = find(dialog, '.vehicle-battery');
  const list = find(dialog, 'dl');
  let selected: Car | undefined;
  let pending = false;
  const read = (car: Car): VehicleState => vehicleState(car.links, id => ed.ha.entity(id));
  function close(): void {
    dialog.close();
    selected = undefined;
  }
  function update(car: Car): void {
    const state = read(car);
    const values = vehicleReadings(state);
    const labels = vehicleLabels();
    find(dialog, 'h2').textContent = car.name;
    const rows = vehicleFields.filter(
      key =>
        (car.links[key] || (key === 'charging' && car.links.power)) &&
        !(key === 'remaining' && state.charging === false),
    );
    const html = rows
      .map(key => `<div><dt>${esc(labels[key])}</dt><dd>${esc(values[key] ?? t('Unavailable'))}</dd></div>`)
      .join('');
    if (list.innerHTML !== html) list.innerHTML = html;
    battery.hidden = state.battery === null;
    find(battery, 'i').style.width = (state.battery ?? 0) + '%';
    control.hidden = !car.links.control;
    control.disabled = pending || state.control === null || state.home === false;
    control.textContent = state.control ? t('Stop charging') : t('Start charging');
    control.title = car.links.control ?? '';
  }
  control.onclick = async () => {
    const car = selected;
    const id = car?.links.control;
    if (!car || !id?.startsWith('switch.') || pending) return;
    const state = read(car);
    if (state.control === null || state.home === false) return;
    status.textContent = '';
    pending = true;
    control.disabled = true;
    const sent = await ed.ha
      .call('switch', state.control ? 'turn_off' : 'turn_on', {entity_id: id})
      .catch(() => false);
    pending = false;
    if (selected?.links.control === id && !sent) status.textContent = t('No response');
    if (selected) update(selected);
  };
  function open(id: string): boolean {
    if (!interactive()) return false;
    const car = parked.get(id);
    if (!car || read(car).home === false) return false;
    selected = car;
    status.textContent = '';
    update(car);
    dialog.showModal();
    return true;
  }

  function sync(): SceneMarker[] {
    parked.clear();
    const cars = carsOnView(ed);
    const markers: SceneMarker[] = [];
    for (const car of cars) {
      const state = read(car);
      if (state.home === false) continue;
      parked.set(car.id, car);
      const values = vehicleReadings(state);
      const summary = [
        values.battery,
        values.charging,
        state.charging && values.power,
        state.charging && values.remaining,
        values.range,
      ]
        .filter(Boolean)
        .join(' · ');
      const value =
        values.battery ||
        values.range ||
        values.charging ||
        values.power ||
        values.home ||
        values.control ||
        '—';
      const [x, y] = car.at;
      const area = markerArea(ed, car.at, car.base + car.height);
      const angle = (car.rotation * Math.PI) / 180;
      const samples = [0, 0.32, -0.32].map(distance => ({
        at: [x + Math.sin(angle) * distance * car.depth, y - Math.cos(angle) * distance * car.depth] as Point,
        height: car.base + car.height * (distance === 0 ? 0.94 : 0.52),
      }));
      markers.push({
        key: 'car:' + car.id,
        at: car.at,
        height: car.base + car.height,
        label: [car.name, area.name, summary || value].join(' · '),
        symbol: 'car',
        callout: {
          item: car.id,
          name: car.name,
          showName: cars.length > 1,
          value,
          activity: state.charging ? 'bolt' : undefined,
          area,
          samples,
          count: n => t('{0, plural, one {# car} other {# cars}}', n),
        },
        open: () => open(car.id),
      });
    }
    if (selected) {
      const current = parked.get(selected.id);
      if (!current || current.links.control !== selected.links.control) close();
      else {
        selected = current;
        update(selected);
      }
    }
    return markers;
  }
  return {sync, open, close};
}
