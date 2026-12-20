import re, json, sys
src = sys.argv[1]
lines = open(src, encoding='utf-8').read().split('\n')
start = next(i for i,l in enumerate(lines) if l.startswith('### | [السيرة النبوية]'))
lines = lines[start:]

PAGE = re.compile(r'PageV(\d+)P(\d+)')
def clean(t):
    t = re.sub(r'\bms\d+\b', '', t)
    t = PAGE.sub('', t)
    t = re.sub(r'\s*\(\d{1,2}\)', '', t)      # footnote markers
    t = re.sub(r'\s+', ' ', t).strip()
    t = re.sub(r'\s+([،,.:؛!?])', r'\1', t)
    return t

# ---- pass 1: units (headers) + paragraphs with raw text
units = []   # each: dict(kind, level, title, paras:[raw])
cur = None
vol = 0      # 0 = sira/khulafa (no reliable pages), 1..23 for bios
part = 'sira'
tabaqa = ''
paras = []   # global list: [unit_index, raw]
def newunit(**kw):
    global cur
    kw['first'] = len(paras)
    units.append(kw); cur = len(units)-1
pending_vol_inc = False
for l in lines:
    if l.startswith('### '):
        h = l[4:]
        if h.startswith('|PARATEXT|'):
            newunit(kind='para', level=0, title='', vol=vol+1)
            part = 'bios'; vol += 1
            continue
        if h.startswith('$'):
            women = h.startswith('$$')
            m = re.match(r'\$+\s*(\*\s*)?(\d+)\s*-\s*(.*)', h)
            num = int(m.group(2)) if m else 0
            name = m.group(3) if m else h.lstrip('$ ')
            name = clean(name)
            name = re.sub(r'\s*\*+', '', name)
            name = re.sub(r'\s*\((?:[^()]*)\)\s*\.?$', '', name).strip(' .')
            part='bios'
            newunit(kind='bio', vol=vol+1, num=num, title=name, women=women, tabaqa=tabaqa)
            continue
        m = re.match(r'(\|+)\s*(.*)', h)
        lev = len(m.group(1)) if m else 2
        title = clean(m.group(2)) if m else clean(h)
        title = title.strip('[]- :').strip()
        if lev == 1:
            if 'الخلفاء' in title: part = 'khulafa'
        if part == 'bios' or (lev == 2 and ('الطبقة' in title)):
            if 'الطبقة' in title or 'طبقة' in title:
                tabaqa = title
        newunit(kind={'sira':'sira','khulafa':'khul','bios':'head'}[part], level=lev, title=title, vol=(vol+1 if part=='bios' else 0))
        continue
    if cur is None: continue
    if l.startswith('# '):
        paras.append([cur, l[2:]])
    elif l.startswith('~~') and paras:
        paras[-1][1] += ' ' + l[2:]
    elif PAGE.search(l) and paras:
        paras[-1][1] += ' ' + l

# page of each paragraph = first page marker at/after its start
pages = [None]*len(paras)
nxt = None
for i in range(len(paras)-1, -1, -1):
    ms = PAGE.findall(paras[i][1])
    if ms:
        v,p = ms[0]
        nxt = (int(v), int(p))
    pages[i] = nxt
# a paragraph that itself contains a marker begins on that marker's page
texts = [clean(r) for _,r in paras]
print('units', len(units), 'paras', len(paras), file=sys.stderr)
json.dump({'units':units, 'paras':[[u,t, (pages[i] or (0,0))] for i,(u,_) in enumerate(paras) for t in [texts[i]]]},
          open('parsed.json','w',encoding='utf-8'), ensure_ascii=False)
