import {isWaterValve} from './devices.ts';
import type {HaEntityItem, HassEntityState} from './types.ts';
import type {SwitchPower} from './switches.ts';

export function supportsHeatingSignal(model: string): boolean {
  return model === 'radiator' || model === 'convector' || model === 'towelRail' || model === 'gasBoiler';
}

export interface ValveReading {
  motion?: 'opening' | 'closing';
  position?: number;
}

// Many heating valves are plain relays. Keep unlabelled relays available, even without an area.
export function heatingSources(entities: HaEntityItem[], area?: string | null): HaEntityItem[] {
  const named = (item: HaEntityItem): boolean =>
    /klapan|valve|trv/i.test(item.entity) || isWaterValve({domain: 'cover', name: item.name});
  function candidate(item: HaEntityItem): boolean {
    if (isWaterValve(item)) return true;
    if (['switch', 'input_boolean'].includes(item.domain)) return true;
    if (item.domain === 'binary_sensor')
      return !item.cls || ['opening', 'heat', 'running'].includes(item.cls) || named(item);
    return ['sensor', 'number', 'input_number'].includes(item.domain) && item.unit === '%' && !item.cls;
  }
  const rank = (item: HaEntityItem): number =>
    (named(item) || item.domain === 'valve' ? 2 : 0) + (area && item.area === area ? 1 : 0);
  return entities.filter(candidate).sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name));
}

/** A separate valve or output reading takes priority over heat demand, even when its last reading has gone stale. */
export function heatingSignalPower(entity: string, state: HassEntityState | null | undefined): SwitchPower {
  const missing = {icon: 'flame', ok: false, on: false};
  const value = state?.state?.trim();
  if (!value) return missing;
  const domain = entity.split('.')[0];
  const power = (on: boolean, valve?: ValveReading): SwitchPower => ({icon: 'flame', ok: true, on, valve});
  if (['switch', 'binary_sensor', 'input_boolean'].includes(domain))
    return value === 'on' || value === 'off' ? power(value === 'on') : missing;
  if (['sensor', 'number', 'input_number'].includes(domain)) {
    const position = Number(value);
    return state?.attributes.unit_of_measurement === '%' && position >= 0 && position <= 100
      ? power(position > 0, {position})
      : missing;
  }
  if (domain !== 'valve' && domain !== 'cover') return missing;
  const reported = state?.attributes.current_position;
  if (value === 'closed') return power(false, reported === 0 ? {position: 0} : undefined);
  const position = typeof reported === 'number' && reported >= 0 && reported <= 100 ? reported : undefined;
  if (value === 'opening' || value === 'closing')
    return power(position == null ? value === 'closing' : position > 0, {motion: value, position});
  if (value === 'open') return power(position !== 0, {position});
  return missing;
}
