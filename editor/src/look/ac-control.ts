// The room remote uses the same readings and capabilities as the 3D thermostat.
import type {Thermostat} from '../core/thermostat.ts';
import {t, N, num} from '../i18n/i18n.ts';
import {MODE_NAMES} from './overview.ts';

/** The device the remote is for: its entity id and name. */
export interface AcDevice {
  id: string;
  name: string;
}

export const ACTION_NAMES: Record<string, string> = {
  off: N('Off'),
  idle: N('Idle|climate'),
  cooling: N('Cooling'),
  heating: N('Heating|ac'),
  drying: N('Drying'),
  fan: N('Fan|mode'),
  preheating: N('Preparing to heat'),
  defrosting: N('Defrosting'),
};
export const OPTION_NAMES: Record<string, string> = {
  auto: N('Auto'),
  low: N('Low'),
  medium_low: N('Medium-low'),
  medium: N('Medium'),
  medium_high: N('Medium-high'),
  high: N('High'),
  turbo: N('Turbo'),
  quiet: N('Quiet'),
  none: N('None'),
  away: N('Away|presence'),
  home: N('Home'),
  eco: N('Eco'),
  comfort: N('Comfort'),
  sleep: N('Sleep'),
  boost: N('Boost'),
  activity: N('Activity'),
  on: N('On|short'),
  off: N('Off|short'),
  vertical: N('Vertical'),
  horizontal: N('Horizontal'),
  both: N('All directions'),
};
const esc = (s: unknown): string => {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return String(s ?? '').replace(/[&<>"']/g, c => entities[c]);
};
// num prints its decimals as is (up to 2) when it gets no count of them
const number = (n: number | null | undefined): string =>
  Number.isFinite(n) ? num(n, undefined, {grouping: 'auto', maximumFractionDigits: 2}) : '—';
// a key's name from the map in the UI language; a key not in the map as it is
const name = (map: Record<string, string>, k: string | undefined): string | undefined =>
  k !== undefined && Object.hasOwn(map, k) ? t(map[k]) : k;
export const acStatus = (s: Thermostat): string | undefined =>
  s.status === 'unavailable'
    ? t('Unavailable')
    : s.action && ACTION_NAMES[s.action]
      ? t(ACTION_NAMES[s.action])
      : name(MODE_NAMES, s.mode);
const angle = (value: number): {x: number; y: number} => ({
  x: 120 + 92 * Math.cos(value),
  y: 120 + 92 * Math.sin(value),
});

/** The setpoint range the dial covers: lowest, highest, and the step between two settings. */
export interface DialRange {
  min: number;
  max: number;
  step: number;
}

// The setpoint at a point of the dial: x, y from the dial's centre in its 240-unit box. The arc runs clockwise from 135° (lowest)
// to 405° (highest); a point in the gap at the bottom goes to the nearer end. The value is rounded to the step.
export function dialValue(x: number, y: number, range: DialRange): number {
  let degrees = (Math.atan2(y, x) * 180) / Math.PI;
  if (degrees < 0) {
    degrees += 360;
  }
  const inGap = degrees >= 45 && degrees < 135;
  if (inGap) {
    degrees = degrees < 90 ? 405 : 135;
  } else if (degrees < 45) {
    degrees += 360;
  }
  const share = (degrees - 135) / 270;
  const raw = range.min + share * (range.max - range.min);
  const steps = Math.round((raw - range.min) / range.step);
  const value = Math.max(range.min, Math.min(range.max, range.min + steps * range.step));
  return Number(value.toFixed(3));
}

// Redraw the dial at a setpoint while it is dragged, before HA has it: the arc, the knob, the number and what a screen reader says.
export function paintDial(node: SVGSVGElement, value: number): void {
  const min = Number(node.getAttribute('aria-valuemin'));
  const max = Number(node.getAttribute('aria-valuemax'));
  const progress = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const knob = angle(((135 + 270 * progress) * Math.PI) / 180);
  const unit = node.dataset.unit || '°C';
  node.setAttribute('aria-valuenow', String(value));
  node.setAttribute('aria-valuetext', `${number(value)} ${unit}`);
  const valueText = node.querySelector('.ac-dial-value');
  if (valueText) {
    valueText.textContent = number(value);
  }
  node.querySelector('.ac-dial-fill')?.setAttribute('stroke-dasharray', `${progress * 100} 100`);
  const knobCircle = node.querySelector('.ac-dial-knob');
  knobCircle?.setAttribute('cx', String(knob.x));
  knobCircle?.setAttribute('cy', String(knob.y));
}

const IDLE_COLOR = '#a4aaa8';
const HEAT_COLOR = '#ff7625';
const COOL_COLOR = '#2196e5';
const DRY_COLOR = '#9676cf';
export const AIR_COLOR = '#48a79a';

/** The colour of what a climate device is doing; null when it is off or waits. */
export function climateColor(s: Thermostat): string | null {
  if (!s.on || s.action === 'idle' || s.action === 'off') return null;
  const heats = s.action === 'heating' || s.action === 'preheating' || (!s.action && s.mode === 'heat');
  if (heats) return HEAT_COLOR;
  if (s.mode === 'dry') return DRY_COLOR;
  return s.mode === 'fan_only' ? AIR_COLOR : COOL_COLOR;
}

export function renderAC(device: AcDevice, s: Thermostat, busy = false, demo = false): string {
  const available = s.status === 'available' && !busy;
  const disabled = !available || !s.canTemperature;
  const value = s.temperature ?? s.min ?? 16;
  const min = s.min ?? 16;
  const max = s.max ?? 30;
  const progress = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const knob = angle(((135 + 270 * progress) * Math.PI) / 180);
  const color = climateColor(s) ?? IDLE_COLOR;
  const path = 'M54.95 185.05 A92 92 0 1 1 185.05 185.05';
  const button = (action: string, label: string, content: string, off = false): string =>
    `<button class="ac-button" data-action="ac" data-id="${esc(device.id)}" data-command="${action}" aria-label="${esc(device.name)}: ${esc(label)}" ${!available || off ? 'disabled' : ''}>${content}</button>`;
  const select = (key: string, label: string, options: string[], value: string | undefined): string =>
    options.length
      ? `<label class="ac-option">${esc(label)}<select data-ac="${esc(device.id)}" data-ac-field="${key}" aria-label="${esc(device.name)}: ${esc(label)}" ${!available || (!s.on && key !== 'hvac_mode') ? 'disabled' : ''}>${value === undefined || !options.includes(value) ? '<option value="" selected disabled>—</option>' : ''}${options.map(o => `<option value="${esc(o)}" ${o === value ? 'selected' : ''}>${esc(name(key === 'hvac_mode' ? MODE_NAMES : OPTION_NAMES, o))}</option>`).join('')}</select></label>`
      : '';
  const slider = (
    key: string,
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    unit: string,
    enabled: boolean,
  ): string =>
    `<label class="ac-slider">${esc(label)}<input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-unit="${unit}" data-ac="${esc(device.id)}" data-ac-field="${key}" ${!available || !enabled ? 'disabled' : ''}><output>${number(value)}${unit}</output></label>`;
  const band =
    s.low != null && s.high != null
      ? slider('low', t('Lower target'), s.low, s.min, s.high, s.step, s.unit, s.canRange) +
        slider('high', t('Upper target'), s.high, s.low, s.max, s.step, s.unit, s.canRange)
      : '';
  const readings = [
    s.current == null ? '' : number(s.current) + ' ' + s.unit,
    s.currentHumidity == null ? '' : number(s.currentHumidity) + '%',
  ]
    .filter(Boolean)
    .join(' · ');
  const now = readings ? t('Now {0}', readings) : '';
  const dial =
    s.temperature != null && s.max > s.min
      ? `    <svg class="ac-dial" viewBox="0 0 240 240" data-ac-dial="${esc(device.id)}" data-unit="${esc(s.unit || '°C')}" role="slider" tabindex="${disabled ? '-1' : '0'}" aria-label="${esc(device.name)}: ${esc(t('target temperature'))}" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${value}" aria-valuetext="${number(value)} ${esc(s.unit || '°C')}" aria-disabled="${disabled}">
      <circle cx="120" cy="120" r="85" fill="var(--ac-color)" opacity=".045"/>
      <path d="${path}" class="ac-dial-track" pathLength="100"/><path d="${path}" class="ac-dial-fill" pathLength="100" stroke-dasharray="${progress * 100} 100"/>
      <circle class="ac-dial-knob" cx="${knob.x}" cy="${knob.y}" r="7"/>
      <text x="120" y="84" class="ac-dial-status" data-ac-status="${esc(device.id)}">${busy ? esc(t('Sending…')) : esc(acStatus(s))}</text>
      <text x="115" y="132" class="ac-dial-value">${number(s.temperature)}</text><text x="167" y="108" class="ac-dial-unit">${esc(s.unit || '°C')}</text>
      <text x="120" y="161" class="ac-dial-current" data-ac-current="${esc(device.id)}">${esc(now)}</text>
    </svg>
    <div class="ac-temperature-buttons">${button('decrease', t('Cooler'), '−', !s.canTemperature || value <= min)}${button('increase', t('Warmer'), '+', !s.canTemperature || value >= max)}</div>
`
      : `<div class="ac-readings">${esc([acStatus(s), now].filter(Boolean).join(' · '))}</div>${band}`;
  return `<section class="ac-control" data-ac-card="${esc(device.id)}" style="--ac-color:${color}" aria-label="${esc(t('Thermostat: {0}', device.name))}">
    <div class="ac-title"><strong>${esc(device.name)}</strong><span>${demo ? esc(t('Demo')) : ''}</span></div>
    ${dial}
    ${s.humidity != null ? slider('humidity', t('Target humidity'), s.humidity, s.minHumidity, s.maxHumidity, s.humidityStep, '%', s.canHumidity) : ''}
    <div class="ac-power-row">${button('power', s.on ? t('Turn off') : t('Turn on'), '⏻ ' + (s.on ? t('Turn off') : t('Turn on')), !s.canPower)}</div>
    <div class="ac-options">
    ${select('hvac_mode', t('Mode'), s.modes, s.mode)}
    ${select('preset_mode', t('Preset'), s.presets, s.preset)}
    ${select('fan_mode', t('Fan'), s.fans, s.fan)}
    ${select('swing_mode', s.horizontals.length ? t('Vertical swing') : t('Swing'), s.swings, s.swing)}
    ${select('swing_horizontal_mode', t('Horizontal swing'), s.horizontals, s.horizontal)}
    </div>
  </section>`;
}
