import test from 'node:test';
import assert from 'node:assert/strict';
import {searchCatalog, searchRank} from './catalog-search.ts';

const items = [
  {name: 'Armchair', cat: 'Living room', tags: 'seat'},
  {name: 'Side table', cat: 'Living room', tags: 'coffee end table'},
  {name: 'Coffee table', cat: 'Living room'},
  {name: 'Chair', cat: 'Kitchen & dining'},
  {name: 'Office chair', cat: 'Office'},
  {name: 'Coffee machine', cat: 'Kitchen & dining'},
];

test('the item named by the query first, then a word of the name, then inside a name, then by the tags', () => {
  assert.deepEqual(
    searchCatalog(items, 'chair').map(item => item.name),
    ['Chair', 'Office chair', 'Armchair'],
  );
  assert.deepEqual(
    searchCatalog(items, 'coffee').map(item => item.name),
    ['Coffee table', 'Coffee machine', 'Side table'],
  );
  assert.equal(searchRank(items[0], 'arm'), 2);
  assert.equal(searchRank(items[0], 'bed'), null);
  assert.deepEqual(searchCatalog(items, '  '), []);
});

test('a query not found whole is read word by word, a word also by its stem', () => {
  const catalog = [
    {name: 'Bed', cat: 'Bedroom'},
    {name: 'Bunk bed', cat: 'Bedroom'},
    {name: 'Wardrobe', cat: 'Bedroom'},
    {name: 'Sink', cat: 'Kitchen & dining'},
    {name: 'Office chair', cat: 'Office'},
    {name: 'Nightstand', cat: 'Bedroom'},
    {name: 'Wall shelf', cat: 'Storage'},
    {name: 'Shelving unit', cat: 'Storage', tags: 'bookcase bookshelf'},
  ];
  const names = (query: string): string[] => searchCatalog(catalog, query).map(item => item.name);
  // the bed by its name first, then the bedroom's other items by their room
  assert.deepEqual(names('single bed'), ['Bed', 'Bunk bed', 'Wardrobe', 'Nightstand']);
  assert.deepEqual(names('utility sink'), ['Sink']);
  assert.deepEqual(names('work chairs'), ['Office chair']);
  assert.deepEqual(names('nightstands'), ['Nightstand']);
  // the same stem, the word's ending changed
  assert.deepEqual(names('shelves'), ['Wall shelf', 'Shelving unit']);
  assert.deepEqual(names('bookcase'), ['Shelving unit']);
  assert.deepEqual(names('jacuzzi'), []);
  // the words only when the whole query finds nothing: "chair" finds the chairs, not the chaise longue by its stem
  assert.deepEqual(
    searchCatalog([...items, {name: 'Chaise longue', cat: 'Living room'}], 'chair').map(item => item.name),
    ['Chair', 'Office chair', 'Armchair'],
  );
});
