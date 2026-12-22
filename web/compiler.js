import {audioKey,createVault} from './audio-vault.js';
import {createWorkerPool} from './worker-pool.js';
import {analyzePCM} from './acoustics.js';
export function blockKey(text,voice,settings='compiler-v1'){
 return audioKey({text,voice,model:'Kokoro-82M-v1.0-ONNX:q8',settings})
}
// Experimental compiler. Bounded batches preserve ordering and checkpoint each result.
export function createCompiler({vault=createVault(),factory=()=>new Worker(new URL('kokoro-worker.js?v=16',import.meta.url),{type:'module'}),workers=1,onDiagnostic=()=>{},onStorageError=()=>{}}={}){
 const pool=createWorkerPool({factory,size:workers});let generation=0,closed=false,busy=false;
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
   for(let i=0;i<segments.length;i+=workers){
    check();const batch=await Promise.allSettled(segments.slice(i,i+workers).map((text,j)=>one(text,i+j)));
    check();for(const result of batch){if(result.status==='rejected')throw result.reason;await onBlock(result.value);check()}
   }
  }finally{busy=false}
 }
 return {compile,cancel(){generation++},close(){closed=true;generation++;pool.close()}};
}
