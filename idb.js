// مخزن الكتب المضافة في الجهاز (IndexedDB)، يستعمله التطبيق والعاملان
const IDB_NAME = 'maqruat', IDB_STORE = 'files';
function idbOpen() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(IDB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(IDB_STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbPut(k, v) { const db = await idbOpen(); return new Promise((res, rej) => { const t = db.transaction(IDB_STORE, 'readwrite'); t.objectStore(IDB_STORE).put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
async function idbGet(k) { const db = await idbOpen(); return new Promise((res, rej) => { const q = db.transaction(IDB_STORE).objectStore(IDB_STORE).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
async function idbDelPrefix(p) { const db = await idbOpen(); return new Promise((res, rej) => { const t = db.transaction(IDB_STORE, 'readwrite'); const s = t.objectStore(IDB_STORE); const q = s.openCursor(); q.onsuccess = () => { const c = q.result; if (c) { if (String(c.key).startsWith(p)) c.delete(); c.continue(); } }; t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
async function idbKeys(p) { const db = await idbOpen(); return new Promise((res, rej) => { const out = []; const q = db.transaction(IDB_STORE).objectStore(IDB_STORE).openKeyCursor(); q.onsuccess = () => { const c = q.result; if (c) { if (String(c.key).startsWith(p)) out.push(String(c.key)); c.continue() } else res(out) }; q.onerror = () => rej(q.error) }); }
async function idbDel(k) { const db = await idbOpen(); return new Promise((res, rej) => { const t = db.transaction(IDB_STORE, 'readwrite'); t.objectStore(IDB_STORE).delete(k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
