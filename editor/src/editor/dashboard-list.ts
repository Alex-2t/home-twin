import {dashboardOf, dashboardCopyName} from '../core/dashboards.ts';
import type {Environment} from '../core/types.ts';
import {t} from '../i18n/i18n.ts';
import type {Editor} from './editor-types.ts';
import {icon} from './icons.ts';
import {el, esc, find} from './ui.ts';

function description(value: Environment): string {
  return value === 'standard' ? t('Standard view') : t('Sky island');
}

export function dashboardList(
  ed: Editor,
  current: (id?: string) => Environment,
  changed: (save: boolean) => void,
) {
  const root = el(`<div class="dash-manager">
    <div class="dash-heading"><b>${esc(t('Dashboards'))}</b>
      <button id="dash-add">${icon('plus', 15)}${esc(t('New dashboard'))}</button>
    </div>
    <ul id="dash-list" aria-label="${esc(t('Dashboards'))}"></ul>
    <div id="dash-tools" hidden>
      <button id="dash-open">${icon('eye')}${esc(t('Open dashboard'))}</button>
      <button id="dash-duplicate">${icon('layers')}${esc(t('Duplicate'))}</button>
      <button id="dash-rename">${icon('pencil')}${esc(t('Rename'))}</button>
      <button id="dash-delete">${icon('trash')}${esc(t('Delete'))}</button>
      <small hidden>${esc(t('Rename or delete published dashboards in Home Assistant.'))}</small>
    </div>
    <form id="dash-form" hidden>
      <input maxlength="64" required placeholder="${esc(t('Dashboard name'))}" aria-label="${esc(t('Dashboard name'))}">
      <small role="alert"></small>
      <div><button type="button">${esc(t('Cancel'))}</button><button type="submit" class="primary"></button></div>
    </form>
  </div>`);
  const list = find(root, '#dash-list');
  const tools = find(root, '#dash-tools');
  const form = find<HTMLFormElement>(root, '#dash-form');
  const name = find<HTMLInputElement>(form, 'input');
  const message = find(form, 'small');
  const submit = find(form, '[type=submit]');
  const add = find(root, '#dash-add');
  const project = () => ed.plan.id ?? '';
  const key = () => 'home-twin:dashboard:' + project();
  let loadedProject: string | undefined;
  let selectedId = '';
  function selected() {
    if (loadedProject !== project()) {
      loadedProject = project();
      selectedId = '';
      try {
        selectedId = sessionStorage.getItem(key()) ?? '';
      } catch {}
    }
    return dashboardOf(ed.plan, selectedId);
  }
  function select(id: string) {
    selectedId = id;
    try {
      sessionStorage.setItem(key(), id);
    } catch {}
  }
  const main = t('Main dashboard');
  const active = () => selected()?.id ?? '';
  const focusRow = () => find(list, '[aria-pressed=true]')?.focus();
  let editing: 'new' | 'duplicate' | 'rename' | 'delete' | 'more' | null = null;
  let editingProject = '';
  let editingId = '';

  // The menu belongs to its row, independently of the dashboard previewed on the canvas.
  const target = () => dashboardOf(ed.plan, editingId);
  const published = () => !!ed.ha.board?.exists(editingId || undefined);
  function syncBoard() {
    const live = published();
    find(tools, '#dash-open').hidden = !live;
    find(tools, 'small').hidden = !live;
    find(tools, '#dash-rename').hidden = find(tools, '#dash-delete').hidden = !target() || live;
  }
  function sync() {
    const id = active();
    if (editing && (editingProject !== project() || (editingId && !target()))) edit(null);
    const rows = [{id: '', name: main, environment: current('')}, ...(ed.plan.dashboards ?? [])];
    const scroll = list.scrollTop;
    list.replaceChildren(
      ...rows.map(item => {
        const chosen = item.id === id;
        const expanded = editing === 'more' && editingId === item.id;
        const label = esc(item.name);
        const more = esc(t('More') + ' · ' + item.name);
        const row = el(`<li class="dash-row">
        <button class="dash-pick" data-dashboard="${esc(item.id)}" aria-pressed="${chosen}" title="${label}">
          <span class="dash-mark">${icon('check', 12)}</span>
          <span class="dash-text"><b>${label}</b><span>${esc(description(item.environment))}</span></span>
        </button>
        <button class="dash-more" aria-label="${more}" aria-controls="dash-tools" aria-expanded="${expanded}">${icon('more', 17)}</button>
      </li>`);
        if (expanded) row.append(tools);
        find(row, '.dash-pick').onclick = () => {
          if (chosen) edit(null);
          else {
            select(item.id);
            changed(false);
            focusRow();
          }
        };
        find(row, '.dash-more').onclick = () => {
          edit(editing === 'more' && editingId === item.id ? null : 'more', item.id);
        };
        return row;
      }),
    );
    if (!root.contains(tools)) root.insertBefore(tools, form);
    list.scrollTop = scroll;
    // Keep the current view visible when returning to a long list.
    const activeRow = find(
      list,
      editing === 'more' ? '[aria-expanded=true]' : '[aria-pressed=true]',
    ).parentElement!;
    if (activeRow.offsetTop < scroll) list.scrollTop = activeRow.offsetTop;
    else if (activeRow.offsetTop + activeRow.offsetHeight > scroll + list.clientHeight)
      list.scrollTop = activeRow.offsetTop + activeRow.offsetHeight - list.clientHeight;
  }
  function taken(label: string, except?: string) {
    const same = (v: string) => label.toLocaleLowerCase() === v.toLocaleLowerCase();
    return same(main) || !!ed.plan.dashboards?.some(d => d.id !== except && same(d.name));
  }
  function menuButton(id: string) {
    return list.querySelector<HTMLButtonElement>(
      `.dash-pick[data-dashboard="${CSS.escape(id)}"] + .dash-more`,
    );
  }
  function edit(action: typeof editing, id = editingId) {
    menuButton(editingId)?.setAttribute('aria-expanded', 'false');
    editing = action;
    editingProject = project();
    editingId = id;
    const item = target();
    tools.hidden = action !== 'more';
    form.hidden = action === null || action === 'more';
    if (!action) return;
    if (action === 'more') {
      const more = menuButton(id)!;
      more.setAttribute('aria-expanded', 'true');
      more.parentElement!.append(tools);
      syncBoard();
      more.focus({preventScroll: true});
      more.parentElement!.scrollIntoView({block: 'nearest'});
      return;
    }
    name.disabled = name.hidden = action === 'delete';
    name.value =
      action === 'rename'
        ? (item?.name ?? '')
        : action === 'duplicate'
          ? dashboardCopyName(item?.name ?? main, name.maxLength, taken)
          : '';
    message.textContent = action === 'delete' ? t('Delete dashboard “{0}”?', item?.name ?? '') : '';
    submit.textContent = action === 'delete' ? t('Delete') : t('Save');
    if (!name.hidden) {
      name.focus();
      name.select();
    } else find(form, '[type=button]').focus();
  }
  add.onclick = () => edit('new', active());
  find(tools, '#dash-open').onclick = () => ed.ha.board?.open(editingId || undefined);
  find(tools, '#dash-duplicate').onclick = () => edit('duplicate');
  find(tools, '#dash-rename').onclick = () => edit('rename');
  find(tools, '#dash-delete').onclick = () => edit('delete');
  function cancel() {
    const back = editing === 'new' ? add : menuButton(editingId);
    edit(null);
    back?.focus();
  }
  find(form, '[type=button]').onclick = cancel;
  root.onkeydown = event => {
    if (editing && event.key === 'Escape') {
      event.stopPropagation();
      cancel();
    }
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (!editing || editing === 'more' || editingProject !== project()) return;
    const item = target();
    if (editingId && !item) return;
    const label = name.value.trim();
    if (editing !== 'delete' && (!label || taken(label, editing === 'rename' ? item?.id : undefined))) {
      message.textContent = t('Choose a different dashboard name.');
      name.focus();
      return;
    }
    if (editing === 'new' || editing === 'duplicate') {
      const id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      (ed.plan.dashboards ??= []).push({
        id,
        name: label,
        environment: current(editingId),
        islandWeather: (item ?? ed.plan).islandWeather,
        islandCondition: (item ?? ed.plan).islandCondition,
        islandTime: (item ?? ed.plan).islandTime,
        islandSleigh: (item ?? ed.plan).islandSleigh,
        islandHolidays: structuredClone((item ?? ed.plan).islandHolidays),
      });
      select(id);
    } else if (item && !published()) {
      if (editing === 'rename') item.name = label;
      else {
        const removingActive = active() === item.id;
        ed.plan.dashboards = ed.plan.dashboards?.filter(d => d !== item);
        if (!ed.plan.dashboards?.length) delete ed.plan.dashboards;
        if (removingActive) select('');
      }
    }
    changed(true);
    focusRow();
  };
  return {root, sync, syncBoard, selected, close: () => edit(null)};
}
