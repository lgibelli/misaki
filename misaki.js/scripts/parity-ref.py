# Reference output from Python misaki for the parity tests (scripts/parity.js), and the spaCy tokens and tags it used.
#   python scripts/parity-ref.py fake|espeak < texts.txt > reference.jsonl
# fake: words the lexicon doesn't know become <word>, in both implementations, to test the G2P's own logic;
# espeak: misaki's espeak-ng fallback, as Kokoro runs it.
# torch/transformers are only needed for misaki's BART fallback, which this doesn't use.
import sys, types, json, os
for name in ('torch', 'transformers'):
    sys.modules[name] = types.ModuleType(name)
sys.modules['transformers'].BartForConditionalGeneration = object
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))
from misaki import en, espeak

class Fake:
    def __call__(self, token):
        return f'<{token.text}>', 1

fallback = Fake() if sys.argv[1] == 'fake' else espeak.EspeakFallback(british=False)
g2p = en.G2P(trf=False, british=False, fallback=fallback, unk='')
for line in sys.stdin:
    text = line.rstrip('\n')
    if not text:
        continue
    pre, _, _ = en.G2P.preprocess(text)
    spacy = [[t.text, t.tag_, t.whitespace_] for t in g2p.nlp(pre)]
    ps, tokens = g2p(text)
    kokoro = ''.join(t.phonemes + (' ' if t.whitespace else '') for t in tokens).strip()
    print(json.dumps({'text': text, 'ps': ps, 'kokoro': kokoro, 'spacy': spacy}, ensure_ascii=False))
