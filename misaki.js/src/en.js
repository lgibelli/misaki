// misaki's English G2P (misaki/en.py), ported to JavaScript: the same lexicons, rules and output. spaCy's tokenizer and
// tagger are replaced by src/tokenizer.js and src/tagger.js, num2words by src/numbers.js.
import { cardinal, ordinal, year, decimal } from './numbers.js';

const DIPHTHONGS = new Set('AIOQWYʤʧ');
const stressWeight = (ps) => (ps ? [...ps].reduce((n, c) => n + (DIPHTHONGS.has(c) ? 2 : 1), 0) : 0);

const SUBTOKEN_REGEX = /^['‘’]+|\p{Lu}(?=\p{Lu}\p{Ll})|(?:^-)?(?:\p{Nd}?[,.]?\p{Nd})+|[-_]+|['‘’]{2,}|\p{L}*?(?:['‘’]\p{L})*?\p{Ll}(?=\p{Lu})|\p{L}+(?:['‘’]\p{L})*|[^-_\p{L}'‘’\p{Nd}]|['‘’]+$/gu;
const subtokenize = (word) => word.match(SUBTOKEN_REGEX) ?? [];

const LINK_REGEX = /\[([^\]]+)\]\(([^)]*)\)/g;

const SUBTOKEN_JUNKS = new Set("',-._‘’/");
const PUNCTS = new Set(';:,.!?—…"“”');
const NON_QUOTE_PUNCTS = new Set([...PUNCTS].filter((p) => !'"“”'.includes(p)));

// https://github.com/explosion/spaCy/blob/master/spacy/glossary.py
const PUNCT_TAGS = new Set(['.', ',', '-LRB-', '-RRB-', '``', '""', "''", ':', '$', '#', 'NFP']);
const PUNCT_TAG_PHONEMES = { '-LRB-': '(', '-RRB-': ')', '``': '“', '""': '”', "''": '”' };

const LEXICON_ORDS = new Set([39, 45, ...Array.from({ length: 26 }, (_, i) => 65 + i), ...Array.from({ length: 26 }, (_, i) => 97 + i)]);
const CONSONANTS = new Set('bdfhjklmnpstvwzðŋɡɹɾʃʒʤʧθ');
const US_TAUS = new Set('AIOWYiuæɑəɛɪɹʊʌ');

const CURRENCIES = { $: ['dollar', 'cent'], '£': ['pound', 'pence'], '€': ['euro', 'cent'] };
const ORDINALS = new Set(['st', 'nd', 'rd', 'th']);
const isCurrencySymbol = (c) => c != null && Object.hasOwn(CURRENCIES, c);

const ADD_SYMBOLS = { '.': 'dot', '/': 'slash' };
const SYMBOLS = { '%': 'percent', '&': 'and', '+': 'plus', '@': 'at' };

const US_VOCAB = new Set('AIOWYbdfhijklmnpstuvwzæðŋɑɔəɛɜɡɪɹɾʃʊʌʒʤʧˈˌθᵊᵻʔ');
const GB_VOCAB = new Set('AIQWYabdfhijklmnpstuvwzðŋɑɒɔəɛɜɡɪɹʃʊʌʒʤʧˈˌːθᵊ');

const PRIMARY_STRESS = 'ˈ';
const SECONDARY_STRESS = 'ˌ';
const STRESSES = [SECONDARY_STRESS, PRIMARY_STRESS];
const VOWELS = new Set('AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻ');

const chars = (s) => [...s];
const hasStress = (ps) => STRESSES.some((s) => ps.includes(s));
const hasVowel = (ps) => chars(ps).some((c) => VOWELS.has(c));

// Python's str.isalpha(), .isspace(), .lower() == itself and the like.
const isAlpha = (s) => /^\p{L}+$/u.test(s);
const isSpace = (c) => /^[\s\x1c-\x1f\x85]$/u.test(c);
const isLower = (s) => s === s.toLowerCase();
const isUpper = (s) => s === s.toUpperCase();
const capitalize = (s) => {
  const [first = '', ...rest] = chars(s);
  return first.toUpperCase() + rest.join('').toLowerCase();
};
export const isDigit = (text) => /^[0-9]+$/.test(text);
const allLexiconOrds = (word) => chars(word).every((c) => LEXICON_ORDS.has(c.codePointAt(0)));

export function applyStress(ps, stress) {
  const restress = (ps) => {
    const ips = chars(ps).map((p, i) => [i, p]);
    for (const [i, p] of ips.slice()) {
      if (!STRESSES.includes(p)) continue;
      const j = ips.slice(i).find(([, v]) => VOWELS.has(v))[0];
      ips[i] = [j - 0.5, p];
    }
    return ips.sort((a, b) => a[0] - b[0]).map(([, p]) => p).join('');
  };
  if (stress == null || ps == null) return ps;
  if (stress < -1) return ps.replaceAll(PRIMARY_STRESS, '').replaceAll(SECONDARY_STRESS, '');
  if (stress === -1 || ((stress === 0 || stress === -0.5) && ps.includes(PRIMARY_STRESS))) return ps.replaceAll(SECONDARY_STRESS, '').replaceAll(PRIMARY_STRESS, SECONDARY_STRESS);
  if ((stress === 0 || stress === 0.5 || stress === 1) && !hasStress(ps)) return hasVowel(ps) ? restress(SECONDARY_STRESS + ps) : ps;
  if (stress >= 1 && !ps.includes(PRIMARY_STRESS) && ps.includes(SECONDARY_STRESS)) return ps.replaceAll(SECONDARY_STRESS, PRIMARY_STRESS);
  if (stress > 1 && !hasStress(ps)) return hasVowel(ps) ? restress(PRIMARY_STRESS + ps) : ps;
  return ps;
}

