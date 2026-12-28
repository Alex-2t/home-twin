// The catalog as the furniture panel shows it: cards in groups. A model whose variants people look for by name (an olive tree,
// a Chesterfield sofa, a clawfoot bathtub) has a card for each of them, so the panel shows every kind there is at a glance; a
// card places the same model with that variant set, and the item's panel changes it later in place, its position, size and
// colour kept. Variants that say how a placed thing is (folded, wall-hung, its fronts, its pot) stay in the item's panel only.
// The cards stand in groups by what they are (sofas, beds, plants): "All" shows every group, a room's tab the groups of its
// things. The plan file is not touched: an item is its model and its variant, as before.
import {smartModels, gardenModels} from './accessories.ts';
import {t, N} from '../i18n/i18n.ts';
import {CATALOG, TOP, byId} from './catalog.ts';
import type {CatalogEntry, PartsItem} from './types.ts';

/** A card of the catalog: a model, or one of its variants. */
export interface CatalogCard {
  /** The model's id, or "model:variant" for a variant's own card: the card's and its picture's key. */
  key: string;
  entry: CatalogEntry;
  /** The variant it places; none: the model's first, as an item without a variant is drawn. */
  v?: string;
  /** In the language shown, as the search reads it too. */
  name: string;
  /** The room the model is in, for the search. */
  cat: string;
  /** Other words the search finds it by: the model's name and its tags. */
  tags: string;
  /** The size it is placed in, metres: the model's, or what its variant changes. */
  w: number;
  d: number;
  h: number;
  /** Its bottom above the floor, metres, when the variant hangs elsewhere than the model. */
  z?: number;
  /** The colour it is placed in when not the model's: the look it is known by (a Chesterfield's cognac leather). */
  color?: string;
  /** The user's own model (custom-models.ts), which the piece placed is drawn from; none: a model of the catalog. */
  parts?: PartsItem;
}

/** A group of cards, by what they are. */
export interface CatalogGroup {
  key: string;
  /** In the language shown. */
  name: string;
  cards: CatalogCard[];
}

/**
 * A variant with a card of its own, the card's name (none: the model's own, for its first variant) and the colour it is
 * placed in, when the look is known by one (none: the model's).
 */
type VariantCard = [variant: string, name?: string, color?: string];

// The colours some looks are known by: a Chesterfield in cognac leather, a curved or a cloud sofa in ivory.
const COGNAC = '#6b3a22';

