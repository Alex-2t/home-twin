// A finger's tap on the plan or on the 3D presses nothing that it has itself brought up. The browser sends a tap twice: as the
// finger's own events, which select a thing and open its panel, and then as a mouse's press and click, aimed anew at what is
// under the finger by that time. Where the panel had come up under the finger, the same tap pressed it: a tap on the kitchen
// repainted its cabinets with the swatch that was now there (the tablet check of 2026-12-24).

/** Where the presses are heard: a page's window, or the root of the card's own markup. */
type PressRoot = Pick<EventTarget, 'addEventListener'>;

const isCanvas = (target: EventTarget | undefined): boolean =>
  (target as Partial<Element> | undefined)?.localName === 'canvas';

export function stopTapThrough(root: PressRoot): void {
  /** The canvas the last finger went down on; null: it went down elsewhere, or it was a mouse. */
  let tapped: EventTarget | null = null;
  root.addEventListener(
    'pointerdown',
    event => {
      const {pointerType} = event as PointerEvent;
      const [target] = event.composedPath();
      tapped = target && pointerType !== 'mouse' && isCanvas(target) ? target : null;
    },
    {capture: true},
  );
  const keep = (event: Event): void => {
    // detail 0: a click of the keyboard or of our own code, not a finger's
    if (!tapped || !(event as MouseEvent).detail || event.composedPath()[0] === tapped) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  root.addEventListener('mousedown', keep, {capture: true});
  root.addEventListener('click', keep, {capture: true});
}
