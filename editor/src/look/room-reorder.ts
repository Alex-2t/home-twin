// The rooms reordered right where they are shown (issue #1): a room button of the strip under the model is dragged along the
// strip, a row of the “Rooms” card up and down its list (on a phone, where the strip is hidden, the list is the way). With a
// mouse it lifts as soon as it moves, with a finger after a long press: a short swipe still scrolls, a tap still opens the
// room. The rooms it passes make way for it; let go, it settles into its place and the new order is saved. From the keyboard,
// Alt and an arrow along the list moves the focused room one place, and the new place is read out. The order is one: the
// strip, the list and “Lights & climate” follow it. Only those who may change the plan reorder (in the card: administrators,
// look/roles.ts).

/** A mouse moves this far with its button down before the room lifts: less is a click. */
export const MOUSE_START_PX = 6;
/** A finger holds this long, still, before the room lifts (look.ts's “Customize panel” lifts its cards after 300 ms). */
export const TOUCH_HOLD_MS = 350;
/** A finger that moves this far before then is scrolling. */
export const TOUCH_SLOP_PX = 8;
/** Near this close to an end of what scrolls, a dragged room scrolls it. */
const EDGE_SCROLL_PX = 48;
/** How far it scrolls in a frame then. */
const EDGE_SCROLL_STEP_PX = 9;
/** How long a dropped room takes to settle into its place before the list is drawn anew. */
const SETTLE_MS = 160;
/** The click a browser sends after a drop is not a tap on the room. */
const CLICK_AFTER_DROP_MS = 400;

/** Where each item lies along its list, from the list's start: its start and its end. */
export interface Extent {
  start: number;
  end: number;
}

/**
 * Where a dragged item lands: its index once it is let go. It goes after every other item whose centre its own centre has
 * passed. `extents` are the items before the drag, `from` the dragged one's index, `offset` how far it has moved.
 */
export function dropIndex(extents: Extent[], from: number, offset: number): number {
  const centre = (extents[from].start + extents[from].end) / 2 + offset;
  let index = 0;
  extents.forEach((other, i) => {
    const otherCentre = (other.start + other.end) / 2;
    // reaching a centre is passing it, in the way it moves: so the first place and the last can both be reached
    if (i < from && otherCentre < centre) index += 1;
    if (i > from && otherCentre <= centre) index += 1;
  });
  return index;
}

/** How far an item that is not dragged moves aside while item `from` is held over place `to`: by the dragged item's room. */
export function makeWay(extents: Extent[], index: number, from: number, to: number): number {
  const gap = extents.length > 1 ? extents[1].start - extents[0].end : 0;
  const room = extents[from].end - extents[from].start + gap;
  if (from < to && index > from && index <= to) return -room;
  if (to < from && index >= to && index < from) return room;
  return 0;
}

/** Where a dropped item settles: the offset that puts it in place `to`, the items between having made way. */
export function settleOffset(extents: Extent[], from: number, to: number): number {
  if (to > from) return extents[to].end - extents[from].end;
  if (to < from) return extents[to].start - extents[from].start;
  return 0;
}

/** How far a dragged item may go: not past the first place nor the last. */
export function clampOffset(extents: Extent[], from: number, offset: number): number {
  const first = extents[0].start - extents[from].start;
  const last = extents[extents.length - 1].end - extents[from].end;
  return Math.min(last, Math.max(first, offset));
}

