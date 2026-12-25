// The home's 3D lent to a window (the window of a card's gear, look.ts): the one canvas there is moves into the window, and a
// picture of the home as it stood is left on the page. Nothing behind the window moves then (the owner, 2026-12-25), and only
// what the window shows is drawn. A second 3D for the window would take the graphics memory of a whole home again.
import type {SceneView} from '../core/scene.ts';

export interface ViewLoan {
  /** The 3D takes this place of the page. */
  place(box: DOMRect): void;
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
  picture.getContext('2d')?.drawImage(view.snapshot(), 0, 0, picture.width, picture.height);
  picture.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none';
  picture.setAttribute('aria-hidden', 'true');
  return picture;
}

export function lendView(view: SceneView): ViewLoan {
  // the element the 3D was made in (createView): it always has one, and that one stands in the page
  const host = view.renderer.domElement.parentElement!;
  const page = host.parentElement!;
  const picture = pictureOf(view, host);

  function place(box: DOMRect): void {
    const around = page.getBoundingClientRect();
    // whole pixels, outwards: no line of the picture is seen between the 3D and the window
    const left = Math.floor(box.left - around.left);
    const top = Math.floor(box.top - around.top);
    const right = Math.ceil(box.right - around.left);
    const bottom = Math.ceil(box.bottom - around.top);
    Object.assign(host.style, {
      inset: 'auto',
      left: `${left}px`,
      top: `${top}px`,
      width: `${right - left}px`,
      height: `${bottom - top}px`,
    });
    if (picture.nextElementSibling !== host) host.before(picture);
  }

  function cover(): void {
    for (const property of ['inset', 'width', 'height']) host.style.removeProperty(property);
    if (picture.previousElementSibling !== host) host.after(picture);
  }

  function end(): void {
    cover();
    // the first frame is drawn before the canvas has its size back, the second one with it
    void view
      .nextFrame()
      .then(() => view.nextFrame())
      .then(() => picture.remove());
  }

  cover();
  return {place, cover, end};
}
