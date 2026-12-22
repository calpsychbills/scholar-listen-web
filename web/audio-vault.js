// Independent, versioned PCM vault. A committed record is reusable after reload.
export async function audioKey({text,voice,model,settings='v1'}){
 if(!text||!voice||!model)throw Error('Incomplete audio identity');
 const bytes=new TextEncoder().encode(JSON.stringify([text,voice,model,settings]));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export function createVault(name='scholarlisten-vault-1'){
 let opening;
 function db(){
  if(!opening)opening=new Promise((resolve,reject)=>{
   const req=indexedDB.open(name,1);
   req.onupgradeneeded=()=>req.result.createObjectStore('pcm');
   req.onerror=()=>{opening=null;reject(req.error)};
   req.onsuccess=()=>{const d=req.result;d.onversionchange=()=>{d.close();opening=null};resolve(d)};
  });return opening;
 }
 async function transaction(mode,operation){
  const d=await db();
  return new Promise((resolve,reject)=>{
   const tx=d.transaction('pcm',mode),req=operation(tx.objectStore('pcm'));
   tx.oncomplete=()=>resolve(req.result);
   tx.onabort=()=>reject(tx.error||Error('Vault transaction aborted'));
  });
 }
 return {
  async put(key,pcm){
   if(!(pcm instanceof Blob)||!pcm.size||pcm.size%2)throw Error('Invalid PCM');
   await transaction('readwrite',s=>s.put({version:1,pcm,bytes:pcm.size,sampleRate:24000,seconds:pcm.size/48000},key));
  },
  async get(key){
   const r=await transaction('readonly',s=>s.get(key));
   return r?.version===1&&r.sampleRate===24000&&r.pcm instanceof Blob&&r.pcm.size===r.bytes&&r.bytes>0&&r.bytes%2===0?r.pcm:null;
  },
  async remove(key){await transaction('readwrite',s=>s.delete(key))}
 };
}
