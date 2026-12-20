// Cameras over the dashboard (a wish from a user's home, Facebook, 2026-12-15): every camera of the home on one screen, and
// a window when the doorbell rings (look/doorbell.ts) with the door's camera. Both are windows over the 3D in the camera
// window's own look (card.css .camera-dialog). Their frames are Home Assistant's camera stills, fetched anew every few
// seconds while the window is open: a still works for every camera and every browser, where a live stream would hold a
// connection per camera on a wall tablet. A tap on a camera opens Home Assistant's own window for it, with its live stream.
import {t, clock} from '../i18n/i18n.ts';
import type {SecurityCamera} from './security.ts';

/** How often a camera's still is fetched anew: on the cameras' screen, and in the doorbell's window. */
export const WALL_FRAME_MS = 2000;
export const DOORBELL_FRAME_MS = 1000;
/** The doorbell's window closes by itself after this long. */
export const DOORBELL_OPEN_MS = 3 * 60_000;

/** What the windows need from the dashboard. */
export interface CameraWindows {
  /** The address of a camera's still now (its token changes every few minutes); null: no picture. */
  frameOf(entity: string): string | null;
  /** Home Assistant's own window for a camera, with its live stream. */
  openCamera(entity: string): void;
}

/** A doorbell's window, open: a new ring of the same doorbell only says when. */
export interface DoorbellWindow {
  rangAgain(at: number): void;
}

const escapeHtml = (value: unknown): string => {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return String(value ?? '').replace(/[&<>"']/g, character => entities[character]);
};

/** Every camera on one screen; host is the dashboard's shadow root. Opened again while open: nothing. */
export function openCameraWall(
  host: ShadowRoot,
  cameras: readonly SecurityCamera[],
  windows: CameraWindows,
): void {
  if (host.querySelector('.cam-wall')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'camera-dialog cam-wall';
  dialog.setAttribute('aria-labelledby', 'cam-wall-title');
  const tiles = cameras
    .map(
      camera => `<button class="cam-tile cam-wall-tile loading" data-id="${escapeHtml(camera.entity)}" aria-label="${escapeHtml(camera.name)}: ${escapeHtml(t('open camera'))}">
      <img alt="" decoding="async"><span class="cam-badge"><i></i>${escapeHtml(camera.name)}</span><time class="cam-time"></time><span class="cam-empty">${escapeHtml(t('No image'))}</span></button>`,
    )
    .join('');
  dialog.innerHTML = `<header><div><h2 id="cam-wall-title">${escapeHtml(t('Cameras'))}</h2><p>${escapeHtml(t('{0, plural, one {# camera} other {# cameras}}', cameras.length))}</p></div>
    <button class="dialog-close" aria-label="${escapeHtml(t('Close'))}" autofocus>×</button></header><div class="cam-wall-grid">${tiles}</div>`;
  host.append(dialog);
  const refresh = (): void => {
    if (document.hidden) return;
    for (const tile of dialog.querySelectorAll<HTMLElement>('.cam-wall-tile'))
      showFrame(tile, windows.frameOf(tile.dataset.id ?? ''));
  };
  refresh();
  const timer = setInterval(refresh, WALL_FRAME_MS);
  dialog.addEventListener('click', event => {
    const tile = (event.target as Element).closest<HTMLElement>('.cam-wall-tile');
    if (tile?.dataset.id) windows.openCamera(tile.dataset.id);
  });
  closeable(dialog, () => clearInterval(timer));
  dialog.showModal();
}

/** The doorbell rang: who is at the door, by its camera; host is the dashboard's shadow root. */
export function openDoorbellWindow(
  host: ShadowRoot,
  doorbell: {name: string; at: number},
  camera: SecurityCamera | null,
  windows: CameraWindows,
): DoorbellWindow {
  host.querySelector<HTMLDialogElement>('.doorbell-dialog')?.close();
  const dialog = document.createElement('dialog');
  dialog.className = 'camera-dialog doorbell-dialog';
  dialog.setAttribute('aria-labelledby', 'doorbell-title');
  const feed = camera
    ? `<div class="cam-tile doorbell-feed loading"><img alt="${escapeHtml(camera.name)}" decoding="async"><span class="cam-badge"><i></i>${escapeHtml(camera.name)}</span><time class="cam-time"></time><span class="cam-empty">${escapeHtml(t('No image'))}</span></div>`
    : '';
  const openButton = camera ? `<button class="doorbell-open">${escapeHtml(t('Open camera'))}</button>` : '';
  dialog.innerHTML = `<header><div><h2 id="doorbell-title">${escapeHtml(t('Someone is at the door'))}</h2><p class="doorbell-when"></p></div>
    <button class="dialog-close" aria-label="${escapeHtml(t('Close'))}">×</button></header>${feed}<footer class="doorbell-actions">${openButton}<button class="doorbell-done" autofocus>${escapeHtml(t('Close'))}</button></footer>`;
  host.append(dialog);
  const when = dialog.querySelector<HTMLElement>('.doorbell-when')!; // in the markup above
  const rang = (at: number): void => {
    when.textContent = `${doorbell.name} · ${clock(at)}`;
  };
  rang(doorbell.at);
  const tile = dialog.querySelector<HTMLElement>('.doorbell-feed');
  const refresh = (): void => {
    if (tile && camera && !document.hidden) showFrame(tile, windows.frameOf(camera.entity));
  };
  refresh();
  const timer = setInterval(refresh, DOORBELL_FRAME_MS);
  let closeTimer = setTimeout(() => dialog.close(), DOORBELL_OPEN_MS);
  dialog.querySelector('.doorbell-open')?.addEventListener('click', () => {
    if (camera) windows.openCamera(camera.entity);
  });
  dialog.querySelector('.doorbell-done')!.addEventListener('click', () => dialog.close()); // in the markup above
  closeable(dialog, () => {
    clearInterval(timer);
    clearTimeout(closeTimer);
  });
  dialog.showModal();
  return {
    rangAgain(at) {
      rang(at);
      clearTimeout(closeTimer);
      closeTimer = setTimeout(() => dialog.close(), DOORBELL_OPEN_MS);
    },
  };
}

// A new still loads off to the side and then takes the old one's place: swapping the address on the fly would flash an
// empty tile. The time over it is when the still came.
function showFrame(tile: HTMLElement, address: string | null): void {
  if (!address) {
    tile.classList.remove('loading');
    tile.classList.add('empty');
    return;
  }
  const next = new Image();
  next.onload = () => {
    const image = tile.querySelector('img');
    if (image) image.src = next.src;
    const time = tile.querySelector('time');
    if (time) time.textContent = clock(new Date(), {second: '2-digit'});
    tile.classList.remove('loading', 'empty');
  };
  next.onerror = () => {
    tile.classList.remove('loading');
    tile.classList.add('empty');
  };
  next.src = address + (address.includes('?') ? '&' : '?') + '_=' + Date.now();
}

// The window's × closes it, as a press on its backdrop does; closed, it is gone with its timers.
function closeable(dialog: HTMLDialogElement, stop: () => void): void {
  dialog.querySelector('.dialog-close')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const outside =
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom;
    if (outside) dialog.close();
  });
  dialog.addEventListener(
    'close',
    () => {
      stop();
      dialog.remove();
    },
    {once: true},
  );
}
