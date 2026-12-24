// What "Add custom model from photos" says once the free ones are had (custom-model-dialog.ts): the account's first model for the garden
// and its first for the rooms are free, the next ones and every change by words come from an AI build package. The page
// stands in the form's place, with the free model that was made here on top; short, it stands over the button.
import {t} from '../i18n/i18n.ts';
import {isBeingMade} from '../core/custom-models.ts';
import {offerPoints} from './ai-account.ts';
import {packageShareText} from './ai-estimate.ts';
import {customPicture} from './custom-models.ts';
import {icon} from './icons.ts';
import {el, esc, find} from './ui.ts';
import type {CustomModel, ModelSpot} from '../core/custom-models.ts';
import type {CustomModels} from './custom-models.ts';

/**
 * Why a package is asked for: 'next': this place's free model is had; 'day-full': today's free ones are all taken;
 * 'change': a model is redrawn by words; 'used-up': there was a package, and nothing is left of it.
 */
export type PackageReason = 'next' | 'day-full' | 'change' | 'used-up';

/** The free model made for a place; undefined: it was deleted, or the tries for it showed nothing. */
const freeModelOf = (models: CustomModels, place: ModelSpot): CustomModel | undefined =>
  models.list().find(model => model.free && model.place === place && (model.parts || isBeingMade(model)));

/** The reason a change waits for, in one line: the button beside it opens the page that says the rest. */
export const packageReasonFirst = (reason: PackageReason): string =>
  reason === 'used-up' ? t('The package is used up') : t('Changes come from a package');

/** Why a package is asked for, and what it changes, in two short lines. */
function reasonText(models: CustomModels, place: ModelSpot, reason: PackageReason): [string, string] {
  if (reason === 'used-up') return [packageReasonFirst(reason), t('Top up to make more models.')];
  if (reason === 'change')
    return [packageReasonFirst(reason), t('Your words stay here: buy a package, then press Redraw.')];
  if (reason === 'day-full')
    return [t('Today’s free models are all taken'), t('Come back tomorrow, or make it now with a package.')];
  let first = t('The free model is used');
  if (freeModelOf(models, place))
    first =
      place === 'garden'
        ? t('That was your free model for the garden')
        : t('That was your free model for the rooms');
  return [first, t('The next ones come from a package.')];
}

/** The reason over the button, where the form or the model itself fills the page. */
export function packageReasonLine(
  models: CustomModels,
  place: ModelSpot,
  reason: PackageReason,
): HTMLElement {
  const [first, second] = reasonText(models, place, reason);
  return el(`<span class="cm-why"><b>${esc(first)}</b><small>${esc(second)}</small></span>`);
}

/** The whole page. model: the one to be changed, for a change. */
export function packagePage(
  models: CustomModels,
  place: ModelSpot,
  reason: PackageReason,
  model?: CustomModel,
): HTMLElement {
  const [first, second] = reasonText(models, place, reason);
  const page = el(
    `<div class="cm-pay"><span class="cm-pay-pic"></span><b>${esc(first)}</b><p>${esc(second)}</p></div>`,
  );
  const picture = find(page, '.cm-pay-pic');
  const shown = model ?? (reason === 'next' ? freeModelOf(models, place) : undefined);
  if (shown?.parts) {
    picture.append(customPicture(models, shown.id));
    if (reason === 'next') picture.append(el(`<i class="cm-pay-made">${icon('check', 14)}</i>`));
  } else picture.append(el(`<span class="aib-card-ic">${icon('wallet', 22)}</span>`));

  const points: [string, string][] = [];
  const share = packageShareText(models.estimate());
  if (share) points.push(['gauge', share]);
  points.push(['house', t('The same package builds your whole home from a video, furniture and all.')]);
  points.push(['check', t('One payment, no subscription')]);
  const other: ModelSpot = place === 'garden' ? 'home' : 'garden';
  if (reason === 'next' && models.free(other) === 'available')
    points.push([
      'gift',
      other === 'home'
        ? t('Your free model for the rooms is still there: add it in Furniture.')
        : t('Your free model for the garden is still there: add it on the plot.'),
    ]);
  page.append(el(offerPoints(points)));
  return page;
}
