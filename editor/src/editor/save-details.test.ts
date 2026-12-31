import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

const manual = new URL('../../../docs/manual/', import.meta.url);

// The generic sync check allows internal fields and checks only labels already in the text.
test('the floor ID shown on a photo error leads to the manual page for plan files', () => {
  const coverage: unknown = JSON.parse(readFileSync(new URL('coverage.json', manual), 'utf8'));
  assert.ok(coverage && typeof coverage === 'object' && 'features' in coverage);
  const {features} = coverage;
  assert.ok(features && typeof features === 'object' && 'StoreyFacts.id' in features);
  assert.equal(features['StoreyFacts.id'], 'versions.md');
});

test('floor photo help distinguishes an empty floor from a failed read', () => {
  const page = readFileSync(new URL('versions.md', manual), 'utf8');
  const section = page.split(/^## /m).find(text => text.includes('**Floor photos**'));
  assert.ok(section && section.includes('**No photo**'));
  assert.ok(section.includes('**Photo unavailable**'));
});
