// "Share anonymous usage statistics?": in Home Assistant's panel the statistics (visits.ts) go only after a yes
// (hacs/default#16050, 2026-12-18: statistics sent to the developer's server have to be opt-in there, off by default).
// The editor asks once in each browser, when no other window is open; the answer is kept in this browser (visits.ts
// setStatsChoice), and the "Share usage statistics" box in Settings (⋯) turns them on or off at once. Closed with × or
// Escape: no. The panel closed before an answer: nothing went, and the question comes the next time.
// The two answers look alike: neither is pushed.
import {t} from '../i18n/i18n.ts';
import {$, el, esc, find, whenNoOtherWindow} from './ui.ts';
import {icon} from './icons.ts';
import {holdFocus} from './keyboard.ts';
import {setStatsChoice, statsChoice} from './visits.ts';
import type {StatsChoice} from './visits.ts';

/** Shows the question; answered, the Settings box shows the answer. */
function openQuestion(afterAnswer: () => void): void {
  const box = el(`<div class="keys report-ask stats-ask">
    <div class="keys-box glass report-box" role="dialog" aria-labelledby="stats-ask-title">
      <div class="report-head">
        <b id="stats-ask-title">${icon('gauge', 17)}<span>${esc(t('Share anonymous usage statistics?'))}</span></b>
        <button type="button" class="ib" data-a="close" title="${esc(t('Close'))}">${icon('x', 16)}</button>
      </div>
      <p>${esc(t('The steps you take, the catalog furniture you place, how many rooms, lights and devices your plan has, how long the editor is open, your language and country, and a random number kept in this browser. Never your account, names or photos.'))}</p>
      <p>${esc(t('Nothing is sent without your yes. You can change it any time in Settings (⋯).'))}</p>
      <div class="area-btns">
        <button type="button" data-a="no">${esc(t("Don't share"))}</button>
        <button type="button" data-a="yes">${esc(t('Share'))}</button>
      </div>
    </div>
  </div>`);
  document.body.append(box);
  const answer = (choice: StatsChoice): void => {
    setStatsChoice(choice);
    held.release();
    box.remove();
    afterAnswer();
  };
  const held = holdFocus(box, {onEscape: () => answer('no')});
  find(box, '[data-a=close]').onclick = () => answer('no');
  find(box, '[data-a=no]').onclick = () => answer('no');
  find(box, '[data-a=yes]').onclick = () => answer('yes');
}

/** In Home Assistant's panel: the Settings box for the statistics, and the question once in this browser. */
export function offerStatsChoice(): void {
  const row = $('stats-row');
  const checkbox = $('stats') as HTMLInputElement;
  const showChoice = (): void => {
    checkbox.checked = statsChoice() === 'yes';
  };
  row.hidden = false;
  showChoice();
  checkbox.onchange = () => setStatsChoice(checkbox.checked ? 'yes' : 'no');
  if (statsChoice() !== null) return;
  whenNoOtherWindow(() => {
    // answered in Settings while the question waited: not asked again
    if (statsChoice() !== null) return;
    openQuestion(showChoice);
  });
}
