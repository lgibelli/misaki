// What a part-of-speech tag decides about how misaki says a word: the lexicon's pronunciation for words it keys by
// tag, its special cases, whether an all-caps word is spelled out. null when the tag changes nothing.
import { readFileSync } from 'node:fs';

const gold = JSON.parse(readFileSync(new URL('../../misaki/data/us_gold.json', import.meta.url), 'utf8'));

export const parent = (tag) =>
  tag.startsWith('VB') ? 'VERB' : tag.startsWith('NN') ? 'NOUN' : tag.startsWith('RB') || tag.startsWith('ADV') ? 'ADV' : tag.startsWith('JJ') || tag.startsWith('ADJ') ? 'ADJ' : tag;

export function decide(word, tag, next = '') {
  const entry = gold[word] ?? gold[word.toLowerCase()];
  if (word.toLowerCase() === 'used') return ['special', (tag === 'VBD' || tag === 'JJ') && next.toLowerCase() === 'to' ? 'jˈust' : 'jˈuzd'];
  if (entry && typeof entry === 'object') return ['lexicon', entry[tag in entry ? tag : parent(tag) in entry ? parent(tag) : 'DEFAULT']];
  switch (word) {
    case 'a': case 'A': return ['special', tag === 'DT' ? 'ɐ' : 'ˈA'];
    case 'I': return ['special', tag === 'PRP' ? 'ˌI' : 'other'];
    case 'am': case 'Am': case 'AM': return ['special', tag.startsWith('NN') ? 'NNP' : 'am'];
    case 'by': case 'By': case 'BY': return ['special', parent(tag) === 'ADV' ? 'bˈI' : 'by'];
    case 'in': case 'In': return ['special', tag === 'IN' ? 'IN' : 'ˈɪn'];
    case 'vs': case 'vs.': return ['special', tag === 'IN' ? 'versus' : 'vs'];
  }
  if (word.length > 1 && /^\p{Lu}+$/u.test(word)) return ['caps', tag === 'NNP' ? 'spelled' : 'word'];
  return null;
}
