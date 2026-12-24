/* مقروءات — جرد وتكنيش
   مكتبة لقراءة كتب التراث: قراءة متواصلة، وموضوعات، ومقارنات، وإضافة مقروء جديد */
{
const APPV = '٢.١٣';
const $ = s => document.querySelector(s), M = $('#main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AN = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const norm = s => String(s).replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
const store = { get(k, d) { try { const v = localStorage.getItem('nubala.' + k); return v == null ? d : JSON.parse(v) } catch (e) { return d } }, set(k, v) { try { localStorage.setItem('nubala.' + k, JSON.stringify(v)) } catch (e) { } } };
function toast(t) { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', 1900) }
const VOLW = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون', 'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون', 'الخامس والعشرون'];
const volName = v => VOLW[v] || AN(v);
const COLORS = ['#0f3b33', '#6b2d1f', '#1f3f6b', '#5a4a12', '#3d2a5c', '#2c5a3a', '#6b1f4a', '#24505c'];

/* ---------- المكتبة */
let META = [];
const L = new Map();
let B = null;
const metaOf = id => META.find(m => m.id === id);
function myBooks() { return store.get('mybooks', []) }

async function fetchJSON(url, onp) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  if (!r.body || !onp) return r.json();
  const rd = r.body.getReader(); let got = 0; const parts = [];
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onp(got) }
  const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length }
  return JSON.parse(new TextDecoder().decode(all));
}
async function loadBook(id, onp) {
  if (L.has(id)) return L.get(id);
  const m = metaOf(id); if (!m) throw new Error('no book');
  let d;
  if (m.base.startsWith('idb:')) d = await idbGet(id + '/index');
  else d = await fetchJSON(m.base + 'index.json', onp);
  if (!d) throw new Error('missing');
  const bk = { m, id, IDX: [], BYU: new Map(), BIOS: [], HEADS: [], mem: new Map(), local: null, chunks: d.chunks || m.chunks || 0 };
  let grp = '';
  for (const e0 of d.index) {
    const e = Object.assign({}, e0);
    if (id === 'siyar') {
      if (e.k === 'bio') { e.k = 'b'; e.lv = 5 }
      else { e.s = e.k; e.lv = e.k === 'head' ? 2 : Math.min(e.lv || 2, 4); e.k = 'h' }
    }
    if (e.k === 'h' && e.lv <= 3) grp = e.t;
    if (e.k === 'b') { if (!e.g) e.g = grp; e.nt = norm(e.t); bk.BIOS.push(e) } else bk.HEADS.push(e);
    bk.IDX.push(e); bk.BYU.set(e.i, e);
  }
  bk.IDX.sort((a, b) => a.c - b.c || a.f - b.f);
  bk.IDX.forEach((e, k) => e.q = k);
  L.set(id, bk); return bk;
}
/* ---------- ما على الجهاز من كل كتاب: الكتب المرفقة في مخزن المتصفح، والمضافة في IndexedDB */
const BCACHE = 'maqruat-books';
const hasCaches = typeof caches !== 'undefined';
const isIDB = bk => bk.m.base.startsWith('idb:');
const cname = c => 't' + String(c).padStart(2, '0');
const chunkURL = (bk, c) => new URL(bk.m.base + cname(c) + '.json', location.href).href;
async function onDevice(bk) {
  const s = new Set();
  try {
    if (isIDB(bk)) { for (const k of await idbKeys(bk.id + '/t')) s.add(+k.split('/t')[1]) }
    else if (hasCaches) { const ch = await caches.open(BCACHE); const pre = new URL(bk.m.base, location.href).href; for (const r of await ch.keys()) { if (r.url.startsWith(pre)) { const m = r.url.slice(pre.length).match(/^t(\d+)\.json/); if (m) s.add(+m[1]) } } }
  } catch (e) { }
  for (const c of bk.mem.keys()) s.add(c);
  bk.local = s; return s;
}
const isLocal = (bk, c) => bk.mem.has(c) || (bk.local && bk.local.has(c)) || (isIDB(bk) && c < bk.chunks);
function chunkSize(bk, c) { const sz = bk.m.sz || []; return sz[c] || 300000 }
async function chunk(bk, c, net = true) {
  if (bk.mem.has(c)) return bk.mem.get(c);
  const p = (async () => {
    if (isIDB(bk)) { const x = await idbGet(bk.id + '/' + cname(c)); if (!x) throw new Error('notlocal'); return x }
    const url = chunkURL(bk, c);
    if (hasCaches) { try { const ch = await caches.open(BCACHE); const r = await ch.match(url); if (r) return r.json() } catch (e) { } }
    if (!net) throw new Error('notlocal');
    const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
    if (hasCaches) { try { const ch = await caches.open(BCACHE); await ch.put(url, r.clone()) } catch (e) { } }
    return r.json();
  })();
  bk.mem.set(c, p);
  try { const v = await p; if (bk.local) bk.local.add(c); if (bk.mem.size > 10) { const k = bk.mem.keys().next().value; if (k !== c) bk.mem.delete(k) } return v }
  catch (e) { bk.mem.delete(c); throw e }
}
async function removeBook(bk) {
  if (isIDB(bk)) {
    for (const k of await idbKeys(bk.id + '/t')) await idbDel(k);
    if (bk.m.url) {           // كتاب من الفهرس: يبقى في المكتبة ويُعاد تحميله عند الطلب
      await idbPut(bk.id + '/index', { index: [], chunks: 0 }); updMine(bk.id, { off: 0, done: false, chunks: 0, st: null, sz: [], total: bk.m.total || 0 });
    } else { await idbDelPrefix(bk.id + '/'); store.set('mybooks', myBooks().filter(x => x.id !== bk.id)) }
  } else if (hasCaches) { const ch = await caches.open(BCACHE); const pre = new URL(bk.m.base, location.href).href; for (const r of await ch.keys()) if (r.url.startsWith(pre)) await ch.delete(r) }
  bk.mem.clear(); bk.local = new Set(); L.delete(bk.id); if (B && B.id === bk.id) B = null; await loadMeta();
}
function updMine(id, patch) { const mb = myBooks(); const m = mb.find(x => x.id === id); if (m) Object.assign(m, patch); store.set('mybooks', mb); const mm = metaOf(id); if (mm) Object.assign(mm, patch) }
const MB = n => AN((n / 1048576).toFixed(n < 1048576 ? 2 : 1)) + ' م.ب';
function unitAt(bk, c, o) {
  if (!bk.umap) { bk.umap = new Map(); for (const e of bk.IDX) { if (!bk.umap.has(e.c)) bk.umap.set(e.c, []); bk.umap.get(e.c).push(e) } }
  const a = bk.umap.get(c) || []; let lo = 0, hi = a.length - 1, best = null;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (a[mid].f <= o) { best = a[mid]; lo = mid + 1 } else hi = mid - 1 }
  return best ? best.i : null;
}
function refTxt(bk, u, pg, vol) {
  const e = bk && bk.BYU.get(u); if (!e) return '';
  if (bk.id === 'siyar' && e.k === 'h' && (e.s === 'sira' || e.s === 'khul')) return e.s === 'sira' ? 'السيرة النبوية' : 'سير الخلفاء الراشدين';
  const v = vol || e.v; const p = pg || e.p;
  return (v ? 'ج' + AN(v) : '') + (p ? ' ص' + AN(p) : '');
}

/* ---------- تنسيق النص */
function hlRegex(hl) {
  if (!hl) return null;
  const ws = (Array.isArray(hl) ? hl : String(hl).trim().split(/\s+/)).map(x => x.trim()).filter(x => x.length > 1).sort((a, b) => b.length - a.length);
  if (!ws.length) return null;
  const pat = w => [...norm(w)].map(ch => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).map(ch => ch === 'ا' ? '[اأإآٱ]' : ch === 'ي' ? '[يى]' : ch === 'ه' ? '[هة]' : ch).join('[\\u064B-\\u0652\\u0640]*');
  try { return new RegExp('(' + ws.map(pat).join('|') + ')', 'g') } catch (e) { return null }
}
function inline(t, re) {
  let s = esc(t).replace(/\{([^{}]+)\}/g, '<span class="ay">﴿$1﴾</span>').replace(/«([^«»<>]{8,400})»/g, '<span class="qc">«$1»</span>');
  if (re) s = s.replace(re, '<mark>$1</mark>');
  return s;
}
function fmt(t, hl) { return inline(t, hlRegex(hl)) }
function paraHTML(t, re, attrs, cls, extra) {
  if (t.includes('✽')) {
    const hs = t.split('✽').map(x => x.trim()).filter(Boolean);
    if (hs.length >= 2 && hs.every(h => h.length < 120)) return `<div class="verse" ${attrs}>${hs.map(h => `<span>${inline(h, re)}</span>`).join('')}</div>`;
    t = t.replace(/✽/g, '…');
  }
  return `<p ${attrs}${cls ? ` class="${cls}"` : ''}>${inline(t, re)}${extra || ''}</p>`;
}

/* ---------- المفضلة والنسخ */
let FAV = store.get('fav', []).map(f => Object.assign({ b: 'siyar' }, f));
const isFav = (b, c, o) => FAV.some(f => f.b === b && f.c === c && f.o === o);
function togFav(it) { const i = FAV.findIndex(f => f.b === it.b && f.c === it.c && f.o === it.o); if (i >= 0) { FAV.splice(i, 1); toast('أزيل من المفضلة') } else { FAV.unshift({ b: it.b, c: it.c, o: it.o, u: it.u, pg: it.pg || 0, x: it.x.slice(0, 700), at: Date.now() }); toast('أضيف إلى المفضلة') } store.set('fav', FAV) }
async function copyT(t) { try { await navigator.clipboard.writeText(t); toast('نُسخ النص') } catch (e) { toast('تعذر النسخ') } }
function withRef(it) { const bk = L.get(it.b); const e = bk && bk.BYU.get(it.u); return it.x + '\n\n[' + (e ? e.t + ' — ' : '') + (bk ? bk.m.t + ' لـ' + bk.m.a + '، ' + refTxt(bk, it.u, it.pg, it.v) : '') + ']' }
async function shareT(t) { try { if (navigator.share) { await navigator.share({ text: t }); return } } catch (e) { } copyT(t) }

/* ---------- بطاقات النصوص المستخرجة */
function excerpt(x, hl) {
  if (x.length <= 700) return null;
  const n = norm(x), ws = (Array.isArray(hl) ? hl : [hl || '']).map(w => norm(w)).filter(w => w.length > 1);
  let p = -1; for (const w of ws) { const k = n.indexOf(w); if (k >= 0 && (p < 0 || k < p)) p = k }
  if (p < 0) p = 0; const a = Math.max(0, p - 250), b = Math.min(x.length, a + 650);
  return (a > 0 ? '… ' : '') + x.slice(a, b) + (b < x.length ? ' …' : '');
}
function card(it, i, hl, trim, showBook) {
  const bk = L.get(it.b), e = bk && bk.BYU.get(it.u); const ex = trim ? excerpt(it.x, hl) : null;
  return `<div class="card" data-i="${i}"><div class="src">${showBook && bk ? `<span class="tag">${esc(bk.m.s || bk.m.t)}</span>` : ''}<button data-open>${esc(e ? e.t : '')}</button><span>${esc(refTxt(bk, it.u, it.pg, it.v))}</span>${(it.tg || []).map(t => `<span class="tag">${esc(t)}</span>`).join(' ')}</div><div class="tx">${fmt(ex || it.x, hl)}</div>${ex ? `<button class="chip" data-full>عرض الفقرة كاملة</button>` : ''}<div class="acts"><button data-act="copy">نسخ</button><button data-act="share">مشاركة</button><button data-act="fav">${isFav(it.b, it.c, it.o) ? '★ في المفضلة' : '☆ مفضلة'}</button><button data-open>في موضعه ←</button></div></div>`;
}
function bindCards(root, items, hl) {
  root.onclick = ev => {
    const cd = ev.target.closest('.card'); if (!cd) return; const it = items[+cd.dataset.i]; if (!it) return;
    if (ev.target.closest('[data-full]')) { cd.querySelector('.tx').innerHTML = fmt(it.x, hl); ev.target.closest('[data-full]').remove(); return }
    if (ev.target.closest('[data-open]')) { go(`b-${it.b}-u-${it.u}-${it.o}`); return }
    const a = ev.target.closest('[data-act]'); if (!a) return;
    if (a.dataset.act === 'copy') copyT(withRef(it));
    if (a.dataset.act === 'share') shareT(withRef(it));
    if (a.dataset.act === 'fav') { togFav(it); a.textContent = isFav(it.b, it.c, it.o) ? '★ في المفضلة' : '☆ مفضلة' }
  };
}
function pagedCards(box, items, hl, opt = {}) {
  let n = 0; const step = opt.step || 40;
  box.innerHTML = '<div class="cl"></div><button class="more" hidden>المزيد</button>';
  const cl = box.querySelector('.cl'), mb = box.querySelector('.more');
  const add = () => { cl.insertAdjacentHTML('beforeend', items.slice(n, n + step).map((it, k) => card(it, n + k, hl, opt.trim, opt.showBook)).join('')); n += step; mb.hidden = n >= items.length };
  mb.onclick = add; bindCards(cl, items, hl); add();
  if (!items.length && opt.empty) cl.innerHTML = `<p class="lead">${opt.empty}</p>`;
}

/* ---------- عامل البحث */
let SW = null, SID = 0;
function worker() { if (SW) return SW; try { SW = new Worker('search-worker.js') } catch (e) { SW = null } return SW }
/* يبحث في كتاب واحد؛ النطاق: ما على الجهاز، أو الكتاب كله (فيحمّل الباقي ويحفظه) */
async function scan(bk, opts, cb) {
  const id = ++SID; const net = opts.scope === 'all';
  let chunks = [...Array(bk.chunks).keys()];
  if (!net && !isIDB(bk)) { const loc = await onDevice(bk); chunks = chunks.filter(c => loc.has(c)) }
  if (!chunks.length) { const d = { id, type: 'done', capped: false, empty: true }; cb(d); return d }
  return new Promise(resolve => {
    const w = worker();
    const handle = d => { if (d.id !== id) return; cb(d); if (d.type === 'done') resolve(d) };
    if (w) {
      w.onmessage = e => handle(e.data);
      const base = isIDB(bk) ? bk.m.base : new URL(bk.m.base, location.href).href;
      w.postMessage(Object.assign({ id, base, chunks, net, limit: opts.limit || 3000 }, opts.msg));
      return;
    }
    (async () => {
      const terms = (opts.msg.terms || []).map(norm).filter(x => x.length > 1), q = norm(opts.msg.q || ''), words = q.split(/\s+/).filter(Boolean);
      let total = 0;
      for (const c of chunks) {
        if (SID !== id) return; handle({ id, type: 'progress', c });
        let arr; try { arr = await chunk(bk, c, net) } catch (e) { if (e.message !== 'notlocal') handle({ id, type: 'fail', c }); continue }
        const hits = [];
        for (let o = 0; o < arr.length && total + hits.length < (opts.limit || 3000); o++) {
          const t = norm(arr[o][0]);
          if (opts.msg.mode === 'topic') { let s = 0; for (const w of terms) if (t.includes(w)) s++; if (s >= (opts.msg.min || 1)) hits.push([c, o, arr[o][0], arr[o][1], s]) }
          else if (opts.msg.mode === 'phrase' ? t.includes(q) : words.every(x => t.includes(x))) hits.push([c, o, arr[o][0], arr[o][1]]);
        }
        total += hits.length; if (hits.length) handle({ id, type: 'hits', hits });
        await new Promise(r => setTimeout(r, 0));
      }
      handle({ id, type: 'done', capped: total >= (opts.limit || 3000) });
    })();
  });
}
function scopeSel() { const s = store.get('scope', 'local'); return `<select id="scp" aria-label="النطاق"><option value="local" ${s === 'local' ? 'selected' : ''}>فيما على جهازي من الكتاب</option><option value="all" ${s === 'all' ? 'selected' : ''}>في الكتاب كله (يحمّل ما لم يُحمَّل)</option></select>` }
function curScope() { const el = $('#scp'); const s = el ? el.value : store.get('scope', 'local'); store.set('scope', s); return s }
const EMPTY_LOCAL = 'لم يُحمَّل من الكتاب شيء على جهازك بعد. اختر النطاق «في الكتاب كله»، أو اقرأ فصولًا منه أولًا.';

/* ---------- العنوان والتنقل */
function setTitle(t, sub) { $('#ttl').innerHTML = esc(t) + '<small>' + esc(sub || 'مقروءات — جرد وتكنيش') + '</small>' }
function go(h) { if (location.hash.slice(1) === h) route(); else location.hash = h }
const V = {};

/* ===== الأغلفة: غلاف مصمم ببيانات الطبعة، أو صورة يضعها المستخدم من جهازه ===== */
function coverHTML(m, i, big) {
  const c = COLORS[i % COLORS.length];
  return `<span class="cover${big ? ' big' : ''}" data-cv="${m.id}" style="--c:${c}"><i class="cv-t">${esc(m.s || m.t)}</i><i class="cv-a">${esc(m.a)}</i>${m.tah ? `<i class="cv-h">${esc(m.tah)}</i>` : ''}<i class="cv-p">${esc(m.pub || (m.user ? 'مقروء مضاف' : ''))}</i></span>`;
}
async function fillCovers() { for (const el of document.querySelectorAll('[data-cv]:not([data-done])')) { el.dataset.done = '1'; const img = await aiGet('cover/' + el.dataset.cv); if (img) { el.classList.add('img'); el.innerHTML = `<img src="${img}" alt="">` } } }
function pickCover(id, done) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => { const f = inp.files[0]; if (!f) return;
    try { const bm = await createImageBitmap(f); const h = 520, w = Math.round(bm.width * h / bm.height); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(bm, 0, 0, w, h);
      await aiPut('cover/' + id, cv.toDataURL('image/jpeg', 0.85)); toast('وُضع الغلاف'); done && done() } catch (e) { toast('تعذّرت قراءة الصورة') } };
  inp.click();
}

/* ===== المكتبة ===== */
V.home = () => {
  setTitle('مقروءات', 'جرد وتكنيش');
  const pos = store.get('pos', {});
  M.innerHTML = `<section class="hero"><div><h2>مقروءات</h2><p>جرد وتكنيش: اختر كتابًا تقرؤه قراءة متواصلة منسقة، واجمع منه الموضوعات، وقارن مسائله وتراجمه بكتب أخرى.</p></div>
  <svg class="seal" viewBox="0 0 120 120" aria-hidden="true"><g fill="none" stroke="#e5bd62" stroke-width="2"><path d="M22 30 Q60 18 60 30 Q60 18 98 30 V96 Q60 84 60 96 Q60 84 22 96Z"/><path d="M60 30 V96"/><path d="M32 44 H52 M32 54 H52 M32 64 H50 M68 44 H88 M68 54 H88 M68 64 H86" opacity=".6"/></g></svg></section>
  <div class="lib">
   <button class="book addbook" data-go="add"><span class="spine">+</span><div><b>مقروء جديد</b><span>أضف كتابًا من فهرس مفتوح فيه آلاف الكتب، أو من ملف عندك</span></div></button>
   ${META.map((m, i) => `<button class="book" data-go="b-${m.id}">${coverHTML(m, i)}<div><b>${esc(m.t)}</b><span>${esc(m.a)}${m.d ? ' (ت ' + AN(m.d) + 'هـ)' : ''}</span>${m.ed ? `<span>${esc(m.ed)}</span>` : ''}${pos[m.id] ? '<em>تابع القراءة ←</em>' : ''}${m.user ? '<em>من مقروءاتك المضافة</em>' : ''}</div></button>`).join('')}
  </div>
  <div class="grid" style="margin-top:14px">
   <button class="tile" data-go="compare"><b>المقارنات</b><span>قارن ترجمة أو موضوعًا أو مسألة بين كتب مكتبتك</span></button>
   <button class="tile" data-go="fav"><b>المفضلة</b><span>النصوص التي حفظتها من كل الكتب</span></button>
   <button class="tile" data-go="storage"><b>التخزين</b><span>ما حُمّل من كل كتاب ومساحته، وإزالة ما فرغت منه</span></button>
   <button class="tile" data-go="usage"><b>رصيد Claude</b><span>الرصيد التقديري المتبقي، واستهلاك كل عمل</span></button>
   <button class="tile" data-go="settings"><b>الإعدادات</b><span>مفتاح Gemini للتشكيل والتلخيص والمقارنة بكتب خارج التطبيق</span></button>
   <button class="tile" data-go="about"><b>عن التطبيق</b><span>المصادر والطبعات والتحديث والتواصل</span></button>
  </div>${installBox()}`;
  M.onclick = e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go) };
  bindInstall(); fillCovers();
};

