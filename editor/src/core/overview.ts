// The home overview for “Preview” and the future card (D-015, D-047): per room, an icon, climate and lights. Data only.
// Weather, scenes, air conditioners, curtains and charts will be added once they appear in the HA layer (editor/ha.ts).
import {METRICS, pickAuto} from './sensors.ts';
import {N} from '../i18n/i18n.ts';
import {formFor} from './fixtures.ts';
import {BATH} from './surfaces.ts';
import {deviceKind, acView, coverView, contactView, coverModel, isGarageCover} from './devices.ts';
import {roomSwitches} from './switches.ts';
import type {
  HaDevice,
  HaLayer,
  HaSensor,
  OverviewLamp,
  OverviewRoom,
  Plan,
  Room,
  RoomClimate,
  RoomContact,
  RoomDevices,
  RoomKind,
  SensorContext,
} from './types.ts';

// What a room outdoors is named by (OUTDOOR below).
export type OutdoorKind = 'loggia' | 'terrace' | 'patio' | 'garden' | 'porch';

// The room kind from its name, for the icon; in the eleven UI languages (D-036). Order matters: a “kids bedroom” is a kids' room,
// a “kitchen-living room” is a kitchen, a “dining terrace” is outdoors.
// (A German Waschküche, a Dutch bijkeuken and a Danish grovkøkken are a utility room, not a kitchen; an Italian “sala da
// pranzo” and a Portuguese “sala de jantar” a dining room, not a living room; a “quarto de vestir” a dressing room, not a
// bedroom: LATER_KINDS below.)
// No word is matched with a lookbehind, (?<!…): a Safari before 16.4 cannot read one, and the panel would not start at all
// (old-browser.test.ts). "(?:^.{0,4}|(?!wasch).{5})küche" is küche with no "wasch" just before it; a Russian word after
// "(?:^|[^" + the Russian letters + "])" begins a word, a Danish one after "(?:^|[^a-zæøå])".
// Danish short words are matched only where they cannot be another language's: the living room's “stue” only at a word's
// start (a “spisestue” is a dining room, a “forstue” a hallway, a “badstue” a sauna), a garden's “have” only at the name's
// start or in a few Danish compounds (“forhave”, “baghave”: an English “have” is a verb, as in “Have a look”), a balcony's
// “altan” not as the Italian roof terrace “altana”. The Danish hallway “gang” is the German one, already a word of its own.
const KINDS: Array<[RoomKind, RegExp]> = [
  ['bath', BATH],
  [
    'kids',
    /детск|kid|child|nursery|kinder|enfant|niñ|infantil|bambin|cameretta|dziec|criança|infantil|børn|drengeværelse|pigeværelse|儿童/,
  ],
  [
    'bed',
    /спальн|bedroom|schlaf|chambre|dormitorio|camera da letto|slaapkamer|sypialn|quarto(?! de vestir)|soveværelse|sovekammer|卧室/,
  ],
  [
    'kitchen',
    /кухн|kitchen|(?:^.{0,4}|(?!wasch).{5})küche|cuisine|cocina|cucina|(?:^.{0,2}|(?!bij).{3})keuken|kuchni|cozinha|(?:^.{0,3}|(?!grov).{4})køkken(?!have)|厨房/,
  ],
  [
    'living',
    /гостин|living|зал|wohnzimmer|salon|séjour|woonkamer|sala(?! d[aeo] (jantar|pranzo))|soggiorno|salotto|pokój dzienny|(?:^|[^a-zæøå])stue(?!etage)|dagligstue|opholdsstue|storstue|havestue|alrum|opholdsrum|客厅|客餐厅/,
  ],
  [
    'hall',
    /коридор|прихож|холл|hall|corridor|flur|diele|entrée|couloir|pasillo|recibidor|corridoio|ingresso|\bgang\b|\bhal\b|entrada|korytarz|przedpok|corredor|entré|indgang|vindfang|forstue|\bgangen\b|走廊|玄关/,
  ],
  // a balcony and the like outdoors: a terrace, patio, garden, porch (the icon; devices.ts: which door a contact is on)
  // (a British plan's "side return" is the strip of yard along a back extension, a courtyard a yard closed round: outdoors)
  [
    'balcony',
    /балкон|лодж|террас|веранд|патио|(?:^|[^а-яё])сад(?![а-яё])|двори|balcon|balkon|loggia|terra[scz]|patio|garden|garten|jardin|jardín|giardino|tuin|ogród|jardim|\bdeck\b|porch|veranda|varanda|sacada|panorama|side return|courtyard|logia|taras|weranda|alpendre|altan(?!a)|gård|^haven?(?![^\s\d-])|(?:^|[^a-zæøå])(?:for|bag|køkken|urte|pryd|tag)haven?(?![a-zæøå])|udestue|vinterhave|阳台|露台|花园|凉廊|庭院|门廊/,
  ],
  [
    'office',
    /кабинет|office|study|büro|arbeitszimmer|bureau|despacho|oficina|studio|kantoor|werkkamer|gabinet|escritório|escritorio|kontor|arbejdsværelse|书房/,
  ],
  // a dressing room before a storage room: a walk-in closet is one, a closet alone (an American cupboard) is not
  [
    'dressing',
    /гардероб|dressing|walk-?in[ -]?(closet|wardrobe|robe)|ankleide|vestidor|cabina armadio|inloopkast|garderob|quarto de vestir|påklædning|衣帽间/,
  ],
  [
    'storage',
    /кладов|storage|pantry|closet|abstell|cellier|despensa|ripostiglio|berging|spiżarn|debarras|trastero|schowek|arrecada|depotrum|pulterkammer|spisekammer|viktualierum|储藏/,
  ],
];
// The kinds added later (a dining room, a utility room, a boiler room, a garage) and a plan's English words for the kinds above,
// read only where no kind above knows the name: what had a kind keeps it ("Entrance porch" stays outdoors, "Storage/utility"
// a storage room). The AI build met the words on British and American plans. Order matters here too: a “lounge/dining room”
// is a living room, as a “living/dining room” is; a cupboard under the stairs or on the landing is a cupboard.
const LATER_KINDS: Array<[RoomKind, RegExp]> = [
  [
    'living',
    /sitting|lounge|\breception|family room|front room|drawing room|great room|day room|parlou?r|\bden\b|\bsnug\b/,
  ],
  [
    'dining',
    /столов|dining|esszimmer|essbereich|salle à manger|comedor|sala da pranzo|eetkamer|jadalni|sala de jantar|spisestue|spiserum|spiseplads|餐厅/,
  ],
  // a utility room and a laundry are one kind: in most of the eleven languages one word names both
  [
    'utility',
    /постироч|прачечн|хозяйствен|подсоб|хозблок|utility|\butil\b|laundry|scullery|hauswirtschaft|\bhwr\b|waschküche|waschraum|buanderie|lavadero|cuarto de lavado|lavanderia|lavandaria|bijkeuken|washok|wasruimte|pralni|pomieszczenie gospodarcze|área de serviço|bryggers|grovkøkken|vaskerum|vaskeri|洗衣/,
  ],
  [
    'boiler',
    /котельн|boiler|plant room|heizungsraum|heizraum|chaufferie|calderas|caldaia|ketelruimte|stookruimte|kotłowni|caldeira|fyrrum|fyrkælder|teknikrum|锅炉/,
  ],
  ['garage', /гараж|garag|garaj|garaż|车库/],
  // (a Danish “store værelse” is a big room, not a store)
  ['storage', /cupboard|\bstore\b(?! værelse)|store ?room|larder|airing|cellar/],
  ['bed', /box ?room|guest room|spare room|master suite|gæsteværelse/],
  ['kids', /play ?room|legeværelse|legerum/],
  ['office', /library|work ?room|hobby room|craft room|hobbyrum/],
  ['hall', /landing|lobby|foyer|vestibul|\bentry\b|entrance|passage|stair|opgang|trapperum/],
  ['kitchen', /galley/],
];
// A plan's letters for a small room, when they are the whole name: a British plan's cupboards ("C", "Cpd", "Cupd", "AC" an
// airing cupboard, "St" a store, "W" a wardrobe; an American "CL" a closet), with a number or not; a walk-in closet or robe;
// an American plan's bedroom ("BR 2", "MBR", "Bdrm", "BD3": a customer's sketch had "BR2" and "BR3", 2026-12-14).
const LETTERS: Array<[RoomKind, RegExp]> = [
  ['bed', /^(m?br|m?bdr?m?)\.?( ?\d+)?$/],
  ['storage', /^(c|cpd|cupd|ac|st|w|cl)\.?( ?\d+)?$/],
  ['dressing', /^(wic|wir|wiw)\.?( ?\d+)?$/],
];
// Matched as written and with its accents taken off ("Balcón", "Pátio", "Véranda" as the words are listed).
const plainLetters = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** The first kind of a table whose words the text has, as written or without its accents. */
function kindByWords(table: Array<[RoomKind, RegExp]>, text: string): RoomKind | undefined {
  const plain = plainLetters(text);
  return table.find(([, words]) => words.test(text) || words.test(plain))?.[0];
}

