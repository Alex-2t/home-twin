// The close look at the door selected on the plan (door-view.ts): the angles offered, the one picked, and the frame.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bestDoorAngle, doorAngles, doorFrame} from './door-view.ts';
import type {DoorAngle} from './door-view.ts';
import type {Vector} from './types.ts';

const OUT: Vector = [0, 1];
// the camera's side of the door on the plan: three's x is the plan's x, its z the plan's −y
const sideOf = ({theta}: DoorAngle): number => Math.sin(theta) * OUT[0] - Math.cos(theta) * OUT[1];

test('a door is offered from both its sides, never edge-on, the best worth first', () => {
  const angles = doorAngles(OUT, 0);
  for (const angle of angles) {
    assert.ok(angle.out ? sideOf(angle) > 0.6 : sideOf(angle) < -0.6, `${angle.theta}`);
    assert.ok(angle.worth > 0 && angle.worth <= 1);
  }
  assert.ok(angles.some(({out}) => out) && angles.some(({out}) => !out));
  assert.deepEqual(
    angles.map(({worth}) => worth),
    angles.map(({worth}) => worth).sort((a, b) => b - a),
  );
});

test('of two sides that see the door as well, the one nearer the view there is now', () => {
  for (const now of [0, Math.PI]) {
    const best = bestDoorAngle(doorAngles(OUT, now), () => 1);
    assert.ok(Math.cos(best.theta - now) > 0.8, `${now}`);
  }
});

test('a side that does not see the door is not taken; a steep angle is when a near wall hides the lower ones', () => {
  const angles = doorAngles(OUT, 0);
  assert.equal(bestDoorAngle(angles, ({out}) => (out ? 1 : 0)).out, true);
  assert.equal(bestDoorAngle(angles, ({out}) => (out ? 0 : 1)).out, false);
  const steepest = Math.min(...angles.map(({phi}) => phi));
  assert.equal(bestDoorAngle(angles, ({phi}) => (phi === steepest ? 1 : 0.2)).phi, steepest);
});

test('a door nothing shows still gets an angle, and the angles that cannot win are not asked', () => {
  const angles = doorAngles(OUT, 0);
  assert.equal(
    bestDoorAngle(angles, () => 0),
    angles[0],
  );
  let asked = 0;
  bestDoorAngle(angles, () => {
    asked++;
    return 1;
  });
  assert.equal(asked, 1);
});

test('the frame holds the whole door with room round it', () => {
  for (const [width, height] of [
    [0.8, 2.1],
    [2.5, 2.2],
    [0.6, 1.2],
  ])
    for (const angle of doorAngles(OUT, 0)) {
      const [across, up] = doorFrame(width, height, angle);
      assert.ok(across > (width / 2) * Math.cos(angle.turn) + 0.5);
      assert.ok(up > (height / 2) * Math.sin(angle.phi) + 0.3);
    }
});
