// The three garden examples share a few fittings and a demo Home Assistant.
// All coordinates are metres, north is up (+y). The front of a model at 0° faces south.
import {deviceKit, F, haLight, sensorKit, stats, wallSensors, WEATHER} from './kit.ts';
import type {DemoHomeSource, DemoPlan} from './kit.ts';
import type {FacadeLight, FurnitureItem, Outline, Point, YardPlant} from '../src/core/types.ts';

export function rectangle(west: number, south: number, east: number, north: number): Outline {
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
  ];
}

/** In plan order so repeated plants of the same kind have distinct, stable ids. */
export function garden(
  items: [model: string, x: number, y: number, scale?: number, rotation?: number][],
): YardPlant[] {
  return items.map(([model, x, y, scale = 1, rotation = 0], index) => ({
    id: model + '-' + index,
    model,
    point: [x, y],
    scale,
    rotation,
    ...(model === 'fountain' && {entity: 'switch.garden_socket'}),
  }));
}

/** One relay switches the lights along the garden wall. */
export function wallLights(kind: string, room: string, edge: number, positions: number[]): FacadeLight[] {
  return positions.map(at => ({
    id: room + '-' + edge + '-' + at,
    floor: 'main',
    kind,
    room,
    edge,
    at,
    height: 1.95,
    kelvin: 2700,
    entity: 'switch.garden_lights',
  }));
}

/** A double bed against the north wall with a nightstand on either side. */
export function bed(x: number, north: number, wood: string, linen: string): FurnitureItem[] {
  return [
    {...F('bed', 'bed', x, north - 1.1, 0, 1.6, 2.1, 1, wood), v: 'wood', color2: linen},
    F('left', 'nightstand', x - 1.12, north - 0.25, 0, 0.48, 0.4, 0.5, wood),
    F('right', 'nightstand', x + 1.12, north - 0.25, 0, 0.48, 0.4, 0.5, wood),
    F('runner', 'rug', x, north - 2.54, 0, 2.2, 0.6, 0.012, 'sand'),
  ];
}

/** From the west end of the run along the north wall. */
export function kitchenette(west: number, north: number, finish: string): FurnitureItem[] {
  const y = north - 0.35;
  return [
    F('fridge', 'kitchenTall', west + 0.3, y, 0, 0.6, 0.6, 2.2, finish),
    F('sink', 'kitchenSink', west + 0.9, y, 0, 0.6, 0.6, 0.9, finish),
    F('counter', 'kitchenBase', west + 1.5, y, 0, 0.6, 0.6, 0.9, finish),
    {...F('hob', 'kitchenHob', west + 2.1, y, 0, 0.6, 0.6, 0.9, finish), v: 'oven'},
    F('hood', 'hood', west + 2.1, north - 0.3, 0, 0.6, 0.5, 0.9, 'black'),
    F('coffee', 'coffee', west + 1.5, north - 0.3, 0, 0.25, 0.4, 0.38, 'black'),
  ];
}

interface GardenHouse {
  plan: Required<Pick<DemoPlan, 'rooms' | 'openings' | 'furniture' | 'roof' | 'yard' | 'facadeLights'>>;
  living: Point;
  dining: Point;
  bedroom: Point;
  bathroom: Point;
}

export function gardenHouse({plan, living, dining, bedroom, bathroom}: GardenHouse): DemoHomeSource {
  const rooms = plan.rooms.map(room => ({...room, area: room.id}));
  const kitchen = rooms.some(room => room.id === 'kitchen') ? 'kitchen' : 'living';
  const lamps = [
    {id: 'living', name: 'Living room pendant', room: 'living', point: living, h: 2},
    {id: 'dining', name: 'Dining pendant', room: kitchen, point: dining, h: 1.65},
    {id: 'bedroom', name: 'Bedroom ceiling light', room: 'bedroom', point: bedroom, h: 2.55},
    {id: 'bathroom', name: 'Shower room light', room: 'bathroom', point: bathroom, h: 2.55},
  ];
  const sensors = sensorKit();
  sensors.add('living', 'living', 'Living room sensor Temperature', 'temperature', '°C', 22.4);
  sensors.add('living', 'living', 'Living room sensor Humidity', 'humidity', '%', 44);
  sensors.add('bedroom', 'bedroom', 'Bedroom sensor Temperature', 'temperature', '°C', 21.2);
  sensors.add('bedroom', 'bedroom', 'Bedroom sensor Humidity', 'humidity', '%', 47);
  sensors.add('bathroom', 'bathroom', 'Shower room sensor Temperature', 'temperature', '°C', 24);
  sensors.add('bathroom', 'bathroom', 'Shower room sensor Humidity', 'humidity', '%', 62);
  sensors.add(null, 'meter', 'Main meter Energy', 'energy', 'kWh', 4211.5, {daily: 6.8, shape: 'home'});
  if (plan.roof.solar) {
    sensors.add(null, 'solar', 'Solar inverter Power', 'power', 'W', 840);
    sensors.add(null, 'solar', 'Solar inverter Energy', 'energy', 'kWh', 2156.5, {daily: 6, shape: 'day'});
  }
  const devices = deviceKit();
  devices.cover('bedroom', 'Bedroom curtains', 'bedroom', 'curtain', 100);
  devices.contact('bathroom', 'Bathroom window', 'bathroom', 'window', false);
  devices.camera('garden', 'Garden camera', 'living');
  devices.thermostat('floor', 'Underfloor heating', 'bathroom', 25, 24);
  devices.favorites([['switch.garden_lights', 'Garden lights', null, 'on']]);
  if (plan.yard.plants.some(item => item.model === 'fountain'))
    devices.favorites([['switch.garden_socket', 'Garden socket', null, 'on']]);

  return {
    HA: {
      areas: Object.fromEntries(rooms.map(room => [room.id, room.name ?? room.id])),
      lights: lamps.map(lamp => haLight({...lamp, kind: 'ceiling'})),
      sensors: sensors.sensors,
      states: sensors.states,
      devices: devices.devices,
      entities: devices.entities,
      extra: devices.extra,
      stats: stats(
        ['sensor.meter_energy'],
        [],
        {},
        plan.roof.solar ? [{energy: 'sensor.solar_energy', power: 'sensor.solar_power'}] : undefined,
      ),
      weather: WEATHER,
    },
    DEMO: {
      version: 1,
      units: 'm',
      dwelling: 'house',
      ...plan,
      rooms,
      lights: lamps.map(({id, room, point, h}) => ({
        id,
        room,
        h,
        placed: true,
        form: id === 'living' || id === 'dining' ? 'pendant' : 'ceiling',
        points: [point],
      })),
      sensors: wallSensors(rooms, sensors),
    },
    DEMO_UNDERLAY: null,
  };
}
