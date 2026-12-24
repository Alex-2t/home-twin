// What the home's solar panels make (D-153): the power now and the energy since midnight, from Home Assistant. With nothing
// set in the plan they are what its Energy dashboard counts as solar: all its solar sources together. A sensor chosen in the
// plan takes the dashboard's place.
//
// The energy today is what the sensor's statistics grew by since the home's midnight, not the sensor's state: some inverters
// count from zero each day, others for their whole life, and the growth is right for both.
import {t} from '../i18n/i18n.ts';
import type {HaEnergyPrefs, HaLayer, HaSensor, Plan, RoofSolar} from '../core/types.ts';
import {useOf} from '../core/solar-kinds.ts';
import type {SolarReading} from '../core/solar-reading.ts';
import {formatNumber, formatPower} from '../look/stats.ts';
import {atMinute} from './solar.ts';

/** What the panels make: kilowatts now, kilowatt-hours since midnight; null: not known. */
export interface SolarOutput {
  power: number | null;
  today: number | null;
}

/** Home Assistant's sensors of it: several where a home has several inverters. */
export interface SolarSources {
  power: string[];
  energy: string[];
}

/** What is read of Home Assistant here. */
export type SolarHa = Pick<HaLayer, 'entity' | 'energy' | 'statistics'> &
  Partial<Pick<HaLayer, 'sensors' | 'homeConfig'>>;

/** How often the Energy dashboard's settings are read again, and the energy today, ms. Statistics grow every five minutes. */
const SETTINGS_MS = 10 * 60_000;
const TODAY_MS = 5 * 60_000;

/** A unit's size in kilowatts or kilowatt-hours. */
const KILO: Record<string, number> = {W: 0.001, kW: 1, MW: 1000, Wh: 0.001, kWh: 1, MWh: 1000};

/**
 * The power sensor of the device an energy meter is on, where the device has only one: an inverter with several (each string,
 * the grid, the load) does not say which of them is the panels'.
 */
function powerBeside(energy: string, sensors: HaSensor[]): string | null {
  const device = sensors.find(sensor => sensor.entity === energy)?.device;
  if (!device) return null;
  const meters = sensors.filter(
    sensor => sensor.device === device && sensor.cls === 'power' && !sensor.hidden,
  );
  return meters.length === 1 ? meters[0].entity : null;
}

/** The sensors of what the panels make: the plan's own, else the Energy dashboard's. */
export function solarSources(
  solar: Pick<RoofSolar, 'power' | 'energy'> | undefined,
  settings: Pick<HaEnergyPrefs, 'solar'> | null,
  sensors: HaSensor[] = [],
): SolarSources {
  const counted = settings?.solar ?? [];
  const energy = solar?.energy ? [solar.energy] : counted.map(source => source.energy);
  if (solar?.power) return {power: [solar.power], energy};
  const power = counted.map(source => source.power ?? powerBeside(source.energy, sensors));
  // one inverter's power is not the home's: with another's unknown, none is shown
  return {power: power.every(entity => entity != null) ? power : [], energy};
}

/** A sensor's number in kilowatts or kilowatt-hours; null: not known, or a unit that is neither. */
function inKilo(ha: Pick<HaLayer, 'entity'>, entity: string): number | null {
  const state = ha.entity(entity);
  const value = state?.state.trim() ? Number(state.state) : NaN;
  const size = KILO[String(state?.attributes.unit_of_measurement ?? '')];
  return Number.isFinite(value) && size ? value * size : null;
}

/** The power now of all of them together, kW; null: none is known. An inverter asleep draws a little: that is 0. */
export function solarPower(ha: Pick<HaLayer, 'entity'>, sensors: string[]): number | null {
  const known = sensors.map(sensor => inKilo(ha, sensor)).filter(power => power != null);
  return known.length
    ? Math.max(
        0,
        known.reduce((sum, power) => sum + power, 0),
      )
    : null;
}

