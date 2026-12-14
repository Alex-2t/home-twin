// The developer's answers to the problems reported from this editor ("Report a problem", report-problem.ts): asked of the
// service as the editor starts (GET <api>/api/problems/answers, the ai-build repository's tools/problems.ts) and shown once,
// over whatever is on the screen, the start screen too. Most who report are not signed in, so the answer finds them by what
// this browser holds: the service gives each report a secret key as it is sent, kept here; a report sent before there were
// keys is found by the plan it came with (the plan open now). The keys and the answers already shown live in this browser
// only: without them nothing breaks, an answer may just not reach this browser, or come again.
import {dateTime, t} from '../i18n/i18n.ts';
import {el, esc, find} from './ui.ts';
import {icon} from './icons.ts';
import {holdFocus} from './keyboard.ts';
import type {Editor} from './editor-types.ts';

/** A report's answer as the service gives it (its problems.ts ProblemAnswer). */
export interface ProblemAnswer {
  id: string;
  /** When the report was sent. */
  at: string;
  /** What the sender wrote, cut short. */
  text: string;
  answer: string;
  answeredAt: string;
}

/** A report sent from this browser: its id and the key its answer is asked with. */
export interface SentReport {
  id: string;
  key: string;
}

// Where this browser keeps the keys of the reports it sent and the ids of the answers it has shown, and how many of each.
const KEYS_STORE = 'home-twin:problem-keys';
const SEEN_STORE = 'home-twin:problem-answers-seen';
const MOST_KEYS = 20;
const MOST_SEEN = 50;

/** A list kept in this browser; [] when there is none or storage is closed. */
function readList(name: string): unknown[] {
  try {
    const list = JSON.parse(localStorage.getItem(name) || '[]') as unknown;
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeList(name: string, list: unknown[]): void {
  try {
    localStorage.setItem(name, JSON.stringify(list));
  } catch {} // storage closed (a private window): this browser just does not remember
}

function isSentReport(value: unknown): value is SentReport {
  const sent = value as SentReport | null;
  return typeof sent?.id === 'string' && typeof sent.key === 'string' && !!sent.id && !!sent.key;
}

/** The reports this browser sent, oldest first. */
export function sentReports(): SentReport[] {
  return readList(KEYS_STORE).filter(isSentReport);
}

/** Keeps the key the service answered a sent report with (an older service gives none: nothing is kept). */
export function keepSentReport(answer: unknown): void {
  if (!isSentReport(answer)) return;
  const others = sentReports().filter(sent => sent.id !== answer.id);
  writeList(KEYS_STORE, [...others, {id: answer.id, key: answer.key}].slice(-MOST_KEYS));
}

/** The ids of the answers this browser has shown. */
function seenAnswers(): string[] {
  return readList(SEEN_STORE).filter((id): id is string => typeof id === 'string');
}

function markSeen(answers: ProblemAnswer[]): void {
  const seen = seenAnswers().filter(id => !answers.some(answer => answer.id === id));
  writeList(SEEN_STORE, [...seen, ...answers.map(answer => answer.id)].slice(-MOST_SEEN));
}

function isAnswer(value: unknown): value is ProblemAnswer {
  const answer = value as ProblemAnswer | null;
  return typeof answer?.id === 'string' && typeof answer.answer === 'string' && typeof answer.at === 'string';
}

/** The answers the service has for these keys and this plan; [] when it has none or does not answer. */
export async function loadAnswers(api: string, keys: string[], planId: string): Promise<ProblemAnswer[]> {
  const query = new URLSearchParams({keys: keys.join(','), plan: planId});
  try {
    const response = await fetch(`${api}/api/problems/answers?${query}`, {cache: 'no-store'});
    if (!response.ok) return [];
    const body = (await response.json()) as {answers?: unknown};
    return Array.isArray(body.answers) ? body.answers.filter(isAnswer) : [];
  } catch {
    return []; // offline, or an older service without answers
  }
}

/** The answers not shown in this browser yet. */
export function unseen(answers: ProblemAnswer[], seen: string[]): ProblemAnswer[] {
  return answers.filter(answer => !seen.includes(answer.id));
}

/** One answer: when the report was sent and its words, then the developer's answer. */
function answerHtml(answer: ProblemAnswer): string {
  const sent = dateTime(new Date(answer.at), {day: 'numeric', month: 'short'});
  return `<div class="report-answer">
    <small>${esc(sent)}</small>
    ${answer.text ? `<q>${esc(answer.text)}</q>` : ''}
    <p>${esc(answer.answer)}</p>
  </div>`;
}

/** Shows the answers over the screen; they count as shown when it is closed. */
function openAnswers(answers: ProblemAnswer[]): void {
  const box = el(`<div class="keys report-ask report-answers">
    <div class="keys-box glass report-box" role="dialog" aria-labelledby="answers-title">
      <div class="report-head">
        <b id="answers-title">${icon('bug', 17)}<span>${esc(t('The developer answered your report'))}</span></b>
        <button type="button" class="ib" data-a="close" title="${esc(t('Close'))}">${icon('x', 16)}</button>
      </div>
      ${answers.map(answerHtml).join('')}
      <div class="area-btns"><button type="button" class="primary" data-a="done">${esc(t('Got it'))}</button></div>
    </div>
  </div>`);
  document.body.append(box);
  const done = find<HTMLButtonElement>(box, '[data-a=done]');
  const close = (): void => {
    markSeen(answers);
    held.release();
    box.remove();
  };
  const held = holdFocus(box, {first: done, onEscape: close});
  done.onclick = close;
  find(box, '[data-a=close]').onclick = close;
}

/** Asks the service at api for answers to what this browser reported, and shows the new ones. */
export async function showProblemAnswers(ed: Editor, api: string): Promise<void> {
  const keys = sentReports().map(sent => sent.key);
  const planId = ed.plan.id || '';
  if (!keys.length && !planId) return;
  const answers = unseen(await loadAnswers(api, keys, planId), seenAnswers());
  if (answers.length) openAnswers(answers);
}
