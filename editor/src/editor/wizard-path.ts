// Six stages D-041; states D-042; the card and the path strip D-043, the progress line D-111. Confirmation and deferral are stored in the plan.
// Next goes forward along the path; the summary lists what is unfinished. “Run setup” returns to the first unfinished step.
import {hasStoreys, shownStorey, storeyAsPlan, storeysOf} from '../core/storeys.ts';
import {t, N} from '../i18n/i18n.ts';
import {icon} from './icons.ts';
import {lightsSkippedWhenDecided, setupLeftOn, stepFacts, stepStatus, recordStep} from './wizard-state.ts';
import {find} from './ui.ts';
import {starAskOnce} from './star-ask.ts';
import type {OnboardingStepId} from '../core/types.ts';
import type {BannerItem, Editor, PathStep, PathStepStatus} from './editor-types.ts';

/** The guided path (D-041–D-043): which step is on, the path strip, going forward and back. */
export interface WizardPath {
  /** The step on now; null: the path is not running. */
  cur(): PathStep | null;
  status(step: OnboardingStepId): PathStepStatus;
  done(step: OnboardingStepId): boolean;
  /** Marks the step started (others: nothing). */
  enter(step: PathStep): void;
  /** "Run setup": the first step not passed, else the end. */
  resume(): void;
  /** The questions before the summary: show the devices, show the readings. */
  askDevices(): void;
  ask(): void;
  /** The step is done (defer: for later): on to the next one. */
  after(from: OnboardingStepId, o?: {defer?: boolean}): void;
  canBack(): boolean;
  back(): void;
  go(step: OnboardingStepId): void;
  /** The summary. */
  finale(): void;
  /** The path strip for the card; null: the path is not running. */
  el(): HTMLElement | null;
}

/** A mode that may have something to show in its step (devices, sensors). */
interface OptionalStepMode {
  available?(): boolean;
}

export const MAND: Array<[OnboardingStepId, string]> = [
  ['rect', N('Outline')],
  ['split', N('Rooms')],
  ['open', N('Windows & doors')],
  ['names', N('Link rooms')],
  ['furniture', N('Furniture')],
  ['lights', N('Lights')],
];
// The view for the card is part of “Sensors” (their first tile), there is no separate item (the owner, 2026-11-07).
// “Devices” (D-048) — air conditioners, curtains, door/window sensors, switches (D-147); asked about before sensors.
export const OPT: Array<[OnboardingStepId, string, string]> = [
  ['devices', N('Devices'), 'airVent'],
  ['sensors', N('Sensors on walls'), 'thermo'],
];
const ALL = [...MAND, ...OPT];
const nameOf = (k: PathStep): string => t(ALL.find(s => s[0] === k)?.[1] || k);
const isStep = (k: PathStep): k is OnboardingStepId => ALL.some(s => s[0] === k);
const statusName = (s: PathStepStatus): string =>
  s === 'confirmed'
    ? t('Done')
    : s === 'deferred'
      ? t('For later')
      : s === 'in_progress'
        ? t('In progress')
        : t('Not started');

