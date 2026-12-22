// A single bounded refill loop. The caller owns playback and its ordered queue.
export function createPrefetch({readySeconds,rate,next,load,enqueue,prioritize,low=120,high=180,maxBytes=32*1024*1024,queuedBytes=()=>0}){
 let generation=0,running=null,closed=false,refilling=false;
 function invalidate(){generation++;refilling=false}
 async function refill(){
  if(closed)return;
  if(running)return running;
  const token=generation;
  const valid=()=>!closed&&token===generation;
  const seconds=()=>readySeconds()/Math.max(.1,rate());
  if(!refilling&&seconds()>=low)return;
  refilling=true;
  running=(async()=>{
   while(valid()&&seconds()<high&&queuedBytes()<maxBytes){
    const item=next();if(item==null){refilling=false;break}
    const pcm=await load(item);
    if(!valid())break;
    if(!pcm){prioritize(item);break}
    if(queuedBytes()+pcm.size>maxBytes)break;
    const before=readySeconds();
    enqueue(item,pcm);
    if(readySeconds()<=before)throw Error('Prefetch queue did not advance');
   }
   if(valid()&&seconds()>=high)refilling=false;
  })();
  try{await running}finally{running=null}
 }
 return {refill,invalidate,close(){closed=true;invalidate()}};
}
