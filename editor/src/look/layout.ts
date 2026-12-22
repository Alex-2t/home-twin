// Layout of the Preview dashboard (D-050, “Customize panel”): which cards and in what order — like the Android quick settings
// shade: “Add to panel” slides out alongside, cards and devices are dragged there and back.
// Built-in cards — one each (a removed one can be brought back), “Favorites” — as many as you like, each with its own HA entities.
// Stored in the plan, like the scene settings: the home travels into the HA card together with the layout. Overview — plan.panel,
// room screen — room.panel on each room (its own ROOM_BUILTIN cards, its own “Favorites”).
//   panel = {cards: [{id} | {id, type: 'entities', title, entities: [entity_id]}], removed: [built-in id]}
// A built-in card that is neither in cards nor in removed (the layout was saved before it appeared) takes its default place —
// new sections are not lost for those who have already customized the panel. No DOM.
import {N} from '../i18n/i18n.ts';
import {hasStoreys, storeyRooms, storeysOf} from '../core/storeys.ts';
import type {ClimateCardView, PanelCard, PanelLayout, Plan} from '../core/types.ts';

// Only the navigation lists follow this order. The plan and the statistics colours stay in drawing order.
export function roomButtons<T extends {buttonOrder?: number}>(rooms: T[]): T[] {
  const last = Number.MAX_SAFE_INTEGER;
  return [...rooms].sort((a, b) => (a.buttonOrder ?? last) - (b.buttonOrder ?? last));
}

/**
 * The whole order with the rooms shown put in their new order (a room dragged on the strip or in “Rooms”,
 * look/room-reorder.ts): one floor shows only its rooms, so they take one another's places and the other floors' rooms keep theirs. A room shown that is
 * not in `order` goes to the end.
 */
export function reorderShown(order: string[], shown: string[]): string[] {
  const shownSet = new Set(shown);
  const rest = shown.filter(id => !order.includes(id));
  const inOrder = shown.filter(id => order.includes(id));
  let next = 0;
  const merged = order.map(id => (shownSet.has(id) ? inOrder[next++] : id));
  return [...merged, ...rest];
}

/** Whether the rooms have an order of their own (saveRoomOrder), on any floor. */
export function hasRoomOrder(plan: Plan): boolean {
  return storeysOf(plan).some(floor =>
    storeyRooms(plan, floor.id).some(room => room.buttonOrder !== undefined),
  );
}

// Whole-home room ids include the floor because different floors can both have a room called room_1.
export function saveRoomOrder(plan: Plan, ids: string[]): void {
  const ranks = new Map(ids.map((id, index) => [id, index]));
  const several = hasStoreys(plan);
  for (const floor of storeysOf(plan)) {
    for (const room of storeyRooms(plan, floor.id)) {
      const rank = ranks.get(several ? `${floor.id}|${room.id}` : room.id);
      if (rank === undefined) delete room.buttonOrder;
      else room.buttonOrder = rank;
    }
  }
}

/** A built-in card: its id, the dashboard section (overview cards), its name, icon, and what is in it. */
export interface BuiltinCard {
  id: string;
  sel?: string;
  name: string;
  icon: string;
  about: string;
}

/** A built-in card of the overview: it always has its dashboard section. */
export type OverviewCard = BuiltinCard & {sel: string};

/** A "Favorites" card. */
export type FavCard = Extract<PanelCard, {type: 'entities'}>;

// built-in cards in default order: sel — the dashboard section, about — what is in it (one line in the settings)
export const BUILTIN: OverviewCard[] = [
  {id: 'now', sel: '.now-panel', name: N('Now'), icon: 'eye', about: N('What’s on and open')},
  {id: 'scenes', sel: '.scenes-panel', name: N('Scenes'), icon: 'sparkle', about: N('Home, Away, Night')},
  {
    id: 'rooms',
    sel: '.rooms-overview',
    name: N('Rooms'),
    icon: 'home',
    about: N('Climate and lights by room'),
  },
  {
    id: 'controls',
    sel: '.home-controls',
    name: N('Lights & climate'),
    icon: 'sliders',
    about: N('Room lights, covers and ACs'),
  },
  {
    id: 'watch',
    sel: '.watch-panel',
    name: N('Security'),
    icon: 'camera',
    about: N('Camera, water valve, leaks'),
  },
  {
    id: 'vacuum',
    sel: '.vacuum-panel',
    name: N('Cleaning|section'),
    icon: 'vacuum',
    about: N('Robot vacuums'),
  },
  {
    id: 'stats',
    sel: '.stats-panel',
    name: N('Statistics'),
    icon: 'chart',
    about: N('Climate, energy, connectivity'),
  },
];
// room screen: parts in default order. Lights first: they are what a room screen is opened for most (the owner, 2026-11-15);
// then sensors, remote, curtains, the switches of what is not a light (D-147), “More in the room” (as in 3d_floor)
export const ROOM_BUILTIN: BuiltinCard[] = [
  {id: 'lights', name: N('Lighting'), icon: 'bulb', about: N('Room lights')},
  {id: 'climate', name: N('Climate|indoor'), icon: 'thermometer', about: N('Temperature, humidity, CO₂')},
  {id: 'ac', name: N('Heating & air'), icon: 'snowflake', about: N('Climate controls')},
  {id: 'covers', name: N('Curtains'), icon: 'curtain', about: N('Curtains and blinds')},
  {id: 'switches', name: N('Devices'), icon: 'power', about: N('Switches and smart plugs')},
  {id: 'extras', name: N('More in the room'), icon: 'door', about: N('Windows, doors and other sensors')},
];
export const isFav = (c: PanelCard | null | undefined): c is FavCard => c?.type === 'entities';

