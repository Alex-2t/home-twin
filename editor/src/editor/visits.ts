// What people do in the editor, told to the AI build's service (POST <api>/api/visits, the ai-build repository's
// tools/visits.ts) for the developer's statistics: where a visitor came from and how far they got (opened the editor, an
// example, their own plan, the 3D view, furniture placed, the AI build, sign-in, the payment, a click on "Star on
// GitHub"). Most never sign in, so a visitor is a random id this browser keeps. Nothing of the plan goes: no names of rooms,
// no pictures, no devices, no places. On our site the first event also says which site linked here (its domain only) and the
// link's ref or utm_source; in Home Assistant's panel neither (the address there is the owner's own).
// From Home Assistant's panel the events never go with the account: the integration sends them without its session
// (custom_components/home_twin/ai.py PATHS_WITHOUT_ACCOUNT), and the panel starts them only when the integration says that it
// does (ai-from-ha.ts). On our site the browser sends its session with them, so a signed-in visitor's are tied to the account.
// Each kind is told once per page load, but 'furniture': it goes at the first piece placed by hand, then with the pieces
// placed since, every HEARTBEAT_SECONDS and when the page goes out of sight. A piece is told only as its catalog card and
// the kind of room it went into (a bedroom, a kitchen), never the room's own name or where in it.
// 'builder' says where the visitor's own home stands in the builder (the owner, 2026-12-16: how far people got, whether they
// made a dashboard): which steps are begun, done or put off, whether the Home Twin dashboard is there (Home Assistant only),
// and how many rooms, pieces of furniture, lights, devices and sensors the home has. Only step names and counts. It goes
// when it changed, checked with the heartbeat and when the page goes out of sight; examples and published homes never.
// While the page is in sight, a heartbeat ('here') every HEARTBEAT_SECONDS lets the developer's live view show who is in
// the editor now; the service keeps it in memory only. A failed send is dropped: the editor never waits for it.
// In Home Assistant's panel nothing goes until the user says yes (hacs/default#16050, 2026-12-18: statistics sent to the
// developer's server have to be opt-in there, off by default): the editor asks once in each browser (stats-ask.ts), the
// answer is kept in this browser, and Settings turns it on or off at once. Not asked yet, or no: nothing is told, no
// heartbeat, and no visitor id is made; a no also forgets the id this browser had. On our site the statistics go as before.
import {getLang} from '../i18n/i18n.ts';
import type {OnboardingStepId, RoomKind} from '../core/types.ts';

/** Where the events go: the service's address ('' on our site), and whether the editor is Home Assistant's panel. */
export interface VisitPlace {
  api?: string;
  inHa?: boolean;
}

/** What a visitor did, as the service takes it (its VISIT_EVENTS). */
export type VisitEvent =
  | 'open'
  | 'example'
  | 'own-plan'
  | '3d'
  | 'furniture'
  | 'ai-open'
  | 'sign-in'
  | 'checkout'
  | 'builder'
  | 'star'
  | 'here';

/** Pieces of one catalog card placed by hand into one kind of room. */
export interface PlacedCount {
  /** The catalog card: a model's id, or "model:variant" for a look's own card (catalog-cards.ts CatalogCard.key). */
  card: string;
  /** The kind of room it went into (overview.ts roomKind; 'room' when the name says none). */
  room: RoomKind;
  count: number;
}

/** Where one step of the builder stands, as the statistics name it: begun, done, or put off for later. */
export type BuilderStepState = 'started' | 'done' | 'later';

/** Where the visitor's own home stands in the builder: step names and counts only, nothing that says what the home is. */
export interface BuilderNote {
  /** The steps begun, done or put off; a step not begun is not there. */
  steps: Partial<Record<OnboardingStepId, BuilderStepState>>;
  /** In Home Assistant: whether the Home Twin dashboard is there; null on the site, which has none. */
  dashboard: boolean | null;
  counts: {rooms: number; furniture: number; lights: number; devices: number; sensors: number};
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
  /** With 'builder': where the visitor's own home stands in the builder now. */
  builder?: BuilderNote;
}

/** This browser's answer to "Share usage statistics?" in Home Assistant's panel. */
export type StatsChoice = 'yes' | 'no';

// Where this browser keeps its visitor id on our site.
const VISITOR_STORE = 'home-twin:visitor';
// And in Home Assistant's panel. Releases before 0.9.1 kept it under the site's name there and sent it with the account's
// session, so the service may know whose that id is: the panel has a new id of its own, and the old one is forgotten.
const PANEL_VISITOR_STORE = 'home-twin:stats-visitor';
// Where this browser keeps its answer to "Share usage statistics?".
const CHOICE_STORE = 'home-twin:stats';
const VISITOR_ID = /^[A-Za-z0-9_-]{8,40}$/;
const VISITOR_BYTES = 12;
// How often the page says it is still here while in sight.
const HEARTBEAT_SECONDS = 30;
// A ref longer than this, or with other characters, is not sent.
const REF = /^[A-Za-z0-9._-]{1,40}$/;
// At most this many card-and-room lines go in one note, so a note stays well under the service's MOST_VISIT_BYTES (2048).
export const MOST_PLACED_PER_NOTE = 16;