/** The ids in their new order: the one at `from` taken out and put back at `to`. */
export function moved(ids: string[], from: number, to: number): string[] {
  const next = [...ids];
  const [id] = next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/**
 * What scrolls an element along an axis: its nearest ancestor that scrolls that way, across the shadow roots it is in (the
 * card sits in Home Assistant's view, whose own element scrolls on a phone); none found, the page.
 */
export function scrollingAncestor(element: Element, axis: 'x' | 'y'): Element | null {
  let at: Element | null = element.parentElement ?? hostOf(element);
  while (at) {
    const style = getComputedStyle(at);
    const overflow = axis === 'x' ? style.overflowX : style.overflowY;
    const room = axis === 'x' ? at.scrollWidth - at.clientWidth : at.scrollHeight - at.clientHeight;
    if (/(auto|scroll|overlay)/.test(overflow) && room > 1) return at;
    at = at.parentElement ?? hostOf(at);
  }
  return document.scrollingElement;
}
function hostOf(element: Element): Element | null {
  const rootNode = element.getRootNode();
  return rootNode instanceof ShadowRoot ? rootNode.host : null;
}

/** A list of rooms that can be reordered: the strip, or the “Rooms” card. */
export interface RoomLane {
  /** The list, when it is shown. */
  list(): HTMLElement | null;
  /** Its rooms: elements with the room's id in `data-room`. */
  item: string;
  /** Along which the list runs. */
  axis: 'x' | 'y';
  /** What scrolls while a room is dragged to its end: the list itself (the strip) or what holds it (scrollingAncestor). */
  scroller(): Element | null;
}

/** What the drag needs from the panel (look.ts). */
export interface RoomReorderHost {
  lanes: RoomLane[];
  /** Whether rooms may be reordered now: by this user, and not while a settings editor is open. */
  allowed(): boolean;
  /** The rooms the list shows, in their new order (their ids). The panel is drawn anew before this returns. */
  commit(ids: string[]): void;
  /** Says a room's new place (the keyboard's move): for a screen reader. */
  announce(room: HTMLElement, place: number, count: number): void;
}

/** The drag of the rooms. */
export interface RoomReorder {
  /** A room is held or dragged: the panel does not redraw the lists under it. */
  active(): boolean;
  /** The panel closes: a drag in progress is dropped where it began. */
  stop(): void;
}

interface RoomDrag {
  lane: RoomLane;
  list: HTMLElement;
  scroller: Element | null;
  item: HTMLElement;
  items: HTMLElement[];
  ids: string[];
  extents: Extent[];
  from: number;
  to: number;
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  /** Where the pointer went down, along the list from its start. */
  startAlong: number;
  started: boolean;
  settling: boolean;
  holdTimer: number;
  frame: number;
}

export function roomReorder(root: ShadowRoot | HTMLElement, host: RoomReorderHost): RoomReorder {
  let drag: RoomDrag | null = null;
  let clickBlockedUntil = 0;

  const horizontal = (lane: RoomLane): boolean => lane.axis === 'x';
  // a point along the list, from its start: the list's box moves as what holds it scrolls, the strip scrolls inside itself
  const along = (lane: RoomLane, list: HTMLElement, clientX: number, clientY: number): number => {
    const box = list.getBoundingClientRect();
    return horizontal(lane) ? clientX - box.left + list.scrollLeft : clientY - box.top + list.scrollTop;
  };
  const extentOf = (lane: RoomLane, list: HTMLElement, item: HTMLElement): Extent => {
    const box = item.getBoundingClientRect();
    const listBox = list.getBoundingClientRect();
    if (horizontal(lane)) {
      const start = box.left - listBox.left + list.scrollLeft;
      return {start, end: start + box.width};
    }
    const start = box.top - listBox.top + list.scrollTop;
    return {start, end: start + box.height};
  };
  const shift = (lane: RoomLane, by: number): string =>
    by ? (horizontal(lane) ? `${by}px 0` : `0 ${by}px`) : '';
  const laneOf = (target: Element): {lane: RoomLane; list: HTMLElement; item: HTMLElement} | null => {
    for (const lane of host.lanes) {
      const item = target.closest?.<HTMLElement>(lane.item);
      const list = lane.list();
      if (item && list?.contains(item)) return {lane, list, item};
    }
    return null;
  };
  const itemsOf = (lane: RoomLane, list: HTMLElement): HTMLElement[] => [
    ...list.querySelectorAll<HTMLElement>(lane.item),
  ];
  // each room carries its id (RoomLane.item)
  const idOf = (item: HTMLElement): string => item.dataset.room as string;

  function begin(): void {
    // it runs only while a room is held
    const held = drag!;
    held.started = true;
    held.item.setPointerCapture?.(held.pointerId);
    held.list.classList.add('reordering');
    held.item.classList.add('room-lifted');
    if (held.touch) navigator.vibrate?.(12);
    follow();
    scrollLoop();
  }

  function follow(): void {
    // it runs only while a room is dragged
    const held = drag!;
    const travelled = along(held.lane, held.list, held.x, held.y) - held.startAlong;
    const offset = clampOffset(held.extents, held.from, travelled);
    held.to = dropIndex(held.extents, held.from, offset);
    held.item.style.translate = shift(held.lane, offset) || '0 0';
    held.items.forEach((item, index) => {
      if (index !== held.from)
        item.style.translate = shift(held.lane, makeWay(held.extents, index, held.from, held.to));
    });
  }

  // a room held near an end of what scrolls scrolls it, and keeps following the pointer as it does
  function scrollLoop(): void {
    const held = drag;
    if (!held?.started || held.settling) return;
    const scroller = held.scroller;
    if (scroller) {
      // the page's own scrolling element is as tall as the page: its edges are the window's
      const page = scroller === document.scrollingElement;
      const box = page ? new DOMRect(0, 0, innerWidth, innerHeight) : scroller.getBoundingClientRect();
      const point = horizontal(held.lane) ? held.x : held.y;
      const near = horizontal(held.lane) ? box.left : box.top;
      const far = horizontal(held.lane) ? box.right : box.bottom;
      let by = 0;
      if (point < near + EDGE_SCROLL_PX) by = -EDGE_SCROLL_STEP_PX;
      else if (point > far - EDGE_SCROLL_PX) by = EDGE_SCROLL_STEP_PX;
      if (by) {
        const before = horizontal(held.lane) ? scroller.scrollLeft : scroller.scrollTop;
        if (horizontal(held.lane)) scroller.scrollLeft += by;
        else scroller.scrollTop += by;
        const after = horizontal(held.lane) ? scroller.scrollLeft : scroller.scrollTop;
        if (after !== before) follow();
      }
    }
    held.frame = requestAnimationFrame(scrollLoop);
  }

  function clear(held: RoomDrag): void {
    clearTimeout(held.holdTimer);
    cancelAnimationFrame(held.frame);
    held.list.classList.remove('reordering', 'settling');
    held.item.classList.remove('room-lifted');
    for (const item of held.items) item.style.translate = '';
  }

  function cancel(): void {
    if (!drag) return;
    clear(drag);
    drag = null;
  }

  function drop(): void {
    // it runs only while a room is dragged
    const held = drag!;
    held.settling = true;
    cancelAnimationFrame(held.frame);
    clickBlockedUntil = Date.now() + CLICK_AFTER_DROP_MS;
    if (held.to === held.from) {
      cancel();
      return;
    }
    // the room glides into its place; then the lists are drawn anew in the new order
    held.list.classList.add('settling');
    held.item.style.translate = shift(held.lane, settleOffset(held.extents, held.from, held.to));
    window.setTimeout(() => {
      if (drag !== held) return;
      const ids = moved(held.ids, held.from, held.to);
      clear(held);
      drag = null;
      host.commit(ids);
    }, SETTLE_MS);
  }

  const listen = <Type extends keyof HTMLElementEventMap>(
    type: Type,
    listener: (e: HTMLElementEventMap[Type]) => void,
    options?: AddEventListenerOptions,
  ): void => root.addEventListener(type, listener as EventListener, options);

  listen('pointerdown', e => {
    if (drag || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // the events here come from the panel's elements
    const found = laneOf(e.target as Element);
    if (!found || found.list.inert || !host.allowed()) return;
    const {lane, list, item} = found;
    const items = itemsOf(lane, list);
    if (items.length < 2) return;
    const touch = e.pointerType !== 'mouse';
    drag = {
      lane,
      list,
      scroller: lane.scroller(),
      item,
      items,
      ids: items.map(idOf),
      extents: items.map(each => extentOf(lane, list, each)),
      from: items.indexOf(item),
      to: items.indexOf(item),
      pointerId: e.pointerId,
      touch,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      startAlong: along(lane, list, e.clientX, e.clientY),
      started: false,
      settling: false,
      holdTimer: 0,
      frame: 0,
    };
    if (touch) {
      const held = drag;
      held.holdTimer = window.setTimeout(() => {
        if (drag === held && !held.started) begin();
      }, TOUCH_HOLD_MS);
    }
  });

  listen('pointermove', e => {
    const held = drag;
    if (!held || e.pointerId !== held.pointerId || held.settling) return;
    held.x = e.clientX;
    held.y = e.clientY;
    if (!held.started) {
      const far = Math.hypot(held.x - held.startX, held.y - held.startY);
      if (held.touch) {
        if (far > TOUCH_SLOP_PX) cancel();
      } else if (far > MOUSE_START_PX) begin();
      return;
    }
    e.preventDefault();
    follow();
  });

  listen('pointerup', e => {
    const held = drag;
    if (!held || e.pointerId !== held.pointerId || held.settling) return;
    if (held.started) drop();
    else cancel();
  });

  listen('pointercancel', e => {
    if (drag && e.pointerId === drag.pointerId && !drag.settling) cancel();
  });

  // once a finger has lifted a room, nothing scrolls under it
  listen(
    'touchmove',
    e => {
      if (drag?.started) e.preventDefault();
    },
    {passive: false},
  );

  // a long press is not the browser's menu (Android) while a room may be lifted
  listen('contextmenu', e => {
    if (drag) e.preventDefault();
  });

  // the click that ends a drag does not open the room
  listen(
    'click',
    e => {
      if (Date.now() >= clickBlockedUntil || !laneOf(e.target as Element)) return;
      clickBlockedUntil = 0;
      e.preventDefault();
      e.stopPropagation();
    },
    {capture: true},
  );

  listen('keydown', e => {
    if (e.key === 'Escape' && drag?.started && !drag.settling) {
      e.stopPropagation();
      cancel();
      return;
    }
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || drag) return;
    const found = laneOf(e.target as Element);
    if (!found || found.list.inert || !host.allowed()) return;
    const back = horizontal(found.lane) ? 'ArrowLeft' : 'ArrowUp';
    const forward = horizontal(found.lane) ? 'ArrowRight' : 'ArrowDown';
    if (e.key !== back && e.key !== forward) return;
    // Alt+← is the browser's Back: on a room it moves the room instead
    e.preventDefault();
    const items = itemsOf(found.lane, found.list);
    const from = items.indexOf(found.item);
    const to = from + (e.key === forward ? 1 : -1);
    if (to < 0 || to >= items.length) return;
    const id = idOf(found.item);
    host.commit(moved(items.map(idOf), from, to));
    // the list was drawn anew: the same room keeps the focus, in its new place
    const list = found.lane.list();
    const again = list ? itemsOf(found.lane, list).find(item => idOf(item) === id) : undefined;
    if (!again) return;
    // a row of “Rooms” holds the room's button beside its gear; a button of the strip is the room itself
    (again.querySelector('button') ?? again).focus({preventScroll: true});
    again.scrollIntoView({block: 'nearest', inline: 'nearest'});
    host.announce(again, to + 1, items.length);
  });

  return {
    active: () => !!drag?.started,
    stop: cancel,
  };
}
