// "Home Twin 0.6.2 is out": the editor in Home Assistant tells of a newer release, once for each, with a few lines on what
// changed and where to install it (the owner, 2026-12-16: a user kept an editor older than the fix of his own report a day
// after it was released; HACS shows the update under Settings → Updates, and people miss it).
//
// Only in the editor itself, never on the dashboards and cards made with it, and only where this editor is a release
// (RELEASE, stamped by the release workflow): the site always serves the newest, and a copy of the code put into a test Home
// Assistant is no installed release. The service says which release is the newest and what changed in each, in the editor's
// language (GET <api>/api/whats-new, the ai-build repository's tools/whats-new.ts): an older editor learns of a newer one
// from it. The release closed here is kept in this browser only: without it the popup may just come again.
import {RELEASE} from '../gen/release.gen.js';
import {getLang, t} from '../i18n/i18n.ts';
import {el, esc, find} from './ui.ts';
import {icon} from './icons.ts';
import {holdFocus} from './keyboard.ts';

/** A release and what changed in it, as the service gives them (its whats-new.ts Release). */
export interface ReleaseNotes {
  /** "0.6.2" */
  version: string;
  /** A line or two, in the editor's language. */
  notes: string[];
}

/** The service's answer: the newest release it tells of, and the notes of the releases up to it, newest first. */
export interface WhatsNew {
  latest: string | null;
  releases: ReleaseNotes[];
}

// Where this browser keeps the release whose popup was closed.
const CLOSED_STORE = 'home-twin:whats-new-closed';
// The most releases the popup lists: someone far behind sees the newest ones.
const MOST_RELEASES = 3;
// How often the popup looks again whether another window (an answer to a report, the AI build) is still open.
const WAIT_MS = 2000;
// Home Assistant's own page of updates: a release in HACS is installed from there.
const UPDATES_PAGE = '/config/updates';

/** A version's numbers ("v0.6.2" → [0, 6, 2]); null when it is not one. */
export function versionNumbers(version: string): number[] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** Whether version a is newer than version b; false when either is no version. */
export function isNewer(a: string, b: string): boolean {
  const first = versionNumbers(a);
  const second = versionNumbers(b);
  if (!first || !second) return false;
  for (let place = 0; place < 3; place++) {
    if (first[place] !== second[place]) return first[place] > second[place];
  }
  return false;
}

/** The releases to tell of: newer than this editor, up to the newest the service tells of, newest first, a few at most. */
export function releasesSince(whatsNew: WhatsNew, own: string): ReleaseNotes[] {
  const latest = whatsNew.latest;
  if (!latest) return [];
  return whatsNew.releases
    .filter(release => isNewer(release.version, own) && !isNewer(release.version, latest))
    .sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1))
    .slice(0, MOST_RELEASES);
}

/** Whether to tell of the newest release: it is newer than this editor and its popup was not closed in this browser. */
export function shouldTell(whatsNew: WhatsNew, own: string, closed: string | null): boolean {
  const latest = whatsNew.latest;
  if (!latest || !versionNumbers(own)) return false;
  if (!isNewer(latest, own)) return false;
  return latest !== closed;
}

function readClosed(): string | null {
  try {
    return localStorage.getItem(CLOSED_STORE);
  } catch {
    return null; // storage closed (a private window): the popup may come again
  }
}

function keepClosed(version: string): void {
  try {
    localStorage.setItem(CLOSED_STORE, version);
  } catch {}
}

function isReleaseNotes(value: unknown): value is ReleaseNotes {
  const release = value as ReleaseNotes | null;
  return (
    typeof release?.version === 'string' &&
    Array.isArray(release.notes) &&
    release.notes.every(note => typeof note === 'string')
  );
}

