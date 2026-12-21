"""تجهيز كتاب من نصوص OpenITI (mARkdown) لتطبيق «مقروءات».
الاستعمال: python3 build_book.py <ملف النص> <مجلد الإخراج> <معرّف الكتاب>
يُخرج: index.json (الأبواب والتراجم) و tNN.json (الفقرات مقسمة إلى أجزاء نحو ١ م.ب)
"""
import re, json, sys, os

PAGE = re.compile(r'PageV(\d+)P(\d+)')
PAGEHDR = re.compile(r'^\[?\s*ص\s*:\s*\d+\s*\]?$')

def clean(t):
    t = re.sub(r'\bms\d+\b', '', t)
    t = PAGE.sub('', t)
    t = re.sub(r'\s*\(\d{1,2}\)', '', t)          # أرقام الحواشي
    t = re.sub(r'(?<=[\u0600-\u06FF])\d{1,2}(?=[\s.:،]|$)', '', t)  # أرقام حواشٍ ملتصقة
    t = t.replace('%~%', ' ✽ ')                     # شطرا البيت
    t = re.sub(r'\s+', ' ', t).strip()
    t = re.sub(r'\s+([،,.:؛!؟?])', r'\1', t)
    return t

def title_from(text):
    m = re.match(r'^\s*-?\s*([^:]{1,14}):\s*', text)
    if m and all(len(w) <= 3 for w in re.findall(r'[\u0621-\u064A]+', m.group(1))):
        text = text[m.end():]                           # رموز أصحاب الكتب مثل «ع:» «د ت ق:»
    text = re.sub(r'\s*\[[^\]]*\]?', '', text)
    t = re.split(r'[:.]|\s—\s', text, maxsplit=1)[0]
    t = re.sub(r'^\s*[-–]?\s*\d+\s*[-–]\s*', '', t)
    return t.strip(' -–[]،')[:90]

def parse(path):
    raw = open(path, encoding='utf-8').read().split('\n')
    try:
        start = next(i for i, l in enumerate(raw) if l.startswith('#META#Header#End'))
    except StopIteration:
        start = 0
    units, paras = [], []
    cur = None
    def unit(**kw):
        nonlocal cur
        kw['first'] = len(paras); units.append(kw); cur = len(units) - 1
    unit(kind='h', level=1, title='المقدمة')
    for l in raw[start + 1:]:
        if l.startswith('### '):
            h = l[4:].strip()
            if h.startswith('|PARATEXT|') or h.startswith('|EDITOR|'):
                unit(kind='x', level=9, title=''); continue
            if h.startswith('$'):
                women = h.startswith('$$') or '$BIO_WOM' in h
                h2 = re.sub(r'^\$+(BIO_\w+\$)?\s*', '', h)
                m = re.match(r'\*?\s*(\d+)\s*-\s*(.*)', h2)
                num = int(m.group(1)) if m else 0
                name = clean(m.group(2) if m else h2).replace('*', '').strip(' .-')
                name = re.sub(r'\s*\((?:[^()]*)\)\s*\.?$', '', name).strip()
                unit(kind='b', level=5, title=name, num=num, women=women)
                continue
            if h.startswith('NB'):
                unit(kind='h', level=4, title=clean(h[2:]).strip(' -[]:'))
                continue
            m = re.match(r'(\|+)\s*(.*)', h)
            lev = len(m.group(1)) if m else 2
            title = clean(m.group(2) if m else h).strip(' -–:').strip('[]').strip()
            if not title or PAGEHDR.match(title):
                continue                              # عناوين هي أرقام صفحات
            unit(kind='h', level=min(lev, 4), title=title)
            continue
        if l.startswith('#META#') or cur is None:
            continue
        if l.startswith('# '):
            paras.append([cur, l[2:]])
        elif l.startswith('~~') and paras:
            paras[-1][1] += ' ' + l[2:]
        elif PAGE.search(l) and paras:
            paras[-1][1] += ' ' + l
    # صفحة كل فقرة
    pages = [None] * len(paras); nxt = (0, 0)
    for i in range(len(paras) - 1, -1, -1):
        ms = PAGE.findall(paras[i][1])
        if ms: nxt = (int(ms[0][0]), int(ms[0][1]))
        pages[i] = nxt
    texts = [clean(r) for _, r in paras]
    for i, u in enumerate(units):
        u['last'] = units[i + 1]['first'] if i + 1 < len(units) else len(paras)
        if u['kind'] == 'h' and u['level'] == 1:
            m = re.match(r'(.{3,80}?)\s+(?:ومنهم|فمنهم|ومنهن|فمنهن|وذكر|قال الشيخ|ومن)\b', u['title'])
            if m and re.search(r'ومنهم|فمنهم|ومنهن|فمنهن|وذكر', u['title']):
                u['kind'] = 'b'; u['level'] = 5; u['title'] = m.group(1).strip(' ،')
                u['women'] = 'ومنهن' in u['title'] or 'فمنهن' in u['title'] or ' بنت ' in m.group(1)
        if u['kind'] == 'b':
            u['title'] = re.sub(r'\s*\[[^\]]*\]?\s*$', '', u['title']).strip(' ،:')
            if len(u['title']) < 3 and u['first'] < len(texts):
                u['title'] = title_from(texts[u['first']])
    return units, texts, pages

def build(path, out, bid, chunk_bytes=1_100_000):
    units, texts, pages = parse(path)
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if re.match(r't\d+\.json$', f): os.remove(os.path.join(out, f))
    # تقسيم على حدود الأبواب
    chunks, cur, size, loc = [], [], 0, {}
    for ui, u in enumerate(units):
        n = u['last'] - u['first']
        if cur and size > chunk_bytes:
            chunks.append(cur); cur, size = [], 0
        for k in range(u['first'], u['last']):
            loc[k] = (len(chunks), len(cur))
            cur.append([texts[k], pages[k][1], pages[k][0]])
            size += len(texts[k].encode('utf-8')) + 12
    if cur: chunks.append(cur)
    for c, arr in enumerate(chunks):
        json.dump(arr, open(f'{out}/t{c:02d}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    index = []
    for ui, u in enumerate(units):
        if u['kind'] == 'x': continue
        if u['last'] == u['first'] and u['kind'] == 'h' and ui == 0: continue
        if u['first'] < len(texts) and u['last'] > u['first']:
            c, f = loc[u['first']]
            pv = pages[u['first']]
        else:
            # باب بلا فقرات: موضعه أول فقرة بعده
            k = u['first']
            if k >= len(texts): continue
            c, f = loc[k]; pv = pages[k]
        e = {'i': ui, 'k': u['kind'], 't': u['title'], 'c': c, 'f': f, 'l': f + (u['last'] - u['first']), 'lv': u['level']}
        if pv[0]: e['v'] = pv[0]; e['p'] = pv[1]
        if u['kind'] == 'b':
            if u['first'] < len(texts):
                md = re.search(r'\[الوفاة\s*:\s*(\d{1,3})', texts[u['first']])
                if md: e['d'] = int(md.group(1))
            if u.get('num'): e['n'] = u['num']
            if u.get('women'): e['w'] = 1
        index.append(e)
    json.dump({'index': index, 'chunks': len(chunks)}, open(f'{out}/index.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    nb = sum(1 for e in index if e['k'] == 'b'); nh = len(index) - nb
    print(bid, 'units', len(index), 'bios', nb, 'heads', nh, 'paras', len(texts), 'chunks', len(chunks))

if __name__ == '__main__':
    build(sys.argv[1], sys.argv[2], sys.argv[3])
