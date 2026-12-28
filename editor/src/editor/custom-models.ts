// The user's own models (core/custom-models.ts) as the editor holds them: asked from the service when a catalog that shows
// them is opened, asked again every few seconds while one is being drawn, and their pictures for the tiles. Set on the editor
// (ed.customModels) only where the service draws models: without it the catalogs are as they were.
//   GET    <api>/api/models              → {models, estimate: {low, high, short}, free: {home, garden}} (each 'available',
//                                          'used' or 'day-full': the first model for the rooms and the first for the garden
//                                          are free; no free where nothing is paid for); 401 SIGNED_OUT
//   POST   <api>/api/models              ← a form: request (JSON ModelRequest) and 1 to 6 photos (photo) → the model
//   POST   <api>/api/models/<id>         ← {name} → the model
//   POST   <api>/api/models/<id>/again   ← {text, shows}: what to change, in the user's words → the model
//   POST   <api>/api/models/<id>/restore ← {token}: switch to the previous drawing → the model
//   DELETE <api>/api/models/<id>
//   GET    <api>/api/models/<id>/photo   its first photo; 404 once the photos are deleted
// What a model shows of the home (live-signal.ts): the service is told what kind of numbers it is drawn for, never which
// entity gives them nor what they read now; that is remembered here, in the browser (model-links.ts).
import {customModelsFrom, freeModelsFrom, isBeingMade, oneCustomModel} from '../core/custom-models.ts';
import {drawThumbnails} from '../core/furniture3d.ts';
import {partsKey} from '../core/parts.ts';
import {ACCOUNT_CHANGED, AccountError, isSignedOut} from './ai-account.ts';
import {estimateFrom} from './ai-estimate.ts';
import {entityOfModel} from './model-links.ts';
import {signalProfile} from '../core/live-signal.ts';
import {isLive} from '../core/live-places.ts';
import type {CustomModel, FreeModels, FreeModelState, ModelSpot} from '../core/custom-models.ts';
import type {Estimate} from './ai-estimate.ts';
import type {Editor} from './editor-types.ts';
import type {SignalHome} from './signal-picker.ts';
import type {SignalProfile} from '../core/live-signal.ts';

/** How often the service is asked while a model is being drawn. */
const ASK_MS = 4000;

/** Signed out, both free ones are there to be had: whose account it will be is not known. */
const FREE_FOR_NEW: FreeModels = {home: 'available', garden: 'available'};

/** A side the user did not give is not there; metres. */
export interface GivenSize {
  w?: number;
  d?: number;
  h?: number;
}

/** What a new model is asked with, besides its photos. */
export interface ModelRequest {
  name: string;
  /** Where it was asked for: the furniture catalog, or the plot's garden and which of its groups. */
  place: ModelSpot;
  group: string;
  size: GivenSize;
  note: string;
  /** What the entity it is linked to gives: the model gets a display, a bar or a light for it. */
  shows?: SignalProfile;
}

export interface CustomModels {
  readonly api: string;
  /** The editor is Home Assistant's panel. */
  readonly inHa: boolean;
  /** What of the home a model can show. */
  readonly home: SignalHome;
  /** The models as last told, the newest first. */
  list(): CustomModel[];
  find(id: string): CustomModel | undefined;
  /** What drawing one will about take of a package; null where nothing is charged, or not known yet. */
  estimate(): Estimate | null;
  /** Whether the next new model for a place is free; null where nothing is paid for, undefined: not known yet. */
  free(place: ModelSpot): FreeModelState | null | undefined;
  /** Asks the service for the models. The first asking is by whoever shows them; later ones go on by themselves. */
  refresh(): Promise<void>;
  /** Asks only if nobody has yet. */
  open(): void;
  create(request: ModelRequest, photos: Blob[]): Promise<CustomModel>;
  rename(id: string, name: string): Promise<void>;
  /**
   * Draws it again as the words say; '' tries once more one that was not drawn. shows: what it is to have a place for, when
   * an entity is linked to it.
   */
  again(id: string, words: string, shows?: SignalProfile | null): Promise<void>;
  restore(id: string, token: string): Promise<void>;
  remove(id: string): Promise<void>;
  photoUrl(id: string): string;
  /** The tile's picture; undefined while it is being drawn: it goes into every img[data-custom-picture=<id>] on the page. */
  picture(id: string): string | undefined;
  /** Called when the list, the estimate or what is free has changed; the answer ends it. */
  onChange(listener: () => void): () => void;
}

