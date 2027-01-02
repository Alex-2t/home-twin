// The solar panels and the collectors that heat water of the "Environment" step (D-153): their part of the "Roof" section in the
// side panel, and their blocks on the roof, pressed and dragged on the plan and in the 3D alike. A press on a block opens what it
// can be: its kind, its rows, the panels in a row, turned, removed; a drag takes it to another place or another slope, where it lies as the roof lets it (core/solar-panels.ts).
//
// In the 3D a drag also turns the house, so only the block chosen is dragged there: the first press chooses it.
import {t} from '../i18n/i18n.ts';
import {
  blockAt,
  laidSolar,
  MOST_PER_ROW,
  MOST_ROWS,
  newSolarBlock,
  panelOutline,
  roundedPlace,
  type LaidBlock,
} from '../core/solar-panels.ts';
import {kindOf, SOLAR_UNITS, unitOf, useOf, type SolarKind, type SolarUse} from '../core/solar-kinds.ts';
import {solarKey} from '../core/roof.ts';
import type {RoofShape} from '../core/roof-shape.ts';
import type {HaEntityItem, Plan, PlanInput, Point, RoofSolar, SolarBlock, Vector} from '../core/types.ts';
import {closePop, el, esc, find, panelPop, settingTip} from './ui.ts';
import {icon} from './icons.ts';
import {solarCount, solarLook, SOLAR_KINDS} from './solar-pictures.ts';
import {drawSolarUnit} from './solar-plan.ts';
import {moved} from './nudge.ts';
import type {PickHit} from '../core/scene.ts';
import type {Editor} from './editor-types.ts';

/** What the panels need of the step. */
export interface SolarEditorHost {
  ed: Editor;
  /** The roof as it is now. */
  shapes: () => RoofShape[];
  addTo: () => RoofShape[];
  /** The 3D is large and shows the home from outside in this step. */
  isIn3d: () => boolean;
}

export interface SolarEditor {
  /** Its parts of the "Roof" section, at its end; none: the home has no roof. */
  section(): HTMLElement[];
  /** The block chosen, its index in the plan; null: none. */
  chosen(): number | null;
  /** Nothing is chosen. False: nothing was. */
  letGo(): boolean;
  /** Draws the panels over the roof on the plan. */
  draw(): void;
  /** Whether a block is under a point of the plan. */
  isAt(point: Point): boolean;
  down(event: PointerEvent, point: Point): boolean;
  move(point: Point): void;
  up(): void;
  key(event: KeyboardEvent): void;
  nudge(step: Vector): boolean;
  /** The block under a spot of the 3D; null: none. */
  blockUnder(hit: PickHit): LaidBlock | null;
  /** A press on the 3D: on the block chosen it begins its drag; false: not the panels'. */
  down3d(event: PointerEvent): boolean;
  /** A tap on the 3D, on a block or past them all (null): it is chosen, or nothing is. */
  tap3d(block: LaidBlock | null): void;
  /** Esc in a drag on the 3D: the block goes back. False: there was none. */
  cancel3d(): boolean;
  /** The drag on the plan was taken back (Esc, a second finger). */
  dropped(): void;
  /** Another plan, or the step was left: nothing is chosen or dragged. */
  forget(): void;
}

/** Between a block and its popup, pixels, and the popup's width (styles.css). */
const POPUP_GAP = 24;
const POPUP_WIDTH = 240;
/** A press on the 3D moved less than this, pixels, is a tap. */
const TAP_PIXELS = 6;
/** Places nearer to each other than this, metres, are one: a tenth of a millimetre, what the arrows keep. */
const SAME_PLACE = 1e-4;

/** Entities whose names tell of solar panels, or of hot water, go first in the choice of sensors. */
const WATER_NAME =
  /water|boiler|tank|cylinder|\bdhw\b|speicher|warmwasser|kollektor|collector|solar|panel|ballon|chauffe|calentador|termo|бак|бойлер|вод|коллектор/i; // allow-cyrillic: entity names people give
const SOLAR_NAME = /solar|\bpv\b|photovolt|inverter|invertor|solax|growatt|fronius|enphase|солнеч|инверт/i; // allow-cyrillic: entity names people give

/** A block being dragged: how its place lies from the pointer, and the plan from before. */
interface BlockDrag {
  index: number;
  offset: Point;
  before: PlanInput | null;
  moved: boolean;
}

