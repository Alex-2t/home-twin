// The AI build's account on screen (D-088): the sign-in, the account in the pages' headers (who is signed in, the balance,
// buying more, signing out), and the card of a build that waits for money or for the payments service. The calls to the
// service are in ai-account.ts.
//   The sign-in is a sheet over the AI build's page, or a card in it (the upload page asks for it first, D-133): Google and
//   GitHub where the service offers them, else (and besides) a 6-digit code by email. A provider's sign-in leaves the page
//   and comes back to the same address; the code keeps the page. In Home Assistant's panel the page never leaves: a provider's
//   sign-in runs in a tab of its own and the panel waits for it (D-133, askSignInLink).
import {t, N} from '../i18n/i18n.ts';
import {el, esc, find} from './ui.ts';
import {holdFocus} from './keyboard.ts';
import {icon} from './icons.ts';
import {
  balanceDetail,
  balanceMeter,
  buyButtonInner,
  emptyBalanceText,
  packageTermsHtml,
  askSignInLink,
  linkSignInUrl,
  newLinkToken,
  providerSignInUrl,
  refusalText,
  sendSignInCode,
  verifySignInCode,
} from './ai-account.ts';
import {closeOnAddressChange} from './route.ts';
import type {Account, Offer, Provider} from './ai-account.ts';

/**
 * Why the sign-in is asked for now: its title says so. 'plan': a new home's plan, read free once an account (D-144);
 * 'model': a model of the user's own (custom-model-dialog.ts); 'press': a view of one's own for a press (press-package.ts).
 */
export type SignInReason = 'plan' | 'build' | 'see' | 'account' | 'model' | 'press';

/** What openSignIn is given. */
export interface SignInOptions {
  api: string;
  offer: Offer;
  reason: SignInReason;
  /** A line to show at once: a provider's sign-in that did not go through. */
  notice?: string | null;
  /** Where a provider's sign-in comes back to: a path on this site. */
  returnPath: () => string;
  /** Before the browser leaves for a provider: what would be lost is kept (the files chosen for a build). */
  beforeLeave?: () => Promise<void>;
  onSignedIn: (account: Account) => void;
  onClose?: () => void;
  /**
   * Home Assistant's panel (D-133): a provider's sign-in opens a tab on the service's site (this address) and the panel waits
   * for it; the account's session goes to the integration. null: the page itself goes to the provider.
   */
  linkSite?: string | null;
  /** The sign-in's tab was opened from our site, so it says to go back to this tab, not to Home Assistant (with linkSite). */
  fromSite?: boolean;
  /** A card in the page instead of a sheet over it: no veil, nothing to close (the upload page before anything else). */
  inline?: boolean;
}

/** An open sign-in sheet. */
export interface SignInSheet {
  close(): void;
}

/** What the account part of a header shows: nothing where there are no accounts, else signed out or the account. */
export interface AccountView {
  /** null: no accounts here (local work) or not known yet. */
  offer: Offer | null;
  account: Account | null;
  /** The pins this account sent the developer (D-129): how many, and whether one moved on since the list was last opened. */
  reports?: ReportsSeen | null;
}

/** The account's pins sent to the developer, as its menu tells them. */
export interface ReportsSeen {
  count: number;
  news: boolean;
}

/** What the account part of a header does. */
export interface AccountBarOptions {
  /** The balance's bar beside the account (the progress page); the upload page has it beside its button. */
  meter: boolean;
  onSignIn: () => void;
  onBuy: () => void;
  onSignOut: () => void;
  /** Opens the account's pins sent to the developer; the menu offers them once there is one. */
  onReports?: () => void;
}

/** The account part of a header: an element to place, drawn again on each change. */
export interface AccountBar {
  element: HTMLElement;
  update(view: AccountView): void;
}

/** A code is this many digits. */
const CODE_DIGITS = 6;
/** How often the panel asks whether the tab's sign-in is through, and how long it waits for it (the service's link lives 15 min). */
const LINK_ASK_MS = 2000;
const LINK_WAIT_MS = 15 * 60 * 1000;

const TITLES: Record<SignInReason, string> = {
  plan: N('Sign in to read your plan free'),
  build: N('Sign in to build'),
  see: N('Sign in to see this build'),
  account: N('Sign in'),
  model: N('Sign in to add your model'),
  press: N('Sign in to add more views'),
};

/** The line under the title: why an account; for the free plan, that it is one per account and asks for no card. */
const LEADS: Record<SignInReason, string> = {
  plan: N('One free plan per account. No card needed.'),
  build: N('Your builds stay with your account, on any device.'),
  see: N('Your builds stay with your account, on any device.'),
  account: N('Your builds stay with your account, on any device.'),
  model: N('Your first model is free. No card needed.'),
  press: N('Had a package before? Your views are open.'),
};

