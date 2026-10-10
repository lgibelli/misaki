import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { G2P } from '../src/en.js';
import { createG2P, chunk } from '../src/index.js';
import { g2p, jsonl, lexicon, tagger, tokenizer, fake, wordsSame } from './helpers.js';

// test/fixtures/misaki-*.jsonl: Python misaki's output for test/cases.txt, test/heteronyms.tsv and public-domain
// paragraphs (scripts/parity-ref.py), with the spaCy tokens and tags it used.
const fakes = jsonl('./fixtures/misaki-fake.jsonl');

test("says exactly what Python misaki says, given spaCy's tokens and tags", async () => {
  let current;
  const oracle = new G2P({
    lexicon,
    tokenizer: { tokenize: () => current.spacy.map(([t, , ws]) => [t, ws]) },
    tagger: { tag: () => current.spacy.map(([, tag]) => tag) },
    fallback: fake,
    unk: '',
  });
  for (current of fakes) assert.equal((await oracle.call(current.text))[0], current.ps, current.text);
});

test('with its own tokenizer and tagger, nearly all of it', async () => {
  const p = g2p();
  let same = 0;
  let words = 0;
  for (const ref of fakes) {
    const [ps] = await p.call(ref.text);
    same += wordsSame(ps, ref.ps) * ref.ps.split(' ').length;
    words += ref.ps.split(' ').length;
  }
  assert.ok(same / words > 0.99, `${((100 * same) / words).toFixed(2)}% of words the same`);
});

test("Kokoro's phonemes, as KPipeline joins them", async () => {
  let current;
  const oracle = new G2P({
    lexicon,
    tokenizer: { tokenize: () => current.spacy.map(([t, , ws]) => [t, ws]) },
    tagger: { tag: () => current.spacy.map(([, tag]) => tag) },
    fallback: fake,
    unk: '',
  });
  for (current of fakes.slice(0, 80)) {
    const [, tokens] = await oracle.call(current.text);
    assert.deepEqual(chunk(tokens).map((c) => c.phonemes).join(' '), current.kokoro, current.text);
  }
});

// Hand-labeled: what each word should sound like given its true part of speech in the sentence.
test('heteronyms by their part of speech', async () => {
  const cases = readFileSync(new URL('./heteronyms.tsv', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  const p = g2p();
  // The same G2P, with the word's true tag.
  let force = null;
  const truth = g2p({ tagger: { tag: (ws) => tagger.tag(ws).map((t, k) => (k === force.i ? force.tag : t)) } });
  let right = 0;
  const wrong = [];
  for (const [tag, word, sentence] of cases) {
    const words = tokenizer.tokenize(sentence).map(([t]) => t);
    force = { tag, i: words.findIndex((w) => (word === 'A' || word === 'I' ? w === word : w.toLowerCase() === word.toLowerCase())) };
    const said = (await p.call(sentence))[1];
    const want = (await truth.call(sentence))[1];
    const at = (tokens) => tokens.find((t) => t.text.toLowerCase() === word.toLowerCase())?.phonemes;
    if (at(said) === at(want)) right++;
    else wrong.push(`${word} (${tag}) in «${sentence}»: ${at(said)}, not ${at(want)}`);
  }
  assert.ok(right / cases.length >= 0.95, `${right} of ${cases.length} right:\n${wrong.join('\n')}`);
});

test('createG2P: the API, with espeak for unknown words', async () => {
  const { phonemize } = await import('phonemizer');
  const g = await createG2P({ espeak: phonemize });
  // Python misaki's, for both
  assert.equal(await g.phonemize('My neighbor lives above a bakery.'), 'mˌI nˈAbəɹ lˈɪvz əbˈʌv ɐ bˈAkəɹi.');
  assert.equal(await g.phonemize('Their lives changed overnight.'), 'ðˌɛɹ lˈIvz ʧˈAnʤd ˌOvəɹnˈIt.');
  const espeak = jsonl('./fixtures/misaki-espeak.jsonl');
  let same = 0;
  for (const ref of espeak) same += (await g.phonemize(ref.text)) === ref.kokoro;
  assert.ok(same / espeak.length > 0.9, `${same} of ${espeak.length} the same as misaki with espeak`);
});

test('long text comes in chunks Kokoro can read', async () => {
  const g = await createG2P();
  const text = Array.from({ length: 40 }, (_, i) => `Sentence number ${i + 1} is here, and it says very little.`).join(' ');
  const chunks = await g.chunks(text);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(c.phonemes.length <= 510);
  assert.equal(chunks.map((c) => c.text).join(' '), text);
});