export function createSolarEditor({ed, shapes, addTo, isIn3d}: SolarEditorHost): SolarEditor {
  let chosen: number | null = null;
  let drag: BlockDrag | null = null;
  let drag3d: {pointerId: number; from: Point} | null = null;
  let laidFor = '';
  let laidOn: RoofShape[] = [];
  let laid: LaidBlock[] = [];
  /** The last arrow's step that got a block no further, and the blocks as they lay: a key held there has nothing to look for. */
  let stuck: {laid: LaidBlock[]; index: number; step: Vector} | null = null;
  /** The last try to add panels, or collectors, found no room for them. */
  let noRoom: SolarUse | null = null;
  const plan = (): Plan => ed.plan;
  const solar = (): RoofSolar | undefined => plan().roof?.solar;
  const blocks = (): SolarBlock[] => solar()?.blocks ?? [];

  /** The blocks as they lie now. */
  function laidNow(): LaidBlock[] {
    const key = solarKey(plan());
    const roof = shapes();
    if (key === laidFor && roof === laidOn) return laid;
    laidFor = key;
    laidOn = roof;
    laid = laidSolar(roof, solar(), plan().north);
    return laid;
  }
  const laidBlock = (index: number): LaidBlock | undefined => laidNow().find(block => block.index === index);

  /** Changes the panels and keeps it as a step of the history; panels with nothing left to say are gone from the plan. */
  function change(patch: Partial<RoofSolar>): void {
    const roof = plan().roof;
    if (!roof) return;
    const next: RoofSolar = {...(roof.solar ?? {blocks: []}), ...patch};
    if (!next.power) delete next.power;
    if (!next.energy) delete next.energy;
    if (!next.water) delete next.water;
    if (!next.collector) delete next.collector;
    const hasSensor = !!(next.power || next.energy || next.water || next.collector);
    const isEmpty = !next.blocks.length && !hasSensor;
    plan().roof = {...roof, solar: next};
    if (isEmpty) delete plan().roof!.solar; // just set
    ed.commit();
    ed.mode.refresh();
  }

  function changeBlock(index: number, patch: Partial<SolarBlock>): void {
    const next = blocks().map((block, at) => {
      if (at !== index) return block;
      const changed = {...block, ...patch};
      if (!changed.turn) delete changed.turn;
      if (!changed.kind) delete changed.kind;
      return changed;
    });
    change({blocks: next});
  }

  function choose(index: number | null): void {
    if (index === chosen) return;
    chosen = index;
    ed.update(); // the 3D marks it
    ed.mode.refresh();
    ed.draw();
  }

  function remove(index: number): void {
    closePop();
    chosen = null;
    change({blocks: blocks().filter((_, at) => at !== index)});
  }

  /** A new block where it makes the most, chosen at once: panels, or two flat collectors. */
  function add(use: SolarUse): void {
    const latitude = ed.ha.homeConfig?.()?.latitude ?? 0;
    const [[kind]] = SOLAR_KINDS[use];
    const block = newSolarBlock(addTo(), solar(), plan().north, latitude, kind);
    noRoom = block ? null : use;
    if (!block) {
      ed.mode.refresh();
      return;
    }
    chosen = blocks().length;
    change({blocks: [...blocks(), block]});
    ed.draw();
    openBeside(chosen, isIn3d() && ed.role('3d') !== 'win');
  }

  // ---------- what a block can be ----------

  /** Another kind at the same place. Of another size, it starts with as many as is usual for it. */
  function kindPatch(block: SolarBlock, kind: SolarKind): Partial<SolarBlock> {
    const patch: Partial<SolarBlock> = {kind: kind === 'panel' ? undefined : kind};
    const next = SOLAR_UNITS[kind];
    if (next === unitOf(block)) return patch;
    return {...patch, rows: next.newRows, perRow: next.newPerRow};
  }

  /** The kinds a block can be, each with its picture. */
  function kindButtons(block: SolarBlock, set: (patch: Partial<SolarBlock>) => void): HTMLElement {
    const box = el(`<div class="roof-forms solar-kinds"></div>`);
    for (const [kind, {name, picture}] of SOLAR_KINDS[useOf(block)]) {
      const isOn = kind === kindOf(block);
      const button = el(
        `<button class="${isOn ? 'on' : ''}" aria-pressed="${isOn}">${picture}<span>${esc(t(name))}</span></button>`,
      );
      button.onclick = () => {
        if (!isOn) set(kindPatch(block, kind));
      };
      box.append(button);
    }
    return box;
  }

  /** Whether a block changed so would have more panels than it has. */
  function isWorth(index: number, patch: Partial<SolarBlock>): boolean {
    const next = blocks().map((block, at) => (at === index ? {...block, ...patch} : block));
    const after = laidSolar(shapes(), {blocks: next}, plan().north).find(block => block.index === index);
    return (after?.panels.length ?? 0) > (laidBlock(index)?.panels.length ?? 0);
  }

  function stepper(
    label: string,
    value: number,
    most: number,
    canGrow: () => boolean,
    set: (value: number) => void,
  ): HTMLElement {
    const row = el(
      `<div class="solar-step"><span>${esc(label)}</span><button class="ib" aria-label="${esc(label)} −">${icon('minus', 15)}</button><b>${value}</b><button class="ib" aria-label="${esc(label)} +">${icon('plus', 15)}</button></div>`,
    );
    const [less, more] = row.querySelectorAll('button');
    less.disabled = value <= 1;
    more.disabled = value >= most || !canGrow();
    less.onclick = () => set(value - 1);
    more.onclick = () => set(value + 1);
    return row;
  }

  /** The popup's content for a block, filled again after each change. */
  function settingsOf(index: number): HTMLElement {
    const box = el(`<div class="solar-block"></div>`);
    const fill = (): void => {
      const block = blocks()[index];
      if (!block) return;
      const set = (patch: Partial<SolarBlock>): void => {
        changeBlock(index, patch);
        // the button pressed is made again with the rest: the keyboard stays on it
        const pressed = [...box.querySelectorAll('button')].findIndex(
          button => button === document.activeElement,
        );
        fill();
        box.querySelectorAll('button')[pressed]?.focus({preventScroll: true});
      };
      // the rows it has on this slope: with fewer than it was given, one less is one less to be seen
      const there = laidBlock(index);
      const rowsNow = there?.rows ?? block.rows;
      const perRowNow = there?.perRow ?? block.perRow;
      const rows = stepper(
        t('Rows'),
        rowsNow,
        MOST_ROWS,
        () => isWorth(index, {rows: rowsNow + 1}),
        value => set({rows: value}),
      );
      const perRow = stepper(
        t('In a row'),
        perRowNow,
        MOST_PER_ROW,
        () => isWorth(index, {perRow: perRowNow + 1}),
        value => set({perRow: value}),
      );
      const turn = el(
        `<button class="roof-turn">${icon('rotate', 18)}<span>${esc(t('Rotate 90°'))}</span></button>`,
      );
      const quarters = there?.onRacks ? 4 : 2;
      // a mat on a flat roof lies flat, and tubes or a tank work one way up only
      const {canLie, tilt} = unitOf(block);
      turn.hidden = there?.onRacks ? !tilt : !canLie;
      turn.onclick = () => set({turn: ((block.turn ?? 0) + 1) % quarters});
      const away = el(`<button class="roof-remove">${esc(t('Remove'))}</button>`);
      away.onclick = () => remove(index);
      const count = there?.panels.length ?? 0;
      box.replaceChildren(
        el(`<b class="solar-count">${esc(solarCount(kindOf(block), count))}</b>`),
        kindButtons(block, set),
        rows,
        perRow,
        turn,
        away,
      );
    };
    fill();
    return box;
  }

  function openAt(index: number, x: number, y: number): void {
    const anchor = el(`<span class="roof-end-anchor" style="left:${x}px;top:${y}px"></span>`);
    document.body.append(anchor);
    panelPop(anchor, settingsOf(index), 'solar-pop');
    anchor.remove();
  }

  /** The popup beside the block, in the 3D or on the plan. */
  function openBeside(index: number, isOn3d: boolean): void {
    const block = laidBlock(index);
    if (!block) return;
    const canvas = isOn3d ? ed.view.renderer.domElement : ed.v.cv;
    const box = canvas.getBoundingClientRect();
    const corners = block.panels.flatMap(panel =>
      panelOutline(panel).map(corner => (isOn3d ? ed.view.project(corner, panel.middle[2]) : ed.v.S(corner))),
    );
    const left = box.left + Math.min(...corners.map(([x]) => x));
    const right = box.left + Math.max(...corners.map(([x]) => x));
    const top = box.top + Math.min(...corners.map(([, y]) => y));
    const hasRoomRight = right + POPUP_GAP + POPUP_WIDTH < innerWidth;
    openAt(index, hasRoomRight ? right + POPUP_GAP : Math.max(8, left - POPUP_GAP - POPUP_WIDTH), top);
  }

  // ---------- the side panel ----------

  /** A choice of an entity for one of the numbers; `none`: what stands for no choice. The ones likely by name go first. */
  function entityChoice(
    field: 'power' | 'energy' | 'water' | 'collector',
    label: string,
    none: string,
    isOne: (entity: HaEntityItem) => boolean,
    likely: RegExp,
  ): HTMLElement {
    const row = el(`<label class="solar-sensor"><span class="roof-label"></span></label>`);
    find(row, 'span').textContent = label;
    const select = document.createElement('select');
    const own = solar()?.[field];
    select.add(new Option(none, ''));
    const named = (entity: HaEntityItem): number => (likely.test(`${entity.name} ${entity.entity}`) ? 0 : 1);
    const choices = ed.ha
      .entities()
      .filter(isOne)
      .sort((a, b) => named(a) - named(b) || a.name.localeCompare(b.name));
    for (const choice of choices) select.add(new Option(`${choice.name} · ${choice.entity}`, choice.entity));
    if (own && !choices.some(choice => choice.entity === own)) select.add(new Option(own, own));
    select.value = own ?? '';
    select.onchange = () => change({[field]: select.value || undefined});
    row.append(select);
    return row;
  }

  /** A choice of the sensor of the power or of the energy: Home Assistant's Energy dashboard's by itself, or one of these. */
  function sensorChoice(field: 'power' | 'energy', label: string): HTMLElement {
    const counted = ed.solarOutput.counted();
    const none = counted[field].length ? t('From the Energy dashboard') : t('None');
    const isOne = (entity: HaEntityItem): boolean => entity.domain === 'sensor' && entity.cls === field;
    return entityChoice(field, label, none, isOne, SOLAR_NAME);
  }

  /** A block by the number of its panels; one the roof has no room for since it changed is here alone, to be removed. */
  function blockRow(index: number): HTMLElement {
    const isChosen = index === chosen;
    const count = laidBlock(index)?.panels.length ?? 0;
    const kind = kindOf(blocks()[index]);
    const {name, picture} = solarLook(kind);
    const note = count ? t(name) : t('No room on this roof');
    const row = el(
      `<button class="roof-room-row${isChosen ? ' is-chosen' : ''}">${picture}<span><b>${esc(solarCount(kind, count))}</b><small>${esc(note)}</small></span>${icon('right', 14)}</button>`,
    );
    row.onclick = () => {
      const {right, top} = row.getBoundingClientRect();
      choose(index);
      openAt(index, right + POPUP_GAP, top);
    };
    return row;
  }

  /** A choice of the sensor of the water's temperature or the collectors'; a water heater tells its water's too. */
  function temperatureChoice(field: 'water' | 'collector', label: string): HTMLElement {
    const isOne = ({domain, cls}: HaEntityItem): boolean =>
      (domain === 'sensor' && cls === 'temperature') || (field === 'water' && domain === 'water_heater');
    return entityChoice(field, label, t('None'), isOne, WATER_NAME);
  }

  /** The panels, or the collectors: their blocks, a button for more, and the sensors of what they give. */
  function useSection(use: SolarUse): HTMLElement {
    const isPower = use === 'power';
    const own = blocks()
      .map((block, index) => ({block, index}))
      .filter(({block}) => useOf(block) === use);
    const count = own.reduce((sum, {index}) => sum + (laidBlock(index)?.panels.length ?? 0), 0);
    // a part of the roof, not a section of its own beside it (the owner, 2026-12-24)
    const box = el(
      `<div class="roof-solar" id="${isPower ? 'solar-section' : 'solar-water-section'}"></div>`,
    );
    const name = isPower ? t('Solar panels') : t('Solar water heating');
    const head = el(
      `<div class="roof-row"><span class="roof-label">${esc(name)}</span>${count ? `<b>${count}</b>` : ''}</div>`,
    );
    settingTip(
      head,
      isPower
        ? t('Panels on the roof, with the power they make now and the energy today.')
        : t('Collectors on the roof that heat water, with its temperature on them.'),
    );
    box.append(head);
    box.append(...own.map(({index}) => blockRow(index)));
    const label = isPower ? t('Add solar panels') : t('Add water heating');
    const more = el(`<button class="soft solar-add">${icon('plus', 15)}<span>${esc(label)}</span></button>`);
    more.onclick = () => add(use);
    box.append(more);
    if (noRoom === use) box.append(el(`<p class="roof-hint">${esc(t('No room for more on this roof'))}</p>`));
    if (own.length) {
      const hint = isPower
        ? t('Click the panels to change or drag them.')
        : t('Click the collectors to change or drag them.');
      box.append(el(`<p class="roof-hint">${esc(hint)}</p>`));
      if (isPower)
        box.append(sensorChoice('power', t('Power now')), sensorChoice('energy', t('Energy today')));
      else
        box.append(
          temperatureChoice('water', t('Water temperature')),
          temperatureChoice('collector', t('Collector temperature')),
        );
    }
    return box;
  }

  function fillSection(): HTMLElement[] {
    return plan().roof ? [useSection('power'), useSection('water')] : [];
  }

  // ---------- on the plan ----------

  /** The block given another place in the plan, with nothing drawn yet. */
  function putAt(index: number, place: Point): void {
    const roof = plan().roof;
    if (!roof?.solar) return;
    const next = blocks().map((block, i) => (i === index ? {...block, at: place} : block));
    plan().roof = {...roof, solar: {...roof.solar, blocks: next}};
  }

  /** The block taken to a place of the plan, not yet a step of the history. */
  function takeTo(index: number, place: Point): void {
    const now = blocks()[index];
    if (!now || (place[0] === now.at[0] && place[1] === now.at[1])) return;
    putAt(index, place);
    ed.update();
    ed.draw();
  }

  /**
   * The block put an arrow's step on from where it lies. At an edge or another block the roof finds it a place only to about a
   * centimetre: it keeps its line across the step where that has room, and stays as it was when it gets no further.
   * False: it stays.
   */
  function stepOn(index: number, from: Point, step: Vector): boolean {
    const before = plan().roof;
    const lay = laidNow();
    const isSame = stuck?.laid === lay && stuck.index === index;
    if (isSame && stuck?.step[0] === step[0] && stuck.step[1] === step[1]) return false;
    const wished = moved(from, step);
    putAt(index, wished);
    let there = laidBlock(index)?.place;
    const along = step[0] ? 0 : 1;
    const across = 1 - along;
    if (there && Math.abs(there[across] - from[across]) > SAME_PLACE) {
      // to what the arrows keep, and back from the obstacle: rounded towards it, the block would have no room
      const back = there[along] - (Math.sign(step[along]) * SAME_PLACE) / 2;
      const level = moved(along ? [from[0], back] : [back, from[1]], [0, 0]);
      putAt(index, level);
      const onLine = laidBlock(index)?.place;
      if (onLine && Math.hypot(onLine[0] - level[0], onLine[1] - level[1]) < SAME_PLACE) there = onLine;
      else putAt(index, wished);
    }
    if (there && (there[along] - from[along]) * Math.sign(step[along]) > SAME_PLACE) return true;
    plan().roof = before;
    laidFor = solarKey(plan());
    laid = lay;
    stuck = {laid: lay, index, step};
    return false;
  }

  /** A drag rounds to centimetres. Arrow steps need the full precision of an inch. */
  function dragTo(block: BlockDrag, point: Point): void {
    takeTo(block.index, roundedPlace([point[0] + block.offset[0], point[1] + block.offset[1]]));
  }

  /** The drag is over: the block stays where it lies, which is where the roof let it. */
  function settle(index: number): void {
    const block = laidBlock(index);
    if (block) changeBlock(index, {at: roundedPlace(block.place)});
  }

  function draw(): void {
    for (const {index, kind, panels} of laidNow())
      for (const panel of panels) drawSolarUnit(ed.v, kind, panel, index === chosen);
  }

  // ---------- in the 3D ----------

  const blockUnder = (hit: PickHit): LaidBlock | null => blockAt(laidNow(), hit.p, hit.height);

  // the pointer's last place, looked at once a frame: finding what is under it reads the whole model
  let pointer: Point | null = null;
  let pointerFrame = 0;
  function dragIn3d(): void {
    pointerFrame = 0;
    if (!drag || !drag3d || !pointer) return;
    const hit = ed.view.pick(...pointer);
    // off the roof (the sky, a wall): the block waits where it is
    if (!hit || !shapes().length || hit.height < lowestRoof()) return;
    drag.moved = true;
    dragTo(drag, hit.p);
  }
  /** The height of the roof's lowest eave, a little under it. */
  function lowestRoof(): number {
    const heights = shapes().flatMap(shape =>
      shape.planes.flatMap(plane => plane.points.map(([, , h]) => h)),
    );
    return Math.min(...heights) - 0.3;
  }
  function end3d(): void {
    cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    pointer = null;
    drag3d = null;
    drag = null;
  }
  addEventListener('pointermove', event => {
    if (!drag3d || event.pointerId !== drag3d.pointerId) return;
    const [x, y] = drag3d.from;
    if (!drag?.moved && Math.hypot(event.clientX - x, event.clientY - y) < TAP_PIXELS) return;
    pointer = [event.clientX, event.clientY];
    pointerFrame ||= requestAnimationFrame(dragIn3d);
  });
  addEventListener('pointerup', event => {
    if (!drag || !drag3d || event.pointerId !== drag3d.pointerId) return;
    if (pointerFrame) dragIn3d();
    const {index, moved} = drag;
    end3d();
    if (moved) settle(index);
    else openBeside(index, true);
  });
  function cancel3d(): boolean {
    if (!drag || !drag3d) return false;
    const {before, moved} = drag;
    end3d();
    if (moved && before) {
      ed.plan = before as Plan;
      ed.update();
      ed.draw();
    }
    return true;
  }
  addEventListener('pointercancel', cancel3d);
  addEventListener('blur', cancel3d);

  return {
    section: fillSection,
    chosen: () => (chosen != null && blocks()[chosen] ? chosen : null),
    letGo() {
      if (chosen == null) return false;
      choose(null);
      return true;
    },
    draw,
    isAt: point => !!blockAt(laidNow(), point),
    down(_event, point) {
      const block = blockAt(laidNow(), point);
      if (!block) return false;
      drag = {
        index: block.index,
        offset: [block.place[0] - point[0], block.place[1] - point[1]],
        before: null,
        moved: false,
      };
      ed.drag = {moved: false};
      choose(block.index);
      return true;
    },
    move(point) {
      if (!drag || !ed.drag) return;
      drag.moved = true;
      ed.drag.moved = true;
      dragTo(drag, point);
    },
    up() {
      if (!drag) return;
      const {index, moved} = drag;
      drag = null;
      ed.drag = null;
      if (moved) settle(index);
      else openBeside(index, false);
    },
    key(event) {
      if (chosen == null || (event.key !== 'Delete' && event.key !== 'Backspace')) return;
      event.preventDefault();
      remove(chosen);
    },
    nudge(step) {
      if (chosen == null || drag) return false;
      const block = laidBlock(chosen);
      if (!block) return false;
      if (!stepOn(chosen, block.place, step)) return true;
      ed.update();
      ed.draw();
      ed.commitNudge(`solar:${chosen}`);
      return true;
    },
    down3d(event) {
      if (event.button !== 0 || !event.isPrimary || chosen == null) return false;
      const hit = ed.view.pick(event.clientX, event.clientY);
      const block = hit && blockUnder(hit);
      if (!block || block.index !== chosen) return false;
      drag = {
        index: block.index,
        offset: [block.place[0] - hit.p[0], block.place[1] - hit.p[1]],
        before: structuredClone(plan()),
        moved: false,
      };
      drag3d = {pointerId: event.pointerId, from: [event.clientX, event.clientY]};
      return true;
    },
    blockUnder,
    tap3d(block) {
      choose(block?.index ?? null);
      if (block) openBeside(block.index, true);
    },
    cancel3d,
    dropped() {
      drag = null;
    },
    forget() {
      end3d();
      chosen = null;
      noRoom = null;
    },
  };
}