/** The kind a room's name stands for when it is only such letters; the name alone, not the area or the id given after it. */
function kindByLetters(name: string | undefined): RoomKind | undefined {
  const letters = String(name || '')
    .trim()
    .toLowerCase();
  return LETTERS.find(([, pattern]) => pattern.test(letters))?.[0];
}

export const roomKind = (...names: Array<string | null | undefined>): RoomKind => {
  const given = names.filter((name): name is string => !!name);
  const text = given.join(' ').toLowerCase();
  return kindByWords(KINDS, text) || kindByWords(LATER_KINDS, text) || kindByLetters(given[0]) || 'room';
};
// Each kind of room named in the user's language (tr = i18n t): what the AI build calls a room it found.
export const KIND_NAME: Record<RoomKind, string> = {
  bath: N('Bathroom'),
  kids: N("Kids' room"),
  bed: N('Bedroom'),
  kitchen: N('Kitchen'),
  living: N('Living room'),
  hall: N('Hallway'),
  balcony: N('Balcony'),
  office: N('Office|room'),
  dining: N('Dining room'),
  dressing: N('Dressing room'),
  storage: N('Storage|room'),
  utility: N('Utility room'),
  boiler: N('Boiler room'),
  garage: N('Garage'),
  room: N('Room'),
};
// (A room's name has keys of its own where the catalog's category is the same English word: a storage room took the
// category's Russian word for storing things, which no room kind knew back.)
// A room's name read off a plan ("Bedroom 2", "Kitchen/Living Room", "En-suite") in the user's language: each part of it by its
// kind, a number kept; a part of no known kind stays as written. The AI build (harness) names its rooms so; the progress page too.
export function localRoomName(name: string | null | undefined, tr: (s: string) => string): string {
  return String(name || '')
    .split('/')
    .map(part => {
      const kind = roomKind(part);
      const n = /\b(\d+)\b/.exec(part)?.[1];
      return kind === 'room' ? part.trim() : kindName(part, tr) + (n ? ' ' + n : '');
    })
    .join('/');
}

