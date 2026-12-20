import type {solarSky} from './solar.ts';

// The sky clock owns the sun and moon, even if the provider still reports
// yesterday's clear-night or the editor is previewing a different hour.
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

export function islandSky(sky: ReturnType<typeof solarSky>, condition?: string, sleigh = false) {
  const weather = weatherFor(condition);
  const shade = Math.max(0, weather.cover);
  return {
    ...sky,
    sleigh,
    weather,
    visibility: sky.visibility * Math.max(0, 1 - 1.32 * shade),
    light: {
      ...sky.light,
      brightness: sky.light.brightness * (1 - 0.16 * shade),
      direct: sky.light.direct * (1 - 0.94 * shade),
    },
  };
}
