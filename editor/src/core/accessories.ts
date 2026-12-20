import {N} from '../i18n/i18n.ts';
import type {CatalogEntry} from './types.ts';

function accessory(
  id: string,
  name: string,
  w: number,
  d: number,
  h: number,
  lift = 0,
  color = 'white',
): CatalogEntry {
  return {
    id,
    name,
    w,
    d,
    h,
    lift,
    color,
    kind: 'gen',
    cat: N('Garage & outdoor'),
    colors: ['white', 'graphite', 'black', 'steel', 'oak', 'walnut', 'sage', 'terracotta'],
    min: [w * 0.6, d * 0.6, h * 0.6],
    max: [w * 2, d * 2, h * 2],
  };
}

export const smartModels = [
  {...accessory('wallTablet', N('Wall tablet'), 0.29, 0.026, 0.19, 1.36, 'black'), also: [N('Hallway')]},
  accessory('wallbox', N('EV charger'), 0.44, 0.18, 0.84, 0.64),
  accessory('solarArray', N('Solar panel'), 1.74, 1.12, 0.39, 0, 'steel'),
  accessory('homeBattery', N('Home battery'), 0.72, 0.21, 1.18, 0.12),
  accessory('condenser', N('Outdoor AC unit'), 0.87, 0.34, 0.62, 0.14),
  accessory('heatPump', N('Heat pump'), 1.06, 0.43, 1.35),
  accessory('securityCam', N('Security camera'), 0.15, 0.23, 0.17, 2.15),
  accessory('entryBell', N('Video doorbell'), 0.065, 0.033, 0.15, 1.35, 'graphite'),
  {...accessory('smartLock', N('Smart lock'), 0.09, 0.07, 0.17, 1.02, 'black'), also: [N('Hallway')]},
  accessory('mower', N('Robot mower'), 0.48, 0.65, 0.29, 0, 'sage'),
  accessory('meteo', N('Weather station'), 0.54, 0.47, 1.62, 0, 'steel'),
  {...accessory('vacuumBase', N('Vacuum station'), 0.43, 0.46, 0.57), also: [N('Bathroom')]},
];
export const smartIds = new Set(smartModels.map(x => x.id));
export const gardenModels = [
  accessory('pool', N('Swimming pool'), 5.4, 3.1, 0.65, 0, 'white'),
  accessory('spa', N('Hot tub'), 1.95, 1.95, 0.84, 0, 'oak'),
  accessory('gazebo', N('Gazebo'), 3.3, 3.3, 2.85, 0, 'oak'),
  accessory('fireCircle', N('Fireside seating'), 3.6, 3.6, 0.88, 0, 'walnut'),
  accessory('pergola', N('Pergola'), 3.6, 3, 2.47, 0, 'oak'),
  accessory('carport', N('Carport'), 3.5, 5.7, 2.55, 0, 'graphite'),
  accessory('garage', N('Detached garage'), 3.7, 5.9, 2.7, 0, 'white'),
  accessory('path', N('Garden path'), 0.85, 3, 0.05, 0, 'steel'),
  accessory('bollard', N('Garden light'), 0.16, 0.16, 0.78, 0, 'graphite'),
  accessory('fireBowl', N('Fire pit'), 0.93, 0.93, 0.7, 0, 'graphite'),
  {
    ...accessory('sleepingCat', N('Sleeping cat'), 0.45, 0.32, 0.18, 0, 'terracotta'),
    also: [N('Living room')],
  },
  {...accessory('logStove', N('Wood stove'), 0.66, 0.56, 2.4, 0, 'graphite'), also: [N('Living room')]},
];
