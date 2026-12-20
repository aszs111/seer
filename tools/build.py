import json, re, os, collections, statistics
from themes import *

d = json.load(open('parsed.json', encoding='utf-8'))
U, P = d['units'], d['paras']
OUT = 'app/data'; os.makedirs(OUT, exist_ok=True)

# unit ranges
for u in U:
    if u['kind']=='bio' and not u['title'] and u['first']<len(P):
        t=P[u['first']][1]
        t=re.sub(r'\s*\((?:ع|[دتقمسخ4،,\s]+|خ م|م، 4)\)','',t)
        t=t.replace('*','').replace('-صلى الله عليه وسلم-','صلى الله عليه وسلم')
        u['title']=re.sub(r'\s+',' ',t).strip(' .:')[:90]
for i,u in enumerate(U):
    u['last'] = (U[i+1]['first'] if i+1 < len(U) else len(P))
for u in U:
    if u['kind']=='head': u['grp']=u['title']
grp=''
for u in U:
    if u['kind']=='head': grp=u['title']
    if u['kind']=='bio': u['grp']=grp
    if u['kind'] in ('sira','khul'): grp=''

# ---------- number words -> int
UN = {'واحد':1,'واحدة':1,'إحدى':1,'احدى':1,'اثنتين':2,'اثنين':2,'ثنتين':2,'اثنتي':2,'اثني':2,'ثلاث':3,'ثلاثة':3,'أربع':4,'اربع':4,'أربعة':4,
      'خمس':5,'خمسة':5,'ست':6,'ستة':6,'سبع':7,'سبعة':7,'ثمان':8,'ثماني':8,'ثمانية':8,'تسع':9,'تسعة':9}
TENS = {'عشرين':20,'ثلاثين':30,'أربعين':40,'اربعين':40,'خمسين':50,'ستين':60,'سبعين':70,'ثمانين':80,'تسعين':90}
HUN = {'مائة':100,'مئة':100,'مائتين':200,'مئتين':200,'ثلاثمائة':300,'أربعمائة':400,'اربعمائة':400,'خمسمائة':500,'ستمائة':600,'سبعمائة':700,'ثمانمائة':800,
       'ثلاثمئة':300,'أربعمئة':400,'خمسمئة':500,'ستمئة':600,'سبعمئة':700}
def words2num(s):
    m = re.match(r'\s*(\d{1,3})\b', s)
    if m: return int(m.group(1))
    toks = re.findall(r'[\u0621-\u064A]+', s)[:8]
    total=0; unit=0; seen=False; i=0
    while i < len(toks):
        w = toks[i]; w2 = w[1:] if w.startswith('و') and len(w)>2 else w
        if w2 in UN:
            nxt = toks[i+1] if i+1<len(toks) else ''
            if nxt in ('عشرة','عشر'): unit = UN[w2]+10; i+=2; seen=True; continue
            if nxt in ('مائة','مئة'): total += UN[w2]*100; i+=2; seen=True; continue
            unit = UN[w2]; seen=True
        elif w2 in ('عشر','عشرة') and not seen: unit=10; seen=True
        elif w2 in TENS: total += TENS[w2]; seen=True
        elif w2 in HUN: total += HUN[w2]; seen=True
        elif w2 in ('سنة','عام'): pass
        else: break
        i+=1
    n = total+unit
    return n if seen and 0 < n < 800 else None

DEATH = re.compile(r'(?:توفي|مات|توفيت|ماتت|استشهد|قتل|وفاته|كانت وفاته|مولده)([^.]{0,60}?)\s(?:سنة|عام)\s+([^.،؛:\(\)]{2,60})')
def death_candidates(u):
    out=[]
    for i in range(u['first'], min(u['last'], u['first']+400)):
        t=P[i][1]
        for m in DEATH.finditer(t):
            if 'مولده' in m.group(0)[:6] or 'ولد' in m.group(1): continue
            n = words2num(m.group(2))
            if n: out.append(n)
    return out

