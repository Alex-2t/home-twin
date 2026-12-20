import {getPosition, getTimes, getMoonPosition, getMoonIllumination} from 'suncalc';
import type {IslandHolidays, DayNightMode, HaLayer, HaWeather, Plan} from '../core/types.ts';

export type SunEvents = Pick<HaWeather, 'sunrise' | 'sunset'>;
const dayMs = 86400000;
const rad = Math.PI / 180;

export function homeLocation(lat: number | undefined, lng: number | undefined, north: number) {
  if (lat == null || lng == null) return null;
  if (![lat, lng, north].every(Number.isFinite)) return null;
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && north >= 0 && north <= 360)) return null;
  // City-scale precision is enough for the sky.
  return {lat: +lat.toFixed(2), lng: +lng.toFixed(2), north: north % 360};
}
export type HomeLocation = NonNullable<ReturnType<typeof homeLocation>>;

// The editor and the dashboard both follow the home, even on a remote device.
// Older projects may have their own orientation. Otherwise north is up.
export function assistantSunLocation({ha, plan}: {ha: HaLayer; plan: Pick<Plan, 'north'>}) {
  const north = plan.north ?? 0;
  const config = ha.homeConfig?.();
  const home = homeLocation(config?.latitude, config?.longitude, north);
  if (home) return home;
  const zone = ha.entity('zone.home')?.attributes;
  return homeLocation(zone?.latitude, zone?.longitude, north);
}

function smooth(low: number, high: number, value: number) {
  const k = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return k * k * (3 - 2 * k);
}

// Weather shows the next two events even when the home and browser use different time zones.
export function nextSunTimes(now: number, {lat, lng}: HomeLocation): SunEvents {
  const today = getTimes(new Date(now), lat, lng);
  const tomorrow = getTimes(new Date(now + dayMs), lat, lng);
  const next = (key: keyof SunEvents) =>
    [today[key], tomorrow[key]].find(d => d && +d > now)?.getTime() ?? null;
  return {sunrise: next('sunrise'), sunset: next('sunset')};
}

