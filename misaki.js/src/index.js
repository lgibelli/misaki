// misaki-js: misaki's English G2P for Kokoro, in JavaScript.
//
//   import { createG2P } from 'misaki-js';
//   import { phonemize } from 'phonemizer'; // optional: espeak-ng for words the lexicon doesn't know
//   const g2p = await createG2P({ espeak: phonemize });
//   await g2p.phonemize('My neighbor lives above a bakery.'); // 'mI nˈAbəɹ lˈɪvz əbˈʌv ɐ bˈAkəɹi.'
import { G2P, espeakFallback, tokensToPhonemes } from './en.js';
import { Tokenizer } from './tokenizer.js';
import { Tagger } from './tagger.js';

export { G2P, espeakFallback, tokensToPhonemes, Tokenizer, Tagger };
export { cardinal, ordinal, year, decimal } from './numbers.js';

const FILES = (british) => ({
  gold: `${british ? 'gb' : 'us'}_gold.json`,
  silver: `${british ? 'gb' : 'us'}_silver.json`,
  tokenizer: 'tokenizer.json',
  tagger: 'tagger.json',
});

// The data files: in Node from the package's data folder, elsewhere fetched from baseUrl (or the package's own URL).
export async function loadData({ british = false, baseUrl = new URL('../data/', import.meta.url) } = {}) {
  const base = new URL(baseUrl);
  const read =
    base.protocol === 'file:'
      ? async (name) => JSON.parse(await (await import('node:fs/promises')).readFile(new URL(name, base), 'utf8'))
      : async (name) => {
          const res = await fetch(new URL(name, base));
          if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
          return res.json();
        };
  const files = FILES(british);
  const entries = await Promise.all(Object.entries(files).map(async ([k, name]) => [k, await read(name)]));
  return Object.fromEntries(entries);
}

// espeak: a phonemize(text, language) function returning espeak-ng's IPA lines (the "phonemizer" package's), for the
// words the lexicon doesn't know; without it they're left out, as misaki does without a fallback.
export async function createG2P({ british = false, espeak = null, data = null, baseUrl, unk = '' } = {}) {
  data ??= await loadData({ british, ...(baseUrl && { baseUrl }) });
  const g2p = new G2P({
    lexicon: { gold: data.gold, silver: data.silver },
    tokenizer: new Tokenizer(data.tokenizer),
    tagger: new Tagger(data.tagger),
    british,
    fallback: espeak ? espeakFallback(espeak, { british }) : null,
    unk,
  });
  return {
    g2p,
    // The phonemes Kokoro reads for the text.
    async phonemize(text) {
      const [, tokens] = await g2p.call(text);
      return tokensToPhonemes(tokens);
    },
    // Kokoro reads at most 510 phonemes at a time: the text in chunks it can read, cut where KPipeline cuts them.
    async chunks(text) {
      const [, tokens] = await g2p.call(text);
      return chunk(tokens);
    },
  };
}

const tokensToText = (tokens) => tokens.map((t) => t.text + t.whitespace).join('').trim();

// KPipeline.waterfall_last: the last sentence end, else clause end, else comma, that keeps the chunk under 510.
function waterfallLast(tokens, nextCount, waterfall = ['!.?…', ':;', ',—'], bumps = [')', '”']) {
  for (const w of waterfall) {
    let z = tokens.findLastIndex((t) => t.phonemes != null && t.phonemes.length === 1 && w.includes(t.phonemes));
    if (z < 0) continue;
    z++;
    if (z < tokens.length && bumps.includes(tokens[z].phonemes)) z++;
    if (nextCount - tokensToPhonemes(tokens.slice(0, z)).length <= 510) return z;
  }
  return tokens.length;
}

// KPipeline.en_tokenize.
export function chunk(tokens) {
  const out = [];
  let tks = [];
  let pcount = 0;
  for (const t of tokens) {
    t.phonemes ??= '';
    let nextPs = t.phonemes + (t.whitespace ? ' ' : '');
    const nextPcount = pcount + nextPs.trimEnd().length;
    if (nextPcount > 510) {
      const z = waterfallLast(tks, nextPcount);
      out.push({ text: tokensToText(tks.slice(0, z)), phonemes: tokensToPhonemes(tks.slice(0, z)) });
      tks = tks.slice(z);
      pcount = tokensToPhonemes(tks).length;
      if (!tks.length) nextPs = nextPs.trimStart();
    }
    tks.push(t);
    pcount += nextPs.length;
  }
  if (tks.length) out.push({ text: tokensToText(tks), phonemes: tokensToPhonemes(tks) });
  return out;
}
