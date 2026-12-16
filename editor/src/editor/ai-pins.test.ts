// The AI build's pins (ai-pins.ts): which room and item a spot is, and what the service gets.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  roomAt,
  newPin,
  pinLabel,
  pinsToSend,
  pinsToRetry,
  refreshRetries,
  withoutFixed,
  changeCount,
  MAX_PIN_PHOTOS,
  reportOf,
  earlierPins,
  isVideoQuestion,
  pinShownWords,
  questionPins,
  readVideoQuestions,
  wordlessPins,
} from './ai-pins.ts';
import type {EarlierRound, Pin, PinPlan, PinRound, ReportView} from './ai-pins.ts';
import type {HomeView} from '../core/types.ts';

const plan: PinPlan = {
  rooms: [
    {
      id: 'r1',
      name: 'Kitchen',
      polygon: [
        [0, 0],
        [4, 0],
        [4, 3],
        [0, 3],
      ],
    },
    {
      id: 'r2',
      name: 'Bedroom',
      polygon: [
        [4, 0],
        [7, 0],
        [7, 3],
        [4, 3],
      ],
    },
    {
      id: 'shaft',
      name: 'Shaft',
      solid: true,
      polygon: [
        [1, 1],
        [1.5, 1],
        [1.5, 1.5],
        [1, 1.5],
      ],
    },
  ],
  furniture: [{id: 'r6_i1', name: 'Grey sofa'}],
};

test('a spot is in the room around it, or the nearest one just outside, never in a shaft', () => {
  assert.equal(roomAt(plan, [2, 1])?.id, 'r1');
  assert.equal(roomAt(plan, [1.2, 1.2])?.id, 'r1');
  assert.equal(roomAt(plan, [7.3, 1.5])?.id, 'r2');
  assert.equal(roomAt(plan, [10, 10]), null);
});

test('a pin in 3D takes its room from the point inside the wall it hit, and the item it hit', () => {
  const pin = newPin(plan, {p: [4.0, 1.5], z: 1.2, inside: [3.9, 1.5], item: 'r6_i1'});
  assert.deepEqual(pin, {
    x: 4,
    y: 1.5,
    z: 1.2,
    room: 'r1',
    roomName: 'Kitchen',
    item: 'r6_i1',
    itemName: 'Grey sofa',
    text: '',
    view: null,
    photos: [],
  });
  assert.equal(pinLabel(pin, 'Outside'), 'Grey sofa · Kitchen');
  assert.equal(pinLabel(newPin(plan, {p: [10, 10]}), 'Outside'), 'Outside');
});

test('only pins with words go, numbered in order; the count adds the note for the whole home', () => {
  const pins = [
    {...newPin(plan, {p: [1, 1]}), text: ' no wall here '},
    {...newPin(plan, {p: [5, 1]}), text: ''},
    {...newPin(plan, {p: [10, 10]}), text: 'a balcony'},
  ];
  assert.deepEqual(pinsToSend(pins), [
    {n: 1, x: 1, y: 1, room: 'r1', roomName: 'Kitchen', text: 'no wall here'},
    {n: 2, x: 10, y: 10, text: 'a balcony'},
  ]);
  assert.equal(changeCount({pins, text: ''}), 2);
  assert.equal(changeCount({pins, text: 'oak floors'}), 3);
});

test("a pin that came back goes with the owner's yes to its offer alone: the yes counts as a change", () => {
  const came = {
    ...newPin(plan, {p: [1, 1]}),
    text: '',
    said: 'this is the kitchen, not a bedroom',
    retry: {round: 1, n: 1, made: 'no' as const, codes: ['offer'], offer: {level: 'rooms', percent: 40}},
  };
  assert.equal(changeCount({pins: [came], text: ''}), 0, 'no words and no yes: "All right" leaves it');
  const yes = {...came, accept: 'rooms'};
  assert.equal(changeCount({pins: [yes], text: ''}), 1);
  assert.equal(pinsToSend([yes])[0].accept, 'rooms');
  assert.equal(changeCount({pins: [{...came, accept: 'plan'}], text: ''}), 0, 'a yes to a step not offered');
});