// The variants with a card each. A variant's own name is often a word that needs the model beside it ("Scandinavian" of a
// sofa), so each card has a whole name; the first is the model's own unless given. A word of ten letters or more carries soft
// hyphens (U+00AD, not seen here) where the card may break it, in every language, as catalog.ts names do: a card is 70 px
// wide, and without them "Scandinavian" broke as "Scandinavia / n".
const VARIANT_CARDS: Record<string, VariantCard[]> = {
  car: [
    ['sedan', N('Sedan')],
    ['suv', N('SUV'), 'white'],
    ['pickup', N('Pickup'), 'sage'],
  ],
  loungeSofa: [
    ['modern'],
    ['scandi', N('Scan­di­na­vian sofa')],
    ['low', N('Low sofa')],
    ['chesterfield', N('Chester­field sofa'), COGNAC],
    ['curved', N('Curved sofa'), 'linen'],
    ['cloud', N('Cloud sofa'), 'linen'],
    ['channel', N('Channel-tufted sofa'), 'navy'],
  ],
  sofaCorner: [
    ['modern'],
    ['scandi', N('Scan­di­na­vian corner sofa')],
    ['low', N('Low corner sofa')],
    ['cloud', N('Cloud corner sofa'), 'linen'],
  ],
  sofaU: [
    ['modern'],
    ['scandi', N('Scan­di­na­vian U-shaped sofa')],
    ['low', N('Low U-shaped sofa')],
    ['cloud', N('Cloud U-shaped sofa'), 'linen'],
  ],
  loungeChair: [
    ['modern'],
    ['scandi', N('Scan­di­na­vian armchair')],
    ['low', N('Low armchair')],
    ['chesterfield', N('Chester­field armchair'), COGNAC],
    ['barrel', N('Barrel armchair'), 'linen'],
    ['cloud', N('Cloud armchair'), 'linen'],
    ['channel', N('Channel-tufted armchair'), 'sand'],
    ['wingback', N('Wingback armchair'), 'navy'],
    ['cane', N('Cane armchair'), 'linen'],
  ],
  tableCoffee: [
    ['rect'],
    ['round', N('Round coffee table')],
    ['block', N('Stone coffee table')],
    ['drum', N('Drum coffee table')],
    ['steel', N('Steel coffee table')],
    ['nesting', N('Nesting coffee tables'), 'walnut'],
    ['pebble', N('Pebble coffee table')],
  ],
  sideTable: [
    ['round'],
    ['c', N('C-shaped side table')],
    ['drum', N('Drum side table')],
    ['pedestal', N('Pedestal side table')],
    ['tray', N('Tray side table'), 'walnut'],
  ],
  ottoman: [
    ['box', undefined, 'beige'],
    ['round', N('Round pouf'), 'sand'],
    ['knit', N('Knitted pouf'), 'linen'],
    ['tufted', N('Chester­field pouf'), COGNAC],
  ],
  piano: [['upright'], ['digital', N('Digital piano')]],
  bed: [
    ['upholstered'],
    ['wood', N('Wooden bed')],
    ['tufted', N('Tufted bed')],
    ['channel', N('Channel-stitched bed')],
    ['platform', N('Platform bed')],
    ['arched', N('Arched bed'), 'linen'],
    ['cane', N('Cane bed')],
    ['canopy', N('Canopy bed'), 'linen'],
  ],
  loftBed: [['wood'], ['stairs', N('Loft bed with stairs')], ['steel', N('Steel loft bed')]],
  wardrobe: [['hinged'], ['sliding', N('Sliding-door cabinet')]],
  wardrobeRun: [['sliding'], ['hinged', N('Hinged built-in wardrobe')]],
  shelf: [
    ['books'],
    ['ladder', N('Ladder shelf')],
    ['cubes', N('Cube shelving')],
    ['library', N('Library bookcase')],
    ['industrial', N('Indus­trial shelving')],
  ],
  kitchenIsland: [['plain'], ['sink', N('Island with sink')], ['hob', N('Island with cooktop')]],
  fridge: [
    ['bottom'],
    ['sbs', N('Side-by-side refrig­er­a­tor')],
    ['french', N('French-door refrig­er­a­tor')],
  ],
  diningTable: [
    ['legs'],
    ['trestle', N('Trestle table')],
    ['steel', N('Steel-frame table')],
    ['pedestal', N('Pedestal table')],
    ['turned', N('Turned-leg table')],
    ['live', N('Live-edge table'), 'walnut'],
    ['racetrack', N('Racetrack table')],
  ],
  tableRound: [
    ['cross'],
    ['drum', N('Round column table')],
    ['tulip', N('Tulip table')],
    ['tripod', N('Tripod table')],
  ],
  barStool: [
    ['swivel'],
    ['bucket', N('Uphol­stered bar stool')],
    ['cane', N('Cane bar stool'), 'oak'],
    ['wood', N('Wooden bar stool'), 'oak'],
  ],
  chairCushion: [
    ['slats'],
    ['upholstered', N('Uphol­stered chair')],
    ['cord', N('Cord chair')],
    ['steel', N('Steel chair')],
    ['yback', N('Y-back chair')],
    ['cantilever', N('Canti­lever chair'), 'black'],
    ['bentwood', N('Bentwood chair'), 'walnut'],
  ],
  bench: [
    ['wood'],
    ['upholstered', N('Uphol­stered bench')],
    ['slatted', N('Slatted bench')],
    ['storage', N('Shoe bench')],
    ['cane', N('Cane bench')],
  ],
  console: [
    ['shelf'],
    ['arch', N('Arched console')],
    ['marble', N('Marble console'), 'walnut'],
    ['steel', N('Steel console')],
  ],
  chaise: [
    ['channel'],
    ['wave', N('Wave chaise longue'), 'linen'],
    ['chesterfield', N('Chester­field chaise longue'), COGNAC],
  ],
  patioChair: [
    ['slatted'],
    ['rope', N('Rope outdoor chair')],
    ['rattan', N('Rattan outdoor chair'), 'oak'],
    ['bistro', N('Bistro chair'), 'sage'],
    ['teak', N('Teak outdoor chair'), 'oak'],
  ],
  patioTable: [
    ['rect'],
    ['round', N('Round outdoor table')],
    ['teak', N('Teak outdoor table'), 'oak'],
    ['stone', N('Stone outdoor table')],
    ['bistro', N('Bistro table'), 'sage'],
  ],
  patioSofa: [
    ['frame'],
    ['rattan', N('Rattan outdoor sofa'), 'oak'],
    ['rope', N('Rope outdoor sofa')],
    ['teak', N('Teak outdoor sofa'), 'oak'],
  ],
  patioLoungeChair: [
    ['frame'],
    ['rattan', N('Rattan outdoor armchair'), 'oak'],
    ['rope', N('Rope outdoor armchair')],
    ['teak', N('Teak outdoor armchair'), 'oak'],
  ],
  sunLounger: [
    ['slatted', undefined, 'oak'],
    ['sling', N('Sling sun lounger'), 'white'],
    ['rattan', N('Rattan sun lounger'), 'graphite'],
    ['cushioned', N('Cushioned sun lounger'), 'graphite'],
  ],
  parasol: [['market'], ['cantilever', N('Cantilever parasol'), 'graphite']],
  patioCoffee: [
    ['slatted'],
    ['stone', N('Stone outdoor coffee table')],
    ['rattan', N('Rattan outdoor coffee table'), 'oak'],
    ['teak', N('Teak outdoor coffee table'), 'oak'],
  ],
  dressingTable: [
    ['modern'],
    ['hollywood', N('Hollywood dressing table')],
    ['fluted', N('Fluted dressing table'), 'oak'],
  ],
  shoeCabinet: [['legs'], ['cane', N('Cane shoe cabinet'), 'oak']],
  desk: [
    ['office'],
    ['writing', N('Scan­di­na­vian desk')],
    ['waterfall', N('Waterfall desk')],
    ['bureau', N('Bureau desk')],
    ['steel', N('Steel-frame desk')],
  ],
  chairDesk: [
    ['mesh'],
    ['executive', N('Executive chair')],
    ['shell', N('Shell office chair')],
    ['ribbed', N('Ribbed office chair')],
  ],
  bathFree: [['oval'], ['rect', N('Stone bathtub')], ['roll', N('Clawfoot bathtub')]],
  shower: [['rect'], ['round', N('Curved shower stall')]],
  basin: [['wall'], ['pedestal', N('Pedestal basin')]],
  washer: [['front'], ['top', N('Top-load washer')]],
  wallMirror: [['rect'], ['round', N('Round mirror')], ['arch', N('Arched mirror')]],
  mirror: [
    ['arch', N('Tall arched mirror')],
    ['round', N('Framed round mirror')],
    ['carved', N('Carved mirror')],
  ],
  rug: [['rect'], ['round', N('Round rug')], ['oval', N('Oval rug')]],
  blind: [['roller'], ['venetian', N('Venetian blind')], ['daynight', N('Day-night blind')]],
  pottedPlant: [
    ['monstera', N('Monstera')],
    ['ficus', N('Fiddle-leaf fig')],
    ['palm', N('Palm')],
    ['snake', N('Snake plant')],
    ['flowers', N('Hydrangea')],
    ['olive', N('Olive tree')],
    ['peaceLily', N('Peace lily')],
    ['spider', N('Spider plant')],
  ],
  picture: [
    ['art'],
    ['poster', N('Poster')],
    ['botanical', N('Botanical print')],
    ['alpine', N('Mountains')],
    ['sea', N('Seaside')],
    ['arches', N('Arches')],
    ['diptych', N('Diptych')],
    ['triptych', N('Triptych')],
  ],
  decor: [
    ['books', N('Books')],
    ['vase', N('Vase')],
    ['candles', N('Candles')],
    ['bowl', N('Fruit bowl')],
    ['dish', N('Bowl')],
    ['tea', N('Tea tray')],
    ['spices', N('Spice jars')],
    ['dinner', N('Place setting')],
    ['bread', N('Bread board')],
    ['tools', N('Kitchen utensils')],
    ['herbs', N('Herbs')],
  ],
};

