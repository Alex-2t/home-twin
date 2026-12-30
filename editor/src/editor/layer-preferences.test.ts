import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultComfort, floorLayers, type Comfort} from '../core/room-map.ts';
import {comfortDialog} from './layer-preferences.ts';

// Provide just the controls used by the dialog. Exercise its real fill, Reset and Apply handlers.
function open(limits: Comfort, fahrenheit: boolean) {
  const field = (name: keyof Comfort) => ({name, valueAsNumber: NaN});
  const fields = {
    low: field('low'),
    high: field('high'),
    dry: field('dry'),
    wet: field('wet'),
    co2: field('co2'),
  };
  const reset = {onclick: (): void => assert.fail('Reset missing')};
  const form = {
    querySelectorAll: () => Object.values(fields),
    querySelector: (selector: string) => (selector === 'button[type=button]' ? reset : {}),
    onsubmit: (_event: Event): void => assert.fail('Apply missing'),
  };
  const dialog = {
    onkeydown: (_event: KeyboardEvent): void => assert.fail('No key handler'),
    querySelector: (selector: string) => (selector === 'form' ? form : {}),
    classList: {add() {}},
    close() {},
    showModal() {},
  };
  const document = {createElement: () => ({content: {firstElementChild: dialog}})};
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.assign(globalThis, {document});
  let saved: Comfort | undefined;
  const control = comfortDialog({append() {}} as HTMLElement, value => {
    saved = value;
  });
  if (original) Object.defineProperty(globalThis, 'document', original);
  else Reflect.deleteProperty(globalThis, 'document');
  control.open(limits, fahrenheit, ['t', 'h', 'co2']);
  return {
    fields,
    dialog,
    reset: () => reset.onclick(),
    apply(): Comfort {
      form.onsubmit(new Event('submit'));
      assert.ok(saved);
      return saved;
    },
  };
}

test('Escape stays inside the comfort dialog and preserves native cancellation', () => {
  const {dialog} = open(defaultComfort, false);
  for (const key of ['Escape', 'Tab']) {
    const event = Object.assign(new Event('keydown', {bubbles: true, cancelable: true}), {key});
    dialog.onkeydown(event as KeyboardEvent);
    assert.equal(event.cancelBubble, key === 'Escape');
    assert.equal(event.defaultPrevented, false);
  }
});

for (const fahrenheit of [false, true]) {
  const unit = fahrenheit ? '°F' : '°C';
  test('editing humidity in ' + unit + ' keeps both temperature boundaries inclusive', () => {
    const limits = {...defaultComfort, low: 19.8, high: 22.8};
    const form = open(limits, fahrenheit);
    assert.equal(form.fields.low.valueAsNumber, fahrenheit ? 67.64 : 19.8);
    assert.equal(form.fields.high.valueAsNumber, fahrenheit ? 73.04 : 22.8);
    form.fields.dry.valueAsNumber = 41;
    const saved = form.apply();
    assert.deepEqual(saved, {...limits, dry: 41});
    const sensors = ['low', 'high'].map(entity => ({
      entity,
      unit,
      area: 'room',
      name: entity,
      device: null,
      cls: 'temperature',
    }));
    const rooms = sensors.map(({entity}, i) => ({
      id: entity,
      sens: {t: {entity, v: (fahrenheit ? [67.64, 73.04] : [19.8, 22.8])[i], lvl: 0, text: ''}},
    }));
    const layer = floorLayers(rooms, {sensors, areas: [], state: () => null}, saved).get('t')!;
    assert.equal(layer.rooms.size, 2);
    for (const reading of layer.rooms.values()) assert.equal(reading.deviation, undefined);
  });

  test('Reset in ' + unit + ' uses exact defaults even if the displayed numbers already match', () => {
    const form = open({...defaultComfort, low: 19.999, high: 24.001, dry: 41}, fahrenheit);
    form.reset();
    assert.deepEqual(form.apply(), defaultComfort);
  });
}

test('editing one Fahrenheit limit preserves all digits of the other', () => {
  const limits = {...defaultComfort, low: 19.8123456, high: 22.8123456};
  const form = open(limits, true);
  form.fields.high.valueAsNumber = 77;
  assert.deepEqual(form.apply(), {...limits, high: 25});
});

test('switching the home to Celsius hides conversion noise without changing the saved limit', () => {
  const form = open(defaultComfort, true);
  form.fields.high.valueAsNumber = 73.04;
  const limits = form.apply();
  const celsius = open(limits, false);
  assert.equal(celsius.fields.high.valueAsNumber, 22.8);
  assert.deepEqual(celsius.apply(), limits);
});
