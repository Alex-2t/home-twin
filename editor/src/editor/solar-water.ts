// The water the collectors on the roof heat (the owner, 2026-12-24): how warm it is and how warm the collectors are, from the
// sensors chosen in the plan. Home Assistant has no one place that says which sensors these are, as its Energy dashboard does
// for solar panels, so with none chosen the glass stays dark.
import {t} from '../i18n/i18n.ts';
import type {HaLayer, RoofSolar} from '../core/types.ts';
import type {SolarReading, SolarReadings} from '../core/solar-reading.ts';
import {degrees} from '../look/weather.ts';
import {powerReading, type SolarOutput} from './solar-output.ts';

type States = Pick<HaLayer, 'entity'>;

/** A temperature as its entity gives it: a sensor's state, or the water in a water heater; null: not known. */
function temperatureOf(ha: States, entity: string | undefined): number | null {
  const state = entity ? ha.entity(entity) : null;
  if (!entity || !state) return null;
  const value = entity.startsWith('water_heater.') ? state.attributes.current_temperature : state.state;
  const number = typeof value === 'string' && !value.trim() ? NaN : Number(value ?? NaN);
  return Number.isFinite(number) ? number : null;
}

/** What is lit on the collectors: the water, under it the collectors; null: neither is known. */
export function waterReading(ha: States, solar: RoofSolar | undefined): SolarReading | null {
  const water = temperatureOf(ha, solar?.water);
  const collector = temperatureOf(ha, solar?.collector);
  if (water == null && collector == null) return null;
  // one number alone says what it is of
  const about = water == null ? t('Collector temperature') : t('Water temperature');
  return {
    value: degrees(water ?? collector!), // one of them is known
    unit: '',
    more: water == null || collector == null ? about : t('Collector {0}', degrees(collector)),
    // the sun warms the water while the collectors are warmer than it
    isOn: water == null || collector == null || collector > water,
  };
}

/** Both readings on the roof: what the panels make, and the water. */
export function solarReadings(output: SolarOutput, ha: States, solar: RoofSolar | undefined): SolarReadings {
  return {power: powerReading(output), water: waterReading(ha, solar)};
}
