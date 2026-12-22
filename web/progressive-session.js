import {createCompiler} from './compiler.js';
import {createTimeline} from './playback-timeline.js';
import {createPrefetch} from './prefetch-manager.js';
// Experimental foreground session. Caller supplies transformed text and resumes context.
export function createSession({context,segments,voice,workers=1,rate=1,compilerOptions={},onEnded=()=>{},onGap=()=>{},onError=()=>{}}){
 const compiler=createCompiler({...compilerOptions,workers});
 let cursor=0,closed=false,active=false,epoch=0,task=null,timer=null;
 const pending=new Map();let bytes=0;
 const timeline=createTimeline(context,{onEnded:index=>{if(index===segments.length-1)onEnded(index)},onGap});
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
  if(task)return task;
  const token=epoch;
  task=(async()=>{
   await prefetch.refill();
   if(!active||token!==epoch||cursor>=segments.length||timeline.ahead()>=120)return;
   const start=cursor+pending.size;
   if(start>=segments.length)return;
   await compiler.compile(segments.slice(start,start+workers),{voice,onBlock:async b=>{
    if(!active||token!==epoch)return;
    const pcm=new Int16Array(await b.pcm.arrayBuffer());if(!active||token!==epoch)return;
    Object.defineProperty(pcm,'size',{value:pcm.byteLength});
    pending.set(start+b.index,pcm);bytes+=pcm.byteLength;
    await prefetch.refill();
   }});
  })();
  try{await task}catch(e){if(active&&token===epoch){active=false;clearInterval(timer);onError(e)}}finally{task=null}
 }
 function stop(){active=false;epoch++;clearInterval(timer);compiler.cancel();prefetch.invalidate();timeline.reset();pending.clear();bytes=0}
 return {async start(index=0){if(closed||active||task)throw Error('Session unavailable');if(!Number.isInteger(index)||index<0||index>=segments.length)throw Error('Invalid position');cursor=index;active=true;timer=setInterval(()=>void tick(),250);await tick()},stop,position:()=>timeline.position(),ahead:()=>timeline.ahead(),close(){stop();closed=true;prefetch.close();compiler.close();timeline.close()}};
}