const PROVIDER_NAMES: Record<Provider, string> = {google: 'Google', github: 'GitHub'};

// Google's own mark, in its colours, as its sign-in buttons are to show it.
const GOOGLE_MARK = `<svg class="ic" width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
</svg>`;

const providerMark = (provider: Provider): string =>
  provider === 'google' ? GOOGLE_MARK : icon('github', 16);

const isProviderWay = (way: string): way is Provider => way === 'google' || way === 'github';

/** The first letter of the account's email, for its round badge. */
const initialOf = (email: string): string => (email.trim()[0] || '?').toUpperCase();

/** The element an event is on: clicks and keys on the page land on elements. */
const targetOf = (e: Event): Element => e.target as Element;

/** The sign-in sheet over host (the AI build's page). */
export function openSignIn(host: HTMLElement, options: SignInOptions): SignInSheet {
  const {api, offer, reason, notice = null, returnPath, beforeLeave, onSignedIn, onClose} = options;
  const {linkSite = null, fromSite = false, inline = false} = options;
  const providers = offer.signIn.filter(isProviderWay);
  const providerButtons = providers
    .map(
      provider =>
        `<button type="button" class="aib-sign-way" data-provider="${provider}">${providerMark(provider)}<span>${esc(t('Continue with {0}', PROVIDER_NAMES[provider]))}</span></button>`,
    )
    .join('');
  const orLine = providers.length ? `<div class="aib-sign-or"><span>${esc(t('or'))}</span></div>` : '';
  const closeButton = inline
    ? ''
    : `<button type="button" class="ib" data-act="close" title="${esc(t('Close'))}">${icon('x', 16)}</button>`;
  const dialog = inline ? '' : 'role="dialog" aria-modal="true" aria-labelledby="aib-sign-title"';
  const sheet = el(`
    <section class="aib-sign${inline ? ' aib-sign-inline' : ''}" ${dialog}>
      <header>
        <b id="aib-sign-title">${esc(t(TITLES[reason]))}</b>
        ${closeButton}
      </header>
      <p class="aib-sign-lead">${esc(t(LEADS[reason]))}</p>
      ${providerButtons}
      ${orLine}
      <form class="aib-sign-row" data-step="email" novalidate>
        <input type="email" name="email" autocomplete="email" inputmode="email" placeholder="${esc(t('Your email'))}" aria-label="${esc(t('Your email'))}">
        <button class="primary" type="submit">${esc(t('Send code'))}</button>
      </form>
      <form class="aib-sign-row" data-step="code" novalidate hidden>
        <input type="text" name="code" autocomplete="one-time-code" inputmode="numeric" maxlength="${CODE_DIGITS}" placeholder="${'0'.repeat(CODE_DIGITS)}" aria-label="${esc(t('Code from the email'))}">
        <button class="primary" type="submit">${esc(t('Sign in'))}</button>
      </form>
      <div class="aib-sign-wait" role="status" hidden>
        <i class="spin"></i><span>${esc(t('Sign in in the new tab. This page waits for you.'))}</span>
      </div>
      <small class="aib-sign-note"></small>
      <p class="aib-sign-links" data-for="code" hidden>
        <button type="button" class="aib-link" data-act="again">${esc(t('Send again'))}</button>
        <button type="button" class="aib-link" data-act="change">${esc(t('Change email'))}</button>
      </p>
      <p class="aib-sign-links" data-for="tab" hidden>
        <a class="aib-link" data-act="reopen" target="_blank" rel="noopener">${esc(t('Open it again'))}</a>
        <button type="button" class="aib-link" data-act="change">${esc(t('Another way'))}</button>
      </p>
      <small class="aib-sign-err" role="alert" hidden></small>
    </section>`);
  const veil = inline ? sheet : el(`<div class="aib-veil"></div>`);
  if (!inline) veil.append(sheet);
  host.append(veil);
  // the page under the sheet sleeps for the keyboard while it is open (keyboard.ts); its own Escape closes it (onKey)
  const held = inline ? null : holdFocus(veil);
  const emailForm = find<HTMLFormElement>(veil, '[data-step=email]');
  const codeForm = find<HTMLFormElement>(veil, '[data-step=code]');
  const emailInput = find<HTMLInputElement>(emailForm, 'input');
  const codeInput = find<HTMLInputElement>(codeForm, 'input');
  const note = find(veil, '.aib-sign-note');
  const codeLinks = find(veil, '.aib-sign-links[data-for=code]');
  const tabLinks = find(veil, '.aib-sign-links[data-for=tab]');
  const reopen = find<HTMLAnchorElement>(tabLinks, 'a');
  const waitLine = find(veil, '.aib-sign-wait');
  const errorLine = find(veil, '.aib-sign-err');
  let email = '';
  let busy = false;
  let closed = false;
  // Back / Forward: the page under the window changes, it is cancelled (a card in a page goes with its page)
  const stopListening = inline ? (): void => {} : closeOnAddressChange(() => cancel());
  // The tab's sign-in the panel waits for (linkSite): its link, asked until it is through; null while it waits for none.
  let waiting: {link: string; secret: string; until: number} | null = null;
  let askTimer: ReturnType<typeof setTimeout> | number = 0;

  function showError(text: string | null): void {
    errorLine.hidden = !text;
    errorLine.textContent = text || '';
  }

  // The button of a form while its call is on the way: a spinner and a word, then back as it was.
  function setBusy(button: HTMLButtonElement, word: string | null): void {
    busy = !!word;
    if (word) {
      button.dataset.label = button.innerHTML;
      button.innerHTML = `<i class="spin"></i>${esc(word)}`;
    } else if (button.dataset.label) button.innerHTML = button.dataset.label;
    button.disabled = !!word;
  }

  // The providers are offered beside the email; once a code is on its way, only the code is asked for.
  function showProviders(on: boolean): void {
    for (const node of veil.querySelectorAll<HTMLElement>('.aib-sign-way, .aib-sign-or')) node.hidden = !on;
  }

  function showEmailStep(): void {
    stopWaiting();
    showProviders(true);
    emailForm.hidden = false;
    codeForm.hidden = true;
    codeLinks.hidden = true;
    tabLinks.hidden = true;
    waitLine.hidden = true;
    note.hidden = false;
    note.textContent = t('No password: we email you a code.');
    // a card in the page does not take the keyboard by itself: the owner may be reading the page
    if (!inline) emailInput.focus();
  }

  function showCodeStep(): void {
    showProviders(false);
    emailForm.hidden = true;
    codeForm.hidden = false;
    codeLinks.hidden = false;
    codeInput.value = '';
    note.textContent = t('Sent to {0}. Not there? Check spam.', email);
    codeInput.focus();
  }

  async function sendCode(button: HTMLButtonElement): Promise<void> {
    const given = emailInput.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(given)) {
      showError(t('Check the email address'));
      emailInput.focus();
      return;
    }
    email = given;
    showError(null);
    setBusy(button, t('Sending…'));
    try {
      await sendSignInCode(api, email);
      setBusy(button, null);
      showCodeStep();
    } catch (error) {
      setBusy(button, null);
      showError(refusalText(error));
    }
  }

  async function checkCode(): Promise<void> {
    const code = codeInput.value.replace(/\D/g, '');
    if (code.length !== CODE_DIGITS || busy) return;
    const button = find<HTMLButtonElement>(codeForm, 'button');
    showError(null);
    setBusy(button, t('Signing in…'));
    try {
      const account = await verifySignInCode(api, email, code);
      close();
      onSignedIn(account);
    } catch (error) {
      setBusy(button, null);
      showError(refusalText(error));
      codeInput.select();
    }
  }

  // ---------- a provider's sign-in in a tab of its own (Home Assistant's panel, D-133) ----------

  // The tab opens straight from the click (a browser opens one only then), cut off from this page; the panel then waits.
  function signInInTab(provider: Provider, site: string): void {
    const link = newLinkToken();
    const secret = newLinkToken();
    const url = linkSignInUrl(site, provider, link, fromSite);
    const tab = window.open('', '_blank');
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    }
    waiting = {link, secret, until: Date.now() + LINK_WAIT_MS};
    showError(null);
    showProviders(false);
    emailForm.hidden = true;
    codeForm.hidden = true;
    codeLinks.hidden = true;
    note.hidden = true;
    waitLine.hidden = false;
    tabLinks.hidden = false;
    // a blocked tab, or one closed by mistake: the same sign-in opens again from here
    reopen.href = url;
    askLinkSoon(0);
  }

  function askLinkSoon(delay: number): void {
    clearTimeout(askTimer);
    askTimer = setTimeout(askLink, delay);
  }

  async function askLink(): Promise<void> {
    const asked = waiting;
    if (!asked || closed) return;
    if (Date.now() > asked.until) {
      showEmailStep();
      showError(t('The sign-in took too long. Try again.'));
      return;
    }
    let answer;
    try {
      answer = await askSignInLink(api, asked.link, asked.secret);
    } catch {
      // the service or Home Assistant did not answer this time: asked again
      if (waiting === asked) askLinkSoon(LINK_ASK_MS);
      return;
    }
    if (waiting !== asked || closed) return;
    if (answer.state === 'waiting') return askLinkSoon(LINK_ASK_MS);
    if (answer.state === 'signed-in') {
      close();
      onSignedIn(answer.account);
      return;
    }
    showEmailStep();
    if (answer.why === 'failed') showError(t('Could not sign in. Try again or use your email.'));
    if (answer.why === 'gone') showError(t('The sign-in took too long. Try again.'));
  }

  function stopWaiting(): void {
    waiting = null;
    clearTimeout(askTimer);
  }

  // Back from the tab: asked at once, not at the next turn.
  function onVisible(): void {
    if (waiting && document.visibilityState === 'visible') askLinkSoon(0);
  }

  async function goToProvider(button: HTMLButtonElement, provider: Provider): Promise<void> {
    if (busy) return;
    if (linkSite) return signInInTab(provider, linkSite);
    setBusy(button, t('Opening…'));
    // What would be lost when the page leaves is kept first; a failure there only loses the files, not the sign-in.
    try {
      await beforeLeave?.();
    } catch {}
    location.assign(providerSignInUrl(api, provider, returnPath()));
  }

  function close(): void {
    if (closed) return;
    closed = true;
    stopListening();
    stopWaiting();
    removeEventListener('keydown', onKey, true);
    document.removeEventListener('visibilitychange', onVisible);
    held?.release();
    veil.remove();
  }

  function cancel(): void {
    close();
    onClose?.();
  }

  // Esc closes the sheet; the keys typed into it stay out of the pages under it. A card in the page has nothing to close.
  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && !inline) {
      e.stopPropagation();
      cancel();
    }
  }

  emailForm.onsubmit = e => {
    e.preventDefault();
    if (!busy) sendCode(find<HTMLButtonElement>(emailForm, 'button'));
  };
  codeForm.onsubmit = e => {
    e.preventDefault();
    checkCode();
  };
  // The code is checked as soon as it is whole: no button to find on a phone.
  codeInput.oninput = () => {
    const digits = codeInput.value.replace(/\D/g, '').slice(0, CODE_DIGITS);
    if (digits !== codeInput.value) codeInput.value = digits;
    if (digits.length === CODE_DIGITS) checkCode();
  };
  veil.addEventListener('click', e => {
    const target = targetOf(e);
    if (target === veil && !inline) return cancel();
    const action = target.closest<HTMLElement>('[data-act]')?.dataset.act;
    const providerButton = target.closest<HTMLButtonElement>('[data-provider]');
    if (action === 'close') cancel();
    else if (action === 'change') showEmailStep();
    else if (action === 'again') sendCode(find<HTMLButtonElement>(emailForm, 'button'));
    else if (providerButton) goToProvider(providerButton, providerButton.dataset.provider as Provider);
  });
  addEventListener('keydown', onKey, true);
  document.addEventListener('visibilitychange', onVisible);
  showEmailStep();
  showError(notice);
  return {close};
}

