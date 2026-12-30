// A single placement pass over the dashboard. Devices supply their readings
// and actions, never their own absolute positions or overlap rules.
import {groupMarkers, placeMarker} from '../core/marker-layout.ts';
import type {MarkerAnchor, MarkerRect, MarkerPosition} from '../core/marker-layout.ts';
import {labelPoint} from '../core/geometry.ts';
import {roomAt} from '../core/plan.ts';
import type {Point} from '../core/types.ts';
import {icon} from '../look/icons.ts';
import {t} from '../i18n/i18n.ts';
import type {LookEditor} from './editor-types.ts';
import {el, esc, find} from './ui.ts';

interface Callout {
  item: string;
  name: string;
  showName: boolean;
  value: string;
  activity?: string;
  area: {id: string; name: string; at: Point; height: number};
  count?(n: number): string;
  // Prefer the top of the object. Alternative points belong to the same mesh.
  samples: {at: Point; height: number}[];
}

export function markerArea(ed: LookEditor, at: Point, height: number): Callout['area'] {
  const room = ed.view.outsideViewOn() ? undefined : roomAt(ed.plan, at);
  if (!room) return {id: '', name: t('Outside'), at, height: height + 0.85};
  return {
    id: room.id,
    name: room.name || ed.areaName?.(room.area) || t('Room'),
    at: labelPoint(room.polygon),
    height: 2.25,
  };
}

export interface SceneMarker {
  key: string;
  at: Point;
  height: number;
  label: string;
  symbol: string;
  callout: Callout;
  open(): void;
}

export function markerDialog(
  wrap: HTMLElement,
  titleId: string,
  body: string,
  close: () => void,
): HTMLDialogElement {
  const dialog = el<HTMLDialogElement>(
    `<dialog class="camera-dialog device-dialog" aria-labelledby="${titleId}">
    <header><h2 id="${titleId}"></h2><button autofocus aria-label="${esc(t('Close'))}">×</button></header>
    ${body}</dialog>`,
  );
  wrap.append(dialog);
  find(dialog, 'header button').onclick = close;
  dialog.oncancel = close;
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    )
      close();
  };
  return dialog;
}

interface Anchor extends MarkerAnchor {
  marker: SceneMarker;
}

interface MarkerNode {
  button: HTMLButtonElement;
  line: HTMLElement;
  members: Anchor[];
  slot?: number;
  html?: string;
}

const RECHECK_MS = 100;

function reading(data: Callout): string {
  return (
    '<span class="marker-reading">' + (data.activity ? icon(data.activity) : '') + esc(data.value) + '</span>'
  );
}

function content({marker, hidden}: Anchor): string {
  const data = marker.callout;
  return (
    icon(marker.symbol) +
    (hidden ? '<span class="marker-name">' + esc(data.area.name) + '</span>' : '') +
    (data.showName ? '<span class="marker-name">' + esc(data.name) + '</span>' : '') +
    reading(data)
  );
}

function groupContent(members: Anchor[]): {label: string; html: string} {
  const {marker} = members[0];
  const data = marker.callout;
  const same = members.every(member => member.marker.symbol === marker.symbol);
  const count =
    (same && data.count?.(members.length)) ||
    t('{0, plural, one {# device} other {# devices}}', members.length);
  return {
    label: data.area.name + ' · ' + count,
    html:
      icon(same ? marker.symbol : 'layers') +
      '<span class="marker-name">' +
      esc(data.area.name) +
      '</span>' +
      esc(count) +
      icon('arrow'),
  };
}

export function positionMarker(
  node: Pick<MarkerNode, 'button' | 'line' | 'slot'>,
  at: Point,
  spot: MarkerPosition,
  leader: boolean,
): void {
  const {button, line} = node;
  const {x, y} = spot;
  node.slot = spot.slot;
  button.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%)';
  line.hidden = !leader;
  if (!leader) return;
  const dx = x - at[0];
  const dy = y - at[1];
  line.style.width = Math.hypot(dx, dy) + 'px';
  line.style.transform = 'translate(' + at[0] + 'px,' + at[1] + 'px) rotate(' + Math.atan2(dy, dx) + 'rad)';
}

export function protectControls(wrap: HTMLElement, box: DOMRect): MarkerRect[] {
  const controls =
    wrap.parentElement?.querySelectorAll<HTMLElement>(
      '.floor-float,.view-controls,.room-strip,.note-gear,.floor-row .floor-switch,.climate-switch',
    ) ?? [];
  const protectedRects: MarkerRect[] = [];
  for (const control of controls) {
    const r = control.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    protectedRects.push({
      x: r.left - box.left + r.width / 2,
      y: r.top - box.top + r.height / 2,
      width: r.width,
      height: r.height,
    });
  }
  return protectedRects;
}

