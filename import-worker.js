// عامل إضافة مقروء جديد:
// - من الفهرس: يجلب الكتاب جزءًا جزءًا بطلبات جزئية (Range)، يبدأ بالمقدمة ثم يزيد عند الطلب
// - من ملف: يقرأ الملف كله
// ويقسم النص أبوابًا وتراجم وفقرات، ويحفظه في الجهاز
importScripts('idb.js');

const SEG = 450000;                       // حجم الجزء الواحد بالبايت تقريبًا
const PAGE = /PageV(\d+)P(\d+)/g;
const PAGE1 = /PageV(\d+)P(\d+)/;
const PAGEHDR = /^\[?\s*ص\s*:\s*\d+\s*\]?$/;

function clean(t) {
  t = t.replace(/\bms\d+\b/g, '').replace(PAGE, '');
  t = t.replace(/\s*\(\d{1,2}\)/g, '');
  t = t.replace(/%~%/g, ' ✽ ');
  return t.replace(/\s+/g, ' ').trim().replace(/\s+([،,.:؛!؟?])/g, '$1');
}
function titleFrom(text) {
  const m = text.match(/^\s*-?\s*([^:]{1,14}):\s*/);
  if (m && (m[1].match(/[\u0621-\u064A]+/g) || []).every(w => w.length <= 3)) text = text.slice(m[0].length);
  text = text.replace(/\s*\[[^\]]*\]?/g, '');
  let t = text.split(/[:.]|\s—\s/)[0];
  t = t.replace(/^\s*[-–]?\s*\d+\s*[-–]\s*/, '');
  return t.replace(/^[\s\-–\[\]،]+|[\s\-–\[\]،]+$/g, '').slice(0, 90);
}

