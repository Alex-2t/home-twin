// Dragging a row of the list on the left to where it goes: the plan, or the home in 3D. A press on a row becomes a drag once
// the pointer has gone a few pixels; a chip goes with the pointer wherever nothing else shows what is carried. A press that
// did not move stays a click on the row. A finger that goes up or down scrolls the list (the rows' touch-action), so held on a
// row for a moment it picks the row up, and then goes any way: on a phone the plan is under the list, not beside it.

/** How far the pointer goes, CSS pixels, before a press on a row is a drag. */
const LIST_DRAG_SLOP = 6;
/** How long, ms, a finger rests on a row to pick it up. */
const HOLD_MS = 350;
/** Where the chip stands from the pointer, CSS pixels: beside it, not under a finger or the arrow. */
const CHIP_OFFSET = {x: 14, y: 10};

/** The pointer's fields the drag reads, and Shift for the mode it is of (no snapping). */
export type ListPointer = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'> &
  Partial<Pick<PointerEvent, 'shiftKey'>>;

/** What a drag from the list tells the mode it is of. */
export interface ListDragHooks<Item> {
  /** The drag began. */
  start(item: Item): void;
  /** The pointer moved; true: the place under it shows the item itself (its badge on the plan), so the chip is not needed. */
  move(item: Item, pointer: ListPointer): boolean;
  /** Let go where the pointer is. */
  drop(item: Item, pointer: ListPointer): void;
  /** The drag is off (Esc, the browser took the pointer): nothing is put. */
  cancel(item: Item): void;
  /** What the chip beside the pointer says (markup). */
  chip(item: Item): string;
}

export interface ListDrag<Item> {
  /** A press on an item's row. */
  press(
    item: Item,
    pointer: ListPointer & Pick<PointerEvent, 'button' | 'pointerType' | 'preventDefault'>,
  ): void;
  /** The item carried now; null: none (a press that has not moved is not a drag yet). */
  carried(): Item | null;
  /** Whether the click that has just come ends a drag, so it is not a click on a row. */
  endsDrag(): boolean;
  /** Ends the drag with nothing put; true: there was one. */
  cancel(): boolean;
}

interface Carried<Item> {
  item: Item;
  id: number;
  x: number;
  y: number;
  finger: boolean;
  moving: boolean;
  hold?: ReturnType<typeof setTimeout>;
}

/**
 * target: where the pointer's moves and releases are heard (the window: the pointer may be let go over anything).
 * dialog: the list is in this modal dialog, so the chip is too (nothing under it is over it); signal ends the listening.
 */
export function listDrag<Item>(
  hooks: ListDragHooks<Item>,
  target: Pick<Window, 'addEventListener' | 'document'> = window,
  {dialog, signal}: {dialog?: HTMLElement; signal?: AbortSignal} = {},
): ListDrag<Item> {
  let carried: Carried<Item> | null = null;
  let chip: HTMLElement | null = null;
  let clickIsDrag = false;
  const end = (): Carried<Item> | null => {
    const was = carried;
    clearTimeout(was?.hold);
    carried = null;
    chip?.remove();
    chip = null;
    return was;
  };
  const cancel = (): boolean => {
    const was = end();
    if (was?.moving) hooks.cancel(was.item);
    return !!was?.moving;
  };
  const standBy = ({clientX, clientY}: Pick<ListPointer, 'clientX' | 'clientY'>): void => {
    if (!chip) return; // the drag has ended meanwhile
    chip.style.transform = `translate(${clientX + CHIP_OFFSET.x}px, ${clientY + CHIP_OFFSET.y}px)`;
  };
  const pickUp = (row: Carried<Item>): void => {
    clearTimeout(row.hold);
    row.moving = true;
    chip = target.document.createElement('div');
    chip.className = 'drag-chip';
    chip.innerHTML = hooks.chip(row.item);
    (dialog ?? target.document.body).append(chip);
    standBy({clientX: row.x, clientY: row.y});
    hooks.start(row.item);
  };
  const moved = (event: PointerEvent): void => {
    if (!carried || event.pointerId !== carried.id) return;
    if (!carried.moving) {
      const across = Math.abs(event.clientX - carried.x);
      const along = Math.abs(event.clientY - carried.y);
      if (Math.hypot(across, along) < LIST_DRAG_SLOP) return;
      clearTimeout(carried.hold); // it is on its way, not resting
      // This move comes before the browser decides to scroll: a row picked up here kept the list still under the finger
      if (carried.finger && along > across) return;
      pickUp(carried);
    }
    const shown = hooks.move(carried.item, event);
    if (chip) chip.hidden = shown;
    standBy(event);
  };
  target.addEventListener('pointermove', moved, {signal});
  // a row picked up by a held finger: the browser neither scrolls with it nor opens its menu
  const keepFinger = (event: Event): void => {
    if (carried?.moving && event.cancelable) event.preventDefault();
  };
  target.addEventListener('touchmove', keepFinger, {passive: false, signal});
  target.addEventListener('contextmenu', keepFinger, {signal});
  const released = (event: PointerEvent): void => {
    if (!carried || event.pointerId !== carried.id) return;
    const was = end();
    if (!was?.moving) return;
    // The click that follows this release is not a click on a row. Let go over the plan, it goes to what holds both and never
    // reaches the row, so it is forgotten after that click.
    clickIsDrag = true;
    setTimeout(() => {
      clickIsDrag = false;
    });
    hooks.drop(was.item, event);
  };
  target.addEventListener('pointerup', released, {signal});
  const taken = (event: PointerEvent): void => {
    if (carried && event.pointerId === carried.id) cancel();
  };
  target.addEventListener('pointercancel', taken, {signal});
  return {
    press(item, pointer) {
      if (pointer.button !== 0 || carried) return;
      pointer.preventDefault();
      const row: Carried<Item> = {
        item,
        id: pointer.pointerId,
        x: pointer.clientX,
        y: pointer.clientY,
        finger: pointer.pointerType === 'touch',
        moving: false,
      };
      if (row.finger)
        row.hold = setTimeout(() => {
          if (carried === row && !row.moving) pickUp(row);
        }, HOLD_MS);
      carried = row;
    },
    carried: () => (carried?.moving ? carried.item : null),
    endsDrag: () => clickIsDrag,
    cancel,
  };
}
