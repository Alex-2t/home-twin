// The user's own models: a thing drawn from their photos by the service (tools/custom-models.ts of the ai-build repository)
// and kept in a catalog of theirs, for the rooms and the plot alike. The catalog is the account's, so it is there in every
// home and browser signed in with it. What is placed carries the model itself ('parts', parts.ts): a plan needs neither the
// account nor the service to be drawn, and stays as it is when the model is changed or deleted later.
// Here: the service's answer checked, and a model as a card of the furniture catalog.
import {byId} from './catalog.ts';
import {modelCard} from './catalog-cards.ts';
import {checkItem} from './parts.ts';
import {gardenGroups} from './yard.ts';
import type {CatalogCard} from './catalog-cards.ts';
import type {GardenGroup} from './yard.ts';
import type {PartsItem} from './types.ts';

const STATES = ['waiting', 'making', 'ready', 'failed'] as const;
/** Where a model stands: waits its turn, is being drawn, is in the catalog, was not drawn. */
export type CustomModelState = (typeof STATES)[number];

/** Why a model was not drawn: the photos do not show one thing plainly, or something went wrong on our side. */
export type CustomModelError = 'UNCLEAR' | 'FAILED' | 'UNCONFIRMED';

/** Where a model was asked for: the furniture catalog, or the plot's garden. */
export type ModelSpot = 'home' | 'garden';

/** Whether the account's next model for a place is free: yes, it had its one, or today's free ones are all taken. */
const FREE_STATES = ['available', 'used', 'day-full'] as const;
export type FreeModelState = (typeof FREE_STATES)[number];
export type FreeModels = Record<ModelSpot, FreeModelState>;

export interface CustomModel {
  id: string;
  name: string;
  place: ModelSpot;
  /** The group of the plot's garden it was asked for in, '' for a room's. */
  group: string;
  state: CustomModelState;
  error: CustomModelError | null;
  /** The package is used up in the middle of it: it goes on once topped up. */
  paused: boolean;
  /** Its photos are still kept: it can be drawn again. */
  photos: boolean;
  /** The model; null until it is drawn. One being changed, or whose change failed, has the one before. */
  parts: PartsItem | null;
  /** Its bottom above the floor, metres, for a thing that hangs on a wall. */
  lift: number;
  /** It was drawn, or tried, as the account's free one. */
  free: boolean;
  /** Only the version offered with this drawing can be restored, even with two browsers open. */
  restoreToken: string | null;
}

/** The key of a model's tile: apart from the catalog's own keys. */
export const CUSTOM_KEY = 'custom:';
export const customKey = (model: Pick<CustomModel, 'id'>): string => CUSTOM_KEY + model.id;

/** The most a thing may hang above the floor, metres: over any home's ceiling the answer is not a height. */
const MOST_LIFT_METRES = 6;

function customModelFrom(value: unknown): CustomModel | null {
  if (typeof value !== 'object' || value === null) return null;
  const fields = value as Record<string, unknown>;
  const {id, name, lift} = fields;
  const state = STATES.find(known => known === fields.state);
  if (typeof id !== 'string' || !id || typeof name !== 'string' || !state) return null;
  // parts this editor cannot draw are as good as none: the tile must not put a box into the plan
  const parts = checkItem(fields.parts).length ? null : (fields.parts as PartsItem);
  const drawn = state !== 'ready' || !!parts;
  const error = fields.error === 'UNCLEAR' || fields.error === 'UNCONFIRMED' ? fields.error : 'FAILED';
  return {
    id,
    name,
    place: fields.place === 'garden' ? 'garden' : 'home',
    group: typeof fields.group === 'string' ? fields.group : '',
    state: drawn ? state : 'failed',
    error: state === 'failed' || !drawn ? error : null,
    paused: fields.paused === 'balance',
    photos: fields.photos === true,
    parts,
    lift: typeof lift === 'number' && lift > 0 && lift <= MOST_LIFT_METRES ? lift : 0,
    free: fields.free === true,
    restoreToken:
      parts &&
      (state === 'ready' || state === 'failed') &&
      typeof fields.restoreToken === 'string' &&
      fields.restoreToken.trim()
        ? fields.restoreToken
        : null,
  };
}

/** What is free for the account, in the service's answer; null where nothing is paid for (local work). */
export function freeModelsFrom(value: unknown): FreeModels | null {
  if (typeof value !== 'object' || value === null) return null;
  const {home, garden} = value as Record<string, unknown>;
  const stateOf = (told: unknown): FreeModelState => FREE_STATES.find(state => state === told) ?? 'used';
  return {home: stateOf(home), garden: stateOf(garden)};
}

/** The models in the service's answer; what is not one is left out. */
export function customModelsFrom(value: unknown): CustomModel[] {
  if (!Array.isArray(value)) return [];
  return value.map(customModelFrom).filter(model => model !== null);
}

/** One model in the service's answer; null when the answer is not one. */
export const oneCustomModel = (value: unknown): CustomModel | null => customModelFrom(value);

/** It is being drawn, or waits for its turn. */
export const isBeingMade = (model: CustomModel): boolean =>
  model.state === 'waiting' || model.state === 'making';

/** Whether a group of the plot's garden shows the model: the one it was made in; one made for a room is in Leisure. */
export function inGardenGroup(model: CustomModel, group: GardenGroup): boolean {
  const known = model.place === 'garden' && Object.hasOwn(gardenGroups, model.group);
  return group === (known ? model.group : 'leisure');
}

/** A model as a card of the furniture catalog; null until it is drawn. */
export function customCard(model: CustomModel): CatalogCard | null {
  if (!model.parts) return null;
  const {w, d, h} = model.parts;
  return {
    ...modelCard(byId('parts')!),
    key: customKey(model),
    name: model.name,
    w,
    d,
    h,
    parts: model.parts,
    ...(model.lift ? {z: model.lift} : {}),
  };
}