/* ===== صفحة الكتاب ===== */
async function openBook(id) {
  if (B && B.id === id) return B;
  M.innerHTML = '<div id="load">يجري فتح الكتاب…<div class="bar"><i id="lb"></i></div><span id="lt"></span></div>';
  try { B = await loadBook(id, n => { const lb = $('#lb'); if (lb) { lb.style.width = Math.min(100, n / 30000) + '%'; $('#lt').textContent = AN((n / 1048576).toFixed(1)) + ' م.ب' } }) }
  catch (e) { M.innerHTML = '<p class="lead">تعذّر فتح الكتاب. تحقق من الاتصال ثم أعد المحاولة.</p>'; throw e }
  return B;
}
const SIYAR_TILES = [['sira', 'السيرة النبوية', 'كاملة على ترتيب الذهبي'], ['events', 'أحداث السيرة في التراجم', '٣٢ حدثًا وما رُوي عنها في التراجم'], ['zuhd', 'الزهاد والعباد', 'أخبار السلف في الزهد والعبادة'], ['bida', 'الرد على المبتدعة', 'كلام الذهبي في الفرق والبدع'], ['qult', '«قلتُ»: تعليقات الذهبي', 'مبوبة: الأحاديث، الرجال، التواريخ، الفوائد'], ['khul', 'سير الخلفاء الراشدين', 'الخلافة الراشدة وحوادثها'], ['women', 'تراجم النساء', 'أمهات المؤمنين والصحابيات والعالمات']];
V.book = bk => {
  const m = bk.m, pos = store.get('pos', {})[bk.id];
  setTitle(m.s || m.t);
  if (!bk.IDX.length) {
    M.innerHTML = `<section class="hero"><div><h2>${esc(m.t)}</h2><p>${esc(m.a)}${m.d ? ' (ت ' + AN(m.d) + 'هـ)' : ''}</p></div></section>
    <div class="inst"><b>الكتاب في مكتبتك، ولم يُحمَّل منه شيء على جهازك</b><p>يُحمَّل أوله الآن، ثم تزيد فصلًا فصلًا وأنت تقرأ.</p><button id="ld1">⤓ حمّل أول الكتاب</button></div>
    ${m.user ? `<button class="chip" id="delBook">حذف هذا الكتاب من مقروءاتي نهائيًّا</button>` : ''}`;
    $('#ld1').onclick = async () => { $('#ld1').textContent = 'يجري التحميل…'; const nb = await loadMore(bk); if (nb) go('b-' + bk.id + '-u-' + nb.IDX[0].i); else $('#ld1').textContent = '⤓ حمّل أول الكتاب' };
    bindDel(bk); return;
  }
  const nb = bk.BIOS.length, nh = bk.HEADS.length;
  M.innerHTML = `<section class="hero"><div><h2>${esc(m.t)}</h2><p>${esc(m.a)}${m.d ? ' (ت ' + AN(m.d) + 'هـ)' : ''}${m.ed ? ' — ' + esc(m.ed) : ''}</p>
   <div class="stats">${nb ? `<span><b>${AN(nb)}</b> ترجمة</span>` : ''}<span><b>${AN(nh)}</b> بابًا وفصلًا</span></div></div><div class="cvwrap">${coverHTML(m, META.indexOf(m), true)}<button class="cvbtn" id="cvSet">صورة غلاف من جهازك</button><button class="cvbtn" id="cvDel" hidden>أزل الصورة</button></div></section>
  <div class="grid">
   <button class="tile main" data-go="${pos ? `b-${bk.id}-u-${pos.u}-${pos.o}` : `b-${bk.id}-u-${bk.IDX[0].i}`}"><b>${pos ? 'تابع القراءة' : 'القراءة المتواصلة'}</b><span>${pos ? 'من حيث توقفت: ' + esc((bk.BYU.get(pos.u) || {}).t || '') : 'النص منسقًا ملوّن العناوين، يُقرأ متصلًا من أوله'}</span></button>
   <button class="tile main" data-go="b-${bk.id}-toc"><b>الفهرس</b><span>الأبواب والفصول${nb && nb <= 1500 ? ' والتراجم' : ''}، وتبدأ القراءة من أي موضع</span></button>
   ${nb ? `<button class="tile main" data-go="b-${bk.id}-bios"><b>فهرس التراجم</b><span>بحث بالاسم، وتصفح بالأجزاء والطبقات</span></button>` : ''}
   ${bk.BIOS.filter(e => e.d).length > 100 ? `<button class="tile main" data-go="b-${bk.id}-wafayat"><b>الوفيات على السنين</b><span>الأعلام مرتبون بسنة الوفاة قرنًا قرنًا</span></button>` : ''}
   <button class="tile main" data-go="b-${bk.id}-topics"><b>الموضوعات</b><span>اختر موضوعًا أو اقترح موضوعًا فيُجمع لك من الكتاب</span></button>
   <button class="tile main" data-go="b-${bk.id}-search"><b>البحث في الكتاب</b><span>بكلمة أو عبارة، في الكتاب كله</span></button>
   <button class="tile main" data-go="compare"><b>المقارنات</b><span>قارن موضوعًا أو ترجمة من هذا الكتاب بكتب أخرى</span></button>
   ${bk.id === 'siyar' ? SIYAR_TILES.map(([h, t, s]) => `<button class="tile" data-go="b-siyar-${h}"><b>${t}</b><span>${s}</span></button>`).join('') : ''}
  </div>
  <div id="stor" class="inst"></div>
  <p class="note">النص: ${esc(m.ed || '')}${m.src ? '، عن ' + esc(m.src) : ''}. وحُذفت الحواشي.</p>
  ${m.user ? `<button class="chip" id="delBook">حذف هذا الكتاب من مقروءاتي نهائيًّا</button>` : ''}`;
  storagePanel(bk);
  M.onclick = e => { const b = e.target.closest('[data-go]'); if (b) { if (b.dataset.go === 'compare') CMP.from = bk.id; go(b.dataset.go) } };
  bindDel(bk); fillCovers();
  $('#cvSet').onclick = () => pickCover(bk.id, () => V.book(bk));
  aiGet('cover/' + bk.id).then(x => { const d = $('#cvDel'); if (x && d) { d.hidden = false; d.onclick = async () => { await aiPut('cover/' + bk.id, null); V.book(bk) } } });
};
function bindDel(bk) {
  const db = $('#delBook'); if (db) db.onclick = async () => {
    if (db.dataset.sure !== '1') { db.dataset.sure = '1'; db.textContent = 'اضغط مرة أخرى لتأكيد الحذف'; return }
    await idbDelPrefix(bk.id + '/'); store.set('mybooks', myBooks().filter(x => x.id !== bk.id)); L.delete(bk.id); B = null; await loadMeta(); toast('حُذف الكتاب'); go('home');
  };
}

/* ===== التخزين ===== */
let DL = null;   // تحميل جارٍ
async function storagePanel(bk) {
  const el = $('#stor'); if (!el) return;
  const loc = await onDevice(bk); if (!$('#stor')) return;
  const sz = bk.m.sz || []; const n = bk.m.prog ? bk.chunks : bk.chunks;
  const have = [...loc].filter(c => c < n);
  const hb = have.reduce((x, c) => x + (sz[c] || 0), 0), tb = sz.reduce((x, y) => x + y, 0);
  const full = bk.m.prog ? bk.m.done && have.length >= n : have.length >= n && n > 0;
  const total = bk.m.prog && !bk.m.done ? (bk.m.total || 0) : tb;
  el.innerHTML = `<b>${full ? 'الكتاب كله على جهازك' : have.length ? 'على جهازك جزء من الكتاب' : 'لم يُحمَّل من الكتاب شيء بعد'}</b>
   <p>${bk.m.prog ? `المحمّل: ${MB(hb)}${total ? ' من نحو ' + MB(total) : ''}` : `المحمّل: ${AN(have.length)} من ${AN(n)} فصلًا — ${MB(hb)} من ${MB(tb)}`}. يُحمَّل الكتاب فصلًا فصلًا وأنت تقرأ، فلا يُشغل جهازك إلا ما تفتحه.</p>
   <div class="pbar"><i style="width:${total ? Math.min(100, hb / total * 100) : 0}%"></i></div>
   ${full ? `<p>اكتمل تحميل الكتاب. إن فرغت منه فأزله من جهازك لتوفير المساحة، ويبقى في مكتبتك تعيد تحميله متى شئت.</p>` : ''}
   <div class="row" style="margin-top:6px">${full ? '' : `<button id="dlAll">⤓ حمّل الكتاب كله للقراءة بلا اتصال</button>`}${have.length ? ` <button class="chip" id="rmBook">أزل الكتاب من جهازي (${MB(hb)})</button>` : ''}</div>`;
  const d = $('#dlAll'); if (d) d.onclick = () => downloadAll(bk);
  const r = $('#rmBook'); if (r) r.onclick = async () => { if (r.dataset.sure !== '1') { r.dataset.sure = '1'; r.textContent = 'اضغط مرة أخرى لتأكيد الإزالة'; return } await removeBook(bk); toast('أُزيل الكتاب من جهازك'); go('b-' + bk.id) };
}
async function downloadAll(bk) {
  if (DL) { toast('يجري تحميل آخر'); return } DL = { stop: false };
  const btn = $('#dlAll'); if (btn) { btn.textContent = 'إيقاف التحميل'; btn.onclick = () => { DL.stop = true } }
  const bar = () => document.querySelector('#stor .pbar i'), p = document.querySelector('#stor p');
  try {
    if (bk.m.prog) { while (!DL.stop && !metaOf(bk.id).done) { const b2 = await loadMore(bk, true); if (!b2) break; bk = b2; if (p) p.textContent = `يجري التحميل… ${MB((bk.m.sz || []).reduce((x, y) => x + y, 0))}` } }
    else {
      const loc = await onDevice(bk); const need = [...Array(bk.chunks).keys()].filter(c => !loc.has(c)); let k = 0;
      for (const c of need) { if (DL.stop) break; try { await chunk(bk, c) } catch (e) { toast('تعذّر تحميل بعض الفصول'); break } k++; const i = bar(); if (i) i.style.width = ((loc.size + k) / bk.chunks * 100) + '%'; if (p) p.textContent = `يجري التحميل… ${AN(loc.size + k)} من ${AN(bk.chunks)} فصلًا` }
    }
  } finally { DL = null }
  if (location.hash === '#b-' + bk.id) storagePanel(bk);
}
V.storage = async () => {
  setTitle('التخزين');
  M.innerHTML = `<h2 class="sec">التخزين في جهازك</h2><p class="lead">ما حُمّل من كل كتاب. أزل ما فرغت منه لتوفير مساحة الجوال، ويبقى الكتاب في مكتبتك تعيد تحميله متى شئت.</p><div id="est"></div><ul class="list" id="sl"><li class="lead">يحسب…</li></ul>`;
  try { const e = await navigator.storage.estimate(); $('#est').innerHTML = `<p class="note">يستعمل التطبيق نحو ${MB(e.usage || 0)} من مساحة جهازك.</p>` } catch (e) { }
  let h = '';
  for (const m of META) {
    if (m.kind === 'pdf') { const sz = m.size || 0; h += `<li><div style="padding:10px 4px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="nm" style="flex:1;font-size:max(20px,calc(var(--fs) * .88))">${esc(m.t)}<br><small style="color:var(--mut)">PDF — ${MB(sz)}</small></span><button class="chip" data-rmp="${m.id}">احذف</button></div></li>`; continue }
    let bk; try { bk = await loadBook(m.id) } catch (e) { continue }
    const loc = await onDevice(bk); const sz = m.sz || []; const hb = [...loc].reduce((x, c) => x + (sz[c] || 0), 0);
    h += `<li><div style="padding:10px 4px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="nm" style="flex:1;font-size:max(20px,calc(var(--fs) * .88))">${esc(m.s || m.t)}<br><small style="color:var(--mut)">${loc.size ? (m.prog ? MB(hb) : `${AN(loc.size)} من ${AN(bk.chunks)} فصلًا — ${MB(hb)}`) : 'لا شيء على الجهاز'}</small></span>${loc.size ? `<button class="chip" data-rm="${m.id}">أزل</button>` : ''}</div></li>`;
  }
  if (!$('#sl')) return; $('#sl').innerHTML = h;
  $('#sl').onclick = async e => { const bp = e.target.closest('[data-rmp]'); if (bp) { if (bp.dataset.sure !== '1') { bp.dataset.sure = '1'; bp.textContent = 'اضغط للتأكيد'; return } await removePdf(bp.dataset.rmp); V.storage(); return } const b = e.target.closest('[data-rm]'); if (!b) return; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'اضغط للتأكيد'; return } const bk = await loadBook(b.dataset.rm); await removeBook(bk); toast('أُزيل'); V.storage() };
};

/* ===== الفهرس ===== */
V.toc = bk => {
  setTitle('الفهرس', bk.m.s || bk.m.t);
  const withBios = bk.BIOS.length <= 1500;
  const list = bk.IDX.filter(e => e.k === 'h' || withBios);
  M.innerHTML = `<h2 class="sec">الفهرس</h2><p class="lead">اختر موضعًا تبدأ القراءة منه، ثم يتصل النص بما بعده.${withBios ? '' : ' والتراجم في «فهرس التراجم».'}</p>
  <div class="row"><input type="search" id="flt" placeholder="تصفية العناوين…"></div><div class="tree" id="tr"></div><button class="more" id="tm" hidden>المزيد</button>`;
  let items = list, n = 0;
  const add = () => { $('#tr').insertAdjacentHTML('beforeend', items.slice(n, n + 300).map(e => `<button class="l${e.k === 'b' ? 5 : Math.min(e.lv || 2, 4)}" data-u="${e.i}">${e.k === 'b' ? '• ' : ''}${esc(e.t || '…')}${e.v ? ` <small style="color:var(--mut)">ج${AN(e.v)}${e.p ? ' ص' + AN(e.p) : ''}</small>` : ''}</button>`).join('')); n += 300; $('#tm').hidden = n >= items.length };
  const draw = () => { const q = norm($('#flt').value.trim()); items = q ? list.filter(e => norm(e.t).includes(q)) : list; n = 0; $('#tr').innerHTML = ''; add() };
  $('#flt').oninput = draw; $('#tm').onclick = add; draw();
  $('#tr').onclick = ev => { const b = ev.target.closest('[data-u]'); if (b) go(`b-${bk.id}-u-${b.dataset.u}`) };
};

/* ===== فهرس التراجم ===== */
function bioList(bk, box, bs, step = 120) {
  let n = 0; box.innerHTML = '<ul class="list"></ul><button class="more" hidden>المزيد</button>';
  const ul = box.querySelector('ul'), mb = box.querySelector('.more'); let lastG = null;
  const add = () => { let h = ''; for (const e of bs.slice(n, n + step)) { if (e.g !== lastG && e.g) h += `<li class="grp">${esc(e.g)}</li>`; lastG = e.g; h += `<li><button class="it" data-u="${e.i}"><span class="n">${e.v ? AN(e.v) : ''}${e.n ? '/' + AN(e.n) : ''}</span><span class="nm">${esc(e.t)}</span><span class="meta">${e.d ? 'ت ' + AN(e.d) + 'هـ' : ''}</span></button></li>` } ul.insertAdjacentHTML('beforeend', h); n += step; mb.hidden = n >= bs.length };
  mb.onclick = add; ul.onclick = ev => { const b = ev.target.closest('[data-u]'); if (b) go(`b-${bk.id}-u-${b.dataset.u}`) }; add();
  if (!bs.length) box.innerHTML = '<p class="lead">لا نتائج.</p>';
}
V.bios = (bk, women) => {
  setTitle(women ? 'تراجم النساء' : 'فهرس التراجم', bk.m.s || bk.m.t);
  const vols = [...new Set(bk.BIOS.map(e => e.v).filter(Boolean))].sort((a, b) => a - b);
  const st = store.get('bf.' + bk.id, { v: '', q: '' });
  M.innerHTML = `<h2 class="sec">${women ? 'تراجم النساء' : 'فهرس التراجم'}</h2><p class="lead">${AN(women ? bk.BIOS.filter(e => e.w).length : bk.BIOS.length)} ترجمة. الرقم: الجزء/رقم الترجمة.</p>
  <div class="row"><input type="search" id="flt" placeholder="ابحث بالاسم أو الكنية أو النسبة…" value="${esc(st.q)}">${vols.length > 1 ? `<select id="vol" aria-label="الجزء"><option value="">كل الأجزاء</option>${vols.map(v => `<option value="${v}" ${st.v == v ? 'selected' : ''}>الجزء ${volName(v)}</option>`).join('')}</select>` : ''}</div>
  ${!women && bk.BIOS.some(e => e.w) ? `<div class="chips"><button class="chip" id="wom" aria-pressed="false">النساء فقط</button></div>` : ''}<div id="box"></div>`;
  let wonly = !!women;
  const draw = () => { const q = norm($('#flt').value.trim()), v = $('#vol') ? $('#vol').value : ''; store.set('bf.' + bk.id, { v, q: $('#flt').value }); bioList(bk, $('#box'), bk.BIOS.filter(e => (!wonly || e.w) && (!v || e.v == v) && (!q || e.nt.includes(q)))) };
  $('#flt').oninput = draw; if ($('#vol')) $('#vol').onchange = draw;
  const w = $('#wom'); if (w) w.onclick = () => { wonly = !wonly; w.setAttribute('aria-pressed', wonly); draw() };
  draw();
};

