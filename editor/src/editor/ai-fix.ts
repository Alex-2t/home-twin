// The developer's fix of a pin, reaching a home already taken from the AI build (D-129). The home remembers the build and
// the version it was taken at (plan.source); when it opens, and now and then while it is open, the editor asks the service
// for its pins' statuses. A fix shows a line with "See": the rooms the fix changed and the user did not are taken at once,
// the rooms both changed are the user's choice (theirs and the fixed one side by side). Taking a fix is one step of the
// history. The comparing is core/ai-fix.ts.
import {applyFix, contentPrints, fixOffer, roomView, untouchedChoice} from '../core/ai-fix.ts';
import type {FixChoice, FixOffer} from '../core/ai-fix.ts';
import {layoutPlan} from '../core/ai-layout-fix.ts';
import {syncFurnStrips} from '../core/fixtures.ts';
import {closeOuterOpen} from '../core/open-plan.ts';
import {migrate} from '../core/plan.ts';
import {fromBuild, placeOf} from '../core/floor-build.ts';
import {readPlan} from '../core/plan-file.ts';
import {PLAN_VERSION} from '../core/plan-format.ts';
import {t} from '../i18n/i18n.ts';
import {el, esc, find} from './ui.ts';
import {drawPlan} from './versions-panel.ts';
import {holdFocus} from './keyboard.ts';
import type {HeldFocus} from './keyboard.ts';
import type {ReportView} from './ai-pins.ts';
import type {ContentPrints, Plan, PlanSource} from '../core/types.ts';
import type {BannerButton, Editor} from './editor-types.ts';

// How often an open home asks for its pins' statuses.
const CHECK_EVERY_MS = 10 * 60_000;

// Opens a fix of the home in the editor, from the list of pins sent to the developer (ai-reports.ts); set by watchFixes.
let openFixOf: ((build: string, round: number) => void) | null = null;

/** Opens the fix of this build at this round for the home in the editor, as "See" on the line does. */
export function seeFix(build: string, round: number): void {
  openFixOf?.(build, round);
}

/** What the build's status says that a fix needs: its reports. */
interface FixStatus {
  layoutFix?: unknown; // read by layoutChoiceFrom
  reports?: ReportView[];
}

/**
 * The home's prints as the editor keeps it: brought along the way every edit leaves a plan (app.ts finishEdit), so a room
 * the user never touched prints the same after their first edit elsewhere.
 */
export function editorPrints(plan: Plan): ContentPrints {
  const copy = structuredClone(plan);
  closeOuterOpen(copy);
  syncFurnStrips(copy);
  return contentPrints(copy);
}

/**
 * The home in the editor is the build's at this round: it remembers that, with its prints, in the current history step. A
 * floor of a home of several keeps where it was lined up (source.shift, core/floor-build.ts).
 */
export function markSource(ed: Editor, build: string, round: number): void {
  const same = ed.plan.source?.build === build ? ed.plan.source : undefined;
  ed.plan.source = {
    build,
    round,
    prints: editorPrints(ed.plan),
    ...(same?.shift ? {shift: same.shift} : {}),
    ...(same?.turn ? {turn: same.turn} : {}),
  };
  ed.amend();
}

/** The fixes waiting for a home: the reports fixed by a round after the one it was taken at. */
export function waitingFixes(source: PlanSource, reports: ReportView[]): ReportView[] {
  return reports.filter(report => report.status === 'fixed' && (report.fixRound ?? 0) > source.round);
}

