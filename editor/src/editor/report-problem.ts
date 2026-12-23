// "Report a problem" (the bug beside "Saved"): one short line, the user's words, a screenshot of the editor taken as the dialog
// opens (they may remove it or add pictures of their own: a button, a paste or a drop), an email to answer them at if they
// give one (signed in or not: most who report are not), their plan when they leave it ticked, and Send. A few facts go with
// it so the developer can find the problem: the editor's build, language, mode, setup step, how many rooms and floors, the
// browser, the screen and the page's last errors; the dialog says so, and the README. The floor's name and the AI build the
// home came from go only with the plan, which has them. It goes to the AI build's service (POST <api>/api/problems, the ai-build
// repository's tools/problems.ts), signed in or not, so the item shows only where that service answers: our site and Home
// Assistant's panel with the integration's AI build.
import {getLang, t} from '../i18n/i18n.ts';
import {allRooms, hasStoreys, shownStorey, storeysOf} from '../core/storeys.ts';
import {buildOf} from '../frontend-build.ts';
import {el, esc, find} from './ui.ts';
import {icon} from './icons.ts';
import {holdFocus} from './keyboard.ts';
import {keepSentReport, showProblemAnswers} from './report-answers.ts';
import type {Editor} from './editor-types.ts';

/** Where reports go: the service's address ('' on our site), and whether the editor is Home Assistant's panel. */
export interface ReportPlace {
  api?: string;
  inHa?: boolean;
}

/** The facts sent with a report (the service's ProblemContext). */
export interface ReportContext {
  where: 'site' | 'ha';
  build?: string;
  lang: string;
  mode: string;
  step?: string;
  look: boolean;
  floor?: string;
  floors?: number;
  rooms: number;
  source?: string;
  browser: string;
  screen: string;
  theme: string;
  errors: string[];
}

// How many pictures a report takes (the service keeps four), the screenshot's long side, and how long an error line is kept.
const MOST_PICTURES = 4;
const SHOT_PIXELS = 1800;
const MOST_ERRORS = 8;
const ERROR_CHARS = 400;
// A plan bigger than this goes without: the service refuses it anyway.
const MOST_PLAN_CHARS = 4 * 1024 * 1024;
const SUPPORT_EMAIL = 'support@sync.md';
// The longest email address there can be (RFC 5321).
const MOST_EMAIL_CHARS = 254;
// An address we can answer at: something@domain.tld, as the service checks it (its problems.ts replyAddress).
const EMAIL_ADDRESS = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

// The page's last uncaught errors, newest last: what the developer most needs to find a bug.
const pageErrors: string[] = [];

/** An error kept, its first lines only. */
function keepError(text: string): void {
  const line = text.split('\n').slice(0, 3).join(' | ').slice(0, ERROR_CHARS);
  if (!line) return;
  pageErrors.push(line);
  if (pageErrors.length > MOST_ERRORS) pageErrors.shift();
}

/** What an error event or a refused promise says. */
function errorWords(reason: unknown, fallback: string = ''): string {
  if (reason instanceof Error) return reason.stack || `${reason.name}: ${reason.message}`;
  if (typeof reason === 'string') return reason;
  return fallback;
}

// From the moment the editor's code loads (not in the tests, which have no window).
if (typeof window !== 'undefined') {
  addEventListener('error', e => keepError(errorWords(e.error, e.message)));
  addEventListener('unhandledrejection', e =>
    keepError(`Unhandled: ${errorWords(e.reason, String(e.reason))}`),
  );
}

/** The facts of where the user is now, sent with a report that has the plan. */
export function reportContext(ed: Editor, place: ReportPlace, errors: string[] = pageErrors): ReportContext {
  const build = buildOf(import.meta.url);
  const floors = hasStoreys(ed.plan) ? storeysOf(ed.plan).length : 0;
  const step = ed.path.cur();
  const ratio = Math.round((devicePixelRatio || 1) * 100) / 100;
  return {
    where: place.inHa ? 'ha' : 'site',
    ...(build ? {build} : {}),
    lang: getLang(),
    mode: ed.mode.id,
    ...(step ? {step} : {}),
    look: ed.look(),
    ...(floors ? {floor: shownStorey(ed.plan).name, floors} : {}),
    rooms: allRooms(ed.plan).length,
    ...(ed.plan.source?.build ? {source: ed.plan.source.build} : {}),
    browser: navigator.userAgent,
    screen: `${innerWidth}×${innerHeight} @${ratio}x`,
    theme: ed.themeName(),
    errors: [...errors],
  };
}

/** The facts sent with a report without the plan: nothing in them names the home. */
export function contextWithoutPlan(context: ReportContext): ReportContext {
  const {floor: _floor, source: _source, ...rest} = context;
  return rest;
}

/**
 * The editor as the user sees it, its plan and its 3D each where it is on the screen (the small window over the big one);
 * the floating panels are not in it. Null when neither view has a picture.
 */
