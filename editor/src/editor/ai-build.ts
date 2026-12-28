// The AI build (the paid "build my home" service; D-063, D-072, D-073, D-074): screens of its own, apart from the editor's tools.
//   start    — the start screen's card: "Build with AI", or the build this browser follows, live (aiStartCard)
//   upload   — the plan photo and a video of the home; the build starts
//   progress — what the build does now, as it happens: each stage with a line on what it works on and a bar, the rooms on the
//              plan as they are read, each room of the video with the furniture found there, the pieces being made, time left
//   review   — the finished home alone, full screen (ai-review.ts), opened by itself when it is ready: pins where something is
//              wrong, words, "All right". Confirmed, the home opens in the editor, theirs to change.
// The address names the page: ?ai=new the upload, ?build=<id> a build; a sign-in or the checkout comes back to it.
// The service is private; the editor talks to its API only (locally the harness's tools/build-server.ts serves this page):
//   GET  <api>/api/health                         answers: the start screen offers the AI build
//   POST <api>/api/uploads …                      the plan photo and the videos in chunks, then the build starts → {id};
//                                                 401 SIGNED_OUT, 402 BALANCE_EMPTY before any byte (ai-upload.ts)
//   GET  <api>/api/builds/<id>                    the status: steps, rooms, what the calls found so far (live), time left
//   GET  <api>/api/builds/<id>/plan | home        the plan as read; the home
//   GET  <api>/api/builds/<id>/photo | shot | frame/<room>   the plan photo; the home in 3D; a frame of a room
//   POST <api>/api/builds/<id>/pin-photo?kind=view|photo   a pin's picture (its bytes) → {file}
//   GET  <api>/api/builds/<id>/owner/<file>       a pin's picture (the owner's, or one the build put on its question)
//   GET  <api>/api/builds/<id>/plan-frame | plan-guesses | plan-zones-lost | plan-missing | plan-windows-unsure |
//        plan-stairs-short                        the plan check's: where the plan lies on the photo, the areas guessed,
//                                                 the zones lost, the rooms missing, the windows the video did not confirm,
//                                                 the staircases read too short
//   GET  <api>/api/builds/<id>/video-questions    the build's questions for the owner, put on the home as pins
//   POST <api>/api/builds/<id>/looking            {at}: the owner is at work on the answer on the way
//   POST <api>/api/builds/<id>/draft              {at: 'plan' | 'final', pins, text}: the pins not sent yet, as they stand
//   POST <api>/api/builds/<id>/answer             {at: 'final', action: 'confirm' | 'correct', text?, pins?}; at the plan
//                                                 check, {at: 'plan', action, text?, pins?, plan}; at the rooms check
//                                                 after the video, {at: 'rooms', action: 'confirm', plan}
//   POST <api>/api/builds/<id>/resume             start a stopped build again
//   POST <api>/api/builds/<id>/feedback           {round, n}: a pin that came back goes to the developer
//   GET  <api>/api/estimate | <api>/api/builds/<id>/estimate   what a build or a round of pins will about take (ai-estimate.ts)
// Accounts (D-088; ai-account.ts): a build is started by a signed-in account with something left of what it bought, is
// charged to it, and is shown only to it (another browser gets 404, as for a build that is not there). A build whose balance
// runs out waits (paused: 'balance') and goes on after a top-up; one whose payments service does not answer waits too
// (paused: 'payments') and goes on by itself. Without the payments service (local work) there are no accounts.
import {t, N, getLang} from '../i18n/i18n.ts';
import {el, esc, find} from './ui.ts';
import {holdFocus} from './keyboard.ts';
import {changedWhen, drawPlan as drawPlanPicture, setHistoryBuilds} from './versions-panel.ts';
import type {HistoryBuild} from './versions-panel.ts';
import {fetchAccountPlans} from './account-plan.ts';
import {factsLine, homeFacts} from './gallery.ts';
import {fillShowcase, showcaseHtml} from './ai-showcase.ts';
import type {HeldFocus} from './keyboard.ts';
import {icon} from './icons.ts';
import {AI_BUILT_PICTURE} from '../gen/ai-start.gen.js';
import {idb} from './idb.ts';
import {readPlan} from '../core/plan-file.ts';
import {NewerPlanError, newerPlanText, PLAN_VERSION} from '../core/plan-format.ts';
import {emptyPlan, migrate} from '../core/plan.ts';
import {
  alignOver,
  backPlace,
  floorOfBuild,
  floorSource,
  fromBuild,
  homeBuiltBy,
  isAsBuilt,
  placeOf,
  placedFloor,
  placedSpot,
  stairsToFloorBelow,
  toBuild,
  withFloorBuilt,
  withSheetFloors,
} from '../core/floor-build.ts';
import type {FloorPlace, SheetFloorBuild} from '../core/floor-build.ts';
import {sheetFloorNaming, sheetLabel} from './storeys-ui.ts';
import {
  lightOnStorey,
  shownStorey,
  storeyAreas,
  storeyAsPlan,
  storeyNext,
  storeysOf,
  withStoreyShown,
} from '../core/storeys.ts';
import {kindName, localRoomName, numberAlike} from '../core/overview.ts';
import {byId} from '../core/catalog.ts';
import {openReview} from './ai-review.ts';
import type {FloorsPick} from './ai-review.ts';
import {
  drawingGaps,
  planCheckNote,
  planWithGuesses,
  readPlanFrame,
  readPlanGuesses,
  readUnsureWindows,
  readZonesLost,
  underlayPlace,
  videoCoverageNote,
} from './ai-plan-check.ts';
import type {PlanFrame, PlanGuess} from './ai-plan-check.ts';
import {isNameArea, roomNameChoices, takeNameLinksOff, withNameLinks} from './ai-name-links.ts';
import {fitPhoto} from './underlay.ts';
import type {HandMovedThing, UnplacedThing} from './ai-review.ts';
import {
  changeCount,
  pinsToSend,
  pinsToRetry,
  isVideoQuestion,
  questionPins,
  readVideoQuestions,
  refreshRetries,
  withoutFixed,
} from './ai-pins.ts';
import {editorPrints, layoutChoiceFrom, markSource, seeFix, showLayout, type LayoutChoice} from './ai-fix.ts';
import {furnitureEdits, takeFinishesRound, takeFurnitureRound} from '../core/ai-fix.ts';
import type {FurnitureRoundTaken} from '../core/ai-fix.ts';
import {syncFurnStrips} from '../core/fixtures.ts';
import {accountReports} from './ai-reports.ts';
import {recordStep} from './wizard-state.ts';
import {parseSearchAi} from './route.ts';
import {noteVisit} from './visits.ts';
import {PLACEABLE, autoPlace, deviceKind} from '../core/devices.ts';
import {autoBindSwitches, deviceSwitches} from '../core/switches.ts';
import {recommend} from '../core/sensors.ts';
import type {EarlierRound, Pin, PinNotes, PinRetry, PinRound, ReportView, VideoQuestion} from './ai-pins.ts';
import {
  accountOffer,
  balanceMeter,
  buyButtonInner,
  ACCOUNT_CHANGED,
  HA_CHECKOUT_RETURN,
  checkoutUrl,
  packagePriceHtml,
  claimPayment,
  claimPaymentSignedOut,
  currentAccount,
  emptyBalanceText,
  emptyStartText,
  packageTermsHtml,
  forgetOldWallet,
  isSignedOut,
  offerPoints,
  pathOf,
  paymentClaimText,
  readReturn,
  refusalText,
  signOut,
  tabOpenedFrom,
  testTopUp,
} from './ai-account.ts';
import type {Account, Offer} from './ai-account.ts';
import {accountBar, openSignIn, pausedCard} from './ai-account-ui.ts';
import type {AccountBar, SignInReason, SignInSheet} from './ai-account-ui.ts';
import {buildEstimate, estimateLine, roundEstimate, roundSize} from './ai-estimate.ts';
import {totalSeconds, videoConcern, videoConcernText, videosFacts} from './video-note.ts';
import {
  FEW_PHOTOS,
  MOST_PHOTOS,
  MOST_VIDEOS,
  PLAN_ACCEPT,
  isPlanFile,
  showable,
  sortMedia,
} from './media-files.ts';
import type {VideoConcern} from './video-note.ts';
import {UploadFailed, browserTransport, uploadBuild} from './ai-upload.ts';
import {isPdfFile, openPagePicker, pagePlanFile, splitPlanPdf} from './plan-pages.ts';
import type {PlanPages} from './plan-pages.ts';
import type {UploadArea, UploadJob, UploadLight} from './ai-upload.ts';
import type {Estimate, RoundSize} from './ai-estimate.ts';
import type {ContentPrints, HaDevice, Outline, Plan, PlanLight, PlanSource, Vector} from '../core/types.ts';
import type {Editor, EditorFlows} from './editor-types.ts';
import type {AiPage} from './route.ts';

// ---------- what the service answers ----------
// The service is ours (the harness's build server writes its answers as the API above says): its answers are read as these
// types, not checked field by field; the code minds the fields that can be missing, as it always did.

/**
 * A step of the build as its status lists it (the harness's tools/steps.ts): its state, its usual time and the time it still
 * needs.
 */
interface BuildStep {
  name: string;
  state: string;
  typical?: number;
  left?: number;
}

/**
 * A room of the video: its name on the plan once matched, else its guess in English; left out (not on the plan), waiting for
 * the plan, done; it has a frame to show; how many pieces were found there.
 */
interface VideoRoom {
  id: string;
  name?: string;
  guess?: string;
  left?: boolean;
  waits?: boolean;
  done?: boolean;
  frame?: boolean;
  pieces?: number;
}

/** A piece of furniture as the build lists it: its catalog type or model, the call's words, its room, how it is made, its state. */
interface BuildPiece {
  id?: string;
  room?: string;
  type?: string;
  model?: string;
  label: string;
  how?: string;
  state?: string;
}

/** The plan call at work: its round (above 0: fixing what our code found), thinking or writing, the rooms and openings found. */
interface PlanCall {
  round: number;
  phase?: string;
  rooms: string[];
  openings?: number;
}

/** A room's call at work: thinking, writing or done, and the pieces written so far. */
interface RoomCall {
  phase?: string;
  pieces: BuildPiece[];
}

/** What the calls have found so far (live): the plan, each room's call, the pieces being made and made, the rooms checked. */
interface BuildLive {
  plan?: PlanCall;
  rooms?: Record<string, RoomCall>;
  making?: BuildPiece[];
  made?: BuildPiece[];
  work?: BuildPiece[];
  madeCount?: number;
  checking?: string[];
  checked?: string[];
}

/** A build's status (GET /api/builds/<id>). A status made here after a failure has only steps, rooms, has and the error. */
interface BuildStatus {
  layoutFix?: LayoutChoice;
  id?: string;
  steps: BuildStep[];
  rooms: VideoRoom[];
  /**
   * How many of the video's frames the service can show while the build looks for its rooms (…/video-frame/:n); none from
   * a service from before, or once the rooms are found.
   */
  videoFrames?: number;
  /** What the service has to show: the plan as read, the plan photo, the home in 3D. */
  has: {plan?: boolean; photo?: boolean; shot?: boolean};
  /** The checkpoint the build waits at ('final': the owner's review). */
  waiting?: string | null;
  revising?: boolean;
  alive?: boolean;
  error?: string;
  /** The error is in our code, not in the files. */
  ourCode?: boolean;
  /**
   * The build waits: for a top-up ('balance'), for the payments service to answer ('payments'), or for us to top up the
   * AI it runs on ('service': our credit is out, it goes on by itself).
   */
  paused?: 'balance' | 'payments' | 'service' | null;
  /** The build waits in the service's queue: its place (1: next) and about how many seconds until it starts. */
  queued?: {position: number; wait: number} | null;
  /**
   * The plan draws more than one floor: the build stopped after reading it, before the rest (one floor is built for now).
   * The page asks for a plan of one floor.
   */
  severalFloors?: PlanFloors | null;
  /** The sheet of several floors split into a build for each floor, the lowest first. */
  floorBuilds?: SheetFloorBuild[] | null;
  /** This build is one floor of a sheet of several. */
  floorOf?: FloorOf | null;
  /**
   * The sheet came with a video of the whole house: each floor is read as its plan alone and then asks for its own floor's
   * video (on the sheet's build and on a floor's build until its video is added).
   */
  videoAfterPlan?: boolean;
  /** Its home was opened. */
  finished?: boolean;
  /** Seconds left. */
  eta?: number | null;
  /** How far the whole build is, 0–1. */
  share?: number;
  live?: BuildLive;
  lastRound?: PinRound | null;
  rounds?: PinRound[];
  /** The plan check's readings the owner asked to change, oldest first: the next reading lists their pins as asked earlier. */
  planRounds?: EarlierRound[];
  /** The pins sent to the developer and where each stands (D-129); a service from before says nothing. */
  reports?: ReportView[];
  /** The things it could not place clear, each with one phrase in the owner's language. */
  unplaced?: UnplacedThing[];
  /** The build stopped on the files themselves (D-117): which, said in words with a way to upload others. */
  fileProblem?: 'plan' | 'photos' | 'video' | 'rooms' | null;
  /** What the home is built from (D-117); a service from before photos says nothing: a video. */
  input?: 'video' | 'photos' | 'both';
  /**
   * When the user's photos and videos were deleted (ISO), 30 days after the build's last activity, as the privacy page says;
   * null while they are kept. A build that stops on its files after that stopped because they are gone, not broken.
   */
  mediaDeleted?: string | null;
  /**
   * A new version of the home offered in the review (the service's offer.ts): not answered yet, taken, or the owner kept
   * theirs; a service from before says nothing.
   */
  offer?: 'open' | 'taken' | 'kept' | null;
  /**
   * A free reading of the plan (the free first step): being read and checked, or ready (the plan is the build's home, and a
   * video added with a package takes it on to the furniture); how many more times the owner may have it read again with
   * pins. None for any other build, or from a service from before.
   */
  free?: {state: 'reading' | 'ready'; roundsLeft: number} | null;
}

/** How many floors the plan draws, and their labels as written on it (empty when none is). */
interface PlanFloors {
  count: number;
  labels: string[];
  /** Where each floor is on the sheet (shares of the photo), the lowest first: each floor is then built on its own. */
  boxes?: {label: string; left: number; top: number; right: number; bottom: number}[];
}

/** A build that is one floor of a sheet of several: the sheet's build, its place (the lowest 0), every floor's label. */
interface FloorOf {
  parent: string;
  index: number;
  label: string;
  labels: string[];
}

/** A sheet's floors are built each on its own when the service found where each is drawn. */
const floorsSplit = (floors: PlanFloors | null | undefined): boolean =>
  !!floors?.boxes && floors.boxes.length === floors.count;

/** A floor's build of a sheet: the sheet's build's id and the floor's place, from 1 (the service's tools/floor-builds.ts). */
const floorBuildId = (parent: string, index: number): string => `${parent}-f${index + 1}`;

/** A failed answer says why in {error}. */
interface ServiceError {
  error?: string;
}

/**
 * Our server does not answer for now: a restart, the machine rebooting, the tunnel down. Cloudflare answers for it with a
 * 5xx of its own (530 when the tunnel is down), and Home Assistant's proxy with SERVICE_UNREACHABLE. The build itself is
 * not lost (the server goes on with it once it is back), so the page says so and keeps asking instead of "The build
 * stopped" (the owner, 2026-12-18).
 */
export class ServiceAway extends Error {
  constructor() {
    super('SERVICE_AWAY');
  }
}

/** The answers that mean our server is away rather than that it refused: a gateway's 502–504 and Cloudflare's 520–530. */
export function serviceAwayStatus(status: number, error: string | undefined): boolean {
  if (error === 'SERVICE_UNREACHABLE') return true;
  return (status >= 502 && status <= 504) || (status >= 520 && status <= 530);
}

/** A request that failed because our server is away (failureOf, or no network to it in getJson). */
export function isServiceAway(error: unknown): boolean {
  return error instanceof ServiceAway;
}

/** What the owner sees as a stage, and its state now. */
interface Stage {
  key: 'plan' | 'rooms' | 'furniture' | 'assembly' | 'final';
  steps: string[];
  label: string;
  note: string;
}
// 'stopped': the plan stage of a build that stopped on a plan of several floors (it goes no further).
type StageState = 'todo' | 'ask' | 'running' | 'done' | 'stopped';

/** The plan as read: its outline and what it holds. */
interface PlanRead {
  svg: string;
  rooms: number;
  openings: number;
}

/** The owner's notes as this browser keeps them (saveNotes). */
interface SavedNotes {
  pins?: unknown;
  text?: string;
}

/** The plan check's notes as this browser keeps them (savePlanNotes): with the plan as read they were put on (its file). */
interface SavedPlanNotes extends SavedNotes {
  reading?: string;
}

/** The files chosen for a build: the plan photo, the videos and the photos of the rooms (D-117). */
interface ChosenFiles {
  plan: File | null;
  videos: File[];
  photos: File[];
}

const noFiles = (): ChosenFiles => ({plan: null, videos: [], photos: []});

/** Whether two lists hold the same files in the same order. */
const sameList = (a: File[], b: File[]): boolean =>
  a.length === b.length && a.every((file, i) => file === b[i]);

/** Whether two choices are the same files: an upload stopped midway goes on only with the files it started with. */
function sameFiles(a: ChosenFiles, b: ChosenFiles): boolean {
  return a.plan === b.plan && sameList(a.videos, b.videos) && sameList(a.photos, b.photos);
}

/** Whether the rooms are chosen: a video, photos, or both. */
/** The owner's Home Assistant areas, as the build is told them (D-136): each its id and name. */
const haAreas = (ed: Editor, floor: string | null = null): UploadArea[] => {
  const floors = ed.ha.floors?.() ?? [];
  const areas = floor ? storeyAreas(withStoreyShown(ed.plan, floor), ed.ha.areas()) : ed.ha.areas();
  return areas.map(area => {
    // its Home Assistant floor: a sheet of several floors gives each floor's build its own floor's areas
    const haFloor = floors.find(each => each.floor_id === area.floor_id);
    const floorOf = haFloor
      ? {floor: {name: haFloor.name, ...(haFloor.level === null ? {} : {level: haFloor.level})}}
      : {};
    return {id: area.area_id, name: area.name, ...floorOf};
  });
};
// The owner's lights as the Lights step lists them (a group whose lamps are listed and a wall switch's backlight are left out, as ha.ts haPlanLights does),
// with their devices (D-137).
const haLights = (ed: Editor, floor: string | null = null): UploadLight[] => {
  const all = ed.ha.lights();
  const listed = new Set(all.map(light => light.entity));
  // a floor of a home of several: the lights the Lights step offers on it (core/storeys.ts lightOnStorey)
  const home = floor ? withStoreyShown(ed.plan, floor) : null;
  return all
    .filter(light => !light.members?.some(member => listed.has(member)))
    .filter(light => !light.backlight)
    .filter(light => !home || lightOnStorey(home, light))
    .map(light => {
      const device = ed.ha.deviceOf?.(light.entity);
      return {id: light.id, name: light.name, area: light.area, ...(device ? {device} : {})};
    });
};
// What the first package is paid for, three lines under its card's title (the owner, 2026-11-17): we build the home, in Home
// Assistant it comes linked, and it stays the owner's with nothing more to pay to keep and use it. On our site the second line is the 3D home
// itself, as there is nothing to link there.
function offerPointsHtml(inHa: boolean): string {
  const points: [string, string][] = [
    [
      'house',
      t('We build your home for you: rooms, windows, doors and furniture, from a plan and a quick video.'),
    ],
    inHa
      ? [
          'bulb',
          t(
            'In Home Assistant it comes linked: lights, curtains, air conditioners and readings in their rooms.',
          ),
        ]
      : ['box', t('Your home in 3D, to keep or share.')],
    ['check', t('It stays yours for good: nothing more to pay to keep and use it.')],
  ];
  return offerPoints(points);
}
// The owner's devices the model shows (air conditioners, covers, door and window sensors), as the Devices step lists them.
const haDevices = (ed: Editor): HaDevice[] =>
  (ed.ha.devices?.() || []).filter(device => PLACEABLE.has(deviceKind(device, ed.ha.entity(device.entity))));
// The HA lights of the plan the Lights step is about: the owner's, not skipped; on a floor of a home of several, the ones it
// offers on that floor.
const lightsToPlace = (ed: Editor): PlanLight[] =>
  ed.plan.lights.filter(light => light.entity && !light.skip && lightOnStorey(ed.plan, light));
const haveRooms = (files: ChosenFiles): boolean => files.videos.length > 0 || files.photos.length > 0;

/** The AI build over the editor (openAiBuild). */
export interface AiBuildScreen {
  close(): void;
}

// What went wrong, in the words of the Error that fetch, JSON or the service threw.
// a home of a newer format than this editor reads (the service was updated before this Home Twin): the user is told to update
/** Whether an answer was refused because the build no longer waits there (it went on): the build server's words for it. */
export function buildMovedOn(error: unknown): boolean {
  return /not waiting|waits at/.test(messageOf(error));
}

const messageOf = (error: unknown): string =>
  error instanceof NewerPlanError ? newerPlanText() : (error as Error).message;

/** Why the service refused an upload, in the owner's language where the reason is known; else the service's own words. */
function refusedText(failure: UploadFailed): string {
  if (failure.code === 'SERVICE_PAUSED')
    return t('Sorry, something went wrong on our side. Give us a little time: we are fixing it.');
  if (failure.code === 'TOO_BIG')
    return t('a file is too big: a video up to 2 GB, a photo up to 40 MB, the plan up to 50 MB');
  if (failure.code === 'TOO_MANY')
    return t('too many files: up to {0} videos and {1} photos', MOST_VIDEOS, MOST_PHOTOS);
  if (failure.code === 'FILES') return t('add the floor plan and a video or photos of your home');
  return failure.message;
}
/** The card of a build waiting in the service's queue: its place and about when it starts. */
function queuedCard(queued: {position: number; wait: number}): {key: string; html: string} {
  const minutes = Math.max(1, Math.ceil(queued.wait / 60));
  return {
    key: `queued:${queued.position}:${minutes}`,
    html: `<div class="aib-card">
      <span class="aib-card-ic">${icon('clock', 20)}</span>
      <span class="aib-card-text"><b>${esc(t('Place in the queue: {0}', queued.position))}</b><small>${esc(t('It starts in about {0} min. You can close this page.', minutes))}</small></span></div>`,
  };
}

// A meter's bar is its one child (<i class="aib-meter"><i></i></i>).
const barOf = (meter: HTMLElement): HTMLElement => meter.firstChild as HTMLElement;
// The element an event is on: a click lands on an element.
const targetOf = (e: Event): Element => e.target as Element;

const POLL_MS = 2000;
/** How often, at most, the page tells a build waiting on the way that its owner is at work on the answer, ms. */
const LOOKING_SAY_MS = 30 * 1000;
/** How long after the owner's last change to the pins the page sends them to the build as a draft, ms. */
const DRAFT_SAY_MS = 5 * 1000;
/**
 * How long an answer on the way (the plan, the room names) hides the question it answered, ms: the build takes it within a
 * second; asked there again later (the plan read again), it is a new question, which a page in the background may never
 * see the build leave in between.
 */
const ANSWER_TAKEN_MS = 10 * 1000;
// The start screen asks how the account's builds are going this often while one is at work, and rarely while none is (one may
// be started on another device).
const START_POLL_MS = 3000;
const START_IDLE_POLL_MS = 60_000;
// The balance is asked again every this many polls of a build's status (it changes as the build spends), and at once
// when the build starts or stops waiting.
const POLLS_PER_ACCOUNT = 5;
// The upload page asks the account again this often while the payments service does not answer.
const ACCOUNT_RETRY_MS = 10_000;
const NOTES = 'home-twin-editor:ai-notes:';
// The build this browser started or opened last: the start screen shows how it goes until its home is opened.
const FOLLOWED = 'home-twin-editor:ai-build';
// A step works for minutes between the things it finds: meanwhile what it does is named in turn, a new line this often.
const PHRASE_SECONDS = 5;
// The review asks for the round's estimate once the pins have stopped changing for this long.
const ROUND_ESTIMATE_WAIT_MS = 400;

// What the owner sees as stages; each is a few of the build's own steps (the harness's tools/steps.ts). The plan runs beside
// the rooms, so two stages can run at once.
const STAGES: Stage[] = [
  {
    key: 'plan',
    steps: ['plan'],
    label: N('Reading the plan'),
    note: N('Rooms, doors and windows from the photo'),
  },
  {
    key: 'rooms',
    steps: ['split', 'frames', 'recon', 'rooms'],
    label: N('Rooms from the video'),
    note: N('The size of each room and what stands there'),
  },
  {
    key: 'furniture',
    steps: ['bind', 'ours', 'parts', 'colours'],
    label: N('Furniture'),
    note: N('The shape and colour of each piece'),
  },
  {
    key: 'assembly',
    steps: ['assemble', 'check', 'light', 'guard'],
    label: N('Assembly'),
    note: N('Everything in its place, then checked'),
  },
  {
    key: 'final',
    steps: ['shot', 'report'],
    label: N('Final check'),
    note: N('A last look over the whole home'),
  },
];
// The steps that have lines of their own, and the plan call fixing its plan.
type PhraseStep =
  | 'plan'
  | 'planFix'
  | 'split'
  | 'frames'
  | 'recon'
  | 'rooms'
  | 'bind'
  | 'ours'
  | 'parts'
  | 'colours'
  | 'assemble'
  | 'check'
  | 'light'
  | 'revise'
  | 'shot'
  | 'report';