// The groups, in the order "All" shows them; a room's tab keeps it. Each model the panel shows is in one group (the test
// checks it), the most used first.
const GROUPS: [key: string, name: string, models: string[]][] = [
  ['sofas', N('Sofas'), ['loungeSofa', 'sofaCorner', 'sofaU', 'sofaBed', 'chaise']],
  ['armchairs', N('Armchairs & poufs'), ['loungeChair', 'shellLounge', 'recliner', 'ottoman']],
  ['smallTables', N('Coffee & side tables'), ['tableCoffee', 'sideTable', 'console']],
  ['media', N('TV & music'), ['tvStand', 'tv', 'soundbar', 'speaker', 'piano', 'grandPiano']],
  ['beds', N('Beds'), ['bed', 'wallBed', 'bunkBed', 'loftBed', 'crib']],
  ['bedside', N('Nightstands & dressers'), ['nightstand', 'dresser', 'dressingTable']],
  ['wardrobes', N('Wardrobes'), ['wardrobe', 'wardrobeRun', 'wardrobeCorner', 'openWardrobe', 'clothesRack']],
  ['cabinets', N('Cabinets & sideboards'), ['sideboard', 'displayCabinet', 'utilityCabinet']],
  ['shelves', N('Shelves'), ['shelf', 'wallShelf', 'bathShelf']],
  [
    'kitchen',
    N('Kitchen units'),
    [
      'kitchenBase',
      'kitchenWall',
      'kitchenSink',
      'kitchenHob',
      'kitchenCorner',
      'kitchenTall',
      'kitchenIsland',
      'hood',
      'kitchenCart',
      'bin',
    ],
  ],
  [
    'appliances',
    N('Appliances'),
    ['fridge', 'dishwasher', 'stove', 'microwave', 'coffee', 'kettle', 'freezer'],
  ],
  ['dining', N('Dining tables'), ['diningTable', 'tableRound', 'tableExt', 'tableFold']],
  ['chairs', N('Chairs & stools'), ['chairCushion', 'barStool', 'stool', 'bench']],
  ['desks', N('Desks'), ['desk', 'deskCorner', 'deskStanding', 'pedestal']],
  ['officeChairs', N('Office chairs'), ['chairDesk']],
  ['computer', N('Computer'), ['monitor', 'pcTower', 'printer']],
  ['baths', N('Baths & showers'), ['bath', 'bathFree', 'shower', 'walkIn', 'showerColumn']],
  ['sanitary', N('Toilets & basins'), ['toilet', 'vanity', 'basin', 'bidet']],
  ['bathCabinets', N('Bathroom cabinets'), ['bathTall', 'mirrorCabinet']],
  [
    'laundry',
    N('Laundry & cleaning'),
    ['washer', 'dryer', 'laundryBasket', 'dryingRack', 'ironingBoard', 'robotVacuum'],
  ],
  ['children', N('For children'), ['changer', 'highChair', 'playpen', 'toyStorage', 'kidsTable', 'wallBars']],
  ['entry', N('Coats & shoes'), ['coatHooks', 'coatStand', 'shoeCabinet']],
  ['stairs', N('Stairs'), ['stairs', 'balustrade']],
  ['mirrors', N('Mirrors'), ['wallMirror', 'mirror', 'floorMirror']],
  ['windows', N('Curtains & blinds'), ['curtains', 'blind']],
  ['rugs', N('Rugs'), ['rug']],
  ['plants', N('Plants & vases'), ['pottedPlant', 'floorVase']],
  ['decor', N('Decor'), ['picture', 'decor', 'lampRoundFloor', 'screen', 'aquarium']],
  ['pets', N('Pets'), ['catTree', 'petBed', 'sleepingCat']],
  [
    'heating',
    N('Heating & air'),
    [
      'radiator',
      'convector',
      'towelRail',
      'aircon',
      'fireplace',
      'logStove',
      'purifier',
      'humidifier',
      'dehumidifier',
      'ventGrille',
      'extractor',
      'fan',
    ],
  ],
  ['smart', N('Smart home'), smartModels.map(m => m.id)],
  [
    'garden',
    N('Garden'),
    gardenModels.map(m => m.id).filter(id => id !== 'sleepingCat' && id !== 'logStove'),
  ],
  ['utilities', N('Utilities'), ['gasBoiler', 'waterHeater', 'elPanel', 'netRack', 'thermostat']],
  [
    'outdoor',
    N('Garage & outdoor'),
    [
      'car',
      'bicycle',
      'workbench',
      'grill',
      'patioTable',
      'patioChair',
      'patioSofa',
      'patioLoungeChair',
      'patioCoffee',
      'sunLounger',
      'parasol',
    ],
  ],
];