const parentTag = (tag) => {
  if (tag == null) return tag;
  if (tag.startsWith('VB')) return 'VERB';
  if (tag.startsWith('NN')) return 'NOUN';
  if (tag.startsWith('ADV') || tag.startsWith('RB')) return 'ADV';
  if (tag.startsWith('ADJ') || tag.startsWith('JJ')) return 'ADJ';
  return tag;
};

// The decimal value of a Unicode digit that NFKC leaves alone (Arabic-Indic, Devanagari...); other characters as they are.
function numericIfNeeded(c) {
  if (!/\p{Nd}/u.test(c)) return c;
  let cp = c.codePointAt(0);
  let zero = cp;
  while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1)) && cp - zero < 9) zero--;
  return String((cp - zero) % 10);
}

class Lexicon {
  // gold, silver: misaki's us_gold.json and us_silver.json (or gb_*), as parsed JSON.
  constructor({ gold, silver, british = false }) {
    this.british = british;
    this.capStresses = [0.5, 2];
    this.golds = Lexicon.growDictionary(gold);
    this.silvers = Lexicon.growDictionary(silver);
    const vocab = british ? GB_VOCAB : US_VOCAB;
    for (const vs of this.golds.values()) {
      for (const v of typeof vs === 'string' ? [vs] : Object.values(vs)) {
        if (v != null && !chars(v).every((c) => vocab.has(c))) throw new Error(`not in the vocabulary: ${v}`);
      }
      if (typeof vs !== 'string' && !('DEFAULT' in vs)) throw new Error(`no DEFAULT: ${JSON.stringify(vs)}`);
    }
  }

  static growDictionary(d) {
    const e = new Map();
    for (const [k, v] of Object.entries(d)) {
      if (chars(k).length < 2) continue;
      if (isLower(k)) {
        if (k !== capitalize(k)) e.set(capitalize(k), v);
      } else if (k === capitalize(k.toLowerCase())) e.set(k.toLowerCase(), v);
    }
    for (const [k, v] of Object.entries(d)) e.set(k, v);
    return e;
  }

  getNNP(word) {
    const ps = chars(word).filter(isAlpha).map((c) => this.golds.get(c.toUpperCase()));
    if (ps.some((p) => p == null)) return [null, null];
    const joined = applyStress(ps.join(''), 0);
    const at = joined.lastIndexOf(SECONDARY_STRESS);
    return [at < 0 ? joined : joined.slice(0, at) + PRIMARY_STRESS + joined.slice(at + 1), 3];
  }

  getSpecialCase(word, tag, stress, ctx) {
    if (tag === 'ADD' && Object.hasOwn(ADD_SYMBOLS, word)) return this.lookup(ADD_SYMBOLS[word], null, -0.5, ctx);
    if (Object.hasOwn(SYMBOLS, word)) return this.lookup(SYMBOLS[word], null, null, ctx);
    const stripped = word.replace(/^\.+|\.+$/g, '');
    if (stripped.includes('.') && isAlpha(word.replaceAll('.', '')) && Math.max(...word.split('.').map((p) => chars(p).length)) < 3) return this.getNNP(word);
    if (word === 'a' || word === 'A') return [tag === 'DT' ? 'ɐ' : 'ˈA', 4];
    if (['am', 'Am', 'AM'].includes(word)) {
      if (tag.startsWith('NN')) return this.getNNP(word);
      if (ctx.futureVowel == null || word !== 'am' || (stress && stress > 0)) return [this.golds.get('am'), 4];
      return ['ɐm', 4];
    }
    if (['an', 'An', 'AN'].includes(word)) {
      if (word === 'AN' && tag.startsWith('NN')) return this.getNNP(word);
      return ['ɐn', 4];
    }
    if (word === 'I' && tag === 'PRP') return [`${SECONDARY_STRESS}I`, 4];
    if (['by', 'By', 'BY'].includes(word) && parentTag(tag) === 'ADV') return ['bˈI', 4];
    if (word === 'to' || word === 'To' || (word === 'TO' && (tag === 'TO' || tag === 'IN'))) {
      return [ctx.futureVowel == null ? this.golds.get('to') : ctx.futureVowel ? 'tʊ' : 'tə', 4];
    }
    if (word === 'in' || word === 'In' || (word === 'IN' && tag !== 'NNP')) {
      return [(ctx.futureVowel == null || tag !== 'IN' ? PRIMARY_STRESS : '') + 'ɪn', 4];
    }
    if (word === 'the' || word === 'The' || (word === 'THE' && tag === 'DT')) return [ctx.futureVowel === true ? 'ði' : 'ðə', 4];
    if (tag === 'IN' && /^vs\.?$/i.test(word)) return this.lookup('versus', null, null, ctx);
    if (['used', 'Used', 'USED'].includes(word)) {
      const used = this.golds.get('used');
      return [(tag === 'VBD' || tag === 'JJ') && ctx.futureTo ? used.VBD : used.DEFAULT, 4];
    }
    return [null, null];
  }

