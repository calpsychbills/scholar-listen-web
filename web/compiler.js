import {audioKey,createVault} from './audio-vault.js';
import {createWorkerPool} from './worker-pool.js';
import {analyzePCM} from './acoustics.js';
export function blockKey(text,voice,settings='compiler-v1'){
 return audioKey({text,voice,model:'Kokoro-82M-v1.0-ONNX:q8',settings})
}
// Experimental compiler. Bounded batches preserve ordering and checkpoint each result.
export function createCompiler({vault=createVault(),factory=()=>new Worker(new URL('kokoro-worker.js?v=16',import.meta.url),{type:'module'}),workers=1,staggerMs=3000,onDiagnostic=()=>{},onStorageError=()=>{}}={}){
 const pool=createWorkerPool({factory,size:workers,staggerMs});let generation=0,closed=false,busy=false;
 async function compile(segments,{voice,settings='compiler-v1',onBlock=()=>{}}={}){
  if(closed||busy)throw Error('Compiler unavailable');
  busy=true;const token=generation;
  const check=()=>{if(closed||token!==generation)throw Error('Compilation cancelled')};
  async function one(text,index){
   check();const key=await blockKey(text,voice,settings);
   check();let pcm=await vault.get(key).catch(()=>null);check();const cached=!!pcm;
   if(!pcm){({pcm}=await pool.submit({index,text,voice}));check();
    try{await vault.put(key,pcm)}catch(e){onStorageError(e)}
   }
   check();const metrics=analyzePCM(new Int16Array(await pcm.arrayBuffer()));check();
   onDiagnostic({index,cached,...metrics});return {index,key,pcm,cached,metrics};
  }
  try{
   // Refill freed slots immediately. Limit out-of-order audio to two windows.
   const pending=[]
   let next=0
   const refill=()=>{
    while(next<segments.length&&pending.length<workers*2){
     const index=next++
     pending.push(one(segments[index],index).then(value=>({value}),error=>({error})))
    }
   }
   refill()
   while(pending.length){
    const result=await pending.shift()
    check()
    if('error' in result)throw result.error
    refill()
    await onBlock(result.value)
    check()
   }
  }catch(error){
   // Invalidate outstanding reads and queued results before returning.
   generation++
   throw error
  }finally{busy=false}
 }
 return {compile,cancel(){generation++},close(){closed=true;generation++;pool.close()}};
}
