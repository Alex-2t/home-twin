// "+ Roof" on the house in the 3D of the "Environment" step, over each terrace or balcony with no roof. A press on the room
// itself opens the same choice (modes/outside.ts), but nothing said so: its tip is seen only by a mouse that happens to pass
// over it, and a phone has none (the owner, 2026-12-23). Each button hangs over one spot of its room, whichever way the house
// is turned, and fades out while the house is in front of it.
import {t} from '../i18n/i18n.ts';
import {labelPoint} from '../core/geometry.ts';
import {outdoorPartAt, type OutdoorPart} from '../core/roof.ts';
import type {SceneView} from '../core/scene.ts';
import type {Point} from '../core/types.ts';
import {el, esc} from './ui.ts';
import {icon} from './icons.ts';

/** What the buttons need of the step. */
export interface RoofInviteHost {
  view: () => SceneView;
  /** Whether the 3D is large and shows the home from outside in this step. */
  isShown: () => boolean;
  /** Every outdoor room of the home as it is now, and which of them are offered a roof. */
  parts: () => OutdoorPart[];
  isOffered: (part: OutdoorPart) => boolean;
  choose: (part: OutdoorPart) => void;
}

export interface RoofInvites {
  start(): void;
  stop(): void;
  /** The plan changed: the buttons are made again with the next frame. */
  changed(): void;
}

/** A button and the spot of the 3D it hangs over: a point of the plan and its height, metres. */
interface Invite {
  button: HTMLElement;
  key: string;
  point: Point;
  height: number;
}

/** How high over the room's floor its button hangs, metres: about the top of a railing. */
const BUTTON_HEIGHT_METRES = 1;
/** Whether the house is in front of a button is looked at this often while the view turns: it reads the model. */
const LOOK_MS = 120;
/** After a change the model is built a little later: looked at again this often, this many times. */
const AGAIN_MS = 600;
const AGAIN_TIMES = 5;
/** A camera's change smaller than this is no move: after a turn it creeps on for seconds, by less and less. */
const STILL_CAMERA = 0.001;
/** Something this much nearer to the eye than the button's spot is in front of it, metres. */
const IN_FRONT_METRES = 0.05;

export function createRoofInvites(host: RoofInviteHost): RoofInvites {
  const layer = el(`<div class="roof-invites" hidden></div>`);
  let frame = 0;
  let isListening = false;
  let invites: Invite[] = [];
  let isStale = true;
  let looksLeft = 0;
  let lookedAt = 0;
  let lookedFrom: number[] = [];

  /** The camera as it stands, its zoom with it. The Sky island's slow floating is not a move. */
  function cameraNow(): number[] {
    const {position, quaternion, zoom} = host.view().camera;
    return [...position.toArray(), ...quaternion.toArray(), zoom];
  }

  function hasTurned(): boolean {
    return cameraNow().some((value, index) => !(Math.abs(value - lookedFrom[index]) < STILL_CAMERA));
  }

  /** Whether the house is in front of a button's spot. The room's own railing is not: the button hangs over it. */
  function isCovered({key, point, height}: Invite, parts: OutdoorPart[]): boolean {
    const view = host.view();
    const canvas = view.renderer.domElement.getBoundingClientRect();
    const [x, y] = view.project(point, height);
    const hit = view.pick(canvas.left + x, canvas.top + y);
    if (!hit) return false;
    // the plan's (x, y) at height z is three's (x, z, −y)
    const {position} = view.camera;
    const towards = position.clone().set(hit.p[0] - point[0], hit.height - height, point[1] - hit.p[1]);
    const ahead = view.camera.getWorldDirection(position.clone());
    if (towards.dot(ahead) > -IN_FRONT_METRES) return false;
    return outdoorPartAt(parts, hit.p, hit.height)?.key !== key;
  }

  function hideCovered(now: number): void {
    lookedAt = now;
    lookedFrom = cameraNow();
    if (!invites.length) return;
    const parts = host.parts();
    for (const invite of invites) invite.button.classList.toggle('is-covered', isCovered(invite, parts));
  }

  /** A room's button, not seen until it is known that the house is not in front of it. */
  function buttonFor({key, room}: OutdoorPart): HTMLElement {
    const label = `${room.name || t('Room')}: ${t('Choose its roof')}`;
    // the one there already stays, or it would blink at every change of the plan
    const same = invites.find(
      invite => invite.key === key && invite.button.getAttribute('aria-label') === label,
    );
    if (same) return same.button;
    const button = el(
      `<button class="roof-invite is-covered" aria-label="${esc(label)}">${icon('plus', 13)}<span>${esc(t('Roof'))}</span></button>`,
    );
    button.onclick = () => {
      const now = host.parts().find(part => part.key === key);
      if (now) host.choose(now);
    };
    // the wheel over a button zooms the home under it
    const zoomUnder = (event: WheelEvent): void => {
      event.preventDefault();
      host.view().renderer.domElement.dispatchEvent(new WheelEvent('wheel', event));
    };
    button.addEventListener('wheel', zoomUnder, {passive: false});
    return button;
  }

  /** The buttons made again for the plan as it is. */
  function makeAgain(): void {
    invites = host
      .parts()
      .filter(host.isOffered)
      .map(part => ({
        button: buttonFor(part),
        key: part.key,
        point: labelPoint(part.place.room.polygon),
        height: part.place.floor + BUTTON_HEIGHT_METRES,
      }));
    const buttons = invites.map(({button}) => button);
    const isSame =
      buttons.length === layer.children.length &&
      buttons.every((button, at) => layer.children[at] === button);
    if (!isSame) layer.replaceChildren(...buttons);
  }

  function place(): void {
    if (!frame) return;
    for (const {button, point, height} of invites) {
      const [x, y] = host.view().project(point, height);
      button.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    }
  }

  function look(now: number): void {
    frame = requestAnimationFrame(look);
    layer.hidden = !host.isShown();
    if (layer.hidden) {
      isStale = true;
      return;
    }
    const canvasHost = host.view().renderer.domElement.parentElement;
    if (canvasHost && layer.parentElement !== canvasHost) canvasHost.append(layer);
    if (isStale) {
      isStale = false;
      looksLeft = AGAIN_TIMES;
      makeAgain();
      place();
      hideCovered(now);
      return;
    }
    if (looksLeft > 0 && now - lookedAt >= AGAIN_MS) {
      looksLeft -= 1;
      hideCovered(now);
      return;
    }
    if (now - lookedAt >= LOOK_MS && hasTurned()) hideCovered(now);
  }

  return {
    start() {
      isStale = true;
      if (!isListening) host.view().onDrawn(place);
      isListening = true;
      frame ||= requestAnimationFrame(look);
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      layer.remove();
    },
    changed() {
      isStale = true;
    },
  };
}