bios=[u for u in U if u['kind']=='bio']
for u in bios: u['cands']=death_candidates(u)
# per-volume plausible range
vr={}
for v in range(1,24):
    xs=[u['cands'][0] for u in bios if u['vol']==v and u['cands']]
    xs.sort()
    if xs:
        lo=xs[int(len(xs)*.1)]; hi=xs[int(len(xs)*.9)]
        vr[v]=(lo-25, hi+25)
for u in bios:
    lo,hi = vr.get(u['vol'],(0,800))
    u['death'] = next((c for c in u['cands'] if lo<=c<=hi), None)
print('death found', sum(1 for u in bios if u['death']), '/', len(bios), vr)

# ---------- per-chunk text files: chunk 0 = sira+khulafa, 1..23 vols
def chunk_of(u): return 0 if u['kind'] in ('sira','khul') else u['vol']
unit_chunk = [chunk_of(u) if u['kind']!='para' else u['vol'] for u in U]
para_chunk = [unit_chunk[p[0]] for p in P]
chunks = collections.defaultdict(list)
para_local = {}
for i,p in enumerate(P):
    c = para_chunk[i]
    para_local[i] = (c, len(chunks[c]))
    pg = p[2]
    chunks[c].append([p[1], pg[1] if pg[0] else 0])
