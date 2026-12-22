// عامل الخدمة: يحفظ واجهة التطبيق، ويحفظ كل جزء عند أول فتح ليعمل بلا اتصال
const V='maqruat-v13';
const CORE=['./','index.html','app.js','idb.js', 'quran.json', 'fonts/amiri-quran.woff2','search-worker.js','import-worker.js','books.json','config.json','manifest.webmanifest','icon-192.png','icon-512.png','data/index.json'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&k!=='maqruat-books').map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  // فصول الكتب يديرها التطبيق نفسه (يحفظها ويزيلها بطلب القارئ)
  if(/\/(books\/[^/]+|data)\/t\d+\.json$/.test(u.pathname))return;
  // الواجهة: الشبكة أولًا ثم المخزن، لتصل التحديثات
  if(u.origin===location.origin&&(r.mode==='navigate'||u.pathname.endsWith('.html')||/\/(app|idb|search-worker|import-worker)\.js$|\/(books|config)\.json$/.test(u.pathname))){
    e.respondWith(fetch(r,{cache:'no-store'}).then(res=>{const cp=res.clone();caches.open(V).then(c=>c.put(r,cp));return res}).catch(()=>caches.match(r).then(m=>m||caches.match('index.html'))));return;
  }
  // البيانات والخطوط: المخزن أولًا
  if(u.origin===location.origin||/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)){
    e.respondWith(caches.match(r).then(m=>m||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res})));
  }
});
self.addEventListener('message',e=>{if(e.data==='skip')self.skipWaiting()});
