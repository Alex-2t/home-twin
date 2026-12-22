import test from 'node:test';
import assert from 'node:assert/strict';
import {IntakeMotor, extractorBlades, intakeFlow} from './extraction.ts';
import {appliancePower} from './climate-models.ts';

test('the motor eases into each speed, coasts to rest and stops immediately on lost contact', () => {
  const motor = new IntakeMotor();
  const dt = 1 / 24;
  assert.equal(motor.advance(dt), 0);
  motor.set(true, 0.4);
  const first = motor.advance(dt);
  assert.ok(first > 0);
  for (let i = 0; i < 24; i++) motor.advance(dt);
  const low = motor.advance(dt);
  assert.ok(low > first);
  motor.set(true, 1);
  const rising = motor.advance(dt);
  assert.ok(rising > low && rising < dt);
  for (let i = 0; i < 24; i++) motor.advance(dt);
  const full = motor.advance(dt);
  assert.ok(full > rising && full <= dt);
  motor.set(false);
  assert.ok(motor.coasting());
  const slowing = motor.advance(dt);
  assert.ok(slowing > 0 && slowing < full);
  for (let i = 0; i < 24; i++) motor.advance(dt);
  assert.ok(!motor.coasting());
  assert.equal(motor.advance(dt), 0);
  motor.set(true);
  assert.ok(motor.advance(dt) > 0);
  motor.set(false, undefined, false);
  assert.equal(motor.advance(dt), 0);
  assert.ok(!motor.coasting());
});

test('flow paths meet the inlet and a frame advances only the clock', () => {
  for (const wall of [true, false]) {
    const depth = wall ? 0.08 : 0.5;
    const flow = intakeFlow(wall, wall ? 0.24 : 0.6, depth, wall ? 0.24 : 0.65);
    const geometry = flow.mesh.geometry;
    const positions = geometry.getAttribute('position');
    const progress = geometry.getAttribute('uv');
    let inlets = 0;
    for (let i = 0; i < positions.count; i++) {
      if (progress.getX(i) !== 1) continue;
      inlets++;
      if (wall) assert.ok(Math.abs(positions.getZ(i) - depth / 2) < 1e-6);
      else assert.ok(Math.abs(positions.getY(i)) < 0.01);
    }
    assert.equal(inlets, 6);
    flow.step(0.08);
    assert.equal(flow.mesh.material.uniforms.time.value, 0.08);
    assert.equal(flow.mesh.geometry.getAttribute('position'), positions);
    assert.ok(!flow.mesh.material.depthWrite);
    geometry.dispose();
    flow.mesh.material.dispose();
  }
});

test('the swept rotor fits the opening, even at the catalogue limits', () => {
  for (const radius of [0.06, 0.1, 0.24]) {
    const blades = extractorBlades(radius, 0.04);
    const positions = blades.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const distance = Math.hypot(positions.getX(i), positions.getY(i));
      assert.ok(distance > 0 && distance < radius);
      assert.ok(Math.abs(positions.getZ(i)) < 0.004);
    }
    blades.dispose();
  }
});

test('speed is optional and bounded, a stopped or missing fan never draws air', () => {
  const power = (state: string, percentage?: number) =>
    appliancePower('fan.hood', {state, attributes: {percentage}});
  assert.equal(power('on', 60).speed, 0.6);
  assert.equal(power('on', 120).speed, 1);
  assert.equal(power('on', NaN).speed, undefined);
  assert.equal(power('on').on, true);
  for (const state of ['unknown', 'unavailable', 'off']) assert.equal(power(state, 60).on, false);
  for (const percentage of [-1, 0]) assert.equal(power('on', percentage).on, false);
});
