// The solar panels of the "Environment" step (D-153): their section in the side panel, and their blocks on the roof, pressed
// and dragged on the plan and in the 3D alike. A press on a block opens what it can be: its rows, the panels in a row, turned,
// removed; a drag takes it to another place or another slope, where it lies as the roof lets it (core/solar-panels.ts).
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
import {solarKey} from '../core/roof.ts';
import type {RoofShape} from '../core/roof-shape.ts';
import type {HaEntityItem, Plan, PlanInput, Point, RoofSolar, SolarBlock, Vector} from '../core/types.ts';
import {closePop, el, esc, find, panelPop, settingTip} from './ui.ts';
import {icon} from './icons.ts';
import type {PickHit} from '../core/scene.ts';
import type {Editor} from './editor-types.ts';

/** What the panels need of the step. */
export interface SolarEditorHost {
  ed: Editor;
  /** The roof as it is now. */
  shapes: () => RoofShape[];
  /** The 3D is large and shows the home from outside in this step. */
  isIn3d: () => boolean;
}

export interface SolarEditor {
  /** The section of the side panel; null: the home has no roof. */
  section(): HTMLElement | null;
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

/** The panels' colours on the plan, the block chosen lit. */
const GLASS = 'rgba(22,38,70,0.92)';
const FRAME = 'rgba(214,224,236,0.9)';
const CHOSEN_GLASS = 'rgba(38,84,160,0.95)';
const CHOSEN_FRAME = '#a9d0ff';

/** Panels on a slope, beside a block's name in the panel. */
const PANEL_PICTURE =
  '<svg viewBox="0 0 32 26" width="28" height="23" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M8 6 H24 L29 20 H3 Z"/><path d="M5.5 13 H26.5"/><path d="M13.3 6 L11.7 20"/><path d="M18.7 6 L20.3 20"/></svg>';

/** Entities whose names tell of solar panels go first in the choice of sensors. */
const SOLAR_NAME = /solar|\bpv\b|photovolt|inverter|invertor|solax|growatt|fronius|enphase|солнеч|инверт/i; // allow-cyrillic: entity names people give

/** A block being dragged: how its place lies from the pointer, and the plan from before. */
interface BlockDrag {
  index: number;
  offset: Point;
  before: PlanInput | null;
  moved: boolean;
}

export function createSolarEditor({ed, shapes, isIn3d}: SolarEditorHost): SolarEditor {
  let chosen: number | null = null;
  let drag: BlockDrag | null = null;
  let drag3d: {pointerId: number; from: Point} | null = null;
  let laidFor = '';
  let laidOn: RoofShape[] = [];
  let laid: LaidBlock[] = [];
  /** The last try to add panels found no room for them. */
  let noRoom = false;
  // the section is built again after each change: it stays open or shut as it was
  const section = el<HTMLDetailsElement>(
    `<details class="env-section" id="solar-section" name="home-twin-finishes"></details>`,
  );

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
    const isEmpty = !next.blocks.length && !next.power && !next.energy;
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

  /** A new block where it makes the most, chosen at once. */
  function add(): void {
    const latitude = ed.ha.homeConfig?.()?.latitude ?? 0;
    const block = newSolarBlock(shapes(), solar(), plan().north, latitude);
    noRoom = !block;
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

  const countLabel = (count: number): string => t('{0, plural, one {# panel} other {# panels}}', count);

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
      turn.onclick = () => set({turn: ((block.turn ?? 0) + 1) % quarters});
      const away = el(`<button class="roof-remove">${esc(t('Remove'))}</button>`);
      away.onclick = () => remove(index);
      const count = there?.panels.length ?? 0;
      box.replaceChildren(
        el(`<b class="solar-count">${esc(countLabel(count))}</b>`),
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

  /** A choice of the sensor of the power or of the energy: Home Assistant's Energy dashboard's by itself, or one of these. */
  function sensorChoice(field: 'power' | 'energy', label: string): HTMLElement {
    const counted = ed.solarOutput.counted();
    const row = el(`<label class="solar-sensor"><span class="roof-label"></span></label>`);
    find(row, 'span').textContent = label;
    const select = document.createElement('select');
    const own = solar()?.[field];
    select.add(new Option(counted[field].length ? t('From the Energy dashboard') : t('None'), ''));
    const isOne = (entity: HaEntityItem): boolean => entity.domain === 'sensor' && entity.cls === field;
    const named = (entity: HaEntityItem): number =>
      SOLAR_NAME.test(`${entity.name} ${entity.entity}`) ? 0 : 1;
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

  /** A block by the number of its panels; one the roof has no room for since it changed is here alone, to be removed. */
  function blockRow(index: number): HTMLElement {
    const isChosen = index === chosen;
    const count = laidBlock(index)?.panels.length ?? 0;
    const note = count ? '' : `<small>${esc(t('No room on this roof'))}</small>`;
    const row = el(
      `<button class="roof-room-row${isChosen ? ' is-chosen' : ''}">${PANEL_PICTURE}<span><b>${esc(countLabel(count))}</b>${note}</span>${icon('right', 14)}</button>`,
    );
    row.onclick = () => {
      const {right, top} = row.getBoundingClientRect();
      choose(index);
      openAt(index, right + POPUP_GAP, top);
    };
    return row;
  }

  function fillSection(): HTMLElement | null {
    if (!plan().roof) return null;
    const count = laidNow().reduce((sum, {panels}) => sum + panels.length, 0);
    section.replaceChildren(
      el(
        `<summary>${icon('down', 15)}<b>${esc(t('Solar panels'))}</b>${count ? `<span>${count}</span>` : ''}</summary>`,
      ),
    );
    settingTip(
      find(section, 'summary'),
      t('Panels on the roof, with the power they make now and the energy today.'),
    );
    const box = el(`<div class="roof-panel"></div>`);
    box.append(...blocks().map((_, index) => blockRow(index)));
    const more = el(
      `<button class="soft solar-add">${icon('plus', 15)}<span>${esc(t('Add solar panels'))}</span></button>`,
    );
    more.onclick = add;
    box.append(more);
    if (noRoom) box.append(el(`<p class="roof-hint">${esc(t('No room for more panels'))}</p>`));
    if (blocks().length) {
      box.append(
        el(`<p class="roof-hint">${esc(t('Click the panels to change or drag them.'))}</p>`),
        sensorChoice('power', t('Power now')),
        sensorChoice('energy', t('Energy today')),
      );
    }
    section.append(box);
    return section;
  }

  // ---------- on the plan ----------

  /** The block taken to a place of the plan, not yet a step of the history. */
  function takeTo(index: number, at: Point): void {
    const roof = plan().roof;
    const now = blocks();
    if (!roof?.solar || !now[index]) return;
    const place = roundedPlace(at);
    if (place[0] === now[index].at[0] && place[1] === now[index].at[1]) return;
    plan().roof = {
      ...roof,
      solar: {...roof.solar, blocks: now.map((block, i) => (i === index ? {...block, at: place} : block))},
    };
    ed.update();
    ed.draw();
  }

  /** The drag is over: the block stays where it lies, which is where the roof let it. */
  function settle(index: number): void {
    const block = laidBlock(index);
    if (block) changeBlock(index, {at: roundedPlace(block.place)});
  }

  function draw(): void {
    const g = ed.v.ctx;
    for (const {index, panels} of laidNow()) {
      const isChosen = index === chosen;
      g.fillStyle = isChosen ? CHOSEN_GLASS : GLASS;
      g.strokeStyle = isChosen ? CHOSEN_FRAME : FRAME;
      g.lineWidth = isChosen ? 2 : 1;
      for (const panel of panels) {
        ed.v.path(panelOutline(panel)); // a path of its own
        g.fill();
        g.stroke();
      }
    }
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
    takeTo(drag.index, [hit.p[0] + drag.offset[0], hit.p[1] + drag.offset[1]]);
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
      takeTo(drag.index, [point[0] + drag.offset[0], point[1] + drag.offset[1]]);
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
      takeTo(chosen, [block.place[0] + step[0], block.place[1] + step[1]]);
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
      noRoom = false;
    },
  };
}
