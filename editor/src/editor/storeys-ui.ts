import {siteRoof} from '../core/buildings.ts';
import {buildingPicker} from './building-picker.ts';
// The floors of a home of several (D-145), in the editor: a stack of floor buttons at the right of the plan, the top floor at
// the top (as a lift's buttons and indoor maps list them), each with the home drawn small and its own floor filled
// (icons.ts floorGlyph); on a phone only those drawings. A tap shows that floor, a tap on the one shown opens its menu
// (rename, its Home Assistant floor, move it, remove it). "Add a floor" (the dashed place on top of the stack, or the file
// menu for a home of one floor) shows the floors with a place over the top one and one under the lowest, and asks its name.
// A new plan drawn from scratch or traced over a photo asks how many floors the home has together with its area
// (flows.ts askArea, makeFloors here); each floor is then set up in turn, the next one offered when one is done. Names and
// order come from Home Assistant's floors when it has some.

import {N, t} from '../i18n/i18n.ts';
import {
  MOST_STOREYS,
  addStorey,
  haFloorAt,
  haFloorOrder,
  hasStoreys,
  nextLevel,
  removeStorey,
  shownStorey,
  storeyNext,
  storeyOutline,
  storeyRooms,
  storeysOf,
  withStoreyFacts,
  withStoreyShown,
} from '../core/storeys.ts';
import type {FloorNaming} from '../core/floor-build.ts';
import type {HaFloor, Plan, StoreyFacts, WizardProgress} from '../core/types.ts';
import type {BannerButton, Editor} from './editor-types.ts';
import {switchWithFeedback} from './view-switch.ts';
import {floorGlyph} from './floor-glyph.ts';
import {icon} from './icons.ts';
import {holdFocus} from './keyboard.ts';
import {el, esc, find} from './ui.ts';
import {setupStepOf} from './wizard-state.ts';

/** A floor's usual name by its level, where Home Assistant names none. English counts floors from the ground one up. */
const LEVEL_NAMES: Record<number, string> = {
  [-1]: N('Basement'),
  0: N('Ground floor'),
  1: N('Floor 2'),
  2: N('Floor 3'),
  3: N('Floor 4'),
  4: N('Floor 5'),
  5: N('Floor 6'),
};

/** A home of just a ground floor and one over it: the names people give those two. */
const PAIR_NAMES: Record<number, string> = {
  0: N('Downstairs'),
  1: N('Upstairs'),
};

/**
 * The name a floor at this level gets: Home Assistant's floor that stands there (by its place in Home Assistant's order,
 * core/storeys.ts haFloorAt), else the usual one; `pair` for a home of a ground floor and one floor over it.
 */
export function levelName(level: number, floors: HaFloor[], pair = false): {name: string; haFloor?: string} {
  const ha = haFloorAt(floors, level);
  if (ha) return {name: ha.name, haFloor: ha.floor_id};
  if (pair && PAIR_NAMES[level]) return {name: t(PAIR_NAMES[level])};
  return {name: t(LEVEL_NAMES[level] ?? N('Floor {0}'), level + 1)};
}

/** Home Assistant's floors, or none (demo data, an older HA). */
const haFloors = (ed: Editor): HaFloor[] => ed.ha.floors?.() ?? [];

/**
 * The names of the floors an AI build found on one sheet (core/floor-build.ts withSheetFloors): Home Assistant's floor at
 * that level when it has one (its areas are then that floor's), else the label written on the sheet, else the usual name.
 */
export function sheetFloorNaming(ed: Editor): FloorNaming {
  const floors = haFloors(ed);
  return (level, label) => {
    const ha = haFloorAt(floors, level);
    if (ha) return {name: ha.name, haFloor: ha.floor_id};
    if (label.trim()) return {name: sheetLabel(label)};
    return levelName(level, floors);
  };
}

/**
 * A floor's label as written on a sheet, for its name: one in capitals ("FLOOR 1", "GROUND FLOOR") as a name is written
 * ("Floor 1", "Ground floor"); any other kept as it is (Clarkston on staging, 2026-12-12: "FLOOR 1" on every screen).
 */
