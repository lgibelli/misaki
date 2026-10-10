// Hand-labeled heteronyms (test/heteronyms.tsv): how often spaCy's tags and the tagger's lead misaki to the right
// pronunciation. Both get spaCy's tokens, so this measures the tags alone.
//   node scripts/eval-heteronyms.js model.json heteronyms.spacy.jsonl
import { readFileSync } from 'node:fs';
import { Tagger } from '../src/tagger.js';
import { decide } from './decide.js';

const [modelPath, spacyPath] = process.argv.slice(2);
const tagger = new Tagger(JSON.parse(readFileSync(modelPath, 'utf8')));
const cases = readFileSync(new URL('../test/heteronyms.tsv', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
const tagged = readFileSync(spacyPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const score = { spacy: 0, tagger: 0 };
const misses = [];
cases.forEach(([tag, word, sentence], n) => {
  const tokens = tagged[n].tokens;
  if (tokens.map((t) => t[0]).join('') .replace(/\s/g, '') !== sentence.replace(/\s/g, '')) throw new Error(`line ${n}: out of step`);
  const i = tokens.findIndex((t) => (word === 'A' || word === 'I' ? t[0] === word : t[0].toLowerCase() === word.toLowerCase()));
  if (i < 0) throw new Error(`no "${word}" in: ${sentence}`);
  const next = tokens[i + 1]?.[0] ?? '';
  const want = decide(word === 'A' || word === 'I' ? word : tokens[i][0], tag, next)?.[1];
  const ours = tagger.tag(tokens.map((t) => t[0]))[i];
  const got = { spacy: decide(tokens[i][0], tokens[i][1], next)?.[1], tagger: decide(tokens[i][0], ours, next)?.[1] };
  for (const k in got) score[k] += got[k] === want;
  if (got.spacy !== want || got.tagger !== want) misses.push(`${got.spacy === want ? ' ' : 'S'}${got.tagger === want ? ' ' : 'T'} ${word} ${tag}: spaCy ${tokens[i][1]}, tagger ${ours}  «${sentence}»`);
});
console.log(`${cases.length} sentences: spaCy ${score.spacy} right (${((100 * score.spacy) / cases.length).toFixed(1)}%), tagger ${score.tagger} right (${((100 * score.tagger) / cases.length).toFixed(1)}%)`);
for (const m of misses) console.log('  ' + m);