  isKnown(word, tag) {
    if (this.golds.has(word) || Object.hasOwn(SYMBOLS, word) || this.silvers.has(word)) return true;
    if (!isAlpha(word) || !allLexiconOrds(word)) return false;
    if (chars(word).length === 1) return true;
    if (isUpper(word) && this.golds.has(word.toLowerCase())) return true;
    return isUpper(word.slice(1));
  }

  lookup(word, tag, stress, ctx) {
    let isNNP = null;
    if (isUpper(word) && !this.golds.has(word)) {
      word = word.toLowerCase();
      isNNP = tag === 'NNP';
    }
    let ps = this.golds.get(word) ?? null;
    let rating = 4;
    if (ps == null && !isNNP) {
      ps = this.silvers.get(word) ?? null;
      rating = 3;
    }
    if (ps != null && typeof ps === 'object') {
      if (ctx && ctx.futureVowel == null && 'None' in ps) tag = 'None';
      else if (!(tag != null && Object.hasOwn(ps, tag))) tag = parentTag(tag);
      ps = tag != null && Object.hasOwn(ps, tag) ? ps[tag] : ps.DEFAULT;
    }
    if (ps == null || (isNNP && !ps.includes(PRIMARY_STRESS))) {
      const [nnp, r] = this.getNNP(word);
      if (nnp != null) return [nnp, r];
    }
    return [applyStress(ps, stress), rating];
  }

  _s(stem) {
    // https://en.wiktionary.org/wiki/-s
    if (!stem) return null;
    const last = stem.at(-1);
    if ('ptkfθ'.includes(last)) return stem + 's';
    if ('szʃʒʧʤ'.includes(last)) return stem + (this.british ? 'ɪ' : 'ᵻ') + 'z';
    return stem + 'z';
  }

  stemS(word, tag, stress, ctx) {
    if (word.length < 3 || !word.endsWith('s')) return [null, null];
    let stem;
    if (!word.endsWith('ss') && this.isKnown(word.slice(0, -1), tag)) stem = word.slice(0, -1);
    else if ((word.endsWith("'s") || (word.length > 4 && word.endsWith('es') && !word.endsWith('ies'))) && this.isKnown(word.slice(0, -2), tag)) stem = word.slice(0, -2);
    else if (word.length > 4 && word.endsWith('ies') && this.isKnown(word.slice(0, -3) + 'y', tag)) stem = word.slice(0, -3) + 'y';
    else return [null, null];
    const [ps, rating] = this.lookup(stem, tag, stress, ctx);
    return [this._s(ps), rating];
  }

  _ed(stem) {
    // https://en.wiktionary.org/wiki/-ed
    if (!stem) return null;
    const last = stem.at(-1);
    if ('pkfθʃsʧ'.includes(last)) return stem + 't';
    if (last === 'd') return stem + (this.british ? 'ɪ' : 'ᵻ') + 'd';
    if (last !== 't') return stem + 'd';
    if (this.british || stem.length < 2) return stem + 'ɪd';
    if (US_TAUS.has(stem.at(-2))) return stem.slice(0, -1) + 'ɾᵻd';
    return stem + 'ᵻd';
  }

  stemEd(word, tag, stress, ctx) {
    if (word.length < 4 || !word.endsWith('d')) return [null, null];
    let stem;
    if (!word.endsWith('dd') && this.isKnown(word.slice(0, -1), tag)) stem = word.slice(0, -1);
    else if (word.length > 4 && word.endsWith('ed') && !word.endsWith('eed') && this.isKnown(word.slice(0, -2), tag)) stem = word.slice(0, -2);
    else return [null, null];
    const [ps, rating] = this.lookup(stem, tag, stress, ctx);
    return [this._ed(ps), rating];
  }

  _ing(stem) {
    // https://en.wiktionary.org/wiki/-ing
    if (!stem) return null;
    if (this.british) {
      if ('əː'.includes(stem.at(-1))) return null;
    } else if (stem.length > 1 && stem.at(-1) === 't' && US_TAUS.has(stem.at(-2))) return stem.slice(0, -1) + 'ɾɪŋ';
    return stem + 'ɪŋ';
  }