/* ===== القراءة المتواصلة ===== */
let rd = { lo: 0, hi: 0, busy: false };
async function renderUnit(bk, e, net = true) {
  const arr = await chunk(bk, e.c, net); let h = '';
  const dh = bk.m.dhahabi; const tk = AI.show ? await aiGet(`tk/${bk.id}/${e.i}`) || {} : {};
  if (e.k === 'b') {
    h += `<h3 class="bio" id="h${e.i}">${e.n ? AN(e.n) + ' - ' : ''}${esc(e.t)}</h3><div class="bm">${e.v ? `<span>الجزء ${volName(e.v)}${e.p ? '، ص ' + AN(e.p) : ''}</span>` : ''}${e.g ? `<span>${esc(e.g)}</span>` : ''}${e.d ? `<span>الوفاة: ${AN(e.d)}هـ تقريبًا</span>` : ''}${e.w ? '<span>من النساء</span>' : ''}<button data-cmp="${e.i}">قارنها بكتب مكتبتك</button></div>`;
  } else {
    h += `<h3 class="h${Math.min(e.lv || 2, 4)}" id="h${e.i}">${esc(e.t)}</h3>`;
  }
  if (e.l > e.f) h += `<div class="aibar" data-u="${e.i}"><button data-ai="claude">أدوات الفصل ▾${Object.keys(tk).length ? ' · ✓ مشكول' : ''}</button></div><div class="aibox" id="ai-${e.i}"></div>`;
  let lastPg = -1;
  for (let o = e.f; o < e.l; o++) {
    const row = arr[o]; if (!row) break;
    const [t0, pg] = row; const t = tk[o] || t0; const q = dh && /^قلت\b/.test(t0);
    const pgm = pg && pg !== lastPg ? `<span class="pg">[${row[2] ? 'ج' + AN(row[2]) + ' ' : ''}ص${AN(pg)}]</span>` : '';
    h += paraHTML(t, null, `id="p${e.c}-${o}" data-c="${e.c}" data-o="${o}" data-u="${e.i}" data-pg="${pg}" data-v="${row[2] || e.v || 0}"`, q ? 'q' : '', pgm);
    lastPg = pg;
  }
  return `<section class="u" id="u${e.i}" data-u="${e.i}">${h}</section>`;
}
async function openReader(bk, u, o) {
  const e = bk.BYU.get(+u); if (!e) return go('b-' + bk.id);
  const pos = e.q; rd = { lo: pos, hi: pos, busy: false, bk };
  setTitle(e.t.length > 40 ? e.t.slice(0, 40) + '…' : e.t, bk.m.s || bk.m.t);
  M.innerHTML = `<div class="navb"><button id="prevU">${pos > 0 ? '→ ' + esc(bk.IDX[pos - 1].t.slice(0, 40)) : ''}</button><button id="tocU">الفهرس</button></div><article class="reader" id="rd">${await renderUnit(bk, e)}</article><div class="navb"><span></span><button id="nextU"></button></div>`;
  $('#prevU').hidden = pos <= 0;
  $('#prevU').onclick = () => go(`b-${bk.id}-u-${bk.IDX[pos - 1].i}`);
  $('#tocU').onclick = () => go(`b-${bk.id}-${e.k === 'b' && bk.BIOS.length > 1500 ? 'bios' : 'toc'}`);
  $('#nextU').onclick = nextClick;
  $('#dock').classList.add('on');
  if (o != null) { const p = document.getElementById(`p${e.c}-${o}`); if (p) { p.classList.add('hl'); p.scrollIntoView({ block: 'center' }) } } else window.scrollTo(0, 0);
  $('#rd').onclick = paraTap;
  await onDevice(bk); showNext();
  for (let k = 0; k < 12 && document.body.scrollHeight < innerHeight * 2.5 && rd.hi < bk.IDX.length - 1; k++) if (!await appendNext()) break;
  aiWatch(); savePos();
}
async function appendNext(net = false) {
  const bk = rd.bk; if (!bk || rd.busy || !$('#rd')) return false;
  if (rd.hi >= bk.IDX.length - 1) { showNext(); return false }
  const e = bk.IDX[rd.hi + 1];
  if (!net && !isLocal(bk, e.c)) { showNext(); return false }
  rd.busy = true;
  try { const h = await renderUnit(bk, e, net); if (!$('#rd') || rd.bk !== bk) { rd.busy = false; return false } $('#rd').insertAdjacentHTML('beforeend', h); rd.hi++ }
  catch (x) { rd.busy = false; if (net) toast('تعذّر التحميل، تحقق من الاتصال'); showNext(); return false }
  rd.busy = false; showNext(); aiWatch(); return true;
}
function showNext() {
  const nb = $('#nextU'), bk = rd.bk; if (!nb || !bk) return;
  if (rd.hi < bk.IDX.length - 1) {
    const e = bk.IDX[rd.hi + 1];
    if (isLocal(bk, e.c)) { nb.innerHTML = esc(e.t.slice(0, 40)) + ' ←'; nb.dataset.mode = 'next' }
    else { nb.innerHTML = `⤓ حمّل الفصل التالي: ${esc(e.t.slice(0, 36))} <small>(${MB(chunkSize(bk, e.c))})</small>`; nb.dataset.mode = 'next' }
  } else if (bk.m.prog && !bk.m.done) { nb.innerHTML = '⤓ حمّل المزيد من الكتاب'; nb.dataset.mode = 'more' }
  else { nb.innerHTML = 'انتهى الكتاب'; nb.dataset.mode = 'end'; finishBanner(bk) }
}
async function nextClick() {
  const nb = $('#nextU'); const mode = nb && nb.dataset.mode;
  if (mode === 'next') { nb.innerHTML = 'يجري التحميل…'; const ok = await appendNext(true); if (ok) for (let k = 0; k < 6 && document.body.scrollHeight - scrollY < innerHeight * 2.5; k++) if (!await appendNext()) break }
  else if (mode === 'more') { nb.innerHTML = 'يجري تحميل المزيد…'; const bk2 = await loadMore(rd.bk); if (bk2) { rd.bk = bk2; await appendNext(true) } else showNext() }
}
function finishBanner(bk) {
  if ($('#fin') || !$('#rd')) return;
  const tot = (bk.m.sz || []).reduce((x, y) => x + y, 0);
  $('#rd').insertAdjacentHTML('afterend', `<div class="inst" id="fin"><b>أتممت «${esc(bk.m.s || bk.m.t)}»</b><p>إن فرغت منه فأزله من جهازك لتوفير المساحة${tot ? ' (' + MB(tot) + ')' : ''}. يبقى في مكتبتك، فتعيد تحميله متى شئت${bk.m.user && !bk.m.url ? '، إلا الكتب المضافة من ملف فتُحذف كلها' : ''}.</p><button id="finDel">أزل الكتاب من جهازي</button> <button class="chip" id="finKeep">أبقِه</button></div>`);
  $('#finKeep').onclick = () => $('#fin').remove();
  $('#finDel').onclick = async () => { await removeBook(bk); toast('أُزيل الكتاب من جهازك'); go('home') };
}
let posT = 0;
function savePos() {
  const r = $('#rd'); if (!r || !rd.bk) return;
  for (const p of r.querySelectorAll('[data-o]')) { const b = p.getBoundingClientRect(); if (b.bottom > 80) { const pos = store.get('pos', {}); pos[rd.bk.id] = { u: +p.dataset.u, o: +p.dataset.o }; store.set('pos', pos); return } }
}
addEventListener('scroll', () => { if ($('#rd')) { if (innerHeight + scrollY > document.body.scrollHeight - 900) appendNext(); clearTimeout(posT); posT = setTimeout(savePos, 600) } }, { passive: true });
function paraTap(ev) {
  if (auto.on) { auto.toggle(); return }
  const ab = ev.target.closest('[data-ai]'); if (ab) { const u = +ab.closest('.aibar').dataset.u; if (ab.dataset.ai === 'claude') { claudeMenu(rd.bk, u); return } const cm0 = ab.closest('.cmenu'); if (cm0) cm0.remove(); if (!hasKey()) { claudeMenu(rd.bk, u, ab.dataset.ai); return } aiRun(rd.bk, u, ab.dataset.ai, ab); return }
  const cb = ev.target.closest('[data-cmp]'); if (cb) { const e = rd.bk.BYU.get(+cb.dataset.cmp); CMP.name = shortName(e.t); CMP.from = rd.bk.id; CMP.mode = 'person'; CMP.res = null; go('compare'); return }
  const p = ev.target.closest('[data-o]'); if (!p || ev.target.closest('.acts')) return;
  const nx = p.nextElementSibling; if (nx && nx.classList.contains('acts')) { nx.remove(); return }
  document.querySelectorAll('#rd .acts').forEach(a => a.remove());
  const it = { b: rd.bk.id, c: +p.dataset.c, o: +p.dataset.o, u: +p.dataset.u, pg: +p.dataset.pg, v: +p.dataset.v, x: p.textContent.replace(/\[(ج[٠-٩]+ )?ص[٠-٩]+\]$/, '') };
  p.insertAdjacentHTML('afterend', `<div class="acts"><button data-a="copy">نسخ</button><button data-a="share">مشاركة</button><button data-a="fav">${isFav(it.b, it.c, it.o) ? '★ في المفضلة' : '☆ مفضلة'}</button></div>`);
  p.nextElementSibling.onclick = e => { const a = e.target.dataset.a; if (a === 'copy') copyT(withRef(it)); if (a === 'share') shareT(withRef(it)); if (a === 'fav') { togFav(it); e.target.textContent = isFav(it.b, it.c, it.o) ? '★ في المفضلة' : '☆ مفضلة' } };
}
function shortName(t) { return t.replace(/[،,(\[].*$/, '').split(/\s+/).filter(Boolean).slice(0, 5).join(' ') }

/* ===== البحث في الكتاب ===== */
function stabs(bk, cur) { return `<nav class="stabs"><button data-go="b-${bk.id}-topics" ${cur === 'topics' ? 'aria-current="page"' : ''}>الموضوعات</button><button data-go="b-${bk.id}-search" ${cur === 'search' ? 'aria-current="page"' : ''}>البحث في الكتاب</button></nav>` }
document.addEventListener('click', e => { const b = e.target.closest('.stabs [data-go]'); if (b) { e.stopPropagation(); go(b.dataset.go) } }, true);
const SR = {};
V.search = bk => {
  setTitle('البحث في الكتاب', bk.m.s || bk.m.t);
  const st = store.get('srch', { m: 'all' }); const S = SR[bk.id] || (SR[bk.id] = { res: [], q: '' });
  M.innerHTML = `${stabs(bk, 'search')}<p class="lead">في نص «${esc(bk.m.s || bk.m.t)}» كله، دون اعتبار للتشكيل والهمزات والتاء المربوطة. تظهر النتائج أولًا بأول.</p>
  <form id="sf"><div class="row"><input type="search" id="sq" placeholder="اكتب كلمة أو أكثر…" enterkeyhint="search" value="${esc(S.q)}"><button class="more" style="margin:0" id="sgo">ابحث</button></div>
  <div class="row"><select id="sm" aria-label="طريقة البحث"><option value="all">كل الكلمات (في أي ترتيب)</option><option value="phrase">العبارة كما هي</option></select>${scopeSel()}</div></form>
  <p class="lead" id="sp" aria-live="polite">${esc(S.st || '')}</p><div id="box"></div>`;
  $('#sm').value = st.m;
  const show = () => { if ($('#box')) pagedCards($('#box'), S.res, S.q) };
  if (S.res.length) show();
  $('#sf').onsubmit = async e => {
    e.preventDefault(); const raw = $('#sq').value.trim(); if (norm(raw).replace(/\s/g, '').length < 2) { $('#sp').textContent = 'اكتب حرفين على الأقل.'; return }
    const m = $('#sm').value; store.set('srch', { m }); S.res = []; S.q = raw; show(); let shown = 0, fails = 0;
    const st2 = t => { S.st = t; const p = $('#sp'); if (p) p.textContent = t };
    const sc = curScope(); const d = await scan(bk, { scope: sc, msg: { q: raw, mode: m } }, d => {
      if (d.type === 'progress') st2(`يبحث… وجد ${AN(S.res.length)}`);
      else if (d.type === 'hits') { for (const [c, o, x, pg] of d.hits) S.res.push({ b: bk.id, c, o, x, pg, u: unitAt(bk, c, o) }); if (shown < 40) { show(); shown = S.res.length } }
      else if (d.type === 'fail') fails++;
    });
    st2(d.empty ? EMPTY_LOCAL : (S.res.length ? `${AN(S.res.length)} نتيجة${d.capped ? ' (الحد الأقصى؛ ضيّق البحث)' : ''}` : 'لا نتائج.') + (sc === 'local' && !isIDB(bk) && bk.local ? ` (بحثت في ${AN(bk.local.size)} من ${AN(bk.chunks)} فصلًا على جهازك؛ اختر «في الكتاب كله» للبحث في الباقي)` : '') + (fails ? ' — تعذّر تحميل بعض أقسام الكتاب، فتحقق من الاتصال وأعد البحث.' : ''));
    show();
  };
};

/* ===== الموضوعات ===== */
const TOPICS = [
 ['طلب العلم والرحلة فيه', ['رحل في طلب', 'الرحلة في طلب', 'رحلته', 'ارتحل', 'طلب العلم', 'طلب الحديث', 'رحل إلى', 'سمع بمصر', 'سمع بالشام', 'سمع ببغداد', 'سمع بمكة', 'سمع بأصبهان', 'سمع بنيسابور'], 1],
 ['الحفظ وقوة الذاكرة', ['يحفظ', 'الحفظ', 'حافظا', 'أحفظ', 'من حفظه', 'آية في الحفظ', 'ألف ألف حديث', 'مائة ألف حديث', 'سيال الذهن', 'الذكاء', 'ذكيا', 'لا ينسى'], 2],
 ['التصنيف والكتب والخط', ['صنف', 'التصانيف', 'تصانيف', 'مصنفات', 'ألف كتاب', 'كتبه', 'دفن كتبه', 'أحرق كتبه', 'غسل كتبه', 'وراق', 'الوراقة', 'بخطه', 'نسخ'], 2],
 ['الزهد والعبادة', ['الزهد', 'زاهدا', 'العبادة', 'عابدا', 'قيام الليل', 'يقوم الليل', 'صام الدهر', 'يبكي', 'بكى حتى', 'الورع', 'ورعا', 'الخشية', 'خشية الله'], 2],
 ['الكرم والجود والسخاء', ['الكرم', 'كريما', 'جوادا', 'الجود', 'سخيا', 'السخاء', 'أنفق', 'وهب له', 'أعطاه', 'ألف دينار', 'آلاف درهم', 'يطعم الطعام', 'أطعم'], 2],
 ['الحلم والعفو وكظم الغيظ', ['الحلم', 'حليما', 'عفا عنه', 'العفو', 'كظم', 'الغيظ', 'صفح', 'لم يغضب', 'لا يغضب'], 1],
 ['التواضع وذم الكبر', ['التواضع', 'متواضعا', 'تواضع', 'الكبر', 'يتكبر', 'العجب'], 1],
 ['المحن والابتلاء والصبر', ['المحنة', 'امتحن', 'حبس', 'سجن', 'ضرب بالسياط', 'جلد', 'قيد', 'الصبر', 'صبر على', 'ابتلي'], 2],
 ['العلماء والسلاطين والولاة', ['السلطان', 'دخل على الخليفة', 'دخل على الأمير', 'الولاة', 'جوائز', 'جائزة', 'لا يأتي السلطان', 'باب السلطان', 'عرض عليه القضاء', 'أبى أن يلي', 'امتنع من القضاء'], 2],
 ['القضاء والقضاة', ['ولي القضاء', 'القاضي', 'قاضي القضاة', 'القضاء', 'حكم بين', 'عزل عن القضاء'], 2],
 ['الأمر بالمعروف والنهي عن المنكر', ['الأمر بالمعروف', 'بالمعروف', 'النهي عن المنكر', 'أنكر عليه', 'قوالا بالحق', 'لومة لائم', 'أمارا بالمعروف'], 1],
 ['الجهاد والرباط والشجاعة', ['الجهاد', 'غزا', 'الغزو', 'الرباط', 'رابط', 'الثغر', 'الثغور', 'الشجاعة', 'شجاعا', 'بطلا', 'فارسا'], 2],
 ['الكرامات وإجابة الدعاء', ['كرامة', 'كرامات', 'مجاب الدعوة', 'مستجاب الدعوة', 'مجاب الدعاء', 'دعا عليه', 'فاستجيب', 'دعوته مستجابة'], 1],
 ['الرؤى والمنامات', ['في المنام', 'في النوم', 'رؤيا', 'في منامه', 'ما فعل الله بك', 'رأيته في النوم', 'رأيت النبي'], 1],
 ['أحوالهم عند الموت وآخر كلماتهم', ['عند الموت', 'حضرته الوفاة', 'احتضر', 'عند موته', 'مرض موته', 'لما حضرته', 'آخر ما تكلم', 'وهو يجود بنفسه', 'الاحتضار'], 1],
 ['الوصايا والمواعظ', ['أوصني', 'أوصى', 'وصيته', 'عظني', 'موعظة', 'يعظ', 'وعظه'], 1],
 ['بر الوالدين', ['بر أمه', 'برا بأمه', 'بارا بأمه', 'بارا بوالديه', 'بر الوالدين', 'بر والدته', 'بر أبيه', 'برا بوالديه'], 1],
 ['الشعر والأدب', ['أنشد', 'أنشدنا', 'أنشدني', 'شاعر', 'الشعر', 'قصيدة', 'ديوان', 'أديبا'], 2],
 ['التجارة والكسب والصناعات', ['التجارة', 'تاجرا', 'يتجر', 'بزازا', 'الكسب', 'كسب يده', 'من كسبه', 'يبيع', 'حانوت', 'صنعته'], 2],
 ['الطب والأطباء', ['الطب', 'طبيبا', 'طبيب', 'الأطباء', 'داوى', 'العلاج', 'الدواء'], 2],
 ['الفتن والحروب بين المسلمين', ['الفتنة', 'الفتن', 'وقعة الجمل', 'صفين', 'وقعة الحرة', 'يوم الحرة', 'دير الجماجم', 'اعتزل الفتنة'], 1],
 ['البدع والفرق', ['البدعة', 'مبتدع', 'الجهمية', 'المعتزلة', 'الرافضة', 'الخوارج', 'القدرية', 'المرجئة', 'خلق القرآن', 'أهل الأهواء'], 1],
 ['التوبة والرجوع إلى الله', ['التوبة', 'تاب', 'تائبا', 'أقلع', 'رجع عن', 'الرجاء'], 2],
 ['اتباع السنة ولزومها', ['اتباع السنة', 'متبعا', 'صاحب سنة', 'لزوم السنة', 'متبعا للسنة', 'الاتباع', 'الأثر', 'أهل الحديث'], 2],
 ['علو الإسناد وأخبار الرواية', ['علو الإسناد', 'عالي الإسناد', 'العالي', 'انتهى إليه علو', 'رحل إليه', 'تفرد', 'ازدحم عليه', 'سمع منه خلق'], 1],
 ['المدارس والأوقاف ودور الحديث', ['المدرسة', 'المدارس', 'دار الحديث', 'الخانقاه', 'وقف كتبه', 'أوقف', 'درس بالمدرسة'], 1],
 ['الحياء والأدب والوقار', ['الحياء', 'حييا', 'لا يضحك', 'وقار', 'الوقار', 'هيبة', 'مهيبا'], 1],
 ['الفقر والقناعة والعفاف', ['الفقر', 'فقيرا', 'القناعة', 'العفاف', 'الكفاف', 'ضيق', 'لم يسأل أحدا', 'يقتات'], 2],
 ['الحج والسفر والمجاورة', ['حج', 'حجة', 'المجاورة', 'جاور بمكة', 'الحرمين', 'سافر', 'غريبا'], 2],
 ['رمضان وختم القرآن', ['رمضان', 'ختمة', 'ختم القرآن', 'يختم', 'التراويح', 'الاعتكاف', 'اعتكف'], 1],
];
function mkTerms(name) {
  const t = TOPICS.find(x => norm(x[0]).includes(norm(name)) || norm(name).includes(norm(x[0].split(' ')[0])));
  if (t) return { terms: t[1].slice(), min: t[2] };
  const ws = norm(name).split(/[\s،,]+/).filter(w => w.length > 1 && !['في', 'من', 'على', 'عن', 'الي', 'و'].includes(w));
  const out = new Set(); for (const w of ws) { out.add(w); if (w.startsWith('ال') && w.length > 4) out.add(w.slice(2)) }
  return { terms: [...out], min: 1 };
}
function topicEditor(T, onRun) {
  const mine = store.get('topics', []);
  const html = `<form id="tf"><div class="row"><input type="search" id="tn" placeholder="مثال: طلب العلم، الكرم، بر الوالدين، خلق القرآن…" enterkeyhint="go" value="${esc(T.cur ? T.cur.name : '')}"><button class="more" style="margin:0">اجلب</button></div></form>
  <div id="ted" ${T.cur ? '' : 'hidden'}><p class="lead" style="margin:4px 0">الألفاظ التي يُبحث بها (احذف ما لا يناسب أو أضف):</p><div class="tterms" id="tt"></div>
   <div class="row"><input type="search" id="tadd" placeholder="أضف لفظًا أو عبارة…"><button class="chip" id="taddB" type="button">إضافة</button></div>
   <div class="row"><select id="tmin" aria-label="شرط الصلة"><option value="1">يكفي لفظ واحد</option><option value="2">لفظان على الأقل (أدق)</option><option value="3">ثلاثة ألفاظ على الأقل</option></select>
   <button class="chip" id="tsave" type="button">حفظ في موضوعاتي</button></div></div>
  ${mine.length ? `<div class="grp">موضوعاتي</div><div class="chips" id="tmine">${mine.map((t, i) => `<button class="chip" data-m="${i}">${esc(t.name)}</button>`).join('')}<button class="chip" id="tedit">تعديل…</button></div>` : ''}
  <details ${T.cur ? '' : 'open'}><summary class="grp">موضوعات جاهزة</summary><div class="chips" id="tready">${TOPICS.map((t, i) => `<button class="chip" data-r="${i}">${esc(t[0])}</button>`).join('')}</div></details>`;
  const bind = () => {
    const setCur = (name, terms, min) => { T.cur = { name, terms, min: min || 1 }; $('#tn').value = name; $('#ted').hidden = false; $('#tmin').value = String(T.cur.min); drawTerms() };
    const drawTerms = () => { $('#tt').innerHTML = T.cur.terms.map((w, i) => `<span>${esc(w)}<button data-x="${i}" type="button" aria-label="حذف">✕</button></span>`).join('') };
    $('#tt').onclick = e => { const b = e.target.closest('[data-x]'); if (b) { T.cur.terms.splice(+b.dataset.x, 1); drawTerms() } };
    const add = () => { const v = $('#tadd').value.split(/[،,]/).map(x => x.trim()).filter(Boolean); if (v.length && T.cur) { T.cur.terms.push(...v); $('#tadd').value = ''; drawTerms() } };
    $('#taddB').onclick = add; $('#tadd').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add() } };
    $('#tmin').onchange = () => { if (T.cur) T.cur.min = +$('#tmin').value };
    $('#tf').onsubmit = e => { e.preventDefault(); const n = $('#tn').value.trim(); if (!n) return; if (!T.cur || T.cur.name !== n) { const r = mkTerms(n); setCur(n, r.terms, r.min) } onRun() };
    $('#tready').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; const t = TOPICS[+b.dataset.r]; setCur(t[0], t[1].slice(), t[2]); onRun() };
    const tm = $('#tmine'); if (tm) tm.onclick = e => {
      if (e.target.id === 'tedit') { const m = store.get('topics', []); tm.innerHTML = m.map((t, i) => `<button class="chip" data-del="${i}">✕ ${esc(t.name)}</button>`).join('') + '<button class="chip" id="tdone">تم</button>'; return }
      if (e.target.id === 'tdone') { route(); return }
      const d = e.target.closest('[data-del]'); if (d) { const m = store.get('topics', []); m.splice(+d.dataset.del, 1); store.set('topics', m); route(); return }
      const b = e.target.closest('[data-m]'); if (!b) return; const t = store.get('topics', [])[+b.dataset.m]; setCur(t.name, t.terms.slice(), t.min); onRun() };
    $('#tsave').onclick = () => { if (!T.cur) return; T.cur.name = $('#tn').value.trim() || T.cur.name; T.cur.min = +$('#tmin').value; const m = store.get('topics', []).filter(t => t.name !== T.cur.name); m.unshift({ name: T.cur.name, terms: T.cur.terms, min: T.cur.min }); store.set('topics', m.slice(0, 60)); toast('حُفظ في موضوعاتي') };
    if (T.cur) { $('#tmin').value = String(T.cur.min); drawTerms() }
  };
  return { html, bind };
}
const TP = {};
V.topics = bk => {
  setTitle('الموضوعات', bk.m.s || bk.m.t);
  const T = TP[bk.id] || (TP[bk.id] = { cur: null, res: [], st: '' });
  const ed = topicEditor(T, () => runTopic(bk, T));
  M.innerHTML = `${stabs(bk, 'topics')}<p class="lead">اختر موضوعًا أو بابًا، أو اكتب موضوعًا تقترحه، فيُجمع ما يتعلق به من «${esc(bk.m.s || bk.m.t)}» مرتبًا بقوة الصلة.</p>${ed.html}
  <div class="row">${scopeSel()}</div><p class="lead" id="tp" aria-live="polite">${esc(T.st)}</p><div class="row" id="tfr" ${T.res.length ? '' : 'hidden'}><input type="search" id="tflt" placeholder="تصفية النتائج بكلمة…"></div><div id="tbox"></div>`;
  ed.bind();
  const show = () => { if (!$('#tbox')) return; const q = norm($('#tflt').value.trim()); pagedCards($('#tbox'), q ? T.res.filter(it => norm(it.x).includes(q)) : T.res, T.cur ? T.cur.terms : '', { trim: true }) };
  $('#tflt').oninput = show; T.show = show; if (T.res.length) show();
};
async function runTopic(bk, T) {
  if (!T.cur || !T.cur.terms.length) { toast('أضف لفظًا واحدًا على الأقل'); return }
  T.res = []; const st = t => { T.st = t; const p = $('#tp'); if (p) p.textContent = t }; let fails = 0;
  const res = [];
  const d = await scan(bk, { scope: curScope(), limit: 4000, msg: { q: '', mode: 'topic', terms: T.cur.terms, min: T.cur.min } }, d => {
    if (d.type === 'progress') st(`يجمع «${T.cur.name}»… وجد ${AN(res.length)}`);
    else if (d.type === 'hits') for (const [c, o, x, pg, s] of d.hits) res.push({ b: bk.id, c, o, x, pg, s, u: unitAt(bk, c, o) });
    else if (d.type === 'fail') fails++;
  });
  res.sort((a, b) => b.s - a.s || a.c - b.c || a.o - b.o); T.res = res;
  st((d.empty ? EMPTY_LOCAL : (res.length ? `«${T.cur.name}»: ${AN(res.length)} نصًّا${d.capped ? ' (الحد الأقصى؛ ارفع شرط الصلة)' : ''}، مرتبة بقوة الصلة.` : 'لا نتائج. جرّب ألفاظًا أخرى أو شرط صلة أخف.')) + (fails ? ' تعذّر تحميل بعض أقسام الكتاب.' : ''));
  const f = $('#tfr'); if (f) f.hidden = !res.length; const dt = document.querySelector('#main details'); if (dt) dt.open = false; if (T.show && $('#tbox')) { T.show(); const tp = $('#tp'); (tp || $('#tbox')).scrollIntoView({ block: 'start' }) }
}

