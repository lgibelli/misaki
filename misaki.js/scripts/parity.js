// Compares the port with Python misaki on the same texts (scripts/parity-ref.py made the reference).
//   node scripts/parity.js reference.jsonl [--oracle] [--fallback fake|espeak] [--tagger model.json] [--show 20]
// --oracle gives the port spaCy's own tokens and tags, to test the G2P alone.
import { readFileSync } from 'node:fs';
import { G2P, espeakFallback } from '../src/en.js';
import { Tokenizer } from '../src/tokenizer.js';
import { Tagger } from '../src/tagger.js';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf('--' + name);
  if (i < 0) return dflt;
  if (dflt === false) return args.splice(i, 1), true;
  return args.splice(i, 2)[1];
};
const oracle = opt('oracle', false);
const fallbackKind = opt('fallback', 'fake');
const taggerPath = opt('tagger', new URL('../data/tagger.json', import.meta.url).pathname);
const show = Number(opt('show', 20));
const [refPath] = args;
const refs = readFileSync(refPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

let tokenizer = new Tokenizer(json('../data/tokenizer.json'));
let tagger = oracle ? null : new Tagger(JSON.parse(readFileSync(taggerPath, 'utf8')));
let current = null;
if (oracle) {
  tokenizer = { tokenize: () => current.spacy.map(([t, , ws]) => [t, ws]) };
  tagger = { tag: () => current.spacy.map(([, tag]) => tag) };
}
const fallback =
  fallbackKind === 'fake'
    ? async (token) => [`<${token.text}>`, 1]
    : espeakFallback((await import('phonemizer')).phonemize);
const g2p = new G2P({ lexicon: { gold: json('../../misaki/data/us_gold.json'), silver: json('../../misaki/data/us_silver.json') }, tokenizer, tagger, fallback, unk: '' });

let same = 0;
let words = 0;
let wordsSame = 0;
const diffs = [];
for (const ref of refs) {
  current = ref;
  const [ps] = await g2p.call(ref.text);
  if (ps === ref.ps) same++;
  else diffs.push(ref);
  const a = ps.split(' ');
  const b = ref.ps.split(' ');
  words += b.length;
  if (a.length === b.length) wordsSame += a.filter((w, i) => w === b[i]).length;
  ref.got = ps;
}
console.log(`${same} of ${refs.length} texts identical (${((100 * same) / refs.length).toFixed(2)}%); ${((100 * wordsSame) / words).toFixed(2)}% of words`);
for (const d of diffs.slice(0, show)) {
  const a = d.got.split(' ');
  const b = d.ps.split(' ');
  const i = b.findIndex((w, k) => w !== a[k]);
  console.log(`  «${d.text.slice(0, 100)}»\n    misaki: …${b.slice(Math.max(0, i - 2), i + 4).join(' ')}\n    port:   …${a.slice(Math.max(0, i - 2), i + 4).join(' ')}`);
}
