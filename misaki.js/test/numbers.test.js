import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardinal, ordinal, year, decimal } from '../src/numbers.js';
import { json } from './helpers.js';

// test/fixtures/num2words.json: what Python's num2words says, the words misaki reads numbers with.
const ref = json('./fixtures/num2words.json');

for (const [name, fn] of Object.entries({ cardinal, ordinal, year, decimal })) {
  test(`${name}s as num2words says them`, () => {
    for (const [n, want] of Object.entries(ref[name])) assert.equal(fn(n), want, n);
  });
}
