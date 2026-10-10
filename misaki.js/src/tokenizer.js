// English tokenizer: spaCy's algorithm (spacy/tokenizer.pyx) and rules (en_core_web_sm, exported by
// scripts/export-tokenizer.py), so the words misaki looks up are the ones it sees in Python: "don't" is "do" + "n't",
// "U.S." stays whole, "$4.20" is "$" + "4.20". A token is [text, whitespace]: the whitespace after it, "" or " ".

// Python's str.isspace() (JavaScript's \s lacks the information separators and NEL).
const isSpace = (c) => /\s/u.test(c) || /[\x1c-\x1f\x85]/.test(c);

export class Tokenizer {
  // data: { rules: { text: [token texts] }, prefix, suffix, infix, url_match: { source, flags } }
  constructor(data) {
    this.specials = new Map(Object.entries(data.rules));
    const re = (k, extra = '') => data[k] && new RegExp(data[k].source, data[k].flags + extra);
    this.prefix = re('prefix');
    this.suffix = re('suffix');
    this.infix = re('infix', 'g');
    this.urlMatch = re('url_match');
    this.tokenMatch = re('token_match');
    // Special cases that affixes would split ("Mr.", "’em", ":)") are put back together after the split: spaCy's
    // faster heuristics, which match only those, by the tokens they split into.
    this.patterns = new Map();
    for (const key of this.specials.keys()) {
      if (!(this.findPrefix(key) || this.findSuffix(key) || this.findInfix(key).length || key.includes(' '))) continue;
      const orths = this.tokenizeAffixes(key, false).map((t) => t[0]);
      if (!this.patterns.has(orths[0])) this.patterns.set(orths[0], []);
      this.patterns.get(orths[0]).push(orths);
    }
  }

  findPrefix(s) {
    const m = this.prefix?.exec(s);
    return m ? m[0].length : 0;
  }

  findSuffix(s) {
    const m = this.suffix?.exec(s);
    return m ? m[0].length : 0;
  }

  findInfix(s) {
    return this.infix ? [...s.matchAll(this.infix)] : [];
  }

  tokenize(text) {
    return this.applySpecialCases(this.tokenizeAffixes(text, true));
  }

  // Split on whitespace first: a single space after a token is its whitespace, any other run of whitespace is a token.
  tokenizeAffixes(text, withSpecials) {
    const tokens = [];
    if (!text) return tokens;
    let inWs = isSpace(text[0]);
    let start = 0;
    let i = 0;
    for (const c of text) {
      if (isSpace(c) !== inWs) {
        if (start < i) this.span(text.slice(start, i), tokens, withSpecials);
        if (c === ' ') {
          tokens[tokens.length - 1][1] = ' ';
          start = i + 1;
        } else start = i;
        inWs = !inWs;
      }
      i += c.length;
    }
    if (start < i) this.span(text.slice(start), tokens, withSpecials);
    return tokens;
  }

  span(s, tokens, withSpecials) {
    const special = withSpecials && this.specials.get(s);
    if (special) return void tokens.push(...special.map((t) => [t, '']));
    const prefixes = [];
    const suffixes = [];
    s = this.splitAffixes(s, prefixes, suffixes, withSpecials);
    for (const p of prefixes) tokens.push([p, '']);
    if (s) {
      const special = withSpecials && this.specials.get(s);
      if (special) tokens.push(...special.map((t) => [t, '']));
      else if (this.tokenMatch?.test(s) || this.urlMatch?.test(s)) tokens.push([s, '']);
      else {
        let start = 0;
        for (const m of this.findInfix(s)) {
          if (m.index === 0) continue;
          if (m.index !== start) tokens.push([s.slice(start, m.index), '']);
          if (m[0].length) tokens.push([m[0], '']);
          start = m.index + m[0].length;
        }
        if (start < s.length) tokens.push([s.slice(start), '']);
      }
    }
    for (let k = suffixes.length - 1; k >= 0; k--) tokens.push([suffixes[k], '']);
  }

  splitAffixes(s, prefixes, suffixes, withSpecials) {
    const special = (x) => withSpecials && this.specials.has(x);
    let last = -1;
    while (s && s.length !== last) {
      if (this.tokenMatch?.test(s) || special(s)) break;
      last = s.length;
      const pre = this.findPrefix(s);
      if (pre && special(s.slice(pre))) {
        prefixes.push(s.slice(0, pre));
        s = s.slice(pre);
        break;
      }
      const suf = this.findSuffix(s.slice(pre));
      if (suf && special(s.slice(0, -suf))) {
        suffixes.push(s.slice(-suf));
        s = s.slice(0, -suf);
        break;
      }
      if (pre && suf && pre + suf <= s.length) {
        prefixes.push(s.slice(0, pre));
        suffixes.push(s.slice(-suf));
        s = s.slice(pre, -suf);
      } else if (pre) {
        prefixes.push(s.slice(0, pre));
        s = s.slice(pre);
      } else if (suf) {
        suffixes.push(s.slice(-suf));
        s = s.slice(0, -suf);
      }
    }
    return s;
  }

  applySpecialCases(tokens) {
    const matches = [];
    tokens.forEach(([orth], start) => {
      for (const p of this.patterns.get(orth) ?? []) {
        if (start + p.length <= tokens.length && p.every((o, k) => tokens[start + k][0] === o)) matches.push([start, start + p.length]);
      }
    });
    if (!matches.length) return tokens;
    // The longest first, then the earliest; a match that touches a token already taken is dropped (and still takes
    // the rest of its tokens).
    matches.sort((a, b) => b[1] - b[0] - (a[1] - a[0]) || a[0] - b[0]);
    const seen = new Set();
    const kept = new Map();
    for (const [start, end] of matches) {
      if (!seen.has(start) && !seen.has(end - 1)) kept.set(start, end);
      for (let k = start; k < end; k++) seen.add(k);
    }
    const out = [];
    for (let i = 0; i < tokens.length; ) {
      const end = kept.get(i);
      const text = end && tokens.slice(i, end).map(([t, ws], k) => t + (i + k < end - 1 ? ws : '')).join('');
      const special = end && this.specials.get(text);
      if (!special) {
        out.push(tokens[i++]);
        continue;
      }
      out.push(...special.map((t, k) => [t, k === special.length - 1 ? tokens[end - 1][1] : '']));
      i = end;
    }
    return out;
  }
}
