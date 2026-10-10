# Federal Reserve speeches (US government works, public domain): the body paragraphs, one per line.
#   python scripts/corpus/fetch-fed.py urls.txt <how many> out.txt
import sys, time, urllib.request, re
from html.parser import HTMLParser
class P(HTMLParser):
    def __init__(self):
        super().__init__(); self.depth = 0; self.inp = False; self.buf = []; self.out = []; self.stop = False
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'div' and a.get('id') == 'article': self.depth = 1
        elif tag == 'div' and self.depth: self.depth += 1
        if self.depth and tag == 'p': self.inp = True; self.buf = []
    def handle_endtag(self, tag):
        if tag == 'div' and self.depth: self.depth -= 1
        if tag == 'p' and self.inp:
            self.inp = False; t = re.sub(r'\s+', ' ', ''.join(self.buf)).strip()
            if re.match(r'^(References|Notes)\b', t): self.stop = True
            if not self.stop and len(t) > 60 and not re.match(r'^\d+\.', t): self.out.append(t)
    def handle_data(self, d):
        if self.inp: self.buf.append(d)
urls = [u.strip() for u in open(sys.argv[1])][: int(sys.argv[2])]
with open(sys.argv[3], 'w') as f:
    for u in urls:
        try:
            req = urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'})
            p = P(); p.feed(urllib.request.urlopen(req, timeout=30).read().decode('utf-8', 'replace'))
            for t in p.out: f.write(re.sub(r'\s*\d+$', '', t) + '\n')
        except Exception as e: print('fail', u, e, file=sys.stderr)
        time.sleep(0.5)
