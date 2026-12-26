// The package that opens one's own view for every press (D-162): three are free, more come with a package of the AI build, whichever
// one the account ever had, so also once it is spent or its days are over. Whoever had one is let through with no window; else
// the window says so and has the sign-in or the package. Both open in a tab of their own, as for a custom model
// (custom-model-dialog.ts): the view being set up stays as it is.
//   Only setting views up is asked about, and only from the editor: the dashboard shows what is saved and never talks to our
// server (press-views.ts).
import {FREE_PRESS_VIEWS} from '../core/press-view.ts';
import {t} from '../i18n/i18n.ts';
import {
  ACCOUNT_CHANGED,
  HA_CHECKOUT_RETURN,
  SITE_CHECKOUT_RETURN,
  accountOffer,
  buyButtonInner,
  checkoutUrl,
  currentAccount,
  offerPoints,
  packagePriceHtml,
  packageTermsHtml,
  pathOf,
  refusalText,
  testTopUp,
} from './ai-account.ts';
import {openSignIn} from './ai-account-ui.ts';
import {icon} from './icons.ts';
import {el, esc, find} from './ui.ts';
import {noteVisit} from './visits.ts';
import type {Account, Offer} from './ai-account.ts';
import type {SignInSheet} from './ai-account-ui.ts';
import type {PressPackage} from './editor-types.ts';

// Where the price goes in a line, so that the regular one can stand struck through before it (packagePriceHtml).
const PRICE_SLOT = '\uE000';

/** Where the service answers: its address ('' on our site), and whether the editor is Home Assistant's panel. */
export interface PackagePlace {
  api: string;
  inHa: boolean;
}

/** What is known of the account; offer null: no accounts here (local work), nothing is charged. */
interface Known {
  offer: Offer | null;
  account: Account | null;
}

/** How often, and how long, the package bought in the checkout's tab is looked for. */
const PACKAGE_ASK_MS = 5000;
const PACKAGE_WAIT_MS = 30 * 60 * 1000;

async function ask(api: string): Promise<Known> {
  const offer = await accountOffer(api);
  return {offer, account: offer ? await currentAccount(api) : null};
}

const isOpened = ({offer, account}: Known): boolean => !offer || !!account?.balance.bought;

export function pressPackage(place: PackagePlace): PressPackage {
  /** The account has had a package: it is not asked again until the account changes. */
  let opened = false;
  addEventListener(ACCOUNT_CHANGED, () => {
    opened = false;
  });
  return {
    async has() {
      if (opened) return true;
      const known = await ask(place.api).catch(() => null);
      opened = known !== null && isOpened(known);
      return opened;
    },
    async open() {
      if (opened) return true;
      const known = await ask(place.api).catch((error: unknown) => refusalText(error));
      opened = typeof known !== 'string' && isOpened(known);
      if (!opened) opened = await packageWindow(place, known);
      return opened;
    },
  };
}

