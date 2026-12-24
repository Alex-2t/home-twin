import {validYard} from '../core/yard.ts';
import type {Yard} from '../core/types.ts';
import {t} from '../i18n/i18n.ts';
import type {Editor} from './editor-types.ts';
import {icon} from './icons.ts';
import {$, el, esc, find} from './ui.ts';

type Layout = 'plan' | 'split' | 'model';
interface YardPreview {
  showPlan(): void;
  update(): void;
  playGate(index: number): void;
  close(): void;
}

export function yardTool(symbol: string, title: string, click: () => void): HTMLButtonElement {
  const node = el<HTMLButtonElement>(`<button type="button" class="yard-tool">${icon(symbol, 17)}</button>`);
  node.title = title;
  node.setAttribute('aria-label', title);
  node.onclick = click;
  return node;
}

function splitHandle(main: HTMLElement): void {
  const handle = find(main, '.yard-divider');
  const limit = 30;
  const title = t('Drag to resize; double-click to split evenly');
  handle.title = title;
  handle.setAttribute('aria-label', title);
  handle.setAttribute('aria-valuemin', String(limit));
  handle.setAttribute('aria-valuemax', String(100 - limit));
  let percent = 50;
  function split(next: number): void {
    percent = Math.round(Math.max(limit, Math.min(100 - limit, next)));
    handle.setAttribute('aria-valuenow', String(percent));
    main.style.setProperty('--plan-width', percent + '%');
  }
  split(percent);
  handle.onpointerdown = event => {
    if (event.button === 0) handle.setPointerCapture(event.pointerId);
  };
  handle.onpointermove = event => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    const rect = main.getBoundingClientRect();
    split(((event.clientX - rect.left) * 100) / rect.width);
  };
  handle.ondblclick = () => split(50);
  handle.onkeydown = event => {
    if (event.key === 'ArrowLeft') split(percent - 5);
    if (event.key === 'ArrowRight') split(percent + 5);
    if (event.key === 'Home') split(50);
  };
}

// Borrow the live view, including its orbit controls, loaded models and Home Assistant states.
// Only valid snapshots reach the renderer, even if a corner crosses the fence during a drag.
export function yardPreview(ed: Editor, dialog: HTMLDialogElement, draft: () => Yard): YardPreview {
  const main = find(dialog, 'main');
  const layouts = find(dialog, '.yard-layout');
  const panel = find(main, '.yard-model');
  const host = $('view3d');
  const placeholder = document.createComment('3D view');
  const previous = ed.view.moved() ? ed.view.getView() : null;
  const preview: NonNullable<Editor['yardPreview']> = {yard: structuredClone(draft())};
  ed.mode.reset?.();
  ed.yardPreview = preview;
  host.replaceWith(placeholder);
  panel.prepend(host);
  ed.insets3d?.();
  ed.syncEnvironment();
  ed.update();

  const narrow = matchMedia('(max-width: 730px)');
  const choices: [Layout, string, string][] = [
    ['plan', 'plan', '2D'],
    ['split', 'columns', t('Side by side')],
    ['model', 'box', '3D'],
  ];
  let layout: Layout = 'split';
  function choose(next: Layout): void {
    layout = next;
    const visible = narrow.matches && layout === 'split' ? 'plan' : layout;
    main.dataset.layout = visible;
    dialog.classList.toggle('yard-model-only', visible === 'model');
    for (const node of layouts.querySelectorAll('button')) {
      node.setAttribute('aria-pressed', String(node.dataset.layout === visible));
      node.hidden = narrow.matches && node.dataset.layout === 'split';
    }
  }
  for (const [key, symbol, title] of choices) {
    const node = el<HTMLButtonElement>(`<button type="button">${icon(symbol)}${esc(title)}</button>`);
    node.dataset.layout = key;
    node.onclick = () => choose(key);
    layouts.append(node);
  }
  const adapt = (): void => choose(layout);
  narrow.addEventListener('change', adapt);
  adapt();
  splitHandle(main);

  const time = yardTool('moon', t('Night preview'), () => {
    preview.night = !ed.night();
    ed.syncEnvironment();
    time.setAttribute('aria-pressed', String(preview.night));
  });
  time.setAttribute('aria-pressed', String(!!ed.night()));
  find(panel, '.yard-tools').append(
    time,
    yardTool('house', t('Reset'), () => ed.view.home()),
  );
  let pending = 0;
  let requestedGate: number | undefined;
  let gateTimer = 0;
  function cancelGate(): void {
    requestedGate = undefined;
    window.clearTimeout(gateTimer);
    delete preview.gateDemo;
  }
  function refresh(): void {
    pending = 0;
    const yard = draft();
    if (!validYard(yard)) return;
    preview.yard = structuredClone(yard);
    ed.syncYard();
    // Build the new mechanism at its saved position before setting a temporary
    // motion target. Neither the draft nor a linked device is touched.
    if (requestedGate !== undefined) {
      preview.gateDemo = requestedGate;
      requestedGate = undefined;
      ed.syncYard();
      const returnAfterMs = 1800;
      gateTimer = window.setTimeout(() => {
        delete preview.gateDemo;
        ed.syncYard();
        ed.view.redraw();
      }, returnAfterMs);
    }
    ed.view.redraw();
  }
  return {
    showPlan() {
      if (layout === 'model') choose(narrow.matches ? 'plan' : 'split');
    },
    playGate(index) {
      if (draft().gates[index].entity || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      requestedGate = index;
      pending ||= requestAnimationFrame(refresh);
    },
    update() {
      cancelGate();
      pending ||= requestAnimationFrame(refresh);
    },
    close() {
      cancelGate();
      narrow.removeEventListener('change', adapt);
      cancelAnimationFrame(pending);
      placeholder.replaceWith(host);
      delete ed.yardPreview;
      ed.insets3d?.();
      ed.syncEnvironment();
      ed.update();
      ed.mode.refresh?.();
      requestAnimationFrame(() => {
        if (!ed.yardPreview && ed.mode.id === 'outside') ed.view.flyTo(previous);
      });
    },
  };
}
