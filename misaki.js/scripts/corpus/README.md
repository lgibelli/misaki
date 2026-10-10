# The tagger's training text

The tagger (`data/tagger.json`) learns from public-domain text tagged by spaCy's `en_core_web_sm`, the model misaki
runs in Python, so the two agree. Nothing here is shipped; this is how to make the model again.

```sh
python -m venv .venv && .venv/bin/pip install spacy && .venv/bin/python -m spacy download en_core_web_sm
sh scripts/corpus/gutenberg.sh corpus/gutenberg                   # 48 books from Project Gutenberg
.venv/bin/python scripts/corpus/paragraphs.py corpus/gutenberg corpus/gutenberg.tsv
# Federal Reserve speeches (works of the US government, public domain): their URLs, one per line, from
# https://www.federalreserve.gov/newsevents/speech/<year>-speeches.htm
.venv/bin/python scripts/corpus/fetch-fed.py speech-urls.txt 400 corpus/fed.txt
awk -F'\t' '{print "fed\t"$0}' corpus/fed.txt > corpus/fed.tsv
.venv/bin/python scripts/corpus/spacy-tag.py corpus/gutenberg.tsv corpus/gutenberg.jsonl
.venv/bin/python scripts/corpus/spacy-tag.py corpus/fed.tsv corpus/fed.jsonl
node --max-old-space-size=12000 scripts/train-tagger.js --out data/tagger.json corpus/gutenberg.jsonl corpus/fed.jsonl
```

To measure it, hold some of the text out (`--hold 64317,1661,3825,8164,2814,805,fed:0.75`) and run
`scripts/eval-tagger.js` and `scripts/eval-heteronyms.js` on the same files.