  stemIng(word, tag, stress, ctx) {
    if (word.length < 5 || !word.endsWith('ing')) return [null, null];
    let stem;
    if (word.length > 5 && this.isKnown(word.slice(0, -3), tag)) stem = word.slice(0, -3);
    else if (this.isKnown(word.slice(0, -3) + 'e', tag)) stem = word.slice(0, -3) + 'e';
    else if (word.length > 5 && /([bcdgklmnprstvxz])\1ing$|cking$/.test(word) && this.isKnown(word.slice(0, -4), tag)) stem = word.slice(0, -4);
    else return [null, null];
    const [ps, rating] = this.lookup(stem, tag, stress, ctx);
    return [this._ing(ps), rating];
  }

  getWord(word, tag, stress, ctx) {
    const special = this.getSpecialCase(word, tag, stress, ctx);
    if (special[0] != null) return special;
    const wl = word.toLowerCase();
    if (
      chars(word).length > 1 &&
      isAlpha(word.replaceAll("'", '')) &&
      !isLower(word) &&
      (tag !== 'NNP' || chars(word).length > 7) &&
      !this.golds.has(word) &&
      !this.silvers.has(word) &&
      (isUpper(word) || isLower(word.slice(1))) &&
      (this.golds.has(wl) || this.silvers.has(wl) || [this.stemS, this.stemEd, this.stemIng].some((fn) => fn.call(this, wl, tag, stress, ctx)[0]))
    ) {
      word = wl;
    }
    if (this.isKnown(word, tag)) return this.lookup(word, tag, stress, ctx);
    if (word.endsWith("s'") && this.isKnown(word.slice(0, -2) + "'s", tag)) return this.lookup(word.slice(0, -2) + "'s", tag, stress, ctx);
    if (word.endsWith("'") && this.isKnown(word.slice(0, -1), tag)) return this.lookup(word.slice(0, -1), tag, stress, ctx);
    const s = this.stemS(word, tag, stress, ctx);
    if (s[0] != null) return s;
    const ed = this.stemEd(word, tag, stress, ctx);
    if (ed[0] != null) return ed;
    const ing = this.stemIng(word, tag, stress == null ? 0.5 : stress, ctx);
    if (ing[0] != null) return ing;
    return [null, null];
  }

  static isCurrency(word) {
    if (!word.includes('.')) return true;
    if (word.split('.').length > 2) return false;
    return word.split('.')[1].length < 3;
  }