// What a room outdoors is: one kind ('balcony') for its icon and its devices, but named by what it is — a garden and a terrace
// are not two balconies. The first that matches; none — a balcony. A Danish porch is a “covered terrace” (overdækket
// terrasse): before the terrace. A Danish “gårdhave” (a yard's garden) is a patio: before the garden.
const OUTDOOR: Array<[OutdoorKind, RegExp]> = [
  ['porch', /overdæk/],
  ['loggia', /лодж|loggi|logia/],
  ['terrace', /террас|terra[scz]|\bdeck\b|露台/],
  ['patio', /патио|patio|pátio|side return|courtyard|двори|gård|庭院/],
  [
    'garden',
    /(?:^|[^а-яё])сад(?![а-яё])|палисад|garden|garten|jardin|jardín|giardino|tuin|ogród|jardim|^haven?(?![^\s\d-])|(?:^|[^a-zæøå])(?:for|bag|køkken|urte|pryd|tag)haven?(?![a-zæøå])|花园/,
  ],
  ['porch', /веранд|крыльц|porch|veranda|varanda|véranda|weranda|porche|alpendre|udestue|vinterhave|门廊/],
];
const OUTDOOR_NAME: Record<OutdoorKind, string> = {
  loggia: N('Loggia'),
  terrace: N('Terrace'),
  patio: N('Patio'),
  garden: N('Garden'),
  porch: N('Porch'),
};

/** Names where two or more read the same get a number each, in order: ["Bedroom", "Kitchen", "Bedroom"] → "Bedroom 1", "Bedroom 2". */
export function numberAlike(names: string[]): string[] {
  const count = new Map<string, number>();
  for (const name of names) count.set(name, (count.get(name) || 0) + 1);
  const given = new Map<string, number>();
  return names.map(name => {
    if (count.get(name)! < 2) return name; // every name was counted just above
    const number = (given.get(name) || 0) + 1;
    given.set(name, number);
    return `${name} ${number}`;
  });
}

