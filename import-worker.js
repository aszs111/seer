// عامل إضافة مقروء جديد: يجلب النص (أو يقرأ الملف المرفوع)، ويقسمه أبوابًا وتراجم وفقرات، ويحفظه في الجهاز
importScripts('idb.js');

const PAGE = /PageV(\d+)P(\d+)/g;
const PAGE1 = /PageV(\d+)P(\d+)/;
const PAGEHDR = /^\[?\s*ص\s*:\s*\d+\s*\]?$/;

function clean(t) {
  t = t.replace(/\bms\d+\b/g, '').replace(PAGE, '');
  t = t.replace(/\s*\(\d{1,2}\)/g, '');
  t = t.replace(/%~%/g, ' ✽ ');
  t = t.replace(/\s+/g, ' ').trim().replace(/\s+([،,.:؛!؟?])/g, '$1');
  return t;
}
function titleFrom(text) {
  const m = text.match(/^\s*-?\s*([^:]{1,14}):\s*/);
  if (m && (m[1].match(/[\u0621-\u064A]+/g) || []).every(w => w.length <= 3)) text = text.slice(m[0].length);
  text = text.replace(/\s*\[[^\]]*\]?/g, '');
  let t = text.split(/[:.]|\s—\s/)[0];
  t = t.replace(/^\s*[-–]?\s*\d+\s*[-–]\s*/, '');
  return t.replace(/^[\s\-–\[\]،]+|[\s\-–\[\]،]+$/g, '').slice(0, 90);
}

// نص OpenITI (فيه ### و # و PageV)
function parseOpenITI(lines) {
  let start = lines.findIndex(l => l.startsWith('#META#Header#End'));
  const units = [], paras = []; let cur = null;
  const unit = o => { o.first = paras.length; units.push(o); cur = units.length - 1; };
  unit({ kind: 'h', level: 1, title: 'المقدمة' });
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('### ')) {
      let h = l.slice(4).trim();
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
    if (l.startsWith('#META#') || cur === null) continue;
    if (l.startsWith('# ')) paras.push([cur, l.slice(2)]);
    else if (l.startsWith('~~') && paras.length) paras[paras.length - 1][1] += ' ' + l.slice(2);
    else if (PAGE1.test(l) && paras.length) paras[paras.length - 1][1] += ' ' + l;
  }
  return { units, paras };
}

// نص عادي: الفقرات بالأسطر، والعناوين بالأسطر القصيرة التي تبدأ بباب/فصل/كتاب أو بعلامة #
function parsePlain(lines) {
  const units = [], paras = []; let cur = null;
  const unit = o => { o.first = paras.length; units.push(o); cur = units.length - 1; };
  unit({ kind: 'h', level: 1, title: 'البداية' });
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

function build(text) {
  const lines = text.split(/\r?\n/);
  const isOI = lines.slice(0, 50).some(l => l.startsWith('######OpenITI')) || text.includes('#META#Header#End');
  const { units, paras } = isOI ? parseOpenITI(lines) : parsePlain(lines);
  const pages = new Array(paras.length); let nxt = [0, 0];
  for (let i = paras.length - 1; i >= 0; i--) { const m = paras[i][1].match(PAGE1); if (m) nxt = [+m[1], +m[2]]; pages[i] = nxt; }
  const texts = paras.map(p => clean(p[1]));
  units.forEach((u, i) => {
    u.last = i + 1 < units.length ? units[i + 1].first : paras.length;
    if (u.kind === 'h' && u.level === 1 && /ومنهم|فمنهم|ومنهن|فمنهن|وذكر/.test(u.title)) {
      const m = u.title.match(/^(.{3,80}?)\s+(?:ومنهم|فمنهم|ومنهن|فمنهن|وذكر|قال الشيخ|ومن)(?:\s|$)/);
      if (m) { u.kind = 'b'; u.level = 5; u.title = m[1]; }
    }
    if (u.kind === 'b') {
      u.title = u.title.replace(/\s*\[[^\]]*\]?\s*$/, '').trim();
      if (u.title.length < 3 && u.first < texts.length) u.title = titleFrom(texts[u.first]);
    }
  });
  const chunks = []; let cur = [], size = 0; const loc = new Map();
  units.forEach(u => {
    if (cur.length && size > 1100000) { chunks.push(cur); cur = []; size = 0; }
    for (let k = u.first; k < u.last; k++) { loc.set(k, [chunks.length, cur.length]); cur.push([texts[k], pages[k][1], pages[k][0]]); size += texts[k].length * 2 + 12; }
  });
  if (cur.length) chunks.push(cur);
  const index = [];
  units.forEach((u, ui) => {
    if (u.kind === 'x') return;
    if (ui === 0 && u.last === u.first) return;
    const k = u.first; if (k >= texts.length) return;
    const [c, f] = loc.get(k); const pv = pages[k];
    const e = { i: ui, k: u.kind, t: u.title, c, f, l: f + (u.last - u.first), lv: u.level };
    if (pv[0]) { e.v = pv[0]; e.p = pv[1]; }
    if (u.kind === 'b') { if (u.num) e.n = u.num; if (u.women) e.w = 1; }
    index.push(e);
  });
  return { index, chunks };
}

self.onmessage = async ({ data }) => {
  const { id, url, file } = data;
  try {
    let text;
    if (file) { self.postMessage({ type: 'stage', msg: 'يقرأ الملف…' }); text = await file.text(); }
    else {
      const r = await fetch(url);
      if (!r.ok) throw new Error('تعذّر جلب الكتاب (' + r.status + ')');
      const total = +r.headers.get('content-length') || 0;
      const rd = r.body.getReader(); const parts = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; self.postMessage({ type: 'progress', got, total }); }
      const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
      text = new TextDecoder().decode(all);
    }
    self.postMessage({ type: 'stage', msg: 'يقسم الكتاب أبوابًا وتراجم وفقرات…' });
    const { index, chunks } = build(text);
    if (!chunks.length) throw new Error('لم يُعثر في الملف على نص صالح');
    self.postMessage({ type: 'stage', msg: 'يحفظ الكتاب في جهازك…' });
    for (let c = 0; c < chunks.length; c++) await idbPut(id + '/t' + String(c).padStart(2, '0'), chunks[c]);
    await idbPut(id + '/index', { index, chunks: chunks.length });
    self.postMessage({ type: 'done', chunks: chunks.length, units: index.length, bios: index.filter(e => e.k === 'b').length, paras: chunks.reduce((a, c) => a + c.length, 0) });
  } catch (e) { self.postMessage({ type: 'error', msg: String(e.message || e) }); }
};
