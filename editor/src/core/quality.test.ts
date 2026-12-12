// The 3D picture's settings (quality.ts): the old setting carried over, Auto and the levels, the details as the picture draws.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVEL_DETAILS,
  detailsOf,
  levelOf,
  levelWithDetails,
  lighterLevel,
  parsePictureSettings,
} from './quality.ts';

test('picture settings: nothing kept is Auto; the old button choice stays the hand-picked level', () => {
  assert.equal(parsePictureSettings(null, null).choice, 'auto');
  assert.equal(parsePictureSettings(null, 'light').choice, 'light', 'light picked with the old button');
  assert.equal(parsePictureSettings(null, 'realistic').choice, 'realistic', 'realistic picked back with it');
  assert.equal(parsePictureSettings(null, 'something').choice, 'auto');
});

test('picture settings: what storage holds is read safely, anything unreadable gives the defaults', () => {
  const kept = parsePictureSettings(
    JSON.stringify({choice: 'custom', custom: {materials: false, lampLight: true}, autoLevel: 'light'}),
    'light',
  );
  assert.equal(kept.choice, 'custom', 'the new settings win over the old key');
  assert.deepEqual(
    kept.custom,
    {materials: false, lampLight: true, smoothing: true, sharp: true},
    'missing details: on',
  );
  assert.equal(kept.autoLevel, 'light');
  assert.equal(parsePictureSettings('{not json', null).choice, 'auto');
  assert.equal(
    parsePictureSettings(JSON.stringify({choice: 'ultra', autoLevel: 'max'}), null).choice,
    'auto',
  );
  assert.equal(
    parsePictureSettings(JSON.stringify({choice: 'ultra', autoLevel: 'max'}), null).autoLevel,
    'realistic',
  );
});

test('picture settings: Auto draws where it stepped down to, economy without a graphics card; a hand-picked level never changes', () => {
  const auto = parsePictureSettings(null, null);
  assert.equal(levelOf(auto, false), 'realistic');
  assert.equal(levelOf({...auto, autoLevel: 'light'}, false), 'light');
  assert.equal(levelOf(auto, true), 'economy', 'no graphics card');
  const picked = {...auto, choice: 'realistic' as const, autoLevel: 'economy' as const};
  assert.equal(levelOf(picked, true), 'realistic', 'the user picked it: kept, even without a graphics card');
  assert.deepEqual(detailsOf(picked, true), LEVEL_DETAILS.realistic);
  const custom = {
    ...auto,
    choice: 'custom' as const,
    custom: {materials: true, lampLight: false, smoothing: true, sharp: false},
  };
  assert.deepEqual(detailsOf(custom, false), custom.custom);
});

test('picture levels: one lighter at a time down to economy; details name their level', () => {
  assert.equal(lighterLevel('realistic'), 'light');
  assert.equal(lighterLevel('light'), 'economy');
  assert.equal(lighterLevel('economy'), null);
  assert.equal(levelWithDetails({...LEVEL_DETAILS.light}), 'light');
  assert.equal(levelWithDetails({...LEVEL_DETAILS.light, sharp: false}), 'custom');
  // the light level is the light picture as it was before the levels: only the materials differ from realistic
  const differs = (Object.keys(LEVEL_DETAILS.light) as Array<keyof typeof LEVEL_DETAILS.light>).filter(
    key => LEVEL_DETAILS.light[key] !== LEVEL_DETAILS.realistic[key],
  );
  assert.deepEqual(differs, ['materials']);
});
