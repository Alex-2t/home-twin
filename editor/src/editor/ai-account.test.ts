// The AI build's account (ai-account.ts, ai-account-ui.ts): the service's answers checked, the calls it gets, what the
// address brings back, the balance in percent (never money), and the card of a build that waits.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  AccountError,
  accountFrom,
  accountOffer,
  askSignInLink,
  balanceDetail,
  balanceFrom,
  balanceMeter,
  balancePercents,
  buyButtonInner,
  buyLabel,
  checkoutUrl,
  claimPayment,
  currentAccount,
  emptyBalanceText,
  emptyStartText,
  expiryDateText,
  isSignedOut,
  HA_CHECKOUT_RETURN,
  SITE_CHECKOUT_RETURN,
  linkSignInUrl,
  tabOpenedFrom,
  morePackagesShort,
  morePackagesText,
  newLinkToken,
  packageTermsHtml,
  offerFrom,
  pathOf,
  paymentClaimText,
  priceText,
  providerSignInUrl,
  readReturn,
  refusalText,
  sendSignInCode,
  untilText,
  verifySignInCode,
} from './ai-account.ts';
import type {Offer} from './ai-account.ts';
import {pausedCard} from './ai-account-ui.ts';

const PAID: Offer = {
  payments: 'dodo',
  mode: 'test',
  price: {amount: 20, currency: 'USD'},
  signIn: ['email', 'google'],
  site: null,
};
const FREE: Offer = {payments: 'free', mode: null, price: null, signIn: ['email'], site: null};

/** A request the fake service got: its address, method, headers and body. */
interface SeenRequest {
  url: string;
  method: string;
  contentType: string | null;
  body: unknown;
}

/** fetch answering with status and data for the test's run; the requests it got are listed in seen. */
async function withService(
  status: number,
  data: unknown,
  run: (seen: SeenRequest[]) => Promise<void>,
): Promise<void> {
  const realFetch = globalThis.fetch;
  const seen: SeenRequest[] = [];
  globalThis.fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers);
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    seen.push({
      url: String(input),
      method: init.method || 'GET',
      contentType: headers.get('content-type'),
      body,
    });
    return new Response(JSON.stringify(data), {status, headers: {'content-type': 'application/json'}});
  };
  try {
    await run(seen);
  } finally {
    globalThis.fetch = realFetch;
  }
}

test('a little used is at least 1 %; not used up is at most 99 % (a service before D-108: one package)', () => {
  assert.deepEqual(balancePercents(balanceFrom({used: 0, left: 1, empty: false, bought: true})), {
    used: 0,
    left: 100,
  });
  assert.deepEqual(balancePercents(balanceFrom({used: 0.001, left: 0.999, empty: false, bought: true})), {
    used: 1,
    left: 99,
  });
  assert.deepEqual(balancePercents(balanceFrom({used: 0.36, left: 0.64, empty: false, bought: true})), {
    used: 36,
    left: 64,
  });
  assert.deepEqual(balancePercents(balanceFrom({used: 0.998, left: 0.002, empty: false, bought: true})), {
    used: 99,
    left: 1,
  });
  assert.deepEqual(balancePercents(balanceFrom({used: 1, left: 0, empty: true, bought: true})), {
    used: 100,
    left: 0,
  });
});

test('the meter fills with what is used and says what is left; nothing without an account', () => {
  const html = balanceMeter(balanceFrom({used: 0.36, left: 0.64, empty: false, bought: true}));
  assert.match(html, /width:36%/);
  assert.match(html, /64% left/);
  assert.match(html, /Package: 36% used, 64% left/);
  assert.doesNotMatch(html, /\$/);
  assert.match(balanceMeter(balanceFrom({used: 1, left: 0, empty: true, bought: true})), /aib-wallet empty/);
  assert.equal(balanceMeter(null), '');
});

test('a price reads in the language: whole amounts without cents; the button says what it gets', () => {
  assert.equal(priceText({amount: 20, currency: 'USD'}), '$20');
  assert.equal(priceText({amount: 19.5, currency: 'USD'}), '$19.50');
  assert.equal(priceText(null), '');
  assert.equal(buyLabel(PAID), 'Buy a package · $20');
  assert.equal(buyLabel(PAID, {topUp: true}), 'Top up · $20');
  assert.equal(buyLabel(FREE), 'Top up');
  assert.equal(buyLabel(null), 'Top up');
});

