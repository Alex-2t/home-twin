// Skirting boards and door and window trim (trim.ts, D-080).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {doorLining, trimBoxes, TRIM} from './trim.ts';
import type {TrimOpening} from './trim.ts';
import type {Room, TrimBox} from './types.ts';

// A 4 × 3 m room, counter-clockwise from the bottom left: a door in the bottom wall, a window in the top one.
const room: Room = {
  id: 'r1',
  polygon: [
    [0, 0],
    [4, 0],
    [4, 3],
    [0, 3],
  ],
};
const door: TrimOpening = {kind: 'door', a: [1, 0], b: [1.9, 0], bottom: 0, top: 2.05};
const window_: TrimOpening = {kind: 'window', a: [1.5, 3], b: [2.7, 3], bottom: 0.85, top: 2.3};
const xs = (box: TrimBox): number[] => box.mp[0][0].map(point => point[0]);
const ys = (box: TrimBox): number[] => box.mp[0][0].map(point => point[1]);

test('the skirting runs round the walls and stops at the door; the door and the window get casings, the window a sill', () => {
  const boxes = trimBoxes([room], [door, window_]);
  const skirting = boxes.filter(box => box.opening === null);
  // The bottom wall in two pieces, either side of the door and its casing; the other three walls whole (under the window too).
  assert.equal(skirting.length, 5);
  const bottomPieces = skirting.filter(box => ys(box).every(y => y < 0.1));
  assert.equal(bottomPieces.length, 2);
  assert.ok(Math.max(...xs(bottomPieces[0])) <= 1 - TRIM.casingWidth + 0.06);
  assert.ok(Math.min(...xs(bottomPieces[1])) >= 1.9 + TRIM.casingWidth - 0.06);
  assert.ok(skirting.every(box => box.bottom === 0 && box.top === TRIM.skirtingHeight));
  // The door: two sides from the floor and a head; the window: two sides, a head and a sill.
  assert.equal(boxes.filter(box => box.opening === 0).length, 3);
  assert.equal(boxes.filter(box => box.opening === 1).length, 4);
  const sill = boxes.find(box => box.opening === 1 && box.top === window_.bottom);
  assert.ok(sill);
  // Trim stands inside the room, on the wall's face.
  for (const box of boxes)
    for (const [x, y] of box.mp[0][0]) assert.ok(x > 0 && x < 4 && y > 0 && y < 3, `${x}, ${y}`);
});

test('no trim where the wall is taken away or is a railing', () => {
  const open = {...room, wt: [0, null, null, null], rail: [null, null, 1.1, null]};
  const boxes = trimBoxes([open], []);
  // Of four walls, two: the bottom one is gone, the top one is a railing.
  assert.equal(boxes.length, 2);
  assert.equal(trimBoxes([{...room, solid: true}], []).length, 0);
});

test('a balcony door beside its window, and two doors side by side, share one post; no casing stands in the other opening', () => {
  // On the bottom wall: the window from 0.8 to 2 m, the balcony door right after it, to 2.9 m.
  const window = {
    kind: 'window' as const,
    a: [0.8, 0] as [number, number],
    b: [2, 0] as [number, number],
    bottom: 0.85,
    top: 2.3,
  };
  const balconyDoor = {
    kind: 'door' as const,
    a: [2, 0] as [number, number],
    b: [2.9, 0] as [number, number],
    bottom: 0,
    top: 2.05,
  };
  const half = TRIM.casingWidth / 2;
  const onBottomWall = (box: TrimBox): boolean => ys(box).every(y => y < 0.2);
  // what of the box stands inside the opening from s0 to s1, along the wall
  const into = (box: TrimBox, s0: number, s1: number): number =>
    Math.max(0, Math.min(Math.max(...xs(box)), s1) - Math.max(Math.min(...xs(box)), s0));
  const standing = (boxes: TrimBox[]): TrimBox[] =>
    boxes.filter(box => box.opening !== null && onBottomWall(box) && box.top - box.bottom > 1);

  const block = trimBoxes([room], [window, balconyDoor]);
  const posts = standing(block).filter(box => Math.min(...xs(box)) < 2 && Math.max(...xs(box)) > 2);
  assert.equal(posts.length, 1, 'one post at the joint');
  assert.equal(posts[0].bottom, 0, 'from the floor, as the door');
  assert.equal(posts[0].top, window.top + TRIM.casingWidth, 'up to the higher head');
  for (const box of standing(block)) {
    assert.ok(into(box, 0.8, 2) <= half + 1e-9, 'nothing stands in the window');
    assert.ok(into(box, 2, 2.9) <= half + 1e-9, 'nothing stands in the door');
  }
  const sill = block.find(box => box.opening === 0 && box.top === window.bottom);
  assert.ok(sill && Math.max(...xs(sill)) <= Math.min(...xs(posts[0])) + 1e-9, 'the sill stops at the post');

  const doubleDoor = trimBoxes(
    [room],
    [
      {kind: 'door', a: [1, 0], b: [1.9, 0], bottom: 0, top: 2.05},
      {kind: 'door', a: [1.9, 0], b: [2.8, 0], bottom: 0, top: 2.05},
    ],
  );
  assert.equal(standing(doubleDoor).length, 3, 'a casing at each end and one post between');
  const skirting = doubleDoor.filter(box => box.opening === null && onBottomWall(box));
  assert.ok(
    skirting.every(box => Math.max(...xs(box)) <= 1 || Math.min(...xs(box)) >= 2.8),
    'no skirting between the doors',
  );
});

test('no casing round a stretch with no wall, a doorway up to the ceiling; the skirting still stops at it, a doorway under it keeps its casing', () => {
  const noWall: TrimOpening = {kind: 'door', leaf: false, a: [1, 0], b: [3, 0], bottom: 0, top: 2.6};
  const boxes = trimBoxes([room], [noWall], 2.6);
  assert.equal(boxes.filter(box => box.opening === 0).length, 0);
  assert.equal(boxes.filter(box => box.opening === null && ys(box).every(y => y < 0.1)).length, 2);
  const doorway: TrimOpening = {...noWall, top: 2.1};
  assert.equal(trimBoxes([room], [doorway], 2.6).filter(box => box.opening === 0).length, 3);
});

test("a door's lining covers the wall's cut from face to face, inside the doorway; none where there is no wall", () => {
  const faces = {outOfRoom: [0, -1] as [number, number], inRoom: 0.05, beyond: 0.2};
  const doorway = {...door, a: [1, 0] as [number, number], b: [1.9, 0] as [number, number]};
  const boards = doorLining(doorway, 3, faces);
  assert.equal(boards.length, 3);
  for (const board of boards) {
    assert.equal(board.opening, 3);
    assert.ok(Math.min(...xs(board)) >= 1 - 1e-9 && Math.max(...xs(board)) <= 1.9 + 1e-9);
    assert.ok(
      Math.abs(Math.max(...ys(board)) - 0.05) < 1e-9 && Math.abs(Math.min(...ys(board)) + 0.2) < 1e-9,
    );
    assert.ok(board.bottom >= 0 && board.top <= 2.05);
  }
  const stretch = {...doorway, leaf: false, top: 2.6};
  assert.deepEqual(doorLining(stretch, 0, faces, 2.6), []);
});