export function sheetLabel(label: string): string {
  const trimmed = label.trim();
  const shouting = trimmed !== trimmed.toLowerCase() && trimmed === trimmed.toUpperCase();
  if (!shouting) return trimmed;
  const lower = trimmed.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** A floor's short label on its button: its name, cut to fit. */
function shortName(name: string): string {
  return name.length > 14 ? name.slice(0, 13) + '…' : name;
}

/** The floors a new home is given: how many from the ground up, and whether Home Assistant's basement comes too. */
export interface FloorPick {
  count: number;
  basement: boolean;
}

/** What "how many floors" starts from: Home Assistant's floors when it has some, else one floor. */
export function suggestedFloors(ed: Editor): FloorPick & {haBasement: string | null} {
  const order = haFloorOrder(haFloors(ed));
  // floors with no level in Home Assistant count too: they are floors of this home, only their place is not known
  const count = Math.min(4, Math.max(1, order.above.length + order.unplaced.length));
  const basement = order.below[0] ?? null;
  return {count, basement: basement !== null, haBasement: basement?.name ?? null};
}

/** The names of the floors a pick makes, the top one first (as the floor stack lists them). */
export function pickedFloorNames(ed: Editor, pick: FloorPick): string[] {
  const floors = haFloors(ed);
  const pair = pick.count === 2 && !pick.basement;
  const names: string[] = [];
  for (let level = pick.count - 1; level >= 0; level--) names.push(levelName(level, floors, pair).name);
  if (pick.basement) names.push(levelName(-1, floors).name);
  return names;
}

/**
 * A new home's floors made (D-145): asked with its area, before its first outline. A home of several gets its floors named
 * (from Home Assistant's when it has them) and the ground floor shown; one floor with no basement stays a plan of one floor.
 */
export function makeFloors(ed: Editor, pick: FloorPick): void {
  if (pick.count < 2 && !pick.basement) return;
  const floors = haFloors(ed);
  const pair = pick.count === 2 && !pick.basement;
  const first = {level: 0, ...levelName(0, floors, pair)};
  let plan: Plan = ed.plan;
  for (let level = 1; level < pick.count; level++) {
    plan = addStorey(plan, {level, ...levelName(level, floors, pair)}, {first}).plan;
  }
  if (pick.basement) plan = addStorey(plan, {level: -1, ...levelName(-1, floors)}, {first}).plan;
  ed.changeStoreys(plan);
}

/** The floor switcher's controls the rest of the editor uses. */
export interface StoreyUi {
  /** Draws the switcher again (the floors, or the floor shown, changed). */
  render(): void;
  /** Opens "Add a floor". */
  askAdd(): void;
  /** Shows a floor and goes on with its setup: its start when nothing is on it yet, else its first step not passed (the setup's "Next floor"). */
  setUp(id: string): void;
  /** Back from the AI build's page on a floor still empty: how to start it is asked again. */
  askIfEmpty(): void;
}

/** The floor switcher and its dialogs (see the top of the file); render() draws it again after the floors changed. */
export function storeySwitcher(ed: Editor): StoreyUi {
  const stack = el('<div id="storeys" class="fl storeys glass" hidden></div>');
  const tabs = el(`<div class="storey-list" role="tablist" aria-label="${esc(t('Floors'))}"></div>`);
  stack.append(tabs);
  const wait = el('<div class="storey-wait" role="status" hidden><span><i></i><b></b></span></div>');
  find(document, '#work').append(stack, wait);
  const showBuildings = buildingPicker(ed, stack);
  let interior: Editor['mode']['id'] = 'rooms';
  let menu: HTMLElement | null = null;

  const closeMenu = (): void => {
    menu?.remove();
    menu = null;
  };

  let lastMarkup = '';
  function render(): void {
    const {multiple, active: building} = ed.buildings;
    const floors = ed.buildings.floorChoices(ed.plan);
    const several = floors.length > 0;
    stack.hidden = !several && !multiple;
    tabs.hidden = !several;
    document.body.classList.toggle('has-storeys', several);
    const outside = ed.mode.id === 'outside';
    if (!outside) interior = ed.mode.id;
    const shown = shownStorey(ed.plan);
    showBuildings(several ? (outside ? t('Outside') : shown.name) : '');
    const exterior = several && (multiple || !!siteRoof(ed.plan) || !!ed.island?.enabled);
    // Adding or removing a level here changes every building sharing it.
    // A building has its own Add a floor action under Walls and floors.
    // A single home keeps its dashed slot above the floors. With buildings the labelled
    // action goes below the floors, away from the building choices.
    const addSlot =
      !building && several && floors.length < MOST_STOREYS
        ? `<button type="button" class="storey-add" data-a="add" title="${esc(t('Add a floor'))}" aria-label="${esc(t('Add a floor'))}">${icon('plus', 14)}${multiple ? esc(t('Add a floor')) : ''}</button>`
        : '';
    const label = esc(t('Outside'));
    const outsideTab = exterior
      ? `<button type="button" role="tab" data-a="outside" aria-selected="${outside}" aria-label="${label}" title="${label}">${floorGlyph(floors.length, 'outside', floors.filter(f => f.level < 0).length, 18)}<span class="storey-name" data-name="${label}">${label}</span></button>`
      : '';
    const basements = floors.filter(floor => floor.level < 0).length;
    const buttons = floors.map((floor, index) => {
      const isShown = !(exterior && outside) && floor.id === shown.id;
      const name = floor.name;
      const text = esc(multiple ? name : shortName(name));
      const title = isShown && !building ? t('Rename, move or remove this floor') : name;
      return (
        `<button type="button" role="tab" data-storey="${esc(floor.id)}" aria-selected="${isShown}" aria-label="${esc(name)}" title="${esc(title)}">` +
        `${floorGlyph(floors.length, index, basements, 18)}` +
        `<span class="storey-name" data-name="${text}">${text}</span>` +
        (building ? '</button>' : `<span class="storey-more">${icon('more', 14)}</span></button>`)
      );
    });
    const levels = outsideTab + buttons.join('');
    const markup = multiple ? levels + addSlot : addSlot + levels;
    if (markup !== lastMarkup) {
      closeMenu();
      tabs.innerHTML = markup;
      lastMarkup = markup;
    }
    const rows = [floors.length, exterior, !!addSlot, multiple ? ed.buildings.all.length : 0].join('-');
    // the stack's height changed (a floor added or taken away), or it has just appeared: it is placed again
    if (stack.dataset.count !== rows) {
      stack.dataset.count = rows;
      ed.placeFloats?.();
    }
  }

  tabs.addEventListener('click', e => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!button || !wait.hidden) return;
    if (button.dataset.a === 'add') return askAdd();
    const outside = button.dataset.a === 'outside';
    const id = button.dataset.storey;
    if (!id && !outside) return;
    if (button.getAttribute('aria-selected') === 'true') {
      if (id && hasStoreys(ed.plan) && !ed.buildings.active) openMenu(button, id);
      return;
    }
    closeMenu();
    const plan = ed.plan;
    const mode = ed.mode;
    switchWithFeedback(ed, wait, button.getAttribute('aria-label') ?? '', () => {
      if (ed.plan !== plan || ed.mode !== mode || ed.look()) return;
      if (outside) {
        ed.setMode('outside');
        if (ed.mode.id === 'outside') ed.setMain('3d');
      } else if (id) {
        const setupBefore = ed.wizard.get(ed.plan.id);
        if (ed.mode.id === 'outside') ed.setMode(interior);
        if (id !== shownStorey(ed.plan).id) ed.showStorey(id);
        offerNext();
        goOnWithSetup(setupBefore);
      }
    });
  });

  /**
   * The guided setup goes on over a change of floor (the owner, 2026-12-12: the step's card and its hint were on one floor
   * only, and on the other it was unclear how to go on). Each floor keeps its own place in the setup (D-145); a floor with
   * rooms and no place of its own takes the step the floor before was on. Its step is then shown, in its mode.
   */
  function goOnWithSetup(before: WizardProgress | null): void {
    if (!before || !ed.plan.rooms.length || ed.modes.rooms.linkingOnly()) return;
    // this floor's own step is already on the card
    if (ed.stepNow()) return;
    const own = ed.wizard.get(ed.plan.id);
    const progress = own ?? before;
    if (progress.fin) return ed.path.finale();
    if (progress.askDev) return ed.path.askDevices();
    if (progress.ask) return ed.path.ask();
    ed.path.go(setupStepOf(progress));
  }

  /** On a floor with nothing on it yet: the setup starts on it (its outline, from the floor below when there is one). */
  function offerNext(): void {
    if (ed.plan.rooms.length) return;
    // a floor's setup starts on the plan, whichever screen the editor was on
    ed.setMode('rooms');
    startFloor();
  }

  // The AI build is found after the question was asked (a reload on an empty floor): asked again, now with "Build with AI".
  ed.askFloorStartAgain = () => {
    const asked = t('How do you start {0}?', shownStorey(ed.plan).name);
    const shownText = document.querySelector('#banner > span')?.textContent;
    if (!ed.plan.rooms.length && shownText === asked) startFloor();
  };

  // "Back" on the outline step of an empty floor over a drawn one: the step is left as it is, nothing drawn is kept, and the
  // floor's question comes again (the owner, 2026-12-11: "Draw it", then Back, and the question was gone; he had changed his
  // mind and wanted to upload a plan). The first floor of a home is not such a floor: its Back is the area, as before.
  ed.backToFloorStart = () => {
    if (!hasStoreys(ed.plan) || ed.plan.rooms.length) return false;
    const next = storeyNext(ed.plan, shownStorey(ed.plan).id);
    if (!next || !storeyRooms(ed.plan, next.id).length) return false;
    ed.capture = null;
    ed.modes.rooms.wizardAt(null);
    ed.step(null);
    ed.setTool('select');
    ed.v.cv.style.cursor = '';
    ed.draw();
    startFloor();
    return true;
  };

  /** The setup on the floor shown, which is empty: the floor below's outline offered, else its own outline drawn. */
  function startFloor(): void {
    // the floor it is drawn over: the one under it, or for a basement the one over it
    const below = storeyNext(ed.plan, shownStorey(ed.plan).id);
    const outline = below ? storeyOutline(storeyRooms(ed.plan, below.id)) : null;
    // The floor next to it was traced from a photo: this floor is often on that same sheet. Looked up now, so the answer
    // is there by the time "Upload a plan" is pressed (a file dialog opens only right on the press).
    let sheet = false;
    if (below) {
      void ed.photoOf?.(below.id).then(found => {
        sheet = found !== null;
      });
    }
    const question = t('How do you start {0}?', shownStorey(ed.plan).name);
    // its own plan: a photo of it, traced as the first floor was
    const upload: BannerButton = [
      t('Upload a plan'),
      () => {
        if (!sheet || !below) {
          ed.banner();
          ed.flows.pickStoreyPlan();
          return;
        }
        ed.banner(t('Is it on the same picture as {0}?', below.name), [
          [t('Back'), () => startFloor()],
          [
            t('Another file'),
            () => {
              ed.banner();
              ed.flows.pickStoreyPlan();
            },
          ],
          [
            t('The same picture'),
            () => {
              ed.banner();
              void ed.flows.useSheetOf(below.id);
            },
            true,
          ],
        ]);
      },
    ];
    const draw: BannerButton = [
      t('Draw it'),
      () => {
        ed.banner();
        ed.path.resume();
      },
    ];
    // where the AI build is: the floor built from its own plan and a walk through it, the other floors left as they are
    const shown = shownStorey(ed.plan).id;
    const ai: BannerButton[] = ed.buildFloorWithAi
      ? [[t('Build with AI'), () => ed.buildFloorWithAi?.(shown)]]
      : [];
    // the question stands at the bottom: the plan at its automatic fit makes room for it
    const fitAbove = (): void => {
      if (ed.v.fitted) ed.fit(undefined, {card: true});
    };
    if (!outline || !below) {
      ed.banner(question, [upload, ...ai, [draw[0], draw[1], true]]);
      fitAbove();
      return;
    }
    ed.banner(question, [
      upload,
      ...ai,
      draw,
      [
        t('Outline of {0}', below.name),
        () => {
          ed.banner();
          ed.plan.rooms = [{id: 'r1', name: '', polygon: outline}];
          ed.plan.onboarding = {steps: {...(ed.plan.onboarding?.steps ?? {}), rect: 'confirmed'}};
          ed.commit();
          ed.fit();
          ed.path.resume();
        },
        true,
      ],
    ]);
    fitAbove();
  }

  /** The menu of the floor shown: its name, its Home Assistant floor, remove it. */
  function openMenu(anchor: HTMLElement, id: string): void {
    closeMenu();
    const facts = storeysOf(ed.plan).find(floor => floor.id === id) as StoreyFacts;
    const floors = haFloors(ed);
    const options = floors
      .map(
        floor =>
          `<option value="${esc(floor.floor_id)}"${floor.floor_id === facts.haFloor ? ' selected' : ''}>${esc(floor.name)}</option>`,
      )
      .join('');
    menu = el(`<div class="menu glass storey-menu">
      <label class="menu-row"><span>${esc(t('Name'))}</span><input data-a="name" value="${esc(facts.name)}" maxlength="40"></label>
      ${floors.length ? `<label class="menu-row"><span>${esc(t('Home Assistant floor'))}</span><select data-a="ha"><option value="">${esc(t('None'))}</option>${options}</select></label>` : ''}
      <hr>${ed.buildFloorWithAi ? `<button data-a="ai">${icon('sparkles', 15)}${esc(t('Build this floor with AI'))}</button>` : ''}
      ${ed.plan.rooms.length ? `<button data-a="move">${icon('move', 15)}${esc(t('Move this floor'))}</button>` : ''}
      <button data-a="remove">${icon('trash', 15)}${esc(t('Remove this floor'))}</button></div>`);
    find(document, '#work').append(menu);
    const box = anchor.getBoundingClientRect();
    const stackBox = stack.getBoundingClientRect();
    // to the left of the stack, a gap from its edge (not the button's, which sits inside it), its first row level with the
    // floor's button; kept on the screen
    const phone = ed.buildings.multiple && innerWidth <= 760;
    menu.style.right = phone ? '12px' : `${innerWidth - stackBox.left + 8}px`;
    const menuTop = phone ? 66 : box.top - 6;
    const lowest = innerHeight - menu.offsetHeight - 12;
    menu.style.top = `${Math.max(12, Math.min(menuTop, lowest))}px`;
    const name = find<HTMLInputElement>(menu, '[data-a=name]');
    name.onchange = () => {
      const value = name.value.trim();
      if (value) ed.changeStoreys(withStoreyFacts(ed.plan, id, {name: value}));
    };
    const ha = menu.querySelector<HTMLSelectElement>('[data-a=ha]');
    if (ha)
      ha.onchange = () => ed.changeStoreys(withStoreyFacts(ed.plan, id, {haFloor: ha.value || undefined}));
    const ai = menu.querySelector<HTMLButtonElement>('[data-a=ai]');
    if (ai)
      ai.onclick = () => {
        closeMenu();
        ed.buildFloorWithAi?.(id);
      };
    const move = menu.querySelector<HTMLButtonElement>('[data-a=move]');
    if (move)
      move.onclick = () => {
        closeMenu();
        ed.flows.moveFloor();
      };
    find(menu, '[data-a=remove]').onclick = () => {
      closeMenu();
      const empty = !ed.plan.rooms.length && !ed.plan.furniture.length;
      const remove = (): void => {
        ed.banner();
        ed.changeStoreys(removeStorey(ed.plan, id));
      };
      if (empty) return remove();
      ed.banner(t('Remove {0} with everything on it?', facts.name), [
        [t('Cancel'), () => ed.banner()],
        [t('Delete'), remove, true],
      ]);
    };
    setTimeout(() => addEventListener('pointerdown', outside, true));
    function outside(e: PointerEvent): void {
      if (menu?.contains(e.target as Node) || anchor.contains(e.target as Node)) return;
      removeEventListener('pointerdown', outside, true);
      closeMenu();
    }
  }

  /**
   * "Add a floor": the home's floors listed top first, with a dashed place over the top one and one under the lowest (a
   * basement); the place picked shows the new floor in the home drawn small. Its name (Home Assistant's floor that stands
   * there, else the usual one) can be changed. The new floor is then started as any floor still to set up.
   */
  function askAdd(): void {
    closeMenu();
    if (storeysOf(ed.plan).length >= MOST_STOREYS) return;
    const floors = haFloors(ed);
    // a home of one floor given a floor over it becomes "downstairs" and "upstairs"
    const pairAfter = (level: number): boolean => !hasStoreys(ed.plan) && level === 1;
    const box =
      el(`<div class="keys storey-ask"><form class="keys-box glass storey-box" role="dialog" aria-labelledby="storey-add-title">
      <b id="storey-add-title">${esc(t('Add a floor'))}</b>
      <div class="storey-slots" role="radiogroup" aria-label="${esc(t('Floors'))}"></div>
      <label class="storey-field"><span>${esc(t('Name'))}</span><input data-a="name" maxlength="40"></label>
      <div class="area-btns"><button type="button" class="soft" data-a="cancel">${esc(t('Cancel'))}</button><button class="primary">${esc(t('Add'))}</button></div></form></div>`);
    document.body.append(box);
    const name = find<HTMLInputElement>(box, '[data-a=name]');
    const slots = find(box, '.storey-slots');
    let below = false;
    // The home as it will be: the floors it has, the new one over them or under them. A home of one floor shows its floor by
    // the name it is about to get (a ground floor given one over it is "Downstairs").
    const drawSlots = (): void => {
      const level = nextLevel(ed.plan, below);
      const present = storeysOf(ed.plan).map(floor => ({
        name: hasStoreys(ed.plan) ? floor.name : levelName(0, floors, pairAfter(level)).name,
        level: floor.level,
      }));
      const count = present.length + 1;
      const basements = present.filter(floor => floor.level < 0).length + (level < 0 ? 1 : 0);
      const slot = (where: 'up' | 'down', at: number): string => {
        const picked = below === (where === 'down');
        const label = where === 'up' ? t('Above') : t('Basement');
        const drawing = picked ? floorGlyph(count, at, basements, 22) : icon('plus', 14);
        return `<button type="button" class="storey-slot" role="radio" data-where="${where}" aria-checked="${picked}">${drawing}<span>${esc(picked ? name.value || label : label)}</span></button>`;
      };
      const rows = present.map((floor, index) => {
        const at = below ? index : index + 1;
        return `<div class="storey-slot-floor">${floorGlyph(count, at, basements, 22)}<span>${esc(floor.name)}</span></div>`;
      });
      slots.innerHTML = slot('up', 0) + rows.join('') + slot('down', count - 1);
      for (const button of slots.querySelectorAll<HTMLButtonElement>('[data-where]')) {
        button.onclick = () => {
          below = button.dataset.where === 'down';
          sync();
        };
      }
    };
    const sync = (): void => {
      const level = nextLevel(ed.plan, below);
      const named = levelName(level, floors, pairAfter(level));
      name.value = named.name;
      name.dataset.ha = named.haFloor ?? '';
      drawSlots();
    };
    // the name typed is the new floor's label in its place
    name.addEventListener('input', () => {
      const picked = slots.querySelector('[aria-checked=true] span');
      if (picked) picked.textContent = name.value || (below ? t('Basement') : t('Above'));
    });
    sync();
    const close = (): void => {
      held.release();
      box.remove();
    };
    // the page under it sleeps; Escape cancels
    const held = holdFocus(box, {first: name, onEscape: close});
    find(box, '[data-a=cancel]').onclick = close;
    find<HTMLFormElement>(box, 'form').onsubmit = e => {
      e.preventDefault();
      close();
      const level = nextLevel(ed.plan, below);
      const first = levelName(0, floors, pairAfter(level));
      const added = addStorey(
        ed.plan,
        {
          name: name.value.trim() || levelName(level, floors, pairAfter(level)).name,
          level,
          ...(name.dataset.ha ? {haFloor: name.dataset.ha} : {}),
        },
        {first: {level: 0, ...first}},
      );
      ed.changeStoreys(withStoreyShown(added.plan, added.id));
      // how it starts is asked as for any floor still to set up: its plan, drawn, or the outline of the floor next to it
      ed.fit();
      offerNext();
    };
    name.select();
  }

  return {
    render,
    askAdd,
    setUp(id) {
      closeMenu();
      ed.showStorey(id);
      if (ed.plan.rooms.length) ed.path.resume();
      else offerNext();
    },
    askIfEmpty() {
      if (hasStoreys(ed.plan)) offerNext();
    },
  };
}
