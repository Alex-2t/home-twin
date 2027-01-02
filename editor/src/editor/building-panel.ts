// One selection for the plan, the 3D and the controls in Environment.
import {buildingHeight, type Building} from '../core/buildings.ts';
import {FOOT, INCH, fmtLenFine, units} from '../core/units.ts';
import type {MetricUnit} from '../core/units.ts';
import {floorAboveBuilding, setBuilding, setBuildingHeight, setBuildingRoof} from '../core/building-edits.ts';
import {MOST_STOREYS, storeyAsPlan, storeysOf} from '../core/storeys.ts';
import {num, t} from '../i18n/i18n.ts';
import {ask, el, esc, find} from './ui.ts';
import {icon} from './icons.ts';
import type {Editor} from './editor-types.ts';
import {buildingName} from './building-picker.ts';
import {levelName} from './storeys-ui.ts';

const FACADE_COLOURS = ['#ece8e0', '#ddc6ab', '#bc8267', '#9fa58b', '#8599aa', '#515c66', '#363b40'];

// The wall thicknesses and ceiling heights offered, metres: for a plan in metres the common wall builds and ceilings; for one in
// feet the usual ones of US houses — 2×6 and 2×8 walls and brick veneer outside, 2×4 and 2×6 partitions inside.
const OUTER_THICKS = [0.25, 0.3, 0.38, 0.4, 0.51, 0.64];
const INNER_THICKS = [0.1, 0.12, 0.15];
const CEILINGS = [2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3, 3.2, 3.5, 4];
const inInches = (inches: number): number => +(inches * INCH).toFixed(4);
const inFeet = (feet: number): number => +(feet * FOOT).toFixed(4);
const OUTER_THICKS_FT = [6.5, 8, 10.5].map(inInches);
const INNER_THICKS_FT = [4.5, 6.5].map(inInches);
const CEILINGS_FT = [8, 9, 10, 12].map(inFeet);

/** The thicknesses offered in the units the plan is shown in. */
export const outerThicks = (): number[] => (units() === 'ft' ? OUTER_THICKS_FT : OUTER_THICKS);
export const innerThicks = (): number[] => (units() === 'ft' ? INNER_THICKS_FT : INNER_THICKS);

/**
 * Lengths to choose from, with the plan's own among them and chosen: one set in the other units, or by the AI build, is shown as
 * it is, not as the nearest choice. A choice that reads the same as the plan's own gives way to it. The values are metres.
 */
export function lengthChoices(choices: number[], now: number, metric: MetricUnit): Array<[string, number]> {
  const own = fmtLenFine(now, metric);
  const others = choices.filter(metres => fmtLenFine(metres, metric) !== own);
  const sorted = [...others, now].sort((a, b) => a - b);
  return sorted.map(metres => [fmtLenFine(metres, metric), metres]);
}

function fillLengthList(
  select: HTMLSelectElement,
  choices: number[],
  {now, metric}: {now: number; metric: MetricUnit},
): void {
  const options = lengthChoices(choices, now, metric).map(
    ([label, metres]) => new Option(label, String(metres)),
  );
  select.replaceChildren(...options);
  select.value = String(now);
}

export const fillThicknessList = (select: HTMLSelectElement, choices: number[], now: number): void =>
  fillLengthList(select, choices, {now, metric: 'cm'});

export const fillCeilingList = (select: HTMLSelectElement, now: number): void =>
  fillLengthList(select, units() === 'ft' ? CEILINGS_FT : CEILINGS, {now, metric: 'm'});