// What each step does while it has nothing new to show, named in turn: each line true of that step (a dry word now and then).
const PHRASES: Record<PhraseStep, string[]> = {
  plan: [
    N('Looking at the drawing'),
    N('Finding the outer walls'),
    N('Finding the rooms'),
    N('Finding the doors and windows'),
    N('Seeing which way the doors open'),
    N('Reading the written sizes'),
    N('Squinting at the small print'),
    N('Working out the scale'),
  ],
  // The plan call again, with what our code found wrong in its plan.
  planFix: [
    N('Checking that the walls meet'),
    N('Setting each window on its wall'),
    N('Double-checking the plan'),
  ],
  split: [
    N('Finding the rooms in your video'),
    N('Watching each second of the video'),
    N('Noting where each room ends'),
    N('Leaving the street and stairs out'),
    N('Telling the hallway from the kitchen'),
    N('No skipping: every second counts'),
  ],
  frames: [
    N('Picking the sharpest frames'),
    N('Dropping blurred and dark frames'),
    N('A few good frames for each room'),
    N('Your best angles only'),
  ],
  recon: [
    N('Measuring the rooms in 3D'),
    N('Rebuilding each room in 3D'),
    N('Working out where the camera stood'),
    N("Working out your lens's angle"),
    N('No tape measure: we use the frames'),
  ],
  rooms: [
    N('Looking at each room'),
    N('Lettering the walls A to D'),
    N('Noting the doors and windows'),
    N('Noting the floor and the walls'),
    N('Listing what stands where'),
    N('Sizing up the furniture'),
    N('Counting the chairs'),
  ],
  bind: [
    N('Matching the rooms to the plan'),
    N('Finding each room on the plan'),
    N('Matching walls by doors and windows'),
    N('Turning each room the right way'),
    N('The video meets the drawing'),
  ],
  ours: [
    N('Choosing the furniture'),
    N('Looking for each piece in our catalog'),
    N('Comparing shapes with our models'),
    N('Finding look-alikes'),
  ],
  parts: [
    N('Making the rest from parts'),
    N('Comparing each render to the frame'),
    N('Fixing what does not look alike'),
    N('Board by board, leg by leg'),
  ],
  colours: [
    N('Measuring the colours'),
    N('Taking the colours from the frames'),
    N('Telling beige from cream'),
  ],
  assemble: [
    N('Putting everything in its place'),
    N('Setting each piece along its wall'),
    N('Placing things as the video shows'),
    N('Keeping the doorways clear'),
    N('Moving furniture, no movers needed'),
  ],
  check: [
    N('Second look at every room'),
    N('Drawing each room from above'),
    N('Comparing the drawing with the video'),
    N('Moving what stands out of place'),
    N('Checking the fixes landed'),
    N('Picking on the details'),
  ],
  revise: [
    N('Making your changes'),
    N('Reading your pins'),
    N('Moving things as you asked'),
    N('Checking the changes landed'),
  ],
  light: [
    N('Hanging the lamps from your video'),
    N('Putting each lamp where you showed it'),
    N('Switching the lamps on'),
  ],
  shot: [N('Taking pictures of your home'), N('Opening your home in the editor'), N('Finding a good angle')],
  report: [
    N('Final touches'),
    N('Checking the whole home once more'),
    N('Checking nothing blocks a doorway'),
    N('Counting what was built'),
  ],
};
// What is wrong with the files a build stopped on (D-117), in the owner's words.
const FILE_PROBLEMS: Record<NonNullable<BuildStatus['fileProblem']>, string> = {
  plan: N('The floor plan cannot be opened. Upload it again as a photo, a scan or a PDF.'),
  photos: N('None of the photos can be opened. Upload them again as JPEG, PNG or HEIC.'),
  video: N('The video cannot be opened. It may be damaged: upload it again, or add photos instead.'),
  rooms: N('No room of a home was found in your video or photos. Upload a video or photos of the rooms.'),
};
// A build whose photos and videos are no longer kept (removed on request, or 30 days after the build's last activity, as the
// privacy page says), and that needs them for its next steps. It names no time: either way, they are to be uploaded again.
const MEDIA_DELETED_LINE = N(
  'The photos and videos of this build are no longer kept. Upload them again to build your home.',
);
// A build from photos only (D-117) says so where a build from video speaks of the video: each line here stands for the one
// it is keyed by.
const PHOTO_WORDS: Record<string, string> = {
  'Rooms from the video': N('Rooms from the photos'),
  'Rooms from your video': N('Rooms from your photos'),
  'Watching your video': N('Looking at your photos'),
  'The video meets the drawing': N('The photos meet the drawing'),
  'Placing things as the video shows': N('Placing things as the photos show'),
  'Comparing the drawing with the video': N('Comparing the drawing with the photos'),
  'Hanging the lamps from your video': N('Hanging the lamps from your photos'),
  'Your plan is next: first the video is cut into rooms': N(
    'Your plan is next: first the photos are sorted by room',
  ),
};
// What the split and frames steps do, for photos: they sort the photos by room and take them as they are.
const PHOTO_PHRASES: Partial<Record<PhraseStep, string[]>> = {
  split: [
    N('Sorting your photos by room'),
    N('Finding the same room in different photos'),
    N('Leaving the street and stairs out'),
    N('Telling the hallway from the kitchen'),
  ],
  frames: [N('Getting the photos ready'), N('Turning each photo upright')],
};
// Under a room's card while its call works, each card in its own turn.
const ROOM_PHRASES = [N('Looking…'), N('Walls, doors, windows…'), N('Listing the furniture…')];

// A room of the video: its name on the plan once matched (read off the plan, often in English), else what its guess in English
// ("rear terrace") is — in the owner's language either way.
const roomName = (room: Pick<VideoRoom, 'name' | 'guess'>): string =>
  room.name ? (getLang() === 'en' ? room.name : localRoomName(room.name, t)) : kindName(room.guess, t);

// Each room of the video by its id, named (roomName); two that would read the same are numbered in video order.
// Looked up by a room that may be missing (an id the status does not list yet).
function videoRoomNames(rooms: VideoRoom[]): Map<string | undefined, string> {
  const names = numberAlike(rooms.map(roomName));
  return new Map(rooms.map((room, index) => [room.id, names[index]]));
}

// A piece of furniture as the build lists it ({type, model?, label}): our catalog's name in the owner's language when the room
// call matched it to one, else the call's own words.
function pieceName(piece: BuildPiece): string {
  const model = byId(piece.type) || (piece.model ? byId(piece.model) : null);
  return model ? t(model.name).replace(/­/g, '') : piece.label;
}

/** What the service that answers here does besides the AI build. */
export interface ServiceSkills {
  /** It draws the user's own models from photos (custom-models.ts); an older one does not. */
  models: boolean;
}

/** The AI build's service, where one answers: only then does the start screen offer it; null: none here. */
export async function aiService(api = ''): Promise<ServiceSkills | null> {
  try {
    const res = await fetch(`${api}/api/health`, {cache: 'no-store'});
    if (!res.ok) return null;
    const health = (await res.json()) as {ok?: unknown; models?: unknown};
    return health.ok === true ? {models: health.models === true} : null;
  } catch {
    return null;
  }
}

// ---------- the files chosen for a build, kept while the browser is away ----------

// A provider's sign-in and the checkout leave the page: the files chosen are kept here meanwhile, and are back on the upload
// page when the browser returns — with whether the build is to start once signed in (the sign-in came from its button).
const CHOSEN_FILES = 'ai-build:chosen-files';

/** The files kept while the browser was away, and whether the build starts once the owner is signed in. */
interface KeptFiles extends ChosenFiles {
  startWhenSignedIn: boolean;
}

/** The files chosen, kept until the upload page opens again; nothing is kept when none are chosen. */
async function keepChosen(files: ChosenFiles, startWhenSignedIn = false): Promise<void> {
  if (!files.plan && !haveRooms(files)) return;
  await idb('put', CHOSEN_FILES, {
    plan: files.plan,
    videos: files.videos,
    photos: files.photos,
    startWhenSignedIn,
  });
}

/** The files kept before the browser left, taken out of the store (they are kept only once); null when there are none. */
async function takeChosen(): Promise<KeptFiles | null> {
  try {
    const saved = await idb('get', CHOSEN_FILES);
    if (!saved) return null;
    await idb('del', CHOSEN_FILES);
    const fields = saved as {plan?: unknown; videos?: unknown; photos?: unknown; startWhenSignedIn?: unknown};
    const plan = fields.plan instanceof File ? fields.plan : null;
    const filesIn = (list: unknown): File[] =>
      Array.isArray(list) ? list.filter(file => file instanceof File) : [];
    return {
      plan,
      videos: filesIn(fields.videos),
      photos: filesIn(fields.photos),
      startWhenSignedIn: fields.startWhenSignedIn === true,
    };
  } catch {
    return null;
  }
}

// ---------- the account's builds, offered on a browser that follows none ----------

// The builds whose finished home this browser has shown: a finished build is offered only to a browser that never showed it.
const SEEN_BUILDS = 'home-twin-editor:ai-builds-seen';
// At most this many are remembered (the oldest go first).
const SEEN_BUILDS_KEPT = 50;

function seenBuilds(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SEEN_BUILDS) || '[]');
    const ids = Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : [];
    return new Set(ids);
  } catch {
    return new Set();
  }
}

function markSeen(id: string): void {
  const ids = [...seenBuilds()].filter(seen => seen !== id);
  ids.push(id);
  try {
    localStorage.setItem(SEEN_BUILDS, JSON.stringify(ids.slice(-SEEN_BUILDS_KEPT)));
  } catch {}
}

/**
 * When a build was started, ms, read from its id: the editor names a build home-<the time in base 36> (the status has no
 * time of its own); null for an id named otherwise.
 */
export function buildStartedAt(id: string | undefined): number | null {
  const match = /^home-([0-9a-z]+)$/.exec(id || '');
  if (!match) return null;
  const time = parseInt(match[1], 36);
  return Number.isFinite(time) ? time : null;
}

/**
 * The account's builds to offer on the start screen, newest first: those not finished, and a finished one only if this
 * browser never showed its home. Builds whose time is not known keep the service's order, after the others.
 */
export function offeredBuilds<
  Status extends {
    id?: string;
    finished?: boolean;
    severalFloors?: PlanFloors | null;
    floorBuilds?: unknown[] | null;
  },
>(builds: Status[], seen: Set<string>): Status[] {
  // A build stopped on a plan of several floors goes no further: offered, like a finished one, only until it was shown here.
  const ended = (build: Status): boolean => !!build.finished || !!build.severalFloors;
  // A sheet split into a build for each floor is not offered: its floors are, each its own build (the sheet's card said
  // "We build one floor for now" while its floors were being built).
  const split = (build: Status): boolean => !!build.floorBuilds?.length;
  const offered = builds.filter(build => !split(build) && (!ended(build) || !seen.has(build.id || '')));
  const timed = offered.filter(build => buildStartedAt(build.id) !== null);
  const untimed = offered.filter(build => buildStartedAt(build.id) === null);
  timed.sort((a, b) => (buildStartedAt(b.id) || 0) - (buildStartedAt(a.id) || 0));
  return [...timed, ...untimed];
}

// ---------- the build this browser follows ----------

function followedBuild(): string | null {
  try {
    return localStorage.getItem(FOLLOWED);
  } catch {
    return null;
  }
}

function follow(id: string | null): void {
  try {
    if (id) localStorage.setItem(FOLLOWED, id);
    else localStorage.removeItem(FOLLOWED);
  } catch {}
  if (id) markTouched(id);
}

// When this browser last opened each build: the start screen shows the plan or the build, whichever was touched last.
const BUILDS_TOUCHED = 'home-twin-editor:ai-builds-touched';
const BUILDS_TOUCHED_KEPT = 30;

function buildsTouched(): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(BUILDS_TOUCHED) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(
      Object.entries(saved).filter((entry): entry is [string, number] => typeof entry[1] === 'number'),
    );
  } catch {
    return {};
  }
}

function markTouched(id: string): void {
  const touched = {...buildsTouched(), [id]: Date.now()};
  const kept = Object.entries(touched)
    .sort((a, b) => b[1] - a[1])
    .slice(0, BUILDS_TOUCHED_KEPT);
  try {
    localStorage.setItem(BUILDS_TOUCHED, JSON.stringify(Object.fromEntries(kept)));
  } catch {}
}

/**
 * Whether the start screen shows the build rather than your plan in "Continue": a build waiting for your review whose home is
 * the plan open, as it was taken (you left in the middle of the review: in Home Assistant the review takes the home as your
 * plan, which then counts as touched later than the build, so "Continue" opened the editor instead of the pins — the owner,
 * 2026-11-21); otherwise the one touched last. A plan you changed by hand since it was taken is yours, and wins as before.
 */
export function buildWinsOverPlan({
  status,
  touchedAt,
  planAt,
  source,
  prints,
}: {
  status: Pick<BuildStatus, 'id' | 'waiting' | 'finished'>;
  touchedAt: number;
  planAt: number;
  source: PlanSource | null | undefined;
  prints: ContentPrints;
}): boolean {
  const inReview = status.waiting === 'final' && !status.finished;
  const planIsItsHome =
    !!source && source.build === status.id && JSON.stringify(source.prints) === JSON.stringify(prints);
  if (inReview && planIsItsHome) return true;
  return touchedAt > planAt;
}

/** When a build was touched last: started, or opened in this browser since. */
export function buildTouchedAt(id: string | undefined, opened: Record<string, number>): number {
  return Math.max(buildStartedAt(id) || 0, (id && opened[id]) || 0);
}

// ---------- reading a status ----------

function stageState(status: BuildStatus | null | undefined, stage: Stage): StageState {
  if (!status?.steps?.length) return 'todo';
  if (status.severalFloors && stage.key === 'plan')
    return floorsSplit(status.severalFloors) ? 'done' : 'stopped';
  if (status.waiting === 'final' && stage.key === 'final') return 'ask';
  if (status.waiting === 'rooms' && stage.key === 'rooms') return 'ask';
  if (status.waiting === 'plan' && stage.key === 'plan') return 'ask';
  if (status.revising && (stage.key === 'assembly' || stage.key === 'final'))
    return stage.key === 'assembly' ? 'running' : 'todo';
  const states = stage.steps.map(name => status.steps.find(x => x.name === name)?.state || 'todo');
  if (states.some(x => x === 'running')) return 'running';
  if (states.every(x => x === 'done')) return 'done';
  if (states.some(x => x === 'done') && status.alive && !status.error) return 'running';
  return 'todo';
}

// The stage the build is busiest with: the last one running (the plan runs beside the rooms).
function currentStage(status: BuildStatus): Stage {
  const running = STAGES.filter(stage => stageState(status, stage) === 'running');
  // STAGES is not empty.
  return running.at(-1) || STAGES.find(stage => stageState(status, stage) !== 'done') || STAGES.at(-1)!;
}

// How far a stage is, by its steps' usual time and the time they still need (the build server's estimate).
function stageShare(status: BuildStatus, stage: Stage): number {
  const steps = status.steps.filter(x => stage.steps.includes(x.name));
  const typical = steps.reduce((sum, x) => sum + (x.typical || 0), 0);
  const left = steps.reduce((sum, x) => sum + (x.left || 0), 0);
  return typical ? Math.max(0.03, Math.min(0.97, 1 - left / typical)) : 0;
}

function etaText(seconds: number | null | undefined): string {
  if (seconds == null) return '';
  if (seconds < 40) return t('Almost done');
  const minutes = Math.max(1, Math.round(seconds / 60));
  return t('About {0, plural, one {# minute} other {# minutes}} left', minutes);
}

const percent = (share: number): string => `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%`;

/** A small outline of the plan's rooms, north up. */
function planSvg(plan: Plan): string {
  const rings = plan.rooms.filter(room => !room.solid).map(room => room.polygon);
  const xs = rings.flat().map(p => p[0]);
  const ys = rings.flat().map(p => p[1]);
  const x0 = Math.min(...xs);
  const y1 = Math.max(...ys);
  const w = Math.max(...xs) - x0;
  const h = y1 - Math.min(...ys);
  const d = (ring: Outline): string =>
    'M' + ring.map(([x, y]) => `${(x - x0).toFixed(2)} ${(y1 - y).toFixed(2)}`).join('L') + 'Z';
  return `<svg viewBox="-.3 -.3 ${(w + 0.6).toFixed(2)} ${(h + 0.6).toFixed(2)}" aria-hidden="true">${rings.map(r => `<path d="${d(r)}"/>`).join('')}</svg>`;
}

/**
 * Which room's stretches of the video each room holds once the owner has linked the rooms in "Link rooms": the stretches go
 * with the Home Assistant area (the build moves them so when it takes the answer), so the frame shown in a room is the one
 * it will be furnished from. A room that took an area's stretches and gave none of its own (its area changed) gives its own
 * to a room that gave its stretches away and took none, in order, as the build does; a room that gave its own away and took
 * none holds none. Each room of `now` maps to the room whose frame it shows.
 */
export function framesAfterLinks(shown: Pick<Plan, 'rooms'>, now: Pick<Plan, 'rooms'>): Map<string, string> {
  const areaOf = (plan: Pick<Plan, 'rooms'>, roomId: string): string | null =>
    plan.rooms.find(room => room.id === roomId)?.area ?? null;
  // From the room that held an area when the check opened to the room that holds it now.
  const moves = new Map<string, string>();
  for (const room of shown.rooms) {
    if (!room.area) continue;
    const holder = now.rooms.find(each => each.area === room.area || each.zone?.area === room.area);
    if (holder && holder.id !== room.id) moves.set(room.id, holder.id);
  }
  const taken = new Set(moves.values());
  const takers = [...taken].filter(
    roomId => !moves.has(roomId) && areaOf(shown, roomId) !== areaOf(now, roomId),
  );
  const givers = [...moves.keys()].filter(
    roomId => !taken.has(roomId) && now.rooms.some(room => room.id === roomId),
  );
  for (const [k, taker] of takers.entries()) {
    const giver = givers[k];
    if (giver) moves.set(taker, giver);
  }
  const source = new Map<string, string>();
  for (const room of now.rooms) {
    if (!moves.has(room.id)) source.set(room.id, room.id);
  }
  for (const [from, to] of moves) {
    if (!source.has(to) || source.get(to) === to) source.set(to, from);
  }
  return source;
}

// ---------- the start screen's card ----------

/** What the start screen says of a build: its state, a title and a short note. */
interface BuildCardText {
  state: 'ready' | 'stopped' | 'running' | 'done';
  title: string;
  note: string;
}

function buildCardText(status: BuildStatus): BuildCardText {
  // A free reading: the plan ready to take, or waiting for the owner's check, which it does for as long as they need.
  if (status.free?.state === 'ready') {
    return {
      state: 'ready',
      title: t('Your plan is ready'),
      note: t('Add a video, and the AI puts in your furniture where it stands.'),
    };
  }
  if (status.free && status.waiting === 'plan' && !status.error) {
    return {state: 'ready', title: t('Check the plan'), note: t('Your plan waits for you.')};
  }
  if (status.finished) {
    return {
      state: 'done',
      title: t('Your home is ready'),
      note: t('It opens in the editor: everything stays changeable.'),
    };
  }
  if (status.waiting === 'final') {
    return {
      state: 'ready',
      title: t('Your home is ready'),
      note: t('Look at it in 3D and say what to change.'),
    };
  }
  if (status.severalFloors) {
    return {
      state: 'stopped',
      title: t('Your plan has several floors'),
      note: t('We build one floor for now'),
    };
  }
  // At the rooms the build waits for the owner, asleep once nobody answered for a while: still asking, not stopped.
  if (status.waiting === 'rooms' && !status.error) {
    return {
      state: 'ready',
      title: t('Check the room names'),
      note: t('The build waits for your answer.'),
    };
  }
  if (status.error || !status.alive) {
    return {state: 'stopped', title: t('The build stopped'), note: t('Open it to try again.')};
  }
  if (status.waiting === 'plan') {
    return {state: 'ready', title: t('Check the plan'), note: t('The build waits a few minutes for you.')};
  }
  const title = status.revising ? t('Changing your home…') : t('Your home is being built');
  const note = [t(currentStage(status).label), etaText(status.eta)].filter(Boolean).join(' · ');
  return {state: 'running', title, note};
}

/**
 * What tells one build from another: when it was started and how many rooms it has ("Yesterday, 15:42 · 8 rooms"). Three
 * builds all saying "Your home is ready" could not be told apart (the owner, 2026-11-17).
 */
export function buildIdentity(status: {id?: string; rooms?: unknown[]}): string {
  const startedAt = buildStartedAt(status.id);
  const rooms = status.rooms?.length || 0;
  const parts: string[] = [];
  if (startedAt !== null) parts.push(changedWhen(startedAt));
  if (rooms) parts.push(t('{0, plural, one {# room} other {# rooms}}', rooms));
  return parts.join(' · ');
}

/** Where a build stands, in a word or two. */
function buildStateWord(status: BuildStatus, text: BuildCardText): string {
  if (status.queued) return t('In the queue');
  if (status.paused === 'balance') return t('Waiting for a top-up');
  if (status.paused === 'service') return t('Paused on our side');
  if (text.state === 'ready') return t('Ready to check');
  if (text.state === 'done') return t('Opened before');
  if (text.state === 'stopped') return t('Stopped');
  return t('Building · {0}', percent(status.share || 0));
}

// The start screen's lines the owner hid, as "<build>:<state>": the same build shows again once it moves on (built, waiting).
const LINES_HIDDEN = 'home-twin-editor:ai-lines-hidden';
const LINES_HIDDEN_KEPT = 30;

function linesHidden(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LINES_HIDDEN) || '[]');
    return Array.isArray(saved) ? saved.filter(key => typeof key === 'string') : [];
  } catch {
    return [];
  }
}

function hideLine(key: string): void {
  const keys = [...linesHidden().filter(kept => kept !== key), key];
  try {
    localStorage.setItem(LINES_HIDDEN, JSON.stringify(keys.slice(-LINES_HIDDEN_KEPT)));
  } catch {}
}

/** A build in the state it is in, for hiding its line: a build that moves on to another state shows again. */
export function lineKey(status: BuildStatus): string {
  const state = status.paused === 'balance' ? 'waiting' : buildCardText(status).state;
  return `${status.id}:${state}`;
}

/**
 * The build the start screen shows as at work on your home: the one this browser follows, else the account's newest that is
 * not finished. The others are in "Version history" (D-133: one home and its history, not a list of homes).
 */
export function activeBuild<Status extends {id?: string; finished?: boolean}>(
  offered: Status[],
): Status | null {
  return offered.find(build => !build.finished) || null;
}

/**
 * The start screen's AI parts (flows.ts offerAi). One home and its history (D-133): on a return, the plan in "Continue" is
 * your home, and a build at work on it shows as a line under that card (building, waiting for a top-up, ready to check);
 * "Build with AI" is one of the ways to start a new home, and the account's builds are in "Version history". On a first
 * visit (no plan yet) the big card is "Build with AI", or the build on its way. Opens the build, or the upload for a new one.
 */