test("a pin's pictures go with it: what the owner saw and their photos, at most four", () => {
  const pin = {
    ...newPin(plan, {p: [2, 1]}),
    text: 'the sofa faces the window',
    view: 'view-k1.jpg',
    photos: ['photo-a.jpg', 'photo-b.jpg', 'photo-c.jpg', 'photo-d.jpg', 'photo-e.jpg'],
  };
  const [sent] = pinsToSend([pin]);
  assert.equal(sent.view, 'view-k1.jpg');
  assert.equal(sent.photos?.length, MAX_PIN_PHOTOS);
  // A pin put in 3D keeps the camera it was put from (D-081): the service looks at the changed home from there.
  const camera: HomeView = {t: [2, 0.4, -1], theta: 0.6, phi: 1, fit: [6, 4]};
  assert.deepEqual(pinsToSend([{...newPin(plan, {p: [2, 1]}), text: 'a lamp', camera}])[0].camera, camera);
  // A pin said again carries the pin it came back from (D-129): the developer sees how many times it was tried.
  const again: Pin = {
    ...newPin(plan, {p: [2, 1]}),
    text: 'again',
    retry: {round: 2, n: 3, made: 'no', codes: []},
  };
  assert.deepEqual(pinsToSend([again])[0].retryOf, {round: 2, n: 3});
  const reports: ReportView[] = [{round: 2, n: 3, status: 'looking', at: 'x'}];
  assert.equal(reportOf(again, reports)?.status, 'looking');
  assert.equal(reportOf({retry: {round: 1, n: 3, made: 'no', codes: []}}, reports), null);
  const [bare] = pinsToSend([{...newPin(plan, {p: [2, 1]}), text: 'a lamp'}]);
  assert.equal('view' in bare || 'photos' in bare, false);
});

test('the pins of the last round that did not work out come back, with why', () => {
  const lastRound = {
    round: 1,
    pins: [
      {
        n: 1,
        x: 2,
        y: 4,
        z: 0.5,
        item: 'r7_i13',
        itemName: 'Sofa',
        room: 'r6',
        roomName: 'Living room',
        text: 'faces the window',
        made: 'no',
        why: [
          {code: 'refused', text: '…'},
          {code: 'refused', text: '…'},
        ],
      },
      {n: 2, x: 2, y: 6, text: 'four chairs', made: 'yes', why: []},
      {
        n: 3,
        x: 1,
        y: 1,
        text: 'a column',
        photos: ['photo-a.jpg'],
        made: 'partly',
        why: [{code: 'box', text: '…'}],
      },
    ],
  } satisfies PinRound;
  const pins = pinsToRetry(lastRound);
  assert.deepEqual(
    pins.map(pin => pin.said),
    ['faces the window', 'a column'],
    'the words the app answered; the box is for the answer',
  );
  assert.deepEqual(
    pins.map(pin => pin.text),
    ['', ''],
  );
  assert.deepEqual(pins[0].retry, {round: 1, n: 1, made: 'no', codes: ['refused']});
  assert.equal(pins[0].z, 0.5);
  assert.deepEqual(pins[1].photos, ['photo-a.jpg']);
  assert.deepEqual(pinsToRetry(null), []);
});

