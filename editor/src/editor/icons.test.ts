import test from 'node:test';
import assert from 'node:assert/strict';
import {iconD} from './icons.ts';
import {deviceIcon} from './modes/devices.ts';
import type {HaDevice} from '../core/types.ts';

test('the plan can draw every device’s icon: it strokes paths only', () => {
  const devices = [
    {entity: 'binary_sensor.a', cls: 'window'},
    {entity: 'binary_sensor.b', cls: 'door'},
    {entity: 'cover.a', cls: 'blind'},
    {entity: 'cover.b', cls: 'curtain'},
    {entity: 'climate.a'},
    {entity: 'fan.a'},
    {entity: 'humidifier.a'},
    {entity: 'switch.a'},
  ] as HaDevice[];
  for (const device of devices) assert.ok(iconD(deviceIcon(device)).length, device.entity);
});
