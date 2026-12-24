// The user's own models among a catalog's tiles, in the furniture catalog and in the plot's garden alike: first "Add custom
// model", then the models: one drawn is a tile like the others, with a pen to look at it closer, one being drawn says so and
// opens the same window. The tiles' own markup (.item, [data-choice]) is each catalog's.
import {t} from '../i18n/i18n.ts';
import {isBeingMade} from '../core/custom-models.ts';
import {MOST_PHOTOS, openCustomModel} from './custom-model-dialog.ts';
import {packageShareText} from './ai-estimate.ts';
import {icon} from './icons.ts';
import {el, esc, find, pictureTip} from './ui.ts';
import type {CustomModel} from '../core/custom-models.ts';
import type {CustomModels} from './custom-models.ts';
import type {ModelPlace} from './custom-model-dialog.ts';

/** The tooltip waits this long: the tile is the first one, and the mouse passes over it on its way to the others. */
const TIP_WAIT_MS = 250;

/** What the next model for this place costs, in a line; '' where nothing is paid for, or it is not known yet. */
function priceText(models: CustomModels, place: ModelPlace): string {
  const free = models.free(place.place);
  if (free === 'available')
    return place.place === 'garden'
      ? t('Your first model for the garden is free')
      : t('Your first model for the rooms is free');
  return packageShareText(models.estimate());
}

/** How a model comes: photos, a 3D model, the catalog; under it the same in words, and the price. */
function howItWorks(models: CustomModels, place: ModelPlace): HTMLElement {
  const steps: [string, string][] = [
    ['cameraPlus', t('Up to {0} photos', MOST_PHOTOS)],
    ['box', t('3D model')],
    [place.place === 'garden' ? 'trees' : 'sofa', t('Your catalog')],
  ];
  const pictures = steps
    .map(([name, label]) => `<span><i>${icon(name, 22)}</i><small>${esc(label)}</small></span>`)
    .join(icon('right', 14));
  const price = priceText(models, place);
  const sign = models.free(place.place) === 'available' ? 'gift' : 'gauge';
  const priceLine = price ? `<b>${icon(sign, 15)}<span>${esc(price)}</span></b>` : '';
  return el(
    `<div class="own-tip"><div>${pictures}</div><p>${esc(t('Photograph one thing from a few sides. We make a 3D model of it for your catalog.'))}</p>${priceLine}</div>`,
  );
}

/**
 * "Add custom model from photos": the catalog's first tile, no taller than the others, so it has its name alone: a tooltip
 * says how it works and what it costs, and a gift in the corner that this one is free. look: the classes its tiles have.
 */
export function addModelTile(models: CustomModels, place: ModelPlace, look: string = ''): HTMLButtonElement {
  const gift = models.free(place.place) === 'available' ? `<i class="own-gift">${icon('gift', 14)}</i>` : '';
  const tile = el<HTMLButtonElement>(
    `<button type="button" class="${look} own-add"><span class="own-ic">${icon('cameraPlus', 22)}</span><b>${esc(t('Add custom model from photos'))}</b>${gift}</button>`,
  );
  const words = (): string =>
    [
      t('Photograph one thing from a few sides. We make a 3D model of it for your catalog.'),
      priceText(models, place),
    ]
      .filter(Boolean)
      .join(' ');
  tile.setAttribute('aria-description', words());
  pictureTip(tile, () => howItWorks(models, place), {words, wait: TIP_WAIT_MS});
  tile.onclick = () => openCustomModel(models, place);
  return tile;
}

/** A model with nothing to place yet: being drawn, or not drawn. A click tells more. */
export function waitingTile(
  models: CustomModels,
  model: CustomModel,
  place: ModelPlace,
  look: string = '',
): HTMLButtonElement {
  const making = isBeingMade(model) && !model.paused;
  const sign = making ? `<i class="spin"></i>` : icon('info', 20);
  const says = model.paused ? t('Waits for a package') : making ? t('Being made…') : t('Not made');
  const tile = el<HTMLButtonElement>(
    `<button type="button" class="${look} own-wait${making ? '' : ' stuck'}" data-own="${esc(model.id)}"><span class="own-ic">${sign}</span><b>${esc(model.name)}</b><small>${esc(says)}</small></button>`,
  );
  tile.onclick = () => openCustomModel(models, place, model.id);
  return tile;
}

/** A model's tile with its pen: to look at it in 3D, rename, change or delete. */
export function withPen(
  models: CustomModels,
  model: CustomModel,
  place: ModelPlace,
  tile: HTMLElement,
): HTMLElement {
  const label = t('Look closer, change or delete');
  const holder = el(
    `<span class="own-tile"><button type="button" class="own-pen" title="${esc(label)}" aria-label="${esc(`${model.name}: ${label}`)}">${isBeingMade(model) ? `<i class="spin"></i>` : icon('pen', 12)}</button></span>`,
  );
  find(holder, 'button').onclick = () => openCustomModel(models, place, model.id);
  holder.prepend(tile);
  return holder;
}