/** Asks for the home's fixes when it opens, every few minutes and when the page comes back; offers one when there is. */
export function watchFixes(ed: Editor, {api = ''}: {api?: string} = {}): void {
  // The fix offered this session, by build and round: "Later" does not bring the same line back until the page reloads.
  let offered = '';
  let checking = false;
  const buildUrl = (source: PlanSource): string => `${api}/api/builds/${encodeURIComponent(source.build)}`;

  async function check(): Promise<void> {
    const source = ed.plan.source;
    if (!source || checking) return;
    checking = true;
    try {
      const response = await fetch(buildUrl(source), {cache: 'no-store'});
      // signed out, another account's build, or a build gone: nothing to offer, and nothing to say
      if (!response.ok) return;
      const status = (await response.json()) as FixStatus;
      const layout = layoutChoiceFrom(status.layoutFix);
      if (
        layout &&
        canShow(source, layout) &&
        ed.plan.source === source &&
        !document.body.classList.contains('aib-after')
      ) {
        if (offered === layout.id || showingLayout) return;
        offered = layout.id;
        ed.banner(t('New version of your home available'), [
          [
            t('See'),
            () => {
              ed.banner();
              showLayout(ed, buildUrl(source), layout, () => ed.plan.source === source);
            },
            true,
          ],
          [t('Later'), () => ed.banner()],
        ]);
        return;
      }
      const fixes = waitingFixes(source, status.reports || []);
      if (!fixes.length) return;
      const target = Math.max(...fixes.map(report => report.fixRound ?? 0));
      const key = `${source.build}:${target}`;
      if (offered === key || ed.plan.source !== source) return;
      offered = key;
      ed.banner(
        t(
          '{0, plural, one {The developer fixed a pin of your home} other {The developer fixed # pins of your home}}',
          fixes.length,
        ),
        [
          [t('See'), () => void openFix(source, target), true],
          [t('Later'), () => ed.banner()],
        ],
      );
    } catch {
      // offline: asked again later
    } finally {
      checking = false;
    }
  }

  /** The build's home after round k, as the editor reads a home. */
  async function version(source: PlanSource, round: number): Promise<Plan> {
    const response = await fetch(`${buildUrl(source)}/home?round=${round}&format=${PLAN_VERSION}`, {
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(response.statusText);
    // a floor of a home of several: where it stands in the home (core/floor-build.ts)
    return fromBuild(migrate(readPlan(await response.text())), placeOf(source));
  }

  async function openFix(source: PlanSource, target: number): Promise<void> {
    ed.banner();
    let base: Plan;
    let fixed: Plan;
    try {
      [base, fixed] = await Promise.all([version(source, source.round), version(source, target)]);
    } catch {
      ed.banner(t('Could not load the fix: check the connection and try again'), [
        [t('Got it'), () => ed.banner(), true],
      ]);
      offered = '';
      return;
    }
    // what the user changed is told on the home as an edit would leave it (editorPrints)
    const local = structuredClone(ed.plan);
    closeOuterOpen(local);
    syncFurnStrips(local);
    const offer = fixOffer(local, base, fixed, source.prints ?? null);
    const asks = offer.rooms.some(room => room.changedByUser) || !!offer.walls?.changedByUser;
    if (!asks) return take(source, target, fixed, untouchedChoice(offer), offer);
    showChoice(source, target, fixed, offer);
  }

  /** Takes the chosen parts of the fix as one history step; the home is the build's at the fix's round from now on. */
  function take(source: PlanSource, target: number, fixed: Plan, choice: FixChoice, offer: FixOffer): void {
    const next = applyFix(ed.plan, fixed, choice);
    next.source = {
      build: source.build,
      round: target,
      ...(source.shift ? {shift: source.shift} : {}),
      ...(source.turn ? {turn: source.turn} : {}),
    };
    ed.applyPlan(next);
    markSource(ed, source.build, target);
    const taken = offer.rooms.filter(room => choice.rooms.includes(room.room)).map(room => room.name);
    if (choice.walls) taken.push(t('walls and windows'));
    const line = taken.length
      ? t('The fix is in: {0}', taken.join(', '))
      : t('Nothing in your home needed changing');
    const undoFix = (): void => {
      ed.undo();
      ed.banner();
    };
    const buttons: BannerButton[] = [[t('Got it'), () => ed.banner(), true]];
    if (taken.length) buttons.unshift([t('Undo'), undoFix]);
    ed.banner(line, buttons);
  }

  /** The rooms both the fix and the user changed: theirs and the fixed one side by side, keep or take each. */
  function showChoice(source: PlanSource, target: number, fixed: Plan, offer: FixOffer): void {
    const choice = untouchedChoice(offer);
    const asked = offer.rooms.filter(room => room.changedByUser);
    const alsoTaken = offer.rooms.filter(room => !room.changedByUser).map(room => room.name);
    if (offer.walls && !offer.walls.changedByUser) alsoTaken.push(t('walls and windows'));
    const box = el(`<div class="fix-choice glass" role="dialog" aria-modal="false">
      <header><b>${esc(t('The developer fixed your home'))}</b><small>${esc(t('You changed these since. Keep yours, or take the fixed one?'))}</small></header>
      <ol class="fix-rows"></ol>
      ${alsoTaken.length ? `<p class="fix-also">${esc(t('Taken as well: {0}', alsoTaken.join(', ')))}</p>` : ''}
      <footer><button class="soft" data-act="cancel">${esc(t('Cancel'))}</button><button class="primary" data-act="apply">${esc(t('Apply'))}</button></footer>
    </div>`);
    const rows = find(box, '.fix-rows');
    const addRow = (
      key: string,
      name: string,
      mine: Plan | null,
      theirs: Plan | null,
      takeIt: () => boolean,
      set: (on: boolean) => void,
    ): void => {
      const row = el(`<li class="fix-row">
        <span class="fix-name">${esc(name)}</span>
        <figure data-take="0"><canvas></canvas><figcaption>${esc(t('Yours'))}</figcaption></figure>
        <figure data-take="1"><canvas></canvas><figcaption>${esc(t('Fixed'))}</figcaption></figure>
      </li>`);
      row.dataset.key = key;
      const show = (): void => {
        for (const figure of row.querySelectorAll<HTMLElement>('figure'))
          figure.classList.toggle('on', (figure.dataset.take === '1') === takeIt());
      };
      for (const figure of row.querySelectorAll<HTMLElement>('figure'))
        figure.addEventListener('click', () => {
          set(figure.dataset.take === '1');
          show();
        });
      rows.append(row);
      show();
      requestAnimationFrame(() => {
        const [mineCanvas, fixedCanvas] = row.querySelectorAll('canvas');
        if (mine) drawPlan(mineCanvas, mine);
        if (theirs) drawPlan(fixedCanvas, theirs);
      });
    };
    for (const room of asked)
      addRow(
        room.room,
        room.name,
        roomView(ed.plan, room.room),
        roomView(fixed, room.room),
        () => choice.rooms.includes(room.room),
        on => {
          choice.rooms = choice.rooms.filter(id => id !== room.room);
          if (on) choice.rooms.push(room.room);
        },
      );
    if (offer.walls?.changedByUser)
      addRow(
        'walls',
        t('Walls and windows'),
        ed.plan,
        fixed,
        () => choice.walls,
        on => (choice.walls = on),
      );
    let held: HeldFocus | null = null;
    const close = (): void => {
      held?.release();
      box.remove();
    };
    const cancel = (): void => {
      close();
      offered = '';
    };
    box.addEventListener('click', event => {
      const act = (event.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'cancel') cancel();
      if (act === 'apply') {
        close();
        take(source, target, fixed, choice, offer);
      }
    });
    document.body.append(box);
    // the page under it sleeps, Escape cancels, the focus goes back after (D-096)
    held = holdFocus(box, {first: find<HTMLButtonElement>(box, '[data-act=apply]'), onEscape: cancel});
  }

  openFixOf = (build, round) => {
    const source = ed.plan.source;
    if (source?.build !== build || round <= source.round) return;
    offered = `${build}:${round}`;
    void openFix(source, round);
  };
  void check();
  setInterval(() => void check(), CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
  // another plan opened (a file, a version, the AI build's home): asked about at once
  let lastSource = ed.plan.source?.build;
  setInterval(() => {
    const now = ed.plan.source?.build;
    if (now !== lastSource) {
      lastSource = now;
      void check();
    }
  }, 5000);
}

// Layout proposals are attached to a real submitted round. They never use the
// automatic room selection for developer reports above.
export interface LayoutChoice {
  round: number;
  id: string;
  pins: number[];
  state: 'open' | 'taken' | 'kept';
}

const LAYOUT_STATES: readonly LayoutChoice['state'][] = ['open', 'taken', 'kept'];

/** A corrected layout as the service's status tells of it, or null when it is not one: its values go into the page. */
export function layoutChoiceFrom(value: unknown): LayoutChoice | null {
  if (typeof value !== 'object' || value === null) return null;
  const {round, id, pins, state} = value as Record<keyof LayoutChoice, unknown>;
  const known = LAYOUT_STATES.find(one => one === state);
  if (!known || typeof round !== 'number' || !Number.isInteger(round) || typeof id !== 'string') return null;
  const numbers = Array.isArray(pins) ? pins.filter(pin => Number.isInteger(pin)) : [];
  return {round, id, pins: numbers as number[], state: known};
}

function canShow(source: PlanSource, choice: LayoutChoice): boolean {
  return (
    choice.state !== 'kept' &&
    (source.round < choice.round || (source.round === choice.round && choice.state === 'open'))
  );
}

let showingLayout = false;
export function showLayout(
  ed: Editor,
  url: string,
  choice: LayoutChoice,
  active: () => boolean,
  decided?: (state: 'taken' | 'kept') => void,
): () => void {
  const source = ed.plan.source;
  if (!source || showingLayout || !canShow(source, choice)) return () => {};
  const local = ed.plan;
  const build = source.build;
  const snapshot = JSON.stringify(local);
  const path = url + '/offer?layout=' + encodeURIComponent(choice.id);
  let held: HeldFocus | null = null;
  let box: HTMLElement | null = null;
  let closed = false;
  let saving = false;
  showingLayout = true;
  const close = (): void => {
    if (closed) return;
    closed = true;
    showingLayout = false;
    held?.release();
    box?.remove();
  };
  const current = (): boolean =>
    !closed && active() && ed.plan === local && JSON.stringify(ed.plan) === snapshot;
  const fail = (): void => {
    if (closed) return;
    close();
    if (active())
      ed.banner(t('Could not load the fix: check the connection and try again'), [
        [t('Got it'), () => ed.banner(), true],
      ]);
  };
  const version = async (address: string): Promise<Plan> => {
    const response = await fetch(address + '&format=' + PLAN_VERSION, {cache: 'no-store'});
    if (!response.ok) throw new Error(response.statusText);
    return fromBuild(migrate(readPlan(await response.text())), placeOf(source));
  };
  async function open(): Promise<void> {
    const [before, fixed] = await Promise.all([
      version(url + '/home?round=' + (choice.round - 1)),
      version(path),
    ]);
    if (!current()) return close();
    const next = layoutPlan(local, before, fixed);
    if (next) syncFurnStrips(next);
    // it cannot be put into this plan (core/ai-layout-fix.ts): said so, and what to do, as the fix stays on offer
    const title = next
      ? t('New version of your home available')
      : t("The AI's fix doesn't fit your later changes");
    const wayOut = next
      ? ''
      : `<p>${esc(t('You changed the same place. Put it back and open “Fix with AI” again.'))}</p>`;
    box = el(`<div class="fix-choice layout-choice glass" role="dialog" aria-modal="true">
     <header><b>${esc(title)}</b><small>${esc(t('Walls and windows'))} · ${esc(choice.pins.map(n => '#' + n).join(', '))}</small>${wayOut}</header>
     <ol class="fix-rows"><li class="fix-row">
       <span class="fix-name">${esc(t('Walls and windows'))}</span>
       <figure><canvas></canvas><figcaption>${esc(t('Yours'))}</figcaption></figure>
       <figure><canvas></canvas><figcaption>${esc(t('Fixed'))}</figcaption></figure>
     </li></ol>
     <footer><button class="soft" data-act="later">${esc(t('Later'))}</button>
     ${choice.state === 'open' ? '<button class="soft" data-act="keep">' + esc(t('Keep the current one')) + '</button>' : ''}
     ${next ? '<button class="primary" data-act="take">' + esc(t('Take this version')) + '</button>' : ''}</footer></div>`);
    async function decide(take: boolean): Promise<void> {
      if (saving || !current() || (take && !next)) return close();
      saving = true;
      const response = await fetch(path, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({take}),
      });
      const state = take ? 'taken' : 'kept';
      if (!response.ok || (await response.json()).state !== state || !current()) return fail();
      close();
      decided?.(state);
      if (take && next) {
        ed.applyPlan(next);
        markSource(ed, build, choice.round);
      }
    }
    box.addEventListener('click', e => {
      if (saving) return;
      const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'later') close();
      if (act === 'keep' || act === 'take') void decide(act === 'take').catch(fail);
    });
    document.body.append(box);
    const [mine, theirs] = box.querySelectorAll('canvas');
    requestAnimationFrame(() => {
      if (closed) return;
      drawPlan(mine, local, {names: true});
      drawPlan(theirs, next ?? fixed, {names: true});
    });
    held = holdFocus(box, {
      first: find<HTMLButtonElement>(box, '[data-act=later]'),
      onEscape: () => {
        if (!saving) close();
      },
    });
  }
  void open().catch(fail);
  return close;
}
