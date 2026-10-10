# misaki-js

[misaki](https://github.com/hexgrad/misaki)'s English G2P (grapheme-to-phoneme), ported to JavaScript. It turns English
text into the phonemes [Kokoro](https://github.com/hexgrad/kokoro) reads, the way Kokoro's Python pipeline does, in
Node or a browser, with no Python.

Kokoro's Python pipeline uses misaki. [kokoro-js](https://www.npmjs.com/package/kokoro-js) uses espeak-ng instead, which
doesn't parse the sentence: it reads a heteronym one way unless a word right before it, often a pronoun, says
otherwise. Neither is always right:

| | kokoro-js (espeak-ng) | misaki-js |
|---|---|---|
| He **lives** in a van. | lˈɪvz ✓ | lˈɪvz ✓ |
| My neighbor **lives** above a bakery. | lˈaɪvz ✗ | lˈɪvz ✓ |
| Their **lives** changed overnight. | lˈaɪvz ✓ | lˈIvz ✓ |
| She **read** the letter twice. | ɹˈiːd ✗ | ɹˈɛd ✓ |
| Have you **read** the contract? | ɹˈɛd ✓ | ɹˈid ✗ |
| Our schedules **conflict** on Tuesday. | kˈɑːnflɪkt ✗ | kənflˈɪkt ✓ |

misaki tags each word's part of speech first (with spaCy, in Python), and its dictionary of 90,000 words says 790
heteronyms differently by tag: *lives*, *read*, *close*, *use*, *record*, *present*, *wind*, *tear*... misaki-js does
the same, with a tokenizer and a tagger of its own in place of spaCy's.

## Use

```js
import { createG2P } from 'misaki-js';
import { phonemize } from 'phonemizer'; // optional, see below

const g2p = await createG2P({ espeak: phonemize });
await g2p.phonemize('My neighbor lives above a bakery.');
// 'mˌI nˈAbəɹ lˈɪvz əbˈʌv ɐ bˈAkəɹi.'
```

With kokoro-js, hand Kokoro the phonemes instead of the text:

```js
import { KokoroTTS } from 'kokoro-js';

const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8' });
for (const { phonemes } of await g2p.chunks(text)) {
  const { input_ids } = tts.tokenizer(phonemes, { truncation: true });
  const audio = await tts.generate_from_ids(input_ids, { voice: 'af_heart' });
  // ...
}
```

`chunks(text)` cuts the text where Kokoro's Python pipeline does: Kokoro reads at most 510 phonemes at a time.

- `createG2P({ british, espeak, baseUrl, data, unk })`: `british: true` uses misaki's British lexicons. In a browser,
  the data files load from `baseUrl` (the package's `data/` folder, served wherever you like); in Node they're read
  from the package.
- `g2p.phonemize(text)`: the phonemes, as one string.
- `g2p.chunks(text)`: `[{ text, phonemes }]`, each under 510 phonemes.
- `g2p.g2p.call(text)`: `[phonemes, tokens]`, as misaki's `G2P.__call__` returns them, each token with its `tag`.

misaki's inline markup works as it does in Python: `[Kokoro](/kˈOkəɹO/)` sets a word's phonemes,
`[word](+2)` or `[word](-1)` its stress.

### Words the dictionary doesn't know

misaki asks espeak-ng for those, and so does misaki-js if you pass `espeak`: a `phonemize(text, language)` that
returns espeak-ng's IPA, as the [phonemizer](https://www.npmjs.com/package/phonemizer) package's does (kokoro-js
already depends on it). Without it they're left out. misaki-js doesn't bundle espeak-ng, which is GPL-3.0.

## How close to misaki

All measured on text none of it was trained on: 1,855 texts (public-domain books, Federal Reserve speeches, and the
hard cases in `test/cases.txt`: money, dates, abbreviations, contractions, URLs, misaki's markup).

- **The G2P**, given spaCy's own tokens and tags: identical to Python misaki on every text. With espeak-ng for the
  unknown words, 99.99% of words (the npm package ships an older espeak-ng; see `espeakFallback` in `src/en.js`).
- **The tokenizer** splits text exactly as spaCy's `en_core_web_sm` does, on all of 81,245 texts.
- **The tagger** agrees with spaCy's on 97.9% of 538,000 tokens, and where a tag changes how misaki says a word, it
  leads to the same pronunciation 99.3% of the time.
- **End to end**, misaki-js on its own: 99.74% of words come out the same as misaki's.

Where they differ, it's the taggers that disagree, and spaCy isn't always the one that's right. On the 194
hand-labeled sentences in `test/heteronyms.tsv`, spaCy leads misaki to 188 right pronunciations and misaki-js to 187:
spaCy misses "Our schedules **conflict**" and "**Insert** the key", misaki-js "The museum **houses**", "Small mistakes
**compound**" and "The trail **winds**"; both miss "Have you **read** the contract?" and "The shops **close** at nine".

## How it's built

- `src/en.js`: misaki's `en.py`, line by line.
- `src/tokenizer.js`: spaCy's tokenizer algorithm, with `en_core_web_sm`'s rules (`data/tokenizer.json`, exported by
  `scripts/export-tokenizer.py` and converted to JavaScript regular expressions by `scripts/build-tokenizer.js`).
- `src/tagger.js`: an averaged perceptron over Penn Treebank tags, trained on 5.9 million words of public-domain
  text tagged by `en_core_web_sm` (`scripts/corpus/`). misaki's lexicon tells it which words can be a noun or a verb,
  so it reads the context for those, whatever the training text happened to use them as. 6.9 MB, 1.8 MB gzipped.
- `src/numbers.js`: numbers as words, as Python's num2words says them (checked against it, written independently).
- The lexicons are misaki's (`misaki/data`), copied in when the package is packed.

## Test

```sh
npm install
npm test
```

The fixtures in `test/fixtures` come from Python misaki (`scripts/parity-ref.py`); `scripts/parity.js` compares the
two on any text.

## License

Apache-2.0, as misaki. `data/tokenizer.json` holds spaCy's English tokenizer rules and `data/tagger.json` was trained
on `en_core_web_sm`'s tags: both MIT, Copyright (c) 2016-2024 ExplosionAI GmbH. See NOTICE.
