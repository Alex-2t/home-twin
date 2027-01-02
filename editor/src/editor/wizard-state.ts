// Plan facts and the user's decision are different things: one opening does not yet mean all of them were added.
import {mountedInGarden} from '../core/garden-lights.ts';
import {area} from '../core/geometry.ts';
import {zoneParts} from '../core/plan.ts';
import type {
  OnboardingStatus,
  OnboardingStepId,
  Plan,
  PlanLight,
  Room,
  RoomZone,
  WizardProgress,
} from '../core/types.ts';
import type {PathStepStatus} from './editor-types.ts';
import type {BuilderNote, BuilderStepState} from './visits.ts';

/** How far a step is by the plan: how many things it has to do, how many are done, whether it was started and is complete. */
export interface StepFacts {
  total: number;
  ready: number;
  started: boolean;
  complete: boolean;
}

// the HA area is on the plan (a room or part of a room)
export const areaOnPlan = (p: Pick<Plan, 'rooms'>, a: string): boolean =>
  p.rooms.some(r => r.area === a || r.zone?.area === a);
// a lamp waits for its room: its area is not on the plan — it is left out of the counters and of “done” until the room is linked
// (otherwise a three-room apartment would never get “Lights 3/15” to the end). Skipped or not: skipping a lamp of a room that is
// not on the plan used to bring it into the count, so each skip made “of 20” grow by one
export const lampWaits = (p: Pick<Plan, 'rooms' | 'furniture'>, l: PlanLight): boolean =>
  mountedInGarden(p, l) || (!l.placed && !l.with && !!l.area && !areaOnPlan(p, l.area));

export function stepFacts(p: Plan, k: OnboardingStepId): StepFacts {
  let total = 0;
  let ready = 0;
  let started = false;
  let complete = false;
  if (k === 'names') {
    const cells = p.rooms
      .filter(r => !r.solid && Math.abs(area(r.polygon)) >= 1)
      // zoneParts gives parts only to a room that has a zone
      .flatMap((r): Array<Room | RoomZone> => (zoneParts(r) ? [r, r.zone!] : [r]));
    total = cells.length;
    ready = cells.filter(c => c.area).length;
    started = cells.some(c => c.area || c.noArea);
    complete = ready === total;
  } else if (k === 'lights') {
    const L = p.lights.filter(l => !lampWaits(p, l));
    total = L.length;
    ready = L.filter(l => l.placed && !l.draft && !l.skip).length;
    started = p.lights.some(l => l.placed || l.draft || l.skip);
    complete = ready === total;
  } else {
    const items =
      k === 'rect' || k === 'split'
        ? p.rooms
        : k === 'open'
          ? p.openings
          : k === 'furniture'
            ? p.furniture
            : k === 'sensors'
              ? p.sensors
              : k === 'devices'
                ? p.devices || []
                : [];
    total = ready = items.length;
    started = ready > 0;
    complete = ready > 0;
  }
  return {total, ready, started, complete};
}

export function stepStatus(p: Plan, k: OnboardingStepId): PathStepStatus {
  const f = stepFacts(p, k);
  const saved = p.onboarding?.steps?.[k];
  if (k === 'rect') return f.complete ? 'confirmed' : saved === 'in_progress' ? 'in_progress' : 'not_started';
  if (saved === 'confirmed') return f.complete ? 'confirmed' : 'in_progress';
  if (saved === 'deferred') return 'deferred';
  return saved === 'in_progress' || f.started ? 'in_progress' : 'not_started';
}

// The “ready to finish” hint (the button pulses) — only when the step is surely finished: linking and lights have a full task list.
// Windows, doors, walls and furniture are not guessed (the owner: only when certain, not a minimum) — only the photo knows how many there are.
// k: the step the page shows now (body data-wizard), any value.
export function stepReadyToFinish(p: Plan, k: string | undefined): boolean {
  if (k !== 'names' && k !== 'lights') return false;
  const f = stepFacts(p, k);
  return f.total > 0 && f.complete;
}

/** The builder's steps in the order the path takes them (wizard-path.ts MAND, then OPT). */
const BUILDER_STEPS: readonly OnboardingStepId[] = [
  'rect',
  'split',
  'open',
  'names',
  'furniture',
  'lights',
  'devices',
  'sensors',
];

/** A step's status as the statistics name it; a step not begun is left out. */
const NOTE_STATE: Record<PathStepStatus, BuilderStepState | null> = {
  in_progress: 'started',
  confirmed: 'done',
  deferred: 'later',
  not_started: null,
};

/**
 * Where a home stands in the builder, for the statistics (visits.ts 'builder'): the floor shown's steps, and what the whole
 * home holds (every floor's rooms, furniture, lights placed, devices, sensors). Counts only, nothing of what the home is.
 */
