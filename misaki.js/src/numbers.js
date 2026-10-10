// English number words, as misaki reads them from Python's num2words: cardinals ("one hundred and twenty-three"),
// ordinals ("twenty-first"), years ("nineteen oh-five") and decimals ("three point one four"). Written from its
// documented behavior and checked against it (test/numbers.test.js), not copied.

const LOW = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const TENS = { 30: 'thirty', 40: 'forty', 50: 'fifty', 60: 'sixty', 70: 'seventy', 80: 'eighty', 90: 'ninety' };
const ORDS = { one: 'first', two: 'second', three: 'third', four: 'fourth', five: 'fifth', six: 'sixth', seven: 'seventh', eight: 'eighth', nine: 'ninth', ten: 'tenth', eleven: 'eleventh', twelve: 'twelfth' };

// Short scale: 10^6 million, 10^9 billion... up to 10^303 (centillion), as num2words names them.
const HIGH = (() => {
  const units = ['', 'un', 'duo', 'tre', 'quattuor', 'quin', 'sex', 'sept', 'octo', 'novem'];
  const tens = ['dec', 'vigint', 'trigint', 'quadragint', 'quinquagint', 'sexagint', 'septuagint', 'octogint', 'nonagint'];
  const words = ['cent', ...tens.flatMap((t) => units.map((u) => u + t)).reverse(), 'non', 'oct', 'sept', 'sext', 'quint', 'quadr', 'tr', 'b', 'm'];
  const top = 3 + 3 * words.length;
  return words.map((w, i) => [10n ** BigInt(top - 3 * i), w + 'illion']);
})();

// Every named number, largest first.
const CARDS = [...HIGH, [1000n, 'thousand'], [100n, 'hundred'], ...Object.entries(TENS).reverse().map(([n, w]) => [BigInt(n), w]), ...LOW.map((w, n) => [BigInt(n), w]).reverse()];
const MAXVAL = 1000n * CARDS[0][0];

function splitnum(value) {
  for (const [elem, word] of CARDS) {
    if (elem > value) continue;
    const [div, mod] = value === 0n ? [1n, 0n] : [value / elem, value % elem];
    const out = [div === 1n ? [LOW[1], 1n] : splitnum(div), [word, elem]];
    if (mod) out.push(splitnum(mod));
    return out;
  }
}

function merge([ltext, lnum], [rtext, rnum]) {
  if (lnum === 1n && rnum < 100n) return [rtext, rnum];
  if (100n > lnum && lnum > rnum) return [`${ltext}-${rtext}`, lnum + rnum];
  if (lnum >= 100n && 100n > rnum) return [`${ltext} and ${rtext}`, lnum + rnum];
  if (rnum > lnum) return [`${ltext} ${rtext}`, lnum * rnum];
  return [`${ltext}, ${rtext}`, lnum + rnum];
}

const isPair = (x) => typeof x[0] === 'string';

function clean(val) {
  let out = val;
  while (val.length !== 1) {
    out = [];
    const [left, right] = val;
    if (isPair(left) && isPair(right)) {
      out.push(merge(left, right));
      if (val.length > 2) out.push(val.slice(2));
    } else {
      for (const elem of val) out.push(isPair(elem) ? elem : elem.length === 1 ? elem[0] : clean(elem));
    }
    val = out;
  }
  return out[0];
}

export function cardinal(value) {
  value = BigInt(value);
  let out = '';
  if (value < 0n) {
    value = -value;
    out = 'minus ';
  }
  if (value >= MAXVAL) throw new RangeError(`${value} is too large to say`);
  return out + clean(splitnum(value))[0];
}

export function ordinal(value) {
  const outwords = cardinal(value).split(' ');
  const lastwords = outwords.at(-1).split('-');
  const last = lastwords.at(-1).toLowerCase();
  lastwords[lastwords.length - 1] = ORDS[last] ?? (last.endsWith('y') ? last.slice(0, -1) + 'ie' : last) + 'th';
  outwords[outwords.length - 1] = lastwords.join('-');
  return outwords.join(' ');
}

export function year(value) {
  value = BigInt(value);
  let suffix = '';
  if (value < 0n) {
    value = -value;
    suffix = ' BC';
  }
  const high = value / 100n;
  const low = value % 100n;
  if (high === 0n || (high % 10n === 0n && low < 10n) || high >= 100n) return cardinal(value) + suffix;
  const lowtext = low === 0n ? 'hundred' : low < 10n ? `oh-${cardinal(low)}` : cardinal(low);
  return `${cardinal(high)} ${lowtext}${suffix}`;
}

// num2words(float(text)): Python's float, its shortest repr for the decimals ("4.20" is 4.2, "four point two"); a
// whole number is a cardinal ("2.0" is "two"), and, as there, a negative number above -1 loses its sign.
export function decimal(text) {
  const value = Number(text);
  if (Number.isInteger(value)) return cardinal(value);
  const repr = pyRepr(value);
  const [, frac = ''] = repr.replace('-', '').split('.');
  const precision = repr.includes('e') ? exponentPrecision(repr) : frac.length;
  const pre = Math.trunc(value);
  let post = Math.abs(value - pre) * 10 ** precision;
  post = Math.abs(Math.round(post) - post) < 0.01 ? Math.round(post) : Math.floor(post);
  const digits = String(post).padStart(precision, '0');
  const out = [cardinal(pre)];
  if (precision) out.push('point');
  for (let i = 0; i < precision; i++) out.push(cardinal(Number(digits[i])));
  return out.join(' ');
}

// Python's repr of a float: the shortest round-trip digits, as JavaScript's, but "1.0" for whole numbers and
// scientific notation from 1e16 up and below 1e-4.
function pyRepr(x) {
  if (Number.isInteger(x) && Math.abs(x) < 1e16) return x.toFixed(1);
  const a = Math.abs(x);
  if (a >= 1e16 || (a > 0 && a < 1e-4)) return x.toExponential().replace(/e([+-])(\d)$/, 'e$10$2');
  return String(x);
}

function exponentPrecision(repr) {
  // abs(Decimal(str(value)).as_tuple().exponent), for "1.5e-05" 6.
  const [mant, exp] = repr.split('e');
  return Math.abs(Number(exp) - (mant.split('.')[1] ?? '').length);
}
