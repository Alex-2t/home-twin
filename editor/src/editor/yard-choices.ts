import {drawThumbnails} from '../core/furniture3d.ts';
import {CAR_COLORS} from '../core/catalog.ts';
import type {GardenGroup} from '../core/yard.ts';
import {fences, gates, surfaces, gardenGroups, plantModel, yardModels} from '../core/yard.ts';
import {customKey, inGardenGroup} from '../core/custom-models.ts';
import {t} from '../i18n/i18n.ts';
import {customPicture} from './custom-models.ts';
import {addModelTile, waitingTile, withPen} from './custom-tiles.ts';
import {el, esc} from './ui.ts';
import {icon} from './icons.ts';
import type {Point, YardGate, YardPlant} from '../core/types.ts';
import type {Editor} from './editor-types.ts';
import type {ListDrag} from './list-drag.ts';
import type {ModelPlace} from './custom-model-dialog.ts';

const gatePictures: Record<string, string> = {
  slide: '<path d="M5 25h46M5 13h27v12H5zM11 13v12m7-12v12m7-12v12M23 7h21l-4-4m4 4-4 4"/>',
  swing: '<path d="M4 10v16m48-16v16M5 14l18 4v10L5 24zm46 0-18 4v10l18-4zM22 7H9l4-4M34 7h13l-4-4"/>',
  wicket: '<path d="M15 5v22m26-22v22M15 9h26v16H15zm6 0v16m6-16v16m6-16v16m3-9h3"/>',
  boom: '<path d="M7 26V13h7v13zM14 13l34-10 1 4-35 10M4 26h13m5-15-1 4m9-7-1 4m9-6-1 4"/>',
};

type Choices = 'surface' | 'fence' | 'gate' | GardenGroup;
const pictures = new Map<string, string>();
const requested = new Set<GardenGroup>();

// The plot needs just the garden models, even when the furniture catalogue hasn't been opened.
function loadGroup(ed: Editor, group: GardenGroup): void {
  if (requested.has(group)) return;
  requested.add(group);
  const missing = gardenGroups[group].filter(id => !ed.thumbs?.[id]).map(id => yardModels.get(id)!);
  if (!missing.length) return;
  drawThumbnails(
    missing.map(({id, w, d, h}) => ({key: id, model: id, w, d, h})),
    (key, picture) => {
      pictures.set(key, picture);
      for (const image of document.querySelectorAll<HTMLImageElement>(
        `#yard-editor [data-choice="${CSS.escape(key)}"] img`,
      ))
        image.src = picture;
    },
  );
}

/** A garden model's picture; none: not drawn yet. */
export const yardPicture = (ed: Editor, key: string): string | undefined =>
  pictures.get(key) ?? ed.thumbs?.[key];

/** A garden's group with the user's own models in it (custom-models.ts); place: where a new one is asked for. */
function ownTiles(
  ed: Editor,
  group: GardenGroup,
  place: ModelPlace,
  tileOf: (key: string, label: string, image: HTMLImageElement) => HTMLElement,
): HTMLElement[] {
  const models = ed.customModels;
  if (!models) return [];
  models.open();
  const tiles: HTMLElement[] = [addModelTile(models, place)];
  for (const model of models.list()) {
    if (!inGardenGroup(model, group)) continue;
    if (!model.parts) tiles.push(waitingTile(models, model, place));
    else {
      const tile = tileOf(customKey(model), model.name, customPicture(models, model.id));
      tiles.push(withPen(models, model, place, tile));
    }
  }
  return tiles;
}

/** What yardChoices is given besides the kind of its tiles and what a click does. */
interface ChoiceOptions {
  /** The tiles are also dragged to where they go. */
  drag?: ListDrag<string>;
  /** Where a model of the user's own is asked for from here, and goes. */
  own?: ModelPlace;
}