/* ===== المقارنات ===== */
const CMP = { mode: 'topic', name: '', from: 'siyar', T: { cur: null }, books: null, res: null, st: '' };
V.compare = () => {
  setTitle('المقارنات');
  if (!CMP.books) CMP.books = TEXTM().map(m => m.id);
  CMP.books = CMP.books.filter(id => metaOf(id));
  M.innerHTML = `<h2 class="sec">المقارنات</h2><p class="lead">قارن موضوعًا أو مسألة أو ترجمة علمٍ بين كتب مكتبتك. يقترح التطبيق كل كتبك، وتختار منها ما تشاء، ولك أن تضيف كتبًا أخرى من «مقروء جديد».</p>
  <nav class="stabs"><button id="mTopic" ${CMP.mode === 'topic' ? 'aria-current="page"' : ''}>موضوع أو مسألة</button><button id="mPerson" ${CMP.mode === 'person' ? 'aria-current="page"' : ''}>ترجمة علم</button></nav>
  <div class="grp">الكتب المقارَن بينها</div><div class="chips" id="cbks">${TEXTM().map(m => `<label class="ck"><input type="checkbox" value="${m.id}" ${CMP.books.includes(m.id) ? 'checked' : ''}>${esc(m.s || m.t)}</label>`).join('')}<button class="chip" data-go="add">+ كتاب آخر</button></div>
  <div id="cin"></div><p class="lead" id="cst" aria-live="polite">${esc(CMP.st)}</p><div class="pbar" id="cpb" hidden><i></i></div><div id="cout"></div>`;
  $('#mTopic').onclick = () => { CMP.mode = 'topic'; CMP.res = null; CMP.st = ''; V.compare() };
  $('#mPerson').onclick = () => { CMP.mode = 'person'; CMP.res = null; CMP.st = ''; V.compare() };
  $('#cbks').onchange = () => { CMP.books = [...document.querySelectorAll('#cbks input:checked')].map(x => x.value) };
  $('#cbks').onclick = e => { const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go) };
  if (CMP.mode === 'person') {
    $('#cin').innerHTML = `<form id="pf"><div class="row"><input type="search" id="pn" placeholder="اسم العلم، مثل: مالك بن أنس، الحسن البصري…" value="${esc(CMP.name)}"><button class="more" style="margin:0">قارن</button></div></form>
     <p class="note">يبحث في عناوين التراجم في كل كتاب، فيعرض ترجمة العلم في كل منها، فتعاينها أو تفتحها في موضعها.</p>`;
    $('#pf').onsubmit = e => { e.preventDefault(); CMP.name = $('#pn').value.trim(); runPerson() };
    if (CMP.res && CMP.res.kind === 'person') drawPerson(); else if (CMP.name) runPerson();
  } else {
    const ed = topicEditor(CMP.T, runCompare);
    $('#cin').innerHTML = ed.html + `<div class="row">${scopeSel()}</div><p class="note">«فيما على جهازي» يقارن فيما حمّلته من كل كتاب. و«في الكتاب كله» يحمّل نصوص الكتب المختارة كاملة (قد تبلغ عشرات الميغابايت).</p><div id="ext"></div>`; ed.bind();
    if (CMP.res && CMP.res.kind === 'topic') drawCompare();
  }
};
async function runPerson() {
  const q = norm(CMP.name).replace(/[،,]/g, ' ').replace(/\s+/g, ' ').trim(); if (q.length < 3) { toast('اكتب الاسم'); return }
  const toks = q.split(' ').filter(Boolean);
  const out = []; $('#cst').textContent = 'يبحث في فهارس الكتب…';
  for (const id of CMP.books) {
    let bk; try { bk = await loadBook(id) } catch (e) { out.push({ id, err: 1, hits: [], heads: [] }); continue }
    const all = bk.BIOS.filter(e => toks.every(t => e.nt.includes(t))); const exact = all.filter(e => e.nt.includes(q));
    const hits = (exact.length ? exact : all)
      .map(e => { const k = e.nt.indexOf(q); return { e, s: (k >= 0 ? 10 - Math.min(k, 40) / 8 : 0) + (e.nt.startsWith(toks[0]) ? 2 : 0) - e.nt.length / 300 } })
      .sort((a, b) => b.s - a.s).slice(0, 8).map(x => x.e);
    const heads = hits.length ? [] : bk.HEADS.filter(e => toks.every(t => norm(e.t).includes(t))).slice(0, 5);
    out.push({ id, hits, heads });
  }
  CMP.res = { kind: 'person', out }; CMP.st = `ترجمة «${CMP.name}» وُجدت في ${AN(out.filter(x => x.hits.length || x.heads.length).length)} من ${AN(out.length)} كتب.`;
  const s = $('#cst'); if (s) s.textContent = CMP.st; drawPerson();
}
function drawPerson() {
  const box = $('#cout'); if (!box) return;
  box.innerHTML = CMP.res.out.map(r => { const bk = L.get(r.id); const m = metaOf(r.id); const list = r.hits.length ? r.hits : r.heads;
    return `<section class="cbook"><h3>${esc(m ? m.t : r.id)}</h3>${list.length ? list.map(e => `<div class="card"><div class="src"><button data-ob="${r.id}" data-u="${e.i}">${esc(e.t)}</button><span>${esc(refTxt(bk, e.i))}</span></div><div class="tx" id="pv-${r.id}-${e.i}"></div><div class="acts"><button data-pv="${r.id}" data-u="${e.i}">معاينة</button><button data-ob="${r.id}" data-u="${e.i}">افتح الترجمة ←</button></div></div>`).join('') : `<p class="lead">${r.err ? 'تعذّر فتح الكتاب.' : 'لم تُوجد له ترجمة باسم مطابق في هذا الكتاب. جرّب صيغة أقصر للاسم.'}</p>`}</section>` }).join('');
  box.onclick = async ev => {
    const ob = ev.target.closest('[data-ob]'); if (ob) { go(`b-${ob.dataset.ob}-u-${ob.dataset.u}`); return }
    const pv = ev.target.closest('[data-pv]'); if (!pv) return;
    const bk = L.get(pv.dataset.pv), e = bk.BYU.get(+pv.dataset.u); const el = document.getElementById(`pv-${bk.id}-${e.i}`);
    if (el.innerHTML) { el.innerHTML = ''; pv.textContent = 'معاينة'; return } el.textContent = '…';
    try { const arr = await chunk(bk, e.c); const ps = []; for (let o = e.f; o < Math.min(e.l, e.f + 4); o++) ps.push(arr[o][0]); let t = ps.join(' ¶ '); if (t.length > 1400) t = t.slice(0, 1400) + ' …'; el.innerHTML = fmt(t).replace(/ ¶ /g, '<br>'); pv.textContent = 'إخفاء المعاينة' } catch (x) { el.textContent = 'تعذّر التحميل' }
  };
}
async function runCompare() {
  const T = CMP.T; if (!T.cur || !T.cur.terms.length) { toast('اختر موضوعًا أو اكتب ألفاظه'); return }
  if (!CMP.books.length) { toast('اختر كتابًا واحدًا على الأقل'); return }
  const out = []; const pb = $('#cpb'); if (pb) pb.hidden = false; const st = t => { CMP.st = t; const s = $('#cst'); if (s) s.textContent = t };
  let done = 0; const total = CMP.books.length;
  for (const id of CMP.books) {
    const m = metaOf(id); let bk; try { bk = await loadBook(id) } catch (e) { out.push({ id, res: [], err: 1 }); done++; continue }
    const res = [];
    const sc = curScope(); let empty = false;
    await scan(bk, { scope: sc, limit: 3000, msg: { q: '', mode: 'topic', terms: T.cur.terms, min: T.cur.min } }, d => {
      if (d.empty) empty = true;
      if (d.type === 'progress') { st(`يقارن «${T.cur.name}» في ${m.s || m.t}… (${AN(done + 1)} من ${AN(total)})`); const i = $('#cpb i'); if (i) i.style.width = ((done + (d.c + 1) / bk.chunks) / total * 100) + '%' }
      else if (d.type === 'hits') for (const [c, o, x, pg, s] of d.hits) res.push({ b: id, c, o, x, pg, s, u: unitAt(bk, c, o) });
    });
    res.sort((a, b) => b.s - a.s || a.c - b.c || a.o - b.o);
    out.push({ id, res, empty }); done++;
  }
  const pb2 = $('#cpb'); if (pb2) pb2.hidden = true;
  CMP.res = { kind: 'topic', out, name: T.cur.name, terms: T.cur.terms.slice(), tab: out[0] && out[0].id };
  st(`«${T.cur.name}» في ${AN(out.length)} كتب، والنصوص في كل كتاب مرتبة بقوة الصلة.`); drawCompare(); const dt = document.querySelector('#cin details'); if (dt) dt.open = false; const cs = $('#cst'); if (cs) cs.scrollIntoView({ block: 'start' });
}
function drawCompare() {
  const box = $('#cout'); if (!box) return; const R = CMP.res; const max = Math.max(1, ...R.out.map(r => r.res.length));
  box.innerHTML = `<div class="bars">${R.out.map(r => { const m = metaOf(r.id); return `<div><span>${esc(m ? (m.s || m.t) : r.id)}</span><i style="width:${r.res.length / max * 100}%"></i><small>${AN(r.res.length)}</small></div>` }).join('')}</div>
  <div class="chips" id="ctabs">${R.out.map(r => { const m = metaOf(r.id); return `<button class="chip" data-t="${r.id}" aria-pressed="${r.id === R.tab}">${esc(m ? (m.s || m.t) : r.id)} <small>${AN(r.res.length)}</small></button>` }).join('')}</div><div id="cres"></div>`;
  const show = () => { const r = R.out.find(x => x.id === R.tab); pagedCards($('#cres'), r ? r.res : [], R.terms, { trim: true, empty: r && r.err ? 'تعذّر فتح الكتاب.' : r && r.empty ? 'لم يُحمَّل من هذا الكتاب شيء على جهازك.' : 'لا نصوص في هذا الكتاب بهذه الألفاظ.' }) };
  $('#ctabs').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; R.tab = b.dataset.t; document.querySelectorAll('#ctabs .chip').forEach(x => x.setAttribute('aria-pressed', x.dataset.t === R.tab)); show() };
  show();
}

