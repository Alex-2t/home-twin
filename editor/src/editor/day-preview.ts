import type {IslandTime} from '../core/types.ts';
import {t} from '../i18n/i18n.ts';
import {icon} from './icons.ts';
import {el, esc, find, tip} from './ui.ts';
import {atMinute, clockMinutes, dayGradient, type HomeLocation, type SunEvents} from './solar.ts';

// Scrub locally at reduced resolution. Only the final minute goes into the plan.
export function dayControls(
  container: HTMLElement,
  save: (choice?: IslandTime) => void,
  refresh: () => void,
  redraw: () => void,
) {
  const panel = el(`<div class="day-preview">
    <div class="day-caption">
      <b>${esc(t('Time of day'))}</b>
      <output for="day-slider"></output>
    </div>
    <div class="time-modes" role="group" aria-label="${esc(t('Time of day'))}">
      <button type="button" data-time="auto">${esc(t('Auto'))}</button>
      <button type="button" data-time="day">${icon('sun', 15)}${esc(t('Day'))}</button>
      <button type="button" data-time="night">${icon('moon', 15)}${esc(t('Night'))}</button>
    </div>
    <div class="day-track" dir="ltr">
      <input id="day-slider" aria-label="${esc(t('Time of day'))}" aria-describedby="sky-note" type="range" min="0" max="1440" step="1">
      <div class="day-ticks" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>00</span></div>
    </div>
  </div>`);
  find(container, '.preview-controls').prepend(panel);
  const slider = find<HTMLInputElement>(panel, 'input');
  const output = find(panel, 'output');
  const summaryTime = find(container, 'summary time');
  const modes = panel.querySelectorAll<HTMLButtonElement>('[data-time]');
  let draft: number | undefined;
  let dragging = false;
  let frame = 0;
  let gradientKey = '';

  function finish(): void {
    if (!dragging) return;
    dragging = false;
    redraw();
  }
  function reset(): void {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    draft = undefined;
    finish();
  }
  for (const button of modes) {
    const mode = button.dataset.time;
    tip(
      button,
      mode === 'day'
        ? t('Always day, at any hour.')
        : mode === 'night'
          ? t('Always night, at any hour.')
          : t('Auto: night after sunset, day after sunrise.'),
    );
    button.onclick = () => {
      reset();
      save(mode === 'day' || mode === 'night' ? mode : undefined);
    };
  }
  slider.onpointerdown = () => {
    dragging = true;
  };
  slider.onpointerup = slider.onlostpointercapture = finish;
  slider.onpointercancel = () => {
    reset();
    refresh();
  };
  slider.oninput = () => {
    draft = slider.valueAsNumber;
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        refresh();
      });
  };
  slider.onchange = () => {
    const minute = slider.valueAsNumber;
    reset();
    save(minute);
  };
  return {
    reset,
    get draft() {
      return draft;
    },
    get dragging() {
      return dragging;
    },
    show(
      now: number,
      choice: IslandTime | undefined,
      night: boolean,
      home: HomeLocation | null,
      events: SunEvents | null,
      zone?: string,
    ): void {
      const key = [atMinute(now, 0, zone), zone, home?.lat, home?.lng, events?.sunrise, events?.sunset].join(
        '/',
      );
      if (gradientKey !== key) {
        gradientKey = key;
        panel.style.setProperty('--day-sky', dayGradient(now, home, events, zone));
      }
      const value = choice === 'day' ? 720 : choice === 'night' ? 0 : (choice ?? clockMinutes(now, zone));
      const digits = (n: number): string => String(n).padStart(2, '0');
      const time = digits(Math.floor(value / 60) % 24) + ':' + digits(value % 60);
      const period = night ? t('Night') : t('Day');
      const label = typeof choice === 'string' ? period : time;
      summaryTime.textContent = label;
      slider.valueAsNumber = value;
      slider.setAttribute('aria-valuetext', typeof choice === 'string' ? period : time + ' · ' + period);
      output.innerHTML = icon(night ? 'moon' : 'sun', 16) + '<b>' + esc(label) + '</b>';
      output.classList.toggle('chosen', typeof choice === 'number');
      for (const button of modes)
        button.setAttribute('aria-pressed', String(button.dataset.time === (choice ?? 'auto')));
    },
  };
}