export function yardChoices(
  ed: Editor,
  kind: Choices,
  current: string,
  choose: (key: string) => void,
  {drag, own}: ChoiceOptions = {},
): HTMLElement {
  const grid = el(`<div class="yard-choices" data-kind="${kind}"></div>`);
  const choices: Record<string, string> =
    kind === 'surface'
      ? surfaces
      : kind === 'fence'
        ? fences
        : kind === 'gate'
          ? gates
          : Object.fromEntries(gardenGroups[kind].map(id => [id, yardModels.get(id)!.name]));
  const garden = kind !== 'surface' && kind !== 'fence' && kind !== 'gate';
  if (garden) loadGroup(ed, kind);
  const makeTile = (key: string, label: string, picture: Element): HTMLButtonElement => {
    const active = key === current;
    const tile = el<HTMLButtonElement>(
      `<button type="button" data-choice="${esc(key)}" aria-pressed="${active}"><span>${esc(label)}</span></button>`,
    );
    tile.prepend(picture);
    if (active) tile.insertAdjacentHTML('beforeend', icon('check', 14, 'yard-tick'));
    tile.onclick = () => {
      if (!drag?.endsDrag()) choose(key);
    };
    if (drag) {
      tile.classList.add('draggable');
      tile.onpointerdown = event => drag.press(key, event);
    }
    return tile;
  };
  const pictureOf = (key: string): Element => {
    if (garden) {
      const image = new Image();
      image.alt = '';
      image.draggable = false;
      const picture = yardPicture(ed, key);
      if (picture) image.src = picture;
      return image;
    }
    if (kind !== 'gate') return el('<span class="yard-sample"></span>');
    return el(
      `<span class="yard-sample"><svg aria-hidden="true" width="56" height="32" viewBox="0 0 56 32" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none">${gatePictures[key]}</svg></span>`,
    );
  };
  if (garden && own) grid.append(...ownTiles(ed, kind, own, makeTile));
  for (const [key, label] of Object.entries(choices))
    grid.append(makeTile(key, garden ? label : t(label), pictureOf(key)));
  return grid;
}

// Draw the travel of the gate in the fence's local coordinates. Keep the number
// upright and on the opposite side of the fence from the opening arc.
export function gateDrawing(
  gate: YardGate,
  index: number,
  start: Point,
  end: Point,
  unit: number,
  inward: number,
  colour: string,
): string {
  const angle = Math.atan2(start[1] - end[1], end[0] - start[0]);
  const x = (start[0] + end[0]) / 2;
  const y = -(start[1] + end[1]) / 2;
  const half = gate.width / (2 * unit);
  const direction = gate.reverse ? -1 : 1;
  const swing = gate.kind === 'swing' || gate.kind === 'wicket';
  const side = inward * (swing ? direction : 1);
  const badge = 21 * side;
  const line = `M${-half} 0H${half}`;
  let symbol: string;
  if (swing) {
    const radius = gate.kind === 'wicket' ? half * 2 : half;
    const leaf = `<path d="M${-half} 0v${radius}" stroke-width="3"/><path d="M${-half + radius} 0a${radius} ${radius} 0 0 1 ${-radius} ${radius}" stroke-dasharray="3 3"/>`;
    symbol = gate.kind === 'wicket' ? leaf : leaf + `<g transform="scale(-1 1)">${leaf}</g>`;
  } else if (gate.kind === 'boom') {
    symbol = `<path d="${line}" stroke="#fff" stroke-width="6"/><path d="${line}" stroke="#dd404b" stroke-width="6" stroke-dasharray="6 6"/><circle cx="${-direction * half}" r="5" fill="#29344a"/>`;
  } else {
    const tip = Math.max(7, half - 4);
    symbol = `<path transform="scale(${direction} 1)" d="M${-tip} 0H${tip}l-4 3m4-3-4-3" stroke="#172036"/>`;
  }
  return `<g data-gate="${index}" transform="translate(${x} ${y}) scale(${unit})">
    <g transform="rotate(${(angle * 180) / Math.PI}) scale(1 ${-side})" fill="none" stroke="${colour}" stroke-width="2" stroke-linejoin="round">
      <path d="${line}" stroke="transparent" stroke-width="24"/>
      <path d="${line}" stroke="#29344a" stroke-width="15"/>
      <path d="${line}" stroke-width="11"/>${symbol}
    </g>
    <g transform="translate(${-Math.sin(angle) * badge} ${Math.cos(angle) * badge})">
      <circle r="11" fill="${colour}" stroke="#29344a" stroke-width="2"/>
      <text text-anchor="middle" y="4" font-size="12" font-weight="bold" fill="#172036">${index + 1}</text>
    </g>
  </g>`;
}

