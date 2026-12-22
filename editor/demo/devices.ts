// A workbench for inspecting the climate models in the editor: node build.ts --demo=devices, then #/example/demo.
// Each variant has its own controls. The last device heats the room itself.
import {byId, extOf} from '../src/core/catalog.ts';
import {climateModels} from '../src/core/climate-models.ts';
import type {FurnitureItem, PlanDevice} from '../src/core/types.ts';
import {deviceKit, F} from './kit.ts';
import type {DemoHomeSource} from './kit.ts';

export default async function devices(): Promise<DemoHomeSource> {
  const area = 'studio';
  const name = 'Climate studio';
  const kit = deviceKit();
  const furniture: FurnitureItem[] = [];
  const devices: PlanDevice[] = [];
  const heatingSignals: Record<string, string> = {};
  const depth = 3;
  const back = depth - 0.05;
  let edge = 0.3;

  for (const domain of ['humidifier', 'fan', 'climate'] as const) {
    for (const model of climateModels({domain})) {
      if (model === 'floorHeat') continue;
      const entry = byId(model)!;
      for (const variant of entry.vars ?? [null]) {
        const v = variant?.[0];
        const label = variant ? entry.name + ' · ' + variant[1] : entry.name;
        const id = (model + (v ? '_' + v : '')).toLowerCase();
        const entity = domain + '.' + id;
        const size = extOf({model, v});
        const item: FurnitureItem = {
          ...F(id, model, 0, 0, 0, entry.w, entry.d, entry.h, entry.color),
          v,
          ...(typeof size === 'object' ? size : {}),
        };
        const span = Math.max(0.85, item.w + 0.4);
        item.x = edge + span / 2;
        edge += span;
        item.y = back - item.d / 2;
        if (model === 'humidifier') {
          furniture.push(F('stand', 'nightstand', item.x, back - 0.22, 0, 0.5, 0.44, 0.5, 'walnut'));
          item.y = back - 0.22;
          item.z = 0.5;
        }
        if (model === 'hood') {
          item.color = 'black';
          furniture.push({
            ...F('hob_' + id, 'kitchenHob', item.x, back - 0.3, 0, 0.6, 0.6, 0.9, 'walnut'),
            v: 'oven',
            top: 'black',
          });
        }
        if (model === 'radiator') {
          item.displayEntity = (v === 'panel' ? 'valve.' : 'switch.') + id;
          heatingSignals[entity] = item.displayEntity;
          kit.favorites([[item.displayEntity, label + ' valve', area, v === 'panel' ? 'closed' : 'on']]);
        }
        if (model === 'convector' || model === 'towelRail' || model === 'gasBoiler') {
          if (model === 'convector' && v === 'floor') item.y = back - 0.12;
          if (model === 'gasBoiler' && v === 'floor') item.color = 'black';
          item.displayEntity = 'sensor.' + id;
          heatingSignals[entity] = item.displayEntity;
          kit.extra.push({
            entity: item.displayEntity,
            domain: 'sensor',
            area,
            name: label + ' output',
            unit: '%',
          });
          kit.entities[item.displayEntity] = {state: '50', attributes: {unit_of_measurement: '%'}};
        }
        furniture.push(item);
        devices.push({id: 'd_' + id, entity, furn: id});
        if (domain === 'climate') {
          kit.thermostat(id, label, area, 23, 21);
          if (model === 'radiator' && v === 'panel') {
            kit.entities[entity].state = 'off';
            kit.entities[entity].attributes.hvac_action = 'off';
          }
          if (model === 'thermostat')
            Object.assign(kit.entities[entity].attributes, {
              temperature: 25.5,
              min_temp: 15,
              max_temp: 32,
              target_temp_step: 0.5,
              temperature_unit: '°C',
              hvac_modes: ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only'],
              target_temp_low: 19,
              target_temp_high: 24,
              current_humidity: 46,
              humidity: 50,
              min_humidity: 30,
              max_humidity: 75,
              target_humidity_step: 5,
              fan_modes: ['auto', 'low', 'medium', 'high'],
              fan_mode: 'auto',
              preset_modes: ['none', 'eco', 'away', 'boost', 'comfort', 'home', 'sleep', 'activity'],
              preset_mode: 'none',
              swing_modes: ['off', 'vertical', 'both'],
              swing_mode: 'off',
              swing_horizontal_modes: ['off', 'on'],
              swing_horizontal_mode: 'off',
              supported_features: 1 | 2 | 4 | 8 | 16 | 32 | 128 | 256 | 512,
            });
        } else if (domain === 'fan') {
          const purifier = model === 'purifier';
          kit.devices.push({entity, domain, name: label, area, device: purifier ? id : undefined});
          kit.entities[entity] = {
            state: 'on',
            attributes: {
              percentage: 60,
              percentage_step: 10,
              supported_features: purifier ? 63 : 1,
              ...(purifier
                ? {
                    preset_mode: 'auto',
                    preset_modes: ['auto', 'sleep', 'turbo'],
                    direction: 'forward',
                    oscillating: false,
                  }
                : {}),
            },
          };
        } else {
          const drying = model === 'dehumidifier';
          kit.devices.push({entity, domain, name: label, area, cls: model});
          kit.entities[entity] = {
            state: 'on',
            attributes: {
              device_class: model,
              ...(drying
                ? {
                    supported_features: 1,
                    mode: 'auto',
                    available_modes: [
                      'auto',
                      'normal',
                      'eco',
                      'sleep',
                      'boost',
                      'comfort',
                      'home',
                      'away',
                      'baby',
                    ],
                    target_humidity_step: 1,
                  }
                : {}),
              humidity: 50,
              current_humidity: drying ? 56 : 44,
              min_humidity: 30,
              max_humidity: 70,
              action: drying ? 'drying' : 'humidifying',
            },
          };
        }
      }
    }
  }
  kit.thermostat('floor', 'Underfloor heating', area, 26, 22);
  devices.push({id: 'd_floor', entity: 'climate.floor', floorRoom: area});
  const width = Math.round((edge + 0.3) * 100) / 100;
  return {
    HA: {
      areas: {[area]: name},
      lights: [],
      devices: kit.devices,
      entities: kit.entities,
      extra: kit.extra,
      heatingSignals,
      sensors: [
        {entity: 'sensor.purifier_pm25', name: 'PM2.5', device: 'purifier', area, cls: 'pm25', unit: 'µg/m³'},
      ],
      states: {'sensor.purifier_pm25': 12},
    },
    DEMO: {
      version: 1,
      units: 'm',
      rooms: [
        {
          id: area,
          area,
          name,
          polygon: [
            [0, 0],
            [width, 0],
            [width, depth],
            [0, depth],
          ],
          wall: 'plaster',
          wallTint: '#9ba7a6',
          floor: 'herringbone',
        },
      ],
      openings: [],
      furniture,
      devices,
      lights: [],
      view: {t: [width / 2, 1, -depth / 2], theta: 0, phi: 1.12, fit: [width / 2 + 0.2, 2.1]},
    },
    DEMO_UNDERLAY: null,
  };
}