// Placement may inspect the view. Activating a marker belongs to the device.
type MarkerHost = Pick<LookEditor, 'saveView' | 'insets3d'> & {
  view: Pick<LookEditor['view'], 'getView' | 'onPage' | 'pick' | 'onDrawn'>;
};

export function sceneMarkers(
  ed: MarkerHost,
  wrap: HTMLElement,
  coveredRight: () => number,
): (next: SceneMarker[]) => void {
  const nodes = new Map<string, MarkerNode>();
  const layer = el('<div class="scene-markers"></div>');
  wrap.append(layer);
  const chooser = markerDialog(wrap, 'marker-title', '<div></div>', closeList);
  chooser.classList.add('marker-chooser');
  const list = find(chooser, 'div');
  let markers: SceneMarker[] = [];
  let chosen: string[] = [];
  let grouped = new Set<string>();
  let signature = '';
  let afterBuild = false;
  let checked = 0;
  let pending = 0;
  const surface = new Map<string, number>();
  function closeList(): void {
    chosen = [];
    chooser.close();
  }
  function refreshList(): void {
    const options = chosen.flatMap(key => markers.filter(m => m.key === key));
    const area = options[0]?.callout.area;
    if (!area || options.length !== chosen.length || options.some(m => m.callout.area.id !== area.id)) {
      closeList();
      return;
    }
    find(chooser, 'h2').textContent = area.name;
    for (const [index, marker] of options.entries()) {
      const data = marker.callout;
      let button = list.querySelectorAll('button')[index];
      if (!button) {
        button = document.createElement('button');
        list.append(button);
      }
      const markup =
        icon(marker.symbol) + '<span>' + esc(data.name) + '</span>' + reading(data) + icon('arrow');
      if (button.innerHTML !== markup) button.innerHTML = markup;
      button.setAttribute('aria-label', marker.label);
      button.onclick = () => {
        // Close first so the device dialog returns focus to the room marker.
        closeList();
        marker.open();
      };
    }
  }
  // Keep the chosen room in sight. The browser still owns keyboard focus
  // and Escape, just as in a single device's dialog.
  function placeList(): void {
    const opener = nodes.get(chosen[0]);
    if (!opener || opener.button.hidden || opener.members.length < 2) return closeList();
    const rect = opener.button.getBoundingClientRect();
    const margin = 10;
    const right = innerWidth - chooser.offsetWidth - margin;
    const bottom = innerHeight - chooser.offsetHeight - margin;
    const top = rect.bottom <= bottom ? rect.bottom : rect.top - chooser.offsetHeight;
    chooser.style.left =
      Math.max(margin, Math.min(right, rect.left + (rect.width - chooser.offsetWidth) / 2)) + 'px';
    chooser.style.top = Math.max(margin, Math.min(bottom, top)) + 'px';
  }
  function activate(members: Anchor[]): void {
    if (members.length === 1) return members[0].marker.open();
    chosen = members.map(m => m.key);
    list.replaceChildren();
    refreshList();
    if (chosen.length) {
      chooser.showModal();
      placeList();
    }
  }
  function create(members: Anchor[]): MarkerNode {
    const button = el<HTMLButtonElement>(
      '<button class="scene-marker"><span class="marker-body"></span></button>',
    );
    const line = el('<i class="marker-line" aria-hidden="true"></i>');
    const node: MarkerNode = {button, line, members};
    button.onclick = () => activate(node.members);
    layer.append(button, line);
    return node;
  }

  // Picking tests the same visible meshes as a tap. Don't cast rays on every
  // animated charge pulse. Recheck after the view settles and walls slide away.
  function project(marker: SceneMarker, box: DOMRect, bounds: Point, inspect: boolean): Anchor | undefined {
    const {key, callout: data} = marker;
    const point = (at: Point, height: number): Point | null => {
      const p = ed.view.onPage(at, height);
      if (!p) return null;
      const x = p[0] - box.left;
      const y = p[1] - box.top;
      return x >= 0 && x <= bounds[0] && y >= 0 && y <= bounds[1] ? [x, y] : null;
    };
    const at = point(marker.at, marker.height);
    const samples = data.samples.map(sample => point(sample.at, sample.height));
    if (!at && !samples.some(Boolean)) return;
    if (inspect || !surface.has(key)) {
      const index = samples.findIndex(
        p => p && ed.view.pick(p[0] + box.left, p[1] + box.top)?.item === data.item,
      );
      surface.set(key, index);
    }
    const visible = samples[surface.get(key) ?? -1];
    const location = visible ?? point(data.area.at, data.area.height) ?? at;
    if (!location) return;
    return {
      marker,
      key,
      group: 'area:' + data.area.id,
      at: location,
      hidden: !visible,
    };
  }

  function place(source: 'frame' | 'markers' | 'settled'): void {
    if (!markers.length) return;
    const box = wrap.getBoundingClientRect();
    const bounds: Point = [box.width - coveredRight(), box.height];
    if (bounds[0] <= 0 || bounds[1] <= 0) return;
    const controls = protectControls(wrap, box);
    if (ed.saveView) {
      // The editor's toolbar floats over Preview, above the shadow root.
      const height = bounds[0] < 540 ? 100 : 44;
      controls.push({x: bounds[0] / 2, y: height / 2, width: bounds[0], height});
    }
    const current = JSON.stringify([ed.view.getView(), bounds, controls]);
    if (source === 'frame') {
      // A timer can see the new camera before the floor's meshes are drawn.
      // Only a rendered frame can confirm that this view was inspected.
      if (!afterBuild && current === signature) return;
      signature = current;
    }
    const now = performance.now();
    const inspect = source === 'settled' || (source === 'frame' && afterBuild) || now - checked >= RECHECK_MS;
    if (source === 'frame') afterBuild = false;
    if (inspect) checked = now;
    if (source !== 'settled') {
      clearTimeout(pending);
      pending = window.setTimeout(() => place('settled'), RECHECK_MS * 2);
    }
    const anchors: Anchor[] = [];
    for (const marker of markers) {
      const anchor = project(marker, box, bounds, inspect);
      if (anchor) anchors.push(anchor);
    }
    arrange(anchors, box, bounds, controls);
    if (chooser.open) placeList();
  }

  function arrange(
    anchors: Anchor[],
    box: DOMRect,
    bounds: Point,
    controls: MarkerRect[],
    compact = new Set<string>(),
  ): void {
    const groups = groupMarkers(anchors, grouped, compact);
    const priority = ({marker}: Anchor): number => Number(!!marker.callout.activity);
    groups.sort((a, b) => priority(b[0]) - priority(a[0]));
    const keep = new Set<string>();
    grouped = new Set();
    layer.style.setProperty('--marker-width', Math.floor(bounds[0] - 12) + 'px');
    const occupied = [...controls];
    for (const members of groups) {
      const {marker, hidden, key} = members[0];
      let at = members[0].at;
      const multiple = members.length > 1;
      if (multiple) {
        for (const member of members) grouped.add(member.key);
        const area = marker.callout.area;
        const centre = ed.view.onPage(area.at, area.height);
        if (
          centre &&
          centre[0] >= box.left &&
          centre[0] < box.left + bounds[0] &&
          centre[1] >= box.top &&
          centre[1] <= box.bottom
        )
          at = [centre[0] - box.left, centre[1] - box.top];
      }
      const node = nodes.get(key) ?? create(members);
      nodes.set(key, node);
      node.members = members;
      keep.add(key);
      const {button, line} = node;
      const kind = multiple || hidden ? 'area' : 'leader';
      const {label, html} = multiple
        ? groupContent(members)
        : {label: marker.label, html: content(members[0])};
      button.title = label;
      button.setAttribute('aria-label', label);
      button.dataset.kind = kind;
      if (html !== node.html) {
        find(button, '.marker-body').innerHTML = html;
        node.html = html;
      }
      button.hidden = false;
      const width = button.offsetWidth;
      const height = button.offsetHeight;
      const spot = placeMarker(at, kind, width, height, bounds, occupied, node.slot);
      if (!spot) {
        // Long names or controls can take the last slot even for distant
        // anchors. Retry with a single room label.
        const group = members[0].group;
        if (
          group &&
          !compact.has(group) &&
          groups.some(other => other !== members && other[0].group === group)
        ) {
          compact.add(group);
          return arrange(anchors, box, bounds, controls, compact);
        }
        button.hidden = line.hidden = true;
        continue;
      }
      occupied.push(spot);
      positionMarker(node, at, spot, kind === 'leader');
    }
    for (const key of nodes.keys()) if (!keep.has(key)) remove(key);
  }
  function remove(key: string): void {
    const node = nodes.get(key);
    if (!node) return;
    node.button.remove();
    node.line.remove();
    nodes.delete(key);
  }
  ed.view.onDrawn(() => place('frame'));
  return next => {
    const resize = !!ed.saveView && !!markers.length !== !!next.length;
    markers = next;
    afterBuild = next.length > 0;
    for (const key of surface.keys()) if (!next.some(marker => marker.key === key)) surface.delete(key);
    if (chooser.open) refreshList();
    if (!markers.length) {
      for (const key of nodes.keys()) remove(key);
      clearTimeout(pending);
      grouped.clear();
      surface.clear();
      signature = '';
    } else place('markers');
    if (resize) ed.insets3d?.();
  };
}
