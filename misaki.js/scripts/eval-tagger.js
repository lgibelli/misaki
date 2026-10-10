// How often the tagger's tags lead misaki to the same pronunciation as spaCy's would.
//   node scripts/eval-tagger.js model.json --hold 64317,1661,fed:0.75 tagged.jsonl...
// Most tags change nothing; these do: the words the lexicon keys by part of speech (lives, read, close...),
// misaki's special cases (a, I, by, in, used, am, vs), and whether an all-caps word is a proper noun (spelled out).
import { readFileSync, createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { Tagger } from '../src/tagger.js';
import { decide as decision } from './decide.js';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? dflt : args.splice(i, 2)[1];
};
const hold = opt('hold', '').split(',').filter(Boolean);
const show = Number(opt('show', 25));
const [modelPath, ...files] = args;
const tagger = new Tagger(JSON.parse(readFileSync(modelPath, 'utf8')));

let right = 0;
let total = 0;
const tally = {};
const misses = new Map();
for (const path of files) {
  const docs = [];
  for await (const line of createInterface({ input: createReadStream(path) })) if (line) docs.push(JSON.parse(line));
  for (const [src, group] of Map.groupBy(docs, (d) => d.src)) {
    const h = hold.find((x) => x.split(':')[0] === src);
    if (hold.length && !h) continue;
    const held = h?.includes(':') ? group.slice(Math.floor(group.length * Number(h.split(':')[1]))) : group;
    for (const d of held) {
      const texts = d.tokens.map((t) => t[0]);
      const got = tagger.tag(texts);
      d.tokens.forEach(([text, want], i) => {
        right += got[i] === want;
        total++;
        const a = decision(text, want, texts[i + 1]);
        if (!a) return;
        const b = decision(text, got[i], texts[i + 1]);
        const t = (tally[a[0]] ??= { same: 0, n: 0 });
        t.n++;
        if (a[1] === b[1]) return void t.same++;
        const key = `${text.toLowerCase()}: spaCy ${want} (${a[1]}) vs ${got[i]} (${b[1]})`;
        const m = misses.get(key) ?? { n: 0, example: texts.slice(Math.max(0, i - 6), i + 5).join(' ') };
        m.n++;
        misses.set(key, m);
      });
    }
  }
}
console.log(`tags: ${((100 * right) / total).toFixed(2)}% of ${total} tokens agree with spaCy`);
for (const [k, t] of Object.entries(tally)) console.log(`${k}: ${((100 * t.same) / t.n).toFixed(2)}% of ${t.n} decide the same`);
for (const [k, m] of [...misses].sort((a, b) => b[1].n - a[1].n).slice(0, show)) console.log(`  ${m.n}× ${k}   «${m.example}»`);