export function createPath(ed: Editor): WizardPath {
  // Its members are set below, before it is returned.
  const P = {} as WizardPath;
  const id = (): string | undefined => ed.plan.id;
  const state = () => ed.wizard.get(id()) || {};
  // Old “passed” marks are carried over once. A partial result stays deferred.
  const migrate = () => {
    if (ed.plan.onboarding) return;
    ed.plan.onboarding = {steps: {}};
    for (const [k] of ALL)
      if (ed.hints?.count('pass:' + id() + ':' + k) > 0)
        recordStep(ed.plan, k, stepFacts(ed.plan, k).complete ? 'confirmed' : 'deferred');
  };
  const save = () => ed.history?.amend(ed.plan);
  // which step the wizard is on now: the step key, 'fin' — “Finishing touches”, null — the wizard is not running
  P.cur = () => {
    const m = ed.modes;
    const w = state();
    if (w.fin) return 'fin';
    if (w.askDev || m.devices?.wizardOn?.()) return 'devices';
    if (w.ask || m.sensors.wizardOn?.()) return 'sensors';
    if (m.lights.wizardOn?.()) return 'lights';
    if (m.furniture.wizardOn?.()) return 'furniture';
    return m.rooms.wizardPhase?.() || (ed.plan.rooms.length ? null : 'rect');
  };
  P.status = k => {
    migrate();
    return stepStatus(ed.plan, k);
  };
  P.done = k => P.status(k) === 'confirmed';
  P.enter = k => {
    if (!isStep(k)) return;
    migrate();
    // migrate() has just made sure the plan has onboarding.
    if (!ed.plan.onboarding!.steps[k]) {
      recordStep(ed.plan, k, 'in_progress');
      save();
    }
  };
  const can = (k: OnboardingStepId): boolean =>
    k === 'rect' ? !ed.plan.rooms.length : ed.plan.rooms.length > 0;
  const nextMand = (from: OnboardingStepId | null | undefined): OnboardingStepId | null | undefined => {
    const i = MAND.findIndex(s => s[0] === from);
    if (from && i < 0) return null;
    return MAND.slice(i + 1)
      .map(s => s[0])
      .find(k => can(k) && !['confirmed', 'deferred'].includes(P.status(k)));
  };
  // “Run setup” in the menu: from the first unpassed mandatory step; all passed — “Finishing touches”
  P.resume = () => {
    const k = MAND.map(s => s[0]).find(k => can(k) && !P.done(k));
    k ? P.go(k) : toEnd();
  };
  // After the main steps — one question about readings on the walls (D-034), if HA has something to show and it was not decided yet.
  // “Show” — the “Sensors” step (the first tile is the 3D view), “Skip” — the step is deferred, then the summary.
  // Before it — the same about devices (D-048): “Home Assistant has 2 air conditioners, 3 curtains. Show them in the model?”
  const undecided = (k: OnboardingStepId, mode: OptionalStepMode | null | undefined): boolean =>
    !!mode?.available?.() && !['confirmed', 'deferred'].includes(P.status(k));
  // A step already done (the AI build placed the devices and the readings, or the owner did before) is opened in its turn, after
  // the lights, to be checked (the owner: the lights' “Finish” went straight to “Add to dashboard”, past devices and sensors).
  // A skipped one is not asked again.
  const done = (k: OnboardingStepId, mode: OptionalStepMode | null | undefined): boolean =>
    !!mode?.available?.() && P.status(k) === 'confirmed';
  const toEnd = (from?: OnboardingStepId): void => {
    if (from !== 'devices') {
      if (undecided('devices', ed.modes.devices)) return P.askDevices();
      if (done('devices', ed.modes.devices)) return P.go('devices');
    }
    if (undecided('sensors', ed.modes.sensors)) return P.ask();
    if (done('sensors', ed.modes.sensors)) return P.go('sensors');
    P.finale();
  };
  const later = (k: OnboardingStepId): void => {
    ed.wizard.set(id(), null);
    migrate();
    recordStep(ed.plan, k, 'deferred');
    save();
  };
  P.askDevices = () => {
    ed.step(null);
    ed.banner();
    ed.wizard.set(id(), {askDev: true});
    const c: Partial<ReturnType<typeof ed.modes.devices.counts>> = ed.modes.devices.counts?.() || {};
    const n = (k: 'climate' | 'cover' | 'contact'): number =>
      c[({climate: 'ac', cover: 'cover', contact: 'contact'} as const)[k]] || 0;
    const what = [
      n('climate') && t('{0, plural, one {# air conditioner} other {# air conditioners}}', n('climate')),
      c.air && t('Climate devices: {0}', c.air),
      n('cover') && t('{0, plural, one {# curtain} other {# curtains}}', n('cover')),
      n('contact') &&
        t('{0, plural, one {# door/window sensor} other {# door/window sensors}}', n('contact')),
      c.switch && t('{0, plural, one {# switch} other {# switches}}', c.switch),
    ].filter(Boolean);
    ed.step(
      t('Home Assistant has {0}. Show them in the model?', what.join(', ')),
      [
        [
          t('Skip'),
          () => {
            later('devices');
            toEnd('devices');
          },
        ],
        [t('Show'), () => P.go('devices'), true],
      ],
      null,
      {id: 'devices-ask'},
    );
  };
  P.ask = () => {
    ed.step(null);
    ed.banner();
    ed.wizard.set(id(), {ask: true});
    ed.step(
      t('Show sensor readings on the walls — temperature, humidity, CO₂?'),
      [
        [
          t('Skip'),
          () => {
            later('sensors');
            P.finale();
          },
        ],
        [t('Show'), () => P.go('sensors'), true],
      ],
      null,
      {id: 'sensors-ask'},
    );
  };
  P.after = (from, {defer = false} = {}) => {
    if (from) {
      migrate();
      recordStep(ed.plan, from, !defer && stepFacts(ed.plan, from).complete ? 'confirmed' : 'deferred');
      save();
      ed.versions?.mark('step', from);
    }
    const k = nextMand(from);
    k ? P.go(k) : from === 'sensors' ? P.finale() : toEnd(from);
    // rooms are named — sizing by the area from the documents is exact (D-038): the balcony is already recognized by its name
    if (ed.plan.scaleBy === 'rect' && !['rect', 'split', 'open'].includes(from)) ed.fitArea?.('rooms');
  };
  // “Back” goes to the screen before the step, with the plan as it is (D-112):
  // - Outline → the area dialog (it comes before the outline both after a photo and in “Draw from scratch”); Esc there
  //   closes it and the outline step stays.
  // - Rooms → Outline: the outline is taken away so a new one can be drawn; walls, windows or doors added since are asked
  //   about first. ⌘Z brings it all back, on the Rooms step.
  // - a later main step → the one before it;
  // - the summary, Sensors and Devices (with their questions) → the screen before them that was shown: Sensors, Devices
  //   (the step itself if it was gone into, its question if that was answered “Skip”), else Lights.
  const optionalScreen = (k: 'devices' | 'sensors'): (() => void) | null => {
    const status = P.status(k);
    if (status === 'not_started') return null; // never asked: HA had nothing to show
    if (status === 'deferred' && !stepFacts(ed.plan, k).started)
      return k === 'devices' ? P.askDevices : P.ask;
    return () => P.go(k);
  };
  P.canBack = () => !!P.cur();
  P.back = () => {
    const k = P.cur();
    ed.capture = null;
    ed.v.cv.style.cursor = '';
    if (k === 'rect') {
      // a floor of a home of several, started from its question: back to that question (storeys-ui.ts)
      if (ed.backToFloorStart?.()) return;
      // flows.ts sets it when the editor starts, before any step runs.
      ed.askArea({fromBack: true});
      return;
    }
    if (k === 'split') {
      backToOutline();
      return;
    }
    const i = MAND.findIndex(s => s[0] === k);
    if (i > 0) {
      P.go(MAND[i - 1][0]);
      return;
    }
    let previous: (() => void) | null = null;
    if (k === 'fin') previous = optionalScreen('sensors') ?? optionalScreen('devices');
    if (k === 'sensors') previous = optionalScreen('devices');
    (previous ?? (() => P.go('lights')))();
  };
  function backToOutline(): void {
    const added = ed.plan.rooms.length > 1 || ed.plan.openings.length > 0;
    const go = (): void => {
      ed.banner();
      ed.versions?.mark('before', 'backToOutline');
      ed.plan.rooms = [];
      ed.plan.openings = [];
      ed.sel.room = null;
      ed.sel.wall = null;
      ed.sel.opening = null;
      ed.commit();
      P.go('rect');
      ed.fit();
    };
    if (!added) {
      go();
      return;
    }
    ed.banner(t('Back to the outline? The walls, windows and doors you added will be removed.'), [
      [t('Cancel'), () => ed.banner()],
      [t('Go back'), go, true],
    ]);
  }
  P.go = k => {
    if (ed.modes.lights.guardLeave?.(() => P.go(k))) return;
    ed.capture = null;
    ed.v.cv.style.cursor = '';
    ed.step(null);
    ed.banner();
    for (const m of [ed.modes.furniture, ed.modes.lights, ed.modes.devices, ed.modes.sensors]) m?.reset?.();
    ed.modes.rooms.wizardAt(null);
    ed.wizard.set(id(), null);
    if (k === 'sensors') {
      ed.modes.sensors.begin();
      return;
    }
    if (k === 'devices') {
      ed.modes.devices.begin();
      return;
    }
    if (k === 'furniture' || k === 'lights') {
      ed.modes.rooms.wizardAt(k);
      return;
    }
    ed.setMode('rooms');
    ed.modes.rooms.wizardAt(k);
  };
  // Summary (D-043): all steps are visible in the path strip; the list shows only unfinished ones, with a counter and a jump.
  // The main button is “See the result”: “Preview”, the home as it will be seen on the card (D-047).
  // Everything confirmed — “The basics are done”. Readings on the walls are not listed as a separate item: they were asked about before the summary
  // (P.ask); to go back — the icon in the path strip.
  P.finale = () => {
    ed.wizard.set(id(), {fin: true});
    const open = MAND.filter(([k]) => P.status(k) !== 'confirmed');
    const result = document.createElement('div');
    result.className = 'wizard-result';
    for (const [k] of open) {
      const f = stepFacts(ed.plan, k);
      // lights finished with some skipped (“Finish placing lights”): every light is decided, so the summary says done with
      // the count of skipped ones, not “For later”, which read as if the button had not worked
      const skipped = k === 'lights' ? lightsSkippedWhenDecided(ed.plan) : 0;
      const s: PathStepStatus = skipped ? 'confirmed' : P.status(k);
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.status = s;
      b.innerHTML = icon(s === 'confirmed' ? 'check' : 'right', 14) + '<span></span><small></small>';
      find(b, 'span').textContent = nameOf(k);
      find(b, 'small').textContent = skipped
        ? `${statusName(s)} · ${f.ready}/${f.total} · ${t('skipped {0}', skipped)}`
        : statusName(s) + (['names', 'lights'].includes(k) ? ` · ${f.ready}/${f.total}` : '');
      b.disabled = !can(k);
      b.onclick = () => P.go(k);
      result.append(b);
    }
    // the next floor of a home of several (D-145) whose setup is still to do: nothing on it yet, or a main step not passed
    const mainSteps = MAND.map(([step]) => step);
    const nextFloor = storeysOf(ed.plan).find(
      floor =>
        floor.id !== shownStorey(ed.plan).id && setupLeftOn(storeyAsPlan(ed.plan, floor.id), mainSteps),
    );
    const back = ed.backBtn();
    back.path = true; // the wizard card — with the path strip
    // lights finished with some skipped are decided, not deferred: with nothing else left, the basics are done
    const deferred = open.filter(([k]) => !(k === 'lights' && lightsSkippedWhenDecided(ed.plan)));
    // the end of the path, every step decided and no floor left: the moment to ask for a GitHub star, once (star-ask.ts)
    const star = deferred.length || nextFloor ? null : starAskOnce();
    const done = t('The basics are done — your home is in 3D.');
    ed.step(
      deferred.length
        ? t('You can return to deferred steps at any time.')
        : nextFloor
          ? t('{0} is ready.', shownStorey(ed.plan).name)
          : star
            ? `${done} ${star.sentence}`
            : done,
      [
        ...(open.length ? [result] : []),
        back,
        ...(deferred.length
          ? ([
              [
                t('Continue later'),
                () => {
                  ed.wizard.set(id(), null);
                  ed.step(null);
                },
              ],
            ] satisfies BannerItem[])
          : []),
        // “Add to dashboard” is the last step, in Preview (its button there while the dashboard does not exist, D-059), not here
        // (the owner: it came before devices and sensors were seen). With a floor still to set up, the next floor instead:
        // Preview is a tab away, and one main way on keeps the card short.
        ...(nextFloor
          ? []
          : ([
              [
                t('See the result'),
                () => {
                  ed.wizard.set(id(), null);
                  ed.step(null);
                  ed.setLook?.(true);
                },
                true,
              ],
            ] satisfies BannerItem[])),
        // A home of several floors (D-145): a floor with nothing on it yet is set up next.
        ...(nextFloor
          ? ([
              [
                t('Next: {0}', nextFloor.name),
                () => {
                  ed.wizard.set(id(), null);
                  ed.step(null);
                  ed.floors?.setUp(nextFloor.id);
                },
                true,
              ],
            ] satisfies BannerItem[])
          : []),
        ...(star ? [star.link] : []),
      ],
      null,
      {exit: false, id: 'fin', fixed: true},
    );
  };
  // The progress line (D-043, D-111): numbered dots per main step joined by lines — done ones with a check mark, a deferred one
  // with an orange ring — then the optional steps (devices, sensors) as dashed dots with icons, and the step's name. Where the
  // name does not fit beside them, fitProgressLine makes it compact: small dots for the main steps only, the current one longer.
  // The tooltip on a dot is the step's number, name and state; a click jumps to it.
  P.el = () => {
    const current = P.cur();
    if (!current) return null;
    const box = document.createElement('nav');
    box.className = 'path';
    box.setAttribute('aria-label', t('All steps'));
    const dots = document.createElement('span');
    dots.className = 'path-dots';
    const dot = (
      key: OnboardingStepId,
      title: string,
      label: string,
      optional: boolean,
    ): HTMLButtonElement => {
      const isCurrent = key === current;
      const status = P.status(key);
      const button = document.createElement('button');
      button.type = 'button';
      let state = '';
      if (isCurrent) state = ' cur';
      else if (status === 'confirmed') state = ' done';
      else if (status === 'deferred') state = ' later';
      button.className = 'dot' + (optional ? ' opt' : '') + state;
      button.title = title + ' · ' + statusName(status);
      button.setAttribute('aria-label', button.title);
      if (isCurrent) button.setAttribute('aria-current', 'step');
      if (status === 'confirmed' && !isCurrent) button.innerHTML = icon('check', 11);
      else button.innerHTML = label;
      if (isCurrent || !can(key)) button.disabled = true;
      else
        button.onclick = event => {
          event.stopPropagation();
          P.go(key);
        };
      return button;
    };
    MAND.forEach(([key], index) => {
      if (index) {
        const line = document.createElement('i');
        if (P.done(MAND[index - 1][0])) line.className = 'on';
        dots.append(line);
      }
      const title = t('Step {0} of {1}', index + 1, MAND.length) + ': ' + nameOf(key);
      dots.append(dot(key, title, '<span>' + (index + 1) + '</span>', false));
    });
    const gap = document.createElement('i');
    gap.className = 'gap';
    dots.append(gap);
    for (const [key, , iconName] of OPT) {
      const title = nameOf(key) + ' · ' + t('optional');
      dots.append(dot(key, title, icon(iconName, 11), true));
    }
    box.append(dots);
    const mainIndex = MAND.findIndex(s => s[0] === current);
    let name = nameOf(current) + ' · ' + t('optional');
    if (current === 'fin') name = t('Current result');
    else if (mainIndex >= 0) name = nameOf(current);
    const label = document.createElement('span');
    label.className = 'path-name';
    // a home of several floors (D-145): the floor this setup is of, before the step's name (the card is where the eye is;
    // the floor switcher is at the other side of the plan)
    if (hasStoreys(ed.plan)) {
      const floor = document.createElement('span');
      floor.className = 'path-floor';
      floor.textContent = shownStorey(ed.plan).name;
      // the floor's name is kept whole and the step's is shortened (the walks of 12.12: the Russian "Ground floor" cut to its first letters beside "Watch how")
      const step = document.createElement('span');
      step.className = 'path-step';
      step.textContent = name;
      label.classList.add('with-floor');
      label.append(floor, step);
      label.title = `${shownStorey(ed.plan).name} · ${name}`;
    } else label.textContent = name;
    box.append(label);
    return box;
  };
  return P;
}

/** Makes the card's progress line compact where the step's name does not fit whole beside the full one; asked again whenever
 * the card is placed, as its width may have changed. */
export function fitProgressLine(card: HTMLElement): void {
  const line = card.querySelector<HTMLElement>(':scope > .path');
  if (!line || card.hidden) return;
  line.classList.remove('compact');
  const name = line.querySelector<HTMLElement>('.path-name');
  const nameCut = !!name && name.scrollWidth > name.clientWidth + 1;
  const lineOver = line.scrollWidth > line.clientWidth + 1;
  line.classList.toggle('compact', nameCut || lineOver);
}
