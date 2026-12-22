const prefix='scholarlisten-app-',version=prefix+'2alpha3'
const files=['./','index.html','reader.js?v=2alpha3','rolling.js?v=16','natural.js?v=16','science.js?v=1.1','sections.js?v=1.2','phrasing.js?v=16','progressive-session.js','speech-plan.js','linguistic-segmenter.js','resource-controller.js','compiler.js','audio-vault.js','document-audio.js','archive-transfer.js','audio-codec.js','worker-pool.js','acoustics.js','playback-timeline.js','prefetch-manager.js','mark.svg','icon.png','app.webmanifest']
self.oninstall=e=>e.waitUntil(caches.open(version).then(c=>c.addAll(files)).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==version)await caches.delete(k)
 await self.clients.claim()
})())
self.onfetch=e=>{
 const r=e.request
 if(r.method!=='GET'||!r.url.startsWith(self.registration.scope))return
 const path=r.url.slice(self.registration.scope.length)||'./'
 if(!files.includes(path)&&!path.startsWith('ort/')&&!path.startsWith('kokoro-worker.js')&&!path.startsWith('pdf.'))return
 e.respondWith((async()=>{
  const c=await caches.open(version)
  if(r.mode!=='navigate'){const hit=await c.match(r);if(hit)return hit}
  try{
   const res=await fetch(r)
   if(res.ok&&r.mode!=='navigate')await c.put(r,res.clone()).catch(()=>{})
   return res
  }catch(error){return await c.match(r)||(r.mode==='navigate'&&await c.match('./'))||Response.error()}
 })())
}