test('the offer is checked: email is always a way in, unknown ways and modes are dropped', () => {
  const offer = offerFrom({
    payments: 'dodo',
    mode: 'test',
    price: {amount: 20, currency: 'USD'},
    signIn: ['google', 'facebook', 'github'],
  });
  assert.deepEqual(offer, {...PAID, signIn: ['email', 'google', 'github']});
  assert.deepEqual(offerFrom({payments: 'free', mode: 'sandbox', price: 'free'}), FREE);
  // the service's public address, where a tab opens from Home Assistant; anything else is not one
  assert.equal(offerFrom({payments: 'free', site: 'https://twin.example/'}).site, 'https://twin.example');
  assert.equal(offerFrom({payments: 'free', site: 'javascript:alert(1)'}).site, null);
  assert.throws(() => offerFrom({payments: 'paypal'}), AccountError);
  assert.throws(() => offerFrom(null), AccountError);
});

test('the account is checked: shares stay between 0 and 1, a missing balance is nothing bought', () => {
  const account = accountFrom({
    email: 'someone@example.com',
    providers: ['github', 'myspace'],
    balance: {used: 1.2, left: -0.2, empty: true, bought: true},
  });
  assert.deepEqual(account, {
    email: 'someone@example.com',
    providers: ['github'],
    balance: {
      used: 1,
      left: 0,
      empty: true,
      bought: true,
      packages: 1,
      packagesLeft: 0,
      current: {used: 1, left: 0},
      expiresAt: null,
      expired: false,
    },
    // a service from before the free reading of a plan says nothing of it: none is offered
    freePlan: 'used',
    freeBuild: null,
  });
  // the build the free reading started, once it had its one: the upload page opens it again
  assert.equal(
    accountFrom({email: 'a@example.com', freePlan: {state: 'used', build: 'home-1'}}).freeBuild,
    'home-1',
  );
  assert.equal(
    accountFrom({email: 'a@example.com', freePlan: {state: 'available', build: null}}).freePlan,
    'available',
  );
  assert.equal(
    accountFrom({email: 'a@example.com', freePlan: {state: 'day-full', build: null}}).freePlan,
    'day-full',
  );
  assert.equal(accountFrom({email: 'a@example.com', freePlan: {state: 'odd'}}).freePlan, 'used');
  assert.deepEqual(accountFrom({email: 'a@example.com'}).balance, {
    used: 1,
    left: 0,
    empty: true,
    bought: false,
    packages: 0,
    packagesLeft: 0,
    current: {used: 1, left: 0},
    expiresAt: null,
    expired: false,
  });
  // A service that does not say whether anything was bought: an empty balance reads as used up.
  assert.equal(balanceFrom({used: 1, left: 0, empty: true}).bought, true);
  assert.throws(() => accountFrom({balance: {}}), AccountError);
});

test('an empty balance says whether a first package is needed or nothing is left', () => {
  const fresh = balanceFrom({used: 1, left: 0, empty: true, bought: false});
  const usedUp = balanceFrom({used: 1, left: 0, empty: true, bought: true});
  assert.equal(emptyBalanceText(fresh), 'No package yet');
  assert.equal(emptyBalanceText(usedUp), 'Nothing left on your account');
  assert.equal(emptyStartText(fresh), 'Buy your first package to build');
  assert.equal(emptyStartText(usedUp), 'Nothing left on your account');
  assert.equal(emptyStartText(null), 'Nothing left on your account');
});

