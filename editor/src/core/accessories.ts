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
const lighting = N('outdoor lighting garden lamp');
const gardenLights = [
  {
    ...accessory('lampPost', N('Lamp post'), 0.46, 0.46, 2.42, 0, 'black'),
    round: true,
    free: true,
    tags: lighting,
  },
  {...accessory('treeSpot', N('Tree spotlight'), 0.16, 0.22, 0.34, 0, 'graphite'), tags: lighting},
  {...accessory('wallLantern', N('Outdoor wall light'), 0.16, 0.19, 0.32, 1.75, 'black'), tags: lighting},
  {...accessory('festoon', N('String lights'), 3.8, 0.24, 2.5, 0, 'graphite'), free: true, tags: lighting},
];
export const gardenLightIds = new Set(gardenLights.map(entry => entry.id));
export const smartIds = new Set([...smartModels, ...gardenLights].map(entry => entry.id).concat('fountain'));

const foliage = ['olive', 'sage', 'terracotta', 'sand', 'walnut'];
const specimens = [
  accessory('thuja', N('Emerald arborvitae'), 1.05, 1.05, 3.15, 0, 'olive'),
  accessory('pine', N('Scots pine'), 3.1, 3.2, 5.7, 0, 'sage'),
  accessory('birch', N('Silver birch'), 2.5, 2.7, 5.4, 0, 'olive'),
  accessory('oakTree', N('Oak tree'), 5.4, 5.1, 5.7, 0, 'olive'),
  accessory('willow', N('Weeping willow'), 4.7, 4.6, 4.25, 0, 'olive'),
  accessory('appleTree', N('Apple tree'), 3.3, 3.35, 3.25, 0, 'olive'),
  accessory('magnolia', N('Magnolia'), 3.4, 3.2, 3.8, 0, 'walnut'),
  accessory('oliveTree', N('Olive tree'), 2.8, 2.7, 2.95, 0, 'sage'),
  accessory('palm', N('Palm tree'), 3.8, 3.65, 5.2, 0, 'olive'),
  accessory('acer', N('Japanese red maple'), 2.9, 2.86, 2.4, 0, 'terracotta'),
].map(entry => ({...entry, colors: foliage, round: true, free: true, tags: N('garden trees landscaping')}));
const shrubs = [
  accessory('boxwood', N('Boxwood ball'), 0.86, 0.86, 0.87, 0, 'olive'),
  accessory('juniper', N('Juniper'), 1.6, 1.3, 0.69, 0, 'sage'),
  accessory('hydrangea', N('Hydrangea'), 1.25, 1.24, 1.18, 0, 'olive'),
  accessory('roseBush', N('Rose bush'), 0.94, 0.92, 1.1, 0, 'olive'),
  accessory('lavender', N('Lavender'), 0.83, 0.77, 0.68, 0, 'sage'),
  accessory('grassTuft', N('Ornamental grass'), 1.05, 1, 1.22, 0, 'olive'),
].map(entry => ({...entry, colors: foliage, round: true, free: true, tags: N('garden trees landscaping')}));
export const landscaping: CatalogEntry[] = [
  ...specimens,
  ...shrubs,
  {...accessory('rockBed', N('Stone flower bed'), 1.95, 1.95, 0.67, 0, 'grey'), round: true},
  accessory('boulders', N('Boulders'), 2.24, 1.38, 0.86, 0, 'grey'),
  {...accessory('urn', N('Garden planter'), 0.72, 0.72, 0.99, 0, 'terracotta'), round: true},
  {...accessory('fountain', N('Garden fountain'), 2.1, 2.1, 1.76, 0, 'sand'), round: true, free: true},
];
const trees = [
  {...accessory('gardenMaple', N('Maple tree'), 3.6, 3.4, 4.5, 0, 'olive'), colors: foliage},
  {...accessory('spruce', N('Spruce tree'), 2.1, 2.1, 4.8, 0, 'sage'), colors: foliage},
  accessory('cherry', N('Flowering cherry'), 3.3, 3.1, 3.25, 0, 'walnut'),
].map(entry => ({...entry, round: true, free: true, tags: N('garden trees landscaping')}));
export const plantIds = new Set([...specimens, ...shrubs].map(entry => entry.id));
export const treeIds = new Set([...trees, ...specimens].map(entry => entry.id));

const barbecue = N('outdoor kitchen barbecue bbq grill');
export const backyardModels: CatalogEntry[] = [
  ...gardenLights,
  ...trees,
  ...landscaping,
  {...accessory('hedge', N('Hedge'), 2, 0.65, 1.45, 0, 'olive'), colors: foliage, free: true},
  accessory('flowerBed', N('Raised flower bed'), 1.6, 0.72, 0.76, 0, 'oak'),
  {...accessory('mangal', N('Charcoal brazier'), 1.22, 0.55, 0.94, 0, 'graphite'), tags: barbecue},
  {...accessory('gardenSink', N('Outdoor sink'), 1.5, 0.65, 1.25, 0, 'oak'), tags: barbecue},
  {...accessory('logRack', N('Firewood rack'), 1.32, 0.52, 1.52, 0, 'black'), free: true},
  {...accessory('pizzaOven', N('Pizza oven'), 1.28, 1.2, 2.06, 0, 'terracotta'), tags: barbecue, free: true},
  accessory('gardenBench', N('Garden bench'), 1.65, 0.64, 0.87, 0, 'oak'),
  accessory('slatBench', N('Backless bench'), 1.8, 0.46, 0.46, 0, 'walnut'),
  accessory('picnicSet', N('Picnic table with benches'), 1.9, 1.65, 0.77, 0, 'oak'),
  {...accessory('gardenSwing', N('Garden swing'), 2.1, 1.36, 1.92, 0, 'sage'), free: true},
];
export const backyardIds = new Set(backyardModels.map(entry => entry.id));

export const gardenModels = [
  accessory('pool', N('Swimming pool'), 5.4, 3.1, 0.65, 0, 'white'),
  {...accessory('roundPool', N('Round frame pool'), 3.66, 3.66, 1.1, 0, 'graphite'), round: true},
  accessory('spa', N('Hot tub'), 1.95, 1.95, 0.84, 0, 'oak'),
  accessory('gazebo', N('Gazebo'), 3.3, 3.3, 2.85, 0, 'oak'),
  accessory('fireCircle', N('Fireside seating'), 3.6, 3.6, 0.88, 0, 'walnut'),
  accessory('pergola', N('Pergola'), 3.6, 3, 2.47, 0, 'oak'),
  accessory('carport', N('Carport'), 3.5, 5.7, 2.55, 0, 'graphite'),
  accessory('garage', N('Detached garage'), 3.7, 5.9, 2.7, 0, 'white'),
  accessory('path', N('Garden path'), 0.85, 3, 0.05, 0, 'steel'),
  accessory('bollard', N('Garden light'), 0.16, 0.16, 0.78, 0, 'graphite'),
  accessory('fireBowl', N('Fire pit'), 0.93, 0.93, 0.7, 0, 'graphite'),
  ...backyardModels,
  {
    ...accessory('sleepingCat', N('Sleeping cat'), 0.45, 0.32, 0.18, 0, 'terracotta'),
    also: [N('Living room')],
  },
  {...accessory('logStove', N('Wood stove'), 0.66, 0.56, 2.4, 0, 'graphite'), also: [N('Living room')]},
];
