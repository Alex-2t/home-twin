import {t} from '../i18n/i18n.ts';
import {icon} from './icons.ts';
import {atMinute, clockMinutes, dayGradient, type HomeLocation, type SunEvents} from './solar.ts';
import {el, esc, find} from './ui.ts';

// This clock only exists in Environment. Moving it never writes the plan or the dashboard's day/night preference.
export function dayPreview(container: HTMLElement, changed: () => void, redraw: () => void) {
  const panel = el(`<div class="day-preview">
    <div class="day-caption">
      <output for="day-slider"></output>
      <button type="button" id="day-now">${icon('undo', 14)}${esc(t('Now'))}</button>
    </div>
    <div class="day-track" dir="ltr">
      <input id="day-slider" aria-label="${esc(t('Time of day'))}" aria-describedby="preview-note" type="range" min="0" max="1440" step="1">
      <div class="day-ticks" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>00</span></div>
    </div>
  </div>`);
  find(container, '.preview-controls').prepend(panel);
  const slider = find<HTMLInputElement>(panel, 'input');
  const output = find(panel, 'output');
  const summaryTime = find(container, 'summary time');
  const nowButton = find<HTMLButtonElement>(panel, '#day-now');
  let minute: number | null = null;
  let dragging = false;
  let frame = 0;
  let gradientKey = '';

  function finish() {
    if (!dragging) return;
    dragging = false;
    redraw();
  }
  function reset() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    minute = null;
    finish();
  }
  nowButton.onclick = () => {
    reset();
    changed();
    slider.focus();
  };
  slider.onpointerdown = () => {
    dragging = true;
  };
  slider.onpointerup = slider.onpointercancel = slider.onlostpointercapture = slider.onblur = finish;
  slider.oninput = () => {
    minute = slider.valueAsNumber;
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        changed();
      });
  };
  return {
    reset,
    get previewing() {
      return minute !== null;
    },
    get dragging() {
      return dragging;
    },
    time(now: number, zone?: string) {
      return minute === null ? now : atMinute(now, minute, zone);
    },
    show(now: number, night: boolean, home: HomeLocation | null, events: SunEvents | null, zone?: string) {
      const key = [atMinute(now, 0, zone), zone, home?.lat, home?.lng, events?.sunrise, events?.sunset].join(
        '/',
      );
      if (gradientKey !== key) {
        gradientKey = key;
        panel.style.setProperty('--day-sky', dayGradient(now, home, events, zone));
      }
      const value = minute ?? clockMinutes(now, zone);
      const digits = (n: number) => String(n).padStart(2, '0');
      const time = digits(Math.floor(value / 60) % 24) + ':' + digits(value % 60);
      const label =
        time + ' · ' + (night ? t('Night') : t('Day')) + ' · ' + (minute === null ? t('Now') : t('Preview'));
      if (minute === null) summaryTime.textContent = time;
      slider.valueAsNumber = value;
      slider.setAttribute('aria-valuetext', label);
      output.innerHTML =
        icon(night ? 'moon' : 'sun', 16) +
        '<b>' +
        time +
        '</b>' +
        (minute === null ? '<span>' + esc(t('Now')) + '</span>' : '');
      nowButton.hidden = minute === null;
    },
  };
}