/** A room's kind named in the user's language (tr = i18n t), from its name or the AI build's guess ("rear terrace"). */
export function kindName(text: string | null | undefined, tr: (s: string) => string): string {
  const kind = roomKind(text);
  if (kind !== 'balcony') return tr(KIND_NAME[kind]);
  const outdoor = outdoorKind(text);
  return tr(outdoor ? OUTDOOR_NAME[outdoor] : KIND_NAME.balcony);
}

/** What an outdoor room is by its name (a terrace, a porch…); null: not outdoors, or a balcony by no other name. */
export function outdoorKind(text: string | null | undefined): OutdoorKind | null {
  if (roomKind(text) !== 'balcony') return null;
  const lower = String(text || '').toLowerCase();
  const outdoor = OUTDOOR.find(([, pattern]) => pattern.test(lower));
  return outdoor ? outdoor[0] : null;
}

// Room climate: each quantity comes from the sensor the user placed on this room's wall, otherwise from the best sensor of its
// area (like the suggestion in “Sensors”, pickAuto). No sensor or no number: no quantity.
// → {t?, h?, co2?: {entity, v, text, lvl}}
export function roomClimate(plan: Pick<Plan, 'sensors'>, r: Room, ctx: SensorContext): RoomClimate {
  const out: RoomClimate = {};
  const own = (plan.sensors || [])
    .filter(S => S.room === r.id)
    .map(S => ctx.sensors.find(s => s.entity === S.entity))
    .filter(s => s !== undefined);
  for (const m of METRICS) {
    if (m.off) continue;
    const s: HaSensor | null | undefined =
      own.find(s => s.cls === m.cls) ||
      [r.area, r.zone?.area]
        .filter((a): a is string => !!a)
        .map(a => pickAuto(m, a, ctx))
        .find(Boolean);
    const v = s ? ctx.state(s.entity) : null;
    if (!s || v == null) continue;
    out[m.k] = {entity: s.entity, v, text: m.text(v, s.unit), lvl: m.lvl(v)};
  }
  return out;
}

/** What each of these devices shows now, by its kind: what its card is drawn from. */
export function deviceViews(
  devices: HaDevice[],
  ha: Pick<HaLayer, 'entity'>,
): Pick<RoomDevices, 'acs' | 'covers' | 'contacts' | 'air'> {
  const out: Pick<RoomDevices, 'acs' | 'covers' | 'contacts' | 'air'> = {acs: [], covers: [], contacts: []};
  for (const d of devices) {
    const x = ha.entity(d.entity);
    const k = deviceKind(d, x);
    const base = {entity: d.entity, name: d.name || d.entity};
    // acView's name is the mode (“Heat”), title is the appliance
    if (k === 'ac' || k === 'heat') out.acs.push({...base, kind: k, ...acView(x), title: base.name});
    else if (k === 'fan' || k === 'humidifier') (out.air ??= []).push(d);
    else if (k === 'cover') out.covers.push({...base, blind: coverModel(d) === 'blind', ...coverView(x)});
    else if (k === 'contact') {
      const contact: RoomContact = {...base, cls: d.cls, ...contactView(x)};
      // a garage door's opener (D-148): its tile opens and shuts the door
      if (d.domain === 'cover') contact.opener = coverView(x);
      out.contacts.push(contact);
    }
  }
  return out;
}

// Overview rooms, in plan order: named ones or ones with an area, except solid ones (shaft, column).
// Lights: placed on the plan and confirmed; a part of another fixture (with) is not shown separately.
// The devices of the room's area (D-048) come from HA, whether or not they are in the model: air conditioners and thermostats, covers, contact sensors.
// → {acs:[{entity, title: the appliance name, kind: ac | heat, ...acView (name: the mode)}], covers:[{entity, name, blind, ...coverView}], contacts:[{entity, name, cls, ...contactView}]}
// The switches of the area that are not its lights (D-147, core/switches.ts): what each powers, on or off, its watts.
export function roomDevices(
  r: Room,
  ha: (Pick<HaLayer, 'devices' | 'entity'> & Partial<Pick<HaLayer, 'switches'>>) | null | undefined,
  plan: Pick<Plan, 'lights'> & Partial<Pick<Plan, 'switches' | 'devices' | 'openings'>> = {lights: []},
): RoomDevices {
  const out: RoomDevices = {acs: [], covers: [], contacts: [], switches: []};
  if (!ha?.devices) return out;
  const areas = [r.area, r.zone?.area].filter(Boolean);
  out.switches = roomSwitches(plan, areas, ha.switches?.() ?? [], entity => ha.entity(entity));
  Object.assign(
    out,
    deviceViews(
      ha.devices().filter(d => areas.includes(d.area)),
      ha,
    ),
  );
  // A garage door's opener HA has in no area (D-148), put on a door of this room in the Devices step: its tile is on this
  // room's page all the same.
  for (const record of plan.devices ?? []) {
    const door = record.opening ? plan.openings?.find(o => o.id === record.opening) : undefined;
    if (door?.at.room !== r.id) continue;
    const d = ha.devices().find(each => each.entity === record.entity);
    if (!d || d.area || !isGarageCover(d)) continue;
    const x = ha.entity(d.entity);
    out.contacts.push({
      entity: d.entity,
      name: d.name || d.entity,
      cls: d.cls,
      ...contactView(x),
      opener: coverView(x),
    });
  }
  const nat = (a: {name: string}, b: {name: string}): number =>
    a.name.localeCompare(b.name, undefined, {numeric: true});
  out.covers.sort(nat);
  return out;
}

