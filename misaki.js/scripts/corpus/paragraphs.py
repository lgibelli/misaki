# Gutenberg books -> one paragraph per line, "<book id>\t<paragraph>" (header, footer and headings dropped).
import sys, re, glob, os
out = open(sys.argv[2], 'w')
for path in sorted(glob.glob(os.path.join(sys.argv[1], '*.txt'))):
    t = open(path, encoding='utf-8', errors='replace').read().replace('\r', '')
    s = re.search(r'\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG[^\n]*\n', t)
    e = re.search(r'\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG', t)
    t = t[s.end() if s else 0: e.start() if e else len(t)]
    for para in re.split(r'\n\s*\n', t):
        p = re.sub(r'\s+', ' ', para).strip()
        if len(p) < 40 or p.upper() == p or p.startswith('[Illustration'): continue
        p = p.replace('_', '')
        out.write(f'{os.path.basename(path)[:-4]}\t{p}\n')