/** What the service at api says of the releases, in this language; null when it does not answer (offline, an older service). */
export async function loadWhatsNew(api: string, lang: string): Promise<WhatsNew | null> {
  try {
    const response = await fetch(`${api}/api/whats-new?lang=${encodeURIComponent(lang)}`, {
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {latest?: unknown; releases?: unknown};
    const latest = typeof body.latest === 'string' ? body.latest : null;
    const releases = Array.isArray(body.releases) ? body.releases.filter(isReleaseNotes) : [];
    return {latest, releases};
  } catch {
    return null;
  }
}

/** Opens Home Assistant's page of updates in the page the panel lives in (HA's own navigation). */
function openUpdatesPage(): void {
  const page = window.parent !== window ? window.parent : window;
  page.history.pushState(null, '', UPDATES_PAGE);
  page.dispatchEvent(new CustomEvent('location-changed'));
}

/** One release: its number (none when the title already says it), then its lines. */
function releaseHtml(release: ReleaseNotes, withNumber: boolean): string {
  const lines = release.notes.map(note => `<li>${esc(note)}</li>`).join('');
  const number = withNumber ? `<small>${esc(release.version)}</small>` : '';
  return `<div class="whats-new-release">
    ${number}
    <ul>${lines}</ul>
  </div>`;
}

/** Shows the popup; the release counts as told when it is closed, whichever way. */
function openWhatsNew(latest: string, releases: ReleaseNotes[]): void {
  const onlyTheTitlesRelease = releases.length === 1 && releases[0].version === latest;
  const releasesHtml = releases.map(release => releaseHtml(release, !onlyTheTitlesRelease)).join('');
  const box = el(`<div class="keys report-ask whats-new">
    <div class="keys-box glass report-box" role="dialog" aria-labelledby="whats-new-title">
      <div class="report-head">
        <b id="whats-new-title">${icon('sparkles', 17)}<span>${esc(t('Home Twin {0} is out', latest))}</span></b>
        <button type="button" class="ib" data-a="close" title="${esc(t('Close'))}">${icon('x', 16)}</button>
      </div>
      ${releasesHtml}
      <p>${esc(t('Install it in Settings → Updates (or in HACS), then restart Home Assistant.'))}</p>
      <div class="area-btns">
        <button type="button" data-a="later">${esc(t('Later'))}</button>
        <button type="button" class="primary" data-a="open">${esc(t('Open updates'))}</button>
      </div>
    </div>
  </div>`);
  document.body.append(box);
  const openButton = find<HTMLButtonElement>(box, '[data-a=open]');
  const close = (): void => {
    keepClosed(latest);
    held.release();
    box.remove();
  };
  const held = holdFocus(box, {first: openButton, onEscape: close});
  find(box, '[data-a=close]').onclick = close;
  find(box, '[data-a=later]').onclick = close;
  openButton.onclick = () => {
    close();
    openUpdatesPage();
  };
}

// The windows the popup waits for: the editor's own (an answer to a report, a question), any dialog, and the AI build's
// screens (ai-build.ts: one .aib while they are open, removed when they close).
const OTHER_WINDOWS = '.keys, [role=dialog], .aib';

/**
 * Whether another window is open over the editor: the popup waits for it. Only a window on the screen counts: the shell
 * keeps some hidden all the time (the keyboard shortcuts).
 */
function anotherWindowOpen(): boolean {
  const windows = [...document.querySelectorAll<HTMLElement>(OTHER_WINDOWS)];
  return windows.some(other => other.getClientRects().length > 0);
}

/** Shows the popup once no other window is open. */
function openWhenFree(latest: string, releases: ReleaseNotes[]): void {
  if (!anotherWindowOpen()) return openWhatsNew(latest, releases);
  const timer = setInterval(() => {
    if (anotherWindowOpen()) return;
    clearInterval(timer);
    openWhatsNew(latest, releases);
  }, WAIT_MS);
}

/** Asks the service at api whether a newer release is out, and tells of it once. Nothing where this editor is no release. */
export async function tellOfNewerRelease(api: string): Promise<void> {
  if (!versionNumbers(RELEASE)) return;
  const whatsNew = await loadWhatsNew(api, getLang());
  const latest = whatsNew?.latest;
  if (!whatsNew || !latest || !shouldTell(whatsNew, RELEASE, readClosed())) return;
  openWhenFree(latest, releasesSince(whatsNew, RELEASE));
}
