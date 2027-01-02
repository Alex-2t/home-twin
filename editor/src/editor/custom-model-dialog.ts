// "Add custom model from photos": photos of a thing become a model of the user's own, in their catalog for the rooms and the plot alike
// (custom-models.ts). The dialog asks for the photos and what it is, offers the sign-in or a package when one is needed, says
// how the drawing goes, and shows the model in 3D: to place, rename, change in the user's words, or delete.
//   The first model for the garden and the first for the rooms are free; with no package the next one, and a change by words,
// is met by a page that says so and offers one (custom-model-paywall.ts).
//   It never leaves the page: the plot being edited is not saved yet and the photos are only in this tab, so a provider's
// sign-in and the checkout open in a tab of their own, on our site as in Home Assistant. Closed, it keeps what was typed until
// the model is asked for; a drawing goes on without it.
import {t} from '../i18n/i18n.ts';
import {fmtLen, fmtSides, lengthLimits, parseLength, units} from '../core/units.ts';
import type {Units} from '../core/units.ts';
import {isBeingMade} from '../core/custom-models.ts';
import {canShow, isLive, livePower} from '../core/live-places.ts';
import {liveReading, valueText} from '../core/live-signal.ts';
import {modelPreview} from '../core/model-preview.ts';
import {partsKey} from '../core/parts.ts';
import {
  ACCOUNT_CHANGED,
  AccountError,
  HA_CHECKOUT_RETURN,
  SITE_CHECKOUT_RETURN,
  accountOffer,
  balancePercents,
  buyButtonInner,
  checkoutUrl,
  currentAccount,
  isSignedOut,
  morePackagesShort,
  packageTermsHtml,
  pathOf,
  refusalText,
  testTopUp,
} from './ai-account.ts';
import {openSignIn, pausedCard} from './ai-account-ui.ts';
import {estimateLine} from './ai-estimate.ts';
import {packagePage, packageReasonFirst, packageReasonLine} from './custom-model-paywall.ts';
import {icon} from './icons.ts';
import {entityOfModel, linkModel} from './model-links.ts';
import {shrinkPhoto} from './photo-shrink.ts';
import {hasSignals, profileOf, signalPicker} from './signal-picker.ts';
import {el, esc, find} from './ui.ts';
import {noteVisit} from './visits.ts';
import type {CustomModel, FreeModelState, ModelSpot} from '../core/custom-models.ts';
import type {SignalProfile} from '../core/live-signal.ts';
import type {ModelPreview} from '../core/model-preview.ts';
import type {Account, BalanceShare, Offer} from './ai-account.ts';
import type {SignInSheet} from './ai-account-ui.ts';
import type {SignalHome} from './signal-picker.ts';
import type {PackageReason} from './custom-model-paywall.ts';
import type {CustomModels, GivenSize} from './custom-models.ts';

/** Where the dialog was opened from. */
export interface ModelPlace {
  place: ModelSpot;
  /** The group of the plot's garden, '' in the furniture catalog. */
  group: string;
  /** What it is, when the search has said it. */
  name?: string;
  /** "Place it": the model goes in hand, to be put where the user points. */
  use(model: CustomModel): void;
}

// What the service takes (tools/custom-models.ts of the ai-build repository).
export const MOST_PHOTOS = 6;
const MOST_NAME_CHARS = 60;
const MOST_WORDS_CHARS = 1000;
/** A photo's longer side as it goes, px: the drawing reads no finer. */
const PHOTO_PIXELS = 1600;
const LEAST_SIZE = 0.02;
const MOST_SIZE = 6;
/** How often, and how long, the package bought in the checkout's tab is looked for. */
const PACKAGE_ASK_MS = 5000;
const PACKAGE_WAIT_MS = 30 * 60 * 1000;

interface ChosenPhoto {
  file: Blob;
  url: string;
}
/** What was typed and chosen and not sent yet: a dialog closed by a slip opens with it. */
interface Draft {
  photos: ChosenPhoto[];
  name: string;
  /** Keep the units of a partly filled form if HA changes while it is open. */
  sizeUnits?: Units;
  size: Record<'w' | 'd' | 'h', string>;
  note: string;
  /** The sensor or switch it is to show; '': none. */
  entity: string;
}
const emptyDraft = (): Draft => ({photos: [], name: '', size: {w: '', d: '', h: ''}, note: '', entity: ''});
let draft: Draft = emptyDraft();
/** What was said of each model sent from this page, by its id: other photos of it are chosen with the rest still there. */
const told = new Map<string, Pick<Draft, 'size' | 'sizeUnits' | 'note' | 'entity'>>();

/** What stands before the drawing: the account is not known yet, a sign-in, a package; null: nothing. */
type Gate = 'wait' | 'sign-in' | 'package' | null;

/** What a new model's page is: the form, the offer of a package in its place, or neither until the account is known. */
type NewPage = 'form' | 'package' | 'wait';