function editorShot(ed: Editor): HTMLCanvasElement | null {
  const views: HTMLCanvasElement[] = [ed.v.cv];
  try {
    const threeD = ed.view.snapshot?.();
    if (threeD) views.push(threeD);
  } catch {} // no 3D picture (no WebGL): the plan alone
  const shown = views
    .map(canvas => ({canvas, box: canvas.getBoundingClientRect()}))
    .filter(({canvas, box}) => canvas.width > 0 && box.width > 0 && box.height > 0);
  if (!shown.length) return null;
  // the bigger view first: the small window goes over it, as on the screen
  shown.sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height);
  const scale = Math.min(devicePixelRatio || 1, SHOT_PIXELS / Math.max(innerWidth, innerHeight));
  const shot = document.createElement('canvas');
  shot.width = Math.round(innerWidth * scale);
  shot.height = Math.round(innerHeight * scale);
  // A new canvas always gives its 2D context.
  const g = shot.getContext('2d')!;
  g.fillStyle = getComputedStyle(document.body).backgroundColor || '#f3f4f6';
  g.fillRect(0, 0, shot.width, shot.height);
  for (const {canvas, box} of shown) {
    g.drawImage(canvas, box.left * scale, box.top * scale, box.width * scale, box.height * scale);
  }
  return shot;
}

/** A canvas as a JPEG file. */
async function canvasFile(canvas: HTMLCanvasElement, name: string): Promise<File | null> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  return blob ? new File([blob], name, {type: 'image/jpeg'}) : null;
}

const isPicture = (file: File): boolean => file.type.startsWith('image/');

/** The plan as JSON to send, or null when it is too big to. */
function planText(ed: Editor): string | null {
  const text = JSON.stringify(ed.plan);
  return text.length <= MOST_PLAN_CHARS ? text : null;
}

/** What a report says: the user's words, the address to answer at ('' for none) and the facts of where it happened. */
interface ReportWords {
  text: string;
  replyTo: string;
  context: ReportContext;
}

/** Sends a report → null when it went, else the words to show. */
async function sendReport(
  api: string,
  words: ReportWords,
  pictures: File[],
  plan: string | null,
): Promise<string | null> {
  const form = new FormData();
  const report = {
    text: words.text,
    ...(words.replyTo ? {replyTo: words.replyTo} : {}),
    context: words.context,
  };
  form.append('report', JSON.stringify(report));
  if (plan) form.append('plan', plan);
  for (const picture of pictures) form.append('picture', picture, picture.name);
  try {
    const response = await fetch(`${api}/api/problems`, {method: 'POST', body: form});
    if (response.ok) {
      // the key the developer's answer will be asked with stays in this browser (report-answers.ts)
      keepSentReport(await response.json().catch(() => null));
      return null;
    }
    if (response.status === 429) return t('Too many reports for now. Try again in an hour.');
  } catch {} // offline, or the service away: said below
  return t('Couldn’t send. Try again, or write to {0}.', SUPPORT_EMAIL);
}