test('during the launch the regular price stands struck through before the price, and the small print says it', () => {
  const launch: Offer = {...PAID, mode: 'live', price: {amount: 20, currency: 'USD', regular: 30}};
  assert.equal(buyButtonInner(launch), 'Buy a package · <s class="aib-was">$30</s> $20');
  assert.equal(buyButtonInner(launch, {topUp: true}), 'Top up · <s class="aib-was">$30</s> $20');
  assert.match(packageTermsHtml(launch), /Launch price, later \$30\./);
  assert.doesNotMatch(packageTermsHtml(PAID), /Launch price/);
  // the service's answer: a regular price above the price is kept, one at or under it is not a launch
  const answer = (regular: unknown): Offer =>
    offerFrom({payments: 'dodo', mode: 'live', price: {amount: 20, currency: 'USD', regular}, signIn: []});
  assert.equal(answer(30).price?.regular, 30);
  assert.equal(answer(20).price?.regular, undefined);
  assert.equal(answer('30').price?.regular, undefined);
});

test('while the checkout is in test mode its buttons carry a "test" mark', () => {
  assert.match(
    buyButtonInner(PAID),
    /^Buy a package · \$20<span class="aib-test-mark" title="[^"]+">test<\/span>$/,
  );
  assert.equal(buyButtonInner({...PAID, mode: 'live'}, {topUp: true}), 'Top up · $20');
  assert.equal(buyButtonInner(FREE), 'Top up');
  assert.match(pausedCard('balance', {offer: PAID}).html, /aib-test-mark/);
  assert.doesNotMatch(pausedCard('balance', {offer: {...PAID, mode: 'live'}}).html, /aib-test-mark/);
});

test('a payment that was not counted says why plainly', () => {
  assert.equal(paymentClaimText(new AccountError('PAYMENT_FAILED', 402)), 'The payment did not go through');
  assert.equal(paymentClaimText(new AccountError('PAYMENT_UNKNOWN', 404)), 'The payment was not found');
  assert.equal(
    paymentClaimText(new AccountError('PAYMENT_NOT_OURS', 409)),
    'This payment is not for a package here',
  );
  assert.equal(
    paymentClaimText(new AccountError('SERVER', 500)),
    'Could not check the payment: The service is not answering. Try again in a minute.',
  );
});

test('no payments service here: no accounts; signed out: no account', async () => {
  await withService(404, {error: 'no payments service here'}, async () => {
    assert.equal(await accountOffer(), null);
  });
  await withService(401, {error: 'SIGNED_OUT'}, async () => {
    assert.equal(await currentAccount(), null);
  });
  await withService(
    200,
    {email: 'a@example.com', providers: [], balance: {used: 0.5, left: 0.5, empty: false, bought: true}},
    async seen => {
      const account = await currentAccount('/base');
      assert.equal(account?.balance.left, 0.5);
      assert.equal(seen[0].url, '/base/pay/me');
    },
  );
  await withService(500, {error: 'SERVER'}, async () => {
    await assert.rejects(
      currentAccount(),
      (error: unknown) => error instanceof AccountError && error.status === 500,
    );
  });
});

test('every call that changes something is JSON, as the service asks', async () => {
  await withService(200, {ok: true, minutes: 10}, async seen => {
    await sendSignInCode('', 'someone@example.com');
    assert.deepEqual(seen[0], {
      url: '/pay/auth/email/start',
      method: 'POST',
      contentType: 'application/json',
      body: {email: 'someone@example.com', lang: 'en'},
    });
  });
  await withService(200, {url: 'https://checkout.example/session/1'}, async seen => {
    assert.equal(await checkoutUrl('', '/?ai=new'), 'https://checkout.example/session/1');
    assert.deepEqual(seen[0].body, {return: '/?ai=new', lang: 'en'});
    assert.equal(seen[0].contentType, 'application/json');
  });
  // the tab is sent only to an http(s) address: a javascript: one would run on Home Assistant's page
  await withService(200, {url: 'javascript:alert(1)'}, async () => {
    await assert.rejects(checkoutUrl('', '/?ai=new'), AccountError);
  });
  await withService(
    200,
    {email: 'a@example.com', providers: [], balance: {used: 0, left: 1, empty: false, bought: true}},
    async seen => {
      await claimPayment('', 'pay/../x');
      assert.equal(seen[0].url, '/pay/payments/pay%2F..%2Fx/claim');
      assert.equal(seen[0].method, 'POST');
    },
  );
});

