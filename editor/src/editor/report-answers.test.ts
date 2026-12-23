// The developer's answers to reported problems: this browser keeps the key of each report it sent, asks with the keys, and is
// shown each answer once; what the service sends that is no answer is passed over.
import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {keepSentReport, loadAnswers, sentReports, showProblemAnswers, unseen} from './report-answers.ts';
import type {ProblemAnswer} from './report-answers.ts';

/** This browser's storage, as the answers read it. */
function freshStorage(): Map<string, string> {
  const store = new Map<string, string>();
  const storage = {
    getItem: (name: string) => store.get(name) ?? null,
    setItem: (name: string, value: string) => void store.set(name, value),
  };
  Object.assign(globalThis, {localStorage: storage});
  return store;
}

beforeEach(() => {
  freshStorage();
});

test('the key of each report sent is kept, the last twenty; an answer without one (an older service) keeps nothing', () => {
  keepSentReport({sent: true});
  keepSentReport(null);
  assert.deepEqual(sentReports(), []);
  for (let n = 0; n < 22; n++) keepSentReport({sent: true, id: `report-${n}`, key: `key-${n}`});
  const kept = sentReports();
  assert.equal(kept.length, 20);
  assert.deepEqual(kept[0], {id: 'report-2', key: 'key-2'});
  assert.deepEqual(kept[19], {id: 'report-21', key: 'key-21'});
});

test('the answers are asked with the keys alone, and what is no answer is passed over', async () => {
  let asked = '';
  const answer: ProblemAnswer = {
    id: 'report-1',
    at: '2026-12-14T13:40:29Z',
    text: 'new',
    answer: 'Fixed, try again.',
    answeredAt: '2026-12-14T16:00:00Z',
  };
  Object.assign(globalThis, {
    fetch: async (address: string) => {
      asked = address;
      return new Response(JSON.stringify({answers: [answer, {id: 'no answer'}, 'junk']}));
    },
  });
  const answers = await loadAnswers('/proxy', ['key-1', 'key-2']);
  assert.equal(asked, '/proxy/api/problems/answers?keys=key-1%2Ckey-2');
  assert.deepEqual(answers, [answer]);
  // shown once: an answer this browser has shown is not shown again
  assert.deepEqual(unseen(answers, ['report-1']), []);
  assert.deepEqual(unseen(answers, ['report-9']), [answer]);
  // a service that does not answer (offline, an older one): no answers, no error
  Object.assign(globalThis, {fetch: async () => new Response('not found', {status: 404})});
  assert.deepEqual(await loadAnswers('', ['key-1']), []);
});

test('a browser that reported nothing, or was shown every answer, asks the service nothing', async () => {
  const store = freshStorage();
  const asked: string[] = [];
  Object.assign(globalThis, {
    fetch: async (address: string) => {
      asked.push(address);
      return new Response(JSON.stringify({answers: []}));
    },
  });
  await showProblemAnswers('');
  assert.deepEqual(asked, []);
  keepSentReport({id: 'report-1', key: 'key-1'});
  keepSentReport({id: 'report-2', key: 'key-2'});
  store.set('home-twin:problem-answers-seen', JSON.stringify(['report-1']));
  await showProblemAnswers('');
  assert.deepEqual(asked, ['/api/problems/answers?keys=key-2']);
  store.set('home-twin:problem-answers-seen', JSON.stringify(['report-1', 'report-2']));
  await showProblemAnswers('');
  assert.equal(asked.length, 1);
});
