// Part-of-speech tagger: a greedy averaged perceptron over Penn Treebank tags (the tag set spaCy's English models use,
// which is what misaki's lexicon and special cases key on). The weights are trained on public-domain text tagged by
// spaCy's en_core_web_sm (scripts/train-tagger.js), so it agrees with the tagger misaki runs in Python.

const START = ['-START-', '-START2-'];
const END = ['-END-', '-END2-'];

// The word as the features see it: lowercased, with numbers reduced to their shape.
export function normalize(word) {
  if (/^\d{4}$/.test(word)) return '!YEAR';
  if (/\d/.test(word)) return '!' + word.replace(/\d+/g, 'd').slice(0, 8);
  return word.toLowerCase();
}

// Capitalization and character classes, collapsed: "Hello" Xx, "USA" X, "U.S." X.X., "e-mail" x-x, "3pm" dx.
export function shape(word) {
  return word
    .replace(/\p{Lu}+/gu, 'X')
    .replace(/\p{Ll}+/gu, 'x')
    .replace(/\d+/g, 'd')
    .replace(/(.)\1+/g, '$1')
    .slice(0, 6);
}

export function features(i, { words, shapes, ambs }, prev, prev2) {
  // The context's lists are padded with two START and two END entries: word i of the text is words[i + 2]. ambs are
  // the tags each word takes (its ambiguity class), which lets the tagger look ahead.
  const j = i + 2;
  const w = words[j];
  const s = (x) => x.slice(-3);
  return [
    'b',
    'w ' + w,
    's ' + s(w),
    'p ' + w[0],
    'h ' + shapes[j],
    'h-1h ' + shapes[j - 1] + ' ' + shapes[j],
    't-1 ' + prev,
    't-2 ' + prev2,
    't-1t-2 ' + prev + ' ' + prev2,
    't-1w ' + prev + ' ' + w,
    'w-1 ' + words[j - 1],
    's-1 ' + s(words[j - 1]),
    'w-2 ' + words[j - 2],
    'w+1 ' + words[j + 1],
    's+1 ' + s(words[j + 1]),
    'w+2 ' + words[j + 2],
    'ww+1 ' + w + ' ' + words[j + 1],
    'w-1w ' + words[j - 1] + ' ' + w,
    'a ' + ambs[j],
    'a+1 ' + ambs[j + 1],
    'a+2 ' + ambs[j + 2],
    'aa+1 ' + ambs[j] + ' ' + ambs[j + 1],
    't-1a+1 ' + prev + ' ' + ambs[j + 1],
    't-1aa+1 ' + prev + ' ' + ambs[j] + ' ' + ambs[j + 1],
  ];
}

export function context(tokens, amb) {
  const words = tokens.map(normalize);
  return {
    words: [...START, ...words, ...END],
    shapes: [...START, ...tokens.map(shape), ...END],
    ambs: [...START, ...words.map((w) => amb.get(w) ?? '?'), ...END],
  };
}

export class Tagger {
  // model: { tags: [...], tagdict: { word: tag }, amb: { word: "NN|VB" }, weights: { feature: { tagIndex: weight } } }
  constructor(model) {
    this.tags = model.tags;
    this.tagdict = new Map(Object.entries(model.tagdict));
    this.amb = new Map(Object.entries(model.amb));
    this.weights = new Map(Object.entries(model.weights));
  }

  predict(feats) {
    const scores = new Float64Array(this.tags.length);
    for (const f of feats) {
      const ws = this.weights.get(f);
      if (ws) for (const k in ws) scores[k] += ws[k];
    }
    let best = 0;
    for (let k = 1; k < scores.length; k++) if (scores[k] > scores[best] || (scores[k] === scores[best] && this.tags[k] < this.tags[best])) best = k;
    return this.tags[best];
  }

  // tokens: the words of a text, in order (whitespace tokens included, as spaCy makes them); returns their tags.
  tag(tokens) {
    const ctx = context(tokens, this.amb);
    const tags = [];
    let prev = START[0];
    let prev2 = START[1];
    tokens.forEach((token, i) => {
      // A currency sign before a number is "$", as misaki's currency rules need ("€7" is seven euros), however rare
      // the sign was in the training text.
      const money = /^\p{Sc}$/u.test(token) && /^\d/.test(tokens[i + 1] ?? '');
      const tag = /^\s+$/.test(token) ? '_SP' : money ? '$' : this.tagdict.get(token) ?? this.predict(features(i, ctx, prev, prev2));
      tags.push(tag);
      prev2 = prev;
      prev = tag;
    });
    return tags;
  }
}