test('a wrong code is refused by its code, said in words', async () => {
  await withService(400, {error: 'CODE_WRONG'}, async () => {
    await assert.rejects(verifySignInCode('', 'a@example.com', '123456'), (error: unknown) => {
      assert.equal(refusalText(error), 'Wrong code. Check it and try again.');
      return error instanceof AccountError && error.code === 'CODE_WRONG';
    });
  });
  assert.equal(refusalText(new AccountError('CODE_EXPIRED', 400)), 'The code has expired. Send a new one.');
  assert.equal(refusalText(new TypeError('Failed to fetch')), 'No connection. Try again.');
  assert.equal(
    refusalText(new AccountError('SERVER', 500)),
    'The service is not answering. Try again in a minute.',
  );
  assert.ok(isSignedOut(new AccountError('SIGNED_OUT', 401)));
  assert.ok(!isSignedOut(new AccountError('BALANCE_EMPTY', 402)));
});

test('a provider sign-in comes back to the same page', () => {
  const back = pathOf('http://localhost:8791/?build=home-1#/example/family');
  assert.equal(back, '/?build=home-1#/example/family');
  assert.equal(
    providerSignInUrl('', 'google', back),
    '/pay/auth/google/start?return=%2F%3Fbuild%3Dhome-1%23%2Fexample%2Ffamily',
  );
});

test('the address brings back a payment or a failed sign-in, and is cleaned of it', () => {
  const paid = readReturn('http://site/?ai=new&paid=1&payment_id=pay_123&status=succeeded#/plan');
  assert.deepEqual(paid, {
    payment: 'pay_123',
    paymentStatus: 'succeeded',
    signIn: null,
    clean: 'http://site/?ai=new#/plan',
    found: true,
  });
  const failed = readReturn('http://site/?build=home-1&signin=failed');
  assert.equal(failed.signIn, 'failed');
  assert.equal(failed.payment, null);
  assert.equal(failed.clean, 'http://site/?build=home-1');
  const nothing = readReturn('http://site/?build=home-1');
  assert.equal(nothing.found, false);
  assert.equal(nothing.clean, 'http://site/?build=home-1');
});

