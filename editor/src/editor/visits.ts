// What people do in the editor, told to the AI build's service (POST <api>/api/visits, the ai-build repository's
// tools/visits.ts) for the developer's statistics: where a visitor came from and how far they got (opened the editor, an
// example, their own plan, the 3D view, the AI build, sign-in, the payment). Most never sign in, so a visitor is a random
// id this browser keeps; the service ties it to an account when the browser is signed in. Nothing of the plan goes: no
// names of rooms, no pictures, no devices. On our site the first event also says which site linked here (its domain
// only) and the link's ref or utm_source; in Home Assistant's panel neither (the address there is the owner's own).
// Each kind is told once per page load. While the page is in sight, a heartbeat ('here') every HEARTBEAT_SECONDS lets the
// developer's live view show who is in the editor now; the service keeps it in memory only. A failed send is dropped: the
// editor never waits for it.
import {getLang} from '../i18n/i18n.ts';

/** Where the events go: the service's address ('' on our site), and whether the editor is Home Assistant's panel. */
export interface VisitPlace {
  api?: string;
  inHa?: boolean;
}

/** What a visitor did, as the service takes it (its VISIT_EVENTS). */
export type VisitEvent = 'open' | 'example' | 'own-plan' | '3d' | 'ai-open' | 'sign-in' | 'checkout' | 'here';

/** One event as it is sent. */
export interface VisitNote {
  visitor: string | null;
  event: VisitEvent;
  lang: string;
  /** The site that linked here (its domain), on our site's first event only. */
  from?: string;
  /** The link's ref or utm_source, on our site's first event only. */
  ref?: string;
}

// Where this browser keeps its visitor id.
const VISITOR_STORE = 'home-twin:visitor';
const VISITOR_ID = /^[A-Za-z0-9_-]{8,40}$/;
const VISITOR_BYTES = 12;
// How often the page says it is still here while in sight.
const HEARTBEAT_SECONDS = 30;
// A ref longer than this, or with other characters, is not sent.
const REF = /^[A-Za-z0-9._-]{1,40}$/;

/** Where the events go; null until the editor starts telling them. */
let place: VisitPlace | null = null;
/** The kinds told on this page load. */
const told = new Set<VisitEvent>();

/** A new random visitor id: 16 characters of base64url. */
function newVisitorId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(VISITOR_BYTES));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/** This browser's visitor id, made the first time; null when storage is closed (a private window). */
export function visitorId(): string | null {
  try {
    const kept = localStorage.getItem(VISITOR_STORE);
    if (kept && VISITOR_ID.test(kept)) return kept;
    const made = newVisitorId();
    localStorage.setItem(VISITOR_STORE, made);
    return made;
  } catch {
    return null;
  }
}

/** The domain of the site that linked here ("www.reddit.com"); none for our own site or no referrer. */
export function referrerDomain(referrer: string, ownHost: string): string | undefined {
  try {
    const host = new URL(referrer).hostname;
    if (!host || host === ownHost) return undefined;
    return host;
  } catch {
    return undefined;
  }
}

/** The link's own label: ?ref=, else ?utm_source=; none when there is none or it is not a plain word. */
export function linkRef(search: string): string | undefined {
  const params = new URLSearchParams(search);
  const ref = params.get('ref') || params.get('utm_source') || '';
  return REF.test(ref) ? ref : undefined;
}

/** The event as it is sent: with where the visitor came from on our site's first event. */
export function visitNote(event: VisitEvent, inHa: boolean, lang: string, first: boolean): VisitNote {
  const note: VisitNote = {visitor: visitorId(), event, lang};
  if (inHa || !first) return note;
  const from = referrerDomain(document.referrer, location.hostname);
  const ref = linkRef(location.search);
  if (from) note.from = from;
  if (ref) note.ref = ref;
  return note;
}

/** Tells the service what the visitor did, once per kind on this page load; nothing before startVisits. */
export function noteVisit(event: VisitEvent): void {
  if (!place || told.has(event)) return;
  const first = told.size === 0;
  told.add(event);
  send(visitNote(event, !!place.inHa, getLang(), first));
}

/** Says the page is still here, when it is in sight. */
function heartbeat(): void {
  if (!place || document.visibilityState !== 'visible') return;
  send(visitNote('here', !!place.inHa, getLang(), false));
}

function send(note: VisitNote): void {
  if (!place) return;
  fetch(`${place.api || ''}/api/visits`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify(note),
    keepalive: true,
  }).catch(() => {}); // the statistics only miss one event
}

/** Starts telling the service at `where` what the visitor does, tells it the editor is open, and beats while in sight. */
export function startVisits(where: VisitPlace): void {
  if (place) return;
  place = where;
  noteVisit('open');
  setInterval(heartbeat, HEARTBEAT_SECONDS * 1000);
  // back in sight: at once, not half a minute later
  document.addEventListener('visibilitychange', heartbeat);
}