let opened: {close(): void} | null = null;

const isPicture = (file: File): boolean => file.type.startsWith('image/') || /\.hei[cf]$/i.test(file.name);

/** A side as typed in the editor's units, metres; null: not a size a thing can have, undefined: not given. */
function metresOf(text: string): number | null | undefined {
  const typed = text.trim();
  if (!typed) return undefined;
  const metres = parseLength(typed, {}, draft.sizeUnits);
  if (metres === null || metres < LEAST_SIZE || metres > MOST_SIZE) return null;
  return metres;
}

/** What a side may be, in words. */
function sizeLimits(): string {
  const [least, most] = lengthLimits([LEAST_SIZE, MOST_SIZE], 'cm', draft.sizeUnits);
  return draft.sizeUnits === 'ft'
    ? t('A size is from {0} to {1}', least, most)
    : t('A size is from {0} to {1} cm', least, most);
}

/** What the model will show of the entity picked, in a line. */
function showsText(home: SignalHome, entity: string, {onOff, values}: SignalProfile): string {
  const [value] = values;
  if (!value) return t('The model will show when it is on');
  const now = liveReading(entity, home.entity(entity))?.values[value.key];
  const reads = now ? valueText(now) : value.sample;
  return onOff
    ? t('The model will show {0} and when it is on', reads)
    : t('The model will show {0}, live', reads);
}

/** A refusal in the user's words. */
function whyNot(error: unknown): string {
  const code = error instanceof AccountError ? error.code : '';
  if (code === 'NOT_A_PICTURE') return t('One of the photos cannot be opened. Try another.');
  if (code === 'TOO_BIG') return t('The photos are too big. Send fewer.');
  if (code === 'TOO_MANY') return t('Too many at once: wait for the ones being drawn, or delete some.');
  if (code === 'PHOTOS_GONE') return t('The photos are no longer kept, so it cannot be redrawn.');
  if (code === 'MODEL_CHANGED') return t('The model has changed. Check it before trying again.');
  return refusalText(error);
}

