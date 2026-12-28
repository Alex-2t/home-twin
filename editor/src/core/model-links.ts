// A model owns its readings even when it has no device placement. Both editor
// steps use this list of capabilities, including things built from parts.
import {smartIds, gardenLightIds} from './accessories.ts';
import {isLive} from './live-places.ts';
import {supportsHeatingSignal} from './radiator.ts';
import {vehicleFields} from './vehicle.ts';
import type {FurnitureItem, Plan} from './types.ts';

type LinkKind = 'vehicle' | 'heating' | 'light' | 'parts' | 'status';

export interface ModelLinks {
  item: FurnitureItem;
  kind: LinkKind;
  entities: string[];
}

function linkKind(item: FurnitureItem): LinkKind | undefined {
  if (item.model === 'car') return 'vehicle';
  if (supportsHeatingSignal(item.model)) return 'heating';
  if (gardenLightIds.has(item.model)) return 'light';
  if (item.model === 'parts' && isLive(item.parts)) return 'parts';
  if (smartIds.has(item.model)) return 'status';
}

export function modelLinks(item: FurnitureItem): ModelLinks | undefined {
  const kind = linkKind(item);
  if (!kind) return;
  const values =
    kind === 'vehicle' ? vehicleFields.map(field => item.vehicle?.[field]) : [item.displayEntity];
  const entities = values.filter((id): id is string => !!id);
  return {item, kind, entities: [...new Set(entities)]};
}

// A switch can serve several models or several readings. Never offer it as
// spare on another floor, even when the two floors share a Home Assistant area.
export function modelSwitches(plan: Pick<Plan, 'furniture' | 'storeys'>): Set<string> {
  const used = new Set<string>();
  for (const floor of [plan, ...(plan.storeys ?? [])])
    for (const item of floor.furniture)
      for (const entity of modelLinks(item)?.entities ?? [])
        if (entity.startsWith('switch.')) used.add(entity);
  return used;
}
