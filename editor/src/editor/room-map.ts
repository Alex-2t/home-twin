import {
  groupReadings,
  floorLayers,
  mapMetrics,
  type MapMetric,
  type MapTemperature,
  type FloorReadings,
} from '../core/room-map.ts';
import {ceilingOf, labelPoint} from '../core/geometry.ts';
import {roomHeights} from '../core/buildings.ts';
import type {RoomLight} from '../core/room-tint.ts';
import {placeReadings, fitsReading} from '../core/marker-layout.ts';
import type {Point} from '../core/types.ts';
import {icon} from '../look/icons.ts';
import {t} from '../i18n/i18n.ts';
import type {LookEditor} from './editor-types.ts';
import {el, esc, find} from './ui.ts';
import {markerDialog, positionMarker, protectControls} from './scene-markers.ts';
import {climateReading, differenceText, layerOptions, layerPanel, type NamedRoom} from './layer-panel.ts';
import {comfortDialog, readLayers, saveLayers} from './layer-preferences.ts';

const RESTORE_DELAY_MS = 150;
const RESTORE_MARGIN_PX = 4;
interface ReadingPin {
  button: HTMLButtonElement;
  line: HTMLElement;
  point: Point;
  polygon: Point[];
  displaced: boolean;
  fitsSince?: number;
}

type RoomDetails = (id: string, temperature?: MapTemperature) => string;

interface MapPanel {
  button(): string;
  sync(available: boolean, rooms: () => NamedRoom[], details: RoomDetails): void;
  toggle(): void;
  active(): boolean;
  openRoom(id: string): void;
  close(): void;
}

