// Does the tokenizer split text as spaCy does? Rebuilds each text from spaCy's tokens and compares.
//   node scripts/eval-tokenizer.js tagged.jsonl...
import { readFileSync, createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { Tokenizer } from '../src/tokenizer.js';

const tokenizer = new Tokenizer(JSON.parse(readFileSync(new URL('../data/tokenizer.json', import.meta.url), 'utf8')));
let docs = 0;
let same = 0;
const diffs = new Map();
for (const path of process.argv.slice(2)) {
  for await (const line of createInterface({ input: createReadStream(path) })) {
    if (!line) continue;
    const want = JSON.parse(line).tokens.map(([t, , ws]) => [t, ws]);
    const text = want.map(([t, ws]) => t + ws).join('');
    const got = tokenizer.tokenize(text);
    docs++;
    if (JSON.stringify(got) === JSON.stringify(want)) { same++; continue; }
    let i = 0;
    while (i < got.length && JSON.stringify(got[i]) === JSON.stringify(want[i])) i++;
    const key = `spaCy ${JSON.stringify(want.slice(i, i + 3).map((t) => t[0]))} vs ${JSON.stringify(got.slice(i, i + 3).map((t) => t[0]))}`;
    const d = diffs.get(key) ?? { n: 0, at: text.slice(Math.max(0, want.slice(0, i).map(([t, ws]) => t + ws).join('').length - 30)).slice(0, 80) };
    d.n++;
    diffs.set(key, d);
  }
}
console.log(`${same} of ${docs} texts tokenized as spaCy does (${((100 * same) / docs).toFixed(2)}%)`);
for (const [k, d] of [...diffs].sort((a, b) => b[1].n - a[1].n).slice(0, 25)) console.log(`  ${d.n}× ${k}  «${d.at}»`);