/** The energy since midnight of all of them together, kWh; null: not known. */
export async function solarToday(
  ha: Pick<HaLayer, 'entity' | 'statistics'>,
  sensors: string[],
  midnight: number,
  now: number,
): Promise<number | null> {
  if (!sensors.length) return null;
  const answer = await ha.statistics(sensors, {
    start: midnight,
    end: now,
    period: '5minute',
    types: ['change'],
  });
  let total: number | null = null;
  for (const sensor of sensors) {
    const rows = answer[sensor];
    // Home Assistant keeps no statistics of a sensor with no state class: its state is all there is
    const hasNone = !rows?.length && !ha.entity(sensor)?.attributes.state_class;
    const made = hasNone
      ? inKilo(ha, sensor)
      : rows?.length
        ? rows.reduce((sum, row) => sum + (row.change ?? 0), 0)
        : null;
    if (made != null) total = (total ?? 0) + made;
  }
  return total == null ? null : Math.max(0, total);
}

/** Less than this is written as 0 kW: it would read 0.00. */
const NO_POWER_KW = 0.005;

/** What is lit on the panels in the 3D; null: nothing is known. */
export function powerReading({power, today}: SolarOutput): SolarReading | null {
  const energy = today == null ? null : `${formatNumber(today)} ${t('kWh')}`;
  if (power != null) {
    const isOn = power >= NO_POWER_KW;
    const [value, unit] = parted(isOn ? formatPower(power) : `0 ${t('kW')}`);
    return {value, unit, more: energy && t('{0} today', energy), isOn};
  }
  if (!energy) return null;
  const [value, unit] = parted(energy);
  return {value, unit, more: t('Energy today'), isOn: false};
}

/** "3.2 kW" as its number and its unit: the number may have a space of its own ("1 234 kWh"). */
function parted(written: string): [value: string, unit: string] {
  const at = written.lastIndexOf(' ');
  return at < 0 ? [written, ''] : [written.slice(0, at), written.slice(at + 1)];
}

/** Keeps what the panels make up to date while someone asks for it. */
export interface SolarReader {
  /** What is known now; asks Home Assistant again for what is old, and `changed` is called once it answers. */
  read(): SolarOutput;
  /** The sensors it is read from now. */
  sources(): SolarSources;
  /** The sensors the Energy dashboard counts as solar: read from with none set in the plan. */
  counted(): SolarSources;
  close(): void;
}

export function solarReader(host: {
  ha: SolarHa;
  plan: () => Pick<Plan, 'roof'>;
  /** Something new is known. */
  changed: () => void;
  now?: () => number;
}): SolarReader {
  const {ha, changed} = host;
  const now = host.now ?? Date.now;
  let settings: HaEnergyPrefs | null = null;
  let settingsAt = -Infinity;
  let today: {key: string; at: number; energy: number | null} | null = null;
  let asking = '';
  let timer: ReturnType<typeof setTimeout> | null = null;
  let isClosed = false;

  const solar = (): RoofSolar | undefined => host.plan().roof?.solar;
  const sources = (): SolarSources => solarSources(solar(), settings, ha.sensors?.() ?? []);
  const counted = (): SolarSources => solarSources(undefined, settings, ha.sensors?.() ?? []);

  function readSettings(): void {
    if (now() - settingsAt < SETTINGS_MS) return;
    settingsAt = now();
    ha.energy().then(
      answer => {
        settings = answer;
        if (!isClosed) changed();
      },
      () => {},
    );
  }

  /** The energy today, asked for again when it is old, when the sensors changed or a new day began. */
  function readToday(sensors: string[]): number | null {
    const at = now();
    const midnight = atMinute(at, 0, ha.homeConfig?.()?.time_zone);
    const key = JSON.stringify([midnight, sensors]);
    const known = today?.key === key ? today : null;
    if ((!known || at - known.at >= TODAY_MS) && asking !== key) {
      asking = key;
      const answered = (energy: number | null): void => {
        if (asking === key) asking = '';
        if (isClosed) return;
        today = {key, at, energy};
        changed();
      };
      solarToday(ha, sensors, midnight, at).then(answered, () => answered(known?.energy ?? null));
    }
    return known?.energy ?? null;
  }

  return {
    sources,
    counted,
    read() {
      const hasPanels = solar()?.blocks.some(block => useOf(block) === 'power');
      if (isClosed || !hasPanels) return {power: null, today: null};
      readSettings();
      const {power, energy} = sources();
      // at night no state changes, and a new day still begins
      timer ??= setTimeout(() => {
        timer = null;
        if (!isClosed) changed();
      }, TODAY_MS);
      return {power: solarPower(ha, power), today: energy.length ? readToday(energy) : null};
    },
    close() {
      isClosed = true;
      if (timer) clearTimeout(timer);
    },
  };
}
