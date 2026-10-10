# spaCy en_core_web_sm tokenizer rules as JSON: python scripts/export-tokenizer.py spacy-tokenizer.json (then scripts/build-tokenizer.js).
import json, spacy
nlp = spacy.load('en_core_web_sm', enable=['tok2vec', 'tagger'])
t = nlp.tokenizer
from spacy.attrs import ORTH
rules = {k: [x.get(ORTH, x.get('ORTH')) for x in v] for k, v in t.rules.items()}
d = {
  'prefix': t.prefix_search.__self__.pattern,
  'suffix': t.suffix_search.__self__.pattern,
  'infix': t.infix_finditer.__self__.pattern,
  'token_match': t.token_match.__self__.pattern if t.token_match else None,
  'url_match': t.url_match.__self__.pattern if t.url_match else None,
  'rules': rules,
}
import sys
json.dump(d, open(sys.argv[1] if len(sys.argv) > 1 else 'spacy-tokenizer.json', 'w'), ensure_ascii=False)
print({k: (len(v) if v else v) for k, v in d.items()})
print('faster_heuristics', getattr(t, 'faster_heuristics', None))
multi = [k for k in rules if ' ' in k or len(k.split()) > 1]
print('rules with spaces:', len(multi), multi[:10])
