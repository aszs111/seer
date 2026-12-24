// عامل الخدمة: يحفظ واجهة التطبيق، ويحفظ كل جزء عند أول فتح ليعمل بلا اتصال
const V='maqruat-v15';
const CORE=['./','index.html','app.js','idb.js', 'quran.json', 'fonts/amiri-quran.woff2','search-worker.js','import-worker.js','books.json','config.json','manifest.webmanifest','icon-192.png','icon-512.png','data/index.json'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&k!=='maqruat-books').map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
importScripts('idb.js');
// ملفات وروابط تصل من تطبيقات أخرى (مثل «دُرج») عبر قائمة المشاركة
async function takeShare(r){
  try{const fd=await r.formData();let n=0;const st=Date.now();
    for(const f of fd.getAll('file')){if(f&&f.size){await idbPut('share/'+st+'-'+(n++),{name:f.name||'كتاب',type:f.type,blob:f})}}
    const link=[fd.get('url'),fd.get('text')].map(x=>String(x||'')).join(' ').match(/https?:\/\/\S+/);
    if(!n&&link)await idbPut('share/'+st+'-u',{url:link[0]});
  }catch(e){}
  return Response.redirect(new URL('./#shared',self.registration.scope).href,303);
}
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method==='POST'&&new URL(r.url).pathname.endsWith('/share-target')){e.respondWith(takeShare(r));return}
  if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(u.pathname.includes('/__local/'))return; // ملفات «حصاد» يقدّمها التطبيق نفسه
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