/**
 * The balance beside the account: the meter, or in words when nothing is left — a full red bar says little, and a new
 * account has used nothing ("0% left" in red greeted every new account on the AI build's pages, staging 2026-11-14).
 */
export function walletHtml(balance: Account['balance']): string {
  if (!balance.empty) return balanceMeter(balance);
  return `<span class="aib-wallet">${icon('wallet', 14)}<span>${esc(emptyBalanceText(balance))}</span></span>`;
}

/** The account in a header: "Sign in" while signed out; signed in, its badge (and the balance's bar) with a menu. */
export function accountBar(options: AccountBarOptions): AccountBar {
  const {meter, onSignIn, onBuy, onSignOut, onReports} = options;
  const element = el(`<span class="aib-account"></span>`);
  let view: AccountView = {offer: null, account: null};
  let menu: HTMLElement | null = null;

  function closeMenu(): void {
    menu?.remove();
    menu = null;
    removeEventListener('pointerdown', onOutside, true);
    removeEventListener('keydown', onEscape, true);
  }

  function onOutside(e: PointerEvent): void {
    if (!element.contains(targetOf(e))) closeMenu();
  }

  function onEscape(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    closeMenu();
  }

  function openMenu(account: Account): void {
    const balance = account.balance.empty ? walletHtml(account.balance) : balanceDetail(account.balance);
    const buyInner = buyButtonInner(view.offer, {topUp: account.balance.bought});
    menu = el(`<div class="aib-account-menu menu glass" role="menu">
      <div class="aib-account-who"><span class="aib-avatar">${esc(initialOf(account.email))}</span><b>${esc(account.email)}</b></div>
      <hr>
      <div class="aib-account-balance">${balance}</div>
      <button data-act="buy">${icon('wallet', 16)}<span>${buyInner}</span></button>
      <div class="aib-account-terms">${packageTermsHtml(view.offer)}</div>
      ${reportsItem()}
      <hr>
      <button data-act="sign-out">${icon('logOut', 16)}<span>${esc(t('Sign out'))}</span></button>
    </div>`);
    element.append(menu);
    addEventListener('pointerdown', onOutside, true);
    addEventListener('keydown', onEscape, true);
  }

  /** The menu's line to the pins sent to the developer, with their count and a dot when one moved on; '' with none. */
  function reportsItem(): string {
    const reports = view.reports;
    if (!onReports || !reports?.count) return '';
    const dot = reports.news ? '<i class="aib-news-dot"></i>' : '';
    return `<hr><button data-act="reports">${icon('pin', 16)}<span>${esc(t('Pins sent to the developer'))}</span><em class="aib-menu-count">${reports.count}</em>${dot}</button>`;
  }

  function draw(): void {
    closeMenu();
    const {offer, account} = view;
    if (!offer) {
      element.innerHTML = '';
      return;
    }
    if (!account) {
      element.innerHTML = `<button class="soft aib-sign-in" data-act="sign-in">${icon('user', 15)}<span>${esc(t('Sign in'))}</span></button>`;
      return;
    }
    const bar = meter ? walletHtml(account.balance) : '';
    const news = view.reports?.news && onReports ? ' news' : '';
    element.innerHTML = `${bar}<button class="aib-avatar${news}" data-act="account" title="${esc(account.email)}" aria-haspopup="menu">${esc(initialOf(account.email))}</button>`;
  }

  element.addEventListener('click', e => {
    const action = targetOf(e).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (action === 'sign-in') onSignIn();
    else if (action === 'account' && menu) closeMenu();
    else if (action === 'account' && view.account) openMenu(view.account);
    else if (action === 'buy') {
      closeMenu();
      onBuy();
    } else if (action === 'sign-out') {
      closeMenu();
      onSignOut();
    } else if (action === 'reports') {
      closeMenu();
      onReports?.();
    }
  });

  return {
    element,
    update(next: AccountView): void {
      view = next;
      draw();
    },
  };
}