test('a pin that came back follows what the service says of its round now: made, it leaves; still not, its reason is new', () => {
  // A round judged again: the plant (n 1) is made now; the kitchen run (n 2) is not, for another reason.
  const judgedAgain = {
    round: 1,
    pins: [
      {n: 1, x: 1, y: 3, item: 'r2_i19', text: 'flowers stand here', made: 'yes', why: []},
      {
        n: 2,
        x: 1,
        y: 1,
        item: 'r3_i1',
        text: 'what is this cube?',
        made: 'no',
        why: [{code: 'unchanged', text: '…'}],
      },
    ],
  } satisfies PinRound;
  const back = pinsToRetry({
    ...judgedAgain,
    pins: judgedAgain.pins.map(pin => ({...pin, made: 'no', why: [{code: 'box'}]})),
  });
  const now = refreshRetries(back, judgedAgain);
  assert.deepEqual(
    now.map(pin => pin.said),
    ['what is this cube?'],
  );
  assert.deepEqual(now[0].retry?.codes, ['unchanged']);
  // A made pin the owner added to stays, without its reason.
  const added = refreshRetries([{...back[0], text: 'three pots'}], judgedAgain);
  assert.equal(added.length, 1);
  assert.equal('retry' in added[0], false);
  // A pin kept before pins had their number is found by its words and its thing.
  const older: Pin = {...back[0], retry: {made: 'no', codes: ['box']}};
  assert.deepEqual(refreshRetries([older], judgedAgain), []);
  // The owner's own new pins and those of another round stay as they are.
  // A pin with only what refreshRetries reads of it.
  const own = {x: 2, y: 2, text: 'a rug here'} as Pin;
  // back[1] came back: it has its retry.
  const otherRound: Pin = {...back[1], retry: {...back[1].retry!, round: 2}};
  assert.deepEqual(refreshRetries([own, otherRound], judgedAgain), [own, otherRound]);
});

// The service reads each pin back (harness owner-result.ts): what it understood, and in the owner's words what it can't do yet
// or what it asks. The owner: "why was it unclear?" — it was understood, and the app could not do it.
test("a pin that comes back keeps what the service understood and said in the owner's words, and that it was sent on", () => {
  const lastRound = {
    round: 1,
    pins: [
      {
        n: 4,
        x: 12.3,
        y: 3.1,
        text: 'from here to the right the wall is white',
        made: 'no',
        understood: 'The wall right of the balcony door is plain white.',
        why: [
          {code: 'cannot', text: '…', say: 'A wall has one finish from corner to corner in this version.'},
        ],
      },
    ],
  } satisfies PinRound;
  const [pin] = pinsToRetry(lastRound);
  assert.deepEqual(pin.retry, {
    round: 1,
    n: 4,
    made: 'no',
    codes: ['cannot'],
    told: [{code: 'cannot', say: 'A wall has one finish from corner to corner in this version.'}],
    understood: 'The wall right of the balcony door is plain white.',
  });
  // Sent to the developer: that stays when the round is read again; what the service says is taken anew.
  // The pin came back: it has its retry.
  const sent: Pin = {...pin, retry: {...pin.retry!, reported: true}};
  const again = {
    ...lastRound,
    pins: [{...lastRound.pins[0], why: [{code: 'unclear', text: '…', say: 'Which wall do you mean?'}]}],
  };
  const [now] = refreshRetries([sent], again);
  assert.equal(now.retry?.reported, true);
  assert.deepEqual(now.retry?.told, [{code: 'unclear', say: 'Which wall do you mean?'}]);
});

test("the developer's round that fixed a pin takes it off the pins that came back; not made, the pin stays with its report", () => {
  const sent: Pin = {
    ...newPin(plan, {p: [1, 1]}),
    text: 'a door here',
    retry: {round: 1, n: 1, made: 'no', codes: [], reported: true},
  };
  const other: Pin = {
    ...newPin(plan, {p: [2, 2]}),
    text: 'the sofa',
    retry: {round: 1, n: 2, made: 'no', codes: []},
  };
  const madeRound = {
    round: 2,
    fixes: {round: 1, n: 1},
    pins: [{n: 1, x: 1, y: 1, text: 'a door here', made: 'yes' as const}],
  };
  assert.deepEqual(refreshRetries([sent, other], madeRound), [other]);
  assert.deepEqual(pinsToRetry(madeRound), []);
  const notMade = {...madeRound, pins: [{...madeRound.pins[0], made: 'no' as const}]};
  assert.deepEqual(refreshRetries([sent], notMade), [sent]);
  assert.deepEqual(pinsToRetry(notMade), []);
});