export function roomMap(
  ed: LookEditor,
  wrap: HTMLElement,
  sidebar: HTMLElement,
  refresh: () => void,
  coveredRight: () => number,
): MapPanel {
  const title = esc(t('Layers'));
  const options = layerOptions();
  const panel = el('<div class="room-map" hidden><div class="map-values scene-markers"></div></div>');
  wrap.append(panel);
  const values = find(panel, '.map-values');
  const shortcuts = el(`<div class="climate-switch" role="group" aria-label="${title}" hidden></div>`);
  const quickLayers = mapMetrics.map(metric => {
    const [name, symbol] = options[metric];
    const button = el<HTMLButtonElement>(`<button type="button">${icon(symbol)}${esc(name)}</button>`);
    button.onclick = () => choose(metric);
    shortcuts.append(button);
    return {button, metric};
  });
  panel.append(shortcuts);
  const dialog = markerDialog(wrap, 'layer-title', '<div class="layer-details"></div>', closeRoom);
  dialog.classList.add('layer-dialog');
  const content = find(dialog, '.layer-details');
  const ranges = comfortDialog(wrap, comfort => {
    prefs.comfort = comfort;
    saveLayers(storage, prefs);
    refresh();
  });
  const controls = layerPanel(sidebar, values, {
    demo: !!ed.ha?.demo,
    openRoom,
    choose,
    close: toggle,
    filter: () => {
      prefs.deviationsOnly = !prefs.deviationsOnly;
      saveLayers(storage, prefs);
      refresh();
    },
    settings: () => {
      const data = layers.get('t');
      if (data)
        ranges.open(
          prefs.comfort,
          data.fahrenheit,
          [...layers.keys()],
          data.fromHome ? 'Home Assistant' : ed.ha?.demo ? t('Demo') : t('Sensors'),
        );
    },
    history: entity => ed.ha?.history?.(entity) ?? [],
  });
  let storage = 'home-twin:layers:' + (ed.plan.id ?? 'default');
  let prefs = readLayers(storage);
  let layers = new Map<MapMetric, FloorReadings>();
  let offered = false;
  let shown: MapMetric | undefined;
  let current: NamedRoom[] = [];
  let details: RoomDetails = () => '';
  let selected: string | undefined;
  let pins = new Map<string, ReadingPin>();
  let restoreTimer = 0;
  let previous = '';
  let previousDetails = '';
  let place: () => void = () => {};
  ed.view.onDrawn(() => place());

  function closeRoom(): void {
    const wasOpen = dialog.open;
    dialog.close();
    selected = undefined;
    previousDetails = '';
    content.replaceChildren();
    if (wasOpen && shown) updateMap(shown);
  }
  function drawRoom(): void {
    if (!selected) return;
    const room = current.find(r => r.id === selected);
    if (!room) return closeRoom();
    find(dialog, 'h2').textContent = room.short;
    const html = details(room.id, layers.get('t')?.rooms.get(room.id)?.temperature);
    if (!html) return closeRoom();
    if (html === previousDetails) return;
    previousDetails = html;
    content.innerHTML = html;
  }
  function openRoom(id: string): void {
    if (!shown || !pins.has(id)) return;
    selected = id;
    drawRoom();
    if (selected) {
      dialog.showModal();
      updateMap(shown);
    }
  }
  function close(): void {
    if (!shown) return;
    shown = undefined;
    closeRoom();
    ranges.close();
    previous = '';
    clearTimeout(restoreTimer);
    restoreTimer = 0;
    controls.hide();
    panel.hidden = true;
    values.replaceChildren();
    pins.clear();
    place = () => {};
    ed.view.setRoomMap(null);
    ed.insets3d?.();
  }
  function toggle(): void {
    if (dialog.open) return closeRoom();
    if (controls.dismissMenu()) return;
    prefs.enabled = !shown;
    saveLayers(storage, prefs);
    refresh();
  }
  function choose(metric: MapMetric): void {
    if (!layers.has(metric)) return;
    prefs.metric = metric;
    saveLayers(storage, prefs);
    refresh();
  }
  // A layer absent on this floor does not replace the viewer's saved choice.
  function sync(available: boolean, rooms: () => NamedRoom[], renderDetails: RoomDetails): void {
    const storageKey = 'home-twin:layers:' + (ed.plan.id ?? 'default');
    if (storageKey !== storage) {
      close();
      storage = storageKey;
      prefs = readLayers(storage);
    }
    current = available && prefs.enabled ? rooms() : [];
    details = renderDetails;
    offered = available;
    if (!offered || !prefs.enabled) return close();
    layers = floorLayers(current, ed.sensorCtx(), prefs.comfort);
    const metric = prefs.metric;
    const data = layers.get(metric);
    if (!data) return close();
    if (selected && (!data.rooms.has(selected) || shown !== metric)) closeRoom();
    shown = metric;
    drawRoom();
    controls.show(metric, layers, current, prefs.deviationsOnly);
    shortcuts.hidden = false;
    for (const item of quickLayers) {
      item.button.setAttribute('aria-pressed', String(metric === item.metric));
    }
    if (panel.hidden) {
      panel.hidden = false;
      ed.insets3d?.();
    }
    updateMap(metric);
  }
  function updateMap(metric: MapMetric): void {
    const data = layers.get(metric);
    if (!data) return;
    const signature = JSON.stringify([
      metric,
      prefs.deviationsOnly,
      selected,
      [...data.rooms],
      current.map(r => [r.id, r.short]),
      ceilingOf(ed.plan),
      ed.plan.buildings?.map(b => [b.floor, b.room, b.height]),
      ed.plan.rooms.map(r => [r.polygon, r.wt, r.rail]),
    ]);
    if (signature === previous) return;
    previous = signature;
    drawPins(metric, data);
  }

  function createPin(id: string): Pick<ReadingPin, 'button' | 'line'> {
    const button =
      el<HTMLButtonElement>(`<button class="scene-marker" type="button" data-layer-room="${esc(id)}">
      <span class="marker-body"><span class="map-reading"></span></span></button>`);
    const line = el('<i class="marker-line" aria-hidden="true"></i>');
    button.onclick = () => openRoom(id);
    values.append(button, line);
    return {button, line};
  }

  function drawPins(metric: MapMetric, data: FloorReadings): void {
    const {filtered} = groupReadings(current, data, prefs.deviationsOnly);
    const detail = !!selected;
    values.classList.add('climate-map');
    dialog.classList.toggle('climate-detail', detail);
    const lights = new Map<string, RoomLight>();
    const heights = roomHeights(ed.plan);
    const standard = ceilingOf(ed.plan);
    // Keep the DOM nodes on live updates so the focused room stays focused.
    if (values.dataset.layer !== metric) {
      values.replaceChildren();
      pins.clear();
      values.dataset.layer = metric;
    }
    const existing = pins;
    pins = new Map();
    for (const room of current) {
      const reading = data.rooms.get(room.id);
      const floor = ed.plan.rooms.find(item => item.id === room.id);
      if (!reading || !floor) continue;
      if (detail && room.id !== selected) continue;
      const ceiling = heights?.get(room.id) ?? standard;
      lights.set(room.id, {color: reading.color, ceiling});
      if (filtered && !reading.deviation && !detail) continue;
      const label = climateReading(reading, filtered || detail || metric === 'co2' ? room.short : undefined);
      const old = existing.get(room.id);
      existing.delete(room.id);
      const {button, line} = old ?? createPin(room.id);
      button.title = room.short;
      button.setAttribute(
        'aria-label',
        [room.short, reading.label, differenceText(reading)].filter(Boolean).join(', '),
      );
      button.style.setProperty('--tint', reading.color);
      line.style.setProperty('--tint', reading.color);
      find(button, '.map-reading').innerHTML = label;
      pins.set(room.id, {
        button,
        line,
        point: labelPoint(floor.polygon),
        polygon: floor.polygon,
        displaced: old?.displaced ?? false,
      });
    }
    for (const {button, line} of existing.values()) {
      line.remove();
      button.remove();
    }
    ed.view.setRoomMap(lights, detail);
    let previousLayout = '';
    place = () => {
      const box = wrap.getBoundingClientRect();
      const bounds: Point = [box.width - coveredRight(), box.height];
      const occupied = protectControls(wrap, box);
      if (ed.saveView) {
        const height = box.width < 761 ? 116 : 58;
        occupied.push({x: bounds[0] / 2, y: height / 2, width: bounds[0], height});
      }
      const now = performance.now();
      let delay = Infinity;
      // Orthographic projection is affine on the floor. Read the camera
      // once instead of forcing a layout read for each wall vertex.
      const origin = ed.view.onPage([0, 0], 0);
      const east = ed.view.onPage([1, 0], 0);
      const north = ed.view.onPage([0, 1], 0);
      if (!origin || !east || !north) return;
      const project = ([u, v]: Point): Point => [
        origin[0] - box.left + u * (east[0] - origin[0]) + v * (north[0] - origin[0]),
        origin[1] - box.top + u * (east[1] - origin[1]) + v * (north[1] - origin[1]),
      ];
      const projected = [...pins.values()].flatMap(pin => {
        const [px, py] = project(pin.point);
        const x = Math.round(px);
        const y = Math.round(py);
        if (x < 0 || y < 0 || x > bounds[0] || y > bounds[1]) {
          pin.button.style.visibility = 'hidden';
          pin.line.hidden = true;
          return [];
        }
        const outline = pin.polygon.map(project);
        const width = pin.button.offsetWidth;
        const height = pin.button.offsetHeight;
        // The touch target extends beyond the text. Keep the full target
        // free of other controls but measure only the label against walls.
        const body = find(pin.button, '.marker-body');
        const fits = fitsReading(
          {x, y, width: body.offsetWidth, height: body.offsetHeight},
          outline,
          pin.displaced ? RESTORE_MARGIN_PX : 0,
        );
        if (!fits) pin.fitsSince = undefined;
        if (fits && pin.displaced) {
          pin.fitsSince ??= now;
          const left = RESTORE_DELAY_MS - (now - pin.fitsSince);
          if (left > 0) delay = Math.min(delay, left);
        }
        const leader = !fits || (pin.displaced && now - (pin.fitsSince ?? now) < RESTORE_DELAY_MS);
        return [{pin, x, y, width, height, leader}];
      });
      if (Number.isFinite(delay) && !restoreTimer)
        restoreTimer = window.setTimeout(() => {
          restoreTimer = 0;
          place();
        }, Math.ceil(delay));
      const layout = JSON.stringify([
        bounds,
        occupied,
        projected.map(({x, y, width, height, leader}) => [x, y, width, height, leader]),
      ]);
      if (layout === previousLayout) return;
      previousLayout = layout;
      const spots = placeReadings(projected, bounds, occupied);
      projected.forEach(({pin, x, y}, index) => {
        const spot = spots[index];
        pin.button.style.visibility = spot ? 'visible' : 'hidden';
        if (!spot) {
          pin.line.hidden = true;
          return;
        }
        pin.displaced = spot.slot !== 0;
        pin.button.classList.toggle('displaced', pin.displaced);
        positionMarker(pin, [x, y], spot, pin.displaced);
      });
    };
    place();
  }
  const active = (): boolean => !!shown;
  const button = (): string =>
    offered
      ? `<div class="divider"></div><button class="icon-btn" data-action="room-map" title="${title}" aria-label="${title}" aria-expanded="${active()}">${icon('layers')}</button>`
      : '';
  return {sync, active, openRoom, button, toggle, close};
}