// Use the actual width, depth and rotation of structures and furniture on the plan.
export function gardenDrawing(item: YardPlant, index: number, unit: number, stroke: string): string {
  const entry = plantModel(item);
  const transform = `translate(${item.point[0]} ${-item.point[1]}) rotate(${-item.rotation})`;
  const width = (entry?.w ?? 1) * item.scale;
  const depth = (entry?.d ?? 1) * item.scale;
  const water = ['pool', 'roundPool', 'spa'].includes(item.model);
  const frame = `<g data-plant="${index}" transform="${transform}"><title>${esc(entry?.name ?? item.model)}</title>`;
  if (!entry || (entry.round === true && !water)) {
    const colour =
      item.model === 'fountain'
        ? '#77d2d9'
        : item.model === 'acer'
          ? '#b45647'
          : item.model === 'magnolia'
            ? '#efd4e6'
            : '#285d46';
    const radius = Math.max(unit * 7, width / 2);
    return (
      frame +
      `<circle r="${radius}" fill="${colour}" stroke="${stroke}" stroke-width="${unit * 2}"/><circle r="${radius * 0.53}" fill="#ffffff25"/></g>`
    );
  }
  const roof = ['garage', 'carport', 'pergola', 'gazebo'].includes(item.model);
  const fill = water
    ? '#41afcb'
    : roof
      ? '#536576'
      : item.model === 'hedge'
        ? '#285d46'
        : ['boulders', 'path'].includes(item.model)
          ? '#a7a899'
          : '#ae8055';
  const radius = item.model === 'roundPool' ? width / 2 : Math.min(width, depth) * 0.09;
  let shape = `<rect x="${-width / 2}" y="${-depth / 2}" width="${width}" height="${depth}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${unit * 2}"/>`;
  if (item.model === 'car') {
    const paint = '#' + CAR_COLORS[entry?.color ?? 'navy'][1].toString(16).padStart(6, '0');
    const cabin =
      item.v === 'pickup'
        ? `<rect x="-.4" y="-.45" width=".8" height=".29" fill="#252b33"/>
         <path d="M-.38 -.11H.38L.42 .26H-.42Z" fill="#152c43"/>
         <rect x="-.36" y="-.075" width=".72" height=".22" rx=".04" fill="${paint}"/>`
        : `<path d="M-.38 -.29H.38L.42 .26H-.42Z" fill="#152c43"/>
         <rect x="-.35" y="-.18" width=".7" height=".33" rx=".06" fill="#6087aa"/>`;
    return (
      frame +
      `<g transform="scale(${width} ${depth})" stroke="${stroke}" stroke-width="0.025">
      <rect x="-.5" y="-.5" width="1" height="1" rx=".18" ry=".1" fill="${paint}"/>
      ${cabin}
      <path d="M-.36 .45h.17m.38 0h.17" stroke="white" stroke-width=".04"/></g></g>`
    );
  }
  if (water) {
    shape += `<rect x="${-width * 0.445}" y="${-depth * 0.43}" width="${width * 0.89}" height="${depth * 0.86}" rx="${radius}" fill="none" stroke="#d1f9ff" stroke-width="${unit * 1.5}"/>`;
  } else if (roof) {
    shape += `<path d="M${-width / 2} ${-depth / 2}L${width / 2} ${depth / 2}M${-width / 2} ${depth / 2}L${width / 2} ${-depth / 2}" stroke="#ffffff78" stroke-width="${unit}"/>`;
  } else {
    for (const offset of [-0.23, 0.23])
      shape += `<path d="M${-width * 0.43} ${depth * offset}h${width * 0.86}" stroke="#ffffff78" stroke-width="${unit}"/>`;
  }
  return (
    frame +
    shape +
    `<rect x="${-width / 2}" y="${-depth / 2}" width="${width}" height="${depth}" rx="${radius}" fill="none" stroke="transparent" stroke-width="${unit * 8}"/></g>`
  );
}
