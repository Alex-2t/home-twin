import {
  groupReadings,
  mapMetrics,
  type MapMetric,
  type MapRoom,
  type FloorReadings,
  type LayerReading,
} from '../core/room-map.ts';
import {METRICS, sparkline} from '../look/history.ts';
import {icon} from '../look/icons.ts';
import {t} from '../i18n/i18n.ts';
import {el, esc, find} from './ui.ts';

export type NamedRoom = MapRoom & {short: string};

type LayerActions = {
  demo: boolean;
  choose(metric: MapMetric): void;
  openRoom(id: string): void;
  settings(): void;
  filter(): void;
  close(): void;
  history(entity: string): number[];
};

type LayerPanel = {
  show(
    metric: MapMetric,
    layers: Map<MapMetric, FloorReadings>,
    rooms: NamedRoom[],
    deviationsOnly: boolean,
  ): void;
  hide(): void;
  dismissMenu(): boolean;
};

function readingText(label: string): string {
  const unit = label.match(/\s*(°[CF]?|%|ppm)$/);
  if (!unit) return esc(label);
  return esc(label.slice(0, unit.index)) + '<small>' + esc(unit[1]) + '</small>';
}

function arrow({deviation}: LayerReading): string {
  if (!deviation) return '';
  return `<span class="map-arrow" aria-hidden="true">${deviation.direction === 'above' ? '↑' : '↓'}</span>`;
}

export function climateReading(reading: LayerReading, name?: string): string {
  const title = name ? `<span class="map-room-name">${esc(name)}</span>` : '';
  const value = readingText(reading.label);
  return title + '<b>' + arrow(reading) + value + '</b>';
}

export function differenceText({deviation}: LayerReading): string {
  if (!deviation) return '';
  return deviation.direction === 'above'
    ? t('{0} above', deviation.amount)
    : t('{0} below', deviation.amount);
}

const chartKeys = {t: 'temperature', h: 'humidity', co2: 'co2'} as const;

function historyLine(room: NamedRoom, metric: MapMetric, history: LayerActions['history']): string {
  const sensor = room.sens[metric];
  if (!sensor) return '';
  const path = sparkline(history(sensor.entity), {
    width: 56,
    height: 24,
    pad: 3,
    span: METRICS[chartKeys[metric]].span,
  });
  if (!path) return '';
  return `<svg class="layer-trend" viewBox="0 0 56 24" aria-hidden="true">
    <path d="${path.line}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/></svg>`;
}

function summary(metric: MapMetric, data: FloorReadings): string {
  const {low, high, average, rooms} = data;
  const band = low ? low.replace(/°[CF]|%/, '') + '–' + high : '≤ ' + high;
  const blue = '#79aff4';
  const orange = '#ffa676';
  const segment = (color: string, label: string): string =>
    `<span style="border-color:${color}">${esc(label)}</span>`;
  const count = t('{0, plural, one {# room} other {# rooms}}', rooms.size);
  return `<div class="layer-mean"><div><strong>${readingText(average)}</strong><span>${esc(t('on average'))} · ${esc(count)}</span></div>
 <div><b>${esc(band)}</b><span>${esc(t('Comfort'))}</span></div></div>
 <div class="layer-legend">${low ? segment(metric === 't' ? blue : orange, '< ' + low) : ''}${segment('#999999', band)}${segment(metric === 'h' ? blue : orange, '> ' + high)}</div>`;
}

export function layerOptions(): Record<MapMetric, [string, string]> {
  return {
    t: [t('Temperature'), 'thermometer'],
    h: [t('Humidity'), 'droplet'],
    co2: ['CO₂', 'wind'],
  };
}