test('a pin the developer fixed leaves the pins that came back, whichever round fixed it', () => {
  const pin = (n: number): Pin => ({
    ...newPin(plan, {p: [n, 1]}),
    text: `pin ${n}`,
    retry: {round: 1, n, made: 'no', codes: [], reported: true},
  });
  const reports: ReportView[] = [
    {round: 1, n: 1, status: 'fixed', at: 'x', fixRound: 2},
    {round: 1, n: 2, status: 'looking', at: 'y'},
  ];
  assert.deepEqual(
    withoutFixed([pin(1), pin(2), pin(3)], reports).map(kept => kept.text),
    ['pin 2', 'pin 3'],
  );
});

// The owner: a pin not done should be a dialog. "Not clear where to move it: point at the spot, or drag it yourself on the plan" was answered by writing the
// pin again from scratch, and the service never saw what it had asked.
test('a pin that came back is a conversation: the answer goes with the words the app answered and what it said, round after round', () => {
  const lastRound = {
    round: 1,
    pins: [
      {
        n: 8,
        x: 7.3,
        y: 5.2,
        text: 'it is inside the shower, not outside',
        made: 'no',
        understood: 'The shower set hangs inside the glass shower.',
        why: [{code: 'same-place', text: '…'}],
      },
    ],
  } satisfies PinRound;
  const [back] = pinsToRetry(lastRound);
  const answerOfApp =
    'Understood as: The shower set hangs inside the glass shower. Not done: Not clear where to move it: point at the spot, or drag it yourself on the plan';
  // not answered: it goes again as it was, with what the app said
  assert.deepEqual(
    pinsToSend([back]).map(pin => [pin.text, pin.thread]),
    [
      [
        'it is inside the shower, not outside',
        [
          {who: 'owner', text: 'it is inside the shower, not outside'},
          {who: 'app', text: answerOfApp},
        ],
      ],
    ],
  );
  // answered: the answer is its words
  const [sent] = pinsToSend([{...back, text: 'on the back wall, behind the glass'}]);
  assert.equal(sent.text, 'on the back wall, behind the glass');
  assert.equal(sent.thread?.length, 2);
  assert.deepEqual(sent.retryOf, {round: 1, n: 8});
  // the next round gives the conversation back with the pin: it grows
  const [again] = pinsToRetry({
    round: 2,
    pins: [
      {
        ...sent,
        n: 1,
        roomName: sent.roomName ?? undefined,
        itemName: sent.itemName ?? undefined,
        made: 'no',
        why: [{code: 'unclear', text: '…', say: 'Which wall do you mean?'}],
      },
    ],
  });
  assert.equal(again.said, 'on the back wall, behind the glass');
  const [third] = pinsToSend([{...again, text: 'the one with the tiles'}]);
  assert.deepEqual(
    third.thread?.map(turn => turn.who + ': ' + turn.text),
    [
      'owner: it is inside the shower, not outside',
      'app: ' + answerOfApp,
      'owner: on the back wall, behind the glass',
      'app: Please clarify: Which wall do you mean?',
    ],
  );
  // a new pin has no conversation
  assert.equal(
    pinsToSend([{...back, said: undefined, retry: undefined, text: 'a rug here'}])[0].thread,
    undefined,
  );
});