/* ===== مقروء جديد ===== */
let CAT = null; const IMP = { busy: false };
V.add = () => {
  setTitle('مقروء جديد');
  M.innerHTML = `<h2 class="sec">مقروء جديد</h2><p class="lead">أضف كتابًا إلى مقروءاتك ليصير له ما لغيره: قراءة متواصلة، وموضوعات، ومقارنات. يُحفظ في جهازك ويُقرأ بلا اتصال.</p>
  <div class="inst"><b>جلب كتاب برابط من الإنترنت</b><p>الصق رابط ملف الكتاب (PDF أو Word أو EPUB أو نص)، أو رابط مشاركة من Dropbox أو Google Drive أو GitHub.</p><form id="urlF" class="row"><input type="search" id="urlIn" inputmode="url" placeholder="https://…" dir="ltr"><button class="more" style="margin:0">اجلب</button></form></div>
  <label class="ck" style="margin:0 0 10px"><input type="checkbox" id="pdfAs" ${store.get('pdfasis', false) ? 'checked' : ''}>أضف ملفات PDF كما هي صفحاتٍ مصوّرة دون استخراج نصها</label>
  <nav class="stabs" id="atabs"><button id="aCat" aria-current="page">الفهرس المفتوح</button><button id="aDbx">Dropbox</button><button id="aGd">Google Drive</button><button id="aFile">ملف عندك</button></nav><div id="abox"></div>
  <p class="lead" id="ist" aria-live="polite"></p><div class="pbar" id="ipb" hidden><i></i></div>`;
  const cat = async () => {
    store.set('addtab', 'cat');
    $('#abox').innerHTML = `<p class="note">فهرس مشروع OpenITI المفتوح: أكثر من ثمانية آلاف كتاب من التراث العربي، أكثرها من نسخ المكتبة الشاملة ونحوها.</p><div class="row"><input type="search" id="cq" placeholder="ابحث بعنوان الكتاب أو اسم المؤلف…"></div><ul class="list" id="cl"><li class="lead">يجري تحميل الفهرس…</li></ul>`;
    try { CAT = CAT || await fetchJSON('catalog.json') } catch (e) { $('#cl').innerHTML = '<li class="lead">تعذّر تحميل الفهرس. تحقق من الاتصال.</li>'; return }
    CAT.forEach(r => r.n2 = r.n2 || norm(r[0] + ' ' + r[1]));
    const draw = () => { const q = norm($('#cq').value.trim()); const toks = q.split(/\s+/).filter(Boolean);
      const hits = toks.length ? CAT.filter(r => toks.every(t => r.n2.includes(t))).slice(0, 80) : [];
      $('#cl').innerHTML = hits.length ? hits.map(r => `<li><div style="padding:10px 4px"><b class="nm" style="display:block;font-size:max(21px,calc(var(--fs) * .92))">${esc(r[0])}</b><span class="meta" style="display:block;color:var(--mut);font-size:max(16px,calc(var(--fs) * .7))">${esc(r[1])}${r[2] ? ' (ت ' + AN(r[2]) + 'هـ)' : ''} — نحو ${AN(Math.max(0.1, r[4] * 2 / 1048576).toFixed(1))} م.ب${r[5] ? ' — ' + esc(r[5]) : ''}</span><button class="chip" data-add="${CAT.indexOf(r)}">أضف إلى مقروءاتي</button></div></li>`).join('') : `<li class="lead">${toks.length ? 'لا نتائج.' : 'اكتب عنوانًا أو مؤلفًا، مثل: المغني، تهذيب الكمال، ابن رجب.'}</li>`;
    };
    $('#cq').oninput = draw; draw();
    $('#cl').onclick = e => { const b = e.target.closest('[data-add]'); if (!b) return; const r = CAT[+b.dataset.add]; startImport({ t: r[0], a: r[1], d: r[2], ed: r[5], src: 'مشروع OpenITI', size: r[4] * 2, url: 'https://raw.githubusercontent.com/OpenITI/' + r[3] }) };
  };
  const file = () => {
    $('#abox').innerHTML = `<p class="note">ملف نصي (.txt أو .md) أو نص من OpenITI. تُعرف العناوين بأسطر تبدأ بـ«باب» أو «فصل» أو «كتاب» أو «ذكر» أو بعلامة #، وكل سطر غيرها فقرة.</p>
    <label class="fld">عنوان الكتاب<input id="ft"></label><label class="fld">المؤلف<input id="fa"></label><label class="fld">الطبعة أو المصدر (اختياري)<input id="fe"></label>
    <div class="row"><input type="file" id="ff" accept=".txt,.md,.markdown,.pdf,.docx,.epub,.html,.htm,text/plain,application/pdf"><button class="more" style="margin:0" id="fgo">أضف</button></div>`;
    $('#fgo').onclick = () => { const f = $('#ff').files[0]; if (!f) { toast('اختر الملف'); return } importBlob(f, f.name, Object.assign({ src: 'ملف من جهازك', ed: $('#fe').value.trim() }, $('#ft').value.trim() ? { t: $('#ft').value.trim() } : {}, $('#fa').value.trim() ? { a: $('#fa').value.trim() } : {})) };
  };
  const tab = id => document.querySelectorAll('#atabs button').forEach(b => b.id === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('#aCat').onclick = () => { tab('aCat'); cat() }; $('#aFile').onclick = () => { tab('aFile'); file() };
  $('#aDbx').onclick = () => { tab('aDbx'); store.set('addtab', 'dbx'); dbxView($('#abox')) }; $('#aGd').onclick = () => { tab('aGd'); store.set('addtab', 'gd'); gdView($('#abox')) };
  $('#pdfAs').onchange = () => store.set('pdfasis', $('#pdfAs').checked);
  $('#urlF').onsubmit = e => { e.preventDefault(); const u = $('#urlIn').value.trim(); if (u) importURL(u) };
  const t0 = store.get('addtab', 'cat'); if (t0 === 'dbx') $('#aDbx').click(); else if (t0 === 'gd') $('#aGd').click(); else cat();
};
/* ===== جلب الكتب من Dropbox وGoogle Drive والروابط، وتحويل الصيغ إلى نص ===== */
const SELF_URL = location.origin + location.pathname.replace(/index\.html$/, '');
const BOOK_EXT = /\.(txt|md|markdown|pdf|docx|epub|html?|mARkdown)$|\.(completed|inProgress)$|-ara\d$/i;
const SCRIPTS = {};
function loadScript(src) { if (!SCRIPTS[src]) SCRIPTS[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { delete SCRIPTS[src]; rej(new Error('تعذّر تحميل مكتبة')) }; document.head.appendChild(s) }); return SCRIPTS[src] }
function istat(t) { const s = $('#ist'); if (s) s.textContent = t; const pb = $('#ipb'); if (pb) pb.hidden = false }
function ibar(p) { const i = $('#ipb i'); if (i) i.style.width = Math.min(100, p * 100) + '%' }
async function readBlob(res, total) {
  if (!res.body) return res.blob();
  const rd = res.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (total) ibar(got / total); istat('يجلب… ' + MB(got)) }
  return new Blob(parts, { type: res.headers.get('content-type') || '' });
}
/* يحوّل الملف إلى نص على صيغة OpenITI مبسطة: «### |» للعناوين، و«#» للفقرات، وعلامات الصفحات */
const HEADRX = /^(باب|فصل|كتاب|الباب|الفصل|ذكر|المبحث|المطلب|الجزء|المقدمة|مقدمة|خاتمة|الخاتمة)(\s|:|$)/;
function oiHead() { return '######OpenITI#\n#META#Header#End#\n' }
function linesToOI(lines, page) {
  let out = '';
  for (let l of lines) { l = l.replace(/\s+/g, ' ').trim(); if (!l) continue; if (l.length < 90 && HEADRX.test(l) && !/[.،]$/.test(l)) out += '### | ' + l + '\n'; else out += '# ' + l + '\n' }
  if (page) out += 'PageV01P' + String(page).padStart(3, '0') + '\n';
  return out;
}
async function blobToText(blob, name) {
  const n = (name || '').toLowerCase(), ty = blob.type || '';
  const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  const isPDF = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  if (isPDF || /\.pdf$/.test(n) || /pdf/.test(ty)) {
    if (store.get('pdfasis', false)) throw new Error('SCANNED');
    istat('يقرأ نص ملف PDF… (يُحمَّل قارئ PDF أول مرة)');
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: await blob.arrayBuffer() }).promise;
    let out = oiHead(), chars = 0;
    for (let p = 1; p <= pdf.numPages; p++) {
      const tc = await (await pdf.getPage(p)).getTextContent(); const lines = []; let cur = '', lastY = null;
      for (const it of tc.items) { const y = it.transform ? Math.round(it.transform[5]) : 0; if (lastY !== null && Math.abs(y - lastY) > 3) { lines.push(cur); cur = '' } cur += (cur && !cur.endsWith(' ') ? ' ' : '') + it.str; lastY = y; if (it.hasEOL) { lines.push(cur); cur = ''; lastY = null } }
      if (cur) lines.push(cur);
      for (let k = 0; k < lines.length; k++) lines[k] = lines[k].normalize('NFKC').replace(/ا([أإآ])ل/g, 'ال$1');   // تصحيح «لأ» المفكوكة في ملفات PDF
      chars += lines.join('').length;
      // يضم الأسطر المتتابعة فقرات: السطر الذي لا ينتهي بنقطة يتصل بما بعده
      const paras = []; let buf = '';
      for (const l of lines) { const t = l.trim(); if (!t) continue; buf += (buf ? ' ' : '') + t; if (/[.:؟!»"]$/.test(t) || (t.length < 90 && HEADRX.test(t))) { paras.push(buf); buf = '' } }
      if (buf) paras.push(buf);
      out += linesToOI(paras, p); ibar(p / pdf.numPages); if (p % 10 === 0) istat(`يقرأ PDF… صفحة ${AN(p)} من ${AN(pdf.numPages)}`);
    }
    if (chars < pdf.numPages * 30) { const er = new Error('SCANNED'); throw er }
    return out;
  }
  if (/\.docx$/.test(n) || (isZip && /word/.test(ty))) {
    istat('يقرأ ملف Word…'); await loadScript('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js');
    const r = await mammoth.extractRawText({ arrayBuffer: await blob.arrayBuffer() });
    return oiHead() + linesToOI(r.value.split(/\n+/));
  }
  if (/\.epub$/.test(n) || (isZip && /epub/.test(ty))) {
    istat('يقرأ ملف EPUB…'); await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
    const z = await JSZip.loadAsync(await blob.arrayBuffer());
    const cont = await z.file('META-INF/container.xml').async('string');
    const opfPath = cont.match(/full-path="([^"]+)"/)[1]; const base = opfPath.replace(/[^/]*$/, '');
    const opf = await z.file(opfPath).async('string');
    const man = {}; for (const m of opf.matchAll(/<item\b[^>]*>/g)) { const id = (m[0].match(/id="([^"]+)"/) || [])[1], h = (m[0].match(/href="([^"]+)"/) || [])[1]; if (id && h) man[id] = h }
    let out = oiHead();
    for (const m of opf.matchAll(/<itemref\b[^>]*idref="([^"]+)"/g)) {
      const f = z.file(base + decodeURIComponent(man[m[1]] || '')); if (!f) continue;
      const doc = new DOMParser().parseFromString(await f.async('string'), 'text/html');
      for (const el of doc.body.querySelectorAll('h1,h2,h3,h4,p,div:not(:has(p,div,h1,h2,h3))')) { const t = el.textContent.replace(/\s+/g, ' ').trim(); if (!t) continue; out += /^H/.test(el.tagName) ? '### ' + '|'.repeat(Math.min(3, +el.tagName[1] || 2)) + ' ' + t + '\n' : '# ' + t + '\n' }
    }
    return out;
  }
  const text = await blob.text();
  if (/<html|<body|<p[\s>]/i.test(text.slice(0, 3000)) && !text.includes('#META#')) {
    const doc = new DOMParser().parseFromString(text, 'text/html'); let out = oiHead();
    for (const el of doc.body.querySelectorAll('h1,h2,h3,h4,p')) { const t = el.textContent.replace(/\s+/g, ' ').trim(); if (t) out += /^H/.test(el.tagName) ? '### | ' + t + '\n' : '# ' + t + '\n' }
    return out;
  }
  return text;
}
async function importBlob(blob, name, info) {
  try {
    const title = (name || 'كتاب').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    let text;
    try { text = await blobToText(blob, name) } catch (e) { if (e.message === 'SCANNED') return savePdf(blob, Object.assign({ t: title, a: '—', ed: '' }, info)); throw e }
    await startImport(Object.assign({ t: title, a: '—', ed: '' }, info, { file: new File([text], 'book.txt', { type: 'text/plain' }) }));
  } catch (e) { istat('تعذّرت الإضافة: ' + e.message) }
}
/* --- ما يصل من تطبيقات أخرى («دُرج» وغيره) عبر قائمة المشاركة --- */
async function takeShared() {
  let ks = []; try { ks = (await idbKeys('share/')).sort() } catch (e) { }
  for (const k of ks) {
    const v = await idbGet(k).catch(() => null); await idbDel(k).catch(() => { }); if (!v) continue;
    if (v.url) { const inp = $('#urlIn'); if (inp) inp.value = v.url; await importURL(v.url) }
    else { istat('وصل من المشاركة: ' + v.name + ' — جارٍ إضافته…'); await importBlob(v.blob, v.name) }
  }
}
/* --- داخل تطبيق «حصاد»: يرسل كتب تليجرام إلى هنا مباشرة --- */
window.mqImport = async (url, name) => {
  try {
    if (location.hash !== '#add') { location.hash = '#add'; await new Promise(r => setTimeout(r, 500)) }
    istat('وصل من «حصاد»: ' + name + ' — جارٍ إضافته…');
    const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('تعذّرت قراءة الملف');
    await importBlob(await r.blob(), name);
  } catch (e) { toast('تعذّرت الإضافة: ' + e.message) }
};
/* --- الروابط --- */
function gdIdOf(u) { const m = u.match(/\/d\/([\w-]{20,})/) || u.match(/[?&]id=([\w-]{20,})/); return m && m[1] }
async function importURL(u) {
  let url = u.trim(), name = decodeURIComponent((url.split('?')[0].split('/').pop() || 'كتاب'));
  try {
    if (/drive\.google\.com|docs\.google\.com/.test(url)) { const id = gdIdOf(url); if (!id) throw new Error('رابط Google Drive غير مفهوم'); return gdImport({ id, name: '', mimeType: /docs\.google\.com\/document/.test(url) ? 'application/vnd.google-apps.document' : '' }) }
    if (/dropbox\.com/.test(url)) { url = url.replace('www.dropbox.com', 'dl.dropboxusercontent.com').replace(/([?&])dl=0/, '$1').replace(/[?&]$/, '') }
    const gh = url.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/(.+)$/); if (gh) url = `https://raw.githubusercontent.com/${gh[1]}/${gh[2]}`;
    istat('يجلب الرابط…');
    let res;
    try { res = await fetch(url) } catch (e) { throw new Error('CORS') }
    if (!res.ok) throw new Error('تعذّر الجلب (' + res.status + ')');
    const cd = res.headers.get('content-disposition') || ''; const m = cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i); if (m) name = decodeURIComponent(m[1]);
    const blob = await readBlob(res, +res.headers.get('content-length') || 0);
    await importBlob(blob, name, { src: url });
  } catch (e) {
    if (e.message === 'CORS') {
      istat('');
      const s = $('#ist'); if (s) s.innerHTML = `هذا الموقع لا يسمح للتطبيقات بجلب ملفاته مباشرة. نزّل الملف إلى جهازك ثم أضفه من «ملف عندك»، أو ضعه في Dropbox أو Google Drive وأضفه من هناك.${AI.ckey ? ' وإن كان الرابط صفحة مقالة أو فصلًا قصيرًا، فيمكن أن يجلب Claude نصها: <button class="chip" id="viaC">اجلب النص بواسطة Claude</button>' : ''}`;
      const vc = $('#viaC'); if (vc) vc.onclick = async () => { istat('يجلب Claude نص الصفحة…'); try { const r = await claude(`اجلب الصفحة ${u} بأداة الجلب، ثم انقل نصها العربي الأصلي كاملًا كما هو حرفيًّا بلا تلخيص ولا تعليق ولا زيادة. اجعل كل عنوان في سطر يبدأ بـ «### | » وكل فقرة في سطر يبدأ بـ «# ».`, { search: true, task: 'url' }); await startImport({ t: name, a: '—', src: u, file: new File([oiHead() + r.text], 'book.txt') }) } catch (x) { istat('تعذّر: ' + arErr(x)) } };
    } else istat('تعذّرت الإضافة: ' + e.message);
  }
}
/* --- Dropbox: ربط بـ OAuth PKCE دون خادم --- */
const DBX = { get key() { return store.get('dbxkey', '') }, get tok() { return store.get('dbxtok', null) } };
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function dbxLogin() {
  const v = b64u(crypto.getRandomValues(new Uint8Array(32))); sessionStorage.setItem('dbxv', v);
  const ch = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
  location.href = `https://www.dropbox.com/oauth2/authorize?client_id=${encodeURIComponent(DBX.key)}&response_type=code&code_challenge=${ch}&code_challenge_method=S256&token_access_type=offline&redirect_uri=${encodeURIComponent(SELF_URL)}&state=dbx`;
}
async function dbxReturn() {
  const q = new URLSearchParams(location.search); if (q.get('state') !== 'dbx' || !q.get('code')) return false;
  try {
    const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams({ code: q.get('code'), grant_type: 'authorization_code', client_id: DBX.key, redirect_uri: SELF_URL, code_verifier: sessionStorage.getItem('dbxv') || '' }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error_description || j.error);
    store.set('dbxtok', { a: j.access_token, r: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000 }); toast('رُبط حساب Dropbox');
  } catch (e) { toast('تعذّر ربط Dropbox: ' + e.message) }
  history.replaceState(null, '', SELF_URL + '#add'); store.set('addtab', 'dbx'); return true;
}
async function dbxToken() {
  const t = DBX.tok; if (!t) throw new Error('nolink'); if (Date.now() < t.exp) return t.a;
  const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.r, client_id: DBX.key }) });
  const j = await r.json(); if (!r.ok) { store.set('dbxtok', null); throw new Error('nolink') }
  t.a = j.access_token; t.exp = Date.now() + (j.expires_in - 60) * 1000; store.set('dbxtok', t); return t.a;
}
async function dbxApi(path, body) { const r = await fetch('https://api.dropboxapi.com/2/' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + await dbxToken(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json(); if (!r.ok) throw new Error(j.error_summary || r.status); return j }
function setupBox(title, steps, field, val) {
  return `<div class="inst"><b>${title}</b><ol style="margin:6px 0;padding-inline-start:1.3em;line-height:1.7">${steps.map(s => `<li>${s}</li>`).join('')}</ol><label class="fld">${field}<input id="kIn" dir="ltr" value="${esc(val)}"></label><button id="kSave">احفظ واربط</button></div>`;
}
const lnk = u => `<a href="${u}" target="_blank" rel="noopener" dir="ltr">${u}</a>`;
async function dbxView(box, path) {
  if (!DBX.key) {
    box.innerHTML = setupBox('ربط Dropbox (مرة واحدة)', [`افتح صفحة تطبيقات المطوّرين في Dropbox: ${lnk('https://www.dropbox.com/developers/apps')} واستعمل تطبيقك الذي أنشأته لـ«فهرس»، أو أنشئ تطبيقًا جديدًا (Scoped access، Full Dropbox).`, 'في تبويب Permissions فعّل: files.metadata.read و files.content.read ثم اضغط Submit.', `في تبويب Settings، تحت OAuth 2 › Redirect URIs أضف هذا الرابط بالضبط: <code dir="ltr">${esc(SELF_URL)}</code>`, 'وفي الصفحة نفسها اجعل «Allow public clients (Implicit Grant & PKCE)» على Allow.', 'انسخ App key من أعلى صفحة Settings والصقه هنا.'], 'App key', '');
    $('#kSave').onclick = () => { const k = $('#kIn').value.trim(); if (!k) return; store.set('dbxkey', k); dbxLogin() }; return;
  }
  if (!DBX.tok) { box.innerHTML = `<div class="inst"><b>Dropbox</b><p>اربط حسابك ليعرض التطبيق مجلداتك، فتختار منها الكتب.</p><button id="dbxGo">اربط حساب Dropbox</button> <button class="chip" id="dbxReset">غيّر App key</button></div>`; $('#dbxGo').onclick = dbxLogin; $('#dbxReset').onclick = () => { store.set('dbxkey', ''); dbxView(box) }; return }
  path = path ?? store.get('dbxpath', '/كتب');
  box.innerHTML = `<div class="row"><input type="search" id="dq" placeholder="ابحث في Dropbox باسم الكتاب…"><button class="chip" id="dqGo">ابحث</button></div><p class="note" id="dpath" dir="auto"></p><ul class="list" id="dl"><li class="lead">يجري الفتح…</li></ul><button class="chip" id="dbxOut">افصل حساب Dropbox</button>`;
  $('#dbxOut').onclick = () => { store.set('dbxtok', null); dbxView(box) };
  const show = (entries, label, up) => {
    $('#dpath').textContent = label;
    const items = entries.filter(e => e['.tag'] === 'folder' || BOOK_EXT.test(e.name)).sort((a, b) => (a['.tag'] === 'folder' ? 0 : 1) - (b['.tag'] === 'folder' ? 0 : 1) || a.name.localeCompare(b.name, 'ar'));
    $('#dl').innerHTML = (up != null ? `<li><button class="it" data-up="1"><span class="nm">↰ رجوع</span></button></li>` : '') + (items.length ? items.map((e, i) => `<li><button class="it" data-i="${i}"><span class="n">${e['.tag'] === 'folder' ? '📁' : '📄'}</span><span class="nm">${esc(e.name)}</span><span class="meta">${e.size ? MB(e.size) : ''}</span></button></li>`).join('') : '<li class="lead">لا كتب بصيغة مدعومة هنا.</li>');
    $('#dl').onclick = ev => { if (ev.target.closest('[data-up]')) { dbxView(box, up); return } const b = ev.target.closest('[data-i]'); if (!b) return; const e = items[+b.dataset.i]; if (e['.tag'] === 'folder') dbxView(box, e.path_display); else dbxImport(e) };
  };
  try {
    let j; try { j = await dbxApi('files/list_folder', { path: path === '/' ? '' : path, limit: 2000 }) } catch (e) { if (/not_found/.test(e.message) && path !== '') { store.set('dbxpath', ''); return dbxView(box, '') } throw e }
    let ents = j.entries; while (j.has_more && ents.length < 6000) { j = await dbxApi('files/list_folder/continue', { cursor: j.cursor }); ents = ents.concat(j.entries) }
    store.set('dbxpath', path); show(ents, 'المجلد: ' + (path || '/'), path ? path.replace(/\/[^/]*$/, '') : null);
  } catch (e) { if (e.message === 'nolink') return dbxView(box); $('#dl').innerHTML = `<li class="lead">تعذّر الفتح: ${esc(e.message)}</li>` }
  const doQ = async () => { const q = $('#dq').value.trim(); if (!q) return; $('#dl').innerHTML = '<li class="lead">يبحث…</li>'; try { const j = await dbxApi('files/search_v2', { query: q, options: { max_results: 100, file_status: 'active' } }); show(j.matches.map(m => m.metadata.metadata), `نتائج «${q}»`, path) } catch (e) { $('#dl').innerHTML = `<li class="lead">تعذّر البحث: ${esc(e.message)}</li>` } };
  $('#dqGo').onclick = doQ; $('#dq').onkeydown = e => { if (e.key === 'Enter') doQ() };
}
async function dbxImport(e) {
  try {
    istat(`يجلب «${e.name}» من Dropbox…`);
    const r = await fetch('https://content.dropboxapi.com/2/files/download', { method: 'POST', headers: { Authorization: 'Bearer ' + await dbxToken(), 'Dropbox-API-Arg': JSON.stringify({ path: e.id }).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) } });
    if (!r.ok) throw new Error('تعذّر التنزيل (' + r.status + ')');
    await importBlob(await readBlob(r, e.size), e.name, { src: 'Dropbox' });
  } catch (x) { istat('تعذّرت الإضافة: ' + x.message) }
}
/* --- Google Drive: ربط بخدمة هوية Google --- */
const GD = { tok: null, exp: 0 };
async function gdToken(interactive = true) {
  if (GD.tok && Date.now() < GD.exp) return GD.tok;
  const cid = store.get('gdcid', ''); if (!cid) throw new Error('nokey');
  await loadScript('https://accounts.google.com/gsi/client');
  return new Promise((res, rej) => {
    const c = google.accounts.oauth2.initTokenClient({ client_id: cid, scope: 'https://www.googleapis.com/auth/drive.readonly', callback: r => { if (r.error) rej(new Error(r.error)); else { GD.tok = r.access_token; GD.exp = Date.now() + (r.expires_in - 60) * 1000; store.set('gdlinked', 1); res(GD.tok) } }, error_callback: e => rej(new Error(e.type || 'تعذّر الربط')) });
    c.requestAccessToken({ prompt: store.get('gdlinked', 0) ? '' : 'consent' });
  });
}
async function gdApi(url) { const r = await fetch('https://www.googleapis.com/drive/v3/' + url, { headers: { Authorization: 'Bearer ' + await gdToken() } }); if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j.error && j.error.message) || r.status) } return r }
async function gdView(box, folder) {
  if (!store.get('gdcid', '')) {
    box.innerHTML = setupBox('ربط Google Drive (مرة واحدة)', [`أنشئ مشروعًا في Google Cloud: ${lnk('https://console.cloud.google.com/projectcreate')}`, `فعّل فيه Google Drive API: ${lnk('https://console.cloud.google.com/apis/library/drive.googleapis.com')}`, `اضبط شاشة الموافقة (External) واكتب اسم التطبيق «مقروءات»: ${lnk('https://console.cloud.google.com/auth/branding')}`, `أضف بريدك في «Test users» من: ${lnk('https://console.cloud.google.com/auth/audience')}`, `أنشئ معرّف عميل OAuth من نوع Web application: ${lnk('https://console.cloud.google.com/auth/clients/create')} وأضف في Authorized JavaScript origins: <code dir="ltr">${esc(location.origin)}</code>`, 'انسخ Client ID والصقه هنا.'], 'Client ID', '');
    $('#kSave').onclick = () => { const k = $('#kIn').value.trim(); if (!k) return; store.set('gdcid', k); gdView(box) }; return;
  }
  folder = folder || 'root';
  box.innerHTML = `<div class="row"><input type="search" id="gq" placeholder="ابحث في Google Drive باسم الكتاب…"><button class="chip" id="gqGo">ابحث</button></div><ul class="list" id="gl"><li><button class="more" id="gLink">اربط حساب Google Drive واعرض الملفات</button></li></ul><button class="chip" id="gdReset">غيّر Client ID</button>`;
  $('#gdReset').onclick = () => { store.set('gdcid', ''); store.set('gdlinked', 0); GD.tok = null; gdView(box) };
  const list = async (q, label) => {
    $('#gl').innerHTML = '<li class="lead">يجري الفتح…</li>';
    try {
      const fields = 'files(id,name,mimeType,size),nextPageToken';
      const r = await gdApi(`files?pageSize=500&orderBy=folder,name&fields=${fields}&q=${encodeURIComponent(q + ' and trashed=false')}`); const j = await r.json();
      const items = j.files.filter(f => f.mimeType === 'application/vnd.google-apps.folder' || f.mimeType === 'application/vnd.google-apps.document' || BOOK_EXT.test(f.name));
      $('#gl').innerHTML = (folder !== 'root' || label ? `<li><button class="it" data-up="1"><span class="nm">↰ رجوع إلى أعلى</span></button></li>` : '') + (items.length ? items.map((f, i) => `<li><button class="it" data-i="${i}"><span class="n">${f.mimeType.endsWith('folder') ? '📁' : '📄'}</span><span class="nm">${esc(f.name)}</span><span class="meta">${f.size ? MB(+f.size) : ''}</span></button></li>`).join('') : '<li class="lead">لا كتب بصيغة مدعومة هنا.</li>');
      $('#gl').onclick = ev => { if (ev.target.closest('[data-up]')) { gdView(box, 'root'); setTimeout(() => $('#gLink') && $('#gLink').click(), 0); return } const b = ev.target.closest('[data-i]'); if (!b) return; const f = items[+b.dataset.i]; if (f.mimeType.endsWith('folder')) { folder = f.id; list(`'${f.id}' in parents`) } else gdImport(f) };
    } catch (e) { $('#gl').innerHTML = `<li class="lead">تعذّر الفتح: ${esc(arErr(e))}</li>` }
  };
  $('#gLink').onclick = () => list(`'${folder}' in parents`);
  const doQ = () => { const q = $('#gq').value.trim().replace(/'/g, "\\'"); if (q) list(`name contains '${q}'`, 1) };
  $('#gqGo').onclick = doQ; $('#gq').onkeydown = e => { if (e.key === 'Enter') doQ() };
  if (GD.tok && Date.now() < GD.exp) list(`'${folder}' in parents`);
}
async function gdImport(f) {
  try {
    istat(`يجلب «${f.name || 'الملف'}» من Google Drive…`);
    if (!f.name) { const m = await (await gdApi(`files/${f.id}?fields=name,mimeType,size`)).json(); Object.assign(f, m) }
    const r = f.mimeType === 'application/vnd.google-apps.document' ? await gdApi(`files/${f.id}/export?mimeType=text/plain`) : await gdApi(`files/${f.id}?alt=media`);
    await importBlob(await readBlob(r, +f.size || 0), f.name + (f.mimeType === 'application/vnd.google-apps.document' ? '.txt' : ''), { src: 'Google Drive' });
  } catch (e) { istat('تعذّرت الإضافة: ' + (e.message === 'nokey' ? 'اضبط ربط Google Drive أولًا من تبويب Google Drive' : arErr(e))) }
}

/* ===== كتب PDF المصوّرة: تُحفظ كما هي وتُقرأ صفحاتٍ ===== */
const TEXTM = () => META.filter(m => m.kind !== 'pdf');
async function pdfLib() {
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  return pdfjsLib;
}
/* يفتح الملف من الجهاز بقراءة الأجزاء التي يحتاجها فقط، فلا يُحمَّل الملف الكبير كله في الذاكرة */
async function openPdf(blob) {
  const lib = await pdfLib();
  const first = new Uint8Array(await blob.slice(0, 65536).arrayBuffer());
  const tr = new lib.PDFDataRangeTransport(blob.size, first);
  tr.requestDataRange = (b, e) => blob.slice(b, e).arrayBuffer().then(buf => tr.onDataRange(b, new Uint8Array(buf)));
  return lib.getDocument({ range: tr, disableAutoFetch: true, disableStream: true, rangeChunkSize: 262144 }).promise;
}
async function savePdf(blob, info) {
  istat('يحفظ ملف PDF كما هو صفحاتٍ مصوّرة…');
  const id = 'p' + Date.now().toString(36);
  let pages = 0; try { const d = await openPdf(blob); pages = d.numPages; d.destroy() } catch (e) { throw new Error('الملف ليس PDF صالحًا') }
  await idbPut('pdf/' + id, blob);
  const mb = myBooks(); mb.push({ id, t: info.t, a: info.a || '—', ed: info.ed || '', src: info.src || '', base: 'pdf:' + id, kind: 'pdf', pages, size: blob.size, user: 1 }); store.set('mybooks', mb);
  await loadMeta(); toast('أُضيف الكتاب PDF كما هو'); go('b-' + id);
}
async function removePdf(id) { await idbDel('pdf/' + id); await idbDelPrefix('ocr/' + id + '/'); store.set('mybooks', myBooks().filter(x => x.id !== id)); await loadMeta(); toast('حُذف الكتاب') }
V.pdfBook = m => {
  setTitle(m.t);
  const pg = store.get('pdfpos', {})[m.id];
  M.innerHTML = `<section class="hero"><div><h2>${esc(m.t)}</h2><p>${esc(m.a)}${m.src ? ' — من ' + esc(m.src) : ''}</p><div class="stats"><span><b>${AN(m.pages)}</b> صفحة</span><span><b>${MB(m.size || 0)}</b></span></div></div><div class="cvwrap">${coverHTML(m, META.indexOf(m), true)}<button class="cvbtn" id="cvSet">صورة غلاف من جهازك</button></div></section>
  <div class="grid"><button class="tile main" data-go="b-${m.id}-${pg ? 'p-' + pg : 'read'}"><b>${pg ? 'تابع القراءة' : 'اقرأ الكتاب'}</b><span>${pg ? 'من الصفحة ' + AN(pg) : 'صفحاتٍ مصوّرة كما في الأصل'}</span></button></div>
  <div class="inst"><b>كتاب PDF مصوّر</b><p>يُقرأ صفحاتٍ كما هو، ومحفوظ في جهازك (${MB(m.size || 0)}). وفي القراءة زر «انسخ نص الصفحة» يستخرج نص الصفحة الظاهرة بـClaude، فيمكنك نسخه.</p><button class="chip" id="delPdf">احذف الكتاب من جهازي ومقروءاتي</button></div>`;
  M.onclick = e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go) };
  fillCovers(); $('#cvSet').onclick = () => pickCover(m.id, () => V.pdfBook(m));
  $('#delPdf').onclick = async () => { const d = $('#delPdf'); if (d.dataset.sure !== '1') { d.dataset.sure = '1'; d.textContent = 'اضغط مرة أخرى لتأكيد الحذف'; return } await removePdf(m.id); go('home') };
};
const PV = { on: false, zoom: 1, close() { if (this.doc) { try { this.doc.destroy() } catch (e) { } } this.doc = null; this.on = false; if (this.obs) this.obs.disconnect(); clearInterval(this.tick) } };
async function pdfReader(m, start) {
  setTitle(m.t, 'PDF');
  M.innerHTML = '<p class="lead">يفتح الكتاب…</p>';
  let blob; try { blob = await idbGet('pdf/' + m.id) } catch (e) { }
  if (!blob) { M.innerHTML = '<p class="lead">الملف غير موجود في هذا الجهاز.</p>'; return }
  let doc; try { doc = await openPdf(blob) } catch (e) { M.innerHTML = '<p class="lead">تعذّر فتح الملف.</p>'; return }
  PV.close(); PV.doc = doc; PV.on = true; PV.zoom = store.get('pdfzoom.' + m.id, 1);
  const p1 = await doc.getPage(1); const vp1 = p1.getViewport({ scale: 1 }); const ratio = vp1.height / vp1.width;
  M.innerHTML = `<div class="row" style="position:sticky;top:64px;z-index:5;background:var(--bg);padding:4px 0"><span id="pgn" class="chip" style="display:inline-flex;align-items:center">ص ١ / ${AN(doc.numPages)}</span><input type="search" inputmode="numeric" id="pgo" placeholder="اذهب إلى صفحة" style="width:9em;flex:none"><button class="chip" id="ocrB">انسخ نص الصفحة</button></div>
   <div id="pdfv" style="overflow-x:auto"><div id="pdfin" style="margin:0 auto"></div></div><div id="ocrBox"></div>`;
  const inner = $('#pdfin'); const W = () => Math.min(M.clientWidth, 1000) * PV.zoom;
  inner.innerHTML = Array.from({ length: doc.numPages }, (_, i) => `<div class="pp" data-p="${i + 1}" style="position:relative;margin:0 auto 8px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.2)"><span style="position:absolute;inset:auto 6px 4px auto;color:#999;font-size:12px">${AN(i + 1)}</span></div>`).join('');
  const size = () => { inner.style.width = W() + 'px'; for (const d of inner.children) { d.style.width = W() + 'px'; d.style.height = W() * ratio + 'px' } };
  size();
  const rendered = new Map();
  const render = async d => {
    const n = +d.dataset.p; if (rendered.get(n) === PV.zoom) return; rendered.set(n, PV.zoom);
    try { const page = await doc.getPage(n); const vp = page.getViewport({ scale: 1 }); const s = W() / vp.width * Math.min(2, devicePixelRatio || 1); const v2 = page.getViewport({ scale: s });
      const cv = document.createElement('canvas'); cv.width = v2.width; cv.height = v2.height; cv.style.cssText = 'width:100%;height:100%;display:block';
      await page.render({ canvasContext: cv.getContext('2d'), viewport: v2 }).promise; const old = d.querySelector('canvas'); if (old) old.remove(); d.prepend(cv) } catch (e) { rendered.delete(n) }
  };
  const vis = new Set();
  PV.obs = new IntersectionObserver(es => { for (const e of es) { const d = e.target, n = +d.dataset.p; if (e.isIntersecting) { vis.add(n); render(d) } else { vis.delete(n); if (rendered.has(n) && Math.abs(n - cur()) > 4) { const c = d.querySelector('canvas'); if (c) c.remove(); rendered.delete(n) } } } }, { rootMargin: '800px 0px' });
  for (const d of inner.children) PV.obs.observe(d);
  const cur = () => { let best = 1, bd = 1e9; for (const d of inner.children) { const r = d.getBoundingClientRect(); const dd = Math.abs(r.top - 90); if (r.bottom > 90 && dd < bd) { bd = dd; best = +d.dataset.p } if (r.top > innerHeight) break } return best };
  const goPage = n => { const d = inner.children[Math.max(1, Math.min(doc.numPages, n)) - 1]; if (d) scrollTo(0, d.getBoundingClientRect().top + scrollY - 110) };
  PV.tick = setInterval(() => { if (!$('#pgn')) return; const c = cur(); $('#pgn').textContent = `ص ${AN(c)} / ${AN(doc.numPages)}`; const pos = store.get('pdfpos', {}); if (pos[m.id] !== c) { pos[m.id] = c; store.set('pdfpos', pos) } }, 1200);
  PV.zoomTo = (z, live) => { z = Math.max(0.6, Math.min(4, z)); const c = cur(); PV.zoom = z; size(); if (!live) { store.set('pdfzoom.' + m.id, z); rendered.clear(); for (const d of inner.children) { const cv = d.querySelector('canvas'); if (cv && !vis.has(+d.dataset.p)) cv.remove() } for (const n of vis) render(inner.children[n - 1]) } goPage(c) };
  $('#pgo').onchange = () => { const n = parseInt(String($('#pgo').value).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))); if (n) goPage(n); $('#pgo').value = '' };
  $('#ocrB').onclick = async () => {
    const n = cur(); const box = $('#ocrBox'); const key = `ocr/${m.id}/${n}`;
    const show = t => { box.innerHTML = `<div class="card" style="position:fixed;bottom:66px;left:8px;right:8px;max-height:48vh;overflow:auto;z-index:25;box-shadow:0 4px 18px rgba(0,0,0,.3)"><div class="src"><span>نص الصفحة ${AN(n)} (آلي، فراجعه)</span></div><div class="tx">${esc(t).replace(/\n/g, '<br>')}</div><div class="acts"><button id="ocC">نسخ</button><button id="ocX">إغلاق</button></div></div>`; $('#ocC').onclick = () => copyT(t + `\n\n[${m.t}، ص${n}]`); $('#ocX').onclick = () => box.innerHTML = '' };
    const have = await aiGet(key); if (have) return show(have);
    if (!AI.ckey) { needKeyMsg(); return }
    box.innerHTML = '<p class="note" style="position:fixed;bottom:66px;left:8px;right:8px;z-index:25;background:var(--card)">يستخرج Claude نص الصفحة…</p>';
    try {
      const page = await doc.getPage(n); const vp = page.getViewport({ scale: 1 }); const v2 = page.getViewport({ scale: 1600 / vp.width });
      const cv = document.createElement('canvas'); cv.width = v2.width; cv.height = v2.height; await page.render({ canvasContext: cv.getContext('2d'), viewport: v2 }).promise;
      const b64 = cv.toDataURL('image/jpeg', 0.85).split(',')[1];
      const r = await claude([{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }, { type: 'text', text: 'انقل النص العربي في صورة هذه الصفحة من كتاب، كما هو حرفيًّا بترتيبه، مع التشكيل إن وُجد في الصورة، بلا تعليق ولا زيادة. اجعل الحواشي بعد خط فاصل «———» إن وُجدت.' }], { task: 'ocr', book: m.id });
      await aiPut(key, r.text); show(r.text);
    } catch (e) { box.innerHTML = `<p class="note">تعذّر الاستخراج: ${esc(arErr(e))}</p>` }
  };
  $('#dock').classList.add('on');
  if (start) setTimeout(() => goPage(start), 50);
}