export function aiStartCard(
  ed: Editor,
  card: HTMLElement,
  {api = '', inHa = false}: {api?: string; inHa?: boolean} = {},
): void {
  // the picture of a home the AI build made, then the card as it is with no build on its way
  const picture = card.querySelector<HTMLImageElement>('.magic-pic img');
  if (picture) picture.src = AI_BUILT_PICTURE;
  const idle = card.innerHTML;
  const startBox = card.parentElement as HTMLElement;
  const startScreen = card.closest<HTMLElement>('#start');
  // One version of your home on a return, the one touched last (the owner, 2026-11-17): your plan in "Continue", or a build
  // by AI in this card in its place. × on the build's card hides it (it stays in "Version history") and your plan is back;
  // the build shows again only when it moves on to another state (built, waiting for a top-up).
  const continueCard = startBox.querySelector<HTMLElement>('[data-a=continue]');
  const planLabel = startBox.querySelector<HTMLElement>('.start-label[data-for=plan]');
  const cardBox = el(`<div class="aib-start-card"></div>`);
  const hideButton = el(
    `<button type="button" class="ib aib-start-hide" hidden title="${esc(t('Hide. It stays in Version history.'))}">${icon('x', 15)}</button>`,
  );
  card.before(cardBox);
  cardBox.append(card, hideButton);
  if (continueCard) continueCard.after(cardBox);
  let shown: BuildStatus | null = null;
  let timer: ReturnType<typeof setTimeout> | number = 0;
  // A build is at work: the next look comes sooner.
  let buildAtWork = false;
  // The account's builds as last asked: "Version history" lists them.
  let lastBuilds: BuildStatus[] = [];

  const open = (id: string | null): AiBuildScreen => openAiBuild(ed, {api, id, inHa});
  // A return to your plan: the start screen shows it in "Continue" (flows.ts sets data-back).
  const isReturn = (): boolean => !!startScreen?.hasAttribute('data-back');
  card.onclick = () => open(shown?.id || null);
  hideButton.onclick = () => {
    if (shown) hideLine(lineKey(shown));
    show(null);
  };

  const badgeOf = (status: BuildStatus, text: BuildCardText): string => {
    // The service's status names its build (status.id).
    const shot = `<img src="${api}/api/builds/${encodeURIComponent(status.id as string)}/shot" alt="">`;
    if ((text.state === 'ready' || text.state === 'done') && status.has?.shot) return shot;
    if (text.state === 'ready' || text.state === 'done') return icon('house', 20);
    if (status.severalFloors) return icon('plan', 20);
    if (text.state === 'stopped') return icon('alert', 20);
    return '<i class="aib-start-spin"></i>';
  };

  // The big card on a first visit: "Build with AI", or the build on its way.
  function showCard(status: BuildStatus | null): void {
    card.classList.toggle('aib-following', !!status);
    if (!status) {
      if (card.dataset.state) card.innerHTML = idle;
      delete card.dataset.state;
      fillPrices();
      return;
    }
    const text = buildCardText(status);
    const stateKey = `${text.state}:${status.id}`;
    if (card.dataset.state !== stateKey) {
      card.dataset.state = stateKey;
      card.innerHTML = `<span class="ci aib-start-badge"></span><b></b><span class="aib-start-note"></span><i class="aib-start-meter"><i></i></i>${icon('right', 18)}`;
      find(card, '.aib-start-badge').innerHTML = badgeOf(status, text);
    }
    find(card, 'b').textContent = text.title;
    const identity = buildIdentity(status);
    find(card, '.aib-start-note').textContent = text.state === 'running' || !identity ? text.note : identity;
    const meter = find(card, '.aib-start-meter');
    meter.hidden = text.state !== 'running';
    barOf(meter).style.width = percent(status.share || 0);
  }

  function show(status: BuildStatus | null): void {
    const back = isReturn();
    // a build hidden in this state is not shown; on a return, a build shows only when it was touched after your plan
    const visible = status && !linesHidden().includes(lineKey(status)) ? status : null;
    const planAt = ed.history.lastAt() || 0;
    const buildWins =
      !!visible &&
      buildWinsOverPlan({
        status: visible,
        touchedAt: buildTouchedAt(visible.id, buildsTouched()),
        planAt,
        source: ed.plan.source,
        prints: editorPrints(ed.plan),
      });
    shown = back && !buildWins ? null : visible;
    if (continueCard && back) continueCard.hidden = buildWins;
    if (planLabel) planLabel.hidden = back && buildWins;
    hideButton.hidden = !(back && buildWins);
    showCard(shown);
  }

  // What each step costs on the idle card, once the service says: the plan free while the account may have its one free
  // reading (or nobody is signed in yet), the furniture the package's price, or "In your package" when one is there.
  let offerNow: Offer | null = null;
  let accountNow: Account | null = null;
  // Whether the service has said who is signed in here: until it answers it is asked again with the next look.
  let accountKnown = false;
  function fillPrices(): void {
    if (card.dataset.state) return;
    const free = !accountNow || accountNow.freePlan === 'available';
    const hasPackage = !!accountNow && !accountNow.balance.empty;
    const planPrice = card.querySelector<HTMLElement>('[data-step=plan] .magic-price');
    if (planPrice) planPrice.hidden = !free || hasPackage;
    const videoPrice = card.querySelector<HTMLElement>('[data-step=video] .magic-price');
    if (videoPrice) {
      const price = packagePriceHtml(offerNow);
      videoPrice.classList.toggle('magic-in', hasPackage);
      if (hasPackage) videoPrice.textContent = t('In your package');
      else if (price) videoPrice.innerHTML = price;
      else videoPrice.textContent = t('With a package');
    }
    const go = card.querySelector<HTMLElement>('.magic-go span');
    if (go) go.textContent = free && !hasPackage ? t('Start free') : t('Start');
    // Signed out, the free plan asks for an account (D-144): said beside the button, not first on the upload page.
    const signInNote = card.querySelector<HTMLElement>('.magic-note');
    if (signInNote) signInNote.hidden = !offerNow || !!accountNow;
  }
  let lastAsk = 0;
  async function askAccount(): Promise<void> {
    const ask = ++lastAsk;
    try {
      offerNow ||= await accountOffer(api);
      const account = offerNow ? await currentAccount(api) : null;
      if (ask !== lastAsk) return; // asked again since: that answer is the newer one
      accountNow = account;
      accountKnown = true;
    } catch {} // the service does not answer: the card stays as it was
    fillPrices();
  }
  // The asking on its way, for whoever needs its answer meanwhile.
  let accountAsked: Promise<void> | null = null;
  function refreshAccount(): Promise<void> {
    const asked = askAccount().finally(() => {
      if (accountAsked === asked) accountAsked = null;
    });
    accountAsked = asked;
    return asked;
  }
  // In Home Assistant the panel has no examples of its own: the homes our site shows, under the ways to start, open there in
  // 3D (ai-showcase.ts); once they are there the plain link to them goes.
  if (inHa) {
    const row = el(`<div class="start-showcase">${showcaseHtml(true)}</div>`);
    const link = startBox.querySelector<HTMLElement>('.ex-online');
    if (link) link.before(row);
    else startBox.append(row);
    fillShowcase(row, {api, inHa}).then(() => {
      const filled = !row.querySelector<HTMLElement>('.aib-showcase')?.hidden;
      if (link && filled) link.hidden = true;
    });
  }
  void refreshAccount();
  // signed in or out in the start screen's corner: the prices, the button, the note and the builds follow at once
  addEventListener(ACCOUNT_CHANGED, () => {
    forgetAccount();
    void refreshAccount();
    void refresh();
  });

  /** Who is signed in may have changed: the next look asks. */
  function forgetAccount(): void {
    accountKnown = false;
  }

  /** Who is signed in here, asked when it is not known. */
  async function signedInAccount(): Promise<Account | null> {
    if (!accountKnown) await (accountAsked || refreshAccount());
    return accountNow;
  }

  // The account's builds this browser may be offered: none without accounts (local work lists every build there), and none
  // are asked for while nobody is signed in here.
  async function accountBuilds(): Promise<BuildStatus[]> {
    if (!(await signedInAccount())) {
      lastBuilds = [];
      return [];
    }
    const res = await fetch(`${api}/api/builds`, {cache: 'no-store'});
    if (!res.ok) return [];
    lastBuilds = offeredBuilds((await res.json()) as BuildStatus[], new Set());
    return offeredBuilds(lastBuilds, seenBuilds());
  }

  function lookLater(): void {
    clearTimeout(timer);
    timer = setTimeout(refresh, buildAtWork ? START_POLL_MS : START_IDLE_POLL_MS);
  }

  /** The build shown, or none; the next look comes sooner while there is one at work. */
  function showLooked(status: BuildStatus | null): void {
    const atWork = !!status;
    if (atWork !== buildAtWork) {
      buildAtWork = atWork;
      lookLater();
    }
    show(status);
  }

  async function refresh(): Promise<void> {
    lookLater();
    const id = followedBuild();
    const onScreen = !startScreen?.hidden && !document.hidden;
    if (!onScreen) return;
    try {
      if (!id) {
        showLooked(activeBuild(await accountBuilds()));
        return;
      }
      // An account's build is not shown while this browser is signed out: it stays followed, and is asked for and shown again
      // once the owner signs in. (Without accounts, in local work, there is no offer, and the build is anyone's.)
      if (!(await signedInAccount()) && offerNow) return showLooked(null);
      const res = await fetch(`${api}/api/builds/${encodeURIComponent(id)}`, {cache: 'no-store'});
      // Signed out meanwhile: as above. Not there (or another account's): nothing to follow.
      if (res.status === 401) return showLooked(null);
      if (res.status === 404) {
        follow(null);
        return showLooked(null);
      }
      if (!res.ok) return;
      const status = (await res.json()) as BuildStatus;
      // Its home was opened: nothing more to follow.
      if (status.finished) {
        markSeen(id);
        follow(null);
        return showLooked(null);
      }
      showLooked(status);
    } catch {
      show(shown); // no connection now: the build stays as it was, in the place the screen has for it now
    }
  }
  show(null);
  refresh();
  // Back on the start screen (from a build's page): up to date at once.
  new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) refresh();
  }).observe(startBox);
  // Back to the page: the account may have changed in another tab, and a build moved on meanwhile.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    forgetAccount();
    void refresh();
  });

  startAccount(ed, startScreen, {api, inHa, openUpload: () => open(null)});

  // "Version history" lists what the account holds beside the plan's versions: in Home Assistant the plan drawn on our site
  // (D-134), to take; and the account's builds, to open and check or take.
  setHistoryBuilds({
    async list(): Promise<HistoryBuild[]> {
      try {
        await accountBuilds();
      } catch {} // no connection: the builds as last asked
      // each browser that drew on our site has its own plan there, the newest first
      const keptPlans = inHa && accountNow ? await fetchAccountPlans(api).catch(() => []) : [];
      const sitePlans: HistoryBuild[] = keptPlans.map((kept, index) => ({
        id: `account-plan-${index}`,
        state: t('Drawn on twin.sync.md'),
        // its area too: two plans drawn in the same minute are told apart by it
        when: [changedWhen(kept.at), keptPlanFacts(kept.plan)].join(' · '),
        shot: null,
        ready: false,
        plan: kept.plan,
      }));
      return [
        ...sitePlans,
        ...lastBuilds.map(build => {
          const text = buildCardText(build);
          const shot = build.has?.shot
            ? `${api}/api/builds/${encodeURIComponent(build.id as string)}/shot`
            : null;
          return {
            id: build.id as string,
            state: buildStateWord(build, text),
            when: buildIdentity(build),
            shot,
            ready: text.state === 'ready',
          };
        }),
      ];
    },
    open: id => {
      ed.flows?.hideStart();
      open(id);
    },
  });
}

/** A plan kept on the account as its line says it: "16 m² · 1 room" (its rooms as drawn, columns and shafts not counted). */
function keptPlanFacts(plan: Plan): string {
  const rooms = plan.rooms.filter(room => !room.solid && Array.isArray(room.polygon));
  return factsLine({area: homeFacts(rooms).area, rooms: rooms.length});
}

/**
 * The account in the start screen's top right corner (D-134), quiet: "Sign in" while signed out, the account's badge with its
 * menu once signed in. On our site, signing in keeps your plan on the account, to take into Home Assistant later.
 */
function startAccount(
  ed: Editor,
  startScreen: HTMLElement | null,
  {api, inHa, openUpload}: {api: string; inHa: boolean; openUpload: () => void},
): void {
  if (!startScreen) return;
  const place = el(`<div class="start-account"></div>`);
  let offer: Offer | null = null;
  let account: Account | null = null;
  let sheet: SignInSheet | null = null;
  // the pins this account sent the developer (D-129): in the menu, with a dot when one moved on
  const reports = accountReports({
    api,
    source: () => ed.plan.source,
    onSeeFix: (build, round) => {
      ed.flows.hideStart();
      seeFix(build, round);
    },
    onChange: () => draw(),
  });
  const draw = (): void => bar.update({offer, account, reports: account ? reports.seen() : null});
  const bar = accountBar({
    meter: false,
    onSignIn: () => {
      if (!offer || sheet) return;
      sheet = openSignIn(document.body, {
        api,
        offer: inHa && !offer.site ? {...offer, signIn: offer.signIn.filter(way => way === 'email')} : offer,
        reason: 'account',
        linkSite: inHa ? offer.site : null,
        returnPath: () => pathOf(location.href),
        onSignedIn: signedIn => {
          sheet = null;
          account = signedIn;
          draw();
          void reports.refresh();
          dispatchEvent(new Event(ACCOUNT_CHANGED));
        },
        onClose: () => {
          sheet = null;
        },
      });
    },
    onBuy: openUpload,
    onReports: () => void reports.open(),
    onSignOut: async () => {
      try {
        await signOut(api);
      } catch {} // signed out on this page either way
      account = null;
      reports.forget();
      dispatchEvent(new Event(ACCOUNT_CHANGED));
    },
  });
  place.append(bar.element);
  startScreen.append(place);
  async function refresh(): Promise<void> {
    try {
      offer ||= await accountOffer(api);
      account = offer ? await currentAccount(api) : null;
    } catch {} // the service does not answer: the corner stays as it was
    draw();
    if (account) await reports.refresh();
  }
  refresh();
  // back to the page (the account may have changed in another tab), or signed in or out on the AI build's pages
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  addEventListener(ACCOUNT_CHANGED, () => {
    if (!sheet) refresh();
  });
}

/**
 * The AI build the address asks for: ?build=<id> opens that build's progress, ?ai=new the upload. Back from the checkout
 * (?payment_id=…), the payment is counted first; back from a provider's sign-in that did not go through (?signin=failed),
 * the sign-in opens again with why. What the address brought back is taken off it, so a reload does not read it again.
 */
export async function openAiFromAddress(
  ed: Editor,
  {api = ''}: {api?: string} = {},
): Promise<AiBuildScreen | null> {
  forgetOldWallet();
  const back = readReturn(location.href);
  if (back.found) history.replaceState(history.state, '', back.clean);
  const params = new URLSearchParams(location.search);
  const page = parseSearchAi(location.search);
  const id = page && page !== 'upload' ? page.build : null;
  if (!page && !back.found) return null;
  // The tab of a provider's sign-in from Home Assistant's panel (D-133), or from our own site where the page must not be
  // left: the page it was opened from is signed in, not this tab; it says to go back there, and closes itself where the
  // browser lets it.
  const openedFrom = tabOpenedFrom(params);
  if (back.signIn === 'linked' || back.signIn === 'link-failed' || back.signIn === 'link-cancelled') {
    const ofSite = openedFrom === 'site';
    const words: Record<typeof back.signIn, string> = {
      linked: ofSite
        ? t('You are signed in. Go back to the other tab.')
        : t('You are signed in. Go back to Home Assistant.'),
      'link-failed': ofSite
        ? t('Could not sign in. Go back to the other tab and try again.')
        : t('Could not sign in. Go back to Home Assistant and try again.'),
      'link-cancelled': ofSite
        ? t('Sign-in cancelled. Go back to the other tab.')
        : t('Sign-in cancelled. Go back to Home Assistant.'),
    };
    tabNotice(words[back.signIn], back.signIn === 'linked');
    if (back.signIn === 'linked') setTimeout(() => window.close(), LINKED_TAB_CLOSE_MS);
    return null;
  }
  let notice: string | null = null;
  let claimed: Account | null = null;
  const paymentFailed = !!back.paymentStatus && back.paymentStatus !== 'succeeded';
  // Bought from Home Assistant's panel (D-132): the panel's integration holds the account, so this browser is not signed in.
  // The payment is counted all the same, to the account that paid, and the package shows in the panel. The same for one bought
  // on our site from a page that stayed open: it waits for the package in its own tab.
  if (back.payment && openedFrom) {
    history.replaceState(history.state, '', withoutParam(location.href, 'from'));
    const paidText =
      openedFrom === 'site'
        ? t('The package is paid. Go back to the other tab: it is there.')
        : t('The package is paid. Go back to Home Assistant: it is there.');
    let text = paidText;
    if (paymentFailed) text = t('The payment did not go through');
    else {
      try {
        await claimPaymentSignedOut(api, back.payment);
      } catch (error) {
        text = paymentClaimText(error);
      }
    }
    const paid = !paymentFailed && text === paidText;
    tabNotice(text, paid);
    // a page opened this tab, so it may close it: the browser goes back there, where the package already shows
    if (paid) setTimeout(() => window.close(), PAID_TAB_CLOSE_MS);
    return null;
  }
  if (back.payment && paymentFailed) notice = t('The payment did not go through');
  else if (back.payment) {
    try {
      claimed = await claimPayment(api, back.payment);
    } catch (error) {
      notice = paymentClaimText(error);
    }
  }
  const signInNotice = back.signIn === 'failed' ? t('Could not sign in. Try again or use your email.') : null;
  return openAiBuild(ed, {api, id, notice, account: claimed, signInNotice, fromAddress: true});
}

/**
 * A tab opened from Home Assistant's panel (a sign-in, the checkout) lands here: one line over the page, which says to go back
 * there. Over everything: the editor's banner sat under the start screen, so its line was never seen.
 */
function tabNotice(text: string, done: boolean): void {
  const veil = el(`<div class="aib-veil">
    <section class="aib-sign aib-tab-note" role="status">
      <header>
        <span class="aib-tab-note-ic${done ? '' : ' bad'}">${icon(done ? 'check' : 'info', 18)}</span>
        <b>${esc(text)}</b>
        <button type="button" class="ib" data-act="close" title="${esc(t('Close'))}">${icon('x', 16)}</button>
      </header>
    </section>
  </div>`);
  find(veil, '[data-act=close]').onclick = () => veil.remove();
  document.body.append(veil);
}

/** The address without one of its parameters. */
function withoutParam(address: string, name: string): string {
  const url = new URL(address);
  url.searchParams.delete(name);
  return url.href;
}

/**
 * What a round of pins on a home already taken did to it, in one line: how many things changed, and how many the user had
 * changed too and kept as theirs.
 */
export function afterTakenLine(things: number, kept: number): string {
  const changed = things
    ? t(
        '{0, plural, one {The AI changed # thing in your home} other {The AI changed # things in your home}}',
        things,
      )
    : t('The AI changed nothing in your home');
  if (!kept) return changed;
  const keptLine = t(
    '{0, plural, one {# thing you changed yourself stays yours} other {# things you changed yourself stay yours}}',
    kept,
  );
  return `${changed}. ${keptLine}.`;
}

/** What openAiBuild is given besides the editor. */
export interface AiBuildOptions {
  api?: string;
  /** The build to follow; none: the upload for a new one. */
  id?: string | null;
  /** The start screen (flows.ts): back to it, and the plan kept aside before a new one replaces it. */
  flows?: EditorFlows;
  /** A line for the owner on arrival (a payment that did not go through), on the account's place. */
  notice?: string | null;
  /** The account as the payment's claim just gave it: shown at once. */
  account?: Account | null;
  /** A provider's sign-in did not go through: the sign-in opens again, saying so. */
  signInNotice?: string | null;
  /**
   * In Home Assistant's panel (D-132): the service is reached through the integration, which holds the account's session.
   * The page never leaves: a provider's sign-in and the checkout in a tab of their own (D-133), no build in the address; the home
   * replaces the plan only once it is taken (until then HA's plan and the dashboard stay as they are).
   */
  inHa?: boolean;
  /** Opened by the page's address (a reload, a link, Forward): its page is already the address, no new step is made. */
  fromAddress?: boolean;
  /**
   * A floor of a home of several (D-145), its id: the new build is for it alone (core/floor-build.ts). The home in the editor
   * stays as it is, and what the build makes goes into that floor; the other floors are not touched.
   */
  floor?: string | null;
  /**
   * The pins on a home already taken ("Fix with AI" in the editor, after the review): the review opens over the home in the
   * editor as it is, without the build's home replacing it; a round's furniture is taken into it thing by thing
   * (takeFurnitureRound), and "All right" only closes the review. The build is the home's (plan.source.build).
   */
  after?: boolean;
}

/** What the upload page asks for before the files (D-133): nothing yet known, to sign in, a package; null: the files. */
/**
 * What the upload page asks for before the files: to wait for the account, to sign in, a package; 'free': nothing on the
 * account, but its free reading of a plan is there, so the plan's box alone shows, the package beside it.
 */
type UploadGate = 'wait' | 'sign-in' | 'package' | 'free' | null;

/** The tab of a sign-in from Home Assistant closes itself after this, once its line is read. */
const LINKED_TAB_CLOSE_MS = 1500;
/** The checkout's tab from Home Assistant closes itself after this, once the payment is counted and its line is read. */
const PAID_TAB_CLOSE_MS = 2500;

/** How often, and how long, the panel looks for the package bought in the checkout's tab. */
const PACKAGE_POLL_MS = 5000;
const PACKAGE_WAIT_MS = 30 * 60 * 1000;

/**
 * "Build with AI" for one floor of a home of several (D-145): the floor's setup and its menu (storeys-ui.ts) open the upload
 * for that floor. Called where the AI build's service answers.
 */
export function offerFloorBuilds(
  ed: Editor,
  {api = '', inHa = false}: {api?: string; inHa?: boolean} = {},
): void {
  ed.buildFloorWithAi = floor => {
    ed.banner();
    // from Preview: the build opens over the editor's own view
    if (document.body.dataset.look === 'on') ed.setLook(false);
    openAiBuild(ed, {api, inHa, floor});
  };
  // a floor's setup asked already, before the service answered: asked again with "Build with AI" in it
  ed.askFloorStartAgain?.();
}

/**
 * Opens the AI build over the editor: the upload screen, or a build's progress when its id is known (the page's ?build=<id>,
 * the start screen's card).
 */