export function layerPanel(sidebar: HTMLElement, pins: HTMLElement, actions: LayerActions): LayerPanel {
  const options = layerOptions();
  const title = esc(t('Layers'));
  const settings = esc(t('Comfort ranges'));
  const panel = el(`<section class="layer-panel" hidden aria-label="${title}">
    <header><button class="layer-switch" aria-expanded="false" aria-controls="layer-menu"></button>
      <small class="map-demo" hidden></small>
      <button class="map-settings" title="${settings}" aria-label="${settings}">${icon('sliders')}</button>
      <button class="map-close" aria-label="${esc(t('Close'))}">${icon('close')}</button>
    </header>
    <div class="floor-row" hidden></div>
    <div class="layer-scroll">
      <div class="layer-summary"><div class="map-key" aria-live="polite"></div>
      <button class="map-filter" role="switch" aria-checked="false">
        ${esc(t('Only deviations'))}<i aria-hidden="true"></i>
      </button></div>
      <div class="layer-list"></div>
    </div>
    <div class="map-options" id="layer-menu" role="group" aria-label="${title}" hidden>
      ${mapMetrics
        .map(id => {
          const [name, symbol] = options[id];
          return `<button data-metric="${id}">${icon(symbol)}<span>${esc(name)}</span>${icon('check')}</button>`;
        })
        .join('')}
    </div>
  </section>`);
  sidebar.append(panel);
  const opener = find<HTMLButtonElement>(panel, '.layer-switch');
  const menu = find(panel, '.map-options');
  const list = find(panel, '.layer-list');
  const key = find(panel, '.map-key');
  const scroll = find(panel, '.layer-scroll');
  const controls = find(panel, '.map-settings');
  const demo = find(panel, '.map-demo');
  const filter = find<HTMLButtonElement>(panel, '.map-filter');
  filter.onclick = actions.filter;
  let lastList = '';
  let lastSummary = '';
  const buttons = mapMetrics.map(id => {
    const button = find<HTMLButtonElement>(menu, `[data-metric="${id}"]`);
    button.onclick = () => {
      dismissMenu();
      actions.choose(id);
    };
    return {id, button};
  });

  function setMenu(open: boolean): void {
    menu.hidden = !open;
    scroll.inert = open;
    find(panel, '.floor-row').inert = open;
    opener.setAttribute('aria-expanded', String(open));
    if (open) {
      const current = find(menu, '[aria-pressed=true]');
      current.focus({preventScroll: true});
      current.scrollIntoView({block: 'nearest'});
    }
  }
  function dismissMenu(): boolean {
    if (menu.hidden) return false;
    setMenu(false);
    opener.focus({preventScroll: true});
    return true;
  }
  opener.onclick = () => setMenu(menu.hidden);
  menu.onkeydown = e => {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    const available = buttons.filter(entry => !entry.button.hidden);
    const index = available.findIndex(entry => entry.button === e.target);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? available.length - 1
          : (index + step + available.length) % available.length;
    e.preventDefault();
    e.stopPropagation();
    available[next].button.focus();
  };
  const outsidePanel = (event: Event): void => {
    if (menu.hidden) return;
    const path = event.composedPath();
    if (!path.includes(menu) && !path.includes(opener)) setMenu(false);
  };
  panel.addEventListener('focusout', event => {
    if (event.relatedTarget && !panel.contains(event.relatedTarget as Node)) setMenu(false);
  });
  controls.onclick = () => {
    controls.focus({preventScroll: true});
    actions.settings();
  };
  find(panel, '.map-close').onclick = actions.close;
  list.onclick = e => {
    const row = (e.target as Element).closest<HTMLElement>('[data-layer-row]');
    if (row?.dataset.layerRow) actions.openRoom(row.dataset.layerRow);
  };

  // Keep a displaced pin and its room in the list visually linked without moving the camera.
  const link = (id?: string): void => {
    for (const button of list.querySelectorAll<HTMLElement>('[data-layer-row]'))
      button.classList.toggle('linked', !!id && button.dataset.layerRow === id);
    for (const button of pins.querySelectorAll<HTMLElement>('[data-layer-room]'))
      button.classList.toggle('linked', !!id && button.dataset.layerRoom === id);
  };
  for (const container of [list, pins]) {
    const highlight = (event: Event): void => {
      const data = (event.target as Element).closest<HTMLElement>('button')?.dataset;
      link(data?.layerRow ?? data?.layerRoom);
    };
    container.addEventListener('pointerover', highlight);
    container.addEventListener('focusin', highlight);
    container.addEventListener('pointerleave', () => link());
    container.addEventListener('focusout', () => link());
  }

  function show(
    metric: MapMetric,
    layers: Map<MapMetric, FloorReadings>,
    rooms: NamedRoom[],
    deviationsOnly: boolean,
  ): void {
    const data = layers.get(metric);
    if (!data) return;
    if (panel.hidden) {
      panel.hidden = false;
      sidebar.closest('.workspace')?.classList.add('layers-open');
      document.addEventListener('pointerdown', outsidePanel, true);
    }
    if (panel.dataset.layer !== metric) {
      const [name, symbol] = options[metric];
      opener.innerHTML = icon(symbol) + '<span>' + esc(name) + '</span>' + icon('down');
      opener.title = t('Layers') + ' · ' + name;
      opener.setAttribute('aria-label', opener.title);
      panel.dataset.layer = metric;
      scroll.scrollTop = 0;
    }
    for (const {id, button} of buttons) {
      button.hidden = !layers.has(id);
      button.setAttribute('aria-pressed', String(id === metric));
    }
    demo.hidden = metric !== 't' || !actions.demo || data.fromHome;
    if (!demo.hidden) demo.textContent = t('Demo') + ' · ' + (data.fahrenheit ? '°F' : '°C');
    filter.disabled = !data.rooms.size;
    filter.setAttribute('aria-checked', String(deviationsOnly));
    const nextSummary = summary(metric, data);
    if (lastSummary !== nextSummary) {
      key.innerHTML = nextSummary;
      lastSummary = nextSummary;
    }
    const {outside, inside, filtered, missing, allNormal} = groupReadings(rooms, data, deviationsOnly);
    const missingText = missing.length
      ? missing.length === 1
        ? missing[0].short + ' — ' + t('No reading')
        : t('No reading') + ' · ' + missing.length
      : '';
    const group = (name: string, entries: typeof outside, first: boolean): string => {
      const heading = `<div class="layer-heading"><span>${esc(name)} · ${entries.length}</span><small>${first ? esc(missingText) : ''}</small></div>`;
      return (
        heading +
        '<div class="layer-rows">' +
        entries
          .map(({room, reading}) => {
            const label = readingText(reading.label);
            const roomLabel = [room.short, reading.label, differenceText(reading)].filter(Boolean).join(', ');
            const difference = reading.deviation
              ? `<small class="map-difference">${esc(differenceText(reading))}</small>`
              : '';
            return `<button aria-label="${esc(roomLabel)}" data-layer-row="${esc(room.id)}" style="--tint:${reading.color}"${reading.deviation ? ' class="outside-band"' : ''}>
        <span>${esc(room.short)}${difference}</span>
        ${historyLine(room, metric, actions.history)}<b>${arrow(reading)}${label}</b>${icon('arrow')}
      </button>`;
          })
          .join('') +
        '</div>'
      );
    };
    let html = outside.length ? group(t('Out of range'), outside, true) : '';
    if (!filtered && inside.length) {
      if (allNormal && deviationsOnly)
        html += `<p role="status">${esc(t('All readings are in range. Showing every reading.'))}</p>`;
      html += group(t('In range'), inside, !outside.length);
    }
    if (!data.rooms.size) html = `<p role="status">${esc(t('No data yet'))}</p>`;
    if (!filtered && missing.length > 1)
      html +=
        `<div class="layer-heading">${esc(t('No reading'))}</div><div class="layer-rows">` +
        missing.map(room => `<div class="layer-missing">${esc(room.short)} <span>—</span></div>`).join('') +
        '</div>';
    if (lastList !== html) {
      lastList = html;
      list.innerHTML = html;
    }
  }
  function hide(): void {
    document.removeEventListener('pointerdown', outsidePanel, true);
    setMenu(false);
    sidebar.closest('.workspace')?.classList.remove('layers-open');
    panel.hidden = true;
    scroll.scrollTop = 0;
  }
  return {show, hide, dismissMenu};
}