export function builderNote(p: Plan, dashboard: boolean | null): BuilderNote {
  const steps: BuilderNote['steps'] = {};
  for (const step of BUILDER_STEPS) {
    const state = NOTE_STATE[stepStatus(p, step)];
    if (state) steps[step] = state;
  }
  const floors = [p, ...(p.storeys ?? [])];
  const counted = (countOf: (floor: (typeof floors)[number]) => number): number =>
    floors.reduce((sum, floor) => sum + countOf(floor), 0);
  return {
    steps,
    dashboard,
    counts: {
      rooms: counted(floor => floor.rooms.length),
      furniture: counted(floor => floor.furniture.length),
      lights: counted(floor => floor.lights.filter(light => light.placed).length),
      devices: counted(floor => (floor.devices ?? []).length),
      sensors: counted(floor => floor.sensors.length),
    },
  };
}

export function recordStep(p: Plan, k: OnboardingStepId, status: OnboardingStatus): void {
  p.onboarding = {...p.onboarding, steps: {...p.onboarding?.steps, [k]: status}};
}

// The first rectangle, clicked on the floor's outer corners, includes the outer and inner walls: about 90% of it is the
// documented living area (flows.ts fitArea). 80% made every length ~12% too long on the four manual walks of 12.12 evening
// (Clarkston: 84.6 m² documented in a 9.8 × 8.9 m outer rectangle, 93%); empty corners are fitted later by the rooms.
export const OUTLINE_LIVING_SHARE = 0.9;
// A scale from a wall is checked against the documented area: rooms off by more than this share are told (flows.ts areaCheck).
// Rooms are drawn loosely and documents round: within it, nothing is said.
export const AREA_CHECK_SHARE = 0.08;
// Without a documented area the outline from the keyboard is 10 × 7 m, the frame “Draw from scratch” shows; a further room 3 × 3 m.
const OUTLINE_WITHOUT_AREA_M = {width: 10, depth: 7};
const ROOM_TYPED_M = {width: 3, depth: 3};
// The typed outline's sides are offered in whole 10 cm (a plan in feet gives its own step).
const OUTLINE_STEP_M = 0.1;
// Its width to depth, as the frame of “Draw from scratch”.
const OUTLINE_ASPECT = 10 / 7;

/**
 * The sizes offered when the outline is typed from the keyboard (metres): a rectangle the documented area fits, as one
 * drawn by eye is sized to (fitArea); with a width already typed, the depth that goes with it. A further room is 3 × 3 m.
 * With `step` every side offered is in whole steps of it, metres.
 */
export function typedOutlineSize(
  docArea: number | undefined,
  {first = true, width, step}: {first?: boolean; width?: number; step?: number} = {},
): {width: number; depth: number} {
  const wholeSteps = (metres: number, size: number): number =>
    Math.max(size, Math.round(metres / size) * size);
  const round = (metres: number): number => wholeSteps(metres, step ?? OUTLINE_STEP_M);
  // without a documented area the sizes are round metres already: only a step asked for rounds them
  const usual = first ? OUTLINE_WITHOUT_AREA_M : ROOM_TYPED_M;
  const roundUsual = (metres: number): number => (step ? round(metres) : metres);
  if (!first || !docArea) return {width: width ?? roundUsual(usual.width), depth: roundUsual(usual.depth)};
  const outlineArea = docArea / OUTLINE_LIVING_SHARE;
  const chosenWidth = width ?? round(Math.sqrt(outlineArea * OUTLINE_ASPECT));
  return {width: chosenWidth, depth: round(outlineArea / chosenWidth)};
}

/**
 * Lights all decided — each placed and confirmed, or skipped — with some skipped: how many were skipped (0 otherwise). The step
 * still counts a skipped light as not done (it may be added later), but the summary should not call a finished step “For later”.
 */
export function lightsSkippedWhenDecided(p: Plan): number {
  const lights = p.lights.filter(l => !lampWaits(p, l) && !l.with);
  const skipped = lights.filter(l => l.skip && !l.placed).length;
  const open = lights.filter(l => (!l.placed || l.draft) && !l.skip).length;
  return skipped && !open ? skipped : 0;
}

/** The step a floor's saved place in the setup (ui.wiz) stands for, the rooms steps (outline aside) and those after them. */
export function setupStepOf(progress: WizardProgress): OnboardingStepId {
  if (progress.sens) return 'sensors';
  if (progress.dev) return 'devices';
  if (progress.lights) return 'lights';
  if (progress.furn) return 'furniture';
  if (progress.names) return 'names';
  if (progress.open) return 'open';
  return 'split';
}

/**
 * Whether a floor's setup is still to do: nothing drawn on it yet, or one of `steps` (the setup's main ones) neither done nor
 * put off. The summary of a floor leads to such a floor next (the walks of 12.12: it led only to an empty one, so a floor the AI
 * had drawn but nobody had set up was never pointed to).
 */
export function setupLeftOn(floor: Plan, steps: readonly OnboardingStepId[]): boolean {
  if (!floor.rooms.length) return true;
  return steps.some(step => {
    const status = stepStatus(floor, step);
    return status !== 'confirmed' && status !== 'deferred';
  });
}
