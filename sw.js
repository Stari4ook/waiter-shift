const CACHE='waiter-shift-v4.2.6-build426';
const SHELL=['./','./index.html','./style.css','./app.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon-180.png'];

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await Promise.all(SHELL.map(async path=>{
   try{
    const response=await fetch(path,{cache:'reload'});
    if(response.ok) await cache.put(path,response);
   }catch(error){ /* A single unavailable asset must not brick installation. */ }
  }));
  await self.skipWaiting();
 })());
});

self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('waiter-shift-')&&key!==CACHE).map(key=>caches.delete(key)));
  await self.clients.claim();
 })());
});

self.addEventListener('message',event=>{
 if(event.data&&event.data.type==='SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch',event=>{
 const request=event.request;
 const url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin) return;

 if(request.mode==='navigate'){
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   try{
    const network=fetch(request);
    const timeout=new Promise((_,reject)=>setTimeout(()=>reject(new Error('Navigation timeout')),3500));
    const response=await Promise.race([network,timeout]);
    if(response&&response.ok) cache.put('./index.html',response.clone()).catch(()=>{});
    return response;
   }catch(error){
    const cached=await cache.match('./index.html')||await caches.match('./index.html');
    if(cached) return cached;
    return new Response('Приложение временно недоступно. Проверь подключение к интернету и обнови страницу.',{
     status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}
    });
   }
  })());
  return;
 }

 const isShell=SHELL.some(path=>new URL(path,self.location.href).href===url.href);
 if(isShell){
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   const cached=await cache.match(request)||await cache.match(url.pathname.split('/').pop()===''?'./':'./'+url.pathname.split('/').pop());
   if(cached) return cached;
   try{
    const response=await fetch(request);
    if(response.ok) cache.put(request,response.clone()).catch(()=>{});
    return response;
   }catch(error){return new Response('',{status:504,statusText:'Offline asset unavailable'});}
  })());
 }
});
