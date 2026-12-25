// The AI build in Home Assistant's panel (D-132). The same screens as on our site, reached through the integration: it keeps
// the account's session for the whole home and passes the panel's requests on to our service
// (custom_components/home_twin/ai.py). The panel gets a key for those addresses (home_twin/ai/key), so the screens' plain
// addresses — images, uploads, the account — work as they are, with the proxy's address in front.
import {aiService, aiStartCard, offerFloorBuilds, openAiBuild} from './ai-build.ts';
import {watchFixes} from './ai-fix.ts';
import {offerFixWithAi} from './ai-after.ts';
import {offerProblemReports} from './report-problem.ts';
import {offerCustomModels} from './custom-models.ts';
import {pressPackage} from './press-package.ts';
import {tellOfNewerRelease} from './whats-new.ts';
import {startVisits} from './visits.ts';
import {offerStatsChoice} from './stats-ask.ts';
import type {Hass} from '../core/types.ts';
import type {Editor} from './editor-types.ts';
import type {AiPage} from './route.ts';

/** home_twin/ai/key's answer. */
interface AiKey {
  key: string;
  /** The proxy's address, the key goes after it. */
  base: string;
  /** The integration sends the statistics without the account's session; none from one older than 0.9.1. */
  visits_without_account?: boolean;
}

/** The way from this panel to our service, through the integration. */
interface Proxy {
  /** The proxy's address with the key in it. */
  api: string;
  /** Whether the statistics go through it without the account. */
  visitsWithoutAccount: boolean;
}

/** The proxy for this panel, or null where the integration has no AI build (an older one, before a restart). */
async function proxyOf(hass: Hass): Promise<Proxy | null> {
  try {
    const answer = (await hass.callWS({type: 'home_twin/ai/key'})) as AiKey;
    return {
      api: answer.base + encodeURIComponent(answer.key),
      visitsWithoutAccount: answer.visits_without_account === true,
    };
  } catch {
    return null;
  }
}

/**
 * Offers the AI build on the panel's start screen where our service answers, and the developer's fixes to a home it built.
 * at: the AI build's page the panel's path names (a reload on it): opened again.
 */
export async function aiBuildInPanel(ed: Editor, hass: Hass, at: AiPage | null = null): Promise<void> {
  const proxy = await proxyOf(hass);
  // more views for a press than the free one come with a package (press-package.ts)
  if (proxy) ed.pressPackage = pressPackage({api: proxy.api, inHa: true});
  const service = proxy && (await aiService(proxy.api));
  if (!proxy || !service) {
    // no AI build here (now): the path goes back to the editor's page
    if (at) ed.flows.aiLeft();
    return;
  }
  const api = proxy.api;
  ed.flows.offerAi(card => aiStartCard(ed, card, {api, inHa: true}));
  // "Report a problem" beside "Saved": the same service takes the reports
  offerProblemReports(ed, {api, inHa: true});
  // a newer release of Home Twin, told once in the editor (never on the dashboards), where this one is a release
  void tellOfNewerRelease(api);
  // The statistics only after a yes, asked once in this browser; Settings turns them on or off. After an update the older
  // integration runs until Home Assistant is restarted, and it would add the account to them: none go, and none are asked for.
  if (proxy.visitsWithoutAccount) {
    startVisits({api, inHa: true});
    offerStatsChoice();
  }
  // "Add custom model from photos" in the catalogs: a model drawn from the user's photos (custom-models.ts)
  if (service.models) offerCustomModels(ed, {api, inHa: true});
  // a floor of a home of several built with AI on its own (D-145)
  offerFloorBuilds(ed, {api, inHa: true});
  // the AI build's page by its address: a reload on it, Forward back to it
  const openAt = (page: AiPage): void => {
    openAiBuild(ed, {api, id: page === 'upload' ? null : page.build, inHa: true, fromAddress: true});
  };
  ed.flows.onAiAddress(openAt);
  if (at) openAt(at);
  // a home taken from the AI build is offered the developer's fixes of its pins (D-129)
  watchFixes(ed, {api});
  // and the user's own pins on it after the review, its furniture fixed ("Fix with AI")
  offerFixWithAi(ed, {api, inHa: true});
}
