# spaCy en_core_web_sm tags, as misaki loads it (tok2vec + tagger): JSONL [[text, tag, whitespace], ...] per line.
import sys, json, spacy
nlp = spacy.load('en_core_web_sm', enable=['tok2vec', 'tagger'])
lines = [l.rstrip('\n').split('\t', 1) for l in open(sys.argv[1], encoding='utf-8')]
with open(sys.argv[2], 'w') as f:
    for (src, text), doc in zip(lines, nlp.pipe((t for _, t in lines), batch_size=256)):
        f.write(json.dumps({'src': src, 'tokens': [[t.text, t.tag_, t.whitespace_] for t in doc]}, ensure_ascii=False) + '\n')
