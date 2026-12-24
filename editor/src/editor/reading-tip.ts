// The tip with a thing's reading over the 3D (look/thing-reading.ts): under the mouse, and for a moment after a tap. It
// follows its thing while the view flies, and the reading as it changes. It is a piece of the page: the 3D draws no frame
// for it. The thing itself is outlined in the 3D meanwhile (core/highlight.ts), also one with no reading to tell.
import {t} from '../i18n/i18n.ts';
import {valueText} from '../core/live-signal.ts';
import {isSmall, middleOf, readingThings, thingReading, thingsAt, tipPlace} from '../look/thing-reading.ts';
import type {ReadingThing, ScreenBox, ThingReading} from '../look/thing-reading.ts';
import {OWN_MODEL, yardItems} from '../core/yard.ts';
import type {HassEntityState} from '../core/types.ts';
import type {LookEditor} from './editor-types.ts';

/** How long the reading stays after a tap: read at a glance, also after the view has flown to the room. */
const TAPPED_MS = 4000;

export interface ReadingTips {
  /** The mouse is over this spot of the page; null: not over the 3D, or over something with a tip of its own. */
  hover(spot: [number, number] | null): void;
  /** A tap on this spot of the page: the thing there, if any, tells its reading. */
  tap(x: number, y: number): void;
  /** Something else has the tip now (a lamp): a thing tapped before gives way to it at once. */
  clear(): void;
}

interface SeenThing extends ReadingThing {
  box: ScreenBox;
}

const readingText = (reading: ThingReading): string => {
  if (reading === 'on') return t('On');
  if (reading === 'off') return t('Off');
  if (reading === 'silent') return t('No response');
  return valueText(reading);
};

/** What the tips need of the panel over the 3D (look.ts). */
export interface TipsPanel {
  /** The tip's element, over the canvas. */
  tip(): HTMLElement;
  /** Whether the view takes the mouse and taps now. */
  isAsked(): boolean;
  /** How much of the canvas's right side the panel covers, pixels. */
  coveredRight(): number;
}

export function readingTips(ed: Pick<LookEditor, 'plan' | 'view' | 'ha'>, panel: TipsPanel): ReadingTips {
  let hovered: string | null = null;
  let tapped: {id: string; until: number} | null = null;
  let mouse: [number, number] | null = null;
  let frame = 0;

  const stateOf = (entity: string): HassEntityState | null => ed.ha.entity(entity);

  /** The things that can tell something now, each with where it is on the canvas. */
  function thingsSeen(): SeenThing[] {
    if (!panel.isAsked()) return [];
    const plants = ed.view.outsideViewOn() ? ownPlants() : [];
    return [...readingThings(ed.plan.furniture, ed.plan), ...plants].flatMap(thing => {
      const box = ed.view.itemBox(thing.item);
      return box ? [{...thing, box}] : [];
    });
  }
  /** The user's own things on the plot. */
  function ownPlants(): ReadingThing[] {
    const entities = new Map(
      ed.plan.yard?.plants
        .filter(plant => plant.model === OWN_MODEL)
        .map(plant => ['yard:' + plant.id, plant.entity]),
    );
    return yardItems(ed.plan, stateOf).flatMap(item => {
      const entity = entities.get(item.id);
      return entity ? [{item, entity}] : [];
    });
  }

  /** The thing the eye sees at this spot of the page; one behind a wall is not found. */
  function thingAt(x: number, y: number): string | null {
    const canvas = ed.view.renderer?.domElement.getBoundingClientRect();
    if (!canvas) return null;
    const isThere = ({item, box}: SeenThing): boolean => {
      if (ed.view.isItemClearAt(item, x, y)) return true;
      if (!isSmall(box)) return false;
      const [middleX, middleY] = middleOf(box);
      return ed.view.isItemClearAt(item, canvas.left + middleX, canvas.top + middleY);
    };
    const found = thingsAt(thingsSeen(), x - canvas.left, y - canvas.top).find(isThere);
    return found?.item.id ?? null;
  }

  /** The name the user gave the thing, else its device's. */
  function nameOf({item, entity}: ReadingThing): string {
    const device = ed.ha.devices?.().find(known => known.entity === entity);
    return item.name || device?.name || stateOf(entity)?.attributes.friendly_name || '';
  }

  function wantFrame(): void {
    if (!frame) frame = requestAnimationFrame(place);
  }
  function place(now: number): void {
    frame = 0;
    if (mouse) {
      hovered = thingAt(...mouse);
      mouse = null;
    }
    if (tapped && now > tapped.until) tapped = null;
    const id = hovered ?? tapped?.id ?? null;
    ed.view.setHighlight('item', id);
    const thing = id ? thingsSeen().find(({item}) => item.id === id) : undefined;
    const reading = thing ? thingReading(thing, stateOf(thing.entity)) : null;
    const element = panel.tip();
    element.hidden = !reading;
    if (!thing || !reading) {
      // out of the picture while the view flies to it: it may still come
      if (tapped) wantFrame();
      return;
    }
    show(element, thing, reading);
    wantFrame();
  }
  function show(element: HTMLElement, thing: SeenThing, reading: ThingReading): void {
    const [number, name] = element.children;
    const text = readingText(reading);
    const label = nameOf(thing);
    if (number.textContent !== text) number.textContent = text;
    if (name.textContent !== label) name.textContent = label;
    element.classList.toggle('no-number', typeof reading === 'string');
    const canvas = ed.view.renderer!.domElement.getBoundingClientRect(); // a thing seen has a canvas
    const parent = element.parentElement!.getBoundingClientRect(); // the panel's markup: smaller than the canvas
    const [left, top] = tipPlace(
      thing.box,
      {width: element.offsetWidth, height: element.offsetHeight},
      {width: canvas.width - panel.coveredRight(), height: canvas.height},
    );
    element.style.transform = `translate(${(left + canvas.left - parent.left).toFixed(1)}px,${(top + canvas.top - parent.top).toFixed(1)}px)`;
  }

  return {
    clear() {
      if (!hovered && !tapped && !mouse) return;
      hovered = tapped = mouse = null;
      wantFrame();
    },
    hover(spot) {
      if (!spot && !hovered && !mouse) return;
      mouse = spot;
      if (!spot) hovered = null;
      wantFrame();
    },
    tap(x, y) {
      const id = thingAt(x, y);
      tapped = id ? {id, until: performance.now() + TAPPED_MS} : null;
      wantFrame();
    },
  };
}
