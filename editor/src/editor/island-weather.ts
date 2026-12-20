import type {solarSky} from './solar.ts';

// The sky clock owns the sun and moon, even if the provider still reports
// yesterday's clear-night or the island has a fixed time.
const neutral = {cover: 0, fog: 0, precipitation: 0, snow: 0};
function weatherFor(condition?: string) {
  switch (condition) {
    case 'sunny':
    case 'clear-night':
      return {...neutral, cover: -1};
    case 'partlycloudy':
      return {...neutral, cover: 0.18};
    case 'cloudy':
    case 'windy-variant':
      return {...neutral, cover: 0.7};
    case 'fog':
      return {...neutral, cover: 0.87, fog: 1};
    case 'lightning':
      return {...neutral, cover: 1};
    case 'rainy':
      return {...neutral, cover: 0.84, precipitation: 0.64};
    case 'lightning-rainy':
    case 'pouring':
      return {...neutral, cover: 1, precipitation: 1};
    case 'snowy':
      return {...neutral, cover: 0.66, precipitation: 0.76, snow: 1};
    case 'snowy-rainy':
      return {...neutral, cover: 0.8, precipitation: 0.7, snow: 0.48};
    case 'hail':
      return {...neutral, cover: 0.9, precipitation: 0.76, snow: 1};
    default:
      return neutral;
  }
}

export function islandSky(
  sky: ReturnType<typeof solarSky>,
  condition?: string,
  sleigh = false,
  garlands = false,
) {
  const weather = weatherFor(condition);
  const shade = Math.max(0, weather.cover);
  return {
    ...sky,
    sleigh,
    garlands,
    weather,
    ground: {snow: weather.snow, precipitation: weather.precipitation},
    visibility: sky.visibility * Math.max(0, 1 - 1.32 * shade),
    light: {
      ...sky.light,
      brightness: sky.light.brightness * (1 - 0.16 * shade),
      direct: sky.light.direct * (1 - 0.94 * shade),
    },
  };
}

// A passing shower leaves surfaces wet but never keeps particles falling.
// Remember only real readings in this view. A manual choice must leave no residue.
const DRY_MINUTES = 15;
const MELT_MINUTES = 90;
type Cover = {snow: number; precipitation: number};
export function surfaceWeather(): (owner: string, minute: number, weather: Cover, fixed: boolean) => Cover {
  let previous = '';
  let last = {snow: 0, precipitation: 0};
  let seen = -Infinity;
  return (owner, minute, weather, fixed) => {
    if (fixed) return weather;
    if (owner !== previous || weather.precipitation || minute < seen) {
      previous = owner;
      seen = minute;
      last = {snow: weather.snow, precipitation: weather.precipitation};
      return weather;
    }
    const elapsed = minute - seen;
    const snow = last.snow * Math.max(0, 1 - elapsed / MELT_MINUTES);
    const precipitation = last.precipitation * (1 - last.snow) * Math.max(0, 1 - elapsed / DRY_MINUTES);
    return {snow, precipitation};
  };
}
