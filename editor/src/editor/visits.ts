// What people do in the editor, told to the AI build's service (POST <api>/api/visits, the ai-build repository's
// tools/visits.ts) for the developer's statistics: where a visitor came from and how far they got (opened the editor, an
// example, their own plan, the 3D view, furniture placed, the AI build, sign-in, the payment). Most never sign in, so a
// visitor is a random id this browser keeps; the service ties it to an account when the browser is signed in. Nothing of
// the plan goes: no names of rooms, no pictures, no devices, no places. On our site the first event also says which site
// linked here (its domain only) and the link's ref or utm_source; in Home Assistant's panel neither (the address there is
// the owner's own).
// Each kind is told once per page load, but 'furniture': it goes at the first piece placed by hand, then with the pieces
// placed since, every HEARTBEAT_SECONDS and when the page goes out of sight. A piece is told only as its catalog card and
// the kind of room it went into (a bedroom, a kitchen), never the room's own name or where in it.
// While the page is in sight, a heartbeat ('here') every HEARTBEAT_SECONDS lets the developer's live view show who is in
// the editor now; the service keeps it in memory only. A failed send is dropped: the editor never waits for it.
import {getLang} from '../i18n/i18n.ts';
import type {RoomKind} from '../core/types.ts';

/** Where the events go: the service's address ('' on our site), and whether the editor is Home Assistant's panel. */
export interface VisitPlace {
  api?: string;
  inHa?: boolean;
}

/** What a visitor did, as the service takes it (its VISIT_EVENTS). */
export type VisitEvent =
  'open' | 'example' | 'own-plan' | '3d' | 'furniture' | 'ai-open' | 'sign-in' | 'checkout' | 'here';

/** Pieces of one catalog card placed by hand into one kind of room. */
export interface PlacedCount {
  /** The catalog card: a model's id, or "model:variant" for a look's own card (catalog-cards.ts CatalogCard.key). */
  card: string;
  /** The kind of room it went into (overview.ts roomKind; 'room' when the name says none). */
  room: RoomKind;
  count: number;
}

/** One event as it is sent. */
export interface VisitNote {
  visitor: string | null;
  event: VisitEvent;
  lang: string;
  /** The site that linked here (its domain), on our site's first event only. */
  from?: string;
  /** The link's ref or utm_source, on our site's first event only. */
  ref?: string;
  /** With 'furniture': the pieces placed since the last such note. */
  placed?: PlacedCount[];
}

// Where this browser keeps its visitor id.
const VISITOR_STORE = 'home-twin:visitor';
const VISITOR_ID = /^[A-Za-z0-9_-]{8,40}$/;
const VISITOR_BYTES = 12;
// How often the page says it is still here while in sight.
const HEARTBEAT_SECONDS = 30;
// A ref longer than this, or with other characters, is not sent.
const REF = /^[A-Za-z0-9._-]{1,40}$/;
// At most this many card-and-room lines go in one note, so a note stays well under the service's MOST_VISIT_BYTES (2048).
export const MOST_PLACED_PER_NOTE = 16;

/** Where the events go; null until the editor starts telling them. */
let place: VisitPlace | null = null;
/** The kinds told on this page load. */
const told = new Set<VisitEvent>();
/** The pieces placed since the last 'furniture' note, by "card|room". */
const placedSince = new Map<string, PlacedCount>();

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

/** Counts a piece placed by hand; the first one on this page load is told at once, the others with the next note. */
export function notePlaced(card: string, room: RoomKind): void {
  if (!place) return;
  const key = `${card}|${room}`;
  const counted = placedSince.get(key);
  if (counted) counted.count += 1;
  else placedSince.set(key, {card, room, count: 1});
  if (!told.has('furniture')) tellPlaced();
}

/** The lines of pieces placed, split into notes of at most MOST_PLACED_PER_NOTE lines. */
export function placedNotes(lines: PlacedCount[]): PlacedCount[][] {
  const notes: PlacedCount[][] = [];
  for (let start = 0; start < lines.length; start += MOST_PLACED_PER_NOTE) {
    notes.push(lines.slice(start, start + MOST_PLACED_PER_NOTE));
  }
  return notes;
}

/** Tells the service the pieces placed since the last 'furniture' note, if there are any. */
function tellPlaced(): void {
  if (!place || !placedSince.size) return;
  const lines = [...placedSince.values()];
  placedSince.clear();
  told.add('furniture');
  for (const placed of placedNotes(lines)) {
    send({...visitNote('furniture', !!place.inHa, getLang(), false), placed});
  }
}

/** Says the page is still here, when it is in sight. */
function heartbeat(): void {
  if (!place || document.visibilityState !== 'visible') return;
  send(visitNote('here', !!place.inHa, getLang(), false));
}

/** What goes every HEARTBEAT_SECONDS, and when the page goes out of sight or back: the pieces placed, the heartbeat. */
function tellNow(): void {
  tellPlaced();
  heartbeat();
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
  setInterval(tellNow, HEARTBEAT_SECONDS * 1000);
  // out of sight: the pieces placed go before the page may be closed; back in sight: the heartbeat at once
  document.addEventListener('visibilitychange', tellNow);
}