/* تشغيل عامل الإضافة مرة واحدة */
function importRun(msg, onp) {
  return new Promise((resolve, reject) => {
    let w; try { w = new Worker('import-worker.js') } catch (e) { reject(new Error('متصفحك لا يدعم الإضافة')); return }
    w.onmessage = ({ data: d }) => {
      if (d.type === 'progress' || d.type === 'stage') { onp && onp(d); return }
      w.terminate(); if (d.type === 'error') reject(new Error(d.msg)); else resolve(d);
    };
    w.postMessage(msg);
  });
}
/* يحمّل الجزء التالي من كتاب أضيف من الفهرس */
let MORE = null;
async function loadMore(bk, quiet) {
  if (MORE) return MORE;
  const m = metaOf(bk.id); if (!m || !m.prog || m.done) return null;
  MORE = (async () => {
    try {
      if (!quiet) toast('يجري تحميل الجزء التالي…');
      const d = await importRun({ op: 'seg', id: m.id, url: m.url, off: m.off || 0, total: m.total || 0, st: m.st || null, first: !m.off });
      updMine(m.id, { off: d.off, total: d.total || m.total, done: d.finished, st: d.st, chunks: d.chunks, sz: (m.sz || []).concat(d.sz) });
      L.delete(m.id); const nb = await loadBook(m.id); if (B && B.id === m.id) B = nb; return nb;
    } catch (e) { toast('تعذّر التحميل: ' + e.message); return null }
    finally { MORE = null }
  })();
  return MORE;
}
async function startImport(info) {
  if (IMP.busy) { toast('انتظر انتهاء الإضافة الجارية'); return }
  IMP.busy = true; const id = 'u' + Date.now().toString(36); const st = t => { const s = $('#ist'); if (s) s.textContent = t };
  const pb = $('#ipb'); if (pb) pb.hidden = false; toast('بدأت الإضافة');
  try {
    if (info.file) {
      st(`يقرأ «${info.t}»…`);
      const d = await importRun({ op: 'file', id, file: info.file }, d => { if (d.type === 'stage') st(d.msg); else { const i = $('#ipb i'); if (i) i.style.width = (d.got / d.total * 100) + '%' } });
      const mb = myBooks(); mb.push({ id, t: info.t, a: info.a, d: info.d || 0, ed: info.ed || '', src: info.src, base: 'idb:' + id, chunks: d.chunks, sz: d.sz, user: 1 }); store.set('mybooks', mb);
      await loadMeta(); st(`أُضيف «${info.t}»: ${AN(d.units)} بابًا وترجمة.`);
    } else {
      st(`يحمّل مقدمة «${info.t}»… والباقي فصلًا فصلًا عند القراءة.`);
      const mb = myBooks(); mb.push({ id, t: info.t, a: info.a, d: info.d || 0, ed: info.ed || '', src: info.src, base: 'idb:' + id, chunks: 0, sz: [], user: 1, prog: 1, url: info.url, off: 0, total: info.size || 0, done: false, st: null }); store.set('mybooks', mb);
      await idbPut(id + '/index', { index: [], chunks: 0 }); await loadMeta();
      const bk = await loadBook(id); const nb = await loadMore(bk, true);
      if (!nb) { await idbDelPrefix(id + '/'); store.set('mybooks', myBooks().filter(x => x.id !== id)); await loadMeta(); throw new Error('تعذّر جلب الكتاب') }
    }
    if (CMP.books && !CMP.books.includes(id)) CMP.books.push(id);
    toast('أُضيف الكتاب إلى مقروءاتك'); go('b-' + id);
  } catch (e) { st('تعذّرت الإضافة: ' + e.message) }
  finally { IMP.busy = false }
}

/* ===== «في Claude»: يفتح محادثة في Claude باشتراكك وموصّلاتك (دلائل، تراث، الشاملة) دون مفتاح API ===== */
const CTASKS = [
 ['ext', 'قارن بكتب أخرى', 'قارن ما في هذا النص بما في كتب التراث الأخرى التي تتناول الموضوع نفسه أو صاحب الترجمة، مستعملًا أدوات البحث في دلائل وتراث والمكتبة الشاملة. اذكر لكل كتاب: ما يتفق فيه، وما يزيده أو يخالفه، مع الجزء والصفحة والرابط، ثم خلاصة الفروق. لا تذكر إلا ما وجدته فعلًا في المصادر.'],
 ['ana', 'حلّل وخرّج', 'حلّل هذا النص: خرّج ما فيه من أحاديث وآثار مع الحكم عليها كما نصّ عليه أهل العلم في المصادر، وعرّف بالأعلام والرواة المذكورين، ووثّق الأقوال المنسوبة من مصادرها، مستعملًا أدوات دلائل وتراث والمكتبة الشاملة، مع العزو والروابط.'],
 ['sum', 'لخّص', 'لخّص هذا النص في نقاط موجزة ملتزمًا بما فيه وحده، ثم اذكر أبرز الأعلام والأماكن والسنين.'],
 ['tk', 'شكّل', 'شكّل هذا النص تشكيلًا تامًّا دون تغيير أي حرف، وأعده كما هو بالحركات.'],
];
async function claudeMenu(bk, u, pre) {
  const e = bk.BYU.get(u); const box = document.getElementById('ai-' + u); if (!e || !box) return;
  const old = box.querySelector('.cmenu'); if (old) { old.remove(); return }
  const text = (await unitParas(bk, e)).map(x => x[1]).join('\n');
  box.insertAdjacentHTML('afterbegin', `<div class="cmenu inst">${hasKey() ? `<b>في التطبيق</b><p>تُحفظ النتيجة هنا مع الفصل.</p><div class="chips aibar" data-u="${u}"><button class="chip" data-ai="tk">شكّل</button><button class="chip" data-ai="sum">لخّص</button><button class="chip" data-ai="ext">قارن بكتب خارج التطبيق</button></div>` : ''}<b>في Claude ↗</b><p>يفتح محادثة جديدة في Claude باشتراكك، فيستعمل موصّلاتك (دلائل وتراث والشاملة) بلا مفتاح ولا رصيد.${text.length > 1200 ? ' يُرسل مع الرابط أول النص وموضعه في الكتاب، فإن أردت النص كله فاضغط «انسخ الطلب» والصقه في Claude.' : ''}</p><div class="chips">${CTASKS.map(([k, t]) => `<a class="chip" target="_blank" rel="noopener" data-ct="${k}" ${pre === k ? 'aria-pressed="true"' : ''}>${t}</a>`).join('')}<button class="chip" data-cc>انسخ الطلب</button></div><details class="cproj"><summary>${store.get('cproj', '') ? '✓ تُجمع في مشروعك في Claude' : 'اجمع هذه المحادثات في مشروع واحد'}</summary><p>بعد الربط: تضغط المهمة فيُنسخ الطلب ويُفتح مشروعك، فتلصقه في خانة الكتابة وترسله. فيبقى كل شيء داخل المشروع، ولا تُنشأ محادثات جديدة في قائمتك.</p><p>اضغط «فعّل دون رابط»: فيُنسخ الطلب ويُفتح Projects في Claude، فتختار «مقروءات» وتلصق. وإن كان عندك رابط المشروع نفسه (يحوي /project/) فالصقه واحفظه ليُفتح المشروع مباشرة.</p><label class="fld"><input id="cprojIn" dir="ltr" placeholder="https://claude.ai/project/…" value="${esc(store.get('cproj', '') && store.get('cproj', '') !== 'list' ? 'https://claude.ai/project/' + store.get('cproj', '') : '')}"></label><div class="chips"><button class="chip" data-cpl>فعّل دون رابط</button><button class="chip" data-cps>احفظ الرابط</button>${store.get('cproj', '') ? '<button class="chip" data-cpx>ألغِ الربط</button>' : ''}</div></details></div>`);
  const m = box.querySelector('.cmenu');
  const build = (k, full) => { const t = CTASKS.find(x => x[0] === k) || CTASKS[0]; const ref = refTxt(bk, u); const cap = full ? 30000 : 1200;
    const body = text.length > cap ? text.slice(0, cap) + ' …' : text;
    return `${t[2]}\n\nالمصدر: «${bk.m.t}» لـ${bk.m.a}${bk.m.ed ? '، ' + bk.m.ed : ''}${ref ? '، ' + ref : ''}. ${e.k === 'b' ? 'الترجمة' : 'الفصل'}: «${e.t}».\n\nالنص:\n${body}` };
  const pj = store.get('cproj', '');
  m.querySelectorAll('[data-ct]').forEach(x => {
    if (!pj) { x.href = 'https://claude.ai/new?q=' + encodeURIComponent(build(x.dataset.ct)); return }
    x.href = pj === 'list' ? 'https://claude.ai/projects' : 'https://claude.ai/project/' + pj;
    x.addEventListener('click', () => { copyT(build(x.dataset.ct, true)); toast('نُسخ الطلب — الصقه في مشروع «مقروءات» وأرسله') });
  });
  m.querySelector('[data-cps]').onclick = () => { const v = (m.querySelector('#cprojIn').value.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0]; if (!v) { toast('الرابط ليس رابط مشروع — استعمل «فعّل دون رابط»'); return } store.set('cproj', v.toLowerCase()); toast('حُفظ المشروع'); m.remove(); claudeMenu(bk, u, pre) };
  m.querySelector('[data-cpl]').onclick = () => { store.set('cproj', 'list'); toast('فُعّل — تُفتح قائمة مشاريعك'); m.remove(); claudeMenu(bk, u, pre) };
  const cx = m.querySelector('[data-cpx]'); if (cx) cx.onclick = () => { store.set('cproj', ''); toast('أُلغي الربط'); m.remove(); claudeMenu(bk, u, pre) };
  m.querySelector('[data-cc]').onclick = () => copyT(build(pre || 'ext', true));
}

