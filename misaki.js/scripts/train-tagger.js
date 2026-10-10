// Trains the averaged perceptron in src/tagger.js on text tagged by spaCy.
//   node --max-old-space-size=8192 scripts/train-tagger.js --out model.json --iter 6 --hold 64317,1661,fed:0.75 tagged.jsonl...
// Each input line is {"src": "...", "tokens": [[text, tag, whitespace], ...]} (scripts/corpus/spacy-tag.py makes them).
// --hold keeps sources out of training for the evaluation: a src id, or "fed:0.75" for the last quarter of src "fed".
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { features, context, normalize, Tagger } from '../src/tagger.js';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? dflt : args.splice(i, 2)[1];
};
const out = opt('out', 'tagger.json');
const iterations = Number(opt('iter', 6));
const hold = opt('hold', '').split(',').filter(Boolean);
const minWeight = Number(opt('min-weight', 2));
const files = args;

async function load(path) {
  const docs = [];
  for await (const line of createInterface({ input: createReadStream(path) })) if (line) docs.push(JSON.parse(line));
  return docs;
}

const all = (await Promise.all(files.map(load))).flat();
const bySrc = Map.groupBy(all, (d) => d.src);
const train = [];
const test = [];
for (const [src, docs] of bySrc) {
  const h = hold.find((x) => x.split(':')[0] === src);
  if (!h) train.push(...docs);
  else if (!h.includes(':')) test.push(...docs);
  else {
    const cut = Math.floor(docs.length * Number(h.split(':')[1]));
    train.push(...docs.slice(0, cut));
    test.push(...docs.slice(cut));
  }
}
const words = (docs) => docs.reduce((n, d) => n + d.tokens.length, 0);
console.log(`train ${train.length} docs ${words(train)} tokens; test ${test.length} docs ${words(test)} tokens`);

// Words that nearly always take one tag skip the model.
const counts = new Map();
for (const d of train) for (const [w, t] of d.tokens) {
  let c = counts.get(w);
  if (!c) counts.set(w, (c = new Map()));
  c.set(t, (c.get(t) ?? 0) + 1);
}
const tagdict = {};
for (const [w, c] of counts) {
  const n = [...c.values()].reduce((a, b) => a + b, 0);
  const [tag, k] = [...c].sort((a, b) => b[1] - a[1])[0];
  if (n >= 20 && k / n >= 0.995) tagdict[w] = tag;
}
// Each word's ambiguity class: the tags it takes at least 5% of the time.
const lower = new Map();
for (const d of train) for (const [w, t] of d.tokens) {
  const k = normalize(w);
  let c = lower.get(k);
  if (!c) lower.set(k, (c = new Map()));
  c.set(t, (c.get(t) ?? 0) + 1);
}
const amb = {};
for (const [w, c] of lower) {
  const n = [...c.values()].reduce((a, b) => a + b, 0);
  if (n >= 3) amb[w] = [...c].filter(([, k]) => k / n >= 0.05).map(([t]) => t).sort().join('|');
}
// Words misaki says differently by part of speech can take every tag its lexicon keys them on, whatever the corpus
// happened to use them as ("records" is a verb too): the tagger has to read the context for them.
const gold = JSON.parse(readFileSync(new URL('../../misaki/data/us_gold.json', import.meta.url), 'utf8'));
const keyTags = (word, key) => {
  if (key === 'VERB') return word.endsWith('s') && !word.endsWith('ss') ? ['VBZ'] : word.endsWith('ed') ? ['VBD', 'VBN'] : word.endsWith('ing') ? ['VBG'] : ['VB', 'VBP'];
  if (key === 'NOUN') return word.endsWith('s') && !word.endsWith('ss') ? ['NNS'] : ['NN'];
  return { ADJ: ['JJ'], ADV: ['RB'], VBD: ['VBD'], VBN: ['VBN'], VBP: ['VBP'], DT: ['DT'] }[key] ?? [];
};
for (const [w, v] of Object.entries(gold)) {
  if (!v || typeof v !== 'object' || w !== w.toLowerCase()) continue;
  const tags = new Set(amb[w] ? amb[w].split('|') : []);
  for (const k of Object.keys(v)) for (const t of keyTags(w, k)) tags.add(t);
  if (tags.size) amb[w] = [...tags].sort().join('|');
}
const ambMap = new Map(Object.entries(amb));
const tags = [...new Set(train.flatMap((d) => d.tokens.map((t) => t[1])))].sort();
const tagIndex = new Map(tags.map((t, i) => [t, i]));
console.log(`${tags.length} tags, ${Object.keys(tagdict).length} words in the tag dictionary, ${ambMap.size} ambiguity classes`);

// Lazily allocated per feature: weights, their running totals, and when each was last changed.
const W = new Map();
let instances = 0;
function slot(f) {
  let s = W.get(f);
  if (!s) W.set(f, (s = { w: new Float64Array(tags.length), tot: new Float64Array(tags.length), at: new Float64Array(tags.length) }));
  return s;
}
function bump(f, c, v) {
  const s = slot(f);
  s.tot[c] += (instances - s.at[c]) * s.w[c];
  s.at[c] = instances;
  s.w[c] += v;
}
function guess(feats) {
  const scores = new Float64Array(tags.length);
  for (const f of feats) {
    const s = W.get(f);
    if (s) for (let k = 0; k < tags.length; k++) scores[k] += s.w[k];
  }
  let best = 0;
  for (let k = 1; k < tags.length; k++) if (scores[k] > scores[best] || (scores[k] === scores[best] && tags[k] < tags[best])) best = k;
  return best;
}

let seed = 1;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
for (let it = 0; it < iterations; it++) {
  let right = 0;
  let total = 0;
  for (const d of train) {
    const texts = d.tokens.map((t) => t[0]);
    const ctx = context(texts, ambMap);
    let prev = '-START-';
    let prev2 = '-START2-';
    texts.forEach((text, i) => {
      const truth = d.tokens[i][1];
      let tag = tagdict[text] ?? (/^\s+$/.test(text) ? '_SP' : null);
      if (!tag) {
        const feats = features(i, ctx, prev, prev2);
        const g = guess(feats);
        instances++;
        const t = tagIndex.get(truth);
        if (g !== t) for (const f of feats) { bump(f, t, 1); bump(f, g, -1); }
        tag = tags[g];
      }
      right += tag === truth;
      total++;
      prev2 = prev;
      prev = tag;
    });
  }
  console.log(`iteration ${it + 1}: ${((100 * right) / total).toFixed(2)}% on the training set, ${W.size} features`);
  for (let i = train.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [train[i], train[j]] = [train[j], train[i]];
  }
}

const weights = {};
for (const [f, s] of W) {
  const avg = {};
  for (let k = 0; k < tags.length; k++) {
    const v = (s.tot[k] + (instances - s.at[k]) * s.w[k]) / instances;
    if (Math.abs(v) >= minWeight) avg[k] = Math.round(v * 10) / 10;
  }
  if (Object.keys(avg).length) weights[f] = avg;
}
const model = { tags, tagdict, amb, weights };
writeFileSync(out, JSON.stringify(model));
console.log(`${out}: ${Object.keys(weights).length} features`);

if (test.length) {
  const tagger = new Tagger(model);
  let right = 0;
  let total = 0;
  for (const d of test) {
    const got = tagger.tag(d.tokens.map((t) => t[0]));
    d.tokens.forEach((t, i) => { right += got[i] === t[1]; total++; });
  }
  console.log(`held out: ${((100 * right) / total).toFixed(2)}% of ${total} tokens agree with spaCy`);
}
