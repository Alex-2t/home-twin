// The AI build in Home Assistant's panel (D-132). The same screens as on our site, reached through the integration: it keeps
// the account's session for the whole home and passes the panel's requests on to our service
// (custom_components/home_twin/ai.py). The panel gets a key for those addresses (home_twin/ai/key), so the screens' plain
// addresses — images, uploads, the account — work as they are, with the proxy's address in front.
import {aiService, aiStartCard, offerFloorBuilds, openAiBuild} from './ai-build.ts';
import {watchFixes} from './ai-fix.ts';
import {offerFixWithAi} from './ai-after.ts';
import {offerProblemReports} from './report-problem.ts';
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
}

/** The proxy's address for this panel, or null where the integration has no AI build (an older one, before a restart). */
async function proxyAddress(hass: Hass): Promise<string | null> {
  try {
    const answer = (await hass.callWS({type: 'home_twin/ai/key'})) as AiKey;
    return answer.base + encodeURIComponent(answer.key);
  } catch {
    return null;
  }
}

/**
 * Offers the AI build on the panel's start screen where our service answers, and the developer's fixes to a home it built.
 * at: the AI build's page the panel's path names (a reload on it): opened again.
 */
export async function aiBuildInPanel(ed: Editor, hass: Hass, at: AiPage | null = null): Promise<void> {
  const api = await proxyAddress(hass);
  if (!api || !(await aiService(api))) {
    // no AI build here (now): the path goes back to the editor's page
    if (at) ed.flows.aiLeft();
    return;
  }
  ed.flows.offerAi(card => aiStartCard(ed, card, {api, inHa: true}));
  // "Report a problem" beside "Saved": the same service takes the reports
  offerProblemReports(ed, {api, inHa: true});
  // a newer release of Home Twin, told once in the editor (never on the dashboards), where this one is a release
  void tellOfNewerRelease(api);
  // the statistics only after a yes, asked once in this browser; Settings turns them on or off
  startVisits({api, inHa: true});
  offerStatsChoice();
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
