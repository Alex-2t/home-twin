// The typical homes (D-030), designer interiors, two-storey houses and homes with gardens.
// src/core/homes.test.ts checks every plan the standalone editor offers as an example (D-062).
// Each module is like typical.ts: export default async () => ({HA, DEMO, DEMO_UNDERLAY}). Made up: nobody's home.
// The terraced house is its ground floor only; the two-story house has both its floors drawn (D-145).
import {dress, daylight} from './kit.ts';
import type {DemoHomeModule, StyleName} from './kit.ts';
import type {DemoHome} from '../src/core/types.ts';

/** A home of the reference set: its id, its title and what is in it, and how to load it. */
export interface TypicalHome {
  id: string;
  title: string;
  what: string;
  load: () => Promise<DemoHome>;
}

// style — how the home is finished (kit.ts: STYLES): each its own, so the examples do not all look the same; a module may return its own
// STYLE (an object of the same shape) and finish rooms itself (room.wall, room.floor, room.wf); by day its ceiling lights are off
const load =
  (name: string, style: StyleName): TypicalHome['load'] =>
  async () => {
    // one of the modules next to this one (kit.ts says what each gives)
    const homeModule: DemoHomeModule = await import(`./${name}.ts`);
    const {STYLE, ...d} = await homeModule.default();
    return {...d, DEMO: daylight(d.HA, dress(d.DEMO, STYLE || style))};
  };
export const HOMES: TypicalHome[] = [
  {
    id: 'studio',
    title: '1. Studio',
    what: 'kitchen along a wall, living area, shower room with a washing machine',
    load: load('homes/studio', 'scandi'),
  },
  {
    id: 'one-bed',
    title: '2. One-bedroom, separate kitchen',
    what: 'kitchen with a table, one room, combined bathroom with a bathtub, hallway',
    load: load('homes/one-bed', 'warm'),
  },
  {
    id: 'euro-two',
    title: '3. Euro two-room',
    what: 'kitchen-living room with an island, bedroom, bathroom, laundry niche, balcony',
    load: load('homes/euro-two', 'modern'),
  },
  {
    id: 'old-two',
    title: '4. Old-type two-room',
    what: 'small kitchen with a gas boiler, living room, bedroom, separate bathroom and toilet, balcony',
    load: load('homes/old-two', 'classic'),
  },
  {
    id: 'family',
    title: '5. Three-room family',
    what: "living room, bedroom, kids' room, kitchen, bathroom, hallway, balcony — the demo apartment",
    load: load('typical', 'warm'),
  },
  {
    id: 'large',
    title: '6. Large, two bathrooms',
    what: "kitchen-living room, bedroom with a walk-in closet and its own bathroom, two kids' rooms, guest bathroom, laundry",
    load: load('homes/large', 'modern'),
  },
  {
    id: 'altbau',
    title: '7. Older building',
    what: 'large rooms, a bay window, an irregular room, kitchen with gas',
    load: load('homes/altbau', 'classic'),
  },
  {
    id: 'loft',
    title: '11. Loft',
    what: 'a converted industrial space: open kitchen-living-dining, big steel windows, bedroom, bathroom',
    load: load('homes/loft', 'loft'),
  },
  {
    id: 'minimal',
    title: '12. Minimalist apartment',
    what: 'calm and spare: open living and kitchen with an island, bedroom with a walk-in closet, bathroom',
    load: load('homes/minimal', 'minimal'),
  },
  {
    id: 'japandi',
    title: '13. Japandi apartment',
    what: 'light wood and low furniture: living room, dining, bedroom, a small study, bathroom',
    load: load('homes/japandi', 'japandi'),
  },
  {
    id: 'townhouse',
    title: '8. Terraced house, ground floor',
    what: 'kitchen-dining-living room, guest toilet, hallway, garden',
    load: load('homes/townhouse', 'scandi'),
  },
  {
    id: 'bungalow',
    title: '9. Single-story house',
    what: 'kitchen with an island, living room, 3 bedrooms, 2 bathrooms, laundry, garage, terrace',
    load: load('homes/bungalow', 'warm'),
  },
  {
    id: 'house',
    title: '10. Two-story house',
    what: 'ground floor: living room, dining room, kitchen, study, guest toilet, utility room, garage; upper floor: bedroom with a dressing room, kids room, guest room, bathroom, shower room, landing',
    load: load('homes/house', 'green'),
  },
  {
    id: 'family-house',
    title: '14. Modern family house',
    what: "ground floor: kitchen-living room with an island, home office, guest toilet, utility room, entrance hall; upper floor: bedroom with a walk-in wardrobe and an en-suite, two kids' rooms, family bathroom, landing",
    load: load('homes/family-house', 'modern'),
  },
  {
    id: 'scandi-townhouse',
    title: '15. Scandinavian townhouse',
    what: 'end-of-terrace, two floors: living room with a wood stove, kitchen-dining room to the garden, guest WC, utility room; bedroom, nursery, bathroom, office, landing',
    load: load('homes/scandi-townhouse', 'scandi'),
  },
  {
    id: 'country-house',
    title: '16. Country house',
    what: 'ground floor: living room with a fireplace, snug, farmhouse kitchen, boot room, pantry, guest toilet; upper floor: primary bedroom with a dressing room and its own bathroom, guest room, teen room, bathroom, landing',
    load: load('homes/country-house', 'classic'),
  },
  {
    id: 'pool-villa',
    title: '17. Pool villa',
    what: 'a glazed living room opening onto the pool deck, bedroom, shower room and a solar roof',
    load: load('homes/pool-villa', 'minimal'),
  },
  {
    id: 'forest-cabin',
    title: '18. Forest cabin',
    what: 'a steep gable, fireplace, bedroom, shower room, hot tub and a fire circle among the pines',
    load: load('homes/forest-cabin', 'scandi'),
  },
  {
    id: 'courtyard-house',
    title: '19. Courtyard house',
    what: 'an L-shaped house around a courtyard with a fountain, a pergola and an outdoor kitchen',
    load: load('homes/courtyard-house', 'warm'),
  },
];
