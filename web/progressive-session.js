import {buildSpeechPlan} from './speech-plan.js';
import {createResourceController} from './resource-controller.js';
import {createCompiler} from './compiler.js';
import {createTimeline} from './playback-timeline.js';
import {createPrefetch} from './prefetch-manager.js';
// Experimental foreground session. Caller supplies transformed text and resumes context.
export function createSession({context,segments,preparedPlan,passages,transform,segmentation,voice,workers=1,rate=1,onPolicy=()=>{},compilerOptions={},onEnded=()=>{},onGap=()=>{},onError=()=>{}}){
 const plan=preparedPlan??(passages?buildSpeechPlan(passages,{...segmentation,transform}):null);
 if(plan)segments=plan.segments;
 if(!Array.isArray(segments)||!segments.length)throw Error('Empty speech plan');
 const controller=createResourceController({maxWorkers:workers});
 let count=1,quotaFailure=false,workerFailure=false,seconds=0,elapsed=0;
 function makeCompiler(){return createCompiler({...compilerOptions,workers:count,onStorageError:e=>{if(e?.name==='QuotaExceededError')quotaFailure=true;compilerOptions.onStorageError?.(e)}})}
 let compiler=makeCompiler();
 let cursor=0,closed=false,active=false,epoch=0,task=null,timer=null;
 const pending=new Map();let bytes=0;
 const timeline=createTimeline(context,{onEnded:index=>{if(index===segments.length-1){active=false;clearInterval(timer);onEnded(index)}},onGap});
 const prefetch=createPrefetch({
  readySeconds:()=>timeline.ahead()*rate,rate:()=>rate,
  next:()=>cursor<segments.length?{index:cursor}:null,
  load:async item=>pending.get(item.index)||null,
  enqueue(item,pcm){timeline.enqueue(item.index,pcm,{rate});pending.delete(item.index);bytes-=pcm.byteLength;cursor++},
  prioritize(){},queuedBytes:()=>bytes
 });
 // Prefetch consumes typed PCM; expose byte size for its queue guard.
 async function tick(){
  if(!active||closed)return;
  if(task)return;
  const token=epoch;
  task=(async()=>{
   await prefetch.refill();
   if(!active||token!==epoch||cursor>=segments.length)return;
   const policy=controller.decide({bufferSeconds:timeline.ahead()*rate,rate,queuedBytes:bytes+timeline.ahead()*rate*96000,throughput:elapsed?seconds/elapsed:null,measurementSeconds:elapsed,workerFailure,quotaFailure:false,missingNext:timeline.ahead()<1});
   workerFailure=false;onPolicy({...policy,pauseStorage:quotaFailure});
   if(policy.workers!==count){compiler.close();count=policy.workers;compiler=makeCompiler();seconds=0;elapsed=0}
   if(!policy.synthesize||timeline.ahead()>=180)return;
   const start=cursor+pending.size;
   if(start>=segments.length)return;
   const began=performance.now();let fresh=0;
   await compiler.compile(segments.slice(start,start+(count===1?1:2*count)),{voice,onBlock:async b=>{
    if(!active||token!==epoch)return;
    if(!b.cached)fresh+=b.metrics.seconds;
    const pcm=new Int16Array(await b.pcm.arrayBuffer());if(!active||token!==epoch)return;
    Object.defineProperty(pcm,'size',{value:pcm.byteLength});
    pending.set(start+b.index,pcm);bytes+=pcm.byteLength;
    await prefetch.refill();
   }});
   if(fresh){seconds+=fresh;elapsed+=(performance.now()-began)/1000}
  })();
  try{await task}catch(e){if(active&&token===epoch){workerFailure=true;active=false;clearInterval(timer);onError(e)}}finally{task=null}
 }
 function stop(){active=false;epoch++;clearInterval(timer);compiler.cancel();prefetch.invalidate();timeline.reset();pending.clear();bytes=0}
 return {plan,async start(index=0){if(closed||active||task)throw Error('Session unavailable');if(!Number.isInteger(index)||index<0||index>=segments.length)throw Error('Invalid position');cursor=index;active=true;timer=setInterval(()=>void tick(),250);await tick()},stop,position:()=>{const p=timeline.position();return p?{...p,source:plan?plan.sourceForIndex(p.index):p.index}:null},ahead:()=>timeline.ahead(),close(){stop();closed=true;prefetch.close();compiler.close();timeline.close()}};
}
