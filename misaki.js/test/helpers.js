import { readFileSync } from 'node:fs';
import { G2P } from '../src/en.js';
import { Tokenizer } from '../src/tokenizer.js';
import { Tagger } from '../src/tagger.js';

export const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
export const jsonl = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

export const lexicon = { gold: json('../data/us_gold.json'), silver: json('../data/us_silver.json') };
export const tokenizer = new Tokenizer(json('../data/tokenizer.json'));
export const tagger = new Tagger(json('../data/tagger.json'));

// Words the lexicon doesn't know, said as <word>: the same placeholder the Python reference used (test/fixtures).
export const fake = async (token) => [`<${token.text}>`, 1];

export const g2p = (o = {}) => new G2P({ lexicon, tokenizer, tagger, fallback: fake, unk: '', ...o });

// Fractions of words that are the same, position by position.
export function wordsSame(a, b) {
  const x = a.split(' ');
  const y = b.split(' ');
  return x.length === y.length ? x.filter((w, i) => w === y[i]).length / y.length : 0;
}
