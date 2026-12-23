// How brightly the home is developed at eye level, and what keeps the sun out of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {EyeLevel} from './eye-level.ts';
import type {EyeLight} from './eye-level.ts';
import type {Room, WallPlan} from './types.ts';

const FRAME_SECONDS = 1 / 60;
const above = {theta: 0, phi: 1, target: new THREE.Vector3(), metresPerPixel: 0.01};

function inRoom(animated = true): EyeLevel {
  const level = new EyeLevel(() => {});
  level.enter(above, animated);
  return level;
}
const light = (given: Partial<EyeLight>): EyeLight => ({
  daylight: 1,
  lampsOf: () => 0,
  worked: 1,
  roundEye: 0.3,
  ...given,
});
/** The exposure once the eye is used to the light, and how many frames that took. */
function usedTo(level: EyeLevel, given: Partial<EyeLight>): {exposure: number; frames: number} {
  let frames = 1;
  while (level.adapt(light(given), 'living', FRAME_SECONDS) && frames < 1000) frames++;
  return {exposure: level.exposure, frames};
}

test('a dim room is developed lighter than a bright one, and still looks dimmer', () => {
  const level = inRoom();
  const bright = usedTo(level, {roundEye: 2}).exposure;
  const dim = usedTo(level, {roundEye: 0.2}).exposure;
  assert.ok(dim > bright);
  assert.ok(dim * 0.2 < bright * 2);
});

test('a room with no light at all stays dark', () => {
  const {exposure} = usedTo(inRoom(), {roundEye: 0.001});
  assert.ok(exposure < 3, `${exposure}`);
});

test('from a bright room into a dark one the eye gets used to it in seconds, and back at once', () => {
  const level = inRoom();
  const inBright = usedTo(level, {roundEye: 2}).exposure;
  const inDark = usedTo(inRoom(), {roundEye: 0.1}).exposure;
  const developedFor = (seconds: number, roundEye: number): number => {
    for (let time = 0; time < seconds; time += FRAME_SECONDS)
      level.adapt(light({roundEye}), 'living', FRAME_SECONDS);
    return level.exposure;
  };
  // the light goes: it is dark first
  assert.ok(developedFor(0.3, 0.1) < inDark * 0.6);
  assert.ok(developedFor(3, 0.1) > inDark * 0.9);
  assert.ok(developedFor(1.5, 2) < inBright * 1.1);
});

test('while the worked out light comes in, the picture is never burnt out: the eye keeps up with it', () => {
  const level = inRoom();
  usedTo(level, {worked: 0, roundEye: null});
  const bright = 2;
  for (let worked = 0; worked < 1; worked += 0.03)
    level.adapt(light({worked, roundEye: bright}), 'living', FRAME_SECONDS);
  const settled = usedTo(inRoom(false), {roundEye: bright}).exposure;
  assert.ok(level.exposure < settled * 1.6, `${level.exposure} against ${settled}`);
});

test("the sun's roof lies over the rooms and the walls between them, higher than the walls, and only casts a shadow", () => {
  const level = inRoom(false);
  const room = (id: string, x: number, rail?: number[]): Room =>
    ({
      id,
      name: id,
      polygon: [
        [x, 0],
        [x + 3, 0],
        [x + 3, 3],
        [x, 3],
      ],
      ...(rail && {rail}),
    }) as unknown as Room;
  const walls = {
    height: 2.7,
    footprint: [
      [
        [
          [-0.1, -0.1],
          [6.2, -0.1],
          [6.2, 3.1],
          [-0.1, 3.1],
          [-0.1, -0.1],
        ],
      ],
    ],
  } as unknown as WallPlan;
  level.setCeilings({
    walls,
    rooms: [room('one', 0), room('two', 3.1), room('terrace', 6.3, [1, 1, 1, 1])],
    wells: [],
  });
  const casting: THREE.Mesh[] = [];
  level.group.traverse(object => {
    if ((object as THREE.Mesh).isMesh && object.castShadow) casting.push(object as THREE.Mesh);
  });
  assert.equal(casting.length, 3, 'two rooms and the walls between them, none over the terrace');
  const covered = new THREE.Box3();
  for (const mesh of casting) {
    assert.equal((mesh.material as THREE.Material).colorWrite, false);
    covered.expandByObject(mesh);
  }
  assert.ok(covered.min.y > walls.height + 0.05);
  assert.ok(covered.min.x < -0.09 && covered.max.x > 6.19 && covered.max.x < 6.29);
});