// In a room's tab a group with fewer cards than this goes into the tab's last group, "Other": a heading over one card is a
// row of nothing.
const SMALLEST_GROUP_CARDS = 2;
const OTHER_GROUP = 'other';
// Metres are kept to the millimetre, as the item's panel keeps them.
const MILLIMETRES = 1000;

const toMillimetre = (metres: number): number => Math.round(metres * MILLIMETRES) / MILLIMETRES;

/**
 * The size an item of this variant is placed in, as the item's panel gives it when the variant is picked there: the variant's
 * own width, depth, height and bottom, or a depth deeper by its number (an unfolded sofa bed) than the first variant's.
 */
export function variantSize(
  entry: CatalogEntry,
  variant: string | undefined,
): Pick<CatalogCard, 'w' | 'd' | 'h' | 'z'> {
  const size: Pick<CatalogCard, 'w' | 'd' | 'h' | 'z'> = {w: entry.w, d: entry.d, h: entry.h};
  const variants = entry.vars ?? [];
  const chosen = variants.find(([key]) => key === variant);
  if (!chosen) return size;
  const own = chosen[2];
  if (typeof own === 'number') {
    const first = variants[0][2];
    const firstDeeper = typeof first === 'number' ? first : 0;
    size.d = toMillimetre(entry.d + own - firstDeeper);
    return size;
  }
  if (!own) return size;
  if (own.w) size.w = own.w;
  if (own.d) size.d = own.d;
  if (own.h) size.h = own.h;
  const lift = entry.lift ?? 0;
  if (own.z != null && Math.abs(own.z - lift) >= 1 / MILLIMETRES) size.z = own.z;
  return size;
}