for c, arr in chunks.items():
    json.dump(arr, open(f'{OUT}/t{c:02d}.json','w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))

# ---------- index
def unit_entry(i,u):
    c = unit_chunk[i]
    f = para_local[u['first']][1] if u['first']<len(P) else 0
    l = f + (u['last']-u['first'])
    e = {'i':i,'k':u['kind'],'t':u['title'],'c':c,'f':f,'l':l}
    if u['kind']=='bio':
        e.update({'v':u['vol'],'n':u['num'],'g':u['grp']})
        if u['women']: e['w']=1
        if u['death']: e['d']=u['death']
        pg = P[u['first']][2] if u['first']<len(P) else [0,0]
        e['p']=pg[1]
    else:
        e['lv']=u.get('level',0)
    return e
index = [unit_entry(i,u) for i,u in enumerate(U) if u['kind']!='para']
uid_by_unit = {e['i']:n for n,e in enumerate(index)}

def ref(pi):
    u = P[pi][0]; c,loc = para_local[pi]
    return {'u':u,'c':c,'o':loc,'pg':P[pi][2][1] if P[pi][2][0] else 0}

# ---------- 1. qult
qult=[]
for i,p in enumerate(P):
    u=U[p[0]]
    if u['kind']=='para': continue
    prev = P[i-1][1] if i>0 and P[i-1][0]==p[0] else ''
    if is_qult(p[1], prev):
        r=ref(i); r['x']=p[1]; qult.append(r)
print('qult', len(qult))

# ---------- 2. bida (Dhahabi's comments only)
bida=[]
for r in qult:
    tags = bida_tags(r['x'])
    if tags:
        b=dict(r); b['tg']=tags; bida.append(b)
print('bida', len(bida), collections.Counter(t for b in bida for t in b['tg']))

# ---------- 3. zuhd
zuhd=[]; zbio=collections.Counter()
for i,p in enumerate(P):
    u=U[p[0]]
    if u['kind']!='bio': continue
    t=p[1]
    if len(t) < 50: continue
    s = zuhd_ok(t)
    if s:
        if len(ISNAD_HEAVY.findall(t))>=3 and len(t)<300: continue
        r=ref(i); r['x']=t; r['s']=s; zuhd.append(r); zbio[p[0]]+=1
# biographies described as zuhhad
ZDESC = re.compile(r'الزاهد|العابد|القدوة|الرباني|الولي|زاهدا|عابدا|الناسك|ناسكا|المتعبد|العارف')
zahid_bios=[]
for i,u in enumerate(U):
    if u['kind']!='bio': continue
    head=' '.join(P[j][1] for j in range(u['first'], min(u['last'],u['first']+3)))
    if ZDESC.search(u['title']) or ZDESC.search(head[:500]) or zbio[i]>=3:
        zahid_bios.append(i)
print('zuhd paras', len(zuhd), 'zahid bios', len(zahid_bios))

# ---------- 4. sira: structure + mentions in biographies
NOTEV = re.compile(r'بدر الدين|أبو بدر|بن بدر|ابن بدر')
ev=[]
for eid,title,pat in EVENTS:
    rx=re.compile(pat); hits=[]; people=collections.OrderedDict()
    for i,p in enumerate(P):
        u=U[p[0]]
        if u['kind'] not in ('bio','khul'): continue
        if u['kind']=='bio' and u['vol']>5: continue
        t=NOTEV.sub('', p[1])
        k=len(rx.findall(t))
        if not k: continue
        if u['kind']=='bio': people[p[0]]=1
        if len(t)<90: continue
        sc = k*2 + (2 if PROPHET.search(t) else 0) + min(len(t)//400,3)
        hits.append((sc,i))
    hits.sort(key=lambda x:(-x[0], x[1]))
    sc_of={i:s for s,i in hits[:200]}
    keep=sorted(sc_of)
    items=[]
    for i in keep:
        r=ref(i); r['x']=P[i][1]; r['s']=sc_of[i]; items.append(r)
    ev.append({'id':eid,'t':title,'n':len(hits),'items':items,'pp':list(people)[:400]})
    print(eid, len(hits), len(people))

# bida tier 2: texts & reports about innovators quoted by al-Dhahabi
bida2=[]
qset=set((r['c'],r['o']) for r in qult)
for i,p in enumerate(P):
    u=U[p[0]]
    if u['kind'] not in ('bio','khul'): continue
    t=p[1]
    if len(t)<70: continue
    r=ref(i)
    if (r['c'],r['o']) in qset: continue
    tags=bida_tags(t)
    if tags:
        r['x']=t; r['tg']=tags; bida2.append(r)
print('bida2', len(bida2))
# map sira events to sira sections (by keyword in section titles)
sira_units=[i for i,u in enumerate(U) if u['kind']=='sira']

json.dump({'index':index}, open(f'{OUT}/index.json','w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
json.dump(qult, open(f'{OUT}/qult.json','w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
json.dump({'q':bida,'o':bida2}, open(f'{OUT}/bida.json','w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
json.dump({'items':zuhd,'bios':zahid_bios}, open(f'{OUT}/zuhd.json','w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
json.dump(ev, open(f'{OUT}/sira_ev.json','w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))

# ---- categorise qult
CATS=[('bida',STRONG_BIDA),
 ('rijal',re.compile(r'ثقة|صدوق|حجة|ليّن|لين الحديث|متروك|كذاب|واه|وثقه|ضعفه|ليس بشيء|ليس بالقوي|الحافظ|حافظ|إمام|متقن|ثبت|مجهول|لا يعرف|تكلم فيه|غمزه|صاحب حديث')),
 ('hadith',re.compile(r'حديث|إسناد|إسناده|منكر|موضوع|غريب|صحيح|ضعيف|مرسل|أخرجه|رواه|متن|طريق|سماع|سمع من|لم يسمع|لم يلق|لقي')),
 ('tarikh',re.compile(r'توفي|مات|عاش|ولد|مولده|قتل|سنة|عمره|عمر')),
 ('fawaid',re.compile(r'الله|الدنيا|الآخرة|العلم|الخير|ينبغي|هكذا|فليكن|رحمه|السنة|الحق|العمل|الإنصاف'))]
for r in qult:
    r['ct']=next((k for k,rx in CATS if rx.search(r['x'])),'other')
print(collections.Counter(r['ct'] for r in qult))
json.dump(qult, open(f'{OUT}/qult.json','w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