// saved layout → cards in order: [{id} | {id, type, title, entities}]; builtin — overview or room screen
export function resolveLayout(
  saved: PanelLayout | null | undefined,
  builtin: BuiltinCard[] = BUILTIN,
): PanelCard[] {
  const IDS = builtin.map(c => c.id);
  const seen = new Set<string>();
  const out: PanelCard[] = [];
  for (const c of saved?.cards || []) {
    if (!c?.id || seen.has(c.id)) continue;
    if (IDS.includes(c.id)) out.push({id: c.id});
    else if (isFav(c))
      out.push({
        id: c.id,
        type: 'entities',
        title: String(c.title || ''),
        entities: [...new Set((c.entities || []).filter(Boolean))],
      });
    else continue;
    seen.add(c.id);
  }
  const removed = new Set(saved?.removed || []);
  IDS.forEach((id, i) => {
    if (seen.has(id) || removed.has(id)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const k = out.findIndex(c => c.id === IDS[j]);
      if (k >= 0) {
        at = k + 1;
        break;
      }
    }
    out.splice(at, 0, {id});
    seen.add(id);
  });
  return out;
}

// The views chosen for climate devices, by entity id. The plan file is from outside: anything that is not a view is left out.
export function climateViews(saved: PanelLayout | null | undefined): Record<string, ClimateCardView> {
  const chosen = Object.entries(saved?.views ?? {}).filter(([, view]) => view === 'row' || view === 'dial');
  return Object.fromEntries(chosen);
}

// cards and the climate devices' views → what to save into the plan; same as default — null (nothing in the plan, the dashboard follows the version)
export function layoutToSave(
  cards: PanelCard[],
  builtin: BuiltinCard[] = BUILTIN,
  views: Record<string, ClimateCardView> = {},
): PanelLayout | null {
  const IDS = builtin.map(c => c.id);
  const plain = cards.map((c): PanelCard =>
    isFav(c) ? {id: c.id, type: 'entities', title: c.title, entities: [...c.entities]} : {id: c.id},
  );
  const hasViews = Object.keys(views).length > 0;
  const usualCards = plain.length === IDS.length && plain.every((c, i) => c.id === IDS[i]);
  if (usualCards && !hasViews) return null;
  const removed = IDS.filter(id => !plain.some(c => c.id === id));
  return {cards: plain, ...(removed.length ? {removed} : {}), ...(hasViews ? {views: {...views}} : {})};
}

// what can be added: removed built-ins and a new “Favorites”
export const addable = (cards: PanelCard[], builtin: BuiltinCard[] = BUILTIN): string[] => [
  ...builtin.filter(b => !cards.some(c => c.id === b.id)).map(b => b.id),
  'entities',
];
export function newFav(cards: PanelCard[], title: string): FavCard {
  let n = 1;
  while (cards.some(c => c.id === 'fav' + n)) n++;
  return {id: 'fav' + n, type: 'entities', title, entities: []};
}
// Dragging (like the Android quick settings shade): a card goes to position index among the other cards; a new one comes from the shade
export function placeCard<T extends {id: string}>(cards: T[], item: T, index: number): T[] {
  const rest = cards.filter(c => c.id !== item.id);
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, item);
  return rest;
}
// remove an entity from the “Favorites” card from (none: from no card)
export const removeEntity = (
  cards: PanelCard[],
  entity: string,
  from: string | null | undefined,
): PanelCard[] =>
  cards.map(c => (c.id === from && isFav(c) ? {...c, entities: c.entities.filter(e => e !== entity)} : c));
// an entity goes into the “Favorites” card at position index (among its other tiles); from another card — it moves over;
// no card: none takes it
export function placeEntity(
  cards: PanelCard[],
  entity: string,
  card: string | undefined,
  index: number,
  from: string | null = null,
): PanelCard[] {
  const out = from ? removeEntity(cards, entity, from) : cards;
  return out.map(c => {
    if (c.id !== card || !isFav(c)) return c;
    const rest = c.entities.filter(e => e !== entity);
    rest.splice(Math.max(0, Math.min(index, rest.length)), 0, entity);
    return {...c, entities: rest};
  });
}
// an entity between cards: a new “Favorites” with it at position index
export function entityCard(
  cards: PanelCard[],
  entity: string,
  index: number,
  title: string,
  from: string | null = null,
): PanelCard[] {
  const out = from ? removeEntity(cards, entity, from) : cards;
  const fav = {...newFav(out, title), entities: [entity]};
  return placeCard(out, fav, index);
}
// “+” in the shade: the entity goes into the last “Favorites”; if there is none — a new one at the end
export function addEntity(cards: PanelCard[], entity: string, title: string): PanelCard[] {
  const last = [...cards].reverse().find(isFav);
  return last
    ? placeEntity(cards, entity, last.id, last.entities.length)
    : entityCard(cards, entity, cards.length, title);
}
// move a card one step: dir −1 — up, +1 — down
export function move<T extends {id: string}>(cards: T[], id: string, dir: number): T[] {
  const i = cards.findIndex(c => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= cards.length) return cards;
  const out = [...cards];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
