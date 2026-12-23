// "+ Roof" on the house in the 3D of the "Environment" step, over each terrace or balcony with no roof. A press on the room
// itself opens the same choice (modes/outside.ts), but nothing said so: its tip is seen only by a mouse that happens to pass
// over it, and a phone has none (the owner, 2026-12-23). A room behind the house has no button until it is turned into view.
import {t} from '../i18n/i18n.ts';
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
  /** The plan changed: the buttons are looked at again with the next frame. */
  changed(): void;
}

/** A spot of the 3D: a point of the plan and its height, metres. */
interface Spot {
  point: Point;
  height: number;
}

interface Invite {
  button: HTMLElement;
  key: string;
  spot: Spot;
}

/** How long the view stands still before what hides a room is looked for: reading the model for it takes a few frames. */
const SETTLED_MS = 150;
/** A room not seen may be one whose walls are not built yet: looked for again this often, this many times. */
const AGAIN_MS = 600;
const AGAIN_TIMES = 5;
/** While the view turns, a button is looked at this often: whether the house has come in front of it. */
const TURNING_LOOK_MS = 150;
/** A camera's change smaller than this is no move: after a turn it creeps on for seconds, by less and less. */
const STILL_CAMERA = 0.001;
/** How high up a railing its button may stand, metres. */
const RAILING_MIDDLE_METRES = 0.6;

/** Where a room's button may stand, the best first: the middle of its floor, then its sides. */
function spotsOf({place}: OutdoorPart): Spot[] {
  const {polygon} = place.room;
  const middle: Point = [
    polygon.reduce((sum, [x]) => sum + x, 0) / polygon.length,
    polygon.reduce((sum, [, y]) => sum + y, 0) / polygon.length,
  ];
  const sides = polygon.map(([ax, ay], index): Spot => {
    const [bx, by] = polygon[(index + 1) % polygon.length];
    return {point: [(ax + bx) / 2, (ay + by) / 2], height: place.floor + RAILING_MIDDLE_METRES};
  });
  return [{point: middle, height: place.floor}, ...sides];
}

export function createRoofInvites(host: RoofInviteHost): RoofInvites {
  const layer = el(`<div class="roof-invites" hidden></div>`);
  let frame = 0;
  let invites: Invite[] = [];
  let isStale = true;
  let looksLeft = AGAIN_TIMES;
  let lookedAt = 0;
  let cameraWas: number[] = [];
  let movedAt = 0;
  let turnLookedAt = 0;

  /**
   * The camera as it stands, its frame with it (a panel folded away moves the frame alone). The Sky island's slow floating is
   * not a move.
   */
  function cameraNow(): number[] {
    const {camera, renderer} = host.view();
    const {position, quaternion, zoom, left, right, top, bottom} = camera;
    const {clientWidth, clientHeight} = renderer.domElement;
    const frameNow = [zoom, left, right, top, bottom, clientWidth, clientHeight];
    return [...position.toArray(), ...quaternion.toArray(), ...frameNow];
  }

  /** Whether a room's spot is seen from here, not hidden by the house. */
  function isSeen({point, height}: Spot, key: string, parts: OutdoorPart[]): boolean {
    const view = host.view();
    const canvas = view.renderer.domElement.getBoundingClientRect();
    const [x, y] = view.project(point, height);
    if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) return false;
    const hit = view.pick(canvas.left + x, canvas.top + y);
    return !!hit && outdoorPartAt(parts, hit.p, hit.height)?.key === key;
  }

  /** The buttons made again for the plan and the view as they are; false: some room offered a roof is not seen. */
  function makeAgain(): boolean {
    const parts = host.parts();
    const offered = parts.filter(host.isOffered);
    invites = [];
    for (const part of offered) {
      const spot = spotsOf(part).find(place => isSeen(place, part.key, parts));
      if (!spot) continue;
      const name = part.room.name || '';
      const button = el(
        `<button class="roof-invite" aria-label="${esc(`${name}: ${t('Choose its roof')}`)}">${icon('plus', 13)}<span>${esc(t('Roof'))}</span></button>`,
      );
      button.onclick = () => {
        const now = host.parts().find(({key}) => key === part.key);
        if (now) host.choose(now);
      };
      invites.push({button, key: part.key, spot});
    }
    layer.replaceChildren(...invites.map(({button}) => button));
    return invites.length === offered.length;
  }

  /** The buttons the house has come in front of go while it is still being turned. */
  function hideCovered(): void {
    const parts = host.parts();
    for (const {button, key, spot} of invites) button.hidden = !isSeen(spot, key, parts);
  }

  function place(): void {
    for (const {button, spot} of invites) {
      const [x, y] = host.view().project(spot.point, spot.height);
      button.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    }
  }

  function look(now: number): void {
    frame = requestAnimationFrame(look);
    layer.hidden = !host.isShown();
    if (layer.hidden) {
      staleNow();
      return;
    }
    const canvasHost = host.view().renderer.domElement.parentElement;
    if (canvasHost && layer.parentElement !== canvasHost) canvasHost.append(layer);
    const camera = cameraNow();
    place();
    if (camera.some((value, index) => !(Math.abs(value - cameraWas[index]) < STILL_CAMERA))) {
      cameraWas = camera;
      movedAt = now;
      staleNow();
      if (now - turnLookedAt >= TURNING_LOOK_MS) {
        turnLookedAt = now;
        hideCovered();
      }
    }
    if (!isStale || now - movedAt < SETTLED_MS || now - lookedAt < AGAIN_MS) return;
    lookedAt = now;
    looksLeft -= 1;
    isStale = !makeAgain() && looksLeft > 0;
    place();
  }

  /** The buttons are to be looked at again, at once. */
  function staleNow(): void {
    isStale = true;
    looksLeft = AGAIN_TIMES;
    lookedAt = 0;
  }

  return {
    start() {
      staleNow();
      frame ||= requestAnimationFrame(look);
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      layer.remove();
    },
    changed: staleNow,
  };
}
