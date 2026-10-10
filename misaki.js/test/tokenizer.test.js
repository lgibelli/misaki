import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jsonl, tokenizer } from './helpers.js';

test("splits text as spaCy's en_core_web_sm does", () => {
  for (const { spacy } of jsonl('./fixtures/misaki-fake.jsonl')) {
    const want = spacy.map(([t, , ws]) => [t, ws]);
    assert.deepEqual(tokenizer.tokenize(want.map(([t, ws]) => t + ws).join('')), want);
  }
});

test('contractions, abbreviations and affixes', () => {
  const words = (text) => tokenizer.tokenize(text).map(([t]) => t);
  assert.deepEqual(words("I can't, she'd've."), ['I', 'ca', "n't", ',', 'she', "'d", "'ve", '.']);
  assert.deepEqual(words('Mr. Smith paid $4.20 (U.S.).'), ['Mr.', 'Smith', 'paid', '$', '4.20', '(', 'U.S.', ')', '.']);
  assert.deepEqual(words('“Don’t,” he said—twice.'), ['“', 'Do', 'n’t', ',', '”', 'he', 'said', '—', 'twice', '.']);
});
