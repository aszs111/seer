importScripts('idb.js');
// عامل البحث الشامل: يعمل في الخلفية فلا تتجمد الواجهة، ويرسل النتائج جزءًا جزءًا
const store = new Map();          // أجزاء في الذاكرة
let current = 0;                  // رقم البحث الجاري، لإيقاف البحث القديم عند بدء جديد
const norm = s => s.replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

const BCACHE = 'maqruat-books';
async function load(base, c, net) {
  const key = base + '#' + c;
  if (store.has(key)) return store.get(key);
  let arr;
  if (base.startsWith('idb:')) {                 // كتاب أضافه المستخدم، محفوظ في الجهاز
    arr = await idbGet(base.slice(4) + '/t' + String(c).padStart(2, '0'));
    if (!arr) throw new Error('notlocal');
  } else {
    const url = base + 't' + String(c).padStart(2, '0') + '.json';
    let ch = null; try { ch = await caches.open(BCACHE) } catch (e) { }
    const hit = ch ? await ch.match(url) : null;
    if (hit) arr = await hit.json();
    else {
      if (!net) throw new Error('notlocal');
      let err;
      for (let t = 0; t < 3 && !arr; t++) {
        try { const r = await fetch(url, { cache: t ? 'reload' : 'default' }); if (!r.ok) throw new Error('HTTP ' + r.status); if (ch) await ch.put(url, r.clone()); arr = await r.json() }
        catch (e) { err = e; await new Promise(z => setTimeout(z, 800 * (t + 1))) }
      }
      if (!arr) throw err;
    }
  }
  store.set(key, arr); if (store.size > 30) store.delete(store.keys().next().value);
  return arr;
}

self.onmessage = async ({ data }) => {
  const { id, base, q, mode, chunks, limit } = data;
  const terms = (data.terms || []).map(x => norm(x.trim())).filter(x => x.length > 1);
  const minHits = data.min || 1;
  current = id;
  const nq = norm(q.trim());
  const words = nq.split(/\s+/).filter(Boolean);
  let total = 0;
  for (const c of chunks) {
    if (current !== id) return;           // بدأ بحث جديد
    self.postMessage({ id, type: 'progress', c, total });
    let arr;
    try { arr = await load(base, c, data.net !== false); }
    catch (e) { if (e.message !== 'notlocal') self.postMessage({ id, type: 'fail', c }); continue; }
    if (current !== id) return;
    const hits = [];
    for (let o = 0; o < arr.length; o++) {
      const t = norm(arr[o][0]);
      if (mode === 'topic') {          // موضوع: عدد الألفاظ المختلفة المذكورة في الفقرة
        let s = 0;
        for (const w of terms) if (t.includes(w)) s++;
        if (s >= minHits) { hits.push([c, o, arr[o][0], arr[o][1], s]); if (total + hits.length >= limit) break; }
        continue;
      }
      const ok = mode === 'phrase' ? t.includes(nq) : words.every(w => t.includes(w));
      if (ok) { hits.push([c, o, arr[o][0], arr[o][1]]); if (total + hits.length >= limit) break; }
    }
    total += hits.length;
    if (hits.length) self.postMessage({ id, type: 'hits', c, hits });
    if (total >= limit) break;
  }
  if (current === id) self.postMessage({ id, type: 'done', total, capped: total >= limit });
};
