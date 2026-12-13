// The catalog's search: which items a query finds, and in what order. An item whose name is the query comes first, then one
// with a word of its name the query, then a word starting with it, then the query inside its name, then the query only in its
// room or tags; the catalog's own order inside each. A plain "contains" in the catalog's order gave "chair" the armchair first
// and "coffee" the side table (its tags), so people put armchairs at a dining table (the walks of 12.12).

/** What the search reads of an item: its name, its room in the catalog, its tags (all in the language shown). */
export interface Searchable {
  name: string;
  cat: string;
  tags?: string;
}

// soft hyphens in long names (de, nl) are not part of the words
const plain = (text: string): string => text.replace(/­/g, '').toLowerCase();
const wordsOf = (text: string): string[] => text.split(/[\s\-–—/,()]+/).filter(Boolean);

/** How well an item matches the query: 0 best, 4 only by its room or tags, 5 to 8 by its words (see wordsRank); null: not found. */
export function searchRank(item: Searchable, query: string): number | null {
  const q = plain(query.trim());
  if (!q) return null;
  const name = plain(item.name);
  const words = wordsOf(name);
  if (name === q) return 0;
  if (words.includes(q)) return 1;
  if (words.some(word => word.startsWith(q))) return 2;
  if (name.includes(q)) return 3;
  if (plain(item.cat + ' ' + (item.tags || '')).includes(q)) return 4;
  return wordsRank(item, q);
}

// The shortest word part that makes two words one: "shelf" for "shelves", a Russian nightstand's short name for its long one
// (a word's endings change in many languages). Loose ("chair" would find "chaise"), so the words are read only when the whole query finds nothing.
const SAME_START = 4;
const SAME_START_SHARE = 0.6;

/** Whether a word of the query is this word of an item, one starting the other, or both on the same stem. */
function sameWord(queryWord: string, itemWord: string): boolean {
  if (queryWord === itemWord) return true;
  const shorter = Math.min(queryWord.length, itemWord.length);
  if (shorter >= 3 && (itemWord.startsWith(queryWord) || queryWord.startsWith(itemWord))) return true;
  let common = 0;
  while (common < shorter && queryWord[common] === itemWord[common]) common++;
  return common >= SAME_START && common >= shorter * SAME_START_SHARE;
}

/**
 * The query word by word, when it is not found whole: every word in the name 5, every word in the name or the tags 6, some of
 * them in the name 7, some only in the tags 8. "single bed" finds the bed, and in Russian "office armchair" the work chair (the walks of
 * 12.12: the whole query as one string found nothing, and a 60×40 custom box was placed instead).
 */
function wordsRank(item: Searchable, query: string): number | null {
  const queryWords = wordsOf(query).filter(word => word.length >= 2);
  if (!queryWords.length) return null;
  const nameWords = wordsOf(plain(item.name));
  const tagWords = wordsOf(plain(item.cat + ' ' + (item.tags || '')));
  const inName = queryWords.filter(word => nameWords.some(nameWord => sameWord(word, nameWord))).length;
  const inAny = queryWords.filter(word =>
    [...nameWords, ...tagWords].some(itemWord => sameWord(word, itemWord)),
  ).length;
  if (inName === queryWords.length) return 5;
  if (inAny === queryWords.length) return 6;
  if (inName) return 7;
  if (inAny) return 8;
  return null;
}

// The worst rank of the query found whole; past it the query is read word by word (wordsRank).
const WHOLE_QUERY = 4;

/** The items the query finds, best first, the given order kept among equals; word by word only when it is not found whole. */
export function searchCatalog<T extends Searchable>(items: readonly T[], query: string): T[] {
  const found = items
    .map((item, index) => ({item, index, rank: searchRank(item, query)}))
    .filter((match): match is {item: T; index: number; rank: number} => match.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index);
  const foundWhole = found.length > 0 && found[0].rank <= WHOLE_QUERY;
  return found.filter(match => !foundWhole || match.rank <= WHOLE_QUERY).map(match => match.item);
}