  getNumber(word, currency, isHead, numFlags) {
    const suffix = word.match(/[a-z']+$/)?.[0] ?? null;
    if (suffix) word = word.slice(0, -suffix.length);
    const result = [];
    if (word.startsWith('-')) {
      result.push(this.lookup('minus', null, null, null));
      word = word.slice(1);
    }
    const extendNum = (num, first = true, escape = false) => {
      const splits = (escape ? num : cardinal(num)).split(/[^a-z]+/);
      splits.forEach((w, i) => {
        if (w !== 'and' || numFlags.includes('&')) {
          if (first && i === 0 && splits.length > 1 && w === 'one' && numFlags.includes('a')) result.push(['ə', 4]);
          else result.push(this.lookup(w, null, w === 'point' ? -2 : null, null));
        } else if (w === 'and' && numFlags.includes('n') && result.length) {
          result[result.length - 1] = [result.at(-1)[0] + 'ən', result.at(-1)[1]];
        }
      });
    };
    if (isDigit(word) && ORDINALS.has(suffix)) extendNum(ordinal(word), true, true);
    else if (!result.length && word.length === 4 && !isCurrencySymbol(currency) && isDigit(word)) extendNum(year(word), true, true);
    else if (!isHead && !word.includes('.')) {
      const num = word.replaceAll(',', '');
      if (num[0] === '0' || num.length > 3) for (const n of num) extendNum(n, false);
      else if (num.length === 3 && !num.endsWith('00')) {
        extendNum(num[0]);
        if (num[1] === '0') {
          result.push(this.lookup('O', null, -2, null));
          extendNum(num[2], false);
        } else extendNum(num.slice(1), false);
      } else extendNum(num);
    } else if (word.split('.').length > 2 || !isHead) {
      let first = true;
      for (const num of word.replaceAll(',', '').split('.')) {
        if (!num) {
          // nothing to say
        } else if (num[0] === '0' || (num.length !== 2 && [...num.slice(1)].some((n) => n !== '0'))) for (const n of num) extendNum(n, false);
        else extendNum(num, first);
        first = false;
      }
    } else if (isCurrencySymbol(currency) && Lexicon.isCurrency(word)) {
      let pairs = word
        .replaceAll(',', '')
        .split('.')
        .slice(0, 2)
        .map((num, i) => [num ? Number.parseInt(num, 10) : 0, CURRENCIES[currency][i]]);
      if (pairs.length > 1) {
        if (pairs[1][0] === 0) pairs = pairs.slice(0, 1);
        else if (pairs[0][0] === 0) pairs = pairs.slice(1);
      }
      pairs.forEach(([num, unit], i) => {
        if (i > 0) result.push(this.lookup('and', null, null, null));
        extendNum(num, i === 0);
        result.push(Math.abs(num) !== 1 && unit !== 'pence' ? this.stemS(unit + 's', null, null, null) : this.lookup(unit, null, null, null));
      });
    } else {
      if (isDigit(word)) word = cardinal(word);
      else if (!word.includes('.')) {
        const n = word.replaceAll(',', '');
        word = ORDINALS.has(suffix) ? ordinal(n) : cardinal(n);
      } else {
        word = word.replaceAll(',', '');
        word = word[0] === '.' ? 'point ' + [...word.slice(1)].map((n) => cardinal(n)).join(' ') : decimal(word);
      }
      extendNum(word, true, true);
    }
    if (!result.length) return [null, null];
    const ps = result.map(([p]) => p).join(' ');
    const rating = Math.min(...result.map(([, r]) => r));
    if (suffix === 's' || suffix === "'s") return [this._s(ps), rating];
    if (suffix === 'ed' || suffix === "'d") return [this._ed(ps), rating];
    if (suffix === 'ing') return [this._ing(ps), rating];
    return [ps, rating];
  }

  appendCurrency(ps, currency) {
    if (!currency) return ps;
    const units = CURRENCIES[currency];
    const said = units ? this.stemS(units[0] + 's', null, null, null)[0] : null;
    return said ? `${ps} ${said}` : ps;
  }

  static isNumber(word, isHead) {
    if (![...word].some((c) => isDigit(c))) return false;
    for (const s of ['ing', "'d", 'ed', "'s", ...ORDINALS, 's']) {
      if (word.endsWith(s)) {
        word = word.slice(0, -s.length);
        break;
      }
    }
    return [...word].every((c, i) => isDigit(c) || c === ',' || c === '.' || (isHead && i === 0 && c === '-'));
  }

  call(tk, ctx) {
    let word = (tk._.alias == null ? tk.text : tk._.alias).replaceAll('‘', "'").replaceAll('’', "'");
    word = word.normalize('NFKC');
    word = chars(word).map(numericIfNeeded).join('');
    const stress = isLower(word) ? null : this.capStresses[isUpper(word) ? 1 : 0];
    const [ps, rating] = this.getWord(word, tk.tag, stress, ctx);
    if (ps != null) return [applyStress(this.appendCurrency(ps, tk._.currency), tk._.stress), rating];
    if (Lexicon.isNumber(word, tk._.is_head)) {
      const [ps, rating] = this.getNumber(word, tk._.currency, tk._.is_head, tk._.num_flags);
      return [applyStress(ps, tk._.stress), rating];
    }
    return [null, null];
  }
}

const underscore = (o = {}) => ({ is_head: undefined, alias: null, stress: null, currency: null, num_flags: undefined, prespace: undefined, rating: null, ...o });
const mtoken = (o) => ({ text: '', tag: null, whitespace: '', phonemes: null, ...o, _: underscore(o._) });

export function mergeTokens(tokens, unk = null) {
  const stress = new Set(tokens.map((tk) => tk._.stress).filter((s) => s != null));
  const currency = tokens.map((tk) => tk._.currency).filter((c) => c != null);
  const rating = tokens.map((tk) => tk._.rating);
  let phonemes = null;
  if (unk != null) {
    phonemes = '';
    for (const tk of tokens) {
      if (tk._.prespace && phonemes && !isSpace(phonemes.at(-1)) && tk.phonemes) phonemes += ' ';
      phonemes += tk.phonemes == null ? unk : tk.phonemes;
    }
  }
  const caseWeight = (tk) => chars(tk.text).reduce((n, c) => n + (c === c.toLowerCase() ? 1 : 2), 0);
  const tagged = tokens.reduce((best, tk) => (caseWeight(tk) > caseWeight(best) ? tk : best));
  return mtoken({
    text: tokens.slice(0, -1).map((tk) => tk.text + tk.whitespace).join('') + tokens.at(-1).text,
    tag: tagged.tag,
    whitespace: tokens.at(-1).whitespace,
    phonemes,
    _: {
      is_head: tokens[0]._.is_head,
      alias: null,
      stress: stress.size === 1 ? [...stress][0] : null,
      currency: currency.length ? currency.sort().at(-1) : null,
      num_flags: [...new Set(tokens.flatMap((tk) => chars(tk._.num_flags ?? '')))].sort().join(''),
      prespace: tokens[0]._.prespace,
      rating: rating.some((r) => r == null) ? null : Math.min(...rating),
    },
  });
}

// espeak-ng for words the lexicon doesn't know: misaki's EspeakFallback. phonemize(text, language) returns espeak's
// IPA lines, as the "phonemizer" package's does. Python's phonemizer differs in two ways, both undone here: it keeps
// the punctuation inside a word ("St." is "sənt.") and it asks espeak to tie the letters of one sound (a^ɪ), which
// misaki's table maps (a^ɪ is I). espeak ties these pairs every time, except t^ʃ (98%) and ə^l, the syllabic l
// ("bottle", not "alone"), guessed from what's around it (90% right on 20,000 of misaki's words).
const MARKS = /(?:[\s]*[;:,.!?¡¿—…"«»“”(){}[\]]+[\s]*)+/gu;
const E2M = Object.entries({
  'ʔˌn\u0329': 'ʔn', 'ʔn\u0329': 'ʔn',
  'a^ɪ': 'I', 'a^ʊ': 'W',
  'd^ʒ': 'ʤ',
  'e^ɪ': 'A', e: 'A',
  't^ʃ': 'ʧ',
  'ɔ^ɪ': 'Y',
  'ə^l': 'ᵊl',
  'ʲo': 'jo', 'ʲə': 'jə', 'ʲ': '',
  'ɚ': 'əɹ',
  r: 'ɹ',
  x: 'k', 'ç': 'k',
  'ɐ': 'ə',
  'ɬ': 'l',
  '\u0303': '',
}).sort((a, b) => b[0].length - a[0].length);
const ESPEAK_VOWELS = new Set('aeiouæɑɒɔəɛɜɪʊʌᵻɐː');

export function tie(ps, british = false) {
  const pairs = ['aɪ', 'aʊ', 'dʒ', 'eɪ', 'ɔɪ', 'oʊ', 'tʃ', ...(british ? ['əʊ', 'eə'] : [])];
  let out = '';
  const c = [...ps];
  for (let i = 0; i < c.length; i++) {
    out += c[i];
    const next = c[i + 1];
    if (next == null) continue;
    if (pairs.includes(c[i] + next)) out += '^';
    else if (c[i] === 'ə' && next === 'l') {
      const sound = (x) => (x != null && /[\p{L}ˈˌː]/u.test(x) ? x : null);
      const before = sound(c[i - 1]);
      const after = sound(c[i + 2]);
      const afterVowel = before != null && ESPEAK_VOWELS.has(before);
      const ending = after == null || !(ESPEAK_VOWELS.has(after) || after === 'ˈ' || after === 'ˌ');
      const suffix = (after === 'ɪ' && c[i + 3] === 'ŋ') || (after === 'i' && sound(c[i + 3]) == null);
      if (!afterVowel && (ending || suffix)) out += '^';
    }
  }
  return out;
}

export function espeakFallback(phonemize, { british = false, version = null } = {}) {
  const language = british ? 'en-gb' : 'en-us';
  // espeak before 1.52 (the "phonemizer" package's) stresses a lone word that has no stress of its own ("to" is tˈuː,
  // misaki's espeak says tuː): with a stressed word ahead of it, it doesn't, and that word comes off the output.
  const LEAD = 'cat ';
  const say = async (text) => {
    const ps = (await phonemize(LEAD + text, language)).join(' ').trim();
    return ps.startsWith('kˈæt ') ? ps.slice(5) : (await phonemize(text, language)).join(' ').trim();
  };
  return async (token) => {
    // phonemizer's Punctuation.preserve and restore: the words between the marks, the marks as they were.
    let ps = '';
    let at = 0;
    for (const m of token.text.matchAll(MARKS)) {
      if (m.index > at) ps += tie(await say(token.text.slice(at, m.index)), british);
      ps += m[0];
      at = m.index + m[0].length;
    }
    if (at < token.text.length) ps += tie(await say(token.text.slice(at)), british);
    ps = ps.trim();
    if (!ps) return [null, null];
    for (const [old, now] of E2M) ps = ps.replaceAll(old, now);
    ps = ps.replace(/(\S)\u0329/gu, 'ᵊ$1').replaceAll('\u0329', '');
    if (british) ps = ps.replaceAll('e^ə', 'ɛː').replaceAll('iə', 'ɪə').replaceAll('ə^ʊ', 'Q');
    else ps = ps.replaceAll('o^ʊ', 'O').replaceAll('ɜːɹ', 'ɜɹ').replaceAll('ɜː', 'ɜɹ').replaceAll('ɪə', 'iə').replaceAll('ː', '');
    ps = ps.replaceAll('o', 'ɔ'); // for espeak < 1.52
    if (version !== '2.0') ps = ps.replaceAll('ɾ', 'T').replaceAll('ʔ', 't');
    return [ps.replaceAll('^', ''), 2];
  };
}

export class G2P {
  // lexicon: { gold, silver } (misaki's data); tokenizer: a Tokenizer; tagger: a Tagger; fallback: async token =>
  // [phonemes, rating] for words the lexicon doesn't know (espeakFallback), or null to leave them unknown.
  constructor({ lexicon, tokenizer, tagger, british = false, version = null, fallback = null, unk = '❓' }) {
    this.version = version;
    this.british = british;
    this.tokenizer = tokenizer;
    this.tagger = tagger;
    this.lexicon = new Lexicon({ ...lexicon, british });
    this.fallback = fallback;
    this.unk = unk;
  }

  static preprocess(text) {
    let result = '';
    const tokens = [];
    const features = new Map();
    let lastEnd = 0;
    text = text.replace(/^[\s\x1c-\x1f\x85]+/u, '');
    const split = (s) => s.split(/[\s\x1c-\x1f\x85]+/u).filter(Boolean);
    for (const m of text.matchAll(LINK_REGEX)) {
      result += text.slice(lastEnd, m.index);
      tokens.push(...split(text.slice(lastEnd, m.index)));
      let f = m[2];
      if (isDigit(f.slice(f[0] === '-' || f[0] === '+' ? 1 : 0))) f = Number.parseInt(f, 10);
      else if (f === '0.5' || f === '+0.5') f = 0.5;
      else if (f === '-0.5') f = -0.5;
      else if (f.length > 1 && f[0] === '/' && f.at(-1) === '/') f = f[0] + f.slice(1).replace(/\/+$/, '');
      else if (f.length > 1 && f[0] === '#' && f.at(-1) === '#') f = f[0] + f.slice(1).replace(/#+$/, '');
      else f = null;
      if (f != null) features.set(tokens.length, f);
      result += m[1];
      tokens.push(m[1]);
      lastEnd = m.index + m[0].length;
    }
    if (lastEnd < text.length) {
      result += text.slice(lastEnd);
      tokens.push(...split(text.slice(lastEnd)));
    }
    return [result, tokens, features];
  }

  tokenize(text, tokens, features) {
    const words = this.tokenizer.tokenize(text);
    const tags = this.tagger.tag(words.map(([t]) => t));
    const mutable = words.map(([t, ws], i) => mtoken({ text: t, tag: tags[i], whitespace: ws, _: { is_head: true, num_flags: '', prespace: false } }));
    if (!features.size) return mutable;
    // spaCy's Alignment.from_strings(tokens, words).y2x, flattened, as misaki indexes it.
    const spans = (list) => {
      let at = 0;
      return list.map((t) => {
        const n = t.replace(/[\s\x1c-\x1f\x85]/gu, '').length;
        at += n;
        return [at - n, at];
      });
    };
    const xs = spans(tokens);
    const y2x = spans(mutable.map((tk) => tk.text)).flatMap(([s, e]) => xs.flatMap(([xs0, xe], k) => (xs0 < e && s < xe ? [k] : [])));
    for (const [k, v] of features) {
      const js = y2x.flatMap((x, p) => (x === k ? [p] : []));
      js.forEach((j, i) => {
        if (j >= mutable.length) return;
        if (typeof v !== 'string') mutable[j]._.stress = v;
        else if (v.startsWith('/')) {
          mutable[j]._.is_head = i === 0;
          mutable[j].phonemes = i === 0 ? v.replace(/^\/+/, '') : '';
          mutable[j]._.rating = 5;
        } else if (v.startsWith('#')) mutable[j]._.num_flags = v.replace(/^#+/, '');
      });
    }
    return mutable;
  }

  foldLeft(tokens) {
    const result = [];
    for (let tk of tokens) {
      if (result.length && !tk._.is_head) tk = mergeTokens([result.pop(), tk], this.unk);
      result.push(tk);
    }
    return result;
  }

  static retokenize(tokens) {
    const words = [];
    let currency = null;
    tokens.forEach((token, i) => {
      const tks =
        token._.alias == null && token.phonemes == null
          ? subtokenize(token.text).map((t) => ({ ...token, text: t, whitespace: '', _: underscore({ is_head: true, num_flags: token._.num_flags, stress: token._.stress, prespace: false }) }))
          : [token];
      tks.at(-1).whitespace = token.whitespace;
      tks.forEach((tk, j) => {
        if (tk._.alias != null || tk.phonemes != null) {
          // already said
        } else if (tk.tag === '$' && Object.hasOwn(CURRENCIES, tk.text)) {
          currency = tk.text;
          tk.phonemes = '';
          tk._.rating = 4;
        } else if (tk.tag === ':' && (tk.text === '-' || tk.text === '–')) {
          tk.phonemes = '—';
          tk._.rating = 3;
        } else if (PUNCT_TAGS.has(tk.tag) && !chars(tk.text).every((c) => /^[a-z]$/.test(c.toLowerCase()))) {
          tk.phonemes = PUNCT_TAG_PHONEMES[tk.tag] ?? chars(tk.text).filter((c) => PUNCTS.has(c)).join('');
          tk._.rating = 4;
        } else if (currency != null) {
          if (tk.tag !== 'CD') currency = null;
          else if (j + 1 === tks.length && (i + 1 === tokens.length || tokens[i + 1].tag !== 'CD')) tk._.currency = currency;
        } else if (j > 0 && j < tks.length - 1 && tk.text === '2' && isAlpha(tks[j - 1].text.at(-1) + tks[j + 1].text[0])) {
          tk._.alias = 'to';
        }
        if (tk._.alias != null || tk.phonemes != null) words.push(tk);
        else if (words.length && Array.isArray(words.at(-1)) && !words.at(-1).at(-1).whitespace) {
          tk._.is_head = false;
          words.at(-1).push(tk);
        } else words.push(tk.whitespace ? tk : [tk]);
      });
    });
    return words.map((w) => (Array.isArray(w) && w.length === 1 ? w[0] : w));
  }

  static tokenContext(ctx, ps, token) {
    let vowel = ctx.futureVowel;
    if (ps) {
      for (const c of ps) {
        if (VOWELS.has(c) || CONSONANTS.has(c) || NON_QUOTE_PUNCTS.has(c)) {
          vowel = NON_QUOTE_PUNCTS.has(c) ? null : VOWELS.has(c);
          break;
        }
      }
    }
    const futureTo = token.text === 'to' || token.text === 'To' || (token.text === 'TO' && (token.tag === 'TO' || token.tag === 'IN'));
    return { futureVowel: vowel, futureTo };
  }

  static resolveTokens(tokens) {
    const text = tokens.slice(0, -1).map((tk) => tk.text + tk.whitespace).join('') + tokens.at(-1).text;
    const classes = new Set(chars(text).filter((c) => !SUBTOKEN_JUNKS.has(c)).map((c) => (isAlpha(c) ? 0 : isDigit(c) ? 1 : 2)));
    const prespace = text.includes(' ') || text.includes('/') || classes.size > 1;
    tokens.forEach((tk, i) => {
      if (tk.phonemes == null) {
        if (i === tokens.length - 1 && NON_QUOTE_PUNCTS.has(tk.text)) {
          tk.phonemes = tk.text;
          tk._.rating = 3;
        } else if (chars(tk.text).every((c) => SUBTOKEN_JUNKS.has(c))) {
          tk.phonemes = '';
          tk._.rating = 3;
        }
      } else if (i > 0) tk._.prespace = prespace;
    });
    if (prespace) return;
    let indices = tokens.flatMap((tk, i) => (tk.phonemes ? [[tk.phonemes.includes(PRIMARY_STRESS), stressWeight(tk.phonemes), i]] : []));
    if (indices.length === 2 && chars(tokens[indices[0][2]].text).length === 1) {
      const i = indices[1][2];
      tokens[i].phonemes = applyStress(tokens[i].phonemes, -0.5);
      return;
    }
    if (indices.length < 2 || indices.reduce((n, [b]) => n + b, 0) <= Math.floor((indices.length + 1) / 2)) return;
    indices = indices.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).slice(0, Math.floor(indices.length / 2));
    for (const [, , i] of indices) tokens[i].phonemes = applyStress(tokens[i].phonemes, -0.5);
  }

  // Returns [phonemes, tokens], as misaki's G2P.__call__ does.
  async call(text, preprocess = true) {
    const pre = preprocess === true ? G2P.preprocess : preprocess;
    let tokens;
    let features;
    [text, tokens, features] = pre ? pre(text) : [text, [], new Map()];
    tokens = this.tokenize(text, tokens, features);
    tokens = this.foldLeft(tokens);
    tokens = G2P.retokenize(tokens);
    let ctx = { futureVowel: null, futureTo: false };
    for (let i = tokens.length - 1; i >= 0; i--) {
      const w = tokens[i];
      if (!Array.isArray(w)) {
        if (w.phonemes == null) [w.phonemes, w._.rating] = this.lexicon.call(w, ctx);
        if (w.phonemes == null && this.fallback) [w.phonemes, w._.rating] = await this.fallback(w);
        ctx = G2P.tokenContext(ctx, w.phonemes, w);
        continue;
      }
      let left = 0;
      let right = w.length;
      let shouldFallback = false;
      while (left < right) {
        const tk = w.slice(left, right).some((t) => t._.alias != null || t.phonemes != null) ? null : mergeTokens(w.slice(left, right));
        const [ps, rating] = tk == null ? [null, null] : this.lexicon.call(tk, ctx);
        if (ps != null) {
          w[left].phonemes = ps;
          w[left]._.rating = rating;
          for (const x of w.slice(left + 1, right)) x.phonemes = '';
          ctx = G2P.tokenContext(ctx, ps, tk);
          right = left;
          left = 0;
        } else if (left + 1 < right) left++;
        else {
          right--;
          const t = w[right];
          if (t.phonemes == null) {
            if (chars(t.text).every((c) => SUBTOKEN_JUNKS.has(c))) {
              t.phonemes = '';
              t._.rating = 3;
            } else if (this.fallback) {
              shouldFallback = true;
              break;
            }
          }
          left = 0;
        }
      }
      if (shouldFallback) {
        const tk = mergeTokens(w);
        [w[0].phonemes, w[0]._.rating] = await this.fallback(tk);
        for (const x of w.slice(1)) {
          x.phonemes = '';
          x._.rating = w[0]._.rating;
        }
      } else G2P.resolveTokens(w);
    }
    tokens = tokens.map((tk) => (Array.isArray(tk) ? mergeTokens(tk, this.unk) : tk));
    if (this.version !== '2.0') for (const tk of tokens) if (tk.phonemes) tk.phonemes = tk.phonemes.replaceAll('ɾ', 'T').replaceAll('ʔ', 't');
    const result = tokens.map((tk) => (tk.phonemes == null ? this.unk : tk.phonemes) + tk.whitespace).join('');
    return [result, tokens];
  }
}

// The phonemes Kokoro reads for these tokens (KPipeline.tokens_to_ps): each token's, a space where it had whitespace.
export const tokensToPhonemes = (tokens) => tokens.map((t) => (t.phonemes ?? '') + (t.whitespace ? ' ' : '')).join('').trim();