// Represent the home's calendar fields on a UTC axis for the preview slider.
// Live solar positions always use the actual instant, regardless of the viewer's time zone.
let zoneName: string | undefined;
let formatter: Intl.DateTimeFormat | undefined;
function wallClock(at: number, zone?: string) {
  if (zoneName !== zone) {
    zoneName = zone;
    formatter = undefined;
    if (zone) {
      try {
        formatter = new Intl.DateTimeFormat('en-US', {
          timeZone: zone,
          year: 'numeric',
          month: 'numeric',
          day: 'numeric',
          hour: 'numeric',
          minute: 'numeric',
          hourCycle: 'h23',
        });
      } catch {
        /* An unsupported zone falls back to the device clock. */
      }
    }
  }
  const instant = Math.floor(at / 60000) * 60000;
  if (!formatter) return instant - new Date(instant).getTimezoneOffset() * 60000;
  const parts = Object.fromEntries(formatter.formatToParts(at).map(p => [p.type, Number(p.value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
}

// Decorations follow the real home date even when the island slider shows midnight tomorrow.
export function holidaysActive(schedule: IslandHolidays | undefined, now: number, zone?: string): boolean {
  if (!schedule?.enabled) return false;
  const date = new Date(wallClock(now, zone)).toISOString().slice(5, 10);
  const {from, to} = schedule;
  return from <= to ? date >= from && date <= to : date >= from || date <= to;
}

export function clockMinutes(at: number, zone?: string) {
  const date = new Date(wallClock(at, zone));
  return date.getUTCHours() * 60 + date.getUTCMinutes();
}

export function atMinute(now: number, minute: number, zone?: string) {
  if (!zone) return new Date(now).setHours(0, minute, 0, 0);
  const start = Math.floor(wallClock(now, zone) / dayMs) * dayMs;
  const target = start + minute * 60000;
  // Check the offset again at the chosen hour, which may be across a DST transition.
  const guess = target + start - wallClock(start, zone);
  const adjusted = guess + target - wallClock(guess, zone);
  return wallClock(adjusted, zone) < target ? guess : adjusted;
}

// Sample the same sun as the scene. Only the date, location and schedule affect this strip.
export function dayGradient(now: number, home: HomeLocation | null, events: SunEvents | null, zone?: string) {
  const stops = [];
  for (let minute = 0; minute <= 1440; minute += 15) {
    const time = atMinute(now, minute, zone);
    const altitude = home
      ? getPosition(new Date(time), home.lat, home.lng).altitude
      : scheduledPosition(time, events, zone).altitude;
    let color = '#74bdea';
    if (altitude < -9) color = '#393673';
    else if (altitude < -3) color = '#92589a';
    else if (altitude < 2) color = '#f18b79';
    else if (altitude < 9) color = '#ffc474';
    else if (altitude < 15) color = '#ffe3a1';
    stops.push(color);
  }
  return 'linear-gradient(to right, ' + stops.join(',') + ')';
}

// Without coordinates, follow the profile's local wall clock, including on a DST change.
function scheduledPosition(now: number, events: SunEvents | null, zone?: string) {
  const rise = events?.sunrise == null ? 420 : clockMinutes(events.sunrise, zone);
  const set = events?.sunset == null ? 1140 : clockMinutes(events.sunset, zone);
  const length = (set - rise + 1440) % 1440 || 720;
  const elapsed = (clockMinutes(now, zone) - rise + 1440) % 1440;
  const night = elapsed >= length;
  const fraction = night ? (elapsed - length) / (1440 - length) : elapsed / length;
  const altitude = Math.sin(Math.PI * fraction) * 48;
  const azimuth = 90 + 180 * fraction;
  return {
    night,
    sunBearing: night ? azimuth + 180 : azimuth,
    altitude: night ? -altitude : altitude,
    body: {azimuth, altitude},
    phase: 0.5,
    moonlight: 1,
  };
}

function localPosition(now: number, {lat, lng}: HomeLocation) {
  const date = new Date(now);
  const sun = getPosition(date, lat, lng);
  const {sunrise, sunset, alwaysDown} = getTimes(date, lat, lng);
  const night = !!alwaysDown || (sunrise != null && now < +sunrise) || (sunset != null && now >= +sunset);
  const body = night ? getMoonPosition(date, lat, lng) : sun;
  const moon = night ? getMoonIllumination(date) : null;
  return {
    night,
    sunBearing: sun.azimuth,
    altitude: sun.altitude,
    body,
    phase: moon?.phase ?? 0.5,
    moonlight: moon ? moon.fraction * smooth(-1, 12, body.altitude) : 1,
  };
}

export function solarSky(
  now: number,
  mode: DayNightMode,
  home: HomeLocation | null,
  events: SunEvents | null,
  zone?: string,
) {
  // Manual previews stay usable even during polar day or night.
  const {night, body, sunBearing, altitude, phase, moonlight} =
    mode === 'auto'
      ? home
        ? localPosition(now, home)
        : scheduledPosition(now, events, zone)
      : {
          night: mode === 'night',
          sunBearing: 135,
          body: {azimuth: mode === 'night' ? 235 : 135, altitude: 40},
          altitude: mode === 'night' ? -35 : 40,
          phase: 0.5,
          moonlight: 1,
        };
  const daylight = smooth(0, 19, altitude);
  const month = new Date(wallClock(now, zone)).getUTCMonth();
  const season = Math.floor(((month + 1 + ((home?.lat ?? 0) < 0 ? 6 : 0)) % 12) / 3);
  const darkness = 1 - smooth(-9, 0, altitude);
  // North is the top of the plan (-Z). Both bearings increase clockwise.
  const heading = (body.azimuth + (home?.north ?? 0)) * rad;
  const up = Math.max(0.1, body.altitude) * rad;
  const east = Math.sin(heading) * Math.cos(up);
  const south = -Math.cos(heading) * Math.cos(up);
  const direction: [number, number, number] = [east, Math.sin(up), south];
  const brightness = smooth(-6, 16, altitude);
  return {
    night,
    season,
    dream: night,
    daylight,
    darkness,
    dawn: (1 - daylight) * (1 - darkness) * smooth(0, 0.65, Math.sin(sunBearing * rad)),
    phase,
    visibility: night ? smooth(-1, 3, body.altitude) * darkness : smooth(-0.4, 2, altitude),
    light: {
      direction,
      daylight,
      brightness,
      direct: night ? 0.22 * moonlight * darkness : smooth(-0.35, 5, altitude) * (0.64 + 0.36 * daylight),
    },
  };
}