/** What the card of a waiting build says and offers. */
export interface PausedCardOptions {
  offer: Offer | null;
  /** Why the last top-up did not go through, in words; said instead of the usual line. */
  line?: string | null;
}

/**
 * The card of a build that waits (BuildStatus.paused): the balance is used up — a top-up lets it go on from where it
 * stopped; the payments service does not answer, or our own AI credit is out — it goes on by itself. {key: '', html: ''} when it does not wait.
 * The key changes only when the card does (it is drawn again only then).
 */
export function pausedCard(
  paused: 'balance' | 'payments' | 'service' | null | undefined,
  {offer, line = null}: PausedCardOptions,
): {key: string; html: string} {
  if (paused === 'service') {
    return {
      key: 'paused:service',
      html: `<div class="aib-card">
        <span class="aib-card-ic">${icon('clock', 20)}</span>
        <span class="aib-card-text"><b>${esc(t('Sorry, something went wrong on our side'))}</b><small>${esc(t('We are fixing it. The build goes on by itself, nothing is lost.'))}</small></span></div>`,
    };
  }
  if (paused === 'payments') {
    return {
      key: 'paused:payments',
      html: `<div class="aib-card">
        <span class="aib-card-ic">${icon('clock', 20)}</span>
        <span class="aib-card-text"><b>${esc(t('Payments are not answering'))}</b><small>${esc(t('The build waits and goes on by itself. Nothing is lost.'))}</small></span></div>`,
    };
  }
  if (paused !== 'balance') return {key: '', html: ''};
  const why = line || t('The build waits. Top up and it goes on from where it stopped.');
  const buttonInner = buyButtonInner(offer, {topUp: true});
  return {
    key: `paused:balance:${why}:${buttonInner}`,
    html: `<div class="aib-card asking">
      <span class="aib-card-ic">${icon('wallet', 20)}</span>
      <span class="aib-card-text"><b>${esc(t('The package is used up'))}</b><small>${esc(why)}</small></span>
      <button class="primary" data-act="top-up">${buttonInner}</button>${packageTermsHtml(offer)}</div>`,
  };
}
