import {zOf} from '../core/catalog.ts';
import type {Point} from '../core/types.ts';
import {t} from '../i18n/i18n.ts';
import type {LookEditor} from './editor-types.ts';
import {statusModels} from './model-devices.ts';
import {markerArea, markerDialog, type SceneMarker} from './scene-markers.ts';
import {esc, find} from './ui.ts';

interface StatusPanel {
  sync(): SceneMarker[];
  close(): void;
}

// Status links are read-only. The device's own controls, if any, stay in Home Assistant.
export function statusPanel(ed: LookEditor, wrap: HTMLElement): StatusPanel {
  const dialog = markerDialog(
    wrap,
    'status-title',
    `<dl><div><dt>${esc(t('Room'))}</dt><dd></dd></div>
    <div><dt>${esc(t('Now'))}</dt><dd></dd></div></dl>
    <button class="device-control">${esc(t('Open in Home Assistant'))}</button>`,
    close,
  );
  const title = find(dialog, 'h2');
  const [room, reading] = dialog.querySelectorAll('dd');
  const more = find(dialog, '.device-control');
  more.hidden = ed.ha.demo || !ed.ha.moreInfo;
  let selected: string | undefined;

  function close(): void {
    dialog.close();
    selected = undefined;
  }

  function sync(): SceneMarker[] {
    const models = ed.wholeHome?.() || ed.view.outsideViewOn() ? [] : statusModels(ed.plan, ed.ha);
    const markers: SceneMarker[] = [];
    for (const {item, name, icon, text, entities} of models) {
      const entity = entities[0];
      const key = 'status:' + item.id + ':' + entity;
      const at: Point = [item.x, item.y];
      const base = zOf(item);
      const height = base + item.h;
      const area = markerArea(ed, at, height);
      const update = (): void => {
        title.textContent = name;
        room.textContent = area.name;
        reading.textContent = text;
        more.onclick = () => {
          close();
          ed.ha.moreInfo?.(entity);
        };
      };
      if (selected === key) update();
      markers.push({
        key,
        at,
        height,
        label: [name, area.name, text].join(' · '),
        symbol: icon,
        callout: {
          item: item.id,
          name,
          showName: true,
          value: text,
          area,
          samples: [0.8, 0.5, 0.25].map(fraction => ({at, height: base + item.h * fraction})),
        },
        open: () => {
          selected = key;
          update();
          dialog.showModal();
        },
      });
    }
    if (selected && !markers.some(marker => marker.key === selected)) close();
    return markers;
  }
  return {sync, close};
}