/* ===== الذكاء الاصطناعي: التشكيل والتلخيص والمقارنة بكتب خارج التطبيق ===== */
const AI = Object.assign({ prov: 'claude', ckey: '', cmodel: 'claude-sonnet-5-5', key: '', model: 'gemini-3.8-flash', fallback: true, autoTk: false, autoSum: false, show: true }, store.get('ai', {}));
const hasKey = () => !!(AI.prov === 'claude' ? AI.ckey : AI.key) || (AI.fallback && !!(AI.ckey || AI.key));
const LITE = 'gemini-3.5-flash-lite';
async function aiGet(k) { try { return await idbGet(k) } catch (e) { return null } }
async function aiPut(k, v) { try { await idbPut(k, v) } catch (e) { } }
async function gemini(prompt, { json = false, search = false } = {}) {
  if (!AI.key) throw new Error('nokey');
  const tools = search ? [{ google_search: {} }, { url_context: {} }] : null;
  const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2 } };
  if (json) body.generationConfig.responseMimeType = 'application/json';
  if (tools) body.tools = tools;
  let last;
  for (const M of [...new Set([AI.model || 'gemini-3.8-flash', LITE])]) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(M)}:generateContent?key=${encodeURIComponent(AI.key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { last = new Error((j.error && j.error.message) || ('HTTP ' + r.status)); if ([400, 401, 403].includes(r.status) && !/model/i.test(last.message)) throw last; continue }
      const cand = (j.candidates || [])[0] || {};
      return { text: ((cand.content || {}).parts || []).map(p => p.text || '').join(''), grounding: cand.groundingMetadata || null };
    } catch (e) { last = e; if (/API key|PERMISSION|401|403/.test(String(e.message))) break }
  }
  throw last || new Error('تعذّر الاتصال');
}
/* Claude من المتصفح مباشرة، بمفتاح المستخدم */
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function claude(prompt, opt = {}) {
  const { json = false, search = false } = opt;
  if (!AI.ckey) throw new Error('nokey');
  const body = { model: AI.cmodel || 'claude-sonnet-5-5', max_tokens: search ? 8000 : 16000, messages: [{ role: 'user', content: Array.isArray(prompt) ? prompt : prompt + (json ? '\n\nأعد JSON صحيحًا فقط، بلا أي كلام قبله أو بعده.' : '') }] };
  if (search) body.tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6 }, { type: 'web_fetch_20250910', name: 'web_fetch', max_uses: 4 }];
  let last;
  for (let t = 0; t < 4; t++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': AI.ckey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      logUsage(body.model, j.usage || {}, opt);
      const blocks = j.content || []; const src = [];
      for (const b of blocks) {
        if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const x of b.content) if (x.url) src.push({ t: x.title || x.url, u: x.url });
        if (b.type === 'text' && Array.isArray(b.citations)) for (const c of b.citations) if (c.url) src.push({ t: c.title || c.url, u: c.url });
      }
      const seen = new Set();
      return { text: blocks.filter(b => b.type === 'text').map(b => b.text).join(''), src: src.filter(x => !seen.has(x.u) && seen.add(x.u)) };
    }
    const msg = (j.error && j.error.message) || ('HTTP ' + r.status); last = new Error(msg); last.status = r.status;
    if ([429, 500, 502, 503, 529].includes(r.status)) { await sleep((+r.headers.get('retry-after') || 2 ** t * 3) * 1000); continue }
    break;
  }
  throw last;
}
/* ===== مراقبة رصيد Claude: يُسجَّل استهلاك كل طلب ويُحسب ثمنه التقديري ===== */
const PRICES = [['fable', 8, 40], ['opus', 4, 20], ['sonnet', 2, 10], ['haiku', 0.1, 0.5]];   // دولار لكل مليون رمز (إدخال، إخراج)
const SEARCH_PRICE = 0.01;                                                                       // دولار لكل بحث
function priceOf(model) { const p = store.get('prices', {}); if (p[model]) return p[model]; const d = PRICES.find(x => String(model).includes(x[0])) || PRICES[2]; return [d[1], d[2]] }
function costOf(u) { const [pi, po] = priceOf(u.m); return (u.i * pi + u.cw * pi * 1.25 + u.cr * pi * 0.1 + u.o * po) / 1e6 + u.s * SEARCH_PRICE }
function logUsage(model, us, opt) {
  const u = { t: Date.now(), m: model, k: opt.task || 'test', b: opt.book || '', i: us.input_tokens || 0, o: us.output_tokens || 0, cw: us.cache_creation_input_tokens || 0, cr: us.cache_read_input_tokens || 0, s: (us.server_tool_use || {}).web_search_requests || 0 };
  u.c = +costOf(u).toFixed(5);
  const L0 = store.get('usage', []); L0.push(u); store.set('usage', L0.slice(-3000));
  const rem = remaining(); const th = store.get('lowbal', 2);
  if (rem != null && rem < th) toast(rem <= 0 ? 'الرصيد التقديري لـClaude نفد؛ اشحن الحساب' : `تنبيه: الرصيد التقديري لـClaude نحو ${usd(rem)}`);
}
function remaining() { const b = store.get('balance', null); if (!b) return null; return b.amount - store.get('usage', []).filter(u => u.t > b.at).reduce((x, u) => x + u.c, 0) }
const usd = n => '$' + AN((Math.round(n * 100) / 100).toFixed(2));
const TASKN = { tk: 'التشكيل', sum: 'التلخيص', ext: 'المقارنة بكتب خارج التطبيق', url: 'جلب نص صفحة', ocr: 'نص صفحات PDF', test: 'التجربة' };
V.usage = () => {
  setTitle('رصيد Claude');
  const U = store.get('usage', []), b = store.get('balance', null), rem = remaining(), th = store.get('lowbal', 2);
  const now = Date.now(), day = 864e5, sum = f => U.filter(f).reduce((x, u) => x + u.c, 0);
  const since = b ? sum(u => u.t > b.at) : 0;
  const byTask = Object.keys(TASKN).map(k => [k, sum(u => u.k === k), U.filter(u => u.k === k).length]).filter(x => x[2]);
  const mx = Math.max(0.0001, ...byTask.map(x => x[1]));
  M.innerHTML = `<h2 class="sec">رصيد Claude</h2>
  <section class="hero" style="margin:0 0 14px;border-radius:14px"><div><p>الرصيد التقديري المتبقي</p><h2 style="font-size:52px">${rem == null ? '—' : usd(rem)}</h2>
   <p>${b ? `من ${usd(b.amount)} أدخلتها في ${new Date(b.at).toLocaleDateString('ar-SA-u-ca-gregory')}، وصُرف منها نحو ${usd(since)}` : 'أدخل رصيدك الحالي أدناه ليحسب التطبيق ما يبقى منه.'}</p></div></section>
  ${rem != null && rem < th ? `<p class="inst"><b>${rem <= 0 ? 'نفد الرصيد التقديري' : 'الرصيد قارب النفاد'}</b> — اشحن الحساب من صفحة الفوترة.</p>` : ''}
  <div class="grp">الرصيد الحالي كما في حسابك</div>
  <p class="note">لا تتيح Anthropic قراءة الرصيد من التطبيق، فانظره في صفحة الفوترة ثم أدخله هنا، ويطرح التطبيق منه ثمن كل طلب يرسله: <a href="https://platform.claude.com/settings/billing" target="_blank" rel="noopener">https://platform.claude.com/settings/billing</a></p>
  <div class="row"><input type="search" inputmode="decimal" id="bal" placeholder="مثال: 20.00" value="${b ? b.amount : ''}"><button class="more" style="margin:0" id="balS">احفظ الرصيد</button></div>
  <div class="row"><label class="ck">نبّهني إذا قلّ عن $<input type="search" inputmode="decimal" id="th" value="${th}" style="width:5em;min-height:36px"></label></div>
  <div class="grp">الاستهلاك</div>
  <div class="bars"><div><span>اليوم</span><i style="width:100%;background:none"></i><small>${usd(sum(u => u.t > now - day))}</small></div><div><span>آخر ٧ أيام</span><i style="width:100%;background:none"></i><small>${usd(sum(u => u.t > now - 7 * day))}</small></div><div><span>آخر ٣٠ يومًا</span><i style="width:100%;background:none"></i><small>${usd(sum(u => u.t > now - 30 * day))}</small></div></div>
  ${byTask.length ? `<p class="lead" style="margin:4px 0">حسب العمل:</p><div class="bars">${byTask.map(([k, c, n]) => `<div><span>${TASKN[k]} <small>(${AN(n)})</small></span><i style="width:${c / mx * 100}%"></i><small>${usd(c)}</small></div>`).join('')}</div>` : '<p class="lead">لم يُرسل طلب إلى Claude بعد.</p>'}
  ${U.length ? `<details><summary class="grp">آخر الطلبات</summary><ul class="list">${U.slice(-40).reverse().map(u => `<li style="padding:6px 0;font-size:max(16px,calc(var(--fs) * .7))">${new Date(u.t).toLocaleString('ar-SA-u-ca-gregory', { dateStyle: 'short', timeStyle: 'short' })} — ${TASKN[u.k] || u.k}${u.b && metaOf(u.b) ? ' في «' + esc(metaOf(u.b).s || metaOf(u.b).t) + '»' : ''} — ${AN(u.i + u.cr + u.cw)} رمز إدخال و${AN(u.o)} إخراج${u.s ? ' و' + AN(u.s) + ' بحث' : ''} — ${usd(u.c)}</li>`).join('')}</ul></details>` : ''}
  <p class="note">الثمن تقديري بأسعار Anthropic المعلنة: Sonnet ‏٢ دولار لكل مليون رمز إدخال و١٠ للإخراج، وOpus ‏٤ و٢٠، وHaiku ‏٠٫١ و٠٫٥، والبحث في الإنترنت ١٠ دولارات لكل ألف بحث. وقد يختلف قليلًا عما في حسابك، فطابِقه بالفوترة بين حين وآخر.</p>
  <div class="grp">الفاتورة الفعلية من حسابك (اختياري)</div>
  <p class="note">بمفتاح إدارة (يبدأ بـ sk-ant-admin) يجلب التطبيق تكلفة آخر ٣٠ يومًا من Anthropic نفسها. ولا يُنشأ مفتاح الإدارة إلا بعد إعداد منظمة في الحساب: <a href="https://platform.claude.com/settings/organization" target="_blank" rel="noopener">https://platform.claude.com/settings/organization</a></p>
  <div class="row"><input type="password" id="adk" autocomplete="off" placeholder="sk-ant-admin…" value="${esc(store.get('adminkey', ''))}"><button class="chip" id="adGo">اجلب التكلفة الفعلية</button></div><p class="lead" id="adOut"></p>
  <div class="row"><button class="chip" id="clr">امسح سجل الاستهلاك</button></div>`;
  $('#balS').onclick = () => { const v = parseFloat(String($('#bal').value).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace('٫', '.')); if (!(v >= 0)) { toast('اكتب رقمًا'); return } store.set('balance', { amount: v, at: Date.now() }); toast('حُفظ الرصيد'); V.usage() };
  $('#th').onchange = () => { const v = parseFloat($('#th').value); if (v >= 0) store.set('lowbal', v) };
  $('#clr').onclick = () => { if ($('#clr').dataset.sure !== '1') { $('#clr').dataset.sure = '1'; $('#clr').textContent = 'اضغط للتأكيد'; return } store.set('usage', []); V.usage() };
  $('#adGo').onclick = async () => {
    const k = $('#adk').value.trim(); store.set('adminkey', k); if (!k) return; $('#adOut').textContent = 'يجلب…';
    try {
      const end = new Date(), start = new Date(Date.now() - 30 * 864e5); let total = 0, page = null;
      for (let n = 0; n < 5; n++) {
        const r = await fetch(`https://api.anthropic.com/v1/organizations/cost_report?starting_at=${start.toISOString().slice(0, 10)}T00:00:00Z&ending_at=${end.toISOString().slice(0, 19)}Z&bucket_width=1d${page ? '&page=' + encodeURIComponent(page) : ''}`, { headers: { 'x-api-key': k, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' } });
        const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || r.status);
        for (const bk of j.data || []) for (const x of bk.results || []) total += parseFloat(x.amount || 0);
        if (!j.has_more) break; page = j.next_page;
      }
      $('#adOut').textContent = `تكلفة آخر ٣٠ يومًا في حسابك: ${usd(total / 100)}`;
    } catch (e) { $('#adOut').textContent = 'تعذّر الجلب: ' + arErr(e) + '. وقد لا تسمح Anthropic بهذا الطلب من المتصفح؛ فالمعتمد حينئذٍ صفحة الفوترة.' }
  };
};

/* يختار المزوّد، ويعيد المحاولة بالآخر عند التعذّر إن وُجد مفتاحه */
async function ai(prompt, opt = {}) {
  const order = AI.prov === 'gemini' ? ['gemini', 'claude'] : ['claude', 'gemini'];
  const use = order.filter((p, i) => i === 0 || AI.fallback).filter(p => p === 'claude' ? AI.ckey : AI.key);
  if (!use.length) throw new Error('nokey');
  let last;
  for (const p of use) {
    try { const r = p === 'claude' ? await claude(prompt, opt) : await gemini(prompt, opt); if (p === 'gemini') r.src = ((r.grounding || {}).groundingChunks || []).map(c => c.web).filter(Boolean).map(w => ({ t: w.title || w.uri, u: w.uri })); r.by = p; return r }
    catch (e) { last = e }
  }
  throw new Error(arErr(last));
}
function arErr(e) {
  const m = String(e && e.message || e);
  if (m === 'nokey') return m;
  if (/credit balance|billing/i.test(m)) return 'رصيد حساب Claude لا يكفي؛ اشحنه من صفحة الفوترة في Claude Console';
  if (/quota|rate.?limit|exceeded|RESOURCE_EXHAUSTED|429/i.test(m)) return 'انتهت حصة الاستعمال المتاحة لهذا المفتاح، فأعد بعد قليل أو فعّل الدفع لحساب الواجهة البرمجية';
  if (/invalid x-api-key|API key not valid|authentication|401|403/i.test(m)) return 'المفتاح غير صحيح، فراجعه في الإعدادات';
  if (/overloaded|529/i.test(m)) return 'الخدمة مزدحمة الآن، فأعد بعد قليل';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'تعذّر الاتصال، فتحقق من الإنترنت';
  return m;
}
const bare = s => norm(String(s).replace(/ٱ/g, 'ا')).replace(/[\s\u200c\u200f]+/g, '');
function parseJSON(t) { try { return JSON.parse(t) } catch (e) { const m = String(t).match(/\{[\s\S]*\}/); if (m) try { return JSON.parse(m[0]) } catch (x) { } } return null }
async function unitParas(bk, e) { const arr = await chunk(bk, e.c); const out = []; for (let o = e.f; o < e.l; o++) if (arr[o]) out.push([o, arr[o][0]]); return out }
const AQ = []; let aiBusy = false;
function aiQueue(job) { AQ.push(job); if (!aiBusy) aiNext() }
async function aiNext() { const j = AQ.shift(); if (!j) { aiBusy = false; return } aiBusy = true; try { await j() } catch (e) { } aiNext() }
function needKeyMsg() { toast('ضع مفتاح Claude أو Gemini في الإعدادات أولًا'); setTimeout(() => go('settings'), 900) }
async function aiRun(bk, u, kind, btn, quiet) {
  if (!hasKey()) { if (!quiet) needKeyMsg(); return }
  const e = bk.BYU.get(u); if (!e) return; const box = document.getElementById('ai-' + u);
  if (kind === 'tk') return aiQueue(() => doTashkeel(bk, e, btn, quiet));
  if (kind === 'sum') { const s = await aiGet(`ai/${bk.id}/${u}/sum`); if (s && !quiet) { showSum(box, s, bk, u, true); return } if (s) return; return aiQueue(() => doSummary(bk, e, box, quiet)) }
  if (kind === 'ext') { const s = await aiGet(`ai/${bk.id}/${u}/ext`); if (s) { showExt(box, s, bk, u); return } return aiQueue(() => doExternal(bk, e, box)) }
}
async function doTashkeel(bk, e, btn, quiet) {
  const key = `tk/${bk.id}/${e.i}`; const done = (await aiGet(key)) || {};
  const ps = (await unitParas(bk, e)).filter(([o]) => !done[o]); if (!ps.length) { if (!quiet) toast('مشكول من قبل'); return }
  const groups = []; let g = [], n = 0;
  for (const p of ps) { if (g.length && n + p[1].length > 3000) { groups.push(g); g = []; n = 0 } g.push(p); n += p[1].length } if (g.length) groups.push(g);
  let ok = 0, bad = 0, k = 0;
  for (const gr of groups) {
    k++; if (btn) btn.textContent = `يشكّل… ${AN(k)}/${AN(groups.length)}`;
    try {
      const r = await ai('شكّل النصوص العربية الآتية تشكيلًا تامًّا صحيحًا على قواعد العربية وضبط الأعلام المعروف، كما تُضبط كتب التراث المحققة.\nالشرط: لا تغيّر أي حرف، ولا تحذف شيئًا ولا تضف شيئًا، ولا تغيّر الترقيم ولا الأقواس ولا الرموز؛ أضف الحركات فقط.\nأعد JSON بالصورة {"p":[...]} فيه النصوص بالعدد نفسه والترتيب نفسه.\n\n' + JSON.stringify(gr.map(x => x[1])), { json: true, task: 'tk', book: bk.id });
      const j = parseJSON(r.text); const arr = j && Array.isArray(j.p) ? j.p : [];
      gr.forEach(([o, t], i) => { const v = arr[i]; if (typeof v === 'string' && bare(v) === bare(t)) { done[o] = v; ok++ } else bad++ });
      await aiPut(key, done);
    } catch (x) { if (x.message === 'nokey') return needKeyMsg(); toast('تعذّر التشكيل: ' + x.message); break }
  }
  if (!quiet || ok) toast(bad ? `شُكّل ${AN(ok)} فقرة، وتُرك ${AN(bad)} على أصله لاختلاف في الحروف` : `شُكّلت ${AN(ok)} فقرة`);
  rerenderUnit(bk, e);
}
async function rerenderUnit(bk, e) { const s = document.getElementById('u' + e.i); if (!s) return; try { s.outerHTML = await renderUnit(bk, e); aiFill(bk) } catch (x) { } }
async function doSummary(bk, e, box, quiet) {
  if (box) box.innerHTML = '<p class="note">يلخّص…</p>';
  let text = (await unitParas(bk, e)).map(x => x[1]).join('\n'); if (text.length > 120000) text = text.slice(0, 120000);
  try {
    const r = await ai(`لخّص هذا ${e.k === 'b' ? 'الترجمة' : 'الفصل'} بعنوان «${e.t}» من كتاب «${bk.m.t}» لـ${bk.m.a}.\nاكتب نقاطًا موجزة (من ٣ إلى ١٠ بحسب طول النص) بعربية فصيحة، ملتزمًا بما في النص وحده، بلا زيادة ولا حكم من عندك، وانسب كل قول إلى قائله كما في النص.\nثم اذكر أبرز الأعلام والأماكن والسنين المذكورة.\nأعد JSON: {"points":["..."],"names":"..."}\n\nالنص:\n${text}`, { json: true, task: 'sum', book: bk.id });
    const j = parseJSON(r.text); if (!j || !j.points) throw new Error('رد غير مفهوم');
    const s = { points: j.points, names: j.names || '', at: Date.now() }; await aiPut(`ai/${bk.id}/${e.i}/sum`, s);
    const b2 = document.getElementById('ai-' + e.i); if (b2) showSum(b2, s, bk, e.i, true);
  } catch (x) { if (x.message === 'nokey') return needKeyMsg(); const b2 = document.getElementById('ai-' + e.i); if (b2) b2.innerHTML = `<p class="note">تعذّر التلخيص: ${esc(x.message)}</p>` }
}
function showSum(box, s, bk, u, open) {
  if (!box) return; const old = box.querySelector('.sum'); if (old) { if (!open) old.remove(); return }
  box.insertAdjacentHTML('afterbegin', `<details class="sum" open><summary>التلخيص (آلي)</summary><ul>${s.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>${s.names ? `<p class="note">${esc(s.names)}</p>` : ''}<button class="chip" data-redo="sum">أعد التلخيص</button></details>`);
  box.querySelector('[data-redo]').onclick = async () => { await aiPut(`ai/${bk.id}/${u}/sum`, null); box.querySelector('.sum').remove(); aiRun(bk, u, 'sum') };
}
async function doExternal(bk, e, box) {
  if (box) box.insertAdjacentHTML('beforeend', '<p class="note" id="extw">يبحث في كتب الشاملة وتراث ويقارن… قد يستغرق دقيقة.</p>');
  const head = (await unitParas(bk, e)).map(x => x[1]).join('\n').slice(0, 2500);
  const sum = await aiGet(`ai/${bk.id}/${e.i}/sum`);
  const q = e.k === 'b' ? shortName(e.t) : e.t;
  try {
    const r = await ai(`هذا ${e.k === 'b' ? 'ترجمة' : 'فصل'} بعنوان «${e.t}» من كتاب «${bk.m.t}» لـ${bk.m.a}.\nأوله:\n«${head}»\n${sum ? 'وخلاصته: ' + sum.points.join('؛ ') + '\n' : ''}
المطلوب: قارن ما فيه بما في كتب التراث الأخرى (غير هذا الكتاب) التي تتناول ${e.k === 'b' ? 'صاحب الترجمة' : 'الموضوع نفسه'}، مستعينًا بالبحث في المكتبة الشاملة (shamela.ws) وتطبيق تراث (turath.io). ويمكنك قراءة نتائج البحث في تراث من هذا الرابط: https://api.turath.io/search?q=${encodeURIComponent(q)}&ver=3
اكتب نقاطًا، كل نقطة تبدأ باسم الكتاب ومؤلفه، ثم ما يتفق فيه مع هذا النص، وما يزيده عليه أو يخالفه فيه، باختصار، مع رابط الموضع إن وجدته.
ثم سطرًا أخيرًا بعنوان «الخلاصة» يبين أهم الفروق.
لا تذكر كتابًا ولا نقلًا لم تجده فعلًا في البحث، ولا تنسب إلى أحد قولًا لم تره. واكتب بالعربية.`, { search: true, task: 'ext', book: bk.id });
    const src = r.src || [];
    const s = { text: r.text, src, at: Date.now() }; await aiPut(`ai/${bk.id}/${e.i}/ext`, s);
    const b2 = document.getElementById('ai-' + e.i); if (b2) { const w = b2.querySelector('#extw'); if (w) w.remove(); showExt(b2, s, bk, e.i) }
  } catch (x) { if (x.message === 'nokey') return needKeyMsg(); const b2 = document.getElementById('ai-' + e.i); if (b2) { const w = b2.querySelector('#extw'); if (w) w.textContent = 'تعذّرت المقارنة: ' + x.message } }
}
function linkify(t) { return esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(https?:\/\/[^\s<)\]]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>').replace(/\n/g, '<br>') }
function showExt(box, s, bk, u) {
  if (!box) return; const old = box.querySelector('.ext'); if (old) { old.remove(); return }
  box.insertAdjacentHTML('beforeend', `<details class="ext" open><summary>المقارنة بكتب خارج التطبيق (آلية، فراجع المصادر)</summary><div class="ex">${linkify(s.text)}</div>${s.src.length ? `<p class="note">المصادر:</p><ul>${s.src.slice(0, 12).map(x => `<li><a href="${esc(x.u)}" target="_blank" rel="noopener">${esc(x.t)}</a></li>`).join('')}</ul>` : ''}<button class="chip" data-redo="ext">أعد المقارنة</button></details>`);
  box.querySelector('.ext [data-redo]').onclick = async () => { await aiPut(`ai/${bk.id}/${u}/ext`, null); box.querySelector('.ext').remove(); aiRun(bk, u, 'ext') };
}
/* يعرض ما حُفظ من تلخيص ومقارنة، ويشغّل التشكيل والتلخيص التلقائي للفصول الظاهرة */
let aiObs = null;
async function aiFill(bk) {
  for (const s of document.querySelectorAll('#rd section.u:not([data-filled])')) {
    s.dataset.filled = '1'; const u = +s.dataset.u; const box = document.getElementById('ai-' + u); if (!box) continue;
    const sm = await aiGet(`ai/${bk.id}/${u}/sum`); if (sm) showSum(box, sm, bk, u, true);
    const ex = await aiGet(`ai/${bk.id}/${u}/ext`); if (ex) showExt(box, ex, bk, u);
  }
}
function aiWatch() {
  const bk = rd.bk; if (!bk || !$('#rd')) return; aiFill(bk);
  if (!hasKey() || !(AI.autoTk || AI.autoSum) || !('IntersectionObserver' in window)) return;
  if (!aiObs) aiObs = new IntersectionObserver(ents => { for (const en of ents) { if (!en.isIntersecting) continue; const s = en.target; aiObs.unobserve(s); const u = +s.dataset.u, b = rd.bk; if (!b) continue; const e = b.BYU.get(u); if (!e || e.l <= e.f) continue;
    if (AI.autoSum) aiRun(b, u, 'sum', null, true);
    if (AI.autoTk) { const btn = s.querySelector('[data-ai="tk"]'); if (btn && btn.textContent === 'شكّل') aiRun(b, u, 'tk', btn, true) } } }, { rootMargin: '200px' });
  for (const s of document.querySelectorAll('#rd section.u:not([data-obs])')) { s.dataset.obs = '1'; aiObs.observe(s) }
}
V.settings = () => {
  setTitle('الإعدادات');
  M.innerHTML = `<h2 class="sec">الإعدادات</h2>
  <p class="lead">التشكيل والتلخيص والمقارنة بكتب خارج التطبيق تعمل بمفتاحك أنت في Claude أو Gemini، ويُحفظ المفتاح في هذا الجهاز وحده.</p>
  <label class="fld">المزوّد الأول<select id="gp" style="width:100%"><option value="claude">Claude (من Anthropic)</option><option value="gemini">Gemini (من Google)</option></select></label>
  <div class="grp">Claude</div>
  <label class="fld">مفتاح Claude API<input id="ck" type="password" autocomplete="off" value="${esc(AI.ckey)}" placeholder="يبدأ بـ sk-ant-"></label>
  <p class="note">المفتاح من: <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">https://platform.claude.com/settings/keys</a><br>والرصيد يُشحن من: <a href="https://platform.claude.com/settings/billing" target="_blank" rel="noopener">https://platform.claude.com/settings/billing</a><br>اشتراك Claude في التطبيق (Pro أو Max) لا يشمل الواجهة البرمجية؛ لها رصيد مستقل مدفوع مسبقًا.</p>
  <label class="fld">نموذج Claude<input id="cm" value="${esc(AI.cmodel)}"></label>
  <button class="chip" data-gou="usage">رصيد Claude واستهلاكه ←</button>
  <div class="grp">Gemini</div>
  <label class="fld">مفتاح Gemini API<input id="gk" type="password" autocomplete="off" value="${esc(AI.key)}" placeholder="الصق المفتاح هنا"></label>
  <p class="note">المفتاح من: <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">https://aistudio.google.com/apikey</a><br>والاشتراك في تطبيق Gemini لا يشمل الواجهة البرمجية؛ فعّل الدفع للمشروع من: <a href="https://aistudio.google.com/usage" target="_blank" rel="noopener">https://aistudio.google.com/usage</a></p>
  <label class="fld">نموذج Gemini<input id="gm" value="${esc(AI.model)}"></label>
  <div class="chips" style="flex-direction:column;align-items:flex-start">
   <label class="ck"><input type="checkbox" id="gf" ${AI.fallback ? 'checked' : ''}>إن تعذّر المزوّد الأول فاستعمل الآخر (إن وُضع مفتاحه)</label>
   <label class="ck"><input type="checkbox" id="gs" ${AI.show ? 'checked' : ''}>أظهر النص مشكولًا حيث شُكّل</label>
   <label class="ck"><input type="checkbox" id="gt" ${AI.autoTk ? 'checked' : ''}>شكّل تلقائيًّا كل فصل يظهر لي في القراءة</label>
   <label class="ck"><input type="checkbox" id="gsum" ${AI.autoSum ? 'checked' : ''}>لخّص تلقائيًّا كل فصل يظهر لي في القراءة</label>
  </div>
  <div class="row"><button class="more" style="margin:0" id="gsave">حفظ</button><button class="chip" id="gtest">جرّب</button></div><p class="lead" id="gst"></p>
  <p class="note">المقارنة بكتب خارج التطبيق تكون بطلب منك فقط، لأنها تبحث في الإنترنت. والتشكيل يُقبل فقط إذا طابقت حروفه النص الأصلي حرفًا بحرف، وإلا بقيت الفقرة على أصلها.</p>`;
  $('#gp').value = AI.prov; M.querySelector('[data-gou]').onclick = () => go('usage');
  const save = () => { AI.prov = $('#gp').value; AI.ckey = $('#ck').value.trim(); AI.cmodel = $('#cm').value.trim() || 'claude-sonnet-5-5'; AI.key = $('#gk').value.trim(); AI.model = $('#gm').value.trim() || 'gemini-3.8-flash'; AI.fallback = $('#gf').checked; AI.show = $('#gs').checked; AI.autoTk = $('#gt').checked; AI.autoSum = $('#gsum').checked; store.set('ai', AI) };
  $('#gsave').onclick = () => { save(); toast('حُفظت الإعدادات') };
  $('#gtest').onclick = async () => { save(); const out = []; $('#gst').textContent = 'يجرّب…';
    for (const p of ['claude', 'gemini']) { if (!(p === 'claude' ? AI.ckey : AI.key)) continue; try { const r = p === 'claude' ? await claude('شكّل هذه الجملة فقط: قال الذهبي رحمه الله') : await gemini('شكّل هذه الجملة فقط: قال الذهبي رحمه الله'); out.push((p === 'claude' ? 'Claude' : 'Gemini') + ' يعمل: ' + r.text.slice(0, 60)) } catch (e) { out.push((p === 'claude' ? 'Claude' : 'Gemini') + ' لم ينجح: ' + arErr(e)) } }
    $('#gst').textContent = out.length ? out.join(' — ') : 'لم تضع مفتاحًا.' };
};

/* ===== المفضلة وعن التطبيق ===== */
V.fav = async () => {
  setTitle('المفضلة');
  for (const id of new Set(FAV.map(f => f.b))) { try { await loadBook(id) } catch (e) { } }
  M.innerHTML = `<h2 class="sec">المفضلة</h2><p class="lead">${FAV.length ? 'محفوظة في هذا الجهاز.' : 'لم تحفظ شيئًا بعد. اضغط «☆ مفضلة» تحت أي نص.'}</p><div id="box"></div>`;
  pagedCards($('#box'), FAV, '', { showBook: true });
};
V.about = async () => {
  setTitle('عن التطبيق');
  let cfg = {}; try { cfg = await fetchJSON('config.json') } catch (e) { }
  M.innerHTML = `<h2 class="sec">عن التطبيق</h2><div class="reader">
  <p><b>مقروءات — جرد وتكنيش:</b> مكتبة لقراءة كتب التراث قراءة متواصلة منسقة، وجمع موضوعاتها، والمقارنة بينها في الموضوعات والمسائل والتراجم. والتكنيش من الكُنّاشة: جمع الفوائد وتقييدها.</p>
  <p><b>الكتب ونصوصها:</b></p>${META.map(m => `<p>• <b>${esc(m.t)}</b> لـ${esc(m.a)}: ${esc(m.ed || '')}${m.src ? '، عن ' + esc(m.src) : ''}.</p>`).join('')}
  <p>النصوص بلا تشكيل، وحُذفت الحواشي وأرقامها. والأقسام الموضوعية والمقارنات مستخرجة آليًّا بالألفاظ، فقد يفوتها نص أو يدخلها ما ليس منها؛ والأصل الرجوع إلى الموضع بزر «في موضعه».</p>
  <p><b>الإصدار:</b> ${APPV} <button class="chip" id="updB">تحقق من التحديث</button></p>
  ${cfg.contact ? `<p><b>للمراسلة والاستدراكات والاقتراحات:</b> <a href="mailto:${esc(cfg.contact)}">${esc(cfg.contact)}</a> (${esc(cfg.contact)})</p>` : ''}</div>`;
  $('#updB').onclick = forceUpdate;
};

/* ===== أقسام «سير أعلام النبلاء» الخاصة ===== */
const SF = {};
function siyarFile(name) { if (!SF[name]) SF[name] = fetchJSON('data/' + name).catch(e => { delete SF[name]; throw e }); return SF[name] }
const sItem = r => Object.assign({ b: 'siyar' }, r);
function treeView(bk, list, title, lead, extra = '') {
  M.innerHTML = `<h2 class="sec">${title}</h2><p class="lead">${lead}</p>${extra}<div class="tree">${list.map(e => `<button class="l${Math.min(e.lv || 2, 6)}" data-u="${e.i}">${esc(e.t || '…')}</button>`).join('')}</div>`;
  M.onclick = ev => { const b = ev.target.closest('[data-u]'); if (b) go(`b-${bk.id}-u-${b.dataset.u}`); const g = ev.target.closest('[data-go]'); if (g) go(g.dataset.go) };
}
const SV = {};
SV.sira = bk => { setTitle('السيرة النبوية', 'سير أعلام النبلاء'); const S = bk.HEADS.filter(e => e.s === 'sira'); treeView(bk, S, 'السيرة النبوية', 'على ترتيب الإمام الذهبي في أول الكتاب. اختر فصلًا لتقرأ منه متصلًا.', `<div class="row"><button class="chip" data-go="b-siyar-u-${S[0].i}">ابدأ القراءة من أولها</button><button class="chip" data-go="b-siyar-events">أحداث السيرة كما وردت في التراجم ←</button></div>`) };
SV.khul = bk => { setTitle('الخلفاء الراشدون', 'سير أعلام النبلاء'); treeView(bk, bk.HEADS.filter(e => e.s === 'khul'), 'سير الخلفاء الراشدين', 'الخلافة الراشدة وحوادث كل سنة.') };
SV.women = bk => V.bios(bk, true);
SV.events = async bk => {
  setTitle('أحداث السيرة', 'سير أعلام النبلاء');
  const ev = await siyarFile('sira_ev.json');
  M.innerHTML = `<h2 class="sec">أحداث السيرة في التراجم</h2><p class="lead">لكل حدث: من ذُكرت مشاركته فيه من المترجَمين، والنصوص التي وردت عنه في تراجم الصحابة والتابعين وسير الخلفاء.</p>
  <ol class="list">${ev.map((e, i) => `<li><button class="it" data-e="${i}"><span class="n">${AN(i + 1)}</span><span class="nm">${esc(e.t)}</span><span class="meta">${AN(e.items.length)} نصًّا</span></button></li>`).join('')}</ol>`;
  M.onclick = x => { const b = x.target.closest('[data-e]'); if (b) go('b-siyar-ev-' + b.dataset.e) };
};
SV.ev = async (bk, i) => {
  const ev = (await siyarFile('sira_ev.json'))[+i]; if (!ev) return go('b-siyar-events');
  setTitle(ev.t, 'سير أعلام النبلاء'); const items = ev.items.map(sItem);
  M.innerHTML = `<h2 class="sec">${esc(ev.t)}</h2><p class="lead">مما ورد عن هذا الحدث أثناء التراجم.</p>
  ${ev.pp.length ? `<details><summary class="grp">ممن ذُكر في ترجمته (${AN(ev.pp.length)})</summary><div class="chips" id="pp">${ev.pp.map(u => `<button class="chip" data-u="${u}">${esc((bk.BYU.get(u) || {}).t || '')}</button>`).join('')}</div></details>` : ''}
  <div class="chips"><button class="chip" data-ord="s">الأقرب صلة بالحدث</button><button class="chip" data-ord="b">على ترتيب الكتاب</button></div>
  <div class="row"><input type="search" id="flt" placeholder="تصفية النصوص بكلمة…"></div><div id="box"></div>`;
  let ord = store.get('evord', 's');
  const draw = () => { M.querySelectorAll('[data-ord]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ord === ord)); const q = norm($('#flt').value.trim()); let its = q ? items.filter(it => norm(it.x).includes(q)) : items.slice(); if (ord === 's') its = its.sort((a, b) => b.s - a.s); pagedCards($('#box'), its, $('#flt').value) };
  M.querySelectorAll('[data-ord]').forEach(b => b.onclick = () => { ord = b.dataset.ord; store.set('evord', ord); draw() });
  $('#flt').oninput = draw; draw();
  const pp = $('#pp'); if (pp) pp.onclick = x => { const b = x.target.closest('[data-u]'); if (b) go('b-siyar-u-' + b.dataset.u) };
};
SV.zuhd = async bk => {
  setTitle('الزهاد والعباد', 'سير أعلام النبلاء');
  const z = await siyarFile('zuhd.json'); const items = z.items.map(sItem); let mode = store.get('zmode', 'items');
  M.innerHTML = `<h2 class="sec">الزهاد والعباد</h2><p class="lead">أخبار السلف الصالح في الزهد والعبادة والبكاء والورع وقيام الليل، على ترتيب الكتاب.</p>
  <div class="chips"><button class="chip" data-m="items">الأخبار (${AN(items.length)})</button><button class="chip" data-m="bios">أعلامهم (${AN(z.bios.length)})</button></div>
  <div class="row"><input type="search" id="flt" placeholder="ابحث في الأخبار أو الأسماء…"></div><div id="box"></div>`;
  const draw = () => { M.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === mode)); const q = norm($('#flt').value.trim());
    if (mode === 'items') pagedCards($('#box'), q ? items.filter(it => norm(it.x + ' ' + ((bk.BYU.get(it.u) || {}).t || '')).includes(q)) : items, $('#flt').value);
    else bioList(bk, $('#box'), z.bios.map(u => bk.BYU.get(u)).filter(e => e && (!q || e.nt.includes(q)))) };
  M.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; store.set('zmode', mode); draw() });
  $('#flt').oninput = draw; draw();
};
const SECTS = ['الجهمية والتجهم', 'المعتزلة والقدرية', 'الرافضة والتشيع', 'الخوارج والحرورية', 'المرجئة والإرجاء', 'الكلام والمتكلمون', 'الفلسفة والمنطق', 'الباطنية والقرامطة', 'الحلول والاتحاد وغلاة الصوفية', 'خلق القرآن والمحنة', 'البدعة عموما'];
SV.bida = async bk => {
  setTitle('الرد على المبتدعة', 'سير أعلام النبلاء');
  const b0 = await siyarFile('bida.json'); const b = { q: b0.q.map(sItem), o: b0.o.map(sItem) };
  let tier = store.get('btier', 'q'), sect = '';
  M.innerHTML = `<h2 class="sec">الرد على المبتدعة</h2><p class="lead">تعليقات الذهبي نفسه بقوله «قلت»، وسائر النصوص والأخبار التي أوردها في الفرق والبدع وأهلها.</p>
  <div class="chips"><button class="chip" data-t="q">تعليقات الذهبي (${AN(b.q.length)})</button><button class="chip" data-t="o">نصوص وأخبار أخرى (${AN(b.o.length)})</button></div>
  <div class="chips" id="sc"></div><div class="row"><input type="search" id="flt" placeholder="تصفية بكلمة…"></div><div id="note"></div><div id="box"></div>`;
  const draw = () => {
    M.querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-pressed', x.dataset.t === tier)); const src = b[tier];
    $('#sc').innerHTML = [['', 'الكل', src.length], ...SECTS.map(s => [s, s, src.filter(it => it.tg.includes(s)).length])].filter(x => x[2]).map(([k, t, n]) => `<button class="chip" data-s="${esc(k)}" aria-pressed="${k === sect}">${t} <small>${AN(n)}</small></button>`).join('');
    $('#note').innerHTML = tier === 'o' ? '<p class="note">في هذا القسم كلام الذهبي وكلام غيره ممن نقل عنهم، فانظر في السياق قبل نسبة القول.</p>' : '';
    const q = norm($('#flt').value.trim()); pagedCards($('#box'), src.filter(it => (!sect || it.tg.includes(sect)) && (!q || norm(it.x).includes(q))), $('#flt').value);
  };
  M.querySelectorAll('[data-t]').forEach(x => x.onclick = () => { tier = x.dataset.t; sect = ''; store.set('btier', tier); draw() });
  $('#sc').onclick = e => { const s = e.target.closest('[data-s]'); if (s) { sect = s.dataset.s; draw() } };
  $('#flt').oninput = draw; draw();
};
const QC = [['', 'الكل'], ['hadith', 'على الأحاديث والأسانيد'], ['rijal', 'في الرجال جرحًا وتعديلًا'], ['tarikh', 'في التواريخ والوفيات'], ['bida', 'في العقيدة والبدع'], ['fawaid', 'فوائد ومواعظ'], ['other', 'متفرقات']];
SV.qult = async bk => {
  setTitle('تعليقات الذهبي', 'سير أعلام النبلاء');
  const q = (await siyarFile('qult.json')).map(sItem); let ct = '';
  M.innerHTML = `<h2 class="sec">«قلتُ»: تعليقات الإمام الذهبي</h2><p class="lead">كل فقرة افتتحها الذهبي بقوله «قلت»، مع استبعاد ما كان حوارًا يرويه غيره. التبويب آلي تقريبي.</p>
  <div class="chips" id="qc"></div><div class="row"><input type="search" id="flt" placeholder="ابحث في التعليقات…"></div><div id="box"></div>`;
  const draw = () => { $('#qc').innerHTML = QC.map(([k, t]) => `<button class="chip" data-c="${k}" aria-pressed="${k === ct}">${t} <small>${AN(k ? q.filter(x => x.ct === k).length : q.length)}</small></button>`).join('');
    const s = norm($('#flt').value.trim()); pagedCards($('#box'), q.filter(x => (!ct || x.ct === ct) && (!s || norm(x.x).includes(s))), $('#flt').value) };
  $('#qc').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { ct = b.dataset.c; draw() } };
  $('#flt').oninput = draw; draw();
};
V.wafayat = bk => {
  setTitle('الوفيات', bk.m.s || bk.m.t); let c = store.get('cent.' + bk.id, 1);
  M.innerHTML = `<h2 class="sec">الوفيات على السنين</h2><p class="lead">سنة الوفاة مأخوذة من نص الترجمة (${AN(bk.BIOS.filter(b => b.d).length)} ترجمة)، فراجع الترجمة عند الحاجة.</p><div class="chips" id="cc"></div><div id="box"></div>`;
  const draw = () => {
    $('#cc').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8].map(k => `<button class="chip" data-c="${k}" aria-pressed="${k == c}">القرن ${['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن'][k]}</button>`).join('');
    const lo = (c - 1) * 100 + 1, hi = c * 100; const bs = bk.BIOS.filter(b => b.d >= lo && b.d <= hi).sort((a, b) => a.d - b.d || a.q - b.q);
    let h = '', y = 0; for (const e of bs) { if (e.d !== y) { y = e.d; h += `<li class="grp">سنة ${AN(y)}هـ</li>` } h += `<li><button class="it" data-u="${e.i}"><span class="nm">${esc(e.t)}</span><span class="meta">${e.v ? 'ج' + AN(e.v) : ''}</span></button></li>` }
    $('#box').innerHTML = `<ul class="list">${h}</ul>`;
  };
  $('#cc').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { c = +b.dataset.c; store.set('cent.' + bk.id, c); draw() } };
  $('#box').onclick = ev => { const b = ev.target.closest('[data-u]'); if (b) go(`b-${bk.id}-u-${b.dataset.u}`) };
  draw();
};