test("the panel lists the review's earlier pins that were made, and every pin of the plan check's earlier readings", () => {
  const review: PinRound[] = [
    {
      round: 1,
      pins: [
        {n: 1, x: 1, y: 1, text: 'the sofa faces the window', made: 'yes'},
        {n: 2, x: 2, y: 1, text: 'no lamp here', made: 'no'},
      ],
    },
    {round: 2, pins: [{n: 1, x: 3, y: 1, text: 'a rug under the table', made: 'partly'}]},
  ];
  assert.deepEqual(
    earlierPins(review, false).map(pin => [pin.round, pin.text]),
    [[1, 'the sofa faces the window']],
    'one not made is pinned again this round, not listed',
  );
  const readings: EarlierRound[] = [
    {round: 1, pins: [{n: 1, x: 2, y: 1, roomName: 'Hall', text: 'no wall here'}]},
    {round: 2, pins: [{n: 1, x: 4, y: 0, text: 'the door opens the other way'}]},
  ];
  assert.deepEqual(
    earlierPins(readings, true).map(pin => [pin.round, pin.text]),
    [
      [1, 'no wall here'],
      [2, 'the door opens the other way'],
    ],
  );
  assert.deepEqual(earlierPins([], true), []);
});

test("the build's questions become pins: its question the app's turn, asking nothing until the owner answers; shown in the list", () => {
  const questions = readVideoQuestions([
    {
      x: 1,
      y: 2,
      room: 'room_1',
      text: 'The video shows a solid wall here. Take the window out?',
      photos: ['video-check-room_1-q1-1.jpg'],
    },
    {x: 1, y: 2, room: 'room_1', text: '  ', photos: []},
    {x: 'a', y: 2, room: 'room_1', text: 'x', photos: []},
  ]);
  assert.equal(questions.length, 1);
  assert.deepEqual(readVideoQuestions(null), []);
  const [pin] = questionPins(questions);
  assert.deepEqual(pin.thread, [
    {who: 'app', text: 'The video shows a solid wall here. Take the window out?'},
  ]);
  assert.equal(pin.text, '');
  assert.deepEqual(pin.photos, ['video-check-room_1-q1-1.jpg']);
  assert.equal(isVideoQuestion(pin), true);
  assert.equal(pinShownWords(pin), 'The video shows a solid wall here. Take the window out?');
  // Not answered, it asks nothing and is not sent; answered, it goes with the question before the answer.
  assert.equal(changeCount({pins: [pin], text: ''}), 0);
  assert.deepEqual(pinsToSend([pin]), []);
  const answered = {...pin, text: 'Yes, take it out'};
  assert.equal(isVideoQuestion(answered), false);
  assert.deepEqual(
    pinsToSend([answered]).map(sent => [sent.text, sent.thread]),
    [['Yes, take it out', [{who: 'app', text: 'The video shows a solid wall here. Take the window out?'}]]],
  );
});

test('the pins the owner put with no words are found, a photo or not; a question of the build not answered is none', () => {
  const said = {...newPin(plan, {p: [1, 1]}), text: 'the wall is white'};
  const bare = newPin(plan, {p: [5, 1]});
  const photoOnly = {...newPin(plan, {p: [2, 2]}), photos: ['photo-a.jpg']};
  const [question] = questionPins([{x: 6, y: 1, room: 'r2', text: 'Is there a window here?', photos: []}]);
  assert.deepEqual(wordlessPins([said, bare, question, photoOnly]), [1, 3]);
  assert.deepEqual(wordlessPins([said, question]), []);
});

test('a pin offered a bigger step says what the step is and its share, though the service sent no words of its own', () => {
  const [back] = pinsToRetry({
    round: 1,
    pins: [
      {
        n: 1,
        x: 1,
        y: 1,
        text: 'حمّام الخارج',
        made: 'no',
        why: [{code: 'offer', text: 'sure the things alone will not do it (0.84)'}],
        offer: {level: 'rooms', percent: 40},
      },
    ],
  });
  const [sent] = pinsToSend([{...back, text: 'the outdoor bathroom'}]);
  assert.equal(
    sent.thread?.at(-1)?.text,
    'This needs us to match the rooms to the plan again: about 40% of the package, more than one fix may take',
  );
});
