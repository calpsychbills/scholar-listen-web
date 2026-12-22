// Kokoro runs in a separate worker. Paper text never goes to a speech API.
let worker,seq=0, dbPromise
const jobs=new Map()
export function release(){
 worker?.terminate();worker=null
 for(const job of jobs.values()){clearTimeout(job.timer);job.reject(Error('Kokoro stopped'))}
 jobs.clear()
}
function generate(text,voice,status){
 if(!worker){
  worker=new Worker(new URL('kokoro-worker.js?v=13',import.meta.url),{type:'module'})
  worker.onerror=release
  worker.onmessage=({data})=>{
   if(data.status){jobs.values().next().value?.status(data.status);return}
   const job=jobs.get(data.id)
   if(!job)return
   jobs.delete(data.id);clearTimeout(job.timer)
   if(data.error)job.reject(Error(data.error))
   else job.resolve(new Blob(data.buffers))
  }
 }
 return new Promise((resolve,reject)=>{
  jobs.set(++seq,{resolve,reject,status,timer:setTimeout(release,240000)})
  worker.postMessage({id:seq,text,voice})
 })
}
export function wav(pcm){
 const a=new ArrayBuffer(44),d=new DataView(a)
 const put=(i,s)=>Array.from(s).forEach((c,j)=>d.setUint8(i+j,c.charCodeAt(0)))
 put(0,'RIFF');d.setUint32(4,pcm.size+36,true);put(8,'WAVEfmt ')
 d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true)
 d.setUint32(24,24000,true);d.setUint32(28,48000,true);d.setUint16(32,2,true)
 d.setUint16(34,16,true);put(36,'data');d.setUint32(40,pcm.size,true)
 return new Blob([a,pcm],{type:'audio/wav'})
}
async function audioDB(mode,fn){
 if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
  const req=indexedDB.open('scholarlisten-kokoro-1',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('audio')
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>resolve(req.result)
 })
 const db=await dbPromise
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('audio',mode),req=fn(tx.objectStore('audio'))
  tx.oncomplete=()=>resolve(req.result)
  tx.onabort=()=>reject(tx.error)
 })
}
export async function clearAudio(doc){
 const range=IDBKeyRange.bound([doc],[doc,[]])
 await audioDB('readwrite',s=>s.delete(range))
}
export async function synthesize(doc,index,text,voice,status,save=false){
 const key=[doc,voice,index]
 if(index>=0){
  const hit=await audioDB('readonly',s=>s.get(key)).catch(()=>null)
  if(hit?.text===text)return hit.pcm
 }
 const pcm=await generate(text,voice,status)
 if(save)await audioDB('readwrite',s=>s.put({text,pcm},key))
 return pcm
}