/** Opens the dialog over the editor; the screenshot is taken first, of the editor as it was. */
export async function openProblemReport(ed: Editor, place: ReportPlace): Promise<void> {
  const api = place.api || '';
  const context = reportContext(ed, place);
  const shot = editorShot(ed);
  const shotFile = shot ? await canvasFile(shot, 'screenshot.jpg') : null;
  const pictures: Array<{file: File; url: string}> = [];
  const addPicture = (file: File): void => {
    if (pictures.length >= MOST_PICTURES) return;
    pictures.push({file, url: URL.createObjectURL(file)});
  };
  if (shotFile) addPicture(shotFile);

  const box = el(`<div class="keys report-ask">
    <form class="keys-box glass report-box" role="dialog" aria-labelledby="report-title" novalidate>
      <div class="report-head">
        <b id="report-title">${icon('bug', 17)}<span>${esc(t('Report a problem'))}</span></b>
        <button type="button" class="ib" data-a="close" title="${esc(t('Close'))}">${icon('x', 16)}</button>
      </div>
      <p>${esc(t('Found a bug? Tell the developer — it will be fixed soon.'))}</p>
      <textarea rows="4" maxlength="4000" placeholder="${esc(t('What went wrong?'))}"></textarea>
      <div class="report-pics"></div>
      <input type="file" accept="image/*" multiple hidden>
      <input type="email" class="report-email" maxlength="${MOST_EMAIL_CHARS}" autocomplete="email" inputmode="email"
        placeholder="${esc(t('Your email for a reply (optional)'))}" aria-label="${esc(t('Your email for a reply (optional)'))}">
      <label class="report-plan" title="${esc(t('Helps find the problem. Only the developer sees it.'))}">
        <input type="checkbox" checked><span>${esc(t('Attach my plan'))}</span>
      </label>
      <small class="report-note">${esc(t('Also sent: the app version, your language, theme, browser and screen size, where you are in the editor, how many rooms and floors there are, and recent errors. If you are signed in, your account’s email too.'))}</small>
      <p class="report-error" role="alert" hidden></p>
      <div class="area-btns">
        <button type="button" class="soft" data-a="cancel">${esc(t('Cancel'))}</button>
        <button class="primary" data-a="send">${esc(t('Send'))}</button>
      </div>
    </form>
  </div>`);
  document.body.append(box);
  const form = find<HTMLFormElement>(box, 'form');
  const words = find<HTMLTextAreaElement>(box, 'textarea');
  const picsRow = find(box, '.report-pics');
  const fileInput = find<HTMLInputElement>(box, 'input[type=file]');
  const emailInput = find<HTMLInputElement>(box, '.report-email');
  const planBox = find<HTMLInputElement>(box, '.report-plan input');
  const errorLine = find(box, '.report-error');
  const sendButton = find<HTMLButtonElement>(box, '[data-a=send]');

  const close = (): void => {
    held.release();
    box.remove();
    for (const picture of pictures) URL.revokeObjectURL(picture.url);
  };
  const held = holdFocus(box, {first: words, onEscape: close});

  const showError = (text: string): void => {
    errorLine.textContent = text;
    errorLine.hidden = !text;
  };

  // The pictures as small tiles, each with its ×, and a "+" while there is room for more.
  const drawPictures = (): void => {
    const tiles = pictures.map((picture, index) => {
      const tile = el(
        `<span class="report-thumb"><img alt=""><button type="button" class="ib" data-remove="${index}" title="${esc(t('Remove the picture'))}">${icon('x', 11)}</button></span>`,
      );
      find<HTMLImageElement>(tile, 'img').src = picture.url;
      return tile;
    });
    const add =
      pictures.length < MOST_PICTURES
        ? [
            el(
              `<button type="button" class="report-thumb report-add" data-a="add" title="${esc(t('Add a picture'))}">${icon('plus', 16)}</button>`,
            ),
          ]
        : [];
    picsRow.replaceChildren(...tiles, ...add);
  };
  drawPictures();

  const addFiles = (files: Iterable<File>): void => {
    const chosen = [...files];
    const images = chosen.filter(isPicture);
    if (chosen.length && !images.length) return showError(t('Only pictures can be added.'));
    showError('');
    for (const file of images) addPicture(file);
    drawPictures();
  };

  picsRow.addEventListener('click', e => {
    const target = e.target as Element;
    const remove = target.closest<HTMLElement>('[data-remove]');
    if (remove) {
      const [gone] = pictures.splice(Number(remove.dataset.remove), 1);
      if (gone) URL.revokeObjectURL(gone.url);
      drawPictures();
      return;
    }
    if (target.closest('[data-a=add]')) fileInput.click();
  });
  fileInput.addEventListener('change', () => {
    addFiles(fileInput.files || []);
    fileInput.value = '';
  });
  // a screenshot pasted or a picture dropped on the dialog joins the report
  box.addEventListener('paste', e => {
    const files = [...(e.clipboardData?.files || [])].filter(isPicture);
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
  });
  box.addEventListener('dragover', e => e.preventDefault());
  box.addEventListener('drop', e => {
    e.preventDefault();
    addFiles(e.dataTransfer?.files || []);
  });

  find(box, '[data-a=close]').onclick = close;
  // no close on a click beside the dialog: the words typed would be lost by a slip
  find(box, '[data-a=cancel]').onclick = close;

  form.onsubmit = async e => {
    e.preventDefault();
    const text = words.value.trim();
    if (!text) {
      words.focus();
      form.classList.remove('bad');
      void form.offsetWidth; // the shake again on every empty Send
      form.classList.add('bad');
      return;
    }
    // the field is optional, but an address given must be one we can answer at
    const replyTo = emailInput.value.trim();
    if (replyTo && !EMAIL_ADDRESS.test(replyTo)) {
      emailInput.focus();
      return showError(t('Check the email address'));
    }
    showError('');
    sendButton.disabled = true;
    sendButton.textContent = t('Sending…');
    const plan = planBox.checked ? planText(ed) : null;
    const files = pictures.map(picture => picture.file);
    const facts = plan ? context : contextWithoutPlan(context);
    const failed = await sendReport(api, {text, replyTo, context: facts}, files, plan);
    if (failed) {
      sendButton.disabled = false;
      sendButton.textContent = t('Send');
      return showError(failed);
    }
    form.replaceChildren(
      el(`<div class="report-done">${icon('check', 22)}<b>${esc(t('Sent, thank you!'))}</b></div>`),
      el(
        `<div class="area-btns"><button type="button" class="primary" data-a="done">${esc(t('Close'))}</button></div>`,
      ),
    );
    const done = find<HTMLButtonElement>(form, '[data-a=done]');
    done.onclick = close;
    done.focus({preventScroll: true});
  };
}

/**
 * The top bar offers "Report a problem" from now on, sent to the service at place; the developer's answers to what this
 * browser reported before are shown first.
 */
export function offerProblemReports(ed: Editor, place: ReportPlace): void {
  void showProblemAnswers(place.api || '');
  ed.reportProblem = () => void openProblemReport(ed, place);
  // a bug beside "Saved", seen at once (the owner, 2026-12-12: in the Settings menu nobody finds it)
  const button = document.getElementById('report-btn');
  if (!button) return;
  button.hidden = false;
  button.onclick = () => ed.reportProblem?.();
}
