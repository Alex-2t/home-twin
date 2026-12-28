// The same controls edit the same item in Furniture and Devices. A change
// therefore has one undo step and does not create a second device placement.
import {lightEntity} from '../core/garden-lights.ts';
import {roomAt} from '../core/plan.ts';
import {heatingSources} from '../core/radiator.ts';
import type {ModelLinks} from '../core/model-links.ts';
import {t} from '../i18n/i18n.ts';
import type {Editor} from './editor-types.ts';
import {signalNames} from './signal-picker.ts';
import {vehicleName, vehicleSelectors} from './vehicle-links.ts';
import {el, esc} from './ui.ts';

function field(title: string, control: HTMLElement): HTMLLabelElement {
  const row = el<HTMLLabelElement>('<label class="line opts"><small>' + esc(title) + '</small></label>');
  row.append(control);
  return row;
}

export function modelSettings(ed: Editor, {kind, item}: ModelLinks, foldCar = false): HTMLElement {
  if (kind === 'vehicle') {
    const settings = document.createElement(foldCar ? 'details' : 'div');
    settings.className = 'vehicle-links';
    if (foldCar) settings.append(el('<summary>' + esc(t('Electric car')) + '</summary>'));
    const change = (edit: () => void): void => {
      edit();
      ed.commit();
    };
    settings.append(field(t('Item name'), vehicleName(item, change)));
    vehicleSelectors(
      item,
      ed.ha,
      (title, choices, current, update) => {
        const select = document.createElement('select');
        for (const [id, name] of Object.entries(choices)) select.add(new Option(name, id));
        select.value = current;
        select.onchange = () => update(select.value);
        settings.append(field(title, select));
      },
      change,
    );
    return settings;
  }

  const area = roomAt(ed.plan, [item.x, item.y])?.area;
  const title =
    item.model === 'radiator'
      ? t('Radiator valve')
      : kind === 'heating'
        ? t('Heating level')
        : kind === 'light'
          ? t('Home Assistant light')
          : kind === 'parts'
            ? t('Sensor or switch (optional)')
            : t('Status entity');
  const select = document.createElement('select');
  select.style.cssText = 'max-width:100%;min-width:0';
  select.add(new Option(t('None'), ''));
  if (kind === 'parts') {
    for (const [entity, label] of Object.entries(signalNames(ed.ha, item.parts, area)))
      select.add(new Option(label, entity));
  } else {
    const entities = ed.ha.entities();
    const choices =
      kind === 'heating'
        ? heatingSources(entities, area)
        : kind === 'light'
          ? entities.filter(e => lightEntity(e.entity))
          : entities;
    for (const entity of choices) select.add(new Option(entity.name + ' · ' + entity.entity, entity.entity));
  }
  // Keep a saved source selectable even while it is missing in Home Assistant.
  if (item.displayEntity && ![...select.options].some(o => o.value === item.displayEntity))
    select.add(new Option(item.displayEntity, item.displayEntity));
  select.value = item.displayEntity ?? '';
  select.onchange = () => {
    if (select.value) item.displayEntity = select.value;
    else delete item.displayEntity;
    ed.commit();
  };
  return field(title, select);
}