/* يقسم أسطر نص OpenITI؛ st يحمل الحال من جزء إلى جزء */
function parseOpenITI(lines, st) {
  const units = [], paras = []; let cur = null;
  const unit = o => { o.first = paras.length; units.push(o); cur = units.length - 1; };
  let i = 0;
  if (!st.header) {
    const k = lines.findIndex(l => l.startsWith('#META#Header#End'));
    if (k >= 0) { i = k + 1; st.header = true } else if (lines.some(l => l.startsWith('#META#'))) { return { units, paras } }
    else st.header = true;
  }
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('### ')) {
      const h = l.slice(4).trim();
      if (h.startsWith('|PARATEXT|') || h.startsWith('|EDITOR|')) { unit({ kind: 'x', level: 9, title: '' }); continue; }
      if (h.startsWith('$')) {
        const women = h.startsWith('$$') || h.includes('$BIO_WOM');
        const h2 = h.replace(/^\$+(BIO_\w+\$)?\s*/, '');
        const m = h2.match(/^\*?\s*(\d+)\s*-\s*(.*)/);
        let name = clean(m ? m[2] : h2).replace(/\*/g, '').replace(/^[ .\-]+|[ .\-]+$/g, '');
        name = name.replace(/\s*\([^()]*\)\s*\.?$/, '').trim();
        unit({ kind: 'b', level: 5, title: name, num: m ? +m[1] : 0, women }); continue;
      }
      if (h.startsWith('NB')) { unit({ kind: 'h', level: 4, title: clean(h.slice(2)).replace(/^[\s\-\[\]:]+|[\s\-\[\]:]+$/g, '') }); continue; }
      const m = h.match(/^(\|+)\s*(.*)/);
      const lev = m ? m[1].length : 2;
      const title = clean(m ? m[2] : h).replace(/^[\s\-–:\[]+|[\s\-–:\]]+$/g, '');
      if (!title || PAGEHDR.test(title)) continue;
      unit({ kind: 'h', level: Math.min(lev, 4), title }); continue;
    }
    if (l.startsWith('#META#')) continue;
    const isPara = l.startsWith('# ');
    if (cur === null && (isPara || l.startsWith('~~'))) {          // تتمة باب من الجزء السابق
      unit({ kind: st.last ? st.last.kind : 'h', level: st.last ? st.last.level : 1, title: st.last ? 'تتمة: ' + st.last.title : 'المقدمة' });
    }
    if (cur === null) continue;
    if (isPara) paras.push([cur, l.slice(2)]);
    else if (l.startsWith('~~') && paras.length) paras[paras.length - 1][1] += ' ' + l.slice(2);
    else if (PAGE1.test(l) && paras.length) paras[paras.length - 1][1] += ' ' + l;
  }
  return { units, paras };
}
function parsePlain(lines, st) {
  const units = [], paras = []; let cur = null;
  const unit = o => { o.first = paras.length; units.push(o); cur = units.length - 1; };
  unit({ kind: 'h', level: 1, title: st && st.last ? 'تتمة: ' + st.last.title : 'البداية' });
  const HEAD = /^(باب|فصل|كتاب|الباب|الفصل|ذكر|المبحث|المطلب|الجزء)(\s|:|$)/;
  for (let l of lines) {
    l = l.trim(); if (!l) continue;
    const md = l.match(/^(#{1,4})\s+(.*)/);
    if (md) { unit({ kind: 'h', level: md[1].length, title: md[2].slice(0, 120) }); continue; }
    if (l.length < 90 && HEAD.test(l) && !/[.،]$/.test(l)) { unit({ kind: 'h', level: 2, title: l }); continue; }
    paras.push([cur, l]);
  }
  return { units, paras };
}

/* يحوّل وحدات جزء واحد إلى فقرات الجزء ومداخل الفهرس */
function finish(units, paras, c, firstId) {
  const pages = new Array(paras.length); let nxt = [0, 0];
  for (let i = paras.length - 1; i >= 0; i--) { const m = paras[i][1].match(PAGE1); if (m) nxt = [+m[1], +m[2]]; pages[i] = nxt; }
  const texts = paras.map(p => clean(p[1]));
  const rows = texts.map((t, k) => [t, pages[k][1], pages[k][0]]);
  const index = [];
  units.forEach((u, ui) => {
    u.last = ui + 1 < units.length ? units[ui + 1].first : paras.length;
    if (u.kind === 'h' && u.level === 1 && /ومنهم|فمنهم|ومنهن|فمنهن|وذكر/.test(u.title)) {
      const m = u.title.match(/^(.{3,80}?)\s+(?:ومنهم|فمنهم|ومنهن|فمنهن|وذكر|قال الشيخ|ومن)(?:\s|$)/);
      if (m) { u.kind = 'b'; u.level = 5; u.title = m[1]; }
    }
    if (u.kind === 'b') {
      u.title = u.title.replace(/\s*\[[^\]]*\]?\s*$/, '').trim();
      if (u.title.length < 3 && u.first < texts.length) u.title = titleFrom(texts[u.first]);
    }
    if (u.kind === 'x' || u.first >= texts.length) return;
    const e = { i: firstId + ui, k: u.kind, t: u.title, c, f: u.first, l: u.last, lv: u.level };
    const pv = pages[u.first]; if (pv[0]) { e.v = pv[0]; e.p = pv[1]; }
    if (u.kind === 'b') {
      if (u.num) e.n = u.num; if (u.women) e.w = 1;
      const md = texts[u.first].match(/\[الوفاة\s*:\s*(\d{1,3})/); if (md) e.d = +md[1];
    }
    index.push(e);
  });
  return { rows, index };
}

/* أين يُقطع الجزء: قبل آخر عنوان «### » فيه، وإلا عند آخر سطر */
function cutPoint(buf, max) {
  const lim = Math.min(buf.length, max);
  for (let k = lim - 5; k > lim * 0.3; k--) if (buf[k] === 10 && buf[k + 1] === 35 && buf[k + 2] === 35 && buf[k + 3] === 35 && buf[k + 4] === 32) return k + 1;
  for (let k = lim - 1; k > 0; k--) if (buf[k] === 10) return k + 1;
  return lim;
}

async function saveChunk(id, st, units, paras) {
  const c = st.chunks;
  const { rows, index } = finish(units, paras, c, st.nextUnit);
  if (!rows.length) return 0;
  const lastU = [...units].reverse().find(u => u.kind !== 'x');
  if (lastU) st.last = { kind: lastU.kind, level: lastU.level, title: lastU.title.replace(/^تتمة: /, '') };
  st.nextUnit += units.length;
  await idbPut(id + '/t' + String(c).padStart(2, '0'), rows);
  const old = (await idbGet(id + '/index')) || { index: [], chunks: 0 };
  old.index.push(...index); old.chunks = c + 1;
  await idbPut(id + '/index', old);
  st.chunks = c + 1;
  return JSON.stringify(rows).length * 1.6 | 0;   // حجم تقريبي على الجهاز
}

async function fetchBytes(url, a, b) {
  const r = await fetch(url, { headers: { Range: `bytes=${a}-${b}` } });
  if (!(r.ok || r.status === 206)) throw new Error('تعذّر الجلب (' + r.status + ')');
  let total = 0; const cr = r.headers.get('content-range');
  if (r.status === 206 && cr) total = +cr.split('/')[1] || 0;
  const buf = new Uint8Array(await r.arrayBuffer());
  return { buf, total, whole: r.status !== 206 };
}

self.onmessage = async ({ data }) => {
  const { op, id } = data;
  try {
    if (op === 'file') {
      self.postMessage({ type: 'stage', msg: 'يقرأ الملف…' });
      const text = await data.file.text();
      const isOI = text.slice(0, 5000).includes('######OpenITI') || text.includes('#META#Header#End');
      const st = { chunks: 0, nextUnit: 0, header: !isOI, last: null };
      await idbPut(id + '/index', { index: [], chunks: 0 });
      const enc = new TextEncoder().encode(text); let off = 0; const sz = [];
      while (off < enc.length) {
        const piece = enc.subarray(off); const cut = piece.length <= SEG ? piece.length : cutPoint(piece, SEG);
        const ls = new TextDecoder().decode(piece.subarray(0, cut)).split(/\r?\n/);
        const { units, paras } = isOI ? parseOpenITI(ls, st) : parsePlain(ls, off ? st : null);
        const n = await saveChunk(id, st, units, paras); if (n) sz.push(n);
        off += cut; self.postMessage({ type: 'progress', got: off, total: enc.length });
      }
      if (!st.chunks) throw new Error('لم يُعثر في الملف على نص صالح');
      const idx = await idbGet(id + '/index');
      self.postMessage({ type: 'done', chunks: st.chunks, units: idx.index.length, sz, off: enc.length, total: enc.length, finished: true, st });
      return;
    }
    // op === 'seg': الجزء التالي من كتاب الفهرس
    const st = data.st || { chunks: 0, nextUnit: 0, header: false, last: null };
    if (!st.chunks) await idbPut(id + '/index', { index: [], chunks: 0 });
    let off = data.off || 0; const sz = []; let total = data.total || 0, finished = false;
    const want = data.first ? 300000 : SEG;
    for (let tries = 0; ; tries++) {
      const { buf, total: t, whole } = await fetchBytes(data.url, off, off + want + 4096);
      if (t) total = t;
      if (whole) {                              // الخادم لا يدعم الطلب الجزئي: يُعالج الكتاب كله دفعة
        total = buf.length; let o = off;
        while (o < buf.length) { const piece = buf.subarray(o); const cut = piece.length <= SEG ? piece.length : cutPoint(piece, SEG); const ls = new TextDecoder().decode(piece.subarray(0, cut)).split(/\r?\n/); const { units, paras } = parseOpenITI(ls, st); const n = await saveChunk(id, st, units, paras); if (n) sz.push(n); o += cut; self.postMessage({ type: 'progress', got: o, total }); }
        off = buf.length; finished = true; break;
      }
      const last = total && off + buf.length >= total;
      const cut = last ? buf.length : cutPoint(buf, want);
      const ls = new TextDecoder().decode(buf.subarray(0, cut)).split(/\r?\n/);
      const { units, paras } = parseOpenITI(ls, st);
      const n = await saveChunk(id, st, units, paras); if (n) sz.push(n);
      off += cut; finished = !!last;
      if (n || finished || tries >= 3) break;     // جزء بلا نص (رأس الملف): يجلب ما بعده
    }
    const idx = await idbGet(id + '/index');
    self.postMessage({ type: 'done', chunks: st.chunks, units: idx.index.length, sz, off, total, finished, st });
  } catch (e) { self.postMessage({ type: 'error', msg: String(e.message || e) }); }
};