/** The window: resolves true once the account has a package, false when it is closed. first: the account, or why it is not known. */
function packageWindow({api, inHa}: PackagePlace, first: Known | string): Promise<boolean> {
  return new Promise(resolve => {
    const dialog = el<HTMLDialogElement>(
      `<dialog class="custom-model" aria-labelledby="press-package-title">
        <header>
          <b id="press-package-title" tabindex="-1" autofocus>${esc(t('View on a press'))}</b>
          <button type="button" class="ib" title="${esc(t('Close'))}" aria-label="${esc(t('Close'))}">${icon('x', 16)}</button>
        </header>
        <div class="cm-body"></div>
        <footer></footer>
      </dialog>`,
    );
    const foot = find(dialog, 'footer');
    const points: [string, string][] = [
      ['eye', t('Your own view for every room and device')],
      ['check', t('All pro features free for good, also after the package ends')],
      ['house', t('The same package builds your whole home from a video, furniture and all.')],
      ['wallet', t('One payment, no subscription')],
    ];
    find(dialog, '.cm-body').append(
      el(
        `<div class="cm-pay"><b>${esc(t('All {0} free views are in use', FREE_PRESS_VIEWS))}</b><p></p>${offerPoints(points)}</div>`,
      ),
    );

    let known = typeof first === 'string' ? null : first;
    let errorText = typeof first === 'string' ? first : '';
    let hintText = '';
    let busy = false;
    let sheet: SignInSheet | null = null;
    let packageTimer: ReturnType<typeof setTimeout> | undefined;
    const closed = new AbortController();
    const {signal} = closed;

    function finish(bought: boolean): void {
      if (signal.aborted) return;
      closed.abort();
      clearTimeout(packageTimer);
      sheet?.close();
      dialog.close();
      dialog.remove();
      resolve(bought);
    }

    /** The account as it is now: with a package the window has done its work. */
    function learned(now: Known): void {
      if (signal.aborted) return;
      known = now;
      if (isOpened(now)) finish(true);
      else drawFoot();
    }

    async function work(call: () => Promise<void>): Promise<boolean> {
      if (busy) return false;
      busy = true;
      errorText = '';
      drawFoot();
      try {
        await call();
        return true;
      } catch (error) {
        errorText = refusalText(error);
        return false;
      } finally {
        busy = false;
        if (!signal.aborted) drawFoot();
      }
    }

    const look = (): Promise<boolean> => work(async () => learned(await ask(api)));

    function signIn(offer: Offer): void {
      if (sheet) return;
      sheet = openSignIn(dialog, {
        api,
        // a provider's sign-in needs the service's address for its tab: without one the code by email is left
        offer: offer.site ? offer : {...offer, signIn: ['email']},
        reason: 'press',
        linkSite: offer.site,
        fromSite: !inHa,
        returnPath: () => pathOf(location.href),
        onSignedIn: account => {
          sheet = null;
          dispatchEvent(new Event(ACCOUNT_CHANGED));
          learned({offer, account});
        },
        onClose: () => {
          sheet = null;
        },
      });
    }

    async function buy(offer: Offer): Promise<void> {
      if (busy) return;
      hintText = '';
      noteVisit('checkout');
      if (offer.payments !== 'dodo') {
        await work(async () => {
          const account = await testTopUp(api);
          dispatchEvent(new Event(ACCOUNT_CHANGED));
          learned({offer, account});
        });
        return;
      }
      // a tab of its own, opened straight from the click (a browser opens one only then), its address once known
      const tab = window.open('', '_blank');
      if (tab) tab.opener = null;
      const paying = await work(async () => {
        const url = await checkoutUrl(api, inHa ? HA_CHECKOUT_RETURN : SITE_CHECKOUT_RETURN);
        if (tab) tab.location.href = url;
        else window.open(url, '_blank', 'noopener');
        hintText = t('Pay in the new tab. The package shows here once it is paid.');
      });
      if (paying) waitForPackage(offer);
      else tab?.close();
    }

    /** The package bought in the checkout's tab shows here once the payment is counted. */
    function waitForPackage(offer: Offer): void {
      const until = Date.now() + PACKAGE_WAIT_MS;
      const lookForIt = async (): Promise<void> => {
        clearTimeout(packageTimer);
        const account = await currentAccount(api).catch(() => null);
        if (signal.aborted) return;
        if (account?.balance.bought) {
          dispatchEvent(new Event(ACCOUNT_CHANGED));
          learned({offer, account});
          return;
        }
        clearTimeout(packageTimer);
        if (Date.now() < until) packageTimer = setTimeout(() => void lookForIt(), PACKAGE_ASK_MS);
      };
      // back from the checkout's tab: looked for at once, not at the next round
      const onReturn = (): void => {
        if (!document.hidden) void lookForIt();
      };
      document.addEventListener('visibilitychange', onReturn, {signal});
      packageTimer = setTimeout(() => void lookForIt(), PACKAGE_ASK_MS);
    }

    function drawFoot(): void {
      const offer = known?.offer ?? null;
      const price = packagePriceHtml(offer);
      find(dialog, '.cm-pay p').innerHTML = price
        ? esc(t('More come with a package, {0}.', PRICE_SLOT)).replace(PRICE_SLOT, price)
        : esc(t('More come with a package.'));
      const signedIn = !!known?.account;
      const waiting = busy ? '<i class="spin"></i>' : '';
      let label = esc(t('Try again'));
      let press = (): void => void look();
      if (offer && !signedIn) {
        label = esc(t('Sign in'));
        press = () => signIn(offer);
      } else if (offer) {
        label = buyButtonInner(offer);
        press = () => void buy(offer);
      }
      const row = el(
        `<div class="cm-buttons"><button type="button" class="primary"${busy ? ' disabled' : ''}>${waiting}${label}</button></div>`,
      );
      find(row, 'button').onclick = press;
      const lines = [
        errorText ? `<small class="cm-error" role="alert">${esc(errorText)}</small>` : '',
        hintText ? `<small role="status">${esc(hintText)}</small>` : '',
        offer && signedIn ? packageTermsHtml(offer) : '',
      ].filter(Boolean);
      foot.replaceChildren(...lines.map(line => el(line)), row);
    }

    find(dialog, 'header button').onclick = () => finish(false);
    dialog.addEventListener('cancel', e => {
      e.preventDefault();
      // Escape closes the sign-in over the window first
      if (!sheet) finish(false);
    });
    // Preview's own keys (Esc: back) are not for this window
    dialog.addEventListener('keydown', e => e.stopPropagation());
    drawFoot();
    document.body.append(dialog);
    dialog.showModal();
  });
}
