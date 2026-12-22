// One card per placed piece so even two matching chairs can be moved independently.
// The current floor owns the models. Nothing is registered in the shared catalog.
import {byId, nameOf} from '../core/catalog.ts';
import {modelCard} from '../core/catalog-cards.ts';
import {roomAt} from '../core/plan.ts';
import type {CatalogCard} from '../core/catalog-cards.ts';
import type {FurnitureItem, Plan} from '../core/types.ts';

export interface HomeCard extends CatalogCard {
  source: FurnitureItem;
}

export function homeCards(plan: Pick<Plan, 'furniture' | 'rooms'>): HomeCard[] {
  const base = modelCard(byId('parts')!);
  const cards: HomeCard[] = [];
  const byName = new Map<string, HomeCard[]>();
  for (const source of plan.furniture) {
    if (source.model !== 'parts' || !source.parts) continue;
    const {id, w, d, h, x, y} = source;
    const card = {
      ...base,
      key: 'home:' + id,
      name: nameOf(source),
      cat: roomAt(plan, [x, y])?.name ?? '',
      w,
      d,
      h,
      source,
    };
    cards.push(card);
    const group = byName.get(card.name);
    if (group) group.push(card);
    else byName.set(card.name, [card]);
  }
  // Put the number first so it survives the two-line title cutoff.
  for (const group of byName.values()) {
    if (group.length > 1) group.forEach((card, i) => (card.name = i + 1 + ' · ' + card.name));
  }
  return cards;
}

/** Moving previews only the pose. Copying gives the new piece its own materials and parts. */
export function homePreview(source: FurnitureItem, copyId?: string): FurnitureItem {
  return copyId ? {...structuredClone(source), id: copyId} : {...source};
}
