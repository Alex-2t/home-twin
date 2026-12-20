// Shared by the tiny HA loader and the 3D app. Keep this free of Three and the editor dictionaries.
import {noticeLang, reloadPage} from './frontend-build.ts';
import {UPDATE_NOTICE} from './gen/update-notice.gen.js';
import type {CardConfig, CardHost} from './card-main.ts';

const shell = `<style>
:host{display:block;height:var(--home-twin-height,600px)}:host([compact]){height:var(--home-twin-height,360px)}:host([panel]),:host([grid]){height:100%}
ha-card{position:relative;display:block;height:100%;overflow:hidden;isolation:isolate}
ha-card[data-loading]>:not(.ht-loading,.ht-updated){visibility:hidden}
.ht-loading{position:absolute;inset:0;z-index:8;display:grid;place-content:center;justify-items:center;gap:14px;
  background:var(--card-background-color,#1c1c1c);color:var(--primary-text-color,#eee);font:500 14px/1.4 var(--primary-font-family,system-ui);text-align:center}
.ht-loading svg{background:#6657dc;color:white;border-radius:15px;padding:11px;box-shadow:0 6px 20px #6657dc33}
.ht-loading i{width:132px;height:3px;border-radius:4px;background:#9486ff33;overflow:hidden}
.ht-loading i:after{display:block;content:"";width:38%;height:100%;border-radius:inherit;background:#887bff;animation:ht-bar 1.15s ease-in-out infinite}
@keyframes ht-bar{from{transform:translateX(-100%)}to{transform:translateX(265%)}}
.ht-loading button{cursor:pointer;font:inherit;border:none;background:#6657dc;color:white;padding:7px 16px;border-radius:12px}
.ht-loading:not([data-error]) button{position:absolute;top:calc(50% + 68px);visibility:hidden;animation:ht-reload 0s 15s forwards}
@keyframes ht-reload{to{visibility:visible}}
.ht-loading[data-error] i{display:none}
@media(prefers-reduced-motion:reduce){.ht-loading i:after{animation:none;width:100%}}
</style><ha-card></ha-card>`;

export function sizeCard(card: CardHost, config?: CardConfig) {
  card.toggleAttribute('compact', card.compact);
  const height = config?.height;
  if (height)
    card.style.setProperty(
      '--home-twin-height',
      /^\d+$/.test(String(height)) ? height + 'px' : String(height),
    );
  else card.style.removeProperty('--home-twin-height');
}

// Keep the same element and card dimensions from the dynamic import through the first frame.
export function cardShell(card: CardHost, language?: string) {
  const root = card.shadowRoot ?? card.attachShadow({mode: 'open'});
  if (!root.querySelector('ha-card')) root.innerHTML = shell;
  const box = root.querySelector<HTMLElement>('ha-card')!;
  let cover = box.querySelector<HTMLElement>('.ht-loading');
  if (!cover) {
    cover = document.createElement('div');
    cover.className = 'ht-loading';
    cover.innerHTML = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 10 12 2l9 8v11h-6v-8H9v8H3z"/></svg><span role="status"></span><i></i><button type="button"></button>`;
    cover.querySelector('button')!.onclick = reloadPage;
    box.append(cover);
    box.dataset.loading = '';
  }
  const words = UPDATE_NOTICE[noticeLang(language ?? navigator.language, Object.keys(UPDATE_NOTICE))];
  const status = cover.querySelector('span')!;
  cover.querySelector('button')!.textContent = words.reload;
  status.textContent = cover.hasAttribute('data-error') ? words.failed : words.loading;
  const ready = () => {
    cover.remove();
    delete box.dataset.loading;
  };
  const fail = () => {
    cover.dataset.error = '';
    status.textContent = words.failed;
  };
  return {box, ready, fail};
}