test('a provider sign-in from Home Assistant: a tab on the service with a fresh link, the panel asks until it is through', async () => {
  const link = newLinkToken();
  assert.match(link, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(newLinkToken(), link);
  assert.equal(
    linkSignInUrl('https://twin.example', 'github', link),
    `https://twin.example/pay/auth/github/start?link=${link}&return=%2F%3Flang%3Den`,
  );
  // from our own site the tab comes back saying so: it tells to go back to the other tab, not to Home Assistant
  const fromSite = new URL(linkSignInUrl('https://twin.example', 'github', link, true));
  const back = new URL(fromSite.searchParams.get('return')!, 'https://twin.example');
  assert.equal(tabOpenedFrom(back.searchParams), 'site');
  const paidFor = (path: string): URLSearchParams => new URL(path, 'https://twin.example').searchParams;
  assert.equal(tabOpenedFrom(paidFor(SITE_CHECKOUT_RETURN)), 'site');
  assert.equal(tabOpenedFrom(paidFor(HA_CHECKOUT_RETURN)), 'ha');
  assert.equal(tabOpenedFrom(new URLSearchParams('from=elsewhere')), null);
  await withService(202, {pending: true}, async seen => {
    assert.deepEqual(await askSignInLink('/ha/ai/k', link, 'the-secret'), {state: 'waiting'});
    assert.equal(seen[0].url, '/ha/ai/k/pay/auth/link');
    assert.equal(seen[0].contentType, 'application/json');
    assert.deepEqual(seen[0].body, {link, secret: 'the-secret'});
  });
  await withService(200, {email: 'hana@example.com', providers: ['google'], balance: {}}, async () => {
    const answer = await askSignInLink('', link, 'the-secret');
    assert.equal(answer.state, 'signed-in');
    assert.equal(answer.state === 'signed-in' && answer.account.email, 'hana@example.com');
  });
  await withService(410, {error: 'LINK_FAILED', outcome: 'cancelled'}, async () => {
    assert.deepEqual(await askSignInLink('', link, 's'), {state: 'ended', why: 'cancelled'});
  });
  await withService(410, {error: 'LINK_FAILED', outcome: 'failed'}, async () => {
    assert.deepEqual(await askSignInLink('', link, 's'), {state: 'ended', why: 'failed'});
  });
  await withService(410, {error: 'LINK_GONE'}, async () => {
    assert.deepEqual(await askSignInLink('', link, 's'), {state: 'ended', why: 'gone'});
  });
  const linked = readReturn('https://twin.example/?signin=linked');
  assert.equal(linked.signIn, 'linked');
  assert.equal(linked.clean, 'https://twin.example/');
  assert.equal(readReturn('https://twin.example/?signin=link-cancelled').signIn, 'link-cancelled');
  assert.equal(readReturn('https://twin.example/?signin=elsewhere').signIn, null);
});

test('a build waiting for money offers the top-up; one waiting for the service goes on by itself', () => {
  const balance = pausedCard('balance', {offer: PAID});
  assert.match(balance.html, /The package is used up/);
  assert.match(balance.html, /data-act="top-up">Top up · \$20</);
  assert.match(pausedCard('balance', {offer: FREE}).html, /data-act="top-up">Top up</);
  const failedTopUp = pausedCard('balance', {offer: PAID, line: 'Could not open the payment: SERVER'});
  assert.match(failedTopUp.html, /Could not open the payment: SERVER/);
  assert.notEqual(failedTopUp.key, balance.key);
  const payments = pausedCard('payments', {offer: PAID});
  assert.match(payments.html, /Payments are not answering/);
  assert.match(payments.html, /goes on by itself/);
  assert.doesNotMatch(payments.html, /data-act/);
  // our own AI credit is out: we say sorry, nothing for the user to do
  const service = pausedCard('service', {offer: PAID});
  assert.match(service.html, /Sorry, something went wrong on our side/);
  assert.match(service.html, /goes on by itself/);
  assert.doesNotMatch(service.html, /data-act/);
  assert.deepEqual(pausedCard(null, {offer: PAID}), {key: '', html: ''});
});

test('an empty balance beside the account reads in words, never a red "0% left" (a new account has used nothing)', async () => {
  const {walletHtml} = await import('./ai-account-ui.ts');
  assert.match(walletHtml(balanceFrom({used: 0, left: 0, empty: true, bought: false})), /No package yet/);
  assert.doesNotMatch(walletHtml(balanceFrom({used: 0, left: 0, empty: true, bought: false})), /% left/);
  assert.match(
    walletHtml(balanceFrom({used: 1, left: 0, empty: true, bought: true})),
    /Nothing left on your account/,
  );
  assert.match(walletHtml(balanceFrom({used: 0.4, left: 0.6, empty: false, bought: true})), /60% left/);
});

// Packages are spent one after another (D-108): two bought, 70 % of the first used.
const TWO_AT_70 = balanceFrom({
  used: 0.35,
  left: 0.65,
  empty: false,
  bought: true,
  packages: 2,
  packagesLeft: 1,
  current: {used: 0.7, left: 0.3},
});

test('packages one after another: the current one in percent, "+1 package" after it', () => {
  assert.deepEqual(balancePercents(TWO_AT_70), {used: 70, left: 30});
  const html = balanceMeter(TWO_AT_70);
  assert.match(html, /width:70%/);
  assert.match(html, /30% left<\/span><span class="aib-wallet-more">· \+1 package</);
  // several packages: a "?" says how they are spent, in place of the title (two tooltips would show at once)
  assert.match(html, /class="aib-wallet-help"[^>]*data-help="Packages are used one after another/);
  assert.doesNotMatch(html, /title=/);
  assert.equal(morePackagesShort({...TWO_AT_70, packagesLeft: 3}), '+3 packages');
  assert.equal(morePackagesText({...TWO_AT_70, packagesLeft: 3}), '3 more packages');
  // One package: nothing after it is said, no "?", the title as before.
  const one = balanceFrom({used: 0.2, left: 0.8, empty: false, bought: true, packages: 1, packagesLeft: 0});
  assert.doesNotMatch(balanceMeter(one), /aib-wallet-more/);
  assert.doesNotMatch(balanceMeter(one), /aib-wallet-help/);
  assert.match(balanceMeter(one), /title="Package: 20% used, 80% left"/);
  assert.equal(morePackagesText(one), '');
});

test("the account's menu: which package, its bar, and the full ones after it", () => {
  const detail = balanceDetail(TWO_AT_70);
  assert.match(detail, /Current package/);
  assert.match(detail, /<b>30% left<\/b>/);
  assert.match(detail, /width:70%/);
  assert.match(detail, /1 more package/);
  const one = balanceFrom({used: 0.2, left: 0.8, empty: false, bought: true, packages: 1, packagesLeft: 0});
  assert.match(balanceDetail(one), /Your package/);
  assert.doesNotMatch(balanceDetail(one), /more package/);
});

test('a broken count of packages reads as none after the current one', () => {
  const odd = balanceFrom({
    used: 0.5,
    left: 0.5,
    empty: false,
    bought: true,
    packages: -1,
    packagesLeft: 1.5,
  });
  assert.equal(odd.packages, 1);
  assert.equal(odd.packagesLeft, 0);
});

// The balance expires 30 days after the last purchase (D-135).
const ENDS_DEC_17 = balanceFrom({
  used: 0.4,
  left: 0.6,
  empty: false,
  bought: true,
  packages: 1,
  packagesLeft: 0,
  current: {used: 0.4, left: 0.6},
  expiresAt: '2026-12-17T10:00:00.000Z',
});

test('the balance says until when it lasts; an expired one says so; an older service says nothing of it', () => {
  const now = new Date('2026-11-17T12:00:00Z');
  assert.equal(ENDS_DEC_17.expiresAt, '2026-12-17T10:00:00.000Z');
  assert.equal(expiryDateText('2026-12-17T10:00:00.000Z', now), 'Dec 17');
  assert.equal(
    expiryDateText('2027-01-05T10:00:00.000Z', now),
    'Jan 5, 2027',
    'the year when it is not this one',
  );
  assert.equal(untilText(ENDS_DEC_17, now), 'until Dec 17');
  assert.match(balanceMeter(ENDS_DEC_17), /<span class="aib-wallet-until">· until /);
  assert.match(balanceDetail(ENDS_DEC_17), /aib-balance-more">until /);
  assert.match(balanceDetail({...TWO_AT_70, expiresAt: ENDS_DEC_17.expiresAt}), /1 more package · until /);

  assert.equal(balanceFrom({used: 0.4, left: 0.6, empty: false, bought: true}).expiresAt, null);
  assert.equal(balanceFrom({used: 0.4, left: 0.6, empty: false, expiresAt: 'soon'}).expiresAt, null);
  assert.doesNotMatch(balanceMeter(TWO_AT_70), /aib-wallet-until/);

  const expired = balanceFrom({used: 1, left: 0, empty: true, bought: true, expiresAt: null, expired: true});
  assert.equal(emptyBalanceText(expired), 'Your package expired');
  assert.equal(emptyStartText(expired), 'Your package expired');
  assert.equal(untilText(expired), '');
});

test('beside a buy button: how long a package lasts, and the terms, privacy and refunds pages in a tab of their own', () => {
  const html = packageTermsHtml({...PAID, site: 'https://twin.example'});
  assert.match(html, /Valid for 30 days after purchase; buying again extends it\./);
  for (const page of ['terms', 'privacy', 'refunds'])
    assert.match(html, new RegExp(`href="https://twin\\.example/${page}" target="_blank" rel="noopener"`));
  assert.match(html, />Terms<\/a> · <a[^>]*>Privacy<\/a> · <a[^>]*>Refunds</);
  // An older service that does not say its address: the line alone.
  assert.doesNotMatch(packageTermsHtml(PAID), /<a /);
  assert.match(packageTermsHtml(FREE), /Valid for 30 days/);
  assert.equal(packageTermsHtml(null), '');
  assert.match(
    pausedCard('balance', {offer: {...PAID, site: 'https://twin.example'}}).html,
    /twin\.example\/refunds/,
  );
});
