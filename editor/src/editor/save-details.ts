import {storeysOf} from '../core/storeys.ts';
import {t} from '../i18n/i18n.ts';
import {icon} from './icons.ts';
import {el} from './ui.ts';
import type {Editor} from './editor-types.ts';
import type {HassPlans} from './ha-live.ts';
import type {PhotoDetail, StoreyPhotos} from './underlay.ts';

function result(photo: PhotoDetail | undefined): string {
  if (photo?.issue) {
    const {operation, code} = photo.issue;
    return [
      operation === 'delete'
        ? t('Could not remove the photo.')
        : operation === 'load'
          ? t('Photo unavailable')
          : operation === 'place'
            ? t('Could not save the photo position.')
            : t('Could not upload the photo.'),
      code === 'bad_storey' ? t('Floor ID rejected') : '',
      t('Automatic retries have stopped.'),
    ]
      .filter(Boolean)
      .join(' ');
  }
  if (photo?.state === 'offline') return t('Offline');
  if (photo?.state === 'saving') return t('Saving…');
  return photo?.hasPhoto === undefined ? '…' : photo.hasPhoto ? t('Saved') : t('No photo');
}

// The same summary drives the file menu, Environment and the button on the plan.
export function installSaveDetails(
  ed: Editor,
  plans: HassPlans,
  photos: StoreyPhotos,
  connected: () => boolean,
  legacy: string[],
): (draft: boolean) => void {
  const button = document.querySelector<HTMLElement>('.saved')!;
  const menu = document.querySelector<HTMLElement>('#file-menu .menu-head small')!;
  const details = document.createElement('section');
  details.id = 'save-details';
  details.hidden = true;
  details.setAttribute('role', 'dialog');
  const close = document.createElement('button');
  close.textContent = '×';
  close.setAttribute('aria-label', t('Close'));
  const content = document.createElement('div');
  content.setAttribute('aria-live', 'polite');
  details.append(close, content);
  document.body.append(details);
  const sources = [button, menu];
  let opener = button;
  const hide = (): void => {
    details.hidden = true;
    for (const source of sources) source.setAttribute('aria-expanded', 'false');
  };
  const dismiss = (): void => {
    hide();
    opener.focus();
  };
  close.onclick = dismiss;
  for (const source of sources) {
    source.tabIndex = 0;
    source.setAttribute('role', 'button');
    source.setAttribute('aria-expanded', 'false');
    source.setAttribute('aria-controls', details.id);
    source.onclick = () => {
      if (!details.hidden) {
        hide();
        return;
      }
      opener = source;
      if (source === menu) {
        document.getElementById('file-menu')!.hidden = true;
        opener = document.getElementById('brand-btn')!;
      }
      details.hidden = false;
      for (const entry of sources) entry.setAttribute('aria-expanded', 'true');
      close.focus();
    };
    source.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        source.click();
      }
    };
  }
  button.setAttribute('aria-live', 'polite');
  document.addEventListener('pointerdown', e => {
    if (
      e.target instanceof Node &&
      !details.contains(e.target) &&
      !sources.some(source => source.contains(e.target as Node))
    )
      hide();
  });
  document.addEventListener(
    'keydown',
    e => {
      if (e.key === 'Escape' && !details.hidden) {
        e.stopPropagation();
        dismiss();
      }
    },
    true,
  );
  let last = '';
  return draft => {
    const p = ed.newerPlan ? 'outdated' : plans.state();
    const ph = photos.state();
    const issue = ph === 'issue' || legacy.length > 0;
    const offline = !connected() || p === 'offline' || ph === 'offline';
    const planError = p === 'outdated' || p === 'conflict' || p === 'issue';
    const pending = p === 'saving' || ph === 'saving';
    const warning = planError || issue || offline;
    const label = planError
      ? t('Not saved')
      : issue
        ? t('Photo issue')
        : offline
          ? t('Offline')
          : pending
            ? t('Saving…')
            : draft
              ? t('Draft saved')
              : t('Saved');
    const plan =
      p === 'outdated'
        ? t('Home Twin was updated')
        : p === 'conflict'
          ? t('The plan was changed in another window.')
          : p === 'issue'
            ? t('Not saved')
            : p === 'saved'
              ? draft
                ? t('Light placement still needs confirmation. The draft is saved in Home Assistant.')
                : t('The plan is saved in Home Assistant')
              : offline
                ? ed.history.error
                  ? t('Could not save the plan in this browser. Download the plan file.')
                  : t('Saved on this device')
                : t('Saving…');
    const summary = planError
      ? plan
      : [
          p === 'saved' ? t('Plan saved') : plan,
          issue
            ? t('Photo issue')
            : offline
              ? t('Offline')
              : ph === 'saving'
                ? t('Saving…')
                : t('No photos pending'),
        ].join(' · ');
    const yard = document.querySelector<HTMLElement>('#yard-editor .yard-save');
    if (yard) {
      yard.textContent = label;
      yard.title = summary;
      yard.classList.toggle('failed', warning);
    }
    const records = photos.details();
    const items = [...records.values()].filter(photo => photo.hasPhoto || photo.state !== 'saved');
    const rows = storeysOf(ed.plan).map(floor => {
      const key = floor.id === 'main' ? null : floor.id;
      const photo = records.get(key);
      records.delete(key);
      return [photo?.issue ? floor.name + ' · ' + floor.id : floor.name, result(photo)];
    });
    for (const [id, photo] of records) if (photo.state !== 'saved') rows.push([id ?? 'main', result(photo)]);
    for (const id of legacy)
      rows.push([
        t('Previous plan') + ' · ' + id,
        t('Could not remove the photo.') + ' ' + t('Automatic retries have stopped.'),
      ]);
    const name = ed.plan.name || t('My home');
    const signature = JSON.stringify([name, label, plan, summary, rows]);
    if (signature === last) return;
    last = signature;
    button.replaceChildren(
      el(icon(warning ? 'alert' : pending ? 'clock' : 'check', 14)),
      document.createTextNode(label),
      el(icon('right', 13)),
    );
    button.title = summary;
    button.classList.toggle('warning', warning);
    menu.textContent = summary;
    menu.classList.toggle('warning', warning);
    details.setAttribute('aria-label', name);
    const title = document.createElement('strong');
    title.textContent = name;
    const subtitle = document.createElement('p');
    subtitle.textContent = plan;
    const header = document.createElement('b');
    const savedCount = items.filter(photo => photo.state === 'saved').length;
    header.textContent = t('Floor photos') + (savedCount ? ' · ' + savedCount + ' / ' + items.length : '');
    content.replaceChildren(title, subtitle, header);
    for (const [floor, state] of rows) {
      const row = document.createElement('div');
      const text = document.createElement('span');
      text.textContent = state;
      row.append(document.createTextNode(floor), text);
      content.append(row);
    }

    if (offline) content.append(document.createElement('hr'), document.createTextNode(t('No connection')));
  };
}