export function openAiBuild(ed: Editor, options: AiBuildOptions = {}): AiBuildScreen {
  const {
    api = '',
    id = null,
    flows = ed.flows,
    notice = null,
    signInNotice = null,
    inHa = false,
    fromAddress = false,
    after = false,
    floor: floorAsked = null,
  } = options;
  noteVisit('ai-open');
  const root = el(`<div class="aib"></div>`);
  document.body.append(root);
  flows?.hideStart();
  let buildId = id;
  let status: BuildStatus | null = null;
  let screen: 'upload' | 'progress' | 'plan' | 'rooms' | 'review' | null = null;
  let review: ReturnType<typeof openReview> | null = null;
  let timer: ReturnType<typeof setTimeout> | number = 0;
  let closed = false;
  // The checkpoint answered just now: until the build moves on, it does not count as waiting; on the way only for
  // ANSWER_TAKEN_MS after answeredAt.
  let answered: string | null = null;
  let answeredAt = 0;
  // The finished home opens by itself once; after "back" the owner opens it from its card.
  let shownFinal = false;
  // Which build the polls are for: a poll begun for another build (the owner went to another floor while it waited for an
  // answer) stops at its next step, so it never shows one floor's build under another's head.
  let pollGen = 0;
  // Another floor picked on a check or the review (switchBuild, smooth): the screen stays, marked as loading, until the
  // floor's own check or review takes its place; no dark progress page in between (the owner, 2026-12-12).
  let switching = false;
  // A floor of a sheet that came with a video of the whole house, whose own video is asked for next: its upload opens by
  // itself once its plan is ready (the service finishes it a moment after the check).
  let videoNext: string | null = null;
  // The plan as read: its outline and what it holds, once the plan call is done.
  let planRead: PlanRead | null = null;
  // At the rooms check (after the video): the plan with the rooms linked as the build matched them.
  let namesPlan: Plan | null = null;
  // The plan as read, for its owner to check (the build waits at 'plan'): the plan as its file came (opened once per
  // reading), where it lies on the photo, the areas the build guessed; the check open (the review's screen on the plan);
  // whose photo is under the plan; how many times this page had the plan read again, and whether it is being read again now.
  let checkPlan: {
    plan: Plan;
    text: string;
    frame: PlanFrame;
    guesses: PlanGuess[];
    zonesLost: string[];
    /** The rooms the plan lacks, read again already (the build's plan-missing): a pin for each. */
    missing: string[];
    /** The windows the video did not confirm (the build's plan-windows-unsure): marked, a tap takes one off. */
    unsureWindows: string[];
    /** The staircases read too short for their floor (the build's plan-stairs-short): marked, for a pin if so. */
    shortStairs: string[];
  } | null = null;
  let planCheck: {close(): void; showFloor(index: number): void} | null = null;
  // The rooms check after the video, open on the review's screen (the editor's "Link rooms" step), and the build it opened for
  // by itself: once per wait at the room names, as the plan check.
  let roomsCheck: {close(): void} | null = null;
  let roomsCheckFor = '';
  let planCheckFor = '';
  // The reading whose plan the editor has (put in once per reading).
  let planLoadedFor = '';
  // The owner's pins and words on that reading so far: the check opened again after its Back keeps them.
  let planNotes: PinNotes = {pins: [], text: ''};
  let photoUnder: string | null = null;
  let planSentBack = 0;
  let planRereading = false;
  // When this page last told the build the owner is at work on an answer on the way (it waits on while they are).
  let lookingSaid = 0;
  // The files chosen on the upload page.
  let chosen: ChosenFiles = noFiles();
  // The upload of the files chosen, once started: pressed again after a stop, the build button goes on with it.
  let uploading: {files: ChosenFiles; job: UploadJob} | null = null;
  // The build whose plan was read free that the upload page adds a video or photos to; null: the page starts a new build.
  let addingTo: string | null = null;
  // The pins on a home already taken (options.after): the round they were sent after, and what the last round brought.
  const afterReview = after && !!id;
  let afterFrom = 0;
  let afterTaken: string | null = null;
  // The build's own pages are asked for once it has its id.
  const base = (): string => `${api}/api/builds/${encodeURIComponent(buildId as string)}`;
  // The status the progress shows: it is drawn only once there is one (renderProgress stops before without it), and the
  // owner's buttons that lead to the review and the home come with one.
  const shown = (): BuildStatus => status as BuildStatus;
  if (buildId) follow(buildId);

  // ---------- a floor of a home of several (D-145) ----------

  // The floor the build is for: the one whose source names it (core/floor-build.ts), from the moment it starts. None: the
  // build's home is the whole home, as before floors.
  const builtFloor = (): string | null => floorOfBuild(ed.plan, buildId);
  // How far the build's floor stands from where the build put it: what comes from the build is moved by this, what goes to
  // it is moved back. Nothing for a home of one floor.
  const placeNow = (): FloorPlace => {
    const floor = builtFloor();
    return placeOf(floor ? floorSource(ed.plan, floor) : null);
  };
  // The build's floor shown in the editor: its answers are sent from it, and what the build makes goes onto it.
  const showBuiltFloor = (): string | null => {
    const floor = builtFloor();
    if (floor && shownStorey(ed.plan).id !== floor) ed.showStorey(floor);
    return floor;
  };
  // What the build sends, as the editor shows it.
  const fromService = (plan: Plan): Plan => fromBuild(plan, placeNow());
  // The plan as the build is told it: the floor shown alone, where the build put it.
  const toService = (plan: Plan): Plan => JSON.parse(JSON.stringify(toBuild(plan, placeNow())));
  // The owner's pins as the build is told them: where the build put the floor.
  const pinsOut = (pins: Pin[]): ReturnType<typeof pinsToSend> =>
    pinsToSend(pins).map(pin => placedSpot(pin, backPlace(placeNow())));
  // The pins and things the build gives back in its status, as the editor shows them.
  function statusIn(raw: BuildStatus): BuildStatus {
    const by = placeNow();
    if (isAsBuilt(by)) return raw;
    const round = (one: PinRound): PinRound => ({...one, pins: one.pins?.map(pin => placedSpot(pin, by))});
    const earlier = (one: EarlierRound): EarlierRound => ({
      ...one,
      pins: one.pins?.map(pin => placedSpot(pin, by)),
    });
    return {
      ...raw,
      ...(raw.lastRound ? {lastRound: round(raw.lastRound)} : {}),
      ...(raw.rounds ? {rounds: raw.rounds.map(round)} : {}),
      ...(raw.planRounds ? {planRounds: raw.planRounds.map(earlier)} : {}),
      ...(raw.unplaced ? {unplaced: raw.unplaced.map(thing => placedSpot(thing, by))} : {}),
    };
  }
  // The new build is for the floor asked (options.floor): the floor's source names it from now on. The floor is shown first.
  function bindFloor(build: string): void {
    if (!floorAsked || !storeysOf(ed.plan).some(floor => floor.id === floorAsked)) return;
    if (shownStorey(ed.plan).id !== floorAsked) ed.showStorey(floorAsked);
    ed.plan.source = {build, round: 0};
    ed.amend();
  }
  // The build's home into the editor. A home of one floor: in place of the plan, as before floors (in Home Assistant kept as a
  // version and as "Restore previous plan" first, once per build). A floor of a home of several: into that floor alone,
  // kept as a version first, once per build; lined up over the floor next to it the first time it comes (or over what the
  // floor had, when it is built again), and that place kept with the floor (source.shift, source.turn).
  async function takeHome(given: Plan): Promise<void> {
    const plan = withHomeChoices(given);
    const floor = showBuiltFloor();
    if (!floor) {
      if (inHa && takenFor !== buildId && flows) {
        takenFor = buildId;
        await flows.takePlan(plan, 'aiHome');
      } else ed.setPlan(plan, {fit: false});
      return;
    }
    if (takenFor !== buildId) {
      takenFor = buildId;
      ed.versions.mark('before', 'aiHome');
    }
    let taken = plan;
    const source = ed.plan.source;
    if (source && !source.shift) {
      const next = storeyNext(ed.plan, floor);
      const under = ed.plan.rooms.length ? ed.plan : next ? storeyAsPlan(ed.plan, next.id) : null;
      const place = under ? alignOver(plan, under) : placeOf(null);
      ed.plan.source = {...source, shift: place.shift, ...(place.turn ? {turn: place.turn} : {})};
      taken = placedFloor(plan, place);
    }
    // a staircase read on this floor's plan goes to the floor it rises from (stairsToFloorBelow)
    const built = stairsToFloorBelow(withFloorBuilt(ed.plan, taken, floor), floor);
    // The setup's marks are the editor's, not the build's: the floor's own kept, its plan steps done (the build drew them).
    // Taken from the build, they were wiped, and the floor's summary showed Rooms, Windows & doors "In progress" (walk 12.12).
    built.onboarding = {steps: {...ed.plan.onboarding?.steps}};
    for (const step of ['rect', 'split', 'open'] as const) recordStep(built, step, 'confirmed');
    ed.setPlan(built, {fit: false});
  }

  // The home's own choices, which the build does not make: a flat or a house, and its roof. A later round of the build open
  // (the home after pins, a fix offered) keeps the ones made on it, as it keeps the furniture moved by hand.
  function withHomeChoices(plan: Plan): Plan {
    if (!buildId || ed.plan.source?.build !== buildId) return plan;
    const kept: Plan = {...plan};
    if (!kept.dwelling && ed.plan.dwelling) kept.dwelling = ed.plan.dwelling;
    kept.environment ??= ed.plan.environment;
    kept.islandWeather ??= ed.plan.islandWeather;
    kept.islandCondition ??= ed.plan.islandCondition;
    kept.islandTime ??= ed.plan.islandTime;
    kept.islandSleigh ??= ed.plan.islandSleigh;
    kept.islandHolidays ??= ed.plan.islandHolidays;
    kept.north ??= ed.plan.north;
    kept.dashboards ??= ed.plan.dashboards;
    if (!kept.roof && ed.plan.roof) kept.roof = ed.plan.roof;
    if (!kept.buildings && ed.plan.buildings) kept.buildings = ed.plan.buildings;
    // a door's own look: on the same door of the later round
    const looks = new Map(ed.plan.openings.map(opening => [opening.id, opening.look]));
    kept.openings = kept.openings.map(opening => {
      const look = opening.look ?? looks.get(opening.id);
      return look ? {...opening, look} : opening;
    });
    return kept;
  }

  // ---------- the address and the editor underneath ----------

  // The address names the page shown: the upload, a build, or neither (the editor) — ?ai=new / ?build=<id> on our site, the
  // panel's path in Home Assistant (route.ts), so a reload keeps it. Opened from the editor it is a step of its own in the
  // history: the browser's Back closes it, as its own Back does (the owner: Back looped). Opened by its address, the step is
  // the one it came with.
  let inAddress = false;
  function setAddress(page: AiPage | null): void {
    if (!page) {
      inAddress = false;
      flows?.aiLeft();
      return;
    }
    if (inAddress) {
      flows?.aiAddress(page);
      return;
    }
    inAddress = true;
    flows?.aiOpened(page, !fromAddress, {close});
  }

  // ---------- the account (D-088) ----------

  // How a package comes and the sign-in ways; null where there are no accounts (local work) or before it is known.
  let offer: Offer | null = null;
  let account: Account | null = options.account || null;
  // The offer is asked once, when the service first answers it.
  let offerKnown = false;
  // Asked the service at least once: until then the button that starts a build waits.
  let accountKnown = false;
  // Why the account could not be asked (the payments service does not answer), in words.
  let accountTrouble: string | null = null;
  // A line for the owner on the account's place: why a top-up or a payment did not go through, a build that could not start.
  let accountLine: string | null = notice;
  // The line only says a first package is needed: it reads as a hint, not as a fault.
  let accountLineIsHint = false;
  // The build is not shown to this browser: signed out, or signed in with another account (the service answers 404 to both).
  let locked: 'signed-out' | 'other' | null = null;
  // Our server did not answer the last poll (ServiceAway): the page keeps the build as last seen and says it keeps asking.
  let serviceAway = false;
  // The owner signed out here: the build's page does not ask them to sign in again by itself.
  let signedOutHere = false;
  // The owner pressed "Build my home" signed out: once signed in, the build starts (startAfterSignIn).
  let startWhenSignedIn = false;
  let signInSheet: SignInSheet | null = null;
  // The sign-in the upload page asks for first, as a card in it (D-133), and what the page's gate shows now.
  let gateSheet: SignInSheet | null = null;
  let gateShown: UploadGate | undefined;
  let headBar: AccountBar | null = null;
  // The account's place in the review, above its send button (the review fills it with this page's renderReviewAccount).
  let reviewSlot: HTMLElement | null = null;
  // How many polls since the account was asked last: the balance is asked again every few.
  let pollsSinceAccount = 0;
  let pausedBefore: BuildStatus['paused'] = null;
  // What the action at hand will about take (D-094): a new build on the upload page, the round of pins in the review.
  let uploadEstimate: Estimate | null = null;
  // The chosen videos' length together, seconds (null: none chosen, or the browser cannot tell).
  let chosenSeconds: number | null = null;
  // Each ask for an estimate has a number: an answer to an older ask is dropped.
  let estimateAsks = 0;
  let reviewEstimate: Estimate | null = null;
  let reviewSize: RoundSize | null = null;
  let reviewEstimateTimer: ReturnType<typeof setTimeout> | number = 0;
  const accountReady = refreshAccount();

  async function refreshAccount(): Promise<void> {
    try {
      if (!offerKnown) {
        offer = await accountOffer(api);
        offerKnown = true;
      }
      account = offer ? await currentAccount(api) : null;
      accountTrouble = null;
    } catch (error) {
      accountTrouble = refusalText(error);
    }
    accountKnown = true;
    pollsSinceAccount = 0;
    renderAccount();
    // The upload page waits for the account; it is asked again until the service answers.
    if (accountTrouble && screen === 'upload')
      setTimeout(() => !closed && refreshAccount(), ACCOUNT_RETRY_MS);
  }

  // The account drawn on every place of the page shown. What is left changed: the estimates are asked again (they say
  // whether it is enough).
  function renderAccount(): void {
    headBar?.update({offer, account});
    if (screen === 'upload') {
      renderGo();
      askUploadEstimate();
    }
    if (screen === 'progress') renderProgress();
    if (reviewSlot) {
      renderReviewAccount(reviewSlot);
      if (reviewSize) askReviewEstimate(reviewSize);
    }
  }

  // ---------- the estimates before an action (D-094) ----------

  // What a new build of the chosen videos will about take; before a video is chosen, a usual home's.
  async function askUploadEstimate(): Promise<void> {
    const ask = ++estimateAsks;
    // Before anything is chosen, a usual home's from one video.
    const estimate = await buildEstimate(api, {
      seconds: chosenSeconds,
      videos: chosen.photos.length ? chosen.videos.length : Math.max(1, chosen.videos.length),
      photos: chosen.photos.length,
    });
    if (ask !== estimateAsks || screen !== 'upload') return;
    uploadEstimate = estimate;
    renderUploadEstimate();
  }

  // Only when the package may not be enough: then the line warns, and says why. Otherwise “About 30–45% of your package”
  // under the time read as belonging to nothing in particular (the owner, 2026-11-17).
  function renderUploadEstimate(): void {
    const slot = root.querySelector<HTMLElement>('.aib-go-cost');
    if (slot) slot.innerHTML = uploadEstimate?.short ? estimateLine(uploadEstimate) : '';
  }

  // The review's pins changed: the round's estimate is asked again once they rest, if what it counts changed.
  function noteRound(notes: PinNotes): void {
    const size = roundSize(notes);
    if (reviewSize && size.rooms === reviewSize.rooms && size.wholeHome === reviewSize.wholeHome) return;
    reviewSize = size;
    clearTimeout(reviewEstimateTimer);
    reviewEstimateTimer = setTimeout(() => askReviewEstimate(size), ROUND_ESTIMATE_WAIT_MS);
  }

  // What a round of these pins will about take; nothing to send, nothing to tell.
  async function askReviewEstimate(size: RoundSize): Promise<void> {
    const ask = ++estimateAsks;
    const nothing = !size.rooms && !size.wholeHome;
    const estimate = nothing ? null : await roundEstimate(base(), size);
    if (ask !== estimateAsks || screen !== 'review') return;
    reviewEstimate = estimate;
    if (reviewSlot) renderReviewAccount(reviewSlot);
  }

  // A new header for the page: its account part, drawn now and on every change (meter: the balance's bar beside it).
  function newHeadBar(meter: boolean): HTMLElement {
    headBar = accountBar({
      meter,
      onSignIn: () => {
        // the upload page already asks for it in the page: its email field is where to go
        const gateEmail =
          gateShown === 'sign-in' ? root.querySelector<HTMLInputElement>('.aib-gate input') : null;
        if (screen === 'upload' && gateEmail) gateEmail.focus();
        else askSignIn(screen === 'upload' ? 'build' : 'account');
      },
      onBuy: () => buy(null),
      onSignOut: signOutHere,
    });
    headBar.update({offer, account});
    return headBar.element;
  }

  // fromBuildButton: the owner pressed "Build my home" signed out — once signed in, the build starts by itself.
  function askSignIn(reason: SignInReason, line: string | null = null, fromBuildButton = false): void {
    if (!offer || signInSheet) return;
    noteVisit('sign-in');
    if (fromBuildButton) startWhenSignedIn = true;
    signInSheet = openSignIn(root, {
      ...signInWays(),
      reason,
      notice: line,
      onSignedIn: signedIn => {
        signInSheet = null;
        afterSignIn(signedIn);
      },
      onClose: () => {
        signInSheet = null;
        startWhenSignedIn = false;
      },
    });
  }

  // How this page signs in: in Home Assistant's panel a provider's sign-in runs in a tab of its own and goes to the integration
  // (D-133); a service from before that offers only the email code there (a provider would sign in the browser instead).
  function signInWays(): {
    api: string;
    offer: Offer;
    linkSite: string | null;
    returnPath: () => string;
    beforeLeave: () => Promise<void>;
  } {
    const known = offer as Offer;
    const emailOnly = inHa && !known.site;
    return {
      api,
      offer: emailOnly ? {...known, signIn: known.signIn.filter(way => way === 'email')} : known,
      linkSite: inHa ? known.site : null,
      returnPath: () => pathOf(location.href),
      beforeLeave: () => (screen === 'upload' ? keepChosen(chosen, startWhenSignedIn) : Promise.resolve()),
    };
  }

  function afterSignIn(signedIn: Account): void {
    dispatchEvent(new Event(ACCOUNT_CHANGED));
    account = signedIn;
    accountLine = null;
    accountLineIsHint = false;
    signedOutHere = false;
    renderAccount();
    if (locked) {
      locked = null;
      poll();
    }
    startAfterSignIn();
  }

  // Signed in after pressing "Build my home": the build starts, as the owner asked. With nothing on the account, the package
  // is offered instead: no build, nothing spent.
  function startAfterSignIn(): void {
    if (!startWhenSignedIn || screen !== 'upload' || !account) return;
    startWhenSignedIn = false;
    if (offer && account.balance.empty) {
      sayEmptyStart();
      return;
    }
    if (chosen.plan && haveRooms(chosen)) send(chosen);
  }

  function closeSignIn(): void {
    signInSheet?.close();
    signInSheet = null;
    gateSheet?.close();
    gateSheet = null;
    gateShown = undefined;
  }

  async function signOutHere(): Promise<void> {
    try {
      await signOut(api);
    } catch {} // signed out on this page either way: the next call asks again
    account = null;
    signedOutHere = true;
    dispatchEvent(new Event(ACCOUNT_CHANGED));
    if (screen === 'progress' || screen === 'review') lockOut('signed-out');
    renderAccount();
  }

  // One more package: at the provider's checkout, which comes back to this page; or free where packages are given for
  // testing. button — the one pressed, which says what happens meanwhile.
  async function buy(button: HTMLButtonElement | null): Promise<void> {
    if (!offer) return;
    if (!account) return askSignIn(screen === 'upload' ? 'build' : 'account');
    noteVisit('checkout');
    accountLine = null;
    accountLineIsHint = false;
    if (button) button.disabled = true;
    try {
      if (offer.payments === 'dodo' && inHa) {
        // a tab of its own, opened straight from the click (a browser opens one only then), its address once known
        const tab = window.open('', '_blank');
        if (tab) tab.opener = null;
        if (button) button.textContent = t('Opening the payment…');
        const url = await checkoutUrl(api, HA_CHECKOUT_RETURN);
        if (tab) tab.location.href = url;
        else window.open(url, '_blank', 'noopener');
        accountLine = t('Pay in the new tab. The package shows here once it is paid.');
        accountLineIsHint = true;
        waitForPackage();
        renderAccount();
        return;
      }
      if (offer.payments === 'dodo') {
        if (button) button.textContent = t('Opening the payment…');
        const url = await checkoutUrl(api, pathOf(location.href));
        // The files chosen come back with the page; a failure to keep them only loses the files.
        if (screen === 'upload') await keepChosen(chosen).catch(() => {});
        location.assign(url);
        return;
      }
      account = await testTopUp(api);
    } catch (error) {
      if (isSignedOut(error)) {
        account = null;
        askSignIn('account');
      } else if (offer.payments === 'dodo')
        accountLine = t('Could not open the payment: {0}', refusalText(error));
      else accountLine = t('Could not top up: {0}', refusalText(error));
    }
    renderAccount();
  }

  // Home Assistant's panel: the package bought in the checkout's tab shows here once the payment is counted (the checkout's
  // return to our site counts it, or the provider's webhook). A build waiting for it goes on by itself on the service.
  let packageTimer: ReturnType<typeof setTimeout> | number = 0;
  function waitForPackage(): void {
    clearTimeout(packageTimer);
    const before = account?.balance.packages ?? 0;
    const until = Date.now() + PACKAGE_WAIT_MS;
    const look = async (): Promise<void> => {
      if (closed || Date.now() > until) return;
      const now = await currentAccount(api).catch(() => null);
      if (now && now.balance.packages > before) {
        account = now;
        accountLine = null;
        accountLineIsHint = false;
        renderAccount();
        return;
      }
      packageTimer = setTimeout(look, PACKAGE_POLL_MS);
    };
    packageTimer = setTimeout(look, PACKAGE_POLL_MS);
    // back from the checkout's tab: look at once, not at the next round
    const lookOnReturn = (): void => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', lookOnReturn);
      clearTimeout(packageTimer);
      look();
    };
    document.addEventListener('visibilitychange', lookOnReturn);
  }

  // The build is not shown here: the page says why and stops asking until the owner signs in.
  function lockOut(why: 'signed-out' | 'other'): void {
    locked = why;
    clearTimeout(timer);
    closeReview();
    if (screen !== 'progress') showProgress();
    status = status || {steps: [], rooms: [], has: {}};
    renderAccount();
    // Arriving signed out by the build's link: the sign-in opens at once (not after signing out here).
    if (why === 'signed-out' && !signedOutHere) askSignIn('see');
  }

  // Why the build cannot start with nothing on the account, under the package's button.
  function sayEmptyStart(): void {
    accountLine = emptyStartText(account?.balance);
    accountLineIsHint = !!account && !account.balance.bought;
    renderGo();
  }

  // The account's place on the upload page, beside its button: the balance, or the package to buy first. Under them, on a
  // line of its own: why a build could not start, or a payment did not go through.
  function renderGo(): void {
    renderGate();
    const slot = root.querySelector<HTMLElement>('.aib-go-account');
    const lineNode = root.querySelector<HTMLElement>('.aib-go-line');
    if (!slot || !lineNode) return;
    const balance = account?.balance;
    let slotHtml = '';
    if (offer && balance && !balance.empty) slotHtml = balanceMeter(balance);
    // the free reading: the package is offered in the locked media box (renderGate), not beside the button
    else if (offer && balance?.empty && uploadGate() === 'free') slotHtml = '';
    else if (offer && balance?.empty) {
      slotHtml = `<button class="primary" data-act="buy">${buyButtonInner(offer, {topUp: balance.bought})}</button>`;
    }
    slot.innerHTML = slotHtml;
    const line = accountLine || accountTrouble;
    lineNode.hidden = !line;
    lineNode.textContent = line || '';
    lineNode.classList.toggle('aib-go-hint', accountLineIsHint && line === accountLine);
    syncStart();
  }

  // What the upload page asks for before the files (D-133): to sign in, then a package; the files only once a build can
  // start with them. Nothing is asked where there are no accounts (local work); while the payments service does not answer,
  // the files show with the line that says why the build waits.
  function uploadGate(): UploadGate {
    if (!accountKnown) return 'wait';
    if (!offer || accountTrouble) return null;
    if (!account) return 'sign-in';
    if (account.balance.empty)
      return !addingTo && (account.freePlan === 'available' || !!freeFloorOf()) ? 'free' : 'package';
    return null;
  }
  // Another floor of the home the account's free reading built is read free too, a few (the service counts them): the free
  // reading's build, on a floor's own upload; none once the service said no more.
  let freeFloorsRefused = false;
  function freeFloorOf(): string | null {
    const freeBuild = account?.freeBuild;
    if (!freeBuild || freeFloorsRefused || !askedFloorName() || account?.freePlan === 'available')
      return null;
    return homeBuiltBy(ed.plan, freeBuild) ? freeBuild : null;
  }

  // The page's words for a free reading of the plan: its button and its time; else a build's.
  function renderFreeWords(free: boolean): void {
    const upload = root.querySelector<HTMLElement>('.aib-upload');
    if (!upload) return;
    upload.classList.toggle('aib-free', free);
    const lead = upload.querySelector<HTMLElement>('.aib-lead');
    if (lead)
      lead.textContent = upload.classList.contains('aib-media-locked')
        ? t('Two steps: your plan is free, the furniture comes with a package.')
        : uploadLead(addingTo);
    const start = root.querySelector<HTMLButtonElement>('[data-act=start]');
    if (start && !start.dataset.sending) {
      const label = free
        ? t('Read my plan for free')
        : addingTo
          ? t('Build my furniture')
          : askedFloorName()
            ? t('Build this floor')
            : t('Build my home');
      start.innerHTML = `${icon('sparkles', 16)}${esc(label)}`;
    }
    const time = root.querySelector<HTMLElement>('.aib-time>span');
    if (time)
      time.textContent = free
        ? t('About 3 minutes. Then you check it.')
        : t('About 15 minutes. You can close the page meanwhile.');
  }

  // The two steps' prices: the plan free while it is the free reading, the furniture the package's price, or "In your
  // package" once one is there.
  function renderPrices(): void {
    const upload = root.querySelector<HTMLElement>('.aib-upload');
    const planPrice = root.querySelector<HTMLElement>('.aib-price-free');
    const mediaPrice = root.querySelector<HTMLElement>('.aib-price-media');
    if (!upload || !planPrice || !mediaPrice) return;
    planPrice.hidden = !upload.classList.contains('aib-media-locked');
    const hasPackage = !!account && !account.balance.empty;
    mediaPrice.classList.toggle('aib-price-in', hasPackage);
    const price = packagePriceHtml(offer);
    if (hasPackage) mediaPrice.textContent = t('In your package');
    else if (price) mediaPrice.innerHTML = price;
    else if (offer) mediaPrice.textContent = t('With a package');
    else mediaPrice.textContent = '';
    mediaPrice.hidden = !mediaPrice.textContent;
  }

  // Whether the account's free reading still waits to be built on: no video added to it yet, and no error. With a package
  // its plan is offered first on the upload page (the owner, 2026-12-14: a paying owner uploaded the same plan again and
  // paid for its reading twice). Asked again each time the upload page opens; until the answer, the plan's box is as usual.
  let freeBuildAsked: string | null = null;
  let freeBuildWaits = false;
  function askFreeBuildWaits(): void {
    const freeBuild = account?.freeBuild ?? null;
    if (!freeBuild || freeBuild === freeBuildAsked) return;
    freeBuildAsked = freeBuild;
    freeBuildWaits = false;
    buildStatusOf(freeBuild).then(status => {
      if (freeBuildAsked !== freeBuild) return;
      freeBuildWaits = !!status?.free && !status.error;
      if (screen === 'upload') renderGate();
    });
  }

  function renderGate(): void {
    const gate = root.querySelector<HTMLElement>('.aib-gate');
    const files = root.querySelector<HTMLElement>('.aib-files');
    if (!gate || !files) return;
    const want = uploadGate();
    const upload = gate.closest<HTMLElement>('.aib-upload');
    // The two steps always show (the owner, 2026-12-12): what is free and what a package adds is seen before anything is
    // asked. While only the free reading can start (or nobody is signed in yet, a new account has it), the plan is marked
    // free and the media box is locked with the package's button in it.
    files.hidden = want === 'wait';
    gate.hidden = want === null || want === 'wait' || want === 'free';
    upload?.classList.toggle('aib-media-locked', !addingTo && (want === 'free' || want === 'sign-in'));
    // No package and no free reading to start: the boxes are closed, the package's card under them; the plan read free, if
    // there is one, opens from the plan's box.
    const closed = want === 'package';
    // the plan read free is another build's on a floor's own upload (12.12: a basement's page offered the other floors')
    const freeHere = !!account?.freeBuild && !askedFloorName();
    upload?.classList.toggle('aib-media-closed', closed);
    upload?.classList.toggle('aib-plan-closed', closed && !addingTo);
    upload?.classList.toggle('aib-plan-done', closed && !addingTo && freeHere);
    // A package, and the plan read free not built on yet: the plan's box offers it first; a plan picked or dropped there
    // shows as usual (styles.css).
    askFreeBuildWaits();
    const freeWaits = want === null && !addingTo && freeHere && freeBuildWaits;
    upload?.classList.toggle('aib-plan-waits', freeWaits);
    for (const box of root.querySelectorAll<HTMLElement>('.aib-drop')) {
      const shut = closed && !(box.dataset.kind === 'plan' && freeHere);
      if (shut) box.dataset.closedTip = t('Buy a package first');
      else delete box.dataset.closedTip;
      box.setAttribute('aria-disabled', String(shut));
    }
    renderFreeWords(want === 'free');
    renderPrices();
    const lockedBuy = root.querySelector<HTMLButtonElement>('.aib-drop-lock [data-act=buy]');
    if (lockedBuy && !lockedBuy.disabled)
      lockedBuy.innerHTML =
        offer?.payments === 'dodo' ? buyButtonInner(offer, {topUp: false}) : esc(t('Get a package'));
    // the homes to open in 3D, under it all once the page knows what it asks for
    const why = root.querySelector<HTMLElement>('.aib-why');
    if (why) why.hidden = want === 'wait';
    // the sign-in or the package's card in the button's place, under the two steps
    upload?.classList.toggle('aib-gated', want === 'sign-in' || want === 'package');
    // the package's card is drawn on every change (its line: a payment on its way, one that did not go through)
    if (want === 'package' && account) {
      const balance = account.balance;
      // Today's free readings are all taken: said, so the owner knows it is there tomorrow.
      const dayFull = !balance.bought && account.freePlan === 'day-full' && !addingTo;
      const line =
        accountLine ||
        (dayFull
          ? t(
              'Today’s free plan readings are all taken: come back tomorrow, or buy a package to build it all.',
            )
          : balance.bought
            ? t('Top up to build your home')
            : emptyStartText(balance));
      const lineClass = accountLine && !accountLineIsHint ? ' class="aib-wallet-err"' : '';
      // The first package: what it is paid for (the owner, 2026-11-17: say it is no subscription, and what the build does);
      // a top-up keeps the short card.
      const first = !balance.bought && offer?.payments === 'dodo';
      const title = first ? t('One payment, no subscription') : emptyBalanceText(balance);
      const small = first && !accountLine && !dayFull ? '' : `<small${lineClass}>${esc(line)}</small>`;
      gate.innerHTML = `<div class="aib-card asking${first ? ' aib-offer' : ''}">
        <span class="aib-card-ic">${icon('wallet', 20)}</span>
        <span class="aib-card-text"><b>${esc(title)}</b>${small}</span>
        <button class="primary" data-act="buy">${buyButtonInner(offer, {topUp: balance.bought})}</button>
        ${first ? offerPointsHtml(inHa) : ''}
        ${packageTermsHtml(offer)}</div>`;
    }
    if (want === gateShown) return;
    gateShown = want;
    gateSheet?.close();
    gateSheet = null;
    if (want !== 'sign-in') return;
    gate.innerHTML = '';
    gateSheet = openSignIn(gate, {
      ...signInWays(),
      // a new home's plan is read free once an account: the card says so; adding to a build it asks to sign in to build
      reason: addingTo ? 'build' : 'plan',
      inline: true,
      onSignedIn: signedIn => {
        gateSheet = null;
        afterSignIn(signedIn);
      },
    });
  }

  // The account's place in the review: the balance, and a top-up once it is used up (the changes wait for one).
  // Under them, what the round of pins will about take.
  function renderReviewAccount(slot: HTMLElement): void {
    reviewSlot = slot;
    const balance = account?.balance;
    const cost = estimateLine(reviewEstimate);
    if (!offer || !balance) {
      slot.innerHTML = cost;
      return;
    }
    const topUp = balance.empty
      ? `<button class="soft" data-act="top-up">${buyButtonInner(offer, {topUp: true})}</button>${packageTermsHtml(offer)}`
      : '';
    const line = accountLine ? `<small class="aib-wallet-err">${esc(accountLine)}</small>` : '';
    slot.innerHTML = balanceMeter(balance) + topUp + line + cost;
    const button = slot.querySelector<HTMLButtonElement>('[data-act=top-up]');
    if (button) button.onclick = () => buy(button);
  }

  // The button that starts a build: on with a plan and a video or photos, once the account is known and has something left
  // (signed out, it opens the sign-in).
  function syncStart(): void {
    const start = root.querySelector<HTMLButtonElement>('[data-act=start]');
    if (!start || start.dataset.sending) return;
    const free = uploadGate() === 'free';
    const haveFiles = free
      ? !!chosen.plan
      : addingTo
        ? haveRooms(chosen)
        : !!chosen.plan && haveRooms(chosen);
    const accountReadyNow = accountKnown && !accountTrouble;
    const nothingLeft = !!offer && !!account?.balance.empty && !free;
    start.disabled = !haveFiles || !accountReadyNow || nothingLeft;
  }

  // The service builds the home: the editor's own setup steps stay out of the way, without the "setup paused" note.
  function quietSetup(): void {
    ed.exitWizard();
    ed.banner();
  }

  // A full-screen page of the AI build is up: the 3D under it draws nothing, and the editor under it sleeps for the keyboard
  // (Tab stays on the page, keyboard.ts). The review is not full-screen: the editor's views are part of it.
  let held: HeldFocus | null = null;
  function cover(on: boolean): void {
    if (on) ed.view.pause?.();
    else ed.view.resume?.();
    if (on && !held) held = holdFocus(root);
    if (!on) {
      held?.release();
      held = null;
    }
  }

  // ---------- notes kept while the owner looks (pins and words), per build ----------

  const notesKey = (): string => `${NOTES}${buildId}:final`;
  function loadNotes(): PinNotes {
    try {
      // Kept by saveNotes; what is inside the pins is not checked (it never was).
      const saved = JSON.parse(localStorage.getItem(notesKey()) || 'null') as SavedNotes | null;
      if (saved && Array.isArray(saved.pins)) return {pins: saved.pins as Pin[], text: saved.text || ''};
    } catch {}
    return {pins: [], text: ''};
  }
  function saveNotes(notes: PinNotes): void {
    try {
      localStorage.setItem(notesKey(), JSON.stringify(notes));
    } catch {}
  }
  function clearNotes(): void {
    try {
      localStorage.removeItem(notesKey());
    } catch {}
  }
  // The plan check's pins and words, kept for the plan as read they were put on: a reload goes back to them (the owner,
  // 2026-11-29: reload and stay where I was). A plan read again starts with none; the answer sent takes them away.
  const planNotesKey = (): string => `${NOTES}${buildId}:plan`;
  function loadPlanNotes(reading: string): PinNotes {
    try {
      const saved = JSON.parse(localStorage.getItem(planNotesKey()) || 'null') as SavedPlanNotes | null;
      if (saved && saved.reading === reading && Array.isArray(saved.pins)) {
        return {pins: saved.pins as Pin[], text: saved.text || ''};
      }
    } catch {}
    return {pins: [], text: ''};
  }
  function savePlanNotes(reading: string, notes: PinNotes): void {
    const saved: SavedPlanNotes = {reading, pins: notes.pins, text: notes.text};
    try {
      localStorage.setItem(planNotesKey(), JSON.stringify(saved));
    } catch {}
  }
  function clearPlanNotes(): void {
    try {
      localStorage.removeItem(planNotesKey());
    } catch {}
  }
  // The pins of the service's last round that did not work out come back once, as pins to look at again; those already back
  // follow what the service says of the round now.
  const retriedKey = (): string => `${NOTES}${buildId}:retried`;
  const questionsKey = (): string => `${NOTES}${buildId}:questions`;

  // The build's questions (its check against the video found a wall, a window or a door otherwise), put on the home as pins
  // once a build: the owner answers on a pin, or deletes it. None on a home already taken, or from a build before them.
  async function addVideoQuestions(notes: PinNotes): Promise<void> {
    try {
      if (localStorage.getItem(questionsKey())) return;
    } catch {
      return;
    }
    let questions: VideoQuestion[] = [];
    try {
      const res = await fetch(`${base()}/video-questions`, {cache: 'no-store'});
      if (res.ok) questions = readVideoQuestions(await res.json().catch(() => null));
    } catch {
      return;
    }
    notes.pins.push(...questionPins(questions.map(question => placedSpot(question, placeNow()))));
    saveNotes(notes);
    try {
      localStorage.setItem(questionsKey(), String(questions.length));
    } catch {}
  }
  function notesWithRetries(): PinNotes {
    const notes = loadNotes();
    const round = status?.lastRound?.round;
    if (!round) return notes;
    notes.pins = withoutFixed(refreshRetries(notes.pins, status?.lastRound), status?.reports || []);
    saveNotes(notes);
    let retried = 0;
    try {
      retried = Number(localStorage.getItem(retriedKey()) || 0);
    } catch {}
    if (retried >= round) return notes;
    notes.pins.push(...pinsToRetry(status?.lastRound));
    saveNotes(notes);
    try {
      localStorage.setItem(retriedKey(), String(round));
    } catch {}
    return notes;
  }

  // ---------- talking to the service ----------

  // A failed answer of the build's own routes as an Error in its words. With accounts, 401 means this browser is signed out
  // and 404 that the build is another account's (or not there): the page says which and offers the way in (lockOut).
  async function failureOf(res: Response): Promise<Error> {
    const data: unknown = await res.json().catch(() => ({}));
    if (serviceAwayStatus(res.status, (data as ServiceError).error)) return new ServiceAway();
    const message = (data as ServiceError).error || res.statusText;
    // The sign-in that a 401 opens needs the offer.
    await accountReady;
    if (res.status === 401) {
      account = null;
      lockOut('signed-out');
      return new Error(t('You are signed out. Sign in again.'));
    }
    if (res.status === 404 && offer) {
      lockOut('other');
      return new Error(t('Not in this account'));
    }
    return new Error(message);
  }

  async function getJson(path: string): Promise<unknown> {
    // no network to our server: away, like a gateway's answer for it (a bug of ours is not taken for that)
    const res = await fetch(base() + path, {cache: 'no-store'}).catch(() => {
      throw new ServiceAway();
    });
    if (!res.ok) throw await failureOf(res);
    return res.json();
  }

  // A pin's picture to the service → its name there.
  async function uploadPicture(blob: Blob, kind: 'view' | 'photo'): Promise<string> {
    const res = await fetch(`${base()}/pin-photo?kind=${kind}`, {
      method: 'POST',
      headers: {'content-type': blob.type || 'application/octet-stream'},
      body: blob,
    });
    if (!res.ok) throw await failureOf(res);
    const data = (await res.json()) as {file: string};
    return data.file;
  }

  // A pin's pictures, the same at every step that takes pins (the plan check, the review): their bubble is one to one.
  const pinPictures = {
    upload: uploadPicture,
    pictureUrl: (file: string) => `${base()}/owner/${encodeURIComponent(file)}`,
  };

  async function post(path: string, body?: unknown): Promise<unknown> {
    const res = await fetch(base() + path, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify(body || {}),
    });
    if (!res.ok) throw await failureOf(res);
    return res.json().catch(() => ({}));
  }

  async function poll(): Promise<void> {
    clearTimeout(timer);
    if (closed || !buildId || locked) return;
    const gen = pollGen;
    // another build followed since this poll began: what it learnt is not this build's
    const stale = (): boolean => gen !== pollGen || closed;
    try {
      const s = statusIn((await getJson('')) as BuildStatus);
      if (stale()) return;
      serviceAway = false;
      const onTheWay = answered === 'plan' || answered === 'rooms';
      const asked =
        !!answered && s.waiting === answered && !(onTheWay && Date.now() - answeredAt > ANSWER_TAKEN_MS);
      if (!asked) answered = null;
      status = asked ? {...s, waiting: null} : s;
      // Its finished home, or its stop on several floors, was shown in this browser: not offered here again (offeredBuilds).
      if (status.finished || status.severalFloors) markSeen(buildId);
      // A sheet of several floors split into a build for each: on to the floors.
      if (status.floorBuilds?.length) {
        goToFloors(status.floorBuilds);
        return;
      }
      // Another floor picked on a check or the review: its own check or review takes the screen's place (each closes what
      // was open); anything else, the progress page.
      if (switching) {
        switching = false;
        const opensItself =
          status.waiting === 'plan' || status.waiting === 'rooms' || status.waiting === 'final';
        if (opensItself) screen = 'progress';
        else showProgress();
      }
      // The floor whose own video is asked for next: its upload, once its plan is ready to go on from.
      if (videoNext === buildId && screen === 'progress' && status.free?.state === 'ready') {
        videoNext = null;
        showUpload(buildId);
      }
      noteSpending(status);
      if (status.has?.plan && !planRead) await loadPlanRead();
      if (stale()) return;
      if (status.waiting === 'rooms' && !namesPlan) await loadNamesPlan();
      if (stale()) return;
      if (status.waiting !== 'rooms') {
        namesPlan = null;
        roomsCheckFor = '';
        // Gone on without the owner's answer: the page shows the build again.
        if (screen === 'rooms') {
          closeRoomsCheck();
          showProgress();
        }
      }
      // The rooms after the video: the editor's "Link rooms" step opens by itself, once per wait.
      if (status.waiting === 'rooms' && namesPlan && screen === 'progress' && roomsCheckFor !== buildId) {
        await startRoomsCheck();
        if (stale()) return;
      }
      if (status.waiting === 'plan' && !checkPlan) await loadCheckPlan();
      if (stale()) return;
      // Read again until the plan is shown again, or the build goes past it (it may go on with no new plan to show).
      const pastPlan = status.steps?.some(step => step.name === 'split' && step.state !== 'todo');
      const wasRereading = planRereading;
      if (status.waiting === 'plan' || pastPlan || status.error || status.finished) planRereading = false;
      // Gone on with a plan not shown again (the corrections are used up): the small plan is the new one.
      if (wasRereading && !planRereading && status.waiting !== 'plan') await loadPlanRead();
      if (stale()) return;
      if (status.waiting !== 'plan') {
        checkPlan = null;
        // Asked again (the build started again after it stopped there): the check opens by itself, as the first time.
        planCheckFor = '';
        // Gone on without the owner's answer (they left it for minutes): the page shows the build again.
        if (screen === 'plan') {
          closePlanCheck();
          showProgress();
        }
      }
      // The plan is read: it opens in the editor, once per reading.
      if (
        status.waiting === 'plan' &&
        checkPlan &&
        screen === 'progress' &&
        planCheckFor !== checkPlan.text
      ) {
        await startPlanCheck();
        if (stale()) return;
      }
      if (status.waiting !== 'final') shownFinal = false;
      review?.setReports(status.reports || []);
      // Pins on a home already taken: once their round is done, its furniture goes into the home, and the review opens again
      // with what came of each pin.
      if (afterReview && screen === 'progress' && afterRoundDone(status)) {
        await takeAfterRound();
        if (stale()) return;
        startReview();
      }
      // The developer's fix of a pin is being made while the owner is in the review (D-129): the progress shows it, and the
      // review opens again with the fixed home.
      if (screen === 'review' && !answered && status.revising) showProgress();
      // The home is ready: straight to it, the pin in hand.
      if (status.waiting === 'final' && screen === 'progress' && !shownFinal) {
        shownFinal = true;
        startReview();
      } else if (screen === 'progress') renderProgress();
    } catch (e) {
      // Not shown to this browser: the page says why and waits for the owner to sign in (lockOut).
      if (locked || stale()) return;
      // Our server is away for now: the build as last seen, and the page asks again (the build is not lost).
      if (isServiceAway(e)) {
        serviceAway = true;
        if (screen === 'progress') renderProgress();
        timer = setTimeout(poll, POLL_MS);
        return;
      }
      status = {...(status || {steps: [], rooms: [], has: {}}), error: messageOf(e)};
      if (switching) {
        switching = false;
        showProgress();
      } else if (screen === 'progress') renderProgress();
    }
    if (stale()) return;
    timer = setTimeout(poll, POLL_MS);
  }

  // The balance changes as the build spends: asked again every few polls, and at once when the build starts or stops
  // waiting for it.
  function noteSpending(now: BuildStatus): void {
    const pausedNow = now.paused || null;
    pollsSinceAccount++;
    const due = pollsSinceAccount >= POLLS_PER_ACCOUNT || pausedNow !== pausedBefore;
    pausedBefore = pausedNow;
    if (offer && due) refreshAccount();
  }

  async function loadPlanRead(): Promise<void> {
    try {
      const res = await fetch(`${base()}/plan?format=${PLAN_VERSION}`, {cache: 'no-store'});
      if (!res.ok) return;
      const plan = readPlan(await res.text());
      planRead = {
        svg: planSvg(plan),
        rooms: plan.rooms.filter(room => !room.solid).length,
        openings: plan.openings.length,
      };
    } catch {}
  }

  // The plan as read and where it lies on the photo, for the owner to check (the build writes both before it asks); the
  // small plan of "The plan is read" is this one too.
  async function loadCheckPlan(): Promise<void> {
    try {
      const [planRes, frameRes, guessesRes, zonesLostRes, missingRes, unsureRes, stairsRes] =
        await Promise.all([
          fetch(`${base()}/plan?format=${PLAN_VERSION}`, {cache: 'no-store'}),
          fetch(`${base()}/plan-frame`, {cache: 'no-store'}),
          fetch(`${base()}/plan-guesses`, {cache: 'no-store'}),
          fetch(`${base()}/plan-zones-lost`, {cache: 'no-store'}),
          fetch(`${base()}/plan-missing`, {cache: 'no-store'}),
          fetch(`${base()}/plan-windows-unsure`, {cache: 'no-store'}),
          fetch(`${base()}/plan-stairs-short`, {cache: 'no-store'}),
        ]);
      if (!planRes.ok || !frameRes.ok) return;
      const frame = readPlanFrame(await frameRes.json());
      if (!frame) return;
      const text = await planRes.text();
      const plan = readPlan(text);
      // The areas the build guessed (in Home Assistant): none from a build without them.
      const guesses = guessesRes.ok ? readPlanGuesses(await guessesRes.json().catch(() => null)) : [];
      // The rooms read again whose zone (drawn with the rooms tool before the pins) did not stay: none, most times.
      const zonesLost = zonesLostRes.ok ? readZonesLost(await zonesLostRes.json().catch(() => null)) : [];
      // A bathroom the plan still lacks after the build read it again for one: none, most times.
      const missing = missingRes.ok ? readZonesLost(await missingRes.json().catch(() => null)) : [];
      // The windows the video did not confirm: none from a build before them, or when the video showed every window.
      const unsureWindows = unsureRes.ok ? readUnsureWindows(await unsureRes.json().catch(() => null)) : [];
      // The staircases read too short for the floor they climb: none, most times.
      const shortStairs = stairsRes.ok ? readUnsureWindows(await stairsRes.json().catch(() => null)) : [];
      checkPlan = {plan, text, frame, guesses, zonesLost, missing, unsureWindows, shortStairs};
      planRead = {
        svg: planSvg(plan),
        rooms: plan.rooms.filter(room => !room.solid).length,
        openings: plan.openings.length,
      };
    } catch {}
  }

  // The owner is at work on an answer on the way: the build is told, at most every LOOKING_SAY_MS, so it waits on.
  function sayLooking(at: 'plan' | 'rooms'): void {
    if (Date.now() - lookingSaid < LOOKING_SAY_MS) return;
    lookingSaid = Date.now();
    post('/looking', {at}).catch(() => {});
  }

  // The owner's pins and words not sent yet go to the build DRAFT_SAY_MS after their last change: an owner who leaves
  // without sending still tells us what they found wrong (a plan check of 2026-12-11: six pins put, none sent, the words
  // kept only in that browser). Only while the build waits there; the answer sent stops a draft still on its way.
  let draftTimer: ReturnType<typeof setTimeout> | undefined;
  function sayDraft(at: 'plan' | 'final', notes: PinNotes): void {
    clearTimeout(draftTimer);
    if (status?.waiting !== at) return;
    const body = {at, pins: pinsOut(notes.pins), text: notes.text};
    draftTimer = setTimeout(() => {
      post('/draft', body).catch(() => {});
    }, DRAFT_SAY_MS);
  }

  // The plan with its rooms' names as the build matched them, for the owner to check (the build writes it before it asks).
  async function loadNamesPlan(): Promise<void> {
    try {
      const res = await fetch(`${base()}/plan?format=${PLAN_VERSION}`, {cache: 'no-store'});
      if (res.ok) namesPlan = readPlan(await res.text());
    } catch {}
  }

  // ---------- the upload ----------

  // The floor the upload is for (D-145): its name, while it is still a floor of the home; none for a whole home.
  const askedFloorName = (): string | null =>
    storeysOf(ed.plan).find(floor => floor.id === floorAsked)?.name ?? null;
  // The floor a video goes to: the floor this upload is for, or the floor of the build it is added to; none for a whole
  // home. A floor's build takes the whole video as that floor's, so the page asks for that floor alone (the owner,
  // 2026-12-12: one floor's video at a time, said plainly).
  function videoFloorName(adding: string | null): string | null {
    if (!adding) return askedFloorName();
    const floorId = floorOfBuild(ed.plan, adding);
    const homeFloor = storeysOf(ed.plan).find(floor => floor.id === floorId);
    if (homeFloor) return homeFloor.name;
    const sheetFloor = buildId === adding ? status?.floorOf : null;
    return sheetFloor?.label ?? null;
  }
  function uploadTitle(adding: string | null): string {
    if (adding) {
      const floor = videoFloorName(adding);
      return floor ? t('Add a video of {0}', floor) : t('Add your video');
    }
    const floor = askedFloorName();
    return floor ? t('{0} in 3D, built by AI', floor) : t('Your home in 3D, built by AI');
  }
  function uploadLead(adding: string | null): string {
    if (adding && videoFloorName(adding))
      return t(
        'Your plan is ready. Film one walk through this floor alone: we put in its furniture where it stands.',
      );
    if (adding)
      return t(
        'Your plan is ready. Film one walk through your home: we put in your furniture where it stands.',
      );
    if (askedFloorName())
      return t('The plan of this floor alone, and one walk through it. The other floors stay as they are.');
    return t(
      'Film one walk through your home. We build the rest: rooms, windows, doors and your furniture where it stands.',
    );
  }

  // The media box while only the free reading of the plan can start (D-144): shown, not hidden, so the owner sees what a
  // package adds; locked, with the package's button in it. Its button's words come with the offer (renderGate).
  function lockedMediaHtml(): string {
    return `<span class="aib-drop-lock aib-free-only">
          <span class="aib-drop-ic">${icon('lock', 18)}</span>
          <span class="aib-drop-text"><b>${esc(t('One video of your home'))}</b><small class="aib-lock-free">${esc(t('After your plan, or now with a package'))}</small><small class="aib-lock-closed">${esc(t('A video comes with a package'))}</small></span>
          <button type="button" class="soft" data-act="buy"></button>
        </span>`;
  }

  // The plan box once the account's free reading is used and there is no package (the owner, 2026-12-12): no plan to
  // drop (nothing could start with it), but the plan already read, free, a click away; without one, a closed box.
  function closedPlanHtml(): string {
    return `<span class="aib-drop-done">
          <span class="aib-drop-ic">${icon('check', 18)}</span>
          <span class="aib-drop-text"><b>${esc(t('Your plan is ready'))}</b><small>${esc(t('Your plan waits for you.'))}</small><small class="aib-plan-another">${esc(t('Another home? Add its plan here.'))}</small></span>
          <button type="button" class="primary" data-act="free-continue">${esc(t('Continue'))}${icon('right', 15)}</button>
        </span>
        <span class="aib-drop-lock aib-plan-lock">
          <span class="aib-drop-ic">${icon('lock', 18)}</span>
          <span class="aib-drop-text"><b>${esc(t('Floor plan'))}</b><small>${esc(t('Buy a package first'))}</small></span>
        </span>`;
  }

  // The upload page: a new build's plan and video or photos; with `adding`, the video or photos for that build, whose plan
  // was read free (its plan is there: only the media box shows).
  function showUpload(adding: string | null = null): void {
    closeSignIn();
    addingTo = adding;
    screen = 'upload';
    freeBuildAsked = null;
    cover(true);
    // Adding to a build keeps its address: opened again, it is the build's page with "Add a video" on it.
    setAddress(adding ? {build: adding} : 'upload');
    chosen = noFiles();
    chosenSeconds = null;
    uploadEstimate = null;
    // A floor's video or photos: that floor's rooms alone.
    const forFloor = !!videoFloorName(adding);
    const mediaTitle = forFloor ? t('Video or photos of this floor') : t('Video or photos of your home');
    const mediaNote = forFloor
      ? t('Only this floor: one walk through its rooms, or photos of each room')
      : t('One walk through every room, or photos of each room');
    const drop = (
      kind: string,
      ic: string,
      title: string,
      note: string,
      accept: string,
      multiple: boolean,
      extra = '',
    ): string => `
      <label class="aib-drop" data-kind="${kind}">
        <input type="file" class="vh" accept="${accept}" ${multiple ? 'multiple' : ''}>
        <span class="aib-drop-ic">${icon(ic, 20)}</span>
        <span class="aib-drop-text"><b>${esc(title)}</b><small>${esc(note)}</small></span>
        <span class="aib-drop-file" hidden></span>${extra}
      </label>`;
    root.innerHTML = `
      <div class="aib-screen">
        <header class="aib-head">
          <button class="ib" data-act="exit" title="${esc(t('Back'))}">${icon('left', 18)}</button>
          <span class="logo">${icon('sparkles', 15)}</span><b>${esc(t('AI build'))}</b>
        </header>
        <main class="aib-upload${adding ? ' aib-adding' : ''}">
          <h1>${esc(uploadTitle(adding))}</h1>
          <p class="aib-lead">${esc(uploadLead(adding))}</p>
          <div class="aib-files" hidden>
          <div class="aib-drops">
            <section class="aib-part" data-part="plan">
              <header class="aib-part-head"><i class="aib-num">1</i><b>${esc(t('Your plan'))}</b><em class="aib-price aib-price-free">${esc(t('Free'))}</em></header>
              <ul class="aib-get">
                <li>${esc(t('Walls and rooms to scale'))}</li>
                <li>${esc(t('Doors and windows'))}</li>
                <li>${esc(t('You check it, then it opens in the editor'))}</li>
              </ul>
              ${drop('plan', 'image', t('Floor plan'), t('A photo, a scan, a PDF or a sketch with room names'), PLAN_ACCEPT, false, closedPlanHtml())}
              ${askedFloorName() ? '' : `<p class="aib-part-note">${icon('info', 13)}<span>${esc(t('Floors on separate pictures? Start with one, add the rest later with “Add a floor”.'))}</span></p>`}
            </section>
            <section class="aib-part" data-part="media">
              <header class="aib-part-head"><i class="aib-num">${adding ? '' : '2'}</i><b>${esc(t('Your furniture'))}</b><em class="aib-price aib-price-media"></em></header>
              <ul class="aib-get">
                <li>${esc(t('Beds, sofas, tables and lamps where they stand'))}</li>
                <li>${esc(t('Colours and materials as in your video'))}</li>
                <li>${esc(t('Your home in 3D, changed with pins'))}</li>
              </ul>
              ${drop('media', 'video', mediaTitle, mediaNote, 'video/*,image/*,.heic,.heif,.mov', true, lockedMediaHtml())}
            </section>
          </div>
          <ul class="aib-tips" data-for="video" aria-label="${esc(t('How to film'))}">
            <li>${icon('phoneSideways', 15)}<span>${esc(t('Hold the phone sideways'))}</span></li>
            <li>${icon('bulb', 15)}<span>${esc(t('Lights on. No need to tidy up.'))}</span></li>
            <li>${icon('rotate', 15)}<span>${esc(t('Walk slowly, turn around in each room'))}</span></li>
          </ul>
          <ul class="aib-tips" data-for="photos" aria-label="${esc(t('How to take the photos'))}" hidden>
            <li>${icon('image', 15)}<span>${esc(t('Two or three photos of each room'))}</span></li>
            <li>${icon('expand', 15)}<span>${esc(t('From the corners, the whole room in view'))}</span></li>
            <li>${icon('bulb', 15)}<span>${esc(t('Lights on. No need to tidy up.'))}</span></li>
          </ul>
          <p class="aib-video-note" role="status" hidden>${icon('info', 15)}<span></span></p>
          <div class="aib-gate" hidden></div>
          <div class="aib-go">
            <button class="primary aib-big" data-act="start" disabled>${icon('sparkles', 16)}${esc(askedFloorName() ? t('Build this floor') : t('Build my home'))}</button>
            <span class="aib-go-facts">
              <span class="aib-time">${icon('clock', 14)}<span>${esc(t('About 15 minutes. You can close the page meanwhile.'))}</span></span>
              <span class="aib-go-cost"></span>
            </span>
            <span class="aib-go-account"></span>
            <small class="aib-go-line" role="status" hidden></small>
          </div>
          <div class="aib-sending" hidden><i class="aib-meter"><i></i></i><span></span></div>
          </div>
          <div class="aib-why" hidden>
            ${showcaseHtml(inHa)}
          </div>
        </main>
      </div>`;
    find(root, '.aib-head').append(newHeadBar(false));
    fillShowcase(root, {api, inHa});
    const start = find<HTMLButtonElement>(root, '[data-act=start]');
    for (const place of [find(root, '.aib-go-account'), find(root, '.aib-gate')]) {
      place.addEventListener('click', e => {
        const button = targetOf(e).closest<HTMLButtonElement>('[data-act=buy]');
        if (button) buy(button);
      });
    }
    // The line under the tips about the chosen video: hidden when there is nothing to say. It never blocks the build.
    // A video for a plan read already: its rooms, which the video's length is held against.
    const planRooms = adding && planRead ? planRead.rooms : 0;
    const showVideoConcern = (concern: VideoConcern | null): void => {
      const note = find(root, '.aib-video-note');
      note.hidden = !concern;
      find(note, 'span').textContent = concern ? videoConcernText(concern, chosenSeconds, planRooms) : '';
    };
    // Files left out of a choice (too many, too big): said on the note's line until the next choice.
    let leftOutLine: string | null = null;
    const showLeftOut = (): void => {
      if (!leftOutLine) return;
      const note = find(root, '.aib-video-note');
      note.hidden = false;
      find(note, 'span').textContent = leftOutLine;
    };
    // The tips for filming, or for taking photos when only photos are chosen.
    const showTips = (): void => {
      const photosOnly = chosen.photos.length > 0 && !chosen.videos.length;
      find(root, '.aib-tips[data-for=video]').hidden = photosOnly;
      find(root, '.aib-tips[data-for=photos]').hidden = !photosOnly;
    };
    // A file that cannot go where it was put: one line under the tips, the choice before it kept.
    const sayWrongFile = (line: string): void => {
      const note = find(root, '.aib-video-note');
      note.hidden = false;
      find(note, 'span').textContent = line;
    };
    // A picture the browser cannot show (an HEIC, a PDF): an icon and the file's name instead.
    const pictureOrName = (file: File): string =>
      showable(file)
        ? `<img alt="">`
        : `<span class="aib-drop-name">${icon(file.type === 'application/pdf' || /\.pdf$/i.test(file.name) ? 'file' : 'image', 22)}<em>${esc(file.name)}</em></span>`;
    // A plan chosen while signed out: the sign-in card is the next step, brought into sight (on a phone it is below the
    // furniture's card, and the one button in sight was "Buy a package").
    const showSignInNext = (): void => {
      if (uploadGate() !== 'sign-in') return;
      const gate = root.querySelector<HTMLElement>('.aib-gate');
      if (!gate || gate.hidden) return;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      gate.scrollIntoView({block: 'nearest', behavior: reduced ? 'auto' : 'smooth'});
    };
    // The plan's box: the plan chosen (its picture, or an icon and its name), with a caption for a page taken from a PDF.
    const planLabel = find(root, '.aib-drop[data-kind=plan]');
    const planShown = find(planLabel, '.aib-drop-file');
    let planCaption: string | null = null;
    const showPlan = (plan: File | null, caption: string | null = null): void => {
      chosen.plan = plan;
      planCaption = caption;
      planShown.hidden = !plan;
      planLabel.classList.toggle('has', !!plan);
      planShown.innerHTML = plan ? pictureOrName(plan) : '';
      if (plan && caption)
        planShown.insertAdjacentHTML(
          'beforeend',
          `<small class="aib-drop-page">${esc(caption)} · <button type="button" class="aib-link" data-act="change-page">${esc(t('Change page'))}</button></small>`,
        );
      const img = planShown.querySelector<HTMLImageElement>('img');
      if (plan && img) img.src = URL.createObjectURL(plan);
      syncStart();
      if (plan) showSignInNext();
    };
    // While the service reads a PDF: its name and a spinner; no plan yet, so the build cannot start.
    const showPlanBusy = (pdf: File): void => {
      chosen.plan = null;
      planShown.hidden = false;
      planLabel.classList.add('has');
      planShown.innerHTML = `<span class="aib-drop-name">${icon('file', 22)}<em>${esc(pdf.name)}</em><span class="aib-drop-busy"><i class="spin"></i>${esc(t('Looking for the plan in the PDF…'))}</span></span>`;
      syncStart();
    };
    // A PDF of many pages (plan-pages.ts, D-131): the service finds the plan's page, the owner confirms it or picks another,
    // and that page, drawn large, is the plan that goes up. A newer choice of plan makes an older answer moot (pdfTurn).
    let pdfTurn = 0;
    let pdfChoice: {pdf: File; pages: PlanPages; page: number} | null = null;
    const pickPdfPage = async (pdf: File, pages: PlanPages, pickedBefore: number | null): Promise<void> => {
      const turn = pdfTurn;
      const before = {plan: chosen.plan, caption: planCaption};
      const page = await openPagePicker(root, {api, pages, pickedBefore});
      if (turn !== pdfTurn || screen !== 'upload') return;
      if (!page) return showPlan(before.plan, before.caption);
      showPlanBusy(pdf);
      try {
        const file = await pagePlanFile(api, pages, page, pdf.name);
        if (turn !== pdfTurn) return;
        pdfChoice = {pdf, pages, page};
        showPlan(file, t('Page {0} of {1}', page, pages.pages));
      } catch {
        if (turn !== pdfTurn) return;
        showPlan(before.plan, before.caption);
        sayWrongFile(t('Could not open this PDF: add it again, or a photo of the plan.'));
      }
    };
    const takePdf = async (pdf: File): Promise<void> => {
      const turn = ++pdfTurn;
      pdfChoice = null;
      showPlanBusy(pdf);
      let pages: PlanPages;
      try {
        pages = await splitPlanPdf(api, pdf);
      } catch {
        if (turn !== pdfTurn) return;
        showPlan(null);
        sayWrongFile(t('Could not open this PDF: add it again, or a photo of the plan.'));
        return;
      }
      if (turn !== pdfTurn || screen !== 'upload') return;
      // One page is the plan itself: it goes up as a PDF always did.
      if (pages.pages === 1) return showPlan(pdf);
      showPlan(null);
      await pickPdfPage(pdf, pages, null);
    };
    // "Change page" on the plan's caption opens the pages again, not the file dialog of the box around it.
    planLabel.addEventListener('click', e => {
      if (!targetOf(e).closest('[data-act=change-page]') || !pdfChoice) return;
      e.preventDefault();
      e.stopPropagation();
      pickPdfPage(pdfChoice.pdf, pdfChoice.pages, pdfChoice.page);
    });
    const setFiles = (kind: string | undefined, list: File[]): void => {
      const label = find(root, `.aib-drop[data-kind=${kind}]`);
      const shownFile = find(label, '.aib-drop-file');
      if (kind === 'plan') {
        const plan = list.find(isPlanFile);
        // A video or a document dropped on the plan: said, not silently taken for nothing.
        if (!plan) return sayWrongFile(t('This is not a floor plan: add a photo, a scan or a PDF'));
        if (isPdfFile(plan)) {
          takePdf(plan);
          return;
        }
        pdfTurn++;
        pdfChoice = null;
        showPlan(plan);
        return;
      } else {
        const sorted = sortMedia(list);
        const {videos, photos} = sorted;
        if (!videos.length && !photos.length) {
          if (sorted.tooBig.length)
            return sayWrongFile(t('Too big, left out: {0}', sorted.tooBig.join(', ')));
          return sayWrongFile(t('These are not videos or photos'));
        }
        chosen.videos = videos;
        chosen.photos = photos;
        leftOutLine = sorted.tooBig.length
          ? t('Too big, left out: {0}', sorted.tooBig.join(', '))
          : sorted.tooMany
            ? t('Only the first {0} photos are taken', MOST_PHOTOS)
            : null;
        // The estimate follows the videos' length, once the browser has read it; a video likely to give a thin build
        // gets a gentle line, and so do a few photos with no video.
        chosenSeconds = null;
        showVideoConcern(null);
        showLeftOut();
        showTips();
        askUploadEstimate();
        if (videos.length) {
          videosFacts(videos).then(facts => {
            if (chosen.videos !== videos) return;
            chosenSeconds = totalSeconds(facts);
            askUploadEstimate();
            showVideoConcern(videoConcern(facts, planRooms));
            showLeftOut();
          });
        } else if (photos.length < FEW_PHOTOS) {
          const note = find(root, '.aib-video-note');
          note.hidden = false;
          find(note, 'span').textContent = t(
            'A few photos show little of a home: add two or three of each room',
          );
          showLeftOut();
        }
        const megabytes = [...videos, ...photos].reduce((sum, f) => sum + f.size, 0) / 1e6;
        const counts = [
          videos.length ? t('{0, plural, one {# video} other {# videos}}', videos.length) : '',
          photos.length ? t('{0, plural, one {# photo} other {# photos}}', photos.length) : '',
        ].filter(Boolean);
        if (videos.length) {
          shownFile.innerHTML = `<video muted playsinline preload="metadata"></video><small></small>`;
          find<HTMLVideoElement>(shownFile, 'video').src = URL.createObjectURL(videos[0]) + '#t=1';
        } else {
          // Up to four photos side by side; one the browser cannot show is a tile with its icon.
          const tiles = photos.slice(0, 4);
          shownFile.innerHTML = `<span class="aib-photo-grid n${tiles.length}">${tiles
            .map(photo =>
              showable(photo) ? '<img alt="">' : `<span class="aib-photo-tile">${icon('image', 20)}</span>`,
            )
            .join('')}</span><small></small>`;
          const images = shownFile.querySelectorAll<HTMLImageElement>('img');
          tiles.filter(showable).forEach((photo, i) => (images[i].src = URL.createObjectURL(photo)));
        }
        find(shownFile, 'small').textContent = [...counts, `${Math.round(megabytes)} MB`].join(' · ');
      }
      shownFile.hidden = false;
      label.classList.add('has');
      syncStart();
    };
    // The media box locked while only the free reading can start: a click on it is the package's button, never the files.
    const lockedNow = (): boolean => root.querySelector('.aib-upload.aib-media-locked') !== null;
    // closed without a package (renderGate): a click opens no files; the plan read free opens from its button
    const closedNow = (kind: string | undefined): boolean =>
      root.querySelector(kind === 'plan' ? '.aib-upload.aib-plan-closed' : '.aib-upload.aib-media-closed') !==
      null;
    // With a package and the plan read free offered first (aib-plan-waits), the box opens the files for another home's plan;
    // only its "Continue" goes to the plan read free.
    planLabel.addEventListener('click', e => {
      const onContinue = (e.target as HTMLElement).closest('[data-act=free-continue]') !== null;
      if (!closedNow('plan') && !onContinue) return;
      e.preventDefault();
      const freeBuild = account?.freeBuild;
      if (freeBuild && onContinue) switchBuild(freeBuild);
    });
    const mediaLabel = find(root, '.aib-drop[data-kind=media]');
    mediaLabel.addEventListener('click', e => {
      if (closedNow('media')) {
        e.preventDefault();
        return;
      }
      if (!lockedNow()) return;
      e.preventDefault();
      buy(find<HTMLButtonElement>(mediaLabel, '.aib-drop-lock [data-act=buy]'));
    });
    for (const label of root.querySelectorAll<HTMLElement>('.aib-drop')) {
      const kind = label.dataset.kind;
      const input = find<HTMLInputElement>(label, 'input');
      // A file input always has its list.
      input.onchange = () => setFiles(kind, [...input.files!]);
      label.addEventListener('dragover', e => {
        e.preventDefault();
        label.classList.add('over');
      });
      label.addEventListener('dragleave', () => label.classList.remove('over'));
      label.addEventListener('drop', e => {
        e.preventDefault();
        label.classList.remove('over');
        if (closedNow(kind)) return sayWrongFile(t('Buy a package first'));
        if (kind === 'media' && lockedNow()) return sayWrongFile(t('A video comes with a package'));
        // A drop carries its data.
        setFiles(kind, [...e.dataTransfer!.files]);
      });
    }
    // Back from a provider's sign-in or the checkout: the files chosen before are back in their places.
    // Signed in there from the build button: the build starts once the account is known (startAfterSignIn).
    takeChosen().then(async kept => {
      if (!kept || screen !== 'upload') return;
      if (kept.plan) setFiles('plan', [kept.plan]);
      if (haveRooms(kept)) setFiles('media', [...kept.videos, ...kept.photos]);
      if (!kept.startWhenSignedIn) return;
      startWhenSignedIn = true;
      await accountReady;
      startAfterSignIn();
    });
    // Adding to a build: back to its page; else out of the AI build.
    find(root, '[data-act=exit]').onclick = adding
      ? () => {
          addingTo = null;
          showProgress();
          poll();
        }
      : exit;
    // Signed out, the button opens the sign-in; else it is on only with a plan, a video or photos and something left (syncStart).
    start.onclick = () => {
      if (offer && !account) askSignIn('build', null, true);
      else send(chosen);
    };
    renderGo();
  }

  // The files go up in chunks with a progress bar (ai-upload.ts: the tunnel refuses a request over 100 MB); then the build's
  // progress. A build that cannot start says why: signed out (the sign-in opens), or nothing left (the package to buy).
  // Stopped midway (the connection stayed away), the button goes on from what the service has, while the files are the same.
  async function send(files: ChosenFiles): Promise<void> {
    const sending = find(root, '.aib-sending');
    const bar = find(sending, '.aib-meter>i');
    const line = find(sending, 'span');
    const start = find<HTMLButtonElement>(root, '[data-act=start]');
    start.disabled = true;
    start.dataset.sending = '1';
    sending.hidden = false;
    sending.classList.remove('err');
    line.textContent = t('Uploading…');
    accountLine = null;
    accountLineIsHint = false;
    renderGo();
    if (!uploading || !sameFiles(uploading.files, files)) uploading = {files: {...files}, job: {id: null}};
    const showShare = (share: number): void => {
      bar.style.width = `${(share * 100).toFixed(1)}%`;
      line.textContent = t('Uploading… {0}%', Math.floor(share * 100));
    };
    const stopped = (): void => {
      delete start.dataset.sending;
      syncStart();
    };
    let buildStarted: string;
    // The free reading of the plan sends the plan alone; more for a build, its video or photos alone.
    const free = uploadGate() === 'free';
    const freeFloor = free ? freeFloorOf() : null;
    const adding = addingTo;
    try {
      // There is a plan, or a video or photos to add: the button is on only then (syncStart).
      const request = {
        api,
        ...(freeFloor
          ? {use: 'free-floor' as const, build: freeFloor}
          : free
            ? {use: 'free-plan' as const}
            : adding
              ? {use: 'more' as const, build: adding}
              : {}),
        plan: adding ? null : files.plan,
        videos: free ? [] : files.videos,
        photos: free ? [] : files.photos,
        lang: getLang(),
        // in Home Assistant the build is told the owner's areas, and links its rooms to them (D-136); for a floor of a home
        // of several, that floor's areas and lights alone
        ...(inHa ? {areas: haAreas(ed, floorAsked), lights: haLights(ed, floorAsked)} : {}),
      };
      buildStarted = await uploadBuild(request, uploading.job, browserTransport(), showShare);
    } catch (error) {
      const failure = error instanceof UploadFailed ? error : new UploadFailed(0, null, String(error));
      if (failure.status === 401 || failure.status === 402) {
        sending.hidden = true;
        stopped();
        if (failure.status === 401) {
          account = null;
          renderAccount();
          askSignIn('build', null, true);
          return;
        }
        await refreshAccount();
        sayEmptyStart();
        return;
      }
      // The free reading was taken meanwhile (another tab), or today's ran out: the page shows the package instead.
      // So with the home's free floors (all read, or the home not the free reading's).
      const floorsRefused = failure.code === 'FREE_FLOORS_USED' || failure.code === 'NOT_FREE_HOME';
      if (floorsRefused) freeFloorsRefused = true;
      if (failure.code === 'FREE_PLAN_USED' || failure.code === 'FREE_PLANS_DAY_FULL' || floorsRefused) {
        sending.hidden = true;
        stopped();
        await refreshAccount();
        renderGo();
        return;
      }
      sending.classList.add('err');
      line.textContent = t(
        'Could not upload: {0}',
        failure.status ? refusedText(failure) : t('no connection'),
      );
      stopped();
      return;
    }
    uploading = null;
    addingTo = null;
    // A new home: the plan open now is kept aside ("Restore previous plan"), the editor starts clean. In Home Assistant the plan
    // is the home's, on its dashboard too: it stays until the new home is taken (loadIntoEditor). A video added to a build
    // whose plan was read free goes on from that plan: nothing is cleared.
    // A floor of a home of several: the home stays, the build is that floor's (its source names it).
    if (floorAsked && !adding) bindFloor(buildStarted);
    else if (!inHa && !adding) {
      await flows?.keepPrev?.();
      await ed.underlay.clear();
      ed.setPlan(emptyPlan(), {fit: false});
    }
    quietSetup();
    forgetPlanCheck();
    // A floor of a sheet that came with a video of the whole house: the next floor still asking for its own video is asked
    // now (this floor's build goes on meanwhile, a tap away in the floor switch); with none, this build is followed.
    const sheetFloor = adding && status?.videoAfterPlan ? status.floorOf : null;
    const nextFloor = sheetFloor ? await floorAskingForVideo(sheetFloor) : null;
    if (nextFloor && nextFloor !== buildStarted) {
      askVideoOf(nextFloor);
      return;
    }
    buildId = buildStarted;
    follow(buildId);
    setAddress({build: buildId});
    showProgress();
    poll();
  }

  // ---------- the progress ----------

  function showProgress(): void {
    closePlanCheck();
    closeRoomsCheck();
    closeReview();
    closeSignIn();
    screen = 'progress';
    cover(true);
    root.innerHTML = `
      <div class="aib-screen">
        <header class="aib-head">
          <span class="logo">${icon('sparkles', 15)}</span><b class="aib-title"></b>
          <nav class="aib-floor-bar" hidden></nav>
          <span class="aib-eta"></span>
          <button class="ib aib-exit" data-act="exit" title="${esc(t('Close'))}">${icon('x', 17)}</button>
        </header>
        <i class="aib-meter aib-overall"><i></i></i>
        <main class="aib-progress">
          <ol class="aib-steps">${STAGES.map(
            (stage, i) => `<li class="aib-step st-todo" data-stage="${stage.key}">
              <span class="aib-dot">${i + 1}</span>
              <span class="aib-step-text">
                <span class="aib-step-head"><b>${esc(t(stage.label))}</b><em></em></span>
                <small>${esc(t(stage.note))}</small>
                <span class="aib-step-live" hidden></span>
                <i class="aib-meter aib-step-bar" hidden><i></i></i>
              </span>
            </li>`,
          ).join('')}
          <li class="aib-step aib-step-more">
            <span class="aib-dot">${icon('lock', 13)}</span>
            <span class="aib-step-text">
              <span class="aib-step-head"><b>${esc(t('Furniture from a video'))}</b><em class="aib-price aib-price-media"></em></span>
              <small>${esc(t('Add one video: this build goes on to your furniture'))}</small>
              <button class="soft" data-act="add-video">${icon('video', 15)}${esc(t('Add a video'))}</button>
            </span>
          </li></ol>
          <section class="aib-live">
            <div class="aib-cta"></div>
            <div class="aib-making" hidden><h3>${esc(t('Furniture'))}<span></span></h3><div class="aib-chips"></div></div>
            <div class="aib-reading" hidden></div>
            <div class="aib-watching" hidden><h3>${esc(t('Watching your video'))}</h3>
              <p class="aib-watching-line"><i class="spin"></i><span>${esc(t('Finding which room is where'))}</span></p>
              <div class="aib-watch-frames"></div></div>
            <div class="aib-found" hidden><h3>${esc(t('Rooms from your video'))}</h3><div class="aib-rooms"></div></div>
          </section>
        </main>
        <footer class="aib-foot">
          ${
            inHa
              ? `<span>${esc(t('You can close this page: the build goes on, and shows on the start screen.'))}</span>`
              : `<span>${esc(t('You can close this page: the build goes on. Come back by this link.'))}</span>
          <button class="soft" data-act="copy">${esc(t('Copy link'))}</button>`
          }
        </footer>
      </div>`;
    find(root, '.aib-exit').before(newHeadBar(true));
    find(root, '[data-act=exit]').onclick = exit;
    const copy = root.querySelector<HTMLElement>('[data-act=copy]');
    if (copy)
      copy.onclick = async e => {
        // The button the handler is on.
        const button = e.currentTarget as HTMLButtonElement;
        try {
          await navigator.clipboard.writeText(location.href);
          button.textContent = t('Copied');
        } catch {
          button.textContent = location.href;
        }
      };
    find(root, '.aib-cta').addEventListener('click', onCta);
    // a free reading's next step, under its one stage: the furniture from a video, with its price
    find(root, '.aib-step-more').addEventListener('click', onCta);
    find(root, '.aib-floor-bar').addEventListener('click', e => {
      const floor = targetOf(e).closest<HTMLElement>('[data-floor]');
      if (!floor || !status?.floorOf) return;
      const index = Number(floor.dataset.floor);
      if (index !== status.floorOf.index) switchBuild(floorBuildId(status.floorOf.parent, index));
    });
    renderProgress();
  }

  const stepRunning = (name: string): boolean =>
    shown().steps?.find(x => x.name === name)?.state === 'running';
  const roomById = (id: string | undefined): VideoRoom | undefined =>
    shown().rooms?.find(room => room.id === id);
  const nameOf = (room: VideoRoom | undefined): string =>
    videoRoomNames(shown().rooms || []).get(room?.id) ?? roomName(room || {guess: ''});
  // A line that changes every few seconds, the same for everyone looking at the same moment; offset — another place in the turn.
  const turn = (): number => Math.floor(Date.now() / 1000 / PHRASE_SECONDS);
  const inTurn = <Item>(list: Item[], offset = 0): Item => list[(turn() + offset) % list.length];
  // What the step does, in turn.
  // A build from photos only speaks of the photos (PHOTO_WORDS, PHOTO_PHRASES).
  const fromPhotos = (): boolean => status?.input === 'photos';
  const words = (text: string): string => (fromPhotos() && PHOTO_WORDS[text]) || text;
  const phrasesOf = (step: PhraseStep): string[] => (fromPhotos() && PHOTO_PHRASES[step]) || PHRASES[step];
  const phrase = (step: PhraseStep): string => t(words(inTurn(phrasesOf(step))));
  // Every other turn: a line about the work in hand (its room or piece in turn too), what the step does between — the line never
  // stands still for long, and each room still gets its turn.
  const inHalfTurn = <Item>(list: Item[]): Item => list[Math.floor(turn() / 2) % list.length];
  const between = (line: string, step: PhraseStep): string =>
    turn() % 2 ? t(words(inHalfTurn(phrasesOf(step)))) : line;

  // What the plan call is at: thinking (what it works out, in turn), writing (the rooms as they come), or fixing what our code found.
  function planLine(): string {
    const call = shown().live?.plan;
    if (call && call.round > 0) return phrase('planFix');
    if (call?.phase === 'writing' && call.rooms.length) return t('Found: {0}', call.rooms.at(-1));
    if (call?.phase === 'writing') return t('Writing down the plan');
    return phrase('plan');
  }

  // The line under a running stage: what it is working on right now.
  function stageLine(stage: Stage): string {
    const status = shown();
    if (status.paused === 'balance') return t('Waiting for a top-up');
    if (status.paused === 'payments') return t('Waiting for payments');
    if (status.paused === 'service') return t('Paused on our side');
    const live: BuildLive = status.live || {};
    if (stage.key === 'plan') return planLine();
    if (stage.key === 'rooms') {
      if (stepRunning('split')) return phrase('split');
      if (stepRunning('frames')) return phrase('frames');
      const rooms = Object.entries(live.rooms || {});
      const writing = rooms.filter(([, call]) => call.phase === 'writing' && call.pieces.length);
      if (writing.length) {
        // The room written last, and its piece written last: both lists have something (checked above).
        const [id, call] = writing.at(-1)!;
        return `${nameOf(roomById(id))}: ${pieceName(call.pieces.at(-1)!)}`;
      }
      const looking = rooms
        .filter(([, call]) => call.phase !== 'done')
        .map(([id]) => roomById(id))
        .filter(Boolean);
      if (looking.length) return between(t('Looking at: {0}', nameOf(inHalfTurn(looking))), 'rooms');
      if (stepRunning('recon')) return phrase('recon');
      return phrase('rooms');
    }
    if (stage.key === 'furniture') {
      if (stepRunning('bind')) return phrase('bind');
      const work = live.making?.at(-1);
      if (work?.how === 'parts') return between(t('Making from parts: {0}', pieceName(work)), 'parts');
      if (work) return between(t('Comparing with our model: {0}', pieceName(work)), 'ours');
      if (stepRunning('colours')) return phrase('colours');
      return phrase(stepRunning('parts') ? 'parts' : 'ours');
    }
    if (stage.key === 'assembly') {
      const checking = live.checking?.map(roomById).filter(Boolean) || [];
      if (status.revising && checking.length)
        return between(t('Changing: {0}', nameOf(inHalfTurn(checking))), 'revise');
      if (status.revising) return phrase('revise');
      if (stepRunning('assemble')) return phrase('assemble');
      if (stepRunning('light')) return phrase('light');
      if (checking.length) return between(t('Second look: {0}', nameOf(inHalfTurn(checking))), 'check');
      return phrase('check');
    }
    return phrase(stepRunning('shot') ? 'shot' : 'report');
  }

  // The small count beside a stage's name.
  function stageMeta(stage: Stage, state: StageState): string {
    const status = shown();
    const live: BuildLive = status.live || {};
    if (state === 'ask') return t('Ready to check');
    if (state !== 'running') return '';
    if (stage.key === 'plan' && live.plan?.rooms?.length)
      return t('{0, plural, one {# room} other {# rooms}}', live.plan.rooms.length);
    // A room left out (an open-air space the plan does not show) is not counted: its call is not made.
    const builtRooms = (status.rooms || []).filter(room => !room.left);
    if (stage.key === 'rooms' && builtRooms.length)
      return t('{0} of {1}', builtRooms.filter(room => room.done).length, builtRooms.length);
    if (stage.key === 'furniture' && live.madeCount) return t('{0} ready', live.madeCount);
    if (stage.key === 'assembly' && stepRunning('check') && !status.revising) {
      const total = status.rooms.filter(room => room.name).length;
      return total ? t('{0} of {1}', Math.min(total, live.checked?.length || 0), total) : '';
    }
    return '';
  }

  // A line that changed comes in softly; the same line stays still.
  function setLine(node: HTMLElement, text: string): void {
    node.hidden = !text;
    if (node.textContent === text) return;
    node.textContent = text;
    node.classList.remove('aib-swap');
    void node.offsetWidth;
    node.classList.add('aib-swap');
  }

  function renderSteps(): void {
    STAGES.forEach((stage, i) => {
      const item = find(root, `.aib-step[data-stage="${stage.key}"]`);
      const state = stageState(status, stage);
      if (!item.classList.contains(`st-${state}`)) {
        item.className = `aib-step st-${state}`;
        find(item, '.aib-dot').innerHTML =
          state === 'done'
            ? icon('check', 13)
            : state === 'running'
              ? '<i class="spin"></i>'
              : state === 'ask'
                ? icon('eye', 13)
                : state === 'stopped'
                  ? icon('alert', 13)
                  : String(i + 1);
      }
      find(item, 'em').textContent = stageMeta(stage, state);
      const liveLine =
        state === 'running' ? stageLine(stage) : state === 'stopped' ? t('Your plan has several floors') : '';
      setLine(find(item, '.aib-step-live'), liveLine);
      const bar = find(item, '.aib-step-bar');
      bar.hidden = state !== 'running';
      if (state === 'running') barOf(bar).style.width = percent(stageShare(shown(), stage));
    });
  }

  // The card at the top of the live part: what the owner can do now, or what the build is busy with for them.
  function ctaCard(): {key: string; html: string} {
    const s = shown();
    if (locked) return lockedCard();
    if (serviceAway) {
      return {
        key: 'service-away',
        html: `<div class="aib-card">
          <span class="aib-card-ic"><i class="spin"></i></span>
          <span class="aib-card-text"><b>${esc(t('No connection to our server'))}</b><small>${esc(t('We keep trying. Your build is not lost.'))}</small></span></div>`,
      };
    }
    if (s.severalFloors && floorsSplit(s.severalFloors)) {
      // Each floor is cut out of the sheet and read on its own: the page goes on to the first floor's build once they start.
      const labels = (s.severalFloors.boxes ?? []).map(
        (box, index) => box.label || t('Floor {0}', index + 1),
      );
      // The sheet came with a video of the whole house: each floor asks for its own once its plan is checked.
      const then = s.videoAfterPlan
        ? `<small>${esc(t('Then a video of each floor, one at a time.'))}</small>`
        : '';
      return {
        key: 'floors-split',
        html: `<div class="aib-card">
          <span class="aib-card-ic"><i class="spin"></i></span>
          <span class="aib-card-text"><b>${esc(t('Each floor is read on its own'))}</b><small>${esc(labels.join(' · '))}</small>${then}</span></div>`,
      };
    }
    if (s.severalFloors) {
      // The split and the plan call are spent; the build goes no further. A plan of one floor (or this one cropped) goes on.
      return {
        key: 'several-floors',
        html: `<div class="aib-card asking">
          <span class="aib-card-ic">${icon('plan', 20)}</span>
          <span class="aib-card-text"><b>${esc(t('We build one floor for now'))}</b><small>${esc(t('Upload a plan of one floor, or crop this one to one floor.'))}</small></span>
          <button class="primary" data-act="new-build">${esc(t('Upload a plan'))}</button></div>`,
      };
    }
    if (s.error && s.fileProblem) {
      // The files themselves: trying again would stop the same way, so the way out is other files. After the photos and
      // videos were deleted, the files are not broken but gone.
      const filesLine = s.mediaDeleted ? t(MEDIA_DELETED_LINE) : t(FILE_PROBLEMS[s.fileProblem]);
      return {
        key: `files:${s.fileProblem}`,
        html: `<div class="aib-card bad">
          <span class="aib-card-ic">${icon('alert', 20)}</span>
          <span class="aib-card-text"><b>${esc(t('The build stopped'))}</b><small title="${esc(s.error)}">${esc(filesLine)}</small></span>
          <button class="primary" data-act="new-build">${esc(t('Upload again'))}</button></div>`,
      };
    }
    if (s.error) {
      // An error of our own code is said in words; its message stays on hover, for us.
      const why = s.ourCode ? t('An error in our code, not in the files') : s.error;
      return {
        key: `error:${s.error}`,
        html: `<div class="aib-card bad">
          <span class="aib-card-ic">${icon('alert', 20)}</span>
          <span class="aib-card-text"><b>${esc(t('The build stopped'))}</b><small title="${esc(s.error)}">${esc(why)}</small></span>
          <button class="primary" data-act="resume">${esc(t('Try again'))}</button></div>`,
      };
    }
    if (s.queued) return queuedCard(s.queued);
    const paused = pausedCard(s.paused, {offer, line: accountLine});
    if (paused.key) return paused;
    // A free reading whose plan the owner said is right: it is theirs to take into the editor, and a video added with a
    // package takes it on to the furniture.
    if (s.free?.state === 'ready') {
      const thumb = s.has.shot
        ? `<img src="${base()}/shot?v=${Date.now()}" alt="">`
        : `<span class="aib-card-ic">${icon('plan', 22)}</span>`;
      // A purchase that did not go through is said on this card: its buttons stay, to try again.
      const line = accountLine
        ? `<small class="aib-wallet-err">${esc(accountLine)}</small>`
        : `<small>${esc(t('Walls, rooms, doors and windows, ready to open.'))}</small>`;
      return {
        // drawn again once a package comes (its button was off while it was bought), or a purchase did not go through
        key: `free-ready:${!!account?.balance.empty}:${accountLine ?? ''}:${nextFloorLabel() ?? ''}`,
        html: `<div class="aib-card asking aib-free-ready">
          <span class="aib-card-thumb shot">${thumb}</span>
          <span class="aib-card-text"><b>${esc(t('Your plan is ready'))}</b>${line}</span>
          <span class="aib-card-acts">
            ${nextFloorButton()}
            <button class="${nextFloorLabel() ? 'soft' : 'primary'}" data-act="open-free">${esc(t('Open in the editor'))}</button>
          </span></div>`,
      };
    }
    if (accountLine) {
      // A top-up asked for from the account's menu did not go through.
      return {
        key: `account:${accountLine}`,
        html: `<div class="aib-card bad">
          <span class="aib-card-ic">${icon('wallet', 20)}</span>
          <span class="aib-card-text"><b>${esc(accountLine)}</b></span></div>`,
      };
    }
    // A free reading checked: its plan is being put in the editor's form.
    if (s.free && !s.waiting && s.alive && !planRereading && stageState(s, STAGES[0]) === 'done') {
      return {
        key: 'free-making',
        html: `<div class="aib-card"><span class="aib-card-ic"><i class="spin"></i></span>
          <span class="aib-card-text"><b>${esc(t('Getting your plan ready…'))}</b><small>${esc(t('About a minute.'))}</small></span></div>`,
      };
    }
    // The plan check is open in the editor; should the page be shown meanwhile, it opens it again.
    if (s.waiting === 'plan' && checkPlan) {
      return {
        key: 'plan-check',
        html: `<div class="aib-card asking"><span class="aib-card-ic">${icon('eye', 20)}</span>
          <span class="aib-card-text"><b>${esc(t('Check the plan'))}</b></span>
          <button class="primary" data-act="plan-open">${esc(t('Show'))}</button></div>`,
      };
    }
    if (planRereading) {
      return {
        key: 'plan-again',
        html: `<div class="aib-card"><span class="aib-card-ic"><i class="spin"></i></span>
          <span class="aib-card-text"><b>${esc(t('Reading your plan again…'))}</b><small>${esc(t('With your pins. A few minutes, then we show it to you again.'))}</small></span></div>`,
      };
    }
    // The rooms check is open in the editor; should the page be shown meanwhile, it opens it again.
    if (s.waiting === 'rooms' && namesPlan) {
      return {
        key: 'rooms-check',
        html: `<div class="aib-card asking"><span class="aib-card-ic">${icon('house', 20)}</span>
          <span class="aib-card-text"><b>${esc(t('Check the rooms'))}</b></span>
          <button class="primary" data-act="rooms-open">${esc(t('Show'))}</button></div>`,
      };
    }
    if (s.waiting === 'final') {
      const thumb = s.has.shot
        ? `<img src="${base()}/shot?v=${Date.now()}" alt="">`
        : `<span class="aib-card-ic">${icon('house', 22)}</span>`;
      return {
        key: 'final',
        html: `<div class="aib-card asking">
          <span class="aib-card-thumb shot">${thumb}</span>
          <span class="aib-card-text"><b>${esc(t('Your home is ready'))}</b><small>${esc(t('Look at it in 3D and say what to change.'))}</small></span>
          <button class="primary" data-act="review">${esc(t('Look at my home'))}</button></div>`,
      };
    }
    if (s.finished) {
      return {
        key: 'finished',
        html: `<div class="aib-card asking">
          <span class="aib-card-ic">${icon('house', 22)}</span>
          <span class="aib-card-text"><b>${esc(t('Your home is ready'))}</b><small>${esc(t('It opens in the editor: everything stays changeable.'))}</small></span>
          <button class="primary" data-act="open">${esc(t('Open my home'))}</button></div>`,
      };
    }
    if (s.revising) {
      return {
        key: 'busy',
        html: `<div class="aib-card"><span class="aib-card-ic"><i class="spin"></i></span>
          <span class="aib-card-text"><b>${esc(t('Changing your home…'))}</b><small>${esc(t('We show it again when it is done.'))}</small></span></div>`,
      };
    }
    return {key: '', html: ''};
  }

  // The plan as read opens for the owner to check on the review's own screen (ai-review.ts, its plan kind): the plan full
  // screen over their drawing, the rooms the build left unlinked linked to the areas it guessed, a pin in hand to put where
  // it is wrong, and a panel to answer. In Home Assistant the plan open there is kept as a version first, once per build, as
  // for the finished home. While the check is open, the owner's taps and keys tell the build they are at work on it.
  async function startPlanCheck(): Promise<void> {
    if (!checkPlan || !buildId) return;
    const gen = pollGen;
    const {text, frame, guesses, zonesLost, missing, unsureWindows, shortStairs} = checkPlan;
    const firstReading = planSentBack === 0 && !(shown().planRounds ?? []).length;
    planCheckFor = text;
    if (planLoadedFor !== text) {
      const plan = planWithGuesses(fromService(checkPlan.plan), guesses);
      try {
        await takeHome(plan);
        if (gen !== pollGen) return;
        if (photoUnder !== buildId) {
          await putPlanPhoto(frame);
          photoUnder = buildId;
        }
      } catch (e) {
        if (gen !== pollGen) return;
        status = {...shown(), error: messageOf(e)};
        renderProgress();
        return;
      }
      if (gen !== pollGen) return;
      planLoadedFor = text;
      planNotes = loadPlanNotes(text);
    }
    closeSignIn();
    closePlanCheck();
    closeRoomsCheck();
    closeReview();
    screen = 'plan';
    root.innerHTML = '';
    cover(false);
    // A staircase read on a floor over another goes to the floor it rises from (stairsToFloorBelow): its "?" and the line
    // about it stay off this floor (walk2 on staging, 2026-12-12: the line shown upstairs with no "?" to find).
    const stairsHere = shortStairs.filter(id => ed.plan.furniture.some(item => item.id === id));
    const review = openReview(ed, {
      floors: floorsPick(),
      host: root,
      photo: shown().has?.photo ? `${base()}/photo` : null,
      notes: planNotes,
      onChange: notes => {
        planNotes = notes;
        savePlanNotes(text, notes);
        sayDraft('plan', notes);
      },
      onBack: showProgress,
      onSend: sendPlanCheck,
      ...pinPictures,
      pastRounds: shown().planRounds ?? [],
      plan: {
        again: planSentBack > 0,
        note: planCheckNote(
          guesses,
          zonesLost,
          missing,
          unsureWindows.length,
          stairsHere.length,
          // what the drawing lacked, asked once: a reading again has the owner's pins on it
          firstReading ? drawingGaps(checkPlan.plan, frame) : undefined,
        ),
        unsureWindows,
        shortStairs: stairsHere,
        ...(shown().free ? {free: {roundsLeft: shown().free?.roundsLeft ?? 0}} : {}),
        ...(shown().videoAfterPlan ? {videoAfter: true} : {}),
      },
      haAreas: inHa,
    });
    const looking = (): void => sayLooking('plan');
    addEventListener('pointerdown', looking, true);
    addEventListener('keydown', looking, true);
    planCheck = {
      close: () => {
        removeEventListener('pointerdown', looking, true);
        removeEventListener('keydown', looking, true);
        review.close();
      },
      showFloor: review.showFloor,
    };
  }

  // The plan photo under the plan, where the build read it: the editor keeps it smaller, placed by the build's frame.
  async function putPlanPhoto(frame: PlanFrame): Promise<void> {
    const res = await fetch(`${base()}/photo`, {cache: 'no-store'});
    if (!res.ok) return;
    const blob = await res.blob();
    const src = await fitPhoto(
      await new Promise<string>(done => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result as string);
        reader.readAsDataURL(blob);
      }),
    );
    await ed.underlay.set(src, {
      place: img => {
        const {a, b} = underlayPlace(frame, img.naturalWidth || img.width);
        ed.underlay.a = a;
        ed.underlay.b = b;
        // a floor of a home of several stands where it was lined up: its photo with it
        const {shift, turn} = placeNow();
        if (turn) ed.underlay.turn([0, 0], turn);
        ed.underlay.moveBy(shift[0], shift[1]);
      },
    });
    ed.underlay.opacity = 0.6;
    ed.underlay.visible = true;
    ed.underlay.save();
  }

  // The owner's answer at the plan check, the plan as it is in the editor going with it: right; or pins and words, to read
  // it again from that plan. Throws when it did not get through (the review says so and keeps the pins); a build that had
  // gone on without it takes the page back to the build.
  async function sendPlanCheck(notes: PinNotes): Promise<void> {
    clearTimeout(draftTimer);
    const count = changeCount(notes);
    const words = notes.text.trim();
    showBuiltFloor();
    const plan = toService(ed.plan);
    const body = count
      ? {at: 'plan', action: 'correct', ...(words ? {text: words} : {}), pins: pinsOut(notes.pins), plan}
      : {at: 'plan', action: 'confirm', plan};
    try {
      await post('/answer', body);
      answered = 'plan';
      answeredAt = Date.now();
      if (count) {
        planSentBack += 1;
        planRereading = true;
      }
    } catch (e) {
      if (!buildMovedOn(e)) throw e;
    }
    // A free reading said right: the plan in the editor is the plan (the service only finishes its picture), so no minute
    // on the progress page (the owner, 2026-12-12): on to the next floor still to check, else into the editor.
    if (!count && shown().free) return afterFreePlanChecked();
    closePlanCheck();
    checkPlan = null;
    planNotes = {pins: [], text: ''};
    clearPlanNotes();
    status = {...shown(), waiting: null};
    showProgress();
  }

  function closePlanCheck(): void {
    planCheck?.close();
    planCheck = null;
  }

  // A new build's plan check starts afresh: no corrections sent, nothing read again, no answer that did not get through.
  function forgetPlanCheck(): void {
    planSentBack = 0;
    planRereading = false;
    planCheckFor = '';
    planLoadedFor = '';
    planNotes = {pins: [], text: ''};
  }

  // Whether the rooms check links the rooms to room names in place of Home Assistant's areas, as the build chose (the service
  // links rooms to names when it has no areas): a plan with a room linked to a name; a plan linked to areas, not (opened
  // outside Home Assistant, it is only confirmed there: the web editor's areas are the demo's, which the build never took);
  // a plan linked to neither, by where the page is: outside Home Assistant, or in one with no areas. The editor's own "Link
  // rooms" step either way (the owner, 2026-11-30 and 2026-12-03: not a card of names).
  function linksToNames(plan: Plan): boolean {
    if (plan.rooms.some(room => isNameArea(room.area))) return true;
    if (plan.rooms.some(room => room.area)) return false;
    return !inHa || ed.ha.areas().length === 0;
  }

  // The rooms after the video: the plan opens on the review's screen with the editor's own "Link rooms" step on (ai-review.ts,
  // its rooms kind), the rooms linked as the build thinks, to Home Assistant's areas or, outside it, to room names
  // (ai-name-links.ts); the owner goes on with them as they are or as they linked them (the owner, 2026-11-30: we link them
  // as we think, and the owner is always asked whether they agree). While it is open, the owner's taps and keys tell the
  // build they are at work on it.
  async function startRoomsCheck(): Promise<void> {
    if (!namesPlan || !buildId) return;
    roomsCheckFor = buildId;
    const toNames = linksToNames(namesPlan);
    // Outside Home Assistant the rooms are linked to their names (by the page for a plan the service did not link them on).
    const shownPlan = toNames ? withNameLinks(namesPlan) : namesPlan;
    const plan: Plan = fromService(structuredClone(shownPlan));
    // As the check opened: the editor changes its own plan as the owner links the rooms.
    const linkedFirst: Plan = structuredClone(plan);
    try {
      await takeHome(plan);
    } catch (e) {
      status = {...shown(), error: messageOf(e)};
      renderProgress();
      return;
    }
    closeSignIn();
    closePlanCheck();
    closeRoomsCheck();
    closeReview();
    screen = 'rooms';
    root.innerHTML = '';
    cover(false);
    const review = openReview(ed, {
      floors: floorsPick(),
      host: root,
      photo: shown().has?.photo ? `${base()}/photo` : null,
      notes: {pins: [], text: ''},
      onChange: () => {},
      onBack: showProgress,
      onSend: sendRoomsCheck,
      ...pinPictures,
      pastRounds: [],
      rooms: {
        note: videoCoverageNote(plan, new Set(roomFrames(linkedFirst, linkedFirst).keys())),
        frames: now => roomFrames(linkedFirst, now),
      },
      // Home Assistant's areas, or the names; a plan linked to areas opened outside Home Assistant: neither, only confirmed.
      haAreas: inHa && !toNames,
      linkNames: toNames ? roomNameChoices(shownPlan) : null,
    });
    const looking = (): void => sayLooking('rooms');
    addEventListener('pointerdown', looking, true);
    addEventListener('keydown', looking, true);
    roomsCheck = {
      close: () => {
        removeEventListener('pointerdown', looking, true);
        removeEventListener('keydown', looking, true);
        review.close();
        // The names linked as areas belong to the check alone (the answer took the plan with them already).
        if (toNames && takeNameLinksOff(ed.plan)) ed.commit();
      },
    };
  }

  // The frame of each room on the rooms check, as the owner has linked them: the room's stretches of the video go with its
  // area (framesAfterLinks), so the frame is of what the room will be furnished from. Rooms the video has no frame for: none.
  function roomFrames(shownPlan: Plan, now: Plan): Map<string, string> {
    const framed = new Set((shown().rooms || []).filter(room => room.frame).map(room => room.id));
    const urls = new Map<string, string>();
    for (const [roomId, source] of framesAfterLinks(shownPlan, now)) {
      if (framed.has(source)) urls.set(roomId, `${base()}/frame/${encodeURIComponent(source)}`);
    }
    return urls;
  }

  // The owner's answer at the rooms check: the plan as linked in the editor goes with it, the build takes its links. Throws
  // when it did not get through (the review says so); a build that had gone on without it takes the page back to the build.
  async function sendRoomsCheck(): Promise<void> {
    showBuiltFloor();
    const plan = toService(ed.plan);
    try {
      await post('/answer', {at: 'rooms', action: 'confirm', plan});
      answered = 'rooms';
      answeredAt = Date.now();
    } catch (e) {
      if (!buildMovedOn(e)) throw e;
    }
    closeRoomsCheck();
    status = {...shown(), waiting: null};
    namesPlan = null;
    showProgress();
  }

  function closeRoomsCheck(): void {
    roomsCheck?.close();
    roomsCheck = null;
  }

  // The build is not shown to this browser: the way in — signing in, or with the account that started it.
  function lockedCard(): {key: string; html: string} {
    if (locked === 'other') {
      const who = account
        ? t('Signed in as {0}. Sign in with the account that started it.', account.email)
        : '';
      return {
        key: `locked:other:${who}`,
        html: `<div class="aib-card asking">
          <span class="aib-card-ic">${icon('user', 20)}</span>
          <span class="aib-card-text"><b>${esc(t('Not in this account'))}</b><small>${esc(who)}</small></span>
          <button class="primary" data-act="switch-account">${esc(t('Switch account'))}</button></div>`,
      };
    }
    return {
      key: 'locked:signed-out',
      html: `<div class="aib-card asking">
        <span class="aib-card-ic">${icon('user', 20)}</span>
        <span class="aib-card-text"><b>${esc(t('Sign in to see this build'))}</b><small>${esc(t('It is shown only to the account that started it.'))}</small></span>
        <button class="primary" data-act="sign-in">${esc(t('Sign in'))}</button></div>`,
    };
  }

  // The plan: its photo with a line going over it and what the call has found so far; once read, a short card of what it holds.
  function renderReading(): void {
    const status = shown();
    const box = find(root, '.aib-reading');
    const reading = !!status.has?.photo && !status.has?.plan && !status.error && !status.severalFloors;
    // The plan of several floors as uploaded: the owner sees what to crop. Its reading stopped at the floors: no rooms read.
    const floors = !!status.severalFloors && !!status.has?.photo;
    const read = !!planRead && !status.severalFloors && planRead.rooms > 0;
    // At the plan check the card above shows the plan over the photo: not twice.
    box.hidden =
      (!reading && !read && !floors) || (status.waiting === 'plan' && !!checkPlan) || planRereading;
    const mode = floors ? 'floors' : read ? 'read' : reading ? 'reading' : '';
    if (box.dataset.mode !== mode) {
      box.dataset.mode = mode;
      // 'read': the plan is read (planRead is there).
      box.innerHTML =
        mode === 'reading'
          ? `<div class="aib-scan"><img src="${base()}/photo" alt=""><i></i></div>
             <div class="aib-reading-line"><i class="spin"></i><span></span></div>
             <div class="aib-tags"></div>`
          : mode === 'read'
            ? `<div class="aib-card aib-plan-read">
                <span class="aib-card-thumb plan">${planRead!.svg}</span>
                <span class="aib-card-text"><b>${esc(t('The plan is read'))}</b><small></small></span>
                <span class="aib-done">${icon('check', 15)}</span></div>`
            : mode === 'floors'
              ? `<div class="aib-scan"><img src="${base()}/photo" alt=""></div>`
              : '';
    }
    if (mode === 'floors') box.classList.remove('aib-waiting');
    if (mode === 'reading') {
      // The photo is there from the upload; the plan is read once the video is cut into rooms (it learns the rooms from it).
      // A free reading has no video: the plan is read at once.
      const next = !stepRunning('plan') && !status.live?.plan && !status.free;
      box.classList.toggle('aib-waiting', next);
      setLine(
        find(box, '.aib-reading-line span'),
        next ? t(words('Your plan is next: first the video is cut into rooms')) : planLine(),
      );
      const call = status.live?.plan;
      const names = call?.rooms || [];
      const tags = find(box, '.aib-tags');
      let count = tags.querySelector<HTMLElement>('.aib-tag-count');
      const shown = tags.querySelectorAll('.aib-tag:not(.aib-tag-count)').length;
      for (const name of names.slice(shown))
        tags.insertBefore(el(`<span class="aib-tag">${icon('check', 12)}${esc(name)}</span>`), count);
      const openings = call?.openings || 0;
      if (openings && !count) {
        count = el(`<span class="aib-tag aib-tag-count"></span>`);
        tags.append(count);
      }
      if (count)
        count.textContent = t('{0, plural, one {# door or window} other {# doors and windows}}', openings);
    }
    if (mode === 'read') {
      // The plan is read (planRead is there).
      const counts = planRead!;
      find(box, 'small').textContent = [
        t('{0, plural, one {# room} other {# rooms}}', counts.rooms),
        t('{0, plural, one {# door or window} other {# doors and windows}}', counts.openings),
      ].join(' · ');
    }
  }

  // The furniture being matched with our models or made from parts, and the pieces done: while the furniture stage runs. Each
  // piece keeps its chip where it first came; only its state changes (chips coming and going and moving read as flicker).
  function renderMaking(): void {
    const status = shown();
    const box = find(root, '.aib-making');
    const live: BuildLive = status.live || {};
    const work: BuildPiece[] = live.work || [
      ...(live.making || []).map(piece => ({...piece, state: 'busy'})),
      ...(live.made || []).map(piece => ({...piece, state: 'done'})),
    ];
    const show = stageState(status, STAGES[2]) === 'running' && work.length > 0;
    box.hidden = !show;
    if (!show) return;
    find(box, 'h3 span').textContent = live.madeCount ? t('{0} ready', live.madeCount) : '';
    const chips = find(box, '.aib-chips');
    for (const piece of work) {
      const key = `${piece.room}/${piece.id}`;
      let chip = chips.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
      if (!chip) {
        chip = el(
          `<span class="aib-chip" data-key="${esc(key)}"><i class="aib-chip-state"></i><b></b><small></small></span>`,
        );
        chips.append(chip);
      }
      const state = piece.state === 'busy' ? 'busy' : 'done';
      if (chip.dataset.state !== state) {
        chip.dataset.state = state;
        find(chip, '.aib-chip-state').innerHTML =
          state === 'busy' ? '<i class="spin"></i>' : icon('check', 12);
      }
      const name = pieceName(piece);
      const where = nameOf(roomById(piece.room));
      if (find(chip, 'b').textContent !== name) find(chip, 'b').textContent = name;
      if (find(chip, 'small').textContent !== where) find(chip, 'small').textContent = where;
    }
  }

  // Under a room of the video: the furniture found as its call writes, then how many pieces; the pieces made there now.
  function roomLine(room: VideoRoom, looking: boolean): string {
    const status = shown();
    const live: BuildLive = status.live || {};
    const call = live.rooms?.[room.id];
    // A garden or a terrace: its call waits for the plan, and is left out when the plan does not show it.
    if (room.left) return t('Not on the plan: not built');
    if (room.waits) return t('Waits for the plan');
    if (!room.done) {
      if (call?.pieces?.length)
        return `${call.pieces.length} · ${call.pieces.map(pieceName).reverse().join(', ')}`;
      if (!looking) return '';
      // Its call not started yet: the room is being rebuilt in 3D first.
      if (!call && stepRunning('recon')) return t('Measuring in 3D…');
      // Each room whose call works now a step apart in the turn: the cards do not change in step.
      const working = Object.entries(live.rooms || {})
        .filter(([, other]) => other.phase !== 'done')
        .map(([id]) => id);
      return t(inTurn(ROOM_PHRASES, Math.max(0, working.indexOf(room.id))));
    }
    const making = (live.making || []).filter(work => work.room === room.id);
    if (making.length && stageState(status, STAGES[2]) === 'running')
      return t('Making: {0}', making.map(pieceName).join(', '));
    return t('{0, plural, one {# piece} other {# pieces}}', room.pieces || call?.pieces?.length || 0);
  }

  function renderRooms(): void {
    const status = shown();
    const box = find(root, '.aib-rooms');
    const rooms = status.rooms || [];
    const looking = stepRunning('rooms');
    const furnishing = stageState(status, STAGES[2]) === 'running';
    for (const room of rooms) {
      let figure = box.querySelector<HTMLElement>(`[data-id="${CSS.escape(room.id)}"]`);
      if (!figure) {
        figure = el(`<figure class="aib-room" data-id="${esc(room.id)}">
          <span class="aib-frame"><img alt="" hidden></span>
          <figcaption><span class="aib-room-name"></span><i class="aib-room-state"></i></figcaption>
          <small class="aib-room-line"></small></figure>`);
        box.append(figure);
      }
      const img = find<HTMLImageElement>(figure, 'img');
      if (room.frame && !img.getAttribute('src')) {
        img.onload = () => {
          img.hidden = false;
        };
        img.src = `${base()}/frame/${encodeURIComponent(room.id)}`;
      }
      find(figure, '.aib-room-name').textContent = nameOf(room);
      const busyHere = furnishing && (status.live?.making || []).some(work => work.room === room.id);
      const state = busyHere
        ? 'running'
        : room.done
          ? 'done'
          : room.left
            ? 'left'
            : looking && !room.waits
              ? 'running'
              : 'todo';
      if (figure.dataset.state !== state) {
        figure.dataset.state = state;
        find(figure, '.aib-room-state').innerHTML =
          state === 'done' ? icon('check', 13) : state === 'running' ? '<i class="spin"></i>' : '';
      }
      const line = find(figure, '.aib-room-line');
      const text = roomLine(room, looking);
      if (line.textContent !== text) line.textContent = text;
    }
    find(root, '.aib-found').hidden = !rooms.length;
    renderWatching(rooms.length ? 0 : status.videoFrames || 0, !!status.error);
  }

  // The video's frames while its rooms are looked for: the half minute to two minutes before the rooms come, the page had
  // nothing to show under the plan (the owner, 2026-11-26). Gone once the rooms are found, or when the build stopped.
  function renderWatching(frames: number, stopped: boolean): void {
    const block = find(root, '.aib-watching');
    block.hidden = frames === 0 || stopped;
    const grid = find(block, '.aib-watch-frames');
    for (let index = 0; index < frames; index++) {
      if (grid.querySelector(`[data-frame="${index}"]`)) continue;
      const figure = el(
        `<figure class="aib-room" data-frame="${index}"><span class="aib-frame"><img alt="" hidden></span></figure>`,
      );
      const img = find<HTMLImageElement>(figure, 'img');
      img.onload = () => {
        img.hidden = false;
      };
      img.src = `${base()}/video-frame/${index}`;
      grid.append(figure);
    }
  }

  // The progress page's title: what the build is at, in a few words.
  function progressTitle(s: BuildStatus | null): string {
    if (locked) return t('AI build');
    if (!s) return t('Building your home');
    if (s.severalFloors) return t('Your plan has several floors');
    if (s.error) return t('The build stopped');
    if (s.queued) return t('In the queue');
    if (s.paused === 'balance') return t('Waiting for a top-up');
    if (s.paused === 'payments') return t('Waiting for payments');
    if (s.paused === 'service') return t('Paused on our side');
    if (s.free?.state === 'ready') return t('Your plan is ready');
    if (s.waiting === 'rooms') return t('Check the room names');
    if (s.waiting === 'plan') return t('Check the plan');
    if (s.free) return t('Reading your plan');
    if (s.waiting || s.finished) return t('Your home is ready');
    if (s.revising) return t('Changing your home…');
    return t('Building your home');
  }

  function renderProgress(): void {
    if (screen !== 'progress') return;
    // a floor picked on a check whose build did not open a check of its own: its progress page now
    if (!root.querySelector('.aib-progress')) return showProgress();
    const s = status;
    // Not shown to this browser: only the way in, without the stages and the link that would say nothing.
    find(root, '.aib-screen').classList.toggle('aib-locked', !!locked);
    // Stopped on a plan of several floors: the plan photo and what to do; the rooms of the video and "the build goes on" are not.
    find(root, '.aib-screen').classList.toggle('aib-floors', !!s?.severalFloors && !locked);
    // Stopped: "the build goes on" would not be true.
    find(root, '.aib-screen').classList.toggle('aib-stopped', !!s?.error && !locked);
    // A free reading of the plan: its one stage, not the video's and the furniture's.
    find(root, '.aib-screen').classList.toggle('aib-free', !!s?.free && !locked);
    find(root, '.aib-screen').classList.toggle('aib-free-ready', s?.free?.state === 'ready' && !locked);
    const morePrice = root.querySelector<HTMLElement>('.aib-step-more .aib-price');
    if (morePrice) {
      const hasPackage = !!account && !account.balance.empty;
      const price = packagePriceHtml(offer);
      morePrice.classList.toggle('aib-price-in', hasPackage);
      if (hasPackage) morePrice.textContent = t('In your package');
      else if (price) morePrice.innerHTML = price;
      else morePrice.textContent = offer ? t('With a package') : '';
      morePrice.hidden = !morePrice.textContent;
    }
    // A floor's build goes on with a video of that floor alone (D-145): said where the video is offered.
    const moreNote = root.querySelector<HTMLElement>('.aib-step-more small');
    if (moreNote) {
      const forFloor = !!builtFloor() || !!s?.floorOf;
      const note = forFloor
        ? t('A video of this floor alone: this build goes on to its furniture')
        : t('Add one video: this build goes on to your furniture');
      if (moreNote.textContent !== note) moreNote.textContent = note;
    }
    find(root, '.aib-title').textContent = progressTitle(s);
    renderFloorBar();
    // A free reading's time and share are its plan stage's, not a whole build's.
    const planStage = STAGES[0];
    const freeLeft = s?.free
      ? s.steps
          .filter(step => planStage.steps.includes(step.name))
          .reduce((sum, step) => sum + (step.left || 0), 0)
      : null;
    const eta = s?.free ? (s.waiting || s.free.state === 'ready' ? null : freeLeft) : s?.eta;
    find(root, '.aib-eta').textContent =
      s && !locked && !s.severalFloors && !s.free && !s.error ? etaText(eta ?? null) : '';
    const overall = find(root, '.aib-overall');
    overall.hidden = !s || !!s.error || !!s.severalFloors || !!locked;
    barOf(overall).style.width = percent(
      s?.free ? (s.free.state === 'ready' ? 1 : stageShare(s, planStage)) : s?.share || 0,
    );
    if (!s) return;
    // The stages' names and the rooms' heading, in a build from photos.
    for (const stage of STAGES) {
      const label = root.querySelector(`.aib-step[data-stage=${stage.key}] .aib-step-head b`);
      if (label) label.textContent = t(words(stage.label));
    }
    find(root, '.aib-found h3').textContent = t(words('Rooms from your video'));
    find(root, '.aib-watching h3').textContent = t(words('Watching your video'));
    renderSteps();
    const cta = ctaCard();
    const box = find(root, '.aib-cta');
    if (box.dataset.key !== cta.key) {
      box.dataset.key = cta.key;
      box.innerHTML = cta.html;
    }
    renderMaking();
    renderReading();
    renderRooms();
  }

  async function onCta(e: MouseEvent): Promise<void> {
    const button = targetOf(e).closest<HTMLElement | SVGElement>('[data-act]');
    const act = button?.dataset.act;
    if (act === 'plan-open') return startPlanCheck();
    if (act === 'rooms-open') return startRoomsCheck();
    if (act === 'review') startReview();
    else if (act === 'open-free') openFreePlan();
    else if (act === 'add-video') {
      // With nothing on the account the package first: bought, the checkout comes back to this build's page.
      if (offer && account?.balance.empty) {
        await buy(targetOf(e).closest('[data-act]') as HTMLButtonElement);
        // Bought here and now (a test top-up): on to the video at once. The checkout leaves the page and comes back to it.
        if (buildId && screen === 'progress' && account && !account.balance.empty) showUpload(buildId);
      } else if (offer && !account) askSignIn('see');
      else if (buildId) showUpload(buildId);
    } else if (act === 'open') afterReview ? close() : openHome();
    else if (act === 'new-build') newBuild();
    else if (act === 'next-floor') goToFloor(1);
    else if (act === 'top-up') {
      // The top-up button: act came from it. Bought at the checkout, it comes back to this build, which goes on by itself
      // once the payment is counted.
      buy(targetOf(e).closest('[data-act]') as HTMLButtonElement);
    } else if (act === 'sign-in') askSignIn('see');
    else if (act === 'switch-account') {
      await signOutHere();
      askSignIn('see');
    } else if (act === 'resume') {
      try {
        status = statusIn((await post('/resume')) as BuildStatus);
        renderProgress();
      } catch (err) {
        status = {...shown(), error: messageOf(err)};
        renderProgress();
      }
    }
  }

  // A build stopped on a plan of several floors: the upload again, for a plan of one floor; this build is no longer followed.
  // ---------- a sheet of several floors: a build for each floor ----------

  // The sheet's floors are being built: the home gets a floor for each, each bound to its build, and the page follows the
  // lowest floor's build (its plan check opens by itself, as any build's).
  function goToFloors(builds: SheetFloorBuild[]): void {
    const home = withSheetFloors(ed.plan, builds, sheetFloorNaming(ed));
    if (home !== ed.plan) ed.changeStoreys(home);
    switchBuild(builds[0].id);
  }

  // The page follows another build: the floor next to this one on the same sheet. Smooth (a floor picked on a check or the
  // review): the screen stays, marked as loading by the review, until the floor's own check or review opens.
  function switchBuild(id: string, smooth = false): void {
    clearTimeout(timer);
    pollGen += 1;
    follow(id);
    buildId = id;
    // a reload opens this floor's build, not the sheet's again
    setAddress({build: id});
    status = null;
    // the answer given was the other build's: this one's own checks open as asked
    answered = null;
    planRead = null;
    checkPlan = null;
    namesPlan = null;
    roomsCheckFor = '';
    shownFinal = false;
    forgetPlanCheck();
    switching = smooth && (screen === 'plan' || screen === 'rooms' || screen === 'review');
    if (!switching) showProgress();
    void poll();
  }

  // The floor `step` floors up (1) or down (-1) on this build's sheet.
  function goToFloor(step: number): void {
    const floorOf = status?.floorOf;
    if (!floorOf) return;
    const index = floorOf.index + step;
    if (index < 0 || index >= floorOf.labels.length) return;
    switchBuild(floorBuildId(floorOf.parent, index));
  }

  // The floor above this one on the sheet, for "Next: <floor>"; null on the top floor or a build of one floor.
  function nextFloorLabel(): string | null {
    const floorOf = status?.floorOf;
    if (!floorOf) return null;
    const label = floorOf.labels[floorOf.index + 1];
    return label ? sheetLabel(label) : null;
  }

  function nextFloorButton(): string {
    const label = nextFloorLabel();
    if (!label) return '';
    return `<button class="primary" data-act="next-floor">${esc(t('Next: {0}', label))}${icon('right', 15)}</button>`;
  }

  // The floor switch of a check or the review (the same as the page's head): this build's sheet's floors, a tap to another.
  function floorsPick(): FloorsPick | null {
    const floorOf = status?.floorOf;
    if (!floorOf) return null;
    // the floor picked by its place on the sheet, whatever the page shows now
    return {
      labels: floorOf.labels.map(sheetLabel),
      index: floorOf.index,
      onPick: index => switchBuild(floorBuildId(floorOf.parent, index), true),
    };
  }

  // The floors of this build's sheet in the head, this one marked: a tap follows that floor's build.
  function renderFloorBar(): void {
    const bar = root.querySelector<HTMLElement>('.aib-floor-bar');
    if (!bar) return;
    const floorOf = status?.floorOf;
    bar.hidden = !floorOf;
    if (!floorOf) return;
    void markWaitingFloors(bar, floorOf);
    const key = `${floorOf.parent}:${floorOf.index}`;
    if (bar.dataset.key === key) return;
    bar.dataset.key = key;
    bar.innerHTML = floorOf.labels
      .map(
        (label, index) =>
          `<button class="${index === floorOf.index ? 'on' : ''}" data-floor="${index}">${esc(sheetLabel(label))}</button>`,
      )
      .join('');
  }

  // Another floor of the sheet whose build waits for the owner (its plan check, its rooms check, a question) is marked in
  // the floor bar: following one floor, the owner did not know the other stood still for them (Clarkston on staging,
  // 2026-12-12). The other floors are asked at most every FLOOR_WAITS_EVERY_MS.
  const FLOOR_WAITS_EVERY_MS = 8000;
  let floorWaitsAskedAt = 0;
  async function markWaitingFloors(bar: HTMLElement, floorOf: FloorOf): Promise<void> {
    const now = Date.now();
    if (now - floorWaitsAskedAt < FLOOR_WAITS_EVERY_MS) return;
    floorWaitsAskedAt = now;
    const waiting = new Set<number>();
    for (let index = 0; index < floorOf.labels.length; index++) {
      if (index === floorOf.index) continue;
      const other = await buildStatusOf(floorBuildId(floorOf.parent, index));
      if (other?.waiting) waiting.add(index);
    }
    for (const button of bar.querySelectorAll<HTMLButtonElement>('button[data-floor]')) {
      const index = Number(button.dataset.floor);
      const waits = waiting.has(index);
      button.classList.toggle('waits', waits);
      button.title = waits ? t('{0} waits for your answer.', sheetLabel(floorOf.labels[index])) : '';
    }
  }

  function newBuild(): void {
    clearTimeout(timer);
    follow(null);
    buildId = null;
    status = null;
    planRead = null;
    forgetPlanCheck();
    showUpload();
  }

  // ---------- the review ----------

  // The build whose home replaced the plan in Home Assistant: its later rounds only update it.
  let takenFor: string | null = null;
  async function loadIntoEditor(): Promise<void> {
    // the format this editor reads: a service that writes a newer one can answer in this one, or say to update (D-121)
    const res = await fetch(`${base()}/home?format=${PLAN_VERSION}`, {cache: 'no-store'});
    if (!res.ok) throw new Error(res.statusText);
    const plan = await withOwnersMoves(fromService(readPlan(await res.text())));
    cover(false);
    // In Home Assistant the plan open is replaced only now, once per build: kept as a version and as "Restore previous plan"
    await takeHome(plan);
    // The home remembers the build and the version it was taken at: a fix of one of its pins is offered to it later (D-129).
    if (buildId) markSource(ed, buildId, status?.rounds?.at(-1)?.round ?? 0);
    quietSetup();
  }

  // The furniture the owner moved by hand in the review (its move tool) stays when the next round's home comes: the round's
  // things are taken where the owner left them as they came, theirs are kept (takeFurnitureRound, as for pins after the
  // review). A home the owner did not touch, or another build's, is the service's as it comes.
  async function withOwnersMoves(fresh: Plan): Promise<Plan> {
    const source = ed.plan.source;
    // A floor's source names its build from the start (bindFloor): the home was taken only once it has its prints.
    if (!buildId || source?.build !== buildId || !source.prints) return fresh;
    let before: Plan;
    try {
      before = await homeAfter(source.round);
    } catch {
      return fresh;
    }
    if (!furnitureEdits(ed.plan, before)) return fresh;
    const furniture = takeFurnitureRound(ed.plan, before, fresh).plan.furniture;
    const kept = {...fresh, furniture};
    syncFurnStrips(kept);
    return kept;
  }

  // The things the owner moved by hand in this review (ai-review.ts move tool), by id: sent to the service with each move.
  const handMoved = new Map<string, HandMovedThing>();

  async function startReview(): Promise<void> {
    // On a home already taken, the home stays the one in the editor.
    if (!afterReview)
      try {
        await loadIntoEditor();
      } catch (e) {
        status = {...shown(), error: messageOf(e)};
        renderProgress();
        return;
      }
    else cover(false);
    closePlanCheck();
    closeRoomsCheck();
    screen = 'review';
    closeSignIn();
    root.innerHTML = '';
    headBar = null;
    const reviewNotes = notesWithRetries();
    if (!afterReview) await addVideoQuestions(reviewNotes);
    reviewSize = null;
    reviewEstimate = null;
    noteRound(reviewNotes);
    review = openReview(ed, {
      floors: floorsPick(),
      host: root,
      photo: shown().has?.photo ? `${base()}/photo` : null,
      notes: reviewNotes,
      onChange: notes => {
        saveNotes(notes);
        noteRound(notes);
        sayDraft('final', notes);
      },
      onBack: afterReview ? close : showProgress,
      onSend: answer,
      ...pinPictures,
      lastRound: status?.lastRound || null,
      pastRounds: status?.rounds || [],
      unplaced: status?.unplaced || [],
      account: renderReviewAccount,
      // Only a pin that came back has the button (ai-review.ts report).
      onReport: (pin, comment) =>
        post('/feedback', {
          round: (pin.retry as PinRetry).round,
          n: (pin.retry as PinRetry).n,
          ...(comment ? {comment} : {}),
        }),
      reports: status?.reports || [],
      // The build's questions on the home (addVideoQuestions): a line says what they are.
      note: reviewNotes.pins.some(isVideoQuestion)
        ? t('Pins mark where the video looks different: answer on a pin, or delete it if all is right.')
        : null,
      // Moved by hand: kept by the service too, all of this review's at once (one that did not get through goes with the next).
      onHandMove: thing => {
        handMoved.set(thing.id, placedSpot(thing, backPlace(placeNow())));
        post('/hand-moves', {things: [...handMoved.values()]}).catch(() => {});
      },
    });
    // A new version of the home offered by the service: asked first, over the review (showOffer).
    if (!afterReview && status?.offer === 'open') showOffer();
    const fix = afterReview ? layoutChoiceFrom(status?.layoutFix) : null;
    if (fix && ed.plan.source?.build === buildId) {
      const current = review;
      layoutClose = showLayout(
        ed,
        base(),
        fix,
        () => !closed && review === current,
        state => {
          if (status?.layoutFix?.id === fix.id) status.layoutFix.state = state;
        },
      );
    }
  }

  // ---------- a new version of the home offered in the review ----------

  // The service offers a new version of the home (its offer.ts): the owner sees it drawn and takes it, or keeps the home they
  // have. Taken, it is put in as the home at once (in Home Assistant the home before is kept as a version), and the service
  // gives it to the build with the owner's answer at the end; the review goes on over it as over any home.
  let offerBox: HTMLElement | null = null;
  async function showOffer(): Promise<void> {
    if (offerBox) return;
    let offered: Plan;
    try {
      const res = await fetch(`${base()}/offer?format=${PLAN_VERSION}`, {cache: 'no-store'});
      if (!res.ok) return;
      offered = fromService(readPlan(await res.text()));
    } catch {
      return;
    }
    const picture = `${base()}/offer-picture`;
    const box = el(`<div class="fix-choice offer-choice glass" role="dialog" aria-modal="true">
      <header><b>${esc(t('New version of your home available'))}</b><small>${esc(
        t(
          "We've released a new version of our AI build that fixes many issues found in earlier builds. Your home was automatically rebuilt with it. Review the new version and take it if you prefer it.",
        ),
      )}</small></header>
      <figure class="offer-picture"><img alt="" src="${esc(picture)}"></figure>
      <canvas class="offer-plan"></canvas>
      <footer><button class="soft" data-act="keep">${esc(t('Keep the current one'))}</button><button class="primary" data-act="take">${esc(t('Take this version'))}</button></footer>
    </div>`);
    offerBox = box;
    // no picture given: the plan drawn is all there is to look at
    find<HTMLImageElement>(box, '.offer-picture img').addEventListener('error', () =>
      find(box, '.offer-picture').remove(),
    );
    let held: HeldFocus | null = null;
    const close = (): void => {
      held?.release();
      box.remove();
      offerBox = null;
    };
    const keep = (): void => {
      close();
      post('/offer', {take: false}).catch(() => {});
    };
    box.addEventListener('click', event => {
      const act = (event.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'keep') keep();
      if (act === 'take') {
        close();
        void takeOffer(offered);
      }
    });
    document.body.append(box);
    requestAnimationFrame(() =>
      drawPlanPicture(find<HTMLCanvasElement>(box, '.offer-plan'), offered, {names: true}),
    );
    held = holdFocus(box, {first: find<HTMLButtonElement>(box, '[data-act=take]'), onEscape: keep});
  }

  // The offered home put in as the home: told to the service first, so the review opened again shows it too; not told (the
  // network), the offer is asked again.
  async function takeOffer(offered: Plan): Promise<void> {
    try {
      await post('/offer', {take: true});
    } catch {
      void showOffer();
      return;
    }
    if (builtFloor()) await takeHome(offered);
    else if (inHa && flows) await flows.takePlan(withHomeChoices(offered), 'aiHome');
    else ed.setPlan(withHomeChoices(offered), {fit: false});
    if (buildId) markSource(ed, buildId, status?.rounds?.at(-1)?.round ?? 0);
    status = {...shown(), offer: 'taken'};
  }

  let layoutClose: (() => void) | undefined;
  function closeReview(): void {
    layoutClose?.();
    layoutClose = undefined;
    review?.close();
    review = null;
    reviewSlot = null;
    clearTimeout(reviewEstimateTimer);
  }

  // The owner's answer: changes go to the build and the progress shows them being made; "all right" opens the home.
  async function answer(notes: PinNotes): Promise<void> {
    clearTimeout(draftTimer);
    const count = changeCount(notes);
    const text = notes.text.trim();
    // On a home already taken the build is finished: "All right" has nothing to tell it, and closes the review.
    if (afterReview && !count) {
      clearNotes();
      return close();
    }
    const body = count
      ? {at: 'final', action: 'correct', ...(text ? {text} : {}), pins: pinsOut(notes.pins)}
      : {at: 'final', action: 'confirm'};
    if (afterReview) afterFrom = lastRoundOf(shown());
    await post('/answer', afterReview ? {...body, after: true} : body);
    clearNotes();
    answered = 'final';
    status = {...shown(), waiting: null};
    if (!count) return finish();
    showProgress();
    poll();
  }

  async function openHome(): Promise<void> {
    try {
      await loadIntoEditor();
    } catch (e) {
      status = {...shown(), error: messageOf(e)};
      renderProgress();
      return;
    }
    finish();
  }

  // A free reading's plan into the editor: the outline, the rooms, the doors and the windows are done; the furniture and the
  // rest are the owner's, in the setup's own steps (in Home Assistant) or by hand. The build stays on the account: a video
  // added to it later builds the furniture on this plan.
  async function openFreePlan(): Promise<void> {
    try {
      await loadIntoEditor();
    } catch (e) {
      status = {...shown(), error: messageOf(e)};
      renderProgress();
      return;
    }
    freePlanInEditor();
  }

  // A free reading's plan check answered "all correct": the sheet's next floor whose plan still waits for its check opens in
  // this check's place; with none, the plan as checked is the home in the editor. The service finishes the build meanwhile.
  async function afterFreePlanChecked(): Promise<void> {
    const floorOf = status?.floorOf;
    if (floorOf) {
      for (let index = 0; index < floorOf.labels.length; index++) {
        if (index === floorOf.index) continue;
        const id = floorBuildId(floorOf.parent, index);
        if (!(await waitsForPlanCheck(id))) continue;
        planCheck?.showFloor(index);
        switchBuild(id, true);
        return;
      }
    }
    if (buildId) markSource(ed, buildId, 0);
    closePlanCheck();
    // A sheet that came with a video of the whole house: each floor's own video now, the lowest floor's first.
    const askingForVideo = floorOf && status?.videoAfterPlan ? await floorAskingForVideo(floorOf) : null;
    if (askingForVideo) {
      askVideoOf(askingForVideo);
      return;
    }
    freePlanInEditor();
  }

  // Another build's status (a floor of the same sheet); null when it cannot be had.
  async function buildStatusOf(id: string): Promise<BuildStatus | null> {
    try {
      const res = await fetch(`${api}/api/builds/${encodeURIComponent(id)}`, {cache: 'no-store'});
      if (!res.ok) return null;
      return (await res.json()) as BuildStatus;
    } catch {
      return null;
    }
  }

  // Whether another build (a floor of the same sheet) waits for its plan to be checked; unknown counts as no.
  async function waitsForPlanCheck(id: string): Promise<boolean> {
    const other = await buildStatusOf(id);
    return other?.waiting === 'plan';
  }

  // The lowest floor of the sheet still asking for its own video (a sheet that came with a video of the whole house: a
  // floor asks until its video is added); null with none, unknown counting as none.
  async function floorAskingForVideo(floorOf: FloorOf): Promise<string | null> {
    for (let index = 0; index < floorOf.labels.length; index++) {
      const id = floorBuildId(floorOf.parent, index);
      const other = await buildStatusOf(id);
      if (other?.videoAfterPlan && other.free) return id;
    }
    return null;
  }

  // On to a floor's own video: its page, and its upload as soon as its plan is ready (poll).
  function askVideoOf(id: string): void {
    videoNext = id;
    if (id === buildId) {
      // a poll on its way stops: this one takes over
      pollGen += 1;
      showProgress();
      void poll();
    } else switchBuild(id);
  }

  // A free reading's plan is the home in the editor: the AI page closes, the setup's plan steps count as done.
  function freePlanInEditor(): void {
    close();
    follow(null);
    setAddress(null);
    quietSetup();
    for (const step of ['rect', 'split', 'open'] as const) recordStep(ed.plan, step, 'confirmed');
    ed.amend();
    ed.setMain('plan');
    ed.view.home();
    if (inHa) {
      ed.path.resume();
      return;
    }
    ed.banner(
      t('Your plan is in the editor. Add furniture from the catalog, or a video for the AI to put in yours.'),
      [[t('Got it'), () => ed.banner(), true]],
    );
  }

  // ---------- the end ----------

  function close(): void {
    closed = true;
    clearTimeout(timer);
    clearTimeout(packageTimer);
    closePlanCheck();
    closeRoomsCheck();
    closeReview();
    closeSignIn();
    root.remove();
    cover(false);
    ed.setBare(null);
    if (afterReview) {
      document.body.classList.remove('aib-after');
      if (afterTaken) ed.banner(afterTaken, [[t('Got it'), () => ed.banner(), true]]);
      return;
    }
    // Left on a floor still empty (its Back, the browser's Back, a stopped build): how to start it is asked again (walk
    // 12.12: back from "Build with AI" the floor was empty with no hint)
    ed.floors?.askIfEmpty();
  }

  // ---------- pins on a home already taken ----------

  /** The last round of pins the build has done (0: none). */
  function lastRoundOf(s: BuildStatus): number {
    return s.rounds?.at(-1)?.round ?? s.lastRound?.round ?? 0;
  }

  /** The round sent from the editor is done: the build finished again, with a round after the one it was sent after. */
  function afterRoundDone(s: BuildStatus): boolean {
    return !!s.finished && !s.revising && lastRoundOf(s) > afterFrom;
  }

  /** The build's home after a round, as the editor reads a home. */
  async function homeAfter(round: number): Promise<Plan> {
    const res = await fetch(`${base()}/home?round=${round}&format=${PLAN_VERSION}`, {cache: 'no-store'});
    if (!res.ok) throw new Error(res.statusText);
    return fromService(migrate(readPlan(await res.text())));
  }

  /**
   * The round's furniture and rooms' finishes into the home in the editor, as one step of its history: only the things the
   * round moved, added or removed and the rooms whose floor or walls it changed, and of those only the ones the user left as
   * they were (takeFurnitureRound, takeFinishesRound). The rest of the home is untouched. A room's finish counts as a thing.
   */
  async function takeAfterRound(): Promise<void> {
    const round = lastRoundOf(shown());
    // A linked layout and its furniture are presented together in startReview.
    if (status?.layoutFix?.round === round) {
      afterFrom = round;
      afterTaken = null;
      return;
    }
    let taken: FurnitureRoundTaken<Plan>;
    try {
      const [before, fixed] = await Promise.all([homeAfter(afterFrom), homeAfter(round)]);
      const furniture = takeFurnitureRound(ed.plan, before, fixed);
      const finishes = takeFinishesRound(furniture.plan, before, fixed);
      taken = {
        ...furniture,
        plan: finishes.plan,
        changed: furniture.changed + finishes.changed,
        kept: furniture.kept + finishes.kept,
      };
    } catch {
      afterTaken = t('Could not load the changes: check the connection and try again');
      afterFrom = round;
      return;
    }
    afterFrom = round;
    const things = taken.changed + taken.added + taken.removed;
    if (things) {
      const next = taken.plan;
      syncFurnStrips(next);
      ed.applyPlan(next);
    }
    if (buildId) markSource(ed, buildId, round);
    afterTaken = afterTakenLine(things, taken.kept);
  }

  // The setup's steps the build did are done (the owner: after "Link rooms", Next went to "Furniture", which the AI had
  // placed everywhere): the outline, the rooms, windows and doors, the furniture; linking the rooms too when the build linked
  // every one (D-136), and the lights when it placed every one of the owner's (D-137). "Run setup" and the step after "Link
  // rooms" go to the first one left; the Lights step asks only about the lights not placed.
  // In Home Assistant the rest of the owner's home goes in by itself too (D-138), now that the rooms are linked: each device
  // onto the air conditioner or the curtains the video showed in its area's room (none is hung where the video showed none:
  // the Devices step offers those), each switch onto the one item of its kind in its room (a towel rail's onto the towel
  // rail), and the readings an HA area card shows — temperature, humidity, CO₂ — on the walls of
  // each linked room, as the Sensors step would put them.
  function placeOwnersThings(): void {
    autoPlace(ed.plan, haDevices(ed), entity => ed.ha.entity(entity), {seenOnly: true});
    autoBindSwitches(ed.plan, deviceSwitches(ed.plan, ed.ha.switches?.() ?? [])); // D-147: onto the one item of its kind
    if (!ed.plan.sensors.length)
      for (const reading of recommend(ed.plan, ed.sensorCtx()))
        ed.plan.sensors.push({
          id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
          ...reading,
        });
  }

  function markBuiltSteps(): void {
    for (const step of ['rect', 'split', 'open', 'furniture'] as const)
      recordStep(ed.plan, step, 'confirmed');
    const rooms = ed.plan.rooms.filter(room => !room.solid);
    if (inHa && rooms.length && rooms.every(room => room.area)) recordStep(ed.plan, 'names', 'confirmed');
    const lights = lightsToPlace(ed);
    if (inHa && lights.length && lights.every(light => light.placed))
      recordStep(ed.plan, 'lights', 'confirmed');
    // Devices and readings: done once the build placed some. An HA device the video did not show is most likely not in these
    // rooms (curtains of another flat, a test entity); asking “Home Assistant has 8 curtains. Show them in the model?” after
    // the build had put the ones it saw read as if nothing had been placed. The Devices and Sensors tabs still add the rest.
    if (inHa && ed.plan.devices.length) recordStep(ed.plan, 'devices', 'confirmed');
    if (inHa && ed.plan.sensors.length) recordStep(ed.plan, 'sensors', 'confirmed');
    ed.amend();
  }

  // The home is the owner's now: the editor as usual, the 3D large.
  function finish(): void {
    close();
    if (buildId) markSeen(buildId);
    follow(null);
    setAddress(null);
    ed.setMain('3d');
    ed.view.home();
    quietSetup();
    if (inHa) placeOwnersThings();
    markBuiltSteps();
    // In Home Assistant the home is set up next, in the setup's own steps with their Next (the owner: a card under the 3D did
    // not say what its buttons do, and after a reload nothing said what to do next): the first step left opens on the plan —
    // the rooms not linked, each lit and asked about with HA's areas above it, then the lights not placed, the devices, the
    // sensors and the summary. The steps the build did are done already (markBuiltSteps, D-136–D-138), and the setup's place
    // is kept with the plan, so a reload comes back to it.
    if (inHa) {
      ed.setMain('plan');
      ed.path.resume();
      return;
    }
    ed.banner(t('Your home is ready. Change anything you like.'), [[t('Got it'), () => ed.banner(), true]]);
  }

  // Back to the page it was opened from, as the browser's Back; opened by its address, to the start screen. A build that goes on
  // shows there, and can be followed again by its link.
  function exit(): void {
    if (afterReview) return close();
    close();
    inAddress = false;
    // flows.ts adds it before the AI build can open.
    if (flows?.aiBack() ?? true) ed.showStart();
  }

  if (afterReview) {
    // Straight to the pins, over the home as it is; the address stays the editor's.
    document.body.classList.add('aib-after');
    getJson('')
      .then(s => {
        status = statusIn(s as BuildStatus);
        afterFrom = lastRoundOf(status);
        startReview();
      })
      .catch(e => {
        close();
        ed.banner(messageOf(e), [[t('Got it'), () => ed.banner(), true]]);
      });
  } else if (buildId) {
    setAddress({build: buildId});
    showProgress();
    poll();
  } else showUpload();
  // Back from a provider's sign-in that did not go through: the sign-in again, saying so, once the offer is known.
  if (signInNotice) accountReady.then(() => askSignIn(buildId ? 'see' : 'build', signInNotice));
  return {close};
}