/* ---------- التمرير التلقائي وحجم الخط */
const auto = { on: false, sp: store.get('sp', 3), acc: 0, last: 0,
  toggle() { this.on = !this.on; $('#aPlay').textContent = this.on ? '❚❚' : '▶'; if (this.on) { this.last = performance.now(); requestAnimationFrame(t => this.step(t)) } toast(this.on ? 'تمرير تلقائي — المس النص للإيقاف' : 'توقف التمرير') },
  step(t) { if (!this.on) return; const dt = t - this.last; this.last = t; this.acc += dt * this.sp * 0.012; if (this.acc >= 1) { const n = Math.floor(this.acc); this.acc -= n; scrollBy(0, n) } requestAnimationFrame(x => this.step(x)) },
  show() { $('#aSp').textContent = AN(this.sp) } };
$('#aPlay').onclick = () => auto.toggle();
$('#aSlow').onclick = () => { auto.sp = Math.max(1, auto.sp - 1); store.set('sp', auto.sp); auto.show() };
$('#aFast').onclick = () => { auto.sp = Math.min(15, auto.sp + 1); store.set('sp', auto.sp); auto.show() };
auto.show();
let FS = store.get('fs', 23); const FMIN = 16, FMAX = 56;
function anchor() { for (const p of document.querySelectorAll('#rd [data-o], .card')) { const r = p.getBoundingClientRect(); if (r.bottom > 70) return { p, f: (70 - r.top) / Math.max(1, r.height) } } return null }
function restore(a) { if (!a || !a.p.isConnected) return; const r = a.p.getBoundingClientRect(); scrollBy(0, r.top + a.f * r.height - 70) }
function setFS(v, save = true) { v = Math.round(Math.max(FMIN, Math.min(FMAX, v)) * 2) / 2; const a = anchor(); FS = v; document.documentElement.style.setProperty('--fs', FS + 'px'); document.documentElement.classList.toggle('big', FS > 30); restore(a); if (save) store.set('fs', FS) }
setFS(FS, false);
$('#fMin').onclick = () => { if (PV.on) return PV.zoomTo(PV.zoom / 1.2); setFS(FS - 2); toast('حجم الخط ' + AN(FS)) };
$('#fMax').onclick = () => { if (PV.on) return PV.zoomTo(PV.zoom * 1.2); setFS(FS + 2); toast('حجم الخط ' + AN(FS)) };
$('#aTop').onclick = () => scrollTo(0, 0);
let pinch = null; const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
addEventListener('touchstart', e => { if (e.touches.length === 2) { pinch = { d: dist(e.touches), fs: FS, z: PV.zoom }; if (auto.on) auto.toggle() } }, { passive: true });
addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) { e.preventDefault(); if (PV.on) PV.zoomTo(pinch.z * dist(e.touches) / pinch.d, true); else setFS(pinch.fs * dist(e.touches) / pinch.d, false) } }, { passive: false });
addEventListener('touchend', e => { if (pinch && e.touches.length < 2) { pinch = null; if (PV.on) PV.zoomTo(PV.zoom); else store.set('fs', FS) } }, { passive: true });
let gfs = FS;
addEventListener('gesturestart', e => { e.preventDefault(); gfs = FS }, { passive: false });
addEventListener('gesturechange', e => { e.preventDefault(); setFS(gfs * e.scale, false) }, { passive: false });
addEventListener('gestureend', e => { e.preventDefault(); store.set('fs', FS) }, { passive: false });
addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setFS(FS * (e.deltaY < 0 ? 1.06 : 0.94)) } }, { passive: false });
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) { e.preventDefault(); setFS(FS + 2) } else if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); setFS(FS - 2) } });

/* ---------- التثبيت والتحديث */
let deferredPrompt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installBox() {
  if (standalone()) return '';
  if (deferredPrompt) return `<div class="inst"><b>ثبّت مقروءات على جهازك</b><p>يعمل كتطبيق مستقل بأيقونة على الشاشة الرئيسية، ويحفظ ما تفتحه لتقرأه بلا اتصال.</p><button id="instNow">تثبيت التطبيق</button></div>`;
  if (isIOS) return `<div class="inst"><b>ثبّت مقروءات على آيفون أو آيباد</b><p>افتح الصفحة في سفاري، واضغط زر المشاركة، ثم اختر «إضافة إلى الشاشة الرئيسية».</p></div>`;
  return `<div class="inst"><b>ثبّت مقروءات على جهازك</b><p>في كروم أو إيدج: افتح قائمة المتصفح ⋮ واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</p></div>`;
}
async function doInstall() { if (!deferredPrompt) return; deferredPrompt.prompt(); try { await deferredPrompt.userChoice } catch (e) { } deferredPrompt = null; $('#instB').hidden = true; if (!location.hash || location.hash === '#home') V.home() }
function bindInstall() { const b = document.getElementById('instNow'); if (b) b.onclick = doInstall }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; $('#instB').hidden = false; if (META.length && (!location.hash || location.hash === '#home')) V.home() });
addEventListener('appinstalled', () => { deferredPrompt = null; $('#instB').hidden = true; toast('ثُبّت التطبيق') });
$('#instB').onclick = doInstall;
if ('serviceWorker' in navigator && location.protocol === 'https:' && !/claudeusercontent|claude\.ai/.test(location.hostname)) {
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloaded) return; reloaded = true; location.reload() });
  addEventListener('load', () => { navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => { const chk = () => reg.update().catch(() => { }); chk(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') chk() }); setInterval(chk, 30 * 60 * 1000) }).catch(() => { }) });
}
async function forceUpdate() { toast('يجري التحديث…'); try { const rs = await navigator.serviceWorker?.getRegistrations?.() || []; for (const r of rs) await r.unregister(); const ks = await caches.keys(); for (const k of ks) await caches.delete(k) } catch (e) { } location.replace(location.pathname + '?v=' + Date.now()) }

/* ---------- التوجيه */
const OLD = ['sira', 'events', 'zuhd', 'bida', 'qult', 'bios', 'khul', 'women', 'wafayat', 'search', 'topics'];
async function route() {
  if (auto.on) auto.toggle(); PV.close();
  let h = location.hash.slice(1) || 'home', m;
  if ((m = h.match(/^u-(\d+)(?:-(\d+))?$/))) h = `b-siyar-u-${m[1]}${m[2] ? '-' + m[2] : ''}`;       // روابط الإصدار السابق
  else if ((m = h.match(/^ev-(\d+)$/))) h = 'b-siyar-ev-' + m[1];
  else if (OLD.includes(h)) h = 'b-siyar-' + h;
  if (h === 'shared') { history.replaceState(null, '', SELF_URL + '#add'); h = 'add'; setTimeout(takeShared, 400) }
  $('#dock').classList.remove('on'); $('#back').hidden = h === 'home'; M.onclick = null;
  if ((m = h.match(/^b-([a-z0-9]+)(?:-(.*))?$/))) {
    const id = m[1], rest = m[2] || '';
    if (!metaOf(id)) return go('home');
    if (metaOf(id).kind === 'pdf') { scrollTo(0, 0); const r2 = rest.match(/^p-(\d+)$/); return rest === 'read' || r2 ? pdfReader(metaOf(id), r2 ? +r2[1] : null) : V.pdfBook(metaOf(id)) }
    let bk; try { bk = await openBook(id) } catch (e) { return }
    scrollTo(0, 0);
    let r;
    if ((r = rest.match(/^u-(\d+)(?:-(\d+))?$/))) return openReader(bk, r[1], r[2] != null ? +r[2] : null);
    if ((r = rest.match(/^ev-(\d+)$/)) && id === 'siyar') return SV.ev(bk, r[1]);
    if (!rest) return V.book(bk);
    if (['toc', 'bios', 'search', 'topics', 'wafayat'].includes(rest)) return V[rest](bk);
    if (id === 'siyar' && SV[rest]) return SV[rest](bk);
    return V.book(bk);
  }
  scrollTo(0, 0);
  (['home', 'compare', 'add', 'fav', 'about', 'storage', 'settings', 'usage'].includes(h) ? V[h] : V.home)();
}
$('#back').onclick = () => history.length > 1 ? history.back() : go('home');
$('#homeB').onclick = () => go('home');
addEventListener('hashchange', route);

async function loadMeta() { const base = await fetchJSON('books.json'); META = base.concat(myBooks()) }
(async () => {
  try { await loadMeta(); if (await dbxReturn()) { location.hash = '#add' } route() }
  catch (err) { M.innerHTML = '<p class="lead">تعذّر فتح المكتبة. تحقق من الاتصال ثم أعد تحميل الصفحة.</p>' }
})();


/* ===== الآيات بالرسم العثماني بين قوسين زخرفيين ===== */
const QN = w => w.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/[أإآٱا]/g, '').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه').replace(/ء/g, '');
let QP = null;
function qLoad() {
  if (!QP) QP = fetch('quran.json').then(r => { if (!r.ok) throw 0; return r.json() }).then(d => {
    const UW = [], UV = [], SW = [], SU = [], VR = [], IX = new Map();
    d.s.forEach(([n, c], si) => { for (let a = 1; a <= c; a++) VR.push([si, a]) });
    d.v.forEach(([u, sp], vi) => {
      const us = u.split(' '), ss = sp.split(' ');
      us.forEach((w, k) => { const ui = UW.length; UW.push(w); UV.push(vi);
        for (const x of (ss[k] || '').split('_')) { const n = QN(x); if (!n) continue; let l = IX.get(n); if (!l) IX.set(n, l = []); l.push(SW.length); SW.push(n); SU.push(ui) } });
    });
    return { UW, UV, SW, SU, VR, IX, S: d.s };
  }).catch(e => { QP = null; throw e });
  return QP;
}
function qMatch(Q, text, strict) {
  const t = text.replace(/(^|\s)(و?يا)(?=[أإآا])/g, '$1$2 ').replace(/[^\u0621-\u064A\u064B-\u065F\u0670\u0671\u06D6-\u06ED\s]/g, ' ').split(/\s+/).map(QN).filter(Boolean);
  if (t.length < (strict ? 4 : 1) || (t.length === 1 && t[0].length < 3)) return null;
  const tol = strict ? 0 : Math.floor(t.length / 6); let best = null;
  const tryAt = p => { if (p < 0 || p + t.length > Q.SW.length) return; let m = 0; for (let k = 0; k < t.length; k++) if (Q.SW[p + k] !== t[k] && ++m > tol) return; if (!best || m < best.m) best = { p, m } };
  for (const p of (Q.IX.get(t[0]) || [])) tryAt(p);
  if (!best || best.m) for (const p of (Q.IX.get(t[1]) || [])) tryAt(p - 1);
  if (!best && !strict) { const t0 = t[0]; for (const pre of ['ف', 'و']) { t[0] = pre + t0; for (const p of (Q.IX.get(t[0]) || [])) tryAt(p) } t[0] = t0 }
  if (!best) return null;
  const a = Q.SU[best.p], b = Q.SU[best.p + t.length - 1]; let out = '';
  for (let i = a; i <= b; i++) { if (i > a && Q.UV[i] !== Q.UV[i - 1]) out += ' \u06DD' + AN(Q.VR[Q.UV[i - 1]][1]); out += (i > a ? ' ' : '') + Q.UW[i] }
  const v1 = Q.VR[Q.UV[a]], v2 = Q.VR[Q.UV[b]];
  const ref = Q.S[v1[0]][0] + ': ' + AN(v1[1]) + (v2[0] === v1[0] ? (v2[1] !== v1[1] ? '–' + AN(v2[1]) : '') : ' – ' + Q.S[v2[0]][0] + ': ' + AN(v2[1]));
  return { out, ref };
}
function qFix(Q, el) {
  el.dataset.q = '0';
  const strict = el.classList.contains('qc'); const raw = el.textContent.replace(/^[﴿«]|[﴾»]$/g, '');
  const r = qMatch(Q, raw, strict); if (!r) return;
  el.dataset.q = '1'; el.className = 'ay qu'; el.textContent = '﴿' + r.out + '﴾';
  el.insertAdjacentHTML('afterend', `<span class="qref">[${esc(r.ref)}]</span>`);
}
let qTimer = 0;
function qScan() {
  if (!document.querySelector('.ay:not([data-q]),.qc:not([data-q])')) return;
  qLoad().then(Q => document.querySelectorAll('.ay:not([data-q]),.qc:not([data-q])').forEach(el => { try { qFix(Q, el) } catch (e) { el.dataset.q = '0' } })).catch(() => { });
}
new MutationObserver(() => { clearTimeout(qTimer); qTimer = setTimeout(qScan, 60) }).observe(document.body, { childList: true, subtree: true });
qScan();
}