async function answerOf(response: Response): Promise<unknown> {
  const data: unknown = await response.json().catch(() => null);
  if (response.ok) return data;
  const error = (data as {error?: unknown} | null)?.error;
  throw new AccountError(typeof error === 'string' ? error : response.statusText, response.status);
}

function customModels({api, inHa}: {api: string; inHa: boolean}, home: SignalHome): CustomModels {
  let models: CustomModel[] = [];
  let estimate: Estimate | null = null;
  let free: FreeModels | null | undefined;
  let asked = false;
  /** Counts the changes made here: an answer asked for before one of them is an old one. */
  let changes = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The question on its way, and the changes made before it. */
  let asking: {at: number; answered: Promise<void>} | null = null;
  const listeners = new Set<() => void>();
  const pictures = new Map<string, {shape: string; picture?: string}>();

  const urlOf = (id: string, rest: string = ''): string =>
    `${api}/api/models/${encodeURIComponent(id)}${rest}`;

  function drawPictures(): void {
    const kept = new Set(models.map(model => model.id));
    for (const id of pictures.keys()) if (!kept.has(id)) pictures.delete(id);
    const missing = models.filter(
      model => model.parts && pictures.get(model.id)?.shape !== partsKey(model.parts),
    );
    if (!missing.length) return;
    const slots = new Map<string, {shape: string; picture?: string}>();
    for (const model of missing) {
      const slot = {shape: partsKey(model.parts), picture: pictures.get(model.id)?.picture};
      pictures.set(model.id, slot);
      slots.set(model.id, slot);
    }
    drawThumbnails(
      missing.map(({id, parts}) => ({
        key: id,
        model: 'parts',
        parts: parts!,
        w: parts!.w,
        d: parts!.d,
        h: parts!.h,
      })),
      (id, picture) => {
        const slot = slots.get(id);
        if (!slot || pictures.get(id) !== slot) return; // changed again meanwhile
        slot.picture = picture;
        const selector = `img[data-custom-picture="${CSS.escape(id)}"]`;
        for (const image of document.querySelectorAll<HTMLImageElement>(selector)) image.src = picture;
      },
    );
  }

  function show(
    next: CustomModel[],
    nextEstimate: Estimate | null = estimate,
    nextFree: FreeModels | null | undefined = free,
  ): void {
    const before = JSON.stringify([models, estimate, free]);
    estimate = nextEstimate;
    free = nextFree;
    // a model that has not changed stays the same object: its parts' key is counted once
    const known = new Map(models.map(model => [JSON.stringify(model), model]));
    models = next.map(model => known.get(JSON.stringify(model)) ?? model);
    drawPictures();
    askLater();
    if (JSON.stringify([models, estimate, free]) !== before)
      for (const listener of [...listeners]) listener();
  }

  function askLater(): void {
    clearTimeout(timer);
    // a hidden page asks when it is seen again
    if (models.some(isBeingMade) && !document.hidden) timer = setTimeout(() => void refresh(), ASK_MS);
  }

  function refresh(): Promise<void> {
    if (asking?.at === changes) return asking.answered;
    const mine = {at: changes, answered: ask(changes)};
    asking = mine;
    void mine.answered.finally(() => {
      if (asking === mine) asking = null;
    });
    return mine.answered;
  }

  async function ask(askedAt: number): Promise<void> {
    asked = true;
    clearTimeout(timer);
    try {
      const answer = (await answerOf(await fetch(`${api}/api/models`, {cache: 'no-store'}))) as {
        models?: unknown;
        estimate?: unknown;
        free?: unknown;
      } | null;
      if (askedAt !== changes) return askLater();
      show(customModelsFrom(answer?.models), estimateFrom(answer?.estimate), freeModelsFrom(answer?.free));
    } catch (error) {
      if (askedAt !== changes) return askLater();
      if (isSignedOut(error)) show([], null, FREE_FOR_NEW);
      else askLater(); // no connection now: the models stay as they were
    }
  }

  /** What the service made of one model goes into the list at once. */
  function put(answer: unknown): CustomModel {
    const model = oneCustomModel(answer);
    if (!model) throw new AccountError('BAD_ANSWER', 0);
    changes++;
    const known = models.some(({id}) => id === model.id);
    // the free one is taken as soon as it is being drawn; one not drawn is given back with the next answer
    if (free && model.free && isBeingMade(model)) free = {...free, [model.place]: 'used'};
    show(known ? models.map(old => (old.id === model.id ? model : old)) : [model, ...models]);
    return model;
  }

  /** A call that changes something; signed out meanwhile, the list is asked anew (it is then empty). */
  async function call(url: string, init: RequestInit): Promise<unknown> {
    try {
      return await answerOf(await fetch(url, init));
    } catch (error) {
      if (isSignedOut(error)) void refresh();
      throw error;
    }
  }

  const post = (url: string, body: Record<string, unknown>): Promise<unknown> =>
    call(url, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify(body),
    });

  document.addEventListener('visibilitychange', () => {
    if (asked && !document.hidden && models.some(isBeingMade)) void refresh();
  });
  addEventListener(ACCOUNT_CHANGED, () => {
    if (!asked) return;
    changes++; // an answer on its way is the account's from before
    free = undefined;
    void refresh();
  });

  return {
    api,
    inHa,
    home,
    list: () => models,
    find: id => models.find(model => model.id === id),
    estimate: () => estimate,
    free: place => free && free[place],
    refresh,
    open() {
      if (!asked) void refresh();
    },
    async create(request, photos) {
      const form = new FormData();
      form.append('request', JSON.stringify(request));
      photos.forEach((photo, index) => form.append('photo', photo, `photo-${index + 1}.jpg`));
      return put(await call(`${api}/api/models`, {method: 'POST', body: form}));
    },
    async rename(id, name) {
      put(await post(urlOf(id), {name}));
    },
    async again(id, words, shows) {
      put(await post(urlOf(id, '/again'), {text: words, ...(shows ? {shows} : {})}));
    },
    async restore(id, token) {
      put(await post(urlOf(id, '/restore'), {token}));
    },
    async remove(id) {
      await call(urlOf(id), {method: 'DELETE'});
      changes++;
      show(models.filter(model => model.id !== id));
      void refresh(); // one deleted while being drawn may have been the free one
    },
    photoUrl: id => urlOf(id, '/photo'),
    picture: id => pictures.get(id)?.picture,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The catalogs offer the user's own models from now on; the one open now is drawn again with them. */
export function offerCustomModels(ed: Editor, place: {api: string; inHa: boolean}): void {
  ed.customModels = customModels(place, {
    entities: () => ed.ha.entities(),
    entity: id => ed.ha.entity(id),
    areaName: id => ed.areaName(id),
    onState: listener => ed.ha.onState(listener),
  });
  if (ed.mode.id === 'furniture') ed.mode.refresh?.();
}

/**
 * The entity a piece placed from a model shows from the start: the one picked in the model's window, where this home still
 * has it. undefined: none, or the model has no place for it.
 */
export function modelSignal(ed: Editor, id: string): string | undefined {
  const entity = entityOfModel(id);
  if (!entity || !isLive(ed.customModels?.find(id)?.parts)) return undefined;
  return signalProfile(entity, ed.ha.entity(entity)) ? entity : undefined;
}

/** The tile's picture for a model: an image that gets it once it is drawn. */
export function customPicture(models: CustomModels, id: string): HTMLImageElement {
  const image = new Image();
  image.alt = '';
  image.draggable = false;
  image.dataset.customPicture = id;
  const picture = models.picture(id);
  if (picture) image.src = picture;
  return image;
}
