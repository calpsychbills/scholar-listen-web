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
  worker=new Worker(new URL('kokoro-worker.js?v=16',import.meta.url),{type:'module'})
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
export async function synthesize(doc,index,text,voice,status,save=false,fragments){
 const key=[doc,voice,index]
 if(index>=0){
  const hit=await audioDB('readonly',s=>s.get(key)).catch(()=>null)
  if(hit?.text===text)return hit.pcm
  // A previous release may have prepared each wrapped line separately.
  if(!save&&fragments?.length>1&&hit?.text===fragments[0]){
   const saved=[hit.pcm]
   for(let j=1;j<fragments.length;j++){
    const part=await audioDB('readonly',s=>s.get([doc,voice,index+j])).catch(()=>null)
    if(part?.text!==fragments[j])break
    saved.push(part.pcm)
   }
   if(saved.length===fragments.length)return new Blob(saved)
  }
 }
 const pcm=await generate(text,voice,status)
 if(save)await audioDB('readwrite',s=>s.put({text,pcm},key))
 return pcm
}

// Short-lived reuse across pause, rewind and seek. Drop audio on document
// changes. A cache hit must match both the voice and transformed passage.
const recent=new Map()
let recentSize=0
export function forgetRecent(){
 recent.clear()
 recentSize=0
}
export function bufferedPCM(doc,index,text,voice,progress,fragments){
 const key=JSON.stringify([doc,index,text,voice])
 let entry=recent.get(key)
 if(entry)return entry.promise
 entry={}
 entry.promise=synthesize(doc,index,text,voice,progress,false,fragments).then(pcm=>{
  if(recent.get(key)===entry){
   entry.size=pcm.size
   recentSize+=pcm.size
   for(const [id,old] of recent){
    if(recentSize<=12*1024*1024&&recent.size<=160)break
    if(old.size){recent.delete(id);recentSize-=old.size}
   }
  }
  return pcm
 },error=>{
  if(recent.get(key)===entry)recent.delete(key)
  throw error
 })
 recent.set(key,entry)
 return entry.promise
}
