// Which entity of the home each of the user's own models shows (core/custom-models.ts): picked when the model is asked for, so that
// it can be drawn for what the entity gives, and handed to each piece placed from it. Kept in the browser and never sent: the
// catalog is the account's and shared by its homes, an entity is this home's own.
import {validSignal} from '../core/smart-state.ts';

const STORE = 'home-twin:model-entities';

/** Read anew each time: another tab of the editor may have linked one since. */
function links(): Record<string, string> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    if (typeof kept !== 'object' || kept === null || Array.isArray(kept)) return {};
    return Object.fromEntries(
      Object.entries(kept).filter((entry): entry is [string, string] => validSignal(entry[1])),
    );
  } catch {
    return {};
  }
}

/** The entity a model shows; undefined: none was picked in this browser. */
export const entityOfModel = (id: string): string | undefined => links()[id];

/** entity '': none. */
export function linkModel(id: string, entity: string): void {
  const next = links();
  if (entity) next[id] = entity;
  else delete next[id];
  try {
    localStorage.setItem(STORE, JSON.stringify(next));
  } catch {
    // no storage in this browser: the piece is linked by hand once it is placed
  }
}