/** id: a model of the catalog to look at; none: a new one. */
export function openCustomModel(models: CustomModels, place: ModelPlace, id: string | null = null): void {
  opened?.close();
  const {api, inHa} = models;
  const dialog = el<HTMLDialogElement>(
    `<dialog class="custom-model" aria-labelledby="cm-title">
      <header>
        <b id="cm-title" tabindex="-1" autofocus></b>
        <button type="button" class="ib" title="${esc(t('Close'))}" aria-label="${esc(t('Close'))}">${icon('x', 16)}</button>
      </header>
      <div class="cm-body"></div>
      <footer></footer>
    </dialog>`,
  );
  const title = find(dialog, '#cm-title');
  const body = find(dialog, '.cm-body');
  const foot = find(dialog, 'footer');
  let shownId = id;
  /** The failed model the new photos are for: it goes once they are sent. */
  let replaces: string | null = null;
  /** undefined: not known yet; null: no accounts here (local work), nothing is charged. */
  let offer: Offer | null | undefined;
  let account: Account | null = null;
  let sheet: SignInSheet | null = null;
  let busy = false;
  let errorText = '';
  let hintText = '';
  let wish = '';
  /** "Redraw" pressed without a package: the page that offers one stands in the model's place, the words are kept. */
  let changeNeedsPackage = false;
  let askedToDelete = false;
  let preview: ModelPreview | null = null;
  let previewShows = '';
  let packageTimer: ReturnType<typeof setTimeout> | undefined;
  const closed = new AbortController();
  const {signal} = closed;
  const stage = el(`<div class="cm-stage"></div>`);

  function close(): void {
    if (signal.aborted) return;
    closed.abort();
    clearTimeout(packageTimer);
    sheet?.close();
    preview?.close();
    stopListening();
    stopReading();
    dialog.close();
    dialog.remove();
    if (opened === self) opened = null;
  }
  const self = {close};
  opened = self;

  // ---------- the account and the package ----------

  /** The model the next drawing is of; none: a new one. */
  const shownModel = (): CustomModel | undefined => (shownId ? models.find(shownId) : undefined);

  /** Whether the drawing asked for here is the free one: of a new model, or of one not drawn yet; a change never is. */
  function freeHere(): FreeModelState | null | undefined {
    const model = shownModel();
    if (model?.parts) return 'used';
    return models.free(model?.place ?? place.place);
  }

  function gate(): Gate {
    if (offer === undefined) return 'wait';
    if (!offer) return null;
    if (!account) return 'sign-in';
    const free = freeHere();
    if (free === undefined) return 'wait';
    if (free === 'available') return null;
    return account.balance.empty ? 'package' : null;
  }

  function packageReason(): PackageReason {
    if (account?.balance.bought) return 'used-up';
    if (shownModel()?.parts) return 'change';
    return freeHere() === 'day-full' ? 'day-full' : 'next';
  }

  async function lookAtAccount(): Promise<void> {
    try {
      const known = offer ?? (await accountOffer(api));
      account = known ? await currentAccount(api) : null;
      offer = known;
      errorText = '';
      // what is free for the account comes with its models
      if (account && freeHere() === undefined) await models.refresh();
      if (account && freeHere() === undefined) errorText = t('No connection. Try again.');
    } catch (error) {
      errorText = refusalText(error);
    }
    if (signal.aborted) return;
    update();
    drawFoot();
    // the button of a model that waits for a package has its price
    if (shownId && models.find(shownId)?.paused) {
      shownKey = '';
      update();
    }
  }

  function signIn(): void {
    if (!offer || sheet) return;
    sheet = openSignIn(dialog, {
      api,
      // a provider's sign-in needs the service's address for its tab: without one the code by email is left
      offer: offer.site ? offer : {...offer, signIn: ['email']},
      reason: 'model',
      linkSite: offer.site,
      fromSite: !inHa,
      returnPath: () => pathOf(location.href),
      onSignedIn: signedIn => {
        sheet = null;
        account = signedIn;
        dispatchEvent(new Event(ACCOUNT_CHANGED));
        drawFoot();
        void lookAtAccount();
      },
      onClose: () => {
        sheet = null;
      },
    });
  }

  async function buy(): Promise<void> {
    if (!offer || busy) return;
    errorText = '';
    hintText = '';
    noteVisit('checkout');
    if (offer.payments !== 'dodo') {
      const added = await work(async () => {
        account = await testTopUp(api);
      });
      if (added) packageCame();
      return;
    }
    // a tab of its own, opened straight from the click (a browser opens one only then), its address once known
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    const paid = await work(async () => {
      const url = await checkoutUrl(api, inHa ? HA_CHECKOUT_RETURN : SITE_CHECKOUT_RETURN);
      if (tab) tab.location.href = url;
      else window.open(url, '_blank', 'noopener');
      hintText = t('Pay in the new tab. The package shows here once it is paid.');
    });
    if (paid) waitForPackage();
    else tab?.close();
  }

  /** The package bought in the checkout's tab shows here once the payment is counted. */
  function waitForPackage(): void {
    clearTimeout(packageTimer);
    const before = account?.balance.packages ?? 0;
    const until = Date.now() + PACKAGE_WAIT_MS;
    const look = async (): Promise<void> => {
      clearTimeout(packageTimer);
      if (signal.aborted || Date.now() > until) return;
      const now = await currentAccount(api).catch(() => null);
      if (signal.aborted) return;
      if (now && now.balance.packages > before) {
        document.removeEventListener('visibilitychange', onReturn);
        account = now;
        packageCame();
        return;
      }
      clearTimeout(packageTimer);
      packageTimer = setTimeout(look, PACKAGE_ASK_MS);
    };
    // back from the checkout's tab: looked for at once, not at the next round
    const onReturn = (): void => {
      if (!document.hidden) void look();
    };
    document.addEventListener('visibilitychange', onReturn, {signal});
    packageTimer = setTimeout(look, PACKAGE_ASK_MS);
  }

  /** There is a package: the page it was offered on gives way to what was being done. */
  function packageCame(): void {
    hintText = '';
    dispatchEvent(new Event(ACCOUNT_CHANGED));
    void lookAtAccount();
    update();
  }

  /** A call to the service: the buttons wait for it, a refusal is said; true: it went through. */
  async function work(call: () => Promise<void>): Promise<boolean> {
    if (busy) return false;
    busy = true;
    errorText = '';
    drawFoot();
    try {
      await call();
      return true;
    } catch (error) {
      errorText = whyNot(error);
      if (isSignedOut(error)) account = null;
      if (error instanceof AccountError && error.code === 'MODEL_CHANGED') await models.refresh();
      // the package, or the free one, was used up meanwhile: the foot says so by itself, and its button offers another
      if (error instanceof AccountError && error.code === 'BALANCE_EMPTY') {
        errorText = '';
        account = await currentAccount(api).catch(() => account);
        await models.refresh();
      }
      return false;
    } finally {
      busy = false;
      if (!signal.aborted) drawFoot();
    }
  }

  // ---------- a new model: the photos and what it is ----------

  /**
   * With the free one had and no package the form would only lead to a refusal: the offer stands in its place. Photos chosen
   * already keep the form (the sign-in came after them), and the foot says it.
   */
  function newPage(): NewPage {
    if (draft.photos.length) return 'form';
    const before = gate();
    if (before === 'package') return 'package';
    const free = models.free(place.place);
    const mayNeedPackage = free === 'used' || free === 'day-full';
    return before === 'wait' && mayNeedPackage && !errorText ? 'wait' : 'form';
  }

  function drawNew(): void {
    title.textContent = t('Add custom model from photos');
    const page = newPage();
    // the offer is drawn anew each time (what is left free, the picture); the form only once, so that typing is not lost
    if (page === 'package') body.replaceChildren(packagePage(models, place.place, packageReason()));
    else if (page !== shownKey) {
      if (page === 'form') drawForm();
      else body.replaceChildren(el(`<div class="cm-wait"><i class="spin"></i></div>`));
    }
    shownKey = page;
    drawFoot();
  }

  function drawForm(): void {
    if (!Object.values(draft.size).some(Boolean)) draft.sizeUnits = units();
    if (place.name && !draft.name) draft.name = place.name;
    body.replaceChildren(
      el(
        `<p class="cm-lead">${esc(t('Photograph one thing from a few sides. We make a 3D model of it for your catalog.'))}</p>`,
      ),
      el(`<div class="cm-photos"></div>`),
      el(`<input type="file" accept="image/*,.heic,.heif" multiple hidden>`),
      el(
        `<label class="cm-field"><span>${esc(t('What is it?'))}</span><input type="text" data-field="name" maxlength="${MOST_NAME_CHARS}" autocomplete="off" placeholder="${esc(t('Hanging garden chair'))}"></label>`,
      ),
      el(
        `<fieldset class="cm-size"><legend>${esc(draft.sizeUnits === 'ft' ? t('Size, feet and inches (optional)') : t('Size, cm (optional)'))}</legend>${sizeField('w', t('Width'))}${sizeField('d', t('Depth'))}${sizeField('h', t('Height'))}</fieldset>`,
      ),
      el(
        `<label class="cm-field"><span>${esc(t('Anything to add? (optional)'))}</span><textarea rows="2" data-field="note" maxlength="${MOST_WORDS_CHARS}"></textarea></label>`,
      ),
    );
    drawSignal();
    const nameInput = find<HTMLInputElement>(body, '[data-field=name]');
    nameInput.value = draft.name;
    nameInput.oninput = () => (draft.name = nameInput.value);
    const noteInput = find<HTMLTextAreaElement>(body, '[data-field=note]');
    noteInput.value = draft.note;
    noteInput.oninput = () => (draft.note = noteInput.value);
    for (const input of body.querySelectorAll<HTMLInputElement>('[data-side]')) {
      const side = input.dataset.side as 'w' | 'd' | 'h';
      input.value = draft.size[side];
      input.oninput = () => {
        draft.size[side] = input.value;
        input.removeAttribute('aria-invalid');
      };
    }
    const files = find<HTMLInputElement>(body, 'input[type=file]');
    files.onchange = () => {
      void addPhotos(files.files || []);
      files.value = '';
    };
    drawPhotos();
  }

  /** The sensor or switch the new model shows, under what it is; not there where the home has nothing to show. */
  function drawSignal(): void {
    const {home} = models;
    if (!hasSignals(home)) return;
    const note = find<HTMLTextAreaElement>(body, '[data-field=note]');
    const said = el(`<small class="cm-signal-says"></small>`);
    const tell = (): void => {
      const profile = profileOf(home, draft.entity);
      said.textContent = profile ? showsText(home, draft.entity, profile) : '';
      note.placeholder = !profile
        ? t('The back is white, the legs are metal')
        : profile.values.length
          ? t('Big green digits on the front')
          : t('The light is on the left, green');
    };
    const picker = signalPicker({
      home,
      picked: draft.entity,
      thing: () => draft.name,
      onPick: entity => {
        draft.entity = entity;
        tell();
      },
    });
    picker.append(said);
    find(body, '[data-field=name]').closest('label')!.after(picker);
    tell();
  }

  const sizeField = (side: 'w' | 'd' | 'h', label: string): string =>
    `<label><span>${esc(label)}</span><input type="text" inputmode="${draft.sizeUnits === 'ft' ? 'text' : 'decimal'}" autocomplete="off" data-side="${side}"></label>`;

  function drawPhotos(): void {
    const row = body.querySelector<HTMLElement>('.cm-photos');
    if (!row) return;
    const tiles = draft.photos.map((photo, index) => {
      const tile = el(
        `<span class="cm-photo-tile"><img alt=""><button type="button" class="ib" title="${esc(t('Remove the photo'))}" aria-label="${esc(t('Remove the photo'))}">${icon('x', 11)}</button></span>`,
      );
      const image = find<HTMLImageElement>(tile, 'img');
      // a photo this browser cannot show (HEIC in Chrome) still goes: the service opens it
      image.onerror = () => image.replaceWith(el(icon('image', 20)));
      image.src = photo.url;
      find(tile, 'button').onclick = () => {
        URL.revokeObjectURL(photo.url);
        draft.photos.splice(index, 1);
        errorText = '';
        drawFoot();
        drawPhotos();
      };
      return tile;
    });
    const choose = (): void => find<HTMLInputElement>(body, 'input[type=file]').click();
    row.classList.toggle('empty', !tiles.length);
    if (!tiles.length) {
      const drop = el(
        `<button type="button" class="cm-drop">${icon('image', 26)}<b>${esc(t('Add photos'))}</b><small>${esc(t('Drop them here or click. Up to {0}.', MOST_PHOTOS))}</small></button>`,
      );
      drop.onclick = choose;
      row.replaceChildren(drop);
      return;
    }
    const more = el(
      `<button type="button" class="cm-photo-tile cm-more" title="${esc(t('Add a photo'))}" aria-label="${esc(t('Add a photo'))}">${icon('plus', 18)}</button>`,
    );
    more.onclick = choose;
    row.replaceChildren(...tiles, ...(tiles.length < MOST_PHOTOS ? [more] : []));
  }

  async function addPhotos(chosen: Iterable<File>): Promise<void> {
    const pictures = [...chosen].filter(isPicture);
    const room = MOST_PHOTOS - draft.photos.length;
    errorText = '';
    if (!pictures.length) errorText = t('Only pictures can be added.');
    else if (pictures.length > room) errorText = t('Only the first {0} photos are taken', MOST_PHOTOS);
    drawFoot();
    const into = draft;
    for (const file of pictures.slice(0, Math.max(0, room))) {
      const small = await shrinkPhoto(file, PHOTO_PIXELS);
      if (into !== draft || into.photos.length >= MOST_PHOTOS) return; // sent or filled meanwhile
      into.photos.push({file: small, url: URL.createObjectURL(small)});
      drawPhotos();
    }
  }

  async function send(): Promise<void> {
    const name = draft.name.trim();
    const size: GivenSize = {};
    let wrong: HTMLElement | null = null;
    for (const side of ['h', 'd', 'w'] as const) {
      const metres = metresOf(draft.size[side]);
      if (metres === null) {
        const input = find<HTMLElement>(body, `[data-side=${side}]`);
        input.setAttribute('aria-invalid', 'true');
        wrong = input;
      } else if (metres !== undefined) size[side] = metres;
    }
    if (!draft.photos.length) errorText = t('Add at least one photo');
    else if (!name) {
      errorText = t('Say what it is');
      wrong = find<HTMLElement>(body, '[data-field=name]');
    } else if (wrong) errorText = sizeLimits();
    else errorText = '';
    drawFoot();
    if (errorText) return wrong?.focus();
    let made: CustomModel | null = null;
    const sent = await work(async () => {
      const shows = profileOf(models.home, draft.entity);
      made = await models.create(
        {
          name,
          place: place.place,
          group: place.group,
          size,
          note: draft.note.trim(),
          ...(shows ? {shows} : {}),
        },
        draft.photos.map(photo => photo.file),
      );
      if (shows) linkModel(made.id, draft.entity);
    });
    if (!sent || !made) return;
    for (const photo of draft.photos) URL.revokeObjectURL(photo.url);
    told.set((made as CustomModel).id, {
      size: draft.size,
      sizeUnits: draft.sizeUnits,
      note: draft.note,
      entity: draft.entity,
    });
    draft = emptyDraft();
    const old = replaces;
    replaces = null;
    if (old) void models.remove(old).catch(() => {}); // it stays in the catalog as not drawn: deleted by hand
    if (signal.aborted) return;
    show((made as CustomModel).id);
  }

  // ---------- a model of the catalog: being drawn, drawn, or not ----------

  function showInStage(model: CustomModel): void {
    if (!model.parts) return;
    const shape = partsKey(model.parts);
    if (previewShows === shape) return showReading();
    previewShows = shape;
    try {
      preview ||= modelPreview(stage);
      preview.show(model.parts);
      showReading();
    } catch {
      // no 3D here: its catalog picture stands in for it
      const image = new Image();
      image.alt = '';
      image.dataset.customPicture = model.id;
      image.src = models.picture(model.id) ?? '';
      stage.replaceChildren(image);
    }
  }

  /** The model in its window shows what its entity tells now; while that is off or does not answer, its sample. */
  function showReading(): void {
    const model = shownModel();
    if (!preview || !model) return;
    const entity = entityOfModel(model.id) ?? '';
    const power = livePower(model.parts, entity, models.home.entity);
    const profile = profileOf(models.home, entity);
    const tells = !!power?.ok && !!power.live?.isShown;
    preview.setPower(tells ? power : null, !profile || profile.values.length > 0);
  }
  const stopReading = models.home.onState(showReading);

  function statusHtml(model: CustomModel): string {
    if (model.paused) {
      const line = t('The model waits. Top up and it goes on from where it stopped.');
      return pausedCard('balance', {offer: offer ?? null, line}).html;
    }
    if (isBeingMade(model)) {
      const what = model.parts ? t('Changing your model…') : t('Making your model…');
      return `<div class="cm-status"><i class="spin"></i><span><b>${esc(what)}</b><small>${esc(t('You can close this window: the model shows in your catalog when it is ready.'))}</small></span></div>`;
    }
    if (model.state !== 'failed') return '';
    let why = t('Sorry, something went wrong on our side');
    if (model.error === 'UNCONFIRMED' && model.parts)
      why = t('We could not verify the change. Your model stayed as it was.');
    if (model.error === 'UNCLEAR')
      why = model.parts
        ? t('Could not change it. Say it in other words.')
        : t('Could not make out the thing in the photos. Take clearer ones, from a few sides.');
    // the free one that failed is still there
    const stillFree =
      model.free && !model.parts && models.free(model.place) === 'available'
        ? `<small>${esc(t('It did not count: your free model is still there.'))}</small>`
        : '';
    return `<div class="cm-status bad">${icon('info', 18)}<span>${esc(why)}${stillFree}</span></div>`;
  }

  function drawModel(model: CustomModel): void {
    title.textContent = model.name;
    const making = isBeingMade(model);
    const view = el(`<div class="cm-view"></div>`);
    if (model.parts) {
      showInStage(model);
      view.append(stage);
    }
    if (model.photos) {
      const photo = el<HTMLImageElement>(`<img class="cm-photo" alt="${esc(t('Your photo'))}">`);
      photo.onerror = () => photo.remove();
      photo.src = models.photoUrl(model.id);
      view.append(photo);
    }
    view.classList.toggle('drawn', !!model.parts);
    body.replaceChildren(view);
    const status = statusHtml(model);
    if (status) body.append(el(status));
    const topUp = body.querySelector<HTMLButtonElement>('[data-act=top-up]');
    if (topUp) topUp.onclick = () => void buy();
    if (model.parts) {
      const {w, d, h} = model.parts;
      const cm = (metres: number): number => Math.round(metres * 100);
      const sides =
        units() === 'ft' ? `${fmtSides(w, d)} × ${fmtLen(h)}` : t('{0} cm', `${cm(w)} × ${cm(d)} × ${cm(h)}`);
      const nameField = el(
        `<label class="cm-field"><span>${esc(t('Name'))}<small>${esc(sides)}</small></span><input type="text" maxlength="${MOST_NAME_CHARS}" autocomplete="off"></label>`,
      );
      const input = find<HTMLInputElement>(nameField, 'input');
      input.value = model.name;
      input.onkeydown = event => {
        if (event.key === 'Enter') input.blur();
      };
      input.onchange = () => {
        const name = input.value.trim();
        if (!name) input.value = model.name;
        else if (name !== model.name) void work(() => models.rename(model.id, name));
      };
      body.append(nameField);
      if (!making) drawModelSignal(model);
    }
    if (model.parts && !making) {
      const token = model.restoreToken;
      if (token) {
        const restore = el<HTMLButtonElement>(
          `<button type="button" class="soft">${icon('undo', 14)}<span>${esc(t('Restore previous version'))}</span></button>`,
        );
        restore.onclick = () => void work(() => models.restore(model.id, token));
        body.append(restore);
      }
      if (model.photos) body.append(wishField(model));
      else
        body.append(
          el(`<p class="cm-lead">${esc(t('The photos are no longer kept, so it cannot be redrawn.'))}</p>`),
        );
    }
    drawFoot();
  }

  /** What a drawn model shows: picked anew at will, for the pieces placed from now on. */
  function drawModelSignal(model: CustomModel): void {
    const {home} = models;
    // one with no place for a reading gets it only by being drawn again
    if (!hasSignals(home) || (!isLive(model.parts) && !model.photos)) return;
    body.append(
      signalPicker({
        home,
        picked: entityOfModel(model.id) ?? '',
        thing: () => model.name,
        onPick: entity => {
          linkModel(model.id, entity);
          showReading();
          update();
        },
      }),
    );
  }

  /** The model has no place for what its entity gives: it is to be drawn again. */
  function lacksPlace(model: CustomModel): boolean {
    const profile = profileOf(models.home, entityOfModel(model.id) ?? '');
    return !!profile && !canShow(model.parts, profile);
  }

  /** "Not quite right?": the user's words, and the model drawn again by them. */
  function wishField(model: CustomModel): HTMLElement {
    const lacks = lacksPlace(model);
    const why = lacks
      ? `<p class="cm-lacks">${icon('info', 16)}<span>${esc(t('This model has no place to show it yet. Press Redraw to add one.'))}</span></p>`
      : '';
    const field = el(
      `<form class="cm-wish">
        ${why}
        <label class="cm-field"><span>${esc(t('Not quite right?'))}</span><textarea rows="2" maxlength="${MOST_WORDS_CHARS}" placeholder="${esc(t('The ropes are black, the seat is lower'))}"></textarea></label>
        <span class="cm-price"></span>
        <button type="submit" class="soft">${icon('pen', 14)}<span>${esc(t('Redraw'))}</span></button>
      </form>`,
    );
    const input = find<HTMLTextAreaElement>(field, 'textarea');
    input.value = wish;
    input.oninput = () => (wish = input.value);
    field.onsubmit = event => {
      event.preventDefault();
      if (!wish.trim() && !lacks) return input.focus();
      if (gate()) return passGate();
      void work(async () => {
        await models.again(model.id, wish.trim(), profileOf(models.home, entityOfModel(model.id) ?? ''));
        wish = '';
      });
    };
    return field;
  }

  /** What stands before a change: the sign-in, or the page that offers a package. */
  function passGate(): void {
    if (gate() === 'sign-in') signIn();
    else if (gate() === 'package') {
      changeNeedsPackage = true;
      update();
    } else void lookAtAccount();
  }

  // ---------- the foot: the price, what is wrong, the buttons ----------

  function footButton(label: string, act: () => void, look: string = 'soft'): HTMLButtonElement {
    const button = el<HTMLButtonElement>(`<button type="button" class="${look}">${label}</button>`);
    button.disabled = busy;
    button.onclick = act;
    return button;
  }

  function buyButton(): HTMLButtonElement {
    const waiting = busy ? `<i class="spin"></i>` : '';
    const inner = buyButtonInner(offer ?? null, {topUp: !!account?.balance.bought});
    return footButton(waiting + inner, () => void buy(), 'primary');
  }

  /** The button that starts the drawing, or what stands before it. */
  function drawButton(label: string, act: () => void): HTMLButtonElement {
    const waiting = busy ? `<i class="spin"></i>` : '';
    const before = gate();
    if (before === 'sign-in') return footButton(waiting + esc(t('Sign in')), signIn, 'primary');
    if (before === 'package') return buyButton();
    if (before === 'wait' && errorText)
      return footButton(esc(t('Try again')), () => void lookAtAccount(), 'primary');
    const button = footButton(waiting + esc(label), act, 'primary');
    button.disabled = busy || before === 'wait';
    return button;
  }

  /** What the drawing comes from: the free one, or the package: what it will about take, and what is left. */
  function priceLines(): HTMLElement[] {
    const before = gate();
    if (before === 'wait') return [];
    if (before === 'sign-in')
      return [freeLine(t('Your first model is free'), t('Just sign in. No card needed.'))];
    if (before === 'package')
      return [
        packageReasonLine(models, shownModel()?.place ?? place.place, packageReason()),
        el(packageTermsHtml(offer ?? null)),
      ];
    if (freeHere() === 'available' && offer)
      return [
        freeLine(
          t('This one is free'),
          t('One for the garden and one for the rooms are free. The next ones come from a package.'),
        ),
      ];
    const line = estimateLine(models.estimate());
    if (!line) return [];
    const row = el(`<span class="cm-cost">${line}</span>`);
    if (account) row.append(leftOf(account.balance));
    return [row];
  }

  const freeLine = (first: string, second: string): HTMLElement =>
    el(
      `<span class="cm-free">${icon('gift', 18)}<span><b>${esc(first)}</b><small>${esc(second)}</small></span></span>`,
    );

  /** What is left of the package the drawing is paid from. */
  function leftOf(share: BalanceShare): HTMLElement {
    const left = t('{0}% left', balancePercents(share).left);
    const more = morePackagesShort(share);
    return el(
      `<span class="cm-left" title="${esc(t('Your package'))}">${icon('wallet', 14)}${esc(more ? `${left} · ${more}` : left)}</span>`,
    );
  }

  /** The foot of the page that offers a package. back: what the page stands in the place of. */
  function drawOfferFoot(back: () => void, label: string): void {
    const row = el(`<div class="cm-buttons"></div>`);
    row.append(footButton(esc(label), back), el(`<span class="cm-gap"></span>`), buyButton());
    foot.replaceChildren(el(packageTermsHtml(offer ?? null)), ...saidLines(), row);
  }

  /** What happened, or what is to be done, over the buttons. */
  function saidLines(): HTMLElement[] {
    const lines: HTMLElement[] = [];
    if (hintText) lines.push(el(`<small role="status">${esc(hintText)}</small>`));
    if (errorText) lines.push(el(`<small class="cm-error" role="alert">${esc(errorText)}</small>`));
    return lines;
  }

  function drawFoot(): void {
    const model = shownModel();
    if (changeNeedsPackage)
      return drawOfferFoot(() => {
        changeNeedsPackage = false;
        update();
      }, t('Back'));
    if (!shownId && shownKey === 'package') return drawOfferFoot(close, t('Close'));
    const lines: HTMLElement[] = [];
    const buttons: HTMLElement[] = [];
    if (!shownId) {
      lines.push(...priceLines());
      buttons.push(drawButton(busy ? t('Sending the photos…') : t('Make the model'), () => void send()));
    } else if (model) {
      // the price stands by the button that spends it: "Redraw" in the page, "Try again" here
      const beside = body.querySelector('.cm-price');
      if (gate() === 'package')
        beside?.replaceChildren(el(`<small>${esc(packageReasonFirst(packageReason()))}</small>`));
      else beside?.replaceChildren(...priceLines());
      buttons.push(...deleteButtons(model), el(`<span class="cm-gap"></span>`));
      if (model.state === 'failed' && !model.parts) {
        if (model.error === 'UNCLEAR' || !model.photos)
          buttons.push(footButton(esc(t('Choose other photos')), () => tryOthers(model), 'primary'));
        else {
          lines.push(...priceLines());
          buttons.push(drawButton(t('Try again'), () => void work(() => models.again(model.id, ''))));
        }
      } else if (model.parts)
        buttons.push(
          footButton(
            esc(t('Place it')),
            () => {
              close();
              place.use(model);
            },
            'primary',
          ),
        );
      else buttons.push(footButton(esc(t('Close')), close));
    }
    const row = el(`<div class="cm-buttons"></div>`);
    row.append(...buttons);
    if (askedToDelete) lines.length = 0;
    if (askedToDelete && model?.parts)
      lines.push(el(`<small>${esc(t('What stands in your plans stays.'))}</small>`));
    foot.replaceChildren(...lines, ...saidLines(), row);
  }

  /** A model deleted is gone for good, so the button is pressed twice. */
  function deleteButtons(model: CustomModel): HTMLElement[] {
    if (!askedToDelete)
      return [
        footButton(
          `${icon('trash', 14)}<span>${esc(t('Delete'))}</span>`,
          () => {
            askedToDelete = true;
            drawFoot();
            foot.querySelector<HTMLElement>('.bad')?.focus();
          },
          'cm-delete',
        ),
      ];
    return [
      footButton(
        esc(t('Delete for good')),
        async () => {
          if (await work(() => models.remove(model.id))) close();
        },
        'soft bad',
      ),
      footButton(esc(t('Cancel')), () => {
        askedToDelete = false;
        drawFoot();
      }),
    ];
  }

  /** A model that was not drawn: other photos of it, its name kept. */
  function tryOthers(model: CustomModel): void {
    replaces = model.id;
    draft = {...emptyDraft(), entity: entityOfModel(model.id) ?? '', ...told.get(model.id), name: model.name};
    show(null);
  }

  // ---------- which of them is shown ----------

  /** What the page of a model depends on: it is drawn again only when this changes, so that typing is not lost. */
  const pageKey = (model: CustomModel): string =>
    [
      model.id,
      model.state,
      model.error,
      model.paused,
      model.photos,
      model.restoreToken,
      model.name,
      partsKey(model.parts),
      models.free(model.place),
      entityOfModel(model.id),
    ].join(' ');
  let shownKey = '';

  function show(next: string | null): void {
    shownId = next;
    shownKey = '';
    errorText = '';
    hintText = '';
    askedToDelete = false;
    changeNeedsPackage = false;
    update();
    body.scrollTop = 0;
  }

  /** The list has changed: a model that is ready takes the place of its waiting. */
  function update(): void {
    if (!shownId) return drawNew();
    const model = models.find(shownId);
    if (!model) return close(); // deleted on another device, or signed out
    if (gate() !== 'package') changeNeedsPackage = false;
    if (changeNeedsPackage) {
      title.textContent = model.name;
      shownKey = 'package';
      body.replaceChildren(packagePage(models, model.place, packageReason(), model));
      drawFoot();
      return;
    }
    const key = pageKey(model);
    if (key === shownKey) return;
    shownKey = key;
    drawModel(model);
  }
  const stopListening = models.onChange(update);

  // ---------- the window itself ----------

  find(dialog, 'header .ib').onclick = close;
  // Esc: the sign-in over the dialog first, then the dialog. Heard before everything, and never the browser's own closing:
  // that one would take the plot's window under it along.
  addEventListener(
    'keydown',
    event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (sheet) return; // its own listener closes it
      event.stopImmediatePropagation();
      const list = dialog.querySelector<HTMLElement>('.cm-signal-now[aria-expanded=true]');
      if (list) list.click();
      else close();
    },
    {capture: true, signal},
  );
  dialog.oncancel = event => {
    event.preventDefault();
    if (sheet) {
      sheet.close();
      sheet = null;
    } else close();
  };
  // the editor's keys do not work under it
  dialog.onkeydown = event => event.stopPropagation();
  const takesPhotos = (): boolean => !shownId && shownKey === 'form';
  dialog.addEventListener('paste', event => {
    const files = [...(event.clipboardData?.files || [])].filter(isPicture);
    if (!files.length || !takesPhotos()) return;
    event.preventDefault();
    void addPhotos(files);
  });
  dialog.addEventListener('dragover', event => event.preventDefault());
  dialog.addEventListener('drop', event => {
    event.preventDefault();
    if (takesPhotos()) void addPhotos(event.dataTransfer?.files || []);
  });
  document.body.append(dialog);
  dialog.showModal();
  show(id);
  void lookAtAccount();
  models.open();
}
