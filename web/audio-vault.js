import {encodeBlock,decodeBlock} from './audio-codec.js';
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
 // Compare revision in the same transaction: a concurrent delete or write wins.
 async function replace(key,old,next){
  const d=await db();
  return new Promise((resolve,reject)=>{
   const tx=d.transaction('pcm','readwrite'),s=tx.objectStore('pcm'),req=s.get(key);let changed=false;
   req.onsuccess=()=>{if(req.result?.revision===old.revision&&req.result){s.put({...next,revision:crypto.randomUUID()},key);changed=true}};
   tx.oncomplete=()=>resolve(changed);tx.onabort=()=>reject(tx.error||Error('Archive transaction aborted'));
  });
 }
 return {
  keys:range=>transaction('readonly',s=>s.getAllKeys(range)),
  async putPacked(key,pcm,valid){
   const archive=await encodeBlock(pcm)
   if(!valid())throw Error('Preparation stopped')
   await transaction('readwrite',s=>s.put({version:1,revision:crypto.randomUUID(),archive,bytes:pcm.size,sampleRate:24000,seconds:pcm.size/48000},key))
  },
  async put(key,pcm){
   if(!(pcm instanceof Blob)||!pcm.size||pcm.size%2)throw Error('Invalid PCM');
   await transaction('readwrite',s=>s.put({version:1,revision:crypto.randomUUID(),pcm,bytes:pcm.size,sampleRate:24000,seconds:pcm.size/48000},key));
  },
  async archive(key){
   const old=await transaction('readonly',s=>s.get(key));
   if(!old)return false;if(old.archive)return true;
   const archive=await encodeBlock(old.pcm);
   return replace(key,old, {...old,pcm:null,archive});
  },
  async restore(key){
   const old=await transaction('readonly',s=>s.get(key));
   if(!old)return false;if(!old.archive)return true;
   const pcm=await decodeBlock(old.archive);
   return replace(key,old,{...old,pcm,archive:null});
  },
  async get(key){
   const r=await transaction('readonly',s=>s.get(key));
   if(r?.archive)return decodeBlock(r.archive);
   return r?.version===1&&r.sampleRate===24000&&r.pcm instanceof Blob&&r.pcm.size===r.bytes&&r.bytes>0&&r.bytes%2===0?r.pcm:null;
  },
  async remove(key){await transaction('readwrite',s=>s.delete(key))}
 };
}