// ctx is the same as for sensors ({sensors, areas, state}); areaName(id) is the HA area name if the room has none of its own; ha is the HA layer (devices).
// → [{id, name, kind, poly, climate, lamps:[{id, name, form, on}], lit, dev:{acs, covers, contacts}}]
export function overview(
  plan: Pick<Plan, 'rooms' | 'lights' | 'sensors'> & Partial<Pick<Plan, 'switches' | 'devices' | 'openings'>>,
  ctx: SensorContext,
  areaName: (id: string | undefined) => string | null | undefined = id => id,
  ha: HaLayer | null = null,
): OverviewRoom[] {
  return plan.rooms
    .filter(r => !r.solid && (r.name || r.area))
    .map(r => {
      const name = r.name || areaName(r.area) || '';
      const lamps = plan.lights
        .filter(L => L.placed && !L.draft && !L.skip && !L.with && L.room === r.id)
        .map((L): OverviewLamp => ({id: L.id, name: L.name || '', form: formFor(L), on: L.on !== false}));
      return {
        id: r.id,
        name,
        kind: roomKind(name, r.area, r.id),
        buttonOrder: r.buttonOrder,
        poly: r.polygon,
        climate: roomClimate(plan, r, ctx),
        lamps,
        lit: lamps.filter(l => l.on).length,
        dev: roomDevices(r, ha, plan),
        linked: !!(r.area || r.zone?.area),
      };
    })
    .filter(hasSomethingToShow)
    .map(({linked, ...room}) => room);
}

/**
 * A room the home panel lists: linked to a Home Assistant area, or with a light, a reading or a device in it. A cupboard left
 * unlinked in “Link rooms” has none of them, and the dashboard showed it as “Room 7” with nothing to switch or read.
 */
function hasSomethingToShow(room: OverviewRoom & {linked: boolean}): boolean {
  if (room.linked) return true;
  const devices =
    room.dev.acs.length +
    (room.dev.air?.length ?? 0) +
    room.dev.covers.length +
    room.dev.contacts.length +
    room.dev.switches.length;
  return room.lamps.length > 0 || Object.keys(room.climate).length > 0 || devices > 0;
}

// A sauna or a steam room, in the eleven languages: its reading is far off the home's.
const SAUNA =
  /сауна|баня|парилк|sauna|steam room|dampfbad|hammam|bain de vapeur|baño de vapor|bagno turco|stoomcabine|łaźni|badstue|dampbad|桑拿|汗蒸/;
/**
 * Whether a room's temperature is the home's: not outdoors (a balcony, a terrace, a garden) and not a sauna. The walks of
 * 13.12: the dashboard said "home 11–73°" with a roof terrace and a sauna among the rooms.
 */
export const inHomeTemperature = (name: string | null | undefined): boolean =>
  roomKind(name) !== 'balcony' && !SAUNA.test(String(name || '').toLowerCase());

// Home temperature: from the coldest room to the warmest (inHomeTemperature) → [min, max] or null.
export function homeRange(rooms: OverviewRoom[]): [number, number] | null {
  const ts = rooms
    .filter(r => inHomeTemperature(r.name))
    .map(r => r.climate.t?.v)
    .filter(v => v != null);
  return ts.length ? [Math.min(...ts), Math.max(...ts)] : null;
}

// The room power button: if anything is on, turn everything off, otherwise turn everything on. → {on, ids}
export function roomPower(lamps: Array<Pick<OverviewLamp, 'id' | 'on'>>): {on: boolean; ids: string[]} {
  const on = !lamps.some(l => l.on);
  return {on, ids: lamps.map(l => l.id)};
}