/** Where the events go; null until the editor starts. */
let place: VisitPlace | null = null;
/** Whether the events go now: on our site from the start, in Home Assistant's panel only after a yes. */
let telling = false;
/** The heartbeat's timer while the events go. */
let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
/** The kinds told on this page load. */
const told = new Set<VisitEvent>();
/** The pieces placed since the last 'furniture' note, by "card|room". */
const placedSince = new Map<string, PlacedCount>();
/** Reads where the visitor's own home stands in the builder (null: no home of theirs is open); none until watchBuilder. */
let readBuilder: (() => BuilderNote | null) | null = null;
/** The last 'builder' note told, as its JSON: the same again is not told. */
let builderTold = '';

/** A new random visitor id: 16 characters of base64url. */
function newVisitorId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(VISITOR_BYTES));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/**
 * This browser's visitor id on our site or in Home Assistant's panel, made the first time; null when storage is closed (a
 * private window).
 */
export function visitorId(inHa: boolean): string | null {
  const store = inHa ? PANEL_VISITOR_STORE : VISITOR_STORE;
  try {
    if (inHa) localStorage.removeItem(VISITOR_STORE);
    const kept = localStorage.getItem(store);
    if (kept && VISITOR_ID.test(kept)) return kept;
    const made = newVisitorId();
    localStorage.setItem(store, made);
    return made;
  } catch {
    return null;
  }
}

/** This browser's answer in Home Assistant's panel; null while not asked. Storage closed (a private window): no, unasked. */
export function statsChoice(): StatsChoice | null {
  try {
    const kept = localStorage.getItem(CHOICE_STORE);
    if (kept === 'yes' || kept === 'no') return kept;
    return null;
  } catch {
    return 'no';
  }
}

/** Keeps the answer and acts on it at once: yes starts telling, no stops it and forgets this browser's visitor id. */
export function setStatsChoice(choice: StatsChoice): void {
  try {
    localStorage.setItem(CHOICE_STORE, choice);
    if (choice === 'no') {
      localStorage.removeItem(VISITOR_STORE);
      localStorage.removeItem(PANEL_VISITOR_STORE);
    }
  } catch {
    // storage closed: the answer holds for this page load only
  }
  if (!place) return;
  if (choice === 'yes') beginTelling();
  else stopTelling();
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
  const note: VisitNote = {visitor: visitorId(inHa), event, lang};
  if (inHa || !first) return note;
  const from = referrerDomain(document.referrer, location.hostname);
  const ref = linkRef(location.search);
  if (from) note.from = from;
  if (ref) note.ref = ref;
  return note;
}

/** Tells the service what the visitor did, once per kind on this page load; nothing before startVisits or a yes in HA. */
export function noteVisit(event: VisitEvent): void {
  if (!place || !telling || told.has(event)) return;
  const first = told.size === 0;
  told.add(event);
  send(visitNote(event, !!place.inHa, getLang(), first));
}

/** Counts a piece placed by hand; the first one on this page load is told at once, the others with the next note. */
export function notePlaced(card: string, room: RoomKind): void {
  if (!telling) return;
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
  if (!place || !telling || !placedSince.size) return;
  const lines = [...placedSince.values()];
  placedSince.clear();
  told.add('furniture');
  for (const placed of placedNotes(lines)) {
    send({...visitNote('furniture', !!place.inHa, getLang(), false), placed});
  }
}

/** Lets the editor say where the visitor's own home stands in the builder: told whenever it changed (tellBuilder). */
export function watchBuilder(read: () => BuilderNote | null): void {
  readBuilder = read;
}

/** Tells the service where the visitor's own home stands in the builder, when it changed since the last note. */
function tellBuilder(): void {
  if (!place || !telling || !readBuilder) return;
  let note: BuilderNote | null;
  try {
    note = readBuilder();
  } catch {
    return; // the statistics never get in the editor's way
  }
  if (!note) return;
  const text = JSON.stringify(note);
  if (text === builderTold) return;
  builderTold = text;
  send({...visitNote('builder', !!place.inHa, getLang(), false), builder: note});
}

/** Says the page is still here, when it is in sight. */
function heartbeat(): void {
  if (!place || !telling || document.visibilityState !== 'visible') return;
  send(visitNote('here', !!place.inHa, getLang(), false));
}

/**
 * What goes every HEARTBEAT_SECONDS, and when the page goes out of sight or back: the pieces placed, where the home stands
 * in the builder when that changed, the heartbeat.
 */
function tellNow(): void {
  tellPlaced();
  tellBuilder();
  heartbeat();
}

function send(note: VisitNote): void {
  if (!place || !telling) return;
  fetch(`${place.api || ''}/api/visits`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify(note),
    keepalive: true,
  }).catch(() => {}); // the statistics only miss one event
}

/**
 * Starts the statistics for the service at `where`. On our site they go at once; in Home Assistant's panel only when this
 * browser said yes (setStatsChoice, then at once).
 */
export function startVisits(where: VisitPlace): void {
  if (place) return;
  place = where;
  // out of sight: the pieces placed go before the page may be closed; back in sight: the heartbeat at once
  document.addEventListener('visibilitychange', tellNow);
  const allowed = !where.inHa || statsChoice() === 'yes';
  if (allowed) beginTelling();
}

/** Tells the service the editor is open, and beats while in sight. */
function beginTelling(): void {
  if (telling) return;
  telling = true;
  noteVisit('open');
  heartbeatTimer = setInterval(tellNow, HEARTBEAT_SECONDS * 1000);
}

/** Stops at once: no heartbeat, and what was waiting to go is dropped. A yes later starts again from 'open'. */
function stopTelling(): void {
  telling = false;
  clearInterval(heartbeatTimer);
  heartbeatTimer = undefined;
  told.clear();
  placedSince.clear();
  builderTold = '';
}
