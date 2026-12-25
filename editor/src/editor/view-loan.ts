// The home's 3D lent to a window (the window of a gear, press-views.ts): the one canvas there is moves into the window, and a
// picture of the home as it stood takes its place on the page. Nothing behind the window moves then (the owner, 2026-12-25), and
// only what the window shows is drawn. A second 3D for the window would take the graphics memory of a whole home again.
//   It moves as an element, into a slot of the window: wherever the page has the 3D (the whole screen, a small window over the
// plan, put away), the window shows it whole.
import type {SceneView} from '../core/scene.ts';

export interface ViewLoan {
  /** The 3D goes into the window. */
  give(): void;
  /** The 3D is back in its place, under the picture: the floor and the camera change there unseen. */
  cover(): void;
  /** The loan is over: the picture goes once the home is drawn under it. */
  end(): void;
}

/** A picture of the home as the page shows it now, one pixel per CSS pixel: it stands dimmed behind a window. */
function pictureOf(view: SceneView, host: HTMLElement): HTMLCanvasElement {
  const picture = document.createElement('canvas');
  picture.width = host.clientWidth || 1;
  picture.height = host.clientHeight || 1;
  // the 3D put away in the editor has no place of its own to take a picture for
  const isSeen = host.clientWidth > 0 && host.clientHeight > 0;
  if (isSeen) picture.getContext('2d')?.drawImage(view.snapshot(), 0, 0, picture.width, picture.height);
  picture.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none';
  picture.setAttribute('aria-hidden', 'true');
  return picture;
}

/** Lends the 3D to the window in panel's shadow root that has a slot of this name. */
export function lendView(view: SceneView, panel: HTMLElement, slot: string): ViewLoan {
  // the element the 3D was made in (createView): it always has one
  const host = view.renderer.domElement.parentElement!;
  const picture = pictureOf(view, host);
  const isGiven = (): boolean => host.parentElement === panel;

  function give(): void {
    if (isGiven()) return;
    host.replaceWith(picture);
    host.slot = slot;
    panel.append(host);
  }

  function cover(): void {
    if (!isGiven()) return;
    host.removeAttribute('slot');
    picture.before(host);
  }

  function end(): void {
    cover();
    // the first frame is drawn before the canvas has its size back, the second one with it
    void view
      .nextFrame()
      .then(() => view.nextFrame())
      .then(() => picture.remove());
  }

  host.after(picture);
  return {give, cover, end};
}
