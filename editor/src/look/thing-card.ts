// The card of a thing tapped in the home seen from inside (look.ts): the controls of the device it is, beside it in the 3D.
// Which device a thing is, and where its card fits on the view.
import {itemOf} from '../core/switches.ts';
import type {VacuumSpot} from '../core/devices.ts';
import type {Plan, PlanDevice} from '../core/types.ts';

/** What of a home tells which device a thing is. */
export interface ThingsOfHome {
  plan: Pick<Plan, 'devices' | 'furniture'> & Partial<Pick<Plan, 'switches'>>;
  /** The robot vacuums with their docks (devices.ts vacuumSpots). */
  vacuums: VacuumSpot[];
}

/** What was tapped (scene.ts pick). */
export interface TappedThing {
  item: string | null;
  opening: string | null;
}

/** The Home Assistant entity a thing tapped is, or is powered by; null: none. */
export function entityOfThing({item, opening}: TappedThing, {plan, vacuums}: ThingsOfHome): string | null {
  const devices: PlanDevice[] = plan.devices ?? [];
  if (opening) {
    // its opener, not the sensor beside it
    const onDoor = devices.filter(device => device.opening === opening);
    return onDoor.find(({entity}) => entity.startsWith('cover.'))?.entity ?? null;
  }
  if (!item) return null;
  const device = devices.find(({furn}) => furn === item);
  if (device) return device.entity;
  const robot = vacuums.find(({f}) => f.id === item);
  if (robot) return robot.id;
  return (plan.switches ?? []).find(note => itemOf(plan, note)?.id === item)?.entity ?? null;
}

/** A box on the page, or on the view: its left and top, and its size. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Between the thing and its card, and between the card and the edges of the view.
const FROM_THING_PX = 18;
const FROM_EDGE_PX = 12;

/** How tall a card can be to stand whole in the part of the view that is free. */
export function tallestCard(view: Box): number {
  return Math.max(0, view.height - 2 * FROM_EDGE_PX);
}

/**
 * Where a card's top left corner goes for a thing at this spot: over it, in the middle; under it where there is no room above;
 * always whole in the part of the view that is free. null: the thing is out of the view, and so is its card.
 */
export function cardSpot(
  thing: [number, number],
  card: Pick<Box, 'width' | 'height'>,
  view: Box,
): [number, number] | null {
  const [x, y] = thing;
  const right = view.left + view.width;
  const bottom = view.top + view.height;
  if (x < view.left || x > right || y < view.top || y > bottom) return null;
  const within = (at: number, from: number, to: number): number =>
    Math.max(from + FROM_EDGE_PX, Math.min(to - FROM_EDGE_PX, at));
  const left = within(x - card.width / 2, view.left, right - card.width);
  const above = y - FROM_THING_PX - card.height;
  const below = y + FROM_THING_PX;
  const top = above >= view.top + FROM_EDGE_PX ? above : below;
  return [left, within(top, view.top, bottom - card.height)];
}
