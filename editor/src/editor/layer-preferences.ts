// Dashboard preferences belong to this browser. No plan write or Home Assistant
// service call is needed when someone switches a layer or changes its colours.
import {defaultComfort, mapMetrics, validComfort, type Comfort, type MapMetric} from '../core/room-map.ts';
import {t} from '../i18n/i18n.ts';
import {markerDialog} from './scene-markers.ts';
import {esc, find} from './ui.ts';

export interface LayerPreferences {
  enabled: boolean;
  metric: MapMetric;
  comfort: Comfort;
  deviationsOnly: boolean;
}

export function readLayers(key: string): LayerPreferences {
  const initial: LayerPreferences = {
    enabled: false,
    metric: 't',
    comfort: defaultComfort,
    deviationsOnly: false,
  };
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!value || typeof value !== 'object') return initial;
    const saved = value as Partial<LayerPreferences>;
    return {
      enabled: saved.enabled === true,
      metric: mapMetrics.find(id => id === saved.metric) ?? initial.metric,
      comfort: validComfort(saved.comfort) ? saved.comfort : defaultComfort,
      deviationsOnly: saved.deviationsOnly === true,
    };
  } catch {
    return initial;
  }
}

export function saveLayers(key: string, prefs: LayerPreferences): void {
  try {
    localStorage.setItem(key, JSON.stringify(prefs));
  } catch {
    // Embedded dashboards can deny storage. Keep the choice for this session.
  }
}

export function comfortDialog(
  wrap: HTMLElement,
  save: (comfort: Comfort) => void,
): {
  open(comfort: Comfort, fahrenheit: boolean, layers: MapMetric[], source?: string): void;
  close(): void;
} {
  const dialog = markerDialog(wrap, 'comfort-title', '<form class="comfort-form"></form>', close);
  dialog.classList.add('comfort-dialog');
  // The native dialog handles Escape and restores focus. Keep the dashboard from also closing the map.
  dialog.onkeydown = event => {
    if (event.key === 'Escape') event.stopPropagation();
  };
  find(dialog, 'h2').textContent = t('Comfort ranges');
  const form = find<HTMLFormElement>(dialog, 'form');
  const input = (key: keyof Comfort, label: string, min: number, max: number): string =>
    `<input type="number" name="${key}" aria-label="${esc(label)}" min="${min}" max="${max}" step="any" required>`;
  const pair = (
    label: string,
    unit: string,
    low: keyof Comfort,
    high: keyof Comfort,
    min: number,
    max: number,
  ): string =>
    `<div><span>${esc(label)} · ${unit}</span>${input(low, label + ' · ' + unit + ' · ' + t('Lower target'), min, max)} – ${input(high, label + ' · ' + unit + ' · ' + t('Upper target'), min, max)}</div>`;
  function close(): void {
    dialog.close();
  }
  function open(comfort: Comfort, fahrenheit: boolean, layers: MapMetric[], source = 'Home Assistant'): void {
    const degrees = (v: number): number => Math.round((fahrenheit ? v * 1.8 + 32 : v) * 100) / 100;
    const celsius = (v: number): number => (fahrenheit ? (v - 32) / 1.8 : v);
    const unit = fahrenheit ? '°F' : '°C';
    form.innerHTML = `
      ${layers.includes('t') ? `<p class="map-source"><b>${esc(source)} · ${unit}</b><br>${esc(t('The same unit applies to all floors.'))}</p>` : ''}
      ${layers.includes('t') ? pair(t('Temperature'), unit, 'low', 'high', degrees(-40), degrees(60)) : ''}
      ${layers.includes('h') ? pair(t('Humidity'), '%', 'dry', 'wet', 0, 100) : ''}
      ${layers.includes('co2') ? `<div><span>CO₂ · ppm</span> ≤ ${input('co2', 'CO₂ · ' + t('Upper target'), 1, 100000)}</div>` : ''}
      <p role="alert"></p>
      <footer><button type="button">${esc(t('Reset'))}</button><button type="submit">${esc(t('Apply'))}</button></footer>`;
    const fields = [...form.querySelectorAll('input')];
    const error = find(form, '[role=alert]');
    let baseline = comfort;
    const fill = (limits: Comfort): void => {
      baseline = limits;
      for (const field of fields) {
        // Only these five named inputs are created above.
        const key = field.name as keyof Comfort;
        field.valueAsNumber = key === 'low' || key === 'high' ? degrees(limits[key]) : limits[key];
      }
      error.textContent = '';
    };
    fill(comfort);
    find(form, 'button[type=button]').onclick = () => fill(defaultComfort);
    form.oninput = () => {
      error.textContent = '';
    };
    form.onsubmit = event => {
      event.preventDefault();
      const next = {...comfort};
      for (const field of fields) {
        const key = field.name as keyof Comfort;
        const value = field.valueAsNumber;
        // Keep the exact Celsius limit behind a rounded display value, including after Reset.
        if (key === 'low' || key === 'high') {
          next[key] = value === degrees(baseline[key]) ? baseline[key] : celsius(value);
        } else next[key] = value;
      }
      if (!validComfort(next)) {
        error.textContent = t('The lower value must be below the upper value.');
        return;
      }
      close();
      save(next);
    };
    dialog.showModal();
  }
  return {open, close};
}
