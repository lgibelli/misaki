// Converts spaCy's English tokenizer rules (exported by scripts/export-tokenizer.py) into data/tokenizer.json, with its
// Python regular expressions rewritten for JavaScript's Unicode mode.
//   node scripts/build-tokenizer.js spacy-tokenizer.json data/tokenizer.json
import { readFileSync, writeFileSync } from 'node:fs';

const SYNTAX = new Set('^$\\.*+?()[]{}|/');
// Python's Unicode classes: \w is a letter, a number or "_", \d a decimal digit.
const CLASS = { w: '\\p{L}\\p{N}_', d: '\\p{Nd}' };

export function toJS(pattern) {
  let flags = 'u';
  pattern = pattern.replace(/^\(\?([aiLmsux]+)\)/, (_, f) => {
    if (f.includes('i')) flags += 'i';
    return '';
  });
  let out = '';
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') {
      const n = pattern[i + 1];
      i++;
      if (n === 'w' || n === 'd') out += inClass ? CLASS[n] : `[${CLASS[n]}]`;
      else if (n === 'W' || n === 'D') {
        if (inClass) throw new Error(`\\${n} inside a class: ${pattern.slice(i - 10, i + 10)}`);
        out += `[^${CLASS[n.toLowerCase()]}]`;
      } else if (n === 'U') {
        out += `\\u{${pattern.slice(i + 1, i + 9).replace(/^0+/, '')}}`;
        i += 8;
      } else if (/[A-Za-z0-9]/.test(n)) out += '\\' + n;
      else if (SYNTAX.has(n) || (inClass && n === '-')) out += '\\' + n;
      else out += n;
      continue;
    }
    if (c === '[' && !inClass) {
      inClass = true;
      out += c;
      if (pattern[i + 1] === '^') out += pattern[++i];
      if (pattern[i + 1] === ']') { out += '\\]'; i++; }
      continue;
    }
    if (c === ']' && inClass) inClass = false;
    else if (inClass && c === '[') { out += '\\['; continue; }
    if (!inClass && c === '(' && pattern.startsWith('(?P<', i)) { out += '(?<'; i += 3; continue; }
    out += c;
  }
  new RegExp(out, flags);
  return { source: out, flags };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [from, to] = process.argv.slice(2);
  const spacy = JSON.parse(readFileSync(from, 'utf8'));
  const data = { rules: spacy.rules };
  for (const k of ['prefix', 'suffix', 'infix', 'url_match', 'token_match']) if (spacy[k]) data[k] = toJS(spacy[k]);
  writeFileSync(to, JSON.stringify(data));
  console.log(`${to}: ${Object.keys(data.rules).length} special cases, ${Object.keys(data).filter((k) => k !== 'rules').join(', ')}`);
}