/**
 * A card of a model: its own (no variant given), or one of its variants', with the name given or the model's, in the colour
 * given or the model's.
 */
export function modelCard(entry: CatalogEntry, variant?: string, name?: string, color?: string): CatalogCard {
  return {
    key: variant ? `${entry.id}:${variant}` : entry.id,
    entry,
    ...(variant ? {v: variant} : {}),
    name: name ? t(name) : entry.name,
    cat: entry.cat,
    tags: `${entry.name} ${entry.tags ?? ''}`.trim(),
    ...variantSize(entry, variant),
    ...(color ? {color} : {}),
  };
}

/**
 * The cards of a model: one for each variant with a card of its own, else the model's. The first variant's card has the
 * model's key, so it is the model's card everywhere ("Popular", its picture).
 */
export function cardsOf(entry: CatalogEntry): CatalogCard[] {
  const variantCards = VARIANT_CARDS[entry.id];
  if (!variantCards) return [modelCard(entry)];
  const firstVariant = entry.vars?.[0][0];
  return variantCards.map(([variant, name, color]) =>
    modelCard(entry, variant === firstVariant ? undefined : variant, name, color),
  );
}

let allCards: CatalogCard[] | null = null;

/** Every card the panel shows, group by group: made once, in the language shown (set before the editor starts). */
export function catalogCards(): CatalogCard[] {
  if (allCards) return allCards;
  allCards = GROUPS.flatMap(([, , models]) => models.flatMap(id => cardsOf(entryOf(id))));
  return allCards;
}

/** The catalog's model of an id the groups name (the test checks that each is there). */
function entryOf(id: string): CatalogEntry {
  const entry = byId(id);
  if (!entry) throw new Error(`catalog-cards: no model ${id}`);
  return entry;
}

/** "Popular" in "All": the most used models' own cards. */
export function popularCards(): CatalogCard[] {
  return TOP.map(id => modelCard(entryOf(id)));
}

/** Whether a model is in a room's tab: its room, or another it is also shown in. */
const inRoom = (entry: CatalogEntry, room: string): boolean =>
  entry.cat === room || (entry.also ?? []).includes(room);

/**
 * The groups of a tab: every group for "All" (room null), else the groups of the room's things, where a group of fewer than
 * two cards joins the last one, "Other".
 */
export function catalogGroups(room: string | null): CatalogGroup[] {
  const groups: CatalogGroup[] = GROUPS.map(([key, name, models]) => ({
    key,
    name: t(name),
    cards: models.flatMap(id => (room === null || inRoom(entryOf(id), room) ? cardsOf(entryOf(id)) : [])),
  }));
  const shown = groups.filter(group => group.cards.length > 0);
  if (room === null) return shown;
  const kept = shown.filter(group => group.cards.length >= SMALLEST_GROUP_CARDS);
  const others = shown
    .filter(group => group.cards.length < SMALLEST_GROUP_CARDS)
    .flatMap(group => group.cards);
  if (others.length === 0) return kept;
  return [...kept, {key: OTHER_GROUP, name: t('Other|catalog group'), cards: others}];
}

/** The models the panel shows: neither hidden nor the custom item (its card is the panel's own). */
export const shownModels = (): CatalogEntry[] =>
  CATALOG.filter(entry => !entry.hidden && entry.id !== 'custom');

/**
 * The cards a group's tile shows, at most `count`: one of each of its models first, in the group's order (a sofa, a corner
 * sofa, a U-shaped sofa, a sofa bed), then more kinds of the first ones while there is room, so a tile tells what the group
 * holds rather than four looks of one sofa.
 */
export function tileCards(group: CatalogGroup, count: number): CatalogCard[] {
  const firstOfModel: CatalogCard[] = [];
  const others: CatalogCard[] = [];
  const models = new Set<string>();
  for (const card of group.cards) {
    if (models.has(card.entry.id)) others.push(card);
    else {
      models.add(card.entry.id);
      firstOfModel.push(card);
    }
  }
  return [...firstOfModel, ...others].slice(0, count);
}