export function buildingWalls(
  ed: Editor,
  building: Building,
  section: HTMLDetailsElement,
  multiple: boolean,
): HTMLElement {
  const floor = storeyAsPlan(ed.plan, building.floors[0].id);
  const height = buildingHeight(building, floor);
  const colour = building.facade ?? FACADE_COLOURS[0];
  const box = el(`<div class="roof-panel building-walls"></div>`);
  section.replaceChildren(
    el(
      `<summary>${icon('down', 15)}<b>${esc(t('Walls and floors'))}</b><span><i style="background:${colour}"></i>${esc(fmtLenFine(height, 'm'))}</span></summary>`,
    ),
    box,
  );
  if (multiple) {
    const rename = el(
      `<button type="button" class="building-name soft" title="${esc(t('Rename'))}"><span>${esc(buildingName(building))}</span>${icon('pencil', 15)}</button>`,
    );
    rename.onclick = () => {
      const rect = rename.getBoundingClientRect();
      ask(rect.left + rect.width / 2, rect.top, t('Name'), buildingName(building), {
        ok: value => {
          setBuilding(ed.plan, building, {name: value.trim() || undefined});
          ed.commit();
        },
      });
    };
    box.append(rename);
  }
  const colorRow = el(
    `<div class="roof-row"><span class="roof-label">${esc(t('Facade color'))}</span></div>`,
  );
  const resetLabel = building.main ? t('Reset') : t('Same as main house');
  if (building.settings.facade) {
    const reset = el(`<button type="button" class="building-reset">${esc(resetLabel)}</button>`);
    reset.onclick = () => {
      setBuilding(ed.plan, building, {facade: undefined});
      ed.commit();
    };
    colorRow.append(reset);
  }
  const palette = el(`<div class="roof-colours"></div>`);
  const choose = (facade: string): void => {
    setBuilding(ed.plan, building, {facade});
    ed.commit();
  };
  for (const hex of FACADE_COLOURS) {
    const on = hex === colour;
    const button = el(
      `<button class="sw ${on ? 'on' : ''}" aria-pressed="${on}" aria-label="${hex}" style="background:${hex}"></button>`,
    );
    button.onclick = () => choose(hex);
    palette.append(button);
  }
  const own = el(
    `<label class="sw own ${FACADE_COLOURS.includes(colour) ? '' : 'on'}" title="${esc(t('Custom color'))}"><input type="color" value="${colour}" aria-label="${esc(t('Custom color'))}"></label>`,
  );
  const input = find<HTMLInputElement>(own, 'input');
  input.onchange = () => choose(input.value);
  palette.append(own);
  const heightRow = el(
    `<label class="roof-row"><span>${esc(t('Top floor wall height'))}</span><select></select></label>`,
  );
  const select = find<HTMLSelectElement>(heightRow, 'select');
  fillCeilingList(select, height);
  select.prepend(new Option(resetLabel, ''));
  if (building.settings.height === undefined) select.options[0].disabled = true;
  select.onchange = () => {
    setBuildingHeight(ed.plan, building, select.value ? Number(select.value) : undefined);
    ed.commit();
  };
  box.append(colorRow, palette, heightRow);
  const levels = storeysOf(ed.plan);
  if (levels.length < MOST_STOREYS || levels[0].id !== building.floors[0].id) {
    const add = el(
      `<button type="button" class="soft building-add">${icon('plus', 15)}${esc(t('Add a floor'))}</button>`,
    );
    add.onclick = () => {
      const level = building.floors[0].level + 1;
      const floors = ed.ha.floors?.() ?? [];
      const next = floorAboveBuilding(
        ed.plan,
        building,
        levelName(level, floors).name,
        levelName(0, floors).name,
      );
      if (!next) {
        add.replaceWith(
          el(
            `<p class="roof-hint" role="alert">${esc(t('Could not fit a new floor above this building.'))}</p>`,
          ),
        );
        return;
      }
      ed.changeStoreys(next);
      ed.floors?.render();
      ed.fit();
    };
    box.append(add);
  }
  return section;
}

export function roofInheritance(ed: Editor, building: Building): HTMLElement {
  const follows = building.settings.roof === undefined;
  const label = el(
    `<label class="building-follow"><input type="checkbox" ${follows ? 'checked' : ''}>${esc(t('Same as main house'))}</label>`,
  );
  const check = find<HTMLInputElement>(label, 'input');
  check.onchange = () => {
    setBuildingRoof(ed.plan, building, check.checked ? undefined : building.roof);
    ed.commit();
  };
  return label;
}
